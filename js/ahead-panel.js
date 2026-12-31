/**
 * Panel views that help a reader decide before signing for land: the first finding, the roads that are coming, the look
 * ahead of one decree, and what is known around one point. HTML strings only; the numbers come from js/ahead.js.
 *
 * Copy: a share is always written as “18 จาก 21 เขต”, never as a bare percentage; a date of an agency is called the
 * agency's and stands before the day to allow for (“เผื่อถึง”), which is the page's reckoning; a projection is called
 * ประมาณการ and carries its range; what the reader may do is a suggestion under its own
 * heading, named for the reader, apart from what was measured. Actions here: role · decree · open-chart · pick-point · clear-point · copy-summary.
 */
import {L, EN, esc, num, dec, dateText, yearText, provinceName, metresText, termName, kindSwatch, nameHtml, decreeHtml, decreeTitle, link, plural} from './words.js';
import {roadState, chanceOf, quietChance, countAhead, changeSince, pointText, allowance, lastDay, FAR_YEARS, ROLES} from './ahead.js';
import {daysBetween} from './model.js';

export const ROLE_TEXT = Object.freeze({
  branch: ['เปิดสาขา', 'Branches'], land: ['ซื้อที่ดิน', 'Buying land'],
  bank: ['หลักประกัน', 'Collateral'], local: ['ท้องถิ่น', 'Local'],
});
export const STATE_TEXT = Object.freeze({
  building: ['กำลังก่อสร้าง', 'Being built'], notyet: ['ยังไม่มีถนนตามแนว', 'No road along it yet'], partly: ['มีถนนบางช่วง', 'Road on part of it'],
  open: ['มีถนนตามแนวแล้ว', 'Road in place'], widen: ['ขยายถนนเดิม', 'Widening a road'], unread: ['ยังวัดถนนตามแนวไม่ได้', 'Road not measured'],
});
const STATE_TONE = {building: 'pending', open: 'listed', widen: 'neutral', partly: 'neutral', notyet: 'neutral', unread: 'neutral'};
export const stateName = s => L(...STATE_TEXT[s]);
export const statePill = s => `<span class="status-pill tone-${STATE_TONE[s]}">${esc(stateName(s))}</span>`;
const railText = r => (r.state === 'open' ? L(`${r.line}เปิดเดินรถแล้ว ${num(r.n)} สถานีตามแนวนี้`, `${r.en}: running, ${num(r.n)} stations along this line`) : L(`${r.line} กำลังสร้าง ${num(r.n)} สถานีตามแนวนี้`, `${r.en}: ${num(r.n)} stations being built along this line`));
/** The state of the railway a decree was made for (data/impact.json `rail`). */
export const railPill = r => `<span class="status-pill tone-${STATE_TONE[r.state]}">${esc(r.state === 'open' ? L('เปิดเดินรถแล้ว', 'Running') : stateName('building'))}</span>`;
export const oddsText = ({hit, of}) => L(`${num(hit)} จาก ${num(of)}`, `${num(hit)} of ${num(of)}`);
const signed = share => `${share > 0 ? '+' : share < 0 ? '−' : ''}${num(Math.abs(Math.round(share * 100)))}%`;
const perDay = L('คัน/วัน', 'vehicles/day');
export const roadName = h => L(`ทล.${h.number}`, `Hwy ${h.number}`);
const round3 = n => { const p = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, n))) - 2); return Math.round(n / p) * p; };

/** The four readers, with the question of the one chosen and its answer under them, so a press shows at once what changed. */
export const rolesHtml = (role, answer = '') => `<div class="role-switch" role="group" aria-label="${esc(L('ดูในฐานะ', 'Reading as'))}">${ROLES.map(r => `<button type="button" class="role-button" data-action="role" data-id="${r}" aria-pressed="${r === role}">${esc(L(...ROLE_TEXT[r]))}</button>`).join('')}</div>${answer}`;

/* ---------- small marks ---------- */

/** Counts of the nine years as a line; a year without a count leaves a gap. */
export function spark(counts, {width = 92, height = 26} = {}) {
  const seen = counts.filter(v => v !== null && v !== undefined);
  if (seen.length < 2) return '';
  const max = Math.max(...seen), x = i => 2 + (i / (counts.length - 1)) * (width - 6), y = v => height - 3 - (v / max) * (height - 7);
  let path = '', pen = false;
  counts.forEach((v, i) => { if (v === null || v === undefined) { pen = false; return; } path += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; });
  const last = counts.length - 1;
  return `<svg class="spark" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true"><path d="${path}"/>${counts[last] ? `<circle cx="${x(last).toFixed(1)}" cy="${y(counts[last]).toFixed(1)}" r="2.6"/>` : ''}</svg>`;
}
const oddsRow = (label, o, cls = '') => `<li class="odds-row ${cls}"><span>${esc(label)}</span><b class="data-number">${esc(oddsText(o))}</b><span class="odds-track" role="img" aria-label="${esc(`${label} ${oddsText(o)}`)}"><i style="width:${((o.hit / o.of) * 100).toFixed(1)}%"></i></span></li>`;
/** Two groups side by side: building in sight, and not. */
export function oddsHtml(open) {
  const b = {hit: open.buildFirst[0], of: open.buildFirst[1]}, q = quietChance(open).last;
  return `<ul class="odds">${oddsRow(L('เห็นงานก่อสร้างแล้ว', 'Building in sight'), b, 'is-build')}${oddsRow(L('ยังไม่เห็นงานก่อสร้าง', 'No building in sight'), q)}</ul>`;
}
/** Share of the zone's middle with a road on the map of each first of January. */
function seenHtml(row, meta, decreeYear) {
  if (!row.seen) return '';
  const from = Number(meta.firstMap.slice(0, 4)), now = Math.round(row.today * 100), bars = [...row.seen.map((v, i) => [v, yearText(from + i), from + i <= decreeYear]), [now, dateText(meta.mapDate), false]];
  return `<div class="seen" role="img" aria-label="${esc(L(`ส่วนของแนวที่มีถนน ${num(row.seen[0])}% บนแผนที่ปี ${yearText(from)} และ ${num(now)}% วันนี้`, `Part of the zone with a road: ${num(row.seen[0])}% on the ${from} map, ${num(now)}% today`))}"><span class="seen-bars">${bars.map(([v, when, before]) => `<span class="${before ? 'is-before' : ''}" title="${esc(`${when} · ${num(v)}%`)}"><i style="height:${v}%"></i></span>`).join('')}</span><span class="seen-axis"><span>${yearText(from)}</span><span>${L('วันนี้', 'today')}</span></span></div>`;
}

/* ---------- overview ---------- */

/** The short name of a road that is coming, or the decree's own name (English where one was found). */
export const roadLabel = ({d, row}) => (row?.label ? L(...row.label) : decreeTitle(d));
export const roadLabelHtml = (x, cls = '') => (x.row?.label ? `<span${cls ? ` class="${cls}"` : ''}>${esc(roadLabel(x))}</span>` : decreeHtml(x.d, 'span', cls ? `class="${cls}"` : ''));

