// ═══════════════════════════════════════════════════════════════
//  AYGÜN AVM — sevkiyat-belge.js  (Rev 11.0 — yazdırılabilir belgeler + WhatsApp)
// ═══════════════════════════════════════════════════════════════
import { B, svkNo, esc, tarihTR, kalemListe, tl, teslimTuru, kalemSerisiz, saatSira, kalemTur, gruplar, grupTeslim, grupPartileri, servisAdlari, TUR_KISA } from './sevkiyat-veri.js?v=V14.27-20270102-1415';

const IMZA_OK = u => typeof u === 'string' && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(u) && u.length < 60000;

const CSS =
  'body{font-family:Arial,Helvetica,sans-serif;color:#1c1c1e;margin:24px;font-size:13px}' +
  'h1{font-size:18px;margin:0 0 2px}h2{font-size:14px;margin:18px 0 6px;padding:4px 8px;background:#f4f4f5;border-left:4px solid #D01F2E}' +
  '.sub{color:#71717a;font-size:11px;margin-bottom:14px}' +
  '.bilgi{display:grid;grid-template-columns:1fr 1fr;gap:6px 18px;margin-bottom:14px}' +
  '.bilgi div{border-bottom:1px solid #e4e4e7;padding:3px 0}.bilgi b{display:inline-block;min-width:86px;color:#52525b}' +
  'table{width:100%;border-collapse:collapse;margin-bottom:18px}th,td{border:1px solid #d4d4d8;padding:7px 8px;text-align:left;vertical-align:top}' +
  'th{background:#f4f4f5;font-size:11px}td.seri{font-family:monospace;min-width:150px}td.chk{width:34px;text-align:center;font-size:16px}' +
  '.imza{display:flex;gap:40px;margin-top:34px}.imza div{flex:1;font-size:11px;color:#52525b}.imza span{display:block;border-bottom:1px solid #1c1c1e;height:34px}' +
  '.imza span img{height:34px;display:block}' +
  '.kabul{font-size:11px;color:#52525b}.tahsil{margin:10px 0;padding:8px 10px;border:2px solid #D01F2E;font-weight:700}' +
  '.pbtn{position:fixed;top:10px;right:10px;padding:8px 16px;border:0;border-radius:6px;background:#D01F2E;color:#fff;font-weight:700;cursor:pointer}' +
  '@media print{.pbtn{display:none}body{margin:10mm}h2{break-after:avoid}table{break-inside:auto}tr{break-inside:avoid}}';

function sayfa(baslik, govde) {
  return '<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>' + esc(baslik) + '</title><style>' + CSS + '</style></head><body>' +
    '<button class="pbtn" onclick="window.print()">Yazdır</button>' + govde + '</body></html>';
}

