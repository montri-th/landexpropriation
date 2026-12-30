/**
 * What the page says about the years ahead, and about one piece of land. Pure: no DOM, no map.
 *
 * Every look ahead rests on what happened to earlier decrees, counted map by map, and each count travels with its total:
 *   road state — is there a road along the middle of a survey zone today? `open` (six tenths of it or more), `partly`,
 *                `notyet`, `building` (seen on the map, or reported by the agency), `widen` (the road was there before
 *                the decree), `unread` (the line is not placed well enough to say, or its outline was completed by hand and the road along it waits to be measured again, `row.stale`). Never a guess: null means no road work.
 *   chance     — of the zones in the same state on an earlier map, how many had a road four years later. The latest round
 *                is shown first, because the earlier rounds promised more than came true (data/ahead.json `rounds`).
 *   allowance  — a road the Department of Highways is building gets the time that contracts this far along still took: a
 *                quarter of the work left has meant about one more year, three left about four. The date of the contract is
 *                always told first; half of them ran past it.
 *   traffic    — next years are the last count with the range that eight in ten counting points stayed in. A straight
 *                line did worse on past years, so none is drawn.
 *   a point    — inside a drafted zone, at its edge, or outside; never "clear": decrees of the district without a line
 *                are always listed with it.
 */
import {decodePolyline} from './polyline.js';
import {shapeOf, versionOf} from './model.js';

export const BAR = 0.6;
export const SOME = 0.2;
export const ROLES = Object.freeze(['branch', 'land', 'bank', 'local']);
const BEFORE_BUILDING = new Set(['land', 'budget', 'approve', 'stopped']);
export const STATES = Object.freeze(['building', 'notyet', 'partly', 'open', 'widen', 'unread']);
/** A checked point looks this far around itself for zones and counted highways (metres). */
export const NEAR_M = 2000;
export const ROADS_M = 5000;
/** New roads on their way are looked for this far out: far enough to take traffic off the road a branch stands on. */
export const COMING_M = 10000;
const DEG = 110574;

/* ---------- roads in the zones ---------- */

/** State of the road a decree is for, from its row in data/ahead.json; null when the decree is not for a road. */
export function roadState(row) {
  if (!row?.work) return null;
  const stage = row.project?.stage;
  if (stage === 'build') return 'building';
  if (stage === 'opened') return 'open';
  // An agency still buying land or waiting for approval is believed over a map that draws the road as begun, or that shows
  // older streets along the zone.
  if (BEFORE_BUILDING.has(stage) && row.work !== 'widen') return (row.today ?? 0) >= SOME ? 'partly' : 'notyet';
  if (row.build && (row.today ?? 0) < BAR) return 'building';
  if (row.today === undefined || row.today === null) return 'unread';
  if (row.work === 'widen') return 'widen';
  return row.today >= BAR ? 'open' : row.today >= SOME ? 'partly' : 'notyet';
}

/** How often a zone in this state had a road within four years: the latest round, and the rounds before it. */
export function chanceOf(state, open, decreeAge = 0) {
  if (state === 'building') return {hit: open.buildFirst[0], of: open.buildFirst[1], median: open.buildToRoad.median, max: open.buildToRoad.max};
  if (state !== 'notyet' && state !== 'partly') return null;
  const key = decreeAge < 10 ? 'young' : 'old', rounds = open.rounds.map(([from, to, c]) => ({from, to, hit: c[key][0], of: c[key][1]}));
  const last = rounds[rounds.length - 1], before = rounds.slice(0, -1).reduce((a, r) => ({hit: a.hit + r.hit, of: a.of + r.of}), {hit: 0, of: 0});
  return {hit: last.hit, of: last.of, from: last.from, to: last.to, before};
}
/** The same two shares for every zone without building in sight, whatever its age. */
export function quietChance(open) {
  const sum = list => list.reduce((a, [, , c]) => ({hit: a.hit + c.young[0] + c.old[0], of: a.of + c.young[1] + c.old[1]}), {hit: 0, of: 0});
  return {last: sum(open.rounds.slice(-1)), before: sum(open.rounds.slice(0, -1)), from: open.rounds[open.rounds.length - 1][0], to: open.rounds[open.rounds.length - 1][1]};
}

/** The last day a date can mean: “2028” → 2028-12-31, “2028-11” → 2028-11-30. */
export const lastDay = iso => (!iso ? '' : iso.length === 4 ? `${iso}-12-31` : iso.length === 7 ? new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5)), 0)).toISOString().slice(0, 10) : iso);
/**
 * How long to allow for a road under construction, or null. Only for contracts of the Department of Highways (`doh`), whose
 * November reports were followed for seven years: {until, years, done, band: [from, to], all, fresh}. `done` is the slowest
 * section, since the road is through when the last one is; `all` and `fresh` say how many contracts in that band, of every
 * kind and of new roads and bypasses alone, were finished within `years`.
 */
