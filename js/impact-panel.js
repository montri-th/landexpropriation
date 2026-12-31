/**
 * Panel views of who stands in a zone and who stands to gain, and the first finding of each reader. HTML strings only; the
 * numbers come from js/impact.js and js/topics.js.
 *
 * Copy: “ในเส้นร่าง” (inside the drafted line), never “ถูกเวนคืน” (taken); people of a zone are “ราว”, because a model shares the
 * register over the homes; an agency's own count is called the agency's and carries its date and source; who stands to gain
 * is the page's conclusion and says so. Pictures first: a number, a pictogram, a bar; the sentence that explains it is folded.
 * Actions here: role · decree · impact-group · impact-sort · impact-junction · open-chart.
 */
import {L, EN, esc, num, dec, dateText, yearText, provinceName, metresText, termName, kindSwatch, nameHtml, decreeHtml, link, plural} from './words.js';
import {GROUPS, GROUP, KIND, KINDS, GLYPH, PUBLIC, COLLATERAL, impactOf, impactOfAll, roundPeople, gather, opensLand} from './impact.js';
import {roadState, lineMargin} from './ahead.js';
import {roadLabelHtml, roadName, renewText, oddsText} from './ahead-panel.js';
import {namedDistricts, provincesOf} from './topics.js';
import {daysBetween} from './model.js';

export const ico = name => `<i class="who-ico" aria-hidden="true">&#x${GLYPH[name] || GLYPH.people};</i>`;
const people = n => L(`ราว ${num(roundPeople(n))} คน`, `about ${num(roundPeople(n))} ${plural(roundPeople(n), 'person', 'people')}`), places = n => L(`${num(n)} แห่ง`, `${num(n)} ${plural(n, 'place', 'places')}`);
/** “3.7 เท่า”; under a tenth it is as good as none. */
const times = x => (x === null ? '—' : L(`${dec(x)} เท่า`, `×${dec(x)}`));
const districtName = (province, name) => L(`${province === 'BKK' ? 'เขต' : 'อ.'}${name.replace(/^เขต/, '')}`, name);

/* ---------- who is reading ---------- */

const QUESTION = Object.freeze({
  branch: ['ถนนใหม่สายไหนกำลังมา และธุรกิจแบบไหนได้ลูกค้า', 'Which new roads are coming, and which businesses gain customers'],
  land: ['เขตไหนยังไม่ครบอายุ และใครอยู่ในเขตแล้ว', 'Which zones are still within term, and who stands in them'],
  bank: ['หลักประกันในเขตไหนต้องทวน แม้ พ.ร.ฎ. ครบอายุแล้ว', 'Which zones call for a collateral review, even past their term'],
  local: ['อำเภอไหนต้องเตรียมตอบเจ้าของที่ดิน', 'Which districts will have land owners to answer'],
});
/** The question of the reader's button, and its answer in one number. */
export function roleAnswer(role, topic) {
  if (!topic) return '';
  const n = topic.all.length, thick = topic.all.filter(t => t.thick).length;
  const [value, words] = {
    branch: [n, L(`สายกำลังมา · กำลังสร้าง ${num(thick)}`, `new roads on the way · ${num(thick)} being built`)],
    land: [n, L(`เขตยังไม่ครบอายุ ใน ${num(provincesOf(topic.all))} จังหวัด`, `zones within term, in ${num(provincesOf(topic.all))} provinces`)],
    bank: [n, L(`เขตต้องทวน · ครบอายุแล้ว ${num(n - thick)}`, `zones to review · ${num(n - thick)} past their term`)],
    local: [topic.names, L(`อำเภอถูกระบุ ใน ${num(provincesOf(topic.all))} จังหวัด`, `districts named, in ${num(provincesOf(topic.all))} provinces`)],
  }[role];
  return `<p class="role-answer"><span>${esc(L(...QUESTION[role]))}</span><strong><b class="data-number">${num(value)}</b> ${esc(words)}</strong></p>`;
}

/* ---------- who stands in the zones of the topic ---------- */

