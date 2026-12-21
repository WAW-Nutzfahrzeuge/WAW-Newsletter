from http.server import BaseHTTPRequestHandler
from urllib.request import urlopen,Request
from urllib.parse import urlsplit
import json,os,re,time,functools

# Match only the selected activity, never the whole sector group.
BOX={'DE':(5.8,47.2,15.1,55.2),'AT':(9.4,46.3,17.2,49.1),'CH':(5.9,45.7,10.6,47.9),'NL':(3.2,50.7,7.3,53.7),'PL':(14,48.9,24.3,55)}
BOX.update({'FR':(-5.3,41.2,9.7,51.2),'BE':(2.4,49.4,6.5,51.6),
            'ES':(-18.3,27.5,4.5,44),'IT':(6.5,35.4,18.6,47.2),'CZ':(12,48.5,18.9,51.1)})
# Only use broad translated categories for the corresponding core niches.
CORE = {
 'speditionen':r'spedition|gütertransport|freight|trucking|cargo_and_freight|haulage|autotrasport|transport routier|transportes de mercancías|spedycj|nákladní doprav|expeditiebedrijf|\btransporte\b',
 'kurierdienste':r'kurier|courier|parcel_delivery|koerier|corriere espresso|mensajería|coursier|kurýr',
 'bauunternehmen':r'bauunternehmen|construction_company|general_contractor|entreprise de construction|impresa edile|bouwbedrijf|stavební firma|empresa constructora',
 'tiefbauunternehmen':r'tiefbau|civil_engineering|excavation|terrassement|grondverzet|movimento terra|zemní práce',
 'dachdecker':r'dachdeck|roofing|couvreur|dakdekker|coperture edili|pokrývač|dekarstwo',
 'entsorgungsunternehmen':r'entsorg|recycl|waste_management|abfall|gestion des déchets|afvalverwerking|gestione rifiuti|gestión de residuos',
 'betonwerke':r'betonwerk|concrete_supplier|ready_mix_concrete|centrale à béton|betoncentrale|calcestruzzo|hormigón|betonárna',
 'gerüstbauer':r'gerüstbau|scaffolding|échafaudage|steigerbouw|ponteggi|andamios|lešení',
 'umzugsunternehmen':r'umzug|umzüge|moving_company|movers|déménagement|traslochi|mudanzas|verhuisbedrijf|stěhování'
}
def matcher(label):
    name=label.lower().strip()
    if name in CORE:return re.compile(CORE[name])
    # Literal German niche and common company-name suffixes, never raw regex.
    if not name or not any(c.isalpha() for c in name):raise ValueError('Branche fehlt')
    stem=re.sub(r'(betriebe|unternehmen|dienste|firmen|werke|transporte|bauer|händler|vermieter)$','',name)
    if len(stem)>=5 and stem!=name:
        endings={'betriebe':'betrieb','unternehmen':'unternehmen','dienste':'dienst','firmen':'firma','werke':'werk','transporte':'transport','bauer':'bau','händler':'handel','vermieter':'vermietung'}
        return re.compile(re.escape(name)+'|'+re.escape(stem)+r'[\s-]*'+re.escape(endings[name[len(stem):]]))
    return re.compile(r'\b'+re.escape(name)+r'\b')

def pick(row,country,pattern,seen):
    addr=(row.get('addresses') or [None])[0] or {}
    name=re.sub(r'[\s|]+',' ',(row.get('names') or {}).get('primary') or '').strip()
    cat=(row.get('taxonomy') or row.get('categories') or {}).get('primary') or ''
    if addr.get('country')!=country or not name or len(name)>250 or 'closed' in str(row.get('operating_status')).lower():return
    if 'trucking' in pattern.pattern and re.search(r'eisenbahn|seenbahn|railroad|zeltlogistik|eventlogistik|fahrzeugvermietung|clinical services|taxi|umzüge|personalvermittlung',name.lower()):return
    if "trucking" in pattern.pattern and re.search("railroad|railway|air_freight",cat.lower()):return
    if not pattern.search((cat+' '+name).lower()):return
    for value in row.get('websites') or []:
        if not value:continue
        try:
            u=urlsplit(value if '://' in value else 'https://'+value)
            h=(u.hostname or '').encode('idna').decode().removeprefix('www.')
        except (ValueError,UnicodeError):continue
        if u.scheme not in ('http','https') or u.username or not re.fullmatch(r'([a-z0-9-]+\.)+[a-z]{2,}',h) or len(h)>250:continue
        if h in seen or re.search(r'(^|\.)(facebook|instagram|linkedin|youtube|google|x|twitter|linktr)\.(com|ee|de)$',h):continue
        if country=='DE' and re.search(r'\.(ch|at|pl|nl|fr|be|it|dk)$',h):continue
        if 'name:'+name.casefold() in seen:continue
        seen.add('name:'+name.casefold())
        seen.add(h)
        return dict(company=name,website=h,category=cat,id=row.get('id'))

