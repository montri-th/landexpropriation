/**
 * CityMETER · Land Expropriation — the names a reader of this page may type (js/shell/finder.js lists them and opens what they name).
 * A decree by the name of its road, line or reservoir; the agency behind it; the kind of project.
 */
import {decodeDecrees} from './model.js';

export const SEARCH_KINDS = Object.freeze([{id: 'agency', auto: true}, {id: 'kind', auto: true}, {id: 'decree'}]);
export const SEARCH_HEADS = Object.freeze([['ทางหลวงพิเศษหมายเลข', 'มอเตอร์เวย์'], ['ทางหลวงแผ่นดินหมายเลข', 'ทล.'], ['ถนน', 'ถ.'], 'โครงการ', 'รถไฟฟ้า', 'อ่างเก็บน้ำ']);
export const SEARCH_HINT = 'ลองชื่อถนน เส้นทาง โครงการ หน่วยงาน หรือจังหวัด';

export function* searchEntries({data, decrees, provinceName = () => []}) {
  for (const a of data.agencies) yield {id: a.id, kind: 'agency', name: a.th, nameEn: a.en};
  for (const k of data.kinds) yield {id: k.id, kind: 'kind', name: k.th, nameEn: k.en};
  for (const d of decrees) yield {id: d.id, kind: 'decree', name: d.name || d.title, ...(d.note?.name ? {nameEn: d.note.name[0]} : {}), within: (d.provinces || []).flatMap(provinceName), province: d.provinces?.[0] || '', provinces: d.provinces, weight: Number(String(d.date || '').slice(0, 4)) || 0, row: d};
}

export function searchNote(entry, {data, provinceName = () => []}) {
  if (entry.kind === 'agency') return 'หน่วยงาน';
  if (entry.kind === 'kind') return 'ประเภทโครงการ';
  const d = entry.row, year = String(d.date || '').slice(0, 4);
  return [data.agencies.find(a => a.id === d.agency)?.th, year ? `พ.ศ. ${Number(year) + 543}` : '', provinceName(d.provinces?.[0])[0]].filter(Boolean).join(' · ');
}

/** The address a name opens, in the shared grammar (js/shell/url.js). */
export const searchAddress = entry => (entry.kind === 'decree' ? `e=decree:${encodeURIComponent(entry.id)}` : `f.${entry.kind}=${encodeURIComponent(entry.id)}`);

/** The files the names come from, and how they are read, for the pictures and titles of shared links. */
export const SEARCH_FILES = Object.freeze({data: 'data/landexpropriation.json', provinces: 'data/provinces.geojson', notes: 'data/decree-notes.json'});
export function searchContext(f) {
  const names = new Map(f.provinces.features.map(p => [p.id || p.properties.code, [p.properties.name, p.properties.nameEn]]));
  return {data: f.data, decrees: decodeDecrees(f.data, new Date().toISOString().slice(0, 10), f.notes), provinceName: code => names.get(code) || []};
}
