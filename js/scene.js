/**
 * Land Expropriation 3D scene — a three.js scene drawn inside one MapLibre custom layer (the family recipe: one soft
 * shadow on the ground from the city massing, a quiet fill light, objects under the cursor cycled on repeated clicks).
 *
 * Content:
 *  - walls: a translucent curtain stands on every drafted survey line, fading upwards, with a crisp line along its top.
 *    A survey line is two metres of ink on a map: from an oblique camera it disappears between buildings, the curtain
 *    does not. The height carries ONE yes-or-no reading, said in the legend: a decree still within its term stands
 *    tall, every other line low. It is a display height that follows the zoom (WALL), never a measure of anything.
 *    The colour is the kind of project (LDS categorical series token), the same as the line on the ground.
 *  - context massing: the buildings around the focus (merged, translucent, never pickable, never hiding data: depth is
 *    cleared before the scene).
 *
 * Coordinates: scene units are metres relative to ORIGIN (Bangkok); x = east, y = up, z = south. Vertex positions are
 * stored relative to the origin, and the 64-bit map matrix is combined with the origin transform on the CPU before it
 * reaches the GPU, so the geometry does not jitter in 32-bit shader math.
 */
import earcut from './vendor/earcut.js';

export const SCENE_LAYER = 'expropriation-scene';
export const ORIGIN = Object.freeze({lng: 100.5231, lat: 13.7367});
/** Wall display: a tall wall is `px` screen pixels up to zoom 11, `pxNear` from zoom 16, never below `minM` metres; a low
 * wall is `low` of it; `foot` and `top` are the curtain's opacity at the ground and at the top edge. */
export const WALL = Object.freeze({px: 58, pxNear: 74, minM: 16, low: 0.3, foot: 0.56, top: 0.08, quiet: 0.3});
export const SHADOW_RADIUS_M = 3200;
const SLAB = {high: 9, min: 7};   // TEMPORARY

/* ---------- pure geometry helpers (unit-tested) ---------- */

/** Metres per Mercator unit at the origin latitude and the origin Mercator coordinate. */
export function sceneTransform(maplibregl, origin = ORIGIN) {
  const mc = maplibregl.MercatorCoordinate.fromLngLat([origin.lng, origin.lat], 0);
  const scale = mc.meterInMercatorCoordinateUnits();
  return {x: mc.x, y: mc.y, z: mc.z, scale};
}

/** [lng, lat, altitude m] → scene [x, y, z] (x east, y up, z south) with a transform from sceneTransform(). */
export function toScene(maplibregl, t, lng, lat, alt = 0) {
  const mc = maplibregl.MercatorCoordinate.fromLngLat([lng, lat], 0);
  return [(mc.x - t.x) / t.scale, alt, (mc.y - t.y) / t.scale];
}

/**
 * Extrude a polygon (outer ring + holes, scene XZ coordinates) from `base` to `height`.
 * Returns positions/normals/indices. Roof via earcut; walls per edge with flat normals.
 */
export function buildExtrusion(rings, {height = 10, base = 0} = {}) {
  const positions = [], normals = [], indices = [];
  const push = (x, y, z, n) => { positions.push(x, y, z); normals.push(n[0], n[1], n[2]); return positions.length / 3 - 1; };
  const flat = [], holes = [];
  rings.forEach((ring, r) => {
    const pts = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring;
    if (r > 0) holes.push(flat.length / 2);
    for (const [x, z] of pts) flat.push(x, z);
  });
  if (flat.length < 6) return {positions: new Float32Array(0), normals: new Float32Array(0), indices: new Uint32Array(0)};
  // Roof (y up). earcut gives CCW/CW triangles in the XZ plane; orient so normals face up.
  const tris = earcut(flat, holes.length ? holes : null, 2);
  const roofStart = positions.length / 3;
  for (let i = 0; i < flat.length; i += 2) push(flat[i], height, flat[i + 1], [0, 1, 0]);
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]];
    const ax = flat[a * 2], az = flat[a * 2 + 1], bx = flat[b * 2], bz = flat[b * 2 + 1], cx = flat[c * 2], cz = flat[c * 2 + 1];
    // In the x/z plane with y up, counter-clockwise seen from above means (b−a)×(c−a) has negative y in right-handed xz.
    const cross = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (cross < 0) indices.push(roofStart + a, roofStart + b, roofStart + c); else indices.push(roofStart + a, roofStart + c, roofStart + b);
  }
  // Walls.
  rings.forEach(ring => {
    const pts = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const [x1, z1] = pts[i], [x2, z2] = pts[(i + 1) % n];
      const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
      if (len < 1e-6) continue;
      const nrm = [dz / len, 0, -dx / len];
      const s = positions.length / 3;
      push(x1, base, z1, nrm); push(x2, base, z2, nrm); push(x2, height, z2, nrm); push(x1, height, z1, nrm);
      indices.push(s, s + 1, s + 2, s, s + 2, s + 3); // materials are double-sided; the explicit normal drives the shading
    }
  });
  return {positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices)};
}

