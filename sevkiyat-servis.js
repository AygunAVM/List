// ═══════════════════════════════════════════════════════════════
//  V12.55 — SERVIS EKRANI KOPRUSU
//  Sevkiyat kaydindan, servis ekibinin gorecegi MINIMUM ozeti (servisIsleri koleksiyonu) uretir ve esitler.
//  Servise giden alanlar: musteri adi, telefon, adres, teslim tarihi/saati, urun adi/kodu/seri, depo, durum.
//  ASLA gitmeyen: fiyat, odeme, T.C., fatura, prim, indirim, serbest not, satici.
//  Yetki: meta/servisKullanicilar { liste:[{email, servisler:[], aktif}], kapali:[email] } (yalniz yonetici yazar).
//  Ozet belgesinin servisEpostalar dizisi, kuralda erisim anahtaridir (profil okumasi gerekmez).
// ═══════════════════════════════════════════════════════════════
import { B, COL, kalemListe, kalemTur, kalemTamam, grupTeslim, hizmetKalemi, svkNo, yonetici, depoYetkili, eposta, tumServisAdlari, esc } from './sevkiyat-veri.js?v=V12.114-20261218-1309';

export const SVC = 'servisIsleri';
const MAP_DOC = ['meta', 'servisKullanicilar'];
const GUN = 864e5, TR_OFSET = 3 * 36e5;
const trK = x => String(x == null ? '' : x).trim().toLocaleLowerCase('tr');
const TRC = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u' };
export const servisSlug = ad => trK(ad).replace(/[çğıöşü]/g, c => TRC[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'x';
export const servisDocId = (saleNo, ad) => String(saleNo).replace(/[\/\s]/g, '_') + '__' + servisSlug(ad);
// Turkiye saatiyle gun sonu (23:59:59) — TR yil boyu UTC+3
export const gunSonu = ms => (Math.floor((ms + TR_OFSET) / GUN) + 1) * GUN - TR_OFSET - 1000;

// Kayittaki (servise giden) servis adlari — ayni sirada, tekrarsiz
export function kayitServisAdlari(s) {
  const g = [];
  if (!s) return g;
  kalemListe(s).forEach(k => {
    if (hizmetKalemi(k) || kalemTur(s, k) !== 'servis') return;
    const a = String(k.servis || s.atananServis || '').trim();
    if (a && !g.some(x => trK(x) === trK(a))) g.push(a);
  });
  return g;
}

// SAF FONKSIYON: kayit + yetkili kisiler → { servisAdi: servisIsleri belgesi }
export function servisProjeksiyon(s, kisiler, simdi) {
  const out = new Map();
  if (!s || !s.saleNo) return out;
  const iptal = !!(s.iptal || s.silindi || s.iade), kapali = !!(s.kapali || s.teslimEdildi);
  kayitServisAdlari(s).forEach(ad => {
    const postalar = [...new Set((kisiler || []).filter(k => k && k.aktif !== false && (k.servisler || []).some(x => trK(x) === trK(ad))).map(k => trK(k.email)))].filter(Boolean);
    if (!postalar.length) return;   // bu servisi hicbir etkin kullanici gormuyor
    const satir = kalemListe(s).filter(k => !hizmetKalemi(k) && kalemTur(s, k) === 'servis' && trK(k.servis || s.atananServis) === trK(ad));
    const teslimli = k => !!k.teslim || !!(s.teslimler && s.teslimler.servis) || (!s.teslimler && !!s.servisTeslim);
    const hepsiTeslim = satir.length > 0 && satir.every(teslimli);
    const tTeslim = hepsiTeslim ? ([...satir.map(k => k.teslim), s.teslimler && s.teslimler.servis, grupTeslim(s, 'servis'), s.servisTeslim].filter(Boolean).sort((a, b) => (b.t || 0) - (a.t || 0))[0] || null) : null;
    const grup = new Map();
    satir.forEach(k => {
      const ad2 = String(k.urun || k.kod || '').trim(), depo = String(k.depo || '').trim(), anah = trK(k.kod) + '|' + trK(ad2) + '|' + trK(depo);
      if (!grup.has(anah)) grup.set(anah, { ad: ad2, kod: String(k.kod || ''), depo, adet: 0, hazir: true, seriler: [] });
      const g = grup.get(anah); g.adet++; if (!kalemTamam(k)) g.hazir = false;
      if (k.seriNo && String(k.seriNo).trim()) g.seriler.push(String(k.seriNo).trim());
    });
    const durum = iptal ? 'iptal' : hepsiTeslim ? 'teslim_alindi' : (satir.length && satir.every(kalemTamam) ? 'hazir' : 'hazirlaniyor');
    let bitis;
    if (iptal) bitis = simdi;
    else if (kapali) bitis = gunSonu(Number(s.teslimEdildi && s.teslimEdildi.t) || simdi);
    else if (hepsiTeslim) bitis = gunSonu(((tTeslim && tTeslim.t) || simdi) + 2 * GUN);
    else bitis = gunSonu(simdi + 30 * GUN);
    const acik = !iptal && bitis > simdi;
    out.set(ad, {
      saleNo: String(s.saleNo), no: svkNo(s), servis: ad, servisEpostalar: acik ? postalar : [], acik, durum,
      musteri: String(s.musteri || ''), telefon: String(s.telefon || ''), telefon2: String(s.telefon2 || ''), adres: String(s.adres || ''),
      teslimTarihi: String(s.teslimTarihi || ''), teslimSaati: String(s.teslimSaati || ''),
      urunler: [...grup.values()],
      teslimAlan: tTeslim ? String(tTeslim.alan || '') : '', teslimT: tTeslim ? Number(tTeslim.t) || 0 : 0,
      bitis: new Date(bitis), guncel: simdi
    });
  });
  return out;
}

// ── Yetkili kisi listesi (onbellekli) ──
let harita = { t: 0, liste: [], kapali: [], var: false };
export async function haritaYukle(zorla) {
  if (!zorla && Date.now() - harita.t < 10 * 60 * 1000) return harita;
  const b = B(); if (!b) return harita;
  try {
    const sn = await b.getDoc(b.doc(b.db, MAP_DOC[0], MAP_DOC[1]));
    const v = sn.exists() ? sn.data() : {};
    const kapali = (v.kapali || []).map(trK);
    const liste = (v.liste || []).map(k => ({ email: trK(k.email), ad: String(k.ad || ''), servisler: Array.isArray(k.servisler) ? k.servisler : [], aktif: k.aktif !== false && !kapali.includes(trK(k.email)) }));
    harita = { t: Date.now(), liste, kapali, var: liste.some(k => k.aktif && k.servisler.length) };
  } catch (_e) { harita.t = Date.now(); }
  return harita;
}

// ── Esitleme (hata asla ana islemi bozmaz) ──
const imzalar = new Map();
const imzaOf = d => JSON.stringify({ ...d, guncel: 0, bitis: d.bitis.getTime() });
export async function servisSenk(onceki, s, zorla) {
  try {
    if (!s || !s.saleNo) return;
    const b = B(), h = await haritaYukle(); if (!b || !h.var) return;
    const yeni = servisProjeksiyon(s, h.liste, Date.now());
    for (const [ad, d] of yeni) {
      const id = servisDocId(s.saleNo, ad), im = imzaOf(d);
      if (!zorla && imzalar.get(id) === im) continue;
      await b.setDoc(b.doc(b.db, SVC, id), d, { merge: true });   // merge: servisin yazdigi teslimEttim alani korunur
      imzalar.set(id, im);
    }
    for (const ad of kayitServisAdlari(onceki)) {   // servisi degisen / kalkan satir: eski servisin belgesini kapat
      if (yeni.has(ad) || kayitServisAdlari(s).some(x => trK(x) === trK(ad))) continue;
      const id = servisDocId(s.saleNo, ad);
      try { await b.updateDoc(b.doc(b.db, SVC, id), { acik: false, servisEpostalar: [], durum: 'iptal', bitis: new Date(), guncel: Date.now() }); } catch (_e) { /* belge yoktu */ }
      imzalar.delete(id);
    }
  } catch (e) { console.warn('servis esitleme:', e && e.message ? e.message : e); }
}

// ── Bakim: suresi dolanlari kapat, 3 gunden eskiyi sil (yalniz admin/destek; 30 dk'da bir) ──
export async function servisBakim(zorla) {
  try {
    if (!depoYetkili()) return { kapanan: 0, silinen: 0 };
    const b = B(); if (!b) return { kapanan: 0, silinen: 0 };
    const LS = 'svc_bakim';
    if (!zorla) { try { if (Date.now() - Number(localStorage.getItem(LS) || 0) < 30 * 60 * 1000) return { kapanan: 0, silinen: 0 }; } catch (_e) { /* yoksay */ } }
    const h = await haritaYukle(); if (!h.var && !zorla) return { kapanan: 0, silinen: 0 };
    try { localStorage.setItem(LS, String(Date.now())); } catch (_e) { /* yoksay */ }
    const sn = await b.getDocs(b.query(b.collection(b.db, SVC), b.where('bitis', '<', new Date()), b.limit(300)));
    let kapanan = 0, silinen = 0;
    const batch = b.writeBatch(b.db);
    sn.docs.forEach(d => {
      const v = d.data(), bt = v.bitis && v.bitis.toMillis ? v.bitis.toMillis() : 0;
      if (bt < Date.now() - 3 * GUN) { batch.delete(d.ref); silinen++; }
      else if (v.acik || (v.servisEpostalar || []).length) { batch.update(d.ref, { acik: false, servisEpostalar: [] }); kapanan++; }
    });
    if (kapanan || silinen) await batch.commit();
    return { kapanan, silinen };
  } catch (e) { console.warn('servis bakim:', e && e.message ? e.message : e); return { kapanan: 0, silinen: 0, hata: true }; }
}

// ── Tum acik kayitlari yeniden esitle (yonetici) ──
export async function servisYenidenEsitle(ilerle) {
  const b = B(); await haritaYukle(true);
  const sn = await b.getDocs(b.query(b.collection(b.db, COL), b.where('kapali', '==', false), b.limit(500)));
  let n = 0;
  for (const d of sn.docs) { await servisSenk(null, { ...d.data(), saleNo: d.id }, true); n++; if (ilerle && n % 20 === 0) ilerle(n, sn.size); }
  return { kayit: sn.size };
}

// ── Servisin yazdigi not / "teslim ettim" bildirimi: sevkiyat detayinda gosterilir (kayit basina 1 okuma, 30 sn'de bir) ──
const bildirim = new Map(), bildirimT = new Map();
const zamanTR = ms => { const d = new Date(ms); return d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }); };
export function servisBildirimHtml(saleNo) {
  const L = (bildirim.get(String(saleNo)) || []).filter(d => d.servisNot || d.teslimEttim);
  if (!L.length) return '';
  return '<div class="svk-card"><div class="svk-ch">🚚 Servis bildirimi</div><div style="padding:10px 14px;display:grid;gap:10px">' + L.map(d =>
    '<div><b>' + esc(d.servis) + '</b>' + (d.teslimEttim ? ' <span style="color:#16A34A;font-weight:700">· Müşteriye teslim edildi' + (d.teslimEttimT ? ' (' + esc(zamanTR(d.teslimEttimT)) + ')' : '') + '</span>' : '') +
    (d.servisNot ? '<div style="margin-top:4px;white-space:pre-wrap">' + esc(d.servisNot) + '</div><div style="font-size:.74rem;opacity:.65">Servis notu' + (d.servisNotT ? ' · ' + esc(zamanTR(d.servisNotT)) : '') + '</div>' : '') + '</div>').join('') + '</div></div>';
}
export async function servisBildirimYukle(saleNo, yenile) {
  try {
    const id = String(saleNo), simdi = Date.now();
    if (simdi - (bildirimT.get(id) || 0) < 30000) return;
    bildirimT.set(id, simdi);
    const h = await haritaYukle(); const b = B(); if (!b || !h.var) return;
    const sn = await b.getDocs(b.query(b.collection(b.db, SVC), b.where('saleNo', '==', id), b.limit(6)));
    const yeni = sn.docs.map(d => d.data()), eski = JSON.stringify(bildirim.get(id) || []);
    bildirim.set(id, yeni);
    if (JSON.stringify(yeni) !== eski && yenile) yenile();
  } catch (_e) { /* bildirim yuklenemezse detay yine acilir */ }
}

