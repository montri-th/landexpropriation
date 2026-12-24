#!/usr/bin/env python3
"""Build data/ for CityMETER · Land Expropriation.

Inputs (one folder, never committed; receipts of every file go to data/build-report.json):
  research-master.xlsx   export of the research master (tabs 01–30)
  drafts.json            the drafted survey lines, their road-aligned twins, check points and sheet placements;
                         a line placed by the directions of the roads carries `zone` (who accepted the place, how clear it was)
  maps/*.webp            the printed map of each gazette page: paper transparent, north-up, Web Mercator
  yardstick.json         results of the road test (methods compared on one yardstick)
  places.json            the subdistricts each decree names, their frames, and how far the zone stays from each

  python3 -I scripts/build-data.py --inputs <folder>

A missing value stays null; a decree without a line is listed without one; nothing is estimated here.
"""
import argparse, collections, datetime, hashlib, json, math, re, struct, sys
from pathlib import Path

ap = argparse.ArgumentParser()
ap.add_argument('--inputs', required=True)
ap.add_argument('--out', default='data')
args = ap.parse_args()
SRC, OUT = Path(args.inputs), Path(args.out)
import openpyxl

sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()
THAI = str.maketrans('๐๑๒๓๔๕๖๗๘๙', '0123456789')
wb = openpyxl.load_workbook(SRC / 'research-master.xlsx', read_only=True, data_only=True)

def tab(name):
    it = wb[name].iter_rows(values_only=True)
    head = [str(h) if h is not None else '' for h in next(it)]
    return [dict(zip(head, r)) for r in it if any(c is not None for c in r)]

T = {n: tab(n) for n in ('01_DECREES', '02_PROJECTS', '03_GEOMETRIES', '04_ADMIN_CROSSWALK', '12_GEOMETRY_QA', '14_DOCUMENT_INDEX',
                         '15_LEGAL_REVIEW', '16_GIS_REVIEW', '17_PROJECT_INTELLIGENCE', '22_HISTORICAL_INVENTORY', '23_HISTORICAL_MAP_INDEX', '26_GEOREF_SCREEN', '11_PROVINCE_COVERAGE', '08_SOURCES', '30_PILOT40_PLACEMENT')}
drafts = {d['decree']: d for d in json.loads((SRC / 'drafts.json').read_text('utf-8'))}
yard = json.loads((SRC / 'yardstick.json').read_text('utf-8'))
provinces = json.loads((OUT / 'provinces.geojson').read_text('utf-8'))
PROV = {}
for f in provinces['features']:
    p = f['properties']; PROV[p['name']] = p['code']
if len(PROV) != 77: sys.exit(f'expected 77 provinces, found {len(PROV)}')

iso = lambda v: str(v)[:10] if v not in (None, '') else None
num = lambda v: None if v in (None, '') else float(v)
integer = lambda v: None if v in (None, '') else int(float(v))
clean = lambda s: re.sub(r'\s+', ' ', str(s)).strip() if s not in (None, '') else None

# ---------- agencies: the office named as expropriation officer, under one name ----------
AGENCY = [('doh', 'กรมทางหลวง', 'Department of Highways'), ('drr', 'กรมทางหลวงชนบท', 'Department of Rural Roads'), ('rid', 'กรมชลประทาน', 'Royal Irrigation Department'),
          ('bma', 'กรุงเทพมหานคร', 'Bangkok Metropolitan Administration'), ('srt', 'การรถไฟแห่งประเทศไทย', 'State Railway of Thailand'),
          ('mrta', 'การรถไฟฟ้าขนส่งมวลชนแห่งประเทศไทย', 'Mass Rapid Transit Authority of Thailand'), ('exat', 'การทางพิเศษแห่งประเทศไทย', 'Expressway Authority of Thailand'),
          ('doa', 'กรมท่าอากาศยาน', 'Department of Airports'), ('gov', 'ผู้ว่าราชการจังหวัด', 'Provincial governor'), ('other', 'หน่วยงานอื่น', 'Other agency')]
def agency(text):
    s = clean(text)
    if not s: return None
    for key, words in (('drr', ('ทางหลวงชนบท',)), ('doh', ('กรมทางหลวง',)), ('rid', ('ชลประทาน',)), ('mrta', ('รถไฟฟ้าขนส่งมวลชน',)), ('srt', ('รถไฟแห่งประเทศไทย',)),
                       ('exat', ('ทางพิเศษแห่งประเทศไทย',)), ('doa', ('ท่าอากาศยาน',)), ('bma', ('กรุงเทพมหานคร',)), ('gov', ('ผู้ว่าราชการจังหวัด',))):
        if any(w in s for w in words): return key
    return 'other'