const ORDER = {branch: GROUPS.map(g => g.id), land: GROUPS.map(g => g.id), bank: [...COLLATERAL], local: [...PUBLIC, 'home', 'market']};
/** The group whose count orders the list of zones, before the reader presses another. */
export const FIRST_GROUP = Object.freeze({branch: '', land: '', bank: 'home', local: 'school'});
/** Groups as buttons, each with its count over the zones of the topic; pressing one orders the list by it. */
function groupButtons(all, role, chosen) {
  return `<ul class="who-grid">${ORDER[role].map(g => [GROUP[g], all.of(g)]).filter(([, n]) => n.inside).map(([g, n]) => `<li><button type="button" class="who-chip" data-action="impact-sort" data-id="${g.id}" aria-pressed="${chosen === g.id}">${ico(g.icon)}<b class="data-number">${num(n.inside)}</b><span>${esc(L(g.th, g.en))}</span></button></li>`).join('')}</ul>`;
}
const zoneStatus = (t, today) => (t.d.term === 'within' ? L(`ครบอายุ ${dateText(t.d.end)}`, `term ends ${dateText(t.d.end)}`) : t.d.end ? L(`ครบอายุแล้ว ${dateText(t.d.end)}`, `term ended ${dateText(t.d.end)}`) : termName(t.d.term));
/** The zones of a topic with the most of one group (or of all) inside, as rows that open them. */
export function zonesByWho({topic, impact, role, sort, rowOf, today, limit = 6}) {
  if (!impact || !topic) return '';
  const all = impactOfAll(impact, topic.all.map(t => t.d.id));
  if (!all.inside) return '';
  const chosen = sort && all.of(sort).inside ? sort : '', n = z => (chosen ? z.of(chosen).inside : z.inside);
  const rows = topic.all.map(t => ({t, z: impactOf(impact, t.d.id)})).filter(x => x.z && n(x.z)).sort((a, b) => n(b.z) - n(a.z) || b.z.people - a.z.people), top = n(rows[0].z);
  return `<section class="panel-section" aria-labelledby="who-all-title"><div class="section-heading"><h3 id="who-all-title">${L('ใครอยู่ในเขตเหล่านี้', 'Who stands in these zones')}</h3><span class="hint">${esc(L(`${num(all.zones)} เขต`, `${num(all.zones)} ${plural(all.zones, 'zone', 'zones')}`))}</span></div>
    <p class="who-sum"><strong>${esc(people(all.people))}</strong> ${esc(L('ตามทะเบียนบ้าน และ', 'on the house register, and'))} <strong>${esc(places(all.inside))}</strong> ${esc(L('ที่ CityMETER รู้จัก', 'CityMETER knows of'))}</p>
    ${groupButtons(all, role, chosen)}
    <h4 class="subhead">${esc(chosen ? L(`เขตที่มี${GROUP[chosen].th}มากที่สุด`, `Zones with the most: ${GROUP[chosen].en.toLowerCase()}`) : L('เขตที่มีสถานที่มากที่สุด', 'Zones with the most places'))}</h4>
    <ol class="decree-list who-zones">${rows.slice(0, limit).map(({t, z}) => `<li><button type="button" class="decree-row" data-action="decree" data-id="${esc(t.d.id)}">${kindSwatch(t.d.kind)}<span class="decree-name">${roadLabelHtml({d: t.d, row: rowOf(t.d)})}<small>${esc(`${t.d.provinces.map(provinceName).join(' · ')} · ${zoneStatus(t, today)}`)}</small><span class="who-bar" aria-hidden="true"><i style="inline-size:${Math.max(2, (n(z) / top) * 100).toFixed(1)}%"></i></span></span><span class="decree-value"><b class="data-number">${num(n(z))}</b><small>${esc(people(z.people))}</small></span></button></li>`).join('')}</ol>
    <p class="hint">${esc(L('นับในเส้นร่าง ยังไม่ใช่รายชื่อผู้ถูกเวนคืน บ้านเดี่ยวและร้านที่ไม่อยู่ในทะเบียนใดยังไม่นับ', 'Counted inside the drafted lines; this is no list of who loses land. Single houses and shops in no register are not counted.'))}</p></section>`;
}

