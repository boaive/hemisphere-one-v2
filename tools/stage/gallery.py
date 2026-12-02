"""
The live showcase room (docs/SHOWCASE_3D.md, step 3): the five product stages side by side in one long gallery, one
journey camera keyed to the measured scroll rhythm, Cycles lighting baked into one lightmap per station (plus the
floor), exported for the site as one Draco GLB. Products are not exported: the site shows them as live models.

  blender -b -P tools/stage/gallery.py -- [--bake-spp 128] [--lm 2048] [--preview] [--no-bake]

Inputs: renders/stage/stage_<product>.blend (saved by stage.py --save). Outputs: renders/stage/gallery/
  gallery.blend, showcase.glb, LIGHTMAP_<station>.png, FLOOR.png, preview_*.png
"""
import argparse, math, os, sys
import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
STAGE = os.path.join(ROOT, 'renders', 'stage'); OUT = os.path.join(STAGE, 'gallery'); os.makedirs(OUT, exist_ok=True)
a = argparse.ArgumentParser()
a.add_argument('--bake-spp', type=int, default=128)
a.add_argument('--lm', type=int, default=2048)
a.add_argument('--preview', action='store_true')
a.add_argument('--no-bake', action='store_true')
args = a.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])

ORDER = ['h1', 'formwork', 'rtarium', 'premix', 'admix']   # the order of the home showcase
SPACING = 13.0                                              # metres between station centres: the screens nearly join
FPS, ENTRY, HOLD, TRAVEL = 30, 30, 90, 45                   # frames: entry from the intro, orbit per station, travel

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; sc.render.fps = FPS

def descendants(o):
    out = []
    for c in o.children: out += [c] + descendants(c)
    return out

# ------------------------------------------------------------------ 1. bring in the five stages, side by side
stations = []
floor_mat = None
for i, p in enumerate(ORDER):
    path = os.path.join(STAGE, f'stage_{p}.blend')
    with bpy.data.libraries.load(path, link=False) as (src, dst):
        dst.objects = list(src.objects)
    objs = [o for o in dst.objects if o is not None]
    for o in objs: sc.collection.objects.link(o)
    by = {o.name.split('.')[0]: o for o in objs if o.parent is None}
    hero = next(o for o in objs if o.name.split('.')[0] == 'Hero')
    hero_parts = set([hero] + descendants(hero))
    drop = [o for o in objs if o.name.split('.')[0] in ('Cam', 'Haze', 'Floor')]
    if floor_mat is None:
        fl = next((o for o in drop if o.name.startswith('Floor')), None)
        floor_mat = fl.data.materials[0] if fl else None
    dropped = set(id(o) for o in drop)
    objs = [o for o in objs if id(o) not in dropped]
    for o in drop: bpy.data.objects.remove(o, do_unlink=True)
    root = bpy.data.objects.new(f'STATION_{p}', None); sc.collection.objects.link(root); root.location = (i * SPACING, 0, 0)
    for o in objs:
        if o.parent is None: o.parent = root
    bpy.context.view_layer.update()
    # where the product stands (the site places its live model here)
    lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    for o in hero_parts:
        if o.type == 'MESH':
            for c in o.bound_box:
                w = o.matrix_world @ Vector(c); lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
    mark = bpy.data.objects.new(f'HERO_{p}', None); sc.collection.objects.link(mark)
    mark.location = ((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z); mark['height'] = hi.z - lo.z
    screen = next(o for o in objs if o.name.split('.')[0] == 'Screen'); screen.name = f'SCREEN_{p}'
    bezel = next(o for o in objs if o.name.split('.')[0] == 'Bezel'); bezel.name = f'BEZEL_{p}'
    lights = [o for o in objs if o.type == 'LIGHT']
    sets = [o for o in objs if o.type in ('MESH', 'FONT', 'CURVE') and o not in hero_parts and o not in (screen, bezel)]
    stations.append(dict(p=p, root=root, hero=hero_parts, screen=screen, bezel=bezel, lights=lights, sets=sets, mark=mark))

# one floor under the whole gallery
x0, x1 = -12.0, (len(ORDER) - 1) * SPACING + 12.0
bpy.ops.mesh.primitive_plane_add(size=1, location=((x0 + x1) / 2, 1.0, 0))
floor = bpy.context.object; floor.name = 'FLOOR'; floor.scale = (x1 - x0, 24, 1); bpy.ops.object.transform_apply(scale=True)
if floor_mat: floor.data.materials.append(floor_mat)

w = bpy.data.worlds.new('World'); sc.world = w
try: w.use_nodes = True
except Exception: pass
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.006, 0.005, 0.0045, 1)