export function allowance(project, contracts) {
  if (!contracts || project?.stage !== 'build' || !project.doh || !project.done) return null;
  const done = project.done[0], i = contracts.bands.findIndex(([lo, hi]) => done >= lo && (done < hi || hi === 100));
  if (i < 0) return null;
  const [lo, hi, years, shares] = contracts.bands[i], count = ([hit, of]) => ({hit, of}), [y, m = '12'] = project.asOf.split('-');
  return {until: `${Number(y) + years}-${m}`, years, done, band: [lo, hi], all: count(shares[years - 1]), fresh: count(contracts.newRoads.bands[i][years - 1])};
}
/** Budget years of the national plan that begin more than this many years from now are not a road on its way soon. */
export const FAR_YEARS = 4;
const ORDER = {build: 0, budget: 1, land: 2, approve: 3, unknown: 4};
/** A decree this old whose road is still missing is no longer called a road on its way, unless its agency reports work. */
export const OLD_YEARS = 15;
/**
 * Decrees for a new road that is not there yet. `group`: building (the agency or the map says so) · waiting · old (over
 * fifteen years without a road and no word from the agency) · stopped (the agency's plan drops it); `far` marks a waiting
 * road whose budget begins more than four years on. Those being built come first, by the day to count on (the allowance,
 * else the agency's date while it is still ahead), then by how far the work has come; the rest by stage and by the day of
 * the decree. A decree whose project was decreed again is left out when the later zone is drawn (`newer`): one road, one row.
 */
export function roadsNotThere(decrees, rowOf, today, newer = () => null, contracts = null) {
  const out = [], year = Number(today.slice(0, 4));
  for (const d of decrees) {
    const row = rowOf(d), state = roadState(row), project = row?.project || null;
    if (newer(d)) continue;
    if (state !== 'building' && state !== 'notyet' && state !== 'partly') continue;
    const group = state === 'building' ? 'building' : project?.stage === 'stopped' ? 'stopped' : !project && year - Number(d.date.slice(0, 4)) - (today.slice(5) < d.date.slice(5) ? 1 : 0) >= OLD_YEARS ? 'old' : 'waiting';
    const allow = allowance(project, contracts), due = lastDay(project?.due?.[0]);
    out.push({d, row, state, group, project, allow, far: group === 'waiting' && Boolean(project?.plan) && project.plan[0] > year + FAR_YEARS, count: allow ? lastDay(allow.until) : due >= today ? due : '', done: project?.done || null});
  }
  const place = {building: 0, waiting: 1, stopped: 2, old: 3}, rank = x => place[x.group] * 10 + (x.group === 'waiting' ? (x.far ? 9 : ORDER[x.project?.stage] ?? 4) : 0);
  return out.sort((a, b) => rank(a) - rank(b) || (a.count || '9999').localeCompare(b.count || '9999') || (b.done?.[0] || 0) - (a.done?.[0] || 0) || b.d.date.localeCompare(a.d.date) || a.d.id.localeCompare(b.d.id));
}
/** The new roads on their way: being built, or waiting and decreed within the last fifteen years. */
export const roadsAhead = (decrees, rowOf, today, newer, contracts) => roadsNotThere(decrees, rowOf, today, newer, contracts).filter(x => x.group === 'building' || x.group === 'waiting');
/** For this many years after a decree the same project was looked for again (data/ahead.json `renew.withinYears`). */
export const WATCH_YEARS = 8;
/**
 * Decrees whose term is over (or not known) and which may still come back: published within the last WATCH_YEARS years, no
 * later decree of the same project found, no road in place and no railway running (`railOf`: data/impact.json `rail`). The page cannot tell whether the land has been paid for; that is
 * the question a lender takes to the agency. Newest first.
 */
export const watchList = (decrees, rowOf, linkOf, today, railOf = () => null) => { const from = `${Number(today.slice(0, 4)) - WATCH_YEARS}${today.slice(4)}`; return decrees.filter(d => d.term !== 'within' && d.date >= from && !linkOf(d)?.next && roadState(rowOf(d)) !== 'open' && railOf(d)?.state !== 'open').sort((x, y) => y.date.localeCompare(x.date) || x.id.localeCompare(y.id)); };

/* ---------- highways ---------- */

