const QUERY_KEYS = new Set([
  'enabled',
  'staleTime',
  'cacheTime',
  'gcTime',
  'refetchInterval',
  'refetchOnMount',
  'refetchOnWindowFocus',
  'refetchOnReconnect',
  'retry',
  'retryDelay',
  'retryOnMount',
  'onSuccess',
  'onError',
  'onSettled',
  'select',
  'suspense',
  'keepPreviousData',
  'placeholderData',
  'initialData',
  'initialDataUpdatedAt',
  'structuralSharing',
  'notifyOnChangeProps',
])

const SUPPORTED_HOOKS = [
  'useReadContract',
  'useReadContracts',
  'useBalance',
  'useBlockNumber',
  'useChainId',
  'useEnsAddress',
  'useEnsAvatar',
  'useEnsName',
  'useEnsResolver',
  'useGasPrice',
  'useToken',
  'useTransaction',
  'useWaitForTransactionReceipt',
  'useEstimateFeesPerGas',
  'useWatchContractEvent',
  'usePublicClient',
  'useWalletClient',
  'useEstimateGas',
]

function findMatching(text: string, start: number, open: string, close: string): number {
  let depth = 0
  let quote: string | null = null

  for (let index = start; index < text.length; index += 1) {
    const char = text[index]
    const prev = text[index - 1]

    if (quote) {
      if (char === quote && prev !== '\\') quote = null
      continue
    }

    if (char === '"' || char === "'" || char === '`') {
      quote = char
      continue
    }

    if (char === open) depth += 1
    if (char === close) {
      depth -= 1
      if (depth === 0) return index
    }
  }

  return -1
}

function splitTopLevel(text: string): string[] {
  const parts: string[] = []
  let current = ''
  let depthParen = 0
  let depthBrace = 0
  let depthBracket = 0
  let quote: string | null = null

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    const prev = text[index - 1]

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
    if (part.startsWith('...')) {
      return { key: '...', value: part.slice(3).trim(), raw: part.trim() }
    }

    const colonIndex = part.indexOf(':')
    if (colonIndex === -1) {
      return { key: part.trim(), value: null, raw: part.trim() }
    }

    return {
      key: part.slice(0, colonIndex).trim(),
      value: part.slice(colonIndex + 1).trim(),
      raw: part.trim(),
    }
  })
}

function rewriteHookCall(callText: string, hookName: string): string | null {
  const openParen = callText.indexOf('(')
  const closeParen = callText.lastIndexOf(')')
  if (openParen === -1 || closeParen === -1) return null

  const argsText = callText.slice(openParen + 1, closeParen).trim()
  const args = splitTopLevel(argsText)
  if (args.length !== 1) return null

  const properties = parseObjectProperties(args[0])
  if (!properties) return null
  if (properties.some((property) => property.key === '...')) return null

  const moved = properties.filter((property) => QUERY_KEYS.has(property.key))
  if (moved.length === 0) return null

  const remaining = properties.filter((property) => !QUERY_KEYS.has(property.key))
  const queryProperty = remaining.find((property) => property.key === 'query')
  const otherProperties = remaining.filter((property) => property.key !== 'query')

  let nextQuery = moved.map((property) => property.raw)

  if (queryProperty) {
    if (!queryProperty.value) return null
    const existingQueryProps = parseObjectProperties(queryProperty.value)
    if (!existingQueryProps) {
      return null
    }
    const movedKeys = new Set(moved.map((property) => property.key))
    if (existingQueryProps.some((property) => movedKeys.has(property.key))) return null
    nextQuery = [...moved.map((property) => property.raw), ...existingQueryProps.map((property) => property.raw)]
  }

  const nextObjectParts = [...otherProperties.map((property) => property.raw), `query: { ${nextQuery.join(', ')} }`]
  return `${hookName}({ ${nextObjectParts.join(', ')} })`
}

export default function transform(root: any) {
  const file = root.source()

  let nextText = file
  let changed = false

  for (const hookName of SUPPORTED_HOOKS) {
    let searchIndex = 0

    while (searchIndex < nextText.length) {
      const callStart = nextText.indexOf(`${hookName}(`, searchIndex)
      if (callStart === -1) break

      const before = nextText[callStart - 1]
      if (before && /[\w$.]/.test(before)) {
        searchIndex = callStart + hookName.length
        continue
      }

      const argsStart = callStart + hookName.length
      const argsEnd = findMatching(nextText, argsStart, '(', ')')
      if (argsEnd === -1) break

      const callText = nextText.slice(callStart, argsEnd + 1)
      const rewritten = rewriteHookCall(callText, hookName)
      if (!rewritten || rewritten === callText) {
        searchIndex = argsEnd + 1
        continue
      }

      nextText = `${nextText.slice(0, callStart)}${rewritten}${nextText.slice(argsEnd + 1)}`
      changed = true
      searchIndex = callStart + rewritten.length
    }
  }

  return changed ? nextText : null
}
