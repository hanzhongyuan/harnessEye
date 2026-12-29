import { homedir } from 'node:os'
import { resolve, join } from 'node:path'
import { parseArgs } from 'node:util'
import { serve } from './http.ts'
import { localSource } from './source.ts'
import { demoSource } from './sample.ts'

const { values } = parseArgs({ options: {
  demo: { type: 'boolean' }, raw: { type: 'boolean' }, sessions: { type: 'string' }, port: { type: 'string' }, 'no-open': { type: 'boolean' },
  'no-live': { type: 'boolean' },
} })
const port = Number(values.port ?? 0)
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('端口必须在 0 到 65535 之间')
const dir = resolve(values.sessions || join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'sessions'))
const live = values['no-live'] || (values.sessions && !process.env.HARNESSEYE_LIVE_DIR) ? undefined :
  resolve(process.env.HARNESSEYE_LIVE_DIR || join(homedir(), '.harnessEye', 'live'))
try {
  const source = values.demo ? demoSource() : localSource(dir, live, !!values.raw)
  const app = await serve(source, port)
  if (process.send) process.send({ url: app.url })
  else console.log(app.url)
  let closing = false
  async function stop() {
    if (closing) return
    closing = true
    await app.close()
    if (process.connected) process.disconnect()
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  process.on('disconnect', stop)
  process.on('message', message => { if (message === 'close') void stop() })
} catch (e) {
  console.error((e as NodeJS.ErrnoException).code === 'EADDRINUSE' ? '端口被占用，请更换 --port。' : '启动失败，请检查 Node 版本、依赖和会话目录。')
  process.exitCode = 1
}
