#!/usr/bin/env python3
"""hero.bin / hero.json üretici (uzun kayıt sürümü, 1950–2025).

Girdi : ../../veri/indisler/ (cells.bin, TMEAN*, TR*; doğrulanmış 1950–2025 indis paketi),
        ../../base.js (sınır çizgileri), ../../v2/data/iller.json (il MERKEZİ koordinatları, v2/tools/build_provinces.py)
Çıktı : hero.bin, hero.json
Kullanım: python3 build_hero.py   (anasayfa/data/ içinde; numpy gerekir)

hero.bin ('IKH1', küçük uç): uint16 N, uint16 F, N × uint8 ix, N × uint8 iy, sonra F × N × int8.
Her çerçeve bir yılın, 1991–2020 normalinden anomalisidir; gerçek değer = ham × `indicators[ind].scale`.
Çerçeve sırası hero.json `frames` ile aynıdır (önce tmean 1950…2025, sonra tr 1950…2025).
Hücreler: Türkiye maskesi içindeki 7.958 hücre (cells.bin sırası).
"""
import json, re, struct, pathlib
import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
DATA = ROOT/'veri/indisler'
meta = json.loads((DATA/'meta.json').read_text())
d = (DATA/'cells.bin').read_bytes(); assert d[:4] == b'IKC1'
L = struct.unpack('<I', d[4:8])[0]
iy_all = np.frombuffer(d, np.uint8, L, 8); ix_all = np.frombuffer(d, np.uint8, L, 8+L); mask = np.frombuffer(d, np.uint8, L, 8+2*L).astype(bool)
idx = np.where(mask)[0]; N = len(idx); assert N == 7958
ix, iy = ix_all[idx], iy_all[idx]
lat = 42.5 - 0.1*iy
w = np.cos(np.radians(lat))
NY = meta['years']['n']; Y0 = meta['years']['first']; years = list(range(Y0, Y0+NY))

def load(code):
    e = meta['indices'][code]; sc = e['scale']
    a = np.fromfile(DATA/e['file'], '<i2').reshape(NY, L)[:, idx].astype(float)
    n = np.fromfile(DATA/e['normal_file'], '<i2')[idx].astype(float)
    a[a == -32768] = np.nan; n[n == -32768] = np.nan
    t = np.fromfile(DATA/e['trend_file'], np.uint8)
    per = {}
    for k, p in enumerate(meta['trend_periods']):
        o = k*4*L
        sl = np.frombuffer(t[o:o+2*L].tobytes(), '<i2')[idx].astype(float)
        per[p] = dict(slope=np.where(sl == -32768, np.nan, sl*e['slope_scale']), fdr=t[o+3*L:o+4*L][idx])
    return a*sc, n*sc, per

def sen(x, y):
    s = [(y[j]-y[i])/(x[j]-x[i]) for i in range(len(x)) for j in range(i+1, len(x))]
    return float(np.median(s))

INDS = {'tmean': dict(code='TMEAN', scale=0.05, label='Sıcaklık anomalisi', unit='°C',
                      long='Yıllık ortalama sıcaklığın 1991–2020 normalinden farkı', step=0.5),
        'tr': dict(code='TR', scale=0.5, label='Tropikal gece anomalisi', unit='gün',
                   long='Günlük en düşük sıcaklığın 20 °C’yi aştığı gece sayısının 1991–2020 normalinden farkı', step=10)}
frames, blobs, indicators = [], [], {}
for key, o in INDS.items():
    a, n, per = load(o['code'])
    an = a - n[None, :]
    ser = (np.nansum(an*w, 1)/np.sum(w*~np.isnan(an), 1))
    for yi, y in enumerate(years):
        v = np.where(np.isnan(an[yi]), 0, np.rint(an[yi]/o['scale'])).clip(-127, 127).astype(np.int8)
        blobs.append(v.tobytes()); frames.append({'ind': key, 'year': y})
    ok = ~np.isnan(ser)
    ys = np.array(years)
    def sl(a0): m = ok & (ys >= a0); return sen(ys[m], ser[m])*10
    fac = {}
    for p, pd in per.items():
        f = pd['fdr']; tested = int((f != 255).sum()); sig = int((f == 1).sum())
        fac[p] = {'tested': tested, 'sig': sig, 'up': int(((f == 1) & (pd['slope'] > 0)).sum()), 'down': int(((f == 1) & (pd['slope'] < 0)).sum()),
                  'median_slope': round(float(np.nanmedian(pd['slope'])), 3)}
    order = np.argsort(-np.where(ok, ser, -9))[:5]
    indicators[key] = {'label': o['label'], 'unit': o['unit'], 'long': o['long'], 'scale': o['scale'], 'step': o['step'],
                       'series': [None if np.isnan(v) else round(float(v), 3) for v in ser],
                       'slope1981': round(sl(1981), 3), 'slope1950': round(sl(1950), 3),
                       'warmest': [int(years[i]) for i in order], 'cells': fac}
    print(key, 'eğim 1981–2025', round(sl(1981), 3), '1950–2025', round(sl(1950), 3), 'en sıcak', [years[i] for i in order], fac['1981-2025'])

def dp(pts, tol):
    pts = np.asarray(pts, float); keep = np.zeros(len(pts), bool); keep[0] = keep[-1] = True
    stack = [(0, len(pts)-1)]
    while stack:
        i, j = stack.pop()
        if j <= i+1: continue
        p, q = pts[i], pts[j]; dd = q-p; nn = np.hypot(*dd) or 1e-12
        dist = np.abs(dd[0]*(pts[i+1:j, 1]-p[1]) - dd[1]*(pts[i+1:j, 0]-p[0]))/nn
        k = int(dist.argmax())
        if dist[k] > tol:
            k += i+1; keep[k] = True; stack += [(i, k), (k, j)]
    return pts[keep]
simp = lambda ring, tol: [[int(round(x*100)), int(round(y*100))] for x, y in dp(ring, tol)]
geo = json.loads((ROOT/'base.js').read_text().split('=', 1)[1].rstrip().rstrip(';'))
outline = [simp(r, .015) for r in geo['tr'] if len(r) > 12]
prov = [simp(r, .02) for r in geo['provinces'] if len(r) > 6]
# il MERKEZLERİ (il ağırlık merkezleri değil): v2/data/iller.json
iller = json.loads((ROOT/'v2/data/iller.json').read_text())
cities = [[c['ad'], c['lon'], c['lat']] for c in iller]

with open(HERE/'hero.bin', 'wb') as f:
    f.write(b'IKH1'); f.write(struct.pack('<HH', N, len(frames)))
    f.write(ix.tobytes()); f.write(iy.tobytes())
    for b in blobs: f.write(b)
out = {'format': 'IKH1', 'dtype': 'int8', 'cells': N, 'origin': {'lon': 25.0, 'lat': 42.5, 'step': 0.1},
       'source': 'Copernicus Climate Change Service, ERA5-Land (doi:10.24381/cds.e2161bac), 0,1°',
       'years': [years[0], years[-1]], 'normal': '1991–2020', 'clock': 'Türkiye saati (UTC+3)',
       'indicators': indicators, 'frames': frames, 'cities': cities, 'outline': outline, 'provinces': prov}
(HERE/'hero.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
print(N, len(frames), (HERE/'hero.bin').stat().st_size, (HERE/'hero.json').stat().st_size)
