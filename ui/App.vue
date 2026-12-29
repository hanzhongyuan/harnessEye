<script setup lang="ts">
import { onMounted, onUnmounted, watch } from 'vue'
import { Activity, ArrowLeft, Blocks, BookOpen, Cable, ChevronLeft, ChevronRight, MessageSquareText, PanelRight, PanelRightClose, UsersRound, RefreshCw, X } from 'lucide-vue-next'
import { eye as e, type Area } from './eye.ts'
import Directory from './Directory.vue'
import Workspace from './Workspace.vue'
import Inspector from './Inspector.vue'
import RecordDialog from './RecordDialog.vue'
import Connection from './Connection.vue'
import Plugins from './Plugins.vue'

const tabs = [
  { id:'sessions', text:'会话', icon:MessageSquareText },
  { id:'friends', text:'好友', icon:UsersRound },
  { id:'plugins', text:'插件', icon:Blocks },
  { id:'events', text:'事件', icon:Activity },
] as const
function go(id:Area) {
  if (id === e.area && innerWidth <= 760) e.menu = !e.menu
  else e.navigate(id)
}
let timer: number
function shortcut(event:KeyboardEvent) {
  if (e.help || e.raw) return
  if (event.key === 'Escape') {
    if (e.side && innerWidth <= 1100) e.side = false
    else if (e.cut !== undefined) e.endReplay()
    else e.menu = false
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase()==='k') {
    event.preventDefault()
    if (innerWidth <= 760) e.menu = true
    requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('#directory-search')?.focus())
  }
}
const compact = matchMedia('(max-width: 1100px)')
function resize() {
  e.side = !compact.matches
  e.menu = false
}
onMounted(() => {
  void e.refresh(true)
  timer = window.setInterval(() => { if (!document.hidden && (!e.isDemo || e.failure)) void e.refresh() }, 1500)
  document.addEventListener('keydown',shortcut)
  compact.addEventListener('change',resize)
})
onUnmounted(() => {
  clearInterval(timer)
  document.removeEventListener('keydown',shortcut)
  compact.removeEventListener('change',resize)
})
watch(()=>[e.filter,e.onlyIssues,e.showMore],()=>{ e.page = 1 },{flush:'sync'})
</script>

<template>
  <div class="window" :class="{ 'show-menu': e.menu, 'show-side':e.side && e.area!=='plugins' }">
    <nav class="rail" aria-label="主要功能">
      <button class="brand" aria-label="关于 harnessEye" @click="e.help=true"><img src="/eye.svg" alt=""></button>
      <button v-for="t in tabs" :key="t.id" class="nav-item" :aria-pressed="t.id===e.area" @click="go(t.id)">
        <component :is="t.icon" :size="22"/>{{ t.text }}
      </button>
      <div class="stretch"></div>
      <button class="nav-item" @click="e.help=true"><Cable :size="21"/>连接</button>
    </nav>
    <Directory/>
    <main>
      <div v-if="e.failure || e.overview?.notice" role="alert" class="error flex">
        <span class="stretch">{{ e.failure || e.overview?.notice }}</span>
        <button @click="e.refresh(true)">重试</button>
      </div>
      <header class="top flex">
        <button class="icon mobile" aria-label="打开列表" @click="e.menu=true"><ChevronLeft/></button>
        <button v-if="e.info?.parent && e.area!=='plugins'" class="icon" title="返回上级会话" aria-label="返回上级会话"
          :disabled="!e.sessions.some(s=>s.id===e.info?.parent)" @click="e.chooseSession(e.info.parent)"><ArrowLeft :size="19"/></button>
        <div class="stretch">
          <div class="flex headline">
            <h1 class="clip">{{ e.area==='plugins' ? e.plugin?.name || '插件目录' : e.info ? e.title(e.info) : 'harnessEye' }}</h1>
            <span v-if="e.isDemo" class="tag amber">示例数据</span>
          </div>
          <div v-if="e.area==='plugins'" class="subtitle clip">{{ e.plugin?.module || 'DeepSeek Harness' }}</div>
          <div v-else-if="e.info" class="subtitle clip">{{ e.info.project || 'DeepSeek Harness' }}<b>·</b>{{ e.info.origin==='subagent' ? '子智能体' : '主会话' }}<b>·</b>{{ e.trace?.marks.length ?? '…' }} 条事件</div>
          <div v-else class="subtitle">DeepSeek Harness 观察窗</div>
        </div>
        <div v-if="!e.isDemo" class="track flex">
          <button class="follow flex" :aria-pressed="e.follow" @click="e.follow=!e.follow; if(e.follow)e.refresh(true)">
            <i class="dot" :class="{off: !e.follow || e.failure}"></i>{{e.follow ? '自动跟踪' : '已暂停'}}
          </button>
          <button class="icon" aria-label="刷新" title="刷新" @click="e.refresh(true)"><RefreshCw :size="16" :class="{spin:e.busy}"/></button>
        </div>
        <button v-if="e.area!=='plugins' && e.info" class="icon" :class="{on:e.side}" :aria-pressed="e.side" aria-label="步骤详情" title="步骤详情" @click="e.side=!e.side">
          <component :is="e.side?PanelRightClose:PanelRight" :size="19"/>
        </button>
      </header>
      <Plugins v-if="e.area==='plugins'"/>
      <Workspace v-else-if="e.trace && !e.trace.message"/>
      <section v-else class="empty">
        <RefreshCw v-if="e.loading||e.busy" class="spin" :size="32"/>
        <BookOpen v-else :size="32"/>
        <h2>{{ e.loading || e.busy ? '读取会话中…' : e.trace?.message || '等待 DeepSeek Harness 会话' }}</h2>
        <template v-if="!e.loading && !e.busy">
          <p>在原界面发送一条消息，日志写入后就能在这里查看执行过程。</p>
          <button class="primary" @click="e.help=true">查看连接方式 <ChevronRight :size="16"/></button>
          <button class="link" @click="e.navigate('plugins')">浏览官方插件目录</button>
        </template>
      </section>
    </main>
    <button v-if="e.side&&e.area!=='plugins'" class="scrim" aria-label="收起详情面板" @click="e.side=false"></button>
    <aside v-if="e.side&&e.area!=='plugins'" class="details">
      <header class="top flex">
        <h2 class="stretch">{{e.area==='events'?'事件详情':'步骤详情'}}</h2>
        <button class="icon" aria-label="关闭详情" @click="e.side=false"><X :size="18"/></button>
      </header>
      <Inspector v-if="e.selected" :key="e.currentId + '-' + e.selected.seq" :row="e.selected"/>
      <div v-else class="empty"><p>选中一个步骤查看详情</p></div>
    </aside>
    <RecordDialog v-if="e.raw" :item="e.raw" @close="e.raw=undefined"/>
    <Connection v-if="e.help" @close="e.help=false"/>
  </div>
</template>
