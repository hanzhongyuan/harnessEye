import './check-node.mjs'
import { fork, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

if (!existsSync(new URL('../dist/index.html', import.meta.url))) {
  console.error('尚未构建界面。请先运行 npm run build。')
  process.exit(1)
}
const check = process.argv.includes('--check')
const args = process.argv.slice(2).filter(arg=>arg!=='--check')
const reader = fork(new URL('../server/main.ts', import.meta.url), args, {
  execArgv: ['--permission', '--allow-fs-read=*'],
  env: { ...process.env, NODE_OPTIONS: '', NODE_COMPILE_CACHE: '' },
})
reader.on('message', async ({ url }) => {
  if (check) {
    try {
      const endpoint = new URL(url)
      const token = new URLSearchParams(endpoint.hash.slice(1)).get('access')
      const headers = { Authorization: 'Bearer '+token }
      const page = await fetch(endpoint)
      const result = await fetch(new URL('/api/overview',endpoint),{headers})
      if (!page.ok || !result.ok) throw new Error('本机页面或读取接口不可用')
      const { sessions, hosts, version, mode, notice } = await result.json()
      if (notice) throw new Error(notice)
      console.log('harnessEye · DSH '+version+' · '+(mode==='demo'?'示例':'本机')+' · '+sessions.length+' 个会话 · '+hosts.length+' 个在线实例')
      if (sessions.length) {
        const request = new URL('/api/trace',endpoint)
        request.searchParams.set('id',sessions[0].id)
        const response = await fetch(request,{headers})
        if (!response.ok) throw new Error('读取最新会话失败')
        const trace = await response.json()
        if (trace.message) throw new Error(trace.message)
        console.log('最新会话可读取，共 '+trace.marks.length+' 条事件。')
      }
    } catch(e) {
      process.exitCode = 1
      console.error('检查未完成。',e.message)
    } finally { stop() }
    return
  }
  console.log('\nharnessEye  ·  仅本机可用\n' + url + '\n\n请勿分享此链接。按 Ctrl+C 停止观察。\n')
  if (args.includes('--no-open')) return
  const [command, ...argv] = process.platform === 'win32'
    ? ['rundll32.exe', 'url.dll,FileProtocolHandler', url]
    : [process.platform === 'darwin' ? 'open' : 'xdg-open', url]
  const browser = spawn(command, argv, { stdio:'ignore', windowsHide:true, detached:true })
  browser.on('error', () => console.error('请用浏览器打开上方本机链接。'))
  browser.unref()
})
reader.on('exit', code => { if (code!==0) process.exitCode = code ?? 1 })
function stop() { if (reader.connected) reader.send('close', () => {}) }
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
