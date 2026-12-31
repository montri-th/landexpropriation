/**
 * Reading panel views as HTML strings. Pure: no DOM access, no map.
 *
 * Every control carries data-action (and data-id); js/app.js binds one delegated click handler. Actions: decree ·
 * province · kind · term · method · back · prev · next · version · sheet · toggle-map · toggle-roads · toggle-places ·
 * open-chart · open-table · clear-filter.
 *
 * The overview opens on what the reader's role needs first, and each role has a finding and a list of its own (js/topics.js):
 * the roads that are coming for whoever opens branches, the terms still running for whoever buys land, what may come back for
 * a lender, the districts named for whoever answers for one. An open decree begins with that reader's suggestions. How well
 * the lines are placed folds away below.
 *
 * Copy: short, Thai first, in words a non-technical reader uses. A survey zone (เขตสำรวจ) is never called the land that was
 * expropriated, a drafted line is never called the legal boundary, and a term that has run out is a date, not a status.
 * A value comes with its unit, its date and its source, or not at all; a missing one says so in words.
 */
import {L, esc, num, dec, dateText, provinceName, metresText, methodName, termName, termSentence, TERM_TONE, kindSwatch, nameHtml, decreeHtml, decreeTitle, link, plural} from './words.js';
import {readColor} from './scales.js';
import {daysBetween, heading, versionOf, reachOf, distanceOf, LOOK_M, REACH_M} from './model.js';
import {leadHtml, comingSection, workSection, yearsSection, bypassSection, renewText, outlookHtml, checklistHtml, decreeContext} from './ahead-panel.js';
import {bankLead, localLead, districtSection, zonesByWho, pastSection, stationSection, whoHtml, gainHtml, doneHtml} from './impact-panel.js';
import {lineMargin} from './ahead.js';

