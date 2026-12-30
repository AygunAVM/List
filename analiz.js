// ═══════════════════════════════════════════════════════════════
//  V12.15 — ANALİZ (Admin → 📈 Analiz)  · yeni düzen
//   Kaynak  : CİRO / ADET = gerçek satışlar (sales + sevkiyat iptal/iade durumu)
//             Müşteri ilgisi (bakılan ürün, satışsız ayrılan, saat) = oturum kaydı (yalnız bu amaçla)
//   Sekmeler: Özet · Ürün & Fiyat · Personel · Zaman & Kaçan
//   Veri    : Firestore okuması tarih aralığı başına bir kez (15 dk önbellek); "Yenile" önbelleği atlar.
// ═══════════════════════════════════════════════════════════════
const W = window, $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const N = v => Math.round(Number(v) || 0).toLocaleString('tr-TR');
const TL = v => '₺' + N(v);
const r1 = v => Math.round(v * 10) / 10;
const kopru = () => W._svkBridge || null;
const Y = () => W.AnalizYardim || {};
const GUN = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const HAREKETSIZ = 'Hareketsizlik (Arka Plan)';

// ── tarih yardımcıları (İstanbul) ──
const bugunStr = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const tarihEkle = (t, n) => { const d = new Date(t + 'T12:00:00+03:00'); d.setUTCDate(d.getUTCDate() + n); return d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }); };
const gunFark = (a, b) => Math.round((new Date(b + 'T12:00:00+03:00') - new Date(a + 'T12:00:00+03:00')) / 86400000);
const tsTarih = ts => new Date(ts).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const tsSaat = ts => (parseInt(new Date(ts).toLocaleString('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', hour12: false }), 10) || 0) % 24;
const haftaGunu = t => new Date(t + 'T12:00:00+03:00').getDay();
const tarihGoster = t => { const [y, m, d] = String(t).split('-'); return d + '.' + m + '.' + y; };

const D = { tip: '30', bas: '', bit: '', nokta: 'hepsi', sekme: 'ozet', gun: 'hepsi', stokEsik: 1000, acik: {} };
const onbellek = {};
let veri = null, yukleniyor = false, hata = '', istek = 0;

function aralikAyarla(tip) {
  const bg = bugunStr();
  D.tip = tip;
  if (tip === 'bugun') { D.bas = bg; D.bit = bg; }
  else if (tip === 'dun') { D.bas = tarihEkle(bg, -1); D.bit = D.bas; }
  else if (tip === 'ay') { D.bas = bg.slice(0, 8) + '01'; D.bit = bg; }
  else if (tip === 'tum') { D.bas = tarihEkle(bg, -364); D.bit = bg; }   // en fazla 1 yıl (okuma maliyeti)
  else if (tip !== 'ozel') { const n = parseInt(tip, 10) || 30; D.bas = tarihEkle(bg, -(n - 1)); D.bit = bg; }
}

// ── satış yardımcıları ──
// V14.18: tek ciro tanımı = damga.toplamKdvsiz (Ana ekran ile aynı); tam 3P satışlar dahil. Tahsilat (KDV dahil) ayrı hesaplanır.
const damgaOf = s => { try { return W.PrimAdmin && W.PrimAdmin.satisDamga ? W.PrimAdmin.satisDamga(s) : null; } catch (_e) { return null; } };
const tahsilatTutar = s => { const f = s && s.fiyat; if (f && f.odeme && Number(f.odeme.toplam) > 0) return Number(f.odeme.toplam) + (Number(f.disToplam) || 0); return Number(s && s.nakit) || 0; };
const satisTutar = s => { const d = damgaOf(s); if (d && isFinite(Number(d.toplamKdvsiz))) return Number(d.toplamKdvsiz); return tahsilatTutar(s); };
const kalemler = s => {
  const dg = damgaOf(s); if (dg && Array.isArray(dg.kalemler) && dg.kalemler.length) return dg.kalemler.map(k => ({ urun: String(k.ad || k.urun || ''), kod: String(k.kod || ''), adet: Number(k.adet) > 0 ? Number(k.adet) : 1, liste: Number(k.listeKdvsiz) || 0, net: Number(k.netKdvsiz) || 0 }));
  const f = s && s.fiyat;
  if (f && Array.isArray(f.kalemler) && f.kalemler.length) return f.kalemler.map(k => ({ urun: String(k.urun || ''), kod: String(k.kod || ''), adet: Number(k.adet) > 0 ? Number(k.adet) : 1, liste: Number(k.liste) || 0, net: Number(k.net) || 0 }));
  return (s.urunler || []).map(u => { const l = Number(u.nakit || u.fiyat) || 0; return { urun: String(u.urun || ''), kod: String(u.kod || ''), adet: Number(u.adet) > 0 ? Number(u.adet) : 1, liste: l, net: Math.max(0, l - (Number(u.itemDisc) || 0)) }; });
};
const odemeTip = s => {
  const f = s.fiyat, t = f && f.odeme && f.odeme.tip ? String(f.odeme.tip) : '';
  const m = String(s.method || '').toLocaleLowerCase('tr-TR');
  if (t === 'nakit' || (!t && /nakit|havale|eft/.test(m))) return 'Nakit / Havale';
  if (/taksit|kredi|kart|vade/.test(t + ' ' + m)) return t === 'tek' || /tek çekim|tek cekim/.test(m) ? 'Kart · Tek çekim' : 'Kart · Taksit';
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Diğer';
};
const kisiAd = s => String(s.userAd || '').trim() || String(s.user || '—').split('@')[0];
const nokta = s => String(s.satisNoktasi || '').trim() || 'Belirtilmemiş';

// ── veri yükleme ──
async function yukle(force, C = D) {
  const b = kopru(); if (!b) throw new Error('Veri bağlantısı hazır değil');
  const uz = gunFark(C.bas, C.bit) + 1, oncBas = tarihEkle(C.bas, -uz), key = oncBas + '|' + C.bit;
  const o = onbellek[key];
  if (!force && o && Date.now() - o.t < 900000) return o;
  const bas = new Date(oncBas + 'T00:00:00+03:00'), son = new Date(tarihEkle(C.bit, 1) + 'T00:00:00+03:00');
  const [sn, sv] = await Promise.all([
    b.getDocs(b.query(b.collection(b.db, 'sales'), b.where('ts', '>=', bas.toISOString()), b.where('ts', '<', son.toISOString()))),
    b.getDocs(b.query(b.collection(b.db, 'sevkiyatlar'), b.where('ts', '>=', bas.getTime()), b.where('ts', '<', son.getTime()))).catch(() => null)
  ]);
  const svk = new Map(); if (sv) sv.docs.forEach(d => { const x = d.data(); svk.set(x.saleNo || d.id, x); });
  const hepsi = sn.docs.map(d => ({ ...d.data(), id: d.id })).filter(s => !s.tip || s.tip === 'satis');
  hepsi.forEach(s => { if (!String(s.satisNoktasi || '').trim()) { const x = svk.get(s.id); if (x && String(x.satisNoktasi || '').trim()) s.satisNoktasi = String(x.satisNoktasi).trim(); } });   // V12.63: satış kaydında nokta boşsa sevkiyat kaydındaki nokta sayılır
  const gecerli = [], iptal = [];
  hepsi.forEach(s => { const x = svk.get(s.id); (s.iptal || (x && (x.iptal || x.iade || x.silindi)) ? iptal : gecerli).push(s); });
  let urunler = W._cachedUrunler || [];
  if (!urunler.length && Y().urunler) { try { urunler = await Y().urunler(); } catch (_e) { /* ürün listesi yok → stok/gam gösterilmez */ } }
  let oturum = [];
  if (Y().oturumlar) { try { oturum = await Y().oturumlar(C.bas, C.bit); } catch (_e) { oturum = []; } }
  const sonuc = { t: Date.now(), gecerli, iptal, urunler, oturum, oncBas };
  const ks = Object.keys(onbellek); if (ks.length >= 6) delete onbellek[ks.sort((x, y) => onbellek[x].t - onbellek[y].t)[0]];
  onbellek[key] = sonuc; return sonuc;
}

