#!/usr/bin/env python3
"""Add drafted lines to data/ without building the printed maps again (release 0.5.0).

build-data.py makes data/ from the research master, the drafts and the pictures of the gazette's maps. This script takes the
data/ of a release as its base and adds zones that were placed afterwards. Their printed maps are not laid under them yet, so
such a line has no sheet: the page says so and opens the gazette at the page of the map.

Inputs (one folder, never committed; receipts go to data/build-report.json):
  base/                  data/ of the release the lines are added to (0.4.10)
  lines.geojson          the placed zones, WGS 84
  placement.csv          one row per decree: how the place was found and what was measured
  evidence.json          per decree of the list: the kinds of evidence that agree, and the reasons to look at it first
  outline-changes.json   the decrees whose outline was completed or corrected by hand
  research-master.xlsx   tabs 01 (purpose the decree states), 04 (subdistricts it names) and 31 (road along the zone, by year)
and the family's subdistrict outlines (`citymeter-subdistricts/1`, --subdistricts).

  python3 -I scripts/add-lines.py --inputs <folder> --subdistricts <folder> [--check]

Rules kept here:
  only a zone with no reason to be looked at first is added; the others stay a list for a person;
  where an outline was completed by hand, its road reading may be older than the change: it is left out and marked `stale`;
  a distance to a road is kept only where the zone is narrow enough (600 m) for a road in it to say something;
  a wide zone carries a margin of its own, from the size of a dot on its map: twelve pairs of decrees that repeat a
  wide zone, each placed on its own, differ at the edge by 148 m as a median and 658 m at most, and the margin covers ten
  of them (narrow zones, seventeen pairs: 9 m and 33 m);
  a missing value stays null. Existing lines, sheets and check points are carried over unchanged;
  a decree whose title does not say what the land is for takes its kind from the road class the register gives its zone, or
  from the purpose the register read in the decree, by the words build-data.py uses. What neither says stays “not stated”.
"""
import argparse, collections, csv, hashlib, json, math, re, statistics, sys
from pathlib import Path

ap = argparse.ArgumentParser()
ap.add_argument('--inputs', required=True)
ap.add_argument('--subdistricts', required=True)
ap.add_argument('--out', default='data')
ap.add_argument('--built-on', default='2026-12-30')
ap.add_argument('--check', action='store_true', help='build in memory and compare every byte with data/')
args = ap.parse_args()
SRC, OUT, BASE = Path(args.inputs), Path(args.out), Path(args.inputs) / 'base'
import openpyxl
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box, shape
from shapely.ops import nearest_points, unary_union
from shapely.strtree import STRtree

METHOD, NARROW_M, REACH_M = 'match', 600, 500
DRAWN = .0003      # frames are drawn simplified by about 30 m; distances are measured on the full outline
PIXELS, LEAST_M, MOST_M = 8, 100, 700     # how far the edge of a wide zone may be off: so many dots of the printed map, between these
YEARS = list(range(2014, 2027))
sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()
base = lambda n: json.loads((BASE / n).read_text('utf-8'))
num = lambda v: None if v in (None, '') else float(v)
def need(ok, why):
    if not ok: sys.exit(f'STOP: {why}')

def encode(points, precision):
    """Google encoded polyline of [lng, lat] points, (lat, lng) order."""
    out, last, f = [], [0, 0], 10 ** precision
    for lng, lat in points:
        for k, v in enumerate((round(lat * f), round(lng * f))):
            d = v - last[k]; last[k] = v; d = ~(d << 1) if d < 0 else d << 1
            while d >= 0x20: out.append(chr((0x20 | (d & 0x1f)) + 63)); d >>= 5
            out.append(chr(d + 63))
    return ''.join(out)

def decode(s, precision):
    out, i, a, f = [], 0, [0, 0], 10 ** precision
    while i < len(s):
        for k in (0, 1):
            shift = v = 0
            while True:
                b = ord(s[i]) - 63; i += 1; v |= (b & 0x1f) << shift; shift += 5
                if b < 0x20: break
            a[k] += ~(v >> 1) if v & 1 else v >> 1
        out.append((a[1] / f, a[0] / f))
    return out

