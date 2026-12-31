#!/usr/bin/env python3
"""Полный набор рисунков знаков ПДД Беларуси с Викисклада — про запас (решение владельца 31.12.2026).

  python3 tools/signs/fetch-all.py            # качать, пока не кончится список
  python3 tools/signs/fetch-all.py --status   # только показать, сколько есть и сколько осталось

Список — data/signs/all/numbers.json: белорусский номер знака → файл (таблица со страницы «Road signs in Belarus»
английской Википедии; номера в Беларуси и России не совпадают, поэтому ключ — белорусский номер).
Файлы кладутся в data/signs/all/svg/, сведения об авторе и лицензии каждого — в data/signs/all/credits.json.

Викисклад ограничивает автоматические запросы: отдаёт около десяти файлов и отвечает «429». Это правило сервиса,
скрипт его не обходит: подпись клиента общая, один файл в 45 секунд, после отказа — сон 40 минут и продолжение
с того же места. Уже скачанное пропускается, так что прерванный запуск можно просто повторить.
В игру файл попадает только после сверки глазами и записи в data/signs/list.json (tools/bake-signs.mjs).
"""
import json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'data', 'signs', 'all')
UA = {'User-Agent': 'minsk-drive-game-tools/1.0 (open-source hobby project)'}
STEP, REST = 45, 40 * 60
numbers = json.load(open(os.path.join(ROOT, 'numbers.json'), encoding='utf-8'))
files = sorted({e['file'] for v in numbers.values() for e in v})
svg = os.path.join(ROOT, 'svg'); os.makedirs(svg, exist_ok=True)
credits_path = os.path.join(ROOT, 'credits.json')
credits = json.load(open(credits_path, encoding='utf-8')) if os.path.exists(credits_path) else {}
path = lambda f: os.path.join(svg, f.replace(' ', '_'))
have = lambda f: os.path.exists(path(f)) and b'<svg' in open(path(f), 'rb').read(800)
say = lambda *a: print(time.strftime('%H:%M:%S'), *a, flush=True)

def get(url):
    """Ответ сервера или None при отказе «слишком много запросов»."""
    try: return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()
    except urllib.error.HTTPError as e:
        if e.code in (429, 503): return None
        raise

def rest(): say(f'отказ сервиса — пауза {REST // 60} мин'); time.sleep(REST)

left = [f for f in files if not have(f)]
if '--status' in sys.argv:
    print(f'файлов в списке {len(files)}, скачано {len(files) - len(left)}, осталось {len(left)}; сведений об авторах {len(credits)}'); sys.exit()
say(f'в списке {len(files)}, осталось {len(left)}')
# адреса, авторы и лицензии — пакетами по 40 названий
need = [f for f in left if f not in credits or 'url' not in credits[f]]
for i in range(0, len(need), 40):
    q = {'action': 'query', 'titles': '|'.join('File:' + t for t in need[i:i + 40]), 'prop': 'imageinfo', 'iiprop': 'url|extmetadata', 'iiextmetadatafilter': 'LicenseShortName|Artist', 'format': 'json', 'maxlag': '5'}
    while True:
        raw = get('https://commons.wikimedia.org/w/api.php?' + urllib.parse.urlencode(q))
        if raw is not None: break
        rest()
    for p in json.loads(raw)['query']['pages'].values():
        t = p['title'][5:]; ii = (p.get('imageinfo') or [None])[0]
        if not ii: credits[t] = {'missing': True}; continue
        em = ii.get('extmetadata', {})
        credits[t] = {'url': ii['url'], 'page': ii.get('descriptionurl'), 'license': em.get('LicenseShortName', {}).get('value'), 'author': re.sub(r'\s+', ' ', re.sub('<[^>]+>', '', em.get('Artist', {}).get('value', ''))).strip()[:120]}
    json.dump(credits, open(credits_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1); time.sleep(STEP)
for f in left:
    c = credits.get(f) or {}
    if 'url' not in c: say('нет на Викискладе:', f); continue
    while True:
        data = get(c['url'])
        if data is not None: break
        rest()
    if b'<svg' not in data[:800]: say('не svg, пропущен:', f); continue
    open(path(f), 'wb').write(data); say('ok', f, len(data)); time.sleep(STEP)
say('готово: скачано', sum(have(f) for f in files), 'из', len(files))
