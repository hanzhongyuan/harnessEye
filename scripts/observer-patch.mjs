// Generate a DSH CLI overlay in the checkout, without editing a user profile.
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const dir = new URL('../.work/', import.meta.url)
const target = new URL('harnessEye.yml',dir)
const name = fileURLToPath(new URL('../observer/index.mjs',import.meta.url))
await mkdir(dir,{recursive:true})
await writeFile(target,JSON.stringify([{insert:[{id:'harnesseye-observer',name}]}],null,2)+'\n')
console.log('已生成本机观察插件配置。使用 DSH CLI 启动时附加以下参数。')
console.log('--patch "'+fileURLToPath(target)+'"')