// ── hesaplar ──
function hesapla(ham, C = D) {
  const aralikta = (s, bas, bit) => { const t = tsTarih(s.ts); return t >= bas && t <= bit; };
  const nk = s => C.nokta === 'hepsi' || nokta(s) === C.nokta;
  const cur = ham.gecerli.filter(s => aralikta(s, C.bas, C.bit) && nk(s));
  const onc = ham.gecerli.filter(s => aralikta(s, ham.oncBas, tarihEkle(C.bas, -1)) && nk(s));
  const iptal = ham.iptal.filter(s => aralikta(s, C.bas, C.bit) && nk(s));
  const ozet = l => { const ciro = l.reduce((a, s) => a + satisTutar(s), 0), kalem = l.reduce((a, s) => a + kalemler(s).reduce((x, k) => x + k.adet, 0), 0); return { adet: l.length, ciro, sepet: l.length ? ciro / l.length : 0, kalem, kalemOrt: l.length ? kalem / l.length : 0 }; };
  const A = ozet(cur), B = ozet(onc);
  const noktalar = [...new Set(ham.gecerli.filter(s => aralikta(s, C.bas, C.bit)).map(nokta))].sort();
  const grup = (l, fn) => { const m = {}; l.forEach(s => { const k = fn(s); (m[k] = m[k] || []).push(s); }); return Object.entries(m).map(([k, v]) => ({ ad: k, ...ozet(v), liste: v })).sort((a, b) => b.ciro - a.ciro); };
  const odeme = grup(cur, odemeTip).map(g => ({ ...g, ciro: g.liste.reduce((q, s) => q + tahsilatTutar(s), 0) })).sort((x, y) => y.ciro - x.ciro),  mag = grup(cur, nokta), kisi = grup(cur, s => String(s.user || '—').toLowerCase());
  kisi.forEach(k => { k.gorunen = kisiAd(k.liste[0]); k.eposta = k.ad; });
  // günlük
  const gunluk = {}; for (let t = C.bas, i = 0; t <= C.bit && i < 800; t = tarihEkle(t, 1), i++) gunluk[t] = 0;
  cur.forEach(s => { const t = tsTarih(s.ts); gunluk[t] = (gunluk[t] || 0) + satisTutar(s); });
  // ürün
  const urunBilgi = {}; (ham.urunler || []).forEach(p => { const kod = String(p.Kod || p.kod || ''); if (kod) urunBilgi[kod] = { ad: p.Ürün || p.Urun || p['Ürün Adı'] || '', gam: p['Ürün Gamı'] || p['Urun Gami'] || '', stok: Number(p.Stok || p.stok || 0), nakit: parseFloat(p.Nakit || p.nakit || 0) || 0 }; });
  const urunAd = (ham.urunler || []).reduce((m, p) => { const keys = Object.keys(p), uk = keys.find(k => /^[uü]r[uü]n$/i.test(k)); const kod = String(p.Kod || p.kod || ''); if (uk && p[uk] && kod) m[kod] = p[uk]; return m; }, {});
  const urun = {}; let topListe = 0, topNet = 0;
  cur.forEach(s => kalemler(s).forEach(k => {
    const key = k.urun || k.kod; if (!key) return;
    const u = urun[key] = urun[key] || { ad: key, kod: k.kod, adet: 0, ciro: 0, liste: 0, blur: 0 };
    u.adet += k.adet; u.ciro += k.net; u.liste += k.liste; topListe += k.liste; topNet += k.net;
  }));
  const gamOf = kod => (urunBilgi[kod] && urunBilgi[kod].gam) || '';
  const gam = {}; cur.forEach(s => kalemler(s).forEach(k => { const g = gamOf(k.kod) || 'Diğer'; gam[g] = gam[g] || { ad: g, adet: 0, ciro: 0 }; gam[g].adet += k.adet; gam[g].ciro += k.net; }));
  const gunUygun = t => C.gun === 'hepsi' || (C.gun === 'haftaici' && haftaGunu(t) >= 1 && haftaGunu(t) <= 5) || (C.gun === 'haftasonu' && (haftaGunu(t) === 0 || haftaGunu(t) === 6));
  // oturum (yalnız saha/satış rolü)
  const hr = Y().haric ? Y().haric() : [], hariciMi = ad => Y().haricMi ? Y().haricMi(ad, hr) : false;
  const logs = (ham.oturum || []).filter(l => (l.funnelRol || 'saha') === 'saha');
  // V12.64: blur = "ham fiyat bakışı" (müşteri ilgisi SAYILMAZ). Gerçek temas = sepeti olan oturum.
  let oturumN = 0, satissiz = 0, temasN = 0, temasSatis = 0, hamN = 0, otoN = 0, temasBilinmez = 0, sepetVeri = false; const nedenler = {}; let nedenYok = 0;
  const pers = {}, saatTemas = Array(24).fill(0), notlar = [], persKey = l => String(l.personelId || '').toLowerCase() || String(l.personelAd || '').trim();
  const pOf = l => { const k = persKey(l); return (pers[k] = pers[k] || { oturum: 0, temas: 0, satis: 0, ham: 0, oto: 0 }); };
  const saatTemasEkle = (h, n) => { if (h >= 0 && h <= 23 && n > 0) saatTemas[h] += n; };
  logs.forEach(l => {
    if (l.tarih && !gunUygun(l.tarih)) return;
    const P = pOf(l);
    if (l._isAggregate) {
      const on = l._oturumSayisi || 0, oto = l._hareketsizlik || 0, tm = l._sepetOturum, sat = l._satis || 0;
      oturumN += on; satissiz += l._kacti || 0; otoN += oto; P.oturum += on; P.oto += oto; P.satis += sat; temasSatis += sat;
      if (tm != null) { temasN += tm; P.temas += tm; const ham = Math.max(0, on - tm - oto); hamN += ham; P.ham += ham; } else temasBilinmez += on;
      Object.entries(l._saatTemas || {}).forEach(([h, c]) => saatTemasEkle(parseInt(h, 10), c));
      let say = 0; Object.entries(l._kacisNedenleri || {}).forEach(([n, c]) => { say += c; if (n !== 'Belirtilmedi' && n !== HAREKETSIZ) nedenler[n] = (nedenler[n] || 0) + c; else nedenYok += c; });
      nedenYok += Math.max(0, (l._kacti || 0) - say);
      (l._topBlurUrunler || []).forEach(x => { if (x && x.urun) { const u = urun[x.urun] = urun[x.urun] || { ad: x.urun, kod: '', adet: 0, ciro: 0, liste: 0, blur: 0, sepet: 0 }; u.blur += Number(x.sayi || x.blur || x.n || 1) || 1; } });
      (l._topSepetUrunler || []).forEach(x => { if (x && x.urun) { sepetVeri = true; const u = urun[x.urun] = urun[x.urun] || { ad: x.urun, kod: '', adet: 0, ciro: 0, liste: 0, blur: 0, sepet: 0 }; u.sepet = (u.sepet || 0) + (Number(x.sayi) || 1); } });
    } else {
      oturumN++; P.oturum++;
      const oto = l.sonuc === 'kacti' && (l.neden === HAREKETSIZ || (l.neden === 'Sadece Bilgi Aldı' && (Number(l.sure) || 0) >= 3500));   // 1 saat açık kalıp otomatik kapanan eski kayıtlar da otomatik sayılır
      const temas = (Number(l.derinlik) || 0) > 0 || (l.urunler || []).length > 0;
      if (oto) { otoN++; P.oto++; }
      else if (temas) { temasN++; P.temas++; saatTemasEkle(l.saat == null ? -1 : l.saat, 1); } else { hamN++; P.ham++; }
      if (l.sonuc === 'satis') { temasSatis++; P.satis++; }
      if (l.sonuc === 'kacti' && !oto) { satissiz++; if (l.neden && l.neden !== 'Belirtilmedi') { nedenler[l.neden] = (nedenler[l.neden] || 0) + 1; if (l.nedenNotu && notlar.length < 12) notlar.push({ n: l.neden, t: String(l.nedenNotu) }); } else nedenYok++; }
      (l.blurUrunListesi || l.bakilanFiyatlar || []).forEach(a => { if (!a) return; const u = urun[a] = urun[a] || { ad: a, kod: '', adet: 0, ciro: 0, liste: 0, blur: 0, sepet: 0 }; u.blur++; });
      const sp = Array.isArray(l.sepeteEklenenUrunler) && l.sepeteEklenenUrunler.length ? l.sepeteEklenenUrunler : (l.urunler || []).map(x => x && (x.urun || x));
      sp.forEach(a => { if (!a) return; sepetVeri = true; const u = urun[a] = urun[a] || { ad: a, kod: '', adet: 0, ciro: 0, liste: 0, blur: 0, sepet: 0 }; u.sepet = (u.sepet || 0) + 1; });
    }
  });
  // ürün karar grupları
  const liste = Object.values(urun).filter(u => !hariciMi(u.ad));
  const adetler = liste.map(u => u.adet).filter(v => v > 0).sort((x, y) => x - y), cirolar = liste.filter(u => u.adet > 0).map(u => u.ciro).sort((x, y) => x - y);
  const blurler = liste.map(u => u.blur).filter(v => v > 0).sort((x, y) => x - y);
  const satisMed = adetler.length ? adetler[Math.floor(adetler.length / 2)] : 1, ciroMed = cirolar.length ? cirolar[Math.floor(cirolar.length / 2)] : 0, blurMed = blurler.length ? blurler[Math.floor(blurler.length / 2)] : 1;
  const bilgi = u => urunBilgi[u.kod] || Object.values(urunBilgi).find(x => x.ad === u.ad) || {};
  // V12.64: ürün gruplarında blur yerine SATIŞ ve SEPET kullanılır (sepet verisi yoksa ham blur yedek olarak, etiketli)
  const vitrin = liste.filter(u => u.adet >= Math.max(2, satisMed)).sort((x, y) => y.ciro - x.ciro);
  const sessiz = liste.filter(u => u.adet >= 1 && u.adet < Math.max(2, satisMed) && u.ciro >= ciroMed && ciroMed > 0).sort((x, y) => y.ciro - x.ciro);
  const donenKaynak = sepetVeri ? 'sepet' : 'blur';
  const donen = sepetVeri ? liste.filter(u => (u.sepet || 0) >= 2 && u.adet < (u.sepet || 0) * 0.5).sort((x, y) => ((y.sepet || 0) - y.adet) - ((x.sepet || 0) - x.adet))
    : liste.filter(u => u.blur >= Math.max(3, blurMed) && u.adet < Math.max(1, satisMed)).sort((x, y) => y.blur - x.blur);
  const aktifAd = new Set(liste.filter(u => u.adet > 0).flatMap(u => [u.ad, u.kod]));   // hareketsiz stok: yalnız SATIŞA bakar (blur'a bakmaz)
  const olu = Object.entries(urunBilgi).filter(([kod, p]) => p.stok > 0 && p.nakit >= C.stokEsik && !aktifAd.has(kod) && !aktifAd.has(urunAd[kod] || '\u0000') && !hariciMi(urunAd[kod] || ''))
    .map(([kod, p]) => ({ kod, ad: urunAd[kod] || kod, stok: p.stok, nakit: p.nakit, deger: p.stok * p.nakit })).sort((x, y) => y.deger - x.deger);
  // fiyat disiplini
  const indirimli = Object.values(urun).filter(u => u.adet >= 3 && u.liste > 0).map(u => ({ ...u, oran: Math.max(0, (u.liste - u.ciro) / u.liste * 100) })).sort((a, b) => b.oran - a.oran).slice(0, 10);
  const birlikte = Y().birlikte ? Y().birlikte(cur, u => gamOf(u.kod), 8) : [];
  // saat / gün
  const saatSatis = Array(24).fill(0); cur.forEach(s => { if (gunUygun(tsTarih(s.ts))) saatSatis[tsSaat(s.ts)]++; });
  const saatKaybi = saatTemas.map((v, h) => Math.max(0, v - (saatSatis[h] || 0)));   // temas olup satış görünmeyen (yaklaşık)
  const sd = { oturum: saatTemas, kacti: saatKaybi };
  const gunCiro = Array(7).fill(0), gunAdet = Array(7).fill(0); cur.forEach(s => { const g = haftaGunu(tsTarih(s.ts)); gunCiro[g] += satisTutar(s); gunAdet[g]++; });
  const vardiya = temasN && Y().vardiya ? Y().vardiya({ oturum: sd.oturum, kacti: sd.kacti }) : '';
  return { A, B, cur, iptal, noktalar, odeme, mag, kisi, gunluk, urun, gam: Object.values(gam).sort((a, b) => b.ciro - a.ciro), topListe, topNet, vitrin, donen, sessiz, olu, indirimli, birlikte, bilgi,
    oturumN, satissiz, nedenler: Object.entries(nedenler).sort((a, b) => b[1] - a[1]), nedenYok, saatSatis, saatKacti: sd.kacti, gunCiro, gunAdet, vardiya, logs, temasN, temasSatis, hamN, otoN, temasBilinmez, sepetVeri, donenKaynak, pers, saatTemas, notlar };
}

// ── arayüz parçaları ──
const fark = (a, b) => { if (!b) return a ? '<span class="an-d up">yeni</span>' : ''; const p = (a - b) / b * 100; return '<span class="an-d ' + (p >= 0 ? 'up' : 'dn') + '">' + (p >= 0 ? '▲' : '▼') + ' %' + Math.abs(Math.round(p)) + '</span>'; };
const kpi = (et, deg, alt, f) => '<div class="an-kpi"><div class="an-kl">' + et + '</div><div class="an-kv">' + deg + '</div><div class="an-ks">' + (f || '') + (alt ? '<span>' + alt + '</span>' : '') + '</div></div>';
const kart = (bas, ic, not) => '<section class="an-card"><div class="an-ch">' + bas + '</div>' + ic + (not ? '<div class="an-not">' + not + '</div>' : '') + '</section>';
const bar = (ad, deg, maks, sag, renk) => '<div class="an-br"><div class="an-bn">' + ad + '</div><div class="an-bt"><i style="width:' + Math.max(2, maks ? Math.round(deg / maks * 100) : 0) + '%;' + (renk ? 'background:' + renk : '') + '"></i></div><div class="an-bv">' + sag + '</div></div>';
const bos = m => '<div class="an-bos">' + m + '</div>';
const sirala = (acKey, arr, fn, ilk) => { const ac = D.acik[acKey]; const g = ac ? arr : arr.slice(0, ilk || 8); return g.map(fn).join('') + (arr.length > (ilk || 8) ? '<button class="an-more" data-an-ac="' + acKey + '">' + (ac ? 'Daha az göster' : 'Tümünü göster (' + arr.length + ')') + '</button>' : ''); };

