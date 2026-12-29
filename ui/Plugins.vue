<script setup lang="ts">
import { computed, watch, ref } from 'vue'
import { Activity, ArrowLeft, ArrowUpRight, ChevronRight, ChevronDown, Plug, Network, ListTree, Layers3 } from 'lucide-vue-next'
import { eye as e } from './eye.ts'
import { byPlugin, groups, upstream, version, knownTools, type Plugin } from '../shared/catalog.ts'
import { relations } from '../shared/relations.ts'
import { briefTime, statusText } from '../shared/trace.ts'
import { iconFor, preview, markIcon } from './icons.ts'

const key = computed(()=>e.plugin?.reference ?? e.plugin?.id ?? '')
const area = ref<'map'|'events'|'activity'>('map')
const allSignals = ref(false)
const signals = computed(()=>{
  const sent = new Map(e.host?.dispatches.map(d=>[d.name,d]))
  const names = allSignals.value ? new Set([...sent.keys(),...e.pluginList.flatMap(p=>p.runtime?.listens??[])])
    : new Set(e.plugin?.runtime?.listens)
  return [...names].map(name=>({
    name, sent:sent.get(name), listeners:e.pluginList.filter(p=>p.runtime?.listens?.includes(name))
  })).sort((a,b)=>(b.sent?.time??0)-(a.sent?.time??0))
})
const phase:Record<string,string> = {active:'已加载',loading:'加载中',pending:'等待依赖',failed:'加载失败',unloading:'卸载中',disposed:'已卸载'}
const state = (p:Plugin) => !p.runtime?(p.extension?'扩展工具包':'基础配置'):p.runtime.phase?phase[p.runtime.phase] || p.runtime.phase:p.runtime.enabled===false?'未启用':p.runtime.enabled==='conditional'?'条件启用':'未加载'
const graph = computed(()=>relations(e.plugin,e.pluginList))
const changes = computed(()=>e.plugin?.runtime && !e.plugin.runtime.preset ?
  e.host?.transitions.filter(t=>t.id===e.plugin?.runtime?.id).slice(-10) : undefined)
const tools = computed(()=>knownTools(key.value))
const reference = computed(()=>byPlugin.get(key.value))
const linked = computed(()=>e.host?.plugins.filter(p=>p.module===e.plugin?.module))
const basePath = computed(()=>e.plugin?.path ? upstream.replace('/blob/','/tree/')+'/'+e.plugin.path :
  reference.value?.extension ? upstream+'/docs/tool-catalog.zh.md' : upstream+'/packages/bundle/base/cordis.patch.yml')
const scroller = ref<HTMLElement>()
function jump(target?:Plugin) {
  if (target) { e.query='';e.choosePlugin(target.id,!target.runtime) }
}
watch(()=>e.plugin?.id,()=>{area.value='map';allSignals.value=false;scroller.value?.scrollTo(0,0)})
</script>

