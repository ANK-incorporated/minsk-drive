# Вход в метро Минска: открытая лестница в подземный переход с гранитным парапетом и столб с коробом «М».
#   blender -b --python tools/blender/make-metro.py -- public/models/metro.glb [снимок.png]
# Образец для глаз — вход 2-3 станции «Октябрьская». Начало координат — середина верхней ступени,
# спуск идёт вдоль +Y (в игре — вдоль местной −z). Затенение в глубине посчитано лучами и лежит в цвете вершин.
import bpy, sys, math, random
from mathutils import Vector
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index('--') + 1:]
A, B = 1.85, 2.25                 # половина ширины внутри и снаружи парапета
OPEN, END = 8.8, 14.0             # где кончается проём в земле и где — видимая часть перехода
RUN, RISE, N, LAND = 0.33, 0.155, 14, 1.6
TOP, CEIL, DEEP = 0.73, -1.15, -2 * N * RISE
bpy.ops.wm.read_factory_settings(use_empty=True)

class Part:
    def __init__(s): s.v, s.f, s.m, s.uv = [], [], [], []
    def quad(s, p, mat, uv=None):
        """Четырёхугольник, вершины против часовой стрелки, если смотреть снаружи."""
        p = [Vector(q) for q in p]; n = (p[1] - p[0]).cross(p[2] - p[0]); ax = max(range(3), key=lambda k: abs(n[k])); k = [i for i in range(3) if i != ax]
        i = len(s.v); s.v += p; s.f.append((i, i + 1, i + 2, i + 3)); s.m.append(mat); s.uv.append(uv or [(q[k[0]] / 3, q[k[1]] / 3) for q in p])
    def grid(s, o, u, v, mat, step=0.7):
        """Прямоугольник o + u + v, поделённый на клетки: иначе затенению негде лечь."""
        o, u, v = Vector(o), Vector(u), Vector(v); a, b = max(1, math.ceil(u.length / step)), max(1, math.ceil(v.length / step))
        for i in range(a):
            for j in range(b): s.quad([o + u * (i + x) / a + v * (j + y) / b for x, y in ((0, 0), (1, 0), (1, 1), (0, 1))], mat)
    def box(s, a, b, mat, skip='', step=9):
        (x0, y0, z0), (x1, y1, z1) = a, b; X, Y, Z = x1 - x0, y1 - y0, z1 - z0
        for k, o, u, v in (('-x', (x0, y1, z0), (0, -Y, 0), (0, 0, Z)), ('+x', (x1, y0, z0), (0, Y, 0), (0, 0, Z)), ('-y', (x0, y0, z0), (X, 0, 0), (0, 0, Z)), ('+y', (x1, y1, z0), (-X, 0, 0), (0, 0, Z)), ('-z', (x0, y1, z0), (X, 0, 0), (0, -Y, 0)), ('+z', (x0, y0, z1), (X, 0, 0), (0, Y, 0))):
            if k not in skip.split(): s.grid(o, u, v, mat, step)
    def tube(s, pts, r, mat, n=8):
        pts = [Vector(p) for p in pts]; rings = []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized(); a = d.cross(Vector((1, 0, 0)) if abs(d.x) < 0.9 else Vector((0, 0, 1))).normalized(); b = d.cross(a)
            rings.append([p + (a * math.cos(t) + b * math.sin(t)) * r for t in (k * math.tau / n for k in range(n))])
        for q, w in zip(rings, rings[1:]):
            for k in range(n): s.quad([q[k], q[(k + 1) % n], w[(k + 1) % n], w[k]], mat)
        for q, flip in ((rings[0], 1), (rings[-1], 0)):
            for k in range(1, n - 1, 2): f = [q[0], q[k], q[k + 1], q[min(k + 2, n - 1)]]; s.quad(f[::-1] if flip else f, mat)

S = Part()
# --- Ступени: два марша и площадка
y, z = 0.0, 0.0
for flight in range(2):
    for i in range(N):
        last = i in (0, N - 1)
        S.grid((A, y, z - RISE), (-2 * A, 0, 0), (0, 0, RISE), 'step', 1.0)      # подступёнок смотрит вниз по ходу
        z -= RISE
        S.grid((-A, y, z), (2 * A, 0, 0), (0, RUN, 0), 'step', 1.0)
        if last: S.box((-A, y + RUN - 0.07, z), (A, y + RUN + 0.004, z + 0.006), 'yellow', '-z')
        y += RUN
    if not flight: S.grid((-A, y, z), (2 * A, 0, 0), (0, LAND, 0), 'step'); y += LAND
S.grid((-A, y, DEEP), (2 * A, 0, 0), (0, END - y, 0), 'step')
def level(q):
    """Высота линии ступеней в точке q вдоль спуска."""
    F = N * RUN
    return 0 if q < 0 else -q / RUN * RISE if q < F else -N * RISE if q < F + LAND else max(DEEP, -N * RISE - (q - F - LAND) / RUN * RISE)

