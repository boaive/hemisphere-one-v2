"""
Hemisphere One product stage (Blender, Cycles): a dark gallery with a polished warm floor, a curved panoramic screen
showing where the product is used (a still from the films), a set built from the materials the product works with,
 and the product floating large at the centre in soft, hazy light.

  blender -b -P tools/stage/stage.py -- --product rtarium --out renders/stage/stills/rtarium.png [--w 1600 --h 900 --spp 96]

Inputs (git-ignored, regenerable): renders/stage/models/<product>.glb (exported from src/site/three/models.ts) and
renders/stage/screens/<product>.jpg (frames from public/films). Optional --save <file.blend> keeps the scene.
"""
import argparse, math, os, sys
import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
a = argparse.ArgumentParser()
a.add_argument('--product', default='rtarium')
a.add_argument('--out', default=None)
a.add_argument('--w', type=int, default=1600)
a.add_argument('--h', type=int, default=900)
a.add_argument('--spp', type=int, default=96)
a.add_argument('--save', default=None)
a.add_argument('--cpu', action='store_true')
a.add_argument('--frames', type=int, default=0)   # >0: render the scroll move as a frame sequence into --fdir
a.add_argument('--fdir', default=None)
a.add_argument('--clean', action='store_true')   # the curated set: the product plus two or three signature pieces
args = a.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
P = args.product
STAGE = os.path.join(ROOT, 'renders', 'stage')

# per product: hero size (largest dimension, m), float height, turn (deg), screen still
HERO = {
    'rtarium':  dict(size=1.9, lift=0.0, turn=-24, tilt=90),   # the mesh stands up and turns, like a panel on show
    'h1':       dict(size=3.4, lift=0.0, turn=-32, tilt=0),
    'formwork': dict(size=2.1, lift=0.0, turn=-24, tilt=0),
    'premix':   dict(size=2.1, lift=0.62 if not args.clean else 0.0, turn=-18 if not args.clean else 0, tilt=0),
    'admix':    dict(size=2.0, lift=0.62 if not args.clean else 0.0, turn=-20 if not args.clean else 0, tilt=0),
}[P]

# ------------------------------------------------------------------ clean scene
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def mat(name, color=(0.8, 0.8, 0.8), metal=0.0, rough=0.5, aniso=0.0, coat=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    try: m.use_nodes = True
    except Exception: pass
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if aniso: b.inputs['Anisotropic'].default_value = aniso
    if coat: b.inputs['Coat Weight'].default_value = coat
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    return m

def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

# ------------------------------------------------------------------ floor: dark, warm, polished (soft reflections)
bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, 0))
floor = bpy.context.object; floor.name = 'Floor'
fm = mat('Floor', srgb('#1a1512'), rough=0.22, coat=0.2)
nt = fm.node_tree
noise = nt.nodes.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 3.0; noise.inputs['Detail'].default_value = 6
ramp = nt.nodes.new('ShaderNodeMapRange'); ramp.inputs['To Min'].default_value = 0.16; ramp.inputs['To Max'].default_value = 0.34
nt.links.new(noise.outputs['Fac'], ramp.inputs['Value'])
nt.links.new(ramp.outputs['Result'], nt.nodes['Principled BSDF'].inputs['Roughness'])
floor.data.materials.append(fm)

