import type { Overview, Status, Trace } from '../shared/schema.ts'

const hash = new URLSearchParams(location.hash.slice(1))
if (hash.has('access')) {
  sessionStorage.setItem('eye-access',hash.get('access')!)
  history.replaceState(null, '', location.pathname)
}
const access = sessionStorage.getItem('eye-access')
async function load<T>(path: string, id?: string, seq?: number): Promise<T> {
  if (!access) throw Error('请使用启动窗口中的完整链接打开观察窗。')
  const url = new URL('/api/' + path, location.origin)
  if (id) url.searchParams.set('id',id)
  if (seq !== undefined) url.searchParams.set('seq',String(seq))
  const r = await fetch(url, {
    headers: { Authorization:'Bearer ' + access },
    signal: AbortSignal.timeout(45000),
  })
  if (r.status === 401) throw Error('链接已失效，请重新打开启动窗口中的链接。')
  if (r.status === 422) throw Error(await r.text())
  if (!r.ok) throw Error('暂时无法读取记录，请刷新或检查会话是否仍然存在。')
  return r.json()
}
export interface Summary {
  rev:string
  title:string
  label?:string
  mode?:string
  last?:Status
}
export const api = {
  overview: () => load<Overview>('overview'),
  trace: (id:string) => load<Trace>('trace',id),
  summary: (id:string) => load<Summary>('summary',id),
  record: (id:string,seq:number) => load<unknown>('record',id,seq),
  context: (id:string,seq:number) => load<{before:number,header?:unknown,headerSeq?:number,messages:{seq:number,message:{ role:string,content:unknown[] }}[],replacements:unknown[]}>('context',id,seq),
}