function filtrePanel(H) {
  const tipler = [['bugun', 'Bugün'], ['dun', 'Dün'], ['7', '7 gün'], ['30', '30 gün'], ['ay', 'Bu ay'], ['90', '90 gün'], ['tum', '1 yıl']];
  const ch = tipler.map(([k, e]) => '<button class="an-chip' + (D.tip === k ? ' on' : '') + '" data-an-tip="' + k + '">' + e + '</button>').join('');
  const mg = H && H.noktalar.length > 1 ? '<div class="an-row"><span class="an-lb">Mağaza</span>' + ['hepsi', ...H.noktalar].map(n => '<button class="an-chip' + (D.nokta === n ? ' on' : '') + '" data-an-nk="' + esc(n) + '">' + (n === 'hepsi' ? 'Tümü' : esc(n)) + '</button>').join('') + '</div>' : '';
  return '<div class="an-filtre"><div class="an-row">' + ch + '</div><div class="an-row"><span class="an-lb">Özel</span><input type="date" id="an-bas" value="' + D.bas + '"><span>→</span><input type="date" id="an-bit" value="' + D.bit + '"><button class="an-chip" data-an-ozel="1">Uygula</button><button class="an-chip an-yenile" data-an-yenile="1">⟳ Yenile</button></div>' + mg + '</div>';
}
function sekmeler() {
  return '<div class="an-tabs">' + [['ozet', 'Özet'], ['urun', 'Ürün & Fiyat'], ['personel', 'Personel'], ['zaman', 'Zaman & Kaçan'], ['okuma', '📈 Okuma']].map(([k, e]) => '<button class="an-tab' + (D.sekme === k ? ' on' : '') + '" data-an-sk="' + k + '">' + e + '</button>').join('') + '</div>';
}

function ozetHtml(H) {
  const { A, B } = H, uz = gunFark(D.bas, D.bit) + 1;
  let h = '<div class="an-kpis">' + kpi('Ciro (KDV hariç)', TL(A.ciro), 'Satış tarihine göre', fark(A.ciro, B.ciro)) + kpi('Satış', N(A.adet), N(A.kalem) + ' ürün adedi', fark(A.adet, B.adet)) + kpi('Ortalama sepet', TL(A.sepet), r1(A.kalemOrt) + ' ürün / satış', fark(A.sepet, B.sepet)) + kpi('Günlük ortalama', TL(A.ciro / uz), r1(A.adet / uz) + ' satış / gün') + '</div>';
  h += '<div class="an-pn">Karşılaştırma: önceki ' + uz + ' gün (' + tarihGoster(tarihEkle(D.bas, -uz)) + ' – ' + tarihGoster(tarihEkle(D.bas, -1)) + '). Tutarlar müşterinin ödediği toplamdır; iptal/iade edilen satışlar dahil değildir.</div>';
  const mx = Math.max(1, ...Object.values(H.gunluk));
  const gk = Object.entries(H.gunluk); const adim = Math.max(1, Math.ceil(gk.length / 60));
  const grup = []; for (let i = 0; i < gk.length; i += adim) { const p = gk.slice(i, i + adim); grup.push([p[0][0], p.reduce((a, x) => a + x[1], 0)]); }
  const gmx = Math.max(1, ...grup.map(x => x[1]));
  h += kart('📈 Ciro seyri', grup.length > 1 ? '<div class="an-spark">' + grup.map(([t, v]) => '<i title="' + tarihGoster(t) + ' · ' + TL(v) + '" style="height:' + Math.max(3, Math.round(v / gmx * 100)) + '%"></i>').join('') + '</div>' : bos('Tek gün seçili'), adim > 1 ? 'Her çubuk ' + adim + ' günü gösterir.' : '');
  const om = Math.max(1, ...H.odeme.map(x => x.ciro)), omT = H.odeme.reduce((q, x) => q + x.ciro, 0) || 1;
  h += kart('💳 Tahsilat (KDV dahil)', H.odeme.length ? H.odeme.map(x => bar(esc(x.ad), x.ciro, om, TL(x.ciro) + ' <small>· ' + x.adet + ' satış · %' + Math.round(x.ciro / omT * 100) + '</small>')).join('') : bos('Bu aralıkta satış yok'));
  if (H.mag.length > 1 || (H.mag[0] && H.mag[0].ad !== 'Belirtilmemiş') || H.mag.some(x => x.ad === 'Belirtilmemiş')) { const mm = Math.max(1, ...H.mag.map(x => x.ciro)); h += kart('🏬 Mağaza', H.mag.map(x => bar(esc(x.ad), x.ciro, mm, TL(x.ciro) + ' <small>· ' + x.adet + ' satış · ort. ' + TL(x.sepet) + '</small>', '#2563eb')).join('') + (() => { const bg = H.mag.find(x => x.ad === 'Belirtilmemiş'); if (!bg) return ''; const L = bg.liste.slice().sort((a, b) => String(b.ts).localeCompare(String(a.ts))).slice(0, 80); return '<details class="an-det" style="margin-top:10px"><summary><b>⚠️ Mağazası belirtilmemiş ' + bg.adet + ' satış</b> — listeyi aç</summary><div style="font-size:.78rem;opacity:.8;margin:6px 0">Düzeltme: Sevkiyat → satışı aç → <b>Müşteri bilgisini düzenle</b> → Yönetici bölümü → <b>Satış noktası</b>.</div>' + L.map(s => '<div class="an-r" style="display:flex;justify-content:space-between;gap:8px;padding:3px 0;border-bottom:1px solid rgba(127,127,127,.15);font-size:.8rem"><span><b>' + esc(s.satisNo || s.id) + '</b> · ' + esc(tarihGoster(tsTarih(s.ts))) + ' · ' + esc(kisiAd(s)) + '</span><span>' + TL(satisTutar(s)) + '</span></div>').join('') + (bg.adet > L.length ? '<div style="font-size:.75rem;opacity:.7;margin-top:4px">… ilk ' + L.length + ' satış gösteriliyor (en yeniden eskiye).</div>' : '') + '</details>'; })()); }
  const iT = H.iptal.reduce((a, s) => a + satisTutar(s), 0);
  h += kart('↩️ İptal / İade', H.iptal.length ? '<div class="an-big">' + H.iptal.length + ' satış · ' + TL(iT) + '</div>' : bos('İptal veya iade yok'), H.iptal.length ? 'Bu tutarlar yukarıdaki ciroya dahil değildir.' : '');
  h += kart('👥 Müşteri ilgisi', H.oturumN ? '<div class="an-kpis two">' + kpi('Mağazada bakılan müşteri', N(H.oturumN), 'oturum kaydı') + kpi('Satışsız ayrılan', N(H.satissiz), 'sistem temizliği hariç') + '</div>' : bos('Bu aralıkta oturum kaydı yok'), 'Oturum kaydı yalnız “bakıp almayanı” ve ürün ilgisini ölçer; ciro ve satış adedi gerçek satıştan gelir.');
  return h;
}

function urunKarar(baslik, ic, not, n) { return '<section class="an-card"><div class="an-ch">' + baslik + '<b>' + n + '</b></div>' + ic + '<div class="an-not">' + not + '</div></section>'; }
function urunHtml(H) {
  const sat = Object.values(H.urun).filter(u => u.adet > 0).sort((a, b) => b.ciro - a.ciro);
  const sm = Math.max(1, ...sat.map(u => u.ciro));
  let h = kart('🏆 En çok ciro getiren ürünler', sat.length ? sirala('urun', sat, u => bar(esc(u.ad), u.ciro, sm, TL(u.ciro) + ' <small>· ' + u.adet + ' adet</small>'), 10) : bos('Satış yok'));
  const gm = Math.max(1, ...H.gam.map(x => x.ciro));
  if (H.gam.length && !(H.gam.length === 1 && H.gam[0].ad === 'Diğer')) h += kart('🗂 Ürün gamı', H.gam.slice(0, 10).map(x => bar(esc(x.ad), x.ciro, gm, TL(x.ciro) + ' <small>· ' + x.adet + ' adet</small>', '#0d9488')).join(''));
  const ind = H.topListe ? Math.round((H.topListe - H.topNet) / H.topListe * 1000) / 10 : 0;
  h += kart('🏷 Fiyat disiplini', '<div class="an-big">Liste fiyatından ortalama %' + ind + ' indirimle satıldı</div>' + (H.indirimli.length ? '<div class="an-sub">En çok indirim verilen ürünler (en az 3 satış)</div>' + H.indirimli.map(u => bar(esc(u.ad), u.oran, H.indirimli[0].oran || 1, '%' + r1(u.oran) + ' <small>· ' + u.adet + ' adet</small>', '#dc2626')).join('') : ''), 'Sürekli yüksek indirim verilen ürünün liste fiyatı piyasaya göre yüksek olabilir: fiyat listesini gözden geçirme adayıdır. Kampanya (marka destekli) fiyatlar liste farkı olarak görünebilir.');
  const satir = (u, sag) => '<div class="an-ur"><span>' + esc(u.ad) + '</span><span>' + sag + '</span></div>';
  h += urunKarar(H.donenKaynak === 'sepet' ? '🛒 Sepete giriyor, az satılıyor' : '🔥 Çok bakılıyor, az satılıyor', H.donen.length ? sirala('donen', H.donen, u => { const b = H.bilgi(u); return satir(u, H.donenKaynak === 'sepet' ? '🛒 ' + (u.sepet || 0) + ' · ✅ ' + u.adet + (b.nakit ? ' · ' + TL(b.nakit) : '') : '👁 ' + u.blur + ' · ✅ ' + u.adet + (b.nakit ? ' · ' + TL(b.nakit) : '')); }) : bos(H.donenKaynak === 'sepet' ? 'Bu grupta ürün yok' : 'Sepet verisi henüz birikmedi; bu liste ham blur’a dayanır'), H.donenKaynak === 'sepet' ? 'Müşteri sepete eklemiş ama yarısından azı satılmış → fiyat, taksit veya kampanya gözden geçirilmeli. (Sepet verisi yeni kayıtlardan birikir.)' : 'Dikkat: blur yalnız fiyat görme demektir, müşteri ilgisi sayılmaz; gösterge olarak okuyun. Sepet verisi birikince bu kart sepete göre çalışır.', H.donen.length);
  h += urunKarar('🏆 Vitrin şampiyonları', H.vitrin.length ? sirala('vitrin', H.vitrin, u => satir(u, '✅ ' + u.adet + ' adet · ' + TL(u.ciro))) : bos('Bu grupta ürün yok'), 'Seçili aralıkta en çok satanlar (blur değil, gerçek satış) → stoğu eksik bırakmayın, vitrinde tutun.', H.vitrin.length);
  h += urunKarar('💎 Sessiz değerler', H.sessiz.length ? sirala('sessiz', H.sessiz, u => satir(u, '✅ ' + u.adet + ' adet · ' + TL(u.ciro))) : bos('Bu grupta ürün yok'), 'Az adetle satılıp ciroya iyi katkı yapan ürünler (yüksek değerli, düşük adetli) → öne çıkarmaya değer.', H.sessiz.length);
  const esikler = [0, 1000, 5000, 10000, 25000].map(v => '<option value="' + v + '"' + (D.stokEsik === v ? ' selected' : '') + '>' + (v ? '≥ ' + N(v) + ' ₺' : 'Tümü') + '</option>').join('');
  const oluTop = H.olu.reduce((a, u) => a + u.deger, 0), kisa = gunFark(D.bas, D.bit) + 1 < 60;
  h += urunKarar('🧊 Hareketsiz stok', '<div class="an-row"><span class="an-lb">Fiyat eşiği</span><select id="an-esik">' + esikler + '</select></div>' + (H.olu.length ? '<div class="an-big">' + H.olu.length + ' ürün · ' + TL(oluTop) + ' stok değeri</div>' + sirala('olu', H.olu, u => satir(u, 'Stok ' + u.stok + ' · ' + TL(u.nakit)), 10) : bos((W._cachedUrunler || []).length === 0 ? 'Ürün listesi yüklenemedi' : 'Bu eşikte hareketsiz stok yok')), 'Seçili aralıkta hiç satılmamış, stoğu olan ürünler (stok değeri sırasıyla; blur dikkate alınmaz).' + (kisa ? ' <b>Güvenilir sonuç için 90 gün veya “Tümü” seçin.</b>' : ''), H.olu.length);
  if (H.birlikte.length) h += kart('🧺 Birlikte satılanlar', H.birlikte.map(([k, n]) => '<div class="an-ur"><span>' + esc(k) + '</span><b>' + n + ' satış</b></div>').join(''), 'Aynı satışta görülen ürün gamı çiftleri.');
  return h;
}

