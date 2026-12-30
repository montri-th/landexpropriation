// The look ahead: what counts as a road on its way, what a checked point is told, and that every share keeps its total.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {decodeDecrees, decodeLines, pointOf, metres} from '../js/model.js';
import {BAR, OLD_YEARS, NEAR_M, COMING_M, ROLES, FAR_YEARS, roadState, roadsNotThere, roadsAhead, allowance, lastDay, chanceOf, quietChance, decodeHighways, zoneHighways, linesOf, countAhead, changeSince, nearestOnPath, insideArea, placeInShape, lineMargin, parsePoint, pointText, decodeDistricts, districtAt, checkPoint, peopleOf} from '../js/ahead.js';
import {leadHtml, comingSection, workSection, outlookHtml, renderPoint, checklist, decreeSummary, pointSummary, dueText, STATE_TEXT} from '../js/ahead-panel.js';
import {aheadHtml, comingHtml, trafficHtml} from '../js/ahead-charts.js';

const json = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const TODAY = '2026-12-24', data = json('data/landexpropriation.json'), ahead = json('data/ahead.json'), rawHighways = json('data/highways.json'), rawDistricts = json('data/districts.json');
const decrees = decodeDecrees(data, TODAY), lines = decodeLines(json('data/boundaries.json')), byId = new Map(decrees.map(d => [d.id, d]));
const links = new Map(ahead.links.map(([i, , next]) => [decrees[i].id, decrees[next] || null]));
const newer = d => { let found = null; for (let n = links.get(d.id), hops = 0; n && hops < 9; n = links.get(n.id), hops++) if (ahead.rows[n.id]) found = n; return found; };
const lineOf = d => (d?.line != null ? lines[d.line] : null), rowOf = d => ahead.rows[d.id] || null, highways = decodeHighways(rawHighways), ways = zoneHighways(ahead);

test('the agency’s word stands before the map’s, and a line that cannot be read says so', () => {
  assert.equal(roadState(null), null);
  assert.equal(roadState({roads: []}), null, 'a decree that is not for a road has no road state');
  assert.equal(roadState({work: 'new', today: 0.1, project: {stage: 'build'}}), 'building');
  assert.equal(roadState({work: 'new', today: 0.1, build: 0.8}), 'building', 'begun on the map, nothing heard from the agency');
  assert.equal(roadState({work: 'new', today: 0.1, build: 0.8, project: {stage: 'land'}}), 'notyet', 'the agency is still buying land');
  assert.equal(roadState({work: 'new', today: 0.65, project: {stage: 'land'}}), 'partly', 'older streets along the zone are not the new road');
  assert.equal(roadState({work: 'new', today: 0.1, project: {stage: 'opened'}}), 'open');
  assert.equal(roadState({work: 'new'}), 'unread');
  assert.equal(roadState({work: 'widen', today: 0.2}), 'widen');
  assert.deepEqual([0.1, 0.3, BAR].map(today => roadState({work: 'new', today})), ['notyet', 'partly', 'open']);
});

test('a road over fifteen years late is not called on its way, unless its agency reports work', () => {
  const D = [['a', '2011-12-25'], ['b', '2011-12-24'], ['c', '1998-01-01'], ['d', '2021-01-01'], ['e', '2020-01-01'], ['f', '2024-01-01']].map(([id, date], index) => ({id, date, index, provinces: []}));
  const R = {a: {work: 'new', today: 0}, b: {work: 'new', today: 0}, c: {work: 'new', today: 0, project: {stage: 'build', due: ['2028', 'finish']}}, d: {work: 'new', today: 0, project: {stage: 'stopped'}}, e: {work: 'new', today: 0, project: {stage: 'land'}}, f: {work: 'new', today: 0.9}};
  assert.equal(OLD_YEARS, 15);
  assert.deepEqual(roadsNotThere(D, d => R[d.id], TODAY).map(x => x.d.id + ':' + x.group), ['c:building', 'e:waiting', 'a:waiting', 'd:stopped', 'b:old']);
  assert.deepEqual(roadsAhead(D, d => R[d.id], TODAY).map(x => x.d.id), ['c', 'e', 'a']);
  assert.deepEqual(roadsAhead(D, d => R[d.id], TODAY, d => (d.id === 'a' ? D[4] : null)).map(x => x.d.id), ['c', 'e'], 'a project decreed again is one road');
});

