// The page and its modules agree: import map, one cache tag, every id the code asks for, English for every fixed word.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import WORDS from '../js/lang-en.js';
import {SHELL_EN} from '../js/shell/i18n.js';

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const html = read('index.html');
const modules = readdirSync(new URL('../js', import.meta.url)).filter(f => f.endsWith('.js')).sort();

test('every module of js/ is in the import map with the page’s one cache tag', () => {
  const map = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(html)[1]).imports;
  assert.deepEqual(Object.keys(map).sort(), modules.map(f => `./js/${f}`));
  const tags = new Set([...html.matchAll(/\?v=(\d{8}-r\d+)/g)].map(m => m[1]));
  assert.equal(tags.size, 1);
  assert.ok(Object.values(map).every(v => v.endsWith(`?v=${[...tags][0]}`)));
  assert.equal(JSON.parse(read('handoff/product-brief.json')).releaseTag, [...tags][0]);
});

test('one version everywhere', () => {
  const v = JSON.parse(read('package.json')).version;
  assert.equal(JSON.parse(read('design-intent.json')).productVersion, v);
  assert.equal(JSON.parse(read('handoff/product-brief.json')).productVersion, v);
});

test('every element the code asks for is on the page', () => {
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1])), made = new Set(['map-opacity']);
  for (const f of ['js/app.js', 'js/navigation.js']) for (const [, id] of read(f).matchAll(/\$\('([a-z0-9-]+)'\)/g)) assert.ok(ids.has(id) || made.has(id), `${f} asks for #${id}`);
});

test('every fixed Thai word of the page has English', () => {
  const words = new Map([...Object.entries(SHELL_EN.exact || {}), ...Object.entries(WORDS.exact)].map(([k, v]) => [k.replace(/\s+/g, ' ').trim(), v]));
  const body = html.slice(html.indexOf('<body>')).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, '');
  const texts = [...body.matchAll(/>([^<]*[ก-๙][^<]*)</g)].map(m => m[1]), attrs = [...body.matchAll(/(?:aria-label|title|placeholder|alt)="([^"]*[ก-๙][^"]*)"/g)].map(m => m[1]);
  const titles = [...read('js/navigation.js').matchAll(/: '([^']*[ก-๙][^']*)'/g)].map(m => m[1]);
  for (const t of [...texts, ...attrs, ...titles].map(s => s.replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim())) {
    const ok = words.has(t) || t.split(' · ').every(p => words.has(p) || !/[ก-๙]/.test(p));
    assert.ok(ok, `no English for “${t}”`);
  }
});

test('a zone lies flat on the ground: buildings see-through under its lines, nothing of it standing up, seen from above until something is open', async () => {
  const app = read('js/app.js'), {LOOK} = await import('../js/look.js'), order = ['state.linesLayer = installLines(', 'state.massing = installMassing(', 'state.checkPoints = installCheckPoints('].map(x => app.indexOf(x));
  assert.equal(LOOK.family, 'line');
  for (const state of ['rest', 'open']) assert.ok(LOOK.grey(state).focus < 0.5 && LOOK.grey(state).city < LOOK.grey(state).focus, state);
  assert.ok(order.every((x, i) => x > 0 && (!i || x > order[i - 1])));
  assert.match(app.slice(order[1], order[2]), /beforeId: LINE_LAYERS\.other/, 'the buildings go between a zone’s colour and its lines');
  assert.match(app, /const tilted = \(\) => state\.view3d \?\? \(state\.panel\.mode !== 'overview' && !checking\(\)\);/);
  assert.doesNotMatch(read('js/map-layers.js'), /fill-extrusion/);
  assert.ok(!existsSync(new URL('../js/scene.js', import.meta.url)));
});

test('the page keeps the limits of its data in view', () => {
  const panel = read('js/panel.js');
  assert.match(panel, /ไม่ใช่แนวเขตตามกฎหมาย และเขตสำรวจไม่ใช่ที่ดินที่ถูกเวนคืนจริง/);
  assert.equal([...panel.matchAll(/limitsHtml\(\)/g)].length, 2, 'shown on the overview and on every decree');
});
