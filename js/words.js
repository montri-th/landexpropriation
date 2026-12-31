/**
 * Words of the page in its two languages, and the small formatters every view shares. Pure apart from LANG.
 *
 * The panels, charts and table are written in the page's language where they are built (`L(thai, english)`), and their
 * hosts carry data-i18n-skip; the fixed text of index.html goes through the shared dictionary (js/lang-en.js). Decree
 * names and gazette titles are the gazette's own Thai and are never translated: `nameHtml` marks them lang="th".
 */
import {LANG} from './shell/i18n.js';
import {provinceByCode} from './provinces-list.js';

export {LANG};
export const EN = LANG === 'en';
export const L = (th, en) => (EN ? en : th);
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const NUMBER = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0}), DECIMAL = new Intl.NumberFormat('en-US', {maximumFractionDigits: 1});
export const num = n => NUMBER.format(n);
export const dec = n => DECIMAL.format(n);
const TH_MONTH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'], EN_MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 2026-12-24 → 24 ธ.ค. 2569 | 24 Dec 2026 (also 2026-12 and 2026). */
export function dateText(iso, en = EN) {
  const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/.exec(String(iso || ''));
  if (!m) return '';
  const y = en ? m[1] : String(Number(m[1]) + 543);
  return [m[3] ? String(Number(m[3])) : '', m[2] ? (en ? EN_MONTH : TH_MONTH)[Number(m[2]) - 1] : '', y].filter(Boolean).join(' ');
}
export const yearText = y => String(EN ? y : Number(y) + 543);
export const provinceName = code => { const p = provinceByCode(code); return p ? (EN ? p.en : p.th) : code; };
/** “12 ม.” · “1.8 กม.” */
/** Metres in words; the unit never leaves its number at the end of a line. */
export const metresText = m => (m >= 10000 ? `${dec(m / 1000)}\u00a0${L('กม.', 'km')}` : `${num(m)}\u00a0${L('ม.', 'm')}`);
export const plural = (n, one, many) => (Number(n) === 1 ? one : many);

/** A name as the gazette writes it: Thai on both pages, marked so a screen reader reads it as Thai. */
export const nameHtml = (text, tag = 'span', attrs = '') => `<${tag}${EN ? ' lang="th" translate="no"' : ''}${attrs ? ` ${attrs}` : ''}>${esc(text)}</${tag}>`;

/** What a decree is called: its English name on the English page where one was found (data/decree-notes.json), else as the gazette writes it. */
export const decreeTitle = d => (EN && d.note?.name ? d.note.name[0] : d.name);
export const decreeHtml = (d, tag = 'span', attrs = '') => (EN && d.note?.name ? `<${tag}${attrs ? ` ${attrs}` : ''}>${esc(d.note.name[0])}</${tag}>` : nameHtml(d.name, tag, attrs));

const safeURL = value => { try { const u = new URL(value); return u.protocol === 'https:' && !/(^|\.)github(usercontent)?\.com$/.test(u.hostname) ? u.href : ''; } catch { return ''; } };
export function link(url, label, cls = 'source-link') {
  const u = safeURL(url);
  return u ? `<a class="${cls}" href="${esc(u)}" target="_blank" rel="noopener">${esc(label)}</a>` : '';
}

/** The kinds of project: the LDS categorical series token that names each (identity, never a scale). */
export const KIND_TOKEN = Object.freeze({road: 'series-8', rail: 'series-2', expressway: 'series-1', water: 'series-7', airport: 'series-10', other: 'series-9'});
export const kindToken = id => KIND_TOKEN[id] || 'series-9';
export const kindSwatch = id => `<i class="kind-swatch" style="--kind-color:var(--${kindToken(id)}-fill)" aria-hidden="true"></i>`;

/** While a line is checked against its printed map it has one colour whatever its kind: the red ink of the categorical set,
 * apart from the map's dark ink and the blue of today's roads on both themes. */
export const CHECK_TOKEN = 'series-1-ink';

export const METHOD_TEXT = Object.freeze({
  agency: ['เส้นจากหน่วยงาน', 'Line published by the agency'],
  grid: ['ตารางพิกัดที่พิมพ์บนแผนที่', 'Grid printed on the map'],
  roads: ['เทียบทางแยกกับถนนปัจจุบัน', 'Crossings matched to today’s roads'],
  bearing: ['เทียบทิศของถนนทั้งแผ่น', 'Directions of all its roads matched'],
  match: ['เทียบถนน แม่น้ำ ชื่อ และพิกัดบนแผนที่', 'Roads, rivers, names and grid figures matched'],
  aligned: ['ตารางพิกัด แล้วจัดทั้งแผ่นตามถนน', 'Printed grid, then the whole sheet aligned to the roads'],
});
export const methodName = m => L(...(METHOD_TEXT[m] || ['—', '—']));

export const TERM_TEXT = Object.freeze({within: ['ยังไม่ครบอายุ', 'Within its term'], past: ['เลยวันครบอายุแล้ว', 'Past its term'], unknown: ['ยังไม่พบอายุในชุดข้อมูล', 'Term not in the data yet']});
export const termName = t => L(...TERM_TEXT[t]);
export const TERM_TONE = Object.freeze({within: 'term', past: 'neutral', unknown: 'neutral'});

/** “ครบ 4 ปี 24 ธ.ค. 2569 · อีก 1 วัน” */
export function termSentence(d, today, daysBetween) {
  if (d.term === 'unknown') return '';
  const n = daysBetween(today, d.end), when = dateText(d.end);
  if (d.term === 'within') return L(`ครบ ${d.years} ปี ${when} · อีก ${num(n)} วัน`, `${d.years}-year term ends ${when} · ${num(n)} ${plural(n, 'day', 'days')} left`);
  return n === 0 ? L(`ครบ ${d.years} ปีวันนี้ ${when}`, `${d.years}-year term ends today, ${when}`) : L(`ครบ ${d.years} ปีเมื่อ ${when}`, `${d.years}-year term ended ${when}`);
}
