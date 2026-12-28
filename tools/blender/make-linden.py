# Липа для игры, целиком сделанная скриптом:
#   blender -b --python tools/blender/make-linden.py -- <кора.jpg> public/models/trees/linden.glb [номер формы]
# 1) веточки с сердцевидными листьями рендерятся в картинку с прозрачностью (4 веточки, 2×2);
# 2) ветви растут к точкам света внутри контура кроны, толщина — по сумме площадей дочерних ветвей;
# 3) на тонких ветвях расставляются карточки с веточками; нормали — от центра кроны, цвет вершин — затенение внутри неё.
import bpy, sys, math, random, os, tempfile
import numpy as np
from mathutils import Vector, Matrix, kdtree

bark, out, *rest = sys.argv[sys.argv.index('--') + 1:]
seed = int(rest[0]) if rest else 1
R = random.Random(seed)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
UP = Vector((0, 0, 1))

def mesh_object(name, verts, faces, mats=()):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    for m in mats: me.materials.append(m)
    return o

# ---------- 1. Веточки ----------
def leaf_outline(n=26):
    """Половина контура липового листа: сердцевидное основание, оттянутый кончик, пильчатый край."""
    pts = []
    for i in range(n + 1):
        t = i / n
        w = 0.5 * math.sin(math.pi * min(1, t ** 0.62)) ** 0.8 * (1 - 0.12 * t); y = -0.12 * math.sin(math.pi * min(1, t * 3.2)) * (t < 0.3125) + t
        if 0 < i < n: w += 0.018 * (1 if i % 2 else -1)
        pts.append((max(w, 0), y))
    return pts
OUT = leaf_outline()

def sprig(rnd):
    V, F, M, C = [], [], [], []
    def strip(a, b, w0, w1, mat, col, lift=0.0):
        d = (b - a); s = Vector((-d.y, d.x, 0)); s.normalize(); k = len(V); z = Vector((0, 0, lift))
        V.extend([a - s * w0 + z, a + s * w0 + z, b + s * w1 + z, b - s * w1 + z]); F.append((k, k + 1, k + 2, k + 3)); M.append(mat); C.append(col)
    def leaf(p, ang, size, z):
        tone = rnd.uniform(0.7, 1.25); warm = rnd.uniform(-1, 1); col = (0.118 * tone * (1 + 0.22 * warm), 0.198 * tone, 0.05 * tone * (1 - 0.3 * warm))
        X = Matrix.Translation(Vector((p.x, p.y, z))) @ Matrix.Rotation(ang, 4, 'Z') @ Matrix.Rotation(rnd.gauss(0, 0.38), 4, 'Y') @ Matrix.Rotation(rnd.gauss(-0.15, 0.3), 4, 'X'); stalk = 0.3 * size
        f = lambda x, y, up=0: X @ Vector((x * size, stalk + y * size, abs(x) * 0.22 * size - y * y * 0.16 * size + up))
        for s in (-1, 1):
            for i in range(len(OUT) - 1):
                (w0, y0), (w1, y1) = OUT[i], OUT[i + 1]; k = len(V); V.extend([f(0, max(0, y0)), f(s * w0, y0), f(s * w1, y1), f(0, max(0, y1))]); F.append((k, k + 1, k + 2, k + 3)); M.append(0); C.append(col)
        light = tuple(c * 1.7 for c in col)
        def vein(a, b, w):
            pa, pb = f(*a, 0.0012), f(*b, 0.0012); d = pb - pa; q = Vector((-d.y, d.x, 0)); q.normalize(); k = len(V); V.extend([pa - q * w, pa + q * w, pb + q * w * 0.3, pb - q * w * 0.3]); F.append((k, k + 1, k + 2, k + 3)); M.append(0); C.append(light)
        vein((0, -0.02), (0, 0.95), 0.0016)
        for j in range(5):
            y = 0.04 + j * 0.16; r = 0.36 * (1 - j * 0.13)
            for s in (-1, 1): vein((0, y), (s * r, y + 0.2), 0.0009)
        strip(p, Vector(((X @ Vector((0, stalk, 0))).x, (X @ Vector((0, stalk, 0))).y, 0)), 0.0016, 0.0012, 1, (0.2, 0.25, 0.07), z)
    def twig(a, ang, length, r, depth):
        n = max(3, int(length / 0.055)); p = a.copy(); side = rnd.choice((-1, 1)); step = length / n
        for i in range(n):
            ang += rnd.gauss(0, 0.07) - (ang * 0.03 if depth else 0); q = p + Vector((-math.sin(ang), math.cos(ang), 0)) * step
            strip(p, q, r * (1 - i / n * 0.6), r * (1 - (i + 1) / n * 0.6), 1, (0.13, 0.085, 0.05), -0.01); side = -side
            if depth < 2 and i > 0 and i < n - 2 and rnd.random() < (0.75 if depth == 0 else 0.25): twig(q, ang + side * rnd.uniform(0.6, 1.0), length * rnd.uniform(0.32, 0.55) * (1 - 0.45 * i / n), r * 0.6, depth + 1)
            if i > 0 or depth: leaf(q, ang + side * rnd.uniform(0.7, 1.35), rnd.uniform(0.075, 0.115), rnd.uniform(0, 0.09))
            p = q
        leaf(p, ang, rnd.uniform(0.08, 0.11), 0.06)
    twig(Vector((0, -0.49, 0)), rnd.gauss(0, 0.05), 0.86, 0.006, 0)
    V2 = [(v.x, v.y, v.z) for v in V]; return V2, F, M, C