export function belgeHtml(tip, s) {
  const depo = tip === 'depo';
  const baslik = depo ? 'DEPO SEVKİYAT FİŞİ' : 'TESLİMAT BELGESİ';
  const satirlar = kalemListe(s).map((k, i) =>
    '<tr><td>' + (i + 1) + '</td><td>' + esc(k.urun) + '</td><td>' + esc(k.kod) + '</td><td class="seri">' +
    ((!k.seriNo && kalemSerisiz(k)) ? '<i>Serisiz ürün</i>' : esc(k.seriNo || '')) + '</td>' +
    '<td>' + esc(TUR_KISA[kalemTur(s, k)]) + (kalemTur(s, k) === 'servis' && k.servis ? '<br><small>' + esc(k.servis) + '</small>' : '') + '</td>' +
    (depo ? '<td><b>' + esc(k.depo || '—') + '</b></td><td class="chk">☐</td>' : '') + '</tr>').join('');
  const G = gruplar(s), karma = G.length > 1;
  const sekilMetin = karma ? 'Karma: ürün bazlı (aşağıdaki “Teslim” sütunu)'
    : (G[0] === 'musteri' ? 'Müşteriye doğrudan teslim' : 'Servise teslim' + (servisAdlari(s).length ? ' (' + servisAdlari(s).join(', ') + ')' : ''));
  const tahsil = Number(s.tahsilatTutari) > 0 && !s.tahsilatAlindi
    ? [['Teslimde Tahsilat', tl(s.tahsilatTutari)]] : [];
  const bilgi = (depo
    ? [['Satış No', svkNo(s)], ['Müşteri', s.musteri], ['Telefon', s.telefon], ['Teslimat', tarihTR(s.teslimTarihi) + ' ' + (s.teslimSaati || '')],
       ['Teslim Şekli', sekilMetin],
       ['Satış Noktası', s.satisNoktasi || '—'], ['Not', s.not || '—']]
    : [['Satış No', svkNo(s)], ['Müşteri', s.musteri], ['Telefon', s.telefon + (s.telefon2 ? ' / ' + s.telefon2 : '')], ['Adres', s.adres || '—'],
       ['Teslimat', tarihTR(s.teslimTarihi) + ' ' + (s.teslimSaati || '')], ['Teslim Şekli', sekilMetin]]).concat(tahsil);
  // V11.11: her teslim grubunun (servis / müşteri) kendi teslim alan + imza bloğu vardır; eski kayıtlarda tek kayıt (servisTeslim / teslimEdildi)
  const grupBlok = tur => {
    const partiler = grupPartileri(s, tur);   // V11.21: kısmi tesliminde her parti kendi imzasıyla
    const liste = partiler.length ? partiler : [{ te: (G.length === 1 ? (s.teslimEdildi || {}) : {}), kalemler: [] }];
    return liste.map(pt => {
      const te = pt.te || {}, imza = IMZA_OK(te.imza) ? '<img alt="imza" src="' + te.imza + '">' : '';
      const urunler = liste.length > 1 && pt.kalemler.length ? '<br><small>' + pt.kalemler.map(x => esc(x.urun)).join(', ') + '</small>' : '';
      return '<div class="imza"><div>' + (karma ? (tur === 'musteri' ? 'Müşteri alır — ' : 'Servis götürür — ') : '') + 'Teslim Alan ' + (tur === 'musteri' ? 'Ad Soyad' : 'Servis Yetkilisi') + (te.alan ? ': <b>' + esc(te.alan) + '</b>' : '') + urunler +
        '<span></span></div><div>Tarih / İmza' + (te.t ? ': ' + esc(new Date(te.t).toLocaleString('tr-TR')) : '') + '<span>' + imza + '</span></div></div>';
    }).join('');
  };
  const alt = depo
    ? '<div class="imza"><div>Hazırlayan (Depo)<span></span></div><div>Teslim Alan (' + (G.length === 1 && G[0] === 'musteri' ? 'Müşteri' : 'Servis') + ')<span></span></div></div>'
    : '<p class="kabul">Yukarıda cinsi, seri numarası belirtilen ürünleri eksiksiz ve çalışır durumda teslim aldım.</p>' + G.map(grupBlok).join('');
  const govde =
    '<h1>AYGÜN AVM — ' + baslik + '</h1><div class="sub">Düzenlenme: ' + esc(new Date().toLocaleString('tr-TR')) + '</div>' +
    '<div class="bilgi">' + bilgi.map(([a, b]) => '<div><b>' + esc(a) + '</b>' + esc(b) + '</div>').join('') + '</div>' +
    '<table><thead><tr><th>#</th><th>Ürün</th><th>Kod</th><th>Seri / Barkod</th><th>Teslim</th>' + (depo ? '<th>Depo</th><th>✓</th>' : '') + '</tr></thead><tbody>' +
    satirlar + '</tbody></table>' + alt;
  return sayfa(baslik + ' ' + svkNo(s), govde);
}
export const belgeAc = (tip, s) => B().openPdf(belgeHtml(tip, s));

// Günlük yükleme / dağıtım listesi: servise göre gruplu, saate göre sıralı
export function yuklemeListesiHtml(liste, etiket) {
  // V11.11: karma kayıt iki yerde görünür — servis götürülecek ürünler servisin altında, müşterinin alacakları “Müşteriye Teslim” altında
  const gruplarM = new Map();
  liste.forEach(s => {
    gruplar(s).forEach(tur => {
      const g = tur === 'musteri' ? 'Müşteriye Teslim' : (servisAdlari(s).join(' · ') || 'Servise Teslim');
      if (!gruplarM.has(g)) gruplarM.set(g, []);
      gruplarM.get(g).push({ s, tur });
    });
  });
  const govde = ['<h1>AYGÜN AVM — YÜKLEME / DAĞITIM LİSTESİ</h1><div class="sub">Teslimat: ' + esc(etiket) +
    ' · Toplam ' + liste.length + ' sevkiyat · Düzenlenme: ' + esc(new Date().toLocaleString('tr-TR')) + '</div>'];
  [...gruplarM.keys()].sort((a, b) => a.localeCompare(b, 'tr')).forEach(g => {
    const grup = gruplarM.get(g).sort((a, b) => saatSira(a.s.teslimSaati).localeCompare(saatSira(b.s.teslimSaati)));
    govde.push('<h2>🚚 ' + esc(g) + ' (' + grup.length + ')</h2><table><thead><tr><th>Saat</th><th>Müşteri / Tel</th><th>Adres</th><th>Ürünler (seri)</th><th>Not / Tahsilat</th><th>✓</th></tr></thead><tbody>');
    grup.forEach(({ s, tur }) => {
      const urun = kalemListe(s).filter(k => kalemTur(s, k) === tur).map(k => esc(k.urun) + (k.depo ? ' <small>[' + esc(k.depo) + ']</small>' : '') + ' <small>' + ((!k.seriNo && kalemSerisiz(k)) ? 'serisiz' : esc(k.seriNo || '— seri yok —')) + '</small>').join('<br>');
      const diger = gruplar(s).length > 1 ? '<br><small>(Aynı müşterinin ' + (tur === 'musteri' ? 'servisle giden' : 'kendisi alacağı') + ' ürünleri ayrı listede)</small>' : '';
      const tah = Number(s.tahsilatTutari) > 0 && !s.tahsilatAlindi ? '<b>Tahsilat: ' + esc(tl(s.tahsilatTutari)) + '</b><br>' : '';
      govde.push('<tr><td>' + esc(s.teslimSaati || '—') + '</td><td><b>' + esc(s.musteri) + '</b><br>' + esc(s.telefon) +
        '</td><td>' + esc(s.adres || '—') + '</td><td>' + urun + diger + '</td><td>' + tah + esc(s.not || '') + '</td><td class="chk">☐</td></tr>');
    });
    govde.push('</tbody></table>');
  });
  if (!liste.length) govde.push('<p>Bu gün için sevkiyat yok.</p>');
  return sayfa('Yükleme Listesi ' + etiket, govde.join(''));
}
export const listeAc = (liste, etiket) => B().openPdf(yuklemeListesiHtml(liste, etiket));