test('time to allow: the slowest section, contracts this far along, only where the reports were followed', () => {
  const c = ahead.contracts, p = {stage: 'build', doh: 1, asOf: '2026-11', done: [54.43, 71.37], due: ['2027-09-15', 'contract']};
  assert.deepEqual(allowance(p, c), {until: '2028-11', years: 2, done: 54.43, band: [50, 75], all: {hit: 157, of: 182}, fresh: {hit: 26, of: 31}});
  assert.deepEqual([0, 24.99, 25, 50, 75, 100].map(done => allowance({...p, done: [done, done]}, c).years), [4, 4, 3, 2, 1, 1]);
  assert.equal(allowance({...p, doh: undefined}, c), null, 'another agency has no run of reports to measure');
  assert.equal(allowance({...p, stage: 'land'}, c), null);
  assert.equal(allowance({...p, done: null}, c), null);
  assert.equal(allowance(p, null), null);
  assert.deepEqual(['2028', '2028-11', '2028-02', '2028-02-03', '', undefined].map(lastDay), ['2028-12-31', '2028-11-30', '2028-02-29', '2028-02-03', '', '']);
  // The years come from the counts: the first by which eight in ten were finished, and more were finished each year after.
  for (const [lo, , years, shares] of c.bands) {
    const share = ([hit, of]) => hit / of;
    assert.equal(shares.findIndex(s => share(s) >= 0.8) + 1, years, `${lo}%`);
    assert.ok(shares.every((s, i) => s[0] <= s[1] && (!i || share(s) > share(shares[i - 1]))), `${lo}%`);
  }
  assert.deepEqual(c.newRoads.bands.map((b, i) => b[c.bands[i][2] - 1]), [[27, 39], [20, 27], [26, 31], [33, 42]]);
  assert.deepEqual([c.contracts, c.test.held, c.test.of, c.overdue.next, c.overdue.yearOn, c.gone], [567, 205, 233, [167, 329], [62, 292], [35, 60]]);
  assert.equal(Object.values(c.overdue.pace).reduce((n, x) => n + x[1], 0), c.overdue.next[1]);
});

test('roads in the order to count on them: a day gone by does not lead, a far budget goes last', () => {
  const D = ['late', 'soon', 'slow', 'none', 'far', 'near'].map((id, index) => ({id, date: '2024-01-01', index, provinces: []})), build = {stage: 'build', asOf: '2026-11'};
  const R = {late: {work: 'new', today: 0, project: {...build, due: ['2026-01-20', 'contract']}}, soon: {work: 'new', today: 0, project: {...build, due: ['2027', 'finish']}}, slow: {work: 'new', today: 0, project: {...build, doh: 1, done: [18, 54], due: ['2027-09-20', 'contract']}},
    none: {work: 'new', today: 0, project: {...build, done: [70, 70]}}, far: {work: 'new', today: 0, project: {stage: 'land', plan: [2031, 2032]}}, near: {work: 'new', today: 0, project: {stage: 'unknown', plan: [2025, 2030]}}};
  const list = roadsNotThere(D, d => R[d.id], TODAY, () => null, ahead.contracts);
  assert.deepEqual(list.map(x => x.d.id), ['soon', 'slow', 'none', 'late', 'near', 'far']);
  assert.deepEqual(list.map(x => x.count), ['2027-12-31', '2030-11-30', '', '', '', '']);
  assert.ok(FAR_YEARS === 4 && list.filter(x => x.far).map(x => x.d.id).join() === 'far');
  assert.deepEqual(dueText(R.late.project, TODAY), {when: '20 ม.ค. 2569', note: 'เลยวันสิ้นสุดสัญญา', text: 'เลยวันสิ้นสุดสัญญา 20 ม.ค. 2569', past: true});
  assert.equal(dueText(R.soon.project, TODAY).text, 'เป้าสร้างเสร็จ 2570');
  assert.equal(dueText(R.far.project, TODAY).text, 'ปีงบในแผน 2574–2575');
  assert.equal(dueText({stage: 'land'}, TODAY), null);
  assert.match(checklist('branch', {state: 'notyet', plan: [2031, 2032]})[0].join(' '), /ยังไม่ต้องจองที่ดิน.+2574–2575/);
  assert.match(checklist('branch', {state: 'building', allow: {until: '2028-11'}})[0].join(' '), /ไม่เปิดภายใน พ\.ย\. 2571/);
});

