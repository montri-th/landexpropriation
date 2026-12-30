/**
 * Places of the sibling demos as one plain list, read with each demo's own code at a fixed commit, by its own default filter.
 * Used by build-impact.mjs only; nothing of it is published as it stands.
 *
 *   places(folder) → [{set, group, kind, name, lng, lat}]
 *
 *   folder   the clones of the demos, one sub-folder each
 *   group    what a place is for whoever asks who stands in a zone (js/impact.js GROUPS)
 *   kind     the roadside business it is, for whoever asks what came to the roads of past decrees (js/impact.js KINDS), or ''
 *
 * Left out: listings a demo holds back or counts in no total, places without a point, points that several listings of a set
 * share because the source knows only the locality (SHARED), and names that can be a person's (an owner-operated factory, a fuel station
 * named by its registered operator): the place counts, its name does not travel.
 */
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

/** More listings than this on one point of a set that places by locality: the point is the locality, not the place. */
const SHARED = 2;
const SHOPS = ['apparel', 'bank', 'beautyclinic', 'beautystores', 'carservice', 'cinematheatre', 'furniture', 'goldshops', 'hobbystores', 'massagespa', 'nail', 'nonbank', 'pet', 'playground', 'salonbarber', 'sportstores'];
const WORSHIP = /^(วัด|สำนักสงฆ์|ศาสนสถาน|ศาลเจ้า)/, OFFICES = new Set(['admin', 'police', 'fire', 'justice']);
export const SETS = Object.freeze(['condominium', 'housingestate', 'restaurant', 'grocery', 'pharmacy', 'fitness', 'opticalshops', 'camera', 'luxurybrands', ...SHOPS, 'shoppingcenter', 'hotel', 'factory', 'office', 'school', 'university', 'hospital', 'governmentoffice']);

