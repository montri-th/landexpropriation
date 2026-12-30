/**
 * The comparison tray: how the lines were placed, when terms end, decrees by province, decrees by year. HTML only, no
 * chart library. Every mark that stands for a decree opens it; a dot has a title with its number, and the table lists
 * the same readings for a keyboard.
 */
import {L, EN, LANG, esc, num, dateText, yearText, provinceName, metresText, methodName, kindToken, nameHtml, plural} from './words.js';
import {readColor, readPosition, READ_MIN, READ_MAX} from './scales.js';
import {daysBetween, LOOK_M, REACH_M} from './model.js';
import {trendBlockHtml, validTrend, chipFor} from './trend-view.js';

const TICKS = [10, 30, 100, 300, 1000];
const pos = m => `${(readPosition(m) * 100).toFixed(2)}%`;

/** Lanes for dots on a line so that they do not cover each other: values are percent positions, `gap` percent. Pure. */
export function lanes(positions, gap = 1.35, max = 7) {
  const last = [], out = [];
  for (const p of positions) {
    let lane = 0;
    while (lane < max - 1 && last[lane] !== undefined && p - last[lane] < gap) lane++;
    last[lane] = p;
    out.push(lane);
  }
  return out.map(l => (l % 2 ? -(l + 1) / 2 : l / 2));
}

function strip(rows, {nameOf, label, note, reach = '', median, kind}) {
  const xs = rows.map(r => readPosition(r[0]) * 100), lane = lanes(xs), depth = Math.max(1, ...lane.map(v => Math.abs(v)));
  const dots = rows.map((r, i) => {
    const c = readColor(r[0]), name = nameOf(r[1]);
    return `<button type="button" tabindex="-1" class="strip-dot" data-action="decree" data-id="${esc(r[1])}" style="left:${xs[i].toFixed(2)}%;--lane:${lane[i]};--dot:${c.fill}" title="${esc(`${name} · ${metresText(r[0])}`)}" aria-label="${esc(`${name} · ${metresText(r[0])}`)}"></button>`;
  }).join('');
  return `<li class="strip-row is-${kind}"><div class="strip-label"><strong>${esc(label)}</strong><small>${esc(note)}</small>${reach ? `<small>${esc(reach)}</small>` : ''}</div>
    <div class="strip-plot" style="--depth:${depth}"><i class="strip-look" style="left:${pos(LOOK_M)}" aria-hidden="true"></i>${dots}<span class="strip-median" style="left:${pos(median)}"><b class="data-number">${esc(metresText(median))}</b></span></div></li>`;
}

