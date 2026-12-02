"""
Extra work clips for the showcase room, run inside build_web.py (exec'd after each role's own clips; it uses that
script's globals: rig, P, props, CLIPS, box, cyl, mesh_from, gltf_mat, place_hand, curl_finger, record_grip,
record_second, parent_bone, key_scale, bake_clip, push_nla, obj_bvh, head_of, bw, frame_from_axes, track, ease, plant,
upd, FPS, X, Y, Z, log).

  builder        + pour_can    lifts an admixture jerrycan and pours it into a bucket (tablet put away)
  worker_plaster + pour_bag    lifts a premix bag to chest height and tips it into the mixer's hopper, shakes it out
  worker_mason   + mix_mortar  stands working a mortar hoe back and forth through a tub

Conventions (as in build_web.py): the figure faces -Y, Z is up, metres, feet at the origin. Props are hidden (scale 0)
in every clip that isn't theirs, and the role's own props are hidden in the new clip.
"""
import math
import bmesh
from mathutils import Matrix, Vector


def hide_in(objs, clip, n):
    for o in objs:
        key_scale(o, [(0, 0), (n, 0)], clip)


def new_clip_bookkeeping(name, n, new_props):
    """hide the role's existing props in the new clip, and the new props in the role's existing clips"""
    old_clips = list(CLIPS)
    hide_in([o for o in props if o not in new_props], name, n)
    for c, m in old_clips:
        hide_in(new_props, c, m)
    for o in new_props:
        key_scale(o, [(0, 1), (n, 1)], name)
    CLIPS.append((name, n))
    props.extend(new_props)


BOX_POLE = {"_l": Vector((0.45, 0.25, -0.35)), "_r": Vector((-0.45, 0.25, -0.35))}


def grip_box_sides(ob, C, W):
    """both palms flat on the box's +-X faces, fingers forward; returns (right grip, left relative to the box)"""
    ob.matrix_world = Matrix.Translation(C); upd()
    bv = obj_bvh(ob)
    for s, sg in (("_l", 1), ("_r", -1)):
        pc = C + X * sg * (W / 2 + 0.004)
        d_ = (-Y + Z * 0.15).normalized()
        place_hand(rig, s, pc, d_, -X * sg, head_of(rig, "upperarm" + s) + BOX_POLE[s], palm_off=0.012)
        for f in ("index", "middle", "ring", "pinky"):
            curl_finger(rig, s, f, [bv], maxdeg=(35, 45, 35), mindeg=(3, 5, 4))
    return record_grip(rig, "_r", ob), record_second(rig, "_l", ob)


def hold_box(P, M, GR, GL):
    P.hand("_r", M @ GR["M"].inverted(), head_of(rig, "upperarm_r") + BOX_POLE["_r"])
    Ma = bw(rig, "hand_r") @ GR["M"]
    P.hand("_l", Ma @ GL["M"], head_of(rig, "upperarm_l") + BOX_POLE["_l"])
    P.fingers({**GR["fingers"], **GL["fingers"]})


def boxM(C, tilt_deg):
    """box frame at C, tipped forward (top towards -Y) by tilt_deg about X"""
    M = Matrix.Rotation(math.radians(tilt_deg), 4, 'X'); M.translation = C
    return M


def stream(name, top, bottom, r, mat):
    bmh = bmesh.new(); cyl(bmh, top, bottom, r, r * 0.7, 10)
    return mesh_from(bmh, name, [mat])