# ------------------------------------------------------------------ the screen: one curved panel set back in the dark room
# (like the reference: raised a little off the floor, both ends and the top edge in view, reflected in the floor)
R, ARC, H, Z0, BACK = 11.0, 60, 3.9, 0.22, -6.8      # radius, arc (deg), height, bottom edge, apex y
CY = BACK + R
def arc_mesh(name, r, arc, z0, h, seg=96):
    verts, faces = [], []
    for i in range(seg + 1):
        ang = math.radians(-arc / 2 + arc * i / seg)
        x, y = r * math.sin(ang), CY - r * math.cos(ang)
        verts += [(x, y, z0), (x, y, z0 + h)]
    for i in range(seg): faces.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    uvl = me.uv_layers.new(name='UV')
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            uvl.data[li].uv = ((vi // 2) / seg, 1.0 if vi % 2 else 0.0)
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    return o
screen = arc_mesh('Screen', R, ARC, Z0, H)
bezel = arc_mesh('Bezel', R + 0.06, ARC + 0.9, Z0 - 0.06, H + 0.12)
bezel.data.materials.append(mat('Bezel', (0.012, 0.011, 0.01), rough=0.4))
sm = bpy.data.materials.new('Screen')
try: sm.use_nodes = True
except Exception: pass
n = sm.node_tree.nodes; L = sm.node_tree.links
for k in list(n): n.remove(k)
outn = n.new('ShaderNodeOutputMaterial'); em = n.new('ShaderNodeEmission')
img = n.new('ShaderNodeTexImage'); img.image = bpy.data.images.load(os.path.join(STAGE, 'screens', f'{P}.jpg')); img.extension = 'EXTEND'
uv = n.new('ShaderNodeUVMap'); uv.uv_map = 'UV'
# fit the footage by height (keeps its aspect), centred on the arc
arc_len = R * math.radians(ARC); span = H * 16 / 9
mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (arc_len / span, 1, 1); mp.inputs['Location'].default_value = (0.5 - 0.5 * arc_len / span, 0, 0)
L.new(uv.outputs['UV'], mp.inputs['Vector']); L.new(mp.outputs['Vector'], img.inputs['Vector'])
gm = n.new('ShaderNodeGamma'); gm.inputs['Gamma'].default_value = 1.35
L.new(img.outputs['Color'], gm.inputs['Color']); L.new(gm.outputs['Color'], em.inputs['Color'])
em.inputs['Strength'].default_value = 0.55
L.new(em.outputs['Emission'], outn.inputs['Surface'])
screen.data.materials.append(sm)

# ------------------------------------------------------------------ materials for the themed sets
def textured(name, color, rough, var=0.18, scale=6.0, bump=0.15, metal=0.0):
    m = mat(name, color, metal=metal, rough=rough); t = m.node_tree; b = t.nodes['Principled BSDF']
    nz = t.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = scale; nz.inputs['Detail'].default_value = 8
    mix = t.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = var
    mix.inputs['A'].default_value = (*color, 1); t.links.new(nz.outputs['Color'], mix.inputs['B'])
    t.links.new(mix.outputs['Result'], b.inputs['Base Color'])
    bm = t.nodes.new('ShaderNodeBump'); bm.inputs['Strength'].default_value = bump; bm.inputs['Distance'].default_value = 0.01
    t.links.new(nz.outputs['Fac'], bm.inputs['Height']); t.links.new(bm.outputs['Normal'], b.inputs['Normal'])
    return m
concrete = textured('Concrete', srgb('#a39d94'), 0.82, scale=9)
concrete_dk = textured('Concrete dark', srgb('#6f6a64'), 0.78, scale=9)
smooth = textured('Fair-face concrete', srgb('#bdb7ad'), 0.55, var=0.08, scale=3, bump=0.04)
brick = textured('Brick', srgb('#9a4630'), 0.88, var=0.3, scale=14, bump=0.3)
block = textured('Concrete block', srgb('#8f8a83'), 0.9, var=0.25, scale=18, bump=0.35)
steel = mat('Steel', (0.62, 0.62, 0.6), metal=1, rough=0.32, aniso=0.4)
yellow = mat('Brand yellow', srgb('#fcd301'), rough=0.38, coat=0.3)
ink = mat('Ink', srgb('#0f1a20'), rough=0.35, coat=0.4)
sand = textured('Aggregate', srgb('#9c8f7c'), 0.95, var=0.45, scale=60, bump=0.6)
glass = mat('Glass', (0.95, 0.97, 1.0), rough=0.04); glass.node_tree.nodes['Principled BSDF'].inputs['Transmission Weight'].default_value = 1.0
liquid = mat('Admixture', srgb('#2a62c4'), rough=0.08); liquid.node_tree.nodes['Principled BSDF'].inputs['Transmission Weight'].default_value = 0.85

# ------------------------------------------------------------------ primitives
def box(x, y, w, d, h, m, z=0.0, rz=0.0, bevel=0.012, arr=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z + h / 2), rotation=(0, 0, math.radians(rz)))
    o = bpy.context.object; o.scale = (w, d, h); bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(m)
    if bevel:
        bv = o.modifiers.new('bevel', 'BEVEL'); bv.width = bevel; bv.segments = 2
    for (ax, n_, gap) in (arr or []):   # array copies: (axis 0/1/2, count, gap)
        a_ = o.modifiers.new('arr', 'ARRAY'); a_.count = n_; a_.use_relative_offset = True
        off = [0, 0, 0]; off[ax] = 1 + gap / (w, d, h)[ax]; a_.relative_offset_displace = off
    return o
def cyl(x, y, r, h, m, z=0.0, rot=(0, 0, 0), v=64, r2=None):
    if r2 is None: bpy.ops.mesh.primitive_cylinder_add(vertices=v, radius=r, depth=h, location=(x, y, z + h / 2), rotation=rot)
    else: bpy.ops.mesh.primitive_cone_add(vertices=v, radius1=r, radius2=r2, depth=h, location=(x, y, z + h / 2), rotation=rot)
    o = bpy.context.object; o.data.materials.append(m); bpy.ops.object.shade_smooth()
    bv = o.modifiers.new('bevel', 'BEVEL'); bv.width = min(0.015, r * 0.05); bv.segments = 2
    return o
BW, BD, BH, J = 0.23, 0.11, 0.075, 0.012     # brick and mortar joint (m)
def brick_wall(x, y, length, rows, rz=0.0, z=0.0):
    n_ = int(length / (BW + J))
    for r in range(rows):
        off = (BW + J) / 2 if r % 2 else 0
        o = box(0, 0, BW, BD, BH, brick, z=z + r * (BH + J), bevel=0.004, arr=[(0, n_ - (r % 2), J)])
        o.location.x = -length / 2 + BW / 2 + off; o.location.y = 0
        o.parent = piv(x, y, rz)
def piv(x, y, rz, _c={}):
    k = (x, y, rz)
    if k not in _c:
        e = bpy.data.objects.new('pivot', None); e.location = (x, y, 0); e.rotation_euler = (0, 0, math.radians(rz)); sc.collection.objects.link(e); _c[k] = e
    return _c[k]
def brick_pallet(x, y, rz=0.0, nx=6, ny=8, nz=6, z=0.0):
    box(x, y, nx * (BW + 0.004) + 0.1, ny * (BD + 0.004) + 0.1, 0.12, textured('Pallet', srgb('#7a5a3a'), 0.85), z=z, rz=rz)
    o = box(0, 0, BW, BD, BH, brick, z=z + 0.12, bevel=0.004, arr=[(0, nx, 0.004), (1, ny, 0.004), (2, nz, 0.004)])
    o.parent = piv(x, y, rz); o.location = (-(nx - 1) * (BW + 0.004) / 2, -(ny - 1) * (BD + 0.004) / 2, o.location.z)
    return z + 0.12 + nz * (BH + 0.004)

# ------------------------------------------------------------------ site tools and gear (built at a local origin, placed by a pivot)
wood = textured('Wood', srgb('#a77a4a'), 0.6, var=0.25, scale=4, bump=0.05)
rubber = mat('Rubber', (0.018, 0.018, 0.02), rough=0.7)
orange = mat('Safety orange', srgb('#f05a1a'), rough=0.45)
white = mat('White', srgb('#f2f0ea'), rough=0.5)
green_vial = mat('Vial', srgb('#9be36a'), rough=0.1); green_vial.node_tree.nodes['Principled BSDF'].inputs['Transmission Weight'].default_value = 0.6
mortar = textured('Mortar', srgb('#9d978c'), 0.95, var=0.3, scale=30, bump=0.5)
basalt = mat('Basalt', srgb('#2d2a28'), metal=0.2, rough=0.45)
def G(x, y, rz=0.0, z=0.0, s=1.0, rx=0.0, ry=0.0):
    e = bpy.data.objects.new('set', None); e.location = (x, y, z); e.rotation_euler = (math.radians(rx), math.radians(ry), math.radians(rz)); e.scale = (s, s, s)
    sc.collection.objects.link(e); return e
def put(g, o): o.parent = g; return o
def pcyl(g, x, y, z, r, h, m, rot=(0, 0, 0), v=48, r2=None):
    if r2 is None: bpy.ops.mesh.primitive_cylinder_add(vertices=v, radius=r, depth=h, location=(x, y, z), rotation=rot)
    else: bpy.ops.mesh.primitive_cone_add(vertices=v, radius1=r, radius2=r2, depth=h, location=(x, y, z), rotation=rot)
    o = bpy.context.object; o.data.materials.append(m); bpy.ops.object.shade_smooth(); return put(g, o)
def pbox(g, x, y, z, w, d, h, m, rot=(0, 0, 0), bevel=0.004):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z), rotation=rot)
    o = bpy.context.object; o.scale = (w, d, h); bpy.ops.object.transform_apply(scale=True); o.data.materials.append(m)
    if bevel: b_ = o.modifiers.new('b', 'BEVEL'); b_.width = bevel; b_.segments = 2
    return put(g, o)
