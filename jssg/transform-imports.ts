type Specifier = {
  raw: string
  imported: string
  local: string
  alias: string | null
  typePrefix: string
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

function rewriteSpecifiers(
  statement: string,
  rewriter: (specifier: Specifier) => string,
): string {
  const parsed = parseSpecifiers(statement)
  if (!parsed) return statement

  const nextBody = parsed.specifiers.map(rewriter).join(', ')
  return `${statement.slice(0, parsed.start + 1)} ${nextBody} ${statement.slice(parsed.end)}`
}

export default function transform(root: any) {
  const rootNode = root.root()
  const edits: any[] = []

  const imports = rootNode.findAll({
    rule: {
      kind: 'import_statement',
    },
  })

  for (const importNode of imports) {
    const text = importNode.text()
    const sourceInfo = getImportSource(text)
    if (!sourceInfo) continue

    let nextText = text

    if (sourceInfo.source === 'wagmi/chains') {
      nextText = replaceImportSource(nextText, 'viem/chains')
    } else if (DEEP_CONNECTOR_RE.test(sourceInfo.source)) {
      nextText = replaceImportSource(nextText, 'wagmi/connectors')
    }

    if (sourceInfo.source === 'wagmi') {
      nextText = rewriteSpecifiers(nextText, (specifier) => {
        if (specifier.imported !== 'WagmiConfig') return specifier.raw
        const aliasPart = specifier.alias ? ` as ${specifier.alias}` : ''
        return `${specifier.typePrefix}WagmiProvider${aliasPart}`
      })
    }

    if (nextText !== text) {
      edits.push(importNode.replace(nextText))
    }
  }

  return edits.length > 0 ? rootNode.commitEdits(edits) : null
}