if ROLE == "builder":
    # ------------------------------------------------ pour_can: admixture jerrycan into a bucket
    W, D, H = 0.20, 0.13, 0.32
    can = box("admix_can", (W, D, H), bevel=0.012)
    can.data.materials.append(gltf_mat("admix_can_blue", base_col=(0.035, 0.12, 0.42, 1), rough=0.45))
    cap = box("admix_cap", (0.055, 0.055, 0.04), bevel=0.006)
    cap.data.materials.append(gltf_mat("admix_cap_red", base_col=(0.55, 0.05, 0.03, 1), rough=0.4))
    cap.location = Vector((0.045, -0.02, H / 2 + 0.02)); cap.parent = can
    C0 = Vector((0.0, -0.30, 0.95)); C1 = Vector((0.0, -0.44, 0.86)); POUR = 95.0
    P.begin(); P.pelvis(Vector((0, 0, -0.015))); plant(P)
    GR, GL = grip_box_sides(can, C0, W)
    parent_bone(can, "hand_r")
    # the bucket it pours into (context: the site may supply its own) and the stream
    bmh = bmesh.new()
    bmesh.ops.create_cone(bmh, cap_ends=True, segments=24, radius1=0.12, radius2=0.15, depth=0.28)
    bucket = mesh_from(bmh, "CTX_bucket", [gltf_mat("bucket_black", base_col=(0.02, 0.02, 0.02, 1), rough=0.6)])
    top = C1 + Vector((0, -H / 2 * math.sin(math.radians(POUR)), H / 2 * math.cos(math.radians(POUR))))
    bucket.location = Vector((top.x, top.y, 0.14))
    flow = stream("admix_stream", top + Vector((0, -0.01, -0.02)), Vector((top.x, top.y, 0.30)), 0.009,
                  gltf_mat("admix_liquid", base_col=(0.05, 0.2, 0.6, 1), rough=0.05))
    for o in (bucket, flow): parent_bone(o, "Root")

    def can_pose(P, t):
        bend = track([(0, 0.0), (0.9, 0.0), (1.5, 1.0), (3.0, 1.0), (3.6, 0.0), (4.0, 0.0)], t)
        P.pelvis(Vector((0, 0.04 * bend, -0.015 - 0.05 * bend)), pitch=6.0 * bend)
        plant(P)
        P.spine(pitch=4.0 + 16.0 * bend, yaw=2.0 * math.sin(2 * math.pi * t / 4.0))
        C = track([(0, C0), (0.5, C0), (1.4, C1), (3.0, C1), (3.7, C0), (4.0, C0)], t)
        wob = 4.0 * math.sin(2 * math.pi * (t - 1.6) / 0.6) if 1.7 < t < 2.8 else 0.0
        tilt = track([(0, 0.0), (1.0, 0.0), (1.7, POUR), (2.85, POUR), (3.4, 0.0), (4.0, 0.0)], t) + wob
        hold_box(P, boxM(C, tilt), GR, GL)
        look = bucket.location + Vector((0, 0, 0.2))
        lt = track([(0, C0), (0.7, look), (3.2, look), (3.8, C0), (4.0, C0)], t)
        P.look(lt, lt)
    n = bake_clip(P, "pour_can", 4.0, can_pose, loop=True)
    push_nla(rig, "pour_can")
    new_clip_bookkeeping("pour_can", n, [can, bucket, flow])
    key_scale(flow, [(0, 0), (int(1.75 * FPS), 1), (int(2.8 * FPS), 0), (n, 0)], "pour_can")
    log("clip pour_can")

elif ROLE == "worker_plaster":
    # ------------------------------------------------ pour_bag: premix bag tipped into the mixer's hopper
    W, D, H = 0.40, 0.13, 0.58
    bag = box("premix_bag", (W, D, H), bevel=0.03)
    bag.data.materials.append(gltf_mat("premix_bag_white", base_col=(0.86, 0.85, 0.82, 1), rough=0.8))
    band = box("premix_band", (W * 1.01, D * 1.02, 0.07), bevel=0.004)
    band.data.materials.append(gltf_mat("premix_band_yellow", base_col=(0.95, 0.66, 0.0, 1), rough=0.6))
    band.location = Vector((0, 0, -H * 0.36)); band.parent = bag
    C0 = Vector((0.0, -0.30, 0.95)); C1 = Vector((0.0, -0.46, 1.22)); TIP = 110.0
    P.begin(); P.pelvis(Vector((0, 0, -0.015))); plant(P)
    GR, GL = grip_box_sides(bag, C0, W)
    parent_bone(bag, "hand_r")
    mouth = C1 + Vector((0, -H / 2 * math.sin(math.radians(TIP)), H / 2 * math.cos(math.radians(TIP))))
    powder = stream("premix_powder", mouth + Vector((0, 0, -0.02)), mouth + Vector((0, -0.02, -0.38)), 0.05,
                    gltf_mat("premix_dust", base_col=(0.62, 0.6, 0.56, 1), rough=0.95))
    parent_bone(powder, "Root")

    def bag_pose(P, t):
        lift = track([(0, 0.0), (0.3, 0.0), (1.1, 1.0), (3.2, 1.0), (3.9, 0.0), (4.0, 0.0)], t)
        P.pelvis(Vector((0, -0.02 * lift, -0.015 - 0.01 * lift)), pitch=-2.0 * lift)
        plant(P)
        lean = track([(0, 3.0), (1.1, -3.0), (1.8, 9.0), (2.8, 9.0), (3.3, 2.0), (4.0, 3.0)], t)
        P.spine(pitch=lean)
        P.shoulders(drop=-2.0 * lift)
        C = track([(0, C0), (0.3, C0), (1.1, C1), (3.2, C1), (3.9, C0), (4.0, C0)], t)
        shake = 6.0 * math.sin(2 * math.pi * (t - 1.9) / 0.3) if 1.9 < t < 2.75 else 0.0
        tilt = track([(0, 0.0), (1.1, 0.0), (1.8, TIP), (2.8, TIP), (3.3, 0.0), (4.0, 0.0)], t) + shake
        C = C + Vector((0, 0, 0.015 * math.sin(2 * math.pi * (t - 1.9) / 0.3) if 1.9 < t < 2.75 else 0.0))
        hold_box(P, boxM(C, tilt), GR, GL)
        lt = track([(0, C0), (0.8, mouth), (3.0, mouth + Vector((0, -0.1, -0.3))), (3.7, C0), (4.0, C0)], t)
        P.look(lt, lt)
    n = bake_clip(P, "pour_bag", 4.0, bag_pose, loop=True)
    push_nla(rig, "pour_bag")
    new_clip_bookkeeping("pour_bag", n, [bag, powder])
    key_scale(powder, [(0, 0), (int(1.85 * FPS), 1), (int(2.85 * FPS), 0), (n, 0)], "pour_bag")
    log("clip pour_bag")

