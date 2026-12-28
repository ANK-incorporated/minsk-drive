# Деревья для игры, целиком сделанные скриптом:
#   blender -b --python tools/blender/make-trees.py -- leaves public/models/trees [кора.jpg]   — картинка с веточками всех пород и кора
#   blender -b --python tools/blender/make-trees.py -- <порода> public/models/trees            — <порода>.json: ветви и листва
# Ветви растут к точкам света внутри контура кроны, толщина — по сумме площадей дочерних ветвей. В файл пишутся только оси
# ветвей и места веточек, сетку из них собирает src/trees.ts: так файл в десятки раз меньше готовой модели.
import bpy, sys, math, random, os, json
import numpy as np
from mathutils import Vector, Matrix, kdtree

what, out, *rest = sys.argv[sys.argv.index('--') + 1:]
out = os.path.abspath(out); os.makedirs(out, exist_ok=True)
UP = Vector((0, 0, 1)); ORDER = ['linden', 'maple', 'birch', 'chestnut', 'willow', 'poplar', 'spruce'] # по две клетки 4×4 на породу

# ---------- Веточки ----------
def heart(n=26):
    p = []
    for i in range(n + 1):
        t = i / n; w = 0.5 * math.sin(math.pi * min(1, t ** 0.62)) ** 0.8 * (1 - 0.12 * t); y = -0.12 * math.sin(math.pi * min(1, t * 3.2)) * (t < 0.3125) + t
        p.append((max(w + (0.018 * (1 if i % 2 else -1) if 0 < i < n else 0), 0), y))
    return p
def rhomb(wide, at, n=18, saw=0.02):
    return [(0 if i in (0, n) else max(0, wide * ((i / n / at) ** 0.7 if i / n < at else ((1 - i / n) / (1 - at)) ** 1.15) + saw * (1 if i % 2 else -1)), i / n) for i in range(n + 1)]
MAPLE = [(0, 0), (0.1, -0.07), (0.24, -0.1), (0.46, -0.1), (0.36, 0.02), (0.38, 0.1), (0.27, 0.15), (0.44, 0.19), (0.47, 0.28), (0.66, 0.42), (0.49, 0.43), (0.47, 0.53), (0.35, 0.46), (0.17, 0.42), (0.21, 0.6), (0.33, 0.7), (0.19, 0.74), (0.16, 0.86), (0.07, 0.9), (0, 1.08)]
LEAF = { # контур, жилки (x, y), размер листа, доля черешка, цвет
    'linden': (heart(), [(0.36 * (1 - j * 0.13), 0.24 + j * 0.16, 0.04 + j * 0.16) for j in range(5)], (0.075, 0.115), 0.3, (0.118, 0.198, 0.05)),
    'maple': (MAPLE, [(0.4, -0.08, 0), (0.6, 0.4, 0), (0.28, 0.68, 0.4)], (0.1, 0.15), 0.5, (0.125, 0.205, 0.042)),
    'birch': (rhomb(0.37, 0.32), [(0.24, 0.42 + j * 0.15, 0.2 + j * 0.15) for j in range(3)], (0.045, 0.065), 0.3, (0.15, 0.225, 0.055)),
    'chestnut': (rhomb(0.17, 0.66, 14, 0.008), [], (0.13, 0.19), 0.35, (0.088, 0.165, 0.038)),
    'willow': (rhomb(0.085, 0.35, 10, 0.0), [], (0.09, 0.13), 0.06, (0.165, 0.225, 0.085)),
    'poplar': (rhomb(0.46, 0.24, 16, 0.012), [(0.3, 0.45 + j * 0.16, 0.18 + j * 0.17) for j in range(3)], (0.06, 0.085), 0.4, (0.112, 0.195, 0.05)),
}