# ---------- what the land is for: words of the title or of the project name (a grouping for display) ----------
KIND = [('road', 'ถนน ทางหลวง สะพาน', 'Roads and bridges'), ('rail', 'รถไฟ รถไฟฟ้า', 'Railways and metro'), ('expressway', 'ทางพิเศษ ทางด่วน', 'Expressways'),
        ('water', 'ชลประทาน คลอง อ่างเก็บน้ำ', 'Irrigation, canals, reservoirs'), ('airport', 'สนามบิน', 'Airports'), ('other', 'อื่น ๆ หรือยังไม่ระบุ', 'Other or not stated')]
def kind(sector, *texts):
    m = {'road': 'road', 'rail': 'rail', 'irrigation': 'water', 'canal': 'water', 'expressway': 'expressway', 'airport': 'airport'}.get(str(sector))
    if m: return m
    s = ' '.join(t for t in texts if t)
    s = re.sub(r'(สะพาน)?(ยกระดับ|ลอย)?ข้ามทางรถไฟ|สถานีรถไฟ|ตัดกับทางรถไฟ|ทางรถไฟ(?=บริเวณ)', ' สะพาน ', s)
    for k, words in (('airport', ('สนามบิน', 'ท่าอากาศยาน')), ('expressway', ('ทางพิเศษ', 'ทางด่วน')), ('rail', ('รถไฟ',)),
                     ('water', ('ชลประทาน', 'อ่างเก็บน้ำ', 'เขื่อน', 'คลองส่งน้ำ', 'ส่งน้ำ', 'ระบายน้ำ', 'ฝาย', 'ประปา', 'คันกั้นน้ำ', 'ชลประทาน')),
                     ('road', ('ทางหลวง', 'ถนน', 'สะพาน', 'ทางเลี่ยงเมือง', 'ทางแยก', 'ซอย'))):
        if any(w in s for w in words): return k
    return 'other'

def tidy(s):
    """Arabic numerals and a space after หมายเลข, so a road number reads as one"""
    s = clean(s).translate(THAI)
    s = re.sub(r'หมายเลข(?=\d)', 'หมายเลข ', s)
    s = re.sub(r'(หมายเลข \d+)(?=[ก-๙])', r'\1 ', s)
    s = re.sub(r'(?<=[^\s(])\((?=[ก-๙])', ' (', s)
    s = re.sub(r'\)(?=[ก-๙])', ') ', s)
    if s.startswith('โครงการ'): s = re.sub(r'(?<=[^\s])(จังหวัด[ก-๙]+)$', r' \1', s)
    return re.sub(r'\s+-\s+', ' – ', s).replace('สุไหงโก – ลก', 'สุไหงโก-ลก')

def project_name(text):
    """A project's own words when the sheet states a purpose at length"""
    s = clean(text)
    if not s or s.startswith(('พระราชกฤษฎีกา', 'ให้')) or not re.search('[ก-๙]', s): return None
    m = re.search(r'สาย(สี\S+)\s*ช่วง\s*(.+)$', s)
    if m and 'รถไฟฟ้า' in s: return f'รถไฟฟ้าสาย{m.group(1)} ช่วง{m.group(2).strip()}'
    if 'รถไฟความเร็วสูง' in s:
        m = re.search(r'(ช่วง[^()]+)(\(.*\))?\s*$', s); return 'รถไฟความเร็วสูง ' + (m.group(1).strip() if m else '')
    s = re.sub(r'^(ที่ดินที่จะเวนคืนตามพระราชกฤษฎีกานี้)?\s*(มีวัตถุประสงค์)?\s*(เพื่อ)?\s*(ประโยชน์\s*(แก่|ใน|ของ)?\s*(การชลประทาน|การคมนาคม|การขนส่ง|การทหาร|ราชการ)?)?\s*(ใช้)?(ใน)?(การ)?(?=(ก่อสร้าง|สร้าง|ขยาย|ปรับปรุง|ดำเนิน))', '', s)
    m = re.search(r'ตาม(โครงการ.+)$', s)
    if m and s.startswith(('ก่อสร้าง', 'สร้าง')) and len(m.group(1)) > 12: s = m.group(1)
    return s if len(s) <= 170 else None

def shorten(s):
    """A name is read in a list: a run of subdistricts becomes its districts and provinces (the full title is kept apart)"""
    if len(s) > 110 and re.search(r'ท้องที่(ตำบล|แขวง|เขต|อำเภอ)', s):
        d = list(collections.OrderedDict.fromkeys(re.findall(r'(?:กิ่งอำเภอ|อำเภอ|(?<!แขวง)เขต(?!ต์|ที่))[ก-๙]+', s)))
        p = list(collections.OrderedDict.fromkeys(re.findall(r'จังหวัด[ก-๙]+|กรุงเทพมหานคร', s)))
        if d:
            more = f' และอีก {len(d) - 3} แห่ง' if len(d) > 3 else ''
            s = 'ท้องที่' + ' '.join(d[:3]) + more + (' ' + ' '.join(p[:3]) if p else '')
    return s if len(s) <= 200 else s[:190].rsplit(' ', 1)[0] + ' …'