elif ROLE == "worker_mason":
    # ------------------------------------------------ mix_mortar: a mortar hoe worked through a tub
    L, R = 1.35, 0.016
    bmh = bmesh.new()
    cyl(bmh, Vector((0, 0, 0.06)), Vector((0, 0, L)), R, R, 12)
    hoe = mesh_from(bmh, "hoe", [gltf_mat("hoe_wood", base_col=(0.42, 0.28, 0.15, 1), rough=0.6)])
    blade = box("hoe_blade", (0.24, 0.006, 0.13), bevel=0.003)
    blade.data.materials.append(gltf_mat("hoe_steel", base_col=(0.35, 0.35, 0.36, 1), rough=0.35, metal=1.0))
    blade.location = Vector((0, -0.03, 0.05)); blade.parent = hoe
    bmh = bmesh.new()
    bmesh.ops.create_cone(bmh, cap_ends=True, segments=28, radius1=0.36, radius2=0.44, depth=0.2)
    tub = mesh_from(bmh, "CTX_tub", [gltf_mat("tub_black", base_col=(0.025, 0.025, 0.025, 1), rough=0.55)])
    TUB = Vector((0.0, -0.74, 0.1)); tub.location = TUB
    mud = box("CTX_tub_mortar", (0.74, 0.74, 0.03), bevel=0.01)
    mud.data.materials.append(gltf_mat("tub_mortar", base_col=(0.36, 0.34, 0.31, 1), rough=0.9))
    mud.location = TUB + Vector((0, 0, 0.075))
    for o in (tub, mud): parent_bone(o, "Root")

    def strokes(t): return 0.5 - 0.5 * math.cos(2 * math.pi * t / 1.5)
    def hoeM(t):
        s = strokes(t)
        B = Vector((0.0, -0.84 + 0.2 * s, 0.17))                     # the blade, pushed out and pulled back
        Hd = Vector((0.04, -0.20 + 0.12 * s, 1.0 - 0.05 * s))        # where the hands are
        return frame_from_axes(B, X, Hd - B)
    POLE = {"_l": Vector((0.4, 0.2, -0.3)), "_r": Vector((-0.4, 0.3, -0.2))}
    P.begin(); P.pelvis(Vector((0, 0.03, -0.05)), pitch=6.0); plant(P); P.spine(pitch=18.0)
    M0 = hoeM(0.75); hoe.matrix_world = M0; upd()
    hb = obj_bvh(hoe)
    R3 = M0.to_3x3(); ax = (R3 @ Z).normalized(); up = (Z - ax * Z.dot(ax)).normalized()
    for s, along_h, sgn in (("_r", 1.0, 1), ("_l", 0.66, -1)):
        Ph = M0 @ Vector((0, 0, along_h))
        nrm = -up * sgn                                               # right hand over the handle, left from below
        pc = Ph - nrm * (R + 0.01)
        place_hand(rig, s, pc, nrm.cross(ax).normalized(), nrm, head_of(rig, "upperarm" + s) + POLE[s], along=0.10)
        for f in ("index", "middle", "ring", "pinky"):
            curl_finger(rig, s, f, [hb], maxdeg=(85, 100, 80), wrap=True)
        curl_finger(rig, s, "thumb", [hb], maxdeg=(40, 55, 55), mindeg=(0, 5, 5), radii=(0.011, 0.0095, 0.0085), wrap=True)
    GR = record_grip(rig, "_r", hoe); GL = record_second(rig, "_l", hoe)
    parent_bone(hoe, "hand_r")

    def mix_pose(P, t):
        s = strokes(t)
        P.pelvis(Vector((0, 0.03 - 0.03 * s, -0.05 - 0.015 * s)), pitch=6.0 + 4.0 * s)
        plant(P)
        P.spine(pitch=16.0 + 8.0 * s, yaw=3.0 * math.sin(2 * math.pi * t / 1.5))
        M = hoeM(t)
        P.hand("_r", M @ GR["M"].inverted(), head_of(rig, "upperarm_r") + POLE["_r"])
        Ma = bw(rig, "hand_r") @ GR["M"]
        P.hand("_l", Ma @ GL["M"], head_of(rig, "upperarm_l") + POLE["_l"])
        P.fingers({**GR["fingers"], **GL["fingers"]})
        lt = M.to_translation() + Vector((0, 0, 0.05))
        P.look(lt, lt, neck_w=0.45)
    n = bake_clip(P, "mix_mortar", 3.0, mix_pose, loop=True)
    push_nla(rig, "mix_mortar")
    new_clip_bookkeeping("mix_mortar", n, [hoe, tub, mud])
    log("clip mix_mortar")
