import {apply as installHooks} from './route.mjs'
import {isDeepStrictEqual} from 'node:util'

export const name = 'local-opencode-go'
export const inject = ['llm']
const native = 'opencode-go', chat = native+'-chat', responses = native+'-responses'
const routes = [native, chat, responses]
const key = 'OPENCODE_GO_API_KEY'
const base = 'https://opencode.ai/inference/go/'
const openai = base+'openai/v1'
class Notice extends Error {}
function expect(ok, message) { if (!ok) throw new Notice(message) }

async function get(path, signal, token) {
  const response = await fetch(base+'v1/'+path, {
    signal, redirect:'error', headers:token ? {Authorization:'Bearer '+token} : {}
  })
  expect(response.ok, 'OpenCode returned HTTP '+response.status+'. '+(
    response.status === 401 || response.status === 403 ? 'Check the saved Go credential.' : 'Try again later.'))
  return response.json()
}

async function usage(ctx, signal) {
  const secret = await ctx.credentials.resolve(key)
  expect(secret?.value, 'Save a Go credential in DSH before checking usage.')
  const data = (await get('usage', signal, secret.value)).usage
  // Send only quota percentages and reset times to the owner’s plugin page.
  return ['rolling','weekly','monthly'].map(period => {
    const {percent, resetsAt} = data?.[period] ?? {}
    expect(Number.isFinite(percent) && percent >= 0, 'OpenCode returned incomplete usage data.')
    return {percent, reset: typeof resetsAt === 'string' ? Date.parse(resetsAt) || null : null}
  })
}

function extra(m, provider) {
  const input = m.modalities?.input
  const {context,output} = m.limit ?? {}
  if (m.api?.[m.recommended_api]?.base_url !== openai ||
      !Array.isArray(input) || !input.includes('text') || m.capabilities?.tools?.supported !== true ||
      !Number.isSafeInteger(context) || !Number.isSafeInteger(output) || context <= 0 || output <= 0) return
  const row = {id:m.id, name:m.name, input:input.some(i=>i.startsWith('image/')) ? ['text','image'] : ['text'], contextWindow:context}
  if (output !== provider.defaultMaxTokens) row.maxTokens = output
  const reasoning = m.capabilities?.reasoning
  const levels = {}
  for (const level of reasoning?.effort ?? []) {
    if (['minimal','low','medium','high','xhigh','max'].includes(level)) levels[level] = level
  }
  if (reasoning?.toggle) levels.off = null
  if (Object.keys(levels).length) row.reasoningEfforts = levels
  if (m.id.startsWith('deepseek-') && m.recommended_api === 'chat-completions')
    row.compat = {thinkingFormat:'deepseek'}
  return row
}

// DSH can replace the whole providers map when a profile supplies its own.
// Fill absent groups during an owner-requested refresh. Keep existing settings
// intact so that the safety checks below can reject incompatible overrides.
function withGoRoutes(providers) {
  const result = {...providers}
  const group = {apiKeyEnv:key, models:[]}
  if (!Object.hasOwn(result,native))
    result[native] = {...group, displayName:'OpenCode Go'}
  if (!Object.hasOwn(result,chat))
    result[chat] = {...group, displayName:'OpenCode Go · Additional chat',
      api:'openai-completions', baseURL:openai, defaultMaxTokens:1048576,
      compat:{supportsStore:false, supportsStrictMode:true, maxTokensField:'max_tokens',
        requiresReasoningContentOnAssistantMessages:true}}
  if (!Object.hasOwn(result,responses))
    result[responses] = {...group, displayName:'OpenCode Go · Additional responses',
      api:'openai-responses', baseURL:openai, defaultMaxTokens:4194304}
  return result
}

