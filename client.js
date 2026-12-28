// DSH supplies React, controls, and the authenticated connection.
window.__ModuleLoader__.load({id:'@local/dsh-opencode-go',factory:require=>{
  const {createElement:h,useEffect,useRef,useState} = require('react')
  const {Button,IconRefreshOutlineRegular} = require('@deepseek-ai/dsh-client-ui-primitives/client')
  const muted = {opacity:.72,fontSize:12}
  const flex = {display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}
  const track = 'color-mix(in srgb, currentColor 10%, transparent)'
  function meter({percent,reset}, i) {
    const label = ['5-hour window','Weekly','Monthly'][i]
    return h('div',{key:label},
      h('div',{style:{...flex,justifyContent:'space-between',marginBottom:5}},
        h('span',null,label),
        h('strong',{style:{fontVariantNumeric:'tabular-nums',fontWeight:550}},percent+'% used')),
      h('div',{role:'meter','aria-label':label,'aria-valuenow':Math.min(percent,100),
          style:{height:5,borderRadius:4,background:track,overflow:'hidden',marginBottom:3}},
        h('div',{style:{height:'100%',width:Math.min(percent,100)+'%',borderRadius:4,
          background:percent>=90?'#dd8934':'#219e88'}})),
      h('span',{style:muted},reset ? 'Resets '+new Date(reset).toLocaleString(undefined,
        {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}) : 'Reset time unavailable'))
  }
  function summary({count,changed,added,removed,skipped}) {
    return [count+' Go models '+(changed?'saved.':'up to date.'),
      added.length?'Added '+added.join(', ')+'.':'',
      removed.length?'Removed '+removed.join(', ')+'.':'',
      skipped.length?'Unsupported in DSH for now • '+skipped.join(', '):''].filter(Boolean).join(' ')
  }
  return {inject:['slots','connection'],apply(ctx) {
    const connection = ctx.get('connection')
    function Panel() {
      const [busy,setBusy] = useState(''), [message,setMessage] = useState('')
      const [usage,setUsage] = useState(null), [error,setError] = useState('')
      const pending = useRef(null)
      useEffect(()=>()=>pending.current?.abort(),[])
      async function run(method) {
        if (pending.current) return
        const request = pending.current = new AbortController()
        const {signal} = request
        setError(''); setBusy(method)
        if (method==='refresh') setMessage('')
        try {
          const result = await connection.rpc.call('/local-opencode-go',method,{},signal)
          if (signal.aborted) return
          if (!result.ok) setError(result.error.message)
          else if (method==='usage') setUsage({rows:result.value, time:new Date().toLocaleTimeString()})
          else setMessage(summary(result.value))
        } catch {
          if (!signal.aborted) setError('Cannot reach the Go plugin. Check that it is enabled and try again.')
        } finally {
          pending.current = null
          if (!signal.aborted) setBusy('')
        }
      }
      const action = (method,label,working,icon)=>h(Button,{size:'sm',variant:'outline',icon,
        disabled:!!busy, onClick:()=>run(method)},busy===method?working:label)
      return h('div',{style:{display:'grid',gap:10,fontSize:13,lineHeight:1.45,overflowWrap:'anywhere'}},
        h('div',{style:flex},
          action('refresh','Refresh models','Checking models…',h(IconRefreshOutlineRegular,{size:14})),
          action('usage',usage?'Refresh usage':'Show usage','Checking usage…')),
        error && h('div',{role:'alert'},error),
        message && h('div',{role:'status'},message),
        usage && h('div',{style:{display:'grid',gap:12,padding:'12px 14px',border:'1px solid '+track,borderRadius:12}},
          h('div',{style:{...flex,justifyContent:'space-between'}},
            h('strong',null,'Go subscription'),
            h('span',{style:muted},'Checked at '+usage.time)),
          ...usage.rows.map(meter)),
        h('div',{style:muted},'Refresh updates this profile’s subscription models. Turning off the plugin keeps your saved models and key.'))
    }
    ctx.slots.inject('plugins.bundle.config',()=>ctx.slots.register({
      name:'plugins.bundle.config',key:'@local/dsh-opencode-go'
    },Panel))
  }}
}})
