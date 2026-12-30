/**
 * 2D MapLibre layers of the land expropriation map.
 *
 *  - Survey zones, flat on the ground: a coloured area with a crisp edge, or, where a long and narrow zone is too thin on the
 *    screen to be seen as one, the line along its middle, like a road on a map. Colour = the kind of project (LDS categorical
 *    series token: identity, never a scale). What the map speaks of is thick, dashed where no building is in sight; every
 *    other zone is thin. The version not chosen of the open decree stays on the ground as a dashed line in the ink colour, so
 *    a shift is seen, not told.
 *  - Today's roads over the printed map (only while a printed map is on): the basemap's own OpenStreetMap roads, drawn
 *    again above it in the map's active colour, so the reader compares the two himself.
 *  - The subdistricts an open decree names, when asked for: a solid frame where the line reaches one, a dashed and lightly
 *    filled one where it does not, each with its name.
 *  - Check points of an open decree: where the reference says a crossing is, and where it falls on the draft.
 *  - Area labels (province chips) — the generic HTML label host of the family.
 */
import {SOURCE_ID} from './map-style.js';
import {L} from './words.js';

export const LINE_SOURCE = 'survey-lines';
export const LINE_LAYERS = Object.freeze({fill: 'survey-fill', other: 'survey-other', halo: 'survey-halo', line: 'survey-line', dash: 'survey-dash', selected: 'survey-selected', hit: 'survey-hit'});
export const ROADS_NOW = 'roads-now';
export const FRAME_SOURCE = 'place-frames';
export const NAME_SOURCE = 'place-names';
export const FRAME_LAYERS = Object.freeze({fill: 'place-missed-fill', reached: 'place-reached', missed: 'place-missed', label: 'place-name'});
export const POINT_SOURCE = 'check-points';
export const POINT_LAYERS = Object.freeze({leader: 'check-leader', ref: 'check-ref'});

function cssVar(name, fallback) {
  const value = typeof getComputedStyle === 'function' && typeof document !== 'undefined' ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() : '';
  return value || fallback;
}

/** First basemap line layer id, so data fills stay under roads and labels. */
export function firstLineLayerId(map) {
  const layers = map.getStyle()?.layers || [];
  return (layers.find(l => l.type === 'line') || layers.find(l => l.type === 'symbol'))?.id;
}

export function featureBounds(feature, LngLatBounds) {
  const b = new LngLatBounds();
  const walk = v => { if (typeof v[0] === 'number') b.extend(v); else v.forEach(walk); };
  walk(feature.geometry.coordinates);
  return b;
}


/* ---------- the zones ---------- */
/**
 * What a press opens (CycleRaycast semantics): the zones under the pointer in order; a repeated press on the same set brings
 * the next one to the front. Pure: returns the new {ids, cycle}.
 */
export function cycleHits(previous, ids) {
  const same = previous.ids.length === ids.length && previous.ids.every((id, i) => id === ids[i]);
  if (!ids.length) return {ids: [], cycle: 0};
  return {ids, cycle: same ? (previous.cycle + 1) % ids.length : 0};
}
/** Stops of a zoom expression in which each zone changes at a zoom of its own (`z`, model.partsOf). */
const STEPS = Array.from({length: 27}, (_, i) => 4 + i / 2);
const isMiddle = ['==', ['get', 'part'], 'middle'];
/** Paint value by zoom: `area` where the zone is wide enough to be read as an area, `middle` for the line that stands for it before. */
const byWidth = (area, middle) => ['interpolate', ['linear'], ['zoom'], ...STEPS.flatMap(at => {
  const open = ['<=', ['get', 'z'], at], value = v => (typeof v === 'function' ? v(at) : v);
  return [at, ['case', isMiddle, ['case', open, 0, value(middle)], ['case', open, value(area), 0]]];
})];
const lerp = (x, points) => { let k = 1; while (k < points.length - 1 && x > points[k][0]) k++; const [[x0, y0], [x1, y1]] = [points[k - 1], points[k]]; return y0 + (y1 - y0) * Math.max(0, Math.min(1, (x - x0) / (x1 - x0))); };
/** Line widths in pixels by zoom. A strip seen from afar is drawn like a road on a map; an outline is thinner. */
export const LINE_PX = Object.freeze({
  middle: {strong: [[5, 2.2], [9, 5], [13, 7]], plain: [[5, 0.8], [9, 1.7], [13, 2.6]]},
  edge: {strong: [[5, 1.4], [10, 2.4], [16, 4.2]], plain: [[5, 0.6], [10, 1.3], [16, 2.4]]},
});

