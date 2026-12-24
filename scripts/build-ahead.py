#!/usr/bin/env python3
"""Build the files that look ahead: data/highways.json, data/districts.json, data/ahead.json.

Inputs (one folder, never committed; receipts of every file go to data/ahead.json meta.inputs):
  doh_aadt_2560_2567.csv   yearly traffic counts of the Department of Highways, 2017–2024, one row per counting point
                           (open data `traf62`, one file a year, joined without changing a value)
  road.json, lines-doh.json   the 2025 counts and the centre lines, from the public repo montri-th/road (data/)
  districts.geojson        district frames, OpenGISData-Thailand (CC BY 4.0), simplified with shared borders kept shared
  research-master.xlsx     export of the research master: tab 04 (district codes the decrees name)
  road-in-zone.json        measured on OpenStreetMap: per road decree, what it builds, the share of the zone's middle line
                           with a road today, the same on the map of each first of January, and the first year it is there
  projects.json            what agencies published about the projects, with links: stage, share done (slowest and fastest
                           section), the date they give (`due`), points ahead of or behind their own plan (`behind`), the
                           budget years of the national transport plan (`plan`), and the share done in the November reports
                           of the Department of Highways, year by year (`progress`); and short names of the roads still to
                           come, from the end points and places their decrees name
  contracts.json           663 highway contracts followed through the seven November reports of 2020–2026 (Department of
                           Highways): how many were finished one to four years after a report, by the share of work done in
                           it, and how many ran past the first end date printed for them

  python3 -I scripts/build-ahead.py --inputs <folder>

Rules kept here:
  a year without a count stays null, never 0;
  one counting point per highway section, the same point in every year (the one with the longest record that is counted
  in the last year; ties go to the higher count);
  a look ahead is only written with the test that was run on past years next to it;
  a contract that leaves the reports counts as finished: `contracts.gone` tells how many left with less done.
"""
import argparse, collections, csv, hashlib, json, math, re, statistics, sys
from pathlib import Path

ap = argparse.ArgumentParser()
ap.add_argument('--inputs', required=True)
ap.add_argument('--out', default='data')
args = ap.parse_args()
SRC, OUT = Path(args.inputs), Path(args.out)
import openpyxl
from shapely.geometry import LineString, MultiLineString, Point, Polygon, MultiPolygon
from shapely.ops import unary_union
from shapely.strtree import STRtree

sha = lambda p: hashlib.sha256(Path(p).read_bytes()).hexdigest()
FILES = ['doh_aadt_2560_2567.csv', 'road.json', 'lines-doh.json', 'districts.geojson', 'research-master.xlsx', 'road-in-zone.json', 'projects.json', 'contracts.json']
receipts = [{'file': f, 'bytes': (SRC / f).stat().st_size, 'sha256': sha(SRC / f)} for f in FILES]
dump = lambda name, obj: (OUT / name).write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')), 'utf-8')
load = lambda name: json.loads((SRC / name).read_text('utf-8'))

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
            r = sh = 0
            while True:
                c = ord(s[i]) - 63; i += 1; r |= (c & 31) << sh; sh += 5
                if c < 32: break
            a[k] += ~(r >> 1) if r & 1 else r >> 1
        out.append((a[1] / f, a[0] / f))
    return out

quantile = lambda a, p: sorted(a)[min(len(a) - 1, max(0, round(p * (len(a) - 1))))]

# ---------- highways: one counting point per section, 2017–2025 ----------
YEARS = list(range(2017, 2026))
count = lambda s: float(s.replace(',', '')) if s and re.fullmatch(r'\s*[\d,.]+\s*', s) else None
points = collections.defaultdict(lambda: collections.defaultdict(dict)); names = {}
with open(SRC / 'doh_aadt_2560_2567.csv', encoding='utf-8-sig') as fh:
    for r in csv.DictReader(fh):
        v = count(r['total_vehicles'])
        if v is None or not r['route'].strip(): continue
        k = (r['route'].strip().zfill(4), r['section'].strip().zfill(4)); y = int(r['year_be']) - 543; km = r['km_point'].strip()
        points[k][km][y] = max(v, points[k][km].get(y, 0)); names[k] = re.sub(r'\s+', ' ', r['section_name']).strip()
road = load('road.json')
for t in road['traffic']['doh']:
    k = (t['r'], t['s']); points[k][t['kmPoint']][2025] = t['v']; names[k] = re.sub(r'\s+', ' ', t['n']).strip()
fields = {c: i for i, c in enumerate(road['sections']['fields'])}
geometry, province = {}, {}
for index, parts in load('lines-doh.json')['rows']:
    row = road['sections']['rows'][index]; k = (row[fields['r']], row[fields['s']])
    geometry.setdefault(k, []).extend(decode(p, 5) for p in parts); province[k] = row[fields['p']]
