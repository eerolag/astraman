import { studioOrigin, linkVersion, grantMs, routes, maxPayload } from '../src/voice/link-protocol.ts'

// Delivered by the user's own companion, never embedded in the public studio.
// The popup has no third-party content, analytics, URL credentials or storage.
export function permissionPage(desktop: boolean) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Astraman Link</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/link.css"><script defer src="/link.js"></script></head>
<body data-kind="${desktop ? 'desktop' : 'cloud'}">
<main><header><i aria-hidden="true">◉</i> Astraman Link</header>
<h1 id="title">Connect your studio</h1>
<p id="source"></p><strong>${studioOrigin}</strong>
<p id="scope"></p>
<form id="connect" hidden autocomplete="off">
<label id="label" for="pass"></label>
<input id="pass" type="password" maxlength="160" autocomplete="off" spellcheck="false" autocapitalize="off" required>
<p class="fine" id="help"></p>
<button type="submit" id="allow"></button></form>
<p id="status" role="status"></p><button class="stop" id="stop" hidden></button>
<footer><span id="fine"></span> · <a href="https://github.com/eerolag/astraman" rel="noopener noreferrer" target="_blank">AGPL-3.0 source</a></footer>
</main></body></html>`
}
export const permissionCss = `
:root{color-scheme:dark;font:16px/1.53 ui-sans-serif,system-ui,sans-serif;background:#101015;color:#f5f4fb}
*{box-sizing:border-box}
body{margin:0}main{max-width:31rem;margin:auto;padding:clamp(20px,7vw,34px)}
header{display:flex;align-items:center;gap:12px;font-weight:650}i{display:grid;place-items:center;font-style:normal;width:36px;height:36px;font-size:23px;border:2px solid #ffab73;border-radius:50%;color:#ff9456}
h1{font-size:1.55rem;letter-spacing:-.03em;line-height:1.2;margin:26px 0 16px}
strong{font-size:.89rem;overflow-wrap:anywhere;color:#ffad7b}
label{font-weight:550;display:block;margin:23px 0 7px}p{color:#c8c7d2;margin:14px 0 6px}
.fine,footer{font-size:.85rem;color:#b9b8c5;margin-top:8px}footer{margin-top:24px;border-top:1px solid #363640;padding-top:16px}
input,button{width:100%;border:1px solid #55535d;border-radius:9px;padding:12px;background:#1a1a22;color:white;font:inherit}
button{border:none;background:#ffa36d;color:#21130a;font-weight:650;cursor:pointer;margin-top:10px}
button.stop{background:#353440;color:#fff}button:disabled{opacity:.5}a{color:inherit}#status{color:#ffc49c}
:focus-visible{outline:2px solid #ffa36d;outline-offset:3px}
`

export const permissionScript = `
'use strict'
const studio = ${JSON.stringify(studioOrigin)}
const version = ${JSON.stringify(linkVersion)}
const fi = location.hash === '#fi'
const t = (en, finnish) => fi ? finnish : en
const byId = id => document.getElementById(id)
const text = (id, value) => { byId(id).textContent = value }
const local = document.body.dataset.kind === 'desktop'
const form = byId('connect'), input=byId('pass')
const inflight = new Map(), starts=[]
const allowed = ${JSON.stringify(routes)}
let token='', end=0, port, finished=false, timeout, pulse
document.documentElement.lang = fi ? 'fi' : 'en'
text('title', t('Allow this studio tab?', 'Sallitaanko tämä välilehti?'))
text('source', t('Check the site you are connecting to.', 'Tarkista yhdistettävän sivun osoite.'))
text('scope', t('For 30 minutes this tab can use paid OpenAI chat, narration and voice calls on your account. The studio receives no API key.','Tämä välilehti voi 30 minuutin ajan käyttää tilisi maksullista OpenAI-chatia, selostusta ja puheluja. Studio ei saa API-avaintasi.'))
text('label', local ? t('One-time code from the terminal', 'Päätteen kertakoodi') : t('Your private Link password', 'Oman Link-palvelusi salasana'))
text('help',t('Never enter an OpenAI API key here.','Älä syötä tähän OpenAI-avainta.'))
text('allow', t('Allow for 30 minutes','Salli 30 minuutiksi'))
text('stop',t('Disconnect','Katkaise yhteys'))
text('fine',local?t('On this computer','Tällä koneella'):t('Your personal Worker','Oma Worker-palvelusi'))
text('status', t('Open this window from Astraman settings.', 'Avaa tämä ikkuna Astramanin asetuksista.'))
function closeLink(expired=false){
  if (finished) return
  finished=true
  clearTimeout(timeout)
  clearInterval(pulse)
  if(token&&local)void localControl('release').catch(()=>{})
  token=''
  input.value=''
  for(const ctl of inflight.values())ctl.abort()
  if(port){port.postMessage({type:'close',expired});port.close()}
  form.hidden=byId('stop').hidden=true
  text('title',t('Disconnected','Yhteys suljettu'))
  text('scope','')
  text('status',t('You can close this window.', 'Voit sulkea tämän ikkunan.'))
}
byId('stop').onclick = () => { closeLink(); window.close() }
window.addEventListener('pagehide',()=>closeLink())
function localControl(action){
  return fetch('/'+action,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    credentials:'omit',cache:'no-store',redirect:'error',keepalive:true,body:'{}',signal:AbortSignal.timeout(4500)})
}
function reply(id,status,bytes){
  if(!finished)port.postMessage({type:'response',id,status,bytes},[bytes])
}
async function handle({data:d}){
  if(!d||finished)return
  if(d.type==='close')return closeLink()
  if(!token || Date.now() >= end) return closeLink(true)
  if(!Number.isSafeInteger(d.id))return
  const id=d.id
  if(d.type==='cancel')return inflight.get(id)?.abort()
  if(d.type!=='request'||!allowed.includes(d.path)||typeof d.text!=='string'||
     d.text.length>${maxPayload}||inflight.has(id))return
  while(starts.length && starts[0]<Date.now()-60000)starts.shift()
  if(starts.length>=16||inflight.size>=2)return reply(id,429,new TextEncoder().encode('{}').buffer)
  starts.push(Date.now())
  const ctl=new AbortController()
  inflight.set(id,ctl)
  try {
    const res=await fetch('/run/'+d.path, {
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      body:d.text,signal:ctl.signal,credentials:'omit',cache:'no-store',redirect:'error'
    })
    if(res.status===403 && res.headers.get('X-Link-Expired'))return closeLink(true)
    reply(id,res.status,await res.arrayBuffer())
  }catch{reply(id,502,new TextEncoder().encode('{}').buffer)}
  finally{inflight.delete(id)}
}
window.addEventListener('message',event=>{
  if(finished || port || event.source!==window.opener || event.origin!==studio ||
     event.data!==version || event.ports.length!==1)return
  port=event.ports[0]
  port.onmessage=handle
  form.hidden=false
  text('status','')
  input.focus()
})
form.onsubmit=async e=>{
  e.preventDefault()
  if(finished||!port||token||byId('allow').disabled)return
  const pass=input.value.trim()
  input.value=''
  if(!pass||/^sk-/i.test(pass)){
    text('status',t('Use the Link code or password only.', 'Syötä vain Link-koodi tai salasana.'))
    return
  }
  byId('allow').disabled=true
  try{
    const res=await fetch('/allow',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pass}),credentials:'omit',cache:'no-store',redirect:'error'})
    if(finished)return
    if(!res.ok){
      text('status',res.status===503?t('This companion is not configured. See the setup guide.','Yhteyspalvelun asetukset puuttuvat. Tarkista käyttöohje.') : t('Check your code or password. A desktop code works once.', 'Tarkista koodi tai salasana. Päätteen koodi käy vain kerran.'))
      return
    }
    const result=await res.json()
    if(finished||!result.token)return
    token=result.token
    end=Date.now()+${grantMs}
    form.hidden=true
    byId('stop').hidden=false
    text('title',t('Connected','Yhdistetty'))
    text('scope',t('Keep this window open while you play. Closing it disconnects the studio.', 'Pidä tämä ikkuna auki soiton ajan. Sulkeminen katkaisee yhteyden.'))
    text('status',t('Return to Astraman. Access ends at ', 'Palaa Astramaniin. Käyttöoikeus päättyy klo ')+new Date(end).toLocaleTimeString())
    timeout=setTimeout(()=>closeLink(true),${grantMs})
    if(local)pulse=setInterval(async ()=>{
      try{if(!(await localControl('present')).ok)closeLink()}
      catch{closeLink()}
    },10_000)
    port.postMessage({type:'ready'})
  }catch{text('status',t('Connection failed.','Yhteys ei onnistunut.'))}
  finally{byId('allow').disabled=false}
}
if(window.opener && window.top===window.self)window.opener.postMessage(version, studio)
`
