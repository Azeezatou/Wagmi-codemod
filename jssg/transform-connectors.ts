type Specifier = {
  raw: string
  imported: string
  local: string
  alias: string | null
  typePrefix: string
}

const CONNECTOR_RENAMES: Record<string, string> = {
  InjectedConnector: 'injected',
  CoinbaseWalletConnector: 'coinbaseWallet',
  WalletConnectConnector: 'walletConnect',
  SafeConnector: 'safe',
  MetaMaskConnector: 'injected',
}

const DEEP_CONNECTOR_RE = /^wagmi\/connectors\/[^/]+$/

function getImportSource(statement: string): { quote: string; source: string } | null {
  const match = statement.match(/from\s+(['"])([^'"]+)\1/)
  if (!match) return null
  return { quote: match[1], source: match[2] }
}

function replaceImportSource(statement: string, nextSource: string): string {
  return statement.replace(/from\s+(['"])([^'"]+)\1/, (_match, quote) => `from ${quote}${nextSource}${quote}`)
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

function splitTopLevel(text: string): string[] {
  const parts: string[] = []
  let current = ''
  let depthParen = 0
  let depthBrace = 0
  let depthBracket = 0
  let quote: string | null = null

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    const prev = text[i - 1]

    if (quote) {
      current += char
      if (char === quote && prev !== '\\') quote = null
      continue
    }

    if (char === '"' || char === "'" || char === '`') {
      quote = char
      current += char
      continue
    }

    if (char === '(') depthParen += 1
    if (char === ')') depthParen -= 1
    if (char === '{') depthBrace += 1
    if (char === '}') depthBrace -= 1
    if (char === '[') depthBracket += 1
    if (char === ']') depthBracket -= 1

    if (char === ',' && depthParen === 0 && depthBrace === 0 && depthBracket === 0) {
      if (current.trim()) parts.push(current.trim())
      current = ''
      continue
    }

    current += char
  }

  if (current.trim()) parts.push(current.trim())
  return parts
}

function parseObjectProperties(text: string): Array<{ key: string; value: string | null; raw: string }> | null {
  const trimmed = text.trim()
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null
  const inner = trimmed.slice(1, -1).trim()
  if (!inner) return []

  return splitTopLevel(inner).map((part) => {
    const colonIndex = part.indexOf(':')
    if (colonIndex === -1) {
      return {
        key: part.trim(),
        value: null,
        raw: part.trim(),
      }
    }

    return {
      key: part.slice(0, colonIndex).trim(),
      value: part.slice(colonIndex + 1).trim(),
      raw: part.trim(),
    }
  })
}

function toTodoExpression(original: string, description: string): string {
  if (original.includes('wagmi-v2-migration')) return original
  return `/* TODO: wagmi-v2-migration — ${description} See ai-instructions.md section 5 for manual steps. */ ${original}`
}

function rewriteConnectorCall(importedName: string, nextName: string, argsText: string): { nextCall: string; safe: boolean } {
  const trimmed = argsText.trim()
  if (trimmed === '()') {
    if (importedName === 'MetaMaskConnector') {
      return { nextCall: `${nextName}({ target: 'metaMask' })`, safe: true }
    }
    return { nextCall: `${nextName}()`, safe: true }
  }

  if (!trimmed.startsWith('(') || !trimmed.endsWith(')')) {
    return { nextCall: '', safe: false }
  }

  const inner = trimmed.slice(1, -1).trim()
  const properties = parseObjectProperties(inner)
  if (!properties) {
    return { nextCall: '', safe: false }
  }

  let optionsValue: string | null = null
  const unmappableKeys = properties.filter((property) => property.key !== 'chains' && property.key !== 'options')

  if (unmappableKeys.length > 0) {
    return { nextCall: '', safe: false }
  }

  for (const property of properties) {
    if (property.key === 'options') {
      optionsValue = property.value
    }
  }

  if (importedName === 'MetaMaskConnector') {
    if (optionsValue) {
      return { nextCall: '', safe: false }
    }
    return { nextCall: `${nextName}({ target: 'metaMask' })`, safe: true }
  }

  if (!optionsValue) {
    return { nextCall: `${nextName}()`, safe: true }
  }

  const trimmedOptions = optionsValue.trim()
  if (!trimmedOptions.startsWith('{') || !trimmedOptions.endsWith('}')) {
    return { nextCall: '', safe: false }
  }

  const optionProperties = parseObjectProperties(trimmedOptions)
  if (!optionProperties) {
    return { nextCall: '', safe: false }
  }

  if (optionProperties.length === 0) {
    return { nextCall: `${nextName}()`, safe: true }
  }

  return { nextCall: `${nextName}(${trimmedOptions})`, safe: true }
}

export default function transform(root: any) {
  const rootNode = root.root()
  const edits: any[] = []

  const connectorImports = rootNode.findAll({
    rule: {
      kind: 'import_statement',
    },
  }).filter((node: any) => {
    const source = getImportSource(node.text())?.source
    return source === 'wagmi/connectors' || (source ? DEEP_CONNECTOR_RE.test(source) : false)
  })

  if (connectorImports.length === 0) return null

  const usagePlan = new Map<
    string,
    {
      imported: string
      nextImported: string
      local: string
      alias: string | null
      canRewriteImport: boolean
    }
  >()

  for (const importNode of connectorImports) {
    const parsed = parseSpecifiers(importNode.text())
    if (!parsed) continue

    for (const specifier of parsed.specifiers) {
      const nextImported = CONNECTOR_RENAMES[specifier.imported]
      if (!nextImported) continue
      usagePlan.set(specifier.local, {
        imported: specifier.imported,
        nextImported,
        local: specifier.local,
        alias: specifier.alias,
        canRewriteImport: true,
      })
    }
  }

  const newExpressions = rootNode.findAll({
    rule: {
      kind: 'new_expression',
    },
  })

  for (const expression of newExpressions) {
    const constructorNode = expression.field('constructor')
    const argsNode = expression.field('arguments')
    if (!constructorNode || !argsNode) continue

    const localName = constructorNode.text()
    const plan = usagePlan.get(localName)
    if (!plan) continue

    const nextCallName = plan.imported === 'MetaMaskConnector' ? plan.local : plan.alias ?? plan.nextImported
    const rewritten = rewriteConnectorCall(plan.imported, nextCallName, argsNode.text())
    if (!rewritten.safe) {
      plan.canRewriteImport = false
      const todo = toTodoExpression(
        expression.text(),
        `review custom ${plan.imported} options and migrate this connector manually`,
      )
      if (todo !== expression.text()) {
        edits.push(expression.replace(todo))
      }
      continue
    }

    if (expression.text() !== rewritten.nextCall) {
      edits.push(expression.replace(rewritten.nextCall))
    }
  }

  for (const importNode of connectorImports) {
    const sourceInfo = getImportSource(importNode.text())
    const parsed = parseSpecifiers(importNode.text())
    if (!sourceInfo || !parsed) continue

    let touched = sourceInfo.source !== 'wagmi/connectors'
    const nextSpecifiers = parsed.specifiers.map((specifier) => {
      const plan = usagePlan.get(specifier.local)
      if (!plan || !plan.canRewriteImport) return specifier.raw

      const shouldAlias = Boolean(specifier.alias) || plan.imported === 'MetaMaskConnector'
      const aliasPart = shouldAlias ? ` as ${plan.local}` : ''
      const nextSpecifier = `${specifier.typePrefix}${plan.nextImported}${aliasPart}`
      if (nextSpecifier !== specifier.raw) touched = true
      return nextSpecifier
    })

    let nextText = touched ? rewriteSpecifiers(importNode.text(), nextSpecifiers) : importNode.text()
    if (sourceInfo.source !== 'wagmi/connectors') {
      nextText = replaceImportSource(nextText, 'wagmi/connectors')
    }

    if (nextText !== importNode.text()) {
      edits.push(importNode.replace(nextText))
    }
  }

  return edits.length > 0 ? rootNode.commitEdits(edits) : null
}