def flat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
    o, d, a = t.nodes.new('ShaderNodeOutputMaterial'), t.nodes.new('ShaderNodeBsdfDiffuse'), t.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'
    t.links.new(a.outputs[0], d.inputs[0]); t.links.new(d.outputs[0], o.inputs[0]); return m
mats = [flat('leaf'), flat('twig')]
tmp = tempfile.mkdtemp(); parts = []; PX = 1024
for k in range(4):
    rnd = random.Random(100 + k); V, F, M, C = sprig(rnd); o = mesh_object(f'sprig{k}', V, F, mats); o.location = ((k % 2) * 1.0 + 0.5, (k // 2) * 1.0 + 0.5, 0)
    ca = o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); i = 0
    for f, m, c in zip(o.data.polygons, M, C):
        f.material_index = m
        for _ in f.vertices: ca.data[i].color = (*c, 1); i += 1
    # ветка не должна заходить в соседнюю клетку
    xs = [abs(v[0]) for v in V] + [abs(v[1]) for v in V]; s = 0.485 / max(xs); o.scale = (min(s, 1.25),) * 3; parts.append(o)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = 2; cam.location = (1, 1, 3)
w = bpy.data.worlds.new('w'); scene.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.15
scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = 48; scene.cycles.use_denoising = False; scene.render.film_transparent = True; scene.view_settings.view_transform = 'Standard'
scene.render.resolution_x = scene.render.resolution_y = PX; scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_mode = 'RGBA'; scene.render.filepath = os.path.join(tmp, 'leaves.png'); bpy.ops.render.render(write_still=True)
for o in parts + [cam]: bpy.data.objects.remove(o)
img = bpy.data.images.load(scene.render.filepath); px = np.array(img.pixels[:], dtype=np.float32).reshape(PX, PX, 4)
# Под прозрачностью — цвет ближайших листьев, иначе у кромки появится тёмная кайма
rgb, a = px[..., :3].copy(), px[..., 3]; known = a > 0.5; mean = rgb[known].mean(0); rgb[~known] = 0; fill = known.astype(np.float32)
for _ in range(24):
    s = sum(np.roll(rgb * fill[..., None], d, ax) for d, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1))); n = sum(np.roll(fill, d, ax) for d, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1))); new = (fill == 0) & (n > 0); rgb[new] = s[new] / n[new][:, None]; fill[new] = 1
rgb[fill == 0] = mean; print('листьев в картинке, доля:', round(float(known.mean()), 2))
leaves = bpy.data.images.new('linden-leaves', PX, PX, alpha=True); leaves.alpha_mode = 'CHANNEL_PACKED'; leaves.pixels = np.concatenate([rgb, a[..., None]], -1).ravel().tolist(); leaves.file_format = 'PNG'; leaves.filepath_raw = os.path.join(tmp, 'linden-leaves.png'); leaves.save()

# ---------- 2. Ветви ----------
H, LOW, WIDE = 12.2, 2.5, 4.3
def radius_at(z):
    """Контур кроны липы: широкая снизу-посередине, закруглённая вершина."""
    t = (z - LOW) / (H - LOW); return 0 if not 0 <= t <= 1 else WIDE * (min(1, t / 0.36) ** 0.5 if t < 0.36 else math.sqrt(max(0, 1 - ((t - 0.36) / 0.64) ** 2.3)))
lump = [(R.uniform(0, 6.28), R.uniform(LOW + 1, H - 1.5), R.uniform(-0.28, 0.2)) for _ in range(16)] # вмятины и выступы, чтобы крона не была гладкой
def envelope(p):
    a = math.atan2(p.y, p.x); k = 1
    for la, lz, d in lump: da = (a - la + math.pi) % (2 * math.pi) - math.pi; k += d * math.exp(-(da / 0.55) ** 2 - ((p.z - lz) / 1.3) ** 2)
    return radius_at(p.z) * k