const HW = ['route', 'section', 'name', 'province', 'km', 'counts', 'lines'];
const highway = (index, r) => { const o = {index}; HW.forEach((k, i) => { o[k] = r[i]; }); o.number = String(Number(o.route)); o.last = o.counts[o.counts.length - 1]; return o; };
/** Every counted section with its centre line (data/highways.json). */
export const decodeHighways = raw => raw.rows.map((r, index) => highway(index, r));
/** The sections the drawn zones meet, without lines (data/ahead.json): `index` points into data/highways.json. */
export const zoneHighways = ahead => ahead.highways.map(([index, ...r]) => highway(index, r));
export const linesOf = (h, precision = 4) => (h.paths ??= h.lines.map(s => decodePolyline(s, precision)));
/** The count `years` ahead: the last count with the range of eight in ten and the middle one. */
export function countAhead(h, change, years = 3) {
  const c = change[years];
  return c ? {low: h.last * c[0], mid: h.last * c[1], high: h.last * c[2]} : null;
}
/** Change since a year of the record, or null when either end was not counted. */
export function changeSince(h, years, from) {
  const a = h.counts[years.indexOf(from)];
  return a ? h.last / a - 1 : null;
}

/* ---------- distances ---------- */

/** Local metres around a point: east and north. */
const local = ([lng, lat]) => { const k = Math.cos((lat * Math.PI) / 180) * 111320; return p => [(p[0] - lng) * k, (p[1] - lat) * DEG]; };
/** {edge, at}: metres from a point to a path, and the place on it that is nearest. */
export function nearestOnPath(point, path) {
  const f = local(point), best = {edge: Infinity, at: null};
  if (!path.length) return best;
  let a = f(path[0]);
  for (let i = path.length > 1 ? 1 : 0; i < path.length; i++) {
    const b = f(path[i]), dx = b[0] - a[0], dy = b[1] - a[1], n = dx * dx + dy * dy, t = n ? Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / n)) : 0, edge = Math.hypot(a[0] + t * dx, a[1] + t * dy);
    if (edge < best.edge) { const p = path[Math.max(0, i - 1)], q = path[i]; best.edge = edge; best.at = [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]; }
    a = b;
  }
  return best;
}
export const distanceToPath = (point, path) => nearestOnPath(point, path).edge;
export function insideRing([x, y], ring) {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd;
  }
  return odd;
}
export const insideArea = (point, rings) => rings.length > 0 && insideRing(point, rings[0]) && !rings.slice(1).some(h => insideRing(point, h));
/** {inside, edge, at}: whether the point lies in the shape, metres to its nearest outline, and the nearest place on it. */
export function placeInShape(point, shape) {
  let best = {edge: Infinity, at: null};
  for (const path of [...shape.areas.flat(), ...shape.lines]) { const n = nearestOnPath(point, path); if (n.edge < best.edge) best = n; }
  return {inside: shape.areas.some(a => insideArea(point, a)), ...best};
}
/** Metres a drafted line may be off: what was measured for the way it was placed, never less than 50. */
export function lineMargin(line, version = 'aligned') {
  if (versionOf(line, version) === 'aligned') return 100;
  if (line.zone) return line.zone.margin ?? Math.max(50, Math.round(line.zone.after ?? line.read ?? 100));
  return line.off === null || line.off === undefined ? 200 : Math.min(500, Math.max(50, Math.round(line.off)));
}

/* ---------- one point ---------- */