class Sprig:
    def __init__(s, kind, rnd): s.V, s.F, s.M, s.C, s.kind, s.r = [], [], [], [], kind, rnd
    def poly(s, pts, mat, col): k = len(s.V); s.V.extend(tuple(p) for p in pts); s.F.append(tuple(range(k, k + len(pts)))); s.M.append(mat); s.C.append(col)
    def strip(s, a, b, w0, w1, mat, col, z=0.0):
        d = b - a; q = Vector((-d.y, d.x, 0)); q.normalize(); Z = Vector((0, 0, z)); s.poly([a - q * w0 + Z, a + q * w0 + Z, b + q * w1 + Z, b - q * w1 + Z], mat, col)
    def blade(s, X, size, stalk, col):
        shape, veins, *_ = LEAF[s.kind]; f = lambda x, y, up=0: X @ Vector((x * size, stalk + y * size, abs(x) * 0.22 * size - y * y * 0.16 * size + up)); c = f(0, 0.3)
        for m in (-1, 1):
            for (x0, y0), (x1, y1) in zip(shape, shape[1:]): s.poly([c, f(m * x0, y0), f(m * x1, y1)], 0, col)
        lite = tuple(v * 1.65 for v in col)
        def vein(a, b, w): p, q = f(*a, 0.0012), f(*b, 0.0012); d = q - p; n = Vector((-d.y, d.x, 0)); n.normalize(); s.poly([p - n * w, p + n * w, q + n * w * 0.3, q - n * w * 0.3], 0, lite)
        vein((0, 0), (0, 0.93), size * 0.016)
        for x, y, y0 in veins:
            for m in (-1, 1): vein((0, y0), (m * x, y), size * 0.009)
    def leaf(s, p, ang, z, k=1.0):
        r = s.r; _, _, (a, b), st, base = LEAF[s.kind]; size = r.uniform(a, b) * k; tone = r.uniform(0.72, 1.25); warm = r.uniform(-1, 1); col = (base[0] * tone * (1 + 0.2 * warm), base[1] * tone, base[2] * tone * (1 - 0.3 * warm)); stalk = st * size
        X = Matrix.Translation(Vector((p.x, p.y, z))) @ Matrix.Rotation(ang, 4, 'Z') @ Matrix.Rotation(r.gauss(0, 0.36), 4, 'Y') @ Matrix.Rotation(r.gauss(-0.15, 0.28), 4, 'X')
        if s.kind == 'chestnut': # пальчатый лист из семи листочков
            Y = X @ Matrix.Translation(Vector((0, stalk, 0)))
            for j in range(7): t = (j - 3) / 3; s.blade(Y @ Matrix.Rotation(-t * 1.95, 4, 'Z') @ Matrix.Rotation(-0.12, 4, 'X'), size * (1 - 0.42 * abs(t) ** 1.4), 0.0, tuple(c * r.uniform(0.9, 1.1) for c in col))
        else: s.blade(X, size, stalk, col)
        e = X @ Vector((0, stalk, 0)); s.strip(p, Vector((e.x, e.y, 0)), 0.0015, 0.0012, 1, (0.2, 0.24, 0.07), z)
    def twig(s, a, ang, length, r0, depth, gap, spread, forks, opposite=False, sizes=1.0):
        r = s.r; n = max(3, int(length / gap)); p = a.copy(); side = r.choice((-1, 1)); step = length / n
        for i in range(n):
            ang += r.gauss(0, 0.06) - (ang * 0.03 if depth else 0); q = p + Vector((-math.sin(ang), math.cos(ang), 0)) * step; s.strip(p, q, r0 * (1 - i / n * 0.6), r0 * (1 - (i + 1) / n * 0.6), 1, (0.13, 0.085, 0.05), -0.01); side = -side
            for m in ((side, -side) if opposite else (side,)):
                if depth < 2 and 0 < i < n - 2 and r.random() < (forks if depth == 0 else forks * 0.33): s.twig(q, ang + m * r.uniform(0.55, 0.95), length * r.uniform(0.34, 0.56) * (1 - 0.45 * i / n), r0 * 0.6, depth + 1, gap, spread, forks, opposite, sizes)
                if i > 0 or depth: s.leaf(q, ang + m * r.uniform(*spread), r.uniform(0, 0.09), sizes)
            p = q
        s.leaf(p, ang, 0.06, sizes)

