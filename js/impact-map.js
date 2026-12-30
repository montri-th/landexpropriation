/**
 * Marks of who stands in and around the open zone, and the districts a reader answers for.
 *
 *  - Places: a round badge with the pictogram of its kind. Filled in the zone's colour = inside the drafted line; the zone's
 *    colour as a ring only = at the edge, where the line cannot say; dark ring = outside, near a crossing with a counted road.
 *    The map drops badges that would cover each other, public places and homes last to go; names come at a closer look.
 *  - A crossing: the ring within which the panel counts.
 *  - Districts named by the decrees the page speaks of: a light frame each, with its name.
 */
import {GLYPH, GROUP, GROUPS, KIND} from './impact.js';
import {L} from './words.js';

const PLACES = 'impact-places', PLACES_LAYER = 'impact-places-badge', RING = 'impact-ring', RING_FILL = 'impact-ring-fill', RING_LINE = 'impact-ring-line';
const DISTRICTS = 'topic-districts', DISTRICT_NAMES = 'topic-district-names', DISTRICT_FILL = 'topic-district-fill', DISTRICT_LINE = 'topic-district-line', DISTRICT_NAME = 'topic-district-name';
const FONT = '"CityMETER Market Icons"', empty = {type: 'FeatureCollection', features: []}, cssVar = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
const fontOf = map => (map.getStyle()?.layers || []).find(l => l.type === 'symbol' && l.layout?.['text-font'])?.layout['text-font'] || ['Noto Sans Regular'];

/** The pictogram font, once; without it a badge is a plain dot. */
let fontTask = null;
export const pictograms = () => (fontTask ??= (document.fonts?.load ? document.fonts.load(`300 20px ${FONT}`, '\uE58A').then(list => list.length > 0, () => false) : Promise.resolve(false)));

