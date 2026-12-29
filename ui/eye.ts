import { computed, nextTick, reactive, ref, shallowRef, watch } from 'vue'
import { api, type Summary } from './api.ts'
import { byPlugin, plugins, runtimePlugin, type Plugin } from '../shared/catalog.ts'
import type { Overview, Pulse, SessionInfo, Span, Trace } from '../shared/schema.ts'
import { matchText, spansOf } from '../shared/trace.ts'

export type Area = 'sessions' | 'friends' | 'plugins' | 'events'
export type View = 'path' | 'chat' | 'time'
const area = ref<Area>('sessions')
const view = ref<View>('path')
const overview = shallowRef<Overview>()
const summaries = reactive(new Map<string,Summary>())
const currentId = ref('')
const trace = shallowRef<Trace>()
const busy = ref(false)
const failure = ref('')
const loading = ref(false)
const query = ref('')
const filter = ref('')
const onlyIssues = ref(false)
const showMore = ref(false)
const side = ref(innerWidth > 1100)
const menu = ref(innerWidth <= 760)
const turn = ref<number>()
const follow = ref(true)
const pinned = ref(false)
const latestTurn = ref(true)
const seq = ref<number>()
const pluginId = ref('agent-loop')
const pluginMode = ref('base')
const category = ref('')
const hostId = ref('')
const playing = ref(false)
const cut = ref<number>()
const lastSync = ref(0)
const raw = ref<{ id:string, seq:number, context:boolean }>()
const help = ref(false)
const returnTo = ref<Area>('sessions')
const page = ref(1)
const focusSignal = ref(0)
const sessions = computed(() => overview.value?.sessions ?? [])
const info = computed(() => trace.value?.session ?? sessions.value.find(s => s.id === currentId.value))
const roots = computed(() => sessions.value.filter(s => s.origin !== 'subagent' || !sessions.value.some(v => v.id === s.parent)))
const treeRoot = computed(() => {
  let root = info.value
  const seen = new Set()
  while (root?.origin === 'subagent' && root.parent && !seen.has(root.id)) {
    seen.add(root.id)
    root = sessions.value.find(s => s.id === root!.parent) ?? root
  }
  return root
})
const friends = computed(() => {
  if (!treeRoot.value) return []
  const found = [treeRoot.value]
  const ids = new Set([treeRoot.value.id])
  for (const root of found) {
    for (const s of sessions.value) {
      if (s.parent === root.id && s.origin === 'subagent' && !ids.has(s.id)) { found.push(s); ids.add(s.id) }
    }
  }
  return found
})
const isDemo = computed(() => overview.value?.mode === 'demo')
const title = (s:SessionInfo) => summaries.get(s.id)?.title || s.title
function actor(s: SessionInfo) {
  if (s.origin !== 'subagent') return s.preset && s.preset !== 'default' ? s.preset : '主助手'
  return summaries.get(s.id)?.label || title(s)
}
const relevant = computed(() => area.value === 'friends' ? friends.value : area.value === 'events' ? sessions.value : roots.value)
const visible = computed(() => relevant.value.filter(s => matchText(query.value, title(s), s.id, s.project, s.preset, actor(s))))
const hosts = computed(() => overview.value?.hosts ?? [])
const host = computed(() => hostId.value ? hosts.value.find(h=>h.instance === hostId.value)
  : hosts.value.find(h => h.pulses.some(p=>p.id === currentId.value)) ?? hosts.value[0])
const pulses = computed(() => host.value?.pulses.filter(p=>p.id === currentId.value) ?? [])
const turns = computed(() => trace.value?.marks.filter(m=>m.type==='turn/start' && !m.inherited && m.turn !== undefined) ?? [])
const currentMarks = computed(() => {
  const marks = trace.value?.marks ?? []
  if (turn.value === undefined) return marks
  return marks.filter(m => !m.inherited && m.turn === turn.value)
})
const revealed = computed(() => cut.value === undefined ? currentMarks.value : currentMarks.value.filter(m=>m.seq <= cut.value!))
const retained = shallowRef<Pulse[]>([])
watch(hostId,()=>{ retained.value = []; collectLive() },{flush:'sync'})
const spans = computed(() => spansOf(revealed.value, cut.value===undefined ? retained.value : []))
function collectLive() {
  if (!pulses.value.length) return
  const seen = new Set(retained.value.map(p => JSON.stringify(p)))
  const added = pulses.value.filter(p => !seen.has(JSON.stringify(p)))
  if (added.length) retained.value = [...retained.value,...added].slice(-4000)
}
const overviewTurn = computed(() => spans.value.findLast(s=>s.kind === 'turn' && !s.inherited))
const important = (s:Span) => !['context','step','turn'].includes(s.kind) && (s.kind !== 'other' ||
  s.status !== 'note' || s.type.startsWith('plugin:') || s.type.startsWith('tool-workflow/') ||
  ['todo/write','goal/change','deliverables/presented','workspace/changes','plan/mode','model/selection'].includes(s.type))
