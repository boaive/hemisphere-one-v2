"""
Promotional screen films for the showcase gallery (one per product, Cartier-like: slow, material, atmospheric).
Each is a seamless loop rendered with EEVEE at the curved screen's proportions (3:1).

  blender -b -P tools/stage/screens.py -- --film h1 [--w 1920 --h 640 --frames 300] [--stills]

  h1        inside the mixing drum: yellow spiral blades turning through concrete, warm light from the opening
  formwork  a long wall of JET-green panels gliding sideways under a raking light
  premix    a curtain of dry mix pouring in slow motion, lit from the side, settling into a pile
  admix     macro of fresh concrete with blue admixture swirling through it, drops landing in rings

Frames go to renders/stage/screens_film/<film>/ (or stills: renders/stage/screens_film/<film>_still_*.png).
"""
import argparse, math, os, sys
import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'renders', 'stage', 'screens_film')
a = argparse.ArgumentParser()
a.add_argument('--film', default='h1')
a.add_argument('--w', type=int, default=1920)
a.add_argument('--h', type=int, default=640)
a.add_argument('--frames', type=int, default=300)
a.add_argument('--stills', action='store_true')
a.add_argument('--debug', action='store_true')
a.add_argument('--clean', action='store_true')   # pattern only: no figure, floor or haze; the camera fills the frame with the wall   # wide view from outside, no depth of field, scene report
args = a.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
N = args.frames
TAU = math.tau
WARM = 0
TAIL = 30   # extra frames rendered for the crossfaded loop (work animations don't divide the loop evenly)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.frame_start, sc.frame_end = 1, N
sc.render.fps = 30