function personelHtml(H) {
  if (!H.kisi.length) return kart('👤 Personel', bos('Bu aralıkta satış yok'));
  const mx = Math.max(1, ...H.kisi.map(k => k.ciro)), toplam = H.A.ciro || 1;
  let h = '<div class="an-row" style="margin:0 0 8px"><button class="an-chip" data-an-gorsel="1">🖼️ Toplantı görseli (PNG)</button></div><div class="an-grid">';
  H.kisi.forEach((k, i) => {
    let tl = 0, tn = 0; k.liste.forEach(s => kalemler(s).forEach(x => { tl += x.liste; tn += x.net; }));
    const ind = tl ? Math.max(0, (tl - tn) / tl * 100) : 0;
    const pay = Math.round(k.ciro / toplam * 100), az = k.adet < 5;
    const nk = {}; k.liste.forEach(s => { const n = nokta(s); nk[n] = (nk[n] || 0) + 1; }); const nkTop = Object.entries(nk).sort((a, b) => b[1] - a[1])[0];
    const pp = H.pers[k.eposta] || H.pers[String(k.gorunen || '').trim()] || null;
    h += '<div class="an-pc"><div class="an-ph"><span class="an-rk">' + (i + 1) + '</span><div><b>' + esc(k.gorunen) + '</b><small>' + (nkTop ? esc(nkTop[0]) : '') + (az ? ' · az veri' : '') + '</small></div><span class="an-pp">%' + pay + '</span></div>' +
      '<div class="an-pb"><i style="width:' + Math.max(3, Math.round(k.ciro / mx * 100)) + '%"></i></div>' +
      '<div class="an-pg"><div><small>Ciro</small><b>' + TL(k.ciro) + '</b></div><div><small>Satış</small><b>' + k.adet + '</b></div><div><small>Ort. sepet</small><b>' + TL(k.sepet) + '</b></div><div><small>Ürün / satış</small><b>' + r1(k.kalemOrt) + '</b></div><div><small>İndirim</small><b>%' + r1(ind) + '</b></div>' + (pp && pp.temas ? '<div><small>Temas</small><b>' + pp.temas + '</b></div><div><small>Satışa dönen</small><b>' + Math.min(pp.satis, pp.temas) + '</b></div><div><small>Dönüşüm</small><b>%' + Math.round(Math.min(pp.satis, pp.temas) / pp.temas * 100) + '</b></div>' : '') + (pp && pp.ham ? '<div><small>Ham bakış</small><b>' + pp.ham + '</b></div>' : '') + '</div></div>';
  });
  return h + '</div><div class="an-pn">Sıralama ciroya göredir. “İndirim”, liste fiyatına göre verilen ortalama indirimdir; marka kampanyası farkı da içerebilir. 5’ten az satışı olanlar “az veri” olarak işaretlenir. <b>Temas</b> = sepeti açılan müşteri oturumu; <b>Dönüşüm</b> = temasın satışa dönme oranı; <b>Ham bakış</b> = yalnız fiyat açıp sepet oluşturmayan blur (müşteri sayılmaz).</div>';
}

function zamanHtml(H) {
  const gunSec = '<div class="an-row">' + [['hepsi', 'Tüm günler'], ['haftaici', 'Hafta içi'], ['haftasonu', 'Hafta sonu']].map(([k, e]) => '<button class="an-chip' + (D.gun === k ? ' on' : '') + '" data-an-gun="' + k + '">' + e + '</button>').join('') + '</div>';
  const tm = H.A && H.temasN != null ? H.temasN : 0, don = H.temasN ? Math.round(Math.min(H.temasSatis, H.temasN) / H.temasN * 100) : 0;
  let h = kart('🤝 Müşteri teması ve dönüşüm', '<div class="an-grid"><div class="an-kpi"><div class="an-kl">TEMAS</div><div class="an-kv">' + H.temasN + '</div><div class="an-ks"><span>sepeti açılan müşteri</span></div></div><div class="an-kpi"><div class="an-kl">SATIŞA DÖNEN</div><div class="an-kv">' + Math.min(H.temasSatis, H.temasN) + '</div><div class="an-ks"><span>%' + don + ' dönüşüm</span></div></div><div class="an-kpi"><div class="an-kl">HAM BAKIŞ</div><div class="an-kv">' + H.hamN + '</div><div class="an-ks"><span>yalnız fiyat açıldı</span></div></div><div class="an-kpi"><div class="an-kl">OTOMATİK KAPANAN</div><div class="an-kv">' + H.otoN + '</div><div class="an-ks"><span>1 saat hareketsiz</span></div></div></div>', 'Temas = sepet oluşturulan oturum. Ham bakış (yalnız blur) müşteri sayılmaz. Otomatik kapananlar kaçan/neden sayımına girmez.' + (H.temasBilinmez ? ' ' + H.temasBilinmez + ' eski oturumda temas bilgisi kayıtlı değil, bu yüzden dahil edilmedi.' : ''));
  const mx = Math.max(1, ...H.saatSatis.slice(10, 23), ...H.saatTemas.slice(10, 23));
  let sat = ''; for (let s = 10; s <= 22; s++) sat += '<div class="an-hr"><span>' + String(s).padStart(2, '0') + '</span><div class="an-ht"><i class="g" style="width:' + Math.round(H.saatSatis[s] / mx * 100) + '%"></i><i class="r" style="width:' + Math.round((H.saatTemas[s] || 0) / mx * 100) + '%;background:#2563eb"></i></div><b>' + H.saatSatis[s] + ' <em>/ ' + (H.saatTemas[s] || 0) + '</em></b></div>';
  h += kart('⏰ Saatlere göre satış ve temas', gunSec + '<div class="an-lg"><i class="g"></i> Satış (gerçek) <i class="r" style="background:#2563eb"></i> Temas (sepet açılan müşteri)</div>' + sat + (H.vardiya ? '<div class="an-tip">💡 ' + esc(H.vardiya) + '</div>' : ''), 'Sağdaki sayılar: satış / temas. Yalnız mesai saatleri (10–22) gösterilir; blur açılışları sayılmaz. Temas saati 10 Aralık sonrası kayıtlardan görünür, eski günlerde yalnız satış gösterilir.');
  const gm = Math.max(1, ...H.gunCiro);
  h += kart('📅 Haftanın günleri', [1, 2, 3, 4, 5, 6, 0].map(g => bar(GUN[g], H.gunCiro[g], gm, TL(H.gunCiro[g]) + ' <small>· ' + H.gunAdet[g] + ' satış</small>', '#7c3aed')).join(''));
  const nm = Math.max(1, ...H.nedenler.map(x => x[1]));
  h += kart('🚪 Satışsız ayrılma nedeni', H.nedenler.length ? H.nedenler.map(([n, c]) => bar(esc(n), c, nm, c + ' kişi', '#dc2626')).join('') : bos('Neden girilen kayıt yok'), (H.nedenler.some(x => x[0] === 'Sadece Bilgi Aldı') ? 'ℹ️ “Sadece Bilgi Aldı” eski kayıtlarda hem elle seçilenleri hem otomatik kapanışları içerir; yeni kayıtlarda otomatik kapanış ayrıldı, buton da “Fiyat Sordu (Takip Yok)” oldu. ' : '') + (H.nedenYok ? H.nedenYok + ' kayıtta neden belirtilmemiş; bu yüzden nedenler yön gösterir, kesin sonuç değildir. Kaçan ciro tahmini yapılmaz.' : '')) + (H.notlar.length ? '<div class="an-sub" style="margin-top:8px">Personel notları (hedef fiyat / rakip)</div>' + H.notlar.map(x => '<div class="an-ur"><span>' + esc(x.n) + '</span><span>' + esc(x.t) + '</span></div>').join('') : '');
  return h;
}

function paylasMetin(H) {
  const uz = gunFark(D.bas, D.bit) + 1;
  const s = ['Aygün AVM · Satış Özeti', tarihGoster(D.bas) + ' – ' + tarihGoster(D.bit) + (D.nokta !== 'hepsi' ? ' · ' + D.nokta : ''), '',
    'Ciro: ' + TL(H.A.ciro) + ' · Satış: ' + H.A.adet + ' · Ort. sepet: ' + TL(H.A.sepet), 'Günlük ortalama: ' + TL(H.A.ciro / uz), ''];
  H.kisi.slice(0, 10).forEach((k, i) => s.push((i + 1) + '. ' + k.gorunen + ' — ' + TL(k.ciro) + ' (' + k.adet + ' satış)'));
  return s.join('\n');
}


// ═══ PERSONELE YAYIN (Performansım ekranı) — tek doküman: meta/analizPaylasim (personel 1 okuma yapar) ═══
const adsiz = k => String(k || '').trim().split(/\s+/)[0];
async function paylasimYayinla(sessiz) {
  const b = kopru(); if (!b) throw new Error('Veri bağlantısı yok');
  const bg = bugunStr(), C = { tip: '30', bas: tarihEkle(bg, -29), bit: bg, nokta: 'hepsi', gun: 'hepsi', stokEsik: 5000, sekme: 'urun', acik: {} };
  const ham = await yukle(false, C), H = hesapla(ham, C);
  const hf = tarihEkle(bg, -6), kisiler = H.kisi.map(k => {
    const l = k.liste, say = (f) => l.filter(s => f(tsTarih(s.ts))).length;
    const onc = ham.gecerli.filter(s => String(s.user || '').toLowerCase() === k.eposta && tsTarih(s.ts) >= tarihEkle(bg, -59) && tsTarih(s.ts) < C.bas).length;
    const kal = l.reduce((a, s) => a + kalemler(s).reduce((x, y) => x + y.adet, 0), 0);
    return { e: k.eposta, a: adsiz(k.gorunen), bugun: say(t => t === bg), hafta: say(t => t >= hf), ay: l.length, onceki: onc, sepet: Math.round(k.sepet), kalem: r1(l.length ? kal / l.length : 0) };
  });
  const hfOnc = tarihEkle(bg, -13);
  kisiler.forEach(k => { k.haftaOnceki = ham.gecerli.filter(s => String(s.user || '').toLowerCase() === k.e && tsTarih(s.ts) >= hfOnc && tsTarih(s.ts) < hf).length; });
  const bs = H.bilgi, kes = (arr, n) => arr.slice(0, n);
  const doc = { v: 1, t: Date.now(), bas: C.bas, bit: C.bit, kisiler,
    cok: kes(Object.values(H.urun).filter(u => u.adet > 0).sort((a, b) => b.adet - a.adet), 8).map(u => ({ ad: u.ad, adet: u.adet })),
    vitrin: kes(H.vitrin, 8).map(u => ({ ad: u.ad, blur: u.blur, adet: u.adet })),
    sessiz: kes(H.sessiz, 8).map(u => ({ ad: u.ad, blur: u.blur, adet: u.adet })),
    donen: kes(H.donen, 8).map(u => ({ ad: u.ad, blur: u.blur, adet: u.adet, nakit: Math.round((bs(u) || {}).nakit || 0) })),
    olu: kes(H.olu, 12).map(u => ({ ad: u.ad, stok: u.stok, nakit: Math.round(u.nakit) })), oluToplam: H.olu.length };
  await b.setDoc(b.doc(b.db, 'meta', 'analizPaylasim'), JSON.parse(JSON.stringify(doc)));
  return doc;
}
let sonYayin = 0;
async function otoYayin() {
  const b = kopru(); if (!b || D.tip !== '30' || Date.now() - sonYayin < 3 * 3600e3) return;
  try { const sn = await b.getDoc(b.doc(b.db, 'meta', 'analizPaylasim')); sonYayin = Date.now(); const t = sn.exists() ? Number((sn.data() || {}).t) || 0 : 0; if (Date.now() - t > 3 * 3600e3) await paylasimYayinla(true); } catch (_e) { /* sessiz */ }
}


