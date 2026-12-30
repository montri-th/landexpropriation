import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {termOf, todayInBangkok, daysBetween, filterDecrees, searchText, sortDecrees, farthest, heading, metres, versionOf, pointOf, reachOf, fallsShort, partsOf, openZoom, decodeShape, STRIP_PX} from '../js/model.js';
import {readColor, readPosition, FAMILIES} from '../js/scales.js';
import {lanes} from '../js/charts.js';
import {zoneSentence} from '../js/panel.js';
import {sheetsInView, cornersFor, sheetAddress, sheetBytes} from '../js/gazette-overlay.js';
import {cycleHits} from '../js/map-layers.js';
import {termSentence, dateText} from '../js/words.js';

test('a term runs until the day before its anniversary, on Thailand’s calendar', () => {
  assert.equal(termOf('2026-12-24', '2026-12-23'), 'within');
  assert.equal(termOf('2026-12-24', '2026-12-24'), 'past');
  assert.equal(termOf(null, '2026-12-24'), 'unknown');
  assert.equal(todayInBangkok(new Date('2026-12-23T17:30:00Z')), '2026-12-24');
  assert.equal(daysBetween('2026-12-23', '2027-05-08'), 136);
  assert.equal(termSentence({term: 'within', years: 4, end: '2026-12-24'}, '2026-12-23', daysBetween), 'ครบ 4 ปี 24 ธ.ค. 2569 · อีก 1 วัน');
  assert.equal(termSentence({term: 'past', years: 4, end: '2026-12-24'}, '2026-12-24', daysBetween), 'ครบ 4 ปีวันนี้ 24 ธ.ค. 2569');
  assert.equal(dateText('2026-12', true), 'Dec 2026');
});

const D = [
  {id: 'a', name: 'ขยายคลองราชมนตรี', kind: 'water', agency: 'bma', provinces: ['BKK'], places: {BKK: [['บางแค', ['บางแค']]]}, term: 'within', end: '2026-12-24', date: '2022-12-23', index: 0},
  {id: 'b', name: 'ทางหลวง ๓๒๑๔', kind: 'road', agency: 'doh', provinces: ['PTE'], places: {}, term: 'past', end: '2020-01-01', date: '2015-12-31', index: 1},
  {id: 'c', name: 'ท้องที่อำเภอหัวหิน', kind: 'other', agency: null, provinces: [], places: {}, term: 'unknown', end: null, date: '1967-10-24', index: 2},
];
const agencies = new Map([['bma', {th: 'กรุงเทพมหานคร', en: 'BMA'}], ['doh', {th: 'กรมทางหลวง', en: 'DOH'}]]);
const L = {a: {method: 'grid', off: 1775}, b: {method: 'roads', off: null}};
const tools = {lineOf: d => L[d.id] || null, textOf: d => searchText(d, agencies)};
const ids = f => filterDecrees(D, f, tools).map(d => d.id).join('');

test('filters: words, places, Thai numerals, line and method', () => {
  assert.equal(ids({}), 'abc');
  assert.equal(ids({search: 'บางแค คลอง'}), 'a');
  assert.equal(ids({search: '3214'}), 'b');
  assert.equal(ids({province: 'BKK'}), 'a');
  assert.equal(ids({term: 'unknown'}), 'c');
  assert.equal(ids({method: 'any'}), 'ab');
  assert.equal(ids({method: 'none'}), 'c');
  assert.equal(ids({method: 'roads'}), 'b');
});

test('orders: farthest first with unread lines after them, next to end first', () => {
  assert.equal(sortDecrees([D[2], D[1], D[0]], 'far', tools.lineOf).map(d => d.id).join(''), 'abc');
  assert.equal(sortDecrees([D[2], D[1], D[0]], 'due', tools.lineOf)[0].id, 'a');
  assert.deepEqual(farthest(D, tools.lineOf).map(x => x.d.id), ['a'], 'an unread line is left out, never read as 0');
});

test('the colour of a reading: near the roads is the dark end, unread has none', () => {
  assert.equal(FAMILIES.confidence.lut.length, 41);
  assert.equal(readColor(4).fill, '#236A5E');
  assert.equal(readColor(100).index, 20);
  assert.equal(readColor(2119).fill, '#EEF4EB');
  assert.equal(readColor(null), null);
  assert.equal(readPosition(undefined), null);
});

test('dots on one line do not sit on each other', () => {
  assert.deepEqual(lanes([0, 0, 0, 5]), [0, -1, 1, 0]);
});

test('offsets in words and metres', () => {
  assert.equal(heading(350, 1740).th, 'เหนือ');
  assert.equal(heading(-2006, -682).en, 'west');
  assert.ok(Math.abs(metres([100, 13], [100, 13.01]) - 1105.7) < 1);
});

test('one version when a line has one; the draft’s corners when a sheet was not moved', () => {
  const one = {draft: {}, aligned: null, at: [1, 1], at2: null}, two = {draft: {}, aligned: {}, at: [1, 1], at2: [2, 2]};
  assert.equal(versionOf(one, 'aligned'), 'draft');
  assert.deepEqual(pointOf(two, 'aligned'), [2, 2]);
  assert.deepEqual(pointOf(two, 'draft'), [1, 1]);
  assert.equal(cornersFor({corners: 'd', alignedCorners: null}, 'aligned'), 'd');
});

