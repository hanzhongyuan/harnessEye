<script setup lang="ts">
import { computed } from 'vue'
import { ArrowUpRight, Boxes, Braces, ChartNoAxesColumn, ChevronRight, FileCode2, MessagesSquare, Network, Route, UsersRound } from 'lucide-vue-next'
import { eye as e } from './eye.ts'
import { byPlugin } from '../shared/catalog.ts'
import { duration, statusText } from '../shared/trace.ts'
import type { Span } from '../shared/schema.ts'
import { colorFor, markIcon } from './icons.ts'
const props = defineProps<{row:Span}>()
const plugin = computed(()=>byPlugin.get(props.row.plugin ?? ''))
const related = computed(()=>{
  const r = props.row
  return e.spans.filter(s=>s.seq!==r.seq && s.turn===r.turn && s.inherited===r.inherited && s.step===r.step && (
    (s.key && s.key===r.parent) || (s.parent && s.parent===r.key) ||
    (r.step!==undefined && !s.parent && !r.parent && (r.kind==='model' && s.kind==='tool'||r.kind==='tool' && s.kind==='model'))
  ))
})
const peer = computed(()=>e.sessions.find(s=>s.id===props.row.peer))
const program = computed(()=>{
  if (props.row.summary!=='run_code' || !props.row.input) return
  try { const {code}=JSON.parse(props.row.input); if(typeof code==='string')return code } catch { /* See full record. */ }
})
const connected = computed(()=>e.host?.plugins.filter(p=>p.module===plugin.value?.module))
const asTime = (at:number)=>new Date(at).toLocaleString('zh-CN',{hour12:false})+'.'+String(at%1000).padStart(3,'0')
const phase:Record<string,string> = {'tools/pre-execute':'执行前检查','tools/execute':'执行工具','tools/post-execute':'处理结果','execution/result':'返回结果','execution/error':'返回错误'}
</script>

<template>
  <div class="inspector scroll">
    <div class="flex">
      <div :class="['avatar',colorFor(row)]"><component :is="markIcon(row)" :size="20"/></div>
      <div class="stretch"><h3>{{row.title}}</h3><small class="clip">{{row.type}}</small></div>
      <span :class="['tag',row.status]">{{statusText[row.status]}}</span>
    </div>
    <dl>
      <dt>{{row.end===undefined?'记录时间':'开始时间'}}</dt><dd>{{asTime(row.at)}}</dd>
      <dt v-if="row.end!==undefined">结束时间</dt><dd v-if="row.end!==undefined">{{asTime(row.end)}}</dd>
      <dt v-if="row.end!==undefined">{{row.timedRequest?'请求耗时':row.kind==='model'?'流输出耗时':'记录耗时'}}</dt><dd v-if="row.end!==undefined">{{duration(row.end-row.at)}}</dd>
      <dt v-if="row.timedRequest && row.firstAt">首分片延迟</dt><dd v-if="row.timedRequest && row.firstAt">{{duration(row.firstAt-row.at)}}</dd>
      <dt v-if="row.turn!==undefined">所属位置</dt><dd v-if="row.turn!==undefined">第 {{row.turn}} 轮 <template v-if="row.step!==undefined">· 步骤 {{row.step}}</template></dd>
      <dt v-if="row.key">标识</dt><dd v-if="row.key" class="mono">{{row.key}}</dd>
      <dt v-if="row.parent">上级调用</dt><dd v-if="row.parent" class="mono">{{row.parent}}</dd>
      <dt v-if="row.model">模型</dt><dd v-if="row.model">{{row.model}}</dd>
      <dt v-if="row.summary && row.kind==='tool'">工具名</dt><dd v-if="row.summary && row.kind==='tool'" class="mono">{{row.summary}}</dd>
    </dl>
    <section v-if="row.live?.length" class="info-block">
      <h4>工具执行阶段</h4>
      <div v-for="(p,i) in row.live" :key="i" class="related flex" :title="p.type">
        <i class="dot"></i><span class="stretch">{{phase[p.type] || p.type}}</span>
        <time>+{{duration(p.time-row.at)}}</time>
      </div>
    </section>
    <div v-if="plugin" class="info-block">
      <button class="detail-plugin flex" @click="e.choosePlugin(plugin.id,true)">
        <Boxes :size="17"/><span class="stretch clip">{{plugin.name}}</span><small>关联插件</small><ArrowUpRight :size="15"/>
      </button>
      <small class="hint">{{connected?.length ? '当前实例有 '+connected.length+' 项同包配置。' : ''}}根据官方配置关联，实际处理模块可能随预设变化。</small>
    </div>
    <button v-if="peer" class="wide flex" @click="e.chooseSession(peer.id,'friends')"><UsersRound :size="16"/><span class="stretch clip">{{e.actor(peer)}}</span><ChevronRight :size="15"/></button>
    <div v-if="row.usage" class="info-block">
      <h4 class="flex"><ChartNoAxesColumn :size="16"/>Token 用量</h4>
      <div class="bar"><i :style="{width:(100*row.usage.input / Math.max(1,row.usage.total))+'%'}"></i></div>
      <div class="flex split"><small>输入 {{row.usage.input}}</small><small>输出 {{row.usage.output}}</small></div>
      <small v-if="row.usage.cached!==undefined">缓存读取 {{row.usage.cached}}</small>
    </div>
    <button v-if="row.kind==='model'" class="wide flex" @click="e.inspect(row.seq,true)"><MessagesSquare :size="16"/>查看本次模型上下文<ChevronRight :size="15"/></button>
    <div v-for="(part,k) in [program || row.input,row.output]" :key="k">
      <section v-if="part" class="info-block">
        <h4 class="flex"><span class="stretch">{{k===0?(program?'程序源码':'输入'):'输出'}}</span>
          <button class="link" @click="e.inspect(k===0?row.seq:row.finishSeq??row.seq)">展开原文</button>
        </h4>
        <pre class="data" :class="{bad:row.status==='error'}">{{part}}</pre>
      </section>
    </div>
    <p v-if="row.status==='pending'" class="notice">尚未读到结束事件。长时间没有更新时，请在 DSH 原窗口核实任务状态。</p>
    <section v-if="related.length" class="info-block">
      <h4 class="flex"><Network :size="15"/>关联步骤</h4>
      <button v-for="s in related" :key="s.seq" class="related flex" @click="e.locate(s.seq)">
        <component :is="markIcon(s)" :size="15"/><span class="stretch clip">{{s.key===row.parent&&row.parent?'上级 · ':''}}{{s.title}}</span><small>#{{s.seq}}</small><ChevronRight :size="14"/>
      </button>
    </section>
    <section class="info-block">
      <h4 class="flex"><FileCode2 :size="16"/>原始事件</h4>
      <button class="related flex" @click="e.inspect(row.seq)"><Braces :size="15"/><span class="clip stretch">{{row.type}}</span><small>#{{row.seq}}</small><ArrowUpRight :size="14"/></button>
      <button v-if="row.finishSeq!==undefined" class="related flex" @click="e.inspect(row.finishSeq)"><Braces :size="15"/><span class="clip stretch">{{row.finishType}}</span><small>#{{row.finishSeq}}</small><ArrowUpRight :size="14"/></button>
      <button v-if="e.area!=='events'" class="link flex" @click="e.locate(row.seq,'events')"><Route :size="14"/>在事件日志中定位</button>
      <button v-else class="link flex" @click="e.locate(row.seq)"><Route :size="14"/>在执行过程中定位</button>
    </section>
  </div>
</template>