def sprig(kind, rnd):
    s = Sprig(kind, rnd); foot = Vector((0, -0.49, 0)); lean = rnd.gauss(0, 0.05)
    if kind == 'linden': s.twig(foot, lean, 0.86, 0.006, 0, 0.055, (0.7, 1.35), 0.75)
    if kind == 'maple': s.twig(foot, lean, 0.8, 0.006, 0, 0.1, (0.6, 1.3), 0.6, True)
    if kind == 'birch': s.twig(foot, lean, 0.88, 0.004, 0, 0.029, (0.5, 1.2), 0.8, False, 1.2)
    if kind == 'chestnut': s.twig(foot, lean, 0.72, 0.008, 0, 0.09, (0.5, 1.25), 0.55, True, 1.05)
    if kind == 'poplar': s.twig(foot, lean, 0.88, 0.005, 0, 0.042, (0.5, 1.2), 0.75)
    if kind == 'willow': # несколько свисающих прутьев рядом
        for k in range(8): s.twig(Vector((-0.4 + k * 0.114 + rnd.gauss(0, 0.02), -0.49, 0)), rnd.gauss(0, 0.05), rnd.uniform(0.7, 0.9), 0.0028, 2, 0.026, (0.25, 0.6), 0)
    if kind == 'spruce':
        def bough(a, ang, length, w, depth):
            n = max(4, int(length / 0.012)); p = a.copy()
            for i in range(n):
                ang += rnd.gauss(0, 0.012); q = p + Vector((-math.sin(ang), math.cos(ang), 0)) * (length / n); s.strip(p, q, w, w, 1, (0.16, 0.1, 0.06), -0.01)
                for m in (-1, 1, rnd.uniform(-0.5, 0.5)):
                    t = rnd.uniform(0.7, 1.3); fresh = max(0, i / n - 0.6) * 0.9; b = ang + m * rnd.uniform(0.6, 1.0); L = rnd.uniform(0.02, 0.029); s.strip(q, q + Vector((-math.sin(b), math.cos(b), 0)) * L, 0.0021, 0.0012, 0, ((0.05 + 0.03 * fresh) * t, (0.1 + 0.05 * fresh) * t, 0.052 * t), rnd.uniform(0, 0.02))
                f = i / n
                if depth < 2 and 0.06 < f < 0.93 and i % (5 if depth == 0 else 8) == 0:
                    for m in (-1, 1): bough(q, ang + m * rnd.uniform(0.75, 0.95), max(0.05, length * (0.52 if depth == 0 else 0.3) * (1 - f) ** 0.75 * rnd.uniform(0.8, 1.1)), w * 0.6, depth + 1)
                p = q
        bough(foot, lean, 0.95, 0.005, 0)
    return s