export function waAc(s) {
  const msg = 'Sn ' + s.musteri + ',\nAygün AVM siparişiniz (' + svkNo(s) + ') ' + tarihTR(s.teslimTarihi) +
    (s.teslimSaati ? ' ' + s.teslimSaati : '') + ' tarihinde teslim edilecektir.' +
    (Number(s.tahsilatTutari) > 0 && !s.tahsilatAlindi ? '\nTeslimatta tahsil edilecek tutar: ' + tl(s.tahsilatTutari) + '.' : '') +
    '\nBilgilerinize sunar, iyi günler dileriz.';
  window.open('https://wa.me/9' + s.telefon + '?text=' + encodeURIComponent(msg), '_blank');
}
export function waTeslimAc(s) {
  const msg = 'Sn ' + s.musteri + ',\nAygün AVM siparişiniz (' + svkNo(s) + ') teslim edilmiştir. Bizi tercih ettiğiniz için teşekkür ederiz, keyifle kullanmanızı dileriz.';
  window.open('https://wa.me/9' + s.telefon + '?text=' + encodeURIComponent(msg), '_blank');
}

// ── "Müşteri + fiyat bilgisini kopyala" (V11.36d) ─────────────────────────────────────────
// Kısa ve net; vade farkı / komisyon / indirim ayrıntısı YOK: her ürün için müşterinin ödeyeceği tutar ve ödeme dağılımı.
// Ürün payı = toplam ödeme × ürün net payı (son ürün farkı alır); peşin de aynı oranda ürünlere bölünür.
const pesinAdi = sekil => sekil === 'Teslimde' ? 'Teslimde nakit' : (sekil === 'EFT' ? 'Peşin (EFT)' : 'Peşin');
// V11.88: tahsilat satırları [{tip:'Nakit'|'EFT'|'Teslimde', tutar, gerekce, banka}] — ürün satırlarına sırayla dağıtılır
const tahAd = r => r.tip === 'Kart' ? 'Kart' : r.tip === 'Teslimde' ? 'Teslimde nakit' : (r.tip === 'EFT' ? 'EFT' : 'Nakit');
const tahListe = o => (Array.isArray(o && o.tahsilatlar) ? o.tahsilatlar : []).filter(r => r && Number(r.tutar) > 0).map(r => r.tip === 'Kart' && Number(r.musteri) > 0 ? { ...r, tutar: r.musteri } : r);   // V12.93: parçalı kart — müşterinin o karta ödeyeceği (vade dahil) tutar
// V12.123: proje (❖/3P) satışında mağazaya ödenecek tutar yoksa mağaza kalemleri bedelsizdir (net 0, liste üstü çizili); sevkiyatta çıkarılan / değiştirilen eski ürün satırı fiyat kartında görünmez
export function bedelsizF(f) {
  try {
    if (!f || !Array.isArray(f.kalemler) || !Array.isArray(f.dis) || !f.dis.length) return f;
    if (!f.dis.some(d => d && d.tur === 'proje')) return f;   // V14.13: yalnız ❖/proje; elle 3P (tur:'elle') ürünleri bedelsiz yapmaz (AYGNN261229011: 1.050/550/17.400 yerine 6.350×3 çıkıyordu)
    const o = f.odeme || {};
    if (!((Number(f.netNakit) || 0) <= 0.5 && (Number(o.toplam) || 0) <= 1)) return f;
    const ks = f.kalemler.map(k => (!k.dis && Number(k.net) > 0) ? { ...k, net: 0, indirim: Math.max(Number(k.indirim) || 0, Number(k.liste) || 0), _bedelsiz: true } : k);
    const S = f.kalemler.reduce((a, k) => a + (!k.dis ? Number(k.net) || 0 : 0), 0);
    const paz = Number(f.pazarlik) || 0;
    return { ...f, kalemler: ks, pazarlik: paz > 0 ? Math.max(0, Math.round((paz - S) * 100) / 100) : paz };
  } catch (_e) { return f; }
}
export function eskiUrunKodlari(s) {   // kod VE ad ile eşleşir (fiyat satırında kod boş/farklı olabilir)
  const out = new Set(), cur = new Set(kalemListe(s).flatMap(k => [String(k.kod || ''), String(k.urun || '')]));
  const ekle = x => { if (!x) return; if (x.kod) out.add(String(x.kod)); if (x.urun) out.add(String(x.urun)); };
  Object.values(s.kalemler || {}).forEach(k => { if (!k) return; if (k.cikarildi) ekle(k); if (k.degisti && k.degisti.eski) ekle(k.degisti.eski); });
  cur.forEach(c => out.delete(c)); out.delete('');
  return out;
}
export function urunOdemeSatirlari(f, aktif) {   // V11.80: aktif = [bool…] (sevkiyatta çıkarılan satırlar false); pay hesabı tüm kalemlerle yapılır, çıkarılanın payı düşer
  const o = f.odeme || {}, K = f.kalemler || [];
  const toplam = Math.round(Number(o.toplam) || 0), th = tahListe(o), thTop = th.reduce((a, r) => a + Math.round(Number(r.tutar) || 0), 0);
  const pesin = th.length ? Math.max(0, Math.min(thTop, toplam)) : Math.max(0, Math.min(Math.round(Number(o.pesin) || 0), toplam));
  const rem = th.map(r => Math.round(Number(r.tutar) || 0));
  // V11.90: her ürün satırı ayrıca yapısal parçalar (parts) taşır → müşteri kopyasında ÖDEMELER toplu yazılır
  //  r = sıra: 0 ❖ 3P · 1 kart · 2 nakit · 3 teslimde nakit · 4 EFT · 5 diğer 3P
  let cp = [];
  const bankaAd = r => (r && r.banka && r.banka.ad) || (o.banka && o.banka.ad) || '';
  const par = (r, label, tutar) => { if (tutar > 0) cp.push({ r, label, tutar }); };
  const tahPar = (r, tutar) => r.tip === 'Kart' ? par(1, 'KART· ' + BUYUK(String(r.kart || '')) + (r.taksit > 1 ? ' ' + r.taksit + ' TAKSİT' : ' TEK ÇEKİM'), tutar) : r.tip === 'Teslimde' ? par(3, 'TESLİMDE NAKİT', tutar) : r.tip === 'EFT' ? par(4, 'EFT· ' + BUYUK(bankaAd(r)), tutar) : par(2, 'NAKİT', tutar);
  const pesinPar = tutar => o.pesinSekli === 'Teslimde' ? par(3, 'TESLİMDE NAKİT', tutar) : o.pesinSekli === 'EFT' ? par(4, 'EFT· ' + BUYUK(bankaAd()), tutar) : par(2, 'NAKİT', tutar);
  const tahParca = v => { const out = []; let need = v; for (let j = 0; j < th.length && need > 0; j++) { const t = Math.min(rem[j], need); if (t > 0) { out.push(tahAd(th[j]) + ': ' + tl(t)); tahPar(th[j], t); rem[j] -= t; need -= t; } } if (need > 0) { out.push('Nakit: ' + tl(need)); par(2, 'NAKİT', need); } return out.join(' + '); };
  // V11.69: dış ödeme (firmaya) kalemleri — kendi fiyatında, mağaza toplamı yalnız diğer kalemlere dağılır
  const dk = K.map(k => !!k.dis), disAd = (f.dis || []).filter(d => d.tur === 'proje').map(d => d.ad), elle = (f.dis || []).filter(d => d.tur !== 'proje' && Number(d.tutar) > 0);   // V11.79: elle 3P → mağaza ürününün ödeme satırına eklenir
  let di = 0; const disAdi = K.map((k, i) => dk[i] ? (disAd[di++] || 'Firma') : '');
  const agirlik = K.map((k, i) => dk[i] ? 0 : Math.max(0, Number(k.net) || 0)), agToplam = agirlik.reduce((a, b) => a + b, 0);
  const sonM = K.map((k, i) => i).filter(i => !dk[i]).pop(), nM = K.filter((k, i) => !dk[i]).length || 1;
  let kalan = toplam;
  const pay = K.map((k, i) => {   // ürün payı: toplam ödeme × net oranı; son ürün farkı alır (toplam tutar)
    if (dk[i]) return Math.round(Number(k.net) || 0);
    const p = i === sonM ? kalan : Math.min(kalan, Math.round(toplam * (agToplam > 0 ? agirlik[i] / agToplam : 1 / nM)));
    kalan -= p; return p;
  });
  const ak = i => !aktif || aktif[i] !== false;
  let hedef = -1; pay.forEach((p, i) => { if (ak(i) && !dk[i] && (hedef < 0 || p > pay[hedef])) hedef = i; }); if (hedef < 0) hedef = K.map((k, i) => i).filter(ak).pop();
  const elleTop = elle.reduce((a, d) => a + Math.round(Number(d.tutar) || 0), 0);
  // V12.108: ödemenin TAMAMI elle 3P ise (mağazaya ödenen 0) tutar tek ürüne yığılmaz → ❖ dışı ürünlere net oranında (50'nin katı, son ürün farkı alır) dağıtılır
  const idxM = K.map((k, i) => i).filter(i => !dk[i]), tamElle = toplam <= 0 && elleTop > 0 && idxM.length > 0, elleP = K.map(() => 0);
  if (tamElle) {
    const dagit = yuvarla => { let k2 = elleTop; idxM.forEach((i, j) => { if (j === idxM.length - 1) elleP[i] = k2; else { const ham = elleTop * (agToplam > 0 ? agirlik[i] / agToplam : 1 / nM), v = yuvarla ? Math.round(ham / 50) * 50 : Math.round(ham); elleP[i] = v; k2 -= v; } }); };
    dagit(true); if (idxM.some(i => elleP[i] < 0)) dagit(false);
  }
  // V11.95: ❖ dışı ürün tutarları (elle 3P dahil gösterilen tutar) 50'nin katı; son ❖ dışı ürün farkı alır → toplam korunur
  if (!tamElle && sonM !== undefined && hedef >= 0 && !dk[hedef]) {
    const T = toplam + elleTop, D = pay.slice(); let k2 = T, ok = true;
    const ham = i => (i === hedef ? pay[i] + elleTop : pay[i]);
    K.forEach((k, i) => { if (dk[i]) return; if (i === sonM) { D[i] = k2; } else { D[i] = Math.round(ham(i) / 50) * 50; k2 -= D[i]; } });
    K.forEach((k, i) => { if (!dk[i] && D[i] < 0) ok = false; });
    if (ok) K.forEach((k, i) => { if (!dk[i]) pay[i] = D[i] - (i === hedef ? elleTop : 0); });
  }
  // Peşin: tutarı büyük üründen başlayarak yuvarlak tutarla düşülür (oransal bölmek 7 ₺ / 393 ₺ gibi anlamsız parçalar üretirdi)
  const pp = K.map(() => 0); let kp = pesin;
  pay.map((p, i) => [dk[i] ? 0 : p, i]).sort((x, y) => y[0] - x[0] || x[1] - y[1]).forEach(([p, i]) => { const v = Math.min(p, kp); pp[i] = v; kp -= v; });
  return K.map((k, i) => {
    if (!ak(i)) return null;
    const kart = pay[i] - pp[i], pos = o.zincir ? o.zincir + ' POS' : (o.kart || 'Kart');
    let odeme; cp = [];
    const kartEt = (o.taksit > 1 ? o.taksit + ' Taksit' : 'Tek Çekim') + ' / ' + pos;
    if (dk[i]) { odeme = '3P·' + disAdi[i] + ' (' + disAdi[i] + '): ' + tl(pay[i]); par(0, '3P·' + BUYUK(disAdi[i]) + ' (' + KODBUYUK(k.kod || k.urun) + ')', pay[i]); }
    else if (o.tip === 'nakit' && th.length) { odeme = (pp[i] > 0 ? tahParca(pp[i]) : '') + (pay[i] - pp[i] > 0 ? (pp[i] > 0 ? ' + ' : '') + 'Nakit: ' + tl(pay[i] - pp[i]) : ''); par(2, 'NAKİT', pay[i] - pp[i]); }   // V11.88
    else if (o.tip === 'nakit') {
      const kal = o.sekil === 'EFT' ? 'EFT' : 'Nakit', pn = o.pesinSekli === 'Teslimde' ? 'Teslimde nakit' : (o.pesinSekli === 'EFT' ? 'EFT' : 'Nakit');   // V11.64: karma = peşin parça + kalan parça
      odeme = pp[i] > 0 ? pn + ': ' + tl(pp[i]) + (pay[i] - pp[i] > 0 ? ' + ' + kal + ': ' + tl(pay[i] - pp[i]) : '') : kal + ': ' + tl(pay[i]);
      pesinPar(pp[i]); if (o.sekil === 'EFT') par(4, 'EFT· ' + BUYUK(bankaAd()), pay[i] - pp[i]); else par(2, 'NAKİT', pay[i] - pp[i]);
    }
    else if (o.tip === 'proje') { odeme = (pp[i] > 0 ? (th.length ? tahParca(pp[i]) : pesinAdi(o.pesinSekli) + ' ' + tl(pp[i])) + ' + ' : '') + (o.kart || 'Kartlı Ödeme') + ': ' + tl(kart); if (!th.length) pesinPar(pp[i]); par(1, BUYUK(o.kart || 'Kartlı Ödeme'), kart); }
    else { odeme = (pp[i] > 0 ? (th.length ? tahParca(pp[i]) : pesinAdi(o.pesinSekli) + ' ' + tl(pp[i])) + ' + ' : '') + (o.taksit > 1 ? o.taksit + ' Taksit' : 'Tek Çekim') + ' / ' + pos + ': ' + tl(kart); if (!th.length) pesinPar(pp[i]); par(1, BUYUK(kartEt), kart); }
    let top = pay[i];
    if (tamElle && !dk[i]) {
      cp = []; let kl = elleP[i]; const pr = elle.map((d, di) => { const v = di === elle.length - 1 ? kl : Math.round((Number(d.tutar) || 0) * elleP[i] / elleTop); kl -= v; return { d, v }; }).filter(x => x.v > 0);
      pr.forEach(x => par(5, '3P·' + BUYUK(x.d.ad), x.v)); odeme = pr.map(x => '3P·' + x.d.ad + ': ' + tl(x.v)).join(' + '); top = elleP[i];
    } else     if (i === hedef && elle.length) { odeme += elle.map(d => ' + 3P·' + d.ad + ': ' + tl(Math.round(Number(d.tutar) || 0))).join(''); elle.forEach(d => par(5, '3P·' + BUYUK(d.ad), Math.round(Number(d.tutar) || 0))); top += elleTop; }
    return { i, urun: k.urun, kod: k.kod, kampanya: dk[i] ? '' : k.kampanya, pay: top, odeme, parts: cp };
  }).filter(Boolean);
}
const BUYUK = x => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().toLocaleUpperCase('tr-TR');   // Türkçe büyük harf (i→İ, ı→I)
const KODBUYUK = x => String(x == null ? '' : x).trim().toUpperCase();   // ürün kodu / e-posta: Türkçe İ kodu bozmasın
// V11.90: ürün satırlarının parçalarını (parts) toplar: aynı etiket tek satır; sıra = parça sırası (r), eşitlerde ilk görülme
export function odemeToplu(satirlar) {
  const m = new Map();
  (satirlar || []).forEach(u => (u.parts || []).forEach(p => { const k = p.r + '|' + p.label; const e = m.get(k) || { r: p.r, label: p.label, tutar: 0, n: m.size }; e.tutar += p.tutar; m.set(k, e); }));
  return [...m.values()].sort((a, b) => a.r - b.r || a.n - b.n).map(e => e.label + ': ' + tl(e.tutar));
}
// V11.37: metnin TÜMÜ büyük harf; kişi bölümüne T.C. kimlik no ve e-posta eklendi.
export function musteriMetni(s) {
  const kisi = ['SATIŞ NO: ' + KODBUYUK(svkNo(s)), 'KİŞİ BİLGİSİ:', BUYUK(s.musteri), BUYUK(s.telefon)];   // V11.58: satış no en üstte
  if (String(s.telefon2 || '').trim()) kisi.push('TEL 2: ' + BUYUK(s.telefon2));
  if (String(s.tc || '').trim()) kisi.push('T.C.: ' + KODBUYUK(s.tc));
  if (String(s.email || '').trim()) kisi.push('E-POSTA: ' + KODBUYUK(s.email));
  if (String(s.adres || '').trim()) kisi.push(BUYUK(s.adres));
  kisi.push(BUYUK(tarihTR(s.teslimTarihi) + ', ' + (s.teslimSaati || 'Gün içinde')));
  const bolumler = [kisi.join('\n\n')];
  if (s.kurumsal === true) {
    const kur = ['KURUMSAL FATURA:'];
    [s.firmaUnvan, s.vergiNo, s.vergiDairesi, s.faturaAdres || s.adres].forEach(x => { if (String(x || '').trim()) kur.push(BUYUK(x)); });
    bolumler.push(kur.join('\n\n'));
  }
  const f = bedelsizF(s.fiyat);
  if (f && (f.kalemler || []).length) {
    // V11.80: ürün adı/kodu ve satır listesi SEVKİYATTAKİ güncel kalemlerden gelir (ürün değişimi, satır çıkarma, ürün ekleme); fiyat = abaküsteki satır (aynı sıra no). Değişen ürün satırın fiyatını devralır; eklenen ürünün fiyatı bilinmez → fiyatsız yazılır.
    const cur = kalemListe(s), fk = f.kalemler;
    let satirlar = urunOdemeSatirlari(f, cur.length ? fk.map((x, i) => cur.some(k => k.n === i)) : null);
    if (cur.length) satirlar = cur.map(k => { const u = satirlar.find(x => x.i === k.n); return u ? { ...u, urun: k.urun || u.urun, kod: k.kod || u.kod } : { i: -1, urun: k.urun, kod: k.kod, pay: null, odeme: '', kampanya: '' }; });
    // V11.90: müşteri kopyası = ÜRÜNLER (ürün: tutar) + ÖDEMELER (toplu; ❖ 3P → kart → nakit → teslimde → EFT → diğer 3P). Komisyon / indirim / pazarlık / gerekçe-dışı ayrıntı yazılmaz.
    const sat = satirlar.map((u, i) => (i + 1) + '-' + BUYUK(u.urun) + (u.kod ? ' (' + KODBUYUK(u.kod) + ')' : '') + (u.pay == null ? '' : ': ' + tl(u.pay)));
    bolumler.push('ÜRÜNLER:\n\n' + sat.join('\n'));
    const odSat = odemeToplu(satirlar);
    if (odSat.length) bolumler.push('ÖDEMELER:\n' + odSat.join('\n'));
    const bk = f.odeme && f.odeme.banka;   // V11.63: EFT (nakit EFT veya peşin EFT) → hesap adı + IBAN
    if (bk && String(bk.ad || '').trim()) bolumler.push('EFT HESABI:\n\n' + BUYUK(bk.ad) + (String(bk.iban || '').trim() ? '\n\nIBAN: ' + String(bk.iban).replace(/\s+/g, '').toUpperCase().replace(/(.{4})/g, '$1 ').trim() : ''));
  } else {   // eski kayıt (fiyat bloğu yok)
    const ur = kalemListe(s).map((k, i) => (i + 1) + '-' + BUYUK(k.urun) + (k.kod ? ' (' + KODBUYUK(k.kod) + ')' : ''));
    bolumler.push('ÜRÜNLER:\n\n' + ur.join('\n') + (s.odemeYontemi ? '\n\nÖDEMELER:\n' + BUYUK(s.odemeYontemi) : ''));
  }
  if (s.tamamlayici && s.tamamlayici.id) bolumler.push('NOT: Bu fiyat, paketteki aksesuarlarla birlikte geçerlidir.');   // V14.26: Tamamlayıcı Fırsat (yalnız koşul sağlanıp kayda işlendiyse sevkiyatta tamamlayici alanı vardır)
  return bolumler.join('\n\n');
}