/** The first finding for whoever holds land as collateral. */
export function bankLead({topic, ahead, impact, place, today}) {
  const past = topic.all.filter(t => !t.thick).length, all = impact ? impactOfAll(impact, topic.all.map(t => t.d.id)) : null, held = all ? COLLATERAL.reduce((s, g) => s + all.of(g).inside, 0) : 0, {renew} = ahead;
  return `<section class="aha"><p class="eyebrow">${L('ข้อค้นพบแรก', 'FIRST FINDING')}</p>
    <h2><span class="aha-number data-number">${esc(oddsText({hit: renew.again, of: renew.decrees}))}</span><span class="aha-headline">${esc(L(`พ.ร.ฎ. ในอดีตถูกประกาศซ้ำภายใน ${renew.withinYears} ปี ครบอายุจึงยังไม่จบ`, `decrees came back within ${renew.withinYears} years: the end of a term is not the end`))}</span></h2>
    <p class="aha-copy">${esc(L(`${place ? `ใน${place} ` : ''}มี ${num(past)} เขตที่ครบอายุแล้วแต่ยังไม่พบฉบับใหม่`, `${place ? `In ${place}, ` : ''}${num(past)} zones are past their term with no newer decree found`))}${held ? ` · ${esc(L('ทรัพย์ที่มักเป็นหลักประกันอยู่ในเขต', 'Property lenders often hold, inside the zones:'))} <strong>${esc(places(held))}</strong>` : ''}</p>
    <div class="aha-actions"><button type="button" class="btn primary" data-action="open-chart" data-id="due">${L('ดูวันครบอายุทุกฉบับ', 'All end dates')}</button></div>
    <p class="hint">${esc(renewText(renew))}</p></section>`;
}
/** The first finding for whoever answers for a district. */
export function localLead({topic, impact, place, today}) {
  const all = impact ? impactOfAll(impact, topic.all.map(t => t.d.id)) : null, open = all ? PUBLIC.reduce((s, g) => s + all.of(g).inside, 0) : 0, next = topic.all.map(t => t.d).sort((a, b) => a.end.localeCompare(b.end))[0], days = daysBetween(today, next.end);
  return `<section class="aha"><p class="eyebrow">${L('ข้อค้นพบแรก', 'FIRST FINDING')}</p>
    <h2><span class="aha-number data-number">${num(topic.names)}</span><span class="aha-headline">${esc(L(`${place ? `อำเภอใน${place}` : 'อำเภอ'}ถูกระบุใน พ.ร.ฎ. ที่ยังไม่ครบอายุ ณ ${dateText(today)}`, `${plural(topic.names, 'district', 'districts')} ${place ? `in ${place} ` : ''}named by decrees within term on ${dateText(today)}`))}</span></h2>
    ${all?.inside ? `<p class="aha-copy">${esc(L('ในเส้นร่างมี', 'Inside the drafted lines:'))} <strong>${esc(people(all.people))}</strong> ${esc(L('ตามทะเบียนบ้าน และ', 'on the house register, and'))} <strong>${esc(L(`โรงเรียน สถานพยาบาล ศาสนสถาน และหน่วยงานรัฐ ${num(open)} แห่ง`, `${num(open)} schools, clinics, places of worship and public offices`))}</strong></p>` : ''}
    <p class="aha-secondary">${esc(L('ครบอายุเร็วที่สุด', 'Next to end'))} <strong>${decreeHtml(next)}</strong> ${esc(L(`${dateText(next.end)} (อีก ${num(days)} วัน)`, `${dateText(next.end)} (${num(days)} ${plural(days, 'day', 'days')} left)`))}</p></section>`;
}
/** The districts named, each with its subdistricts and the decree that names it. */
export function districtSection({topic, rowOf, limit = 12}) {
  const list = namedDistricts(topic.all.map(t => t.d)).sort((a, b) => provinceName(a.province).localeCompare(provinceName(b.province), EN ? 'en' : 'th') || a.district.localeCompare(b.district, 'th')), sub = p => (p === 'BKK' ? 'แขวง' : 'ต.');
  const row = x => `<li><button type="button" class="decree-row" data-action="decree" data-id="${esc(x.decrees[0].id)}">${kindSwatch(x.decrees[0].kind)}<span class="decree-name"><span lang="th" translate="no">${esc(`${x.province === 'BKK' ? 'เขต' : 'อ.'}${x.district} ${EN ? '' : provinceName(x.province)}`)}</span>${EN ? `<small>${esc(provinceName(x.province))}</small>` : ''}<small lang="th" translate="no">${esc(x.whole && !x.subs.length ? (x.province === 'BKK' ? 'ทั้งเขต' : 'ทั้งอำเภอ') : x.subs.map(s => sub(x.province) + s).join(' '))}</small><small>${roadLabelHtml({d: x.decrees[0], row: rowOf(x.decrees[0])})}${x.decrees.length > 1 ? esc(L(` และอีก ${num(x.decrees.length - 1)} ฉบับ`, ` and ${num(x.decrees.length - 1)} more`)) : ''}</small></span><span class="decree-value"><small>${esc(L('ถึง', 'until'))}</small><b>${esc(dateText(x.decrees[0].end))}</b></span></button></li>`;
  return `<section class="panel-section" aria-labelledby="named-title"><div class="section-heading"><h3 id="named-title">${L('อำเภอและตำบลที่ พ.ร.ฎ. ระบุ', 'Districts and subdistricts named')}</h3><span class="hint">${esc(L(`${num(list.length)} อำเภอ`, `${num(list.length)} ${plural(list.length, 'district', 'districts')}`))}</span></div>
    <ol class="decree-list">${list.slice(0, limit).map(row).join('')}</ol>${list.length > limit ? `<details class="fold is-plain"><summary>${esc(L(`อีก ${num(list.length - limit)} อำเภอ`, `${num(list.length - limit)} more`))}</summary><ol class="decree-list">${list.slice(limit).map(row).join('')}</ol></details>` : ''}</section>`;
}

/* ---------- one zone ---------- */

