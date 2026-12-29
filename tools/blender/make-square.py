# Площадь Победы в Минске: обелиск на ступенях, блоки с венками, камни городов-героев, вечный огонь, фонарь, вазон, цветы.
#   blender -b --python tools/blender/make-square.py -- public/models/obelisk.glb Monument,Wreath [папка для снимков]
#   blender -b --python tools/blender/make-square.py -- public/models/square.glb rest [папка для снимков]
# Две сборки идут независимо, их можно запускать одновременно: на обелиск уходит несколько минут, на остальное — меньше минуты.
# Образец для глаз — спутниковый снимок, панорамы и фотографии с Викисклада. Размеры сняты со снимка (12 см на точку) и фото.
# Оси обелиска: X — поперёк проспекта, −Y — вперёд, к вечному огню; ноль — верх ступеней. У остальных предметов ноль — земля.
# Затенение посчитано лучами и лежит в цвете вершин вместе с оттенком.
import bpy, bmesh, sys, math, random, time
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index('--') + 1:]
BIG = {'Monument', 'Wreath'}; want = (lambda n: n not in BIG) if args[1] == 'rest' else (lambda n: n in args[1].split(','))
bpy.ops.wm.read_factory_settings(use_empty=True)
START = time.time()
TAU = math.tau
MATS = {'granite': ((.17, .19, .18), .5, 0), 'step': ((.42, .41, .38), .7, 0), 'black': ((.03, .033, .036), .2, 0), 'red': ((.3, .09, .07), .3, 0), 'bronze': ((.09, .08, .06), .45, .6), 'gold': ((.75, .5, .12), .3, .9), 'silver': ((.8, .78, .72), .3, .8),
        'ruby': ((.45, .01, .03), .2, 0), 'cast': ((.78, .77, .72), .5, 0), 'pole': ((.33, .35, .35), .5, .3), 'dome': ((.5, .46, .33), .5, 0), 'rim': ((.1, .09, .07), .5, .3), 'bulb': ((.9, .9, .88), .1, 0), 'iron': ((.02, .02, .022), .5, .4),
        'leaf': ((.06, .13, .03), .8, 0), 'flower': ((.55, .01, .015), .6, 0), 'stone': ((.36, .36, .35), .6, 0), 'metal': ((.1, .12, .12), .4, .5), 'grain': ((.42, .42, .4), .6, 0), 'patina': ((.09, .12, .11), .45, .5)}
mats = {}
for n, (c, r, m) in MATS.items():
    k = bpy.data.materials.new(n); k.use_nodes = True; b = k.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = m
    v = k.node_tree.nodes.new('ShaderNodeVertexColor'); v.layer_name = 'Col'; x = k.node_tree.nodes.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; x.inputs[6].default_value = (*c, 1); k.node_tree.links.new(v.outputs[0], x.inputs[7]); mats[n] = (k, x, b)

class Part:
    """Набор граней с материалом, развёрткой в метрах и оттенком."""
    def __init__(s): s.v, s.f, s.m, s.uv, s.t, s.sm = [], [], [], [], [], []
    def face(s, p, mat, k=1.0, tint=1.0, smooth=False):
        p = [Vector(q) for q in p]; n = Vector()
        for a, b in zip(p, p[1:] + p[:1]): n += a.cross(b)
        ax = max(range(3), key=lambda i: abs(n[i])); u, w = [(1, 2), (0, 2), (0, 1)][ax]
        i = len(s.v); s.v += p; s.f.append(tuple(range(i, i + len(p)))); s.m.append(mat); s.uv.append([(q[u] / 3 / k, q[w] / 3 / k) for q in p]); s.t.append(tint); s.sm.append(smooth)
    def patch(s, a, b, c, d, mat, step=1.0, k=1.0, tint=1.0):
        """Четырёхугольник a b c d (против часовой снаружи), поделённый на клетки: иначе затенению негде лечь."""
        a, b, c, d = map(Vector, (a, b, c, d)); n = max(1, math.ceil(max((b - a).length, (c - d).length) / step)); m = max(1, math.ceil(max((d - a).length, (c - b).length) / step))
        P = lambda i, j: (a.lerp(b, i / n)).lerp(d.lerp(c, i / n), j / m)
        for i in range(n):
            for j in range(m): s.face([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], mat, k, tint)
    def stack(s, rings, mat, step=1.0, k=1.0):
        """Ярусы: кольца точек одинаковой длины снизу вверх."""
        for q, w in zip(rings, rings[1:]):
            for i in range(len(q)):
                j = (i + 1) % len(q); s.patch(q[i], q[j], w[j], w[i], mat, step, k)
    def cap(s, ring, mat, step=1.5, k=1.0, hole=None):
        if hole:
            for i in range(len(ring)): j = (i + 1) % len(ring); s.patch(ring[i], ring[j], hole[j], hole[i], mat, step, k)
        else: s.face(ring, mat, k)
    def box(s, a, b, mat, step=9, k=1.0, skip='', M=None):
        (x0, y0, z0), (x1, y1, z1) = a, b; F = M or Matrix()
        for q, o in (('-x', ((x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1))), ('+x', ((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1))), ('-y', ((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1))), ('+y', ((x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1))), ('-z', ((x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0))), ('+z', ((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)))):
            if q not in skip.split(): s.patch(*[F @ Vector(p) for p in o], mat, step, k)
    def lathe(s, prof, mat, n=16, at=(0, 0, 0), smooth=True, tint=1.0):
        o = Vector(at); R = [[o + Vector((r * math.cos(TAU * i / n), r * math.sin(TAU * i / n), z)) for i in range(n)] for r, z in prof]
        for q, w in zip(R, R[1:]):
            for i in range(n):
                j = (i + 1) % n; f = [q[i], q[j], w[j], w[i]]; f = [p for t, p in enumerate(f) if (p - f[t - 1]).length > 1e-6]
                if len(f) > 2: s.face(f, mat, 1, tint, smooth)
    def tube(s, pts, r, mat, n=8, smooth=True, tint=1.0, ends=True):
        pts = [Vector(p) for p in pts]; rr = r if isinstance(r, (list, tuple)) else [r] * len(pts); rings, a = [], None
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            a = (d.orthogonal() if a is None else a - d * a.dot(d)).normalized(); b = d.cross(a); rings.append([p + (a * math.cos(t) + b * math.sin(t)) * rr[i] for t in (k * TAU / n for k in range(n))])
        for q, w in zip(rings, rings[1:]):
            for k in range(n): s.face([q[k], q[(k + 1) % n], w[(k + 1) % n], w[k]], mat, 1, tint, smooth)
        if ends: s.face(rings[0][::-1], mat, 1, tint); s.face(rings[-1], mat, 1, tint)
    def leaf(s, o, d, up, L, W, mat, tint, fold=.35):
        """Лист: два треугольника со сгибом по жилке."""
        o, d = Vector(o), Vector(d).normalized(); side = d.cross(Vector(up)); side = (side if side.length > 1e-3 else d.orthogonal()).normalized(); n = side.cross(d); e = o + d * L; m = o + d * L * .45
        s.face([o, m + side * W + n * W * fold, e], mat, 1, tint); s.face([o, e, m - side * W + n * W * fold], mat, 1, tint)
    def add(s, q, M=Matrix(), mat=None):
        i = len(s.v); s.v += [M @ v for v in q.v]; s.f += [tuple(k + i for k in f) for f in q.f]; s.m += [mat or m for m in q.m]; s.uv += q.uv; s.t += q.t; s.sm += q.sm

def build(name, part, ground=None, rays=72, floor=.16, reach=9, open_mats=('leaf', 'flower', 'bulb')):
    """Меш с затенением лучами. ground — высота земли, которая тоже заслоняет небо снизу."""
    if not want(name): return
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in part.v], [], part.f); used = [n for n in MATS if n in set(part.m)]
    for n in used: me.materials.append(mats[n][0])
    for p, m, q in zip(me.polygons, part.m, part.sm): p.material_index = used.index(m); p.use_smooth = q
    uv = me.uv_layers.new(name='UVMap').data
    for p, q in zip(me.polygons, part.uv):
        for l, c in zip(p.loop_indices, q): uv[l].uv = c
    col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT').data
    V, Q = [tuple(v) for v in part.v], [f for f, m in zip(part.f, part.m) if m != 'bulb']
    if ground is not None: i = len(V); V += [(-60, -60, ground), (60, -60, ground), (60, 60, ground), (-60, 60, ground)]; Q.append((i, i + 1, i + 2, i + 3))
    tree = BVHTree.FromPolygons(V, Q); memo = {}
    for p, m, tint in zip(me.polygons, part.m, part.t):
        n = p.normal
        for vi in p.vertices:
            soft = p.use_smooth; N = me.vertices[vi].normal if soft else n; o = me.vertices[vi].co + N * .015 if soft else me.vertices[vi].co.lerp(p.center, .04) + n * .012; key = vi if soft else tuple(round(c, 2) for c in (*o, *n)); k = memo.get(key)
            if k is None:
                hit = 0; t = N.orthogonal().normalized(); b = N.cross(t)
                for i in range(rays):
                    r = math.sqrt((i + .5) / rays); a = i * 2.39996; d = t * (r * math.cos(a)) + b * (r * math.sin(a)) + N * math.sqrt(1 - r * r); h = tree.ray_cast(o, d, reach)
                    hit += 1 if h[0] is None else .5 * min(1, h[3] / reach)
                k = memo[key] = floor + (1 - floor) * hit / rays
            if m in open_mats: k = .55 + .45 * k
            c = tint if isinstance(tint, tuple) else (tint,) * 3; col[vi].color = (c[0] * k, c[1] * k, c[2] * k, 1)
    me.color_attributes.active_color = me.color_attributes['Col']; o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); print(name, 'треугольников', sum(len(f) - 2 for f in part.f), 'секунд с начала', round(time.time() - START)); return o

def octo(a, c, z): b = a - c; return [Vector(p) for p in ((a, -b, z), (a, b, z), (b, a, z), (-b, a, z), (-a, b, z), (-a, -b, z), (-b, -a, z), (b, -a, z))]
def sq(a, z): return [Vector(p) for p in ((a, -a, z), (a, a, z), (-a, a, z), (-a, -a, z))]
turn = lambda i: Matrix.Rotation(i * TAU / 4, 4, 'Z')        # i = 0 — грань, обращённая к вечному огню (−Y)
def star(R, r, n=5, a0=math.pi / 2): return [Vector((math.cos(a0 + k * math.pi / n) * (r if k % 2 else R), 0, math.sin(a0 + k * math.pi / n) * (r if k % 2 else R))) for k in range(2 * n)]
def gem(s, R, r, y, h, mat, M, tint=1.0):
    """Гранёная звезда лицом к −Y."""
    p = star(R, r); c = M @ Vector((0, y - h, 0))
    for i in range(10): s.face([M @ (p[i] + Vector((0, y, 0))), M @ (p[(i + 1) % 10] + Vector((0, y, 0))), c][::-1], mat, 1, tint * (1 if i % 2 else .8))

# ---------- Скульптура: фигуры из простых тел, слитые в одну поверхность ----------
def ball_mesh(n=12, m=8):
    v = [(0, 0, 1)] + [(math.sin(j * math.pi / m) * math.cos(i * TAU / n), math.sin(j * math.pi / m) * math.sin(i * TAU / n), math.cos(j * math.pi / m)) for j in range(1, m) for i in range(n)] + [(0, 0, -1)]; e = len(v) - 1; k = lambda j, i: 1 + (j - 1) * n + i % n
    return [Vector(q) for q in v], [(0, k(1, i), k(1, i + 1)) for i in range(n)] + [(k(j, i), k(j + 1, i), k(j + 1, i + 1), k(j, i + 1)) for j in range(1, m - 1) for i in range(n)] + [(k(m - 1, i), e, k(m - 1, i + 1)) for i in range(n)]