/**
 * Survey zones, flat on the ground. features: {sid, v: 'draft' | 'aligned', only: 1 when the decree has one version, color,
 * part, z}. A zone is a coloured area with a crisp edge; where it is too narrow to be seen as one, the line along its middle
 * stands for it, like a road on a map. Its edge lies over the buildings, so none of them hides where it ends.
 * update({ids, version, selected, checking, twin, strong, dashed, quiet}): ids = drawn decrees (null = all), version = the one
 * shown, selected = the open decree's sid (-1 none), checking = the colour of a zone under check, '' when its printed map is
 * off; twin = whether the version not chosen shows as a dashed line; strong = the decrees the map speaks of (thick and filled), dashed = those of them drawn dashed, quiet = the others are
 * only there to be pressed.
 */
export function installLines(map, features, {beforeId} = {}) {
  map.addSource(LINE_SOURCE, {type: 'geojson', data: {type: 'FeatureCollection', features}, tolerance: 0.2,
    attribution: L('เส้นร่าง: CityMETER จากแผนที่ในราชกิจจานุเบกษา', 'Drafted lines: CityMETER, from maps in the Royal Gazette')});
  const ink = () => cssVar('--map-marker-stroke', '#182327'), halo = () => cssVar('--map-marker-halo', '#FFFFFF');
  const none = ['==', ['get', 'sid'], -1], round = {'line-join': 'round', 'line-cap': 'round'};
  const add = layer => map.addLayer({source: LINE_SOURCE, filter: none, ...layer}, beforeId);
  add({id: LINE_LAYERS.fill, type: 'fill', paint: {'fill-color': ['get', 'color'], 'fill-opacity': 0, 'fill-antialias': false}});
  add({id: LINE_LAYERS.other, type: 'line', layout: {'line-join': 'round'}, paint: {'line-color': ink(), 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 16, 2], 'line-dasharray': [3, 2.5], 'line-opacity': 0.85}});
  add({id: LINE_LAYERS.halo, type: 'line', layout: round, paint: {'line-color': halo()}});
  add({id: LINE_LAYERS.line, type: 'line', layout: round, paint: {'line-color': ['get', 'color']}});
  add({id: LINE_LAYERS.dash, type: 'line', layout: {'line-join': 'round'}, paint: {'line-color': ['get', 'color'], 'line-dasharray': [1.6, 1.1]}});
  add({id: LINE_LAYERS.selected, type: 'line', layout: round, paint: {'line-color': cssVar('--map-hover-stroke', '#347DA8'), 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.6, 11, 2.4, 16, 3], 'line-opacity': byWidth(1, 1)}});
  add({id: LINE_LAYERS.hit, type: 'line', paint: {'line-color': '#000000', 'line-opacity': 0, 'line-width': 16}});
  const paint = (id, values) => { for (const [k, v] of Object.entries(values)) map.setPaintProperty(id, k, v); };
  let hovered = '';
  function update({ids = null, version = 'aligned', selected = -1, checking = '', twin = false, strong = [], dashed = [], quiet = false} = {}) {
    const oneOf = list => ['in', ['get', 'sid'], ['literal', [...list]]], isSelected = ['==', ['get', 'sid'], selected], open = selected >= 0;
    const shown = ['any', ['==', ['get', 'only'], 1], ['==', ['get', 'v'], version]];
    // While a zone is checked against its printed map no other zone is drawn, and this one is thin and without a halo, so
    // the printed boundary stays visible under it.
    const alone = Boolean(checking) && open, base = ['all', shown, alone ? ['all', isSelected, ['!', isMiddle]] : ids ? oneOf(ids) : true];
    const isStrong = open ? isSelected : oneOf(strong), isDashed = open ? false : oneOf(dashed);
    const width = (kind, more = 0) => at => ['case', isStrong, lerp(at, LINE_PX[kind].strong) + more, lerp(at, LINE_PX[kind].plain) + more];
    const faint = open || quiet;
    map.setFilter(LINE_LAYERS.fill, ['all', base, ['==', ['geometry-type'], 'Polygon']]);
    paint(LINE_LAYERS.fill, {'fill-color': checking || ['get', 'color'], 'fill-opacity': alone ? 0.1 : byWidth(['case', isStrong, 0.34, faint ? 0.04 : 0.12], 0)});
    map.setFilter(LINE_LAYERS.halo, ['all', base, isStrong]);
    map.setFilter(LINE_LAYERS.line, ['all', base, ['!', isDashed]]);
    map.setFilter(LINE_LAYERS.dash, ['all', base, isDashed]);
    map.setFilter(LINE_LAYERS.hit, base);
    const thin = ['interpolate', ['linear'], ['zoom'], 9, 1.8, 14, 2.4, 17, 3], clear = ['case', isStrong, 1, faint ? 0.4 : 0.75];
    for (const id of [LINE_LAYERS.line, LINE_LAYERS.dash]) paint(id, {'line-color': checking || ['get', 'color'], 'line-width': alone ? thin : byWidth(width('edge'), width('middle')), 'line-opacity': alone ? 1 : byWidth(clear, clear)});
    paint(LINE_LAYERS.halo, {'line-width': byWidth(width('edge', 2.6), width('middle', 2.6)), 'line-opacity': alone ? 0 : byWidth(0.85, 0.85)});
    for (const id of [LINE_LAYERS.line, LINE_LAYERS.halo, LINE_LAYERS.dash]) map.setLayoutProperty(id, 'line-sort-key', ['case', isStrong, 1, 0]);
    map.setFilter(LINE_LAYERS.other, open && twin ? ['all', isSelected, ['!=', ['get', 'only'], 1], ['!=', ['get', 'v'], version], ['!', isMiddle]] : none);
    hovered = '';
    map.setFilter(LINE_LAYERS.selected, none);
  }
  /** Hover: a thin line in the hover colour on one decree's zone. */
  function hover(sid, version = 'aligned') {
    const key = `${sid}:${version}`;
    if (key === hovered) return;
    hovered = key;
    map.setFilter(LINE_LAYERS.selected, sid < 0 ? none : ['all', ['==', ['get', 'sid'], sid], ['any', ['==', ['get', 'only'], 1], ['==', ['get', 'v'], version]]]);
  }
  /** Decrees at a screen point: lines first, then the zones that hold it, smallest zone first. */
  function at(point) {
    const box = [[point.x - 6, point.y - 6], [point.x + 6, point.y + 6]], out = [];
    for (const f of map.queryRenderedFeatures(box, {layers: [LINE_LAYERS.hit]})) if (!out.includes(f.properties.sid)) out.push(f.properties.sid);
    const zones = map.queryRenderedFeatures([point.x, point.y], {layers: [LINE_LAYERS.fill]}).sort((a, b) => (a.properties.size || 0) - (b.properties.size || 0));
    for (const f of zones) if (!out.includes(f.properties.sid)) out.push(f.properties.sid);
    return out;
  }
  function dispose() {
    for (const id of Object.values(LINE_LAYERS)) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(LINE_SOURCE)) map.removeSource(LINE_SOURCE);
  }
  return {update, hover, at, dispose};
}

