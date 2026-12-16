# Персонаж из Meshy (скелет Mixamo, без анимаций): добавляет клипы idle/run/heavy/hit/attack, ужимает текстуры,
# пишет assets/<имя>.glb и превью.
# Запуск: blender --background --factory-startup --python tools/goblin_meshy.py -- [имя] [папка для превью]
# имя: goblin (по умолчанию), guard или runner (кобольд, скелет из tools/rig_kobold.py). Исходник: assets/source/<имя>_meshy.glb
import bpy, sys, os, math
from mathutils import Vector, Matrix, Euler

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
NAME = argv[0] if argv else 'goblin'
SRC = os.path.join(ROOT, 'assets', 'source', NAME + '_meshy.glb')
OUT_GLB = os.path.join(ROOT, 'assets', NAME + '.glb')
PREVIEW = argv[1] if len(argv) > 1 else os.path.join(ROOT, 'assets')
# насколько ещё опустить руки: гоблин в A-позе (руки ~60° вниз), страж почти в T-позе (~22°)
ARMS = {'goblin': 0, 'guard': 38, 'runner': 60}[NAME]
# у стража сначала опускаем руку (Y), потом машем (X): иначе мах вокруг X у руки вбок только крутит её
ORDER = {'goblin': 'XYZ', 'guard': 'ZYX', 'runner': 'ZYX'}[NAME]
TEX = 1024   # сторона текстуры в игре: исходные 2048 весят мегабайты

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30
bpy.ops.import_scene.gltf(filepath=SRC)
rig = next(o for o in scene.objects if o.type == 'ARMATURE')
meshes = [o for o in scene.objects if o.type == 'MESH' and o.find_armature()]   # без служебной сферы Meshy

for img in bpy.data.images:
    if img.size[0] > TEX:
        img.scale(TEX, TEX)
for m in bpy.data.materials:   # в игре тун-шейдер: нужен только цвет
    if not m.use_nodes:
        continue
    p = m.node_tree.nodes.get('Principled BSDF')
    for name in ('Metallic', 'Roughness'):
        for link in list(p.inputs[name].links):
            m.node_tree.links.remove(link)
    p.inputs['Metallic'].default_value = 0
    p.inputs['Roughness'].default_value = 0.6

# ---------- анимации ----------
# Повороты задаются вокруг осей мира (вперёд -Y, вверх +Z) и переводятся в оси каждой кости:
# у костей Mixamo свои крены, так проще не путаться. +X наклоняет вперёд то, что торчит вверх,
# и уводит назад то, что висит вниз.
B = lambda n: 'mixamorig:' + n
for pb in rig.pose.bones:
    pb.rotation_mode = 'QUATERNION'
rest = {pb.name: pb.bone.matrix_local.to_3x3() for pb in rig.pose.bones}
up_local = rest[B('Hips')].inverted() @ Vector((0, 0, 1)) / max(rig.scale)
rig.animation_data_create()
S = lambda t, k=1, ph=0: math.sin((t * k + ph) * 2 * math.pi)
POS = lambda x: max(0.0, x)

def local_quat(name, ax, ay, az):
    R = Euler((math.radians(ax), math.radians(ay), math.radians(az)), ORDER).to_matrix()
    M = rest[name]
    return (M.inverted() @ R @ M).to_quaternion()

def clip(name, frames, keys):
    """keys: t (0..1) -> {кость: (ax, ay, az) в градусах вокруг осей мира}, '_lift': подъём таза в метрах."""
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data.action = act
    for f in range(frames + 1):
        k = keys(f / frames)
        for pb in rig.pose.bones:
            v = k.get(pb.name, (0, 0, 0))
            pb.rotation_quaternion = local_quat(pb.name, *v)
            pb.keyframe_insert('rotation_quaternion', frame=f + 1)
        hips = rig.pose.bones[B('Hips')]
        hips.location = up_local * k.get('_lift', 0)
        hips.keyframe_insert('location', frame=f + 1)
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 1, act)
    rig.animation_data.action = None

def arms_down(k, deg):
    """В A-позе руки торчат в стороны: прижать к телу на deg."""
    deg += ARMS
    k[B('LeftArm')] = tuple(a + b for a, b in zip(k.get(B('LeftArm'), (0, 0, 0)), (0, deg, 0)))
    k[B('RightArm')] = tuple(a + b for a, b in zip(k.get(B('RightArm'), (0, 0, 0)), (0, -deg, 0)))
    return k

def legs(t, swing, bend):
    k = {}
    for side, ph in (('Left', 0), ('Right', 0.5)):
        sw = S(t, 1, ph)
        k[B(side + 'UpLeg')] = (-swing * sw, 0, 0)
        k[B(side + 'Leg')] = (bend * POS(-S(t, 1, ph + 0.15)) + 4, 0, 0)   # колено гнётся, когда нога уходит назад
        k[B(side + 'Foot')] = (-6 * sw, 0, 0)
    return k

def idle(t):
    k = {
        '_lift': 0.006 * S(t),
        B('Spine1'): (1.5 * S(t), 0, 0),
        B('Spine2'): (1.5 * S(t), 0, 0),
        B('Head'): (2 * S(t, 1, 0.1), 0, 3 * S(t, 1, 0.3)),
        B('LeftForeArm'): (-8 - 3 * S(t, 1, 0.2), 0, 0),
        B('RightForeArm'): (-8 - 3 * S(t, 1, 0.2), 0, 0),
    }
    return arms_down(k, 8 + 2 * S(t))