export async function places(folder) {
  const load = (n, f) => import(pathToFileURL(join(folder, n, f)).href), json = (n, f) => JSON.parse(readFileSync(join(folder, n, f), 'utf8')), out = [];
  const clean = s => String(s ?? '').replace(/[\u200b\u200c\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  const add = (set, group, r, {name = r.name, lng = r.longitude ?? r.lon, lat = r.latitude ?? r.lat, kind = ''} = {}) => { if (Number.isFinite(lng) && Number.isFinite(lat)) out.push({set, group, kind, name: clean(name), lng, lat}); };
  /** Without the points that more than SHARED listings of the set stand on. */
  const own = (rows, at) => { const n = new Map(), key = r => { const [x, y] = at(r); return `${Number(x).toFixed(5)},${Number(y).toFixed(5)}`; }; for (const r of rows) n.set(key(r), (n.get(key(r)) || 0) + 1); return rows.filter(r => n.get(key(r)) <= SHARED); };
  const register = async (n, loader = 'load') => { const H = await load(n, 'tests/helpers.js'), M = await load(n, 'js/model.js'), L = H[loader](); return {L, M}; };

  { const {L, M} = await register('condominium'), rows = M.filterRecords(L.records.records, {}).filter(r => Number.isFinite(r.lon)); for (const r of own(rows, r => [r.lon, r.lat])) add('condominium', 'home', r, {kind: 'condo'}); }
  { const {L} = await register('housingestate'), rows = L.records.records.filter(r => Number.isFinite(r.lon) && !r.held); for (const r of own(rows, r => [r.lon, r.lat])) add('housingestate', 'home', r, {kind: 'estate'}); }
  { const {L, M} = await register('restaurant'); for (const r of M.filterRows(L.data.rows)) add('restaurant', 'food', r, {kind: r.brand && !r.brand.hold ? 'food' : ''}); }
  { const M = await load('grocery', 'js/model.js'), m = M.buildModel(...['grocery', 'areas', 'retail-refresh', 'register-refresh'].map(f => json('grocery', `data/${f}.json`)));
    for (const r of M.filterRows(m.rows)) add('grocery', 'shop', r, {name: r.name.toLowerCase().includes(String(r.brand).toLowerCase()) ? r.name : `${r.brand} ${r.name}`, kind: r.type === 'C_STORE' ? 'conv' : 'grocery'}); }
  { const {L, M} = await register('pharmacy'); for (const r of M.filterRows(L.data.rows)) if (r.licensed) add('pharmacy', 'shop', r, {kind: 'pharmacy'}); }
  { const {L, M} = await register('fitness'); for (const r of M.filterRows(L.data.rows)) if (r.status === 'listed') add('fitness', 'shop', r); }
  for (const [n, file, unpack] of [['opticalshops', 'optical', true], ['camera', 'camera'], ['luxurybrands', 'luxury']]) {
    const M = await load(n, 'js/model.js'), data = json(n, `data/${file}.json`);
    if (unpack) (await load(n, 'js/point-codec.js')).unpackPoints(data);
    for (const r of M.filterRows(data.rows)) add(n, 'shop', r, {name: r.name || r.venue || r.brand, lng: r.latitude == null ? null : r.longitude});
  }
  for (const n of SHOPS) {
    const M = await load(n, 'js/model.js'), file = json(n, 'data/shops.json'), data = file.packed ? (await load(n, 'js/rows.js')).unpackRows(file) : file;
    for (const r of M.filterRows(data.rows)) {
      if (r.cohort !== 'listed' || !M.isAdditive(r) || !M.hasPoint(r) || M.isUnverified(r)) continue;
      const name = clean(r.name), brand = clean(r.brand);
      add(n, 'shop', r, {name: !name ? brand : brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} · ${name}` : name, kind: {bank: 'bank', carservice: 'car', furniture: 'diy'}[n] || ''});
    }
  }
  { const M = await load('shoppingcenter', 'js/model.js'), data = json('shoppingcenter', 'data/venues.json'); M.prepareRows(data.rows);
    const operator = r => r.group === 'fuel' && /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(String(r.id));
    for (const r of M.filterVenues(data.rows)) if (M.hasPoint(r)) add('shoppingcenter', r.group === 'fuel' ? 'fuel' : 'market', r, {name: operator(r) ? '' : r.name, kind: r.group === 'fuel' ? 'fuel' : 'market'}); }
  { const {L, M} = await register('hotel'); for (const r of M.filterRows(L.data.rows)) add('hotel', 'stay', r, {kind: 'hotel'}); }
  { const {L, M} = await register('factory'); for (const r of M.filterRows(L.data.rows)) add('factory', 'work', r, {name: r.person ? '' : r.name, kind: 'factory'}); }
  { const {L, M} = await register('office'); for (const r of M.filterRows(L.data.rows)) add('office', 'work', r); }
  { const {L, M} = await register('school'); for (const r of M.filterRows(L.data.rows)) add('school', 'school', r, {kind: 'school'}); }
  { const {L, M} = await register('university'); for (const s of M.filterSites(L.data.sites, {})) add('university', 'school', s, {name: s.name || s.uni?.name}); }
  { const {L, M} = await register('hospital'); for (const r of M.filterRows(L.data.rows)) add('hospital', 'health', r); }
  { const {L, M} = await register('governmentoffice', 'loadAll'); for (const r of M.filterRows(L.data.rows)) {
    const type = String(r.type?.th || r.type || ''); if (r.groupId === 'religion' && WORSHIP.test(type)) add('governmentoffice', 'worship', r); else if (OFFICES.has(r.groupId)) add('governmentoffice', 'office', r); } }
  return once(out);
}
/** One listing a place: the same name within SAME metres, from another set or a second row of the same one, is dropped. */
const SAME = 60;
function once(list) {
  const seen = new Map(), key = s => s.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}\p{M}]+/gu, '');
  return list.filter(p => {
    const k = key(p.name);
    if (!k) return true;
    const same = seen.get(k), x = p.lng * 111320 * Math.cos((p.lat * Math.PI) / 180), y = p.lat * 110574;
    if (!same) { seen.set(k, [[x, y]]); return true; }
    if (same.some(([a, b]) => Math.hypot(a - x, b - y) < SAME)) return false;
    same.push([x, y]);
    return true;
  });
}