light = []
while len(light) < 2600:
    p = Vector((R.uniform(-WIDE, WIDE) * 1.2, R.uniform(-WIDE, WIDE) * 1.2, R.uniform(LOW, H))); r = math.hypot(p.x, p.y); e = envelope(p)
    if r < e and R.random() < 0.25 + 0.75 * (r / e) ** 1.5: light.append(p)
STEP = 0.2; nodes = [Vector((0, 0, -0.4))]; parent = [-1]; x = y = 0.0; vx = vy = 0.0
while nodes[-1].z < H * 0.72: # ствол доходит почти до вершины, слегка изгибаясь
    vx += R.gauss(0, 0.006) - x * 0.01; vy += R.gauss(0, 0.006) - y * 0.01; x += vx; y += vy; nodes.append(Vector((x, y, nodes[-1].z + STEP))); parent.append(len(nodes) - 2)
trunk = len(nodes); alive = light[:]
for _ in range(120):
    kd = kdtree.KDTree(len(nodes)); [kd.insert(n, i) for i, n in enumerate(nodes)]; kd.balance(); pull = {}; keep = []
    for p in alive:
        c, i, d = kd.find(p)
        if d < 0.42: continue
        keep.append(p)
        if i < trunk and nodes[i].z < LOW - 0.3: continue
        if d < 4: pull.setdefault(i, Vector()).__iadd__((p - c).normalized())
    alive = keep; grew = 0
    for i, v in pull.items():
        d = v.normalized() + Vector((R.gauss(0, 0.12), R.gauss(0, 0.12), R.gauss(0.02, 0.1)))
        if parent[i] >= 0 and i >= trunk: d += (nodes[i] - nodes[parent[i]]).normalized() * 0.7
        elif i < trunk: d.z = max(d.z, 0) + 0.45 # крупные сучья отходят от ствола вверх
        q = nodes[i] + d.normalized() * STEP
        if kd.find(q)[2] > STEP * 0.35: nodes.append(q); parent.append(i); grew += 1
    if not grew: break
N = len(nodes); kids = [[] for _ in range(N)]
for i, p in enumerate(parent):
    if p >= 0: kids[p].append(i)
rad = [0.0] * N
for i in range(N - 1, -1, -1): rad[i] = (sum(rad[k] ** 2.35 for k in kids[i])) ** (1 / 2.35) if kids[i] else 0.0065
k = 0.235 / rad[int(1.4 / STEP)]; rad = [r * (1 + (k - 1) * min(1, r / 0.1)) for r in rad]
dist = [0.0] * N # расстояние от комля, для кладки коры
for i in range(1, N): dist[i] = dist[parent[i]] + STEP
print('узлов', N, 'концов', sum(not k for k in kids))
# Концы длинных ветвей провисают
sag = [0.0] * N
for i in range(trunk, N): sag[i] = sag[parent[i]] + 0.02 * STEP * max(0, 1 - rad[i] / 0.05) * math.hypot(nodes[i].x, nodes[i].y)
pos = [Vector((n.x, n.y, n.z - s)) for n, s in zip(nodes, sag)]
for _ in range(2): pos = [p if i == 0 or not kids[i] else (p * 2 + pos[parent[i]] + pos[max(kids[i], key=lambda q: rad[q])]) / 4 for i, p in enumerate(pos)] # без изломов

V, F, UV = [], [], []
def tube(chain):
    r0 = rad[chain[1]] if len(chain) > 1 else 0; sides = 12 if r0 > 0.12 else 7 if r0 > 0.05 else 5 if r0 > 0.022 else 3
    stride = 2 if r0 > 0.12 else 3; pick = chain[::stride] + ([chain[-1]] if (len(chain) - 1) % stride else []); ref = Vector((1, 0, 0)); prev = None; rep = max(1, round(r0 * 6.28 / 0.7))
    for j, i in enumerate(pick):
        a, b = pick[max(0, j - 1)], pick[min(len(pick) - 1, j + 1)]; d = (pos[b] - pos[a]).normalized(); ref = (ref - d * ref.dot(d)); ref = ref.normalized() if ref.length > 0.05 else d.orthogonal().normalized(); o = d.cross(ref)
        r = min(rad[i], r0 if j == 0 and chain[0] >= 0 and len(chain) > 1 else 9); ring = []
        for s in range(sides + 1):
            t = s / sides * 2 * math.pi; q = r * (1 + (0.55 * math.exp(-max(0, pos[i].z + 0.05) / 0.28) * (1 + 0.35 * math.sin(t * 5 + 1)) if r > 0.12 else 0)) # корневые наплывы
            ring.append(len(V)); V.append(pos[i] + (ref * math.cos(t) + o * math.sin(t)) * q); UV.append((s / sides * rep, dist[i] / 0.9))
        if prev: F.extend((prev[s], prev[s + 1], ring[s + 1], ring[s]) for s in range(sides))
        prev = ring
