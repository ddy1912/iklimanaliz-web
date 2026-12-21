// Düz harita (WebGL yok / hareket azaltma / düşük donanım): aynı veri, aynı arayüz.
import { COS, classOf } from './data.js';

export function create2D(host, hero) {
  const canvas = document.createElement('canvas');
  canvas.id = 'stage';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Türkiye’nin 0,1° ızgara hücrelerinden oluşan düz harita. Renk seçili göstergenin değerini gösterir.');
  host.prepend(canvas);
  const ctx = canvas.getContext('2d');
  const { N, lon, lat, meta } = hero;
  let values = new Int16Array(N), mode = null, sel = -1, W = 0, H = 0, dpr = 1, sc = 1, ox = 0, oy = 0;
  const cbs = { hover() {}, select() {} };
  const LON0 = 25.6, LON1 = 44.95, LAT0 = 42.3, LAT1 = 35.75;

  function layout() {
    const r = host.getBoundingClientRect();
    W = Math.max(200, r.width); H = Math.max(160, r.height); dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const wU = (LON1 - LON0) * COS, hU = LAT0 - LAT1;
    sc = Math.min((W * .94) / wU, (H * .70) / hU);
    ox = (W - wU * sc) / 2; oy = (H - hU * sc) / 2 - H * .02;
    draw();
  }
  const X = lo => ox + (lo - LON0) * COS * sc, Y = la => oy + (LAT0 - la) * sc;

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!mode) return;
    const ramp = mode, cw = .1 * COS * sc, ch = .1 * sc;
    for (let i = 0; i < N; i++) {
      ctx.fillStyle = ramp.cols[classOf(ramp, values[i])];
      ctx.fillRect(Math.round(X(lon[i] - .05)), Math.round(Y(lat[i] + .05)), Math.ceil(cw) + .5, Math.ceil(ch) + .5);
    }
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(22,46,64,.28)'; ctx.lineWidth = .6;
    ctx.beginPath();
    for (const ring of meta.provinces) ring.forEach(([x, y], k) => k ? ctx.lineTo(X(x / 100), Y(y / 100)) : ctx.moveTo(X(x / 100), Y(y / 100)));
    ctx.stroke();
    ctx.strokeStyle = '#162e40'; ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (const ring of meta.outline) { ring.forEach(([x, y], k) => k ? ctx.lineTo(X(x / 100), Y(y / 100)) : ctx.moveTo(X(x / 100), Y(y / 100))); }
    ctx.stroke();
    if (sel >= 0) {
      const x = X(lon[sel]), y = Y(lat[sel]);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.stroke();
      ctx.strokeStyle = '#162e40'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.stroke();
    }
  }
  function cellAt(px, py) {
    const lo = LON0 + (px - ox) / (COS * sc), la = LAT0 - (py - oy) / sc;
    const ix = Math.round((lo - 25) * 10), iy = Math.round((42.5 - la) * 10);
    if (ix < 0 || ix >= hero.W || iy < 0 || iy >= hero.H) return -1;
    return hero.grid[iy * hero.W + ix];
  }
  const pos = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  canvas.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; const [x, y] = pos(e); cbs.hover(cellAt(x, y), x, y); });
  canvas.addEventListener('pointerleave', () => cbs.hover(-1, 0, 0));
  canvas.addEventListener('click', e => { const [x, y] = pos(e); const c = cellAt(x, y); if (c >= 0) { cbs.select(c); cbs.hover(c, x, y); } });
  const ro = new ResizeObserver(layout); ro.observe(host);
  layout();

  return {
    kind: '2d',
    setValues(v, m) { values = v; mode = m; draw(); },
    setSelected(i) { sel = i; draw(); },
    onHover(f) { cbs.hover = f; }, onSelect(f) { cbs.select = f; },
    destroy() { ro.disconnect(); canvas.remove(); },
  };
}
