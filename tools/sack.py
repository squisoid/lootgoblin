# Мешок из Meshy (2.3 млн треугольников) ужимается до нескольких тысяч, текстура до 512,
# центр в нуле, вписан в шар радиуса 1: в игре заменяет шар мешка с тем же масштабом.
# Запуск: blender --background --factory-startup --python tools/sack.py
import bpy, os
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'source', 'sack_meshy.glb')
OUT = os.path.join(ROOT, 'assets', 'sack.glb')
TRIS, TEX = 3000, 512

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
mesh = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
mesh.data.transform(mesh.matrix_world)
mesh.parent = None
mesh.matrix_world = Matrix.Identity(4)
for o in [o for o in bpy.context.scene.objects if o is not mesh]:
    bpy.data.objects.remove(o)

bpy.context.view_layer.objects.active = mesh
# glTF режет вершины по швам развёртки: сшиваем, иначе каждый кусок ужимается отдельно и между ними дыры
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=1e-5)
bpy.ops.object.mode_set(mode='OBJECT')
mod = mesh.modifiers.new('dec', 'DECIMATE')
mod.ratio = TRIS / len(mesh.data.polygons)
mod.delimit = {'UV'}   # не схлопывать через швы развёртки, иначе текстура рвётся клочьями
bpy.ops.object.modifier_apply(modifier=mod.name)

vs = [v.co for v in mesh.data.vertices]
lo = Vector([min(v[i] for v in vs) for i in range(3)])
hi = Vector([max(v[i] for v in vs) for i in range(3)])
half = max((hi - lo) / 2)
mesh.data.transform(Matrix.Scale(1 / half, 4) @ Matrix.Translation(-(lo + hi) / 2))
bpy.ops.object.shade_smooth()
for img in bpy.data.images:
    if img.size[0] > TEX:
        img.scale(TEX, TEX)
for m in bpy.data.materials:   # в игре Lambert: нужен только цвет
    p = m.node_tree.nodes.get('Principled BSDF') if m.use_nodes else None
    for name in ('Metallic', 'Roughness', 'Normal'):
        for link in list(p.inputs[name].links) if p else []:
            m.node_tree.links.remove(link)
print('TRIS', sum(len(p.vertices) - 2 for p in mesh.data.polygons), 'SIZE', tuple(round(x / half, 2) for x in hi - lo))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_image_format='JPEG', export_yup=True, export_animations=False)
print('SACK_OK', OUT)