// Servise WhatsApp'tan gönderilecek bilgi mesajı (kopyala-yapıştır)
const telBicim = t => { const d = String(t || '').replace(/\D/g, '').replace(/^90/, '').replace(/^0?/, '0'); return d.length === 11 ? d.slice(0, 4) + ' ' + d.slice(4, 7) + ' ' + d.slice(7, 9) + ' ' + d.slice(9) : String(t || '').trim(); };
export function servisMesaji(s) {
  // V11.14: marka bazlı bloklar — `VESTEL` / `SAMSUNG` …; yalnızca servisin götüreceği/alacağı ürünler (müşterinin aldıkları yazılmaz).
  // Seri numarası gerekmez: servis gün öncesinden çağrılabilsin diye kod + depo yeterlidir.
  const tel = [s.telefon, s.telefon2].filter(x => String(x || '').replace(/\D/g, '').length >= 10).map(telBicim).join(' ⎇ ');
  const tarih = String(s.teslimTarihi || '').split('-').reverse().join('/');
  const servisKalem = kalemListe(s).filter(k => kalemTur(s, k) === 'servis');
  const markaOf = k => {
    let m = String(k.marka || '').trim();
    if (!m) { const p = (B() && B().urunBul && B().urunBul(k.kod)) || null; m = p ? String(p['Marka'] || p.marka || '').trim() : ''; }
    return m ? m.toLocaleUpperCase('tr-TR') : 'DİĞER';
  };
  const gamOf = k => {
    let g = String(k.gam || '').trim();
    if (!g) { const p = (B() && B().urunBul && B().urunBul(k.kod)) || null; g = p ? String(p['Ürün Gamı'] || p.gam || '').trim() : ''; }
    return g || k.urun || k.kod || '';
  };
  if (!servisKalem.length) return 'Bu kayıtta servise gidecek ürün yok (tüm ürünleri müşteri alıyor).';
  // V12.41: tek mesaj — müşteri bilgisi BİR kez; ürünler depoya göre (*TÖ Depo*), altında gam (`Çamaşır Makinesi`) ve • kod. Emoji yok (WhatsApp'ta bozuluyordu).
  const sat = [String(s.musteri || '').toLocaleUpperCase('tr-TR')];
  if (tel) sat.push('* *☏* ' + tel);
  if (s.adres) sat.push('', '*𖡡* ' + String(s.adres).replace(/\s+/g, ' ').toLocaleUpperCase('tr-TR'));
  sat.push('> ' + tarih + ', ' + (s.teslimSaati || 'Gün içinde') + (s.satisNoktasi ? ' - ' + s.satisNoktasi + ' Satışıdır' : ''));
  if (Number(s.tahsilatTutari) > 0 && !s.tahsilatAlindi) sat.push('*Tahsilat:* ' + tl(s.tahsilatTutari));
  if (s.not) sat.push('_' + s.not + '_');
  const depolar = new Map();
  servisKalem.forEach(k => { const d = String(k.depo || '').trim() || 'Depo'; if (!depolar.has(d)) depolar.set(d, new Map()); const g = gamOf(k), gm = depolar.get(d); if (!gm.has(g)) gm.set(g, []); gm.get(g).push(k); });
  depolar.forEach((gm, d) => { sat.push('', '*' + d + '*'); gm.forEach((ks, g) => { sat.push('`' + g + '`'); ks.forEach(k => sat.push('• ' + (k.kod || k.urun))); }); });
  return sat.join('\n');
}