def short_title(title):
    """The part of a decree's title that tells it apart (its purpose or its places)."""
    s = clean(title) or ''
    s = re.sub(r'\s*(พ\.?\s*ศ\.?|พุทธศักราช)\s*[๐-๙0-9]{4}.*$', '', s)
    s = re.sub(r'^พระราชกฤษฎีกา\s*', '', s)
    s = re.sub(r'^กำหนด(แนวทางและ)?เขต(ต์)?(หวงห้าม)?(ที่)?(ดิน|บริเวณ)?(ใน)?(บริเวณ)?(ที่(ที่)?|ซึ่ง)(จะ)?(ต้อง)?(ถูก)?เวนคืน\s*', '', s)
    s = re.sub(r'^(เพื่อ)\s*', '', s)
    s = re.sub(r'^ใน(พื้นที่บางส่วนใน)?(ท้องที่)\s*', r'\2', s)
    return s.strip() or clean(title)

docs = collections.defaultdict(list)
for r in T['14_DOCUMENT_INDEX']: docs[r['decree_id']].append(r)
proj = {r['decree_id']: r for r in T['02_PROJECTS']}
qa = {r['decree_id']: r for r in T['12_GEOMETRY_QA']}
geo = {r['decree_id']: r for r in T['03_GEOMETRIES']}
hist = {r['decree_id']: r for r in T['22_HISTORICAL_INVENTORY']}
screen = {r['decree_id']: r for r in T['26_GEOREF_SCREEN']}
legal = {r['decree_id']: r for r in T['15_LEGAL_REVIEW']}
intel = {r['decree_id']: r for r in T['17_PROJECT_INTELLIGENCE']}
placed = {r['decree_id']: r for r in T['30_PILOT40_PLACEMENT'] if r['placement_result'] == 'placed'}
places = collections.defaultdict(lambda: collections.OrderedDict())
for r in T['04_ADMIN_CROSSWALK']:
    code = PROV.get(clean(r['province_name_th']) or '')
    if not code: continue
    e = places[r['decree_id']].setdefault(code, collections.OrderedDict())
    if r['district_name_th']:
        e.setdefault(clean(r['district_name_th']), [])
        if r['subdistrict_name_th'] and clean(r['subdistrict_name_th']) not in e[clean(r['district_name_th'])]: e[clean(r['district_name_th'])].append(clean(r['subdistrict_name_th']))
for r in T['11_PROVINCE_COVERAGE']:
    code = PROV.get(clean(r['province_name_th']) or '')
    for col in ('within_term_ids', 'historical_ids'):
        for d in re.findall(r'EXD-TH-[\w-]+', str(r[col] or '')): places[d].setdefault(code, collections.OrderedDict())
link = {}
for r in T['08_SOURCES']:
    u = str(r['source_url'] or '')
    if u.startswith('https://ratchakitcha.soc.go.th/'): link[r['source_id']] = u
for r in T['23_HISTORICAL_MAP_INDEX']:
    if r['decree_id'] and str(r['gazette_url'] or '').startswith('https://ratchakitcha.soc.go.th/'): link.setdefault('D:' + r['decree_id'], r['gazette_url'])
landmark = {}
for r in T['16_GIS_REVIEW']:
    if r['value_m'] in (None, ''): continue
    landmark[r['decree_id']] = [round(float(r['value_m'])), clean(r['finding_th'])]

