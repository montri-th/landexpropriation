#!/usr/bin/env python3
"""The middle line of every long, narrow zone: data/boundaries.json `m` and `w` of `draft` and `aligned`,
one entry per polygon of `a`.

A survey zone for a road, a railway or a canal is a strip a few hundred metres wide: seen from afar its two edges fall on each
other and nobody can tell where it runs. The page draws the strip on the ground and, along its middle, the line a reader knows
from any map. The line is derived from the drafted outline and adds no measurement: it is a way to draw the zone, not the
alignment of the road.

  python3 -I scripts/centre-lines.py [--check]

  a part of a zone is a strip when it is at least STRIP times as long as it is wide and at most WIDEST metres wide; the others stay
  areas, without a line (a district with a winding border has a long outline too, and is no strip);
  the line is the medial axis of the strip (Voronoi cells of its edge), without the spurs that run into its corners;
  a strip's line is at least RUN of its half outline long: a shape whose line comes out shorter is an area with a ragged edge;
  a slit in the outline is closed first; a zone that forks keeps every arm longer than ARM widths, and an end stops in the middle of the zone's last block, not in a corner;
  `w` is the width in metres a strip of that area and outline has, 0 for an area.
"""
import json, math, sys
from pathlib import Path
import networkx as nx
import numpy as np
from scipy.spatial import Voronoi
from shapely import contains_xy, prepare
from shapely.geometry import LineString, Point, Polygon

STRIP, WIDEST, RUN, ARM, PRECISION = 5, 2000, .45, 4, 5
F = Path(__file__).resolve().parent.parent / 'data/boundaries.json'

def encode(points, precision):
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

def smooth(pts, rounds=2):
    for _ in range(rounds):
        if len(pts) < 3: break
        out = [pts[0]]
        for a, b in zip(pts, pts[1:]): out += [(a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25), (a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75)]
        pts = out + [pts[-1]]
    return pts

def middle(poly):
    """Paths along the middle of one polygon in metres, [] when it is no strip."""
    if not poly.is_valid: poly = poly.buffer(0)
    if poly.is_empty: return []
    if poly.geom_type != 'Polygon': return [p for g in poly.geoms for p in middle(g)]
    area, around = poly.area, poly.length
    # width and length of a strip with this area and outline: w + l = around / 2, w * l = area
    half = around / 2; root = half * half - 4 * area
    if root <= 0: return []
    wide = (half - math.sqrt(root)) / 2; long = half - wide
    if wide <= 0 or wide > WIDEST or long / wide < STRIP: return []
    shut = poly.buffer(wide * .08, join_style=2).buffer(-wide * .08, join_style=2); poly = shut if shut.geom_type == 'Polygon' and not shut.is_empty else poly
    step = max(wide / 3, around / 6000); edge = []
    for ring in (poly.exterior, *poly.interiors):
        n = max(8, int(ring.length / step)); edge += [ring.interpolate(i / n, normalized=True).coords[0] for i in range(n)]
    v = Voronoi(np.array(edge)); P = v.vertices; prepare(poly); inside = contains_xy(poly, P[:, 0], P[:, 1])
    g = nx.Graph()
    for a, b in v.ridge_vertices:
        if a >= 0 and b >= 0 and inside[a] and inside[b]: g.add_edge(a, b, w=float(np.hypot(*(P[a] - P[b]))))
    if not g: return []
    g = g.subgraph(max(nx.connected_components(g), key=lambda c: sum(d['w'] for *_, d in g.subgraph(c).edges(data=True)))).copy()
    def branches():
        """Chains between junctions and ends: [nodes], with their length."""
        stops = {n for n in g if g.degree(n) != 2} or {next(iter(g))}; seen = set(); out = []
        for s in stops:
            for t in list(g[s]):
                if (s, t) in seen: continue
                path, size, prev, cur = [s, t], g[s][t]['w'], s, t
                while cur not in stops:
                    nxt = next((x for x in g[cur] if x != prev), None)
                    if nxt is None: break
                    size += g[cur][nxt]['w']; path.append(nxt); prev, cur = cur, nxt
                seen |= {(path[0], path[1]), (path[-1], path[-2])}; out.append((path, size))
        return out
    while True:      # spurs into corners go first, the shortest first, so a real arm is never cut by its neighbour
        spurs = sorted(((size, path) for path, size in branches() if (g.degree(path[0]) == 1) != (g.degree(path[-1]) == 1) and size < ARM * wide), key=lambda x: x[0])
        if not spurs or spurs[0][0] * 2 > sum(d['w'] for *_, d in g.edges(data=True)): break      # never the longer half
        path = spurs[0][1]; path = path if g.degree(path[0]) == 1 else path[::-1]; g.remove_nodes_from(path[:-1])
    ends = {tuple(P[n]) for n in g if g.degree(n) == 1}; rim = poly.boundary; kept = []
    for path, _ in branches():
        pts = [tuple(P[n]) for n in path]
        for _ in (0, 1):      # both ends, one after the other
            if pts[0] in ends and len(pts) > 2:
                room = [rim.distance(Point(p)) for p in pts]; reach, far, stop = 2.4 * float(np.median(room)), 0, 0
                for i in range(1, len(pts) - 1):      # the middle of the last block: the roomiest point near the end
                    far += math.dist(pts[i - 1], pts[i])
                    if far > reach: break
                    if room[i] > room[stop] * 1.02: stop = i
                pts = pts[stop:]
            pts = pts[::-1]
        line = LineString(pts).simplify(wide * .12); kept.append(smooth(list(line.coords)))
    kept = [p for p in kept if LineString(p).length > wide]
    return [(p, wide) for p in kept] if sum(LineString(p).length for p in kept) >= RUN * half else []

def paths_of(shape):
    """One entry per polygon of the shape: its middle lines, encoded ([] when it is an area), and its width in metres (0)."""
    lines, wide = [], []
    for poly in shape['a']:
        rings = [decode(r, 6) for r in poly]; lat = sum(p[1] for p in rings[0]) / len(rings[0]); k = math.cos(math.radians(lat)) * 111320
        m = lambda r: [(x * k, y * 110574) for x, y in r]
        found = middle(Polygon(m(rings[0]), [m(h) for h in rings[1:] if len(h) > 3]))
        lines.append([encode([(x / k, y / 110574) for x, y in path], PRECISION) for path, _ in found]); wide.append(round(max((w for _, w in found), default=0)))
    return lines, wide

doc = json.loads(F.read_text('utf-8')); strips = areas = 0
for row in doc['rows']:
    for v in ('draft', 'aligned'):
        if row[v] and row[v]['a']:
            for key in 'mw': row[v].pop(key, None)
            lines, wide = paths_of(row[v])
            if any(wide): row[v].update(m=lines, w=wide)
    best = row['aligned'] or row['draft']
    if best['a']: strips += 'm' in best; areas += 'm' not in best
doc['meta']['middle'] = {'precision': PRECISION, 'strip': STRIP, 'widestM': WIDEST}
text = json.dumps(doc, ensure_ascii=False, separators=(',', ':'), allow_nan=False) + '\n'
if '--check' in sys.argv:
    if F.read_text('utf-8') != text: sys.exit('STOP: data/boundaries.json differs from a fresh build')
    print('check: same bytes')
else: F.write_text(text, 'utf-8'); print({'strips': strips, 'areas': areas, 'bytes': len(text.encode())})
