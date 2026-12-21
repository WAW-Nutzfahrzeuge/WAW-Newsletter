from http.server import BaseHTTPRequestHandler
import hashlib,json,time,re,functools
from urllib.parse import urlsplit
BASE='overturemaps-us-west-2/release/2026-12-16.0/theme=places/type=place'
patterns=[
r'trucking|road_freight|freight_forward|cargo_and_freight|logistics_service|freight_transport|haulage|trucking_company|moving_company|courier|shipping_company|warehousing|warehouse|moving_and_storage',
r'construction_company|excavation|civil_engineer|demolition|concrete|cement|quarry|scaffolding|road_construction|waste_management|garbage_collection|recycling_center|building_material|crane_service|truck_rental|truck_dealer|truck_repair|heavy_equipment|towing_service',
r'roofing|landscap|plumb|electrician|carpenter|heating|hvac|paving|general_contractor|cleaning_service|tree_service|painting_contractor|flooring|fence_contractor|window_installation|glazier|masonry|insulation_contractor|garden_center',
r'wholesale|manufactur|industrial_equipment|agricultural|dairy_farm|farm_equipment|forestry|lumber|sawmill|metal_fabricat|chemical_plant|food_distributor|beverage_distributor|oil_and_gas|oil_supplier|commercial_laundry|equipment_rental|catering|caterer|supermarket|furniture_store|hardware_store|car_rental|auto_repair|leasing_company|solar_energy|security_service|insurance_company|medical_supply|party_equipment|event_rental']
@functools.lru_cache(None)
def group(cat):
    for i,p in enumerate(patterns):
        if re.search(p,cat or ''):return i
    return -1
skip=re.compile(r'(^|\.)(facebook|instagram|google|linkedin|tiktok|youtube|x|twitter|wa|linktr|yelp|maps|whatsapp|bit\.ly|vk|pinterest|wikipedia|yellowpages)\.[a-z.]+$')
def add(a,h):
    i=h&4095
    a[i]=max(a[i],53-(h>>12).bit_length())
def scan(i,k):
    import pyarrow.fs as fs,pyarrow.parquet as pq,pyarrow.compute as pc
    st=fs.S3FileSystem(anonymous=True,region='us-west-2',connect_timeout=8)
    files=sorted(f.path for f in st.get_file_info(fs.FileSelector(BASE,recursive=True)) if f.path.endswith('.parquet'))
    if not files:raise ValueError('empty')
    counters=[[0,0] for _ in patterns]
    regs=[bytearray(4096) for _ in range(6)]
    total=0;cats={}
    for path in files[i::k]:
        with pq.ParquetFile(path,filesystem=st,pre_buffer=True) as pf:
            for b in pf.iter_batches(batch_size=65536,columns=['taxonomy.primary','websites','operating_status']):
                total+=len(b)
                labels=b.column('taxonomy').field('primary').to_pylist()
                status=b.column('operating_status').to_pylist()
                idx=[j for j,c in enumerate(labels) if group(c)>=0 and 'closed' not in (status[j] or '').lower()]
                if not idx:continue
                for j,urls in zip(idx,b.column('websites').take(idx).to_pylist()):
                    cat=labels[j];g=group(cat)
                    counters[g][0]+=1
                    for url in urls or []:
                        if not url:continue
                        try:
                            u=urlsplit(url if '://' in url else 'https://'+url)
                            host=(u.hostname or '').encode('idna').decode().removeprefix('www.')
                        except ValueError:continue
                        if u.scheme not in ('http','https') or not re.fullmatch(r'([a-z0-9-]+\.)+[a-z]{2,}',host) or skip.search(host):continue
                        counters[g][1]+=1;cats[cat]=cats.get(cat,0)+1
                        h=int.from_bytes(hashlib.blake2b(host.encode(),digest_size=8).digest(),'big')
                        add(regs[g],h);add(regs[5],h)
                        if g<2:add(regs[4],h)
                        break
    return dict(i=i,k=k,total=total,files=len(files),counts=counters,regs=[a.hex() for a in regs],cats=cats)
class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if time.time()>1797870600 or hashlib.sha256(self.headers.get('X-Count','').encode()).hexdigest()!='e49ea1e307ae858c29da46d6898dd88ba54142a2c98f83f2e7abcbed1dd6b6ce':return self.send_error(403)
        try:
            p=json.loads(self.rfile.read(min(150,int(self.headers['content-length']))))
            i=int(p['i']);k=int(p['k'])
            if not 0<=i<k<=128:raise ValueError('range')
            r=scan(i,k)
        except Exception as e:r=dict(error=type(e).__name__,reason=str(e)[:150])
        self.send_response(200);self.send_header('Content-type','application/json');self.end_headers();self.wfile.write(json.dumps(r).encode())
