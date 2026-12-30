/**
 * CityMETER · Land Expropriation — application orchestration.
 *
 * One committed selection drives everything (the Transit and Road pattern). Scopes:
 *   scope — every decree after the search, kind, agency, province, term and line filters: counts, charts, table;
 *   drawn — the decrees of the scope that have a drafted line: map, walls, pins;
 *   order — drawn decrees in the chosen order (previous / next while checking lines one after another).
 *
 * What the page is for: someone about to sign for land — a branch along a road, a plot, a collateral — asks whether the
 * place is in a survey zone, which new road is coming and when, and what the traffic will be. So the overview opens on
 * the roads that are coming, an open decree on what lies ahead of it, and a point can be checked by itself. The printed
 * map of the gazette is one switch away on the map: it is how a reader checks a line, not what the page opens with.
 *
 * Two versions of a line: `draft` as it was first placed, `aligned` after the whole sheet was moved onto today's roads
 * (79 decrees). state.version applies to every decree; a decree with one version always shows that one.
 *
 * Dates: the term of a decree is computed on the reader's day in Thailand (model.js termOf), never stored.
 * A second check needs no road: the subdistricts the decree names (data/places.json, read when the first decree with a
 * line opens). The panel says how many the line reaches; their frames come onto the map when asked for.
 * What lies ahead comes from data/ahead.json, read with the decrees; the highways' lines (data/highways.json), the
 * district frames (data/districts.json) and the people of a district (the Administrative Area demo's projection, read
 * by a relative address, never copied) are read when a decree or a point asks for them.
 *
 * URL state (own names inside): q, kind, agency, province, term, method, line, sort, places, role, pt, decree, view, view3d — in
 * the shared grammar d · at · e · f.* · view · v3d by citymeter-shell (js/shell/url.js).
 */
import {registerDataNames} from './lang.js';
import {decodeDecrees, decodeLines, decodePlaces, distanceOf, reachOf, fallsShort, REACH_M, todayInBangkok, searchText, filterDecrees, termFinding, farthest, byProvince, sortDecrees, SORTS, METHODS, TERMS, provinceByCode, PROVINCE_LIST,
  versionOf, shapeOf, pointOf, pathsOf, partsOf, boundsOfPaths, mergeBounds, daysBetween} from './model.js';
import {renderOverview, renderDecree, renderFilterChips, termPill, pdfHref, limitsHtml} from './panel.js';
import {methodHtml, provinceHtml, yearHtml} from './charts.js';
import {aheadHtml, comingHtml, trafficHtml} from './ahead-charts.js';
import {renderPoint, rolesHtml, decreeSummary, pointSummary, dueText, stateName, statePill, roadLabel} from './ahead-panel.js';
import {ROLES, roadsAhead, roadsNotThere, roadState, zoneHighways, decodeHighways, linesOf, decodeDistricts, checkPoint, parsePoint, pointText, peopleOf} from './ahead.js';
import {installAheadLayers} from './ahead-map.js';
import {L, EN, esc, num, dateText, yearText, provinceName, metresText, methodName, termName, kindSwatch, kindToken, CHECK_TOKEN, nameHtml, link, plural} from './words.js';
import {readColor, FAMILIES, READ_MIN, READ_MAX} from './scales.js';
import {loadMapLibrary, loadThree} from './vendors.js';
import {installStationPins} from './pins.js';
import {installLines, installRoadsNow, installPlaceFrames, installCheckPoints, installAreaLabels, ROADS_NOW} from './map-layers.js';
import {installGazetteOverlay, cornersFor, MAX_SHEETS} from './gazette-overlay.js';
import {installProvinceLayers, provinceBounds} from './provinces.js';
import {buildMapStyle, basemapPalette, TILEJSON_URL, MASSING_BEFORE} from './map-style.js';
import {installMassing, CITY_LAYER, FOCUS_LAYER} from './massing.js';
import {installScene, cycleHits} from './scene.js';
import {presetFor, applyPreset, fitPitched} from './camera.js';
import {buildBreadcrumb, renderBreadcrumb} from './breadcrumb.js';
import {createCodec, createNavigator} from './shell/url.js';
import {mapBudget, budgetPixelRatio, reloadOnContextLoss} from './shell/maplibre-guard.js';
import {pageTitle} from './shell/title.js';
import {pageFreshness} from './shell/fresh-line.js';

pageFreshness();                          // which source waits for its next round (data/freshness.json)
const $ = id => document.getElementById(id);
const FIELDS = ['search', 'kind', 'agency', 'province', 'term', 'method'];
const VIEWS = Object.freeze(['ahead', 'due', 'traffic', 'year', 'province', 'method']);
const PAGE = 25;
const BANGKOK = {center: [100.56, 13.76], zoom: 10.2};
const PROVINCE_CHIPS_MAX_ZOOM = 8;
const FOCUS_RADIUS_M = 650;
const THEME_KEY = 'citymeter-landexpropriation-theme';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobilePortrait = () => matchMedia('(max-width: 760px) and (orientation: portrait)').matches;
const animate = () => !reduced();

const state = {
  data: null, decrees: [], lines: [], byId: new Map(), agencies: new Map(), kinds: new Map(), texts: [], today: '',
  scope: [], drawn: [], order: [], drawnIds: new Set(),
  panel: {mode: 'overview', id: ''}, version: 'aligned', mapOn: false, roadsOn: true, opacity: 0.8, sheetIndex: -1,
  role: 'branch', coming: [], notThere: [], ahead: null, ways: [], point: null, result: null, picking: false, highways: null, highwaysTask: null, districts: null, districtMeta: null, districtsTask: null, people: {}, aheadLayers: null,
  view: 'ahead', sort: 'date', page: 0, yearChip: '', trend: null, trendTask: null, checks: null, checksTask: null, places: null, placesTask: null, placesOn: false,
  map: null, loaded: false, mapTheme: '', initialCameraDone: false, tileTemplate: '', lastPreset: '', view3d: true, cycle: {ids: [], cycle: 0}, hoverIds: [],
  pins: null, linesLayer: null, roadsNow: null, frames: null, checkPoints: null, overlay: null, overlayState: {loading: 0, shown: 0, failed: 0}, provinceLayers: null, provinceLabels: null, massing: null, scene: null, THREE: null,
  provinces: null, placeCache: {}, ready: false,
};

/* ---------- helpers ---------- */
const values = () => Object.fromEntries(FIELDS.map(k => [k, $(k).value.trim()]));
const theme = () => document.documentElement.dataset.theme;
const announce = text => { $('announcement').textContent = text; };
const cssVar = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
const lineOf = d => (d && d.line != null ? state.lines[d.line] : null);
const current = () => (state.panel.mode === 'decree' ? state.byId.get(state.panel.id) || null : null);
const currentLine = () => lineOf(current());
/** The subdistricts the open decree names, with whether the line on view reaches each; empty until data/places.json is read. */
const currentPlaces = () => {
  const line = currentLine();
  if (!line?.named || !state.places) return [];
  const v = versionOf(line, state.version);
  return (state.placeCache[line.id] ??= decodePlaces(state.places, line.id)).map(p => ({...p, missed: distanceOf(p, v) > REACH_M}));
};
/** What data/ahead.json holds of a decree: the road along its zone, the highways it meets, its project. */
const rowOf = d => (d && state.ahead?.rows[d.id]) || null;
const linkOf = d => state.links?.get(d.id) || null;
/** The latest drawn decree of the same project after this one, or null. */
const newerOf = d => { let found = null; for (let n = linkOf(d)?.next, hops = 0; n && hops < 9; n = linkOf(n)?.next, hops++) if (rowOf(n)) found = n; return found; };
const FORM = new URLSearchParams(location.search).get('form') || 'a';   // TEMPORARY: forms to compare
const kindColor = id => cssVar(`--${kindToken(id)}-fill`, '#8AA4AA');
const sheetOpen = () => mobilePortrait() && $('panel').classList.contains('is-open');
/** The printed map can be laid only under a line that has its sheets (the lines added in 0.5.0 have none yet). */
const mapShown = () => state.mapOn && Boolean(currentLine()?.sheets.length);
const checking = () => mapShown();
const checkColor = () => (checking() ? cssVar(`--${CHECK_TOKEN}`, '#963538') : '');
const cameraPreset = () => presetFor({view3d: state.view3d, mode: state.panel.mode === 'overview' ? 'overview' : 'detail', twoPoint: false});

/* ---------- address (citymeter-shell, js/shell/url.js) ---------- */
const nav = createNavigator(createCodec({
  dataset: 'landexpropriation', levels: ['P'], place: {province: 'province'}, items: {decree: 'decree'},
  filters: ['q', 'kind', 'agency', 'term', 'method', 'line', 'sort', 'places', 'role', 'pt'], levelFilters: ['pt'], rename: {view: 'view', view3d: 'v3d'},
}), {onPop: restoreFromHistory});

function saveURL() {
  const f = values(), p = new URLSearchParams();
  if (f.search) p.set('q', f.search);
  for (const k of ['kind', 'agency', 'province', 'term', 'method']) if (f[k]) p.set(k, f[k]);
  if (state.panel.mode === 'decree') p.set('decree', state.panel.id);
  if (state.version === 'draft') p.set('line', 'draft');
  if (state.sort !== 'date') p.set('sort', state.sort);
  if (state.placesOn && currentLine()?.named) p.set('places', '1');
  if (state.role !== 'branch') p.set('role', state.role);
  if (state.point) p.set('pt', `${state.point[1].toFixed(5)},${state.point[0].toFixed(5)}`);
  if (state.view !== 'ahead') p.set('view', state.view);
  if (!state.view3d) p.set('view3d', '0');
  nav.commit(p);
}

/* ---------- theme ---------- */
function applyTheme() {
  const value = $('theme').value;
  const next = value === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : value;
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, value); } catch { /* private mode: the choice lasts for this page */ }
  if (state.ready) { renderPanel(); renderLegend(); updatePins(); }
  if (state.map && next !== state.mapTheme) {
    state.loaded = false;
    disposeSpatial();
    state.mapTheme = next;
    state.map.setStyle(buildMapStyle(next), {diff: false});
  }
  if (state.data) drawChart();
}

