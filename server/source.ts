import { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { JsonlSessionPersistence } from '@deepseek-ai/dsh-session-persistence-jsonl'
import { createHash } from 'node:crypto'
import { basename } from 'node:path'
import { stat } from 'node:fs/promises'
import { version } from '../shared/catalog.ts'
import type { Overview, SessionInfo, Trace } from '../shared/schema.ts'
import { project, type Envelope } from './project.ts'
import { clean } from './privacy.ts'
import { hosts } from './live.ts'

export interface Source {
  list(): Promise<Overview>
  trace(id: string): Promise<Trace | undefined>
  log(id: string): Promise<readonly Envelope[] | undefined>
  close(): Promise<void>
}

export function localSource(root: string, liveDir: string | undefined, raw: boolean): Source {
  // The official provider may clean deletion residues while listing. The CLI
  // therefore starts this reader without any filesystem write permission.
  if (!process.permission || process.permission.has('fs.write') || process.permission.has('fs.write', root)) {
    throw new Error('请通过 npm start 启动受限的只读进程。')
  }
  const ctx = new Context()
  const store = new JsonlSessionPersistence(ctx, { root, compression: raw ? 'none' : 'zstd' })
  const known = new Map<string, SessionInfo>()
  const titles = new Map<string, string>()
  const recent = new Map<string, Trace>()
  const latest = new Map<string, readonly Envelope[]>()
  const reads = new Map<string, Promise<Trace>>()
  let refresh: Promise<Overview> | undefined

  async function load(info: SessionInfo) {
    const saved = recent.get(info.id)
    if (saved && saved.session.revision === info.revision) return saved
    const key = JSON.stringify([info.id, info.revision])
    let request = reads.get(key)
    if (!request) {
      request = (async () => {
        const h = await store.open(info.id as SessionId, 'read')
        try {
          const { events } = await h.read()
          const data = project(info, events, h.inheritedEventCount)
          if (known.get(info.id)?.revision === info.revision) {
            latest.clear()
            latest.set(info.id, events)
            titles.set(info.id, data.session.title)
            recent.delete(info.id)
            recent.set(info.id, data)
            if (recent.size > 6) recent.delete(recent.keys().next().value!)
          }
          return data
        } finally { await h.close() }
      })().finally(() => { reads.delete(key) })
      reads.set(key, request)
    }
    return request
  }

  async function scan(): Promise<Overview> {
    const live = liveDir ? await hosts(liveDir) : []
    const sessions: SessionInfo[] = []
    const base = { mode: 'sessions' as const, sessions, hosts: live, version }
    try {
      const snapshots = await store.list()
      for (const { header: h, location, revision } of snapshots) {
        const previous = known.get(h.id)
        const stamp = createHash('sha256').update(revision).digest('hex').slice(0, 24)
        let updated = previous?.revision === stamp ? previous.updated : undefined
        if (updated === undefined && location?.path) {
          updated = await stat(location.path).then(s => Math.round(s.mtimeMs), () => undefined)
        }
        const fallback = (h.origin === 'subagent' ? '子智能体' : h.origin === 'side' ? '旁支会话' : '会话') + ' · ' + h.id.slice(-7)
        sessions.push({
          id: h.id, title: titles.get(h.id) || fallback, origin: h.origin, parent: h.parentSession,
          created: h.createdAt, updated: updated ?? h.createdAt, format: h.version,
          project: h.cwd ? clean(basename(h.cwd), 70) : undefined,
          preset: h.agentPreset ? clean(h.agentPreset, 60) : undefined,
          revision: stamp,
        })
      }
      sessions.sort((a,b) => b.updated - a.updated || a.id.localeCompare(b.id))
      known.clear()
      for (const s of sessions) known.set(s.id, s)
      for (const id of titles.keys()) if (!known.has(id)) { titles.delete(id); recent.delete(id); latest.delete(id) }
      return base
    } catch {
      known.clear()
      return { ...base, sessions: [], notice: '无法读取会话目录。请检查目录、DSH 版本和压缩格式，普通 JSONL 请加 --raw。' }
    }
  }

  return {
    list() { return refresh ??= scan().finally(() => { refresh = undefined }) },
    async trace(id) {
      const info = known.get(id)
      if (!info) return
      try { return await load(info) }
      catch {
        return { session: info, marks: [], message: '这份日志暂时无法读取。请检查版本、文件完整性及访问权限。' }
      }
    },
    async log(id) {
      if (!known.has(id)) return
      const cached = latest.get(id)
      if (cached && known.get(id)?.revision === recent.get(id)?.session.revision) return cached
      const h = await store.open(id as SessionId, 'read')
      try { return (await h.read()).events }
      finally { await h.close() }
    },
    async close() {
      await refresh
      await Promise.allSettled(reads.values())
      await ctx.fiber.dispose()
    },
  }
}
