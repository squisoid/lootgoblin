# Кобольд из Meshy пришёл без скелета: ставим кости Mixamo по пропорциям T-позы и вешаем веса автоматически.
# Пишет assets/source/runner_meshy.glb, дальше его берёт tools/goblin_meshy.py -- runner.
# Запуск: blender --background --factory-startup --python tools/rig_kobold.py
import bpy, os
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'source', 'runner_raw.glb')
OUT = os.path.join(ROOT, 'assets', 'source', 'runner_meshy.glb')

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
mesh = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
bpy.context.view_layer.objects.active = mesh
mesh.select_set(True)
# gltfpack квантует вершины: настоящие метры задаёт матрица узлов, запекаем её (и увеличение) прямо в вершины
from mathutils import Matrix
K = 10
mesh.data.transform(Matrix.Scale(K, 4) @ mesh.matrix_world)
mesh.parent = None
mesh.matrix_world = Matrix.Identity(4)
# у Meshy без рига центр рамки в нуле: ставим ступни на пол (z = 0), суставы ниже сдвигаются так же
FLOOR = -min(v.co.z for v in mesh.data.vertices) / K
mesh.data.transform(Matrix.Translation((0, 0, FLOOR * K)))
print('BBOX', [round(min(v.co[i] for v in mesh.data.vertices) / K, 3) for i in range(3)], [round(max(v.co[i] for v in mesh.data.vertices) / K, 3) for i in range(3)])
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=0.001 * K)
bpy.ops.object.mode_set(mode='OBJECT')

# суставы в метрах: x вправо от зрителя (левая рука персонажа = -x), z вверх, лицом к -y.
# Сняты с фронтального снимка модели (рост 1.71, центр рамки в нуле)
J = {
    'Hips': (0, 0, -0.22), 'Spine': (0, 0, -0.12), 'Spine1': (0, 0, -0.02), 'Spine2': (0, 0, 0.06),
    'Neck': (0, 0, 0.13), 'Head': (0, 0, 0.21), 'HeadTop_End': (0, 0, 0.86),
}
for side, s in (('Left', 1), ('Right', -1)):   # левая сторона персонажа на +x в его системе (смотрит на -y)
    J.update({
        side + 'Shoulder': (s * 0.05, 0, 0.08), side + 'Arm': (s * 0.18, 0, 0.06), side + 'ForeArm': (s * 0.47, 0, 0.05),
        side + 'Hand': (s * 0.76, 0, 0.04), side + 'HandEnd': (s * 0.94, 0, 0.03),
        side + 'UpLeg': (s * 0.1, 0, -0.27), side + 'Leg': (s * 0.13, 0, -0.54), side + 'Foot': (s * 0.12, 0.01, -0.74),
        side + 'ToeBase': (s * 0.12, -0.1, -0.82), side + 'Toe_End': (s * 0.12, -0.2, -0.83),
    })
CHAIN = [('Hips', 'Spine'), ('Spine', 'Spine1'), ('Spine1', 'Spine2'), ('Spine2', 'Neck'), ('Neck', 'Head'), ('Head', 'HeadTop_End')]
for side in ('Left', 'Right'):
    p = lambda n: side + n
    CHAIN += [(p('Shoulder'), p('Arm')), (p('Arm'), p('ForeArm')), (p('ForeArm'), p('Hand')), (p('Hand'), p('HandEnd')),
              (p('UpLeg'), p('Leg')), (p('Leg'), p('Foot')), (p('Foot'), p('ToeBase')), (p('ToeBase'), p('Toe_End'))]
PARENT = {'Spine': 'Hips', 'Spine1': 'Spine', 'Spine2': 'Spine1', 'Neck': 'Spine2', 'Head': 'Neck'}
for side in ('Left', 'Right'):
    PARENT.update({side + 'Shoulder': 'Spine2', side + 'Arm': side + 'Shoulder', side + 'ForeArm': side + 'Arm',
                   side + 'Hand': side + 'ForeArm', side + 'UpLeg': 'Hips', side + 'Leg': side + 'UpLeg',
                   side + 'Foot': side + 'Leg', side + 'ToeBase': side + 'Foot'})

arm = bpy.data.armatures.new('Armature')
rig = bpy.data.objects.new('Armature', arm)
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
bones = {}
for head, tail in CHAIN:
    b = arm.edit_bones.new('mixamorig:' + head)
    b.head, b.tail = (Vector(J[head]) + Vector((0, 0, FLOOR))) * K, (Vector(J[tail]) + Vector((0, 0, FLOOR))) * K
    bones[head] = b
for child, parent in PARENT.items():
    bones[child].parent = bones[parent]
    bones[child].use_connect = False
# мелкие голени и стопы держат вес хуже: кость Hips от таза вниз нужна для веса тела
bpy.ops.object.mode_set(mode='OBJECT')

bpy.ops.object.select_all(action='DESELECT')
mesh.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type='ARMATURE_NAME')   # пустые группы; тепловые веса на этой сетке дают кашу
# веса по расстоянию до отрезков костей (1/d^6, три ближайшие кости), с запретами по зонам:
# выше плеч у середины только голова и шея (уши не машут руками), ниже таза только нога своей стороны
from mathutils.geometry import intersect_point_line
segs = {h: (Vector(J[h]), Vector(J[t])) for h, t in CHAIN}
groups = {h: mesh.vertex_groups['mixamorig:' + h] for h in segs}
def allowed(h, p):
    if p.z > 0.15: return h in ('Head', 'Neck')   # кисти в T-позе ниже 0.15, уши до x 0.62
    if p.z < -0.3: return h == 'Hips' or (h.startswith('Left' if p.x > 0 else 'Right') and any(k in h for k in ('UpLeg', 'Leg', 'Foot', 'Toe')))
    return True
for v in mesh.data.vertices:
    p = v.co / K - Vector((0, 0, FLOOR))   # обратно в координаты J
    ws = []
    for h, (a0, a1) in segs.items():
        if not allowed(h, p): continue
        q, t = intersect_point_line(p, a0, a1)
        q = a0 if t < 0 else a1 if t > 1 else q
        ws.append((1 / ((p - q).length ** 6 + 1e-9), h))
    ws = sorted(ws, reverse=True)[:3]
    total = sum(w for w, _ in ws)
    for w, h in ws:
        if w / total > 0.02: groups[h].add([v.index], w / total, 'REPLACE')
from collections import Counter
print('TOPS', Counter(mesh.vertex_groups[max(v.groups, key=lambda g: g.weight).group].name for v in mesh.data.vertices if v.groups))
rig.scale = (1 / K,) * 3   # обратно в метры: меш дочерний, масштаб скелета уйдёт в экспорт
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=False, export_yup=True)
print('RIG_OK', OUT)
