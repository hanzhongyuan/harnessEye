import type { Mark, Pulse, Span, Status } from './schema.ts'

const pairs: Record<string, string> = {
  'turn/end': 'turn/start',
  'step/end': 'step/start',
  'tool/result': 'tool/call',
  'tool/ptc-dispatch': 'tool/ptc-dispatch-start',
  'approval/decided': 'approval/asked',
  'compaction/end': 'compaction/start',
  'command/done': 'command/run',
  'hook/result': 'hook/invoked',
  'job/settled': 'job/registered',
  'llm/retry-started': 'llm/retry',
}
const opens = new Set(Object.values(pairs))

/** One Session only. Never pair by display name, array position or wall clock. */
export function spansOf(marks: Mark[], pulses: readonly Pulse[] = []): Span[] {
  const spans: Span[] = []
  const pending = new Map<string, Span[]>()
  const bySeq = new Map<number, Span>()
  for (const mark of marks) {
    const start = Object.hasOwn(pairs, mark.type) ? pairs[mark.type] : undefined
    const type = start ?? mark.type
    const key = JSON.stringify([type, mark.key, mark.inherited,
      type === 'tool/call' || type === 'tool/ptc-dispatch-start' ? [mark.turn, mark.step,mark.parent] : null])
    if (start) {
      const candidates = pending.get(key) ?? []
      // A source reference is authoritative, including when providers reuse tool call IDs.
      const sources = mark.linked?.map(n => bySeq.get(n)).filter((s):s is Span=>s?.type===start)
      const choices = sources?.length ? sources.filter(s=>s.key===mark.key && s.finishSeq===undefined) : candidates
      const first = choices.length===1 ? choices[0] : undefined
      if (first && first.finishSeq === undefined && first.inherited === mark.inherited &&
          (!mark.key || mark.key === first.key) &&
          (mark.kind !== 'tool' || (first.turn === mark.turn && first.step === mark.step && first.parent===mark.parent))) {
        first.finishSeq = mark.seq
        first.finishType = mark.type
        first.end = mark.at
        first.output = mark.output
        first.status = mark.type === 'llm/retry-started' ? 'retry' : mark.status
        first.summary = mark.summary ?? first.summary
        first.eventCount = 2
        pending.set(key, candidates.filter(s => s !== first))
        continue
      }
    }
    const span: Span = { ...mark }
    if (opens.has(mark.type) && mark.key) {
      const waiting = pending.get(key) ?? []
      waiting.push(span)
      pending.set(key, waiting)
      bySeq.set(mark.seq, span)
    }
    if (mark.firstAt !== undefined && mark.firstAt <= mark.at) {
      span.at = mark.firstAt
      span.end = mark.at
    }
    spans.push(span)
  }
  if (pulses.length) attachEvidence(spans, pulses)
  return spans
}

// The caller scopes both inputs to one Session. Stream settlement reports its
// actual seq. Tool IDs are linked only after observing a matching call marker.
function attachEvidence(spans: Span[], pulses: readonly Pulse[]) {
  const rows = new Map(spans.map(s=>[s.seq,s]))
  const calls = new Map<string,Span>()
  for (const p of pulses) {
    const row = p.seq === undefined ? undefined : rows.get(p.seq)
    if (p.type === 'stream/end' && row?.kind === 'model' && p.turn === row.turn && p.step === row.step
      && p.start !== undefined && p.end !== undefined && p.end >= p.start) {
      row.at = p.start
      row.end = p.end
      row.timedRequest = true
    }
    if ((p.type === 'tool/call'||p.type === 'tool/ptc-dispatch-start') && p.callId) {
      calls.delete(p.callId)
      if (row?.type === p.type && row.key === p.callId && (p.type==='tool/ptc-dispatch-start' || row.turn === p.turn && row.step === p.step))
        calls.set(p.callId,row)
    } else if (p.callId && (p.type.startsWith('tools/') || p.type.startsWith('execution/'))) {
      const call = calls.get(p.callId)
      if (!call) continue
      call.live ??= []
      call.live.push(p)
      if (p.type.startsWith('execution/')) calls.delete(p.callId)
    }
  }
}

export const statusText: Record<Status, string> = {
  ok: '已完成', pending: '待确认', stopped: '已中断', denied: '未获准',
  error: '失败', note: '已记录', retry: '重试',
}

export function briefTime(ms?: number) {
  if (ms === undefined) return '—'
  return new Date(ms).toLocaleTimeString('zh-CN', { hour12: false })
}

export function duration(ms?: number) {
  if (ms === undefined || ms < 0) return '—'
  if (ms < 1000) return ms + ' ms'
  if (ms < 60000) return (ms / 1000).toFixed(ms < 10000 ? 2 : 1) + ' 秒'
  if (ms >= 3600000) return Math.floor(ms / 3600000) + ' 小时 ' + Math.floor(ms % 3600000 / 60000) + ' 分'
  return Math.floor(ms / 60000) + ' 分 ' + Math.floor(ms % 60000 / 1000) + ' 秒'
}

export function matchText(query: string, ...values: unknown[]) {
  const text = values.join(' ').normalize('NFKC').toLowerCase()
  return query.trim().normalize('NFKC').toLowerCase().split(/\s+/).every(word => text.includes(word))
}
