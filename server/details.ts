import { deriveEventMessage, type SessionEvent } from '@deepseek-ai/dsh-session'
import { foldSurface } from '@deepseek-ai/dsh-session-store'
import { currentSessionMessageProjections } from '@deepseek-ai/dsh-session-format-catalog/message-projections'
import type { Envelope } from './project.ts'
import { record } from './privacy.ts'

/** Read the official DSH model-visible history immediately preceding this log position.
 * Adapters can still alter requests between this surface and the provider. */
export function historyAt(log: readonly Envelope[], before: number) {
  const prefix = log.slice(0, before) as SessionEvent[]
  const fold = foldSurface(prefix, currentSessionMessageProjections)
  const header = prefix.findLast(event => event.type === 'request/header')
  const messages = fold.nodes.flatMap(seq => {
    const message = deriveEventMessage(prefix[seq], fold.projectedMessages)
    return message ? [{ seq, message }] : []
  })
  return { before, header: record(header?.data).header, headerSeq: header?.seq, messages, replacements: fold.replacements }
}