# ------------------------------------------------------------------ 2. the journey camera (measured rhythm)
# per station: HOLD frames orbiting -30..+30 deg round the product, then TRAVEL frames sideways to the next
cam = bpy.data.cameras.new('CAM'); cam.lens = 35; cam.clip_end = 200
co = bpy.data.objects.new('CAM', cam); sc.collection.objects.link(co); sc.camera = co
aim = bpy.data.objects.new('AIM', None); sc.collection.objects.link(aim)
tc = co.constraints.new('TRACK_TO'); tc.target = aim; tc.track_axis = 'TRACK_NEGATIVE_Z'; tc.up_axis = 'UP_Y'

def pose(st, az_deg, r, z):
    m = st['mark'].location; h = st['mark']['height']; a_ = math.radians(az_deg)
    return Vector((m.x + r * math.sin(a_), m.y + r * math.cos(a_), z)), Vector((m.x, m.y, m.z + h * 0.55))
def key(f, loc, tgt):
    co.location = loc; co.keyframe_insert('location', frame=f)
    aim.location = tgt; aim.keyframe_insert('location', frame=f)
markers = []
f = 1
st0 = stations[0]
L, T = pose(st0, -42, 13.5, 3.2); key(f, L, T)              # entry: wide and high, coming in from the intro
f += ENTRY
for i, st in enumerate(stations):
    r = max(8.0, st['mark']['height'] * 2.6 + 4.5)
    for k in range(0, HOLD + 1, 15):                         # dense keys: a true arc, not a straight cut
        t = k / HOLD
        L, T = pose(st, -30 + 60 * t, r - 0.8 * math.sin(math.pi * t), 2.1)
        key(f + k, L, T)
    markers.append((st['p'], f, f + HOLD))
    f += HOLD
    if i < len(stations) - 1: f += TRAVEL                    # the next hold's first key ends the travel
sc.frame_start, sc.frame_end = 1, f
for (p, a0, a1) in markers:
    m0 = sc.timeline_markers.new(f'hold_{p}', frame=a0); m1 = sc.timeline_markers.new(f'end_{p}', frame=a1)
# bake the constraint into plain keys (glTF exports transforms, not constraints)
bpy.ops.object.select_all(action='DESELECT'); co.select_set(True); bpy.context.view_layer.objects.active = co
bpy.ops.nla.bake(frame_start=1, frame_end=f, step=1, only_selected=True, visual_keying=True, clear_constraints=True, bake_types={'OBJECT'})
bpy.data.objects.remove(aim, do_unlink=True)

# ------------------------------------------------------------------ 3. merge each station's set and bake its lighting
sc.render.engine = 'CYCLES'; sc.cycles.samples = args.bake_spp
try:
    pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'CUDA'; pr.get_devices()
    for d in pr.devices: d.use = True
    sc.cycles.device = 'GPU'
except Exception as e: print('GPU unavailable:', e)