const SCOPE = {project: ['ทั้งโครงการ', 'whole project'], section: ['เฉพาะช่วง', 'one section'], decree: ['ตามฉบับนี้', 'this decree'], round: ['เฉพาะรอบประกาศราคา', 'one round of price notices']};
const dayOf = x => (String(x).length === 4 ? yearText(Number(x)) : dateText(x));
const UNIT = {'หลัง': 'buildings', 'ราย': 'cases', 'รายการ': 'items'};
/** What the agency, the cabinet or a paper that cites them says will be taken: {plots, rai, built: [n, unit], pay, least: [fields given as “over”], scope, asOf, source: [name, url]}. A figure from well before the decree says so. */
export function officialHtml(o, d) {
  if (!o) return '';
  const over = k => (o.least?.includes(k) ? L('กว่า ', 'over ') : ''), early = daysBetween(o.asOf.length === 4 ? `${o.asOf}-07-01` : o.asOf, d.date) > 365;
  const bits = [o.plots && L(`ที่ดิน ${over('plots')}${num(o.plots)} แปลง`, `${over('plots')}${num(o.plots)} plots of land`), o.rai && L(`${o.plots ? '' : 'ที่ดิน '}${over('rai')}${num(o.rai)} ไร่`, `${over('rai')}${num(o.rai)} rai`), o.built && L(`สิ่งปลูกสร้าง ${over('built')}${num(o.built[0])} ${o.built[1]}`, `${over('built')}${num(o.built[0])} ${UNIT[o.built[1]] || ''} of structures`)].filter(Boolean);
  if (!bits.length) return '';
  return `<div class="official"><p class="official-label">${esc(L('หน่วยงานรายงานว่าต้องเวนคืน', 'Reported by the agency as to be taken'))}</p><p class="official-main">${esc(bits.join(' · '))}</p>${o.pay ? `<p>${esc(L(`ค่าทดแทนประมาณ ${num(Math.round(o.pay / 1e6))} ล้านบาท`, `compensation of about THB ${num(Math.round(o.pay / 1e6))} million`))}</p>` : ''}<p class="hint">${link(o.source[1], o.source[0])} · ${esc(`${dayOf(o.asOf)} · ${L(...SCOPE[o.scope])}${early ? L(' · ตัวเลขก่อนประกาศฉบับนี้', ' · from before this decree') : ''}`)}</p></div>`;
}
/** Who stands inside the drafted line, by group; pressing a group shows those places alone on the map and names them here. */
export function whoHtml(d, {impact, line, role, group = '', places: list = null, version}) {
  const z = impact ? impactOf(impact, d.id) : null, official = impact?.zones?.[d.id]?.official || null;
  if (!z || impact.rail?.[d.id]?.state === 'open') return '';
  const first = {bank: COLLATERAL, local: PUBLIC}[role] || [], groups = [...z.groups].sort((a, b) => first.includes(b.id) - first.includes(a.id)), margin = line ? metresText(lineMargin(line, version)) : '';
  const named = group && list ? list.filter(p => p.group === group && p.where !== 'junction' && p.name).sort((a, b) => (a.where === 'edge') - (b.where === 'edge')) : [], SHOWN = 14;
  return `<section class="who" aria-labelledby="who-title"><div class="section-heading"><h3 id="who-title">${L('ใครอยู่ในเขตนี้', 'Who stands in this zone')}</h3><span class="hint">${esc(L(`เส้นคลาดได้ราว ${margin}`, `line may be off by ${margin}`))}</span></div>
    ${officialHtml(official, d)}
    ${z.people || z.inside || z.edge ? `<p class="who-sum">${esc(L('ในเส้นร่างมี', 'Inside the drafted line:'))} ${z.people ? `<strong>${esc(people(z.people))}</strong> ${esc(L('ตามทะเบียนบ้าน', 'on the house register'))}${z.inside ? esc(L(' และ', ' and')) : ''} ` : ''}${z.inside ? `<strong>${esc(places(z.inside))}</strong> ${esc(L('ที่ CityMETER รู้จัก', 'CityMETER knows of'))}` : ''}${z.edge ? ` · ${esc(L(`ริมเขตอีก ${num(z.edge)} แห่ง`, `${num(z.edge)} more at its edge`))}` : ''}</p>` : `<p class="subtle">${esc(L('ไม่พบสถานที่ที่ CityMETER รู้จักในเส้นร่าง บ้านเดี่ยวและร้านที่ไม่อยู่ในทะเบียนใดยังไม่นับ', 'CityMETER knows of no place inside the drafted line. Single houses and shops in no register are not counted.'))}</p>`}
    ${groups.length ? `<ul class="who-grid">${groups.map(g => { const n = z.of(g.id); return `<li><button type="button" class="who-chip" data-action="impact-group" data-id="${g.id}" aria-pressed="${group === g.id}">${ico(g.icon)}<b class="data-number">${num(n.inside)}${n.edge ? `<small>+${num(n.edge)}</small>` : ''}</b><span>${esc(L(g.th, g.en))}</span></button></li>`; }).join('')}</ul>` : ''}
    ${named.length ? `<ul class="who-names">${named.slice(0, SHOWN).map(p => `<li>${nameHtml(p.name)}${p.where === 'edge' ? `<small>${esc(L('ริมเขต', 'at edge'))}</small>` : ''}</li>`).join('')}</ul>${named.length > SHOWN ? `<p class="hint">${esc(L(`อีก ${num(named.length - SHOWN)} แห่ง ดูบนแผนที่`, `${num(named.length - SHOWN)} more on the map`))}</p>` : ''}` : ''}
    ${groups.length ? `<p class="hint">${z.edge ? `${esc(L('+ คือริมเขต อาจอยู่ในหรือนอกก็ได้', '+ at the edge: in or out, this line cannot say'))} · ` : ''}${esc(L('อยู่ในเขตสำรวจ ยังไม่ใช่ถูกเวนคืน', 'In a survey zone is not taken'))}</p>` : ''}</section>`;
}

