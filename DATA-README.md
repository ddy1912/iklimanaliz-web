# İklimAnaliz ana sayfa (önizleme)

Bu klasör canlı siteyi değiştirmez; `atlas.iklimanaliz.com.tr/anasayfa/` altında yayımlanan bir önizlemedir. Atlas dosyalarına dokunmaz, atlastan bağlanmaz (`noindex`).

- `index.html`, `css/anasayfa.css`, `js/` (ES modülleri), `fonts/` (Newsreader, IBM Plex Sans; OFL, kendi sunucumuzda), `assets/` (açık zemin logo)
- three.js: `cdn.jsdelivr.net/npm/three@0.180.0` (sabit sürüm). Yüklenemezse, WebGL yoksa, `prefers-reduced-motion` açıksa veya düşük donanımda düz harita (Canvas 2B) gösterilir. `?duz=1` düz haritayı zorlar.
- Sayfadaki hiçbir sayı sentetik değildir. “Bugünün verisi” `data/hero.bin` içinden tarayıcıda hesaplanır.

## Hero veri dosyası: `data/hero.bin` + `data/hero.json`

1950–2025 yıllık anomali (1991–2020 normaline göre), Türkiye maskesi içindeki 7.958 hücre. Kaynak `veri/indisler/` (atlas v2 veri paketi); yeniden üretmek: `cd data && python3 build_hero.py` (numpy gerekir).

`hero.bin` (küçük uç, little-endian): `IKH1`, uint16 N, uint16 F, N × uint8 `ix` (lon = 25,0 + ix × 0,1), N × uint8 `iy` (lat = 42,5 − iy × 0,1), sonra F × N × **int8**. Çerçeve sırası `hero.json` `frames` ile aynıdır: önce `tmean` 1950…2025, sonra `tr` 1950…2025. Gerçek değer = ham × `indicators[ind].scale` (`tmean`: 0,05 °C; `tr`: 0,5 gün).

`hero.json`: `indicators` (etiket, birim, `scale`, Türkiye ortalaması `series`, Sen eğimleri, en sıcak yıllar, FDR anlamlı hücre sayıları), `frames`, `cities` (81 il MERKEZİ `[ad, lon, lat]`; `v2/data/iller.json`, il ağırlık merkezi değildir), `outline`, `provinces`.

Sayfadaki sayılar bu dosyalardan gelir; ek olarak `?3b=1` düşük donanım denetimini aşıp 3B görünümü zorlar, `?duz=1` düz haritayı zorlar, `?yil=1976&g=tr` yıl ve göstergeyi seçer.