const THAILAND = {south: 5.5, north: 20.6, west: 97.2, east: 105.8};
const inThailand = (lat, lng) => lat > THAILAND.south && lat < THAILAND.north && lng > THAILAND.west && lng < THAILAND.east;
const number = '(-?\\d{1,3}(?:\\.\\d+)?)';
/** [lng, lat] from what people paste: "13.75, 100.50", a map address holding the pair, or degrees with minutes and seconds. */
export function parsePoint(text) {
  const s = String(text || '').trim().replace(/[๐-๙]/g, c => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(c)));
  const pairs = [];
  let m = new RegExp(`!3d${number}!4d${number}`).exec(s);
  if (m) pairs.push([m[1], m[2]]);
  m = new RegExp(`@${number},${number}`).exec(s);
  if (m) pairs.push([m[1], m[2]]);
  m = /(\d{1,3})\s*°\s*(\d{1,2})\s*['′]\s*(\d{1,2}(?:\.\d+)?)\s*["″]?\s*([NS])[\s,]*(\d{1,3})\s*°\s*(\d{1,2})\s*['′]\s*(\d{1,2}(?:\.\d+)?)\s*["″]?\s*([EW])/i.exec(s);
  if (m) pairs.push([(Number(m[1]) + m[2] / 60 + m[3] / 3600) * (/s/i.test(m[4]) ? -1 : 1), (Number(m[5]) + m[6] / 60 + m[7] / 3600) * (/w/i.test(m[8]) ? -1 : 1)]);
  let plain = s;
  try { plain = decodeURIComponent(s); } catch { /* not an encoded address */ }
  m = new RegExp(`(?:^|[^\\d.])${number}\\s*[,\\s]\\s*${number}(?:$|[^\\d.])`).exec(` ${plain} `);
  if (m) pairs.push([m[1], m[2]]);
  for (const [a, b] of pairs) {
    const x = Number(a), y = Number(b);
    if (inThailand(x, y)) return [y, x];
    if (inThailand(y, x)) return [x, y];
  }
  return null;
}
export const pointText = ([lng, lat]) => `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

export function decodeDistricts(raw) {
  return raw.rows.map(([code, province, name, nameEn, decrees, shape]) => ({code, province, name, nameEn, decrees, shape}));
}
export const areasOf = (district, precision = 4) => (district.areas ??= district.shape.map(poly => poly.map(r => decodePolyline(r, precision))));
export const districtAt = (point, districts, precision = 4) => districts.find(d => areasOf(d, precision).some(a => insideArea(point, a))) || null;

/**
 * What is known around a point. decrees with a line: inside / edge / near (≤ 2 km), nearest first; decrees of the same
 * district that have no line; new roads still to come within 10 km; counted highways within 5 km.
 * `verdict`: in · edge · near · none (none drawn within 2 km).
 */
export function checkPoint(point, {decrees, lineOf, districts = null, highways = null, coming = [], version = 'aligned'}) {
  const zones = [], reach = m => [m / (111320 * Math.cos((point[1] * Math.PI) / 180)), m / DEG], within = (line, [x, y]) => point[0] > line.box[0] - x && point[0] < line.box[2] + x && point[1] > line.box[1] - y && point[1] < line.box[3] + y;
  const box = reach(NEAR_M), wide = reach(COMING_M);
  for (const d of decrees) {
    const line = lineOf(d);
    if (!line || !within(line, box)) continue;
    const {inside, edge, at} = placeInShape(point, shapeOf(line, version)), margin = lineMargin(line, version);
    if (!inside && edge > NEAR_M) continue;
    zones.push({d, line, inside, edge: Math.round(edge), at, margin, verdict: edge <= margin ? 'edge' : inside ? 'in' : 'near'});
  }
  const rank = {in: 0, edge: 1, near: 2}, term = {within: 0, unknown: 1, past: 2};
  zones.sort((a, b) => rank[a.verdict] - rank[b.verdict] || (a.verdict === 'near' ? a.edge - b.edge : term[a.d.term] - term[b.d.term] || a.edge - b.edge));
  const district = districts ? districtAt(point, districts) : null;
  const undrawn = district ? district.decrees.map(i => decrees[i]).filter(d => d && !lineOf(d)).sort((a, b) => b.date.localeCompare(a.date)) : [];
  const roads = highways ? highways.map(h => ({h, distance: Math.min(...linesOf(h).map(p => distanceToPath(point, p)))})).filter(x => x.distance <= ROADS_M).sort((a, b) => a.distance - b.distance).slice(0, 3) : [];
  const seen = new Set(zones.map(z => z.d.id)), next = [];
  for (const x of coming) {
    const line = lineOf(x.d);
    if (!line || seen.has(x.d.id) || !within(line, wide)) continue;
    const {edge} = placeInShape(point, shapeOf(line, version));
    if (edge <= COMING_M) next.push({...x, distance: Math.round(edge)});
  }
  next.sort((a, b) => a.distance - b.distance);
  return {point, zones, district, undrawn, roads, coming: next, verdict: zones[0]?.verdict || 'none'};
}

/* ---------- people ---------- */

/** Registered people of a district: the last count, and the projection of the last year with its range. */
export function peopleOf(doc, code) {
  const key = Object.keys(doc?.areas || {}).find(k => k.endsWith(`/D/${code}`)), a = key && doc.areas[key]?.tot;
  if (!a) return null;
  const h = doc.time.history, p = doc.time.projection, end = a.projection[a.projection.length - 1];
  return {from: h[h.length - 1], now: a.history[a.history.length - 1], to: p[p.length - 1], mid: end[0], low: end[1], high: end[2], first: h[0], past: a.history, next: a.projection.map(x => x[0])};
}