/* ---------- selection ---------- */
function update({fit = false} = {}) {
  const f = values();
  state.scope = sortDecrees(filterDecrees(state.decrees, f, {lineOf, textOf: d => (state.texts[d.index] ??= searchText(d, state.agencies))}), state.sort, lineOf);
  state.drawn = state.scope.filter(lineOf);
  state.order = state.drawn;
  state.drawnIds = new Set(state.drawn.map(d => d.index));
  state.notThere = state.ahead ? roadsNotThere(state.scope, rowOf, state.today, newerOf, state.ahead.contracts) : [];
  state.coming = state.notThere.filter(x => x.group === 'building' || x.group === 'waiting');
  state.page = 0;
  if (state.panel.mode === 'decree' && !state.byId.has(state.panel.id)) state.panel = {mode: 'overview', id: ''};
  const n = FIELDS.filter(k => f[k]).length;
  $('result-count').textContent = num(state.scope.length);
  $('filter-count').textContent = n ? String(n) : '';
  $('filter-chips').innerHTML = renderFilterChips(f, {
    search: v => `“${v}”`, kind: v => { const k = state.kinds.get(v); return k ? L(k.th, k.en) : v; }, agency: v => { const a = state.agencies.get(v); return a ? L(a.th, a.en) : v; },
    province: provinceName, term: termName, method: v => methodLabel(v),
  });
  renderPanel();
  renderLegend();
  renderModeBar();
  updatePins();
  if (state.loaded) {
    updateSpatialLayers();
    if (fit) fitMap();
    else if (state.lastPreset && cameraPreset() !== state.lastPreset && !checking()) { applyPreset(state.map, cameraPreset(), {animate: animate()}); state.lastPreset = cameraPreset(); }
  }
  drawChart();
  renderTable();
  saveURL();
  announce(L(`พบ ${num(state.scope.length)} ฉบับ มีเส้นบนแผนที่ ${num(state.drawn.length)}`, `${num(state.scope.length)} decrees, ${num(state.drawn.length)} with a line on the map`));
}
const methodLabel = v => (v === 'any' ? L('มีเส้นบนแผนที่', 'With a line') : v === 'none' ? L('ยังไม่มีเส้น', 'No line yet') : v === 'short' ? L('เส้นไม่ถึงแขวงหรือตำบลที่ระบุครบ', 'Misses a subdistrict it names') : methodName(v));

function selectDecree(id, {fit = true} = {}) {
  if (!state.byId.has(id)) return;
  state.panel = {mode: 'decree', id};
  state.sheetIndex = -1;
  renderPanel();
  renderLegend();
  renderModeBar();
  updatePins();
  if (state.loaded) { updateSpatialLayers(); if (fit) fitMap(); }
  drawChart();
  saveURL();
  $('panel').scrollTop = 0;
  loadChecks();
  loadAround();
  const d = state.byId.get(id);
  announce(d.name);
}
function closeDecree() {
  // A decree opened from a checked point goes back to that point.
  state.panel = {mode: state.point ? 'point' : 'overview', id: ''};
  state.sheetIndex = -1;
  update({fit: true});
  $('panel').scrollTop = 0;
}
function step(by) {
  const i = state.order.findIndex(d => d.id === state.panel.id), next = state.order[(i < 0 ? 0 : i) + by];
  if (next) selectDecree(next.id);
}
function resetFilters() {
  dropPoint();
  for (const k of FIELDS) $(k).value = '';
  state.panel = {mode: 'overview', id: ''};
  update({fit: true});
}

/** Actions of every host that shows data (panel, chips, crumbs, chart tray, first finding on a phone). */
function onAction(event) {
  const b = event.target.closest('[data-action]');
  if (!b || b.disabled) return;
  const {action, id} = b.dataset;
  if (action === 'decree') { selectDecree(id); openMobilePanel(); return; }
  if (action === 'province') { dropPoint(); $('province').value = id; state.panel = {mode: 'overview', id: ''}; update({fit: true}); $('panel').scrollTop = 0; return; }
  if (action === 'kind') { $('kind').value = $('kind').value === id ? '' : id; update({fit: true}); return; }
  // The lines that fall short open with the frames on, so what is missing is seen at once.
  if (action === 'method') { $('method').value = id; if (id === 'short') state.placesOn = true; state.panel = {mode: 'overview', id: ''}; update({fit: true}); $('panel').scrollTop = 0; return; }
  if (action === 'term') { $('term').value = id; state.sort = 'due'; $('sort').value = 'due'; update({fit: true}); $('panel').scrollTop = 0; return; }
  if (action === 'clear-filter') { if (id === 'all') resetFilters(); else { $(id).value = ''; update({fit: true}); } return; }
  if (action === 'role') { setRole(id); return; }
  if (action === 'clear-point') { clearPoint(); return; }
  if (action === 'copy-summary') { copySummary(b); return; }
  if (action === 'back') { closeDecree(); return; }
  if (action === 'prev') { step(-1); return; }
  if (action === 'next') { step(1); return; }
  if (action === 'version') { setVersion(id); return; }
  if (action === 'sheet') { openSheet(Number(id)); return; }
  if (action === 'toggle-map') { state.mapOn = !state.mapOn; refreshCheck(); return; }
  if (action === 'toggle-places') { state.placesOn = !state.placesOn; refreshCheck(); fitMap(); document.querySelector('[data-action="toggle-places"]')?.focus({preventScroll: true}); return; }
  if (action === 'toggle-roads') { state.roadsOn = !state.roadsOn; refreshCheck(); return; }
  if (action === 'open-chart') { state.view = VIEWS.includes(id) ? id : 'ahead'; closeMobilePanel(); saveURL(); if ($('insight-content').hidden) openInsights(true); else drawChart(); return; }
  if (action === 'open-table') { state.sort = SORTS.includes(id) ? id : state.sort; $('sort').value = state.sort; closeMobilePanel(); update(); openTable(); return; }
  if (action === 'crumb-country') { $('province').value = ''; dropPoint(); closeDecree(); return; }
  if (action === 'crumb-province') { $('province').value = id; dropPoint(); closeDecree(); }
}
function setVersion(v) {
  if (state.version === v) return;
  state.version = v === 'draft' ? 'draft' : 'aligned';
  refreshCheck();
  updatePins();
}
/** The open decree's switches changed: the map, the panel and the address follow; the camera stays where it is. */
function refreshCheck() {
  renderPanel();
  renderLegend();
  renderModeBar();
  updateSpatialLayers();
  saveURL();
}
function openSheet(i) {
  const line = currentLine();
  if (!line?.sheets[i]) return;
  state.sheetIndex = state.sheetIndex === i ? -1 : i;
  renderPanel();
  fitMap();
}

/* ---------- who is reading, and one point ---------- */
function setRole(role) {
  if (!ROLES.includes(role) || role === state.role) return;
  state.role = role;
  renderPanel();
  renderLegend();
  updatePins();
  updateSpatialLayers();
  drawChart();
  saveURL();
  document.querySelector(`[data-action="role"][data-id="${role}"]`)?.focus({preventScroll: true});
}
/** Check one point: the panel answers at once with the drawn zones, then with the district and the highways as they load. */
function setPoint(point, {fit = true} = {}) {
  state.point = point;
  state.panel = {mode: 'point', id: ''};
  setPicking(false);
  $('check-input').value = pointText(point);
  $('check-note').hidden = true;
  readPoint();
  renderPanel();
  renderLegend();
  renderModeBar();
  updatePins();
  if (state.loaded) { updateSpatialLayers(); if (fit) fitMap(); }
  drawChart();
  saveURL();
  $('panel').scrollTop = 0;
  openMobilePanel();
  loadAround();
  announce(L('เช็กจุดนี้แล้ว อ่านผลในแผงข้อมูล', 'Point checked; the result is in the panel'));
}
function readPoint() {
  state.result = state.point ? checkPoint(state.point, {decrees: state.decrees, lineOf, districts: state.districts, highways: state.highways, coming: state.ahead ? roadsAhead(state.decrees, rowOf, state.today, newerOf, state.ahead.contracts) : [], version: state.version}) : null;
}
function dropPoint() { state.point = null; state.result = null; $('check-input').value = ''; }
function clearPoint() {
  dropPoint();
  state.panel = {mode: 'overview', id: ''};
  update({fit: true});
  $('panel').scrollTop = 0;
}
function submitPoint(event) {
  event?.preventDefault();
  const point = parsePoint($('check-input').value);
  if (point) { setPoint(point); return; }
  const text = $('check-input').value.trim();
  $('check-note').hidden = false;
  $('check-note').textContent = !text ? L('วางพิกัดก่อน หรือแตะเลือกบนแผนที่', 'Paste coordinates first, or pick the place on the map')
    : /goo\.gl|maps\.app/i.test(text) ? L('ลิงก์สั้นไม่มีพิกัด ใน Google Maps กดค้างที่แปลง แล้วคัดลอกตัวเลขพิกัดมาวาง', 'A short link holds no coordinates. In Google Maps, press and hold on the plot and copy the numbers')
    : L('อ่านพิกัดในไทยไม่ได้ วางแบบ 13.7563, 100.5018', 'No coordinates in Thailand found. Paste them like 13.7563, 100.5018');
  $('check-input').focus();
}
/** The next press on the map is the place to check. */
function setPicking(on) {
  state.picking = on;
  $('pick-point').setAttribute('aria-pressed', String(on));
  $('pick-hint').hidden = !on;
  document.querySelector('.map-panel').classList.toggle('is-picking', on);
  if (on) { closeMobilePanel(); announce(L('แตะจุดที่ดินบนแผนที่', 'Press the place on the map')); }
}
/** What stands around a point or a decree: highway lines, district frames, the people of the district. */
function loadAround() {
  const redraw = () => { if (state.point) readPoint(); if (current() || state.panel.mode === 'point') { renderPanel(); updateSpatialLayers(); } };
  state.highwaysTask ??= fetchJSON('data/highways.json').then(h => { state.highways = decodeHighways(h); redraw(); }, e => { state.highways = []; partial('data/highways.json'); console.warn(e); });
  if (state.point) state.districtsTask ??= fetchJSON('data/districts.json').then(x => { state.districts = decodeDistricts(x); state.districtMeta = x.meta; redraw(); loadPeople(); }, e => { state.districts = []; partial('data/districts.json'); console.warn(e); redraw(); });
  loadPeople();
}
/** Districts whose people the panel shows: those the open decree names (three at most), or the point's own. */
function districtsInView() {
  const d = current();
  if (d) return (rowOf(d)?.districts || []).slice(0, 3).map(([code, province, name, nameEn]) => ({code, province, name, nameEn}));
  return state.panel.mode === 'point' && state.result?.district ? [state.result.district] : [];
}
function loadPeople() {
  for (const {province} of districtsInView()) {
    if (!province || state.people[province]) continue;
    state.people[province] = 'loading';
    fetchJSON(`../administrativearea/data/trend/population-projection/${province}.json`).then(doc => { state.people[province] = doc; }, e => { state.people[province] = 'none'; partial('people'); console.warn(e); })
      .then(() => { if (current() || state.panel.mode === 'point') renderPanel(); });
  }
}
function peopleInView() {
  return districtsInView().map(({code, province, name, nameEn}) => {
    const doc = state.people[province], data = doc && typeof doc === 'object' ? peopleOf(doc, code) : null;
    return data ? {data, name: L(`${province === 'BKK' ? 'เขต' : 'อ.'}${name.replace(/^เขต/, '')}`, nameEn)} : null;
  }).filter(Boolean);
}
const aheadModel = () => ({ahead: state.ahead, today: state.today, highways: state.ways, highwayMeta: state.ahead?.traffic, role: state.role, linkOf});
const pointModel = () => ({result: state.result, rowOf, ahead: state.ahead, highways: state.highways, highwayMeta: state.ahead?.traffic, districtMeta: state.districtMeta, people: peopleInView()[0]?.data || null, role: state.role, today: state.today, loading: state.districts === null, limits: limitsHtml()});
async function copySummary(button) {
  const url = location.href, d = current(), text = d ? decreeSummary(d, {...aheadModel(), row: rowOf(d)}, url) : pointSummary(pointModel(), url), label = button.textContent;
  try { await navigator.clipboard.writeText(text); button.textContent = L('คัดลอกแล้ว', 'Copied'); announce(L('คัดลอกสรุปแล้ว', 'Summary copied')); }
  catch { button.textContent = L('คัดลอกไม่ได้ในเบราว์เซอร์นี้', 'This browser does not allow copying'); }
  setTimeout(() => { if (button.isConnected) button.textContent = label; }, 2400);
}

