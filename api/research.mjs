import https from 'node:https'
import {resolve4} from 'node:dns/promises'
import {isIP} from 'node:net'
import {setTimeout as sleep} from 'node:timers/promises'

export function site(input){
 const u=new URL(/^https?:\/\//i.test(input)?input:'https://'+input)
 if(u.username||u.password||u.port||isIP(u.hostname)||!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(u.hostname)||/\.(internal|local|localhost|home|lan|arpa)$/.test(u.hostname))throw Error('Domain prüfen')
 return new URL('https://'+u.hostname)
}
export function allowed(ip){
 const [a,b]=ip.split('.').map(Number)
 return isIP(ip)===4&&a>0&&a<224&&a!==10&&a!==127&&!(a===100&&b>=64&&b<=127)&&!(a===169&&b===254)&&!(a===172&&b>=16&&b<=31)&&!(a===192&&[0,88,168].includes(b))&&!(a===198&&[18,19,51].includes(b))&&!(a===203&&b===0)
}
async function request(url){
 const addresses=await Promise.race([resolve4(url.hostname),sleep(5000,null,{ref:false}).then(()=>{throw Error('DNS')})])
 if(!addresses.length||!addresses.every(allowed))throw Error('Adresse blockiert')
 return new Promise((ok,fail)=>{
 const req=https.get(url,{agent:false,family:4,lookup:(_,opts,cb)=>cb(null,addresses[0],4),signal:AbortSignal.timeout(8500),headers:{'User-Agent':'WAWResearch/1.0','Accept-Encoding':'identity'}},r=>{
 const status=r.statusCode
 if(status!==200){r.destroy();return ok({status,location:r.headers.location})}
 if(!/^text\/(plain|html)\b/i.test(r.headers['content-type']||'')){r.destroy();return fail(Error('Dateityp'))}
 let n=0;const chunks=[]
 r.on('data',x=>{if((n+=x.length)>1250000)r.destroy(Error('Zu groß'));else chunks.push(x)})
 r.on('error',fail)
 r.on('end',()=>ok({status,html:Buffer.concat(chunks).toString()}))
 }).on('error',fail)
 })
}
export function extract(html,url,domain){
 const clean=html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/&#0*64;|&#x0*40;|&commat;/gi,'@').replace(/&#0*46;|&period;/gi,'.')
 const emails=new Set(),links=new Set()
 for(const m of clean.matchAll(/[\w.+%-]{1,64}@[a-z0-9.-]{1,253}/gi)){
 const email=m[0].toLowerCase().replace(/\.$/,'')
 if(email.split('@')[1]===domain&&/^(info|kontakt|contact|office|mail|zentrale|dispo|disposition|fuhrpark|fleet|service|enquiries|verkauf|sales|einkauf|purchasing|procurement|verwaltung|fuhrparkmanagement|transport|logistik|logistics|anfrage|anfragen|kundendienst|kundenservice|vertrieb|disposition\.national|disposition\.international)@/.test(email))emails.add(email)
 }
 for(const m of clean.matchAll(/<a\s[^>]{0,800}?href\s*=\s*["']([^"'?#]{1,300})["']/gi)){
 try{const u=new URL(m[1],url)
 if(!u.pathname.includes("%")&&!u.pathname.toLowerCase().startsWith("/wp-admin/")&&u.origin===url.origin&&!u.username&&!u.password&&/\/(kontakt|contact|impressum|imprint|legal-notice|kontaktformular|ansprechpartner|standorte|contact-us|unternehmen|about-us|locations)([./_-]|$)/i.test(u.pathname))links.add(u.href)
 }catch{}
 }
 return {emails:[...emails],links:[...links]}
}

function matches(path,pattern){
 const end=pattern.endsWith('$')
 const parts=(end?pattern.slice(0,-1):pattern).split('*')
 if(parts.length===1)return end?path===parts[0]:path.startsWith(parts[0])
 if(!path.startsWith(parts[0]))return false
 let pos=parts[0].length
 for(let i=1;i<parts.length;i++){
 const part=parts[i]
 if(end&&i===parts.length-1)return path.endsWith(part)&&path.length-part.length>=pos
 const at=path.indexOf(part,pos)
 if(at<0)return false
 pos=at+part.length
 }
 return true
}
function policy(body){
 if(/<(!doctype|html|head|body)\b/i.test(body))throw Error('robots.txt ungültig')
 const groups=[]
 let group
 for(const raw of body.split(/[\r\n]+/)){
 const line=raw.split('#',1)[0].trim()
 if(!line)continue
 const i=line.indexOf(':')
 if(i<1)throw Error('robots.txt ungültig')
 const key=line.slice(0,i).trim().toLowerCase(),value=line.slice(i+1).trim()
 if(key==='user-agent'){
 if(!group||group.rules.length){group={agents:[],rules:[]};groups.push(group)}
 group.agents.push(value.toLowerCase())
 }else if(['disallow','allow','crawl-delay'].includes(key)){
 if(!group)throw Error('robots.txt ungültig')
 group.rules.push({key,value})
 }
 }
 const agent=groups.some(g=>g.agents.includes('wawresearch'))?'wawresearch':'*'
 const rules=groups.filter(g=>g.agents.includes(agent)).flatMap(g=>g.rules)
 let delay=1000
 for(const r of rules)if(r.key==='crawl-delay'){
 if(!/^\d+(\.\d+)?$/.test(r.value)||Number(r.value)>12)throw Error('robots.txt Wartezeit zu lang')
 delay=Math.max(delay,Number(r.value)*1000)
 }
 return {delay,allows(url){
 let best=-1,ok=true
 for(const {key,value} of rules){
 if(!value||key==='crawl-delay')continue
 const pattern=value.replace(/%([a-f0-9]{2})/gi,(m,h)=>{const c=String.fromCharCode(parseInt(h,16));return /[a-z0-9._~-]/i.test(c)?c:m})
 if(!matches(url.pathname+url.search,pattern))continue
 if(pattern.length>best||(pattern.length===best&&key==='allow')){best=pattern.length;ok=key==='allow'}
 }
 return ok
 }}
}
async function loadPolicy(root,get,wait){
 let u=new URL('/robots.txt',root)
 for(let i=0;i<=5;i++){
 let r
 try{r=await get(u)}catch(e){
 if(i===0&&['EAI_AGAIN','ECONNRESET','ETIMEDOUT'].includes(e.code)){await wait(1800);continue}
 const reason=/^(ENOTFOUND|ENODATA|EAI_AGAIN|ECONNRESET|ECONNREFUSED|EPROTO|UNABLE_TO_VERIFY_LEAF_SIGNATURE|DEPTH_ZERO_SELF_SIGNED_CERT|ETIMEDOUT|ERR_TLS_CERT_ALTNAME_INVALID|CERT_HAS_EXPIRED)$/.test(e.code)?e.code:e.name==='TimeoutError'?'TIMEOUT':['DNS','Dateityp','Adresse blockiert'].includes(e.message)?e.message:'NETZ';throw Error('robots.txt Abruf fehlgeschlagen '+reason)}
 if(r.status===200)return policy(r.html)
 if([404,410].includes(r.status))return policy('')
 if(![301,302,303,307,308].includes(r.status)||!r.location)throw Error('robots.txt HTTP '+r.status)
 const next=new URL(r.location,u)
 if(next.protocol!=='https:'||next.port||next.username||next.password||next.hostname.replace(/^www\./,'')!==root.hostname.replace(/^www\./,'')||!/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?robots\.txt\/?$/i.test(next.pathname)||next.search.length>200)throw Error('robots.txt Weiterleitung blockiert')
 u=next
 await wait(1000)
 }
 throw Error('robots.txt Weiterleitung blockiert')
}
export async function crawl(input,get=request,wait=sleep){
 let root=site(input),domain=root.hostname.replace(/^www\./,'')
 const found=new Map(),pages=[],issues=[]
 let home,rules
 const policies=new Map()
 for(let i=0;i<5;i++){
 if(!policies.has(root.origin)){
 try{policies.set(root.origin,await loadPolicy(root,get,wait))}
 catch(e){
 if(i===0&&root.hostname===domain&&/fehlgeschlagen (ENOTFOUND|ENODATA|ECONNREFUSED|ECONNRESET|EPROTO|UNABLE_TO_VERIFY_LEAF_SIGNATURE|DEPTH_ZERO_SELF_SIGNED_CERT|ETIMEDOUT|EAI_AGAIN|TIMEOUT|ERR_TLS_CERT_ALTNAME_INVALID|CERT_HAS_EXPIRED|DNS|NETZ)$/.test(e.message)){
 issues.push(e.message);root=new URL('https://www.'+domain);continue
 }
 throw e
 }
 }
 rules=policies.get(root.origin)
 if(!rules.allows(root))throw Error('robots.txt Startseite gesperrt')
 await wait(rules.delay)
 try{home=await get(root)}catch(e){
 if(i===0&&root.hostname===domain&&['ECONNRESET','ETIMEDOUT','EAI_AGAIN'].includes(e.code)){root=new URL('https://www.'+domain);continue}
 throw e
 }
 if(home.status===200)break
 if(home.status===404&&i===0&&root.hostname===domain){root=new URL('https://www.'+domain);continue}
 if(![301,302,307,308].includes(home.status)||!home.location)throw Error('HTTP '+home.status)
 const next=new URL(home.location,root);next.hash=''
 if(next.protocol!=='https:'||next.port||next.username||next.password||next.hostname.replace(/^www\./,'')!==domain||next.pathname.includes('%')||next.pathname.toLowerCase().startsWith('/wp-admin/')||next.search.length>200)throw Error('Weiterleitung blockiert')
 root=next
 }
 if(home.status!==200)throw Error('Weiterleitung blockiert')
 function read(page,url){
 pages.push(url.origin+url.pathname)
 const data=extract(page.html,url,domain)
 for(const email of data.emails)if(!found.has(email))found.set(email,url.origin+url.pathname)
 return data.links
 }
 const links=read(home,root).filter(x=>x!==root.href)
 for(const link of links.filter(x=>{
 if(rules.allows(new URL(x)))return true
 if(!issues.includes('Unterseite laut robots.txt gesperrt'))issues.push('Unterseite laut robots.txt gesperrt')
 return false
 }).sort((a,b)=>Number(/kontakt|impressum|contact|imprint/i.test(b))-Number(/kontakt|impressum|contact|imprint/i.test(a))).slice(0,5)){
 await wait(rules.delay)
 try{const page=await get(new URL(link))
 if(page.status===200)read(page,new URL(link))
 else {issues.push('HTTP '+page.status);if([403,429].includes(page.status))break}
 }catch{issues.push('Unterseite nicht erreichbar')}
 }
 return {domain,pages,issues,hits:[...found].map(([email,url])=>({email,url}))}
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store')
 const ticket=req.headers['x-waw-pilot']
 if(req.method!=='POST'||!ticket&&!/^Bearer [\w.-]+$/.test(req.headers.authorization||''))return res.status(401).end()
 const website=req.body?.website
 if(typeof website!=='string'||website.length>500)return res.status(400).end()
 try{
 if(ticket){
 const access=await fetch('https://rbetonqjtensdqurkyga.supabase.co/rest/v1/rpc/waw_ov_redeem',{method:'POST',headers:{apikey:process.env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},body:JSON.stringify({ticket,scope:'crawl'}),signal:AbortSignal.timeout(6000)})
 if(!access.ok||await access.json()!==true)return res.status(403).json({error:'Ticket abgelehnt'})
 }else{
 const auth=await fetch('https://rbetonqjtensdqurkyga.supabase.co/rest/v1/rpc/waw_bulk_v1',{method:'POST',headers:{apikey:process.env.SUPABASE_PUBLISHABLE_KEY,Authorization:req.headers.authorization,'Content-Type':'application/json'},body:'{"p":{}}',signal:AbortSignal.timeout(5000)})
 if(!auth.ok||!Array.isArray((await auth.json())?.jobs))return res.status(403).end()
 }}catch{return res.status(503).end()}
 try{return res.json(await crawl(website))}
 catch(err){return res.status(422).json({error:/^(HTTP \d+|robots\.txt (?:HTTP \d+|ungültig|Startseite gesperrt|Weiterleitung blockiert|Wartezeit zu lang|Abruf fehlgeschlagen [A-Z_]+|Abruf fehlgeschlagen (?:Dateityp|Adresse blockiert))|Weiterleitung blockiert|Domain prüfen|Adresse blockiert)$/.test(err.message)?err.message:'Website nicht erreichbar oder nicht auswertbar'})}
}