BALL = ball_mesh()
class Clay:
    """Тела копятся простыми списками: операции bmesh на растущей сетке замедляли сборку в десятки раз."""
    def __init__(s): s.v, s.f = [], []
    def put(s, v, f): i = len(s.v); s.v += v; s.f += [tuple(k + i for k in q) for q in f]
    def ball(s, p, r, q=(1, 1, 1), rot=0): M = Matrix.Translation(p) @ Matrix.Rotation(rot, 4, 'Y') @ Matrix.Diagonal((r * q[0], r * q[1], r * q[2], 1)); s.put([M @ v for v in BALL[0]], BALL[1])
    def cone(s, a, b, r, t, n=10, flat=1):
        d = b - a; M = Matrix.Translation(a) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4() @ Matrix.Diagonal((1, flat, 1, 1)); L = d.length
        s.put([M @ Vector((math.cos(k * TAU / n) * q, math.sin(k * TAU / n) * q, z)) for q, z in ((r, 0), (t, L)) for k in range(n)], [(k, (k + 1) % n, (k + 1) % n + n, k + n) for k in range(n)] + [tuple(range(n))[::-1], tuple(range(n, 2 * n))])
    def limb(s, a, b, r, t): a, b = Vector(a), Vector(b); s.cone(a, b, r, t); s.ball(a, r); s.ball(b, t)
    def skirt(s, a, b, r, t):
        s.cone(a, b, r, t, 14, .74)
        for k in range(5): q = (k - 2) * .42; o = Vector((math.sin(q) * t * .95, -math.cos(q) * t * .72, 0)); s.limb(a.lerp(b, .35) + o * .8, b + o, .012, .022)
    def slab(s, pts, w):
        """Полотнище: ряд точек верха и низа, толщина w."""
        n = len(pts[0]); A, B, C, D = 0, n, 2 * n, 3 * n; f = []
        for i in range(n - 1): f += [(A + i, B + i, B + i + 1, A + i + 1), (C + i, C + i + 1, D + i + 1, D + i), (A + i, A + i + 1, C + i + 1, C + i), (B + i, D + i, D + i + 1, B + i + 1)]
        s.put([Vector(p) + Vector((0, d, 0)) for d in (-w / 2, w / 2) for row in pts for p in row], f + [(A, C, D, B), (A + n - 1, B + n - 1, D + n - 1, C + n - 1)])
    def man(s, x, y, z, h, R, pose='stand', coat=.5, hat='cap', gun=0, turnx=0):
        """Человек ростом h, стоящий в (x, z) на глубине y; лицом к −Y."""
        V = lambda a, b, c: Vector((x + (a + (b * .0)) * h, y + b * h, z + c * h)); q = 1 if R.random() < .5 else -1; e = R.uniform(-.03, .03) + turnx
        low = .3 if pose == 'kneel' else 0; hip, neck = V(0, 0, .5 - low), V(e, -.02, .82 - low); head = V(e * 1.5, -.045, .925 - low)
        if pose == 'kneel': s.limb(hip, V(.12 * q, -.14, .24), .07 * h, .055 * h); s.limb(V(.12 * q, -.14, .24), V(.12 * q, -.1, .02), .055 * h, .045 * h); s.limb(hip, V(-.1 * q, 0, .05), .07 * h, .05 * h); s.limb(V(-.1 * q, 0, .05), V(-.26 * q, .02, .04), .05 * h, .04 * h)
        else:
            for k in (-1, 1): knee = V(k * .055 + e * .3, -.05 - .03 * (k == q), .27); s.limb(hip, knee, .072 * h, .055 * h); s.limb(knee, V(k * .075, -.02, .03), .052 * h, .04 * h); s.ball(V(k * .08, -.06, .025), .045 * h, (1, 1.7, .7))
            if hat == 'shawl' or R.random() < coat: s.skirt(V(0, 0, .6), V(e, -.012, .15 if hat == 'shawl' else .24), .1 * h, .135 * h)
        s.limb(hip, V(e * .6, -.01, .7 - low), .098 * h, .125 * h); s.ball(V(e * .8, -.01, .74 - low), .135 * h, (1.12, .78, .85)); s.limb(neck, head, .045 * h, .05 * h); s.ball(head, .068 * h, (.88, 1, 1.18)); s.ball(head + Vector((0, -.066 * h, -.008 * h)), .017 * h)
        if hat == 'helmet': s.ball(head + Vector((0, .006 * h, .026 * h)), .083 * h, (1, 1.12, .82))
        elif hat == 'cap': s.ball(head + Vector((0, 0, .058 * h)), .078 * h, (1.05, 1.1, .45)); s.ball(head + Vector((0, -.07 * h, .045 * h)), .04 * h, (1.2, 1, .25))
        elif hat == 'shawl': s.ball(head + Vector((0, .02 * h, .01 * h)), .086 * h, (.95, 1, 1.15)); s.limb(head, V(e, .01, .76 - low), .07 * h, .11 * h)
        for k in (-1, 1):
            sh = V(e + k * .135, -.01, .785 - low); up = pose == 'raise' and k == q
            if up: el, ha = V(e + k * .22, -.07, .93 - low), V(e + k * .25, -.09, 1.12 - low)
            elif gun or R.random() < .5: el, ha = V(e + k * .19, -.05, .62 - low), V(e - k * .02 + .02, -.15, .64 - low + .05 * k)
            else: el, ha = V(e + k * .18, -.02, .61 - low), V(e + k * .2, -.08, .46 - low)
            s.limb(sh, el, .048 * h, .04 * h); s.limb(el, ha, .04 * h, .03 * h); s.ball(ha, .036 * h)
        if gun: s.limb(V(e - .2 * q, -.17, .5 - low), V(e + .24 * q, -.17, .82 - low), .02 * h, .014 * h); s.limb(V(e - .05 * q, -.17, .6 - low), V(e - .02 * q, -.17, .5 - low), .02 * h, .018 * h)
        return head
    def banner(s, a, b, w, y, R):
        """Знамя на древке a→b с полотнищем шириной w."""
        a, b = Vector((a[0], y, a[1])), Vector((b[0], y, b[1])); s.limb(a, b, .028, .024); s.ball(b + (b - a).normalized() * .07, .045, (.7, .7, 1.7)); n = 9; f = R.uniform(0, 6)
        rows = [[(t + Vector((w * i / (n - 1), math.sin(f + i * 1.15) * .07 - .03, -.05 * i / (n - 1) * abs(w) + math.sin(f + i * .8) * .03))) for i in range(n)] for t in (b, b.lerp(a, .42))]; s.slab([rows[1], rows[0]], .05)
    def part(s, voxel, tris, mat, M=Matrix(), cut=None):
        """Сливает тела, упрощает и отдаёт грани. cut — глубина, дальше которой всё спрятано в стене."""
        me = bpy.data.meshes.new('clay'); me.from_pydata([tuple(v) for v in s.v], [], s.f); o = bpy.data.objects.new('clay', me); bpy.context.collection.objects.link(o)
        r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = voxel; g = bpy.context.evaluated_depsgraph_get(); q = bpy.data.meshes.new_from_object(o.evaluated_get(g)); o.modifiers.clear(); o.data = q
        k = o.modifiers.new('s', 'SMOOTH'); k.factor = .5; k.iterations = 2; d = o.modifiers.new('d', 'DECIMATE'); n = sum(len(p.vertices) - 2 for p in q.polygons)
        if cut is not None:
            t = bmesh.new(); t.from_mesh(q); bmesh.ops.bisect_plane(t, geom=t.verts[:] + t.edges[:] + t.faces[:], plane_co=(0, cut, 0), plane_no=(0, 1, 0), clear_outer=True); t.to_mesh(q); t.free(); n = sum(len(p.vertices) - 2 for p in q.polygons)
        d.ratio = min(1, tris / max(1, n)); bpy.context.view_layer.update(); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); P = Part(); P.v = [M @ v.co for v in e.vertices]
        for f in e.polygons: P.f.append(tuple(f.vertices)); P.m.append(mat); P.uv.append([(e.vertices[i].co.x, e.vertices[i].co.z) for i in f.vertices]); P.t.append(1.0); P.sm.append(True)
        bpy.data.objects.remove(o); return P

# ================= Обелиск =================
M = Part(); RISE, RUN, TOP = .16, .36, 12.7
reg = lambda R, z: octo(R, R * .5858, z)
for k in range(10):
    R = TOP + RUN * k; z = -RISE * k; M.stack([reg(R, z - RISE), reg(R, z - .03), reg(R + .025, z - .022), reg(R + .025, z)], 'step', 1.6, .8)
    M.cap(reg(R + .025, z), 'step', 1.6, .8, hole=reg(R - RUN if k else 6.7, z))
# Скошенное основание: внизу восьмиугольник, вверху квадрат; над ним второй ярус, полочка, горельефы, карниз
M.stack([octo(7.02, 2.35, -.02), octo(7.02, 2.35, .1), octo(6.9, 2.3, .13), octo(3.68, .004, 2.0)], 'granite', .8, .9)
M.stack([sq(3.68, 2.0), sq(3.5, 2.02), sq(3.12, 3.42), sq(3.2, 3.46), sq(3.2, 3.56), sq(3.08, 3.62), sq(2.96, 3.74), sq(2.86, 3.92)], 'granite', .8, .9)
D0, D1, DH = 2.72, 3.92, 7.28
M.stack([sq(2.86, 3.92), sq(D0, 3.94)], 'granite', 2); FR = .26
for i in range(4):
    T = turn(i); q = lambda x, y, z: T @ Vector((x, y, z)); W = D0 - FR; a, b = D1 + .14, DH - .1
    for x0, x1, z0, z1 in ((-D0, D0, D1, a), (-D0, D0, b, DH), (-D0, -W, a, b), (W, D0, a, b)): M.patch(q(x0, -D0, z0), q(x1, -D0, z0), q(x1, -D0, z1), q(x0, -D0, z1), 'granite', .9)
    M.patch(q(-W, -D0 + .12, a), q(W, -D0 + .12, a), q(W, -D0 + .12, b), q(-W, -D0 + .12, b), 'bronze', .5)
    for c in (((-W, a), (W, a)), ((W, a), (W, b)), ((W, b), (-W, b)), ((-W, b), (-W, a))): (x0, z0), (x1, z1) = c; M.patch(q(x0, -D0, z0), q(x1, -D0, z1), q(x1, -D0 + .12, z1), q(x0, -D0 + .12, z0), 'bronze', .8)
M.stack([sq(D0, DH), sq(2.8, DH + .02), sq(2.8, DH + .1), sq(2.98, DH + .2), sq(3.08, DH + .24), sq(3.08, DH + .42), sq(2.98, DH + .46), sq(2.42, DH + .5), sq(2.4, DH + 1.42), sq(2.06, DH + 1.45), sq(2.04, DH + 2.0), sq(1.6, DH + 2.03)], 'granite', .9, .9)
S0, S1 = DH + 2.0, 32.2; SH0, SH1 = 1.58, 1.36; half = lambda z: SH0 + (SH1 - SH0) * (z - S0) / (S1 - S0)
# Каменные валики по углам у начала ствола
for i in range(4):
    for s in (-1, 1):
        T = turn(i); c = [T @ Vector(p) for p in ((s * .55, -1.72, S0 + .2), (s * 2.02, -1.72, S0 + .2))]; M.tube(c, .2, 'granite', 12); M.tube([c[0].lerp(c[1], -.02), c[0].lerp(c[1], .05)], .235, 'granite', 12)
    M.box((-1.6, -1.9, S0), (1.6, -1.55, S0 + .16), 'granite', 1, 1, '-z', turn(i))
