/**
 * The gazette's printed map on the ground.
 *
 * Every sheet was cut to its map, made transparent (paper removed, ink kept in one dark tone) and turned north-up in Web
 * Mercator at build time, so a sheet is an `image` source with four corners: the corners of the draft, or of the sheet
 * after it was aligned to today's roads. The pictures are packed by province (data/maps/NN.bin); a pack is fetched once,
 * when a decree in it is opened, and a sheet becomes a texture only while it is in view (a sheet is up to 12 MB of
 * texture memory; a phone keeps few of them).
 */
import {ROADS_NOW} from './map-layers.js';

export const MAX_SHEETS = Object.freeze({wide: 18, phone: 5});
/** A sheet narrower than this on screen (px) says nothing yet: it is laid when the reader comes closer. */
export const MIN_SHEET_PX = 110;
const packs = new Map();
/** A sheet's own address, gazette://pack/offset/length: the map library asks for it and gets bytes that are already in
 *  memory, so no request leaves the page. (A blob: address is fetched, which the published site's policy refuses.) */
export const SHEET_PROTOCOL = 'gazette';

/** A pack's bytes, fetched once (a failed fetch may be tried again). */
export function loadPack(n, fetchImpl = (...a) => fetch(...a)) {
  if (!packs.has(n)) {
    const task = fetchImpl(`data/maps/${String(n).padStart(2, '0')}.bin`).then(r => { if (!r.ok) throw new Error(`pack ${n}: ${r.status}`); return r.arrayBuffer(); });
    task.catch(() => packs.delete(n));
    packs.set(n, task);
  }
  return packs.get(n);
}

export const sheetAddress = s => `${SHEET_PROTOCOL}://${s.pack}/${s.offset}/${s.length}`;

/** One sheet's picture (WebP bytes) from its address. */
export async function sheetBytes(address, fetchImpl) {
  const m = new RegExp(`^${SHEET_PROTOCOL}://(\\d+)/(\\d+)/(\\d+)$`).exec(address);
  if (!m) throw new Error('not a sheet address');
  const [pack, offset, length] = m.slice(1).map(Number), bytes = await loadPack(pack, fetchImpl);
  if (offset + length > bytes.byteLength) throw new Error('sheet outside its pack');
  return bytes.slice(offset, offset + length);
}

/** The corners a sheet is drawn at for a version. */
export const cornersFor = (sheet, version) => (version === 'aligned' && sheet.alignedCorners ? sheet.alignedCorners : sheet.corners);
const boxOf = c => [Math.min(...c.map(p => p[0])), Math.min(...c.map(p => p[1])), Math.max(...c.map(p => p[0])), Math.max(...c.map(p => p[1]))];
export const overlaps = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/** The sheets to draw: in view, nearest to the view's centre first, at most `limit`. Pure. */
export function sheetsInView(sheets, version, view, limit) {
  const cx = (view[0] + view[2]) / 2, cy = (view[1] + view[3]) / 2;
  return sheets.map(s => ({s, box: boxOf(cornersFor(s, version))})).filter(x => overlaps(x.box, view))
    .sort((a, b) => Math.hypot((a.box[0] + a.box[2]) / 2 - cx, (a.box[1] + a.box[3]) / 2 - cy) - Math.hypot((b.box[0] + b.box[2]) / 2 - cx, (b.box[1] + b.box[3]) / 2 - cy))
    .slice(0, limit).map(x => x.s);
}

/**
 * Install on a loaded style. show({sheets, version, opacity, dark}) draws a decree's sheets; hide() removes them.
 * onState({loading, shown, failed}) tells the page what is on screen.
 */
export function installGazetteOverlay(map, {library = null, beforeId = ROADS_NOW, limit = MAX_SHEETS.wide, onState = () => {}} = {}) {
  library?.addProtocol?.(SHEET_PROTOCOL, async ({url}) => ({data: await sheetBytes(url)}));
  let current = null, run = 0;
  const drawn = new Map(); // sheet index → layer id
  const id = i => `gazette-sheet-${i}`;
  function remove(i) {
    const name = drawn.get(i);
    if (!name) return;
    if (map.getLayer(name)) map.removeLayer(name);
    if (map.getSource(name)) map.removeSource(name);
    drawn.delete(i);
  }
  const clear = () => { for (const i of [...drawn.keys()]) remove(i); };
  // The ink is stored dark; on the dark theme it is drawn light (brightness turned over), the paper stays transparent.
  const paint = () => ({'raster-opacity': current.opacity, 'raster-fade-duration': 0, 'raster-resampling': 'linear', 'raster-brightness-min': current.dark ? 1 : 0, 'raster-brightness-max': current.dark ? 0 : 1});

  async function refresh() {
    if (!current) return;
    const mine = ++run, b = map.getBounds();
    const wide = s => { const c = cornersFor(s, current.version), p = map.project(c[0]), q = map.project(c[2]); return Math.hypot(p.x - q.x, p.y - q.y) >= MIN_SHEET_PX; };
    const wanted = sheetsInView(current.sheets, current.version, [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], limit).filter(wide);
    const keep = new Set(wanted.map(s => s.index));
    for (const i of [...drawn.keys()]) if (!keep.has(i)) remove(i);
    const todo = wanted.filter(s => !drawn.has(s.index));
    if (todo.length) onState({loading: todo.length, shown: drawn.size, failed: 0});
    let failed = 0;
    await Promise.all(todo.map(async s => {
      try {
        await loadPack(s.pack);
        if (mine !== run || !current || drawn.has(s.index)) return;
        const name = id(s.index);
        map.addSource(name, {type: 'image', url: sheetAddress(s), coordinates: cornersFor(s, current.version)});
        map.addLayer({id: name, type: 'raster', source: name, paint: paint()}, map.getLayer(beforeId) ? beforeId : undefined);
        drawn.set(s.index, name);
      } catch (e) { failed++; console.warn('Gazette map unavailable', e); }
    }));
    if (mine === run) onState({loading: 0, shown: drawn.size, failed, small: !wanted.length});
  }
  const onMove = () => { if (current) refresh(); };
  map.on('moveend', onMove);

  return {
    show({key, sheets, version, opacity, dark}) {
      const same = current && current.key === key;
      if (!same) clear();
      const moved = same && current.version !== version;
      current = {key, sheets, version, opacity, dark};
      if (moved) for (const [i, name] of drawn) map.getSource(name)?.setCoordinates(cornersFor(sheets[i], version));
      for (const name of drawn.values()) for (const [k, v] of Object.entries(paint())) map.setPaintProperty(name, k, v);
      return refresh();
    },
    setOpacity(v) { if (!current) return; current.opacity = v; for (const name of drawn.values()) map.setPaintProperty(name, 'raster-opacity', v); },
    hide() { run++; current = null; clear(); onState({loading: 0, shown: 0, failed: 0}); },
    get count() { return drawn.size; },
    dispose() { run++; map.off('moveend', onMove); clear(); current = null; },
  };
}
