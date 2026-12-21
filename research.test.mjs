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
console.log('OK')