// Pure planning step. Never copy a URL, header, credential or plugin setting from a listing.
export function plan(providers, data, installed, selected) {
  const damaged = 'Catalog incomplete or unexpected. Kept your current models.'
  const unsafe = 'Your Go routes have changed. Check the provider settings before refreshing.'
  expect(providers == null || (typeof providers === 'object' && !Array.isArray(providers)), unsafe)
  providers = withGoRoutes(providers)
  expect(routes.every(k=>providers?.[k]?.apiKeyEnv === key && Array.isArray(providers[k].models))
    && !providers[native].baseURL && providers[chat].baseURL === openai && providers[responses].baseURL === openai
    && providers[chat].api === 'openai-completions' && providers[responses].api === 'openai-responses', unsafe)
  expect(Array.isArray(data) && data.length <= 2000 && installed.length, damaged)
  const builtIn = new Map(installed.map(m=>[m.id,m]))
  const rows = Object.fromEntries(routes.map(k=>[k,[]]))
  const old = new Map(routes.flatMap(k=>providers[k].models.map(m=>[m.id,{route:k, model:m}])))
  const seen = new Set(), skipped = []
  for (const m of data) {
    if (m.type !== 'chat' || m.go?.training !== false || !(m.go.monthly_usage?.go > 0)) continue
    expect(/^[a-z0-9][a-z0-9._-]{0,127}$/i.test(m.id) && typeof m.id === 'string' &&
      typeof m.name === 'string' && m.name.trim() && m.name.length <= 150 &&
      !/[\x00-\x1f]/.test(m.name) && !seen.has(m.id), damaged)
    seen.add(m.id)
    const previous = old.get(m.id)
    // Retain saved session routes even when a DSH update adds a formerly missing model.
    if (builtIn.has(m.id) && (!previous || previous.route === native)) {
      const row = {...previous?.model, id:m.id}
      if (!previous && m.id === "deepseek-v4.1-flash-fast")
        row.reasoningEfforts = {low:"low", high:"high", max:"max", off:null}
      const custom = previous?.model.name
      if (!custom || ['deepseek-v4.1-flash','hy4-flash'].includes(m.id)) {
        if (m.name !== builtIn.get(m.id).name) row.name = m.name
        else delete row.name
      }
      rows[native].push(row)
      continue
    }
    const dest = m.recommended_api === 'chat-completions' ? chat : m.recommended_api === 'responses' ? responses : null
    const result = dest && extra(m, providers[dest])
    expect(!previous || (result && previous.route === dest), 'A saved model changed protocols. Kept your current settings.')
    if (!result) { skipped.push(m.id); continue }
    const row = {...previous?.model, ...result}
    if (!result.maxTokens) delete row.maxTokens
    if (!result.reasoningEfforts) delete row.reasoningEfforts
    rows[dest].push(row)
  }
  const ids = new Set(Object.values(rows).flat().map(m=>m.id))
  const removed = [...old.keys()].filter(id=>!ids.has(id))
  expect(rows[native].length && removed.length <= Math.floor(old.size / 4), damaged)
  if (routes.includes(selected?.provider))
    expect(rows[selected.provider].some(m=>m.id===selected.model), 'The default model is unavailable. Choose another default before refreshing.')
  const next = {...providers}
  let changed = false
  for (const route of routes) {
    const models = rows[route]
    expect(models.length, damaged)
    if (!isDeepStrictEqual(models, providers[route].models)) {
      changed = true
      next[route] = {...providers[route],models}
    }
  }
  const added = [...ids].filter(id=>!old.has(id))
  return {next, report:{count:ids.size,changed,added,removed,skipped}}
}

async function refresh(ctx, signal) {
  const {data} = await get('models',signal)
  const catalog = await ctx.llm.discoverModels('llm-pi-ai',{provider:native},signal)
  const entry = id=>ctx.configEditor.entries().find(e=>e.options.id===id)
  const route = entry('llm-pi-ai')
  const current = structuredClone(route?.options.config?.providers)
  const def = ()=>entry('agent-default-model')?.options.config
  const {next,report} = plan(current,data,catalog,def())
  signal.throwIfAborted()
  if (report.changed) {
    await ctx.configEditor.edit(route, config=>{
      signal.throwIfAborted()
      expect(isDeepStrictEqual(current,config.providers), 'Providers changed. Please refresh again.')
      plan(current,data,catalog,def())
      return {...config,providers:next}
    })
  }
  return report
}

export function apply(ctx) {
  installHooks(ctx)
  ctx.inject(['connection','configEditor','credentials'], scope=>{
    const life = new AbortController()
    scope.effect(()=>()=>life.abort())
    let busy = false
    scope.connection.rpc.handle('/local-opencode-go', async (method, payload, cancel, peer)=>{
      const signal = AbortSignal.any([cancel,life.signal,AbortSignal.timeout(20000)])
      try {
        expect(peer?.principal?.kind==='owner' && (method==='usage'||method==='refresh'), 'Owner access required.')
        expect(!busy,'A Go request is in progress.')
        busy = true
        try {
          const value = await (method==='refresh' ? refresh(scope,signal) : usage(scope,signal))
          return {ok:true,value}
        } finally { busy = false }
      } catch (error) {
        const message = error instanceof Notice ? error.message :
          signal.aborted ? 'Request canceled or timed out.' : 'Go request failed. Check the connection and DSH configuration.'
        return {ok:false,error:{code:'go/request',message,details:{}}}
      }
    })
  })
}
