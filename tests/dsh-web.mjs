// End-to-end check with DSH Web, the optional observer, and two isolated local tabs.
import assert from 'node:assert/strict'
import { executablePath } from './chrome.ts'
import { spawn, fork } from 'node:child_process'
import { createInterface } from 'node:readline'
import { resolve, join } from 'node:path'
import { writeFile, mkdir, mkdtemp } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { createServer } from 'node:net'
const cli = process.env.DSH_CLI
if (!cli) throw new Error('Set DSH_CLI to the official npm package’s lib/bin.js')
await mkdir('.work/screens',{recursive:true})
const home = await mkdtemp(resolve('.work/gui-'))
const cwd=join(home,'deepseek-harness','default-workspace'), live=join(home,'live')
await mkdir(cwd,{recursive:true})
await writeFile(join(cwd,'first.txt'),'A new day')
await writeFile(join(cwd,'second.txt'),'A good day')
const temp = createServer()
temp.listen(0,'127.0.0.1')
await once(temp,'listening')
const port=temp.address().port
temp.close()
const env={ EYE_WEB_TEST:'1', DSH_HOME:home, HOME:home, USERPROFILE:home, HARNESSEYE_LIVE_DIR:live, DSH_TELEMETRY_DISABLED:'1', DSH_PRODUCT_ANALYTICS_OTLP_URL:'http://127.0.0.1:9', PATH:process.env.PATH }
for(const key of ['SystemRoot','COMSPEC','PATHEXT','TEMP','TMP','WINDIR','ProgramFiles','LANG']) if(process.env[key])env[key]=process.env[key]
const patch=join(home,'web.yml')
await writeFile(patch, JSON.stringify([
  {id:'agent-default-model',config:{provider:'harnesseye-fixture',model:'scripted'}},
  {id:'workspace-controller',config:{documentsDirectory:home}},
  {id:'product-analytics',disabled:true},
  {insert:[
    {id:'eye-observer',name:resolve('observer/index.mjs')},
    {id:'eye-model',name:resolve('tests/fixtures/adapter.mjs')},
  ]},
]))
const dsh=spawn(process.execPath,[resolve(cli),'--profile','web','--patch',patch,'--port',String(port),'--no-open'],{cwd,env,windowsHide:true})
const proc=fork(resolve('server/main.ts'),[],{execArgv:['--permission','--allow-fs-read=*'],env,windowsHide:true})
const eyeUrl=Promise.race([once(proc,'message'), once(proc,'exit').then(()=>{throw Error('Reader stopped before startup')})])
const waitFor=new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('DSH startup timed out')),45000)
  for(const stream of [dsh.stdout,dsh.stderr]) createInterface({input:stream}).on('line',line=>{
    const match=line.match(/http:\/\/(?:localhost|127\.0\.0\.1):\d+\/\S+/)
    if(match){clearTimeout(timer);resolve(match[0])}

  })
  dsh.on('exit',code=>{clearTimeout(timer);reject(Error('DSH exit '+code))})
})
let b
try {
  const [url, [{url:eye}]]=await Promise.all([waitFor,eyeUrl])
  b=await chromium.launch({executablePath,headless:true})
  const c=await b.newContext({viewport:{width:1050,height:840},locale:'zh-CN',reducedMotion:'reduce'})
  await c.route('**/*',r=>/^https?:\/\/(localhost|127\.0\.0\.1):/.test(r.request().url())?r.continue():r.abort())
  const [web,view]=await Promise.all([c.newPage(),c.newPage()])
  web.setDefaultTimeout(16000);view.setDefaultTimeout(16000)
  await Promise.all([web.goto(url),view.goto(eye)])
  const shot = (page, name) => page.screenshot({path:'.work/screens/'+name+'.png',animations:'disabled'})
  const button = (name) => view.getByRole('button',{name,exact:true})
  await web.getByRole('button',{name:'继续',exact:true}).last().click()
  const editor = web.locator('[contenteditable=true],textarea').first()
  await editor.click()
  await web.keyboard.insertText('请分别读取 first.txt 和 second.txt，汇报读取情况。')
  await web.keyboard.press('Enter')
  await view.locator('.stats').getByText('工具 2').waitFor()
  assert.equal(await view.locator('.conclusion').count(),0,'must observe the turn in progress')
  await shot(web,'web-progress')
  await shot(view,'eye-progress')
  await view.locator('.conclusion').getByText(/本轮已完成/).waitFor()
  await web.getByText('Finished reading both files.',{exact:true}).last().waitFor()
  await view.locator('.timeline').getByText('Finished reading both files.',{exact:true}).waitFor()
  assert.match(await view.locator('.stats').innerText(),/650 tokens/)
  await delay(300)
  await shot(web,'web-done')
  await shot(view,'eye-done')
  for(const [file,output] of [['first.txt','A new day'],['second.txt','A good day']]){
    await view.locator('.step').filter({hasText:file}).click()
    const inspect = view.locator('.inspector')
    await inspect.getByText('工具执行阶段').waitFor()
    const details = await inspect.innerText()
    for(const word of [file,output,'执行前检查','执行工具','处理结果','返回结果']) assert(details.includes(word),word)
    await button('关闭详情').click()
  }
  await view.locator('.timeline').getByText('Finished reading both files.',{exact:true}).click()
  await view.locator('.inspector').getByText('请求耗时').waitFor()
  await button('查看本次模型上下文').click()
  await view.locator('dialog details').last().waitFor()
  const text = await view.locator('dialog').textContent()
  for(const value of ['A new day','A good day']) assert(text.includes(value))
  assert(!text.includes('Finished reading both files.'),'the answer must not appear in its own input')
  await button('关闭原始记录').click()
  await button('关闭详情').click()
  await button('插件').click()
  await view.getByRole('button',{name:/当前实例 \d+/}).click()
  await view.locator('.chart-note').getByText(/Cordis 绑定/).waitFor()
  const node = view.locator('.map-col.left button').filter({hasText:'ctx.llm'})
  assert.match(await node.innerText(),/模型服务/)
  await shot(view,'eye-bindings')
  await button('事件订阅').click()
  await view.locator('.signal summary').first().waitFor()
  await button('整个实例').click()
  const sessionSignal=view.locator('.signal').filter({hasText:'session/event'}).first()
  await sessionSignal.locator('summary').click()
  assert(await sessionSignal.locator('button').count()>1)
  await sessionSignal.locator('summary').click()
  const dispatch=view.locator('.signal summary').filter({hasText:'tools/execute'}).first()
  assert.match(await dispatch.innerText(),/2 次/)
  await dispatch.click()
  await shot(view,'eye-subscriptions')
  await button('服务关系').click()
  await node.click()
  assert.equal((await view.locator('main h1').innerText()).trim(),'模型服务')
  await button('会话').click()
  await button('固定当前会话').click()
  await web.getByRole('button',{name:'新建会话',exact:true}).first().click()
  await view.locator('.entries .entry').nth(1).waitFor()
  assert.match(await view.locator('.stats').innerText(),/650 tokens/)
  await button('跟随最新会话').click()
  await view.locator('.stats').getByText('模型 0').waitFor()
  console.log('DSH Web + harnessEye passed: running and completed task, file contents, context, timing, service bindings, pin and follow.')
} finally {
  await b?.close()
  if(dsh.exitCode===null)dsh.kill()
  if(proc.connected)proc.send('close')
}
