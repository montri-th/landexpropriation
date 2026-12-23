/**
 * Breadcrumb — ประเทศไทย › จังหวัด, through the shared shell (js/shell/breadcrumb.js, citymeter-shell).
 *
 * The province crumb links its production page /v3/citymeter/{code}; production has no land expropriation dataset, so
 * the links carry no `d`. A decree is an item: it is the panel's heading, never a crumb. A decree that names several
 * provinces shows a province only when the province filter is set.
 */
import {provinceByCode} from './provinces-list.js';
import {buildBreadcrumb as shellBreadcrumb, renderBreadcrumb, breadcrumbText} from './shell/breadcrumb.js';

const shellProvince = code => { const p = provinceByCode(code); return p ? {code: p.code, th: p.th} : null; };

/** Pure model. `provinceCode`: the decree's or the filter's province. */
export const buildBreadcrumb = ({provinceCode = ''} = {}) => shellBreadcrumb({province: provinceByCode(provinceCode)?.code || ''}, {dataset: '', provinceByCode: shellProvince});

export {renderBreadcrumb, breadcrumbText};