/* ---------- panel ---------- */
function overviewModel() {
  const f = values(), kindCounts = new Map();
  // Kinds are counted before the kind filter, so the reader sees what else is there.
  for (const d of filterDecrees(state.decrees, {...f, kind: ''}, {lineOf, textOf: d => (state.texts[d.index] ??= searchText(d, state.agencies))})) {
    const e = kindCounts.get(d.kind) || {n: 0, lines: 0};
    e.n++; if (lineOf(d)) e.lines++;
    kindCounts.set(d.kind, e);
  }
  return {finding: termFinding(state.scope), total: state.scope.length, drawn: state.drawn.length, today: state.today, filtered: FIELDS.some(k => f[k]), place: f.province ? provinceName(f.province) : '',
    yard: state.data.meta.yardstick, far: farthest(state.scope, lineOf), short: shortModel(f.method === 'short'), kinds: state.kinds, kindCounts, selectedKind: f.kind, provinces: byProvince(state.scope), selectedProvince: f.province, meta: state.data.meta,
    role: state.role, ahead: state.ahead, coming: state.coming, highways: state.ways};
}
/** Drawn decrees whose line can be compared with the subdistricts named, and those that miss one, the largest gap first. */
function shortModel(only) {
  const checked = state.drawn.filter(d => reachOf(lineOf(d))), list = checked.filter(d => fallsShort(lineOf(d))).map(d => ({d, line: lineOf(d), ...reachOf(lineOf(d))}));
  return {only, checked: checked.length, count: list.length, list: list.sort((a, b) => (b.named - b.reached) - (a.named - a.reached) || a.reached / a.named - b.reached / b.named)};
}
function renderPanel() {
  const d = current(), line = lineOf(d);
  if (d) {
    const position = state.order.findIndex(x => x.id === d.id);
    $('panel-view').innerHTML = renderDecree(d, {line, today: state.today, kinds: state.kinds, agencies: state.agencies, review: state.data.review[d.id], version: state.version, mapOn: mapShown(), roadsOn: state.roadsOn,
      opacity: state.opacity, checks: state.checks?.[d.id], places: currentPlaces(), placesOn: state.placesOn, position: Math.max(0, position), count: position >= 0 ? state.order.length : 0, sheetIndex: state.sheetIndex,
      outlook: state.ahead ? {...aheadModel(), row: rowOf(d), people: peopleInView()} : null, backTo: state.point ? 'point' : 'overview'});
    const range = $('map-opacity');
    if (range) range.oninput = () => { state.opacity = Number(range.value) / 100; state.overlay?.setOpacity(state.opacity); };
  } else if (state.panel.mode === 'point' && state.result) $('panel-view').innerHTML = renderPoint(pointModel());
  else $('panel-view').innerHTML = renderOverview(overviewModel());
  $('roles').innerHTML = rolesHtml(state.role);
  const province = $('province').value || (d?.provinces.length === 1 ? d.provinces[0] : '');
  const crumbs = buildBreadcrumb({provinceCode: province});
  $('panel').classList.toggle('is-detail', Boolean(d) || state.panel.mode === 'point');
  $('panel').classList.toggle('mode-decree', Boolean(d));
  $('panel').classList.toggle('mode-point', !d && state.panel.mode === 'point');
  $('crumbs').innerHTML = renderBreadcrumb(crumbs);
  document.title = pageTitle(d ? d.name : state.panel.mode === 'point' ? L('เช็กที่ดิน', 'Land check') : province ? `${L('เขตสำรวจเวนคืน', 'Land Expropriation')} ${provinceName(province)}` : 'Land Expropriation');
  renderMapAha();
}
/** The first finding on the map of a phone, while the sheet is closed. */
function renderMapAha() {
  const el = $('map-aha');
  if (!mobilePortrait() || sheetOpen()) { el.hidden = true; return; }
  const d = current();
  if (d) {
    const row = rowOf(d), road = state.role === 'branch' ? roadState(row) : null, due = dueText(row?.project, state.today);
    const line = road ? `${statePill(road)} ${esc(due ? due.text : row.today === undefined || road === 'widen' ? '' : L(`มีถนนแล้ว ${num(Math.round(row.today * 100))}% ของแนว`, `${num(Math.round(row.today * 100))}% of it has a road`))}` : `${termPill(d)} ${esc(d.end ? dateText(d.end) : '')}`;
    el.innerHTML = `<div>${nameHtml(d.name, 'h2')}<p>${line}</p></div><button type="button" class="btn primary" data-open-panel>${L('ข้อมูล', 'Details')}</button>`;
  } else if (state.panel.mode === 'point' && state.result) {
    const z = state.result.zones[0], title = state.result.verdict === 'in' ? L('อยู่ในเขตสำรวจ', 'Inside a survey zone') : state.result.verdict === 'edge' ? L('อยู่ริมเขต', 'At the edge of a zone') : z ? L(`อยู่นอกเขต ห่าง ${metresText(z.edge)}`, `Outside, ${metresText(z.edge)} away`) : L('ไม่พบเขตที่วาดแล้วในรัศมี 2 กม.', 'No drawn zone within 2 km');
    el.innerHTML = `<div><h2>${esc(title)}</h2><p class="data-number">${esc(pointText(state.point))}</p></div><button type="button" class="btn primary" data-open-panel>${L('ผลเต็ม', 'Full result')}</button>`;
  } else if (state.role === 'branch' && state.ahead) {
    const list = state.coming, building = list.filter(x => x.state === 'building').length;
    if (!list.length) { el.hidden = true; return; }
    el.innerHTML = `<div><h2>${esc(L(`ถนนใหม่กำลังก่อสร้าง ${num(building)} จาก ${num(list.length)} สายที่กำลังมา`, `${num(building)} of ${num(list.length)} new roads on the way are being built`))}</h2><p>${esc(L(`ณ ${dateText(state.today)}`, `on ${dateText(state.today)}`))}</p></div><button type="button" class="btn primary" data-open-panel>${L('ดูรายการ', 'See them')}</button>`;
  } else {
    const t = termFinding(state.scope);
    if (!t.count) { el.hidden = true; return; }
    el.innerHTML = `<div><h2><b class="data-number">${num(t.count)}</b> ${esc(L('พ.ร.ฎ. เวนคืนที่ยังไม่ครบอายุ', `expropriation ${plural(t.count, 'decree', 'decrees')} within term`))}</h2><p>${esc(L(`ณ ${dateText(state.today)}`, `on ${dateText(state.today)}`))}</p></div><button type="button" class="btn primary" data-open-panel>${L('ดูรายการ', 'See them')}</button>`;
  }
  el.hidden = false;
  el.querySelector('[data-open-panel]').onclick = openMobilePanel;
}

/** The two switches of an open decree, on the map so a phone reaches them with the sheet closed. */
function renderModeBar() {
  const line = currentLine(), bar = $('mode-bar');
  bar.hidden = !line;
  if (!line) return;
  const chip = (action, on, label, id = '') => `<button type="button" class="mode-chip" data-action="${action}"${id ? ` data-id="${id}"` : ''} aria-pressed="${on}">${esc(label)}</button>`;
  $('mode-chips').innerHTML = (line.sheets.length ? chip('toggle-map', mapShown(), L('แผนที่ราชกิจจาฯ', 'Gazette map')) : '') + chip('toggle-roads', state.roadsOn, L('ถนนปัจจุบัน', 'Today’s roads'))
    + (line.aligned ? chip('version', state.version === 'draft', L('ดูร่างเดิม', 'Show the draft'), state.version === 'draft' ? 'aligned' : 'draft') : '');
  syncMapChrome();
}