/**
 * Raycast cycling (pmndrs CycleRaycast semantics): the objects under the
 * cursor are kept in distance order; a repeated click on the same set brings the
 * next one to the front. Pure: returns the new {ids, cycle}.
 */
export function cycleHits(previous, ids) {
  const same = previous.ids.length === ids.length && previous.ids.every((id, i) => id === ids[i]);
  if (!ids.length) return {ids: [], cycle: 0};
  return {ids, cycle: same ? (previous.cycle + 1) % ids.length : 0};
}

/* ---------- display scale (pure) ---------- */

/** Ground metres per CSS pixel at a zoom and latitude (Web Mercator, 512 px tiles). */
export const metresPerPixel = (zoom, latitude = ORIGIN.lat) => (40075016.686 * Math.cos((latitude * Math.PI) / 180)) / (512 * 2 ** zoom);

/** Height in metres of a tall wall at a zoom (a display rule, not a data unit). */
export function wallHeight(zoom, latitude = ORIGIN.lat) {
  const t = Math.max(0, Math.min(1, (zoom - 11) / 5));
  return Math.max(WALL.minM, (WALL.px + (WALL.pxNear - WALL.px) * t) * metresPerPixel(zoom, latitude));
}

/**
 * The curtain of a set of paths in scene XZ coordinates, one unit high: {positions, alphas, indices, top}. Every segment
 * is one quad (foot, foot, top, top); `alphas` carries the fade per vertex; `top` is the top edge as line segments. Pure.
 */
export function wallGeometry(paths, {foot = WALL.foot, top = WALL.top} = {}) {
  let segments = 0;
  for (const p of paths) segments += Math.max(0, p.length - 1);
  const positions = new Float32Array(segments * 12), alphas = new Float32Array(segments * 4), indices = new Uint32Array(segments * 6), edge = new Float32Array(segments * 6);
  let s = 0;
  for (const p of paths) for (let i = 0; i + 1 < p.length; i++, s++) {
    const [x1, z1] = p[i], [x2, z2] = p[i + 1];
    positions.set([x1, 0, z1, x2, 0, z2, x2, 1, z2, x1, 1, z1], s * 12);
    alphas.set([foot, foot, top, top], s * 4);
    const v = s * 4;
    indices.set([v, v + 1, v + 2, v, v + 2, v + 3], s * 6);
    edge.set([x1, 1, z1, x2, 1, z2], s * 6);
  }
  return {positions, alphas, indices, top: edge, segments};
}

/* ---------- the custom layer ---------- */

/**
 * Install the scene on a loaded style.
 *
 *  setWalls([{id, paths: [[lng, lat]…][], color, tall, quiet}])
 *  setContext(GeoJSON features with properties {height, base}) — focus massing, merged, not pickable
 *  setScale({zoom, latitude}) — heights follow the zoom in half-zoom steps (a scale on the mesh, no rebuild)
 *  hitTest([x, y]) → [{id, distance}], nearest first; the page owns the click and the cycling
 */