<template>
  <div class="tools-bar flex">
    <button class="mini flex" @click="e.navigate(e.returnTo);e.menu=false"><ArrowLeft :size="15"/>返回会话</button>
    <label v-if="e.turns.length" class="select flex">
      <select :value="e.turn??''" aria-label="插件关联轮次" @change="e.chooseTurn(($event.target as HTMLSelectElement).value===''?undefined:Number(($event.target as HTMLSelectElement).value))">
        <option value="">全部轮次</option><option v-for="t in e.turns" :key="t.seq" :value="t.turn">第 {{t.turn}} 轮</option>
      </select><ChevronDown :size="14"/>
    </label>
    <span class="stretch clip muted">{{e.info?e.title(e.info):''}}</span>
    <button v-if="e.pluginMode==='base' && !e.host" class="link flex" @click="e.help=true"><Plug :size="15"/>接入实时插件</button>
  </div>
  <div ref="scroller" class="plugin-stage scroll">
    <div v-if="e.plugin" class="plugin-content">
      <div class="plugin-title flex">
        <span :class="['avatar',e.plugin.group]"><component :is="iconFor(key,e.plugin.group)" :size="24"/></span>
        <div class="stretch"><h2>{{e.plugin.name}}</h2><p class="muted">{{groups[e.plugin.group]}} · {{e.plugin.runtime?.id || e.plugin.id}}</p></div>
        <span :class="['tag',e.plugin.runtime?.phase==='failed'?'error':'']">{{state(e.plugin)}}</span>
        <a v-if="reference" class="mini flex" :href="basePath" target="_blank" rel="noreferrer">官方源码<ArrowUpRight :size="14"/></a>
      </div>
      <p class="muted plugin-desc" v-if="!e.plugin.runtime">DSH {{version}} · {{e.plugin.extension?'官方工具目录中的扩展包。':'基础配置中的入口。'}}{{linked?.length?'当前实例存在 '+linked.length+' 项同包配置。':'加载状态需从当前实例查看。'}}</p>
      <p class="muted plugin-desc" v-else>实例 {{e.host?.instance.slice(0,8)}} · {{e.plugin.runtime.preset?'预设 '+e.plugin.runtime.preset:'宿主插件'}} · {{e.plugin.runtime.enabled===true?'已启用':e.plugin.runtime.enabled===false?'未启用':'按条件启用'}}</p>
      <div class="view-nav flex plugin-tabs">
        <button class="flex" :aria-pressed="area==='map'" @click="area='map'"><Network :size="16"/>服务关系</button>
        <button class="flex" :aria-pressed="area==='events'" @click="area='events'"><ListTree :size="16"/>关联事件 {{e.pluginSpans.length}}</button>
        <button v-if="e.plugin.runtime" class="flex" :aria-pressed="area==='activity'" @click="area='activity'"><Activity :size="16"/>事件订阅</button>
      </div>
      <template v-if="area==='map'">
        <div class="map-canvas" :class="{'no-input':!graph.inputs.length,'no-output':!tools.length&&!graph.outputs.length}">
          <div class="map-col left">
            <strong>使用的服务</strong>
            <button v-for="s in graph.inputs" :key="s.name" :disabled="!s.target" @click="jump(s.target)">
              <code>{{s.name}}</code><small v-if="s.target">{{s.target.name}}</small>
            </button>
            <small v-if="!graph.inputs.length">无已知依赖</small>
          </div>
          <div class="hub">
            <component :is="iconFor(key,e.plugin.group)" :size="24"/><strong>{{e.plugin.name}}</strong>
            <code v-for="s in graph.provided" :key="s">{{s}}</code>
          </div>
          <div class="map-col right">
            <strong v-if="tools.length">默认工具</strong>
            <button v-for="t in tools" :key="t.name" :disabled="!e.pluginSpans.some(s=>s.summary===t.name)" @click="area='events'">
              <span>{{t.label}}</span><code>{{t.name}}</code>
            </button>
            <strong v-if="graph.outputs.length">使用该服务的插件</strong>
            <button v-for="p in graph.outputs" :key="p.id" @click="jump(p)">
              <span>{{p.name}}</span><small>{{p.runtime?.id || p.id}}</small>
            </button>
            <button v-if="!graph.outputs.length && !tools.length && e.pluginSpans.length" @click="area='events'">
              <span>查看 {{e.pluginSpans.length}} 条关联事件</span><small>按本次会话追踪</small>
            </button>
            <small v-else-if="!graph.outputs.length && !tools.length">无已知使用方</small>
          </div>
        </div>
        <p class="chart-note flex"><Layers3 :size="15"/>{{graph.live?'服务关系来自当前实例的 Cordis 绑定。点击节点可追查实际依赖。':'参考关系来自官方配置和服务文档。可点节点追查依赖。'}} 工具名和事件关联按默认配置推定。</p>
        <section v-if="changes?.length" class="phase-log">
          <h3>近期状态变化</h3>
          <p v-for="(change,i) in changes" :key="i" class="flex">
            <time>{{briefTime(change.time)}}</time>{{phase[change.from]||change.from||'初始'}}
            <ChevronRight :size="15"/><span class="tag" :class="{error:change.to==='failed'}">{{phase[change.to]||change.to}}</span>
          </p>
        </section>
      </template>
      <template v-else-if="area==='activity'">
        <div class="segmented signal-mode">
          <button :aria-pressed="!allSignals" @click="allSignals=false">本插件订阅</button>
          <button :aria-pressed="allSignals" @click="allSignals=true">整个实例</button>
        </div>
        <p class="chart-note">统计观察插件启动以来整个实例的事件分发次数，涵盖所有会话。订阅者可能因过滤条件或提前返回而跳过。点击事件可查看已识别的宿主订阅者。</p>
        <details class="signal" v-for="s in signals" :key="s.name">
          <summary class="flex">
            <ChevronRight :size="15"/><code class="stretch">{{s.name}}</code>
            <small v-if="s.sent" class="mode">{{s.sent.mode}}</small>
            <time>{{briefTime(s.sent?.time)}}</time><span class="tag">{{s.sent?.count??0}} 次</span>
          </summary>
          <div v-if="s.listeners.length" class="flex">
            <button v-for="p in s.listeners" :key="p.id" class="mini" @click="jump(p)">{{p.name}}</button>
          </div>
          <p class="chart-note" v-else>未识别到宿主级订阅者。</p>
        </details>
        <div v-if="!signals.length" class="empty">
          <p>没有观察到此范围的订阅。部分预设和运行时不会公开订阅关系。</p>
          <button v-if="!allSignals" class="link" @click="allSignals=true">查看整个实例的事件分发</button>
        </div>
      </template>
      <template v-else>
        <p class="chart-note">按事件类型、工具名和官方默认配置关联。自定义预设可能替换实现，时间以会话记录为准。</p>
        <button v-for="s in e.pluginSpans" :key="s.seq" class="plugin-event flex" @click="e.locate(s.seq)">
          <component :is="markIcon(s)" :size="18"/><div class="stretch"><strong>{{s.title}} · #{{s.seq}}</strong><small class="clip">{{preview(s)||s.type}}</small></div>
          <time>{{briefTime(s.at)}}</time><span :class="['tag',s.status]">{{statusText[s.status]}}</span><ChevronRight :size="15"/>
        </button>
        <div v-if="!e.pluginSpans.length" class="empty"><Network :size="30"/><h3>当前范围没有可关联的事件</h3><p>没有记录不代表没有执行。可切换轮次，或直接查阅完整日志。</p><button class="link" @click="e.navigate('events')">打开事件日志</button></div>
      </template>
    </div>
    <div v-else class="empty"><Plug :size="30"/>尚未收到当前实例的插件清单</div>
  </div>
</template>