H90 = math.radians(90)
def helmet(x, y, rz=0):
    g = G(x, y, rz)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=0.15, location=(0, 0, 0.02)); o = bpy.context.object
    o.scale = (1, 1.12, 0.92); o.data.materials.append(yellow); bpy.ops.object.shade_smooth(); put(g, o)
    pcyl(g, 0, 0.03, 0.025, 0.19, 0.012, yellow); pbox(g, 0, 0, 0.16, 0.03, 0.26, 0.02, yellow)
def safety_cone(x, y, s=1.0):
    g = G(x, y, s=s)
    pbox(g, 0, 0, 0.012, 0.38, 0.38, 0.024, rubber)
    pcyl(g, 0, 0, 0.3, 0.15, 0.56, orange, r2=0.025)
    for z_, r_ in ((0.34, 0.083), (0.22, 0.106)): pcyl(g, 0, 0, z_, r_ + 0.004, 0.06, white, r2=r_ - 0.008)
def bucket(x, y, fill=mortar):
    g = G(x, y)
    pcyl(g, 0, 0, 0.15, 0.13, 0.3, rubber, r2=0.165); pcyl(g, 0, 0, 0.27, 0.155, 0.02, fill)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.15, minor_radius=0.006, location=(0, 0, 0.32), rotation=(H90, 0, 0)); o = bpy.context.object; o.scale = (1, 0.6, 1); o.data.materials.append(steel); put(g, o)
def wheelbarrow(x, y, rz=0):
    g = G(x, y, rz)
    o = pcyl(g, 0, 0, 0.55, 0.32, 0.3, yellow, v=4, r2=0.5); o.rotation_euler = (0, 0, math.radians(45)); o.scale = (1.0, 0.7, 1)
    pcyl(g, 0.02, 0, 0.69, 0.33, 0.02, mortar, v=4).rotation_euler = (0, 0, math.radians(45))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.16, minor_radius=0.05, location=(0.62, 0, 0.21), rotation=(H90, 0, 0)); o = bpy.context.object; o.data.materials.append(rubber); bpy.ops.object.shade_smooth(); put(g, o)
    for sy in (-0.2, 0.2):
        pcyl(g, -0.25, sy, 0.5, 0.017, 1.35, steel, rot=(0, math.radians(78), 0))
        pcyl(g, -0.35, sy, 0.2, 0.014, 0.42, steel)
def shovel(x, y, rz=0, z=0.02):
    g = G(x, y, rz, z)
    pcyl(g, 0, 0, 0.0, 0.018, 1.1, wood, rot=(0, H90, 0)); pbox(g, 0.66, 0, 0.0, 0.3, 0.24, 0.012, steel)
    pbox(g, -0.58, 0, 0.0, 0.05, 0.14, 0.025, rubber)
def trowel(x, y, rz=0):
    g = G(x, y, rz)
    o = pcyl(g, 0.12, 0, 0.006, 0.14, 0.008, steel, v=3); o.rotation_euler = (0, 0, 0); o.scale = (1.6, 0.85, 1)
    pcyl(g, -0.14, 0, 0.05, 0.009, 0.08, steel); pcyl(g, -0.2, 0, 0.09, 0.022, 0.16, wood, rot=(0, H90, 0))
def level(x, y, rz=0, z=0.0, length=0.9):
    g = G(x, y, rz, z)
    pbox(g, 0, 0, 0.03, length, 0.04, 0.06, yellow)
    for xx in (-length * 0.3, 0.0): pbox(g, xx, 0, 0.062, 0.07, 0.03, 0.012, green_vial, bevel=0)
def tape(x, y, rz=0):
    g = G(x, y, rz)
    pcyl(g, 0, 0, 0.022, 0.05, 0.045, yellow); pbox(g, 0.05, 0, 0.004, 0.25, 0.022, 0.003, yellow, bevel=0); pcyl(g, 0, 0, 0.047, 0.03, 0.006, rubber)
def mortar_tub(x, y):
    g = G(x, y); pcyl(g, 0, 0, 0.11, 0.36, 0.22, rubber, r2=0.42); pcyl(g, 0, 0, 0.19, 0.4, 0.02, mortar)
def cube_mould(x, y, rz=0):
    g = G(x, y, rz); a_ = 0.3
    for (xx, yy, w, d) in ((0, a_ / 2, a_, 0.012), (0, -a_ / 2, a_, 0.012), (a_ / 2, 0, 0.012, a_), (-a_ / 2, 0, 0.012, a_)): pbox(g, xx, yy, a_ / 2, w, d, a_, steel, bevel=0.002)
    pbox(g, 0, 0, 0.006, a_ + 0.06, a_ + 0.06, 0.012, steel)
def rod(x, y, rz=0, length=0.6, m=None):
    g = G(x, y, rz); pcyl(g, 0, 0, 0.012, 0.008, length, m or steel, rot=(0, H90, 0))
def jug(x, y, f=0.6):
    g = G(x, y); pcyl(g, 0, 0, 0.13, 0.09, 0.26, glass); pcyl(g, 0, 0, 0.13 * f + 0.005, 0.082, 0.26 * f, liquid)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.06, minor_radius=0.01, location=(0.1, 0, 0.14), rotation=(H90, 0, 0)); o = bpy.context.object; o.data.materials.append(glass); put(g, o)
def clipboard(x, y, rz=0):
    g = G(x, y, rz); pbox(g, 0, 0, 0.006, 0.24, 0.33, 0.012, wood); pbox(g, 0, -0.01, 0.014, 0.21, 0.28, 0.003, white, bevel=0); pbox(g, 0, 0.15, 0.02, 0.08, 0.03, 0.012, steel)
def sprayer(x, y, rz=0):
    g = G(x, y, rz); pcyl(g, 0, 0, 0.25, 0.11, 0.5, yellow); pcyl(g, 0, 0, 0.55, 0.03, 0.12, rubber); pcyl(g, 0, 0, 0.62, 0.06, 0.03, rubber)
    pcyl(g, 0.3, 0, 0.03, 0.01, 0.55, steel, rot=(0, H90, 0))
def ties(x, y, rz=0, n=4):
    g = G(x, y, rz)
    for k in range(n):
        pcyl(g, 0, k * 0.07, 0.012, 0.009, 0.7, steel, rot=(0, H90, 0))
        for xx in (-0.3, 0.3): pcyl(g, xx, k * 0.07, 0.025, 0.035, 0.03, yellow, rot=(0, H90, 0), v=6)
def mesh_sheet(x, y, rz=0, z=0.0, w=1.0, n=10, rx=0.0, m=None, th=0.012):
    g = G(x, y, rz, z, rx=rx)
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=n, y_subdivisions=n, size=w, location=(0, 0, 0)); o = bpy.context.object
    wf = o.modifiers.new('wf', 'WIREFRAME'); wf.thickness = th; o.data.materials.append(m or basalt); put(g, o)
