/**
 * The comparison tray, looking ahead: how long roads and road works took, what is coming and when, and what traffic did.
 * HTML only.
 *
 * Each chart shows the past it stands on, with its totals, and says how the same reckoning did on years already gone.
 */
import {L, esc, num, dec, dateText, yearText, provinceName, kindToken, nameHtml, plural} from './words.js';
import {daysBetween} from './model.js';
import {ageLabel, dueText, dueHtml, allowText, bandText, stateName, spark, oddsText, roadName, busiest, roadLabelHtml} from './ahead-panel.js';
import {quietChance, lastDay, OLD_YEARS} from './ahead.js';

const year = iso => Number(iso.slice(0, 4));
/** What a chart stands on, one short line each. */
const notes = rows => `<dl class="chart-notes">${rows.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>`;
const bar = (label, hit, of, note = '') => `<li class="age-row"><span class="age-label">${esc(label)}</span><span class="odds-track" role="img" aria-label="${esc(`${label} ${oddsText({hit, of})}`)}"><i style="width:${of ? ((hit / of) * 100).toFixed(1) : 0}%"></i></span><span class="age-value"><b class="data-number">${esc(oddsText({hit, of}))}</b>${note ? `<small>${esc(note)}</small>` : ''}</span></li>`;

/** Years from a decree to a road along its zone, and what building in sight changes. */
export function aheadHtml(ahead) {
  const {open, meta} = ahead, q = quietChance(open), rounds = open.rounds.map(([a, b, c]) => ({a, b, hit: c.young[0] + c.old[0], of: c.young[1] + c.old[1]}));
  const seen = Object.values(open.rounds[open.rounds.length - 1][2]).reduce((s, x) => s + x[0], 0), expected = Object.values(open.expected).reduce((s, x) => s + x, 0);
  return `<p class="chart-lead">${esc(L(`เห็นงานก่อสร้างแล้ว ${oddsText({hit: open.buildFirst[0], of: open.buildFirst[1]})} เขตมีถนนภายใน 4 ปี ยังไม่เห็น เหลือ ${oddsText(q.last)}`, `With building in sight ${oddsText({hit: open.buildFirst[0], of: open.buildFirst[1]})} zones had a road within 4 years; without it, ${oddsText(q.last)}`))}</p>
    <div class="ahead-grid">
      <section><h3>${L('ทางหลวงและทางหลวงชนบทสายใหม่', 'New national and rural highways')}</h3><ul class="age-list">${open.byAge.highway.map(r => bar(ageLabel(r), r[3], r[2])).join('')}</ul></section>
      <section><h3>${L('ถนนตามผังเมืองรวม', 'Town-plan roads')}</h3><ul class="age-list">${open.byAge.plan.map(r => bar(ageLabel(r), r[3], r[2])).join('')}</ul></section>
      <section><h3>${L('ยังไม่เห็นงานก่อสร้าง แล้วมีถนนใน 4 ปี', 'No building in sight, road within 4 years')}</h3><ul class="age-list">${rounds.map(r => bar(`${yearText(r.a)}–${yearText(r.b)}`, r.hit, r.of)).join('')}</ul></section>
    </div>
    ${notes([
    [L('แท่ง', 'Bar'), L('เขตที่มีถนนไปตามแนวอย่างน้อย 6 ใน 10 ของความยาว แยกตามอายุ พ.ร.ฎ. ณ 1 ม.ค. 2569', 'zones with a road along at least six tenths of their length, by age of the decree on 1 Jan 2026')],
    [L('วัดจาก', 'Measured on'), L(`เขตถนนใหม่ ${num(meta.newZones)} เขต กับแผนที่ OpenStreetMap ณ 1 ม.ค. ทุกปี ${yearText(year(meta.firstMap))}–${yearText(year(meta.lastYearly))} · ในเขตถนนทั้งหมด ${num(meta.zones)} เขต มีเส้นบนเว็บนี้ ${num(meta.drawnZones)} ที่เหลือวางแล้วรอตรวจ`, `${num(meta.newZones)} new-road zones against OpenStreetMap on 1 January of every year ${year(meta.firstMap)}–${year(meta.lastYearly)} · of ${num(meta.zones)} road zones in all, ${num(meta.drawnZones)} are drawn here; the rest are placed and await review`)],
    [L('ทดสอบแล้ว', 'Tested'), L(`ใช้สองรอบแรกทำนายรอบล่าสุด ได้ ${dec(expected)} เขต เกิดจริง ${num(seen)} จึงยึดรอบล่าสุด`, `the first two rounds foretold ${dec(expected)} zones for the last, ${num(seen)} came true, so the last round leads`)],
    [L('พลาดได้', 'May miss'), L(`เขตขยายถนนเดิมซึ่งควรเห็นถนนทุกเขต วิธีนี้เห็น ${oddsText({hit: open.control[1], of: open.control[0]})}`, `of zones widening a road that was already there, the reading finds ${oddsText({hit: open.control[1], of: open.control[0]})}`)],
  ])}${worksHtml(ahead.contracts)}`;
}