// ═══ ÖZET SEKMESİ — "Bugün" kartı (gerçek satış; dün ile karşılaştırma) ═══
// ── V12.109: TOPLANTI GÖRSELİ — personel tablosunu cihazda PNG'ye çizer (ücretsiz: ek okuma yok, dış servis yok; ekrandaki hesaplanmış veriyi kullanır) ──
function gorselKisiler(H) {
  const toplam = H.A.ciro || 1;
  return H.kisi.map(k => { let tl = 0, tn = 0; k.liste.forEach(s => kalemler(s).forEach(x => { tl += x.liste; tn += x.net; }));
    const pp = H.pers[k.eposta] || H.pers[String(k.gorunen || '').trim()] || null, temas = pp && pp.temas ? pp.temas : 0, sat = pp ? Math.min(pp.satis || 0, temas) : 0;
    return { ad: String(k.gorunen || ''), ciro: k.ciro, adet: k.adet, ind: tl ? Math.max(0, (tl - tn) / tl * 100) : 0, pay: Math.round(k.ciro / toplam * 100), temas, donus: temas ? Math.round(sat / temas * 100) : null, ham: pp && pp.ham ? pp.ham : 0 }; });
}
function gorselCiz(H, gizle) {
  const K = gorselKisiler(H), W2 = 1600, SH = 86, ust = 190, H2 = ust + 70 + K.length * SH + 90, cv = document.createElement('canvas'), sc = 2;
  cv.width = W2 * sc; cv.height = H2 * sc; const c = cv.getContext('2d'); c.scale(sc, sc);
  const F = (px, w) => { c.font = (w || 600) + ' ' + px + 'px system-ui,-apple-system,Segoe UI,Roboto,sans-serif'; };
  c.fillStyle = '#f8fafc'; c.fillRect(0, 0, W2, H2);
  c.fillStyle = '#0f172a'; c.fillRect(0, 0, W2, 150);
  c.fillStyle = '#fff'; F(46, 800); c.textBaseline = 'alphabetic'; c.fillText('Aygün AVM · Personel Değerlendirme', 60, 72);
  c.fillStyle = '#94a3b8'; F(26, 500); c.fillText(tarihGoster(D.bas) + ' – ' + tarihGoster(D.bit) + ' · ' + K.length + ' kişi · Toplam ciro ' + TL(H.A.ciro), 60, 118);
  const kol = [['#', 60, 'l'], ['Personel', 120, 'l'], ['Ciro', 760, 'r'], ['Satış', 880, 'r'], ['İndirim', 1010, 'r'], ['Temas', 1130, 'r'], ['Dönüşüm', 1270, 'r'], ['Fiyat bakışı', 1430, 'r'], ['Pay', 1540, 'r']];
  c.fillStyle = '#64748b'; F(22, 700); kol.forEach(([t, x, a]) => { c.textAlign = a === 'r' ? 'right' : 'left'; c.fillText(t.toLocaleUpperCase('tr-TR'), x, ust + 30); });
  const mx = Math.max(1, ...K.map(k => k.ciro));
  K.forEach((k, i) => { const y = ust + 56 + i * SH;
    c.fillStyle = i % 2 ? '#f1f5f9' : '#ffffff'; c.fillRect(40, y, W2 - 80, SH - 8);
    c.fillStyle = '#2563eb'; c.fillRect(40, y + SH - 14, Math.max(6, (W2 - 80) * k.ciro / mx), 6);
    const ad = gizle ? 'Personel ' + String.fromCharCode(65 + (i % 26)) : k.ad;
    c.textAlign = 'left'; c.fillStyle = '#64748b'; F(28, 800); c.fillText(String(i + 1), 60, y + 48);
    c.fillStyle = '#0f172a'; F(32, 700); c.fillText(ad.length > 21 ? ad.slice(0, 20) + '…' : ad, 120, y + 48);
    c.textAlign = 'right'; F(30, 700);
    [[TL(k.ciro), 760], [String(k.adet), 880], ['%' + r1(k.ind), 1010], [k.temas ? String(k.temas) : '–', 1130], [k.donus == null ? '–' : '%' + k.donus, 1270], [k.ham ? String(k.ham) : '–', 1430], ['%' + k.pay, 1540]].forEach(([t, x]) => { c.fillStyle = '#0f172a'; c.fillText(t, x, y + 48); });
  });
  c.textAlign = 'left'; c.fillStyle = '#64748b'; F(21, 500);
  c.fillText('İndirim = liste fiyatına göre verilen ortalama indirim · Temas = sepeti açılan müşteri · Dönüşüm = temasın satışa dönme oranı', 60, H2 - 52);
  c.fillText('Fiyat bakışı = fiyatı açıp sepet oluşturmayan bakış sayısı (müşteri sayılmaz) · Gerçek satış kayıtlarından; iptal/iade dahil değil', 60, H2 - 24);
  return cv;
}

