<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ArrowUpRight, Cable, X } from 'lucide-vue-next'
import { eye as e } from './eye.ts'
import { briefTime } from '../shared/trace.ts'
import { version } from '../shared/catalog.ts'
const emit=defineEmits<{close:[]}>()
const dialog=ref<HTMLDialogElement>()
onMounted(()=>dialog.value?.showModal())
</script>
<template>
  <dialog ref="dialog" class="help" @close="emit('close')" @click.self="dialog?.close()">
    <div class="dialog-body">
      <header class="flex">
        <Cable :size="20"/><h2 class="stretch">连接 DeepSeek Harness</h2>
        <button class="icon" aria-label="关闭连接说明" @click="dialog?.close()"><X :size="18"/></button>
      </header>
      <div class="scroll guide">
        <h3>会话日志 · {{e.isDemo?'离线示例':e.failure||e.overview?.notice?'读取异常':'本机只读'}}</h3>
        <p v-if="e.isDemo">当前展示虚构的演示任务。启动 <code>npm start</code> 后，会显示本机 DSH 会话。</p>
        <p v-else>上次检查 {{briefTime(e.lastSync)}}，共 {{e.sessions.length}} 个会话。在原窗口发消息、批准操作，在此跟踪同一次执行。窗口可见时约每 1.5 秒刷新一次。手动选中会话后固定查看，点击左上角图钉恢复跟随最新会话。</p>
        <p>默认读取 <code>$DSH_HOME/sessions</code> 或 <code>~/.dsh/sessions</code>。可用 <code>npm start -- --sessions "目录"</code> 指定其他会话根目录。未压缩的 JSONL 加 <code>--raw</code>。</p>
        <h3>实时插件 · {{ e.hosts.length ? '已连接' : '未接入' }}</h3>
        <p>可选的观察插件能提供模型流开始与结束、工具返回和当前插件状态。仅用日志时，仍可回看已写入的事件。</p>
        <label v-if="e.hosts.length" class="select flex">实例
          <select v-model="e.hostId" aria-label="选择实例">
            <option value="">自动匹配</option>
            <option v-for="h in e.hosts" :key="h.instance" :value="h.instance">{{h.instance.slice(0,8)}} · {{h.plugins.length}} 个配置项</option>
          </select>
        </label>
        <p>在项目目录运行 <code>npm run observer:patch</code>，将输出的 <code>--patch</code> 参数加到 DSH CLI 启动命令。启用后检查“插件 → 当前实例”。普通桌面版可直接并排查看会话日志。</p>
        <h3>可见范围</h3>
        <p>当前版本基于官方组件 {{version}}。记录详情包含本机原始内容。没有事件的插件只能看配置或加载状态，无法确定每次调用。绿色状态只表示所标注的步骤已完成。</p>
        <a class="link flex" href="https://github.com/hanzhongyuan/harnessEye#readme" target="_blank" rel="noreferrer">接入指南与项目源码 <ArrowUpRight :size="15"/></a>
      </div>
    </div>
  </dialog>
</template>