def srgb(hx):
    hx = hx.lstrip('#'); c = [int(hx[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

def mat(name, color, metal=0.0, rough=0.5, emit=None, strength=0.0, coat=0.0):
    m = bpy.data.materials.new(name)
    try: m.use_nodes = True
    except Exception: pass
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    if coat: b.inputs['Coat Weight'].default_value = coat
    if emit: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = strength
    return m

def loop_noise(m, scale, detail, radius, into, low=(0, 0, 0), high=(1, 1, 1), kind='color'):
    """a noise texture whose offset travels round a circle once per loop, so frame N matches frame 1"""
    nt = m.node_tree
    tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = scale; nz.inputs['Detail'].default_value = detail
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
    loc = mp.inputs['Location']
    for f in range(1, N + 2, max(1, N // 24)):
        t = (f - 1) / N
        loc.default_value = (radius * math.cos(TAU * t), radius * math.sin(TAU * t), 0); loc.keyframe_insert('default_value', frame=f)
    return nz

def world(color=(0.0, 0.0, 0.0), strength=1.0):
    w = bpy.data.worlds.new('W'); sc.world = w
    try: w.use_nodes = True
    except Exception: pass
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (*color, 1); w.node_tree.nodes['Background'].inputs['Strength'].default_value = strength

def light(kind, loc, rot, energy, color=(1, 1, 1), size=1.0, spot=None, aim=None):
    l = bpy.data.lights.new(kind, kind); l.energy = energy; l.color = color
    if kind == 'AREA': l.size = size
    if kind == 'SPOT' and spot: l.spot_size = math.radians(spot); l.spot_blend = 0.6
    o = bpy.data.objects.new(kind, l); o.location = loc; sc.collection.objects.link(o)
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler() if aim else [math.radians(v) for v in rot]
    return o

def camera(loc, target, lens=35, fstop=None, focus=None):
    c = bpy.data.cameras.new('C'); c.lens = lens
    o = bpy.data.objects.new('C', c); o.location = loc; sc.collection.objects.link(o); sc.camera = o
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    if fstop: c.dof.use_dof = True; c.dof.aperture_fstop = fstop; c.dof.focus_distance = focus or (Vector(target) - Vector(loc)).length
    return o

def cyclic(o, path, index=-1):
    """make an object's keyed channel repeat (fcurve cycles), so a one-period key pair loops forever"""
    ad = o.animation_data
    if not ad or not ad.action: return
    try:
        curves = ad.action.fcurves
    except AttributeError:   # Blender 5 slotted actions
        curves = [fc for layer in ad.action.layers for strip in layer.strips for cb in strip.channelbags for fc in cb.fcurves]
    for fc in curves:
        if (not path or fc.data_path == path) and (index < 0 or fc.array_index == index):
            for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'
            fc.modifiers.new('CYCLES')


# ------------------------------------------------------------------ the cinematic set shared by every film
HUMANS = os.path.join(ROOT, 'public', 'models', 'humans')
WALL_Y, WALL_W, WALL_H, WALL_Z0 = 3.2, 13.0, 4.4, 0.25

def backdrop():
    """the giant pattern wall at the back (vertical plane, object coords centred on it)"""
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 0), rotation=(math.radians(90), 0, 0))
    p = bpy.context.object; p.scale = (WALL_W, WALL_H, 1); bpy.ops.object.transform_apply(scale=True, rotation=True)
    p.location = (0, WALL_Y, WALL_Z0 + WALL_H / 2)
    return p

def cinematic(figure, action_frames=None, fig_x=-1.1, fig_turn=200, beam=(1.0, 0.9, 0.78)):
    if args.clean: return None
    """black mirror floor, haze, a back light making shafts and a rim, and one worker as a silhouette"""
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0)); fl = bpy.context.object
    fl.data.materials.append(mat('Black mirror floor', (0.01, 0.01, 0.01), rough=0.12, coat=1.0))
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 3)); hz = bpy.context.object; hz.scale = (26, 16, 6)
    vm = bpy.data.materials.new('Haze')
    try: vm.use_nodes = True
    except Exception: pass
    vm.node_tree.nodes.remove(vm.node_tree.nodes['Principled BSDF'])
    pv = vm.node_tree.nodes.new('ShaderNodeVolumePrincipled'); pv.inputs['Density'].default_value = 0.035
    vm.node_tree.links.new(pv.outputs[0], vm.node_tree.nodes['Material Output'].inputs['Volume']); hz.data.materials.append(vm)
    light('SPOT', (fig_x + 1.2, WALL_Y - 0.6, 4.4), (0, 0, 0), 2600, beam, spot=38, aim=(fig_x, 0, 1.0))   # shafts + rim
    light('AREA', (0, -6, 3.5), (0, 0, 0), 25, (0.75, 0.82, 1.0), size=6, aim=(0, 0, 1))                    # a breath of fill
    if figure:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(HUMANS, f'{figure}.glb'))
        new = [o for o in bpy.data.objects if o not in before]
        black = mat('Silhouette', (0.004, 0.004, 0.004), rough=0.55)
        root = bpy.data.objects.new('Figure', None); sc.collection.objects.link(root)
        for o in new:
            if o.parent is None: o.parent = root
            if o.type == 'MESH':
                for i in range(len(o.material_slots)): o.material_slots[i].material = black
            if o.animation_data and o.animation_data.action: cyclic(o, '', -1)
        root.location = (fig_x, 0.0, 0.0); root.rotation_euler.z = math.radians(fig_turn)
    return fl

def cinematic_camera():
    if args.clean:
        # look straight at the wall's centre, orthographic, scaled so the pattern fills any frame shape
        c = bpy.data.cameras.new('C'); c.type = 'ORTHO'
        a_ = args.w / args.h
        c.ortho_scale = (min(WALL_W, WALL_H * a_) if a_ >= 1 else min(WALL_H, WALL_W / a_)) * 0.96
        o = bpy.data.objects.new('C', c); sc.collection.objects.link(o); sc.camera = o
        o.location = (0, WALL_Y - 6, WALL_Z0 + WALL_H / 2); o.rotation_euler = (math.radians(90), 0, 0)
        return o
    camera((0.6, -8.2, 1.25), (0, WALL_Y, 1.75), lens=34, fstop=4.0, focus=8.2)

# ------------------------------------------------------------------ the films
def keyed(sock, v0, v1):
    """key a socket linearly from v0 (frame 1) to v1 (frame N+1)"""
    sock.default_value = v0; sock.keyframe_insert('default_value', frame=1)
    sock.default_value = v1; sock.keyframe_insert('default_value', frame=N + 1)

def screen_plane(w=6.0, h=2.0):
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 0), rotation=(math.radians(90), 0, 0))
    p = bpy.context.object; p.scale = (w, h, 1); bpy.ops.object.transform_apply(scale=True, rotation=True)
    return p