const GATES = {expressway: ['ทางพิเศษเข้าออกได้เฉพาะทางขึ้นลง โอกาสอยู่ใกล้จุดนั้น ไม่ใช่ตลอดแนว', 'An expressway only opens at its ramps: the gain is near them, not all along'], rail: ['รถไฟเข้าออกได้เฉพาะสถานี โอกาสอยู่รอบสถานี ไม่ใช่ตลอดแนว', 'A railway only opens at its stations: the gain is around them, not all along'], road: ['ทางหลวงพิเศษเข้าออกได้เฉพาะทางขึ้นลง โอกาสอยู่ใกล้จุดนั้น ไม่ใช่ตลอดแนว', 'A motorway only opens at its ramps: the gain is near them, not all along']};
const gatherText = (past, n = 4) => gather(past).slice(0, n).map(k => `<li>${ico(KIND[k.id].icon)}<b class="data-number">${esc(times(k.old.x))}</b><span>${esc(L(KIND[k.id].th, KIND[k.id].en))}</span></li>`).join('');
/** What gathered along the roads of past decrees, in one line of pictures. */
const pastStrip = past => `<div class="gain-past"><p>${esc(L(`ริมถนนจาก พ.ร.ฎ. เก่าที่เปิดเกิน 13 ปี มีธุรกิจเหล่านี้มากกว่าพื้นที่รอบนอก`, 'Along roads of old decrees, open for over 13 years, there are more of these than on the land around'))}</p><ul>${gatherText(past)}</ul><button type="button" class="btn quiet" data-action="open-chart" data-id="growth">${L('ดูทุกประเภทและวิธีวัด', 'Every type, and how it was measured')}</button></div>`;
/** One gate of a zone: what stands within 500 m of it, and which of the `usual` kinds do not yet. Pressing it takes the camera there. */
function gate(j, {on, usual, title, value, note = ''}) {
  const here = KINDS.filter(k => j.n[k.id]), missing = usual.filter(k => !j.n[k]).slice(0, 3);
  return `<li><button type="button" class="gain-spot" data-action="impact-junction" data-id="${j.i}" aria-pressed="${on}"><span class="gain-head"><strong>${esc(title)}</strong><span>${value}</span></span>${note ? `<small>${esc(note)}</small>` : ''}
      ${here.length ? `<span class="gain-row"><em>${esc(L('มีแล้วใน 500 ม.', 'There within 500 m'))}</em>${here.slice(0, 5).map(k => `<span class="gain-tag">${ico(k.icon)}${num(j.n[k.id])} ${esc(L(k.th, k.en))}</span>`).join('')}</span>` : ''}
      ${missing.length ? `<span class="gain-row"><em>${esc(L('ยังไม่พบ', 'Not found yet'))}</em>${missing.map(k => `<span class="gain-tag is-missing">${ico(KIND[k].icon)}${esc(L(KIND[k].th, KIND[k].en))}</span>`).join('')}</span>` : ''}</button></li>`;
}
const shortList = (names, n = 6) => `${names.slice(0, n).join(' · ')}${names.length > n ? L(` และอีก ${num(names.length - n)} แห่ง`, ` and ${num(names.length - n)} more`) : ''}`;
/** A railway: its stations are the gates, those with the most people first. What is “usual” comes from city stations, so it is only said of these. */
function stationsHtml(d, {impact, z, junction}) {
  const rail = impact.rail?.[d.id], access = impact.zones[d.id].access || [], open = rail?.state === 'open', around = impact.past.stations, usual = rail?.city && !open ? gather(around).slice(0, 5).map(k => k.id) : [];
  const spots = z.junctions.map((j, i) => ({...j, i})).filter(j => j.station).sort((a, b) => b.people - a.people), SHOWN = 3;
  const spot = j => gate(j, {on: junction === j.i, usual, title: L(`สถานี${j.station}`, `${j.en || j.station} station`), value: `${esc(L('ราว', 'about'))} <b class="data-number">${num(roundPeople(j.people))}</b> ${esc(L('คนใน 1 กม.', 'people within 1 km'))}`});
  return `<section class="gain" aria-labelledby="gain-title"><div class="section-heading"><h3 id="gain-title">${open ? L('รอบสถานีวันนี้', 'Around its stations today') : L('ใครน่าจะได้โอกาส', 'Who stands to gain')}</h3><span class="hint">${open ? esc(L(`เปิดแล้ว ${num(rail.n)} สถานี`, `${num(rail.n)} stations open`)) : L('ข้อสรุปของหน้านี้', 'this page’s conclusion')}</span></div>
    <p class="who-sum">${open ? esc(L(`${rail.line}เปิดเดินรถแล้ว`, `The ${rail.en} is running`)) : `${esc(L(...GATES.rail))}${rail ? ` <strong>${esc(L(`กำลังสร้าง ${num(rail.n)} สถานี`, `${num(rail.n)} stations are being built`))}</strong>` : access.length ? ` <strong>${esc(shortList(access))}</strong>` : ''}`}</p>
    ${spots.length ? `<ol class="gain-list">${spots.slice(0, SHOWN).map(spot).join('')}</ol>${spots.length > SHOWN ? `<details class="fold is-plain"><summary>${esc(L(`อีก ${num(spots.length - SHOWN)} สถานี`, `${num(spots.length - SHOWN)} more stations`))}</summary><ol class="gain-list">${spots.slice(SHOWN).map(spot).join('')}</ol></details>` : ''}<p class="hint">${esc(L('สถานีและสถานะจากเดโม Transit', 'Stations and their state from the Transit demo'))}</p>` : ''}
    ${usual.length ? `<div class="gain-past"><p>${esc(L(`รอบสถานีรถไฟฟ้าที่เปิดแล้ว ${num(around.n.old)} สถานี มีธุรกิจเหล่านี้หนาแน่นกว่าพื้นที่ห่าง 1–3 กม.`, `Around the ${num(around.n.old)} city stations already open there are more of these than on land 1–3 km away`))}</p><ul>${gatherText(around)}</ul><button type="button" class="btn quiet" data-action="open-chart" data-id="growth">${L('ดูทุกประเภทและวิธีวัด', 'Every type, and how it was measured')}</button></div>` : ''}</section>`;
}
/** Who stands to gain: near the busiest counted roads the zone meets, who is there and what is still missing; then the past. */
export function gainHtml(d, {impact, row, highways, junction = -1}) {
  const z = impact ? impactOf(impact, d.id) : null;
  if (!z || d.kind === 'water' || d.kind === 'airport' || d.kind === 'other') return '';
  if (d.kind === 'rail') return stationsHtml(d, {impact, z, junction});
  const open = opensLand(d, row), access = impact.zones[d.id].access || [], usual = gather(impact.past).slice(0, 5).map(k => k.id), spots = z.junctions.map((j, i) => ({...j, i, h: highways?.[j.road]})).filter(j => j.h).sort((a, b) => b.h.last - a.h.last).slice(0, 3);
  const spot = j => gate(j, {on: junction === j.i, usual, title: L(`จุดพบ ${roadName(j.h)}`, `Meets ${roadName(j.h)}`), value: `<b class="data-number">${num(j.h.last)}</b> ${esc(L('คัน/วัน', 'vehicles/day'))}`, note: L(`${people(j.people)}ในรัศมี 1 กม.`, `${people(j.people)} within 1 km`)});
  return `<section class="gain" aria-labelledby="gain-title"><div class="section-heading"><h3 id="gain-title">${L('ใครน่าจะได้โอกาส', 'Who stands to gain')}</h3><span class="hint">${L('ข้อสรุปของหน้านี้', 'this page’s conclusion')}</span></div>
    <p class="who-sum">${esc(open ? L('ถนนนี้เข้าออกได้ตลอดแนว ผู้ที่อยู่นอกเขตแต่ใกล้จุดพบถนนใหญ่ได้หน้าร้านโดยไม่เสียที่ดิน', 'This road opens onto the land along it. Whoever stands outside the zone and near a busy crossing gets the frontage and keeps the land') : L(...(GATES[d.kind] || GATES.road)))}${!open && access.length ? ` <strong>${esc(access.join(' · '))}</strong>` : ''}</p>
    ${spots.length ? `<ol class="gain-list">${spots.map(spot).join('')}</ol>` : ''}
    ${open ? pastStrip(impact.past) : ''}</section>`;
}
/** A road that is there: which businesses stand along it today. */
export function doneHtml(d, {impact, row}) {
  const x = impact?.past.open[d.id];
  if (!x || roadState(row) !== 'open') return '';
  const studied = (impact.past.cases || []).find(c => c.decree === d.id), kinds = KINDS.filter(k => x.n[k.id]), total = kinds.reduce((s, k) => s + x.n[k.id], 0);
  return `<section class="gain" aria-labelledby="done-title"><div class="section-heading"><h3 id="done-title">${L('ธุรกิจริมถนนสายนี้วันนี้', 'Businesses along this road today')}</h3><span class="hint">${esc(L(`${dec(x.km)} กม. ในระยะ ${impact.meta.nearM} ม.`, `${dec(x.km)} km, within ${impact.meta.nearM} m`))}</span></div>
    ${total ? `<ul class="who-grid is-still">${kinds.map(k => `<li><span class="who-chip">${ico(k.icon)}<b class="data-number">${num(x.n[k.id])}</b><span>${esc(L(k.th, k.en))}</span></span></li>`).join('')}</ul>` : `<p class="subtle">${esc(L('ไม่พบธุรกิจริมทางที่ CityMETER รู้จักในระยะนี้', 'CityMETER knows of no roadside business this near'))}</p>`}
    ${studied ? `<div class="gain-study"><p>${esc(L('หลังเปิด มีคนศึกษาไว้ว่า', 'What a study found after it opened'))}</p>${casesHtml([{...studied, decree: ''}])}</div>` : ''}
    <p class="hint">${esc(x.first ? L(`เห็นถนนครั้งแรกบนแผนที่ปี ${yearText(x.first)}`, `First on the map of ${x.first}`) : L('มีถนนแล้วตั้งแต่แผนที่ปี 2557', 'On the map since 2014 at the latest'))}</p><button type="button" class="btn quiet" data-action="open-chart" data-id="growth">${L('เทียบกับถนนสายอื่น', 'Against other roads')}</button></section>`;
}

