const examples=[
  ['MAN','TGX 18.500',24500,null,null,null,null,'Offen'],
  ['Mercedes-Benz','Actros 1845',48000,520000,38500,39000,47500,'In Prüfung'],
  ['DAF','XF 480',31500,410000,29000,29500,35900,'Geprüft']
].map(([marke,modell,preis_eur,km,lo,hi,sale,state],i)=>({
 id:i+1,date:new Date(Date.now()-86400000*i).toISOString(),test:true,
 v:{marke,modell,preis_eur,netto:true,baujahr:2019+i,km,ort:i?'Hamburg':''},
 email:'test'+(i+1)+'@example.invalid',lo,hi,sale,state,note:'',
 details:i?'Fiktive Beispielkalkulation zum Testen der Ansicht.':'Kilometerstand, Zustand und Fotos fehlen noch.'
}));
const storage='waw-ankauf-demo-v1';
e('login').remove();
e('board').hidden=false;
e('logout').textContent='Demo zurücksetzen';
e('board').insertAdjacentHTML('afterbegin','<p style="padding:12px;background:#fff0cc"><b>Lokale Demo</b> · Beispieldaten, keine E-Mails. Notizen bleiben in diesem Browser.</p>');
function load(save=false){
 if(!save&&!ok())return;
 try{
  const rows=JSON.parse(localStorage.getItem(storage)||'null')||examples;
  if(save){
   const item=rows.find(x=>x.id===cur.id);
   item.note=e('note').value;item.state=e('state').value;
   localStorage.setItem(storage,JSON.stringify(rows));
  }
  data=rows;show(data.find(x=>x.id===cur?.id)||data[0]);
  put('msg',save?'Lokal gespeichert.':'');
 }catch{put('msg','Bitte lokalen Browserspeicher zulassen.')}
}
e('logout').onclick=()=>{if(confirm('Lokale Demo-Notizen und Status zurücksetzen?')){localStorage.removeItem(storage);location.reload()}};
e('q').oninput=list;e('reload').onclick=()=>load();e('save').onclick=()=>load(true);load();
