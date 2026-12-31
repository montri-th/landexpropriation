/**
 * CityMETER · Land Expropriation — the data model. Pure: no DOM, no map.
 *
 * A decree (พ.ร.ฎ. กำหนดเขตที่ดินที่จะเวนคืน) sets a SURVEY zone: the area officers may survey for land to be taken. It is
 * never the land that was taken. Three facts are kept apart:
 *   term     — computed on the reader's day from the decree's own term (`end` = the anniversary of the day it took
 *              effect): `within` before that day, `past` from that day on, `unknown` where the data holds no term. It is
 *              a date, not a legal status; the legal status is always confirmed with the agency.
 *   line     — a drafted survey line exists or not; a decree without one is listed, never drawn.
 *   placing  — how far the printed map sits from today's roads (metres). `read`: the map's ink laid on today's road lines,
 *              null when the sheet holds too few roads to read, never 0. A line placed by crossings has held-out check
 *              points too (`checks`: how many, their RMS, the largest). An old map with no grid is placed by the
 *              directions of all its roads (`zone`: who accepted the place, how clear it was); it is read on today's
 *              road inside the zone, measured from the middle of the zone BEFORE that road helped the fit. `off` is the
 *              one shown first: that reading or the ink's, else the check points' RMS; `offBy` says which.
 *   reach    — how many of the subdistricts the decree names the line reaches (`named`: how many, reached as drafted,
 *              reached after aligning; null when the data holds no list): a line that misses one is traced only in part
 *              or placed elsewhere, and this shows it where no road can.
 */
import {PROVINCE_LIST, provinceByCode} from './provinces-list.js';
import {decodePolyline} from './polyline.js';

export {PROVINCE_LIST, provinceByCode};
export const METHODS = Object.freeze(['agency', 'grid', 'roads', 'bearing', 'match']);
export const TERMS = Object.freeze(['within', 'past', 'unknown']);
/** A reading above this many metres is worth a look before the line is used. */
export const LOOK_M = 100;
/** A zone reaches a named subdistrict when it enters its frame or stays within this many metres of it (today's simplified frames). */
export const REACH_M = 500;

/** Today in Thailand as YYYY-MM-DD (the decree's calendar), whatever the reader's own time zone. */
export const todayInBangkok = (now = new Date()) => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit'}).format(now);

export const termOf = (end, today) => (!end ? 'unknown' : end > today ? 'within' : 'past');

/** Whole days from `a` to `b` (ISO dates). */
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** Column rows → decree objects with their term on `today`, and what was looked up for them (`note`, data/decree-notes.json). */
export function decodeDecrees(raw, today, notes = null) {
  const at = Object.fromEntries(raw.cols.map((c, i) => [c, i]));
  return raw.rows.map((r, index) => {
    const d = {index};
    for (const c of raw.cols) d[c] = r[at[c]];
    d.term = termOf(d.end, today);
    d.year = Number(d.date.slice(0, 4));
    d.note = notes?.rows?.[d.id] || null;
    return d;
  });
}

/**
 * One version of a drawn line: {areas: [[ring…]…], lines: [path…], strips} with [lng, lat] points. `strips` has one entry per
 * area: {width in metres, paths along its middle} where the area is a long, narrow strip, null where it is not.
 */
export const decodeShape = (shape, precision = 6, middle = 5) => (shape ? {
  areas: shape.a.map(poly => poly.map(ring => decodePolyline(ring, precision))), lines: shape.l.map(p => decodePolyline(p, precision)),
  strips: shape.a.map((_, i) => (shape.w?.[i] ? {width: shape.w[i], paths: shape.m[i].map(p => decodePolyline(p, middle))} : null)),
} : null);

const SHEET = ['page', 'pack', 'offset', 'length', 'width', 'height', 'mPerPx', 'corners', 'alignedCorners', 'evidence', 'read', 'east', 'north'];
const pairs = flat => (flat ? [0, 2, 4, 6].map(i => [flat[i], flat[i + 1]]) : null);