/** How far each sheet sits from today's roads, one row per way of placing it, on one log axis. */
export function methodHtml(yard, {nameOf}) {
  const share = g => `${num(Math.round((g.over100 / g.read) * 100))}%`;
  // The second yardstick, on every row: does the line reach each subdistrict its decree names.
  const reach = k => { const p = yard.places?.[k]; return p?.n ? L(`ถึงแขวง/ตำบลที่ระบุครบ ${num(p.all)} จาก ${num(p.n)} ฉบับ`, `reaches every subdistrict named: ${num(p.all)} of ${num(p.n)} decrees`) : ''; };
  const placed = k => { const g = yard[k]; return strip(yard.dots[k], {nameOf, kind: k, median: g.median, label: methodName(k), reach: reach(k),
    note: L(`${num(g.decrees)} ฉบับ · อ่านได้ ${num(g.read)} จาก ${num(g.sheets)} แผ่น · เกิน ${LOOK_M} ม. ${share(g)}`, `${num(g.decrees)} decrees · ${num(g.read)} of ${num(g.sheets)} sheets readable · ${share(g)} over ${LOOK_M} m`)}); };
  // The printed grid and the same sheets after aligning stand next to each other: that is the comparison to read.
  const rows = [placed('grid'),
    strip(yard.leftDots, {nameOf, kind: 'aligned', median: yard.aligned.median, label: methodName('aligned'), reach: reach('aligned'),
      note: L(`ทดสอบ ${num(yard.aligned.tested)} แผ่น กับถนนที่กันไว้ไม่ใช้ตอนจัด · เกิน ${LOOK_M} ม. ${num(yard.aligned.over100)} แผ่น`, `tested on ${num(yard.aligned.tested)} sheets against roads held back · ${num(yard.aligned.over100)} over ${LOOK_M} m`)}),
    // Crossing-matched lines are judged by their own held-out points: 142 of 147 have them, the ink can be read on 41.
    strip(yard.points.dots, {nameOf, kind: 'roads', median: yard.points.median, label: methodName('roads'), reach: reach('roads'),
      note: L(`${num(yard.points.decrees)} ฉบับ · จุดตรวจที่กันไว้ ${num(yard.points.read)} ฉบับ · เกิน ${LOOK_M} ม. ${share(yard.points)}`, `${num(yard.points.decrees)} decrees · held-out points on ${num(yard.points.read)} · ${share(yard.points)} over ${LOOK_M} m`)}),
    // Placed by the directions of the roads: judged by today's road inside the zone, before that road helped the fit.
    strip(yard.dots.bearing, {nameOf, kind: 'bearing', median: yard.bearing.median, label: methodName('bearing'), reach: reach('bearing'),
      note: L(`${num(yard.bearing.decrees)} ฉบับ · มีถนนวิ่งไปตามเขตให้วัด ${num(yard.bearing.read)} จาก ${num(yard.bearing.sheets)} แผ่น · เกิน ${LOOK_M} ม. ${share(yard.bearing)}`, `${num(yard.bearing.decrees)} decrees · a road along the zone on ${num(yard.bearing.read)} of ${num(yard.bearing.sheets)} sheets · ${share(yard.bearing)} over ${LOOK_M} m`)}),
    ...(yard.match ? [strip(yard.dots.match, {nameOf, kind: 'match', median: yard.match.median, label: methodName('match'), reach: reach('match'),
      note: L(`${num(yard.match.decrees)} ฉบับ · เขตกว้างไม่เกิน ${yard.match.narrowM} ม. ที่มีถนนให้วัด ${num(yard.match.read)} ฉบับ · เกิน ${LOOK_M} ม. ${share(yard.match)}`, `${num(yard.match.decrees)} decrees · ${num(yard.match.read)} zones no wider than ${yard.match.narrowM} m with a road to measure · ${share(yard.match)} over ${LOOK_M} m`)})] : []),
    placed('agency')];
  return `<p class="chart-caption">${esc(L('แผนที่ของแต่ละแผ่นห่างจากถนนจริงกี่เมตร หนึ่งจุดคือหนึ่งแผ่น กดเพื่อเปิดฉบับนั้น', 'How many metres each printed sheet sits from today’s roads. One dot is one sheet; press it to open the decree.'))}</p>
    <ol class="strip-chart">${rows.join('')}</ol>
    <div class="strip-axis" aria-hidden="true"><span></span><div>${TICKS.map(t => `<span style="left:${pos(t)}">${t === READ_MIN ? '≤' : t === READ_MAX ? '≥' : ''}${num(t)}</span>`).join('')}</div></div>
    <p class="chart-legend"><span class="legend-item">${L('เส้นประ', 'Dashed line')} = ${LOOK_M} ${L('ม. เกินนี้ควรตรวจก่อนใช้', 'm; look before use beyond it')}</span><span class="legend-item">${L('แกนเป็นสเกลลอการิทึม หน่วยเมตร', 'Log scale, metres')}</span></p>
    <p class="chart-source">${esc(L(`วัดเมื่อ ${dateText(yard.measuredOn)} และ ${dateText(yard.bearing.measuredOn)} โดยวางหมึกของแผนที่เทียบแนวถนนของกรมทางหลวง กรมทางหลวงชนบท การทางพิเศษฯ กทม. และ OpenStreetMap · วิธีเทียบทางแยกใช้ค่า RMS ของจุดตรวจ · วิธีเทียบทิศของถนนวัดจากถนนปัจจุบันที่วิ่งไปตามเขตถึงกึ่งกลางเขต ก่อนใช้ถนนนั้นช่วยจัด · แผ่นที่มีถนนน้อยเกินไปอ่านไม่ได้และไม่แสดงเป็นศูนย์ · นับว่าถึงแขวงหรือตำบลเมื่อเส้นเข้าไปในกรอบหรือห่างไม่เกิน ${num(REACH_M)} ม. ตามขอบเขตปัจจุบันจาก OpenGISData-Thailand`, `Measured ${dateText(yard.measuredOn)} and ${dateText(yard.bearing.measuredOn)} by laying the map’s ink on the road lines of DOH, DRR, EXAT, the BMA and OpenStreetMap · crossing-matched lines show the RMS of their check points · lines placed by road directions show how far today’s road along the zone sits from its middle, before that road helped the fit · a sheet with too few roads cannot be read and is not shown as zero · a subdistrict counts as reached when the line enters it or stays within ${num(REACH_M)} m, on today’s frames from OpenGISData-Thailand`))}</p>`;
}