function nameBoxes() {
  $('map-aha').setAttribute('aria-label', L('ข้อค้นพบแรก', 'First finding'));
  $('map-legend').setAttribute('aria-label', L('คำอธิบายแผนที่', 'Map legend'));
}
function renderLegend() {
  const line = currentLine(), el = $('map-legend');
  if (line) {
    const twin = Boolean(line.aligned), v = versionOf(line, state.version), pts = (state.checks?.[line.id] || []), frames = state.placesOn ? currentPlaces() : [];
    el.innerHTML = `<div class="legend-block legend-marks">
      <span><i class="legend-line" style="--kind-color:var(--${mapShown() ? CHECK_TOKEN : `${kindToken(current().kind)}-fill`})" aria-hidden="true"></i>${esc(twin ? (v === 'aligned' ? L('เส้นที่จัดตามถนนแล้ว', 'Line aligned to the roads') : L('เส้นร่างเดิม', 'Line as drafted')) : L('เส้นร่าง', 'Drafted line'))}</span>
      ${twin ? `<span><i class="legend-dash" aria-hidden="true"></i>${esc(v === 'aligned' ? L('ร่างเดิม', 'As drafted') : L('หลังจัดตามถนน', 'After aligning'))}</span>` : ''}
      ${mapShown() ? `<span><i class="legend-ink" aria-hidden="true"></i>${esc(L('หมึกบนแผนที่ราชกิจจาฯ', 'Ink of the gazette map'))}</span>` : ''}
      ${state.roadsOn ? `<span><i class="legend-road" aria-hidden="true"></i>${esc(L('ถนนปัจจุบัน (OSM)', 'Today’s roads (OSM)'))}</span>` : ''}
      ${!mapShown() && rowOf(current())?.roads?.length ? `<span><i class="legend-highway" aria-hidden="true"></i>${esc(L('ทางหลวงที่นับรถ คัน/วัน', 'Counted highway, vehicles/day'))}</span>` : ''}
      ${frames.some(p => !p.missed) ? `<span><i class="legend-frame" aria-hidden="true"></i>${esc(L('แขวงหรือตำบลที่ระบุ', 'Subdistrict named'))}</span>` : ''}
      ${frames.some(p => p.missed) ? `<span><i class="legend-frame is-missed" aria-hidden="true"></i>${esc(L('ระบุ แต่เส้นยังไม่ถึง', 'Named, not reached'))}</span>` : ''}
      ${pts.some(c => c[4]) ? `<span><i class="legend-point is-held" aria-hidden="true"></i>${esc(L('จุดตรวจ', 'Check point'))}</span>` : ''}
      ${pts.some(c => !c[4]) ? `<span><i class="legend-point" aria-hidden="true"></i>${esc(L('จุดที่ใช้วาง', 'Point used to place it'))}</span>` : ''}</div>`;
  } else {
    const loud = loudRoads(), kinds = [...state.kinds.values()].filter(k => (loud ? [...loud.values()].map(x => x.d) : state.drawn).some(d => d.kind === k.id));
    el.innerHTML = `<div class="legend-block legend-types">${kinds.map(k => `<span>${kindSwatch(k.id)}${esc(L(k.th, k.en))}</span>`).join('')}</div>
      ${state.point ? `<div class="legend-block legend-marks"><span><i class="point-mark" aria-hidden="true"></i>${esc(L('จุดที่เช็ก', 'Point checked'))}</span></div>` : ''}
      ${loud ? `<div class="legend-block legend-marks">${state.view3d ? `<span><i class="legend-wall is-tall" aria-hidden="true"></i>${esc(L('กำลังก่อสร้าง', 'Being built'))}</span><span><i class="legend-wall" aria-hidden="true"></i>${esc(L('ยังไม่เห็นงานก่อสร้าง', 'No building in sight'))}</span>` : `<span><i class="legend-line" aria-hidden="true"></i>${esc(L('ถนนใหม่ที่กำลังมา', 'New road on the way'))}</span>`}<span><i class="legend-line is-faint" aria-hidden="true"></i>${esc(L('เขตอื่น', 'Other zones'))}</span><span class="legend-note">${esc(L('ปีบนป้าย: เป้าหน่วยงานหรือปีที่ควรเผื่อ', 'Year on a label: the agency’s aim, or the year to allow for'))}</span></div>`
      : state.view3d ? `<div class="legend-block legend-marks"><span><i class="legend-wall is-tall" aria-hidden="true"></i>${esc(L('กำแพงสูง = ยังไม่ครบอายุ', 'Tall wall = within its term'))}</span><span><i class="legend-wall" aria-hidden="true"></i>${esc(L('เตี้ย = ครบอายุแล้วหรือยังไม่พบอายุ', 'Low = past its term, or term not found'))}</span></div>` : `<div class="legend-block legend-marks"><span>${esc(L('เส้นหนา = ยังไม่ครบอายุ', 'Thick line = within its term'))}</span></div>`}`;
  }
  syncMapChrome();
}

/* ---------- charts and table ---------- */
function drawChart() {
  if (!state.data) return;
  for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-selected', String(b.dataset.view === state.view));
  $('chart').setAttribute('aria-labelledby', `tab-${state.view}`);
  if ($('insight-content').hidden) return;
  const nameOf = id => state.byId.get(`EXD-TH-${id}`)?.name || state.byId.get(id)?.name || id;
  const el = $('chart'), province = $('province').value;
  if (state.view === 'method') el.innerHTML = methodHtml(state.data.meta.yardstick, {nameOf});
  const lost = `<div class="chart-empty"><p>${esc(L('โหลดข้อมูลส่วนนี้ไม่สำเร็จ', 'This part did not load'))}</p></div>`;
  if (state.view === 'ahead') el.innerHTML = state.ahead ? aheadHtml(state.ahead) : lost;
  if (state.view === 'traffic') el.innerHTML = state.ahead ? trafficHtml(state.ahead.traffic, state.ahead.cases) : lost;
  if (state.view === 'due') el.innerHTML = comingHtml({within: termFinding(state.scope).within, list: state.notThere, rowOf, today: state.today, highways: state.ways, selectedId: state.panel.id, roadsFirst: state.role === 'branch'});
  if (state.view === 'province') el.innerHTML = provinceHtml(byProvince(filterDecrees(state.decrees, {...values(), province: ''}, {lineOf, textOf: d => (state.texts[d.index] ??= searchText(d, state.agencies))})), {selected: province});
  if (state.view === 'year') {
    if (!state.trend) { el.innerHTML = `<div class="chart-empty"><p>${L('กำลังโหลด', 'Loading')}</p></div>`; loadTrend(); return; }
    el.innerHTML = state.trend === 'error' ? yearHtml(null) : yearHtml(state.trend, {province, chip: state.yearChip});
    for (const b of el.querySelectorAll('[data-trend-chip]')) b.onclick = () => { state.yearChip = b.dataset.trendChip; drawChart(); };
  }
}
function loadTrend() {
  state.trendTask ??= fetchJSON('data/trend/expropriation-decrees.json').then(t => { state.trend = t; }, e => { state.trend = 'error'; partial('trend'); console.warn(e); }).then(() => { if (state.view === 'year') drawChart(); });
}
/** Check points and named subdistricts are read when the first decree with a line opens. */
function loadChecks() {
  if (!currentLine()) return;
  state.placesTask ??= fetchJSON('data/places.json').then(p => { state.places = p; }, e => { partial('data/places.json'); console.warn(e); })
    .then(() => { if (current()) { renderPanel(); renderLegend(); updateSpatialLayers(); if (state.placesOn) fitMap(); } });
  if (state.checksTask) return;
  state.checksTask = fetchJSON('data/checks.json').then(c => { state.checks = c.rows; }, e => { state.checks = {}; partial('data/checks.json'); console.warn(e); })
    .then(() => { if (current()) { renderPanel(); renderLegend(); updateSpatialLayers(); } });
}
function openInsights(open) {
  $('insight-content').hidden = !open;
  $('insights').classList.toggle('is-collapsed', !open);
  $('toggle-insights').setAttribute('aria-expanded', String(open));
  $('toggle-insights').textContent = open ? 'ย่อกราฟ' : 'เปิดกราฟ';
  requestAnimationFrame(() => { syncBottomPanel(); drawChart(); });
}
function openTable() { $('results').hidden = false; closeMobilePanel(); $('toggle-table').focus(); }
function syncBottomPanel() {
  document.documentElement.style.setProperty('--bottom-panel-height', `${$('insights').getBoundingClientRect().height}px`);
  syncMapChrome();
  state.pins?.layout();
  state.provinceLabels?.layout();
}
/** Legend above the map's credit, the phone's first finding above the legend, by their measured heights. */
function syncMapChrome() {
  const panel = document.querySelector('.map-panel'), attrib = panel?.querySelector('.maplibregl-ctrl-attrib'), legend = $('map-legend'), status = $('map-status');
  if (!panel) return;
  if (attrib) {
    const shown = status && status.offsetWidth > 0 && getComputedStyle(status).display !== 'none', cs = getComputedStyle(attrib);
    const sides = ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce((sum, k) => sum + (parseFloat(cs[k]) || 0), 0);
    const room = shown ? Math.floor(attrib.getBoundingClientRect().right - status.getBoundingClientRect().right - 8 - sides) : 0;
    const max = shown && room > 160 ? `${room}px` : '';
    if (attrib.style.maxWidth !== max) attrib.style.maxWidth = max;
  }
  panel.style.setProperty('--attrib-h', `${attrib && attrib.offsetHeight ? Math.ceil(attrib.getBoundingClientRect().height) : 24}px`);
  panel.style.setProperty('--legend-h', `${legend && legend.offsetHeight ? Math.ceil(legend.getBoundingClientRect().height) : 0}px`);
}