/** Contracts of the Department of Highways: finished one to four years after a report, and past their first end date. */
function worksHtml(c) {
  if (!c) return '';
  const {bands, newRoads, overdue, test, reports, gone, source} = c, years = [1, 2, 3, 4], [hit, of] = overdue.next;
  const cell = ([h, n], on) => `<td${on ? ' class="is-enough"' : ''}><span class="odds-track" aria-hidden="true"><i style="width:${n ? ((h / n) * 100).toFixed(1) : 0}%"></i></span><b class="data-number">${num(h)}</b><small class="data-number">/${num(n)}</small></td>`;
  const body = (rows, need) => rows.map(([label, shares], i) => `<tr><th scope="row">${esc(label)}</th>${shares.map((s, y) => cell(s, y + 1 === need[i])).join('')}</tr>`).join('');
  const need = bands.map(b => b[2]), pace = [['onplan', L('ทันแผนหรือเร็วกว่า', 'On or ahead of plan')], ['behind', L('ช้ากว่าแผนไม่ถึง 10%', 'Under 10 points behind')], ['far', L('ช้ากว่าแผน 10% ขึ้นไป', '10 points behind or more')]];
  return `<h3 class="chart-subhead is-second">${L('งานทางหลวงที่กำลังสร้าง เสร็จเมื่อไร', 'Highway works under way: when they finish')}</h3>
    <p class="chart-lead">${esc(L(`งานที่คืบหน้าไม่ถึง 25% เผื่ออีก ${bands[0][2]} ปี เกินครึ่งทางแล้วเผื่อ ${bands[2][2]} ปี`, `Under 25% done, allow ${bands[0][2]} more years; past halfway, allow ${bands[2][2]}`))}</p>
    <div class="ahead-grid is-works">
      <section class="is-wide"><table class="works"><caption>${L('สัญญาที่เสร็จภายในกี่ปีหลังรายงาน', 'Contracts finished within so many years of a report')}</caption><thead><tr><th scope="col">${L('คืบหน้า', 'Done')}</th>${years.map(y => `<th scope="col">${esc(L(`${y} ปี`, `${y} ${plural(y, 'year', 'years')}`))}</th>`).join('')}</tr></thead>
        <tbody>${body(bands.map(([lo, hi, , shares]) => [bandText([lo, hi]), shares]), need)}</tbody>
        <tbody class="is-part"><tr><th colspan="5" scope="rowgroup">${esc(L(`เฉพาะทางแนวใหม่และเลี่ยงเมือง ${num(newRoads.contracts)} สัญญา`, `New roads and bypasses alone, ${num(newRoads.contracts)} contracts`))}</th></tr>${body(bands.map(([lo, hi], i) => [bandText([lo, hi]), newRoads.bands[i]]), need)}</tbody></table></section>
      <section><h3>${L('ถึงวันสิ้นสุดสัญญาแล้วยังไม่เสร็จ', 'Still unfinished after the contract end')}</h3><ul class="age-list">${bar(L('ทุกสัญญา', 'All contracts'), hit, of)}${pace.map(([k, label]) => bar(label, ...overdue.pace[k])).join('')}</ul>
        <p class="hint">${esc(L(`นับในรายงาน พ.ย. ถัดจากวันสิ้นสุดแรกในสัญญา อีกหนึ่งปีต่อมายังไม่เสร็จ ${oddsText({hit: overdue.yearOn[0], of: overdue.yearOn[1]})}`, `Counted in the November report after the first end date; a year later still ${oddsText({hit: overdue.yearOn[0], of: overdue.yearOn[1]})}`))}</p></section>
    </div>
    ${notes([
    [L('ช่องขอบเข้ม', 'Framed cell'), L('เวลาแรกที่สัญญาอย่างน้อย 8 ใน 10 เสร็จแล้ว ใช้เป็นคำว่า “เผื่อถึง” ของถนนแต่ละสาย', 'the first time by which at least eight in ten were finished; it gives each road its “allow until”')],
    [L('วัดจาก', 'Measured on'), L(`${source.th} ${num(c.contracts)} สัญญาทั่วประเทศ อ่านทุกเดือน พ.ย.`, `${source.en}: ${num(c.contracts)} contracts across the country, read each November`)],
    [L('ทดสอบแล้ว', 'Tested'), L(`เวลาที่ได้จากรายงานปี ${yearText(test.learned[0])}–${yearText(test.learned[1])} ใช้กับปี ${yearText(test.later[0])}–${yearText(test.later[1])} ตรง ${oddsText({hit: test.held, of: test.of})} ช่วงไม่ถึง 25% ยังทดสอบไม่ได้จนถึงรายงานปี ${yearText(reports[1] + 1)}`, `the times found in the ${test.learned[0]}–${test.learned[1]} reports held for ${oddsText({hit: test.held, of: test.of})} in ${test.later[0]}–${test.later[1]}; the band under 25% cannot be tested before the ${reports[1] + 1} report`)],
    [L('พลาดได้', 'May miss'), L(`สัญญาที่หายจากรายงานนับว่าเสร็จ ${num(gone[0])} สัญญาหายไปตอนคืบหน้าไม่ถึง ${gone[1]}% · หน่วยงานอื่นยังไม่มีรายงานย้อนหลังให้วัด จึงไม่มี “เผื่อถึง”`, `a contract that leaves the reports counts as finished; ${num(gone[0])} left with under ${gone[1]}% done · other agencies have no run of reports to measure, so their roads carry no “allow until”`)],
  ])}`;
}