BANDS = [(S0 + 4.0 + 2.95 * k, .55, 5, 1) for k in range(6)] + [(28.95, .5, 5, 1), (29.75, .42, 6, 1), (30.6, 1.35, 4, 2)]
M.stack([sq(half(z), z) for z in sorted({S0, S0 + 1, S0 + 2, S1} | {round(b[0], 4) for b in BANDS} | {round(b[0] + b[1], 4) for b in BANDS})] + [sq(.44, 34.85)], 'granite', 1.3, 1.55); M.cap(sq(.44, 34.85), 'granite')
# Узорные пояса ствола: плетёнка из ромбов между полочками; последний пояс — высокий, у самой вершины
def band(z0, h, cells, rows=1):
    for i in range(4):
        T = turn(i); r = half(z0 + h / 2); q = lambda x, o, z: T @ Vector((x, -r - o, z)); w = 2 * r / cells; g = (h - .1) / rows
        M.box((-r - .035, -r - .04, z0), (r + .035, -r + .1, z0 + .05), 'granite', 2, 1, '+y -z', T); M.box((-r - .035, -r - .04, z0 + h - .05), (r + .035, -r + .1, z0 + h), 'granite', 2, 1, '+y', T)
        for j in range(rows):
            for c in range(cells):
                x, z = -r + c * w, z0 + .05 + j * g
                for (xa, za), (xb, zb) in (((x, z), (x + w, z + g)), ((x, z + g), (x + w, z))):
                    d = Vector((xb - xa, 0, zb - za)).normalized(); n = Vector((-d.z, 0, d.x)) * .035; A, B = Vector((xa, 0, za)), Vector((xb, 0, zb)); f = lambda p, o: T @ Vector((p.x, -r - o, p.z))
                    M.face([f(A - n, .035), f(B - n, .035), f(B + n, .035), f(A + n, .035)], 'granite', 1, 1.15); M.face([f(A - n, 0), f(B - n, 0), f(B - n, .035), f(A - n, .035)], 'granite', 1, .7); M.face([f(B + n, 0), f(A + n, 0), f(A + n, .035), f(B + n, .035)], 'granite', 1, .7)
                M.face([q(x + w / 2 - .07, .03, z + g / 2), q(x + w / 2, .03, z + g / 2 - .07), q(x + w / 2 + .07, .03, z + g / 2), q(x + w / 2, .03, z + g / 2 + .07)], 'granite', 1, .6)
for b in BANDS: band(*b)
# Горельефы: у каждой грани своя сцена
def scene(i):
    R = random.Random(11 + i); C = Clay(); W = 2.32
    for k in range(7): C.man(-W + .3 + k * (2 * W - .6) / 6 + R.uniform(-.08, .08), .02, .05, 2.45 + R.uniform(-.12, .16), R, 'stand', .4, R.choice(['helmet', 'cap', 'cap', 'shawl']) if i in (1, 3) else R.choice(['helmet', 'cap']), R.random() < .3)
    front = [('stand', 0, 'cap'), ('raise', 0, 'cap'), ('stand', 1, 'helmet'), ('kneel', 0, 'shawl'), ('stand', 1, 'helmet')] if i == 0 else [('stand', 1, 'helmet'), ('kneel', 1, 'helmet'), ('raise', 0, 'cap'), ('stand', 1, 'helmet'), ('kneel', 0, 'cap')] if i == 1 else [('kneel', 0, 'shawl'), ('stand', 0, 'shawl'), ('stand', 0, 'cap'), ('kneel', 0, ''), ('stand', 0, 'shawl')] if i == 2 else [('stand', 1, 'cap'), ('raise', 1, 'cap'), ('kneel', 1, 'cap'), ('stand', 0, 'shawl'), ('stand', 1, 'cap')]
    for k, (pose, gun, hat) in enumerate(front): C.man(-W + .55 + k * (2 * W - 1.1) / 4 + R.uniform(-.1, .1), -.2, .02, 2.2 + R.uniform(-.1, .12), R, pose, .5, hat, gun, R.uniform(-.05, .05))
    for a, b, w in {0: [((-.5, 1.3), (-.15, 2.92), 1.25), ((1.5, 1.6), (1.62, 2.9), -1.0)], 1: [((-1.4, 1.5), (-1.0, 2.9), 1.3)], 2: [((-1.9, 1.5), (-2.0, 2.9), 1.0), ((1.9, 1.5), (2.0, 2.9), -1.0), ((.2, 1.6), (.35, 2.92), .8)], 3: [((.8, 1.5), (1.05, 2.9), 1.1)]}[i]: C.banner(a, b, w, -.02, R)
    if i == 2: C.limb((-1.0, -.26, .16), (.7, -.26, .2), .16, .13); C.ball((.95, -.27, .26), .15)
    else:
        for k in range(5): C.ball((-W + .4 + k * 1.0, -.14, .04), .2 + R.random() * .1, (1.5, .8, .6))
    return C.part(.03, 7200, 'bronze', turn(i) @ Matrix.Translation((0, -D0 + .1, D1 + .16)) @ Matrix.Diagonal((1, .92, 1, 1)), .02)
if want('Monument'):
    for i in range(4): M.add(scene(i))
# Герб в венке из колосьев — только на передней грани
E = Clay(); zc = S0 + 2.05; Y = -half(zc)
for s in (-1, 1):
    for k in range(15):
        a = -1.35 + k * .175; p = lambda r: (s * math.cos(a) * r * .98, -.06, math.sin(a) * r * 1.22)
        E.limb(p(.96), p(1.02), .1, .1)
        for d, o in ((.16, -.1), (-.13, -.12), (.02, -.17)): x, _, z = p(1.0 + d); E.ball((x, o, z), .105, (.62, .7, 1.45), -s * (a - .5))
    E.slab([[(s * (.18 + .15 * t), -.12, -1.52 + .2 * math.sin(t * .8)) for t in range(7)], [(s * (.18 + .15 * t), -.12, -1.24 + .24 * math.sin(t * .8)) for t in range(7)]], .1)
E.ball((0, 0, -.38), .52, (1, .32, .82))
for k in range(9): a = math.pi * (k + .5) / 9; E.limb((math.cos(a) * .4, -.05, -.2 + math.sin(a) * .3), (math.cos(a) * .82, -.05, -.2 + math.sin(a) * .86), .045, .02)
E.limb((-.2, -.2, -.45), (.24, -.2, .12), .035, .035); E.ball((.25, -.2, .15), .08, (1.7, .8, .8), -.9)
for k in range(8): a, b = -.5 + k * .42, -.5 + (k + 1) * .42; E.limb((.02 + math.cos(a) * .27, -.2, -.06 + math.sin(a) * .27), (.02 + math.cos(b) * .27, -.2, -.06 + math.sin(b) * .27), .04, .04)
E.ball((0, -.1, -1.38), .2, (1.3, .6, .8)); M.add(E.part(.026, 5200, 'bronze', Matrix.Translation((0, Y, zc)), .02))
gem(M, .3, .12, -.06, .14, 'bronze', Matrix.Translation((0, Y, zc + 1.2)), 1.4)
# Орден «Победа» на точёной ножке
M.lathe([(.4, 34.85), (.44, 34.92), (.3, 34.98), (.13, 35.08), (.11, 35.3), (.24, 35.42), (.27, 35.52), (.2, 35.64), (.1, 35.74), (.13, 35.95), (.12, 36.3)], 'gold', 16)
OZ = 37.05
for s in (0, 2):
    T = Matrix.Translation((0, 0, OZ)) @ turn(s)
    for k in range(5):                                      # пучки лучей между концами звезды
        for j in range(-4, 5):
            a = math.pi / 2 + (k + .5) * TAU / 5 + j * .105; r = .98 - abs(j) * .035; d = Vector((math.cos(a), 0, math.sin(a))); n = Vector((-d.z, 0, d.x)); f = [T @ (d * u + n * w + Vector((0, -h, 0))) for u, w, h in ((.35, .05, .06), (r, .04, .03), (r + .06, 0, .03), (r, -.04, .03), (.35, -.05, .06))]; M.face(f, 'gold', 1, 1 if j % 2 else .72)
    gem(M, 1.34, .55, -.07, .13, 'silver', T); gem(M, 1.14, .46, -.105, .15, 'ruby', T)
    for r0, r1, y, mt, t in ((0, .34, .29, 'silver', .55), (.34, .45, .31, 'gold', 1)):
        for k in range(24): a, b = k * TAU / 24, (k + 1) * TAU / 24; f = [T @ Vector((math.cos(q) * r, -y, math.sin(q) * r)) for q, r in ((a, r0), (a, r1), (b, r1), (b, r0))]; M.face(f if r0 else f[:3], mt, 1, t)
    for a, b in (((-.045, -.2), (.045, .2)), ((-.14, -.24), (-.08, .02)), ((.08, -.24), (.14, .02)), ((-.3, -.27), (.3, -.22))): M.box((a[0], -.33, a[1]), (b[0], -.29, b[1]), 'gold', 9, 1, '+y', T)
build('Monument', M, None, 40)

# ================= Блок чёрного гранита с бронзовым венком =================
B = Part(); B.stack([sq(2.32, -1.7), sq(2.32, -.86), sq(2.27, -.82), sq(2.1, -.82), sq(2.1, .52), sq(2.06, .56)], 'black', .8); B.cap(sq(2.06, .56), 'black', .7, 1, hole=sq(.02, .56)); R = random.Random(5)
for k in range(10): a = k * TAU / 10; T = Matrix.Rotation(a, 4, 'Z'); B.box((1.48, -.09, .56), (1.78, .09, .72), 'bronze', 9, 1, '-z', T)
RW, RT, ZW = 1.58, .32, .98; ring = lambda a, t, r: Vector((math.cos(a) * (RW + math.cos(t) * r), math.sin(a) * (RW + math.cos(t) * r), ZW + math.sin(t) * r))
for k in range(36):
    for j in range(8): a, b, t, u = k * TAU / 36, (k + 1) * TAU / 36, j * TAU / 8, (j + 1) * TAU / 8; B.face([ring(a, t, RT), ring(b, t, RT), ring(b, u, RT), ring(a, u, RT)], 'bronze', 1, .75, True)
for k in range(900):
    a = R.random() * TAU; t = R.uniform(-.5, math.pi + .5); o = ring(a, t, RT * .92); n = (o - ring(a, 0, 0)).normalized(); d = Vector((-math.sin(a), math.cos(a), 0)); B.leaf(o, d + n * .28 + Vector((R.uniform(-.35, .35), R.uniform(-.35, .35), R.uniform(-.25, .25))), n, .2 + R.random() * .08, .06, 'bronze', R.uniform(.8, 1.5))
for k in range(4):
    for q in range(-2, 3):
        a = .4 + k * TAU / 4 + q * .045
        for j in range(9): t, u = -.6 + j * .5, -.1 + j * .5; f = [ring(x, y, RT + .07) for x, y in ((a - .022, t), (a + .022, t), (a + .022, u), (a - .022, u))]; B.face(f, 'bronze', 1, 1.25 if q % 2 else .95, True)
