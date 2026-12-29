<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue'
import { ArrowDownUp, Bot, ChevronDown, ChevronRight, Folder, Search, Settings2, X, UserRound, Boxes, ListFilter, Cable, BookOpen, ArrowUpRight, Activity, CircleAlert, Pin, PinOff } from 'lucide-vue-next'
import { eye as e } from './eye.ts'
import { groups, knownTools } from '../shared/catalog.ts'
import { briefTime, matchText } from '../shared/trace.ts'
import { iconFor } from './icons.ts'
import type { SessionInfo } from '../shared/schema.ts'

const header = {sessions:'最近会话',friends:'任务好友',events:'会话日志',plugins:'插件目录'}
const categories = ['agent','model','tool','control','session','system']
const category = computed({get:()=>e.category,set:(value:string)=>{e.category=value}})
const reversed = ref(false)
const list = ref<HTMLElement>()
const results = computed(() => {
  if(e.area==='plugins') return []
  return reversed.value ? e.visible.toReversed() : e.visible
})
const friends = computed(() => [
  {title:'协作好友', rows:results.value.filter(s=>s.origin!=='subagent' || e.summaries.get(s.id)?.mode==='continuable')},
  {title:'临时助手与其他会话', rows:results.value.filter(s=>s.origin==='subagent' && e.summaries.get(s.id)?.mode!=='continuable')},
].filter(g=>g.rows.length))
const plugins = computed(() => e.pluginList.filter(p => {
  const id = p.reference ?? p.id
  if (category.value === 'linked' ? !e.links.has(id) : category.value==='extension' ? !p.extension : category.value && p.group !== category.value) return false
  return matchText(e.query,p.name,p.module,p.id,groups[p.group],p.inject?.join(' '),p.runtime?.phase,
    ...knownTools(id).flatMap(t=>[t.label,t.name]),
    p.runtime?.provides?.join(' '),p.runtime?.requires?.map(d=>d.service).join(' '),p.runtime?.listens?.join(' '))
}))
const short = (s:SessionInfo) => {
  const t = new Date(s.updated)
  return e.isDemo || t.toDateString() === new Date().toDateString() ? briefTime(s.updated).slice(0,5) : (t.getMonth()+1)+'/'+t.getDate()
}
function top() { list.value?.scrollTo(0,0) }
watch(()=>[e.area,e.query,category.value],top)
watch(()=>[e.pluginId,e.area],async()=>{
  if (e.area!=='plugins') return
  if (!plugins.value.some(p=>p.id === e.pluginId)) category.value=''
  await nextTick()
  list.value?.querySelector('[aria-pressed="true"]')?.scrollIntoView({block:'nearest'})
})
function mode(value:string) {
  e.pluginMode = value
  e.query = ''
  category.value = ''
  const primary=e.pluginList.find(p=>p.reference==='agent-loop' || p.id==='agent-loop')
  if (e.pluginList[0]) e.pluginId = primary?.id ?? e.pluginList[0].id
  top()
}
</script>