/**
 * Two lists: the new roads that are not there yet, those being built first; and the decrees within their term on one time
 * axis, the term as a bar and the agency's date as a mark. `roadsFirst` for whoever opens branches.
 */
export function comingHtml({within, list, rowOf, today, highways, selectedId = '', roadsFirst = false}) {
  if (!within.length && !list.length) return `<div class="chart-empty"><p>${esc(L('ไม่มีฉบับที่ยังไม่ครบอายุ หรือถนนที่ยังมาไม่ถึงในตัวกรองนี้', 'No decree within its term and no road still to come in this filter'))}</p></div>`;
  const parts = [roadList(list, {highways, today, selectedId}), termList(within, list, rowOf, today, selectedId)];
  return (roadsFirst ? parts : parts.reverse()).join('')
    + `<p class="chart-source">${esc(L('วันที่ของหน่วยงานเป็นเป้า ไม่ใช่วันเปิดจริง · อายุคำนวณจากตัวบท ไม่ใช่สถานะทางกฎหมาย · % คือส่วนของแนวที่มีถนนแล้ว จาก OpenStreetMap และแนวของกรมทางหลวงกับกรมทางหลวงชนบท 23 ธ.ค. 2569 · รถ: กรมทางหลวง ปี 2568', 'An agency’s date is an aim, not the opening · terms are computed from the decree’s text and are not a legal status · % is the part of the zone with a road, from OpenStreetMap and the lines of the two highway departments, 23 Dec 2026 · traffic: Department of Highways, 2025'))}</p>`;
}
/** The next years as one axis: the agency's date, the time to allow for, and the budget years of the plan. */
function roadAxis(today) {
  const a = Date.parse(today), first = Number(today.slice(0, 4)), end = first + 5, b = Date.UTC(end, 0, 1), x = iso => Math.max(0, Math.min(100, ((Date.parse(iso) - a) / (b - a)) * 100)), years = [];
  for (let y = first; y < end; y++) { const from = x(`${y}-01-01`), to = x(`${y + 1}-01-01`); years.push({y, from, mid: (from + to) / 2, wide: to - from > 12}); }
  const grid = years.slice(1).map(v => `<i class="due-grid" style="left:${v.from.toFixed(2)}%"></i>`).join(''), inside = iso => iso >= today && Date.parse(iso) <= b;
  return {
    head: `<div class="late-axis" aria-hidden="true"><div>${years.filter(v => v.wide).map(v => `<span style="left:${v.mid.toFixed(2)}%">${yearText(v.y)}</span>`).join('')}</div></div>`,
    track({project, allow}) {
      const due = lastDay(project?.due?.[0]), marks = [];
      if (allow) { const from = x(inside(due) ? due : today); marks.push(`<i class="late-allow" style="left:${from.toFixed(2)}%;width:${(x(lastDay(allow.until)) - from).toFixed(2)}%"></i>`); }
      // A budget year runs from October of the year before.
      if (!project?.due && project?.plan) { const from = `${project.plan[0] - 1}-10-01`, to = `${project.plan[1]}-09-30`; marks.push(Date.parse(from) >= b ? '<i class="late-later"></i>' : `<i class="late-plan${Date.parse(to) > b ? ' goes-on' : ''}" style="left:${x(from).toFixed(2)}%;width:${(x(to) - x(from)).toFixed(2)}%"></i>`); }
      if (inside(due)) marks.push(`<i class="due-aim" style="left:${Math.min(99, x(due)).toFixed(2)}%"></i>`);
      return `<span class="late-track" aria-hidden="true">${grid}${marks.join('')}</span>`;
    },
  };
}
function roadList(list, {highways, today, selectedId}) {
  if (!list.length) return '';
  const axis = roadAxis(today);
  const row = x => {
    const {d, row: r, state, project, allow} = x, due = dueText(project, today), h = busiest(r, highways), share = r.today === undefined ? '' : L(`มีถนนแล้ว ${num(Math.round(r.today * 100))}%`, `${num(Math.round(r.today * 100))}% there`);
    return `<li><button type="button" class="late-row${d.id === selectedId ? ' is-selected' : ''}" data-action="decree" data-id="${esc(d.id)}"><span class="late-name">${roadLabelHtml({d, row: r}, 'due-name')}<small>${esc(`${d.provinces.map(provinceName).join(' · ')} · ${L('ประกาศ', 'decreed')} ${yearText(d.year)}`)}</small></span><span class="late-state">${esc(project ? L(project.th, project.en) : share || stateName(state))}</span>${axis.track(x)}<span class="late-due">${dueHtml(due, allow, x.group === 'building' ? undefined : '')}</span><span class="late-cars">${h ? `<b class="data-number">${num(h.last)}</b><small>${esc(L(`คัน/วัน ${roadName(h)}`, `a day, ${roadName(h)}`))}</small>` : ''}</span></button></li>`;
  };
  let headed = false;
  const group = (title, items) => { if (!items.length) return ''; const head = headed ? '' : axis.head; headed = true; return `<div class="late-head"><h3 class="chart-subhead">${esc(title)}</h3>${head}</div><ol class="late-list">${items.map(row).join('')}</ol>`; };
  const of = g => list.filter(x => x.group === g), n = g => num(of(g).length), soon = of('waiting').filter(x => !x.far), far = of('waiting').filter(x => x.far), from = far.length ? yearText(Math.min(...far.map(x => x.project.plan[0]))) : '';
  return group(L(`กำลังก่อสร้าง ${n('building')} สาย`, `Being built: ${n('building')}`), of('building')) + group(L(`ยังไม่เห็นงานก่อสร้าง ${num(soon.length)} สาย`, `No building in sight: ${num(soon.length)}`), soon)
    + group(L(`แผนวางงบไว้ตั้งแต่ปี ${from} ขึ้นไป ${num(far.length)} สาย`, `Budget planned for ${from} or later: ${num(far.length)}`), far)
    + group(L(`แผนของหน่วยงานตัดออกแล้ว ${n('stopped')} สาย`, `Dropped from the agency’s plan: ${n('stopped')}`), of('stopped')) + group(L(`ประกาศเกิน ${OLD_YEARS} ปี ยังไม่มีถนน ${n('old')} สาย ไม่นับเป็นถนนที่กำลังมา`, `Decreed over ${OLD_YEARS} years ago, still no road: ${n('old')}, not counted as on the way`), of('old'))
    + `<p class="chart-legend"><span class="legend-item"><i class="due-key is-aim" aria-hidden="true"></i>${L('วันที่หน่วยงานให้ไว้', 'Date given by the agency')}</span><span class="legend-item"><i class="due-key is-allow" aria-hidden="true"></i>${L('ช่วงที่ควรเผื่อ จากงานทางหลวงที่คืบหน้าเท่ากัน', 'Time to allow, from highway works equally far along')}</span><span class="legend-item"><i class="due-key is-plan" aria-hidden="true"></i>${L('ปีงบในแผน', 'Budget years planned')}</span></p>`;
}
function termList(within, list, rowOf, today, selectedId) {
  if (!within.length) return '';
  const state = new Map(list.map(x => [x.d.id, x])), dueOf = d => lastDay(rowOf(d)?.project?.due?.[0]);
  const starts = within.map(d => d.from || d.date), ends = within.flatMap(d => [d.end, dueOf(d)]).filter(Boolean), a = Date.parse(starts.reduce((m, v) => (v < m ? v : m))), b = Date.parse(ends.reduce((m, v) => (v > m ? v : m)));
  const x = iso => ((Date.parse(iso) - a) / (b - a)) * 100, years = [];
  for (let y = new Date(a).getUTCFullYear() + 1; y <= new Date(b).getUTCFullYear(); y++) years.push(y);
  const grid = years.map(y => `<i class="due-grid" style="left:${x(`${y}-01-01`).toFixed(2)}%"></i>`).join('');
  return `<h3 class="chart-subhead">${esc(L(`พ.ร.ฎ. ที่ยังไม่ครบอายุ ${num(within.length)} ฉบับ`, `Decrees within their term: ${num(within.length)}`))}</h3>
    <div class="due-axis" aria-hidden="true"><span></span><div>${years.map(y => `<span style="left:${x(`${y}-01-01`).toFixed(2)}%">${yearText(y)}</span>`).join('')}</div><span></span></div>
    <ol class="due-list">${within.map(d => {
      const left = daysBetween(today, d.end), s = state.get(d.id), due = dueOf(d) ? dueText(rowOf(d).project, today) : null;
      return `<li><button type="button" class="due-row${d.id === selectedId ? ' is-selected' : ''}" data-action="decree" data-id="${esc(d.id)}">${nameHtml(d.name, 'span', 'class="due-name"')}
        <span class="due-track">${grid}<i class="due-bar" style="left:${x(d.from).toFixed(2)}%;width:${(x(d.end) - x(d.from)).toFixed(2)}%;--kind-color:var(--${kindToken(d.kind)}-fill)"></i><i class="due-today" style="left:${x(today).toFixed(2)}%"></i>${due ? `<i class="due-aim" style="left:${Math.min(99.4, x(dueOf(d))).toFixed(2)}%" title="${esc(due.text)}"></i>` : ''}</span>
        <span class="due-end"><b>${esc(dateText(d.end))}</b><small>${esc(L(`อีก ${num(left)} วัน`, `${num(left)} ${plural(left, 'day', 'days')} left`))}${s ? ` · ${esc(stateName(s.state))}` : ''}</small></span></button></li>`;
    }).join('')}</ol>
    <p class="chart-legend"><span class="legend-item"><i class="due-key is-bar" aria-hidden="true"></i>${L('อายุ พ.ร.ฎ.', 'Term of the decree')}</span><span class="legend-item"><i class="due-key is-today" aria-hidden="true"></i>${esc(L(`วันนี้ ${dateText(today)}`, `Today, ${dateText(today)}`))}</span><span class="legend-item"><i class="due-key is-aim" aria-hidden="true"></i>${L('วันที่หน่วยงานให้ไว้', 'Date given by the agency')}</span></p>`;
}

