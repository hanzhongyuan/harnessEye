/**
 * Optional DSH plugin. Does not start agents, install providers, wrap execution,
 * register tools, respond to approvals or write to DSH storage.
 */
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

export const name = 'harnesseye-observer'

function safeName(value) {
  if (typeof value !== 'string') return ''
  return /^[@\w][@\w./:-]{0,179}$/.test(value) && !value.includes('://') && !value.includes(':/')
    ? value : 'local-module'
}
function row(entry, preset) {
  return {
    id: safeName(entry.entryId) || safeName(entry.moduleName),
    module: safeName(entry.moduleName),
    phase: ['pending','loading','active','failed','unloading'].includes(entry.fiberPhase) ? entry.fiberPhase : null,
    enabled: entry.enabled === 'conditional' ? 'conditional' : entry.enabled === true,
    preset,
  }
}
async function inventory(ctx) {
  const api = ctx.get('pluginInventory')
  if (api?.list) {
    const snapshot = await api.list()
    const entries = snapshot.entries.map(r => row(r))
    for (const group of snapshot.agentPresets ?? []) {
      for (const item of group.rows) entries.push(row(item, safeName(group.id)))
    }
    return entries
  }
  const manager = ctx.get('pluginManager')
  if (manager?.listPlugins) return (await manager.listPlugins()).map(r => row(r))
  return []
}

const phases = ['pending', 'loading', 'active', 'failed', 'disposed', 'unloading']
// Cordis exposes the actual service bindings on each live fiber. Never read
// implementation values or run a plugin while inspecting the binding graph.
function bindings(ctx, plugins) {
  const entries = ctx.get('loader')?.entries()
  if (!entries) return
  const rows = new Map(plugins.filter(p=>!p.preset).map(p=>[p.id,p]))
  for (const entry of entries) {
    const r = rows.get(safeName(entry.id))
    const fiber = entry.fiber
    if (!r || !fiber) continue
    r.requires = Object.entries(fiber.committed ?? {}).map(([key, impl]) => ({
      service:safeName(key), owner:safeName(impl?.ctx?.fiber?.entry?.id),
    }))
    r.provides = Array.from(fiber.provisions ?? [], p => safeName(p.name))
  }
  // This is an optional Cordis implementation detail. A subscription is not
  // proof of invocation: context filters and early returns may skip listeners.
  const hooks = ctx.events?._hooks
  if (!hooks) return
  for (const [name, observers] of Object.entries(hooks)) {
    if (name.startsWith('internal/') || !Array.isArray(observers)) continue
    for (const hook of observers) {
      if (hook.removed) continue
      let fiber = hook.ctx?.fiber
      for (let i=0;fiber && fiber.entry?.fiber?.uid!==fiber.uid && i<12;i++) {
        if (fiber.uid === fiber.parent?.fiber?.uid) break
        fiber = fiber.parent?.fiber
      }
      const r = rows.get(safeName(fiber?.entry?.id))
      // Cordis can proxy a Fiber from the context. Compare the entry's
      // runtime UID, not the JavaScript identity of the proxy.
      if (!r || fiber?.uid == null || fiber.entry?.fiber?.uid !== fiber.uid) continue
      r.listens ??= []
      if (!r.listens.includes(name) && r.listens.length<120) r.listens.push(safeName(name))
    }
  }
}

