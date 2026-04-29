type Specifier = {
  raw: string
  imported: string
  local: string
  alias: string | null
  typePrefix: string
}

const SIMPLE_HOOK_RENAMES: Record<string, string> = {
  useContractRead: 'useReadContract',
  useContractWrite: 'useWriteContract',
  useContractReads: 'useReadContracts',
  useWaitForTransaction: 'useWaitForTransactionReceipt',
  useSwitchNetwork: 'useSwitchChain',
  useFeeData: 'useEstimateFeesPerGas',
  useContractEvent: 'useWatchContractEvent',
}

function getImportSource(statement: string): { quote: string; source: string } | null {
  const match = statement.match(/from\s+(['"])([^'"]+)\1/)
  if (!match) return null
  return { quote: match[1], source: match[2] }
}

function parseSpecifiers(statement: string): { start: number; end: number; specifiers: Specifier[] } | null {
  const start = statement.indexOf('{')
  const end = statement.indexOf('}', start + 1)
  if (start === -1 || end === -1) return null

  const body = statement.slice(start + 1, end)
  const specifiers = body
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map<Specifier>((raw) => {
      const match = raw.match(/^(type\s+)?([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/)
      if (!match) {
        return {
          raw,
          imported: raw,
          local: raw,
          alias: null,
          typePrefix: '',
        }
      }

      const typePrefix = match[1] ?? ''
      const imported = match[2]
      const alias = match[3] ?? null
      return {
        raw,
        imported,
        local: alias ?? imported,
        alias,
        typePrefix,
      }
    })

  return { start, end, specifiers }
}

function rewriteSpecifiers(statement: string, nextSpecifiers: string[]): string {
  const parsed = parseSpecifiers(statement)
  if (!parsed) return statement
  return `${statement.slice(0, parsed.start + 1)} ${nextSpecifiers.join(', ')} ${statement.slice(parsed.end)}`
}

function addTodoBeforeCall(callNode: any, description: string, section: number): any | null {
  const text = callNode.text()
  const todo = `/* TODO: wagmi-v2-migration — ${description} See ai-instructions.md section ${section} for manual steps. */ `
  if (text.includes('wagmi-v2-migration')) return null
  return callNode.replace(`${todo}${text}`)
}

export default function transform(root: any) {
  const rootNode = root.root()
  const edits: any[] = []

  const wagmiImports = rootNode.findAll({
    rule: {
      kind: 'import_statement',
    },
  }).filter((node: any) => getImportSource(node.text())?.source === 'wagmi')

  if (wagmiImports.length === 0) return null

  const bindingPlans = new Map<
    string,
    {
      imported: string
      nextImported: string
      alias: string | null
      renameCalls: boolean
      rewriteImport: boolean
    }
  >()

  let useNetworkImportedWithoutAlias = false
  let useNetworkImportNode: any = null
  const useNetworkUsageKinds = new Set<string>()
  let useNetworkHasAmbiguity = false
  let hasPrepareContractWrite = false
  let hasPrepareSendTransaction = false

  for (const importNode of wagmiImports) {
    const parsed = parseSpecifiers(importNode.text())
    if (!parsed) continue

    for (const specifier of parsed.specifiers) {
      if (specifier.imported === 'usePrepareContractWrite') {
        hasPrepareContractWrite = true
      }
      if (specifier.imported === 'usePrepareSendTransaction') {
        hasPrepareSendTransaction = true
      }
      if (specifier.imported === 'useNetwork') {
        useNetworkImportNode = importNode
        if (!specifier.alias) {
          useNetworkImportedWithoutAlias = true
        } else {
          useNetworkHasAmbiguity = true
        }
      }

      const nextImported = SIMPLE_HOOK_RENAMES[specifier.imported]
      if (!nextImported) continue

      const isBlockedByPreparePair =
        hasPrepareContractWrite &&
        (specifier.imported === 'useContractWrite' || specifier.imported === 'usePrepareContractWrite')

      bindingPlans.set(specifier.local, {
        imported: specifier.imported,
        nextImported,
        alias: specifier.alias,
        renameCalls: !specifier.alias && !isBlockedByPreparePair,
        rewriteImport: !isBlockedByPreparePair,
      })
    }
  }

  const variableDeclarators = rootNode.findAll({
    rule: {
      kind: 'variable_declarator',
    },
  })

  for (const declarator of variableDeclarators) {
    const text = declarator.text()
    if (!text.includes('useNetwork(')) continue

    if (/^\{\s*chain\s*\}\s*=\s*useNetwork\(\s*\)$/.test(text) && useNetworkImportedWithoutAlias) {
      edits.push(declarator.replace('chain = useChainId()'))
      useNetworkUsageKinds.add('chain')
      continue
    }

    if (/^\{\s*chains\s*\}\s*=\s*useNetwork\(\s*\)$/.test(text) && useNetworkImportedWithoutAlias) {
      edits.push(declarator.replace('chains = useChains()'))
      useNetworkUsageKinds.add('chains')
      continue
    }

    const init = text.match(/=\s*(useNetwork\(\s*\))$/)
    if (init) {
      const callNode = declarator.find({
        rule: {
          kind: 'call_expression',
        },
      })
      const edit = callNode && addTodoBeforeCall(callNode, 'split useNetwork() into useChainId() and useChains() manually', 3)
      if (edit) {
        edits.push(edit)
        useNetworkHasAmbiguity = true
      }
    }
  }

  const callExpressions = rootNode.findAll({
    rule: {
      kind: 'call_expression',
    },
  })

  for (const callNode of callExpressions) {
    const callee = callNode.field('function')
    if (!callee) continue

    const calleeName = callee.text()

    if (calleeName === 'usePrepareContractWrite' || calleeName === 'usePrepareSendTransaction') {
      const description =
        calleeName === 'usePrepareContractWrite'
          ? 'migrate usePrepareContractWrite() together with useContractWrite() to useSimulateContract() + useWriteContract()'
          : 'migrate usePrepareSendTransaction() to useEstimateGas() manually'
      const section = calleeName === 'usePrepareContractWrite' ? 1 : 2
      const edit = addTodoBeforeCall(callNode, description, section)
      if (edit) edits.push(edit)
      continue
    }

    const plan = bindingPlans.get(calleeName)
    if (!plan || !plan.renameCalls) continue

    const args = callNode.field('arguments')?.text() ?? '()'
    const nextCallee = plan.nextImported
    if (callNode.text() !== `${nextCallee}${args}`) {
      edits.push(callNode.replace(`${nextCallee}${args}`))
    }
  }

  for (const importNode of wagmiImports) {
    const parsed = parseSpecifiers(importNode.text())
    if (!parsed) continue

    let touched = false
    const nextSpecifiers: string[] = []

    for (const specifier of parsed.specifiers) {
      if (specifier.imported === 'useNetwork') {
        if (useNetworkHasAmbiguity || !useNetworkImportedWithoutAlias || useNetworkUsageKinds.size === 0) {
          if (useNetworkUsageKinds.has('chain')) nextSpecifiers.push('useChainId')
          if (useNetworkUsageKinds.has('chains')) nextSpecifiers.push('useChains')
          nextSpecifiers.push(specifier.raw)
          touched = touched || useNetworkUsageKinds.size > 0
          continue
        }

        if (useNetworkUsageKinds.has('chain')) nextSpecifiers.push('useChainId')
        if (useNetworkUsageKinds.has('chains')) nextSpecifiers.push('useChains')
        touched = true
        continue
      }

      if (specifier.imported === 'usePrepareContractWrite' || specifier.imported === 'usePrepareSendTransaction') {
        nextSpecifiers.push(specifier.raw)
        continue
      }

      const plan = bindingPlans.get(specifier.local)
      if (!plan || !plan.rewriteImport) {
        nextSpecifiers.push(specifier.raw)
        continue
      }

      const aliasPart = specifier.alias ? ` as ${specifier.alias}` : ''
      const nextSpecifier = `${specifier.typePrefix}${plan.nextImported}${aliasPart}`
      nextSpecifiers.push(nextSpecifier)
      touched = touched || nextSpecifier !== specifier.raw
    }

    if (touched) {
      edits.push(importNode.replace(rewriteSpecifiers(importNode.text(), nextSpecifiers)))
    }
  }

  if ((hasPrepareContractWrite || hasPrepareSendTransaction) && useNetworkImportNode) {
    // no-op, keeps the transform deterministic when multiple TODO paths exist
  }

  return edits.length > 0 ? rootNode.commitEdits(edits) : null
}