/** Today's roads over the printed map: the basemap tiles' OpenStreetMap roads in the map's active colour. */
export function installRoadsNow(map, {beforeId, sourceId = SOURCE_ID} = {}) {
  const rank = ['match', ['get', 'class'], 'motorway', 3, 'trunk', 2.7, 'primary', 2.3, 'secondary', 2, 'tertiary', 1.6, 1];
  map.addLayer({id: ROADS_NOW, type: 'line', source: sourceId, 'source-layer': 'transportation', minzoom: 9,
    filter: ['all', ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
      ['step', ['zoom'], ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary'], true, false], 11, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'], true, false], 12.5, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor'], true, false]]],
    layout: {'line-cap': 'round', 'line-join': 'round', visibility: 'none'},
    paint: {'line-color': cssVar('--map-active-layer', '#347DA8'), 'line-width': ['interpolate', ['linear'], ['zoom'], 9, ['*', rank, 0.28], 13, ['*', rank, 0.55], 17, ['*', rank, 1.3]], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 9, 0.55, 13, 0.9]}}, beforeId);
  return {
    setVisible(on) { if (map.getLayer(ROADS_NOW)) map.setLayoutProperty(ROADS_NOW, 'visibility', on ? 'visible' : 'none'); },
    dispose() { if (map.getLayer(ROADS_NOW)) map.removeLayer(ROADS_NOW); },
  };
}