def mesh_roll(x, y, rz=0):
    g = G(x, y, rz)
    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=0.17, depth=1.0, location=(0, 0, 0.17), rotation=(0, H90, 0)); o = bpy.context.object
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.subdivide(number_cuts=10); bpy.ops.object.mode_set(mode='OBJECT')
    wf = o.modifiers.new('wf', 'WIREFRAME'); wf.thickness = 0.01; o.data.materials.append(basalt); put(g, o)

# ------------------------------------------------------------------ one set per product (the hero floats above BASE_H)
def set_premix():          # ENERMIX / TERRAMIX applications (corporate presentation): boundary walls, partition walls,
                           # floor screed, precast elements, decorative precast
    box(0, 0, 1.6, 1.2, 0.42, smooth)
    # precast boundary wall: posts with slotted panels, two bays
    for k in range(3): box(-1.9 - k * 0.0, -1.0 - k * 1.55, 0.2, 0.2, 1.85, concrete, rz=0)
    for k in range(2):
        for r in range(3): box(-1.9, -1.0 - 0.775 - k * 1.55, 0.07, 1.36, 0.56, concrete_dk if r % 2 else concrete, z=0.04 + r * 0.6)
    # partition wall cast in one pour, services cast in (no chasing, no plaster)
    box(2.3, -1.9, 1.9, 0.12, 2.5, smooth, rz=-14)
    for (dx, dz) in ((-0.45, 1.1), (0.35, 1.1), (0.35, 0.35)):
        box(2.3 + dx * math.cos(math.radians(-14)), -1.9 + dx * math.sin(math.radians(-14)) + 0.065, 0.09, 0.012, 0.09, white, z=dz, rz=-14, bevel=0.002)
    # decorative precast lattice screen
    mesh_sheet(3.75, -0.9, rz=-30, z=0.75, w=1.4, n=7, rx=90, m=smooth, th=0.07)
    # floor screed being laid: slab, straightedge, float
    box(-1.3, 1.05, 1.8, 1.1, 0.07, mortar, rz=8, bevel=0.004)
    box(-1.3, 1.05, 2.1, 0.05, 0.1, steel, z=0.07, rz=-6)
    g = G(-0.55, 1.55, 20); pbox(g, 0, 0, 0.01, 0.42, 0.12, 0.012, steel); pcyl(g, 0, 0, 0.06, 0.018, 0.18, wood, rot=(0, H90, 0))
    bucket(1.25, 0.85); bucket(1.55, 1.25, fill=concrete); trowel(0.55, 1.65, rz=-25); level(2.4, 0.9, rz=-60)
    tape(0.05, 1.8, rz=30); helmet(2.6, 1.55, rz=40); safety_cone(-3.9, 0.2); safety_cone(3.9, 0.9, s=0.9)
    return 0.42
def set_rtarium():          # rtarium.com: basalt rock -> filament -> woven 3D mesh (3/6/10/15 mm);
                           # applications: facade & cladding, advanced flooring, wall panels
    box(0, 0, 1.5, 1.0, 0.34, concrete_dk)
    # applications behind: facade cladding / wall panels standing like gallery columns
    for (x, y, w, h, rz, m) in [(-2.3, -1.4, 1.1, 2.5, 18, smooth), (-3.4, -2.7, 1.2, 3.1, 8, concrete),
                                (2.2, -1.3, 1.0, 2.1, -20, smooth), (3.4, -2.6, 1.3, 2.9, -10, concrete)]:
        box(x, y, w, 0.05, h, m, rz=rz, bevel=0.006); box(x, y, w, 0.053, 0.03, yellow, z=h * 0.12, rz=rz, bevel=0)
    # advanced flooring: a slab cut open to show the mesh inside
    box(1.75, 0.45, 1.2, 0.8, 0.05, mortar, rz=-16); mesh_sheet(1.75, 0.45, rz=-16, z=0.055, w=0.78, n=8)
    box(1.75 + 0.22, 0.45 - 0.06, 0.75, 0.8, 0.05, mortar, z=0.07, rz=-16)
    # the material story, front left to right: basalt rock, yarn spools, the four mesh thicknesses
    for (x, y, r) in ((-2.2, 0.9, 0.24), (-1.85, 1.25, 0.15), (-2.55, 1.3, 0.12)):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4, radius=r, location=(x, y, r * 0.6)); o = bpy.context.object
        tx = bpy.data.textures.new('rock', 'VORONOI'); d_ = o.modifiers.new('d', 'DISPLACE'); d_.texture = tx; d_.strength = r * 0.35
        o.scale = (1.2, 0.9, 0.75); o.data.materials.append(basalt); bpy.ops.object.shade_flat()
    yarn = mat('Basalt yarn', srgb('#5b4a3d'), metal=0.3, rough=0.4)
    yt = os.path.join(STAGE, 'tex', 'yarn_basecolor.png')
    if os.path.exists(yt):
        t_ = yarn.node_tree; im_ = t_.nodes.new('ShaderNodeTexImage'); im_.image = bpy.data.images.load(yt)
        t_.links.new(im_.outputs['Color'], t_.nodes['Principled BSDF'].inputs['Base Color'])
    for k, (x, y) in enumerate(((-1.25, 1.0), (-0.95, 1.25), (-1.35, 1.45))):
        cyl(x, y, 0.11, 0.3, yarn, z=0, v=48); cyl(x, y, 0.13, 0.015, ink, z=0.0); cyl(x, y, 0.13, 0.015, ink, z=0.29)
    tray = box(0.55, 1.35, 1.7, 0.42, 0.04, ink, rz=-6)
    for k, t in enumerate((3, 6, 10, 15)):
        x = 0.0 + k * 0.4; y = 1.35 - (x - 0.55) * math.tan(math.radians(-6)) * 0 ; gap = t * 0.006
        mesh_sheet(x, y, rz=-6, z=0.05, w=0.3, n=6); mesh_sheet(x, y, rz=-6, z=0.05 + gap, w=0.3, n=6)
        bpy.ops.object.text_add(location=(x - 0.07, y + 0.17, 0.042)); tobj = bpy.context.object; tobj.data.body = f'{t} mm'
        tobj.data.size = 0.065; tobj.data.materials.append(white); tobj.rotation_euler = (0, 0, math.radians(-6))
    level(0.2, 1.9, rz=6); tape(-0.4, 1.85, rz=40); helmet(1.25, 1.85, rz=-30)
    safety_cone(3.9, -0.4); safety_cone(-3.9, 0.0, s=0.9)
    return 0.34
