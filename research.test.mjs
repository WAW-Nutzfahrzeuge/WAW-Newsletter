import assert from 'node:assert/strict'
import {allowed,site,crawl} from './api/research.mjs'
for(const ip of ['127.0.0.1','169.254.169.254','10.1.1.1','::1','192.168.1.2','100.100.1.1'])assert(!allowed(ip))
assert(allowed('8.8.8.8'))
for(const x of ['http://127.1','https://user@a.de','https://a.de:444','localhost'])assert.throws(()=>site(x))
const run=get=>crawl('example.org',get,async()=>{})
const r=await run(u=>u.pathname==='/robots.txt'?{status:404}:{status:200,html:u.pathname==='/'?'<a href="/kontakt">Kontakt</a><a href="https://other.org/contact">extern</a>info@example.org john@example.org info@other.org':'dispo&#64;example.org info@example.org'})
assert.deepEqual(r.hits.map(x=>x.email),['info@example.org','dispo@example.org'])
assert.equal(r.pages.length,2)
await assert.rejects(run(()=>({status:200,html:'User-agent: *\nDisallow: /'})))
await assert.rejects(run(u=>u.pathname==='/robots.txt'?{status:404}:{status:302,location:'https://other.org'}))

const seen=[]
const result=await run(u=>{
 seen.push(u.href)
 if(u.pathname==='/robots.txt')return u.hostname==='example.org'?{status:301,location:'https://www.example.org/robots.txt'}:{status:200,html:'User-agent: Other\nDisallow: /\nUser-agent: *\nDisallow: /admin\nDisallow: /kontakt*\nAllow: /kontakt/team$'}
 if(u.hostname==='example.org')return {status:302,location:'https://www.example.org/'}
 return {status:200,html:u.pathname==='/'?'<a href="/kontakt">Kontakt</a><a href="/kontakt/team">Team</a>':'info@example.org'}
})
assert.equal(result.hits.length,1)
assert(!seen.includes('https://www.example.org/kontakt'))
assert.equal(result.issues.length,1)
await assert.rejects(run(()=>({status:403})),/robots.txt HTTP 403/)
await assert.rejects(run(()=>({status:200,html:'User-agent: *\nAllow: /\nUser-agent: WAWResearch\nDisallow: /'})),/Startseite/)
await assert.rejects(run(()=>({status:301,location:'https://other.org/robots.txt'})),/Weiterleitung/)
await assert.rejects(run(()=>({status:200,html:'<html>no</html>'})),/ungültig/)
console.log('OK')
const redirected=await run(u=>u.pathname==='/robots.txt'?{status:301,location:'/de/robots.txt?v=1'}:u.pathname==='/de/robots.txt'?{status:200,html:'User-agent: *\nDisallow: /intern'}:{status:200,html:'info@example.org'})
assert.equal(redirected.hits.length,1)
await assert.rejects(run(u=>u.pathname==='/robots.txt'?{status:302,location:'/de/robots.txt'}:{status:200,html:'User-agent: *\nDisallow: /'}),/gesperrt/)