# --- Стены спуска и парапет: плиты с накрывочным камнем
for s in (-1, 1):
    # нижняя часть идёт до конца перехода, верхняя — только до края проёма; обе смотрят внутрь
    for y0, y1, z0, z1 in ((-0.9, END, DEEP - 0.1, CEIL), (-0.9, OPEN, CEIL, TOP)):
        if s < 0: S.grid((-A, y0, z0), (0, y1 - y0, 0), (0, 0, z1 - z0), 'granite')
        else: S.grid((A, y1, z0), (0, y0 - y1, 0), (0, 0, z1 - z0), 'granite')
    x0, x1 = (A, B) if s > 0 else (-B, -A)
    S.box((x0, -0.9, -0.4), (x1, OPEN + 0.4, TOP), 'granite', '-z +z ' + ('-x' if s > 0 else '+x'), 1.2)
    S.box((x0 - 0.04, -0.95, TOP), (x1 + 0.04, OPEN + 0.44, TOP + 0.12), 'cap', '', 1.5)
S.box((-A, OPEN, -0.4), (A, OPEN + 0.4, TOP), 'granite', '-z +z -x +x -y', 1.2)
S.box((-A + 0.04, OPEN - 0.04, TOP), (A - 0.04, OPEN + 0.44, TOP + 0.12), 'cap', '-x +x', 1.5)
S.grid((-A, OPEN, CEIL), (2 * A, 0, 0), (0, 0, TOP - CEIL), 'granite')
S.box((-A, OPEN - 0.16, -0.42), (A, OPEN, -0.22), 'cap', '+y'); S.box((-A, OPEN - 0.1, CEIL), (A, OPEN, CEIL + 0.22), 'cap', '+y')
S.grid((-A, END, CEIL), (2 * A, 0, 0), (0, OPEN - END, 0), 'ceiling')
# --- Конец перехода: стена с дверями и светильники
S.grid((-A, END, DEEP), (2 * A, 0, 0), (0, 0, CEIL - DEEP), 'granite')
for k in range(4):
    x = -1.5 + k * 0.75; S.box((x + 0.04, END - 0.05, DEEP + 0.05), (x + 0.71, END - 0.03, DEEP + 2.15), 'glow', '+y'); S.box((x - 0.02, END - 0.09, DEEP), (x + 0.04, END, DEEP + 2.25), 'steel', '+y')
S.box((1.48, END - 0.09, DEEP), (1.54, END, DEEP + 2.25), 'steel', '+y'); S.box((-1.52, END - 0.09, DEEP + 2.15), (1.54, END, DEEP + 2.25), 'steel', '+y')
for q in (9.6, 11.4, 13.0): S.box((-0.9, q, CEIL - 0.05), (0.9, q + 0.16, CEIL), 'glow', '+z')
# --- Поручни в две нитки, на стойках от стены
F = N * RUN
for s in (-1, 1):
    x = s * (A - 0.1)
    for h in (0.62, 0.9): S.tube([(x, -0.35, h)] + [(x, q, level(q) + h) for q in (0, F, F + LAND, 2 * F + LAND)] + [(x, END - 1.2, DEEP + h)], 0.024, 'steel')
    for q in (0.1, 1.6, 3.1, 4.6, 6.2, 7.7, 9.2, 10.7): S.tube([(s * A, q, level(q) + 0.55), (x, q, level(q) + 0.6), (x, q, level(q) + 0.9)], 0.014, 'steel', 6)
# --- Аппарель для колясок: два стальных швеллера
for x in (-A + 0.38, -A + 0.88):
    for a, b in ((0, F), (F, F + LAND), (F + LAND, 2 * F + LAND)):
        p, q = Vector((x, a, level(a) + 0.03)), Vector((x, b, level(b) + 0.03))
        S.quad([p, p + Vector((0.2, 0, 0)), q + Vector((0.2, 0, 0)), q], 'steel')
        for e in (0, 0.2): S.tube([p + Vector((e, 0, 0.03)), q + Vector((e, 0, 0.03))], 0.012, 'steel', 6)
# --- Подход: гранитные плиты и жёлтая тактильная полоса
S.box((-A, -2.0, -0.3), (A, 0, 0.012), 'step', '-z', 0.9); S.box((-A, -0.95, 0.012), (A, -0.35, 0.022), 'yellow', '-z')

# --- Столб с коробом: начало координат у земли
G = Part(); W, Z0, Z1 = 0.42, 2.55, 3.75
G.tube([(0, 0, 0), (0, 0, Z0)], 0.05, 'steel', 12); G.tube([(0, 0, 0), (0, 0, 0.03)], 0.13, 'steel', 12)
G.box((-W, -W, Z0), (W, W, Z0 + 0.03), 'steel'); G.box((-W, -W, Z1 - 0.03), (W, W, Z1), 'steel')
for a in (-1, 1):
    for b in (-1, 1): G.box((a * W - 0.035, b * W - 0.035, Z0), (a * W + 0.035, b * W + 0.035, Z1), 'steel')