const isIssue = (s:Span) => ['error','stopped','denied','retry'].includes(s.status)
const path = computed(() => spans.value.filter(s => important(s) || isIssue(s) || (s.kind === 'context' && s.type.startsWith('compaction/'))))
const pluginList = computed<Plugin[]>(() => pluginMode.value === 'live' ?
  (host.value?.plugins.map(r=>({ ...runtimePlugin(r),id:JSON.stringify([r.preset,r.id]) })) ?? []) : plugins)
const plugin = computed(() => pluginList.value.find(p=>p.id === pluginId.value) ?? pluginList.value[0])
const links = computed(() => {
  const map = new Map<string,Span[]>()
  for (const s of spans.value) if (s.plugin) {
    const list = map.get(s.plugin) ?? []
    list.push(s)
    map.set(s.plugin,list)
  }
  return map
})
const pluginSpans = computed(() => links.value.get(plugin.value?.reference ?? plugin.value?.id ?? '') ?? [])
const filtered = computed<Span[]>(() => {
  const rows: Span[] = area.value === 'events' ? revealed.value :
    area.value === 'plugins' ? pluginSpans.value :
    view.value === 'chat' ? spans.value.filter(s=>['message','model'].includes(s.kind)) :
    showMore.value || filter.value || onlyIssues.value ? spans.value : path.value
  return rows.filter(s => (!onlyIssues.value || isIssue(s)) &&
    matchText(filter.value, s.title, s.key, s.type, s.finishType, s.model, s.input, s.output, s.summary, s.plugin, '#'+s.seq,
      byPlugin.get(s.plugin ?? '')?.name))
})
const pageSize = 100
const shown = computed(() => filtered.value.slice((page.value - 1) * pageSize, page.value * pageSize))
const selected = computed(() => filtered.value.find(s=>s.seq === seq.value)
  ?? (area.value === 'events' ? shown.value.at(-1) : shown.value.find(s=>s.kind === 'tool') ?? shown.value[0]))
const familyCount = (id: string) => sessions.value.filter(s=>s.parent===id && s.origin==='subagent').length
let refreshing = false
let fetching = 0
let preparing = false

async function prefetch() {
  if (preparing) return
  preparing = true
  try {
    const shortlist = [...new Set([...friends.value,...roots.value.slice(0,30),...visible.value.slice(0,24)])]
    for (const s of shortlist.filter(s=> s.id !== currentId.value && summaries.get(s.id)?.rev!==s.revision).slice(0,5)) {
      try { summaries.set(s.id,await api.summary(s.id)) } catch { /* May have been removed. */ }
    }
  } finally { preparing = false }
}

async function read(id:string, initial:boolean) {
  const ticket = ++fetching
  loading.value = initial
  try {
    const next = await api.trace(id)
    if (ticket !== fetching || currentId.value !== id) return
    const previous = trace.value
    trace.value = next
    summaries.set(id,{rev:next.session.revision, title:next.session.title, mode:next.mode, label:next.label})
    const latest = turns.value.at(-1)?.turn
    if (!previous || initial) {
      turn.value = next.marks.some(m=>m.type==='turn/start' && !m.inherited) ? latest : undefined
      latestTurn.value = true
      if (area.value === 'events') turn.value = undefined
      page.value = 1
      seq.value = undefined
    } else if (follow.value && cut.value === undefined && !raw.value && latestTurn.value && area.value!=='events') {
      turn.value = latest
      if (next.marks.length !== previous.marks.length && !filter.value && area.value!=='plugins') focusLast()
    }
    failure.value = ''
  } catch (e) { if (ticket === fetching) failure.value = errorMessage(e) }
  finally { if (ticket === fetching) loading.value = false }
}
function errorMessage(e:unknown) {
  return e instanceof Error && !(e instanceof TypeError) ? e.message : '本机连接已中断，正在尝试重新连接。'
}
async function refresh(manual = false) {
  if (refreshing || (!manual && !follow.value && overview.value)) return
  refreshing = true
  busy.value = manual
  try {
    const next = await api.overview()
    if (!manual && !follow.value && overview.value) return
    overview.value = next
    lastSync.value = Date.now()
    if (!host.value && pluginMode.value === 'live') pluginMode.value = 'base'
    for (const id of summaries.keys()) if (!sessions.value.some(s=>s.id === id)) summaries.delete(id)
    const found = sessions.value.find(s=>s.id === currentId.value)
    const canSwitch = !pinned.value && area.value==='sessions' && follow.value && !query.value && !raw.value &&
      !help.value && cut.value===undefined && !filter.value && !onlyIssues.value && !isDemo.value
    const target = (canSwitch && roots.value[0]) || found || roots.value[0] || sessions.value[0]
    if (!target) {
      trace.value = undefined
      currentId.value = ''
      retained.value = []
      pinned.value = false
      failure.value = ''
      return
    }
    const changing = target.id !== currentId.value
    if (changing) {
      endReplay()
      resetFilters()
      currentId.value = target.id
      trace.value = undefined
      retained.value = []
      turn.value = undefined
      if (!found) pinned.value = false
    }
    collectLive()
    if (changing || (!loading.value && (manual || trace.value?.session.revision !== target.revision || trace.value.message))) {
      await read(target.id, changing)
    } else failure.value = ''
    void prefetch()
  } catch (e) { failure.value = errorMessage(e) }
  finally { refreshing = false; busy.value = false }
}