/** Who stands in the zone, as lines for the summary a reader pastes. */
export function whoLines(d, impact) {
  const z = impact ? impactOf(impact, d.id) : null, o = impact?.zones?.[d.id]?.official;
  if (!z) return [];
  const taken = o ? [o.plots && L(`${num(o.plots)} แปลง`, `${num(o.plots)} plots`), o.rai && L(`${num(o.rai)} ไร่`, `${num(o.rai)} rai`), o.built && L(`สิ่งปลูกสร้าง ${num(o.built[0])} ${o.built[1]}`, `${num(o.built[0])} ${UNIT[o.built[1]] || ''} of structures`)].filter(Boolean).join(' · ') : '';
  return [taken && `${L('หน่วยงานรายงานว่าต้องเวนคืน', 'Reported by the agency as to be taken')}: ${taken} (${o.source[0]}, ${dayOf(o.asOf)})`, (z.people || z.inside) && `${L('ในเส้นร่าง', 'Inside the drafted line')}: ${[z.people && people(z.people), z.inside && places(z.inside)].filter(Boolean).join(' · ')}`].filter(Boolean);
}

/* ---------- the past ---------- */

const SCALE = [0.2, 6.5], at = x => ((Math.log(Math.min(SCALE[1], Math.max(SCALE[0], x))) - Math.log(SCALE[0])) / (Math.log(SCALE[1]) - Math.log(SCALE[0]))) * 100;
/**
 * One line a kind of business: an open dot where there is no road yet, a full one along roads open for over thirteen years, the
 * range of the second behind it; the rule is the land around. A kind whose range crosses the rule is drawn quiet. For stations
 * the open dot is one still being built and the full one a station already open.
 */
