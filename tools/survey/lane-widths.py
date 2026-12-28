# Измеряет ширину полос по спутниковому снимку: python3 tools/survey/lane-widths.py <снимок> <lon0> <lat0> <lon1> <lat1> <x1> <z1> <x2> <z2>
# lon0…lat1 — bbox снимка (запад, юг, восток, север); (x1,z1)→(x2,z2) — прямой отрезок оси дороги в метрах карты игры.
# Яркость усредняется вдоль дороги, поэтому положение линии находится точнее одной точки снимка: погрешность около 5–10 см
# при снимке 25 см на точку. Линии разметки дают пики яркости поперёк дороги; расстояние между пиками — ширина полосы.
import sys, math
from PIL import Image

img, lon0, lat0, lon1, lat1, x1, z1, x2, z2 = sys.argv[1], *map(float, sys.argv[2:10])
im = Image.open(img).convert('L'); W, H = im.size; px = im.load()
# Сервис снимков расширяет запрошенные границы до пропорций кадра: точка снимка квадратная, центр кадра на месте
DX = DZ = max((lon1 - lon0) * 65577 / W, (lat1 - lat0) * 111250 / H)
X0, Z0 = ((lon0 + lon1) / 2 - 27.5685) * 65577 - W / 2 * DX, -((lat0 + lat1) / 2 - 53.906) * 111250 - H / 2 * DZ

def sample(x, z):
    u, v = (x - X0) / DX, (z - Z0) / DZ; i, j = int(u), int(v)
    if i < 0 or j < 0 or i >= W - 1 or j >= H - 1: return None
    a, b = u - i, v - j
    return (px[i, j] * (1 - a) + px[i + 1, j] * a) * (1 - b) + (px[i, j + 1] * (1 - a) + px[i + 1, j + 1] * a) * b

L = math.hypot(x2 - x1, z2 - z1); cx, cz = (x1 + x2) / 2, (z1 + z2) / 2; base = math.atan2(z2 - z1, x2 - x1)
STEP, HALF = 0.05, 24.0; N = int(2 * HALF / STEP) + 1

def profile(angle):
    dx, dz = math.cos(angle), math.sin(angle); nx, nz = -dz, dx; out = []
    for k in range(N):
        o = -HALF + k * STEP; vals = []
        t = -L / 2
        while t <= L / 2:
            s = sample(cx + dx * t + nx * o, cz + dz * t + nz * o)
            if s is not None: vals.append(s)
            t += 0.5
        vals.sort(); out.append(vals[int(len(vals) * 0.8)] if vals else 0)  # 80-й процентиль: штрихи видны, машины и тени почти не мешают
    return out

def sharp(p): return sum((p[i + 4] - p[i]) ** 2 for i in range(len(p) - 4))
# Уточняем направление дороги: при верном угле линии самые резкие
best = max((sharp(profile(base + math.radians(a / 10))), a / 10) for a in range(-15, 16)); angle = base + math.radians(best[1]); p = profile(angle)
# Сглаживание окном 0,25 м и поиск пиков
sm = [sum(p[max(0, i - 2):i + 3]) / len(p[max(0, i - 2):i + 3]) for i in range(N)]
bg = [sorted(sm[max(0, i - 40):i + 41])[len(sm[max(0, i - 40):i + 41]) // 4] for i in range(N)]  # фон асфальта вокруг
peaks = []
for i in range(3, N - 3):
    h = sm[i] - bg[i]
    if h > 6 and sm[i] == max(sm[max(0, i - 6):i + 7]):
        # положение пика уточняется параболой по трём точкам
        a, b, c = sm[i - 1], sm[i], sm[i + 1]; d = 0.5 * (a - c) / (a - 2 * b + c) if a - 2 * b + c else 0
        peaks.append((-HALF + (i + d) * STEP, h))
print(f'поворот оси {best[1]:+.1f}°, длина усреднения {L:.0f} м, шаг снимка {DX:.3f}×{DZ:.3f} м')
print('линии (смещение от оси, м; яркость над асфальтом):')
for o, h in peaks: print(f'  {o:+7.2f}   {h:5.1f}')
print('расстояния между соседними линиями, м: ' + '  '.join(f'{peaks[i + 1][0] - peaks[i][0]:.2f}' for i in range(len(peaks) - 1)))
