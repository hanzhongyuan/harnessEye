export type Status = 'ok' | 'error' | 'pending' | 'stopped' | 'note' | 'retry' | 'denied'
export type Kind = 'turn' | 'step' | 'message' | 'model' | 'tool' | 'approval' | 'delegate' | 'context' | 'other'

/** Light timeline view. Raw records are fetched only when asked for. */
export interface Mark {
  seq: number
  at: number
  type: string
  title: string
  kind: Kind
  status: Status
  turn?: number
  step?: number
  key?: string
  parent?: string
  peer?: string
  plugin?: string
  summary?: string
  input?: string
  output?: string
  model?: string
  usage?: { input: number, output: number, total: number, cached?: number }
  firstAt?: number
  linked?: number[]
  inherited?: boolean
}

export interface Span extends Mark {
  end?: number
  finishSeq?: number
  finishType?: string
  eventCount?: number
  timedRequest?: boolean
  live?: Pulse[]
}

export interface SessionInfo {
  id: string
  parent?: string
  origin?: 'subagent' | 'side' | 'rewind'
  created: number
  updated: number
  title: string
  preset?: string
  project?: string
  format: number
  revision: string
}

export interface Trace {
  session: SessionInfo
  marks: Mark[]
  label?: string
  mode?: string
  message?: string
}

export interface RuntimePlugin {
  id: string
  module: string
  phase: string | null
  enabled: boolean | 'conditional'
  preset?: string
  requires?: { service:string, owner?:string }[]
  provides?: string[]
  listens?: string[]
}

export interface Pulse {
  id: string
  time: number
  seq?: number
  type: string
  turn?: number
  step?: number
  tool?: string
  callId?: string
  start?: number
  end?: number
}

export interface HostInfo {
  instance: string
  time: number
  plugins: RuntimePlugin[]
  pulses: Pulse[]
  transitions: { id:string, time:number, from:string, to:string }[]
  dispatches: { name:string, count:number, time:number, mode:string }[]
}

export interface Overview {
  mode: 'demo' | 'sessions'
  sessions: SessionInfo[]
  hosts: HostInfo[]
  notice?: string
  version: string
}
