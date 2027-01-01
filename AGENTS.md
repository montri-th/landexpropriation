# CityMETER Land Expropriation — rules for whoever changes this repository

Read `PRODUCT_STATEMENT.md` and `DATA_METHOD.md` before changing what the first screen argues or how a number is counted.

## Words that must not drift

- A zone is a **survey zone** (เขตสำรวจ). Never write that land inside it was expropriated, and never call a drafted line the legal boundary. The limits line stays in every decree's panel.
- A term is a **date** computed on the reader's day in Thailand (`js/model.js` `termOf`), never a stored or legal status. From the anniversary on, a decree is past its term.
- A decree without a line is listed and linked, never drawn or guessed. A sheet that cannot be read says so; it is never 0.
- Every number states its dataset, source, date and boundary somewhere on the same screen.

## Who reads it, and what the first screen argues

- Four readers, one row of chips (`ROLES` in `js/ahead.js`): `branch` (whoever opens roadside branches: petrol stations, drive-thrus, roadside stores — the default), `land`, `bank`, `local`. A role changes the question and the number under the buttons (`roleAnswer`), the first finding, the list, what the map speaks of (`js/topics.js` `topicOf`: thick lines, labels, legend, province chips, camera), the order of an open decree and the suggestions before signing. It never changes a measured figure. A press on a chip must change something a reader sees at once, on a phone too (at the owner's request, 2026-12-30).
- For `branch` the map speaks of the new roads on their way: a thick line = being built, a dashed one = no building in sight, every other zone a faint line that can still be pressed. For the other roles a thick line is a decree within its term. The legend prints which one is on.
- The printed map is off when a decree opens (`mapOn`): it is how a reader checks a line, one press away, not what the page opens with.

## Looking ahead

- Every look ahead stands on what already happened, written as a count of a total (“17 จาก 18”), with its test on past years on the same screen. No trend line for traffic (it did worse than the last count), no sales, no footfall, people only to 2573 and only for whole districts.
- Building in sight = a road tagged as under construction along three tenths of the zone. Roads only proposed do not count. Road in place = six tenths (`BAR`).
- `roadState`: the agency's word stands before the map's. `roadsNotThere` sorts the rest: building, waiting, stopped, old. A project decreed again is one road (`newerOf`); over fifteen years without a road or news is not “on its way”.
- A date of an agency is an aim. Keep the three kinds apart: open, finish, contract; a day already behind says so and no longer orders the list. Budget years of the national plan are neither: a road whose budget begins over four years on (`FAR_YEARS`) gets a group of its own.
- “เผื่อถึง” (`allowance`) is the page's reckoning, never the agency's: it stands after the agency's date, only for roads the Department of Highways reports on, from the slowest section, with the count behind it beside it. It must not appear for another agency until that agency's own reports have been followed for as long.
- A checked point is inside, at the edge (within the line's own margin, `lineMargin`), or so many metres outside. Never write that a plot is clear: always list the decrees of its district that have no line.
- Suggestions stay under their own heading (ข้อเสนอก่อนเซ็น), apart from what was measured, and are never legal or investment advice.
- `data/decree-notes.json` (`scripts/build-decree-notes.py`): what was looked up for the decrees within their term. “Not found” is never written as “none”; nobody is named; look again when a decree comes into force and at every data round.
- `node scripts/build-line-error.mjs` writes `data/line-error.json` from `data/boundaries.json`: run it whenever a line or a reading changes (`--check` compares every byte).
- `scripts/build-ahead.py` writes `data/ahead.json`, `data/highways.json` and `data/districts.json`; tests hold the shares, so a rebuild that moves them must say why in `DATA_METHOD.md` §10.

## Who stands in a zone, who stands to gain, and the past

- `data/impact.json` and `data/impact-places.json` come from `scripts/build-impact.mjs`, which reads clones of the sibling demos with their own code (`scripts/family-places.mjs`). The commits it read are in the file. Rebuild after those demos release data; it is the last demo of a round to be built, since nothing reads from it.
- Words: “ในเส้นร่าง” (inside the drafted line) and “ริมเขต” (at its edge, within `lineMargin`), never “ถูกเวนคืน”. The list is what CityMETER knows, not who loses land, and says so beside it. People come from a model: “ราว”, two figures.
- An agency's own count stands apart from ours, with its day, its page, its scope and its own unit (`scripts/official-figures.json`: หลัง, ราย and รายการ are three things). A figure is added there only from a page or a sentence copied from it; targets of one budget year and figures from before a line was surveyed stay out.
- Who stands to gain is this page's conclusion and is labelled so. The gates of a project: a road opens all along and is best where it meets a counted highway; an expressway or motorway only at its ramps (`opensLand`); a railway only at its stations, taken from Transit on the line named in `RAIL`. A highway a railway crosses is no gate.
- A railway that runs is settled: it leaves the lender's list (`watchList` with `railOf`) and shows its stations only.
- The past is a comparison of places, not of one place over time: always beside it, that the roads before and after are different ones, and that the subdistricts as a whole did not grow faster. Never “the road brought”.
- Names of persons are not shown: factories registered to a person are counted without a name.
- On the map a place is a pictogram of the family in a small disc: filled = inside, ring = at the edge, ink ring = outside and near a gate. No other marker is used for them.

## The check view is a contract

An open decree shows its zone, the counted highways and the city around it, and nothing else. What its line stands on comes when a reader asks for it (`proving`): the printed map from the map's own switch; the position not chosen, the check points and today's roads in the map's colour with that map or with the fold on how exact the line is. The check view lays three things in one picture: the drafted line, the gazette's printed map, today's roads.

- While the printed map is on, only that decree's line is drawn, thin, without a halo and in one colour whatever its kind (`CHECK_TOKEN`, the red ink of the categorical set), so it stands apart from the dark ink and the blue roads and the printed boundary stays visible under it.
- `draft` is the line as first placed; `aligned` is the same line after the whole sheet was moved onto the roads. Aligning never redraws a line. The version not chosen is drawn as a dashed line while the proof is on.
- A line placed by the directions of the roads (`method: 'bearing'`) carries `zone`: who accepted the place (`by`), how many times it beat the next best one (`lead`), and how far today's road along the zone sits from its middle after the fit (`after`). `read` is that distance **before** the road helped. Show both, never only the better one.
- The program may accept such a place on its own only when it matches the roads at least 1.4 times better than the next one. Anything below is looked at by a person first (`by: 'eye'`). Do not lower the bar to place more maps.
- A line of `method: 'match'` (`scripts/add-lines.py`) has no sheet on the page: no picture, no switch for one, and the panel opens the gazette at the page of the map (`mapPage`). `zone.seen` lists what agrees with its place, at least two kinds; `zone.by: 'look'` means the pictures were compared by an AI and no person has looked yet, and the panel says exactly that until someone has. `zone.margin` is the metres a wide zone may be off (from the size of a dot on its map): it is never called a measured distance.
- `stale: 1` in `data/ahead.json`: the outline was completed by hand, so the road along it waits to be measured again. The page says so and shows no share.
- `partial: 1` means the line follows only part of the printed outline. The panel says so; never close it by guessing.
- A sheet's picture and its line share one placement (`corners`, `alignedCorners` in `data/boundaries.json`). Never move one without the other.
- A sheet reaches the map through its own `gazette://` address (`js/gazette-overlay.js`), never a `blob:` one: the published site's security policy lets the page fetch only its own files and the map hosts.
- Pictures hold the map frame only: no legend block and no signatures. Check new sheets by eye before adding them.

## Map

- Layer order, bottom to top: province frames, printed map, today's roads, subdistrict frames, zone colour, buildings, the other version (dashed), halo, line, dashed line, hover, hit area, check points, labels. New layers go through `beforeId`.
- Counted highways and the dotted line to the nearest zone come from `js/ahead-map.js`; the highways hide while the printed map is on.
- A zone lies flat on the ground and nothing of it has a height (at the owner's request, 2026-12-30: the curtains that stood on the outlines were hard to read). Thick, dashed and thin say one thing at a time, printed in the legend (see “Who reads it”). Colour = the kind of project (LDS categorical series), always beside its word.
- A strip thinner than `STRIP_PX` on the screen is drawn as the line along its middle (`m`, with its width `w`, in `data/boundaries.json`; `scripts/centre-lines.py` makes both from the drafted outline, so run it after any change of an outline). That line is a way to draw the zone, never the alignment of the road: measure nothing from it and call it nothing but the middle of the zone.
- Seen from above while nothing is open, tilted once a decree or a plot is open, from above again under a printed map (`tilted`); a press on 3D holds from then on, in the address too. The buildings are the family of routes (`js/look.js`): grey, see-through, on the zone's colour and under its lines.
- The distance from the roads uses the exact 41-sample LDS `confidence` table, the same HEX on both themes, on a log scale from 10 to 1,000 m. Do not interpolate, invert or fade it.
- The subdistricts a decree names (`data/places.json`) are drawn only when the reader asks: a solid frame where the line reaches one, a dashed and lightly filled one where it does not, in `series-5-ink`. They sit between today's roads and the survey fill; their names have a source of their own, so a missing font never takes the frames away.
- A line that misses a named subdistrict is a line to look at, never “wrong”: today's frames are simplified and boundaries change. The rule is `REACH_M` (500 m) in `js/model.js`, the same number the data was built with (`places.json` `meta.reachM`).
- Texture memory: at most 18 sheets at a time (5 on a phone), and none narrower than 110 px on screen.

## Family

- `js/shell/`, `navigation.css`, `trend.css` and the control glyphs are the shared `citymeter-shell`: the same bytes in every demo (`js/shell/manifest.json`, `tests/shell.test.js`). Change them everywhere at once or not at all.
- Since release 0.1.1 (citymeter-shell 0.7.6, 2026-12-23) the dataset picker of every demo lists Land Expropriation (Land).
- Since release 0.4.2 (citymeter-shell 0.7.7, 2026-12-24, at the owner's request) the dataset picker lists 15 more demos, each in its dataset registry group — Location: Apparel, Bank, Beauty Clinic, Beauty Stores, Car Service, Cinema and Theatre, Furniture and DIY, Gold Shops, Hobby Stores, Massage and Spa, Nail Salon, Pet, Playground, Salon and Barber, Sport Stores. Only `js/shell/datasets.js`, its manifest and `tests/shell.test.js` change.
- Since release 0.4.3 (citymeter-shell 0.7.8, 2026-12-25, at the owner's request) the dataset picker lists 7 more demos, each in its dataset registry group — Land: Condominium, Shophouse for Rent, Shophouse for Sale; Location: Market and Food Court; Living: Arts and Edutainment, Park, Temple — and the shell carries `js/shell/venue-campus.js` (a mall's whole campus in 3D). This page draws no mall campus: only the shell files change.
- The page writes dynamic text in its own language with `L(thai, english)` (`js/words.js`); fixed text of `index.html` needs an entry in `js/lang-en.js`. `window.__citymeterI18n.missing` must stay empty.
- One version in `package.json`, `design-intent.json` and `handoff/product-brief.json`; one cache tag in `index.html` (`node scripts/stamp-version.mjs YYYYMMDD-rN`).

## Files that may be committed

Public data only. No spreadsheet exports, no private document links or ids, no local paths, no names of private systems. `scripts/build-data.py` stops when it finds one in `data/`.

## Before a release

`npm test`, then open the page at 1440 px and 393 px, light and dark, Thai and English: the overview in each role, a checked point inside, at the edge and outside a zone, a road being built, a one-sheet decree, a many-sheet decree, an old decree with check points, one placed by road directions, one without a line. After publishing, `npm run verify:live`.
- Since release 0.4.5 (citymeter-shell 0.8.1, 2026-12-25, at the owner's request) the dataset picker also lists Resident, in Living.
- Since release 0.4.6 (citymeter-shell 0.8.2, 2026-12-25, at the owner's request) the dataset picker also lists Road Accessibility, in Living.
- Since release 0.4.7 (citymeter-shell 0.9.0, 2026-12-25): the basemap's flat building footprints lie beneath the data colours, no longer above them; `js/shell/market.js` with `market.css` (reading the market) and `js/shell/freshness.js` (sources in their rounds) are in the shell, not used by this page yet.
- Since release 0.4.9 (citymeter-shell 0.10.0, 2026-12-25): the shared shell of the family; the page itself is unchanged.
- Since release 0.4.10 (2026-12-26): citymeter-shell 0.10.1: the dataset picker lists Non-bank, in Location. No data file changes.
- Since release 0.5.1 (2026-12-31): citymeter-shell 0.11.0. `js/find.js` is the register of names a reader may type; `js/shell/finder.js` lists them and opens what a name means, and it keeps the brand or the area that is on. Short links, sharing, places kept in the reader's browser and the next step are the shell's (`links.js`, `share.js`, `keep.js`); the market section says its findings as cards and reads about how many people live round a point (`brief.js`, `residents.js`). A picture never waits for CityMETER's building tiles: `inTime` (`building-units.js`) gives what has come in 2.5 seconds, OpenStreetMap stands in for the rest, and the pass runs once more when they are there. No data file of this page changes.
- Since release 0.5.2 (2026-12-31): citymeter-shell 0.12.0. When the page is left, one line of numbers goes to the site itself (`js/shell/count.js`); `js/shell/tally.js` holds its whole vocabulary, and the site reads nothing outside it. Something new worth counting is a word in `ACTIONS` and a `tally()` where it happens: never a name, a text, an address or a code for a reader. Public files say in short what was asked for and never quote the owner (`tests/shell.test.js` looks). `data/line-error.json` puts the error of every line beside the way it was read, for a reader that does not draw the map; an empty value has not been read and is not zero.
- Since release 0.5.3 (2026-12-31): citymeter-shell 0.13.0. `js/shell/zones.js` says of a kind of place where it gathers, what stands round it more than round other businesses of its districts (`why`) and what customers told those who asked (`asked`); `js/shell/clusters.js` does the same for factories and new companies over subdistricts that touch. Both read the packs of CityMETER · Administrative Area and do nothing on a page that has neither. Say what stands there, never that it is the reason; a name that is not of the registry says it is a draft. Files that do not come are asked for once, and again only when another address opens.
- Since release 0.5.4 (2027-01-01): citymeter-shell 0.14.0. `js/shell/parts.js` reads a register that arrives in parts: the site sends the whole country once, with points to two decimals (about 1 km), and the exact point, the address and the sources of a place in parts by province; the repository keeps the whole file, and a page opened from it asks for nothing. This page's own files arrive whole. `js/shell/count.js` names the page of terms of use beside the line that says use is counted.
- Since release 0.5.0 (2026-12-30, at the owner's request) 374 more decrees have a line (651 in all), and `data/freshness.json` says how old each source is (`js/shell/fresh-line.js` writes it on the page only when a source is late). A decree whose title names only a place takes its kind and short name from the purpose the register read in the decree; what neither states stays “not stated”.
- Since release 0.4.8 (2026-12-25, at the owner's request) the page and the documents it opens have no link to GitHub: a source kept there is named in words, `safeURL` refuses its address, and `tests/no-github-link.test.js` keeps it so.
- Since release 0.5.5 (2027-01-01): The round of January: the places near a line are read again from the demos as they stand on 1 January 2027. citymeter-shell 0.15.0. `mapTrouble` in `js/shell/maplibre-guard.js` turns the error of a map that cannot start into a sentence a reader understands (no WebGL, no memory, no file); `js/shell/market.js` takes its section and its strip away where the site holds no market files (a 404), instead of waiting for them, and says where the register of a kind does not reach (`beyond`), round a point as well: a few known places there are never read as few places; `js/shell/coming.js` is the new block “What opens, grows or closes”: it reads Administrative Area's `data/market/coming.json` (`citymeter-coming/1`) for the open area or within 5 km of the open point, keeps being built, announced, put off and past its date apart, and adds nothing up into a score or a forecast.
- Since release 0.5.6 (2027-01-01): citymeter-shell 0.16.0. `js/shell/datasets.js` lists Condo for Sale (`condosale`), Condo for Rent (`condorent`) and House for Sale (`housesale`), in Land; in `js/shell/links.js` the item of the first two is the condominium (`record`), of the third the estate (`estate`); `js/shell/coming.js` names the page's own place “here” instead of a distance to itself, and keeps a space between a name that ends in a bracket or a figure and the Thai word after it.
