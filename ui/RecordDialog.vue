<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { Braces, Check, Copy, X, MessagesSquare } from 'lucide-vue-next'
import { api } from './api.ts'
const props=defineProps<{item:{id:string,seq:number,context:boolean}}>()
const emit=defineEmits<{close:[]}>()
const dialog=ref<HTMLDialogElement>()
const value=shallowRef<unknown>()
const context=shallowRef<Awaited<ReturnType<typeof api.context>>>()
const error=ref('')
const copied=ref(false)
const formatted=ref(props.item.context)
const pretty=(v:unknown)=>JSON.stringify(v,null,2)
const json=computed(()=>pretty(value.value))
const role:Record<string,string>={system:'系统提示词',user:'用户与环境',developer:'开发者上下文',assistant:'模型回复',tool:'工具结果'}
async function copy() {
  try {await navigator.clipboard.writeText(json.value); copied.value=true; setTimeout(()=>copied.value=false,1800)}
  catch {error.value='浏览器无法访问剪贴板，请手动选择并复制。'}
}
onMounted(async()=>{
  dialog.value?.showModal()
  const {id,seq,context:readContext}=props.item
  try {
    if(readContext) { context.value=await api.context(id,seq); value.value=context.value }
    else value.value=await api.record(id,seq)
  } catch(e) {error.value=e instanceof Error?e.message:'记录读取失败'}
})
</script>

<template>
  <dialog ref="dialog" class="record" @close="emit('close')" @click.self="dialog?.close()">
    <div class="dialog-body">
      <header class="flex">
        <component :is="item.context?MessagesSquare:Braces" :size="20"/>
        <h2 class="stretch">{{item.context?'模型上下文':'原始事件'}} · #{{item.seq}}</h2>
        <button v-if="context" class="mini" @click="formatted=!formatted">{{formatted?'JSON':'按消息查看'}}</button>
        <button v-if="value" class="mini flex" @click="copy"><component :is="copied?Check:Copy" :size="15"/>{{copied?'已复制':'复制'}}</button>
        <button class="icon" aria-label="关闭原始记录" @click="dialog?.close()"><X :size="19"/></button>
      </header>
      <p v-if="error" class="error">{{error}}</p>
      <p v-else-if="!value" class="notice">正在读取会话…</p>
      <p v-if="context" class="explain">DSH 根据这条事件之前的日志还原了 {{context.messages.length}} 条消息。适配器可能会在发送前继续转换请求。</p>
      <div v-if="context && formatted" class="scroll record-list">
        <details v-if="context.header"><summary>请求配置与可用工具 · #{{context.headerSeq}}</summary><pre>{{pretty(context.header)}}</pre></details>
        <details v-for="entry in context.messages" :key="entry.seq">
          <summary>{{role[entry.message.role]||entry.message.role}} · #{{entry.seq}}</summary>
          <pre>{{pretty(entry.message)}}</pre>
        </details>
        <details v-if="context.replacements.length"><summary>上下文替换记录</summary><pre>{{pretty(context.replacements)}}</pre></details>
      </div>
      <pre v-else-if="value" class="scroll whole">{{json}}</pre>
    </div>
  </dialog>
</template>
