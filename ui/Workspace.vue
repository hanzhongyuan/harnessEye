<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Activity, AlarmClock, ArrowDown, Bot, ChartGantt, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleDot, CircleX, Clock3, CornerDownRight, Filter, History, Layers, ListTree, MessageSquare, Pause, Play, RotateCcw, Search, Sparkles, Wrench, X } from 'lucide-vue-next'
import { eye as e } from './eye.ts'
import { briefTime, duration, statusText } from '../shared/trace.ts'
import type { Span } from '../shared/schema.ts'
import { markIcon, colorFor, preview } from './icons.ts'
import TimeChart from './TimeChart.vue'

const views = [{id:'path',name:'执行过程',icon:ListTree},{id:'chat',name:'对话',icon:MessageSquare},{id:'time',name:'耗时分布',icon:ChartGantt}] as const
const box = ref<HTMLElement>()
const searching = ref(false)
const field = ref<HTMLInputElement>()
const total = computed(() => e.spans.filter(s=>!s.inherited))
const attempts = computed(() => total.value.filter(s=>s.kind==='model'))
const tools = computed(() => total.value.filter(s=>s.kind==='tool' && ['tool/call','tool/ptc-dispatch-start'].includes(s.type)))
const issues = computed(() => total.value.filter(e.isIssue))
const complete = computed(() => total.value.filter(s=>s.kind==='turn'&&s.end!==undefined))
const elapsed = computed(() => complete.value.reduce((sum,s)=>sum+Math.max(0,s.end!-s.at),0))
const tokens = computed(() => attempts.value.reduce((sum,s)=>sum+(s.usage?.total??0),0))
const pageCount = computed(()=>Math.max(1,Math.ceil(e.filtered.length / e.pageSize)))
const rawMode = computed(()=>e.area==='events')
const lastPulse = computed(()=>e.pulses.at(-1))
const count = computed(()=>e.revealed.length)
function turnName(n?: number) {
  const first = e.trace?.marks.find(m=>m.turn===n && m.kind==='message' && !m.inherited)?.input
  return '第 '+n+' 轮'+(first?' · '+first.slice(0,26):'')
}
function clock(ms:number) {
  return briefTime(ms)+'.'+String(ms % 1000).padStart(3,'0')
}
function showSearch() {
  searching.value=!searching.value
  if (searching.value) void nextTick(()=>field.value?.focus())
  else e.filter=''
}
function paging(n:number) {
  e.page=n
  e.seq = e.shown[0]?.seq
  box.value?.scrollTo(0,0)
}
function mini(s:Span) {
  if (s.kind==='model' && s.usage) return s.usage.total.toLocaleString('en-US')+' tokens'
  return e.area==='events' ? '' : (s.kind==='tool' || s.kind==='approval') && s.summary ? s.summary : s.model
}
watch(()=>e.focusSignal,async()=>{
  await nextTick()
  box.value?.querySelector('[data-selected="true"]')?.scrollIntoView({block:'nearest'})
})
watch(()=>[e.currentId,e.area,e.turn,e.view,e.filter,e.onlyIssues],async()=>{
  await nextTick()
  box.value?.scrollTo(0,0)
})
watch(pageCount,n=>{if(e.page>n)e.page=n})
</script>

