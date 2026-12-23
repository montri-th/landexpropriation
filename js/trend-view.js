/**
 * Land Expropriation · decrees by year (data/trend/expropriation-decrees.json, `citymeter-trend/1`), read with the shared
 * trend module (citymeter-shell, js/shell/trend.js) the way every demo reads a series: the question, the sentence, the
 * chart, the source line, the table behind “ดูเป็นตาราง”, then the range chips. No direction is claimed for this
 * measure (direction rule `none`): the number of decrees a year follows the projects and the law, not a trend.
 */
import {summaryText, chartHtml, badgeHtml, tableHtml, chipsHtml, chipsOf, direction, TREND_SCHEMA} from './shell/trend.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

/** A trend document's own check of what this page relies on: the schema, one segment, every point a [period, value, state]. */
export function validTrend(doc) {
  if (!doc || doc.schema !== TREND_SCHEMA || !doc.measure?.id || !doc.time?.start || !Array.isArray(doc.segments) || !doc.segments.length) return false;
  const STATES = ['measured', 'measured_zero', 'no_data', 'out_of_scope', 'suppressed', 'not_yet'];
  return Object.entries(doc.areas || {}).every(([at, points]) => /^(TH|[A-Z]{2,4}(\/[A-Z]\/[0-9A-Za-z-]+)*)$/.test(at) && Array.isArray(points)
    && points.every(p => Array.isArray(p) && /^\d{4}(-\d{2})?$/.test(p[0]) && STATES.includes(p[2]) && (p[2] === 'measured' || p[2] === 'measured_zero' ? Number.isFinite(p[1]) : p[1] === null)
      && (p[2] !== 'measured_zero' || p[1] === 0)));
}

/** The chip a block opens with: the longest window the reading offers (ทั้งหมด), or the caller's when it fits. */
export function chipFor(doc, at, chip) {
  const ids = chipsOf(doc, at);
  return ids.includes(chip) ? chip : ids.includes('all') ? 'all' : ids[0] || 'all';
}

/**
 * One reading in the order of the module's layout: the question, the sentence, the chart, the badge, the source line,
 * the page's own lines, the table behind “ดูเป็นตาราง”, then the range chips.
 */
export function trendBlockHtml(doc, at, {chip, lang = 'th', nameOf = a => a, extra = [], source = ''} = {}) {
  const e = lang === 'en';
  const c = chipFor(doc, at, chip);
  const question = e ? doc.display?.questionEn : doc.display?.question;
  const lines = extra.filter(Boolean).map(t => `<p class="trend-notes">${esc(t)}</p>`).join('');
  return `<section class="trend" data-schema="${TREND_SCHEMA}" data-measure="${esc(doc.measure.id)}" data-scale="${esc(doc.display?.scale || 'landometer-series-10-v8')}">`
    + (question ? `<p class="trend-question">${esc(question)}</p>` : '')
    + `<p class="trend-summary">${esc(summaryText(doc, at, {chip: c, lang, nameOf}))}</p>`
    + chartHtml(doc, at, {chip: c, lang, nameOf})
    + badgeHtml(direction(doc, at, {chip: c}), {lang})
    + lines
    + (source ? `<p class="trend-source">${esc(source)}</p>` : '')
    + `<details class="trend-table-fold"><summary>${e ? 'Show as a table' : 'ดูเป็นตาราง'}</summary>${tableHtml(doc, at, {chip: c, lang, nameOf})}</details>`
    + chipsHtml(doc, at, {chip: c, lang})
    + '</section>';
}