/** One bar per decree within its term: from the day it took effect to the end of its term, with today marked. */
export function dueHtml(within, today, {selectedId = ''} = {}) {
  if (!within.length) return `<div class="chart-empty"><p>${esc(L('ไม่มีฉบับที่ยังไม่ครบอายุในตัวกรองนี้', 'No decree within its term in this filter'))}</p></div>`;
  const a = Date.parse(within.reduce((m, d) => (d.from < m ? d.from : m), within[0].from)), b = Date.parse(within.reduce((m, d) => (d.end > m ? d.end : m), within[0].end));
  const x = iso => ((Date.parse(iso) - a) / (b - a)) * 100;
  const years = [];
  for (let y = new Date(a).getUTCFullYear() + 1; y <= new Date(b).getUTCFullYear(); y++) years.push(y);
  const grid = years.map(y => `<i class="due-grid" style="left:${x(`${y}-01-01`).toFixed(2)}%"></i>`).join('');
  return `<p class="chart-caption">${esc(L(`${num(within.length)} ฉบับ เรียงตามวันที่ครบอายุ · เส้นตั้งคือวันนี้ ${dateText(today)}`, `${num(within.length)} ${plural(within.length, 'decree', 'decrees')} by the day the term ends · the upright line is today, ${dateText(today)}`))}</p>
    <div class="due-axis" aria-hidden="true"><span></span><div>${years.map(y => `<span style="left:${x(`${y}-01-01`).toFixed(2)}%">${yearText(y)}</span>`).join('')}</div><span></span></div>
    <ol class="due-list">${within.map(d => {
      const left = daysBetween(today, d.end);
      return `<li><button type="button" class="due-row${d.id === selectedId ? ' is-selected' : ''}" data-action="decree" data-id="${esc(d.id)}">${nameHtml(d.name, 'span', 'class="due-name"')}
        <span class="due-track">${grid}<i class="due-bar" style="left:${x(d.from).toFixed(2)}%;width:${(x(d.end) - x(d.from)).toFixed(2)}%;--kind-color:var(--${kindToken(d.kind)}-fill)"></i><i class="due-today" style="left:${x(today).toFixed(2)}%"></i></span>
        <span class="due-end"><b>${esc(dateText(d.end))}</b><small>${esc(L(`อีก ${num(left)} วัน`, `${num(left)} ${plural(left, 'day', 'days')} left`))}</small></span></button></li>`;
    }).join('')}</ol>
    <p class="chart-source">${esc(L('คำนวณจากอายุในตัวบทนับจากวันที่ใช้บังคับ ไม่ใช่สถานะทางกฎหมาย ให้ยืนยันกับหน่วยงาน', 'Computed from the term in the decree’s text, from the day it took effect; not a legal status, confirm with the agency'))}</p>`;
}

/** Decrees per province in the scope (a decree may name several). */
export function provinceHtml(rows, {selected = '', limit = 77} = {}) {
  if (!rows.length) return `<div class="chart-empty"><p>${esc(L('ไม่พบจังหวัดในตัวกรองนี้', 'No province in this filter'))}</p></div>`;
  const max = rows[0].count;
  return `<p class="chart-caption">${esc(L('จำนวนฉบับตามจังหวัดที่ระบุในฉบับ หนึ่งฉบับอาจอยู่หลายจังหวัด · กดเพื่อดูเฉพาะจังหวัด', 'Decrees by the province they name; one decree may name several · press to see one province'))}</p>
    <ol class="chart-bars">${rows.slice(0, limit).map((r, i) => `<li><button type="button" class="bar-row${r.code === selected ? ' is-selected' : ''}" data-action="province" data-id="${esc(r.code)}"><span class="bar-rank data-number">${i + 1}</span><span class="bar-label">${esc(provinceName(r.code))}</span><span class="bar-track"><i class="bar-fill" style="width:${((r.count / max) * 100).toFixed(1)}%"></i></span><span class="bar-value"><b class="data-number">${num(r.count)}</b><small>${L('ฉบับ', plural(r.count, 'decree', 'decrees'))}</small></span></button></li>`).join('')}</ol>`;
}

/** Decrees published each year, for the province in view or the country (the shared trend panel). */
export function yearHtml(doc, {province = '', chip} = {}) {
  if (!validTrend(doc)) return `<div class="chart-empty"><p>${esc(L('โหลดข้อมูลรายปีไม่สำเร็จ', 'The yearly data did not load'))}</p></div>`;
  const at = province && doc.areas[province] ? province : 'TH';
  // No direction is claimed for this measure, so the sentence that opens it is its highest year.
  const peak = doc.areas[at].reduce((a, b) => (b[1] > a[1] ? b : a)), all = doc.areas[at].reduce((s, p) => s + p[1], 0);
  const lead = `<p class="chart-lead">${esc(L(`ประกาศมากที่สุดในปี ${yearText(peak[0])} ${num(peak[1])} ฉบับ จากทั้งหมด ${num(all)} ฉบับที่พบ`, `Most were published in ${peak[0]}: ${num(peak[1])} of the ${num(all)} found`))}</p>`;
  const source = L(`${doc.source.name} · ${dateText(doc.source.retrievedAt)}`, `Royal Gazette · CityMETER Land Expropriation research master · ${dateText(doc.source.retrievedAt)}`);
  return lead + trendBlockHtml(doc, at, {chip: chipFor(doc, at, chip), lang: LANG, nameOf: a => (a === 'TH' ? L('ประเทศไทย', 'Thailand') : provinceName(a)), source,
    extra: [L('นับเท่าที่พบในดัชนีถึง 18 ธ.ค. 2569 · จังหวัดนับจากชื่อที่ปรากฏในฉบับ', 'As found in the index to 18 Dec 2026 · provinces as named in the decree')]});
}