/** Line rows → objects with both versions decoded; `best` is the road-aligned version when there is one. */
export function decodeLines(raw) {
  return raw.rows.map((r, index) => {
    const [draft, aligned] = [r.draft, r.aligned].map(s => decodeShape(s, raw.meta.precision, raw.meta.middle?.precision));
    const sheets = r.sheets.map((s, i) => {
      const o = {index: i};
      SHEET.forEach((k, j) => { o[k] = s[j]; });
      o.corners = pairs(o.corners); o.alignedCorners = pairs(o.alignedCorners);
      return o;
    });
    const rms = r.checks?.[1] ?? null, off = r.read ?? (rms === null ? null : Math.round(rms));
    return {...r, index, draft, aligned, sheets, off, offBy: r.read !== null ? (r.zone ? 'zone' : 'ink') : rms !== null ? 'points' : ''};
  });
}

/** How many of the subdistricts a decree names its line reaches, or null when the data holds no list of them. */
export const reachOf = (line, version = 'aligned') => (line?.named ? {named: line.named[0], reached: versionOf(line, version) === 'aligned' ? line.named[2] : line.named[1]} : null);
export const fallsShort = (line, version = 'aligned') => { const r = reachOf(line, version); return Boolean(r) && r.reached < r.named; };
/** data/places.json → the subdistricts of one decree, each with its frame and the zone's distance from it. */
export const decodePlaces = (raw, id) => (raw?.rows?.[id] || []).map(([i, draft, aligned]) => {
  const [code, name, district, at, rings] = raw.units[i];
  return {code, name, district, at, draft, aligned, rings: rings.map(r => decodePolyline(r, raw.meta.precision))};
});
export const distanceOf = (place, version) => (version === 'aligned' && place.aligned !== null ? place.aligned : place.draft);

export const versionOf = (line, version) => (version === 'aligned' && line.aligned ? 'aligned' : 'draft');
export const shapeOf = (line, version) => line[versionOf(line, version)];
export const pointOf = (line, version) => (versionOf(line, version) === 'aligned' && line.at2 ? line.at2 : line.at);
/** Every path of a shape (outer rings, holes, open lines), for walls and bounds. */
export const pathsOf = shape => [...shape.areas.flat(), ...shape.lines];

/** A strip narrower than this on the screen is drawn as the line along its middle, a wider one as the area it is. */
export const STRIP_PX = 9;
/** The map zoom from which a strip `width` metres wide is STRIP_PX pixels wide on the ground (Web Mercator, 512 px tiles). */
export const openZoom = (width, latitude, px = STRIP_PX) => Math.log2((40075016.686 * Math.cos((latitude * Math.PI) / 180) * px) / (512 * width));

/**
 * GeoJSON parts of a shape: {part: 'area' | 'edge' | 'middle', z, geometry}. An area is one part each; a strip has a second
 * part, the line along its middle, and both carry `z`, the zoom at which the page changes from the line to the area.
 * An open line has an edge only. Areas that are no strips and open lines have z = 0: they look the same at every zoom.
 */
export function partsOf(shape) {
  const out = [], z = s => Number(openZoom(s.width, s.paths[0][0][1]).toFixed(2));
  shape.areas.forEach((rings, i) => {
    const s = shape.strips?.[i];
    out.push({part: 'area', z: s ? z(s) : 0, geometry: {type: 'Polygon', coordinates: rings}});
    if (s) out.push({part: 'middle', z: z(s), geometry: {type: 'MultiLineString', coordinates: s.paths}});
  });
  if (shape.lines.length) out.push({part: 'edge', z: 0, geometry: {type: 'MultiLineString', coordinates: shape.lines}});
  return out;
}

export function boundsOfPaths(paths) {
  let b = null;
  for (const p of paths) for (const [x, y] of p) b = b ? [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)] : [x, y, x, y];
  return b;
}
export const mergeBounds = list => list.filter(Boolean).reduce((a, b) => (a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : [...b]), null);

