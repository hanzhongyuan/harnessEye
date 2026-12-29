export type Fields = Record<string, unknown>
export function record(value: unknown): Fields {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {}
}
export function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}
export function num(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}
export function str(value: unknown) {
  return typeof value === 'string' ? value : ''
}

// Previews only. The full persisted value is available on demand.
export function clean(value: unknown, max = 256) {
  const text = str(value)
  return text.length > max ? text.slice(0, max) + '\n…（已截断）' : text
}

export function visibleText(value: unknown) {
  // The timeline preview uses text blocks. Other content remains in event details.
  return clean(list(value).filter(v => record(v).type === 'text')
    .map(v => str(record(v).text)).join('\n'), 6000)
}

export function argumentsPreview(raw: unknown) {
  const input = str(raw)
  if (!input) return ''
  try {
    const parsed: unknown = JSON.parse(input)
    return clean(JSON.stringify(parsed, null, 2), 4000)
  } catch { return clean(input, 4000) }
}
