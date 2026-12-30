/**
 * What the page speaks of while nothing is open: it depends on who is reading. Pure: no DOM, no map.
 *
 *   branch  opens branches along roads: the new roads on their way (thick where they are being built, dashed where not)
 *   land    buys or develops land: the zones whose term still runs
 *   bank    takes land as collateral: those, and the zones whose term is over but which may be decreed again (dashed)
 *   local   answers for a district: the districts named by the decrees within their term
 *
 * Everything else on the map is thin and quiet. A topic follows the reader's filters; without any zone left it is null, and the
 * map shows what the filter found.
 */
import {watchList} from './ahead.js';

/** {role, all: [{d, thick, x}], list: those with a line, onMap: Map(id → item) of these, districts: [{code, province, name, nameEn, shape, decrees}] | null, names: how many districts the decrees name} */
export function topicOf(role, {scope, lineOf, coming, rowOf, linkOf, today, railOf, decrees = [], districts = null}) {
  const within = scope.filter(d => d.term === 'within').map(d => ({d, thick: true, x: null}));
  const all = role === 'branch' ? coming.map(x => ({d: x.d, thick: x.state === 'building', x})) : role === 'bank' ? [...within, ...watchList(scope, rowOf, linkOf, today, railOf).map(d => ({d, thick: false, x: null}))] : within;
  const list = all.filter(t => lineOf(t.d));
  if (!list.length) return null;
  const topic = {role, all, list, onMap: new Map(list.map(t => [t.d.id, t])), districts: null, names: 0};
  if (role === 'local') {
    topic.names = namedDistricts(all.map(t => t.d)).length;
    if (districts?.length) { const at = new Set(all.map(t => t.d.index)); topic.districts = districts.map(x => ({...x, decrees: x.decrees.filter(i => at.has(i)).map(i => decrees[i])})).filter(x => x.decrees.length); }
  }
  return topic;
}
/** The districts the decrees name, each once: [{province, district, subs, decrees}], in the order of the decrees. */
export function namedDistricts(list) {
  const out = new Map();
  for (const d of list) for (const [province, rows] of Object.entries(d.places || {})) for (const [district, subs] of rows) {
    const key = `${province}|${district}`, x = out.get(key) || out.set(key, {province, district, subs: new Set(), whole: false, decrees: []}).get(key);
    if (subs?.length) for (const s of subs) x.subs.add(s); else x.whole = true;
    if (!x.decrees.includes(d)) x.decrees.push(d);
  }
  return [...out.values()].map(x => ({...x, subs: [...x.subs]}));
}
export const provincesOf = list => new Set(list.flatMap(t => t.d.provinces)).size;
