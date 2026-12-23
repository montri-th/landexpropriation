/**
 * CityMETER · Land Expropriation · page language (citymeter-shell, js/shell/i18n.js). js/app.js imports this module
 * first, so an English page is translated before anything renders. The fixed words of index.html and the control titles
 * are in js/lang-en.js; panels, charts and the table write their own language where they are built (js/words.js `L`) and
 * their hosts carry data-i18n-skip. Province names come from js/provinces-list.js (CityMETER production codes). Decree
 * names and gazette titles have no English in the research master: they stay Thai (keepThai) and are marked lang="th".
 */
import {LANG, registerDictionary, registerNames, keepThai, startTranslation} from './shell/i18n.js';
import {PROVINCE_LIST} from './provinces-list.js';
import WORDS_EN from './lang-en.js';

if (LANG === 'en') {
  registerDictionary(WORDS_EN);
  startTranslation();
  // The English is a draft until reviewed: the help dialog says so.
  const note = () => {
    const intro = document.querySelector('.usage-dialog .help-intro');
    if (!intro || document.getElementById('draft-english-note')) return;
    const p = document.createElement('p');
    p.id = 'draft-english-note';
    p.className = 'help-intro';
    p.textContent = 'English is a draft translation from the Thai. Decree names, gazette titles and districts have no English in the source, so they stay in Thai; the product statement is in Thai.';
    intro.after(p);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', note, {once: true}); else note();
}

/** Register the English the data carries (state = js/app.js state after indexData). */
export function registerDataNames(state) {
  if (LANG !== 'en' || !state?.data) return;
  registerNames(PROVINCE_LIST.filter(p => p.en).map(p => [p.th, p.en]));
  keepThai([...new Set(state.decrees.map(d => d.name))]);
}