KINDS_DOC = {'boundary_decree': '', 'repeal': 'repeal', 'boundary_amendment': 'amend', 'rename_amendment': 'amend', 'corrigendum': 'corrigendum', 'non_spatial_context_decree': 'context', 'non_boundary_amendment': 'amend'}
# What a reader must know about one map before trusting what is printed on it.
OFF = lambda th, en: [f'พิกัดที่พิมพ์ริมกรอบคลาดจากตำแหน่งจริงราว {th}', f'The coordinates printed on its edge are about {en} off']
NOTE = {'EXD-TH-0354': ['ละติจูดที่พิมพ์บนแผนที่นี้ต่ำกว่าตำแหน่งจริงราว 10.5 ลิปดา (19.5 กม.) ตรวจกับโรงเรียนและสถานพยาบาลที่พิมพ์ไว้ 5 แห่ง',
                        'The latitudes printed on this map are about 10.5 minutes (19.5 km) too low, checked on five schools and health facilities printed on it'],
        'EXD-TH-H124480A5A2F483': ['แถบมาตราส่วนที่พิมพ์ผิดราว 2 เท่า และพิกัดริมกรอบคลาดราว 1.7 กม. จึงวางจากทางหลวง 3 กับถนนไปท่าเรือ ความกว้างเขตที่พิมพ์ไว้มากกว่ารูปราว 2 เท่า ยังไม่สรุปว่าอย่างไหนถูก',
                                   'The printed scale bar is off by about two times and the printed coordinates by about 1.7 km, so the sheet was placed on Highway 3 and the pier road. The printed widths are about twice those drawn; which is right is not settled'],
        'EXD-TH-H3687F2B7B20478': ['แถบมาตราส่วนที่พิมพ์ผิด 2 เท่า จึงใช้สเกลจากพิกัดริมกรอบ', 'The printed scale bar is off by two times; the scale comes from the printed coordinates instead'],
        'EXD-TH-H63C6C12A1EF21D': ['พิกัดที่พิมพ์ริมกรอบคลาดราว 770 ม. · แขวงจันทรเกษมที่ พ.ร.ฎ. ระบุไม่มีกรอบแยกในแหล่งขอบเขตที่ใช้ จึงตรวจไม่ได้',
                                   'The coordinates printed on its edge are about 770 m off · Chan Kasem, named in the decree, has no frame of its own in the boundary source, so it cannot be checked'],
        'EXD-TH-H72E9C1A8AF6335': OFF('870 ม.', '870 m'),
        'EXD-TH-H7EA46E8CE8D805': ['มาตราส่วนที่พิมพ์ผิดราว 5 เท่า จึงวางจากทางแยก 6 จุด คลาดไม่เกิน 68 ม.', 'The printed scale is off by about five times, so the sheet was placed on six crossings, none more than 68 m off'],
        'EXD-TH-H9B289A43AD623E': OFF('1.5 กม.', '1.5 km'),
        'EXD-TH-HC41BAF6F72833B': ['พิกัดที่พิมพ์ริมกรอบคลาดราว 1.5 กม. และถนนเดิมที่พิมพ์ห่างจากแนวเขตราว 230 ม. จึงจัดตามถนนที่สร้างแล้วในเขต',
                                   'The coordinates printed on its edge are about 1.5 km off and the older roads on it about 230 m, so it was aligned to the road since built inside the zone'],
        'EXD-TH-HCF4BD3803372FA': ['เขตเป็นแถบคันกั้นน้ำแคบ ความกว้างบนแผนที่เป็นค่าประมาณ', 'The zone is a narrow dyke strip; its width on the map is approximate'],
        'EXD-TH-HDAFDB17D285F89': ['แขวงจตุจักรที่ พ.ร.ฎ. ระบุไม่มีกรอบแยกในแหล่งขอบเขตที่ใช้ จึงตรวจไม่ได้', 'Chatuchak subdistrict, named in the decree, has no frame of its own in the boundary source, so it cannot be checked'],
        'EXD-TH-HE44B252753F591': ['กรอบตำบลโพธิ์ในแหล่งขอบเขตที่ใช้อยู่ห่าง 2.3 กม. ทั้งที่แผนที่พิมพ์ชื่อไว้ข้างเขต อีกฉบับในตำบลเดียวกันก็ห่างราว 2.2 กม. จึงต้องตรวจกรอบก่อน',
                                   'The frame of Pho subdistrict in the boundary source is 2.3 km away although the map prints its name beside the zone; another decree there is 2.2 km away too, so the frame needs checking first'],
        'EXD-TH-HF82BBDDFA1F696': ['เขตเป็นแนวคลองชลประทาน เส้นบนแผนที่คือกึ่งกลางของคลองทุกสายที่ขีดหนา ไม่ใช่ขอบเขต', 'The zone follows irrigation canals: the lines are the middle of every canal drawn thick, not its edges'],
        'EXD-TH-H50EB8340D0CB0B': OFF('770 ม.', '770 m'),
        'EXD-TH-HDD86E22E1AC197': ['แปลงเล็กมาก เส้นหนาบนแผนที่กินพื้นที่ ความกว้างที่เห็นจึงเกินความกว้างที่พิมพ์', 'A very small plot: the thick printed line takes up room, so the zone looks wider than the printed width']}
METHOD = {'mrta_linework': 'agency', 'gazette_map_manual': 'grid', 'gazette_map_manual_printed_utm_grid': 'grid', 'gazette_map_line_trace': 'grid',
          'gazette_map_osm_control': 'roads', 'gazette_image_to_osm_similarity': 'roads', 'gazette_image_to_osm_affine': 'roads'}

# ---------- decrees ----------
COLS = ['id', 'name', 'title', 'date', 'from', 'years', 'end', 'agency', 'kind', 'provinces', 'places', 'pdf', 'cite', 'doc', 'line', 'notice', 'width']
rows, seen = [], set()
order = sorted(T['01_DECREES'], key=lambda r: (iso(r['gazette_date']) or '', r['decree_id']), reverse=True)
b_rows, packs, checks = [], [], {}
line_ids = [r['decree_id'] for r in order if r['decree_id'] in drafts]
pack_of = {}

def enc(points, f=1e6):
    out, px, py = [], 0, 0
    for lng, lat in points:
        y, x = round(lat * f), round(lng * f)
        for d in (y - py, x - px):
            v = ~(d << 1) if d < 0 else d << 1
            while v >= 0x20:
                out.append(chr((0x20 | (v & 0x1f)) + 63)); v >>= 5
            out.append(chr(v + 63))
        py, px = y, x
    return ''.join(out)

def ring_area(r):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:])) / 2

