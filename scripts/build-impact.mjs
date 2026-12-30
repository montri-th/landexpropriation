#!/usr/bin/env node
/**
 * data/impact.json and data/impact-places.json: who stands in and around the zones that still matter, and which businesses
 * stand along the roads of past decrees.
 *
 *   node scripts/build-impact.mjs --family <folder with the clones of the sibling demos> [--on YYYY-MM-DD] [--check]
 *
 * Read from the clones, each at the commit it stands on (written into the file):
 *   places     33 sets, by each demo's own code and default filter (scripts/family-places.mjs)
 *   people     Resident `data/cells` (squares of 3 arc-seconds; a quarter counts when its middle is inside)
 *   companies  Company `data/lists/a`: every establishment on the VAT list with its subdistrict and the day it was registered
 *   outlines   Administrative Area `data/subdistricts`
 *   stations   Transit `data/transit.json`: open or being built, on the line each railway decree was made for (RAIL below)
 * and, from this repository, scripts/official-figures.json (what the agencies report will be taken) and scripts/past-cases.json
 * (past projects somebody studied after they opened).
 *
 * Zones: the decrees within their term, the new roads on their way, and the decrees past their term whose road is not there
 * and which were not decreed again (js/ahead.js `watchList`). A railway already open is no longer watched; the page keeps its
 * stations. A place is `in` a zone when it lies inside the drafted outline
 * and `edge` when it lies outside, no farther than the line may be off (js/ahead.js `lineMargin`).
 *
 * Past: roads of past decrees for a new road, tolled roads left out, since nobody can open a door onto them. For each kind of
 * business, those within NEAR metres of the middle line against as many as the same area holds BAND metres from it.
 * `x` = found ÷ expected over all roads of a group; `lo`–`hi` = the middle 95% of DRAWS draws of the roads with replacement.
 * Stations: the same for the land within JUNCTION metres of a city railway's stations, open ones and those being built.
 * Company check: establishments registered in the YEARS years before and after the road first shows on the map, in the
 * subdistricts it runs through, against the change in the subdistricts 2–15 km away.
 */
