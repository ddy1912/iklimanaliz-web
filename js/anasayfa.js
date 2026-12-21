import { loadHero, makeRamp, fmtN, fmtD, sgn } from './data.js';
import { create2D } from './plate-2d.js';

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.min.js';
const $ = id => document.getElementById(id);

(async function main() {
  let hero;
  try { hero = await loadHero('./'); }
  catch (e) { console.error(e); $('readout').textContent = 'Veri açılamadı. Sayfayı yenileyin ya da atlasa gidin.'; for (const id of ['r1v', 'r2v', 'r3v', 'r4v']) $(id).textContent = '–'; return; }
  const { meta, N, Y0, Y1 } = hero;
  const IND = meta.indicators;
  const RAMP = { tmean: makeRamp(IND.tmean), tr: makeRamp(IND.tr) };

  // ---- durum ----
  const st = { ind: 'tmean', year: Y1, sel: -1, flat: false, playing: false };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lowEnd = (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2)
    || (matchMedia('(pointer: coarse)').matches && (navigator.hardwareConcurrency || 8) <= 4 && (navigator.deviceMemory || 4) <= 3);
  const params = new URLSearchParams(location.search);
  let glOK = true, THREE = null, plate = null, plateKind = '';
  st.flat = (reduce || lowEnd) && params.get('3b') !== '1' || params.get('duz') === '1';
  const yr = +params.get('yil'); if (yr >= Y0 && yr <= Y1) st.year = yr;
  if (params.get('g') === 'tr') st.ind = 'tr';
  $('month').min = Y0; $('month').max = Y1;

  // ---- il merkezleri (v2 ile aynı liste; il ağırlık merkezi değil, il merkezi şehir) ----
  const cityOrder = meta.cities.map((c, i) => [c[0], i]).sort((a, b) => a[0].localeCompare(b[0], 'tr'));
  for (const sel of [$('city'), $('city2')]) {
    for (const [n, i] of cityOrder) sel.add(new Option(n, i));
    const o = new Option('Haritadan seçilen hücre', 'map'); o.disabled = true; sel.add(o);
  }
  const cityCell = idx => hero.nearestCell(meta.cities[idx][1], meta.cities[idx][2]);
  const cLabel = i => { const nc = hero.nearestCity(hero.lon[i], hero.lat[i]); return { name: meta.cities[nc.index][0], km: nc.km, idx: nc.index }; };
  const coord = i => fmtD(hero.lat[i], 1) + '°K ' + fmtD(hero.lon[i], 1) + '°D';

  // ---- değerler ----
  const vals = () => { const f = hero.frameOf(st.ind, st.year), v = new Int16Array(N); for (let i = 0; i < N; i++) v[i] = f[i]; return v; };
  const real = (ind, year, i) => hero.frameOf(ind, year)[i] * IND[ind].scale;
  const unitTxt = ind => IND[ind].unit;
  const dec = ind => (ind === 'tmean' ? 1 : 0);
  const meanOf = (ind, y) => IND[ind].series[y - Y0];

  function buildLegend() {
    const r = RAMP[st.ind], lg = $('legend'), ind = IND[st.ind];
    lg.style.gridTemplateColumns = 'repeat(' + r.cols.length + ',1fr)';
    lg.innerHTML = r.cols.map((c, i) => '<span><b style="background:' + c + '"></b>' + r.labels[i] + '</span>').join('');
    lg.setAttribute('data-unit', ind.unit + ', 1991–2020 normalinden fark');
  }
  function sparkline() {
    const ind = IND[st.ind], s = ind.series, n = s.length, W = 420, H = 64, pad = 4;
    const lo = Math.min(...s), hi = Math.max(...s), a = Math.min(lo, -.001), b = Math.max(hi, .001);
    const x = i => pad + i / (n - 1) * (W - 2 * pad), y = v => pad + (1 - (v - a) / (b - a)) * (H - 2 * pad);
    const k = st.year - Y0, bw = (W - 2 * pad) / n * .7;
    let bars = ''; s.forEach((v, i) => { const c = v >= 0 ? '#d6604d' : '#4393c3', y0 = y(0), y1 = y(v); bars += `<rect x="${(x(i) - bw / 2).toFixed(1)}" y="${Math.min(y0, y1).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(.6, Math.abs(y0 - y1)).toFixed(1)}" fill="${c}" fill-opacity="${i === k ? 1 : .55}"/>`; });
    $('spark').innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" width="100%" height="${H}" aria-hidden="true"><line x1="${pad}" x2="${W - pad}" y1="${y(0)}" y2="${y(0)}" stroke="#162e40" stroke-width=".8"/>${bars}<line x1="${x(k)}" x2="${x(k)}" y1="0" y2="${H}" stroke="#162e40" stroke-width="1.2"/></svg>`;
    const v = s[k];
    $('sparkL').innerHTML = '<b>Türkiye ortalaması, ' + st.year + ':</b> ' + sgn(v, dec(st.ind) + 1) + ' ' + ind.unit + ' <span>1991–2020 normalinden · ' + Y0 + '–' + Y1 + ' serisi</span>';
    $('spark').setAttribute('aria-label', 'Türkiye ortalaması anomali serisi ' + Y0 + '–' + Y1 + '; ' + st.year + ': ' + sgn(v, dec(st.ind) + 1) + ' ' + ind.unit);
  }
  function readout() {
    const el = $('readout');
    if (st.sel < 0) { el.textContent = 'Bir hücreye dokunun ya da konum seçin.'; return; }
    const i = st.sel, c = cLabel(i), v = real(st.ind, st.year, i), u = unitTxt(st.ind), d = dec(st.ind);
    el.innerHTML = '<b>' + c.name + '</b> il merkezine ≈ ' + fmtN(c.km) + ' km · ' + coord(i) + '<br>' + IND[st.ind].label + ', ' + st.year + ': <b>' + sgn(v, d + (st.ind === 'tmean' ? 1 : 0)) + '</b> ' + u;
  }
  function updateUI() {
    const ind = IND[st.ind];
    $('indDef').innerHTML = '<b>' + ind.label + '.</b> ' + ind.long + '. Sütun yüksekliği ve rengi aynı değeri gösterir; normalin altındaki hücreler aşağı doğru uzar.';
    $('plateTitle').innerHTML = '<b>' + ind.label + ' · ' + st.year + '</b>' + ind.unit + ', 1991–2020 normaline göre';
    $('monthOut').textContent = st.year; $('month').value = st.year;
    buildLegend(); readout(); sparkline();
  }
  function push(o = {}) { if (!plate) return; plate.setValues(vals(), RAMP[st.ind], o); updateUI(); }

  // ---- renderer seçimi ----
  async function mount() {
    if (plate) { plate.destroy(); plate = null; }
    $('fallbackMsg').hidden = true;
    let used = '2d';
    if (!st.flat && glOK) {
      try {
        if (!THREE) THREE = await Promise.race([import(THREE_URL), new Promise((_, rej) => setTimeout(() => rej(new Error('three.js zaman aşımı')), 8000))]);
        const { createGL } = await import('./plate-gl.js');
        plate = createGL($('plate'), hero, THREE, { reduceMotion: reduce, onLost: () => { glOK = false; st.flat = true; mount(); } });
        used = 'gl';
      } catch (e) { console.warn('3B görünüm açılamadı, düz haritaya geçildi:', e); glOK = false; plate = null; }
    }
    if (!plate) plate = create2D($('plate'), hero);
    plateKind = used; wire();
    const fb = $('fallbackMsg'); fb.hidden = true;
    if (used === '2d' && !glOK) { fb.hidden = false; fb.textContent = '3B görünüm bu cihazda açılamadı; düz harita gösteriliyor.'; }
    const flatBtn = $('flat'); flatBtn.hidden = !glOK && used === '2d';
    flatBtn.textContent = used === 'gl' ? 'Düz harita' : '3B görünüm'; flatBtn.setAttribute('aria-pressed', used === 'gl' ? 'false' : 'true');
    $('caption').innerHTML = 'ERA5-Land, 0,1°, ' + Y0 + '–' + Y1 + ' · yıllık değerler, ' + meta.clock + ' · Her sütun bir hücredir; ' + (used === 'gl' ? 'sürükleyerek döndürün, çift tıklayarak sıfırlayın.' : 'bir hücreye dokunarak değerini görün.');
    if (used === 'gl' && !reduce) plate.setValues(new Int16Array(N), RAMP[st.ind], { duration: 0 });
    push({ duration: used === 'gl' && !reduce ? 1700 : 0 });
    plate.setSelected(st.sel);
  }

  const tip = $('tip');
  function wire() {
    plate.onHover((i, x, y) => {
      if (i < 0) { tip.hidden = true; return; }
      const c = cLabel(i), v = real(st.ind, st.year, i);
      tip.innerHTML = '<b>' + c.name + '</b> yakını · ' + coord(i) + '<br>' + st.year + ': ' + sgn(v, dec(st.ind) + (st.ind === 'tmean' ? 1 : 0)) + ' ' + unitTxt(st.ind);
      tip.hidden = false;
      const w = $('plate').clientWidth, tw = tip.offsetWidth, th = tip.offsetHeight;
      tip.style.left = Math.min(w - tw - 6, Math.max(6, x + 14)) + 'px'; tip.style.top = Math.max(6, y - th - 14) + 'px';
    });
    plate.onSelect(i => select(i, true));
  }

  // ---- seçim ----
  function select(i, fromMap, cityIdx) {
    st.sel = i; plate && plate.setSelected(i);
    for (const s of [$('city'), $('city2')]) s.value = fromMap ? 'map' : String(cityIdx);
    readout(); facts();
  }
  function onCity(e) { const idx = +e.target.value; select(cityCell(idx), false, idx); }
  $('city').addEventListener('change', onCity); $('city2').addEventListener('change', onCity);

  // ---- uzun kayıttan (hepsi hero.bin / hero.json'dan, tarayıcıda) ----
  function facts() {
    const t = IND.tmean, c81 = t.cells['1981-2025'], pct = 100 * c81.sig / c81.tested;
    $('r1v').innerHTML = sgn(t.slope1981, 2) + ' °C / 10 yıl';
    $('r1n').textContent = 'Türkiye ortalamasının Theil–Sen eğimi. 1950–2025 için ' + sgn(t.slope1950, 2) + ' °C / 10 yıl; 1979 öncesinde yeniden analiz daha belirsiz olduğundan 1981–2025 daha güvenilirdir.';
    $('r2v').textContent = t.warmest.join(', ');
    $('r2n').textContent = 'Sıralama: en sıcaktan başlayarak. Yıllık ortalama sıcaklık anomalisi ' + t.warmest.map(y => sgn(t.series[y - Y0], 2)).join(', ') + ' °C (1991–2020 normaline göre).';
    $('r3v').innerHTML = '%' + fmtD(pct, 0) + ' <small>' + fmtN(c81.sig) + ' / ' + fmtN(c81.tested) + ' hücre</small>';
    $('r3n').textContent = 'Anlamlı ısınan hücre: yanlış keşif oranı denetiminden (FDR, α = 0,10) sonra anlamlı artış. ' + (c81.down ? fmtN(c81.down) + ' hücrede anlamlı azalış var.' : 'Anlamlı azalış gösteren hücre yok.');
    const i = st.sel; if (i < 0) return;
    const ser = hero.cellSeries('tmean', i), sl = hero.sen(ser, 1981, Y1), v = ser[Y1 - Y0], c = cLabel(i);
    const place = $('city2').value === 'map' ? 'Seçilen hücrede (' + coord(i) + ')' : c.name + ' il merkezine en yakın hücrede';
    $('r4v').innerHTML = sgn(sl, 2) + ' °C / 10 yıl';
    $('r4n').textContent = place + ', 1981–2025 eğimi; ' + Y1 + ' anomalisi ' + sgn(v, 1) + ' °C. Tek ızgara hücresidir, il ortalaması değildir.';
  }

  // ---- denetimler ----
  document.querySelectorAll('[data-ind]').forEach(b => b.addEventListener('click', () => {
    st.ind = b.dataset.ind; document.querySelectorAll('[data-ind]').forEach(x => x.setAttribute('aria-pressed', x === b)); push(); }));
  $('month').addEventListener('input', e => { stop(); st.year = +e.target.value; push({ duration: 350 }); });
  let timer = 0;
  function stop() { clearInterval(timer); timer = 0; st.playing = false; $('play').textContent = 'Oynat'; $('play').setAttribute('aria-pressed', 'false'); $('play').setAttribute('aria-label', 'Yılları sırayla oynat'); }
  $('play').addEventListener('click', () => {
    if (st.playing) { stop(); return; }
    st.playing = true; $('play').textContent = 'Durdur'; $('play').setAttribute('aria-pressed', 'true'); $('play').setAttribute('aria-label', 'Oynatmayı durdur');
    if (st.year >= Y1) { st.year = Y0; push({ duration: 0 }); }
    const step = plateKind === 'gl' && !reduce ? 330 : 420;
    timer = setInterval(() => { if (st.year >= Y1) { stop(); return; } st.year++; push({ duration: plateKind === 'gl' ? step - 40 : 0 }); }, step);
  });
  $('flat').addEventListener('click', async () => { stop(); st.flat = plateKind === 'gl'; if (st.flat === false) glOK = true; await mount(); });

  // ---- başlat ----
  const ck = cityOrder.find(([n]) => n === 'Kırşehir') || cityOrder[0];
  select(cityCell(ck[1]), false, ck[1]);
  await mount();
  window.__home = { st, push, select, hero };
})();