export function installScene(map, THREE, maplibregl, {beforeId, palette = {}, reducedMotion = () => false} = {}) {
  const colors = {context: '#FFFFFF', lineQuiet: '#B4BDB7', edge: '#182327', hover: '#347DA8', selected: '#176B82', shadowOpacity: 0.2, ...palette};
  const T = sceneTransform(maplibregl);
  const state = {enabled: true, walls: [], context: [], hoverId: '', selectedId: '', failed: false, zoom: 10, latitude: ORIGIN.lat, bucket: -1, meshes: {walls: [], context: []}};
  let renderer = null, scene = null, camera = null, sun = null, ground = null, raycaster = null, shadowCenter = null, disposed = false, frameMatrix = null;
  const geometries = new Set(), materials = new Set();
  const track = g => { geometries.add(g); return g; };
  const keep = m => { materials.add(m); return m; };
  const standard = opts => keep(new THREE.MeshStandardMaterial({roughness: 1, metalness: 0, side: THREE.DoubleSide, ...opts}));
  const pulse = () => !reducedMotion();

  const layer = {
    id: SCENE_LAYER, type: 'custom', renderingMode: '3d',
    onAdd(_map, gl) {
      scene = new THREE.Scene();
      camera = new THREE.Camera();
      raycaster = new THREE.Raycaster();
      scene.add(new THREE.AmbientLight(0xffffff, 0.55 * Math.PI));
      sun = new THREE.DirectionalLight(0xffffff, Math.PI);
      sun.position.set(300, 4000, -600);
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.6;
      const sc = sun.shadow.camera;
      sc.left = -SHADOW_RADIUS_M; sc.right = SHADOW_RADIUS_M; sc.top = SHADOW_RADIUS_M; sc.bottom = -SHADOW_RADIUS_M; sc.near = 10; sc.far = 12000;
      scene.add(sun); scene.add(sun.target);
      const strip = new THREE.DirectionalLight(0xffffff, 2.2 * Math.PI);
      strip.position.set(-2000, -2000, 400);
      scene.add(strip);
      ground = new THREE.Mesh(track(new THREE.PlaneGeometry(120000, 120000)), keep(new THREE.ShadowMaterial({opacity: colors.shadowOpacity, transparent: true, depthWrite: false})));
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = 0.05;
      ground.receiveShadow = true;
      ground.renderOrder = -2;
      scene.add(ground);
      renderer = new THREE.WebGLRenderer({canvas: map.getCanvas(), context: gl, antialias: true});
      renderer.autoClear = false;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;
      rebuildAll();
    },
    onRemove() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      geometries.clear(); materials.clear();
      renderer?.dispose?.();
      scene = null; camera = null; renderer = null;
    },
    render(gl, args) {
      if (!renderer || !state.enabled || state.failed) return;
      try {
        const main = args?.defaultProjectionData?.mainMatrix;
        if (!main) return;
        const rotX = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2);
        const m = new THREE.Matrix4().fromArray(main);
        const l = new THREE.Matrix4().makeTranslation(T.x, T.y, T.z).scale(new THREE.Vector3(T.scale, -T.scale, T.scale)).multiply(rotX);
        camera.projectionMatrix = m.multiply(l);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        frameMatrix = camera.projectionMatrix;
        followShadow();
        animateHover();
        renderer.resetState();
        renderer.clearDepth();
        renderer.render(scene, camera);
        if (state.hoverId && pulse()) map.triggerRepaint();
      } catch (e) {
        state.failed = true;
        console.warn('3D scene disabled after a render error', e);
      }
    },
  };

  /** The shadow volume follows the map centre in steps; the shadow map is re-baked only then or when content changes. */
  function followShadow() {
    const c = map.getCenter();
    const p = toScene(maplibregl, T, c.lng, c.lat, 0);
    if (!shadowCenter || Math.hypot(p[0] - shadowCenter[0], p[2] - shadowCenter[2]) > 600) {
      shadowCenter = p;
      sun.target.position.set(p[0], 0, p[2]);
      sun.position.set(p[0] + 300, 4000, p[2] - 600);
      sun.target.updateMatrixWorld();
      ground.position.set(p[0], 0.05, p[2]);
      renderer.shadowMap.needsUpdate = true;
    }
  }

  let t0 = 0;
  function animateHover() {
    for (const w of state.meshes.walls) {
      const lift = w.userData.id === state.hoverId && pulse() ? 1.06 + Math.sin((performance.now() - (t0 ||= performance.now())) / 160) / 40 : 1;
      const target = heightOf(w.userData) * lift;
      if (Math.abs(w.scale.y - target) > 1e-3) w.scale.y = target;
    }
  }

  const before = beforeId && map.getLayer(beforeId) ? beforeId : undefined;
  map.addLayer(layer, before);

  /* ---------- content ---------- */
  function clear(kind) {
    for (const mesh of state.meshes[kind]) {
      scene?.remove(mesh);
      mesh.traverse?.(o => {
        if (o.geometry) { o.geometry.dispose(); geometries.delete(o.geometry); }
        if (o.material) { o.material.dispose(); materials.delete(o.material); }
      });
    }
    state.meshes[kind] = [];
  }
  const geometryFrom = data => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    g.setIndex(new THREE.BufferAttribute(data.indices, 1));
    g.computeBoundingSphere();
    return track(g);
  };
  const xz = ([lng, lat]) => { const p = toScene(maplibregl, T, lng, lat, 0); return [p[0], p[2]]; };

  /** Display height (m) of one wall at the current zoom step. */
  const heightOf = u => wallHeight(state.zoom, state.latitude) * (u.tall ? 1 : WALL.low);

  function rebuildWalls() {
    if (!scene) return;
    clear('walls');
    // Quiet walls first, so the focused ones are drawn over them.
    for (const w of [...state.walls].sort((a, b) => Number(b.quiet) - Number(a.quiet) || Number(a.tall) - Number(b.tall))) {
      const data = wallGeometry((w.paths || []).map(path => path.map(xz)));
      if (!data.segments) continue;
      const color = new THREE.Color(w.color || colors.lineQuiet);
      const rgba = new Float32Array(data.alphas.length * 4), k = w.quiet ? WALL.quiet : 1;
      for (let i = 0; i < data.alphas.length; i++) rgba.set([1, 1, 1, data.alphas[i] * k], i * 4);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
      g.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
      g.setIndex(new THREE.BufferAttribute(data.indices, 1));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(track(g), keep(new THREE.MeshBasicMaterial({color, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide})));
      mesh.renderOrder = w.quiet ? 0 : w.tall ? 2 : 1;
      mesh.userData = {id: w.id, tall: Boolean(w.tall), quiet: Boolean(w.quiet), color: w.color};
      const eg = new THREE.BufferGeometry();
      eg.setAttribute('position', new THREE.BufferAttribute(data.top, 3));
      const edge = new THREE.LineSegments(track(eg), keep(new THREE.LineBasicMaterial({color, transparent: true, opacity: w.quiet ? 0.25 : 0.85, depthWrite: false})));
      edge.renderOrder = 3;
      edge.raycast = () => {};
      mesh.add(edge);
      mesh.userData.edge = edge;
      mesh.scale.y = heightOf(mesh.userData);
      scene.add(mesh);
      state.meshes.walls.push(mesh);
    }
    applyStates();
    map.triggerRepaint();
  }

  /** Focus massing (context): one merged translucent solid that casts and receives the soft shadow. */
  function rebuildContext() {
    if (!scene) return;
    clear('context');
    const positions = [], normals = [], indices = [];
    for (const f of state.context) {
      const rings = ringsOf(f).map(ring => ring.map(xz));
      if (!rings.length) continue;
      const data = buildExtrusion(rings, {height: Number(f.properties?.height) || 3, base: Number(f.properties?.base) || 0});
      const offset = positions.length / 3;
      for (const v of data.positions) positions.push(v);
      for (const v of data.normals) normals.push(v);
      for (const i of data.indices) indices.push(i + offset);
    }
    if (indices.length) {
      const mesh = new THREE.Mesh(geometryFrom({positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices)}),
        standard({color: colors.context, transparent: true, opacity: 0.38, depthWrite: false}));
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.renderOrder = -1;
      mesh.userData = {kind: 'context'};
      scene.add(mesh);
      state.meshes.context.push(mesh);
    }
    if (renderer) renderer.shadowMap.needsUpdate = true;
    map.triggerRepaint();
  }

  // TEMPORARY: form B, a thin slab of even height
  function ribbon(path, half) {
    const p = path.map(xz), left = [], right = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], n = Math.hypot(dx, dz) || 1;
      left.push([p[i][0] + (dz / n) * half, p[i][1] - (dx / n) * half]); right.push([p[i][0] - (dz / n) * half, p[i][1] + (dx / n) * half]);
    }
    return [[...left, ...right.reverse()]];
  }
  function rebuildSlabs() {
    if (!scene) return;
    state.meshes.slabs ??= [];
    clear('slabs');
    const m = metresPerPixel(state.zoom, state.latitude), height = SLAB.high * m, half = (SLAB.min * m) / 2;
    for (const w of state.slabs || []) {
      const positions = [], normals = [], indices = [], put = rings => {
        const d = buildExtrusion(rings, {height, base: 0}), o = positions.length / 3;
        for (const v of d.positions) positions.push(v); for (const v of d.normals) normals.push(v); for (const i of d.indices) indices.push(i + o);
      };
      w.shape.areas.forEach((rings, i) => { const s = w.shape.strips[i]; if (s && s.width < SLAB.min * m) s.paths.forEach(path => put(ribbon(path, half))); else put(rings.map(r => r.map(xz))); });
      w.shape.lines.forEach(path => put(ribbon(path, half)));
      if (!indices.length) continue;
      const mesh = new THREE.Mesh(geometryFrom({positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices)}),
        standard({color: new THREE.Color(w.color), transparent: true, opacity: w.dashed ? 0.38 : 0.94, depthWrite: true}));
      mesh.userData = {id: w.id}; mesh.renderOrder = 2;
      scene.add(mesh); state.meshes.slabs.push(mesh);
    }
    map.triggerRepaint();
  }

  function rebuildAll() { rebuildContext(); rebuildWalls(); rebuildSlabs(); }

  /** Hover and selection change the top edge only; the curtain keeps the colour of its kind. */
  function applyStates() {
    for (const w of state.meshes.walls) {
      const {edge, id, color, quiet} = w.userData;
      const on = id === state.selectedId || id === state.hoverId;
      edge.material.color.set(id === state.hoverId ? colors.hover : color || colors.lineQuiet);
      edge.material.opacity = on ? 1 : quiet ? 0.25 : 0.85;
    }
    map.triggerRepaint();
  }

  /** The walls under a CSS pixel, nearest first. */
  function hitTest(point) {
    if (!frameMatrix || !raycaster || !state.meshes.walls.length || !state.enabled || state.failed) return [];
    const w = map.getCanvas().clientWidth, h = map.getCanvas().clientHeight;
    const nx = (point[0] / w) * 2 - 1, ny = -((point[1] / h) * 2 - 1);
    const inv = camera.projectionMatrixInverse;
    const near = new THREE.Vector3(nx, ny, -1).applyMatrix4(inv), far = new THREE.Vector3(nx, ny, 1).applyMatrix4(inv);
    raycaster.ray.origin.copy(near);
    raycaster.ray.direction.copy(far.sub(near).normalize());
    const seen = new Set(), out = [];
    for (const hit of raycaster.intersectObjects(state.meshes.walls, false)) {
      const {id} = hit.object.userData;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({id, distance: hit.distance});
    }
    return out;
  }

  return {
    setSlabs(list) { state.slabs = list; rebuildSlabs(); },
    setWalls(walls) { state.walls = Array.isArray(walls) ? walls : []; rebuildWalls(); },
    setContext(features) { state.context = Array.isArray(features) ? features : []; rebuildContext(); },
    setScale({zoom = state.zoom, latitude = state.latitude} = {}) {
      const bucket = Math.round(zoom * 2) / 2;
      state.latitude = latitude;
      if (bucket === state.bucket) return false;
      state.bucket = bucket; state.zoom = bucket;
      for (const w of state.meshes.walls) w.scale.y = heightOf(w.userData);
      rebuildSlabs();
      map.triggerRepaint();
      return true;
    },
    setSelected(id) { state.selectedId = id || ''; applyStates(); },
    setHover(id) { if (state.hoverId === (id || '')) return; state.hoverId = id || ''; t0 = 0; applyStates(); },
    setEnabled(on) { state.enabled = Boolean(on); if (scene) scene.visible = state.enabled; map.triggerRepaint(); },
    /** Display height (m) of a tall or a low wall at the current zoom step — where a pin sits. */
    heightOf: tall => heightOf({tall}),
    hitTest,
    get failed() { return state.failed; },
    get counts() { return {walls: state.meshes.walls.length, context: state.context.length, zoomBucket: state.bucket}; },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (map.getLayer(SCENE_LAYER)) map.removeLayer(SCENE_LAYER);
    },
  };
}

function ringsOf(feature) {
  const g = feature?.geometry;
  if (!g) return [];
  if (g.type === 'Polygon') return g.coordinates;
  if (g.type === 'MultiPolygon') return g.coordinates[0] || [];
  return [];
}