function resetFilters() {
  filter.value = ''
  onlyIssues.value = false
  page.value = 1
  seq.value = undefined
}
function navigate(next: Area) {
  endReplay()
  query.value = ''
  resetFilters()
  if (next === 'plugins' && area.value !== 'plugins') { returnTo.value = area.value; category.value='' }
  const old = area.value
  area.value = next
  if (next === 'events') turn.value = undefined
  else if (old === 'events' && next !== 'plugins') { turn.value = turns.value.at(-1)?.turn; latestTurn.value=true }
  if (innerWidth <= 760) { menu.value = true; side.value = false }
  if (next === 'friends' || next === 'events') void prefetch()
}
function chooseSession(id:string, dest?:Area) {
  if (!sessions.value.some(s=>s.id === id)) return
  pinned.value = true
  if (dest && area.value !== dest) navigate(dest)
  menu.value = false
  if (innerWidth <= 1100) side.value = false
  if (currentId.value === id && trace.value && !trace.value.message) return
  endReplay()
  resetFilters()
  trace.value = undefined
  currentId.value = id
  retained.value = []
  collectLive()
  turn.value = undefined
  void read(id,true).then(prefetch)
}
function chooseTurn(value?:number) {
  endReplay()
  resetFilters()
  turn.value = value
  latestTurn.value = value !== undefined && value === turns.value.at(-1)?.turn
  if (!latestTurn.value) pinned.value=true
}
function togglePin() {
  pinned.value = !pinned.value
  if (!pinned.value) {
    query.value=''
    endReplay()
    resetFilters()
    turn.value=turns.value.at(-1)?.turn
    latestTurn.value=true
    follow.value=true
    void refresh(true)
  }
}
function linkedPlugins() {
  const first = plugins.find(p=>links.value.has(p.id))
  if (!first) return
  choosePlugin(first.id,true)
  category.value='linked'
  if (innerWidth<=760) menu.value=true
}
function choosePlugin(id:string, switchToBase=false) {
  if (area.value !== 'plugins') navigate('plugins')
  if (switchToBase) pluginMode.value = 'base'
  pluginId.value = id
  resetFilters()
  menu.value = false
  if (innerWidth <= 1100) side.value = false
}
function choose(s:Span, open=true) {
  seq.value = s.seq
  if (open) side.value = true
}
function locate(index:number, dest: Area='sessions') {
  navigate(dest)
  pinned.value = true
  latestTurn.value=false
  if (dest !== 'events') {
    view.value = 'path'
    const item = trace.value?.marks.find(m => m.seq === index)
    turn.value = item?.inherited ? undefined : item?.turn
    showMore.value = !path.value.some(s=>s.seq===index||s.finishSeq===index)
  }
  const i = filtered.value.findIndex(s=>s.seq === index || s.finishSeq === index)
  if (i !== -1) { page.value = Math.floor(i / pageSize)+1; seq.value = filtered.value[i].seq }
  menu.value = false
  if (innerWidth > 1100) side.value = true
  focusSignal.value++
}
function inspect(index:number, context=false) {
  if (currentId.value) raw.value = { id:currentId.value, seq:index, context }
}
function focusLast() {
  seq.value = filtered.value.at(-1)?.seq
  page.value = Math.max(1, Math.ceil(filtered.value.length / pageSize))
  void nextTick(() => { focusSignal.value++ })
}
let timer: ReturnType<typeof setTimeout> | undefined
function endReplay() {
  clearTimeout(timer)
  playing.value = false
  cut.value = undefined
}
function advance() {
  const marks = currentMarks.value
  const next = marks.find(m=> m.seq > (cut.value ?? -1))
  if (!next) { playing.value = false; return }
  cut.value = next.seq
  focusLast()
  if (playing.value) timer = setTimeout(advance, 510)
}
function play() {
  if (playing.value) { clearTimeout(timer); playing.value = false; return }
  if (cut.value === undefined || cut.value === currentMarks.value.at(-1)?.seq) {
    resetFilters()
    cut.value = undefined
  }
  playing.value = true
  advance()
}
function changeView(v: View) {
  view.value = v
  resetFilters()
}

export const eye = reactive({
  area,view,overview,summaries,trace,busy,loading,failure,query,filter,onlyIssues,showMore,side,menu,
  turn,turns,follow,pinned,togglePin,seq,currentId,pluginId,pluginMode,category,linkedPlugins,hostId,playing,cut,lastSync,raw,help,returnTo,page,focusSignal,
  sessions,info,roots,treeRoot,friends,isDemo,title,actor,relevant,visible,hosts,host,pulses,
  currentMarks,revealed,spans,overviewTurn,path,pluginList,plugin,links,pluginSpans,
  filtered,pageSize,shown,selected,familyCount,isIssue,
  refresh,navigate,chooseSession,chooseTurn,choosePlugin,choose,locate,inspect,play,endReplay,changeView,focusLast,resetFilters,
})