import {existsSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {decodeDecrees, decodeLines, shapeOf, pathsOf, boundsOfPaths, todayInBangkok} from '../js/model.js';
import {roadState, roadsAhead, watchList, lineMargin, placeInShape, distanceToPath, insideArea} from '../js/ahead.js';
import {GROUPS, KINDS, opensLand} from '../js/impact.js';
import {places, SETS} from './family-places.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), arg = k => { const i = process.argv.indexOf(k); return i < 0 ? '' : process.argv[i + 1]; };
const FAMILY = arg('--family'), CHECK = process.argv.includes('--check'), OUT = ['data/impact.json', 'data/impact-places.json'].map(f => join(ROOT, f));
if (!FAMILY || !existsSync(FAMILY)) { console.error('usage: node scripts/build-impact.mjs --family <folder> [--on YYYY-MM-DD] [--check]'); process.exit(1); }
const json = f => JSON.parse(readFileSync(f, 'utf8')), own = f => json(join(ROOT, 'data', f)), before = CHECK ? json(OUT[0]) : null;
const ON = arg('--on') || before?.meta.builtOn || todayInBangkok();
const NEAR = 250, BAND = [1000, 3000], JUNCTION = 500, AROUND = 1000, YEARS = 4, DRAWS = 2000, OLD_SHARE = 60, LEAST_M = 1000, STATION_REACH = 200, PRECISION = 5;
const DEG = 110574, kx = lat => 111320 * Math.cos((lat * Math.PI) / 180), round = (n, p = 2) => Number(n.toFixed(p));
const commitOf = d => execFileSync('git', ['-C', join(FAMILY, d), 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();

/* ---------- the decrees ---------- */
const decrees = decodeDecrees(own('landexpropriation.json'), ON), lines = new Map(decodeLines(own('boundaries.json')).map(l => [l.id, l])), ahead = own('ahead.json');
const rowOf = d => ahead.rows[d.id] || null, link = new Map(ahead.links.map(([i, p, n]) => [decrees[i].id, {prev: decrees[p] || null, next: decrees[n] || null}]));
const newerOf = d => { let found = null; for (let n = link.get(d.id)?.next, hops = 0; n && hops < 9; n = link.get(n.id)?.next, hops++) if (rowOf(n)) found = n; return found; };
/**
 * The line each railway decree was made for, read from its title, as Transit names it. Its stations are the gates of the zone;
 * once all of them are open the railway is there, and a lender need not wait for a new decree.
 */
const RAIL = {'EXD-TH-0094': 'MRT_PURPLE_SOUTH', 'EXD-TH-0013': 'MRT_ORANGE_WEST', 'EXD-TH-0068': 'THAI_CHINA_HSR_PHASE1', 'EXD-TH-0102': 'SRT_BANPHAI_NAKHONPHANOM', 'EXD-TH-0111': 'SRT_DENCHAI_CHIANGRAI_CHIANGKHONG', 'EXD-TH-0104': 'BTS_SUKHUMVIT', 'EXD-TH-0099': 'BTS_SUKHUMVIT', 'EXD-TH-0107': 'MRT_BLUE', 'EXD-TH-0101': 'MRT_BLUE', 'EXD-TH-RK17076138': 'MRT_PINK', 'EXD-TH-0052': 'MRT_PINK'};
const CITY = /^(BTS_|MRT_|ARL_|SRT_RED)/, transit = json(join(FAMILY, 'transit/data/transit.json')), lineOf = new Map(transit.lines.map(l => [l.id, l])), stationsOf = new Map(), rail = {};
for (const [id, code] of Object.entries(RAIL)) {
  const line = lines.get(id), shape = line && shapeOf(line, 'aligned'), l = lineOf.get(code);
  if (!shape || !l) throw new Error(`${id}: no drawn line or no line ${code} in Transit`);
  const found = transit.stations.filter(s => s.lineIds.includes(code) && ['operating', 'construction'].includes(s.status)).filter(s => { const {inside, edge} = placeInShape([s.lng, s.lat], shape); return inside || edge <= Math.max(lineMargin(line), STATION_REACH); });
  if (!found.length) throw new Error(`${id}: no station of ${code} on the line`);
  stationsOf.set(id, found);
  rail[id] = {state: found.every(s => s.status === 'operating') ? 'open' : 'building', n: found.length, line: l.name, en: l.nameEn.replace(/ — under construction$/, ''), ...(CITY.test(code) ? {city: 1} : {})};
}
const railOf = d => rail[d.id] || null;
const live = new Map([...decrees.filter(d => d.term === 'within'), ...roadsAhead(decrees, rowOf, ON, newerOf, ahead.contracts).map(x => x.d), ...watchList(decrees, rowOf, x => link.get(x.id), ON, railOf), ...decrees.filter(d => railOf(d)?.state === 'open')].filter(d => lines.has(d.id)).map(d => [d.id, d]));

/* ---------- places and people, by a grid of hundredths of a degree ---------- */
const CELL = 0.01, all = await places(FAMILY), grid = new Map(), cellKey = (x, y) => Math.floor(x / CELL) * 100000 + Math.floor(y / CELL);
all.forEach((p, i) => { const k = cellKey(p.lng, p.lat); (grid.get(k) || grid.set(k, []).get(k)).push(i); });
function* placesIn([w, s, e, n]) { for (let x = Math.floor(w / CELL); x <= Math.floor(e / CELL); x++) for (let y = Math.floor(s / CELL); y <= Math.floor(n / CELL); y++) for (const i of grid.get(x * 100000 + y) || []) { const p = all[i]; if (p.lng >= w && p.lng <= e && p.lat >= s && p.lat <= n) yield p; } }
const grow = ([w, s, e, n], m) => { const a = m / kx((s + n) / 2), b = m / DEG; return [w - a, s - b, e + a, n + b]; };
const {readCells, CELLS} = await import(pathToFileURL(join(FAMILY, 'resident/js/model.js')).href), cells = new Map();
for (const f of readdirSync(join(FAMILY, 'resident/data/cells'))) {
  if (f === 'TH.bin') continue;
  const b = readFileSync(join(FAMILY, 'resident/data/cells', f));
  for (const {cell, people} of readCells(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))) cell.forEach((c, i) => cells.set(c, (cells.get(c) || 0) + people[i]));
}
/** Modelled people whose square, by quarters, lies where `test` says. */
function peopleIn([w, s, e, n], test) {
  let sum = 0;
  for (let row = Math.floor((CELLS.lat0 - n) / CELLS.step); row <= Math.floor((CELLS.lat0 - s) / CELLS.step); row++) for (let col = Math.floor((w - CELLS.lon0) / CELLS.step); col <= Math.floor((e - CELLS.lon0) / CELLS.step); col++) {
    const people = cells.get(row * CELLS.cols + col);
    if (!people) continue;
    for (const fy of [0.25, 0.75]) for (const fx of [0.25, 0.75]) if (test([CELLS.lon0 + (col + fx) * CELLS.step, CELLS.lat0 - (row + fy) * CELLS.step])) sum += people / 4;
  }
  return Math.round(sum);
}

/* ---------- the zones that still matter ---------- */
const official = new Map(json(join(ROOT, 'scripts/official-figures.json')).rows.map(r => [r.id, r]));
const zones = {}, rows = {}, groupAt = new Map(GROUPS.map((g, i) => [g.id, i])), kindAt = new Map(KINDS.map((k, i) => [k.id, i])), WHERE = ['in', 'edge', 'junction'];
/** At the edge of a zone shops and restaurants are counted and not listed: there are thousands, and the line may be off by as much. */
const COUNTED = new Set(['shop', 'food']);
const count = (o, k) => { if (k) o[k] = (o[k] || 0) + 1; };
/** The stations of a zone as gates, each once (a station of two lines stands twice in Transit). */
function stationSpots(id) {
  const seen = new Set();
  return (stationsOf.get(id) || []).filter(s => !seen.has(s.name) && seen.add(s.name)).map(s => ({who: {station: s.name.trim(), en: s.nameEn, at: [round(s.lng, 5), round(s.lat, 5)], ...(s.status === 'operating' ? {open: 1} : {})}, at: [s.lng, s.lat], n: {}}));
}
for (const d of live.values()) {
  const line = lines.get(d.id), shape = shapeOf(line, 'aligned'), margin = lineMargin(line), box = boundsOfPaths(pathsOf(shape)), z = {in: {}, edge: {}, people: 0}, keep = [];
  // A railway only opens at its stations: there the highways it crosses are no gate.
  const done = railOf(d)?.state === 'open', meets = ['water', 'airport', 'rail'].includes(d.kind) ? [] : (rowOf(d)?.roads || []).filter(r => r[1] === 0), reach = grow(box, Math.max(margin, STATION_REACH) + JUNCTION);
  const spots = [...meets.map(([i, , lng, lat]) => ({who: {road: i}, at: [lng, lat], n: {}})), ...stationSpots(d.id)];
  for (const p of placesIn(reach)) {
    const at = [p.lng, p.lat], {inside, edge} = done ? {inside: false, edge: Infinity} : placeInShape(at, shape);
    let near = null;
    if (kindAt.has(p.kind)) for (const s of spots) { const m = Math.hypot((s.at[0] - p.lng) * kx(p.lat), (s.at[1] - p.lat) * DEG); if (m <= JUNCTION) { count(s.n, p.kind); near = Math.min(near ?? Infinity, m); } }
    if (inside || edge <= margin) { count(inside ? z.in : z.edge, p.group); if (inside || !COUNTED.has(p.group)) keep.push([p, inside ? 0 : 1, Math.round(edge)]); continue; }
    if (near !== null && !done) keep.push([p, 2, Math.round(near)]);
  }
  z.people = done ? 0 : peopleIn(box, at => shape.areas.some(a => insideArea(at, a)));
  if (spots.length) z.junctions = spots.map(s => ({...s.who, people: peopleIn(grow([...s.at, ...s.at], AROUND), ([x, y]) => Math.hypot((s.at[0] - x) * kx(y), (s.at[1] - y) * DEG) <= AROUND), n: s.n}));
  if (official.has(d.id)) { const {id, access, read, ...o} = official.get(d.id); z.official = o; if (access) z.access = access; }
  zones[d.id] = z;
  keep.sort((a, b) => a[1] - b[1] || groupAt.get(a[0].group) - groupAt.get(b[0].group) || a[2] - b[2] || a[0].name.localeCompare(b[0].name, 'th'));
  if (keep.length) rows[d.id] = {names: keep.map(([p]) => p.name.slice(0, 60)), at: encode(keep.map(([p]) => [p.lng, p.lat])), group: keep.map(([p]) => groupAt.get(p.group)), kind: keep.map(([p]) => (p.kind ? kindAt.get(p.kind) ?? -1 : -1)), where: keep.map(k => k[1])};
}
/** Google encoded polyline of points in the order given (js/polyline.js reads it). */
function encode(points) {
  let out = '', last = [0, 0];
  const f = 10 ** PRECISION;
  for (const [lng, lat] of points) [lat, lng].forEach((v, k) => { const n = Math.round(v * f); let d = n - last[k]; last[k] = n; d = d < 0 ? ~(d << 1) : d << 1; while (d >= 0x20) { out += String.fromCharCode((0x20 | (d & 0x1f)) + 63); d >>= 5; } out += String.fromCharCode(d + 63); });
  return out;
}

/* ---------- the past: what stands along the road ---------- */
const middle = line => { const s = shapeOf(line, 'aligned'); return [...(s.strips || []).flatMap(x => (x ? x.paths : [])), ...s.lines]; };
const lengthOf = paths => paths.reduce((sum, p) => sum + p.slice(1).reduce((a, q, i) => a + Math.hypot((q[0] - p[i][0]) * kx(q[1]), (q[1] - p[i][1]) * DEG), 0), 0);
/** Points every `gap` metres along the paths. */
const along = (paths, gap) => paths.flatMap(p => { const out = [p[0]]; for (let i = 1; i < p.length; i++) { const [a, b] = [p[i - 1], p[i]], n = Math.max(1, Math.ceil(Math.hypot((b[0] - a[0]) * kx(a[1]), (b[1] - a[1]) * DEG) / gap)); for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); } return out; });
/** Square metres within `r` of a set of points, on a raster of `size` metres. */
function areaWithin(points, r, size) {
  const [x0, y0] = points[0], k = kx(y0), seen = new Set(), n = Math.ceil(r / size);
  for (const [lng, lat] of points) { const x = (lng - x0) * k, y = (lat - y0) * DEG, cx = Math.floor(x / size), cy = Math.floor(y / size); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) if (Math.hypot((cx + i + 0.5) * size - x, (cy + j + 0.5) * size - y) <= r) seen.add((cx + i) * 1000003 + (cy + j)); }
  return seen.size * size * size;
}
const nearest = (at, paths) => paths.reduce((m, p) => Math.min(m, distanceToPath(at, p)), Infinity);
/** before: no road yet · young: it first shows on a map since 2015 · old: it was there on the first map (1 Jan 2014). */
function ageOf(d) {
  const row = rowOf(d), state = roadState(row);
  if (row?.work !== 'new' || !opensLand(d, row)) return '';
  if (state === 'notyet' || state === 'building') return 'before';
  if (state !== 'open') return '';
  return row.first ? 'young' : (row.seen?.[0] ?? 0) >= OLD_SHARE ? 'old' : '';
}
const roads = [];
for (const d of decrees) {
  const age = ageOf(d), line = lines.get(d.id);
  if (!age || !line) continue;
  const paths = middle(line), km = lengthOf(paths) / 1000;
  if (km * 1000 < LEAST_M) continue;
  const near = {}, far = {}, junction = {}, box = grow(boundsOfPaths(paths), BAND[1]), spots = (rowOf(d).roads || []).filter(r => r[1] === 0).map(r => [r[2], r[3]]);
  for (const p of placesIn(box)) {
    if (!p.kind) continue;
    const at = [p.lng, p.lat], m = nearest(at, paths);
    if (m <= NEAR) count(near, p.kind); else if (m > BAND[0] && m <= BAND[1]) count(far, p.kind);
    if (spots.some(s => Math.hypot((s[0] - p.lng) * kx(p.lat), (s[1] - p.lat) * DEG) <= JUNCTION)) count(junction, p.kind);
  }
  const fine = along(paths, 20), coarse = along(paths, 100), band = areaWithin(coarse, BAND[1], 50) - areaWithin(coarse, BAND[0], 50);
  roads.push({id: d.id, age, km: round(km, 1), near, far, junction, share: areaWithin(fine, NEAR, 10) / band, shareJunction: spots.length ? areaWithin(spots, JUNCTION, 10) / band : 0, first: rowOf(d).first || null});
}
/** A small seeded generator, so a rebuild gives the same draws. */
function draws(seed) { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function ratio(list, kind, found, share) {
  const x = rs => { let o = 0, e = 0; for (const r of rs) { o += r[found][kind] || 0; e += (r.far[kind] || 0) * r[share]; } return [o, e ? o / e : null]; }, random = draws(20261230), all = [];
  for (let i = 0; i < DRAWS; i++) { const v = x(list.map(() => list[Math.floor(random() * list.length)]))[1]; if (v !== null) all.push(v); }
  all.sort((a, b) => a - b);
  const [n, v] = x(list);
  return {n, x: v === null ? null : round(v), lo: all.length ? round(all[Math.floor(all.length * 0.025)]) : null, hi: all.length ? round(all[Math.floor(all.length * 0.975)]) : null};
}
const group = age => roads.filter(r => r.age === age), withSpots = group('old').filter(r => r.shareJunction);
const past = {
  roads: Object.fromEntries(['before', 'young', 'old'].map(a => [a, {n: group(a).length, km: Math.round(group(a).reduce((s, r) => s + r.km, 0))}])),
  kinds: KINDS.map(k => ({id: k.id, before: ratio(group('before'), k.id, 'near', 'share'), young: ratio(group('young'), k.id, 'near', 'share'), old: ratio(group('old'), k.id, 'near', 'share'), junction: ratio(withSpots, k.id, 'junction', 'shareJunction')})),
  open: Object.fromEntries([...group('old'), ...group('young')].map(r => [r.id, {km: r.km, first: r.first, n: Object.fromEntries(KINDS.filter(k => r.near[k.id]).map(k => [k.id, r.near[k.id]]))}])),
};

/* ---------- around the stations of city railways, open and being built ---------- */
const ringShare = JUNCTION ** 2 / (BAND[1] ** 2 - BAND[0] ** 2);
const aroundStations = status => transit.stations.filter(s => s.status === status && CITY.test(s.lineIds[0])).map(s => {
  const near = {}, far = {};
  for (const p of placesIn(grow([s.lng, s.lat, s.lng, s.lat], BAND[1]))) { if (!p.kind) continue; const m = Math.hypot((p.lng - s.lng) * kx(s.lat), (p.lat - s.lat) * DEG); if (m <= JUNCTION) count(near, p.kind); else if (m > BAND[0] && m <= BAND[1]) count(far, p.kind); }
  return {near, far, share: ringShare};
});
{
  const coming = aroundStations('construction'), open = aroundStations('operating');
  past.stations = {n: {before: coming.length, old: open.length}, kinds: KINDS.map(k => ({id: k.id, before: ratio(coming, k.id, 'near', 'share'), old: ratio(open, k.id, 'near', 'share')}))};
}

/* ---------- the past: companies registered before and after ---------- */
const units = [];
for (const f of readdirSync(join(FAMILY, 'administrativearea/data/subdistricts')).filter(f => /^[A-Z]{3}\.json$/.test(f))) for (const [code, , , , , , polys] of json(join(FAMILY, 'administrativearea/data/subdistricts', f)).units) {
  const areas = polys.map(rings => (Array.isArray(rings[0]) ? rings : [rings]).map(v => { let x = 0, y = 0; const out = []; for (let i = 0; i < v.length; i += 2) { x += v[i]; y += v[i + 1]; out.push([x / 1e5, y / 1e5]); } return out; }));
  units.push({code: Number(code), areas, box: boundsOfPaths(areas.map(a => a[0]))});
}
const registered = new Map();
for (const f of readdirSync(join(FAMILY, 'company/data/lists/a'))) for (const [, , sub, day] of json(join(FAMILY, 'company/data/lists/a', f)).rows) if (day) { const y = Math.floor(day / 10000), k = sub * 10000 + y; registered.set(k, (registered.get(k) || 0) + 1); }
const sumOf = (codes, from, to) => { let n = 0; for (const c of codes) for (let y = from; y <= to; y++) n += registered.get(c * 10000 + y) || 0; return n; };
const last = Number(ON.slice(0, 4)) - 1, opened = decrees.filter(d => { const r = rowOf(d); if (r?.work !== 'new' || roadState(r) !== 'open' || !r.first || !lines.has(d.id)) return false; const i = r.first - Number(ahead.meta.firstMap.slice(0, 4)); return r.seen[i] - (r.seen[i - 1] ?? 0) >= 30 && r.first - 1 + 2 <= last; });
const touches = (a, b, m) => { const [w, s, e, n] = grow(b, m); return a[0] <= e && a[2] >= w && a[1] <= n && a[3] >= s; }, checked = [];
for (const d of opened) {
  const paths = middle(lines.get(d.id)), points = along(paths, 50), box = boundsOfPaths(paths), year = rowOf(d).first - 1, span = Math.min(YEARS, last - year), through = [], round15 = [];
  const others = opened.filter(o => o !== d && Math.abs(rowOf(o).first - rowOf(d).first) <= YEARS).map(o => along(middle(lines.get(o.id)), 200));
  for (const u of units) {
    if (!touches(u.box, box, 15000)) continue;
    const inside = points.filter(p => u.areas.some(a => insideArea(p, a))).length * 50;
    if (inside >= 400) { through.push(u.code); continue; }
    if (inside) continue;
    const edge = Math.min(...u.areas.flatMap(a => a[0]).map(p => nearest(p, paths)));
    if (edge >= 2000 && edge <= 15000 && !others.some(o => o.some(p => u.areas.some(a => insideArea(p, a))))) round15.push(u.code);
  }
  if (!through.length || !round15.length) continue;
  const b = (sumOf(through, year - YEARS, year - 1) / YEARS) * span, a = sumOf(through, year + 1, year + span), cb = (sumOf(round15, year - YEARS, year - 1) / YEARS) * span, ca = sumOf(round15, year + 1, year + span);
  if (b && cb) checked.push({b, a, e: (b * ca) / cb});
}
{
  const x = rs => rs.reduce((s, r) => s + r.a, 0) / rs.reduce((s, r) => s + r.e, 0), random = draws(7), all = Array.from({length: DRAWS}, () => x(checked.map(() => checked[Math.floor(random() * checked.length)]))).sort((p, q) => p - q);
  past.companies = {roads: checked.length, faster: checked.filter(r => r.a > r.e).length, years: YEARS, before: Math.round(checked.reduce((s, r) => s + r.b, 0)), after: checked.reduce((s, r) => s + r.a, 0), expected: Math.round(checked.reduce((s, r) => s + r.e, 0)), x: round(x(checked)), lo: round(all[Math.floor(DRAWS * 0.025)]), hi: round(all[Math.floor(DRAWS * 0.975)])};
}

past.cases = json(join(ROOT, 'scripts/past-cases.json')).rows.map(({read, ...c}) => c);

/* ---------- write ---------- */
const commits = Object.fromEntries([...SETS, 'resident', 'company', 'administrativearea', 'transit'].sort().map(s => [s, commitOf(s)]));
const companyDay = json(join(FAMILY, 'company/data/lists/meta.json')).snapshot, demo = d => `https://citymeter.pages.dev/${d}/`, sources = [
  {th: `สถานที่จากเดโม CityMETER ${SETS.length} ชุด`, en: `Places of ${SETS.length} CityMETER demos`, url: 'https://citymeter.pages.dev/CityMETER/demos/', use: 'ใครอยู่ในเขต ริมถนน และรอบสถานี', useEn: 'who stands in a zone, along a road and around a station', checked: ON},
  {th: 'จำนวนคนตามทะเบียนบ้าน กระจายลงบ้านด้วยแบบจำลอง · เดโม Resident', en: 'People on house registers, shared over the homes by a model · Resident demo', url: demo('resident'), use: 'คนในเขตและรอบจุดพบ', useEn: 'people in a zone and around its gates', checked: ON},
  {th: 'สถานีรถไฟที่เปิดแล้วและกำลังสร้าง · เดโม Transit', en: 'Stations open and being built · Transit demo', url: demo('transit'), use: 'สถานีและสถานะของเส้นทาง', useEn: 'stations and whether the line runs', checked: ON},
  {th: 'สถานประกอบการในทะเบียนภาษีมูลค่าเพิ่ม · เดโม Company', en: 'Establishments on the VAT list · Company demo', url: demo('company'), use: 'กิจการจดทะเบียนใหม่ก่อนและหลังมีถนน', useEn: 'new registrations before and after a road', checked: companyDay},
  {th: `จำนวนที่ดินและสิ่งปลูกสร้างที่หน่วยงานรายงาน ${official.size} โครงการ`, en: `Land and structures reported by the agencies, ${official.size} projects`, url: null, use: 'ลิงก์และวันที่อยู่ในแผงของแต่ละฉบับ', useEn: 'link and date in the panel of each decree', checked: ON},
  {th: 'กรณีศึกษาหลังถนนเปิด: JICA และวิทยานิพนธ์ จุฬาฯ', en: 'Studies after a road opened: JICA and theses of Chulalongkorn University', url: null, use: 'ลิงก์อยู่ที่แต่ละกรณี', useEn: 'link beside each case', checked: ON},
];
const impact = {meta: {schema: 'citymeter-landexpropriation-impact/1', builtOn: ON, places: all.length, sets: SETS.length, commits, nearM: NEAR, bandM: BAND, junctionM: JUNCTION, aroundM: AROUND, companyDay, stationReachM: STATION_REACH, sources}, past, rail, zones};
const listed = {meta: {schema: 'citymeter-landexpropriation-impact-places/1', builtOn: ON, precision: PRECISION, groups: GROUPS.map(g => g.id), kinds: KINDS.map(k => k.id), where: WHERE}, rows};
const texts = [impact, listed].map(x => `${JSON.stringify(x)}\n`);
if (CHECK) { const same = OUT.map((f, i) => readFileSync(f, 'utf8') === texts[i]); console.log(same.every(Boolean) ? 'same bytes: 2 files' : `DIFFERENT: ${OUT.filter((_, i) => !same[i]).join(', ')}`); process.exit(same.every(Boolean) ? 0 : 1); }
OUT.forEach((f, i) => { writeFileSync(f, texts[i]); console.log(f.slice(ROOT.length + 1), texts[i].length, 'characters'); });
console.log(`${live.size} zones (${official.size} with official figures), rail ${JSON.stringify(Object.fromEntries(Object.entries(rail).map(([k, r]) => [k, `${r.state} ${r.n}`])))}, ${Object.values(rows).reduce((s, r) => s + r.names.length, 0)} places listed; past: ${JSON.stringify(past.roads)}; companies ${JSON.stringify(past.companies)}`);
