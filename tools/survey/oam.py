# Открытый снимок с беспилотника из каталога OpenAerialMap: Минск, 01.09.2018, 7,5 см на точку, автор Darafei Praliaskouski, лицензия CC BY 4.0.
# Накрывает восточную половину карты (x от 392: восток площади Победы, Захарова, проспект на северо-восток, перекрёсток с Козлова и Машерова).
#   python3 tools/survey/oam.py list                              — какие снимки каталога пересекают карту игры
#   python3 tools/survey/oam.py get x0 z0 x1 z1 файл.jpg [м/точку = 0.08]
# get печатает границы в градусах (запад юг восток север) — их принимают lane-widths.py, kerb-edge.py и strip.py.
# Снимок в четыре раза чётче Esri, но старше (разметка 2018 года могла измениться) и привязан сам по себе:
# перед замером сверить место по общим приметам с Esri (бордюры, углы домов) и при расхождении учитывать сдвиг.
import sys, math, io, json, urllib.request
from PIL import Image
UA = {'User-Agent': 'reference-viewer/0.1'}
TMS = 'https://tiles.openaerialmap.org/5b919659c4be300007b23c62/0/5b919659c4be300007b23c63/{z}/{x}/{y}'
get = lambda url: urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read()
lonlat = lambda x, z: (27.5685 + x / 65577, 53.906 - z / 111250)
def tile(lon, lat, zoom):
    n = 2 ** zoom; return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
if sys.argv[1] == 'list':
    d = json.loads(get('https://api.openaerialmap.org/meta?bbox=27.558,53.9005,27.579,53.9115&limit=30'))
    for r in d['results']: print(r.get('acquisition_end', '')[:10], f"{r.get('gsd', 0) * 100:.1f} см/точку", r.get('properties', {}).get('license'), r.get('provider'), '|', r.get('title', '')[:40], '|', r.get('properties', {}).get('tms'))
else:
    x0, z0, x1, z1 = map(float, sys.argv[2:6]); out = sys.argv[6]; px = float(sys.argv[7]) if len(sys.argv) > 7 else 0.08; zoom = 20
    (c0, r0), (c1, r1) = tile(*lonlat(x0, z0), zoom), tile(*lonlat(x1, z1), zoom); ok = 0
    mosaic = Image.new('RGB', ((int(c1) - int(c0) + 1) * 256, (int(r1) - int(r0) + 1) * 256))
    for c in range(int(c0), int(c1) + 1):
        for r in range(int(r0), int(r1) + 1):
            try: mosaic.paste(Image.open(io.BytesIO(get(TMS.format(z=zoom, x=c, y=r)))).convert('RGB'), ((c - int(c0)) * 256, (r - int(r0)) * 256)); ok += 1
            except Exception: pass
    W, H = round((x1 - x0) / px), round((z1 - z0) / px); u0, v0, u1, v1 = (c0 - int(c0)) * 256, (r0 - int(r0)) * 256, (c1 - int(c0)) * 256, (r1 - int(r0)) * 256
    mosaic.transform((W, H), Image.AFFINE, ((u1 - u0) / W, 0, u0, 0, (v1 - v0) / H, v0), Image.BICUBIC).save(out, quality=92)
    (w, n), (e, s) = lonlat(x0, z0), lonlat(x1, z1); print(f'{out} {W}x{H}, плиток {ok}'); print(w, s, e, n)
