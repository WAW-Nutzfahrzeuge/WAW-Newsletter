import http from 'node:http';
import {readFileSync,existsSync} from 'node:fs';
const live=process.argv.includes('--live');
const key=process.env.SUPABASE_PUBLISHABLE_KEY || (existsSync('.env.local') && readFileSync('.env.local','utf8').match(/^SUPABASE_PUBLISHABLE_KEY=(sb_publishable_[\w-]+)\s*$/m)?.[1]);
if(live && (!key || !/^sb_publishable_[\w-]+$/.test(key))) {
  console.error('Bitte SUPABASE_PUBLISHABLE_KEY in .env.local setzen. Für die Demo nur npm run dev verwenden.');
  process.exit(1);
}
function page(){
  const html=readFileSync('template.html','utf8');
  if(live)return html.replace('KEY_PLACEHOLDER',key).replace('Interner Ankauf','LIVE · Echte Daten');
  const start=html.indexOf('async function load(');
  const end=html.indexOf('</script>',start);
  if(start<0||end<0)throw Error('Demo benötigt die Funktion load() in template.html');
  return html.slice(0,start)+readFileSync('demo.js','utf8')+html.slice(end);
}
const server=http.createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(!['GET','HEAD'].includes(req.method)||!['/','/index.html'].includes(req.url.split('?')[0])){
    res.writeHead(404);res.end();return;
  }
  try{
    const body=page();
    res.setHeader('Content-Type','text/html; charset=utf-8');
    if(!live)res.setHeader('Content-Security-Policy',"connect-src 'none'; form-action 'none'");
    res.end(body);
  }catch(err){console.error(err.message);res.writeHead(500);res.end('Bitte template.html und demo.js prüfen.');}
});
let port=5173;
server.on('error',err=>{
  if(err.code==='EADDRINUSE'&&port<5190)server.listen(++port,'127.0.0.1');
  else throw err;
});
server.on('listening',()=>console.log((live?'LIVE – Änderungen betreffen Supabase':'Lokale Demo')+' http://127.0.0.1:'+port));
server.listen(port,'127.0.0.1');
