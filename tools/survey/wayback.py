# Архив прошлых выпусков снимков Esri World Imagery (Wayback): то же место в другие годы и времена года —
# без листвы, с другой тенью. Нужен там, где текущий снимок закрыт кронами или тенью дома.
#   python3 tools/survey/wayback.py list <x> <z>                      — какие разные съёмки есть для точки (метры карты); около двух минут
#   python3 tools/survey/wayback.py get <выпуск> <x0> <z0> <x1> <z1> <файл.jpg> [метров на точку = 0.15]
# get печатает границы снимка в градусах (запад юг восток север) — их принимают lane-widths.py, kerb-edge.py и strip.py.
# Дата выпуска — не дата съёмки. Разные съёмки привязаны к местности с разбросом в несколько метров:
# с архивного снимка брать взаимное положение (ширину, форму, где что лежит), а место — по общим приметам с основным снимком.
import sys, math, json, hashlib, time, io, urllib.request
from PIL import Image
UA = {'User-Agent': 'reference-viewer/0.1'}
CONFIG = 'https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json'
get = lambda url: urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read()
lonlat = lambda x, z: (27.5685 + x / 65577, 53.906 - z / 111250)
def tile(lon, lat, zoom):  # дробные номера плитки
    n = 2 ** zoom; return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
cfg = json.loads(get(CONFIG)); url = lambda rel, zoom, row, col: cfg[rel]['itemURL'].replace('{level}', str(zoom)).replace('{row}', str(row)).replace('{col}', str(col))
if sys.argv[1] == 'list':
    x, z = map(float, sys.argv[2:4]); c, r = tile(*lonlat(x, z), 19); seen = {}
    for rel in sorted(cfg, key=lambda k: cfg[k]['itemTitle']):
        try: b = get(url(rel, 19, int(r), int(c)))
        except Exception: continue
        h = hashlib.md5(b).hexdigest()
        if h not in seen: seen[h] = rel; print(cfg[rel]['itemTitle'][-11:-1], 'выпуск', rel, flush=True)
        time.sleep(0.05)
else:
    rel, x0, z0, x1, z1 = sys.argv[2], *map(float, sys.argv[3:7]); out = sys.argv[7]; px = float(sys.argv[8]) if len(sys.argv) > 8 else 0.15
    zoom = 20
    try: get(url(rel, zoom, int(tile(*lonlat(x0, z0), zoom)[1]), int(tile(*lonlat(x0, z0), zoom)[0])))
    except Exception: zoom = 19
    (c0, r0), (c1, r1) = tile(*lonlat(x0, z0), zoom), tile(*lonlat(x1, z1), zoom)
    mosaic = Image.new('RGB', ((int(c1) - int(c0) + 1) * 256, (int(r1) - int(r0) + 1) * 256))
    for col in range(int(c0), int(c1) + 1):
        for row in range(int(r0), int(r1) + 1):
            try: mosaic.paste(Image.open(io.BytesIO(get(url(rel, zoom, row, col)))), ((col - int(c0)) * 256, (row - int(r0)) * 256))
            except Exception as e: print('нет плитки', row, col, e)
    # на таких размерах проекция линейна: растягиваем прямоугольник плиток в метры карты
    W, H = round((x1 - x0) / px), round((z1 - z0) / px); u0, v0, u1, v1 = (c0 - int(c0)) * 256, (r0 - int(r0)) * 256, (c1 - int(c0)) * 256, (r1 - int(r0)) * 256
    mosaic.transform((W, H), Image.AFFINE, ((u1 - u0) / W, 0, u0, 0, (v1 - v0) / H, v0), Image.BICUBIC).save(out, quality=92)
    (w, n), (e, s) = lonlat(x0, z0), lonlat(x1, z1); print(cfg[rel]['itemTitle'], 'масштаб плиток', zoom, '→', out, f'{W}x{H}'); print(w, s, e, n)