export function pastChart(past, {limit = 99, stations = false} = {}) {
  const words = stations ? {before: L('สถานีที่กำลังสร้าง', 'stations being built'), old: L('สถานีที่เปิดแล้ว', 'stations open'), beforeKey: L(`กำลังสร้าง (${num(past.n.before)} สถานี)`, `being built (${num(past.n.before)} stations)`), oldKey: L(`เปิดแล้ว (${num(past.n.old)} สถานี)`, `open (${num(past.n.old)} stations)`)}
    : {before: L('ยังไม่มีถนน', 'before the road'), old: L('เปิดเกิน 13 ปี', 'after 13 years'), beforeKey: L(`ยังไม่มีถนน (${num(past.roads.before.n)} สาย)`, `no road yet (${num(past.roads.before.n)} zones)`), oldKey: L(`เปิดเกิน 13 ปี (${num(past.roads.old.n)} สาย)`, `open for over 13 years (${num(past.roads.old.n)} roads)`)};
  const rows = [...past.kinds].filter(k => k.old.x !== null).sort((a, b) => b.old.x - a.old.x), strong = rows.filter(k => k.old.lo > 1), shown = limit < rows.length ? [...strong.slice(0, limit - 1), rows[rows.length - 1]] : rows;
  const row = k => `<li class="grow-row${k.old.lo > 1 ? '' : ' is-quiet'}"><span class="grow-name">${ico(KIND[k.id].icon)}${esc(L(KIND[k.id].th, KIND[k.id].en))}</span><span class="grow-track" role="img" aria-label="${esc(L(`${KIND[k.id].th}: ${words.before} ${times(k.before.x)} ${words.old} ${times(k.old.x)} ของพื้นที่รอบนอก`, `${KIND[k.id].en}, against the land around: ${times(k.before.x)} ${words.before}, ${times(k.old.x)} ${words.old}`))}"><i class="grow-one" style="inset-inline-start:${at(1).toFixed(1)}%"></i><i class="grow-range" style="inset-inline-start:${at(k.old.lo).toFixed(1)}%;inline-size:${(at(k.old.hi) - at(k.old.lo)).toFixed(1)}%"></i>${k.before.x === null ? '' : `<i class="grow-dot is-before" style="inset-inline-start:${at(k.before.x).toFixed(1)}%"></i>`}<i class="grow-dot" style="inset-inline-start:${at(k.old.x).toFixed(1)}%"></i></span><b class="data-number">${esc(times(k.old.x))}</b></li>`;
  return `<ol class="grow">${shown.map(row).join('')}</ol><p class="grow-key"><span><i class="grow-dot is-before" aria-hidden="true"></i>${esc(words.beforeKey)}</span><span><i class="grow-dot" aria-hidden="true"></i>${esc(words.oldKey)}</span><span><i class="grow-one" aria-hidden="true"></i>${esc(L('เท่าพื้นที่ห่าง 1–3 กม.', 'as on land 1–3 km away'))}</span></p>`;
}
const companyText = c => L(`แต่ทั้งตำบลไม่ได้โตเร็วกว่ารอบนอก: ใน ${c.years} ปีหลังถนนมา กิจการจดทะเบียนใหม่เพิ่มมากกว่าตำบลที่ห่างออกไป 2–15 กม. เพียง ${num(c.faster)} จาก ${num(c.roads)} สาย รวมแล้วเท่ากัน (${c.x.toFixed(2)} เท่า)`,
  `The subdistricts as a whole did not outgrow those around: in the ${c.years} years after the road, new registrations ran ahead of subdistricts 2–15 km away along only ${num(c.faster)} of ${num(c.roads)} roads, and all together they came out even (×${c.x.toFixed(2)})`);
