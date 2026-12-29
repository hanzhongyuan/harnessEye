import assert from 'node:assert/strict'
import test from 'node:test'
import { KNOWN_SESSION_EVENT_TYPES } from '@deepseek-ai/dsh-session'
import { byPlugin, plugins, runtimePlugin } from '../shared/catalog.ts'
import { relations } from '../shared/relations.ts'
import type { Pulse, SessionInfo } from '../shared/schema.ts'
import { matchText, spansOf } from '../shared/trace.ts'
import { historyAt } from '../server/details.ts'
import { project, type Envelope } from '../server/project.ts'
import { demoSource } from '../server/sample.ts'

const info:SessionInfo = {id:'test',created:0,updated:0,title:'test',format:4,revision:'a'}
function event(seq:number,type:string,data:object = {},sourceEventSeqs?:number[]):Envelope {
  return {seq,type,time:seq*100,data,sourceEventSeqs}
}
function call(seq:number,callId:string,step=1) {
  return event(seq,'tool/call',{turn:1,step,callId,name:'read',arguments:JSON.stringify({file_path:callId})})
}
function result(seq:number,toolCallId:string,source?:number,step=1,isError=false) {
  return event(seq,'tool/result',{turn:1,step,message:{toolCallId,isError,content:[{type:'text',text:toolCallId+' result'}]}},
    source===undefined?undefined:[source])
}
const marks = (events:Envelope[],inherited=0)=>project(info,events,inherited).marks

test('all installed DSH session event types get an explicit title and valid optional plugin link',()=>{
  const rows = marks([...KNOWN_SESSION_EVENT_TYPES].map((t,i)=>event(i,t)))
  assert.equal(rows.length,KNOWN_SESSION_EVENT_TYPES.size)
  for(const row of rows){
    assert.notEqual(row.title,row.type,row.type)
    if(row.plugin) assert(byPlugin.has(row.plugin),row.plugin)
  }
  assert.equal(plugins.length,new Set(plugins.map(p=>p.id)).size)
})

test('parallel calls with the same name can return in reverse order',()=>{
  const out=spansOf(marks([call(0,'a'),call(1,'b'),result(2,'b',1),result(3,'a',0,1,true)]))
  assert.deepEqual(out.map(s=>[s.key,s.finishSeq,s.output,s.status]),[
    ['a',3,'a result','error'],['b',2,'b result','ok'],
  ])
  assert.equal(out[0].plugin,'tool-fs')
  assert(matchText('ＲＥＡＤ   a',out[0].summary,out[0].input))
})

test('a reused call ID needs an unambiguous match and cannot cross steps or inherited history',()=>{
  const both=[call(0,'a'),call(1,'a')]
  const unpaired=spansOf(marks([...both,result(2,'a')]))
  assert.equal(unpaired.length,3)
  assert.equal(unpaired[0].status,'pending')
  assert.equal(unpaired[1].end,undefined)
  const explicit=spansOf(marks([...both,result(2,'a',1),result(3,'a',0)]))
  assert.deepEqual(explicit.map(s=>s.finishSeq),[3,2])
  assert.equal(spansOf(marks([call(0,'a'),result(1,'a',0,2)])).length,2)
  assert.equal(spansOf(marks([call(0,'a'),result(1,'a',0)],1)).length,2)
  assert.equal(spansOf(marks([call(0,'a'),result(1,'b',0)])).length,2)
})

test('nested tools, denial and a missing finish remain distinct',()=>{
  const out=spansOf(marks([
    call(0,'parent'),
    event(1,'tool/ptc-dispatch-start',{subCallId:'nested',parentCallId:'parent',name:'read',arguments:{file_path:'hello'}}),
    event(2,'approval/asked',{id:'approval-a',callId:'nested',toolName:'read'}),
    event(3,'approval/decided',{id:'approval-a',outcome:'rejected'}),
    event(4,'tool/ptc-dispatch',{subCallId:'nested',parentCallId:'parent',isError:true}),
  ]))
  assert.deepEqual(out.map(s=>[s.status,s.parent]),[['pending',undefined],['error','parent'],['denied','nested']])
})

test('surface replacements and non-human injections do not duplicate a model or user message',()=>{
  const out=project(info,[
    event(0,'user/message',{source:{kind:'runtime-context'},content:[{type:'text',text:'injected'}]}),
    event(1,'user/message',{source:{kind:'user'},content:[{type:'text',text:'task'}]}),
    {...event(2,'assistant/message'),surfaceOp:{op:'replace',target:1}},
    event(3,'plugin:example/check',{memo:'visible local record'}),
    event(4,'future/custom'),
  ])
  assert.deepEqual(out.marks.map(m=>m.kind),['context','message','context','other','other'])
  assert.equal(out.session.title,'task')
  assert.match(out.marks[3].output!,/visible local record/)
  assert.equal(out.marks[4].title,'future/custom')
})

test('measured request latency and dispatch stages require session-scoped evidence',()=>{
  const rows=marks([
    event(1,'assistant/message',{turn:1,step:1,stream:[{time:90}]}),
    call(2,'x'),result(3,'x',2),
  ])
  const pulse = (type:string,data:Partial<Pulse>)=>({id:info.id,time:220,type,...data})
  const history=spansOf(rows)
  assert.equal(history[0].at,90)
  assert.equal(history[0].timedRequest,undefined)
  const live=spansOf(rows,[
    pulse('stream/end',{seq:1,turn:1,step:1,start:10,end:98}),
    pulse('stream/end',{seq:1,turn:1,step:2,start:20,end:99}),
    pulse('tools/execute',{callId:'x'}),
    pulse('tool/call',{callId:'x',seq:2,turn:1,step:1}),
    pulse('tools/execute',{callId:'x'}),
    pulse('execution/result',{callId:'x'}),
    pulse('tools/execute',{callId:'x'}),
  ])
  assert.equal(live[0].end!-live[0].at,88)
  assert(live[0].timedRequest)
  assert.deepEqual(live[1].live?.map(p=>p.type),['tools/execute','execution/result'])
  assert.equal(rows[0].at,100,'replay must still use the unmodified event')
})

test('stock service associations stay separate from runtime bindings, including custom replacements',()=>{
  const stock=relations(byPlugin.get('agent-loop'),plugins)
  assert(!stock.live)
  assert.equal(stock.inputs.find(i=>i.name==='ctx.llm')?.target?.id,'llm')
  const host=runtimePlugin({id:'loop',module:'@deepseek-ai/dsh-agent-loop',enabled:true,phase:'active',
    requires:[{service:'llm',owner:'other'}]})
  const other=runtimePlugin({id:'other',module:'custom',enabled:true,phase:'active',provides:['llm']})
  const live=relations(host,[host,other])
  assert(live.live)
  assert.deepEqual(live.inputs,[{name:'ctx.llm',target:other}])
  assert.deepEqual(relations(other,[host,other]).outputs,[host])
})

test('the DSH history projection excludes the current answer and future events',async()=>{
  const source=demoSource()
  const id=(await source.list()).sessions[0].id
  const log=(await source.log(id))!
  const seq=log.findLast(e=>e.type==='assistant/message')!.seq
  const ctx=historyAt(log,seq)
  assert(ctx.messages.some(m=>m.message.role==='tool'))
  assert(ctx.messages.every(m=>m.seq<seq))
  assert(ctx.headerSeq!==undefined && ctx.headerSeq<seq)
  await source.close()
})