def save_webp(img, name, quality):
    st = bpy.context.scene.render.image_settings; st.file_format = 'WEBP'; st.color_mode = 'RGBA' if img.alpha_mode == 'CHANNEL_PACKED' else 'RGB'; st.quality = quality
    img.file_format = 'WEBP'; img.filepath_raw = os.path.join(out, name); img.save(quality=quality); print(name, os.path.getsize(img.filepath_raw) // 1024, 'КБ')

def leaves():
    bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene; PX = 2048
    def flat(name):
        m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); o, d, a = t.nodes.new('ShaderNodeOutputMaterial'), t.nodes.new('ShaderNodeBsdfDiffuse'), t.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'
        t.links.new(a.outputs[0], d.inputs[0]); t.links.new(d.outputs[0], o.inputs[0]); return m
    mats = [flat('leaf'), flat('twig')]
    for cell in range(16):
        kind = ORDER[cell // 2] if cell < 14 else 'linden'; s = sprig(kind, random.Random(100 + cell)); me = bpy.data.meshes.new(kind); me.from_pydata(s.V, [], s.F); o = bpy.data.objects.new(kind, me); scene.collection.objects.link(o); [me.materials.append(m) for m in mats]
        o.location = (cell % 4 + 0.5, cell // 4 + 0.5, 0); ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); vals = []
        for f, m, c in zip(me.polygons, s.M, s.C): f.material_index = m; vals.extend((*c, 1) * len(f.vertices))
        ca.data.foreach_set('color', vals); top = max(max(abs(v[0]), abs(v[1])) for v in s.V); o.scale = (min(0.487 / top, 1.3),) * 3
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = 4; cam.location = (2, 2, 3)
    w = bpy.data.worlds.new('w'); scene.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.15
    scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = 32; scene.cycles.use_denoising = False; scene.render.film_transparent = True; scene.view_settings.view_transform = 'Standard'
    tmp = os.path.join(bpy.app.tempdir, 'leaves.png'); scene.render.resolution_x = scene.render.resolution_y = PX; scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_mode = 'RGBA'; scene.render.filepath = tmp; bpy.ops.render.render(write_still=True)
    px = np.array(bpy.data.images.load(tmp).pixels[:], dtype=np.float32).reshape(PX, PX, 4); rgb, a = px[..., :3].copy(), px[..., 3]; known = a > 0.5; fill = known.astype(np.float32)
    # Под прозрачностью — цвет ближайших листьев, дальше — средний по клетке: иначе у кромки тёмная кайма
    C = PX // 4
    for i in range(16): q = np.s_[i // 4 * C:(i // 4 + 1) * C, i % 4 * C:(i % 4 + 1) * C]; k = known[q]; print(ORDER[min(i // 2, 6)], 'заполнено', round(float(k.mean()), 2)); mean = rgb[q][k].mean(0); rgb[q][~k] = mean
    for _ in range(16):
        nb = ((1, 0), (-1, 0), (1, 1), (-1, 1)); s = sum(np.roll(rgb * fill[..., None], d, ax) for d, ax in nb); n = sum(np.roll(fill, d, ax) for d, ax in nb); new = (fill == 0) & (n > 0); rgb[new] = s[new] / n[new][:, None]; fill[new] = 1
    img = bpy.data.images.new('leaves', PX, PX, alpha=True); img.alpha_mode = 'CHANNEL_PACKED'; img.pixels.foreach_set(np.concatenate([rgb, a[..., None]], -1).astype(np.float32).ravel()); save_webp(img, 'leaves.webp', 86)
    if rest:
        b = bpy.data.images.load(os.path.abspath(rest[0])); b.scale(512, 512); p = np.array(b.pixels[:], dtype=np.float32).reshape(512, 512, 4); g = p[..., :3].mean(-1, keepdims=True); p[..., :3] = np.clip((g * 0.6 + p[..., :3] * 0.4) * 1.75, 0, 1)
        i = bpy.data.images.new('bark', 512, 512); i.pixels.foreach_set(p.ravel()); save_webp(i, 'bark.webp', 80)
    # Берёзовая кора: белая с тёмными поперечными чёрточками и редкими трещинами
    n, R = 256, np.random.default_rng(7); y, x = np.mgrid[0:n, 0:n]; tone = 0.8 + 0.05 * np.sin(y * 2 * math.pi * 5 / n + 2 * np.sin(x * 2 * math.pi / n)) + R.normal(0, 0.02, (n, n)); dark = np.zeros((n, n))
    for _ in range(150): cx, cy, L, t = R.uniform(0, n), R.uniform(0, n), R.uniform(4, 34), R.uniform(0.7, 2.4); dx = (x - cx + n / 2) % n - n / 2; dy = (y - cy + n / 2) % n - n / 2; dark = np.maximum(dark, R.uniform(0.35, 0.95) * np.exp(-(dx / L) ** 4 - (dy / t) ** 2))
    for _ in range(7): cx, cy, L, t = R.uniform(0, n), R.uniform(0, n), R.uniform(12, 30), R.uniform(5, 11); dx = (x - cx + n / 2) % n - n / 2; dy = (y - cy + n / 2) % n - n / 2; dark = np.maximum(dark, 0.95 * (np.abs(dx) / L + np.abs(dy) / t + R.normal(0, 0.12, (n, n)) < 1))
    v = tone * (1 - dark) + 0.1 * dark; p = np.stack([v, v * 0.985, v * 0.95, np.ones_like(v)], -1).astype(np.float32); i = bpy.data.images.new('birch', n, n); i.pixels.foreach_set(p.ravel()); save_webp(i, 'birch.webp', 82)

# ---------- Ветви ----------
def oval(t, k=0.36, a=0.5, b=2.3): return min(1, t / k) ** a if t < k else math.sqrt(max(0, 1 - ((t - k) / (1 - k)) ** b))
SPEC = { # H — высота, low — низ кроны, wide — радиус, trunk — доля высоты, где кончается ствол, r — радиус комля, up — тяга вверх, sag — провисание, cards/size — веточки
    'linden': dict(H=12.2, low=2.5, wide=4.3, shape=lambda t: oval(t), trunk=0.72, r=0.235, up=0.0, sag=0.02, cards=880, size=(1.0, 1.4), light=2600),
    'sapling': dict(H=5.2, low=1.75, wide=1.35, shape=lambda t: oval(t, 0.45, 0.5, 2.6), trunk=0.7, r=0.055, up=0.15, sag=0.0, cards=230, size=(0.6, 0.85), light=900, step=0.12),
    'maple': dict(H=12.0, low=2.4, wide=4.9, shape=lambda t: oval(t, 0.45, 0.45, 2.6), trunk=0.5, r=0.25, up=0.1, sag=0.01, cards=880, size=(1.1, 1.5), light=2600),
    'birch': dict(H=14.5, low=2.8, wide=3.0, shape=lambda t: oval(t, 0.34, 0.6, 1.7), trunk=0.9, r=0.16, up=0.25, sag=0.05, cards=860, size=(0.9, 1.35), light=2200, hang=0.6),
    'chestnut': dict(H=12.5, low=2.3, wide=5.0, shape=lambda t: oval(t, 0.42, 0.4, 2.8), trunk=0.6, r=0.3, up=0.05, sag=0.02, cards=900, size=(1.2, 1.6), light=2700),
    'willow': dict(H=10.5, low=3.4, wide=5.0, shape=lambda t: oval(t, 0.5, 0.4, 2.4), trunk=0.42, r=0.32, up=0.2, sag=0.03, cards=1000, size=(1.3, 1.8), light=1700, hang=5.0),
    'poplar': dict(H=18.5, low=1.6, wide=1.7, shape=lambda t: oval(t, 0.4, 0.5, 1.9), trunk=0.93, r=0.24, up=1.1, sag=0.0, cards=900, size=(0.95, 1.35), light=2400),
}
def grow(kind, seed):
    S = SPEC[kind]; R = random.Random(seed); H, LOW, WIDE = S['H'] * R.uniform(0.96, 1.05), S['low'], S['wide']; STEP = S.get('step', 0.2); lump = [(R.uniform(0, 6.28), R.uniform(LOW + 0.1 * H, H * 0.9), R.uniform(-0.28, 0.2)) for _ in range(16)]
    def env(p):
        t = (p.z - LOW) / (H - LOW)
        if not 0 <= t <= 1: return 0.0
        a = math.atan2(p.y, p.x); k = 1
        for la, lz, d in lump: da = (a - la + math.pi) % (2 * math.pi) - math.pi; k += d * math.exp(-(da / 0.55) ** 2 - ((p.z - lz) / (H * 0.105)) ** 2)
        return WIDE * S['shape'](t) * k
    light = []
    while len(light) < S['light']:
        p = Vector((R.uniform(-WIDE, WIDE) * 1.2, R.uniform(-WIDE, WIDE) * 1.2, R.uniform(LOW, H))); d = math.hypot(p.x, p.y); e = env(p)
        if d < e and R.random() < 0.25 + 0.75 * (d / e) ** 1.5: light.append(p)
    nodes, parent = [Vector((0, 0, -0.4))], [-1]; x = y = vx = vy = 0.0; bend = 0.012 if kind in ('willow', 'maple') else 0.006
    while nodes[-1].z < H * S['trunk']: vx += R.gauss(0, bend) - x * 0.01; vy += R.gauss(0, bend) - y * 0.01; x += vx; y += vy; nodes.append(Vector((x, y, nodes[-1].z + STEP))); parent.append(len(nodes) - 2)
    trunk = len(nodes); alive = light
    for _ in range(130):
        kd = kdtree.KDTree(len(nodes)); [kd.insert(n, i) for i, n in enumerate(nodes)]; kd.balance(); pull = {}; keep = []
        for p in alive:
            c, i, d = kd.find(p)
            if d < STEP * 2.1: continue
            keep.append(p)
            if i < trunk and nodes[i].z < LOW - 0.3: continue
            if d < 4: pull.setdefault(i, Vector()).__iadd__((p - c).normalized())
        alive = keep; grew = 0
        for i, v in pull.items():
            d = v.normalized() + Vector((R.gauss(0, 0.12), R.gauss(0, 0.12), R.gauss(0.02, 0.1) + S['up'] * 0.6))
            if parent[i] >= 0 and i >= trunk: d += (nodes[i] - nodes[parent[i]]).normalized() * 0.7
            elif i < trunk: d.z = max(d.z, 0) + 0.45 + S['up']
            q = nodes[i] + d.normalized() * STEP
            if kd.find(q)[2] > STEP * 0.35: nodes.append(q); parent.append(i); grew += 1
        if not grew: break
    N = len(nodes); kids = [[] for _ in range(N)]
    for i, p in enumerate(parent):
        if p >= 0: kids[p].append(i)
    rad = [0.0] * N; tip = 0.0065 if kind != 'sapling' else 0.0045
    for i in range(N - 1, -1, -1): rad[i] = sum(rad[k] ** 2.35 for k in kids[i]) ** (1 / 2.35) if kids[i] else tip
    k = S['r'] / rad[int(1.4 / STEP)]; rad = [r * (1 + (k - 1) * min(1, r / (S['r'] * 0.45))) for r in rad]; sag = [0.0] * N
    for i in range(trunk, N): sag[i] = sag[parent[i]] + S['sag'] * STEP * max(0, 1 - rad[i] / 0.05) * math.hypot(nodes[i].x, nodes[i].y)
    pos = [Vector((n.x, n.y, n.z - s)) for n, s in zip(nodes, sag)]
    for _ in range(2): pos = [p if i == 0 or not kids[i] else (p * 2 + pos[parent[i]] + pos[max(kids[i], key=lambda q: rad[q])]) / 4 for i, p in enumerate(pos)]
    chains, starts = [], [(-1, 0)]
    while starts:
        p, i = starts.pop(); c = [p, i] if p >= 0 else [i]
        while kids[i]: big = max(kids[i], key=lambda q: rad[q]); starts.extend((i, q) for q in kids[i] if q != big); i = big; c.append(i)
        r0 = rad[c[1]] if len(c) > 1 else 0
        if len(c) > 2 and r0 > (0.0095 if kind != 'sapling' else 0.006): st = 2 if r0 > 0.12 else 3; pick = c[::st] + ([c[-1]] if (len(c) - 1) % st else []); chains.append((r0, [(*pos[j], min(rad[j], r0)) for j in pick]))
    # Веточки: на концах и вдоль тонких ветвей; у берёзы и ивы пряди свисают
    thin = [i for i in range(trunk, N) if rad[i] < (0.017 if kind != 'sapling' else 0.012)]; R.shuffle(thin); thin.sort(key=lambda i: bool(kids[i])); mid = LOW + (H - LOW) * 0.42; cards = []; hang = S.get('hang', 0)
    def shade(v): f = min(1, max(math.hypot(v.x, v.y) / max(0.3 * WIDE, env(v) or 0.8), (v.z - mid) / (H - mid))); return (0.3 + 0.7 * max(0, f) ** 1.8) * (0.72 + 0.28 * min(1, max(0, (v.z - LOW) / (0.4 * H))))
    def card(p, y, n, size): y.normalize(); n = n - y * n.dot(y); n = n.normalized() if n.length > 0.1 else y.orthogonal().normalized(); o = p - y * size * 0.15; cards.append((o, y, n, size, shade(o) if hang < 2 else max(0.45, shade(o)), shade(o + y * size) if hang < 2 else max(0.6, shade(o + y * size))))
    want = S['cards']
    for i in thin:
        if len(cards) >= want: break
        p = pos[i]; d = (p - pos[parent[i]]).normalized(); outw = Vector((p.x, p.y, (p.z - mid) * 0.7)).normalized(); size = R.uniform(*S['size']); g = lambda s: R.gauss(0, s)
        if kind == 'willow':
            if p.z < LOW + 0.5: continue
            q = p.copy(); left = min(p.z - R.uniform(1.0, 2.2), R.uniform(2, 5.5)); o2 = Vector((p.x, p.y, 0)); o2 = o2.normalized() if o2.length > 0.1 else Vector((1, 0, 0)); first = True
            while left > 0.7: y = Vector((o2.x * (0.55 if first else 0.06) + g(0.08), o2.y * (0.55 if first else 0.06) + g(0.08), -1 if not first else -0.6)); card(q, y, o2 + Vector((g(0.5), g(0.5), 0.1)), size); q = q + y.normalized() * size * 0.72; left -= size * 0.72; first = False
        else: card(p, d * 0.6 + outw * 0.7 + Vector((g(0.35), g(0.35), R.gauss(-0.12, 0.25) - hang * (0.6 + R.random()))) + UP * S['up'] * 0.8, UP * 0.75 + outw * 0.6 + Vector((g(0.4), g(0.4), 0)), size)
    return H, mid, WIDE, chains, cards
def spruce(seed):
    R = random.Random(seed); H = 14.5 * R.uniform(0.95, 1.05); chains = [(0.2, [(0, 0, z, max(0.012, 0.2 * (1 - max(0, z) / H) ** 0.9 + 0.01)) for z in np.linspace(-0.4, H, 12).tolist()])]; cards = []; z = 0.7; turn = 0.0
    while z < H - 0.25:
        t = z / H; reach = 3.5 * (1 - t) ** 0.8 + 0.14; n = max(4, round(9 - 4 * t)); turn += 0.7 + R.random()
        for k in range(n):
            a = turn + (k + R.uniform(-0.25, 0.25)) / n * 6.283; L = reach * R.uniform(0.78, 1.12); u = Vector((math.cos(a), math.sin(a), 0)); f = lambda s: u * s * L + Vector((0, 0, z + L * ((-0.42 + 0.75 * t) * s + 0.2 * s * s))) # лапа провисает и приподнимается к концу
            if L > 0.8: chains.append((0.012 + 0.012 * L, [(*f(s), (0.012 + 0.012 * L) * (1 - 0.8 * s)) for s in (0, 0.45, 0.95)]))
            m = max(1, round(L / 0.55))
            for j in range(m):
                s = (j + 0.55) / m if m > 1 else 0.35; p, q = f(max(0, s - 0.25)), f(min(1.05, s + 0.2)); d = (q - p).normalized(); size = min(1.55, 0.62 + 0.42 * L) * R.uniform(0.85, 1.1); w = 0 if j == m - 1 else (0.75 if (j + k) % 2 else -0.75) * R.uniform(0.6, 1.1); y = Vector((d.x * math.cos(w) - d.y * math.sin(w), d.x * math.sin(w) + d.y * math.cos(w), d.z)).normalized()
                o = f(s) - y * size * 0.45; nn = Vector((R.gauss(0, 0.45), R.gauss(0, 0.45), 1)); nn = (nn - y * nn.dot(y)).normalized(); g = lambda v: (0.34 + 0.66 * min(1, math.hypot(v.x, v.y) / (reach + 0.05)) ** 1.2) * (0.75 + 0.25 * t); cards.append((o, y, nn, size, g(o), g(o + y * size)))
        z += 0.42 - 0.17 * t
    e = Vector((0, 0, 1)); cards += [(Vector((0, 0, H - 0.75)), e, Vector((math.cos(a), math.sin(a), 0)), 0.8, 0.9, 1.0) for a in (0, 1.57)]
    return H, H * 0.25, 3.5, chains, cards

if what == 'leaves': leaves()
else:
    vs = []
    for seed in ((11, 12) if what != 'sapling' else (21, 22, 23)):
        H, mid, wide, chains, cards = spruce(seed) if what == 'spruce' else grow(what, seed); chains.sort(key=lambda c: -c[0]); cells = ORDER.index('linden' if what == 'sapling' else what) * 2; R = random.Random(seed); R.shuffle(cards)
        flip = lambda p, k: [round(p[0] * k), round(p[2] * k), round(-p[1] * k)] # Blender (z вверх) → игра (y вверх)
        vs.append(dict(h=round(H, 2), mid=round(mid, 2), wide=wide, wood=[[v for p in c for v in (*flip(p, 1000), round(p[3] * 10000))] for _, c in chains],
                       cards=[[*flip(o, 100), *flip(y, 100), *flip(n, 100), round(s * 100), cells + R.randrange(2) + (0 if R.random() < 0.5 else 100), round(a * 100), round(b * 100)] for o, y, n, s, a, b in cards]))
        print(what, seed, 'ветвей', len(chains), 'веточек', len(cards), 'высота', round(H, 1))
    with open(os.path.join(out, what + '.json'), 'w') as f: json.dump(dict(variants=vs), f, separators=(',', ':'))
    print('готово', what, os.path.getsize(os.path.join(out, what + '.json')) // 1024, 'КБ')