main, bounds, ahead, places, report = (base(n) for n in ('landexpropriation.json', 'boundaries.json', 'ahead.json', 'places.json', 'build-report.json'))
highways, districts = base('highways.json')['rows'], base('districts.json')['rows']
need(len(bounds['rows']) == main['meta']['counts']['lines'] == 277, 'the base is not the release these lines were checked against')
col = {c: i for i, c in enumerate(main['cols'])}
at = {r[0]: i for i, r in enumerate(main['rows'])}

# ---------- which zones: placed, and with no reason to be looked at first ----------
features = {f['properties']['decree_id']: f for f in json.loads((SRC / 'lines.geojson').read_text('utf-8'))['features']}
rows = [r for r in csv.DictReader((SRC / 'placement.csv').open(encoding='utf-8-sig')) if r['placement_result'] == 'placed']
evidence = json.loads((SRC / 'evidence.json').read_text('utf-8'))
changed = set(json.loads((SRC / 'outline-changes.json').read_text('utf-8')))
rows = [r for r in rows if not evidence[r['list_no']]['look']]
have = {b['id'] for b in bounds['rows']}
need(all(r['decree_id'] in at and r['decree_id'] in features and r['decree_id'] not in have for r in rows), 'a zone names a decree that is unknown or already drawn')
need(all(r['outline'] == 'whole' and len(set(evidence[r['list_no']]['evidence']) - {'junctions2'}) + ('junctions2' in evidence[r['list_no']]['evidence']) >= 2 for r in rows), 'a zone rests on one kind of evidence or on part of its outline')

wb = openpyxl.load_workbook(SRC / 'research-master.xlsx', read_only=True, data_only=True)
def tab(name):
    it = wb[name].iter_rows(values_only=True); head = [str(h) if h is not None else '' for h in next(it)]
    return [dict(zip(head, r)) for r in it if any(c is not None for c in r)]
named = collections.defaultdict(list)
for r in tab('04_ADMIN_CROSSWALK'):
    code = str(r.get('dopa_code') or '').split('.')[0]
    if len(code) == 6 and code not in named[r['decree_id']]: named[r['decree_id']].append(code)
share = {r['decree_id']: r for r in tab('31_ROAD_SHARE_BY_YEAR')}
purpose = {r['decree_id']: str(r['purpose_th'] or '') for r in tab('01_DECREES')}

# ---------- the project's name and what the land is for, where the title does not say ----------
# Titles that name only the place, where the decree's purpose names the project.
NAMES = {
    'EXD-TH-HA0A3E51AB7F487': 'โครงการคลองระบายน้ำคลองลำเลียง จังหวัดตรัง',
    'EXD-TH-HB9099F6160C2C7': 'โครงการระบบผันน้ำคลองตาไหลพร้อมอาคารประกอบ',
    'EXD-TH-HF659774A7AF4AA': 'โครงการพัฒนากุดจับ–กุดหมากเห็บ',
    'EXD-TH-H71E823A8514E78': 'ทางหลวงชนบทเชื่อมทางหลวงหมายเลข 323 (ตอนเลี่ยงเมือง) กับถนนแสงชูโตซอย 54 และทางหลวงหมายเลข 3305',
    'EXD-TH-HAC7EB04D033416': 'โครงการผังเมืองรวมเมืองนครสวรรค์',
}
for decree, name in NAMES.items(): need(main['rows'][at[decree]][col['name']].startswith('ท้องที่') and purpose[decree], f'{decree}: has a name of its own')
# Titles that end with the project in brackets, “(เพื่อก่อสร้างโครงการ…)”; two misprints of the gazette's index are set right in the name only.
for r in main['rows']:
    m = re.search(r'\(เพื่อ(.+?)\)?$', r[col['title']] or '')
    if r[col['name']].startswith('ท้องที่') and m and len(m[1]) <= 110 and 'ดังกล่าว' not in m[1]: NAMES[r[0]] = m[1].strip().replace('ประฃัน', 'ประชัน').replace('เก็บนำ', 'เก็บน้ำ')
for decree, name in NAMES.items(): main['rows'][at[decree]][col['name']] = name