rows = []
for k in sorted(points):
    best = None
    for km, by in points[k].items():
        if 2025 in by and (best is None or (len(by), by[2025]) > best[0]): best = ((len(by), by[2025]), km, by)
    if not best or k not in geometry: continue
    lines = [LineString(p).simplify(0.0004) for p in geometry[k] if len(p) > 1]
    rows.append([k[0], k[1], names[k], province[k], best[1], [round(best[2][y]) if y in best[2] else None for y in YEARS], [encode(l.coords, 4) for l in lines if len(l.coords) > 1]])
full = [r[5] for r in rows if all(v for v in r[5])]
change = {}
for h in (1, 2, 3, 4, 5):
    c = [s[i + h] / s[i] for s in full for i in range(9 - h)]
    change[h] = [round(quantile(c, .1), 2), round(statistics.median(c), 2), round(quantile(c, .9), 2), len(c)]
learned = [s[i + 3] / s[i] for s in full for i in (0, 1, 2)]; lo, hi = quantile(learned, .1), quantile(learned, .9)
def straight(s, n, ahead):
    mx, my = (n - 1) / 2, sum(s[:n]) / n; b = sum((x - mx) * (s[x] - my) for x in range(n)) / sum((x - mx) ** 2 for x in range(n))
    return max(my + b * (n - 1 + ahead - mx), 1)
test = {'learnedOn': [2017, 2022], 'from': 2022, 'to': 2025, 'sections': len(full), 'range': [round(lo, 2), round(hi, 2)],
        'heldShare': round(sum(lo <= s[8] / s[5] <= hi for s in full) / len(full), 2),
        'holdLastMedianError': round(statistics.median(abs(s[5] / s[8] - 1) for s in full), 3), 'lineMedianError': round(statistics.median(abs(straight(s, 6, 3) / s[8] - 1) for s in full), 3)}
long = [s[8] / s[2] for s in full]
COUNTS = {'th': 'ปริมาณจราจรบนทางหลวง 2560–2568 กรมทางหลวง', 'en': 'Traffic on national highways 2017–2025, Department of Highways', 'url': 'https://data.go.th/dataset/gdpublish-traf62', 'license': 'Open Data Common', 'checked': '2026-12-24'}
TRAFFIC = {'years': YEARS, 'change': change, 'test': test, 'complete': len(full), 'source': COUNTS}
dump('highways.json', {'meta': {'schema': 'citymeter-landexpropriation-highways/1', 'unit': 'vehicles/day', 'years': YEARS, 'row': ['route', 'section', 'name', 'province', 'km', 'counts', 'lines'], 'precision': 4,
    'definition': 'average vehicles a day at one counting point per control section, ten motor vehicle groups as the agency totals them; bicycles and motorcycles are counted apart and not included',
    'change': change, 'test': test, 'since2019': {'up10': round(sum(x > 1.1 for x in long) / len(long), 2), 'down10': round(sum(x < .9 for x in long) / len(long), 2), 'median': round(statistics.median(long), 2)}, 'complete': len(full),
    'source': COUNTS}, 'rows': rows})

# ---------- districts: frames and the decrees that name them ----------
wb = openpyxl.load_workbook(SRC / 'research-master.xlsx', read_only=True, data_only=True)
it = wb['04_ADMIN_CROSSWALK'].iter_rows(values_only=True); head = [str(c) if c is not None else '' for c in next(it)]
named = collections.defaultdict(set)
for r in it:
    x = dict(zip(head, r)); code = str(x.get('dopa_code') or '').split('.')[0]
    if x.get('decree_id') and len(code) >= 4: named[code[:4]].add(x['decree_id'])
main = json.loads((OUT / 'landexpropriation.json').read_text('utf-8')); ids = [r[0] for r in main['rows']]; at = {d: i for i, d in enumerate(ids)}
prov = {f['properties'].get('dopaCode') or f['properties'].get('dopa'): f['properties']['code'] for f in json.loads((OUT / 'provinces.geojson').read_text('utf-8'))['features']}
districts = []
for f in sorted(load('districts.geojson')['features'], key=lambda f: f['properties']['amp_code']):
    p, g = f['properties'], f['geometry']; polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
    districts.append([p['amp_code'], prov[p['pro_code']], p['amp_th'], p['amp_en'], sorted(at[d] for d in named.get(p['amp_code'], ()) if d in at), [[encode(ring, 4) for ring in poly] for poly in polys]])
located = set().union(*(set(d[4]) for d in districts))
dump('districts.json', {'meta': {'schema': 'citymeter-landexpropriation-districts/1', 'row': ['code', 'province', 'name', 'nameEn', 'decrees', 'shape'], 'precision': 4, 'decreesWithDistrict': len(located), 'decrees': len(ids),
    'source': {'th': 'กรอบอำเภอ OpenGISData-Thailand', 'en': 'District frames, OpenGISData-Thailand', 'url': 'https://github.com/chingchai/OpenGISData-Thailand', 'license': 'CC BY 4.0', 'checked': '2026-12-23'}}, 'rows': districts})
if len(districts) != 928: sys.exit(f'expected 928 districts, found {len(districts)}')