/** What an agency gives as the time of the road, in words, or null: {when, note, text, past}. Once the day is behind, it says so. */
export function dueText(project, today = '') {
  let when = '', note = '', past = false;
  if (project?.due) {
    const [date, kind] = project.due;
    past = Boolean(today) && lastDay(date) < today;
    when = dateText(date);
    note = past ? (kind === 'contract' ? L('เลยวันสิ้นสุดสัญญา', 'past its contract end') : L('เลยเป้าแล้ว', 'past its aim')) : {open: L('เป้าเปิดใช้', 'aim to open'), finish: L('เป้าสร้างเสร็จ', 'aim to finish'), contract: L('สิ้นสุดสัญญา', 'contract ends')}[kind];
  } else if (project?.plan) {
    when = project.plan.map(yearText).join('–');
    note = L('ปีงบในแผน', 'budget years planned');
  } else return null;
  return {when, note, text: `${note} ${when}`, past};
}
/** “เผื่อถึง พ.ย. 2571”: the day to allow for, from how long work this far along still took. Never called the agency's. */
export const allowText = allow => (allow ? L(`เผื่อถึง ${dateText(allow.until)}`, `allow until ${dateText(allow.until)}`) : '');
export const bandText = ([lo, hi]) => (lo === 0 ? L(`ไม่ถึง ${hi}%`, `under ${hi}%`) : hi === 100 ? L(`${lo}% ขึ้นไป`, `${lo}% or more`) : `${lo}–${hi}%`);
const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
const inYears = n => L(`${n} ปี`, `${n} ${plural(n, 'year', 'years')}`);
const allowWhy = a => L(`งานทางหลวงที่คืบหน้า ${bandText(a.band)} เสร็จภายใน ${inYears(a.years)} ${oddsText(a.all)} สัญญา เฉพาะทางแนวใหม่ ${oddsText(a.fresh)}`,
  `Highway works ${bandText(a.band)} done were finished within ${inYears(a.years)} in ${oddsText(a.all)} contracts; new roads alone, ${oddsText(a.fresh)}`);

/** The finding for whoever opens branches along roads. */
export function leadHtml({ahead, list, place, filtered = false}) {
  const {open} = ahead, building = list.filter(x => x.state === 'building').length, quiet = quietChance(open), first = Number(ahead.meta.firstMap.slice(0, 4)), here = Boolean(place) || filtered;
  const now = here
    ? L(`${place ? `ใน${place}` : 'ในตัวกรองนี้'} กำลังก่อสร้าง ${num(building)} สาย และอีก ${num(list.length - building)} สายยังไม่เห็นงานก่อสร้าง`, `${place ? `In ${place}` : 'In this filter'}: ${num(building)} being built, ${num(list.length - building)} without building in sight`)
    : L(`ตอนนี้กำลังก่อสร้าง ${num(building)} สาย ยังไม่เห็นงานก่อสร้าง ${num(list.length - building)} สาย`, `Now: ${num(building)} being built, ${num(list.length - building)} without building in sight`);
  return `<section class="aha ahead-lead"><p class="eyebrow">${L('ข้อค้นพบแรก', 'FIRST FINDING')}</p>
    <h2><span class="aha-number data-number">${esc(oddsText({hit: open.buildFirst[0], of: open.buildFirst[1]}))}</span><span class="aha-headline">${esc(L('เขตถนนใหม่ที่เห็นงานก่อสร้างแล้ว มีถนนใช้ภายใน 4 ปี', 'new-road zones with building in sight had a road within 4 years'))}</span></h2>
    ${oddsHtml(open)}
    <p class="aha-copy">${esc(L('ถ้ายังไม่เห็นงานก่อสร้าง ราคาหน้าถนนใหม่ยังเร็วไป', 'Without building in sight, it is early to pay a new-road price'))} · <strong>${esc(now)}</strong></p>
    <div class="aha-actions"><button type="button" class="btn primary" data-action="open-chart" data-id="due">${L('ดูถนนที่กำลังมา', 'Roads that are coming')}</button><button type="button" class="btn quiet" data-action="open-chart" data-id="ahead">${L('วัดมาอย่างไร', 'How it was measured')}</button></div>
    <p class="hint">${esc(L(`OpenStreetMap ณ 1 ม.ค. · งานก่อสร้างที่เห็นปี ${yearText(first)}–${yearText(quiet.from)} · เขตที่ยังไม่เห็นปี ${yearText(quiet.from)}`, `OpenStreetMap on 1 January · building first seen ${first}–${quiet.from} · zones without it in ${quiet.from}`))}</p></section>`;
}

/** The busiest counted highway a zone meets. */
export function busiest(row, highways) {
  const list = (row?.roads || []).filter(r => r[1] === 0).map(r => highways?.[r[0]]).filter(Boolean);
  return list.sort((a, b) => b.last - a.last)[0] || null;
}
/** One road that is coming; from a point the distance takes the place of the highway it meets. */
export function comingRow({d, row, state, project, allow}, {highways = null, today = '', away = ''} = {}) {
  const due = dueText(project, today), h = busiest(row, highways), status = project ? L(project.th, project.en) : L(`ประกาศ ${yearText(d.year)} · ${stateName(state)}`, `decreed ${d.year} · ${stateName(state)}`);
  return `<li><button type="button" class="decree-row ahead-row" data-action="decree" data-id="${esc(d.id)}">${kindSwatch(d.kind)}<span class="decree-name">${roadLabelHtml({d, row})}<small>${esc(`${d.provinces.map(provinceName).join(' · ')} · ${status}`)}</small>${h ? `<small>${esc(L(`พบ ${roadName(h)} ${num(h.last)} ${perDay}`, `meets ${roadName(h)}, ${num(h.last)} ${perDay}`))}</small>` : ''}${away ? `<small>${esc(L(`ห่าง ${away}`, `${away} away`))}</small>` : ''}</span><span class="decree-value">${dueHtml(due, allow)}</span></button></li>`;
}
/** The agency's date, then the day to allow for. */
export const dueHtml = (due, allow, none = L('ยังไม่มีกำหนด', 'no date yet')) => `${due ? `<b>${esc(due.when)}</b><small>${esc(due.note)}</small>` : allow ? '' : none ? `<small>${esc(none)}</small>` : ''}${allow ? (due ? `<small>${esc(allowText(allow))}</small>` : `<b>${esc(dateText(allow.until))}</b><small>${esc(L('เผื่อถึง', 'allow until'))}</small>`) : ''}`;
export function comingSection({list, highways, today = '', limit = 6}) {
  if (!list.length) return '';
  const building = list.filter(x => x.state === 'building').length;
  return `<section class="panel-section" aria-labelledby="coming-title"><div class="section-heading"><h3 id="coming-title">${L('ถนนใหม่ที่กำลังมา', 'New roads on the way')}</h3><span class="hint">${esc(L(`กำลังสร้าง ${num(building)} จาก ${num(list.length)}`, `${num(building)} of ${num(list.length)} being built`))}</span></div>
    <ol class="decree-list">${list.slice(0, limit).map(x => comingRow(x, {highways, today})).join('')}</ol>
    ${list.length > limit ? `<button type="button" class="btn quiet" data-action="open-chart" data-id="due">${esc(L(`ดูครบ ${num(list.length)} สาย`, `All ${num(list.length)}`))}</button>` : ''}</section>`;
}