WORDS = (('airport', ('สนามบิน', 'ท่าอากาศยาน')), ('expressway', ('ทางพิเศษ', 'ทางด่วน')), ('rail', ('รถไฟ',)),
         ('water', ('ชลประทาน', 'อ่างเก็บน้ำ', 'เขื่อน', 'คลองส่งน้ำ', 'ส่งน้ำ', 'ระบายน้ำ', 'ฝาย', 'ประปา', 'คันกั้นน้ำ', 'ขุดคลอง')),
         ('road', ('ทางหลวง', 'ถนน', 'สะพาน', 'ทางเลี่ยงเมือง', 'ทางแยก', 'ซอย')))
def kind_of(decree):
    if decree in share: return 'expressway' if share[decree]['road_class'] == 'expressway' else 'road'
    s = re.sub(r'(สะพาน)?(ยกระดับ|ลอย)?ข้ามทางรถไฟ|สถานีรถไฟ|ตัดกับทางรถไฟ|ทางรถไฟ(?=บริเวณ)', ' สะพาน ', purpose.get(decree, '') + ' ' + NAMES.get(decree, ''))
    return next((k for k, words in WORDS if any(w in s for w in words)), 'other')
told = 0
for r in main['rows']:
    if r[col['kind']] == 'other' and kind_of(r[0]) != 'other': r[col['kind']] = kind_of(r[0]); told += 1

# ---------- the family's subdistrict outlines ----------
SUB = {}
for p in sorted(Path(args.subdistricts).glob('*.json')):
    d = json.loads(p.read_text('utf-8')); need(d.get('schema') == 'citymeter-subdistricts/1', f'{p.name}: not a subdistrict file')
    district = {x[0]: x[1] for x in d['districts']}
    for s in d['units']: SUB[s[0]] = (s, district.get(s[0][:4]), d)
def outline(code):
    """Outer and inner rings of a subdistrict as [lng, lat] lists: whole numbers of 0.00001 degree, each point a step from the last."""
    def ring(q):
        x = y = 0; out = []
        for i in range(0, len(q), 2): x += q[i]; y += q[i + 1]; out.append((x / 1e5, y / 1e5))
        return out if out[0] == out[-1] else out + [out[0]]
    return [[ring(q) for q in poly] for poly in SUB[code][0][6]]

def plane(lat):
    k = math.cos(math.radians(lat)) * 111320
    return k, (lambda pts: [(x * k, y * 110574) for x, y in pts])
def solid(polys, m): return unary_union([Polygon(m(p[0]), [m(h) for h in p[1:] if len(h) > 3]).buffer(0) for p in polys if len(p[0]) > 3])

lines_tree, owner = [], []
for i, h in enumerate(highways):
    for s in h[6]: lines_tree.append(LineString(decode(s, 4))); owner.append(i)
tree = STRtree(lines_tree)
def highways_of(body, pts, k, m):
    """The counted highways a zone meets (within 120 m), else the nearest two within 5 km: the rule of build-ahead.py."""
    x0, y0, x1, y1 = min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts); hit = {}
    for j in tree.query(box(x0 - .05, y0 - .05, x1 + .05, y1 + .05)):
        g = LineString(m(lines_tree[j].coords)); d = body.distance(g)
        if d > 5000: continue
        if d <= 120:
            inside = g.intersection(body.buffer(120)); c = inside.interpolate(.5, normalized=True) if inside.geom_type == 'LineString' and inside.length else inside.representative_point(); d = 0
        else: c = nearest_points(g, body)[0]
        i = owner[j]
        if i not in hit or d < hit[i][0]: hit[i] = (d, c.x / k, c.y / 110574)
    touch = sorted((v for v in hit.items() if v[1][0] == 0), key=lambda v: -highways[v[0]][5][8])[:4]
    near = sorted((v for v in hit.items() if v[1][0] > 0), key=lambda v: v[1][0])[:2] if len(touch) < 2 else []
    return [[i, round(v[0]), round(v[1], 5), round(v[2], 5)] for i, v in touch + near]

