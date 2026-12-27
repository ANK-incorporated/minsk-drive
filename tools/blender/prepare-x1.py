# Готовит модель BMW X1 2013 (Merc_TV, Sketchfab, CC BY 4.0) для игры:
#   blender -b --python tools/blender/prepare-x1.py -- <исходный.glb> public/models/bmw-x1/x1.glb
# Исходник слит по материалам, колёса не отделены. Скрипт вырезает четыре колеса по их месту,
# ставит начало координат между осями на уровне дороги и сохраняет части с именами Body, WheelFL/FR/RL/RR.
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

parts = {k: [] for k in WHEELS}
for o in meshes:
    for name, (side, y0) in WHEELS.items():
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
body = join([o for o in bpy.context.scene.objects if o.type == 'MESH' and o not in wheel_objs], 'Body')
shift = mathutils.Vector((0, -MID, -GROUND))
body.data.transform(mathutils.Matrix.Translation(shift))
for name, (side, y0) in WHEELS.items():
    w = join(parts[name], name); c = mathutils.Vector((0.76 * side, y0, Z))
    w.data.transform(mathutils.Matrix.Translation(-c)); w.location = c + shift  # начало координат колеса — в его центре
    print('WHEEL', name, 'tris', sum(len(p.vertices) - 2 for p in w.data.polygons), 'at', [round(v, 3) for v in w.location])
print('BODY tris', sum(len(p.vertices) - 2 for p in body.data.polygons), 'materials', len(body.material_slots))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_yup=True, export_image_format='AUTO')
