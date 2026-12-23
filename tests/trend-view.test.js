import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validTrend, trendBlockHtml, chipFor} from '../js/trend-view.js';
import {yearHtml} from '../js/charts.js';

const json = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const doc = json('data/trend/expropriation-decrees.json'), data = json('data/landexpropriation.json');

test('decrees a year add up to the list, for the country and a province', () => {
  assert.ok(validTrend(doc));
  const iDate = data.cols.indexOf('date'), iProv = data.cols.indexOf('provinces');
  assert.equal(doc.areas.TH.reduce((n, p) => n + p[1], 0), data.rows.length);
  for (const at of ['BKK', 'CBI']) assert.equal(doc.areas[at].reduce((n, p) => n + p[1], 0), data.rows.filter(r => r[iProv].includes(at)).length, at);
  assert.equal(doc.areas.TH.find(p => p[0] === '1994')[1], data.rows.filter(r => r[iDate].startsWith('1994')).length);
});

test('no direction is claimed, and the highest year opens the reading', () => {
  assert.equal(doc.direction.rule, 'none');
  const html = yearHtml(doc);
  assert.match(html, /ประกาศมากที่สุดในปี 2537 117 ฉบับ จากทั้งหมด 1,817 ฉบับที่พบ/);
  assert.match(trendBlockHtml(doc, 'TH', {chip: chipFor(doc, 'TH', 'all')}), /trend-table-fold/);
});