test('coordinates as people paste them; nothing outside Thailand', () => {
  const at = [100.5018, 13.7563];
  for (const s of ['13.7563, 100.5018', '13.7563 100.5018', '100.5018,13.7563', '๑๓.๗๕๖๓, ๑๐๐.๕๐๑๘', 'https://www.google.com/maps/@13.7563,100.5018,17z', 'https://www.google.com/maps/place/x/@13.1,100.1,17z/data=!3m1!4b1!4m6!3d13.7563!4d100.5018', 'https://maps.google.com/?q=13.7563%2C100.5018']) assert.deepEqual(parsePoint(s), at, s);
  const dms = parsePoint(`13°45'22.7"N 100°30'06.5"E`);
  assert.ok(Math.abs(dms[0] - at[0]) < 1e-3 && Math.abs(dms[1] - at[1]) < 1e-3);
  for (const s of ['', 'สยาม', '13.75', '51.5, -0.12', '0,0']) assert.equal(parsePoint(s), null, s);
  assert.equal(pointText(at), '13.75630, 100.50180');
});

test('distances and insides on known shapes', () => {
  const square = [[100, 14], [100.01, 14], [100.01, 14.01], [100, 14.01], [100, 14]];
  assert.ok(insideArea([100.005, 14.005], [square]));
  assert.ok(!insideArea([100.005, 14.005], [square, square.map(([x, y]) => [100.005 + (x - 100.005) / 2, 14.005 + (y - 14.005) / 2])]), 'a hole is outside');
  const n = nearestOnPath([100.005, 13.99], square);
  assert.ok(Math.abs(n.edge - 1105.7) < 2 && Math.abs(n.at[1] - 14) < 1e-9 && Math.abs(n.at[0] - 100.005) < 1e-6);
  assert.deepEqual(placeInShape([100.005, 14.005], {areas: [[square]], lines: []}).inside, true);
});

