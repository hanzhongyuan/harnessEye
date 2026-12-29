// Usage: node scripts/catalog.mjs <unpacked @deepseek-ai/dsh> <unpacked @deepseek-ai/dsh-base>
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const [, , cli, base] = process.argv
const read = (root, file) => readFileSync(join(root, file), 'utf8').replaceAll('\r\n', '\n')
const { version, name } = JSON.parse(read(cli, 'package.json'))
const manifest = JSON.parse(read(base, 'package.json'))
assert.equal(name, '@deepseek-ai/dsh')
assert.equal(manifest.name, '@deepseek-ai/dsh-base')
assert.equal(manifest.version, version)
const patch = read(base, 'cordis.patch.yml')
// Read only literal row names. Never evaluate JS expressions or import plugin code.
const rows = Array.from(patch.matchAll(/^    - id: ([\w-]+)\n      name: '([^']+)'/gm), ([, id, module]) => ({ id, module }))
assert.equal(rows.length, patch.match(/^    - id:/gm)?.length)
assert(rows.length && new Set(rows.map(p => p.id)).size === rows.length)
const paths = {}
const inject = {}
let current
for (const line of read(cli, 'docs/config-catalog.zh.md').split('\n')) {
  if (line.startsWith('## ')) current = line.match(/^## \x60(@deepseek-ai\/[^\x60]+)\x60/)?.[1]
  const path = line.match(/\]\(\.\.\/(packages\/[\w-]+\/[\w-]+)\/src\//)?.[1]
  if (line.startsWith('| ')) {
    const key = line.match(/^\| \x60(@deepseek-ai\/[^\x60]+)\x60/)?.[1]
    if (key && path) paths[key] = path
  } else if (current && line.startsWith('- ')) {
    if (line.includes('source') && path) paths[current] = path
    if (line.startsWith('- \x60inject\x60')) inject[current] = [...line.matchAll(/\x60([\w.]+)\x60/g)].slice(1).map(m => m[1])
  }
}
const baseCount = rows.length
// The web, SDK and experimental profiles also ship tools outside dsh-base.
// Preserve each package mapping, including names shared by multiple packages.
const tools = []
for (const line of read(cli, 'docs/tool-catalog.zh.md').split('\n')) {
  if (!line.startsWith('| \x60@deepseek-ai/')) continue
  const [, owner, names, dependencies] = line.split('|')
  const module = owner.trim().replaceAll('\x60','')
  let row = rows.find(r=>r.module === module)
  if (!row) {
    row = {id:module.replace('@deepseek-ai/dsh-',''),module}
    rows.push(row)
  }
  const deps = [...dependencies.matchAll(/ctx\.([A-Za-z0-9_]+)/g)].map(m=>m[1])
  inject[module] = [...new Set([...(inject[module] ?? []),...deps])]
  for (const [,name] of names.matchAll(/\x60(\w+)\x60/g)) {
    const plugin = name==='plugin_manager' ? 'tool-plugin-manager' : row.id
    tools.push({name,plugin})
  }
}
assert(rows.length === new Set(rows.map(p=>p.id)).size)
assert(tools.some(t=>t.name==='run_code' && t.plugin==='tool-registry-ptc'))
assert(tools.some(t=>t.name==='apply_patch' && t.plugin==='tool-fs'))
const ids = new Map()
for (const row of rows) {
  const leaf = row.module.replace('@deepseek-ai/dsh-', '').split('/')[0]
  const key = paths[row.module]?.split('/').pop() ?? leaf
  if (!ids.has(key)) ids.set(key, [])
  ids.get(key).push(row.id)
}
const references = field => [...field.matchAll(/\]\(\.\.\/packages\/[^/]+\/([^)]+)\)/g)].flatMap(([, name]) => ids.get(name) ?? [])
const services = []
for (const line of read(cli, 'docs/capability-seams.zh.md').split('\n')) {
  if (!line.startsWith('| `ctx.')) continue
  const [, name, , owner, providers, consumers] = line.split('|')
  const declared = references(owner), implementsService = references(providers), uses = references(consumers)
  if (!declared.length && !implementsService.length) continue
  services.push({ name: name.trim().replaceAll('`', ''), declared, providers: implementsService, uses })
}
assert(services.some(s => s.name === 'ctx.tools' && s.uses.includes('agent-loop')))
const entries = rows.map(row => ({ ...row, path: paths[row.module], inject: inject[row.module] }))
writeFileSync(new URL('../shared/base.json', import.meta.url), JSON.stringify({ version, baseCount, entries, services, tools }, null, 2) + '\n')
writeFileSync(new URL('../docs/DeepSeek-LICENSE.txt', import.meta.url), read(cli, 'LICENSE').trim() + '\n')
console.log({ version, baseCount, entries: entries.length, services: services.length, tools: new Set(tools.map(t=>t.name)).size })