const readChip = m => { const c = readColor(m); return c ? `<i class="read-chip" style="background:${c.fill}" aria-hidden="true"></i>` : '<i class="read-chip is-none" aria-hidden="true"></i>'; };
export const termPill = d => `<span class="status-pill tone-${TERM_TONE[d.term]}">${esc(termName(d.term))}</span>`;
const kindName = (id, kinds) => { const k = kinds.get(id); return k ? L(k.th, k.en) : ''; };
const agencyName = (id, agencies) => { const a = agencies.get(id); return a ? L(a.th, a.en) : ''; };
/** The page of the gazette PDF a line was read from (its first map page). */
/** The page of the gazette's file that holds the map: of its first sheet, or the one read when the line has no sheet here. */
export const mapPage = line => line?.sheets?.[0]?.page || (line && /^\d+$/.test(line.pdf || '') ? Number(line.pdf) : 0);
export const pdfHref = (d, line) => (d.pdf ? `${d.pdf}${mapPage(line) ? `#page=${mapPage(line)}` : ''}` : '');

/* ---------- overview ---------- */

function firstFinding({finding, total, today, filtered, place, short, role, ahead, coming = [], highways, topic = null, impact = null}) {
  if (!total) return `<section class="aha"><h2>${esc(L('ค้นไม่พบเอกสารตามเงื่อนไขนี้ในชุดข้อมูลที่ตรวจได้', 'No document in this data matches the filter'))}</h2>
    <div class="aha-actions"><button type="button" class="btn" data-action="clear-filter" data-id="all">${L('ล้างตัวกรอง', 'Clear the filter')}</button></div></section>`;
  // The reader asked for the lines that fall short: that is the finding of this view, not the terms.
  if (short.only) return `<section class="aha"><p class="eyebrow">${L('ในมุมมองนี้', 'IN THIS VIEW')}</p>
    <h2><span class="aha-number data-number">${num(short.count)}</span><span class="aha-headline">${esc(L(`พ.ร.ฎ. ที่เส้นยังไปไม่ถึงแขวงหรือตำบลที่ระบุครบ`, `${plural(short.count, 'decree', 'decrees')} whose line misses a subdistrict it names`))}</span></h2>
    <p class="aha-copy">${esc(L('เส้นอาจลอกมาไม่ครบหรือวางผิดที่ เปิดทีละฉบับเพื่อดูกรอบที่ขาด', 'The line may be traced only in part, or placed elsewhere. Open one to see the frames it misses.'))}</p></section>`;
  if (role === 'branch' && ahead && coming.length) return leadHtml({ahead, list: coming, place, filtered, highways});
  if (role === 'bank' && ahead && topic) return bankLead({topic, ahead, impact, place, today});
  if (role === 'local' && topic) return localLead({topic, impact, place, today});
  const where = place ? L(`ใน${place}`, `in ${place}`) : filtered ? L('ในตัวกรองนี้', 'in this filter') : '';
  if (!finding.count) return `<section class="aha"><p class="eyebrow">${L('ในมุมมองนี้', 'IN THIS VIEW')}</p>
    <h2><span class="aha-number data-number">${num(total)}</span><span class="aha-headline">${esc(L(`พ.ร.ฎ. ที่พบ${where}`, `${plural(total, 'decree', 'decrees')} found ${where}`))}</span></h2>
    <p class="aha-copy">${esc(L('ไม่พบฉบับที่ยังไม่ครบอายุในชุดข้อมูล ซึ่งไม่ได้ยืนยันว่าไม่มีเขตสำรวจ ให้ตรวจกับหน่วยงานก่อนตัดสินใจ', 'No decree here is still within its term in the data. That does not confirm there is no survey zone; ask the agency before deciding.'))}</p></section>`;
  const n = finding.next, days = daysBetween(today, n.end);
  const spread = !place && finding.provinces > 1 && finding.top ? L(`อยู่ใน ${num(finding.provinces)} จังหวัด มากที่สุดที่${provinceName(finding.top.code)} ${num(finding.top.count)} ฉบับ`, `in ${num(finding.provinces)} provinces, most in ${provinceName(finding.top.code)} (${num(finding.top.count)})`) : '';
  return `<section class="aha"><p class="eyebrow">${L('ข้อค้นพบแรก', 'FIRST FINDING')}</p>
    <h2><span class="aha-number data-number">${num(finding.count)}</span><span class="aha-headline">${esc(L(`พ.ร.ฎ. เวนคืนที่ยังไม่ครบอายุ${where} ณ ${dateText(today)}`, `expropriation ${plural(finding.count, 'decree', 'decrees')} still within term ${where} on ${dateText(today)}`))}</span></h2>
    <p class="aha-copy">${spread ? `${esc(spread)} · ` : ''}${esc(L('ครบอายุเร็วที่สุด', 'next to end'))} <strong>${decreeHtml(n)}</strong> ${esc(L(`${dateText(n.end)} (อีก ${num(days)} วัน)`, `${dateText(n.end)} (${num(days)} ${plural(days, 'day', 'days')} left)`))}</p>
    ${ahead ? `<p class="aha-secondary">${esc(L('ครบอายุไม่ได้แปลว่าจบ', 'The end of a term is not the end of a project'))} · ${esc(renewText(ahead.renew))}</p>` : ''}
    <div class="aha-actions"><button type="button" class="btn primary" data-action="decree" data-id="${esc(n.id)}">${L('ดูฉบับนี้บนแผนที่', 'Show it on the map')}</button><button type="button" class="btn quiet" data-action="open-chart" data-id="due">${L('ดูวันครบอายุทุกฉบับ', 'All end dates')}</button></div></section>`;
}

const decreeRow = (d, line, {value = '', chip = '', sub = ''} = {}) => `<li><button type="button" class="decree-row" data-action="decree" data-id="${esc(d.id)}">${kindSwatch(d.kind)}<span class="decree-name">${decreeHtml(d)}<small>${esc(sub)}</small></span><span class="decree-value">${chip}${value}</span></button></li>`;

function dueSection({finding, today}) {
  if (finding.count < 2) return '';
  const rows = finding.within.slice(0, 5);
  return `<section class="panel-section" aria-labelledby="due-title"><div class="section-heading"><h3 id="due-title">${L('ครบอายุเร็วที่สุด', 'Terms ending next')}</h3><span class="hint">${esc(dateText(today))}</span></div>
    <ol class="decree-list">${rows.map(d => decreeRow(d, null, {sub: d.provinces.map(provinceName).join(' · '), value: `<b>${esc(dateText(d.end))}</b><small>${esc(L(`อีก ${num(daysBetween(today, d.end))} วัน`, `${num(daysBetween(today, d.end))} ${plural(daysBetween(today, d.end), 'day', 'days')}`))}</small>`})).join('')}</ol>
    ${finding.count > rows.length ? `<button type="button" class="btn quiet" data-action="term" data-id="within">${esc(L(`ดูเฉพาะ ${num(finding.count)} ฉบับที่ยังไม่ครบอายุ`, `Show only the ${num(finding.count)} within their term`))}</button>` : ''}</section>`;
}

/** The lines that miss a subdistrict their decree names, when the reader asked for them. */
const shortSection = ({short}) => (short.only && short.count ? `<section class="panel-section" aria-labelledby="short-title"><div class="section-heading"><h3 id="short-title">${L('เส้นที่ยังไม่ครบ', 'Lines that fall short')}</h3><span class="hint">${L('ถึงแล้ว / ที่ระบุ', 'reached / named')}</span></div>
  <ol class="decree-list">${short.list.map(({d, line, named, reached}) => decreeRow(d, line, {sub: d.provinces.map(provinceName).join(' · '), value: `<b class="data-number">${num(reached)}/${num(named)}</b>`})).join('')}</ol></section>` : '');

function checkSection({yard, far, short}) {
  const g = yard.grid, a = yard.aligned, b = yard.bearing, w = yard.match;
  const rows = [['grid', g.median, g.over100, g.read], ['aligned', a.median, a.over100, a.tested], ['roads', yard.points.median, yard.points.over100, yard.points.read], ['bearing', b.median, b.over100, b.read], ...(w ? [['match', w.median, w.over100, w.read]] : []), ['agency', yard.agency.median, yard.agency.over100, yard.agency.read]];
  return `<section class="panel-section" aria-labelledby="check-title"><div class="section-heading"><h3 id="check-title">${L('เส้นร่างวางตรงแค่ไหน', 'How well the drafts are placed')}</h3><span class="hint">${L(`ค่ากลาง · เกิน ${LOOK_M} ม.`, `median · over ${LOOK_M} m`)}</span></div>
    <ul class="method-list">${rows.map(([k, m, over, n]) => `<li>${readChip(m)}<span>${esc(methodName(k))}</span><b class="data-number">${esc(metresText(m))}</b><b class="data-number is-second">${num(Math.round((over / n) * 100))}%</b></li>`).join('')}</ul>
    <p class="subtle">${esc(L(`แผนที่ที่วางด้วยตารางพิกัดที่พิมพ์ห่างถนนเกิน ${LOOK_M} ม. ${num(g.over100)} จาก ${num(g.read)} แผ่น เมื่อจัดทั้งแผ่นตามถนนแล้ว ${num(a.tested)} แผ่นที่ทดสอบไม่เกิน ${LOOK_M} ม.`, `${num(g.over100)} of ${num(g.read)} sheets placed by their printed grid sit over ${LOOK_M} m from the roads. After aligning the whole sheet to the roads, none of the ${num(a.tested)} sheets tested does.`))}</p>
    <p class="subtle">${esc(L(`แผนที่เก่าที่ไม่มีตารางพิกัดใช้ทิศของถนนทั้งแผ่นแทน ทดลอง ${num(b.tried)} ฉบับ วางได้ ${num(b.decrees)} ฉบับ`, `Old maps without a grid are placed by the directions of their roads instead: ${num(b.decrees)} of the ${num(b.tried)} tried`))}</p>
    ${w ? `<p class="subtle">${esc(L(`${num(w.decrees)} ฉบับที่เพิ่มล่าสุดใช้หลักฐานอย่างน้อยสองทางที่ชี้ที่เดียวกัน ยังไม่ได้นำแผนที่ต้นฉบับมาซ้อน`, `The ${num(w.decrees)} added last rest on at least two kinds of evidence that agree; their printed maps are not laid on the page yet`))}</p>` : ''}
    <button type="button" class="btn quiet" data-action="open-chart" data-id="method">${L('เทียบวิธีวางเส้นทุกแผ่น', 'Compare every sheet')}</button>
    ${short.checked && !short.only ? `<h4 class="subhead">${L('เส้นครอบคลุมพื้นที่ที่ พ.ร.ฎ. ระบุแค่ไหน', 'Do the lines cover the places named')}</h4>
    <div class="cover-track" role="img" aria-label="${esc(L(`ไปถึงทุกแห่ง ${num(short.checked - short.count)} จาก ${num(short.checked)} ฉบับ`, `${num(short.checked - short.count)} of ${num(short.checked)} reach every place`))}"><i style="width:${(((short.checked - short.count) / short.checked) * 100).toFixed(1)}%"></i></div>
    <p class="subtle">${esc(L(`ไปถึงแขวงหรือตำบลที่ระบุครบ ${num(short.checked - short.count)} จาก ${num(short.checked)} ฉบับที่ตรวจได้`, `${num(short.checked - short.count)} of ${num(short.checked)} lines that can be checked reach every subdistrict their decree names`))}</p>
    ${short.count ? `<button type="button" class="btn quiet" data-action="method" data-id="short">${esc(L(`ดู ${num(short.count)} ฉบับที่เส้นยังไม่ครบ`, `See the ${num(short.count)} that fall short`))}</button>` : ''}` : ''}
    ${far.length ? `<h4 class="subhead">${L('เส้นที่ควรตรวจก่อน', 'Look at these first')}</h4><ol class="decree-list">${far.slice(0, 5).map(({d, line}) => decreeRow(d, line, {sub: d.provinces.map(provinceName).join(' · '), chip: readChip(line.off), value: `<b class="data-number">${esc(metresText(line.off))}</b>`})).join('')}</ol>
    <button type="button" class="btn quiet" data-action="open-table" data-id="far">${L('เรียงทุกเส้นตามระยะห่าง', 'Every line by distance')}</button>` : ''}</section>`;
}

function coverageSection({total, drawn}) {
  const share = total ? (drawn / total) * 100 : 0;
  return `<section class="panel-section" aria-labelledby="cover-title"><div class="section-heading"><h3 id="cover-title">${L('มีเส้นบนแผนที่แล้ว', 'Drawn on the map so far')}</h3><span class="hint"><b class="data-number">${num(drawn)}</b> ${L('จาก', 'of')} <b class="data-number">${num(total)}</b> ${L('ฉบับ', 'decrees')}</span></div>
    <div class="cover-track" role="img" aria-label="${esc(L(`${num(drawn)} จาก ${num(total)} ฉบับ`, `${num(drawn)} of ${num(total)} decrees`))}"><i style="width:${share.toFixed(1)}%"></i></div>
    <p class="hint">${esc(L('ฉบับที่ยังไม่มีเส้น เปิดดูรายการและต้นฉบับได้จากตาราง', 'Decrees without a line are in the table with their gazette document'))}</p>
    <button type="button" class="btn quiet" data-action="open-table" data-id="date">${esc(L(`เปิดตาราง ${num(total)} ฉบับ`, `Open the table of ${num(total)}`))}</button></section>`;
}

const kindSection = ({kinds, kindCounts, selectedKind}) => `<section class="panel-section" aria-labelledby="kind-title"><div class="section-heading"><h3 id="kind-title">${L('ทำโครงการอะไร', 'What the land is for')}</h3><span class="hint">${L('ฉบับ · เส้น', 'decrees · lines')}</span></div>
  <ul class="kind-list">${[...kinds.values()].filter(k => kindCounts.get(k.id)?.n).map(k => { const c = kindCounts.get(k.id); return `<li><button type="button" class="kind-row" data-action="kind" data-id="${esc(k.id)}" aria-pressed="${selectedKind === k.id}">${kindSwatch(k.id)}<span>${esc(L(k.th, k.en))}</span><b class="data-number">${num(c.n)}</b><b class="data-number is-second">${num(c.lines)}</b></button></li>`; }).join('')}</ul></section>`;

const provinceSection = ({provinces, selectedProvince}) => (provinces.length > 1 && !selectedProvince ? `<section class="panel-section" aria-labelledby="prov-title"><div class="section-heading"><h3 id="prov-title">${L('จังหวัดที่ถูกระบุมากที่สุด', 'Provinces named most')}</h3><span class="hint">${L('ฉบับ', 'decrees')}</span></div>
  <ul class="kind-list">${provinces.slice(0, 6).map(p => `<li><button type="button" class="kind-row" data-action="province" data-id="${esc(p.code)}"><i class="province-frame" aria-hidden="true"></i><span>${esc(provinceName(p.code))}</span><b class="data-number">${num(p.count)}</b></button></li>`).join('')}</ul>
  <button type="button" class="btn quiet" data-action="open-chart" data-id="province">${L('ดูทุกจังหวัด', 'Every province')}</button></section>` : '');

export function sourcesHtml(meta, ahead = null, impact = null) {
  const more = [...(ahead ? [...ahead.meta.sources, ahead.traffic.source, ahead.contracts?.source].filter(Boolean).map(s => ({...s, use: s.license || '', useEn: s.license || ''})) : []), ...(impact?.meta.sources || [])];
  return `<details class="sources"><summary>${L('แหล่งข้อมูลและวันที่', 'Sources and dates')}</summary><ul>${[...meta.sources, ...more].map(s => `<li>${(s.url && link(s.url, L(s.th, s.en))) || esc(L(s.th, s.en))} <small>${esc(`${s.useEn ? L(s.use, s.useEn) : L(s.use, '')} · ${L('ตรวจ', 'checked')} ${dateText(s.checked)}`.replace(/^ · /, ''))}</small></li>`).join('')}</ul></details>`;
}
export const limitsHtml = () => `<p class="limits">${esc(L('เส้นบนแผนที่ถอดจากภาพแผนที่ท้าย พ.ร.ฎ. เพื่อให้ตรวจ ไม่ใช่แนวเขตตามกฎหมาย และเขตสำรวจไม่ใช่ที่ดินที่ถูกเวนคืนจริง ให้ยืนยันกับหน่วยงานก่อนตัดสินใจเรื่องที่ดิน', 'Lines were read from the maps annexed to the decrees, for checking. They are not the legal boundary, and a survey zone is not the land actually taken. Confirm with the agency before deciding about land.'))}</p>`;

/** m: {finding, total, drawn, today, filtered, place, yard, scope, far, short: {only, checked, count, list}, kinds, kindCounts, selectedKind, provinces, selectedProvince, meta, role, ahead, coming, highways, topic, impact, sort, rowOf} */
export function renderOverview(m) {
  if (!m.total) return firstFinding(m);
  const coming = m.ahead ? comingSection({list: m.coming, highways: m.highways, today: m.today}) : '', years = m.ahead ? yearsSection(m.ahead) : '', work = m.ahead ? workSection(m.ahead.contracts) : '', bypass = m.ahead ? bypassSection(m.ahead.cases, m.ahead.traffic.years) : '', due = dueSection(m);
  const who = zonesByWho(m), named = m.role === 'local' && m.topic ? districtSection(m) : '';
  const first = m.short.only ? shortSection(m) + due : {branch: coming + stationSection(m) + pastSection(m.impact) + work + bypass + years + due, land: who + due + coming + work, bank: who + due, local: named + who + due}[m.role] ?? due + coming;
  return firstFinding(m) + first + kindSection(m) + provinceSection(m) + coverageSection(m)
    + `<details class="fold"${m.short.only ? ' open' : ''}><summary>${L('เส้นบนแผนที่แม่นแค่ไหน', 'How accurate the lines are')}</summary>${checkSection(m)}</details>` + limitsHtml() + sourcesHtml(m.meta, m.ahead, m.impact);
}

/* ---------- one decree ---------- */

function placesHtml(d) {
  const parts = d.provinces.map(code => {
    const list = d.places?.[code] || [];
    const isBkk = code === 'BKK', dp = isBkk ? 'เขต' : 'อ.', sp = isBkk ? 'แขวง' : 'ต.';
    const inner = list.map(([district, subs]) => `${dp}${district}${subs?.length ? ` (${subs.map(s => sp + s).join(' ')})` : ''}`).join(' · ');
    return `<li><button type="button" class="link-button" data-action="province" data-id="${esc(code)}">${esc(provinceName(code))}</button>${inner ? `<span${L('', ' lang="th" translate="no"')}>${esc(inner)}</span>` : ''}</li>`;
  });
  return parts.length ? `<ul class="place-list">${parts.join('')}</ul>` : esc(L('ชื่อฉบับไม่ระบุจังหวัด', 'The title names no province'));
}

/** What the reading of one sheet says, in one sentence; `aligned` = the line shown is the one moved onto the roads. */
export function readingSentence(sheet, aligned = false) {
  if (!Number.isFinite(sheet.read)) return L('แผ่นนี้มีถนนบนแผนที่น้อยเกินไป จึงยังวัดระยะห่างไม่ได้', 'Too few roads on this sheet to measure how far off it sits');
  if (sheet.read < 15) return L(`แผนที่วางตรงกับถนนจริง (ห่าง ${metresText(sheet.read)})`, `The map lies on today’s roads (${metresText(sheet.read)} off)`);
  const h = heading(sheet.east, sheet.north), m = metresText(sheet.read);
  return aligned ? L(`ร่างเดิมเลื่อนไปทาง${h.th} ${m} จากถนนจริง เส้นทึบคือหลังจัดตามถนนแล้ว`, `The draft sat ${m} ${h.en} of today’s roads; the solid line is after aligning`)
    : L(`แผนที่เลื่อนไปทาง${h.th} ${m} จากถนนจริง`, `The map sits ${m} ${h.en} of today’s roads`);
}

/** What a decree calls its smallest areas: แขวง in Bangkok, ตำบล elsewhere. */
const unitWord = provinces => (provinces.every(p => p === 'BKK') ? 'แขวง' : provinces.includes('BKK') ? 'แขวงและตำบล' : 'ตำบล');
/** The subdistricts the decree names: one mark each, filled when the line reaches it, and the missed ones by name. */
function reachHtml(d, line, v, {places, placesOn}) {
  const r = reachOf(line, v);
  if (!r) return '';
  const far = (places || []).filter(p => distanceOf(p, v) > REACH_M).sort((a, b) => distanceOf(b, v) - distanceOf(a, v));
  return `<div class="reach"><div class="section-heading"><h4 class="subhead">${esc(L(`${unitWord(d.provinces)}ที่ พ.ร.ฎ. ระบุ`, 'Subdistricts the decree names'))}</h4><span class="hint">${esc(L('เส้นไปถึง', 'reached by the line'))} <b class="data-number">${num(r.reached)}/${num(r.named)}</b></span></div>
    <span class="reach-marks" aria-hidden="true">${Array.from({length: r.named}, (_, i) => `<i${i < r.reached ? '' : ' class="is-missed"'}></i>`).join('')}</span>
    ${r.reached < r.named ? `<p>${esc(L('เส้นยังไม่ถึง', 'Not reached:'))} ${far.length ? nameHtml(far.map(p => p.name).join(' · '), 'strong') : esc(L(`${num(r.named - r.reached)} แห่ง`, num(r.named - r.reached)))}</p>` : ''}
    <button type="button" class="btn quiet" data-action="toggle-places" aria-pressed="${Boolean(placesOn)}">${placesOn ? L('ซ่อนกรอบบนแผนที่', 'Hide their frames') : L('ดูกรอบบนแผนที่', 'Show their frames on the map')}</button></div>`;
}

/** A line placed by the directions of the roads: how far today's road in the zone sits from its middle, before and after that road helped. */
export function zoneSentence(line) {
  if (Number.isFinite(line.zone.margin)) return L(`เขตกว้าง ถนนที่ผ่านจึงบอกความคลาดไม่ได้ ใช้ขนาดจุดบนแผนที่ต้นฉบับแทน ราว ${metresText(line.zone.margin)}`, `A wide zone: a road in it cannot tell how far off the line is, so the size of a dot on the printed map is used, about ${metresText(line.zone.margin)}`);
  if (!Number.isFinite(line.read)) return L('ยังไม่มีถนนปัจจุบันวิ่งไปตามเขตนี้ จึงยังวัดระยะห่างไม่ได้', 'No road of today runs along this zone yet, so the distance cannot be measured');
  const was = metresText(line.read);
  return line.zone.used ? L(`ถนนปัจจุบันวิ่งไปตามเขต ห่างกึ่งกลางเขต ${metresText(line.zone.after)} (ห่าง ${was} ก่อนใช้ถนนนี้ช่วยจัด)`, `Today’s road runs along the zone, ${metresText(line.zone.after)} from its middle (${was} before that road helped the fit)`)
    : L(`ถนนปัจจุบันวิ่งไปตามเขต ห่างกึ่งกลางเขต ${was} โดยไม่ได้ใช้ถนนนี้ตอนวาง`, `Today’s road runs along the zone, ${was} from its middle, and was not used to place it`);
}
/** Who accepted the place of such a line. */
const acceptedBy = z => ({program: L(`โปรแกรมรับเอง ตรงกับถนนมากกว่าจุดรองลงมา ${dec(z.lead)} เท่า`, `The program: ${dec(z.lead)} times the match of the next best place`),
  eye: L('โปรแกรมเสนอ แล้วยืนยันด้วยตา', 'Proposed by the program, confirmed by eye'), hand: L('วางด้วยมือจากถนนที่ระบุได้บนแผนที่', 'By hand, on roads that can be named on the map'),
  look: L('โปรแกรมเสนอ แล้ว AI เทียบภาพ ยังไม่มีคนตรวจซ้ำ', 'Proposed by the program and compared on the pictures by AI; no person has checked it yet'), junctions: L('วางจากทางแยกที่มีชื่อถนนตรงกันทั้งสองแผนที่', 'On junctions whose road names agree on both maps')}[z.by]);
/** What agrees with the place of a line, in words (zone.seen, scripts/add-lines.py). */
const SEEN_TEXT = {road: ['ถนนในเขต', 'the road in the zone'], names: ['ชื่อบนแผนที่', 'printed names'], tambon: ['ตำบลบนแผนที่', 'printed subdistricts'], degrees: ['พิกัดที่พิมพ์', 'printed coordinates'], water: ['แม่น้ำและคลอง', 'rivers and canals'], junctions: ['ทางแยก', 'junctions'],
  named: ['พื้นที่ที่ พ.ร.ฎ. ระบุ', 'the places the decree names'], twin: ['ฉบับที่ประกาศซ้ำเขตเดิม', 'another decree of the same zone'], margin: ['ชัดกว่าจุดรองลงมา', 'clearer than the next best place']};

function checkBlock(d, line, {version, mapOn, roadsOn, opacity, checks, sheetIndex, places, placesOn}) {
  const v = versionOf(line, version), multi = line.sheets.length > 1, reads = line.sheets.filter(s => Number.isFinite(s.read));
  const worst = reads.length ? reads.reduce((a, b) => (b.read > a.read ? b : a)) : null;
  const head = line.zone ? zoneSentence(line) : multi
    ? (worst ? L(`${num(line.sheets.length)} แผ่น วัดได้ ${num(reads.length)} แผ่น ห่างถนนจริงมากสุด ${metresText(worst.read)} (หน้า ${worst.page})`, `${num(line.sheets.length)} sheets, ${num(reads.length)} readable; the farthest sits ${metresText(worst.read)} off today’s roads (page ${worst.page})`) : L(`${num(line.sheets.length)} แผ่น ยังวัดระยะห่างไม่ได้`, `${num(line.sheets.length)} sheets, none readable`))
    : line.offBy === 'points' ? L(`จุดตรวจ ${num(line.checks[0])} จุดห่างจากถนนจริง ${metresText(line.off)} (RMS) มากสุด ${metresText(Math.round(line.checks[2]))}`, `${num(line.checks[0])} check points sit ${metresText(line.off)} off today’s roads (RMS), ${metresText(Math.round(line.checks[2]))} at most`)
      : readingSentence(line.sheets[0], v === 'aligned');
  const held = (checks || []).filter(c => c[4]), fit = (checks || []).filter(c => !c[4]);
  const facts = [];
  facts.push([L('วิธีวางเส้น', 'Placed by'), esc(methodName(line.method))]);
  if (line.zone) facts.push([L('รับตำแหน่ง', 'Accepted by'), esc(acceptedBy(line.zone))]);
  if (line.zone?.seen?.length) facts.push([L('หลักฐานที่ตรงกัน', 'What agrees'), esc(line.zone.seen.map(k => L(...SEEN_TEXT[k])).join(' · '))]);
  if (line.method === 'grid' && Number.isFinite(line.gridfit)) facts.push([L('อ่านตาราง', 'Grid reading'), esc(L(`คลาด ${metresText(line.gridfit)} จากตัวเลขที่พิมพ์`, `${metresText(line.gridfit)} from the printed figures`))]);
  if (held.length) facts.push([L('จุดตรวจ', 'Held-out points'), esc(L(`${num(held.length)} จุด ห่าง ${held.map(c => metresText(Math.round(c[5]))).join(' · ')}`, `${num(held.length)}: ${held.map(c => metresText(Math.round(c[5]))).join(' · ')} off`))]);
  if (fit.length) facts.push([L('จุดที่ใช้วาง', 'Points used'), esc(L(`${num(fit.length)} จุด`, num(fit.length)))]);
  return `<section class="check-card" aria-labelledby="check-card-title"><div class="check-head">${readChip(line.off)}<div><h3 id="check-card-title">${L('ตรวจเส้นกับแผนที่ต้นฉบับ', 'Check the line against the printed map')}</h3><p>${esc(head)}</p></div></div>
    ${line.aligned ? `<div class="series-switch" role="group" aria-label="${esc(L('เลือกเส้นที่แสดง', 'Choose the line shown'))}"><button type="button" class="series-button" data-action="version" data-id="aligned" aria-pressed="${v === 'aligned'}">${L('จัดตามถนนแล้ว', 'Aligned to roads')}</button><button type="button" class="series-button" data-action="version" data-id="draft" aria-pressed="${v === 'draft'}">${L('ร่างเดิม', 'As drafted')}</button></div>
      <p class="hint">${esc(v === 'aligned' ? L('เส้นประคือร่างเดิม ทั้งแผ่นถูกเลื่อนให้ถนนที่พิมพ์ตรงกับถนนจริง รูปเส้นไม่ถูกวาดใหม่', 'The dashed line is the draft. The whole sheet was moved so its printed roads meet today’s; the line was not redrawn.') : L('เส้นประคือตำแหน่งหลังจัดตามถนน', 'The dashed line is where it lies after aligning to the roads'))}</p>` : ''}
    ${line.partial ? `<p class="subtle">${esc(L('เส้นนี้ลอกมาเพียงบางช่วงของเขต ยังไม่ครบวง', 'This line follows only part of the zone’s outline so far'))}</p>` : ''}
    ${line.note ? `<p class="subtle">${esc(L(line.note[0], line.note[1]))}</p>` : ''}
    ${reachHtml(d, line, v, {places, placesOn})}
    ${line.sheets.length ? `<label class="opacity"><span>${L('ความเข้มของแผนที่ต้นฉบับ', 'Printed map strength')}</span><input type="range" id="map-opacity" min="0" max="100" step="5" value="${Math.round(opacity * 100)}"${mapOn ? '' : ' disabled'}></label>`
      : `<p class="subtle">${esc(L('แผนที่ท้าย พ.ร.ฎ. ของฉบับนี้ยังไม่ได้นำมาซ้อนบนหน้านี้', 'The printed map of this decree is not laid on this page yet'))}${d.pdf ? ` · ${link(pdfHref(d, line), L(`เปิดเทียบในราชกิจจานุเบกษา หน้า ${mapPage(line)}`, `compare it in the Royal Gazette, page ${mapPage(line)}`))}` : ''}</p>`}
    <dl class="facts">${facts.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${b}</dd>`).join('')}</dl>
    ${multi ? `<details class="sheet-fold" open><summary>${esc(L(`ทีละแผ่น (${num(line.sheets.length)})`, `Sheet by sheet (${num(line.sheets.length)})`))}</summary><ol class="sheet-list">${line.sheets.map(s => `<li><button type="button" class="sheet-row" data-action="sheet" data-id="${s.index}" aria-pressed="${sheetIndex === s.index}">${readChip(s.read)}<span>${esc(L(`หน้า ${s.page}`, `Page ${s.page}`))}</span><b class="data-number">${Number.isFinite(s.read) ? esc(metresText(s.read)) : esc(L('วัดไม่ได้', 'not readable'))}</b></button></li>`).join('')}</ol></details>` : ''}</section>`;
}

/** What was found of a challenge to the decree in court, and why it matters when there is one. “Not found” is never “there is none”. */
export function courtHtml(note) {
  const on = dateText(note.on), page = link(note.case.url, L('หน้าที่ใช้ตรวจ', 'the page read'));
  const text = note.case.said ? L(note.case.said.th, note.case.said.en) : L(`ค้นเมื่อ ${on} ยังไม่พบการฟ้องร้องหรือคำสั่งศาลเรื่องฉบับนี้ แต่อาจมีที่เรายังค้นไม่เจอ`, `Searched on ${on}: no lawsuit or court order about this decree was found. There may be one we have not found.`);
  const why = note.case.said ? `<br><span class="subtle">${esc(L('ถ้าศาลสั่งระงับหรือเพิกถอน พ.ร.ฎ. โครงการอาจช้าลง หรือเขตที่จะเวนคืนอาจเปลี่ยน', 'If the court suspends or revokes the decree, the project may be delayed or the zone may change.'))}</span>` : '';
  return `${esc(text)}${note.case.said && page ? ` · ${page}` : ''}${why}`;
}

/** What an open decree says after the suggestions, in the order each reader needs it. */
const ORDER = Object.freeze({branch: ['gain', 'outlook', 'who'], land: ['who', 'outlook', 'gain'], bank: ['who', 'outlook'], local: ['who', 'outlook']});
/** m: {line, today, kinds, agencies, review, version, mapOn, proof, roadsOn, opacity, checks, places, placesOn, position, count, sheetIndex, outlook, impact: {impact, places, group, junction} | null, role, backTo} */
export function renderDecree(d, m) {
  const {line, today, kinds, agencies, review} = m;
  const facts = [];
  if (d.agency) facts.push([L('หน่วยงาน', 'Agency'), esc(agencyName(d.agency, agencies))]);
  facts.push([L('ประกาศ', 'Published'), `${esc(dateText(d.date))}${d.cite ? ` · ${nameHtml(d.cite)}` : ''}`]);
  if (d.from) facts.push([L('ใช้บังคับ', 'In force from'), esc(dateText(d.from))]);
  facts.push([L('อายุ', 'Term'), d.term === 'unknown' ? esc(L('ยังไม่พบในชุดข้อมูล', 'not in the data yet')) : esc(termSentence(d, today, daysBetween))]);
  facts.push([L('พื้นที่', 'Places'), placesHtml(d)]);
  if (d.width) facts.push([L('กว้าง', 'Zone width'), esc(d.width[0] === d.width[1] || d.width[1] == null ? metresText(d.width[0]) : `${metresText(d.width[0])} – ${metresText(d.width[1])}`)]);
  if (d.notice?.length) facts.push([L('เร่งด่วน', 'Urgent notice'), d.notice.map(([date, url]) => link(url, L(`ประกาศ ${dateText(date)}`, `published ${dateText(date)}`)) || esc(dateText(date))).join(' · ')]);
  if (d.note) facts.push([L('การฟ้องศาล', 'Court challenges'), courtHtml(d.note)]);
  if (review?.news) facts.push([L('ข่าวโครงการ', 'Project news'), link(review.news, `${(() => { try { return new URL(review.news).hostname.replace(/^www\./, ''); } catch { return ''; } })()} · ${dateText(review.newsDate)}`)]);
  const note = {repeal: L('ฉบับนี้เป็นการยกเลิกเขตเดิม', 'This decree repeals an earlier zone'), amend: L('ฉบับนี้แก้ไขฉบับก่อนหน้า', 'This decree amends an earlier one'), corrigendum: L('ฉบับนี้แก้คำผิดของฉบับก่อนหน้า', 'This document corrects an earlier one'), context: L('ฉบับนี้ไม่ได้กำหนดเขตที่ดินบนแผนที่', 'This decree sets no zone on a map')}[d.doc] || '';
  return `<article class="decree"><header class="detail-head">
      <div class="queue"><button type="button" class="btn quiet back" data-action="back">${m.backTo === 'point' ? L('จุดที่เช็ก', 'Point checked') : L('ภาพรวม', 'Overview')}</button>${m.count > 1 ? `<span class="queue-steps"><button type="button" class="btn quiet" data-action="prev"${m.position > 0 ? '' : ' disabled'} aria-label="${esc(L('ฉบับก่อนหน้า', 'Previous decree'))}">‹</button><span class="data-number">${num(m.position + 1)}/${num(m.count)}</span><button type="button" class="btn quiet" data-action="next"${m.position < m.count - 1 ? '' : ' disabled'} aria-label="${esc(L('ฉบับถัดไป', 'Next decree'))}">›</button></span>` : ''}</div>
      <p class="kind-line">${kindSwatch(d.kind)}<span>${esc(kindName(d.kind, kinds))}</span></p>
      ${decreeHtml(d, 'h2')}${decreeTitle(d) !== d.name ? nameHtml(d.name, 'p', 'class="subtle"') : ''}
      <div class="store-status">${termPill(d)}</div>
      ${note ? `<p class="subtle">${esc(note)}</p>` : ''}
      <div class="detail-actions">${d.pdf ? link(pdfHref(d, line), L(`เปิดราชกิจจานุเบกษา${mapPage(line) ? ` หน้า ${mapPage(line)}` : ''}`, `Open the Royal Gazette${mapPage(line) ? `, page ${mapPage(line)}` : ''}`), 'btn primary') : `<span class="hint">${esc(L(`ยังไม่มีลิงก์ตรง ค้นในเว็บราชกิจจานุเบกษาด้วย ${d.cite}`, `No direct link yet; search the Royal Gazette for ${d.cite}`))}</span>`}</div>
    </header>
    ${m.outlook ? checklistHtml(m.role, decreeContext(d, m.outlook)) : ''}
    ${ORDER[m.role].map(k => ({outlook: () => (m.outlook ? outlookHtml(d, m.outlook) : ''), who: () => (m.impact ? whoHtml(d, {...m.impact, line, role: m.role, version: m.version}) : ''), gain: () => (m.impact ? gainHtml(d, {...m.impact, row: m.outlook?.row, highways: m.outlook?.highways}) + doneHtml(d, {...m.impact, row: m.outlook?.row}) : '')})[k]()).join('')}
    ${line ? `<details class="fold" data-fold="proof"${m.mapOn || m.proof ? ' open' : ''}><summary><span>${L('เส้นนี้แม่นแค่ไหน', 'How accurate this line is')}</span><small>${esc(line.partial ? L('ลอกมาบางช่วง', 'part of the zone only') : L(`คลาดได้ราว ${metresText(lineMargin(line, m.version))}`, `may be off by about ${metresText(lineMargin(line, m.version))}`))}</small></summary>${line.sheets.length ? `<button type="button" class="btn quiet" data-action="toggle-map" aria-pressed="${Boolean(m.mapOn)}">${m.mapOn ? L('ซ่อนแผนที่ราชกิจจาฯ', 'Hide the gazette map') : L('วางแผนที่ราชกิจจาฯ เทียบ', 'Lay the gazette map under it')}</button>` : ''}${checkBlock(d, line, m)}</details>` : `<section class="check-card is-empty"><h3>${L('ยังไม่มีเส้นของฉบับนี้บนแผนที่', 'No line for this decree yet')}</h3><p class="subtle">${esc(L('ยังประเมินพื้นที่นี้จากแผนที่ในชุดข้อมูลนี้ไม่ได้ ให้เปิดแผนที่ท้าย พ.ร.ฎ. ในต้นฉบับ', 'This data cannot place it on the map yet; open the map annexed to the decree.'))}</p></section>`}
    <dl class="facts">${facts.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${b}</dd>`).join('')}</dl>
    ${d.title ? `<details class="sources"><summary>${L('ชื่อเต็มในราชกิจจานุเบกษา', 'Full title in the gazette')}</summary>${nameHtml(d.title, 'p', 'class="full-title"')}</details>` : ''}
    ${limitsHtml()}</article>`;
}

/* ---------- filter chips ---------- */
export function renderFilterChips(f, labels) {
  const chips = Object.entries(f).filter(([, v]) => v).map(([k, v]) => `<li><button type="button" class="filter-chip" data-action="clear-filter" data-id="${k}" aria-label="${esc(L(`เอาตัวกรอง ${labels[k]?.(v) ?? v} ออก`, `Remove the filter ${labels[k]?.(v) ?? v}`))}"><span>${esc(labels[k]?.(v) ?? v)}</span><i aria-hidden="true">×</i></button></li>`);
  if (!chips.length) return '';
  if (chips.length > 1) chips.push(`<li><button type="button" class="filter-chip clear-all" data-action="clear-filter" data-id="all">${L('ล้างทั้งหมด', 'Clear all')}</button></li>`);
  return `<ul class="filter-chips">${chips.join('')}</ul>`;
}
