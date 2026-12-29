import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { historyAt } from './details.ts'
import type { Source } from './source.ts'

const mime = new Map([['js','text/javascript'], ['css','text/css'], ['html','text/html'], ['svg','image/svg+xml']])

export async function serve(source: Source, port = 0) {
  const access = randomBytes(32).toString('hex')
  let authority = ''
  const server = createServer(async (req, res) => {
    const finish = (code: number, body?: string | Buffer, type = 'text/plain') => {
      res.writeHead(code, { 'Content-Type': type + '; charset=utf-8' })
      res.end(body)
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'; style-src 'self' 'unsafe-inline'")
    if (req.headers.host !== authority || (req.headers.origin && req.headers.origin !== 'http://' + authority)) return finish(403)
    if (req.method !== 'GET') return finish(405)
    try {
      const url = new URL(req.url ?? '/', 'http://' + authority)
      if (url.pathname.startsWith('/api/')) {
        if (req.headers.authorization !== 'Bearer ' + access) return finish(401)
        if (url.pathname === '/api/overview') return finish(200, JSON.stringify(await source.list()), 'application/json')
        if (url.pathname === '/api/record' || url.pathname === '/api/context') {
          const id = url.searchParams.get('id')
          const seq = url.searchParams.get('seq')
          if (!id || !seq || !/^\d+$/.test(seq)) return finish(400)
          const log = await source.log(id)
          const event = log?.[Number(seq)]
          if (!log || !event || event.seq !== Number(seq)) return finish(404)
          if (url.pathname === '/api/record') return finish(200, JSON.stringify(event), 'application/json')
          try { return finish(200, JSON.stringify(historyAt(log, event.seq)), 'application/json') }
          catch { return finish(422, '此版本的 DSH 无法还原该位置的上下文，请查看原始事件。') }
        }
        if (url.pathname === '/api/summary') {
          const id = url.searchParams.get('id')
          if (!id) return finish(400)
          const t = await source.trace(id)
          if (!t) return finish(404)
          return finish(200, JSON.stringify({ title:t.session.title, mode:t.mode, label:t.label,
            rev:t.session.revision, last:t.marks.findLast(m => m.type === 'turn/end')?.status }), 'application/json')
        }
        if (url.pathname === '/api/trace') {
          const id = url.searchParams.get('id')
          if (!id) return finish(400)
          const trace = await source.trace(id)
          if (!trace) return finish(404)
          const tag = '"' + trace.session.revision + '"'
          if (!trace.message && req.headers['if-none-match'] === tag) return finish(304)
          res.setHeader('ETag', tag)
          return finish(200, JSON.stringify(trace), 'application/json')
        }
        return finish(404)
      }
      const path = url.pathname === '/' ? '/index.html' : url.pathname
      if (!/^\/(index\.html|eye\.svg|assets\/[a-zA-Z0-9_-]+\.(css|js|svg))$/.test(path)) return finish(404)
      const content = await readFile(new URL('../dist' + path, import.meta.url)).catch(() => undefined)
      if (!content) return finish(404, '请先运行 npm run build')
      finish(200, content, mime.get(path.split('.').at(-1)!))
    } catch { finish(500, '读取失败') }
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => resolve())
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('未能开启本机端口')
  authority = '127.0.0.1:' + address.port
  return {
    url: 'http://' + authority + '/#access=' + access,
    async close() {
      await new Promise<void>(resolve => server.close(() => resolve()))
      await source.close()
    },
  }
}