test('only the sheets in view, nearest first, never more than the limit', () => {
  const sheet = (index, x) => ({index, corners: [[x, 1], [x + 1, 1], [x + 1, 0], [x, 0]], alignedCorners: null});
  const all = [sheet(0, 0), sheet(1, 1), sheet(2, 2), sheet(3, 9)];
  assert.deepEqual(sheetsInView(all, 'draft', [0, 0, 3, 1], 2).map(s => s.index), [1, 0]);
  assert.deepEqual(sheetsInView(all, 'draft', [8, 0, 11, 1], 5).map(s => s.index), [3]);
});

test('a strip is the line along its middle until it is wide enough on the screen to be read as an area', () => {
  const z = openZoom(194, 13.75), metresPerPixel = (40075016.686 * Math.cos((13.75 * Math.PI) / 180)) / (512 * 2 ** z);
  assert.ok(Math.abs(194 / metresPerPixel - STRIP_PX) < 1e-6 && z > 11 && z < 13, `a usual road zone opens at zoom ${z.toFixed(1)}`);
  assert.ok(openZoom(388, 13.75) === z - 1 || Math.abs(openZoom(388, 13.75) - z + 1) < 1e-9, 'twice as wide, one zoom earlier');
  const ring = [[100, 14], [100.02, 14], [100.02, 14.001], [100, 14]], shape = {areas: [[ring], [ring]], lines: [[[100, 14], [100.1, 14]]], strips: [{width: 110, paths: [[[100, 14.0005], [100.02, 14.0005]]]}, null]};
  assert.deepEqual(partsOf(shape).map(p => [p.part, p.geometry.type, p.z > 0]), [['area', 'Polygon', true], ['middle', 'MultiLineString', true], ['area', 'Polygon', false], ['edge', 'MultiLineString', false]]);
  assert.deepEqual(decodeShape({a: [['_p~iF~ps|U_ulLnnqC_mqNvxq`@']], l: []}).strips, [null], 'an outline without a middle line is an area');
  assert.equal(decodeShape(null), null);
});

test('pressing the same place again brings the next zone', () => {
  let c = cycleHits({ids: [], cycle: 0}, ['a', 'b']);
  assert.equal(c.cycle, 0);
  c = cycleHits(c, ['a', 'b']);
  assert.equal(c.cycle, 1);
  assert.equal(cycleHits(c, ['b']).cycle, 0);
});

test('a printed map reaches the map library from memory, by its own address, never a blob: or data: one', async () => {
  const pack = Uint8Array.from({length: 40}, (_, i) => i).buffer, asked = [];
  const fake = async path => { asked.push(path); return {ok: true, arrayBuffer: async () => pack}; };
  const sheet = {pack: 97, offset: 10, length: 5};
  assert.equal(sheetAddress(sheet), 'gazette://97/10/5');
  assert.deepEqual([...new Uint8Array(await sheetBytes(sheetAddress(sheet), fake))], [10, 11, 12, 13, 14]);
  await sheetBytes('gazette://97/0/1', fake);
  assert.deepEqual(asked, ['data/maps/97.bin'], 'a pack is fetched once');
  await assert.rejects(sheetBytes('gazette://97/38/5', fake), /outside its pack/);
  await assert.rejects(sheetBytes('blob:https://example.org/1', fake), /not a sheet address/);
  const code = readFileSync(new URL('../js/gazette-overlay.js', import.meta.url), 'utf8');
  assert.doesNotMatch(code, /createObjectURL/);
});

test('a line placed by road directions: before and after when the road helped, once when it did not, words when there is no road', () => {
  assert.equal(zoneSentence({read: 66, zone: {used: 1, after: 3}}), 'ถนนปัจจุบันวิ่งไปตามเขต ห่างกึ่งกลางเขต 3\u00a0ม. (ห่าง 66\u00a0ม. ก่อนใช้ถนนนี้ช่วยจัด)');
  assert.equal(zoneSentence({read: 20, zone: {used: 0, after: null}}), 'ถนนปัจจุบันวิ่งไปตามเขต ห่างกึ่งกลางเขต 20\u00a0ม. โดยไม่ได้ใช้ถนนนี้ตอนวาง');
  assert.match(zoneSentence({read: null, zone: {used: 0, after: null}}), /ยังวัดระยะห่างไม่ได้/);
});

test('reach: counted for the version on view; no list is no answer, never a miss', () => {
  const both = {named: [4, 2, 4], aligned: {}}, one = {named: [3, 1, null], aligned: null}, none = {named: null, aligned: null};
  assert.deepEqual(reachOf(both, 'draft'), {named: 4, reached: 2});
  assert.deepEqual(reachOf(both, 'aligned'), {named: 4, reached: 4});
  assert.deepEqual(reachOf(one, 'aligned'), {named: 3, reached: 1}, 'a line with one version keeps its own count');
  assert.equal(reachOf(none), null);
  assert.deepEqual([both, one, none, null].map(l => fallsShort(l)), [false, true, false, false]);
  const rows = [both, one, none, null].map((line, i) => ({id: String(i), provinces: [], line}));
  const kept = filterDecrees(rows, {search: '', method: 'short'}, {lineOf: d => d.line, textOf: () => ''});
  assert.deepEqual(kept.map(d => d.id), ['1']);
});
