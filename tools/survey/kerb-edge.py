# Ищет край проезжей части (бордюр) по спутниковому снимку вдоль заданной ломаной:
#   python3 tools/survey/kerb-edge.py <снимок> <запад> <юг> <восток> <север> <сторона: 1 — тротуар справа по ходу, -1 — слева> x1 z1 x2 z2 [x3 z3 …]
# В каждой точке через 4 м берётся профиль яркости поперёк (усреднение ±3 м вдоль). Край — место, где яркость переходит
# от уровня асфальта к уровню тротуара; яркая линия разметки у края (жёлтая, белая) краем не считается.
# Печатает смещение края от ломаной (плюс — в сторону тротуара) и его координаты.
import sys, math
from PIL import Image

img, lon0, lat0, lon1, lat1, side = sys.argv[1], *map(float, sys.argv[2:6]), int(sys.argv[6]); pts = list(map(float, sys.argv[7:])); pts = list(zip(pts[::2], pts[1::2]))
im = Image.open(img).convert('L'); W, H = im.size; px = im.load()
# Сервис снимков расширяет запрошенные границы до пропорций кадра: точка снимка квадратная, центр кадра на месте
DX = DZ = max((lon1 - lon0) * 65577 / W, (lat1 - lat0) * 111250 / H)
X0, Z0 = ((lon0 + lon1) / 2 - 27.5685) * 65577 - W / 2 * DX, -((lat0 + lat1) / 2 - 53.906) * 111250 - H / 2 * DZ
def sample(x, z):
    u, v = (x - X0) / DX, (z - Z0) / DZ; i, j = int(u), int(v)
    if i < 0 or j < 0 or i >= W - 1 or j >= H - 1: return None
    a, b = u - i, v - j
    return (px[i, j] * (1 - a) + px[i + 1, j] * a) * (1 - b) + (px[i, j + 1] * (1 - a) + px[i + 1, j + 1] * a) * b
med = lambda a: sorted(a)[len(a) // 2]
for k in range(1, len(pts)):
    a, b = pts[k - 1], pts[k]; l = math.hypot(b[0] - a[0], b[1] - a[1]); d = ((b[0] - a[0]) / l, (b[1] - a[1]) / l); n = (-d[1] * side, d[0] * side)
    t = min(2.0, l / 2)
    while t < l:
        prof = []
        for i in range(-24, 25):  # от −6 до +6 м с шагом 0,25
            o = i * 0.25; vals = [sample(a[0] + d[0] * (t + e) + n[0] * o, a[1] + d[1] * (t + e) + n[1] * o) for e in (-3, -2, -1, 0, 1, 2, 3)]; vals = [v for v in vals if v is not None]
            prof.append(med(vals) if vals else 0)
        road, walk = med(prof[2:14]), med(prof[36:47]); mid = (road + walk) / 2; edge = None
        if walk - road > 12:
            # идём от тротуара к дороге: первое место, где яркость опускается ниже середины и остаётся ниже на 0,75 м
            for i in range(44, 4, -1):
                if prof[i] >= mid > prof[i - 1] and max(prof[max(0, i - 4):i - 1]) < mid + (walk - road) * 0.2:
                    edge = (i - 1 + (mid - prof[i - 1]) / (prof[i] - prof[i - 1])) * 0.25 - 6; break
        x, z = a[0] + d[0] * t, a[1] + d[1] * t
        print(f'({x:6.1f}, {z:7.1f})  асфальт {road:3.0f}  тротуар {walk:3.0f}  ' + (f'край {edge:+.2f} м → ({x + n[0] * edge:.1f}, {z + n[1] * edge:.1f})' if edge is not None else 'край не найден (мало контраста)'))
        t += 4