export const ageLabel = ([from, to]) => (to > 40 ? L(`เกิน ${from} ปี`, `Over ${from} years`) : L(`${from}–${to} ปี`, `${from}–${to} years`));
export function yearsSection({open}) {
  return `<section class="panel-section" aria-labelledby="years-title"><div class="section-heading"><h3 id="years-title">${L('กี่ปีกว่าจะมีถนนตามแนว', 'Years until the road is there')}</h3><span class="hint">${L('อายุ พ.ร.ฎ.', 'age of the decree')}</span></div>
    <ul class="odds is-ages">${open.byAge.highway.map(r => oddsRow(ageLabel(r), {hit: r[3], of: r[2]})).join('')}</ul>
    <p class="hint">${esc(L('ทางหลวงและทางหลวงชนบทสายใหม่ บนแผนที่ 1 ม.ค. 2569', 'New national and rural highways, on the map of 1 Jan 2026'))}</p></section>`;
}

/** How long to allow for work this far along: the rule of thumb behind every “เผื่อถึง”. */
export function workSection(contracts) {
  if (!contracts) return '';
  const {bands, overdue, reports} = contracts;
  return `<section class="panel-section" aria-labelledby="work-title"><div class="section-heading"><h3 id="work-title">${L('งานคืบหน้าเท่านี้ เผื่ออีกกี่ปี', 'Work this far along: years to allow')}</h3></div>
    <ul class="odds is-work">${bands.map(([lo, hi, years, shares]) => { const [hit, of] = shares[years - 1], o = {hit, of}; return `<li class="odds-row"><span>${esc(bandText([lo, hi]))}</span><b>${esc(L(`เผื่อ ${inYears(years)}`, inYears(years)))}</b><span class="odds-track" role="img" aria-label="${esc(L(`เสร็จภายใน ${inYears(years)} ${oddsText(o)} สัญญา`, `${oddsText(o)} contracts finished within ${inYears(years)}`))}"><i style="width:${((hit / of) * 100).toFixed(1)}%"></i></span><small class="data-number">${esc(oddsText(o))}</small></li>`; }).join('')}</ul>
    <p class="hint">${esc(L(`แท่งคือสัญญาที่เสร็จภายในเวลานั้น · ถึงวันสิ้นสุดสัญญาแล้วยังไม่เสร็จในรายงานถัดไป ${oddsText({hit: overdue.next[0], of: overdue.next[1]})} · กรมทางหลวง พ.ย. ${yearText(reports[0])}–${yearText(reports[1])}`, `Bar: contracts finished in that time · past the contract end and unfinished in the next report: ${oddsText({hit: overdue.next[0], of: overdue.next[1]})} · Department of Highways, November ${reports[0]}–${reports[1]}`))}</p></section>`;
}

/** What happened to the old road when a bypass opened: two places counted at the same points every year. */
export function bypassSection(cases, years) {
  if (!cases?.length) return '';
  const row = c => {
    const peak = c.old.counts.indexOf(Math.max(...c.old.counts.filter(Boolean))), end = c.old.counts.length - 1, drop = c.old.counts[end] / c.old.counts[peak] - 1, start = c.new.counts.findIndex(Boolean);
    return `<li class="bypass-row"><div><strong>${esc(L(...c.place))}</strong><small>${esc(L(`เปิดนับสายใหม่ปี ${yearText(years[start])}`, `new road first counted in ${years[start]}`))}</small></div>
      <div class="bypass-pair"><span>${esc(L(`ถนนเดิม ทล.${c.old.road}`, `Old road, Hwy ${c.old.road}`))}</span>${spark(c.old.counts)}<b class="data-number">${signed(drop)}</b><small>${esc(L(`${num(c.old.counts[peak])} → ${num(c.old.counts[end])}`, `${num(c.old.counts[peak])} → ${num(c.old.counts[end])}`))}</small></div>
      <div class="bypass-pair"><span>${esc(L(`เลี่ยงเมือง ทล.${c.new.road}`, `Bypass, Hwy ${c.new.road}`))}</span>${spark(c.new.counts)}<b class="data-number">${num(c.new.counts[end])}</b><small>${esc(perDay)}</small></div></li>`;
  };
  return `<section class="panel-section" aria-labelledby="bypass-title"><div class="section-heading"><h3 id="bypass-title">${L('ทางเลี่ยงเมืองเปิด รถย้ายไปเท่าไร', 'When a bypass opens, how much traffic moves')}</h3></div>
    <ul class="bypass-list">${cases.map(row).join('')}</ul>
    <p class="hint">${esc(L(`จุดนับเดิมทุกปี ${yearText(years[0])}–${yearText(years[years.length - 1])} · กรมทางหลวง · สองแห่ง ไม่ใช่ค่าเฉลี่ย`, `Same counting points, ${years[0]}–${years[years.length - 1]} · Department of Highways · two places, not an average`))}</p></section>`;
}
/** A lapsed zone is not the end of the project. */
export const renewText = renew => L(`โครงการเดิมถูกประกาศซ้ำภายใน ${renew.withinYears} ปี ${num(renew.again)} จาก ${num(renew.decrees)} ฉบับ (ประกาศปี ${yearText(renew.from)}–${yearText(renew.to)}) ค่ากลาง ${dec(renew.medianYears)} ปีหลังฉบับแรก`,
  `${num(renew.again)} of the ${num(renew.decrees)} decrees of ${renew.from}–${renew.to} were followed by another for the same project within ${renew.withinYears} years, ${dec(renew.medianYears)} years later at the median`);

/* ---------- one decree ---------- */

