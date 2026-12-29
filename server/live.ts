import { open, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { HostInfo } from '../shared/schema.ts'
import { clean, list, num, record, str } from './privacy.ts'

/** Only fresh observer snapshots. Neither caller-provided paths nor plugin configuration are sent to the UI. */
export async function hosts(dir: string): Promise<HostInfo[]> {
  const files = await readdir(dir, { withFileTypes: true }).catch(() => [])
  const active: HostInfo[] = []
  for (const file of files) {
    if (!file.isFile() || !/^[\da-f-]{36}\.json$/.test(file.name)) continue
    const handle = await open(join(dir, file.name), 'r').catch(() => undefined)
    if (!handle) continue
    try {
      const stat = await handle.stat()
      if (stat.size > 2_000_000 || Math.abs(Date.now() - stat.mtimeMs) > 10000) continue
      const data = record(JSON.parse(await handle.readFile('utf8')))
      const instance = str(data.instance), time = num(data.time)
      if (file.name !== instance + '.json' || !time || Math.abs(Date.now() - time) > 10000) continue
      const host: HostInfo = { instance, time, plugins: [], pulses: [], transitions:[], dispatches:[] }
      for (const value of list(data.plugins).slice(0, 2500)) {
        const row = record(value)
        if (!row.module || !row.id) continue
        host.plugins.push({
          id: clean(row.id), module: clean(row.module), phase: clean(row.phase) || null,
          enabled: row.enabled === 'conditional' ? 'conditional' : row.enabled === true,
          preset: clean(row.preset) || undefined,
          requires: Array.isArray(row.requires) ? row.requires.map(r=>({
            service:clean(record(r).service), owner:clean(record(r).owner) || undefined,
          })) : undefined,
          provides: Array.isArray(row.provides) ? row.provides.map(s=>clean(s)) : undefined,
          listens: Array.isArray(row.listens) ? row.listens.map(s=>clean(s)) : undefined,
        })
      }
      for (const value of list(data.pulses).slice(-160)) {
        const e = record(value)
        if (!str(e.id) || !str(e.type) || !num(e.time)) continue
        host.pulses.push({
          id: str(e.id).slice(0,512), time: num(e.time)!, type: clean(e.type),
          seq: num(e.seq), turn: num(e.turn), step: num(e.step), tool: clean(e.tool) || undefined,
          callId: str(e.callId) || undefined, start:num(e.start), end:num(e.end),
        })
      }
      for (const value of list(data.transitions).slice(-320)) {
        const change = record(value)
        if (num(change.time) && str(change.id)) host.transitions.push({
          id: clean(change.id), time:num(change.time)!, from:clean(change.from), to:clean(change.to),
        })
      }
      for (const value of list(data.dispatches).slice(0,512)) {
        const item = record(value)
        if (num(item.time) && num(item.count) && str(item.name)) host.dispatches.push({
          name:clean(item.name), time:num(item.time)!, count:num(item.count)!, mode:clean(item.mode),
        })
      }
      active.push(host)
    } catch { /* The host may disappear or rotate its snapshot while we read. */ }
    finally { await handle.close() }
  }
  return active.sort((a,b) => a.instance.localeCompare(b.instance))
}