/** The named subdistricts of the open decree. set([{name, rings, at, missed}]) draws them; set([]) takes them away. */
export function installPlaceFrames(map, {beforeId} = {}) {
  const none = {type: 'FeatureCollection', features: []}, ink = cssVar('--series-5-ink', '#007047'), halo = cssVar('--map-marker-halo', '#FFFFFF');
  const font = (map.getStyle()?.layers || []).find(l => l.type === 'symbol' && l.layout?.['text-font'])?.layout['text-font'] || ['Noto Sans Regular'];
  const frame = (missed, type = 'Polygon') => ['all', ['==', ['geometry-type'], type], ['==', ['get', 'missed'], missed]];
  // Names have a source of their own: a font file that does not arrive must not take the frames with it.
  map.addSource(FRAME_SOURCE, {type: 'geojson', data: none, tolerance: 0.2});
  map.addSource(NAME_SOURCE, {type: 'geojson', data: none});
  map.addLayer({id: FRAME_LAYERS.fill, type: 'fill', source: FRAME_SOURCE, filter: frame(1), paint: {'fill-color': ink, 'fill-opacity': 0.1, 'fill-antialias': false}}, beforeId);
  map.addLayer({id: FRAME_LAYERS.reached, type: 'line', source: FRAME_SOURCE, filter: frame(0), layout: {'line-join': 'round'}, paint: {'line-color': ink, 'line-width': 1.6}}, beforeId);
  map.addLayer({id: FRAME_LAYERS.missed, type: 'line', source: FRAME_SOURCE, filter: frame(1), layout: {'line-join': 'round'}, paint: {'line-color': ink, 'line-width': 2.2, 'line-dasharray': [2.4, 1.8]}}, beforeId);
  map.addLayer({id: FRAME_LAYERS.label, type: 'symbol', source: NAME_SOURCE, layout: {'text-field': ['get', 'text'], 'text-font': font, 'text-size': 13, 'text-max-width': 9, 'text-padding': 4}, paint: {'text-color': ink, 'text-halo-color': halo, 'text-halo-width': 1.6}});
  return {
    set(places) {
      const features = [], names = [];
      for (const p of places || []) {
        const missed = p.missed ? 1 : 0;
        for (const ring of p.rings) features.push({type: 'Feature', properties: {missed}, geometry: {type: 'Polygon', coordinates: [ring]}});
        names.push({type: 'Feature', properties: {missed, text: missed ? `${p.name}\n${L('เส้นยังไม่ถึง', 'not reached')}` : p.name}, geometry: {type: 'Point', coordinates: p.at}});
      }
      map.getSource(FRAME_SOURCE)?.setData({type: 'FeatureCollection', features});
      map.getSource(NAME_SOURCE)?.setData({type: 'FeatureCollection', features: names});
    },
    dispose() { for (const id of Object.values(FRAME_LAYERS)) if (map.getLayer(id)) map.removeLayer(id); for (const s of [FRAME_SOURCE, NAME_SOURCE]) if (map.getSource(s)) map.removeSource(s); },
  };
}

