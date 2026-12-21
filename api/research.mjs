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
 const addresses=await Promise.race([resolve4(url.hostname),sleep(3000,null,{ref:false}).then(()=>{throw Error('DNS')})])
 if(!addresses.length||!addresses.every(allowed))throw Error('Adresse blockiert')
 return new Promise((ok,fail)=>{
 const req=https.get(url,{agent:false,family:4,lookup:(_,opts,cb)=>cb(null,addresses[0],4),signal:AbortSignal.timeout(5500),headers:{'User-Agent':'WAWResearch/1.0','Accept-Encoding':'identity'}},r=>{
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
 if(email.split('@')[1]===domain&&/^(info|kontakt|contact|office|mail|zentrale|dispo|disposition|fuhrpark|fleet|service|enquiries|verkauf|sales)@/.test(email))emails.add(email)
 }
 for(const m of clean.matchAll(/<a\s[^>]{0,800}?href\s*=\s*["']([^"'?#]{1,300})["']/gi)){
 try{const u=new URL(m[1],url)
 if(!u.pathname.includes("%")&&!u.pathname.toLowerCase().startsWith("/wp-admin/")&&u.origin===url.origin&&!u.username&&!u.password&&/\/(kontakt|contact|impressum|imprint|legal-notice)([./_-]|$)/i.test(u.pathname))links.add(u.href)
 }catch{}
 }
 return {emails:[...emails],links:[...links]}
}
export async function crawl(input,get=request,wait=sleep){
 let root=site(input),domain=root.hostname.replace(/^www\./,'')
 const found=new Map(),pages=[],issues=[]
 let home
 for(let i=0;i<2;i++){
 const robots=await get(new URL('/robots.txt',root))
 if(robots.status!==404&&(robots.status!==200||/^\s*(disallow|crawl-delay)\s*:\s*[^#\s]/im.test(robots.html.replace(/^\s*disallow:\s*\/wp-admin\/\s*$/gim,""))||/<html/i.test(robots.html)))throw Error('robots.txt nicht eindeutig frei')
 await wait(1000)
 home=await get(root)
 if(home.status===200)break
 if(![301,302,307,308].includes(home.status)||!home.location)throw Error('HTTP '+home.status)
 const next=new URL(home.location,root)
 if(next.protocol!=='https:'||next.port||next.username||next.password||next.hostname.replace(/^www\./,'')!==domain||next.pathname.includes('%')||next.pathname.toLowerCase().startsWith('/wp-admin/')||next.search)throw Error('Weiterleitung blockiert')
 root=next
 }
 if(home.status!==200)throw Error('Weiterleitung')
 function read(page,url){
 pages.push(url.href)
 const data=extract(page.html,url,domain)
 for(const email of data.emails)if(!found.has(email))found.set(email,url.href)
 return data.links
 }
 const links=read(home,root).filter(x=>x!==root.href)
 for(const link of links.slice(0,2)){
 await wait(1000)
 try{const page=await get(new URL(link))
 if(page.status===200)read(page,new URL(link))
 else {issues.push('HTTP '+page.status);if([403,429].includes(page.status))break}
 }catch{issues.push('Unterseite nicht erreichbar')}
 }
 return {domain,pages,issues,hits:[...found].map(([email,url])=>({email,url}))}
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store')
 if(req.method!=='POST'||!/^Bearer [\w.-]+$/.test(req.headers.authorization||''))return res.status(401).end()
 const website=req.body?.website
 if(typeof website!=='string'||website.length>500)return res.status(400).end()
 try{
 const auth=await fetch('https://rbetonqjtensdqurkyga.supabase.co/rest/v1/rpc/waw_bulk_v1',{method:'POST',headers:{apikey:process.env.SUPABASE_PUBLISHABLE_KEY,Authorization:req.headers.authorization,'Content-Type':'application/json'},body:'{"p":{}}',signal:AbortSignal.timeout(5000)})
 if(!auth.ok||!Array.isArray((await auth.json())?.jobs))return res.status(403).end()
 }catch{return res.status(503).end()}
 try{return res.json(await crawl(website))}
 catch(err){return res.status(422).json({error:/^(HTTP \d+|robots.txt nicht eindeutig frei|Weiterleitung blockiert|Domain prüfen|Adresse blockiert)$/.test(err.message)?err.message:'Website nicht erreichbar oder nicht auswertbar'})}
}