def road_row(r, decree):
    """What the yearly maps showed along the zone (tab 31), or that it has to be measured again."""
    z = share.get(decree)
    if not z: return {}
    title = main['rows'][at[decree]][col['name']] or ''
    work = z['work'] or ('new' if title.startswith('สร้างสะพาน') else None)
    if not work: return {}
    out = {'work': work, 'type': z['road_class']}
    if r['list_no'] in changed: return {**out, 'stale': 1}
    seen = [round(z[f'road_pct_{y}'] or 0) for y in YEARS]; out['today'] = round((z['road_pct_now'] or 0) / 100, 2)
    if seen[-1] >= 60:
        i = len(seen) - 1
        while i and seen[i - 1] >= 60: i -= 1
        out['first'] = 0 if YEARS[i] <= 2015 else YEARS[i]
    out['seen'] = seen
    if (z['building_pct_2026'] or 0) >= 30: out['build'] = round(z['building_pct_2026'] / 100, 2)
    return out

# Short names of the roads still to come among the added zones, from the purpose and the places their decrees state.
LABELS = {
    'EXD-TH-HE9DB1D80966121': ['เชื่อม ทล.3–ทล.318 ตราด', 'Trat link, Hwy 3–318'],
    'EXD-TH-H36B3E3AC84F2C5': ['เชื่อม ทล.348–ทล.3446 อรัญประเทศ', 'Aranyaprathet link, Hwy 348–3446'],
    'EXD-TH-H75C5AD07BE675A': ['ทางต่างระดับข้าม ทล.32 มโนรมย์', 'Manorom interchange over Hwy 32'],
    'EXD-TH-H36235446DF3A73': ['เชื่อมท่าข้าวเปลือก–ทล.1 เชียงราย', 'Chiang Rai link, Tha Khao Plueak–Hwy 1'],
    'EXD-TH-H5ECCC78EC453BC': ['ถนนผังเมืองฉะเชิงเทรา สาย ง1 ง2', 'Chachoengsao town-plan roads'],
    'EXD-TH-H6B7FDD628A55C2': ['เชื่อมวันยาว–ทล.3 ขลุง', 'Khlung link, Wan Yao–Hwy 3'],
}
NOTES = {'pages': ['พ.ร.ฎ. มีแผนที่หลายหน้า เส้นนี้มาจากหน้าเดียว', 'The decree has several map pages; this line comes from one of them']}
code_of = collections.defaultdict(list)
for d in districts:
    for i in d[4]: code_of[i].append([d[0], d[1], d[2], d[3]])