// V12.110: kişi kartları — her kişi için ekip ortalamasıyla karşılaştırmalı çubuklar + günlük ciro grafiği
function gorselKartVeri(H) {
  const ks = gorselKisiler(H), n = ks.length || 1, topTemas = ks.reduce((a, k) => a + k.temas, 0);
  const ort = { ind: ks.reduce((a, k) => a + k.ind, 0) / n, donus: topTemas ? ks.reduce((a, k) => a + (k.donus || 0) * k.temas, 0) / topTemas : null, sepet: H.A.adet ? H.A.ciro / H.A.adet : 0, urun: H.kisi.reduce((a, k) => a + (k.kalemOrt || 0), 0) / n };
  const gunler = []; for (let t = D.bas, g = 0; t <= D.bit && g < 400; t = tarihEkle(t, 1), g++) gunler.push(t);
  const grup = gunler.length > 31 ? 7 : 1, kovalar = []; for (let i = 0; i < gunler.length; i += grup) kovalar.push(gunler.slice(i, i + grup));
  const liste = H.kisi.map((k, i) => { const gm = {}; k.liste.forEach(s => { const t = tsTarih(s.ts); gm[t] = (gm[t] || 0) + satisTutar(s); });
    return { ...ks[i], sira: i + 1, sepet: k.sepet, urun: k.kalemOrt || 0, seri: kovalar.map(b => b.reduce((a, t) => a + (gm[t] || 0), 0)), etiket: [kovalar[0] ? kovalar[0][0] : '', kovalar.length ? kovalar[kovalar.length - 1].slice(-1)[0] : ''] }; });
  return { liste, ort, grup };
}
const GR = { iyi: '#059669', dikkat: '#d97706', kotu: '#e11d48', yok: '#94a3b8', ana: '#4f46e5' };
function gorselDurum(m) {   // metrik durumu: iyi / dikkat / kötü / veri yok + sade açıklama
  const { v, o, ters, ad } = m; if (v == null || o == null) return { d: 'yok', not: 'Bu dönemde veri yok' };
  const fark = v - o;
  if (ters) {   // düşük olan iyi (indirim)
    if (v > o * 1.25 && fark >= 1.5) return { d: 'kotu', not: 'Ekipten fazla indirim veriyor' };
    if (v > o * 1.05) return { d: 'dikkat', not: 'Ekipten biraz yüksek' };
    return { d: 'iyi', not: 'Ekipten düşük: iyi' };
  }
  if (v < o * 0.7) return { d: 'kotu', not: ad === 'Dönüşüm' ? 'Müşterilerin çoğu satışa dönmüyor' : ad === 'Ort. sepet' ? 'Sepet ekipten çok düşük' : 'Ekipten çok düşük' };
  if (v < o * 0.9) return { d: 'dikkat', not: 'Ekipten biraz düşük' };
  return { d: 'iyi', not: 'Ekip düzeyinde ya da üstü' };
}
function gorselRR(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, Math.max(0.1, w), h, Math.min(r, Math.max(0.1, w) / 2, h / 2)); }
function gorselKartCiz(c, x, y, w, h, k, V, gizle) {
  const F = (px, wt) => { c.font = (wt || 600) + ' ' + px + 'px system-ui,-apple-system,Segoe UI,Roboto,sans-serif'; };
  c.save(); c.shadowColor = 'rgba(15,23,42,.14)'; c.shadowBlur = 28; c.shadowOffsetY = 10; c.fillStyle = '#ffffff'; gorselRR(c, x, y, w, h, 26); c.fill(); c.restore();
  c.strokeStyle = '#e5e9f2'; c.lineWidth = 1.5; gorselRR(c, x, y, w, h, 26); c.stroke();
  const gb = c.createLinearGradient(x, y, x + w, y); gb.addColorStop(0, '#4f46e5'); gb.addColorStop(1, '#2563eb'); c.fillStyle = gb; c.save(); gorselRR(c, x, y, w, h, 26); c.clip(); c.fillRect(x, y, w, 8); c.restore();
  const ad = gizle ? 'Personel ' + String.fromCharCode(64 + (k.sira % 26 || 26)) : k.ad;
  const g2 = c.createLinearGradient(x + 22, y + 26, x + 74, y + 78); g2.addColorStop(0, '#4f46e5'); g2.addColorStop(1, '#2563eb'); c.fillStyle = g2; c.beginPath(); c.arc(x + 48, y + 56, 26, 0, 7); c.fill();
  c.fillStyle = '#fff'; c.textAlign = 'center'; F(26, 800); c.fillText(String(k.sira), x + 48, y + 65);
  c.textAlign = 'left'; c.fillStyle = '#0f172a'; F(32, 800); c.fillText(ad.length > 18 ? ad.slice(0, 17) + '…' : ad, x + 90, y + 54);
  c.fillStyle = '#64748b'; F(20, 500); c.fillText(k.adet + ' satış · ekibin %' + k.pay + '’i', x + 90, y + 84);
  c.textAlign = 'right'; c.fillStyle = '#0f172a'; F(42, 800); c.fillText(TL(k.ciro), x + w - 30, y + 62); c.fillStyle = '#94a3b8'; F(16, 600); c.fillText('TOPLAM CİRO', x + w - 30, y + 84);
  const M = [{ ad: 'İndirim', v: k.ind, o: V.ort.ind, fm: v => '%' + r1(v), ters: true }, { ad: 'Dönüşüm', v: k.donus, o: V.ort.donus, fm: v => '%' + Math.round(v) }, { ad: 'Ort. sepet', v: k.sepet, o: V.ort.sepet, fm: v => TL(Math.round(v)) }, { ad: 'Ürün / satış', v: k.urun, o: V.ort.urun, fm: v => r1(v) }];
  const lx = x + 30, lw = Math.round((w - 90) * 0.52), bw = lw; let yy = y + 154; const sorunlar = [];
  c.textAlign = 'left'; c.fillStyle = '#94a3b8'; F(15, 700); c.fillText('EKİP ORTALAMASINA GÖRE', lx, y + 128);
  M.forEach(m => { const st = gorselDurum(m), col = GR[st.d], vv = m.v == null ? 0 : m.v, mx = Math.max(vv, m.o || 0, 1) * 1.3;
    if (st.d === 'kotu' || st.d === 'dikkat') sorunlar.push({ d: st.d, t: m.ad + ': ' + st.not });
    c.textAlign = 'left'; c.fillStyle = '#334155'; F(20, 600); c.fillText(m.ad, lx, yy);
    c.textAlign = 'right'; c.fillStyle = '#0f172a'; F(22, 800); c.fillText(m.v == null ? '–' : m.fm(vv), lx + lw, yy);
    c.fillStyle = '#eef1f7'; gorselRR(c, lx, yy + 10, bw, 14, 7); c.fill();
    if (m.v != null) { const gg = c.createLinearGradient(lx, 0, lx + bw, 0); gg.addColorStop(0, col + 'aa'); gg.addColorStop(1, col); c.fillStyle = gg; gorselRR(c, lx, yy + 10, bw * vv / mx, 14, 7); c.fill(); }
    if (m.o != null) { const mxp = lx + bw * m.o / mx; c.fillStyle = '#0f172a'; c.fillRect(mxp - 1.5, yy + 5, 3, 24); }
    c.textAlign = 'left'; c.fillStyle = col; F(15, 700); c.fillText((st.d === 'iyi' ? '● ' : st.d === 'yok' ? '' : '▲ ') + st.not + (m.o != null && st.d !== 'yok' ? ' (ekip ' + m.fm(m.o) + ')' : ''), lx, yy + 46);
    yy += 70; });
  const gx = lx + lw + 34, gw = x + w - 30 - gx, gy = y + 128, gh = 262, mxs = Math.max(1, ...k.seri), n = Math.max(1, k.seri.length), bwid = gw / n, ort = k.seri.reduce((a, v) => a + v, 0) / n, bos = k.seri.filter(v => v <= 0).length;
  c.textAlign = 'left'; c.fillStyle = '#94a3b8'; F(15, 700); c.fillText(V.grup > 1 ? 'HAFTALIK CİRO' : 'GÜNLÜK CİRO', gx, y + 128);
  const taban = gy + gh - 22, yuk = gh - 62;
  c.strokeStyle = '#eef1f7'; c.lineWidth = 1; [0.5, 1].forEach(f => { c.beginPath(); c.moveTo(gx, taban - yuk * f); c.lineTo(gx + gw, taban - yuk * f); c.stroke(); });
  const tepe = k.seri.indexOf(mxs);
  k.seri.forEach((v, i) => { const bh = v > 0 ? Math.max(4, yuk * v / mxs) : 0, bx = gx + i * bwid + bwid * 0.14, ww = bwid * 0.72;
    if (v > 0) { const gg = c.createLinearGradient(0, taban - bh, 0, taban); gg.addColorStop(0, i === tepe ? '#4f46e5' : '#6d8bf5'); gg.addColorStop(1, i === tepe ? '#2563eb' : '#a9bcfa'); c.fillStyle = gg; gorselRR(c, bx, taban - bh, ww, bh, Math.min(6, ww / 2)); c.fill(); }
    else { c.fillStyle = '#fbcfd8'; gorselRR(c, bx, taban - 5, ww, 5, 2.5); c.fill(); } });
  if (ort > 0) { const ya = taban - yuk * ort / mxs; c.setLineDash([6, 5]); c.strokeStyle = '#d97706'; c.lineWidth = 2; c.beginPath(); c.moveTo(gx, ya); c.lineTo(gx + gw, ya); c.stroke(); c.setLineDash([]); const tx = 'ort. ' + TL(Math.round(ort)); F(14, 700); const tw = c.measureText(tx).width + 12; c.fillStyle = '#fff7e6'; gorselRR(c, gx, ya - 22, tw, 18, 8); c.fill(); c.fillStyle = '#b45309'; c.textAlign = 'left'; c.fillText(tx, gx + 6, ya - 8); }
  if (tepe >= 0 && mxs > 0) { c.textAlign = 'center'; c.fillStyle = '#4f46e5'; F(14, 700); c.fillText('en iyi ' + TL(Math.round(mxs)), Math.min(gx + gw - 50, Math.max(gx + 50, gx + tepe * bwid + bwid / 2)), taban - yuk - 8); }
  c.fillStyle = '#64748b'; F(15, 500); c.textAlign = 'left'; c.fillText(tarihGoster(k.etiket[0]), gx, gy + gh); c.textAlign = 'right'; c.fillText(tarihGoster(k.etiket[1]), gx + gw, gy + gh);
  if (bos > 0) { c.textAlign = 'left'; c.fillStyle = bos > n / 2 ? GR.kotu : '#64748b'; F(15, 700); c.fillText('Satışsız ' + (V.grup > 1 ? 'hafta' : 'gün') + ': ' + bos + ' / ' + n + '  (pembe çizgi)', gx, gy + gh + 20); }
  // sorun özeti: olumsuz noktalar sade cümleyle
  const sy = y + 436; c.fillStyle = sorunlar.some(z => z.d === 'kotu') ? '#fff1f2' : sorunlar.length ? '#fffbeb' : '#ecfdf5'; gorselRR(c, x + 20, sy, w - 40, 52, 14); c.fill();
  c.textAlign = 'left'; F(17, 700); const ilk = sorunlar.sort((a, b) => (a.d === 'kotu' ? 0 : 1) - (b.d === 'kotu' ? 0 : 1))[0];
  c.fillStyle = sorunlar.some(z => z.d === 'kotu') ? GR.kotu : sorunlar.length ? '#b45309' : GR.iyi;
  const oz = sorunlar.length ? (sorunlar.some(z => z.d === 'kotu') ? 'Dikkat: ' : 'Gelişim alanı: ') + ilk.t + (sorunlar.length > 1 ? '  (+' + (sorunlar.length - 1) + ' konu daha)' : '') : 'Tüm göstergeler ekip ortalamasında ya da daha iyi';
  c.fillText(oz.length > 78 ? oz.slice(0, 77) + '…' : oz, x + 38, sy + 32);
  const al = [['Temas', k.temas ? k.temas : '–'], ['Satışa dönen', k.temas ? Math.round((k.donus || 0) * k.temas / 100) : '–'], ['Fiyat bakışı', k.ham ? k.ham : '–']], cw = (w - 40) / 3, ay = y + h - 62;
  al.forEach(([t, v], i) => { c.textAlign = 'center'; c.fillStyle = '#64748b'; F(15, 600); c.fillText(t, x + 20 + cw * i + cw / 2, ay + 8); c.fillStyle = '#0f172a'; F(24, 800); c.fillText(String(v), x + 20 + cw * i + cw / 2, ay + 38); });
}
function gorselKartlar(H, gizle, sec) {
  const V = gorselKartVeri(H), liste = sec == null || sec === '' ? V.liste : V.liste.filter(k => String(k.sira) === String(sec)), tek = liste.length === 1, kw = 820, kh = 580, kol = tek ? 1 : 2, g = 30, ust = 150, sat = Math.ceil(liste.length / kol);
  const W2 = kol * kw + (kol + 1) * g, H2 = ust + sat * (kh + g) + 70, cv = document.createElement('canvas'), sc = 2; cv.width = W2 * sc; cv.height = H2 * sc;
  const c = cv.getContext('2d'); c.scale(sc, sc); c.fillStyle = '#f3f5fa'; c.fillRect(0, 0, W2, H2); { const hg = c.createLinearGradient(0, 0, W2, 0); hg.addColorStop(0, '#0b1220'); hg.addColorStop(1, '#1e1b4b'); c.fillStyle = hg; c.fillRect(0, 0, W2, 120); }
  c.textAlign = 'left'; c.fillStyle = '#fff'; c.font = '800 40px system-ui,-apple-system,Segoe UI,Roboto,sans-serif'; c.fillText('Aygün AVM · Kişi Kartları', g + 10, 56);
  c.fillStyle = '#94a3b8'; c.font = '500 23px system-ui,-apple-system,Segoe UI,Roboto,sans-serif'; c.fillText(tarihGoster(D.bas) + ' – ' + tarihGoster(D.bit) + ' · siyah çizgi: ekip ortalaması · yeşil iyi, turuncu dikkat, kırmızı sorun', g + 10, 96);
  liste.forEach((k, i) => gorselKartCiz(c, g + (i % kol) * (kw + g), ust + Math.floor(i / kol) * (kh + g), kw, kh, k, V, gizle));
  c.textAlign = 'left'; c.fillStyle = '#64748b'; c.font = '500 19px system-ui,-apple-system,Segoe UI,Roboto,sans-serif'; c.fillText('İndirim = liste fiyatına göre ortalama · Dönüşüm = temasın satışa dönme oranı · Fiyat bakışı = sepet oluşturmayan fiyat bakışı · iptal/iade dahil değil', g + 10, H2 - 28);
  return cv;
}
function gorselAc(gizle, mod, sec) {
  if (!veri) return; let H; try { H = hesapla(veri); } catch (_e) { return; }
  const kisiler = gorselKisiler(H), cv = mod === 'kart' ? gorselKartlar(H, !!gizle, sec) : gorselCiz(H, !!gizle), url = cv.toDataURL('image/png'), ad = (mod === 'kart' ? 'kisi-kartlari-' : 'personel-') + D.bas + '_' + D.bit + '.png';
  let ov = $('an-gorsel'); if (ov) ov.remove();
  ov = document.createElement('div'); ov.id = 'an-gorsel'; ov.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(15,23,42,.92);display:flex;flex-direction:column;align-items:center;padding:12px;gap:10px;overflow:auto';
  const sel = '<select id="an-gr-kisi" class="an-chip"><option value="">Hepsi (kartlar)</option>' + kisiler.map((k, i) => '<option value="' + (i + 1) + '"' + (String(sec) === String(i + 1) ? ' selected' : '') + '>' + esc(gizle ? 'Personel ' + String.fromCharCode(65 + (i % 26)) : k.ad) + '</option>').join('') + '</select>';
  ov.innerHTML = '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center"><button class="an-chip" id="an-gr-m1"' + (mod === 'kart' ? '' : ' style="background:#2563eb;color:#fff"') + '>📋 Tablo</button><button class="an-chip" id="an-gr-m2"' + (mod === 'kart' ? ' style="background:#2563eb;color:#fff"' : '') + '>📊 Kişi kartları</button>' + (mod === 'kart' ? sel : '') + '</div><div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center"><a class="an-chip" id="an-gr-indir" download="' + ad + '" href="' + url + '" style="text-decoration:none">⬇️ İndir (PNG)</a><button class="an-chip" id="an-gr-paylas">📤 Paylaş</button><label class="an-chip" style="color:#fff;background:transparent"><input type="checkbox" id="an-gr-gizle"' + (gizle ? ' checked' : '') + '> İsimleri gizle</label><button class="an-chip" id="an-gr-kapat">✕ Kapat</button></div><img src="' + url + '" alt="Personel değerlendirme görseli" style="max-width:100%;height:auto;border-radius:10px;background:#fff">';
  document.body.appendChild(ov);
  $('an-gr-kapat').onclick = () => ov.remove();
  $('an-gr-gizle').onchange = e => gorselAc(e.target.checked, mod, sec);
  $('an-gr-m1').onclick = () => gorselAc(!!gizle, 'tablo');
  $('an-gr-m2').onclick = () => gorselAc(!!gizle, 'kart', sec);
  if ($('an-gr-kisi')) $('an-gr-kisi').onchange = e => gorselAc(!!gizle, 'kart', e.target.value);
  $('an-gr-paylas').onclick = () => { cv.toBlob(b => { try { const f = new W.File([b], ad, { type: 'image/png' }); if (W.navigator.canShare && W.navigator.canShare({ files: [f] })) W.navigator.share({ files: [f], title: 'Personel değerlendirme' }).catch(() => {}); else $('an-gr-indir').click(); } catch (_e) { $('an-gr-indir').click(); } }, 'image/png'); };
}

