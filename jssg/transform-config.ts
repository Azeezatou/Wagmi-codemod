const TODO_COMMENT =
  '// TODO: wagmi-v2-migration — configureChains could not be automatically\n' +
  '// migrated. See ai-instructions.md for manual steps.\n'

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

function replaceNamedImport(text: string, source: string, replacement: (names: string[]) => string[]): string {
  const importPattern = new RegExp(`import\\s*\\{([\\s\\S]*?)\\}\\s*from\\s*['"]${source}['"]`)
  const match = text.match(importPattern)
  if (!match) return text

  const names = match[1]
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  const nextNames = replacement(names)
  return text.replace(importPattern, `import { ${nextNames.join(', ')} } from '${source}'`)
}

function ensureNamedImport(text: string, source: string, name: string): string {
  return replaceNamedImport(text, source, (names) => {
    if (names.includes(name)) return names
    return [...names, name]
  })
}

function addTodoIfMissing(text: string): string {
  if (text.includes('configureChains could not be automatically')) return text
  return `${TODO_COMMENT}${text}`
}

function renameWagmiConfigJsx(text: string): string {
  let nextText = text
  nextText = replaceNamedImport(nextText, 'wagmi', (names) =>
    names.map((name) => (name === 'WagmiConfig' ? 'WagmiProvider' : name)),
  )
  return nextText
    .replace(/<WagmiConfig\b/g, '<WagmiProvider')
    .replace(/<\/WagmiConfig>/g, '</WagmiProvider>')
}

function tryMigrateConfigureChains(text: string): string | null {
  const configureMatch = text.match(/\b(?:const|let|var)\s+\{([^}]+)\}\s*=\s*configureChains\s*\(/)
  if (!configureMatch || configureMatch.index == null) return null

  const destructured = configureMatch[1]
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)

  const requiredBindings = ['chains', 'provider', 'webSocketPublicClient']
  if (!requiredBindings.every((binding) => destructured.includes(binding))) {
    return addTodoIfMissing(text)
  }

  const configureCallStart = text.indexOf('configureChains(', configureMatch.index)
  const configureArgsStart = configureCallStart + 'configureChains'.length
  const configureArgsEnd = findMatching(text, configureArgsStart, '(', ')')
  if (configureArgsEnd === -1) return addTodoIfMissing(text)

  const semicolonEnd = text.indexOf(';', configureArgsEnd)
  const newlineEnd = text.indexOf('\n', configureArgsEnd)
  const configureStatementEnd =
    semicolonEnd !== -1 && (newlineEnd === -1 || semicolonEnd < newlineEnd)
      ? semicolonEnd
      : newlineEnd
  if (configureStatementEnd === -1) return addTodoIfMissing(text)

  const argsText = text.slice(configureArgsStart + 1, configureArgsEnd)
  const args = splitTopLevel(argsText)
  if (args.length < 2) return addTodoIfMissing(text)

  const chainsArg = args[0].trim()
  if (!chainsArg.startsWith('[') || !chainsArg.endsWith(']') || chainsArg.includes('...')) {
    return addTodoIfMissing(text)
  }

  const chainItems = splitTopLevel(chainsArg.slice(1, -1))
  if (
    chainItems.length === 0 ||
    chainItems.some((item) => item.includes('(') || item.includes('{') || item.includes('...'))
  ) {
    return addTodoIfMissing(text)
  }

  const createClientCallStart = text.indexOf('createClient(')
  if (createClientCallStart === -1) return addTodoIfMissing(text)

  const createClientArgsStart = createClientCallStart + 'createClient'.length
  const createClientArgsEnd = findMatching(text, createClientArgsStart, '(', ')')
  if (createClientArgsEnd === -1) return addTodoIfMissing(text)

  const createClientArgs = text.slice(createClientArgsStart + 1, createClientArgsEnd).trim()
  const properties = parseObjectProperties(createClientArgs)
  if (!properties) return addTodoIfMissing(text)

  const keptProperties = properties.filter(
    (property) =>
      property.key !== 'provider' &&
      property.key !== 'webSocketPublicClient' &&
      property.key !== 'chains' &&
      property.key !== 'transports',
  )

  const transportEntries = chainItems.map((item) => `[${item.trim()}.id]: http()`)
  const nextProperties = [
    `chains: ${chainsArg}`,
    `transports: { ${transportEntries.join(', ')} }`,
    ...keptProperties.map((property) => property.raw),
  ]

  const nextCreateConfig = `createConfig({\n  ${nextProperties.join(',\n  ')}\n})`

  let nextText =
    text.slice(0, createClientCallStart) +
    nextCreateConfig +
    text.slice(createClientArgsEnd + 1)
  nextText =
    nextText.slice(0, configureMatch.index) +
    nextText.slice(configureStatementEnd + 1)

  nextText = replaceNamedImport(nextText, 'wagmi', (names) => {
    const nextNames = names.filter((name) => name !== 'configureChains' && name !== 'createClient')
    if (!nextNames.includes('createConfig')) nextNames.push('createConfig')
    if (!nextNames.includes('http')) nextNames.push('http')
    return nextNames
  })

  return nextText
}

function simpleRenameCreateClient(text: string): string {
  let nextText = text.replace(/\bcreateClient\s*\(/g, 'createConfig(')
  nextText = replaceNamedImport(nextText, 'wagmi', (names) =>
    names.map((name) => (name === 'createClient' ? 'createConfig' : name)),
  )
  return nextText
}

export default function transform(root: any) {
  const file = root.source()

  let nextText = renameWagmiConfigJsx(file)
  const hadConfigureChains = /\bconfigureChains\s*\(/.test(nextText)

  if (hadConfigureChains) {
    const migrated = tryMigrateConfigureChains(nextText)
    if (migrated) nextText = migrated
  } else {
    nextText = simpleRenameCreateClient(nextText)
  }

  return nextText !== file ? nextText : null
}
