# Parametric canteen hall: COLS x ROWS folding tables, CHAIRS per table (2 per long side).
import bpy, math, sys, json, os
args = json.loads(sys.argv[-1]) if sys.argv[-1].startswith('{') else {}
COLS = args.get('cols', 5); ROWS = args.get('rows', 9); CPT = args.get('chairs', 4)
OUT = args.get('out', '/home/claude/b3d')
TL, TW, TH = 1.8, 0.6, 0.75           # table length, width, height (m)
GX, GY = 3.2, 2.2                      # column pitch (along table length), row pitch
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
def mat(name, rgb, rough=0.6):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; return m
M_TOP = mat('top', (0.86, 0.80, 0.66), 0.4); M_STEEL = mat('steel', (0.33, 0.22, 0.17), 0.5)
M_CH = [mat('chair1', (0.08, 0.16, 0.30)), mat('chair2', (0.16, 0.32, 0.40))]
M_FLOOR = mat('floor', (0.55, 0.57, 0.58), 0.7); M_WALL = mat('wall', (0.85, 0.80, 0.70))
def box(name, loc, size, m, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o = bpy.context.object; o.name = name
    o.scale = size; bpy.ops.object.transform_apply(scale=True); o.data.materials.append(m)
    if parent: o.parent = parent
    return o
W, D = COLS * GX + 2, ROWS * GY + 3
box('floor', (0, 0, -0.025), (W, D, 0.05), M_FLOOR)
box('wall_back', (0, D / 2, 1.5), (W, 0.2, 3), M_WALL)
coll_t = bpy.data.collections.new('Tables'); coll_c = bpy.data.collections.new('Chairs')
sc.collection.children.link(coll_t); sc.collection.children.link(coll_c)
def to(coll, o):
    for c in o.users_collection: c.objects.unlink(o)
    coll.objects.link(o)
nt = nc = 0
for r in range(ROWS):
    for c in range(COLS):
        x = (c - (COLS - 1) / 2) * GX; y = (r - (ROWS - 1) / 2) * GY
        t = box(f'table_{r+1:02d}_{c+1:02d}', (x, y, TH), (TL, TW, 0.025), M_TOP); to(coll_t, t)
        for sx in (-1, 1):
            for sy in (-1, 1):
                l = box('leg', (x + sx * (TL / 2 - 0.08), y + sy * (TW / 2 - 0.05), TH / 2), (0.03, 0.03, TH), M_STEEL, t); to(coll_t, l)
        nt += 1
        per_side = [CPT // 2 + CPT % 2, CPT // 2]
        for side, n in zip((-1, 1), per_side):
            for k in range(n):
                cx = x + (k - (n - 1) / 2) * 0.7; cy = y + side * (TW / 2 + 0.25)
                m = M_CH[(r + c + k) % 2]
                seat = box(f'chair_{r+1:02d}_{c+1:02d}_{side}_{k}', (cx, cy, 0.45), (0.42, 0.40, 0.04), m); to(coll_c, seat)
                back = box('back', (cx, cy + side * 0.2, 0.68), (0.42, 0.04, 0.42), m, seat); to(coll_c, back)
                for sx in (-1, 1):
                    for sy in (-1, 1):
                        l = box('cleg', (cx + sx * 0.18, cy + sy * 0.17, 0.22), (0.02, 0.02, 0.45), M_STEEL, seat); to(coll_c, l)
                nc += 1
# light + world
bpy.ops.object.light_add(type='SUN', location=(0, 0, 10)); bpy.context.object.data.energy = 3.5; bpy.context.object.rotation_euler = (0.5, 0.3, 0.8)
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.8
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 24; sc.cycles.use_denoising = False
sc.render.resolution_x, sc.render.resolution_y = 1400, 1050; sc.render.image_settings.file_format = 'JPEG'
def cam(name, loc, rot, ortho=None):
    bpy.ops.object.camera_add(location=loc, rotation=rot); cmo = bpy.context.object; cmo.name = name
    if ortho: cmo.data.type = 'ORTHO'; cmo.data.ortho_scale = ortho
    else: cmo.data.lens = 18
    return cmo
top = cam('top', (0, 0, 30), (0, 0, 0), ortho=max(W, D * 4 / 3) * 1.02)
persp = cam('persp', (W / 2 - 1.5, -D / 2 - 1.0, 2.6), (math.radians(78), 0, math.radians(32)))
for cm, fn in ((top, 'hall_top.jpg'), (persp, 'hall_persp.jpg')):
    sc.camera = cm; sc.render.filepath = os.path.join(OUT, fn); bpy.ops.render.render(write_still=True)
# remove cameras/lights for export
for o in list(bpy.data.objects):
    if o.type in ('CAMERA', 'LIGHT'): bpy.data.objects.remove(o)
def join(objs, name):
    objs=[o for o in objs if o.type=='MESH']
    if not objs: return
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join(); bpy.context.object.name = name
join(list(coll_t.all_objects), 'tables'); join(list(coll_c.all_objects), 'chairs')
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'hall.glb'), export_format='GLB')
bpy.ops.wm.usd_export(filepath=os.path.join(OUT, 'hall.usdz'))
json.dump({'cols': COLS, 'rows': ROWS, 'chairs_per_table': CPT, 'tables': nt, 'chairs': nc}, open(os.path.join(OUT, 'hall.json'), 'w'))
print('COUNT tables', nt, 'chairs', nc)