build('Wreath', B, -1.0, 40)

# ================= Камень города-героя: цельная глыба со скошенным верхом, «Золотая Звезда», название накладными буквами =================
# Ноль — земля в середине камня, −Y — к зрителю; плита под рядом (верх 0,09 м) строится в игре.
# Размеры рассчитаны по углам камня на трёх фотографиях: перед 0,40 м, зад 0,52 м над цоколем, столбик 1,27 м в 0,35 м за камнем.
LOW, HIGH, HALF = .56, .685, .5; SLOPE = (HIGH - LOW) / (2 * HALF); MID = (LOW + HIGH) / 2
def slab8(a, c, z): return [Vector((x, y, z(y) if callable(z) else z)) for x, y in ((a, -a + c), (a, a - c), (a - c, a), (-a + c, a), (-a, a - c), (-a, -a + c), (-a + c, -a), (a - c, -a))]
def relief(s, pts, h, mat, F, base=0, bevel=0, tint=1.0):
    """Накладка на верх камня: многоугольник (против часовой, u вправо, v вверх по склону), толщина h."""
    n = len(pts); c = [Vector(p) for p in pts]; E = [(c[(i + 1) % n] - c[i]).normalized() for i in range(n)]; N = [Vector((-e.y, e.x)) for e in E]; q = [c[i] + (N[i - 1] + N[i]) / max(.35, 1 + N[i - 1].dot(N[i])) * bevel for i in range(n)]
    lo = [F(p.x, p.y, base) for p in c]; up = [F(p.x, p.y, base + h - bevel) for p in c]; top = [F(p.x, p.y, base + h) for p in q]
    for i in range(n):
        j = (i + 1) % n; s.face([lo[i], lo[j], up[j], up[i]], mat, 1, tint * .8)
        if bevel: s.face([up[i], up[j], top[j], top[i]], mat, 1, tint * 1.25)
    s.face(top, mat, 1, tint)
H = Part(); H.stack([slab8(HALF - .03, .01, .06), slab8(HALF - .03, .01, .17)], 'black', .5)
z = lambda y: MID + y * SLOPE; B0 = slab8(HALF, .012, .165); H.face(B0[::-1], 'grain', .2, .5)
H.stack([B0, slab8(HALF, .012, lambda y: z(y) - .016), slab8(HALF - .016, .012, z)], 'grain', .22, .2); H.face(slab8(HALF - .016, .012, z), 'grain', .2)
c, n = math.cos(math.atan(SLOPE)), math.sin(math.atan(SLOPE)); ON = lambda u, v, h: Vector((u, v * c - h * n, MID + v * n + h * c))
SY, TY = -.19, 0                                          # середина звезды и низ колодки
half = [(.024, -.03), (.034, -.008), (.095, -.008), (.105, 0), (.105, .018), (.09, .028), (.09, .1), (.105, .11), (.105, .122), (.094, .128)]
relief(H, [(0, TY - .036)] + [(u, TY + v) for u, v in half] + [(-u, TY + v) for u, v in half[::-1]], .014, 'patina', ON, 0, .004, .9)
relief(H, [(.088, TY + .016), (.088, TY + .114), (-.088, TY + .114), (-.088, TY + .016)], .006, 'patina', ON, .014, .001, 1.05)
H.tube([ON(math.cos(a) * .014, TY - .052 + math.sin(a) * .014, .012) for a in [k * TAU / 12 for k in range(13)]], .0035, 'patina', 5, ends=False); H.tube([ON(0, TY - .045, .016), ON(0, TY - .008, .018)], .006, 'patina', 6)
p = [(math.cos(math.pi / 2 + k * TAU / 10) * (.07 if k % 2 else .123), SY + math.sin(math.pi / 2 + k * TAU / 10) * (.07 if k % 2 else .123)) for k in range(10)]
for i in range(10):
    a, b = p[i], p[(i + 1) % 10]; H.face([ON(*a, 0), ON(*b, 0), ON(*b, .01), ON(*a, .01)], 'patina', 1, .8); H.face([ON(*a, .01), ON(*b, .01), ON(0, SY, .032)], 'patina', 1, 1.25 if i % 2 else .85)
build('City', H, .1, 64)

# Буквы собственного начертания по фотографии: тонкие, геометрические. Линии — середины штрихов, высота буквы 1.
def bow(cx, cy, r, a, b, n=8): return [(cx + math.cos(math.radians(a + (b - a) * i / n)) * r, cy + math.sin(math.radians(a + (b - a) * i / n)) * r) for i in range(n + 1)]
W = .076; TOP = 1 - W
ABC = {'А': (.86, [[(.06, 0), (.43, .84), (.8, 0)], [(.2, .27), (.66, .27)]]), 'Л': (.84, [[(.06, 0), (.42, .84), (.78, 0)]]), 'М': (1.06, [[(.07, 0), (.2, .86), (.53, .2), (.86, .86), (.99, 0)]]), 'У': (.84, [[(.07, 1), (.44, .4)], [(.78, 1), (.2, 0)]]),
       'К': (.78, [[(W, 0), (W, 1)], [(.7, 1), (.16, .42)], [(.32, .62), (.74, 0)]]), 'Д': (.94, [[(.22, .2), (.47, .84), (.72, .2)], [(.07, -.12), (.07, .12), (.87, .12), (.87, -.12)]]), 'О': (1.0, [bow(.5, .5, .41, 0, 360, 24)]), 'С': (.88, [bow(.5, .5, .41, 48, 312, 18)]),
       'Р': (.64, [[(W, 0), (W, TOP), (.33, TOP), *bow(.33, .67, .24, 80, -80), (.33, .43), (W, .43)]]), 'В': (.68, [[(W, .52), (W, TOP), (.32, TOP), *bow(.32, .715, .195, 80, -80), (.32, .52), (W, .52)], [(W, .52), (W, W), (.36, W), *bow(.36, .305, .215, -80, 80), (.36, .52)]]),
       'Б': (.68, [[(.58, TOP), (W, TOP), (W, W), (.36, W), *bow(.36, .325, .235, -80, 80), (.36, .56), (W, .56)]]), 'Ь': (.68, [[(W, 1), (W, W), (.36, W), *bow(.36, .325, .235, -80, 80), (.36, .56), (W, .56)]]), 'Я': (.68, [[(.59, 0), (.59, TOP), (.35, TOP), *bow(.35, .67, .24, 100, 260), (.35, .43), (.59, .43)], [(.36, .43), (.08, 0)]]),
       'Е': (.62, [[(.58, TOP), (W, TOP), (W, W), (.58, W)], [(W, .5), (.53, .5)]]), 'Н': (.8, [[(W, 0), (W, 1)], [(.71, 0), (.71, 1)], [(W, .5), (.71, .5)]]), 'И': (.8, [[(W, 0), (W, 1)], [(.71, 0), (.71, 1)], [(W, .05), (.71, .95)]]), 'Й': (.8, [[(W, 0), (W, 1)], [(.71, 0), (.71, 1)], [(W, .05), (.71, .95)], [(.24, 1.26), (.33, 1.15), (.47, 1.15), (.56, 1.26)]]),
       'Г': (.6, [[(W, 0), (W, TOP), (.56, TOP)]]), 'П': (.78, [[(W, 0), (W, TOP), (.69, TOP), (.69, 0)]]), 'Т': (.7, [[(.02, TOP), (.68, TOP)], [(.35, 0), (.35, TOP)]]), 'Ч': (.74, [[(W, 1), (W, .6), *bow(.27, .6, .18, 190, 260, 4), (.65, .42)], [(.65, 0), (.65, 1)]])}
def stroke(s, pts, F, h, tint):
    """Штрих постоянной ширины со скосом на изломах."""
    P = [Vector(p) for p in pts]; loop = (P[0] - P[-1]).length < 1e-6; P = P[:-1] if loop else P; n = len(P); L, Q = [], []
    for i in range(n):
        d0 = (P[i] - P[i - 1]).normalized() if loop or i else None; d1 = (P[(i + 1) % n] - P[i]).normalized() if loop or i < n - 1 else None; d0 = d0 or d1; d1 = d1 or d0; a, b = Vector((-d0.y, d0.x)), Vector((-d1.y, d1.x)); m = (a + b).normalized(); k = min(2.1, 1 / max(.2, m.dot(a))) * W
        L.append(P[i] + m * k); Q.append(P[i] - m * k)
    for i in range(n if loop else n - 1):
        j = (i + 1) % n; f = lambda p, t: F(p.x, p.y, t)
        s.face([f(Q[i], h), f(Q[j], h), f(L[j], h), f(L[i], h)], 'patina', 1, tint); s.face([f(Q[i], 0), f(Q[j], 0), f(Q[j], h), f(Q[i], h)], 'patina', 1, tint * .8); s.face([f(L[j], 0), f(L[i], 0), f(L[i], h), f(L[j], h)], 'patina', 1, tint * .8)
    if not loop:
        for a, b in ((L[0], Q[0]), (Q[-1], L[-1])): s.face([F(a.x, a.y, 0), F(b.x, b.y, 0), F(b.x, b.y, h), F(a.x, a.y, h)], 'patina', 1, tint * .8)
CITIES = ['ЛЕНИНГРАД', 'ВОЛГОГРАД', 'СЕВАСТОПОЛЬ', 'КЕРЧЬ', 'БРЕСТСКАЯ КРЕПОСТЬ', 'СМОЛЕНСК', 'МУРМАНСК', 'ТУЛА', 'НОВОРОССИЙСК', 'ОДЕССА', 'КИЕВ', 'МОСКВА']
for i, name in enumerate(CITIES):
    Q = Part(); SZ = .068; lines = name.split(' ')
    for r, w in enumerate(lines):
        wide = sum(ABC[l][0] for l in w); gap = min(.6 if len(w) < 6 else .42, (.88 / SZ - wide) / (len(w) - 1)); x = -(wide + gap * (len(w) - 1)) / 2; y = (.352 if len(lines) == 1 else .4 - r * .1) - SZ / 2 
        for l in w:
            for k, q in enumerate(ABC[l][1]): stroke(Q, [(x + a, b) for a, b in q], lambda u, v, h: ON(u * SZ, y + v * SZ, h), .026 - k * .0004, .85)
            x += ABC[l][0] + gap
    build(f'Name{i}', Q, None, 24, .35)

# ================= Чёрный столбик-светильник за камнем: спереди косой срез, сверху круглая шапка =================
L = Part(); n, r = 40, .105; cut = lambda z: -r + max(0, z - .67) / .47 * .095; hs = [.03] + [.67 + .47 * k / 15 for k in range(16)]
def hoop(z, flat=True): return [Vector((math.cos(TAU * i / n) * r, max(math.sin(TAU * i / n) * r, cut(z) if flat else -r), z)) for i in range(n)]
R = [hoop(z) for z in hs]
for q, w in zip(R, R[1:]):
    for i in range(n):
        j = (i + 1) % n; f = [q[i], q[j], w[j], w[i]]; mid = sum(f, Vector()) / 4; face = mid.y < cut(mid.z) + .004 and mid.z > .67
        if (f[0] - f[1]).length + (f[2] - f[3]).length > 1e-5: L.face(f, 'black', 1, 1.5 if face else .85, not face)