# ---------- ahead: what became of road decrees, what is coming, what crosses each zone ----------
zone = load('road-in-zone.json'); projects = load('projects.json')
raw = json.loads((OUT / 'boundaries.json').read_text('utf-8')); precision = raw['meta']['precision']
tree_lines, owner = [], []
for i, r in enumerate(rows):
    for s in r[6]: tree_lines.append(LineString(decode(s, 4))); owner.append(i)
tree = STRtree(tree_lines)
def metric(geom, lat):
    k = math.cos(math.radians(lat)) * 111320
    return lambda pts: [(x * k, y * 110574) for x, y in pts]
decree = {}
for line in raw['rows']:
    shape = line['aligned'] or line['draft']; areas = [[decode(q, precision) for q in a] for a in shape['a']]; opens = [decode(q, precision) for q in shape['l']]
    pts = [p for a in areas for ring in a for p in ring] + [p for l in opens for p in l]; lat = sum(p[1] for p in pts) / len(pts); m = metric(None, lat); k = math.cos(math.radians(lat)) * 111320
    body = unary_union([Polygon(m(a[0]), [m(h) for h in a[1:] if len(h) > 3]).buffer(0) for a in areas if len(a[0]) > 3] + [LineString(m(l)) for l in opens if len(l) > 1])
    hit = {}
    x0, y0, x1, y1 = min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts); pad = 0.05
    from shapely.geometry import box
    for j in tree.query(box(x0 - pad, y0 - pad, x1 + pad, y1 + pad)):
        g = LineString(m(tree_lines[j].coords)); d = body.distance(g)
        if d > 5000: continue
        if d <= 120:
            inside = g.intersection(body.buffer(120)); c = inside.interpolate(.5, normalized=True) if inside.geom_type == 'LineString' and inside.length else inside.representative_point(); d = 0
        else:
            from shapely.ops import nearest_points
            c = nearest_points(g, body)[0]
        i = owner[j]
        if i not in hit or d < hit[i][0]: hit[i] = (d, c.x / k, c.y / 110574)
    touch = sorted((v for v in hit.items() if v[1][0] == 0), key=lambda v: -rows[v[0]][5][8])[:4]
    near = sorted((v for v in hit.items() if v[1][0] > 0), key=lambda v: v[1][0])[:2] if len(touch) < 2 else []
    decree[line['id']] = {'roads': [[i, round(v[0]), round(v[1], 5), round(v[2], 5)] for i, v in touch + near]}
used = sorted({r[0] for v in decree.values() for r in v['roads']}); slot = {i: n for n, i in enumerate(used)}
for v in decree.values(): v['roads'] = [[slot[r[0]], *r[1:]] for r in v['roads']]
code_of = collections.defaultdict(list)
for d in districts:
    for i in d[4]: code_of[ids[i]].append([d[0], d[1], d[2], d[3]])
for k, v in decree.items():
    z = zone['rows'].get(k)
    if z: v.update({a: z[a] for a in ('work', 'type', 'today', 'first', 'seen', 'build') if z.get(a) is not None})
    if code_of.get(k): v['districts'] = code_of[k]
    if k in projects['rows']: v['project'] = projects['rows'][k]
    if k in projects['labels']: v['label'] = projects['labels'][k]
links = [[at[k], at.get(v.get('prev'), -1), at.get(v.get('next'), -1)] for k, v in zone['links'].items() if k in at]
dump('ahead.json', {'meta': {'schema': 'citymeter-landexpropriation-ahead/1', 'built': '2026-12-24', 'inputs': receipts, 'districts': ['code', 'province', 'name', 'nameEn'], 'road': ['index in highways', 'distance m', 'lng', 'lat'], 'highway': ['index in data/highways.json', 'route', 'section', 'name', 'province', 'km', 'counts'], 'mapDate': zone['meta']['mapDate'], 'sources': zone['meta']['sources'],
    'zones': zone['meta']['zones'], 'drawnZones': zone['meta']['drawnZones'], 'newZones': zone['meta']['newZones'], 'bar': zone['meta']['bar'], 'toleranceM': zone['meta']['toleranceM'], 'firstMap': zone['meta']['firstMap'], 'lastYearly': zone['meta']['lastYearly'], 'link': ['decree index', 'earlier decree index or -1', 'later decree index or -1']},
    'open': zone['open'], 'renew': zone['renew'], 'cases': zone['cases'], 'contracts': load('contracts.json'), 'traffic': TRAFFIC, 'highways': [[i, *rows[i][:6]] for i in used], 'links': sorted(links), 'rows': decree})
print(json.dumps({'highways': len(rows), 'complete': len(full), 'change3y': change[3], 'test': test, 'districts': len(districts), 'decreesWithDistrict': len(located), 'drawn': len(decree), 'withRoad': sum(bool(v['roads']) for v in decree.values()), 'projects': len(projects['rows'])}, ensure_ascii=False))
for n in ('highways.json', 'districts.json', 'ahead.json'): print(n, (OUT / n).stat().st_size)