def run(t):
    k = legs(t, 40, 65)
    k.update({
        '_lift': 0.05 * abs(S(t, 1, 0.25)),
        B('Hips'): (10, 0, 8 * S(t)),
        B('Spine1'): (4, 0, -6 * S(t)),
        B('Spine2'): (4, 0, -6 * S(t)),
        B('Head'): (-10, 0, 4 * S(t)),
        B('LeftArm'): (45 * S(t), 0, 0),
        B('RightArm'): (-45 * S(t), 0, 0),
        B('LeftForeArm'): (-45 + 15 * S(t), 0, 0),
        B('RightForeArm'): (-45 - 15 * S(t), 0, 0),
    })
    return arms_down(k, 20)

def heavy(t):
    # перегруз: медленно, вразвалку, корпус наклонён, руки назад придерживают мешок
    k = legs(t, 22, 28)
    k.update({
        '_lift': 0.02 * abs(S(t, 1, 0.25)),
        B('Hips'): (14, 7 * S(t), 0),
        B('Spine1'): (8, -3 * S(t), 0),
        B('Spine2'): (6, -3 * S(t), 0),
        B('Head'): (-16, 4 * S(t), 0),
        B('LeftArm'): (25 + 6 * S(t), 0, 0),
        B('RightArm'): (25 - 6 * S(t), 0, 0),
        B('LeftForeArm'): (-25, 0, 0),
        B('RightForeArm'): (-25, 0, 0),
    })
    return arms_down(k, 10)

def hit(t):
    a = math.sin(min(t / 0.3, 1) * math.pi / 2) * (1 - max(0, (t - 0.3) / 0.7))
    k = {
        '_lift': 0.08 * a,
        B('Hips'): (-18 * a, 0, 0),
        B('Spine1'): (-10 * a, 0, 0),
        B('Spine2'): (-10 * a, 0, 0),
        B('Head'): (-20 * a, 0, 10 * a),
        B('LeftUpLeg'): (-20 * a, 0, 0), B('RightUpLeg'): (12 * a, 0, 0),
        B('LeftLeg'): (30 * a, 0, 0), B('RightLeg'): (10 * a, 0, 0),
        B('LeftForeArm'): (-40 * a, 0, 0), B('RightForeArm'): (-40 * a, 0, 0),
    }
    return arms_down(k, -35 * a)   # руки взлетают

def attack(t):
    # удар дубиной сверху: t 0..0.7 замах (правая рука над головой), 0.7..1 удар вниз
    up = math.sin(min(t / 0.7, 1) * math.pi / 2)
    a = up if t < 0.7 else 1 - math.sin(min((t - 0.7) / 0.3, 1) * math.pi / 2) * 1.6
    k = {
        B('Spine1'): (-8 * a, 0, -6 * a),
        B('Spine2'): (-8 * a, 0, -6 * a),
        B('Head'): (6 * a, 0, 0),
        B('RightArm'): (-150 * max(a, -0.3), 0, 0),
        B('RightForeArm'): (-30 * max(a, 0), 0, 0),
        B('LeftArm'): (20 * a, 0, 0),
        B('LeftForeArm'): (-30, 0, 0),
    }
    return arms_down(k, 10)

clip('idle', 60, idle)
clip('attack', 30, attack)
clip('run', 18, run)
clip('heavy', 30, heavy)
clip('hit', 15, hit)

# ---------- превью ----------
world = bpy.data.worlds.new('w')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.62, 0.75, 1)
scene.world = world
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
sun.data.energy = 3.2
sun.rotation_euler = (math.radians(45), 0, math.radians(-25))
scene.collection.objects.link(sun)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
cam.data.lens = 60
scene.collection.objects.link(cam)
scene.camera = cam
scene.render.engine = 'BLENDER_EEVEE_NEXT'
scene.render.resolution_x = scene.render.resolution_y = 700
scene.view_settings.view_transform = 'Standard'
dg = bpy.context.evaluated_depsgraph_get()
zs = [(o.matrix_world @ v.co).z for o in meshes for v in o.evaluated_get(dg).to_mesh().vertices]
lo, hi = min(zs), max(zs)
H = hi - lo
print('HEIGHT', H)

def shot(path, cam_dir, action=None, frame=1):
    rig.animation_data.action = bpy.data.actions[action] if action else None
    for tr in rig.animation_data.nla_tracks:
        tr.mute = True
    if not action:
        for pb in rig.pose.bones:
            pb.rotation_quaternion = (1, 0, 0, 0)
            pb.location = (0, 0, 0)
    scene.frame_set(frame)
    target = Vector((0, 0, lo + H / 2))
    cam.location = target + Vector(cam_dir) * H * 0.75
    cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)

os.makedirs(PREVIEW, exist_ok=True)
P = NAME + '_' if NAME != 'goblin' else 'meshy_'
shot(os.path.join(PREVIEW, P + 'front.png'), (0, -3, 0.4))
shot(os.path.join(PREVIEW, P + 'run.png'), (2.4, -1.4, 0.5), 'run', 5)
shot(os.path.join(PREVIEW, P + 'heavy.png'), (1.6, -2.2, 0.6), 'heavy', 8)
shot(os.path.join(PREVIEW, P + 'hit.png'), (1.6, -2.2, 0.6), 'hit', 5)
shot(os.path.join(PREVIEW, P + 'attack.png'), (1.6, -2.2, 0.6), 'attack', 21)

# ---------- экспорт ----------
rig.animation_data.action = None
for tr in rig.animation_data.nla_tracks:
    tr.mute = False
for pb in rig.pose.bones:
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.location = (0, 0, 0)
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
for o in meshes:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format='GLB', use_selection=True, export_image_format='JPEG',
                          export_animations=True, export_animation_mode='ACTIONS', export_yup=True)
print('MESHY_OK', OUT_GLB)
