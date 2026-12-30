/**
 * Who stands in a survey zone, who stands to gain from the road it is for, and what came to the roads of past decrees.
 * Pure: no DOM, no map. The numbers come from data/impact.json and data/impact-places.json (scripts/build-impact.mjs).
 *
 *   in a zone    places of the sibling demos inside the drafted outline, and those outside it but within the distance the line
 *                may be off (`edge`). Inside a survey zone is not taken: officers may survey there, and the zone is wider than
 *                the road. The list is what CityMETER knows: single houses and most small shops are in no register.
 *   people       names in house registers, shared over the homes by the Resident demo's model: “about”, never a count.
 *   junction     the gates of a zone: where a road meets a highway with a traffic count, or a station of a railway. Its counts
 *                hold everything within 500 m, in the zone or not; on the map only those outside the zone are marked, since they
 *                keep the site and have the new road at the door: a conclusion of the page, not a measured gain.
 *   official     what the agency, the cabinet or a paper that cites them reports will be taken, with its day and its page.
 *   rail         whether the railway a decree was made for runs or is being built, by the stations of the Transit demo.
 *   past         how many times as many businesses stand within 250 m of a road as on the same area 1–3 km from it: before there
 *                is a road, and thirteen years or more after it opened. Different roads, so it shows where they gather, not
 *                what one road caused.
 */
import {decodePolyline} from './polyline.js';

/** Code points of the shared pictograms (js/shell/market-icons.woff2), by the name of a sibling demo. */
export const GLYPH = Object.freeze({housingestate: 'E58A', school: 'E80C', hospital: 'E548', temple: 'EAB3', governmentoffice: 'E84F', factory: 'EBBC', hotel: 'EFDF', shoppingcenter: 'E54C', road: 'EF3B', grocery: 'E8CC', restaurant: 'E56C', furniture: 'EFED', carservice: 'EA56', pharmacy: 'E550', bank: 'E2EB', condominium: 'EA40', people: 'F8D9'});
/** Who a place is for the reader who asks about risk, in reading order. `icon`: the shared pictogram of a sibling demo. */
export const GROUPS = Object.freeze([
  {id: 'home', icon: 'housingestate', th: 'หมู่บ้านและคอนโด', en: 'Housing estates and condominiums'},
  {id: 'school', icon: 'school', th: 'สถานศึกษา', en: 'Schools'},
  {id: 'health', icon: 'hospital', th: 'สถานพยาบาล', en: 'Hospitals and clinics'},
  {id: 'worship', icon: 'temple', th: 'ศาสนสถาน', en: 'Places of worship'},
  {id: 'office', icon: 'governmentoffice', th: 'หน่วยงานรัฐ', en: 'Public offices'},
  {id: 'work', icon: 'factory', th: 'โรงงานและสำนักงาน', en: 'Factories and offices'},
  {id: 'stay', icon: 'hotel', th: 'ที่พัก', en: 'Places to stay'},
  {id: 'market', icon: 'shoppingcenter', th: 'ศูนย์การค้าและตลาด', en: 'Malls and markets'},
  {id: 'fuel', icon: 'road', th: 'ปั๊มน้ำมัน', en: 'Fuel stations'},
  {id: 'shop', icon: 'grocery', th: 'ร้านค้าและบริการ', en: 'Shops and services'},
  {id: 'food', icon: 'restaurant', th: 'ร้านอาหาร', en: 'Restaurants'},
]);
export const GROUP = Object.freeze(Object.fromEntries(GROUPS.map(g => [g.id, g])));
/** Public places: whoever answers for a district looks at these first. */
export const PUBLIC = Object.freeze(['school', 'health', 'worship', 'office']);
/** What a lender holds or lends to. */
export const COLLATERAL = Object.freeze(['home', 'work', 'stay', 'market', 'fuel']);
/** Roadside businesses: what the past of each is counted by. */
export const KINDS = Object.freeze([
  {id: 'fuel', icon: 'road', th: 'ปั๊มน้ำมัน', en: 'Fuel stations'},
  {id: 'diy', icon: 'furniture', th: 'ร้านวัสดุและของใช้ในบ้าน', en: 'Home and DIY stores'},
  {id: 'grocery', icon: 'grocery', th: 'ซูเปอร์และไฮเปอร์มาร์เก็ต', en: 'Super- and hypermarkets'},
  {id: 'food', icon: 'restaurant', th: 'ร้านอาหารเชน', en: 'Chain restaurants'},
  {id: 'car', icon: 'carservice', th: 'บริการรถยนต์', en: 'Car service'},
  {id: 'estate', icon: 'housingestate', th: 'หมู่บ้านจัดสรร', en: 'Housing estates'},
  {id: 'pharmacy', icon: 'pharmacy', th: 'ร้านยาเชน', en: 'Pharmacies'},
  {id: 'bank', icon: 'bank', th: 'สาขาธนาคาร', en: 'Bank branches'},
  {id: 'market', icon: 'shoppingcenter', th: 'ศูนย์การค้าและตลาด', en: 'Malls and markets'},
  {id: 'hotel', icon: 'hotel', th: 'ที่พัก', en: 'Places to stay'},
  {id: 'conv', icon: 'grocery', th: 'ร้านสะดวกซื้อ', en: 'Convenience stores'},
  {id: 'condo', icon: 'condominium', th: 'คอนโด', en: 'Condominiums'},
  {id: 'factory', icon: 'factory', th: 'โรงงาน', en: 'Factories'},
]);
export const KIND = Object.freeze(Object.fromEntries(KINDS.map(k => [k.id, k])));