/** Check points of the open decree: a ring where the reference is, a line to where it falls on the draft. */
export function installCheckPoints(map, {beforeId} = {}) {
  const empty = {type: 'FeatureCollection', features: []};
  map.addSource(POINT_SOURCE, {type: 'geojson', data: empty});
  const ink = cssVar('--map-marker-stroke', '#182327'), halo = cssVar('--map-marker-halo', '#FFFFFF');
  map.addLayer({id: POINT_LAYERS.leader, type: 'line', source: POINT_SOURCE, filter: ['==', ['get', 'part'], 'leader'], paint: {'line-color': ink, 'line-width': 2}}, beforeId);
  map.addLayer({id: POINT_LAYERS.ref, type: 'circle', source: POINT_SOURCE, filter: ['==', ['get', 'part'], 'ref'], minzoom: 9,
    paint: {'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 3, 14, 5.5], 'circle-color': ['case', ['==', ['get', 'held'], 1], ink, halo], 'circle-stroke-color': ['case', ['==', ['get', 'held'], 1], halo, ink], 'circle-stroke-width': 2}}, beforeId);
  return {
    /** rows: [lng, lat, lngOnDraft, latOnDraft, held, metres, what] */
    set(rows) {
      const features = [];
      for (const [x, y, u, v, held, m] of rows || []) {
        features.push({type: 'Feature', properties: {part: 'leader', held, m}, geometry: {type: 'LineString', coordinates: [[x, y], [u, v]]}});
        features.push({type: 'Feature', properties: {part: 'ref', held, m}, geometry: {type: 'Point', coordinates: [x, y]}});
      }
      map.getSource(POINT_SOURCE)?.setData({type: 'FeatureCollection', features});
    },
    dispose() { for (const id of Object.values(POINT_LAYERS)) if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(POINT_SOURCE)) map.removeSource(POINT_SOURCE); },
  };
}

/**
 * HTML labels for areas (province chips): name + count badge. Collision-managed against each other and the map
 * chrome; shown only inside [minZoom, maxZoom). `areas`: [{id, name, count, state, quiet, feature|labelPoint}].
 */
export function installAreaLabels(map, container, {onSelect, reservedBottom = () => 0, className = 'area-label', hostId = 'area-labels', hostLabel = 'พื้นที่บนแผนที่', minZoom = 0, maxZoom = Infinity, verb = 'กดเพื่อสำรวจ', unit = 'ตอนและสาย'} = {}) {
  const host = document.createElement('div');
  host.id = hostId;
  host.className = 'area-labels';
  host.setAttribute('aria-label', hostLabel);
  container.append(host);
  let labels = [], frame = 0;
  const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

  function layout() {
    const width = container.clientWidth, height = container.clientHeight - reservedBottom();
    const panel = container.closest('.map-panel'), rect = container.getBoundingClientRect();
    const chrome = panel ? [...panel.querySelectorAll('.map-toolbar, .mode-bar, .mode-menu, .map-legend, .map-status, .map-aha, .ray-status, .maplibregl-ctrl-top-right')]
      .filter(e => e.offsetWidth && e.offsetHeight)
      .map(e => { const b = e.getBoundingClientRect(); return {left: b.left - rect.left - 4, right: b.right - rect.left + 4, top: b.top - rect.top - 4, bottom: b.bottom - rect.top + 4}; }) : [];
    const placed = [];
    const zoom = map.getZoom();
    const inWindow = zoom >= minZoom && zoom < maxZoom;
    for (const e of labels) {
      const p = map.project(e.center);
      e.button.hidden = !(e.visible && inWindow && p.x > 0 && p.x < width && p.y > 48 && p.y < height);
      if (e.button.hidden) continue;
      const w = e.button.offsetWidth, h = e.button.offsetHeight;
      let position = null;
      for (const [dx, dy] of [[0, 0], [0, -30], [0, 30], [-40, 0], [40, 0], [0, -60], [0, 60]]) {
        const x = p.x + dx, y = p.y + dy;
        const box = {left: x - w / 2 - 4, right: x + w / 2 + 4, top: y - h / 2 - 3, bottom: y + h / 2 + 3};
        if (box.left < 4 || box.right > width - 4 || box.top < 48 || box.bottom > height || placed.some(b => overlaps(box, b)) || chrome.some(b => overlaps(box, b))) continue;
        position = {x, y, box};
        break;
      }
      e.button.hidden = !position;
      if (position) { e.button.style.left = `${position.x}px`; e.button.style.top = `${position.y}px`; placed.push(position.box); }
    }
  }
  const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(layout); };

  function update(areas, {selectedId = '', visible = true, LngLatBounds} = {}) {
    host.replaceChildren();
    labels = [];
    for (const a of areas) {
      if (a.state === 'out_of_scope') continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `${className} is-${a.state}${a.id === selectedId ? ' is-selected' : ''}${a.quiet ? ' is-quiet' : ''}${a.state === 'measured_zero' ? ' is-zero' : ''}`;
      button.innerHTML = `<span class="label-name"></span><span class="label-count data-number" aria-hidden="true"></span>`;
      button.querySelector('.label-name').textContent = a.name;
      button.querySelector('.label-count').textContent = String(a.count);
      button.setAttribute('aria-label', `${a.name}: ${a.count} ${a.unit || unit} ${verb}`);
      button.title = `${a.name} · ${a.count} ${a.unit || unit}`;
      button.setAttribute('aria-pressed', String(a.id === selectedId));
      button.onclick = () => onSelect?.(a.id);
      const center = a.labelPoint || (a.feature ? featureBounds(a.feature, LngLatBounds).getCenter().toArray() : [a.longitude, a.latitude]);
      host.append(button);
      labels.push({button, center, visible});
    }
    schedule();
  }
  map.on('move', schedule);
  map.on('resize', schedule);
  return {update, layout: schedule, dispose() { cancelAnimationFrame(frame); map.off('move', schedule); map.off('resize', schedule); host.remove(); }};
}
