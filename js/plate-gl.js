// three.js ile sütunlu Türkiye haritası: her hücre bir sütun (örneklenmiş kutu), yükseklik ve renk gerçek değerden.
import { COS, hex } from './data.js';

const VERT = /* glsl */`
attribute vec2 aCell; attribute float aFrom; attribute float aTo;
uniform float uMix, uScale, uWX, uWZ, uCuts[9]; uniform vec3 uCols[10];
varying vec3 vCol;
void main(){
  float v = mix(aFrom, aTo, uMix);
  float h = v * uScale;
  float a = abs(h); if (a < 0.012) h = 0.012;
  vec3 p = vec3(position.x * uWX + aCell.x, position.y * h, position.z * uWZ + aCell.y);
  int k = 0;
  for (int i = 0; i < 9; i++) { if (v >= uCuts[i]) k++; }
  vec3 c = uCols[0];
  for (int i = 1; i < 10; i++) { if (i == k) c = uCols[i]; }
  vec3 L = normalize(vec3(-0.4, 0.8, 0.45));
  float l = 0.68 + 0.32 * clamp(dot(normal, L) / 0.8, 0.0, 1.0);
  vCol = c * l;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const FRAG = `precision mediump float; varying vec3 vCol; void main(){ gl_FragColor = vec4(vCol, 1.0); }`;

const wx = ix => (ix / 10 - 10) * COS, wz = iy => iy / 10 - 3.5;   // lon=35, lat=39 merkez
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export function createGL(host, hero, THREE, opts = {}) {
  const canvas = document.createElement('canvas');
  canvas.id = 'stage';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Türkiye’nin 0,1° ızgara hücrelerinden oluşan, eğik görünümlü üç boyutlu harita. Sütun yüksekliği ve rengi seçili göstergenin değerini gösterir.');
  host.prepend(canvas);
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
  catch (e) { canvas.remove(); throw e; }
  const { N, ix, iy, meta } = hero;
  const reduce = !!opts.reduceMotion;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(22, 1, .5, 200);
  const cbs = { hover() {}, select() {} };

  // sütunlar
  const base = new THREE.BoxGeometry(1, 1, 1); base.translate(0, .5, 0);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index; geo.setAttribute('position', base.getAttribute('position')); geo.setAttribute('normal', base.getAttribute('normal'));
  const cell = new Float32Array(N * 2), from = new Float32Array(N), to = new Float32Array(N);
  for (let i = 0; i < N; i++) { cell[2 * i] = wx(ix[i]); cell[2 * i + 1] = wz(iy[i]); }
  const aFrom = new THREE.InstancedBufferAttribute(from, 1), aTo = new THREE.InstancedBufferAttribute(to, 1);
  aFrom.setUsage(THREE.DynamicDrawUsage); aTo.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2));
  geo.setAttribute('aFrom', aFrom); geo.setAttribute('aTo', aTo);
  geo.instanceCount = N;
  const cuts = new Array(9).fill(1e9), cols = Array.from({ length: 10 }, () => new THREE.Vector3());
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
    uniforms: { uMix: { value: 1 }, uScale: { value: .02 }, uWX: { value: .1 * COS * .95 }, uWZ: { value: .1 * .95 }, uCuts: { value: cuts }, uCols: { value: cols } },
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; scene.add(mesh);

  // sınırlar
  const lineVerts = (rings, y) => {
    const out = [];
    for (const r of rings) for (let k = 1; k < r.length; k++) {
      out.push((r[k - 1][0] / 100 - 35) * COS, y, 39 - r[k - 1][1] / 100, (r[k][0] / 100 - 35) * COS, y, 39 - r[k][1] / 100);
    }
    return new THREE.Float32BufferAttribute(out, 3);
  };
  const lg = (rings, y, color, op) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', lineVerts(rings, y));
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: op < 1, opacity: op })); scene.add(l); return l;
  };
  lg(meta.provinces, .016, 0x162e40, .22);
  lg(meta.outline, .02, 0x162e40, 1);

  // seçim işareti
  const mk = new THREE.BufferGeometry(); mk.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
  const marker = new THREE.LineSegments(mk, new THREE.LineBasicMaterial({ color: 0xa7311d, depthTest: false })); marker.visible = false; marker.renderOrder = 5; scene.add(marker);
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3), 3));
  const dot = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xa7311d, size: 9, sizeAttenuation: false, depthTest: false })); dot.renderOrder = 6; dot.visible = false; scene.add(dot);

  // durum
  let mode = null, t0 = 0, dur = 0, mixV = 1, tweening = false, selCell = -1, dirty = true;
  let az = 0, el = 60, azU = 0, elU = 0, interacting = false;
  const target = new THREE.Vector3(0, .35, .1);
  let W = 1, H = 1, running = false, visible = true, raf = 0, lastT = 0;

  function applyRamp(r) {
    mode = r;
    for (let i = 0; i < 9; i++) cuts[i] = i < r.cuts.length ? r.cuts[i] : 1e9;
    for (let i = 0; i < 10; i++) { const h = r.cols[Math.min(i, r.cols.length - 1)]; const c = hex(h); cols[i].set(c[0], c[1], c[2]); }
  }
  const cur = i => from[i] + (to[i] - from[i]) * (tweening ? ease(mixV) : 1);

  function setValues(v, m, o = {}) {
    // mevcut (ara) durumu yeni başlangıç yap
    const e = tweening ? ease(mixV) : 1;
    for (let i = 0; i < N; i++) { from[i] = from[i] + (to[i] - from[i]) * e; to[i] = v[i]; }
    aFrom.needsUpdate = true; aTo.needsUpdate = true;
    applyRamp(m);
    const d = reduce ? 0 : (o.duration ?? 700);
    if (d <= 0) { mixV = 1; tweening = false; for (let i = 0; i < N; i++) from[i] = to[i]; aFrom.needsUpdate = true; mat.uniforms.uMix.value = 1; }
    else { mixV = 0; dur = d; t0 = performance.now(); tweening = true; mat.uniforms.uMix.value = 0; }
    mat.uniforms.uScale.value = m.hscale;
    dirty = true; kick();
  }

  function layoutCamera() {
    const r = host.getBoundingClientRect();
    W = Math.max(200, r.width); H = Math.max(160, r.height);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix(); dirty = true;
  }
  function place(time) {
    const sway = reduce || interacting ? 0 : Math.sin(time / 1000 / 9 * Math.PI * 2) * 3.2;
    const a = (az + azU + sway) * Math.PI / 180, e = Math.max(28, Math.min(80, el + elU)) * Math.PI / 180;
    const vt = Math.tan(camera.fov * Math.PI / 360);
    const halfW = 7.7, halfH = 3.5 * Math.sin(e) + 2.1 * Math.cos(e) + .3;
    const dist = Math.max(halfW * 1.16 / (vt * camera.aspect), halfH * 1.12 / vt);
    camera.position.set(target.x + dist * Math.cos(e) * Math.sin(a), target.y + dist * Math.sin(e), target.z + dist * Math.cos(e) * Math.cos(a));
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }
  function frame(now) {
    raf = 0;
    if (tweening) { mixV = Math.min(1, (now - t0) / dur); mat.uniforms.uMix.value = mixV; dirty = true; if (mixV >= 1) { tweening = false; for (let i = 0; i < N; i++) from[i] = to[i]; aFrom.needsUpdate = true; mat.uniforms.uMix.value = 1; } }
    const animating = !reduce && visible && !document.hidden;
    if (animating || dirty) { place(now); updateMarker(); renderer.render(scene, camera); dirty = false; }
    if (tweening || animating) raf = requestAnimationFrame(frame);
    else running = false;
  }
  function kick() { if (!raf) { running = true; raf = requestAnimationFrame(frame); } }

  function updateMarker() {
    if (selCell < 0) { marker.visible = false; dot.visible = false; return; }
    const h = Math.max(.012, cur(selCell) * mat.uniforms.uScale.value);
    const x = cell[2 * selCell], z = cell[2 * selCell + 1], top = Math.max(h, 0) + .012;
    const p = mk.getAttribute('position');
    p.array.set([x, top, z, x, top + 1.15, z, x - .1, top + .01, z, x + .1, top + .01, z]);
    p.needsUpdate = true; marker.visible = true;
    const q = dg.getAttribute('position'); q.array.set([x, top + 1.15, z]); q.needsUpdate = true; dot.visible = true;
  }

  // seçme: ışın boyunca ilerleyip ilk sütuna çarp
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(px, py) {
    ndc.set(px / W * 2 - 1, -(py / H) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction, sc = mat.uniforms.uScale.value;
    const ytop = 3.2; if (d.y >= -1e-4) return -1;
    let t = (ytop - o.y) / d.y; const step = .035; let prev = -1;
    for (let n = 0; n < 900; n++, t += step) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y < -2.2) break;
      const ci = Math.round(((x / COS) + 10 - 0) * 10), cj = Math.round((z + 3.5) * 10);
      if (ci < 0 || ci >= hero.W || cj < 0 || cj >= hero.H) continue;
      const k = hero.grid[cj * hero.W + ci]; if (k < 0) continue;
      const h = cur(k) * sc;
      if (h >= 0 ? (y <= Math.max(h, .012) && y >= -.02) : (y <= .012 && y >= h)) return k;
    }
    return -1;
  }
  const pos = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  // etkileşim: yatay sürükleme dönüş; fare ile dikey sürükleme eğim
  let drag = null;
  canvas.addEventListener('pointerdown', e => {
    drag = { x: e.clientX, y: e.clientY, azU, elU, moved: false, id: e.pointerId, touch: e.pointerType === 'touch' };
  });
  canvas.addEventListener('pointermove', e => {
    const [x, y] = pos(e);
    if (drag && e.pointerId === drag.id) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 6) { drag.moved = true; interacting = true; try { canvas.setPointerCapture(e.pointerId); } catch (_) {} cbs.hover(-1, 0, 0); }
      if (drag.moved) {
        azU = Math.max(-45, Math.min(45, drag.azU - dx * .25));
        if (!drag.touch) elU = Math.max(-24, Math.min(28, drag.elU + dy * .2));
        dirty = true; kick(); return;
      }
    }
    if (e.pointerType !== 'touch') cbs.hover(pick(x, y), x, y);
  });
  const end = e => {
    if (!drag) return;
    const wasMoved = drag.moved; const [x, y] = pos(e);
    if (!wasMoved && e.type === 'pointerup') { const c = pick(x, y); if (c >= 0) { cbs.select(c); cbs.hover(c, x, y); } }
    drag = null; interacting = false; dirty = true; kick();
  };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') cbs.hover(-1, 0, 0); });
  canvas.addEventListener('dblclick', () => { azU = 0; elU = 0; dirty = true; kick(); });

  const ro = new ResizeObserver(() => { layoutCamera(); kick(); }); ro.observe(host);
  const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) kick(); }); io.observe(host);
  const vis = () => { if (!document.hidden) kick(); }; document.addEventListener('visibilitychange', vis);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); opts.onLost && opts.onLost(); });
  layoutCamera(); kick();

  return {
    kind: 'gl',
    setValues, setSelected(i) { selCell = i; dirty = true; kick(); },
    onHover(f) { cbs.hover = f; }, onSelect(f) { cbs.select = f; },
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', vis); geo.dispose(); mat.dispose(); renderer.dispose(); canvas.remove(); },
  };
}