/** What the page knows of one zone, or null when the file holds none: {inside, edge, people, junctions, of(group)}. */
export function impactOf(impact, id) {
  const z = impact?.zones?.[id];
  if (!z) return null;
  const of = g => ({inside: z.in[g] || 0, edge: z.edge[g] || 0}), sum = o => Object.values(o).reduce((a, n) => a + n, 0);
  return {inside: sum(z.in), edge: sum(z.edge), people: z.people, of, groups: GROUPS.filter(g => z.in[g.id] || z.edge[g.id]), junctions: z.junctions || [], along: z.along || {}};
}
/** Several zones as one: places are counted once a zone, so a place in two zones counts in both. */
export function impactOfAll(impact, ids) {
  const list = ids.map(id => impactOf(impact, id)).filter(Boolean), of = g => list.reduce((a, z) => ({inside: a.inside + z.of(g).inside, edge: a.edge + z.of(g).edge}), {inside: 0, edge: 0});
  return {zones: list.length, withAny: list.filter(z => z.inside).length, inside: list.reduce((a, z) => a + z.inside, 0), edge: list.reduce((a, z) => a + z.edge, 0), people: list.reduce((a, z) => a + z.people, 0), of, groups: GROUPS.filter(g => of(g.id).inside)};
}
/** data/impact-places.json → the places of one zone: {group, kind, name, at: [lng, lat], where: 'in' | 'edge' | 'junction'}. */
export function placesOf(raw, id) {
  const z = raw?.rows?.[id];
  if (!z) return [];
  const at = decodePolyline(z.at, raw.meta.precision);
  return z.names.map((name, i) => ({name, at: at[i], group: raw.meta.groups[z.group[i]], kind: raw.meta.kinds[z.kind[i]] || '', where: raw.meta.where[z.where[i]]}));
}
/** People in round words: the model behind them is not good to the last person. */
export const roundPeople = n => { if (n < 10) return Math.round(n); const p = 10 ** Math.max(1, Math.floor(Math.log10(n)) - 1); return Math.round(n / p) * p; };
/** Businesses that gather along roads once they have been open for long, the strongest first: the whole range lies above the land around. */
export const gather = past => past.kinds.filter(k => k.old.lo > 1).sort((a, b) => b.old.x - a.old.x);
/** Whether a road lets the land along it in: a tolled expressway, a motorway or a railway only does at its ramps and stations. */
export const opensLand = (d, row) => !(['expressway', 'rail', 'water', 'airport'].includes(d.kind) || row?.type === 'expressway' || /^(สร้าง)?ทางหลวงพิเศษ/.test(d.name));