function renderTable() {
  const rows = state.scope, start = state.page * PAGE, page = rows.slice(start, start + PAGE);
  $('result-rows').innerHTML = page.map(d => {
    const line = lineOf(d), a = state.agencies.get(d.agency), k = state.kinds.get(d.kind), c = readColor(line?.off), r = reachOf(line, state.version);
    return `<tr><td><button type="button" class="row-name" data-action="decree" data-id="${esc(d.id)}">${nameHtml(d.name)}</button></td>
      <td>${kindSwatch(d.kind)} ${esc(L(k.th, k.en))}</td><td>${esc(d.provinces.map(provinceName).join(' · ') || '—')}</td><td>${esc(a ? L(a.th, a.en) : '—')}</td>
      <td class="nowrap">${esc(dateText(d.date))}</td><td class="nowrap">${d.end ? `${esc(dateText(d.end))}<small>${esc(termName(d.term))}</small>` : '—'}</td>
      <td>${line ? esc(methodName(line.method)) : esc(L('ยังไม่มีเส้น', 'No line yet'))}</td>
      <td class="nowrap">${line ? (c ? `<i class="read-chip" style="background:${c.fill}" aria-hidden="true"></i><span class="data-number">${esc(metresText(line.off))}</span>${line.offBy === 'points' ? `<small>${esc(L('จุดตรวจ (RMS)', 'check points (RMS)'))}</small>` : line.offBy === 'zone' ? `<small>${esc(L('ถนนที่วิ่งไปตามเขต', 'road along the zone'))}</small>` : ''}` : esc(L('วัดไม่ได้', 'not readable'))) : '—'}</td>
      <td class="nowrap">${r ? `<span class="data-number">${num(r.reached)}/${num(r.named)}</span>${r.reached < r.named ? `<small>${esc(L('ยังไม่ครบ', 'falls short'))}</small>` : ''}` : line ? esc(L('ไม่มีรายชื่อ', 'no list')) : '—'}</td>
      <td class="nowrap">${d.pdf ? link(pdfHref(d, line), L('เปิด', 'Open')) : nameHtml(d.cite || '—', 'small')}</td></tr>`;
  }).join('') || `<tr><td colspan="10">${esc(L('ค้นไม่พบเอกสารตามเงื่อนไขนี้ในชุดข้อมูลที่ตรวจได้', 'No document in this data matches the filter'))}</td></tr>`;
  $('page-label').textContent = rows.length ? `${num(start + 1)}–${num(Math.min(start + PAGE, rows.length))} / ${num(rows.length)}` : '0';
  $('prev-page').disabled = state.page === 0;
  $('next-page').disabled = start + PAGE >= rows.length;
}

/* ---------- map ---------- */
function topChrome() {
  const toolbar = document.querySelector('.map-toolbar').getBoundingClientRect(), bar = $('mode-bar');
  return {bottom: bar && bar.offsetHeight ? Math.max(toolbar.bottom, bar.getBoundingClientRect().bottom) : toolbar.bottom};
}
function cameraPadding() {
  const height = $('map').clientHeight, panel = $('insights').getBoundingClientRect().height, edge = Math.min(48, Math.max(12, (height - panel) / 6));
  const mapTop = $('map').getBoundingClientRect().top, aha = $('map-aha'), legend = $('map-legend');
  const top = !aha.hidden && aha.offsetHeight ? aha.getBoundingClientRect().top : legend.offsetHeight ? legend.getBoundingClientRect().top : null;
  let bottom = top != null ? height - (top - mapTop) + 12 : panel + edge;
  if (sheetOpen()) bottom = Math.max(bottom, Math.round(window.innerHeight * 0.64) - (window.innerHeight - height - mapTop) + 8);
  return {top: Math.max(edge, topChrome().bottom - mapTop + 12), left: edge, right: edge, bottom: Math.min(height * 0.7, bottom)};
}
function pitchedPadding() {
  const mapTop = $('map').getBoundingClientRect().top, legend = $('map-legend');
  return {top: Math.round(topChrome().bottom - mapTop + 12), bottom: Math.round($('insights').getBoundingClientRect().height + 40), left: legend.offsetWidth && !mobilePortrait() ? Math.min(200, legend.offsetWidth + 24) : 24, right: 24};
}
const lineBounds = (line, version = state.version) => boundsOfPaths(pathsOf(shapeOf(line, version)));
/** The decrees the first finding stands on: those within term in the province named most, else the drawn ones. */
/**
 * The zones the map speaks of. For whoever opens branches, with nothing open: the new roads still to come, tall where they
 * are being built; every other zone is a faint line. Otherwise null, and a tall wall is a decree within its term.
 */
