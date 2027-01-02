// ═══════════════════════════════════════════════════════════════
//  V12.0 — PRİM · ADMİN TARAFI  (Admin → 💰 Prim)
//   Hesap   : ay seç → teslim edilen satışlardan hesapla → personel özetlerini yayınla
//   Kapanış : mağaza kapanış noktaları (SP, NF → S-NF/V-NF, VŞ, SÇ, Diğer — ekle/çıkar) + günlük rapor/prim mesajı
//   Ayarlar : KDV, gam/ürün/sigorta oranları, ekstra prim, hedefler, dönem dağılımı, gölge mod
//  Firestore: meta/primAyarlar · meta/primHedefler (yalnız Admin) · primOzet/{ay__eposta} (personel kendi dokümanını okur)
// ═══════════════════════════════════════════════════════════════
import * as P from './prim.js?v=V14.27-20270102-1415';
import { esc, TL, TL2, PY, kopru, kullanici, yonetici, ayar, ayarYukle, ayarUygula, cssEkle } from './prim-personel.js?v=V14.27-20270102-1415';

const W = window, $ = id => document.getElementById(id);
const kok = () => $('admin-prim-body');
let destekListesi = [], destekVeri = null;
let alt = 'hesap', ay = P.ayStr(Date.now()), kapGun = P.gunStr(Date.now());
let hedefSurumT = 0;   // V14.17: yüklenen primHedefler belgesinin 'guncelleme' damgası (kayıpsız yazma kontrolü)
let taslak = null, hedefTaslak = {}, hedeflerYuklendi = false, kisiListesi = null, tumKisiler = [];
const detAcik = new Set();
let ksFiltre = 'hepsi', kisiAcik = '', duzeltmeler = {}, dzAcik = '', sorunFiltre = 'acik', sorunAra = '', sorunKisi = '', sorunSira = 'onerilen', dzTaslak = null, dzHata = '';
let gorunumler = {}, bekleyenKayitlar = [];   // V12.6: görünüm çarpanları { 'YYYY-MM': { eposta: {kesintiYuzde, bonusYuzde, neden, kanit, u, t, gecmis} } } · teslim bekleyen satışlar (yalnız bekleyen puan için)
let ozelAcik = false, ozelBas = '', ozelBit = '', hesapDonem = null;   // V12.6: özel aralık (yalnız yönetici görür/Excel)
let acikHedef = '', sonuc = null, sonKayitlar = [], mesaj = '', hata = '', acikKisi = '', denetim = null, denetimAcik = '';
const svkOnbellek = new Map();   // saleNo → sevkiyat kaydı | null
const saleOnbellek = new Map();   // saleNo → satış kaydı (oturum boyunca; her okuma 1 Firestore okuması)
const kopya = o => JSON.parse(JSON.stringify(o));
const sayi = P.sayiya;

// ── V12.104: izin hatası dayanıklılığı ──
// "Missing or insufficient permissions" çoğu zaman oturum jetonu henüz hazır değilken gelir: oturum yenilenip BİR kez daha denenir.
// Hata kalırsa hangi verinin okunamadığı yazılır; satış okuması hatasında sessizce atlanmaz (eksik prim hesabı yayınlanmasın).
const izinHatasi = e => /permission|insufficient|unauthenticated/i.test(String((e && (e.code || '')) + ' ' + (e && e.message || '')));
async function oturumHazirla() { try { const b = kopru(); if (b && b.oturumYenile) return await b.oturumYenile(); } catch (_e) { /* yoksay */ } return 'hata'; }
async function izinliCalistir(is) { try { return await is(); } catch (e) { if (!izinHatasi(e)) throw e; await oturumHazirla(); return await is(); } }
const adimli = (ad, p) => Promise.resolve(p).catch(e => { if (e && !e.adim) e.adim = ad; throw e; });
const hataYaz = (on, e) => on + (e && e.adim ? ' (' + e.adim + ' okunamadı)' : '') + ': ' + (e && e.message) + (izinHatasi(e) ? ' — oturumu kapatıp yeniden giriş yapın; sürerse Firestore kurallarının yayınlı olduğunu kontrol edin.' : '');

// ── Firestore ──
async function hedefleriYukle() {
  const b = kopru(); try { const sn = await b.getDoc(b.doc(b.db, 'meta', 'primHedefler')); hedefTaslak = sn.exists() && sn.data().hedefler ? kopya(sn.data().hedefler) : {}; duzeltmeler = sn.exists() && sn.data().duzeltmeler ? kopya(sn.data().duzeltmeler) : {}; gorunumler = sn.exists() && sn.data().gorunum ? kopya(sn.data().gorunum) : {}; hedefSurumT = sn.exists() ? Number(sn.data().guncelleme) || 0 : 0; hedeflerYuklendi = true; }
  catch (e) { hata = 'Hedefler okunamadı: ' + (e && e.message); }
}
async function kisileriYukle() {
  if (kisiListesi) return;
  const b = kopru(); kisiListesi = []; destekListesi = []; tumKisiler = [];
  try { const sn = await b.getDocs(b.collection(b.db, 'kullanicilar')); sn.docs.forEach(d => { const x = d.data(); if (x && x.Email && !x.Kilitli) tumKisiler.push({ email: String(x.Email).toLowerCase(), ad: String(x.Ad || String(x.Email).split('@')[0]), rol: String(x.Rol || '').toLowerCase() }); if (x && x.Email && !x.Kilitli && String(x.Rol || '').toLowerCase() === 'destek') destekListesi.push({ email: String(x.Email).toLowerCase(), ad: String(x.Ad || String(x.Email).split('@')[0]) }); if (x && x.Email && !x.Kilitli && String(x.Rol || '').toLowerCase() === 'satis') kisiListesi.push({ email: String(x.Email).toLowerCase(), ad: String(x.Ad || String(x.Email).split('@')[0]) }); }); kisiListesi.sort((a, c) => a.ad.localeCompare(c.ad, 'tr')); destekListesi.sort((a, c) => a.ad.localeCompare(c.ad, 'tr')); }
  catch (e) { hata = 'Kullanıcı listesi okunamadı: ' + (e && e.message); }
}
async function ayarKaydetBelge(kismi) {   // meta/primAyarlar'a birleştirerek yazar
  const b = kopru(), yeni = { ...ayar(), ...kismi, surum: 2, guncelleme: Date.now(), guncelleyen: (kullanici() || {}).Email || '' };
  const temiz = kopya(yeni); await b.setDoc(b.doc(b.db, 'meta', 'primAyarlar'), temiz); ayarUygula(temiz);
}
const teslimAraligi = (bas, bit) => {   // teslim edilmiş (iptal/iade/silinmemiş) sevkiyatlar
  const b = kopru();
  return adimli('teslim edilen sevkiyatlar', b.getDocs(b.query(b.collection(b.db, 'sevkiyatlar'), b.where('teslimEdildi.t', '>=', bas), b.where('teslimEdildi.t', '<', bit))))
    .then(sn => sn.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => !x.iptal && !x.iade && !x.silindi));
};
async function satisGetir(idler) {
  const b = kopru(), eksik = idler.filter(i => !saleOnbellek.has(i));
  for (let i = 0; i < eksik.length; i += 20) {
    const grup = eksik.slice(i, i + 20); let hatali = [], sonE = null;
    const oku = async liste => { const k = []; await Promise.all(liste.map(async id => { try { const sn = await b.getDoc(b.doc(b.db, 'sales', id)); saleOnbellek.set(id, sn.exists() ? { ...sn.data(), id } : null); } catch (e) { sonE = e; k.push(id); } })); return k; };
    hatali = await oku(grup);
    if (hatali.length) { await oturumHazirla(); hatali = await oku(hatali); }   // V12.104: hata kalıcı null olarak önbelleğe yazılmaz
    if (hatali.length) { const e = new Error(hatali.length + ' satış kaydı okunamadı: ' + (sonE && sonE.message)); e.adim = 'satışlar'; e.code = sonE && sonE.code; throw e; }
  }
  return idler.map(i => saleOnbellek.get(i)).filter(Boolean);
}
const gunBasMs = g => Date.parse(g + 'T00:00:00+03:00');
async function ayKayitlari(a, D) {
  const bas = D ? gunBasMs(D.bas) : P.ayAralik(a).bas, bit = D ? gunBasMs(D.bit) + 86400000 : P.ayAralik(a).bit, sv = await teslimAraligi(bas, bit), sat = await satisGetir(sv.map(x => x.id));
  const t = {}; sv.forEach(x => { t[x.id] = x.teslimEdildi && x.teslimEdildi.t; });
  return sat.map(s => ({ sale: s, damga: P.damgaGecerli(s.prim), teslimT: t[s.id] }));
}
async function svkGetir(idler) {
  const b = kopru(), eksik = idler.filter(i => !svkOnbellek.has(i));
  for (let i = 0; i < eksik.length; i += 20) await Promise.all(eksik.slice(i, i + 20).map(async id => { try { const sn = await b.getDoc(b.doc(b.db, 'sevkiyatlar', id)); svkOnbellek.set(id, sn.exists() ? sn.data() : null); } catch (_e) { svkOnbellek.set(id, undefined); } }));
}
// KAYIP DENETİMİ: ayda AÇILAN her satışın prim hesabına girip girmediği ve girmiyorsa NEDEN
async function ayDenetim(a) {
  const b = kopru(), { bas, bit } = P.ayAralik(a);
  const sn = await adimli('satışlar', b.getDocs(b.query(b.collection(b.db, 'sales'), b.where('ts', '>=', new Date(bas).toISOString()), b.where('ts', '<', new Date(bit).toISOString()))));
  const sat = sn.docs.map(d => ({ ...d.data(), id: d.id })).filter(s => !s.tip || s.tip === 'satis'); sat.forEach(s => saleOnbellek.set(s.id, s));
  await svkGetir(sat.map(s => s.id));
  return sat.map(s => {
    const sv = svkOnbellek.get(s.id); let durum;
    if (sv === undefined) durum = 'okunamadi'; else if (!sv) durum = 'sevkiyatsiz'; else if (sv.iptal || sv.iade || sv.silindi) durum = 'iptal';
    else if (sv.teslimEdildi && sv.teslimEdildi.t) durum = P.ayStr(sv.teslimEdildi.t) === a ? 'sayilan' : 'baskaAy'; else durum = 'bekleyen';
    return { sale: s, durum, damga: P.damgaGecerli(s.prim) || P.damga(s, ayar(), urunBul) };
  });
}
const urunBul = kod => { try { return kopru().urunBul(kod); } catch (_e) { return null; } };

// ── Ana çizim ──
async function acIc() {
  cssEkle(); const el = kok(); if (!el) return;
  if (!yonetici()) { el.innerHTML = '<div class="admin-empty">Bu ekran yalnız yöneticiler içindir.</div>'; return; }
  el.className = ''; el.innerHTML = '<div class="admin-empty">Yükleniyor…</div>';
  await ayarYukle(true); if (!hedeflerYuklendi) await hedefleriYukle(); await kisileriYukle();
  if (!taslak) { taslak = kopya(ayar()); taslak.ekstra = (taslak.ekstra || []).filter(e => e.kaynak !== 'excel'); }
  ciz();
}
function ciz() {
  const el = kok(); if (!el) return;
  if (modu === 'uyg') alt = 'ozel'; else if (alt === 'ozel' || alt === 'sorun') alt = 'hesap';   // V12.117: Sorunlu satışlar ayrı sekme değil, Hesap'ın üstünde
  if (alt === 'hesap') sigHesapla();
  const acikTop = (sonuc ? sorunSayisi() : 0) + anlikAcik().length;
  const pills = [['hesap', '📊 Hesap' + (acikTop ? ' <i class="pa2-say">' + acikTop + '</i>' : '')], ['kapanis', '🏬 Kapanış'], ['mut', '🔎 Mutabakat'], ['ayar', '⚙️ Ayarlar']].map(([k, ad]) => '<button type="button" data-pa-alt="' + k + '" class="' + (alt === k ? 'on' : '') + '">' + ad + '</button>').join('');
  el.innerHTML = '<div class="pa-wrap pa2">' + (modu === 'uyg' ? '' : '<div class="pa-pill">' + pills + '</div>')
    + (ayar().golge ? '<div class="pa-uyari">🧪 <b>Gölge mod açık:</b> indirim kesintisi personelin hak edişine uygulanmaz; yalnız burada "olsaydı" olarak görünür. Eski yöntemle karşılaştırıp kapatın (Ayarlar → Genel).</div>' : '')
    + (hata ? '<div class="pa-hata">' + esc(hata) + '</div>' : '') + (mesaj ? '<div class="pa-ok">' + esc(mesaj) + '</div>' : '')
    + '<div id="pa-icerik">' + (alt === 'hesap' ? hesapHtml() : alt === 'kapanis' ? kapanisHtml() : alt === 'mut' ? mutHtml() : alt === 'ozel' ? ozelSekmeHtml() : ayarHtml()) + '</div></div>';
  try { ayarKartlariKur(el); } catch (_e) { /* görünüm süsü */ }
  mesaj = ''; hata = '';
}
const yeniden = () => ciz();

// ═══ HESAP ═══
function uyarilar() {
  const u = [], A = ayar(); if (!sonuc) return u;
  const bilinmeyen = new Set(); let sigVar = false;
  sonKayitlar.forEach(r => { const d = P.damgaGecerli(r.damga); (d ? d.kalemler : []).forEach(k => { if (k.tur === 'sigorta') sigVar = true; else if (P.gamBul(A, k.gam).bilinmiyor && k.gam) bilinmeyen.add(k.gam); }); });
  sonKayitlar.forEach(r => { if (!P.damgaGecerli(r.damga)) P.damga(r.sale, A, urunBul).kalemler.forEach(k => { if (k.tur === 'sigorta') sigVar = true; else if (P.gamBul(A, k.gam).bilinmiyor && k.gam) bilinmeyen.add(k.gam); }); });
  if (bilinmeyen.size) u.push('Ayarlarda olmayan ürün gamı var: <b>' + esc([...bilinmeyen].join(', ')) + '</b> (şimdilik nitelikli sayıldı). Ayarlar → "Ürün gamı → kategori" bölümünden kategorisini seçin.');
  if (sigVar && !(sayi(A.sigorta.oran) > 0) && !(sayi(A.sigorta.sabit) > 0)) u.push('Sigortalı satış var ama <b>sigorta primi tanımlı değil</b> (şimdilik 0). Ayarlar → Sigorta bölümünden girin.');
  const hedefsiz = sonuc.kisiler.filter(k => !(k.hedef > 0) && k.satisSayisi > 0).map(k => k.ad);
  if (hedefsiz.length) u.push('Hedefi girilmeyen kişiler: <b>' + esc(hedefsiz.join(', ')) + '</b> (verimlilikte hedef payı 0 sayılır). Ayarlar → Hedefler.');
  const eski = sonKayitlar.filter(r => !P.damgaGecerli(r.damga)).length;
  if (eski) u.push(eski + ' satış eski/V12.2 damgalı: bugünkü ayarlarla (kategori oranlarıyla) yeniden hesaplandı.');
  return u;
}
let mhs = null;   // muhasebe karşılaştırma sonucu
function mhsKart() {
  let h = '<div class="pa-kart"><h4>📑 Muhasebe Excel ile karşılaştır</h4><p class="pa-not">Muhasebeden aldığınız "Alış/Satış İşlemleri" Excel\'ini seçin (.xls). Müşteri adına göre sistemdeki satışlarla eşleştirilir; <b>sistemde bulunamayanlar</b> ve <b>sayılmayanlar</b> listelenir. Seçili ay: <b>' + esc(P.ayAdi(ay)) + '</b> (önceki ayın satışları da aranır).</p>'
    + '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input type="file" id="pa-mhs-dosya" accept=".xls,.xml,.xlsx" class="pa-giris" style="width:auto;max-width:100%"><button type="button" class="pa-btn" id="pa-mhs-git">Karşılaştır</button></div>';
  if (!mhs) return h + '</div>';
  const R = mhs.sonuc, kisi = {}; R.forEach(x => { (kisi[x.personel || '?'] = kisi[x.personel || '?'] || []).push(x); });
  const T = { tamam: ['✅ Sistemde, sayıldı', '#15803d'], durum: ['⚠️ Sistemde, sayılmıyor', '#b45309'], yok: ['❌ Sistemde yok', '#b91c1c'], firma: ['🏢 Firma carisi', '#52525b'], samsung: ['🧾 Samsung faturalı ↔ sistemde, sayıldı', '#15803d'], samsungDurum: ['🧾 Samsung faturalı ↔ sistemde, sayılmıyor', '#b45309'], samsungKismi: ['🧾 Samsung faturalı, kısmen eşleşti', '#b45309'] };
  h += '<div class="pa-not" style="margin-top:8px">' + mhs.satir + ' satır okundu (' + esc(P.ayAdi(ay)) + ' içi). Özet: ' + ['tamam', 'durum', 'yok', 'firma', 'samsung', 'samsungDurum', 'samsungKismi'].filter(k => R.some(x => x.sonuc === k)).map(k => T[k][0] + ' <b>' + R.filter(x => x.sonuc === k).length + '</b> (' + TL(R.filter(x => x.sonuc === k).reduce((a, x) => a + x.tutar, 0)) + ')').join(' · ') + '</div>';
  Object.keys(kisi).forEach(p => { const l = kisi[p]; h += '<h4 style="margin:12px 0 6px">' + esc(p) + ' <small style="color:#71717a">· Excel ' + TL(l.reduce((a, x) => a + x.tutar, 0)) + '</small></h4><div class="pa-kaydir"><table class="pa-tab"><thead><tr><th>Müşteri</th><th>Tarih</th><th>Excel (KDV\'li)</th><th>Sistem</th><th>Durum</th></tr></thead><tbody>'
    + l.filter(x => x.sonuc !== 'tamam' && x.sonuc !== 'samsung').map(x => '<tr><td style="white-space:normal;max-width:150px">' + esc(x.cari) + '<br><small style="color:#71717a">' + esc(x.belgeler.join(', ')) + '</small></td><td>' + esc(x.ilk.slice(8) + '.' + x.ilk.slice(5, 7)) + '</td><td>' + TL(x.tutar) + '<br><small>' + x.satir + ' kalem</small></td><td>' + (x.sistemde ? esc(x.sistemIdler.join(', ')) + '<br><small>' + TL(x.sistemOdenen) + '</small>' : '–') + '</td><td style="color:' + T[x.sonuc][1] + ';white-space:normal">' + T[x.sonuc][0] + (x.sonuc === 'durum' || x.sonuc === 'samsungDurum' ? '<br><small>' + esc(x.durumlar.map(d => (DURUM[d] || [d])[0]).join(', ')) + '</small>' : '') + (x.samEsles && x.samEsles.length ? '<br><small>' + esc(x.samEsles.map(m => m.musteri + ' (' + m.id + (m.isaretli ? '' : ', Samsung işareti yok') + ')').join('; ')) + '</small>' : '') + (x.samYok ? '<br><small>' + x.samYok + ' kalem sistemde bulunamadı</small>' : '') + '</td></tr>').join('')
    + '</tbody></table></div>' + (l.every(x => x.sonuc === 'tamam' || x.sonuc === 'samsung') ? '<div class="pa-ok">Bu kişinin tüm Excel satırları sistemde bulundu ve sayıldı.</div>' : ''); });
  if (mhs.excelPrimVar) {
    const sk = {}; (sonuc ? sonuc.kisiler : []).forEach(k => { sk[P.norm(k.ad)] = k; });
    const ek = {}; R.forEach(x => { const K = (ek[x.personel || '?'] = ek[x.personel || '?'] || { kz: 0, prim: 0 }); K.kz = P.r2(K.kz + x.kdvsiz); K.prim = P.r2(K.prim + x.excelPrim); });
    h += '<h4 style="margin:12px 0 6px">Prim: Excel ↔ Sistem</h4>' + (sonuc ? '' : '<div class="pa-uyari">Sistem tarafı için önce yukarıdan <b>Hesapla</b>ya basın.</div>')
      + '<div class="pa-kaydir"><table class="pa-tab"><thead><tr><th>Kişi</th><th>Excel KDV\'siz</th><th>Sistem KDV\'siz</th><th>Excel prim (satır toplamı)</th>' + (mhs.hak ? '<th>Excel hakedilen</th>' : '') + '<th>Sistem brüt prim</th><th>Fark</th></tr></thead><tbody>'
      + Object.keys(ek).map(a => { const k = sk[P.norm(a)]; return '<tr><td>' + esc(a) + '</td><td>' + TL(ek[a].kz) + '</td><td>' + (k ? TL(k.kdvsiz) : '–') + '</td><td>' + TL2(ek[a].prim) + '</td>' + (mhs.hak ? '<td>' + (mhs.hak[a] ? TL2(mhs.hak[a].hak) : '–') + '</td>' : '') + '<td>' + (k ? TL2(k.brutToplam) : '–') + '</td><td>' + (k ? TL2(P.r2(k.brutToplam - ek[a].prim)) : '–') + '</td></tr>'; }).join('') + '</tbody></table></div>'
      + '<p class="pa-not">Fark; Excel\'de olup sistemde teslimi olmayan (bekleyen/sevkiyatsız/adı eşleşmeyen) satışlardan ve hesaplanan özel ürün primlerinden gelir. Satır satır fark için karşılaştırma Excel\'ini indirin (her Excel satırı ↔ sistemdeki aynı kalem; ayrıca sistemde olup Excel\'de olmayan kalemler).</p><button type="button" class="pa-btn" id="pa-mhs-excel">📥 Satır satır karşılaştırma (Excel)</button>';
  }
  return h + '<p class="pa-not">Eşleştirme müşteri adına göredir (sonundaki rakamlar yok sayılır). <b>Samsung faturalı (❖)</b> satırlar ad yerine <b>personel + stok kodu + tarih</b> ile sistemdeki satışa eşlenir.</p></div>';
}
function xmlSatirlari(metin) {
  const doc = new W.DOMParser().parseFromString(metin, 'application/xml'), ns = 'urn:schemas-microsoft-com:office:spreadsheet', satirlar = [];
  Array.from(doc.getElementsByTagNameNS(ns, 'Row')).forEach(r => { const row = []; let kol = 0; Array.from(r.getElementsByTagNameNS(ns, 'Cell')).forEach(c => { const ix = c.getAttributeNS(ns, 'Index'); if (ix) while (kol < Number(ix) - 1) { row.push(''); kol++; } const d = c.getElementsByTagNameNS(ns, 'Data')[0]; row.push(d ? d.textContent : ''); kol++; }); satirlar.push(row); });
  return satirlar;
}
async function mhsKarsilastir() {
  const f = $('pa-mhs-dosya') && $('pa-mhs-dosya').files[0]; if (!f) { hata = 'Önce Excel dosyasını seçin.'; return yeniden(); }
  const btn = $('pa-mhs-git'); if (btn) { btn.disabled = true; btn.textContent = 'Okunuyor…'; }
  try {
    const metin = await f.text(); if (!/urn:schemas-microsoft-com:office:spreadsheet/.test(metin)) throw new Error('Bu dosya "Excel XML (.xls)" biçiminde değil. Muhasebe programından .xls olarak alınan dosya gerekir.');
    const excel = P.muhasebeSatirlari(xmlSatirlari(metin));
    const [yil, ayn] = ay.split('-').map(Number), onceki = new Date(Date.UTC(yil, ayn - 2, 1)).toISOString().slice(0, 7);
    const sistem = [...(await ayDenetim(ay)), ...(await ayDenetim(onceki))];
    const sonuc = P.muhasebeKarsilastir(excel, sistem, ay);
    mhs = { satir: excel.filter(e => e.tarih.slice(0, 7) === ay).length, sonuc, excelPrimVar: excel.some(e => e.excelPrim != null), sk: P.satirKarsilastir(excel, sistem, ay), hak: excel.hakedilen || null };
    if (!excel.length) hata = 'Dosyada satır bulunamadı (başlık: Cari Ünvanı / Belge No / Tarih / Stok Kodu / Toplam).';
  } catch (e) { hata = 'Excel okunamadı: ' + (e && e.message); mhs = null; }
  yeniden();
}
const DURUM = { sayilan: ['✅ Sayıldı', 'Teslim edildi, bu ayın hesabında'], baskaAy: ['📆 Başka ayda', 'Başka bir ay teslim edildi'], bekleyen: ['⏳ Teslim bekliyor', 'Sevkiyatı açık ama teslim edilmemiş'], sevkiyatsiz: ['❓ Sevkiyatsız', 'Sevkiyat kaydı hiç açılmamış (elden/aksesuar satışı olabilir)'], iptal: ['🚫 İptal/iade', 'Sevkiyat iptal veya iade'], okunamadi: ['⚠️ Okunamadı', 'Sevkiyat kaydı okunamadı'] };
// ── V12.6b: DENEME SATIŞI TEMİZLEME (sevkiyat kaydı olmayan satışlar; satır satır işaretlenir, silmeden önce kopyası "silinenSatislar"a yazılır) ──
let silSecim = new Set();
const supheliMi = s => { const m = [s.custName, s.not, s.notlar, ...(s.urunler || []).map(u => u && (u.urun || u.kod))].join(' ');
  return !String(s.custName || '').trim() || /test|deneme|dene\b|asdf|xxx|\bqwe/i.test(m) || !((s.fiyat && s.fiyat.netNakit) > 0); };
function silmeKutusu() {
  const l = (denetim || []).filter(x => x.durum === 'sevkiyatsiz').sort((a, c) => String(c.sale.ts).localeCompare(String(a.sale.ts)));
  let h = '<div class="pa-kart" style="margin-top:12px"><h4>🧹 Deneme satışlarını temizle</h4>';
  if (!l.length) return h + '<p class="pa-not">Seçili ayda sevkiyat kaydı olmayan satış yok.</p></div>';
  h += '<p class="pa-not"><b>Dikkat:</b> bu listede gerçek elden/aksesuar satışlar da olabilir. Yalnız <b>deneme</b> olduğundan emin olduklarınızı işaretleyin. Silinen her satışın kopyası <b>silinenSatislar</b> koleksiyonuna yazılır (geri getirilebilir). ⚠️ işaretliler şüpheli: müşteri adı boş, "test/deneme" yazıyor ya da tutar yok.</p>'
    + '<div class="pa2-islem"><button type="button" class="pa-btn gri" id="pa-sil-supheli">⚠️ Şüphelileri işaretle</button><button type="button" class="pa-btn gri" id="pa-sil-temizle">İşaretleri kaldır</button></div>'
    + '<div class="pa-kaydir"><table class="pa-tab"><thead><tr><th></th><th>Satış no</th><th>Tarih</th><th>Müşteri / personel</th><th>Ürün</th><th>Tutar</th></tr></thead><tbody>'
    + l.map(x => { const s = x.sale, sp = supheliMi(s); return '<tr' + (sp ? ' style="background:#fffbeb"' : '') + '><td><input type="checkbox" data-pa-sil-sec="' + esc(s.id) + '"' + (silSecim.has(s.id) ? ' checked' : '') + '></td><td>' + (sp ? '⚠️ ' : '') + esc(s.id) + '</td><td>' + esc(new Date(s.ts).toLocaleDateString('tr-TR')) + '</td><td>' + esc(musteriAd(s) || '—') + '<br><small style="color:#71717a">' + esc(s.userAd || String(s.user || '').split('@')[0]) + '</small></td><td>' + esc((s.urunler || []).map(u => u && (u.urun || u.kod)).filter(Boolean).join(', ').slice(0, 60)) + '</td><td>' + TL((s.fiyat && s.fiyat.netNakit) || 0) + '</td></tr>'; }).join('')
    + '</tbody></table></div><button type="button" class="pa-btn kirmizi" id="pa-sil-yap" style="margin-top:8px">🗑 İşaretlileri sil (' + silSecim.size + ')</button></div>';
  return h;
}
async function denemeSil() {
  const idler = [...silSecim].filter(id => denetim && denetim.some(x => x.sale.id === id && x.durum === 'sevkiyatsiz'));
  if (!idler.length) { hata = 'Önce silinecek satırları işaretleyin.'; return yeniden(); }
  if (!(await onay(idler.length + ' satış KALICI olarak silinecek (kopyası "silinenSatislar"a yazılır).\n\n' + idler.slice(0, 12).join(', ') + (idler.length > 12 ? ' …' : '') + '\n\nDevam edilsin mi?'))) return;
  const b = kopru(), u = (kullanici() || {}).Email || '', silinen = [], basarisiz = [];
  for (const id of idler) {
    try {
      const s = saleOnbellek.get(id); if (!s) throw new Error('kayıt bellekte yok');
      const sv = await b.getDoc(b.doc(b.db, 'sevkiyatlar', id)); if (sv.exists()) throw new Error('sevkiyat kaydı sonradan açılmış');   // güvenlik: sevkiyatı olan satış silinmez
      await b.setDoc(b.doc(b.db, 'silinenSatislar', id), kopya({ sale: s, silen: u, t: Date.now(), neden: 'deneme satışı temizliği (prim kayıp denetimi)' }));
      await b.deleteDoc(b.doc(b.db, 'sales', id)); silinen.push(id);
    } catch (e) { basarisiz.push(id + ' (' + (e && e.message) + ')'); }
  }
  denetim = denetim.filter(x => !silinen.includes(x.sale.id)); silinen.forEach(id => { silSecim.delete(id); saleOnbellek.delete(id); svkOnbellek.delete(id); });
  sonKayitlar = sonKayitlar.filter(r => !(r.sale && silinen.includes(r.sale.id))); if (sonuc) yenidenHesapla();
  mesaj = '✓ ' + silinen.length + ' deneme satışı silindi' + (silinen.length ? ' (kopyalar: silinenSatislar). Personele yayınlanmış özet varsa "Personele yayınla"yı yeniden çalıştırın.' : '.'); if (basarisiz.length) hata = 'Silinemedi: ' + basarisiz.join('; ');
  yeniden();
}
function denetimKart() {
  let h = '<div class="pa-kart"><h4>🔍 Kayıp denetimi</h4><p class="pa-not">Ayda açılan her satışın prime girip girmediğini ve girmiyorsa nedenini gösterir. (Okuma: ayda açılan satış kadar.)</p><button type="button" class="pa-btn" id="pa-denetle">Seçili ayı denetle</button>';
  if (!denetim) return h + '</div>';
  const kisi = {}; denetim.forEach(x => { const em = String(x.sale.user || '?').toLowerCase(), K = (kisi[em] = kisi[em] || { ad: x.sale.userAd || em.split('@')[0], em, d: {} }), D = (K.d[x.durum] = K.d[x.durum] || { n: 0, kz: 0, prim: 0 }); D.n++; D.kz = P.r2(D.kz + x.damga.toplamKdvsiz); D.prim = P.r2(D.prim + x.damga.brutPrim); });
  const sutun = ['sayilan', 'baskaAy', 'bekleyen', 'sevkiyatsiz', 'iptal'];
  h += '<div class="pa-kaydir" style="margin-top:8px"><table class="pa-tab"><thead><tr><th>Kişi</th>' + sutun.map(s => '<th>' + DURUM[s][0] + '</th>').join('') + '</tr></thead><tbody>'
    + Object.values(kisi).sort((a, c) => a.ad.localeCompare(c.ad, 'tr')).map(K => '<tr class="pa-tikla" data-pa-den="' + esc(K.em) + '"><td>' + esc(K.ad) + '</td>' + sutun.map(s => { const D = K.d[s]; return '<td>' + (D ? D.n + ' · ' + TL(D.kz) + '<br><small style="color:#71717a">prim ' + TL(D.prim) + '</small>' : '–') + '</td>'; }).join('') + '</tr>'
      + (denetimAcik === K.em ? '<tr><td colspan="6" class="pa-acik">' + denetim.filter(x => String(x.sale.user || '?').toLowerCase() === K.em && x.durum !== 'sayilan').sort((a, c) => a.durum.localeCompare(c.durum)).map(x => '<div class="pa-sel"><span>' + esc(x.sale.id) + ' · ' + esc(String(x.sale.custName || '').replace(/&amp;/g, '&')) + ' · ' + esc((x.sale.ts || '').slice(0, 10)) + '</span><b>' + DURUM[x.durum][0] + ' · ' + TL(x.damga.toplamKdvsiz) + '</b></div>').join('') + '</td></tr>' : '')).join('')
    + '</tbody></table></div><p class="pa-not">Kişiye dokunun: sayılmayan satışlar tek tek listelenir. "Sevkiyatsız" satışlar prime girmemiştir; istersen Ayarlar → Genel\'den "sevkiyatsız satışları satış tarihiyle say" açılabilir.</p>';
  return h + '</div>' + silmeKutusu();
}
// ═══ V12.5 — PREMIUM GÖRÜNÜM + SORUNLU SATIŞ PRİM DÜZELTME ═══
const renkAl = ad => { let h = 0; String(ad || '?').split('').forEach(c => { h = (h * 31 + c.charCodeAt(0)) % 360; }); return 'hsl(' + h + ',55%,46%)'; };
const bas = ad => String(ad || '?').trim().charAt(0).toLocaleUpperCase('tr');
const satisBul = id => { const r = sonKayitlar.find(x => x.sale && (x.sale.id === id || x.sale.satisNo === id)); return r ? r.sale : {}; };
// V12.7: İNDİRİM = Teklif taslağında fiyatı düşürme (fiyat elle çekme) + Anlaşılan tutarda fiyatı düşürme (pazarlık) — ikisi de indirimdir; kampanya (❖ ✦ ⌗ ⎇) indirimi şirkete maliyet değildir, ayrı gösterilir.
const _cekDahil = d => !!d.cekmeDahil || ((Number(d.fiyatCekme) || 0) > 0 && (Number(d.personelInd) || 0) >= (Number(d.fiyatCekme) || 0) - 0.5);   // eski damgalı kayıtlarda (V12.19 öncesi) cekmeDahil yok: personel indirimi elle çekmeye eşit/büyükse zaten içinde sayılır (8.000 → 16.000 hatası)
const indToplam = d => Math.max(0, (Number(d.personelInd) || 0) + (_cekDahil(d) ? 0 : Number(d.fiyatCekme) || 0));   // cekmeDahil: elle çekme zaten personelInd içinde
const indKaynak = d => (d.personelInd > 0 && !(_cekDahil(d) && d.personelInd <= (Number(d.fiyatCekme) || 0)) ? 1 : 0) + (d.fiyatCekme > 0 ? 1 : 0);
const indirimMetni = d => 'Liste <b>' + TL(d.listeToplam) + '</b> → ödenen <b>' + TL(d.odenenToplam) + '</b>';
const IKON = { '🏦': '₺', '🎟': '⚑', '🛠': '↘', '🔻': '↘', '🏷': '❖', '🧾': '⇄', '📉': '▲', '⚪': '○', '❓': '?', '✏️': '✎' };   // V12.7: rozetlerde sade, kurumsal simgeler (iç anahtar emoji kalır: filtreler bunlara bakar)
const rozetHtml = z => '<span class="pa2-roz r' + z[2] + (z[3] ? ' ' + z[3] : '') + '"><i>' + (IKON[z[0]] || z[0]) + '</i>' + esc(z[1]) + '</span>';
const musteriAd = s => String((s && s.custName) || '').replace(/&amp;/g, '&');
// Her satışın "sorun" işaretleri: [simge, kısa metin, ciddiyet]
// V12.13: "Gördüm" işareti — satırın durumu (prim + işaret türleri) değişmedikçe sorunlu listesinde tekrar çıkmaz; değişirse yeniden çıkar
const sorunImza = it => (((it.d.duzeltme ? it.d.duzeltme.prim : it.d.brutPrim) || 0).toFixed(2)) + '|' + it.u.map(z => z[0]).join('') + it.u.map(z => z[4] || '').join('');   // V14.20: birleşen 🔔 eski imzayla aynı kalır
const gorulduMu = it => { const g = (ayar().sorunGorulen || {})[it.x.saleNo]; return !!g && (g.s === 'anlik' || g.s === sorunImza(it)); };   // V12.114: "Sorun yok" işareti — durum değişmedikçe listeden kalkar
const YENI_MS = 2 * 864e5;
const yeniMi = it => Date.now() - Number(it.x.t || 0) <= YENI_MS;
const gunSayisi = it => Math.max(1, Math.floor((Date.now() - Number(it.x.t || 0)) / 864e5));
const islenmis = it => !!it.d.duzeltme || gorulduMu(it);
let sonSorunListe = [];
async function gorulenYaz(ekle, sil) {
  const m = { ...(ayar().sorunGorulen || {}) }, simdi = Date.now(), em = (kullanici() || {}).Email || '';
  (ekle || []).forEach(it => { m[it.x.saleNo] = { s: sorunImza(it), t: simdi, u: em }; }); (sil || []).forEach(id => { delete m[id]; });
  Object.keys(m).forEach(k => { if (Number(m[k].t) < simdi - 150 * 864e5) delete m[k]; });
  try { await ayarKaydetBelge({ sorunGorulen: m }); mesaj = ''; hata = ''; } catch (e) { hata = 'Kaydedilemedi: ' + (e && e.message); }
  yeniden();
}
// V14.13: sorun listesi satış kaydındaki `sorun` alanına DEĞİL, her zaman satışın kendisine dayanır. Kayıtta `sorun` yoksa (satış anında tespit
// çalışmadı / kural sonradan eklendi / eski sürümde kaydedildi) aynı kural satıştan yeniden hesaplanır. Böylece bir satış, kaydedildiği anın
// koşullarına bağlı olarak sorunlu listesine düşmeden doğrudan primlere geçemez. Satış anı destek-limiti kayıtları (tip 'destek') korunur.
const _sorunOnb = new WeakMap();
function satisSorunK(sl) {
  if (!sl || typeof sl !== 'object') return [];
  const kayit = sl.sorun && Array.isArray(sl.sorun.k) ? sl.sorun.k : null;
  if (kayit && kayit.length) return kayit;
  if (_sorunOnb.has(sl)) return _sorunOnb.get(sl);
  let r = []; try { const s = P.satisSorunlari(sl); r = s && Array.isArray(s.k) ? s.k : []; } catch (_e) { r = []; }
  _sorunOnb.set(sl, r); return r;
}
// V14.13: aynı müşteri + aynı gün birden fazla aksesuarlı satış → yalnız İŞARET (otomatik kesinti yok; yönetici karar verir). Yüklü ay verisiyle çalışır, ek okuma yapmaz.
const _aksAnahtar = sl => { const tn = String((sl && (sl.telNorm || sl.custPhone || sl.phone)) || '').replace(/\D/g, '').slice(-10), t = sl && sl.ts, g = t ? new Date(typeof t === 'number' ? t : (t.toMillis ? t.toMillis() : t)).toISOString().slice(0, 10) : ''; return tn.length >= 10 && g ? tn + '|' + g : ''; };
function ayniMusteriAksesuar(x) {
  try {
    const sl = satisBul(x.saleNo), an = _aksAnahtar(sl); if (!an) return false;
    const aksVar = d2 => (d2 && d2.kalemler || []).some(l => l.kategori === 'AKSESUAR' && l.tur !== 'sigorta' && (l.prim || 0) > 0);
    if (!aksVar(x.d)) return false;
    let n = 0; sonuc.kisiler.forEach(k => k.kalemler.forEach(y => { if (aksVar(y.d) && _aksAnahtar(satisBul(y.saleNo)) === an) n++; }));
    return n > 1;
  } catch (_e) { return false; }
}
function sorunlar(x, k) {
  const d = x.d, A = ayar(), u = []; if (!d) return u;
  const yz = d.listeToplam > 0 ? indToplam(d) / d.listeToplam * 100 : 0;
  const lt = d.listeToplam > 0 ? d.listeToplam : 0, yp = v => lt ? '(' + PY(v / lt * 100) + ') ' : ' ';
  if (indToplam(d) > 0) u.push([d.fiyatCekme > 0 ? '🛠' : '🔻', (indKaynak(d) > 1 ? 'İndirimler' : 'İndirim') + yp(indToplam(d)) + '−' + TL(indToplam(d)), d.fiyatCekme > 0 ? 2 : 1, 'ri']);
  if (d.kampInd > 0) u.push(['🏷', 'Marka sübvansiyonu' + yp(d.kampInd) + '−' + TL(d.kampInd), 0, 'rk']);
  if (d.disSayilan > 0) u.push(['🧾', 'Samsung/3P dış ödeme +' + TL(d.disSayilan), 1]);
  const prim0 = d.duzeltme ? d.duzeltme.once : d.brutPrim;
  if (!(prim0 > 0)) u.push(['⚪', 'Prim çıkmadı (₺0)', 2]);
  if ((d.kalemler || []).some(l => l.gam && l.tur !== 'sigorta' && P.gamBul(A, l.gam).bilinmiyor)) u.push(['❓', 'Ürün gamı tanımsız', 2]);
  if (yz >= 10 && k && yz > k.ekipIndirimOrani + 3) u.push(['📉', 'Yüksek indirim düzeyi', 2]);
  try {   // V12.28: kredi destekli satışta personel kredi toplamını elle yazdıysa
    const sl = satisBul(x.saleNo), ed = sl && sl.fiyat && sl.fiyat.odeme && sl.fiyat.odeme.elleDestek;
    if (ed && ed.maliyet > 0) u.push(['🏦', 'Elle destek düzeltmesi · maliyet ≈ ' + TL(ed.maliyet), ed.asildi ? 2 : 0]);
  } catch (_e) { /* yoksay */ }
  try {   // V12.32: indirim sınırı — kodlu (bilgi) / kodsuz aşım (uyarı)
    const sl2 = satisBul(x.saleNo), ide = sl2 && sl2.indirimDenetim;
    if (ide && ide.asim > 0) u.push(['🎟', ide.kod ? 'İndirim kodu ' + ide.kod + ' · ' + TL(ide.asim) + ' aşım' + (ide.gerekce ? ' · ' + ide.gerekce : '') : 'İndirim sınırı aşıldı (kodsuz) · ' + TL(ide.asim), ide.kod ? 0 : 2]);
  } catch (_e) { /* yoksay */ }
  try {   // V14.20: indirimin kaynağı (anlaşılan tutar / elle / alt indirim) ayrı rozet değil, aynı İndirim rozetinin içinde gösterilir — aynı tutar iki kez yazılmaz
    const sl3 = satisBul(x.saleNo), sk = satisSorunK(sl3), indTip = { anlasilan: 'anlaşılan tutarda', elle: 'sepette elle düşüldü', alt: 'alt indirim', indirim: '' }, ii = u.findIndex(z => z[3] === 'ri');
    const ayri = sk.filter(q => !(q.tip in indTip) || ii < 0), ic = sk.filter(q => q.tip in indTip && ii >= 0 && indTip[q.tip]);
    if (ii >= 0 && sk.some(q => q.tip in indTip)) { const ek = ic.map(q => indTip[q.tip]).filter((v, i, a) => a.indexOf(v) === i).join(', '); u[ii] = [u[ii][0], u[ii][1] + (ek ? ' · ' + ek : ''), 2, 'ri', '\u{1F514}'.repeat(sk.length - ayri.length)]; }
    ayri.forEach(q => u.push(['🔔', q.metin + ' −' + TL(q.tutar), 2]));
  } catch (_e) { /* yoksay */ }   // V12.65: satış anında tespit edilen sorunlar (V14.13: kayıtta yoksa yeniden hesaplanır)
  if (d.aksesuarTavan && d.aksesuarTavan.kirpilan > 0) u.push(['🧺', 'Şüpheli: feragatli satışta aksesuar puanı sınırlandı −' + TL(d.aksesuarTavan.kirpilan), 2]);   // V14.13
  if (d.aksesuarTavan && d.aksesuarTavan.ekKesinti > 0) u.push(['🧺', 'Şüpheli: ek aksesuar kesintisi −' + TL(d.aksesuarTavan.ekKesinti), 1]);
  if (ayniMusteriAksesuar(x)) u.push(['🧺', 'Şüpheli: aynı müşteri, aynı gün birden fazla aksesuarlı satış', 2]);
  if (d.duzeltme) u.push(['✏️', 'Yönetici düzeltti', 0]);
  return u;
}
// V14.25: Tamamlayıcı Fırsat raporu (seçili ay, teslim edilmiş satışlar) — ek okuma yok, zaten yüklü satış listesinden
function tamRaporHtml() {
  try {
    const L = satisListesi().filter(i => i.sale && (i.sale.tamamlayici || i.sale.tamGolge)); if (!L.length) return '';
    const s0 = { uyg: 0, kilit: 0, feragat: 0, eslikTut: 0, eslikPuan: 0, eslikAdet: 0, gAcik: 0, gKilit: 0, gFer: 0 };
    L.forEach(i => { const sl = i.sale, t = sl.tamamlayici, g = sl.tamGolge, kal = (sl.prim && sl.prim.kalemler) || [];
      if (t) { if (t.durum === 'acik') { s0.uyg++; s0.feragat += Number(t.destekTL) || 0; (t.eslikKod || []).forEach(kd => { const k = kal.find(z => String(z.kod) === String(kd)); if (k) { s0.eslikTut += Number(k.net) || 0; s0.eslikPuan += Number(k.prim) || 0; s0.eslikAdet++; } }); } else s0.kilit++; }
      if (g) { if (g.durum === 'acik') { s0.gAcik++; s0.gFer += Number(g.destekTL) || 0; } else s0.gKilit++; } });
    const dl = P.destekHazirla((ayar() || {}).destekler), dg = { uyumsuz: [], belirsiz: 0, gUyumsuz: [] };
    L.forEach(i => { const sl = i.sale, no = String((i.x && i.x.saleNo) || sl.id || ''); const a1 = P.tamDogrula(sl, dl, 'tamamlayici'), a2 = P.tamDogrula(sl, dl, 'tamGolge');
      if (a1 && a1.durum === 'uyumsuz') dg.uyumsuz.push(no + ' (' + a1.mesaj + ')'); else if (a1 && (a1.durum === 'belirsiz' || a1.durum === 'tanimsiz')) dg.belirsiz++;
      if (a2 && a2.durum === 'uyumsuz') dg.gUyumsuz.push(no); });
    const T = v => TL2(Math.round(v)), pay = s0.uyg + s0.kilit > 0 ? Math.round(s0.uyg / (s0.uyg + s0.kilit) * 100) : 0;
    let h = '<div class="pa2-bolum">Tamamlayıcı Fırsat <small>· bu ay</small></div><div class="pa-sat" style="display:block"><table class="pa-tab" style="width:100%;font-size:.78rem"><tbody>';
    if (s0.uyg + s0.kilit) h += '<tr><td>Uygulanan satış</td><td><b>' + s0.uyg + '</b></td></tr><tr><td>Koşul sağlanmayan (feragat yok)</td><td>' + s0.kilit + '</td></tr><tr><td>Paket payı</td><td>%' + pay + '</td></tr><tr><td>Toplam feragat</td><td>' + T(s0.feragat) + '</td></tr><tr><td>Eşlik satış tutarı (KDV\'siz)</td><td>' + T(s0.eslikTut) + '</td></tr><tr><td>Ortalama eşlik tutarı</td><td>' + T(s0.uyg ? s0.eslikTut / s0.uyg : 0) + '</td></tr><tr><td>Eşlik ürünlerine ödenen prim</td><td>' + T(s0.eslikPuan) + '</td></tr>';
    if (s0.gAcik + s0.gKilit) h += '<tr><td colspan="2"><b>Gölge mod</b> (uygulanmadı): çalışsaydı ' + s0.gAcik + ' satışta açılırdı (toplam ' + T(s0.gFer) + '), ' + s0.gKilit + ' satışta koşul sağlanmazdı.</td></tr>';
    h += '<tr><td colspan="2">' + (dg.uyumsuz.length ? '⚠️ <b>Kayıt ile yeniden hesap uyuşmuyor: ' + dg.uyumsuz.length + ' satış</b><br><small>' + esc(dg.uyumsuz.slice(0, 5).join(' · ')) + (dg.uyumsuz.length > 5 ? ' …' : '') + '</small>' : '✅ Kayıtlı durum, eşlik kodları ve tutarlardan yeniden hesapla uyumlu') + (dg.belirsiz ? '<br><small>' + dg.belirsiz + ' satışta kesin karşılaştırma yapılamadı (çift sayım önlemi ya da tanım değişmiş olabilir)</small>' : '') + (dg.gUyumsuz.length ? '<br><small>Gölge kayıt uyuşmayan: ' + dg.gUyumsuz.length + '</small>' : '') + '</td></tr>';
    return h + '</tbody></table></div>';
  } catch (_e) { return ''; }
}
function satisListesi() {
  const l = []; if (!sonuc) return l;
  sonuc.kisiler.forEach(k => k.kalemler.forEach(x => l.push({ k, x, d: x.d, sale: satisBul(x.saleNo), u: sorunlar(x, k) })));
  return l;
}
const acikSorunlar = () => satisListesi().filter(i => !islenmis(i) && i.u.some(z => z[2] >= 2));
const sorunSayisi = () => acikSorunlar().filter(yeniMi).length;   // V12.19: rozet yalnızca YENİ sorunları sayar   // V12.15: görülen/düzeltilen satırlar sayıdan düşer
// V12.114: indirim kodu verirken yöneticinin yazdığı gerekçe — satış kartında her zaman görünür
function gerekceHtml(sl) {
  const ide = sl && sl.indirimDenetim; if (!ide || !(ide.kod || ide.gerekce || ide.personelGerekce)) return '';
  const bos = !String(ide.gerekce || '').trim() && !String(ide.personelGerekce || '').trim();
  return '<div class="pa2-ger' + (bos ? ' bos' : '') + '"><i>💬</i><div><b>' + esc(bos ? 'Gerekçe yazılmamış' : (ide.gerekce || ide.personelGerekce)) + '</b><small>İndirim kodu ' + esc(ide.kod || '') + (ide.asim > 0 ? ' · sınır aşımı ' + TL(ide.asim) : '') + (ide.onaylayan ? ' · ' + esc(String(ide.onaylayan).split('@')[0]) : '') + '</small>' + (ide.personelGerekce ? '<small>Personel gerekçesi: ' + esc(ide.personelGerekce) + '</small>' : '') + '</div></div>';
}
// kişi başına açık sorun sayısı (teslim bekleyen uyarılı satışlar dahil)
function sorunKisiSay() {
  const m = {}; satisListesi().filter(i => !islenmis(i) && i.u.some(z => z[2] >= 2)).forEach(i => { m[i.k.email] = (m[i.k.email] || 0) + 1; });
  anlikBekleyen().forEach(x => { const e = String((x.sale && x.sale.user) || '').toLowerCase(); if (e) m[e] = (m[e] || 0) + 1; });
  return m;
}
function sorunSatiri(it) {
  const { k, x, d, sale, u } = it, acik = dzAcik === x.saleNo, dz = d.duzeltme, sistem = dz ? dz.once : d.brutPrim;
  const gor = gorulduMu(it); let h = '<div class="pa2-sat' + (acik ? ' acik' : '') + (dz ? ' dzl' : '') + (gor && !dz ? ' gor' : '') + '"><div class="pa2-sat-ust"><div><div class="pa2-bno">' + esc(x.saleNo) + (!dz && u.some(z => z[2] >= 2) ? (yeniMi(it) ? ' <span class="pa2-yn y">Yeni</span>' : ' <span class="pa2-yn d">' + gunSayisi(it) + ' gündür açık</span>') : '') + '</div><div class="pa2-alt">' + esc(musteriAd(sale) || '—') + ' · ' + esc(k.ad) + ' · ' + new Date(x.t).toLocaleDateString('tr-TR') + '</div></div>'
    + '<div class="pa2-sag"><div class="pa2-para">' + TL2(dz ? dz.prim : d.brutPrim) + '</div><div class="pa2-alt">' + (dz ? '<s>' + TL2(sistem) + '</s> · ' + (dz.mod === 'kesin' ? 'kesin' : 'brüt') : 'prim (KDV hariç)') + '</div></div></div>'
    + '<div class="pa2-alt" style="margin-top:6px">' + indirimMetni(d) + '</div>' + gerekceHtml(sale)
    + (u.length ? '<div class="pa2-rozetler">' + u.map(rozetHtml).join('') + '</div>' : '')
    + (dz ? '<div class="pa2-dznot">✏️ <b>' + esc(dz.neden || 'Neden yazılmadı') + '</b> — ' + esc(String(dz.u || '').split('@')[0]) + (dz.t ? ' · ' + new Date(dz.t).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '') + '</div>' : '');
  if (anlikSatisDa(x.saleNo)) h += anlikBtn(x.saleNo);
  if (!acik) return h + '<div class="pa2-satbtn">' + (!dz && u.some(z => z[2] >= 2) && !gorulduMu(it) ? '<button type="button" class="pa2-btn ikincil" data-pa-gor="' + esc(x.saleNo) + '">✓ Sorun yok</button>' : '') + '<button type="button" class="pa2-btn ikincil" data-pa-dzac="' + esc(x.saleNo) + '">' + (dz ? '✏️ Düzeltmeyi değiştir' : '✏️ Primi düzelt') + '</button>' + '' + '</div></div>';
  const tk = dzTaslak && dzTaslak.id === x.saleNo ? dzTaslak : null;   // V12.7: kayıt hatasında yazılanlar korunur
  const indT = indToplam(d), oran = d.listeToplam > 0 ? indT / d.listeToplam : 0, oR = v => Math.max(0, Math.min(sistem, P.r2(v)));
  // V14.19: akıllı öneriler — şüpheli satışta öneri tutar hazır gelir, değilse sistem tutarı
  const aksK = (d.kalemler || []).filter(l => l.kategori === 'AKSESUAR' && l.tur !== 'sigorta' && Number(l.prim) > 0).sort((a, b) => b.prim - a.prim);
  const supheli = !dz && u.some(z => String(z[1]).indexOf('Şüpheli') === 0);
  const aksOner = [];
  if (aksK.length > 1 && sistem > 0) aksOner.push(['🧺 İlk aksesuar tam, diğerleri yok', oR(sistem - aksK.slice(1).reduce((a, l) => a + l.prim, 0))]);
  if (aksK.length && sistem > 0) aksOner.push(['🧺 Aksesuar primi yarıya', oR(sistem - aksK.reduce((a, l) => a + l.prim, 0) * 0.5)]);
  const genel = indT > 0 && sistem > 0 ? [['İndirim kadar düşür (−%' + (oran * 100).toFixed(1).replace('.', ',') + ')', oR(sistem * (1 - oran))], ['Yarıya indir (−%50)', oR(sistem * 0.5)], ['Sembolik (%25)', oR(sistem * 0.25)]] : [];
  const oneriler = (supheli ? aksOner.concat(genel) : genel.concat(aksOner)).filter((o, i, a) => o[1] < sistem && a.findIndex(z => z[1] === o[1]) === i);
  const oneri0 = supheli && oneriler.length ? oneriler[0] : null;
  const mod = tk ? tk.mod : dz ? dz.mod : 'brut', neden0 = tk ? tk.neden : dz ? dz.neden : (oneri0 ? 'Şüpheli satış: ' + oneri0[0].replace(/^🧺 /, '') : ''), tutar0 = tk ? tk.tutar : String(dz ? dz.prim : oneri0 ? oneri0[1] : sistem).replace('.', ',');
  h += '<div class="pa2-edit"><div class="pa2-edit-b">Sistemin hesabı</div>'
    + '<div class="pa-kaydir"><table class="pa-tab"><thead><tr><th>Ürün</th><th>KDV\'siz tutar</th><th>Oran</th><th>Prim</th></tr></thead><tbody>'
    + (d.kalemler || []).map(l => '<tr><td style="white-space:normal;max-width:170px">' + esc(l.ad || l.kod) + '</td><td>' + TL2(l.netKdvsiz) + '</td><td>' + PY(l.oran) + '</td><td>' + TL2(l.prim) + '</td></tr>').join('')
    + '<tr><td><b>Toplam</b></td><td><b>' + TL2(d.toplamKdvsiz) + '</b></td><td></td><td><b>' + TL2(sistem) + '</b></td></tr></tbody></table></div>'
    + (supheli ? '<div class="pa2-karar"><b>🧺 Şüpheli satış</b><span>' + (oneri0 ? 'Önerilen tutar hazır: <b>' + TL2(oneri0[1]) + '</b>. Uygunsa Kaydet\'e dokunun.' : 'Sorun görünmüyorsa onaylayın.') + '</span><button type="button" class="pa2-btn kucuk" data-pa-gor="' + esc(x.saleNo) + '">✅ Sorun yok, onayla (prim ' + TL2(sistem) + ' kalır)</button></div>' : '')
    + '<div class="pa2-edit-b" style="margin-top:12px">1 · Bu satıştan personele yazılacak prim (₺)</div>'
    + '<div class="pa2-tutar"><input class="pa-giris" id="pa-dz-tutar" inputmode="decimal" value="' + esc(tutar0) + '" placeholder="örn. 175,00"><button type="button" class="pa2-btn ikincil kucuk" data-pa-dzsistem="' + esc(String(sistem)) + '">Sistem tutarı</button><button type="button" class="pa2-btn ikincil kucuk" data-pa-dzsifir="1">₺0</button></div>'
    + (oneriler.length ? '<div class="pa-not" style="margin-top:8px">💡 Tek dokunuşla kırp (hesaplanan tutar yazılır, istersen değiştirirsin):</div><div class="pa2-oner">' + oneriler.map(o => '<button type="button" class="pa2-cip" data-pa-dzsistem="' + o[1] + '">' + esc(o[0]) + ' → <b>' + TL2(o[1]) + '</b></button>').join('') + '</div>' : '')
    + '<details class="pa2-sc-det"><summary>🛡 SC+ sonradan eklendi (nadir)</summary><div class="pa2-sc"><div class="pa2-sc-b">SC+ sonradan eklendi mi?</div><div class="pa2-tutar"><input class="pa-giris" id="pa-dz-sc" inputmode="decimal" placeholder="SC+ bedeli (KDV dahil)"><button type="button" class="pa2-btn ikincil kucuk" data-pa-dzsc="' + esc(String(sistem)) + '">SC+ primini ekle</button></div><div class="pa-not">Mevcut prime SC+ primi (Ayarlar → Sigorta) eklenir, neden otomatik yazılır; satış rakamları değişmez.</div></div></details>'
    + '<div class="pa2-edit-b" style="margin-top:12px">2 · Bu tutar nasıl sayılsın?</div>'
    + '<label class="pa2-sec"><input type="radio" name="pa-dz-mod" value="brut"' + (mod !== 'kesin' ? ' checked' : '') + '><span><b>Satış primi olarak</b><small>Normal satış primi gibi işlenir; fazla indirim ve verimlilik kuralları yine uygulanır. <i>(Çoğu durumda bunu seçin.)</i></small></span></label>'
    + '<label class="pa2-sec"><input type="radio" name="pa-dz-mod" value="kesin"' + (mod === 'kesin' ? ' checked' : '') + '><span><b>Kesin tutar</b><small>Personele aynen bu kadar eklenir; hiçbir kesinti/çarpan uygulanmaz.</small></span></label>'
    + '<div class="pa2-edit-b" style="margin-top:12px">3 · Neden? <small>(zorunlu — personel ve kayıtlarda görünür)</small></div>'
    + '<div class="pa2-hizli">' + (indT > 0 ? ['Satış kârlılık düzeyi', 'Yüksek indirim düzeyi'] : ['Hatalı satış girişi', 'Yönetici kararı']).map(n => '<button type="button" class="pa2-cip" data-pa-dznedenyaz="' + esc(n) + '">' + esc(n) + '</button>').join('') + '</div>'
    + '<input class="pa-giris" id="pa-dz-neden" maxlength="120" value="' + esc(neden0) + '" placeholder="Gerekirse ayrıntı yazın (isteğe bağlı)">' + (acik && dzHata ? '<div class="pa2-dzhata" id="pa-dz-hata">⚠️ ' + esc(dzHata) + '</div>' : '')
    + '<div class="pa2-islem"><button type="button" class="pa2-btn" data-pa-dzkaydet="' + esc(x.saleNo) + '">💾 Kaydet</button>' + (dz ? '<button type="button" class="pa2-btn tehlike" data-pa-dzsil="' + esc(x.saleNo) + '">↩️ Sistem hesabına dön</button>' : '') + '<button type="button" class="pa2-btn ikincil" data-pa-dzkapat="1">Vazgeç</button></div>'
    + '<p class="pa-not" style="margin-top:8px">Kaydedince ay yeniden hesaplanır. Personelin ekranına <b>Personele yayınla</b> dediğinizde yansır. Değişiklik kim/ne zaman ile kayıt altında tutulur.</p></div></div>';
  return h;
}
let dzListeAcik = false;
// V12.117: Hesap ekranının üstündeki tek "Dikkat gerekenler" bölümü (eski Sorunlu satışlar sekmesinin yerine)
function duzeltilenSatiri(it) {
  const { k, x, d, sale } = it, dz = d.duzeltme;
  return '<div class="pa2-dzr2"><div class="u"><b>' + esc(x.saleNo) + '</b><small>' + esc(musteriAd(sale) || '—') + ' · ' + esc(k.ad) + ' · ' + new Date(x.t).toLocaleDateString('tr-TR') + '</small>'
    + '<div class="n">✏️ <b>' + esc(dz.neden || 'Neden yazılmadı') + '</b> · ' + esc(String(dz.u || '').split('@')[0]) + (dz.t ? ' · ' + new Date(dz.t).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '') + '</div>' + gerekceHtml(sale) + '</div>'
    + '<div class="p"><s>' + TL2(dz.once) + '</s><b>' + TL2(dz.prim) + '</b><button type="button" class="pa2-btn ikincil kucuk" data-pa-dzac="' + esc(x.saleNo) + '">Değiştir</button></div></div>';
}
// V12.121: en üstte tek filtre — Hepsi / Düzeltilen / Sorunlu (hem personel listesini hem açılan satış listesini süzer)
function ksfSay() {
  const hepsi = satisListesi(), dz = {}, sn = {}; let nd = 0, ns = 0;
  hepsi.forEach(i => { if (i.d.duzeltme) { nd++; dz[i.k.email] = 1; } else if (!islenmis(i) && i.u.some(z => z[2] >= 2)) { ns++; sn[i.k.email] = 1; } });
  anlikBekleyen().forEach(x => { const e = String((x.sale && x.sale.user) || '').toLowerCase(); ns++; if (e) sn[e] = 1; });   // V14.20: teslim bekleyen sorunlu satışlar da "Sorunlu" sayısına girer (kişi kartıyla aynı sayı)
  return { n: hepsi.length, nd, ns, dz, sn };
}
function ksfBar() {
  const c = ksfSay(), b = (id, ad, n, k) => '<button type="button" class="' + (k || '') + (ksFiltre === id ? ' on' : '') + '" data-pa-ksf="' + id + '"><span>' + ad + '</span><b>' + n + '</b></button>';
  return '<div class="pa2-ksf top">' + b('hepsi', 'Hepsi', c.n, '') + b('dz', '✏️ Düzeltilen', c.nd, 'dzl') + b('sn', '🔴 Sorunlu', c.ns, 'sn') + '</div>';
}
function sorunBolumu() {
  const hepsi = satisListesi(), kSay = sorunKisiSay(), em = sorunKisi || '';
  const acikPred = i => !islenmis(i) && i.u.some(z => z[2] >= 2), tumAcik = hepsi.filter(acikPred), bekT = anlikBekleyen();
  let acikL = em ? tumAcik.filter(i => i.k.email === em) : tumAcik.slice();
  acikL.sort((a, b) => (Number(b.d.fiyatCekme) || 0) - (Number(a.d.fiyatCekme) || 0) || Number(b.x.t || 0) - Number(a.x.t || 0));
  const ed = dzAcik ? hepsi.find(i => i.x.saleNo === dzAcik) : null; if (ed && !acikL.includes(ed)) acikL.unshift(ed);
  const dzL = hepsi.filter(i => i.d.duzeltme && i !== ed && (!em || i.k.email === em)).sort((a, b) => Number(b.d.duzeltme.t || 0) - Number(a.d.duzeltme.t || 0));
  const dzT = hepsi.filter(i => i.d.duzeltme).length, top = tumAcik.length + bekT.length;
  const chip = (e, ad, n) => '<button type="button" class="pa2-pk' + (em === e ? ' on' : '') + '" data-pa-skisi="' + esc(e) + '"><span class="pa2-av" style="background:' + (e ? renkAl(ad) : '#64748b') + '">' + esc(e ? bas(ad) : '∗') + '</span>' + esc(e ? String(ad).split(/\s+/)[0] : 'Hepsi') + (n ? '<i>' + n + '</i>' : '') + '</button>';
  const kk = sonuc.kisiler.filter(k => kSay[k.email] || kSay[String(k.email).toLowerCase()]);
  let h = '<div class="pa2-sh"><div class="pa2-sh-ust"><div><div class="pa2-eyebrow">DİKKAT GEREKENLER</div><h3>' + (top ? top + ' satış sizi bekliyor' : 'Her şey yolunda') + '</h3><p>Primi kontrol edin: <b>✏️ Primi düzelt</b> ya da sorun yoksa <b>✓ Sorun yok</b>.</p></div><div class="pa2-sh-rak"><b>' + top + '</b><span>açık</span></div></div>'
    + '<div class="pa2-sh-alt"><span>🔴 ' + tumAcik.length + ' teslim edilmiş</span><span>🕓 ' + bekT.length + ' teslim bekliyor</span><span>✏️ ' + dzT + ' düzeltilmiş</span></div></div>';
  if (kk.length) h += '<div class="pa2-pkler">' + chip('', '', top) + kk.map(k => chip(k.email, k.ad, kSay[k.email] || kSay[String(k.email).toLowerCase()])).join('') + '</div>';
  h += acikL.length ? acikL.map(sorunSatiri).join('') : (bekT.length ? '' : '<div class="pa2-bos" style="padding:16px"><div class="pa2-bos-i">🎉</div><b>Açık sorunlu satış yok</b></div>');
  h += bekleyenHtml('');   // V13.6: teslim edilmiş sorunlu satışlar üstte, teslim bekleyenler altta
  if (dzT) h += '<button type="button" class="pa2-dzbtn" data-pa-dzliste="1">✏️ Düzeltilen satışlar <b>' + dzT + '</b><i>' + (dzListeAcik ? '▴' : '▾') + '</i></button>' + (dzListeAcik ? dzL.map(duzeltilenSatiri).join('') : '');
  return h;
}
function sorunHtml() { return anlikHtml() + (sonuc ? '' : bekleyenHtml('')) + sorunHtml0(); }
function sorunHtml0() {
  if (!sonuc) return '<div class="pa2-bos"><div class="pa2-bos-i">🛠</div><b>Önce ayı hesaplayın</b><p>"Hesap" sekmesinde ay seçip <b>Hesapla</b>ya basın; sorunlu satışlar burada listelenir.</p><button type="button" class="pa2-btn" data-pa-alt="hesap">Hesap sekmesine git</button></div>';
  const hepsi = satisListesi(), sor = hepsi.filter(i => i.u.some(z => z[2] >= 2)), dzl = hepsi.filter(i => i.d.duzeltme), q = P.norm(sorunAra || '');
  // V12.7: derin filtre — tür (sorun işareti) + personel + arama (belge no, müşteri, personel, ürün adı/kodu) + sıralama
  const vr = (i, simge) => i.u.some(z => z[0] === simge);
  const yeni = f => i => f(i) && !islenmis(i);   // görülen/düzeltilen satırlar türlerden düşer
  const turler = [['acik', '🔴 Açık', i => !islenmis(i) && i.u.some(z => z[2] >= 2)], ['kodlu', '💬 Kodlu indirim', i => !!(i.sale && i.sale.indirimDenetim && (i.sale.indirimDenetim.kod || i.sale.indirimDenetim.gerekce))], ['duzeltilen', '✏️ Düzeltilen', i => !!i.d.duzeltme], ['tumu', 'Tümü', () => true],
    ['yeni', '🔴 Yeni', i => !islenmis(i) && yeniMi(i) && i.u.some(z => z[2] >= 2)], ['devam', '🟠 Devam eden', i => !islenmis(i) && !yeniMi(i) && i.u.some(z => z[2] >= 2)], ['cekilen', '🛠 Fiyat elle çekilen', yeni(i => vr(i, '🛠'))], ['primsiz', '⚪ Prim çıkmayan', yeni(i => vr(i, '⚪'))],
    ['gam', '❓ Gamı tanımsız', yeni(i => vr(i, '❓'))], ['indirim', '📉 Yüksek indirim', yeni(i => vr(i, '📉'))], ['dis', '🧾 Dış ödeme', yeni(i => vr(i, '🧾'))], ['anlik', '🔔 Satış anı uyarısı', i => !i.d.duzeltme && i.u.some(z => z[0] === '🔔')]];
  const tur = turler.find(t => t[0] === sorunFiltre) || turler[0];
  let l = hepsi.filter(tur[2]);
  if (sorunKisi) l = l.filter(i => i.k.email === sorunKisi);
  if (q) l = l.filter(i => P.norm([i.x.saleNo, musteriAd(i.sale), i.k.ad, ...(i.d.kalemler || []).map(z => (z.ad || '') + ' ' + (z.kod || ''))].join(' ')).includes(q));
  const agir = i => i.u.reduce((m, z) => Math.max(m, z[2]), 0), cek = i => Number(i.d.fiyatCekme) || 0, primi = i => (i.d.duzeltme ? i.d.duzeltme.prim : i.d.brutPrim) || 0;
  const sirala = { onerilen: (a, c) => (cek(c) > 0) - (cek(a) > 0) || cek(c) - cek(a) || agir(c) - agir(a) || c.x.t - a.x.t,   // fiyatı elle çekilenler en üstte (çekilen tutar büyükten küçüğe)
    cekme: (a, c) => cek(c) - cek(a) || c.x.t - a.x.t, tarih: (a, c) => c.x.t - a.x.t, prim: (a, c) => primi(c) - primi(a), kisi: (a, c) => String(a.k.ad).localeCompare(String(c.k.ad), 'tr') || c.x.t - a.x.t };
  l = l.slice().sort(sirala[sorunSira] || sirala.onerilen); sonSorunListe = l;
  const sayiT = t => (sorunKisi ? hepsi.filter(i => i.k.email === sorunKisi).filter(t[2]).length : hepsi.filter(t[2]).length) + (t[0] === 'acik' ? anlikBekleyen().filter(x => !sorunKisi || String((x.sale && x.sale.user) || '').toLowerCase() === String(sorunKisi).toLowerCase()).length : 0);
  const chip = (t) => '<button type="button" class="pa2-fil' + (sorunFiltre === t[0] ? ' on' : '') + '" data-pa-filtre="' + t[0] + '">' + t[1] + ' <b>' + sayiT(t) + '</b></button>';
  const kisiler = sonuc.kisiler.filter(k => k.kalemler && k.kalemler.length).slice().sort((a, c) => String(a.ad).localeCompare(String(c.ad), 'tr'));
  const opt = (v, ad, sec) => '<option value="' + esc(v) + '"' + (sec ? ' selected' : '') + '>' + esc(ad) + '</option>';
  const topCek = l.reduce((t, i) => t + cek(i), 0);
  const acikSay = hepsi.filter(turler[0][2]).length, bekSay = anlikBekleyen().length, kSay = sorunKisiSay(), dzSay = dzl.length;
  const kisiChip = (em, ad, n) => '<button type="button" class="pa2-pk' + (sorunKisi === em ? ' on' : '') + '" data-pa-skisi="' + esc(em) + '"><span class="pa2-av" style="background:' + (em ? renkAl(ad) : '#64748b') + '">' + esc(em ? bas(ad) : '∗') + '</span>' + esc(em ? String(ad).split(/\s+/)[0] : 'Hepsi') + (n ? '<i>' + n + '</i>' : '') + '</button>';
  const ana = ['acik', 'kodlu', 'duzeltilen', 'tumu'].map(id => turler.find(t => t[0] === id)), anaSay = t => (sorunKisi ? hepsi.filter(i => i.k.email === sorunKisi).filter(t[2]).length : hepsi.filter(t[2]).length) + (t[0] === 'acik' && !sorunKisi ? bekSay : 0);
  const detaySec = !ana.some(t => t[0] === sorunFiltre);
  let h = '<div class="pa2-sh"><div class="pa2-sh-ust"><div><div class="pa2-eyebrow">SORUNLU SATIŞLAR</div><h3>' + ((acikSay + bekSay) ? (acikSay + bekSay) + ' satış sizi bekliyor' : 'Her şey yolunda') + '</h3><p>' + esc(P.ayAdi(ay)) + ' · kontrol edin, gerekirse primi düzeltin, sorun yoksa <b>✓ Sorun yok</b> deyin.</p></div>'
    + '<div class="pa2-sh-rak"><b>' + (acikSay + bekSay) + '</b><span>açık</span></div></div>'
    + '<div class="pa2-sh-alt"><span>🔴 ' + acikSay + ' teslim edilmiş</span><span>🕓 ' + bekSay + ' teslim bekliyor</span><span>✏️ ' + dzSay + ' düzeltilmiş</span></div></div>'
    + '<div class="pa2-pkler">' + kisiChip('', '', acikSay + bekSay) + sonuc.kisiler.filter(k => kSay[String(k.email).toLowerCase()] || kSay[k.email]).map(k => kisiChip(k.email, k.ad, kSay[k.email] || kSay[String(k.email).toLowerCase()])).join('') + '</div>'
    + '<div class="pa2-fil-sat pa2-ana">' + ana.map(chip).join('') + '</div>'
    + '<details class="pa2-det pa2-fdet"' + (detaySec || sorunAra || sorunKisi || sorunSira !== 'onerilen' ? ' open' : '') + '><summary>🔎 Ara · sırala · tür filtresi</summary>'
    + '<div class="pa2-fil-sat">' + turler.filter(t => !ana.includes(t)).map(chip).join('') + '</div>'
    + '<div class="pa2-fil-ara"><select class="pa-giris" id="pa-sorun-kisi" aria-label="Personel">' + opt('', 'Tüm personel', !sorunKisi) + kisiler.map(k => opt(k.email, k.ad, k.email === sorunKisi)).join('') + '</select>'
    + '<select class="pa-giris" id="pa-sorun-sira" aria-label="Sıralama">' + [['onerilen', 'Sıralama: önerilen (çekilenler üstte)'], ['cekme', 'Çekilen tutar (çoktan aza)'], ['tarih', 'Tarih (yeni → eski)'], ['prim', 'Prim tutarı (çoktan aza)'], ['kisi', 'Personel adı']].map(o => opt(o[0], o[1], sorunSira === o[0])).join('') + '</select></div>'
    + '<input class="pa-giris pa2-ara" id="pa-sorun-ara" placeholder="Belge no, müşteri, personel veya ürün ara…" value="' + esc(sorunAra) + '"></details>'
    + '<div class="pa-not" style="margin:6px 2px">' + l.length + ' satış' + (topCek > 0 ? ' · toplam elle çekilen <b>' + TL(topCek) + '</b>' : '') + (sorunKisi || q ? ' · <button type="button" class="pa2-cip" data-pa-filtretemizle="1">Filtreyi temizle</button>' : '') + '</div>';
  const bek = ['acik', 'yeni', 'devam', 'anlik', 'tumu'].includes(sorunFiltre) ? bekleyenHtml(q) : '';
  if (!l.length) return h + '<div class="pa2-bos"><div class="pa2-bos-i">✅</div><b>' + (q || sorunKisi ? 'Filtreye uyan satış yok' : sorunFiltre === 'duzeltilen' ? 'Henüz düzeltilmiş satış yok' : (sorunFiltre === 'acik' ? 'Açık sorunlu satış yok 🎉' : 'Bu türde satış yok')) + '</b><p>' + (q || sorunKisi ? '' : 'Tüm satışlar için "Tümü"nü seçip istediğiniz satırı düzeltebilirsiniz.') + '</p></div>' + bek;
  h += '<div class="pa2-liste">' + l.slice(0, 120).map(sorunSatiri).join('') + '</div>' + (l.length > 120 ? '<p class="pa-not">İlk 120 satır gösterildi; aramayı daraltın.</p>' : '');
  h += bek;   // V13.6: teslim bekleyen uyarılı satışlar listenin altında
  h += '<details class="pa2-det"><summary>İşaretler ne anlama geliyor?</summary><p class="pa-not">🛠 satırın fiyatı elle düşürülmüş · 🧾 Samsung/3P dış ödeme sepete eklenmiş · ⚪ satıştan prim çıkmamış · ❓ ürün gamı Ayarlar\'da yok · 📉 şirketin karşıladığı indirim (satır/alt indirim, pazarlık) ekip ortalamasından çok yüksek · 🏷 kampanya indirimi (marka karşılar) sorun sayılmaz · ✏️ yönetici primi düzeltmiş. İşaretsiz satışlar da "Tümü" ile düzeltilebilir.</p></details>';
  return h;
}
// V12.19: izin günleri ("28, 29" ya da "27-29") → ayın gün numaraları kümesi
function izinGunleri(txt, n) {
  const k = new Set(); String(txt || '').split(/[,;\s]+/).forEach(p => { const m = p.match(/^(\d{1,2})(?:-(\d{1,2}))?$/); if (!m) return; const a = Number(m[1]), b = Number(m[2] || m[1]); for (let g = Math.min(a, b); g <= Math.max(a, b); g++) if (g >= 1 && g <= n) k.add(g); });
  return k;
}
// V12.29: her hafta aynı gün izinli (x.haftaIzin: 0=Pazar … 6=Cumartesi) + aylık özel izin günleri → ayın izinli gün kümesi
function izinTam(x, ay, n) {
  const k = izinGunleri(x && x.izin && x.izin[ay], n), hz = x && Array.isArray(x.haftaIzin) ? x.haftaIzin : [];
  if (hz.length) for (let g = 1; g <= n; g++) if (hz.includes(new Date(Date.UTC(Number(ay.slice(0, 4)), Number(ay.slice(5)) - 1, g)).getUTCDay())) k.add(g);
  return k;
}
// V12.19: ay sonu tahmini — şimdiye kadarki hız (izin günleri ve gün ağırlıkları hesaba katılarak) × kalan çalışılabilir günler
function ayTahmin(k, hedefKaydi) {
  try {
    const bugun = P.gunStr(Date.now()); if (bugun.slice(0, 7) !== ay) return { yok: bugun.slice(0, 7) > ay ? 'Ay kapandı' : 'Ay başlamadı' };
    const sk = sonuc && sonuc.kisiler.find(z => String(z.email).toLowerCase() === String(k.email).toLowerCase()); if (!sk) return { yok: 'Önce Hesapla' };
    const w = P.gunAgirliklari(ayar(), ay), n = w.length, g0 = Number(bugun.slice(8)), izin = izinTam(hedefKaydi, ay, n);
    let gecen = 0, kalan = 0, calisGun = 0, kalanGun = 0;
    for (let g = 1; g <= n; g++) { if (izin.has(g)) continue; if (g <= g0) { gecen += w[g - 1]; calisGun++; } else { kalan += w[g - 1]; kalanGun++; } }
    if (calisGun < 1 || gecen <= 0) return { yok: 'Veri az' };
    const sat = Number(sk.kdvsiz) || 0, tahmin = sat + sat / gecen * kalan;
    return { tahmin, sat, calisGun, izinSay: izin.size, kalanGun };
  } catch (_e) { return { yok: '—' }; }
}
async function hedefSurumKontrol() {
  const b = kopru(), ref = b.doc(b.db, 'meta', 'primHedefler');
  try { const sn = await b.getDoc(ref); if (sn.exists() && (Number(sn.data().guncelleme) || 0) > hedefSurumT) { hedeflerYuklendi = false; throw new Error('Bu bilgiler başka bir yönetici ya da başka bir ekranda az önce değiştirildi; sizin kaydınız onun düzeltmelerini silmesin diye yapılmadı. Prim ekranında Yenile\'ye basıp işlemi tekrar yapın.'); } }
  catch (e) { if (e && /başka bir yönetici/.test(String(e.message))) throw e; /* okuma başarısızsa eski davranış: yazmayı dene */ }
}
async function hedefDocYaz(hd) {   // meta/primHedefler: hedefler + düzeltmeler + görünüm TEK belgede (her yazış hepsini korur)
  const b = kopru(), ref = b.doc(b.db, 'meta', 'primHedefler');
  await hedefSurumKontrol();
  const t = Date.now();
  await b.setDoc(ref, kopya({ hedefler: hd || hedefTaslak, duzeltmeler, gorunum: gorunumler, guncelleme: t, guncelleyen: (kullanici() || {}).Email || '' }));
  hedefSurumT = t;
}
const duzeltmeYaz = () => hedefDocYaz();
const aktifDonem = () => (ozelAcik && ozelBas && ozelBit && ozelBas <= ozelBit ? { bas: ozelBas, bit: ozelBit } : null);
function sonucHesapla(bek) { return P.aySonuc({ kayitlar: sonKayitlar, ayar: ayar(), hedefler: hedefTaslak, ay, bugun: Date.now(), urunBul, duzeltmeler, donem: hesapDonem, gorunum: gorunumler[ay] || {}, bekleyenler: bek || bekleyenKayitlar }); }
function yenidenHesapla() { sonuc = sonucHesapla(); }
async function duzeltmeKaydet(id) {
  const tut = $('pa-dz-tutar'), ned = $('pa-dz-neden'), modEl = document.querySelector('input[name="pa-dz-mod"]:checked');
  const prim = P.sayiya(tut && tut.value), neden = String(ned && ned.value || '').trim().slice(0, 120);
  if (!tut || !String(tut.value).trim() || !(prim >= 0)) { hata = 'Prim tutarını yazın (örn. 175,00).'; return yeniden(); }
  if (!neden) { hata = 'Lütfen düzeltme nedenini yazın (hızlı seçeneklerden birine dokunabilirsiniz).'; return yeniden(); }
  const eski = duzeltmeler[id], it = satisListesi().find(i => i.x.saleNo === id), once = it ? (it.d.duzeltme ? it.d.duzeltme.once : it.d.brutPrim) : 0;
  const yeni = { prim: P.r2(prim), mod: modEl && modEl.value === 'kesin' ? 'kesin' : 'brut', neden, once: P.r2(once), u: (kullanici() || {}).Email || '', t: Date.now(), ay };
  duzeltmeler[id] = { ...yeni, ...(eski && eski.kisi ? { kisi: eski.kisi, kisiAd: eski.kisiAd, kisiNeden: eski.kisiNeden, kisiU: eski.kisiU, kisiT: eski.kisiT } : {}), gecmis: [...(eski && eski.prim != null ? [{ prim: eski.prim, mod: eski.mod, neden: eski.neden, u: eski.u, t: eski.t }] : []), ...((eski && eski.gecmis) || [])].slice(0, 5) };
  dzHata = ''; dzTaslak = null;
  try { await Promise.race([duzeltmeYaz(), new Promise((_, ret) => setTimeout(() => ret(new Error('Sunucu yanıt vermedi (bağlantı yavaş/yok). Birkaç saniye sonra tekrar deneyin.')), 20000))]); yenidenHesapla(); dzAcik = ''; mesaj = '✓ ' + id + ' primi ' + TL2(yeni.prim) + ' olarak kaydedildi. Personele yansıtmak için "Hesap → Personele yayınla".'; }
  catch (e) { if (eski) duzeltmeler[id] = eski; else delete duzeltmeler[id]; dzTaslak = { id, tutar: String(tut.value), mod: yeni.mod, neden }; dzHata = 'Kaydedilemedi: ' + ((e && (e.code ? e.code + ' — ' : '') + e.message) || 'bilinmeyen hata') + (/permission/i.test(String(e && e.message)) ? ' — yetki/Firestore kuralları. Yönetici oturumunuzu yenileyip tekrar deneyin.' : ''); }
  yeniden(); { const he = document.getElementById('pa-dz-hata'); if (he && he.scrollIntoView) he.scrollIntoView({ block: 'center' }); }
}
async function duzeltmeSil(id) {
  if (!duzeltmeler[id] || !(await onay(id + ' için yönetici düzeltmesi kaldırılsın mı? Prim sistemin hesabına döner.'))) return;
  const eski = duzeltmeler[id]; if (eski.kisi) duzeltmeler[id] = { kisi: eski.kisi, kisiAd: eski.kisiAd, kisiNeden: eski.kisiNeden, kisiU: eski.kisiU, kisiT: eski.kisiT }; else delete duzeltmeler[id];
  try { await duzeltmeYaz(); yenidenHesapla(); dzAcik = ''; mesaj = '✓ ' + id + ' sistem hesabına döndürüldü.'; }
  catch (e) { duzeltmeler[id] = eski; hata = 'Kaydedilemedi: ' + (e && e.message); }
  yeniden();
}
// V12.58: satışı başka personele devret / geri al (prim, hedef, verimlilik yeni kişiye geçer)
async function kisiDevret(id, geri) {
  const sale = satisBul(id), ilk = String(sale.user || '').toLowerCase(), sec = $('pa-kisi-sec'), ned = $('pa-kisi-neden'), em = String(sec && sec.value || '').toLowerCase(), neden = String(ned && ned.value || '').trim().slice(0, 120);
  const eski = duzeltmeler[id] ? { ...duzeltmeler[id] } : null;
  if (!geri) { if (!em) { hata = 'Satışı yapan personeli seçin.'; return yeniden(); } if (em === ilk) geri = true; else if (!neden) { hata = 'Lütfen devir nedenini yazın.'; return yeniden(); } }
  const kayit = { ...(duzeltmeler[id] || {}) };
  if (geri) { delete kayit.kisi; delete kayit.kisiAd; delete kayit.kisiNeden; delete kayit.kisiU; delete kayit.kisiT; } else { const k0 = (tumKisiler.length ? tumKisiler : (kisiListesi || [])).find(x => String(x.email).toLowerCase() === em); Object.assign(kayit, { kisi: em, kisiAd: k0 ? k0.ad : em.split('@')[0], kisiNeden: neden, kisiU: (kullanici() || {}).Email || '', kisiT: Date.now(), ay }); }
  if (kayit.prim == null && !kayit.kisi) delete duzeltmeler[id]; else duzeltmeler[id] = kayit;
  try { await duzeltmeYaz(); yenidenHesapla(); kisiAcik = ''; mesaj = geri ? '✓ ' + id + ' ilk satıcıya döndürüldü.' : '✓ ' + id + ' satışı ' + kayit.kisiAd + ' adına yazıldı. Personele yansıtmak için "Hesap → Personele yayınla".'; }
  catch (e) { if (eski) duzeltmeler[id] = eski; else delete duzeltmeler[id]; hata = 'Kaydedilemedi: ' + (e && e.message); }
  yeniden();
}

// ── V12.6: dönem yazısı "1 Kas – 30 Kas · bugün 21. gün" ──
const AY_KISA = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const kisaGun = g => Number(g.slice(8)) + ' ' + AY_KISA[Number(g.slice(5, 7)) - 1];
function donemYazi() {
  const D = P.donemBilgi(ay, aktifDonem()), bg = P.gunStr(Date.now()), n = D.gunSayisi, gun = bg < D.bas ? 0 : bg > D.bit ? n : P.gunFark(D.bas, bg) + 1;
  return kisaGun(D.bas) + ' – ' + kisaGun(D.bit) + ' · ' + (gun === 0 ? 'henüz başlamadı' : bg > D.bit ? 'tamamlandı (' + n + ' gün)' : 'bugün ' + gun + '. gün (' + n + ' günlük dönem)') + (D.tamAy ? '' : ' · özel aralık');
}
// ── V12.6: GÖRÜNÜM / gizli müşteri çarpanı (kişi detayında) ──
function gorunumKutusu(k) {
  const A = ayar().gorunum || {}; if (A.acik === false) return '<div class="pa2-gor"><div class="pa2-edit-b">👁 Hizmet kalitesi <small>· Ayarlar → Hizmet kalitesi\'den kapalı</small></div></div>';
  const g = (gorunumler[ay] || {})[k.email], tavan = Number(A.tavan) || 0;
  let h = '<div class="pa2-gor"><div class="pa2-edit-b">👁 Hizmet kalitesi / gizli müşteri <small>· hak edişten düşer, en çok %' + tavan + '</small></div>';
  if (g && (g.kesintiYuzde > 0 || g.bonusYuzde > 0)) h += '<div class="pa2-dznot">Şu an: ' + (g.kesintiYuzde > 0 ? '<b>−%' + g.kesintiYuzde + '</b>' : '') + (g.bonusYuzde > 0 && A.olumlu ? ' <b>+%' + g.bonusYuzde + '</b>' : '') + ' · ' + esc(g.neden || '—') + (g.kanit ? ' · kanıt: ' + esc(g.kanit) : '') + '<br><small>' + esc(g.u || '') + ' · ' + (g.t ? new Date(g.t).toLocaleString('tr-TR') : '') + '</small></div>';
  h += '<div class="pa2-tutar" style="margin-top:8px"><input class="pa-giris" id="pa-gor-yuzde" inputmode="decimal" placeholder="Kesinti % (0–' + tavan + ')" value="' + esc(g && g.kesintiYuzde ? String(g.kesintiYuzde).replace('.', ',') : '') + '">'
    + (A.olumlu ? '<input class="pa-giris" id="pa-gor-bonus" inputmode="decimal" placeholder="Ek % (0–' + (Number(A.bonusTavan) || 0) + ')" value="' + esc(g && g.bonusYuzde ? String(g.bonusYuzde).replace('.', ',') : '') + '">' : '') + '</div>'
    + '<input class="pa-giris" id="pa-gor-neden" style="margin-top:6px" maxlength="120" placeholder="Neden (zorunlu) — örn. gizli müşteri ziyareti 12 Kas, karşılama eksik" value="' + esc(g ? g.neden || '' : '') + '">'
    + '<input class="pa-giris" id="pa-gor-kanit" style="margin-top:6px" maxlength="120" placeholder="Kanıt / not (isteğe bağlı: rapor no, tarih)" value="' + esc(g ? g.kanit || '' : '') + '">'
    + '<div class="pa2-islem"><button type="button" class="pa2-btn kucuk" data-pa-gor-kaydet="' + esc(k.email) + '">Kaydet</button>' + (g ? '<button type="button" class="pa2-btn kucuk tehlike" data-pa-gor-sil="' + esc(k.email) + '">Kaldır</button>' : '') + '</div>'
    + (g && g.gecmis && g.gecmis.length ? '<small class="pa2-alt">Önceki girişler: ' + g.gecmis.map(x => '−%' + (x.kesintiYuzde || 0) + (x.bonusYuzde ? ' +%' + x.bonusYuzde : '') + ' (' + esc(x.u || '') + ', ' + new Date(x.t || 0).toLocaleDateString('tr-TR') + ')').join(' · ') + '</small>' : '') + '</div>';
  return h;
}
async function gorunumKaydet(email) {
  const A = ayar().gorunum || {}, tavan = Number(A.tavan) || 0, bTavan = Number(A.bonusTavan) || 0;
  const y = P.sayiya(($('pa-gor-yuzde') || {}).value), b = A.olumlu && $('pa-gor-bonus') ? P.sayiya($('pa-gor-bonus').value) : 0, neden = String(($('pa-gor-neden') || {}).value || '').trim().slice(0, 120), kanit = String(($('pa-gor-kanit') || {}).value || '').trim().slice(0, 120);
  if (!(y > 0 || b > 0)) { hata = 'Bir yüzde girin (kaldırmak için "Kaldır").'; return yeniden(); }
  if (y > tavan || b > bTavan || y < 0 || b < 0) { hata = 'Kesinti en çok %' + tavan + (A.olumlu ? ', ek en çok %' + bTavan : '') + ' olabilir.'; return yeniden(); }
  if (!neden) { hata = 'Lütfen nedenini yazın (kimden, neden, ne zaman).'; return yeniden(); }
  const havuz = (gorunumler[ay] = gorunumler[ay] || {}), eski = havuz[email];
  havuz[email] = { kesintiYuzde: P.r2(y), ...(b > 0 ? { bonusYuzde: P.r2(b) } : {}), neden, ...(kanit ? { kanit } : {}), u: (kullanici() || {}).Email || '', t: Date.now(), gecmis: [...(eski ? [{ kesintiYuzde: eski.kesintiYuzde || 0, bonusYuzde: eski.bonusYuzde || 0, neden: eski.neden, u: eski.u, t: eski.t }] : []), ...((eski && eski.gecmis) || [])].slice(0, 5) };
  try { await hedefDocYaz(); yenidenHesapla(); mesaj = '✓ Hizmet kalitesi kaydı yazıldı. Personele yansıtmak için "Hesap → Personele yayınla".'; }
  catch (e) { if (eski) havuz[email] = eski; else delete havuz[email]; hata = 'Kaydedilemedi: ' + (e && e.message); }
  yeniden();
}
async function gorunumSil(email) {
  const havuz = gorunumler[ay] || {}, eski = havuz[email]; if (!eski || !(await onay('Bu kişinin görünüm kaydı kaldırılsın mı?'))) return;
  delete havuz[email];
  try { await hedefDocYaz(); yenidenHesapla(); mesaj = '✓ Hizmet kalitesi kaydı kaldırıldı.'; } catch (e) { havuz[email] = eski; hata = 'Kaydedilemedi: ' + (e && e.message); }
  yeniden();
}

// ── HESAP (premium) ──
// ═══ V12.8: PRİM SİGORTASI (aykırı değer koruması) + EKİP NABZI ═══
let sigListe = [], sigNabiz = [], sigAcik = false, otoHesap = false, haftaOz = null;
const haftaAnahtar = () => { const d = new Date(Date.now() + 3 * 3600e3), t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const dow = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - dow); return t.toISOString().slice(0, 10); };
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_e) { /* */ } };
// Onaylanan uyarı kalıcı gizlenir; yalnız uyarının METNİ (rakamları) değişirse yeniden çıkar. Eski kayıtlar (metinsiz) 7 gün geçerli.
const susturulmus = (id, msg) => { const m = (ayar().uyariSustur || {})[id]; if (!m) return false; if (m.m === undefined) return Number(m.t) > Date.now() - 7 * 864e5; return m.m === String(msg || ''); };
function sigHesapla() {
  const A = ayar(), L = [];
  try { P.ayarKontrol(A, urunListesi(), P.gunStr(Date.now())).forEach(x => L.push({ id: 'ayar:' + x.m.slice(0, 60), s: x.s, t: 'ayar', b: 'Ayar', m: x.m })); } catch (_e) { /* */ }
  try {
    const gun = P.gunStr(Date.now()), sk = lsGet('prim-vitrin-snap') || {}, onceki = sk.gun === gun ? sk.prev : sk.map;
    const v = P.vitrinDenetim(A, urunListesi(), onceki, gun); v.uyarilar.forEach(x => L.push(x));
    if (urunListesi().length && sk.gun !== gun) lsSet('prim-vitrin-snap', { gun, map: v.snap, prev: sk.map || null });
  } catch (_e) { /* */ }
  if (sonuc) { try { P.denetle(sonuc, A).forEach(x => L.push(x)); } catch (_e) { /* */ } }
  sigListe = L.filter(x => !susturulmus(x.id, x.m));
  sigNabiz = [];
  if (sonuc) { try { sigNabiz = sonuc.kisiler.map(k => ({ k, a: P.anekdot(k, sonuc.ekip, Date.now()) })).filter(x => x.a.ton !== 'n' && x.a.yonetici).sort((a, b) => (a.a.ton === 'kotu' ? 0 : 1) - (b.a.ton === 'kotu' ? 0 : 1)); } catch (_e) { /* */ } }
  haftaOz = null; if (sonuc && lsGet('prim-hafta-kapat') !== haftaAnahtar()) { try { haftaOz = P.haftaOzeti(sonuc, Date.now()); } catch (_e) { /* */ } }
  sigRozet();
  return sigListe;
}
const sigSayi = () => sigListe.filter(x => x.s === 'k' || x.s === 's').length + (typeof anlikAcik === 'function' ? anlikAcik().length : 0);
function primDugme() {   // V14.6: yönetici için alt çubukta ayrı 💰 Prim düğmesi (Admin düğmesinde artık tek rozet: bekleyen sipariş notu)
  const adm = document.getElementById('tab-btn-admin'); if (!adm) return null;
  let b = document.getElementById('tab-btn-prim');
  if (adm.style.display === 'none') { if (b) b.style.display = 'none'; return null; }
  if (!b) {
    b = document.createElement('button'); b.className = 'tab-btn'; b.id = 'tab-btn-prim'; b.type = 'button'; b.title = 'Prim — yönetici'; b.style.position = 'relative';
    b.innerHTML = '<span class="tab-icon" style="position:relative">💰</span><span class="tab-label">Prim</span>';
    b.onclick = () => { try { window.openAdmin('prim'); } catch (_e) { /* */ } };   // V14.10
    adm.insertAdjacentElement('afterend', b);
  }
  b.style.display = 'flex'; return b;
}
function adminNokta() {   // V14.6: sorunlu satış / uyarı sayısı artık Prim düğmesinde (eskiden Admin düğmesinde ikinci rozetti)
  try {
    const eski = document.querySelector('#tab-btn-admin #admin-nokta'); if (eski) eski.remove();
    const pb = primDugme(); if (!pb) return;
    let oz = 0; try { oz = ozetKurulu ? ozetVeri().acil : 0; } catch (_e) { /* */ } const n = Math.max(sigSayi(), anlikAcik().length + (sonuc ? sorunSayisi() : 0), oz), ic = pb.querySelector('.tab-icon'); if (!ic) return;
    let d = document.getElementById('admin-nokta');
    pb.title = n ? 'Prim — ' + n + ' sorunlu satış / uyarı' : 'Prim';
    if (!n) { if (d) d.remove(); return; }
    if (!d) { d = document.createElement('span'); d.id = 'admin-nokta'; d.style.cssText = 'position:absolute;top:-7px;right:-13px;min-width:17px;height:17px;padding:0 4px;border-radius:9px;background:#ef4444;color:#fff;font-size:.62rem;font-weight:800;line-height:17px;text-align:center;box-shadow:0 0 0 2px #fff,0 0 10px rgba(239,68,68,.7);animation:paNokta 1.6s ease-in-out infinite'; ic.appendChild(d); if (!document.getElementById('pa-nokta-css')) { const st = document.createElement('style'); st.id = 'pa-nokta-css'; st.textContent = '@keyframes paNokta{0%,100%{transform:scale(1)}50%{transform:scale(1.18)}}@media (prefers-reduced-motion:reduce){#admin-nokta{animation:none!important}}'; document.head.appendChild(st); } }
    d.textContent = n > 99 ? '99+' : String(n);
  } catch (_e) { /* görünüm süsü */ }
}
function sigRozet() {
  adminNokta();
  try { const b = document.querySelector('.admin-tab[data-tab="prim"]'); if (!b) return; const n = sigSayi(), kk = sigListe.some(x => x.s === 'k'); b.innerHTML = '💰 Prim' + (n ? ' <i class="pa2-say" style="' + (kk ? '' : 'background:#f59e0b') + '">' + n + '</i>' : ''); } catch (_e) { /* */ }
}
// ═══ V12.65: ANLIK SORUNLU SATIŞ UYARISI (satış kaydedilirken tespit edilir; ay hesabı beklenmez) ═══
const anlikKapali = new Map(), anlikTeslimli = new Set();   // V14.22: teslim edilmiş satış başka ayın listesindedir; 'teslim bekleyen' sayılmaz
let anlikSorun = [], anlikBilinen = null, anlikTimer = 0, anlikMesaj = '';
const anlikAcik = () => anlikSorun.filter(x => !((ayar().sorunGorulen || {})[x.id]));
async function anlikTara(sessiz) {
  try {
    if (!yonetici() || (document.hidden && sessiz)) return; const b = kopru(); if (!b) return;
    await ayarYukle(false);
    const sn = await b.getDocs(b.query(b.collection(b.db, 'sales'), b.where('sorun.t', '>=', Date.now() - 14 * 864e5), b.orderBy('sorun.t', 'desc'), b.limit(300)));
    let l = sn.docs.map(d => ({ id: d.id, sale: { ...d.data(), id: d.id }, s: d.data().sorun })).filter(x => x.s && Array.isArray(x.s.k) && x.s.k.length && (!x.sale.tip || x.sale.tip === 'satis') && !x.sale.iptal).sort((a, c) => c.s.t - a.s.t);
    try {   // V13.3: sevkiyatı silinmiş / iptal / iade satış uyarı listesinde kalmaz (satış kaydı silinse de sales belgesi durur)
      const kapaliSet = new Set();
      await Promise.all(l.map(async x => {
        const c = anlikKapali.get(x.id); if (c === true || (c && c.t > Date.now() - 18e5)) { if (c === true) kapaliSet.add(x.id); else if (c.tes) anlikTeslimli.add(x.id); return; }
        try { const r = await b.getDoc(b.doc(b.db, 'sevkiyatlar', x.id)), v = r.exists() ? r.data() : null, k = !!(v && (v.silindi || v.iptal || v.iade)); const tes = !!(v && v.teslimEdildi); if (tes) anlikTeslimli.add(x.id); anlikKapali.set(x.id, k ? true : { t: tes ? Date.now() + 864e5 * 365 : Date.now(), tes }); if (k) kapaliSet.add(x.id); } catch (_e) { /* okunamazsa listede kalır */ }
      }));
      l = l.filter(x => !kapaliSet.has(x.id));
    } catch (_e) { /* */ }
    const gor = ayar().sorunGorulen || {}, yeni = anlikBilinen ? l.filter(x => !anlikBilinen.has(x.id) && !gor[x.id]) : [];
    const degisti = !anlikBilinen || l.length !== anlikSorun.length || yeni.length > 0;
    anlikBilinen = new Set(l.map(x => x.id)); anlikSorun = l; sigRozet();
    if (yeni.length) { const x = yeni[0]; try { if (typeof W.showToast === 'function') W.showToast('⚠️ Sorunlu satış: ' + x.id + ' · ' + String(x.sale.userAd || '').split(' ')[0] + ' — ' + x.s.k.map(q => q.metin).join(', ').slice(0, 90), 'warning'); } catch (_e) { /* yoksay */ } }
    if (degisti && alt === 'hesap') yeniden();
  } catch (e) { console.warn('anlık sorun taraması:', e && e.message); }
}
function anlikBaslat() { if (anlikTimer) return; anlikTara(false); anlikTimer = setInterval(() => anlikTara(true), 300000); }
function anlikDurdur() { if (anlikTimer) { clearInterval(anlikTimer); anlikTimer = null; } anlikBilinen = null; anlikSorun = []; }   // V12.119: çıkışta zamanlayıcı durur
W.primAdminDurdur = anlikDurdur;
const anlikBekleyen = () => { const var_ = new Set(satisListesi().map(i => i.x.saleNo)); return anlikAcik().filter(x => !var_.has(x.id) && !anlikTeslimli.has(x.id)); };   // V12.113: prim ayında henüz görünmeyen (teslim edilmemiş) uyarılı satışlar
const anlikSatisDa = id => anlikAcik().some(x => x.id === id);
function anlikBtn(id) { return '<div class="pa2-uy-btn"><button type="button" class="pa2-btn kucuk" data-pa-anl-wa="' + esc(id) + '">📲 Personeli uyar</button><button type="button" class="pa2-btn ikincil kucuk" data-pa-anl-kop="' + esc(id) + '">📋 Kopyala</button><button type="button" class="pa2-btn ikincil kucuk" data-pa-anl-ok="' + esc(id) + '">✓ İşlendi</button></div>'; }
function anlikHtml() {   // üst özet şeridi: uyarılar artık aşağıdaki Sorunlu satışlar listesinin içinde
  const l = anlikAcik(), b = anlikBekleyen();
  let h = '<div class="pa2-anlik"><div><div class="pa2-anlik-b">⚡ Anlık uyarılar <i class="pa2-say">' + l.length + '</i></div><div class="pa-not" style="margin:2px 0 0">' + (l.length ? (l.length - b.length) + ' satış aşağıdaki listede · ' + b.length + ' satış teslim bekliyor (prim henüz hesaplanmadı)' : 'Açık uyarı yok ✅') + ' · son 14 gün</div></div><button type="button" class="pa2-btn ikincil kucuk" id="pa-anlik-yenile">↻ Tara</button></div>';
  if (anlikMesaj) h += '<div class="pa-not" style="margin:-4px 2px 10px">' + esc(anlikMesaj) + '</div>';
  return h;
}
function bekleyenHtml(q) {   // V14.10: uzun liste varsayılan KAPALI; başlıkta sayı görünür (arama/kişi süzgecinde açık gelir)
  const ic = bekleyenIc(q); if (!ic) return '';
  const say = (ic.match(/Teslim bekleyen uyarılı satışlar · (\d+)/) || [])[1] || '';
  return '<details class="pa2-det" data-pa-det="bek"' + ((detAcik.has('bek') || q || sorunKisi) ? ' open' : '') + '><summary>🕓 Teslim bekleyen uyarılı satışlar · ' + say + '</summary>' + ic.replace(/<div class="pa2-bek-b">[\s\S]*?<\/small><\/div>/, '<div class="pa2-alt" style="margin:0 0 8px">Satış anında tespit edildi. Teslim edilince prim hesaplanır ve satırlar listeye normal düşer.</div>') + '</details>';
}
function bekleyenIc(q, em0) {
  const em1 = em0 || sorunKisi; let l = anlikBekleyen(); if (em1) l = l.filter(x => String((x.sale && x.sale.user) || '').toLowerCase() === String(em1).toLowerCase()); if (q) l = l.filter(x => P.norm([x.id, musteriAd(x.sale), x.sale.userAd].join(' ')).includes(q));
  if (!l.length) return '';
  return '<div class="pa2-bek"><div class="pa2-bek-b">🕓 Teslim bekleyen uyarılı satışlar · ' + l.length + '<small>Satış anında tespit edildi. Teslim edilince prim hesaplanır ve bu satırlar listeye normal satır olarak düşer.</small></div>'
    + l.slice(0, 40).map(x => { const sl = x.sale, s = x.s, ts = sl.ts ? new Date(sl.ts).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
      return '<div class="pa2-sat bek"><div class="pa2-sat-ust"><div><div class="pa2-bno">' + esc(x.id) + ' <span class="pa2-yn b">Teslim bekliyor</span></div><div class="pa2-alt">' + esc(musteriAd(sl) || '—') + ' · ' + esc(sl.userAd || String(sl.user || '').split('@')[0]) + ' · ' + esc(ts) + '</div></div>'
        + '<div class="pa2-sag"><div class="pa2-para">' + (s.ind > 0 ? '−' + TL(s.ind) : '') + '</div><div class="pa2-alt">' + (s.ind > 0 ? 'indirim' + (s.yuzde ? ' (%' + String(s.yuzde).replace('.', ',') + ')' : '') : '') + '</div></div></div>'
        + '' + gerekceHtml(sl) + '<div class="pa2-rozetler">' + s.k.map(q2 => '<span class="pa2-roz r2"><i>🔔</i>' + esc(q2.metin) + ' −' + TL(q2.tutar) + '</span>').join('') + '</div>' + anlikBtn(x.id) + '</div>'; }).join('') + '</div>';
}
async function anlikIslem(d) {
  const x = anlikSorun.find(z => z.id === (d.paAnlWa || d.paAnlKop || d.paAnlOk)); if (!x) return;
  if (d.paAnlWa !== undefined) { try { W.open('https://wa.me/?text=' + encodeURIComponent(P.sorunUyariMetni(x.sale, x.s)), '_blank'); } catch (_e) { anlikMesaj = 'WhatsApp açılamadı; “Kopyala” ile yapıştırın.'; yeniden(); } return; }
  if (d.paAnlKop !== undefined) { let ok = false; try { await navigator.clipboard.writeText(P.sorunUyariMetni(x.sale, x.s)); ok = true; } catch (_e) { ok = false; } anlikMesaj = ok ? '✓ Uyarı metni kopyalandı.' : 'Kopyalanamadı.'; return yeniden(); }
  if (d.paAnlOk !== undefined) { const m = { ...(ayar().sorunGorulen || {}) }; m[x.id] = { s: 'anlik', t: Date.now(), u: (kullanici() || {}).Email || '' }; try { await ayarKaydetBelge({ sorunGorulen: m }); anlikMesaj = ''; } catch (e) { anlikMesaj = 'Kaydedilemedi: ' + (e && e.message); } sigRozet(); return yeniden(); }
}
function haftaKart() {
  const o = haftaOz; if (!o || !(o.son > 0 || o.onceki > 0)) return '';
  const adlar = l => l.map(x => esc(String(x.ad).split(/\s+/)[0]) + ' (' + (x.d > 0 ? '+' : '') + Math.round(x.d) + '%)').join(', ');
  let g = '<div class="pa2-hafta"><div class="pa2-hafta-ust"><b>📅 Haftalık özet</b><button type="button" class="pa2-sig-ok" data-pa-hafta-ok="1" title="Bu haftaki özeti kapat">✕</button></div>';
  g += '<div class="pa2-hafta-s">Son 7 gün: <b>' + TL(o.son) + '</b> (KDV hariç)' + (o.degisim !== null ? ' · geçen haftaya göre <b class="' + (o.degisim >= 0 ? 'iyi' : 'kotu') + '">' + (o.degisim >= 0 ? '+' : '') + Math.round(o.degisim) + '%</b>' : ' · karşılaştırma için ay biraz ilerlemeli') + '</div>';
  if (o.yuk.length) g += '<div class="pa2-hafta-s">🌟 Yükselenler: ' + adlar(o.yuk) + ' — tebrik edin.</div>';
  if (o.dus.length) g += '<div class="pa2-hafta-s">🤔 Düşenler: ' + adlar(o.dus) + ' — “Hayırdır, ne oldu?” diye sorun.</div>';
  if (o.sessiz.length) g += '<div class="pa2-hafta-s">💤 Son 7 gün satışsız: ' + o.sessiz.map(x => esc(String(x).split(/\s+/)[0])).join(', ') + '</div>';
  return g + '</div>';
}
function sigKart() {
  const L = sigListe, kk = L.filter(x => x.s === 'k'), ss = L.filter(x => x.s === 's');
  const dur = kk.length ? 'k' : ss.length ? 's' : 'ok', sus = Object.keys(ayar().uyariSustur || {}).length;
  const pill = kk.length ? kk.length + ' kritik' + (ss.length ? ' · ' + ss.length + ' dikkat' : '') : ss.length ? ss.length + ' dikkat' : 'Her şey yolunda';
  let h = '<div class="pa3-sig ' + dur + '"><div class="pa3-ust"><span class="pa3-kalkan">🛡</span><div class="pa3-bas"><b>Prim Sigortası</b><small>' + (sonuc ? 'Ayar, vitrin ve satış verisi denetlendi' : 'Satış denetimi için önce Hesapla') + '</small></div><span class="pa3-pill ' + dur + '">' + pill + '</span></div>';
  const goster = (sigAcik ? L : L.filter(x => x.s !== 'b').slice(0, 4));
  if (!L.length) h += '<div class="pa3-temiz">Aykırı bir durum görünmüyor. Onayladığınız uyarılar tekrar gösterilmez.</div>';
  h += goster.map(x => '<div class="pa3-s ' + x.s + '"><span class="pa3-ray"></span><div class="pa3-m"><em>' + (x.s === 'k' ? 'KRİTİK' : x.s === 's' ? 'DİKKAT' : 'BİLGİ') + (x.b ? ' · ' + esc(x.b) : '') + '</em>' + esc(x.m) + '</div><div class="pa3-btn">' + (x.kisi ? '<button type="button" class="pa3-git" data-pa-sig-git="' + esc(x.kisi) + '">İncele</button>' : '') + '<button type="button" class="pa3-onay" data-pa-sig-ok="' + esc(x.id) + '" title="Bu uyarı bir daha gösterilmez (rakamları değişirse yeniden çıkar)">✓ Onayladım</button></div></div>').join('');
  const kalan = L.length - goster.length; if (kalan > 0 || sigAcik && L.length > 4) h += '<button type="button" class="pa3-daha" data-pa-sig-daha="1">' + (sigAcik ? 'Daha az göster' : '+' + kalan + ' uyarı daha') + '</button>';
  if (sus) h += '<button type="button" class="pa3-sifirla" data-pa-sig-sifirla="1">↺ Onayladıklarımı yeniden göster (' + sus + ')</button>';
  h += '</div>';
  h += haftaKart();
  if (sigNabiz.length) h += '<div class="pa2-nabiz"><div class="pa2-nabiz-b">💬 Ekip nabzı</div>' + sigNabiz.slice(0, 5).map(x => '<div class="pa2-nabiz-s ' + x.a.ton + '"><span>' + (x.a.ton === 'iyi' ? '🌟' : '🤔') + '</span><div><b>' + esc(x.k.ad) + '</b> ' + esc(x.a.yonetici.replace(/^[^,:]+[,:] ?/, '')) + '</div></div>').join('') + '</div>';
  return h;
}
async function sigSifirla() {
  if (!(await onay('Onayladığınız tüm uyarılar yeniden gösterilsin mi?'))) return;
  try { await ayarKaydetBelge({ uyariSustur: {} }); } catch (e) { hata = 'Kaydedilemedi: ' + (e && e.message); }
  yeniden();
}
async function sigSustur(id) {
  const m = { ...(ayar().uyariSustur || {}) }, x = sigListe.find(z => z.id === id);
  m[id] = { u: (kullanici() || {}).Email || '', t: Date.now(), m: x ? String(x.m) : '' };
  Object.keys(m).forEach(k => { if (Number(m[k].t) < Date.now() - 365 * 864e5) delete m[k]; });
  try { await ayarKaydetBelge({ uyariSustur: m }); } catch (e) { hata = 'Kaydedilemedi: ' + (e && e.message); }
  yeniden();
}
// Admin panel açılınca günde bir kez: arka planda ayı hesapla + denetle; ciddi bir şey varsa tek uyarı
async function arkaPlan() {
  try {
    if (!yonetici()) return; anlikBaslat(); if (!yayinDurum) kilitOku().then(() => { try { yeniden(); } catch (_e) { /* yoksay */ } }); const gun = P.gunStr(Date.now()), son = lsGet('prim-sig-gun');
    await ayarYukle(false); if (!hedeflerYuklendi) await hedefleriYukle(); await kisileriYukle();
    if (son === gun) { sigHesapla(); return; }
    ay = P.ayStr(Date.now()); hesapDonem = null; sonKayitlar = await ayKayitlari(ay, null); bekleyenKayitlar = []; sonuc = sonucHesapla(); otoHesap = true;
    lsSet('prim-sig-gun', gun); sigHesapla();
    const k = sigListe.filter(x => x.s === 'k').length, y = sigListe.filter(x => x.s === 's').length;
    if (k > 0 || y >= 3) { const msg = '🛡 Prim Sigortası: ' + (k ? k + ' kırmızı' : '') + (k && y ? ' · ' : '') + (y ? y + ' dikkat' : '') + ' uyarı var — Prim sekmesine bakın.'; if (typeof W.showToast === 'function') W.showToast(msg, k ? 'danger' : 'warning'); }
  } catch (e) { console.warn('prim sigortası arka plan:', e && e.message); }
}

// ═══ V12.11: DESTEK EKİBİ (satış ekibi ortalaması × skor; skor = anket + görünüm) ═══
async function destekYukle() {
  const A = ayar().destek; if (!A || !A.aktif || !sonuc) { destekVeri = null; return; }
  await kisileriYukle(); const b = kopru(); let anketler = [], yon = {};
  try { const sn = await b.getDocs(b.query(b.collection(b.db, 'destekAnket'), b.where('ay', '==', ay))); anketler = sn.docs.map(d => d.data()); } catch (e) { hata = 'Destek anketi okunamadı: ' + (e && e.message); }
  for (const d of destekListesi) { try { const s = await b.getDoc(b.doc(b.db, 'primOzet', P.destekYonId(ay, d.email))); if (s.exists()) yon[d.email] = s.data(); } catch (_e) { /* yok */ } }
  destekVeri = { ay, anketler, yon };
}
const destekHesap = () => (destekVeri && sonuc) ? P.destekPrimleri(sonuc, ayar(), destekListesi, destekVeri.anketler, destekVeri.yon) : [];
async function destekGorunum(v) {
  const [em, n] = String(v).split('|'), g = Number(n); if (!em || !(g >= 1 && g <= 5) || !destekVeri) return;
  const b = kopru(), kay = { email: em, ay, gorunum: g, u: (kullanici() || {}).Email || '', t: Date.now(), tur: 'destekYon' };
  try { await b.setDoc(b.doc(b.db, 'primOzet', P.destekYonId(ay, em)), kay); destekVeri.yon[em] = kay; mesaj = '✓ Görünüm puanı kaydedildi.'; hata = ''; }
  catch (e) { hata = 'Kaydedilemedi: ' + (e && e.message); }
  yeniden();
}
function destekKart() {
  const A = ayar().destek; if (!A || !A.aktif || !sonuc) return '';
  const bas = '<div class="pa4-destek"><div class="pa4-ust"><span class="pa4-ik">🤝</span><div><b>Destek ekibi</b><small>Satış ekibi ortalamasının %' + A.min + '–%' + A.max + '\'i' + ' · skor: anket %' + A.anketAgirlik + ' + görünüm %' + (100 - A.anketAgirlik) + '</small></div></div>';
  if (!destekVeri) return bas + '<p class="pa-not">Yükleniyor…</p></div>';
  if (!destekListesi.length) return bas + '<p class="pa-not">Rolü “destek” olan kullanıcı yok.</p></div>';
  const L = destekHesap();
  return bas + L.map(d => '<div class="pa4-kisi"><div class="pa4-s1"><b>' + esc(d.ad) + '</b><span class="pa4-tut">' + TL(d.tutar) + '</span></div>'
    + '<div class="pa4-chips"><span>Skor <b>' + Math.round(d.skor) + '</b>/100</span><span>%' + Math.round(d.yuzde) + ' oran</span><span>' + (d.anketN ? 'Anket: ' + d.anketN + ' kişi · ' + String(d.anketOrt).replace('.', ',') + '/5' : 'Anket yok') + '</span>' + (d.sinirli ? '<span class="uy">satış ekibi sınırına takıldı</span>' : '') + (d.kaynak === 'varsayilan' ? '<span class="uy">veri yok → nötr skor</span>' : '') + '</div>'
    + '<div class="pa4-gor"><small>Görünüm · kılık kıyafet · düzen</small><div class="pa4-pil">' + [1, 2, 3, 4, 5].map(n => '<button type="button" class="' + (d.gorunum === n ? 'on' : '') + '" data-pa-dgor="' + esc(d.email) + '|' + n + '">' + n + '</button>').join('') + '</div></div>'
    + (d.anketN ? '<div class="pa4-sor">' + P.DESTEK_SORU.map(s => esc(s.ad) + ' <b>' + (d.sorular[s.k] != null ? String(d.sorular[s.k]).replace('.', ',') : '—') + '</b>').join(' · ') + '</div>' : '') + '</div>').join('')
    + '<p class="pa-not" style="margin-top:8px">Hak ediş = hedefi tanımlı satış ekibinin ortalaması (' + TL(L[0] ? L[0].havuzOrt : 0) + ') × oran; satış ekibinin en düşüğünden düşük, en yükseğinden yüksek olamaz. Anket sonuçları anonimdir. ' + 'Personele <b>Yayınla</b> ile gider.' + '</p></div>';
}
function destekAyarHtml(T) {
  const D = T.destek || {};
  return '<div class="pa-kart"><h4>🤝 Destek ekibi puanı</h4><p class="pa-not">Rolü “destek” olanlar için: hak ediş = satış ekibi ortalaması × oran. Oran, <b>skora</b> göre alt-üst sınır arasında değişir; sonuç satış ekibinin en düşük/en yüksek hak edişini aşmaz. Skoru satış ekibinin anonim anketi ve yöneticinin görünüm (kılık kıyafet, düzen) puanı belirler.</p>'
    + onoff(['destek', 'aktif'], D.aktif === true, '<b>Destek puanı açık</b> (kapalıyken hiçbir şey değişmez)')
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>En düşük oran (%)</span>' + gir(['destek', 'min'], D.min) + '</div>'
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>En yüksek oran (%)</span>' + gir(['destek', 'max'], D.max) + '</div>'
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>Anket ağırlığı (%) <small>(kalanı görünüm)</small></span>' + gir(['destek', 'anketAgirlik'], D.anketAgirlik) + '</div></div>';
}
function hesapHtml() {
  const E = sonuc && sonuc.ekip;
  let h = '<div class="pa2-hero"><div class="pa2-hero-ust"><div><div class="pa2-eyebrow">PRİM YÖNETİMİ</div><div class="pa2-hero-b">' + esc(P.ayAdi(ay)) + '</div>'
    + '<div class="pa2-donem">📅 ' + esc(donemYazi()) + '</div><div class="pa2-hero-a">' + (E ? E.kisiSayisi + ' kişi · ' + sonKayitlar.length + ' teslim edilen satış · tutarlar KDV hariç · prim bazı: nakit fiyat' : 'Ay seçip hesaplayın; sonra personele yayınlayın.') + '</div></div></div>'
    + '<div class="pa2-hero-ctl"><input type="month" id="pa-ay" class="pa2-ay" value="' + esc(ay) + '"><button type="button" class="pa2-btn cam" id="pa-ozel-ac">' + (ozelAcik ? '✕ Tam ay' : '📅 Özel aralık') + '</button><button type="button" class="pa2-btn acik" id="pa-hesapla">' + (sonuc ? '↻ Yeniden hesapla' : 'Hesapla') + '</button>'
    + (sonuc ? '<button type="button" class="pa2-btn cam" id="pa-excel">📥 Excel</button>' + (E && E.donem && E.donem.tamAy === false ? '' : ((yayinFark() || {}).d === 'ayni' ? '' : '<button type="button" class="pa2-btn kirmizi' + ((yayinFark() || {}).d === 'fark' ? ' nabiz' : '') + '" id="pa-yayinla">📣 Personele yayınla</button>') + '<button type="button" class="pa2-btn cam" id="pa-kesinlestir">🔒 Ayı kesinleştir</button>') : '') + '</div>' + yayinRozetHtml() + yayinFarkHtml()
    + (ozelAcik ? '<div class="pa2-hero-ctl" style="margin-top:8px"><label class="pa2-tarih">Başlangıç<input type="date" id="pa-ozel-bas" class="pa2-ay" value="' + esc(ozelBas || P.donemBilgi(ay).bas) + '"></label><label class="pa2-tarih">Bitiş<input type="date" id="pa-ozel-bit" class="pa2-ay" value="' + esc(ozelBit || P.donemBilgi(ay).bit) + '"></label></div><div class="pa2-hero-a" style="margin-top:6px">Hedefler aralık gününe göre küçülür (hedef × aralık günü ÷ ay günü). Teslim tarihi aralıkta olan satışlar sayılır. <b>Özel aralık personele yayınlanmaz</b>; yalnız burada ve Excel\'de görünür.</div>' : '')
    + (sonuc && E && E.donem && E.donem.tamAy === false ? '<div class="pa2-hero-a" style="margin-top:6px">⚠️ Sonuç <b>özel aralık</b> içindir; "Personele yayınla" gizlendi. Yayın için "✕ Tam ay"a dönüp yeniden hesaplayın.</div>' : '');
  if (E) {
    const topBrut = topla(k => k.brutToplam), topHak = topla(k => k.hakEdis), hy = E.toplamHedef > 0 ? E.toplamKdvsiz / E.toplamHedef * 100 : 0;
    h += '<div class="pa2-kpi"><div><span>Teslim satış</span><b>' + TL(E.toplamKdvsiz) + '</b></div><div><span>Hedefe göre</span><b>' + (E.toplamHedef > 0 ? PY(hy) : '—') + '</b></div><div><span>Brüt prim</span><b>' + TL(topBrut) + '</b></div><div><span>Toplam hak ediş</span><b>' + TL(topHak) + '</b></div></div>';
  }
  h += '</div>' + sigKart();
  if (!sonuc) return h + anlikHtml() + bekleyenHtml('') + '<div class="pa2-bos"><div class="pa2-bos-i">💰</div><b>Henüz hesap yok</b><p>Ay seçip <b>Hesapla</b>ya basın. (Okuma: ayda teslim edilen satış sayısı kadar.)</p></div>' + aracKartlari();
  const skS = sorunKisiSay(), ksS = ksfSay();
  const ustUyari = anlikHtml() + sorunBolumu() + tamRaporHtml() + uyarilar().map(x => '<div class="pa-uyari">⚠️ ' + x + '</div>').join('');
  h += ksfBar();
  h += '<div class="pa2-bolum">Personel sıralaması <small>· dokunun, nasıl hesaplandığını görün</small></div><div class="pa2-kisiler">'
    + sonuc.kisiler.filter(k => ksFiltre === 'hepsi' || (ksFiltre === 'dz' ? ksS.dz : ksS.sn)[k.email]).map(k => { const yz = Math.min(100, k.hedefYuzde), bek = E.beklenenOran; return '<div class="pa2-kisi' + (acikKisi === k.email ? ' acik' : '') + '"><div class="pa2-kisi-ust" data-pa-kisi="' + esc(k.email) + '" role="button">'
      + '<div class="pa2-sira">' + k.sira + '</div><div class="pa2-av" style="background:' + renkAl(k.ad) + '">' + esc(bas(k.ad)) + '</div>'
      + '<div class="pa2-kim"><b>' + esc(k.ad) + '</b><small>' + k.satisSayisi + ' satış · ' + TL(k.kdvsiz) + (k.duzeltmeSayisi ? ' · <span class="pa2-dzr">✏️ ' + k.duzeltmeSayisi + ' düzeltme</span>' : '') + (skS[k.email] || skS[String(k.email).toLowerCase()] ? ' · <span class="pa2-kbad" data-pa-sg="' + esc(k.email) + '">⚠ ' + (skS[k.email] || skS[String(k.email).toLowerCase()]) + ' sorunlu satış</span>' : '') + '</small></div>'
      + '<div class="pa2-hak"><b>' + TL(k.hakEdis) + '</b><small>hak ediş</small></div></div>'
      + '<div class="pa2-bar"><i style="width:' + yz + '%"></i>' + (k.hedef > 0 ? '<u style="left:calc(' + Math.min(100, bek) + '% - 1px)" title="Bugün olması gereken"></u>' : '') + '</div>'
      + '<div class="pa2-cipler"><span>🎯 Hedef <b>' + (k.hedef > 0 ? PY(k.hedefYuzde) : '—') + '</b></span><span>⚡ Verimlilik <b>' + PY(k.verimlilik) + '</b></span><span>💎 Nitelikli <b>' + PY(k.nitelikliYuzde) + '</b></span><span>🏷 İndirim <b>' + PY(k.indirimOrani) + '</b></span></div>'
      + (acikKisi === k.email ? '<div class="pa2-detay">' + kisiDetay(k) + '</div>' : '') + '</div>'; }).join('') + '</div>'
    + '<div class="pa-not" style="margin-top:6px">Hedef çubuğundaki ince çizgi "bugün olması gereken" noktadır (ekip: ' + PY(E.beklenenOran) + ' · ekip indirim ort. ' + PY(E.indirimOrani) + ' · ort. verimlilik ' + PY(E.ortVerimlilik) + ').</div>';
  h += ustUyari;
  return h + aracKartlari();
}
function topla(f) { return sonuc ? P.r2(sonuc.kisiler.reduce((a, k) => a + f(k), 0)) : 0; }
function subKart() {
  const n = sonKayitlar.length;
  return '<div class="pa-not" style="margin:6px 0">Seçili ayın ' + n + ' satışı için <b>⎇ / 🔒 marka kampanyası desteğini</b> (ay sonu mahsup/fatura tahmini), <b>seçilmeyip elle indirim verilen</b> satışları ve <b>banka komisyonunu</b> satış satış Excel\'e döker. Komisyon: kayıtlı vade farkından, yoksa aynı kart/taksitteki diğer satışlardan tahmin edilir; ikisi de yoksa aşağıdaki oran kullanılır (boşsa hesaplanmaz).</div>'
    + '<label class="pa-not">Yedek komisyon oranı % <input id="pa-sub-kom" type="number" step="0.01" min="0" max="20" value="' + esc(subKom) + '" style="width:80px"></label> '
    + '<button class="pa-btn" id="pa-sub-excel"' + (n ? '' : ' disabled') + '>⬇ Excel indir</button>' + (n ? '' : ' <span class="pa-not">Önce Hesapla\'ya basın.</span>');
}
let subKom = '';
async function subExcel() {
  const el = document.getElementById('pa-sub-kom'); subKom = el ? el.value : subKom;
  try { await svkGetir(sonKayitlar.map(x => x.sale.id)); } catch (_e) { /* sevkiyat okunamazsa marka yalniz urun listesinden */ }
  const markaBul = (id, kod, ad) => { const sv = svkOnbellek.get(id); if (!sv) return ''; const L = Array.isArray(sv.kalemler) ? sv.kalemler : (sv.kalemler && typeof sv.kalemler === 'object' ? Object.values(sv.kalemler) : []); const x = L.find(z => String(z.kod) === String(kod)) || L.find(z => z.urun && z.urun === ad); return x && x.marka ? x.marka : ''; };
  const r = P.mahsupHesapla(sonKayitlar, urunBul, { komVarsayilan: parseFloat(String(subKom).replace(',', '.')) || 0, markaBul });
  const A = [['Marka', 'Kampanya', 'Tür', 'Kalem adedi', 'Tahmini destek (KDV dahil)', 'KDV hariç tahmini fatura']];
  r.ozet.forEach(o => A.push([o.marka, o.kampanya, o.tur, o.adet, o.destek, P.r2(o.destek / 1.2)]));
  A.push(['TOPLAM', '', '', '', r.toplam.destek, P.r2(r.toplam.destek / 1.2)]);
  const B = [['Satış no', 'Tarih', 'Müşteri', 'Personel', 'Marka', 'Ürün', 'Kod', 'Liste', 'Net', 'Kampanya (⎇🔒)', 'Grup', 'Destek', 'Seçilebilecek kampanya', 'Kaçan destek']];
  r.kalem.forEach(x => B.push([x.saleNo, x.tarih, x.musteri, x.personel, x.marka, x.urun, x.kod, x.liste, x.net, x.kampanya, x.grup, x.destek, x.kacanAd, x.kacan]));
  const C = [['Satış no', 'Tarih', 'Müşteri', 'Personel', 'Marka desteği', 'Personel indirimi', 'Seçilmeyen destek', 'Ödeme', 'Kartla alınan', 'Müşteriden vade farkı', 'Komisyon %', 'Banka komisyonu (tahmini)', 'Komisyon kaynağı', '3P komisyon (müşteri)', 'Toplam tahsilat']];
  r.satis.forEach(x => C.push([x.saleNo, x.tarih, x.musteri, x.personel, x.destek, x.personelInd, x.kacan, x.odeme, x.kartTutar, x.vadeFarki, x.komOran, x.komTutar, x.komKaynak, x.disKom, x.toplam]));
  C.push(['TOPLAM', '', '', '', r.toplam.destek, r.toplam.personelInd, r.toplam.kacan, '', '', '', '', r.toplam.komTutar, '', '', '']);
  const F = [['Satış no', 'Tarih', 'Müşteri', 'Personel', 'Destek ID', 'Ürün kodu', 'Ürün', 'Adet', 'Birim feragat', 'Toplam feragat (KDV dahil)']]; let fTop = 0;
  sonKayitlar.forEach(x => { const sl = x.sale || {}; (sl.destekKullanim || []).filter(d => d.tur === 'firma').forEach(d => { const u = (sl.urunler || []).find(z => String(z.kod) === String(d.kod)), top = P.r2((Number(d.tutar) || 0) * (Number(d.adet) || 1)); fTop += top; F.push([sl.id, String(sl.ts || '').slice(0, 10), sl.custName || '', sl.userAd || sl.user || '', d.id, d.kod, (u && u.urun) || '', d.adet, d.tutar, top]); }); });
  F.push(['TOPLAM', '', '', '', '', '', '', '', '', P.r2(fTop)]);
  const O = [['Satış no', 'Tarih', 'Müşteri', 'Personel', 'Kart', 'Taksit', 'Kampanya', 'Ürün kodu', 'Ürün', 'Adet', 'Toplam indirim (firmadan tahsil)']]; let oTop = 0;   // V12.78: ödeme koşullu kampanya (kart+taksit) — firmadan tahsil edilir
  sonKayitlar.forEach(x => { const sl = x.sale || {}, ok = sl.fiyat && sl.fiyat.odemeKampanya; if (!ok) return; (ok.kalem || []).forEach(k => { oTop += Number(k.tutar) || 0; O.push([sl.id, String(sl.ts || '').slice(0, 10), sl.custName || '', sl.userAd || sl.user || '', ok.kart, ok.taksit, k.ad || k.grup, k.kod, k.urun, k.adet, k.tutar]); }); });
  O.push(['TOPLAM', '', '', '', '', '', '', '', '', '', P.r2(oTop)]);
  xlsxIndir('marka-subvansiyon-komisyon-' + ay + '.xlsx', [{ ad: 'Satis bazli', satirlar: C }, { ad: 'Kalem bazli', satirlar: B }, { ad: 'Marka ozeti', satirlar: A }, { ad: 'Firma destegi-feragat', satirlar: F }, { ad: 'Odeme kampanyalari', satirlar: O }]);
  mesaj = '✓ Excel indirildi: ' + r.toplam.satisSayisi + ' satış · tahmini marka desteği ' + r.toplam.destek + ' ₺ · seçilmeyen destek ' + r.toplam.kacan + ' ₺ · banka komisyonu ≈ ' + r.toplam.komTutar + ' ₺ · firma feragatı ' + P.r2(fTop) + ' ₺'; yeniden();
}
function aracKartlari() {
  return '<details class="pa2-det" data-pa-det="den"' + (detAcik.has('den') ? ' open' : '') + '><summary>🔍 Kayıp denetimi — prime girmeyen satışlar</summary>' + denetimKart() + '</details>'
    + '<details class="pa2-det" data-pa-det="sub"' + (detAcik.has('sub') ? ' open' : '') + '><summary>💶 Marka sübvansiyonu ve banka komisyonu (Excel)</summary>' + subKart() + '</details>'
    + '<details class="pa2-det" data-pa-det="mhs"' + (detAcik.has('mhs') ? ' open' : '') + '><summary>📑 Muhasebe Excel ile karşılaştır</summary>' + mhsKart() + '</details>'
    + destekKart();
}
function devirPaneli(x, sale, k) {
  const ilk = String(sale.user || '').toLowerCase(), simdi = String(k.email || '').toLowerCase(), L = (tumKisiler.length ? tumKisiler : (kisiListesi || [])).slice().sort((a, b) => String(a.ad).localeCompare(String(b.ad), 'tr'));
  if (!L.some(z => String(z.email).toLowerCase() === ilk) && ilk) L.push({ email: ilk, ad: sale.userAd || ilk.split('@')[0] });
  return '<div class="pa2-devir"><div class="pa2-edit-b">Bu satış kimin adına yazılsın?</div><select class="pa-giris" id="pa-kisi-sec">' + L.map(z => '<option value="' + esc(String(z.email).toLowerCase()) + '"' + (String(z.email).toLowerCase() === simdi ? ' selected' : '') + '>' + esc(z.ad) + (z.rol && z.rol !== 'satis' ? ' (' + esc(z.rol) + ')' : '') + (String(z.email).toLowerCase() === ilk ? ' (ilk satıcı)' : '') + '</option>').join('') + '</select>'
    + '<input class="pa-giris" id="pa-kisi-neden" maxlength="120" value="' + esc(x.devir ? (duzeltmeler[x.saleNo] && duzeltmeler[x.saleNo].kisiNeden) || '' : '') + '" placeholder="Neden (zorunlu): örn. satışı arkadaşı girdi" style="margin-top:8px">'
    + (hata ? '<div class="pa2-dzhata">⚠️ ' + esc(hata) + '</div>' : '')
    + '<div class="pa2-islem"><button type="button" class="pa2-btn" data-pa-kisikaydet="' + esc(x.saleNo) + '">💾 Kaydet</button>' + (x.devir ? '<button type="button" class="pa2-btn tehlike" data-pa-kisigeri="' + esc(x.saleNo) + '">↩️ İlk satıcıya dön</button>' : '') + '<button type="button" class="pa2-btn ikincil" data-pa-kisikapat="1">Vazgeç</button></div>'
    + '<p class="pa-not">Bu satışın primi, hedefi ve verimliliği seçilen kişiye geçer, bu kişinin hesabından çıkar. Personele <b>Personele yayınla</b> ile yansır.</p></div>';
}
function kisiDetay(k) {
  const E = sonuc.ekip, satir = (ad, v, ek) => '<div class="pa2-ak' + (ek || '') + '"><span>' + ad + '</span><b>' + v + '</b></div>';
  const bazVer = k.brutToplam + k.indirimEtkisi, oranKayip = P.r2(bazVer * (1 - Math.min(100, Math.max(0, Number(k.verimlilik) || 0)) / 100));
  const an = (() => { try { return P.anekdot(k, sonuc.ekip, Date.now()); } catch (_e) { return null; } })();
  let h = (an && an.yonetici ? '<div class="pa2-nabiz-s ' + an.ton + '" style="margin:0 0 8px"><span>' + (an.ton === 'iyi' ? '🌟' : an.ton === 'kotu' ? '🤔' : '💬') + '</span><div>' + esc(an.yonetici) + '</div></div>' : '') + '<div class="pa2-akis">' + satir('1. Satışlarından elde edilen', TL2(k.brutToplam - (k.ekstra || 0)))
    + (k.ekstra > 0 || k.ekstraKesinti > 0 ? satir('⭐ Özel ürün puanı' + (k.ekstraKesinti > 0 ? ' <small>· indirim nedeniyle ' + TL2(k.ekstraKesinti) + ' düştü</small>' : ''), TL2(k.ekstra), ' arti') : '')
    + satir('İndirim aşımından kaybedilen' + (E.golge ? ' <small>(gölge: uygulanmıyor)</small>' : ''), TL2(k.indirimEtkisi), k.indirimEtkisi < 0 ? ' eksi' : '')
    + satir('Verimlilik (' + PY(k.verimlilik) + ') kaybı', (oranKayip > Math.abs(k.verimlilikEtkisi) && k.verimlilikEtkisi < 0 ? '<s style="opacity:.5;font-weight:500">' + TL2(-oranKayip) + '</s> ' : '') + TL2(k.verimlilikEtkisi), k.verimlilikEtkisi < 0 ? ' eksi' : '')
    + (k.hedefBonus > 0 ? satir('🎯 Hedef bonusu', TL2(k.hedefBonus), ' arti') : '')
    + (k.onayKesinti ? satir('Hizmet kalitesi performansı ' + PY(Number(k.gorunumCarpani) * 100) + (k.gorunumNeden ? ' <small>· ' + esc(k.gorunumNeden) + '</small>' : ''), TL2(k.onayKesinti), k.onayKesinti < 0 ? ' eksi' : '') : '') + (k.kesin > 0 ? satir('✏️ Yönetici kesin primi', TL2(k.kesin)) : '')
    + satir('<b>Hak ediş</b>' + (E.golge ? ' <small>gölge: ' + TL2(k.golgeHakEdis) + '</small>' : ''), TL2(k.hakEdis), ' son') + '</div>'
    + gorunumKutusu(k) + '<div class="pa2-bolum k">Satışlar <small>· kişinin indirimi ' + PY(k.indirimOrani) + ' · ekip ' + PY(k.ekipIndirimOrani) + '</small></div>';
  const kl = k.kalemler.map(x => ({ x, d: x.d, sale: satisBul(x.saleNo), u: sorunlar(x, k) }));
  const acikMi = r => !r.d.duzeltme && !gorulduMu({ x: r.x, d: r.d, u: r.u }) && r.u.some(z => z[2] >= 2), onc = r => acikMi(r) ? 0 : r.d.duzeltme ? 1 : 2;
  kl.sort((a, b) => onc(a) - onc(b));   // V14.20: sorunlu (kontrol bekleyen) satışlar her zaman üstte, sonra düzeltilenler
  try { const bk = bekleyenIc('', k.email); if (bk && ksFiltre !== 'dz') h += '<div class="pa2-snust">' + bk + '</div>'; } catch (_e) { /* yoksay */ }
  h += kl.filter(r => ksFiltre === 'dz' ? r.d.duzeltme : ksFiltre === 'sn' ? (!r.d.duzeltme && r.u.some(z => z[2] >= 2)) : true).map(({ x, d, sale, u }) => { const dz = d.duzeltme, acik0 = acikMi({ x, d, u }), cls = dz ? ' dzl' : acik0 ? ' sn' : u.some(z => z[2] >= 2) ? ' gor' : '';
    return '<div class="pa2-mini' + cls + '"><div><b>' + esc(x.saleNo) + '</b><small>' + esc(musteriAd(sale) || '—') + ' · ' + new Date(x.t).toLocaleDateString('tr-TR') + '</small>'
      + (acik0 ? '<div class="pa2-snband"><span>🔴 KONTROL BEKLİYOR</span><b>Primi inceleyin: düzeltin ya da sorun yoksa onaylayın</b></div>' : (!dz && cls === ' gor' ? '<div class="pa2-gorband">✓ Kontrol edildi · sorun yok</div>' : ''))
      + (dz ? '<div class="pa2-dzband"><span>✎ PRİM DÜZELTİLDİ</span><b>' + esc(dz.neden || 'Neden yazılmadı') + '</b><small>' + esc(String(dz.u || '').split('@')[0]) + (dz.t ? ' · ' + new Date(dz.t).toLocaleDateString('tr-TR') : '') + '</small></div>' : '')
      + (x.devir ? '<div class="pa2-rozetler"><span class="pa2-devirr">👤 Devredildi · ilk satıcı ' + esc(x.devir.eski || '—') + '</span></div>' : '')
      + (u.length ? '<div class="pa2-rozetler">' + u.filter(z => !(dz && /düzelt/i.test(String(z[1] || z[2] || '')))).map(rozetHtml).join('') + '</div>' : '') + (kisiAcik === x.saleNo ? devirPaneli(x, sale, k) : '') + '</div>'
      + '<div class="pa2-sag"><b>' + TL(d.listeToplam) + ' → ' + TL(d.odenenToplam) + '</b><small>prim ' + (dz ? '<s>' + TL2(dz.once) + '</s> <em class="pa2-yeniprim">' + TL2(dz.prim) + '</em>' : TL2(d.brutPrim)) + '</small><button type="button" class="pa2-lnk" data-pa-dzgit="' + esc(x.saleNo) + '">' + (dz ? '✏️ Düzeltmeyi değiştir' : '✏️ Primi düzelt') + '</button><button type="button" class="pa2-lnk" data-pa-kisiac="' + esc(x.saleNo) + '">👤 Personeli değiştir</button></div></div>'; }).join('');
  return h;
}
let sonHesapT = 0;
async function hesapla() {
  const d = $('pa-hesapla'); if (d) { d.disabled = true; d.textContent = 'Hesaplanıyor…'; }
  try {
    const ad = aktifDonem(); hesapDonem = ad; if (ad) ay = ad.bas.slice(0, 7);
    sonKayitlar = await izinliCalistir(() => ayKayitlari(ay, ad ? P.donemBilgi(ay, ad) : null)); let ek = 0; bekleyenKayitlar = [];
    if (ayar().sevkiyatsizSay && !ad) { const dn = await izinliCalistir(() => ayDenetim(ay)); dn.filter(x => x.durum === 'sevkiyatsiz').forEach(x => { sonKayitlar.push({ sale: x.sale, damga: P.damgaGecerli(x.sale.prim), teslimT: Date.parse(x.sale.ts) }); ek++; }); }
    sonuc = sonucHesapla(); sonHesapT = Date.now(); dzAcik = ''; destekVeri = null; if (!kapSade) { try { await destekYukle(); } catch (_e) { /* */ } }
    mesaj = (sonKayitlar.length - ek) + ' teslim edilmiş satış okundu' + (ek ? ' + ' + ek + ' sevkiyatsız satış (satış tarihiyle)' : '') + '.';
  } catch (e) { hata = hataYaz('Hesap yapılamadı', e); sonuc = null; }
  yeniden();
}

// V12.3: Excel'e aktar — "Kişi özeti" + "Satır detayı" (1.xls ile aynı sütunlar → eski sistemle yan yana karşılaştırılır). Excel XML (.xls) olarak iner.

// V12.3c: GERÇEK .xlsx üretici (bağımlılıksız; ZIP "store"). Eski Excel-XML (.xls) bazı cihazlarda "bozuk" açılıyordu.
const XC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const xcrc = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = XC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const xtemiz = v => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const xkol = n => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
function xlsxBaytlar(sayfalar) {
  const enc = new TextEncoder(), dosyalar = [];
  const ekle = (ad, icerik) => dosyalar.push({ ad, veri: enc.encode(icerik) });
  const adlar = sayfalar.map((sf, i) => (String(sf.ad).replace(/[\\/?*\[\]:]/g, '-').replace(/^'+|'+$/g, '').slice(0, 31) || 'Sayfa' + (i + 1)));
  ekle('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sayfalar.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>');
  ekle('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  ekle('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + adlar.map((a, i) => '<sheet name="' + xtemiz(a).replace(/"/g, '&quot;') + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>');
  ekle('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sayfalar.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId' + (sayfalar.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  ekle('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F2937"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
  sayfalar.forEach((sf, si) => {
    const sat = sf.satirlar, genis = []; sat.forEach(r => r.forEach((v, c) => { genis[c] = Math.min(48, Math.max(genis[c] || 8, String(v == null ? '' : v).length + 2)); }));
    const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' + genis.map((g, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + g + '" customWidth="1"/>').join('') + '</cols><sheetData>'
      + sat.map((r, ri) => '<row r="' + (ri + 1) + '">' + r.map((v, c) => { const ref = xkol(c) + (ri + 1); if (v === '' || v == null) return ''; if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '"' + (ri ? (sf.tam && sf.tam.indexOf(c) >= 0 ? ' s="3"' : ' s="2"') : ' s="1"') + '><v>' + v + '</v></c>'; return '<c r="' + ref + '" t="inlineStr"' + (ri ? '' : ' s="1"') + '><is><t xml:space="preserve">' + xtemiz(v) + '</t></is></c>'; }).join('') + '</row>').join('') + '</sheetData>' + (sf.filtre && sat.length > 1 ? '<autoFilter ref="A1:' + xkol(Math.max(0, ...sat.map(r => r.length)) - 1) + sat.length + '"/>' : '') + '</worksheet>';
    ekle('xl/worksheets/sheet' + (si + 1) + '.xml', xml);
  });
  // ZIP (store)
  const parcalar = [], merkez = []; let ofs = 0;
  const u16 = n => [n & 255, (n >>> 8) & 255], u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
  dosyalar.forEach(f => {
    const ad = enc.encode(f.ad), crc = xcrc(f.veri), n = f.veri.length;
    const yerel = new Uint8Array([0x50, 0x4B, 3, 4, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(n), ...u32(n), ...u16(ad.length), 0, 0, ...ad]);
    parcalar.push(yerel, f.veri);
    merkez.push(new Uint8Array([0x50, 0x4B, 1, 2, 20, 0, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(n), ...u32(n), ...u16(ad.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(ofs), ...ad]));
    ofs += yerel.length + n;
  });
  const mb = merkez.reduce((t, m) => t + m.length, 0);
  const son = new Uint8Array([0x50, 0x4B, 5, 6, 0, 0, 0, 0, ...u16(dosyalar.length), ...u16(dosyalar.length), ...u32(mb), ...u32(ofs), 0, 0]);
  const tum = [...parcalar, ...merkez, son], boy = tum.reduce((t, p) => t + p.length, 0), out = new Uint8Array(boy); let o = 0; tum.forEach(p => { out.set(p, o); o += p.length; });
  return out;
}
function xlsxIndir(dosyaAdi, sayfalar) {
  const url = W.URL.createObjectURL(new W.Blob([xlsxBaytlar(sayfalar)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), a = document.createElement('a');
  a.href = url; a.download = dosyaAdi; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => W.URL.revokeObjectURL(url), 4000);
}
const gunTr = t => { const d = new Date(Number(t) + 3 * 3600000); return String(d.getUTCDate()).padStart(2, '0') + '.' + String(d.getUTCMonth() + 1).padStart(2, '0') + '.' + d.getUTCFullYear(); };
function mhsExcel() {
  if (!mhs || !mhs.sk) return;
  const K = [['Cari Ünvanı (Excel)', 'Personel (Excel)', 'Tarih', 'Stok Kodu', 'Excel gam', 'Excel kategori', 'Excel çarpan', 'Excel KDV\'siz', 'Excel PRİM', 'Sistem satış no', 'Sistem durumu', 'Sistemde satışı yapan', 'Sistem gam', 'Sistem kategori', 'Sistem oran %', 'Sistem KDV\'siz', 'Sistem PRİM', 'Fark (Sistem − Excel)', 'Not']];
  mhs.sk.satirlar.forEach(r => K.push([r.cari, r.personel, r.tarih, r.stok, r.gam, r.kategori, r.carpan == null ? '' : r.carpan, r.kdvsiz == null ? '' : r.kdvsiz, r.excelPrim == null ? '' : r.excelPrim, r.saleId, (DURUM[r.durum] || [r.durum || ''])[0], r.sistemKisi, r.sGam, r.sKategori, r.sOran == null ? '' : r.sOran, r.sKdvsiz == null ? '' : r.sKdvsiz, r.sPrim == null ? '' : r.sPrim, r.fark == null ? '' : r.fark, r.not]));
  const F = [['Sistem satış no', 'Satışı yapan', 'Müşteri', 'Stok Kodu', 'Gam', 'Kategori', 'Oran %', 'KDV\'siz', 'Sistem PRİM']];
  mhs.sk.fazla.forEach(r => F.push([r.saleId, r.kisi, r.musteri, r.kod, r.gam, r.kategori, r.oran, r.kdvsiz, r.prim]));
  xlsxIndir('prim-karsilastirma-' + ay + '.xlsx', [{ ad: 'Excel-Sistem satir', satirlar: K }, { ad: 'Sistemde var Excelde yok', satirlar: F }]);
  mesaj = '✓ Karşılaştırma Excel\'i indirildi (' + (K.length - 1) + ' Excel satırı, ' + (F.length - 1) + ' fazla sistem kalemi).'; yeniden();
}

function excelAktar() {
  if (!sonuc) return;
  const sat = {}; sonKayitlar.forEach(r => { sat[r.sale.id] = r.sale; });
  const ozet = [['Sıra', 'Personel', 'E-posta', 'Satış adedi', 'KDV\'siz satış', 'Hedef', 'Hedef %', 'Nitelikli %', 'Verimlilik', 'Ödenen oran %', 'Brüt prim', 'İndirim etkisi', 'Verimlilik etkisi', 'Hizmet kalitesi etkisi', 'Yönetici kesin primi', 'Hak ediş']];
  sonuc.kisiler.forEach(k => ozet.push([k.sira, k.ad, k.email, k.satisSayisi, k.kdvsiz, k.hedef || 0, P.r2(k.hedefYuzde), P.r2(k.nitelikliYuzde), P.r2(k.verimlilik), k.odemeOrani, k.brutToplam, k.indirimEtkisi, k.verimlilikEtkisi, k.onayKesinti, k.kesin || 0, k.hakEdis]));
  const det = [['Cari Ünvanı', 'Personel', 'Belge No', 'Tarih (teslim)', 'Stok Kodu', 'Ürün', 'Ürün Gamı', 'Kategori', 'Kategori Çarpanı', 'Miktar', 'KDV\'siz Br Fiyat', 'KDV\'li Toplam', 'Prim', 'Grup', 'Teslim durumu', 'Sayılma nedeni', 'Fatura kesen', 'Elle fiyat çekme (satış)', 'Yönetici prim düzeltmesi']];
  sonuc.kisiler.forEach(k => k.kalemler.forEach(x => { const s0 = sat[x.saleNo] || {}; x.d.kalemler.forEach(l => det.push([s0.custName || '', k.ad, x.saleNo, gunTr(x.t), l.kod, l.ad, l.gam, l.kategori || '', P.r2(l.oran / 100 * 1000) / 1000, 1, l.netKdvsiz, l.net, l.prim, l.grup === 'verimsiz' ? 'Verimsiz' : (l.tur === 'sigorta' ? 'Sigorta' : 'Nitelikli'), 'Teslim edildi', 'Bu ayın hesabında', s0.faturaKesen === 'samsung' ? 'Samsung' : '', x.d.fiyatCekme > 0 ? x.d.fiyatCekme : '', x.d.duzeltme ? 'Sistem ' + x.d.duzeltme.once + ' → ' + x.d.duzeltme.prim + ' (' + (x.d.duzeltme.mod === 'kesin' ? 'kesin' : 'brüt') + ') · ' + x.d.duzeltme.neden : ''])); }));
  (denetim || []).filter(x => x.durum !== 'sayilan').forEach(x => (x.damga.kalemler || []).forEach(l => det.push([x.sale.custName || '', x.sale.userAd || String(x.sale.user || '').split('@')[0], x.sale.id, gunTr(Date.parse(x.sale.ts)), l.kod, l.ad, l.gam, l.kategori || '', P.r2(l.oran / 100 * 1000) / 1000, 1, l.netKdvsiz, l.net, l.prim, l.grup === 'verimsiz' ? 'Verimsiz' : 'Nitelikli', (DURUM[x.durum] || [x.durum])[0], (DURUM[x.durum] || ['', ''])[1] + ' (prime girmedi; tarih = satış tarihi)', x.sale.faturaKesen === 'samsung' ? 'Samsung' : ''])));
  xlsxIndir('prim-' + (sonuc.ekip.donem && !sonuc.ekip.donem.tamAy ? sonuc.ekip.donem.bas + '_' + sonuc.ekip.donem.bit : ay) + '.xlsx', [{ ad: 'Kisi ozeti', satirlar: ozet }, { ad: 'Satir detayi', satirlar: det }]);
  mesaj = '✓ Excel indirildi (' + (det.length - 1) + ' satır' + (denetim ? '' : '; sayılmayan satırlar için önce "Seçili ayı denetle"yi çalıştırın') + ').'; yeniden();
}
async function bekleyenleriTopla() {   // teslim edilmemiş satışlar (bu ay + geçen ay açılanlar): personele "bekleyen puan" için
  if (ay !== P.ayStr(Date.now())) return [];
  const [y, m] = ay.split('-').map(Number), onceki = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7), gor = new Set(), l = [];
  [...(await ayDenetim(ay)), ...(await ayDenetim(onceki))].forEach(x => { if (x.durum === 'bekleyen' && !gor.has(x.sale.id)) { gor.add(x.sale.id); l.push({ sale: x.sale, damga: P.damgaGecerli(x.sale.prim) }); } });
  return l;
}
// Özet belgelerini yazar (onaysız çekirdek). kesin=true → "kesinleşti" işareti; değilse "geçici".
// ═══ V12.53: YAYIN FARKI — hesap ile personele yayınlanan arasında fark var mı? ═══
function yayinFark() {
  const K = yayinDurum || {};
  if (!sonuc || !sonuc.ekip || (sonuc.ekip.donem && sonuc.ekip.donem.tamAy === false)) return null;
  if (!Array.isArray(K.imza) || K.imzaAy !== ay) return { d: 'yok' };
  const eski = new Map(K.imza.map(x => [x.e, x])), liste = []; let yeniTeslim = 0, topFark = 0;
  for (const k of sonuc.kisiler) {
    const e = eski.get(k.email), h = Math.round((Number(k.hakEdis) || 0) * 100) / 100, sy = Number(k.satisSayisi) || 0;
    if (!e) { if (h > 0 || sy > 0) { liste.push({ ad: k.ad, eski: 0, yeni: h, yeniKisi: true }); topFark += h; yeniTeslim += sy; } continue; }
    if (Math.abs(h - e.h) >= 1 || sy !== e.s) { liste.push({ ad: k.ad, eski: e.h, yeni: h }); topFark += h - e.h; if (sy > e.s) yeniTeslim += sy - e.s; }
  }
  return liste.length ? { d: 'fark', liste: liste.sort((a, b) => Math.abs(b.yeni - b.eski) - Math.abs(a.yeni - a.eski)), yeniTeslim, topFark } : { d: 'ayni' };
}
function farkCssEkle() {
  if (document.getElementById('pa-fark-css')) return;
  const st = document.createElement('style'); st.id = 'pa-fark-css';
  st.textContent = '.pa-fark{margin-top:10px;border-radius:16px;padding:12px 14px;display:flex;gap:12px;align-items:flex-start;border:1px solid rgba(255,255,255,.12);backdrop-filter:blur(6px)}'
    + '.pa-fark.ok{background:linear-gradient(135deg,rgba(16,185,129,.22),rgba(16,185,129,.07));border-color:rgba(16,185,129,.45)}'
    + '.pa-fark.fark{background:linear-gradient(135deg,rgba(245,158,11,.28),rgba(244,63,94,.12));border-color:rgba(245,158,11,.6)}'
    + '.pa-fark.yok{background:rgba(255,255,255,.06)}'
    + '.pa-fark-i{flex:0 0 38px;height:38px;border-radius:12px;display:grid;place-items:center;font-size:20px;background:rgba(255,255,255,.12)}'
    + '.pa-fark-b{font-weight:800;font-size:15px;line-height:1.25}.pa-fark-a{font-size:12.5px;opacity:.82;margin-top:2px;line-height:1.4}'
    + '.pa-fark details{margin-top:8px}.pa-fark summary{cursor:pointer;font-size:12.5px;font-weight:700;color:#fbbf24;list-style:none}.pa-fark summary::-webkit-details-marker{display:none}'
    + '.pa-fark-l{display:grid;grid-template-columns:1fr auto auto;gap:4px 12px;margin-top:8px;font-size:13px;align-items:center}'
    + '.pa-fark-l .ad{font-weight:600}.pa-fark-l .de{opacity:.75;font-variant-numeric:tabular-nums}.pa-fark-l .dk{font-weight:800;font-variant-numeric:tabular-nums}'
    + '.pa-fark-l .dk.art{color:#34d399}.pa-fark-l .dk.az{color:#fb7185}'
    + '@keyframes paNab{0%,100%{box-shadow:0 0 0 0 rgba(225,29,72,.55)}50%{box-shadow:0 0 0 8px rgba(225,29,72,0)}}.pa2-btn.nabiz{animation:paNab 1.8s infinite}';
  document.head.appendChild(st);
}
function yayinFarkHtml() {
  const F = yayinFark(); if (!F) return '';
  farkCssEkle();
  const K = yayinDurum || {}, f = t => new Date(Number(t)).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  if (F.d === 'yok') return '<div class="pa-fark yok"><div class="pa-fark-i">ℹ️</div><div><div class="pa-fark-b">Karşılaştırma için bir kez yayınlayın</div><div class="pa-fark-a">Yayın yapıldıktan sonra burada "fark var / yok" görünür.</div></div></div>';
  if (F.d === 'ayni') return '<div class="pa-fark ok"><div class="pa-fark-i">✅</div><div><div class="pa-fark-b">Personel ekranı güncel</div><div class="pa-fark-a">Hesap, ' + esc(f(K.t || K.imzaT || Date.now())) + ' yayınıyla birebir aynı. Yeni yayına gerek yok.</div></div></div>';
  const n = F.liste.length, tf = Math.round(F.topFark);
  return '<div class="pa-fark fark"><div class="pa-fark-i">⚠️</div><div style="flex:1;min-width:0"><div class="pa-fark-b">' + n + ' kişide fark var · yeniden yayınlayın</div>'
    + '<div class="pa-fark-a">' + (F.yeniTeslim ? F.yeniTeslim + ' yeni teslim · ' : '') + 'toplam hak ediş ' + (tf >= 0 ? '+' : '−') + TL(Math.abs(tf)) + '</div>'
    + '<details><summary>Kimlerde? ▾</summary><div class="pa-fark-l">' + F.liste.slice(0, 15).map(x => { const d = x.yeni - x.eski; return '<span class="ad">' + esc(x.ad) + (x.yeniKisi ? ' <small>(yeni)</small>' : '') + '</span><span class="de">' + TL(x.eski) + ' → ' + TL(x.yeni) + '</span><span class="dk ' + (d >= 0 ? 'art' : 'az') + '">' + (d >= 0 ? '+' : '−') + TL(Math.abs(d)) + '</span>'; }).join('') + '</div></details></div></div>';
}

function yayinRozetHtml() {
  const K = yayinDurum || {}, kes = K.kesin && K.kesin[ay];
  if (!K.t && !kes && !otoHata && !otoDurum) return '';
  const f = t => new Date(Number(t)).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return '<div class="pa2-hero-a" style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">'
    + (kes ? '<span style="padding:4px 10px;border-radius:999px;background:#14161C;color:#E6C77A;font-weight:700">🔒 ' + esc(P.ayAdi(ay)) + ' kesinleşti · ' + esc(f(kes)) + '</span>' : '')
    + (otoHata ? '<span style="padding:4px 10px;border-radius:999px;background:#7a1f1f;color:#fff">⚠️ Otomatik yayın hatası: ' + esc(otoHata) + '</span>' : '')
    + (otoDurum ? '<span style="padding:4px 10px;border-radius:999px;background:rgba(255,255,255,.08);opacity:.85">🤖 Otomatik: ' + esc(otoDurum) + '</span>' : '')
    + (K.t ? '<span style="padding:4px 10px;border-radius:999px;background:rgba(255,255,255,.12)">📣 Son yayın: ' + esc(f(K.t)) + (K.oto ? ' · otomatik' : ' · elle') + (K.n ? ' · ' + K.n + ' kişi' + (K.dn ? ' + ' + K.dn + ' destek' : '') : '') + (K.ay ? ' · ' + esc(P.ayAdi(K.ay)) : '') + '</span>' : '') + '</div>';
}
async function ozetYaz(kesin) {
  const b = kopru(); yenidenHesapla();
  const simdi = Date.now(), liste = sonuc.kisiler, isaret = kesin ? { kesinlesti: true, kesinT: simdi } : { kesinlesti: false };
  for (let i = 0; i < liste.length; i += 400) { const bt = b.writeBatch(b.db); liste.slice(i, i + 400).forEach(k => bt.set(b.doc(b.db, 'primOzet', P.ozetDocId(ay, k.email)), { ...kopya(P.kisiOzeti(sonuc, k, simdi, ayar())), ...isaret })); await bt.commit(); }
  let dN = 0, dHata = '';
  if (ayar().destek && ayar().destek.aktif) { try { await destekYukle(); const dl = destekHesap(), bt = b.writeBatch(b.db); dl.forEach(x => bt.set(b.doc(b.db, 'primOzet', P.ozetDocId(ay, x.email)), { ...kopya(P.destekOzeti(x, ay, simdi, ayar())), ...isaret })); if (dl.length) await bt.commit(); dN = dl.length; } catch (e3) { dHata = 'Destek özeti yazılamadı (' + (e3 && e3.message) + '). '; } }
  try { await b.setDoc(b.doc(b.db, 'meta', 'yildizlar'), JSON.parse(JSON.stringify(P.yildizlar(sonuc, simdi)))); } catch (_e) { console.warn('yıldızlar yazılamadı:', _e && _e.message); }   // V12.46: takdir — hata yayını ASLA bozmaz
  const imza = liste.map(k => ({ e: k.email, a: String(k.ad || '').slice(0, 30), h: Math.round((Number(k.hakEdis) || 0) * 100) / 100, s: Number(k.satisSayisi) || 0 }));   // V12.53: yayın imzası (fark göstergesi için)
  return { n: liste.length, dN, dHata, simdi, imza };
}
async function kilitOku() { const b = kopru(); try { const sn = await b.getDoc(b.doc(b.db, 'meta', 'yayinKilit')); yayinDurum = sn.exists() ? sn.data() : {}; } catch (_e) { yayinDurum = yayinDurum || {}; } return yayinDurum; }
async function kilitYaz(ekle) { const b = kopru(), K = await kilitOku(); const yeni = { ...K, ...ekle, kesin: { ...(K.kesin || {}), ...((ekle && ekle.kesin) || {}) } }; await b.setDoc(b.doc(b.db, 'meta', 'yayinKilit'), yeni); yayinDurum = yeni; }
let yayinDurum = null, otoCalisiyor = false, otoHata = '', otoDeneme = 0, otoDurum = '';   // V12.53: otoDurum = son denemenin sonucu (neden yayınlanmadı?)
const otoSaat = () => new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
// V12.39: 13:30'dan sonra yönetici girişinde, günde bir kez otomatik (geçici) yayın. Ay kesinleştirilmişse dokunmaz.
async function otoYayin() {
  try {
    if (!yonetici()) { otoDurum = 'yönetici değil'; return; }
    if (kapSade || otoCalisiyor) { otoDurum = otoCalisiyor ? 'çalışıyor…' : 'kapanış raporu açık'; return; }
    if (otoDeneme && Date.now() - otoDeneme < 30 * 60000) { otoDurum = 'hata sonrası bekleme (30 dk)'; return; }   // hata sonrası 30 dk bekle
    const simdi = Date.now(), gun = P.gunStr(simdi), trd = new Date(simdi + 3 * 3600000);
    if (trd.getUTCHours() * 60 + trd.getUTCMinutes() < 13 * 60 + 30) { otoDurum = otoSaat() + ' · saat 13:30 öncesi'; return; }
    if (lsGet('prim-oto-gun') === gun) { otoDurum = otoSaat() + ' · bu cihazda bugün zaten denendi'; return; }
    otoCalisiyor = true; otoDurum = otoSaat() + ' · çalışıyor…';
    await oturumHazirla();   // V12.104: açılışta jeton hazır olmadan okuma yapılmasın
    const K = await kilitOku(), ayX = P.ayStr(simdi);
    if (Number(K.t) >= Date.parse(gun + 'T13:30:00+03:00')) { lsSet('prim-oto-gun', gun); otoDurum = otoSaat() + ' · 13:30 sonrası zaten yayınlanmış'; return; }
    if (K.kesin && K.kesin[ayX]) { lsSet('prim-oto-gun', gun); otoDurum = otoSaat() + ' · ay kesinleştirilmiş'; return; }
    await ayarYukle(false); if (!hedeflerYuklendi) await hedefleriYukle(); await kisileriYukle();
    ay = ayX; ozelAcik = false; otoHesap = true;
    await hesapla();   // elle "Hesapla" ile aynı yol (sevkiyatsız satışlar, destek dahil) — farklı rakam çıkmasın
    if (!sonuc) throw new Error(hata || 'hesap yapılamadı');
    try { bekleyenKayitlar = await bekleyenleriTopla(); } catch (_e) { bekleyenKayitlar = []; }
    sonuc = sonucHesapla();
    const r = await ozetYaz(false);
    await kilitYaz({ t: r.simdi, n: r.n, dn: r.dN, ay: ay, by: (kullanici() || {}).Email || '', oto: true, imza: r.imza, imzaAy: ay });
    lsSet('prim-oto-gun', gun); otoHata = ''; otoDurum = otoSaat() + ' · otomatik yayınlandı'; try { yayinDurum = null; await kilitOku(); } catch (_e) { /* yoksay */ }
    try { if (typeof W.showToast === 'function') W.showToast('📣 Skorlar otomatik güncellendi (' + r.n + ' kişi · geçici)', 'success'); } catch (_e) { /* yoksay */ }
  } catch (e) { console.warn('otomatik yayın:', e && e.message); otoHata = String((e && e.message) || e).slice(0, 200); otoDeneme = izinHatasi(e) ? Date.now() - 25 * 60000 : Date.now(); otoDurum = otoSaat() + ' · hata'; }   // V12.104: izin hatasında 5 dk sonra tekrar dener
  finally { otoCalisiyor = false; }
}
async function yayinla(kesin) {
  if (!sonuc) return;
  if (sonuc.ekip.donem && sonuc.ekip.donem.tamAy === false) { hata = 'Özel aralık personele yayınlanmaz. "✕ Tam ay"a dönüp yeniden hesaplayın.'; return yeniden(); }
  sigHesapla(); const kirm = sigListe.filter(x => x.s === 'k');
  if (kirm.length && !(await onay('⚠️ Yayınlamadan önce ' + kirm.length + ' kırmızı uyarı var:\n\n' + kirm.slice(0, 5).map(x => '• ' + (x.b ? x.b + ': ' : '') + x.m).join('\n') + (kirm.length > 5 ? '\n… ve ' + (kirm.length - 5) + ' uyarı daha' : '') + '\n\nYine de personele yayınlansın mı?'))) return;
  if (!(await onay(kesin ? '🔒 ' + P.ayAdi(ay) + ' KESİNLEŞTİRİLSİN mi?\n\nPersonel bu ayın skorunu "Kesinleşti" olarak görür. Bu ay için otomatik yayın durur. Sonradan değişiklik gerekirse "Personele yayınla" ile yeniden yayınlayabilirsiniz (kesinleşti işareti kalkar).' : 'Personele yayınlansın mı?\n\n' + sonuc.kisiler.length + ' kişinin ' + P.ayAdi(ay) + ' skor özeti yazılır (puan olarak; "geçici" işaretli). Kişi yalnız kendi özetini görür.' + (ay === P.ayStr(Date.now()) ? '\nTeslim bekleyen satışlar "bekleyen puan" olarak eklenir (ek okuma yapılır).' : '') + (ayar().golge ? '\n(Gölge mod: indirim kesintisi uygulanmıyor.)' : '')))) return;
  try {
    try { bekleyenKayitlar = await bekleyenleriTopla(); } catch (e2) { bekleyenKayitlar = []; mesaj = 'Bekleyen satışlar okunamadı (' + (e2 && e2.message) + '); özet bekleyen puan olmadan yazıldı. '; }
    const r = await ozetYaz(!!kesin);
    try { await kilitYaz(kesin ? { kesin: { [ay]: r.simdi }, imza: r.imza, imzaAy: ay } : (ay === P.ayStr(Date.now()) ? { t: r.simdi, n: r.n, dn: r.dN, ay: ay, by: (kullanici() || {}).Email || '', oto: false, kesin: { [ay]: null }, imza: r.imza, imzaAy: ay } : { imza: r.imza, imzaAy: ay })); } catch (_e) { /* kilit yazılamadı: yayın yine de tamam */ }
    mesaj += r.dHata + '✓ ' + r.n + ' kişinin özeti ' + (kesin ? 'KESİNLEŞTİRİLDİ 🔒' : 'yayınlandı (geçici)') + (r.dN ? ' + ' + r.dN + ' destek' : '') + (bekleyenKayitlar.length ? ' (' + bekleyenKayitlar.length + ' bekleyen satış dahil)' : '') + '.';
  } catch (e) { hata = 'Yayınlanamadı: ' + (e && e.message) + (/permission/i.test(String(e && e.message)) ? ' — Firestore kuralları (Aşama H) yayınlanmamış olabilir.' : ''); }
  yeniden();
}
const onay = m => (typeof W.ayConfirm === 'function' ? W.ayConfirm(m) : Promise.resolve(confirm(m)));

// ═══ KAPANIŞ ═══
let kapRapor = null;
// V12.3: TEK KAYNAK — satış noktaları + mağaza harfi + marka ayrımı. Eski kayıtlarda (noktaKaynak yok) sevkiyat noktaları ve eski harfler gösterilir, kaydedince buraya taşınır.
function noktaListesi() {
  const A = ayar(), l = kopya(A.noktalar);
  if (A.noktaKaynak !== 'prim') { try { (W.Sevkiyat && W.Sevkiyat.noktalar ? W.Sevkiyat.noktalar() : []).forEach(ad => { if (!l.some(n => P.norm(n.ad) === P.norm(ad))) l.push({ ad }); }); } catch (_e) { /* yoksay */ } }
  const eski = W._magazaHarfleri || {}; l.forEach(n => { if (!n.harf && eski[n.ad]) n.harf = eski[n.ad]; });
  return l;
}
function noktaKartHtml() {
  const A = ayar(), L = noktaTaslak || noktaListesi();
  let h = '<div class="pa-kart"><h4>Satış / kapanış noktaları (mağaza listesi)</h4><p class="pa-not">Mağaza açılır/kapanırsa buradan ekleyin veya çıkarın; <b>satış formu, sevkiyat ve satış numarası</b> bu listeyi kullanır. <b>Harf</b>: satış numarasının 4. harfi (her noktaya farklı). "Marka ayrımı" olan noktada satış kalemleri markaya göre bölünür (örn. NF mağazasında Samsung → S-NF, Vestel → V-NF).</p>';
  h += L.map((n, i) => '<div class="pa-sat" style="grid-template-columns:70px 44px 1fr auto"><b>' + esc(n.ad) + '</b><input class="pa-giris" style="text-align:center;text-transform:uppercase" maxlength="1" data-pa-nokta-harf="' + i + '" placeholder="Harf" value="' + esc(n.harf || '') + '"><input class="pa-giris" data-pa-nokta-ayir="' + i + '" placeholder="Marka ayrımı (boş bırakılabilir): S-NF=Samsung, V-NF=Vestel" value="' + esc((n.ayir || []).map(x => x.ad + '=' + (x.markalar || []).join('|')).join(', ')) + '"><button type="button" class="pa-btn gri" style="padding:4px 9px" data-pa-nokta-sil="' + i + '">✕</button></div>').join('');
  noktaTaslak = L;
  h += '<div class="pa-sat" style="grid-template-columns:1fr auto auto"><input class="pa-giris" id="pa-nokta-yeni" placeholder="Yeni nokta adı (örn. AV)"><button type="button" class="pa-btn" id="pa-nokta-ekle">＋ Ekle</button><button type="button" class="pa-btn kirmizi" id="pa-nokta-kaydet">Kaydet</button></div></div>';
  return h;
}
// ═══════════════════════════════════════════════════════════════
//  V12.104 — MUTABAKAT: diğer programın (kasa/banka/stok) satış raporu ↔ PWA satışları
//   Anahtar : SERİ NUMARASI (seriKullanim kilidi → satış no → satır). İsim/kod farklı olsa da aynı fiziksel ürün eşleşir.
//   Yedek   : seri yoksa/bulunamazsa ürün kodu + tutar + tarih (±3 gün) → "zayıf eşleşme" (seri PWA'ya girilmemiş olabilir)
//   Samsung : Samsung'a faturalı satışta (faturaKesen = samsung / cari Samsung) fiyat farkı HATA sayılmaz; seri+ürün+tarih yine denetlenir
//   Ters yön: PWA'da teslim edilmiş ama raporda olmayan seriler listelenir
// ═══════════════════════════════════════════════════════════════
let mutSatirlar = null, mutDosyaAd = '', mutSonuc = null, mutFiltre = 'hepsi', mutCalisiyor = false, mutTol = 1, mutSamsung = true, mutToplu = false;
const mAd = s => String(s == null ? '' : s).toLocaleLowerCase('tr').replace(/[^a-z0-9ğüşıöç]/g, '');
const mSeri = s => String(s == null ? '' : s).trim().replace(/^'+/, '').replace(/\s+/g, '').toUpperCase();
const mKodAnahtar = kod => { const x = String(kod == null ? '' : kod).trim(); if (x.includes('✦')) return x; if (x.slice(0, 2).toUpperCase() === 'SM') return x.slice(0, 7) + '✦' + x.slice(10, 11); return x.slice(0, 9); };   // sevkiyat-veri.js kodAnahtar ile aynı kural
const mKodEs = (a, b) => { const x = String(a == null ? '' : a).trim(), y = String(b == null ? '' : b).trim(); return !!x && !!y && (x === y || mKodAnahtar(x) === mKodAnahtar(y)); };
function mSayi(v) {
  if (typeof v === 'number') return v;
  let s = String(v == null ? '' : v).trim().replace(/[^\d.,-]/g, ''); if (!s) return 0;
  if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  else if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else if (s.includes(',')) s = s.replace(',', '.');
  return Number(s) || 0;
}
function mTarih(v) {   // → 'YYYY-MM-DD' | ''
  const s = String(v == null ? '' : v).trim(); if (!s) return '';
  let m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/); if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + '-' + m[2] + '-' + m[3];
  if (/^\d{5}(\.\d+)?$/.test(s)) { const d = new Date(Math.round((Number(s) - 25569) * 86400000)); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); }
  return '';
}
// ── dosya okuma: Excel XML (.xls) · .xlsx · .csv → satır dizileri ──
function mUzunSayi(tx) { return /^-?\d+$/.test(String(tx).trim()) && String(tx).replace('-', '').trim().length > 15; }   // seri gibi 15+ haneli sayılar metin kalır (hassasiyet kaybolmasın)
function mXmlSatirlar(txt) {
  const d = new W.DOMParser().parseFromString(txt, 'text/xml'), NS = 'urn:schemas-microsoft-com:office:spreadsheet', ws = d.querySelector('Worksheet'), out = [];
  if (!ws) throw new Error('Excel XML sayfası bulunamadı');
  ws.querySelectorAll('Row').forEach(r => {
    const h = []; r.querySelectorAll(':scope > Cell').forEach(c => {
      const ix = c.getAttributeNS(NS, 'Index') || c.getAttribute('ss:Index'); if (ix) while (h.length < Number(ix) - 1) h.push('');
      const dd = c.querySelector('Data'); const ty = dd && (dd.getAttributeNS(NS, 'Type') || dd.getAttribute('ss:Type')); const tx = dd ? dd.textContent : '';
      h.push(ty === 'Number' && !mUzunSayi(tx) ? Number(tx) : tx);
    }); out.push(h);
  });
  return out;
}
function mCsvSatirlar(txt) {
  const ay = (txt.split('\n')[0].match(/;/g) || []).length >= (txt.split('\n')[0].match(/,/g) || []).length ? ';' : ',', out = []; let h = [], c = '', q = false;
  for (let i = 0; i < txt.length; i++) { const k = txt[i];
    if (q) { if (k === '"') { if (txt[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += k; }
    else if (k === '"') q = true; else if (k === ay) { h.push(c); c = ''; } else if (k === '\n') { h.push(c.replace(/\r$/, '')); out.push(h); h = []; c = ''; } else c += k; }
  if (c || h.length) { h.push(c.replace(/\r$/, '')); out.push(h); }
  return out;
}
async function mZip(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf); let e = u8.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('xlsx okunamadı'); const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const dosya = {};
  for (let i = 0; i < n && dv.getUint32(p, true) === 0x02014b50; i++) { const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true); dosya[new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl))] = { y: dv.getUint16(p + 10, true), c: dv.getUint32(p + 20, true), o: dv.getUint32(p + 42, true) }; p += 46 + nl + el + cl; }
  return async ad => { const f = dosya[ad]; if (!f) return null; const bas = f.o + 30 + dv.getUint16(f.o + 26, true) + dv.getUint16(f.o + 28, true), ham = u8.subarray(bas, bas + f.c);
    if (f.y === 0) return new TextDecoder().decode(ham); const ds = new W.DecompressionStream('deflate-raw'), w = ds.writable.getWriter(); w.write(ham); w.close(); return new TextDecoder().decode(await new Response(ds.readable).arrayBuffer()); };
}
async function mXlsxSatirlar(buf) {
  const oku = await mZip(buf), dp = new W.DOMParser(), ss = [];
  const sst = await oku('xl/sharedStrings.xml'); if (sst) dp.parseFromString(sst, 'text/xml').querySelectorAll('si').forEach(si => ss.push(Array.from(si.querySelectorAll('t')).map(t => t.textContent).join('')));
  let sh = null; for (let i = 1; i <= 9 && !sh; i++) sh = await oku('xl/worksheets/sheet' + i + '.xml'); if (!sh) throw new Error('xlsx sayfası bulunamadı');
  const out = []; dp.parseFromString(sh, 'text/xml').querySelectorAll('row').forEach(r => { const h = [];
    r.querySelectorAll('c').forEach(c => { const rf = (c.getAttribute('r') || '').replace(/\d+/g, ''); let ix = 0; for (const ch of rf) ix = ix * 26 + (ch.charCodeAt(0) - 64); while (h.length < ix - 1) h.push('');
      const t = c.getAttribute('t'), v = c.querySelector('v'), is = c.querySelector('is');
      h.push(t === 's' ? (ss[Number(v && v.textContent)] || '') : t === 'inlineStr' ? (is ? is.textContent : '') : t === 'str' ? (v ? v.textContent : '') : (v ? (isNaN(Number(v.textContent)) || mUzunSayi(v.textContent) ? v.textContent : Number(v.textContent)) : '')); });
    out.push(h); });
  return out;
}
async function mDosyaOku(f) {
  const ad = String(f.name || '').toLowerCase(), buf = await f.arrayBuffer(), u8 = new Uint8Array(buf);
  if (u8[0] === 0x50 && u8[1] === 0x4B) return mXlsxSatirlar(buf);
  if (u8[0] === 0xD0 && u8[1] === 0xCF) throw new Error('Eski ikili .xls biçimi okunamadı. Dosyayı Excel\'de "Farklı kaydet → .xlsx" yapıp yükleyin.');
  const txt = new TextDecoder('utf-8').decode(u8).replace(/^\uFEFF/, '');
  return /<\?xml|<Workbook/i.test(txt.slice(0, 400)) && !ad.endsWith('.csv') ? mXmlSatirlar(txt) : mCsvSatirlar(txt);
}
function mRaporCoz(rows) {
  const KEY = { cari: /cari|ünvan|unvan|müşteri|musteri/, belge: /belge/, tarih: /tarih/, seri: /seri/, kod: /stok.?kod|ürün.?kod|urun.?kod|^kod$/, adet: /miktar|adet/, toplam: /toplam|tutar/, personel: /personel|satıcı|satici|plasiyer|danışman|danisman/ };
  let hi = -1, harita = {};
  for (let i = 0; i < Math.min(rows.length, 30); i++) { const h = {}; rows[i].forEach((c, j) => { const a = mAd(c); Object.keys(KEY).forEach(k => { if (h[k] == null && a && KEY[k].test(a)) h[k] = j; }); }); if (['seri', 'kod', 'toplam'].filter(k => h[k] != null).length >= 2) { hi = i; harita = h; break; } }
  if (hi < 0) throw new Error('Sütun başlıkları bulunamadı. Gerekli sütunlar: Seri No, Stok Kodu, Toplam (ve tercihen Cari Ünvanı, Tarih, Belge No, Miktar).');
  const veri = rows.slice(hi + 1).filter(r => r.some(c => String(c == null ? '' : c).trim()));
  if (harita.personel == null) {   // başlıksız personel sütunu: eşlenmemiş ilk "harfli" sütun
    const kul = new Set(Object.values(harita)); let enIyi = -1, say = 0;
    for (let j = 0; j < Math.max(...veri.slice(0, 30).map(r => r.length), 0); j++) { if (kul.has(j)) continue; const n = veri.slice(0, 30).filter(r => /[A-Za-zÇĞİÖŞÜçğıöşü]{3,}/.test(String(r[j] == null ? '' : r[j])) && isNaN(Number(r[j]))).length; if (n > say) { say = n; enIyi = j; } }
    if (enIyi >= 0 && say >= Math.min(3, veri.length)) harita.personel = enIyi;
  }
  const g = (r, k) => harita[k] == null ? '' : r[harita[k]];
  return veri.map((r, i) => ({ satir: hi + 2 + i, cari: String(g(r, 'cari') || '').trim(), belge: String(g(r, 'belge') || '').trim(), tarih: mTarih(g(r, 'tarih')), seri: mSeri(g(r, 'seri')), kod: String(g(r, 'kod') || '').trim(), adet: mSayi(g(r, 'adet')) || 1, toplam: mSayi(g(r, 'toplam')), personel: String(g(r, 'personel') || '').trim() }))
    .filter(r => r.seri || r.kod || r.toplam);
}
// ── karşılaştırma ──
async function mutSeriBul(seriler) {
  const b = kopru(), out = new Map(), liste = Array.from(seriler);
  const oku = async l => { const k = []; let se = null; for (let i = 0; i < l.length; i += 20) await Promise.all(l.slice(i, i + 20).map(async s => { try { const sn = await b.getDoc(b.doc(b.db, 'seriKullanim', encodeURIComponent(s))); if (sn.exists()) out.set(s, sn.data()); } catch (e) { se = e; k.push(s); } })); return { k, se }; };
  let r = await oku(liste); if (r.k.length) { await oturumHazirla(); r = await oku(r.k); }
  if (r.k.length) { const e = new Error(r.k.length + ' seri kaydı okunamadı: ' + (r.se && r.se.message)); e.adim = 'seri kayıtları'; e.code = r.se && r.se.code; throw e; }
  return out;
}
const mGunBas = g => Date.parse(g + 'T00:00:00+03:00');
function mKalem(sale, n) { const fk = sale && sale.fiyat && sale.fiyat.kalemler; return (fk && (fk[n] || fk[String(n)])) || (sale && sale.urunler && sale.urunler[n]) || null; }
const mSira = { yok: 0, iptal: 1, urun: 2, tutar: 3, zayif: 4, samsung: 5, tamam: 6 };
function mIsim(a) { return String(a || '').toLocaleUpperCase('tr-TR').replace(/İ/g, 'I').replace(/Ş/g, 'S').replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ö/g, 'O').replace(/Ç/g, 'C').replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(x => x.length > 1).join(' '); }
function mIsimEs(a, b) { if (!a || !b) return false; if (a === b) return true; const A = a.split(' '), B = b.split(' '), ort = A.filter(x => B.includes(x)).length; return ort >= 2 && ort >= Math.min(A.length, B.length) * 0.66 || (Math.min(A.length, B.length) === 1 && ort === 1 && Math.max(A.length, B.length) <= 2); }
// V12.107: "son hâl" karşılaştırma — sevkiyatta değişen ürün + pazarlık sonrası net (prim.kalemler) esas alınır
function mSvkKalem(sv, n) { const k = sv && sv.kalemler; return k ? (k[n] || k[String(n)] || null) : null; }
function mSatirNet(s, n) {
  const k = mKalem(s, n), pl = s && s.prim && Array.isArray(s.prim.kalemler) ? s.prim.kalemler : [];
  const pk = pl[n] && (!k || !pl[n].kod || mKodEs(pl[n].kod, k.kod)) ? pl[n] : (k ? pl.find(x => x && x.kod && mKodEs(x.kod, k.kod)) : null);
  const ham = k ? Number(k.net) : null, son = pk && pk.net != null && isFinite(Number(pk.net)) ? Number(pk.net) : ham;
  return { ham, son, adet: k ? Number(k.adet) || 1 : 1 };
}
function mPwaToplam(s, satirlar) {   // sigortasız / sigortalı, pazarlık sonrası / pazarlıksız
  const ks = s && s.fiyat && s.fiyat.kalemler || [], r = { sonS: 0, sonSG: 0, hamS: 0, hamSG: 0 };
  ks.forEach((k, i) => { const nt = mSatirNet(s, i), ad = nt.adet, carp = ad > 1 && satirlar.some(o => o.bizKod && mKodEs(o.bizKod, k.kod) && Math.abs(o.toplam - (nt.son || 0) * ad) < Math.abs(o.toplam - (nt.son || 0))) ? ad : 1, sig = /^SIG-/i.test(String(k.kod || ''));
    const a = (nt.son || 0) * carp, b = (nt.ham || 0) * carp; r.sonSG += a; r.hamSG += b; if (!sig) { r.sonS += a; r.hamS += b; } });
  Object.keys(r).forEach(x => { r[x] = Math.round(r[x] * 100) / 100; }); return r;
}
async function mutKarsilastir(satirlar, tol, samsungHata, toplu) {
  const seriler = new Set(satirlar.filter(r => r.seri).map(r => r.seri)), bulunan = await mutSeriBul(seriler);
  const idler = Array.from(new Set(Array.from(bulunan.values()).map(x => x.saleNo).filter(Boolean)));
  const satislar = await izinliCalistir(() => satisGetir(idler)), saleMap = new Map(satislar.map(s => [s.id, s]));
  await svkGetir(idler);
  const aday = new Map(); satislar.forEach(x => aday.set(x.id, x));
  const tarihler = satirlar.map(r => r.tarih).filter(Boolean).sort(), t0 = tarihler[0], t1 = tarihler[tarihler.length - 1];
  const kullanilan = new Set();   // zayıf eşleşmede aynı kalem iki kez kullanılmasın
  const sonuc = satirlar.map(r => {
    const o = { ...r, durum: 'yok', notlar: [], saleNo: '', bizAd: '', bizKod: '', bizTutar: null, fark: null, eslesme: '', samsung: /samsung\s*electronics/i.test(r.cari) };
    const bu = r.seri && bulunan.get(r.seri), s = bu && saleMap.get(bu.saleNo);
    if (bu && s) { const n = Number(bu.n), k = mKalem(s, n), sv0 = svkOnbellek.get(s.id), svK = mSvkKalem(sv0, n), nt = mSatirNet(s, n); const sonKod = (svK && svK.kod) || bu.kod || (k && k.kod) || '';
      o.eslesme = 'seri'; o.saleNo = s.id; o.musteri = s.custName || ''; o.bizAd = (svK && svK.urun) || (k && k.urun) || ''; o.bizKod = sonKod; o.samsung = o.samsung || s.faturaKesen === 'samsung'; o.ts = s.ts; o.bizPersonel = s.userAd || s.user || '';
      kullanilan.add(s.id + '#' + n);
      if (k) { const f1 = v => { const a = Math.abs(r.toplam - v), c = Math.abs(r.toplam - v * nt.adet); return Math.round((r.toplam - (c < a ? v * nt.adet : v)) * 100) / 100; }; o.bizTutar = nt.son; o.fark = f1(nt.son); o._farkHam = nt.ham != null ? f1(nt.ham) : null; o._ind = Math.round(((nt.ham || 0) - (nt.son || 0)) * 100) / 100; }
      o.durum = 'tamam';
      if (svK && k && svK.kod && k.kod && !mKodEs(svK.kod, k.kod)) o.notlar.push('Ürün sevkiyatta değiştirilmiş: satış ' + k.kod + ' → teslim ' + svK.kod);
      const sv = sv0; if (sv && (sv.iptal || sv.iade || sv.silindi)) { o.durum = 'iptal'; o.notlar.push('PWA\'da sevkiyat ' + (sv.iade ? 'İADE' : sv.silindi ? 'SİLİNMİŞ' : 'İPTAL') + ' görünüyor'); }
      else if (o.durum === 'tamam') {
        if (r.kod && sonKod && !mKodEs(r.kod, sonKod) && !(bu.kod && mKodEs(r.kod, bu.kod))) { o.durum = 'urun'; o.notlar.push('Ürün kodu farklı: raporda ' + r.kod + ' · PWA (son hâl) ' + sonKod + (k && k.kod && mKodEs(r.kod, k.kod) ? ' — rapor ilk satıştaki ürünü gösteriyor' : '')); }
        if (o.fark != null && Math.abs(o.fark) > tol) { if (o.samsung && !samsungHata) { if (o.durum === 'tamam') o.durum = 'samsung'; o.notlar.push('Samsung faturalı: fiyat farkı beklenen durum (' + (o.fark > 0 ? '+' : '') + o.fark.toLocaleString('tr-TR') + ' ₺)'); } else { if (mSira.tutar < mSira[o.durum]) o.durum = 'tutar'; o.notlar.push('Tutar farkı ' + (o.fark > 0 ? '+' : '') + o.fark.toLocaleString('tr-TR') + ' ₺' + (o._ind > 0.5 ? ' · satışta pazarlık/indirim ' + o._ind.toLocaleString('tr-TR') + ' ₺ uygulanmış' + (o._farkHam != null && Math.abs(o._farkHam) <= tol ? ' (rapor indirimsiz tutarla aynı)' : '') : '')); } }
        else if (o.samsung && o.durum === 'tamam') { o.durum = 'samsung'; o.notlar.push('Samsung faturalı: seri, ürün ve tutar tutuyor'); }
      }
    } else if (r.seri) o.notlar.push(bu ? 'Seri kayıtlı ama satış kaydı okunamadı' : 'Bu seri PWA\'da hiçbir satışa bağlı değil');
    else o.notlar.push('Raporda seri numarası yok');
    return o;
  });
  // yedek (seri'siz kalemler): 1) aynı müşterinin seri ile eşleşen satışı  2) müşteri adı + ürün kodu (−12/+2 gün)  3) ürün kodu + tutar + tarih
  const yok = sonuc.filter(o => o.durum === 'yok' && !o.samsung);
  if (yok.length && t0) {
    const b = kopru(), bas = mGunBas(t0) - 14 * 86400000, bit = mGunBas(t1) + 3 * 86400000;
    const sn = await izinliCalistir(() => adimli('satışlar', b.getDocs(b.query(b.collection(b.db, 'sales'), b.where('ts', '>=', new Date(bas).toISOString()), b.where('ts', '<', new Date(bit).toISOString())))));
    sn.docs.forEach(d => aday.set(d.id, { ...d.data(), id: d.id }));
    const adaylar = Array.from(aday.values()).filter(s => !s.tip || s.tip === 'satis');
    const cariSatis = new Map(); sonuc.forEach(o => { if (o.eslesme === 'seri' && o.saleNo) { const c = mIsim(o.cari); if (c) { if (!cariSatis.has(c)) cariSatis.set(c, new Set()); cariSatis.get(c).add(o.saleNo); } } });
    const enYakin = (o, satisListesi, tutarSart, t) => { let en = null;
      satisListesi.forEach(s => { const st = Date.parse(s.ts);
        (s.fiyat && s.fiyat.kalemler || []).forEach((k, n) => { if (kullanilan.has(s.id + '#' + n) || !mKodEs(o.kod, k.kod)) return; const net = Number(k.net), ad = Number(k.adet) || 1; const fk = Math.min(Math.abs(o.toplam - net), Math.abs(o.toplam - net * ad)); if (tutarSart && fk > tol) return; const sk = fk + (t != null && st ? Math.abs(st - t) / 86400000 : 0); if (!en || sk < en.sk) en = { s, n, k, sk }; }); });
      return en; };
    const bagla = (o, en, tur, not) => { kullanilan.add(en.s.id + '#' + en.n); o.eslesme = tur; o.saleNo = en.s.id; o.musteri = en.s.custName || ''; o.bizAd = en.k.urun || ''; o.bizKod = en.k.kod || ''; const ntb = mSatirNet(en.s, en.n); o.bizTutar = ntb.son; o.ts = en.s.ts; o.bizPersonel = en.s.userAd || en.s.user || '';
      const net = o.bizTutar, ad = Number(en.k.adet) || 1; o.fark = Math.round((o.toplam - (Math.abs(o.toplam - net * ad) < Math.abs(o.toplam - net) ? net * ad : net)) * 100) / 100; o.notlar = [not];
      if (o.samsung && !samsungHata) o.durum = 'samsung';
      else if (Math.abs(o.fark) > tol) { o.durum = tur === 'aynı satış' ? 'tutar' : 'zayif'; o.notlar.push('Tutar farkı ' + (o.fark > 0 ? '+' : '') + o.fark.toLocaleString('tr-TR') + ' ₺'); }
      else o.durum = tur === 'aynı satış' ? 'tamam' : 'zayif'; };
    yok.forEach(o => {
      const t = o.tarih ? mGunBas(o.tarih) : null, cn = mIsim(o.cari);
      let en = cn && cariSatis.has(cn) ? enYakin(o, Array.from(cariSatis.get(cn)).map(id => aday.get(id)).filter(Boolean), false, t) : null;
      if (en) return bagla(o, en, 'aynı satış', 'Seri yok; aynı müşterinin satışındaki ürün koduyla eşleşti: ' + en.s.id);
      const adSatis = cn ? adaylar.filter(s => { const st = Date.parse(s.ts); return mIsimEs(cn, mIsim(s.custName)) && (t == null || (st >= t - 12 * 86400000 && st <= t + 2 * 86400000)); }) : [];
      en = adSatis.length ? enYakin(o, adSatis, false, t) : null;
      if (en) return bagla(o, en, 'müşteri adı', 'Seri yok; müşteri adı + ürün kodu ile eşleşti: ' + en.s.id + ' (PWA\'da seri girilmemiş olabilir)');
      en = enYakin(o, adaylar.filter(s => { const st = Date.parse(s.ts); return t == null || (st >= t - 12 * 86400000 && st <= t + 2 * 86400000); }), true, t);
      if (en) return bagla(o, en, 'zayıf', 'Seri ile değil ürün+tutar+tarih ile eşleşti: ' + en.s.id + ' (PWA\'da seri girilmemiş olabilir)');
      o.notlar.push('Ürün kodu + müşteri adı / tutar + tarih ile de PWA satışı bulunamadı');
    });
  }
  // satış bazında toplam: raporda bu satışa bağlanan satırların toplamı ↔ PWA satışının tüm kalemleri
  const satisToplam = []; { const g = new Map(); sonuc.forEach(o => { if (o.saleNo) { if (!g.has(o.saleNo)) g.set(o.saleNo, { saleNo: o.saleNo, musteri: o.musteri || '', cari: o.cari, rapor: 0, satir: 0, samsung: !!o.samsung }); const x = g.get(o.saleNo); x.rapor += Number(o.toplam) || 0; x.satir++; } });
    g.forEach((x, id) => { const s = aday.get(id), sat = sonuc.filter(o => o.saleNo === id), t = mPwaToplam(s, sat); x.pwaKalem = s && s.fiyat && s.fiyat.kalemler ? s.fiyat.kalemler.length : 0; x.pwa = t.sonS; x.pwaHam = t.hamS; x.pwaSig = t.sonSG; x.rapor = Math.round(x.rapor * 100) / 100;
      x.fark = Math.round((x.rapor - x.pwa) * 100) / 100; satisToplam.push(x); }); }
  // belge bazında (toplu) karşılaştırma: aynı belge no'lu tüm rapor satırlarının toplamı ↔ bağlı PWA satış(lar)ının son hâl toplamı
  if (toplu) {
    const gb = new Map(); sonuc.forEach(o => { const key = String(o.belge || '').trim(); if (!key) return; if (!gb.has(key)) gb.set(key, []); gb.get(key).push(o); });
    gb.forEach((rows, belge) => {
      const idler2 = Array.from(new Set(rows.map(o => o.saleNo).filter(Boolean))); if (!idler2.length || rows.every(o => o.samsung)) return;
      const R = Math.round(rows.reduce((a, o) => a + (Number(o.toplam) || 0), 0) * 100) / 100, T = { sonS: 0, sonSG: 0, hamS: 0, hamSG: 0 };
      idler2.forEach(id => { const t = mPwaToplam(aday.get(id), rows.filter(o => o.saleNo === id)); Object.keys(T).forEach(k => { T[k] += t[k]; }); });
      const tl = tol * Math.max(1, rows.length), tut = x => Math.abs(R - x) <= tl, ana = tut(T.sonS) || tut(T.sonSG), ham = !ana && (tut(T.hamS) || tut(T.hamSG)), fk = Math.round((R - T.sonS) * 100) / 100;
      rows.forEach(o => { if (o.samsung && !samsungHata) return;
        if (['tamam', 'tutar'].includes(o.durum) || (o.durum === 'yok' && ana && idler2.length)) {
          o.notlar = o.notlar.filter(x => !/^Tutar farkı/.test(x)); o.fark = null;
          if (o.durum === 'yok') { o.durum = 'zayif'; o.eslesme = 'belge'; o.saleNo = idler2[0]; o.notlar = ['Seri yok; belge toplamı tuttuğu için belge içinde değerlendirildi']; }
          else if (ana) { o.durum = 'tamam'; o.notlar.push('Belge toplamı tutuyor (' + R.toLocaleString('tr-TR') + ' ₺)'); }
          else { o.durum = 'tutar'; o.notlar.push('Belge toplamı farklı: rapor ' + R.toLocaleString('tr-TR') + ' ₺ · PWA ' + T.sonS.toLocaleString('tr-TR') + ' ₺ (fark ' + (fk > 0 ? '+' : '') + fk.toLocaleString('tr-TR') + ')' + (ham ? ' — rapor pazarlıksız tutarla aynı' : '')); } } });
    });
  }
  // ters yön: PWA'da teslim edilmiş, raporda olmayan seriler
  let fazla = [];
  if (t0) {
    const sv = await izinliCalistir(() => teslimAraligi(mGunBas(t0), mGunBas(t1) + 86400000)), raporSeri = new Set(sonuc.map(o => o.seri).filter(Boolean));
    sv.forEach(x => Object.keys(x.kalemler || {}).forEach(n => { const k = x.kalemler[n]; const se = mSeri(k.seriNo); if (!se || raporSeri.has(se) || /^SIG-/i.test(String(k.kod || ''))) return; fazla.push({ saleNo: x.saleNo || x.id, musteri: x.musteri || '', urun: k.urun || '', kod: k.kod || '', seri: se, teslim: x.teslimEdildi && x.teslimEdildi.t ? gunTr(x.teslimEdildi.t) : '' }); }));
  }
  const ozet = { toplam: sonuc.length, fazla: fazla.length }; Object.keys(mSira).forEach(k => { ozet[k] = sonuc.filter(o => o.durum === k).length; });
  return { satirlar: sonuc, satisToplam, fazla, ozet, aralik: [t0, t1], tol, samsungHata };
}
const MUT_AD = { yok: ['❌', 'PWA\'da yok'], iptal: ['⛔', 'İptal/İade'], urun: ['🔀', 'Ürün farklı'], tutar: ['💰', 'Tutar farkı'], zayif: ['🟡', 'Zayıf eşleşme'], samsung: ['🔵', 'Samsung faturalı'], tamam: ['✅', 'Tamam'] };
function mutRisk(S, fazla) {   // kaçak/kayıp riski: sade ve parasal özet
  const top = f => S.filter(f).reduce((a, r) => a + (Number(r.toplam) || 0), 0), say = f => S.filter(f).length;
  const eksik = S.filter(r => r.fark != null && r.fark < -0.5 && (r.durum === 'tutar' || r.durum === 'zayif')).reduce((a, r) => a - r.fark, 0), fazlaT = S.filter(r => r.fark != null && r.fark > 0.5 && (r.durum === 'tutar' || r.durum === 'zayif')).reduce((a, r) => a + r.fark, 0);
  return [
    { k: 'yok', ad: 'PWA kaydı olmayan satış', n: say(r => r.durum === 'yok' && !r.samsung), t: top(r => r.durum === 'yok' && !r.samsung), d: 'kotu', ac: 'Diğer programda satış var, PWA\'da yok. Seri/teslim takibi dışında satılmış olabilir.' },
    { k: 'fazla', ad: 'Teslim var, raporda yok', n: fazla.length, t: null, d: fazla.length ? 'dikkat' : 'iyi', ac: 'PWA\'da teslim edilmiş ama diğer programda seri yok: stok veya kasa girişi eksik olabilir.' },
    { k: 'iptal', ad: 'PWA\'da iptal/iade, raporda satış', n: say(r => r.durum === 'iptal'), t: top(r => r.durum === 'iptal'), d: 'kotu', ac: 'PWA\'da iade/iptal edilmiş ama diğer programda satış olarak duruyor.' },
    { k: 'tutar', ad: 'Raporda eksik tutar', n: null, t: eksik, d: eksik > 0.5 ? 'kotu' : 'iyi', ac: 'Diğer programdaki tutar, PWA\'da müşteriden alınandan düşük: kasaya eksik girmiş olabilir.' },
    { k: 'tutar', ad: 'Raporda fazla tutar', n: null, t: fazlaT, d: fazlaT > 0.5 ? 'dikkat' : 'iyi', ac: 'Diğer programdaki tutar, PWA\'dan yüksek: indirim/pazarlık rapora yansımamış olabilir.' },
    { k: 'urun', ad: 'Ürün farklı', n: say(r => r.durum === 'urun'), t: null, d: say(r => r.durum === 'urun') ? 'dikkat' : 'iyi', ac: 'Aynı seri farklı ürün koduyla girilmiş: stok yanlış düşebilir.' }
  ];
}
function mutHalka(oran) {   // SVG halka: doğruluk oranı
  const r = 46, c = 2 * Math.PI * r, d = Math.max(0, Math.min(1, oran)) * c, col = oran >= 0.9 ? '#059669' : oran >= 0.7 ? '#d97706' : '#e11d48';
  return '<svg viewBox="0 0 120 120" width="112" height="112" aria-hidden="true"><circle cx="60" cy="60" r="' + r + '" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="12"/><circle cx="60" cy="60" r="' + r + '" fill="none" stroke="' + col + '" stroke-width="12" stroke-linecap="round" stroke-dasharray="' + d.toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 60 60)"/><text x="60" y="58" text-anchor="middle" fill="#fff" font-size="26" font-weight="800">%' + Math.round(oran * 100) + '</text><text x="60" y="78" text-anchor="middle" fill="#c7d2fe" font-size="11" font-weight="600">doğru</text></svg>';
}
function mutHtml() {
  if (!document.getElementById('pa-mut-css')) { const s = document.createElement('style'); s.id = 'pa-mut-css'; s.textContent = '#pa-mut{--ink:#0f172a;--mut:#64748b;--line:#e5e9f2;--ind:#4f46e5}#pa-mut .pm-k{background:#fff;border:1px solid var(--line);border-radius:22px;padding:18px;margin-bottom:14px;box-shadow:0 10px 30px rgba(15,23,42,.06)}#pa-mut .pm-k h4{margin:0 0 4px;font-size:1.02rem;letter-spacing:-.01em;color:var(--ink)}#pa-mut .pm-k p{margin:0 0 10px;color:var(--mut);font-size:.84rem;line-height:1.45}#pa-mut .pm-hero{background:linear-gradient(135deg,#0b1220,#1e1b4b 60%,#312e81);color:#fff;border-radius:24px;padding:20px;margin-bottom:14px;box-shadow:0 16px 40px rgba(30,27,75,.28)}#pa-mut .pm-hero h3{margin:0;font-size:1.2rem;letter-spacing:-.01em}#pa-mut .pm-hero p{margin:4px 0 0;color:#c7d2fe;font-size:.84rem;line-height:1.45}#pa-mut .pm-st{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:14px}#pa-mut .pm-st div{background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:9px 10px;font-size:.74rem;color:#e0e7ff;line-height:1.3}#pa-mut .pm-st b{display:block;font-size:.95rem;color:#fff}#pa-mut .pm-st .ok{background:rgba(16,185,129,.18);border-color:rgba(16,185,129,.4)}#pa-mut .pm-drop{display:flex;align-items:center;gap:12px;border:2px dashed #c7d2fe;background:#f5f7ff;border-radius:18px;padding:14px;cursor:pointer}#pa-mut .pm-drop input{display:none}#pa-mut .pm-drop span.i{font-size:1.5rem}#pa-mut .pm-drop b{display:block;color:var(--ink);font-size:.9rem}#pa-mut .pm-drop small{color:var(--mut)}#pa-mut .pm-opt{display:grid;gap:8px;margin:12px 0}#pa-mut .pm-opt label{display:flex;gap:10px;align-items:flex-start;font-size:.82rem;color:#334155;line-height:1.35;background:#f8fafc;border:1px solid var(--line);border-radius:12px;padding:9px 11px}#pa-mut .pm-opt label small{display:block;color:var(--mut);font-size:.72rem}#pa-mut .pm-opt input[type=number]{width:70px;padding:5px 8px;border:1.5px solid #dde1ea;border-radius:9px}#pa-mut .pm-go{width:100%;border:0;border-radius:14px;padding:14px;font-size:.95rem;font-weight:800;color:#fff;background:linear-gradient(135deg,#4f46e5,#2563eb);box-shadow:0 8px 20px rgba(79,70,229,.3);cursor:pointer}#pa-mut .pm-go:disabled{opacity:.45;box-shadow:none;cursor:not-allowed}#pa-mut .pm-ozet{display:flex;gap:16px;align-items:center;flex-wrap:wrap}#pa-mut .pm-ozet h3{margin:0 0 2px;font-size:1.05rem}#pa-mut .pm-risk{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;margin-top:4px}#pa-mut .pm-rk{border-radius:16px;padding:12px 13px;border:1px solid var(--line);background:#fff;text-align:left;cursor:pointer;font:inherit}#pa-mut .pm-rk.kotu{background:#fff1f2;border-color:#fecdd3}#pa-mut .pm-rk.dikkat{background:#fffbeb;border-color:#fde68a}#pa-mut .pm-rk.iyi{background:#ecfdf5;border-color:#a7f3d0}#pa-mut .pm-rk small{display:block;font-size:.7rem;font-weight:800;letter-spacing:.03em;text-transform:uppercase;color:#64748b}#pa-mut .pm-rk b{display:block;font-size:1.2rem;margin:2px 0;color:var(--ink)}#pa-mut .pm-rk.kotu b{color:#be123c}#pa-mut .pm-rk.dikkat b{color:#b45309}#pa-mut .pm-rk.iyi b{color:#047857}#pa-mut .pm-rk span{font-size:.72rem;color:#475569;line-height:1.35;display:block}#pa-mut .pm-chip{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0}#pa-mut .pm-chip button{border:1.5px solid var(--line);background:#fff;border-radius:999px;padding:7px 12px;font-weight:700;font-size:.78rem;cursor:pointer;color:#334155}#pa-mut .pm-chip button.on{background:#312e81;color:#fff;border-color:#312e81}#pa-mut .pm-tw{overflow-x:auto;border:1px solid var(--line);border-radius:16px}#pa-mut .pm-t{width:100%;border-collapse:collapse;font-size:.78rem;min-width:820px}#pa-mut .pm-t th{text-align:left;color:#64748b;font-size:.66rem;text-transform:uppercase;letter-spacing:.04em;padding:9px 8px;background:#f8fafc;position:sticky;top:0}#pa-mut .pm-t td{padding:9px 8px;border-top:1px solid #eef0f5;vertical-align:top}#pa-mut .pm-pill{display:inline-block;border-radius:999px;padding:3px 9px;font-size:.7rem;font-weight:800;white-space:nowrap}#pa-mut .p-yok,#pa-mut .p-iptal{background:#ffe4e6;color:#be123c}#pa-mut .p-urun,#pa-mut .p-tutar{background:#fef3c7;color:#b45309}#pa-mut .p-zayif{background:#fef9c3;color:#854d0e}#pa-mut .p-samsung{background:#dbeafe;color:#1d4ed8}#pa-mut .p-tamam{background:#d1fae5;color:#047857}#pa-mut .pm-n{color:#64748b;font-size:.72rem}#pa-mut .pm-f{font-weight:800;white-space:nowrap}#pa-mut .pm-fk{font-weight:800;font-size:.72rem}#pa-mut .pm-fk.ek{color:#be123c}#pa-mut .pm-fk.fz{color:#b45309}#pa-mut .pm-sat{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:10px 0}'; document.head.appendChild(s); }
  const o = mutSonuc && mutSonuc.ozet, S = mutSonuc && mutSonuc.satirlar, ad = mutDosyaAd ? mutDosyaAd + ' · ' + (mutSatirlar ? mutSatirlar.length : 0) + ' satır okundu' : 'Dosya seçilmedi';
  let h = '<div id="pa-mut"><div class="pm-hero"><h3>🔎 Mutabakat</h3><p>Diğer programın satış raporunu PWA ile karşılaştırır. Kaçak, eksik tutar ve yanlış ürünü tek bakışta gösterir.</p><div class="pm-st"><div class="' + (mutSatirlar ? 'ok' : '') + '"><b>1 · Dosya</b>' + (mutSatirlar ? mutSatirlar.length + ' satır hazır' : 'Raporu seçin') + '</div><div><b>2 · Ayar</b>Tolerans ' + esc(mutTol) + ' ₺</div><div class="' + (o ? 'ok' : '') + '"><b>3 · Sonuç</b>' + (o ? o.toplam + ' satır' : 'Karşılaştırın') + '</div></div></div>'
    + '<div class="pm-k"><label class="pm-drop"><span class="i">📄</span><span><b>' + (mutSatirlar ? 'Dosyayı değiştir' : 'Rapor dosyasını seçin') + '</b><small>' + esc(ad) + ' · .xls .xlsx .csv</small></span><input type="file" id="pa-mut-dosya" accept=".xls,.xlsx,.csv,.xml"></label>'
    + '<div class="pm-opt"><label><span>Tutar toleransı</span><input type="number" id="pa-mut-tol" min="0" step="0.5" value="' + esc(mutTol) + '"> ₺</label>'
    + '<label><input type="checkbox" id="pa-mut-top"' + (mutToplu ? ' checked' : '') + '><span><b>Belge bazında (toplu) karşılaştır</b><small>Aynı belge numarasındaki satırlar tek toplam olarak kıyaslanır. Eski ve dağıtımı farklı satışlarda daha sağlıklı.</small></span></label>'
    + '<label><input type="checkbox" id="pa-mut-sam"' + (mutSamsung ? '' : ' checked') + '><span><b>Samsung faturalı satışlarda da fiyat farkı hata sayılsın</b><small>Kapalıyken Samsung faturalı satırların fiyat farkı beklenen sayılır.</small></span></label></div>'
    + '<button type="button" class="pm-go" data-pa-mut="calis"' + (mutSatirlar && !mutCalisiyor ? '' : ' disabled') + '>' + (mutCalisiyor ? '⏳ Karşılaştırılıyor…' : 'Karşılaştır') + '</button></div>';
  if (o) {
    const dogru = (o.tamam + o.samsung) / Math.max(1, o.toplam), R = mutRisk(S, mutSonuc.fazla);
    h += '<div class="pm-hero"><div class="pm-ozet">' + mutHalka(dogru) + '<div><h3>' + o.toplam + ' satır karşılaştırıldı</h3><p>' + (mutSonuc.aralik[0] ? mutSonuc.aralik[0] + ' → ' + mutSonuc.aralik[1] + ' · ' : '') + o.tamam + ' tam eşleşme, ' + (o.yok + o.iptal + o.urun + o.tutar) + ' hatalı, ' + o.zayif + ' zayıf eşleşme</p></div></div></div>'
      + '<div class="pm-k"><h4>⚠️ Kaçak ve kayıp riski</h4><p>Karta dokunursanız ilgili satırlar listelenir.</p><div class="pm-risk">'
      + R.map(x => '<button type="button" class="pm-rk ' + x.d + '" data-pa-mutf="' + x.k + '"><small>' + x.ad + '</small><b>' + (x.t != null ? TL2(x.t) : '') + (x.n != null && x.t != null ? ' · ' : '') + (x.n != null ? x.n + ' adet' : '') + '</b><span>' + (x.d === 'iyi' ? '✓ Sorun görünmüyor' : x.ac) + '</span></button>').join('') + '</div></div>';
    h += '<div class="pm-k"><h4>Satır listesi</h4><div class="pm-chip"><button type="button" data-pa-mutf="hepsi" class="' + (mutFiltre === 'hepsi' ? 'on' : '') + '">Tümü ' + o.toplam + '</button>'
      + Object.keys(MUT_AD).map(k => '<button type="button" data-pa-mutf="' + k + '" class="' + (mutFiltre === k ? 'on' : '') + '">' + MUT_AD[k][0] + ' ' + MUT_AD[k][1] + ' ' + o[k] + '</button>').join('')
      + '<button type="button" data-pa-mutf="fazla" class="' + (mutFiltre === 'fazla' ? 'on' : '') + '">📦 Raporda yok ' + o.fazla + '</button></div>';
    if (mutFiltre === 'fazla') {
      h += '<p>PWA\'da teslim edilmiş görünen ama raporda seri numarası bulunmayan ürünler (diğer programa girilmemiş olabilir):</p><div class="pm-tw"><table class="pm-t"><thead><tr><th>Teslim</th><th>Satış</th><th>Müşteri</th><th>Ürün</th><th>Seri</th></tr></thead><tbody>'
        + (mutSonuc.fazla.length ? mutSonuc.fazla.map(x => '<tr><td>' + esc(x.teslim) + '</td><td>' + esc(x.saleNo) + '</td><td>' + esc(x.musteri) + '</td><td>' + esc(x.urun) + '<div class="pm-n">' + esc(x.kod) + '</div></td><td>' + esc(x.seri) + '</td></tr>').join('') : '<tr><td colspan="5">Yok ✓</td></tr>') + '</tbody></table></div>';
    } else {
      const L = S.filter(r => mutFiltre === 'hepsi' || r.durum === mutFiltre).sort((a, b) => mSira[a.durum] - mSira[b.durum]);
      h += '<div class="pm-tw"><table class="pm-t"><thead><tr><th>Durum</th><th>Tarih</th><th>Belge</th><th>Ürün</th><th>Seri</th><th>Rapor ₺</th><th>PWA ₺</th><th>Fark</th><th>Açıklama</th></tr></thead><tbody>'
        + (L.length ? L.map(r => '<tr><td><span class="pm-pill p-' + r.durum + '">' + MUT_AD[r.durum][0] + ' ' + MUT_AD[r.durum][1] + '</span></td><td>' + esc(r.tarih) + '</td><td>' + esc(r.belge) + '<div class="pm-n">' + esc(r.cari) + '</div></td><td>' + esc(r.kod) + (r.bizAd ? '<div class="pm-n">PWA: ' + esc(r.bizAd) + '</div>' : '') + '</td><td>' + esc(r.seri) + '</td><td class="pm-f">' + TL2(r.toplam) + '</td><td>' + (r.bizTutar == null ? '—' : TL2(r.bizTutar)) + '</td><td>' + (r.fark != null && Math.abs(r.fark) > 0.5 ? '<span class="pm-fk ' + (r.fark < 0 ? 'ek' : 'fz') + '">' + (r.fark < 0 ? 'Eksik ' : 'Fazla ') + TL2(Math.abs(r.fark)) + '</span>' : '—') + '</td><td class="pm-n">' + r.notlar.map(esc).join('<br>') + (r.saleNo ? '<br>' + esc(r.saleNo) + (r.musteri ? ' · ' + esc(r.musteri) : '') : '') + '</td></tr>').join('') : '<tr><td colspan="9">Bu grupta kayıt yok</td></tr>') + '</tbody></table></div>';
    }
    h += '<div class="pm-sat"><button type="button" class="pa2-btn ikincil" data-pa-mut="excel">⬇ Excel\'e indir</button></div></div>';
  }
  return h + '</div>';
}
function mutExcel() {
  if (!mutSonuc) return;
  const K = [['Durum', 'Tarih', 'Belge No', 'Cari Ünvanı', 'Stok Kodu (rapor)', 'PWA ürün', 'PWA kod', 'Seri', 'Rapor tutarı', 'PWA tutarı', 'Fark', 'Eşleşme', 'PWA satış no', 'Müşteri (PWA)', 'Personel (rapor)', 'Personel (PWA)', 'Not']];
  mutSonuc.satirlar.forEach(r => K.push([MUT_AD[r.durum][1], r.tarih, r.belge, r.cari, r.kod, r.bizAd, r.bizKod, r.seri, r.toplam, r.bizTutar == null ? '' : r.bizTutar, r.fark == null ? '' : r.fark, r.eslesme, r.saleNo, r.musteri || '', r.personel, r.bizPersonel || '', r.notlar.join(' | ')]));
  const F = [['Teslim', 'Satış no', 'Müşteri', 'Ürün', 'Kod', 'Seri']]; mutSonuc.fazla.forEach(x => F.push([x.teslim, x.saleNo, x.musteri, x.urun, x.kod, x.seri]));
  const T = [['PWA satış no', 'Müşteri (PWA)', 'Cari (rapor)', 'Rapor satır', 'PWA kalem', 'Rapor toplamı', 'PWA toplamı (son hâl, sigortasız)', 'Fark', 'Samsung faturalı', 'PWA pazarlıksız', 'PWA sigorta dahil']]; (mutSonuc.satisToplam || []).slice().sort((a, b) => Math.abs(b.fark) - Math.abs(a.fark)).forEach(x => T.push([x.saleNo, x.musteri, x.cari, x.satir, x.pwaKalem, x.rapor, x.pwa, x.fark, x.samsung ? 'evet' : '', x.pwaHam, x.pwaSig]));
  xlsxIndir('mutabakat-' + (mutSonuc.aralik[0] || 'rapor') + '.xlsx', [{ ad: 'Karsilastirma', satirlar: K }, { ad: 'Satis toplamlari', satirlar: T }, { ad: 'PWA da var raporda yok', satirlar: F }]);
}
async function mutDosyaSec(f) {
  mutSatirlar = null; mutSonuc = null; mutDosyaAd = f ? f.name : '';
  if (f) { try { mutSatirlar = mRaporCoz(await mDosyaOku(f)); if (!mutSatirlar.length) { hata = 'Dosyada satır bulunamadı.'; mutDosyaAd = ''; mutSatirlar = null; } } catch (e) { hata = 'Dosya okunamadı: ' + (e && e.message); mutDosyaAd = ''; mutSatirlar = null; } }
  yeniden();
}
async function mutCalistir() {
  if (!mutSatirlar || mutCalisiyor) return; const te = $('pa-mut-tol'), sa = $('pa-mut-sam'), tp = $('pa-mut-top'); if (tp) mutToplu = !!tp.checked; if (te) mutTol = Math.max(0, Number(te.value) || 0); if (sa) mutSamsung = !sa.checked;
  mutCalisiyor = true; mutSonuc = null; yeniden();
  try { mutSonuc = await mutKarsilastir(mutSatirlar, mutTol, !mutSamsung, mutToplu); mutFiltre = 'hepsi'; mesaj = 'Karşılaştırma tamamlandı: ' + mutSonuc.ozet.toplam + ' satır.'; }
  catch (e) { hata = hataYaz('Karşılaştırma yapılamadı', e); }
  mutCalisiyor = false; yeniden();
}

function kapanisHtml() {
  let h = '';
  h += '<div class="pa-kart"><h4>Günlük kapanış raporu</h4><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><input type="date" id="pa-kap-gun" class="pa-giris" style="width:auto" value="' + esc(kapGun) + '"><button type="button" class="pa-btn" id="pa-kap-goster">Raporu getir</button><button type="button" class="pa-btn" id="pa-kap-mesaj">📱 WhatsApp mesajı</button></div></div>';
  if (kapMesaj) h += '<div class="pa-kart"><h4>WhatsApp kapanış mesajı</h4><div class="pa-mesaj" id="pa-kap-metin" style="white-space:pre-wrap">' + esc(kapMesaj) + '</div><div style="display:flex;gap:8px;margin-top:8px"><button type="button" class="pa-btn" id="pa-kap-kopya">📋 Kopyala</button><button type="button" class="pa-btn gri" id="pa-kap-wa">WhatsApp\'ta aç</button></div></div>';
  if (kapRapor) h += kapRaporHtml();
  return h;
}
function kapTablo(r, baslik, not) {
  const dolu = r.noktalar.filter(n => n.adet > 0 || n.kdvsiz > 0);
  return '<div class="pa-kart pa-kaydir"><h4>' + baslik + '</h4><p class="pa-not">' + not + '</p>' + (dolu.length ? '<table class="pa-tab"><thead><tr><th>Nokta</th><th>Satış</th><th>Kalem</th><th>KDV\'siz</th><th>Brüt prim</th></tr></thead><tbody>'
    + dolu.map(n => '<tr><td>' + esc(n.nokta) + '</td><td>' + n.satisSayisi + '</td><td>' + n.adet + '</td><td>' + TL(n.kdvsiz) + '</td><td>' + TL(n.brutPrim) + '</td></tr>').join('') + '<tr><td><b>Toplam</b></td><td></td><td></td><td><b>' + TL(r.toplam) + '</b></td><td></td></tr></tbody></table>'
    : '<div class="admin-empty">Bu gün kayıt yok.</div>') + '</div>';
}
function kapRaporHtml() {
  const { satilan, teslim } = kapRapor, ad = new Date(kapGun + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  let msg = '📋 KAPANIŞ — ' + ad + '\n';
  const satir = r => r.noktalar.filter(n => n.kdvsiz > 0).map(n => '• ' + n.nokta + ': ' + TL(n.kdvsiz) + ' (' + n.satisSayisi + ' satış)').join('\n') || '• Kayıt yok';
  msg += '\nSATILAN (KDV hariç)\n' + satir(satilan) + '\nToplam: ' + TL(satilan.toplam) + '\n\nTESLİM EDİLEN (primli, KDV hariç)\n' + satir(teslim) + '\nToplam: ' + TL(teslim.toplam);
  if (teslim.kisiler.length) msg += '\n\n💰 GÜNLÜK PRİM (tahmini brüt)\n' + teslim.kisiler.map(k => '• ' + k.ad + ': satış ' + TL(k.kdvsiz) + ' → prim ' + TL(k.brutPrim)).join('\n');
  return kapTablo(satilan, 'Bugün satılan', 'Satış kaydı bu gün açılanlar (kasa/kapanış mantığı).') + kapTablo(teslim, 'Bugün teslim edilen', 'Ürün bu gün müşteriye gidenler — prim bunlara göre hesaplanır.')
    + '<div class="pa-kart"><h4>Günlük mesaj</h4><div class="pa-mesaj">' + esc(msg) + '</div></div>';
}
// ═══ V12.29: WHATSAPP KAPANIŞ MESAJI ═══
// Ciro (KDV hariç) + geçen hafta aynı gün / son 7 gün kıyası + tahsilat biçimleri (nakit düzeyi) + kişi bazlı: durum, kalan hedef, günlük gereken tutar.
let kapMesaj = '', kapSade = false;
// ASAMA-L: 🏁 düğmesi — yalnız KapanisYetkili kullanıcı; raporu üretir ve panoya kopyalar (başka ekran açmaz).
async function kapanisRaporuKopyala(btn) {
  if (kapSade) return;
  const kul = kullanici() || {}; if (!(kul.KapanisYetkili === true || yonetici())) return;
  const toast = (m, t) => { try { (W.showToast || (() => {}))(m, t || 'info'); } catch (_e) { /* yoksay */ } };
  kapSade = true; if (btn) { btn.disabled = true; btn.style.opacity = '.55'; }
  let ok = false;
  const hazirla = (async () => {
    cssEkle(); await ayarYukle(false); if (!hedeflerYuklendi) await hedefleriYukle();
    kapGun = P.gunStr(Date.now()); ay = kapGun.slice(0, 7); sonuc = null; kapRapor = null; kapMesaj = ''; hata = '';
    const h0 = hata; await kapMesajiUret();
    if (!kapMesaj) throw new Error(hata || h0 || 'Rapor hazırlanamadı');
    return kapMesaj;
  })();
  try {
    toast('🏁 Rapor hazırlanıyor…', 'info');
    try {
      if (W.ClipboardItem && navigator.clipboard && navigator.clipboard.write) { await navigator.clipboard.write([new W.ClipboardItem({ 'text/plain': hazirla.then(t => new Blob([t], { type: 'text/plain' })) })]); ok = true; }
    } catch (_e) { /* yedek yol aşağıda */ }
    const metin = await hazirla;
    if (!ok) { try { await navigator.clipboard.writeText(metin); ok = true; } catch (_e) { /* panel gösterilecek */ } }
    if (ok) toast('✓ Kapanış raporu kopyalandı — WhatsApp\'a yapıştırın.', 'success');
    else kapanisPanel(metin);
  } catch (e) { toast('Rapor alınamadı: ' + (e && e.message ? e.message : e), 'error'); }
  finally { kapSade = false; if (btn) { btn.disabled = false; btn.style.opacity = ''; } }
}
function kapanisPanel(metin) {   // pano izni yoksa: metin + Kopyala düğmesi
  const ov = document.createElement('div'); ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px';
  ov.innerHTML = '<div style="background:#fff;color:#111;border-radius:16px;padding:16px;max-width:380px;width:100%;max-height:88vh;display:flex;flex-direction:column"><b style="margin-bottom:8px">🏁 Kapanış raporu</b><textarea readonly style="flex:1;min-height:240px;font-size:13px;padding:8px;border:1px solid #ccc;border-radius:10px;white-space:pre-wrap">' + esc(metin) + '</textarea><div style="display:flex;gap:8px;margin-top:10px"><button type="button" id="kp-kapat" style="flex:1;padding:11px;border:1px solid #ccc;border-radius:10px;background:#fff">Kapat</button><button type="button" id="kp-kopya" style="flex:1;padding:11px;border:0;border-radius:10px;background:#1C1C1E;color:#fff;font-weight:600">Kopyala</button></div></div>';
  document.body.appendChild(ov);
  ov.querySelector('#kp-kapat').onclick = () => ov.remove();
  ov.querySelector('#kp-kopya').onclick = async () => { const ta = ov.querySelector('textarea'); try { await navigator.clipboard.writeText(metin); } catch (_e) { ta.select(); try { document.execCommand('copy'); } catch (_e2) { /* yoksay */ } } ov.querySelector('#kp-kopya').textContent = '✓ Kopyalandı'; };
}
W.kapanisRaporuKopyala = kapanisRaporuKopyala;
const kFmt = v => { const n = Math.round(Number(v || 0) / 1000); return n.toLocaleString('tr-TR') + 'k'; };
const yuzFark = (b, o) => { if (!(o > 0)) return '—'; const y = Math.round(Math.abs(b - o) / o * 100); return b >= o ? '▲%' + (y > 100 ? '100+' : y) : '▼%' + y; };   // V12.122: artış %100'ü aşarsa '100+'
const yuzGoster = r => { const y = Math.round(r * 100); return '%' + (y > 100 ? '100+' : y); };
const bas2 = ad => { const p = String(ad || '?').trim().split(/\s+/); const bas = s => (s || '').charAt(0).toLocaleUpperCase('tr-TR'); return p.length > 1 ? bas(p[0]) + '.' + bas(p[p.length - 1]) : bas(p[0]); };
function haftaIzinli(x, ay, g) { const hg = new Date(Date.UTC(Number(ay.slice(0, 4)), Number(ay.slice(5)) - 1, g)).getUTCDay(); return Array.isArray(x && x.haftaIzin) && x.haftaIzin.includes(hg); }
function tahsilatToplam(satislar) {
  const T = {}, ekle = (a, v) => { v = Number(v) || 0; if (v > 0) T[a] = (T[a] || 0) + v; };
  for (const s of satislar) {
    const f = s.fiyat; if (!f || !f.odeme) continue; const o = f.odeme, th = (Array.isArray(o.tahsilatlar) ? o.tahsilatlar : []).filter(r => r && Number(r.tutar) > 0);
    const kartAd = /tüketici/i.test(String(o.zincir || o.kart || o.method || '')) ? 'Tüketici kredisi' : 'Kart/POS';
    if (th.length) { th.forEach(r => ekle(r.tip === 'Kart' ? 'Kart/POS' : r.tip === 'Teslimde' ? 'Teslimde nakit' : r.tip === 'EFT' ? 'EFT' : 'Nakit', r.tip === 'Kart' && Number(r.musteri) > 0 ? r.musteri : r.tutar)); if (o.tip !== 'nakit') ekle(kartAd, o.kartTutar || Math.max(0, (Number(o.toplam) || 0) - th.reduce((a, r) => a + (r.tip === 'Kart' && Number(r.musteri) > 0 ? Number(r.musteri) : Number(r.tutar)), 0))); }
    else {
      if (o.pesin > 0) ekle(/eft|havale/i.test(String(o.pesinSekli || '')) ? 'EFT' : 'Nakit', o.pesin);
      if (o.tip === 'nakit') ekle(o.sekil === 'EFT' ? 'EFT' : 'Nakit', Math.max(0, (Number(o.toplam) || 0) - (Number(o.pesin) || 0)));
      else ekle(o.tip === 'proje' ? (o.kart || 'Kart/POS') : kartAd, o.pesin > 0 ? o.kartTutar : o.toplam);
    }
    ekle('Samsung TR', f.disToplam);
  }
  return T;
}
async function kapMesajiUret() {
  const b = kopru(), gun = kapGun;
  try {
    if (gun.slice(0, 7) !== ay) { ay = gun.slice(0, 7); sonuc = null; }
    if (!sonuc) await hesapla();
    if (!kapRapor) await kapGetir();
    if (!sonuc || !kapRapor) return;
    const A = ayar(), bas = Date.parse(gun + 'T00:00:00+03:00'), onceki = bas - 30 * 86400000;
    const sn = await b.getDocs(b.query(b.collection(b.db, 'sales'), b.where('ts', '>=', new Date(onceki).toISOString()), b.where('ts', '<', new Date(bas).toISOString())));
    const gecmis = sn.docs.map(d => ({ ...d.data(), id: d.id })), gunler = {};
    for (let i = 1; i <= 30; i++) { const g = P.gunStr(bas - i * 86400000 + 12 * 3600000); gunler[g] = P.kapanisRaporu(gecmis.map(s => ({ sale: s, damga: P.damgaGecerli(s.prim), teslimT: Date.parse(s.ts) })), A, g, urunBul, 'satis').toplam; }
    const ortDe = (say) => { const l = []; for (let i = 1; i <= say; i++) { const v = gunler[P.gunStr(bas - i * 86400000 + 12 * 3600000)]; if (v > 0) l.push(v); } return l.length ? l.reduce((a, v) => a + v, 0) / l.length : 0; }, ort7 = ortDe(7), ort30 = ortDe(30);
    const gecenHafta = gunler[P.gunStr(bas - 7 * 86400000 + 12 * 3600000)] || 0, S = kapRapor.satilan;
    const [yy, mm, dd] = gun.split('-').map(Number), n = P.ayGunSayisi(ay), w = P.gunAgirliklari(A, ay), toplW = w.reduce((a, v) => a + v, 0), kalW = w.slice(dd).reduce((a, v) => a + v, 0);
    const ayAd = new Date(gun + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }), saat = P.gunStr(Date.now()) === gun ? new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' }) : '';
    let m = '*Kapanış Raporlaması*\n• Ay bitimine _*' + (n - dd) + '* gün *(%' + Math.round(kalW / (toplW || 1) * 100) + ')*_\n\n';
    const nk = S.noktalar.filter(x => x.kdvsiz > 0);
    m += (nk.length ? nk.map(x => x.nokta + ' *' + kFmt(x.kdvsiz) + '*').join(' · ') + ' = `' + kFmt(S.toplam) + '`' : 'Satış yok') + '\n';
    const teslimTop = (kapRapor.teslim && kapRapor.teslim.toplam) || 0;
    const kiy = [];
    if (gecenHafta > 0) kiy.push('Geçen hafta aynı gün ' + (S.toplam >= gecenHafta ? '' : '*' + kFmt(gecenHafta) + '* ') + yuzFark(S.toplam, gecenHafta));   // V12.122: bugün yüksekse yalnız % (rakam yok)
    if (ort7 > 0) kiy.push('son 7 gün ort. *' + kFmt(ort7) + '* ' + yuzFark(S.toplam, ort7));
    if (ort30 > 0) kiy.push('son 1 ay ort. *' + kFmt(ort30) + '* ' + yuzFark(S.toplam, ort30));
    kiy.push('Bugün teslim edilen *' + kFmt(teslimTop) + '* · teslim bekleyen satış *' + kFmt(Math.max(0, S.toplam - teslimTop)) + '*');
    m += '> ' + kiy.join(' · ') + '\n';
    const tah = tahsilatToplam((kapSatislar || [])), tk = Object.keys(tah).sort((a, c) => tah[c] - tah[a]), tad = { 'Kart/POS': 'Kartlı işlem' };
    if (tk.length) m += '* _💸 ' + tk.map(k => (tad[k] || k) + ' *' + kFmt(tah[k]) + '*').join(' · ') + '_\n';
    const bugunKisi = {}; (S.kisiler || []).forEach(k => { bugunKisi[P.norm(k.ad)] = k.kdvsiz; });
    const teslimKisi = {}; ((kapRapor.teslim && kapRapor.teslim.kisiler) || []).forEach(k => { teslimKisi[P.norm(k.ad)] = k.kdvsiz; }); 
    kisiListesi = null; try { await kisileriYukle(); } catch (_e) { /* */ }   // V12.122: rol değişikliği anında yansısın
    const satisSet = new Set((kisiListesi || []).map(x => String(x.email).toLowerCase()));   // yalnız ŞU AN rolü 'satis' olanlar
    const kl = sonuc.kisiler.filter(k => k.hedef > 0 && (!satisSet.size || satisSet.has(String(k.email).toLowerCase()))).map(k => {
      const x = hedefTaslak[String(k.email).toLowerCase()] || hedefTaslak[k.email] || {}, izin = izinGunleri(x.izin && x.izin[ay], n);
      let top = 0, gec = 0, kalanG = 0; for (let g = 1; g <= n; g++) { if (izin.has(g) || haftaIzinli(x, ay, g)) continue; top++; if (g <= dd) gec++; else kalanG++; }
      const ilerleme = k.kdvsiz / k.hedef, beklenen = top ? gec / top : 0, oran = beklenen > 0 ? ilerleme / beklenen : 1, kalan = Math.max(0, k.hedef - k.kdvsiz);
      return { ad: k.ad, ilerleme, kalan, gunluk: kalanG ? kalan / kalanG : kalan, durum: kalan <= 0 ? '✅' : oran >= 1 ? '🟢' : oran >= 0.85 ? '🟡' : '🔴', bugun: bugunKisi[P.norm(k.ad)] || 0, teslim: teslimKisi[P.norm(k.ad)] || 0 };
    }).sort((a, c) => a.ilerleme - c.ilerleme);
    if (kl.length) {
      const dikkat = kl.filter(k => k.durum === '🔴' || k.durum === '🟡'), iyi = kl.filter(k => !(k.durum === '🔴' || k.durum === '🟡'));
      m += '\n🎯\n';
      [...iyi, ...dikkat].forEach(k => { m += '\n' + k.durum + ' *' + bas2(k.ad) + '* ' + yuzGoster(k.ilerleme) + '\n* ' + (k.bugun > 0 || k.teslim > 0 ? (k.bugun > 0 ? 'Satış +' + kFmt(k.bugun) : 'Satış yok') + (k.teslim > 0 ? ' · Teslim +' + kFmt(k.teslim) : '') : 'Ciro yok') + ' · *↻* `' + kFmt(k.gunluk) + '`\n'; });
      const yildiz = kl.slice().sort((a, c) => c.bugun - a.bugun)[0];
      if (yildiz && yildiz.bugun > 0) m += '\n✨Günün yıldızı: *' + bas2(yildiz.ad) + '*\n';
    }
    m += '\n> Rakamlar KDV hariç, *' + ayAd + (saat ? ' ' + saat : '') + '* kapanış verisidir.' + (kl.length ? ' Hedef yüzdeleri *teslim edilen* cirodur. *↻* haftalık izinler sonrası hedefe ulaşmak için günlük gereken ciro rakamını ifade etmektedir.' : '');
    kapMesaj = m;
  } catch (e) { hata = 'Kapanış mesajı hazırlanamadı: ' + (e && e.message); kapMesaj = ''; }
  yeniden();
}
let kapSatislar = [];
async function kapGetir() {
  const b = kopru(), bas = Date.parse(kapGun + 'T00:00:00+03:00'), bit = bas + 86400000;
  try {
    const sn = await b.getDocs(b.query(b.collection(b.db, 'sales'), b.where('ts', '>=', new Date(bas).toISOString()), b.where('ts', '<', new Date(bit).toISOString())));
    const sat = sn.docs.map(d => ({ ...d.data(), id: d.id })); sat.forEach(s => saleOnbellek.set(s.id, s)); kapSatislar = sat;
    const sv = await teslimAraligi(bas, bit), tsat = await satisGetir(sv.map(x => x.id)), t = {}; sv.forEach(x => { t[x.id] = x.teslimEdildi && x.teslimEdildi.t; });
    const A = ayar();
    kapRapor = { satilan: P.kapanisRaporu(sat.map(s => ({ sale: s, damga: P.damgaGecerli(s.prim), teslimT: Date.parse(s.ts) })), A, kapGun, urunBul, 'satis'),
      teslim: P.kapanisRaporu(tsat.map(s => ({ sale: s, damga: P.damgaGecerli(s.prim), teslimT: t[s.id] })), A, kapGun, urunBul, 'teslim') };
  } catch (e) { hata = 'Rapor alınamadı: ' + (e && e.message); kapRapor = null; }
  yeniden();
}
function noktaAyirParse(m) {
  return String(m || '').split(',').map(x => x.trim()).filter(Boolean).map(x => { const [ad, mk] = x.split('='); return { ad: String(ad || '').trim(), markalar: String(mk || '').split('|').map(y => y.trim()).filter(Boolean) }; }).filter(x => x.ad && x.markalar.length);
}
let noktaTaslak = null;
function noktaDomOku(liste) {
  document.querySelectorAll('[data-pa-nokta-ayir]').forEach(i => { const n = liste[Number(i.dataset.paNoktaAyir)]; if (n) { const a = noktaAyirParse(i.value); if (a.length) n.ayir = a; else delete n.ayir; } });
  document.querySelectorAll('[data-pa-nokta-harf]').forEach(i => { const n = liste[Number(i.dataset.paNoktaHarf)]; if (n) { const h = String(i.value || '').trim().toLocaleUpperCase('en-US'); if (h) n.harf = h; else delete n.harf; } });
}
async function noktaKaydet(domOku) {
  const liste = noktaTaslak || noktaListesi(); if (domOku !== false) noktaDomOku(liste);
  const adlar = liste.map(n => P.norm(n.ad)); if (new Set(adlar).size !== adlar.length) { hata = 'Aynı isimde iki nokta olamaz.'; return yeniden(); }
  const izinli = W._SN_HARFLER || 'ABCDEFGHJKLMNPRSTUVY', gor = {};
  for (const n of liste) { if (!n.harf) continue; if (!(n.harf.length === 1 && izinli.includes(n.harf))) { hata = n.ad + ': "' + n.harf + '" harfi kullanılamaz. Geçerli: ' + izinli.split('').join(' ') + ' (0, 1, I, O, Q, W, Z, X yasak).'; return yeniden(); } if (gor[n.harf]) { hata = '"' + n.harf + '" harfi iki noktaya verilmiş (' + gor[n.harf] + ', ' + n.ad + ').'; return yeniden(); } gor[n.harf] = n.ad; }
  try {
    await ayarKaydetBelge({ noktalar: liste, noktaKaynak: 'prim' }); taslak.noktalar = kopya(liste); taslak.noktaKaynak = 'prim'; noktaTaslak = null;
    // Eski sürümler (V11.95 canlı) aynı bilgiyi eski belgelerden okur → aynala (meta/magazaHarfleri, meta/sevkiyatTanimlar.noktalar)
    const b = kopru(), harfler = {}; liste.forEach(n => { if (n.harf) harfler[n.ad] = n.harf; });
    try { await b.setDoc(b.doc(b.db, 'meta', 'magazaHarfleri'), { harfler, ts: Date.now(), guncelleyen: (kullanici() || {}).Email || '' }); W._magazaHarfleri = harfler; try { localStorage.setItem('aygun_mharf', JSON.stringify({ ts: Date.now(), harfler })); } catch (_e) { /* yoksay */ } } catch (e) { console.warn('harf aynası:', e && e.message); }
    try { await b.setDoc(b.doc(b.db, 'meta', 'sevkiyatTanimlar'), { noktalar: liste.map(n => n.ad), ts: Date.now() }, { merge: true }); } catch (e) { console.warn('nokta aynası:', e && e.message); }
    mesaj = '✓ Noktalar ve harfler kaydedildi (satış formu, sevkiyat ve satış numarası aynı listeyi kullanır).';
  } catch (e) { hata = 'Kaydedilemedi: ' + (e && e.message); }
  yeniden();
}

// ═══ AYARLAR ═══
const yolAl = (o, y) => y.reduce((a, k) => (a == null ? a : a[k]), o);
const yolYaz = (o, y, v) => { let a = o; for (let i = 0; i < y.length - 1; i++) { if (a[y[i]] == null) a[y[i]] = {}; a = a[y[i]]; } a[y[y.length - 1]] = v; };
const gir = (yol, v, ek) => '<input class="pa-giris" inputmode="decimal" data-pa-yol="' + esc(JSON.stringify(yol)) + '" value="' + esc(v ?? '') + '"' + (ek || '') + '>';
const metin = (yol, v, ph, tip) => '<input class="pa-giris" type="' + (tip || 'text') + '" data-pa-yol="' + esc(JSON.stringify(yol)) + '" data-pa-metin="1" placeholder="' + esc(ph || '') + '" value="' + esc(v ?? '') + '">';
const onoff = (yol, v, ad) => '<label class="pa2-sw"><input type="checkbox" data-pa-yol="' + esc(JSON.stringify(yol)) + '" data-pa-kutu="1"' + (v ? ' checked' : '') + '><i></i><span>' + ad + '</span></label>';
// ── V12.6: SİMÜLASYON (kaydetmeden): aynı ay verisiyle farklı verimlilik kuralları → kim ne alır ──
function simulasyonHtml() {
  let h = '<div class="pa-kart pa-kaydir"><h4>Simülasyon: ödeme etkisi</h4>';
  if (!sonuc) return h + '<p class="pa-not">Önce <b>Hesap</b> sekmesinde bir ayı hesaplayın. Sonra burada, <b>kaydetmeden</b>, barem değişikliğinin toplam ödemeyi ve kişileri nasıl etkilediğini görürsünüz.</p></div>';
  let tv; try { tv = ayarTemizle(taslak).verimlilik; } catch (_e) { tv = {}; }
  const sc = [{ ad: 'Şu an kayıtlı', verimlilik: {} }, { ad: 'Taslak (ekrandaki)', verimlilik: tv }, { ad: 'Eski: sürekli çarpan', verimlilik: { mod: 'surekli', hedefTaban: 0, hedefBonus: 0, hedefKesintisiz: false, aylik: {} } }, { ad: 'Alternatif: verimlilik ÷ 85', verimlilik: { mod: 'v85', hedefTaban: 0, hedefBonus: 0, hedefKesintisiz: false, aylik: {} } }, { ad: 'Taslak, hedef ödülü olmadan', verimlilik: { ...tv, hedefBonus: 0, hedefKesintisiz: false, aylik: {} } }];
  const R = P.simulasyon({ kayitlar: sonKayitlar, ayar: ayar(), hedefler: hedefTaslak, ay, bugun: Date.now(), urunBul, duzeltmeler, donem: hesapDonem, gorunum: gorunumler[ay] || {} }, sc), taban = R.senaryolar[2].toplam;
  h += '<p class="pa-not"><b>' + esc(P.ayAdi(ay)) + '</b> verisiyle hesaplandı. "Eski" sütunu kıyas içindir: <b>eskiye göre</b> fark, taslağın maliyetini gösterir.</p>'
    + '<table class="pa-tab"><thead><tr><th>Kişi</th><th>Verim.</th><th>Hedef</th>' + sc.map(x => '<th>' + esc(x.ad) + '</th>').join('') + '</tr></thead><tbody>'
    + R.kisiler.map(k => '<tr><td>' + esc(k.ad) + '</td><td>' + PY(k.verimlilik) + '</td><td>' + (k.hedefYuzde > 0 ? PY(k.hedefYuzde) : '—') + '</td>' + k.hakedis.map((v, i) => '<td>' + TL(v) + '<br><small style="color:#71717a">oran %' + String(k.oran[i]).replace('.', ',') + (i > 0 && k.hakedis[2] ? ' · ' + (v - k.hakedis[2] >= 0 ? '+' : '−') + TL(Math.abs(v - k.hakedis[2])) : '') + '</small></td>').join('') + '</tr>').join('')
    + '<tr style="font-weight:800"><td>TOPLAM</td><td></td><td></td>' + R.senaryolar.map((x, i) => '<td>' + TL(x.toplam) + (i > 0 && taban > 0 ? '<br><small>eskiye göre ' + (x.toplam >= taban ? '+' : '−') + PY(Math.abs(x.toplam - taban) / taban * 100) + '</small>' : '') + '</td>').join('') + '</tr></tbody></table>'
    + '<p class="pa-not">Ayarlardaki değişiklikler <b>Ayarları kaydet</b> denene kadar uygulanmaz. Tabloyu yenilemek için: <button type="button" class="pa-btn gri" style="padding:4px 10px" data-pa-sim="1">↻ Güncelle</button></p></div>';
  return h;
}
function baremHtml(T) {
  const V = T.verimlilik, bl = V.baremler || [], M = V.aylik && V.aylik[ay] ? V.aylik[ay] : null, W2 = M || V, bp = M ? ['verimlilik', 'aylik', ay] : ['verimlilik'], ayAd = P.ayAdi(ay);
  const hg = Number(String(W2.hedef).replace(',', '.')), ng = Number(String(W2.nitelikli).replace(',', '.')), yz = v => (Math.round(v * 1000) / 10).toString().replace('.', ',');
  let h = '<div class="pa-kart"><h4>Verimlilik ve hedef ödülü</h4><p class="pa-not">Tek kural seti: <b>verimlilik %</b> = hedef payı × hedef gerçekleşmesi + nitelikli payı × nitelikli satış. Altta iki ödül seçeneği vardır: hedefi tutturana <b>kesinti yok</b> ve <b>ekstra %</b>.</p>'
    + '<div class="pa2-aysec' + (M ? ' on' : '') + '"><div><b>' + esc(ayAd) + '</b><small>' + (M ? 'Bu aya özel değerler kullanılıyor. Diğer aylar etkilenmez.' : 'Genel değerler kullanılıyor (tüm aylar).') + '</small></div><button type="button" class="pa-btn ' + (M ? 'gri' : '') + '" data-pa-aylik="' + (M ? 'sil' : 'ekle') + '">' + (M ? 'Genele dön' : 'Yalnız bu ay için değiştir') + '</button></div>'
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>Hedef payı <small>(0,65 = %65)</small></span>' + gir([...bp, 'hedef'], W2.hedef) + '</div>'
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>Nitelikli payı <small>(0,35 = %35)</small></span>' + gir([...bp, 'nitelikli'], W2.nitelikli) + '</div>'
    + (isFinite(hg) && isFinite(ng) ? '<p class="pa-not">Şu an: verimlilik = <b>%' + yz(hg) + ' hedef + %' + yz(ng) + ' nitelikli</b>' + (Math.abs(hg + ng - 1) > 0.001 ? ' · ⚠️ paylar toplamı 1 değil' : '') + '</p>' : '')
    + '<div class="pa2-odul"><div class="pa2-odul-b">🎯 Hedefi tutturana</div>'
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>Hedefin en az % kaçı tamamlanınca</span>' + gir([...bp, 'hedefEsik'], W2.hedefEsik ?? 100) + '</div>'
    + onoff([...bp, 'hedefKesintisiz'], W2.hedefKesintisiz === true, '<b>Verimlilik kesintisi uygulanmasın</b>')
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>Ekstra prim (%) <small>0 = yok</small></span>' + gir([...bp, 'hedefBonus'], W2.hedefBonus ?? 0) + '</div>'
    + '<p class="pa-not">Ekstra % yalnız <b>normal satış primine</b> eklenir; ⭐ özel ürün primine verilmez. Maliyeti kaydetmeden önce aşağıdaki simülasyonda görün.</p></div>'
    + '<div class="pa2-odul"><div class="pa2-odul-b">⚡ Verimlilik ödemesi (barem)</div><p class="pa-not">Barem, verimlilik yüzdesini <b>ödenen orana</b> çevirir. En alt eşiğin altı = ödeme yok. Barem tüm aylar için ortaktır.</p>'
    + '<div class="pa-sat" style="grid-template-columns:1fr 150px"><span>Yöntem</span><select class="pa-giris" data-pa-yol="' + esc(JSON.stringify(['verimlilik', 'mod'])) + '" data-pa-metin="1" data-pa-yeniden="1"><option value="barem"' + (V.mod === 'barem' || !V.mod ? ' selected' : '') + '>Kademeli barem</option><option value="surekli"' + (V.mod === 'surekli' ? ' selected' : '') + '>Sürekli (oran = verimlilik %)</option><option value="v85"' + (V.mod === 'v85' ? ' selected' : '') + '>Verimlilik ÷ 85</option></select></div>';
  if (V.mod === 'barem' || !V.mod) h += '<table class="pa-tab"><thead><tr><th>Verimlilik en az (%)</th><th>Ödenen oran (%)</th><th></th></tr></thead><tbody>' + bl.map((b, i) => '<tr><td style="width:110px">' + gir(['verimlilik', 'baremler', i, 'esik'], b.esik) + '</td><td style="width:110px">' + gir(['verimlilik', 'baremler', i, 'oran'], b.oran) + '</td><td><button type="button" class="pa-btn gri" style="padding:4px 9px" data-pa-barem-sil="' + i + '">✕</button></td></tr>').join('') + '</tbody></table><button type="button" class="pa-btn gri" style="margin-top:6px" id="pa-barem-ekle">＋ Kademe ekle</button>';
  h += '<div class="pa-sat" style="grid-template-columns:1fr 90px;margin-top:10px"><span>Hedefi tutturana en az ödenen oran (%) <small>0 = kapalı</small></span>' + gir(['verimlilik', 'hedefTaban'], V.hedefTaban) + '</div>'
    + '<p class="pa-not">Örn. taban 90: hedefini tamamlayan kişide verimlilik düşük çıksa bile ödeme en az %90 olur. Yukarıdaki "kesinti uygulanmasın" seçeneği bunun %100\'lük halidir.</p></div></div>';
  return h;
}
function gorunumAyarHtml(T) {
  const G = T.gorunum || {};
  return '<div class="pa-kart"><h4>Hizmet kalitesi</h4><p class="pa-not">Gizli müşteri / görünüm değerlendirmesi: yönetici <b>Hesap → kişi detayı</b>nda yüzde girer, hak edişten düşer. Her giriş kim/ne zaman ile kaydedilir, nedeni zorunludur, geri alınabilir. Personel yalnız "Hizmet kalitesi %95" görür.</p>'
    + onoff(['gorunum', 'acik'], G.acik !== false, '<b>Hizmet kalitesi açık</b>')
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>En çok kesinti (%)</span>' + gir(['gorunum', 'tavan'], G.tavan) + '</div>'
    + onoff(['gorunum', 'olumlu'], G.olumlu === true, 'Olumlu mod: uyumlu olana <b>ek %</b> verilebilsin')
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>En çok ek (%)</span>' + gir(['gorunum', 'bonusTavan'], G.bonusTavan) + '</div></div>';
}

// ── V12.8: ürün seçici (alttan açılan liste) — özel ürün primi için kod elle yazılmaz ──
const urunListesi = () => { try { return (W._primBridge && W._primBridge.urunler && W._primBridge.urunler()) || []; } catch (_e) { return []; } };
const uAlan = (u, ad) => { const k = Object.keys(u).find(x => P.norm(x) === ad); return k ? u[k] : ''; };
const uKod = u => String(u.Kod != null ? u.Kod : (u.kod != null ? u.kod : ''));
const uAd = u => String(uAlan(u, 'urun') || ''), uGam = u => String(Object.keys(u).filter(x => P.norm(x).includes('gam')).map(x => u[x])[0] || '');
// V14.25: koşullu feragat eşlik gamları ürün tablosundaki gerçek gam değerleriyle BİREBİR (harf/boşluk farkı yok sayılarak) eşleşmeli; eşleşmeyenler uyarı olarak listelenir, varsayım yapılmaz
function tamGamUyari(gamlar) {
  try {
    const mevcut = new Map(); urunListesi().forEach(u => { const g = String(u['Ürün Gamı'] || u['Urun Gami'] || u.gam || '').trim(); if (g) mevcut.set(P.tamGamNorm(g), g); });
    if (!mevcut.size) return '';
    const yok = gamlar.filter(g => !mevcut.has(P.tamGamNorm(g)));
    return yok.length ? '<br><small style="color:#b45309">⚠️ ürün tablosunda bu gam adı yok: ' + esc(yok.join(', ')) + '</small>' : '<br><small style="color:#166534">✓ gam adları ürün tablosuyla eşleşti</small>';
  } catch (_e) { return ''; }
}
// V14.26: yüklemede ürün tablosunda bulunmayan eşlik gamı varsa Uygula ENGELLENİR (sessizce kilitli kalan satır olmasın). Ürün tablosu okunamıyorsa kontrol yapılamaz, engellenmez.
function tamGamEngel(y) {
  try {
    const mevcut = new Set(); urunListesi().forEach(u => { const g = String(u['Ürün Gamı'] || u['Urun Gami'] || u.gam || '').trim(); if (g) mevcut.add(P.tamGamNorm(g)); });
    if (!mevcut.size || !y) return [];
    const yok = [];
    // V14.27: yalnız HİÇBİR gamı tabloyla eşleşmeyen satır engellenir (bu satır hiç açılamaz). Kısmen eşleşmeyen gamlar uyarıdır, engel değil: eşleşmeyen gam koşulu hiçbir zaman sağlamaz, yani satır yine KOŞULLU kalır (güvenli).
    [y.feragat, y.destek].forEach(z => { if (z && z.liste) z.liste.forEach(x => { if (x.durum === 'hata' || !x.e || !Array.isArray(x.e.eslikGam) || !x.e.eslikGam.length) return; if (x.e.eslikGam.some(g => mevcut.has(P.tamGamNorm(g)))) return; x.e.eslikGam.forEach(g => { if (yok.indexOf(g) < 0) yok.push(g); }); }); });
    return yok;
  } catch (_e) { return []; }
}
function urunAdi(kod) { const u = urunListesi().find(x => uKod(x) === String(kod).trim()); return u ? uAd(u) : ''; }
function normalPrimYazi(kod) { const u = urunListesi().find(x => uKod(x) === String(kod).trim()); if (!u) return ''; try { const x = P.urunPrimi(taslakAyar(), u, '1900-01-01'); return 'Normal prim ' + TL2(x.prim); } catch (_e) { return ''; } }
const taslakAyar = () => ayar();
function urunSecAc(idx) {
  const eski = document.getElementById('pa-urunsec-sheet'); if (eski) eski.remove();
  const liste = urunListesi(), kok = document.createElement('div'); kok.id = 'pa-urunsec-sheet'; kok.className = 'pa2-sheet';
  kok.innerHTML = '<div class="pa2-sheet-ic"><div class="pa2-sheet-tut"></div><div class="pa2-sheet-bas"><b>Ürün seç</b><button type="button" class="pa2-sheet-kapat" aria-label="Kapat">✕</button></div><input type="search" class="pa-giris pa2-sheet-ara" placeholder="Kod, ürün adı veya gam yazın…" autocomplete="off"><div class="pa2-sheet-liste"></div></div>';
  document.body.appendChild(kok);
  const ara = kok.querySelector('.pa2-sheet-ara'), lst = kok.querySelector('.pa2-sheet-liste'), kapat = () => kok.remove();
  const ciz = () => {
    const q = P.norm(ara.value), pr = q.split(/\s+/).filter(Boolean);
    const sonuc = (pr.length ? liste.filter(u => { const m = P.norm(uKod(u) + ' ' + uAd(u) + ' ' + uGam(u)); return pr.every(x => m.includes(x)); }) : liste).slice(0, 60);
    lst.innerHTML = sonuc.length ? sonuc.map(u => '<button type="button" class="pa2-sheet-u" data-kod="' + esc(uKod(u)) + '"><span class="pa2-su-ad">' + esc(uAd(u)) + '</span><span class="pa2-su-alt">' + esc(uKod(u)) + ' · ' + esc(uGam(u)) + ' · ' + TL(Number(u.Nakit) || 0) + '</span></button>').join('') : '<div class="pa-not" style="padding:18px;text-align:center">Ürün bulunamadı</div>';
  };
  ara.addEventListener('input', ciz); ciz(); setTimeout(() => { try { ara.focus(); } catch (_e) { /* */ } }, 60);
  kok.addEventListener('click', ev => {
    if (ev.target === kok || ev.target.closest('.pa2-sheet-kapat')) return kapat();
    const b = ev.target.closest('.pa2-sheet-u'); if (!b) return;
    const pg = String(idx).split(':'), e = taslak && (pg[0] === 'd' ? (taslak.destekler || []) : taslak.ekstra)[Number(pg[1])]; if (!e) return kapat();
    e.kod = b.dataset.kod; kapat(); yeniden();
  });
}

// Özel prim arşivi: süresi dolmuş veya elle arşive alınmış kayıtlar (hesapta kalır; vitrin/sepette görünmez)
const ozArsivMi = e => !!(e && (e.arsiv === true || (e.bit && e.bit < P.gunStr(Date.now()))));
function ozelHtml() { return duzenHtml() + topluHtml(); }
// ═══ V12.74 — TOPLU YÖNETİM: ⭐ Prim (puan) + 🏷 Ekstra indirimler (firma/marka) — tek Excel, iki sayfa; mevcutlar şablonla iner ═══
// Seçim anahtarları: 'p:<i>' (taslak.ekstra) · 'd:<i>' (taslak.destekler)
let ozSec = new Set(), ozYuk = null;   // seçili satırlar · yükleme önizlemesi {prim,destek,hata,arsivle}
async function xlsxSayfaOku(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf); let e = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65600); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Bu dosya .xlsx biçiminde değil.');
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const dos = {}, td = new TextDecoder();
  for (let k = 0; k < n; k++) { if (dv.getUint32(p, true) !== 0x02014b50) break; const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true); dos[td.decode(u8.subarray(p + 46, p + 46 + nl))] = { y: dv.getUint16(p + 10, true), c: dv.getUint32(p + 20, true), o: dv.getUint32(p + 42, true) }; p += 46 + nl + el + cl; }
  const oku = async ad => { const f = dos[ad]; if (!f) return null; const nl = dv.getUint16(f.o + 26, true), el = dv.getUint16(f.o + 28, true), b = u8.subarray(f.o + 30 + nl + el, f.o + 30 + nl + el + f.c); if (f.y === 0) return td.decode(b); return await new Response(new W.Blob([b]).stream().pipeThrough(new W.DecompressionStream('deflate-raw'))).text(); };
  const dom = x => new W.DOMParser().parseFromString(x, 'text/xml'), ss = [], ssx = await oku('xl/sharedStrings.xml');
  if (ssx) dom(ssx).querySelectorAll('si').forEach(si => { ss.push([...si.querySelectorAll('t')].map(t => t.textContent).join('')); });
  const wb = await oku('xl/workbook.xml'), rl = await oku('xl/_rels/workbook.xml.rels'); if (!wb) throw new Error('Çalışma kitabı okunamadı.');
  const hedef = {}; if (rl) dom(rl).querySelectorAll('Relationship').forEach(r => { hedef[r.getAttribute('Id')] = String(r.getAttribute('Target') || '').replace(/^\/?(xl\/)?/, 'xl/'); });
  const sayfalar = []; for (const sh of dom(wb).querySelectorAll('sheet')) {
    const ad = sh.getAttribute('name') || '', rid = sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'), yol = hedef[rid]; if (!yol) continue;
    const xml = await oku(yol); if (!xml) continue; const rows = [];
    dom(xml).querySelectorAll('row').forEach(r => {
      const satir = []; r.querySelectorAll('c').forEach(c => {
        const ref = c.getAttribute('r') || '', harf = ref.replace(/\d+/g, ''); let ci = 0; for (const ch of harf) ci = ci * 26 + (ch.charCodeAt(0) - 64); ci -= 1; if (ci < 0) ci = satir.length;
        const t = c.getAttribute('t'), v = c.querySelector('v'), is = c.querySelector('is');
        let val = ''; if (t === 'inlineStr' && is) val = [...is.querySelectorAll('t')].map(x => x.textContent).join(''); else if (v) val = t === 's' ? (ss[Number(v.textContent)] || '') : (t === 'str' || t === 'b' || t === 'e' ? v.textContent : Number(v.textContent));
        satir[ci] = val;
      }); rows[Number(r.getAttribute('r')) - 1 || rows.length] = Array.from(satir, x => x === undefined ? '' : x);
    });
    sayfalar.push({ ad, rows: Array.from(rows, r => r || []) });
  }
  return sayfalar;
}
function ozFormaGit() { setTimeout(() => { const f = $('pa-oz-form'); if (f && f.scrollIntoView) f.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 60); }
function ozDurum(e) { const bg = P.gunStr(Date.now()); return e.arsiv ? ['arsiv', '📁 Arşiv'] : (e.bit && e.bit < bg) ? ['bitti', '⚪ Bitti'] : (e.bas && e.bas > bg) ? ['bekl', '🟡 Başlamadı'] : e.aktif === false ? ['bitti', '⏸ Pasif'] : ['aktif', '🟢 Aktif']; }
const ozBitmis = e => ozArsivMi(e);
// V12.81: arama / süzgeç (ürün kodu, ad, ID, grup, açıklama · tür · durum · tarih aralığı)
const ozSay = { p: 0, f: 0, m: 0, o: 0 };
let ozSekme = 'f';   // V14.0: Uygulamalar'da tek seferde tek liste (p prim · f kâr feragati · m marka · o ödeme)
const ozLim = { p: 25, f: 25, m: 25, o: 15 };   // her listede ilk N satır; "Daha fazla" ile açılır
let ozAra = { q: '', tur: 'hepsi', durum: 'hepsi', bas: '', bit: '' };
const ozAraAktif = () => !!(ozAra.q.trim() || ozAra.tur !== 'hepsi' || ozAra.durum !== 'hepsi' || ozAra.bas || ozAra.bit);
const ozTr = x => String(x == null ? '' : x).toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/i̇/g, 'i');
function ozEsles(e, kind, ekMetin) {   // kind: 'p' prim · 'd' destek · 'o' ödeme
  if (!ozAraAktif()) return true; const A = ozAra;
  if (A.tur !== 'hepsi') { const t = kind === 'p' ? 'prim' : kind === 'o' ? 'odeme' : (e.tur === 'marka' ? 'marka' : 'firma'); if (t !== A.tur) return false; }
  if (A.durum !== 'hepsi') { const dk = ozDurum(e)[0]; const m = { aktif: 'aktif', yaklasan: 'bekl', biten: 'bitti', arsiv: 'arsiv' }[A.durum]; if (dk !== m) return false; }
  if (A.bas && e.bit && e.bit < A.bas) return false;
  if (A.bit && e.bas && e.bas > A.bit) return false;
  const q = ozTr(A.q).trim(); if (q) { const hay = ozTr([e.kod, e.id, e.grup, e.ad, e.aciklama, e.tur, urunAdi(e.kod), ekMetin].join(' ')); if (!q.split(/\s+/).every(w => hay.includes(w))) return false; }
  return true;
}
function ozAraHtml(say) {
  const A = ozAra, opt = (v, l, cur) => '<option value="' + v + '"' + (cur === v ? ' selected' : '') + '>' + l + '</option>';
  return '<div class="oz-ara"><div class="oz-ara-ust"><span class="oz-ara-ik">🔎</span><input type="search" id="pa-oz-q" class="oz-ara-q" placeholder="Ürün kodu, ürün adı, kampanya ID / grup, açıklama…" value="' + esc(A.q) + '" autocomplete="off">'
    + (ozAraAktif() ? '<button type="button" class="oz-ara-tem" data-pa-ozara="temizle">✕ Temizle</button>' : '') + '</div>'
    + '<div class="oz-chips">' + [['hepsi', 'Tümü'], ['aktif', '🟢 Aktif'], ['yaklasan', '🟡 Başlamadı'], ['biten', '⚪ Biten'], ['arsiv', '📁 Arşiv']].map(([v, l]) => '<button type="button" class="oz-chip' + (A.durum === v ? ' on' : '') + '" data-pa-ozchip="' + v + '">' + l + '</button>').join('') + '</div>'
    + '<details class="oz-ara-gel"' + (A.bas || A.bit ? ' open' : '') + '><summary>Tarihe göre süz</summary><div class="oz-ara-alt"><label>Bu tarihten sonra geçerli<input type="date" data-pa-ozaraf="bas" value="' + esc(A.bas) + '"></label><label>Bu tarihten önce başlayan<input type="date" data-pa-ozaraf="bit" value="' + esc(A.bit) + '"></label></div></details>'
    + (ozAraAktif() ? '<div class="oz-ara-say">' + say + '</div>' : '') + '</div>';
}
// V12.78: Ödeme kampanyaları — satırlar (Grup ID + tarih) bazında GRUPLANIR; bir grup tek kutu (yüzlerce ürün tek satırda)
function odGruplari() {
  const m = new Map(), L = taslak.odemeKamp || [];
  L.forEach((e, i) => { const k = [e.grup, e.tur, e.bas, e.bit, e.ad].join('|'); if (!m.has(k)) m.set(k, { e, idxs: [] }); m.get(k).idxs.push(i); });
  return [...m.values()].map(g => ({ ...g, arsiv: g.idxs.every(i => ozBitmis(L[i])), ornek: L[g.idxs[0]] }));
}
function topluListeO() {
  const G = odGruplari(), satir = (g, n) => {
    const e = g.ornek, [dk, dy] = ozDurum({ ...e, arsiv: g.arsiv }), an = 'o:' + n, kr = e.tur === 'kredi';
    const kart = e.kos.map(c => c.kart + ' ' + (c.erteleme ? c.erteleme + 'E' : '') + P.odemeTaksitYazi(c) + 'T').join(' · ');
    return '<label class="oz-sat oz-' + dk + '"><input type="checkbox" data-pa-ozsec="' + an + '"' + (ozSec.has(an) ? ' checked' : '') + '><span class="oz-k"><b>' + esc(e.ad || e.grup) + '</b><small>' + esc(kart) + ' · ' + g.idxs.length + ' ürün</small></span><span class="oz-t">' + esc(e.bas || '…') + '<br>' + esc(e.bit || '…') + '</span><span class="oz-p">' + (kr ? '<b>%' + esc(String(e.oran).replace('.', ',')) + '</b><small>🏦 Kredi desteği</small>' : '<b>TL</b><small>💳 Ödeme indirimi</small>') + '</span><span class="oz-d">' + dy + '</span></label>';
  };
  const OL = taslak.odemeKamp || [], L = G.map((g, n) => [g, n]).filter(([g]) => ozEsles({ ...g.ornek, arsiv: g.arsiv }, 'o', g.idxs.map(i => OL[i].kod).join(' ') + ' ' + g.ornek.kos.map(c => c.kart).join(' '))); ozSay.o = L.length; const akt = L.filter(([g]) => !g.arsiv), ars = L.filter(([g]) => g.arsiv);
  return '<div class="oz-grp" data-oz-grp="o"><div class="oz-bar"><label class="oz-hepsi"><input type="checkbox" data-pa-ozhepsi="o"> <b>💳 Ödeme kampanyaları (kart + taksit / kredi)</b></label><span class="oz-bt"><button type="button" class="pa-btn gri" data-pa-ozislem="bitir">⏱ Bugün bitir</button><button type="button" class="pa-btn gri" data-pa-ozislem="arsiv">📁 Arşive al</button></span></div>'
    + (akt.length ? akt.map(([g, n]) => satir(g, n)).join('') : '<p class="pa-not">Aktif / yaklaşan kayıt yok.</p>')
    + (ars.length ? '<details class="pa2-oz-arsiv" style="margin-top:8px"><summary style="cursor:pointer;font-weight:600">📁 Arşiv / biten (' + ars.length + ' grup)</summary><div class="oz-bar"><span class="oz-bt"><button type="button" class="pa-btn gri" data-pa-ozislem="geri">↩ Yeniden etkinleştir</button><button type="button" class="pa-btn gri" style="color:#c0392b" data-pa-ozislem="sil">🗑 Kalıcı sil</button></span></div>' + ars.map(([g, n]) => satir(g, n)).join('') + '</details>' : '') + '</div>';
}
function odOnTablo(y) {
  if (!y) return '';
  if (y.hata) return '<div class="oz-on oz-hata">⚠️ ' + esc(y.hata) + '</div>';
  const adlar = { yeni: '🆕 Yeni', guncelle: '✏️ Güncellenecek', hata: '⛔ Hatalı' }, gor = y.liste.filter(x => x.durum !== 'ayni'), kisa = gor.filter(x => x.durum === 'hata').concat(gor.filter(x => x.durum !== 'hata').slice(0, 30));
  return '<div class="oz-on"><b>💳 Ödeme kampanyaları sayfası</b><div class="oz-ozet"><span>🆕 ' + y.ozet.yeni + ' yeni</span><span>✏️ ' + y.ozet.guncelle + ' güncellenecek</span><span>＝ ' + y.ozet.ayni + ' aynı</span><span>⛔ ' + y.ozet.hata + ' hatalı</span><span>📁 ' + y.eksik.length + ' dosyada yok</span></div>'
    + '<div class="pa-kaydir"><table class="pa-tab" style="width:100%;font-size:.76rem"><thead><tr><th>Satır</th><th>Durum</th><th>Grup · Ürün</th><th>Tarih</th><th>Tutar / oran</th></tr></thead><tbody>'
    + kisa.map(x => '<tr class="oz-on-' + x.durum + '"><td>' + x.satir + '</td><td>' + adlar[x.durum] + (x.mesaj ? '<br><small>' + esc(x.mesaj) + '</small>' : '') + '</td><td><small>' + esc(x.e.grup) + '</small><br>' + esc(x.e.kod) + '</td><td><small>' + esc(x.e.bas) + '<br>' + esc(x.e.bit || '') + '</small></td><td>' + (x.e.tur === 'kredi' ? '%' + esc(String(x.e.oran).replace('.', ',')) : (Number(x.e.yuzde) > 0 ? 'fiyatın %' + esc(String(x.e.yuzde).replace('.', ',')) : TL(x.e.tutar))) + '</td></tr>').join('')
    + (gor.length > kisa.length ? '<tr><td colspan="5"><small>… ve ' + (gor.length - kisa.length) + ' satır daha (hepsi uygulanır)</small></td></tr>' : '') + '</tbody></table></div></div>';
}
function topluListe(gk) {   // V14.0: 'p' prim · 'f' kâr feragati (Aygun/firma) · 'm' marka
  const T = taslak, tur = gk === 'p' ? 'p' : 'd', dizi = gk === 'p' ? (T.ekstra || []) : (T.destekler || []), S = W._destekSayacGlobal || {};
  const L = dizi.map((e, i) => [e, i]).filter(([e]) => (gk === 'p' || (gk === 'm') === (e.tur === 'marka')) && ozEsles(e, tur)); ozSay[gk] = L.length;
  const gg = x => x ? x.slice(8, 10) + '.' + x.slice(5, 7) + '.' + x.slice(2, 4) : '…';
  const satir = ([e, i]) => {
    const [dk, dy] = ozDurum(e), an = tur + ':' + i, lim = tur === 'd' ? Number(e.limit) || 0 : 0, h = tur === 'd' ? S[P.destekHavuzE(e)] : null, ku = Number((h && h.kullanilan) || 0), pc = lim > 0 ? Math.min(100, Math.round(ku / lim * 100)) : 0;
    const ad = urunAdi(e.kod) || 'Ürün listede yok', alt = gk === 'p' ? esc(e.kod || '?') + (e.ad ? ' · ' + esc(e.ad) : '') : esc(e.kod || '?') + ' · ' + esc(e.id || '?') + (e.ad ? ' · ' + esc(e.ad) : '');
    const sag = gk === 'p' ? '<b>' + TL(e.tutar) + '</b><small>' + (e.mod === 'tekil' ? 'Tekil' : 'Üstüne') + ' / adet</small>' : '<b>' + TL(e.tutar) + '</b><small>' + (lim ? 'kalan ' + Math.max(0, lim - ku) + ' / ' + lim : 'adet sınırı yok') + '</small>';
    return '<label class="oz-sat oz-' + dk + '"><input type="checkbox" data-pa-ozsec="' + an + '"' + (ozSec.has(an) ? ' checked' : '') + '><span class="oz-k"><b>' + esc(ad) + '</b><small>' + alt + '</small></span><span class="oz-p">' + sag + '</span><button type="button" class="oz-duzelt" data-pa-ozduzen="' + an + '" title="Düzelt" aria-label="Düzelt">✏️</button>'
      + '<span class="oz-s2"><small>' + gg(e.bas) + ' → ' + gg(e.bit) + '</small>' + (dk === 'aktif' ? '' : '<em class="oz-dur">' + dy + '</em>') + '</span>' + (lim > 0 ? '<span class="oz-m' + (pc >= 100 ? ' dolu' : pc >= 70 ? ' az' : '') + '"><i style="width:' + pc + '%"></i></span>' : '') + '</label>';
  };
  const akt = L.filter(([e]) => !ozBitmis(e)), ars = L.filter(([e]) => ozBitmis(e)), baslik = { p: '⭐ Özel prim (puan)', f: '🏷 Kâr feragati (Aygun desteği)', m: '🏭 Marka desteği' }[gk];
  const gor = akt.slice(0, ozLim[gk]), kalan = akt.length - gor.length;
  return '<div class="oz-grp" data-oz-grp="' + tur + '"><div class="oz-bar"><label class="oz-hepsi"><input type="checkbox" data-pa-ozhepsi="' + tur + '"> <b>' + baslik + '</b></label><span class="oz-bt"><button type="button" class="pa-btn gri" data-pa-ozislem="bitir">⏱ Bugün bitir</button><button type="button" class="pa-btn gri" data-pa-ozislem="arsiv">📁 Arşive al</button></span></div>'
    + (gor.length ? gor.map(satir).join('') : '<p class="pa-not">Aktif / yaklaşan kayıt yok.</p>')
    + (kalan > 0 ? '<button type="button" class="oz-daha" data-pa-ozdaha="' + gk + '">▾ ' + kalan + ' kayıt daha göster</button>' : '')
    + (ars.length ? '<details class="pa2-oz-arsiv" style="margin-top:8px"' + (ars.some(([, i]) => ozSec.has(tur + ':' + i)) ? ' open' : '') + '><summary style="cursor:pointer;font-weight:600">📁 Arşiv / biten (' + ars.length + ')</summary><div class="oz-bar"><span class="oz-bt"><button type="button" class="pa-btn gri" data-pa-ozislem="geri">↩ Yeniden etkinleştir</button><button type="button" class="pa-btn gri" style="color:#c0392b" data-pa-ozislem="sil">🗑 Kalıcı sil</button></span></div>' + ars.slice(0, 60).map(satir).join('') + (ars.length > 60 ? '<p class="pa-not">… ve ' + (ars.length - 60) + ' arşiv kaydı daha (aramayla bulun).</p>' : '') + '</details>' : '') + '</div>';
}
function ozSekmeBar() {
  const T = taslak, S = W._destekSayacGlobal || {}, say = { p: 0, f: 0, m: 0, o: 0 }, dol = { f: 0, m: 0 };
  (T.ekstra || []).forEach(e => { if (!ozBitmis(e)) say.p++; });
  (T.destekler || []).forEach(e => { const g = e.tur === 'marka' ? 'm' : 'f'; if (ozBitmis(e)) return; say[g]++; const lim = Number(e.limit) || 0, h = S[P.destekHavuzE(e)]; if (lim > 0 && Number((h && h.kullanilan) || 0) >= lim) dol[g]++; });
  odGruplari().forEach(g => { if (!g.arsiv) say.o++; });
  const ara = ozAraAktif(), b = (k, ik, ad) => '<button type="button" class="oz-sk' + (ozSekme === k ? ' on' : '') + '" data-pa-ozsekme="' + k + '"><span class="oz-sk-i">' + ik + '</span><span class="oz-sk-a">' + ad + '</span><b>' + (ara ? ozSay[k] : say[k]) + '</b>' + (dol[k] ? '<em title="Adedi bitti">' + dol[k] + ' dolu</em>' : '') + '</button>';
  return '<div class="oz-sekme" role="tablist">' + b('f', '🏷', 'Kâr feragati') + b('p', '⭐', 'Özel prim') + b('m', '🏭', 'Marka') + b('o', '💳', 'Ödeme') + '</div>';
}
// V12.112: kampanya uyarıları — süresi biten, 3 gün içinde bitecek, adedi tükenen / azalan kampanyalar
function ozUyarilar(src) {
  const TT = src || taslak;
  const bg = P.gunStr(Date.now()), y3 = P.gunStr(Date.now() + 3 * 86400000), S = W._destekSayacGlobal || {}, L = [];
  const kontrol = (e, tur, i) => {
    if (!e || e.arsiv || e.aktif === false) return; const ad = tur === 'p' ? String(e.kod || '?') : String(e.id || '?') + ' · ' + String(e.kod || '?'), key = tur + ':' + i, basladi = !(e.bas && e.bas > bg);
    if (e.bit && e.bit < bg) L.push({ s: 'bitti', key, ad, tur, m: 'Süresi bitti (' + e.bit + '), hâlâ arşive alınmadı' });
    else if (basladi && e.bit && e.bit <= y3) L.push({ s: 'yaklasan', key, ad, tur, m: e.bit === bg ? 'Bugün bitiyor' : e.bit + ' tarihinde bitiyor' });
    if (tur === 'd' && Number(e.limit) > 0 && basladi && !(e.bit && e.bit < bg)) { const h = S[P.destekHavuzE(e)], ku = Number((h && h.kullanilan) || 0), kal = Number(e.limit) - ku;
      if (kal <= 0) L.push({ s: 'tukendi', key, ad, tur, m: 'Adet bitti (' + ku + '/' + e.limit + '), kampanya hâlâ açık' }); else if (ku > 0 && kal <= Math.max(1, Math.ceil(Number(e.limit) * 0.2))) L.push({ s: 'az', key, ad, tur, m: 'Az kaldı: ' + kal + ' adet (' + ku + '/' + e.limit + ')' }); }
  };
  (TT && TT.ekstra || []).forEach((e, i) => kontrol(e, 'p', i)); (TT && TT.destekler || []).forEach((e, i) => kontrol(e, 'd', i));
  return L;
}
function ozUyariRozet() { try { const L = ozUyarilar(), n = L.length, b = document.querySelector('.admin-tab[data-tab="uyg"]'); if (b) b.textContent = '🧩 Uygulamalar' + (n ? ' ⚠' + n : ''); } catch (_e) { /* yoksay */ } }
function ozUyariHtml() {
  const L = ozUyarilar(); if (!L.length) return '<div class="oz-uy oz-uy-ok">✅ Süresi biten, adedi tükenen ya da yakında bitecek kampanya yok.</div>';
  const grup = [['bitti', '⛔ Süresi bitti', 'Arşive alın; personel ekranında görünmeye devam edebilir.'], ['tukendi', '🚫 Adedi bitti', 'Kampanya hâlâ açık. Personel indirim vermeye çalışabilir, kapatın ya da limiti artırın.'], ['yaklasan', '⏳ 3 gün içinde bitiyor', 'Uzatılacaksa bitiş tarihini güncelleyin.'], ['az', '📉 Adedi azalıyor', 'Kalan adet %20 ve altında.']];
  const sec = L.filter(x => x.s === 'bitti' || x.s === 'tukendi').length;
  const ozt = grup.map(([k, bs]) => { const n = L.filter(x => x.s === k).length; return n ? bs.replace(/^\S+\s/, '') + ' ' + n : ''; }).filter(Boolean).join(' · ');
  return '<details class="oz-uy"><summary><b>⚠️ Kampanya uyarıları (' + L.length + ')</b><small>' + ozt + '</small></summary>' + grup.map(([k, bs, ac]) => { const r = L.filter(x => x.s === k); return r.length ? '<div class="oz-uy-g oz-uy-' + k + '"><div class="oz-uy-b">' + bs + ' · ' + r.length + '<small>' + ac + '</small></div>' + r.slice(0, 12).map(x => '<div class="oz-uy-s"><span>' + esc(x.ad) + '</span><small>' + esc(x.m) + '</small></div>').join('') + (r.length > 12 ? '<div class="oz-uy-s"><small>… ve ' + (r.length - 12) + ' kayıt daha</small></div>' : '') + '</div>' : ''; }).join('')
    + (sec ? '<button type="button" class="pa-btn gri" data-pa-ozuyar="sec">☑ Biten ve adedi tükenenleri seç (' + sec + ')</button><small> sonra ilgili bölümde “📁 Arşive al” / “⏱ Bugün bitir”</small>' : '') + '</details>';
}
function ozSayMetin(T) { const top = (T.ekstra || []).length + (T.destekler || []).length + odGruplari().length, bul = ozSay.p + ozSay.f + ozSay.m + ozSay.o; return '<b>' + bul + '</b> sonuç / ' + top + ' kayıt · 🏷 ' + ozSay.f + ' · ⭐ ' + ozSay.p + ' · 🏭 ' + ozSay.m + ' · 💳 ' + ozSay.o + ' <small>(sekmelerdeki sayılar arama sonucudur)</small>'; }
function topluHtml() {
  if (!document.getElementById('pa-ozuy-css')) { const st = document.createElement('style'); st.id = 'pa-ozuy-css'; st.textContent = '.oz-uy{border:1px solid #e5e9f2;border-radius:18px;padding:14px;margin:10px 0;background:#fff;box-shadow:0 8px 24px rgba(15,23,42,.06)}.oz-uy>b{display:block;margin-bottom:8px}.oz-uy-ok{background:#ecfdf5;border-color:#a7f3d0;color:#047857;font-weight:700;font-size:.85rem}.oz-uy-g{border-radius:12px;padding:9px 11px;margin:8px 0;font-size:.8rem}.oz-uy-bitti,.oz-uy-tukendi{background:#fff1f2;border:1px solid #fecdd3}.oz-uy-yaklasan,.oz-uy-az{background:#fffbeb;border:1px solid #fde68a}.oz-uy-b{font-weight:800}.oz-uy-b small{display:block;font-weight:500;color:#64748b;font-size:.72rem}.oz-uy-s{display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-top:1px dashed rgba(100,116,139,.25)}.oz-uy-s span{font-weight:700}.oz-uy-s small{color:#64748b;text-align:right}'; document.head.appendChild(st); }
  const T = taslak; ozUyariRozet(); const _og = odGruplari().length; [...ozSec].forEach(a => { const [t, i] = a.split(':'); if (t === 'o' ? Number(i) >= _og : !(t === 'p' ? T.ekstra : T.destekler || [])[Number(i)]) ozSec.delete(a); });
  const lp = topluListe('p'), lf = topluListe('f'), lm = topluListe('m'), lo = topluListeO(), aktifListe = { p: lp, f: lf, m: lm, o: lo }[ozSekme] || lf;
  return '<div class="pa-kart oz-toplu"><h4>📦 Kampanyalar ve özel puanlar</h4>' + ozUyariHtml()
    + '<p class="pa-not"><b>1)</b> Şablonu indir: <b>mevcut kampanyalar dolu gelir</b> (Prim · Kâr feragati · Ekstra indirimler (marka) · Ödeme kampanyaları sayfaları). <b>2)</b> Excel\'de düzelt / satır ekle. <b>3)</b> Yükle: yeni, değişen, aynı ve <b>dosyada olmayanlar</b> önizlemede görünür; dosyada olmayanlar isteğe bağlı olarak <b>arşive alınır</b>. Kalıcı olması için en alttaki <b>Kaydet</b>\'e basın.</p>'
    + '<div class="oz-yuk"><button type="button" class="pa-btn gri" id="pa-oz-sablon">📄 Şablonu indir (mevcutlarla)</button><input type="file" id="pa-oz-dosya" accept=".xlsx" class="pa-giris"><button type="button" class="pa-btn" id="pa-oz-yukle">📤 Yükle ve önizle</button></div>' + (ozYuk ? ozYukHtml() : '')
    + elleEkleBar() + '<div class="oz-secili"><span id="pa-oz-say">' + ozSec.size + ' seçili</span> · satırları işaretleyip ilgili bölümün düğmelerini kullanın</div>'
    + ozAraHtml(ozSayMetin(T)) + ozSekmeBar() + aktifListe
    + '<div class="pa-sat" style="grid-template-columns:1fr 120px;margin:10px 0"><span>🎯 <b>Fırsat satışı puanı</b> <small>(teklif en az 1 gün sonra satışa dönünce, teklifi veren personele)</small></span>' + gir(['firsatPuan'], T.firsatPuan || 0) + '</div>'
    + '<p class="pa-not" style="margin-top:8px">🏷 <b>Firma (feragat)</b> karlılıktan verilen özel fiyattır, mahsup faturasına girmez, "karlılık feragatı" raporunda görünür. 🏭 <b>Marka</b> sübvansiyonu mahsup raporuna girer. Adet limiti ÜRÜN başınadır (ID kampanya adıdır; mağaza geneli sayılır).</p></div>';
}
function ozOnTablo(y, ad, baslik) {
  if (!y) return '';
  const adlar = { yeni: '🆕 Yeni', guncelle: '✏️ Güncellenecek', ayni: '＝ Aynı', hata: '⛔ Hatalı' };
  if (y.hata) return '<div class="oz-on oz-hata">⚠️ ' + esc(y.hata) + '</div>';
  const urun = x => esc(x.e.kod) + '<br><small>' + esc(urunAdi(x.e.kod) || '') + (x.e.ad ? ' · ' + esc(x.e.ad) : '') + (x.e.eslikGam && x.e.eslikGam.length ? '<br><small>🔗 koşullu · ' + esc(x.e.eslikGam.join(', ')) + ' · en az ' + esc(String(x.e.eslikMin)) + ' ₺</small>' + tamGamUyari(x.e.eslikGam) : (P.tamKosulKayip && P.tamKosulKayip(x.e) ? '<br><b style="color:#b91c1c">⚠ Koşul kayıp: satış yapılmıyor. Excel\'i yeniden yükleyip Kaydet\'e basın.</b>' : '')) + '</small>';
  return '<div class="oz-on"><b>' + baslik + '</b><div class="oz-ozet"><span>🆕 ' + y.ozet.yeni + ' yeni</span><span>✏️ ' + y.ozet.guncelle + ' güncellenecek</span><span>＝ ' + y.ozet.ayni + ' aynı</span><span>⛔ ' + y.ozet.hata + ' hatalı</span><span>📁 ' + y.eksik.length + ' dosyada yok</span></div>'
    + '<div class="pa-kaydir"><table class="pa-tab" style="width:100%;font-size:.76rem"><thead><tr><th>Satır</th><th>Durum</th><th>' + (ad === 'p' ? 'Ürün' : 'ID · Ürün') + '</th><th>Tarih</th><th>' + (ad === 'p' ? 'Puan' : 'Tutar / limit') + '</th></tr></thead><tbody>'
    + y.liste.filter(x => x.durum !== 'ayni').map(x => '<tr class="oz-on-' + x.durum + '"><td>' + x.satir + '</td><td>' + adlar[x.durum] + (x.mesaj ? '<br><small>' + esc(x.mesaj) + '</small>' : '') + '</td><td>' + (ad === 'd' ? '<b>' + esc(x.e.id) + '</b> · ' : '') + urun(x) + '</td><td><small>' + esc(x.e.bas) + '<br>' + esc(x.e.bit || '') + '</small></td><td>' + (ad === 'p' ? esc(x.e.tutar) + '<br><small>' + (x.e.mod === 'tekil' ? 'Tekil' : 'Üstüne') + '</small>' : TL(x.e.tutar) + '<br><small>' + (x.e.tur === 'marka' ? 'marka' : 'firma') + (x.e.limit ? ' · limit ' + x.e.limit : '') + '</small>') + '</td></tr>').join('')
    + y.eksik.map(i => { const m = (ad === 'p' ? taslak.ekstra : taslak.destekler)[i]; return '<tr class="oz-on-eksik"><td>—</td><td>📁 Dosyada yok</td><td>' + (ad === 'd' ? '<b>' + esc(m.id) + '</b> · ' : '') + esc(m.kod) + '<br><small>' + esc(urunAdi(m.kod) || '') + (m.ad ? ' · ' + esc(m.ad) : '') + '</small></td><td><small>' + esc(m.bas || '…') + '<br>' + esc(m.bit || '…') + '</small></td><td>' + esc(m.tutar) + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
}
function ozYukHtml() {
  const y = ozYuk; if (y.hata) return '<div class="oz-on oz-hata">⚠️ ' + esc(y.hata) + '</div>';
  const ge = tamGamEngel(y);
  const top = (y.prim ? y.prim.ozet.yeni + y.prim.ozet.guncelle : 0) + (y.destek ? y.destek.ozet.yeni + y.destek.ozet.guncelle : 0) + (y.feragat ? y.feragat.ozet.yeni + y.feragat.ozet.guncelle : 0) + (y.odeme && !y.odeme.hata ? y.odeme.ozet.yeni + y.odeme.ozet.guncelle : 0), eks = (y.prim ? y.prim.eksik.length : 0) + (y.destek ? y.destek.eksik.length : 0) + (y.feragat ? y.feragat.eksik.length : 0) + (y.odeme && !y.odeme.hata ? y.odeme.eksik.length : 0);
  return ozOnTablo(y.prim, 'p', '⭐ Prim sayfası') + ozOnTablo(y.feragat, 'd', '🏷 Kâr feragati sayfası') + ozOnTablo(y.destek, 'd', y.feragat ? '🏭 Ekstra indirimler (marka) sayfası' : '🏷 Ekstra indirimler sayfası') + odOnTablo(y.odeme)
    + (eks ? '<label class="oz-arsivle"><input type="checkbox" id="pa-oz-arsivle"' + (y.arsivle ? ' checked' : '') + '> Dosyada olmayan <b>' + eks + '</b> kaydı arşive al (bugün biter; geçmiş satışlar etkilenmez)</label>' : '')
    + (ge.length ? '<div class="oz-on oz-hata">⛔ <b>Yüklenemez:</b> ürün tablosunda olmayan eşlik gamı: <b>' + esc(ge.join(', ')) + '</b><br><small>Gam adını ürün tablosundaki yazımla düzeltip dosyayı yeniden yükleyin.</small></div>' : '')
    + '<div class="oz-bt" style="margin:8px 0"><button type="button" class="pa-btn" id="pa-oz-uygula"' + (ge.length || !(top || eks) ? ' disabled' : '') + '>✅ Uygula</button><button type="button" class="pa-btn gri" id="pa-oz-vazgec">Vazgeç</button></div>';
}
async function ozYukle() {
  const f = $('pa-oz-dosya') && $('pa-oz-dosya').files[0]; if (!f) { hata = 'Önce .xlsx dosyasını seçin.'; return yeniden(); }
  try {
    const sf = await xlsxSayfaOku(await f.arrayBuffer()), bg = P.gunStr(Date.now()); ozYuk = { arsivle: true };
    const nrm = v => String(v || '').toLocaleLowerCase('tr').replace(/[^a-z0-9ığüşöç]/g, '');
    const odemeSf = sf.find(x => /[oö]deme/.test(nrm(x.ad))), feraSf = sf.find(x => /feragat/.test(nrm(x.ad))), sf0 = sf.filter(x => x !== odemeSf && x !== feraSf), destekSf = sf0.find(x => /ekstra|indirim|destek/.test(nrm(x.ad)) || (x.rows[0] || []).some(c => /^tur/.test(nrm(c).replace(/ü/g, 'u')))), primSf = sf0.find(x => x !== destekSf && (/prim/.test(nrm(x.ad)) || (x.rows[0] || []).some(c => /^uygulama/.test(nrm(c)))));
    if (primSf) ozYuk.prim = P.ozelYuklemeHazirla(primSf.rows, taslak.ekstra, bg);
    if (feraSf) ozYuk.feragat = P.destekYuklemeHazirla(feraSf.rows, taslak.destekler || [], bg, { tur: 'firma' });
    if (destekSf) ozYuk.destek = P.destekYuklemeHazirla(destekSf.rows, taslak.destekler || [], bg, feraSf ? { tur: 'marka' } : null);
    if (odemeSf) ozYuk.odeme = P.odemeYuklemeHazirla(odemeSf.rows, taslak.odemeKamp = taslak.odemeKamp || [], bg);
    if (!ozYuk.prim && !ozYuk.destek && !ozYuk.feragat && !ozYuk.odeme) ozYuk = { hata: 'Prim, Kâr feragati, Ekstra indirimler veya Ödeme kampanyaları sayfası bulunamadı. Şablonu indirip kullanın.' };
    hata = '';
  } catch (e) { ozYuk = { hata: 'Dosya okunamadı: ' + (e && e.message) }; }
  yeniden();
}
function ozIslem(tur, grp) {
  const bg = P.gunStr(Date.now()), dz = g => g === 'p' ? taslak.ekstra : g === 'o' ? (taslak.odemeKamp = taslak.odemeKamp || []) : (taslak.destekler = taslak.destekler || []), OG = grp === 'o' ? odGruplari() : null;
  const sec = grp === 'o' ? [...ozSec].map(a => a.split(':')).filter(([g, i]) => g === 'o' && OG[Number(i)]).flatMap(([, i]) => OG[Number(i)].idxs) : [...ozSec].map(a => a.split(':')).filter(([g, i]) => g === grp && dz(g)[Number(i)]).map(([g, i]) => Number(i));
  if (!sec.length) { hata = 'Önce bu bölümden satır işaretleyin.'; return yeniden(); }
  const D = dz(grp); let n = 0;
  if (tur === 'bitir') sec.forEach(i => { const e = D[i]; if (e.arsiv) return; if (!e.bit || e.bit > bg) e.bit = bg; n++; });
  else if (tur === 'arsiv') sec.forEach(i => { const e = D[i]; if (e.arsiv && e.bit && e.bit <= bg) return; e.arsiv = true; if (!e.bit || e.bit > bg) e.bit = bg; n++; });
  else if (tur === 'geri') sec.forEach(i => { const e = D[i]; if (!e.arsiv && !(e.bit && e.bit < bg)) return; delete e.arsiv; e.aktif = true; if (e.bit && e.bit < bg) e.bit = ''; n++; });
  else if (tur === 'sil') {
    const hedef = sec.filter(i => ozBitmis(D[i])); if (!hedef.length) { hata = 'Kalıcı silme yalnız arşivdeki / biten satırlar içindir.'; return yeniden(); }
    if (!confirm(hedef.length + ' kayıt KALICI silinsin mi?\n\n' + (grp === 'p' ? 'Bu tarih aralığında teslim edilmiş satışların hesabı da değişir (özel puanlar düşer). ' : '') + 'Genelde "Arşive al" yeterlidir.')) return;
    hedef.sort((a, b) => b - a).forEach(i => D.splice(i, 1)); n = hedef.length;
  }
  ozSec = new Set([...ozSec].filter(a => a.split(':')[0] !== grp)); mesaj = { bitir: '⏱ ' + n + ' satır bugün bitecek şekilde güncellendi.', arsiv: '📁 ' + n + ' satır arşive alındı.', geri: '↩ ' + n + ' satır yeniden etkinleştirildi — bitiş tarihini kontrol edin.', sil: '🗑 ' + n + ' satır silindi.' }[tur] + ' Kalıcı olması için en alttan Kaydet\'e basın.'; yeniden();
}
let ozDuzen = '', ozDuzenYeni = false;
function ozDiz(g) { return g === 'd' ? (taslak.destekler = taslak.destekler || []) : taslak.ekstra; }
function duzenHtml() {
  if (!ozDuzen) return '';
  const [g, is] = ozDuzen.split(':'), i = Number(is), e = ozDiz(g)[i]; if (!e) { ozDuzen = ''; return ''; }
  const yol = a => [g === 'd' ? 'destekler' : 'ekstra', i, a], J = a => esc(JSON.stringify(yol(a)));
  const ik = g === 'p' ? '⭐' : (e.tur === 'marka' ? '🏭' : '🏷'), tr = g === 'p' ? '⭐ Prim' : (e.tur === 'marka' ? '🏭 Marka desteği' : '🏷 Kâr feragati (Aygun desteği)');
  let h = '<div class="pa-kart pa-kaydir pa2-ozel" id="pa-oz-form"><h4>✏️ ' + (ozDuzenYeni ? 'Yeni kayıt' : 'Kaydı düzelt') + ' — ' + tr + '</h4><div class="pa2-oz-k"><div class="pa2-oz-ust"><span class="pa2-oz-yildiz">' + ik + '</span>' + onoff(yol('aktif'), e.aktif !== false, 'Aktif') + '</div>'
    + '<button type="button" class="pa2-urunsec" data-pa-urunsec="' + ozDuzen + '">' + (e.kod ? '<span class="pa2-us-kod">' + esc(e.kod) + '</span><span class="pa2-us-ad">' + esc(urunAdi(e.kod) || 'Ürün listede yok') + '</span><span class="pa2-us-prim">' + normalPrimYazi(e.kod) + '</span>' : '<span class="pa2-us-bos">🔎 Ürün seç (kod, ad veya gam ile ara)</span>') + '<span class="pa2-us-ok">›</span></button>';
  if (g === 'd') {
    h += '<div class="pa2-oz-g"><label><small>Destek türü</small><select class="pa-giris" data-pa-yol="' + J('tur') + '" data-pa-metin="1" data-pa-yeniden="1"><option value="firma"' + (e.tur !== 'marka' ? ' selected' : '') + '>🏷 Aygun (firma)</option><option value="marka"' + (e.tur === 'marka' ? ' selected' : '') + '>🏭 Marka sübvansiyonu</option></select></label><label><small>ID (kampanya adı; limit ürün başınadır)</small>' + metin(yol('id'), e.id, 'AYGOZEL') + '</label></div>'
      + '<div class="pa2-oz-g" style="grid-template-columns:1fr"><label><small>Ad (satış ekranı rozetinde görünür)</small>' + metin(yol('ad'), e.ad, 'Yıl sonu özel fiyat') + '</label></div>';
  } else h += '<div class="pa2-oz-g" style="grid-template-columns:1fr"><label><small>Açıklama (opsiyonel)</small>' + metin(yol('ad'), e.ad, 'Kampanya adı') + '</label></div>';
  h += '<div class="pa2-oz-g"><label><small>Başlangıç</small>' + metin(yol('bas'), e.bas, '', 'date') + '</label><label><small>Bitiş</small>' + metin(yol('bit'), e.bit, '', 'date') + '</label></div>';
  if (g === 'p') h += '<div class="pa2-oz-g pa2-oz-2"><label><small>Tutar (₺ / adet)</small>' + gir(yol('tutar'), e.tutar, ' placeholder="250"') + '</label><label><small>Uygulama şekli</small><select class="pa-giris" data-pa-yol="' + J('mod') + '" data-pa-metin="1" data-pa-yeniden="1"><option value="ek"' + (e.mod !== 'tekil' ? ' selected' : '') + '>➕ Normal primin ÜSTÜNE</option><option value="tekil"' + (e.mod === 'tekil' ? ' selected' : '') + '>🎯 Normal prim YERİNE</option></select></label></div>'
    + '<div class="pa2-oz-ip">' + (e.mod === 'tekil' ? '<b>Tekil:</b> normal prim yok sayılır; satış yalnız <b>' + esc(e.tutar || 0) + ' ₺ / adet</b> getirir.' : '<b>Ek:</b> normal prim + <b>' + esc(e.tutar || 0) + ' ₺ / adet</b>.') + ' Personele puan olarak yansır.</div>';
  else h += '<div class="pa2-oz-g pa2-oz-2"><label><small>Tutar (₺ / adet)</small>' + gir(yol('tutar'), e.tutar, ' placeholder="2500"') + '</label><label><small>Adet limiti (boş = sınırsız)</small>' + gir(yol('limit'), e.limit, ' placeholder="3"') + '</label></div>'
    + '<div class="pa2-oz-ip">' + (e.tur === 'marka' ? '<b>Marka sübvansiyonu:</b> fiyattan <b>' + esc(e.tutar || 0) + ' ₺</b> düşer, marka mahsup raporuna girer.' : '<b>Firma desteği:</b> fiyattan <b>' + esc(e.tutar || 0) + ' ₺</b> düşer; mahsup faturasına girmez, karlılık feragatında görünür.') + '</div>';
  return h + '<div class="oz-bt" style="margin-top:10px;display:flex;gap:8px"><button type="button" class="pa-btn" id="pa-oz-tamam">✓ Tamam</button><button type="button" class="pa-btn gri" id="pa-oz-iptal">' + (ozDuzenYeni ? 'Vazgeç' : 'Kapat') + '</button></div></div></div>';
}
function elleEkleBar() {
  return '<div class="oz-elle"><span>✍️ Elle ekle</span><button type="button" class="pa-btn gri" data-pa-ozyeni="p">⭐ Prim</button><button type="button" class="pa-btn gri" data-pa-ozyeni="firma">🏷 Kâr feragati</button><button type="button" class="pa-btn gri" data-pa-ozyeni="marka">🏭 Marka desteği</button></div>';
}
function ozelKuralHtml() {
  const T = taslak || {};
  return '<div class="pa-kart oz-kural"><h4>Özel puan kuralları</h4><p class="pa-not">Şirketi zarara sokan kullanımı önlemek için ⭐ özel puan şu durumlarda <b>verilmez</b> (satış normal primle hesaplanır):</p>'
    + '<ul class="oz-kl"><li><b>Kâr feragatli fiyat uygulanmışsa</b> (Aygun desteği ya da aşağıdaki feragat ID\'si)</li><li><b>Özel puanlı ürün tek başına</b> satılıyorsa (sepette aşağıdaki tutardan fazla başka ürün yok)</li><li>Satışta özel puanlı ürün sayısı <b>aşağıdaki sınırı</b> aşıyorsa (fazlası normal prim)</li><li><b>Aynı müşteriye aynı gün</b> birden çok satış yapılıp sınır aşılıyorsa (satışı bölmek işe yaramaz)</li></ul>'
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>Özel puan için sepette en az kaç ₺ başka ürün olmalı <small>(0 = bu kural kapalı)</small></span>' + gir(['ozelDigerMin'], T.ozelDigerMin == null ? 250 : T.ozelDigerMin) + '</div>'
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>Bir satışta özel puan verilecek toplam adet <small>(0 = sınırsız)</small></span>' + gir(['ozelToplamAdet'], T.ozelToplamAdet == null ? 1 : T.ozelToplamAdet) + '</div>'
    + '<p class="pa-not" style="margin-top:8px">Kâr feragati sayılan ⌗ bağımsız destek ID\'leri (virgülle). Aygun (firma) desteği zaten feragattir.</p>' + metin(['feragatKodlari'], T.feragatKodlari == null ? 'KARFERGT' : T.feragatKodlari, 'KARFERGT')
    + '<p class="pa-not" style="margin-top:8px">Ürüne özel sınır — aynı üründen özel puan verilecek en çok adet. Biçim: <b>KOD=adet</b>, birden fazlaysa virgülle.</p>' + metin(['ozelAdetMetin'], T.ozelAdetMetin, 'SCREENSAVER150ML=1')
    + '<p class="pa-not" style="margin-top:8px">Bu kurallar yalnız yeni satışlara işler; geçmiş satışların primi değişmez.</p></div>'
    + '<div class="pa-kart oz-kural"><h4>Aksesuar sınırı</h4><p class="pa-not">Aksesuar doldurularak puan şişirilmesini önler. Yalnız yeni satışlara işler.</p>'
    + onoff(['feragatAksesuarTavan', 'aktif'], !!(T.feragatAksesuarTavan && T.feragatAksesuarTavan.aktif), 'Kâr feragatli satışta aksesuar primi sınırlı olsun')
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>Aksesuar primi toplam primin en çok yüzde kaçı olsun <small>(25 = dörtte biri)</small></span>' + gir(['feragatAksesuarTavan', 'oran'], T.feragatAksesuarTavan && T.feragatAksesuarTavan.oran != null ? T.feragatAksesuarTavan.oran : 25) + '</div>'
    + onoff(['aksesuarListeTabani', 'aktif'], !!(T.aksesuarListeTabani && T.aksesuarListeTabani.aktif), 'Aksesuar primi liste fiyatını aşmasın (anlaşılan tutar artışı / pazarlık fazlası aksesuara yazılmaz)')
    + onoff(['aksesuarIlkSonrasi', 'aktif'], !!(T.aksesuarIlkSonrasi && T.aksesuarIlkSonrasi.aktif), 'Feragatsiz satışta 2. ve sonraki aksesuar ayrı puan getirmesin (fiyatı 1. aksesuardan düşer)')
    + onoff(['tamamlayiciFirsat', 'aktif'], !!(T.tamamlayiciFirsat && T.tamamlayiciFirsat.aktif), 'Tamamlayıcı Fırsat açık olsun (telefon/tablet feragatı yanına aksesuar alınca geçerli olur; kapalıyken koşullu satırlar sepette görünmez)')
    + onoff(['tamamlayiciFirsat', 'golge'], !!(T.tamamlayiciFirsat && T.tamamlayiciFirsat.golge), 'Tamamlayıcı Fırsat gölge mod (kapalıyken bile "çalışsaydı ne olurdu" kaydı tutulur, fiyat ve puan değişmez)') + '</div>';
}
function ozelSekmeHtml() {
  const IKo = {};
  let h = '<div class="pa2-baslik"><h3>Özel prim ve destekler</h3><p>Tarih aralığında ek/tekil prim, Aygun (firma) ve marka desteği. Toplu Excel ya da elle giriş; değişiklikler en altta <b>Kaydet</b> ile uygulanır.</p></div>' + ozelKuralHtml() + ozelHtml();
  h += '<div class="pa2-kaydet"><button type="button" class="pa2-btn kirmizi" id="pa-ayar-kaydet" style="width:100%;min-height:48px">💾 Kaydet</button></div>';
  return h.replace(/<h4>([^<]+)<\/h4>/g, (m, a2) => IKo[a2] ? '<h4><span class="pa2-ik">' + IKo[a2] + '</span>' + a2 + '</h4>' : m);
}
function ayarHtml() {
  const T = taslak, urunGamlari = (() => { try { const l = (W._primBridge && W._primBridge.urunler && W._primBridge.urunler()) || []; const s = new Set(); l.forEach(p => { const k = Object.keys(p).find(x => P.norm(x).includes('gam')); if (k && p[k]) s.add(String(p[k]).trim()); }); return [...s]; } catch (_e) { return []; } })();
  const tanimsiz = urunGamlari.filter(g => !Object.keys(T.gamlar).some(x => P.norm(x) === P.norm(g)) && !Object.keys(T.gamKategori).some(x => P.norm(x) === P.norm(g) && T.gamKategori[x]) && !Object.keys(T.kategoriler).some(x => P.norm(x) === P.norm(g)) && P.norm(g) !== 'sigorta');
  let h = '<div class="pa2-baslik"><h3>Ayarlar</h3><p>Oranlar, kurallar ve hedefler. Değişiklikler en altta <b>Ayarları kaydet</b> ile uygulanır.</p></div>'
    + '<div class="pa2-ilke"><b>💡 Hesap ilkeleri</b><ul><li><b>Prim bazı: nakit satış fiyatı</b> (vade farkı / komisyon prim bazına girmez).</li><li><b>Kampanya indirimleri</b> (⌗ ⎇ ❖ — marka karşılar) şirkete zarar sayılmaz; fazla-indirim kesintisine ve "sorunlu" işaretine <b>girmez</b>.</li><li><b>Şirkete zarar veren indirim</b> = satır indirimi + alt indirim + pazarlık + elle fiyat çekme (teklif taslağındaki düşüşler). Şelale yalnız bu tutarı en yüksek primli kalemden düşer.</li></ul></div>'
    + '<div class="pa-kart"><h4>Genel</h4>'
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>Varsayılan KDV (%)</span>' + gir(['kdv'], T.kdv) + '</div>'
    + onoff(['golge'], T.golge, '<b>Gölge mod</b> (indirim kesintisi personele uygulanmaz; ilk ay)') + onoff(['disSay'], T.disSay !== false, '<b>Dış ödeme (Samsung ❖ / 3P) sepet fiyatıyla sayılır</b> (müşteri firmaya ödese de prim ve hedef sepet tutarından)') + onoff(['selale'], T.selale !== false, '<b>Şelale dağıtımı</b> (indirim/eksik tutar <b>en yüksek primli kalemden</b> düşer, kalem en az 1 ₺; fazla tutar en yüksek primli kaleme eklenir). Kapalı: liste oranında paylaşım') + onoff(['sevkiyatsizSay'], T.sevkiyatsizSay === true, 'Sevkiyat kaydı <b>hiç açılmamış</b> satışları (elden/aksesuar) satış tarihiyle <b>say</b>') + onoff(['personelEkran'], T.personelEkran === true, 'Personelde <b>Skor Kartım</b> ve sepet koçluğu <b>açık</b> (kapalıyken personel hiçbir şey görmez)')
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>Personel ekranında puan katsayısı <small>(1 ₺ hak ediş = kaç puan; örn. 0,1)</small></span>' + gir(['puanKatsayisi'], T.puanKatsayisi) + '</div>'
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>İndirim: ekip ortalamasının her 1 puan üstü, prim kesintisi (%)</span>' + gir(['indirim', 'k'], T.indirim.k) + '</div>'
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>İndirim katsayısı en az (0–1)</span>' + gir(['indirim', 'alt'], T.indirim.alt) + '</div>'
    + '<p class="pa-not">Ay içi hedef dağılımı (%): 1–10. gün · 11–20. gün · 21–son gün</p><div class="pa-sat" style="grid-template-columns:1fr 1fr 1fr">' + [0, 1, 2].map(i => gir(['donem', i, 'pay'], T.donem[i] ? T.donem[i].pay : '')).join('') + '</div></div>';
  h += baremHtml(T) + gorunumAyarHtml(T) + destekAyarHtml(T) + simulasyonHtml();
  const katAdlari = Object.keys(T.kategoriler), secKat = (yol, v) => '<select class="pa-giris" style="width:auto" data-pa-yol="' + esc(JSON.stringify(yol)) + '" data-pa-metin="1"><option value="">— kategori seçin —</option>' + katAdlari.map(c => '<option value="' + esc(c) + '"' + (c === v ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select>';
  h += '<div class="pa-kart"><h4>🎟️ İndirim sınırı ve yönetici kodu</h4><p class="pa-not">Personelin verdiği indirim (pazarlık, elle fiyat, alt indirim), <b>kampanya sonrası fiyata</b> göre aşağıdaki sınırı aşarsa satış, yönetici kodu girilmeden onaylanamaz. Sınır ürün/gam/kategori düzeyinde ayrı verilebilir (aşağıdaki tablolardaki <b>Maks. ind. %</b>); boş olanlar genel sınırı kullanır. Yöneticiler (admin) sınırsızdır.</p>'
    + onoff(['indirimLimit', 'aktif'], T.indirimLimit && T.indirimLimit.aktif, '<b>İndirim sınırı açık</b>')
    + onoff(['indirimLimit', 'adminDahil'], T.indirimLimit && T.indirimLimit.adminDahil, '<b>Admin de sınıra tabi olsun</b> (yalnız test için; kendi hesabınla denemek istersen aç, sonra kapat)')
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>Genel maks. indirim (%)</span>' + gir(['indirimLimit', 'genel'], T.indirimLimit && T.indirimLimit.genel) + '</div>'
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>Kod geçerlilik süresi (dk)</span>' + gir(['indirimLimit', 'sureDk'], T.indirimLimit && T.indirimLimit.sureDk) + '</div>'
    + '<p class="pa-not" style="margin-top:8px">Yönetici kodunu ana ekrandaki <b>Kod üret</b> bölümünden üretirsiniz; buradan üretilmez.</p></div>';
  h += '<div class="pa-kart pa-kaydir"><h4>Kategori oranları</h4><p class="pa-not">Prim = KDV\'siz satış × oran. Oran <b>kategoriye</b> göre uygulanır (eski Excel ile aynı). <b>Nitelikli</b> kategoriler verimlilikte sayılır; <b>verimsiz</b> (IT/Elektronik) sayılmaz. KDV boşsa varsayılan kullanılır.</p>'
    + '<table class="pa-tab"><thead><tr><th>Kategori</th><th>Grup</th><th>Oran %</th><th>KDV %</th><th title="Personelin verebileceği en yüksek indirim (kampanya sonrası fiyata göre). Boşsa genel limit.">Maks. ind. %</th></tr></thead><tbody>'
    + katAdlari.map(c => { const x = T.kategoriler[c]; return '<tr><td>' + esc(c) + '</td><td><select class="pa-giris" style="width:auto" data-pa-yol="' + esc(JSON.stringify(['kategoriler', c, 'grup'])) + '" data-pa-metin="1"><option value="nitelikli"' + (x.grup !== 'verimsiz' ? ' selected' : '') + '>Nitelikli</option><option value="verimsiz"' + (x.grup === 'verimsiz' ? ' selected' : '') + '>Verimsiz</option></select></td><td style="width:70px">' + gir(['kategoriler', c, 'oran'], x.oran) + '</td><td style="width:60px">' + gir(['kategoriler', c, 'kdv'], x.kdv ?? '') + '</td><td style="width:70px">' + gir(['kategoriler', c, 'maxInd'], x.maxInd ?? '') + '</td></tr>'; }).join('')
    + '</tbody></table></div>';
  h += '<div class="pa-kart pa-kaydir"><h4>Ürün gamı → kategori</h4><p class="pa-not">Üründe yazan <b>Ürün Gamı</b> (Blender, Ütü, Tv…) hangi kategoriye giriyor. Yeni bir gam gelirse aşağıdaki düğmeyle ekleyip kategorisini seçin; seçilmezse "tanımsız" uyarısı çıkar.</p>'
    + (tanimsiz.length ? '<div class="pa-uyari">Ürün listesinde olup kategorisi olmayan gamlar: ' + tanimsiz.map(g => '<button type="button" class="pa-btn gri" style="padding:4px 10px;margin:2px" data-pa-gam-ekle="' + esc(g) + '">＋ ' + esc(g) + '</button>').join('') + (tanimsiz.length > 1 ? '<div style="margin-top:6px"><button type="button" class="pa-btn" data-pa-gam-hepsi="' + esc(JSON.stringify(tanimsiz)) + '">＋ Hepsini listeye ekle (' + tanimsiz.length + ')</button></div>' : '') + '</div>' : '')
    + '<table class="pa-tab"><thead><tr><th>Gam</th><th>Kategori</th><th></th></tr></thead><tbody>'
    + Object.keys(T.gamKategori).sort((a, b) => a.localeCompare(b, 'tr')).map(g => '<tr><td>' + esc(g) + '</td><td>' + secKat(['gamKategori', g], T.gamKategori[g]) + '</td><td><button type="button" class="pa-btn gri" style="padding:4px 9px" data-pa-gam-sil="' + esc(g) + '">✕</button></td></tr>').join('')
    + '</tbody></table><div class="pa-sat" style="grid-template-columns:1fr auto;margin-top:8px"><input class="pa-giris" id="pa-gam-yeni" placeholder="Yeni gam adı"><button type="button" class="pa-btn" id="pa-gam-yeni-ekle">＋ Gam ekle</button></div>'
    + '<p class="pa-not" style="margin-top:10px"><b>Toplu yükleme:</b> Excel\'den iki sütunu (Gam, Kategori) kopyalayıp aşağı yapıştırın; her satır "Gam ⇥ Kategori" olmalı (sekme, ; veya = ayracı olur). Kategori adı yukarıdaki kategorilerden biriyle aynı olmalı.</p><textarea class="pa-giris" id="pa-gam-toplu" rows="5" placeholder="Blender;Küçük Ev Aletleri&#10;Tv;Elektronik" style="width:100%"></textarea><div style="margin-top:6px"><button type="button" class="pa-btn" id="pa-gam-toplu-btn">⬆ Toplu işle</button></div>'
    + (Object.keys(T.gamlar).length ? '<p class="pa-not">Gama özel istisnalar (kategori oranını ezer) — sütunlar: oran %, maks. indirim %:</p><table class="pa-tab"><tbody>' + Object.keys(T.gamlar).map(g => '<tr><td>' + esc(g) + '</td><td style="width:70px">' + gir(['gamlar', g, 'oran'], T.gamlar[g].oran) + '</td><td style="width:70px" title="Maks. indirim %">' + gir(['gamlar', g, 'maxInd'], T.gamlar[g].maxInd ?? '') + '</td><td><button type="button" class="pa-btn gri" style="padding:4px 9px" data-pa-gamozel-sil="' + esc(g) + '">✕</button></td></tr>').join('') + '</tbody></table>' : '')
    + '<p class="pa-not">Hiç tanımı bulunamayan ürünler için varsayılan oran:</p><div class="pa-sat" style="grid-template-columns:1fr 70px 1fr 70px"><span>Nitelikli %</span>' + gir(['grupOran', 'nitelikli'], T.grupOran.nitelikli) + '<span>Verimsiz %</span>' + gir(['grupOran', 'verimsiz'], T.grupOran.verimsiz) + '</div></div>';
  h += '<div class="pa-kart"><h4>Sigorta / kasko / hizmet</h4><p class="pa-not">SC+ sigorta gibi hizmetler <b>nitelikli</b> sayılır. Prim: oran (%) <b>veya</b> sabit tutar (₺ / adet; sabit doluysa o kullanılır). Girilmezse sigorta primi 0 olur.</p>'
    + '<div class="pa-sat" style="grid-template-columns:1fr 90px"><span>Oran (%)</span>' + gir(['sigorta', 'oran'], T.sigorta.oran) + '</div><div class="pa-sat" style="grid-template-columns:1fr 90px"><span>Sabit tutar (₺ / adet)</span>' + gir(['sigorta', 'sabit'], T.sigorta.sabit) + '</div><div class="pa-sat" style="grid-template-columns:1fr 90px"><span>KDV (%)</span>' + gir(['sigorta', 'kdv'], T.sigorta.kdv) + '</div></div>';
  h += '<div class="pa-kart pa-kaydir"><h4>Ürüne özel oran / KDV</h4><p class="pa-not">Gam kuralını ezer. Boş bırakılan alan gam değerini kullanır.</p><table class="pa-tab"><thead><tr><th>Ürün kodu</th><th>Oran %</th><th>KDV %</th><th></th></tr></thead><tbody>'
    + Object.keys(T.urunler).map(k => '<tr><td>' + esc(k) + '</td><td style="width:70px">' + gir(['urunler', k, 'oran'], T.urunler[k].oran ?? '') + '</td><td style="width:60px">' + gir(['urunler', k, 'kdv'], T.urunler[k].kdv ?? '') + '</td><td><button type="button" class="pa-btn gri" style="padding:4px 9px" data-pa-urun-sil="' + esc(k) + '">✕</button></td></tr>').join('')
    + '</tbody></table><div class="pa-sat" style="grid-template-columns:1fr auto;margin-top:8px"><input class="pa-giris" id="pa-urun-yeni" placeholder="Ürün kodu"><button type="button" class="pa-btn" id="pa-urun-ekle">＋ Ekle</button></div></div>';
  const kisiler = (kisiListesi || []).slice();   // V12.3: yalnız rolü 'satis' olanlar (destek/admin ve eski hedefli kişiler listelenmez; kayıtlı hedefleri silinmez)
  const hedefH = (() => {
    const n = P.ayGunSayisi(ay), bugunG = P.gunStr(Date.now()), buAy = bugunG.slice(0, 7) === ay, g0 = buAy ? Number(bugunG.slice(8)) : 0;
    const satir = k => {
      const x = hedefTaslak[k.email] || {}, ozel = x.aylik && x.aylik[ay] != null && x.aylik[ay] !== '' ? sayi(x.aylik[ay]) : 0, hdf = ozel > 0 ? ozel : sayi(x.tutar), T = ayTahmin(k, x), acik = acikHedef === k.email;
      const yz = !T.yok && hdf > 0 ? T.tahmin / hdf * 100 : 0, sinif = T.yok ? 'yok' : hdf > 0 ? (yz >= 100 ? 'iyi' : yz >= 85 ? 'sinir' : 'geri') : '';
      let h = '<div class="pa2-hd' + (acik ? ' acik' : '') + '"><button type="button" class="pa2-hd-ust" data-pa-hedefac="' + esc(k.email) + '"><span class="pa2-hd-ad">' + esc(k.ad) + '</span><span class="pa2-hd-h">' + (hdf > 0 ? TL(hdf) : '<i>hedef yok</i>') + '</span><span class="pa2-tahmin ' + sinif + '">' + (T.yok ? esc(T.yok) : '<b>' + TL(T.tahmin) + '</b>' + (hdf > 0 ? '<small>%' + Math.round(yz) + '</small>' : '')) + '</span><span class="pa2-hd-ok">' + (acik ? '▴' : '▾') + '</span></button>';
      if (!acik) return h + '</div>';
      const izin = izinTam(x, ay, n), hz = Array.isArray(x.haftaIzin) ? x.haftaIzin : [];
      h += '<div class="pa2-hd-det"><div class="pa2-hd-alan"><label>Her ay hedefi (₺)</label><input class="pa-giris" inputmode="decimal" data-pa-hedef="' + esc(k.email) + '" data-pa-ad="' + esc(k.ad) + '" value="' + esc(x.tutar ?? '') + '"></div>'
        + '<div class="pa2-hd-alan"><label>' + esc(P.ayAdi(ay)) + ' için özel hedef <small>(isteğe bağlı)</small></label><input class="pa-giris" inputmode="decimal" data-pa-hedef-ay="' + esc(k.email) + '" data-pa-ad="' + esc(k.ad) + '" value="' + esc(x.aylik && x.aylik[ay] != null ? x.aylik[ay] : '') + '"></div>'
        + '<div class="pa2-hd-alan"><label>Her hafta izinli gün <small>(sabit; her ay otomatik uygulanır)</small></label><div class="pa2-izin" style="grid-template-columns:repeat(7,1fr)">' + [[1, 'Pzt'], [2, 'Sal'], [3, 'Çar'], [4, 'Per'], [5, 'Cum'], [6, 'Cmt'], [0, 'Paz']].map(([d0, ad0]) => '<button type="button" class="pa2-izin-g' + (hz.includes(d0) ? ' on' : '') + '" data-pa-haftaizin="' + esc(k.email) + '|' + d0 + '|' + esc(k.ad) + '">' + ad0 + '</button>').join('') + '</div></div>'
        + '<div class="pa2-hd-alan"><label>Özel izin günleri <small>(yıllık izin, rapor vb. · dokunarak seçin(dokunarak seçin' + (izin.size ? ' · ' + izin.size + ' gün' : '') + ')</small></label><div class="pa2-izin">'
        + Array.from({ length: n }, (_v, i) => { const g = i + 1, hg = new Date(Date.UTC(Number(ay.slice(0, 4)), Number(ay.slice(5)) - 1, g)).getUTCDay(); return '<button type="button" class="pa2-izin-g' + (izin.has(g) ? ' on' : '') + (buAy && g === g0 ? ' bugun' : '') + (hg === 0 ? ' pzr' : '') + '" data-pa-izingun="' + esc(k.email) + '|' + g + '|' + esc(k.ad) + '">' + g + '</button>'; }).join('') + '</div></div>';
      if (T.yok) h += '<div class="pa-not">Tahmin: ' + esc(T.yok) + '</div>';
      else h += '<div class="pa2-hd-ozet"><div><span>Bu ayki satış</span><b>' + TL(T.sat) + '</b></div><div><span>Çalışılan gün</span><b>' + T.calisGun + '</b></div><div><span>Kalan çalışılabilir gün</span><b>' + T.kalanGun + '</b></div><div><span>Ay sonu tahmini</span><b class="pa2-tahmin ' + sinif + '">' + TL(T.tahmin) + '</b></div></div>' + (T.calisGun < 4 ? '<div class="pa-not">⚠ Ayın başı olduğu için bu tahmin henüz oynak olabilir.</div>' : '');
      return h + '</div></div>';
    };
    return '<div class="pa-kart"><h4>Aylık hedefler (KDV hariç ₺) · ' + esc(P.ayAdi(ay)) + '</h4><p class="pa-not">Her satıra dokunarak hedefi, izin günlerini ve ay sonu tahmininin detayını açın. Tahmin: bu ayki satış hızı × kalan çalışılabilir günler (izinler ve ayın gün ağırlığı dikkate alınır). Renk: hedefin %100+ yeşil, %85+ turuncu, altı kırmızı.</p>'
      + '<div class="pa2-hd-bas"><span>Kişi</span><span>' + esc(P.ayAdi(ay)) + ' hedefi</span><span>Ay sonu tahmini</span><span></span></div>' + kisiler.map(satir).join('') + '</div>';
  })();
  h += noktaKartHtml();
  h += '<div class="pa2-kaydet"><button type="button" class="pa2-btn kirmizi" id="pa-ayar-kaydet" style="width:100%;min-height:48px">💾 Ayarları kaydet</button></div>';
  const IK = { 'Verimlilik ve hedef ödülü': '⚡', 'Satış / kapanış noktaları (mağaza listesi)': '🏬', 'Genel': '⚙️', 'Kategori oranları': '📊', 'Ürün gamı → kategori': '🧩', 'Sigorta / kasko / hizmet': '🛡️', 'Ürüne özel oran / KDV': '🎯', 'Özel ürün primi (tarihli, vitrinde ⭐ rozet)': '⭐', 'Aylık hedefler (KDV hariç ₺)': '🏁', 'Verimlilik ödemesi (barem)': '⚡', 'Hizmet kalitesi': '👁', 'Simülasyon: ödeme etkisi': '🧮' };
  h = h.replace('<div class="pa-kart"><h4>Genel</h4>', hedefH + '<div class="pa-kart"><h4>Genel</h4>');   // V12.58: hedefler en üstte (özel ürün primi ayrı sekmede)
  return h.replace(/<h4>([^<]+)<\/h4>/g, (m, a) => IK[a] ? '<h4><span class="pa2-ik">' + IK[a] + '</span>' + a + '</h4>' : m);
}
function ayarTemizle(T) {
  const o = {};
  o.kdv = sayi(T.kdv) || 20; o.golge = !!T.golge; o.personelEkran = T.personelEkran === true; o.sevkiyatsizSay = T.sevkiyatsizSay === true; o.selale = T.selale !== false; o.disSay = T.disSay !== false;
  o.indirim = { k: sayi(T.indirim.k), alt: Math.min(1, Math.max(0, sayi(T.indirim.alt))) };
  const V = T.verimlilik || {}, kisit = (x, a, b) => Math.min(b, Math.max(a, sayi(x)));
  o.kampanya = { ay: '' };   // V12.57 tek-aylık kampanya kaldırıldı (aylık kurala taşındı); eski alanı etkisiz bırakır
  o.verimlilik = { hedef: sayi(V.hedef), nitelikli: sayi(V.nitelikli), mod: ['barem', 'surekli', 'v85'].includes(V.mod) ? V.mod : 'barem', hedefTaban: kisit(V.hedefTaban, 0, 100), hedefEsik: kisit(V.hedefEsik ?? 100, 1, 200), hedefBonus: kisit(V.hedefBonus, 0, 100), hedefKesintisiz: V.hedefKesintisiz === true,
    aylik: Object.fromEntries(Object.keys(V.aylik || {}).filter(m => /^\d{4}-\d{2}$/.test(m)).map(m => { const x = V.aylik[m] || {}; return [m, { hedef: sayi(x.hedef), nitelikli: sayi(x.nitelikli), hedefEsik: kisit(x.hedefEsik ?? 100, 1, 200), hedefBonus: kisit(x.hedefBonus, 0, 100), hedefKesintisiz: x.hedefKesintisiz === true }]; })),
    baremler: (V.baremler || []).map(b => ({ esik: kisit(b.esik, 0, 100), oran: kisit(b.oran, 0, 100) })).filter(b => b.esik > 0).sort((a, b) => b.esik - a.esik) };
  if (!o.verimlilik.baremler.length) o.verimlilik.baremler = P.varsayilanAyar().verimlilik.baremler;
  o.puanKatsayisi = sayi(T.puanKatsayisi) > 0 ? sayi(T.puanKatsayisi) : 0.1;
  const G = T.gorunum || {}; o.gorunum = { acik: G.acik !== false, tavan: kisit(G.tavan, 0, 100), olumlu: G.olumlu === true, bonusTavan: kisit(G.bonusTavan, 0, 100) };
  const bit = [10, 20, 31]; o.donem = [0, 1, 2].map(i => ({ bitis: bit[i], pay: sayi(T.donem[i] && T.donem[i].pay) }));
  o.gamlar = {}; Object.keys(T.gamlar).forEach(g => { const n = String(g).trim(); if (!n) return; const x = T.gamlar[g]; o.gamlar[n] = { grup: x.grup === 'verimsiz' ? 'verimsiz' : 'nitelikli', oran: sayi(x.oran), ...(String(x.kdv ?? '').trim() !== '' ? { kdv: sayi(x.kdv) } : {}), ...(String(x.maxInd ?? '').trim() !== '' ? { maxInd: sayi(x.maxInd) } : {}), ...(x.kume ? { kume: x.kume } : {}) }; });
  const DE = T.destek || {}; o.destek = { aktif: DE.aktif === true, min: kisit(DE.min, 0, 300), max: kisit(DE.max, 0, 300), anketAgirlik: kisit(DE.anketAgirlik, 0, 100), liste: (destekListesi && destekListesi.length ? destekListesi : (DE.liste || [])).map(x => ({ email: x.email, ad: x.ad })) };   // personel anketi için destek kişi listesi (personel kullanıcı listesini okuyamaz)
  o.surum = 2;
  o.kategoriler = {}; Object.keys(T.kategoriler).forEach(c => { const x = T.kategoriler[c]; o.kategoriler[c] = { grup: x.grup === 'verimsiz' ? 'verimsiz' : 'nitelikli', oran: sayi(x.oran), ...(String(x.kdv ?? '').trim() !== '' ? { kdv: sayi(x.kdv) } : {}), ...(String(x.maxInd ?? '').trim() !== '' ? { maxInd: sayi(x.maxInd) } : {}), ...(x.kume ? { kume: x.kume } : {}) }; });
  o.gamKategori = {}; Object.keys(T.gamKategori).forEach(g => { const n = String(g).trim(); if (n) o.gamKategori[n] = String(T.gamKategori[g] || ''); });
  o.grupOran = { nitelikli: sayi(T.grupOran.nitelikli), verimsiz: sayi(T.grupOran.verimsiz) };
  o.indirimLimit = { aktif: !!(T.indirimLimit && T.indirimLimit.aktif), genel: sayi(T.indirimLimit && T.indirimLimit.genel), sureDk: Math.max(5, sayi(T.indirimLimit && T.indirimLimit.sureDk) || 30), adminDahil: !!(T.indirimLimit && T.indirimLimit.adminDahil) };
  o.sigorta = { oran: sayi(T.sigorta.oran), sabit: sayi(T.sigorta.sabit), kdv: sayi(T.sigorta.kdv) || o.kdv };
  o.urunler = {}; Object.keys(T.urunler).forEach(k => { const x = T.urunler[k], t = {}; if (String(x.oran ?? '').trim() !== '') t.oran = sayi(x.oran); if (String(x.kdv ?? '').trim() !== '') t.kdv = sayi(x.kdv); if (k.trim()) o.urunler[k.trim()] = t; });
  o.ozelAdetMetin = String(T.ozelAdetMetin == null ? '' : T.ozelAdetMetin).trim();
  o.ozelToplamAdet = T.ozelToplamAdet == null || String(T.ozelToplamAdet).trim() === '' ? 1 : Math.max(0, Math.floor(sayi(T.ozelToplamAdet)));
  o.ozelDigerMin = T.ozelDigerMin == null || String(T.ozelDigerMin).trim() === '' ? 250 : Math.max(0, sayi(T.ozelDigerMin));
  o.feragatKodlari = String(T.feragatKodlari == null ? '' : T.feragatKodlari).trim().toUpperCase();
  o.feragatAksesuarTavan = { aktif: !!(T.feragatAksesuarTavan && T.feragatAksesuarTavan.aktif), oran: Math.min(90, Math.max(1, sayi(T.feragatAksesuarTavan && T.feragatAksesuarTavan.oran) || 25)) };
  o.aksesuarListeTabani = { aktif: !!(T.aksesuarListeTabani && T.aksesuarListeTabani.aktif) };
  o.aksesuarIlkSonrasi = { aktif: !!(T.aksesuarIlkSonrasi && T.aksesuarIlkSonrasi.aktif) };
  o.tamamlayiciFirsat = { aktif: !!(T.tamamlayiciFirsat && T.tamamlayiciFirsat.aktif), golge: !!(T.tamamlayiciFirsat && T.tamamlayiciFirsat.golge) };
  o.parcaliKart = Number(T.parcaliKart) ? 1 : 0;
  o.firsatPuan = Math.max(0, Number(T.firsatPuan) || 0);
  o.odemeKamp = (T.odemeKamp || []).filter(e => String(e.kod || '').trim() && Array.isArray(e.kos) && e.kos.length).map(e => ({ grup: String(e.grup || ''), kos: e.kos.map(c => ({ kart: String(c.kart), taksit: Number(c.taksit), ...(Array.isArray(c.taksitler) && c.taksitler.length ? { taksitler: c.taksitler.map(Number) } : {}), erteleme: Number(c.erteleme) || 0, pct: Number(c.pct) || 0 })), kod: String(e.kod).trim(), tur: e.tur === 'kredi' ? 'kredi' : 'indirim', tutar: sayi(e.tutar), oran: Number(e.oran) || 0, ...(Number(e.yuzde) > 0 ? { yuzde: Number(e.yuzde) } : {}), bas: e.bas || '', bit: e.bit || '', ad: String(e.ad || '').trim(), aktif: e.aktif !== false, ...(e.arsiv === true ? { arsiv: true } : {}) }));
  o.destekler = P.destekKaydaHazirla(T.destekler, sayi);   // V14.26: eslikGam/eslikMin dahil tek kayıt yolu (test edilir)
  o.ekstra = T.ekstra.filter(e => String(e.kod || '').trim()).map((e, i) => ({ id: e.id || ('e' + Date.now().toString(36) + i), kod: String(e.kod).trim(), ad: String(e.ad || '').trim(), tutar: sayi(e.tutar), bas: e.bas || '', bit: e.bit || '', aktif: e.aktif !== false, mod: e.mod === 'tekil' ? 'tekil' : 'ek', ...(e.arsiv === true ? { arsiv: true } : {}) }));
  return o;
}
// Kayıttan sonra sayfayı en üste al (mesaj/uyarı orada görünür): kaydırılabilen tüm üst kapları sıfırla
function enUste() {
  const git = () => { try { let e = kok(); while (e && e !== document.body) { if (e.scrollTop) e.scrollTop = 0; e = e.parentElement; } window.scrollTo({ top: 0, behavior: 'smooth' }); const m = document.getElementById('admin-modal'); if (m) { m.scrollTop = 0; m.querySelectorAll('.admin-body,.admin-content,[class*=scroll]').forEach(x => { x.scrollTop = 0; }); } const k = kok(); if (k && k.scrollIntoView) k.scrollIntoView({ block: 'start' }); } catch (_e) { /* */ } };
  git(); setTimeout(git, 60); setTimeout(git, 250);
}
async function ayarKaydet() {
  try { await kisileriYukle(); } catch (_e) { /* destek listesi okunamazsa mevcut liste korunur */ }
  const hz = [];
  if (!(sayi(taslak.verimlilik.hedef) + sayi(taslak.verimlilik.nitelikli) > 0)) hz.push('Verimlilik payları toplamı 0 olamaz.');
  Object.keys(taslak.verimlilik.aylik || {}).forEach(m => { const x = taslak.verimlilik.aylik[m] || {}; if (!(sayi(x.hedef) + sayi(x.nitelikli) > 0)) hz.push(P.ayAdi(m) + ' için verimlilik payları toplamı 0 olamaz.'); });
  const dp = [0, 1, 2].reduce((a, i) => a + sayi(taslak.donem[i] && taslak.donem[i].pay), 0); if (Math.abs(dp - 100) > 0.01) hz.push('Ay içi dağılım toplamı %100 olmalı (şu an %' + dp + ').');
  const bm = (taslak.verimlilik.baremler || []).filter(b => String(b.esik ?? '').trim() !== ''); if (bm.length && new Set(bm.map(b => sayi(b.esik))).size !== bm.length) hz.push('Barem tablosunda aynı eşik iki kez yazılmış.');
  if (hz.length) { hata = hz.join(' '); return (yeniden(), enUste()); }
  try {
    const t = ayarTemizle(taslak), eskiA = ayar(), yeniA = P.ayarBirlestir({ ...eskiA, ...t }), kon = P.ayarKontrol(yeniA, urunListesi(), P.gunStr(Date.now()));
    let etki = null; try { if (!sonKayitlar.length) sonKayitlar = await ayKayitlari(ay, null); if (sonKayitlar.length) etki = P.ayarEtkisi(eskiA, yeniA, { kayitlar: sonKayitlar, hedefler: hedefTaslak, ay, bugun: Date.now(), urunBul, duzeltmeler, donem: hesapDonem, gorunum: gorunumler[ay] || {} }); } catch (_e) { etki = null; }
    const kirm = kon.filter(x => x.s === 'k' && !susturulmus('ayar:' + x.m.slice(0, 60), x.m)), buyuk = etki && ((Math.abs(etki.yuzde) >= 15 && Math.abs(etki.fark) >= 500) || etki.kisiler.some(x => Math.abs(x.yuzde) >= 30 && Math.abs(x.yeni - x.eski) >= 500));
    if (kirm.length || buyuk || (etki && Math.abs(etki.fark) >= 5000)) {
      const satirlar = []; if (kirm.length) satirlar.push('🔴 ' + kirm.map(x => x.m).slice(0, 4).join('\n🔴 '));
      if (etki) satirlar.push('📊 ' + P.ayAdi(ay) + ' satışları (' + etki.satisSayisi + ') bu ayarla hesaplansaydı toplam hak ediş ' + TL(etki.eski) + ' → ' + TL(etki.yeni) + ' (' + (etki.yuzde > 0 ? '+' : '') + PY(etki.yuzde) + ').' + (etki.kisiler.length ? '\nEn çok etkilenen: ' + etki.kisiler.slice(0, 3).map(x => x.ad + ' ' + TL(x.eski) + ' → ' + TL(x.yeni)).join(' · ') : ''));
      if (!(await onay('🛡 Prim Sigortası: kaydetmeden önce kontrol edin\n\n' + satirlar.join('\n\n') + '\n\nYine de kaydedilsin mi?'))) { mesaj = 'Kaydedilmedi; ayarları gözden geçirebilirsiniz.'; return (yeniden(), enUste()); }
    }
    await hedefSurumKontrol();   // V14.17: çakışma varsa ayarlar da yarım yazılmasın
    await ayarKaydetBelge(t);
    const hd = {}; const emails = new Set([...Object.keys(hedefTaslak)]);
    emails.forEach(em => { const x = hedefTaslak[em] || {}, tut = sayi(x.tutar), ak = {}; Object.keys(x.aylik || {}).forEach(a => { const v = sayi(x.aylik[a]); if (v > 0) ak[a] = v; }); const iz = {}; Object.keys(x.izin || {}).forEach(a => { const v = String(x.izin[a] || '').trim(); if (v && a >= ay) iz[a] = v.slice(0, 60); }); const hzk = (Array.isArray(x.haftaIzin) ? x.haftaIzin : []).filter(d0 => d0 >= 0 && d0 <= 6); if (tut > 0 || Object.keys(ak).length || Object.keys(iz).length || hzk.length) hd[em.toLowerCase()] = { ad: x.ad || em, tutar: tut, ...(hzk.length ? { haftaIzin: hzk } : {}), ...(Object.keys(ak).length ? { aylik: ak } : {}), ...(Object.keys(iz).length ? { izin: iz } : {}) }; });
    await hedefDocYaz(hd); hedefTaslak = hd;
    taslak = kopya(ayar()); taslak.ekstra = (taslak.ekstra || []).filter(e => e.kaynak !== 'excel'); mesaj = '✓ Ayarlar ve hedefler kaydedildi. Personel ekranlarına en geç 30 dk içinde yansır.';
  } catch (e) { hata = 'Kaydedilemedi: ' + (e && e.message) + (/permission/i.test(String(e && e.message)) ? ' — Firestore kuralları (Aşama H) yayınlanmamış olabilir.' : ''); }
  yeniden(); enUste();
}

// ── V12.58: Ayarlar kartları açılır-kapanır (varsayılan kapalı) ──
const kartAcik = new Set();
function ayarCssEkle() {
  if (document.getElementById('pa-ayar-css')) return;
  const st = document.createElement('style'); st.id = 'pa-ayar-css';
  st.textContent = '.pa2-acor>h4{cursor:pointer;display:flex;align-items:center;gap:8px;margin:0;padding:4px 0;-webkit-tap-highlight-color:transparent}.pa2-acor>h4 .pa2-ok{margin-left:auto;width:9px;height:9px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg);transition:transform .2s;opacity:.5;flex:none}.pa2-acor.kapali>h4 .pa2-ok{transform:rotate(-45deg)}.pa2-acor.kapali>:not(h4){display:none}.pa2-acor:not(.kapali)>h4{margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid var(--line,rgba(0,0,0,.08))}.pa2-kartbar{display:flex;align-items:center;gap:8px;margin:0 0 10px;flex-wrap:wrap}.pa2-kartbar span{flex:1;font-size:.8rem;opacity:.65}.pa2-aysec{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:14px;background:rgba(0,0,0,.04);margin:6px 0 10px}.pa2-aysec.on{background:rgba(215,25,32,.08);box-shadow:inset 0 0 0 1px rgba(215,25,32,.25)}.pa2-aysec small{display:block;opacity:.7;margin-top:2px}.pa2-odul{margin-top:12px;padding:12px;border-radius:14px;border:1px solid var(--line,rgba(0,0,0,.08))}.pa2-odul-b{font-weight:800;margin-bottom:6px}.pa2-devir{margin-top:8px;padding:10px;border-radius:12px;background:rgba(0,0,0,.04)}.pa2-mini .pa2-sag .pa2-lnk{display:block;margin-left:auto;margin-top:2px}.pa2-devirr{font-size:.74rem;padding:2px 8px;border-radius:99px;background:rgba(215,25,32,.1);color:#b3151b}';
  document.head.appendChild(st);
}
function ayarKartlariKur(el) {
  ayarCssEkle(); if (alt !== 'ayar') return;
  const ic = el.querySelector('#pa-icerik'); if (!ic) return;
  const kartlar = [...ic.children].filter(c => c.classList && c.classList.contains('pa-kart') && c.querySelector(':scope > h4')); if (!kartlar.length) return;
  const bar = document.createElement('div'); bar.className = 'pa2-kartbar';
  bar.innerHTML = '<span>' + kartlar.length + ' bölüm · başlığa dokunarak açın</span><button type="button" class="pa-btn gri" data-pa-kartlar="ac" style="padding:6px 12px">Tümünü aç</button><button type="button" class="pa-btn gri" data-pa-kartlar="kapat" style="padding:6px 12px">Tümünü kapat</button>';
  kartlar[0].before(bar);
  kartlar.forEach(k => { const h4 = k.querySelector(':scope > h4'), ad = h4.textContent.trim(); k.classList.add('pa2-acor'); k.dataset.paKart = ad; if (!kartAcik.has(ad)) k.classList.add('kapali'); h4.setAttribute('data-pa-kart-tog', '1'); h4.insertAdjacentHTML('beforeend', '<i class="pa2-ok"></i>'); });
}

// ── Olaylar (tek dinleyici, kök üzerinde) ──
let baglandi = false;
function olayBagla() {
  if (baglandi) return; const el = kok(); if (!el) return; baglandi = true;
  el.addEventListener('change', ev => { const t = ev.target; if (t && t.id === 'pa-mut-dosya') mutDosyaSec(t.files && t.files[0]); });   // V12.104
  el.addEventListener('click', async ev => {
    const bs = ev.target.closest('h4[data-pa-kart-tog]'); if (bs && !ev.target.closest('button')) { const k = bs.parentElement, ad = k.dataset.paKart; k.classList.toggle('kapali'); if (k.classList.contains('kapali')) kartAcik.delete(ad); else kartAcik.add(ad); return; }
    const t = ev.target.closest('button,tr[data-pa-kisi],tr[data-pa-den],div[data-pa-kisi]'); if (!t) return;
    const d = t.dataset;
    if (d.paMut) { if (d.paMut === 'calis') return mutCalistir(); if (d.paMut === 'excel') return mutExcel(); }
    if (d.paMutf) { mutFiltre = d.paMutf; return yeniden(); }
    if (d.paOzsekme) { ozSekme = d.paOzsekme; ozSec = new Set(); ozLim[ozSekme] = ozSekme === 'o' ? 15 : 25; return yeniden(); }
    if (d.paOzdaha) { ozLim[d.paOzdaha] = (ozLim[d.paOzdaha] || 25) + 50; return yeniden(); }
    if (d.paOzchip) { ozAra.durum = d.paOzchip; return yeniden(); }
    if (d.paOzara === 'temizle') { ozAra = { q: '', tur: 'hepsi', durum: 'hepsi', bas: '', bit: '' }; ozLim.p = ozLim.f = ozLim.m = 25; ozLim.o = 15; return yeniden(); }
    if (d.paKisiac !== undefined) { kisiAcik = kisiAcik === d.paKisiac ? '' : d.paKisiac; hata = ''; return yeniden(); }
    if (d.paKisikapat) { kisiAcik = ''; hata = ''; return yeniden(); }
    if (d.paKisikaydet !== undefined) return kisiDevret(d.paKisikaydet, false);
    if (d.paKisigeri !== undefined) return kisiDevret(d.paKisigeri, true);
    if (d.paAylik !== undefined) { const V = taslak.verimlilik; V.aylik = V.aylik || {}; if (d.paAylik === 'ekle') V.aylik[ay] = { hedef: V.hedef, nitelikli: V.nitelikli, hedefEsik: V.hedefEsik ?? 100, hedefBonus: V.hedefBonus ?? 0, hedefKesintisiz: V.hedefKesintisiz === true }; else delete V.aylik[ay]; return yeniden(); }
    if (d.paKartlar !== undefined) { const ac = d.paKartlar === 'ac'; document.querySelectorAll('#pa-icerik .pa2-acor').forEach(k => { k.classList.toggle('kapali', !ac); if (ac) kartAcik.add(k.dataset.paKart); else kartAcik.delete(k.dataset.paKart); }); return; }
    if (d.paHedefac !== undefined) { acikHedef = acikHedef === d.paHedefac ? '' : d.paHedefac; return yeniden(); }
    if (d.paHaftaizin !== undefined) { const [em, g, ad] = String(d.paHaftaizin).split('|'); hedefTaslak[em] = hedefTaslak[em] || { ad }; const hz = new Set(Array.isArray(hedefTaslak[em].haftaIzin) ? hedefTaslak[em].haftaIzin : []), gn = Number(g); if (hz.has(gn)) hz.delete(gn); else hz.add(gn); hedefTaslak[em].haftaIzin = [...hz].sort((p, q) => p - q); return yeniden(); }
    if (d.paIzingun !== undefined) { const [em, g, ad] = String(d.paIzingun).split('|'), n = P.ayGunSayisi(ay); hedefTaslak[em] = hedefTaslak[em] || { ad }; hedefTaslak[em].izin = hedefTaslak[em].izin || {}; const set = izinGunleri(hedefTaslak[em].izin[ay], n), gn = Number(g); if (set.has(gn)) set.delete(gn); else set.add(gn); hedefTaslak[em].izin[ay] = [...set].sort((p, q) => p - q).join(', '); return yeniden(); }
    if (d.paAlt) { alt = d.paAlt === 'sorun' ? 'hesap' : d.paAlt; if ((alt === 'ayar' || alt === 'ozel') && !sonuc && yonetici()) { try { await ayarYukle(false); sonKayitlar = await ayKayitlari(ay, null); sonuc = sonucHesapla(); } catch (_e) { /* tahmin boş kalır */ } } return yeniden(); }
    if (d.paKsf !== undefined) { ksFiltre = d.paKsf; return yeniden(); }
    if (d.paDzliste !== undefined) { dzListeAcik = !dzListeAcik; return yeniden(); }
    if (d.paSkisi !== undefined) { sorunKisi = d.paSkisi; dzAcik = ''; return yeniden(); }
    if (d.paFiltre) { sorunFiltre = d.paFiltre; dzAcik = ''; return yeniden(); }
    if (d.paFiltretemizle) { sorunKisi = ''; sorunAra = ''; dzAcik = ''; return yeniden(); }
    if (d.paDzac !== undefined) { dzAcik = d.paDzac; dzHata = ''; dzTaslak = null; return yeniden(); }
    if (d.paDzkapat) { dzAcik = ''; dzHata = ''; dzTaslak = null; return yeniden(); }
    if (d.paDzgit !== undefined) { alt = 'hesap'; sorunKisi = ''; dzAcik = d.paDzgit; dzHata = ''; dzTaslak = null; yeniden(); try { const e0 = document.querySelector('.pa2-sat.acik'); if (e0) e0.scrollIntoView({ block: 'center' }); } catch (_e) { /* */ } return; }
    if (d.paDzsistem !== undefined) { const i = $('pa-dz-tutar'); if (i) i.value = String(d.paDzsistem).replace('.', ','); return; }
    if (d.paDzsc !== undefined) { const b = P.sayiya(($('pa-dz-sc') || {}).value), sp = P.scPrimi(ayar(), b); if (!(b > 0)) { hata = 'SC+ bedelini yazın (örn. 4999).'; return yeniden(); } if (!(sp > 0)) { hata = 'Ayarlar → Sigorta bölümünde SC+ prim oranı/sabiti tanımlı değil; önce onu girin.'; return yeniden(); } const i = $('pa-dz-tutar'), n = $('pa-dz-neden'); if (i) i.value = String(P.r2(P.sayiya(d.paDzsc) + sp)).replace('.', ','); if (n) n.value = 'SC+ sonradan eklendi (' + b + ' ₺) +' + sp + ' ₺'; return; }
    if (d.paDzsifir) { const i = $('pa-dz-tutar'); if (i) i.value = '0'; return; }
    if (d.paDznedenyaz !== undefined) { const i = $('pa-dz-neden'); if (i) { i.value = d.paDznedenyaz; i.focus(); } return; }
    if (d.paAnlWa !== undefined || d.paAnlKop !== undefined || d.paAnlOk !== undefined) return anlikIslem(d);
    if (t.id === 'pa-anlik-yenile') { anlikMesaj = 'Taranıyor…'; yeniden(); return anlikTara(false).then(() => { anlikMesaj = ''; yeniden(); }); }
    if (d.paDzkaydet !== undefined) return duzeltmeKaydet(d.paDzkaydet);
    if (d.paDzsil !== undefined) return duzeltmeSil(d.paDzsil);
    if (t.id === 'pa-ozel-ac') { ozelAcik = !ozelAcik; if (ozelAcik) { const D0 = P.donemBilgi(ay); ozelBas = D0.bas; ozelBit = D0.bit; } else { ozelBas = ''; ozelBit = ''; } return yeniden(); }
    if (d.paGorKaydet !== undefined) return gorunumKaydet(d.paGorKaydet);
    if (d.paGorSil !== undefined) return gorunumSil(d.paGorSil);
    if (t.id === 'pa-hesapla') { const v = $('pa-ay'); if (v && v.value) ay = v.value; if (ozelAcik) { const b1 = $('pa-ozel-bas'), b2 = $('pa-ozel-bit'); ozelBas = b1 ? b1.value : ozelBas; ozelBit = b2 ? b2.value : ozelBit; if (!ozelBas || !ozelBit || ozelBas > ozelBit) { hata = 'Özel aralık: başlangıç ve bitiş tarihini doğru girin (başlangıç ≤ bitiş).'; return yeniden(); } } return hesapla(); }
    if (t.id === 'pa-yayinla') return yayinla();
    if (t.id === 'pa-kesinlestir') return yayinla(true);
    if (t.id === 'pa-denetle') { const v = $('pa-ay'); if (v && v.value) ay = v.value; t.disabled = true; t.textContent = 'Denetleniyor…'; try { denetim = await ayDenetim(ay); denetimAcik = ''; } catch (e) { hata = 'Denetim yapılamadı: ' + (e && e.message); } return yeniden(); }
    if (t.id === 'pa-sil-supheli') { (denetim || []).filter(x => x.durum === 'sevkiyatsiz' && supheliMi(x.sale)).forEach(x => silSecim.add(x.sale.id)); return yeniden(); }
    if (t.id === 'pa-sil-temizle') { silSecim.clear(); return yeniden(); }
    if (t.id === 'pa-sil-yap') return denemeSil();
    if (t.id === 'pa-mhs-git') return mhsKarsilastir();
    if (t.id === 'pa-excel') return excelAktar();
    if (t.id === 'pa-mhs-excel') return mhsExcel();
    if (t.id === 'pa-sub-excel') return subExcel();
    if (d.paDen !== undefined) { denetimAcik = denetimAcik === d.paDen ? '' : d.paDen; return yeniden(); }
    if (d.paKisi !== undefined) { acikKisi = acikKisi === d.paKisi ? '' : d.paKisi; return yeniden(); }
    if (t.id === 'pa-kap-mesaj') { const v = $('pa-kap-gun'); if (v && v.value) kapGun = v.value; kapRapor = null; return kapMesajiUret(); }
    if (t.id === 'pa-kap-kopya') { try { await navigator.clipboard.writeText(kapMesaj); mesaj = '✓ Kopyalandı — WhatsApp grubuna yapıştırın.'; } catch (_e) { hata = 'Kopyalanamadı; metni seçip elle kopyalayın.'; } return yeniden(); }
    if (t.id === 'pa-kap-wa') { window.open('https://wa.me/?text=' + encodeURIComponent(kapMesaj), '_blank'); return; }
    if (t.id === 'pa-kap-goster') { const v = $('pa-kap-gun'); if (v && v.value) kapGun = v.value; return kapGetir(); }
    if (t.id === 'pa-nokta-ekle') { const v = $('pa-nokta-yeni'), ad = v ? v.value.trim() : ''; if (!ad) return; noktaTaslak = noktaTaslak || noktaListesi(); noktaDomOku(noktaTaslak); if (noktaTaslak.some(n => P.norm(n.ad) === P.norm(ad))) { hata = 'Bu nokta zaten var.'; return yeniden(); } noktaTaslak.push({ ad }); await noktaKaydet(true); return; }
    if (d.paNoktaSil !== undefined) { const i = Number(d.paNoktaSil), l = noktaTaslak || noktaListesi(); noktaDomOku(l); if (!l[i]) return; if (!(await onay('"' + l[i].ad + '" noktası çıkarılsın mı? (Eski satışlar bozulmaz; yeni raporda "Diğer" altında görünür.)'))) return; noktaTaslak = l; noktaTaslak.splice(i, 1); await noktaKaydet(false); return; }
    if (t.id === 'pa-nokta-kaydet') return noktaKaydet(true);
    if (d.paGamEkle) { taslak.gamKategori[d.paGamEkle] = taslak.gamKategori[d.paGamEkle] || ''; return yeniden(); }
    if (d.paGamHepsi) { try { JSON.parse(d.paGamHepsi).forEach(g => { if (!(g in taslak.gamKategori)) taslak.gamKategori[g] = ''; }); } catch (_e) { /* yoksay */ } return yeniden(); }
    if (t.id === 'pa-gam-toplu-btn') {
      const tx = $('pa-gam-toplu'), kats = Object.keys(taslak.kategoriler); let ok = 0; const bad = [];
      String((tx && tx.value) || '').split(/\r?\n/).forEach(satir => {
        const p = satir.split(/\t|;|=/).map(x => x.trim()); if (!p[0]) return;
        if (p[0].length < 80 && !p[1]) { if (!(p[0] in taslak.gamKategori)) taslak.gamKategori[p[0]] = ''; ok++; return; }
        const k = kats.find(c => P.norm(c) === P.norm(p[1]));
        if (k) { const var0 = Object.keys(taslak.gamKategori).find(g => P.norm(g) === P.norm(p[0])); taslak.gamKategori[var0 || p[0]] = k; ok++; } else { taslak.gamKategori[p[0]] = taslak.gamKategori[p[0]] || ''; bad.push(p[0] + ' → ' + p[1]); }
      });
      hata = ok + ' gam işlendi' + (bad.length ? '; kategori bulunamayan (elle seçin): ' + bad.join(', ') : '') + '. Kalıcı olması için en alttan "Ayarları kaydet".';
      return yeniden();
    }
    if (d.paGamSil) { delete taslak.gamKategori[d.paGamSil]; return yeniden(); }
    if (d.paGamozelSil) { delete taslak.gamlar[d.paGamozelSil]; return yeniden(); }
    if (t.id === 'pa-gam-yeni-ekle') { const v = $('pa-gam-yeni'), ad = v ? v.value.trim() : ''; if (ad && !(ad in taslak.gamKategori)) taslak.gamKategori[ad] = ''; return yeniden(); }
    if (t.id === 'pa-urun-ekle') { const v = $('pa-urun-yeni'), k = v ? v.value.trim() : ''; if (k && !taslak.urunler[k]) taslak.urunler[k] = {}; return yeniden(); }
    if (d.paUrunSil) { delete taslak.urunler[d.paUrunSil]; return yeniden(); }
    if (d.paHaftaOk) { lsSet('prim-hafta-kapat', haftaAnahtar()); haftaOz = null; return yeniden(); }
    if (d.paGor) { const it = sonSorunListe.find(z => z.x.saleNo === d.paGor); return it ? gorulenYaz([it]) : undefined; }
    if (d.paGorgeri) return gorulenYaz([], [d.paGorgeri]);
    if (d.paGortum) { if (!(await onay(sonSorunListe.length + ' satır "görüldü" olarak işaretlensin mi?\n\nListeden kalkarlar; durumları (prim/işaret) değişirse yeniden çıkarlar. "👁 Görülen" filtresinden geri alabilirsiniz.'))) return; return gorulenYaz(sonSorunListe.slice()); }
    if (d.paDgor) return destekGorunum(d.paDgor);
    if (d.paSigSifirla) return sigSifirla();
    if (d.paSigOk) return sigSustur(d.paSigOk);
    if (d.paSigDaha) { sigAcik = !sigAcik; return yeniden(); }
    if (d.paSigGit) { acikKisi = d.paSigGit; alt = 'hesap'; yeniden(); const e2 = document.querySelector('.pa2-kisi.acik'); if (e2 && e2.scrollIntoView) e2.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (d.paUrunsec !== undefined) return urunSecAc(d.paUrunsec);
    if (t.id === 'pa-oz-sablon') { const bg = P.gunStr(Date.now()); xlsxIndir('ozel-prim-ve-ekstra-indirimler.xlsx', [{ ad: 'Prim', satirlar: P.ozelSablonSatirlari(taslak.ekstra, bg) }, { ad: 'Kâr feragati', satirlar: P.destekSablonSatirlari(taslak.destekler, bg, W._destekSayacGlobal || {}, 'firma') }, { ad: 'Ekstra indirimler', satirlar: P.destekSablonSatirlari(taslak.destekler, bg, W._destekSayacGlobal || {}, 'marka') }, { ad: 'Ödeme kampanyaları', satirlar: P.odemeSablonSatirlari(taslak.odemeKamp, bg) }, { ad: 'NASIL', satirlar: [['Nasıl kullanılır'], ['5) Kâr feragati sayfası, KOŞULLU feragat (Tamamlayıcı Fırsat): K sütunu "Eşlik gamları" (virgülle ayrılmış gam adları, ürün tablosundaki gam adıyla birebir) ve L sütunu "Eşlik min. tutar (TL)" (eşlik ürünlerinin indirim sonrası net toplamı için alt sınır). İkisi de doluysa feragat YALNIZ sepette bu gamlardan yeterli tutarda ürün varken uygulanır; ikisi de boşsa satır eskisi gibi koşulsuz çalışır. Her gamdan en çok 1 adet sayılır; net tutar liste fiyatının en az %70\'i olmalı. Ayarlar → Tamamlayıcı Fırsat açılmadan koşullu satırlar sepette görünmez.'], ['4) Ödeme kampanyaları sayfası: Grup ID = koşul(lar), virgülle ayrılır (7TMaximum%4, 7TBankKart%4 → taksit + kart; aralık 6-9TMaximum%4 ya da 6,7,8,9TMaximum%4). Tür İndirim: Tutar (TL) fiyattan düşer, sonra taksit hesaplanır, firmadan tahsil edilir. Tür Oran: kredi desteği (TOMBank3T%7,99 · TOMBank2E6T %18); Tutar boşsa nakitten hesaplanır.'], ['1) Prim sayfası: aynı Ürün kodu + Açıklama varsa satır GÜNCELLENİR, yoksa EKLENİR. Uygulama: Tekil = normal prim yerine · Üstüne = normal primin üstüne.'], ['2) Kâr feragati sayfası: karlılıktan vazgeçilen Aygun desteği (AYGESKI gibi). Aynı ID + Ürün kodu varsa GÜNCELLENİR, yoksa EKLENİR. Tür sütunu Aygun kalır. Kâr feragatli satışta ⭐ özel puan verilmez.'], ['2b) Ekstra indirimler sayfası: yalnız marka sübvansiyonu (Tür: marka). Aygun satırları Kâr feragati sayfasına yazılır.'], ['3) Aynı ID için Adet limiti tüm satırlarda aynı yazılmalıdır (mağaza geneli ortak havuz). Boşsa sınırsız.'], ['4) Dosyada olmayan kayıtlar önizlemede "Dosyada yok" görünür; isteğe bağlı olarak arşive alınır.'], ['5) Bitiş tarihi dahildir. Tarihler gg.aa.yyyy yazılabilir.'], ['6) Bu sayfa (NASIL) yüklemede okunmaz.']] }]); return; }
    if (t.id === 'pa-oz-yukle') return ozYukle();
    if (t.id === 'pa-oz-vazgec') { ozYuk = null; return yeniden(); }
    if (t.id === 'pa-oz-uygula') {
      if (!ozYuk || ozYuk.hata) return; if (tamGamEngel(ozYuk).length) { hata = 'Yükleme yapılmadı: bir satırın eşlik gamlarından hiçbiri ürün tablosunda yok (' + tamGamEngel(ozYuk).join(', ') + '). Gam adlarını Excel\'de düzeltin.'; yeniden(); return enUste(); }
      const bg = P.gunStr(Date.now()), ar = ozYuk.arsivle !== false; taslak.destekler = taslak.destekler || [];
      const rp = ozYuk.prim ? P.ozelYuklemeUygula(ozYuk.prim, taslak.ekstra, bg, ar) : { yeni: 0, guncelle: 0, arsiv: 0 }, rd0 = ozYuk.destek ? P.destekYuklemeUygula(ozYuk.destek, taslak.destekler, bg, ar) : { yeni: 0, guncelle: 0, arsiv: 0 }, rf = ozYuk.feragat ? P.destekYuklemeUygula(ozYuk.feragat, taslak.destekler, bg, ar) : { yeni: 0, guncelle: 0, arsiv: 0 }, rd = { yeni: rd0.yeni + rf.yeni, guncelle: rd0.guncelle + rf.guncelle, arsiv: rd0.arsiv + rf.arsiv }, ro = ozYuk.odeme && !ozYuk.odeme.hata ? P.odemeYuklemeUygula(ozYuk.odeme, taslak.odemeKamp = taslak.odemeKamp || [], bg, ar) : null;
      ozYuk = null; ozSec = new Set(); mesaj = '✅ Prim: ' + rp.yeni + ' yeni, ' + rp.guncelle + ' güncel, ' + rp.arsiv + ' arşive · Ekstra indirim: ' + rd.yeni + ' yeni, ' + rd.guncelle + ' güncel, ' + rd.arsiv + ' arşive' + (ro ? ' · Ödeme kampanyası: ' + ro.yeni + ' yeni, ' + ro.guncelle + ' güncel, ' + ro.arsiv + ' arşive' : '') + '. Kalıcı olması için en alttan Kaydet\'e basın.'; return yeniden();
    }
    if (d.paOzuyar) { ozUyarilar().filter(x => x.s === 'bitti' || x.s === 'tukendi').forEach(x => ozSec.add(x.key)); return yeniden(); }
    if (d.paOzislem !== undefined) { const g = t.closest('[data-oz-grp]'); return ozIslem(d.paOzislem, g ? g.dataset.ozGrp : 'p'); }
    if (d.paOzyeni !== undefined) { const g = d.paOzyeni === 'p' ? 'p' : 'd', bg = P.gunStr(Date.now()), D = ozDiz(g); D.push(g === 'p' ? { kod: '', ad: '', tutar: '', bas: bg, bit: '', aktif: true, mod: 'ek' } : { id: '', ad: '', tur: d.paOzyeni, kod: '', tutar: '', limit: '', bas: bg, bit: '', aktif: true }); ozDuzen = g + ':' + (D.length - 1); ozDuzenYeni = true; yeniden(); return ozFormaGit(); }
    if (d.paOzduzen !== undefined) { ev.preventDefault(); ozDuzen = d.paOzduzen; ozDuzenYeni = false; yeniden(); return ozFormaGit(); }
    if (t.id === 'pa-oz-iptal') { if (ozDuzenYeni && ozDuzen) { const [g, i] = ozDuzen.split(':'); ozDiz(g).splice(Number(i), 1); } ozDuzen = ''; ozDuzenYeni = false; return yeniden(); }
    if (t.id === 'pa-oz-tamam') {
      const [g, i] = ozDuzen.split(':'), e = ozDiz(g)[Number(i)]; if (!e) { ozDuzen = ''; return yeniden(); }
      const hh = !String(e.kod || '').trim() ? 'Ürün seçin.' : (g === 'd' && !String(e.id || '').trim()) ? 'ID yazın (örn. AYGOZEL).' : !(sayi(e.tutar) > 0) ? 'Tutar yazın.' : !e.bit ? 'Bitiş tarihi seçin.' : (e.bas && e.bit < e.bas ? 'Bitiş, başlangıçtan önce olamaz.' : '');
      if (hh) { hata = hh; yeniden(); return ozFormaGit(); }
      if (g === 'd') e.id = String(e.id).trim().toUpperCase();
      ozDuzen = ''; ozDuzenYeni = false; hata = ''; mesaj = '✓ Kayıt alındı. Kalıcı olması için en alttan Kaydet\'e basın.'; return yeniden();
    }
    if (t.id === 'pa-barem-ekle') { taslak.verimlilik.baremler = taslak.verimlilik.baremler || []; taslak.verimlilik.baremler.push({ esik: '', oran: '' }); return yeniden(); }
    if (d.paBaremSil !== undefined) { taslak.verimlilik.baremler.splice(Number(d.paBaremSil), 1); return yeniden(); }
    if (d.paSim) return yeniden();
    if (t.id === 'pa-ayar-kaydet') return ayarKaydet();
  });
  const degisti = ev => {
    const t = ev.target; if (!t || !t.dataset) return;
    if (t.dataset.paSilSec !== undefined) { if (t.checked) silSecim.add(t.dataset.paSilSec); else silSecim.delete(t.dataset.paSilSec); const by = $('pa-sil-yap'); if (by) by.textContent = '🗑 İşaretlileri sil (' + silSecim.size + ')'; return; }
    if (t.id === 'pa-ay' && ev.type === 'change' && t.value) { ay = t.value; ozelBas = ''; ozelBit = ''; if (ozelAcik) { const D0 = P.donemBilgi(ay); ozelBas = D0.bas; ozelBit = D0.bit; } sonuc = null; sonKayitlar = []; bekleyenKayitlar = []; return yeniden(); }
    if ((t.id === 'pa-sorun-kisi' || t.id === 'pa-sorun-sira') && ev.type === 'change') { if (t.id === 'pa-sorun-kisi') sorunKisi = t.value; else sorunSira = t.value; dzAcik = ''; return yeniden(); }
    if (t.id === 'pa-ozel-bas') { ozelBas = t.value; return; } if (t.id === 'pa-ozel-bit') { ozelBit = t.value; return; }
    if (t.dataset.paYol) { const y = JSON.parse(t.dataset.paYol), v = t.dataset.paKutu ? t.checked : t.value; if (t.dataset.paKutu && t.blur) { try { t.blur(); } catch (_e) { /* */ } } if (y[0] === 'donem' && !taslak.donem[y[1]]) taslak.donem[y[1]] = { bitis: [10, 20, 31][y[1]], pay: '' }; yolYaz(taslak, y, v); if (t.dataset.paYeniden) yeniden(); }
    else if (t.dataset.paHedef !== undefined) { const em = t.dataset.paHedef; hedefTaslak[em] = hedefTaslak[em] || { ad: t.dataset.paAd }; hedefTaslak[em].tutar = t.value; }
    else if (t.dataset.paIzin !== undefined) { const em = t.dataset.paIzin; hedefTaslak[em] = hedefTaslak[em] || { ad: t.dataset.paAd }; hedefTaslak[em].izin = hedefTaslak[em].izin || {}; hedefTaslak[em].izin[ay] = t.value; }
    else if (t.dataset.paHedefAy !== undefined) { const em = t.dataset.paHedefAy; hedefTaslak[em] = hedefTaslak[em] || { ad: t.dataset.paAd }; hedefTaslak[em].aylik = hedefTaslak[em].aylik || {}; hedefTaslak[em].aylik[ay] = t.value; }
  };
  el.addEventListener('toggle', ev => { const n = ev.target && ev.target.dataset && ev.target.dataset.paDet; if (n) { if (ev.target.open) detAcik.add(n); else detAcik.delete(n); } }, true);
  el.addEventListener('input', ev => { if (ev.target && ev.target.id === 'pa-sorun-ara') { sorunAra = ev.target.value; clearTimeout(olayBagla._z); olayBagla._z = setTimeout(() => { const pos = ev.target.selectionStart; yeniden(); const n = $('pa-sorun-ara'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (_e) { /* yoksay */ } } }, 350); } });
  el.addEventListener('input', ev => { if (ev.target && ev.target.id === 'pa-oz-q') { ozAra.q = ev.target.value; clearTimeout(olayBagla._za); olayBagla._za = setTimeout(() => { const pos = ev.target.selectionStart; yeniden(); const n = $('pa-oz-q'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (_e) { /* yoksay */ } } }, 250); } });
  el.addEventListener('change', ev => { const f = ev.target && ev.target.dataset && ev.target.dataset.paOzaraf; if (f) { ozAra[f] = ev.target.value; yeniden(); } });
  el.addEventListener('change', ev => {   // V12.72: toplu seçim kutuları (ekranı yeniden çizmeden)
    const c = ev.target; if (!c || !c.dataset) return;
    if (c.dataset.paOzsec !== undefined) { const i = c.dataset.paOzsec; if (c.checked) ozSec.add(i); else ozSec.delete(i); const sy = $('pa-oz-say'); if (sy) sy.textContent = ozSec.size + ' seçili'; ev.stopPropagation(); return; }
    if (c.dataset.paOzhepsi !== undefined) { const kap = c.closest('[data-oz-grp]'); kap.querySelectorAll(':scope > .oz-sat input[data-pa-ozsec]').forEach(x => { x.checked = c.checked; if (c.checked) ozSec.add(x.dataset.paOzsec); else ozSec.delete(x.dataset.paOzsec); }); const sy = $('pa-oz-say'); if (sy) sy.textContent = ozSec.size + ' seçili'; ev.stopPropagation(); return; }
    if (c.id === 'pa-oz-arsivle') { if (ozYuk) ozYuk.arsivle = c.checked; ev.stopPropagation(); return; }
  }, true);
  el.addEventListener('input', degisti); el.addEventListener('change', degisti);
}
let modu = 'prim';   // 'uyg' = Uygulamalar sekmesi (Özel prim ve destekler)
async function ac(m) { modu = m === 'uyg' ? 'uyg' : 'prim'; alt = modu === 'uyg' ? 'ozel' : (alt === 'ozel' ? 'hesap' : alt); await acIc(); olayBagla(); if (modu === 'uyg' && W.destekYukleSon) Promise.resolve(W.destekYukleSon()).then(() => { if (modu === 'uyg' && !ozDuzen) yeniden(); }).catch(() => {}); if (yonetici() && !sonuc && !otoHesap && alt === 'hesap') { otoHesap = true; hesapla(); }
  setTimeout(() => { otoYayin().then(() => { try { const el = document.querySelector('.pa2-hero-a'); if (el && !otoCalisiyor && typeof yeniden === 'function') yeniden(); } catch (_e) { /* yoksay */ } }); }, 2500); }   // V12.53: Prim sekmesi açılınca da otomatik yayın denenir + durum rozeti yenilenir

// ═══ V13.0: ADMIN ÖZET EKRANI — yönetici açılışta ürün listesi yerine "bugün bakılacaklar"ı görür (arama yazınca ürünler gelir) ═══
const ozetKucuk = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let ozetKapali = false, ozetKurulu = false, ozetSayi = 0;
const ozetAd = x => String((x.sale && x.sale.userAd) || (x.sale && x.sale.user) || '?').split('@')[0].split(' ').map((w, i) => i ? w.charAt(0) + '.' : w).join(' ');
function ozetVeri() {
  const ay0 = ayar() || {}, kamp = ozUyarilar(ay0), t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const sor = anlikAcik(), bugun = sor.filter(x => x.s.t >= t0.getTime()), eski = sor.filter(x => x.s.t < t0.getTime());
  const grupla = l => { const m = {}; l.forEach(x => { const a = ozetAd(x); m[a] = (m[a] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const kis = {}; anlikSorun.forEach(x => { const a = ozetAd(x); kis[a] = (kis[a] || 0) + 1; });
  const cok = Object.entries(kis).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const bit = kamp.filter(x => x.s === 'bitti'), tuk = kamp.filter(x => x.s === 'tukendi'), yak = kamp.filter(x => x.s === 'yaklasan'), az = kamp.filter(x => x.s === 'az');
  return { bit, tuk, yak, az, bugun, eski, bugunKisi: grupla(bugun), eskiKisi: grupla(eski), cok, acil: tuk.length + bit.length + bugun.length, yakinda: yak.length + az.length + (eski.length ? 1 : 0) + cok.length };
}
const ozetListe = (l, n) => l.slice(0, n || 2).map(x => x.ad).join(', ') + (l.length > (n || 2) ? ' +' + (l.length - (n || 2)) : '');

// ── V13.1: Özet panosu verisi (ayın teslim edilen satışları; günde en çok 1 saatte bir okunur, yerel önbellekli) ──
const LS_OZ = 'prim-oz13';
let ozetD = null, ozetYukleniyor = false;
async function ozetSatisKayitlari(a) {
  const b = kopru(), { bas, bit } = P.ayAralik(a), iso = x => new Date(x).toISOString();
  const sn = await b.getDocs(b.query(b.collection(b.db, 'sales'), b.where('ts', '>=', iso(bas)), b.where('ts', '<', iso(bit)))), kapali = new Set();
  for (const alan of ['silindi.t', 'iptalBilgi.t', 'iade.t']) { try { const q = await b.getDocs(b.query(b.collection(b.db, 'sevkiyatlar'), b.where(alan, '>=', bas))); q.docs.forEach(d => kapali.add(d.id)); } catch (_e) { /* okunamazsa liste eksik filtrelenir */ } }
  return sn.docs.map(d => ({ ...d.data(), id: d.id })).filter(x => (!x.tip || x.tip === 'satis') && !x.iptal && !kapali.has(x.id)).map(x => ({ sale: x, damga: P.damgaGecerli(x.prim) || P.damga(x, ayar(), urunBul), teslimT: Date.parse(x.ts) }));
}
async function ozetOncekiAy(a) {   // geçen ayın günlük cirosu (satış tarihine göre) — 12 saat önbellek
  const [y, m] = a.split('-').map(Number), on = m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'), c = lsGet('prim-oz13-on');
  if (c && c.ay === on && Date.now() - c.t < 12 * 3600000) return c;
  try { const R = await ozetSatisKayitlari(on), g = {}; R.forEach(r => { const k = P.gunStr(r.teslimT), v = ((r.damga && r.damga.kalemler) || []).reduce((q, z) => q + (Number(z.netKdvsiz) || 0), 0); g[k] = (g[k] || 0) + v; }); Object.keys(g).forEach(k => { g[k] = Math.round(g[k]); }); const o = { ay: on, t: Date.now(), gunluk: g }; lsSet('prim-oz13-on', o); return o; } catch (_e) { return null; }
}
async function ozetSonucYukle(zorla) {
  if (ozetYukleniyor || !yonetici()) return;
  const a = P.ayStr(Date.now()), c = lsGet(LS_OZ);
  if (!zorla && c && c.v === 6 && c.ay === a && Date.now() - c.t < 3600000) { ozetD = c; return; }
  ozetYukleniyor = true;
  try {
    await ayarYukle(false); if (!hedeflerYuklendi) await hedefleriYukle(); await kisileriYukle();
    const kay = await ozetSatisKayitlari(a), onceki = await ozetOncekiAy(a);   // V13.7: Özet SATIŞ tarihine göre (iptal/silinen hariç); prim ekranları teslim tarihine göre kalır
    const s2 = P.aySonuc({ kayitlar: kay, ayar: ayar(), hedefler: hedefTaslak, ay: a, bugun: Date.now(), urunBul, duzeltmeler, donem: null, gorunum: gorunumler[a] || {}, bekleyenler: [] });
    const gunluk = {}; s2.kisiler.forEach(k => k.kalemler.forEach(x => { const g = P.gunStr(x.t); const v = ((x.d && x.d.kalemler) || []).reduce((s, z) => s + (Number(z.netKdvsiz) || 0), 0); gunluk[g] = (gunluk[g] || 0) + v; }));
    const e = s2.ekip, urun = {}, gam = {}, kamp = {};
    s2.kisiler.forEach(k => k.kalemler.forEach(x => ((x.d && x.d.kalemler) || []).forEach(z => { const v = Number(z.netKdvsiz) || 0, ad = String(z.ad || '?'), g = String(z.gam || 'Gamsız'); (urun[ad] = urun[ad] || { ad, adet: 0, ciro: 0 }); urun[ad].adet++; urun[ad].ciro += v; (gam[g] = gam[g] || { ad: g, adet: 0, ciro: 0 }); gam[g].adet++; gam[g].ciro += v; })));
    kay.forEach(r => { const s = r.sale || {}, seen = new Set(); ((s.fiyat && s.fiyat.kalemler) || []).forEach(z => String(z.kampanya || '').split(' · ').forEach(n => { n = n.trim(); if (n && !seen.has(n)) { seen.add(n); (kamp[n] = kamp[n] || { ad: n, adet: 0 }).adet++; } })); });
    const top = (o, n) => Object.values(o).sort((x, y) => y.ciro - x.ciro).slice(0, n).map(x => ({ ad: x.ad, adet: x.adet, ciro: Math.round(x.ciro) }));
    const satilan = null;
    const kmp = { T: { birlesen: { t: 0, n: 0 }, kilitli: { t: 0, n: 0 }, bagimsiz: { t: 0, n: 0 } }, G: {}, K: { uyg: { t: 0, n: 0 }, vba: { t: 0, n: 0 } }, D: { firma: 0, marka: 0 }, kalem: 0, kampKalem: 0, liste: 0, ind: 0 };
    try {   // V13.6: kampanya yapısı — satıştaki seçili kampanyalar (⎇ birleşen · 🔒 birleşmeyen · ⌗ bağımsız); ❖ proje fiyatı kapsam dışı
      kay.forEach(r => { const sl = r.sale; if (!sl) return;
        (sl.urunler || []).forEach(u => { if (!u || u._projeNakit !== undefined || u._sigorta || u._hizmet) return; kmp.kalem++; kmp.liste += Number(u.nakit) || 0;
          const cs = Array.isArray(u._campaigns) ? u._campaigns : [], sel = u._selectedCamps || {}, pk = cs.filter((c, i) => sel[i] === true), ham = pk.reduce((q, c) => q + (Number(c.tutar) || 0), 0), cd = Number(u._campDisc) || 0;
          if (!(cd > 0) || !(ham > 0)) return; const k = cd / ham; kmp.kampKalem++; kmp.ind += cd;
          pk.forEach(c => { const v = (Number(c.tutar) || 0) * k, tip = c.tip === 'kilitli' ? 'kilitli' : c.tip === 'bagimsiz' ? 'bagimsiz' : 'birlesen', metin = String(c.metin || ''), aile = tip === 'bagimsiz' ? (metin.trim().split(/\s+/)[0] || 'BAGIMSIZ') : String(c.grup || '?');
            kmp.T[tip].t += v; kmp.T[tip].n++; const g = (kmp.G[aile] = kmp.G[aile] || { ad: aile, tip, t: 0, n: 0 }); g.t += v; g.n++; const kk = /kalan\s+\d+\/\d+/.test(metin) ? 'uyg' : 'vba'; kmp.K[kk].t += v; kmp.K[kk].n++; }); });
        ((sl.fiyat && sl.fiyat.destek) || []).forEach(x => { if (x && Number(x.tutar) > 0) kmp.D[x.tur === 'marka' ? 'marka' : 'firma'] += Number(x.tutar) * (Number(x.adet) || 1); }); });
      kmp.G = Object.values(kmp.G).sort((a, b) => b.t - a.t).slice(0, 8).map(g => ({ ...g, t: Math.round(g.t) }));
      ['birlesen', 'kilitli', 'bagimsiz'].forEach(k => { kmp.T[k].t = Math.round(kmp.T[k].t); }); ['uyg', 'vba'].forEach(k => { kmp.K[k].t = Math.round(kmp.K[k].t); }); kmp.D.firma = Math.round(kmp.D.firma); kmp.D.marka = Math.round(kmp.D.marka); kmp.ind = Math.round(kmp.ind); kmp.liste = Math.round(kmp.liste);
    } catch (_e) { /* kampanya analizi panoyu ASLA bozmaz */ }
    let odeme = {}; try { odeme = tahsilatToplam(kay.map(r => r.sale).filter(Boolean)); } catch (_e) { odeme = {}; }
    ozetD = { v: 6, t: Date.now(), ay: a, satilan, odeme, kmp, onceki, gun: e.gun, gunSayisi: e.gunSayisi, bek: e.beklenenOran, toplam: e.toplamKdvsiz, hedef: e.toplamHedef, indirim: e.indirimOrani, gunluk,
      urunler: top(urun, 5), gamlar: top(gam, 5), kampanyalar: Object.values(kamp).sort((x, y) => y.adet - x.adet).slice(0, 6),
      kisiler: s2.kisiler.map(k => { const bgs = P.gunStr(Date.now()); let bc = 0; k.kalemler.forEach(x => { if (P.gunStr(x.t) === bgs) bc += ((x.d && x.d.kalemler) || []).reduce((q, z) => q + (Number(z.netKdvsiz) || 0), 0); }); return { ad: k.ad, em: k.email, v: Math.round(k.kdvsiz), h: Math.round(k.hedef), y: k.hedefYuzde, ind: k.indirimOrani, adet: k.satisSayisi, bg: Math.round(bc) }; }).sort((x, y) => y.v - x.v).slice(0, 12) };
    lsSet(LS_OZ, ozetD);
  } catch (er) { console.warn('özet panosu:', er && er.message); }
  ozetYukleniyor = false; try { ozetYenile(); } catch (_e) { /* */ }
}
const ozetPara = n => { n = Number(n) || 0; return n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' Mn ₺' : n >= 1e3 ? Math.round(n / 1e3) + ' B ₺' : Math.round(n) + ' ₺'; };
function ozetHalka(d) {
  if (!(d.hedef > 0)) return '<div class="oz13-kart"><div class="oz13-kb">Ay hedefi</div><div class="oz13-hm"><b>' + ozetPara(d.toplam) + '</b><small>Bu ay satış (satış tarihine göre) · KDV hariç</small><span class="oz13-chip k">Personel hedefleri girilmemiş</span><small>Prim → Ayarlar bölümünden hedef girince ilerleme halkası burada görünür.</small></div></div>';
  const y = d.hedef > 0 ? d.toplam / d.hedef * 100 : 0, R = 44, C = 2 * Math.PI * R, dolu = Math.min(100, y) / 100 * C, bek = Math.min(100, d.bek), ang = bek / 100 * 2 * Math.PI - Math.PI / 2;
  const mx = 55 + R * Math.cos(ang), my = 55 + R * Math.sin(ang), mx2 = 55 + (R + 8) * Math.cos(ang), my2 = 55 + (R + 8) * Math.sin(ang), onde = y >= d.bek, fark = d.toplam - d.hedef * d.bek / 100;
  return '<div class="oz13-kart"><div class="oz13-kb">Ay hedefi</div><div class="oz13-hl"><svg viewBox="0 0 110 110" width="118" height="118" role="img" aria-label="Ay hedefi %' + Math.round(y) + '"><circle cx="55" cy="55" r="' + R + '" fill="none" stroke="#ece9e6" stroke-width="10"/><circle cx="55" cy="55" r="' + R + '" fill="none" stroke="' + (onde ? '#0f6b3a' : '#c8102e') + '" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + dolu.toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 55 55)"/><line x1="' + mx.toFixed(1) + '" y1="' + my.toFixed(1) + '" x2="' + mx2.toFixed(1) + '" y2="' + my2.toFixed(1) + '" stroke="#16151a" stroke-width="3" stroke-linecap="round"/><text x="55" y="53" text-anchor="middle" font-size="21" font-weight="800" fill="#16151a">%' + Math.round(y) + '</text><text x="55" y="68" text-anchor="middle" font-size="8.5" fill="#5d5a63">hedefin</text></svg>'
    + '<div class="oz13-hm"><b>' + ozetPara(d.toplam) + '</b><small>hedef ' + ozetPara(d.hedef) + ' · KDV hariç</small><span class="oz13-chip ' + (onde ? 'y' : 'k') + '">' + (onde ? '▲ Beklentinin ' + ozetPara(fark) + ' önünde' : '▼ Beklentinin ' + ozetPara(-fark) + ' gerisinde') + '</span><small>Siyah çizgi: bugün olması gereken (%' + Math.round(d.bek) + ')</small></div></div></div>';
}
function ozetGunluk(d) {
  const [yy, mm] = d.ay.split('-').map(Number), n = d.gunSayisi || new Date(yy, mm, 0).getDate(), V = [], bg = Number(P.gunStr(Date.now()).slice(8, 10));
  for (let i = 1; i <= n; i++) V.push(Number(d.gunluk[d.ay + '-' + String(i).padStart(2, '0')]) || 0);
  const ort7 = V.map((_, i) => i > bg - 1 ? null : V.slice(Math.max(0, i - 6), i + 1).reduce((a, b) => a + b, 0) / Math.min(7, i + 1));
  const mx = Math.max(1, ...V, d.hedef / n), W0 = 320, H = 96, bw = W0 / n, ort = d.hedef / n, topl = V.reduce((a, b) => a + b, 0);
  const bars = V.map((v, i) => { const h = Math.max(v > 0 ? 2 : 0, v / mx * H), g = i + 1; return '<rect x="' + (i * bw + 1).toFixed(1) + '" y="' + (H - h).toFixed(1) + '" width="' + (bw - 2).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2" fill="' + (g === bg ? '#c8102e' : g > bg ? '#f1eeeb' : (ort > 0 && v >= ort ? '#0f6b3a' : '#16151a')) + '"/>'; }).join('');
  const pts = ort7.map((v, i) => v == null ? null : ((i * bw + bw / 2).toFixed(1) + ',' + (H - v / mx * H).toFixed(1))).filter(Boolean).join(' ');
  const O0 = d.onceki && d.onceki.gunluk, OV0 = []; if (O0) { for (let i = 1; i <= n; i++) OV0.push(Number(O0[d.onceki.ay + '-' + String(i).padStart(2, '0')]) || 0); }
  const opts = OV0.length ? OV0.map((_, i) => ((i * bw + bw / 2).toFixed(1) + ',' + (H - Math.min(mx, OV0.slice(Math.max(0, i - 6), i + 1).reduce((a, b) => a + b, 0) / Math.min(7, i + 1)) / mx * H).toFixed(1))).join(' ') : '';
  const yl = (H - ort / mx * H).toFixed(1), son7 = V.slice(Math.max(0, bg - 7), bg).reduce((a, b) => a + b, 0), once7 = V.slice(Math.max(0, bg - 14), Math.max(0, bg - 7)).reduce((a, b) => a + b, 0);
  const dg = once7 > 0 ? (son7 - once7) / once7 * 100 : null, bug = V[bg - 1] || 0, gecen = V.slice(0, bg - 1).filter(v => v > 0), ortGun = gecen.length ? gecen.reduce((a, b) => a + b, 0) / gecen.length : 0;
  const en = V.map((v, i) => [v, i + 1]).sort((a, b) => b[0] - a[0])[0], z = V.map((v, i) => [v, i + 1]).filter(x => x[1] < bg && x[0] > 0).sort((a, b) => a[0] - b[0])[0], gerek = d.hedef > 0 ? Math.max(0, d.hedef - (topl - bug)) / Math.max(1, n - bg + 1) : 0;
  const O = d.onceki && d.onceki.gunluk, OV = []; if (O) { for (let i = 1; i <= 31; i++) OV.push(Number(O[d.onceki.ay + '-' + String(i).padStart(2, '0')]) || 0); }
  const onTopl = OV.slice(0, bg).reduce((a, b) => a + b, 0), ay = onTopl > 0 ? (topl - onTopl) / onTopl * 100 : null;
  return '<div class="oz13-kart"><div class="oz13-kb">Günlük ciro · satışa göre · KDV hariç</div><div class="oz13-mini"><div><small>Bugün</small><b>' + ozetPara(bug) + '</b><em class="' + (gerek > 0 ? (bug >= gerek ? 'y' : 'k') : '') + '">' + (gerek > 0 ? (bug >= gerek ? '✓ ' : '▼ ') + 'bugün gereken ' + ozetPara(gerek) : '') + '</em></div><div><small>Son 7 gün</small><b>' + ozetPara(son7) + '</b><em class="' + (dg == null ? '' : dg >= 0 ? 'y' : 'k') + '">' + (dg == null ? '—' : (dg >= 0 ? '▲ %' : '▼ %') + Math.abs(Math.round(dg)) + ' önceki 7 güne göre') + '</em></div><div><small>Geçen aya göre</small><b>' + (ay == null ? '—' : (ay >= 0 ? '▲ %' : '▼ %') + Math.abs(Math.round(ay))) + '</b><em>' + (onTopl > 0 ? 'geçen ay ' + bg + '. güne kadar ' + ozetPara(onTopl) : 'veri yok') + '</em></div></div>'
    + '<svg viewBox="0 0 ' + W0 + ' ' + (H + 16) + '" width="100%" role="img" aria-label="Günlük ciro grafiği">' + bars + '' + (opts ? '<polyline points="' + opts + '" fill="none" stroke="#a7a2ab" stroke-width="1.6" stroke-dasharray="3 3" stroke-linejoin="round"/>' : '') + '<polyline points="' + pts + '" fill="none" stroke="#b86e00" stroke-width="2" stroke-linejoin="round"/><line x1="0" x2="' + W0 + '" y1="' + yl + '" y2="' + yl + '" stroke="#c8102e" stroke-width="1" stroke-dasharray="4 3"/><text x="0" y="' + (H + 12) + '" font-size="9" fill="#5d5a63">1</text><text x="' + (W0 / 2) + '" y="' + (H + 12) + '" font-size="9" text-anchor="middle" fill="#5d5a63">' + Math.round(n / 2) + '</text><text x="' + W0 + '" y="' + (H + 12) + '" font-size="9" text-anchor="end" fill="#5d5a63">' + n + '</text></svg>'
    + '<div class="oz13-alt"><span><i style="background:#0f6b3a"></i>günlük hedefi aşan gün</span><span><i style="background:#16151a"></i>altında</span><span><i style="background:#b86e00"></i>7 günlük ortalama</span><span><i style="background:#a7a2ab"></i>geçen ay 7 günlük ort.</span></div><div class="oz13-alt"><span>Ay toplamı <b>' + ozetPara(topl) + '</b></span><span>İşlem yapılan gün ort. <b>' + ozetPara(ortGun) + '</b></span><span>En iyi gün <b>' + (en[0] > 0 ? en[1] + ' · ' + ozetPara(en[0]) : '—') + '</b></span>' + (z && gecen.length > 1 ? '<span>En düşük gün <b>' + z[1] + ' · ' + ozetPara(z[0]) + '</b></span>' : '') + '</div></div>';
}
function ozetKisiler(d) {
  if (!d.kisiler.length) return '';
  const sor = {}; anlikSorun.forEach(x => { const e = String(x.sale.user || '').toLowerCase(), q = (x.s.k[0] && x.s.k[0].metin) || '?', K = (sor[e] = sor[e] || { n: 0, acik: 0, neden: {} }); K.n++; const isl = !!(ayar().sorunGorulen || {})[x.id] || !!duzeltmeler[x.id]; if (!isl) { K.acik++; const nd = String(q).replace(/[−-]?\s*[\d.,]+.*$/, '').trim().slice(0, 22) || 'Diğer'; K.neden[nd] = (K.neden[nd] || 0) + 1; } });   // V14.21: Prim → Sorunlu ile aynı mantık — görüldü/düzeltilen satırlar açık sayılmaz, sorun adı yalnız açık olanlardan
  let ksm = null; try { if (sonuc) ksm = sorunKisiSay(); } catch (_e) { ksm = null; }   // Prim hesabı yüklüyse sayı doğrudan Prim → Sorunlu'dan gelir
  const sat = d.kisiler.map(k => { const S0 = sor[String(k.em || '').toLowerCase()] || { n: 0, acik: 0, neden: {} }, S = ksm ? { ...S0, acik: ksm[String(k.em || '').toLowerCase()] || ksm[k.em] || 0, n: Math.max(S0.n, ksm[String(k.em || '').toLowerCase()] || 0) } : S0, nd = Object.entries(S.neden).sort((a, b) => b[1] - a[1])[0], y = Math.round(k.y || 0), cl = !(k.h > 0) ? '' : y >= d.bek ? 'y' : y >= d.bek - 15 ? 's' : 'k', oran = k.adet > 0 ? S.acik / k.adet * 100 : 0, sc = S.acik === 0 ? 'y' : (oran >= 25 || S.acik >= 3) ? 'k' : 's';
    return '<tr><td><b>' + ozetKucuk(String(k.ad).split(' ')[0]) + '</b>' + (nd ? '<small>' + ozetKucuk(nd[0]) + (nd[1] > 1 ? ' ×' + nd[1] : '') + '</small>' : '') + '</td><td>' + k.adet + '</td><td>' + ozetPara(k.v) + '</td><td class="' + cl + '">' + (k.h > 0 ? '%' + y : '—') + '</td><td class="' + sc + '">' + (S.acik ? S.acik + ' <em>açık</em>' : '✓') + (S.n > S.acik ? '<small>' + (S.n - S.acik) + ' işlendi</small>' : '') + '</td><td class="' + (k.ind > d.indirim * 1.3 ? 'k' : k.ind > d.indirim ? 's' : 'y') + '">%' + String(k.ind).replace('.', ',') + '</td></tr>'; }).join('');
  return '<div class="oz13-kart"><div class="oz13-kb">Personel analizi · kişi kişi</div><div class="oz13-tw"><table class="oz13-tb"><thead><tr><th>Kişi</th><th>Satış</th><th>Ciro</th><th>Hedef</th><th>Sorun*</th><th>İnd.</th></tr></thead><tbody>' + sat + '</tbody></table></div><div class="oz13-alt"><span>*Sorun: Prim → Sorunlu ile aynı sayı (kontrol bekleyen); işlenenler ayrıca yazılır</span><span>İnd.: indirim oranı (ekip %' + String(d.indirim).replace('.', ',') + ')</span></div></div>';
}
const ozetKn = t => String(t || '').replace(/[^\p{L}\p{N}\s+\-.,/&]/gu, '').replace(/\s+/g, ' ').trim();
function ozetDestekVeri() {
  const A = ayar() || {}, S = W._destekSayacGlobal || {}, bg = P.gunStr(Date.now()), m = new Map();
  (A.destekler || []).forEach(e => { if (!e || e.arsiv || e.aktif === false || !(Number(e.limit) > 0)) return; if (e.bas && e.bas > bg) return; if (e.bit && e.bit < bg) return;
    const key = P.destekHavuzE(e); if (m.has(key)) return; const h = S[key], ku = Number((h && h.kullanilan) || 0), lim = Number(e.limit); m.set(key, { id: String(e.id || '?'), kod: String(e.kod || ''), ku, lim, p: ku / lim }); });
  return [...m.values()];
}
function ozetKampanya() {
  const U = ozUyarilar(ayar() || {});
  const blok = (l, cls, bas) => l.length ? '<button type="button" class="oz13-kt ' + cls + '" data-oz13-git="uyg"><i></i><span><b>' + l.length + '</b> ' + bas + '</span><em>›</em></button><div class="oz13-chs">' + l.slice(0, 8).map(x => '<span class="oz13-ch">' + ozetKucuk(x.ad) + '</span>').join('') + (l.length > 8 ? '<span class="oz13-ch m">+' + (l.length - 8) + '</span>' : '') + '</div>' : '';
  const dur = blok(U.filter(x => x.s === 'tukendi'), 'k', 'sübvansiyonun adedi bitti, hâlâ açık · kapatın ya da limit artırın') + blok(U.filter(x => x.s === 'bitti'), 'k', 'sübvansiyonun süresi bitti · arşive alın') + blok(U.filter(x => x.s === 'yaklasan'), 's', 'sübvansiyon 3 gün içinde bitiyor');
  return '<div class="oz13-kart"><div class="oz13-kb">Marka sübvansiyonu · müdahale gerekenler</div>' + (dur || '<div class="oz13-ok">✓ Adedi biten, süresi dolan ya da yakında bitecek sübvansiyon yok</div>') + '</div>';
}
function ozetOdeme(d) {
  const O = Object.entries(d.odeme || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]); if (!O.length) return '';
  const top = O.reduce((a, [, v]) => a + v, 0), mx = O[0][1], ad = { 'Kart/POS': 'Kart / POS', 'Tüketici kredisi': 'Tüketici kredisi', 'Teslimde nakit': 'Teslimde nakit', 'Samsung TR': 'Samsung TR' };
  return '<div class="oz13-kart"><div class="oz13-kb">Ödeme tipleri · bu ay</div>' + O.map(([k, v]) => '<div class="oz13-pr"><span class="oz13-pa w">' + ozetKucuk(ad[k] || k) + '</span><span class="oz13-pb"><i class="y" style="width:' + (v / mx * 100).toFixed(1) + '%"></i></span><b style="width:84px">%' + Math.round(v / top * 100) + ' · ' + ozetPara(v) + '</b></div>').join('') + '<div class="oz13-alt"><span>Bu ay yapılan satışların tahsilat dağılımı (KDV dahil)</span></div></div>';
}
function ozetMarka(d) {
  const K = d.kmp; if (!K || !K.kampKalem) return '';
  const T = K.T, top = T.birlesen.t + T.kilitli.t + T.bagimsiz.t || 1, pc = x => (x / top * 100).toFixed(1), mx = Math.max(1, ...(K.G || []).map(g => g.t));
  const sim = { birlesen: '⎇', kilitli: '🔒', bagimsiz: '⌗' }, kt = K.K.uyg.t + K.K.vba.t || 1, ky = Math.round(K.ind / Math.max(1, K.liste) * 100);
  return '<div class="oz13-kart"><div class="oz13-kb">Kampanya yapısı · bu ay</div>'
    + '<div class="oz13-mini"><div><small>Kampanyalı ürün</small><b>%' + Math.round(K.kampKalem / Math.max(1, K.kalem) * 100) + '</b><em>' + K.kampKalem + ' / ' + K.kalem + ' kalem</em></div><div><small>Toplam kampanya indirimi</small><b>' + ozetPara(K.ind) + '</b><em>liste fiyatın %' + ky + '\'i</em></div></div>'
    + '<div class="oz13-st" role="img" aria-label="Kampanya türüne göre indirim dağılımı"><i class="y" style="width:' + pc(T.birlesen.t) + '%"></i><i class="s" style="width:' + pc(T.kilitli.t) + '%"></i><i class="b" style="width:' + pc(T.bagimsiz.t) + '%"></i></div>'
    + '<div class="oz13-alt"><span><i style="background:#0f6b3a"></i>⎇ birleşen ' + ozetPara(T.birlesen.t) + '</span><span><i style="background:#b86e00"></i>🔒 birleşmeyen ' + ozetPara(T.kilitli.t) + '</span><span><i style="background:#2b4ea2"></i>⌗ bağımsız ' + ozetPara(T.bagimsiz.t) + '</span></div>'
    + '<div class="oz13-kb" style="margin-top:12px">Giriş yoluna göre</div>'
    + '<div class="oz13-pr"><span class="oz13-pa w">Uygulamalar (adetli, tarihli)</span><span class="oz13-pb"><i class="b" style="width:' + (K.K.uyg.t / Math.max(K.K.uyg.t, K.K.vba.t, 1) * 100).toFixed(1) + '%"></i></span><b style="width:84px">%' + Math.round(K.K.uyg.t / kt * 100) + ' · ' + ozetPara(K.K.uyg.t) + '</b></div>'
    + '<div class="oz13-pr"><span class="oz13-pa w">VBA push (uzun tarihli)</span><span class="oz13-pb"><i class="y" style="width:' + (K.K.vba.t / Math.max(K.K.uyg.t, K.K.vba.t, 1) * 100).toFixed(1) + '%"></i></span><b style="width:84px">%' + Math.round(K.K.vba.t / kt * 100) + ' · ' + ozetPara(K.K.vba.t) + '</b></div>'
    + ((K.D.firma + K.D.marka) > 0 ? '<div class="oz13-alt"><span>Destek kaynağı: Firma <b>' + ozetPara(K.D.firma) + '</b> · Marka <b>' + ozetPara(K.D.marka) + '</b></span></div>' : '')
    + '<div class="oz13-kb" style="margin-top:12px">En çok indirim veren kampanyalar</div>'
    + (K.G || []).map(g => '<div class="oz13-pr"><span class="oz13-pa w">' + (sim[g.tip] || '') + ' ' + ozetKucuk(g.ad) + '</span><span class="oz13-pb"><i class="' + (g.tip === 'bagimsiz' ? 'b' : g.tip === 'kilitli' ? 's' : 'y') + '" style="width:' + (g.t / mx * 100).toFixed(1) + '%"></i></span><b style="width:84px">' + ozetPara(g.t) + ' · ' + g.n + '</b></div>').join('')
    + '<div class="oz13-alt"><span>Bu ay yapılan satışlar (iptal/silinen hariç) · proje (❖) fiyatları hariç · rakam kalem sayısıdır</span></div></div>';
}
function ozetDestek() {
  const L = ozetDestekVeri(); if (!L.length) return '';
  const say = { tuk: 0, yuk: 0, kul: 0, hic: 0 }; let tk = 0, tl = 0; const G = {};
  L.forEach(x => { say[x.p >= 1 ? 'tuk' : x.p >= 0.75 ? 'yuk' : x.p > 0 ? 'kul' : 'hic']++; tk += Math.min(x.ku, x.lim); tl += x.lim; const g = (G[x.id] = G[x.id] || { id: x.id, ku: 0, lim: 0, n: 0 }); g.ku += Math.min(x.ku, x.lim); g.lim += x.lim; g.n++; });
  const n = L.length, pc = k => (say[k] / n * 100).toFixed(1), renk = p => p >= 0.9 ? 'k' : p >= 0.6 ? 's' : 'y';
  const gr = Object.values(G).sort((a, b) => b.lim - a.lim).slice(0, 6);
  const yuk = L.filter(x => x.p >= 0.75 && x.p < 1).sort((a, b) => b.p - a.p).slice(0, 6);
  return '<div class="oz13-kart"><div class="oz13-kb">Adetli destekler · kullanım (Uygulamalar)</div><div class="oz13-mini"><div><small>Genel doluluk</small><b>%' + (tl ? Math.round(tk / tl * 100) : 0) + '</b><em>' + tk + ' / ' + tl + ' adet</em></div><div><small>Adet limitli sübvansiyon</small><b>' + n + '</b><em>' + say.hic + ' tanesi hiç kullanılmadı</em></div></div>'
    + '<div class="oz13-st" role="img" aria-label="Kampanya kullanım dağılımı"><i class="k" style="width:' + pc('tuk') + '%"></i><i class="s" style="width:' + pc('yuk') + '%"></i><i class="y" style="width:' + pc('kul') + '%"></i><i class="g" style="width:' + pc('hic') + '%"></i></div>'
    + '<div class="oz13-alt"><span><i style="background:#c8102e"></i>bitti ' + say.tuk + '</span><span><i style="background:#b86e00"></i>dolmak üzere ' + say.yuk + '</span><span><i style="background:#0f6b3a"></i>kullanılıyor ' + say.kul + '</span><span><i style="background:#d9d5d1"></i>hiç ' + say.hic + '</span></div>'
    + '<div class="oz13-kb" style="margin-top:12px">Gruba göre doluluk</div>' + gr.map(g => { const p = g.lim ? g.ku / g.lim : 0; return '<div class="oz13-pr"><span class="oz13-pa w">' + ozetKucuk(g.id) + '</span><span class="oz13-pb"><i class="' + renk(p) + '" style="width:' + Math.max(p > 0 ? 3 : 0, p * 100).toFixed(1) + '%"></i></span><b class="' + renk(p) + '" style="width:84px">%' + Math.round(p * 100) + ' · ' + g.ku + '/' + g.lim + '</b></div>'; }).join('')
    + (yuk.length ? '<div class="oz13-kb" style="margin-top:12px">Dolmak üzere</div><div class="oz13-chs">' + yuk.map(x => '<span class="oz13-ch">' + ozetKucuk(x.id + ' · ' + x.kod) + ' ' + x.ku + '/' + x.lim + '</span>').join('') + '</div>' : '') + '</div>';
}
function ozetUrunler(d) {
  const U = d.urunler || [], G = d.gamlar || []; if (!U.length) return '';
  const mu = Math.max(1, ...U.map(x => x.ciro)), mg = Math.max(1, ...G.map(x => x.ciro));
  return '<div class="oz13-kart"><div class="oz13-kb">En çok ciro getiren ürünler</div>' + U.map(x => '<div class="oz13-pr"><span class="oz13-pa w">' + ozetKucuk(x.ad) + '</span><span class="oz13-pb"><i class="y" style="width:' + (x.ciro / mu * 100) + '%"></i></span><b style="width:64px">' + ozetPara(x.ciro) + '</b></div>').join('') + '<div class="oz13-kb" style="margin-top:12px">Gama göre ciro</div>' + G.map(x => '<div class="oz13-pr"><span class="oz13-pa w">' + ozetKucuk(x.ad) + '</span><span class="oz13-pb"><i class="s" style="width:' + (x.ciro / mg * 100) + '%"></i></span><b style="width:64px">' + ozetPara(x.ciro) + '</b></div>').join('') + '</div>';
}
function ozetKontrol() {   // V14.21: Hata kontrolü — yuvarlak göstergeler (halka + dairesel kategori düğmeleri)
  const v = ozetVeri();
  const T = [['tuk', v.tuk.length, 'Adedi bitti', 'uyg', 'k'], ['bit', v.bit.length, 'Süresi bitti', 'uyg', 'k'], ['bugun', v.bugun.length, 'Bugün sorunlu', 'sorun', 'k'], ['eski', v.eski.length, 'Açık sorunlu', 'sorun', 's'], ['yak', v.yak.length, '3 günde bitiyor', 'uyg', 's'], ['az', v.az.length, 'Adedi azaldı', 'uyg', 's']];
  const kk = T.filter(t => t[4] === 'k').reduce((a, t) => a + t[1], 0), ss = T.filter(t => t[4] === 's').reduce((a, t) => a + t[1], 0), top = kk + ss;
  const dur = kk ? 'k' : ss ? 's' : 'y', basl = kk ? 'Acil kontrol gerekiyor' : ss ? 'Dikkat edilecekler var' : 'Her şey yolunda';
  const R = 42, C = 2 * Math.PI * R, oran = top ? Math.min(1, kk / Math.max(1, top)) : 0, kd = (C * oran).toFixed(1), sd = (C * (1 - oran)).toFixed(1);
  const halka = '<svg viewBox="0 0 100 100" width="104" height="104" role="img" aria-label="' + esc(basl) + '"><circle cx="50" cy="50" r="' + R + '" fill="none" stroke="#ece9e6" stroke-width="9"/>'
    + (top ? '<circle cx="50" cy="50" r="' + R + '" fill="none" stroke="#b86e00" stroke-width="9" stroke-linecap="round" stroke-dasharray="' + sd + ' ' + C.toFixed(1) + '" stroke-dashoffset="-' + kd + '" transform="rotate(-90 50 50)"/>' + (kk ? '<circle cx="50" cy="50" r="' + R + '" fill="none" stroke="#c8102e" stroke-width="9" stroke-linecap="round" stroke-dasharray="' + kd + ' ' + C.toFixed(1) + '" transform="rotate(-90 50 50)"/>' : '') : '<circle cx="50" cy="50" r="' + R + '" fill="none" stroke="#0f6b3a" stroke-width="9" transform="rotate(-90 50 50)"/>')
    + '<text x="50" y="' + (top ? 55 : 59) + '" text-anchor="middle" font-size="' + (top ? 26 : 30) + '" font-weight="800" fill="' + (dur === 'k' ? '#c8102e' : dur === 's' ? '#b86e00' : '#0f6b3a') + '">' + (top ? top : '✓') + '</text>' + (top ? '<text x="50" y="68" text-anchor="middle" font-size="8" fill="#5d5a63">kontrol</text>' : '') + '</svg>';
  const dai = T.map(t => '<button type="button" class="oz13-dai ' + (t[1] ? t[4] : 'y') + '" data-oz13-git="' + t[3] + '"' + (t[1] ? '' : ' tabindex="-1"') + '><span class="oz13-dc">' + (t[1] ? t[1] : '✓') + '</span><small>' + esc(t[2]) + '</small></button>').join('');
  return '<div class="oz13-kart"><div class="oz13-kb">Hata kontrolü</div><div class="oz13-hk"><div class="oz13-hk-h">' + halka + '<div><b class="' + dur + '">' + esc(basl) + '</b><small>' + (top ? kk + ' acil · ' + ss + ' dikkat' : 'Kampanya ve satışlarda hata görünmüyor') + '</small></div></div><div class="oz13-dais">' + dai + '</div></div></div>';
}
function ozetPano() {
  const d = ozetD, tamam = d && d.v === 6 && d.ay === P.ayStr(Date.now()); let h = ozetKontrol();
  if (tamam) h += ozetHalka(d) + ozetGunluk(d) + ozetKisiler(d) + ozetOdeme(d) + ozetMarka(d) + ozetDestek() + ozetKampanya() + ozetUrunler(d);
  else h += '<div class="oz13-kart oz13-yuk">' + (ozetYukleniyor ? 'Bu ayın verileri yükleniyor…' : 'Aylık pano verisi henüz yok.') + '</div>' + ozetDestek() + ozetKampanya();
  if (d) h += '<p class="oz13-not">Veri: ' + new Date(d.t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) + ' · <button type="button" class="oz13-lnk" data-oz13-git="yenile">Yenile</button> · <button type="button" class="oz13-lnk" data-oz13-git="onar">Destek adetlerini onar</button></p>';
  return h;
}
function ozetPersonelHtml() {
  const d = ozetD; if (!d || d.v !== 6 || d.ay !== P.ayStr(Date.now())) return '<div class="oz13-pp-k"><p>Veriler yükleniyor… Birkaç saniye sonra tekrar açın.</p></div>';
  const [yy, mm] = d.ay.split('-').map(Number), n = d.gunSayisi || new Date(yy, mm, 0).getDate(), bg = Number(P.gunStr(Date.now()).slice(8, 10)), V = [];
  for (let i = 1; i <= n; i++) V.push(Number(d.gunluk[d.ay + '-' + String(i).padStart(2, '0')]) || 0);
  const topl = V.reduce((a, b) => a + b, 0), bug = V[bg - 1] || 0, gerek = d.hedef > 0 ? Math.max(0, d.hedef - (topl - bug)) / Math.max(1, n - bg + 1) : 0, hp = gerek > 0 ? Math.min(100, bug / gerek * 100) : 100;
  const hedefGun = d.hedef > 0 ? d.hedef / n : 0, gecen = V.slice(0, bg - 1).filter(v => v > 0), asan = hedefGun > 0 ? gecen.filter(v => v >= hedefGun).length : 0;
  const ay = d.hedef > 0 ? Math.min(100, topl / d.hedef * 100) : 0, tar = new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
  const ilk = d.kisiler.filter(k => k.v > 0).slice(0, 3), yil = d.kisiler.filter(k => k.bg > 0).sort((a, b) => b.bg - a.bg)[0];
  const U = ozUyarilar(ayar() || {}).filter(x => x.s === 'yaklasan' || x.s === 'az').slice(0, 4), mu = Math.max(1, ...(d.urunler || []).slice(0, 3).map(x => x.ciro));
  const ad = k => ozetKucuk(String(k.ad).split(' ')[0]);
  return '<div class="oz13-pp-k"><div class="oz13-pp-t">' + ozetKucuk(tar) + '</div>'
    + (gerek > 0 ? '<div class="oz13-pp-c"><small>BUGÜNÜN HEDEFİ</small><b>' + ozetPara(gerek) + '</b><div class="oz13-pp-b"><i class="' + (hp >= 100 ? 'y' : 'k') + '" style="width:' + hp.toFixed(0) + '%"></i></div><p>' + (hp >= 100 ? '✅ Hedef tamam. Yapılan ' + ozetPara(bug) + '. Aferin ekip!' : 'Yapılan <b>' + ozetPara(bug) + '</b> · Kalan <b>' + ozetPara(gerek - bug) + '</b>') + '</p></div>' : '<div class="oz13-pp-c"><small>BUGÜN YAPILAN</small><b>' + ozetPara(bug) + '</b></div>')
    + (d.hedef > 0 ? '<div class="oz13-pp-c"><small>AYIN HEDEFİ</small><b>%' + Math.round(ay) + '</b><div class="oz13-pp-b"><i class="' + (ay >= d.bek ? 'y' : 'k') + '" style="width:' + ay.toFixed(0) + '%"></i><u style="left:' + Math.min(100, d.bek).toFixed(0) + '%"></u></div><p>Siyah çizgi: bugün olması gereken yer · Hedefi geçen gün: <b>' + asan + '</b></p></div>' : '')
    + (yil ? '<div class="oz13-pp-c"><small>⭐ BUGÜNÜN YILDIZI</small><b>' + ad(yil) + '</b><p>' + ozetPara(yil.bg) + ' sattı</p></div>' : '')
    + (ilk.length ? '<div class="oz13-pp-c"><small>🏆 AYIN İLK 3\'Ü</small>' + ilk.map((k, i) => '<div class="oz13-pp-r"><span>' + (i + 1) + '. ' + ad(k) + '</span><b>' + ozetPara(k.v) + '</b></div>').join('') + '</div>' : '')
    + (U.length ? '<div class="oz13-pp-c"><small>⏳ KAÇIRMA — BİTMEK ÜZERE</small>' + U.map(x => '<div class="oz13-pp-r"><span>' + ozetKucuk(x.ad) + '</span><b>' + (x.s === 'az' ? 'az kaldı' : 'yakında biter') + '</b></div>').join('') + '</div>' : '')
    + ((d.urunler || []).length ? '<div class="oz13-pp-c"><small>📦 AYIN ÇOK SATAN ÜRÜNLERİ</small>' + d.urunler.slice(0, 3).map(x => '<div class="oz13-pp-r"><span>' + ozetKucuk(x.ad) + '</span><b>' + x.adet + ' adet</b></div>').join('') + '</div>' : '') + '</div>';
}
function ozetPersonelAc() {
  let o = document.getElementById('oz13-pp'); if (!o) { o = document.createElement('div'); o.id = 'oz13-pp'; document.body.appendChild(o); o.addEventListener('click', e => { if (e.target.closest('[data-oz13-pk]') || e.target === o) { o.style.display = 'none'; document.body.style.overflow = ''; } }); }
  o.innerHTML = '<button type="button" class="oz13-pp-x" data-oz13-pk="1">✕ Kapat</button>' + ozetPersonelHtml(); o.style.display = 'block'; document.body.style.overflow = 'hidden';
  if (!ozetD || ozetD.v !== 6) ozetSonucYukle(false).then(() => { if (o.style.display === 'block') o.innerHTML = '<button type="button" class="oz13-pp-x" data-oz13-pk="1">✕ Kapat</button>' + ozetPersonelHtml(); });
}
function ozetHtml() {
  ozetSayi = ozetVeri().acil;
  return '<div class="oz13-ust"><small>Yönetici panosu</small><button type="button" class="oz13-pbtn" data-oz13-git="personel">👥 Personele göster</button></div>' + ozetPano() + '<button type="button" class="oz13-urun" data-oz13-git="urun">Ürün listesini göster ›</button><p class="oz13-not">Ürün aramak için yukarıdaki kutuya yazmanız yeterli.</p>';
}
function ozetCss() {
  if (document.getElementById('oz13-css')) return; const s = document.createElement('style'); s.id = 'oz13-css';
  s.textContent = '#admin-ozet{display:none;padding:12px 14px 96px;max-width:640px;margin:0 auto;font-family:inherit}body.oz13-ac #admin-ozet{display:block}body.oz13-ac #tab-urunler .table-wrapper,body.oz13-ac #trend-panel{display:none!important}'
    + '.oz13-ust{display:flex;flex-direction:column;gap:2px;margin:2px 2px 12px}.oz13-ust small{font-size:.74rem;color:#5d5a63}.oz13-ust b{font-size:1.25rem;letter-spacing:-.01em}'
    + '.oz13-hero{display:flex;gap:14px;align-items:center;background:#fff;border-radius:20px;padding:16px;box-shadow:0 8px 24px rgba(22,21,26,.10);border:1px solid #ece9e6}'
    + '.oz13-no{flex:none;width:60px;height:60px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:1.7rem;font-weight:800}.oz13-hero.k .oz13-no{background:#fde8eb;color:#b00d27}.oz13-hero.s .oz13-no{background:#fdf0d5;color:#8a5200}.oz13-hero.y .oz13-no{background:#dff5e8;color:#0f6b3a}'
    + '.oz13-tx{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}.oz13-tx b{font-size:.95rem}.oz13-tx small{font-size:.8rem;color:#5d5a63;overflow-wrap:anywhere}'
    + '.oz13-bs{display:flex;align-items:center;gap:8px;margin:16px 2px 8px;font-size:.72rem;font-weight:800;letter-spacing:.07em;text-transform:uppercase}.oz13-bs i{width:8px;height:8px;border-radius:50%}.oz13-bs.k{color:#b00d27}.oz13-bs.k i{background:#c8102e}.oz13-bs.s{color:#8a5200}.oz13-bs.s i{background:#b86e00}.oz13-bs.y{color:#0f6b3a}.oz13-bs.y i{background:#0f6b3a}'
    + '.oz13-sat{all:unset;box-sizing:border-box;width:100%;cursor:pointer;display:flex;gap:12px;align-items:center;background:#fff;border-radius:16px;padding:13px;margin-bottom:8px;border:1px solid #ece9e6}.oz13-sat.k{border-color:#f3c6cd}.oz13-sat.s{border-color:#f0dcb4}.oz13-sat:active{transform:scale(.99)}'
    + '.oz13-ik{flex:none;width:40px;height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center}.oz13-sat.k .oz13-ik{background:#fde8eb;color:#b00d27}.oz13-sat.s .oz13-ik{background:#fdf0d5;color:#8a5200}'
    + '.oz13-bt{flex:none;font-size:.78rem;font-weight:800}.oz13-sat.k .oz13-bt{color:#b00d27}.oz13-sat.s .oz13-bt{color:#8a5200}'
    + '.oz13-kart{background:#fff;border-radius:18px;padding:14px;margin-bottom:10px;border:1px solid #ece9e6;box-shadow:0 2px 10px rgba(22,21,26,.05)}.oz13-kb{font-size:.72rem;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#5d5a63;margin-bottom:10px}.oz13-yuk{text-align:center;color:#5d5a63;font-size:.82rem}'
    + '.oz13-hl{display:flex;gap:14px;align-items:center}.oz13-hm{display:flex;flex-direction:column;gap:5px;min-width:0}.oz13-hm b{font-size:1.35rem;letter-spacing:-.02em}.oz13-hm small{font-size:.72rem;color:#5d5a63}.oz13-chip{display:inline-block;align-self:flex-start;border-radius:99px;padding:3px 10px;font-size:.72rem;font-weight:800}.oz13-chip.y{background:#dff5e8;color:#0f6b3a}.oz13-chip.k{background:#fde8eb;color:#b00d27}'
    + '.oz13-alt{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:8px;font-size:.72rem;color:#5d5a63}.oz13-alt b{color:#16151a}.oz13-alt i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:4px;vertical-align:-1px}'
    + '.oz13-pr{display:flex;align-items:center;gap:8px;margin:7px 0;font-size:.78rem}.oz13-pa{flex:none;width:64px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.oz13-pa.w{width:112px;font-size:.72rem}.oz13-pb{position:relative;flex:1;height:10px;background:#f1eeeb;border-radius:99px;overflow:visible}.oz13-pb i{position:absolute;left:0;top:0;bottom:0;border-radius:99px}.oz13-pb i.y{background:#0f6b3a}.oz13-pb i.s{background:#b86e00}.oz13-pb i.k{background:#c8102e}.oz13-pb u{position:absolute;top:-3px;bottom:-3px;width:2px;background:#16151a;border-radius:2px}.oz13-pr b{flex:none;width:44px;text-align:right}.oz13-pr b.y{color:#0f6b3a}.oz13-pr b.s{color:#8a5200}.oz13-pr b.k{color:#b00d27}.oz13-lnk{all:unset;cursor:pointer;color:#b00d27;font-weight:700}'
    + '.oz13-mini{display:flex;gap:12px;margin-bottom:8px}.oz13-mini>div{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}.oz13-mini small{font-size:.7rem;color:#5d5a63}.oz13-mini b{font-size:1.05rem}.oz13-mini em{font-style:normal;font-size:.7rem;font-weight:700;color:#5d5a63}.oz13-mini em.y{color:#0f6b3a}.oz13-mini em.k{color:#b00d27}'
    + '.oz13-tw{overflow-x:auto;margin:0 -4px}.oz13-tb{width:100%;border-collapse:collapse;font-size:.76rem}.oz13-tb th{font-size:.64rem;text-transform:uppercase;letter-spacing:.04em;color:#5d5a63;text-align:right;padding:4px 4px;border-bottom:1px solid #ece9e6;white-space:nowrap}.oz13-tb th:first-child,.oz13-tb td:first-child{text-align:left}.oz13-tb td{text-align:right;padding:8px 4px;border-bottom:1px solid #f3f1ef;white-space:nowrap;font-variant-numeric:tabular-nums}.oz13-tb td b{display:block;font-size:.8rem}.oz13-tb td small{display:block;font-size:.64rem;color:#5d5a63;max-width:84px;overflow:hidden;text-overflow:ellipsis}.oz13-tb td em{font-style:normal;font-size:.62rem}.oz13-tb td.y{color:#0f6b3a;font-weight:700}.oz13-tb td.s{color:#8a5200;font-weight:700}.oz13-tb td.k{color:#b00d27;font-weight:700}'
    + '.oz13-hk-h{display:flex;align-items:center;gap:14px;margin-bottom:12px}.oz13-hk-h b{display:block;font-size:.95rem}.oz13-hk-h b.k{color:#c8102e}.oz13-hk-h b.s{color:#b86e00}.oz13-hk-h b.y{color:#0f6b3a}.oz13-hk-h small{display:block;font-size:.72rem;color:#5d5a63;margin-top:2px}.oz13-dais{display:grid;grid-template-columns:repeat(3,1fr);gap:10px 6px}.oz13-dai{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:5px;text-align:center;-webkit-tap-highlight-color:transparent}.oz13-dai small{font-size:.64rem;color:#5d5a63;line-height:1.15}.oz13-dc{width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:1.05rem;font-weight:800;border:3px solid #d9d5d1;color:#5d5a63;background:#fff;transition:transform .15s}.oz13-dai:active .oz13-dc{transform:scale(.92)}.oz13-dai.k .oz13-dc{border-color:#c8102e;color:#c8102e;background:#fff1f2;box-shadow:0 0 0 4px rgba(200,16,46,.10)}.oz13-dai.s .oz13-dc{border-color:#b86e00;color:#b86e00;background:#fffbeb;box-shadow:0 0 0 4px rgba(184,110,0,.10)}.oz13-dai.y .oz13-dc{border-color:#b7dfc6;color:#0f6b3a;background:#f2faf5}'
    + '.oz13-kt{all:unset;box-sizing:border-box;width:100%;cursor:pointer;display:flex;gap:10px;align-items:center;padding:9px 10px;margin-bottom:6px;border-radius:12px;font-size:.8rem}.oz13-kt i{flex:none;width:9px;height:9px;border-radius:50%}.oz13-kt span{flex:1;min-width:0;overflow-wrap:anywhere}.oz13-kt em{font-style:normal;font-weight:800}.oz13-kt.k{background:#fde8eb;color:#7a0a1c}.oz13-kt.k i{background:#c8102e}.oz13-kt.s{background:#fdf0d5;color:#6b4000}.oz13-kt.s i{background:#b86e00}.oz13-ok{font-size:.8rem;color:#0f6b3a;font-weight:700;padding:4px 2px}'
    + '.oz13-yol{background:#fff;border-radius:16px;padding:12px 14px;display:flex;flex-direction:column;gap:9px;border:1px solid #ece9e6}.oz13-yol div{display:flex;justify-content:space-between;font-size:.82rem}.oz13-yol span{color:#5d5a63}.oz13-yol b.y{color:#0f6b3a}.oz13-yol b.s{color:#8a5200}.oz13-yol b.k{color:#b00d27}'
    + '.oz13-ust{flex-direction:row!important;align-items:center;justify-content:space-between}.oz13-pbtn{all:unset;cursor:pointer;background:#16151a;color:#fff;font-size:.74rem;font-weight:700;padding:7px 12px;border-radius:99px}'
    + '.oz13-chs{display:flex;flex-wrap:wrap;gap:5px;margin:0 0 8px}.oz13-ch{font-size:.68rem;font-weight:700;background:#f1eeeb;color:#16151a;border-radius:8px;padding:3px 7px;font-variant-numeric:tabular-nums}.oz13-ch.m{background:#16151a;color:#fff}'
    + '.oz13-st{display:flex;height:14px;border-radius:99px;overflow:hidden;background:#f1eeeb;margin:2px 0 4px}.oz13-st i{display:block;height:100%}.oz13-st i.k{background:#c8102e}.oz13-st i.s{background:#b86e00}.oz13-st i.y{background:#0f6b3a}.oz13-st i.g{background:#d9d5d1}.oz13-st i.b{background:#2b4ea2}.oz13-pb i.b{background:#2b4ea2}'
    + '#oz13-pp{font-family:inherit;display:none;position:fixed;inset:0;z-index:99999;background:#f6f4f2;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:calc(12px + env(safe-area-inset-top,0px)) 14px 40px}.oz13-pp-k{max-width:560px;margin:0 auto;display:flex;flex-direction:column;gap:12px}.oz13-pp-x{all:unset;cursor:pointer;position:sticky;top:0;display:block;margin:0 0 8px auto;background:#16151a;color:#fff;font-size:.8rem;font-weight:700;padding:8px 14px;border-radius:99px;z-index:2}'
    + '.oz13-pp-t{font-size:1.1rem;font-weight:800;color:#16151a;text-align:center}.oz13-pp-c{background:#fff;border-radius:22px;padding:18px;border:1px solid #ece9e6;box-shadow:0 6px 20px rgba(22,21,26,.07);text-align:center}.oz13-pp-c small{display:block;font-size:.72rem;font-weight:800;letter-spacing:.08em;color:#5d5a63;margin-bottom:6px;text-align:center}.oz13-pp-c>b{display:block;font-size:2.6rem;letter-spacing:-.03em;line-height:1.1;color:#16151a}.oz13-pp-c p{margin:8px 0 0;font-size:.95rem;color:#3a3840}'
    + '.oz13-pp-b{position:relative;height:16px;background:#ece9e6;border-radius:99px;margin:12px 0 4px;overflow:visible}.oz13-pp-b i{position:absolute;left:0;top:0;bottom:0;border-radius:99px}.oz13-pp-b i.y{background:#0f6b3a}.oz13-pp-b i.k{background:#c8102e}.oz13-pp-b u{position:absolute;top:-4px;bottom:-4px;width:3px;background:#16151a;border-radius:2px}'
    + '.oz13-pp-r{display:flex;justify-content:space-between;gap:10px;text-align:left;font-size:1rem;padding:9px 0;border-top:1px solid #f1eeeb}.oz13-pp-r:first-of-type{border-top:0}.oz13-pp-r span{min-width:0;overflow-wrap:anywhere}.oz13-pp-r b{flex:none}'
    + '.oz13-urun{all:unset;box-sizing:border-box;width:100%;text-align:center;margin-top:14px;padding:12px;border-radius:14px;background:#16151a;color:#fff;font-weight:700;font-size:.85rem;cursor:pointer}.oz13-not{text-align:center;font-size:.72rem;color:#5d5a63;margin:8px 0 0}';
  document.head.appendChild(s);
}
function ozetGorunum() {
  try { if (document.hidden) return;   // V14.16: gizli sekmede 700 ms yoklama çalışmasın
    if (!ozetKurulu) return; const s = document.getElementById('search'), ac = yonetici() && !ozetKapali && !(s && s.value.trim()) && !W._campAraAktif && (typeof W._aktifMainTab === 'undefined' || W._aktifMainTab === 'urunler') && document.getElementById('app-content') && document.getElementById('app-content').style.display !== 'none';
    document.body.classList.toggle('oz13-ac', !!ac); if (ac) ozetYenile(true);
  } catch (_e) { /* görünüm */ }
}
let ozetSon = '';
function ozetYenile(sessiz) {
  try {
    const el = document.getElementById('admin-ozet'); if (!el) return; const h = ozetHtml(); if (h !== ozetSon) { ozetSon = h; el.innerHTML = h; }
    adminNokta();
  } catch (_e) { /* görünüm */ }
}
async function destekOnarCalistir() {
  try {
    if (!W._destekOnar) return;
    if (!(await onay('Destek adetleri onarılsın mı?\n\nSilinmiş, iptal veya iade edilmiş satışların tükettiği kampanya adetleri geri açılır. Başka bir değişiklik yapılmaz.'))) return;
    const r = await W._destekOnar();
    if (W.showToast) W.showToast(r.hata ? '⚠️ ' + r.hata : (r.serbest.length ? '✓ ' + r.serbest.length + ' satışın destek adedi geri açıldı: ' + r.serbest.slice(0, 6).join(', ') : '✓ Düzeltilecek adet yok'), r.hata ? 'warning' : 'success');
  } catch (e) { if (W.showToast) W.showToast('⚠️ Onarılamadı: ' + (e && e.message), 'warning'); }
}
function ozetGit(g) {
  if (g === 'urun') { ozetKapali = true; ozetGorunum(); return; }
  if (g === 'yenile') { ozetSonucYukle(true); return; }
  if (g === 'onar') { destekOnarCalistir(); return; }
  if (g === 'personel') { ozetPersonelAc(); return; }
  if (typeof W.openAdmin !== 'function') return;
  Promise.resolve(W.openAdmin()).then(() => { if (g === 'uyg') { if (typeof W.switchAdminTab === 'function') W.switchAdminTab('uyg'); } else { alt = 'hesap'; sorunKisi = ''; if (typeof W.switchAdminTab === 'function') W.switchAdminTab('prim'); } }).catch(() => {});
}
function ozetKur() {
  if (ozetKurulu || !yonetici()) return; const ap = document.getElementById('app-content'); if (!ap || ap.style.display === 'none') return;
  const tp = document.getElementById('trend-panel'); if (!tp || !tp.parentNode) return;
  ozetCss(); const d = document.createElement('div'); d.id = 'admin-ozet'; tp.parentNode.insertBefore(d, tp); ozetKurulu = true;
  d.addEventListener('click', e => { const b = e.target.closest('[data-oz13-git]'); if (b) ozetGit(b.getAttribute('data-oz13-git')); });
  document.addEventListener('click', e => { const b = e.target.closest('.tab-btn[data-tab]'); if (!b) return; if (b.dataset.tab === 'urunler') { ozetKapali = !!(document.body.classList.contains('oz13-ac')); setTimeout(ozetGorunum, 30); } else setTimeout(ozetGorunum, 30); }, true);
  document.addEventListener('input', e => { if (e.target && e.target.id === 'search') { if (e.target.value.trim()) ozetKapali = false; ozetGorunum(); } });
  setInterval(() => { try { const ap0 = document.getElementById('app-content'); if (document.hidden || !ap0 || ap0.style.display === 'none') return; ozetGorunum(); } catch (_e) { /* yoksay */ } }, 3000);   // V14.20: çıkış yapılmışken/sekme gizliyken çalışmaz
  anlikBaslat(); ayarYukle(false).then(ozetGorunum).catch(() => {}); ozetSonucYukle(false); setInterval(() => { const ap1 = document.getElementById('app-content'); if (!document.hidden && ap1 && ap1.style.display !== 'none' && document.body.classList.contains('oz13-ac')) ozetSonucYukle(false); }, 600000); ozetGorunum();
}
let ozetKurZ = null, ozetKurAralik = 2000;
function ozetKurTik() { try { ozetKur(); if (ozetKurulu) { clearInterval(ozetKurZ); return; } const ap = document.getElementById('app-content'); if (ap && ap.style.display !== 'none' && !yonetici() && ozetKurAralik < 20000) { ozetKurAralik = 20000; clearInterval(ozetKurZ); ozetKurZ = setInterval(ozetKurTik, ozetKurAralik); } } catch (_e) { /* yoksay */ } }
ozetKurZ = setInterval(ozetKurTik, ozetKurAralik);   // V14.10: kurulunca yoklama durur; personelde 2 sn yerine 20 sn (yönetici girişi yine yakalanır)

W.PrimAdmin = { anlikBaslat, anlikDurdur, satisDamga: sl => { try { return P.damgaGecerli(sl.prim) || P.damga(sl, ayar(), urunBul); } catch (_e) { return null; } }, ozetGit, anlikTara, xlsxIndir, otoYayin, arkaPlan, ac, yenile: () => { taslak = null; return ac(modu); }, get versiyon() { return String(W.APP_BUILD || '').split('-')[0] || 'V14'; } };

// ── V12.7: Premium admin teması (tüm admin paneli) ───────────────────────────
(function premiumTema() {
  if (typeof document === 'undefined' || document.getElementById('admin-premium-css')) return;
  const s = document.createElement('style'); s.id = 'admin-premium-css';
  s.textContent = `
#admin-modal{--pr-ink:#14161C;--pr-ink2:#232733;--pr-gold:#C9A24B;--pr-gold2:#E6C77A;--pr-card:#fff;--pr-line:rgba(20,22,28,.08);--pr-bg:#F4F5F8;--pr-sh:0 1px 2px rgba(20,22,28,.04),0 6px 20px rgba(20,22,28,.06)}
#admin-modal.admin-modal-overlay{background:rgba(10,12,18,.62);backdrop-filter:blur(10px) saturate(1.2)}
#admin-modal .admin-modal-content{background:var(--pr-bg);border-radius:22px 22px 0 0;box-shadow:0 -12px 48px rgba(0,0,0,.35);max-width:640px}
#admin-modal .admin-header{background:linear-gradient(135deg,var(--pr-ink) 0%,var(--pr-ink2) 100%);padding:16px 18px 14px;position:relative;border-bottom:1px solid rgba(201,162,75,.35)}
#admin-modal .admin-header::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:1px;background:linear-gradient(90deg,transparent,var(--pr-gold),transparent);opacity:.8}
#admin-modal .admin-header-icon{width:38px;height:38px;border-radius:12px;display:inline-flex;align-items:center;justify-content:center;background:linear-gradient(145deg,var(--pr-gold2),var(--pr-gold));color:#241a05;box-shadow:0 4px 14px rgba(201,162,75,.4);font-size:1.05rem}
#admin-modal .admin-header-name{color:#fff;font-weight:800;font-size:1rem;letter-spacing:.01em}
#admin-modal .admin-header-sub{color:rgba(255,255,255,.55);font-size:.7rem;margin-top:2px}
#admin-modal .admin-refresh-btn,#admin-modal .admin-logout-btn,#admin-modal .close-modal-btn{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);color:#fff;border-radius:11px;transition:background .15s,transform .1s}
#admin-modal .admin-refresh-btn:hover,#admin-modal .admin-logout-btn:hover,#admin-modal .close-modal-btn:hover{background:rgba(255,255,255,.16)}
#admin-modal .admin-refresh-btn:active,#admin-modal .admin-logout-btn:active,#admin-modal .close-modal-btn:active{transform:scale(.96)}
#admin-modal .admin-tabs{gap:4px;padding:10px 12px;background:var(--pr-bg);border-bottom:none}
#admin-modal .admin-tab{flex:0 0 auto;min-width:0;padding:8px 14px;border:1px solid var(--pr-line);border-radius:999px;background:#fff;color:#5b6272;font-weight:700;font-size:.74rem;box-shadow:0 1px 2px rgba(20,22,28,.04)}
#admin-modal .admin-tab:hover{color:var(--pr-ink)}
#admin-modal .admin-tab.active{background:linear-gradient(135deg,var(--pr-ink),var(--pr-ink2));color:var(--pr-gold2);border-color:var(--pr-ink);box-shadow:0 4px 12px rgba(20,22,28,.25)}
#admin-modal .admin-body{background:var(--pr-bg);padding-bottom:24px}
#admin-modal .admin-stats-grid{gap:10px;padding:4px 12px 8px}
#admin-modal .stat-card{background:var(--pr-card);border:1px solid var(--pr-line);border-radius:16px;box-shadow:var(--pr-sh);padding:14px 10px;position:relative;overflow:hidden}
#admin-modal .stat-card::before{content:"";position:absolute;left:0;right:0;top:0;height:3px;background:linear-gradient(90deg,var(--pr-gold),var(--pr-gold2));opacity:.85}
#admin-modal .stat-card-val{color:var(--pr-ink);font-weight:800;letter-spacing:-.02em}
#admin-modal .stat-card-lbl{color:#7a8190;letter-spacing:.06em}
#admin-modal .stat-card-clickable{transition:transform .15s,box-shadow .15s}
#admin-modal .stat-card-clickable:hover{transform:translateY(-2px);box-shadow:0 2px 4px rgba(20,22,28,.05),0 12px 28px rgba(20,22,28,.12)}
#admin-modal .pa2-fil-ara{display:flex;gap:8px;margin:8px 0}#admin-modal .pa2-fil-ara select{flex:1;min-width:0}
#admin-modal .pa2-karar{display:flex;flex-direction:column;gap:6px;margin-top:12px;padding:12px 14px;border-radius:14px;background:linear-gradient(135deg,#fffbeb,#fef3c7);border:1px solid #fcd34d;color:#78350f;font-size:.8rem}#admin-modal .pa2-karar b{font-size:.9rem}#admin-modal .pa2-karar .pa2-btn{align-self:flex-start}
#admin-modal .pa2-oner{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}#admin-modal .pa2-oner button{font-size:.72rem}#admin-modal .pa2-dzhata{background:#fee2e2;color:#991b1b;border-radius:12px;padding:9px 12px;margin-top:10px;font-size:.78rem;font-weight:600}
#admin-modal .pa2-sat{position:relative;background:var(--pr-card);border:1px solid var(--pr-line);border-radius:18px;box-shadow:var(--pr-sh);padding:14px 14px 12px 18px;overflow:hidden;margin-bottom:10px}
#admin-modal .pa2-sh{background:linear-gradient(135deg,var(--pr-ink) 0%,var(--pr-ink2) 100%);color:#fff;border-radius:22px;padding:16px 16px 12px;margin-bottom:12px;box-shadow:var(--pr-sh);border:1px solid rgba(201,162,75,.35)}
#admin-modal .pa2-sh-ust{display:flex;justify-content:space-between;gap:12px;align-items:center}#admin-modal .pa2-sh h3{margin:2px 0 4px;font-size:1.12rem;color:#fff}#admin-modal .pa2-sh p{margin:0;font-size:.74rem;color:rgba(255,255,255,.72)}#admin-modal .pa2-sh .pa2-eyebrow{color:var(--pr-gold2)}
#admin-modal .pa2-sh-rak{flex:none;width:58px;height:58px;border-radius:18px;background:linear-gradient(145deg,var(--pr-gold2),var(--pr-gold));color:var(--pr-ink);display:flex;flex-direction:column;align-items:center;justify-content:center}#admin-modal .pa2-sh-rak b{font-size:1.35rem;line-height:1}#admin-modal .pa2-sh-rak span{font-size:.58rem;font-weight:700}
#admin-modal .pa2-sh-alt{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}#admin-modal .pa2-sh-alt span{font-size:.66rem;background:rgba(255,255,255,.1);border-radius:999px;padding:3px 9px;color:rgba(255,255,255,.88)}
#admin-modal .pa2-pkler{display:flex;gap:8px;overflow-x:auto;padding:2px 2px 8px;margin-bottom:4px;-webkit-overflow-scrolling:touch}
#admin-modal .pa2-pk{flex:none;display:inline-flex;align-items:center;gap:6px;border:1px solid var(--pr-line);background:var(--pr-card);border-radius:999px;padding:4px 10px 4px 4px;font-size:.74rem;font-weight:700;color:var(--pr-ink);cursor:pointer}
#admin-modal .pa2-pk .pa2-av{width:24px;height:24px;font-size:.7rem}#admin-modal .pa2-pk i{font-style:normal;background:#ef4444;color:#fff;border-radius:999px;font-size:.62rem;padding:1px 6px}
#admin-modal .pa2-pk.on{background:var(--pr-ink);color:#fff;border-color:var(--pr-ink)}
#admin-modal .pa2-ana{margin-bottom:8px}#admin-modal .pa2-fdet{margin:4px 0 8px}#admin-modal .pa2-fdet summary{font-size:.74rem;font-weight:700;cursor:pointer}
#admin-modal .pa2-ger{display:flex;gap:9px;align-items:flex-start;margin-top:9px;padding:9px 11px;border-radius:14px;background:linear-gradient(135deg,#f4f8ff,#fff);border:1px solid #cfe0fb}#admin-modal .pa2-ger>i{font-style:normal;font-size:1rem}#admin-modal .pa2-ger b{display:block;font-size:.84rem;color:#14161C}#admin-modal .pa2-ger small{display:block;font-size:.66rem;color:#64748b;margin-top:1px}
#admin-modal .pa2-ger.bos{background:#fff7ed;border-color:#fed7aa}#admin-modal .pa2-ger.bos b{color:#9a3412}
#admin-modal .pa2-kbad{color:#dc2626;font-weight:800}
#admin-modal .pa2-sat-ust>div{min-width:0;overflow-wrap:anywhere}#admin-modal .pa2-sat .pa2-sag{flex:none;max-width:48%}
#admin-modal .pa2-dzbtn{display:flex;width:100%;justify-content:space-between;align-items:center;margin:8px 0;padding:12px 14px;border-radius:16px;border:1px solid var(--pr-line);background:var(--pr-card);color:var(--pr-ink);font-weight:700;font-size:.82rem;cursor:pointer}#admin-modal .pa2-dzbtn b{margin-left:auto;margin-right:10px;background:#ede9fe;color:#6d28d9;border-radius:999px;padding:1px 9px;font-size:.72rem}#admin-modal .pa2-dzbtn i{font-style:normal}
#admin-modal .pa2-dzr2{display:flex;justify-content:space-between;gap:10px;padding:12px 13px;margin-bottom:8px;border-radius:16px;background:var(--pr-card);color:var(--pr-ink);border:1px solid var(--pr-line);border-left:4px solid #8b5cf6}
#admin-modal .pa2-dzr2 .u{min-width:0;flex:1;overflow-wrap:anywhere}#admin-modal .pa2-dzr2 .u b{display:block;font-size:.84rem;color:var(--pr-ink)}#admin-modal .pa2-dzr2 .u small{display:block;font-size:.68rem;color:#64748b;margin-top:1px}#admin-modal .pa2-dzr2 .n{margin-top:6px;font-size:.74rem;color:#4c1d95;background:#f5f3ff;border-radius:10px;padding:6px 9px}
#admin-modal .pa2-dzr2 .p{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:2px}#admin-modal .pa2-dzr2 .p s{font-size:.68rem;color:#94a3b8}#admin-modal .pa2-dzr2 .p b{font-size:.98rem;color:var(--pr-ink)}#admin-modal .pa2-dzr2 .p button{margin-top:6px}
#admin-modal .pa2-ksf{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 10px}#admin-modal .pa2-ksf button{border:1px solid var(--pr-line);background:var(--pr-card);color:var(--pr-ink);border-radius:999px;padding:6px 12px;font-size:.74rem;font-weight:700;cursor:pointer}#admin-modal .pa2-ksf button b{margin-left:4px;opacity:.7}
#admin-modal .pa2-ksf button.on{background:var(--pr-ink);color:#fff;border-color:var(--pr-ink)}#admin-modal .pa2-ksf button.dzl.on{background:#6d28d9;border-color:#6d28d9}#admin-modal .pa2-ksf button.sn.on{background:#dc2626;border-color:#dc2626}
#admin-modal .pa2-mini{position:relative;border-radius:16px;margin:0 0 10px;padding:12px 12px 12px 16px;background:var(--pr-card);border:1px solid var(--pr-line);overflow:hidden}
#admin-modal .pa2-mini::before{content:"";position:absolute;left:0;top:0;bottom:0;width:5px;background:#cbd5e1}
#admin-modal .pa2-mini.dzl{background:linear-gradient(135deg,#f5f3ff 0%,#fff 70%);border-color:#c4b5fd;box-shadow:0 6px 18px rgba(109,40,217,.12)}#admin-modal .pa2-mini.dzl::before{background:linear-gradient(#a78bfa,#6d28d9)}
#admin-modal .pa2-mini.sn{background:linear-gradient(135deg,#fff5f5 0%,#fff 70%);border-color:#fecaca}#admin-modal .pa2-mini.sn::before{background:linear-gradient(#f87171,#dc2626)}
#admin-modal .pa2-snband{margin:8px 0 2px;padding:8px 10px;border-radius:12px;background:#fee2e2;color:#7f1d1d}#admin-modal .pa2-snband span{display:block;font-size:.6rem;font-weight:800;letter-spacing:.08em;color:#b91c1c}#admin-modal .pa2-snband b{display:block;font-size:.78rem;margin-top:2px}#admin-modal .pa2-gorband{margin:8px 0 2px;padding:5px 10px;border-radius:10px;background:#dcfce7;color:#14532d;font-size:.7rem;font-weight:700;display:inline-block}#admin-modal .pa2-mini.gor{border-color:#bbf7d0}#admin-modal .pa2-mini.gor::before{background:#22c55e}#admin-modal .pa2-snust{margin:0 0 12px;padding:10px;border-radius:16px;background:#fff1f2;border:1px solid #fecaca;flex-basis:100%}
#admin-modal .pa2-dzband{margin:8px 0 2px;padding:8px 10px;border-radius:12px;background:#ede9fe;color:#4c1d95;overflow-wrap:anywhere}#admin-modal .pa2-dzband span{display:block;font-size:.6rem;font-weight:800;letter-spacing:.08em;color:#6d28d9}#admin-modal .pa2-dzband b{display:block;font-size:.8rem;margin-top:2px}#admin-modal .pa2-dzband small{display:block;font-size:.66rem;opacity:.75;margin-top:1px}
#admin-modal .pa2-yeniprim{font-style:normal;font-weight:800;color:#6d28d9;background:#ede9fe;border-radius:8px;padding:1px 7px}
#admin-modal .pa2-ksf.top{position:sticky;top:0;z-index:6;margin:0 0 10px;padding:8px 2px;background:linear-gradient(var(--pr-bg,#f6f6f8) 78%,rgba(246,246,248,0));gap:8px}
#admin-modal .pa2-ksf.top button{flex:1 1 0;display:flex;align-items:center;justify-content:center;gap:6px;min-width:0;padding:10px 6px;border-radius:14px;font-size:.78rem;white-space:nowrap;box-shadow:0 2px 8px rgba(15,23,42,.06)}
#admin-modal .pa2-ksf.top button b{margin:0;background:rgba(15,23,42,.08);border-radius:999px;padding:1px 8px;opacity:1}#admin-modal .pa2-ksf.top button.on b{background:rgba(255,255,255,.25)}
#admin-modal .pa2-mini{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:8px 12px;text-transform:none;letter-spacing:normal}
#admin-modal .pa2-mini>div:first-child{flex:1 1 180px;min-width:0;overflow-wrap:anywhere}#admin-modal .pa2-mini .pa2-sag{flex:1 1 130px;min-width:0;text-align:right}
#admin-modal .pa2-kisi,#admin-modal .pa2-detay,#admin-modal .pa2-akis,#admin-modal .pa2-ak{min-width:0;max-width:100%}#admin-modal .pa2 input,#admin-modal .pa2 select,#admin-modal .pa2 textarea{min-width:0;max-width:100%;box-sizing:border-box}
#admin-modal .pa2-anlik{display:flex;justify-content:space-between;align-items:center;gap:10px;border:1px solid #f0d9a8;background:linear-gradient(135deg,#fffaf0,#fff);border-radius:18px;padding:12px 14px;margin-bottom:12px}#admin-modal .pa2-anlik-b{font-weight:800;font-size:1rem}#admin-modal .pa2-bek{margin:12px 0}#admin-modal .pa2-bek-b{font-weight:800;margin:0 2px 8px}#admin-modal .pa2-bek-b small{display:block;font-weight:500;color:#64748b;font-size:.74rem;margin-top:2px}#admin-modal .pa2-sat.bek::before{background:linear-gradient(#94a3b8,#64748b)}#admin-modal .pa2-sat.bek{margin-bottom:10px}#admin-modal .pa2-yn.b{background:#e2e8f0;color:#334155}#admin-modal .pa2-uy-btn{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
#admin-modal .pa2-sat::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:linear-gradient(var(--pr-gold2),var(--pr-gold))}
#admin-modal .pa2-sat.dzl::before{background:linear-gradient(#a78bfa,#7c3aed)}
#admin-modal .pa2-bno{font-weight:800;letter-spacing:.02em;font-size:.95rem;color:var(--pr-ink)}
#admin-modal .pa2-sat .pa2-alt{color:#7a8190;font-size:.74rem}
#admin-modal .pa2-sat .pa2-para{font-size:1.25rem;font-weight:800;letter-spacing:-.02em;color:var(--pr-ink)}
#admin-modal .pa2-rozetler{gap:6px;margin-top:9px}
#admin-modal .pa2-roz{display:inline-flex;align-items:center;gap:6px;padding:4px 11px 4px 6px;border-radius:999px;font-size:.7rem;font-weight:700;border:1px solid transparent;box-shadow:0 1px 2px rgba(20,22,28,.05);background:#f1f5f9;color:#334155;border-color:#e2e8f0}
#admin-modal .pa2-roz i{font-style:normal;display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;background:rgba(20,22,28,.08);font-size:.68rem;font-weight:800}
#admin-modal .pa2-roz.r2{background:linear-gradient(#fff5f5,#fee2e2);color:#991b1b;border-color:#fecaca}
#admin-modal .pa2-roz.r2 i{background:#fecaca}
#admin-modal .pa2-roz.ri{background:linear-gradient(#fff5f5,#fee2e2);color:#b91c1c;border-color:#fca5a5}
#admin-modal .pa2-roz.ri i{background:#ef4444;color:#fff}
#admin-modal .pa2-roz.rk{background:linear-gradient(#ecfdf5,#d1fae5);color:#065f46;border-color:#a7f3d0}
#admin-modal .pa2-roz.rk i{background:#10b981;color:#fff}
#admin-modal .pa2-roz.r0:not(.rk){background:linear-gradient(#f5f3ff,#ede9fe);color:#5b21b6;border-color:#ddd6fe}
#admin-modal .pa2-sat .pa2-btn.ikincil{border-radius:12px;background:#f4f5f8;border:1px solid var(--pr-line);font-weight:700}
#admin-modal .admin-section{padding:0 12px 14px}
#admin-modal .admin-section-header{display:flex;align-items:center;gap:8px;color:var(--pr-ink);font-size:.7rem;font-weight:800;letter-spacing:.09em;padding:14px 2px 8px}
#admin-modal .admin-section-header::before{content:"";width:3px;height:12px;border-radius:2px;background:linear-gradient(var(--pr-gold2),var(--pr-gold));flex:0 0 auto}
#admin-modal .daily-chart,#admin-modal .user-row{background:var(--pr-card);border:1px solid var(--pr-line);border-radius:16px;box-shadow:var(--pr-sh)}
#admin-modal .user-row{padding:11px 12px;margin-bottom:8px;border-bottom:1px solid var(--pr-line)}
#admin-modal .chart-bar{background:linear-gradient(#d8dbe3,#eceef3)}
#admin-modal .chart-bar.today{background:linear-gradient(var(--pr-gold2),var(--pr-gold))}
#admin-modal .admin-empty{color:#8a91a0}
#admin-modal .admin-quickmsg-box,#admin-modal .admin-msg-row{background:var(--pr-card);border:1px solid var(--pr-line);border-radius:14px}
#admin-modal .admin-body input[type=text],#admin-modal .admin-body input[type=number],#admin-modal .admin-body input[type=date],#admin-modal .admin-body input[type=search],#admin-modal .admin-body select,#admin-modal .admin-body textarea{border:1px solid var(--pr-line);border-radius:11px;background:#fff;transition:border-color .15s,box-shadow .15s}
#admin-modal .admin-body input:focus,#admin-modal .admin-body select:focus,#admin-modal .admin-body textarea:focus{outline:none;border-color:var(--pr-gold);box-shadow:0 0 0 3px rgba(201,162,75,.22)}
#admin-modal .admin-body table{border-collapse:separate;border-spacing:0;background:var(--pr-card);border-radius:14px;overflow:hidden;border:1px solid var(--pr-line)}
#admin-modal .admin-body th{background:#f0f1f5;color:#5b6272;font-size:.66rem;text-transform:uppercase;letter-spacing:.06em}
#admin-modal .admin-body td{border-top:1px solid var(--pr-line)}
@media(prefers-color-scheme:dark){
#admin-modal{--pr-card:#1B1E27;--pr-line:rgba(255,255,255,.08);--pr-bg:#0F1117;--pr-sh:0 1px 2px rgba(0,0,0,.4),0 8px 24px rgba(0,0,0,.35)}
#admin-modal .admin-tab{background:#1B1E27;color:#9aa1b2}
#admin-modal .stat-card-val,#admin-modal .admin-section-header{color:#F2F3F7}
#admin-modal .stat-card-lbl,#admin-modal .admin-empty{color:#8e95a6}
#admin-modal .admin-body input,#admin-modal .admin-body select,#admin-modal .admin-body textarea{background:#14171F;color:#F2F3F7}
#admin-modal .admin-body th{background:#232733;color:#aab0bf}
#admin-modal .chart-bar{background:linear-gradient(#3a3f4d,#2a2e3a)}
#admin-modal .pa2-bno,#admin-modal .pa2-sat .pa2-para{color:#F2F3F7}
#admin-modal .pa2-roz,#admin-modal .pa2-roz.r2,#admin-modal .pa2-roz.ri,#admin-modal .pa2-roz.rk,#admin-modal .pa2-roz.r0:not(.rk){background:#232733;color:#d7dbe6;border-color:rgba(255,255,255,.1)}
#admin-modal .pa2-roz.rk{color:#6ee7b7}#admin-modal .pa2-roz.r2{color:#fca5a5}#admin-modal .pa2-roz.ri{color:#fca5a5}
#admin-modal .pa2-sat .pa2-btn.ikincil{background:#232733;color:#e5e7ee}
}
@media(min-width:700px){#admin-modal.admin-modal-overlay{align-items:center}#admin-modal .admin-modal-content{border-radius:22px;height:88vh}}

.pa2-ak.arti b{color:#1b7f3b}
#admin-modal .pa2-ozel .pa2-oz-k{background:linear-gradient(180deg,#fff 0%,#FBF8EF 100%);border:1px solid rgba(201,162,75,.38);border-radius:18px;padding:14px;margin:12px 0;box-shadow:0 1px 2px rgba(20,22,28,.04),0 10px 26px rgba(201,162,75,.12)}
#admin-modal .pa2-ozel .pa2-oz-ust{display:flex;align-items:center;gap:10px;margin:0 0 12px}
#admin-modal .pa2-ozel .pa2-oz-yildiz{flex:none;width:34px;height:34px;border-radius:11px;display:flex;align-items:center;justify-content:center;font-size:1.05rem;background:linear-gradient(145deg,#E6C77A,#C9A24B);box-shadow:0 3px 10px rgba(201,162,75,.45)}
#admin-modal .pa2-sw{position:relative}#admin-modal .pa2-sw input{left:0;top:0;width:1px;height:1px}
#admin-modal .pa2-ozel .pa2-oz-ust .pa2-sw{flex:1;min-width:0;margin:0;padding:8px 12px;background:rgba(20,22,28,.04);border-radius:12px}
#admin-modal .pa2-ozel .pa2-oz-sil{flex:none;width:34px;height:34px;padding:0;border-radius:11px;display:flex;align-items:center;justify-content:center;font-size:.9rem;line-height:1}
#admin-modal .pa2-ozel .pa2-urunsec{display:grid;grid-template-columns:1fr auto;gap:6px 10px;align-items:center;width:100%;box-sizing:border-box;text-align:left;border:1.5px solid rgba(201,162,75,.55);background:#fff;border-radius:14px;padding:11px 12px;margin:0 0 10px;cursor:pointer;font:inherit;color:inherit;-webkit-appearance:none;appearance:none;box-shadow:0 2px 8px rgba(201,162,75,.12)}
#admin-modal .pa2-ozel .pa2-urunsec:active{transform:scale(.99)}
#admin-modal .pa2-ozel .pa2-us-kod{grid-column:1;justify-self:start;font-weight:800;font-size:.72rem;letter-spacing:.04em;background:#14161C;color:#E6C77A;border-radius:8px;padding:3px 9px}
#admin-modal .pa2-ozel .pa2-us-prim{grid-column:2;grid-row:1;font-size:.68rem;font-weight:700;color:#6b5a1f;background:rgba(201,162,75,.18);border-radius:8px;padding:3px 8px;white-space:nowrap}
#admin-modal .pa2-ozel .pa2-us-ad{grid-column:1 / -1;font-size:.88rem;font-weight:700;line-height:1.25;color:#14161C}
#admin-modal .pa2-ozel .pa2-us-ok{display:none}
#admin-modal .pa2-ozel .pa2-us-bos{grid-column:1 / -1;font-size:.9rem;font-weight:700;color:#8a6d1f;text-align:center;padding:6px 0}
#admin-modal .pa2-ozel .pa2-oz-g{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:0 0 10px}
#admin-modal .pa2-ozel .pa2-oz-g label{display:block;min-width:0;margin:0}
#admin-modal .pa2-ozel .pa2-oz-g small{display:block;font-size:.64rem;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#8a8a90;margin:0 0 4px 2px}
#admin-modal .pa2-ozel .pa2-oz-g .pa-giris,#admin-modal .pa2-ozel .pa2-oz-g select{width:100%;box-sizing:border-box;min-width:0}
#admin-modal .pa2-ozel .pa2-oz-ip{font-size:.76rem;line-height:1.45;color:#6b5a1f;background:rgba(201,162,75,.13);border-radius:12px;padding:9px 12px}
#admin-modal .oz-toplu{border:1px solid rgba(180,83,9,.3);background:linear-gradient(180deg,rgba(254,243,199,.35),transparent 60%)}
#admin-modal .oz-yuk{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0}
#admin-modal .oz-yuk input[type=file]{width:auto;max-width:100%;flex:1 1 180px}
#admin-modal .oz-on{margin:8px 0;padding:10px;border-radius:14px;background:rgba(127,127,127,.08);border:1px dashed rgba(127,127,127,.4)}
#admin-modal .oz-hata{color:#b91c1c;font-weight:700}
#admin-modal .oz-ozet{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px}
#admin-modal .oz-ozet span{padding:3px 10px;border-radius:999px;background:rgba(127,127,127,.16);font-size:.74rem;font-weight:800}
#admin-modal .oz-on-hata{background:rgba(220,38,38,.1)}#admin-modal .oz-on-yeni{background:rgba(22,163,74,.1)}#admin-modal .oz-on-guncelle{background:rgba(245,158,11,.12)}
#admin-modal .oz-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:10px 0 6px;padding:8px 10px;border-radius:12px;background:rgba(127,127,127,.1);position:sticky;top:0;z-index:2}
#admin-modal .oz-bar .oz-bt{margin-left:auto;display:flex;gap:6px;flex-wrap:wrap}
#admin-modal .oz-elle{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0 2px;padding:8px 10px;border-radius:14px;background:linear-gradient(180deg,rgba(201,162,75,.16),rgba(201,162,75,.06));border:1px solid rgba(201,162,75,.35)}#admin-modal .oz-elle>span{font-weight:800;font-size:.8rem}
#admin-modal .oz-duzelt{border:0;background:rgba(127,127,127,.15);border-radius:10px;width:30px;height:30px;cursor:pointer;font-size:.85rem}
#admin-modal .oz-ara{margin:12px 0 4px;padding:14px;border-radius:16px;background:linear-gradient(135deg,rgba(212,175,55,.10),rgba(127,127,127,.06));border:1px solid rgba(212,175,55,.35);box-shadow:0 4px 18px rgba(0,0,0,.06)}#admin-modal .oz-ara-ust{display:flex;align-items:center;gap:8px;background:var(--card-bg,#fff);border:1.5px solid rgba(212,175,55,.5);border-radius:14px;padding:4px 10px}#admin-modal .oz-ara-ik{font-size:1.1rem}#admin-modal .oz-ara-q{flex:1;border:0;outline:0;background:transparent;font-size:.95rem;padding:9px 4px;color:inherit;min-width:0}#admin-modal .oz-ara-tem{border:0;background:rgba(192,57,43,.12);color:#c0392b;border-radius:10px;padding:6px 10px;font-weight:600;cursor:pointer;font-size:.78rem}#admin-modal .oz-ara-alt{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:10px}#admin-modal .oz-ara-alt label{display:flex;flex-direction:column;font-size:.7rem;font-weight:600;opacity:.85;gap:3px}#admin-modal .oz-ara-alt select,#admin-modal .oz-ara-alt input{padding:8px;border-radius:10px;border:1px solid rgba(127,127,127,.35);font-size:.85rem;background:var(--card-bg,#fff);color:inherit}#admin-modal .oz-ara-say{margin-top:10px;font-size:.78rem;opacity:.9}
#admin-modal .oz-grp{margin-top:12px}#admin-modal .oz-secili{font-size:.74rem;opacity:.75;margin:8px 0 0}#admin-modal .oz-arsivle{display:flex;gap:8px;align-items:center;margin:8px 0;font-size:.8rem}#admin-modal .oz-on-eksik{background:rgba(107,114,128,.12)}
#admin-modal .oz-hepsi{display:flex;gap:6px;align-items:center;font-weight:700;font-size:.8rem}
#admin-modal .oz-sat{display:grid;grid-template-columns:22px 1fr auto auto auto 34px;gap:8px;align-items:center;padding:9px 10px;margin:4px 0;border-radius:12px;background:rgba(127,127,127,.07);border-left:4px solid #16a34a;cursor:pointer;font-size:.78rem}
#admin-modal .oz-sat.oz-bitti,#admin-modal .oz-sat.oz-arsiv{border-left-color:#9ca3af;opacity:.85}#admin-modal .oz-sat.oz-bekl{border-left-color:#f59e0b}
#admin-modal .oz-sat small{display:block;opacity:.7;font-size:.68rem}
#admin-modal .oz-k b{font-size:.84rem}#admin-modal .oz-t{font-size:.68rem;text-align:right;opacity:.8}#admin-modal .oz-p{text-align:right;white-space:nowrap}#admin-modal .oz-d{font-size:.7rem;font-weight:800;white-space:nowrap}
#admin-modal .oz-sat{grid-template-columns:22px 1fr auto 34px;row-gap:2px;padding:10px 12px;border-radius:14px;background:var(--card-bg,#fff);box-shadow:0 1px 0 rgba(127,127,127,.18),0 4px 14px rgba(0,0,0,.04)}#admin-modal .oz-sat .oz-k b{display:block;font-size:.86rem;line-height:1.25}#admin-modal .oz-sat .oz-p b{font-size:.92rem}#admin-modal .oz-s2{grid-column:2/4;display:flex;gap:8px;align-items:center}#admin-modal .oz-s2 small{display:inline;opacity:.7}#admin-modal .oz-dur{font-style:normal;font-size:.66rem;font-weight:800;padding:2px 8px;border-radius:99px;background:rgba(127,127,127,.18)}
#admin-modal .oz-m{grid-column:2/4;height:5px;border-radius:99px;background:rgba(127,127,127,.18);overflow:hidden}#admin-modal .oz-m i{display:block;height:100%;border-radius:99px;background:#16a34a}#admin-modal .oz-m.az i{background:#f59e0b}#admin-modal .oz-m.dolu i{background:#dc2626}
#admin-modal .oz-sekme{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:14px 0 6px;padding:5px;border-radius:18px;background:rgba(127,127,127,.12)}#admin-modal .oz-sk{position:relative;display:flex;flex-direction:column;align-items:center;gap:1px;border:0;background:transparent;border-radius:14px;padding:9px 2px 8px;cursor:pointer;color:inherit;font-size:.7rem;font-weight:600;min-width:0}#admin-modal .oz-sk .oz-sk-i{font-size:1.1rem}#admin-modal .oz-sk .oz-sk-a{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}#admin-modal .oz-sk b{font-size:1rem}#admin-modal .oz-sk.on{background:var(--card-bg,#fff);box-shadow:0 2px 10px rgba(0,0,0,.12);color:#8a1a2b}#admin-modal .oz-sk em{position:absolute;top:3px;right:4px;font-style:normal;font-size:.58rem;font-weight:800;background:#dc2626;color:#fff;border-radius:99px;padding:1px 6px}
#admin-modal .oz-chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}#admin-modal .oz-chip{border:1px solid rgba(127,127,127,.35);background:transparent;border-radius:99px;padding:6px 12px;font-size:.76rem;font-weight:600;cursor:pointer;color:inherit}#admin-modal .oz-chip.on{background:#16151a;color:#fff;border-color:#16151a}#admin-modal .oz-ara-gel{margin-top:8px;font-size:.78rem}#admin-modal .oz-ara-gel summary{cursor:pointer;opacity:.8}
#admin-modal .oz-daha{display:block;width:100%;margin:8px 0;border:1.5px dashed rgba(127,127,127,.5);background:transparent;border-radius:14px;padding:11px;font-weight:700;font-size:.82rem;cursor:pointer;color:inherit}
#admin-modal .oz-uy summary{cursor:pointer;list-style:none;display:flex;flex-direction:column;gap:2px}#admin-modal .oz-uy summary::-webkit-details-marker{display:none}#admin-modal .oz-uy summary small{opacity:.75;font-size:.72rem}
#admin-modal .oz-kl{margin:6px 0 10px 18px;padding:0;font-size:.8rem;line-height:1.55}
@media(max-width:520px){#admin-modal .oz-t,#admin-modal .oz-d{display:none}}
@media (max-width:520px){#admin-modal .pa2-ozel .pa2-oz-g.pa2-oz-2{grid-template-columns:1fr}}
.pa2-sheet{position:fixed;left:0;right:0;top:0;bottom:0;z-index:2147483000;background:rgba(10,12,18,.55);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);display:flex;align-items:flex-end;justify-content:center}
.pa2-sheet-ic{width:100%;max-width:560px;max-height:86vh;background:#fff;color:#14161C;border-radius:24px 24px 0 0;padding:8px 14px calc(14px + env(safe-area-inset-bottom));display:flex;flex-direction:column;box-shadow:0 -14px 48px rgba(0,0,0,.35);animation:pa2sh .22s ease-out}
@keyframes pa2sh{from{transform:translateY(40px);opacity:.4}to{transform:none;opacity:1}}
.pa2-sheet-tut{width:42px;height:4px;border-radius:4px;background:#d4d4da;margin:2px auto 10px}
.pa2-sheet-bas{display:flex;justify-content:space-between;align-items:center;margin:0 0 10px;font-size:1.05rem}
.pa2-sheet-kapat{border:0;background:#f0f1f4;color:#14161C;border-radius:50%;width:32px;height:32px;cursor:pointer;font-size:.9rem}
.pa2-sheet-ara{width:100%;box-sizing:border-box;margin:0 0 8px;padding:12px 14px;border:1.5px solid rgba(201,162,75,.55);border-radius:14px;font:inherit;font-size:1rem;background:#fff;color:#14161C}
.pa2-sheet-liste{overflow:auto;-webkit-overflow-scrolling:touch;flex:1;min-height:120px}
.pa2-sheet-u{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid rgba(20,22,28,.07);background:none;padding:12px 6px;cursor:pointer;font:inherit;color:inherit}
.pa2-sheet-u:active{background:rgba(201,162,75,.16)}
.pa2-su-ad{display:block;font-weight:700;font-size:.9rem;line-height:1.25}.pa2-su-alt{display:block;font-size:.74rem;color:#8a8a90;margin-top:3px}
@media (prefers-color-scheme:dark){.pa2-sheet-ic{background:#1d2028;color:#eee}.pa2-sheet-ara{background:#14161C;color:#eee}.pa2-su-ad{color:#eee}.pa2-sheet-kapat{background:#2b2f3d;color:#eee}#admin-modal .pa2-ozel .pa2-oz-k{background:#1d2028}#admin-modal .pa2-ozel .pa2-urunsec{background:#14161C}#admin-modal .pa2-ozel .pa2-us-ad{color:#eee}}

.pa2-sig{border-radius:18px;padding:12px 14px;margin:12px 0;border:1px solid rgba(20,22,28,.08);background:#fff;box-shadow:0 1px 2px rgba(20,22,28,.04),0 6px 20px rgba(20,22,28,.05)}
.pa2-sig.ok{background:linear-gradient(180deg,#F3FBF5,#fff);border-color:rgba(27,127,59,.25)}.pa2-sig.s{background:linear-gradient(180deg,#FFF9E8,#fff);border-color:rgba(245,158,11,.4)}.pa2-sig.k{background:linear-gradient(180deg,#FFF1F1,#fff);border-color:rgba(220,38,38,.4)}
.pa2-sig-ust{display:flex;gap:10px;align-items:center;margin-bottom:6px}.pa2-sig-ik{font-size:1.4rem}.pa2-sig-ust b{display:block;font-size:.95rem}.pa2-sig-ust small{color:#6b6b72;font-size:.74rem}
.pa2-sig-s{display:flex;gap:8px;align-items:flex-start;padding:9px 0;border-top:1px dashed rgba(20,22,28,.1);font-size:.8rem;line-height:1.35}.pa2-sig-s>div{flex:1;min-width:0}.pa2-sig-d{flex:none}
.pa2-sig-b{flex:none;display:flex;gap:6px}.pa2-sig-git,.pa2-sig-ok{border:1px solid rgba(20,22,28,.15);background:#fff;border-radius:9px;padding:4px 9px;font:inherit;font-size:.72rem;font-weight:700;cursor:pointer}.pa2-sig-ok{color:#1b7f3b}
.pa2-sig-daha{width:100%;margin-top:6px;border:0;background:rgba(20,22,28,.05);border-radius:10px;padding:8px;font:inherit;font-size:.76rem;font-weight:700;cursor:pointer}
.pa2-sc-det{margin-top:10px;font-size:.72rem;color:#8a8a96}.pa2-sc-det>summary{cursor:pointer;list-style:none;padding:4px 0}.pa2-sc-det>summary::-webkit-details-marker{display:none}.pa2-sc{margin-top:6px;padding:10px 12px;border-radius:14px;background:linear-gradient(180deg,#FBF8EF,#fff);border:1px solid rgba(201,162,75,.4)}.pa2-sc-b{font-weight:800;font-size:.82rem;margin-bottom:6px}
.pa2-hafta{border-radius:18px;padding:12px 14px;margin:12px 0;background:linear-gradient(135deg,#14161C,#232733);color:#fff;border:1px solid rgba(201,162,75,.45)}.pa2-hafta-ust{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;color:#E6C77A}.pa2-hafta-s{font-size:.8rem;line-height:1.4;padding:5px 0;border-top:1px dashed rgba(255,255,255,.14)}.pa2-hafta-s b.iyi{color:#6ee7a0}.pa2-hafta-s b.kotu{color:#fca5a5}
.pa2-nabiz{border-radius:18px;padding:12px 14px;margin:12px 0;background:linear-gradient(180deg,#FBF8EF,#fff);border:1px solid rgba(201,162,75,.35)}.pa2-nabiz-b{font-weight:800;font-size:.9rem;margin-bottom:6px}
.pa2-nabiz-s{display:flex;gap:8px;align-items:flex-start;padding:7px 0;font-size:.8rem;line-height:1.35;border-top:1px dashed rgba(20,22,28,.08)}.pa2-nabiz-s:first-of-type{border-top:0}
.pa2-nabiz-s.kotu{color:#7a3b00}.pa2-nabiz-s.iyi{color:#14532d}
@media (prefers-color-scheme:dark){.pa2-sig,.pa2-nabiz{background:#1d2028;color:#eee}.pa2-sig-git,.pa2-sig-ok{background:#14161C;color:#eee}}
.pa3-sig{position:relative;border-radius:22px;padding:16px 16px 14px;margin:14px 0;color:#F4F1E8;background:radial-gradient(120% 140% at 0% 0%,#262B38 0%,#14161C 60%);border:1px solid rgba(201,162,75,.45);box-shadow:0 10px 30px rgba(20,22,28,.28),inset 0 1px 0 rgba(255,255,255,.06);overflow:hidden}
.pa3-sig:before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:linear-gradient(180deg,#E6C77A,#C9A24B)}
.pa3-sig.k:before{background:linear-gradient(180deg,#ff8a8a,#dc2626)}.pa3-sig.s:before{background:linear-gradient(180deg,#fcd34d,#f59e0b)}.pa3-sig.ok:before{background:linear-gradient(180deg,#86efac,#16a34a)}
.pa3-ust{display:flex;gap:12px;align-items:center;margin-bottom:10px}
.pa3-kalkan{flex:none;width:42px;height:42px;border-radius:14px;display:grid;place-items:center;font-size:1.3rem;background:linear-gradient(135deg,#E6C77A,#C9A24B);box-shadow:0 4px 14px rgba(201,162,75,.4)}
.pa3-bas{flex:1;min-width:0}.pa3-bas b{display:block;font-size:1rem;letter-spacing:.2px;color:#fff}.pa3-bas small{display:block;font-size:.72rem;color:rgba(244,241,232,.62);margin-top:1px}
.pa3-pill{flex:none;font-size:.7rem;font-weight:800;padding:5px 10px;border-radius:99px;letter-spacing:.3px;background:rgba(22,163,74,.2);color:#86efac;border:1px solid rgba(134,239,172,.35)}
.pa3-pill.k{background:rgba(220,38,38,.22);color:#fecaca;border-color:rgba(252,165,165,.45)}.pa3-pill.s{background:rgba(245,158,11,.2);color:#fde68a;border-color:rgba(252,211,77,.4)}
.pa3-temiz{font-size:.8rem;color:rgba(244,241,232,.75);padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05)}
.pa3-s{position:relative;display:flex;gap:10px;align-items:center;margin-top:8px;padding:10px 10px 10px 16px;border-radius:14px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.07);flex-wrap:wrap}
.pa3-ray{position:absolute;left:6px;top:10px;bottom:10px;width:3px;border-radius:3px;background:#94a3b8}.pa3-s.k .pa3-ray{background:#f87171}.pa3-s.s .pa3-ray{background:#fbbf24}
.pa3-m{flex:1 1 200px;min-width:0;font-size:.8rem;line-height:1.4;color:#F4F1E8}.pa3-m em{display:block;font-style:normal;font-size:.62rem;font-weight:800;letter-spacing:.9px;color:rgba(244,241,232,.55);margin-bottom:2px}
.pa3-s.k .pa3-m em{color:#fca5a5}.pa3-s.s .pa3-m em{color:#fcd34d}
.pa3-btn{display:flex;gap:6px;flex:none;margin-left:auto}
.pa3-git,.pa3-onay{font:inherit;font-size:.72rem;font-weight:800;border-radius:99px;padding:7px 12px;cursor:pointer;white-space:nowrap}
.pa3-git{background:transparent;color:#F4F1E8;border:1px solid rgba(255,255,255,.28)}.pa3-onay{border:0;color:#14161C;background:linear-gradient(135deg,#E6C77A,#C9A24B);box-shadow:0 3px 10px rgba(201,162,75,.35)}
.pa3-daha,.pa3-sifirla{display:block;width:100%;margin-top:8px;border:0;border-radius:12px;padding:9px;font:inherit;font-size:.74rem;font-weight:700;cursor:pointer;background:rgba(255,255,255,.07);color:rgba(244,241,232,.8)}.pa3-sifirla{background:transparent;font-weight:600;color:rgba(244,241,232,.5)}
.pa4-destek{border-radius:22px;padding:14px 14px 12px;margin:14px 0;background:linear-gradient(180deg,#FFFDF7,#F7F2E4);border:1px solid rgba(201,162,75,.5);box-shadow:0 8px 24px rgba(20,22,28,.08)}
.pa4-ust{display:flex;gap:12px;align-items:center;margin-bottom:8px}.pa4-ik{width:40px;height:40px;border-radius:13px;display:grid;place-items:center;font-size:1.2rem;background:linear-gradient(135deg,#14161C,#2B3040)}
.pa4-ust b{display:block;font-size:1rem}.pa4-ust small{display:block;font-size:.7rem;color:#6b6350;margin-top:1px}
.pa4-kisi{margin-top:10px;padding:12px;border-radius:16px;background:#fff;border:1px solid rgba(20,22,28,.07)}
.pa4-s1{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.pa4-tut{font-size:1.15rem;font-weight:800;color:#14161C}
.pa4-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.pa4-chips span{font-size:.7rem;padding:4px 9px;border-radius:99px;background:#F1EEE4;color:#3d3a2e}.pa4-chips span.uy{background:#FEF3C7;color:#92400e}
.pa4-gor small{display:block;font-size:.7rem;color:#6b6350;margin-bottom:5px}.pa4-pil{display:flex;gap:6px}.pa4-pil button{flex:1;border:1px solid rgba(20,22,28,.15);background:#fff;border-radius:12px;padding:9px 0;font:inherit;font-weight:800;cursor:pointer}.pa4-pil button.on{background:linear-gradient(135deg,#E6C77A,#C9A24B);border-color:#C9A24B;color:#14161C}
.pa4-sor{margin-top:8px;font-size:.68rem;line-height:1.5;color:#6b6350}
.pa2-sat.gor{opacity:.6;background:#F3F7F3}.pa2-sat.gor .pa2-bno{text-decoration:line-through;text-decoration-thickness:1.5px}.pa2-hd-bas,.pa2-hd-ust{display:grid;grid-template-columns:1fr 96px 92px 18px;gap:6px;align-items:center}.pa2-hd-bas{font-size:.68rem;color:#71717a;font-weight:700;padding:0 4px 6px}
.pa2-hd{border-top:1px solid #eceef1}.pa2-hd-ust{width:100%;background:none;border:0;padding:11px 4px;font:inherit;text-align:left;cursor:pointer;color:inherit}.pa2-hd-ad{font-weight:700;font-size:.85rem}.pa2-hd-h{font-size:.8rem}.pa2-hd-h i{color:#a1a1aa;font-size:.72rem}.pa2-hd-ok{color:#a1a1aa}
.pa2-hd.acik{background:#f8f9fb;border-radius:12px}.pa2-hd-det{padding:2px 10px 12px}.pa2-hd-alan{margin:8px 0}.pa2-hd-alan label{display:block;font-size:.74rem;font-weight:700;margin-bottom:4px}.pa2-hd-alan small{font-weight:500;color:#71717a}
.pa2-izin{display:grid;grid-template-columns:repeat(7,1fr);gap:5px}.pa2-izin-g{border:1px solid #d4d4d8;background:#fff;border-radius:9px;padding:8px 0;font:inherit;font-size:.78rem;font-weight:600;cursor:pointer;color:#3f3f46}.pa2-izin-g.pzr{color:#a1a1aa}.pa2-izin-g.bugun{box-shadow:inset 0 0 0 2px #12355b}.pa2-izin-g.on{background:#c02a20;color:#fff;border-color:#c02a20}
.pa2-hd-ozet{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}.pa2-hd-ozet div{background:#fff;border:1px solid #e4e4e8;border-radius:10px;padding:8px 10px}.pa2-hd-ozet span{display:block;font-size:.66rem;color:#71717a}.pa2-hd-ozet b{font-size:.88rem}
.pa2-tahmin{white-space:nowrap;font-size:.8rem}.pa2-tahmin small{display:block;font-size:.66rem;font-weight:700}.pa2-tahmin.yok{color:#a1a1aa;font-size:.7rem}.pa2-tahmin.iyi{color:#15803d}.pa2-tahmin.sinir{color:#b45309}.pa2-tahmin.geri{color:#c02a20}.pa2-yn{display:inline-block;margin-left:6px;font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:10px;vertical-align:middle}.pa2-yn.y{background:#FDE8E6;color:#C02A20}.pa2-yn.d{background:#FDF1DC;color:#A8690B}.pa2-gortag{display:inline-block;margin-top:6px;font-size:.7rem;font-weight:800;color:#166534;background:#DCFCE7;border-radius:99px;padding:3px 10px}.pa2-satbtn{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}.pa2-satbtn .pa2-btn{flex:1;min-width:120px;margin:0}.pa2-gortum{margin:8px 0;width:100%}
@media print{#admin-modal{display:none}}`;
  document.head.appendChild(s);
})();