cap = hoop(1.14, False); L.face(cap[::-1], 'bulb', 1, 1); L.lathe([(r, 1.14), (r, 1.2), (.099, 1.225), (.08, 1.247), (.045, 1.262), (.001, 1.267)], 'black', n); L.lathe([(.15, 0), (.15, .025), (.14, .032), (r, .034)], 'black', n, tint=.7); build('Bollard', L, 0, 32)

# ================= Вечный огонь: плиты красного гранита и квадратная чаша с горелкой =================
F = Part(); F.stack([sq(3.25, -.5), sq(3.25, .1)], 'red', 1); F.cap(sq(3.25, .1), 'red', .9, 1, hole=sq(2.45, .1)); F.stack([sq(2.45, .1), sq(2.45, .24), sq(2.42, .26)], 'red', 1); F.cap(sq(2.42, .26), 'red', .8, 1, hole=sq(1.18, .3))
F.stack([sq(1.18, .3), sq(1.14, .42)], 'red', .7); F.cap(sq(1.14, .42), 'red', .6, 1, hole=sq(.9, .42)); F.stack([[*map(Vector, ((.9, -.9, .42), (.9, .9, .42), (-.9, .9, .42), (-.9, -.9, .42)))], sq(.56, .1)], 'red', .4)
F.stack([sq(.56, .1), sq(.55, .2), sq(.5, .2), sq(.48, .02)], 'black', .4); F.cap(sq(.48, .02), 'black', .3, 1, hole=sq(.02, .02))
for k in range(8): a = k * TAU / 8; F.tube([(math.cos(a) * .12, math.sin(a) * .12, .04), (math.cos(a) * .34, math.sin(a) * .34, .14)], .02, 'metal', 6)
build('Flame', F, 0, 64)

# ================= Фонарь: литая тумба с орнаментом, стальная опора, четыре рога с шарами =================
P = Part(); g = lambda a, z: octo(a, a * .42, z)
P.stack([g(.6, -.25), g(.6, .1), g(.56, .13), g(.5, .2), g(.45, .26), g(.43, .3), g(.335, 1.24), g(.36, 1.27), g(.4, 1.31), g(.4, 1.38), g(.34, 1.41)], 'cast', .5); P.cap(g(.34, 1.41), 'cast', 1, 1, hole=g(.02, 1.41))
P.lathe([(.3, 1.41), (.32, 1.47), (.29, 1.54), (.2, 1.57), (.185, 1.62), (.23, 1.75), (.215, 1.9), (.18, 1.97), (.19, 2.0), (.135, 2.03)], 'cast', 20)
for k in range(8): # листья аканта
    a = k * TAU / 8; d = Vector((math.cos(a), math.sin(a), 0)); s = Vector((-d.y, d.x, 0))
    for w0, z0, r0, w1, z1, r1 in ((.05, 1.6, .2, .085, 1.74, .25), (.085, 1.74, .25, .06, 1.87, .262), (.06, 1.87, .262, .015, 1.93, .3)): P.face([d * r0 - s * w0 + Vector((0, 0, z0)), d * r0 + s * w0 + Vector((0, 0, z0)), d * r1 + s * w1 + Vector((0, 0, z1)), d * r1 - s * w1 + Vector((0, 0, z1))], 'cast', 1, 1, True)
def flat(q, r, z0=.42, tilt=(.43 - .335) / .94): # точка на грани тумбы: q — вбок, z — высота, r — вынос
    return Vector((q[0], -(.43 - (q[1] - .3) * tilt) - r, q[1]))
for i in range(4):
    T = turn(i); C = lambda pts, rad: P.tube([T @ flat(p, .008) for p in pts], rad, 'cast', 5, True, 1.05)
    w0, w1 = .2, .155; C([(-w0, .4), (w0, .4), (w1, 1.16), (-w1, 1.16), (-w0, .4)], .013); C([(0, .56), (0, 1.1)], .012)
    for a, b in ((.44, .1), (.5, .085), (.56, .05)): C([(-b, a), (b, a)], .016)                        # ваза
    C([(-.05, .56), (-.085, .5), (-.1, .44)], .012); C([(.05, .56), (.085, .5), (.1, .44)], .012)
    for z, r in ((.68, .062), (.82, .056), (.95, .048), (1.06, .034)):                             # завитки ветвей
        for s in (-1, 1): C([(0, z - .05)] + [(s * (r + math.cos(math.pi - t) * r * (1 - t * .11)), z + math.sin(t) * r * (1 - t * .11)) for t in (0, .8, 1.6, 2.4, 3.2, 4.0, 4.8)], .011); P.lathe([(0, 0)], 'cast')
        for s in (-1, 1): v = T @ flat((s * r, z), .01); P.lathe([(.022, -.02), (.026, 0), (.014, .02), (0, .024)], 'cast', 6, v)
P.lathe([(.125, 2.0), (.125, 5.6), (.105, 5.66), (.105, 9.35)], 'pole', 16); P.lathe([(.14, 5.58), (.14, 5.7)], 'pole', 16)
P.lathe([(.105, 9.3), (.16, 9.36), (.175, 9.46), (.14, 9.52), (.13, 9.86), (.17, 9.92), (.17, 10.0), (.12, 10.04), (.1, 10.3), (.06, 10.5), (.05, 10.62), (.1, 10.7), (.085, 10.82), (.05, 10.86), (.075, 10.95), (.05, 11.04), (0, 11.1)], 'cast', 16)
G = Part()
for k in range(4):
    T = Matrix.Rotation(TAU / 8 + k * TAU / 4, 4, 'Z'); c = lambda pts, r: P.tube([T @ Vector((x, 0, z)) for x, z in pts], r, 'cast', 7)
    c([(.08, 10.02), (.16, 10.4), (.34, 10.74), (.6, 10.95), (.86, 11.0), (1.06, 10.9), (1.13, 10.72), (1.06, 10.6), (.96, 10.64)], [.05, .05, .046, .042, .038, .034, .03, .024, .014])
    c([(.2, 10.42), (.38, 10.62), (.62, 10.76), (.82, 10.74), (.92, 10.64), (.86, 10.55), (.78, 10.6)], [.03, .028, .026, .024, .022, .018, .012]); c([(.1, 10.3), (.22, 10.26), (.3, 10.36), (.24, 10.44), (.17, 10.38)], .018); c([(.86, 11.0), (1.0, 11.08), (1.05, 11.02)], [.03, .02, .008])
    c([(1.06, 10.62), (1.06, 10.44)], .02); at = T @ Vector((1.06, 0, 10.1)); R0 = .3
    P.lathe([(R0 + .025, -.03), (R0 + .03, .02), (R0, .03)], 'rim', 20, at); P.lathe([(R0 * math.cos(t * .175), .02 + R0 * .98 * math.sin(t * .175)) for t in range(8)] + [(.06, .33), (.05, .38), (0, .39)], 'dome', 20, at)
    G.lathe([(0, -.29)] + [(R0 * .97 * math.sin(t * .2618), -.29 * math.cos(t * .2618)) for t in range(1, 7)], 'bulb', 18, at)
build('Lamp', P, 0, 40, .3); build('LampBulb', G, None, 4, 1)
# Тот же фонарь для дальнего вида: без орнамента, граней вдесятеро меньше
P = Part(); G = Part(); P.stack([g(.6, -.25), g(.6, .1), g(.5, .2), g(.43, .3), g(.335, 1.24), g(.4, 1.31), g(.4, 1.38), g(.34, 1.41)], 'cast', 9); P.cap(g(.34, 1.41), 'cast', 9)
P.lathe([(.3, 1.41), (.31, 1.5), (.2, 1.57), (.27, 1.85), (.135, 2.03)], 'cast', 8); P.lathe([(.125, 2.0), (.125, 5.62), (.105, 5.66), (.105, 9.35)], 'pole', 8); P.lathe([(.105, 9.3), (.17, 9.45), (.14, 9.9), (.05, 10.62), (.09, 10.75), (0, 11.1)], 'cast', 6)
for k in range(4):
    T = Matrix.Rotation(TAU / 8 + k * TAU / 4, 4, 'Z'); P.tube([T @ Vector((x, 0, z)) for x, z in ((.08, 10.02), (.34, 10.74), (.86, 11.0), (1.12, 10.76), (1.06, 10.44))], [.05, .045, .038, .03, .02], 'cast', 4); P.tube([T @ Vector((x, 0, z)) for x, z in ((.2, 10.42), (.62, 10.76), (.9, 10.6))], .024, 'cast', 3, ends=False)
    at = T @ Vector((1.06, 0, 10.1)); P.lathe([(.325, -.03), (.33, .02), (.2, .24), (.06, .33), (0, .39)], 'dome', 10, at); G.lathe([(0, -.29), (.17, -.24), (.27, -.12), (.29, 0)], 'bulb', 10, at)