<template>
  <div class="tools-bar flex">
    <div v-if="!rawMode" class="view-nav flex">
      <button v-for="v in views" :key="v.id" :aria-pressed="v.id===e.view" class="flex" @click="e.changeView(v.id)">
        <component :is="v.icon" :size="16"/>{{v.name}}
      </button>
    </div>
    <strong v-else class="flex"><Activity :size="17"/>事件日志</strong>
    <div class="stretch"></div>
    <button v-if="!rawMode" class="icon" :class="{on:searching}" title="搜索过程" aria-label="搜索过程" @click="showSearch"><Search :size="17"/></button>
    <button v-if="!rawMode && e.view!=='chat'" class="icon" :aria-pressed="e.showMore" :class="{on:e.showMore}" aria-label="显示全部步骤" title="包括上下文与底层事件" @click="e.showMore=!e.showMore"><Layers :size="17"/></button>
    <button v-if="!e.isDemo" class="icon" aria-label="跳至最新" title="跳至最新记录" @click="e.focusLast()"><ArrowDown :size="17"/></button>
    <button v-if="e.currentMarks.length" class="replay flex" @click="e.play()">
      <component :is="e.playing?Pause:Play" :size="14"/>{{e.playing?'暂停':e.cut!==undefined?'继续':'回放'}}
    </button>
  </div>
  <div v-if="searching || rawMode" class="query-bar flex">
    <label class="search flex stretch"><Search :size="15"/><input ref="field" v-model="e.filter" placeholder="搜索事件、工具、内容、编号…" aria-label="搜索事件"><button v-if="e.filter" aria-label="清空事件搜索" @click="e.filter=''"><X :size="14"/></button></label>
    <span class="muted">{{e.filtered.length}} 条</span>
    <button class="mini flex" :class="{on:e.onlyIssues}" @click="e.onlyIssues=!e.onlyIssues"><Filter :size="14"/>异常与重试</button>
  </div>
  <div v-if="e.cut!==undefined" class="replay-bar flex">
    <History :size="15"/>回放 {{count}} / {{e.currentMarks.length}}
    <input class="stretch" aria-label="回放位置" type="range" min="1" :max="e.currentMarks.length" :value="count" @input="e.cut=e.currentMarks[Number(($event.target as HTMLInputElement).value)-1]?.seq; e.focusLast()">
    <button class="link" @click="e.endReplay()">退出回放</button>
  </div>
  <div class="stage">
    <div class="turn-bar flex">
      <label class="turn select flex">
        <select aria-label="选择轮次" :value="e.turn??''" @change="e.chooseTurn(($event.target as HTMLSelectElement).value===''?undefined:Number(($event.target as HTMLSelectElement).value))">
          <option value="">全部轮次（{{e.turns.length}}）</option>
          <option v-for="t in e.turns" :key="t.seq" :value="t.turn">{{turnName(t.turn)}}</option>
        </select>
        <strong>{{e.turn===undefined?'全部轮次':'第 '+e.turn+' 轮'}}</strong><ChevronDown :size="14"/>
      </label>
      <span v-if="e.overviewTurn && e.turn!==undefined" :class="['turn-state flex',e.overviewTurn.status]"><i class="dot"></i>{{e.overviewTurn.summary || (e.cut!==undefined?'回放中':'未见结束记录')}}</span>
      <div class="stretch"></div>
      <div class="stats flex">
        <span v-if="complete.length" title="已结束轮次的耗时合计" class="flex"><Clock3 :size="14"/>{{duration(elapsed)}}</span>
        <span class="flex" title="包含未采纳的模型尝试"><Sparkles :size="14"/>模型 {{attempts.length}}</span>
        <span class="flex"><Wrench :size="14"/>工具 {{tools.length}}</span>
        <span v-if="tokens" class="token-stat">{{tokens.toLocaleString('en-US')}} tokens</span>
      </div>
    </div>
    <div v-if="issues.length && !rawMode" class="issues-bar">
      <button class="flex" :aria-pressed="e.onlyIssues" @click="e.onlyIssues=!e.onlyIssues"><CircleAlert :size="14"/>{{issues.length}} 条异常或重试记录 · {{e.onlyIssues?'显示全部':'单独查看'}}<ChevronRight :size="14"/></button>
    </div>
    <div v-if="lastPulse && !e.isDemo && e.cut===undefined && e.follow && e.lastSync-lastPulse.time<10000" class="live-line flex">
      <Activity :size="15"/>实时活动 · {{lastPulse.type==='stream/start'?'模型正在生成':lastPulse.type}} {{lastPulse.tool}}
      <time>{{briefTime(lastPulse.time)}}</time>
    </div>
    <div ref="box" class="scroll scene" :class="{log:rawMode}">
      <div v-if="!e.shown.length" class="empty">
        <ListTree :size="30"/><h2>当前范围没有匹配的记录</h2>
        <button class="link" @click="e.chooseTurn();e.showMore=true;e.view='path'">查看所有轮次和步骤</button>
      </div>
      <div v-else-if="rawMode" class="event-list">
        <button v-for="m in e.shown" :key="m.seq" class="log-line flex" :data-selected="m.seq===e.selected?.seq" @click="e.choose(m)">
          <code>#{{m.seq}}</code><time>{{clock(m.at)}}</time>
          <i :class="['dot',m.status]"></i><span class="stretch clip">{{m.type}}</span><small>{{m.inherited?'继承':m.title}}</small>
        </button>
      </div>
      <TimeChart v-else-if="e.view==='time'" :items="e.shown"/>
      <div v-else-if="e.view==='chat'" class="messages">
        <div v-for="s in e.shown" :key="s.seq" :class="['chat-line',{mine:s.kind==='message'}]">
          <span class="avatar" :class="s.kind==='message'?'tool':'agent'"><Bot v-if="s.kind!=='message'" :size="19"/><template v-else>我</template></span>
          <div>
            <small>{{s.kind==='message'?'我':s.model || '助手'}} · {{briefTime(s.at)}}</small>
            <button class="bubble" :data-selected="e.selected?.seq===s.seq" @click="e.choose(s)">{{preview(s) || s.title}}</button>
            <button class="link flex" @click="e.locate(s.seq)"><ListTree :size="13"/>查看执行过程</button>
          </div>
        </div>
      </div>
      <div v-else class="timeline">
        <template v-for="(s,i) in e.shown" :key="s.seq">
          <div v-if="e.turn===undefined && s.turn && s.turn!==e.shown[i-1]?.turn" class="boundary flex">第 {{s.turn}} 轮 {{s.inherited?'· 继承历史':''}}</div>
          <button v-if="s.kind==='message'" :data-selected="e.selected?.seq===s.seq" class="prompt" @click="e.choose(s)">
            <span class="flex"><MessageSquare :size="14"/>用户消息 <time>{{briefTime(s.at)}}</time></span>
            <strong>{{s.input || '查看原始消息'}}</strong>
          </button>
          <div v-else class="line" :class="{nested:!!s.parent}">
            <span class="wire"></span>
            <span :class="['node', colorFor(s)]"><component :is="markIcon(s)" :size="17"/></span>
            <button class="step" :data-selected="e.selected?.seq===s.seq" @click="e.choose(s)">
              <span class="flex step-heading">
                <strong>{{s.title}}</strong><span v-if="mini(s)" class="meta clip">{{mini(s)}}</span>
                <span class="stretch"></span>
                <time v-if="s.end!==undefined">{{duration(s.end-s.at)}}</time>
                <span :class="['status',s.status]" :title="statusText[s.status]" :aria-label="statusText[s.status]">
                  <component :is="s.status==='ok'?CircleCheck:e.isIssue(s)?(s.status==='retry'?RotateCcw:CircleX):s.status==='pending'?AlarmClock:CircleDot" :size="15"/>
                </span>
              </span>
              <span v-if="preview(s)" class="snippet" :class="{'model-copy':s.kind==='model'}">{{preview(s)}}</span>
              <span class="flex line-bottom">
                <CornerDownRight v-if="s.parent" :size="13"/>
                <span v-if="s.kind==='model' && s.model" class="clip">{{s.model}}</span>
                <span v-else class="clip">{{s.plugin || s.type}}</span>
                <i></i><time>{{briefTime(s.at)}}</time>
                <span v-if="s.step" class="step-num">步骤 {{s.step}}</span>
              </span>
            </button>
          </div>
        </template>
        <div v-if="e.overviewTurn?.end && e.page===pageCount && !e.onlyIssues && !e.filter && !e.showMore" class="conclusion flex">
          <span :class="['status',e.overviewTurn.status]"><CircleCheck v-if="e.overviewTurn.status==='ok'" :size="16"/><CircleAlert v-else :size="16"/></span>
          本轮{{e.overviewTurn.summary}} · {{briefTime(e.overviewTurn.end)}}
        </div>
      </div>
    </div>
    <div v-if="pageCount>1" class="pages flex">
      <button class="icon" :disabled="e.page===1" aria-label="上一页" @click="paging(e.page-1)"><ChevronLeft :size="17"/></button>
      {{e.page}} / {{pageCount}}
      <button class="icon" :disabled="e.page===pageCount" aria-label="下一页" @click="paging(e.page+1)"><ChevronRight :size="17"/></button>
    </div>
  </div>
</template>
