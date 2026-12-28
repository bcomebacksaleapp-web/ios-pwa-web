"""Count folding tables and chairs from a 3D scan (Gaussian-splat PLY, mesh PLY/GLB/OBJ/FBX-as-GLB).
Finds the floor, sets scale from table height (0.75 m), slices the table-top and seat heights, counts blobs from above."""
import sys, json, numpy as np
from scipy import ndimage
TABLE_H, SEAT_H, CELL = 0.75, 0.45, 0.04
def load_spz(path):  # Niantic SPZ (gzip): header, 24-bit fixed-point positions, then alphas
    import gzip, struct
    b = gzip.decompress(open(path, 'rb').read())
    magic, ver, n, shd, fb, flags, _ = struct.unpack('<IIIBBBB', b[:16])
    assert magic == 0x5053474e, 'not an SPZ file'
    o = 16
    if ver == 1:
        P = np.frombuffer(b, np.float16, n * 3, o).astype(np.float64).reshape(n, 3); o += n * 6
    else:
        raw = np.frombuffer(b, np.uint8, n * 9, o).reshape(n, 3, 3).astype(np.int32); o += n * 9
        v = raw[..., 0] | (raw[..., 1] << 8) | (raw[..., 2] << 16); v = np.where(v & 0x800000, v - 0x1000000, v)
        P = v / float(1 << fb)
    alpha = np.frombuffer(b, np.uint8, n, o) / 255.0
    return P[alpha > 0.4]
def load(path, n=600000):
    if path.lower().endswith('.spz'): return load_spz(path)
    if path.lower().endswith('.ply'):
        from plyfile import PlyData
        v = PlyData.read(path)['vertex'].data; names = v.dtype.names
        P = np.stack([v['x'], v['y'], v['z']], 1).astype(np.float64)
        if 'opacity' in names:  # gaussian splat: keep fairly opaque splats
            op = 1 / (1 + np.exp(-v['opacity'])); P = P[op > 0.4]
        if len(P) > 2000 or 'opacity' in names: return P
    import trimesh
    m = trimesh.load(path, force='mesh'); P, _ = trimesh.sample.sample_surface(m, n); return np.asarray(P)
def floor_plane(P, it=400, rng=np.random.default_rng(0)):
    best = (0, None); tol = 0.01 * np.ptp(P, 0).max()
    for _ in range(it):
        a, b, c = P[rng.choice(len(P), 3, replace=False)]
        nrm = np.cross(b - a, c - a); L = np.linalg.norm(nrm)
        if L < 1e-9: continue
        nrm /= L; d = (P - a) @ nrm; inl = np.abs(d) < tol
        # floor = big plane with almost everything on one side
        side = (d > tol).sum(), (d < -tol).sum(); score = inl.sum() * (max(side) / max(1, sum(side))) ** 4
        if score > best[0]: best = (score, (nrm if side[0] >= side[1] else -nrm, a))
    nrm, a = best[1]
    for t in (tol, tol / 3, tol / 8):  # least-squares refit on inliers, tightening
        d = (P - a) @ nrm; Q = P[np.abs(d) < t]; a = Q.mean(0)
        nn = np.linalg.svd(Q - a, full_matrices=False)[2][2]; nrm = nn if nn @ nrm > 0 else -nn
    return nrm, a
def blobs(mask, min_area, min_side=0.3):
    mask = ndimage.binary_closing(mask, iterations=2); lab, n = ndimage.label(mask)
    areas = ndimage.sum(mask, lab, range(1, n + 1)) * CELL * CELL
    cms = ndimage.center_of_mass(mask, lab, range(1, n + 1)); out = []
    for k, (a, c) in enumerate(zip(areas, cms)):
        if a < min_area: continue
        yy, xx = np.nonzero(lab == k + 1); Q = np.stack([xx, yy], 1) * CELL
        ev = np.linalg.eigvalsh(np.cov(Q.T)) if len(Q) > 2 else np.zeros(2)
        if np.sqrt(12 * max(ev[0], 0)) >= min_side: out.append((a, c))  # minor width: drops walls / railings
    return out
def run(path, out_png=None):
    P = load(path); nrm, a = floor_plane(P)
    h = (P - a) @ nrm; P = P[h > -0.02 * np.ptp(h)]; h = h[h > -0.02 * np.ptp(h)]
    # table-top peak: the strongest horizontal layer clearly above the floor
    hist, edges = np.histogram(h, bins=400); mid = (edges[:-1] + edges[1:]) / 2
    ok = (mid > 0.15 * np.percentile(h, 99)) & (mid < 0.6 * np.percentile(h, 99.5))
    ht = mid[ok][np.argmax(hist[ok])]; s = TABLE_H / ht; h = h * s
    u = np.cross(nrm, [1, 0, 0] if abs(nrm[0]) < .9 else [0, 1, 0]); u /= np.linalg.norm(u); v = np.cross(nrm, u)
    X = ((P - a) @ u) * s; Y = ((P - a) @ v) * s
    x0, y0 = X.min(), Y.min(); W = int((X.max() - x0) / CELL) + 1; H = int((Y.max() - y0) / CELL) + 1
    def raster(sel):
        g = np.zeros((H, W), bool); g[((Y[sel] - y0) / CELL).astype(int), ((X[sel] - x0) / CELL).astype(int)] = True; return g
    top = raster(np.abs(h - TABLE_H) < 0.035)
    tb = blobs(top, 0.25); med_t = np.median([b[0] for b in tb]) if tb else 1
    n_tables = int(sum(max(1, round(b[0] / med_t)) for b in tb))
    under = ndimage.binary_dilation(ndimage.binary_closing(top, iterations=2), iterations=1)
    seat = raster(np.abs(h - SEAT_H) < 0.05) & ~under
    cb = [b for b in blobs(seat, 0.06, 0.12) if b[0] < 1.2]; med_c = np.median([b[0] for b in cb]) if cb else 1
    n_chairs = int(sum(max(1, round(b[0] / med_c)) for b in cb))
    res = {'tables': n_tables, 'chairs': n_chairs, 'table_blobs': len(tb), 'chair_blobs': len(cb), 'scale_m_per_unit': float(s), 'floor_area_m2': round(W * H * CELL * CELL, 1)}
    if out_png:
        from PIL import Image, ImageDraw
        img = np.full((H, W, 3), 245, np.uint8); img[raster(h > 0.1)] = (200, 200, 200); img[seat] = (60, 110, 200); img[top] = (215, 170, 90)
        im = Image.fromarray(img[::-1]).resize((W * 4, H * 4), Image.NEAREST); d = ImageDraw.Draw(im)
        for k, (ar, (cy, cx)) in enumerate(tb): d.text((cx * 4, (H - cy) * 4), str(k + 1), fill=(120, 60, 0))
        im.save(out_png)
    return res
if __name__ == '__main__':
    print(json.dumps(run(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None), ensure_ascii=False))