/** Where the counts of a highway point went in the years after: the range of eight in ten, the middle, and the test. */
export function trafficHtml(meta, cases) {
  const {change, test} = meta, span = 1.8, x = v => `${((v / span) * 100).toFixed(2)}%`, share = v => `${v >= 1 ? '+' : '−'}${num(Math.round(Math.abs(v - 1) * 100))}%`;
  const rows = [1, 2, 3, 4, 5].map(h => { const [lo, mid, hi] = change[h]; return `<li class="range-row"><span>${esc(L(`อีก ${h} ปี`, `${h} ${plural(h, 'year', 'years')} on`))}</span><span class="range-track"><i class="range-now" style="left:${x(1)}"></i><i class="range-bar" style="left:${x(lo)};width:${(((hi - lo) / span) * 100).toFixed(2)}%"></i><i class="range-mid" style="left:${x(mid)}"></i></span><span class="range-value data-number">${share(lo)} … ${share(hi)}</span></li>`; }).join('');
  const place = c => `<li><strong>${esc(L(...c.place))}</strong>${[[c.old, L(`ถนนเดิม ทล.${c.old.road}`, `Old road, Hwy ${c.old.road}`)], [c.new, L(`ทางเลี่ยงเมือง ทล.${c.new.road}`, `Bypass, Hwy ${c.new.road}`)], ...(c.beside ? [[c.beside, L('ช่วงถัดไปบนถนนเดิม', 'Next stretch of the old road')]] : [])].map(([o, label]) => `<div class="case-line"><span>${esc(label)}<small>${esc(`${L('กม.', 'km')} ${o.km}`)}</small></span>${spark(o.counts, {width: 200, height: 44})}<span class="data-number">${o.counts[2] ? `${num(o.counts[2])} → ` : ''}${num(o.counts[8])}</span></div>`).join('')}</li>`;
  return `<p class="chart-lead">${esc(L(`3 ปีต่อมา รถบนทางหลวง 8 ใน 10 จุดอยู่ระหว่าง ${share(change[3][0])} ถึง ${share(change[3][2])} ของวันนี้ ค่ากลาง ${share(change[3][1])}`, `Three years on, eight in ten highway points stood between ${share(change[3][0])} and ${share(change[3][2])} of the count, ${share(change[3][1])} at the middle`))}</p>
    <div class="ahead-grid is-traffic"><section><h3>${L('ช่วงที่รถเปลี่ยนไป', 'How far counts moved')}</h3><ol class="range-list">${rows}</ol></section>
    <section><h3>${L('เมื่อทางเลี่ยงเมืองเปิด', 'When a bypass opened')}</h3><ol class="case-list">${cases.map(place).join('')}</ol><p class="hint">${esc(L('ตัวเลขคือปี 2562 → 2568 สองแห่งที่นับจุดเดิมทุกปี ไม่ใช่ค่าเฉลี่ยของทุกเมือง', 'Figures are 2019 → 2025: two places counted at the same points, not an average of all towns'))}</p></section></div>
    ${notes([
    [L('แท่ง', 'Bar'), L('8 ใน 10 จุดอยู่ในช่วงนี้ · ขีดหนาคือค่ากลาง · เส้นประคือจำนวนวันนี้', 'eight in ten points stood in this range · thick mark: the middle · dashed line: today’s count')],
    [L('วัดจาก', 'Measured on'), L(`${meta.source.th} จุดนับเดิมทุกปี ${num(meta.complete)} จุด คัน/วัน ไม่รวมจักรยานยนต์`, `${meta.source.en}: ${num(meta.complete)} points counted at the same place every year, vehicles a day, motorcycles not included`)],
    [L('ทดสอบแล้ว', 'Tested'), L(`ช่วงที่เรียนจากปี ${yearText(test.learnedOn[0])}–${yearText(test.learnedOn[1])} ครอบค่าจริงปี ${yearText(test.to)} ได้ ${num(Math.round(test.heldShare * 100))}% ของจุด`, `the range learned on ${test.learnedOn[0]}–${test.learnedOn[1]} held ${num(Math.round(test.heldShare * 100))}% of points in ${test.to}`)],
    [L('ไม่ลากเส้นต่อ', 'No trend line'), L(`เส้นแนวโน้มคลาดค่ากลาง ${num(Math.round(test.lineMedianError * 100))}% มากกว่าถือค่าล่าสุดซึ่งคลาด ${num(Math.round(test.holdLastMedianError * 100))}%`, `it missed by ${num(Math.round(test.lineMedianError * 100))}% at the middle, more than keeping the last count, ${num(Math.round(test.holdLastMedianError * 100))}%`)],
  ])}`;
}
