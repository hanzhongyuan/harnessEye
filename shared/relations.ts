import { byPlugin, plugins, services, type Plugin } from './catalog.ts'

export interface Connection {
  name: string
  target?: Plugin
}

const defaultOwners = new Map([
  ['ctx.sessions','session'], ['ctx.pluginManager','plugin-manager'],
  ['ctx.auxiliaryModel','auxiliary-model'], ['ctx.sessionData','session-data-persisted'],
])

/** Show either observed bindings or the reference graph. A live row with no
 * committed dependency information does not turn static entries into readings. */
export function relations(plugin: Plugin | undefined, current: Plugin[]) {
  const row = plugin?.runtime
  if (row && (row.requires || row.provides)) {
    const inputs = (row.requires ?? []).map(dep => {
      const match = current.filter(p => !p.runtime?.preset && p.runtime?.id === dep.owner)
      return { name:'ctx.'+dep.service, target:match.length===1 ? match[0] : undefined }
    })
    const outputs = current.filter(p => p.id !== plugin?.id && p.runtime?.requires?.some(d => d.owner === row.id))
    return { live:true, inputs, provided:(row.provides ?? []).map(s=>'ctx.'+s), outputs }
  }
  const key = plugin?.reference ?? plugin?.id ?? ''
  const ref = byPlugin.get(key)
  const names = new Set(ref?.inject?.map(s=>'ctx.'+s) ?? [])
  for (const s of services.filter(s=>s.uses.includes(key))) names.add(s.name)
  const inputs: Connection[] = [...names].map(name=>{
    const s = services.find(s=>s.name===name)
    const id = defaultOwners.get(name) ?? s?.declared[0] ?? s?.providers[0]
    return { name, target:id && id !== key ? byPlugin.get(id) : undefined }
  })
  const related = services.filter(s=>s.declared.includes(key) || s.providers.includes(key))
  const provided = related.map(s=>s.name)
  if (key==='session') provided.unshift('ctx.sessions')
  const outputs = plugins.filter(p=>p.id!==key && (
    related.some(s=>s.uses.includes(p.id)) || p.inject?.some(x=>provided.includes('ctx.'+x))
  ))
  return { live:false, inputs, provided, outputs }
}
