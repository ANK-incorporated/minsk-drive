# Готовит модель BMW X1 2013 (Merc_TV, Sketchfab, CC BY 4.0) для игры:
#   blender -b --python tools/blender/prepare-x1.py -- <исходный.glb> public/models/bmw-x1/x1.glb
# Исходник слит по материалам, колёса не отделены. Скрипт вырезает четыре колеса по их месту,
# и руль, ставит начало координат между осями на уровне дороги и сохраняет части с именами Body, WheelFL/FR/RL/RR, Steering.
# Местная ось y руля направлена вдоль рулевой колонки к водителю: вокруг неё игра его вращает.
import bpy, bmesh, sys, math, mathutils

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
# Убираем иерархию Sketchfab, сохраняя положение в мире
for o in meshes:
    m = o.matrix_world.copy(); o.parent = None; o.matrix_world = m
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in list(bpy.context.scene.objects):
    if o.type != 'MESH': bpy.data.objects.remove(o)

# Колёса в координатах исходника (Blender: нос в −Y, левый борт +X, верх +Z)
R, Z, FRONT, REAR = 0.35, -0.465, -1.435, 1.355
WHEELS = {'WheelFL': (1, FRONT), 'WheelFR': (-1, FRONT), 'WheelRL': (1, REAR), 'WheelRR': (-1, REAR)}
GROUND, MID = Z - 0.335, (FRONT + REAR) / 2

def in_wheel(face, side, y0):
    return all(0.6 < v.co.x * side < 0.905 and math.hypot(v.co.y - y0, v.co.z - Z) < R for v in face.verts)

# Руль: обод, спицы и ступица лежат в тонком наклонённом диске перед водителем (руль слева)
SW_C, SW_N, SW_R = mathutils.Vector((0.36, -0.335, 0.25)), mathutils.Vector((0, 0.906, 0.423)), 0.2
def in_steering(face, side, y0):
    if face.material_index >= 0 and mat_name[0] not in ('Material_3', 'Material_1'): return False
    for v in face.verts:
        d = v.co - SW_C; ax = d.dot(SW_N)
        if not (-0.05 < ax < 0.075) or (d - SW_N * ax).length > SW_R: return False
    return True
mat_name = ['']
TESTS = dict({k: (in_wheel, v) for k, v in WHEELS.items()}, Steering=(in_steering, (0, 0)))

parts = {k: [] for k in TESTS}
for o in meshes:
    mat_name[0] = o.material_slots[0].material.name
    for name, (in_wheel, (side, y0)) in TESTS.items():
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.mode_set(mode='EDIT'); bm = bmesh.from_edit_mesh(o.data); n = 0
        for f in bm.faces:
            f.select = in_wheel(f, side, y0); n += f.select
        bmesh.update_edit_mesh(o.data)
        if n and n < len(bm.faces):
            before = set(bpy.context.scene.objects); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT')
            parts[name] += list(set(bpy.context.scene.objects) - before)
        else:
            bpy.ops.object.mode_set(mode='OBJECT')
            if n: parts[name].append(o)

def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    objs[0].name = name; objs[0].data.name = name; return objs[0]

wheel_objs = set(o for l in parts.values() for o in l)
assert parts['Steering'], 'руль не найден'
body = join([o for o in bpy.context.scene.objects if o.type == 'MESH' and o not in wheel_objs], 'Body')
shift = mathutils.Vector((0, -MID, -GROUND))
body.data.transform(mathutils.Matrix.Translation(shift))
# В исходнике сиденья, двери, низ панели и потолок — один материал. Всё ниже линии окон выделяем отдельно:
# по фотографиям салон X1 тёмный, а потолок и стойки светлые
low = bpy.data.materials['Material_2'].copy(); low.name = 'Material_2_low'; body.data.materials.append(low)
slot = {s.material.name: i for i, s in enumerate(body.material_slots)}
for p in body.data.polygons:
    c = p.center  # тёмное: всё ниже линии окон, а также сиденья и консоль внутри салона (спинки выше этой линии)
    if p.material_index == slot['Material_2'] and (c.z < 1.13 or (abs(c.x) < 0.68 and c.z < 1.4 and -0.32 < c.y < 1.6)): p.material_index = slot['Material_2_low']
# Стёкла зеркал выделяем в отдельные части: игра выводит на них вид назад. Развёртка: u — слева направо
# для смотрящего на зеркало водителя (в сторону −X), v — снизу вверх.
def mirror(name, test):
    bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); bpy.context.view_layer.objects.active = body
    names = [s.material.name for s in body.material_slots]
    bpy.ops.object.mode_set(mode='EDIT'); bm = bmesh.from_edit_mesh(body.data); n = 0
    for f in bm.faces:
        f.select = f.normal.y > 0.6 and test(names[f.material_index], f.calc_center_median()); n += f.select
    bmesh.update_edit_mesh(body.data); assert n, 'стекло не найдено: ' + name
    before = set(bpy.context.scene.objects); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT')
    o = (set(bpy.context.scene.objects) - before).pop(); o.name = name; o.data.name = name
    xs = [v.co.x for v in o.data.vertices]; zs = [v.co.z for v in o.data.vertices]
    uv = o.data.uv_layers.active or o.data.uv_layers.new()
    for l in o.data.loops:
        c = o.data.vertices[l.vertex_index].co; uv.data[l.index].uv = ((max(xs) - c.x) / (max(xs) - min(xs)), (c.z - min(zs)) / (max(zs) - min(zs)))
    print('MIRROR', name, 'faces', n, 'size', round(max(xs) - min(xs), 3), round(max(zs) - min(zs), 3)); return o
glass = [mirror('MirrorIn', lambda m, c: m == 'Material_1' and abs(c.x) < 0.2 and c.z > 1.3 and -0.6 < c.y < 0),
         mirror('MirrorL', lambda m, c: m == 'Material_7' and c.x > 0.84 and c.z > 0.95 and -0.75 < c.y < -0.1),
         mirror('MirrorR', lambda m, c: m == 'Material_7' and c.x < -0.84 and c.z > 0.95 and -0.75 < c.y < -0.1)]
for name, (side, y0) in WHEELS.items():
    w = join(parts[name], name); c = mathutils.Vector((0.76 * side, y0, Z))
    w.data.transform(mathutils.Matrix.Translation(-c)); w.location = c + shift  # начало координат колеса — в его центре
    print('WHEEL', name, 'tris', sum(len(p.vertices) - 2 for p in w.data.polygons), 'at', [round(v, 3) for v in w.location])
st = join(parts['Steering'], 'Steering'); X = mathutils.Vector((1, 0, 0))
frame = mathutils.Matrix.Translation(SW_C) @ mathutils.Matrix((X, SW_N, X.cross(SW_N))).transposed().to_4x4()
st.data.transform(frame.inverted()); st.matrix_world = mathutils.Matrix.Translation(shift) @ frame
print('STEERING tris', sum(len(p.vertices) - 2 for p in st.data.polygons), 'at', [round(v, 3) for v in st.matrix_world.translation])
print('BODY tris', sum(len(p.vertices) - 2 for p in body.data.polygons), 'materials', len(body.material_slots))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_yup=True, export_image_format='AUTO')