const fold = s => String(s || '').toLowerCase().replace(/[๐-๙]/g, c => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(c))).replace(/\s+/g, ' ').trim();
/** Words a reader may search by: name, title, places, agency, id. */
export function searchText(d, agencyById) {
  const a = agencyById.get(d.agency), words = [d.name, d.title, d.id, a?.th, a?.en];
  for (const code of d.provinces) { const p = provinceByCode(code); words.push(p?.th, p?.en); }
  for (const list of Object.values(d.places || {})) for (const [district, subs] of list) { words.push(district); if (subs) words.push(...subs); }
  return fold(words.filter(Boolean).join(' '));
}

/**
 * The filtered decrees. f: {search, kind, agency, province, term, method}; method also takes `any` (a line exists),
 * `none` and `short` (the line misses a subdistrict the decree names). Search words are all required.
 */
export function filterDecrees(decrees, f, {lineOf, textOf}) {
  const words = fold(f.search).split(' ').filter(Boolean);
  return decrees.filter(d => {
    if (f.kind && d.kind !== f.kind) return false;
    if (f.agency && d.agency !== f.agency) return false;
    if (f.province && !d.provinces.includes(f.province)) return false;
    if (f.term && d.term !== f.term) return false;
    if (f.method) {
      const line = lineOf(d);
      if (f.method === 'none' ? line : f.method === 'any' ? !line : f.method === 'short' ? !fallsShort(line) : line?.method !== f.method) return false;
    }
    return !words.length || words.every(w => textOf(d).includes(w));
  });
}

/** The first finding: decrees still within their term, the provinces they name, the one named most, the next due. */
export function termFinding(decrees) {
  const within = decrees.filter(d => d.term === 'within').sort((a, b) => a.end.localeCompare(b.end) || a.id.localeCompare(b.id));
  const byProvince = new Map();
  for (const d of within) for (const p of d.provinces) byProvince.set(p, (byProvince.get(p) || 0) + 1);
  const top = [...byProvince].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] || null;
  return {within, count: within.length, provinces: byProvince.size, top: top ? {code: top[0], count: top[1]} : null, next: within[0] || null};
}

/** Lines that sit farthest from today's roads (as drafted), largest first; lines without any measure are left out. */
export const farthest = (decrees, lineOf) => decrees.map(d => ({d, line: lineOf(d)})).filter(x => Number.isFinite(x.line?.off)).sort((a, b) => b.line.off - a.line.off);

/** Decrees per province in the scope, most first. */
export function byProvince(decrees) {
  const n = new Map();
  for (const d of decrees) for (const p of d.provinces) n.set(p, (n.get(p) || 0) + 1);
  return [...n].map(([code, count]) => ({code, count})).sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
}

export const SORTS = Object.freeze(['date', 'far', 'due', 'name']);
/** Table and next/previous order. */
export function sortDecrees(decrees, sort, lineOf) {
  const read = d => lineOf(d)?.off ?? -1, rows = [...decrees];
  if (sort === 'far') rows.sort((a, b) => read(b) - read(a) || Number(Boolean(lineOf(b))) - Number(Boolean(lineOf(a))) || b.date.localeCompare(a.date));
  else if (sort === 'due') rows.sort((a, b) => (a.term === 'within' ? 0 : 1) - (b.term === 'within' ? 0 : 1) || (a.term === 'within' ? a.end.localeCompare(b.end) : (b.end || '').localeCompare(a.end || '')) || b.date.localeCompare(a.date));
  else if (sort === 'name') rows.sort((a, b) => a.name.localeCompare(b.name, 'th'));
  return rows;
}

/** Straight distance in metres between two [lng, lat] points. */
export function metres(a, b) {
  const k = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180) * 111320;
  return Math.hypot((a[0] - b[0]) * k, (a[1] - b[1]) * 110574);
}

/** Eight-way compass word for an east/north offset. */
export function heading(east, north) {
  const i = Math.round((((Math.atan2(east, north) * 180) / Math.PI + 360) % 360) / 45) % 8;
  return {th: ['เหนือ', 'ตะวันออกเฉียงเหนือ', 'ตะวันออก', 'ตะวันออกเฉียงใต้', 'ใต้', 'ตะวันตกเฉียงใต้', 'ตะวันตก', 'ตะวันตกเฉียงเหนือ'][i],
    en: ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][i]};
}
