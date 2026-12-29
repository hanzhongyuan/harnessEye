import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { join, resolve } from 'node:path'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { hosts } from '../server/live.ts'

const cli = process.env.DSH_CLI
if (!cli) throw new Error('Set DSH_CLI to the official npm package’s lib/bin.js')
const scratch = resolve('.work')
await mkdir(scratch, { recursive:true })
const dir = await mkdtemp(join(scratch, 'integration-'))
const cwd = join(dir, 'workspace'), home = join(dir, 'home'), live = join(dir, 'live')
await Promise.all([mkdir(cwd),mkdir(home)])
await writeFile(join(cwd,'first.txt'),'amber-123')
await writeFile(join(cwd,'second.txt'),'green-456')
const patch = join(dir, 'observer.yml')
await writeFile(patch, JSON.stringify([{ insert:[
  { id:'eye-observer', name:resolve('observer/index.mjs') },
  { id:'eye-model', name:resolve('tests/fixtures/adapter.mjs') },
]}]))
const env: Record<string,string> = {
  DSH_HOME:home, HOME:home, USERPROFILE:home, HARNESSEYE_LIVE_DIR:live,
  DSH_TELEMETRY_DISABLED:'1', PATH:process.env.PATH!,
}
for (const key of ['SystemRoot','COMSPEC','PATHEXT','TEMP','TMP','WINDIR','ProgramFiles','LANG']) {
  if (process.env[key]) env[key] = process.env[key]!
}
const dsh = spawn(process.execPath,[resolve(cli),'--profile','sdk','--patch',patch],{cwd,env,windowsHide:true})
const exit = once(dsh,'exit')
const timeout = setTimeout(() => dsh.kill(), 60000)
dsh.stderr.on('data', c => process.stderr.write(c))
const output = createInterface({input:dsh.stdout})
let id = 0
const iterator = output[Symbol.asyncIterator]()
async function invoke(method:string, params?:object) {
  dsh.stdin.write(JSON.stringify({jsonrpc:'2.0',id:++id,method,params}) + '\n')
  while (true) {
    const {value, done} = await iterator.next()
    if (done) throw new Error('DSH closed before ' + method)
    const reply = JSON.parse(value)
    if (reply.id === id) {
      if (reply.error) throw new Error(JSON.stringify(reply.error))
      return reply.result
    }
  }
}
try {
  await invoke('initialize',{cwd,provider:'harnesseye-fixture',model:'scripted'})
  const sessionId = 'harnesseye-session'
  await invoke('session/prompt',{sessionId,contentBlocks:[{type:'text',text:'Read both fixture files.'}]})
  await delay(1400)
  const snapshots = await hosts(live)
  const waiting = invoke('session/wait',{sessionId})
  await waiting
  await delay(450)
  const active = await hosts(live)
  console.log({ plugins:active[0]?.plugins.length, bindings:active[0]?.plugins.filter(p=>p.requires?.length).length,
    listeners:active[0]?.plugins.filter(p=>p.listens?.length).length, dispatches:active[0]?.dispatches.length,
    changes:active[0]?.transitions.length, requests:active[0]?.pulses.filter(p=>p.start && p.end).length,
    during:snapshots[0]?.pulses.length, after:active[0]?.pulses.length })
  assert.equal(active.length,1)
  assert(active[0].plugins.length > 10)
  assert(active[0].plugins.some(p=>p.module==='@deepseek-ai/dsh-agent-loop' && p.requires?.some(r=>r.service==='tools')))
  assert(active[0].plugins.some(p=>p.listens?.includes('session/event')))
  assert.equal(active[0].dispatches.find(d=>d.name==='tools/execute')?.count,2)
  assert.equal(active[0].pulses.filter(p=>p.type==='stream/end' && p.start && p.end && p.seq).length,2)
  for (const type of ['tools/pre-execute','tools/execute','tools/post-execute']) {
    assert.equal(active[0].pulses.filter(p=>p.type===type && p.callId).length,2)
  }
  assert(active[0].pulses.some(p=>p.type==='stream/start'))
  assert.equal(active[0].pulses.filter(p=>p.type==='tool/result').length,2)
  assert.equal(active[0].pulses.filter(p=>p.type==='execution/result').length,2)
  assert(active[0].pulses.some(p=>p.type==='turn/end'))
  await invoke('shutdown')
  dsh.stdin.end()
  await exit
  assert.equal((await hosts(live)).length,0)
} finally {
  if (dsh.exitCode === null && !dsh.killed) dsh.kill()
  clearTimeout(timeout)
}