def set_formwork():         # jetformwork.com: PLASFORM panels and their accessories
    box(-2.5, -1.6, 2.4, 0.15, 2.6, smooth, rz=14); box(-1.4, -2.2, 0.15, 1.2, 2.6, smooth, rz=14)
    box(-2.0, -2.3, 2.6, 1.6, 0.15, smooth, z=2.6, rz=14)   # a slab-wall corner cast with the system
    box(2.3, -1.3, 0.35, 0.35, 2.2, smooth, rz=-10); box(3.1, -2.3, 0.35, 0.35, 3.0, smooth, rz=-10)
    for (x, y, lean) in [(-1.75, -0.5, 10), (2.75, -0.3, -10)]:
        cyl(x, y, 0.035, 2.3, yellow, rot=(math.radians(lean), 0, 0)); cyl(x, y, 0.05, 0.9, steel)
    # 50x50 steel hollow walers, stacked
    box(1.7, 0.6, 1.2, 0.05, 0.05, steel, rz=-12, arr=[(1, 4, 0.04)])
    # the accessories on a display tray, front and centre
    gm_ = mat('Plastic grey', srgb('#3a3f44'), rough=0.45); gr_ = mat('JET green', srgb('#47c13c'), rough=0.4)
    box(0, 1.55, 2.2, 0.62, 0.05, ink, rz=0, bevel=0.01)
    def wing_clamp(x, y):
        g = G(x, y, 0, 0.05); pcyl(g, 0, 0, 0.03, 0.035, 0.06, gm_); pbox(g, 0, 0, 0.05, 0.2, 0.03, 0.03, gm_)
    def pin_wedge(x, y):
        g = G(x, y, 30, 0.05); pcyl(g, 0, 0, 0.015, 0.012, 0.12, gm_, rot=(0, H90, 0)); pbox(g, 0.02, 0.03, 0.012, 0.03, 0.1, 0.02, gm_)
    def taper_cone(x, y):
        g = G(x, y, 0, 0.05); pcyl(g, 0, 0, 0.035, 0.035, 0.07, gm_, r2=0.022)
    def hole_cap(x, y):
        g = G(x, y, 0, 0.05); pcyl(g, 0, 0, 0.006, 0.03, 0.012, gm_)
    def corner(x, y, m):
        g = G(x, y, 20, 0.05); pbox(g, 0, 0, 0.01, 0.22, 0.04, 0.02, m); pbox(g, -0.09, 0.09, 0.01, 0.04, 0.22, 0.02, m)
    def j_bolt(x, y):
        g = G(x, y, -20, 0.05); pcyl(g, 0, 0, 0.012, 0.01, 0.3, steel, rot=(0, H90, 0))
        bpy.ops.mesh.primitive_torus_add(major_radius=0.035, minor_radius=0.01, location=(0.15, 0.035, 0.012)); o = bpy.context.object; o.data.materials.append(steel); put(g, o)
    for k in range(3): wing_clamp(-0.85 + k * 0.0, 1.38 + k * 0.13)
    for k in range(3): pin_wedge(-0.5, 1.38 + k * 0.13)
    for k in range(4): taper_cone(-0.15 + (k % 2) * 0.1, 1.42 + (k // 2) * 0.16)
    for k in range(4): hole_cap(0.2 + (k % 2) * 0.09, 1.42 + (k // 2) * 0.16)
    corner(0.55, 1.5, gr_); corner(0.75, 1.62, gm_); j_bolt(0.95, 1.45)
    sprayer(2.9, 0.4, rz=200); level(-1.6, 1.0, rz=-30, length=1.2)
    bucket(-2.7, 0.5, fill=concrete); helmet(1.55, 1.75, rz=60); clipboard(-1.25, 1.85, rz=-20)
    safety_cone(-3.9, -0.3); safety_cone(3.9, -1.0, s=0.9)
    return 0.0
def set_h1():               # site concrete: pump line with an elbow, aggregate piles, cast columns
    # bag mixer: pallets of premix bags waiting to go in
    bagm = textured('Bag', srgb('#efede7'), 0.8, var=0.08, scale=5, bump=0.08)
    for (px, py, prz, layers) in ((-2.4, -1.3, 10, 5), (-1.55, -0.1, -6, 3)):
        box(px, py, 1.1, 0.9, 0.12, textured('Pallet', srgb('#7a5a3a'), 0.85), rz=prz)
        for L_i in range(layers):
            for (bx, by) in ((-0.27, -0.21), (0.27, -0.21), (-0.27, 0.21), (0.27, 0.21)):
                c_, s_ = math.cos(math.radians(prz)), math.sin(math.radians(prz))
                box(px + bx * c_ - by * s_, py + bx * s_ + by * c_, 0.52, 0.4, 0.13, bagm, z=0.12 + L_i * 0.135, rz=prz + (L_i % 2) * 90, bevel=0.05)
                box(px + bx * c_ - by * s_, py + bx * s_ + by * c_, 0.53, 0.41, 0.025, yellow, z=0.12 + L_i * 0.135 + 0.02, rz=prz + (L_i % 2) * 90, bevel=0.005)
    # the pump line: pipe sections lying on the floor, yellow couplings at the joints, then a riser going up
    ang = math.radians(-24); dx, dy = math.cos(ang), math.sin(ang); L_, r_ = 1.15, 0.065
    for k in range(3):
        cx, cy_ = 1.35 + dx * k * (L_ + 0.04), 0.7 + dy * k * (L_ + 0.04)
        bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=r_, depth=L_, location=(cx, cy_, r_), rotation=(0, math.radians(90), ang))
        o = bpy.context.object; o.data.materials.append(steel); bpy.ops.object.shade_smooth()
        ex, ey = cx + dx * (L_ / 2 + 0.02), cy_ + dy * (L_ / 2 + 0.02)
        bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=r_ * 1.35, depth=0.1, location=(ex, ey, r_), rotation=(0, math.radians(90), ang))
        o = bpy.context.object; o.data.materials.append(yellow); bpy.ops.object.shade_smooth()
    rx_, ry_ = 1.35 + dx * 3 * (L_ + 0.04), 0.7 + dy * 3 * (L_ + 0.04)
    cyl(rx_, ry_, r_, 2.4, steel)
    for zz in (0.8, 1.6): cyl(rx_, ry_, r_ * 1.35, 0.1, yellow, z=zz)
    cyl(-3.6, -3.3, 0.32, 2.8, concrete); cyl(2.0, -1.7, 0.28, 1.9, concrete)
    # the pour: wheelbarrow, shovels, buckets, hose, the crew's gear
    # the MINI kit (hemisphere-one.com): delivery hose, chemical dosing, slurry collection, site power
    for k in range(5):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.42 - k * 0.012, minor_radius=0.04, location=(-0.9, 1.35, 0.04 + k * 0.075)); o = bpy.context.object
        o.data.materials.append(rubber); bpy.ops.object.shade_smooth()
    blue_ = mat('Dosing can', srgb('#2a62c4'), rough=0.4); red_ = mat('Cap', srgb('#d23a2a'), rough=0.4)
    for (x, y, rz) in ((0.25, 1.45, 8), (0.62, 1.5, -10)):
        box(x, y, 0.28, 0.18, 0.4, blue_, rz=rz, bevel=0.03); cyl(x + 0.07, y, 0.035, 0.05, red_, z=0.4)
    mortar_tub(1.35, 1.05)
    box(-2.6, 0.75, 0.45, 0.25, 0.6, mat('Panel grey', srgb('#c9ccd0'), rough=0.4), rz=20, bevel=0.02)   # power distribution box
    for k in range(3):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.2, minor_radius=0.02, location=(-2.1, 1.25, 0.02 + k * 0.04)); o = bpy.context.object; o.data.materials.append(yellow)
    shovel(2.2, 1.65, rz=200); bucket(1.9, 1.35); helmet(-0.1, 1.95, rz=-20); clipboard(0.9, 1.9, rz=15)
    safety_cone(-3.9, -0.2); safety_cone(3.95, 0.3); safety_cone(3.4, 0.8, s=0.85)
    return 0.0