function loudRoads() {
  if (state.role !== 'branch' || state.panel.mode !== 'overview') return null;
  const list = state.coming.filter(x => lineOf(x.d));
  return list.length ? new Map(list.map(x => [x.d.id, x])) : null;
}
const LEAD_KM = 45;
const isTall = (d, loud) => (loud ? loud.get(d.id)?.state === 'building' : d.term === 'within');
function leadDecrees() {
  const loud = loudRoads();
  if (loud) {
    const building = [...loud.values()].filter(x => x.state === 'building').map(x => x.d), list = building.length ? building : [...loud.values()].map(x => x.d);
    if ($('province').value) return list;
    // Where most of them stand together, so the first picture shows roads and not the whole country.
    const at = list.map(d => pointOf(lineOf(d), state.version)), near = (a, b) => Math.hypot((a[0] - b[0]) * 107, (a[1] - b[1]) * 110.6) < LEAD_KM;
    return at.map(a => list.filter((_, i) => near(a, at[i]))).reduce((best, g) => (g.length > best.length ? g : best));
  }
  const t = termFinding(state.scope), top = t.top?.code;
  const lead = t.within.filter(d => lineOf(d) && (!top || d.provinces.includes(top)));
  return lead.length ? lead : state.drawn;
}
/** What the camera frames now. */
function focusBox() {
  if (state.panel.mode === 'point' && state.point) {
    const k = 1 / (111320 * Math.cos((state.point[1] * Math.PI) / 180)), z = state.result?.zones[0], r = Math.max(700, Math.min(2000, (z?.edge || 0) * 1.3)), [x, y] = state.point;
    return {box: mergeBounds([[x - r * k, y - r / 110574, x + r * k, y + r / 110574]]), kind: 'point'};
  }
  const line = currentLine();
  if (line) {
    const s = line.sheets[state.sheetIndex];
    if (s) { const c = cornersFor(s, versionOf(line, state.version)); return {box: boundsOfPaths([c]), kind: 'sheet'}; }
    // Both versions stay in the frame, so the shift is seen.
    // (unless they lie so far apart that neither could be read: then the one on view).
    const frames = state.placesOn ? currentPlaces().map(p => boundsOfPaths(p.rings)) : [], shown = lineBounds(line), other = line.aligned ? lineBounds(line, versionOf(line, state.version) === 'aligned' ? 'draft' : 'aligned') : null;
    const span = b => Math.max(b[2] - b[0], b[3] - b[1]), both = mergeBounds([shown, other]);
    return {box: mergeBounds([span(both) > Math.max(0.06, 6 * span(shown)) ? shown : both, ...frames]), kind: 'decree'};
  }
  const d = current();
  if (d && d.provinces.length) { const b = provincesBox(d.provinces); if (b) return {box: b, kind: 'province'}; }
  const code = $('province').value, lead = leadDecrees();
  if (code && !lead.length) { const b = provincesBox([code]); if (b) return {box: b, kind: 'province'}; }
  return {box: mergeBounds(lead.map(x => lineBounds(lineOf(x)))), kind: 'lead'};
}
function provincesBox(codes) {
  const boxes = codes.map(c => provinceBounds(state.provinces, c, maplibregl.LngLatBounds)).filter(Boolean).map(b => [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
  return mergeBounds(boxes);
}
function fitMap({instant = false} = {}) {
  if (!state.loaded) return;
  const {box, kind} = focusBox();
  if (!box) return;
  const w = box[2] - box[0], h = box[3] - box[1], pad = Math.max(0.0015, Math.max(w, h) * (kind === 'sheet' ? 0.02 : 0.06));
  const b = new maplibregl.LngLatBounds([box[0] - pad, box[1] - pad], [box[2] + pad, box[3] + pad]);
  const wide = h > 1.2 || w > 1.2, preset = wide ? 'plan' : cameraPreset(), pitched = preset !== 'plan' && !mobilePortrait(), recenter = sheetOpen();
  const corners = [[b.getWest(), b.getSouth()], [b.getEast(), b.getSouth()], [b.getEast(), b.getNorth()], [b.getWest(), b.getNorth()]];
  fitPitched(state.map, b, {preset, padding: pitched ? pitchedPadding() : cameraPadding(), maxZoom: 16.4, minZoom: kind === 'lead' || kind === 'province' ? 4.5 : 7, animate: animate() && !instant,
    points: pitched ? corners : null, shift: mobilePortrait() && !wide && !recenter ? -0.12 : null, recenter});
  state.lastPreset = preset;
}
/** A ring of `radius` metres around a point: the focus region of the building massing. */
function circleRing([lng, lat], radius = FOCUS_RADIUS_M, steps = 24) {
  const kx = 111320 * Math.cos((lat * Math.PI) / 180), ring = Array.from({length: steps}, (_, i) => { const a = (i / steps) * 2 * Math.PI; return [lng + (Math.cos(a) * radius) / kx, lat + (Math.sin(a) * radius) / 110574]; });
  ring.push([...ring[0]]);
  return ring;
}

/** One feature per line and version. */
function lineFeatures() {
  const out = [];
  for (const d of state.decrees) {
    const line = lineOf(d);
    if (!line) continue;
    for (const v of line.aligned ? ['draft', 'aligned'] : ['draft']) {
      const shape = line[v], b = lineBounds(line, v), size = (b[2] - b[0]) * (b[3] - b[1]);
      for (const {part, z, geometry} of partsOf(shape)) out.push({type: 'Feature', properties: {sid: d.index, v, only: line.aligned ? 0 : 1, color: kindColor(d.kind), size, part, z}, geometry});
    }
  }
  return out;
}
const wallPaths = new Map();
function wallsOf(d, line) {
  const v = versionOf(line, state.version), key = `${line.index}:${v}`;
  if (!wallPaths.has(key)) wallPaths.set(key, pathsOf(line[v]));
  return wallPaths.get(key);
}
function sceneWalls() {
  const open = current();
  // While a decree is checked, its neighbours would stand in front of the printed map: they stay as lines on the ground.
  const loud = loudRoads(), list = open ? (lineOf(open) ? [open] : []) : loud ? [...loud.values()].map(x => x.d) : state.drawn;
  return list.map(d => ({id: d.id, paths: wallsOf(d, lineOf(d)), color: checkColor() || kindColor(d.kind), tall: isTall(d, loud), quiet: false}));
}
function updateSpatialLayers() {
  if (!state.loaded) return;
  const map = state.map, code = $('province').value, open = current(), line = lineOf(open);
  const loud = loudRoads(), anywhere = filterDecrees(state.decrees, {...values(), province: ''}, {lineOf, textOf: d => (state.texts[d.index] ??= searchText(d, state.agencies))});
  const rows = (loud ? roadsAhead(anywhere, rowOf, state.today, newerOf).map(x => x.d) : anywhere).flatMap(d => d.provinces.map(p => ({provinceCode: p, lineIds: [d.id]})));
  const model = state.provinceLayers?.update({rows, selectedCode: code, visible: true});
  state.provinceLabels?.update(model && !open ? model.provinces.filter(p => p.stations > 0 || p.code === code).map(p => ({id: p.code, name: provinceName(p.code), unit: loud ? L('ถนนใหม่ที่กำลังมา', 'new roads on the way') : '', count: num(p.stations), state: p.state, quiet: Boolean(code) && p.code !== code, labelPoint: p.feature.properties?.labelPoint || null, feature: p.feature})) : [], {selectedId: code, LngLatBounds: maplibregl.LngLatBounds});
  const ids = new Set(state.drawnIds);
  if (line) ids.add(open.index);
  const strong = (loud ? [...loud.values()].map(x => x.d) : state.drawn.filter(d => isTall(d, null))), dashed = loud ? strong.filter(d => !isTall(d, loud)) : [];
  if (FORM === 'b' && state.view3d) for (const d of line ? [open] : strong) ids.delete(d.index);
  state.linesLayer?.update({ids, version: state.version, selected: line ? open.index : -1, checking: checkColor(), strong: strong.map(d => d.index), dashed: dashed.map(d => d.index), quiet: Boolean(loud)});
  state.roadsNow?.setVisible(Boolean(line) && state.roadsOn);
  state.frames?.set(line && state.placesOn ? currentPlaces() : []);
  state.checkPoints?.set(line && state.version === 'draft' || (line && !line.aligned) ? state.checks?.[line.id] : []);
  if (line && mapShown()) state.overlay?.show({key: line.id, sheets: line.sheets, version: versionOf(line, state.version), opacity: state.opacity, dark: theme() === 'dark'});
  else state.overlay?.hide();
  // The highways a zone meets, with their counts: hidden while the printed map is on, which needs the ground clear.
  const roads = open && !checking() && state.highways?.length ? (rowOf(open)?.roads || []).map(([i, distance, lng, lat]) => ({h: state.ways[i], distance, lng, lat, paths: linesOf(state.highways[state.ways[i].index])})) : [];
  state.aheadLayers?.setRoads(roads);
  const near = state.panel.mode === 'point' && state.result?.zones[0];
  state.aheadLayers?.setPoint(state.point, near && near.at && near.edge > 40 ? {at: near.at, text: metresText(near.edge)} : null);
  if (state.scene) {
    state.scene.setEnabled(state.view3d);
    state.scene.setWalls(FORM === 'now' ? sceneWalls() : []);
    state.scene.setSlabs(FORM === 'b' && state.view3d ? (line ? [open] : strong).map(d => ({id: d.id, shape: shapeOf(lineOf(d), state.version), color: checkColor() || kindColor(d.kind), dashed: !line && dashed.includes(d)})) : []);
    state.scene.setSelected(line ? open.id : '');
    state.scene.setScale({zoom: map.getZoom(), latitude: map.getCenter().lat});
  }
  // Buildings stand around the first finding; around an open decree only when its printed map is off (they would hide it).
  const anchors = open ? (line && !mapShown() ? [pointOf(line, state.version)] : []) : leadDecrees().slice(0, 3).map(d => pointOf(lineOf(d), state.version));
  state.massing?.update({regions: state.view3d ? anchors.map(p => circleRing(p)) : [], hosts: [], anchors, enabled: true, city: state.view3d && !checking(), zoom: map.getZoom(), latitude: map.getCenter().lat})?.catch(e => console.warn('Massing', e));
  state.pins?.layout();
}
function disposeSpatial() {
  for (const k of ['scene', 'massing', 'overlay', 'aheadLayers', 'checkPoints', 'frames', 'roadsNow', 'linesLayer', 'provinceLayers']) { try { state[k]?.dispose(); } catch (e) { console.warn('dispose', k, e); } state[k] = null; }
}
function installSpatialLayers() {
  const map = state.map, palette = basemapPalette(theme()), before = MASSING_BEFORE;
  state.loaded = true;
  state.provinceLayers = state.provinces?.features?.length ? installProvinceLayers(map, state.provinces, {fill: false, outlineBefore: before}) : null;
  state.roadsNow = installRoadsNow(map, {beforeId: before});
  state.aheadLayers = installAheadLayers(map, window.maplibregl, {beforeId: before, color: cssVar('--map-marker-stroke', '#182327'), halo: cssVar('--map-marker-halo', '#FFFFFF')});
  state.frames = installPlaceFrames(map, {beforeId: before});
  state.massing = installMassing(map, {
    beforeId: before, colors: {quiet: palette.massingQuiet, focus: palette.massingFocus, ground: palette.ground},
    tileUrl: t => (state.tileTemplate ? state.tileTemplate.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y) : ''),
    focusRenderer: state.THREE ? 'external' : 'maplibre', onFeatures: features => { state.scene?.setContext(features); },
  });
  if (state.THREE) {
    try {
      state.scene = installScene(map, state.THREE, maplibregl, {beforeId: before, reducedMotion: reduced,
        palette: {context: cssVar('--scene-context', '#FFFFFF'), lineQuiet: cssVar('--scene-line-quiet', '#B4BDB7'), edge: cssVar('--map-marker-stroke', '#182327'), hover: cssVar('--map-hover-stroke', '#347DA8'), selected: cssVar('--map-selected-stroke', '#176B82'), shadowOpacity: Number(cssVar('--scene-shadow-opacity', '0.2')) || 0.2}});
    } catch (e) { state.scene = null; console.warn('3D scene unavailable', e); }
  }
  // Over the buildings and the scene, so none of them hides where a zone ends; its fill lies on the ground under them.
  state.linesLayer = installLines(map, lineFeatures(), {beforeId: before, fillBefore: [CITY_LAYER, FOCUS_LAYER].find(id => map.getLayer(id))});
  state.checkPoints = installCheckPoints(map, {beforeId: before});
  state.overlay = installGazetteOverlay(map, {library: window.maplibregl, beforeId: ROADS_NOW, limit: mobilePortrait() ? MAX_SHEETS.phone : MAX_SHEETS.wide, onState: s => { state.overlayState = s; renderMapStatus(); }});
  updateSpatialLayers();
  if (!state.initialCameraDone) { state.initialCameraDone = true; fitMap({instant: true}); }
}

function renderMapStatus() {
  const s = state.overlayState, line = currentLine();
  const loud = loudRoads();
  let text = loud ? L(`ถนนใหม่ที่กำลังมา ${num(loud.size)} จาก ${num(state.drawn.length)} เส้นบนแผนที่`, `${num(loud.size)} new roads on the way, of ${num(state.drawn.length)} lines on the map`)
    : L(`${num(state.drawn.length)} เส้นบนแผนที่ จาก ${num(state.scope.length)} ฉบับ`, `${num(state.drawn.length)} lines on the map of ${num(state.scope.length)} decrees`);
  if (line && mapShown()) {
    if (s.failed) text = L('โหลดแผนที่ราชกิจจาฯ ไม่สำเร็จ ลองเลื่อนแผนที่เพื่อโหลดใหม่', 'The gazette map did not load; move the map to try again');
    else if (s.loading) text = L('กำลังวางแผนที่ราชกิจจาฯ…', 'Laying the gazette map…');
    else if (!s.shown) text = L('ซูมเข้า หรือเลือกแผ่นในแผงข้อมูล เพื่อดูแผนที่ราชกิจจาฯ', 'Zoom in, or choose a sheet in the panel, to see the gazette map');
    else text = line.sheets.length > 1 ? L(`แผนที่ราชกิจจาฯ ${num(s.shown)} จาก ${num(line.sheets.length)} แผ่น`, `Gazette map: ${num(s.shown)} of ${num(line.sheets.length)} sheets`) : L('แผนที่ราชกิจจาฯ วางแล้ว', 'Gazette map in place');
  }
  $('map-status').textContent = text;
}

/** Decrees under a point: walls first (nearest), then lines and zones on the ground. */
function decreesAt(point) {
  const out = (state.scene?.hitTest([point.x, point.y]) || []).map(h => h.id);
  for (const sid of state.linesLayer?.at(point) || []) { const d = state.decrees[sid]; if (d && !out.includes(d.id)) out.push(d.id); }
  return out;
}
function renderRayStatus(ids, cycle = 0) {
  const el = $('ray-status'), list = ids.slice(0, 8);
  // The open decree needs no name under the pointer; its panel says it.
  if (!list.length || (list.length === 1 && list[0] === state.panel.id)) { el.hidden = true; return; }
  const active = Math.min(list.length - 1, cycle), d = state.byId.get(list[active]);
  el.innerHTML = `<span class="ray-dots" aria-hidden="true">${list.map((_, i) => `<i class="ray-dot${i === active ? ' is-active' : ''}"></i>`).join('')}</span><span class="ray-name">${nameHtml(d.name)}<small>${esc(d.end ? `${termName(d.term)} · ${dateText(d.end)}` : dateText(d.date))}${list.length > 1 ? ` · ${esc(L('กดซ้ำเพื่อสลับ', 'press again for the next'))}` : ''}</small></span>`;
  el.hidden = false;
}
function wireMap() {
  let frame = 0;
  state.map.on('mousemove', e => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!state.loaded) return;
      if (state.picking) { state.map.getCanvas().style.cursor = 'crosshair'; $('ray-status').hidden = true; return; }
      const ids = decreesAt(e.point), top = ids[0] || '';
      state.map.getCanvas().style.cursor = top ? 'pointer' : '';
      state.scene?.setHover(top);
      state.linesLayer?.hover(top ? state.byId.get(top).index : -1, state.version);
      renderRayStatus(ids, ids.join() === state.cycle.ids.join() ? state.cycle.cycle : 0);
    });
  });
  state.map.on('mouseout', () => { state.scene?.setHover(''); state.linesLayer?.hover(-1); $('ray-status').hidden = true; });
  state.map.on('click', e => {
    if (state.picking) { setPoint([e.lngLat.lng, e.lngLat.lat]); return; }
    if (!state.loaded) return;
    const ids = decreesAt(e.point);
    if (!ids.length) { state.cycle = {ids: [], cycle: 0}; return; }
    state.cycle = cycleHits(state.cycle, ids);
    const id = ids[state.cycle.cycle];
    renderRayStatus(ids, state.cycle.cycle);
    if (id !== state.panel.id) selectDecree(id);
  });
}
function updatePins() {
  if (!state.pins) return;
  const open = current(), loud = loudRoads(), rows = [], context = [];
  for (const d of state.drawn) {
    const line = lineOf(d), [lng, lat] = pointOf(line, state.version), row = {id: d.id, lng, lat, name: d.name};
    if (open ? d.id === open.id : loud ? loud.has(d.id) : true) rows.push(row); else context.push(row);
  }
  if (open && lineOf(open) && !rows.length) { const [lng, lat] = pointOf(lineOf(open), state.version); rows.push({id: open.id, lng, lat, name: open.name}); }
  state.pins.update(checking() ? [] : rows, {contextRows: checking() ? [] : context});
  state.pins.select(open?.id || '');
}
const shortName = s => { const g = [...new Intl.Segmenter('th', {granularity: 'grapheme'}).segment(s)].map(x => x.segment); return g.length > 34 ? `${g.slice(0, 33).join('').trimEnd()}…` : s; };

