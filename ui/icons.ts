import { Boxes, Bot, FileText, FilePenLine, Globe2, Layers3, ListChecks, MessageSquareText, NotebookTabs, Package, Search, Settings2, ShieldCheck, Sparkles, Terminal, Workflow, UsersRound, Database, Clock3, PauseCircle, Wrench, BookOpenCheck, CodeXml, BrainCircuit, Split, SquareCheckBig, Play, FileSearch2, Waypoints, RefreshCcw, Plug } from 'lucide-vue-next'
import type { Mark } from '../shared/schema.ts'
import { byPlugin, type Group } from '../shared/catalog.ts'

export const groupIcons = { agent: Bot, model: BrainCircuit, tool: Wrench, control: ShieldCheck, session: Database, system: Settings2 }
export function iconFor(id: string, group: Group = 'system') {
  const special = new Map([
    ['tool-fs', FileText], ['tool-fs-search',FileSearch2], ['agent-loop',Workflow], ['llm',Sparkles],
    ['session',MessageSquareText], ['subagent',UsersRound], ['tool-subagent',Split], ['tool-subagent-fork',Split],
    ['approval',ShieldCheck], ['tool-web',Globe2], ['tool-bash',Terminal], ['tool-pwsh',Terminal],
    ['tool-todo',ListChecks], ['llm-retry',RefreshCcw], ['compaction-basic',Layers3], ['goal',SquareCheckBig],
    ['commands', CodeXml], ['plugin-manager',Boxes], ['system-prompt',BookOpenCheck], ['skill',Package],
    ['time-context',Clock3], ['agent-instructions',NotebookTabs], ['tool-registry-native',Waypoints],
  ])
  return special.get(id) ?? groupIcons[group]
}
export function markIcon(m:Mark) {
  if (m.kind === 'tool' && ['write','edit'].includes(m.summary ?? '')) return FilePenLine
  if (m.kind === 'turn') return m.type === 'turn/start' ? Play : SquareCheckBig
  if (m.kind === 'step') return Workflow
  if (m.kind === 'approval') return ShieldCheck
  if (m.kind === 'model') return Sparkles
  if (m.kind === 'message') return MessageSquareText
  if (m.kind === 'delegate') return UsersRound
  if (m.type === 'llm/retry') return RefreshCcw
  if (m.type === 'llm/retry-started') return PauseCircle
  if (m.type === 'tool/call' && m.summary === 'grep') return Search
  if (!m.plugin) return Plug
  return iconFor(m.plugin,byPlugin.get(m.plugin)?.group)
}

export function colorFor(m:Mark) {
  if (m.status === 'error' || m.status === 'denied') return 'danger'
  if (m.type === 'llm/retry') return 'control'
  return (m.kind === 'tool' && ['write','edit'].includes(m.summary ?? '')) ? 'session' :
    byPlugin.get(m.plugin ?? '')?.group ?? (m.kind === 'context' ? 'model' : 'system')
}

export function preview(m: Mark) {
  if (m.kind === 'tool' && m.input) {
    try {
      const p = JSON.parse(m.input)
      return String(p.file_path ?? p.path ?? p.description ?? p.command ?? p.pattern ?? p.prompt ?? p.query ?? p.url ?? p.name ?? p.code ?? m.summary ?? '')
    } catch { return m.input }
  }
  if (m.kind === 'model') return m.output || m.summary || m.model || ''
  if (m.kind === 'approval') return m.output || m.input || m.summary || ''
  return m.input || m.summary || m.output || ''
}