unit_at = {u[0]: i for i, u in enumerate(places['units'])}
used = [h[0] for h in ahead['highways']]
road_rows = {k: [[used[r[0]], *r[1:]] for r in v['roads']] for k, v in ahead['rows'].items()}
new, dots = [], []
for r in rows:
    decree = r['decree_id']; g = features[decree]['geometry']; closed = g['type'] == 'MultiPolygon'
    polys = [[[tuple(c[:2]) for c in ring] for ring in poly] for poly in g['coordinates']] if closed else []
    opens = [] if closed else [[tuple(c[:2]) for c in path] for path in g['coordinates']]
    pts = [p for poly in polys for ring in poly for p in ring] + [p for path in opens for p in path]
    k, m = plane(sum(p[1] for p in pts) / len(pts))
    body = solid(polys, m) if closed else unary_union([LineString(m(p)) for p in opens])
    centre = Point(m([(float(r['center_lon']), float(r['center_lat']))])[0])
    if not (closed and body.contains(centre)): centre = body.representative_point() if closed else nearest_points(body, centre)[0]
    wide = num(r['width_mid_m']); before, after = num(r['own_road_off_before_m']), num(r['own_road_off_m'])
    read = round(before) if before is not None and wide is not None and wide <= NARROW_M else None
    codes = [c for c in named.get(decree, []) if c in SUB]; spots = []
    for c in codes:
        rings = outline(c); d = body.distance(solid(rings, m)); spots.append((c, 0 if d < 1 else round(d)))
        if c not in unit_at:
            s, district, _ = SUB[c]; area = MultiPolygon([Polygon(p[0], p[1:]) for p in rings]).buffer(0); label = area.representative_point()
            light = area.simplify(DRAWN); frame = [r.coords for q in getattr(light, 'geoms', [light]) for r in (q.exterior, *q.interiors)]
            unit_at[c] = len(places['units']); places['units'].append([c, s[1], district, [round(label.x, 5), round(label.y, 5)], [encode(ring, 5) for ring in frame], 1])
    margin = None if closed and wide is not None and wide <= NARROW_M or not closed else min(MOST_M, max(LEAST_M, round(PIXELS * num(r['scale_m_per_px']))))
    # “the places the decree names” is counted on the outlines this page draws, so the panel never contradicts itself
    agrees = set(evidence[r['list_no']]['evidence']) - {'named'} | ({'named'} if spots and all(d <= REACH_M for _, d in spots) else set())
    need(len(agrees) >= 2, f'{decree}: one kind of evidence')
    seen = [e for e in ('road', 'names', 'tambon', 'degrees', 'water', 'junctions', 'named', 'twin', 'margin') if e in agrees]
    by = {'program': 'program', 'eye': 'look', 'named_junctions': 'junctions'}[r['accepted_by']]
    main['rows'][at[decree]][col['line']] = len(bounds['rows']) + len(new)
    new.append({'id': decree, 'method': METHOD, 'how': 'roads_rivers_names_grid', 'draft': {'a': [[encode(ring, 6) for ring in poly] for poly in polys], 'l': [encode(p, 6) for p in opens]}, 'aligned': None,
                'box': [round(min(p[0] for p in pts), 6), round(min(p[1] for p in pts), 6), round(max(p[0] for p in pts), 6), round(max(p[1] for p in pts), 6)],
                'at': [round(centre.x / k, 6), round(centre.y / 110574, 6)], 'at2': None, 'read': read, 'readable': int(read is not None), 'sheets': [], 'moved': None, 'closed': closed, 'parts': len(polys) or len(opens),
                'checks': [None, None, None], 'gridfit': None, 'note': NOTES['pages'] if 'หลายหน้า' in r['note_th'] else None, 'landmark': None, 'state': 'placed', 'pdf': r['map_pages'],
                'zone': {'by': by, 'lead': num(r['margin']), 'after': round(after) if after is not None and read is not None else None, 'used': int(r['own_road'] == 'used'), 'margin': margin, 'seen': seen},
                'partial': 0, 'named': [len(spots), sum(d <= REACH_M for _, d in spots), None] if spots else None})
    if spots: places['rows'][decree] = [[unit_at[c], d, None] for c, d in spots]
    if read is not None: dots.append([read, decree.replace('EXD-TH-', ''), int(r['map_pages'])])
    entry = {'roads': None, **road_row(r, decree)}; road_rows[decree] = highways_of(body, pts, k, m)
    if code_of.get(at[decree]): entry['districts'] = code_of[at[decree]]
    if decree in LABELS: entry['label'] = LABELS[decree]
    ahead['rows'][decree] = entry
need(len(new) == 374, f'expected 374 zones, found {len(new)}')
bounds['rows'] += new

# ---------- highways are numbered by the ones in use ----------
used = sorted({r[0] for v in road_rows.values() for r in v}); slot = {i: n for n, i in enumerate(used)}
for k, v in ahead['rows'].items(): v['roads'] = [[slot[r[0]], *r[1:]] for r in road_rows[k]]
ahead['highways'] = [[i, *highways[i][:6]] for i in used]
drawn = {b['id'] for b in bounds['rows']}
ahead['meta'].update(built=args.built_on, drawnZones=sum(d in drawn for d in share), stale=sum('stale' in v for v in ahead['rows'].values()), lineAdded={'on': args.built_on, 'decrees': len(new), 'measured': '2026-12-24'})

# ---------- how well they are placed, on the page's own yardsticks ----------
q = lambda v, p: sorted(v)[min(len(v) - 1, math.ceil(p * len(v)) - 1)]
reads = [d[0] for d in dots]; fit = [b['zone']['after'] for b in new if b['zone']['after'] is not None]
yard = main['meta']['yardstick']
yard[METHOD] = {'decrees': len(new), 'sheets': 0, 'read': len(reads), 'median': round(statistics.median(reads)), 'q1': q(reads, .25), 'q3': q(reads, .75), 'p90': q(reads, .9), 'max': max(reads), 'over100': sum(v > 100 for v in reads),
                'after': {'median': round(statistics.median(fit)), 'p90': q(fit, .9), 'max': max(fit)}, 'by': dict(collections.Counter(b['zone']['by'] for b in new)), 'narrowM': NARROW_M, 'measuredOn': '2026-12-24'}
