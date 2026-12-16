import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
const k=process.env.SUPABASE_PUBLISHABLE_KEY;
if(!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(k||'')) throw Error('SUPABASE_PUBLISHABLE_KEY fehlt oder ungültig');
mkdirSync('dist',{recursive:true});
writeFileSync('dist/index.html',readFileSync('template.html','utf8').replace('KEY_PLACEHOLDER',k));