// V14.21 — KVKK: servis grubuna giden MASKELİ mesaj. Ad/telefon kısaltılır, adreste yalnız mahalle + ilçe/il; tam bilgi servis operasyon sayfasında kalır.
const maskeAd = ad => String(ad || '').trim().split(/\s+/).filter(Boolean).map((w, i) => { const u = w.toLocaleUpperCase('tr-TR'); return i === 0 ? u : u.charAt(0) + '**'; }).join(' ');
const maskeTel = t => { const d = String(t || '').replace(/\D/g, '').replace(/^90/, '').replace(/^0?/, '0'); return d.length === 11 ? d.slice(0, 4) + ' *** ** ' + d.slice(9) : ''; };
function bolgeOf(adres) {
  const a = String(adres || '').replace(/\s+/g, ' ').trim(); if (!a) return '';
  const w = a.split(' '), mi = w.findIndex(x => /^(mah|mah\.|mahallesi|mh|mh\.)$/i.test(x));
  const mah = mi > 0 ? w.slice(Math.max(0, mi - 2), mi + 1).join(' ') : '';
  const m2 = a.match(/([^\s\/,]+)\s*\/\s*([^\s\/,]+)\s*$/), ilce = m2 ? m2[1] + '/' + m2[2] : '';
  return (mah && ilce ? mah + ' ' + ilce : mah || ilce || '').toLocaleUpperCase('tr-TR');
}
export function servisMesajiMaskeli(s) {
  const servisKalem = kalemListe(s).filter(k => kalemTur(s, k) === 'servis');
  if (!servisKalem.length) return 'Bu kayıtta servise gidecek ürün yok (tüm ürünleri müşteri alıyor).';
  const gamOf = k => { let g = String(k.gam || '').trim(); if (!g) { const p = (B() && B().urunBul && B().urunBul(k.kod)) || null; g = p ? String(p['Ürün Gamı'] || p.gam || '').trim() : ''; } return g || k.urun || k.kod || ''; };
  const tarih = String(s.teslimTarihi || '').split('-').reverse().join('/'), tel = maskeTel(s.telefon || s.telefon2), bolge = bolgeOf(s.adres);
  const sat = ['*' + String(s.saleNo || '') + '*', [maskeAd(s.musteri), tel].filter(Boolean).join(' · ')];
  if (bolge) sat.push(bolge);
  sat.push('> ' + tarih + ', ' + (s.teslimSaati || 'Gün içinde') + (s.satisNoktasi ? ' · ' + s.satisNoktasi + ' Satışı' : ''));
  const depolar = new Map();
  servisKalem.forEach(k => { const d = String(k.depo || '').trim() || 'Depo'; if (!depolar.has(d)) depolar.set(d, new Map()); const g = gamOf(k), gm = depolar.get(d); if (!gm.has(g)) gm.set(g, []); gm.get(g).push(k); });
  depolar.forEach((gm, d) => { sat.push('', '*' + d + '*'); gm.forEach((ks, g) => { sat.push('`' + g + '` · ' + ks.map(k => k.kod || k.urun).join(', ')); }); });
  return sat.join('\n');
}
export function servisGuncellemeMesaji(s) {
  const tarih = String(s.teslimTarihi || '').split('-').reverse().join('/');
  return '🔄 GÜNCELLEME · ' + String(s.saleNo || '') + '\nTarih: ' + tarih + ', ' + (s.teslimSaati || 'Gün içinde');
}