/** Past projects somebody studied after they opened; one that this page draws opens its zone. */
const casesHtml = list => `<ul class="case-list">${list.map(c => `<li${c.flat ? ' class="is-flat"' : ''}><strong>${c.decree ? `<button type="button" class="link-button" data-action="decree" data-id="${esc(c.decree)}">${esc(L(c.th, c.en))}</button>` : esc(L(c.th, c.en))}</strong><p>${esc(L(...c.found))}</p><small>${link(c.source[2], L(c.source[0], c.source[1]))}</small></li>`).join('')}</ul>`;
/** The section on the overview of whoever opens branches. */
export function pastSection(impact) {
  if (!impact) return '';
  return `<section class="panel-section" aria-labelledby="grow-title"><div class="section-heading"><h3 id="grow-title">${L('ถนนจากเวนคืนในอดีต ดึงธุรกิจอะไรมาริมทาง', 'What came to the roads of past expropriations')}</h3></div>
    ${pastChart(impact.past, {limit: 7})}
    <p class="subtle">${esc(companyText(impact.past.companies))}</p>
    <h4 class="subhead">${L('กรณีที่มีคนศึกษาไว้', 'What studies found')}</h4>${casesHtml(impact.past.cases.slice(0, 2))}
    <button type="button" class="btn quiet" data-action="open-chart" data-id="growth">${L('ดูทุกประเภทและวิธีวัด', 'Every type, and how it was measured')}</button></section>`;
}
/** Railways of the decrees that are being built, with the people within a kilometre of their stations: rows that open the zone. */
export function stationSection({impact, scope}) {
  const rows = scope.filter(d => impact?.rail?.[d.id]?.state === 'building').map(d => ({d, r: impact.rail[d.id], best: [...(impact.zones[d.id]?.junctions || [])].filter(j => j.station).sort((a, b) => b.people - a.people)[0]})).sort((a, b) => (b.r.city || 0) - (a.r.city || 0) || b.r.n - a.r.n);
  if (!rows.length) return '';
  return `<section class="panel-section" aria-labelledby="stations-title"><div class="section-heading"><h3 id="stations-title">${L('สถานีรถไฟที่กำลังสร้าง', 'Stations being built')}</h3><span class="hint">${esc(L(`${num(rows.reduce((s, x) => s + x.r.n, 0))} สถานี`, `${num(rows.reduce((s, x) => s + x.r.n, 0))} stations`))}</span></div>
    <ol class="decree-list">${rows.map(({d, r, best}) => `<li><button type="button" class="decree-row" data-action="decree" data-id="${esc(d.id)}">${kindSwatch(d.kind)}<span class="decree-name"><span${EN ? '' : ' lang="th"'}>${esc(L(r.line, r.en))}</span>${best ? `<small>${esc(L(`คนมากสุดรอบสถานี${best.station} ${people(best.people)}ใน 1 กม.`, `Most people around ${best.en || best.station}: ${people(best.people)} within 1 km`))}</small>` : ''}</span><span class="decree-value"><b class="data-number">${num(r.n)}</b><small>${L('สถานี', 'stations')}</small></span></button></li>`).join('')}</ol>
    <p class="hint">${esc(L('สถานีและสถานะจากเดโม Transit', 'Stations and their state from the Transit demo'))}</p></section>`;
}
/** The view in the tray: the whole chart, how it was measured, and the roads with the most along them. */
export function growthHtml(impact, {nameOf}) {
  if (!impact) return `<div class="chart-empty"><p>${esc(L('โหลดข้อมูลส่วนนี้ไม่สำเร็จ', 'This part did not load'))}</p></div>`;
  const {past, meta} = impact, chain = ['fuel', 'food', 'diy', 'grocery', 'car', 'conv'], roads = Object.entries(past.open).map(([id, x]) => ({id, ...x, sum: chain.reduce((s, k) => s + (x.n[k] || 0), 0)})).filter(r => r.sum).sort((a, b) => b.sum - a.sum).slice(0, 8);
  return `<div class="growth"><div><h3>${esc(L('ธุรกิจริมถนนใหม่ เทียบกับพื้นที่รอบนอก', 'Businesses along a new road, against the land around'))}</h3>${pastChart(past)}
      <p class="hint">${esc(L(`นับสถานที่ในระยะ ${meta.nearM} ม. จากกึ่งกลางแนว เทียบกับที่ควรพบถ้าหนาแน่นเท่าพื้นที่ห่าง 1–3 กม. · แถบคือช่วง 95% เมื่อสุ่มสายถนนซ้ำ · ไม่รวมทางพิเศษและมอเตอร์เวย์ · สถานที่จากเดโม CityMETER ${num(meta.sets)} ชุด ณ ${dateText(meta.builtOn)}`, `Places within ${meta.nearM} m of the middle line against those expected at the density 1–3 km away · bar: 95% range when the roads are drawn again · tolled roads left out · places of ${num(meta.sets)} CityMETER demos, ${dateText(meta.builtOn)}`))}</p>
      <p class="hint">${esc(L('ถนนก่อนและหลังเป็นคนละสาย จึงบอกว่าใครมาเกาะริมทาง ไม่ใช่ว่าถนนสายเดียวเป็นเหตุทั้งหมด', 'The zones before and the roads after are different ones: this shows who gathers along a road, not what one road caused'))}</p>
      <h3>${esc(L('กรณีที่มีคนศึกษาไว้', 'What studies found'))}</h3>${casesHtml(past.cases)}</div>
    <div><h3>${esc(L('แต่ทั้งตำบลโตเท่ารอบนอก', 'But the subdistricts grew like those around'))}</h3><p class="subtle">${esc(companyText(past.companies))}</p><p class="hint">${esc(L(`ช่วง 95%: ${past.companies.lo.toFixed(2)}–${past.companies.hi.toFixed(2)} เท่า · สถานประกอบการในทะเบียนภาษีมูลค่าเพิ่ม ณ ${dateText(meta.companyDay)} นับเฉพาะที่ยังอยู่ในทะเบียน`, `95% range ${past.companies.lo.toFixed(2)}–${past.companies.hi.toFixed(2)} · establishments on the VAT list on ${dateText(meta.companyDay)}, those still listed only`))}</p>
      <h3>${esc(L('รอบสถานีรถไฟฟ้า ในรัศมี 500 ม.', 'Around city railway stations, within 500 m'))}</h3>${pastChart(past.stations, {stations: true, limit: 8})}
      <p class="hint">${esc(L('สถานีและสถานะจากเดโม Transit · คนละสถานีกัน จึงบอกว่าใครเกาะสถานี ไม่ใช่ว่าสถานีเป็นเหตุทั้งหมด', 'Stations and their state from the Transit demo · different stations: this shows who gathers around one, not what one caused'))}</p>
      <h3>${esc(L('ถนนที่มีร้านเชนริมทางมากที่สุด', 'Roads with the most chain stores along them'))}</h3><ol class="decree-list">${roads.map(r => `<li><button type="button" class="decree-row" data-action="decree" data-id="${esc(r.id)}"><i class="who-ico" aria-hidden="true">&#x${GLYPH.road};</i><span class="decree-name">${nameHtml(nameOf(r.id))}<small>${esc(L(`${dec(r.km)} กม. · ${KINDS.filter(k => r.n[k.id]).slice(0, 4).map(k => `${k.th} ${num(r.n[k.id])}`).join(' · ')}`, `${dec(r.km)} km · ${KINDS.filter(k => r.n[k.id]).slice(0, 4).map(k => `${k.en.toLowerCase()} ${num(r.n[k.id])}`).join(' · ')}`))}</small></span><span class="decree-value"><b class="data-number">${num(r.sum)}</b></span></button></li>`).join('')}</ol></div></div>`;
}