build('LampFar', P, 0, 40, .3); build('LampFarBulb', G, None, 4, 1)
# И для дали, где фонарь — несколько точек экрана: только тумба, столб, рога и плафоны
P = Part(); G = Part(); sq4 = lambda a, z: [Vector((a * x, a * y, z)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
P.stack([sq4(.5, -.25), sq4(.4, .3), sq4(.33, 1.41)], 'cast', 9); P.lathe([(.27, 1.41), (.16, 2.03)], 'cast', 4); P.lathe([(.125, 2.0), (.105, 9.4)], 'pole', 4); P.lathe([(.16, 9.4), (.13, 9.95), (0, 11.0)], 'cast', 4)
for k in range(4):
    T = Matrix.Rotation(TAU / 8 + k * TAU / 4, 4, 'Z'); P.tube([T @ Vector((x, 0, z)) for x, z in ((.1, 10.1), (.55, 10.95), (1.08, 10.6))], .05, 'cast', 3, ends=False)
    at = T @ Vector((1.06, 0, 10.1)); P.lathe([(.33, 0), (0, .39)], 'dome', 5, at); G.lathe([(0, -.29), (.29, 0)], 'bulb', 5, at)
build('LampMini', P, 0, 40, .3); build('LampMiniBulb', G, None, 4, 1)
# Праздничные украшения на опоре: каркасы «пламя со звездой» и звезда в кольце
N = Part()
for s in (-1, 1):
    c = lambda pts, r=.016: N.tube([(s * x, 0, z) for x, z in pts], r, 'cast', 5)
    for z in (6.5, 7.35, 8.7): c([(.1, z), (1.02, z)], .014)
    c([(.14, 6.5), (.14, 8.7)], .014); c([(.88, 6.5), (.88, 8.7)], .014)
    c([(.5, 6.2), (.62, 6.6), (.95, 7.1), (1.16, 7.7), (1.1, 8.3), (.96, 8.75), (.98, 9.05), (1.02, 9.2)]); c([(.3, 6.3), (.46, 6.75), (.74, 7.2), (.92, 7.7), (.86, 8.3), (.86, 8.8), (1.02, 9.2)])
    for x in (.24, .34, .44, .54, .64, .74): c([(x, 8.7), (x, 8.7 - .5 - .5 * abs(math.sin(x * 9)))], .006)
    q = star(.33, .14); c([(.52 + p.x, 8.05 + p.z) for p in q + q[:1]], .018)
build('Garland', N, None, 6, .8)
K = Part(); T = Matrix.Translation((1.32, 0, 8.0)); K.tube([T @ Vector((math.cos(t * TAU / 32) * 1.08, 0, math.sin(t * TAU / 32) * 1.08)) for t in range(33)], .035, 'rim', 6)
for s in (0, 2): gem(K, 1.0, .4, -.02, .16, 'flower', T @ turn(s), 1.3)
for z in (7.2, 8.8): K.tube([(0, 0, z), (.62 + .02, 0, z)], .03, 'pole', 6)
build('RingStar', K, None, 32, .4)
K = Part()
for i in range(4):
    T = turn(i) @ Matrix.Rotation(TAU / 8, 4, 'Z') @ Matrix.Translation((0, -.42, 6.2)) @ Matrix.Rotation(.16, 4, 'X'); K.box((-.2, -.17, -.36), (.2, .17, .36), 'rim', 9, 1, '', T); K.box((-.17, -.185, -.33), (.17, -.17, .33), 'metal', 9, 1, '+y', T)
build('Speakers', K, None, 24, .4)

# ================= Решётка моста проспекта: секция 2 м (розетка, ветви с листьями, веера) и столбик с шаром =================
I = Part(); IZ = .47
for z0, z1, t in ((.05, .1, .03), (.86, .91, .035)): I.box((0, -t, z0), (2, t, z1), 'iron', 9)
for x in (.13, 1.87): I.box((x - .012, -.012, .1), (x + .012, .012, .86), 'iron', 9)
ring = lambda r, t, n, k: I.tube([(1 + math.cos(i * TAU / n) * r, 0, IZ + math.sin(i * TAU / n) * r) for i in range(n + 1)], t, 'iron', k, ends=False)
ring(.36, .03, 26, 6); ring(.31, .012, 22, 4)
for i in range(16): # лепестки розетки — вытянутые петли
    a = i * TAU / 16; I.tube([(1 + math.cos(a + u) * r, 0, IZ + math.sin(a + u) * r) for r, u in ((.1, 0), (.2, -.15), (.27, -.12), (.305, 0), (.27, .12), (.2, .15), (.1, 0))], .009, 'iron', 3, ends=False)
M = Matrix.Translation((1, 0, IZ)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
for i in range(8): a = i * TAU / 8; c, q = math.cos(a), math.sin(a); I.tube([(1 + c * .03, 0, IZ + q * .03), (1 + c * .08, 0, IZ + q * .08), (1 + c * .13, 0, IZ + q * .13)], [.03, .034, .008], 'iron', 5)
for sx in (-1, 1):
    X = lambda x, z, y=0: (1 + sx * x, y, IZ + z)
    for k in range(7): # веер у розетки
        a = (k - 3) * .3; I.tube([X(.37, 0), X(.37 + math.cos(a) * .16, math.sin(a) * .13), X(.37 + math.cos(a) * .3, math.sin(a) * .2)], [.02, .026, .006], 'iron', 4)
    for sz in (-1, 1): # ветвь из угла к розетке, листья парами
        B = [X(.85, sz * .37), X(.7, sz * .27), X(.56, sz * .27), X(.42, sz * .33)]; I.tube(B, .012, 'iron', 4)
        for (x, z), d in (((.79, .33), 1), ((.7, .27), -1), ((.63, .265), 1), ((.56, .27), -1), ((.49, .3), 1)):
            for e in (-1, 1): I.tube([X(x, sz * z), X(x - .05, sz * (z + e * .05)), X(x - .11, sz * (z + e * .075))], [.008, .02, .004], 'iron', 4)
        I.tube([X(.85, sz * .37), X(.8, sz * .2), X(.72, sz * .1)], [.012, .012, .02], 'iron', 4)
build('Rail', I, 0, 24, .45)
# Та же секция для дали: плоские полоски вместо прутьев (материал двусторонний)
I = Part(); IZ = .47
def bar(x0, z0, x1, z1, w): n = Vector((z0 - z1, 0, x1 - x0)).normalized() * w; a, b = Vector((x0, 0, z0)), Vector((x1, 0, z1)); I.face([a - n, b - n, b + n, a + n], 'iron')
for z0, z1, t in ((.05, .1, .03), (.86, .91, .035)): I.box((0, -t, z0), (2, t, z1), 'iron', 9, 1, '-x +x')
for x in (.13, 1.87): bar(x, .1, x, .86, .014)
for i in range(12): a, b = i * TAU / 12, (i + 1) * TAU / 12; bar(1 + math.cos(a) * .35, IZ + math.sin(a) * .35, 1 + math.cos(b) * .35, IZ + math.sin(b) * .35, .038)
for i in range(4): a = i * TAU / 8 + .2; bar(1 - math.cos(a) * .3, IZ - math.sin(a) * .3, 1 + math.cos(a) * .3, IZ + math.sin(a) * .3, .03)
for sx in (-1, 1):
    for a in (-.75, 0, .75): bar(1 + sx * .37, IZ, 1 + sx * (.37 + math.cos(a) * .3), IZ + math.sin(a) * .22, .02)
    for sz in (-1, 1): bar(1 + sx * .85, IZ + sz * .37, 1 + sx * .42, IZ + sz * .3, .035)
build('RailFar', I, 0, 24, .45)
I = Part(); I.box((-.075, -.075, -.05), (.075, .075, .97), 'iron', 9)
for z in (.3, .62, .9): I.box((-.09, -.09, z), (.09, .09, z + .03), 'iron', 9)
I.lathe([(.06, .97), (.035, .99), (.035, 1.0), (.055, 1.02), (.068, 1.06), (.055, 1.1), (.03, 1.12), (0, 1.13)], 'iron', 10); build('RailPost', I, 0, 24, .45)

# ================= Выход метро на островке =================
# Ноль — середина, −Y — к дороге, +Y — к площади. Со стороны площади две низкие ступени, за ними по краям два марша вниз, к площадке у дороги;
# посередине лестница уходит под чёрную плиту, на которой лежит склонённое бронзовое знамя.
# Форма плиты и знамени — фото с Викисклада «Minsk VictoryMonument 001 5828» (вид сбоку, 414 точек на метр по боку плиты).
# Мерки: панорамы x+0366_z-0287 h137_plus2 (камера восстановлена по углам парапета), x+0369_z-0224 h039_plus2 (вид сбоку), x+0411_z-0234 h320_plus2; длина и место перил — по блеску на снимке Esri, выпуск 34007.
X = Part(); XO, YO, CH, HP, YP, WS, WF = 5.9, 3.7, 1.5, .5, 1.75, .6, .5                  # парапет: полуширина, полуглубина, срез угла, высота, где кончается, толщина сбоку и спереди
FA, FB, PZ, YT, N1, RI, RN = 3.65, XO - WS, .24, .9, 9, .14, .32; DL = PZ - N1 * RI; YB = YT - (N1 - 1) * RN   # боковой марш
W0, YK, WX, WB, YC, YM, YE, YR, TH, ZH = 2.1, -1.75, 3.1, 3.25, .45, 1.72, 3.95, .08, .24, -.05   # проём средней лестницы, край тумбы; плита: полуширина, полуширина основания, край у дороги, перелом, край у площади; стенка основания, толщина плиты, верх проёма
Z = lambda p, z: (p[0], p[1], z)
def quad(pts, mat, flip=False, step=.7, k=1.0, tint=1.0): X.patch(*(pts[::-1] if flip else pts), 'stone' if mat == 'step' else mat, step, k, tint * (1.15 if mat == 'step' else 1))   # 'step' ночью не принимает свет фонарей
c0 = XO + YO - CH - WF * math.sqrt(2); out = [(-XO, YP), (-XO, -YO + CH), (-XO + CH, -YO), (XO - CH, -YO), (XO, -YO + CH), (XO, YP)]
inn = [(-FB, YP), (-FB, FB - c0), (-(c0 - YO + WF), -YO + WF), (c0 - YO + WF, -YO + WF), (FB, FB - c0), (FB, YP)]
for i in range(5):
    a, b, c, d = out[i], out[i + 1], inn[i], inn[i + 1]; quad((Z(a, -.6), Z(b, -.6), Z(b, HP - .09), Z(a, HP - .09)), 'black'); quad((Z(d, DL), Z(c, DL), Z(c, HP - .09), Z(d, HP - .09)), 'black')
    e = lambda p, q, k: (p[0] + (p[0] - q[0]) * k, p[1] + (p[1] - q[1]) * k); A, B2, C2, D2 = e(a, c, .07), e(b, d, .07), e(c, a, .07), e(d, b, .07)
    quad((Z(A, HP - .09), Z(B2, HP - .09), Z(B2, HP), Z(A, HP)), 'stone', step=2); quad((Z(D2, HP - .09), Z(C2, HP - .09), Z(C2, HP), Z(D2, HP)), 'stone', step=2); quad((Z(A, HP), Z(B2, HP), Z(D2, HP), Z(C2, HP)), 'stone', step=2, tint=.85)
for s in (-1, 1):
    span = lambda u, v: tuple(sorted((s * u, s * v))); x0, x1 = span(FB, XO); quad((Z((x1, YP), -.6), Z((x0, YP), -.6), Z((x0, YP), HP - .09), Z((x1, YP), HP - .09)), 'black'); quad((Z((x1 + .042, YP), HP - .09), Z((x0 - .042, YP), HP - .09), Z((x0 - .042, YP), HP), Z((x1 + .042, YP), HP)), 'stone')
    # Две ступени со стороны площади и верхняя площадка
    x0, x1 = span(WX, 6.15); X.box((x0, 3.35, -.4), (x1, 3.75, PZ / 2), 'stone', .6, 1, '-z -y'); x0, x1 = span(XO, 6.15); X.box((x0, YP, -.4), (x1, 3.35, PZ / 2), 'stone', .6, 1, '-z')
    x0, x1 = span(WX, XO); X.box((x0, YT, -.4), (x1, 3.35, PZ), 'stone', .6, 1, '-z -y'); x0, x1 = span(FB, XO); X.box((x0, YP, -.4), (x1, YT, PZ), 'stone', .6, 1, '-z -y +y')
    # Марш
    x0, x1 = span(FA, FB)
    for i in range(N1):
        y, z = YT - i * RN, PZ - i * RI; quad(((x0, y, z - RI), (x1, y, z - RI), (x1, y, z), (x0, y, z)), 'step', step=.6, tint=.6)
        if i < N1 - 1: quad(((x0, y - RN, z - RI), (x1, y - RN, z - RI), (x1, y, z - RI), (x0, y, z - RI)), 'step', step=.6)
    # Щека между маршем и средней лестницей: верх идёт наклонно, как марш
    x0, x1 = span(W0, FA); ck = lambda y: .3 + (y - YR) * RI / RN; quad(((x0, YK, ck(YK)), (x1, YK, ck(YK)), (x1, YR, ck(YR)), (x0, YR, ck(YR))), 'stone', step=.6); quad(((x0, YK, DL), (x1, YK, DL), (x1, YK, ck(YK)), (x0, YK, ck(YK))), 'black')
    for v, q in ((W0, s > 0), (FA, s < 0)): quad(((s * v, YK, DL - 2 * (v == W0)), (s * v, YR, DL - 2 * (v == W0)), (s * v, YR, ck(YR)), (s * v, YK, ck(YK))), 'black', q)
    x0, x1 = span(WB, FA); X.box((x0, YR, DL), (x1, YT, .3), 'stone', .6, 1, '-z -y')
    # Перила: две трубы вдоль спуска на кронштейнах, стойки — снаружи марша
    RT, RB = 2.15, -1.7; nose = lambda y: .58 - (RT - y) * .4                    # прямая линия, как на снимке сбоку
    for xr, xp, ys, foot in ((FA + .2, FA - .1, (1.95, 1.05, .15, -.65, -1.4), lambda y: PZ if y > YT else .3 if y > YR else ck(y)), (FB - .16, FB + .16, (1.95, 1.2, .3), lambda y: PZ if y > YP else HP)):
        for h in (.7, .92): X.tube([(s * xr, RT, nose(RT) + h), (s * xr, RB, nose(RB) + h)], .03, 'silver', 8)
        for y in (RT, RB): X.tube([(s * xr, y, nose(y) + .7), (s * xr, y, nose(y) + .92)], .022, 'silver', 6)
        for y in ys:
            X.tube([(s * xp, y, foot(y)), (s * xp, y, nose(y) + 1.02)], .022, 'silver', 7); X.lathe([(.05, 0), (.05, .012), (.024, .016)], 'silver', 8, (s * xp, y, foot(y)))
            for h in (.7, .92): X.tube([(s * xp, y, nose(y) + h), (s * xr, y, nose(y) + h)], .009, 'silver', 5)
        for y in ((-.5, -1.4) if xp > xr else ()): X.tube([(s * FB, y, nose(y) + .7), (s * xr, y, nose(y) + .7)], .012, 'silver', 5)
# Нижняя площадка
yf = -YO + WF; quad(((-FB, YB, DL), (-FB, FB - c0, DL), (FB, FB - c0, DL), (FB, YB, DL)), 'step'); quad((Z(inn[1], DL), Z(inn[2], DL), Z(inn[3], DL), Z(inn[4], DL)), 'step'); quad(((-W0, YB, DL), (W0, YB, DL), (W0, -.7, DL), (-W0, -.7, DL)), 'step') if YB < -.7 else None
# Средняя лестница под плиту: вся внутри проёма в земле, наружу из-под плиты ничего не выходит
y, z = YB, DL
while y < 3.2: quad(((W0, y, z - .16), (-W0, y, z - .16), (-W0, y, z), (W0, y, z)), 'step', step=.8, tint=.6); quad(((-W0, y, z - .16), (W0, y, z - .16), (W0, y + .32, z - .16), (-W0, y + .32, z - .16)), 'step', step=.8); y += .32; z -= .16
for s in (-1, 1): quad([(s * W0, u, v) for u, v in ((YR, z), (y, z), (y, ZH), (YR, ZH))], 'stone', s > 0)
quad(((-W0, y, z), (W0, y, z), (W0, y, ZH), (-W0, y, ZH)), 'black', True); quad(((-W0, y, ZH), (W0, y, ZH), (W0, YR, ZH), (-W0, YR, ZH)), 'black')
for q in (.8, 1.9): X.box((-1.4, YR + q, ZH - .05), (1.4, YR + q + .12, ZH - .01), 'bulb', 9, 1, '+z')
# Плита: у дороги ровная, дальше спускается к площади; под ней основание той же формы, шире на ладонь. По обоим краям светлая кромка.
zt = lambda y: .97 if y < YM else .97 + (y - YM) / (YE - YM) * (.38 - .97); f = lambda x, y: (x, y, zt(y)); g0 = lambda x, y, z: (x, y, z)
def deck(w, ya, ye, top, low, mat):
    """Плита с кромкой: top — высота верха по пути, low — до какой высоты идут бока."""
    e = .025; cut = (ya, YM, ye)
    for a, c in zip(cut, cut[1:]):
        quad(((-w - e, a - (e if a == ya else 0), top(a)), (w + e, a - (e if a == ya else 0), top(a)), (w + e, c + (e if c == ye else 0), top(c)), (-w - e, c + (e if c == ye else 0), top(c))), mat, step=.6)
        for s in (-1, 1):
            quad(((s * w, a, low(a)), (s * w, c, low(c)), (s * w, c, top(c) - .04), (s * w, a, top(a) - .04)), 'black', s < 0); quad(((s * (w + e), a - (e if a == ya else 0), top(a) - .04), (s * (w + e), c + (e if c == ye else 0), top(c) - .04), (s * (w + e), c + (e if c == ye else 0), top(c)), (s * (w + e), a - (e if a == ya else 0), top(a))), 'stone', s < 0, tint=.8)
    for v, q in ((ya, False), (ye, True)):
        k = -e if v == ya else e; quad(((-w, v, low(v)), (w, v, low(v)), (w, v, top(v) - .04), (-w, v, top(v) - .04)), 'black', q); quad(((-w - e, v + k, top(v) - .04), (w + e, v + k, top(v) - .04), (w + e, v + k, top(v)), (-w - e, v + k, top(v))), 'stone', q, tint=.8)
deck(WX, YC, YE, zt, lambda y: zt(y) - TH, 'black'); zb = lambda y: zt(max(y, YC)) - TH
deck(WB, YR, YE - .22, zb, lambda y: ZH if y == YR else -.4, 'black')
for s in (-1, 1): x0, x1 = span(W0, WB); quad(((x0, YR, -.6), (x1, YR, -.6), (x1, YR, ZH), (x0, YR, ZH)), 'black')
quad(((-WX, YE, -.4), (WX, YE, -.4), (WX, YE, zt(YE) - TH), (-WX, YE, zt(YE) - TH)), 'black', True)
for s in (-1, 1): quad(((s * WX, YE - .3, -.4), (s * WX, YE, -.4), (s * WX, YE, zt(YE) - TH), (s * WX, YE - .3, zt(YE - .3) - TH)), 'black', s < 0)
build('Exit', X, None, 48, .12, 6)
# Знамя: полотнище раскинуто поперёк плиты складками-дугами, у бокового края собрано жгутами вокруг древка, с другой стороны свисает шнур с кистями
def banner(name, m):
    X = Part(); R = random.Random(12); P = lambda x, y, h=0: (m * x, y, zt(y) + h)
    def sheet(nu, nv, at):
        G = [[Vector(at(-1 + 2 * i / nu, j / nv)) for i in range(nu + 1)] for j in range(nv + 1)]
        for j in range(nv):
            for i in range(nu): q = [G[j][i], G[j][i + 1], G[j + 1][i + 1], G[j + 1][i]]; X.face(q if m > 0 else q[::-1], 'patina', 1, 1.1, True)
    def cloth(u, t):
        sag = max(0, 1 - abs(u) ** 3.2); x = .14 + 1.88 * u; y = YC + .02 + .3 * (1 - sag) + 3.15 * t * sag + .04 * math.sin(u * 5 + t * 9); w = 6.2 * t ** .85 + .22 * math.sin(u * 2.4) + .15 * u
        crest = (.5 - .5 * math.cos(w * TAU)) * (.7 + .4 * math.sin(w * 1.9 + 1)) + .12 * math.sin(w * 9 + u * 3); edge = min(1, (1 - t) * 14) * min(1, (1 - abs(u)) * 12); return P(x, y, max(.006, (.03 + (.05 + .07 * sag) * crest) * (.15 + .85 * edge)))
    sheet(36, 84, cloth)
    def roll(u, t):                                              # собранная часть: складки вдоль древка, валик выше у дороги
        y = YC + .5 + 2.45 * t; wide = .5 - .14 * t + .05 * math.sin(t * 7); x = -1.93 - .1 * t + wide * u * (.8 + .2 * math.sin(t * 5 + 1)) + .03 * math.sin(t * 11); arch = max(0, 1 - u * u) ** .6 * min(1, t * 9 + .25) * min(1, (1 - t) * 6 + .1)
        return P(x, y, max(.006, arch * (.2 - .07 * t) * (1 + .3 * math.sin(u * 8 + t * 3.1) + .1 * math.sin(u * 17 - t * 6))))
    sheet(40, 30, roll)
    X.tube([P(-2.08, 1.35, .1), P(-2.1, YM + .05, .09), P(-2.17, 3.55, .06)], .055, 'patina', 10); a, c = P(-2.17, 1.18, 0), P(-1.95, 1.42, .2); X.box((min(a[0], c[0]), a[1], a[2]), (max(a[0], c[0]), c[1], c[2]), 'patina', 9, 1, '-z')
    for d in (0, .1):                                            # шнур с кистями
        pts = [P(2.0 + d + .25 * t + .05 * math.sin(t * 6 + d * 20), YC + .3 + t * (1.9 + d * 3), .035) for t in (k / 10 for k in range(11))]; X.tube(pts, .022, 'patina', 6); e = Vector(pts[-1]); g = Vector(pts[-1]) - Vector(pts[-2]); g.normalize(); X.tube([e, e + g * .05, e + g * .26], [.05, .045, .075], 'patina', 8)
    build(name, X, None, 32, .2, 4)
banner('Banner', 1); banner('BannerM', -1)
# Две светлые дорожки для колясок лежат только на юго-западном марше выхода у Захарова
X = Part(); nose = lambda y: PZ - (YT - y) / RN * RI
for x in (-FB + .2, -FB + .85):
    for (ya, za), (yb, zb) in (((3.35, PZ + .015), (YT, PZ + .015)), ((YT, PZ + .015), (YB - RN, DL + .015)), ((4.15, .01), (3.35, PZ + .015))): X.patch((x, yb, zb), (x + .4, yb, zb), (x + .4, ya, za), (x, ya, za), 'stone', .7, 1, 1.2); [X.patch(*[(v, ya, za - .3), (v, yb, zb - .3), (v, yb, zb), (v, ya, za)][::q], 'stone', 9) for v, q in ((x, 1), (x + .4, -1))]
build('ExitRamp', X, None, 24, .3, 4)

# ================= Вазон на кованой подставке, гряда цветов, стланик в ящике =================
def tuft(s, n, c, r, h, mat, L, W, tone, R, up=.5):
    """Куст: листья на поверхности приплюснутого купола."""
    for k in range(n):
        a, t = R.random() * TAU, math.acos(1 - R.random() * .95); d = Vector((math.cos(a) * math.sin(t), math.sin(a) * math.sin(t), math.cos(t))); o = Vector(c) + Vector((d.x * r, d.y * r, d.z * h)) * R.uniform(.72, 1); s.leaf(o, d * .6 + Vector((R.uniform(-.7, .7), R.uniform(-.7, .7), up * R.random())), d, L * R.uniform(.7, 1.3), W * R.uniform(.7, 1.3), mat, tone(R), .5)
def bloom(s, n, R):
    """Соцветия бегонии: мелкие, только сверху куста, по три лепестка пучком; бока остаются зелёными."""
    for k in range(n // 5):
        a, q = R.random() * TAU, math.sqrt(R.random()) * .3; o = Vector((math.cos(a) * q, math.sin(a) * q, .245 - q * q * 1.1 + R.uniform(-.03, .03))); t = redc(R)
        for j in range(5): b = j * TAU / 5 + a; s.leaf(o, (math.cos(b), math.sin(b), R.uniform(-.5, 1.3)), (R.uniform(-1, 1), R.uniform(-1, 1), .6), R.uniform(.055, .085), .034, 'flower', t, .3)
green = lambda R: (R.uniform(.55, 1.2), R.uniform(.7, 1.25), R.uniform(.5, .9)); redc = lambda R: (R.uniform(.7, 1.35), R.uniform(.6, 1.6), R.uniform(.6, 1.3))
Q = Part(); R = random.Random(3)
for k in range(5):
    T = Matrix.Rotation(k * TAU / 5, 4, 'Z'); Q.tube([T @ Vector((x, 0, z)) for x, z in ((.44, .02), (.36, .06), (.24, .25), (.19, .45), (.24, .62), (.36, .76), (.42, .86))], .012, 'iron', 5)
for r, z in ((.2, .42), (.255, .24), (.4, .84)): Q.tube([(math.cos(t * TAU / 20) * r, math.sin(t * TAU / 20) * r, z) for t in range(21)], .01, 'iron', 4)
Q.lathe([(0, .6), (.2, .62), (.34, .76), (.42, .92), (.38, .92)], 'iron', 16); tuft(Q, 330, (0, 0, .92), .58, .36, 'leaf', .17, .06, green, R, .2); tuft(Q, 170, (0, 0, 1.0), .5, .36, 'flower', .1, .055, redc, R, .8); build('Vase', Q, 0, 24, .4)
Q = Part(); R = random.Random(8); tuft(Q, 42, (0, 0, .0), .3, .19, 'leaf', .095, .045, green, R); bloom(Q, 65, R); build('Clump', Q, None, 8, .6)
# Можжевельник растёт прямо в газоне: от корня веером расходятся ветви, хвоя пучками вдоль них, концы поникают
for name, seed, arms in (('Juniper', 9, 13), ('Juniper2', 21, 10)):
    Q = Part(); R = random.Random(seed)
    def twig(o, d, L, r, n, own):
        pts = [o]
        for t in range(4): d = (d + Vector((R.uniform(-.22, .22), R.uniform(-.22, .22), R.uniform(-.16, .12)))).normalized(); pts.append(pts[-1] + d * L / 4)
        Q.tube(pts, [r, r * .8, r * .55, r * .3, r * .15], 'iron', 3, True, 1.6, False)
        for j in range(n):
            t = R.uniform(.7 if r > .012 else .1, 3.99); i = int(t); p = pts[i].lerp(pts[i + 1], t - i); e = (pts[i + 1] - pts[i]).normalized(); u = Vector((R.gauss(0, 1), R.gauss(0, 1), R.gauss(0, 1) + .3)).normalized()
            h = own * R.uniform(.6, 1.15); Q.leaf(p + u * .015, e * .55 + u, u, R.uniform(.07, .14), R.uniform(.012, .02), 'leaf', (h * 1.05, h * .72, h * .55) if R.random() < .07 else (h * .62, h * .78, h * .72), .6)
        return pts
    for k in range(arms):
        a = k * 2.39996 + R.uniform(-.4, .4); lift = R.uniform(.3, 1.4); own = R.uniform(.7, 1.1); d = Vector((math.cos(a) * math.cos(lift), math.sin(a) * math.cos(lift), math.sin(lift)))
        pts = twig(Vector((0, 0, -.05)), d, R.uniform(.4, .8), .02, 34, own)
        for j in range(6): i = 1 + j % 3; twig(pts[i].lerp(pts[i + 1], R.random()), (d * .6 + Vector((R.gauss(0, .6), R.gauss(0, .6), R.gauss(.2, .45)))).normalized(), R.uniform(.2, .38), .009, 21, own * R.uniform(.85, 1.15))
    build(name, Q, 0, 24, .4)

# ================= Балюстрада проспекта у парка: секция, тумба, высокая ваза и чаша =================
# Мерки — по панорамам h049, h246 и фото с Викисклада: между тумбами 12,9 м, три секции по десять балясин, перила на высоте 1,1 м.
# Секция: X вдоль от 0 до BAY, −Y — к проспекту. Дальняя — та же с гранёными балясинами.
BAY = 3.95
def lathe2(s, prof, mat, n, at, flute=0, deep=0, zone=(0, 0)):
    """Точёное тело; flute — число ложков на участке высоты zone."""
    o = Vector(at); w = lambda z: max(0, min(1, (z - zone[0]) / .06, (zone[1] - z) / .06)) if flute else 0
    R = [[o + Vector((math.cos(TAU * i / n) * r * (1 - deep * w(z) * (.5 - .5 * math.cos(TAU * i / n * flute))), math.sin(TAU * i / n) * r * (1 - deep * w(z) * (.5 - .5 * math.cos(TAU * i / n * flute))), z)) for i in range(n)] for r, z in prof]
    for q, k in zip(R, R[1:]):
        for i in range(n): j = (i + 1) % n; s.face([q[i], q[j], k[j], k[i]], mat, 1, 1, True)
def mould(s, x0, x1, prof, mat, step):
    """Тяга вдоль X: профиль (отступ от оси, высота) снизу вверх, симметричный."""
    for (a, z0), (b, z1) in zip(prof, prof[1:]):
        s.patch((x0, -a, z0), (x1, -a, z0), (x1, -b, z1), (x0, -b, z1), mat, step); s.patch((x1, a, z0), (x0, a, z0), (x0, b, z1), (x1, b, z1), mat, step)
BELLY = [(.052, .245), (.082, .25), (.082, .285), (.05, .3), (.055, .36), (.082, .46), (.075, .51), (.046, .54), (.064, .56), (.046, .58), (.068, .63), (.084, .69), (.066, .77), (.045, .83), (.05, .845), (.08, .85), (.08, .88)]
for name, n, prof in (('Bay', 8, BELLY), ('BayFar', 5, [BELLY[i] for i in (1, 3, 5, 7, 11, 13, 16)])):
    Q = Part(); st = .33 if name == 'Bay' else 1.4
    mould(Q, 0, BAY, [(.24, -.3), (.24, .12), (.2, .16), (.2, .25)], 'cast', st); Q.patch((0, -.2, .25), (BAY, -.2, .25), (BAY, .2, .25), (0, .2, .25), 'cast', st)
    mould(Q, 0, BAY, [(.14, .88), (.17, .93), (.17, 1.0), (.215, 1.03), (.215, 1.09), (.17, 1.115)], 'cast', st); Q.patch((0, -.17, 1.115), (BAY, -.17, 1.115), (BAY, .17, 1.115), (0, .17, 1.115), 'cast', st); Q.patch((0, .14, .88), (BAY, .14, .88), (BAY, -.14, .88), (0, -.14, .88), 'cast', st)
    for a, b in ((0, .2), (BAY - .2, BAY)): Q.box((a, -.14, .25), (b, .14, .88), 'cast', 9, 1, '-z +z')
    for i in range(10): lathe2(Q, [(r * 1.25, z) for r, z in prof], 'cast', n, (.2 + (BAY - .4) * (i + .5) / 10, 0, 0))
    build(name, Q, 0, 40 if name == 'Bay' else 24, .3)
Q = Part(); T = [sq(.62, -.4), sq(.62, .12), sq(.6, .2), sq(.53, .3), sq(.5, .34), sq(.5, 1.36), sq(.54, 1.4), sq(.54, 1.46), sq(.61, 1.55), sq(.61, 1.62), sq(.55, 1.66)]; Q.stack(T, 'cast', .5); Q.cap(T[-1], 'cast', .5); build('Pier', Q, 0, 48, .35)
foot = [(.27, .1), (.27, .15), (.2, .2), (.13, .27), (.13, .3)]
Q = Part(); Q.box((-.3, -.3, 0), (.3, .3, .1), 'cast', 9, 1, '-z'); lathe2(Q, foot + [(.17, .34), (.27, .44), (.36, .58), (.42, .74), (.43, .82), (.44, .83), (.44, .88), (.42, .89), (.41, .98), (.35, 1.07), (.32, 1.13), (.33, 1.22), (.39, 1.32), (.47, 1.39), (.5, 1.42), (.5, 1.47), (.47, 1.48), (.4, 1.4), (.3, 1.25), (.05, 1.2)], 'cast', 60, (0, 0, 0), 20, .1, (.36, .82)); build('Urn', Q, 0, 40, .35)
Q = Part(); Q.box((-.3, -.3, 0), (.3, .3, .1), 'cast', 9, 1, '-z'); lathe2(Q, foot + [(.2, .34), (.34, .43), (.46, .56), (.53, .72), (.55, .76), (.55, .82), (.56, .83), (.58, .92), (.64, .96), (.65, 1.0), (.62, 1.02), (.55, .96), (.4, .85), (.05, .8)], 'cast', 60, (0, 0, 0), 20, .09, (.36, .74)); build('Bowl', Q, 0, 40, .35)

bpy.ops.export_scene.gltf(filepath=args[0], export_format='GLB', export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_animations=False)
if len(args) > 2:
    sc = bpy.context.scene
    for k, x, b in mats.values(): k.node_tree.links.new(x.outputs[2], b.inputs['Base Color'])
    at = {'Wreath': (10.5, -10.6, 0), 'City': (22, -20, -1), 'Bollard': (23.6, -20, -1), 'Flame': (-6, -23.4, -1), 'Lamp': (30, -10, -1), 'LampBulb': (30, -10, -1), 'LampFar': (34, -10, -1), 'Rail': (36, -10, -1), 'RailPost': (36, -10, -1), 'LampFarBulb': (34, -10, -1), 'Garland': (30, -10, -1), 'RingStar': (30, -10, -1), 'Vase': (26, -20, -1), 'Clump': (28, -20, -1), 'Juniper': (30, -20, -1), 'Juniper2': (31.8, -20, -1)}
    at.update(Exit=(22, -34, -1), Speakers=(30, -10, -1), Name4=(22, -20, -1), Bollard=(22, -19.3, -1), Bay=(45, -20, -1), Pier=(44.4, -20, -1), Urn=(44.4, -20, .66), Bowl=(49.6, -20, -1))
    for n, p in at.items():
        if n in bpy.data.objects: bpy.data.objects[n].location = p
    if want('Wreath'): bpy.data.objects['Wreath'].rotation_euler = (0, 0, TAU / 8)
    for x, y in () if not want('Wreath') else ((-10.5, -10.6), (10.5, 10.6), (-10.5, 10.6)): o = bpy.data.objects['Wreath'].copy(); o.location = (x, y, 0); sc.collection.objects.link(o)
    if want('Monument'): bpy.ops.mesh.primitive_plane_add(size=300, location=(0, 0, -1))
    else:
        for q in ((-100, -30.3, 100, 100), (-100, -100, 100, -37.7), (-100, -37.7, 16.1, -30.3), (27.9, -37.7, 100, -30.3)): bpy.ops.mesh.primitive_plane_add(size=1, location=((q[0] + q[2]) / 2, (q[1] + q[3]) / 2, -1)); bpy.context.object.scale = (q[2] - q[0], q[3] - q[1], 1)
    w = sc.world = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.6, .75, 1, 1)
    l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'SUN')); l.data.energy = 3.5; l.rotation_euler = (.8, .35, .3); sc.collection.objects.link(l)
    c = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(c); sc.camera = c; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 12; sc.cycles.use_denoising = False; sc.render.resolution_x, sc.render.resolution_y = 900, 640
    shots = (('m1', (30, -46, 1.4), (0, 0, 7), 30), ('m2', (4, -22, 3), (0, 0, 7.5), 34), ('m3', (6, -60, 30), (0, 0, 33), 90)) if want('Monument') else (('m4', (22.5, -21.6, .75), (22, -19.8, -.35), 40), ('m5', (46, -25, .8), (46.9, -20, .3), 32), ('m6', (35, -20, 6), (30, -10, 8), 40), ('m7', (25, -47, 2.2), (22, -34, -1), 30), ('m8', (17, -23, 4), (22, -34, -1), 30), ('m9', (-9, -32, 2), (-6, -23.4, -1), 35))
    for n, p, t, f in shots:
        c.location = p; c.rotation_euler = (Vector(t) - Vector(p)).to_track_quat('-Z', 'Y').to_euler(); c.data.lens = f; sc.render.filepath = f'{args[2]}/{n}.png'; bpy.ops.render.render(write_still=True)
