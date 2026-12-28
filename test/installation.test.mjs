import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {apply, plan} from '../index.mjs'

const read = file => readFileSync(new URL('../'+file,import.meta.url),'utf8')
const base = 'https://opencode.ai/inference/go/openai/v1'
const installed = [{id:'native', name:'Native'}]
const model = (id,protocol) => ({
  id, name:id, type:'chat', go:{training:false, monthly_usage:{go:1}},
  recommended_api:protocol, api:{[protocol]:{base_url:base}},
  modalities:{input:['text']}, capabilities:{tools:{supported:true}},
  limit:{context:8192,output:2048}
})
const catalog = [model('native'),model('chat','chat-completions'),model('responses','responses')]

test('the host, client and settings panel use the public package name', () => {
  const {name} = JSON.parse(read('package.json'))
  const patch = read('cordis.patch.yml')
  assert.equal(name,'dsh-opencode-go')
  assert.ok(patch.includes("name: '"+name+"'"))
  for (const id of ['opencode-go','opencode-go-chat','opencode-go-responses'])
    assert.ok(patch.includes('      '+id+':'))
  let registration, panel
  const load = entry => {registration=entry}
  runInNewContext(read('client.js'),{window:{__ModuleLoader__:{load}}})
  assert.equal(registration.id,name)
  registration.factory(()=>({})).apply({get:()=>({}),slots:{
    inject:(slot,fn)=>fn(),register:meta=>{panel=meta}
  }})
  assert.equal(panel.key,name)
})

test('refresh creates missing groups, keeps other providers and is repeatable', () => {
  const prior = {other:{models:[{id:'custom'}]}}
  const {next,report} = plan(prior,catalog,installed)
  assert.equal(report.count,3)
  assert.equal(next.other,prior.other)
  assert.deepEqual(Object.keys(prior),['other'])
  assert.equal(next['opencode-go-chat'].baseURL,base)
  assert.equal(next['opencode-go-responses'].api,'openai-responses')
  assert.equal(plan(next,catalog,installed).report.changed,false)
  assert.deepEqual(plan({'opencode-go':next['opencode-go']},catalog,installed).next,
    plan(undefined,catalog,installed).next)
})

test('refresh rejects incompatible settings and incomplete catalogs', () => {
  const {next} = plan({},catalog,installed)
  next['opencode-go-chat'].baseURL='https://example.invalid'
  assert.throws(()=>plan(next,catalog,installed),/routes have changed/)
  assert.throws(()=>plan({},catalog.slice(0,2),installed),/Catalog incomplete/)
})

test('usage restricts access and returns only quota information', async t => {
  let rpc, reads=0
  const value='test-only'
  const scope={effect(){},connection:{rpc:{handle:(_,fn)=>{rpc=fn}}},
    credentials:{resolve:async()=>{reads++;return {value}}}}
  apply({on(){},inject:(_,fn)=>fn(scope)})
  const request=kind=>rpc('usage',{},new AbortController().signal,{principal:{kind}})
  assert.equal((await request('guest')).ok,false)
  assert.equal(reads,0)
  const quota={percent:10,extra:value}
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'https://opencode.ai/inference/go/v1/usage')
    assert.equal(options.redirect,'error')
    assert.equal(options.headers.Authorization,'Bearer '+value)
    return {ok:true,json:async()=>({usage:{rolling:quota,weekly:quota,monthly:quota}})}
  })
  assert.deepEqual(await request('owner'),{ok:true,value:Array(3).fill({percent:10,reset:null})})
})