def film_h1():
    # "Mix": concrete turning in a slow vortex; thin yellow spiral lines sweep round like the mixer's blades
    world((0, 0, 0))
    p = backdrop(); m = bpy.data.materials.new('Vortex')
    try: m.use_nodes = True
    except Exception: pass
    nt = m.node_tree; L = nt.links; b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = 0.5; b.inputs['Coat Weight'].default_value = 0.0   # no hard light reflection
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sep.inputs['Vector'])
    comb = nt.nodes.new('ShaderNodeCombineXYZ'); L.new(sep.outputs['X'], comb.inputs['X']); L.new(sep.outputs['Z'], comb.inputs['Y'])
    r = nt.nodes.new('ShaderNodeVectorMath'); r.operation = 'LENGTH'; L.new(comb.outputs['Vector'], r.inputs[0])
    # twist: rotate the coordinates by phase + 1.6 * radius (the vortex); one full turn of phase per loop
    tw = nt.nodes.new('ShaderNodeMath'); tw.operation = 'MULTIPLY_ADD'; tw.inputs[1].default_value = 0.7
    L.new(r.outputs['Value'], tw.inputs[0]); keyed(tw.inputs[2], 0.0, -TAU)
    rot = nt.nodes.new('ShaderNodeVectorRotate'); rot.rotation_type = 'Z_AXIS'
    L.new(comb.outputs['Vector'], rot.inputs['Vector']); L.new(tw.outputs['Value'], rot.inputs['Angle'])
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.1; nz.inputs['Detail'].default_value = 9; nz.inputs['Distortion'].default_value = 1.5
    L.new(rot.outputs['Vector'], nz.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB'); L.new(nz.outputs['Fac'], ramp.inputs['Fac'])
    ramp.color_ramp.elements[0].color = (0.06, 0.058, 0.055, 1); ramp.color_ramp.elements[1].color = (0.5, 0.48, 0.45, 1)
    ramp.color_ramp.elements[0].position = 0.3; ramp.color_ramp.elements[1].position = 0.75
    L.new(ramp.outputs['Color'], b.inputs['Base Color'])
    bm = nt.nodes.new('ShaderNodeBump'); bm.inputs['Strength'].default_value = 0.35; L.new(nz.outputs['Fac'], bm.inputs['Height']); L.new(bm.outputs['Normal'], b.inputs['Normal'])
    # the blades: two thin spiral lines, sin(2*theta + 5*r - phase)
    th = nt.nodes.new('ShaderNodeMath'); th.operation = 'ARCTAN2'; L.new(sep.outputs['Z'], th.inputs[0]); L.new(sep.outputs['X'], th.inputs[1])
    a2 = nt.nodes.new('ShaderNodeMath'); a2.operation = 'MULTIPLY'; a2.inputs[1].default_value = 2.0; L.new(th.outputs['Value'], a2.inputs[0])
    r5 = nt.nodes.new('ShaderNodeMath'); r5.operation = 'MULTIPLY_ADD'; r5.inputs[1].default_value = 2.2
    L.new(r.outputs['Value'], r5.inputs[0]); L.new(a2.outputs['Value'], r5.inputs[2])
    ph = nt.nodes.new('ShaderNodeMath'); ph.operation = 'SUBTRACT'; L.new(r5.outputs['Value'], ph.inputs[0]); keyed(ph.inputs[1], 0.0, TAU)
    sn = nt.nodes.new('ShaderNodeMath'); sn.operation = 'SINE'; L.new(ph.outputs['Value'], sn.inputs[0])
    ln = nt.nodes.new('ShaderNodeMapRange'); ln.inputs['From Min'].default_value = 0.93; ln.inputs['From Max'].default_value = 0.995
    L.new(sn.outputs['Value'], ln.inputs['Value'])
    fade = nt.nodes.new('ShaderNodeMapRange'); fade.inputs['From Min'].default_value = 0.4; fade.inputs['From Max'].default_value = 3.5
    fade.inputs['To Min'].default_value = 0.0; fade.inputs['To Max'].default_value = 1.0; L.new(r.outputs['Value'], fade.inputs['Value'])
    lm = nt.nodes.new('ShaderNodeMath'); lm.operation = 'MULTIPLY'; L.new(ln.outputs['Result'], lm.inputs[0]); L.new(fade.outputs['Result'], lm.inputs[1])
    b.inputs['Emission Color'].default_value = (*srgb('#fcd301'), 1)
    es = nt.nodes.new('ShaderNodeMath'); es.operation = 'MULTIPLY'; es.inputs[1].default_value = 3.0; L.new(lm.outputs['Value'], es.inputs[0])
    L.new(es.outputs['Value'], b.inputs['Emission Strength'])
    p.data.materials.append(m)
    light('AREA', (3.5, WALL_Y - 3, 4.5), (0, 0, 0), 700, (1.0, 0.86, 0.68), size=4, aim=(0, WALL_Y, 2.4))   # lights the wall only
    cinematic('builder', fig_x=-1.3, fig_turn=205)
    cinematic_camera()

def film_formwork():
    # a long wall of green JET panels gliding sideways; a raking light sweeps across once per loop
    world((0.004, 0.006, 0.005))
    green = mat('JET green', srgb('#47c13c'), rough=0.42, coat=0.2)
    rib = mat('JET rib', srgb('#3aa632'), rough=0.5)
    W, H = 0.6, 1.2
    row = bpy.data.objects.new('Row', None); sc.collection.objects.link(row)
    cols, rows = 30, 4
    row.location = (0, WALL_Y, WALL_Z0 + rows * (H + 0.012) / 2)
    for i in range(cols):
        for j in range(rows):
            x = (i - cols / 2) * (W + 0.012); z = (j - rows / 2 + 0.5) * (H + 0.012)
            bpy.ops.mesh.primitive_cube_add(size=1, location=(x, 0, z)); p = bpy.context.object
            p.scale = (W, 0.06, H); bpy.ops.object.transform_apply(scale=True)
            bv = p.modifiers.new('b', 'BEVEL'); bv.width = 0.008; bv.segments = 2
            p.data.materials.append(green); p.parent = row
            for k in range(1, 4):   # stiffening ribs on the face, like the panel's back grid
                bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -0.045, z - H / 2 + k * H / 4)); r = bpy.context.object
                r.scale = (W * 0.92, 0.03, 0.025); bpy.ops.object.transform_apply(scale=True); r.data.materials.append(rib); r.parent = row
            for sx in (-1, 1):
                bpy.ops.mesh.primitive_cube_add(size=1, location=(x + sx * W * 0.3, -0.045, z)); r = bpy.context.object
                r.scale = (0.025, 0.03, H * 0.92); bpy.ops.object.transform_apply(scale=True); r.data.materials.append(rib); r.parent = row
    # glide by exactly two panels per loop: seamless
    row.location.x = 0; row.keyframe_insert('location', index=0, frame=1)   # (y and z set above stay put)
    row.location.x = -2 * (W + 0.012); row.keyframe_insert('location', index=0, frame=N + 1)
    cyclic(row, 'location', 0)
    key = light('SPOT', (0, WALL_Y - 5.5, 2.6), (0, 0, 0), 1200, (1.0, 0.93, 0.82), spot=40, aim=(0, WALL_Y, 2.2))
    if args.clean:
        # (2026-12-03) the whole wall lit for the wide screen: an even soft fill under the sweeping key, a wider key cone
        key.data.spot_size = math.radians(95); key.data.energy = 1300
        light('AREA', (0, WALL_Y - 7, 2.4), (0, 0, 0), 380, (0.95, 1.0, 0.95), size=16, aim=(0, WALL_Y, 2.4))
    sweep = bpy.data.objects.new('Sweep', None); sc.collection.objects.link(sweep); key.parent = sweep
    sweep.rotation_euler.z = math.radians(-28); sweep.keyframe_insert('rotation_euler', index=2, frame=1)
    sweep.rotation_euler.z = math.radians(28); sweep.keyframe_insert('rotation_euler', index=2, frame=N // 2 + 1)
    sweep.rotation_euler.z = math.radians(-28); sweep.keyframe_insert('rotation_euler', index=2, frame=N + 1)
    cinematic('worker_shutter', fig_x=-1.6, fig_turn=190, beam=(0.85, 1.0, 0.8))
    cinematic_camera()

def film_premix():
    # "Flow": a curtain of fine dry mix falling in raking warm light (streaks drift down; the loop is crossfaded)
    world((0, 0, 0))
    p = backdrop(); m = bpy.data.materials.new('Curtain')
    try: m.use_nodes = True
    except Exception: pass
    nt = m.node_tree; L = nt.links; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission')
    tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (34, 1, 1.4)
    L.new(tc.outputs['Object'], mp.inputs['Vector'])
    keyed(mp.inputs['Location'], (0, 0, 0), (0, 0, 3.0))    # downward drift
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.0; nz.inputs['Detail'].default_value = 12; nz.inputs['Roughness'].default_value = 0.7
    L.new(mp.outputs['Vector'], nz.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB'); L.new(nz.outputs['Fac'], ramp.inputs['Fac'])
    ramp.color_ramp.elements[0].position = 0.42; ramp.color_ramp.elements[1].position = 0.72
    ramp.color_ramp.elements[0].color = (0, 0, 0, 1); ramp.color_ramp.elements[1].color = (*srgb('#efe6d6'), 1)
    # the side light: brighter on the right, falling away to the left; a soft fade top and bottom
    sep = nt.nodes.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sep.inputs['Vector'])
    lx = nt.nodes.new('ShaderNodeMapRange'); lx.inputs['From Min'].default_value = -6.5; lx.inputs['From Max'].default_value = 6.5
    # (2026-12-03) brighter across the whole width for the wide screen; still lit harder from the right
    lx.inputs['To Min'].default_value = 0.55; lx.inputs['To Max'].default_value = 1.7; L.new(sep.outputs['X'], lx.inputs['Value'])
    vz = nt.nodes.new('ShaderNodeMath'); vz.operation = 'ABSOLUTE'; L.new(sep.outputs['Z'], vz.inputs[0])
    lz = nt.nodes.new('ShaderNodeMapRange'); lz.inputs['From Min'].default_value = 1.4; lz.inputs['From Max'].default_value = 2.2
    lz.inputs['To Min'].default_value = 1.0; lz.inputs['To Max'].default_value = 0.0; L.new(vz.outputs['Value'], lz.inputs['Value'])
    k = nt.nodes.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; L.new(lx.outputs['Result'], k.inputs[0]); L.new(lz.outputs['Result'], k.inputs[1])
    L.new(ramp.outputs['Color'], em.inputs['Color']); L.new(k.outputs['Value'], em.inputs['Strength'])
    L.new(em.outputs['Emission'], out.inputs['Surface'])
    p.data.materials.append(m)
    cinematic('worker_plaster', fig_x=1.4, fig_turn=160)
    cinematic_camera()

def film_admix():
    # "Chemistry": a glowing wall of wet concrete with blue admixture flowing through it in marbled streaks;
    # the wall lights itself (no front light), so the builder in front stays a true silhouette
    world((0, 0, 0))
    p = backdrop(); m = bpy.data.materials.new('Marbled concrete')
    try: m.use_nodes = True
    except Exception: pass
    nt = m.node_tree; L = nt.links; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    # marbled flow: wave bands warped by noise; the coordinates turn once round the wall's centre per loop (seamless)
    rot = nt.nodes.new('ShaderNodeVectorRotate'); rot.rotation_type = 'Y_AXIS'
    L.new(tc.outputs['Object'], rot.inputs['Vector']); keyed(rot.inputs['Angle'], 0.0, TAU / 6)
    wv = nt.nodes.new('ShaderNodeTexWave'); wv.wave_type = 'BANDS'; wv.bands_direction = 'DIAGONAL'
    wv.inputs['Scale'].default_value = 0.45; wv.inputs['Distortion'].default_value = 9.0
    wv.inputs['Detail'].default_value = 4.0; wv.inputs['Detail Scale'].default_value = 1.4; wv.inputs['Detail Roughness'].default_value = 0.45
    keyed(wv.inputs['Phase Offset'], 0.0, TAU)
    L.new(rot.outputs['Vector'], wv.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB'); L.new(wv.outputs['Fac'], ramp.inputs['Fac'])
    # mostly concrete grey; the admixture is thin blue veins running through it
    cr = ramp.color_ramp; cr.interpolation = 'EASE'
    cr.elements[0].position = 0.0; cr.elements[0].color = (0.07, 0.068, 0.065, 1)
    cr.elements[1].position = 0.55; cr.elements[1].color = (0.30, 0.29, 0.275, 1)
    for pos, col in ((0.8, (0.34, 0.33, 0.315)), (0.86, srgb('#2a62c4')), (0.895, srgb('#6f9cff')), (0.94, (0.32, 0.31, 0.3))):
        e_ = cr.elements.new(pos); e_.color = (*col, 1)
    # the wall's own light: brightest behind the figure, falling away to the edges and the top
    sep = nt.nodes.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sep.inputs['Vector'])
    ax = nt.nodes.new('ShaderNodeMath'); ax.operation = 'ABSOLUTE'
    sx = nt.nodes.new('ShaderNodeMath'); sx.operation = 'SUBTRACT'; sx.inputs[1].default_value = -1.2
    L.new(sep.outputs['X'], sx.inputs[0]); L.new(sx.outputs['Value'], ax.inputs[0])
    lx = nt.nodes.new('ShaderNodeMapRange'); lx.inputs['From Min'].default_value = 0.0; lx.inputs['From Max'].default_value = 6.5
    lx.inputs['To Min'].default_value = 1.15; lx.inputs['To Max'].default_value = 0.2; L.new(ax.outputs['Value'], lx.inputs['Value'])
    lz = nt.nodes.new('ShaderNodeMapRange'); lz.inputs['From Min'].default_value = 0.4; lz.inputs['From Max'].default_value = 2.2
    lz.inputs['To Min'].default_value = 1.0; lz.inputs['To Max'].default_value = 0.35; L.new(sep.outputs['Z'], lz.inputs['Value'])
    k = nt.nodes.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; L.new(lx.outputs['Result'], k.inputs[0]); L.new(lz.outputs['Result'], k.inputs[1])
    L.new(ramp.outputs['Color'], em.inputs['Color']); L.new(k.outputs['Value'], em.inputs['Strength'])
    L.new(em.outputs['Emission'], out.inputs['Surface'])
    p.data.materials.append(m)
    cinematic('builder', fig_x=-1.2, fig_turn=200, beam=(0.8, 0.88, 1.0))
    cinematic_camera()

{'h1': film_h1, 'formwork': film_formwork, 'premix': film_premix, 'admix': film_admix}[args.film]()

# ------------------------------------------------------------------ render
for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
    try: sc.render.engine = eng; break
    except TypeError: continue
sc.render.resolution_x, sc.render.resolution_y = args.w, args.h
sc.view_settings.view_transform = 'AgX'
try: sc.view_settings.look = 'AgX - Medium High Contrast'
except Exception: pass
try: sc.eevee.taa_render_samples = 32
except Exception: pass
os.makedirs(OUT, exist_ok=True)
if args.debug:
    for o in sc.objects:
        if o.type == 'MESH' and not o.parent:
            bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
            print('OBJ', o.name, [round(min(v[i] for v in bb), 2) for i in range(3)], [round(max(v[i] for v in bb), 2) for i in range(3)])
    if WARM:
        for g in range(1, WARM + 1): sc.frame_set(g)
        em = [o for o in sc.objects if o.particle_systems][0]
        ev = em.evaluated_get(bpy.context.evaluated_depsgraph_get())
        al = [q for q in ev.particle_systems[0].particles if q.alive_state == 'ALIVE']
        print('ALIVE', len(al), [round(q.location.z, 2) for q in al[:5]])
    c = sc.camera; c.data.dof.use_dof = False; c.data.lens = 24
    c.location = (10, -10, 7); c.rotation_euler = (Vector((0, 0, 0)) - c.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.resolution_x, sc.render.resolution_y = 640, 360
    sc.render.filepath = os.path.join(OUT, f'{args.film}_debug.png'); bpy.ops.render.render(write_still=True)
    sys.exit(0)
if args.stills:
    for k, f in enumerate((1 + WARM, N // 3 + WARM, 2 * N // 3 + WARM)):
        if WARM:
            for g in range(1, f + 1): sc.frame_set(g)   # step the simulation
        sc.frame_set(f); sc.render.filepath = os.path.join(OUT, f'{args.film}_still_{k}.png'); bpy.ops.render.render(write_still=True)
    print('STILLS', args.film)
else:
    d = os.path.join(OUT, args.film); os.makedirs(d, exist_ok=True)
    sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 92
    sc.render.filepath = os.path.join(d, 'f_')
    sc.frame_start, sc.frame_end = 1, N + TAIL
    if WARM:
        for g in range(1, WARM + 1): sc.frame_set(g)
    bpy.ops.render.render(animation=True)
    print('FILM', args.film)