starts = [(-1, 0)]
while starts:
    p, i = starts.pop(); chain = [p, i] if p >= 0 else [i]
    while kids[i]:
        big = max(kids[i], key=lambda q: rad[q]); starts.extend((i, q) for q in kids[i] if q != big); i = big; chain.append(i)
    if len(chain) > 2 and rad[chain[1]] > 0.0095: tube(chain)

def textured(name, image, cut):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; i = t.nodes.new('ShaderNodeTexImage'); i.image = image; t.links.new(i.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 0.9; b.inputs['Metallic'].default_value = 0
    if cut: t.links.new(i.outputs[1], b.inputs['Alpha'])
    return m
bimg = bpy.data.images.load(os.path.abspath(bark)); bimg.scale(512, 512); bp = np.array(bimg.pixels[:], dtype=np.float32).reshape(-1, 4); g = bp[:, :3].mean(1, keepdims=True); bp[:, :3] = np.clip((g * 0.6 + bp[:, :3] * 0.4) * 1.75, 0, 1); bimg.pixels = bp.ravel().tolist(); bimg.pack() # кора липы светлее и серее
wood = mesh_object('Wood', V, F, [textured('Bark', bimg, False)]); uv = wood.data.uv_layers.new()
for l in wood.data.loops: uv.data[l.index].uv = UV[l.vertex_index]
wood.data.shade_smooth()

# ---------- 3. Листва ----------
twigs = [i for i in range(trunk, N) if rad[i] < 0.017 and (not kids[i] or R.random() < 0.42)]
CEN = Vector((0, 0, LOW + (H - LOW) * 0.42)); LV, LF, LU, LN, LC = [], [], [], [], []
for i in twigs:
    p = pos[i]; d = (pos[i] - pos[parent[i]]).normalized(); outw = Vector((p.x, p.y, (p.z - CEN.z) * 0.7)).normalized(); size = R.uniform(0.85, 1.25)
    y = (d * 0.6 + outw * 0.7 + Vector((R.gauss(0, 0.35), R.gauss(0, 0.35), R.gauss(-0.12, 0.25)))).normalized() # вдоль веточки
    nrm = (UP * 0.75 + outw * 0.6 + Vector((R.gauss(0, 0.4), R.gauss(0, 0.4), 0))); nrm = (nrm - y * nrm.dot(y)); nrm = nrm.normalized() if nrm.length > 0.1 else y.orthogonal().normalized(); x = y.cross(nrm)
    cell = R.randrange(4); flip = R.random() < 0.5; base = len(LV); o = p - y * size * 0.2
    for b in (0, 0.5, 1):
        for a_ in (-0.5, 0, 0.5):
            v = o + x * a_ * size + y * b * size + nrm * (abs(a_) * -0.24 - b * b * 0.2) * size; LV.append(v); u = 0.5 + (-a_ if flip else a_); LU.append(((cell % 2 + 0.004 + u * 0.992) / 2, (cell // 2 + 0.004 + b * 0.992) / 2))
            ball = Vector((v.x, v.y, (v.z - CEN.z) * 0.8)); depth = min(1, math.hypot(v.x, v.y) / max(0.8, envelope(v) if LOW < v.z < H else 0.8)); depth = max(depth, min(1, (v.z - CEN.z) / (H - CEN.z)))
            LN.append((ball.normalized() * 0.75 + nrm * 0.45 + UP * 0.15).normalized()); sh = (0.3 + 0.7 * depth ** 1.8) * (0.72 + 0.28 * min(1, max(0, (v.z - LOW) / 5))); LC.append(sh)
    for r_ in (0, 3):
        for c in (0, 1): LF.append((base + r_ + c, base + r_ + c + 1, base + r_ + c + 4, base + r_ + c + 3))
leaf = mesh_object('Leaves', LV, LF, [textured('Leaves', leaves, True)]); uv = leaf.data.uv_layers.new(); col = leaf.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
for l in leaf.data.loops: uv.data[l.index].uv = LU[l.vertex_index]
for i, s in enumerate(LC): col.data[i].color = (s, s, s, 1)
leaf.data.shade_smooth(); leaf.data.normals_split_custom_set_from_vertices(LN)
print('карточек', len(twigs), 'треугольников: ветви', len(F) * 2, 'листва', len(LF) * 2)
os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=os.path.abspath(out), export_format='GLB', export_image_format='WEBP', export_image_quality=88, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_yup=True)
print('готово', os.path.getsize(out) // 1024, 'КБ', tmp)