async function bugunKart(elId) {
  const el = $(elId), b = kopru(); if (!el || !b) return;
  stil();
  try {
    const bg = bugunStr(), dn = tarihEkle(bg, -1);
    const bas = new Date(dn + 'T00:00:00+03:00'), son = new Date(tarihEkle(bg, 1) + 'T00:00:00+03:00');
    const [sn, sv] = await Promise.all([
      b.getDocs(b.query(b.collection(b.db, 'sales'), b.where('ts', '>=', bas.toISOString()), b.where('ts', '<', son.toISOString()))),
      b.getDocs(b.query(b.collection(b.db, 'sevkiyatlar'), b.where('ts', '>=', bas.getTime()), b.where('ts', '<', son.getTime()))).catch(() => null)
    ]);
    const bad = new Set(); if (sv) sv.docs.forEach(d => { const x = d.data(); if (x.iptal || x.iade || x.silindi) bad.add(x.saleNo || d.id); });
    const l = sn.docs.map(d => ({ ...d.data(), id: d.id })).filter(s => (!s.tip || s.tip === 'satis') && !bad.has(s.id));
    const ozet = t => { const x = l.filter(s => tsTarih(s.ts) === t), c = x.reduce((a, s) => a + satisTutar(s), 0); return { adet: x.length, ciro: c, sepet: x.length ? c / x.length : 0 }; };
    const A = ozet(bg), B = ozet(dn);
    el.innerHTML = '<div id="analiz-yeni-bugun" class="an-card" style="margin:0"><div class="an-ch">📈 Bugün <button class="an-chip" onclick="switchAdminTab(\'analiz\')">Detaylı analiz →</button></div><div class="an-kpis">' +
      kpi('Ciro (KDV hariç)', TL(A.ciro), 'Satış tarihine göre', fark(A.ciro, B.ciro)) + kpi('Satış', N(A.adet), '', fark(A.adet, B.adet)) + '</div><div class="an-not">Dün: ' + TL(B.ciro) + ' · ' + B.adet + ' satış. Gerçek satış kayıtlarından; iptal/iade dahil değil.</div></div>';
  } catch (e) { el.innerHTML = '<div class="admin-empty" style="padding:12px">Bugünün özeti okunamadı: ' + esc(e && e.message) + '</div>'; }
}

// ── V12.19: Firebase okuma sayacı (meta/okuma-<gün>-<kişi>; her kullanıcının cihazı kendi sayısını yazar) ──
const OK = { gun: '', liste: null, yuk: false, hata: '' };
const okuGun = (geri) => new Date(Date.now() - 8 * 36e5 - (geri || 0) * 864e5).toISOString().slice(0, 10);
async function okumaYukle(gun) {
  const b = kopru(); if (!b) return; OK.yuk = true; OK.hata = ''; OK.gun = gun; cizim();
  try {   // meta koleksiyonu LİSTELENEMEZ (kurallar) → kişi belgeleri tek tek okunur (~kullanıcı sayısı kadar okuma)
    const ku = await b.getDocs(b.collection(b.db, 'kullanicilar')), liste = [];
    await Promise.all(ku.docs.map(async d => { const em = String(d.id).toLowerCase(), id = 'okuma-' + gun + '-' + em.replace(/[^a-z0-9]/g, '_').slice(0, 60); try { const x = await b.getDoc(b.doc(b.db, 'meta', id)); if (x.exists()) { const v = x.data(); if (v && v.e && v.k) liste.push(v); } } catch (_e) { /* tek belge okunamazsa atla */ } }));
    OK.liste = liste;
  } catch (e) { OK.hata = 'Okunamadı: ' + (e && e.message); OK.liste = null; }
  OK.yuk = false; cizim();
}
// V12.45: Okuma sayacı → Excel (gün × kişi × kaynak). Günlük özet, kişi×gün, kaynak×gün ve ham detay sayfaları; filtrelenip karar için kullanılır.
async function okumaExcel(btn) {
  const b = kopru(); if (!b) return; const eski = btn && btn.textContent; if (btn) { btn.disabled = true; btn.textContent = '⏳ Okunuyor…'; }
  try {
    const GUN = 14, gunler = Array.from({ length: GUN }, (_, i) => okuGun(i)).reverse();
    const ku = await b.getDocs(b.collection(b.db, 'kullanicilar')), ids = ku.docs.map(d => String(d.id).toLowerCase());
    const doc_ = [];
    for (let i = 0; i < gunler.length; i++) {   // gün gün (aynı anda en çok ~15 istek)
      const g = gunler[i];
      await Promise.all(ids.map(async em => { try { const x = await b.getDoc(b.doc(b.db, 'meta', 'okuma-' + g + '-' + em.replace(/[^a-z0-9]/g, '_').slice(0, 60))); if (x.exists()) doc_.push({ g, ...x.data() }); } catch (_e) { /* yoksay */ } }));
    }
    const kisi = e => String(e || '').split('@')[0], sur = v => String(v || '').split('-')[0];
    const ozet = [['Gün', 'Toplam okuma', 'Ücretsiz sınıra oran %', 'Cihaz/kişi sayısı']], kg = [['Gün', 'Kişi', 'Sürüm', 'Toplam okuma', 'Son yazım']], kay = {}, det = [['Gün', 'Kişi', 'Sürüm', 'Kaynak (koleksiyon ← fonksiyon)', 'Okuma']];
    gunler.forEach(g => { const L = doc_.filter(x => x.g === g); const t = L.reduce((a, x) => a + (Number(x.top) || 0), 0); ozet.push([g, t, Math.round(t / 500) / 1, L.length]); });
    doc_.sort((a, c) => (a.g < c.g ? -1 : a.g > c.g ? 1 : (c.top || 0) - (a.top || 0))).forEach(x => {
      kg.push([x.g, kisi(x.e), sur(x.v), Number(x.top) || 0, x.ts ? new Date(Number(x.ts) + 3 * 36e5).toISOString().slice(0, 16).replace('T', ' ') : '']);
      Object.keys(x.k || {}).forEach(k => { const n = Number(x.k[k]) || 0; det.push([x.g, kisi(x.e), sur(x.v), k, n]); const kk = x.g + '|' + k; kay[kk] = (kay[kk] || 0) + n; });
    });
    const ks = [['Gün', 'Kaynak', 'Okuma']]; Object.keys(kay).sort().forEach(k => { const [g, ad] = k.split('|'); ks.push([g, ad, kay[k]]); });
    const X = window.PrimAdmin && window.PrimAdmin.xlsxIndir; if (!X) throw new Error('Excel üretici yüklenemedi (sayfayı yenileyin)');
    X('okuma-' + gunler[0] + '_' + gunler[gunler.length - 1] + '.xlsx', [{ ad: 'Gunluk ozet', satirlar: ozet }, { ad: 'Kisi x gun', satirlar: kg }, { ad: 'Kaynak x gun', satirlar: ks }, { ad: 'Ham detay', satirlar: det }]);
  } catch (e) { OK.hata = 'Excel hazırlanamadı: ' + (e && e.message); cizim(); }
  finally { if (btn) { btn.disabled = false; btn.textContent = eski; } }
}
function okumaHtml() {
  if (!OK.gun && !OK.yuk) { setTimeout(() => okumaYukle(okuGun(0)), 0); }
  const gunler = [[okuGun(0), 'Bugün'], [okuGun(1), 'Dün'], [okuGun(2), 'Önceki gün']];
  let h = '<div class="an-card"><div class="an-ch">📈 Firebase okuma sayacı</div><div class="an-s" style="margin-bottom:8px">Gün, Firebase\'in sayma düzenine göre <b>11:00 – ertesi gün 11:00</b>. Ücretsiz sınır: günde 50.000 okuma. Her cihaz kendi okumasını en çok 10 dakikada bir yazar; en güncel rakam için kişiler uygulamayı arka plana attıktan sonra bakın. Bu sürümden önce açık kalmış cihazlar görünmez.</div><div class="an-row">'
    + gunler.map(([g, e]) => '<button class="an-chip' + (OK.gun === g ? ' on' : '') + '" data-an-okgun="' + g + '">' + e + '</button>').join('') + '<button class="an-chip" data-an-okxl="14" style="margin-left:auto">📥 Excel · 14 gün</button></div>';
  if (OK.yuk) return h + '<div class="an-bos">⏳ Yükleniyor…</div></div>';
  if (OK.hata) return h + '<div class="an-bos" style="color:#dc2626">⚠️ ' + esc(OK.hata) + '</div></div>';
  const L = OK.liste || []; if (!L.length) return h + '<div class="an-bos">Bu gün için henüz kayıt yok (sayaç yeni sürümlerde çalışır).</div></div>';
  const top = L.reduce((s, x) => s + (Number(x.top) || 0), 0), kay = {};
  L.forEach(x => Object.keys(x.k || {}).forEach(k => { kay[k] = (kay[k] || 0) + (Number(x.k[k]) || 0); }));
  const ks = Object.keys(kay).sort((a, b) => kay[b] - kay[a]).slice(0, 15), mx = kay[ks[0]] || 1;
  h += '<div class="an-row" style="margin:10px 0"><div><div class="an-s">Toplam (sayaçlı cihazlar)</div><div class="an-t">' + N(top) + '</div></div><div style="margin-left:18px"><div class="an-s">Ücretsiz sınıra oran</div><div class="an-t">%' + Math.round(top / 500) + '</div></div></div>';
  h += '<div class="an-lb" style="margin-top:6px">Kaynağa göre</div>' + ks.map(k => '<div style="margin:5px 0"><div style="display:flex;justify-content:space-between;font-size:.72rem"><span>' + esc(k) + '</span><b>' + N(kay[k]) + '</b></div><div style="height:5px;border-radius:4px;background:#e2e8f0"><div style="height:5px;border-radius:4px;background:#0f172a;width:' + Math.max(2, Math.round(kay[k] / mx * 100)) + '%"></div></div></div>').join('');
  h += '<div class="an-lb" style="margin-top:12px">Kişiye göre</div>' + L.slice().sort((a, b) => (b.top || 0) - (a.top || 0)).map(x => '<div style="display:flex;justify-content:space-between;font-size:.72rem;margin:4px 0"><span>' + esc(String(x.e).split('@')[0]) + (x.v ? ' <span style="color:#94a3b8">' + esc(String(x.v).slice(0, 12)) + '</span>' : '') + '</span><b>' + N(x.top) + '</b></div>').join('');
  return h + '</div>';
}

// ── render ──
function cizim() {
  const kok = $('analiz-yeni'); if (!kok) return;
  let h = '<div class="an-bas"><div><div class="an-t">Satış Analizi</div><div class="an-s">Gerçek satış kayıtlarından · ' + tarihGoster(D.bas) + ' – ' + tarihGoster(D.bit) + '</div></div>' + (veri ? '<span style="display:flex;gap:6px"><button class="an-chip" data-an-yayin="1" title="Son 30 gün özetini ve ürün listelerini personelin Performansım ekranına yazar">📤 Personele yayınla</button><button class="an-chip" data-an-kopya="1">📋 Kopyala</button></span>' : '') + '</div>';
  let H = null;
  if (veri) { try { H = hesapla(veri); } catch (e) { hata = 'Hesaplama hatası: ' + e.message; console.error('Analiz:', e); } }
  h += filtrePanel(H);
  if (D.sekme === 'okuma') h += sekmeler() + okumaHtml();
  else if (yukleniyor && !veri) h += '<div class="an-bos">⏳ Analiz yükleniyor…</div>';
  else if (hata) h += '<div class="an-bos" style="color:#dc2626">⚠️ ' + esc(hata) + '</div>';
  else if (H) {
    H._metin = paylasMetin(H); W.__analizMetin = H._metin;
    h += sekmeler() + (yukleniyor ? '<div class="an-pn">⏳ Güncelleniyor…</div>' : '') + (D.sekme === 'ozet' ? ozetHtml(H) : D.sekme === 'urun' ? urunHtml(H) : D.sekme === 'personel' ? personelHtml(H) : zamanHtml(H));
  }
  kok.innerHTML = h;
}