/** Highways a zone meets or lies near, with nine years of counts and the range three years ahead. */
export function roadsHtml(roads, {highways, meta, touch = true}) {
  if (!highways || !roads.length) return '';
  const years = meta.years, ahead = years[years.length - 1] + 3;
  return `<ul class="road-list">${roads.map(([h, distance]) => {
    const c = changeSince(h, years, 2019), r = countAhead(h, meta.change, 3);
    return `<li><div class="road-head"><strong>${esc(roadName(h))}</strong><span${L('', ' lang="th" translate="no"')}>${esc(h.name)}</span><small>${esc(distance > 0 ? L(`ห่าง ${metresText(distance)}`, `${metresText(distance)} away`) : touch ? L('แนวนี้ไปพบ', 'met by this zone') : L('ผ่านจุดนี้', 'at this point'))}</small></div>
      <div class="road-count">${spark(h.counts)}<span><b class="data-number">${num(h.last)}</b> ${esc(perDay)}<small>${esc(c === null ? yearText(years[years.length - 1]) : L(`${yearText(years[years.length - 1])} · ${signed(c)} จากปี 2562`, `${years[years.length - 1]} · ${signed(c)} since 2019`))}</small></span></div>
      <p class="road-next">${esc(L(`ปี ${yearText(ahead)} น่าจะอยู่ระหว่าง ${num(round3(r.low))}–${num(round3(r.high))}`, `${ahead}: likely between ${num(round3(r.low))} and ${num(round3(r.high))}`))}</p></li>`;
  }).join('')}</ul>`;
}

export function peopleHtml(people, name) {
  if (!people) return '';
  const change = people.mid / people.now - 1;
  return `<li><span>${esc(name)}<small>${esc(L(`${num(people.now)} คน ${dateText(people.from)}`, `${num(people.now)} people, ${dateText(people.from)}`))}</small></span><b class="data-number">${signed(change)}</b><small>${esc(L(`ประมาณการ ${num(round3(people.mid))} (${num(round3(people.low))}–${num(round3(people.high))})`, `projected ${num(round3(people.mid))} (${num(round3(people.low))}–${num(round3(people.high))})`))}</small></li>`;
}

const chanceText = (state, open, age) => {
  const c = chanceOf(state, open, age);
  if (!c) return '';
  if (state === 'building') return L(`เขตที่เห็นงานก่อสร้างแล้ว ${num(c.hit)} จาก ${num(c.of)} เขตมีถนนภายใน 4 ปี ค่ากลาง ${num(c.median)} ปี`, `${num(c.hit)} of ${num(c.of)} zones with building in sight had a road within 4 years, ${num(c.median)} at the median`);
  return L(`เขตที่ยังไม่เห็นงานก่อสร้าง มีถนนภายใน 4 ปีเพียง ${num(c.hit)} จาก ${num(c.of)} เขต (${yearText(c.from)}–${yearText(c.to)}) รอบก่อนหน้า ${num(c.before.hit)} จาก ${num(c.before.of)}`, `Without building in sight, only ${num(c.hit)} of ${num(c.of)} zones had a road within 4 years (${c.from}–${c.to}); ${num(c.before.hit)} of ${num(c.before.of)} in earlier rounds`);
};