export function apply(ctx) {
  const instance = randomUUID()
  const dir = process.env.HARNESSEYE_LIVE_DIR || join(homedir(), '.harnessEye', 'live')
  const path = join(dir, instance + '.json')
  const tmp = path + '.tmp'
  const pulses = []
  const transitions = []
  const dispatches = new Map()
  const attempts = new Map()
  let plugins = []
  let stopped = false, dirty = true, saving, previous = 0, loading = false
  const pulse = (id, type, props) => {
    if (!id || stopped || typeof id !== 'string' || id.length > 512) return
    pulses.push({ id, type: safeName(type), time: Date.now(), ...props })
    if (pulses.length > 160) pulses.shift()
    dirty = true
  }
  ctx.on('session/event', (session, e) => {
    const d = e.data
    pulse(session.id, e.type, {
      seq: e.seq, tool: e.type === 'tool/call' || e.type === 'tool/ptc-dispatch-start' ? safeName(d?.name) : undefined,
      callId: e.type === 'tool/call' ? d?.callId : e.type === 'tool/ptc-dispatch-start' ? d?.subCallId : undefined,
      turn: Number.isSafeInteger(d?.turn) ? d.turn : undefined,
      step: Number.isSafeInteger(d?.step) ? d.step : undefined,
    })
  })
  // Observe dispatch only. Do not join or wrap a waterfall or make decisions.
  ctx.on('internal/dispatch', (_mode, type, args) => {
    try {
      if (typeof type !== 'string') return
      const stats = dispatches.get(type)
      if (stats) {
        stats.count++
        stats.time = Date.now()
      } else if (dispatches.size<512) {
        dispatches.set(type,{ name:safeName(type), count:1, time:Date.now(), mode:safeName(_mode) })
      }
      if (type === 'agent/request-finish') {
        const p = args[0]
        const pending = attempts.get(p.attemptId)
        if (pending) {
          pending.start = p.startTime
          pending.end = p.endTime
        }
      } else if (type === 'tools/pre-execute' || type === 'tools/execute' || type === 'tools/post-execute') {
        const exec = args[0]
        pulse(exec.agent?.session?.id, type, { tool:safeName(exec.name), callId:exec.callId })
      } else if (type === 'agent/pre-step' || type === 'agent/request') {
        const p = args[0]
        pulse(p.agent?.session?.id, type, { turn:p.turn, step:p.step })
      }
    } catch { /* An optional observation must not affect dispatch. */ }
  })
  ctx.on('internal/status', (fiber, old) => {
    try {
      const entry = fiber.entry
      if (!entry?.id || fiber.uid == null || entry.fiber?.uid !== fiber.uid) return
      transitions.push({ id:safeName(entry.id), time:Date.now(), from:phases[old], to:phases[fiber.state] })
      if (transitions.length > 320) transitions.shift()
      dirty = true
    } catch { /* Ignore entries being disposed. */ }
  })
  ctx.on('agent/assistant-stream', ({ agent, frame }) => {
    // Skip all chunks. Neither text nor private reasoning leaves the host.
    if (frame.type === 'start') {
      const meta = { turn:frame.turn, step:frame.step }
      if (attempts.size >= 512) attempts.delete(attempts.keys().next().value)
      attempts.set(frame.attemptId, meta)
      pulse(agent.session.id, 'stream/start', meta)
    } else if (frame.type === 'end') {
      const meta = attempts.get(frame.attemptId)
      attempts.delete(frame.attemptId)
      pulse(agent.session.id, 'stream/end', { ...meta, seq:frame.outcome?.seq })
    }
  })
  ctx.on('tools/result', (exec, result) => {
    pulse(exec.agent?.session?.id, result.isError ? 'execution/error' : 'execution/result', { tool: safeName(exec.name), callId:exec.callId })
  })
  async function refresh() {
    if (loading || stopped) return
    loading = true
    try {
      plugins = (await inventory(ctx)).slice(0, 2500)
      try { bindings(ctx, plugins) } catch { /* Older Cordis builds may omit binding metadata. */ }
    }
    catch { plugins = [] }
    finally { loading = false; dirty = true }
  }
  async function save() {
    await mkdir(dir, { recursive: true, mode: 0o700 })
    const time = Date.now()
    await writeFile(tmp, JSON.stringify({ instance, time, plugins, pulses, transitions, dispatches:[...dispatches.values()] }), { mode: 0o600 })
    await rename(tmp, path)
    previous = time
  }
  function tick() {
    if (stopped || saving || !dirty && Date.now() - previous < 2400) return
    dirty = false
    saving = save().catch(() => { previous = Date.now() }).finally(() => { saving = undefined })
  }
  ctx.effect(() => {
    const timer = setInterval(tick, 250).unref()
    const scan = setInterval(refresh, 8000).unref()
    const ready = setTimeout(refresh, 1200).unref()
    void refresh()
    return async () => {
      stopped = true
      clearInterval(timer)
      clearInterval(scan)
      clearTimeout(ready)
      await saving
      await Promise.allSettled([unlink(path), unlink(tmp)])
    }
  })
}