@functools.lru_cache(maxsize=2)
def source(day):
    import pyarrow.dataset as ds,pyarrow.fs as fs,pyarrow as pa
    pa.set_io_thread_count(8)
    bucket='overturemaps-us-west-2/release'
    store=fs.S3FileSystem(anonymous=True,region='us-west-2',connect_timeout=6)
    releases=sorted([f.base_name for f in store.get_file_info(fs.FileSelector(bucket)) if re.fullmatch(r'20\d\d-\d\d-\d\d\.\d+',f.base_name)],reverse=True)
    for release in releases[:3]:
        folder=f'{bucket}/{release}/theme=places/type=place'
        files=[f.path for f in store.get_file_info(fs.FileSelector(folder,recursive=True,allow_not_found=True)) if f.path.endswith('.parquet')]
        if files:return release,ds.dataset(files,filesystem=store,format='parquet')
    raise RuntimeError('No release')

def fresh(ticket,rows):
    if not ticket or not rows:return rows
    req=Request('https://rbetonqjtensdqurkyga.supabase.co/rest/v1/rpc/waw_ov_filter',data=json.dumps(dict(ticket=ticket,hosts=[r['website'] for r in rows])).encode(),headers={'apikey':os.environ['SUPABASE_PUBLISHABLE_KEY'],'Content-Type':'application/json'})
    with urlopen(req,timeout=10) as r:
        allowed=set(json.load(r))
    return [r for r in rows if r['website'] in allowed]

def discover(country,pattern,seen,limit=5,filterkey=None):
    import pyarrow.dataset as ds
    end=time.monotonic()+95
    release,data=source(int(time.time()//86400))
    cols=[x for x in ['id','names','taxonomy','categories','addresses','websites','operating_status'] if x in data.schema.names]
    condition=ds.field('websites').is_valid()
    if country in BOX:
        w,s,e,n=BOX[country]
        condition=condition & (ds.field('bbox','xmin')>=w) & (ds.field('bbox','ymin')>=s) & (ds.field('bbox','xmax')<=e) & (ds.field('bbox','ymax')<=n)
    result={'release':release,'companies':[],'partial':False}
    pending=[]
    checked=False
    for batch in data.to_batches(columns=cols,filter=condition,batch_size=4096,batch_readahead=1,fragment_readahead=3):
        if time.monotonic()>end:
            result['partial']=True
            break
        for row in batch.to_pylist():
            hit=pick(row,country,pattern,seen)
            if hit:pending.append(hit)
            if len(pending)>=(400 if filterkey and checked else limit):
                result['companies'].extend(fresh(filterkey,pending))
                pending=[]
                checked=True
                if len(result['companies'])>=limit:
                    result['companies']=result['companies'][:limit]
                    return result
    result['companies']=(result['companies']+fresh(filterkey,pending))[:limit]
    return result

class handler(BaseHTTPRequestHandler):
    def reply(self,status,data):
        self.send_response(status)
        self.send_header('Content-Type','application/json')
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())
    def do_POST(self):
        ticket=self.headers.get('X-WAW-Pilot')
        if ticket:
            try:
                req=Request('https://rbetonqjtensdqurkyga.supabase.co/rest/v1/rpc/waw_ov_redeem',data=json.dumps(dict(ticket=ticket,scope='discover')).encode(),headers={'apikey':os.environ['SUPABASE_PUBLISHABLE_KEY'],'Content-Type':'application/json'})
                with urlopen(req,timeout=6) as r:
                    if json.load(r) is not True:return self.reply(403,{'error':'Ticket abgelehnt'})
            except Exception:return self.reply(403,{'error':'Ticketprüfung fehlgeschlagen'})
        else:
            token=self.headers.get('Authorization','')
            if not re.fullmatch(r'Bearer [\w.-]+',token):return self.reply(401,{})
            try:
                req=Request('https://rbetonqjtensdqurkyga.supabase.co/rest/v1/rpc/waw_bulk_v1',data=b'{"p":{}}',headers={'Authorization':token,'apikey':os.environ['SUPABASE_PUBLISHABLE_KEY'],'Content-Type':'application/json'})
                with urlopen(req,timeout=6) as r:
                    if not isinstance(json.load(r).get('jobs'),list):return self.reply(403,{})
            except Exception:return self.reply(403,{'error':'Portalberechtigung prüfen.'})
        try:
            size=int(self.headers.get('Content-Length','0'))
            if not 0<size<=(2500000 if ticket else 32000):raise ValueError()
            p=json.loads(self.rfile.read(size))
            country=p['country']
            if not re.fullmatch('[A-Z]{2}',country):raise ValueError()
            seen=set(p.get('exclude',[])[:100])
            label=p['sector'][:160]
        except Exception:return self.reply(400,{'error':'Suchdaten prüfen.'})
        try:pattern=matcher(label)
        except ValueError as ex:return self.reply(400,{'error':str(ex)})
        try:result=discover(country,pattern,seen,max(1,min(100,int(p.get("limit",100)))) if ticket and p.get("pilot100") is True else 5,p.get("filter") if ticket else None)
        except Exception as exc:
            print('Overture',type(exc).__name__,str(exc)[:180])
            return self.reply(503,{'error':'Overture-Daten konnten nicht geladen werden.'})
        self.reply(200,result)
