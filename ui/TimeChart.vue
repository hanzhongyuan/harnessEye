<script setup lang="ts">
import { computed } from 'vue'
import { eye as e } from './eye.ts'
import { duration } from '../shared/trace.ts'
import type { Span } from '../shared/schema.ts'
import { colorFor, markIcon } from './icons.ts'
const props = defineProps<{items: Span[]}>()
const rows = computed(()=>props.items.filter(s=>s.kind!=='message'))
const start = computed(()=>Math.min(...props.items.map(s=>s.at)))
const total = computed(()=>Math.max(1,...rows.value.map(s=>(s.end??s.at)-start.value)))
const pct = (value:number)=>Math.min(100,Math.max(0,value/total.value*100))+'%'
</script>

<template>
  <div class="gantt">
    <div class="gantt-row scale"><small>相对时间</small>
      <div><span>0</span><span>{{duration(total/2)}}</span><span>{{duration(total)}}</span></div><small>耗时</small>
    </div>
    <button v-for="r in rows" :key="r.seq" :data-selected="r.seq===e.selected?.seq" :class="['gantt-row',colorFor(r)]" @click="e.choose(r)">
      <strong class="flex"><component :is="markIcon(r)" :size="15"/><span class="clip">{{r.title}}</span></strong>
      <span class="range"><i :style="{left:pct(r.at-start),width:pct((r.end??r.at)-r.at)}"></i></span>
      <time>{{r.end!==undefined?duration(r.end-r.at):'—'}}</time>
    </button>
    <p class="chart-note">时间条重叠表示区间交叠。模型优先使用实时请求起止时间，仅有日志时从首个流分片算起。工具耗时包含审批等待。单个时间点没有可计算的耗时。</p>
  </div>
</template>
