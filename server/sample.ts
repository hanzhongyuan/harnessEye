import { version } from '../shared/catalog.ts'
import type { SessionInfo, Trace } from '../shared/schema.ts'
import type { Source } from './source.ts'
import { project, type Envelope } from './project.ts'

// Fictional event fixtures, kept separate from the user's actual DSH profile.
const at = (h: number, m: number) => new Date(2026, 4, 28, h, m, 0).getTime()
function fixture(id: string, title: string, projectName: string, created: number, parent?: string) {
  const log: Envelope[] = []
  let step = 0, turn = 0
  function add(offset: number, type: string, data: object, linked?: number) {
    const seq = log.length
    log.push({ type, seq, time: created + offset, data, surfaceOp: type.endsWith('/message') || type === 'tool/result' ? 'append' : undefined, sourceEventSeqs: linked === undefined ? undefined : [linked] })
    return seq
  }
  function start(offset: number, question: string) {
    turn++
    step = 0
    if (turn === 1) add(offset, 'session/title', { title, source:'manual', messageSeqs:[] })
    add(offset, 'turn/start', { turn })
    add(offset + 10, 'user/message', { role:'user', source:{ kind:'user' }, content:[{ type:'text', text: question }] })
    add(offset + 20, 'request/header', { header: { config:{ provider:'deepseek', model:'deepseek-v4-pro' }, tools:['read','write','subagent','grep'].map(name => ({name})) } })
    next(offset + 100)
  }
  function next(offset: number) {
    if (step) add(offset - 1, 'step/end', { turn, step })
    add(offset, 'step/start', { turn, step: ++step })
  }
  function reply(offset: number, text: string, inputTokens: number, outputTokens: number, names: string[] = []) {
    const content: object[] = [{ type:'text', text }]
    for (const name of names) content.push({ type:'tool-call', name })
    add(offset, 'assistant/message', {
      turn, step, message:{ role:'assistant', content, source:{ kind:'model', provider:'deepseek', model:'deepseek-v4-pro' } },
      stream:[{ type:'text-chunks', time0: offset + created - (names.length ? 790 : 1540) }, { type:'chunk', time:offset + created, chunk:{ type:'finish', reason:{ kind:names.length ? 'tool-calls' : 'stop' } } }],
      usage:{ inputTokens, outputTokens, cacheReadTokens: Math.floor(inputTokens * .6) },
    })
  }
  function call(offset: number, name: string, args: object, callId: string) {
    return add(offset, 'tool/call', { turn, step, name, arguments:JSON.stringify(args), callId })
  }
  function result(offset: number, callId: string, text: string, seq: number, isError = false) {
    add(offset, 'tool/result', { turn, step, message:{ role:'tool', content:[{ type:'text', text }], toolCallId:callId, isError } }, seq)
  }
  function end(offset: number, kind = 'completed') {
    add(offset - 1, 'step/end', { turn, step })
    add(offset, 'turn/end', { turn, reason:{kind} })
  }
  function trace() {
    const session: SessionInfo = {
      id, title, project: projectName,
      created, updated: log.at(-1)!.time, revision: id + '-' + log.length, format:4, parent,
      origin: parent ? 'subagent' : undefined, preset: 'DeepSeek',
    }
    return project(session, log)
  }
  return { add, start, next, reply, call, result, end, trace, log }
}

