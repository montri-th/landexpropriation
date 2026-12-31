#!/usr/bin/env python3
"""data/decree-notes.json: what was looked up for the decrees still in their term (DATA_METHOD.md, section 10).

    python3 -I scripts/build-decree-notes.py <the research sheet's tab as JSON rows> [--check]

For each decree: the English name of its project and who uses it, whether a court case that names the decree was found, and the
stage of the project with the page that says so. A person's name never goes in. The English sentences of a finding are written in
scripts/decree-notes-en.json, one for each decree with news; the rest say the same thing.
"""
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
CASE = {'none_found', 'filed', 'suspended', 'upheld', 'annulled', 'news_only'}
KIND = {'agency', 'media', 'translated'}
STATE = {'studying', 'acquiring', 'building', 'open', 'on_hold', 'unknown'}


def url(text):
    text = text.strip()
    if text and not re.match(r'https?://[^\s"<>]+$', text):
        raise SystemExit('not an address: ' + text[:80])
    return text


def build(rows):
    said = json.loads((ROOT / 'scripts/decree-notes-en.json').read_text(encoding='utf-8'))['cases']
    known = json.loads((ROOT / 'data/landexpropriation.json').read_text(encoding='utf-8'))
    ends = {r[0]: r[known['cols'].index('end')] for r in known['rows']}
    out = {}
    for r in sorted(rows, key=lambda r: r['id']):
        i = r['id']
        if r['case_status'] not in CASE or r['name_en_kind'] not in KIND or r['project_state'] not in STATE or i not in ends or not re.match(r'\d{4}-\d\d-\d\d$', r['checked_at']):
            raise SystemExit('a row that cannot be read: ' + i)
        case = {'status': r['case_status'], 'url': url(r['case_url_1'])}
        if r['case_status'] != 'none_found':
            case['said'] = said[i]
        out[i] = {'name': [r['project_name_en'].strip(), r['name_en_kind'], url(r['name_en_source_url'])], 'case': case, 'state': [r['project_state'], url(r['project_state_url'])], 'on': r['checked_at']}
    return json.dumps({'schema': 'citymeter-decree-notes/1', 'dataset': 'CityMETER Land Expropriation', 'covers': 'decrees within their term on 31 December 2026', 'checkedOn': max(r['on'] for r in out.values()),
                       'note': {'th': 'ค้นจากหน้าเว็บสาธารณะเมื่อวันที่ใน on: none_found แปลว่าค้นแล้วยังไม่พบการฟ้องร้องเรื่องฉบับนั้น แต่อาจมีที่ยังค้นไม่เจอ · news_only มีข่าวแต่ยังไม่พบว่าศาลรับฟ้องหรือมีคำสั่ง · ชื่ออังกฤษที่เป็น translated เราแปลเอง',
                                'en': 'Looked up on public pages on the day in `on`. none_found: no case that names the decree was found, which does not mean there is none. news_only: there is news, but no case number or court order was found. A name marked translated is our own.'},
                       'rows': out}, ensure_ascii=False, indent=1) + '\n'


text = build(json.loads(Path(sys.argv[1]).read_text(encoding='utf-8')))
path = ROOT / 'data/decree-notes.json'
if '--check' in sys.argv:
    print('same bytes' if path.read_text(encoding='utf-8') == text else 'data/decree-notes.json differs')
else:
    path.write_text(text, encoding='utf-8')
    print(len(json.loads(text)['rows']), 'decrees')