def merge(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.hide_set(False); o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target='MESH')                        # applies modifiers, turns text into mesh
    meshes = [o for o in bpy.context.selected_objects if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.join()
    o = bpy.context.object; o.name = name
    return o

def lightmap_uv(o):
    uv = o.data.uv_layers.new(name='Lightmap'); o.data.uv_layers.active = uv
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')

def bake_safe_materials(o):
    # a lighting bake has no colour for metal or glass (they come out black): bake them as satin metal and frosted
    # glass instead; the site adds live reflections on top
    for slot in o.material_slots:
        m = slot.material
        b = m.node_tree.nodes.get('Principled BSDF') if m and m.node_tree else None
        if not b: continue
        if b.inputs['Metallic'].default_value > 0.4:
            c = b.inputs['Base Color'].default_value
            b.inputs['Base Color'].default_value = (c[0] * 0.55 + 0.12, c[1] * 0.55 + 0.12, c[2] * 0.55 + 0.12, 1)
            b.inputs['Metallic'].default_value = 0.0; b.inputs['Roughness'].default_value = 0.45
        if b.inputs['Transmission Weight'].default_value > 0.4:
            c = b.inputs['Base Color'].default_value
            b.inputs['Transmission Weight'].default_value = 0.0
            b.inputs['Base Color'].default_value = (c[0] * 0.6 + 0.3, c[1] * 0.6 + 0.3, c[2] * 0.6 + 0.32, 1)

def bake(o, img_name, w_, h_):
    bake_safe_materials(o)
    img = bpy.data.images.new(img_name, w_, h_, alpha=False)
    for slot in o.material_slots:
        m = slot.material
        if not m: continue
        n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; n.name = 'BAKE'
        for k in m.node_tree.nodes: k.select = False
        n.select = True; m.node_tree.nodes.active = n
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    sc.render.bake.use_pass_direct = True; sc.render.bake.use_pass_indirect = True; sc.render.bake.use_pass_color = True
    sc.render.bake.margin = 6
    bpy.ops.object.bake(type='DIFFUSE')
    img.filepath_raw = os.path.join(OUT, f'{img_name}.png'); img.file_format = 'PNG'; img.save()
    return img

def bake_material(o, img, name):
    # the exported look: the baked image, unlit (the site shows it with a basic material)
    for uv in list(o.data.uv_layers):
        if uv.name != 'Lightmap': o.data.uv_layers.remove(uv)
    m = bpy.data.materials.new(name)
    try: m.use_nodes = True
    except Exception: pass
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission'); tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = img
    nt.links.new(tx.outputs['Color'], em.inputs['Color']); nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    o.data.materials.clear(); o.data.materials.append(m)

for st in stations:
    st['merged'] = merge(st['sets'], f'SET_{st["p"]}')
    lightmap_uv(st['merged'])
lightmap_uv(floor)

if not args.no_bake:
    for st in stations:
        img = bake(st['merged'], f'LIGHTMAP_{st["p"]}', args.lm, args.lm)
        st['img'] = img
        print('BAKED', st['p'])
    fimg = bake(floor, 'FLOOR', args.lm * 2, args.lm // 2)
    print('BAKED floor')
    for st in stations: bake_material(st['merged'], st['img'], f'BAKED_{st["p"]}')
    bake_material(floor, fimg, 'BAKED_floor')

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'gallery.blend'))

# ------------------------------------------------------------------ 4. export for the site (no products, no lights)
if not args.no_bake:
    for st in stations:
        for o in st['hero']: o.hide_render = True; o.hide_set(True)
    bpy.ops.object.select_all(action='DESELECT')
    keep = [floor, co] + [st[k] for st in stations for k in ('merged', 'screen', 'bezel', 'mark')]
    for o in keep: o.hide_set(False); o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'showcase.glb'), export_format='GLB', use_selection=True,
                              export_cameras=True, export_animations=True, export_apply=True, export_extras=True,
                              export_draco_mesh_compression_enable=True, export_image_format='WEBP')
    print('EXPORTED')

# ------------------------------------------------------------------ 5. preview: what the site will show (baked look)
if args.preview:
    for st in stations:
        for o in st['hero']: o.hide_render = False
        # lights stay on: they light the live products; baked surfaces are emissive and ignore them
    sc.cycles.samples = 24; sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1280, 720
    sc.view_settings.view_transform = 'AgX'
    picks = [('entry', 1)] + [(f'{p}_mid', (a0 + a1) // 2) for (p, a0, a1) in markers] + [('travel', markers[0][2] + TRAVEL // 2)]
    for name, fr in picks:
        sc.frame_set(fr); sc.render.filepath = os.path.join(OUT, f'preview_{name}.png'); bpy.ops.render.render(write_still=True)
    print('PREVIEWS', len(picks))
print('TIMELINE frames', f, 'seconds', round(f / FPS, 2), 'holds', markers)