function initMap() {
  if (!window.maplibregl) throw new Error('Map library is unavailable');
  state.mapTheme = theme();
  state.map = new maplibregl.Map({container: 'map', pixelRatio: budgetPixelRatio(mapBudget()), maxTileCacheZoomLevels: mapBudget().cacheZoomLevels, center: BANGKOK.center, zoom: BANGKOK.zoom, pitch: 0, maxPitch: 85, attributionControl: {compact: true}, style: buildMapStyle(state.mapTheme), canvasContextAttributes: {antialias: !mobilePortrait()}});
  state.map.addControl(new maplibregl.NavigationControl({showCompass: true, visualizePitch: true}), 'top-right');
  const chrome = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { syncMapChrome(); state.pins?.layout(); }) : null, attrib = $('map').querySelector('.maplibregl-ctrl-attrib');
  if (chrome) { if (attrib) chrome.observe(attrib); chrome.observe($('map-legend')); chrome.observe($('map-status')); }
  syncMapChrome();
  const reservedBottom = () => $('insights').getBoundingClientRect().height + 12;
  state.provinceLabels = installAreaLabels(state.map, $('map'), {className: 'province-label', hostId: 'province-labels', hostLabel: L('จังหวัดบนแผนที่', 'Provinces on the map'), minZoom: 0, maxZoom: PROVINCE_CHIPS_MAX_ZOOM, verb: L('กดเพื่อดูจังหวัดนี้', 'press to see this province'), unit: L('ฉบับ', 'decrees'), reservedBottom,
    onSelect: code => { $('province').value = code; state.panel = {mode: 'overview', id: ''}; update({fit: true}); }});
  state.pins = installStationPins(state.map, $('map'), {
    reservedBottom, labelMinZoom: 8.4,
    // Names of the decrees within their term; the others are named from a closer look, or when none of those is in view.
    labelLimit: zoom => {
      const small = mobilePortrait();
      if (zoom >= 12) return small ? 10 : 30;
      // Names of decrees within their term come first; the others are named only where none of those is on screen.
      const {clientWidth: w, clientHeight: h} = state.map.getContainer();
      const loud = loudRoads(), n = state.drawn.filter(d => { if (!isTall(d, loud)) return false; const p = state.map.project(pointOf(lineOf(d), state.version)); return p.x > 0 && p.x < w && p.y > 0 && p.y < h - reservedBottom(); }).length;
      return Math.min(small ? 5 : 10, n || 8);
    }, overlayLabel: L('หมุดของเส้นเขตสำรวจ ใช้ลูกศรเลือกหมุดถัดไป', 'Pins of the survey lines; use the arrow keys for the next one'),
    altitude: row => { const d = state.byId.get(row.id), loud = loudRoads(); return FORM === 'now' && state.view3d && state.scene && (!loud || loud.has(d.id)) ? state.scene.heightOf(isTall(d, loud)) : 0; },
    // A road that is coming is named with the date its agency gives, so the map says when as well as where.
    describe: row => { const d = state.byId.get(row.id), loud = loudRoads(), x = loud?.get(d.id), due = dueText(x?.project, state.today); return {label: [d.name, x ? stateName(x.state) : termName(d.term), due ? due.text : ''].filter(Boolean).join(' · '), shortLabel: shortName(x ? [x.count ? yearText(x.count.slice(0, 4)) : '', roadLabel(x)].filter(Boolean).join(' · ') : d.name), color: kindColor(d.kind), priority: isTall(d, loud) ? 2 : 1}; },
    onSelect: r => selectDecree(r.id), onHover: r => { state.scene?.setHover(r ? r.id : ''); state.linesLayer?.hover(r ? state.byId.get(r.id).index : -1, state.version); renderRayStatus(r ? [r.id] : []); },
    onLayout: () => renderMapStatus(),
  });
  updatePins();
  wireMap();
  state.map.on('style.load', installSpatialLayers);
  state.map.on('zoomend', () => { if (state.loaded && state.scene?.setScale({zoom: state.map.getZoom(), latitude: state.map.getCenter().lat})) state.pins?.layout(); });
  state.map.on('error', e => console.warn('Map resource', e.error?.message || e));
  reloadOnContextLoss(state.map);
  fetch(TILEJSON_URL).then(r => r.json()).then(j => { state.tileTemplate = j.tiles?.[0] || ''; if (state.loaded) updateSpatialLayers(); }).catch(e => { partial('basemap'); console.warn('TileJSON', e); });
}
async function startMap() {
  const el = $('map-failure');
  try {
    await loadMapLibrary();
    try { state.THREE = await loadThree(); } catch (e) { state.THREE = null; console.warn('3D unavailable, 2D lines only', e); }
    el.hidden = true;
    initMap();
  } catch (e) {
    el.hidden = false;
    el.innerHTML = `<p>${L('โหลดแผนที่ไม่สำเร็จ ข้อมูล ตาราง และกราฟยังใช้งานได้', 'The map did not load; the data, table and charts still work')}</p><p class="hint">${esc(e.message || '')}</p><button type="button" class="btn">${L('ลองโหลดแผนที่ใหม่', 'Try the map again')}</button>`;
    el.querySelector('button').onclick = event => { event.target.disabled = true; startMap(); };
    console.warn(e);
  }
}
function toggle3d() {
  state.view3d = !state.view3d;
  $('toggle-3d').setAttribute('aria-pressed', String(state.view3d));
  renderLegend();
  updateSpatialLayers();
  updatePins();
  if (state.map) { applyPreset(state.map, cameraPreset(), {animate: animate()}); state.lastPreset = cameraPreset(); }
  saveURL();
}

/* ---------- mobile sheet ---------- */
function openMobilePanel() {
  if (!mobilePortrait()) return;
  $('panel').classList.add('is-open');
  $('mobile-panel').setAttribute('aria-expanded', 'true');
  $('map-aha').hidden = true;
  if (state.loaded && state.panel.mode !== 'overview') fitMap();
}
function closeMobilePanel() {
  const wasOpen = $('panel').classList.contains('is-open');
  $('panel').classList.remove('is-open');
  $('mobile-panel').setAttribute('aria-expanded', 'false');
  if (mobilePortrait()) {
    $('mobile-panel').focus({preventScroll: true});
    renderMapAha();
    if (wasOpen && state.loaded) fitMap();
  }
}