test('the file covers every drawn decree and points at real highways', () => {
  assert.deepEqual(Object.keys(ahead.rows).sort(), lines.map(l => l.id).sort());
  assert.equal(highways.length, rawHighways.rows.length);
  for (const h of ways) { const full = highways[h.index]; assert.deepEqual([h.route, h.section, h.counts], [full.route, full.section, full.counts], h.name); }
  for (const [id, r] of Object.entries(ahead.rows)) {
    assert.ok(r.roads.every(([i, m, x, y]) => ways[i] && m >= 0 && m <= 5000 && x > 97 && x < 106 && y > 5 && y < 21), id);
    if (r.seen) assert.ok(r.seen.length === 13 && r.seen.every(v => Number.isInteger(v) && v >= 0 && v <= 100), id);
    if (r.today !== undefined) assert.ok(r.today >= 0 && r.today <= 1 && r.today * 100 >= r.seen[12] - 1, `${id}: today never shows less road than the map of January did`);
    if (r.project) {
      assert.ok(['build', 'land', 'budget', 'approve', 'opened', 'stopped', 'unknown'].includes(r.project.stage), id);
      assert.ok(r.project.th && r.project.en && r.project.asOf && r.project.asOf <= TODAY && r.project.sources.length && r.project.sources.every(s => /^https:\/\//.test(s[2])), id);
      const {due, plan, done, behind, progress, doh, stage} = r.project;
      if (due) assert.ok(/^\d{4}(-\d{2}){0,2}$/.test(due[0]) && ['open', 'finish', 'contract'].includes(due[1]) && dueText(r.project).note, id);
      if (plan) assert.ok(stage !== 'build' && plan.length === 2 && plan[0] >= 2020 && plan[0] <= plan[1] && plan[1] <= 2037 && r.project.sources.some(s => s[2].includes('otp.go.th')), id);
      if (behind) assert.ok(doh && behind[0] <= behind[1] && behind[0] >= -100, id);
      if (progress) {
        const last = progress.map(l => l[l.length - 1]);
        assert.ok(progress.every(([from, ...v]) => from >= 2020 && from + v.length - 1 === 2026 && v.every((x, i) => x >= 0 && x <= 100 && (!i || x >= v[i - 1]))), `${id}: a contract every November to the last report, never less done than the year before`);
        assert.ok(Math.abs(Math.min(...last) - done[0]) < 0.06 && Math.abs(Math.max(...last) - done[1]) < 0.06, id);
      }
    }
  }
});

test('the shares behind the first finding, and the test on the round after them', () => {
  const o = ahead.open, q = quietChance(o);
  assert.deepEqual(o.buildFirst, [17, 18]);
  assert.deepEqual([q.last, q.before, q.from, q.to], [{hit: 8, of: 88}, {hit: 36, of: 152}, 2022, 2026]);
  assert.deepEqual([o.buildToRoad.median, o.buildToRoad.max], [2, 4]);
  const seen = Object.values(o.rounds[2][2]).reduce((s, x) => s + x[0], 0), expected = Object.values(o.expected).reduce((s, x) => s + x, 0);
  assert.ok(seen === 10 && Math.abs(expected - 22.2) < 0.05, 'the earlier rounds promised twice what came true, so the last round leads');
  for (const rows of Object.values(o.byAge)) for (const [, , of, hit] of rows) assert.ok(hit >= 0 && hit <= of);
  assert.equal(o.byAge.highway.reduce((n, r) => n + r[2], 0), 122);
  assert.equal(chanceOf('open', o), null);
  assert.deepEqual([chanceOf('notyet', o, 4).of, chanceOf('notyet', o, 12).of], [45, 43]);
});

test('highway counts: a year without a count is empty, never zero; the range ahead was tested', () => {
  assert.equal(highways.length, 2132);
  for (const h of highways) {
    assert.ok(h.counts.length === 9 && h.counts.every(v => v === null || v > 0) && h.last > 0, h.name);
    assert.ok(linesOf(h).flat().every(([x, y]) => x > 97 && x < 106 && y > 5 && y < 21), h.name);
  }
  const {change, test: t, complete} = rawHighways.meta;
  assert.equal(highways.filter(h => h.counts.every(Boolean)).length, complete);
  assert.deepEqual(change[3].slice(0, 3), [0.72, 1.05, 1.5]);
  assert.ok(t.heldShare >= 0.78 && t.lineMedianError > t.holdLastMedianError, 'a trend line is only left out because it did worse');
  const r = countAhead(highways[0], change, 3);
  assert.ok(r.low < r.mid && r.mid < r.high && r.low < highways[0].last);
  assert.equal(changeSince({counts: [null, 1, 2], last: 2}, [2017, 2018, 2019], 2017), null);
});

test('districts: all 928, and their decrees exist', () => {
  const districts = decodeDistricts(rawDistricts);
  assert.equal(districts.length, 928);
  assert.ok(districts.every(d => d.decrees.every(i => decrees[i]) && d.province && d.name && d.nameEn));
  assert.equal(new Set(districts.flatMap(d => d.decrees)).size, rawDistricts.meta.decreesWithDistrict);
  assert.equal(districtAt([100.5347, 13.7463], districts).code, '1007', 'Siam is in Pathum Wan');
  assert.equal(districtAt([98.0, 7.0], districts), null, 'the sea is in no district');
});

test('a checked point: in, at the edge, outside, and never “clear”', () => {
  const districts = decodeDistricts(rawDistricts), coming = roadsAhead(decrees, rowOf, TODAY, newer), tools = {decrees, lineOf, districts, highways, coming};
  const d = byId.get('EXD-TH-0037'), line = lineOf(d), shape = line.aligned || line.draft;
  const out = checkPoint([100.6905, 13.9025], tools);
  assert.deepEqual([out.verdict, out.zones.slice(0, 2).map(z => z.d.id), out.district.nameEn], ['near', ['EXD-TH-HA8D350A72B66A8', 'EXD-TH-0037'], 'Khlong Sam Wa'], 'the nearest zone first, whatever its age');
  for (const z of out.zones.slice(0, 2)) assert.ok(z.edge > z.margin && Math.abs(metres(out.point, z.at) - z.edge) < 3);
  assert.ok(out.undrawn.length && out.undrawn.every(x => !lineOf(x)), 'decrees of the district without a line are always told');
  assert.ok(out.coming.every(x => x.distance > 0 && x.distance <= COMING_M && !out.zones.some(z => z.d.id === x.d.id)));
  const edge = checkPoint(shape.areas[0][0][0], tools);
  assert.ok(edge.zones.find(z => z.d.id === d.id).verdict === 'edge' && edge.zones.every(z => z.verdict !== 'near' || z.edge <= NEAR_M));
  const far = checkPoint([99.3, 15.9], tools);
  assert.equal(far.verdict, 'none');
  assert.match(renderPoint({result: far, rowOf, ahead, highways, highwayMeta: ahead.traffic, districtMeta: rawDistricts.meta, people: null, role: 'branch', today: TODAY}), /ยังไม่ได้แปลว่าไม่มีเขต/);
  assert.ok(lines.every(l => lineMargin(l) >= 50 && lineMargin(l) <= (l.method === 'match' ? 700 : 500)));
  assert.ok(lines.filter(l => l.zone?.margin).every(l => l.read === null && lineMargin(l) >= 100), 'a wide zone says how far off it may be, never that it was measured on a road');
});

test('people: the last count and the projection with its range, for the district asked', () => {
  const doc = {time: {history: ['2024-12', '2025-12'], projection: ['2026-12', '2030-12']}, areas: {'BKK/D/1046': {tot: {history: [10, 20], projection: [[21, 20, 22], [25, 23, 27]]}}}};
  assert.deepEqual(peopleOf(doc, '1046'), {from: '2025-12', now: 20, to: '2030-12', mid: 25, low: 23, high: 27, first: '2024-12', past: [10, 20], next: [21, 25]});
  assert.equal(peopleOf(doc, '9999'), null);
});

test('what the reader sees: totals with every share, suggestions for every role, dates called the agency’s', () => {
  const coming = roadsAhead(decrees, rowOf, TODAY, newer, ahead.contracts), building = coming.filter(x => x.state === 'building');
  assert.ok(building.length >= 20 && coming.length > building.length);
  assert.match(leadHtml({ahead, list: coming, place: ''}), /17 จาก 18/);
  assert.match(comingSection({list: coming, highways: ways, today: TODAY}), new RegExp(`กำลังสร้าง ${building.length} จาก ${coming.length}`));
  assert.match(workSection(ahead.contracts), /เผื่อ 4 ปี[\s\S]+228 จาก 266[\s\S]+167 จาก 329/);
  assert.equal(workSection(undefined), '');
  for (const role of ROLES) for (const state of [...Object.keys(STATE_TEXT), null]) { const items = checklist(role, {state, end: '2027-07-19', term: 'within'}); assert.ok(items.length && items.every(([a, b]) => a && b), `${role} ${state}`); }
  const d = byId.get('EXD-TH-0058'), model = {row: rowOf(d), ahead, today: TODAY, highways: ways, highwayMeta: ahead.traffic, role: 'branch', people: []}, html = outlookHtml(d, model);
  assert.match(html, /สิ้นสุดสัญญา <strong>27 ส\.ค\. 2571<\/strong>/);
  assert.doesNotMatch(html, /เผื่อถึง/, 'Bangkok’s own road carries no reckoning from another agency’s contracts');
  const ang = byId.get('EXD-TH-0021'), m21 = {...model, row: rowOf(ang)}, h21 = outlookHtml(ang, m21);
  assert.match(h21, /สิ้นสุดสัญญา <strong>15 ก\.ย\. 2570<\/strong>[\s\S]+เผื่อถึง <strong>พ\.ย\. 2571<\/strong>[\s\S]+157 จาก 182 สัญญา เฉพาะทางแนวใหม่ 26 จาก 31/);
  assert.equal((h21.match(/class="progress-line"/g) || []).length, 5, 'a line a contract');
  assert.match(decreeSummary(ang, m21, 'https://example.org/'), /สิ้นสุดสัญญา 15 ก\.ย\. 2570\nเผื่อถึง พ\.ย\. 2571/);
  for (const x of coming.filter(x => x.project)) assert.doesNotMatch(outlookHtml(x.d, {...model, row: x.row}), /NaN|undefined|null|Infinity/, x.d.id);
  assert.match(html, /ปี 2571 น่าจะอยู่ระหว่าง/);
  const text = decreeSummary(d, model, 'https://example.org/?decree=EXD-TH-0058');
  assert.match(text, /ไม่ใช่แนวเขตตามกฎหมาย/);
  assert.match(text, /https:\/\/example\.org\/\?decree=EXD-TH-0058$/);
  const result = checkPoint([100.6905, 13.9025], {decrees, lineOf, highways, coming});
  assert.match(pointSummary({result, rowOf, ahead, highwayMeta: ahead.traffic, role: 'bank', today: TODAY}, 'https://example.org/'), /13\.90250, 100\.69050/);
  for (const html of [aheadHtml(ahead), trafficHtml(ahead.traffic, ahead.cases), comingHtml({within: decrees.filter(x => x.term === 'within').sort((a, b) => a.end.localeCompare(b.end)), list: roadsNotThere(decrees, rowOf, TODAY, newer, ahead.contracts), rowOf, today: TODAY, highways: ways, roadsFirst: true})]) assert.ok(!/NaN|undefined|null|Infinity/.test(html));
  assert.match(aheadHtml(ahead), /2557–2569[\s\S]+205 จาก 233/);
  assert.doesNotMatch(aheadHtml({...ahead, contracts: undefined}), /เผื่อ/);
});

test('every coming road can be shown, and has a short name in both languages', () => {
  const list = roadsAhead(decrees, rowOf, TODAY, newer);
  assert.equal(new Set(list.map(x => x.row.label?.[0])).size, list.length, 'no two rows read the same');
  for (const x of list) {
    const [lng, lat] = pointOf(lineOf(x.d), 'aligned');
    assert.ok(lng > 97 && lat > 5, x.d.id);
    assert.ok(x.row.label[0].length <= 40 && !/[\u0E00-\u0E7F]/.test(x.row.label[1]), x.d.id);
  }
});

test('the documents say the same as the data, and name the readers', () => {
  const text = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), list = roadsAhead(decrees, rowOf, TODAY, newer), building = list.filter(x => x.state === 'building').length;
  assert.ok(text('PRODUCT_STATEMENT.md').includes(`ถนนใหม่กำลังก่อสร้าง ${building} จาก ${list.length} สายที่กำลังมา`));
  assert.ok(text('README.md').includes(`${list.length} สาย กำลังก่อสร้าง ${building}`));
  const far = list.filter(x => x.far);
  assert.ok(text('PRODUCT_STATEMENT.md').includes(`ยังไม่เห็นงานก่อสร้าง ${list.length - building} สาย มี ${far.length} สายที่แผนวางงบไว้ตั้งแต่ปี ${Math.min(...far.map(x => x.project.plan[0])) + 543} ขึ้นไป`));
  for (const [, , years, shares] of ahead.contracts.bands) assert.ok(text('PRODUCT_STATEMENT.md').includes(`ภายใน ${years} ปี ${shares[years - 1].join(' จาก ')}`), `${years}`);
  for (const who of [text('PRODUCT_STATEMENT.md').split('## What')[0], JSON.parse(text('handoff/product-brief.json')).statement.who]) {
    assert.match(who, /ผู้จัดการขยายสาขา/);
    assert.match(who, /ปั๊มน้ำมัน.+ไดรฟ์ทรู/);
    assert.doesNotMatch(who, /ผู้ตรวจเส้น/);
  }
});
