// Offline model for the opt-in DSH integration test. DSH owns actual file IO and the agent loop.
import { LlmAdapter } from '@deepseek-ai/dsh-llm'
import { setTimeout as delay } from 'node:timers/promises'
export const name = 'harnesseye-test-model'
export const inject = ['llm']

class Scripted extends LlmAdapter {
  attempts = 0
  async listModels(provider) { return [{ provider, id:'scripted', name:'harnessEye Offline' }] }
  async *stream() {
    if (this.attempts++ === 0) {
      await delay(700)
      for (const index of [0, 1]) {
        const id = 'read-' + index
        const args = JSON.stringify({ file_path: index ? 'second.txt' : 'first.txt' })
        yield { type:'block-start', index, blockType:'tool-call' }
        yield { type:'tool-call-delta', index, id, name:'read', argumentsDelta:args }
        yield { type:'block-end', index, block:{ type:'tool-call', id, name:'read', arguments:args } }
      }
      yield { type:'usage', usage:{inputTokens:100,outputTokens:30} }
      yield { type:'finish', reason:{kind:'tool-calls'} }
    } else {
      await delay(process.env.EYE_WEB_TEST ? 3800 : 1800)
      const text = 'Finished reading both files.'
      yield { type:'block-start', index:0, blockType:'text' }
      yield { type:'text-delta', index:0, text }
      yield { type:'block-end', index:0, block:{ type:'text',text } }
      yield { type:'usage', usage:{inputTokens:500,outputTokens:20} }
      yield { type:'finish', reason:{kind:'stop'} }
    }
  }
}
export function apply(ctx) {
  ctx.llm.registerAdapter(['harnesseye-fixture'], new Scripted())
}
