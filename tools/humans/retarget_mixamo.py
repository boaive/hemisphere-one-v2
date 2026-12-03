"""Put the films' worker (Mixamo Ch17: hard hat, hi-vis vest) on a showcase role, keeping its clips and props.
blender -b --python retarget_mixamo.py -- <role> <character.fbx> [--out <glb>]

The role's GLB (public/models/humans/<role>.glb, built by build_web.py) supplies the clips and the props; Ch17 supplies
the body. Clips are retargeted bone by bone in world rotation: the target's rest is first bent so every bone points
where the source's rest bone points (A-pose vs T-pose), then each frame applies the source's change from its rest.
Props parented to a hand follow the matching Mixamo hand with the same grip; props on Root stay where they stood.
Object, material and clip names are kept, so the site code is unchanged.
"""
import bpy, sys, os, math
from mathutils import Matrix, Vector, Quaternion

argv = sys.argv[sys.argv.index("--") + 1:]
ROLE, FBX = argv[0], argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
SRC = os.path.join(ROOT, "public", "models", "humans", ROLE + ".glb")
OUT = argv[argv.index("--out") + 1] if "--out" in argv else SRC
TEX = 1024
def log(*a): print("[retarget]", *a, flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ------------------------------------------------------------------ source: the role (clips + props)
bpy.ops.import_scene.gltf(filepath=SRC)
S = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
src_objs = set(bpy.data.objects)
fps = scene.render.fps
log("source", S.name, len(S.data.bones), "bones; fps", fps)

# clips: the armature's NLA tracks (glTF import stashes one per animation)
clips = []
ad = S.animation_data
if ad:
    for t in ad.nla_tracks:
        for st in t.strips:
            clips.append((t.name, st.action, getattr(st, 'action_slot', None), st.frame_start, st.frame_end))
    if ad.action and not clips:
        a = ad.action; clips.append((a.name, a, getattr(ad, 'action_slot', None), a.frame_range[0], a.frame_range[1]))
log("clips", [(c[0], c[3], c[4]) for c in clips])

# ------------------------------------------------------------------ target: Ch17
bpy.ops.import_scene.fbx(filepath=FBX)
new = [o for o in bpy.data.objects if o not in src_objs]
scene.render.fps = fps; scene.render.fps_base = 1.0          # the FBX import sets its own rate: keep the clips' own
T = next(o for o in new if o.type == 'ARMATURE')
T.name = ROLE + "_mixamo"
for o in new:                                         # Mixamo's own clip is not wanted
    if o.animation_data: o.animation_data_clear()
bpy.ops.object.select_all(action='DESELECT')
for o in new: o.select_set(True)
bpy.context.view_layer.objects.active = T
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in new:
    if o.type == 'MESH' and 'Eyelash' in o.name: bpy.data.objects.remove(o, do_unlink=True)
body = [o for o in bpy.data.objects if o.type == 'MESH' and o.parent == T]
log("target", T.name, len(T.data.bones), "bones; meshes", [o.name for o in body])

# ------------------------------------------------------------------ bone map (UE-style -> Mixamo)
P = next(b.name.split(':')[0] + ':' for b in T.data.bones if ':' in b.name)
MAP = {'pelvis': 'Hips', 'spine_01': 'Spine', 'spine_02': 'Spine1', 'spine_03': 'Spine2', 'neck_01': 'Neck', 'head': 'Head'}
for s, m in (('l', 'Left'), ('r', 'Right')):
    MAP.update({f'clavicle_{s}': f'{m}Shoulder', f'upperarm_{s}': f'{m}Arm', f'lowerarm_{s}': f'{m}ForeArm', f'hand_{s}': f'{m}Hand',
                f'thigh_{s}': f'{m}UpLeg', f'calf_{s}': f'{m}Leg', f'foot_{s}': f'{m}Foot', f'ball_{s}': f'{m}ToeBase'})
    for f, F in (('thumb', 'Thumb'), ('index', 'Index'), ('middle', 'Middle'), ('ring', 'Ring'), ('pinky', 'Pinky')):
        for k in (1, 2, 3): MAP[f'{f}_0{k}_{s}'] = f'{m}Hand{F}{k}'
MAP = {s: P + t for s, t in MAP.items() if s in S.data.bones and (P + t) in T.data.bones}
missing = [b.name for b in S.data.bones if b.name not in MAP]
log("mapped", len(MAP), "unmapped source bones", missing)

# ------------------------------------------------------------------ rests (armature space == world: both at identity)
assert S.matrix_world == Matrix.Identity(4) or True
SW, TW = S.matrix_world, T.matrix_world
rS = {b.name: (SW @ b.matrix_local).to_quaternion() for b in S.data.bones}
rT = {b.name: (TW @ b.matrix_local).to_quaternion() for b in T.data.bones}
# the target's rest, bent to the source's rest pose. Directions come from joint positions (bone -> its next joint),
# not bone axes: the glTF importer guesses those (a head bone may point at the eyes). Leaf bones follow their parent.
NEXT = {'pelvis': 'spine_01', 'spine_01': 'spine_02', 'spine_02': 'spine_03', 'spine_03': 'neck_01', 'neck_01': 'head'}
for s in ('l', 'r'):
    NEXT.update({f'clavicle_{s}': f'upperarm_{s}', f'upperarm_{s}': f'lowerarm_{s}', f'lowerarm_{s}': f'hand_{s}', f'hand_{s}': f'middle_01_{s}',
                 f'thigh_{s}': f'calf_{s}', f'calf_{s}': f'foot_{s}', f'foot_{s}': f'ball_{s}'})
    for f in ('thumb', 'index', 'middle', 'ring', 'pinky'):
        NEXT[f'{f}_01_{s}'] = f'{f}_02_{s}'; NEXT[f'{f}_02_{s}'] = f'{f}_03_{s}'
headS = {b.name: SW @ b.head_local for b in S.data.bones}
headT = {b.name: TW @ b.head_local for b in T.data.bones}
align, qd = {}, {}
TRUNK = {'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', 'clavicle_l', 'clavicle_r'}
for b in S.data.bones:                                # parents before children (bones are stored in hierarchy order)
    s = b.name
    if s not in MAP: continue
    t, n = MAP[s], NEXT.get(s)
    if s in TRUNK:
        q = Quaternion()                              # the trunk keeps its own rest: the rigs' spines differ in shape, not pose
    elif n in MAP:
        dS = (headS[n] - headS[s]).normalized(); dT = (headT[MAP[n]] - headT[t]).normalized()
        q = dT.rotation_difference(dS)
    else:
        p = b.parent
        while p and p.name not in MAP: p = p.parent
        q = qd.get(p.name, Quaternion()) if p else Quaternion()
    qd[s] = q
    align[t] = q @ rT[t]
hipS = (SW @ S.data.bones['pelvis'].head_local)
hipT = (TW @ T.data.bones[MAP['pelvis']].head_local)
k_hip = hipT.z / max(1e-4, hipS.z)
log("hip heights", round(hipS.z, 3), round(hipT.z, 3))

order = []                                            # parents before children
def walk(b):
    order.append(b)
    for c in b.children: walk(c)
for b in T.data.bones:
    if not b.parent: walk(b)
inv_map = {t: s for s, t in MAP.items()}

def target_world_rots():
    """world rotation of every target bone for the source's current pose"""
    W = {}
    for b in order:
        s = inv_map.get(b.name)
        if s:
            pbS = S.pose.bones[s]
            qS = (SW @ pbS.matrix).to_quaternion()
            W[b.name] = qS @ rS[s].inverted() @ align[b.name]
        else:                                         # unmapped (finger tips, toe end, head top): ride the parent
            par = b.parent
            W[b.name] = (W[par.name] @ rT[par.name].inverted() @ rT[b.name]) if par else rT[b.name]
    return W

def to_basis(W, hip_pos=None):
    for b in order:
        pb = T.pose.bones[b.name]
        Br = b.matrix_local.to_quaternion()
        if b.parent:
            Pr = b.parent.matrix_local.to_quaternion()
            q = (Pr.inverted() @ Br).inverted() @ (W[b.parent.name].inverted() @ W[b.name])
        else:
            q = Br.inverted() @ W[b.name]
        pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = q.normalized()
        if hip_pos is not None and b.name == MAP['pelvis']:
            M = b.matrix_local.inverted() @ Matrix.Translation(hip_pos)
            pb.location = M.to_translation()

# ------------------------------------------------------------------ props: same grip on the matching hand
S.data.pose_position = 'REST'; T.data.pose_position = 'REST'
bpy.context.view_layer.update()
props = [o for o in bpy.data.objects if o.parent == S and o.parent_type == 'BONE']
for o in props:
    sb = o.parent_bone
    world = o.matrix_world.copy()
    if sb in MAP:
        tb = MAP[sb]
        Sh = SW @ S.pose.bones[sb].matrix
        off = Sh.inverted() @ world
        Rm = (align[tb].inverted() @ rS[sb]).to_matrix().to_4x4()
        Th = TW @ T.pose.bones[tb].matrix
        o.parent = T; o.parent_type = 'BONE'; o.parent_bone = tb
        bpy.context.view_layer.update()
        o.matrix_world = Th @ Rm @ off
    else:                                             # on Root: stays put in the room
        o.parent = T; o.parent_type = 'OBJECT'; o.matrix_parent_inverse = Matrix.Identity(4)
        bpy.context.view_layer.update()
        o.matrix_world = world
    log("prop", o.name, sb, "->", o.parent_bone or "armature")
S.data.pose_position = 'POSE'; T.data.pose_position = 'POSE'

# ------------------------------------------------------------------ bake each clip onto the target
if not T.animation_data: T.animation_data_create()
for name, act, slot, f0, f1 in clips:
    ad.action = None                                  # play the clip through its own NLA track (it carries the slot)
    for t in ad.nla_tracks: t.mute = t.name != name
    out = bpy.data.actions.new(name)
    T.animation_data.action = out
    for f in range(int(f0), int(f1) + 1):
        scene.frame_set(f)
        W = target_world_rots()
        hp = (SW @ S.pose.bones['pelvis'].matrix).to_translation()
        hip = Vector((hp.x * k_hip, hp.y * k_hip, hp.z * k_hip))
        to_basis(W, TW.inverted() @ hip)
        for b in order:
            pb = T.pose.bones[b.name]
            pb.keyframe_insert('rotation_quaternion', frame=f)
            if b.name == MAP['pelvis']: pb.keyframe_insert('location', frame=f)
    T.animation_data.action = None
    tr = T.animation_data.nla_tracks.new(); tr.name = name
    st = tr.strips.new(name, int(f0), out)
    log("baked", name, int(f0), int(f1))
ad.action = None
for t in ad.nla_tracks: t.mute = False
if os.environ.get('RT_DEBUG'):
    for name, act, slot, f0, f1 in clips:
        ad.action = None
        for t in ad.nla_tracks: t.mute = t.name != name
        T.animation_data.action = None
        for t in T.animation_data.nla_tracks: t.mute = t.name != name
        for fr in (int(f0) + 20, int(f0) + 60):
            scene.frame_set(fr)
            errs = []
            for sb in ('spine_03', 'neck_01', 'upperarm_r', 'lowerarm_r', 'hand_r', 'thigh_l'):
                n = NEXT[sb]
                dS = ((SW @ S.pose.bones[n].head) - (SW @ S.pose.bones[sb].head)).normalized()
                dT = ((TW @ T.pose.bones[MAP[n]].head) - (TW @ T.pose.bones[MAP[sb]].head)).normalized()
                errs.append((sb, round(math.degrees(dS.angle(dT)), 1)))
            print("DBG", name, fr, errs, "handS", [round(v, 3) for v in (SW @ S.pose.bones["hand_r"].head)], "handT", [round(v, 3) for v in (TW @ T.pose.bones[MAP["hand_r"]].head)], "headT", [round(v, 3) for v in (TW @ T.pose.bones[MAP["head"]].head)])
    ad.action = None
    for t in ad.nla_tracks: t.mute = False
    for t in T.animation_data.nla_tracks: t.mute = False

# ------------------------------------------------------------------ the source body goes; textures to web size
for o in list(bpy.data.objects):
    if o in src_objs and o.type == 'MESH' and o.parent == S and o.parent_type != 'BONE':
        bpy.data.objects.remove(o, do_unlink=True)
for o in list(bpy.data.objects):
    if o.name.startswith('Icosphere') or (o.type == 'EMPTY' and o.parent == S): bpy.data.objects.remove(o, do_unlink=True)
for im in bpy.data.images:
    if im.size[0] > TEX: im.scale(TEX, TEX)
for m in {s.material for o in body for s in o.material_slots if s.material}:
    bsdf = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if m.use_nodes else None
    if bsdf:
        for k in ('Specular IOR Level', 'Roughness', 'Metallic'):
            inp = bsdf.inputs.get(k)
            if inp and inp.is_linked: m.node_tree.links.remove(inp.links[0])
        bsdf.inputs['Roughness'].default_value = 0.72; bsdf.inputs['Metallic'].default_value = 0.0
# the source rig stays only as the props' old parent: drop it (props now ride the target)
S.animation_data_clear()
bpy.data.objects.remove(S, do_unlink=True)

bpy.ops.object.select_all(action='SELECT')
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
                          export_skins=True, export_morph=False, export_animations=True, export_animation_mode='NLA_TRACKS',
                          export_merge_animation='NLA_TRACK', export_force_sampling=True, export_optimize_animation_size=True,
                          export_def_bones=False, export_leaf_bone=False, export_image_format='WEBP', export_image_quality=82,
                          export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
                          export_draco_position_quantization=14, export_draco_normal_quantization=10,
                          export_draco_texcoord_quantization=12, export_tangents=False, export_frame_range=False,
                          export_anim_slide_to_zero=True)
log("exported", OUT, round(os.path.getsize(OUT) / 1e6, 2), "MB")