/** One badge as pixels at twice its size. */
function badge(code, {fill, ring, ink}, ready) {
  const size = 28, k = 2, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size * k;
  const c = canvas.getContext('2d', {willReadFrequently: true});
  c.scale(k, k);
  c.beginPath(); c.arc(size / 2, size / 2, size / 2 - 2.5, 0, Math.PI * 2);
  c.fillStyle = fill; c.fill();
  c.lineWidth = 2; c.strokeStyle = ring; c.stroke();
  c.fillStyle = ink;
  if (ready) { c.font = `300 17px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String.fromCodePoint(parseInt(code, 16)), size / 2, size / 2 + 0.5); }
  else { c.beginPath(); c.arc(size / 2, size / 2, 4, 0, Math.PI * 2); c.fill(); }
  return c.getImageData(0, 0, canvas.width, canvas.height);
}

/** Points of a circle of `m` metres round a place. */
function circle([lng, lat], m, n = 72) {
  const x = m / (111320 * Math.cos((lat * Math.PI) / 180)), y = m / 110574;
  return Array.from({length: n + 1}, (_, i) => [lng + x * Math.cos((i / n) * 2 * Math.PI), lat + y * Math.sin((i / n) * 2 * Math.PI)]);
}
/** The middle of the largest part of a district, where its name goes. */
function middleOf(parts) {
  let best = null, most = -1;
  for (const [ring] of parts) { let a = 0, x = 0, y = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]; a += f; x += (ring[j][0] + ring[i][0]) * f; y += (ring[j][1] + ring[i][1]) * f; } if (Math.abs(a) > most) { most = Math.abs(a); best = [x / (3 * a), y / (3 * a)]; } }
  return best;
}
const RANK = Object.fromEntries(GROUPS.map((g, i) => [g.id, i]));

export function installImpactLayers(map, {beforeId} = {}) {
  const ink = cssVar('--map-marker-stroke', '#182327'), halo = cssVar('--map-marker-halo', '#FFFFFF'), frame = cssVar('--series-5-ink', '#007047'), font = fontOf(map), before = beforeId && map.getLayer(beforeId) ? beforeId : undefined;
  map.addSource(DISTRICTS, {type: 'geojson', data: empty, tolerance: 0.2});
  map.addSource(DISTRICT_NAMES, {type: 'geojson', data: empty});
  map.addLayer({id: DISTRICT_FILL, type: 'fill', source: DISTRICTS, paint: {'fill-color': frame, 'fill-opacity': 0.14, 'fill-antialias': false}}, before);
  map.addLayer({id: DISTRICT_LINE, type: 'line', source: DISTRICTS, layout: {'line-join': 'round'}, paint: {'line-color': frame, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.8, 10, 1.8]}}, before);
  map.addSource(RING, {type: 'geojson', data: empty});
  map.addLayer({id: RING_FILL, type: 'fill', source: RING, paint: {'fill-color': ink, 'fill-opacity': ['case', ['==', ['get', 'on'], 1], 0.08, 0]}}, before);
  map.addLayer({id: RING_LINE, type: 'line', source: RING, layout: {'line-join': 'round'}, paint: {'line-color': ink, 'line-width': ['case', ['==', ['get', 'on'], 1], 2.4, 1.4], 'line-dasharray': [2, 1.6]}}, before);
  map.addSource(PLACES, {type: 'geojson', data: empty});
  map.addLayer({id: PLACES_LAYER, type: 'symbol', source: PLACES, minzoom: 10.5, layout: {
    'icon-image': ['get', 'image'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 10.5, 0.5, 13, 0.72, 16, 1], 'icon-padding': 1, 'symbol-sort-key': ['get', 'rank'],
    'text-field': ['step', ['zoom'], '', 15, ['get', 'name']], 'text-font': font, 'text-size': 11, 'text-max-width': 9, 'text-anchor': 'top', 'text-offset': [0, 1.2], 'text-optional': true, 'text-padding': 3,
  }, paint: {'text-color': ink, 'text-halo-color': halo, 'text-halo-width': 1.4}});
  map.addLayer({id: DISTRICT_NAME, type: 'symbol', source: DISTRICT_NAMES, minzoom: 7.4, layout: {'text-field': ['get', 'text'], 'text-font': font, 'text-size': 13, 'text-max-width': 9, 'text-padding': 4}, paint: {'text-color': frame, 'text-halo-color': halo, 'text-halo-width': 1.6}});
  let token = 0;
  return {
    /** list: js/impact.js placesOf; color: the zone's; group: only this one, '' for all. */
    async setPlaces(list, {color = ink, group = ''} = {}) {
      const mine = ++token, shown = (list || []).filter(p => !group || p.group === group);
      if (!shown.length) { map.getSource(PLACES)?.setData(empty); return; }
      const ready = await pictograms();
      if (mine !== token || !map.getSource(PLACES)) return;
      const styles = {in: {fill: color, ring: halo, ink: halo}, edge: {fill: halo, ring: color, ink: color}, junction: {fill: halo, ring: ink, ink}};
      const features = shown.map(p => {
        const icon = (p.kind && KIND[p.kind]?.icon) || GROUP[p.group].icon, image = `who-${p.where}-${icon}-${color}`;
        if (!map.hasImage(image)) map.addImage(image, badge(GLYPH[icon], styles[p.where], ready), {pixelRatio: 2});
        return {type: 'Feature', properties: {image, name: p.name, group: p.group, where: p.where, rank: RANK[p.group] + {in: 0, junction: 20, edge: 40}[p.where]}, geometry: {type: 'Point', coordinates: p.at}};
      });
      map.getSource(PLACES).setData({type: 'FeatureCollection', features});
    },
    /** spots: [{at, on}], each a ring of `m` metres. */
    setJunctions(spots, m = 500) { map.getSource(RING)?.setData({type: 'FeatureCollection', features: (spots || []).map(s => ({type: 'Feature', properties: {on: s.on ? 1 : 0}, geometry: {type: 'Polygon', coordinates: [circle(s.at, m)]}}))}); },
    /** districts: [{name, nameEn, areas: [[ring…]…]}] */
    setDistricts(list) {
      map.getSource(DISTRICTS)?.setData({type: 'FeatureCollection', features: (list || []).map(d => ({type: 'Feature', properties: {code: d.code, province: d.province}, geometry: {type: 'MultiPolygon', coordinates: d.areas}}))});
      map.getSource(DISTRICT_NAMES)?.setData({type: 'FeatureCollection', features: (list || []).map(d => ({type: 'Feature', properties: {text: L(d.name.replace(/^เขต/, ''), d.nameEn)}, geometry: {type: 'Point', coordinates: middleOf(d.areas)}}))});
    },
    /** The place under a screen point: {name, group, where}, or null. */
    placeAt(point) { const f = map.queryRenderedFeatures([[point.x - 4, point.y - 4], [point.x + 4, point.y + 4]], {layers: [PLACES_LAYER]})[0]; return f ? f.properties : null; },
    districtAt(point) { const f = map.queryRenderedFeatures([point.x, point.y], {layers: [DISTRICT_FILL]})[0]; return f ? f.properties : null; },
    dispose() { token++; for (const id of [DISTRICT_NAME, PLACES_LAYER, RING_LINE, RING_FILL, DISTRICT_LINE, DISTRICT_FILL]) if (map.getLayer(id)) map.removeLayer(id); for (const id of [PLACES, RING, DISTRICT_NAMES, DISTRICTS]) if (map.getSource(id)) map.removeSource(id); },
  };
}
