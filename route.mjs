// Local DSH plugin. Uses the public inference hooks only, without handling credentials.
import { randomUUID } from 'node:crypto'

export const name = 'local-opencode-go'
export const inject = ['llm']
const routes = new Set(['opencode-go', 'opencode-go-chat', 'opencode-go-responses'])

export function apply(ctx) {
  ctx.on('llm-pi-ai/request-headers', (call, headers, next) => {
    if (!routes.has(call.provider)) return next()
    // A single URL override can silently redirect every protocol to Console billing.
    const url = new URL(call.baseURL)
    if (url.origin !== 'https://opencode.ai' || !/^\/(?:inference|zen)\/go(?:\/|$)/.test(url.pathname))
      throw new Error('OpenCode Go requires a Go endpoint. Check the provider base URL.')
    // All DSH conversation calls carry a session. Keep standalone probes independent.
    const id = call.sessionId?.trim() || headers.get('x-opencode-session')?.trim()
    headers.set('x-opencode-session', id || 'dsh-' + randomUUID())
    return next()
  })
}
