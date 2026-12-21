// Hero verisi: hero.json + hero.bin (biçim için ../README.md)
export const COS = Math.cos(39 * Math.PI / 180);   // boylam ölçeği (≈0,777)

// Ayrışan skala (ColorBrewer RdBu, 10 sınıf). Sınırlar ham birimde (int8 × scale); `ramp(ind, indicators)` ile kurulur.
const DIV = ['#053061', '#2166ac', '#4393c3', '#92c5de', '#d1e5f0', '#fddbc7', '#f4a582', '#d6604d', '#b2182b', '#67001f'];
export function makeRamp(ind) {
  const k = -4, cuts = Array.from({ length: 9 }, (_, i) => (i + k) * ind.step / ind.scale);
  const fmtv = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  return { cuts, cols: DIV, labels: ['', ...Array.from({ length: 9 }, (_, i) => fmtv((i + k) * ind.step)), ''], hscale: ind.unit === '°C' ? .04 : .014 };
}
export const classOf = (ramp, v) => { let k = 0; for (const c of ramp.cuts) if (v >= c) k++; return k; };

export async function loadHero(base = './') {
  const [meta, buf] = await Promise.all([
    fetch(base + 'data/hero.json?v=2').then(r => { if (!r.ok) throw new Error('hero.json'); return r.json(); }),
    fetch(base + 'data/hero.bin?v=2').then(r => { if (!r.ok) throw new Error('hero.bin'); return r.arrayBuffer(); }),
  ]);
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'IKH1') throw new Error('hero.bin biçimi tanınmadı');
  const N = dv.getUint16(4, true), F = dv.getUint16(6, true);
  const ix = new Uint8Array(buf, 8, N), iy = new Uint8Array(buf, 8 + N, N);
  const frames = [];
  for (let f = 0; f < F; f++) frames.push(new Int8Array(buf, 8 + 2 * N + f * N, N));
  const o = meta.origin;
  const lon = new Float32Array(N), lat = new Float32Array(N);
  for (let i = 0; i < N; i++) { lon[i] = o.lon + ix[i] * o.step; lat[i] = o.lat - iy[i] * o.step; }
  const [Y0, Y1] = meta.years, NY = Y1 - Y0 + 1;
  const byInd = {};
  meta.frames.forEach((fr, i) => { (byInd[fr.ind] ||= [])[fr.year - Y0] = frames[i]; });
  const W = 201, H = 71, grid = new Int32Array(W * H).fill(-1);
  for (let i = 0; i < N; i++) grid[iy[i] * W + ix[i]] = i;
  const nearestCity = (lo, la) => {
    let best = -1, bd = 1e9;
    meta.cities.forEach((c, j) => { const dx = (c[1] - lo) * COS, dy = c[2] - la, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = j; } });
    return { index: best, km: Math.sqrt(bd) * 111.2 };
  };
  const nearestCell = (lo, la) => {
    let best = 0, bd = 1e9;
    for (let i = 0; i < N; i++) { const dx = (lon[i] - lo) * COS, dy = lat[i] - la, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
    return best;
  };
  // hücre serisi (gerçek birimde) ve Theil–Sen eğimi (on yıl başına)
  const cellSeries = (ind, c) => { const sc = meta.indicators[ind].scale; return byInd[ind].map(f => f[c] * sc); };
  const sen = (ys, y0, y1) => {
    const t = [], x = []; ys.forEach((v, i) => { const y = Y0 + i; if (y >= y0 && y <= y1) { t.push(y); x.push(v); } });
    const s = []; for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) s.push((x[j] - x[i]) / (t[j] - t[i]));
    s.sort((a, b) => a - b); const m = s.length >> 1; return (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) * 10;
  };
  return { meta, N, NY, Y0, Y1, ix, iy, lon, lat, grid, W, H, frameOf: (ind, y) => byInd[ind][y - Y0], cellSeries, sen, nearestCity, nearestCell };
}

export const fmtN = n => Math.round(n).toLocaleString('tr-TR');
export const fmtD = (x, d = 1) => x.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const sgn = (n, d = 0) => { const r = +n.toFixed(d); return (r > 0 ? '+' : r < 0 ? '−' : '') + fmtD(Math.abs(r), d); };
export const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
