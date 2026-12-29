import { isReplacementSurfaceEvent, type SessionEvent } from '@deepseek-ai/dsh-session'
import { events, toolInfo } from '../shared/catalog.ts'
import type { Mark, Trace, Status, SessionInfo } from '../shared/schema.ts'
import { argumentsPreview, clean, list, num, record, str, visibleText } from './privacy.ts'

export type Envelope = {
  seq: number, time: number, type: string, data: unknown, surfaceOp?: unknown,
  sourceEventSeqs?: readonly number[],
}

const endings = new Map<string, [Status, string]>([
  ['completed', ['ok','已完成']], ['error', ['error','执行失败']], ['blocked', ['denied','已阻止']],
  ['aborted',['stopped','已取消']], ['interrupted',['stopped','意外中断']],
  ['max-tokens',['stopped','达到输出上限']], ['forked',['note','已分叉']],
])
const decision = new Map([
  ['allowed-once','仅允许本次'], ['rejected','已拒绝'], ['cancelled','已取消'], ['unavailable','无法获得批准'],
])
const key = (s: unknown) => str(s) || undefined

/** Build searchable previews while preserving exact links to the original records. */
export function project(session: SessionInfo, log: readonly Envelope[], inherited = 0): Trace {
  const marks: Mark[] = []
  let turn: number | undefined, step: number | undefined
  let title: string | undefined, prompt: string | undefined, label: string | undefined, mode: string | undefined
  let model = ''
  const text = clean, content = visibleText, input = argumentsPreview
  const calls = new Map<string, string>()
  const ref = (id: string | undefined) => JSON.stringify([turn, step, id])
  for (const event of log) {
    const { type, data, seq, time } = event
    const d = record(data)
    const msg = record(d.message), source = record(msg.source)
    if (type === 'turn/start') { turn = num(d.turn); step = undefined }
    if (type === 'step/start') step = num(d.step)
    const [fallback, plugin] = Object.hasOwn(events, type) ? events[type] : [clean(type), undefined]
    const m: Mark = {
      seq, at: time, type, title: fallback, plugin: plugin || undefined, kind: 'other', status: 'note',
      turn: num(d.turn) ?? turn, step: num(d.step) ?? step,
      linked: event.sourceEventSeqs?.length ? event.sourceEventSeqs.slice() : undefined,
      inherited: seq < inherited || undefined,
    }
    marks.push(m)
    // A replacement revises the model surface. It is not another reply or tool run.
    if (isReplacementSurfaceEvent(event as SessionEvent)) {
      m.title = '替换模型上下文'
      m.kind = 'context'
      m.plugin = 'session'
      continue
    }
    switch (type) {
      case 'turn/start':
      case 'turn/end': {
        m.title = type === 'turn/start' ? '开始任务' : '结束任务'
        m.kind = 'turn'
        m.plugin = 'agent-loop'
        m.key = num(d.turn)?.toString()
        if (type === 'turn/start') m.status = 'pending'
        else {
          const reason = record(d.reason)
          const [state, detail] = endings.get(str(reason.kind)) ?? ['note', clean(reason.kind)]
          m.status = state
          m.summary = detail
          m.output = text(record(reason.error).message) || detail
          turn = undefined
          step = undefined
        }
        break
      }
      case 'step/start':
      case 'step/end':
        m.title = type === 'step/start' ? '开始步骤' : '结束步骤'
        m.kind = 'step'
        m.plugin = 'agent-loop'
        m.key = m.turn + '/' + m.step
        m.status = type === 'step/start' ? 'pending' : 'note'
        if (type === 'step/end') step = undefined
        break
      case 'user/message': {
        const origin = str(record(d.source).kind)
        const human = ['user','human','input',''].includes(origin)
        const contexts = new Map([
          ['time-context', ['时间上下文','']], ['skill-catalog',['技能目录','skill']],
          ['runtime-context',['运行环境','session-environment']], ['working-directory',['工作目录','working-directory-context']],
          ['agent-instructions',['智能体指令','agent-instructions']],
        ])
        const context = contexts.get(origin)
        m.title = human ? '用户消息' : context?.[0] ?? '注入消息'
        m.kind = human ? 'message' : 'context'
        m.plugin = human ? 'session' : context?.[1] || undefined
        if (!human) m.summary = origin
        m.input = content(d.content)
        if (human && !m.inherited && m.input && !prompt) prompt = clean(m.input, 60)
        break
      }
      case 'request/context':
      case 'request/header': {
        const h = record(d.header)
        const config = type === 'request/context' ? d : record(h.config)
        model = clean(config.model) || model
        m.title = type === 'request/context' ? '模型上下文' : '请求配置'
        m.kind = 'context'
        m.model = model
        m.plugin = 'llm'
        const count = list(h.tools).length
        const summary = [clean(config.provider), model, count ? count + ' 个可用工具' : '', num(d.contextWindow) ? d.contextWindow + ' 上下文' : '']
        m.summary = summary.filter(Boolean).join(' · ')
        m.output = list(h.tools).slice(0, 80).map(t => clean(record(t).name)).filter(Boolean).join('、')
        break
      }
      case 'assistant/message':
      case 'assistant/attempt': {
        const stream = list(d.stream)
        const first = record(stream[0])
        const finish = record(record(stream.at(-1)).chunk)
        const reason = record(finish.reason)
        const usage = record(d.usage ?? finish.usage)
        const incoming = num(usage.inputTokens), outgoing = num(usage.outputTokens)
        if (incoming !== undefined && outgoing !== undefined) {
          m.usage = { input: incoming, output: outgoing, total: num(usage.totalTokens) ?? incoming + outgoing, cached: num(usage.cacheReadTokens) }
        }
        m.firstAt = num(first.time0) ?? num(first.time)
        m.model = clean(source.model) || model || undefined
        m.kind = 'model'
        m.plugin = 'llm'
        m.status = d.interrupted || reason.kind === 'aborted' ? 'stopped' : reason.kind === 'error' ? 'error' :
          type === 'assistant/attempt' ? 'note' : 'ok'
        m.title = type === 'assistant/attempt' ? '未采纳的模型尝试' : '模型回复'
        const names = list(msg.content).filter(b => record(b).type === 'tool-call').map(b => clean(record(b).name, 80))
        m.summary = names.length ? '请求调用 ' + names.slice(0, 6).join('、') : clean(reason.kind)
        m.output = content(msg.content) || text(record(reason.failure).message)
        break
      }
      case 'tool/call':
      case 'tool/result':
      case 'tool/ptc-dispatch':
      case 'tool/ptc-dispatch-start': {
        const nested = type.startsWith('tool/ptc-')
        const start = type === 'tool/call' || type === 'tool/ptc-dispatch-start'
        m.key = nested ? key(d.subCallId) : key(d.callId ?? msg.toolCallId ?? source.callId)
        m.parent = key(d.parentCallId)
        const name = clean(d.name, 120) || calls.get(ref(m.key)) || ''
        if (start && m.key) calls.set(ref(m.key), name)
        const [owner, title] = toolInfo(name)
        m.plugin = owner
        m.title = (nested ? '嵌套 · ' : '') + title
        m.kind = 'tool'
        m.summary = name
        m.status = start ? 'pending' : msg.isError || d.isError || d.error ? 'error' : 'ok'
        if (start) m.input = input(nested ? JSON.stringify(d.arguments) : d.arguments)
        else m.output = [clean(record(d.error).code), content(nested ? d.content : msg.content)].filter(Boolean).join('\n')
        break
      }
      case 'approval/asked':
      case 'approval/decided':
        m.kind = 'approval'
        m.plugin = 'approval'
        m.key = key(d.id)
        m.parent = key(d.callId)
        m.title = '操作审批'
        m.summary = clean(d.toolName) || undefined
        if (type === 'approval/asked') {
          m.status = 'pending'
          m.input = text(d.reason)
        } else {
          m.status = d.outcome === 'allowed-once' ? 'ok' : 'denied'
          m.output = decision.get(str(d.outcome)) ?? clean(d.outcome)
        }
        break
      case 'llm/retry':
      case 'llm/retry-started':
        m.plugin = 'llm-retry'
        m.key = key(d.retryId)
        m.title = type === 'llm/retry' ? '安排模型重试' : '发起模型重试'
        m.summary = num(d.delayMs) === undefined ? undefined : '等待 ' + d.delayMs + ' ms'
        m.status = 'retry'
        m.input = text(record(d.failure).message)
        break
      case 'subagent/catalog':
      case 'subagent/descriptor':
        m.title = type === 'subagent/catalog' ? '登记子智能体' : '子智能体身份'
        m.kind = 'delegate'
        m.plugin = 'subagent'
        m.peer = key(d.childId)
        m.summary = [text(d.name) || text(d.label), clean(d.mode)].filter(Boolean).join(' · ')
        if (type === 'subagent/descriptor' && !m.inherited) {
          label = text(d.label, 60) || undefined
          mode = clean(d.mode)
        }
        break
      case 'compaction/start':
      case 'compaction/end':
        m.kind = 'context'
        m.key = key(d.compactionId)
        m.plugin = 'compaction-basic'
        m.title = '压缩上下文'
        m.status = type === 'compaction/start' ? 'pending' : d.error ? 'error' : 'ok'
        m.output = text(d.error)
        break
      case 'command/run':
      case 'command/done':
        m.plugin = 'commands'
        m.title = '斜杠命令'
        m.key = key(d.commandId)
        m.status = type === 'command/run' ? 'pending' : d.kind === 'error' ? 'error' : 'ok'
        m.summary = clean(d.name) || undefined
        m.input = text(d.args)
        m.output = text(d.text, 1800)
        break
      case 'hook/invoked':
      case 'hook/result':
        m.title = '执行钩子'
        m.key = JSON.stringify([m.turn, d.point, d.handlerId])
        m.summary = clean(d.point)
        m.status = type === 'hook/invoked' ? 'pending' : num(d.exitCode) ? 'error' : 'note'
        m.output = clean(d.decision)
        break
      case 'job/registered':
      case 'job/settled':
        m.title = '后台作业'
        m.plugin = 'jobs'
        m.key = key(d.jobId)
        m.status = type === 'job/registered' ? 'pending' : d.status === 'failed' ? 'error' : d.status === 'killed' ? 'stopped' : 'ok'
        m.summary = text(d.label)
        m.output = text(d.detail)
        break
      case 'session/title':
        title = text(d.title, 90) || title
        m.output = title
        break
      case 'system/message':
      case 'developer/message':
        m.kind = 'context'
        m.summary = content(msg.content) || '查看原始事件'
        break
      default:
        if (type.startsWith('plugin:')) {
          m.title = '插件事件 · ' + clean(type.slice(7))
          m.output = text(JSON.stringify(data,null,2),4000)
        } else if (type.startsWith('team/')) m.kind = 'delegate'
        else if (type.startsWith('compaction/')) m.kind = 'context'
    }
  }
  return { session: { ...session, title: title || prompt || label || session.title }, marks, label, mode }
}