def label_point(polys, lines):
    """a point on the longest edge of the largest part: always on the line, never inside someone's land"""
    parts = [p[0] for p in polys] or lines
    r = max(parts, key=lambda p: max(math.hypot(a[0] - b[0], a[1] - b[1]) for a, b in zip(p, p[1:])))
    total = sum(math.hypot(a[0] - b[0], a[1] - b[1]) for a, b in zip(r, r[1:])); half = total / 4; run = 0
    for a, b in zip(r, r[1:]):
        d = math.hypot(a[0] - b[0], a[1] - b[1])
        if run + d >= half and d:
            t = (half - run) / d; return [round(a[0] + (b[0] - a[0]) * t, 6), round(a[1] + (b[1] - a[1]) * t, 6)]
        run += d
    return [round(r[0][0], 6), round(r[0][1], 6)]

def inside(pt, geom):
    x, y = pt
    for poly in ([geom['coordinates']] if geom['type'] == 'Polygon' else geom['coordinates']):
        hit = False
        for ring in poly:
            for (x1, y1), (x2, y2) in zip([c[:2] for c in ring], [c[:2] for c in ring[1:]]):
                if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: hit = not hit
        if hit: return True
    return False
# a title that names only a road: the province its line lies in (a display join, marked in `where`)
by_line = set()
for d, g in drafts.items():
    if places[d]: continue
    best = g['twin'] or g
    for part in ([p[0] for p in best['polys']] or best['lines']):
        for pt in part[:: max(1, len(part) // 12)]:
            for f in provinces['features']:
                if inside(pt, f['geometry']): places[d].setdefault(f['properties']['code'], collections.OrderedDict()); by_line.add(d)

# map pictures, packed by province so a neighbour is already here
home = {}
for r in order:
    codes = list(places[r['decree_id']])
    home[r['decree_id']] = codes[0] if codes else 'ZZZ'
files = sorted(((home[d], d, i, s) for d in line_ids for i, s in enumerate(drafts[d]['sheets'])), key=lambda v: (v[0], v[1], v[2]))
LIMIT = 620_000
buf, blobs = [], []
def flush():
    global buf
    if buf: blobs.append(b''.join(buf)); buf = []
where = {}
last = None
for prov, d, i, s in files:
    data = (SRC / 'maps' / s['file']).read_bytes()
    if sum(map(len, buf)) + len(data) > LIMIT and (last != d or sum(map(len, buf)) > LIMIT * 1.6): flush()
    where[(d, i)] = (len(blobs), sum(map(len, buf)), len(data)); buf.append(data); last = d
flush()
(OUT / 'maps').mkdir(parents=True, exist_ok=True)
for old in (OUT / 'maps').glob('*.bin'): old.unlink()
for n, b in enumerate(blobs): (OUT / 'maps' / f'{n:02d}.bin').write_bytes(b)

for r in order:
    d = r['decree_id']
    if d in seen: sys.exit(f'duplicate decree {d}')
    seen.add(d)
    q, p, h = qa.get(d), proj.get(d) or {}, hist.get(d)
    main = next((x for x in docs[d] if x['kind'] != 'urgent_notice'), None)
    notice = [[iso(x['published_on']), x['gazette_url']] for x in docs[d] if x['kind'] == 'urgent_notice']
    name = (project_name(q['project_th']) if q else None) or project_name(r['purpose_th']) or project_name(p.get('name_th')) or project_name(short_title(r['title_th'])) or short_title(r['title_th'])
    if 'รถไฟความเร็วสูง' in (r['title_th'] or ''): name = 'รถไฟความเร็วสูง ช่วงกรุงเทพมหานคร – นครราชสีมา' if 'ระยะที่' in r['title_th'] else name
    name = shorten(tidy(name))
    book, part, page = [clean((main or {}).get(k)) or clean((h or {}).get(j)) for k, j in (('book', 'gazette_volume'), ('part', 'gazette_part'), ('first_page', 'gazette_first_page'))]
    cite = ' '.join(t for t in (f'เล่ม {book}' if book else '', f'ตอนที่ {part}' if part else '', f'หน้า {page}' if page else '') if t).translate(THAI).replace('.0 ', ' ').removesuffix('.0') or None
    w = [num(r['width_min_m']), num(r['width_max_m'])]
    place = {c: [[k, v] if v else [k] for k, v in e.items()] for c, e in places[d].items()}
    line = None
    if d in drafts:
        g = drafts[d]; z = g.get('zone'); m = 'bearing' if z else METHOD[q['method']]; s26 = {} if z else screen.get(d) or {}; rg = geo.get(d) or {}
        if bool(z) != (d in placed): sys.exit(f'{d}: the research master and the drafts disagree about its placement')
        twin = g['twin']
        def pack(o): return {'a': [[enc(ring) for ring in poly] for poly in o['polys']], 'l': [enc(l) for l in o['lines']]}
        pts = [c for poly in g['polys'] for ring in poly for c in ring] + [c for l in g['lines'] for c in l]
        both = pts + ([c for poly in twin['polys'] for ring in poly for c in ring] + [c for l in twin['lines'] for c in l] if twin else [])
        sheets = []
        for i, s in enumerate(g['sheets']):
            k = where[(d, i)]
            sheets.append([s['page'] or integer(str(q['pdf_page']).split('–')[0]), *k, s['size'][0], s['size'][1], s['mpp'], [c for xy in s['corners'] for c in xy],
                           [c for xy in s['aligned'] for c in xy] if s['aligned'] else None, s['level'], s['read'], s['east'], s['north']])
        reads = [s['read'] for s in g['sheets'] if s['read'] is not None]
        line = len(b_rows)
        b_rows.append({
            'id': d, 'method': m, 'how': 'road_directions' if z else q['method'], 'draft': pack(g), 'aligned': pack(twin) if twin else None,
            'box': [round(min(c[0] for c in both), 6), round(min(c[1] for c in both), 6), round(max(c[0] for c in both), 6), round(max(c[1] for c in both), 6)],
            'at': label_point(g['polys'], g['lines']), 'at2': label_point(twin['polys'], twin['lines']) if twin else None,
            'read': max(reads) if reads else None, 'readable': len(reads), 'sheets': sheets, 'moved': round(g['moved']) if g['moved'] is not None else None,
            'closed': bool(g['polys']), 'parts': len(g['polys']) + len(g['lines']),
            'checks': [integer(s26.get('reference_check_count')), round(num(s26.get('check_rmse_m')), 1) if s26.get('check_rmse_m') not in (None, '') else None,
                       round(num(s26.get('check_max_m')), 1) if s26.get('check_max_m') not in (None, '') else None],
            'gridfit': round(num(rg['rmse_m']), 1) if m == 'grid' and rg['rmse_m'] not in (None, '') else None,
            'note': NOTE.get(d), 'landmark': landmark.get(d) if m in ('agency', 'grid') else None, 'state': 'placed' if z else q['qa_disposition'], 'pdf': str(placed[d]['map_pages'] if z else q['pdf_page']),
            # placed by road directions: who accepted the place, how many times clearer it was than the next one, and how far today's road in the zone lies from its middle after the fit
            'zone': z and {'by': z['by'], 'lead': z['lead'], 'after': z['after'], 'used': int(z['used'])},
            'partial': int(s26.get('native_geometry_status') == 'draft_map_native_partial_stroke'),
        })
        if g['controls']:
            checks[d] = [[round(c[0], 6), round(c[1], 6), round(c[2], 6), round(c[3], 6), c[4], c[5], clean(c[6])] for c in g['controls']]
    rows.append([d, name, clean(r['title_th']) if clean(r['title_th']) != name else None, iso(r['gazette_date']), iso(r['effective_from']), integer(r['term_years']), iso(r['anniversary_screen_date']),
                 agency(r['agency_th']), kind(p.get('sector'), name, r['title_th']), list(place), place, (main or {}).get('gazette_url') or link.get(r['source_id']) or link.get('D:' + d), cite,
                 KINDS_DOC.get((h or {}).get('instrument_kind'), ''), line, notice or None, w if any(v is not None for v in w) else None])

# ---------- the subdistricts a decree names: how far its zone stays from each (0 = enters it) ----------
P = json.loads((SRC / 'places.json').read_text('utf-8')); REACH = P['meta']['reach']
unit_at, units, place_rows = {}, [], {}
for b in b_rows:
    v = P['rows'].get(b['id'])
    b['named'] = [len(v), sum(x[1] <= REACH for x in v), None if v[0][2] is None else sum(x[2] <= REACH for x in v)] if v else None
    if (v and v[0][2] is None) == (b['aligned'] is not None) and v: sys.exit(f"{b['id']}: subdistricts and versions disagree")
    if not v: continue
    for code, _, _ in v:
        if code not in unit_at:
            u = P['units'][code]; unit_at[code] = len(units); units.append([code, u['name'], u['district'], u['at'], [enc(r, 1e5) for r in u['rings']]])
    place_rows[b['id']] = [[unit_at[c], a, z] for c, a, z in v]
def reach(keep, i): v = [b['named'] for b in b_rows if b['named'] and keep(b)]; return {'n': len(v), 'all': sum(x[i] == x[0] for x in v)}
yard['places'] = {'grid': reach(lambda b: b['method'] == 'grid', 1), 'aligned': reach(lambda b: b['method'] == 'grid' and b['aligned'], 2), 'roads': reach(lambda b: b['method'] == 'roads', 1), 'bearing': reach(lambda b: b['method'] == 'bearing', 1), 'agency': reach(lambda b: b['method'] == 'agency', 1),
                  'best': {'n': len(place_rows), 'short': sum((b['named'][1] if b['named'][2] is None else b['named'][2]) < b['named'][0] for b in b_rows if b['named'])}, 'reachM': REACH}

if len(rows) != 1817: sys.exit(f'expected 1,817 decrees, found {len(rows)}')
if len(b_rows) != 277: sys.exit(f'expected 277 drafted lines, found {len(b_rows)}')

# ---------- the 26 decrees whose term is reviewed by hand ----------
review = {}
for d, r in legal.items():
    i = intel.get(d) or {}
    review[d] = {'news': i.get('source_url') if str(i.get('source_url') or '').startswith('https://') else None, 'newsDate': clean(i.get('period')), 'reviewed': iso(r['reviewed_on'])}

# ---------- decrees a year ----------
FIRST, LAST = 1935, 2026
per = collections.defaultdict(collections.Counter)
for r in rows:
    y = int(r[3][:4]); per['TH'][y] += 1
    for c in r[9]: per[c][y] += 1
def series(at): return [[str(y), per[at][y], 'measured' if per[at][y] else 'measured_zero'] for y in range(FIRST, LAST + 1)]
MASTER_SHA = sha(SRC / 'research-master.xlsx')
trend = {
    'schema': 'citymeter-trend/1',
    'measure': {'id': 'expropriation-decrees', 'th': 'พ.ร.ฎ. กำหนดเขตที่ดินที่จะเวนคืนที่ประกาศ', 'en': 'Royal decrees setting land to be expropriated', 'unit': 'ฉบับ', 'unitEn': 'decrees', 'denominator': None, 'kind': 'S1', 'additive': False, 'stock': False},
    'source': {'name': 'ราชกิจจานุเบกษา · ทะเบียนวิจัย CityMETER Land Expropriation', 'url': 'https://ratchakitcha.soc.go.th/', 'file': 'CityMETER Land Expropriation research master · tab 01_DECREES', 'retrievedAt': '2026-12-23T15:50+07:00', 'sha256': MASTER_SHA,
               'rights': 'พระราชกฤษฎีกาที่ประกาศในราชกิจจานุเบกษา'},
    'time': {'mode': 'YEAR', 'grain': 'year', 'start': str(FIRST), 'end': str(LAST), 'preliminaryFrom': str(LAST), 'calendar': 'gregorian'},
    'boundary': {'level': 'province', 'version': 'จังหวัดที่ชื่อฉบับกล่าวถึง (รหัสจังหวัดปัจจุบัน)'},
    'segments': [{'id': 'index', 'from': str(FIRST), 'to': str(LAST), 'definition': 'นับฉบับตามวันที่ประกาศในราชกิจจานุเบกษา เท่าที่พบในดัชนีถึง 18 ธ.ค. 2569 หนึ่งฉบับอาจกล่าวถึงหลายจังหวัด',
                  'definitionEn': 'decrees by date of publication in the Royal Gazette, as found in the index to 18 Dec 2026; one decree may name several provinces'}],
    'areas': {at: series(at) for at in ['TH'] + sorted(c for c in per if c != 'TH')},
    'parents': {c: 'TH' for c in sorted(per) if c != 'TH'},
    'display': {'chart': 'bars', 'transform': 'none', 'scale': 'landometer-series-10-v8', 'question': 'แต่ละปีมี พ.ร.ฎ. กำหนดเขตเวนคืนประกาศกี่ฉบับ', 'questionEn': 'How many expropriation decrees were published each year', 'table': True},
    'direction': {'rule': 'none', 'flatPct': 2},
    'notes': ['ปี 2569 นับถึงวันที่ 18 ธ.ค.'],
}
(OUT / 'trend').mkdir(exist_ok=True)
(OUT / 'trend' / 'expropriation-decrees.json').write_text(json.dumps(trend, ensure_ascii=False, separators=(',', ':')) + '\n', 'utf-8')

mapped = [r for r in rows if r[14] is not None]
main_doc = {
    'meta': {
        'schema': 'citymeter-landexpropriation/1', 'asOf': '2026-12-19', 'indexThrough': '2026-12-18', 'builtFrom': {'file': 'research-master.xlsx', 'sha256': MASTER_SHA, 'modified': '2026-12-24T03:03+07:00'},
        'counts': {'decrees': len(rows), 'lines': len(b_rows), 'areas': sum(b['closed'] for b in b_rows), 'sheets': sum(len(b['sheets']) for b in b_rows), 'aligned': sum(b['aligned'] is not None for b in b_rows), 'partial': sum(b['partial'] for b in b_rows),
                   'withTerm': sum(r[6] is not None for r in rows), 'provinces': len({c for r in rows for c in r[9]}), 'firstYear': min(r[3] for r in rows)[:4]},
        'yardstick': yard,
        'sources': [
            {'id': 'gazette', 'th': 'ราชกิจจานุเบกษา สำนักเลขาธิการคณะรัฐมนตรี', 'en': 'Royal Gazette, Secretariat of the Cabinet', 'url': 'https://ratchakitcha.soc.go.th/', 'use': 'ตัวบทและแผนที่ท้าย พ.ร.ฎ.', 'checked': '2026-12-23'},
            {'id': 'master', 'th': 'ทะเบียนวิจัย CityMETER Land Expropriation', 'en': 'CityMETER Land Expropriation research master', 'url': None, 'use': 'รายการฉบับ วันที่ อายุ หน่วยงาน พื้นที่ และเส้นร่าง', 'checked': '2026-12-24'},
            {'id': 'mrta', 'th': 'การรถไฟฟ้าขนส่งมวลชนแห่งประเทศไทย', 'en': 'Mass Rapid Transit Authority of Thailand', 'url': 'https://prd.mrta.co.th/', 'use': 'แนวเขตของ 7 ฉบับที่ รฟม. เผยแพร่เป็นเส้น', 'checked': '2026-12-19'},
            {'id': 'roads', 'th': 'แนวถนนอ้างอิง: กรมทางหลวง กรมทางหลวงชนบท การทางพิเศษฯ กทม. และ OpenStreetMap', 'en': 'Reference roads: DOH, DRR, EXAT, BMA and OpenStreetMap', 'url': 'https://montri-th.github.io/road/', 'use': 'วัดและจัดตำแหน่งแผนที่', 'checked': '2026-12-06'},
            {'id': 'provinces', 'th': 'OpenGISData-Thailand (CC BY 4.0)', 'en': 'OpenGISData-Thailand (CC BY 4.0)', 'url': 'https://github.com/chingchai/OpenGISData-Thailand', 'use': 'กรอบจังหวัด แขวง และตำบล', 'checked': P['meta']['read']},
        ],
    },
    'agencies': [{'id': a, 'th': b, 'en': c} for a, b, c in AGENCY], 'kinds': [{'id': a, 'th': b, 'en': c} for a, b, c in KIND],
    'cols': COLS, 'rows': rows, 'provinceFromLine': sorted(by_line), 'review': review,
}
def dump(path, obj): (OUT / path).write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + '\n', 'utf-8')
dump('landexpropriation.json', main_doc)
dump('boundaries.json', {'meta': {'schema': 'citymeter-landexpropriation-lines/1', 'precision': 6, 'packs': len(blobs), 'sheet': ['page', 'pack', 'offset', 'length', 'width', 'height', 'mPerPx', 'corners', 'alignedCorners', 'evidence', 'readM', 'eastM', 'northM']}, 'rows': b_rows})
dump('places.json', {'meta': {'schema': 'citymeter-landexpropriation-places/1', 'precision': 5, 'unit': ['code', 'name', 'district', 'label', 'rings'], 'row': ['unit', 'draftM', 'alignedM'], 'reachM': REACH,
                              'source': P['meta']['source'], 'url': P['meta']['url'], 'license': P['meta']['license'], 'credit': P['meta']['credit'], 'sha256': P['meta']['sha256'], 'read': P['meta']['read']}, 'units': units, 'rows': place_rows})
dump('checks.json', {'meta': {'schema': 'citymeter-landexpropriation-checks/1', 'cols': ['lng', 'lat', 'lngOnDraft', 'latOnDraft', 'held', 'metres', 'what']}, 'rows': checks})

report = {
    'schema': 'citymeter-build-report/1', 'inputs': [{'file': p.name, 'bytes': p.stat().st_size, 'sha256': sha(p)} for p in (SRC / 'research-master.xlsx', SRC / 'drafts.json', SRC / 'yardstick.json', SRC / 'places.json')]
    + [{'file': 'maps/', 'files': len(files), 'bytes': sum(where[k][2] for k in where), 'sha256': hashlib.sha256(b''.join(blobs)).hexdigest()}],
    'rows': {n: len(v) for n, v in T.items()}, 'counts': main_doc['meta']['counts'],
    'methods': dict(collections.Counter(b['method'] for b in b_rows)), 'kinds': dict(collections.Counter(r[8] for r in rows)), 'agencies': {str(k): v for k, v in collections.Counter(r[7] for r in rows).items()},
    'withoutProvince': sum(not r[9] for r in rows), 'provinceFromLine': len(by_line), 'withoutPdf': sum(not r[11] for r in rows), 'packs': [len(b) for b in blobs],
}
dump('build-report.json', report)

# ---------- public-file guard ----------
BAD = re.compile(r'docs\.google\.com|drive\.google\.com|googleusercontent|chatgpt|libfile_|/home/|/mnt/|/Users/|/d/1[\w-]{20,}|\b1[A-Za-z0-9_-]{32,43}\b')
for p in OUT.rglob('*.json'):
    m = BAD.search(re.sub(r'[0-9a-f]{64}', '', p.read_text('utf-8')) if p.name != 'boundaries.json' else '')
    if m: sys.exit(f'{p.name}: private reference {m.group(0)[:40]!r}')
print(json.dumps({**report['counts'], 'packs': len(blobs), 'mb': round(sum(map(len, blobs)) / 1e6, 1), 'methods': report['methods'], 'kinds': report['kinds'], 'agencies': report['agencies'], 'noProvince': report['withoutProvince'], 'noPdf': report['withoutPdf']}, ensure_ascii=False))