// ═══ YONETICI EKRANI: Yonetici Araclari → Servis kullanicilari ═══
let taslak = { liste: [], yuklendi: false };
const kok = () => document.getElementById('sv-kart');
function satirHtml(k, i) {
  const adlar = tumServisAdlari();
  return '<div class="sv-satir' + (k.aktif ? '' : ' sv-kapali') + '">' +
    '<input class="svk-in" data-sv="mail" data-i="' + i + '" type="email" inputmode="email" autocomplete="off" placeholder="servis@eposta.com" value="' + esc(k.email) + '">' +
    '<input class="svk-in" data-sv="ad" data-i="' + i + '" autocomplete="off" maxlength="40" placeholder="Ad (isteğe bağlı)" value="' + esc(k.ad || '') + '">' +
    '<div class="sv-chips">' + (adlar.length ? adlar.map(a => '<button type="button" class="svk-btn kucuk' + (k.servisler.some(x => trK(x) === trK(a)) ? ' koyu' : '') + '" data-sv="chip" data-i="' + i + '" data-ad="' + esc(a) + '">' + esc(a) + '</button>').join('') : '<span class="svk-not">Önce Tanımlar’da marka servislerini girin.</span>') + '</div>' +
    '<div class="sv-eylem">' + (k.aktif
      ? '<button type="button" class="svk-btn kucuk tehlike" data-sv="kapat" data-i="' + i + '">Erişimi hemen kapat</button>'
      : '<button type="button" class="svk-btn kucuk" data-sv="ac" data-i="' + i + '">Erişimi aç</button>') +
    '<button type="button" class="svk-btn kucuk" data-sv="sil" data-i="' + i + '">Satırı sil</button></div></div>';
}
function kartCiz() {
  const k = kok(); if (!k) return;
  k.querySelector('.sv-icerik').innerHTML = taslak.liste.map(satirHtml).join('') +
    '<div class="svk-eylem"><button type="button" class="svk-btn kucuk" data-sv="ekle">+ Servis kullanıcısı ekle</button></div>';
}
export function servisKartHtml() {
  if (!yonetici()) return '';
  return '<div class="svk-card" id="sv-kart"><div class="svk-ch">🚚 Servis kullanıcıları</div><div class="svk-cb">' +
    '<style>.sv-satir{display:grid;gap:6px;padding:10px 0;border-bottom:1px solid rgba(128,128,128,.25)}.sv-kapali{opacity:.55}.sv-chips,.sv-eylem{display:flex;flex-wrap:wrap;gap:6px}</style>' +
    '<p class="svk-not">Servis ekibi, ayrı “Aygün Servis” uygulamasından <b>yalnız kendi servis adına atanmış işleri</b> görür (fiyat/ödeme/T.C. görmez). Hesabı önce Firebase → Authentication → <b>Add user</b> ile açın, e-postayı buraya yazın ve servis adlarını seçin. ' +
    '“Erişimi hemen kapat” anında etki eder (kayıtlar çekilir + kural engeller).</p>' +
    '<div class="sv-icerik"><p class="svk-not">Yükleniyor…</p></div>' +
    '<div class="svk-eylem" style="margin-top:10px"><button type="button" class="svk-btn koyu" data-sv="kaydet">Kaydet ve eşitle</button> <button type="button" class="svk-btn" data-sv="esitle">Açık kayıtları yeniden eşitle</button></div>' +
    '<div class="sv-durum svk-not" style="margin-top:8px"></div></div></div>';
}
const durum = m => { const e = kok() && kok().querySelector('.sv-durum'); if (e) e.textContent = m; };
export async function servisKartBaslat() {
  if (!yonetici() || !kok()) return;
  try {
    const h = await haritaYukle(true);
    taslak.liste = h.liste.map(k => ({ email: k.email, ad: k.ad, servisler: k.servisler.slice(), aktif: k.aktif }));
    taslak.yuklendi = true;
  } catch (_e) { /* yoksay */ }
  kartCiz();
}
async function cekEposta(email) {   // kapatilan kisinin acik belgelerinden e-postayi hemen cikar
  const b = B();
  const sn = await b.getDocs(b.query(b.collection(b.db, SVC), b.where('servisEpostalar', 'array-contains', trK(email)), b.limit(400)));
  const batch = b.writeBatch(b.db);
  sn.docs.forEach(d => batch.update(d.ref, { servisEpostalar: (d.data().servisEpostalar || []).filter(x => trK(x) !== trK(email)) }));
  if (sn.size) await batch.commit();
  return sn.size;
}
async function kaydet() {
  const b = B(), gor = new Set(), liste = [];
  for (const k of taslak.liste) {
    const e = trK(k.email);
    if (!e && !k.servisler.length) continue;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return durum('Geçersiz e-posta: ' + (k.email || '(boş)'));
    if (gor.has(e)) return durum('Aynı e-posta iki kez yazılmış: ' + e);
    gor.add(e); liste.push({ email: e, ad: String(k.ad || '').trim().slice(0, 40), servisler: k.servisler.slice(0, 20), aktif: k.aktif !== false });
  }
  const onceki = harita.liste.map(k => k.email);
  durum('Kaydediliyor…');
  await b.setDoc(b.doc(b.db, MAP_DOC[0], MAP_DOC[1]), { liste, kapali: liste.filter(k => !k.aktif).map(k => k.email), t: Date.now(), u: eposta() });
  await haritaYukle(true);
  let cekilen = 0;
  for (const k of liste.filter(x => !x.aktif)) cekilen += await cekEposta(k.email);
  for (const e of onceki.filter(x => !gor.has(x))) cekilen += await cekEposta(e);   // listeden silinenler
  const r = await servisYenidenEsitle();
  durum('Kaydedildi. ' + r.kayit + ' açık sevkiyat eşitlendi' + (cekilen ? ', ' + cekilen + ' belgeden erişim çekildi' : '') + '.');
}
let bagli = false;
export function servisAdminBagla() {
  if (bagli) return; bagli = true;
  document.addEventListener('input', e => {
    const t = e.target; if (!t || !t.dataset || !t.dataset.sv) return;
    const k = taslak.liste[Number(t.dataset.i)]; if (!k) return;
    if (t.dataset.sv === 'mail') k.email = t.value; else if (t.dataset.sv === 'ad') k.ad = t.value;
  });
  document.addEventListener('click', async e => {
    const t = e.target && e.target.closest ? e.target.closest('[data-sv]') : null; if (!t || !kok() || !kok().contains(t)) return;
    const a = t.dataset.sv, i = Number(t.dataset.i), k = taslak.liste[i];
    try {
      if (a === 'ekle') { taslak.liste.push({ email: '', ad: '', servisler: [], aktif: true }); kartCiz(); }
      else if (a === 'sil') { taslak.liste.splice(i, 1); kartCiz(); }
      else if (a === 'chip' && k) { const ad = t.dataset.ad, j = k.servisler.findIndex(x => trK(x) === trK(ad)); if (j >= 0) k.servisler.splice(j, 1); else k.servisler.push(ad); kartCiz(); }
      else if (a === 'ac' && k) { k.aktif = true; kartCiz(); }
      else if (a === 'kapat' && k) { k.aktif = false; kartCiz(); t.disabled = true; await kaydet(); }
      else if (a === 'kaydet') { t.disabled = true; await kaydet(); t.disabled = false; }
      else if (a === 'esitle') { t.disabled = true; durum('Eşitleniyor…'); const r = await servisYenidenEsitle((n, m) => durum('Eşitleniyor… ' + n + '/' + m)); const bk = await servisBakim(true); durum('Tamam. ' + r.kayit + ' açık sevkiyat eşitlendi; süresi dolan ' + bk.kapanan + ' kapatıldı, ' + bk.silinen + ' silindi.'); t.disabled = false; }
    } catch (er) { durum('Hata: ' + (er && er.message ? er.message : er) + ' (kuralların yayınlandığından emin olun)'); t.disabled = false; }
  });
}