<template>
  <aside class="directory">
    <header class="flex">
      <h2 class="wordmark stretch">harness<span>Eye</span></h2>
      <button v-if="e.area==='sessions' && !e.isDemo && e.info" class="icon" :class="{on:e.pinned}" :aria-pressed="e.pinned"
        :aria-label="e.pinned?'跟随最新会话':'固定当前会话'" :title="e.pinned?'已固定，点击跟随最新会话':'跟随最新会话，点击固定当前会话'" @click="e.togglePin()">
        <component :is="e.pinned?PinOff:Pin" :size="16"/>
      </button>
      <button v-if="e.area!=='plugins' && e.area!=='friends'" class="icon" aria-label="切换排序" title="切换时间排序" :class="{on:reversed}" @click="reversed=!reversed"><ArrowDownUp :size="17"/></button>
      <button class="icon" aria-label="连接设置" title="连接设置" @click="e.help=true"><Settings2 :size="18"/></button>
    </header>
    <div class="directory-actions">
      <label class="search flex">
        <Search :size="16"/><input id="directory-search" v-model="e.query" :placeholder="e.area==='plugins'?'搜索插件或服务':e.area==='friends'?'搜索助手':'搜索会话或工作区'" :aria-label="'搜索'+header[e.area]">
        <button v-if="e.query" aria-label="清空搜索" @click="e.query=''"><X :size="15"/></button>
        <kbd v-else>Ctrl K</kbd>
      </label>
      <template v-if="e.area==='plugins'">
        <div class="segmented">
          <button :aria-pressed="e.pluginMode==='base'" @click="mode('base')">官方目录</button>
          <button :aria-pressed="e.pluginMode==='live'" @click="e.hosts.length?mode('live'):e.help=true">当前实例 {{e.host?.plugins.length||''}}</button>
        </div>
        <label class="select flex">
          <ListFilter :size="15"/><select v-model="category" aria-label="插件分类">
            <option value="">全部分类</option><option value="linked">本次关联</option>
            <option v-if="e.pluginMode==='base'" value="extension">扩展工具包</option>
            <option v-for="(label,key) in groups" :key="key" :value="key">{{label}}</option>
          </select><ChevronDown :size="14"/>
        </label>
      </template>
      <label v-if="e.area==='friends'" class="select flex">
        <Folder :size="15"/>
        <select aria-label="选择所属会话" :value="e.treeRoot?.id" @change="e.chooseSession(($event.target as HTMLSelectElement).value)">
          <option v-for="s in e.roots" :key="s.id" :value="s.id">{{e.title(s)}}</option>
        </select>
        <ChevronDown :size="15"/>
      </label>
    </div>
    <div class="list-label flex">
      <span>{{header[e.area]}}</span><span>{{e.area==='plugins'?plugins.length:results.length}}</span>
    </div>
    <div ref="list" class="entries scroll">
      <template v-if="e.area==='plugins'">
        <button v-for="p in plugins" :key="p.id" class="entry flex compact" :aria-pressed="p.id===e.plugin?.id" @click="e.choosePlugin(p.id)">
          <span :class="['avatar',p.group]"><component :is="iconFor(p.reference??p.id,p.group)" :size="18"/></span>
          <span class="stretch"><strong class="clip">{{p.name}}</strong><small class="clip">{{p.runtime?.preset?'预设 · '+p.runtime.preset:p.module.replace('@deepseek-ai/','')}}</small></span>
          <i v-if="p.runtime" :class="['dot',{off:p.runtime.phase!=='active'}]"></i>
          <em v-else-if="e.links.get(p.id)?.length">{{e.links.get(p.id)?.length}}</em>
        </button>
        <p v-if="!plugins.length" class="no-match">未找到相关插件</p>
      </template>
      <template v-else-if="e.area==='friends'">
        <section v-for="g in friends" :key="g.title">
          <p class="list-label">{{g.title}}</p>
          <button v-for="s in g.rows" :key="s.id" class="entry flex" :aria-pressed="s.id===e.currentId" @click="e.chooseSession(s.id)">
            <span :class="['avatar',s.origin==='subagent'?'model':'agent']"><component :is="s.origin==='subagent'?UserRound:Bot" :size="21"/></span>
            <span class="stretch"><strong class="clip">{{e.actor(s)}}</strong><small class="clip">{{s.origin!=='subagent' ? '主助手' : e.summaries.get(s.id)?.mode === 'one-shot' ? '一次性任务' : e.summaries.get(s.id)?.mode === 'continuable' ? '可继续协作' : '子会话'}}</small></span>
            <ChevronRight :size="14"/>
          </button>
        </section>
        <p class="foot-note">好友按当前任务中的真实会话列出。继续交办和审批请在 DSH 原窗口操作。</p>
      </template>
      <template v-else>
        <button v-for="(s,i) in results" :key="s.id" class="entry flex" :aria-pressed="s.id===e.currentId" @click="e.chooseSession(s.id)">
          <span :class="['avatar',s.origin==='subagent'?'model':categories[(i*2)%6]]">
            <component :is="s.origin==='subagent'?Bot:e.area==='events'?Activity:Folder" :size="21"/>
          </span>
          <span class="stretch">
            <span class="flex"><strong class="clip stretch">{{e.title(s)}}</strong><time>{{short(s)}}</time></span>
            <small class="clip">{{s.project || 'DeepSeek Harness'}}<template v-if="e.familyCount(s.id)"> · {{ e.familyCount(s.id) }} 位助手</template><template v-else-if="s.origin==='subagent'"> · 子会话</template></small>
          </span>
        </button>
        <p v-if="!results.length" class="no-match">{{e.query?'未找到匹配会话':'暂无会话'}}</p>
      </template>
    </div>
    <div v-if="e.area!=='plugins' && e.info" class="shortcuts">
      <button v-if="e.area!=='friends' && e.friends.length>1" class="flex" @click="e.navigate('friends')">
        <Bot :size="16"/><span class="stretch">本次协作 · {{e.friends.length}} 位</span><ChevronRight :size="15"/>
      </button>
      <button class="flex" :disabled="!e.links.size" @click="e.linkedPlugins()">
        <Boxes :size="16"/><span class="stretch">关联插件 · {{e.links.size}} 项</span><ChevronRight :size="15"/>
      </button>
    </div>
    <button class="connection flex" @click="e.help=true">
      <component :is="e.isDemo?BookOpen:e.failure?CircleAlert:Cable" :size="17"/>
      <span class="stretch"><strong>DeepSeek Harness</strong><small>{{e.isDemo?'离线示例':(e.hosts.length?e.hosts.length+' 个实例在线':'本机会话日志')}}</small></span>
      <ArrowUpRight :size="15"/>
    </button>
  </aside>
</template>