export function demoSource(): Source {
  const sales = fixture('sales', '渠道销售月报', '数据分析', at(14,36))
  sales.start(0,'对比 4 月和 5 月的销售额，找出增幅最大的渠道，写成一份简报。')
  sales.reply(1580, '我会并行读取两个月的销售数据，再让助手复核增幅。', 1540, 72, ['read','read'])
  const april = sales.call(1620, 'read', { file_path:'销售数据/4月.csv' }, 'call-april')
  const may = sales.call(1625, 'read', { file_path:'销售数据/5月.csv' }, 'call-may')
  sales.result(1951, 'call-may', '渠道,销售额（元）\n线上商城,186000\n线下门店,156000\n经销商,96000', may)
  sales.result(2080, 'call-april', '渠道,销售额（元）\n线上商城,150000\n线下门店,144000\n经销商,100000', april)
  sales.next(2140)
  sales.reply(3390,'线上商城增长 24%，门店增长约 8.3%，经销商下降 4%。', 2034, 121, ['subagent'])
  const delegation = sales.call(3420, 'subagent', { name:'核算助手', prompt:'独立复核三个渠道的环比增幅。' }, 'call-check')
  sales.add(3470,'subagent/catalog',{ childId:'review', label:'核算助手', mode:'continuable' })
  sales.result(6710,'call-check','复核通过，线上商城的增幅最高，为 24%。',delegation)
  sales.next(6820)
  sales.reply(7970,'复核结果一致，准备保存简报。',2430,167,['write'])
  const save = sales.call(8010,'write',{ file_path:'报告/5月渠道简报.md', content:'线上商城环比增长 24%，贡献了 36,000 元新增销售额。' },'call-save')
  sales.add(8130, 'approval/asked', {id:'permit', callId:'call-save', toolName:'write', reason:'请求写入报告目录。'})
  sales.add(11200, 'approval/decided', {id:'permit', outcome:'allowed-once'})
  sales.result(11470, 'call-save','已保存 报告/5月渠道简报.md',save)
  sales.next(11560)
  sales.reply(14140, '5 月线上商城销售额从 15 万元升至 18.6 万元，环比增长 24%，居三个渠道之首。简报已保存至「报告/5月渠道简报.md」。', 2796, 108)
  sales.end(14200)

  const review = fixture('review','复核渠道增幅','数据分析', at(14,36) + 3450,'sales')
  review.add(0,'subagent/descriptor',{mode:'continuable',label:'核算助手'})
  review.start(50,'独立复核三个渠道的环比增幅。')
  review.reply(2960,'按（当月－上月）÷上月计算，三项依次为 24%、8.33%、−4%。线上商城最高。',1032,92)
  review.end(3010)

  const docs = fixture('notes','整理会议纪要','团队协作',at(13,19))
  docs.start(0,'请提取会议纪要中的待办事项。')
  docs.reply(1250,'我先读取会议记录。',976,32,['read'])
  const file = docs.call(1290,'read',{ file_path:'会议纪要.md' },'call-notes')
  docs.result(1450,'call-notes','没有找到该文件。', file, true)
  docs.next(1500)
  docs.reply(3380,'当前目录中没有找到「会议纪要.md」，请确认文件名。',1340,30)
  docs.end(3420)
  docs.start(18000,'文件在「周会」目录下。')
  docs.reply(19450,'正在读取周会目录。',1600,44,['read'])
  const file2 = docs.call(19500,'read',{ file_path:'周会/会议纪要.md' },'call-week')
  docs.result(19720,'call-week','本周待办：补充设计稿、确认验收日期。',file2)
  docs.next(19780)
  docs.reply(21930,'本周有两项待办：补充设计稿和确认验收日期。',1893,48)
  docs.end(21970)

  const release = fixture('release','检查发布清单','版本管理',at(11,8))
  release.start(0,'帮我检查发布清单是否完整。')
  release.add(1120,'assistant/attempt',{turn:1, step:1, stream:[{type:'chunk',time:at(11,8)+1120,chunk:{type:'finish',reason:{kind:'error',failure:{message:'模型服务暂时繁忙'}}}}]})
  release.add(1140,'llm/retry',{retryId:'retry-1',retry:1,turn:1,step:1,delayMs:1000})
  release.add(2140,'llm/retry-started',{retryId:'retry-1',retry:1,turn:1,step:1})
  release.reply(3500,'我先核对清单里的验证步骤。',1410,72,['read'])
  const checklist = release.call(3530,'read',{file_path:'发布清单.md'},'call-list')
  release.result(3800,'call-list','清单：构建、安装检查、文档复核。',checklist)
  release.next(3870)
  release.reply(6120,'清单已包含构建、安装检查和文档复核。建议再加入回滚验证。',1610,68)
  release.end(6200)

  const fixtures = [sales, review, docs, release]
  const traces: Trace[] = fixtures.map(f => f.trace())
  return {
    async list() { return { mode:'demo', sessions:traces.map(t => t.session), hosts:[], version } },
    async trace(id) { return traces.find(t => t.session.id === id) },
    async log(id) { return fixtures[traces.findIndex(t => t.session.id === id)]?.log },
    async close() {},
  }
}
