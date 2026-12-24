/**
 * Marks of the look ahead on the map: the counted highways a zone meets, their daily count where they meet, and the point
 * a reader checks. Lines go under the survey fill through `beforeId`; the counts and the point are HTML markers, so they
 * keep their size and stay readable at any zoom.
 */
import {esc, num, L} from './words.js';

const SOURCE = 'ahead-roads', CASING = 'ahead-roads-casing', LINE = 'ahead-roads-line', GAP = 'ahead-gap', GAP_LINE = 'ahead-gap-line';
const empty = {type: 'FeatureCollection', features: []};

export function installAheadLayers(map, library, {beforeId, color, halo}) {
  map.addSource(SOURCE, {type: 'geojson', data: empty});
  const width = ['interpolate', ['linear'], ['zoom'], 8, 1.4, 12, 3, 16, 7], cap = {'line-cap': 'round', 'line-join': 'round'};
  map.addLayer({id: CASING, type: 'line', source: SOURCE, layout: cap, paint: {'line-color': halo, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 3.4, 12, 6, 16, 11], 'line-opacity': 0.85}}, map.getLayer(beforeId) ? beforeId : undefined);
  map.addLayer({id: LINE, type: 'line', source: SOURCE, layout: cap, paint: {'line-color': color, 'line-width': width}}, map.getLayer(beforeId) ? beforeId : undefined);
  // From a checked point to the nearest edge of a zone, above everything the map draws.
  map.addSource(GAP, {type: 'geojson', data: empty});
  map.addLayer({id: GAP_LINE, type: 'line', source: GAP, layout: cap, paint: {'line-color': color, 'line-width': 2, 'line-dasharray': [1, 2]}});
  let markers = [], point = null, label = null;
  const clear = () => { for (const m of markers) m.remove(); markers = []; };
  return {
    /** roads: [{h, lng, lat, paths}] */
    setRoads(roads) {
      clear();
      map.getSource(SOURCE)?.setData({type: 'FeatureCollection', features: roads.map(r => ({type: 'Feature', properties: {}, geometry: {type: 'MultiLineString', coordinates: r.paths}}))});
      for (const r of roads) {
        const el = document.createElement('div');
        el.className = 'road-flag';
        el.setAttribute('role', 'img');
        el.setAttribute('aria-label', L(`ทางหลวง ${r.h.number} ${num(r.h.last)} คันต่อวัน`, `Highway ${r.h.number}, ${num(r.h.last)} vehicles a day`));
        el.innerHTML = `<b>${esc(r.h.number)}</b><span class="data-number">${num(r.h.last)}</span>`;
        markers.push(new library.Marker({element: el, anchor: 'bottom', offset: [0, -6]}).setLngLat([r.lng, r.lat]).addTo(map));
      }
    },
    /** at: the point; near: {at, text}, the nearest edge and how far it is. */
    setPoint(at, near = null) {
      point?.remove();
      label?.remove();
      point = label = null;
      map.getSource(GAP)?.setData(at && near ? {type: 'Feature', properties: {}, geometry: {type: 'LineString', coordinates: [at, near.at]}} : empty);
      if (!at) return;
      if (near) {
        const tag = document.createElement('div');
        tag.className = 'road-flag';
        tag.textContent = near.text;
        label = new library.Marker({element: tag, anchor: near.at[0] < at[0] ? 'right' : 'left', offset: [near.at[0] < at[0] ? -8 : 8, 0]}).setLngLat(near.at).addTo(map);
      }
      const el = document.createElement('div');
      el.className = 'point-pin';
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', L('จุดที่เช็ก', 'Point checked'));
      point = new library.Marker({element: el, anchor: 'center'}).setLngLat(at).addTo(map);
    },
    dispose() { clear(); point?.remove(); label?.remove(); point = label = null; for (const id of [GAP_LINE, LINE, CASING]) if (map.getLayer(id)) map.removeLayer(id); for (const id of [GAP, SOURCE]) if (map.getSource(id)) map.removeSource(id); },
  };
}