w = W + 0.012; uv = [(0, 0), (1, 0), (1, 1), (0, 1)]; z0, z1 = Z0 + 0.03, Z1 - 0.03; e = W - 0.03
for p in ([(-e, -w, z0), (e, -w, z0), (e, -w, z1), (-e, -w, z1)], [(w, -e, z0), (w, e, z0), (w, e, z1), (w, -e, z1)], [(e, w, z0), (-e, w, z0), (-e, w, z1), (e, w, z1)], [(-w, e, z0), (-w, -e, z0), (-w, -e, z1), (-w, e, z1)]): G.quad(p, 'sign', uv)

NAMES = ['granite', 'cap', 'step', 'steel', 'yellow', 'ceiling', 'glow', 'sign']; mats = {}
for n, c in zip(NAMES, [(.16, .17, .155), (.24, .25, .23), (.3, .3, .28), (.6, .62, .64), (.8, .5, .06), (.5, .5, .48), (1, .85, .6), (.9, .9, .88)]):
    m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = 0.3 if n == 'steel' else 0.7; b.inputs['Metallic'].default_value = 1 if n == 'steel' else 0
    if n == 'glow': b.inputs['Emission Color'].default_value = (1, .8, .5, 1); b.inputs['Emission Strength'].default_value = 3
    mats[n] = m

def build(name, part, shade):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in part.v], [], part.f); used = sorted(set(part.m), key=NAMES.index)
    for n in used: me.materials.append(mats[n])
    for p, m in zip(me.polygons, part.m): p.material_index = used.index(m)
    uv = me.uv_layers.new(name='UVMap').data
    for p, q in zip(me.polygons, part.uv):
        for l, c in zip(p.loop_indices, q): uv[l].uv = c
    col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT').data
    if shade:
        # земля вокруг проёма тоже заслоняет небо
        g = 40; earth = [((-g, -g, 0), (g, -g, 0), (g, -.9, 0), (-g, -.9, 0)), ((-g, OPEN + .4, 0), (g, OPEN + .4, 0), (g, g, 0), (-g, g, 0)), ((-g, -.9, 0), (-B, -.9, 0), (-B, OPEN + .4, 0), (-g, OPEN + .4, 0)), ((B, -.9, 0), (g, -.9, 0), (g, OPEN + .4, 0), (B, OPEN + .4, 0))]
        V, Q = [tuple(v) for v in part.v], [f for f, m in zip(part.f, part.m) if m not in ('steel', 'glow', 'yellow')]
        for q in earth: Q.append(tuple(range(len(V), len(V) + 4))); V += q
        tree = BVHTree.FromPolygons(V, Q); random.seed(4); memo = {}
        for p in me.polygons:
            n = p.normal; t = n.orthogonal().normalized(); b = n.cross(t)
            for vi in p.vertices:
                # точку чуть сдвигаем к середине грани, чтобы лучи не цеплялись за соседнюю стену
                o = me.vertices[vi].co.lerp(p.center, 0.03) + n * 0.02; key = tuple(round(c, 2) for c in (*o, *n)); k = memo.get(key)
                if k is None:
                    hit = 0
                    for i in range(96):
                        r = math.sqrt((i + 0.5) / 96); a = i * 2.39996; d = t * (r * math.cos(a)) + b * (r * math.sin(a)) + n * math.sqrt(1 - r * r)
                        if d.z > 0 and tree.ray_cast(o, d)[0] is None: hit += 1
                        elif d.z <= 0 and tree.ray_cast(o, d, 6)[0] is None: hit += 0.6
                    k = memo[key] = 0.1 + 0.9 * hit / 96
                col[vi].color = (k, k, k, 1)
    else:
        for c in col: c.color = (1, 1, 1, 1)
    me.color_attributes.active_color = me.color_attributes['Col']; o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); return o

stairs, sign = build('Stairs', S, True), build('Sign', G, False)
print('граней:', len(S.f), len(G.f), 'глубина', DEEP)
bpy.ops.export_scene.gltf(filepath=args[0], export_format='GLB', export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_animations=False)
if len(args) > 1:
    sc = bpy.context.scene; sign.location = (B - 0.2, -0.6, TOP + 0.12)
    for q in ((-9, -9, 9, -.9), (-9, OPEN + .4, 9, 20), (-9, -.9, -B, OPEN + .4), (B, -.9, 9, OPEN + .4)):
        bpy.ops.mesh.primitive_plane_add(size=1, location=((q[0] + q[2]) / 2, (q[1] + q[3]) / 2, 0)); bpy.context.object.scale = (q[2] - q[0], q[3] - q[1], 1)
    for n, m in mats.items():
        if n not in ('steel', 'glow', 'sign'):
            m.use_backface_culling = True
    w = sc.world = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.6, .75, 1, 1)
    l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'SUN')); l.data.energy = 3; l.rotation_euler = (.7, .3, .4); sc.collection.objects.link(l)
    c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(c); c.location = (4.6, -5.2, 3.6); c.rotation_euler = (Vector((-0.4, 3.6, -0.9)) - c.location).to_track_quat('-Z', 'Y').to_euler(); c.data.lens = 28; sc.camera = c
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 24; sc.cycles.use_denoising = False; sc.render.resolution_x, sc.render.resolution_y = 1100, 800; sc.render.filepath = args[1]; bpy.ops.render.render(write_still=True)