async function yenile(force) {
  const my = ++istek; yukleniyor = true; hata = ''; cizim();
  try { const v = await yukle(!!force); if (my !== istek) return; veri = v; }
  catch (e) { if (my !== istek) return; hata = 'Veri çekilemedi: ' + (e && e.message); veri = null; }
  yukleniyor = false; cizim(); otoYayin();
}

function olay(e) {
  const t = e.target.closest('[data-an-tip],[data-an-nk],[data-an-sk],[data-an-gun],[data-an-ac],[data-an-ozel],[data-an-yenile],[data-an-kopya],[data-an-yayin],[data-an-okgun],[data-an-okxl],[data-an-gorsel]'); if (!t) return;
  const d = t.dataset;
  if (d.anOkxl !== undefined) { okumaExcel(t); return; }
  if (d.anGorsel !== undefined) { gorselAc(false); return; }
  if (d.anTip) { aralikAyarla(d.anTip); D.nokta = 'hepsi'; yenile(false); }
  else if (d.anNk) { D.nokta = d.anNk; cizim(); }
  else if (d.anSk) { D.sekme = d.anSk; cizim(); }
  else if (d.anGun) { D.gun = d.anGun; cizim(); }
  else if (d.anAc) { D.acik[d.anAc] = !D.acik[d.anAc]; cizim(); }
  else if (d.anOzel) { const b = $('an-bas'), s = $('an-bit'); if (b && s && /^\d{4}-\d{2}-\d{2}$/.test(b.value) && /^\d{4}-\d{2}-\d{2}$/.test(s.value) && b.value <= s.value && gunFark(b.value, s.value) <= 365) { D.tip = 'ozel'; D.bas = b.value; D.bit = s.value; yenile(false); } else { alert('Tarih aralığı geçersiz (en fazla 1 yıl).'); } }
  else if (d.anOkgun) okumaYukle(d.anOkgun);
  else if (d.anYenile) yenile(true);
  else if (d.anYayin) { t.disabled = true; t.textContent = '⏳ Yazılıyor…'; paylasimYayinla().then(() => { sonYayin = Date.now(); t.textContent = '✓ Yayınlandı'; }).catch(e => { t.textContent = '⚠️ ' + (e && e.message || 'Hata'); }).finally(() => setTimeout(() => { t.disabled = false; t.textContent = '📤 Personele yayınla'; }, 2500)); }
  else if (d.anKopya) { try { navigator.clipboard.writeText(W.__analizMetin || ''); t.textContent = '✓ Kopyalandı'; setTimeout(() => { t.textContent = '📋 Kopyala'; }, 1500); } catch (_e) { /* yoksay */ } }
}

const CSS0 = `
#analiz-yeni{--an-ink:var(--text,#0f172a);padding:2px 0 24px}
#analiz-yeni .an-bas{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:4px 0 12px}
#analiz-yeni .an-t{font-size:1.05rem;font-weight:800;letter-spacing:-.01em}
#analiz-yeni .an-s{font-size:.68rem;color:var(--text-3,#64748b);margin-top:2px}
#analiz-yeni .an-filtre{background:var(--surface,#fff);border:1px solid var(--border,#e2e8f0);border-radius:14px;padding:10px 12px;margin-bottom:12px}
#analiz-yeni .an-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:4px 0}
#analiz-yeni .an-lb{font-size:.62rem;font-weight:700;color:var(--text-3,#64748b);text-transform:uppercase;letter-spacing:.04em;margin-right:2px}
#analiz-yeni .an-chip{border:1px solid var(--border,#e2e8f0);background:var(--surface,#fff);color:var(--text-2,#334155);border-radius:999px;padding:6px 12px;font-size:.7rem;font-weight:600;cursor:pointer}
#analiz-yeni .an-chip.on{background:#0f172a;border-color:#0f172a;color:#fbbf24}
#analiz-yeni .an-yenile{margin-left:auto}
#analiz-yeni input[type=date],#analiz-yeni select{border:1px solid var(--border,#e2e8f0);border-radius:8px;padding:5px 8px;font-size:.72rem;background:var(--surface,#fff);color:var(--text,#0f172a)}
#analiz-yeni .an-tabs{display:flex;gap:4px;background:var(--bg-2,#f1f5f9);padding:4px;border-radius:12px;margin-bottom:12px;overflow-x:auto}
#analiz-yeni .an-tab{flex:1;white-space:nowrap;border:0;background:transparent;border-radius:9px;padding:8px 10px;font-size:.74rem;font-weight:700;color:var(--text-3,#64748b);cursor:pointer}
#analiz-yeni .an-tab.on{background:var(--surface,#fff);color:var(--text,#0f172a);box-shadow:0 1px 4px rgba(15,23,42,.12)}
#analiz-yeni .an-kpis{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-bottom:10px}
#analiz-yeni .an-kpis.two{margin-bottom:0}
#analiz-yeni .an-kpi{background:linear-gradient(160deg,#0f172a,#1e293b);color:#fff;border-radius:14px;padding:12px 14px}
#analiz-yeni .an-kpis.two .an-kpi{background:var(--bg-2,#f1f5f9);color:var(--text,#0f172a)}
#analiz-yeni .an-kl{font-size:.6rem;text-transform:uppercase;letter-spacing:.05em;opacity:.7;font-weight:700}
#analiz-yeni .an-kv{font-size:1.3rem;font-weight:800;margin:3px 0;letter-spacing:-.02em}
#analiz-yeni .an-ks{font-size:.62rem;opacity:.85;display:flex;gap:6px;flex-wrap:wrap;align-items:center}
#analiz-yeni .an-d{font-weight:800;padding:1px 6px;border-radius:6px;font-size:.6rem}
#analiz-yeni .an-d.up{background:rgba(34,197,94,.2);color:#16a34a}
#analiz-yeni .an-d.dn{background:rgba(239,68,68,.2);color:#ef4444}
#analiz-yeni .an-card{background:var(--surface,#fff);border:1px solid var(--border,#e2e8f0);border-radius:14px;padding:12px 14px;margin-bottom:10px}
#analiz-yeni .an-ch{display:flex;justify-content:space-between;align-items:center;font-size:.76rem;font-weight:800;margin-bottom:8px}
#analiz-yeni .an-ch b{background:var(--bg-2,#f1f5f9);border-radius:999px;padding:1px 9px;font-size:.66rem;color:var(--text-2,#334155)}
#analiz-yeni .an-not,#analiz-yeni .an-pn{font-size:.62rem;color:var(--text-3,#64748b);margin-top:8px;line-height:1.45}
#analiz-yeni .an-pn{margin:0 2px 10px}
#analiz-yeni .an-bos{text-align:center;color:var(--text-3,#64748b);font-size:.72rem;padding:14px 6px}
#analiz-yeni .an-big{font-size:.86rem;font-weight:800;margin:2px 0 8px}
#analiz-yeni .an-sub{font-size:.62rem;font-weight:700;color:var(--text-3,#64748b);margin:6px 0}
#analiz-yeni .an-br{display:grid;grid-template-columns:minmax(80px,32%) 1fr auto;gap:8px;align-items:center;padding:4px 0;font-size:.7rem}
#analiz-yeni .an-bn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
#analiz-yeni .an-bt{height:8px;background:var(--bg-2,#f1f5f9);border-radius:999px;overflow:hidden}
#analiz-yeni .an-bt i{display:block;height:100%;background:#d4a017;border-radius:999px}
#analiz-yeni .an-bv{font-weight:800;text-align:right;white-space:nowrap}
#analiz-yeni .an-bv small{font-weight:500;color:var(--text-3,#64748b)}
#analiz-yeni .an-ur{display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid var(--border,#e2e8f0);font-size:.7rem}
#analiz-yeni .an-ur span:first-child{font-weight:600;overflow:hidden;text-overflow:ellipsis}
#analiz-yeni .an-ur span:last-child,#analiz-yeni .an-ur b{white-space:nowrap;color:var(--text-2,#334155)}
#analiz-yeni .an-more{margin-top:8px;border:0;background:none;color:#2563eb;font-size:.68rem;font-weight:700;cursor:pointer;padding:4px 0}
#analiz-yeni .an-spark{display:flex;align-items:flex-end;gap:2px;height:84px}
#analiz-yeni .an-spark i{flex:1;background:linear-gradient(#d4a017,#b45309);border-radius:3px 3px 0 0;min-width:2px}
#analiz-yeni .an-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px;margin-bottom:10px}
#analiz-yeni .an-pc{background:var(--surface,#fff);border:1px solid var(--border,#e2e8f0);border-radius:14px;padding:12px}
#analiz-yeni .an-ph{display:flex;align-items:center;gap:10px}
#analiz-yeni .an-ph small{display:block;font-size:.6rem;color:var(--text-3,#64748b)}
#analiz-yeni .an-rk{width:24px;height:24px;border-radius:50%;background:#0f172a;color:#fbbf24;font-weight:800;font-size:.68rem;display:flex;align-items:center;justify-content:center}
#analiz-yeni .an-pp{margin-left:auto;font-weight:800;font-size:.8rem}
#analiz-yeni .an-pb{height:6px;background:var(--bg-2,#f1f5f9);border-radius:999px;overflow:hidden;margin:9px 0}
#analiz-yeni .an-pb i{display:block;height:100%;background:#d4a017}
#analiz-yeni .an-pg{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
#analiz-yeni .an-pg small{display:block;font-size:.56rem;color:var(--text-3,#64748b);text-transform:uppercase;letter-spacing:.03em}
#analiz-yeni .an-pg b{font-size:.76rem}
#analiz-yeni .an-hr{display:grid;grid-template-columns:22px 1fr 64px;gap:8px;align-items:center;font-size:.64rem;padding:2px 0}
#analiz-yeni .an-ht{display:flex;flex-direction:column;gap:2px}
#analiz-yeni .an-ht i{display:block;height:6px;border-radius:999px}
#analiz-yeni .g{background:#16a34a}
#analiz-yeni .r{background:#dc2626}
#analiz-yeni .an-hr b{text-align:right}
#analiz-yeni .an-hr em{font-style:normal;color:#dc2626}
#analiz-yeni .an-lg{font-size:.62rem;color:var(--text-3,#64748b);margin:4px 0 8px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
#analiz-yeni .an-lg i{width:9px;height:9px;border-radius:50%;display:inline-block}
#analiz-yeni .an-tip{background:#fffbeb;border:1px solid #fde68a;color:#92400e;border-radius:10px;padding:8px 10px;font-size:.66rem;margin-top:10px}
`;
const CSS = CSS0.replace(/#analiz-yeni(?=[ {])/g, ':is(#analiz-yeni,#analiz-bugun)');
function stil() { /* #analiz-yeni ve #analiz-bugun kapsamı */ if ($('analiz-yeni-css')) return; const s = document.createElement('style'); s.id = 'analiz-yeni-css'; s.textContent = CSS; document.head.appendChild(s); }

function ac(force) {
  const kok = $('analiz-yeni'); if (!kok) return false;
  stil();
  if (!kok.dataset.bagli) { kok.addEventListener('click', olay); kok.addEventListener('change', e => { if (e.target && e.target.id === 'an-esik') { D.stokEsik = Number(e.target.value) || 0; cizim(); } }); kok.dataset.bagli = '1'; }
  if (!D.bas) aralikAyarla('30');
  yenile(!!force);
  return true;
}

W.Analiz = { ac, bugunKart, versiyon: 'V12.15' };