yard['dots'][METHOD] = sorted(dots)
short = lambda b: b['named'] and (b['named'][1] if b['named'][2] is None else b['named'][2]) < b['named'][0]
yard['places'][METHOD] = {'n': sum(bool(b['named']) for b in new), 'all': sum(bool(b['named']) and not short(b) for b in new)}
yard['places']['best'] = {'n': len(places['rows']), 'short': sum(bool(short(b)) for b in bounds['rows'])}
counts = main['meta']['counts']; counts.update(lines=len(bounds['rows']), areas=sum(b['closed'] for b in bounds['rows']), withoutSheet=len(new))
main['meta']['linesAdded'] = {'on': args.built_on, 'decrees': len(new), 'placedOn': '2026-12-24'}
one = next(iter(SUB.values()))[2]
main['meta']['sources'].append({'id': 'subdistricts', 'th': 'กรอบแขวงและตำบลชุดเดียวกับเดโมอื่นของ CityMETER', 'en': 'Subdistrict outlines shared by the CityMETER demos', 'url': None, 'use': 'กรอบแขวงและตำบลของเส้นที่เพิ่มในรุ่น 0.5.0', 'checked': one['retrievedOn']})
places['meta'].update(unit=['code', 'name', 'district', 'label', 'rings', 'family'], family={'source': one['source'], 'retrievedOn': one['retrievedOn'], 'units': sum(len(u) > 5 for u in places['units'])})
report['counts'] = counts
report['kinds'] = dict(collections.Counter(r[col['kind']] for r in main['rows']))
report['methods'] = dict(collections.Counter(b['method'] for b in bounds['rows']))
report['added'] = {'script': 'scripts/add-lines.py', 'on': args.built_on, 'kindsFromPurpose': told, 'namesFromPurpose': len(NAMES), 'base': {n: sha(BASE / n) for n in ('landexpropriation.json', 'boundaries.json', 'ahead.json', 'places.json', 'highways.json', 'districts.json')},
                   'inputs': [{'file': p.name, 'bytes': p.stat().st_size, 'sha256': sha(p)} for p in (SRC / n for n in ('lines.geojson', 'placement.csv', 'evidence.json', 'outline-changes.json', 'research-master.xlsx'))], 'subdistricts': one['sourceSha256']}

dump = lambda obj, end='\n': json.dumps(obj, ensure_ascii=False, separators=(',', ':'), allow_nan=False) + end
files = {'landexpropriation.json': dump(main), 'boundaries.json': dump(bounds), 'ahead.json': dump(ahead, ''), 'places.json': dump(places), 'build-report.json': dump(report)}
if args.check:
    def kept(n):      # data/boundaries.json without what scripts/centre-lines.py adds to it afterwards
        text = (OUT / n).read_text('utf-8')
        if n != 'boundaries.json': return text
        doc = json.loads(text); doc['meta'].pop('middle', None)
        for row in doc['rows']:
            for v in ('draft', 'aligned'):
                for key in 'mw': (row[v] or {}).pop(key, None)
        return dump(doc)
    bad = [n for n, s in files.items() if kept(n) != s]; need(not bad, f'differs from a fresh build: {bad}'); print('check: same bytes', len(files), 'files')
else:
    for n, s in files.items(): (OUT / n).write_text(s, 'utf-8')
    print(json.dumps({**counts, 'methods': report['methods'], 'kinds': report['kinds'], 'kindsFromPurpose': told, 'drawnZones': ahead['meta']['drawnZones'], 'stale': ahead['meta']['stale'], 'match': {k: v for k, v in yard[METHOD].items()}, 'places': yard['places'], 'units': len(places['units']), 'highways': len(used), 'bytes': {n: len(s.encode()) for n, s in files.items()}}, ensure_ascii=False))