def set_admix():            # the lab: test cubes, a slump cone, measuring cylinders of admixture
    box(0, 0, 1.4, 1.4, 0.45, smooth)
    for (x, y, z, rz) in [(-1.8, -0.4, 0, 8), (-1.38, -0.32, 0, -6), (-1.6, -0.36, 0.42, 14), (-2.3, -1.4, 0, 30), (1.9, 0.6, 0, -12)]:
        box(x, y, 0.4, 0.4, 0.4, concrete, z=z, rz=rz)
    cyl(1.6, -0.6, 0.3, 0.9, steel, r2=0.15)                       # slump cone
    for (x, y, h, f) in [(2.4, -1.2, 1.5, 0.62), (2.85, -0.75, 1.1, 0.45), (-2.6, -2.2, 1.8, 0.7)]:
        cyl(x, y, 0.17, h, glass, v=48); cyl(x, y, 0.15, h * f, liquid, z=0.02, v=48)
    cyl(-3.8, -3.3, 0.3, 2.6, concrete); cyl(3.7, -3.0, 0.3, 2.9, concrete)
    clc = textured('Foam concrete', srgb('#d4d0c8'), 0.95, var=0.2, scale=80, bump=0.8)
    box(-2.2, 0.35, 0.6, 0.2, 0.25, clc, rz=15, arr=[(0, 2, 0.01), (2, 5, 0.01)])
    # the lab bench: cube moulds, tamping rod, measuring jugs, clipboard
    cube_mould(1.05, 1.1, rz=12); cube_mould(1.45, 1.4, rz=-8); rod(0.4, 1.7, rz=8, length=0.6)
    jug(-1.0, 1.1, f=0.55); jug(-1.3, 1.35, f=0.3); clipboard(-0.3, 1.75, rz=-12); helmet(-2.3, 1.2, rz=35)
    bucket(2.7, 0.9, fill=mortar); trowel(2.2, 1.6, rz=-30); safety_cone(-3.9, -0.4, s=0.9)
    return 0.45

# ------------------------------------------------------------------ the clean sets (--clean): fewer, deliberate pieces
def set_h1_clean():         # the machine on the floor, one pallet of premix bags, the delivery hose
    bagm = textured('Bag', srgb('#efede7'), 0.8, var=0.08, scale=5, bump=0.08)
    px, py, prz, layers = 3.0, -1.1, 8, 4
    box(px, py, 1.1, 0.9, 0.12, textured('Pallet', srgb('#7a5a3a'), 0.85), rz=prz)
    for L_i in range(layers):
        for (bx, by) in ((-0.27, -0.21), (0.27, -0.21), (-0.27, 0.21), (0.27, 0.21)):
            c_, s_ = math.cos(math.radians(prz)), math.sin(math.radians(prz))
            box(px + bx * c_ - by * s_, py + bx * s_ + by * c_, 0.52, 0.4, 0.13, bagm, z=0.12 + L_i * 0.135, rz=prz + (L_i % 2) * 90, bevel=0.05)
            box(px + bx * c_ - by * s_, py + bx * s_ + by * c_, 0.53, 0.41, 0.025, yellow, z=0.12 + L_i * 0.135 + 0.02, rz=prz + (L_i % 2) * 90, bevel=0.005)
    for k in range(5):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.42 - k * 0.012, minor_radius=0.04, location=(-1.1, 1.3, 0.04 + k * 0.075)); o = bpy.context.object
        o.data.materials.append(rubber); bpy.ops.object.shade_smooth()
    return 0.0