const yearsOf = iso => { const [y, m, d] = iso.split('-').map(Number); return y + (Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 31557600000; };
/** Share done each November, one line a contract, with the contract end and the time to allow after today. */
function progressHtml(project, allow, today) {
  const lines = project?.progress;
  if (!lines?.length) return '';
  const first = Math.min(...lines.map(l => l[0])), last = Math.max(...lines.map(l => l[0] + l.length - 2)), due = lastDay(project.due?.[0]), W = 240, H = 84, top = 14, foot = 78;
  const a = yearsOf(`${first}-11-30`), b = Math.max(yearsOf(today), ...[due, allow && lastDay(allow.until)].filter(Boolean).map(yearsOf)), x = t => 4 + ((t - a) / (b - a)) * (W - 12), y = v => foot - (v / 100) * (foot - top), now = x(yearsOf(today)), latest = lines.map(l => l[l.length - 1]);
  const words = L(`ความคืบหน้า ${lines.length} สัญญา รายงาน พ.ย. ${yearText(first)}–${yearText(last)} ล่าสุด ${Math.min(...latest)}–${Math.max(...latest)}%`, `Share done, ${lines.length} ${plural(lines.length, 'contract', 'contracts')}, November reports ${first}–${last}; latest ${Math.min(...latest)}–${Math.max(...latest)}%`);
  return `<div class="progress" role="img" aria-label="${esc(words)}"><svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${allow ? `<rect class="progress-allow" x="${now.toFixed(1)}" y="${top}" width="${(x(yearsOf(lastDay(allow.until))) - now).toFixed(1)}" height="${foot - top}"/>` : ''}<path class="progress-rule" d="M4 ${top}H${W - 8}M4 ${foot}H${W - 8}"/>
      ${lines.map(([from, ...v]) => `<path class="progress-line" d="${v.map((p, i) => `${i ? 'L' : 'M'}${x(yearsOf(`${from + i}-11-30`)).toFixed(1)} ${y(p).toFixed(1)}`).join('')}"/><circle cx="${x(yearsOf(`${from + v.length - 1}-11-30`)).toFixed(1)}" cy="${y(v[v.length - 1]).toFixed(1)}" r="2.6"/>`).join('')}
      <path class="progress-today" d="M${now.toFixed(1)} ${top - 6}V${foot}"/>${due ? `<path class="progress-due" d="M${x(yearsOf(due)).toFixed(1)} ${top - 6}l6 6l-6 6l-6 -6z"/>` : ''}</svg><span class="seen-axis"><span>${yearText(first)}</span><span>${esc(allow ? dateText(allow.until) : L('วันนี้', 'today'))}</span></span></div>
    <p class="hint">${esc([L(`เส้นละสัญญา 0–100% ทุก พ.ย.`, 'A line a contract, 0–100%, each November'), due ? L('◆ สิ้นสุดสัญญา', '◆ contract end') : '', allow ? L('พื้นเข้มคือช่วงที่ควรเผื่อ', 'shaded: time to allow') : ''].filter(Boolean).join(' · '))}</p>`;
}

/** What to settle before signing, by who asks and where the road stands. A suggestion of the page, not a measured fact. */
export function checklist(role, {rail = '', state, end = '', term = '', verdict = '', nearby = false, allow = null, plan = null} = {}) {
  const coming = state === 'building' || state === 'notyet' || state === 'partly', held = verdict === 'in' || verdict === 'edge', outside = verdict === 'near' || verdict === 'none', out = [];
  // Outside every drawn zone the open question is the decrees that have no line yet.
  const undrawn = [L('ถามหน่วยงานเรื่องฉบับที่ยังไม่มีเส้น', 'Ask the agency about the decrees without a line'), L('รายชื่อของอำเภอนี้อยู่ด้านบน', 'those of this district are listed above')];
  if (role === 'branch' && rail === 'open') return [[L('ดูทางขึ้นลงของสถานีก่อนเลือกห้อง', 'See the station’s exits before choosing a unit'), L('คนออกฝั่งไหน ร้านฝั่งนั้นได้เห็นก่อน', 'the side people come out on is the side they see first')], [L('ถามว่าหน้าแปลงเหลือระยะเท่าไรหลังสร้างสถานี', 'Ask how much frontage the station left'), L('รวมทางเข้าออกและที่จอดหน้าร้าน', 'with the way in and the parking in front')]];
  if (role === 'branch' && rail === 'building') return [[L('ผูกวันเริ่มจ่ายค่าเช่ากับวันที่รถไฟเปิด', 'Start rent on the day the trains run'), L('มีวันยกเลิกถ้าไม่เปิดตามเป้าของหน่วยงาน', 'with a way out if the agency’s date passes')], [L('เริ่มดูรอบสถานีที่กำลังสร้าง', 'Look first around the stations being built'), L('ถามหน่วยงานว่าทางขึ้นลงอยู่ฝั่งไหน ก่อนเลือกห้อง', 'ask the agency which side the exits are on before choosing a unit')], [L('ร้านในเขตต้องถามก่อนว่าถูกเวนคืนไหม', 'For a unit inside the zone, ask whether it is to be taken'), L('ขอหนังสือยืนยันแนว แล้วเขียนเงื่อนไขเลิกสัญญาไว้', 'get the line confirmed in writing, and a way out in the lease')]];
  if (role === 'branch') {
    if (held) out.push([L('ขอหนังสือยืนยันแนวจากหน่วยงานก่อนเซ็น', 'Get the line confirmed in writing before signing'), L('เขียนในสัญญาว่าเลิกหรือลดค่าเช่าได้ ถ้าหน้าแปลงถูกเวนคืน', 'and let the lease end or the rent fall if the frontage is taken')]);
    if (state === 'building') out.push([L('ผูกวันเริ่มจ่ายค่าเช่ากับวันที่ถนนเปิด', 'Start rent on the day the road opens'), allow ? L(`มีวันยกเลิกถ้าถนนไม่เปิดภายใน ${dateText(allow.until)}`, `with a way out if it is not open by ${dateText(allow.until)}`) : L('มีวันยกเลิกถ้าถนนไม่เปิดตามเป้าของหน่วยงาน', 'with a way out if the agency’s date passes')]);
    if ((state === 'notyet' || state === 'partly') && plan) out.push([L('ยังไม่ต้องจองที่ดินเพราะถนนสายนี้', 'No need to hold land for this road yet'), L(`แผนวางงบไว้ปี ${plan.map(yearText).join('–')} กลับมาดูเมื่อแผนขยับ`, `the plan sets its budget in ${plan.join('–')}; return if that moves`)]);
    else if (state === 'notyet' || state === 'partly') out.push([L('จองเป็นสิทธิ์เช่าแทนการเช่าเต็ม', 'Take an option, not a full lease'), L('ตั้งราคาจากรถบนถนนวันนี้ แล้วกลับมาเมื่อเห็นงานก่อสร้าง', 'price it on today’s traffic, and return when building starts')]);
    if (coming && !held) out.push([L('เริ่มดูที่ดินรอบจุดที่แนวพบถนนใหญ่', 'Look first where the zone meets a busy road'), L('ถามหน่วยงานเรื่องทางแยก เกาะกลาง และทางเข้าออก', 'ask the agency about junctions, medians and access')]);
    if (state === 'open' || state === 'widen') out.push([L('ถามว่าหน้าแปลงเหลือระยะเท่าไรหลังทำถนน', 'Ask how much frontage is left after the works'), L('รวมทางเข้าออกและที่จอดหน้าร้าน', 'with the way in and the parking in front')]);
    if (!coming) out.push([L('ตั้งค่าเช่าจากรถที่นับได้วันนี้', 'Base the rent on today’s counts'), L('ใส่เงื่อนไขทบทวนค่าเช่า ถ้ารถต่ำกว่าช่วงที่คาดด้านบน', 'with a rent review if traffic falls below the range above')]);
    if (coming || nearby) out.push([L('สาขาเดิมบนถนนสายเก่า', 'Branches on the old road'), L('ดูว่าสายใหม่จะดึงรถไปไหม ก่อนต่อสัญญา', 'check whether the new road will draw their traffic before renewing')]);
  } else if (role === 'land') {
    out.push(outside ? undrawn : [L('ขอหนังสือยืนยันแนวจากหน่วยงาน', 'Get the line confirmed in writing by the agency'), L('เส้นบนหน้านี้เป็นเส้นร่าง ใช้แทนรังวัดไม่ได้', 'the line here is a draft and no survey')]);
    out.push([L('ตกลงในสัญญาว่าใครรับค่าทดแทน', 'Agree who receives compensation'), L('และคืนเงินอย่างไรถ้าบางส่วนถูกเวนคืนก่อนโอน', 'and how money returns if part is taken before transfer')]);
    if (rail === 'building') out.push([L('อย่าคิดราคาเหมือนรถไฟเปิดแล้ว', 'Do not price it as if the trains were running'), L('ใช้วันของหน่วยงานในการ์ดด้านล่าง', 'use the agency’s date in the card below')]);
    if (coming) out.push([L('อย่าคิดราคาเหมือนถนนเปิดแล้ว', 'Do not price it as if the road were open'), L('ใช้โอกาสและวันของหน่วยงานในการ์ดด้านบน', 'use the odds and the agency’s date above')]);
  } else if (role === 'bank') {
    if (outside) out.push([L('เก็บผลเช็กพร้อมวันที่ไว้ในแฟ้มหลักประกัน', 'Keep this check with its date in the collateral file'), L('ปุ่มคัดลอกสรุปอยู่ด้านล่าง', 'the summary can be copied below')], undrawn);
    else out.push([L('ให้ผู้ประเมินแยกส่วนที่อยู่ในเขตสำรวจ', 'Have the part inside the zone valued apart'), L('ตีมูลค่าทั้งกรณีเหลือเต็มแปลงและเหลือบางส่วน', 'with and without that part')], [L('ขอหนังสือยืนยันแนวก่อนอนุมัติวงเงิน', 'Get the line confirmed before approving'), L('เส้นบนหน้านี้เป็นเส้นร่าง', 'the line here is a draft')]);
    if (outside) return out;
    out.push([term === 'within' && end ? L(`ตั้งวันทวนหลักประกันก่อน ${dateText(end)}`, `Set a collateral review before ${dateText(end)}`) : L('ทวนซ้ำแม้ พ.ร.ฎ. ครบอายุแล้ว', 'Review again even after the term'), L('โครงการเดิมถูกประกาศซ้ำได้', 'the same project can be decreed again')]);
  } else {
    out.push([L('ตรวจรายชื่อแขวงหรือตำบลกับตัวบท', 'Check the subdistricts against the decree'), L('ก่อนตอบเจ้าของที่ดินในพื้นที่', 'before answering land owners')]);
    if (term === 'within' && end) out.push([L(`ตามกับหน่วยงานก่อน ${dateText(end)}`, `Follow up with the agency before ${dateText(end)}`), L('ถามว่าจะเวนคืนต่อ ประกาศซ้ำ หรือจบโครงการ', 'will it proceed, be decreed again, or end')]);
    if (coming) out.push([L('เตรียมทางเข้าออกและระบบระบายน้ำที่จุดพบถนนเดิม', 'Prepare access and drainage where it meets today’s roads'), L('ก่อนออกใบอนุญาตอาคารริมแนว', 'before permitting buildings along it')]);
  }
  return out;
}
const BEFORE = Object.freeze({
  branch: ['ก่อนเซ็นเช่า', 'Before you sign the lease'], land: ['ก่อนซื้อ', 'Before you buy'],
  bank: ['ก่อนรับเป็นหลักประกัน', 'Before you take it as collateral'], local: ['ก่อนตอบเจ้าของที่ดิน', 'Before you answer land owners'],
});
/** The suggestions of one reader, each a line of its own; the reason is one press away. */
export function checklistHtml(role, ctx) {
  const items = checklist(role, ctx);
  return `<section class="before-sign"><div class="section-heading"><h3>${esc(L(...BEFORE[role]))}</h3><span class="hint">${L('ข้อเสนอ', 'suggestions')}</span></div><ol class="sign-list">${items.map(([a, b]) => `<li><details><summary>${esc(a)}</summary><p>${esc(b)}</p></details></li>`).join('')}</ol></section>`;
}
/** What the suggestions for one decree rest on. */
export const decreeContext = (d, {row, ahead, today, rail = null}) => ({rail: rail?.state, state: roadState(row), end: d.end, term: d.term, allow: allowance(row?.project, ahead.contracts), plan: farPlan(row?.project, today)});

/** The plan's budget years when they begin too far on to act on now. */
const farPlan = (project, today) => (project?.plan && project.stage !== 'build' && project.plan[0] > Number(today.slice(0, 4)) + FAR_YEARS ? project.plan : null);
/** The look ahead of one decree. m: {row, ahead, today, highways, highwayMeta, people: [{name, data}], role, decreeOf} */
export function outlookHtml(d, m) {
  const {row, ahead, today, highways, highwayMeta, people = [], linkOf} = m, state = roadState(row), facts = [], due = dueText(row?.project, today), allow = allowance(row?.project, ahead.contracts), age = daysBetween(d.date, today) / 365.25;
  if (state) {
    // What the map shows; where the agency has opened the road already, its word is enough and the map may lag.
    const opened = row.project?.stage === 'opened', share = row.today === undefined || opened ? '' : L(`แผนที่มีถนนแล้ว ${num(Math.round(row.today * 100))}% ของแนว`, `The map shows a road on ${num(Math.round(row.today * 100))}% of its length`);
    const since = state === 'open' && row.first ? L(` เห็นครั้งแรกบนแผนที่ปี ${yearText(row.first)}`, `, first on the map of ${row.first}`) : '';
    facts.push([L('ถนนวันนี้', 'Road today'), `${state === 'unread' ? esc(row.stale ? L('เส้นนี้เคยแก้ให้ครบเขต รอวัดถนนตามแนวใหม่', 'This outline was completed by hand; the road along it waits to be measured again') : L('เส้นยังวางไม่แม่นพอจะวัดถนนตามแนว', 'The line is not placed well enough to measure')) : opened ? esc(L('หน่วยงานเปิดใช้แล้ว', 'Opened by the agency')) : `<p>${esc(share + since)}</p>`}${state === 'widen' || opened ? '' : seenHtml(row, ahead.meta, d.year)}`]);
  }
  if (m.rail) facts.push([L('รถไฟวันนี้', 'Railway today'), `<p>${esc(railText(m.rail))} <span class="hint">(${esc(L('เดโม Transit', 'Transit demo'))})</span></p>`]);
  if (row?.project) facts.push([L('หน่วยงานรายงาน', 'Agency reports'), `<p>${esc(L(row.project.th, row.project.en))} <span class="hint">(${esc(dateText(row.project.asOf))})</span></p>${row.project.sources.map(([th, en, url, date]) => link(url, `${L(th, en)} · ${dateText(date)}`)).join('<br>')}${progressHtml(row.project, allow, today)}`]);
  const chance = row?.project?.stage === 'stopped' ? '' : allow ? allowWhy(allow) : chanceText(state, ahead.open, age);
  if (due || chance) facts.push([L('น่าจะเมื่อไร', 'When'), `${due ? `<p>${esc(capital(due.note))} <strong>${esc(due.when)}</strong></p>` : ''}${allow ? `<p>${esc(L('เผื่อถึง', 'Allow until'))} <strong>${esc(dateText(allow.until))}</strong></p>` : ''}${chance ? `<p>${esc(chance)}</p>` : ''}`]);
  const link2 = linkOf?.(d) || {}, there = state === 'open' || m.rail?.state === 'open';
  const before = link2.prev ? L(`ต่อจากฉบับ ${dateText(link2.prev.date)}`, `follows the decree of ${dateText(link2.prev.date)}`) : '', after = link2.next ? L(`มีฉบับใหม่แล้ว ${dateText(link2.next.date)}`, `decreed again on ${dateText(link2.next.date)}`) : '';
  const go = x => (x ? `<button type="button" class="link-button" data-action="decree" data-id="${esc(x.id)}">` : '');
  if (before || after || !there) facts.push([L('ประกาศซ้ำ', 'Again'), `${before ? `<p>${go(link2.prev)}${esc(before)}</button></p>` : ''}${after ? `<p>${go(link2.next)}${esc(after)}</button></p>` : ''}${after || there ? '' : `<p>${esc(L(`อดีตประกาศซ้ำ ${num(ahead.renew.again)} จาก ${num(ahead.renew.decrees)} ฉบับใน ${ahead.renew.withinYears} ปี`, `In the past, ${num(ahead.renew.again)} of ${num(ahead.renew.decrees)} were decreed again within ${ahead.renew.withinYears} years`))}</p>`}`]);
  const roads = highways && row?.roads?.length ? roadsHtml(row.roads.map(([i, distance]) => [highways[i], distance]).filter(([h]) => h), {highways, meta: highwayMeta}) : '';
  return `<section class="outlook" aria-labelledby="outlook-title"><div class="section-heading"><h3 id="outlook-title">${L('ข้างหน้าเป็นอย่างไร', 'What lies ahead')}</h3>${state ? statePill(state) : m.rail ? railPill(m.rail) : ''}</div>
    <dl class="facts is-wide">${facts.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${b}</dd>`).join('')}</dl>
    ${roads ? `<h4 class="subhead">${L('รถบนทางหลวงรอบแนว', 'Traffic on the highways around it')}</h4>${roads}` : ''}
    ${people.length ? `<h4 class="subhead">${L('คนรอบแนวถึงปี 2573', 'People around it to 2030')}</h4><ul class="people">${people.map(p => peopleHtml(p.data, p.name)).join('')}</ul>` : ''}
    ${roads || people.length ? `<p class="hint">${esc(L('รถ: กรมทางหลวง จุดนับเดิมทุกปี ช่วงปีหน้ามาจากอดีต 8 ใน 10 จุด · คน: ทะเบียนราษฎร์ ไม่ใช่ผู้อยู่จริง', 'Traffic: Department of Highways, same point each year; the range held 8 in 10 points in the past · People: civil register, not residents counted on site'))}</p>` : ''}
    <button type="button" class="btn quiet" data-action="copy-summary">${L('คัดลอกสรุป', 'Copy a summary')}</button></section>`;
}

/* ---------- one point ---------- */

/** What the suggestions for a point rest on: the first zone with a road, and the roads on their way around it. */
const pointContext = ({result: r, rowOf, ahead, today}, lead) => { const project = lead && rowOf(lead.d)?.project; return {state: lead ? roadState(rowOf(lead.d)) : null, end: lead?.d.end, term: lead?.d.term, verdict: r.verdict, nearby: r.coming.length > 0, allow: allowance(project, ahead?.contracts), plan: farPlan(project, today)}; };

function verdictHtml(r, rowOf) {
  const z = r.zones[0], name = d => roadLabel({d, row: rowOf(d)});
  if (r.verdict === 'in') return [L('อยู่ในเขตสำรวจ', 'Inside a survey zone'), L(`ลึกเข้าไป ${metresText(z.edge)} จากขอบเส้นร่าง · เขตสำรวจยังไม่ใช่ที่ดินที่ถูกเวนคืน แนวจริงให้หน่วยงานยืนยัน`, `${metresText(z.edge)} in from the drafted edge · a survey zone is not land taken; the agency confirms the final line`), 'is-in'];
  if (r.verdict === 'edge') return [L('อยู่ริมเขต ยังตัดสินจากเส้นนี้ไม่ได้', 'At the edge: this line cannot settle it'), L(`ห่างเส้นร่าง ${metresText(z.edge)} แต่เส้นคลาดได้ราว ${metresText(z.margin)}`, `${metresText(z.edge)} from the drafted line, which may be off by about ${metresText(z.margin)}`), 'is-edge'];
  if (r.verdict === 'near') return [L(`อยู่นอกเขต ห่าง ${metresText(z.edge)}`, `Outside, ${metresText(z.edge)} away`), L(`ใกล้สุดคือ ${name(z.d)} · เส้นร่างคลาดได้ราว ${metresText(z.margin)}`, `Nearest: ${name(z.d)} · the drafted line may be off by about ${metresText(z.margin)}`), ''];
  return [L('ไม่พบเขตที่วาดแล้วในรัศมี 2 กม.', 'No drawn zone within 2 km'), L('ยังไม่ได้แปลว่าไม่มีเขต ดูฉบับที่ยังไม่มีเส้นด้านล่าง', 'That does not mean there is none: see the decrees without a line'), ''];
}
/** m: {result, rowOf, ahead, highways, highwayMeta, districtMeta, people, role, today, loading, limits} */
export function renderPoint(m) {
  const {result: r, rowOf, role, highways, highwayMeta, districtMeta, people, loading} = m;
  const [title, sub, tone] = verdictHtml(r, rowOf), place = r.district ? L(`${r.district.province === 'BKK' ? 'เขต' : 'อ.'}${r.district.name.replace(/^เขต/, '')} ${provinceName(r.district.province)}`, `${r.district.nameEn}, ${provinceName(r.district.province)}`) : '';
  const lead = r.zones.find(z => roadState(rowOf(z.d))) || r.zones[0];
  const zones = r.zones.slice(0, 5).map(z => { const s = roadState(rowOf(z.d)); return `<li><button type="button" class="decree-row" data-action="decree" data-id="${esc(z.d.id)}">${kindSwatch(z.d.kind)}<span class="decree-name">${roadLabelHtml({d: z.d, row: rowOf(z.d)})}<small>${esc([dateText(z.d.date), z.d.end ? `${termName(z.d.term)} ${dateText(z.d.end)}` : termName(z.d.term), s ? stateName(s) : ''].filter(Boolean).join(' · '))}</small></span><span class="decree-value"><b>${esc(z.verdict === 'in' ? L('ในเขต', 'inside') : z.verdict === 'edge' ? L('ริมเขต', 'at edge') : metresText(z.edge))}</b></span></button></li>`; }).join('');
  const undrawn = r.undrawn.slice(0, 5).map(d => `<li><button type="button" class="decree-row" data-action="decree" data-id="${esc(d.id)}">${kindSwatch(d.kind)}<span class="decree-name">${decreeHtml(d)}<small>${esc(`${dateText(d.date)} · ${termName(d.term)}`)}</small></span><span class="decree-value"></span></button></li>`).join('');
  const without = districtMeta ? districtMeta.decrees - districtMeta.decreesWithDistrict : 0;
  return `<article class="decree point"><header class="detail-head"><div class="queue"><button type="button" class="btn quiet back" data-action="clear-point">${L('ภาพรวม', 'Overview')}</button></div>
      <p class="kind-line"><i class="point-mark" aria-hidden="true"></i><span class="data-number">${esc(pointText(r.point))}</span>${place ? `<span>${esc(place)}</span>` : ''}</p>
      <div class="verdict ${tone}"><h2>${esc(title)}</h2><p>${esc(sub)}</p></div></header>
    ${checklistHtml(role, pointContext(m, lead))}
    ${zones ? `<section class="panel-section"><div class="section-heading"><h3>${L('เขตที่เกี่ยวกับจุดนี้', 'Zones at or near this point')}</h3><span class="hint">${esc(L('รัศมี 2 กม.', 'within 2 km'))}</span></div><ol class="decree-list">${zones}</ol></section>` : ''}
    <section class="panel-section"><div class="section-heading"><h3>${L('ฉบับที่ยังไม่มีเส้นในอำเภอนี้', 'Decrees here without a line')}</h3><span class="hint">${loading ? '' : esc(L(`${num(r.undrawn.length)} ฉบับ`, num(r.undrawn.length)))}</span></div>
      ${loading ? `<p class="subtle">${L('กำลังอ่านรายอำเภอ', 'Reading the district')}</p>` : undrawn ? `<ol class="decree-list">${undrawn}</ol>${r.undrawn.length > 5 ? `<p class="hint">${esc(L(`อีก ${num(r.undrawn.length - 5)} ฉบับ ค้นด้วยชื่ออำเภอ`, `${num(r.undrawn.length - 5)} more: search the district’s name`))}</p>` : ''}` : `<p class="subtle">${esc(L('ไม่พบฉบับที่ระบุอำเภอนี้นอกจากที่มีเส้นแล้ว', 'None found that names this district, apart from those drawn'))}</p>`}
      ${without ? `<p class="hint">${esc(L(`ทั้งประเทศมีอีก ${num(without)} ฉบับที่ชุดข้อมูลยังไม่รู้อำเภอ ให้ถามหน่วยงานก่อนเซ็น`, `Another ${num(without)} decrees in the country have no district in the data yet; ask the agency before signing`))}</p>` : ''}</section>
    ${r.coming.length ? `<section class="panel-section"><div class="section-heading"><h3>${L('ถนนใหม่ที่กำลังมาในรัศมี 10 กม.', 'New roads on the way within 10 km')}</h3><span class="hint">${esc(L(`${num(r.coming.length)} สาย`, num(r.coming.length)))}</span></div><ol class="decree-list">${r.coming.slice(0, 4).map(x => comingRow(x, {today: m.today, away: metresText(x.distance)})).join('')}</ol></section>` : ''}
    ${r.roads.length ? `<section class="panel-section"><div class="section-heading"><h3>${L('ทางหลวงที่นับรถใกล้จุดนี้', 'Counted highways nearby')}</h3><span class="hint">${esc(L('รัศมี 5 กม.', 'within 5 km'))}</span></div>${roadsHtml(r.roads.map(x => [x.h, Math.round(x.distance)]), {highways, meta: highwayMeta, touch: false})}</section>` : ''}
    ${people ? `<section class="panel-section"><h3>${L('คนในอำเภอถึงปี 2573', 'People in the district to 2030')}</h3><ul class="people">${peopleHtml(people, place)}</ul><p class="hint">${esc(L('ทะเบียนราษฎร์ ไม่ใช่ผู้อยู่จริง', 'Civil register, not residents counted on site'))}</p></section>` : ''}
    <button type="button" class="btn quiet" data-action="copy-summary">${L('คัดลอกสรุป', 'Copy a summary')}</button>
    ${m.limits || ''}</article>`;
}

/* ---------- a summary to paste into a chat or a memo ---------- */

const roadLines = (roads, meta) => roads.map(([h, distance]) => { const r = countAhead(h, meta.change, 3), y = meta.years[meta.years.length - 1]; return `- ${roadName(h)} ${h.name}${distance ? ` (${metresText(distance)})` : ''}: ${num(h.last)} ${perDay} ${yearText(y)} · ${L('ปี', '')} ${yearText(y + 3)} ${num(round3(r.low))}–${num(round3(r.high))}`; });
export function decreeSummary(d, m, url) {
  const {row, ahead, today, highways, highwayMeta, role} = m, state = roadState(row), due = dueText(row?.project, today), allow = allowance(row?.project, ahead.contracts), out = [`CityMETER · Land Expropriation`, d.name, [d.provinces.map(provinceName).join(' · '), L(`ประกาศ ${dateText(d.date)}`, `published ${dateText(d.date)}`), d.end ? `${termName(d.term)} ${dateText(d.end)}` : termName(d.term)].join(' · ')];
  if (state) out.push(`${L('ถนนวันนี้', 'Road today')}: ${stateName(state)}${row.today === undefined || row.project?.stage === 'opened' ? '' : ` · ${L(`แผนที่มีถนนแล้ว ${num(Math.round(row.today * 100))}% ของแนว`, `the map shows a road on ${num(Math.round(row.today * 100))}% of it`)}`}`);
  if (row?.project) out.push(`${L('หน่วยงานรายงาน', 'Agency reports')}: ${L(row.project.th, row.project.en)} (${dateText(row.project.asOf)})`);
  if (m.rail) out.push(`${L('รถไฟวันนี้', 'Railway today')}: ${railText(m.rail)}`);
  if (due) out.push(capital(due.text));
  if (allow) out.push(capital(allowText(allow)));
  const c = row?.project?.stage === 'stopped' ? '' : allow ? allowWhy(allow) : chanceText(state, ahead.open, daysBetween(d.date, today) / 365.25);
  if (c) out.push(c);
  if (highways && row?.roads?.length) out.push(L('ถนนใหญ่ที่แนวนี้พบ', 'Busy roads it meets'), ...roadLines(row.roads.filter(r => r[1] === 0).map(([i, x]) => [highways[i], x]).filter(([h]) => h), highwayMeta));
  out.push(...(m.who || []), L(...BEFORE[role]), ...checklist(role, {rail: m.rail?.state, state, end: d.end, term: d.term, allow, plan: farPlan(row?.project, today)}).map(([a, b]) => `- ${a} ${b}`));
  out.push(L('เส้นเป็นเส้นร่าง ไม่ใช่แนวเขตตามกฎหมาย ยืนยันกับหน่วยงานก่อนตัดสินใจ', 'The line is a draft, not the legal boundary; confirm with the agency before deciding'), `${L('ข้อมูล ณ', 'As of')} ${dateText(today)} · ${url}`);
  return out.join('\n');
}
export function pointSummary(m, url) {
  const {result: r, today, highwayMeta, role, rowOf} = m, [title, sub] = verdictHtml(r, rowOf), lead = r.zones.find(z => roadState(rowOf(z.d))) || r.zones[0], out = ['CityMETER · Land Expropriation', `${L('จุดที่เช็ก', 'Point checked')}: ${pointText(r.point)}${r.district ? ` · ${EN ? r.district.nameEn : r.district.name} ${provinceName(r.district.province)}` : ''}`, `${title} · ${sub}`];
  for (const z of r.zones.slice(0, 3)) out.push(`- ${roadLabel({d: z.d, row: rowOf(z.d)})} · ${dateText(z.d.date)} · ${z.verdict === 'in' ? L('ในเขต', 'inside') : metresText(z.edge)}`);
  if (r.undrawn.length) out.push(L(`ในอำเภอนี้ยังมี ${num(r.undrawn.length)} ฉบับที่ไม่มีเส้น`, `${num(r.undrawn.length)} ${plural(r.undrawn.length, 'decree', 'decrees')} of this district have no line`));
  if (r.coming.length) out.push(L('ถนนใหม่ที่กำลังมาในรัศมี 10 กม.', 'New roads on the way within 10 km'), ...r.coming.slice(0, 4).map(x => ['- ' + roadLabel(x), metresText(x.distance), stateName(x.state), dueText(x.project, today)?.text, allowText(x.allow)].filter(Boolean).join(' · ')));
  if (r.roads.length) out.push(L('ทางหลวงใกล้จุดนี้', 'Highways nearby'), ...roadLines(r.roads.map(x => [x.h, Math.round(x.distance)]), highwayMeta));
  out.push(L(...BEFORE[role]), ...checklist(role, pointContext(m, lead)).map(([a, b]) => `- ${a} ${b}`));
  out.push(L('เส้นเป็นเส้นร่าง ไม่ใช่แนวเขตตามกฎหมาย ยืนยันกับหน่วยงานก่อนตัดสินใจ', 'The line is a draft, not the legal boundary; confirm with the agency before deciding'), `${L('ข้อมูล ณ', 'As of')} ${dateText(today)} · ${url}`);
  return out.join('\n');
}