/* ---------- data loading ---------- */
const DATA_WAIT_MS = 90000;
async function fetchJSON(resource) {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), DATA_WAIT_MS);
  try {
    const r = await fetch(resource, {signal: controller.signal, cache: 'no-cache'});
    if (!r.ok) { const e = new Error('data'); e.status = r.status; throw e; }
    return await r.json();
  } catch (e) { e.resource = resource; e.phase = 'data'; throw e; }
  finally { clearTimeout(timer); }
}
function fillOptions() {
  const add = (id, items) => { const s = $(id); for (const [v, label] of items) { const o = document.createElement('option'); o.value = v; o.textContent = label; s.append(o); } };
  const used = k => new Set(state.decrees.map(d => d[k]));
  const kinds = used('kind'), agencies = used('agency'), codes = new Set(state.decrees.flatMap(d => d.provinces));
  add('kind', state.data.kinds.filter(k => kinds.has(k.id)).map(k => [k.id, L(k.th, k.en)]));
  add('agency', state.data.agencies.filter(a => agencies.has(a.id)).map(a => [a.id, L(a.th, a.en)]));
  add('province', PROVINCE_LIST.filter(p => codes.has(p.code)).sort((a, b) => (EN ? a.en.localeCompare(b.en) : a.th.localeCompare(b.th, 'th'))).map(p => [p.code, L(p.th, p.en)]));
  add('term', TERMS.map(t => [t, termName(t)]));
  add('method', ['any', ...METHODS, ...(state.lines.some(l => fallsShort(l)) ? ['short'] : []), 'none'].map(m => [m, methodLabel(m)]));
}
function restoreFromURL() {
  const p = nav.read(), set = (id, v) => { if (v && [...$(id).options].some(o => o.value === v)) $(id).value = v; };
  $('search').value = p.get('q') || '';
  for (const k of ['kind', 'agency', 'term', 'method']) set(k, p.get(k));
  set('province', provinceByCode(p.get('province'))?.code || '');
  if (VIEWS.includes(p.get('view'))) state.view = p.get('view');
  if (SORTS.includes(p.get('sort'))) state.sort = p.get('sort');
  $('sort').value = state.sort;
  state.version = p.get('line') === 'draft' ? 'draft' : 'aligned';
  state.view3d = p.get('view3d') !== '0';
  state.placesOn = p.get('places') === '1';
  if (ROLES.includes(p.get('role'))) state.role = p.get('role');
  const at = parsePoint(p.get('pt') || '');
  if (at) { state.point = at; state.panel = {mode: 'point', id: ''}; $('check-input').value = pointText(at); readPoint(); }
  if (state.byId.has(p.get('decree'))) state.panel = {mode: 'decree', id: p.get('decree')};
}
function restoreFromHistory() {
  for (const f of FIELDS) $(f).value = '';
  Object.assign(state, {view: 'ahead', sort: 'date', role: 'branch', point: null, result: null, panel: {mode: 'overview', id: ''}, sheetIndex: -1, placesOn: false});
  $('check-input').value = '';
  restoreFromURL();
  $('toggle-3d').setAttribute('aria-pressed', String(state.view3d));
  loadChecks();
  if (state.panel.mode !== 'overview') loadAround();
  update({fit: true});
}
function wireEvents() {
  nameBoxes();
  let timer;
  for (const f of FIELDS) $(f).addEventListener(f === 'search' ? 'input' : 'change', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { dropPoint(); state.panel = {mode: 'overview', id: ''}; update({fit: f !== 'search'}); }, f === 'search' ? 180 : 0);
  });
  $('filters').addEventListener('submit', e => e.preventDefault());
  $('filters').addEventListener('reset', () => setTimeout(resetFilters, 0));
  for (const id of ['panel-view', 'filter-chips', 'crumbs', 'chart', 'mode-chips', 'result-rows', 'roles']) $(id).addEventListener('click', onAction);
  $('check-form').addEventListener('submit', submitPoint);
  $('pick-point').onclick = () => setPicking(!state.picking);
  $('cancel-pick').onclick = () => { setPicking(false); openMobilePanel(); };
  const tabs = [...document.querySelectorAll('[data-view]')];
  tabs.forEach((b, i) => {
    b.onclick = () => { state.view = b.dataset.view; drawChart(); saveURL(); };
    b.addEventListener('keydown', e => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const j = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      tabs[j].focus(); tabs[j].click();
    });
  });
  $('fit-map').onclick = () => { const b = mergeBounds(state.drawn.map(d => lineBounds(lineOf(d)))); state.panel = {mode: 'overview', id: ''}; update(); if (b && state.map) state.map.fitBounds([[b[0], b[1]], [b[2], b[3]]], {padding: cameraPadding(), pitch: 0, bearing: 0, animate: animate()}); state.lastPreset = 'plan'; };
  $('bangkok-map').onclick = () => { if (state.map) applyPreset(state.map, state.view3d ? 'city' : 'plan', {center: BANGKOK.center, zoom: BANGKOK.zoom, animate: animate()}); };
  $('toggle-3d').onclick = toggle3d;
  $('mobile-panel').onclick = () => { $('panel').classList.contains('is-open') ? closeMobilePanel() : openMobilePanel(); };
  $('close-mobile-panel').onclick = closeMobilePanel;
  document.querySelector('.skip').onclick = () => { openMobilePanel(); $('dataset-title').focus(); };
  $('toggle-insights').onclick = () => openInsights($('insight-content').hidden);
  if (typeof ResizeObserver === 'function') new ResizeObserver(syncBottomPanel).observe($('insights')); else window.addEventListener('resize', syncBottomPanel);
  $('open-table').onclick = openTable;
  $('toggle-table').onclick = () => { $('results').hidden = true; $('open-table').focus(); };
  $('sort').onchange = () => { state.sort = $('sort').value; update(); };
  $('prev-page').onclick = () => { state.page--; renderTable(); };
  $('next-page').onclick = () => { state.page++; renderTable(); };
  $('result-rows').addEventListener('click', e => { if (e.target.closest('[data-action="decree"]')) $('results').hidden = true; });
  $('theme').onchange = applyTheme;
  const media = matchMedia('(prefers-color-scheme: dark)'), onColor = () => { if ($('theme').value === 'auto') applyTheme(); };
  if (media.addEventListener) media.addEventListener('change', onColor); else media.addListener(onColor);
  matchMedia('(max-width: 760px) and (orientation: portrait)').addEventListener?.('change', () => { if (!mobilePortrait()) $('panel').classList.remove('is-open'); renderPanel(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && state.picking) { setPicking(false); $('pick-point').focus(); return; }
    if (e.key === 'Escape' && !$('results').hidden) { $('results').hidden = true; $('open-table').focus(); return; }
    if (e.target.closest?.('input, select, textarea, .station-pin, [role="tab"], .maplibregl-canvas') || !current()) return;
    if (e.key === 'ArrowRight' && e.altKey === false && e.target.closest?.('.queue')) step(1);
    if (e.key === 'ArrowLeft' && e.altKey === false && e.target.closest?.('.queue')) step(-1);
  });
  // The day may turn while the page is open: terms are computed again (a decree's last day is tonight).
  setInterval(() => { const t = todayInBangkok(); if (t !== state.today) { indexData(t); update(); } }, 60000);
}

/** What is missing, said on the page (citymeter-shell `citymeter:partial`): [Thai name, Thai effect, English name, English effect]. */
const PARTIAL = {
  'data/boundaries.json': ['เส้นเขตสำรวจ', 'แผนที่ไม่มีเส้น รายการและลิงก์ราชกิจจาฯ ยังครบ', 'Survey lines', 'The map has no lines; the list and the gazette links are complete'],
  'data/provinces.geojson': ['กรอบจังหวัด', 'แผนที่ไม่แสดงขอบจังหวัด', 'Province outlines', 'The map shows no province outlines'],
  'data/checks.json': ['จุดตรวจ', 'แผงของแต่ละฉบับไม่แสดงจุดตรวจ', 'Check points', 'A decree’s panel shows no check points'],
  'data/places.json': ['แขวงและตำบลที่ พ.ร.ฎ. ระบุ', 'แผงของแต่ละฉบับไม่แสดงกรอบและชื่อที่เส้นยังไม่ถึง', 'Subdistricts named', 'A decree’s panel shows no frames and no names of missed places'],
  'data/ahead.json': ['ภาพข้างหน้า', 'ไม่แสดงถนนที่กำลังมา โอกาส และรถบนถนนใหญ่ รายการ พ.ร.ฎ. ยังครบ', 'The look ahead', 'Roads on the way, their odds and highway counts are missing; the decrees are complete'],
  'data/highways.json': ['แนวทางหลวงที่นับรถ', 'แผนที่ไม่แสดงทางหลวงใกล้เขต และผลเช็กที่ดินไม่มีจำนวนรถ', 'Counted highways', 'The map shows no highways near a zone, and a land check has no traffic'],
  'data/districts.json': ['กรอบอำเภอ', 'ผลเช็กที่ดินไม่บอกอำเภอและฉบับที่ยังไม่มีเส้น', 'District frames', 'A land check does not name the district or its decrees without a line'],
  'people': ['ประมาณการประชากร', 'แผงไม่แสดงคนรอบแนวถึงปี 2573', 'Population projection', 'The panel does not show the people around a zone to 2030'],
  'trend': ['จำนวนฉบับรายปี', 'กราฟรายปีไม่แสดง ส่วนอื่นยังครบ', 'Decrees by year', 'The yearly chart is missing; the rest is complete'],
  'basemap': ['แผนที่ฐาน', 'ถนน แหล่งน้ำ และอาคารพื้นหลังอาจไม่แสดง ข้อมูลในแผงและตารางยังใช้ได้', 'Basemap', 'Roads, water and background buildings may be missing; the panel and the table still work'],
};
function partial(key) {
  const w = PARTIAL[key];
  if (w) window.dispatchEvent(new CustomEvent('citymeter:partial', {detail: {id: key, label: w[0], effect: w[1], labelEn: w[2], effectEn: w[3]}}));
}
function indexData(today) {
  state.today = today;
  state.decrees = decodeDecrees(state.data, today);
  if (!state.lines.length) for (const d of state.decrees) d.line = null;
  state.byId = new Map(state.decrees.map(d => [d.id, d]));
  state.agencies = new Map(state.data.agencies.map(a => [a.id, a]));
  state.kinds = new Map(state.data.kinds.map(k => [k.id, k]));
  state.links = new Map((state.ahead?.links || []).map(([i, prev, next]) => [state.decrees[i].id, {prev: state.decrees[prev] || null, next: state.decrees[next] || null}]));
  if (state.point) readPoint();
}

async function init() {
  try {
    const resources = ['data/landexpropriation.json', 'data/boundaries.json', 'data/provinces.geojson', 'data/ahead.json'];
    const results = await Promise.allSettled(resources.map(fetchJSON));
    if (results[0].status === 'rejected') throw results[0].reason;
    state.data = results[0].value;
    resources.forEach((r, i) => { if (i && results[i].status === 'rejected') { partial(r); console.warn('Optional dataset unavailable', r, results[i].reason); } });
    state.lines = results[1].status === 'fulfilled' ? decodeLines(results[1].value) : [];
    state.provinces = results[2].status === 'fulfilled' && results[2].value?.type === 'FeatureCollection' ? results[2].value : {type: 'FeatureCollection', features: []};
    state.ahead = results[3].status === 'fulfilled' ? results[3].value : null;
    state.ways = state.ahead ? zoneHighways(state.ahead) : [];
    indexData(todayInBangkok());
    registerDataNames(state);
    fillOptions();
    restoreFromURL();
    $('toggle-3d').setAttribute('aria-pressed', String(state.view3d));
    try { $('theme').value = localStorage.getItem(THEME_KEY) || 'auto'; } catch { /* private mode */ }
    applyTheme();
    wireEvents();
    update();
    if (state.panel.mode !== 'overview') { openMobilePanel(); loadChecks(); loadAround(); }
    state.ready = true;
    window.dispatchEvent(new CustomEvent('citymeter:ready'));
    startMap();
  } catch (e) {
    window.dispatchEvent(new CustomEvent('citymeter:load-error', {detail: {message: L('โหลดข้อมูลไม่สำเร็จ กรุณาลองอีกครั้ง', 'The data did not load; please try again'), resource: e.resource, status: e.status, phase: e.phase || 'startup', diagnostic: e.message}}));
    console.error(e);
  }
}

// Developer hook for a browser console (not an API; may change without notice).
window.__citymeter = {state, get map() { return state.map; }, update, fitMap, selectDecree, setPoint, setRole, setVersion, daysBetween};

init();