def set_formwork_clean():   # the panels, one cast slab-wall piece, the accessories on a tray
    box(-2.6, -1.9, 2.4, 0.15, 2.6, smooth, rz=14); box(-1.5, -2.5, 0.15, 1.2, 2.6, smooth, rz=14)
    box(-2.1, -2.6, 2.6, 1.6, 0.15, smooth, z=2.6, rz=14)
    gm_ = mat('Plastic grey', srgb('#3a3f44'), rough=0.45); gr_ = mat('JET green', srgb('#47c13c'), rough=0.4)
    box(0, 1.55, 2.0, 0.6, 0.05, ink, rz=0, bevel=0.01)
    for k in range(3):
        g = G(-0.75, 1.38 + k * 0.13, 0, 0.05); pcyl(g, 0, 0, 0.03, 0.035, 0.06, gm_); pbox(g, 0, 0, 0.05, 0.2, 0.03, 0.03, gm_)
        g = G(-0.4, 1.38 + k * 0.13, 30, 0.05); pcyl(g, 0, 0, 0.015, 0.012, 0.12, gm_, rot=(0, H90, 0)); pbox(g, 0.02, 0.03, 0.012, 0.03, 0.1, 0.02, gm_)
    for k in range(4):
        g = G(-0.05 + (k % 2) * 0.1, 1.42 + (k // 2) * 0.16, 0, 0.05); pcyl(g, 0, 0, 0.035, 0.035, 0.07, gm_, r2=0.022)
        g = G(0.3 + (k % 2) * 0.09, 1.42 + (k // 2) * 0.16, 0, 0.05); pcyl(g, 0, 0, 0.006, 0.03, 0.012, gm_)
    for (x, y, m) in ((0.62, 1.5, gr_), (0.82, 1.62, gm_)):
        g = G(x, y, 20, 0.05); pbox(g, 0, 0, 0.01, 0.22, 0.04, 0.02, m); pbox(g, -0.09, 0.09, 0.01, 0.04, 0.22, 0.02, m)
    return 0.0
def set_rtarium_clean():    # the mesh on its plinth, two cladding panels, the four thicknesses, the raw basalt
    box(0, 0, 1.5, 1.0, 0.34, concrete_dk)
    for (x, y, w, h, rz, m) in [(-2.4, -1.5, 1.1, 2.6, 16, smooth), (2.3, -1.4, 1.1, 2.4, -18, smooth)]:
        box(x, y, w, 0.05, h, m, rz=rz, bevel=0.006); box(x, y, w, 0.053, 0.03, yellow, z=h * 0.12, rz=rz, bevel=0)
    for (x, y, r) in ((-2.0, 0.9, 0.24), (-1.65, 1.2, 0.15), (-2.35, 1.25, 0.12)):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4, radius=r, location=(x, y, r * 0.6)); o = bpy.context.object
        tx = bpy.data.textures.new('rock', 'VORONOI'); d_ = o.modifiers.new('d', 'DISPLACE'); d_.texture = tx; d_.strength = r * 0.35
        o.scale = (1.2, 0.9, 0.75); o.data.materials.append(basalt); bpy.ops.object.shade_flat()
    box(0.55, 1.35, 1.7, 0.42, 0.04, ink, rz=-6)
    for k, t in enumerate((3, 6, 10, 15)):
        x = k * 0.4; y = 1.35; gap = t * 0.006
        mesh_sheet(x, y, rz=-6, z=0.05, w=0.3, n=6); mesh_sheet(x, y, rz=-6, z=0.05 + gap, w=0.3, n=6)
        bpy.ops.object.text_add(location=(x - 0.07, y + 0.17, 0.042)); tobj = bpy.context.object; tobj.data.body = f'{t} mm'
        tobj.data.size = 0.065; tobj.data.materials.append(white); tobj.rotation_euler = (0, 0, math.radians(-6))
    return 0.34
STAND_H = 0.36
def stands(xs, r=0.56):
    # one mini round stand per item, wider than the item, the item resting on top (not floating over a shared plinth)
    for x in xs:
        cyl(x, 0, r, STAND_H, smooth, v=96)
        cyl(x, 0, r + 0.004, 0.016, yellow, z=STAND_H - 0.05, v=96)
def set_premix_clean():     # each bag on its own stand, a partition wall cast in one pour, the precast lattice
    # no stands: the bags stand on the floor, each on its own
    box(2.4, -1.9, 1.9, 0.12, 2.5, smooth, rz=-14)
    for (dx, dz) in ((-0.45, 1.1), (0.35, 1.1), (0.35, 0.35)):
        box(2.4 + dx * math.cos(math.radians(-14)), -1.9 + dx * math.sin(math.radians(-14)) + 0.065, 0.09, 0.012, 0.09, white, z=dz, rz=-14, bevel=0.002)
    mesh_sheet(-2.9, -1.4, rz=22, z=0.8, w=1.5, n=7, rx=90, m=smooth, th=0.07)
    return 0.0
def set_admix_clean():      # each can on its own stand, and a lab bench: cube moulds, slump cone, measuring cylinders
    # no stands: the cans stand on the floor, each on its own
    bench = G(2.2, -1.3, -14)
    pbox(bench, 0, 0, 0.88, 2.0, 0.7, 0.05, ink, bevel=0.01)
    for (lx, ly) in ((-0.9, -0.3), (0.9, -0.3), (-0.9, 0.3), (0.9, 0.3)): pbox(bench, lx, ly, 0.44, 0.05, 0.05, 0.86, steel, bevel=0)
    for (lx, m_) in ((-0.6, 0), (-0.2, 1)):
        g = G(0, 0, 0, 0.9); g.parent = bench; g.location = (lx, 0.05, 0.9)
        for (xx, yy, w, d) in ((0, 0.15, 0.3, 0.012), (0, -0.15, 0.3, 0.012), (0.15, 0, 0.012, 0.3), (-0.15, 0, 0.012, 0.3)): pbox(g, xx, yy, 0.15, w, d, 0.3, steel, bevel=0.002)
    g = G(0, 0, 0, 0.9); g.parent = bench; g.location = (0.25, 0.0, 0.9); pcyl(g, 0, 0, 0.21, 0.15, 0.42, steel, r2=0.08)
    for (lx, h, f) in ((0.62, 0.5, 0.6), (0.82, 0.36, 0.45)):
        g = G(0, 0, 0, 0.9); g.parent = bench; g.location = (lx, 0.08, 0.9); pcyl(g, 0, 0, h / 2, 0.06, h, glass); pcyl(g, 0, 0, h * f / 2, 0.052, h * f, liquid)
    return 0.0
if args.clean:
    BASE_H = {'premix': set_premix_clean, 'rtarium': set_rtarium_clean, 'formwork': set_formwork_clean, 'h1': set_h1_clean, 'admix': set_admix_clean}[P]()
else:
    BASE_H = {'premix': set_premix, 'rtarium': set_rtarium, 'formwork': set_formwork, 'h1': set_h1, 'admix': set_admix}[P]()

# ------------------------------------------------------------------ the product: imported from the site's own model, floating
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=os.path.join(STAGE, 'models', f'{P}.glb'))
parts = [o for o in bpy.data.objects if o not in before]
root = bpy.data.objects.new('Hero', None); sc.collection.objects.link(root)
if P == 'rtarium':
    for o in parts:
        o.rotation_mode = 'XYZ'; o.rotation_euler = (0, 0, 0)
for o in parts:
    if o.parent is None: o.parent = root
bpy.context.view_layer.update()
def bounds(objs):
    lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    for o in objs:
        if o.type != 'MESH': continue
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
    return lo, hi
# glTF's front (+Z) imports facing -Y (away from the camera): turn 180 degrees so labels and fronts face us
root.rotation_euler = (math.radians(HERO['tilt']), 0, math.radians(HERO['turn'] + 180))
bpy.context.view_layer.update()
lo, hi = bounds(parts); size = max(hi - lo)
root.scale = (HERO['size'] / size,) * 3
bpy.context.view_layer.update()
lo, hi = bounds(parts); c = (lo + hi) / 2
root.location -= Vector((c.x, c.y, lo.z - (BASE_H + HERO['lift'])))
for o in parts:
    if o.type == 'MESH':
        for s in o.material_slots:
            if s.material and s.material.node_tree:
                b = s.material.node_tree.nodes.get('Principled BSDF')
                if b and b.inputs['Roughness'].default_value < 0.25: b.inputs['Roughness'].default_value = 0.25

# ------------------------------------------------------------------ light: warm key, cool rim, a pool on the plinth, haze
def area(name, loc, rot, size, energy, color):
    l = bpy.data.lights.new(name, 'AREA'); l.size = size; l.energy = energy; l.color = color
    o = bpy.data.objects.new(name, l); o.location = loc; o.rotation_euler = [math.radians(v) for v in rot]; sc.collection.objects.link(o)
    return o
area('Key', (2.8, 3.4, 4.4), (52, 0, 140), 2.4, 1000, (1.0, 0.88, 0.74))
area('Rim', (-3.0, -3.0, 4.2), (-55, 0, -35), 2.5, 520, (0.78, 0.86, 1.0))
area('Top', (0, 0.1, 6.0), (0, 0, 0), 1.2, 520, (1.0, 0.92, 0.8))
area('Fill', (-4.5, 5.0, 1.6), (78, 0, -135), 4.0, 60, (1.0, 0.95, 0.9))

w = bpy.data.worlds.new('World'); sc.world = w
try: w.use_nodes = True
except Exception: pass
bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (0.006, 0.005, 0.0045, 1); bg.inputs['Strength'].default_value = 1
# haze: a thin volume box over the stage catches the light (the soft glow in the reference)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -1.0, 3.0)); vol = bpy.context.object; vol.name = 'Haze'
vol.scale = (22, 22, 6.2)
vm = bpy.data.materials.new('Haze')
try: vm.use_nodes = True
except Exception: pass
vn = vm.node_tree.nodes; vn.remove(vn['Principled BSDF'])
pv = vn.new('ShaderNodeVolumePrincipled'); pv.inputs['Density'].default_value = 0.0025; pv.inputs['Color'].default_value = (1, 0.92, 0.82, 1)
vm.node_tree.links.new(pv.outputs[0], vn['Material Output'].inputs['Volume'])
vol.data.materials.append(vm)

# ------------------------------------------------------------------ camera: eye height, product centred, long-ish lens
cam = bpy.data.cameras.new('Cam'); cam.lens = 35; cam.dof.use_dof = True; cam.dof.aperture_fstop = 2.8
co = bpy.data.objects.new('Cam', cam); sc.collection.objects.link(co); sc.camera = co
co.location = (0.0, 8.4, 1.45)
target = Vector((0, -1.0, 1.45))
co.rotation_euler = (target - co.location).to_track_quat('-Z', 'Y').to_euler()
cam.dof.focus_distance = (co.location - Vector((0, 0, BASE_H + HERO['lift'] + 0.6))).length

# the scroll move, after the reference: the product stays centred and turns on its own axis while the camera orbits
# round it (about 60 degrees, moving in), so the curved screen and the set revolve behind it; the screen plays footage
VIDEO = {'h1': ('s3', 9.8), 'formwork': ('s3', 19.5), 'premix': ('s3', 14.2), 'admix': ('s3', 2.5)}
if args.frames:
    N = args.frames
    lo_, hi_ = bounds(parts); hc = (lo_ + hi_) / 2
    # spin the product about its own centre: a pivot under it, the product parented to it
    spin = bpy.data.objects.new('Spin', None); sc.collection.objects.link(spin); spin.location = (hc.x, hc.y, 0)
    bpy.context.view_layer.update()
    mw = root.matrix_world.copy(); root.parent = spin; root.matrix_world = mw
    aim = bpy.data.objects.new('Aim', None); sc.collection.objects.link(aim); aim.location = hc
    tc = co.constraints.new('TRACK_TO'); tc.target = aim; tc.track_axis = 'TRACK_NEGATIVE_Z'; tc.up_axis = 'UP_Y'
    cam.dof.focus_object = aim
    sc.frame_start, sc.frame_end = 1, N
    for k in list(range(1, N, 6)) + [N]:
        t = (k - 1) / (N - 1); e = t * t * (3 - 2 * t)
        r_end = max(5.6, HERO['size'] * 2.5)   # end distance scales with the product, so it never overfills the frame
        az = math.radians(-32 + 64 * e); r = 9.6 + (r_end - 9.6) * e; z = 2.5 + (max(1.4, hc.z + 0.6) - 2.5) * e
        sc.frame_set(k)
        co.location = (hc.x + r * math.sin(az), hc.y + r * math.cos(az), z); co.keyframe_insert('location', frame=k)
        cam.lens = 33 + 9 * e; cam.keyframe_insert('lens', frame=k)
        spin.rotation_euler.z = math.radians(-50 + 100 * e); spin.keyframe_insert('rotation_euler', index=2, frame=k)
    # the screen: the film footage plays (3 s for the move); RTARIUM's render pans slowly instead
    if P in VIDEO:
        film, t0 = VIDEO[P]
        mov = bpy.data.images.load(os.path.join(ROOT, 'public', 'films', f'{film}-1080.mp4')); mov.source = 'MOVIE'
        img.image = mov; iu = img.image_user
        iu.frame_start = 1; iu.frame_offset = int(t0 * 30); iu.frame_duration = N; iu.use_auto_refresh = True
    else:
        loc = mp.inputs['Location']
        for k, dx in ((1, 0.06), (N, -0.06)):
            sc.frame_set(k); loc.default_value[0] = (0.5 - 0.5 * arc_len / span) + dx; loc.keyframe_insert('default_value', frame=k)

# ------------------------------------------------------------------ render
sc.render.engine = 'CYCLES'
cy = sc.cycles
cy.samples = args.spp; cy.use_denoising = True; cy.max_bounces = 8; cy.volume_bounces = 1; cy.volume_step_rate = 4
if not args.cpu:
    try:
        pr = bpy.context.preferences.addons['cycles'].preferences
        pr.compute_device_type = 'CUDA'; pr.get_devices()
        for d in pr.devices: d.use = True
        cy.device = 'GPU'
    except Exception as e:
        print('GPU unavailable, rendering on CPU:', e)
sc.render.resolution_x, sc.render.resolution_y = args.w, args.h
sc.view_settings.view_transform = 'AgX'
try: sc.view_settings.look = 'AgX - Medium High Contrast'
except Exception: pass
sc.render.image_settings.file_format = 'PNG'
sc.render.filepath = os.path.abspath(args.out or os.path.join(STAGE, 'stills', f'{P}.png'))
if args.save: bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args.save))
if args.frames:
    sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 88
    sc.render.filepath = os.path.join(os.path.abspath(args.fdir or os.path.join(STAGE, 'seq', P)), 'f_')
    bpy.ops.render.render(animation=True)
    print('WROTE SEQ', sc.render.filepath)
else:
    bpy.ops.render.render(write_still=True)
    print('WROTE', sc.render.filepath)
