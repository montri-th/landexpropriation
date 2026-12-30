/**
 * The buildings that stand in the open zone, solid and in the zone's colour, among the see-through grey ones around it.
 *
 * They are the basemap's own OpenStreetMap buildings, read from the same tiles and shaped by the same function as the grey
 * ones (js/massing.js `shapeTile`), so corners and heights match the family. A building counts as in the zone when any part of
 * its footprint lies in the drafted outline. It is no list of what will be taken: the outline may be off, and the map does
 * not hold every building.
 *
 * Only the tiles on screen that the zone runs through are read, as the reader moves along it. The layer goes under the grey
 * ones: a see-through box writes depth, and what is drawn after it and stands behind it would vanish. The rings of these
 * buildings are handed to the grey layer (`onChange`), which leaves their twins out.
 */
import {parseVectorTile, tilesForBBox, tileToLonLat} from './mvt.js';
import {ringsIntersect} from './geometry.js';
import {shapeTile, roundingRadiusM, encloseOffsetM, TILE_ZOOM} from './massing.js';

export const ZONE_BUILDINGS = 'zone-buildings', ZONE_BUILDINGS_LAYER = 'zone-buildings-3d';
/** From this zoom a building is large enough to be seen as one. */
export const BUILDINGS_FROM = 13;
const MOST_TILES = 24;

/** The tiles in view that a zone runs through, nearest to the middle of the view first. Pure. */
export function tilesOfZone(rings, view, z = TILE_ZOOM, most = MOST_TILES) {
  const middle = [(view[0] + view[2]) / 2, (view[1] + view[3]) / 2], box = t => [[0, 0], [4096, 0], [4096, 4096], [0, 4096]].map(([x, y]) => tileToLonLat(x, y, t));
  return tilesForBBox(view, z).map(t => ({t, ring: box(t)})).filter(({ring}) => rings.some(r => ringsIntersect(ring, r)))
    .map(x => ({...x, far: Math.hypot(x.ring[0][0] - middle[0], x.ring[0][1] - middle[1])})).sort((a, b) => a.far - b.far).slice(0, most).map(x => x.t);
}

export function installZoneBuildings(map, {tileUrl, beforeId, onChange = null, fetchImpl = (...a) => fetch(...a)} = {}) {
  const empty = {type: 'FeatureCollection', features: []}, cache = new Map(), bucket = () => Math.floor(Math.max(map.getZoom(), 14.5));
  let zone = null, layers = new Map(), shapedAt = -1, features = [], disposed = false;
  map.addSource(ZONE_BUILDINGS, {type: 'geojson', data: empty, maxzoom: 24});
  map.addLayer({id: ZONE_BUILDINGS_LAYER, type: 'fill-extrusion', source: ZONE_BUILDINGS, minzoom: BUILDINGS_FROM,
    paint: {'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': true}}, beforeId && map.getLayer(beforeId) ? beforeId : undefined);
  function read(tile) {
    const url = tileUrl(tile), key = `${tile.z}/${tile.x}/${tile.y}`;
    if (!url) return Promise.resolve(null);
    if (!cache.has(key)) {
      const task = fetchImpl(url).then(r => { if (!r.ok) throw new Error(`tile ${key} ${r.status}`); return r.arrayBuffer(); }).then(b => parseVectorTile(b, {only: ['building']}).layers.building || {extent: 4096, features: []});
      cache.set(key, task);
      task.catch(() => cache.delete(key));
      if (cache.size > 48) cache.delete(cache.keys().next().value);
    }
    return cache.get(key);
  }
  function draw() {
    const latitude = zone.rings[0][0][1], radiusM = roundingRadiusM(Math.max(map.getZoom(), 14.5), latitude), offsetM = encloseOffsetM(radiusM);
    shapedAt = bucket();
    features = [...layers.values()].flatMap(({tile, layer}) => shapeTile(tile, layer, {regions: zone.rings, radiusM, offsetM}).features).map((f, i) => ({...f, id: i + 1, properties: {...f.properties, color: zone.color}}));
    map.getSource(ZONE_BUILDINGS)?.setData({type: 'FeatureCollection', features});
    onChange?.(features.map(f => f.geometry.coordinates[0]));
  }
  async function load() {
    const mine = zone;
    if (!mine || map.getZoom() < BUILDINGS_FROM) return;
    const b = map.getBounds(), tiles = tilesOfZone(mine.rings, [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]).filter(t => !layers.has(`${t.z}/${t.x}/${t.y}`));
    const got = await Promise.all(tiles.map(tile => read(tile).then(layer => ({tile, layer}), e => { console.warn('Buildings of the zone', e.message || e); return null; })));
    if (disposed || zone !== mine) return;
    for (const g of got) if (g?.layer) layers.set(`${g.tile.z}/${g.tile.x}/${g.tile.y}`, g);
    if (got.some(g => g?.layer) || shapedAt !== bucket()) draw();
  }
  const onMove = () => load();
  map.on('moveend', onMove);
  return {
    /** next: {id, rings, color}, rings = the outer rings of the zone; null takes the buildings away. */
    show(next) {
      if ((next && zone && next.id === zone.id && next.color === zone.color) || (!next && !zone)) return;
      zone = next; layers = new Map(); shapedAt = -1; features = [];
      map.getSource(ZONE_BUILDINGS)?.setData(empty);
      onChange?.([]);
      load();
    },
    count: () => features.length,
    dispose() { disposed = true; map.off('moveend', onMove); if (map.getLayer(ZONE_BUILDINGS_LAYER)) map.removeLayer(ZONE_BUILDINGS_LAYER); if (map.getSource(ZONE_BUILDINGS)) map.removeSource(ZONE_BUILDINGS); },
  };
}
