# Контур проезжей части со слоя схемы лупы (references/plan/<имя>-schema.png, его кладёт tools/survey/plan.mjs уже в метрах карты):
#   /data/tools/survey-venv/bin/python tools/survey/schema-road.py <имя>-schema.png <x0> <z0> <метров на точку> <выход.json>
# Дорога на схеме серо-голубая; разметка, подписи и сетка внутри неё закрываются, шум пикселей сглаживается.
# В JSON — внешний контур (метры карты) с точностью 5 см. Дальше его режут и упрощают под задачу (shapely): см. перекрёсток Захарова — Войсковый в src/roadModel.ts.
# Место на схеме перед этим должно быть привязано лупой по краям участков сети (она печатает сдвиг и расхождение).
import sys, json, warnings
import numpy as np
from PIL import Image
from skimage import measure, morphology
from shapely.geometry import Polygon
warnings.filterwarnings('ignore')
src, x0, z0, px, out = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), sys.argv[5]
im = np.array(Image.open(src).convert('RGB')).astype(int); r, g, b = im[..., 0], im[..., 1], im[..., 2]
m = (abs(r - 173) < 14) & (abs(g - 182) < 14) & (abs(b - 201) < 16)
m = morphology.binary_closing(m, morphology.disk(9)); m = morphology.remove_small_holes(m, 4000); m = morphology.remove_small_objects(m, 5000); m = morphology.binary_opening(m, morphology.disk(3))
cs = measure.find_contours(np.pad(m, 1).astype(float), 0.5)
polys = sorted([Polygon([(x0 + (x - 1) * px, z0 + (y - 1) * px) for y, x in c]).buffer(0) for c in cs if len(c) > 200], key=lambda p: -p.area)
json.dump({'outer': [[round(x, 2), round(z, 2)] for x, z in polys[0].simplify(0.05).exterior.coords]}, open(out, 'w')); print(out, round(polys[0].area, 1), 'м²')
