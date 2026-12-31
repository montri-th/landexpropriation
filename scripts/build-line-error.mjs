#!/usr/bin/env node
/**
 * data/line-error.json · how far each drafted line may be off, in metres, for a reader that does not draw the map (DATA_METHOD.md, sections 6–8).
 *
 *   node scripts/build-line-error.mjs [--check]
 *
 * Nothing is measured here: the readings are those of data/boundaries.json, put side by side with the way each was taken.
 *   by  `points`  junctions held back when the sheet was placed: how many, the root mean square of their distance, the largest
 *       `ink`     the printed roads against today's, sheet by sheet: the middle reading and the largest of the sheets that could be read
 *       `road`    today's road along a narrow zone, from the middle of the zone: after the last fit, and before that road helped
 *       `dot`     a zone too wide for a road to tell: eight times the size of a dot on the printed map, an allowance and no reading
 *       ``        not read: too few roads on the sheet; `middle` and `high` are null, which is not zero
 *   moved         metres the sheet was then moved onto today's roads: an `ink` reading was taken before that. After the move 61 sheets
 *                 were read on roads held back: middle 22 m, nine in ten within 50 m, 86 m at most. null = left as drafted
 *   allow         the distance within which the page says “at the edge: this line cannot settle it” (js/ahead.js)
 */
import {readFileSync, writeFileSync} from 'node:fs';
import {decodeLines} from '../js/model.js';
import {lineMargin} from '../js/ahead.js';

const ROOT = new URL('../', import.meta.url), OUT = new URL('data/line-error.json', ROOT), read = p => JSON.parse(readFileSync(new URL(p, ROOT), 'utf8'));
const raw = read('data/boundaries.json'), round = x => (Number.isFinite(x) ? Math.round(x) : null), median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };

/** One line → [id, by, middle, high, how many readings, of how many, moved, allow] */
export function errorOf(line) {
  const reads = line.sheets.map(s => s.read).filter(Number.isFinite), allow = [line.aligned ? round(line.moved) : null, lineMargin(line)];
  if (line.zone && Number.isFinite(line.zone.margin)) return [line.id, 'dot', null, round(line.zone.margin), 0, 1, ...allow];
  if (line.zone) return [line.id, Number.isFinite(line.read) ? 'road' : '', round(line.zone.after ?? line.read), round(line.read), Number.isFinite(line.read) ? 1 : 0, 1, ...allow];
  if (line.offBy === 'points' || (Number.isFinite(line.checks?.[1]) && !reads.length)) return [line.id, 'points', round(line.checks[1]), round(line.checks[2]), line.checks[0], line.checks[0], ...allow];
  if (reads.length) return [line.id, 'ink', round(median(reads)), round(Math.max(...reads)), reads.length, line.sheets.length, ...allow];
  return [line.id, '', null, null, 0, line.sheets.length, ...allow];
}

const lines = decodeLines(raw), rows = lines.map(errorOf), by = {}; for (const r of rows) by[r[1] || 'unread'] = (by[r[1] || 'unread'] || 0) + 1;
const text = JSON.stringify({schema: 'citymeter-line-error/1', dataset: 'CityMETER Land Expropriation', source: 'data/boundaries.json', unit: 'm', lines: rows.length, by,
  note: {th: 'เส้นทุกเส้นเป็นร่างที่ลอกจากแผนที่ท้ายพระราชกฤษฎีกา ยังไม่มีหน่วยงานรับรอง ค่านี้บอกว่าเส้นห่างจากถนนปัจจุบันเท่าไรตรงที่วัดได้ ไม่ได้บอกว่าลอกครบหรือที่ดินแปลงใดถูกเวนคืน ช่องว่างคือยังวัดไม่ได้ ไม่ใช่ศูนย์',
    en: 'Every line is a draft traced from the map of the decree; no agency has confirmed it. The figure says how far the line sits from today’s roads where that could be read. It does not say that the tracing is complete, nor that any plot is taken. null has not been read; it is not zero.'},
  ways: {points: {th: 'ทางแยกที่กันไว้ตรวจ: ค่ากลางเป็น RMS ค่าสูงเป็นจุดที่ห่างที่สุด', en: 'junctions held back: middle is the root mean square, high the farthest'}, ink: {th: 'ถนนบนแผนที่เทียบถนนปัจจุบัน: ค่ากลางและค่าสูงของแผ่นที่วัดได้ ก่อนเลื่อนแผ่นให้ตรงถนน (moved)', en: 'printed roads against today’s: middle and high of the sheets that could be read, before the sheet was moved onto the roads (moved)'},
    road: {th: 'ถนนปัจจุบันที่วิ่งไปตามเขต: ค่ากลางหลังจัด ค่าสูงก่อนใช้ถนนนั้นช่วยจัด', en: 'today’s road along the zone: middle after the fit, high before that road helped'}, dot: {th: 'เขตกว้าง วัดด้วยถนนไม่ได้: ค่าสูงเป็นระยะเผื่อจากขนาดจุดบนแผนที่ต้นฉบับ', en: 'a wide zone a road cannot tell: high is an allowance from the size of a dot on the printed map'}},
  afterMove: {sheets: 61, middle: 22, nineInTen: 50, high: 86, basis: {th: 'แผ่นที่เลื่อนแล้ว วัดกับถนนที่กันไว้ไม่ให้ใช้ตอนเลื่อน', en: 'sheets after the move, read on roads that were held back from it'}},
  cols: ['id', 'by', 'middle', 'high', 'readings', 'of', 'moved', 'allow'], rows}).replace(/\],\[/g, '],\n[') + '\n';
if (process.argv.includes('--check')) { const same = readFileSync(OUT, 'utf8') === text; console.log(same ? 'same bytes' : 'data/line-error.json differs'); process.exit(same ? 0 : 1); }
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) { writeFileSync(OUT, text); console.log(rows.length, JSON.stringify(by), text.length); }
