/* global ayAlert, ayConfirm, ayPrompt, ayDanger, clearBasket, openAdmin, deleteSelectedItems, exportAbakusExcel, setFunnelFilter, Sevkiyat, XLSX -- çalışma zamanında window üzerinden tanımlanır */
// ═══════════════════════════════════════════════════════════════
//  Rev 11.5: geri tuşu yöneticisi (uygulamadan çıkmadan katman katman geri), ölü kod temizliği, liderSatis düzeltmesi.
//  Rev 11.2: Excel çıktılarına müşteri bilgi bloğu (+ bilgi formu), sevkiyat için urunAra köprüsü.
//  Rev 11.0 YENİLİKLERİ (SEVKİYAT İYİLEŞTİRME — sevkiyat*.js modülleri):
//  · sevkiyat.js → sevkiyat.js + sevkiyat-veri.js + sevkiyat-kamera.js + sevkiyat-belge.js
//  · _svkBridge'e eklendi: runTransaction, arrayUnion, getCountFromServer,
//    waitForPendingWrites, getDoc, urunBul. (Başka hiçbir yere dokunulmadı.)
//  · Ayrıntılar için sevkiyat.js başlığındaki Rev 11.0 listesine bakın.
//
// ═══════════════════════════════════════════════════════════════
//  Rev 10.0 YENİLİKLERİ (SEVKİYAT ÇAĞRISI — ayrı modül: sevkiyat.js):
//  · Satış Belgesi formuna teslimat tarihi/saati/servis/satış noktası
//    alanları eklendi (alanlar sevkiyat.js tarafından enjekte edilir).
//  · Satış oluşturulunca aynı SAT-no ile Firestore 'sevkiyatlar' kaydı açılır.
//  · Yeni "Sevkiyat" sekmesi: barkod/seri girişi, kilitleme, servise/müşteriye
//    teslim, Depo Fişi + Teslimat Belgesi. onSnapshot YOK (TTL'li getDocs).
//  · app.js'e yalnızca window._svkBridge + finalizeAksiyon'da 2 kanca eklendi.
//
// ═══════════════════════════════════════════════════════════════
//  Rev 10.1 YENİLİKLERİ (sevkiyat.js içinde):
//  · Kamera barkod okuma: window.BarcodeDetector (Chrome-only, Safari'de
//    yok) yerine ZXing-js'e geçildi — Safari/iOS dahil çalışır.
//  · SERI_STOK çapraz kontrolü: girilen seri, data/seriler.json'daki
//    (Excel push) kod↔seri eşleşmesine göre doğrulanır. Yanlış ürüne ait
//    seri girilirse hangi serinin beklendiği mesajda gösterilir. Liste
//    yüklenemezse doğrulama atlanır (satışı bloklamaz), toast ile uyarılır.
//
// ═══════════════════════════════════════════════════════════════
//  Rev 10.2 YENİLİKLERİ:
//  · safeJSON() artık Excel push'unun "Prim" gibi alanlara yazdığı
//    Türkçe ondalık sayıları ("4,2" -> "4.2") JSON.parse'dan önce
//    onarıyor — aksi halde tüm urunler.json parse'ı çöküyordu.
//  · Aynı yerde \x08 (gerçek backspace byte) -> \b (word boundary)
//    düzeltmesi de yapıldı; eski regex hiçbir zaman eşleşmiyordu.
//  · Asıl/kalıcı düzeltme Excel export script'inde olmalı — bu sadece
//    uygulamayı benzer gelecekteki formatlama hatalarına dayanıklı kılar.
//
// ═══════════════════════════════════════════════════════════════
//  Rev 9.0 YENİLİKLERİ (KALICI TAZELİK BEKÇİSİ — asıl maliyet düzeltmesi):
//  · KÖK NEDEN: Rev 8.0 "canlı dinlemeyi kapat" dedi ama "sadece kullanıcı
//    isteyince çek" ile "her sayfa açılışında/girişte bir kez çek"i
//    birbirine karıştırdı. startFirebaseListeners() her login/reload'da
//    proposals+sales+siparis (300'er limit) + analytics (admin: 90 gün)
//    + motd'u KOŞULSUZ yeniden çekiyordu — ~900+ okuma / her açılış.
//  · _checkForNewBuild() her deploy sonrası açık TÜM sekmeleri birkaç
//    dakika içinde otomatik location.reload() yaptığından, her deploy =
//    her açık cihazda bir tam re-fetch patlaması demekti. Sık deploy
//    attıkça (V8.0→V8.9) maliyet de artıyordu — düzeltme çabasının
//    kendisi maliyeti büyütüyordu.
//  · _propLastFetchTs zaten tutuluyordu ama SADECE "3 dk önce güncellendi"
//    etiketi için okunuyordu (kozmetik) — hiçbir yerde "tekrar çekme"
//    kararına girmiyordu. Üstelik bellek-içiydi, her reload'da sıfırlanıyordu.
//  · ÇÖZÜM: fetchProposalsOnce/fetchSalesOnce/fetchSiparisOnce/
//    fetchAnalyticsOnce/fetchMotdOnce artık gerçek bir force parametresi
//    ve localStorage'a yazılan bir zaman damgası kullanıyor (_FETCH_TTL_MS
//    = 4 dk). TTL dolmadıysa ağa HİÇ gidilmiyor — reload'lar arasında da
//    korunuyor. "Yenile" butonları (refreshProposals/refreshAdminPanel)
//    force=true ile TTL'i bilerek görmezden geliyor; otomatik girişler ve
//    sekme değişimleri (switchAdminTab) force=false ile TTL'e uyuyor.
//  · siparis/analytics/motd artık proposals/sales gibi localStorage'a
//    yazılıyor ki TTL penceresi içinde bir reload olduğunda (stale-
//    while-revalidate) ekran boş kalmasın.
//  · Beklenen etki: maliyet artık (personel × günlük açılış sayısı) ile
//    değil, (personel × TTL penceresi başına en fazla 1) ile orantılı —
//    deploy sıklığı veya kaç kez sayfa açıldığı artık faturayı büyütmüyor.
//
// ═══════════════════════════════════════════════════════════════
//  AYGÜN AVM — app.js  (Rev 8.0 — Canlı Dinlemeden İstek Üzerine Çekmeye)
//  Teklifler ve Satışlar Firebase'de — cihazlar arası senkron.
//  Analiz paneli daily_funnel_summary üzerinden çalışıyor:
//  ham funnel_logs sayfalama yerine günlük özet dokümanları
//  okunuyor (Spark kota tasarrufu, sınırsız tarih aralığı desteği —
//  Son 7 Gün'den Tüm Veri'ye kadar). Bugün/Dün hesapları
//  tamamen Istanbul saat dilimine göre yapılıyor (yerel tarayıcı
//  saat dilimi bağımlılığı kaldırıldı).
//
//  Rev 8.0 YENİLİKLERİ (MİMARİ DEĞİŞİKLİK — iş akışına göre yeniden tasarım):
//  · İş akışı netleşti: teklif/satış/sipariş verisinin geç görünmesinin
//    hiçbir önemi yok (admin panel günde 1 kez kontrol ediliyor), asıl
//    kritik olan blur hızı (zaten etkilenmiyor) ve saatlik trafik analizi
//    (zaten daily_funnel_summary üzerinden ucuz).
//  · proposals/sales/siparis/analytics/motd artık 7/24 açık onSnapshot
//    TUTMUYOR. Bunun yerine: uygulama açılışında bir kez, ilgili ekran
//    açıldığında (openProposals, switchAdminTab, openAdmin) bir kez, ve
//    "Yenile" butonuna basıldığında (refreshProposals/refreshAdminPanel)
//    getDocs() ile tek seferlik çekiliyor.
//  · Arkaplanda hiç canlı bağlantı tutulmadığı için, kronik WebChannel
//    404/reconnect sorunu bu koleksiyonlar için artık HİÇ okuma/network
//    maliyeti üretemez — kaybedecek bir "watch" bağlantısı yok.
//  · sessions ve live_baskets küçük/tek-doküman ölçekli ve gerçekten
//    anlık olması faydalı olduğu için canlı dinlemede bırakıldı.
//  · Artık kullanılmayan _safeListener() retry/backoff sarmalayıcısı
//    kaldırıldı (proposals/sales/siparis/analytics onSnapshot kullanmıyor).
//  · Admin panelindeki 60 saniyelik otomatik yenileme kaldırıldı — panel
//    günde bir kez kısa süre açılıyor, sürekli arkaplan yenilemesinin
//    değeri yok. Panel açılışında ve "Yenile" butonunda güncel veri çekiliyor.
//
//  Rev 7.4 YENİLİKLERİ (Pazar/kapalı gün analizinden çıkan ince ayrıntılar):
//  · siparis listener'ına eksik olan limit(300) eklendi (proposals/sales'ta
//    yapılmıştı, siparis unutulmuştu).
//  · analytics koleksiyonu dinleyicisi KRİTİK şekilde düzeltildi: hiçbir
//    limit/filtre olmadan, hem admin hem HER PERSONEL cihazına tüm
//    çalışanların tüm geçmiş kayıtlarını indiriyordu (koleksiyon her gün
//    büyüdüğünden maliyeti de sürekli büyüyordu). Artık personel sadece
//    kendi email'iyle eşleşen kayıtları dinliyor; admin raporlama için
//    tüm koleksiyonu almaya devam ediyor.
//
//  Rev 7.3 YENİLİKLERİ (KRİTİK — asıl okuma/network faturası kaynağı):
//  · _safeListener içindeki retryCount sıfırlama hatası düzeltildi.
//    Eskiden onSnapshot() çağrısının hemen ardından (senkron, başarıyı
//    beklemeden) sıfırlanıyordu — bu yüzden kronik bağlantı kopmalarında
//    üstel geri çekilme/8-deneme sınırı hiç devreye girmiyor, sistem
//    SONSUZA KADAR her 8 saniyede bir tüm koleksiyonu yeniden okuyordu.
//    Artık sadece gerçek bir snapshot alındığında sıfırlanıyor;
//    MAX_RETRY sonrası da sıkı 8sn döngüsü yerine 5 dakikada bir denemeye
//    geçiliyor.
//  · Her retry'de tüm _db bağlantısını sıfırlayan disableNetwork()/
//    enableNetwork() çağrıları kaldırıldı — birden çok listener aynı
//    anda bunu yapınca birbirini bozup kronik 404'ü besliyor olabilirdi.
//  · Dosya başındaki "25 dakikada bir tüm bağlantıyı zorla kes/aç" proaktif
//    watchdog interval'i tamamen kaldırıldı (aynı sebep — tüm listener'ları
//    aynı anda bozup kendi retry fırtınalarını tetikliyordu).
//
//  Rev 7.2 YENİLİKLERİ:
//  · experimentalAutoDetectLongPolling GERİ ALINDI — Rev 7.0'da
//    "Listen/channel 404" hatalarını azaltmak için denenmişti, ama
//    bazı kullanıcılarda tam tersi etki yaptı (bağlantı türü keşfi
//    için attırdığı ekstra istek de aynı endpoint'e gidiyor ve bazı
//    ağlarda/uzantılarda engelleniyor). Kanıtlanmamış faydası için
//    risk eklemeye değmedi. Bu 404 hatası zaten _safeListener()
//    içindeki retry mantığıyla telafi ediliyor ve genelde zararsızdır.
//
//  Rev 7.1 YENİLİKLERİ (watermark tabanlı özet takibi):
//  · _ensureSummariesExist artık sabit "son 30 gün" penceresi yerine
//    meta/funnelWatermark dokümanında kalıcı bir işaret tutuyor.
//    Admin panele 30+ gün girilmese bile hiçbir gün kalıcı olarak
//    atlanmaz — sadece gecikmeli tamamlanır (maxCatchUp=90 ile
//    tek seferlik okuma patlaması sınırlanır).
//
//  Rev 7.0 YENİLİKLERİ (okuma kotası acil müdahale):
//  · _ensureSummariesExist artık günde SADECE 1 kez çalışıyor
//    (localStorage kilidi) — önceden "analiz" sekmesine her tıklamada
//    365 ayrı getDoc() okuması yapıyordu, bu tek başına kotanın büyük
//    kısmını tüketiyordu.
//  · proposals / sales realtime listener'larına limit(300) eklendi —
//    WebChannel 404 sonrası yeniden bağlanmalarda TÜM koleksiyonun
//    yeniden okunmasının önüne geçer.
//  · proposals değişince tetiklenen loadFunnelAnaliz çağrısı debounce
//    edildi (art arda teklif hareketlerinde tekrar tekrar ağır sorgu
//    çalışmasın diye).
//
//  Rev 6.0 YENİLİKLERİ:
//  · FOMO Motoru: Teklif ürününün stoğu ≤3'e düşünce kart uyarısı
//  · Price Drop Hunter: Güncel fiyat/kampanya değişimi teklif kartına yansır
//  · Müşteri Isı Skoru (0-100): Otomatik önceliklendirme (🔥/📞/❄️)
//  · Proposals sıralama: Isı skoru + stok aciliyeti birleşik
//  · Personel filtresi: Arama çubuğuna personel dropdown eklendi
//  · Admin Dönüşüm Endeksi: Teklif → Satış oranı + Unutulan Teklif Skoru
// ═══════════════════════════════════════════════════════════════

// ─── FİREBASE BAŞLATMA ──────────────────────────────────────────
import { initializeApp }                           from 'https://www.gstatic.com/firebasejs/12.10.0/firebase-app.js';
import { initializeFirestore, collection, collectionGroup, doc, deleteDoc,
         addDoc, setDoc, updateDoc, onSnapshot, writeBatch,
         query, orderBy, serverTimestamp, where, limit,
         getDoc as _getDocHam, getDocs as _getDocsHam, increment, getDocFromServer,
         runTransaction, arrayUnion, getCountFromServer, waitForPendingWrites, deleteField,
         enableNetwork, disableNetwork,
         persistentLocalCache, persistentMultipleTabManager }
                                                  from 'https://www.gstatic.com/firebasejs/12.10.0/firebase-firestore.js';

// ─── V12.19: FİREBASE OKUMA SAYACI ───────────────────────────────
// Her getDocs/getDoc'un SUNUCUDAN okuduğu belge sayısını kaynağa (koleksiyon ← fonksiyon) göre sayar;
// günlük toplam meta/okuma-<gün>-<kişi> belgesine en çok 10 dakikada bir yazılır. Yönetici: Analiz → 📈 Okuma.
// Firebase günü Pasifik gece yarısı = Türkiye 11:00 (UTC−8). Önbellekten gelen okuma sayılmaz (ücretsizdir).
const _OKU_LS = 'aygun_okuma';
let _oku = (() => { try { const o = JSON.parse(localStorage.getItem(_OKU_LS) || 'null'); if (o && o.g && o.k) return o; } catch (_e) { /* */ } return { g: '', top: 0, k: {} }; })();
let _okuKirli = false, _okuSonYaz = 0, _okuZmn = null;
const _okuGun = () => new Date(Date.now() - 8 * 36e5).toISOString().slice(0, 10);
function _okuSay(n, q) {
  try {
    if (!(n > 0)) return;
    const g = _okuGun(); if (_oku.g !== g) _oku = { g, top: 0, k: {} };
    let yol = ''; try { const qq = q && q._query; yol = qq ? (qq.collectionGroup ? 'grup:' + qq.collectionGroup : (qq.path && qq.path.canonicalString ? qq.path.canonicalString() : '')) : (q && typeof q.path === 'string' ? q.path : ''); } catch (_e) { /* */ }
    yol = String(yol || '?').slice(0, 36);
    let fn = ''; try { const st = String(new Error().stack || '').split('\n').map(x => x.trim()); const sat = st.find((x, ix) => ix > 2 && /^at (async )?[A-Za-z_$][\w$.]*/.test(x) && !/_okuSay|getDocs|getDoc\b/.test(x)); const m = sat && sat.match(/^at (?:async )?([A-Za-z_$][\w$.]*)/); fn = m ? m[1].split('.').pop() : ''; } catch (_e) { /* */ }
    const ad = (yol + (fn ? ' ← ' + fn : '')).slice(0, 60), ks = Object.keys(_oku.k);
    const key = (ks.length > 45 && !(ad in _oku.k)) ? 'diğer' : ad;
    _oku.k[key] = (_oku.k[key] || 0) + n; _oku.top += n; _okuKirli = true;
    try { localStorage.setItem(_OKU_LS, JSON.stringify(_oku)); } catch (_e) { /* */ }
    if (!_okuZmn) _okuZmn = setInterval(_okuYaz, 600000);
  } catch (_e) { /* sayaç asla uygulamayı bozmaz */ }
}
async function _okuYaz(zorla) {
  try {
    if (!_okuKirli || !_db || typeof currentUser === 'undefined' || !currentUser || !currentUser.Email) return;
    if (!zorla && Date.now() - _okuSonYaz < 120000) return;
    _okuSonYaz = Date.now(); _okuKirli = false;
    const em = String(currentUser.Email).toLowerCase(), id = 'okuma-' + _oku.g + '-' + em.replace(/[^a-z0-9]/g, '_').slice(0, 60);
    await setDoc(doc(_db, 'meta', id), { e: em, g: _oku.g, top: _oku.top, k: _oku.k, v: String(typeof APP_BUILD_VERSION !== 'undefined' ? APP_BUILD_VERSION : ''), ts: Date.now() });
  } catch (_e) { _okuKirli = true; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') _okuYaz(); });
const getDocs = async (...a) => { const sn = await _getDocsHam(...a); try { if (!(sn.metadata && sn.metadata.fromCache)) _okuSay(sn.size, a[0]); } catch (_e) { /* */ } return sn; };
const getDoc = async (...a) => { const sn = await _getDocHam(...a); try { if (!(sn.metadata && sn.metadata.fromCache)) _okuSay(1, a[0] && a[0].parent ? a[0].parent : null); } catch (_e) { /* */ } return sn; };


import { getAuth, signInWithEmailAndPassword, signOut, updatePassword,
         setPersistence, browserLocalPersistence, browserSessionPersistence }
                                                  from 'https://www.gstatic.com/firebasejs/12.10.0/firebase-auth.js';
import { getFunctions, httpsCallable }          from 'https://www.gstatic.com/firebasejs/12.10.0/firebase-functions.js';

const _FB_CFG = {
  apiKey:            "AIzaSyB6ng3XtLONcTlmBXW83gBVQTJGGt9xFII",
  authDomain:        "aygun-teklif.firebaseapp.com",
  projectId:         "aygun-teklif",
  storageBucket:     "aygun-teklif.firebasestorage.app",
  messagingSenderId: "765946162646",
  appId:             "1:765946162646:web:f173e0694a26d36cd10877"
};
const _fbApp = initializeApp(_FB_CFG);
// V11.29 — Firebase Authentication (paralel): Auth girişi önce denenir, olmazsa eski giriş (geçiş dönemi).
const _auth = getAuth(_fbApp);
const _kyCagir = httpsCallable(getFunctions(_fbApp, 'europe-west1'), 'kullaniciYonet');   // V11.34: yönetici kullanıcı işlemleri (sunucuda doğrulanır)
// "Beni hatırla" ile açılmış Auth oturumu varsa ama Auth belirteci yoksa (silinmiş/süresi dolmuş) yeniden giriş istenir.
if (localStorage.getItem('aygun_authmode') === '1') {
  _auth.authStateReady().then(() => {
    if (!_auth.currentUser) {
      localStorage.removeItem('aygun_user'); localStorage.removeItem('aygun_authmode');
      if (localStorage.getItem('aygun_user') === null) location.reload();
    }
  }).catch(() => {});
}
// ✅ Rev 8.3 — QA doğrulama etiketi: F12 konsolunda hangi build'in
// çalıştığını hemen görmek için (bkz. index.html'deki app.js?v=... ve
// service-worker.js'deki CACHE_VERSION ile eşleşmeli). Aynı zamanda
// sessions dokümanına da yazılır (bkz. _checkAndRegisterSession) —
// admin panelinde "Personel" sekmesinde hangi cihazın eski kod
// çalıştırdığını artık TAHMİN ETMEYE gerek kalmadan görebilirsiniz.
// ✅ Rev 8.8 — Sürüm şeması değişti: 'V{major}.{minor}-{YYYYMMDD}-{SSSS}'.
// Bu tek string HER YERDE aynı: app.js sabiti, index.html'deki
// app.js?v=... query'si, service-worker.js CACHE_VERSION'ı,
// version.json'daki build alanı VE ana ekrandaki küçük sürüm rozeti.
// Elle senkron tutmaya gerek yok — bump-version.sh script'i tek
// komutla hepsini birden günceller (bkz. proje köküne eklenen script).
const APP_BUILD_VERSION = 'V12.46-20261205-0235';
console.log('%cAYGÜN AVM — app.js build: ' + APP_BUILD_VERSION, 'color:#1C1C1E;font-weight:bold;');

// ✅ Rev 8.8 — 'V8.8-20260729-1927' → 'V8.8 · 29.07.2026 19:27' okunabilir
// etikete çevrilip ana ekrandaki küçük rozete (#app-version-badge,
// index.html) yazılır. Herkes (admin dahil) kendi cihazının hangi
// build'de olduğunu tek bakışta, F12 açmadan görebilir.
function _formatBuildLabel(v) {
  const m = /^V(\d+\.\d+)-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})$/.exec(v || '');
  if (!m) return v || '';
  const [, ver, yyyy, mm, dd, hh, mi] = m;
  return `V${ver} · ${dd}.${mm}.${yyyy} ${hh}:${mi}`;
}
try {
  const _vb = document.getElementById('app-version-badge');
  if (_vb) _vb.textContent = _formatBuildLabel(APP_BUILD_VERSION);
} catch (_) { /* yoksay */ }

// ─── BUILD TAZELİK KONTROLÜ (Rev 8.6) ──────────────────────────
// ✅ Sorun: mobil/masaüstü tarayıcılarda bir sekmeyi/PWA'yı "kapatıp
// tekrar açmak" çoğu zaman JS'i gerçekten sonlandırmıyor — işletim
// sistemi sekmeyi sadece arkaplana atıyor, "tekrar açılınca" da GERÇEK
// bir sayfa yüklemesi/network isteği OLMUYOR; aynı donmuş JS kaldığı
// yerden devam ediyor. Service Worker'ın kendi güncelleme mekanizması
// (saatte bir reg.update()) sadece sekme fiilen canlıyken/JS timer'ları
// çalışırken tetiklenir — bu yüzden bu senaryoyu yakalayamıyordu ve
// "kapatıp açtırıyorum yine eski yazıyor" şikayeti buradan geliyordu.
// Çözüm: tarayıcının/SW'nin kendi önbellek sezgilerine bel bağlamak
// yerine, sekme HER görünür/odaklı hale geldiğinde küçük, her zaman
// taze (cache:'no-store') bir version.json dosyasını biz kontrol
// ediyoruz. Sunucudaki build farklıysa kullanıcıyı bilgilendirip kısa
// bir gecikmeyle sayfayı otomatik yeniliyoruz.
let _buildCheckInFlight = false;
async function _checkForNewBuild() {
  if (_buildCheckInFlight) return;
  _buildCheckInFlight = true;
  try {
    const r = await fetch('./version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const data = await r.json();
    if (data?.build && data.build !== APP_BUILD_VERSION) {
      console.warn('Yeni sürüm bulundu: ' + data.build + ' (bu sekme: ' + APP_BUILD_VERSION + ') — sayfa yenileniyor.');
      try { showToast('🔄 Yeni sürüm mevcut, sayfa birazdan otomatik yenilenecek…', 'warning'); } catch (_) { /* yoksay */ }
      setTimeout(() => (window.__guvenliYenile || (() => location.reload()))(), 2500);
    }
  } catch (e) { /* ağ hatası — sessiz geç, bir sonraki kontrolde tekrar denenecek */ }
  finally { _buildCheckInFlight = false; }
}
function _startBuildFreshnessWatchdog() {
  if (window._buildWatchdogStarted) return;
  window._buildWatchdogStarted = true;
  // Sekme görünür hale geldiğinde (kapalıyken tekrar açma / uygulama
  // değiştirmeden dönme dahil) HEMEN kontrol et — asıl çözüm burası.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') _checkForNewBuild();
  });
  // Bazı mobil tarayıcılar bfcache'ten geri dönüşü visibilitychange
  // yerine/yanında pageshow ile bildirir.
  window.addEventListener('pageshow', (e) => { if (e.persisted) _checkForNewBuild(); });
  window.addEventListener('focus', _checkForNewBuild);
  // Sekme uzun süre önde açık kalsa bile 10 dk'da bir de kontrol et
  // (Firestore maliyeti YOK — sadece küçük bir statik dosya isteği).
  setInterval(_checkForNewBuild, 10 * 60 * 1000);
  _checkForNewBuild();
}
// ⛔ Rev 7.2 — GERİ ALINDI: Rev 7.0'da denenen experimentalAutoDetectLongPolling,
// bazı kullanıcılarda "Listen/channel ... 404" hatasını AZALTMAK yerine
// ARTIRDI (bu ayar bağlantı türünü belirlemek için ekstra bir "keşif"
// isteği attırıyor, bu istek de aynı Listen/channel endpoint'ine gidiyor
// ve bazı ağlarda/tarayıcı uzantılarında engelleniyor). Kanıtlanmış bir
// fayda olmadan risk eklediği için kaldırıldı — normal initializeFirestore
// ile devam ediyoruz. Bu 404 hatası zaten _safeListener() tarafından
// retry ile telafi ediliyor ve genelde zararsızdır (bağlantı kendini
// birkaç saniye içinde toparlar).
// ✅ Rev 8.3 — Kalıcı (IndexedDB) local cache açıldı. Önceden {} ile
// başlatılıyordu (sadece bellek-içi cache) — bu yüzden her sayfa
// yüklemesi/hard-refresh, hâlâ canlı dinlenen koleksiyonların
// (sessions, live_baskets, vitrin) TAMAMINI sıfırdan server'dan
// okuyordu. Artık tarayıcı diskinde kalıcı — aynı sekmede/aynı
// cihazda tekrar tekrar reload yapmak (Ctrl+Shift+R dahil) baştan
// tam koleksiyon okumasına yol açmıyor, sadece değişen dokümanlar
// okunuyor. persistentMultipleTabManager ile birden fazla sekme/
// pencere aynı anda açıksa da hepsi aynı diskteki cache'i paylaşır.
// V11.62: satış yazımı takılırsa (_obTikanma) cihaza 'aygun_lp' bayrağı konur; sonraki açılışta Firestore, ara sunucu/güvenlik yazılımı/mağaza ağı
// tarafından tamponlanan akış (WebChannel) yerine düz HTTP uzun-yoklama kullanır. Sağlıklı cihazlarda hiçbir şey değişmez.
let _lpAcik = false; try { _lpAcik = localStorage.getItem('aygun_lp') === '1'; } catch (_e) { /* yoksay */ }
const _db    = initializeFirestore(_fbApp, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  ...(_lpAcik ? { experimentalForceLongPolling: true } : {})
});
async function _fbYenidenBaglan() { try { await disableNetwork(_db); await enableNetwork(_db); } catch (_e) { /* sessiz */ } }

// ── Firebase WebChannel konsol gürültüsünü filtrele ───────────────
// "WebChannelConnection RPC 'Listen' stream transport errored" mesajları
// Firebase'in kendi reconnect mekanizmasının normal bir parçasıdır.
// Uygulama davranışını etkilemez; sadece konsolu temiz tutar.
(function _suppressFirebaseNoise() {
  const _origError = console.error.bind(console);
  const _origWarn  = console.warn.bind(console);
  const _NOISE = ['WebChannelConnection', 'WebChannel', 'transport errored', 'Listen stream'];
  const _isNoise = (...args) => args.some(a => _NOISE.some(n => String(a).includes(n)));
  console.error = (...args) => { if (!_isNoise(...args)) _origError(...args); };
  console.warn  = (...args) => { if (!_isNoise(...args)) _origWarn(...args);  };
})();

// ── Firebase Bağlantı İzleyici ────────────────────────────────────
// WebChannel 404 hatası Spark planında periyodik yaşanır.
// online/offline olaylarını dinleyerek Firestore'u yeniden bağlıyoruz.
(function _initFirebaseWatchdog() {
  let _isOnline = navigator.onLine;
  let _reconnectTimer = null;

  async function _reconnectFirestore() {
    try {
      await disableNetwork(_db);
      await enableNetwork(_db);
    } catch(e) { /* sessiz */ }
  }

  window.addEventListener('online', async () => {
    if (!_isOnline) {
      _isOnline = true;
      clearTimeout(_reconnectTimer);
      _reconnectTimer = setTimeout(_reconnectFirestore, 1500);
    }
  });

  window.addEventListener('offline', () => { _isOnline = false; });

  // Sayfa görünür olduğunda (tab'a geri dönünce) da yeniden bağlan
  // V11.20: kısa uygulama geçişlerinde (<60 sn) tüm dinleyicileri kesip yeniden açmıyoruz
  let _gizlendiAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { _gizlendiAt = Date.now(); return; }
    if (document.visibilityState === 'visible' && _isOnline && _gizlendiAt && Date.now() - _gizlendiAt > 60000) {
      clearTimeout(_reconnectTimer);
      _reconnectTimer = setTimeout(_reconnectFirestore, 2000);
    }
  });

  // ⛔ Rev 7.3 — KALDIRILDI: 25 dakikada bir TÜM bağlantıyı (tüm
  // listener'ları aynı anda) zorla kesip açan proaktif interval.
  // Bu, "Listen/channel 404" hatasını önlemek yerine muhtemelen
  // BESLİYORDU: her 25 dakikada bir proposals/sales/siparis/motd/vitrin
  // listener'larının hepsi aynı anda kesintiye uğruyor, her biri kendi
  // hata işleyicisini tetikliyor, o da (düzeltmeden önce) 8 saniyede bir
  // sonsuz retry döngüsüne giriyordu — büyük okuma/network faturasının
  // asıl kaynağı buydu (bkz. _safeListener Rev 7.3 notu). Gerçek
  // kopmalar zaten online/offline ve visibilitychange olaylarıyla, ve
  // artık düzgün çalışan per-listener retry mantığıyla ele alınıyor;
  // körlemesine periyodik bir zorlamaya gerek yok.
})();
const _colProp      = () => collection(_db, 'proposals');
const _colSales     = () => collection(_db, 'sales');
const _colSiparis   = () => collection(_db, 'siparis');
const _colAnalytics = () => collection(_db, 'analytics');
const _colMotd      = () => collection(_db, 'motd');   // Kayan yazı mesajları
const _colVitrin    = () => collection(_db, 'vitrin'); // Kampanya vitrin ürünleri

// ════════════════════════════════════════════════════════════════
// EVENTBUS — Hafif Observable (cart:updated, proposal:changed, auth:stateChanged)
// ════════════════════════════════════════════════════════════════
const EventBus = (() => {
  const _listeners = {};
  return {
    on(event, fn)  {
      if (!_listeners[event]) _listeners[event] = [];
      _listeners[event].push(fn);
    },
    off(event, fn) {
      if (!_listeners[event]) return;
      _listeners[event] = _listeners[event].filter(f => f !== fn);
    },
    emit(event, data) {
      (_listeners[event] || []).forEach(fn => { try { fn(data); } catch(e) { console.warn('EventBus error:', event, e); } });
    }
  };
})();

// ─── Namespace sabitleri (typo önleme) ──────────────────────────
const EV = Object.freeze({
  CART_UPDATED:      'cart:updated',
  CART_CLEARED:      'cart:cleared',
  PROPOSAL_CHANGED:  'proposal:statusChanged',
  PROPOSAL_SEPETE:   'proposal:addedToCart',
  AUTH_STATE:        'auth:stateChanged',
  FUNNEL_RECALC:     'funnel:recalculate',
  UI_REFRESH:        'ui:refresh',
});



// ─── FİRESTORE YARDIMCI FONKSİYONLAR ───────────────────────────
// Firestore'a teklif kaydet
async function fbSaveProp(prop) {
  try {
    const ref = doc(_db, 'proposals', prop.id);
    const prevSnap = await getDoc(ref).catch(() => null);
    const isNew = !prevSnap || !prevSnap.exists();
    await setDoc(ref, _fbSerialize(prop));
    // Teklif sayacını sadece GERÇEKten yeni kayıtta artır
    if (isNew && prop.durum === 'bekliyor') {
      incrementDailyStat('teklif_sayisi').catch(()=>{});
    }
  } catch(e) { console.error('fbSaveProp:', e); }
}
// Firestore'a satış kaydet
async function fbSaveSale(sale) {   // V11.61: sonuç döner (hata artık yutulmaz): { ok, kod }
  try {
    const ref = doc(_db, 'sales', sale.id);
    await setDoc(ref, _fbSerialize(sale));
    // NOT: satis_sayisi artırımı finalizeAksiyon içinde yapılır — çift sayımı önler
    return { ok: true };
  } catch(e) { console.error('fbSaveSale:', e); return { ok: false, kod: String((e && (e.code || e.message)) || 'bilinmeyen').slice(0, 60) }; }
}
// Firestore'dan teklif kalıcı sil
async function fbDeleteProp(id) {
  try {
    await deleteDoc(doc(_db, 'proposals', id));
  } catch(e) { console.error('fbDeleteProp:', e); }
}
// Teklife not/durum güncelle
async function fbUpdateProp(id, fields) {
  try {
    await updateDoc(doc(_db, 'proposals', id), fields);
  } catch(e) { console.error('fbUpdateProp:', e); }
}
// undefined değerleri null'a çevir (Firestore kabul etmez)
function _fbSerialize(obj) {
  return JSON.parse(JSON.stringify(obj, (k,v) => v===undefined ? null : v));
}

// ═══════════════════════════════════════════════════════════════
//  Rev 8.0 — CANLI DİNLEME → İSTEK ÜZERİNE ÇEKME (on-demand fetch)
// ═══════════════════════════════════════════════════════════════
// İş akışı netleşti: teklif/satış/sipariş verisinin GEÇ görünmesinin
// hiçbir önemi yok (admin panelini günde 1 kez kontrol ediyorsunuz).
// Asıl kritik olan blur hızı (zaten Firestore'u beklemiyor, etkilenmedi)
// ve saatlik trafik analizi (zaten daily_funnel_summary üzerinden ucuz).
// Bu yüzden proposals/sales/siparis/analytics/motd artık 7/24 açık bir
// onSnapshot bağlantısı TUTMUYOR — sadece ilgili ekran açıldığında veya
// "Yenile" butonuna basıldığında BİR KEZ getDocs() ile çekiliyor. Arkaplanda
// hiç canlı bağlantı olmadığı için, kronik WebChannel 404/reconnect sorunu
// bu koleksiyonlar için artık HİÇ okuma maliyeti üretemez.
// (sessions ve live_baskets küçük/tek-doküman ölçekli olduğu ve gerçekten
// anlık olması faydalı olduğu için canlı dinlemede bırakıldı.)

// ═══════════════════════════════════════════════════════════════
//  Rev 9.0 — GERÇEK TAZELİK BEKÇİSİ (persistent TTL guard, SWR)
// ═══════════════════════════════════════════════════════════════
// V8.x'te _propLastFetchTs sadece bir UI etiketi için tutuluyordu
// (kozmetik) — hiçbir yerde "tekrar çekme" kararı için kullanılmıyordu.
// Üstelik bellek-içiydi: her reload'da sıfırlanıyordu. _checkForNewBuild()
// her deploy sonrası TÜM açık sekmeleri otomatik location.reload()
// yaptığından, her reload sıfırdan 300+300+300+... okuma tekrarlıyordu
// — bu, günlük sabit maliyetin asıl kaynağıydı (bkz. Rev 9.0 notları).
// Bu sürümde:
//  1) Zaman damgaları localStorage'a taşındı (reload'lar arasında hayatta
//     kalır — asıl kaldıraç burası).
//  2) TTL süresi dolmadıysa fetch TAMAMEN atlanır (sadece cache'ten değil,
//     ağa hiç gidilmez).
//  3) "Yenile" butonları force=true ile çağırır ve TTL'i görmezden gelir.
//  4) sipariş/analytics/motd de artık proposals/sales gibi localStorage'a
//     yazılıyor — reload sonrası TTL içindeyse ekran boş kalmasın diye.
const _FETCH_TTL_MS = 45 * 60 * 1000; // Rev 11.8: 4 dk → 15 dk (Firestore okuma tasarrufu; 'Yenile' düğmesi TTL'i atlar)

function _fetchIsFresh(tsKey) {
  const ts = Number(localStorage.getItem(tsKey) || 0);
  return ts > 0 && (Date.now() - ts) < _FETCH_TTL_MS;
}
function _markFetched(tsKey) {
  localStorage.setItem(tsKey, String(Date.now()));
}

async function fetchProposalsOnce(force = false) {
  if (!force && _fetchIsFresh('aygun_proposals_ts') && proposals.length) {
    window._propLastFetchTs = Number(localStorage.getItem('aygun_proposals_ts'));
    return true; // taze — ağa hiç gidilmedi
  }
  try {
    const snap = await getDocs(query(_colProp(), orderBy('ts', 'desc'), limit(isAdmin() ? 200 : 100))); // okuma tasarrufu: 300/150 → 200/100
    proposals = snap.docs.map(d => d.data());
    localStorage.setItem('aygun_proposals', JSON.stringify(proposals));
    window._propLastFetchTs = Date.now();
    _markFetched('aygun_proposals_ts');
    updateProposalBadge();
    EventBus.emit(EV.PROPOSAL_CHANGED);
    EventBus.emit(EV.CART_UPDATED, { source: 'firestore:proposals' });
    return true;
  } catch(e) {
    console.warn('fetchProposalsOnce:', e);
    try {
      const cached = localStorage.getItem('aygun_proposals');
      if (cached && !proposals.length) { proposals = JSON.parse(cached); updateProposalBadge(); }
    } catch (e2) { /* yoksay */ }
    return false;
  }
}

async function fetchSalesOnce(force = false) {
  // Rev 11.8: satış listesi yalnızca yönetici istatistiklerinde kullanılıyor — personel için çekilmez (≈300 okuma/açılış tasarrufu)
  if (!isAdmin()) return true;
  if (!force && _fetchIsFresh('aygun_sales_ts') && sales.length) {
    return true; // taze — ağa hiç gidilmedi
  }
  try {
    const snap = await getDocs(query(_colSales(), orderBy('ts', 'desc'), limit(300)));
    sales = snap.docs.map(d => d.data());
    localStorage.setItem('aygun_sales', JSON.stringify(sales));
    _markFetched('aygun_sales_ts');
    return true;
  } catch(e) {
    console.warn('fetchSalesOnce:', e);
    try { const c = localStorage.getItem('aygun_sales'); if(c && !sales.length) sales = JSON.parse(c); } catch (e2) { /* yoksay */ }
    return false;
  }
}

async function fetchSiparisOnce(force = false) {
  if (!force && _fetchIsFresh('aygun_siparis_ts') && window._siparisData && window._siparisData.length) {
    return true; // taze — ağa hiç gidilmedi
  }
  try {
    const snap = await getDocs(query(_colSiparis(), orderBy('ts', 'desc'), limit(isAdmin() ? 200 : 100)));
    window._siparisData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    localStorage.setItem('aygun_siparis', JSON.stringify(window._siparisData));
    _markFetched('aygun_siparis_ts');
    updateSiparisBadge();
    try { renderSiparisBildirimBar(); } catch (e) { /* yoksay */ }
    return true;
  } catch(e) {
    console.warn('fetchSiparisOnce:', e);
    try {
      const c = localStorage.getItem('aygun_siparis');
      if (c && (!window._siparisData || !window._siparisData.length)) window._siparisData = JSON.parse(c);
    } catch (e2) { /* yoksay */ }
    return false;
  }
}

async function fetchAnalyticsOnce(force = false) {
  // Not: admin ve personel görünümü farklı sorgu şekli kullandığından
  // (admin: son 90 gün / personel: sadece kendi email'i), tazelik anahtarı
  // role göre ayrı tutuluyor — aksi halde admin'in taze saydığı bir cache
  // personel girişinde yanlışlıkla "taze" sayılabilirdi.
  const tsKey = isAdmin() ? 'aygun_analytics_admin_ts' : 'aygun_analytics_self_ts';
  const dataKey = isAdmin() ? 'aygun_analytics_admin' : 'aygun_analytics_self';
  if (!force && _fetchIsFresh(tsKey) && window._fbAnalytics && Object.keys(window._fbAnalytics).length) {
    return true; // taze — ağa hiç gidilmedi
  }
  try {
    // ✅ Rev 8.1: admin sorgusu son 90 günle sınırlı — bu koleksiyona her
    // gün her kullanıcı için 1 kayıt ekleniyor (silinmiyor), sınırsız
    // çekmek zamanla admin panel açılışının maliyetini artırırdı.
    const cutoff = _istanbulTarihEkle(_bugunIstanbul(), isAdmin() ? -45 : -30); // Rev 11.8: 90 → 45 gün
    const q = isAdmin()
      ? query(_colAnalytics(), where('date', '>=', cutoff))
      : query(_colAnalytics(), where('email', '==', currentUser?.Email || '__none__'));
    const snap = await getDocs(q);
    window._fbAnalytics = {};
    snap.docs.forEach(d => { window._fbAnalytics[d.id] = d.data(); });
    localStorage.setItem(dataKey, JSON.stringify(window._fbAnalytics));
    _markFetched(tsKey);
    return true;
  } catch(e) {
    console.warn('fetchAnalyticsOnce:', e);
    try {
      const c = localStorage.getItem(dataKey);
      if (c && (!window._fbAnalytics || !Object.keys(window._fbAnalytics).length)) window._fbAnalytics = JSON.parse(c);
    } catch (e2) { /* yoksay */ }
    return false;
  }
}

async function fetchMotdOnce(force = false) {
  if (!force && _fetchIsFresh('aygun_motd_ts') && _motdMessages && _motdMessages.length) {
    return true; // taze — ağa hiç gidilmedi
  }
  try {
    const snap = await getDocs(query(_colMotd(), orderBy('ts', 'desc')));
    _motdMessages = snap.docs
      .filter(d => d.id !== '_greeting')
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(m => m.aktif !== false);
    localStorage.setItem('aygun_motd', JSON.stringify(_motdMessages));
    _markFetched('aygun_motd_ts');
    const greetingDoc = snap.docs.find(d => d.id === '_greeting');
    if (greetingDoc) {
      const g = greetingDoc.data().metin || '';
      localStorage.setItem(_GREETING_KEY, g);
    }
    _startMotdTicker();
    return true;
  } catch(e) {
    console.warn('fetchMotdOnce:', e);
    try {
      const c = localStorage.getItem('aygun_motd');
      if (c && (!_motdMessages || !_motdMessages.length)) { _motdMessages = JSON.parse(c); _startMotdTicker(); }
    } catch (e2) { /* yoksay */ }
    return false;
  }
}

// ── Teklifler modalı: tazelik göstergesi ────────────────────────
// "Yenile" butonu artık sadece dönmüyor — basılınca dolu kırmızı
// zemine geçip check işaretine dönüyor, ve altta "az önce güncellendi"
// / "3 dk önce güncellendi" gibi canlı bir etiket her an tazeliği
// gösteriyor. Bu, verinin ne zaman çekildiğini her an görünür kılar.
function _propFreshTick() {
  const dot = document.getElementById('prop-fresh-dot');
  const label = document.getElementById('prop-fresh-label');
  if (!dot || !label) return;
  const ts = window._propLastFetchTs;
  if (!ts) { label.textContent = 'güncelleniyor…'; dot.className = 'prop-fresh-dot loading'; return; }
  const saniye = Math.floor((Date.now() - ts) / 1000);
  let metin;
  if (saniye < 10)       metin = 'az önce güncellendi';
  else if (saniye < 60)  metin = saniye + ' sn önce güncellendi';
  else if (saniye < 3600) metin = Math.floor(saniye/60) + ' dk önce güncellendi';
  else                    metin = Math.floor(saniye/3600) + ' sa önce güncellendi';
  label.textContent = metin;
  dot.className = 'prop-fresh-dot' + (saniye * 1000 > _FETCH_TTL_MS ? ' stale' : '');
}
function _startPropFreshTicker() {
  _stopPropFreshTicker();
  _propFreshTick();
  window._propFreshTimer = setInterval(_propFreshTick, 5000);
}
function _stopPropFreshTicker() {
  if (window._propFreshTimer) { clearInterval(window._propFreshTimer); window._propFreshTimer = null; }
}

// Teklifler modalı için elle "Yenile" — ekranı açık tutup başka bir
// cihazdaki değişikliği görmek isteyen personel için.
async function refreshProposals() {
  const btn = document.getElementById('prop-refresh-btn');
  const dot = document.getElementById('prop-fresh-dot');
  const label = document.getElementById('prop-fresh-label');
  if (btn) btn.classList.add('loading');
  if (dot) dot.className = 'prop-fresh-dot loading';
  if (label) label.textContent = 'güncelleniyor…';
  const ok = await fetchProposalsOnce(true); // ✅ Rev 9.0: manuel Yenile — TTL'i görmezden gel
  try { renderProposals(); } catch (e) { /* yoksay */ }
  if (btn) {
    btn.classList.remove('loading');
    if (ok) {
      btn.classList.add('success');
      haptic(10);
      setTimeout(() => btn.classList.remove('success'), 900);
    }
  }
  _startPropFreshTicker();
}

// Admin paneli için elle "Yenile" — aktif sekmeye göre ilgili veriyi çeker.
// ✅ Rev 8.1: Önceden burada bir kez fetch edilip SONRA switchAdminTab()
// çağrılıyordu — o da tabına göre AYNI veriyi tekrar çekiyordu. Yani her
// Yenile basışı veriyi 2 KEZ okuyordu. Artık tek fetch: switchAdminTab
// zaten kendi promise'ini döndürüyor, biz sadece onu bekliyoruz.
async function refreshAdminPanel() {
  const btn = document.getElementById('admin-refresh-btn');
  if (btn) btn.classList.add('loading');
  const activeTab = document.querySelector('.admin-tab.active')?.dataset?.tab || 'overview';
  const ok = await switchAdminTab(activeTab, true); // ✅ Rev 9.0: manuel Yenile — TTL'i görmezden gel
  if (btn) {
    btn.classList.remove('loading');
    if (ok) {
      btn.classList.add('success');
      haptic(10);
      setTimeout(() => btn.classList.remove('success'), 900);
    }
  }
}

// Realtime listeners — uygulama açıkken veriyi canlı günceller
window._propUnsub = null; window._saleUnsub = null;
window._liveBasketsUnsub = null;  // YENİ
window._liveBaskets = {};         // YENİ
function startFirebaseListeners() {
  // ✅ Rev 8.0: _safeListener() (WebChannel retry/backoff yardımcısı) burada
  // kaldırıldı — proposals/sales/siparis/analytics/motd artık onSnapshot
  // kullanmıyor, tek seferlik fetchXOnce() fonksiyonlarına geçti (aşağıda).
  // sessions ve live_baskets hâlâ canlı dinleniyor ama onlar zaten kendi
  // basit onSnapshot + err callback'iyle yönetiliyor, ayrı bir retry
  // sarmalayıcıya ihtiyaçları yok (küçük ölçekli, tek doküman/koleksiyon).
  // ── Proposals / Sales / Sipariş / Analytics / Motd ─────────────
  // ✅ Rev 8.0: Artık 7/24 açık onSnapshot YOK. Teklif/satış/sipariş
  // verisinin geç görünmesi iş akışında bir sorun teşkil etmiyor
  // (admin panel günde 1 kez kontrol ediliyor) — bu yüzden bunlar
  // sadece uygulama açılışında BİR KEZ çekiliyor; ilgili ekran
  // açıldığında (openProposals, switchAdminTab) ve "Yenile" butonuna
  // basıldığında (refreshProposals/refreshAdminPanel) tekrar çekilir.
  // Arkaplanda canlı bağlantı tutulmadığı için kronik WebChannel 404/
  // reconnect sorunu bu koleksiyonlar için artık HİÇ maliyet üretmiyor.
  fetchProposalsOnce();
  fetchSalesOnce();
  fetchSiparisOnce();
  fetchAnalyticsOnce();
  fetchMotdOnce();

  // Sessions listener (admin eş zamanlı oturum izleme) — küçük/tek
  // doküman ölçekli olduğu ve zorla-çıkış tespiti gerçekten anlık
  // olması gerektiği için canlı dinlemede bırakıldı.
  _startSessionListener();

  // ✅ Rev 8.6 — build tazelik izleyicisi: sekme arkaplandan öne her
  // dönüşünde otomatik sürüm kontrolü yapar (bkz. yukarıdaki tanım).
  _startBuildFreshnessWatchdog();

  // --- Live Baskets Listener ---
  // Admin: tüm sepetleri dinle | Personel: sadece kendi sepetini dinle (güvenlik + performans)
  // Küçük ölçekli (aktif sepet sayısı kadar) olduğu için canlı dinlemede bırakıldı.
  if(window._liveBasketsUnsub) window._liveBasketsUnsub();
  if (isAdmin()) {
    window._liveBasketsUnsub = onSnapshot(
      collection(_db, 'live_baskets'),
      snap => {
        window._liveBaskets = {};
        snap.docs.forEach(d => { window._liveBaskets[d.id] = d.data(); });
        const adminOpen = document.getElementById('admin-modal')?.classList.contains('open');
        if (adminOpen) {
          const activeTab = document.querySelector('.admin-tab.active')?.dataset?.tab;
          if (activeTab === 'sepetler') renderSepetDetay();
        }
      },
      err => console.warn('live_baskets listener:', err)
    );
  } else {
    // Personel: sadece kendi dokümanını dinle
    const _myEmail = currentUser?.Email;
    if (_myEmail) {
      window._liveBasketsUnsub = onSnapshot(
        doc(_db, 'live_baskets', _myEmail),
        snap => {
          if (!window._liveBaskets) window._liveBaskets = {};
          if (snap.exists()) window._liveBaskets[_myEmail] = snap.data();
          else delete window._liveBaskets[_myEmail];
        },
        err => console.warn('live_baskets listener (personel):', err)
      );
    }
  }

  // ── Vitrin (Kampanya Ürünleri) — Rev 11.8: canlı dinleyici yerine 30 dk önbellekli tek seferlik çekim ──
  fetchVitrinOnce();

}


// ─── VERİ YOLU ─────────────────────────────────────────────────
function dataUrl(file) {
  // index.html'in bulunduğu klasöre göre Data/ klasörünü bul
  // document.baseURI veya location en güvenilir yöntemdir
  const base = document.baseURI
    ? document.baseURI.replace(/\/[^\/]*$/, '/')
    : (window.location.href.replace(/\/[^\/]*$/, '/'));
  return base + 'data/' + file;
}

// ─── GLOBAL STATE ───────────────────────────────────────────────
let allProducts     = [];
let allRates        = [];
let basket          = JSON.parse(localStorage.getItem('aygun_basket')) || [];
let _campAraFilter  = null; // { grup, esik, excludeRol } — camp-ara-btn filtresi
let discountAmount  = 0, discountType = 'TRY';
// V11.30: şifre/hash alanları bellekte ve localStorage'da tutulmaz (yalnız giriş doğrulamasında kullanılır)
function _sifresiz(u) { if (!u || typeof u !== 'object') return u; const r = { ...u }; delete r.Sifre; delete r.SifreHash; delete r.Hash; return r; }
let currentUser     = _sifresiz(JSON.parse(localStorage.getItem('aygun_user'))) || null;
// V11.31: Auth ile açılmamış (eski sürümden kalan) oturum geçerli değildir → yeniden giriş
if (currentUser && localStorage.getItem('aygun_authmode') !== '1') { currentUser = null; localStorage.removeItem('aygun_user'); localStorage.removeItem('_aygun_device_id'); }
if (currentUser && localStorage.getItem('aygun_user')) { try { localStorage.setItem('aygun_user', JSON.stringify(currentUser)); } catch (_) { /* yoksay */ } }
let currentVersion  = '...';
let showZeroStock   = false;
let abakusSelection = null;

// ── iOS Performans ──────────────────────────────────────────────
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
if (isIOS) document.body.classList.add('ios-performance');

// iOS pagination state
const IOS_PAGE_SIZE = 50;
let _iosCurrentPage  = 1;   // her arama sıfırlanır
let _iosFilteredData = [];   // son filtrelenmiş veri (Daha Fazla için)

// ✅ YENİ: Funnel analiz cooldown
let _lastFunnelLoadTime = 0;
let _isFunnelLoading = false;
// ✅ YENİ: Hızlı filtre değişimlerinde bayat (stale) sonuçların ekranı ezmesini
// önlemek için her çağrıya artan bir kimlik veriyoruz; render anında sadece
// "en son başlatılan" istek kazanır.
let _funnelReqToken = 0;

// ✅ YENİ: Visibility throttle için global değişken
let _sonGorunurlukKontrol = 0;

// Yerel depolar — Firebase listener gelene kadar localStorage'dan yükle
let proposals = JSON.parse(localStorage.getItem('aygun_proposals')) || [];
let sales     = JSON.parse(localStorage.getItem('aygun_sales'))     || [];
// ✅ Rev 9.0: siparis/analytics/motd de artık proposals/sales gibi
// localStorage'dan hydrate ediliyor — TTL penceresi içinde bir reload
// olduğunda fetch atlanınca ekran boş kalmasın diye (bkz. fetchXOnce).
window._siparisData = (() => { try { return JSON.parse(localStorage.getItem('aygun_siparis')) || []; } catch(e) { return []; } })();
window._fbAnalytics = (() => { try { return JSON.parse(localStorage.getItem('aygun_analytics_admin')) || JSON.parse(localStorage.getItem('aygun_analytics_self')) || {}; } catch(e) { return {}; } })();
let _motdMessages  = (() => { try { return JSON.parse(localStorage.getItem('aygun_motd')) || []; } catch(e) { return []; } })(); // Admin tarafından girilen kayan yazılar
let _vitrinUrunler = []; // Admin tarafından eklenen vitrin/kampanya ürünleri
try { _vitrinUrunler = JSON.parse(localStorage.getItem('aygun_vitrin') || '[]'); } catch (e) { _vitrinUrunler = []; }
async function fetchVitrinOnce(force = false) {
  const ts = Number(localStorage.getItem('aygun_vitrin_ts') || 0);
  if (!force && ts && (Date.now() - ts) < 30 * 60 * 1000 && _vitrinUrunler.length) return true;
  if (!_db) return false;
  try {
    const snap = await getDocs(query(_colVitrin(), orderBy('ts', 'desc'), limit(60)));
    _vitrinUrunler = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(v => v.aktif !== false || isAdmin());
    try { localStorage.setItem('aygun_vitrin', JSON.stringify(_vitrinUrunler.map(v => ({ ...v, ts: null })))); localStorage.setItem('aygun_vitrin_ts', String(Date.now())); } catch (e) { /* yoksay */ }
    if (typeof renderTrendFullList === 'function') renderTrendFullList();
    if (typeof renderTrendCards === 'function') renderTrendCards();
    if (typeof renderAdminVitrinList === 'function') renderAdminVitrinList();
    return true;
  } catch (e) { console.warn('fetchVitrinOnce:', e); return false; }
}
// ─── Arama kutusu karşılama metni ────────────────────────────────────────────
// Admin panelinden (Kayan Yazı sekmesi) yönetilir — localStorage'da saklanır.
// Admin bir değer girmezse sadece "Ürün arama" gösterilir.
const _GREETING_KEY = 'aygun_greeting';
function _getGreeting() {
  return localStorage.getItem(_GREETING_KEY) || '';
}
// ─────────────────────────────────────────────────────────────────────────────

// Admin Fiyat Override Haritası — sayfa yüklenince localStorage'dan restore et
// _adminOverrides: fiyat override mekanizması devre dışı — kullanılmıyor (v-next için)
window._adminOverrides = (() => {
  try { return JSON.parse(localStorage.getItem('aygun_admin_overrides') || '{}'); }
  catch(e) { return {}; }
})();

// Kart max taksit
const KART_MAX_TAKSIT = {
  'Axess':9,'Bonus':9,'Maximum':9,'World':9,'Vakifbank':9,'Vakıfbank':9,
  'BanKKart':9,'Bankkart':9,'Paraf':9,'QNB':9,'Finans':9,
  'Sirket Kartlari':9,'Şirket Kartları':9,'Aidatsiz Kartlar':9,'Aidatsız Kartlar':9
};
const KOMISYON_ESIGI = 10.0;

// ─── HAPTIC ─────────────────────────────────────────────────────
function haptic(ms) { if (navigator.vibrate) navigator.vibrate(ms||18); }

// ═══════════════════════════════════════════════════════════════
// BASKET STATE MANAGER
// Tüm sepet değişikliği bu fonksiyonlardan geçer.
// Doğrudan basket.push / basket.splice YAPMA.
// Yan etkiler (save, UI, log, timer) burada yönetilir.
// ═══════════════════════════════════════════════════════════════
const Basket = {

  // Ürün ekle
  async add(item, productIdx) {
    basket.push(item);
    if (basket.length === 1) {
      logSepet('session_basla', 0, null).catch(e=>console.warn('logSepet:',e));
      resetSessionTimer();
    }
    logSepet('ekle', item.nakit || 0, item.urun || '').catch(e=>console.warn('logSepet:',e));
    if (_intentLevel >= 1 && _intentLevel < 2) _intentLevel = 2;
    this._sync();
  },

  // Tek ürün çıkar (index)
  removeAt(idx) {
    const removed = basket[idx];
    if (!removed) return null;
    logSepet('cikar', removed.nakit || 0, removed.urun || null).catch(()=>{});
    basket.splice(idx, 1);
    // Kampanya seçimlerini sonraki item'lardan temizle (index kaydı)
    basket.forEach(item => { item._campaigns = null; item._selectedCamps = {}; });
    this._sync();
    return removed;
  },

  // Çoklu çıkar (index listesi — büyükten küçüğe sıralı olmalı)
  removeMany(indices) {
    indices.forEach(idx => {
      const removed = basket[idx];
      if (removed) logSepet('cikar', removed.nakit || 0, removed.urun || null);
      basket.splice(idx, 1);
    });
    this._sync();
  },

  // ✅ Rev 9.2: Basket.setItemDisc metodu kaldırıldı — hiçbir yerden
  // çağrılmıyordu. Sepette manuel satır indirimi gerçekte global
  // setItemDisc(idx, val) fonksiyonu üzerinden yapılıyor (bkz. aşağıda,
  // index.html'deki onblur/onkeydown/onclick bağlamaları oraya gidiyor).
  // İki ayrı fonksiyonun aynı işi yapıyormuş gibi durması karışıklık
  // yaratıyordu; kullanılmayan olan kaldırıldı.

  // Sepet index kaydığında (silme işlemi) kampanya state'ini güncelle
  // _shiftCampaignState: kaldırıldı (kullanılmıyordu)

  // Sepeti temizle (bypass = log yazmadan)
  clear(bypass = false) {
    if (bypass) { _doClearBasket(); return; }
    // Akış clearBasket() fonksiyonuna devredilir
    window.clearBasket();
  },

  // Ürün toplamları — ALT TOPLAM METODU
  // Liste bazı (override veya nakit) + ❖ proje farkı
  totals() {
    return basket.reduce((t, i) => {
      t.dk    += i.dk    || 0;
      t.awm   += i.awm   || 0;
      t.tek   += i.tek   || 0;

      // Liste bazı: override varsa override, yoksa ham nakit
      const listeBase = i._nakitOverride !== undefined ? i._nakitOverride : (i.nakit || 0);
      t.nakit    += listeBase;
      t.nakitNet += listeBase;

      // ❖ proje farkı (+ veya -) yalnızca NET'e eklenir
      if (i._projeNakit !== undefined) {
        t.nakitNet += (i._projeNakit - listeBase);
      }

      return t;
    }, { dk:0, awm:0, tek:0, nakit:0, nakitNet:0 });
  },

  // Satır indirimi toplamı
  totalItemDisc() {
    return basket.reduce((s, i) => s + (i.itemDisc || 0), 0);
  },

  // İndirim sonrası nakit (NET)
  nakitNet() {
    const t = this.totals();
    const itemDisc = this.totalItemDisc();
    const base = t.nakitNet - itemDisc;   // NET = proje/override/nakit karışımı - satır ind.
    return Math.max(0, base - getDisc(base));
  },

  // Sync: kampanyaları yeniden hesapla (bu saveBasket'i de içerir) + UI güncelle
  // ✅ Rev 9.2: eskiden yalnızca "✨ En İyi" butonu recalculate'i tetikliyordu.
  // Sepet değişikliklerinde (ekle/çıkar) tetiklenmediği için, bir ürün
  // silindiğinde kalan üründeki artık-geçersiz kampanya indirimi ekranda
  // donmuş kalıyordu. add/removeAt/removeMany hepsi _sync() üzerinden
  // geçtiği için tek bir yerden düzeltmek yeterli.
  _sync() {
    recalculateAllGroupCampaigns();
    updateCartUI();
  }
};

// ═══════════════════════════════════════════════════════════════
// ÖZEL DİYALOG SİSTEMİ — alert / confirm / prompt yerine
// Tarayıcının domain adını gösteren kaba diyaloglar kapatıldı.
// ayAlert(msg)          → Promise<void>
// ayConfirm(msg)        → Promise<boolean>
// ayPrompt(msg, defVal, existingNotes) → Promise<string|null>
// ═══════════════════════════════════════════════════════════════
(function() {
  // Animasyon CSS'i (bir kez eklenir)
  if(!document.getElementById('_ay-dlg-css')) {
    const st = document.createElement('style');
    st.id = '_ay-dlg-css';
    st.textContent = `
      @keyframes _ayFadeIn  { from{opacity:0}          to{opacity:1} }
      @keyframes _aySlideUp { from{transform:translateY(16px);opacity:0} to{transform:translateY(0);opacity:1} }
      #_ay-dlg-ov {
        position:fixed;inset:0;z-index:999999;
        background:rgba(28,28,30,.60);
        display:flex;align-items:center;justify-content:center;
        padding:16px;
        backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);
        animation:_ayFadeIn .14s ease;
      }
      #_ay-dlg-box {
        background:#fff;border-radius:18px;
        padding:28px 24px 20px;max-width:360px;width:100%;
        box-shadow:0 24px 64px rgba(0,0,0,.22),0 0 0 1px rgba(0,0,0,.05);
        font-family:'DM Sans',system-ui,sans-serif;
        animation:_aySlideUp .18s cubic-bezier(.22,1,.36,1);
      }
      ._ay-icon { font-size:2rem;text-align:center;margin-bottom:10px; }
      ._ay-msg  { font-size:.90rem;color:#1C1C1E;line-height:1.55;text-align:center;font-weight:500;margin-bottom:18px;white-space:pre-wrap; }
      ._ay-notes {
        background:#f5f3ff;border:1px solid #ddd6fe;border-radius:10px;
        padding:10px 12px;font-size:.75rem;color:#4c1d95;
        line-height:1.5;margin-bottom:14px;white-space:pre-wrap;max-height:120px;overflow-y:auto;
      }
      ._ay-input {
        width:100%;padding:11px 13px;border:1.5px solid #DDE1EA;
        border-radius:10px;font-family:inherit;font-size:.88rem;
        color:#1C1C1E;outline:none;resize:vertical;min-height:72px;
        box-sizing:border-box;margin-bottom:14px;transition:border-color .12s;
      }
      ._ay-input:focus { border-color:#D01F2E; }
      ._ay-btns { display:flex;gap:8px; }
      ._ay-btn  {
        flex:1;padding:12px;border:none;border-radius:11px;
        font-family:inherit;font-weight:700;font-size:.86rem;cursor:pointer;
        transition:filter .10s,transform .08s;
      }
      ._ay-btn:active { transform:scale(.95); }
      ._ay-btn-ok     { background:#1C1C1E;color:#fff; }
      ._ay-btn-ok:hover { filter:brightness(1.15); }
      ._ay-btn-danger { background:#D01F2E;color:#fff; }
      ._ay-btn-danger:hover { filter:brightness(1.12); }
      ._ay-btn-cancel { background:#F0F1F4;color:#52525B; }
      ._ay-btn-cancel:hover { filter:brightness(.95); }
    `;
    document.head.appendChild(st);
  }

  function _build(type, msg, defVal, existingNotes) {
    return new Promise(resolve => {
      // Önceki varsa kaldır
      document.getElementById('_ay-dlg-ov')?.remove();

      const ov = document.createElement('div');
      ov.id = '_ay-dlg-ov';

      const box = document.createElement('div');
      box.id = '_ay-dlg-box';

      // İkon
      const iconMap = { alert:'ℹ️', confirm:'⚠️', danger:'🗑️', prompt:'✏️' };
      const emo = document.createElement('div');
      emo.className = '_ay-icon';
      emo.textContent = iconMap[type] || 'ℹ️';
      box.appendChild(emo);

      // Mesaj
      const msgEl = document.createElement('div');
      msgEl.className = '_ay-msg';
      msgEl.textContent = msg;
      box.appendChild(msgEl);

      // Mevcut notlar (sadece prompt'ta)
      if(type === 'prompt' && existingNotes) {
        const notesEl = document.createElement('div');
        notesEl.className = '_ay-notes';
        notesEl.textContent = existingNotes;
        box.appendChild(notesEl);
      }

      // Input (sadece prompt)
      let input = null;
      if(type === 'prompt') {
        input = document.createElement('textarea');
        input.className = '_ay-input';
        input.value = defVal || '';
        input.placeholder = 'Buraya yazın…';
        box.appendChild(input);
      }

      // Butonlar
      const btns = document.createElement('div');
      btns.className = '_ay-btns';

      const close = val => { ov.remove(); resolve(val); };

      if(type === 'alert') {
        const ok = document.createElement('button');
        ok.className = '_ay-btn _ay-btn-ok';
        ok.textContent = 'Tamam';
        ok.onclick = () => close(true);
        btns.appendChild(ok);
      } else if(type === 'confirm' || type === 'danger') {
        const cancel = document.createElement('button');
        cancel.className = '_ay-btn _ay-btn-cancel';
        cancel.textContent = 'Vazgeç';
        cancel.onclick = () => close(false);
        const ok = document.createElement('button');
        ok.className = type === 'danger' ? '_ay-btn _ay-btn-danger' : '_ay-btn _ay-btn-ok';
        ok.textContent = type === 'danger' ? 'Sil' : 'Onayla';
        ok.onclick = () => close(true);
        btns.appendChild(cancel);
        btns.appendChild(ok);
      } else if(type === 'prompt') {
        const cancel = document.createElement('button');
        cancel.className = '_ay-btn _ay-btn-cancel';
        cancel.textContent = 'İptal';
        cancel.onclick = () => close(null);
        const ok = document.createElement('button');
        ok.className = '_ay-btn _ay-btn-ok';
        ok.textContent = 'Kaydet';
        ok.onclick = () => {
          const v = input.value.trim();
          close(v || null);
        };
        // Enter ile kaydet (Shift+Enter yeni satır)
        input.addEventListener('keydown', e => {
          if(e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ok.click(); }
        });
        btns.appendChild(cancel);
        btns.appendChild(ok);
      }

      box.appendChild(btns);
      ov.appendChild(box);
      document.body.appendChild(ov);

      // ESC ile kapat
      const esc = e => {
        if(e.key === 'Escape') {
          ov.remove();
          resolve(type === 'prompt' ? null : false);
          document.removeEventListener('keydown', esc);
        }
      };
      document.addEventListener('keydown', esc);

      // Overlay dışına tıklayınca kapat (sadece alert)
      if(type === 'alert') {
        ov.addEventListener('click', e => { if(e.target === ov) close(true); });
      }

      // Odaklan
      if(input) setTimeout(() => input.focus(), 60);
      else setTimeout(() => box.querySelector('._ay-btn-ok,._ay-btn-danger')?.focus(), 60);
    });
  }

  window.ayAlert   = msg              => _build('alert',   msg, '', '');
  window.ayConfirm = msg              => _build('confirm', msg, '', '');
  window.ayDanger  = msg              => _build('danger',  msg, '', '');
  window.ayPrompt  = (msg, def, notes)=> _build('prompt',  msg, def, notes||'');
})();


document.addEventListener('click', e => {
  if (e.target.closest('.haptic-btn,.add-btn,.remove-btn,.btn-login,.cart-trigger'))
    haptic();
}, { passive:true });

// ─── DOM HAZIR ──────────────────────────────────────────────────

// ─── EventBus Dinleyicileri ──────────────────────────────────────
EventBus.on(EV.CART_UPDATED, ({ basket }) => {
  // Sepet değişince: Özet sekmesi açıksa sepet analizini güncelle
  const adminOpen   = document.getElementById('admin-modal')?.classList.contains('open');
  const activeTab   = document.querySelector('.admin-tab.active')?.dataset?.tab;
  if (adminOpen && activeTab === 'overview') {
    const konteyner = document.getElementById('analiz-konteynir');
    if (konteyner) _renderSepetAnalizHeatmap();
  }
});

EventBus.on(EV.CART_CLEARED, () => {
  const adminOpen = document.getElementById('admin-modal')?.classList.contains('open');
  const activeTab  = document.querySelector('.admin-tab.active')?.dataset?.tab;
  if (adminOpen && activeTab === 'sepetler') renderSepetDetay();
});

EventBus.on(EV.PROPOSAL_CHANGED, () => {
  updateProposalBadge();
  const adminOpen = document.getElementById('admin-modal')?.classList.contains('open');
  const activeTab  = document.querySelector('.admin-tab.active')?.dataset?.tab;
  if (adminOpen && activeTab === 'overview') renderAdminPanel();
});

document.addEventListener('DOMContentLoaded', () => {
  // ── Camp ara butonları — event delegation ──────────────────
  document.addEventListener('click', function(e) {
    const btn = e.target.closest('.camp-ara-btn');
    if (!btn) return;
    e.stopPropagation();
    const grup       = btn.dataset.grup      || '';
    const esik       = parseInt(btn.dataset.esik || '2');
    const excludeRol = btn.dataset.excludeRol || '';
    if (!grup) return;
    _campAraFilter = { grup, esik, excludeRol };
    // Haptic + sepeti kapat
    if (typeof haptic === 'function') haptic(30);
    const cm = document.getElementById('cart-modal');
    if (cm) { cm.classList.remove('open'); cm.style.display='none'; }
    if (typeof switchMainTab==='function') {
      // Arama kutusunu TEMİZLE — grup kodu yazmak text-search'ü de tetikler
      // ve kampanya grup adı ürün modeliyle eşleşmeyince liste boşalır.
      const s = document.getElementById('search');
      if (s) s.value = '';
      switchMainTab('urunler');
      setTimeout(function(){ if(typeof filterData==='function') filterData(); }, 60);
    } else {
      if (typeof _aktifMainTab!=='undefined') _aktifMainTab='urunler';
      const tu=document.getElementById('tab-urunler'), tt=document.getElementById('tab-trend');
      if(tu) tu.style.display='block'; if(tt) tt.style.display='none';
      setTimeout(function(){
        const s=document.getElementById('search'); if(s) s.value='';
        if(typeof filterData==='function') filterData();
      }, 60);
    }
  });


  const passInput = document.getElementById('pass-input');
  if (passInput) passInput.addEventListener('keydown', e => {
    if (e.key==='Enter') checkAuth();
  });
  if (currentUser) {
    showApp();
    loadData();
  }
  
  // [DÜZELTME-3] Tek birleşik visibilitychange handler — çakışma önlendi.
  // hidden  → session datasını localStorage'a yaz + buluta kaydet (sepet doluysa)
  // visible → throttle (30 sn) ile fetchLiveBasket (guard: sadece sepet boşsa yükler)
  document.addEventListener('visibilitychange', async () => {
    try {
      if (document.visibilityState === 'hidden') {
        // Kaçış koruma yazımı
        if (basket.length > 0) {
          localStorage.setItem('_sd', JSON.stringify({
            searches:       _sessionData.searches       || [],
            revealedPrices: _sessionData.revealedPrices || [],
            startTime:      _sessionData.startTime
          }));
          saveBasket();
        }

      } else if (document.visibilityState === 'visible' && currentUser && _db) {
        const simdi = Date.now();
        if (simdi - _sonGorunurlukKontrol < 15000) {
          console.log('⏸️ Visibility throttle: 15 saniye geçmedi, atlanıyor.');
          return;
        }
        _sonGorunurlukKontrol = simdi;
        console.log('🔄 Sayfa görünür oldu, sepet kontrol ediliyor...');
        await fetchLiveBasket();
      }
    } catch (err) {
      console.warn('Visibility kontrolü hatası:', err);
    }
  });
});

function updateProposalBadge() {
  const myProps = isAdmin() ? proposals : proposals.filter(p => p.user === (currentUser?.Email || ''));
  const waiting = myProps.filter(p => p.durum === 'bekliyor').length;
  const badge = document.getElementById('prop-badge');
  if (badge) {
    badge.style.display = waiting > 0 ? 'flex' : 'none';
    badge.textContent = waiting;
  }
}
// ═══ ÖDEME ÖZETİ — TEK KAYNAK (Rev 11.3) ════════════════════════
// abakusSelection / teklif.abakus şekilleri: null (nakit) · {type:'proje', projeLabel, nakit} · kart/taksit {kart|label, zincir, taksit, tahsilat, aylik}
// WhatsApp, teklif yeniden gönderme, PDF alanları ve Excel hep bu fonksiyondan beslenir; proje fiyatı
// (taksit/kart alanı yok) artık "undefined Taksit" üretmez.
//  tip: 'nakit' | 'proje' | 'tek_cekim' | 'taksit'
function odemeOzeti(sel, nakitToplam, ek) {   // ek (V11.63): { sekil:'EFT'|'Nakit', banka:{ad,iban} } — yalnız satış/teklif oluştururken verilir
  const nakit = Number(nakitToplam) || 0;
  if (!sel && ek && tahsilatTemiz(ek.tahsilatlar).length) {   // V11.88: tamamı tahsilat satırlarıyla ödenen satış (Nakit / EFT / Teslimde)
    const th = tahsilatTemiz(ek.tahsilatlar), tipler = [...new Set(th.map(r => r.tip))], tek = tipler.length === 1 ? tipler[0] : 'Karma';
    return { tip: 'nakit', kartAdi: '', taksit: 0, aylik: nakit, toplam: nakit, projeLabel: '', musteriEtiket: tek === 'Karma' ? 'Nakit / EFT' : (tek === 'Teslimde' ? 'Teslimde nakit' : tek), sekil: tek === 'EFT' ? 'EFT' : 'Nakit',
      pesin: 0, pesinSekli: '', kartToplam: 0, tahsilatlar: th, banka: ek.banka || null };
  }
  if (!sel) {   // V11.64: Nakit/EFT'de peşin + kalan karması: ek.pesin/pesinSekli peşin parça, ek.sekil kalan parçanın şekli
    const eft = !!ek && ek.sekil === 'EFT', pes = Math.max(0, Math.min(Number(ek && ek.pesin) || 0, nakit - 1)), pesEft = pes > 0 && ek.pesinSekli === 'EFT';
    return { tip: 'nakit', kartAdi: '', taksit: 0, aylik: nakit, toplam: nakit, projeLabel: '', musteriEtiket: pes > 0 ? 'Nakit / EFT' : (eft ? 'EFT' : 'Nakit'), sekil: eft ? 'EFT' : 'Nakit',
      pesin: pes, pesinSekli: pes > 0 ? (ek.pesinSekli || 'Nakit') : '', kartToplam: 0, banka: (eft || pesEft) && ek.banka ? ek.banka : null };
  }
  if (sel.type === 'proje') {
    const toplam = Number(sel.nakit) || nakit;
    return { tip: 'proje', kartAdi: sel.projeLabel || '', taksit: 0, aylik: toplam, toplam, projeLabel: sel.projeLabel || '', musteriEtiket: 'Kartlı Ödeme' };
  }
  const taksit = Math.max(1, Number(sel.taksit) || 1);
  const toplam = Number(sel.tahsilat) || nakit;              // genel toplam (peşin varsa peşin + kart)
  const pesin = Math.max(0, Number(sel.pesin) || 0);
  const kartToplam = Number(sel.kartTutar) || (toplam - pesin);
  const aylik = Number(sel.aylik) || (taksit > 1 ? Math.ceil(kartToplam / taksit) : kartToplam);
  const kartAdi = sel.kart || sel.label || '';
  const th = tahsilatTemiz(sel.tahsilatlar).length ? tahsilatTemiz(sel.tahsilatlar) : tahsilatTemiz(ek && ek.tahsilatlar);
  return { tip: taksit > 1 ? 'taksit' : 'tek_cekim', kartAdi, taksit, aylik, toplam, pesin, pesinSekli: pesin > 0 ? (sel.pesinSekli || 'Nakit') : '', kartToplam, projeLabel: '', ...(sel.elleDestek ? { elleDestek: sel.elleDestek } : {}), musteriEtiket: kartAdi || 'Kartlı Ödeme', banka: (pesin > 0 && ((sel.pesinSekli || '') === 'EFT' || th.some(r => r.tip === 'EFT'))) ? (sel.banka || (ek && ek.banka) || null) : null, ...(th.length ? { tahsilatlar: th } : {}) };
}
// Sevkiyat / satış kaydına yazılan yapılandırılmış fiyat bloğu (yalnızca personel görür; müşteri çıktılarında vade farkı gösterilmez)
function fiyatBlokOlustur(sepet, sel, ctx) {
  const sayi = v => Math.round((Number(v) || 0) * 100) / 100;
  const kalemler = (sepet || []).map(u => {
    const proje = u._projeNakit !== undefined, liste = sayi(u.nakit || u.fiyat || 0);
    // V12.4: satırın fiyatı elle çekilmişse (_nakitOverride) net buna göre; ÖNCEKİ sürümlerde satır eski liste fiyatında kalıyordu (toplam doğru, satır yanlış)
    const ov = !proje && u._nakitOverride !== undefined && sayi(u._nakitOverride) !== liste ? sayi(u._nakitOverride) : null;
    const net = proje ? sayi(u._projeNakit) : Math.max(0, (ov != null ? ov : liste) - sayi(u.itemDisc || 0));
    const cp = u.campPills || u.kampanyalar || [];
    const kamp = (Array.isArray(cp) ? cp.filter(c => c.sel && !c.pending).map(c => c.label || c.etiket || c.ad).filter(Boolean) : []);
    if (proje) kamp.unshift((u._projeGrup ? String(u._projeGrup).replace(/\s+[\d.,[\]\s]+.*$/, '').trim() : 'Proje Fiyatı') + '❖');   // V11.90: ikon sonda
    return { urun: String(u.urun || ''), kod: String(u.kod || ''), adet: Number(u.adet) || 1, liste, indirim: Math.max(0, sayi(liste - net)), net, kampanya: kamp.join(' · '), ...(ov != null ? { elleFiyat: sayi(liste - ov) } : {}), ...(proje && ctx.dis && ctx.dis.liste && ctx.dis.liste.length ? { dis: true } : {}) };
  });
  // V12.9: kampanya indirimi satırlara LİSTE FİYATI ORANINDA paylaşılır (yalnız sıralama bozulmuşsa: pahalı ürün ucuzdan düşük net kalmışsa). Toplam değişmez; elle indirim/proje/elle fiyat satırlarına dokunulmaz.
  try {
    const gi = [], camp = i => Math.min(Math.max(0, Number(sepet[i]._campDisc) || 0), kalemler[i].indirim);
    (sepet || []).forEach((u, i) => { if (u._projeNakit === undefined && !u._sigorta && !u._hizmet && u._nakitOverride === undefined && kalemler[i] && camp(i) > 0) gi.push(i); });   // yalnız kampanyaya katılan satırlar
    const C = sayi(gi.reduce((a, i) => a + camp(i), 0)), LT = gi.reduce((a, i) => a + kalemler[i].liste, 0);
    const bozuk = gi.some(i => gi.some(j => kalemler[i].liste > kalemler[j].liste && kalemler[i].net < kalemler[j].net));
    if (gi.length >= 2 && C > 0 && LT > 0 && bozuk) {
      let dag = 0; const yeniC = gi.map((i, k) => { const p = k === gi.length - 1 ? sayi(C - dag) : sayi(C * kalemler[i].liste / LT); dag = sayi(dag + p); return p; });
      const ok = gi.every((i, k) => yeniC[k] >= 0 && sayi(kalemler[i].indirim - camp(i) + yeniC[k]) <= kalemler[i].liste);
      if (ok) gi.forEach((i, k) => { const man = sayi(kalemler[i].indirim - camp(i)); kalemler[i].indirim = sayi(man + yeniC[k]); kalemler[i].net = sayi(kalemler[i].liste - kalemler[i].indirim); });
    }
  } catch (_e) { /* dağıtım düzeltmesi başarısız olursa kayıt eski haliyle yazılır */ }
  const o = odemeOzeti(sel, ctx.netNakit, ctx.ek);
  const toplam = sayi(o.toplam);
  const dh = ctx.dis && ctx.dis.liste && ctx.dis.liste.length ? ctx.dis : null;   // V11.69: dış ödeme (firmaya) — kayıtta ayrı tutulur
  // V11.97: kampanya indirimi (⌗/⎇/❖ — sistem) ≠ personelin elle verdiği (satır indirimi, alt indirim, pazarlık)
  const _kampInd = sayi((sepet || []).reduce((a, u) => a + (u._projeNakit !== undefined ? Math.max(0, (Number(u.nakit || u.fiyat) || 0) - (Number(u._projeNakit) || 0)) : Math.max(0, Number(u._campDisc) || 0)), 0));
  const _elleKalem = sayi((sepet || []).reduce((a, u) => a + (u._projeNakit !== undefined ? 0 : Math.max(0, (Number(u.itemDisc) || 0) - (Number(u._campDisc) || 0))), 0));
  const _efTop = sayi(kalemler.reduce((s, k) => s + (k.elleFiyat || 0), 0)), _efPoz = sayi(kalemler.reduce((s, k) => s + Math.max(0, k.elleFiyat || 0), 0));   // V12.4: elle fiyat çekme (negatif = fiyat artırma)
  const _altInd = Math.max(0, sayi((ctx.toplamIndirim || 0) - (kalemler.reduce((s, k) => s + k.indirim, 0) - _efPoz)));
  return {
    kampanyaIndirim: _kampInd, personelInisiyatifiIndirim: sayi(_elleKalem + _efPoz + _altInd + Math.max(0, sayi(ctx.ekIndirim))), ...(_efTop !== 0 ? { elleFiyatFarki: _efTop } : {}),
    ...(dh ? { dis: dh.liste.map(d => ({ tur: d.tur, ad: d.ad, urun: d.urun || '', tutar: sayi(d.tutar), ...(Number(d.komOran) > 0 ? { nakit: sayi(d.nakit != null ? d.nakit : d.tutar), komOran: Number(d.komOran), kart: String(d.kart || ''), ...(Number(d.taksit) > 0 ? { taksit: Number(d.taksit) } : {}) } : {}), magazaCeker: !!d.magazaCeker, mahsup: 'bekliyor' })), disToplam: sayi(dh.disToplam), magazaTutar: sayi(dh.magaza) } : {}),
    kalemler, listeToplam: sayi(kalemler.reduce((s, k) => s + k.liste, 0)),
    urunIndirim: sayi(kalemler.reduce((s, k) => s + k.indirim, 0)), altIndirim: _altInd,
    pazarlik: sayi(ctx.ekIndirim), pazarlikNotu: String(ctx.pazarlikNotu || ''),
    netNakit: sayi(ctx.netNakit), vadeFarki: Math.max(0, sayi(toplam - ctx.netNakit)),
    odeme: { tip: o.tip, kart: String(o.kartAdi || ''), taksit: o.taksit || 0, aylik: sayi(o.aylik), pesin: sayi(o.pesin || 0), pesinSekli: o.pesinSekli || '', kartTutar: o.tip === 'nakit' ? 0 : sayi(o.kartToplam || (o.pesin > 0 ? toplam - o.pesin : toplam)), zincir: String((sel && sel.zincir) || ''), toplam, etiket: String(ctx.odemeMetni || ''),
      sekil: o.tip === 'nakit' ? (o.sekil || 'Nakit') : '', banka: o.banka ? { ad: String(o.banka.ad || ''), iban: String(o.banka.iban || '') } : null,   // V11.63: EFT hesabı kayda ADI + IBAN olarak yazılır
      ...(tahsilatTemiz(o.tahsilatlar).length ? { tahsilatlar: tahsilatTemiz(o.tahsilatlar) } : {}) }   // V11.88: Nakit/EFT/Teslimde satırları tek tek
  };
}
// Peşin etiketi: “Peşin (Nakit)”, “Peşin (EFT)”, “Teslimde nakit”
// ═══ V11.88 TAHSİLAT ÇIKTI YARDIMCILARI ═══
// V11.88: TAHSİLAT SATIRLARI — [{tip:'Nakit'|'EFT'|'Teslimde', tutar, gerekce, banka:{ad,iban}}]; tek temizleme noktası (kayda yalnız bu alanlar yazılır)
function tahsilatTemiz(l) {
  return (Array.isArray(l) ? l : []).filter(r => r && ['Nakit', 'EFT', 'Teslimde'].includes(r.tip) && Number(r.tutar) > 0).map(r => ({
    tip: r.tip, tutar: Math.round(Number(r.tutar) * 100) / 100, gerekce: String(r.gerekce || '').slice(0, 60),
    ...(r.banka && r.banka.ad ? { banka: { ad: String(r.banka.ad), iban: String(r.banka.iban || '') } } : {}) }));
}
// Müşteriye gösterilecek tek satır: 'Nakit · Ön ödeme', 'EFT (VakıfBank)', 'Teslimde nakit'
// V12.19: Satış Yöntemi — "Kart / POS / Tutar / Taksit" (örn. Bankkart / Vestel / 36.750 ₺ / 7 Taksit)
const KREDI_DESTEK_TOLERANS = 150;   // V12.28: elle destek düzeltmesinde şirkete maliyet bu tutarı aşarsa kayıt 'Sorunlu satışlar'a düşer
const kartMetni = sel => [sel.krediDestek != null ? String(sel.label || '').trim() : String(sel.kart || sel.label || '').trim(), sel.krediDestek != null ? '' : String(sel.zincir || '').trim(), fmt(Number(sel.kartTutar) > 0 ? sel.kartTutar : sel.tahsilat),
  (() => { const pl = String(sel.krediPlan || '').match(/^(\d+)E(\d+)T$/); return pl ? pl[1] + ' Ay Ertele · ' + pl[2] + ' Taksit' : (Number(sel.taksit) > 1 ? sel.taksit + ' Taksit' : 'Tek Çekim'); })()].filter(Boolean).join(' / ');
const pesinMetin = sel => !(sel && Number(sel.pesin) > 0) ? '' : (tahsilatTemiz(sel.tahsilatlar).length ? tahsilatTemiz(sel.tahsilatlar).map(r => tahsilatEtiket(r) + ' ' + fmt(r.tutar)).join(' + ') : pesinEtiket(sel.pesinSekli) + ' ' + fmt(sel.pesin)) + ' + ';
const tahsilatEtiket = r => (r.tip === 'Teslimde' ? 'Teslimde nakit' : r.tip === 'EFT' ? 'EFT' + (r.banka && r.banka.ad ? ' (' + r.banka.ad + ')' : '') : 'Nakit') + (r.gerekce ? ' · ' + r.gerekce : '');
// V11.88: PDF / sözleşme — tahsilat satırları (Nakit · EFT · Teslimde) tablo satırı olarak; satırlar yoksa '' (eski tek 'Peşin' satırı kullanılır)
const _pdfTahSatirlari = (data, esc) => tahsilatTemiz(data && data.tahsilatlar).map(r =>
  '<tr><td class="rl">' + esc((r.tip === 'Teslimde' ? 'Teslimde Nakit' : r.tip === 'EFT' ? 'EFT' + (r.banka && r.banka.ad ? ' (' + r.banka.ad + ')' : '') : 'Nakit') + (r.gerekce ? ' · ' + r.gerekce : '')) + '</td><td class="rr"><span class="badge-nakit">💵 ' + fmt(r.tutar) + '</span></td></tr>').join('');
// ═══ /V11.88 ═══
const pesinEtiket = s => s === 'Teslimde' ? 'Teslimde nakit' : (s === 'Karma' ? 'Peşin tahsilat' : 'Peşin (' + (s || 'Nakit') + ')');
// PDF verisine peşin / tahsilat alanları (V11.64 peşin; V11.88 tahsilat satırları)
const pdfPesin = (sel, ek) => (sel && sel.type !== 'proje' && Number(sel.pesin) > 0)
  ? { pesin: Number(sel.pesin), pesinSekli: sel.pesinSekli || 'Nakit', kartTutar: Number(sel.kartTutar) || (Number(sel.tahsilat) - Number(sel.pesin)), ...(tahsilatTemiz(sel.tahsilatlar).length ? { tahsilatlar: tahsilatTemiz(sel.tahsilatlar) } : {}) }
  : (!sel && ek && tahsilatTemiz(ek.tahsilatlar).length ? { tahsilatlar: tahsilatTemiz(ek.tahsilatlar), kalanSekil: '', kartTutar: 0 }
  : (!sel && ek && Number(ek.pesin) > 0 ? { pesin: Number(ek.pesin), pesinSekli: ek.pesinSekli || 'Nakit', kalanSekil: ek.sekil === 'EFT' ? 'EFT' : 'Nakit', kartTutar: 0 } : {}));   // V11.64: nakit karması
// WhatsApp ödeme bloğu (mono=true: kart adı ` ` içinde)
const _ibanBicimWa = x => String(x || '').replace(/\s+/g, '').toUpperCase().replace(/(.{4})/g, '$1 ').trim();
const bankaWaSatir = o => o && o.banka && o.banka.ad ? '\n_Hesap: ' + o.banka.ad + (o.banka.iban ? '_\n_IBAN: ' + _ibanBicimWa(o.banka.iban) : '') + '_' : '';   // V11.63: EFT'de hesap bilgisi
function odemeWaBlok(o, mono) {
  const et = mono ? '`' + o.musteriEtiket + '`' : o.musteriEtiket;
  if (o.tahsilatlar && o.tahsilatlar.length) {   // V11.88: tahsilat satırları tek tek (komisyon / pazarlık / artış yazılmaz)
    const sat = o.tahsilatlar.map(r => '* ' + tahsilatEtiket(r) + ' *' + fmtK(r.tutar) + '*').join('\n') + '\n';
    const bk = o.tahsilatlar.some(r => r.tip === 'EFT') ? bankaWaSatir(o) : '';
    if (o.tip === 'nakit') return sat + '*Toplam* ' + fmtK(o.toplam) + bk;
    if (o.tip === 'tek_cekim') return sat + '* ' + et + '\n*' + fmtK(o.kartToplam) + '* Tek Çekim\n*Toplam* ' + fmtK(o.toplam) + bk;
    return sat + '* ' + et + '\n*' + fmtK(o.aylik) + '* x ' + o.taksit + ' Taksit' + sonTaksitNotu(o.aylik, o.kartToplam || o.toplam, o.taksit) + '\n*Toplam* ' + fmtK(o.toplam) + bk;
  }
  if (o.tip === 'nakit' && o.pesin > 0) return '* ' + pesinEtiket(o.pesinSekli) + ' *' + fmt(o.pesin) + '*\n* Kalan (' + (o.sekil === 'EFT' ? 'EFT' : 'Nakit') + ') *' + fmt(o.toplam - o.pesin) + '*\n*Toplam* ' + fmtK(o.toplam) + bankaWaSatir(o);
  if (o.tip === 'nakit') return '* ' + (o.sekil === 'EFT' ? 'EFT' : 'Nakit') + '\n*Toplam* ' + fmtK(o.toplam) + bankaWaSatir(o);
  if (o.tip === 'proje') return '* Kartlı Ödeme\n*Toplam* ' + fmtK(o.toplam);
  const pes = o.pesin > 0 ? '* ' + pesinEtiket(o.pesinSekli) + ' *' + fmt(o.pesin) + '*' + bankaWaSatir(o) + '\n' : '';
  if (o.tip === 'tek_cekim') return pes + '* ' + et + '\n*' + fmtK(o.pesin > 0 ? o.kartToplam : o.toplam) + '* Tek Çekim' + (o.pesin > 0 ? '\n*Toplam* ' + fmtK(o.toplam) : '');
  return pes + '* ' + et + '\n*' + fmtK(o.aylik) + '* x ' + o.taksit + ' Taksit' + sonTaksitNotu(o.aylik, o.kartToplam || o.toplam, o.taksit) + '\n*Toplam* ' + fmtK(o.toplam);
}

// ─── TEKLİFİ WHATSAPP İLE YENİDEN GÖNDER ─────────────────────────
function resendProposalWa(id) {
  haptic(18);
  const p = proposals.find(pr => pr.id === id);
  if (!p) return;

  // Geçerlilik tarihi: teklifteki sureBitis varsa onu kullan, yoksa +3 gün
  const expDateObj = p.sureBitis
    ? new Date(p.sureBitis)
    : (() => { const d = new Date(); d.setDate(d.getDate() + 3); return d; })();
  const expDate = String(expDateObj.getDate()).padStart(2, '0') + '.' +
                  String(expDateObj.getMonth() + 1).padStart(2, '0') + '.' +
                  String(expDateObj.getFullYear()).slice(-2);

  const urunList = (p.urunler || []).map(i => '  - ' + i.urun).join('\n');

  const pTotalItemDisc = (p.urunler || []).reduce((s, u) => s + (u.itemDisc || 0), 0);
  const pAltIndirim    = p.indirim || 0;
  const pEkIndirim     = Number(p.ekIndirim || 0);  // pazarlık indirimi
  const pToplamIndirim = pTotalItemDisc + pAltIndirim;

  let indirimMetni = '';
  if (pEkIndirim < 0) {   // V11.81: artış müşteriye ayrı satır olarak yazılmaz; yalnız kalan net indirim
    if (pToplamIndirim + pEkIndirim > 0) indirimMetni = '\n_Toplam İndirim -' + fmt(pToplamIndirim + pEkIndirim) + '_';
  } else if (pToplamIndirim > 0 || pEkIndirim > 0) {
    indirimMetni = '\n_İndirimler -' + fmt(pToplamIndirim)
      + (pEkIndirim > 0 ? ' + Pazarlık -' + fmt(pEkIndirim) : '') + '_';
  }

  // WA'da görünen fiyat = p.nakit (kaydedilen tahsilat — zaten ekIndirim düşülmüş)
  const odemeBlok = odemeWaBlok(odemeOzeti(p.abakus, p.nakit, p.odemeEk), true);

  const kapanisStr = '> Teklifimize konu ürünlerin fiyatlarını değerlendirmelerinize sunar, ihtiyaç duyacağınız her konuda memnuniyetle destek vermeye hazır olduğumuzu belirtir; çalışmalarınızda kolaylıklar dileriz. Teklif geçerlilik *' + expDate + '* tarihidir.';
  const msg = 'Aygün AVM Teklif'
    + '\n*Sn* ' + p.custName
    + '\n*Telefon* ' + p.phone
    + '\n\n`Ürünler`\n' + urunList
    + indirimMetni
    + '\n\n' + odemeBlok
    + (p.not ? '\n\n*Not* ' + p.not : '')
    + '\n\n' + kapanisStr
    + '\n*Saygılarımızla,* ' + (currentUser?.Ad || currentUser?.Email?.split('@')[0] || '');

  window.open('https://wa.me/9' + p.phone + '?text=' + encodeURIComponent(msg), '_blank');
}


// ═══════════════════════════════════════════════════════════════════════════
// 🏛️  TEKLİF DURUM MAKİNESİ  (State Machine)
// ═══════════════════════════════════════════════════════════════════════════
// Geçerli geçişler — hatalı geçişler sessizce engellenir
const PROP_TRANSITIONS = {
  bekliyor:   ['satisDondu', 'iptal', 'sureDoldu'],
  sureDoldu:  ['iptal'],           // süresi dolmuş teklif sadece iptal edilebilir
  satisDondu: [],                  // terminal — değiştirilemez
  iptal:      [],                  // terminal — değiştirilemez
};

function _propTransitionAllowed(current, next) {
  return (PROP_TRANSITIONS[current] || []).includes(next);
}

// ── İstemci tarafında süre kontrolü (Firebase yazma harcamaz) ──────────────
// Periyodik checkExpiredProposals() setInterval çağrısının yerini alır.
// Render sırasında çağrılır; yalnızca kullanıcı o teklife ilk kez
// dokunduğunda (veya render'da) Firebase'e durumu yazar.
function isExpired(p) {
  return p.durum === 'bekliyor' && !!p.sureBitis && new Date(p.sureBitis) < new Date();
}

// Süresi dolmuş tek teklifi Firebase'e (lazy) işaretle
async function _lazyMarkExpired(id) {
  const idx = proposals.findIndex(p => p.id === id);
  if (idx === -1) return;
  const p = proposals[idx];
  if (!isExpired(p)) return;
  if (!_propTransitionAllowed(p.durum, 'sureDoldu')) return;
  proposals[idx].durum      = 'sureDoldu';
  proposals[idx].archivedAt = new Date().toISOString();
  proposals[idx].iptalNedeni = 'Sadece Bilgi Aldı'; // Süresi dolan → bilgi amaçlıydı
  localStorage.setItem('aygun_proposals', JSON.stringify(proposals));
  await fbUpdateProp(id, {
    durum: 'sureDoldu',
    archivedAt: proposals[idx].archivedAt,
    iptalNedeni: 'Sadece Bilgi Aldı',
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// 🧹  JANITOR  — Toplu Temizlik (YALNIZCA Admin, haftada bir)
// ═══════════════════════════════════════════════════════════════════════════
// Her kullanıcı girişinde tetiklemek yerine Admin panelindeki butona ve
// "bu cihazda son 7 gün içinde yapılmadı" koşuluna bağladık.
// Böylece Firestore silme kotası korunur.
const _JANITOR_KEY = 'aygun_janitor_last';
const _JANITOR_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000; // 7 gün

async function runJanitor({ force = false } = {}) {
  if (!currentUser || !_db) return { deleted: 0, skipped: true };
  if (!isAdmin()) return { deleted: 0, skipped: true };

  const lastRun = parseInt(localStorage.getItem(_JANITOR_KEY) || '0', 10);
  const now     = Date.now();
  if (!force && now - lastRun < _JANITOR_INTERVAL_MS) {
    const days = Math.round((now - lastRun) / 86400000);
    return { deleted: 0, skipped: true, msg: `Son temizlik ${days} gün önce yapıldı.` };
  }

  const birAyOnce   = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
  const birHaftaOnce = new Date(now -  7 * 24 * 60 * 60 * 1000).toISOString();
  const silinecekler = proposals.filter(p => {
    if (!p.archivedAt) return false;
    // Satış/İptal → 1 hafta sonra sil; Süre Doldu → 1 ay sonra sil
    if (p.durum === 'satisDondu' || p.durum === 'iptal') return p.archivedAt < birHaftaOnce;
    return p.archivedAt < birAyOnce;
  });

  if (!silinecekler.length) {
    localStorage.setItem(_JANITOR_KEY, String(now));
    return { deleted: 0, skipped: false };
  }

  await Promise.all(silinecekler.map(p => fbDeleteProp(p.id).catch(() => {})));
  proposals = proposals.filter(p => !silinecekler.find(s => s.id === p.id));
  localStorage.setItem('aygun_proposals', JSON.stringify(proposals));
  localStorage.setItem(_JANITOR_KEY, String(now));
  console.log(`🧹 Janitor: ${silinecekler.length} eski teklif silindi.`);
  return { deleted: silinecekler.length, skipped: false };
}

// Admin UI — Janitor butonunu tetikle
async function adminRunJanitor() {
  const res = await runJanitor({ force: true });
  if (res.skipped && res.msg) { await ayAlert(`ℹ️ ${res.msg}`); return; }
  await ayAlert(res.deleted > 0
    ? `🧹 ${res.deleted} eski teklif kalıcı olarak silindi.`
    : '✅ Silinecek eski teklif yok (30 gün sınırı).');
  renderArchivedProposals();
}

// ASAMA-L: 🏁 Kapanış raporu düğmesi — yalnız profilde KapanisYetkili=true olan kullanıcıya, belirlenen saat aralığında (İstanbul) görünür.
function _kapanisBtnGuncelle() {
  const btn = document.getElementById('kapanis-btn'); if (!btn) return;
  let goster = false;
  try {
    if (currentUser && currentUser.KapanisYetkili === true) {
      const bas = Number.isFinite(Number(currentUser.KapanisBas)) && currentUser.KapanisBas !== '' && currentUser.KapanisBas != null ? Number(currentUser.KapanisBas) : 21;
      const bit = Number.isFinite(Number(currentUser.KapanisBit)) && currentUser.KapanisBit !== '' && currentUser.KapanisBit != null ? Number(currentUser.KapanisBit) : 23;
      const saat = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Europe/Istanbul' }));
      goster = saat >= bas && saat < bit;
    }
  } catch (_e) { goster = false; }
  btn.style.display = goster ? 'inline-flex' : 'none';
}
window._kapanisBtnGuncelle = _kapanisBtnGuncelle;
if (!window._kapanisBtnTimer) { window._kapanisBtnTimer = setInterval(() => { try { _kapanisBtnGuncelle(); } catch (_e) { /* yoksay */ } }, 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) { try { _kapanisBtnGuncelle(); } catch (_e) { /* yoksay */ } } }); }

// ── V12.32 İNDİRİM SINIRI ──────────────────────────────────────────────────
// Dönüş: null (kontrol uygulanmadı) | { limit, ind, asim, ... } (denetim kaydı) | false (personel vazgeçti)
function _indirimDurum(sepet, fiyat) {   // → null (kural uygulanmaz) | { L, den }
  const PR = window.Prim; if (!PR || !PR.indirimLimit) return null;
  const ad = (PR.ayar && PR.ayar() && PR.ayar().indirimLimit) || {};
  if (isAdmin() && ad.adminDahil !== true) return null;   // admin muaf (ayarda "Admin de sınıra tabi" açılırsa test edilebilir)
  const kal = (sepet || []).filter(u => u._projeNakit === undefined && !u._sigorta && !u._hizmet).map(u => {
    const liste = Number(u.nakit || u.fiyat || 0) || 0, camp = Math.min(Math.max(0, Number(u._campDisc) || 0), liste);
    return { kod: u.kod, gam: u.gam, urun: u.urun, taban: liste - camp };
  });
  const L = PR.indirimLimit(kal); if (!L.aktif) return null;
  const ind = Math.round(Number(fiyat && fiyat.personelInisiyatifiIndirim) || 0), limit = Math.round(L.limit), asim = Math.max(0, ind - limit);
  return { L, den: { limit, ind, asim, taban: Math.round(L.taban) } };
}
async function _indirimSinirKontrol(sepet, fiyat) {
  const PR = window.Prim; if (!PR || !PR.indirimLimit) return null;
  try { await PR.ayarYukle(false); } catch (_e) { /* önbellek */ }
  const d = _indirimDurum(sepet, fiyat); if (!d) return null;
  if (d.den.asim <= 0) return d.den;
  const k = await _indirimKodSor(d.L, d.den);
  if (!k) return false;
  return { ...d.den, kod: k.kod, kodTutar: k.tutar, onaylayan: k.olusturan || '', gerekce: k.gerekce || '' };
}
// Canlı uyarı: sepette elle fiyat düzeltme, alt indirim veya Abaküs "Anlaşılan tutar" ile sınır aşılırsa ekranda şerit çıkar (satışta yine kod istenir)
function _indirimCanliGuncelle() {
  let sr = document.getElementById('ind-canli');
  try {
    if (document.hidden || !currentUser || !Array.isArray(basket) || !basket.length || !window.Prim) { if (sr) sr.style.display = 'none'; return; }
    if (!window._indirimAyarYuk) { window._indirimAyarYuk = 1; try { window.Prim.ayarYukle(false).catch(() => {}); } catch (_e) { /* yoksay */ } }
    const _dh = disHesap(), ek = abakusSelection ? (abakusSelection.ekIndirim || 0) : (window._nakitEkIndirim || parseFloat(document.getElementById('ab-ek-indirim')?.value || '0') || 0);
    const fb = fiyatBlokOlustur(basket, abakusSelection, { ek: _abOdemeEk(abakusSelection), netNakit: Math.max(0, _dh.magaza - ek), toplamIndirim: _dh.itemDisc + _dh.altIndirim, ekIndirim: ek, pazarlikNotu: '', odemeMetni: '', dis: _dh });
    const d = _indirimDurum(basket, fb);
    if (!d || d.den.asim <= 0) { if (sr) sr.style.display = 'none'; window._indSonAsim = 0; return; }
    const _as = Math.round(d.den.asim);
    if (window._indSonAsim === _as) return;
    window._indSonAsim = _as;
    if (!sr) { sr = document.createElement('div'); sr.id = 'ind-canli'; sr.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top,0px) + 8px);max-width:92vw;z-index:9500;pointer-events:none;background:rgba(43,18,16,.94);color:#fff;border:1px solid #e0554a;border-radius:999px;padding:6px 14px;font-size:.76rem;line-height:1.3;box-shadow:0 4px 14px rgba(0,0,0,.3);white-space:nowrap'; document.body.appendChild(sr); }
    const f = n => Math.round(n).toLocaleString('tr-TR') + ' ₺';
    sr.innerHTML = '🔒 İndirim sınırı aşıldı · aşım <b style="color:#ff8f86">' + f(d.den.asim) + '</b> · onayda kod istenir';
    sr.style.display = 'block';
    clearTimeout(window._indGizle); window._indGizle = setTimeout(() => { const x = document.getElementById('ind-canli'); if (x) x.style.display = 'none'; }, 5000);
  } catch (_e) { if (sr) sr.style.display = 'none'; }
}
if (!window._indirimCanliTimer) window._indirimCanliTimer = setInterval(_indirimCanliGuncelle, 1200);
function _indirimKodSor(L, den) {
  return new Promise(resolve => {
    const yuzde = L.taban > 0 ? (den.ind / L.taban * 100) : 0, izinli = L.taban > 0 ? (den.limit / L.taban * 100) : 0;
    const f = n => Math.round(n).toLocaleString('tr-TR') + ' ₺';
    const ov = document.createElement('div'); ov.id = 'ind-kod-ov';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:100000;display:flex;align-items:center;justify-content:center;padding:16px';
    ov.innerHTML = '<div style="background:#fff;color:#111;border-radius:18px;padding:18px;max-width:380px;width:100%;max-height:92vh;overflow:auto;font-family:inherit">'
      + '<div style="font-size:1.05rem;font-weight:800;margin-bottom:8px">🔒 İndirim sınırı aşıldı</div>'
      + '<div style="background:#fff4f2;border:1px solid #f3c9c2;border-radius:12px;padding:10px;font-size:.9rem;line-height:1.5">Verdiğiniz indirim: <b>' + f(den.ind) + '</b> (%' + yuzde.toFixed(1).replace('.', ',') + ')<br>İzin verilen: <b>' + f(den.limit) + '</b> (%' + izinli.toFixed(1).replace('.', ',') + ')<br>Aşım: <b style="color:#c0392b">' + f(den.asim) + '</b></div>'
      + '<ol style="margin:12px 0 10px 18px;padding:0;font-size:.88rem;line-height:1.6"><li>Yöneticiye ulaşın (yüz yüze veya telefonla).</li><li>Yönetici <b>Admin → Prim → Ayarlar → Kod üret</b> ile en az <b>' + f(den.asim) + '</b> ek indirim için kod üretir.</li><li>Kodu aşağıya yazın.</li></ol>'
      + '<input id="ind-kod-in" inputmode="numeric" maxlength="6" placeholder="6 haneli kod" style="width:100%;box-sizing:border-box;padding:13px;font-size:1.3rem;letter-spacing:.3em;text-align:center;border:1px solid #ccc;border-radius:12px">'
      + '<div id="ind-kod-hata" style="color:#c0392b;font-size:.84rem;min-height:20px;margin-top:6px"></div>'
      + '<div style="display:flex;gap:8px;margin-top:6px"><button type="button" id="ind-kod-vaz" style="flex:1;padding:12px;border:1px solid #ccc;border-radius:12px;background:#fff">İndirimi düzenle</button><button type="button" id="ind-kod-ok" style="flex:1;padding:12px;border:0;border-radius:12px;background:#1C1C1E;color:#fff;font-weight:700">Kodu doğrula</button></div></div>';
    document.body.appendChild(ov);
    const hata = m => { const e = ov.querySelector('#ind-kod-hata'); if (e) e.textContent = m; };
    const kapat = v => { ov.remove(); resolve(v); };
    ov.querySelector('#ind-kod-vaz').onclick = () => kapat(null);
    const ok = ov.querySelector('#ind-kod-ok');
    ok.onclick = async () => {
      const kod = String(ov.querySelector('#ind-kod-in').value || '').replace(/\D/g, '');
      if (kod.length !== 6) return hata('6 haneli kodu yazın.');
      ok.disabled = true; hata('');
      try {
        const ref = doc(_db, 'indirimKodlari', kod), sn = await getDoc(ref);
        if (!sn.exists()) { ok.disabled = false; return hata('Kod bulunamadı.'); }
        const k = sn.data(), em = String(currentUser?.Email || '').toLowerCase();
        if (k.kullanildi) { ok.disabled = false; return hata('Bu kod daha önce kullanılmış.'); }
        if (Date.now() > Number(k.bitis)) { ok.disabled = false; return hata('Kodun süresi dolmuş. Yeni kod isteyin.'); }
        if (k.personel && String(k.personel).toLowerCase() !== em) { ok.disabled = false; return hata('Bu kod başka bir personel için üretilmiş.'); }
        if (Number(k.tutar) + 1 < den.asim) { ok.disabled = false; return hata('Kod ' + f(k.tutar) + ' ek indirim veriyor; aşım ' + f(den.asim) + '. Yeni kod isteyin veya indirimi azaltın.'); }
        await updateDoc(ref, { kullanildi: true, kullanan: em, kullanimT: Date.now() });
        kapat({ kod, tutar: Number(k.tutar), olusturan: k.olusturan || '', gerekce: k.gerekce || '' });
      } catch (e) { ok.disabled = false; hata('Doğrulanamadı: ' + (e && e.message ? e.message : e)); }
    };
    setTimeout(() => { const i = ov.querySelector('#ind-kod-in'); if (i) i.focus(); }, 50);
  });
}

async function showApp() {
  try { if (window.Magaza) window.Magaza.baslat(); } catch(_e) {}   // V11.23: mağaza/depo seçimi
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('app-content').style.display = 'block';
  const ab = document.getElementById('admin-btn');
  if (ab) ab.style.display = isAdmin() ? 'flex' : 'none';
  try { window._kapanisBtnGuncelle && window._kapanisBtnGuncelle(); } catch (_e) { /* yoksay */ }

  // ── Tab bar butonları ──
  // Admin butonu: sadece admin
  const tabAdminBtn = document.getElementById('tab-btn-admin');
  if (tabAdminBtn) tabAdminBtn.style.display = isAdmin() ? 'flex' : 'none';

  // Sepet: HERKESe görünür
  const tabSepetBtn = document.getElementById('tab-btn-sepet');
  if (tabSepetBtn) tabSepetBtn.style.display = 'flex';

  // Teklifler: HERKESe görünür
  const tabTeklifBtn = document.getElementById('tab-btn-teklifler');
  if (tabTeklifBtn) tabTeklifBtn.style.display = 'flex';

  // Sevkiyat / Talepler: HERKESe görünür (V11.88)
  ['tab-btn-sevkiyat', 'tab-btn-talep'].forEach(i => { const b = document.getElementById(i); if (b) b.style.display = 'flex'; });
  setTimeout(() => ['tab-btn-sevkiyat', 'tab-btn-talep'].forEach(i => { const b = document.getElementById(i); if (b) b.style.display = 'flex'; }), 1500);

  // Stok filtresi: HERKESe görünür
  const tabStokBtn = document.getElementById('tab-btn-stok');
  if (tabStokBtn) {
    tabStokBtn.style.display = 'flex';
    if (isAdmin()) { tabStokBtn.setAttribute('onclick', 'adminKodAc()'); tabStokBtn.title = 'İndirim kodu üret'; const ic2 = tabStokBtn.querySelector('.tab-icon'), lb2 = tabStokBtn.querySelector('.tab-label'); if (ic2) ic2.textContent = '🎟'; if (lb2) lb2.textContent = 'Kod'; }
    else tabStokBtn.id = 'stock-filter-btn';
  }

  // Performansım: sadece satis ve destek rollerine görünür
  const tabMyStatsBtn = document.getElementById('tab-btn-mystats');
  if (tabMyStatsBtn) tabMyStatsBtn.style.display = (isSahaPersonel() || isDestek()) ? 'flex' : 'none';

  // Çıkış: sadece admin DEĞİL kullanıcılar
  const lb = document.getElementById('logout-btn');
  if (lb) lb.style.display = isAdmin() ? 'none' : 'flex';
  updateProposalBadge();
  startFirebaseListeners();
  startDataPolling();
  try { window.Prim && window.Prim.baslat(); } catch (_e) { /* V12 */ }
  // V12.45: otomatik yayın — girişte bir kez değil, açık kaldığı sürece 10 dk'da bir ve uygulamaya dönüşte kontrol edilir (13:30'dan önce girip açık bırakınca hiç tetiklenmiyordu)
  { const _oto = () => { try { if (isAdmin() && window.PrimAdmin && window.PrimAdmin.otoYayin) window.PrimAdmin.otoYayin(); } catch (_e) { /* otomatik yayın */ } };
    setTimeout(_oto, 8000);
    if (!window._otoYayinZamanlayici) { window._otoYayinZamanlayici = setInterval(_oto, 10 * 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(_oto, 3000); }); } }
  setTimeout(renderBugunKarti, 2500); setTimeout(renderBugunKarti, 9000);   // V11.97: personel açılış özeti (veriler gelince tazelenir)
  _initStockFilterBtn();

  // ── Admin temizleme realtime listener ───────────────────────────
  // Admin panelinden sepet temizlendiğinde kullanıcı ekranı açık olsa bile
  // anında yakalanır — fetchLiveBasket'e gerek kalmaz.
  if (!isAdmin() && currentUser?.Email) {
    if (window._adminClearUnsub) window._adminClearUnsub(); // önceki listener'ı kapat
    window._adminClearUnsub = onSnapshot(
      doc(_db, 'live_baskets', currentUser.Email),
      async (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        if (data.cleared !== true) return;
        console.log('🗑️ [Realtime] Admin sepeti temizledi.');
        basket = [];
        _sessionData = { searches:[], revealedPrices:[], blurUrunler:{}, startTime: Date.now() };
        localStorage.removeItem('aygun_basket');
        updateCartUI();
        // Bayrağı sıfırla
        await setDoc(doc(_db, 'live_baskets', currentUser.Email), {
          items: [], cleared: false, ts: new Date()
        }).catch(() => {});
        showToast('Sepetiniz yönetici tarafından temizlendi', 'info');
      },
      (err) => console.warn('Admin clear listener hatası:', err)
    );
  }

  // Placeholder + kayan yazı — motd listener yüklendikten sonra _startMotdTicker çağrılır
  // Başlangıçta statik placeholder'ı hemen set et (listener yavaş gelebilir)
  const searchEl = document.getElementById('search');
  if (searchEl) {
    const ad = currentUser?.Ad || currentUser?.Email?.split('@')[0] || '';
    const gr = _getGreeting();
    searchEl.placeholder = (gr && ad) ? gr + ', ' + ad + ' — Ürün arama' : 'Ürün arama';
  }
  // Motd ticker'ı başlat (mesaj yoksa statik kalır)
  _startMotdTicker();

  // showApp içindeki async işlemleri ayrı try/catch ile sar —
  // herhangi biri hata fırlatırsa checkAuth'daki catch login ekranına döndürmesin.
  try { await fixMissingArchivedAt(); } catch(e) { console.warn('fixMissingArchivedAt:', e.message); }
  try { await fetchLiveBasket(); }     catch(e) { console.warn('fetchLiveBasket:', e.message); }

  // ✅ visibilitychange kodu ARTIK BURADA YOK (DOMContentLoaded içine taşındı)
}

// ─── KAYAN YAZI (MOTD) TICKER ───────────────────────────────────
// Admin panelinden girilen mesajlar search placeholder'ında kayan yazı olarak gösterilir.
// Mesaj yoksa veya kullanıcı arama kutusuna odaklanmışsa statik placeholder gösterilir.

// ─── Modül düzeyinde tek bayrak — closure birikimi önlenir ───────
let _motdTicker   = null; // Placeholder ticker interval
let _tickerPaused    = false;
let _tickerListeners = false; // event listener'lar yalnızca bir kez eklenir

function _startMotdTicker() {
  const searchEl = document.getElementById('search');
  if (!searchEl) return;

  const ad = currentUser?.Ad || currentUser?.Email?.split('@')[0] || '';
  const gr = _getGreeting();
  const staticPlaceholder = (gr && ad) ? gr + ', ' + ad + ' — Ürün arama' : 'Ürün arama';

  searchEl.placeholder = staticPlaceholder;

  // Eski ticker'ı temizle
  if (_motdTicker) { clearInterval(_motdTicker); _motdTicker = null; }

  // Event listener'ları yalnızca bir kez ekle (birikim önlenir)
  if (!_tickerListeners) {
    _tickerListeners = true;
    searchEl.addEventListener('focus', () => { _tickerPaused = true; },  { passive: true });
    searchEl.addEventListener('blur',  () => { _tickerPaused = false; }, { passive: true });
  }

  // Mesaj yoksa sadece statik placeholder
  if (!_motdMessages.length) return;

  const items = [staticPlaceholder, ..._motdMessages.map(m => '📢 ' + m.metin)];
  let idx = 0;

  _motdTicker = setInterval(() => {
    // Kullanıcı yazıyorsa, odaklanmışsa veya değer varsa geç
    if (_tickerPaused || searchEl.value || document.activeElement === searchEl) return;
    idx = (idx + 1) % items.length;
    // Opacity animasyonu KALDIRILDI — iOS Safari'de odak kaybına neden oluyordu
    searchEl.placeholder = items[idx];
  }, 4000);
}

// Admin Motd Kaydet
async function saveMotdMessage(metin, hedef) {
  if (!metin || !metin.trim()) return;
  try {
    await setDoc(doc(_db, 'motd', 'msg_' + Date.now()), {
      metin: metin.trim(),
      hedef: hedef || 'hepsi', // 'hepsi' | email
      aktif: true,
      ts: serverTimestamp(),
      yazan: currentUser?.Email || 'admin'
    });
    showToast('✅ Kayan yazı eklendi', 'success');
  } catch(e) { console.error('saveMotd:', e); ayAlert('Kaydetme hatası: ' + e.message); }
}

async function deleteMotdMessage(id) {
  try {
    await deleteDoc(doc(_db, 'motd', id));
    showToast('🗑 Kayan yazı silindi', 'info');
  } catch(e) { console.error('deleteMotd:', e); }
}

async function toggleMotdMessage(id, aktif) {
  try {
    await updateDoc(doc(_db, 'motd', id), { aktif: !aktif });
  } catch(e) { console.error('toggleMotd:', e); }
}

// Admin paneli motd yönetim render
function renderMotdPanel() {
  const el = document.getElementById('admin-motd-list');
  if (!el) return;

  // Karşılama input'unu mevcut değerle doldur
  const grInput = document.getElementById('greeting-input');
  if (grInput) {
    grInput.value = localStorage.getItem(_GREETING_KEY) || '';
    grInput.placeholder = 'En iyisiniz';
    adminGreetingPreview();
  }

  const allMotd = _motdMessages.concat(
    // aktif=false olanları da göster (sadece admin için)
  );

  // Tüm motd'leri doğrudan snapshot'tan al
  const container = el;
  if (!_motdMessages.length) {
    container.innerHTML = '<div class="admin-empty" style="padding:12px">Henüz kayan yazı yok</div>';
    return;
  }
  container.innerHTML = _motdMessages.map(m => `
    <div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--border)">
      <div style="flex:1;font-size:.76rem;color:var(--text-1)">${m.metin}</div>
      <span style="font-size:.62rem;color:var(--text-3)">${m.hedef === 'hepsi' ? '🌍' : '👤 ' + m.hedef.split('@')[0]}</span>
      <button onclick="deleteMotdMessage('${m.id}')"
        style="background:#fee2e2;border:none;border-radius:6px;padding:3px 8px;font-size:.65rem;color:#dc2626;cursor:pointer">🗑</button>
    </div>`).join('');
}

// ── Admin: Karşılama metni kaydet / önizle ───────────────────────────────────
function adminGreetingPreview() {
  const inp = document.getElementById('greeting-input');
  const prev = document.getElementById('greeting-preview');
  if (!inp || !prev) return;
  const val = inp.value.trim() || 'En iyisiniz';
  const ad  = currentUser?.Ad || currentUser?.Email?.split('@')[0] || 'kullanıcıadı';
  prev.textContent = '👁 Önizleme: "' + val + ', ' + ad + ' — Ürün arama"';
}

async function adminGreetingSave() {
  const inp = document.getElementById('greeting-input');
  if (!inp) return;
  const val = inp.value.trim();

  try {
    // Firestore'a yaz — tüm cihazlar motd listener üzerinden alır
    await setDoc(doc(_db, 'motd', '_greeting'), {
      metin: val,
      ts: new Date(),
      updatedBy: currentUser?.Email || 'admin',
    });
    // Lokal cache de güncelle
    if (val) localStorage.setItem(_GREETING_KEY, val);
    else localStorage.removeItem(_GREETING_KEY);
    // Arama kutusunu hemen güncelle
    _startMotdTicker();
    ayAlert('✅ Karşılama metni tüm cihazlara yayıldı: "' + (val || '(kaldırıldı)') + '"');
  } catch(e) {
    ayAlert('Kaydetme hatası: ' + e.message);
    console.error('adminGreetingSave:', e);
  }
}

function startDataPolling() {
  if (window._dataPollingTimer) clearInterval(window._dataPollingTimer);
  window._dataPollingTimer = setInterval(async () => {
    if (!currentUser || document.hidden) return;   // V11.20: arka plandaki sekme 237 KB dosyayı çekmesin (görününce zaten kontrol ediliyor)
    try {
      // V11.21: cache-buster yok + 'no-cache' → değişmediyse sunucu 304 döner (237 KB inmez); imza aynıysa ayrıştırma da yok
      const resp = await fetch(dataUrl('urunler.json'), { cache: 'no-cache' });
      if (!resp.ok) return;
      const imza = resp.headers.get('etag') || resp.headers.get('last-modified') || '';
      if (imza && imza === window._urunlerImza) return;
      const json = await resp.json();
      if (imza) window._urunlerImza = imza;
      const newV = json.metadata?.v;
      const email = currentUser?.Email || 'guest';
      const seen = JSON.parse(localStorage.getItem(CHANGE_SEEN_KEY + email) || '[]');
      if (newV && !seen.includes(newV)) {
        allProducts = Array.isArray(json.data) ? json.data : (Array.isArray(json) ? json : allProducts);
        window._cachedUrunler = allProducts;
        await new Promise(r => setTimeout(r, 500));
        checkChanges(json);
        filterData();
      }
    } catch (e) { /* polling hatası sessizce geç */ }
  }, 10 * 60 * 1000);
}

// V11.47: tblOranlar'da Tip = "İptal" olan (POS'u kapatılmış) satırlar Abaküs/oran hesabına hiç girmez.
// Excel'de satır silinmez; JSON'da kalır, uygulama yüklerken atlar. Büyük/küçük harf, Türkçe İ/ı ve boşluk fark etmez.
function oranIptalMi(r) {
  const t = String((r && r.Tip) == null ? '' : r.Tip).trim().toLocaleLowerCase('tr-TR').replace(/ı/g, 'i');
  return t.indexOf('iptal') === 0;
}
function oranlariSuz(liste) {
  return Array.isArray(liste) ? liste.filter(r => !oranIptalMi(r)) : [];
}

function safeJSON(text) {
  const cleaned = text
    .replace(/^﻿/, '')
    .trim()
    .replace(/:\s*True\b/g, ': true')
    .replace(/:\s*False\b/g, ': false')
    .replace(/:\s*None\b/g, ': null')
    // ✅ Rev 10.1: Excel push'u bazı sayısal alanları (örn. "Prim") Türkçe
    // ondalık formatta (virgüllü, "4,2") yazabiliyor — geçersiz JSON
    // üretiyor ("Expected double-quoted property name"). Değer konumunda
    // (":" sonrası) virgüllü bir sayı görülürse noktaya çevriliyor. Gerçek
    // düzeltme Excel export script'inde olmalı, bu sadece güvenlik ağı.
    // (\x08 -> \b düzeltmesi de bu sırada yapıldı; önceki halde gerçek bir
    // backspace byte'ı vardı, word-boundary hiçbir zaman eşlesmiyordu.)
    .replace(/:\s*(-?\d+),(\d+)(?=\s*[,}\]])/g, ': $1.$2');
  return JSON.parse(cleaned);
}

// Eksik archivedAt alanı olan eski teklifleri düzelt (localStorage + Firebase)
async function fixMissingArchivedAt() {
  let changed = false;
  const updates = [];

  proposals.forEach(p => {
    if ((p.durum === 'iptal' || p.durum === 'satisDondu' || p.durum === 'sureDoldu') && !p.archivedAt) {
      p.archivedAt = p.ts || new Date().toISOString();
      changed = true;
      updates.push(fbUpdateProp(p.id, { archivedAt: p.archivedAt }));
    }
  });

  if (changed) {
    localStorage.setItem('aygun_proposals', JSON.stringify(proposals));
    await Promise.all(updates);
    console.log('Eski tekliflere archivedAt eklendi ve Firebase senkronize edildi.');
  }
}
// ─── HASH TABANLI GİRİŞ ─────────────────────────────────────────
async function sha256hex(str) {
  const buf  = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
}

// ─── V11.33: KULLANICI PROFİLİ = Firestore kullanicilar/{eposta} ──────────────
const _KY_ROLLER = ['admin', 'destek', 'satis'];
const _KY_MAGAZA = { AVM: 'AVM', CARSI: 'Çarşı' };
const _KY_SEPET  = { NakitFiyat: 'Nakit', CokluFiyat: 'Çoklu fiyat' };
const _kyH = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
// Eski/karışık yazımları ('Çarşı', 'carsi', 'ÇARŞI') tek biçime getirir: 'AVM' | 'CARSI' | ''
function _kyMagazaNorm(v) {
  const t = String(v || '').trim().replace(/İ/g,'I').replace(/ı/g,'i').toUpperCase()
            .replace(/Ç/g,'C').replace(/Ş/g,'S').replace(/Ğ/g,'G').replace(/Ü/g,'U').replace(/Ö/g,'O');
  return t === 'AVM' ? 'AVM' : (t === 'CARSI' ? 'CARSI' : '');
}
function _kyProfil(d, email) {
  const r = _sifresiz({ ...d });
  r.Email = String(r.Email || email || '').toLowerCase().trim();
  r.Rol = String(r.Rol || '').toLowerCase().trim();
  return r;
}
async function _profilOku(email) {
  const snap = await getDoc(doc(_db, 'kullanicilar', email.toLowerCase()));
  return snap.exists() ? _kyProfil(snap.data(), email) : null;
}
function _profilAtil() {   // profil silindi/kapatıldı → oturumu kapat
  localStorage.removeItem('aygun_user'); localStorage.removeItem('aygun_authmode'); localStorage.removeItem('_aygun_device_id');
  currentUser = null;
  signOut(_auth).catch(() => {});
  location.reload();
}
// Kendi profilini tek belge olarak dinler: ilk okuma 1, her değişiklik 1 okuma.
function _profilDinle() {
  if (!currentUser?.Email || !_db) return;
  const em = currentUser.Email.toLowerCase();
  if (window._profilUnsub && window._profilEmail === em) return;
  if (window._profilUnsub) { try { window._profilUnsub(); } catch (_e) { /* yoksay */ } }
  window._profilEmail = em;
  window._profilUnsub = onSnapshot(doc(_db, 'kullanicilar', em), snap => {
    if (!currentUser) return;
    if (!snap.exists() || snap.data().Kilitli === true) { _profilAtil(); return; }
    const taze = _kyProfil(snap.data(), em);
    const yetkiDegisti = ['Rol', 'MagazaTipi', 'SepetTipi'].some(k => String(currentUser[k] || '') !== String(taze[k] || ''));
    currentUser = { ...currentUser, ...taze };
    try { window._kapanisBtnGuncelle && window._kapanisBtnGuncelle(); } catch (_e) { /* yoksay */ }
    const hatirla = !!localStorage.getItem('aygun_user');
    if (hatirla) { try { localStorage.setItem('aygun_user', JSON.stringify(currentUser)); } catch (_e) { /* yoksay */ } }
    if (yetkiDegisti) {
      if (hatirla) { showToast('Yetkiniz güncellendi, yenileniyor…', 'info'); setTimeout(() => location.reload(), 1200); }
      else showToast('Yetkiniz güncellendi. Tam uygulanması için çıkış yapıp tekrar girin.', 'info');
    }
  }, e => console.warn('profil dinleme:', e.code || e.message));
}
// Yönetici: tüm profiller (5 dk önbellek; "Yenile" ile zorlanır). Okuma maliyeti = kullanıcı sayısı.
async function kullanicilariGetir(force) {
  if (!force && window._kullaniciListe && Date.now() - (window._kullaniciListeTs || 0) < 5 * 60 * 1000) return window._kullaniciListe;
  const snap = await getDocs(collection(_db, 'kullanicilar'));
  const liste = snap.docs.map(d => _kyProfil(d.data(), d.id)).sort((a, b) => (a.Ad || a.Email).localeCompare(b.Ad || b.Email, 'tr'));
  window._kullaniciListe = liste; window._kullaniciListeTs = Date.now();
  window._aktifEposta = new Set(liste.filter(u => u.Kilitli !== true).map(u => u.Email)); window._aktifEpostaTs = Date.now();
  return liste;
}

// V11.29 — Yönetici tek seferlik şifre verdiyse (kullanicilar/{eposta}.sifreDegistir) kişi kendi şifresini belirler.
async function _ilkGirisSifre(email) {
  if (!_db || !_auth.currentUser) return;
  const ref = doc(_db, 'kullanicilar', email.toLowerCase());
  const snap = await getDoc(ref);
  if (!snap.exists() || snap.data().sifreDegistir !== true) return;
  await new Promise(resolve => {
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;';
    ov.innerHTML = '<div style="background:#fff;border-radius:16px;padding:20px;max-width:340px;width:100%;font-family:inherit;">'
      + '<div style="font-weight:700;font-size:17px;margin-bottom:6px;">Yeni şifrenizi belirleyin</div>'
      + '<div style="font-size:13px;color:#666;margin-bottom:12px;">İlk giriş şifreniz geçicidir. En az 8 karakterli kendi şifrenizi yazın.</div>'
      + '<input id="_ns1" type="password" placeholder="Yeni şifre" autocomplete="new-password" style="width:100%;box-sizing:border-box;padding:12px;margin-bottom:8px;border:1px solid #ccc;border-radius:10px;font-size:16px;">'
      + '<input id="_ns2" type="password" placeholder="Yeni şifre (tekrar)" autocomplete="new-password" style="width:100%;box-sizing:border-box;padding:12px;margin-bottom:8px;border:1px solid #ccc;border-radius:10px;font-size:16px;">'
      + '<div id="_nse" style="color:#c00;font-size:13px;min-height:18px;"></div>'
      + '<button id="_nsb" style="width:100%;padding:13px;border:0;border-radius:10px;background:#1C1C1E;color:#fff;font-size:16px;font-weight:600;">Kaydet</button></div>';
    document.body.appendChild(ov);
    const e = ov.querySelector('#_nse'), b = ov.querySelector('#_nsb');
    b.onclick = async () => {
      const a = ov.querySelector('#_ns1').value, c = ov.querySelector('#_ns2').value;
      if (a.length < 8) { e.textContent = 'En az 8 karakter olmalı.'; return; }
      if (a !== c)      { e.textContent = 'İki şifre aynı değil.'; return; }
      b.disabled = true; b.textContent = 'Kaydediliyor…';
      try {
        await updatePassword(_auth.currentUser, a);
        await updateDoc(ref, { sifreDegistir: false });
        ov.remove(); resolve();
      } catch(er) {
        b.disabled = false; b.textContent = 'Kaydet';
        e.textContent = er.code === 'auth/requires-recent-login' ? 'Oturum eskidi, çıkıp tekrar girin.' : 'Kaydedilemedi: ' + (er.message || er.code);
      }
    };
  });
}

async function checkAuth() {
  haptic(22);
  const u   = document.getElementById('user-input').value.trim().toLowerCase();
  const p   = document.getElementById('pass-input').value.trim();
  const err = document.getElementById('login-err');
  if (!u||!p) { err.textContent='E-mail ve şifre boş bırakılamaz.'; err.style.display='block'; return; }

  const btn = document.querySelector('.btn-login');
  if(btn) { btn.textContent='Giriş yapılıyor...'; btn.disabled=true; }

  // V11.29: önce Firebase Auth; başarılıysa şifre Auth'ta doğrulanmıştır (profil yine listeden alınır).
  let authOk = false, authCode = '';
  try {
    await setPersistence(_auth, document.getElementById('remember-me').checked ? browserLocalPersistence : browserSessionPersistence);
    await signInWithEmailAndPassword(_auth, u, p);
    authOk = true;
  } catch(ae) { authCode = ae.code || ''; console.warn('Auth girişi başarısız:', authCode || ae.message); }
  // V11.31: eski (şifre listesiyle) giriş kaldırıldı — yalnızca Firebase Auth
  if (!authOk) {
    err.textContent = authCode === 'auth/too-many-requests' ? 'Çok fazla deneme yapıldı. Birkaç dakika sonra tekrar deneyin.'
                    : authCode === 'auth/user-disabled'     ? 'Hesabınız kapatılmış. Yöneticiye başvurun.'
                    : authCode === 'auth/network-request-failed' ? 'İnternet bağlantısı yok. Bağlantıyı kontrol edin.'
                    : 'E-mail veya şifre hatalı!';
    err.style.display = 'block'; haptic(80);
    document.getElementById('pass-input').value = '';
    if (btn) { btn.textContent = 'Giriş Yap →'; btn.disabled = false; }
    return;
  }

  try {
    // V11.33: profil artık Firestore'dan (kullanicilar/{eposta}); kullanicilar.json kullanılmaz
    let user = null;
    try { user = await _profilOku(u); }
    catch(pe) {
      signOut(_auth).catch(()=>{});
      err.textContent='Profil okunamadı: '+(pe.message||pe.code); err.style.display='block';
      if(btn) { btn.textContent='Giriş Yap →'; btn.disabled=false; }
      return;
    }
    if (user && user.Kilitli === true) {
      signOut(_auth).catch(()=>{});
      err.textContent='Hesabınız kapatılmış. Yöneticiye başvurun.'; err.style.display='block'; haptic(80);
      document.getElementById('pass-input').value='';
      if(btn) { btn.textContent='Giriş Yap →'; btn.disabled=false; }
      return;
    }

if (user) {
  currentUser = _sifresiz(user);
  { localStorage.setItem('aygun_authmode', '1'); try { await _ilkGirisSifre(user.Email); } catch(e) { console.warn('ilk giriş şifresi:', e.message); } }
  if (document.getElementById('remember-me').checked)
    localStorage.setItem('aygun_user', JSON.stringify(currentUser));
  err.style.display = 'none';
  try { await _checkAndRegisterSession(user.Email, user.Rol); } catch(e) { console.warn('session:', e.message); }
  try {
    await showApp();
  } catch(e) {
    console.error('showApp hatası:', e);
    // showApp hata verse bile kullanıcı içeride — login'e geri dönme
  }
  logAnalytics('login');
  loadData();
} else {
      signOut(_auth).catch(()=>{});
      err.textContent='Bu hesap için yetki tanımlı değil. Yöneticiye başvurun.';
      err.style.display='block';
      haptic(80);
      document.getElementById('pass-input').value='';
      document.getElementById('pass-input').focus();
    }
  } catch(e) {
    err.textContent='Giriş tamamlanamadı. ('+e.message+')';
    err.style.display='block';
  }

  if(btn) { btn.textContent='Giriş Yap →'; btn.disabled=false; }
}


// ─── CANLI SEPET YÜKLE + HAYALET SEPET KONTROLÜ ─────────────────
async function fetchLiveBasket() {
  if (!currentUser || !_db) return;
  if (isAdmin()) return;

  try {
    const snap = await getDoc(doc(_db, 'live_baskets', currentUser.Email));
    if (!snap.exists()) return;
    const data = snap.data();

    // ── Admin temizleme bayrağı — guard'ın ÜSTÜNDE, her zaman kontrol edilir ──
    // Sepet dolu olsa bile admin temizleyebilmeli. Guard sadece normal restore için.
    if (data.cleared === true) {
      console.log('🗑️ Admin sepeti temizledi — localStorage ve bellek temizleniyor.');
      basket = [];
      _sessionData = { searches:[], revealedPrices:[], blurUrunler:{}, startTime: Date.now() };
      localStorage.removeItem('aygun_basket');
      updateCartUI();
      await setDoc(doc(_db, 'live_baskets', currentUser.Email), {
        items: [], cleared: false, ts: new Date()
      }).catch(() => {});
      showToast('Sepetiniz yönetici tarafından temizlendi', 'info');
      return;
    }

    // [DÜZELTME-1] Aktif oturum varsa (sepet doluysa) normal restore yapma.
    if (basket.length > 0) return;

    const remote = data.basket || data.items || [];

    // ── "Zaman Yolculuğu" kontrolü: 30 dk geçmiş mi? ──────────
    if (data.lastActive) {
      const lastActiveMillis = data.lastActive.toMillis ? data.lastActive.toMillis() : new Date(data.lastActive).getTime();
      const gecenDk = (Date.now() - lastActiveMillis) / 60000;
      if (gecenDk > 30 && remote.length > 0) {
        console.log(`⏰ Hayalet sepet tespit edildi (${gecenDk.toFixed(0)} dakika), temizleniyor...`);
        // [DÜZELTME-2] basket'i belleğe yükle ama UI'ya YANSITMA —
        // önce log at, sonra temizle; kullanıcı hiç bakmadığı ürünleri görmez.
        basket = remote;
        if (data.sessionData) {
          _sessionData = { 
            ...data.sessionData, 
            blurUrunler: data.sessionData.blurUrunler || {}
          };
        }
        // updateCartUI() KALDIRILDI — sepet UI'ya yansıtılmadan temizlenir
        await logSessionResult('kacti', 'Hareketsizlik (Arka Plan)');
        if (typeof window.clearBasket === 'function') {
          window.clearBasket();
        } else if (typeof _doClearBasket === 'function') {
          _doClearBasket();
        }
        return;
      }
    }

    // 30 dk geçmemişse sepeti geri yükle (sepet zaten boştu — guard yukarıda)
    if (remote.length > 0) {
      // [DÜZELTME-4] Restore sırasında hiyerarşi guard'ı kapat
      _restoringFromCloud = true;
      basket = remote;
      if (data.sessionData) {
        _sessionData = {
          searches:       data.sessionData.searches       || [],
          revealedPrices: data.sessionData.revealedPrices || [],
          blurUrunler:    data.sessionData.blurUrunler    || {},
          startTime:      data.sessionData.startTime      || Date.now()
        };
      }
      updateCartUI();
      _restoringFromCloud = false;
      console.log('📦 Sepet buluttan geri yüklendi.');
    }
  } catch(e) { 
    console.warn('fetchLiveBasket hatası (ağ sorunu olabilir):', e.message);
  }
}

function isAdmin() {
  if (!currentUser) return false;
  // Rolü küçük harfe çevirerek karşılaştır
  const role = (currentUser.Rol || '').toLowerCase();
  return role === 'admin';
}

// ─── SEPET TİPİ YARDIMCISı ──────────────────────────────────────
// kullanicilar.json'daki "SepetTipi": "CokluFiyat" | "NakitFiyat"
// Tanımsızsa admin → NakitFiyat, diğerleri → CokluFiyat (geriye dönük uyum)
function getSepetTipi() {
  if (!currentUser) return 'CokluFiyat';
  if (currentUser.SepetTipi) return currentUser.SepetTipi;
  // Geriye dönük uyumluluk: admin varsayılan NakitFiyat, diğerleri CokluFiyat
  return isAdmin() ? 'NakitFiyat' : 'CokluFiyat';
}
function isNakitSepet() { return getSepetTipi() === 'NakitFiyat'; }

// ─── MAĞAZA TİPİ YARDIMCISı ─────────────────────────────────────
function getMagazaTipi() {
  if (!currentUser) return 'BELIRSIZ';
  const _ham = currentUser.magazaTipi || currentUser.MagazaTipi || '';
  return _kyMagazaNorm(_ham) || String(_ham).toUpperCase() || 'BELIRSIZ';   // V11.36b: 'Çarşı'/'ÇARŞI' gibi eski yazımlar 'CARSI' olur
}
function getMagazaTipiLabel() {
  const t = getMagazaTipi();
  if (t === 'AVM')   return '🏬 AVM';
  if (t === 'CARSI') return '🏪 Çarşı';
  return '❓ Belirsiz';
}
// 'destek' rolü: satis kullanıcısıyla aynı yetkiler + admin paneli görmez funnel'de ayrı sayılır
function isDestek() {
  if (!currentUser) return false;
  return currentUser.Rol === 'destek';
}
// Saha personeli: sadece 'satis' rolü — funnel analizinde asıl ölçülen grup
function isSahaPersonel() {
  if (!currentUser) return false;
  return currentUser.Rol === 'satis';
}
// Funnel analizinde rol belirleme
function getFunnelRol() {
  if (!currentUser) return 'saha';
  if (currentUser.Rol === 'satis') return 'saha';
  if (currentUser.Rol === 'destek') return 'destek';
  if (currentUser.Rol === 'admin') return 'admin';
  return 'saha';
}

// ─── VERİ YÜKLE ─────────────────────────────────────────────────
async function loadData() {
  const urunUrl = dataUrl('urunler.json');   // V11.21: cache-buster kaldırıldı; 'no-cache' ile her açılışta doğrulanır, değişmediyse 304
  // Global cache — admin stok uyarısı ve uyuyan stok için
  console.log('[loadData] Fetching:', urunUrl);
  try {
    const resp = await fetch(urunUrl, { cache: 'no-cache' });
    if(!resp.ok) throw new Error('HTTP '+resp.status+' — '+urunUrl);
    window._urunlerImza = resp.headers.get('etag') || resp.headers.get('last-modified') || '';
    const json = safeJSON(await resp.text());
    allProducts = Array.isArray(json.data)?json.data:(Array.isArray(json)?json:[]);
    window._cachedUrunler = allProducts; // admin stok için
    if (json.metadata?.v) { currentVersion=json.metadata.v; window._currentVersion=json.metadata.v; }
    const vt=document.getElementById('v-tag'); if(vt) vt.innerText=currentVersion;
    checkChanges(json);
    renderTable();
    updateCartUI();
    // Trend ve kategori panellerini hazırla
    setTimeout(() => {
      try { renderTrendCards(); } catch (e) { /* yoksay */ }
      // ✅ Rev 9.2: renderKategoriGrid çağrısı kaldırıldı — fonksiyon
      // hiçbir yerde tanımlı değildi, try/catch onu sessizce yutuyordu.
    }, 800); // analytics verisinin gelmesi için küçük gecikme
    // Tablo başlığındaki "+" yerine "Ekle" yaz
    const thPlus = document.querySelector('#product-table thead th:first-child');
    if(thPlus && thPlus.textContent.trim()=='+') {
      thPlus.textContent = 'Ekle';
      thPlus.style.cssText = 'font-size:.62rem;letter-spacing:.04em;font-weight:800;text-transform:uppercase;';
    }
  } catch(e) { console.error('urunler:',e); ayAlert('Ürün listesi yüklenemedi.\nURL: '+urunUrl+'\nHata: '+e.message); }

  const oranUrl = dataUrl('oranlar.json');   // V11.21: koşullu istek (304)
  try {
    const resp2 = await fetch(oranUrl, { cache: 'no-cache' });
    if(!resp2.ok) throw new Error('HTTP '+resp2.status);
    allRates = oranlariSuz(safeJSON(await resp2.text()));
  } catch(e) { allRates=[]; console.warn('oranlar.json:', e.message); }

  // V11.33: Rol/MagazaTipi/SepetTipi/Istisna değişiklikleri Firestore'dan canlı gelir (kullanicilar.json kullanılmıyor)
  _profilDinle();
}

// ─── TABLO ──────────────────────────────────────────────────────

// ─── FİYAT GÖSTER — Blur Açma + Oturum Takibi ──────────────────
// Her ürün için 4 blur var (dk/awm/tek/nakit) — ürün başına 1 sayılır
function _fyGos(el) {
  if (!el) return;
  fiyatGoster(el, el.dataset.urun || '', parseFloat(el.dataset.fiyat) || 0);
}

function fiyatGoster(el, urunAdi, fiyat) {
  if (!el) return;
  el.textContent = fiyat ? fmt(fiyat) : '—'; // fmt() iOS-safe
  el.classList.remove('price-blur');
  el.style.cursor = 'default';
  el.removeAttribute('onclick');

  // Tekil sayım — aynı ürünün 4 fiyatından biri açıldıysa yeterli
  // blurUrunler bir obje (Set gibi) — aynı ürün tekrar sayılmaz
  const urunKey = urunAdi || '_';
  if (_sessionData.blurUrunler && !_sessionData.blurUrunler[urunKey]) {
    _sessionData.blurUrunler[urunKey] = true;
    // benzersizBlurSayisi: Object.keys(_sessionData.blurUrunler).length ile türetilir — funnel_logs'a bu yazılır
    if (!_sessionData.revealedPrices.includes(urunAdi))
      _sessionData.revealedPrices.push(urunAdi);
    localStorage.setItem('_sd', JSON.stringify({
      searches:       _sessionData.searches       || [],
      revealedPrices: _sessionData.revealedPrices || [],
      startTime:      _sessionData.startTime
    }));
    // Firebase'e anlık "bakılan fiyat" logu — sepet boş olsa bile kayıt
    if (currentUser && _db) {
      setDoc(doc(_db, 'fiyat_bakislari', currentUser.Email), {
        personelId:   currentUser.Email,
        personelAd:   currentUser.Ad || currentUser.Email.split('@')[0],
        lastSeen:     serverTimestamp(),
        revealedPrices: _sessionData.revealedPrices
      }, {merge: true}).catch(() => {});
      // Günlük blur sayacı
      incrementDailyStat('blur_sayisi', 1).catch(() => {});
    }
  }

  // Son blur'lanan ürünü kaydet (Abaküs eşleme için)
  // el.dataset.idx renderTable'da yok; allProducts üzerinden eşle
  const _blurIdx = allProducts.findIndex(p => {
    const k = Object.keys(p).find(kk => norm(kk) === 'urun');
    return k && p[k] === urunAdi;
  });
  if (_blurIdx >= 0) {
    _lastBlurredIndex = _blurIdx;
    _lastBlurredName  = urunAdi;
  }
  // Bu oturumda blur açılan tüm ürünler (Abaküs çoklu seçim için)
  if (urunAdi && _blurIdx >= 0) _blurredThisSession[urunAdi] = _blurIdx;

  // Intent Level 1: İlk blur
  if (_intentLevel < 1) _intentLevel = 1;

  // Sepet boşken blur açıldı → gizli oturum başlat
  if (basket.length === 0) {
    if (!_blurSessionActive) {
      _blurSessionActive = true;
      _blurSessionUrunler = {};
    }
    _blurSessionUrunler[urunKey] = true;
  }

  // Aktivite → timer sıfırla
  if (basket.length > 0 && typeof resetSessionTimer === 'function') resetSessionTimer();
}

// ─── 1 SAATLİK İNAKTİVİTE ZAMANLAYICISI ────────────────────────
// Sepet doluyken 1 saat boyunca hiçbir işlem yapılmazsa
// sepet otomatik boşaltılır ve "Sadece Bilgi Aldı" olarak loglanır.

let _idleTimer = null;
const IDLE_TIMEOUT_MS = 60 * 60 * 1000; // 1 saat

function resetSessionTimer() {
  if (!basket.length) return; // Sepet boşsa timer çalışmasın
  clearTimeout(_idleTimer);
  _idleTimer = setTimeout(async () => {
    if (!basket.length) return; // Timer tetiklenirken sepet zaten boşalmış olabilir
    console.log('⏰ 1 saat hareketsizlik — sepet otomatik boşaltılıyor (Sadece Bilgi Aldı)');
    try {
      await logSessionResult('kacti', 'Sadece Bilgi Aldı');
    } catch(e) { console.warn('idle log hatası:', e); }
    _doClearBasket();
    // Kullanıcıya sessiz bildirim (toast)
    showToast('⏰ 1 saat hareketsizlik — sepet temizlendi', 'info');
  }, IDLE_TIMEOUT_MS);
}

function stopSessionTimer() {
  clearTimeout(_idleTimer);
  _idleTimer = null;
}

// ─── GLOBAL AKTİVİTE DİNLEYİCİSİ ───────────────────────────────
// Her tıklama = aktivite — hareketsizlik sayacını sıfırlar
document.addEventListener('click', function _activityListener(e) {
  if (basket.length > 0 && typeof resetSessionTimer === 'function') {
    resetSessionTimer();
  }
}, { passive: true, capture: false });

// ─── KAÇIŞ KORUMASI ─────────────────────────────────────────────
// [DÜZELTME-3] Bu handler DOMContentLoaded içindeki birleşik
// visibilitychange handler'a taşındı — çift kayıt / çakışma önlendi.

// Debounce timer — sadece bir kez tanımlanır
let _searchDebounce;

function filterData() {
  // Arama kaydı (session takibi için) — debounce öncesi hemen yap
  const val = document.getElementById('search').value.trim();

  // Clear butonu görünürlüğü
  const clrBtn = document.getElementById('search-clear-btn');
  if (clrBtn) clrBtn.style.display = val.length > 0 ? 'flex' : 'none';
  if (val.length > 2 && _sessionData && !_sessionData.searches.includes(val))
    _sessionData.searches.push(val);
  if (basket.length > 0 && typeof resetSessionTimer === 'function') resetSessionTimer();

  // Trend panel: arama başlayınca gizle, temizlenince göster
  const trendPanel = document.getElementById('trend-panel');
  if (trendPanel) {
    if (val.length > 0) trendPanel.classList.add('search-active');
    else trendPanel.classList.remove('search-active');
  }
  // Arama başlayınca tüm ürünler sekmesine geç
  if (val.length > 0 && _aktifMainTab !== 'urunler') switchMainTab('urunler');

  // iOS: sayfa sıfırla (yeni arama = baştan başla)
  if (isIOS) _iosCurrentPage = 1;

  // iOS: debounce ile gereksiz render'ı önle (300ms)
  // Android/Chrome: anlık render (0ms gecikme)
  const delay = isIOS ? 300 : 90;   // V11.20: hızlı yazımda her tuşta yeniden çizim yok
  clearTimeout(_searchDebounce);
  _searchDebounce = setTimeout(() => renderTable(val), delay);
}

// ── Telefon numarası normalize ───────────────────────────────────────────────
// Yapıştırılan formatları otomatik 05XXXXXXXXX (11 hane) formatına çevirir:
//   +90 532 111 22 33  →  05321112233
//   0090 532 111 22 33 →  05321112233
//   0532 111 22 33     →  05321112233
//   532 111 22 33      →  05321112233  (başına 0 eklenir)
function normalizePhoneInput(el) {
  let raw = el.value;

  // Sadece rakam + + karakterleri bırak
  let digits = raw.replace(/[^\d+]/g, '');

  // +90 veya 0090 önekini kaldır
  if (digits.startsWith('+90')) {
    digits = '0' + digits.slice(3);
  } else if (digits.startsWith('0090')) {
    digits = '0' + digits.slice(4);
  } else if (digits.startsWith('90') && digits.length === 12) {
    // 905321112233 formatı
    digits = '0' + digits.slice(2);
  }

  // Sadece rakam bırak
  digits = digits.replace(/\D/g, '');

  // 10 haneli ise (5XX ile başlıyorsa) başına 0 ekle
  if (digits.length === 10 && digits[0] === '5') {
    digits = '0' + digits;
  }

  // Maksimum 11 hane
  digits = digits.slice(0, 11);

  // Input'a yaz (cursor pozisyonunu korumaya gerek yok — tel input)
  el.value = digits;
}

function clearMainSearch() {
  const el = document.getElementById('search');
  if (!el) return;
  el.value = '';
  el.focus();
  filterData();
}

const _araMetni = new WeakMap();   // ürün satırı → normalize arama metni
const _anahtarOnbellek = new Map(); // sütun imzası → {urunKey,descKey,...}
// ═══ V12.23: KAMPANYA ROZET ŞERİDİ (ürün listesi) ═══
// Uzun kampanya metni yerine renkli rozetler: 🔒 kilitli (sarı) · ⎇ birleşen (mavi) · ❖ proje/kredi (yeşil/mor) · diğer gri. İlk 3 görünür, kalanı "+N". Rozete basınca tüm kampanyalar + liste filtresi.
function _campRozetAyir(desc) {
  // Biçim: "metin [GG.AA.YY]işaret" — işaret 🔒 ⎇ ⌗ ❖ ✦ (yalnız bunlar; sonraki kampanya adına yapışık yazılmış olabilir).
  // ✦ metin içinde ayraç olarak da geçer ("QR'sız +925 ✦EA+SFS 109.999 [..]❖"): ✦'den önceki parça tarihsiz bilgi, sonraki parça kampanyadır.
  const out = [], re = /([^\[\]]*?)\[(\d{1,2}\.\d{1,2}\.\d{2,4})\]((?:🔒|⎇|⌗|❖|✦|︎|️)*)/g;
  let m, son = 0;
  const kur = (metin, tarih, isr) => {
    metin = metin.trim(); if (!metin) return;
    const ad = (metin.match(/^\S+/) || [''])[0], kalan = metin.slice(ad.length);
    const kredi = /%\d/.test(ad), tutar = (kalan.match(/[-+]?\d[\d.,]*[kK]?/) || [''])[0], kosul = (kalan.match(/\(([^)]*)\)/) || ['', ''])[1];
    const tur = isr.includes('🔒') ? 'k' : kredi ? 'kr' : isr.includes('❖') ? 'g' : isr.includes('⎇') ? 's' : isr.includes('✦') ? 'b' : isr.includes('⌗') ? 'n' : 'x';
    if (tur === 'b') out.push({ ad: metin.length > 26 ? metin.slice(0, 25) + '…' : metin, tam: metin, tutar: '', kosul: '', tarih, tur, isr });
    else out.push({ ad: kredi ? ad.replace(/%.*$/, '') : ad, tam: metin, tutar: kredi ? '' : tutar.replace(/^-/, '−'), kosul, tarih, tur, isr });
  };
  while ((m = re.exec(desc)) !== null) {
    son = re.lastIndex;
    const parcalar = m[1].split('✦');
    for (let i = 0; i < parcalar.length - 1; i++) kur(parcalar[i], '', '✦');
    kur(parcalar[parcalar.length - 1], m[2], m[3] || '');
  }
  return { list: out, artik: desc.slice(son).trim() };
}
function _campRozetHtml(desc) {
  try {
    const { list, artik } = _campRozetAyir(String(desc));
    if (!list.length) return '<span class="product-desc">' + desc + '</span>';
    const oncelik = { k: 0, kr: 1, g: 2, s: 3, n: 4, b: 5, x: 6 }, sirali = list.slice().sort((a, b) => oncelik[a.tur] - oncelik[b.tur]);
    const veri = encodeURIComponent(JSON.stringify(sirali));
    const chip = r => '<span class="cz-chip cz-' + r.tur + '" title="' + _esc(r.tam) + '">' + ({ k: '🔒 ', kr: '🏦 ', s: '⎇ ', n: '⌗ ', b: '✦ ' }[r.tur] || '') + _esc(r.ad) + (r.tutar ? ' <i>' + _esc(r.tutar) + '</i>' : '') + '</span>';
    const gor = sirali.slice(0, 3).map(chip).join(''), kalan = sirali.length - 3;
    return '<span class="cz-satir" data-cz="' + veri + '">' + gor + (kalan > 0 ? '<span class="cz-chip cz-x">+' + kalan + '</span>' : '') + '</span>' + (artik ? '<span class="product-desc">' + _esc(artik) + '</span>' : '');
  } catch (_e) { return '<span class="product-desc">' + desc + '</span>'; }
}
function _czKapat() { const p = document.getElementById('cz-pop'); if (p) p.remove(); }
document.addEventListener('click', function (e) {
  const satir = e.target.closest && e.target.closest('.cz-satir');
  if (!satir) { if (!(e.target.closest && e.target.closest('#cz-pop'))) _czKapat(); return; }
  e.stopPropagation(); _czKapat();
  let list = []; try { list = JSON.parse(decodeURIComponent(satir.dataset.cz)); } catch (_e) { return; }
  const ad = (e.target.closest('.cz-chip') && e.target.closest('.cz-chip').textContent) || '';
  const p = document.createElement('div'); p.id = 'cz-pop';
  const tn = { k: '🔒 Kendine özgü kampanya', kr: '🏦 Banka destekli plan', g: '❖ Proje fiyatı (sabit fiyat)', s: '⎇ Birleşebilen kampanya', n: '⌗ Koşul yoksa tüm kampanyalarla birleşebilir', b: '✦ Bilgilendirme', x: 'Kampanya' };
  p.innerHTML = '<div class="cz-ust"><b>Kampanyalar</b><button type="button" class="cz-x-btn" aria-label="Kapat">✕</button></div>' + list.map((r, i) =>
    '<div class="cz-li"><div><span class="cz-chip cz-' + r.tur + '">' + _esc(r.tur === 'b' ? 'Bilgi' : r.ad) + '</span> <b>' + _esc(r.tutar) + '</b><div class="cz-alt">' + tn[r.tur] + (r.tur === 'b' ? '' : r.kosul ? ' · koşul ' + _esc(r.kosul) : '') + (r.tarih ? ' · ' + _esc(r.tarih) : '') + '<div class="cz-not">' + _esc(r.tam) + '</div>' + '</div></div>'
    + (r.tur === 'b' ? '' : '<button type="button" class="cz-ara" data-ad="' + _esc(r.ad) + '">Bu kampanyalı ürünler</button>') + '</div>').join('');
  p.addEventListener('click', ev => {
    if (ev.target.closest('.cz-x-btn')) { _czKapat(); return; }
    const b = ev.target.closest('.cz-ara'); if (!b) return;
    const s = document.getElementById('search'); if (s) { s.value = b.dataset.ad; s.dispatchEvent(new Event('input', { bubbles: true })); }
    if (typeof filterData === 'function') filterData(); _czKapat(); window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  document.body.appendChild(p);
  const r = satir.getBoundingClientRect(), h = p.offsetHeight, top = r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6;
  p.style.top = top + 'px';
}, true);
function renderTable(searchVal) {
  const kws = norm(searchVal||'').split(' ').filter(k=>k.length>0);

  // Tüm ürünleri filtrele
  // V11.20: her ürünün arama metni bir kez normalize edilip saklanır (eskiden her tuş vuruşunda
  // her ürün için, her kelime için yeniden birleştirilip normalize ediliyordu)
  let data = allProducts.filter(u => {
    if (!showZeroStock && (Number(u.Stok)||0)===0) return false;
    if (!kws.length) return true;
    let hay = _araMetni.get(u);
    if (hay === undefined) { hay = norm(Object.values(u).join(' ')); _araMetni.set(u, hay); }
    return kws.every(kw => hay.includes(kw));
  });

  // ── Kampanya ara filtresi ─────────────────────────────────
  // Spread kopya YAPMA — allProducts.indexOf(u) bozulur → addToBasket(-1)
  let _campAraFiltered = false;
  if (_campAraFilter) {
    const { grup: cfGrup, esik: cfEsik, excludeRol } = _campAraFilter;
    // Yeni format regex: "ANK -7600(3/C)"
    const campReNew = /([A-ZÇŞĞÜÖİa-zçşğüöı0-9_+&]+)\s+[-–]?\s*[\d.,]+[kK]?\s*\((\d+)\/([A-Z])\)/gi;
    data = data.filter(u => {
      const ac = u['Açıklama'] || '';
      if (!ac || ac === '-') return false;

      // ① Yeni format dene
      campReNew.lastIndex = 0;
      let m;
      while ((m = campReNew.exec(ac)) !== null) {
        if (m[1].toUpperCase() === cfGrup && parseInt(m[2]) === cfEsik) {
          const rol = m[3].toUpperCase();
          if (rol === excludeRol) return false;
          u._campAraRol = rol;
          return true;
        }
      }

      // ② Eski format dene — parseCampaigns ile (ANKSET, KEA-3k vb.)
      if (typeof parseCampaigns === 'function') {
        const camps = parseCampaigns(ac);
        for (const c of camps) {
          if ((c.grup||'').toUpperCase() === cfGrup &&
              (cfEsik <= 1 || c.esik === cfEsik)) {
            const rol = (c.rol || 'ANY').toUpperCase();
            if (rol !== 'ANY' && rol === excludeRol) return false;
            u._campAraRol = rol !== 'ANY' ? rol : '';
            return true;
          }
        }
      }

      return false;
    });
    _campAraFilter   = null;
    _campAraFiltered = true;
  }

  // ── iOS Pagination ──────────────────────────────────────────
  // Tam listeyi sakla (Daha Fazla Yükle butonu için)
  _iosFilteredData = data;
  if (isIOS && data.length > IOS_PAGE_SIZE) {
    data = data.slice(0, _iosCurrentPage * IOS_PAGE_SIZE);
  }
  // ───────────────────────────────────────────────────────────

  const list = document.getElementById('product-list');
  list.innerHTML='';
  const frag = document.createDocumentFragment();

  // V11.20: indexOf (her satırda O(N)) yerine tek geçişte indeks haritası
  const _idxHarita = new Map();
  for (let i = 0; i < allProducts.length; i++) _idxHarita.set(allProducts[i], i);
  data.forEach(u => {
    const oi      = _idxHarita.has(u) ? _idxHarita.get(u) : allProducts.indexOf(u);
    const stok    = Number(u.Stok)||0;
    const sc      = stok===0?'stok-kritik':stok>10?'stok-bol':'stok-orta';
    const keys    = Object.keys(u);
    const imza    = keys.join('\u0001');
    let ak = _anahtarOnbellek.get(imza);
    if (!ak) {
      ak = {
        urunKey: keys.find(k=>norm(k)==='urun')||'',
        descKey: keys.find(k=>norm(k)==='aciklama')||'',
        gamKey:  keys.find(k=>norm(k).includes('gam'))||'',
        primKey: keys.find(k=>norm(k)==='prim')||''
      };
      if (_anahtarOnbellek.size > 20) _anahtarOnbellek.clear();
      _anahtarOnbellek.set(imza, ak);
    }
    const { urunKey, descKey, gamKey, primKey } = ak;

    // Prim sütunu
    const primVal = _urunPrimTL(u);   // V12.8: Excel'deki Prim yerine PWA hesabı (KDV'siz nakit × gam oranı)
    const hasPrim = !isNaN(primVal) && primVal > 0;

    // ── Stok sınıfı ─────────────────────────────────────────────
    let stokCls = '';
    if (stok === 0) stokCls = 'stok-0';
    else if (stok <= 3) stokCls = 'stok-az';
    else if (stok <= 10) stokCls = 'stok-orta';
    else stokCls = 'stok-bol';

    // ── Prim seviyesi sınıfı ───────────────────────────────────
    let primCls = '';
    let primLabel = '';
    if (hasPrim) {
      // Prim rakamını formatla (K birimi)
      // V12.6: Excel'deki ₺ değer personele PUAN olarak (katsayı: Admin → Ayarlar; yoksa eski görünüm)
      const _pv = (window.Prim && window.Prim.puan) ? window.Prim.puan(primVal) : primVal;
      if (_pv >= 1000) {
        primLabel = (_pv / 1000).toFixed(_pv % 1000 === 0 ? 0 : 1) + 'K';
      } else {
        primLabel = Math.round(_pv).toString();
      }
      
      // Prim seviyesine göre sınıf (veri dağılımına göre)
      if      (primVal >= 400) primCls = 'prim-platin';
      else if (primVal >= 200) primCls = 'prim-altin';
      else if (primVal >= 100) primCls = 'prim-gumus';
      else if (primVal >= 31)  primCls = 'prim-bronz';
      else                     primCls = 'prim-low';
    }

    // Buton tıklama fonksiyonu
    const btnClick = hasPrim
      ? 'addToBasketPrim(' + oi + ')'
      : 'addToBasket(' + oi + ')';

    const btnTitle = hasPrim
      ? primLabel + ' Puan kazan!'
      : 'Sepete ekle';

    // ── BUTON HTML (sadece prim rakamı) ────────────────────────
    let btnHtml = '';
    if (hasPrim) {
      btnHtml = '<button class="add-btn-modern haptic-btn ' + stokCls + ' ' + primCls + '" onclick="' + btnClick + '" title="' + btnTitle + '">' +
          '<span class="prim-hint">' + primLabel + '</span>' +
        '</button>';
    } else {
      // Prim olmayan ürünlerde küçük sepete ekle butonu
      btnHtml = '<button class="add-btn-modern haptic-btn ' + stokCls + '" onclick="' + btnClick + '" title="Sepete ekle" style="background:linear-gradient(145deg, #475569, #334155);">' +
          '<span class="prim-hint" style="font-size:.68rem;">🛒</span>' +
        '</button>';
    }

    // Tablo satırını oluştur (| ayraçları kaldırıldı)
    const tr = document.createElement('tr');
    tr.innerHTML = 
      '<td class="td-add-cell">' + btnHtml + '</td>' +
      '<td>' + sigortaRozetHtml(u) + '<span class="product-name">' + (u[urunKey]||'') + '</span>' + (window.Prim ? window.Prim.rozet(u.Kod) : '') + (u._campAraRol ? _rolRozetHTML(u._campAraRol) : '') + (u[descKey]?_campRozetHtml(u[descKey]):'') + '</td>' +
      '<td class="' + sc + '">' + stok + '</td>' +
      (isSahaPersonel() || isDestek()
        ? ('<td class="td-price price-blur td-nakit-wrap" data-urun="' + (u[urunKey]||'').replace(/"/g,'&quot;') + '" data-fiyat="' + (u.Nakit||0) + '" onclick="_fyGos(this)">Göster</td>' +
           '<td class="td-qf-cell"><button class="btn-qf haptic-btn" onclick="event.stopPropagation();openQuickFinance(' + oi + ',' + (u.Nakit||0) + ')" title="Taksit/Kredi Hesapla">💳</button></td>')
        : ('<td class="td-price">' + fmt(u.Nakit) + '</td>' +
           '<td class="td-qf-cell"><button class="btn-qf haptic-btn" onclick="event.stopPropagation();openQuickFinance(' + oi + ',' + (u.Nakit||0) + ')" title="Taksit/Kredi Hesapla">💳</button></td>')) +
      '<td style="font-size:.67rem;color:var(--text-3)">' + (u.Kod||'') + '</td>' +
      '<td class="td-gam">' + (u[gamKey]||'-') + '</td>' +
      '<td class="td-marka">' + (u.Marka||'-') + '</td>' +
      '<td class="td-etiket">' + (u['Etiket Fiyatı']?fmt(u['Etiket Fiyatı']):'-') + '</td>' +
      '<td><button class="siparis-btn haptic-btn" onclick="openSiparisNotSafe(' + oi + ')" title="Siparis Notu Ekle">📦</button></td>';
    frag.appendChild(tr);
  });
  list.appendChild(frag);

  if (_campAraFiltered) {
    data.forEach(u => { delete u._campAraRol; });
    _campAraFiltered = false;
  }

  // ── iOS: "Daha Fazla Yükle" butonu ──────────────────────────
  if (isIOS && _iosFilteredData.length > _iosCurrentPage * IOS_PAGE_SIZE) {
    const remaining = _iosFilteredData.length - _iosCurrentPage * IOS_PAGE_SIZE;
    const loadMoreRow = document.createElement('tr');
    loadMoreRow.innerHTML = `<td colspan="12" style="text-align:center;padding:14px 10px;">
      <button onclick="iosLoadMore()" style="
        background:#1C1C1E;color:#fff;border:none;border-radius:10px;
        padding:10px 24px;font-family:inherit;font-size:.78rem;font-weight:700;
        cursor:pointer;transition:all .12s;letter-spacing:.01em;">
        ⬇ Daha Fazla Yükle <span style="opacity:.6;font-weight:400">(${remaining} ürün daha)</span>
      </button>
    </td>`;
    list.appendChild(loadMoreRow);
  }
  // ─────────────────────────────────────────────────────────────
}

// iOS: sayfalama — mevcut sayfayı artır ve tabloyu yeniden çiz
function iosLoadMore() {
  _iosCurrentPage++;
  const val = document.getElementById('search')?.value?.trim() || '';
  renderTable(val);
  // Yeni eklenen satırlara scroll et
  requestAnimationFrame(() => {
    const rows = document.querySelectorAll('#product-list tr');
    const targetIdx = (_iosCurrentPage - 1) * IOS_PAGE_SIZE;
    if (targetIdx < rows.length && rows[targetIdx]) rows[targetIdx].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}

function toggleZeroStock() {
  showZeroStock=!showZeroStock;
  const btn=document.getElementById('stock-filter-btn');
  if(btn) {
    btn.classList.toggle('active', showZeroStock);
    btn.title = showZeroStock ? 'Stok sıfır gösteriliyor (tıkla: gizle)' : 'Stok sıfır gizli (tıkla: göster)';
    btn.innerHTML = showZeroStock
      ? '<span style="position:relative">📦<span style="position:absolute;top:-4px;right:-4px;width:10px;height:10px;background:#22c55e;border-radius:50%;border:2px solid #fff"></span></span>'
      : '<span style="position:relative">📦<span style="position:absolute;top:-4px;right:-4px;width:10px;height:10px;background:#ef4444;border-radius:50%;border:2px solid #fff"></span></span>';
  }
  { const ab = document.getElementById('admin-stok-btn'); if (ab) ab.textContent = showZeroStock ? '📦 Sıfır stok: GÖSTER' : '📦 Sıfır stok: gizli'; }
  filterData();
}

// Stok filtre butonu ilk yükleme görünümünü ayarla
function _initStockFilterBtn() {
  const btn = document.getElementById('stock-filter-btn');
  if(!btn) return;
  btn.title = 'Stok sıfır gizli (tıkla: göster)';
  btn.innerHTML = '<span style="position:relative">📦<span style="position:absolute;top:-4px;right:-4px;width:10px;height:10px;background:#ef4444;border-radius:50%;border:2px solid #fff"></span></span>';
}

let _urunBulHarita = new Map(), _urunBulKaynak = null, _urunBulUzunluk = -1;
function norm(s) {
  return (s||'').toLowerCase()
    .replace(/[ğĞ]/g,'g').replace(/[üÜ]/g,'u').replace(/[şŞ]/g,'s')
    .replace(/[ıİ]/g,'i').replace(/[öÖ]/g,'o').replace(/[çÇ]/g,'c');
}
function fmt(val) {
  const n = parseFloat(val);
  if (isNaN(n)) return (val || '-');
  // iOS Safari bazı sürümlerinde toLocaleString('tr-TR') yanlış sembol döndürür
  // Güvenli yol: manuel binlik ayırıcı + _tlSym() ile cross-browser TL sembolü
  const abs = Math.abs(Math.round(n));
  const str = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (n < 0 ? '-' : '') + str + '\u00a0' + _tlSym();
}
// ─── TL SEMBOLÜ — cross-browser ─────────────────────────────────
// '+_tlSym()+' (U+20BA) Samsung Internet dahil eski/nadir browserlarda görünmeyebilir.
// _tlSym() tarayıcı desteğini test ederek güvenli fallback döndürür.
const _tlSymCache = '₺'; // 2026: tüm cihazlar ₺ destekliyor
function _tlSym() { return _tlSymCache; }

// ── XSS Koruma: Kullanıcı/veri kaynaklı metinleri HTML'e güvenli yazmak için
function _esc(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}


// Firestore Timestamp / ISO string / Date → 'YYYY-MM-DD' güvenli dönüşüm
function _tarih(val) {
  if (!val) return '';
  if (typeof val === 'string') return val.slice(0, 10);
  if (val.toDate) return val.toDate().toISOString().slice(0, 10);
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return '';
}

function yuvarlaKademe(brut, nTaksit) {
  let adim;
  if (nTaksit === 1) {
    if      (brut <  1000)  adim = 25;
    else if (brut <  2500)  adim = 50;
    else if (brut <  5000)  adim = 100;
    else if (brut < 30000)  adim = 250;
    else if (brut < 75000)  adim = 500;
    else                    adim = 1000;
  } else {
    if      (brut <  1000)  adim = 25;
    else if (brut <  2500)  adim = 50;
    else if (brut <  5000)  adim = 100;
    else if (brut < 15000)  adim = 250;
    else                    adim = 500;
  }
  return Math.ceil(brut / adim) * adim;
}
function fmtDate(iso) { return new Date(iso).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

// Toast bildirim fonksiyonu
window.showToast = (...a) => showToast(...a);
function showToast(message, type = 'info') {
  const ct = document.getElementById('change-toast');
  if (!ct) return;
  
  const colors = {
    info: { bg: '#e2e8f0', border: '#64748b', icon: 'ℹ️' },
    success: { bg: '#f0fdf4', border: '#16a34a', icon: '✅' },
    warning: { bg: '#fffbeb', border: '#f59e0b', icon: '⚠️' },
    danger: { bg: '#fef2f2', border: '#dc2626', icon: '❌' },
    revert: { bg: '#f0fdf4', border: '#16a34a', icon: '🔁' }
  };
  
  const style = colors[type] || colors.info;
  
  const el = document.createElement('div'); 
  el.className = 'toast-item';
  el.style.cssText = `background:${style.bg}; border-left:3px solid ${style.border}; margin-bottom:4px; border-radius:6px; padding:8px 12px; display:flex; align-items:center; gap:10px; font-size:.75rem;`;
  el.innerHTML = `<span style="font-size:1rem">${style.icon}</span><span style="flex:1">${message}</span>`;
  ct.appendChild(el); 
  setTimeout(() => el.remove(), 3000);
}

// V11.55 — Üst bildirim güvenlik ağı: #change-toast'a ne yazılırsa yazılsın (metin, .show sınıfı, toast-item) son değişiklikten 3 sn sonra temizlenir.
(function _toastOtoTemizle() {
  function kur() {
    const ct = document.getElementById('change-toast');
    if (!ct) return;
    let zm = null;
    new MutationObserver(() => {
      // eski kodlar düz metin yazar (textContent): okunaklı kutuya sar
      Array.from(ct.childNodes).forEach(n => { if (n.nodeType === 3 && n.nodeValue.trim()) { const d = document.createElement('div'); d.className = 'toast-item'; d.textContent = n.nodeValue.trim(); ct.replaceChild(d, n); } });
      if (!ct.firstChild && !ct.classList.contains('show')) return;   // boşsa yeniden zamanlama yok → döngü olmaz
      clearTimeout(zm);
      zm = setTimeout(() => { ct.classList.remove('show'); while (ct.firstChild) ct.removeChild(ct.firstChild); }, 3000);
    }).observe(ct, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', kur); else kur();
})();

// Premium modal için neden panelini kapatma
function closeReasonPanel() {
  const panel = document.querySelector('.kacti-neden-panel');
  if (panel) {
    panel.style.display = 'none';
  }
  // ⚠️ DİKKAT: Burada clearBasket() veya _doClearBasket() ÇAĞIRMAYIN!
  // Sepet zaten boş olduğu için bu panel açıldı, tekrar temizlemek döngüye sokar
  console.log("🔘 Kaçış paneli kapatıldı, sepet dokunulmadı.");
}

// ─── OTURUM TAKİP (Funnel) ──────────────────────────────────────
let _sessionData = {
  searches:       [],
  revealedPrices: [],   // Blur açılan ürünler (tekil, ürün başına 1 sayılır)
  blurUrunler:    {},   // { urunAdi: true } — tekrar sayımı önler
  startTime:      null  // İlk ürün eklenince başlar
};
let _blurSessionActive  = false;
let _blurSessionUrunler = {};
let _restoringFromCloud = false; // [DÜZELTME-4] Bulut restore sırasında hiyerarşi guard'ı devre dışı bırakır

// ── Intent Scoring ──────────────────────────────────────────────
// Son blur'lanan ürünler (Abaküs eşleme + niyet skoru için)
let _lastBlurredIndex   = null;  // allProducts index'i
let _lastBlurredName    = '';    // ürün adı (confirm mesajı için)
let _blurredThisSession = {};    // { urunAdi: allProducts_index } — bu oturumda blur açılanlar
let _intentLevel        = 0;     // 0:yok 1:blur 2:blur+sepet 3:abakus 4:teklif/satis

function addToBasket(idx) {
  haptic(14);
  const p = allProducts[idx];
  
  // Yeni müşteri oturumu başlat (sepet boşken ilk ürün)
  if (basket.length === 0) {
    logAnalytics('basketSession');
    _sessionData = { searches: [], revealedPrices: [], blurUrunler: {}, startTime: Date.now() };
    localStorage.setItem('_sd', JSON.stringify(_sessionData));
    _blurSessionActive = false;
    _blurSessionUrunler = {};
  }
  // Hiyerarşi guard: fiyatı gösterilmeden eklenen ürünü blur'lanmış say.
  // [DÜZELTME-4] Buluttan restore sırasında (_restoringFromCloud=true) çalışmaz;
  // böylece temsilci bakmadığı ürünler analytics'te "baktı" görünmez.
  if (!_restoringFromCloud) {
    const _gk = Object.keys(p).find(k => (k||'').toLowerCase() === 'urun') || '';
    const _ga = p[_gk] || '';
    if (_ga && _sessionData && !_sessionData.blurUrunler[_ga]) {
      _sessionData.blurUrunler[_ga] = true;
      if (!_sessionData.revealedPrices.includes(_ga)) _sessionData.revealedPrices.push(_ga);
      if (!_blurredThisSession[_ga]) {
        const _gi = allProducts.findIndex(pr => {
          const _kk = Object.keys(pr).find(k2 => (k2||'').toLowerCase() === 'urun') || '';
          return pr[_kk] === _ga;
        });
        if (_gi >= 0) _blurredThisSession[_ga] = _gi;
      }
      localStorage.setItem('_sd', JSON.stringify(_sessionData));
    }
  }
  
  const keys = Object.keys(p);
  const urunKey = keys.find(k => norm(k) === 'urun') || '';
  const kartKey = keys.find(k => k.includes('Kart')) || '';
  const cekKey = keys.find(k => k.includes('ekim')) || '';
  const descKey = keys.find(k => norm(k) === 'aciklama') || '';
  const gamKey  = keys.find(k => norm(k).includes('gam')) || '';

  const newItem = {
    urun: p[urunKey] || '',
    stok: Number(p.Stok) || 0,
    dk: parseFloat(p[kartKey]) || 0,
    awm: parseFloat(p['4T AWM']) || 0,
    tek: parseFloat(p[cekKey]) || 0,
    nakit: parseFloat(p.Nakit) || 0,
    aciklama: p[descKey] || '-',
    kod: String(p.Kod ?? ''),
    gam: p[gamKey] || ''
  };

  logAnalytics('addToBasket', p[urunKey] || '');
  Basket.add(newItem, idx); // ✅ Basket Manager üzerinden

  // Sepeti live_baskets'e kaydet
  if (currentUser && _db) {
    const userEmail = currentUser.Email;
    const basketRef = doc(_db, 'live_baskets', userEmail);
    const total = basket.reduce((s, i) => s + (i.nakit - (i.itemDisc || 0)), 0);
    setDoc(basketRef, {
      userEmail: userEmail,
      userName: currentUser.Ad || userEmail.split('@')[0],
      items: basket.map(item => ({
        urun: item.urun,
        nakit: item.nakit,
        stok: item.stok,
        itemDisc: item.itemDisc || 0,
        aciklama: item.aciklama,
        kod: item.kod
      })),
      total: total,
      ts: serverTimestamp()
    }, { merge: true }).catch(e => console.warn('live_baskets güncellenemedi:', e));
  }
}
// Prim butonundan sepete ekle — addToBasket ile aynı ama animasyonla
function addToBasketPrim(idx) {
  addToBasket(idx);
  // Prim kutucuğuna para efekti
  const p = allProducts[idx];
  const keys = Object.keys(p);
  const primKey = keys.find(k=>(k+'').toLowerCase()==='prim')||'';
  const primVal = _urunPrimTL(p);
  if(!isNaN(primVal) && primVal > 0) _showPrimAnimation(primVal);
}

// Para efekti animasyonu — premium tasarım
function _showPrimAnimation(primVal) {
  const el = document.createElement('div');
  el.className = 'prim-fly';
  const pLbl = primVal>=1000 ? (primVal/1000).toFixed(primVal%1000===0?0:1)+'K' : String(Math.round(primVal));
  el.innerHTML = '<span style="font-size:1.2rem;">✨</span> +' + pLbl + ' <span style="font-weight:600;">Puan</span> <span style="font-size:1.2rem;">🪙</span>';
  el.style.cssText = 'position:fixed;top:52%;left:50%;z-index:99999;pointer-events:none;' +
    'display:flex;align-items:center;gap:12px;' +
    'background:linear-gradient(135deg,#0f172a 0%,#1e293b 100%);' +
    'color:#fbbf24;font-weight:900;font-size:1.3rem;' +
    'padding:14px 28px;border-radius:40px;' +
    'border:1px solid rgba(251,191,36,.5);' +
    'box-shadow:0 8px 32px rgba(0,0,0,.4),0 0 0 1px rgba(255,215,0,.2) inset,0 0 24px rgba(251,191,36,.3);' +
    'letter-spacing:-.01em;' +
    'animation:primFlyUp 1s cubic-bezier(.22,1,.36,1) forwards;' +
    'backdrop-filter:blur(2px);';
  document.body.appendChild(el);
  setTimeout(()=>el.remove(), 1000);
}

// Siparis notu — index üzerinden çağır (tırnak sorunu olmaz)
async function openSiparisNotSafe(idx) {
  const p = allProducts[idx];
  if(!p) return;
  const keys = Object.keys(p);
  const urunKey = keys.find(k=>(k+'').toLowerCase().replace(/[^a-z]/g,'')==='urun')||'';
  openSiparisNot(p[urunKey]||p.Kod||'Ürün '+idx, idx);
}

function saveBasket() {
  localStorage.setItem('aygun_basket', JSON.stringify(basket));
  if (_sessionData.startTime) {
    localStorage.setItem('_sd', JSON.stringify({
      searches:       _sessionData.searches       || [],
      revealedPrices: _sessionData.revealedPrices || [],
      blurUrunler:    _sessionData.blurUrunler    || {},
      startTime:      _sessionData.startTime
    }));
  }
  updateCartUI();
  if (currentUser && _db) {
    const email = currentUser.Email;
    const today = new Date().toISOString().split('T')[0];
    const snap = basket.map(i => ({ urun: i.urun, nakit: i.nakit, stok: i.stok }));
    setDoc(doc(_db, 'basket_snapshots', email.replace(/[^a-zA-Z0-9]/g, '_') + '_' + today), {
      email, date: today, basketSnapshot: snap, basketTs: new Date().toISOString()
    }, { merge: true }).catch(() => {});
    
    const basketRef = doc(_db, 'live_baskets', email);
    if (basket.length === 0) {
      deleteDoc(basketRef).catch(e => console.warn('live_baskets silinemedi:', e));
    } else {
      setDoc(basketRef, {
        basket, lastActive: serverTimestamp(),
        personel: email, personelAd: currentUser.Ad || email.split('@')[0],
        funnelRol: getFunnelRol(),
        sessionData: {
          searches:       _sessionData.searches       || [],
          revealedPrices: _sessionData.revealedPrices || [],
          blurUrunler:    _sessionData.blurUrunler    || {},
          startTime:      _sessionData.startTime      || Date.now()
        }
      }, { merge: true }).catch(e => console.warn('live_baskets güncellenemedi:', e));
    }
  }
  EventBus.emit(EV.CART_UPDATED, { basket: [...basket] });
}

// =============================================================
// GEÇİCİ SİLME DEĞİŞKENLERİ (global)
// =============================================================
let _pendingDeleteIndex = null;      // Tekli silme için bekleyen index
let _pendingDeleteIndices = [];       // Toplu silme için bekleyen index listesi

// =============================================================
// SİLME FONKSİYONLARI (şimdi sadece modal açar, hemen silmez)
// =============================================================
function removeFromBasket(i) {
  haptic(12);
  if (basket[i] && basket[i]._hizmet) { const ph = basket.find(x => x._uid && x._uid === basket[i]._bag); if (ph) { sigortaSec(basket.indexOf(ph), 0); return; } }   // V11.89: sigorta satırı tek başına silinmez → seçimi kaldırır

  // Admin: direkt sil
  if (isAdmin()) {
    Basket.removeAt(i);
    return;
  }

  // Sepette 2+ ürün varken → değişim/ekleme demek, soru sormadan sil
  if (basket.length > 1) {
    _showRemoveToast(i);
    return;
  }

  // Tek ürün: müşteri kaçmış olabilir → kaçış sebebi sor
  _pendingDeleteIndex = i;
  _pendingDeleteIndices = [];
  showReasonModal('kacti', 'Ürün sepetten çıkarılacak, lütfen neden belirtin:');
}

// Premium geri alma toast'lu silme (çok ürünlü durum)
function _showRemoveToast(idx) {
  const item = basket[idx];
  if (!item) return;

  // Önce sil
  Basket.removeAt(idx);

  // Mevcut toast varsa kapat
  const existing = document.getElementById('remove-undo-toast');
  if (existing) existing.remove();
  if (window._removeUndoTimer) clearTimeout(window._removeUndoTimer);

  // Premium toast
  const toast = document.createElement('div');
  toast.id = 'remove-undo-toast';
  toast.innerHTML = `
    <div style="display:flex;align-items:center;gap:10px">
      <span style="font-size:.80rem;color:#f1f5f9;flex:1;line-height:1.3;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
        🗑 <b>${_esc(item.urun)}</b> kaldırıldı
      </span>
      <button onclick="window._undoRemove()" style="
        padding:5px 13px;border-radius:10px;border:none;
        background:linear-gradient(135deg,#f59e0b,#d97706);
        color:#fff;font-size:.70rem;font-weight:800;
        cursor:pointer;font-family:inherit;flex-shrink:0;
        box-shadow:0 2px 6px rgba(245,158,11,.4)">
        ↩ Geri Al
      </button>
    </div>
    <div id="remove-undo-progress" style="
      height:3px;background:#f59e0b;border-radius:2px;
      margin-top:8px;transition:width 3s linear;width:100%">
    </div>`;
  toast.style.cssText = `
    position:fixed;bottom:calc(70px + env(safe-area-inset-bottom,0px));
    left:50%;transform:translateX(-50%);
    width:min(340px, calc(100vw - 24px));
    background:linear-gradient(135deg,#1e293b,#0f172a);
    border:1px solid #334155;
    border-radius:16px;padding:12px 14px;
    box-shadow:0 8px 32px rgba(0,0,0,.35),0 2px 8px rgba(0,0,0,.20);
    z-index:9999;
    animation:slideUpToast .22s cubic-bezier(.16,1,.3,1) both`;

  document.body.appendChild(toast);

  // Progress bar küçül
  requestAnimationFrame(() => {
    const bar = document.getElementById('remove-undo-progress');
    if (bar) { bar.style.width = '0%'; }
  });

  // Geri al fonksiyonu
  window._undoRemove = function() {
    clearTimeout(window._removeUndoTimer);
    toast.remove();
    // Orijinal pozisyona geri ekle
    basket.splice(idx, 0, item);
    updateCartUI();
    saveBasket();
    haptic(10);
  };

  // 3 saniye sonra kapat
  window._removeUndoTimer = setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(-50%) translateY(10px)';
    toast.style.transition = 'opacity .25s, transform .25s';
    setTimeout(() => toast.remove(), 260);
    window._undoRemove = null;
  }, 3000);
}

window.deleteSelectedItems = function() {
  const checked  = document.querySelectorAll('.cart-item-checkbox:checked');
  const allBoxes = document.querySelectorAll('.cart-item-checkbox');
  const tumunuSil = checked.length === 0;
  const indices = Array.from(tumunuSil ? allBoxes : checked)
                    .map(cb => parseInt(cb.value)).sort((a,b) => b-a);
  if (!indices.length) return;
  if (isAdmin && isAdmin()) {
    Basket.removeMany(indices);
    _pendingDeleteIndex = null; _pendingDeleteIndices = [];
    return;
  }
  _pendingDeleteIndices = indices; _pendingDeleteIndex = null;
  showReasonModal('kacti', tumunuSil
    ? 'Tüm ürünler silinecek, lütfen neden belirtin:'
    : 'Seçilen ürünler silinecek, lütfen neden belirtin:');
};

// =============================================================
// NEDEN SORMA MODALI (silme işlemi burada gerçekleşir)
// =============================================================
async function showReasonModal(sonucTip = 'kacti', aciklama = '') {
  const existingModal = document.getElementById('session-result-modal');
  if (existingModal && existingModal.style.display === 'flex') return;
  
  const modal = document.getElementById('session-result-modal');
  if (!modal) return;
  
  const kpanel = modal.querySelector('.kacti-neden-panel');
  if (kpanel) kpanel.style.display = 'none';
  
  const satisBtn = document.getElementById('session-result-satis');
  if (satisBtn) {
    satisBtn.style.opacity = '1';
    satisBtn.style.pointerEvents = 'auto';
    satisBtn.title = '';
  }
  
  const kactiBtn = document.getElementById('session-result-kacti');
  if (kactiBtn) {
    kactiBtn.style.transform = '';
    kactiBtn.style.boxShadow = '';
  }
  
  modal.style.display = 'flex';
  
  // ✅ NEDEN SEÇİLDİĞİNDE YAPILACAKLAR (silme işlemi burada)
  const handleKacti = async (neden) => {
    modal.style.display = 'none';
    if (kpanel) kpanel.style.display = 'none';
    
    // Bekleyen silme işlemlerini gerçekleştir
    if (_pendingDeleteIndex !== null) {
      Basket.removeAt(_pendingDeleteIndex); // ✅ Basket Manager
    } else if (_pendingDeleteIndices.length > 0) {
      Basket.removeMany(_pendingDeleteIndices); // ✅ Basket Manager
    }
    
    // Log kaydı
    await logSessionResult(sonucTip, neden);
    
    // Geçici değişkenleri sıfırla
    _pendingDeleteIndex = null;
    _pendingDeleteIndices = [];
  };
  
  const handleSatis = async () => {
    modal.style.display = 'none';
    if (kpanel) kpanel.style.display = 'none';

    // ✅ DÜZELTME: Satış yapıldı seçilince de bekleyen silme işlemi gerçekleşir.
    // Tekli silme (removeFromBasket) veya toplu silme (deleteSelectedItems) fark etmez.
    if (_pendingDeleteIndex !== null) {
      Basket.removeAt(_pendingDeleteIndex); // ✅ Basket Manager
    } else if (_pendingDeleteIndices.length > 0) {
      Basket.removeMany(_pendingDeleteIndices); // ✅ Basket Manager
    }

    incrementDailyStat('satis_sayisi', 1).catch(() => {});
    await logSessionResult('satis', 'Satış yapıldı');

    // Geçici değişkenleri sıfırla
    _pendingDeleteIndex = null;
    _pendingDeleteIndices = [];
  };
  
  // Vazgeç butonu (X) – sadece modalı kapatır, silme yapmaz
  const vazgecBtn = document.getElementById('session-result-vazgec');
  if (vazgecBtn) {
    const newVazgec = vazgecBtn.cloneNode(true);
    vazgecBtn.parentNode.replaceChild(newVazgec, vazgecBtn);
    newVazgec.addEventListener('click', () => {
      modal.style.display = 'none';
      if (kpanel) kpanel.style.display = 'none';
      // Geçici değişkenleri sıfırla (silme iptal edildi)
      _pendingDeleteIndex = null;
      _pendingDeleteIndices = [];
    }, { once: true });
  }
  
  // Satış butonu
  const satisBtnClone = document.getElementById('session-result-satis');
  if (satisBtnClone) {
    const newSatis = satisBtnClone.cloneNode(true);
    satisBtnClone.parentNode.replaceChild(newSatis, satisBtnClone);
    newSatis.addEventListener('click', () => {
      handleSatis();
    }, { once: true });
  }
  
  // Kaçtı butonu (neden panelini açar)
  const kactiBtnClone = document.getElementById('session-result-kacti');
  if (kactiBtnClone) {
    const newKacti = kactiBtnClone.cloneNode(true);
    kactiBtnClone.parentNode.replaceChild(newKacti, kactiBtnClone);
    newKacti.addEventListener('click', () => {
      const kpanelLocal = modal.querySelector('.kacti-neden-panel');
      if (kpanelLocal) {
        kpanelLocal.style.display = 'flex';
      } else {
        handleKacti('');
      }
    }, { once: true });
  }
  
  // Neden butonları
  modal.querySelectorAll('.kacti-neden-btn').forEach(btn => {
    const newBtn = btn.cloneNode(true);
    btn.parentNode.replaceChild(newBtn, btn);
    newBtn.addEventListener('click', () => {
      handleKacti(newBtn.dataset.neden || '');
    }, { once: true });
  });
}

// =============================================================
// SEPET BOŞALDIĞINDA AÇILACAK MODAL (SATIŞ BUTONU PASİF)
// =============================================================
async function showEmptyCartModal() {
  const existingModal = document.getElementById('session-result-modal');
  if (existingModal && existingModal.style.display === 'flex') return;
  
  const modal = document.getElementById('session-result-modal');
  if (!modal) return;
  
  const kpanel = modal.querySelector('.kacti-neden-panel');
  if (kpanel) kpanel.style.display = 'none';
  
  const satisBtn = document.getElementById('session-result-satis');
  if (satisBtn) {
    satisBtn.style.opacity = '0.5';
    satisBtn.style.pointerEvents = 'none';
    satisBtn.title = 'Sepet boşken satış yapılamaz';
  }
  
  const kactiBtn = document.getElementById('session-result-kacti');
  if (kactiBtn) {
    kactiBtn.style.transform = 'scale(1.02)';
    kactiBtn.style.boxShadow = '0 0 0 2px #dc2626';
  }
  
  modal.style.display = 'flex';
  
  const handleKacti = async (neden) => {
    modal.style.display = 'none';
    if (kpanel) kpanel.style.display = 'none';
    await logSessionResult('kacti', neden);
    _sessionData = { searches:[], revealedPrices:[], blurUrunler:{}, startTime: null };
    localStorage.removeItem('_sd');
    if (satisBtn) {
      satisBtn.style.opacity = '1';
      satisBtn.style.pointerEvents = 'auto';
    }
    if (kactiBtn) {
      kactiBtn.style.transform = '';
      kactiBtn.style.boxShadow = '';
    }
  };
  
  const vazgecBtn = document.getElementById('session-result-vazgec');
  if (vazgecBtn) {
    const newVazgec = vazgecBtn.cloneNode(true);
    vazgecBtn.parentNode.replaceChild(newVazgec, vazgecBtn);
    newVazgec.addEventListener('click', () => {
      modal.style.display = 'none';
      if (kpanel) kpanel.style.display = 'none';
      if (satisBtn) {
        satisBtn.style.opacity = '1';
        satisBtn.style.pointerEvents = 'auto';
      }
      if (kactiBtn) {
        kactiBtn.style.transform = '';
        kactiBtn.style.boxShadow = '';
      }
    }, { once: true });
  }
  
  const newKactiBtn = document.getElementById('session-result-kacti');
  if (newKactiBtn) {
    const clonedKacti = newKactiBtn.cloneNode(true);
    newKactiBtn.parentNode.replaceChild(clonedKacti, newKactiBtn);
    clonedKacti.addEventListener('click', () => {
      const kpanelLocal = modal.querySelector('.kacti-neden-panel');
      if (kpanelLocal) {
        kpanelLocal.style.display = 'flex';
      } else {
        handleKacti('');
      }
    }, { once: true });
  }
  
  modal.querySelectorAll('.kacti-neden-btn').forEach(btn => {
    const newBtn = btn.cloneNode(true);
    btn.parentNode.replaceChild(newBtn, btn);
    newBtn.addEventListener('click', () => {
      handleKacti(newBtn.dataset.neden || '');
    }, { once: true });
  });
}
// =============================================================
// SEPET TEMİZLEME (GLOBAL)
// =============================================================
window.clearBasket = function(bypass = false, sonucOverride = null, nedenOverride = '') {
  console.log("🗑️ clearBasket çağrıldı, sepet durumu:", basket.length);
  if (basket.length === 0) {
    if (!bypass) ayAlert('Sepet zaten boş.');
    return;
  }
  if (bypass) {
    if (sonucOverride) {
      logSessionResult(sonucOverride, nedenOverride).catch(e => console.warn(e));
    }
    _doClearBasket();
    return;
  }
  if (isAdmin()) {
    ayDanger('Sepeti temizle?').then(cevap => {
      if (cevap) _doClearBasket();
    });
    return;
  }
  const modal = document.getElementById('session-result-modal');
  if (!modal) { 
    _doClearBasket(); 
    return; 
  }
  const kpanel = modal.querySelector('.kacti-neden-panel');
  if (kpanel) kpanel.style.display = 'none';
  ['session-result-satis','session-result-kacti','session-result-vazgec'].forEach(id => {
    const el = document.getElementById(id); 
    if (!el) return;
    const c = el.cloneNode(true); 
    el.parentNode.replaceChild(c, el);
  });
  modal.style.display = 'flex';
  const handleSonuc = async (sonuc, neden = '') => {
    modal.style.display = 'none';
    if (kpanel) kpanel.style.display = 'none';
    try {
      await logSessionResult(sonuc, neden);
    } catch(e) { console.warn(e); }
    _doClearBasket();
    _sessionData = { searches:[], revealedPrices:[], blurUrunler:{}, startTime: null };
    localStorage.removeItem('_sd');
  };
  document.getElementById('session-result-satis')?.addEventListener('click',
    () => {
      incrementDailyStat('satis_sayisi', 1).catch(() => {});
      handleSonuc('satis', '');
    }, { once: true });
  document.getElementById('session-result-kacti')?.addEventListener('click', () => {
    if (kpanel) { 
      kpanel.style.display = 'flex'; 
    } else { 
      handleSonuc('kacti',''); 
    }
  }, { once: true });
  document.getElementById('session-result-vazgec')?.addEventListener('click', () => {
    modal.style.display = 'none';
    if (typeof resetSessionTimer === 'function') {
      resetSessionTimer();
    }
    if (kpanel) kpanel.style.display = 'none';
  }, { once: true });
  modal.querySelectorAll('.kacti-neden-btn').forEach(btn => {
    const newBtn = btn.cloneNode(true);
    btn.parentNode.replaceChild(newBtn, btn);
    newBtn.addEventListener('click', () => {
      handleSonuc('kacti', newBtn.dataset.neden || '');
    }, { once: true });
  });
};

function _doClearBasket() {
  console.log("📦 _doClearBasket çalıştı, sepet temizleniyor...");
  stopSessionTimer(); // ✅ Sepet temizlenince idle timer durdur
  basket = [];
  window._abDisElle = []; window._abTah = []; window._abSamsungKod = '';   // V11.69 / V11.88
  window._satisRevize = null; _revizeBaslik();   // V11.83: sepet boşalınca revize oturumu da biter (yanlışlıkla başka satışın üzerine yazılmasın)
  discountAmount = 0;
  abakusSelection = null;
  _abAnlasSifirla();   // sepet boşalınca anlaşılan tutar / indirim de temizlenir
  saveBasket();
  if (currentUser && _db) {
    deleteDoc(doc(_db, 'live_baskets', currentUser.Email)).catch(() => {});
  }
  _sessionData = { searches:[], revealedPrices:[], blurUrunler:{}, startTime: null };
  localStorage.removeItem('_sd');
  _blurSessionActive   = false;
  _blurSessionUrunler  = {};
  // Intent ve blur session sıfırla
  _intentLevel         = 0;
  _lastBlurredIndex    = null;
  _lastBlurredName     = '';
  _blurredThisSession  = {};
  // Floating bar varsa kaldır
  _floatingBarActive   = false;
  document.getElementById('_float-feedback')?.remove();
  document.getElementById('_neden-panel')?.remove();
  updateCartUI();
}

// =============================================================
// İNDİRİM VE SEPET FONKSİYONLARI
// =============================================================
// V11.40: sepetteki 'İndirim' kutusu kaldırıldı (applyDiscount silindi). İndirim yalnız Abaküs'te: 'Anlaştığımız Tutar'.
// Satır indirimi (itemDisc) ve kampanyalar aynen sürer; alt indirim değeri artık hep 0'dır.
function getDisc(t) { 
  return discountType === 'TRY' ? discountAmount : t * discountAmount / 100; 
}

function basketTotals() {
  return Basket.totals(); // ✅ Basket Manager
}

// ═══ DIŞ ÖDEME (V11.69) — TEK HESAP KAYNAĞI ═══════════════════════
// Dış ödeme = müşterinin mağazaya DEĞİL başka bir muhataba (marka/firma) ödediği kısım.
//  · ❖ proje ürünleri otomatik dış parçadır (kilitli): tutar = ürünün ❖ fiyatı, marka = ❖'dan sonraki metin ya da yönetici varsayılanı.
//  · Elle eklenenler: window._abDisElle = [{ad, tutar, magazaCeker}]  (magazaCeker: kartı mağaza çeker → mağaza tahsilatına yansır, firmaya aktarılacak mahsup kalır)
// Mağazaya ödenecek = (❖ olmayan ürünler − satır ind.) − alt indirim − elle dış.  Dış yoksa eski formülle BİREBİR aynıdır.
window._abDisElle = window._abDisElle || [];
// V11.78: marka kavramı kaldırıldı. Satırın adı = GEREKÇE (❖ ürün: kampanya kodu, örn. "EA+SFS"; elle: yazılan gerekçe).
function disGerekce(u) {
  const g = u && u._projeGrup ? String(u._projeGrup).replace(/\s+[\d.,[\]\s]+.*$/, '').trim() : '';
  return g || 'Kampanya';
}
function disHesap(sepet) {
  const sp = sepet || basket, r2 = v => Math.round((Number(v) || 0) * 100) / 100;
  const oto = []; let liste = 0, itemDisc = 0;
  sp.forEach(i => {
    const lb = i._nakitOverride !== undefined ? i._nakitOverride : (i.nakit || 0);
    if (i._projeNakit !== undefined && i._projeGrup) oto.push({ tur: 'proje', urun: String(i.urun || ''), kod: String(i.kod || ''), ad: disGerekce(i), tutar: r2(Math.max(0, Number(i._projeNakit))), nakit: r2(Math.max(0, Number(i._projeNakit))), magazaCeker: false, kilitli: true });
    else { liste += lb; itemDisc += Number(i.itemDisc || 0); }
  });
  // V11.88: elle 3P → tutar = müşterinin firmaya ÖDEDİĞİ (komisyonlu ise komisyon dahil); nakit = nakit değeri (mağaza hesabından düşülen, komisyonsuz)
  const elle = (window._abDisElle || []).filter(d => Number(d.tutar) > 0).map(d => ({ tur: 'elle', ad: String(d.ad || 'Gerekçe belirtilmedi'), tutar: r2(d.tutar), nakit: r2(d.nakit != null ? d.nakit : d.tutar), komOran: Number(d.komOran) || 0, taksit: Number(d.taksit) || 0, kart: String(d.kart || ''), magazaCeker: !!d.magazaCeker, kilitli: false }));
  const baz = Math.max(0, liste - itemDisc), alt = getDisc(baz);
  const elleT = r2(elle.reduce((s, d) => s + d.nakit, 0));
  const magaza = Math.max(0, r2(baz - alt - elleT));
  const liste_ = oto.concat(elle);
  return { oto, elle, liste: liste_, disToplam: r2(liste_.reduce((s, d) => s + d.tutar, 0)), listeToplam: r2(liste), itemDisc: r2(itemDisc), altIndirim: r2(alt), elleToplam: elleT, magaza, baz: r2(baz) };
}
const disVar = h => !!h && h.liste.length > 0;
// Dış ödeme blokları (WhatsApp metni)
function disWaBlok(h) {
  if (!disVar(h)) return '';
  const sat = h.liste.map(d => '* ' + d.ad + ' *' + fmt(d.tutar) + '*' + (d.magazaCeker ? ' _(mağaza kartı çeker)_' : '')).join('\n');
  return '`3P Tahsilat (firmaya doğrudan ödenir)`\n' + sat + '\n';
}


// ═══════════════════════════════════════════════════════════════
// KAMPANYA YÖNETİM SİSTEMİ
// Açıklama metnini ⎇ (birleşebilir) ve 🔒︎ (kilitli) ayraçlarıyla parçalar,
// her parçadan tutar çıkarır ve sepet satırına tıklanabilir pill olarak ekler.
// ═══════════════════════════════════════════════════════════════

// basket[idx].selectedCampaigns = [ { metin, tutar, tip } ]
// tip: 'birlesen' | 'kilitli'

function parseCampaigns(aciklama) {
  if (!aciklama || aciklama === '-') return [];
  // ── ⤚ Bundle descriptor — kampanya pill olarak gösterilmez ──────
  // Format: ⤚KOŞUL|SİMGE
  //   ⤚*|⌗                   → herkese (global)
  //   ⤚Tv|✦                  → "Tv" gamı/kodu/adı varsa
  //   ⤚Tv+CepTelefonu|✦     → Tv VEYA Cep Telefonu varsa (OR, + ile)
  //   ⤚*~Adaptör~Epilasyon|⌗ → herkese ama bu gamlar sepette varsa gösterme (~ ile)
  //   ⤚Tv+Cep~Adaptör|✦     → (Tv OR Cep) AND NOT Adaptör
  // parseCampaigns sadece tip:'bundle' objesi döner, renderer atlar.
  if (aciklama.includes('⤚')) {
    const bundleRe = /⤚([^|\s][^|]*)\|?([^\s⤚]*)/g;
    const bundles = [];
    let bm;
    while ((bm = bundleRe.exec(aciklama)) !== null) {
      bundles.push({ tip: 'bundle', condition: bm[1].trim(), icon: bm[2].trim() || '⌗' });
    }
    if (bundles.length) return bundles;
  }
  const result = [];
  const str = aciklama;

  // 🔒 hem variation-selector'lı (FE0E) hem düz formu tanı
  const KILITLI_V  = '\uD83D\uDD12\uFE0E'; // 🔒︎
  const KILITLI_P  = '\uD83D\uDD12';         // 🔒  (düz)

  const has_birlesen  = str.includes('⎇');
  const has_kilitli   = str.includes(KILITLI_V) || str.includes(KILITLI_P);
  const has_tulha     = str.includes('✦');
  const has_proje     = str.includes('❖');
  const has_bagimsiz  = str.includes('⌗');

  if (has_birlesen || has_kilitli || has_proje || has_bagimsiz) {
    // ── Karma format: ⎇ 🔒 ❖ ⌗ ayraçları + ✦ araya bilgi olarak girer ──
    const ayraclar = [];
    for (let i = 0; i < str.length; i++) {
      if (str[i] === '⎇') {
        ayraclar.push({ idx: i, len: 1, tip: 'birlesen' });
      } else if (str[i] === '❖') {
        ayraclar.push({ idx: i, len: 1, tip: 'proje' });
      } else if (str[i] === '⌗') {
        ayraclar.push({ idx: i, len: 1, tip: 'bagimsiz' });
      } else if (str[i] === '✦') {
        ayraclar.push({ idx: i, len: 1, tip: 'bilgi' });
      } else if (str.slice(i, i + KILITLI_V.length) === KILITLI_V) {
        ayraclar.push({ idx: i, len: KILITLI_V.length, tip: 'kilitli' });
      } else if (str.slice(i, i + KILITLI_P.length) === KILITLI_P) {
        // Düz 🔒 — sonrasında variation selector yoksa kilitli
        const afterChar = str.codePointAt(i + KILITLI_P.length);
        if (afterChar !== 0xFE0E) {
          ayraclar.push({ idx: i, len: KILITLI_P.length, tip: 'kilitli' });
        }
      }
    }
    // V11.69: ❖ hemen ardından boşluksuz yazılan marka adı (ör. ❖ARÇELİK) → ödeme alacak firma; metinden ayrılır
    // V11.90: ❖ başta yazılmışsa ("❖EA+SFS 32.299") kampanya adı ❖'dan SONRA gelir (eski kod "EA"yı marka sanıp yiyordu → "❖+SFS 32.299").
    //         Marka da yalnız ayrı bir kelimeyse sayılır (sonrası boşluk / metin sonu / ayraç); "EA+SFS" gibi adın parçası marka değildir.
    const _ilkNb = str.search(/\S/);
    ayraclar.forEach(a => {
      if (a.tip !== 'proje') return;
      if (a.idx === _ilkNb) { a.onek = true; return; }
      const mm = str.slice(a.idx + a.len).match(/^[A-Za-zÇĞİÖŞÜçğıöşü][A-Za-zÇĞİÖŞÜçğıöşü0-9.\-]*(?=\s|$|[⎇⌗✦❖]|\uD83D)/);
      if (mm) { a.marka = mm[0]; a.markaLen = mm[0].length; }
    });
    let onceki = 0;
    ayraclar.forEach((a, ai) => {
      if (a.onek) {   // V11.90: başta ❖ → metni ❖'dan sonra, sıradaki ayraca kadar
        const nx = ayraclar[ai + 1], son = nx ? nx.idx : str.length;
        const m0 = str.slice(a.idx + a.len, son).trim();
        if (m0) result.push(_buildCampObj(m0, 'proje'));
        onceki = son; return;
      }
      const metin = str.slice(onceki, a.idx).trim();
      if (metin) { const _o = _buildCampObj(metin, a.tip); if (a.marka) _o.marka = a.marka; result.push(_o); }
      onceki = a.idx + a.len + (a.markaLen || 0);
    });
    const kalan = str.slice(onceki).trim();
    if (kalan) result.push(_buildCampObj(kalan, 'birlesen'));
    return result;
  }

  if (has_tulha) {
    // ── Saf ✦ formatı: Bilgi pill ────────────────────────────────
    str.split('✦').forEach(seg => {
      const metin = seg.trim();
      if (metin) result.push(_buildCampObj(metin, 'bilgi'));
    });
    return result;
  }

  // Ayraç yok → tek bilgi segmenti
  const metin = str.trim();
  if (metin) result.push(_buildCampObj(metin, 'bilgi'));
  return result;
}

// V11.76: Kampanya kontrolü (SALT OKUNUR, saf işlev — Firestore okuma/yazma YOK, yalnız zaten yüklü ürün listesi).
// urunler: [{kod, urun, aciklama}], bugun: Date → { sayi, uyarilar:[{k:'a'..'e', onem:'uyari'|'bilgi', grup, mesaj, urunler:[kod]}] }
//  a) çifti/turu kurulamayacak grup (üye sayısı < eşik, ya da farklı rol sayısı < eşik)
//  b) zorunlu rolü (^X / !) olan ama hiçbir üründe karşılığı olmayan grup
//  c) tanınmayan ek/parantez biçimi, okunamayan tutar, bozuk [tarih]
//  d) tarihi geçmiş ama hâlâ listede duran kampanya
//  e) aynı ad farklı eşik (bilgi amaçlı)
function kampanyaKontrolEt(urunler, bugun) {
  const uyarilar = [];
  const E = n => n + ({ 1: "'li", 2: "'li", 3: "'lü", 4: "'lü", 5: "'li", 6: "'lı", 7: "'li", 8: "'li", 9: "'lu" }[n] || "'li");   // Türkçe ek: 2'li, 3'lü...
  const ekle = (k, onem, grup, mesaj, kodlar) => uyarilar.push({ k, onem, grup: grup || '', mesaj, urunler: kodlar || [] });
  const grupMap = {};   // grup → [{kod, camp}]
  (urunler || []).forEach(u => {
    const ac = u && u.aciklama; if (!ac || ac === '-') return;
    const kod = String(u.kod || u.urun || '?');
    let list; try { list = parseCampaigns(ac); } catch (_e) { ekle('c', 'uyari', '', 'Açıklama okunamadı', [kod]); return; }
    list.forEach(c => {
      if (!c || c.tip === 'bundle' || c.tip === 'bilgi') return;
      const metin = c.metin || '';
      // (c) biçim kontrolleri
      (metin.match(/\([^)]*\)/g) || []).forEach(par => {
        const ic = par.slice(1, -1);
        if (!/\//.test(ic)) return;   // "(2)", "(Son 4 My)" gibi serbest not
        if (!/^\d+\/[A-Za-z]!?(\^[A-Za-z])?$/.test(ic.trim())) ekle('c', 'uyari', c.grup, 'Tanınmayan parantez "' + par + '" (' + metin.slice(0, 40) + ')', [kod]);
      });
      if (/\[[^\]]*\]/.test(metin) && !/\[\d{2}\.\d{2}\.\d{2,4}\]/.test(metin)) ekle('c', 'uyari', c.grup, 'Bozuk tarih biçimi: ' + (metin.match(/\[[^\]]*\]/) || [''])[0], [kod]);
      if ((c.tip === 'birlesen' || c.tip === 'kilitli') && !(c.tutar > 0)) ekle('c', 'uyari', c.grup, 'Tutar okunamadı: ' + metin.slice(0, 40), [kod]);
      // V12.20: kredi destek kampanyası — kurum adı tblOranlar (Kredi) ile aynı mı, plan sütunu var mı, tutar okunuyor mu
      if (c.kredi) {
        try {
          const kr = (typeof allRates !== 'undefined' ? allRates : []).filter(r => String(r.Tip || '').toLowerCase() === 'kredi');
          if (kr.length) {
            const krs = kr.filter(r => String(r.Kart).toLowerCase() === String(c.kredi.kurum).toLowerCase());
            if (!krs.length) ekle('c', 'uyari', c.grup, 'Kredi kurumu tblOranlar\'da yok: "' + c.kredi.kurum + '" (Kart adıyla aynı yazılmalı) — ' + metin.slice(0, 40), [kod]);
            else if (!krs.some(r => c.kredi.erteleme ? Object.keys(r).some(k0 => { const pl = _krediPlanSutunu(k0); return pl && pl.plan === c.kredi.plan && parseFloat(String(r[k0]).replace(',', '.')) > 0; }) : parseFloat(String(r[c.kredi.taksit + 'Taksit']).replace(',', '.')) > 0)) ekle('c', 'uyari', c.grup, c.kredi.kurum + ' için ' + c.kredi.plan + ' oranı tblOranlar\'da yok — ' + metin.slice(0, 40), [kod]);
          }
          if (!(c.tutar > 0)) ekle('c', 'uyari', c.grup, 'Kredi kampanyası tutarı okunamadı: ' + metin.slice(0, 40), [kod]);
        } catch (_e) { /* yoksay */ }
      }
      // (d) süresi geçmiş
      if (c.sonTarih && bugun && bugun > c.sonTarih) ekle('d', 'bilgi', c.grup, 'Süresi geçmiş kampanya listede: ' + metin.slice(0, 40), [kod]);
      else if (c.tip === 'birlesen' || c.tip === 'kilitli') (grupMap[c.grup] = grupMap[c.grup] || []).push({ kod, camp: c });
    });
  });
  Object.keys(grupMap).forEach(g => {
    const uye = grupMap[g]; const esik = uye[0].camp.esik || 1;
    const kodlar = [...new Set(uye.map(x => x.kod))];
    // (a) tur kurulabilir mi?
    if (esik >= 2) {
      const roller = new Set(uye.map(x => x.camp.rol || 'ANY'));
      const hepsiANY = roller.size === 1 && roller.has('ANY');
      if (kodlar.length < esik) ekle('a', 'uyari', g, g + ': ' + E(esik) + ' tur için ' + esik + ' ürün gerekir, listede ' + kodlar.length + ' ürün var', kodlar);
      else if (!hepsiANY && roller.size < esik) ekle('a', 'uyari', g, g + ': tüm üyeler aynı rolde (' + [...roller].join('/') + '), ' + E(esik) + ' tur kurulamaz', kodlar);
    }
    // (b) zorunlu rol
    const must = new Set(uye.map(x => x.camp.mustRol).filter(Boolean));
    must.forEach(r => { if (!uye.some(x => (x.camp.rol || 'ANY') === r)) ekle('b', 'uyari', g, g + ': zorunlu rol ' + r + ' hiçbir üründe yok', kodlar); });
  });
  // (e) aynı ad, farklı eşik
  const adEsik = {};
  Object.keys(grupMap).forEach(g => { const e = grupMap[g][0].camp.esik || 1; const ad = (e >= 3 && g.endsWith(String(e))) ? g.slice(0, -String(e).length) : g; (adEsik[ad] = adEsik[ad] || new Set()).add(e); });
  Object.keys(adEsik).forEach(ad => { if (adEsik[ad].size > 1) ekle('e', 'bilgi', ad, ad + ': aynı ad farklı eşikte (' + [...adEsik[ad]].sort((x, y) => x - y).map(E).join(' ve ') + ') — ayrı grup sayılır', []); });
  const sira = { a: 0, b: 1, c: 2, d: 3, e: 4 };
  uyarilar.sort((x, y) => (x.onem === y.onem ? 0 : x.onem === 'uyari' ? -1 : 1) || sira[x.k] - sira[y.k]);
  const tur = { a: 0, b: 0, c: 0, d: 0, e: 0 }; uyarilar.forEach(x => { tur[x.k]++; });
  return { sayi: uyarilar.length, uyarilar: uyarilar.slice(0, 50), tur, uyariSayisi: uyarilar.filter(x => x.onem === 'uyari').length, bilgiSayisi: uyarilar.filter(x => x.onem === 'bilgi').length, tarandi: (urunler || []).length };
}

// V11.76: Admin › Özet › "Kampanya kontrolü" kartı (salt okunur; yalnız yüklü ürün listesini tarar)
const _KK_ETIKET = { a: 'Tur kurulamaz', b: 'Zorunlu rol', c: 'Biçim', d: 'Süresi geçmiş', e: 'Eşik' };
function _kkUrunler() {
  const liste = (typeof allProducts !== 'undefined' && allProducts && allProducts.length) ? allProducts : ((window._cachedUrunler && window._cachedUrunler.length) ? window._cachedUrunler : []);
  const n = k => String(k || '').toLocaleLowerCase('tr-TR').replace(/ü/g, 'u').replace(/ı/g, 'i').replace(/ç/g, 'c').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ğ/g, 'g');
  return liste.map(p => {
    const anahtar = ad => Object.keys(p).find(k => n(k) === ad);
    return { kod: p[anahtar('kod')] || '', urun: p[anahtar('urun')] || '', aciklama: p[anahtar('aciklama')] || '' };
  });
}
function renderKampanyaKontrol(yenidenTara) {
  const el = document.getElementById('kk-govde'); if (!el) return;
  if (yenidenTara || !window._kkSonuc) {
    const u = _kkUrunler();
    window._kkSonuc = u.length ? kampanyaKontrolEt(u, new Date()) : null;
    window._kkFiltre = 'hepsi';
  }
  const r = window._kkSonuc;
  if (!r) { el.innerHTML = '<div class="admin-empty">Ürün listesi henüz yüklenmedi</div>'; return; }
  const f = window._kkFiltre || 'hepsi';
  const liste = r.uyarilar.filter(x => f === 'hepsi' || x.k === f);
  const chip = (k, ad, n) => '<span class="' + (f === k ? 'on' : '') + '" onclick="kkFiltre(\'' + k + '\')">' + ad + ' ' + n + '</span>';
  let h = '<div class="kk-say"><div class="u"><b>' + r.uyariSayisi + '</b><span>Uyarı</span></div><div class="b"><b>' + r.bilgiSayisi + '</b><span>Bilgi</span></div><div class="t"><b>' + r.tarandi.toLocaleString('tr-TR') + '</b><span>Ürün tarandı</span></div></div>';
  if (r.sayi) {
    h += '<div class="kk-f">' + chip('hepsi', 'Hepsi', r.sayi) + ['a', 'b', 'c', 'd', 'e'].filter(k => r.tur[k]).map(k => chip(k, _KK_ETIKET[k], r.tur[k])).join('') + '</div><div class="kk-l">';
    h += liste.map(x => '<div class="kk-r"><div class="kk-k ' + x.k + '">' + x.k.toUpperCase() + '</div><div><p>' + _esc(x.mesaj) + '</p><small>'
      + (x.urunler.length ? x.urunler.slice(0, 3).map(c => '<em>' + _esc(c) + '</em>').join('') + (x.urunler.length > 3 ? '<em>+' + (x.urunler.length - 3) + '</em>' : '') : (x.onem === 'bilgi' ? 'Bilgi · işlem gerekmez' : '')) + '</small></div></div>').join('') + '</div>';
    h += '<div class="kk-ft"><span>' + (r.sayi > 50 ? 'İlk 50 uyarı gösterilir (toplam ' + r.sayi + ')' : r.sayi + ' kayıt') + '</span><span>Salt okunur · veriye dokunmaz</span></div>';
  } else {
    h += '<div class="kk-temiz">✓ Sorun bulunmadı</div>';
  }
  el.innerHTML = h;
}
function kkFiltre(k) { window._kkFiltre = k; renderKampanyaKontrol(false); }

// Kampanya segmentini ayrıştır: eski format + yeni ID+ROL format
// Yeni format: "KEA -3000(2/A) ⎇"  →  id=KEA, tutar=3000, esik=2, rol=A, tip=birlesen
// Eski format: "KEA -3k İnd. KÜ ⎇" →  id=KEA, tutar=3000, esik=2, rol=ANY
function _buildCampObj(metin, tip) {
  { const _km = String(metin || '').trim().match(/^([A-Za-zÇĞİÖŞÜçğıöşü][A-Za-zÇĞİÖŞÜçğıöşü.\-]*?)(?:(\d{1,2})E)?(\d{1,2})T%\s*(\d+(?:[.,]\d+)?)/);   // (_krediKampanyaCoz ile aynı; testler işlevi tek başına keser)
    const _kr = _km && parseInt(_km[3]) >= 1 && parseFloat(_km[4].replace(',', '.')) < 100 ? { kurum: _km[1], erteleme: _km[2] ? parseInt(_km[2]) : 0, taksit: parseInt(_km[3]), plan: (_km[2] ? parseInt(_km[2]) + 'E' : '') + parseInt(_km[3]) + 'T', destek: parseFloat(_km[4].replace(',', '.')) } : null;   // "TOMBank" içindeki "ank" ANK kampanyası sanılmasın; fiyat gibi indirim sayılmasın
    if (_kr && tip !== 'bilgi') {
      const _tm = metin.match(/\[(\d{2})\.(\d{2})\.(\d{2,4})\]/); let _st = null;
      if (_tm) { const y = _tm[3].length === 2 ? 2000 + parseInt(_tm[3]) : parseInt(_tm[3]); _st = new Date(Date.UTC(y, parseInt(_tm[2]) - 1, parseInt(_tm[1]), 20, 59, 59)); }
      return { metin, tutar: _extractTutar(metin.replace(/%\s*\d+(?:[.,]\d+)?/, '')), tip: 'proje', grup: ('KREDI' + _kr.kurum + _kr.plan).toUpperCase().slice(0, 24), esik: 1, rol: 'ANY', sonTarih: _st, kredi: _kr };
    } }
  // Tarih kontrolü: [GG.AA.YY] veya [GG.AA.YYYY] formatı
  const tarihMatch = metin.match(/\[(\d{2})\.(\d{2})\.(\d{2,4})\]/);
  let sonTarih = null;
  if (tarihMatch) {
    const gun = parseInt(tarihMatch[1]);
    const ay  = parseInt(tarihMatch[2]) - 1;
    const yil = tarihMatch[3].length === 2 ? 2000 + parseInt(tarihMatch[3]) : parseInt(tarihMatch[3]);
    sonTarih = new Date(Date.UTC(yil, ay, gun, 20, 59, 59)); // UTC+3 → 23:59:59 TR
  }

  // Proje tipi: fiyat = tutar (satır fiyatı override), iskonto/indirim devre dışı
  // Format: "EA+SFS 79.999(3/A)" → esik=3, rol=A (3 ürün eşleşmesi gerekir)
  // Format: "EA+SFS 79.999"      → esik=1, anında uygulanır
  if (tip === 'proje') {
    const tutar = _extractTutar(metin);
    // Parantez içinde esik/rol var mı? Örn: (3/A)
    const projeEsikM = metin.match(/\((\d+)\/([A-Z])\)/i);
    if (projeEsikM) {
      const pEsik = parseInt(projeEsikM[1]);
      const pRol  = projeEsikM[2].toUpperCase();
      // Grup adı: metnin ilk kelimesi (EA+SFS gibi)
      const pGrup = metin.split(/\s+/)[0].toUpperCase().replace(/[^A-Z0-9+]/g, '').slice(0, 16) || 'PROJE';
      return { metin, tutar, tip: 'proje', grup: pGrup, esik: pEsik, rol: pRol, sonTarih };
    }
    return { metin, tutar, tip: 'proje', grup: metin.split(' ')[0].replace(/[^A-Za-zÇçĞğİıÖöŞşÜü0-9+]/g,'').slice(0,16) || 'PROJE', esik: 1, rol: 'ANY', sonTarih };
  }

  // Bağımsız tip (⌗): 🔒 ve ⎇ kampanyalarla birlikte çalışabilir, kendi içinde tek seçim
  if (tip === 'bagimsiz') {
    const tutar = _extractTutar(metin);
    // Rol ve eşik yeni formattan çek (ör: "7T Mx Kr -8k (1/A)")
    const yeniF = metin.match(/^([A-ZÇŞĞÜÖİa-zçşğüöı0-9_+&\s]+?)\s+[-–]?\s*[\d.,]+[kK]?\s*\((\d+)\/([A-Z])\)/i);
    if (yeniF) {
      return { metin, tutar, tip: 'bagimsiz', grup: 'BAGIMSIZ', esik: parseInt(yeniF[2]), rol: yeniF[3].toUpperCase(), sonTarih };
    }
    return { metin, tutar, tip: 'bagimsiz', grup: 'BAGIMSIZ', esik: 1, rol: 'ANY', sonTarih };
  }

  const tutar = _extractTutar(metin);
  let grup, esik, rol;

  // Yeni format: KIMLIK TUTAR(ESIK/ROL)
  // Örn: "KEA -3000(2/A)", "PAKET1 -15000(2/B)", "ANK -7600(3/C)"
  // Zorunlu rol eki (Rev V11): (ESIK/ROL!) → bu rolün KENDİSİ zorunlu
  //                            (ESIK/ROL^X) → bu ürün ROL'de ama X rolü olmadan tur kurulamaz
  //   Örn: "KMILE -30850(3/Y!)"  → Y zorunlu
  //        "KMILE -30850(3/C^Y)" → C rolü, ama Y şart
  const yeniFormat = metin.match(/^([A-ZÇŞĞÜÖİa-zçşğüöı0-9_+&]+)\s+[-–]?\s*[\d.,]+[kK]?\s*\((\d+)\/([A-Z])(!?)(?:\^([A-Z]))?\)/i);
  if (yeniFormat && tip !== 'bilgi') {
    grup = yeniFormat[1].toUpperCase();
    esik = parseInt(yeniFormat[2]);
    if (esik >= 3) grup += esik;   // V11.70: aynı ad farklı eşik (KMILE 3'lü ve 2'li) ayrı gruptur; yoksa 2'li çift 3'lü sayılıp hiç kurulmuyordu
    rol  = yeniFormat[3].toUpperCase();
    const selfZorunlu = yeniFormat[4] === '!';
    const peerZorunlu = yeniFormat[5] ? yeniFormat[5].toUpperCase() : null;
    const mustRol = peerZorunlu || (selfZorunlu ? rol : null);
    // Tip override: kelime içinde 🔒 varsa kilitli (ayraç dışarıda ama metin de taşıyabilir)
    return { metin, tutar, tip, grup, esik, rol, mustRol, sonTarih };
  }

  // Eski format: anahtar kelime tespiti
  rol = 'ANY';
  const esikMatch = metin.match(/\((\d+)\)/);
  const esikOverride = esikMatch ? parseInt(esikMatch[1]) : null;

  if (/PAP/i.test(metin)) {
    grup = 'PAP'; esik = esikOverride || 1; tip = 'birlesen';
  } else if (/KEA/i.test(metin) && tip !== 'bilgi') {
    grup = 'KEA'; esik = esikOverride || 2; tip = 'birlesen';
  } else if (/\bKM\b/i.test(metin) && tip !== 'bilgi') {
    grup = 'KM';  esik = esikOverride || 2; tip = 'kilitli';
  } else if (/\bİkili\b|\bIKILI\b/i.test(metin) && tip !== 'bilgi') {
    grup = 'IKILI'; esik = 2; tip = tip === 'kilitli' ? 'kilitli' : 'birlesen';
  } else if (/ANK|[Üü][çc]l[üu]\s+[Ss]et|Ankastre\s+[Ss]et/i.test(metin) && tip !== 'bilgi') {
    grup = 'ANK'; esik = esikOverride || 3; tip = 'birlesen';
  } else if (tutar === 0 || tip === 'bilgi') {
    grup = 'BILGI'; esik = 1; tip = 'bilgi';
  } else {
    grup = 'DIGER'; esik = esikOverride || 1;
  }
  return { metin, tutar, tip, grup, esik, rol, sonTarih };
}

// V12.20: Tüketici kredisi DESTEK kampanyası — "TOMBank2E3T%6 31.750 [30.11.26]❖" / "Zip3T%7,99 100.000 [..]❖"
//   kurum (tblOranlar Kart adıyla aynı) + [erteleme]E + taksit T + %destek ; tutar = müşterinin ödeyeceği TOPLAM (kredi tahsilatı).
//   Fiyat satırı değil ödeme planıdır: nakit (prim tabanı) değişmez, Abaküs → Tüketici Kredisi'nde otomatik seçilir. Diğer kampanyalarla birleşmez (proje gibi).
function _krediKampanyaCoz(metin) {
  const m = String(metin || '').trim().match(/^([A-Za-zÇĞİÖŞÜçğıöşü][A-Za-zÇĞİÖŞÜçğıöşü.\-]*?)(?:(\d{1,2})E)?(\d{1,2})T%\s*(\d+(?:[.,]\d+)?)/);
  if (!m) return null;
  const e = m[2] ? parseInt(m[2]) : 0, t = parseInt(m[3]), d = parseFloat(m[4].replace(',', '.'));
  if (!(t >= 1) || !(d >= 0) || d >= 100) return null;
  return { kurum: m[1], erteleme: e, taksit: t, plan: (e ? e + 'E' : '') + t + 'T', destek: d };
}
// tblOranlar kredi sütunu adı → { ay (taksit), erteleme, plan } ("2E3T" ya da "2ET3"); klasik "NTaksit" burada işlenmez
function _krediPlanSutunu(anahtar) {
  const m = String(anahtar || '').trim().match(/^(\d{1,2})E(\d{1,2})T$/i) || String(anahtar || '').trim().match(/^(\d{1,2})ET(\d{1,2})$/i);
  return m ? { erteleme: parseInt(m[1]), ay: parseInt(m[2]), plan: parseInt(m[1]) + 'E' + parseInt(m[2]) + 'T' } : null;
}
function _extractTutar(metin) {
  // Parantez içindeki sayıları yoksay (eşik değerleri: "(Son 4 My)", "(2)", "(3)")
  // Köşeli parantez içindeki tarihleri ve normal parantez içini temizle
  const temiz = metin.replace(/\[[^\]]*\]/g, '').replace(/\([^)]*\)/g, '');
  // k formatı: "3k", "14,5k", "-3k"
  // noktalı format: "3.000", "14.500"
  // düz tam sayı: "1247", "90000" (en az 3 hane)
  let max = 0;
  const regK = /(?:[-–]\s*)?(\d{1,3}(?:[,.]\d{1,3})?)\s*[kK]\b/g;
  const regN = /\b(\d{1,3}(?:\.\d{3})+)\b/g;
  const regI = /\b(\d{3,6})\b/g;
  let m;
  while ((m = regK.exec(temiz)) !== null) {
    const val = parseFloat(m[1].replace(',', '.')) * 1000;
    if (val > max) max = val;
  }
  while ((m = regN.exec(temiz)) !== null) {
    const val = parseFloat(m[1].replace(/\./g, ''));
    if (val > max) max = val;
  }
  // Düz tam sayıyı yalnızca k/noktalı format bulunamadıysa kullan
  if (max === 0) {
    while ((m = regI.exec(temiz)) !== null) {
      const val = parseInt(m[1]);
      if (val > max) max = val;
    }
  }
  return Math.round(max);
}
// ─── KAMPANYA UYARI TOAST ────────────────────────────────────────
function _campToast(msg, tip) {
  const renk = tip === 'warn' ? '#f97316' : tip === 'ok' ? '#16a34a' : '#3b82f6';
  const ikon = tip === 'warn' ? '⚠️' : tip === 'ok' ? '✅' : 'ℹ️';
  const ct = document.getElementById('change-toast');
  if (!ct) { console.warn('[kampanya]', msg); return; }
  const el = document.createElement('div');
  el.className = 'toast-item';
  el.style.cssText = 'background:#fff;border-left:4px solid ' + renk + ';border-radius:8px;'
    + 'padding:8px 14px;display:flex;align-items:center;gap:8px;font-size:.76rem;'
    + 'box-shadow:0 4px 12px rgba(0,0,0,.12);margin-bottom:4px;'
    + 'animation:slideInRight .22s ease';
  el.innerHTML = '<span style="font-size:1rem">' + ikon + '</span>'
    + '<span style="flex:1;color:#1e293b">' + msg + '</span>';
  ct.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; setTimeout(() => el.remove(), 300); }, 3200);
}

// ─── KAMPANYA SEÇİM + GRUP MOTORU ──────────────────────────────
// Tıklama akışı:
//   1. Pill'e tıkla → kural kontrolleri → seçim state'ini güncelle
//   2. recalculateAllGroupCampaigns() → tüm sepeti tara, gruplara göre indirim hesapla
//   3. Her ürünün itemDisc'ini güncelle → updateCartUI
function toggleCampaign(idx, campIdx) {
  haptic(12);
  const item = basket[idx];
  if (!item) return;
  if (!item._campaigns)     item._campaigns    = parseCampaigns(item.aciklama);
  if (!item._selectedCamps) item._selectedCamps = {};

  const camp = item._campaigns[campIdx];
  if (!camp || camp.tip === 'bilgi') return;

  // Proje: tarih kontrolü toggle içinde de yapılıyor (bilgi değil ama özel)

  const isSelected = !!item._selectedCamps[campIdx];

  // ── Tarih kontrolü (seçmeden önce) ─────────────────────────
  if (!isSelected && camp.sonTarih && new Date() > camp.sonTarih) {
    const gun = String(camp.sonTarih.getDate()).padStart(2,'0');
    const ay  = String(camp.sonTarih.getMonth()+1).padStart(2,'0');
    const yil = String(camp.sonTarih.getFullYear()).slice(-2);
    _campToast('Bu kampanyanın geçerlilik tarihi ' + gun + '.' + ay + '.' + yil + ' tarihinde dolmuştur.', 'warn');
    return;
  }

  if (isSelected) {
    // Seçimi kaldır
    delete item._selectedCamps[campIdx];
    recalculateAllGroupCampaigns();
    updateCartUI();
    return;
  }

  // ═══════════════════════════════════════════════════════════
  // KURAL 1: Aynı üründe ⎇ ve 🔒 birlikte olamaz
  // ═══════════════════════════════════════════════════════════
  const itemHasKilitli  = Object.entries(item._selectedCamps).some(
    ([ci, sel]) => sel && item._campaigns[parseInt(ci)]?.tip === 'kilitli'
  );
  const itemHasBirlesen = Object.entries(item._selectedCamps).some(
    ([ci, sel]) => sel && item._campaigns[parseInt(ci)]?.tip === 'birlesen'
  );

  // Proje tipi KURAL 1'den muaf — ayrı kontrol
  if (camp.tip !== 'proje') {
    if (camp.tip === 'kilitli' && itemHasBirlesen) {
      _campToast('Bu üründe ⎇ kampanya seçili — 🔒 ile birleşemez. Önce ⎇ seçimini kaldırın.', 'warn');
      return;
    }
    if (camp.tip === 'birlesen' && itemHasKilitli) {
      _campToast('Bu üründe 🔒 kampanya seçili — ⎇ ile birleşemez. Önce 🔒 seçimini kaldırın.', 'warn');
      return;
    }
    // Aynı GRUPTAN 🔒: radio-button — eskiyi sil, yenisini ekle
    // NOT: grup kısıtlaması yok — aynı üründe yalnızca TEK 🔒 seçilebilir
    if (camp.tip === 'kilitli' && itemHasKilitli) {
      Object.keys(item._selectedCamps).forEach(ci => {
        if (!item._selectedCamps[ci]) return;
        const c = item._campaigns[parseInt(ci)];
        if (c && c.tip === 'kilitli') delete item._selectedCamps[parseInt(ci)];
      });
    }

    // Aynı GRUPTAN ⎇ (birleşen): farklı eşikli aynı kampanya grubu radio-button gibi davranır
    // Örn: 4KEA -7k seçiliyken 3KEA -3,5k seçilince 4KEA bırakılmalı
    if (camp.tip === 'birlesen') {
      const eskiBirlesen = Object.entries(item._selectedCamps).find(([ci, s]) => {
        if (!s) return false;
        const c = item._campaigns[parseInt(ci)];
        return c && c.tip === 'birlesen' && c.grup === camp.grup && parseInt(ci) !== campIdx;
      });
      if (eskiBirlesen) delete item._selectedCamps[parseInt(eskiBirlesen[0])];
      // V11.67: eşikli (esik≥2) ⎇ gruplar birbirini dışlar — yeni eşikli grup seçilince bu üründeki öteki eşikli grup kapanır (esik=1, ör. PAP, serbest)
      if ((camp.esik || 1) >= 2) {
        const kapanan = [];
        Object.keys(item._selectedCamps).forEach(ci => {
          if (!item._selectedCamps[ci]) return;
          const c = item._campaigns[parseInt(ci)];
          if (c && c.tip === 'birlesen' && (c.esik || 1) >= 2 && c.grup !== camp.grup) { delete item._selectedCamps[parseInt(ci)]; if (!kapanan.includes(c.grup)) kapanan.push(c.grup); }
        });
        if (kapanan.length) _campToast('Bu üründe ' + camp.grup + ' seçildi, ' + kapanan.join(', ') + ' kapatıldı; eşikli kampanyalardan yalnız biri uygulanır.', 'info');
      }
    }
  }

  // Proje seçilmek isteniyorken başka kampanya seçiliyse: sessiz engel (UI zaten disable)
  const itemHasAnyNonProje = Object.entries(item._selectedCamps).some(([ci, sel]) => {
    if (!sel) return false;
    const c = item._campaigns[parseInt(ci)];
    return c && c.tip !== 'proje' && c.tip !== 'bilgi';
  });
  const itemHasProjeSelected = Object.entries(item._selectedCamps).some(([ci, sel]) => {
    if (!sel) return false;
    return item._campaigns[parseInt(ci)]?.tip === 'proje';
  });
  if (camp.tip === 'proje' && itemHasAnyNonProje) return;
  if (camp.tip !== 'proje' && camp.tip !== 'bilgi' && itemHasProjeSelected) return;   // V11.69: ❖ seçiliyken ⌗ da kapalı

  // Bağımsız (⌗): aynı üründe 2. ⌗ engeli — sessiz
  const itemHasBagimsizSelected = Object.entries(item._selectedCamps).some(([ci, sel]) => {
    if (!sel) return false;
    return item._campaigns[parseInt(ci)]?.tip === 'bagimsiz';
  });
  if (camp.tip === 'bagimsiz' && itemHasBagimsizSelected) return;

  // ═══════════════════════════════════════════════════════════
  // KURAL 3: 🔒 kilitli kampanyalarda eşik aşılamaz.
  // ⎇ birleşen gruplar birden fazla tur oluşturabilir (sınır yok).
  // 🔒 kilitli gruplar: esik × tamamlananTurSayisi kadar ürün kullanılabilir,
  //   ama 🔒 tamamlandıktan sonra o ürünlerde başka kampanya yok.
  // ═══════════════════════════════════════════════════════════
  if (camp.esik > 1 && camp.tip === 'kilitli') {
    const grupAdi   = camp.grup;
    const esikDeger = camp.esik;

    // Bu grupta seçili farklı ürün sayısı
    const grupSeciliUrunler = new Set();
    basket.forEach((b, bi) => {
      if (!b._campaigns || !b._selectedCamps) return;
      Object.entries(b._selectedCamps).forEach(([ci, sel]) => {
        if (sel && b._campaigns[parseInt(ci)]?.grup === grupAdi) grupSeciliUrunler.add(bi);
      });
    });

    // Bu ürün zaten bu grupta seçim yapmış mı?
    const buUrunGrupta = Object.entries(item._selectedCamps).some(
      ([ci, sel]) => sel && item._campaigns[parseInt(ci)]?.grup === grupAdi
    );

    if (!buUrunGrupta) {
      // Açık turdaki ürün sayısı
      // Açık tur tam dolmuş mu ve yeni tur başlatılıyor? Bu serbest.
      // Açık turda yer var mı? Varsa eklenebilir.
      // 🔒 için: her tamamlanan tur bağımsız — yeni tur başlayabilir.
      // Engel: açık turda bu üründen eklenmesine rağmen eşik aşılacaksa (mantıken imkânsız)
      // → Hiçbir engel yok, 🔒 birden fazla tur oluşturabilir
    }
  }

  // ═══════════════════════════════════════════════════════════
  // Seçimi kaydet ve hesapla
  // ═══════════════════════════════════════════════════════════
  item._selectedCamps[campIdx] = true;
  recalculateAllGroupCampaigns();
  updateCartUI();
}

// ═══ V11.89 SİGORTA PAKETİ (SC+) ═══
// Excel (tblUrunler) sütunları: Sigorta1/Paket1 (1 yıl Ekran Koruma), Sigorta2/Paket2 (2 yıl Kazaen Kırılma), Bitiş (gg.aa.yy).
// Telefon payı = Paket − Sigorta. Seçilince sepete telefonun hemen altına KİLİTLİ "hizmet" satırı (kod SIG-…) eklenir:
//   · hizmet satırı ❖ gibi çalışır (_projeNakit = sigorta bedeli) → abaküste "3P · SC+ Sigorta … komisyonsuz" tahsilat olarak otomatik düşer
//   · telefon satırı paket indirimi (_campDisc) ile telefon payına iner → kart/kredi yalnız telefon payı üzerinden hesaplanır
const SIG_AD = { 1: 'SC+ Sigorta · Ekran Koruma (1 Yıl)', 2: 'SC+ Sigorta · Kazaen Kırılma (2 Yıl)' };
function _sigNorm(k) { return String(k || '').toLowerCase().replace(/[ıİ]/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/\s+/g, ''); }
function _sigSayi(v) { if (v === '' || v == null) return NaN; const n = Number(String(v).replace(',', '.')); return isFinite(n) ? n : NaN; }
// "30.11.26" / "30.11.2026" → Date (gün sonu dahil geçerli); okunamazsa null
function sigBitisTarih(v) {
  const m = String(v == null ? '' : v).trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/);
  if (!m) return null;
  const y = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]), d = new Date(y, Number(m[2]) - 1, Number(m[1]), 23, 59, 59);
  return isNaN(d) ? null : d;
}
// Ürün satırından (allProducts kaydı) geçerli sigorta seçenekleri: [{yil, sigorta, paket, telefon, ad}]
function sigortaSecenekleriP(p, bugun) {
  if (!p) return [];
  const ks = Object.keys(p), bul = ad => { const k = ks.find(x => _sigNorm(x) === ad); return k === undefined ? undefined : p[k]; };
  const bt = sigBitisTarih(bul('bitis'));
  if (!bt || bt < (bugun || new Date())) return [];          // Bitiş yok/okunamadı/geçmiş → seçenek yok
  const out = [];
  [1, 2].forEach(y => {
    const sg = _sigSayi(bul('sigorta' + y)), pk = _sigSayi(bul('paket' + y));
    if (sg > 0 && pk > sg) out.push({ yil: y, sigorta: Math.round(sg), paket: Math.round(pk), telefon: Math.round(pk - sg), ad: SIG_AD[y] });
  });
  return out;
}
function sigortaSecenekleri(item) {
  if (!item || item._hizmet || !item.kod) return [];
  const p = (typeof allProducts !== 'undefined' ? allProducts : []).find(x => String(x.Kod ?? '') === String(item.kod));
  return sigortaSecenekleriP(p);
}
let _sigUid = 0;
// Yapısal senkron: telefonun _sigorta seçimine göre hizmet satırlarını ekle/güncelle/sil. true = değişiklik oldu
function sigortaSenkron() {
  let degisti = false;
  // 1) geçersiz seçimleri temizle
  basket.forEach(it => {
    if (it._hizmet || !it._sigorta) return;
    const o = sigortaSecenekleri(it).find(x => x.yil === it._sigorta);
    if (!o) { delete it._sigorta; degisti = true; }
  });
  // 2) sahipsiz / eski hizmet satırlarını çıkar
  for (let i = basket.length - 1; i >= 0; i--) {
    const h = basket[i];
    if (!h._hizmet) continue;
    const sahip = basket.find(it => !it._hizmet && it._sigorta && it._uid && it._uid === h._bag);
    if (!sahip) { basket.splice(i, 1); degisti = true; }
  }
  // 3) eksik hizmet satırlarını ekle, mevcutları güncelle
  for (let i = 0; i < basket.length; i++) {
    const it = basket[i];
    if (it._hizmet || !it._sigorta) continue;
    const o = sigortaSecenekleri(it).find(x => x.yil === it._sigorta); if (!o) continue;
    if (!it._uid) it._uid = 'u' + Date.now().toString(36) + (++_sigUid);
    let h = basket.find(x => x._hizmet && x._bag === it._uid);
    if (!h) {
      h = { urun: o.ad + ' — ' + it.urun, stok: 999, dk: 0, awm: 0, tek: 0, nakit: o.sigorta, aciklama: '-', kod: 'SIG-' + String(it.kod) + '-' + o.yil, gam: 'Sigorta', _hizmet: true, _bag: it._uid, _campaigns: null, _selectedCamps: {} };
      basket.splice(i + 1, 0, h); degisti = true;
    } else if (h.nakit !== o.sigorta || h.kod !== 'SIG-' + String(it.kod) + '-' + o.yil) {
      h.urun = o.ad + ' — ' + it.urun; h.nakit = o.sigorta; h.kod = 'SIG-' + String(it.kod) + '-' + o.yil; degisti = true;
    }
  }
  return degisti;
}
// İndirim aşaması (recalculateAllGroupCampaigns içinde, kampanyalardan SONRA): paket fiyatı kesindir
function sigortaFiyatUygula() {
  basket.forEach(it => {
    if (it._hizmet) {
      const sahip = basket.find(x => !x._hizmet && x._uid && x._uid === it._bag), o = sahip && sigortaSecenekleri(sahip).find(x => x.yil === sahip._sigorta);
      if (o) { it._projeNakit = o.sigorta; it._projeGrup = o.ad; it._campDisc = 0; it.itemDisc = 0; }
      return;
    }
    if (!it._sigorta) return;
    const o = sigortaSecenekleri(it).find(x => x.yil === it._sigorta); if (!o) return;
    if (it._projeNakit !== undefined) { delete it._sigorta; return; }   // ❖ kampanyalı ürüne sigorta paketi uygulanmaz
    const taban = it._nakitOverride !== undefined ? it._nakitOverride : (it.nakit || 0);
    const manuel = Math.max(0, (it.itemDisc || 0) - (it._campDisc || 0));
    it._campDisc = Math.max(0, taban - o.telefon);                      // kampanya (⌗/⎇) indirimi yerine paket indirimi
    it.itemDisc = manuel + it._campDisc;
  });
}
function sigortaSec(idx, yil) {
  const it = basket[idx]; if (!it || it._hizmet) return;
  if (yil && sigortaSecenekleri(it).some(x => x.yil === yil)) it._sigorta = yil; else delete it._sigorta;
  recalculateAllGroupCampaigns(); updateCartUI();
}
function sigortaSecimHtml(item, idx) {
  if (item._hizmet) return '<span style="font-size:.6rem;color:#0369a1;font-weight:700">🛡 Otomatik · 3P komisyonsuz</span>';
  const ops = sigortaSecenekleri(item);
  if (!ops.length) return '';
  if (item._projeNakit !== undefined) return '';
  // V11.90: premium görünüm — "🛡 SC+ 1Y · 17.500 ₺" / "🛡 SC+ 2Y · 18.500 ₺" (ayrıntı: dokununca / title)
  const btn = (y, t, sel, ipucu) => `<button type="button" class="sig-btn${sel ? ' sig-sec' : ''}${y ? '' : ' sig-yok'}" aria-pressed="${sel ? 'true' : 'false'}"${ipucu ? ` title="${ipucu}"` : ''} onclick="sigortaSec(${idx},${y})">${t}</button>`;
  return `<div class="sig-sec-kutu">` + btn(0, 'Yok', !item._sigorta, '')
    + ops.map(o => btn(o.yil, '🛡 SC+ ' + o.yil + 'Y <i>·</i> <b>' + fmt(o.paket) + '</b>', item._sigorta === o.yil, (o.yil === 1 ? 'Ekran Koruma (1 Yıl)' : 'Kazaen Kırılma (2 Yıl)'))).join('') + '</div>';
}
// V11.90: ana ürün listesinde sigortası olan (geçerli Bitiş + paket) cihaz için küçük 🛡 rozeti
function sigortaRozetHtml(p) {
  const ops = sigortaSecenekleriP(p); if (!ops.length) return '';
  const ip = ops.map(o => 'SC+ ' + o.yil + 'Y (' + (o.yil === 1 ? 'Ekran' : 'Kırılma') + ') ' + fmt(o.paket)).join(' · ');
  return '<span class="sig-rozet" title="Sigorta paketi var: ' + ip.replace(/"/g, '') + '">🛡 SC+</span>';
}
// ═══ /V11.89 ═══

// ─── GLOBAL GRUP HESAPLAMA MOTORU ──────────────────────────────
// Kurallar:
// PAP (esik=1, rol=ANY, ⎇): Her ürün kendi tutarını anında alır.
// KEA/IKILI/ANK (esik≥2, rol=A/B/C, ⎇ veya 🔒):
//   - esik kadar FARKLI ürün + FARKLI harfler → eşik sağlandı
//   - MAX tutar (tüm pill'ler aynı tutarı taşır) orantılı dağıtılır
// BILGI (✦): indirim yok
function recalculateAllGroupCampaigns() {
  sigortaSenkron();   // V11.89
  // Kampanya kaynaklı indirim (_campDisc) sıfırla; manuel indirim korunur
  // Proje fiyatı (_projeNakit) da sıfırla
  // ✅ Rev 9.2: eskiden bu blok `item._campaigns` dolu olmasını şart koşuyordu.
  // Basket.removeAt() kalan ürünlerin _campaigns'ini null'a çektiği için
  // (bkz. removeAt), bu şart silme sonrası HİÇ tutmuyor ve eski kampanya
  // indirimi (_campDisc/itemDisc) donmuş kalıyordu — bir ürün silindiğinde
  // sepette kalan diğer ürünün artık geçersiz olan indirimi kaybolmuyordu.
  // Koşul kaldırıldı: _campaigns yoksa zaten _campDisc de 0/undefined
  // olduğundan bu blok o üründe no-op çalışır, zararsızdır.
  basket.forEach(item => {
    delete item._krediPlan;   // V12.20: kredi destek planı her hesapta yeniden kurulur
    if (item._projeNakit !== undefined) {
      delete item._projeNakit; // proje override'ı kaldır, ham nakit geri döner
      delete item._projeGrup;
    }
    const manuelDisc = (item.itemDisc || 0) - (item._campDisc || 0);
    item._campDisc = 0;
    item.itemDisc  = Math.max(0, manuelDisc);
  });

  // Proje (❖) seçimlerini işle — esik=1 ise anında, esik>1 ise esik ürün gerekir
  // Önce tüm proje gruplarının eşiklerini kontrol et
  const projeGrupSecili = {}; // grup → [{bi, camp, ci}]
  basket.forEach((item, bi) => {
    if (!item._campaigns || !item._selectedCamps) return;
    Object.entries(item._selectedCamps).forEach(([ci, sel]) => {
      if (!sel) return;
      const camp = item._campaigns[parseInt(ci)];
      if (!camp || camp.tip !== 'proje') return;
      const g = camp.grup || 'PROJE';
      if (!projeGrupSecili[g]) projeGrupSecili[g] = [];
      projeGrupSecili[g].push({ bi, camp, ci: parseInt(ci), item });
    });
  });

  Object.entries(projeGrupSecili).forEach(([grup, secimler]) => {
    const esik = secimler[0].camp.esik || 1;

    if (esik === 1) {
      // Anında uygula (tutar=0 → hediye ürünü, yine de _projeNakit set edilir)
      secimler.forEach(s => {
        if (s.camp.kredi) {   // V12.20: kredi desteği fiyat değil ödeme planı — nakit/prim tabanı değişmez
          s.item._krediPlan = { ...s.camp.kredi, tutar: s.camp.tutar };
          if (!s.item._pendingGroups) s.item._pendingGroups = {};
          s.item._pendingGroups[grup] = false;
          return;
        }
        if (s.camp.tutar >= 0) {
          s.item._projeNakit = s.camp.tutar;
          s.item._projeGrup  = s.camp.grup || grup; // SATIR İND. etiketi için
          s.item._campDisc   = 0;
          s.item.itemDisc    = 0;
        }
        if (!s.item._pendingGroups) s.item._pendingGroups = {};
        s.item._pendingGroups[grup] = false;
      });
      return;
    }

    // Esikli: esik kadar farklı ürün + farklı rol gerekir
    const farkliRoller = new Set(secimler.map(s => s.camp.rol || 'ANY'));
    const farkliUrunler = new Set(secimler.map(s => s.bi));
    const esikSaglandi = farkliUrunler.size >= esik &&
      (secimler.every(s => !s.camp.rol || s.camp.rol === 'ANY') || farkliRoller.size >= esik);

    secimler.forEach(s => {
      if (!s.item._pendingGroups) s.item._pendingGroups = {};
      if (esikSaglandi && s.camp.tutar >= 0) {
        s.item._projeNakit = s.camp.tutar;
        s.item._projeGrup  = s.camp.grup || grup; // SATIR İND. etiketi için
        s.item._campDisc   = 0;
        s.item.itemDisc    = 0;
        s.item._pendingGroups[grup] = false;
      } else {
        // Eşik sağlanmadı → pending (sarı)
        s.item._pendingGroups[grup] = true;
      }
    });
  });

  // Bağımsız (⌗) seçimlerini işle: anında indirim (PAP gibi), diğer kampanyalardan bağımsız
  basket.forEach(item => {
    if (!item._campaigns || !item._selectedCamps) return;
    Object.entries(item._selectedCamps).forEach(([ci, sel]) => {
      if (!sel) return;
      const camp = item._campaigns[parseInt(ci)];
      if (!camp || camp.tip !== 'bagimsiz') return;
      if (item._sigorta) return;   // V11.89: sigorta paketi fiyatı kesin
      if (item._projeNakit !== undefined && item._projeGrup) return;   // V11.69: ❖ ürün firmaya ödenir → mağaza kartı (⌗) indirimi uygulanmaz
      const pay = camp.tutar || 0;
      if (pay > 0) {
        item.itemDisc  = (item.itemDisc  || 0) + pay;
        item._campDisc = (item._campDisc || 0) + pay;
      }
      if (!item._pendingGroups) item._pendingGroups = {};
      item._pendingGroups['BAGIMSIZ'] = false;
    });
  });

  // V11.67: bir ürün aynı anda en fazla BİR eşikli (esik≥2) birleşen (⎇) gruba girer. Elle/eski kayıttan iki grup seçili gelirse
  // tutarı yüksek olan (eşitte grup adı alfabetik) kalır, ötekinin seçimi kapanır. Eşiksiz (PAP) etkilenmez.
  basket.forEach(item => {
    if (!item._campaigns || !item._selectedCamps) return;
    const es = Object.keys(item._selectedCamps).filter(ci => item._selectedCamps[ci] && (c => c && c.tip === 'birlesen' && (c.esik || 1) >= 2)(item._campaigns[parseInt(ci)]));
    const gruplar = [...new Set(es.map(ci => item._campaigns[parseInt(ci)].grup))];
    if (gruplar.length < 2) return;
    gruplar.sort((x, y) => {
      const tx = Math.max(...es.filter(ci => item._campaigns[parseInt(ci)].grup === x).map(ci => item._campaigns[parseInt(ci)].tutar || 0));
      const ty = Math.max(...es.filter(ci => item._campaigns[parseInt(ci)].grup === y).map(ci => item._campaigns[parseInt(ci)].tutar || 0));
      return ty - tx || (x < y ? -1 : 1);
    });
    es.forEach(ci => { if (item._campaigns[parseInt(ci)].grup !== gruplar[0]) delete item._selectedCamps[ci]; });
  });

  // Tüm seçili pill'leri grup bazında topla
  // { 'PAP': [{basketIdx, campIdx, camp, item}], 'KEA': [...], ... }
  const grupSecimler = {};
  basket.forEach((item, bi) => {
    if (!item._campaigns || !item._selectedCamps) return;
    Object.entries(item._selectedCamps).forEach(([ci, sel]) => {
      if (!sel) return;
      const camp = item._campaigns[parseInt(ci)];
      if (!camp || camp.tip === 'bilgi' || camp.tip === 'proje' || camp.tip === 'bagimsiz') return;
      const g = camp.grup || 'DIGER';
      if (!grupSecimler[g]) grupSecimler[g] = [];
      grupSecimler[g].push({ basketIdx: bi, campIdx: parseInt(ci), camp, item });
    });
  });

  // Grup → zorunlu rol haritası (Rev V11, örn. "(3/C^Y)" → Y zorunlu).
  // Sepetteki TÜM ürünlerin TÜM kampanya tanımlarından çıkarılır — sadece
  // seçili/aktif olanlardan değil, çünkü zorunluluk bilgisi ürünün kendi
  // açıklama metninde taşınır (bkz. _buildCampObj → mustRol).
  const grupMustRol = {};
  basket.forEach(item => {
    if (!item._campaigns) item._campaigns = parseCampaigns(item.aciklama || '');
    (item._campaigns || []).forEach(camp => {
      if (camp && camp.mustRol && camp.grup) grupMustRol[camp.grup] = camp.mustRol;
    });
  });

  // Her grup için hesapla
  Object.entries(grupSecimler).forEach(([grup, secimler]) => {
    const esik = secimler[0]?.camp?.esik || 1;

    // ── PAP (esik=1, parantez yok) ──────────────────────────────
    // Her seçim bağımsız → o ürünün pill tutarını direkt uygula
    if (esik === 1) {
      secimler.forEach(s => {
        const pay = s.camp.tutar || 0;
        if (pay <= 0) return;
        s.item.itemDisc  = (s.item.itemDisc  || 0) + pay;
        s.item._campDisc = (s.item._campDisc || 0) + pay;
        if (!s.item._pendingGroups) s.item._pendingGroups = {};
        s.item._pendingGroups[grup] = false; // anında aktif
      });
      return;
    }

    // ── Gruplu kampanya (esik≥2) ─────────────────────────────────
    // Birden fazla tur oluşabilir:
    //   Tur-1: KEA(2/A) + KEA(2/B) → tamamlandı, 3k dağıtıldı
    //   Tur-2: KEA(2/A) + KEA(2/B) → tamamlandı, 3k dağıtıldı
    // Her tur bağımsız olarak kendi indirimini uygular.
    // Tur oluşturma: seçimler ürün bazında tekilleştirildikten sonra
    // sıralı olarak esik'lik gruplara bölünür; her gruba farklı harf kontrolü yapılır.
    const secimlerByUrun = new Map();
    secimler.forEach(s => {
      if (!secimlerByUrun.has(s.basketIdx)) secimlerByUrun.set(s.basketIdx, s);
    });
    const tekliSecimler = [...secimlerByUrun.values()];
    const tumRoller     = tekliSecimler.map(s => s.camp.rol || 'ANY');
    const hepsiANY      = tumRoller.every(r => r === 'ANY');

    // Tamamlanan turları greedy bul
    // Her turda: esik kadar seçim, hepsinin rolü farklı olmalı
    const tamamlananCiftler = [];
    if (hepsiANY) {
      // Rol yoksa sıralı böl
      for (let i = 0; i + esik <= tekliSecimler.length; i += esik) {
        tamamlananCiftler.push(tekliSecimler.slice(i, i + esik));
      }
    } else {
      // Rol var — greedy tur oluştur
      // Her turda kullanılan harfleri takip et, aynı harfi aynı turda kullanma
      let kalan = [...tekliSecimler];
      while (kalan.length >= esik) {
        const tur = [];
        const turHarfleri = new Set();
        const bekleyenler = [];
        for (const s of kalan) {
          const r = s.camp.rol || 'ANY';
          if (tur.length < esik && (r === 'ANY' || !turHarfleri.has(r))) {
            tur.push(s);
            if (r !== 'ANY') turHarfleri.add(r);
          } else {
            bekleyenler.push(s);
          }
        }
        if (tur.length === esik) {
          tamamlananCiftler.push(tur);
          kalan = bekleyenler;
        } else {
          break; // Tur tamamlanamadı
        }
      }
    }

    // ── Zorunlu rol kontrolü (Rev V11) ──────────────────────────────
    // grup için zorunlu bir rol tanımlıysa (örn. KMILE için Y zorunlu),
    // o rolü İÇERMEYEN turlar geçersiz sayılır: indirim uygulanmaz ve
    // ilgili ürünler pending (sarı) kalır — "Çamaşır+Buzdolabı+Fırın"
    // seçilse de Kurutma Makinesi (rol Y) sepette/turda yoksa kampanya
    // aktif olmaz.
    const mustRol = grupMustRol[grup] || null;
    const gecerliCiftler = mustRol
      ? tamamlananCiftler.filter(c => c.some(cs => (cs.camp.rol || 'ANY') === mustRol))
      : tamamlananCiftler;

    // Pending durumu güncelle
    tekliSecimler.forEach(s => {
      if (!s.item._pendingGroups) s.item._pendingGroups = {};
      const tamamlandi = gecerliCiftler.some(c => c.some(cs => cs.basketIdx === s.basketIdx));
      s.item._pendingGroups[grup] = !tamamlandi;
    });

    const grupTutar = Math.max(...secimler.map(s => s.camp.tutar || 0));
    if (grupTutar <= 0) return;

    // Her tamamlanan (ve zorunlu rolü sağlayan) çift için orantılı dağıtım yap
    gecerliCiftler.forEach(cift => {
      const ciftUrunler = cift.map(s => s.basketIdx);
      const ciftNakit   = ciftUrunler.reduce((acc, bi) => acc + (basket[bi]?.nakit || 0), 0);
      if (ciftNakit <= 0) {
        const esitPay = Math.round(grupTutar / ciftUrunler.length);
        ciftUrunler.forEach(bi => {
          basket[bi].itemDisc  = (basket[bi].itemDisc  || 0) + esitPay;
          basket[bi]._campDisc = (basket[bi]._campDisc || 0) + esitPay;
        });
      } else {
        let dagitilan = 0;
        ciftUrunler.forEach((bi, i) => {
          const urun    = basket[bi];
          const agirlik = urun.nakit / ciftNakit;
          const pay     = i === ciftUrunler.length - 1
            ? grupTutar - dagitilan
            : Math.round(agirlik * grupTutar);
          urun.itemDisc  = (urun.itemDisc  || 0) + pay;
          urun._campDisc = (urun._campDisc || 0) + pay;
          dagitilan += pay;
        });
      }
    });
  });
  sigortaFiyatUygula();   // V11.89: paket fiyatı tüm kampanyalardan sonra, kesin
  saveBasket();
}

function clearAllCampaigns(idx) {
  const item = basket[idx];
  if (!item) return;
  item._selectedCamps = {};
  item._pendingGroups = {};
  // kampanya indirimini sıfırla, manuel kalsın
  const manuelDisc = (item.itemDisc || 0) - (item._campDisc || 0);
  item._campDisc = 0;
  item.itemDisc  = Math.max(0, manuelDisc);
  recalculateAllGroupCampaigns();
  updateCartUI();
}

// Kampanya pilllerini HTML olarak render et
// Durumlar: seçili(yeşil), pending(sarı), normal(grup renginde), devre dışı(soluk)
// ── Rol Rozet Renkleri ───────────────────────────────────────
const CAMP_ARA_ROL_RENK = {
  'A':{ bg:'#dbeafe', color:'#1e40af', border:'#93c5fd' },
  'B':{ bg:'#d1fae5', color:'#065f46', border:'#6ee7b7' },
  'C':{ bg:'#fce7f3', color:'#9d174d', border:'#f9a8d4' },
  'D':{ bg:'#fef3c7', color:'#92400e', border:'#fcd34d' },
  'E':{ bg:'#e0e7ff', color:'#3730a3', border:'#a5b4fc' },
  'F':{ bg:'#ffedd5', color:'#9a3412', border:'#fdba74' },
  'G':{ bg:'#f3e8ff', color:'#6b21a8', border:'#d8b4fe' },
  'H':{ bg:'#ecfdf5', color:'#065f46', border:'#34d399' },
};
function _rolRozetHTML(rol) {
  if (!rol) return '';
  const r = CAMP_ARA_ROL_RENK[rol] || { bg:'#f1f5f9', color:'#475569', border:'#cbd5e1' };
  return '<span style="display:inline-block;margin-left:4px;padding:1px 6px;border-radius:10px;'
    + 'font-size:.55rem;font-weight:800;letter-spacing:.04em;'
    + 'background:' + r.bg + ';color:' + r.color + ';border:1px solid ' + r.border + ';'
    + 'vertical-align:middle;white-space:nowrap">' + rol + '</span>';
}

function renderCampaignPills(item, idx) {
  if (!item.aciklama || item.aciklama === '-') return '';
  if (!item._campaigns)     item._campaigns    = parseCampaigns(item.aciklama);
  if (!item._campaigns.length) return '';
  if (!item._selectedCamps) item._selectedCamps = {};
  if (!item._pendingGroups) item._pendingGroups = {};

  // Seçim durumu tespiti
  const itemHasKilitli  = Object.entries(item._selectedCamps).some(
    ([ci, sel]) => sel && item._campaigns[parseInt(ci)]?.tip === 'kilitli'
  );
  const itemHasBirlesen = Object.entries(item._selectedCamps).some(
    ([ci, sel]) => sel && item._campaigns[parseInt(ci)]?.tip === 'birlesen'
  );

  // Renk paleti — her grup sabit renk
  const PAL = {
    PAP:   { sel:'#166534', unsel:'#15803d', line:'#bbf7d0', bg:'#f0fdf4' },
    KEA:   { sel:'#1e40af', unsel:'#1d4ed8', line:'#bfdbfe', bg:'#eff6ff' },
    KM:    { sel:'#9a3412', unsel:'#c2410c', line:'#fed7aa', bg:'#fff7ed' },
    IKILI: { sel:'#6b21a8', unsel:'#7e22ce', line:'#e9d5ff', bg:'#faf5ff' },
    ANK:   { sel:'#9f1239', unsel:'#be123c', line:'#fecdd3', bg:'#fff1f2' },
    BILGI: { sel:'#5b21b6', unsel:'#6d28d9', line:'#ddd6fe', bg:'#f5f3ff' },
    DIGER: { sel:'#1e293b', unsel:'#334155', line:'#e2e8f0', bg:'#f8fafc' },
    PROJE:    { sel:'#6b21a8', unsel:'#7e22ce', line:'#e9d5ff', bg:'#faf5ff' },
    BAGIMSIZ: { sel:'#0f766e', unsel:'#0d9488', line:'#99f6e4', bg:'#f0fdfa' },
  };

  const pills = item._campaigns.map((camp, ci) => {
    const sel     = !!item._selectedCamps[ci];
    const locked  = camp.tip === 'kilitli';
    const pending = sel && (item._pendingGroups[camp.grup] === true);
    const isBilgi = camp.tip === 'bilgi' || camp.grup === 'BILGI';
    const pal     = PAL[camp.grup] || PAL.DIGER;

    // Devre dışı: tür çakışması VEYA aynı üründe başka 🔒 zaten seçiliyse
    const itemHasProje    = Object.entries(item._selectedCamps).some(
      ([ci2, sel2]) => sel2 && item._campaigns[parseInt(ci2)]?.tip === 'proje'
    );
    const itemHasBagimsiz = Object.entries(item._selectedCamps).some(
      ([ci2, sel2]) => sel2 && item._campaigns[parseInt(ci2)]?.tip === 'bagimsiz'
    );
    // Aynı üründe aynı proje grubundan zaten seçili mi?
    const ayniProjeGrupVar = camp.tip === 'proje' && !sel && Object.entries(item._selectedCamps).some(([ci2,s2]) => {
      if (!s2) return false;
      const c2 = item._campaigns[parseInt(ci2)];
      return c2 && c2.tip === 'proje' && c2.grup === camp.grup;
    });
    const disabled = !sel && !isBilgi && (
      (itemHasKilitli  && camp.tip === 'birlesen') ||
      (itemHasBirlesen && camp.tip === 'kilitli') ||
      // aynı üründe başka 🔒 seçiliyse diğer 🔒'lar disable — radio-button davranışı
      // (grup fark etmez — bir üründe yalnızca tek 🔒 aktif olabilir)
      (camp.tip === 'kilitli' && itemHasKilitli) ||
      (itemHasProje    && camp.tip !== 'proje')    ||   // proje seçiliyken diğerleri devre dışı
      (!itemHasProje   && camp.tip === 'proje' && (itemHasKilitli || itemHasBirlesen)) ||
      (itemHasBagimsiz && camp.tip === 'bagimsiz') ||   // aynı üründe 2. ⌗ engelle
      ayniProjeGrupVar                                   // aynı proje grubundan 2. seçim engelle
      // NOT: ⌗ 🔒 ve ⎇ ile birlikte seçilebilir — onları disable etmez
    );

    // Tutar formatı
    const tutarVal = camp.tutar || 0;
    const tutarStr = tutarVal > 0 && !isBilgi
      ? (tutarVal >= 1000 ? (tutarVal/1000).toFixed(tutarVal%1000===0?0:1)+'k' : tutarVal) + _tlSym()
      : '';

    // Harf rozeti
    const harfStr = (camp.rol && camp.rol !== 'ANY' && !sel)
      ? ' · ' + camp.rol : '';

    // Label: tarih ve eşik/rol parantezi temizlenmiş
    const metinTemiz = camp.metin
      .replace(/\s*\[\d{2}\.\d{2}\.\d{2,4}\]\s*/g, '')
      .replace(/\s*\(\d+\/[A-Z]\)\s*/g, '')
      .trim();
    const label = camp.kredi
      ? _esc('🏦 ' + camp.kredi.kurum + ' ' + camp.kredi.plan + ' · %' + String(camp.kredi.destek).replace('.', ',') + ' destek')
      : _esc(metinTemiz.length > 26 ? metinTemiz.slice(0,24) + '…' : metinTemiz);

    // Kalan eşik hesabı
    const esikGerekli = camp.esik || 1;
    let esikSecilen = 0;
    if (esikGerekli >= 2) {
      const _b = (typeof basket !== 'undefined' ? basket : []);
      const sepBiSet = new Set();
      _b.forEach((bi2, biIdx) => {
        if (!bi2._selectedCamps || !bi2._campaigns) return;
        Object.entries(bi2._selectedCamps).forEach(([ci2, s2]) => {
          if (!s2) return;
          const c2 = bi2._campaigns[parseInt(ci2)];
          if (c2 && c2.grup === camp.grup) sepBiSet.add(biIdx);
        });
      });
      esikSecilen = sepBiSet.size;
    }
    const kalanEsik = Math.max(0, esikGerekli - esikSecilen);

    // V11.67: bu üründe BAŞKA bir eşikli ⎇ grup seçiliyse bu pill soluk görünür + "KEA seçili" notu (tıklanırsa takas olur)
    const dislayan = (!sel && camp.tip === 'birlesen' && (camp.esik || 1) >= 2)
      ? (() => { const x = Object.keys(item._selectedCamps || {}).find(ci2 => { if (!item._selectedCamps[ci2]) return false; const c2 = item._campaigns[parseInt(ci2)]; return c2 && c2.tip === 'birlesen' && (c2.esik || 1) >= 2 && c2.grup !== camp.grup; }); return x === undefined ? '' : item._campaigns[parseInt(x)].grup; })()
      : '';

    // Stil
    let style;
    if (isBilgi) {
      style = `background:${pal.bg};color:${pal.unsel};border-bottom:1.5px solid ${pal.line};opacity:.75;cursor:default;`;
    } else if (disabled) {
      style = `background:#1e293b;color:#94a3b8;border-bottom:1.5px solid #334155;opacity:.28;cursor:not-allowed;`;
    } else if (sel && pending) {
      style = `background:rgba(251,191,36,.18);color:#b45309;border-bottom:2px solid #f59e0b;font-weight:700;cursor:pointer;`;
    } else if (sel) {
      style = `background:#dcfce7;color:${pal.sel};border-bottom:2px solid #4ade80;font-weight:800;text-decoration:line-through;text-decoration-color:#4ade80;cursor:pointer;`;
    } else {
      const tarihDolmus = camp.sonTarih && new Date() > camp.sonTarih;
      style = tarihDolmus
        ? `background:#f1f5f9;color:#94a3b8;border-bottom:1.5px solid #e2e8f0;font-weight:600;cursor:not-allowed;text-decoration:line-through;opacity:.55;`
        : `background:${pal.bg};color:${pal.unsel};border-bottom:1.5px solid ${pal.line};font-weight:600;cursor:pointer;` + (dislayan ? 'opacity:.55;filter:saturate(.35);' : '');
    }

    const baseStyle = `display:inline-flex;align-items:center;gap:3px;padding:3px 9px 4px;`
      + `border-radius:4px 4px 0 0;font-size:.60rem;white-space:nowrap;`
      + `margin:0 3px 0 0;transition:opacity .15s,background .15s;border:none;font-family:inherit;`;

    const isProje    = camp.tip === 'proje';
    const isBagimsiz = camp.tip === 'bagimsiz';
    const icon = isBilgi              ? '✦'
      : isProje && sel && !pending    ? '✓'
      : isProje && sel && pending     ? '⏳'
      : isProje                       ? ''     // V11.90: ❖ ikonu etiketin SONUNA gelir ("EA+SFS 32.299❖")
      : isBagimsiz                    ? '⌗'
      : sel && !pending               ? '✓'
      : sel && pending                ? '⏳'
      : locked                        ? '🔒'
      : '⎇';

    // Eşik rozeti: seçilmemiş→xN, pending→+N
    let pillRozet = '';
    if (!isBilgi && esikGerekli >= 2) {
      if (sel && pending && kalanEsik > 0) {
        pillRozet = `<span style="font-size:.50rem;background:#d97706;color:#fff;padding:1px 4px;border-radius:3px;font-weight:800;margin-left:3px;flex-shrink:0">+${kalanEsik}</span>`;
      } else if (!sel && dislayan) {
        pillRozet = `<span style="font-size:.48rem;font-weight:700;background:#e2e8f0;color:#475569;padding:1px 6px;border-radius:99px;margin-left:3px;flex-shrink:0">${_esc(dislayan)} seçili</span>`;
      } else if (!sel) {
        pillRozet = `<span style="font-size:.48rem;background:rgba(0,0,0,.10);color:inherit;padding:1px 4px;border-radius:3px;font-weight:700;margin-left:2px;opacity:.75;flex-shrink:0">x${esikGerekli}</span>`;
      }
    }

    // Arama noktası — pill içi, camp-ara-btn class ile event delegation'a dahil
    const searchDot = (()=>{
      if (!['birlesen','kilitli','proje'].includes(camp.tip)) return '';
      if (!camp.tutar||camp.tutar<=0||!camp.esik||camp.esik<2) return '';
      if (camp.sonTarih && new Date()>camp.sonTarih) return '';
      const sc2=item._selectedCamps||{}, pg2=item._pendingGroups||{};
      const secili2=!!(sc2[ci]||sc2[String(ci)]||sc2[Number(ci)]);
      const pend2=secili2&&(pg2[camp.grup]===true);
      if (secili2&&!pend2) return '';
      const gr2=(camp.grup||'').toUpperCase(), es2=camp.esik;
      const mr2=(camp.rol||'ANY').toUpperCase();
      const dotBg=pend2?'rgba(217,119,6,.35)':isProje?'rgba(109,40,217,.3)':'rgba(30,64,175,.3)';
      const dotColor=pend2?'#fcd34d':isProje?'#c4b5fd':'#93c5fd';
      return `<span class="camp-ara-btn" data-grup="${_esc(gr2)}" data-esik="${es2}" data-exclude-rol="${_esc(mr2)}"
        title="${_esc(gr2)} eşik tamamlayıcı ürünleri ara"
        style="display:inline-flex;align-items:center;justify-content:center;
          width:13px;height:13px;border-radius:50%;
          background:${dotBg};color:${dotColor};
          cursor:pointer;font-size:.45rem;flex-shrink:0;
          margin-left:4px;line-height:1;
          border:1px solid ${dotColor};opacity:.85">🔍</span>`;
    })();

    const tarihDolmus2 = camp.sonTarih && new Date() > camp.sonTarih;
    const clickAttr = (!disabled && !isBilgi && !tarihDolmus2)
      ? ` onclick="toggleCampaign(${idx},${ci})"` : '';

    // ── Bilgi (✦) — buton değil, zarif metin etiketi ─────────────────
    if (isBilgi) {
      return `<span title="${_esc(camp.metin)}" `
        + `style="display:inline-flex;align-items:center;gap:3px;`
        + `padding:2px 7px 3px;border-radius:4px;font-size:.60rem;white-space:nowrap;`
        + `margin:0 3px 0 0;font-family:inherit;font-weight:500;`
        + `background:transparent;color:${pal.unsel};opacity:.70;`
        + `border-bottom:1px dashed ${pal.line};letter-spacing:.01em;pointer-events:none;">`
        + `<span style="font-size:.58rem;opacity:.8">✦</span>`
        + `<span>${label}</span>`
        + `</span>`;
    }

    return `<button type="button"${clickAttr} title="${_esc(camp.metin)}" `
      + `style="${baseStyle}${style}">`
      + (icon ? `<span style="font-size:.68rem;line-height:1">${icon}</span>` : '')
      + `<span style="margin-left:1px">${label}</span>`
      + (isProje && !camp.kredi ? `<span style="font-size:.68rem;line-height:1">❖</span>` : '')
      + pillRozet
      + searchDot
      + `</button>`;
  }).join('');

  // Özet satırı — pending iken kaç eşik eksik dinamik hesapla
  const campDisc = item._campDisc || 0;
  const projeAktifPill = item._projeNakit !== undefined;
  const secilenSayi = Object.values(item._selectedCamps).filter(Boolean).length;
  let pendingSummaryText = '⏳ eşik bekleniyor';
  if (secilenSayi > 0 && campDisc === 0 && !projeAktifPill) {
    const pendingEntry = Object.entries(item._selectedCamps).find(([ci2, s2]) => {
      if (!s2) return false;
      const c2 = item._campaigns?.[parseInt(ci2)];
      return c2 && item._pendingGroups?.[c2.grup] === true;
    });
    if (pendingEntry) {
      const pc = item._campaigns?.[parseInt(pendingEntry[0])];
      if (pc) {
        const _b2 = (typeof basket !== 'undefined' ? basket : []);
        const pSet = new Set();
        _b2.forEach((bi3, biIdx3) => {
          if (!bi3._selectedCamps || !bi3._campaigns) return;
          Object.entries(bi3._selectedCamps).forEach(([ci3, s3]) => {
            if (!s3) return;
            const c3 = bi3._campaigns[parseInt(ci3)];
            if (c3 && c3.grup === pc.grup) pSet.add(biIdx3);
          });
        });
        const kalan3 = Math.max(0, (pc.esik || 2) - pSet.size);
        if (kalan3 > 0) pendingSummaryText = `⏳ ${kalan3} eşik eklenmelidir`;
      }
    }
  }
  const summaryRow = secilenSayi > 0
    ? `<div style="display:flex;align-items:center;gap:5px;margin-top:3px">`
      + (item._krediPlan
        ? `<span style="font-size:.57rem;background:#dcfce7;color:#15803d;border-radius:3px;padding:1px 7px;font-weight:700">✓ 🏦 ${_esc(item._krediPlan.kurum)} ${_esc(item._krediPlan.plan)} · ödeme planı seçildi</span>`
        : projeAktifPill
        ? (() => {
            // Satır özeti: "❖ EA+SFS · 159.999 TL" — kimlik + fiyat birlikte
            const grupEtiketi = (item._projeGrup || 'Proje').replace(/\s+[\d.,\[\]\s]+.*$/, '').trim() || 'Proje';
            const fiyatStr = item._projeNakit !== undefined ? fmt(item._projeNakit) : '';
            return `<span style="font-size:.57rem;background:#dcfce7;color:#15803d;border-radius:3px;padding:1px 7px;font-weight:700">✓ ${grupEtiketi} · ${fiyatStr}</span>`;
          })()
        : campDisc > 0
          ? `<span style="font-size:.57rem;background:#dcfce7;color:#15803d;border-radius:3px;padding:1px 7px;font-weight:700">✓ -${campDisc>=1000?(campDisc/1000).toFixed(campDisc%1000===0?0:1)+'k':campDisc}${_tlSym()}</span>`
          : `<span style="font-size:.57rem;background:rgba(251,191,36,.2);color:#b45309;border-radius:3px;padding:1px 7px;font-weight:600;border:1px solid rgba(245,158,11,.3)">${pendingSummaryText}</span>`)
      + `<button type="button" onclick="clearAllCampaigns(${idx})" `
        + `style="margin-left:auto;padding:1px 7px;border-radius:3px;font-size:.54rem;cursor:pointer;`
        + `background:#fee2e2;border:none;color:#dc2626;font-family:inherit;font-weight:700">✕</button>`
      + `</div>`
    : '';

  return `<div style="margin-top:4px;line-height:2">${pills}${summaryRow}</div>`;
}

function setItemDisc(idx, val) {
  // Manuel indirim girişi: kampanya indirimini (_campDisc) koru, üstüne ekle
  const item = basket[idx];
  if (!item) return;
  const campDisc = item._campDisc || 0;
  const manuelVal = Math.max(0, parseFloat(val) || 0);
  // Toplam itemDisc = manuel + kampanya
  item.itemDisc = campDisc + manuelVal;
  // ✅ Rev 9.2: recalculate manuel kısmı (itemDisc - campDisc farkından) doğru
  // şekilde geri çıkarıp koruyor, ardından kampanya payını güncel sepete göre
  // tazeler — saveBasket() zaten recalculate içinde çağrılıyor.
  recalculateAllGroupCampaigns();
  updateCartUI();
  // Panel güncelleme
  const totalItemDisc = Basket.totalItemDisc();
  const panel = document.getElementById('cart-disc-panel');
  if (panel) {
    const span = panel.querySelector('span');
    if (span && totalItemDisc > 0) span.textContent = 'Toplam satır ind: ' + fmt(totalItemDisc);
  }
}

function setNakitOverride(idx, val) {
  const item = basket[idx];
  if (!item) return;
  const parsed = parseFloat(val);
  if (!val || val === '' || isNaN(parsed)) {
    // Boş bırakılınca override kaldır
    delete item._nakitOverride;
  } else {
    item._nakitOverride = Math.max(0, parsed);
  }
  // ✅ Rev 9.2: tutarlılık için diğer sepet-değişikliği yollarıyla aynı
  // desende kampanyaları tazele (saveBasket() içeride çağrılıyor).
  recalculateAllGroupCampaigns();
  updateCartUI();
}

function toggleCartDiscPanel() {
  const panel = document.getElementById('cart-disc-panel');
  if (!panel) return;
  const isOpen = panel.dataset.open === '1';
  if (isOpen) {
    // Sadece manuel girişleri sıfırla — kampanya indirimlerini koru
    basket.forEach(i => {
      const campDisc = i._campDisc || 0;
      i.itemDisc = campDisc; // sadece kampanya kısmını bırak
    });
    saveBasket();
    window._cartDiscOpen = false;
  } else {
    window._cartDiscOpen = true;
  }
  updateCartUI();
}

// =============================================================
// SEPET ARAYÜZÜ (hatalı karakterler temizlenmiş)
// =============================================================
// ═══════════════════════════════════════════════════════════════
// SEPET UI — Katman Ayrımı
// updateCartUI() → render fonksiyonlarını çağırır
// _buildAdminCartHTML() — Admin görünümü
// _buildUserCartHTML()  — Satış kullanıcısı görünümü
// ═══════════════════════════════════════════════════════════════

function updateCartUI() {
  const ce = document.getElementById('cart-count');
  if (ce) ce.innerText = basket.length;
  // Alt bar sepet rozeti
  const tabBadge = document.getElementById('tab-cart-badge');
  if (tabBadge) {
    if (basket.length > 0) {
      tabBadge.textContent = basket.length;
      tabBadge.style.display = 'flex';
    } else {
      tabBadge.style.display = 'none';
    }
  }
  const badge = document.getElementById('cart-modal-count');
  if (badge) badge.textContent = basket.length + ' ürün';
  const area = document.getElementById('cart-table-area');
  if (!area) return;

  if (!basket.length) {
    area.innerHTML = '<div class="empty-cart"><span class="empty-cart-icon">🛒</span>Sepetiniz boş</div>';
    try { renderEnIyiUyari(); } catch (e) { /* yoksay */ }
    try { window.Prim && window.Prim.sepetKocluk(); } catch (_e) { /* V12 */ }
    return;
  }

  area.innerHTML = isNakitSepet() ? _buildAdminCartHTML() : _buildUserCartHTML();
  try { window.Prim && window.Prim.sepetKocluk(); } catch (_e) { /* V12: sepet koçluğu */ }
  try { if (typeof checkUpsellOpportunities === 'function') checkUpsellOpportunities(); } catch (e) { /* yoksay */ }
  try { renderEnIyiUyari(); } catch (e) { console.warn('en iyi uyarı:', e); }
}

// ── Admin sepet HTML ─────────────────────────────────────────
function _buildAdminCartHTML() {
  const t = Basket.totals();
  const totalItemDisc = Basket.totalItemDisc();
  let rows = '';

  basket.forEach((item, idx) => {
    const itemDisc    = item.itemDisc || 0;
    const projeAktif  = item._projeNakit !== undefined;
    const hasOverride = item._nakitOverride !== undefined;
    // Alt toplam metodu: liste bazı + proje farkı
    const listeBase    = hasOverride ? item._nakitOverride : item.nakit;
    const efektifFiyat = projeAktif
                       ? listeBase + (item._projeNakit - listeBase)  // = item._projeNakit
                       : listeBase;
    const nakitNet    = Math.max(0, efektifFiyat - (projeAktif || hasOverride ? 0 : itemDisc));
    const hasDisc     = !projeAktif && !hasOverride && itemDisc > 0;

    rows += `<tr class="${hasDisc ? 'row-has-disc' : ''}${projeAktif ? ' row-proje-aktif' : ''}${hasOverride ? ' row-override-aktif' : ''}">
      <td style="width:30px; text-align:center;">
        <input type="checkbox" class="cart-item-checkbox" value="${idx}" style="width:18px; height:18px; cursor:pointer;">
      <\/td>
      <td><span class="product-name" style="font-size:.74rem">${item.urun}</span><\/td>
      <td class="${item.stok === 0 ? 'cart-stok-0' : ''}" style="font-size:.71rem">${item._hizmet ? '—' : item.stok}<\/td>
      <td style="max-width:150px;vertical-align:middle">
        ${renderCampaignPills(item, idx)}${sigortaSecimHtml(item, idx)}
      <\/td>
      <td style="padding:3px 5px;vertical-align:middle">
        <div style="display:flex;align-items:center;gap:2px">
          <input type="number" class="item-nakit-override" data-idx="${idx}"
            value="${hasOverride ? item._nakitOverride : ''}"
            placeholder="${item.nakit}"
            onblur="setNakitOverride(${idx},this.value)"
            onkeydown="if(event.key==='Enter'){setNakitOverride(${idx},this.value);this.blur()}"
            style="width:72px;padding:3px 5px;
              border:1.5px solid ${hasOverride ? '#f97316' : projeAktif ? '#c4b5fd' : 'var(--border)'};
              border-radius:5px;font-size:.68rem;text-align:right;font-family:inherit;
              background:${hasOverride ? '#fff7ed' : projeAktif ? '#f5f3ff' : 'var(--surface)'};
              color:${hasOverride ? '#c2410c' : projeAktif ? '#7c3aed' : 'var(--text-1)'};
              font-weight:${hasOverride || projeAktif ? '700' : '400'}">
          ${hasOverride ? `<button onclick="setNakitOverride(${idx},'')" style="background:none;border:none;color:#f97316;cursor:pointer;padding:1px;font-size:.75rem" title="Sıfırla">✕</button>` : ''}
        </div>
      <\/td>
      <td style="padding:4px 6px">
        ${projeAktif
          ? (() => {
              // SATIR İND. kısmına indirim tutarı değil kampanya kimliği (grup) gösterilir
              // Örn: EA+SFS 159.999 → "❖ EA+SFS"
              const grupEtiketi = (item._projeGrup || 'Proje').replace(/\s+[\d.,\[\]\s]+.*$/, '').trim() || 'Proje';
              return `<span style="
                display:inline-flex;align-items:center;gap:3px;
                font-size:.60rem;color:#7c3aed;font-weight:700;
                background:#f5f3ff;border:1px solid #c4b5fd;
                border-radius:5px;padding:2px 7px;white-space:nowrap;
                letter-spacing:.01em">${item._hizmet ? '🛡 ' + grupEtiketi : grupEtiketi + '❖'}</span>`;
            })()
          : `<div style="display:flex;align-items:center;gap:3px">
          <input type="number" class="item-disc-input" data-idx="${idx}" min="0" value="${Math.max(0,(itemDisc||0)-(item._campDisc||0)) || ''}" placeholder="ind."
            onblur="setItemDisc(${idx}, this.value)"
            onkeydown="if(event.key==='Enter'){setItemDisc(${idx}, this.value); this.blur()}"
            style="width:52px;padding:3px 4px;border:1px solid ${hasDisc ? '#93c5fd' : 'var(--border)'};border-radius:5px;font-size:.67rem;text-align:right;background:${hasDisc ? '#eff6ff' : 'var(--surface)'};">
          ${hasDisc ? '<button onclick="setItemDisc(' + idx + ', 0); clearAllCampaigns(' + idx + ');" style="background:none;border:none;color:#94a3b8;cursor:pointer;padding:1px;font-size:.75rem;line-height:1" title="İndirimi sıfırla">✕</button>' : ''}
        </div>`}
      <\/td>
      <td class="cart-price${hasDisc ? ' cart-price-net' : ''}">${(hasDisc || projeAktif || hasOverride) ? fmt(nakitNet) : ''}<\/td>
      <td><button class="remove-btn haptic-btn" onclick="removeFromBasket(${idx})">×</button><\/td>
    <\/tr>`;
  });

  const baseAfterItemDisc = t.nakitNet - totalItemDisc;  // NET bazı: proje/override fiyatları
  const listeBase          = t.nakit;                     // Liste bazı: override/nakit (❖ yok)
  const discVal = getDisc(baseAfterItemDisc);
  const nakitFinal = Math.max(0, baseAfterItemDisc - discVal);

  let dr_item = totalItemDisc > 0 ? `<tr class="discount-row" style="background:#f0fdf4">
    <td colspan="4" style="text-align:right;font-size:.68rem;color:#15803d">Satır İndirimleri Toplamı<\/td>
    <td class="cart-price" style="text-decoration:none;color:#6b7280;font-size:.75rem">${fmt(listeBase)}<\/td>
    <td><\/td>
    <td class="cart-price" style="color:#16a34a;font-weight:700">-${fmt(totalItemDisc)}<\/td>
    <td><\/td>
  <\/tr>` : '';

  let dr = discountAmount > 0 ? `<tr class="discount-row" style="background:#fff7ed">
    <td colspan="4" style="text-align:right;font-size:.68rem;color:#c2410c">Alt İndirim ${discountType === 'PERCENT' ? '%' + discountAmount : fmt(discountAmount)}<\/td>
    <td class="cart-price" style="color:#6b7280;font-size:.75rem">${fmt(baseAfterItemDisc)}<\/td>
    <td><\/td>
    <td class="cart-price" style="color:#f97316;font-weight:700">-${fmt(discVal)}<\/td>
    <td><\/td>
  <\/tr>` : '';

  const hasAnyDisc = discountAmount > 0 || totalItemDisc > 0;
  const tot = `<tr class="total-row">
    <td colspan="4" style="text-align:right;font-weight:800;font-size:.78rem">NET TOPLAM<\/td>
    <td class="cart-price" style="text-decoration:${hasAnyDisc ? 'line-through' : 'none'};opacity:${hasAnyDisc ? '.45' : '1'};font-size:.72rem">${fmt(listeBase)}<\/td>
    <td><\/td>
    <td class="cart-price" style="font-weight:800;color:var(--text-1);font-size:.85rem">${fmt(nakitFinal)}<\/td>
    <td><\/td>
  <\/tr>`;

  return `<table class="cart-table">
    <thead>
      <th style="width:30px"></th><th>Ürün</th><th>Stok</th><th>Kampanya</th><th>Liste</th><th style="min-width:70px">Satır İnd.</th><th>Net</th><th></th>
    </thead>
    <tbody>${rows}${dr_item}${dr}${tot}</tbody>
  <\/table>`;
}

// ── Satış/Destek kullanıcısı sepet HTML ─────────────────────
function _buildUserCartHTML() {
  const t = Basket.totals();
  let rows = '';

  basket.forEach((item, idx) => {
    rows += `<tr>
      <td style="width:30px; text-align:center;">
        <input type="checkbox" class="cart-item-checkbox" value="${idx}" style="width:18px; height:18px; cursor:pointer;">
      <\/td>
      <td><span class="product-name" style="font-size:.75rem">${item.urun}</span><\/td>
      <td class="${item.stok === 0 ? 'cart-stok-0' : ''}">${item._hizmet ? '—' : item.stok}<\/td>
      <td style="font-size:.65rem;color:var(--text-3);max-width:90px;word-break:break-word">${item.aciklama}${sigortaSecimHtml(item, idx)}<\/td>
      <td class="cart-price">${fmt(item.dk)}<\/td>
      <td class="cart-price">${fmt(item.awm)}<\/td>
      <td class="cart-price">${fmt(item.tek)}<\/td>
      <td class="cart-price">${fmt(item.nakit)}<\/td>
      <td><button class="remove-btn haptic-btn" onclick="removeFromBasket(${idx})">×</button><\/td>
    <\/tr>`;
  });

  const discVal = getDisc(t.nakit);
  let dr = discountAmount > 0 ? `<tr class="discount-row">
    <td colspan="4" style="text-align:right;font-size:.69rem">İndirim ${discountType === 'PERCENT' ? '%' + discountAmount : fmt(discountAmount)}<\/td>
    <td class="cart-price">-${fmt(getDisc(t.dk))}<\/td>
    <td class="cart-price">-${fmt(getDisc(t.awm))}<\/td>
    <td class="cart-price">-${fmt(getDisc(t.tek))}<\/td>
    <td class="cart-price">-${fmt(discVal)}<\/td>
    <td><\/td>
  <\/tr>` : '';

  const tot = `<tr class="total-row">
    <td colspan="4" style="text-align:right;font-weight:700">NET TOPLAM<\/td>
    <td class="cart-price">${fmt(t.dk - getDisc(t.dk))}<\/td>
    <td class="cart-price">${fmt(t.awm - getDisc(t.awm))}<\/td>
    <td class="cart-price">${fmt(t.tek - getDisc(t.tek))}<\/td>
    <td class="cart-price">${fmt(t.nakit - discVal)}<\/td>
    <td><\/td>
  <\/tr>`;

  return `<table class="cart-table">
    <thead>
      <th style="width:30px"></th><th>Ürün</th><th>Stok</th><th>Açıklama</th><th>D.Kart</th><th>4T AWM</th><th>Tek Çekim</th><th>Nakit</th><th></th>
    </thead>
    <tbody>${rows}${dr}${tot}</tbody>
  <\/table>`;
}


// ─── MODAL KONTROL ──────────────────────────────────────────────
function toggleCart() {
  haptic(16);
  const m=document.getElementById('cart-modal');
  if(!m) return;
  if(m.classList.contains('open')) { m.classList.remove('open'); m.style.display='none'; }
  else { m.style.display='flex'; m.classList.add('open'); updateCartUI(); }
}

// ─── KARŞILAMA / BİLGİLENDİRME EKRANI ──────────────────────────
function openWelcomeInfo() {
  haptic(16);
  const m = document.getElementById('welcome-info-modal');
  if(m) { m.style.display='flex'; m.classList.add('open'); }
}
function closeWelcomeInfo() {
  const m = document.getElementById('welcome-info-modal');
  if(m) { m.classList.remove('open'); m.style.display='none'; }
}

// ─── ABAKÜS ─────────────────────────────────────────────────────
async function openAbakus() {
  haptic(18); window._abNakitOnay = false;

  // Sepet boş ama bu oturumda blur açıldıysa → ürün seçtir, sepete ekle
  if (!basket.length) {
    const blurEntries = Object.entries(_blurredThisSession); // [[urunAdi, idx], ...]

    if (!blurEntries.length) {
      await ayAlert('Önce sepete ürün ekleyin!');
      return;
    }

    if (blurEntries.length === 1) {
      // Tek ürün: direkt sor
      const [ad, idx] = blurEntries[0];
      const onay = await ayConfirm(
        'Son fiyat bakılan ürün:\n"' + ad + '"\n\nSepete ekleyip hesaplayalım mı?'
      );
      if (!onay) return;
      addToBasket(idx);
    } else {
      // Birden fazla ürün: hangisini hesaplayacağını seç
      // ayPrompt ile ürün listesi göster
      const liste = blurEntries.map(([ad], i) => (i + 1) + '. ' + ad).join('\n');
      const secim = await ayPrompt(
        'Fiyatına bakılan urunler:\n' + liste +
        '\n\nHangi urunu hesaplayalim? (Numara yaz, orn: 1)',
        ''
      );
      if (!secim) return;
      const secilenIdx = parseInt(secim.trim()) - 1;
      if (isNaN(secilenIdx) || secilenIdx < 0 || secilenIdx >= blurEntries.length) {
        await ayAlert('Geçersiz seçim.');
        return;
      }
      const [, productIdx] = blurEntries[secilenIdx];
      addToBasket(productIdx);
    }
  }

  // Intent Level 3: Abaküs açıldı
  if (_intentLevel < 3) _intentLevel = 3;


  abakusSelection = null;

  // Anlaşılan tutar (pazarlık) her açılışta sıfırlanır
  _abAnlasSifirla();
  const _notReset = document.getElementById('ab-pazarlik-notu');
  if (_notReset) _notReset.value = '';
  const m = document.getElementById('abakus-modal');
  m.style.display = 'flex';
  m.classList.add('open');
  m.scrollTop = 0;   // V11.36d: pencere her zaman en üstten (Kart / Manuel nakit görünsün)

  // Tab durumunu sıfırla — her açılışta Kartlar sekmesinden başla
  window._abAktifTab = 'kart';
  ['kart','nakit','kredi'].forEach(t => {
    const btn = document.getElementById('ab-tab-' + t);
    if (btn) btn.classList.toggle('ab-type-active', t === 'kart');
  });
  const _kartRow  = document.getElementById('ab-kart-row');
  const _krediRow = document.getElementById('ab-kredi-row');
  const _nakitRow = document.getElementById('ab-nakit-row');
  const _pesinBox = document.getElementById('ab-pesin-box');
  if (_kartRow)  _kartRow.style.display  = 'flex';
  { const _mk = document.getElementById('ab-manuel-kutu'); if (_mk) _mk.style.display = ''; }
  if (_krediRow) _krediRow.style.display = 'none';
  if (_nakitRow) _nakitRow.style.display = 'none';
  if (_pesinBox) _pesinBox.style.display = '';
  window._abNakitSekil = 'Nakit'; window._abBankaId = '';   // V11.63: her açılışta Nakit + mağaza varsayılan hesabı
  taksitGosterimYukle().then(() => { try { if (document.getElementById('abakus-modal')?.classList.contains('open')) calcAbakus(); } catch (_e) { /* yoksay */ } });
  bankalariYukle().then(() => { try { if (document.getElementById('abakus-modal')?.classList.contains('open')) calcAbakus(); } catch (_e) { /* yoksay */ } });

  buildAbakusKartlar();

  // QF'ten gelen açılışta plan uygula — normal açılışlarda atla
  const _itemPlan = window._openAbakusFromQF && basket.length > 0 && basket[0]._qfKart ? basket[0] : null;
  window._openAbakusFromQF = false; // bir kerelik sıfırla
  if (_itemPlan) {
    const ks = document.getElementById('ab-kart');
    if (ks) {
      const opts = Array.from(ks.options).map(o => o.value);
      const kartMatch = opts.includes(_itemPlan._qfKart)
        ? _itemPlan._qfKart
        : opts.find(o => o.toLowerCase().includes(_itemPlan._qfKart.toLowerCase()));
      if (kartMatch) ks.value = kartMatch;
    }
    // _savedPlan mekanizması için geçici set — calcAbakus render sonrası seçer
    abakusSelection = {
      kart: _itemPlan._qfKart,
      taksit: _itemPlan._qfTaksit,
      zincir: _itemPlan._qfZincir || _itemPlan._qfKart,
      label: _itemPlan._qfPlanLabel || '',
      aylik: _itemPlan._qfAylik || 0,
      tahsilat: 0
    };
  }

  calcAbakus();
  // V12.20: tek ürün + kredi destek kampanyası seçili → doğrudan Tüketici Kredisi sekmesi, kurum ve destekli plan satırı seçili
  try {
    const _kd = _sepetKrediDestek();
    if (_kd) {
      const _kur = [...new Set(allRates.filter(r => (r.Tip || '').toLowerCase() === 'kredi').map(r => r.Kart))].find(k => String(k).toLowerCase() === String(_kd.kurum).toLowerCase());
      if (_kur) {
        selectKrediKurum(_kur); switchAbakusTab('kredi');
        setTimeout(() => { try { const rw = document.querySelector('#ab-result .ab-destek-row'); if (rw) abSatirTikla(rw); } catch (_e) { /* yoksay */ } }, 80);
      }
    }
  } catch (_e) { /* destek akışı asla Abaküs'ü bozmaz */ }
}

// Abaküs, ödeme aksiyonundan (WA/Teklif/Satış) kapatılıyorsa bar gösterme
let _abakusClosedByAction = false;

function closeAbakus() {
  const m = document.getElementById('abakus-modal');
  m.classList.remove('open');
  m.style.display = 'none';
  // Sadece X ile kapatılırsa (aksiyon seçilmeden) floating bar göster
  if (!_abakusClosedByAction) {
    _showFloatingFeedback();
  }
  _abakusClosedByAction = false; // sıfırla
}

// V12.20: sepette SEÇİLİ kredi destek planı — yalnızca tek kalemli sepette otomatik (çok kalemli sepette destek yalnız o ürüne ait, standart akış sürer)
function _sepetKrediDestek() {
  try {
    const it = basket.find(x => x && x._krediPlan && x._krediPlan.tutar > 0 && (Number(x.adet) || 1) === 1); if (!it) return null;
    return { ...it._krediPlan, nakit: Math.max(0, (Number(it.nakit) || 0) - (Number(it.itemDisc) || 0)), tekUrun: basket.length === 1 };
  } catch (_e) { return null; }
}
// Abaküs aktif tab durumu: 'kart' | 'kredi'
window._abAktifTab = 'kart';
// Kredi için seçili kurum
window._abKrediKurum = '';

function switchAbakusTab(tab) {
  window._abAktifTab = tab; window._abNakitOnay = false;
  // Tab buton stilleri
  ['kart','nakit','kredi'].forEach(t => {
    const btn = document.getElementById('ab-tab-' + t);
    if (btn) btn.classList.toggle('ab-type-active', t === tab);
  });
  // Üst satır göster/gizle
  const kartRow  = document.getElementById('ab-kart-row');
  const krediRow = document.getElementById('ab-kredi-row');
  const nakitRow = document.getElementById('ab-nakit-row');
  const pesinBox = document.getElementById('ab-pesin-box');
  if (kartRow)  kartRow.style.display  = tab === 'kart'  ? 'flex' : 'none';
  { const _mk = document.getElementById('ab-manuel-kutu'); if (_mk) _mk.style.display = tab === 'kart' ? '' : 'none'; }
  if (krediRow) krediRow.style.display = tab === 'kredi' ? 'flex' : 'none';
  if (nakitRow) nakitRow.style.display = tab === 'nakit' ? 'flex' : 'none';
  if (pesinBox) pesinBox.style.display = '';   // V11.64: Nakit/EFT sekmesinde de peşin (karma ödeme) kutusu var
  _abAnlasSifirla();   // anlaşılan tutar seçili satıra bağlıdır; sekme değişince sıfırlanır
  // Aksiyon panelini sıfırla
  abakusSelection = null;
  const actDiv = document.getElementById('ab-actions');
  if (actDiv) actDiv.style.display = 'none';
  calcAbakus();
}

function buildAbakusKartlar() {
  if (!allRates.length) return;

  // ── Kart select ──
  const kartlar = [];
  allRates.forEach(r => {
    if (r.Kart && !kartlar.includes(r.Kart) && (r.Tip||'').toLowerCase() !== 'kredi' && !_ucPSatirMi(r)) kartlar.push(r.Kart);
  });
  const ks = document.getElementById('ab-kart');
  if (ks) ks.innerHTML = kartlar.map(k => `<option value="${k}">${k}</option>`).join('');
  _abKartChipYaz();

  // ── Kredi kurum chip'leri ──
  const krediKartlar = [];
  allRates.forEach(r => {
    if (r.Kart && !krediKartlar.includes(r.Kart) && (r.Tip||'').toLowerCase() === 'kredi') krediKartlar.push(r.Kart);
  });
  const chipsEl = document.getElementById('ab-kredi-kurumlar');
  if (chipsEl && krediKartlar.length) {
    if (!window._abKrediKurum || !krediKartlar.includes(window._abKrediKurum)) {
      window._abKrediKurum = krediKartlar[0];
    }
    const KURUM_ICON = { 'TOMBank': '🟠', 'Zip': '🟣' };
    chipsEl.innerHTML = krediKartlar.map(k => {
      const ico = KURUM_ICON[k] || '🏦';
      const isActive = k === window._abKrediKurum;
      return `<button class="ab-kredi-chip${isActive ? ' active' : ''}" onclick="selectKrediKurum('${k}')">` +
        `<span class="ab-kredi-chip-icon">${ico}</span>` +
        `<span class="ab-kredi-chip-name">${k}</span>` +
        `</button>`;
    }).join('');
  }
  // Kredi badge (kaç kurum var)
  const badgeEl = document.getElementById('ab-kredi-badge');
  if (badgeEl) {
    if (krediKartlar.length > 0) { badgeEl.textContent = krediKartlar.length; badgeEl.classList.add('visible'); }
    else badgeEl.classList.remove('visible');
  }
}

function selectKrediKurum(kurum) {
  window._abKrediKurum = kurum;
  // Chip aktif stilini güncelle
  document.querySelectorAll('.ab-kredi-chip').forEach(el => {
    el.classList.toggle('active', el.querySelector('.ab-kredi-chip-name')?.textContent === kurum);
  });
  // Aksiyon sıfırla
  abakusSelection = null;
  const actDiv = document.getElementById('ab-actions');
  if (actDiv) actDiv.style.display = 'none';
  calcAbakus();
}

window.switchAbakusTab  = switchAbakusTab;
window.selectKrediKurum = selectKrediKurum;

// ══════════════════════════════════════════════════════════════
// Hızlı Finans Modalı (Quick Finance) — Ana ekrandan taksit/kredi
// ══════════════════════════════════════════════════════════════
let _qfUrunIdx   = null;
let _qfNakit     = 0;
let _qfPlan      = null;
let _qfAktifTab  = 'tekcekim';
let _qfTaksitKart = '';
let _qfKrediKurum = '';

function openQuickFinance(urunIdx, nakitFiyat) {
  const urun    = allProducts[urunIdx] || {};
  const urunKey = Object.keys(urun).find(k => norm(k) === 'urun') || '';
  const descKey = Object.keys(urun).find(k => norm(k) === 'aciklama') || '';
  const urunAd  = urun[urunKey] || 'Ürün';
  const aciklama = urun[descKey] || urun.Aciklama || '';

  // Banner: proje fiyatı veya kampanya — artık sadece bilgi gösterir, Sepete Git footer'da
  let kampanyaBanner = '';
  if (aciklama.includes('\u2756')) {
    kampanyaBanner = '<div class="qf-camp-banner qf-camp-proje">' +
      '<span class="qf-camp-icon">\u2756</span>' +
      '<div><b>Proje Fiyatı Mevcut</b>' +
      '<div class="qf-camp-sub">Sepete eklendiğinde ödeme ekranından proje fiyatını seçebilirsiniz.</div></div>' +
      '</div>';
  } else if (typeof parseCampaigns === 'function' && aciklama) {
    const camps = parseCampaigns(aciklama);
    const kampanyalar = camps.filter(c => c.tip !== 'bilgi' && c.tip !== 'proje');
    if (kampanyalar.length > 0) {
      const campOzet = kampanyalar.map(c => {
        const s = c.tutar >= 1000 ? (c.tutar/1000).toFixed(c.tutar%1000===0?0:1)+'k' : String(c.tutar);
        return _esc(c.grup) + ' -' + s;
      }).join(' \u00b7 ');
      kampanyaBanner = '<div class="qf-camp-banner">' +
        '<span class="qf-camp-icon">\uD83C\uDFF7\uFE0F</span>' +
        '<div><b>Sepette kampanya indirimi mevcut:</b> ' + campOzet +
        '<div class="qf-camp-sub">Sepete ekleyip ödeme ekranından devam ederseniz daha avantajlı fiyat oluşabilir.</div></div>' +
        '</div>';
    }
  }

  _qfUrunIdx  = urunIdx;
  _qfNakit    = nakitFiyat || 0;
  _qfListeNakit = _qfNakit;
  _qfPlan     = null;
  _qfAktifTab = 'tekcekim';
  _qfBannerHtml = kampanyaBanner;
  _qfOneri = null; _qfUygulandi = false;
  try { _qfOneri = _qfEnIyiHesapla(urunIdx); } catch (e) { console.warn('QF en iyi:', e); }

  incrementDailyStat('blur_sayisi', 1).catch(() => {});

  const modal = document.getElementById('qf-modal');
  if (!modal) return;

  const el = document.getElementById('qf-urun-ad');
  if (el) el.textContent = urunAd;
  const nakEl = document.getElementById('qf-nakit-fiyat');
  if (nakEl) nakEl.textContent = 'Nakit: ' + fmt(nakitFiyat);
  _qfOneriRender();

  _qfSwitchTab('tekcekim');

  // Footer sıfırla
  const _addBtn2 = document.getElementById('qf-add-btn');
  const _payBtn2 = document.getElementById('qf-pay-btn');
  const _planLbl = document.getElementById('qf-plan-label');
  if (_addBtn2) _addBtn2.disabled = false;   // Sepete Ekle her zaman aktif
  if (_payBtn2) _payBtn2.disabled = true;    // Ödeme Ekranı plan seçince aktifleşir
  if (_planLbl) { _planLbl.textContent = ''; _planLbl.classList.remove('has-plan'); }

  modal.classList.add('open');
  document.body.style.overflow = 'hidden';
}

let _qfListeNakit = 0, _qfOneri = null, _qfUygulandi = false, _qfBannerHtml = '';

// ═══════════════════════════════════════════════════════════════
// ✨ ÜRÜNLER 💳 — ANINDA EN İYİ FİYAT (Rev 11.4)
// Ürün sepete GİRMEDEN, tek başına alınırsa uygulanabilecek en düşük nakit fiyatı bulur:
//  • ⎇/🔒/⌗ kampanyalar → sanal sepette mevcut "En İyi" motoru (sepete dokunmaz)
//  • ❖ proje fiyatı (eşik=1) → daha düşükse o fiyat
// Grup (eşik≥2) kampanyalar tek ürünle oluşmaz; yalnızca bilgi notu olarak gösterilir.
// ═══════════════════════════════════════════════════════════════
function _qfUrunItem(idx) {
  const p = allProducts[idx]; if (!p) return null;
  const keys = Object.keys(p);
  const urunKey = keys.find(k => norm(k) === 'urun') || '';
  const kartKey = keys.find(k => k.includes('Kart')) || '';
  const cekKey  = keys.find(k => k.includes('ekim')) || '';
  const descKey = keys.find(k => norm(k) === 'aciklama') || '';
  const gamKey  = keys.find(k => norm(k).includes('gam')) || '';
  return { urun: p[urunKey] || '', stok: Number(p.Stok) || 0, dk: parseFloat(p[kartKey]) || 0,
    awm: parseFloat(p['4T AWM']) || 0, tek: parseFloat(p[cekKey]) || 0, nakit: parseFloat(p.Nakit) || 0,
    aciklama: p[descKey] || '-', kod: String(p.Kod ?? ''), gam: p[gamKey] || '' };
}
function _qfEnIyiHesapla(idx) {
  const item = _qfUrunItem(idx);
  if (!item || !(item.nakit > 0)) return null;
  const camps = parseCampaigns(item.aciklama || '');
  const aktif = c => c.tutar > 0 && !(c.sonTarih && new Date() > c.sonTarih);
  const tekliKamp = camps.some(c => ['birlesen', 'kilitli', 'bagimsiz'].includes(c.tip) && aktif(c) && (c.esik || 1) === 1);
  const projeler = camps.map((c, ci) => ({ c, ci })).filter(x => x.c.tip === 'proje' && !x.c.kredi && aktif(x.c) && (x.c.esik || 1) === 1);
  const grupBilgi = camps.filter(c => ['birlesen', 'kilitli'].includes(c.tip) && aktif(c) && (c.esik || 1) > 1)
    .map(c => ({ grup: c.grup, esik: c.esik, tutar: c.tutar }));
  let fiyat = item.nakit, secim = [], kaynak = null, indirim = 0;
  if (tekliKamp && typeof structuredClone === 'function') {
    const yedek = basket.splice(0, basket.length);
    try {
      const sanal = structuredClone(item);
      basket.push(sanal);
      optimizeCampaigns({ sessiz: true });
      const f = sanal.nakit - (sanal.itemDisc || 0);
      if (f < fiyat) {
        fiyat = f; indirim = sanal.nakit - f; kaynak = 'kampanya';
        secim = Object.keys(sanal._selectedCamps || {}).filter(k => sanal._selectedCamps[k]).map(Number);
      }
    } catch (e) { console.warn('QF sanal sepet:', e); }
    finally { basket.splice(0, basket.length, ...yedek); }
  }
  // ❖ proje: en düşük proje fiyatı
  projeler.forEach(x => {
    if (x.c.tutar < fiyat) { fiyat = x.c.tutar; indirim = item.nakit - x.c.tutar; kaynak = 'proje'; secim = [x.ci]; item._pl = x.c.grup; }
  });
  return { liste: item.nakit, fiyat, indirim, kaynak, secim, projeGrup: item._pl || '', grupBilgi };
}
function _qfOneriRender() {
  const el = document.getElementById('qf-camp-banner-slot'); if (!el) return;
  const r = _qfOneri;
  const bilgi = (r && r.grupBilgi.length)
    ? '<div style="font-size:.7rem;color:#A16207;margin-top:5px">Birlikte alınırsa: ' + r.grupBilgi.map(g => _esc(g.grup) + ' (' + g.esik + ' ürün) −' + fmt(g.tutar)).join(' · ') + '</div>' : '';
  if (r && _qfUygulandi) {
    el.innerHTML = '<div style="margin:8px 0;padding:10px 12px;border-radius:12px;border:1px solid #BBF7D0;background:#F0FDF4;display:flex;align-items:center;justify-content:space-between;gap:10px">' +
      '<div style="font-size:.8rem;color:#166534"><b>✨ En iyi fiyat uygulandı</b><br>' + fmt(r.fiyat) + ' <span style="opacity:.7">(liste ' + fmt(r.liste) + ', −' + fmt(r.indirim) + ')</span></div>' +
      '<button class="haptic-btn" style="padding:8px 12px;border-radius:9px;border:1px solid #86EFAC;background:#fff;font-weight:700;font-size:.78rem" onclick="qfEnIyiGeriAl()">Liste fiyatı</button></div>';
  } else if (r && r.indirim >= 1) {
    el.innerHTML = '<div style="margin:8px 0;padding:11px 12px;border-radius:12px;border:1px solid #FDE68A;background:#FFFBEB">' +
      '<div style="font-weight:800;font-size:.84rem;color:#92400E">✨ Anında en iyi fiyat</div>' +
      '<div style="font-size:.8rem;color:#78350F;margin-top:3px">' + (r.kaynak === 'proje' ? '❖ Proje fiyatı ' + _esc(r.projeGrup) : 'Kampanya ile') + ' nakit <b>' + fmt(r.fiyat) + '</b> (liste ' + fmt(r.liste) + ') — <b>' + fmt(r.indirim) + ' avantaj</b></div>' +
      bilgi +
      '<div style="font-size:.7rem;color:#A16207;margin-top:5px">Uygulanınca taksit/kredi hesabı bu fiyattan yapılır; sepete eklerseniz kampanya da otomatik seçilir.</div>' +
      '<button class="haptic-btn" style="margin-top:8px;width:100%;padding:10px;border-radius:10px;border:0;background:#16171B;color:#fff;font-weight:800;font-size:.84rem" onclick="qfEnIyiUygula()">Bu fiyatla hesapla</button></div>';
  } else if (r && r.grupBilgi.length) {
    el.innerHTML = '<div style="margin:8px 0;padding:10px 12px;border-radius:12px;border:1px solid #FDE68A;background:#FFFBEB;font-size:.78rem;color:#78350F">🏷️ Tek başına kampanya yok.' + bilgi + '</div>';
  } else el.innerHTML = _qfBannerHtml;
}
function _qfFiyatYenile() {
  const nakEl = document.getElementById('qf-nakit-fiyat');
  if (nakEl) nakEl.textContent = 'Nakit: ' + fmt(_qfNakit) + (_qfUygulandi ? ' ✨' : '');
  _qfPlan = null;
  const payBtn = document.getElementById('qf-pay-btn'); if (payBtn) payBtn.disabled = true;
  const pl = document.getElementById('qf-plan-label'); if (pl) { pl.textContent = ''; pl.classList.remove('has-plan'); }
  _qfOneriRender();
  _qfSwitchTab(_qfAktifTab);
}
function qfEnIyiUygula() { if (!_qfOneri) return; haptic(20); _qfNakit = _qfOneri.fiyat; _qfUygulandi = true; _qfFiyatYenile(); }
function qfEnIyiGeriAl() { _qfNakit = _qfListeNakit; _qfUygulandi = false; _qfFiyatYenile(); }
window.qfEnIyiUygula = qfEnIyiUygula; window.qfEnIyiGeriAl = qfEnIyiGeriAl; window._qfEnIyiHesapla = _qfEnIyiHesapla;
// Sepete eklenince seçilen kampanyayı yeni satıra uygula
function _qfOneriSepeteUygula(item) {
  if (!item || !_qfUygulandi || !_qfOneri || !_qfOneri.secim.length) return;
  item._campaigns = parseCampaigns(item.aciklama || '');
  item._selectedCamps = {};
  _qfOneri.secim.forEach(ci => { item._selectedCamps[ci] = true; });
  recalculateAllGroupCampaigns();
  updateCartUI();
}

function closeQuickFinance() {
  const modal = document.getElementById('qf-modal');
  if (modal) modal.classList.remove('open');
  document.body.style.overflow = '';
  _qfPlan = null;
}

function _qfSwitchTab(tab) {
  _qfPlan = null; // Sekme değişince eski plan seçimi sıfırlanır (UX tutarlılığı)
  const payBtn = document.getElementById('qf-pay-btn');
  if (payBtn) payBtn.disabled = true;
  _qfAktifTab = tab;
  ['tekcekim','taksit','kredi'].forEach(t => {
    const btn = document.getElementById('qf-tab-' + t);
    if (btn) btn.classList.toggle('active', t === tab);
  });
  const content = document.getElementById('qf-content');
  if (!content) return;
  if (tab === 'tekcekim') content.innerHTML = _qfRenderTekCekim();
  else if (tab === 'taksit') content.innerHTML = _qfRenderTaksit();
  else content.innerHTML = _qfRenderKredi();
}

function _qfRenderTekCekim() {
  if (!allRates.length) return '<div class="qf-empty">Oran verisi yüklenemedi.</div>';
  const nakit = _qfNakit;
  const kartlar = {};
  allRates.filter(r => !r.Tip || (r.Tip||'').toLowerCase() === 'kart').forEach(r => {
    if (!r.Kart) return;
    const oran = parseFloat(r.Tek);
    if (isNaN(oran) || oran <= 0) return;
    if (!kartlar[r.Kart] || oran < kartlar[r.Kart].oran) {
      kartlar[r.Kart] = { oran, tahsilat: yuvarlaKademe(nakit / (1 - oran/100), 1), zincir: r.Zincir };
    }
  });
  if (!Object.keys(kartlar).length) return '<div class="qf-empty">Tek çekim oranı bulunamadı.</div>';
  const EM = {Axess:'\uD83D\uDD35',Bonus:'\uD83D\uDFE1',Maximum:'\uD83D\uDD34',World:'\uD83D\uDFE2',QNB:'\uD83D\uDFE3',Paraf:'\uD83D\uDFE0',Bankkart:'\uD83D\uDD37',BanKKart:'\uD83D\uDD37',Vakifbank:'\uD83D\uDD36',Vakıfbank:'\uD83D\uDD36'};
  let html = '<div class="qf-kart-grid">';
  Object.entries(kartlar).sort((a,b)=>a[1].tahsilat-b[1].tahsilat).forEach(([kart,v]) => {
    const em = EM[kart] || '\uD83D\uDCB3';
    const sel = (_qfPlan?.kart===kart&&_qfPlan?.taksit===1)?' selected':'';
    html += '<div class="qf-kart-item'+sel+'" onclick="_qfSelectPlan(this,\''+kart+'\',1,'+v.tahsilat+',\''+( v.zincir||kart)+'\')">'+
      '<div class="qf-kart-em">'+em+'</div>'+
      '<div class="qf-kart-ad">'+kart+'</div>'+
      '<div class="qf-kart-fiyat">'+fmt(v.tahsilat)+'</div>'+
      '<div class="qf-kart-zincir">'+(v.zincir||'—')+'</div></div>';
  });
  return html + '</div>';
}

function _qfRenderTaksit() {
  if (!allRates.length) return '<div class="qf-empty">Oran verisi yüklenemedi.</div>';
  const nakit = _qfNakit;
  const TAK_LIST = [2,3,4,5,6,7,8,9];
  const kartSatirlari = allRates.filter(r => !r.Tip || (r.Tip||'').toLowerCase() === 'kart');
  const kartlar = [...new Set(kartSatirlari.map(r => r.Kart).filter(Boolean))];
  if (!_qfTaksitKart || !kartlar.includes(_qfTaksitKart)) _qfTaksitKart = kartlar[0] || '';
  const kartBtns = kartlar.map(k =>
    '<button class="qf-mini-tab'+(k===_qfTaksitKart?' active':'')+'" onclick="_qfTaksitKartSec(\''+k+'\');">'+k+'</button>'
  ).join('');
  const zRows = kartSatirlari.filter(r => r.Kart === _qfTaksitKart);
  const hesap = {};
  TAK_LIST.forEach(n => {
    zRows.forEach(r => {
      const oran = parseFloat(r[n+'Taksit']);
      if (isNaN(oran)||oran<=0) return;
      if (!hesap[n]||oran<hesap[n].oran) hesap[n]={oran,tahsilat:yuvarlaKademe(nakit/(1-oran/100),n),zincir:r.Zincir};
    });
  });
  const goster = {}; let oncekiAylik = null;
  TAK_LIST.forEach(n => {
    if (!hesap[n]) return;
    const nInt  = parseInt(n);
    const aylik = nInt === 1 ? hesap[n].tahsilat : yuvarlaKademe(hesap[n].tahsilat / nInt, 1);
    const tahsilatDuzeltilmis = nInt === 1 ? hesap[n].tahsilat : aylik * nInt; // ✅ aylık 25/50/100/250/500 katı
    if (oncekiAylik !== null && aylik >= oncekiAylik) return;
    goster[n] = {...hesap[n], tahsilat: tahsilatDuzeltilmis, aylik}; oncekiAylik = aylik;
  });
  let rows = '';
  Object.entries(goster).forEach(([n,v]) => {
    n = parseInt(n);
    const sel = _qfPlan?.kart===_qfTaksitKart&&_qfPlan?.taksit===n?' selected':'';
    const _zincir = v.zincir || _qfTaksitKart;
    rows += '<tr class="qf-taksit-row'+sel+'" onclick="_qfSelectPlan(this,\''+_qfTaksitKart+'\','+n+','+v.tahsilat+',\''+_zincir+'\')">' +
      '<td>'+n+' Taksit</td><td>'+fmt(v.aylik)+'/ay</td><td>'+fmt(v.tahsilat)+'</td>'+
      '<td style="font-size:.60rem;color:#94a3b8">'+(v.zincir||'—')+'</td></tr>';
  });
  return '<div class="qf-kart-scroll">'+kartBtns+'</div>'+
    '<table class="qf-taksit-table"><thead><tr><th>Taksit</th><th>Aylık</th><th>Toplam</th><th>POS</th></tr></thead><tbody>'+
    (rows||'<tr><td colspan="4" class="qf-empty">Bu kart için taksit seçeneği yok.</td></tr>')+
    '</tbody></table>';
}

function _qfTaksitKartSec(kart) {
  _qfTaksitKart = kart;
  const c = document.getElementById('qf-content');
  if (c) c.innerHTML = _qfRenderTaksit();
}

function _qfKrediKurumSec(kurum) {
  _qfKrediKurum = kurum;
  const c = document.getElementById('qf-content');
  if (c) c.innerHTML = _qfRenderKredi();
}

function _qfRenderKredi() {
  const nakit = _qfNakit;
  const FALLBACK = [
    {ad:'TOMBank',vadeler:[{ay:3,faiz:2.49},{ay:6,faiz:2.89},{ay:9,faiz:3.19},{ay:12,faiz:3.49},{ay:18,faiz:3.89},{ay:24,faiz:4.29}]},
    {ad:'Zip',    vadeler:[{ay:3,faiz:2.69},{ay:6,faiz:2.99},{ay:12,faiz:3.59}]},
  ];
  const krediSatirlari = allRates.filter(r => (r.Tip||'').toLowerCase() === 'kredi');
  const useJSON = krediSatirlari.length > 0;
  const kurumlar = useJSON ? [...new Set(krediSatirlari.map(r=>r.Kart).filter(Boolean))] : FALLBACK.map(k=>k.ad);
  if (!_qfKrediKurum||!kurumlar.includes(_qfKrediKurum)) _qfKrediKurum = kurumlar[0]||'';
  const kurumBtns = kurumlar.map(k =>
    '<button class="qf-mini-tab'+(k===_qfKrediKurum?' active':'')+'" onclick="_qfKrediKurumSec(\''+k+'\');">'+k+'</button>'
  ).join('');
  const _ks = krediSatirlari.filter(r=>r.Kart===_qfKrediKurum);
  const VADE_LIST = [2,3,4,5,6,7,8,9,10,11,12,13,14,15,18,24,36,48].filter(ay =>
    useJSON ? _ks.some(r=>{const v=parseFloat(r[ay+'Taksit']);return !isNaN(v)&&v>0;})
    : (FALLBACK.find(k=>k.ad===_qfKrediKurum)||{vadeler:[]}).vadeler.some(v=>v.ay===ay)
  );
  let rows = '';
  if (useJSON) {
    VADE_LIST.forEach(ay => {
      _ks.forEach(r => {
        const vadeFarki = parseFloat(r[ay+'Taksit']); if(isNaN(vadeFarki)||vadeFarki<=0) return;
        const toplam = Math.round(nakit*(1+vadeFarki/100)/50)*50;
        const aylik = Math.ceil(toplam/ay);
        const sel = _qfPlan?.kart===_qfKrediKurum&&_qfPlan?.taksit===ay?' selected':'';
        rows += '<tr class="qf-taksit-row'+sel+'" onclick="_qfSelectPlan(this,\''+_qfKrediKurum+'\','+ay+','+toplam+',\''+_qfKrediKurum+'\'\,\'kredi\')">' +
          '<td>'+ay+' Ay</td><td>%'+vadeFarki+' vade farkı</td><td>'+fmt(aylik)+'/ay</td><td>'+fmt(toplam)+'</td></tr>';
      });
    });
  } else {
    const fb = FALLBACK.find(k=>k.ad===_qfKrediKurum);
    if (fb) fb.vadeler.forEach(v => {
      const toplam = Math.round(nakit*Math.pow(1+v.faiz/100,v.ay)/50)*50;
      const aylik = Math.ceil(toplam/v.ay);
      const sel = _qfPlan?.kart===_qfKrediKurum&&_qfPlan?.taksit===v.ay?' selected':'';
      rows += '<tr class="qf-taksit-row'+sel+'" onclick="_qfSelectPlan(this,\''+_qfKrediKurum+'\','+v.ay+','+toplam+',\''+_qfKrediKurum+'\'\,\'kredi\')">' +
        '<td>'+v.ay+' Ay</td><td>%'+v.faiz+'</td><td>'+fmt(aylik)+'/ay</td><td>'+fmt(toplam)+'</td></tr>';
    });
  }
  return '<div class="qf-kart-scroll">'+kurumBtns+'</div>'+
    '<table class="qf-taksit-table"><thead><tr><th>Vade</th><th>Oran</th><th>Aylık</th><th>Toplam</th></tr></thead><tbody>'+
    (rows||'<tr><td colspan="4" class="qf-empty">Vade bulunamadı.</td></tr>')+
    '</tbody></table>';
}

function _qfSelectPlan(el, kart, taksit, tahsilat, zincir, tip) {
  taksit   = parseInt(taksit)   || taksit;
  tahsilat = parseFloat(tahsilat) || tahsilat;
  tip = tip || 'kart';
  _qfPlan = { kart, taksit, tahsilat, zincir, tip,
    label: taksit===1 ? (kart+' Tek Çekim') : (kart+' '+taksit+' Taksit'),
    aylik: taksit===1 ? tahsilat : yuvarlaKademe(tahsilat/taksit, 1),
    ekIndirim: 0, type: taksit===1 ? 'tekcekim' : 'taksit' };
  document.querySelectorAll('.qf-kart-item.selected,.qf-taksit-row.selected').forEach(e=>e.classList.remove('selected'));
  if (el) el.classList.add('selected');

  const addBtn = document.getElementById('qf-add-btn');
  if (addBtn) { addBtn.disabled = false; }  // zaten aktif, güvence için
  const payBtn = document.getElementById('qf-pay-btn');
  if (payBtn) { payBtn.disabled = false; }

  // Plan özet etiketi
  const planLabel = document.getElementById('qf-plan-label');
  if (planLabel) {
    planLabel.textContent = _qfPlan.label + '  —  ' + fmt(tahsilat) + ' ₺';
    planLabel.classList.add('has-plan');
  }
}

function qfAddToBasket() {
  if (_qfUrunIdx === null) return;

  const _planSnapshot = _qfPlan ? {..._qfPlan} : null;

  // 1. Sepete ekle
  addToBasket(_qfUrunIdx);

  // 2. Plan bilgisini DOĞRU item'a yaz (idx ile eşleştir — basket[0] hatası düzeltildi)
  if (_planSnapshot && basket.length > 0) {
    const urunAdKey = Object.keys(allProducts[_qfUrunIdx] || {}).find(k => (k||'').toLowerCase() === 'urun') || '';
    const urunAd    = (allProducts[_qfUrunIdx] || {})[urunAdKey] || '';
    // Sepette bu ürünü bul (son eklenen — aynı isimli varsa en sona eklendi)
    let targetItem = null;
    for (let i = basket.length - 1; i >= 0; i--) {
      if (basket[i].urun === urunAd || i === basket.length - 1) { targetItem = basket[i]; break; }
    }
    if (targetItem) {
      targetItem._qfPlanLabel = _planSnapshot.label;
      targetItem._qfAylik     = _planSnapshot.aylik;
      targetItem._qfTaksit    = parseInt(_planSnapshot.taksit) || _planSnapshot.taksit;
      targetItem._qfKart      = _planSnapshot.kart;
      targetItem._qfZincir    = _planSnapshot.zincir;
    }
  }
  if (basket.length) _qfOneriSepeteUygula(basket[basket.length - 1]);

  // 3. QF modal kapat
  closeQuickFinance();

  // 4. Sadece sepete eklendi — sepeti aç, abaküse GITME
  setTimeout(() => toggleCart(), 80);
}

function qfGoToPayment() {
  if (_qfUrunIdx === null) return;

  const _planSnapshot = _qfPlan ? {..._qfPlan} : null;

  // 1. Sepete ekle
  addToBasket(_qfUrunIdx);

  // 2. Plan bilgisini doğru item'a yaz
  if (_planSnapshot && basket.length > 0) {
    const urunAdKey = Object.keys(allProducts[_qfUrunIdx] || {}).find(k => (k||'').toLowerCase() === 'urun') || '';
    const urunAd    = (allProducts[_qfUrunIdx] || {})[urunAdKey] || '';
    let targetItem  = null;
    for (let i = basket.length - 1; i >= 0; i--) {
      if (basket[i].urun === urunAd || i === basket.length - 1) { targetItem = basket[i]; break; }
    }
    if (targetItem) {
      targetItem._qfPlanLabel = _planSnapshot.label;
      targetItem._qfAylik     = _planSnapshot.aylik;
      targetItem._qfTaksit    = parseInt(_planSnapshot.taksit) || _planSnapshot.taksit;
      targetItem._qfKart      = _planSnapshot.kart;
      targetItem._qfZincir    = _planSnapshot.zincir;
    }
  }
  if (basket.length) _qfOneriSepeteUygula(basket[basket.length - 1]);

  // 3. QF modal kapat
  closeQuickFinance();

  // 4. Abaküsü aç — _fromQF flag ile plan önceden seçili gelir
  window._openAbakusFromQF = true;
  setTimeout(() => openAbakus(), 120);
}


// ══════════════════════════════════════════════════════════════
// Tüketici Kredisi Abaküs Render — Premium
// ══════════════════════════════════════════════════════════════
function _calcAbakusKredi(resEl, zRows, nakit, kurum) {
  const fmtN = n => Number(n).toLocaleString('tr-TR');
  const VADE_LIST = [3, 6, 9, 12, 15, 18, 24, 36, 48];

  // Özet banner: min aylık taksit hesapla (tanıtım için)
  let minAylik = Infinity, minAylikVade = null;
  VADE_LIST.forEach(ay => {
    zRows.forEach(r => {
      const vf = parseFloat(r[ay + 'Taksit']);
      if (isNaN(vf) || vf <= 0) return;
      const _toplamHam = Math.round(nakit * (1 + vf / 100) / 50) * 50;
      const aylik  = yuvarlaKademe(_toplamHam / ay, 1);
      if (aylik < minAylik) { minAylik = aylik; minAylikVade = ay; }
    });
  });

  let html = '';

  // Özet bilgi şeridi
  if (minAylikVade) {
    html += `<div style="display:flex;align-items:center;gap:10px;background:linear-gradient(90deg,#eff6ff,#dbeafe);
      border:1px solid #bfdbfe;border-radius:var(--r-lg);padding:11px 14px;margin-bottom:12px;flex-wrap:wrap;">
      <span style="font-size:1.3rem">💡</span>
      <div style="flex:1;min-width:0">
        <div style="font-size:.72rem;color:#1e3a8a;font-weight:700">En Düşük Aylık Taksit</div>
        <div style="font-size:.62rem;color:#3b82f6;margin-top:1px">${minAylikVade} ay vade ile</div>
      </div>
      <div style="font-family:'DM Mono',monospace;font-size:1.05rem;font-weight:800;color:#1d4ed8">${fmtN(minAylik)} ₺/ay</div>
    </div>`;
  }

  // V11.63: Anlaşılan tutar kredi sekmesinde de (toplam · aylık · indirim). Satırlar önce standart hesaplanır; seçili satırdan TL indirim bulunur ve tüm vadelerden aynı TL düşülür.
  const _pk = window._abPesinAktif || { tutar: 0, sekil: '' };
  const _savedNotK = (document.getElementById('ab-pazarlik-notu') || {}).value || '';
  const AK = _abAnlasDurum();
  const std = [];
  VADE_LIST.forEach(ay => {
    zRows.forEach(r => {
      const vadeFarki = parseFloat(r[ay + 'Taksit']);
      if (isNaN(vadeFarki) || vadeFarki <= 0) return;
      const toplamHam = Math.round(nakit * (1 + vadeFarki / 100) / 50) * 50;
      const aylik  = yuvarlaKademe(toplamHam / ay, 1);
      std.push({ ay, r, vadeFarki, aylik, toplam: aylik * ay, plan: '' });   // ✅ aylık 25/50/100/250/500 katı, toplam = aylık × ay
    });
  });
  // V12.20: ertelemeli planlar (tblOranlar'da "2E3T" = 2 ay ertele, 3 taksit) — yalnız dolu sütunlar listelenir
  zRows.forEach(r => Object.keys(r).forEach(k => {
    const pl = _krediPlanSutunu(k); if (!pl) return;
    const vadeFarki = parseFloat(String(r[k]).replace(',', '.')); if (isNaN(vadeFarki) || vadeFarki <= 0) return;
    const toplamHam = Math.round(nakit * (1 + vadeFarki / 100) / 50) * 50, aylik = yuvarlaKademe(toplamHam / pl.ay, 1);
    std.push({ ay: pl.ay, r, vadeFarki, aylik, toplam: aylik * pl.ay, plan: pl.plan });
  }));
  // V12.21: 🏦 destekli plan uygunluğu — anlaşılan tutar ve tahsilatla uyumlu olmalı (kredi tutarı bankaya göre sabit; fark tahsilatla kapanır)
  const kd = (() => { const k = _sepetKrediDestek(); return k && String(k.kurum).toLowerCase() === String(kurum).toLowerCase() ? k : null; })();
  let kdDurum = null;
  if (kd) {
    const bazNakit = window._abBazNakit || nakit, vG = parseFloat(String(AK.deger || '').replace(/\s/g, '').replace(',', '.')), gerekliPesin = vG > 0 && AK.mod === 'toplam' ? _abKurus(vG - kd.tutar) : _abKurus(bazNakit - kd.nakit);
    if (vG > 0 && AK.mod === 'aylik') kdDurum = { ok: false, mesaj: 'Destekli planda aylık taksit anlaşması yapılamaz; <b>Genel toplam</b> girin.' };
    else if (gerekliPesin < -0.5) kdDurum = { ok: false, mesaj: 'Anlaşılan genel toplam (' + fmtK(vG) + '), destekli plan tutarından (' + fmtK(kd.tutar) + ') küçük olamaz.' };
    else if (Math.abs((_pk.tutar || 0) - Math.max(0, gerekliPesin)) <= (vG > 0 && AK.mod === 'toplam' ? 0.5 : 1)) kdDurum = { ok: true };
    else kdDurum = { ok: false, gerekli: gerekliPesin, ekle: gerekliPesin > 0.5, vG: vG > 0 && AK.mod === 'toplam' ? vG : 0, mesaj: gerekliPesin > 0.5
      ? (vG > 0 && AK.mod === 'toplam' ? 'Anlaşılan genel toplam ' + fmtK(vG) + ' → kredi ' + fmtK(kd.tutar) + ' sabit; ' : 'Diğer ürünler için ') + '<b>tahsilat toplamı ' + fmtK(gerekliPesin) + '</b> olmalı (şu an ' + fmtK(_pk.tutar || 0) + ').'
      : 'Sepette yalnızca destekli ürün var: tahsilat gerekmez. Şu an <b>' + fmtK(_pk.tutar || 0) + '</b> tahsilat var; silin.' };
  }
  if (!(kdDurum && kdDurum.ok) && String(window._abHedef || '').charAt(0) === 'D') window._abHedef = '';   // bayat destek hedefi başka satırlara anlaşma uygulamasın
  const _kdListe = kdDurum && kdDurum.ok ? [{ taksit: kd.taksit, anahtar: 'D' + kd.plan, stdToplam: kd.tutar, label: kurum + ' ' + kd.plan + ' · %' + String(kd.destek).replace('.', ',') + ' destek', zincir: kurum }] : [];
  const anlasK = _abAnlasCoz(AK, std.map(x => ({ taksit: x.ay, anahtar: x.plan ? 'P' + x.plan : String(x.ay), stdToplam: x.toplam, label: kurum + ' ' + (x.plan || x.ay + ' Ay'), zincir: x.r.Zincir || kurum })).concat(_kdListe), nakit, nakit, window._abX);
  const ekK = anlasK.ek;

  // V12.20: 🏦 bankanın desteklediği plan (ürün açıklamasındaki kredi kampanyası) — yalnız tek ürün + peşinsiz
  try {
    if (kd && kdDurum && !kdDurum.ok) {
      const lbl0 = kurum + ' ' + kd.plan + ' · %' + String(kd.destek).replace('.', ',') + ' destek';
      html += '<div style="background:#ecfdf5;border:1px solid #a7f3d0;color:#047857;border-radius:10px;padding:10px 12px;margin-bottom:10px;font-size:.72rem;font-weight:600;line-height:1.5">🏦 <b>' + lbl0 + '</b> planı henüz seçilemiyor<br>' + kdDurum.mesaj
        + (kdDurum.ekle ? '<div><button type="button" onclick="tahEkle(\'Nakit\')" style="margin-top:7px;background:#047857;color:#fff;border:0;border-radius:8px;padding:7px 14px;font-size:.72rem;font-weight:700;cursor:pointer">➕ Tahsilat ekle</button></div>' : '') + '</div>';
    }
    // V12.28: diğer ürünler de AYNI krediye alınabilsin — personel kredi toplamını ELLE yazar; taban: destekli tutar + ek ürünlerin nakit fiyatı.
    // Elle düzeltmenin şirkete maliyeti (ek ürünün normal vade farkından vazgeçilen kısım) tolerans üstündeyse kayıt "Sorunlu satışlar"a düşer.
    if (kd && kdDurum && !kdDurum.ok && kdDurum.ekle && !(kdDurum.vG > 0) && !(_pk.tutar > 0)) {
      const satirK = zRows.find(r => { if (kd.erteleme) return Object.keys(r).some(k0 => { const pl = _krediPlanSutunu(k0); return pl && pl.plan === kd.plan; }); return parseFloat(r[kd.taksit + 'Taksit']) > 0; });
      const oranK = (() => { if (!satirK) return 0; if (kd.erteleme) { const k = Object.keys(satirK).find(k0 => { const pl = _krediPlanSutunu(k0); return pl && pl.plan === kd.plan; }); return k ? parseFloat(String(satirK[k]).replace(',', '.')) || 0 : 0; } return parseFloat(String(satirK[kd.taksit + 'Taksit']).replace(',', '.')) || 0; })();
      const ekNakit = _abKurus(kdDurum.gerekli), taban = Math.ceil(_abKurus(kd.tutar + ekNakit)), ekler = window._abKdElle;
      window._abKdCtx = { kurum, kd, ekNakit, taban, oranK, zincir: (satirK && satirK.Zincir) || kurum };
      const gecerli = ekler && ekler.plan === kd.plan && ekler.tutar >= taban - 0.5;
      if (!gecerli) window._abKdElle = null;
      const deger = gecerli ? ekler.tutar : taban;
      html += '<div style="border:1px solid #a7f3d0;border-radius:12px;padding:10px 12px;margin-bottom:10px;background:#f0fdf4">'
        + '<div style="font-size:.74rem;font-weight:800;color:#047857;margin-bottom:4px">🏦 Diğer ürünlerle birlikte tek krediye al</div>'
        + '<div style="font-size:.66rem;color:#475569;margin-bottom:7px;line-height:1.45">Destekli ' + fmtK(kd.tutar) + ' + diğer ürünler (nakit ' + fmtK(ekNakit) + '). Kredi toplamını yazın; <b>en az ' + fmtK(taban) + '</b>.</div>'
        + '<div style="display:flex;gap:8px;align-items:center"><input id="kd-elle-inp" type="number" inputmode="decimal" min="' + taban + '" value="' + deger + '" style="flex:1;min-width:0;border:1px solid #86efac;border-radius:8px;padding:8px 10px;font-size:.9rem;font-weight:700">'
        + '<button type="button" onclick="krediElleSec()" style="background:#047857;color:#fff;border:0;border-radius:8px;padding:9px 12px;font-size:.72rem;font-weight:800;cursor:pointer;white-space:nowrap">Bu tutarla seç</button></div>'
        + '<div id="kd-elle-msg" style="font-size:.64rem;color:#b91c1c;margin-top:5px;min-height:1em"></div></div>';
      if (gecerli) {
        const topK = ekler.tutar, bK = _abTaksitBol(topK, kd.taksit), ekTutar = _abKurus(topK - kd.tutar), maliyet = Math.max(0, Math.round((ekNakit * oranK / 100 - (ekTutar - ekNakit)) * 100) / 100), asildi = maliyet > KREDI_DESTEK_TOLERANS;
        const lblT = kurum + ' ' + kd.plan + ' · %' + String(kd.destek).replace('.', ',') + ' destek + ek ürün';
        const rowT = JSON.stringify({ kart: kurum, taksit: kd.taksit, tahsilat: topK, kartTutar: topK, pesin: 0, pesinSekli: '', tahsilatlar: [], aylik: bK.aylik, zincir: (satirK && satirK.Zincir) || kurum, label: lblT, oran: oranK, ekIndirim: 0, stdToplam: topK, sonTaksit: bK.son, banka: null, tip: 'kredi', krediPlan: kd.plan, krediDestek: kd.destek, elleDestek: { kdTutar: kd.tutar, ekNakit, ekTutar, maliyet, tolerans: KREDI_DESTEK_TOLERANS, asildi }, hedefAnahtar: 'T' + kd.plan }).replace(/"/g, '&quot;');
        html += '<div class="ab-kredi-table-wrap"><table class="ab-kredi-table"><thead><tr><th colspan="3" style="background:#ecfdf5;color:#047857">🏦 Tek kredi · elle toplam</th></tr></thead><tbody>'
          + `<tr class="ab-kredi-row ab-destek-elle-row" data-abrow="${rowT}" onclick="abSatirTikla(this)"><td><span class="ab-kredi-vade">${kd.erteleme ? kd.erteleme + ' Ay Ertele · ' + kd.taksit + ' Taksit' : kd.taksit + ' Ay'}</span><span class="ab-kredi-oran">${fmtK(kd.tutar)} + ${fmtK(ekTutar)}</span></td>`
          + `<td><span class="ab-kredi-aylik">${fmtN(bK.aylik)} ₺</span>${bK.son > 0 ? '<span style="font-size:.6em;color:#7c3aed;display:block">son taksit ' + fmtK(bK.son) + '</span>' : ''}</td>`
          + `<td><span class="ab-kredi-toplam">${fmtN(topK)} ₺</span></td></tr></tbody></table></div>`;
      }
    } else window._abKdElle = null;
    if (kd && kdDurum && kdDurum.ok) {
      const b = _abTaksitBol(kd.tutar, kd.taksit);
      const satir = zRows.find(r => { const k = Object.keys(r).find(k0 => { const pl = _krediPlanSutunu(k0); return kd.erteleme ? pl && pl.plan === kd.plan : false; }); return !!k; }) || zRows.find(r => parseFloat(r[kd.taksit + 'Taksit']) > 0) || zRows[0];
      const anaOran = (() => { if (!satir) return NaN; if (kd.erteleme) { const k = Object.keys(satir).find(k0 => { const pl = _krediPlanSutunu(k0); return pl && pl.plan === kd.plan; }); return k ? parseFloat(String(satir[k]).replace(',', '.')) : NaN; } return parseFloat(String(satir[kd.taksit + 'Taksit']).replace(',', '.')); })();
      const beklenen = isNaN(anaOran) ? 0 : Math.round(nakit * (1 + Math.max(0, anaOran - kd.destek) / 100) / 50) * 50;
      const label = kurum + ' ' + kd.plan + ' · %' + String(kd.destek).replace('.', ',') + ' destek';
      const rowData = JSON.stringify({ kart: kurum, taksit: kd.taksit, tahsilat: _pk.tutar + kd.tutar, kartTutar: kd.tutar, pesin: _pk.tutar, pesinSekli: _pk.sekil, tahsilatlar: _pk.tutar > 0 ? (_pk.tahsilatlar || []) : [], aylik: b.aylik, zincir: (satir && satir.Zincir) || kurum, label, oran: Math.max(0, (isNaN(anaOran) ? 0 : anaOran) - kd.destek), ekIndirim: 0, stdToplam: kd.tutar, sonTaksit: b.son, banka: _pk.tutar > 0 ? (_pk.banka || null) : null, tip: 'kredi', krediPlan: kd.plan, krediDestek: kd.destek, hedefAnahtar: 'D' + kd.plan }).replace(/"/g, '&quot;');
      const uyum = beklenen > 0 && Math.abs(beklenen - kd.tutar) > 50 ? '<span style="font-size:.6em;color:#b45309;display:block">⚠ Oranlardan hesap: ' + fmtN(beklenen) + ' ₺ (kampanya tutarı kullanılır)</span>' : '';
      html += '<div class="ab-kredi-table-wrap"><table class="ab-kredi-table"><thead><tr><th colspan="3" style="background:#ecfdf5;color:#047857">🏦 Banka destekli plan</th></tr></thead><tbody>'
        + `<tr class="ab-kredi-row ab-row-sel ab-destek-row" data-abrow="${rowData}" onclick="abSatirTikla(this)"><td><span class="ab-kredi-vade">${kd.erteleme ? kd.erteleme + ' Ay Ertele · ' + kd.taksit + ' Taksit' : kd.taksit + ' Ay'}</span><span class="ab-kredi-oran">%${String(kd.destek).replace('.', ',')} destek</span></td>`
        + `<td><span class="ab-kredi-aylik">${fmtN(b.aylik)} ₺</span>${b.son > 0 ? '<span style="font-size:.6em;color:#7c3aed;display:block">son taksit ' + fmtK(b.son) + '</span>' : ''}</td>`
        + `<td><span class="ab-kredi-toplam">${fmtN(kd.tutar)} ₺</span>${uyum}</td></tr></tbody></table></div>`;
    }
  } catch (_e) { /* destek satırı çizilemezse standart tablo sürer */ }
  html += '<div class="ab-kredi-table-wrap"><table class="ab-kredi-table">' +
    '<thead><tr>' +
    '<th>Vade</th>' +
    '<th>Aylık Taksit</th>' +
    '<th>Toplam Tutar</th>' +
    '</tr></thead><tbody>';

  let hasRow = false;
  let firstBest = true;
  const sat = std.map(x => {
    const e = (ekK !== 0 && ekK < x.toplam) ? ekK : 0;
    if (!e) return { ...x, ek: 0, son: 0 };
    const toplam = _abKurus(x.toplam - e), b = _abTaksitBol(toplam, x.ay);
    return { ...x, ek: e, toplam, aylik: b.aylik, son: b.son, stdToplam: x.toplam };
  });
  let minA = Infinity, minAy = null;
  sat.forEach(x => { if (x.aylik < minA) { minA = x.aylik; minAy = x.ay; } });
  sat.forEach(x => {
    hasRow = true;
    const isBest = (x.aylik === minA && x.ay === minAy && firstBest);
    if (isBest) firstBest = false;
    const rowData = JSON.stringify({
      kart: kurum, taksit: x.ay, tahsilat: _pk.tutar + x.toplam, kartTutar: x.toplam, pesin: _pk.tutar, pesinSekli: _pk.sekil, tahsilatlar: _pk.tutar > 0 ? (_pk.tahsilatlar || []) : [], aylik: x.aylik,
      zincir: x.r.Zincir || kurum,
      label: kurum + ' ' + (x.plan || (x.ay + ' Ay')), hedefAnahtar: x.plan ? 'P' + x.plan : String(x.ay),
      oran: x.vadeFarki, ekIndirim: x.ek, stdToplam: x.stdToplam || x.toplam, sonTaksit: x.son, krediPlan: x.plan || '',
      banka: _pk.tutar > 0 ? (_pk.banka || null) : null,
      tip: 'kredi'
    }).replace(/"/g, '&quot;');
    html += `<tr class="ab-kredi-row ab-row-sel" data-abrow="${rowData}" onclick="abSatirTikla(this)">` +
      `<td><span class="ab-kredi-vade">${x.plan ? x.plan.replace(/^(\d+)E(\d+)T$/, '$1 Ay Ertele · $2 Taksit') : x.ay + ' Ay'}</span><span class="ab-kredi-oran">%${x.vadeFarki}</span></td>` +
      `<td><span class="ab-kredi-aylik">${fmtN(x.aylik)} ₺</span>${x.son > 0 ? '<span style="font-size:.6em;color:#7c3aed;display:block">son taksit ' + fmtK(x.son) + '</span>' : ''}</td>` +
      `<td><span class="ab-kredi-toplam">${fmtN(x.toplam)} ₺</span>` +
      (x.ek !== 0 ? '<span style="font-size:.6em;color:' + (x.ek < 0 ? '#b45309' : '#16a34a') + ';display:block">' + _abEkEt(x.ek) + (x.ek < 0 ? ' artış' : ' pazarlık') + '</span>' : '') +
      (isBest ? ' <span class="ab-kredi-badge-best">★ EN UYGUN</span>' : '') +
      `</td>` +
      `</tr>`;
  });

  if (!hasRow) {
    html += `<tr><td colspan="3" class="ab-kredi-no-data">Vade bilgisi bulunamadı</td></tr>`;
  }

  html += '</tbody></table></div>';
  html += _abAnlasPanelHtml(AK, anlasK, ekK);   // V11.88: anlaşılan tutar en altta
  resEl.innerHTML = html;
  const _nn = document.getElementById('ab-pazarlik-notu'); if (_nn && _savedNotK) _nn.value = _savedNotK;

  // Aksiyon panelini gizle — satır seçilince açılır; anlaşma yazılıysa hedef satır yeniden seçilir
  const actDiv = document.getElementById('ab-actions');
  if (actDiv) actDiv.style.display = 'none';
  if (AK.deger !== '' && window._abHedef) {
    const hr = [...resEl.querySelectorAll('tr.ab-row-sel')].find(tr => { try { const _d = JSON.parse(tr.dataset.abrow || '{}'); return String(_d.hedefAnahtar || _d.taksit) === String(window._abHedef); } catch (_e) { return false; } });
    if (hr) selectAbakusRow(hr);
  }
}


// ═══ PEŞİN → TAHSİLAT (V11.88) ═══
// Eski 'Peşin' kutusu kalktı; Nakit / EFT / Teslimde tahsilatları 'Tahsilat ekle' satırlarıdır (bkz. TAHSİLAT bölümü). Peşin tutarı artık satırların toplamıdır.
window._abPesin = window._abPesin || { sekil: 'Nakit' };
window._abPesinAktif = { tutar: 0, sekil: '' };
function _abPesinTutar() { return tahTurev().pesin; }
function _abPesinHintYaz() { /* V11.88: peşin ipucu kalktı (Tahsilat paneli kalanı gösterir) */ }
function abPesinTemizle() { window._abTah = []; window._abDisElle = []; window._abSamsungKod = ''; window._abPesin.sekil = 'Nakit'; }
// ═══ BANKA HESAPLARI (V11.63) ═══════════════════════════════════
// Admin panelinden tanımlanır (meta/bankaHesaplari: { liste:[{id, ad, iban, aktif, varsayilan:[satış noktası kodları]}] }).
// EFT seçilince aktif hesaplar çıkar; mağazanın varsayılanı hazır seçilidir. Satış kaydına hesap ADI + IBAN o günkü haliyle YAZILIR
// (listeye bağlanmaz) → hesap sonradan pasife alınsa / silinse / adı değişse eski satış aynı kalır.
const BANKA_DOC = ['meta', 'bankaHesaplari'], BANKA_LS = 'aygun_bankalar', BANKA_TTL = 30 * 60 * 1000;
window._bankalar = []; window._bankalarHam = []; window._abNakitSekil = 'Nakit'; window._abBankaId = '';
const _bEsc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const _ibanDuz = x => String(x || '').replace(/\s+/g, '').toUpperCase();
const _ibanBicim = x => _ibanDuz(x).replace(/(.{4})/g, '$1 ').trim();
function _ibanGecerli(x) {   // TR + 24 rakam, mod-97 sağlaması (yazım hatasını yakalar)
  const t = _ibanDuz(x); if (!/^TR\d{24}$/.test(t)) return false;
  let kalan = 0; const r = t.slice(4) + t.slice(0, 4);
  for (const ch of r) { const v = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch; for (const d of v) kalan = (kalan * 10 + Number(d)) % 97; }
  return kalan === 1;
}
function _bankaTemizle(l) {
  return (Array.isArray(l) ? l : []).map(b => ({
    id: String((b && b.id) || '').replace(/[^\w-]/g, '').slice(0, 40), ad: String((b && b.ad) || '').trim().replace(/\s+/g, ' ').slice(0, 40),
    iban: _ibanDuz(b && b.iban), aktif: !b || b.aktif !== false, varsayilan: Array.isArray(b && b.varsayilan) ? b.varsayilan.map(x => String(x).slice(0, 20)) : []
  })).filter(b => b.id && b.ad && b.iban);
}
async function bankalariYukle(force) {
  try {
    const o = JSON.parse(localStorage.getItem(BANKA_LS) || 'null');
    if (o && Array.isArray(o.liste)) { window._bankalarHam = o.liste; window._bankalar = _bankaTemizle(o.liste); }
    if (!force && o && Date.now() - o.ts < BANKA_TTL) return true;
    const sn = await getDoc(doc(_db, BANKA_DOC[0], BANKA_DOC[1]));
    const liste = sn.exists() && Array.isArray(sn.data().liste) ? sn.data().liste : [];
    window._bankalarHam = liste; window._bankalar = _bankaTemizle(liste);
    try { localStorage.setItem(BANKA_LS, JSON.stringify({ ts: Date.now(), liste })); } catch (_e) { /* yoksay */ }
    return true;
  } catch (e) { console.warn('bankalariYukle:', e && e.message); return false; }
}
const _trUp = x => String(x == null ? '' : x).toLocaleUpperCase('tr-TR');
function _abNokta() { try { return localStorage.getItem('svk_nokta') || ''; } catch (_e) { return ''; } }
function _abBankaVarsayilan() {   // mağazanın varsayılan hesabı; yoksa tek aktif hesap varsa o
  const ak = (window._bankalar || []).filter(b => b.aktif), nk = _trUp(_abNokta());
  return (nk && ak.find(b => b.varsayilan.some(v => _trUp(v) === nk))) || (ak.length === 1 ? ak[0] : null);
}
function _abBankaSec() {
  const ak = (window._bankalar || []).filter(b => b.aktif);
  return ak.find(b => b.id === window._abBankaId) || _abBankaVarsayilan();
}
function _abBankaSnap() { const b = _abBankaSec(); return b ? { id: b.id, ad: b.ad, iban: b.iban } : null; }
function _abBankaHtml() {
  const ak = (window._bankalar || []).filter(b => b.aktif), sec = _abBankaSec(), vr = _abBankaVarsayilan();
  if (!ak.length) return '<div class="ab-banka-bos">⚠️ Banka hesabı tanımlı değil. Yönetici: Admin panel → 🏦 Banka sekmesinden ekleyin.</div>';
  return '<div class="ab-banka-lbl">Hangi hesaba yatacak?</div>' + ak.map(b =>
    '<button type="button" class="ab-banka' + (sec && sec.id === b.id ? ' on' : '') + '" onclick="abBankaSec(\'' + b.id + '\')"><i></i><span><b>' + _bEsc(b.ad) + '</b><small>' + _bEsc(_ibanBicim(b.iban)) + '</small></span>'
    + (vr && vr.id === b.id ? '<em>★ Mağaza hesabı</em>' : '') + '</button>').join('')
    + (sec ? '' : '<div class="ab-banka-uyari">Hesap seçin — mağazanız için varsayılan hesap tanımlı değil.</div>');
}
function abBankaSec(id) { haptic(12); window._abBankaId = String(id || ''); calcAbakus(); }
window.abBankaSec = abBankaSec;
// Seçili ödeme EFT içeriyorsa hesap seçili mi? (boş = sorun yok). Yalnız SATIŞ onayında zorunlu.
function _abTahPlanSatirlari() { const pl = window._abNakitPlan; return pl && Array.isArray(pl.rows) && pl.rows.length ? pl.rows : tahPesinSatirlari(tahTurev()); }
function _abBankaEksik(sel) {
  const rows = !sel ? _abTahPlanSatirlari() : tahsilatTemiz(sel.tahsilatlar);
  const eftSat = rows.filter(r => r.tip === 'EFT');
  const legacy = !!sel && sel.type !== 'proje' && Number(sel.pesin) > 0 && sel.pesinSekli === 'EFT' && !eftSat.length;
  if (!eftSat.length && !legacy) return '';
  if (!(window._bankalar || []).some(b => b.aktif)) return '';   // hiç hesap tanımlı değilse satış engellenmez (yönetici uyarısı ekranda görünür)
  if (legacy) return (sel.banka && sel.banka.ad) ? '' : 'EFT için banka hesabı seçilmedi.';
  return eftSat.every(r => r.banka && r.banka.ad) ? '' : 'EFT tahsilatında banka hesabı seçilmedi. Tahsilat satırına dokunup hesabı seçin.';
}
// Satış / teklif anında seçili ödemenin EFT bilgisi + tahsilat satırları
function _abOdemeEk(sel) {
  if (!sel) {   // V11.88: tamamı tahsilat satırlarıyla ödenen satış
    const rows = _abTahPlanSatirlari(), eftR = rows.find(r => r.tip === 'EFT');
    return { sekil: rows.length && rows.every(r => r.tip === 'EFT') ? 'EFT' : 'Nakit', banka: eftR && eftR.banka ? eftR.banka : null, pesin: 0, pesinSekli: '', tahsilatlar: rows };
  }
  const th = tahsilatTemiz(sel.tahsilatlar), eftR = th.find(r => r.tip === 'EFT');
  if (sel.type !== 'proje' && ((Number(sel.pesin) > 0 && sel.pesinSekli === 'EFT') || eftR)) return { sekil: '', banka: sel.banka || (eftR && eftR.banka) || null, ...(th.length ? { tahsilatlar: th } : {}) };
  return { sekil: '', banka: null, ...(th.length && sel.type !== 'proje' ? { tahsilatlar: th } : {}) };
}

// Tam tahsilat satış metni: "Nakit — 20.000 ₺" veya "Nakit · Ön ödeme 10.000 ₺ + EFT (VakıfBank) 35.000 ₺ — Toplam 45.000 ₺"
function _abNakitMetin(tutar) {
  const rows = _abTahPlanSatirlari();
  if (!rows.length) return 'Nakit — ' + fmt(tutar);
  if (rows.length === 1) return tahsilatEtiket(rows[0]) + ' — ' + fmt(tutar);
  return rows.map(r => tahsilatEtiket(r) + ' ' + fmt(r.tutar)).join(' + ') + ' — Toplam ' + fmt(tutar);
}
// V11.88: kalan 0 — tahsilat satırları tutarın tamamını karşılıyor (Nakit / EFT / Teslimde [+ 3P]); kart / kredi yok.
function _abTahTamam(resEl, nakitTam, tv, dh, hazirEk) {
  const A = _abAnlasDurum(), _sn = (document.getElementById('ab-pazarlik-notu') || {}).value || '';
  window._abHedef = 'nakit';
  // V12.7: tahsilat satırları ZATEN anlaşılan genel toplamda girildi (fiyat artışı/indirimi) → fark satırlara tekrar işlenmez
  const hazir = typeof hazirEk === 'number';
  let anlas = _abAnlasCoz(A, [], nakitTam, nakitTam, _abAnlasX(tv, dh, 0));
  if (hazir) {
    const vA = parseFloat(String(A.deger || '').replace(/\s/g, '').replace(',', '.'));
    anlas = { ek: hazirEk, uyari: (hazirEk > 0 && hazirEk > nakitTam * 0.07) ? '⚠️ %7 sınırını aşıyor (%' + ((hazirEk / nakitTam) * 100).toFixed(1) + ')' : '', hedefEt: 'Tahsilat', std: 0, n: 1, aylik: 0, son: 0,
      anlasilan: _abKurus(vA), genelStd: _abKurus(vA + hazirEk), genelYeni: _abKurus(vA), nakitKarsilik: _abKurus(nakitTam - hazirEk) };
  }
  let ek = anlas.ek, uyari = anlas.uyari;
  const rows = tahPesinSatirlari(tv), son = rows.length - 1;   // son Nakit / EFT / Teslimde satırı (3P'ler bu listede yok)
  if (ek !== 0 && !hazir) {
    if (son < 0) { uyari = 'Fark işlenecek Nakit / EFT satırı yok.'; ek = 0; }
    else if (rows[son].tutar - ek <= 0) { uyari = 'Fark son tahsilat satırını (' + fmtK(rows[son].tutar) + ') aşıyor.'; ek = 0; }
    else rows[son].tutar = _abKurus(rows[son].tutar - ek);
  }
  const nakitFinal = _abKurus(Math.max(0, nakitTam - ek));
  window._abNakitPlan = { rows, ek };
  const ozet = rows.map(r => (r.tip === 'Teslimde' ? 'Teslimde' : r.tip) + ' ' + fmtK(r.tutar)).join(' + ');
  const aY = anlas.uyari ? Object.assign({}, anlas, { uyari }) : (uyari ? Object.assign({}, anlas, { uyari }) : anlas);
  let html = '<div id="ab-row-nakit-tr" class="ab-nakit-kart ab-row-sel" role="button" tabindex="0" onclick="abSatirTikla(this)"><small>Tahsilat tamam · komisyonsuz</small><b>' + fmtK(nakitFinal) + '</b><em>' + _bEsc(ozet) + '</em>'
    + (ek !== 0 ? '<s>' + fmt(nakitTam) + '</s> <span style="color:#86efac;font-size:.78rem">' + _abEkEt(ek) + (ek < 0 ? ' artış' : ' pazarlık') + '</span>' : '') + '</div>';
  html += _abAnlasPanelHtml(A, aY, ek);
  resEl.innerHTML = html;
  const nn = document.getElementById('ab-pazarlik-notu'); if (nn && _sn) nn.value = _sn;
  const satir = document.getElementById('ab-row-nakit-tr');
  if (satir) { satir.dataset.abrow = JSON.stringify({ type: 'nakit', nakit: nakitFinal, nakitBrut: nakitTam, ekIndirim: ek, sekil: '', pesin: 0, pesinSekli: '', tahsilatlar: rows }); selectAbakusRow(satir); }
}

// ═══ SATIŞ NO (V11.65) ══════════════════════════════════════════
// YENİ biçim (14 karakter): AYG + MAĞAZA HARFİ(1) + ÖDEME HARFİ(1) + YYMMDD(6) + SIRA(2) + KONTROL(1).   Örn. AYGFE26111001X
//   Ödeme harfi: K = Kart (peşin+kart de K) · T = Tüketici kredisi · N = Nakit · E = EFT (karma nakitte parçalardan biri EFT ise E)
//   Mağaza harfi: Admin → 🏦 Banka → “Mağaza harfleri” (meta/magazaHarfleri). Tanımsız satış noktası = X. PERSONEL numarada YOK.
//   Sıra: mağaza + gün + ödeme harfi başına 01–99, sonra harf+karakter (AA…). Benzersizlik: satisNoRez/{no} transaction ile rezerve edilir;
//   çevrimdışı/zaman aşımında yerel kayıtlara bakılarak devam edilir (sıranın 50–99 aralığı).
//   Kontrol karakteri: önceki 13 karakterden ağırlıklı toplam mod 31; numarada yalnız 31 karakter kullanılır (0-9 ve I O Q W Z dışındaki harfler) → tek karakter hatası ve yan yana iki karakterin yer değişimi her zaman yakalanır. O→0, I→1 yazımı düzeltilir.
// ESKİ numaralar (AYG+harf+GGAA+2 = 10 karakter ve SAT-…) DEĞİŞMEZ; arama/gösterim ikisini de tanır.
// NOT: sevkiyat-veri.js içindeki satisNoCoz kuralı bu bölümle AYNI olmalı (test/satis-no-testi.js ikisini karşılaştırır).
const SN_VERI = '0123456789ABCDEFGHJKLMNPRSTUVXY', SN_KONTROL = SN_VERI, SN_HARFLER = 'ABCDEFGHJKLMNPRSTUVY';   // SN_HARFLER: atanabilir mağaza harfleri (X = tanımsız, ayrılmış)
function satisNoKontrol(g13) {
  let t = 0; const s = String(g13);
  if (s.length !== 13) return '';
  for (let i = 0; i < 13; i++) { const v = SN_VERI.indexOf(s[i]); if (v < 0) return ''; t += (i + 1) * v; }
  return SN_KONTROL[t % 31];
}
function _satisNoHarf(sel, ek) {
  if (!sel) return ek && (ek.sekil === 'EFT' || (ek.tahsilatlar || []).some(r => r.tip === 'EFT') || (ek.pesin > 0 && ek.pesinSekli === 'EFT')) ? 'E' : 'N';
  if (sel.type === 'proje') return 'K';
  return sel.tip === 'kredi' ? 'T' : 'K';
}
const SATIS_NO_RE = /^AYG(?:[KTNE]\d{4}[0-9A-Z]{2}|[A-HJ-NPR-VXY][KTNE]\d{6}[0-9A-HJ-NPR-VXY]{2}[0-9A-HJ-NPR-VXY])$/;   // iki biçim: eski 10 karakter + yeni 14 karakter
const SATIS_NO_YENI_RE = /^AYG[A-HJ-NPR-VXY][KTNE]\d{6}[0-9A-HJ-NPR-VXY]{2}[0-9A-HJ-NPR-VXY]$/;
const satisNoGecerli = no => { const s = String(no || ''); return SATIS_NO_YENI_RE.test(s) && satisNoKontrol(s.slice(0, 13)) === s[13]; };
const _snPad = n => String(n).padStart(2, '0');
function satisNoOnek(harf, d, magaza) {   // yeni biçim: 11 karakterlik önek (AYG + mağaza + ödeme + YYMMDD)
  d = d || new Date();
  return 'AYG' + (magaza || 'X') + harf + _snPad(d.getFullYear() % 100) + _snPad(d.getMonth() + 1) + _snPad(d.getDate());
}
function satisNoOnekEski(harf, d) {   // yalnız “eski satışlara numara ata” için (eski 10 karakterlik biçim)
  d = d || new Date();
  return 'AYG' + harf + _snPad(d.getDate()) + _snPad(d.getMonth() + 1);
}
function _snSira(n) {   // 1–99 → 01–99; sonrası harf + karakter (AA, AB…); her zaman harfle başladığı için 01–99 ile karışmaz
  if (n <= 99) return _snPad(n);
  const k = n - 100, L = SN_VERI.slice(10);
  return L[Math.floor(k / 31) % 21] + SN_VERI[k % 31];
}
const SN_SIRA_SON = 99 + 21 * 31;
// Mağaza harfleri: meta/magazaHarfleri { harfler: { 'NF': 'F', … } } — yalnız yönetici yazar
const MHARF_DOC = ['meta', 'magazaHarfleri'], MHARF_LS = 'aygun_mharf', MHARF_TTL = 30 * 60 * 1000;
window._magazaHarfleri = window._magazaHarfleri || {};
function _mharfTemizle(h) {
  const o = {}, g = new Set();
  Object.keys(h && typeof h === 'object' ? h : {}).forEach(k => { const v = String(h[k] || '').toLocaleUpperCase('en-US').trim(); if (v.length === 1 && SN_HARFLER.includes(v) && !g.has(v)) { o[k] = v; g.add(v); } });
  return o;
}
async function magazaHarfleriYukle(force) {
  try {
    const o = JSON.parse(localStorage.getItem(MHARF_LS) || 'null');
    if (o && o.harfler) window._magazaHarfleri = _mharfTemizle(o.harfler);
    if (!force && o && Date.now() - o.ts < MHARF_TTL) return true;
    const sn = await getDoc(doc(_db, MHARF_DOC[0], MHARF_DOC[1]));
    const h = sn.exists() && sn.data().harfler ? sn.data().harfler : {};
    window._magazaHarfleri = _mharfTemizle(h);
    try { localStorage.setItem(MHARF_LS, JSON.stringify({ ts: Date.now(), harfler: h })); } catch (_e) { /* yoksay */ }
    return true;
  } catch (e) { console.warn('magazaHarfleriYukle:', e && e.message); return false; }
}
// V12.3: harfler artık Admin → Prim → Kapanış noktaları kaydındaki nokta.harf alanından da gelir (meta/magazaHarfleri aynalanır)
window._SN_HARFLER = SN_HARFLER;
window._samsungKodTemizle = () => { const e = document.getElementById('cust-samsung-kod'); if (e) e.value = ''; };
window._primHarfUygula = noktalar => {
  const h = {}; (Array.isArray(noktalar) ? noktalar : []).forEach(n => { if (n && n.ad && n.harf) h[n.ad] = n.harf; });
  const t = _mharfTemizle(h); if (Object.keys(t).length) window._magazaHarfleri = t;
};
const _satisNoMagazaHarf = nokta => (nokta && window._magazaHarfleri && window._magazaHarfleri[nokta]) || 'X';
async function _satisNoRezerve(no) {   // true = bizim; false = dolu; null = bilinmiyor (çevrimdışı / zaman aşımı)
  try {
    const ref = doc(_db, 'satisNoRez', no);
    const is = runTransaction(_db, async tx => { const sn = await tx.get(ref); if (sn.exists()) return false; tx.set(ref, { ts: Date.now(), u: (currentUser && (currentUser.Email || currentUser.email)) || '' }); return true; });
    return await Promise.race([is, new Promise(r => setTimeout(() => r(null), 4000))]);
  } catch (e) { console.warn('satisNoRezerve:', e && e.message); return null; }
}
async function satisNoUret(harf, nokta) {
  try { await Promise.race([magazaHarfleriYukle(), new Promise(r => setTimeout(r, 3000))]); } catch (_e) { /* yerel kopya / X ile devam */ }
  const onek = satisNoOnek(harf, new Date(), _satisNoMagazaHarf(nokta)), tam = s => onek + s + satisNoKontrol(onek + s);
  const yerel = new Set((sales || []).map(x => String((x && (x.id || x.saleNo)) || '')));
  for (let n = 1; n <= SN_SIRA_SON; n++) {
    const no = tam(_snSira(n));
    if (yerel.has(no)) continue;
    const r = await _satisNoRezerve(no);
    if (r === false) continue;
    if (r === null) {   // sunucuya ulaşılamadı: başka cihazın 01,02… almış olması olasılığına karşı sıranın üst aralığından (50–99) boş olanı al
      const bas = 50 + Math.floor(Math.random() * 50);
      for (let i = 0; i < 50; i++) { const c = tam(String(50 + (bas - 50 + i) % 50)); if (!yerel.has(c)) return c; }
    }
    return no;
  }
  return tam(_snPad(Date.now() % 100));   // ulaşılmaz son çare
}
window._satisNoOnek = satisNoOnek; window.satisNoGecerli = satisNoGecerli; window.satisNoKontrol = satisNoKontrol;

// Eski satışlara AYG numarası ata (tek seferlik, yönetici). İç kimlik (SAT-…) DEĞİŞMEZ; sales + sevkiyatlar kaydına 'satisNo' alanı eklenir.
function _eskiSatisHarf(x) {
  const f = x && x.fiyat && x.fiyat.odeme, m = String((x && x.method) || '');
  if (f) { if (f.tip === 'nakit') return f.sekil === 'EFT' ? 'E' : 'N'; if (/kredi/i.test(f.tip || '') || /TOMBank|Zip|Kredi/i.test(f.etiket || '')) return 'T'; return 'K'; }
  if (/^\s*EFT/i.test(m)) return 'E'; if (/^\s*Nakit/i.test(m)) return 'N'; if (/Kredi|TOMBank|Zip/i.test(m)) return 'T';
  return x && x.odemeTipi === 'nakit' ? 'N' : 'K';
}
async function eskiSatislaraNoAta() {
  const durum = document.getElementById('bk-no-durum'), yaz = t => { if (durum) durum.textContent = t; };
  if (!(await ayConfirm('Numarası olmayan eski satışlara ESKİ kısa biçimde (AYGE101101) satış numarası atansın mı?\n\nİç kayıt kimliği (SAT-…) değişmez; ekranlarda bu numara görünür, SAT-… ile de aranır. Yeni 14 karakterli biçim eski satışlara verilmez. Bu işlem birkaç dakika sürebilir ve geri alınmaz.'))) return;
  try {
    yaz('Satışlar okunuyor…');
    const sn = await getDocs(collection(_db, 'sales'));
    const rz = await getDocs(collection(_db, 'satisNoRez')), dolu = new Set(rz.docs.map(d => d.id));
    sn.docs.forEach(d => { const v = d.data().satisNo; if (v) dolu.add(v); });
    const bekleyen = sn.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => !x.satisNo && !SATIS_NO_RE.test(x.id) && (x.tip || 'satis') === 'satis')
      .sort((a, b) => String(a.ts || '').localeCompare(String(b.ts || '')));
    if (!bekleyen.length) { yaz('Numara atanacak eski satış yok.'); return; }
    const sayac = {}, atama = [];
    for (const x of bekleyen) {
      const t = new Date(x.ts || Date.now()), on = satisNoOnekEski(_eskiSatisHarf(x), isNaN(t) ? new Date() : t);
      let n = sayac[on] || 0, no;
      do { n++; no = on + (n <= 99 ? String(n).padStart(2, '0') : n.toString(36).toUpperCase().padStart(2, '0')); } while (dolu.has(no) && n < 1295);
      sayac[on] = n; dolu.add(no); atama.push({ id: x.id, no });
    }
    let bitti = 0;
    for (let i = 0; i < atama.length; i += 150) {
      const dilim = atama.slice(i, i + 150), wb = writeBatch(_db);
      dilim.forEach(a => { wb.update(doc(_db, 'sales', a.id), { satisNo: a.no }); wb.set(doc(_db, 'satisNoRez', a.no), { ts: Date.now(), eski: a.id }); });
      await wb.commit();
      for (const a of dilim) { try { await updateDoc(doc(_db, 'sevkiyatlar', a.id), { satisNo: a.no }); } catch (_e) { /* sevkiyat kaydı yok / erişilemedi: satış kaydındaki numara yeterli */ } }
      bitti += dilim.length; yaz(bitti + ' / ' + atama.length + ' satışa numara verildi…');
    }
    yaz('✅ ' + bitti + ' eski satışa numara atandı. Sevkiyat ekranını yenileyin (Yenile düğmesi).');
  } catch (e) { console.error(e); yaz('❌ Hata: ' + (e && e.message ? e.message : e)); }
}
window.eskiSatislaraNoAta = eskiSatislaraNoAta;

// ═══ AKILLI TAKSİT LİSTESİ (V11.88) ═══════════════════════════════
// Kural: n taksitli seçenek, DAHA ÇOK taksitli bir seçenekten pahalı ya da eşitse müşteri açısından anlamsızdır → ana listede gizlenir.
// Sabit taksitler (varsayılan: Tek çekim, 4, 9 — Admin → 🏦 Banka → “Sabit taksitler”) kuralla asla gizlenmez.
const TAKSIT_GOSTER_DOC = ['meta', 'taksitGosterim'], TAKSIT_GOSTER_LS = 'aygun_taksit_gosterim';
async function taksitGosterimYukle(force) {
  try {
    const o = JSON.parse(localStorage.getItem(TAKSIT_GOSTER_LS) || 'null');
    if (o && Array.isArray(o.sabit)) window._abTaksitSabit = _abSabitTemizle(o.sabit);
    if (!force && o && Date.now() - o.ts < BANKA_TTL) return true;
    const sn = await getDoc(doc(_db, TAKSIT_GOSTER_DOC[0], TAKSIT_GOSTER_DOC[1]));
    if (sn.exists() && Array.isArray(sn.data().sabit)) {
      window._abTaksitSabit = _abSabitTemizle(sn.data().sabit);
      try { localStorage.setItem(TAKSIT_GOSTER_LS, JSON.stringify({ ts: Date.now(), sabit: window._abTaksitSabit })); } catch (_e) { /* yoksay */ }
    }
    return true;
  } catch (e) { console.warn('taksitGosterimYukle:', e && e.message); return false; }
}
let _tgTaslak = [];
function taksitAdminHtml() {
  const hepsi = [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 15];
  return '<div style="margin-top:22px;padding-top:14px;border-top:1px solid #e4e4e8"><b style="font-size:.9rem">Sabit taksitler</b><div style="font-size:.78rem;color:#71717a;margin:4px 0 8px">Abaküs kart listesinde bu taksitler <b>her zaman</b> görünür. Diğerleri, daha çok taksitli bir seçenek aynı ya da daha ucuzsa gizlenir (müşteri isterse “Gizlenen seçenekler”den açılır).</div>'
    + '<div class="bk-chips" style="margin-bottom:8px">' + hepsi.map(n => '<button type="button" class="bk-chip' + (_tgTaslak.includes(n) ? ' on' : '') + '" onclick="tgSec(' + n + ')">' + (n === 1 ? 'Tek çekim' : n + ' taksit') + '</button>').join('') + '</div>'
    + '<div id="tg-hata" class="bk-hata"></div><button type="button" class="bk-btn kirmizi" onclick="tgKaydet()">Sabit taksitleri kaydet</button></div>';
}
window.tgSec = n => { const i = _tgTaslak.indexOf(n); if (i >= 0) _tgTaslak.splice(i, 1); else _tgTaslak.push(n); renderAdminBanka(false); };
window.tgKaydet = async () => {
  const hata = m => { const e = document.getElementById('tg-hata'); if (e) e.textContent = m; };
  const sabit = _abSabitTemizle(_tgTaslak);
  try {
    await setDoc(doc(_db, TAKSIT_GOSTER_DOC[0], TAKSIT_GOSTER_DOC[1]), { sabit, ts: Date.now(), guncelleyen: (currentUser && (currentUser.Email || currentUser.email)) || '' });
    window._abTaksitSabit = sabit;
    try { localStorage.setItem(TAKSIT_GOSTER_LS, JSON.stringify({ ts: Date.now(), sabit })); } catch (_e) { /* yoksay */ }
    hata(''); haptic(30); ayAlert('✅ Sabit taksitler kaydedildi.');
  } catch (e) { hata('Kaydedilemedi: ' + (e && e.message ? e.message : e)); }
};
// ── Admin → 🏦 Banka sekmesi ──
let _bkTaslak = [], _mhTaslak = {};
function _bkNoktalar() { try { const l = window.Sevkiyat && window.Sevkiyat.noktalar && window.Sevkiyat.noktalar(); if (l && l.length) return l; } catch (_e) { /* yoksay */ } return ['SP', 'NF', 'VŞ', 'SÇ', 'Diğer']; }
async function renderAdminBanka(yenile) {
  const el = document.getElementById('admin-banka-body'); if (!el) return;
  if (yenile !== false) { el.innerHTML = '<div class="admin-empty">Yükleniyor…</div>'; await bankalariYukle(true); await magazaHarfleriYukle(true); await taksitGosterimYukle(true); _tgTaslak = (window._abTaksitSabit || [1, 4, 9]).slice(); _mhTaslak = Object.assign({}, window._magazaHarfleri); _bkTaslak = JSON.parse(JSON.stringify(window._bankalarHam || [])).map(b => ({ id: b.id || ('b' + Math.random().toString(36).slice(2, 8)), ad: b.ad || '', iban: b.iban || '', aktif: b.aktif !== false, varsayilan: Array.isArray(b.varsayilan) ? b.varsayilan : [] })); }
  const nk = _bkNoktalar();
  el.innerHTML = '<div style="padding:4px 2px 10px;font-size:.8rem;color:#71717a">EFT satışlarında seçilecek hesaplar. Satış kaydına hesap <b>adı + IBAN o günkü haliyle</b> yazılır; hesabı sonradan pasife alsanız/silseniz eski satışlar değişmez. “Mağaza hesabı” işaretli noktada o hesap hazır seçili gelir.</div>'
    + _bkTaslak.map((b, i) => '<div class="bk-satir' + (b.aktif ? '' : ' pasif') + '"><input type="text" class="bk-ad" placeholder="Banka adı" maxlength="40" value="' + _bEsc(b.ad) + '" oninput="bkAlan(' + i + ',\'ad\',this.value)">'
      + '<input type="text" class="bk-iban" placeholder="TR00 0000 0000 0000 0000 0000 00" maxlength="40" value="' + _bEsc(_ibanBicim(b.iban)) + '" oninput="bkAlan(' + i + ',\'iban\',this.value)">'
      + '<button type="button" class="bk-btn ' + (b.aktif ? '' : 'gri') + '" onclick="bkAktif(' + i + ')">' + (b.aktif ? '✓ Aktif' : 'Pasif') + '</button><button type="button" class="bk-btn gri" onclick="bkSil(' + i + ')">Sil</button>'
      + '<div class="bk-chips">Mağaza hesabı:' + nk.map(n => '<button type="button" class="bk-chip' + (b.varsayilan.includes(n) ? ' on' : '') + '" onclick="bkNokta(' + i + ',\'' + _bEsc(n).replace(/'/g, '') + '\')">' + _bEsc(n) + '</button>').join('') + '</div></div>').join('')
    + '<div id="bk-hata" class="bk-hata"></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="bk-btn" onclick="bkEkle()">＋ Hesap ekle</button><button type="button" class="bk-btn kirmizi" onclick="bkKaydet()">Kaydet</button></div>'
    + '<div style="margin-top:22px;padding-top:14px;border-top:1px solid #e4e4e8"><b style="font-size:.9rem">Mağaza harfleri</b><div style="font-size:.78rem;color:#71717a;margin:4px 0 8px">Satış noktaları ve mağaza harfleri artık tek yerden yönetilir: <b>Admin → Prim → Kapanış</b> sekmesindeki “Satış / kapanış noktaları” (nokta adı + harf + marka ayrımı).</div></div>'
    + taksitAdminHtml()
    + '<div style="margin-top:22px;padding-top:14px;border-top:1px solid #e4e4e8"><b style="font-size:.9rem">Satış numaraları</b><div style="font-size:.78rem;color:#71717a;margin:4px 0 8px">Yeni satışlar 14 karakterli numara alır (örn. AYGFE26111001X). Eski numaralar (AYGE101101, SAT-…) <b>değişmez</b>. Aşağıdaki düğme yalnız numarası hiç olmayan SAT-… satışlara <b>eski kısa biçimde</b> (AYGE101101) numara verir; gerekmiyorsa çalıştırmayın.</div><button type="button" class="bk-btn" onclick="eskiSatislaraNoAta()">Eski satışlara numara ata</button><div id="bk-no-durum" style="font-size:.8rem;margin-top:8px"></div></div>';
}
window.renderAdminBanka = renderAdminBanka;
window.mhAlan = (n, v) => { const h = String(v || '').toLocaleUpperCase('en-US').trim(); if (h) _mhTaslak[n] = h; else delete _mhTaslak[n]; };
window.mhKaydet = async () => {
  const hata = m => { const e = document.getElementById('mh-hata'); if (e) e.textContent = m; };
  const g = {};
  for (const n of Object.keys(_mhTaslak)) {
    const h = _mhTaslak[n];
    if (!(h.length === 1 && SN_HARFLER.includes(h))) return hata(n + ': “' + h + '” kullanılamaz. Geçerli harfler: ' + SN_HARFLER.split('').join(' ') + ' (0, 1, I, O, Q, W, Z, X yasak).');
    if (g[h]) return hata('“' + h + '” harfi iki satış noktasına verilmiş (' + g[h] + ', ' + n + '). Her noktaya farklı harf verin.');
    g[h] = n;
  }
  try {
    await setDoc(doc(_db, MHARF_DOC[0], MHARF_DOC[1]), { harfler: _mhTaslak, ts: Date.now(), guncelleyen: (currentUser && (currentUser.Email || currentUser.email)) || '' });
    window._magazaHarfleri = _mharfTemizle(_mhTaslak);
    try { localStorage.setItem(MHARF_LS, JSON.stringify({ ts: Date.now(), harfler: _mhTaslak })); } catch (_e) { /* yoksay */ }
    hata(''); haptic(30); ayAlert('✅ Mağaza harfleri kaydedildi. Cihazlar en geç 30 dakika içinde (ya da yenilenince) yeni harfleri kullanır.');
  } catch (e) { hata('Kaydedilemedi: ' + (e && e.message ? e.message : e) + ' — Firestore kuralları (ASAMA-G) yayınlı olmalı.'); }
};
window.bkAlan = (i, k, v) => { if (_bkTaslak[i]) _bkTaslak[i][k] = k === 'iban' ? _ibanDuz(v) : v; };
window.bkAktif = i => { if (_bkTaslak[i]) { _bkTaslak[i].aktif = !_bkTaslak[i].aktif; renderAdminBanka(false); } };
window.bkSil = async i => { if (_bkTaslak[i] && await ayConfirm('Bu hesap silinsin mi?\n\nEski satışlardaki banka bilgisi değişmez.')) { _bkTaslak.splice(i, 1); renderAdminBanka(false); } };
window.bkNokta = (i, n) => { const b = _bkTaslak[i]; if (!b) return; const k = b.varsayilan.indexOf(n); if (k >= 0) b.varsayilan.splice(k, 1); else b.varsayilan.push(n); renderAdminBanka(false); };
window.bkEkle = () => { _bkTaslak.push({ id: 'b' + Date.now().toString(36), ad: '', iban: '', aktif: true, varsayilan: [] }); renderAdminBanka(false); };
window.bkKaydet = async () => {
  const hata = m => { const e = document.getElementById('bk-hata'); if (e) e.textContent = m; };
  const l = _bkTaslak.filter(b => String(b.ad).trim() || _ibanDuz(b.iban));
  const gorulen = new Set(), varsay = {};
  for (const b of l) {
    if (!String(b.ad).trim()) return hata('Banka adı boş olamaz.');
    if (!_ibanGecerli(b.iban)) return hata((b.ad || 'Hesap') + ': IBAN geçersiz (TR + 24 hane, doğru yazıldığından emin olun).');
    if (gorulen.has(_ibanDuz(b.iban))) return hata((b.ad) + ': aynı IBAN iki kez girilmiş.');
    gorulen.add(_ibanDuz(b.iban));
    if (b.aktif) for (const n of b.varsayilan) { if (varsay[n]) return hata(n + ' için iki hesap “mağaza hesabı” seçilmiş (' + varsay[n] + ', ' + b.ad + ').'); varsay[n] = b.ad; }
  }
  const liste = l.map(b => ({ id: b.id, ad: String(b.ad).trim().replace(/\s+/g, ' '), iban: _ibanDuz(b.iban), aktif: b.aktif !== false, varsayilan: b.varsayilan }));
  try {
    await setDoc(doc(_db, BANKA_DOC[0], BANKA_DOC[1]), { liste, ts: Date.now(), guncelleyen: (currentUser && (currentUser.Email || currentUser.email)) || '' });
    window._bankalarHam = liste; window._bankalar = _bankaTemizle(liste);
    try { localStorage.setItem(BANKA_LS, JSON.stringify({ ts: Date.now(), liste })); } catch (_e) { /* yoksay */ }
    hata(''); haptic(30); ayAlert('✅ Banka hesapları kaydedildi.'); renderAdminBanka(true);
  } catch (e) { hata('Kaydedilemedi: ' + (e && e.message ? e.message : e)); }
};

// ═══ ANLAŞTIĞIMIZ TUTAR (V11.40) — sepetteki indirim kutusu kalktı; tek indirim alanı Abaküs'te ═══
// Üç giriş şekli: toplam tutar · aylık taksit · indirim (₺ veya %). Yazılan tutar YUVARLANMAZ:
// aylık × taksit = toplam; bölünmüyorsa (ör. 23.500 ÷ 6) taksitler eşit, SON taksit kuruş farkını alır.
// Anlaşma, seçili ödeme satırına göre TL indirime çevrilir ve (eskiden olduğu gibi) tüm satırlardan aynı TL düşülür.
const _abKurus = x => Math.round((Number(x) || 0) * 100) / 100;
// Kuruşlu gösterim (yalnız tutar tam sayı değilse ",50" gibi eklenir)
function fmtK(val) {
  const n = parseFloat(val);
  if (isNaN(n)) return (val || '-');
  const r2 = Math.round(Math.abs(n) * 100) / 100;
  const tam = Math.floor(r2), kurus = Math.round((r2 - tam) * 100);
  const str = String(tam).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (kurus > 0 ? ',' + String(kurus).padStart(2, '0') : '');
  return (n < 0 && r2 > 0 ? '-' : '') + str + ' ' + _tlSym();
}
function _abTaksitBol(toplam, n) {   // aylık = aşağı kuruşa yuvarlanmış eşit pay; son taksit farkı alır
  toplam = _abKurus(toplam);
  if (!(n > 1)) return { aylik: toplam, son: 0 };
  const aylik = Math.floor(toplam * 100 / n + 1e-7) / 100;
  const son = _abKurus(toplam - aylik * (n - 1));
  return { aylik, son: Math.abs(son - aylik) < 0.005 ? 0 : son };
}
const sonTaksitNotu = (aylik, toplam, n) => { const b = _abTaksitBol(toplam, n); return b.son > 0 ? ' (son taksit ' + fmtK(b.son) + ')' : ''; };
// Bir kart satırının tutarları: ek = anlaşma indirimi (standart toplamdan düşülen TL; 0 → standart kademeli fiyat)
function _abKartHesap(nakit, oran, n, ek) {
  const brut = yuvarlaKademe(nakit / (1 - oran / 100), n);
  const aylik0 = n === 1 ? brut : yuvarlaKademe(brut / n, 1);
  const std = n === 1 ? brut : aylik0 * n;
  const e = (ek !== 0 && ek < std) ? _abKurus(ek) : 0;   // V11.81: ek < 0 = ARTIŞ (standart tutarın üstüne)
  if (!e) return { brut, std, ek: 0, toplam: std, aylik: aylik0, son: 0 };
  const toplam = _abKurus(std - e), b = _abTaksitBol(toplam, n);
  return { brut, std, ek: e, toplam, aylik: b.aylik, son: b.son };
}
const _ABANLAS_VARSAYILAN = () => ({ mod: 'toplam', deger: '', tip: 'TRY', acik: false });
const _abEkEt = ek => (ek < 0 ? '+' : '-') + fmtK(Math.abs(ek));   // V11.81: indirim '-X', artış '+X'
function _abAnlasDurum() { return window._abAnlas || (window._abAnlas = _ABANLAS_VARSAYILAN()); }
function _abAnlasSifirla() { window._abAnlas = _ABANLAS_VARSAYILAN(); window._abHedef = ''; }
// V11.88: ANLAŞILAN TUTAR = müşterinin TÜM ödeme tipleri sonrası ödeyeceği GENEL toplam (Nakit + EFT + 3P [komisyon dahil] + kalan kart/kredi).
//  X = { onTutar: kalan dışındaki her şeyin müşteri tutarı, nakitOn: bunların nakit değeri, taban: sepetin tam nakit tabanı } — verilmezse eski (tek satır) davranış.
//  Standart genel toplam = onTutar + seçili kart/kredi satırının standart tutarı. Fark (standart − anlaşılan) YALNIZ kalan kart/kredi kısma işlenir (ek: + indirim, − artış).
//  Kalan yoksa (hedef 'nakit') fark SON Nakit/EFT satırına işlenir (_abTahTamam).
// V12.19: Karma ödeme (peşin/nakit + kart taksit): standart toplam = peşin + KALAN için taksit fiyatı. Taksit fiyatı aylığı 250 ₺ basamaklara yuvarladığı için
// bu toplam, müşteriye TÜM SEPET için gösterilen taksit fiyatını aşabilir. Aşan kısım personel indirimi değil yuvarlama farkıdır → pazarlık/prim'e yazılmaz.
// Yalnız indirim (ek>0) ve yalnız saf peşin/nakit tahsilatta (dış ödeme/3P yok) uygulanır; üst sınır: ek.
const sayiYuv = v => Math.round((Number(v) || 0) * 100) / 100;
function _abYuvarlamaPayi(X, kalanNakit, oran, n, stdKalan, ek) {
  try {
    if (!X || !(ek > 0) || !(X.onTutar > 0) || X.nakitOn !== X.onTutar || !(kalanNakit > 0) || !(oran > 0) || !(n >= 1)) return 0;
    const tam = _abKartHesap(X.taban, oran, n, 0).std;   // müşterinin gördüğü: tüm sepet için standart taksit toplamı
    return Math.min(ek, Math.max(0, sayiYuv(X.onTutar + stdKalan - tam)));
  } catch (_e) { return 0; }
}
function _abAnlasCoz(A, liste0, nakit, nakitTam, X) {
  const bos = { ek: 0, uyari: '', hedefEt: '', std: 0, anlasilan: 0, aylik: 0, son: 0, n: 0, nakitKarsilik: 0, genelStd: 0, genelYeni: 0 };
  const ON = X ? Number(X.onTutar) || 0 : 0;
  const v = parseFloat(String(A.deger || '').replace(/\s/g, '').replace(',', '.'));
  const hedef = window._abHedef || '';
  let std = 0, n = 0, et = '';
  if (hedef === 'nakit') { std = X ? ON : nakitTam; n = 1; et = X ? 'Tahsilat' : 'Nakit'; }
  else if (hedef) { const sr = liste0.find(x => String(x.anahtar != null ? x.anahtar : x.taksit) === String(hedef)); if (sr) { std = sr.stdToplam; n = sr.taksit; et = sr.label + ' · ' + sr.zincir; } }
  if (!v) return { ...bos, std, hedefEt: et, n, genelStd: std ? ON + (hedef === 'nakit' ? 0 : std) : 0 };   // boş / 0 / geçersiz
  let ek;
  if (A.mod === 'indirim') {   // (eski) indirim kutusu: pozitif = indirim, eksi = artış — arayüzden kalktı, hesap uyumluluğu için duruyor
    const mut = Math.abs(v);
    ek = A.tip === 'PCT' ? _abKurus(nakitTam * mut / 100) : _abKurus(mut);
    if (v < 0) ek = -ek;
  } else {
    if (!std) return { ...bos, uyari: 'Önce yukarıdaki tablodan bir ödeme satırı seçin.' };
    if (!(v > 0)) return { ...bos, uyari: 'Tutar sıfırdan büyük olmalı.' };
    const vv = A.mod === 'aylik' ? _abKurus(v * n) : v;                  // aylık taksit → kart kısmı; genel toplam → tüm ödemeler
    const yeni = hedef === 'nakit' ? vv : _abKurus(vv - (A.mod === 'aylik' ? 0 : ON));
    if (A.mod !== 'aylik' && hedef !== 'nakit' && X && !(yeni > 0)) return { ...bos, std, hedefEt: et, n, genelStd: ON + std, uyari: 'Genel toplam, diğer tahsilatların toplamından (' + fmtK(ON) + ') büyük olmalı.' };
    ek = _abKurus(std - yeni);   // negatif = anlaşılan tutar standardın üstünde (artış)
  }
  const genelStd = std ? (hedef === 'nakit' ? std : ON + std) : 0;
  if (!ek) return { ...bos, std, hedefEt: et, n, genelStd, genelYeni: genelStd };
  if (ek > 0 && ek >= (std || nakitTam)) return { ...bos, std, hedefEt: et, n, genelStd, uyari: 'İndirim, tutardan küçük olmalı.' };
  const r = { ...bos, ek, hedefEt: et, std, n, genelStd };
  if (std) {
    r.anlasilan = _abKurus(std - ek);
    r.genelYeni = hedef === 'nakit' ? r.anlasilan : _abKurus(ON + r.anlasilan);
    const b = _abTaksitBol(r.anlasilan, n); r.aylik = b.aylik; r.son = b.son;
    // standart kart/kredi tutarının nakit değeri = nakit → anlaşılan tutarın nakit karşılığı orantılıdır; tahsilatlar kendi nakit değeriyle girer
    { const sr2 = hedef && hedef !== 'nakit' ? liste0.find(x => String(x.anahtar != null ? x.anahtar : x.taksit) === String(hedef)) : null; if (sr2 && sr2.oran) r.yuv = _abYuvarlamaPayi(X, nakit, Number(sr2.oran), Number(sr2.taksit), std, ek); }
    r.nakitKarsilik = hedef === 'nakit' ? (X ? _abKurus(X.nakitOn - ek) : r.anlasilan) : _abKurus(r.anlasilan * nakit / std);
    const taban = X ? Number(X.taban) || 0 : (hedef === 'nakit' ? nakitTam : nakit);
    const nEq = hedef === 'nakit' ? r.nakitKarsilik : (X ? Number(X.nakitOn) || 0 : 0) + r.nakitKarsilik;
    if (ek > 0 && taban > 0 && taban - nEq > taban * 0.07) r.uyari = '⚠️ %7 sınırını aşıyor (%' + (((taban - nEq) / taban) * 100).toFixed(1) + ')';
  } else if (ek > 0 && nakitTam > 0 && ek > nakitTam * 0.07) r.uyari = '⚠️ %7 sınırını aşıyor (%' + ((ek / nakitTam) * 100).toFixed(1) + ')';
  return r;
}
function _abAnlasPanelHtml(A, b, ek) {
  const tam = window._abHedef === 'nakit';   // kalan yok: yalnız genel toplam
  if (tam && A.mod === 'aylik') A.mod = 'toplam';
  if (A.mod === 'indirim') A.mod = 'toplam';   // V11.88: indirim modu kalktı (fark zaten genel toplamdan çıkar)
  const mb = (m, et) => '<button type="button" onclick="abAnlasMod(\'' + m + '\')" class="anl-cip' + (A.mod === m ? ' on' : '') + '">' + et + '</button>';
  const ph = b.genelStd > 0 && A.mod === 'toplam' ? 'standart ' + fmtK(b.genelStd) : (A.mod === 'aylik' ? 'aylık taksit' : 'genel toplam');
  const bilgi = [];
  if (b.anlasilan > 0 || b.genelYeni > 0) {
    bilgi.push('Standart ' + fmtK(b.genelStd) + ' → <b style="color:' + (ek < 0 ? '#b45309' : '#15803d') + '">' + fmtK(b.genelYeni) + '</b> <span style="color:' + (ek < 0 ? '#b45309' : '#16a34a') + '">(' + _abEkEt(ek) + ')</span>');
    if (tam) bilgi.push('Fark son Nakit / EFT satırına işlenir.');
    else { bilgi.push('Fark <b>' + _abEkEt(ek).replace('-', '−') + '</b> kalan kartlı kısma işlenir.'); if (b.n > 1) bilgi.push('Kartlı kısım <b>' + fmtK(b.anlasilan) + '</b> → ' + b.n + ' × <b>' + fmtK(b.aylik) + '</b>' + (b.son > 0 ? ' · son taksit <b>' + fmtK(b.son) + '</b>' : '')); else bilgi.push('Kartlı kısım <b>' + fmtK(b.anlasilan) + '</b>'); }
    bilgi.push('Nakit karşılığı ≈ ' + fmtK(b.nakitKarsilik));
    if (b.yuv > 0) bilgi.push('ℹ️ <b>' + fmtK(b.yuv) + '</b> taksit yuvarlamasından doğar; pazarlık/indirim sayılmaz' + (ek - b.yuv > 0.5 ? ' (kalan gerçek indirim: <b>' + fmtK(ek - b.yuv) + '</b>)' : '') + '.');
  }
  const hedefNot = !(window._abHedef) ? '<div class="anl-not">Önce tablodan bir ödeme satırı seçin; tutar o satıra göre hesaplanır.</div>' : '';
  // V11.91: opsiyonel — kapalıyken tek düğme; basılınca açılır (değer girilmişse açık kalır)
  if (!(A.acik || A.deger !== '' || ek !== 0)) return '<button type="button" id="ab-pazarlik-panel" class="anl-ac" onclick="abAnlasAcKapa()"><span>🤝 Anlaşılan tutar</span><small>opsiyonel · dokunun</small></button>';
  return '<div id="ab-pazarlik-panel" class="anl-kutu' + (ek !== 0 ? ' dolu' : '') + '">'
    + '<div class="anl-bas"><b>🤝 Anlaşılan tutar</b><span>müşteri toplamı <button type="button" class="anl-kapat" aria-label="Kapat" onclick="abAnlasAcKapa()">✕</button></span></div>'
    + '<div class="anl-cipler">' + mb('toplam', 'Genel toplam') + (tam ? '' : mb('aylik', 'Aylık taksit')) + '</div>'
    + '<input id="ab-anlas-deger" type="text" inputmode="decimal" placeholder="' + ph + '" value="' + String(A.deger || '').replace(/"/g, '') + '" onchange="abAnlasDeger(this.value)" onkeydown="if(event.key===\'Enter\'){this.blur()}" class="anl-in">'
    + (bilgi.length ? '<div class="anl-bilgi">' + bilgi.join('<br>') + '</div>' : '')
    + (b.uyari ? '<div class="anl-uyari">' + b.uyari + '</div>' : '')
    + hedefNot
    + '<input id="ab-pazarlik-notu" type="text" placeholder="Pazarlık notu (opsiyonel)…" class="anl-notu">'
    + '</div>';
}
function abAnlasMod(m) { const A = _abAnlasDurum(); A.mod = m; A.acik = true; calcAbakus(); }
function abAnlasDeger(v) { const A = _abAnlasDurum(); A.deger = String(v || '').trim(); A.acik = true; calcAbakus(); }
function abAnlasTip(v) { const A = _abAnlasDurum(); A.tip = v === 'PCT' ? 'PCT' : 'TRY'; calcAbakus(); }
function abAnlasAcKapa() { const A = _abAnlasDurum(); A.acik = !(A.acik || A.deger !== ''); if (!A.acik) A.deger = ''; calcAbakus(); }

// ═══ AKILLI TAKSİT LİSTESİ — saf fonksiyonlar (V11.88) ═══
window._abTaksitSabit = window._abTaksitSabit || [1, 4, 9];
window._abTumTaksit = false;
function _abSabitTemizle(l) { const k = [...new Set((Array.isArray(l) ? l : []).map(x => parseInt(x)).filter(x => x >= 1 && x <= 36))].sort((a, b) => a - b); return k; }
function _abTaksitGizli(liste, _nakit) {
  const sabit = new Set(window._abTaksitSabit || [1, 4, 9]), gizli = new Set();
  const fiyat = x => Number(x.tahsilat);
  liste.forEach(s => {
    if (sabit.has(s.taksit)) return;
    if (liste.some(t => t.taksit > s.taksit && fiyat(t) <= fiyat(s))) gizli.add(s.taksit);
  });
  return gizli;
}
function abTumTaksit() { window._abTumTaksit = !window._abTumTaksit; _abKaydirKoru(() => calcAbakus()); }
window.abTumTaksit = abTumTaksit;
// ═══ TAHSİLAT (V11.88) — TEK PANEL ═════════════════════════════════
// Eski 'Peşin' kutusu, '＋ 3P Tahsilat' ve Nakit/EFT sekmesi tek 'Tahsilat ekle' olarak birleşti.
//  window._abTah = [{ id, tip:'Nakit'|'EFT'|'3P'|'Teslimde', tutar (NAKİT DEĞERİ), gerekce, banka:{id,ad,iban} (EFT), komisyonlu, kart, komOran (3P) }]
//  Kalan = sepet (mağaza nakit) − Nakit/EFT/Teslimde satırları. 3P satırları mağaza hesabından ayrı düşülür (disHesap: window._abDisElle'den türetilir).
//  3P komisyonlu: müşteriden tahsil = tutar / (1 − oran/100); komisyon müşteri toplamına eklenir. Gerekçe yalnız 3P'de zorunlu.
//  Eski kayıtlar (fiyat.odeme.pesin / pesinSekli / dis) okunmaya devam eder; yeni kayıtlar odeme.tahsilatlar[] da taşır.
window._abTah = window._abTah || [];
const _tahId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
// V11.95: 3P komisyonlu müşteri tutarı abaküsle AYNI yukarı yuvarlama: brüt = kademe(nakit/(1−oran)), aylık = kademe(brüt/n), toplam = aylık×n (tek çekimde brüt)
function _tahKomMusteri(tutar, oran, taksit) {
  if (!(oran > 0 && oran < 100) || !(Number(tutar) > 0)) return _abKurus(tutar);
  const n = Math.max(1, parseInt(taksit) || 1);
  const brut = yuvarlaKademe(tutar / (1 - oran / 100), n);
  return n === 1 ? _abKurus(brut) : _abKurus(yuvarlaKademe(brut / n, 1) * n);
}
// tblOranlar'da Tip = "3P" olan satırlar: kart/POS adı + komisyon oranı (Tek çekim sütunu; yoksa ilk dolu sütun)
const _ucPSatirMi = r => String((r && r.Tip) == null ? '' : r.Tip).trim().toUpperCase() === '3P';
const _TAH_TAKSITLER = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15];
function tahUcPListe() {   // V11.90: her kart için taksit → oran haritası (1 = Tek çekim). oran = Tek (yoksa ilk dolu taksit) — eski kullanım korunur.
  const out = [];
  (typeof allRates !== 'undefined' ? allRates : []).filter(_ucPSatirMi).forEach(r => {
    const oranlar = {};
    _TAH_TAKSITLER.forEach(n => { const v = parseFloat(String(n === 1 ? r.Tek : r[n + 'Taksit']).replace(',', '.')); if (v > 0 && v < 100) oranlar[n] = v; });   // '7,526' (virgüllü metin) de okunur
    const taks = Object.keys(oranlar).map(Number).sort((x, y) => x - y);
    if (!taks.length) return;
    const ad = String(r.Kart || '') + (r.Zincir && String(r.Zincir) !== String(r.Kart) ? ' · ' + r.Zincir : '');
    if (ad.trim()) out.push({ ad, oran: oranlar[taks[0]], oranlar, taksitler: taks });
  });
  return out;
}
const _tahTaksitEt = n => (Number(n) > 1 ? n + ' Taksit' : '');
const _tahAd3P = r => (r.komisyonlu ? String(r.kart || '3P') + (_tahTaksitEt(r.taksit) ? ' · ' + _tahTaksitEt(r.taksit) : '') + (r.gerekce ? ' · ' + r.gerekce : '') : (r.gerekce || 'Gerekçe belirtilmedi'));   // V11.90: taksit etikete girer
// Satırlardan türetilen her şey (peşin tutarı, 3P listesi, banka). _abDisElle burada senkronlanır → disHesap() değişmeden çalışır.
function tahTurev() {
  const sat = (window._abTah || []).map(r => ({ ...r, tutar: _abKurus(r.tutar) })).filter(r => r.tutar > 0);
  const pesinRows = sat.filter(r => r.tip !== '3P');
  const p3 = sat.filter(r => r.tip === '3P').map(r => { const tk = r.komisyonlu ? Math.max(1, parseInt(r.taksit) || 1) : 0; return { ...r, komOran: r.komisyonlu ? Number(r.komOran) || 0 : 0, taksit: tk, musteri: r.komisyonlu ? _tahKomMusteri(r.tutar, Number(r.komOran) || 0, tk) : r.tutar }; });
  const pesin = _abKurus(pesinRows.reduce((t, r) => t + r.tutar, 0));
  const tipler = [...new Set(pesinRows.map(r => r.tip))];
  const eftR = pesinRows.find(r => r.tip === 'EFT');
  window._abDisElle = p3.map(r => ({ ad: _tahAd3P(r), tutar: r.musteri, nakit: r.tutar, komOran: r.komOran, taksit: r.taksit, kart: r.komisyonlu ? String(r.kart || '') : '', magazaCeker: true, tahId: r.id }));
  window._abPesin = window._abPesin || {}; window._abPesin.sekil = tipler.length === 1 ? tipler[0] : (tipler.length ? 'Karma' : 'Nakit');
  return { satirlar: sat, pesinRows, p3, pesin, pesinSekli: tipler.length === 1 ? tipler[0] : (tipler.length ? 'Karma' : ''), banka: eftR && eftR.banka ? eftR.banka : null,
    p3Musteri: _abKurus(p3.reduce((t, r) => t + r.musteri, 0)), p3Nakit: _abKurus(p3.reduce((t, r) => t + r.tutar, 0)) };
}
// Kayda / çıktıya giden sade satırlar (tip, tutar, gerekçe, banka)
const tahPesinSatirlari = tv => tv.pesinRows.map(r => ({ tip: r.tip, tutar: r.tutar, gerekce: String(r.gerekce || ''), ...(r.tip === 'EFT' && r.banka ? { banka: { ad: r.banka.ad, iban: r.banka.iban } } : {}) }));
// Anlaşılan tutar için: kalan dışındaki her şeyin müşteri tutarı / nakit değeri / sepetin tam nakit tabanı
function _abAnlasX(tv, dh, kalanNakit) {
  const otoT = _abKurus((dh.oto || []).reduce((t, d) => t + d.tutar, 0));
  const nakitOn = _abKurus(tv.pesin + otoT + dh.elleToplam);
  return { onTutar: _abKurus(tv.pesin + dh.disToplam), nakitOn, taban: _abKurus(nakitOn + Math.max(0, kalanNakit)) };
}
function _tahSatirHtml(r, i) {
  const tip = r.tip === '3P' ? '3P' : r.tip === 'Teslimde' ? 'TESLİMDE' : r.tip.toUpperCase();
  const alt = r.tip === '3P' ? (r.komisyonlu ? 'komisyonlu %' + String(r.komOran).replace('.', ',') + (r.taksit > 1 ? ' · ' + r.taksit + ' taksit' : ' · tek çekim') + (r.gerekce ? ' · ' + _bEsc(r.gerekce) : '') : 'komisyonsuz' + (r.gerekce ? ' · ' + _bEsc(r.gerekce) : ''))
    : (r.tip === 'EFT' && r.banka ? _bEsc(r.banka.ad) : '') + (r.gerekce ? (r.tip === 'EFT' && r.banka ? ' · ' : '') + _bEsc(r.gerekce) : '');
  const ad = r.tip === '3P' ? _bEsc(r.komisyonlu ? (r.kart || '3P') : (r.gerekce || '3P')) : _bEsc(r.tip === 'Teslimde' ? 'Teslimde alınacak' : r.tip === 'EFT' ? 'EFT' : 'Nakit');
  const sag = r.tip === '3P' && r.komisyonlu ? '<b>' + fmtK(r.musteri) + '</b><em>' + fmtK(r.tutar) + ' + ' + fmtK(r.musteri - r.tutar) + ' kom.</em>' : '<b>' + fmtK(r.tutar) + '</b>';
  return '<div class="tah-sat"><span class="tah-tip">' + tip + '</span><div class="tah-ad" onclick="tahDuzenle(\'' + r.id + '\')"><span>' + ad + '</span>' + (alt ? '<small>' + alt + '</small>' : '') + '</div><div class="tah-tut">' + sag + '</div>'
    + '<button type="button" class="tah-sil" aria-label="Sil" onclick="tahSil(\'' + r.id + '\')">✕</button></div>';
}
function tahPanelYaz(nakitTam, kalan, uyari) {
  const el = document.getElementById('ab-tah'); if (!el) return;
  const tv = tahTurev(), dh = disHesap(); window._abDisAktif = dh;
  const oto = dh.oto || [];
  const var_ = tv.satirlar.length > 0 || oto.length > 0;
  const tahsilNakit = _abKurus(tv.pesin + tv.p3Nakit + oto.reduce((t, d) => t + d.tutar, 0));
  let h = '';
  if (var_) {
    h += '<div class="tah-kutu"><div class="tah-bas"><span>Tahsilat</span><b>Tahsil edilen ' + fmtK(tahsilNakit) + '</b></div>';
    h += oto.map(d => '<div class="tah-sat kilitli"><span class="tah-tip">3P</span><div class="tah-ad"><span>' + _bEsc(d.ad) + '❖</span><small>komisyonsuz' + (d.urun ? ' · ' + _bEsc(d.urun) : '') + '</small></div><div class="tah-tut"><b>' + fmtK(d.tutar) + '</b></div></div>').join('');
    h += tv.satirlar.map((r, i) => _tahSatirHtml(r.tip === '3P' ? tv.p3.find(x => x.id === r.id) || r : r, i)).join('');
    h += '</div>';
  }
  // V12.3c: ❖ / 3P (Samsung) varsa premium "Samsung fatura kodu" kartı — isteğe bağlı; sevkiyatta sonradan da eklenebilir
  if (oto.length || (tv.p3 && tv.p3.length)) {
    const kod = String(window._abSamsungKod || ''), gecerli = /^TR\d{6}-\d{8}$/.test(kod);
    h += '<div class="sk-kart' + (gecerli ? ' ok' : '') + '" id="sk-kart"><div class="sk-ust"><span class="sk-logo">S</span><div class="sk-bas"><b>Samsung sipariş numarası</b><small>Sevkiyatta da eklenebilir</small></div><span class="sk-durum" id="sk-durum">' + (gecerli ? '✓ Doğrulandı' : (kod ? 'Eksik' : 'Opsiyonel')) + '</span></div>'
      + '<div class="sk-giris"><span class="sk-pre">TR</span><input id="sk-kod" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="17" placeholder="261116-55397249" value="' + _bEsc(kod.replace(/^TR/, '')) + '" oninput="skKodGir(this)"></div>'
      + '<div class="sk-alt">Örnek: TR261116-55397249 · Numara girilirse satış <b>Samsung faturalı</b> olarak işaretlenir ve sevkiyat/PDF\'te görünür.</div></div>';
  }
  { const kl = Math.max(0, Math.round(Number(window._abKalanNakit) || 0)), kt = kl > 0 ? '<small>' + fmtK(kl) + '</small>' : '';
    h += '<div class="tah-hizli"><button type="button" class="n" onclick="tahHizli(\'Nakit\')">Nakit' + kt + '</button><button type="button" onclick="tahHizli(\'EFT\')">EFT' + kt + '</button><button type="button" onclick="tahEkle(\'3P\')">3P<small>formlu</small></button><button type="button" onclick="tahHizli(\'Teslimde\')">Teslimde' + kt + '</button></div>'; }
  if (var_ && nakitTam != null && kalan < -0.5) h += '<div class="tah-kalan asim"><span>Tahsilat sepeti aşıyor</span><b>' + fmtK(Math.abs(kalan)) + '</b></div>';
  if (uyari) h += '<div class="tah-uyari">' + _bEsc(uyari) + '</div>';
  el.innerHTML = h;
}
// V12.3c: kod biçimi TR + 6 rakam + '-' + 8 rakam (örn. TR261116-55397249); yazarken otomatik biçimlenir, yeniden çizim yapılmaz (odak kaybolmasın)
function skKodGir(inp) {
  let d = String(inp.value || '').toUpperCase().replace(/^TR/, '').replace(/[^0-9]/g, '').slice(0, 14);
  const v = d.length > 6 ? d.slice(0, 6) + '-' + d.slice(6) : d; inp.value = v;
  window._abSamsungKod = d ? 'TR' + v : '';
  const ok = /^TR\d{6}-\d{8}$/.test(window._abSamsungKod), k = document.getElementById('sk-kart'), t = document.getElementById('sk-durum');
  if (k) k.classList.toggle('ok', ok); if (t) t.textContent = ok ? '✓ Doğrulandı' : (d ? 'Eksik' : 'Opsiyonel');
}
window.skKodGir = skKodGir;
function tahSil(id) { window._abTah = (window._abTah || []).filter(r => r.id !== id); abakusSelection = null; _abKaydirKoru(() => calcAbakus()); }
// Tek dokunuş: kalan tutarın tamamı seçilen yönteme yazılır (kısmi/karma ödemede satıra dokunup tutarı düzeltin). Kalan yoksa / EFT'de hesap belli değilse form açılır
// Admin alt bar: hızlı indirim kodu (Admin → Prim → Ayarlar'a gitmeden)
async function adminKodAc() {
  if (!isAdmin()) return;
  document.getElementById('kod-sheet')?.remove();
  const sureDk = Math.max(5, Number((window.Prim && window.Prim.ayar && window.Prim.ayar() && window.Prim.ayar().indirimLimit && window.Prim.ayar().indirimLimit.sureDk)) || 30);
  const ov = document.createElement('div'); ov.id = 'kod-sheet';
  ov.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.5);display:flex;align-items:flex-end;justify-content:center';
  const cp = [100, 250, 500, 1000];
  ov.innerHTML = '<div style="background:#fff;color:#111;width:100%;max-width:480px;border-radius:24px 24px 0 0;padding:18px 18px calc(env(safe-area-inset-bottom,0px) + 18px);font-family:inherit">'
    + '<div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:1.1rem">🎟 İndirim kodu</b><button type="button" id="ks-x" style="border:0;background:#f2f2f7;border-radius:10px;width:34px;height:34px;font-size:1rem">✕</button></div>'
    + '<div style="font-size:.78rem;color:#777;margin:2px 0 12px">Ek indirim tutarı seçin · ' + sureDk + ' dk geçerli · tek kullanımlık</div>'
    + '<div id="ks-chips" style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px">' + cp.map(v => '<button type="button" data-v="' + v + '" style="padding:12px 0;border:1.5px solid #ddd;border-radius:14px;background:#fff;font:800 .95rem inherit;font-family:inherit">' + v + ' ₺</button>').join('') + '</div>'
    + '<input id="ks-tut" inputmode="numeric" placeholder="veya tutar yazın (₺)" style="width:100%;box-sizing:border-box;margin-top:10px;padding:13px;font-size:1.05rem;border:1px solid #ddd;border-radius:14px">'
    + '<input id="ks-ger" maxlength="140" placeholder="Gerekçe (örn. rakip fiyatı, sadık müşteri)" style="width:100%;box-sizing:border-box;margin-top:8px;padding:13px;font-size:.95rem;border:1px solid #ddd;border-radius:14px">'
    + '<div id="ks-son" style="min-height:22px;margin-top:10px;text-align:center"></div>'
    + '<button type="button" id="ks-uret" style="width:100%;padding:15px;border:0;border-radius:16px;background:#1C1C1E;color:#fff;font:800 1rem inherit;font-family:inherit">Kod üret</button></div>';
  document.body.appendChild(ov);
  const q = s => ov.querySelector(s), tut = q('#ks-tut'), son = q('#ks-son');
  q('#ks-x').onclick = () => ov.remove(); ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
  q('#ks-chips').onclick = e => { const b = e.target.closest('button[data-v]'); if (!b) return; tut.value = b.dataset.v; q('#ks-chips').querySelectorAll('button').forEach(x => x.style.borderColor = x === b ? '#1C1C1E' : '#ddd'); };
  q('#ks-uret').onclick = async () => {
    const tutar = Math.round(parseFloat(String(tut.value).replace(/\./g, '').replace(',', '.')) || 0), ger = q('#ks-ger').value.trim().slice(0, 140);
    if (!(tutar > 0 && tutar <= 100000)) { son.innerHTML = '<span style="color:#c0392b">Tutarı seçin veya yazın.</span>'; return; }
    const btn = q('#ks-uret'); btn.disabled = true; btn.textContent = '…';
    try {
      let kod = '', dene = 0;
      while (!kod && dene++ < 8) { const k = String(100000 + Math.floor(Math.random() * 900000)); const sn = await getDoc(doc(_db, 'indirimKodlari', k)); if (!sn.exists()) kod = k; }
      if (!kod) throw new Error('Kod üretilemedi, tekrar deneyin');
      const t = Date.now();
      await setDoc(doc(_db, 'indirimKodlari', kod), { kod, tutar, gerekce: ger, personel: '', olusturan: (currentUser && currentUser.Email) || '', t, bitis: t + sureDk * 60000, kullanildi: false });
      son.innerHTML = '<div style="font-size:2.2rem;font-weight:800;letter-spacing:.28em;padding:6px 0">' + kod + '</div><div style="font-size:.78rem;color:#777">' + tutar.toLocaleString('tr-TR') + ' ₺ ek indirim · ' + sureDk + ' dk · tek kullanım</div>';
      btn.disabled = false; btn.textContent = 'Kodu kopyala'; btn.onclick = async () => { try { await navigator.clipboard.writeText(kod); btn.textContent = '✓ Kopyalandı'; } catch (_e) { btn.textContent = 'Kodu elle yazın'; } };
    } catch (e) { son.innerHTML = '<span style="color:#c0392b">' + String(e && e.message || e).replace(/</g, '') + '</span>'; btn.disabled = false; btn.textContent = 'Kod üret'; }
  };
}
function _abKartChipYaz() {
  const ks = document.getElementById('ab-kart'), c = document.getElementById('ab-kart-chips'); if (!ks || !c) return;
  c.innerHTML = Array.from(ks.options).map(o => '<button type="button" class="ab-kc" data-k="' + _bEsc(o.value) + '">' + _bEsc(o.value) + '</button>').join('');
  c.onclick = e => { const b = e.target.closest('.ab-kc'); if (!b) return; ks.value = b.dataset.k; calcAbakus(); };
  _abKartChipSenk();
}
function _abKartChipSenk() {
  const ks = document.getElementById('ab-kart'), c = document.getElementById('ab-kart-chips'); if (!ks || !c) return;
  c.querySelectorAll('.ab-kc').forEach(b => b.classList.toggle('on', b.dataset.k === ks.value));
}
function tahHizli(tip) {
  const kl = Math.max(0, Math.round(Number(window._abKalanNakit) || 0));
  let banka = null;
  if (tip === 'EFT') { const b = _abBankaVarsayilan(); if (b) banka = { id: b.id, ad: b.ad, iban: b.iban }; }
  if (!(kl > 0) || (tip === 'EFT' && !banka)) { tahEkle(tip); return; }
  (window._abTah = window._abTah || []).push({ id: _tahId(), tip, tutar: _abKurus(kl), gerekce: '', ...(banka ? { banka } : {}) });
  abakusSelection = null; _abKaydirKoru(() => calcAbakus());
  try { window.showToast && window.showToast(tip + ' ' + fmtK(kl) + ' eklendi · değiştirmek için satıra dokunun'); } catch (_e) { /* yoksay */ }
}
async function tahEkle(tip) { const r = await tahForm(null, tip); if (!r) return; (window._abTah = window._abTah || []).push(r); abakusSelection = null; _abKaydirKoru(() => calcAbakus()); }
async function tahDuzenle(id) {
  const m = (window._abTah || []).find(r => r.id === id); if (!m) return;
  const r = await tahForm(m); if (!r) return;
  window._abTah = window._abTah.map(x => x.id === id ? { ...r, id } : x); abakusSelection = null; _abKaydirKoru(() => calcAbakus());
}
// Form: ödeme tipi (Nakit | EFT | 3P | Teslimde) → EFT'de banka · 3P'de komisyonsuz/komisyonlu + 3P kartı · gerekçe (3P'de zorunlu) · tutar (nakit değeri)
function tahForm(mevcut, ilkTip) {
  return new Promise(resolve => {
    document.getElementById('dis-form-ov')?.remove();
    const ov = document.createElement('div'); ov.id = 'dis-form-ov';
    const kalanOner = Math.max(0, Math.round(Number(window._abKalanNakit) || 0));
    const S = { tip: (mevcut && mevcut.tip) || ilkTip || 'Nakit', komisyonlu: !!(mevcut && mevcut.komisyonlu), kart: (mevcut && mevcut.kart) || '', komOran: (mevcut && mevcut.komOran) || 0, taksit: (mevcut && parseInt(mevcut.taksit)) || 1, bankaId: (mevcut && mevcut.banka && mevcut.banka.id) || '' };
    const ucp = tahUcPListe(), banklar = (window._bankalar || []).filter(b => b.aktif);
    if (!S.bankaId) { const v = _abBankaVarsayilan(); S.bankaId = v ? v.id : ''; }
    // V11.90: ekranda seçili görünen ilk hesap ile S.bankaId senkron olsun (eskiden yalnız onchange'de doluyordu → "Hesap seçin" hatası)
    if (banklar.length && !banklar.some(b => b.id === S.bankaId)) S.bankaId = banklar[0].id;
    // V11.90: 3P kartı + taksit → oran (taksitin kendi oranı)
    const kartSec = (ad, taksit) => {
      const u = ucp.find(x => x.ad === ad) || ucp[0]; if (!u) return;
      S.kart = u.ad; S.taksit = u.oranlar[taksit] ? taksit : u.taksitler[0]; S.komOran = u.oranlar[S.taksit];
    };
    if (S.komisyonlu) kartSec(S.kart, S.taksit);
    const cip = (v, et, on) => '<button type="button" class="tah-cip' + (on ? ' on' : '') + '" data-v="' + v + '">' + et + '</button>';
    const ciz = () => {
      const t = S.tip;
      ov.innerHTML = '<div class="dis-form" role="dialog" aria-modal="true" aria-label="Tahsilat ekle"><div class="dis-form-bas"><span class="dis-form-rozet">₺</span><div><b>' + (mevcut ? 'Tahsilatı düzenle' : 'Tahsilat ekle') + '</b><small>Tutar = nakit değeri (komisyon hariç)</small></div></div>'
        + '<div class="dis-form-et">Ödeme tipi</div><div class="tah-cipler" id="tf-tip">' + ['Nakit', 'EFT', '3P', 'Teslimde'].map(x => cip(x, x === 'Teslimde' ? 'Teslimde' : x, t === x)).join('') + '</div>'
        + (t === 'EFT' ? '<div class="dis-form-et">Hesap</div>' + (banklar.length ? '<select id="tf-banka" class="dis-form-in">' + banklar.map(b => '<option value="' + _bEsc(b.id) + '"' + (b.id === S.bankaId ? ' selected' : '') + '>' + _bEsc(b.ad) + '</option>').join('') + '</select>' : '<div class="ab-banka-bos">⚠️ Banka hesabı tanımlı değil (Admin → 🏦 Banka).</div>') : '')
        + (t === '3P' ? '<div class="dis-form-et">Komisyon</div><div class="tah-cipler" id="tf-kom">' + cip('0', 'Komisyonsuz', !S.komisyonlu) + cip('1', 'Komisyonlu', S.komisyonlu) + '</div>'
          + (S.komisyonlu ? '<div class="dis-form-et">3P kartı / POS</div>' + (ucp.length ? '<select id="tf-kart" class="dis-form-in">' + ucp.map(u => '<option value="' + _bEsc(u.ad) + '"' + (u.ad === S.kart ? ' selected' : '') + '>' + _bEsc(u.ad) + '</option>').join('') + '</select>'
            + '<div class="dis-form-et">Taksit</div><div class="tah-cipler tah-taksit" id="tf-taksit">' + ((ucp.find(u => u.ad === S.kart) || ucp[0]).taksitler).map(n => cip(n, (n === 1 ? 'Tek' : n) + ' <small>%' + String((ucp.find(u => u.ad === S.kart) || ucp[0]).oranlar[n]).replace('.', ',') + '</small>', n === S.taksit)).join('') + '</div>' : '<div class="ab-banka-bos">⚠️ tblOranlar’da Tip = 3P satırı yok.</div>') : '') : '')
        + '<label class="dis-form-et" for="tf-ger">Gerekçe' + (t === '3P' ? ' <i style="color:#b91c1c;font-style:normal">(zorunlu)</i>' : ' <i style="font-style:normal;opacity:.6">(isteğe bağlı)</i>') + '</label>'
        + '<input id="tf-ger" class="dis-form-in" type="text" maxlength="60" autocomplete="off" placeholder="' + (t === '3P' ? 'Örn. Kampanya ödemesi, Ek ödeme' : 'Örn. Ön ödeme, Mağaza tahsilatı') + '" value="' + _bEsc((mevcut && mevcut.gerekce) || '') + '">'
        + '<label class="dis-form-et" for="tf-tut">Tutar (nakit değeri)</label><div class="dis-form-para"><input id="tf-tut" class="dis-form-in" type="text" inputmode="decimal" autocomplete="off" placeholder="0"><span>₺</span></div>'
        + '<div class="tah-komnot" id="tf-komnot"></div><div class="dis-form-hata" id="tf-hata"></div>'
        + '<div class="dis-form-btn"><button type="button" class="dis-form-vaz">Vazgeç</button><button type="button" class="dis-form-kay">Kaydet</button></div></div>';
      const g = id => ov.querySelector(id);
      const tut = g('#tf-tut'), ger = g('#tf-ger'), hata = g('#tf-hata');
      const tutOku = () => parseFloat(String(tut.value || '').replace(/\./g, '').replace(',', '.'));
      const komNot = () => { const n = g('#tf-komnot'); if (!n) return; const v = tutOku(); n.textContent = (t === '3P' && S.komisyonlu && v > 0 && S.komOran > 0) ? 'Komisyon sonrası tahsil edilecek' + (S.taksit > 1 ? ' (' + S.taksit + ' taksit, %' + String(S.komOran).replace('.', ',') + ')' : ' (tek çekim, %' + String(S.komOran).replace('.', ',') + ')') + ': ' + fmtK(_tahKomMusteri(v, S.komOran, S.taksit)) + ' (komisyon ' + fmtK(_tahKomMusteri(v, S.komOran, S.taksit) - v) + ' müşteri toplamına eklenir)' : ''; n.style.display = n.textContent ? 'block' : 'none'; };
      tut.value = (mevcut && mevcut.tutar) ? _disTutarBicim(String(mevcut.tutar).replace('.', ',')) : (kalanOner > 0 && !mevcut && !S._tutDokunuldu ? _disTutarBicim(String(kalanOner)) : (S._tutar || ''));
      if (S._tutar != null && S._tutar !== '') tut.value = S._tutar;
      tut.addEventListener('input', () => { tut.value = _disTutarBicim(tut.value); S._tutar = tut.value; S._tutDokunuldu = true; hata.textContent = ''; komNot(); });
      ger.addEventListener('input', () => { S._ger = ger.value; hata.textContent = ''; });
      if (S._ger != null) ger.value = S._ger;
      ov.querySelectorAll('#tf-tip .tah-cip').forEach(b => b.onclick = () => { S._ger = ger.value; S._tutar = tut.value; S.tip = b.dataset.v; ciz(); });
      ov.querySelectorAll('#tf-kom .tah-cip').forEach(b => b.onclick = () => { S._ger = ger.value; S._tutar = tut.value; S.komisyonlu = b.dataset.v === '1'; if (S.komisyonlu) kartSec(S.kart, S.taksit); ciz(); });
      const ks = g('#tf-kart'); if (ks) ks.onchange = () => { S._ger = ger.value; S._tutar = tut.value; kartSec(ks.value, S.taksit); ciz(); };
      ov.querySelectorAll('#tf-taksit .tah-cip').forEach(b => b.onclick = () => { S._ger = ger.value; S._tutar = tut.value; kartSec(S.kart, parseInt(b.dataset.v)); ciz(); });
      const bs = g('#tf-banka'); if (bs) bs.onchange = () => { S.bankaId = bs.value; };
      komNot();
      const kaydet = () => {
        const v = tutOku();
        if (!(v > 0)) { hata.textContent = 'Geçerli bir tutar girin.'; tut.focus(); return; }
        if (t === '3P' && !ger.value.trim()) { hata.textContent = '3P için gerekçe yazın.'; ger.focus(); return; }
        if (t === '3P' && S.komisyonlu && !(S.komOran > 0)) { hata.textContent = '3P kartı / POS seçin.'; return; }
        const r = { id: (mevcut && mevcut.id) || _tahId(), tip: t, tutar: _abKurus(v), gerekce: ger.value.trim() };
        if (t === 'EFT') { const sel = g('#tf-banka'); if (sel && sel.value) S.bankaId = sel.value;   // V11.90: o anki seçimi doğrudan oku
          const b = banklar.find(x => x.id === S.bankaId); if (banklar.length && !b) { hata.textContent = 'Hesap seçin.'; return; } if (b) r.banka = { id: b.id, ad: b.ad, iban: b.iban }; }
        if (t === '3P') { r.komisyonlu = !!S.komisyonlu; if (S.komisyonlu) { r.kart = S.kart; r.komOran = S.komOran; r.taksit = S.taksit || 1; } }
        kapat(r);
      };
      tut.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); kaydet(); } });
      g('.dis-form-kay').onclick = kaydet; g('.dis-form-vaz').onclick = () => kapat(null);
    };
    const kapat = v => { ov.remove(); document.removeEventListener('keydown', esc); resolve(v); };
    const esc = e => { if (e.key === 'Escape') kapat(null); };
    document.addEventListener('keydown', esc);
    ov.addEventListener('click', e => { if (e.target === ov) kapat(null); });
    document.body.appendChild(ov); ciz();
  });
}
// V11.79: tutar alanı yalnız rakam (mobilde sayı tuş takımı, harf girilmez, binlik nokta otomatik)
function _disTutarBicim(v) {
  let t = String(v || '').replace(/[^\d,]/g, ''); const vi = t.indexOf(',');
  let tam = vi < 0 ? t : t.slice(0, vi), kes = vi < 0 ? '' : t.slice(vi + 1).replace(/,/g, '').slice(0, 2);
  tam = tam.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return tam + (vi < 0 ? '' : ',' + kes);
}
// V11.73: mağazaya ödenecek tutar yok (hepsi firmaya) → seçilecek ödeme satırı yoktur, devam serbest
function _abHepsiDis() { try { const h = disHesap(); return h.magaza <= 0 && disVar(h); } catch (_e) { return false; } }
function _abSadeceDis(resEl, h) {
  tahPanelYaz(h.magaza, 0, '');
  resEl.innerHTML = '<div class="ab-dis-not">✓ Tüm tutar 3P Tahsilat (firmaya doğrudan ödenir); mağazaya tahsilat yok. Aşağıdan devam edebilirsiniz.</div>';
  abakusSelection = null; window._abPesinAktif = { tutar: 0, sekil: '' };
  const actDiv = document.getElementById('ab-actions'); if (actDiv) actDiv.style.display = 'block';
  const infoDiv = document.getElementById('ab-selection-info');
  if (infoDiv) infoDiv.innerHTML = '<span class="ab-sel-chip ab-sel-nakit">3P ' + fmt(h.disToplam) + ' · Mağaza 0 ₺</span>';
}
function calcAbakus() {
  try { renderEnIyiOneri(); } catch (e) { console.warn('öneri:', e); }
  // QF planı varsa koru — render sonrası geri yüklenecek
  const _savedPlan = (abakusSelection && abakusSelection.kart) ? {...abakusSelection} : null;
  abakusSelection = null;
  // Aksiyon panelini gizle
  const actDiv = document.getElementById('ab-actions');
  if (actDiv) actDiv.style.display = 'none';
  const waBtn = document.getElementById('ab-wa-btn');
  if (waBtn) waBtn.style.display = 'none';

  // Pazarlık notunu innerHTML yazmadan ÖNCE kaydet (anlaşılan tutar değeri window._abAnlas içinde tutulur)
  const _pazNotEl = document.getElementById('ab-pazarlik-notu');
  const _savedNot = _pazNotEl ? (_pazNotEl.value || '') : '';
  const A = _abAnlasDurum();

  // V11.69/V11.88: ❖ (firmaya ödenen) ve 3P tahsilatlar mağaza hesabından düşülür; Nakit/EFT/Teslimde tahsilatları 'peşin' olarak kalandan düşülür
  const _tv = tahTurev();            // _abDisElle burada senkronlanır → disHesap() güncel
  const _dh = disHesap();
  window._abDisAktif = _dh;
  window._abNakitPlan = null; window._nakitEkIndirim = 0;
  let nakit = _dh.magaza;
  // Nakit: kredi sekmesinde ab-nakit-kredi, kart sekmesinde ab-nakit kullan
  const aktifTab = window._abAktifTab === 'kredi' ? 'kredi' : 'kart';   // V11.88: Nakit/EFT sekmesi kalktı
  const nakit2El = document.getElementById(aktifTab === 'kredi' ? 'ab-nakit-kredi' : 'ab-nakit');
  if (nakit2El && nakit2El.value !== '') {
    const mn2 = parseFloat(nakit2El.value.replace(',', '.'));
    if (!isNaN(mn2) && mn2 > 0) nakit = mn2;
  }

  // ── Tahsilat (Nakit / EFT / Teslimde) — komisyonsuz; KALAN tutar kart / krediyle ödenir ──
  const nakitTam = nakit;                       // tahsilat düşülmeden önceki net nakit (mağaza)
  window._abBazNakit = nakitTam;
  const pesin = _tv.pesin;
  const kalanNakit = _abKurus(nakitTam - pesin);
  window._abKalanNakit = Math.max(0, kalanNakit);
  const pesinSekli = pesin > 0 ? _tv.pesinSekli : '';
  window._abPesinAktif = { tutar: pesin, sekil: pesinSekli, tahsilatlar: tahPesinSatirlari(_tv), banka: _tv.banka };
  // V12.7: anlaşılan genel toplam = girilen tahsilatların toplamı ise (fiyat artırıldı/azaltıldı, tahsilat yeni tutarla girildi) → "aşıyor/kalan" değil, tamamlanmış satış
  const _vAn = parseFloat(String(A.deger || '').replace(/\s/g, '').replace(',', '.'));
  const _anlasTam = A.mod === 'toplam' && _vAn > 0 && pesin > 0 && Math.abs(kalanNakit) > 0.5 && Math.abs(_abKurus(_tv.pesin + _dh.disToplam) - _vAn) <= 0.5 && kalanNakit < nakitTam;
  const _asimUyari = !_anlasTam && pesin > 0 && kalanNakit < -0.5 ? 'Tahsilat toplamı (' + fmtK(pesin) + ') sepet tutarını (' + fmtK(nakitTam) + ') aşıyor. Satırları düzeltin.' : '';
  tahPanelYaz(nakitTam, _anlasTam ? 0 : kalanNakit, _asimUyari);
  if (pesin > 0) nakit = nakitTam - pesin;
  window._abX = _abAnlasX(_tv, _dh, nakit);

  const resEl = document.getElementById('ab-result');
  if (!resEl) return;

  // V11.88: tahsilat sepeti aşıyor → seçim yok
  if (_asimUyari) { resEl.innerHTML = '<div class="ab-no-data">' + _bEsc(_asimUyari) + '</div>'; return; }
  // V11.69: mağazaya ödenecek tutar yok (hepsi firmaya) → ödeme sekmeleri yerine bilgi kartı
  if (_dh.magaza <= 0 && disVar(_dh)) { _abSadeceDis(resEl, _dh); return; }
  // V11.88: tahsilat satırları tutarın TAMAMINI karşılıyor (kalan 0) → kart/kredi yok; tam Nakit/EFT satışı
  if (_anlasTam) { _abTahTamam(resEl, nakitTam, _tv, _dh, kalanNakit); return; }
  if (pesin > 0 && kalanNakit <= 0.5) { _abTahTamam(resEl, nakitTam, _tv, _dh); return; }
  if (window._abHedef === 'nakit') window._abHedef = '';   // kalan oluştu: eski 'nakit' hedefi geçersiz

  // ── Tüketici Kredisi sekmesi ──────────────────────────────────
  if (aktifTab === 'kredi') {
    const kurum = window._abKrediKurum || '';
    const zRowsK = allRates.filter(r => r.Kart === kurum && (r.Tip||'').toLowerCase() === 'kredi');
    if (!zRowsK.length) {
      resEl.innerHTML = '<div class="ab-no-data">Kredi verisi bulunamadı.</div>';
      return;
    }
    _calcAbakusKredi(resEl, zRowsK, nakit, kurum);
    return;
  }

  // ── Kart sekmesi ──────────────────────────────────────────────
  const ks = document.getElementById('ab-kart');
  if (!ks) return;
  _abKartChipSenk();
  const secKart = ks.value;
  const maxT = KART_MAX_TAKSIT[secKart] || 9;
  const zRows = allRates.filter(r => r.Kart === secKart && !_ucPSatirMi(r) && (r.Tip || '').toLowerCase() !== 'kredi');   // V11.88: Tip=3P satırları (3P komisyon oranları) kart listesine girmez

  if (!zRows.length) {
    resEl.innerHTML = '<div class="ab-no-data">Bu kart için oran bulunamadı.</div>';
    return;
  }


  const TAK = [
    { label: 'Tek Çekim', n: 1, key: 'Tek', oncelik: 9 },
    { label: '2 Taksit', n: 2, key: '2Taksit', oncelik: 8 },
    { label: '3 Taksit', n: 3, key: '3Taksit', oncelik: 7 },
    { label: '4 Taksit', n: 4, key: '4Taksit', oncelik: 1 },
    { label: '5 Taksit', n: 5, key: '5Taksit', oncelik: 2 },
    { label: '6 Taksit',  n: 6,  key: '6Taksit',  oncelik: 3 },
    { label: '7 Taksit',  n: 7,  key: '7Taksit',  oncelik: 4 },
    { label: '8 Taksit',  n: 8,  key: '8Taksit',  oncelik: 5 },
    { label: '9 Taksit',  n: 9,  key: '9Taksit',  oncelik: 6 },
    { label: '12 Taksit', n: 12, key: '12Taksit', oncelik: 7 },
    { label: '15 Taksit', n: 15, key: '15Taksit', oncelik: 8 }
  ];

  // Kart satırları: ek = anlaşma indirimi (TL, standart toplamdan düşülür). ek=0 → standart (kademeli) fiyat.
  // V12.19: karma ödemede (peşin + taksit) taksit tablosundaki 250 ₺'lik aylık basamak yuvarlaması indirim sayılmaz
  const _X0 = _abAnlasX(_tv, _dh, nakit);
  const uretListe = ek => {
    const enKarliMap = {};
    zRows.forEach(satir => {
      TAK.forEach(td => {
        if (td.n > maxT) return;
        const oran = parseFloat(satir[td.key]);
        if (isNaN(oran) || oran <= 0) return;
        const h = _abKartHesap(nakit, oran, td.n, ek);
        const _yuv = _abYuvarlamaPayi(_X0, nakit, oran, td.n, h.std, h.ek);
        if (!enKarliMap[td.n] || oran < enKarliMap[td.n].oran) {
          enKarliMap[td.n] = {
            label: td.label,
            taksit: td.n,
            oncelik: td.oncelik,
            kart: satir.Kart,
            zincir: satir.Zincir,
            oran,
            tahsilat: pesin + h.toplam,   // GENEL TOPLAM (peşin + kart); peşin yoksa kart toplamı
            kartTutar: h.toplam,          // yalnızca kartla çekilecek tutar
            pesin, pesinSekli, tahsilatlar: pesin > 0 ? tahPesinSatirlari(_tv) : [],
            banka: _tv.banka,   // V11.63/V11.88: tahsilat satırındaki EFT hesabı (satış kaydına ad + IBAN yazılır)
            tahsilatBrut: h.brut,         // yuvarlama öncesi — loglama için
            stdToplam: h.std,             // anlaşma indirimi öncesi standart kart tutarı
            ekIndirim: sayiYuv(h.ek - _yuv),   // anlaşma (pazarlık) indirimi — teklif/PDF için (V12.19: yuvarlama payı düşülmüş)
            ekYuvarlama: _yuv,
            aylik: h.aylik,
            sonTaksit: h.son,             // taksit tutarı bölünmüyorsa son taksit (0 = hepsi eşit)
            karli: oran < KOMISYON_ESIGI,
            aciklama: satir.Aciklama ? String(satir.Aciklama) : ''
          };
        }
      });
    });
    return Object.values(enKarliMap).sort((a, b) => a.oncelik - b.oncelik);
  };
  // 1) standart liste → 2) anlaşılan tutar (varsa) TL indirime çevrilir → 3) liste indirimle yeniden üretilir
  const liste0 = uretListe(0);
  const anlas = _abAnlasCoz(A, liste0, nakit, nakitTam, _abAnlasX(_tv, _dh, nakit));
  const ekIndirim = anlas.ek;
  const liste = ekIndirim !== 0 ? uretListe(ekIndirim) : liste0;
  if (!liste.length) {
    resEl.innerHTML = '<div class="ab-no-data">Hesaplanacak oran bulunamadı.</div>';
    return;
  }

  const mutlakEnKarli = liste.slice().sort((a, b) => a.oran - b.oran)[0];
  // V11.88: AKILLI TAKSİT LİSTESİ — daha çok taksitli bir seçenek aynı ya da daha ucuzsa, azı gösterilmez (4T < 3T ise 3T gizli). Sabit taksitler (Admin) her zaman görünür.
  const _gizliSet = _abTaksitGizli(liste, nakit);
  if (_gizliSet.size && _savedPlan && _savedPlan.kart && _gizliSet.has(parseInt(_savedPlan.taksit))) _gizliSet.clear();   // plan gizli bir satırı seçiyorsa hepsi görünür
  let html = '';
  // İndirim % hesapla (satır indirimi + anlaşma indirimi)
  const _brutTotal = _dh.listeToplam;
  const _toplamIndBant = _dh.itemDisc + Math.max(0, ekIndirim);
  const _indPct = _brutTotal > 0 ? ((_toplamIndBant / _brutTotal) * 100).toFixed(1) : 0;
  const _indRozetHTML = _toplamIndBant > 0
    ? `<span style="font-size:.58rem;background:#dcfce7;color:#15803d;border-radius:5px;padding:1px 6px;font-weight:800;margin-left:4px">%${_indPct} İndirim</span>`
    : '';
  // V11.91: "Kalan" tek yerde — tahsilat varsa ödeme dağılımı: Sepet − Tahsilat = Kartla ödenecek (nakit değeri)
  const _dagit = pesin > 0 || (_dh && _dh.disToplam > 0);
  const _sepetTop = _abKurus(nakitTam + (_dh ? _dh.disToplam : 0));
  html += `<div class="ab-nakit-row"><span>${_dagit ? 'Kartla ödenecek <small style="font-weight:600;opacity:.7">(nakit değeri)</small>' : 'Baz Nakit'}</span><strong>${fmt(nakit)}</strong>${_indRozetHTML}<span class="ab-kart-badge">${secKart} · max ${maxT}T</span></div>`
    + (_dagit ? `<div class="ab-dagit">Sepet <b>${fmtK(_sepetTop)}</b> − Tahsilat <b>${fmtK(_abKurus(_sepetTop - nakit))}</b> = Kalan <b>${fmtK(nakit)}</b></div>` : '');

  html += `<div class="ab-table-wrap${window._abTumTaksit ? ' ab-tum-taksit' : ''}">
    <table class="ab-table">
      <thead>
        <tr>
          <th>Taksit</th>
          <th>Zincir POS</th>
          <th>Aylık Taksit</th>
          <th>${pesin > 0 ? 'Kart Tutarı' : 'Toplam Tahsilat'}</th>
          <th></th>
        </tr>
      </thead>
      <tbody>`;

  const nakitFinal = Math.max(0, nakitTam - ekIndirim);   // V11.63: Nakit satırı kart tablosundan kalktı → 'Nakit / EFT' sekmesi
  liste.forEach(s => {
    const isEK = s === mutlakEnKarli;
    const rowCls = (isEK ? 'ab-row-best ab-row-sel' : (s.karli ? 'ab-row-good ab-row-sel' : 'ab-row-sel')) + (_gizliSet.has(s.taksit) ? ' ab-row-gizli' : '');
    const vurgu = s.taksit >= 4 ? '<span class="ab-taksit-dot"></span>' : '';
    const badge = isEK ? '<span class="ab-badge-best">★ EN KARLI</span>' : (s.karli ? '<span class="ab-badge-good">✓ UYGUN</span>' : '');
    html += `<tr class="${rowCls}" onclick="abSatirTikla(this)">
        <td><strong>${s.label}</strong>${vurgu}</td>
        <td class="ab-zincir-cell">${s.zincir}</td>
        <td class="ab-mono">${fmtK(s.aylik)}${s.sonTaksit > 0 ? '<span style="font-size:.58em;color:#7c3aed;display:block">son taksit ' + fmtK(s.sonTaksit) + '</span>' : ''}</td>
        <td class="ab-mono ab-tahsilat-cell">${fmtK(pesin > 0 ? s.kartTutar : s.tahsilat)}${s.ekIndirim !== 0 ? '<span style="font-size:.58em;color:' + (s.ekIndirim < 0 ? '#b45309' : '#16a34a') + ';display:block">' + _abEkEt(s.ekIndirim) + (s.ekIndirim < 0 ? ' artış' : ' pazarlık') + '</span>' : ''}</td>
        <td class="ab-badge-cell">${badge}</td>
      </tr>`;
  });

  html += `</tbody></table></div>`;
  if (_gizliSet.size) html += '<button type="button" class="ab-gizli-btn" onclick="abTumTaksit()">' + (window._abTumTaksit ? '▴ Gizlenen seçenekleri sakla' : '▾ Gizlenen seçenekler (' + [..._gizliSet].sort((a, b) => a - b).join(', ') + ' taksit)') + '</button>';
  // ── Anlaşılan tutar (tek alan, en altta): genel toplam · aylık taksit ──
  html += _abAnlasPanelHtml(A, anlas, ekIndirim);

  // Zincir detayları
  html += `<details class="ab-all-zincir"><summary class="ab-all-zincir-summary">Tüm Zincir Detayları</summary><div class="ab-zincir-grid">`;
  zRows.forEach(satir => {
    html += `<div class="ab-zincir-card"><div class="ab-zincir-card-title">${satir.Zincir}</div><table class="ab-table ab-table-sm"><tbody>`;
    TAK.forEach(td => {
      if (td.n > maxT) return;
      const oran = parseFloat(satir[td.key]);
      if (isNaN(oran) || oran <= 0) return;
      const hz = _abKartHesap(nakit, oran, td.n, ekIndirim);
      const karli = oran < KOMISYON_ESIGI;
      html += `<tr class="${karli ? 'ab-row-good' : ''}"><td>${td.label}</td><td class="ab-mono">${fmtK(hz.aylik)}</td><td class="ab-mono">${fmtK(hz.toplam)}</td></tr>`;
    });
    html += `</tbody></table></div>`;
  });
  html += `</div></details>`;
  resEl.innerHTML = html;

  // innerHTML sonrası pazarlık notunu geri yükle
  const _newNot = document.getElementById('ab-pazarlik-notu');
  if (_newNot && _savedNot) { _newNot.value = _savedNot; }

  // data-abrow attribute'larını DOM'a yaz (innerHTML set edildikten sonra)
  const nakitRow = resEl.querySelector('#ab-row-nakit-tr');
  if (nakitRow) {
    nakitRow.dataset.abrow = JSON.stringify({ type: 'nakit', nakit: nakitFinal, nakitBrut: nakitTam, ekIndirim });
    // Global'e de yaz — selectAbakusRow'dan önce erişilirse kaybolmasın
    window._nakitEkIndirim = ekIndirim || 0;
  }
  const allRows = resEl.querySelectorAll('tr.ab-row-sel:not(#ab-row-nakit-tr)');
  let li = 0;
  allRows.forEach(tr => {
    if (li < liste.length) { tr.dataset.abrow = JSON.stringify(liste[li]); li++; }
  });
  // Anlaşılan tutar girildiyse hedef satır yeniden seçilir (render seçimi sildi; eylem paneli açık kalsın)
  if (A.deger !== '' && window._abHedef && !(_savedPlan && _savedPlan.kart)) {
    const hr = [...resEl.querySelectorAll('tr.ab-row-sel')].find(tr => {
      try { const d = JSON.parse(tr.dataset.abrow || '{}'); return window._abHedef === 'nakit' ? d.type === 'nakit' : String(d.hedefAnahtar || d.taksit) === String(window._abHedef); } catch (e) { return false; }
    });
    if (hr) selectAbakusRow(hr);
  }
  // QF planı varsa: render sonrası eşleşen satırı bul ve seç
  if (_savedPlan && _savedPlan.kart) {
    abakusSelection = _savedPlan; // geri yükle
    const _planKart   = _savedPlan.kart;
    const _planTaksit = _savedPlan.taksit;
    setTimeout(() => {
      let matched = null;
      resEl.querySelectorAll('tr.ab-row-sel').forEach(tr => {
        try {
          const d = JSON.parse(tr.dataset.abrow || '{}');
          if (d.kart === _planKart && parseInt(d.taksit) === parseInt(_planTaksit)) matched = tr;
        } catch (e) { /* yoksay */ }
      });
      if (matched) {
        selectAbakusRow(matched);
        // Plan kullanıldı — item'dan temizle (bir kerelik)
        if (basket.length > 0 && basket[0]._qfKart) {
          delete basket[0]._qfKart;
          delete basket[0]._qfTaksit;
          delete basket[0]._qfZincir;
          delete basket[0]._qfPlanLabel;
          delete basket[0]._qfAylik;
        }
        // V11.68: tek seferlik, hafif — seçilen satır görünmüyorsa 'nearest' (en alta inme yok)
        try { matched.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_e) { /* yoksay */ }
      }
    }, 50);
  }
}

// ═══ ABAKÜS KAYDIRMA KURALLARI (V11.68) ═════════════════════════
// Ekran kendiliğinden kaymaz. Tek istisna: kullanıcı bir ödeme satırına İLK kez dokunduğunda "Satışa devam" paneli hiç görünmüyorsa 'nearest'.
window._abKaydirIzin = false;
function krediElleSec() {
  const c = window._abKdCtx, inp = document.getElementById('kd-elle-inp'), msg = document.getElementById('kd-elle-msg'); if (!c || !inp) return;
  const v = parseFloat(String(inp.value).replace(/\s/g, '').replace(',', '.'));
  if (!(v >= c.taban - 0.5)) { if (msg) msg.textContent = 'Kredi toplamı ' + fmtK(c.taban) + ' tutarından az olamaz (destekli tutar + diğer ürünlerin nakit fiyatı).'; return; }
  window._abKdElle = { plan: c.kd.plan, tutar: Math.round(v * 100) / 100 };
  calcAbakus();
  setTimeout(() => { const r = document.querySelector('.ab-destek-elle-row'); if (r) abSatirTikla(r); }, 60);
}
function abSatirTikla(el) {
  window._abKaydirIzin = true;
  if (el && el.id === 'ab-row-nakit-tr') window._abNakitOnay = true;   // V11.71: Nakit/EFT tutarı onaylandı → panel açılır
  try { selectAbakusRow(el); } finally { window._abKaydirIzin = false; }
  // V11.71: seçilen satır alt panelin arkasında kalmasın (CSS scroll-margin-bottom ile panel payı bırakılır)
  try { requestAnimationFrame(() => { try { el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_e) { /* yoksay */ } }); } catch (_e) { /* yoksay */ }
}
window.abSatirTikla = abSatirTikla;
function _abPanelKaydir(actDiv, ilkAcilis) {
  if (!window._abKaydirIzin || !ilkAcilis || !actDiv) return;      // yazma / sekme / banka / yeniden hesap → asla
  try {
    const r = actDiv.getBoundingClientRect(), vh = window.innerHeight || document.documentElement.clientHeight;
    if (r.bottom > 0 && r.top < vh) return;                          // zaten (kısmen) görünüyor → kaydırma yok
    actDiv.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } catch (_e) { /* yoksay */ }
}
// Yeniden çizimde kaydırma konumunu koru (innerHTML içerik boyunu bir an küçültüp ekranı sıçratmasın)
function _abKaydirKoru(fn) {
  const kaplar = [document.getElementById('abakus-modal'), document.querySelector('.abakus-body')].filter(Boolean);
  const eski = kaplar.map(k => k.scrollTop);
  try { return fn(); } finally { kaplar.forEach((k, i) => { if (k.scrollTop !== eski[i]) k.scrollTop = eski[i]; }); }
}
// EFT seçilince banka listesi görünür kalsın (yalnız kullanıcı Nakit/EFT veya peşin şeklini değiştirdiğinde, bir kez, 'nearest')
function _abBankaGoster() {
  requestAnimationFrame(() => { const w = document.querySelector('.ab-banka-wrap'); if (w) { try { w.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_e) { /* yoksay */ } } });
}

function selectAbakusRow(rowEl) {
  haptic(14);
  document.querySelectorAll('.ab-row-selected').forEach(r => r.classList.remove('ab-row-selected'));
  rowEl.classList.add('ab-row-selected');
  try {
    const raw = rowEl.dataset.abrow || '{}';
    const parsed = JSON.parse(raw);
    // Anlaşılan tutar seçili satıra bağlıdır: satır değişince (toplam / aylık modunda) tutar yeni satıra göre yeniden hesaplanır
    {
      const yeniHedef = parsed.type === 'nakit' ? 'nakit' : (parsed.hedefAnahtar ? String(parsed.hedefAnahtar) : (parsed.taksit ? String(parsed.taksit) : ''));
      const _A = _abAnlasDurum();
      const degisti = yeniHedef !== (window._abHedef || '');
      window._abHedef = yeniHedef;
      if (degisti && _A.deger !== '' && _A.mod !== 'indirim' && !window._abYenidenHesap) {
        window._abYenidenHesap = true;
        try { calcAbakus(); } finally { window._abYenidenHesap = false; }
        return;
      }
    }
    // ❖ Proje: nakit satırı seçilmiş ama sepette proje fiyatı var — null değil proje objesi yaz
    if (parsed.type === 'nakit') {
      window._nakitEkIndirim = parsed.ekIndirim || 0;
      const _projeItems = [];   // V11.69: eski 'proje' seçimi artık üretilmez (dış ödeme)
      if (_projeItems.length > 0) {
        const _projeGrupLbl = [...new Set(_projeItems.map(bi =>
          (bi._projeGrup||'Proje').replace(/\s+[\d.,[\]\s]+.*$/, '').trim()
        ))].join(' · ');
        const _projeToplam = _projeItems.reduce((s,bi) => s + Math.max(0, Number(bi._projeNakit)), 0)
          + basket.filter(bi => bi._projeNakit === undefined).reduce((s,bi) =>
              s + Math.max(0, (bi.nakit||0) - (bi.itemDisc||0)), 0);
        abakusSelection = {
          type:       'proje',
          projeLabel: _projeGrupLbl,
          nakit:      _projeToplam,
          ekIndirim:  parsed.ekIndirim || 0
        };
      } else {
        abakusSelection = null;
      }
    } else {
      abakusSelection = parsed;
    }

    // Bilgi kutusu
    const bilgiKutusu = document.getElementById('kart-bilgi-kutusu');
    if (bilgiKutusu) {
      if (window._infoTimeout) clearTimeout(window._infoTimeout);
      bilgiKutusu.style.display = 'none';
      bilgiKutusu.innerHTML = '';
      if (parsed.aciklama && typeof parsed.aciklama === 'string' && parsed.aciklama.trim() !== '') {
        bilgiKutusu.innerHTML = '<span>💡</span> <span>' + parsed.aciklama + '</span>';
        bilgiKutusu.style.display = 'flex';
        window._infoTimeout = setTimeout(() => { bilgiKutusu.style.display = 'none'; }, 10000);
      }
    }

    // Aksiyon paneli — try içinde, parsed erişilebilir
    const actDiv = document.getElementById('ab-actions');
    const infoDiv = document.getElementById('ab-selection-info');
    if (actDiv) {
      const ilkAcilis = actDiv.style.display === 'none' || actDiv.style.display === '';
      actDiv.style.display = 'block';
      // V11.68: otomatik en alta kaydırma KALDIRILDI (peşin tutar yazarken / Nakit-EFT / banka seçerken ekran kaymasın).
      // Yalnız kullanıcı bir ödeme satırına İLK kez dokunduysa ve panel ekranda görünmüyorsa hafifçe (nearest).
      _abPanelKaydir(actDiv, ilkAcilis);
      if (infoDiv) {
        if (abakusSelection === null) {
          // Saf nakit seçildi (❖ yok)
          const _nakitVal = parsed.nakit || 0;
          const _ekStr = parsed.ekIndirim
            ? ' <span style="color:#16a34a;font-size:.8em">(' + _abEkEt(parsed.ekIndirim) + ')</span>'
            : '';
          const _th = _abTahPlanSatirlari();
          infoDiv.innerHTML = '<span class="ab-sel-chip ab-sel-nakit">💵 ' + (_th.length > 1 ? _th.map(r => tahsilatEtiket(r) + ' ' + fmt(r.tutar)).join(' + ') + ' = ' + fmt(_nakitVal) : (_th[0] ? tahsilatEtiket(_th[0]) + ' — ' : 'Nakit — ') + fmt(_nakitVal)) + _ekStr + '</span>';
        } else if (abakusSelection.type === 'proje') {
          // ❖ Proje fiyatı seçildi
          const _ekStr = abakusSelection.ekIndirim
            ? ' <span style="color:#16a34a;font-size:.8em">(' + _abEkEt(abakusSelection.ekIndirim) + ')</span>'
            : '';
          infoDiv.innerHTML = '<span class="ab-sel-chip ab-sel-nakit">❖ ' + abakusSelection.projeLabel + ' — ' + fmt(abakusSelection.nakit) + _ekStr + '</span>';
        } else {
          // Kartlı taksit / tek çekim
          const _ekChip = abakusSelection.ekIndirim
            ? '<span class="ab-sel-chip" style="color:#16a34a">' + _abEkEt(abakusSelection.ekIndirim) + (abakusSelection.ekIndirim < 0 ? ' artış' : ' pazarlık') + '</span>'
            : '';
          infoDiv.innerHTML = (abakusSelection.pesin > 0 ? '<span class="ab-sel-chip ab-sel-nakit">' + (tahsilatTemiz(abakusSelection.tahsilatlar).length > 1 ? 'Tahsilat ' : pesinEtiket(abakusSelection.pesinSekli) + ' ') + fmt(abakusSelection.pesin) + (abakusSelection.banka ? ' · ' + _bEsc(abakusSelection.banka.ad) : '') + '</span>' : '')
            + '<span class="ab-sel-chip">' + abakusSelection.label + '</span>'
            + '<span class="ab-sel-chip">' + abakusSelection.zincir + ' POS</span>'
            + '<span class="ab-sel-chip ab-sel-tahsilat">' + fmtK(abakusSelection.tahsilat) + '</span>'
            + '<span class="ab-sel-chip ab-sel-aylik">Aylık ' + fmtK(abakusSelection.aylik) + (abakusSelection.taksit > 1 ? sonTaksitNotu(abakusSelection.aylik, abakusSelection.kartTutar || abakusSelection.tahsilat, abakusSelection.taksit) : '') + '</span>'
            + _ekChip;
        }
      }
    }
    const waBtn = document.getElementById('ab-wa-btn');
    if (waBtn) waBtn.style.display = 'none';

    // ── FATURA FİYATLARI TABLOSUNU GÜNCELLE ───────────────────
    // abakusSelection güncellendi — proje ise onun objesini geç, yoksa parsed'ı kullan
    _renderFaturaTablosu(abakusSelection !== null ? abakusSelection : parsed);

  } catch (e) {
    console.error('selectAbakusRow:', e);
  }
}

// ─── WA / TEKLİF / SATIŞ AKSİYON MODAL ─────────────────────────
let _aksiyonMode = 'wa'; // 'wa' | 'teklif' | 'satis'

// ── FATURA FİYATLARI TABLOSU ─────────────────────────────────────
function _renderFaturaTablosu(parsed) {
  const tablo   = document.getElementById('ab-fatura-tablo');
  const satirEl = document.getElementById('ab-fatura-satirlar');
  const topEl   = document.getElementById('ab-fatura-toplam');
  if (!tablo || !satirEl || !topEl || !basket.length) return;

  tablo.style.display = 'block';

  // type alanı yoksa taksit sayısından belirle
  const tahsilat  = Number(parsed.tahsilat)  || 0;
  const aylik     = Number(parsed.aylik)     || 0;
  const taksit    = Number(parsed.taksit)    || 0;
  const oran      = Number(parsed.oran)      || 0;
  const kartLabel = parsed.label || parsed.kart || '';
  const ekInd     = Number(parsed.ekIndirim) || 0;
  // tip: nakit=nakit, proje=❖ kampanya fiyatı, kartlı=taksit/tekcekim
  const tip = parsed.type === 'nakit'
    ? 'nakit'
    : parsed.type === 'proje'
      ? 'proje'
      : (tahsilat > 0 || taksit > 0 || oran > 0)
        ? (taksit > 1 ? 'taksit' : 'tekcekim')
        : 'nakit';

  // Sepet nakit toplamı (indirimliler dahil)
  const t = basketTotals();
  const totalItemDisc = basket.reduce((s,i) => s + (i.itemDisc||0), 0);
  const altIndirim = getDisc(t.nakit - totalItemDisc);
  const nakitFinal = Math.max(0, t.nakit - totalItemDisc - altIndirim - ekInd);

  // ❖ Proje fiyatları — her ürün kendi _projeNakit'ini kullanır
  const urunProjeFiyatlari = basket.map(item =>
    item._projeNakit !== undefined
      ? Math.max(0, Number(item._projeNakit))
      : Math.max(0, (item.nakit || 0) - (item.itemDisc || 0))
  );
  const projeToplam = urunProjeFiyatlari.reduce((s,v) => s+v, 0) || 1;

  // Hangi ödeme için toplam tahsilat?
  let toplamFatura;
  if (tip === 'nakit') {
    toplamFatura = nakitFinal;
  } else if (tip === 'proje') {
    // ❖ Proje: toplam = her ürünün proje fiyatı toplamı (komisyon/vade farkı yok)
    toplamFatura = projeToplam;
  } else {
    // Kartlı: tahsilat zaten komisyon dahil calcAbakus tarafından hesaplandı
    toplamFatura = tahsilat || nakitFinal;
  }

  // Her ürün için fatura bedeli
  // ❖ Proje: doğrudan _projeNakit (veya nakit-itemDisc), kartlı: oransal dağılım
  const urunNakitler = urunProjeFiyatlari; // proje fiyatlarını baz al (nakit için de aynı)
  const toplamNakit  = urunNakitler.reduce((s,v) => s+v, 0) || 1;

  let satirHTML = '';
  let dagitilanToplam = 0;

  basket.forEach((item, idx) => {
    const itemProje = urunProjeFiyatlari[idx]; // ❖ veya normal nakit
    const itemNakit = Math.max(0, (item.nakit||0) - (item.itemDisc||0)); // gösterim için ham nakit

    let faturaFiyat;
    if (tip === 'proje') {
      // ❖ Proje: her ürün kendi proje fiyatıyla gösterilir
      faturaFiyat = itemProje;
    } else {
      const paylasim = itemProje / toplamNakit;
      faturaFiyat = idx === basket.length - 1
        ? Math.max(0, toplamFatura - dagitilanToplam)
        : Math.round(toplamFatura * paylasim);
    }
    dagitilanToplam += faturaFiyat;

    const komisyon = faturaFiyat - itemProje;

    // Komisyon göstergesi (proje'de komisyon yok)
    let komisyonStr = '';
    if (tip !== 'nakit' && tip !== 'proje' && komisyon > 0) {
      komisyonStr = `<span style="font-size:.58rem;background:#fee2e2;color:#dc2626;border-radius:5px;padding:1px 6px;font-weight:700;white-space:nowrap">+${fmt(komisyon)} kom.</span>`;
    } else if (tip !== 'nakit' && tip !== 'proje' && komisyon < 0) {
      komisyonStr = `<span style="font-size:.58rem;background:#dcfce7;color:#15803d;border-radius:5px;padding:1px 6px;font-weight:700;white-space:nowrap">${fmt(komisyon)}</span>`;
    }

    // Alt etiket: proje'de "❖ Proje Fiyatı" yaz, normal nakit'te "Nakit: xxx" yaz
    const _itemProjeLabel = item._projeGrup
      ? (item._projeGrup.replace(/\s+[\d.,[\]\s]+.*$/, '').trim() || 'Proje Fiyatı')
      : 'Proje Fiyatı';
    const altEtiket = tip === 'proje' && item._projeNakit !== undefined
      ? `<span style="color:#15803d;font-weight:700">${_itemProjeLabel}❖</span>`
      : `<span>Nakit: <b style="color:#475569">${fmt(itemNakit)}</b></span>
         ${item.itemDisc > 0 ? `<span style="color:#16a34a">−${fmt(item.itemDisc)} ind.</span>` : ''}`;

    const renk = tip === 'nakit' ? '#0f172a' : tip === 'proje' ? '#15803d' : '#dc2626';
    const zemin = idx % 2 === 0 ? '#f8fafd' : '#ffffff';
    satirHTML += `
      <div style="display:flex;align-items:center;justify-content:space-between;
        background:${zemin};border-radius:8px;padding:8px 10px;gap:6px;border:1px solid #f1f5f9">
        <div style="flex:1;min-width:0">
          <div style="font-size:.74rem;font-weight:700;color:#1e293b;
            overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${item.urun}</div>
          <div style="font-size:.58rem;color:#94a3b8;margin-top:2px;display:flex;gap:6px;flex-wrap:wrap">
            ${altEtiket}
          </div>
        </div>
        <div style="text-align:right;flex-shrink:0;display:flex;flex-direction:column;align-items:flex-end;gap:3px">
          <b style="font-size:.90rem;font-weight:900;color:${renk}">${fmt(faturaFiyat)}</b>
          ${komisyonStr}
        </div>
      </div>`;
  });

  satirEl.innerHTML = satirHTML;

  // Alt özet
  const komisyonToplam = (tip === 'nakit' || tip === 'proje') ? 0 : Math.max(0, toplamFatura - nakitFinal);
  const projeLabel2 = parsed.projeLabel || (abakusSelection && abakusSelection.type === 'proje' ? abakusSelection.projeLabel : '') || '';
  let odemeBadge = '';
  if (tip === 'proje') {
    odemeBadge = `<span style="background:#dcfce7;color:#15803d;border-radius:6px;padding:3px 9px;font-size:.63rem;font-weight:700">❖ ${projeLabel2}</span>`;
  } else if (tip === 'nakit') {
    odemeBadge = `<span style="background:#dcfce7;color:#15803d;border-radius:6px;padding:3px 9px;font-size:.63rem;font-weight:700">💵 Nakit</span>`;
  } else if (tip === 'tekcekim') {
    odemeBadge = `<span style="background:#eff6ff;color:#1d4ed8;border-radius:6px;padding:3px 9px;font-size:.63rem;font-weight:700">
      💳 ${kartLabel} · Tek Çekim${oran>0?' (%'+oran+')':''}
    </span>`;
  } else {
    odemeBadge = `<span style="background:#faf5ff;color:#7c3aed;border-radius:6px;padding:3px 9px;font-size:.63rem;font-weight:700">
      💳 ${kartLabel} · ${taksit} Taksit${oran>0?' (%'+oran+')':''}
    </span>`;
  }

  const toplamRenk = tip === 'nakit' || tip === 'proje' ? '#0f172a' : '#dc2626';
  topEl.innerHTML = `
    <div style="width:100%;display:flex;flex-direction:column;gap:6px">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px">
        ${odemeBadge}
        <span style="font-size:.96rem;font-weight:900;color:${toplamRenk}">${fmt(toplamFatura)}</span>
      </div>
      ${tip !== 'nakit' && tip !== 'proje' ? `
        <div style="display:flex;justify-content:space-between;align-items:center;
          background:#fef2f2;border-radius:8px;padding:5px 10px">
          <span style="font-size:.62rem;color:#64748b">Nakit: <b>${fmt(nakitFinal)}</b>
            ${aylik > 0 ? ` · Aylık: <b>${fmt(aylik)}</b>` : ''}
          </span>
          <span style="font-size:.62rem;color:#dc2626;font-weight:800">
            Komisyon: +${fmt(komisyonToplam)}
          </span>
        </div>` : ''}
    </div>`;
}

// ─── EXCEL: müşteri bilgi bloğu (Rev 11.2) ─────────────────────
// Excel düğmesi, müşteri bilgileri girilmeden (Aksiyon penceresinden önce) kullanılabildiği için
// önce küçük bir form açılır; alanlar Aksiyon penceresindeki cust-* kutularıyla paylaşılır.
// Çıktıdaki blok Excel'den kopyalanıp diğer uygulamaya yapıştırılabilir.
function _excelMusteriSor() {
  const g = id => (document.getElementById(id)?.value || '').trim();
  const kur0 = !!document.getElementById('cust-kurumsal')?.checked, fAyni0 = document.getElementById('cust-f-ayni')?.checked !== false;
  const sec = id => { const s = document.getElementById(id); return s && s.value ? s.options[s.selectedIndex].text : ''; };
  const adr0 = _boslukDuzelt([_mahOku('cust'), g('cust-address')].filter(Boolean).join(' ') + (g('cust-address') && sec('cust-il') && sec('cust-ilce') ? ' ' + sec('cust-ilce') + '/' + sec('cust-il') : ''));
  const fadr0 = fAyni0 ? adr0 : _boslukDuzelt([_mahOku('cust-f'), g('cust-f-address')].filter(Boolean).join(' ') + (g('cust-f-address') && sec('cust-f-il') && sec('cust-f-ilce') ? ' ' + sec('cust-f-ilce') + '/' + sec('cust-f-il') : ''));
  const v0 = { ad: g('cust-name'), tc: g('cust-tc'), tel: g('cust-phone'), tel2: g('cust-phone2'), mail: g('cust-email'), adres: adr0 || g('cust-address'),
    firma: g('cust-firma'), vd: g('cust-vergi-dairesi'), vno: g('cust-vergi-no'), fadres: fadr0 };
  return new Promise(res => {
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,16,20,.6);display:flex;align-items:flex-end;justify-content:center';
    const fld = (id, et, ph, tip) => '<label style="display:block;font-size:.66rem;font-weight:800;letter-spacing:.4px;text-transform:uppercase;color:#6B7280;margin:10px 0 3px">' + et + '</label>' +
      '<input id="xl-' + id + '" type="' + (tip || 'text') + '" placeholder="' + ph + '" value="' + _esc(v0[id]) + '" style="width:100%;box-sizing:border-box;padding:11px;border:1px solid #D5D9E2;border-radius:11px;font:inherit;font-size:.9rem">';
    ov.innerHTML = '<div style="background:#fff;width:100%;max-width:480px;border-radius:20px 20px 0 0;padding:18px 18px calc(18px + env(safe-area-inset-bottom));max-height:92vh;overflow:auto">' +
      '<div style="font-weight:800;font-size:1.02rem">📊 Excel — Müşteri Bilgileri</div>' +
      '<div style="font-size:.76rem;color:#6B7280;margin-top:3px">Bu bilgiler Excel dosyasının üstüne yazılır; oradan kopyalayıp diğer uygulamaya yapıştırabilirsiniz.</div>' +
      fld('ad', 'Ad Soyad', 'Ad Soyad') + fld('tc', 'Kimlik No (TC / Pasaport)', 'TC / Pasaport No') + fld('tel', 'Telefon', '05XXXXXXXXX', 'tel') + fld('tel2', 'Telefon 2', 'İsteğe bağlı', 'tel') +
      fld('mail', 'E-posta', 'musteri@mail.com', 'email') + fld('adres', 'Adres', 'Sokak, Mahalle, İlçe, İl') +
      '<label style="display:flex;align-items:center;gap:8px;margin-top:14px;font-weight:800;font-size:.9rem"><input type="checkbox" id="xl-kurumsal"' + (kur0 ? ' checked' : '') + ' style="width:18px;height:18px"> 🏢 Kurumsal fatura</label>' +
      '<div id="xl-kurumsal-alan" style="display:' + (kur0 ? 'block' : 'none') + '">' +
      fld('firma', 'Firma Ünvanı', 'Faturadaki tam ünvan') + fld('vd', 'Vergi Dairesi', 'Örn: Onikişubat') + fld('vno', 'Vergi No', '10 haneli vergi no (şahıs firması: T.C.)') + fld('fadres', 'Şirket (Fatura) Adresi', 'Mahalle, sokak, bina no, ilçe/il') + '</div>' +
      '<div style="display:flex;gap:8px;margin-top:16px"><button id="xl-iptal" style="flex:1;padding:12px;border:1px solid #D5D9E2;background:#fff;border-radius:12px;font:inherit;font-weight:700">Vazgeç</button>' +
      '<button id="xl-tamam" style="flex:2;padding:12px;border:0;background:#16171B;color:#fff;border-radius:12px;font:inherit;font-weight:800">Excel\'e aktar</button></div></div>';
    document.body.appendChild(ov);
    const q = id => ov.querySelector('#xl-' + id);
    q('kurumsal').onchange = () => { q('kurumsal-alan').style.display = q('kurumsal').checked ? 'block' : 'none'; };
    setTimeout(() => (v0.ad ? q('tel') : q('ad')).focus(), 50);
    const kapat = v => { ov.remove(); res(v); };
    q('iptal').onclick = () => kapat(null);
    q('tamam').onclick = () => {
      const v = { ad: q('ad').value.trim(), tc: q('tc').value.trim(), tel: q('tel').value.trim(), tel2: q('tel2').value.trim(), mail: q('mail').value.trim(), adres: q('adres').value.trim(),
        kurumsal: q('kurumsal').checked, firma: q('firma').value.trim(), vd: q('vd').value.trim(), vno: q('vno').value.trim(), fadres: q('fadres').value.trim() };
      if (v.kurumsal && (!v.firma || !v.vd || !v.vno)) { q('kurumsal-alan').style.outline = '2px solid #dc2626'; q('kurumsal-alan').style.outlineOffset = '4px'; return; }   // kurumsal fatura: ünvan + vergi dairesi + vergi no eksik bırakılamaz
      // Aksiyon (satış/teklif) penceresindeki kutuları da doldur — iki kez yazılmasın
      // (adres kutusuna yalnız elle DEĞİŞTİRİLMİŞSE yazılır: önceden il/ilçe/mahalle ile birleşik metin getirilmişti, açık adres kutusunda tekrarlanmasın)
      [['cust-name', v.ad], ['cust-tc', v.tc], ['cust-phone', v.tel], ['cust-phone2', v.tel2], ['cust-email', v.mail], ['cust-address', v.adres !== v0.adres ? v.adres : ''], ['cust-firma', v.firma], ['cust-vergi-dairesi', v.vd], ['cust-vergi-no', v.vno]]
        .forEach(([id, val]) => { const e = document.getElementById(id); if (e && val) e.value = val; });
      const ck = document.getElementById('cust-kurumsal'); if (ck && ck.checked !== v.kurumsal) { ck.checked = v.kurumsal; try { satisKurumsalDegisti(); } catch (_e) { /* yoksay */ } }
      kapat(v);
    };
  });
}
function _excelMusteriSatirlari(v, odeme) {
  const m = x => x ? '="' + String(x).replace(/"/g, '') + '"' : '';   // baştaki sıfır / uzun sayı Excel'de bozulmasın
  const rows = [['MÜŞTERİ BİLGİLERİ'],
    ['FATURA TİPİ', v.kurumsal ? 'KURUMSAL FATURA' : 'Bireysel']];
  if (v.kurumsal) rows.push(['Firma Ünvanı', v.firma], ['Vergi Dairesi', v.vd], ['Vergi No', m(v.vno)], ['Şirket (Fatura) Adresi', v.fadres || v.adres]);
  rows.push(['Ad Soyad' + (v.kurumsal ? ' (Yetkili)' : ''), v.ad], ['Kimlik No (TC / Pasaport)', m(v.tc)], ['Telefon', m(v.tel)], ['Telefon 2', m(v.tel2)], ['E-posta', v.mail], [v.kurumsal ? 'Teslimat Adresi' : 'Adres', v.adres]);
  if (odeme) rows.push(['Ödeme Yöntemi', odeme]);
  rows.push(['Tarih', new Date().toLocaleDateString('tr-TR')], []);
  return rows;
}

// ── EXCEL EXPORT — SEÇILI ÖDEMEYE GÖRE ───────────────────────────
window.exportAbakusExcel = async function() {
  if (!basket.length) { ayAlert('Sepet boş!'); return; }
  haptic(18);
  const _mv = await _excelMusteriSor(); if (!_mv) return;

  const t = basketTotals();
  const totalItemDisc = basket.reduce((s,i) => s + (i.itemDisc||0), 0);
  const baseNakit = t.nakit - totalItemDisc - getDisc(t.nakit - totalItemDisc);
  const ekInd = abakusSelection?.ekIndirim || window._nakitEkIndirim || 0;
  const nakitFinal = Math.max(0, baseNakit - ekInd);

  let tip = 'nakit', toplamFatura = nakitFinal;
  let odemeBaslik = 'Nakit';

  if (abakusSelection && abakusSelection.type === 'proje') {
    // ❖ Proje fiyatı: taksit/komisyon yok, toplam proje fiyatı
    const _po = odemeOzeti(abakusSelection, nakitFinal);
    toplamFatura = _po.toplam;
    odemeBaslik = 'Kartlı Ödeme (Proje fiyatı' + (_po.projeLabel ? ': ' + _po.projeLabel : '') + ')';
  } else if (abakusSelection) {
    tip = abakusSelection.taksit > 1 ? 'taksit' : 'tekcekim';
    toplamFatura = abakusSelection.tahsilat;
    odemeBaslik = (abakusSelection.label || abakusSelection.kart || '') + ' / ' + (abakusSelection.zincir || '')
      + (tip === 'taksit' ? ' / ' + abakusSelection.taksit + ' Taksit' : ' / Tek Çekim');
  }

  // ❖ Proje kampanyası varsa _projeNakit öncelikli
  const urunNakitler = basket.map(item =>
    item._projeNakit !== undefined
      ? Math.max(0, Number(item._projeNakit))
      : Math.max(0, (item.nakit||0) - (item.itemDisc||0))
  );
  const toplamNakit = urunNakitler.reduce((s,v) => s+v, 0) || 1;
  const tarih = new Date().toLocaleDateString('tr-TR');

  const rows = [
    ['Aygün AVM — Fatura Fiyatları'],
    ['Ödeme Yöntemi:', odemeBaslik],
    ['Tarih:', tarih],
    [],
    ['Ürün', 'Stok', 'Liste Fiyatı', 'Satır İnd.', 'Nakit Bedel', 'Fatura Bedeli', 'Komisyon', 'Kod']
  ];

  let dagitilanToplam = 0;
  basket.forEach((item, idx) => {
    const itemNakit   = urunNakitler[idx];
    const paylasim    = itemNakit / toplamNakit;
    const faturaFiyat = idx === basket.length - 1
      ? Math.max(0, toplamFatura - dagitilanToplam)
      : Math.round(toplamFatura * paylasim);
    dagitilanToplam  += faturaFiyat;
    const komisyon    = tip === 'nakit' ? 0 : faturaFiyat - itemNakit;
    rows.push([
      item.urun, item.stok||'', item.nakit||0,
      item.itemDisc||0, itemNakit,
      faturaFiyat, komisyon > 0 ? '+'+komisyon : komisyon, item.kod||''
    ]);
  });

  rows.push([]);
  rows.push(['TOPLAM', '', t.nakit, totalItemDisc, nakitFinal, toplamFatura,
    tip === 'nakit' ? 0 : Math.max(0, toplamFatura - nakitFinal), '']);

  const BOM = '\uFEFF';
  const csv = BOM + _excelMusteriSatirlari(_mv, odemeBaslik).concat(rows).map(r =>
    r.map(v => {
      const s = String(v ?? '').replace(/"/g, '""');
      return /[,;"'\n]/.test(s) ? `"${s}"` : s;
    }).join(';')
  ).join('\r\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url;
  a.download = 'aygun-fatura-' + tarih.replace(/\./g,'-') + '.csv';
  document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(url);
};

function openAbakusAction(mode) {
  haptic(20);
  if(!document.querySelector('.ab-row-selected') && !_abHepsiDis()) {
    const ct=document.getElementById('change-toast');
    if(ct){ ct.textContent='Önce bir ödeme yöntemi seçin!'; ct.classList.add('show'); setTimeout(()=>ct.classList.remove('show'),2200); }
    return;
  }
  if (mode === 'satis' && !_abHepsiDis()) { const _bke = _abBankaEksik(abakusSelection); if (_bke) { haptic(60); ayAlert('⚠️ ' + _bke); return; } }   // V11.63: EFT'de hesap seçilmeden satış onaylanmaz
  _aksiyonMode = mode;

  let nakit = disHesap().magaza;
  const manEl=window._abAktifTab === 'nakit' ? null : document.getElementById('ab-nakit');
  if(manEl && manEl.value!=='') { const mn=parseFloat(manEl.value.replace(',','.')); if(!isNaN(mn)&&mn>0) nakit=mn; }

  // Ödeme metni
  // Pazarlık notunu abaküs inputundan al
  const _ekIndirimAksiyon = abakusSelection?.ekIndirim || 0;

  let odemeMetni = '';
  const _hepsiDis = _abHepsiDis();
  if(_hepsiDis) {
    odemeMetni = 'Tamamı 3P Tahsilat — ' + disHesap().liste.map(d => d.ad + ' ' + fmt(d.tutar)).join(' + ');
  } else if(abakusSelection===null) {
    // Nakit durumunda ek indirim nakitFinal'dan hesaplanmış olabilir
    const _abNakitEl = document.getElementById('ab-nakit');
    const _ekInd = window._nakitEkIndirim || 0;
    odemeMetni = _abNakitMetin(nakit - _ekInd) + (_ekInd !== 0 ? (_ekInd < 0 ? ' (Artış: +'+fmt(-_ekInd)+')' : ' (Pazarlık: -'+fmt(_ekInd)+')') : '');
  } else if (abakusSelection.type === 'proje') {
    odemeMetni = '❖ ' + abakusSelection.projeLabel + ' — ' + fmt(abakusSelection.nakit)
      + (_ekIndirimAksiyon !== 0 ? (_ekIndirimAksiyon < 0 ? ' (Artış: +'+fmt(-_ekIndirimAksiyon)+')' : ' (Pazarlık: -'+fmt(_ekIndirimAksiyon)+')') : '');
  } else {
    odemeMetni = pesinMetin(abakusSelection)+kartMetni(abakusSelection)
      + (_ekIndirimAksiyon !== 0 ? (_ekIndirimAksiyon < 0 ? ' (Artış: +'+fmt(-_ekIndirimAksiyon)+')' : ' (Pazarlık: -'+fmt(_ekIndirimAksiyon)+')') : '');
  }

  _abakusClosedByAction = true; // floating bar çıkmasın
  closeAbakus();

  setTimeout(()=>{
    const m=document.getElementById('wa-modal'); if(!m) return;

    const title=document.getElementById('wa-modal-title');
    const info=document.getElementById('wa-abakus-info');
    const saleFields=document.getElementById('sale-extra-fields');
    const sendBtn=document.getElementById('aksiyon-send-btn');
    const phoneLabel=document.getElementById('phone-req-label');

    // Seçilen ödeme bilgisini göster
    if(info) {
      info.style.display='block';
      if(_hepsiDis) {
        info.innerHTML='<div class="wa-ab-info-box"><span class="wa-ab-chip wa-ab-nakit">❖ 3P Tahsilat</span><span class="wa-ab-chip wa-ab-tahsilat">'+fmt(disHesap().disToplam)+'</span><span class="wa-ab-chip">Mağaza 0 ₺</span></div>';
      } else if(abakusSelection===null) {
        const _nakitGoster = Math.max(0, nakit - (parseFloat(document.getElementById('ab-ek-indirim')?.value || 0) || 0));
        info.innerHTML='<div class="wa-ab-info-box"><span class="wa-ab-chip wa-ab-nakit">💵 Nakit</span>'
          + (_nakitGoster < nakit ? '<span class="wa-ab-chip" style="color:#dc2626;text-decoration:line-through;opacity:.6">'+fmt(nakit)+'</span>' : '')
          + '<span class="wa-ab-chip wa-ab-tahsilat">'+fmt(_nakitGoster)+'</span>'
          + ((_nakitGoster < nakit) ? '<span class="wa-ab-chip" style="color:#16a34a">-'+fmt(nakit-_nakitGoster)+' pazarlık</span>' : '')
          + '</div>';
      } else if (abakusSelection.type === 'proje') {
        info.innerHTML='<div class="wa-ab-info-box"><span class="wa-ab-chip wa-ab-nakit">❖ '+abakusSelection.projeLabel+'</span><span class="wa-ab-chip wa-ab-tahsilat">'+fmt(abakusSelection.nakit)+'</span></div>';
      } else {
        info.innerHTML='<div class="wa-ab-info-box">'+(abakusSelection.pesin>0?'<span class="wa-ab-chip wa-ab-nakit">'+(tahsilatTemiz(abakusSelection.tahsilatlar).length>1?'Tahsilat':pesinEtiket(abakusSelection.pesinSekli))+' '+fmt(abakusSelection.pesin)+'</span>':'')+'<span class="wa-ab-chip">'+abakusSelection.label+'</span><span class="wa-ab-chip">'+abakusSelection.zincir+' POS</span><span class="wa-ab-chip wa-ab-tahsilat">'+fmt(abakusSelection.tahsilat)+'</span><span class="wa-ab-chip wa-ab-aylik">Aylık '+fmt(abakusSelection.aylik)+'</span></div>';
      }
    }

    // Moda göre başlık, alanlar, buton
    const sureField = document.getElementById('sure-field');
    if(mode==='wa') {
      if(title) title.textContent='📲 WhatsApp Teklif';
      if(saleFields) saleFields.style.display='none';
      if(sureField) sureField.style.display='block';
      const gizlilikFldWa = document.getElementById('gizlilik-field');
      if(gizlilikFldWa) gizlilikFldWa.style.display='block';
      if(sendBtn) sendBtn.innerHTML='📲 WhatsApp\'ta Gönder';
      if(phoneLabel) phoneLabel.textContent='(WhatsApp için zorunlu)';
    } else if(mode==='teklif') {
      if(title) title.textContent='📋 Teklif Oluştur';
      if(saleFields) saleFields.style.display='none';
      if(sureField) sureField.style.display='block';
      const gizlilikFld2 = document.getElementById('gizlilik-field');
      if(gizlilikFld2) gizlilikFld2.style.display='block';
      if(sendBtn) sendBtn.innerHTML='📋 Teklifi Kaydet';
      if(phoneLabel) phoneLabel.textContent='(opsiyonel)';
    } else if(mode==='satis') {
      if(title) title.textContent='🧾 Satışı Onayla';
      if(saleFields) saleFields.style.display='block';
      if(sendBtn) sendBtn.innerHTML='✅ Satışı Onayla';
      if(phoneLabel) phoneLabel.textContent='(zorunlu)';
      // Satış yöntemini otomatik doldur
      const smEl=document.getElementById('cust-sale-method');
      if(smEl) smEl.value = odemeMetni;
    }

    const _bk = document.getElementById('aksiyon-back-btn'); if (_bk) _bk.style.display = (mode === 'satis') ? 'block' : 'none';
    _satisFormModu(mode);
    // V11.35: teklifden satışa dönüştürmede müşteri adı/telefonu önceden doldur (30 dk içinde, bir kez)
    const _st = window._satisTeklif;
    if (mode === 'satis' && _st && Date.now() - _st.ts < 30 * 60 * 1000) {
      const _n = document.getElementById('cust-name'), _t = document.getElementById('cust-phone');
      if (_n && !_n.value) _n.value = _st.custName;
      if (_t && !_t.value) _t.value = _st.phone;
    }
    if (mode === 'satis' && window._satisRevize) {   // V11.84: revize — kayıtlı müşteri bilgisi ekrana düşer (salt okunur), teslimat formu yok
      const R = window._satisRevize, e2 = x => _esc(String(x || ''));
      if (title) title.textContent = '🧾 Satış Belgesi · ' + R.saleNo;
      if (saleFields) saleFields.style.display = 'none';
      if (sendBtn) sendBtn.innerHTML = '✅ Satışı Onayla (belgeyi güncelle)';
      if (phoneLabel) phoneLabel.textContent = '(kayıtlı)';
      if (info) info.innerHTML += '<div class="wa-ab-info-box" style="display:block;margin-top:8px;font-size:.8rem;line-height:1.5">👤 <b>' + e2(R.custName) + '</b>' + (R.firma ? ' · ' + e2(R.firma) : '') + '<br>📞 ' + e2(R.phone) + (R.adres ? '<br>📍 ' + e2(R.adres) : '') + '<br><span style="color:#b45309">Müşteri bilgisi, seri ve teslim kayıtları korunur. Değiştirmek için sevkiyatta “Müşteri bilgisi düzelt”.</span></div>';
    }
    m.style.display='flex';
    m.scrollTop = 0;   // V11.36d: Satışı Onayla en üstten açılır (Ad, T.C., Telefon görünsün)
    requestAnimationFrame(()=>{ m.classList.add('open'); m.scrollTop = 0; const _b = m.querySelector('.wa-modal-body'); if (_b) _b.scrollTop = 0; });
  }, 150);
}

// Geriye dönük uyumluluk
function openWaFromAbakus() { openAbakusAction('wa'); }
function closeWaModal() {
  const m=document.getElementById('wa-modal'); if(m){ m.classList.remove('open'); m.style.display='none'; }
  const info=document.getElementById('wa-abakus-info');
  if(info) { info.style.display='none'; info.innerHTML=''; }
  const saleFields=document.getElementById('sale-extra-fields');
  if(saleFields) saleFields.style.display='none';
}

// ── V11.45: WhatsApp belge gönderim kuyruğu (şirket telefonu gönderir) ──
// Karar (DOM'suz, test edilebilir): ikisi de onaylı + geçerli telefon yoksa kuyruğa alınmaz.
function gonderimKuyrukKarar(aydinlatma, whatsapp, telNormVal) {
  if (!aydinlatma) return { ok: false, neden: 'KVKK aydınlatma onayı işaretlenmedi.' };
  if (!whatsapp) return { ok: false, neden: 'Müşterinin WhatsApp ile gönderim onayı işaretlenmedi.' };
  if (!telNormVal) return { ok: false, neden: 'Müşteri telefonu geçersiz/eksik.' };
  return { ok: true, neden: '' };
}
function gonderimKaydi(sale, pdfData) {
  const urunler = Array.isArray(sale.urunler) ? sale.urunler : [];
  const ozet = (urunler[0] ? String(urunler[0].urun || '') : '') + (urunler.length > 1 ? ' +' + (urunler.length - 1) + ' ürün' : '');
  return {
    saleNo: sale.id, durum: 'bekliyor', ts: Date.now(),
    musteri: String(sale.custName || ''), telefon: sale.custPhone || '', telNorm: sale.telNorm || _telNorm(sale.custPhone),
    urun: ozet.slice(0, 120), satici: sale.user || '', izin: sale.izin || null,
    pdf: JSON.parse(JSON.stringify(pdfData))   // undefined alanları temizler (Firestore reddeder); gönderilince silinir
  };
}
async function gonderimKuyrugunaEkle(sale, pdfData) {
  await setDoc(doc(_db, 'gonderimKuyrugu', sale.id), gonderimKaydi(sale, pdfData));
  return true;
}
// V11.63: SDK'yı (WebChannel / IndexedDB / sekme kilidi) ATLAYAN doğrudan REST yazımı. Olay: Firestore SDK'sı bir cihazda hiç onay vermedi (hem satış hem rezervasyon
// zaman aşımı, 28 deneme), çerez/site verisi silinince düzeldi. REST, SDK'dan bağımsız tek HTTPS isteğidir. YALNIZ-OLUŞTUR (documentId + 409): var olan kaydı ASLA ezmez.
function _fsDeger(v) {
  if (v === null || v === undefined || (typeof v === 'number' && !isFinite(v))) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.filter(x => x !== undefined).map(_fsDeger) } };
  const f = {}; Object.keys(v).forEach(k => { if (v[k] !== undefined) f[k] = _fsDeger(v[k]); });
  return { mapValue: { fields: f } };
}
async function _fsRestOlustur(kol, id, veri) {   // 'yazildi' | 'var'; hata → code: rest-<durum> / rest-oturum-yok / zaman-asimi
  const u = _auth.currentUser; if (!u) throw Object.assign(new Error('rest-oturum-yok'), { code: 'rest-oturum-yok' });
  const tok = await _obZaman(u.getIdToken(), 8000);
  const yaz = JSON.parse(JSON.stringify(veri)), fields = {}; Object.keys(yaz).forEach(k => { fields[k] = _fsDeger(yaz[k]); });
  const url = 'https://firestore.googleapis.com/v1/projects/' + _FB_CFG.projectId + '/databases/(default)/documents/' + kol + '?documentId=' + encodeURIComponent(id);
  const r = await _obZaman(fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) }), 20000);
  if (r.status === 200) return 'yazildi';
  if (r.status === 409) return 'var';
  throw Object.assign(new Error('rest-' + r.status), { code: r.status === 403 ? 'permission-denied' : 'rest-' + r.status });
}
// ═══ V11.61: SATIŞ SİGORTASI (outbox) ═══════════════════════════════════════════════
// Sorun: satış Firestore'a "gönder-unut" yazılıyordu; ağ/yetki yüzünden sunucuya ulaşmasa da personele başarılı görünüyor,
// çerez/site verisi silinince yerel kuyruk (IndexedDB) kayboluyordu. Çözüm:
//  1) Satış onaylanır onaylanmaz tüm bilgisi localStorage'a (aygun_outbox) yedeklenir;
//  2) sunucu onayı (setDoc sözü) beklenir (≤5 sn) — gelmezse KALICI kırmızı şerit + uyarı kartı; hata kodu gösterilir;
//  3) arka planda otomatik tekrar (20 sn → 2 dk, bağlantı gelince, uygulama açılışında); sevkiyat/WhatsApp kuyruğu eksikse yeniden kurulur;
//  4) tamamı sunucuda onaylanınca yedek silinir; "Bilgiyi kopyala" ile satış özeti elle de iletilebilir.
const _OB_KEY = 'aygun_outbox';
const _obOku = () => { try { return JSON.parse(localStorage.getItem(_OB_KEY) || '{}') || {}; } catch (_e) { return {}; } };
const _obYaz = o => { try { localStorage.setItem(_OB_KEY, JSON.stringify(o)); } catch (e) { console.warn('outbox yazılamadı:', e && e.message); } };
const _obZaman = (p, ms) => Promise.race([p, new Promise((_, rj) => setTimeout(() => rj(Object.assign(new Error('zaman-asimi'), { code: 'zaman-asimi' })), ms))]);
const _obKod = e => String((e && (e.code || e.message)) || 'bilinmeyen').slice(0, 60);
function _obEkle(saleNo, giris) { const o = _obOku(); o[saleNo] = { ...giris, t: Date.now(), deneme: 0, salesAck: false, svkAck: !giris.svk, gkAck: !giris.gk, hata: '' }; _obYaz(o); _obBannerGuncelle(); }
function _obSil(saleNo) { const o = _obOku(); delete o[saleNo]; _obYaz(o); _obBannerGuncelle(); }
function _obOzet(e) {
  const s = e.sale || {}, u = Array.isArray(s.urunler) ? s.urunler : [];
  return ['SATIŞ NO: ' + s.id, 'Müşteri: ' + (s.custName || '') + ' · ' + (s.custPhone || ''), 'Ürün: ' + u.map(i => (i.urun || i.kod || '') + (i.adet > 1 ? ' x' + i.adet : '')).join(', '),
    'Ödeme: ' + (s.method || ''), 'Satışı yapan: ' + (s.user || ''), 'Tarih: ' + (s.ts || ''),
    'Teknik: ' + (e.hata || '-') + ' · aşama: ' + (e.asama || '-') + ' · deneme: ' + (e.deneme || 0) + ' · ' + (typeof navigator !== 'undefined' && navigator.onLine === false ? 'çevrimdışı' : 'çevrimiçi') + (e.restHata ? ' · REST: ' + e.restHata : e.rest ? ' · REST: tamam' : '')].join('\n');
}
function _obBilgi(m) { const k = document.getElementById('outbox-bilgi'); if (k) k.textContent = m || ''; }
async function _obKopyala() {
  const t = Object.values(_obOku()).map(_obOzet).join('\n\n— — —\n\n') + '\n\nYazım süreleri:\n' + _obSureMetni();
  let ok = false;
  try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(t); ok = true; } } catch (_e) { ok = false; }   // V11.62: söz reddi artık yakalanır
  if (!ok) { try { const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;left:0;top:0;opacity:0'; document.body.appendChild(ta); ta.focus(); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch (_e) { ok = false; } }
  if (ok) { _obBilgi('✓ Bilgi kopyalandı. Yöneticiye yapıştırıp gönderin.'); return; }
  _obBilgi('');   // otomatik kopyalama olmadı → metin seçili kutuda gösterilir
  const eski = document.getElementById('outbox-kutu'); if (eski) eski.remove();
  const kt = document.createElement('textarea'); kt.id = 'outbox-kutu'; kt.value = t; kt.readOnly = true;
  kt.style.cssText = 'display:block;width:100%;height:120px;margin-top:8px;border-radius:8px;border:0;padding:8px;font:500 .8rem/1.3 system-ui,sans-serif;color:#111';
  const bn = document.getElementById('outbox-banner'); if (bn) { bn.appendChild(kt); kt.focus(); kt.select(); }
  _obBilgi('Elle kopyalayın: kutuyu seçip Ctrl+C (telefonda: basılı tutup Kopyala).');
}
// Bir yedek kaydını sunucuya (tekrar) yazar; her aşama ayrı onaylanır. true → tamamen onaylandı.
async function _obDene(saleNo) {
  const o = _obOku(), e = o[saleNo]; if (!e) return true;
  e.deneme = (e.deneme || 0) + 1;
  // V11.63: Bu işlev yalnız ilk onay gelmediğinde (SDK yazımı ≥5 sn takıldığında) çalışır → önce SDK'dan BAĞIMSIZ REST (yalnız-oluştur) denenir;
  // REST de olmazsa eski SDK yolu denenir. REST ile yazıldıysa e.rest = true (şeritte/kopyada görünür).
  const rest = async (kol, id, veri) => { try { const d = await _fsRestOlustur(kol, id, veri); e.rest = true; return d; } catch (er) { e.restHata = _obKod(er); throw er; } };
  try {
    if (!e.salesAck) {
      e.asama = 'satis-belgesi';
      try { await rest('sales', saleNo, e.sale); }
      catch (er) { if (_obKod(er) === 'permission-denied') throw er; await _obZaman(setDoc(doc(_db, 'sales', saleNo), _fbSerialize(e.sale)), 10000); }
      e.salesAck = true;
    }
    if (e.svk && !e.svkAck) {
      e.asama = 'sevkiyat';
      let tamam = false;
      try { const kayit = window.Sevkiyat.kayitHazirla(e.sale, e.svk.veri, e.svk.not); await rest('sevkiyatlar', saleNo, kayit); tamam = true; }
      catch (er) { if (_obKod(er) === 'permission-denied') throw er; }
      if (!tamam) {
        await _obZaman(waitForPendingWrites(_db), 3000).catch(() => {});   // Firestore'un kendi kuyruğu önce boşalsın
        const sn = await _obZaman(getDocFromServer(doc(_db, 'sevkiyatlar', saleNo)), 10000);
        if (!sn.exists()) { window.Sevkiyat.olusturSessiz(e.sale, e.svk.veri, e.svk.not); await _obZaman(waitForPendingWrites(_db), 10000); }   // olusturSessiz: açık satış formunu sıfırlamaz
        const sn2 = await _obZaman(getDocFromServer(doc(_db, 'sevkiyatlar', saleNo)), 10000);
        if (!sn2.exists()) throw Object.assign(new Error('sevkiyat-yazilamadi'), { code: e.svkHata || 'sevkiyat-yazilamadi' });
      }
      e.svkAck = true;
    }
    if (e.gk && !e.gkAck) {
      e.asama = 'whatsapp-kuyrugu';
      let tamam = false;
      try { await rest('gonderimKuyrugu', saleNo, gonderimKaydi(e.sale, e.gk)); tamam = true; }
      catch (er) { if (_obKod(er) === 'permission-denied') tamam = true; /* kural satıcıya yalnız OLUŞTURMA verir: ret = kayıt zaten var (satış yazıldıysa) */ }
      if (!tamam) {
        let var_ = false;
        try { var_ = (await _obZaman(getDocFromServer(doc(_db, 'gonderimKuyrugu', saleNo)), 10000)).exists(); } catch (er) { if (_obKod(er) !== 'permission-denied') throw er; }
        if (!var_) {
          // V11.62: kuyruk kuralı satıcıya yalnız OLUŞTURMA verir (okuma/güncelleme yok). Kayıt zaten varsa ikinci setDoc "güncelleme" sayılıp permission-denied alır.
          try { await _obZaman(gonderimKuyrugunaEkle(e.sale, e.gk), 10000); }
          catch (er) { if (_obKod(er) !== 'permission-denied' || !e.salesAck) throw er; }
        }
      }
      e.gkAck = true;
    }
    e.hata = '';
  } catch (er) { e.hata = _obKod(er); console.warn('outbox deneme:', saleNo, e.hata); }
  const o2 = _obOku();
  if (e.salesAck && e.svkAck && e.gkAck) { delete o2[saleNo]; _obYaz(o2); _obBannerGuncelle(); if (e.rest) showToast('Satış doğrudan yolla sunucuya yazıldı: ' + saleNo, 'success'); return true; }
  o2[saleNo] = e; _obYaz(o2); _obBannerGuncelle(); return false;
}
const _OB_SURE = 'aygun_yazim_sure';
function _obSureYaz(k) { try { const a = JSON.parse(localStorage.getItem(_OB_SURE) || '[]'); a.push(k); localStorage.setItem(_OB_SURE, JSON.stringify(a.slice(-15))); } catch (_e) { /* yoksay */ } }
function _obSureMetni() { try { return JSON.parse(localStorage.getItem(_OB_SURE) || '[]').slice(-8).map(k => (k.id || '') + ' ' + (k.sonunda ? 'ONAY GEÇ GELDİ ' : '') + Math.round((k.ms || 0) / 1000) + 'sn' + (k.kod ? ' ' + k.kod : '') + (k.lp ? ' LP' : '')).join('\n'); } catch (_e) { return ''; } }
let _obSonBaglan = 0;
// Takılma: yazma onayı zamanında gelmedi → (1) cihaza uzun-yoklama bayrağı (sonraki açılışta etkin), (2) bağlantıyı bir kez yeniden kur (3 dk'da en çok bir kez)
function _obTikanma() {
  try { localStorage.setItem('aygun_lp', '1'); } catch (_e) { /* yoksay */ }
  if (Date.now() - _obSonBaglan > 180000) { _obSonBaglan = Date.now(); try { if (typeof _fbYenidenBaglan === 'function') _fbYenidenBaglan(); } catch (_e) { /* yoksay */ } }
}
let _obZm = null, _obGz = null, _obBekle = 20000, _obCalisiyor = false;
async function _obTumunuDene(elle) {
  if (_obCalisiyor) { if (elle) _obBilgi('⏳ Deneme zaten sürüyor, sonucu bekleyin…'); return; }   // V11.62: buton artık sessiz kalmaz
  _obCalisiyor = true; if (elle) _obBilgi('⏳ Deneniyor…');
  let bitenSayi = 0;
  try {
    const idler = Object.keys(_obOku());
    for (const id of idler) { if (await _obDene(id)) { bitenSayi++; showToast('Satış sunucuya ulaştı: ' + id, 'success'); } }
    if (elle && idler.length && !bitenSayi && Object.keys(_obOku()).length) _obBilgi('Hâlâ ulaşamadı. İnterneti kontrol edin; otomatik denenecek.');
    else if (elle) _obBilgi('');
    _obBekle = bitenSayi ? 20000 : Math.min(120000, Math.round(_obBekle * 1.5));
  } finally { _obCalisiyor = false; }
  clearTimeout(_obZm);
  if (Object.keys(_obOku()).length) _obZm = setTimeout(() => _obTumunuDene(false), _obBekle);
}
function _obBannerGuncelle() {
  if (typeof document === 'undefined') return;
  const o = _obOku(), tum = Object.keys(o);
  // V11.63: şerit YALNIZ gecikme/hata varsa görünür. Onay beklenirken (≤12 sn, hata yok) satış sessizce yedekte durur; onay gelirse şerit hiç çıkmaz.
  const idler = tum.filter(k => o[k].hata || (Date.now() - (o[k].t || 0)) > 12000);
  let b = document.getElementById('outbox-banner');
  if (!idler.length) { if (b) b.remove(); if (tum.length) { clearTimeout(_obGz); _obGz = setTimeout(_obBannerGuncelle, 13000); } return; }
  if (!b) {
    b = document.createElement('div'); b.id = 'outbox-banner';
    b.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:2147483100;background:#b91c1c;color:#fff;padding:10px 12px;font:600 .9rem/1.35 system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.4);pointer-events:auto';
    const m = document.createElement('div'); m.id = 'outbox-mesaj';
    const r = document.createElement('div'); r.style.cssText = 'display:flex;gap:8px;margin-top:8px';
    [['Şimdi dene', () => _obTumunuDene(true)], ['Bilgiyi kopyala', _obKopyala]].forEach(([ad, fn]) => {   // V11.62: butonlar bir kez kurulur, güncellemede yeniden yaratılmaz
      const bt = document.createElement('button'); bt.type = 'button'; bt.textContent = ad;
      bt.style.cssText = 'flex:1;min-height:40px;border-radius:8px;border:0;background:#fff;color:#b91c1c;font-weight:700;font-size:.9rem;cursor:pointer;touch-action:manipulation';
      bt.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); fn(); }); r.appendChild(bt);
    });
    const bi = document.createElement('div'); bi.id = 'outbox-bilgi'; bi.style.cssText = 'margin-top:6px;font-weight:600;font-size:.82rem';
    b.appendChild(m); b.appendChild(r); b.appendChild(bi);
    document.body.appendChild(b);
  }
  const son = o[idler[idler.length - 1]];
  b.querySelector('#outbox-mesaj').textContent = '⚠️ ' + idler.length + ' satış SUNUCUYA ULAŞMADI (' + idler.join(', ') + '). Çerez / site verisini SİLMEYİN. İnterneti kontrol edin; otomatik denenecek.' + (son && son.hata ? ' [Teknik: ' + son.hata + (son.asama ? ' · ' + son.asama : '') + ']' : '');
  clearTimeout(_obZm); if (!_obCalisiyor) _obZm = setTimeout(() => _obTumunuDene(false), _obBekle);
}
// Satış sonrası sunucu onayı: satış belgesi + (varsa) sevkiyat. Onay yoksa yedek kalır, şerit görünür.
async function _obOnayBekle(saleNo, salesSoz) {
  let ok = true, kod = '';
  const t0 = Date.now(), lp = (() => { try { return localStorage.getItem('aygun_lp') === '1'; } catch (_e) { return false; } })();
  const s = await _obZaman(salesSoz, 5000).catch(e => ({ ok: false, kod: _obKod(e) }));
  _obSureYaz({ id: saleNo, ms: Date.now() - t0, kod: (!s || s.ok === false) ? ((s && s.kod) || 'zaman-asimi') : '', lp });
  if (s && s.ok === false && s.kod === 'zaman-asimi') { _obTikanma(); Promise.resolve(salesSoz).then(() => _obSureYaz({ id: saleNo, ms: Date.now() - t0, sonunda: true, lp })).catch(() => {}); }   // V11.62: gecikme ölçülür + onay geç gelirse ne kadar sürdüğü kaydedilir
  if (!s || s.ok === false) { ok = false; kod = (s && s.kod) || 'zaman-asimi'; }
  else {
    await _obZaman(waitForPendingWrites(_db), 4000).catch(() => { ok = false; kod = 'zaman-asimi'; });
    const e = _obOku()[saleNo];
    if (ok && e && e.svkHata) { ok = false; kod = e.svkHata; }
  }
  if (ok) { _obSil(saleNo); return { ok: true }; }
  const o = _obOku(); if (o[saleNo]) { o[saleNo].hata = kod; o[saleNo].asama = (s && s.ok !== false) ? (o[saleNo].svkHata ? 'sevkiyat' : 'bekleyen-yazma') : 'satis-belgesi'; if (s && s.ok !== false) o[saleNo].salesAck = true; _obYaz(o); }
  _obBannerGuncelle(); _obTumunuDene(false);
  return { ok: false, kod };
}
window.addEventListener('online', () => { if (Object.keys(_obOku()).length) _obTumunuDene(false); });
setTimeout(() => { _obBannerGuncelle(); if (Object.keys(_obOku()).length) _obTumunuDene(false); }, 5000);
function _clearAksiyonForm() {
  ['cust-name','cust-phone','cust-phone2','extra-info','cust-tc','cust-email','cust-address','cust-sale-method','teklif-sure-bitis']
    .forEach(id=>{ const el=document.getElementById(id); if(el) el.value=''; });
  _satisFormSifirla();
  abPesinTemizle();
}

// ═══ V11.36: SATIŞ FORMU — doğrulama (DOM'suz, test edilebilir) ═══════════════════
const _boslukDuzelt = s => String(s ?? '').replace(/\s+/g, ' ').trim();   // çift/başta/sonda boşluk → tek
function _tcDogru(v) {   // T.C. Kimlik No: 11 hane, ilk hane 0 değil, 10. ve 11. hane algoritması
  if (!/^[1-9]\d{10}$/.test(v)) return false;
  const d = v.split('').map(Number);
  const d10 = (((d[0] + d[2] + d[4] + d[6] + d[8]) * 7) - (d[1] + d[3] + d[5] + d[7])) % 10;
  if ((d10 + 10) % 10 !== d[9]) return false;
  return d.slice(0, 10).reduce((a, b) => a + b, 0) % 10 === d[10];
}
function _vknDogru(v) {   // Vergi Kimlik No: 10 hane, GİB algoritması
  if (!/^\d{10}$/.test(v)) return false;
  let top = 0;
  for (let i = 0; i < 9; i++) {
    const t = (Number(v[i]) + (9 - i)) % 10;
    let t2 = (t * Math.pow(2, 9 - i)) % 9;
    if (t !== 0 && t2 === 0) t2 = 9;
    top += t2;
  }
  return (10 - (top % 10)) % 10 === Number(v[9]);
}
const _vergiNoDogru = v => v.length === 10 ? _vknDogru(v) : (v.length === 11 ? _tcDogru(v) : false);   // şahıs firmasında vergi no = T.C.
const _emailDogru = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && !/\.\./.test(e);
const _harflerTR = /^[\p{L} .'’\-]+$/u;   // V11.36b: her dilin harfi (pasaportlu yabancı müşteri adı: José, Müller, Иван…); rakam/simge yok
function _adSoyadDogru(ad) {
  const k = ad.split(' ');
  return k.length >= 2 && _harflerTR.test(ad) && k.every(x => x.replace(/[.'’\-]/g, '').length >= 2);
}
// KVKK maskeleme (satış belgesi PDF'i): kişisel veriler yıldızlanır, belge yine de müşteriyle eşleştirilebilir kalır
const _yildiz = n => '*'.repeat(Math.max(1, n));
function kvkkAd(ad) {   // "Ali Veli" → "A** V***"
  return String(ad ?? '').trim().split(/\s+/).filter(Boolean).map(w => { const c = [...w]; return c.length <= 1 ? c[0] : c[0] + _yildiz(c.length - 1); }).join(' ');
}
function kvkkTel(t) {   // 05321112233 → 0532 *** ** 33
  const d = String(t ?? '').replace(/\D/g, '');
  return d.length === 11 ? d.slice(0, 4) + ' *** ** ' + d.slice(9) : (d ? _yildiz(Math.max(0, d.length - 2)) + d.slice(-2) : '');
}
function kvkkKimlik(k) {   // T.C./vergi no: ilk 3 + son 2 görünür; pasaport: ilk 2 + son 1
  const v = String(k ?? '').replace(/\s/g, '');
  if (!v) return '';
  const bas = /^\d+$/.test(v) ? 3 : 2, son = /^\d+$/.test(v) ? 2 : 1;
  return v.length <= bas + son ? _yildiz(v.length) : v.slice(0, bas) + _yildiz(v.length - bas - son) + v.slice(-son);
}
function kvkkAdres(a) {   // "Abbaslar Mah Sanayi Cd. No:7 Onikişubat/Kahramanmaraş" → "A**** M** S**** C** N*** Onikişubat/Kahramanmaraş" (baş harfler + ilçe/il açık)
  const t = String(a ?? '').trim().split(/\s+/).filter(Boolean);
  if (!t.length) return '';
  const son = t[t.length - 1], ilIlce = /\S\/\S/.test(son) ? son : '';
  return (ilIlce ? t.slice(0, -1) : t).map(w => { const c = [...w]; return c.length <= 1 ? c[0] : c[0] + _yildiz(Math.min(c.length - 1, 4)); }).join(' ') + (ilIlce ? ' ' + ilIlce : '');
}

// V11.59: PDF "Satış Danışmanı": ad soyad; soyadı maskeli ("Ahmet Fatih ÇAM" → "Ahmet Fatih Ç**"). Ad kayıtlı değilse e-postanın @ öncesinden türetilir.
function _saticiAdi(eposta, ad) {
  const a = String(ad || '').replace(/\s+/g, ' ').trim();
  if (a) return a;
  return String(eposta || '').split('@')[0].split(/[._-]+/).filter(Boolean).map(w => w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1)).join(' ');
}
function kvkkSatici(ad) {   // V11.91: kurumsal maske — baş harfler ("Ahmet Fatih ÇAM" → "A. F. Ç."); yıldız yok
  const t = String(ad || '').trim().split(/\s+/).filter(Boolean);
  return t.map(w => [...w][0].toLocaleUpperCase('tr-TR') + '.').join(' ');
}
const _firmaRe = /^[\p{L}\p{N} .,&'’()\/\-]+$/u;
// a: {il, ilce, mah, acik}; on: alan öneki ('cust' | 'cust-f'); zorunlu: adres şart mı; yoksa yalnız mahalle/açık adres girilmişse tam olmalı
function _adresDogrula(on, a, zorunlu, listeYok, baslik) {
  const il = _boslukDuzelt(a.il), ilce = _boslukDuzelt(a.ilce), mah = _boslukDuzelt(a.mah), acik = _boslukDuzelt(a.acik);
  if (!(zorunlu || mah || acik)) return { ok: true, metin: '', yapi: null };   // il/ilçe tek başına (varsayılan Kahramanmaraş/Onikişubat) adres sayılmaz
  if (zorunlu) {   // yalnız kurumsal fatura şirket adresi zorunlu; bireysel satışta (peşin vb.) mahalle / açık adres isteğe bağlı
    if (!listeYok && (!il || !ilce)) return { ok: false, alan: on + (il ? '-ilce' : '-il'), hata: baslik + ' için il ve ilçe seçilmelidir.' };
    if (acik.length < 5) return { ok: false, alan: on + '-address', hata: baslik + ' için açık adres (cadde/sokak, bina no) zorunludur.' };
  }
  const metin = _boslukDuzelt([mah, acik].filter(Boolean).join(' ') + (il && ilce ? ' ' + ilce + '/' + il : (il ? ' ' + il : '')));
  return { ok: true, metin, yapi: { il, ilce, mahalle: mah, acik } };
}
// v: ham form değerleri → { ok:true, d:{temiz kayıt alanları} } | { ok:false, alan:'cust-xx', hata:'...' }
function satisFormDogrula(v) {
  const hata = (alan, mesaj) => ({ ok: false, alan, hata: mesaj });
  const ad = _boslukDuzelt(v.ad);
  const kurumsal = !!v.kurumsal;
  if (!ad) return hata('cust-name', kurumsal ? 'Yetkili / irtibat kişisinin adı zorunludur.' : 'Müşteri adı zorunludur.');
  if (!_adSoyadDogru(ad)) return hata('cust-name', 'Ad ve soyadı birlikte yazın (en az iki kelime, rakam kullanmayın).');
  const tel = String(v.tel || '').trim(), tel2 = String(v.tel2 || '').trim();
  if (!/^0\d{10}$/.test(tel)) return hata('cust-phone', 'Geçerli telefon giriniz (0 ile başlayan 11 rakam).');
  if (tel2) {
    if (!/^0\d{10}$/.test(tel2)) return hata('cust-phone2', 'Tel 2 geçerli değil (11 hane, 0 ile başlamalı) veya boş bırakın.');
    if (tel2 === tel) return hata('cust-phone2', 'Tel 2, telefonla aynı olamaz.');
  }
  const email = _boslukDuzelt(v.email).toLowerCase();
  if (email && !_emailDogru(email)) return hata('cust-email', 'E-posta adresi geçerli değil.');
  let tc = '', kimlikTipi = '', firmaUnvan = '', vergiDairesi = '', vergiNo = '';
  if (kurumsal) {
    firmaUnvan = _boslukDuzelt(v.firma);
    vergiDairesi = _boslukDuzelt(v.vd);
    vergiNo = String(v.vno || '').replace(/\s/g, '');
    if (firmaUnvan.length < 3 || firmaUnvan.length > 120 || !_firmaRe.test(firmaUnvan)) return hata('cust-firma', 'Firma ünvanını yazın (en az 3 karakter; faturadaki tam ünvan).');
    if (vergiDairesi.length < 3 || !_harflerTR.test(vergiDairesi)) return hata('cust-vergi-dairesi', 'Vergi dairesi adını yazın (yalnız harf).');
    if (!/^\d+$/.test(vergiNo) || !_vergiNoDogru(vergiNo)) return hata('cust-vergi-no', 'Vergi numarası geçersiz: 10 haneli vergi no (veya şahıs firmasında geçerli 11 haneli T.C. no) yazın.');
  } else {
    const k = String(v.tc || '').replace(/\s/g, '');
    if (k) {
      if (v.pasaport) {
        if (!/^[A-Za-z0-9]{5,20}$/.test(k)) return hata('cust-tc', 'Pasaport numarası geçersiz (5–20 harf/rakam).');
        tc = k.toUpperCase(); kimlikTipi = 'pasaport';
      } else {
        if (!_tcDogru(k)) return hata('cust-tc', 'T.C. kimlik numarası geçersiz. 11 hane olmalı ve doğrulama kuralına uymalı; kontrol edin.');
        tc = k; kimlikTipi = 'tc';
      }
    }
  }
  const faturaAyni = v.faturaAyni !== false;
  // Teslimat adresi: kurumsalda fatura adresi aynıysa zorunlu; aksi halde yalnız girildiyse tam olmalı
  const ta = _adresDogrula('cust', { il: v.ilAd, ilce: v.ilce, mah: v.mah, acik: v.acik }, kurumsal && faturaAyni, !!v.adresListeYok, kurumsal && faturaAyni ? 'Kurumsal fatura (şirket adresi)' : 'Adres');
  if (!ta.ok) return hata(ta.alan, ta.hata);
  let fa = ta;
  if (kurumsal && !faturaAyni) {
    fa = _adresDogrula('cust-f', { il: v.fIlAd, ilce: v.fIlce, mah: v.fMah, acik: v.fAcik }, true, !!v.adresListeYok, 'Şirket adresi');
    if (!fa.ok) return hata(fa.alan, fa.hata);
  }
  return { ok: true, d: { custName: ad, phone: tel, phone2: tel2, email, tc, kimlikTipi, kurumsal, firmaUnvan, vergiDairesi, vergiNo, address: ta.metin, adresYapi: ta.yapi,
    faturaAdresAyni: kurumsal ? faturaAyni : true, faturaAdres: kurumsal ? fa.metin : '', faturaAdresYapi: kurumsal ? fa.yapi : null } };
}

// ═══ V11.36: SATIŞ FORMU — ekran bağlantıları ══════════════════════════════════
const _adresOnbellek = { iller: null, il: {} };
const _ADRES_ILCE_ONCELIK = { '46': ['Onikişubat', 'Dulkadiroğlu'] };   // Kahramanmaraş: satışların ~%60'ı Onikişubat, ~%30'u Dulkadiroğlu → listede en üstte
const _ADRES_VARSAYILAN = { il: '46', ilce: 'Onikişubat' };           // form açılınca hazır gelir
const _ADRES_ON = ['cust', 'cust-f'];                                  // teslimat adresi, şirket (fatura) adresi
const _el = id => document.getElementById(id);
async function _adresYukle(dosya) {
  const r = await fetch(dataUrl('adres/' + dosya + '.json'), { cache: 'no-cache' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
async function satisAdresKur() {
  const sels = _ADRES_ON.map(p => _el(p + '-il')).filter(Boolean);
  if (!sels.length) return;
  if (sels[0].options.length <= 1) {   // henüz yüklenmedi (ya da önceki deneme başarısızdı)
    try {
      if (!_adresOnbellek.iller) _adresOnbellek.iller = await _adresYukle('iller');
      const secenek = '<option value="">Seçiniz</option>' + _adresOnbellek.iller.map(([k, ad]) => '<option value="' + _kyH(k) + '">' + _kyH(ad) + '</option>').join('');
      sels.forEach(sel => { sel.disabled = false; sel.innerHTML = secenek; });
      window._adresListeYok = false;
    } catch (e) {
      window._adresListeYok = true;   // liste yüklenemezse il/ilçe zorunlu olmaz; adres serbest yazılır
      console.warn('adres listesi:', e.message);
      sels.forEach(sel => { sel.disabled = true; sel.innerHTML = '<option value="">Liste yüklenemedi</option>'; });
      _ADRES_ON.forEach(p => {
        const ilce = _el(p + '-ilce'); if (ilce) { ilce.disabled = true; ilce.innerHTML = '<option value="">—</option>'; }
        const mah = _el(p + '-mah'); if (mah) { mah.disabled = true; mah.innerHTML = '<option value="">—</option>'; }
      });
      const ac = _el('cust-address'); if (ac) ac.placeholder = 'Mahalle, cadde/sokak, bina no, ilçe/il (liste yüklenemedi, tam yazın)';
      return;
    }
  }
  await satisAdresVarsayilan();
}
// İl boşsa Kahramanmaraş / Onikişubat seçili gelir (mahalle listeden seçilir)
async function satisAdresVarsayilan() {
  if (window._adresListeYok) return;
  for (const p of _ADRES_ON) {
    const il = _el(p + '-il');
    if (!il || il.value || il.options.length < 2) continue;
    il.value = _ADRES_VARSAYILAN.il;
    if (il.value !== _ADRES_VARSAYILAN.il) continue;
    await satisIlDegisti(p);
    const ilce = _el(p + '-ilce');
    if (ilce && !ilce.value && [...ilce.options].some(o => o.value === _ADRES_VARSAYILAN.ilce)) { ilce.value = _ADRES_VARSAYILAN.ilce; satisIlceDegisti(p); }
  }
}
// Mahalle kutusunu doldurur: ilçe seçilmediyse kilitli; "Listede yok" seçeneği elle yazmaya izin verir
function _mahListe(p, liste, ilceVar) {
  const mah = _el(p + '-mah'), diger = _el(p + '-mah-diger');
  if (diger) { diger.value = ''; diger.style.display = 'none'; }
  if (!mah) return;
  if (!ilceVar) { mah.innerHTML = '<option value="">Önce ilçe seçin</option>'; mah.disabled = true; return; }
  mah.disabled = false;
  mah.innerHTML = '<option value="">Seçiniz</option>' + liste.map(x => '<option value="' + _kyH(x) + '">' + _kyH(x) + '</option>').join('') + '<option value="__diger__">Listede yok — elle yazın</option>';
  if (!liste.length) { mah.value = '__diger__'; satisMahDegisti(p); }
}
function _mahOku(p) {
  const s = _el(p + '-mah');
  if (!s || s.disabled) return '';
  return s.value === '__diger__' ? (_el(p + '-mah-diger')?.value || '') : s.value;
}
function satisMahDegisti(p) {
  p = p || 'cust';
  const s = _el(p + '-mah'), diger = _el(p + '-mah-diger'); if (!s || !diger) return;
  const yaz = s.value === '__diger__';
  diger.style.display = yaz ? '' : 'none';
  if (!yaz) diger.value = '';
  else { try { diger.focus(); } catch (_e) { /* yoksay */ } }
}
async function satisIlDegisti(p) {
  p = typeof p === 'string' ? p : 'cust';
  const kod = _el(p + '-il')?.value || '';
  const ilce = _el(p + '-ilce');
  _mahListe(p, [], false);
  if (!ilce) return;
  if (!kod) { ilce.disabled = true; ilce.innerHTML = '<option value="">Önce il seçin</option>'; return; }
  ilce.disabled = true; ilce.innerHTML = '<option value="">Yükleniyor…</option>';
  try {
    if (!_adresOnbellek.il[kod]) _adresOnbellek.il[kod] = await _adresYukle(kod);
    if ((_el(p + '-il')?.value || '') !== kod) return;   // bu arada başka il seçildi
    const tum = Object.keys(_adresOnbellek.il[kod]), once = (_ADRES_ILCE_ONCELIK[kod] || []).filter(x => tum.includes(x));
    const sirali = [...once, ...tum.filter(x => !once.includes(x))];
    ilce.innerHTML = '<option value="">Seçiniz</option>' + sirali.map(k => '<option>' + _kyH(k) + '</option>').join('');
    ilce.disabled = false;
  } catch (e) { ilce.innerHTML = '<option value="">Yüklenemedi</option>'; window._adresListeYok = true; console.warn('ilçe listesi:', e.message); }
}
function satisIlceDegisti(p) {
  p = typeof p === 'string' ? p : 'cust';
  const kod = _el(p + '-il')?.value || '', ilce = _el(p + '-ilce')?.value || '';
  _mahListe(p, (_adresOnbellek.il[kod] || {})[ilce] || [], !!ilce);
}
function satisKurumsalDegisti() {
  const k = !!_el('cust-kurumsal')?.checked, ayni = _el('cust-f-ayni')?.checked !== false;
  document.querySelectorAll('#wa-modal .kurumsal-only').forEach(e => { e.style.display = k ? '' : 'none'; });
  document.querySelectorAll('#wa-modal .kurumsal-fadres').forEach(e => { e.style.display = (k && !ayni) ? '' : 'none'; });
  const kg = _el('kimlik-grup'); if (kg) kg.style.display = k ? 'none' : '';   // vergi no varsa T.C. istenmez
  const l = _el('cust-name-label'); if (l) l.innerHTML = (k ? 'Yetkili / İrtibat Adı Soyadı' : 'Müşteri Adı Soyadı') + ' <span class="req-star">*</span>';
}
function satisKimlikTipi() {
  const pas = !!_el('cust-pasaport')?.checked, t = _el('cust-tc'), l = _el('cust-tc-label');
  if (t) { t.value = ''; t.maxLength = pas ? 20 : 11; t.inputMode = pas ? 'text' : 'numeric'; t.placeholder = pas ? 'Pasaport no' : '11 haneli T.C. kimlik no'; }
  if (l) l.innerHTML = pas ? 'Pasaport No <span class="ab-hint">(5–20 harf/rakam)</span>' : 'T.C. Kimlik No <span class="ab-hint">(11 hane)</span>';
}
// Yazarken: başta boşluk yok, art arda iki boşluk yok; sayı alanlarında yalnız rakam. son=true → kenar boşlukları da silinir
function satisGirdiTemizle(el, son) {
  let v = el.value;
  if (el.id === 'cust-tc' && !_el('cust-pasaport')?.checked || el.id === 'cust-vergi-no') v = v.replace(/\D/g, '');
  else if (el.id === 'cust-tc') v = v.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  else if (el.id === 'cust-email') v = v.replace(/\s/g, '');
  else { v = v.replace(/^\s+/, '').replace(/\s{2,}/g, ' '); if (son) v = v.trim(); }
  if (v !== el.value) el.value = v;
  el.classList.remove('alan-hata');
}
function _satisFormModu(mode) {
  const sat = mode === 'satis';
  document.querySelectorAll('#wa-modal .satis-only').forEach(e => { e.style.display = sat ? '' : 'none'; });
  document.querySelectorAll('#wa-modal .not-satis').forEach(e => { if (sat) e.style.display = 'none'; });   // teklif geçerlilik tarihi / görünürlük satışta yok
  if (sat) { satisKurumsalDegisti(); satisAdresKur(); }
}
function _satisFormSifirla() {
  ['cust-firma', 'cust-vergi-dairesi', 'cust-vergi-no', 'cust-f-address'].forEach(id => { const e = _el(id); if (e) e.value = ''; });
  ['cust-kurumsal', 'cust-pasaport', 'cust-izin-aydinlatma', 'cust-izin-whatsapp', 'cust-samsung-fatura'].forEach(id => { const e = _el(id); if (e) e.checked = false; }); { const k = _el('cust-samsung-kod'); if (k) k.value = ''; }
  const ayni = _el('cust-f-ayni'); if (ayni) ayni.checked = true;
  _ADRES_ON.forEach(p => {
    const il = _el(p + '-il'); if (il) il.value = '';
    const ilce = _el(p + '-ilce'); if (ilce) { ilce.disabled = true; ilce.innerHTML = '<option value="">Önce il seçin</option>'; }
    _mahListe(p, [], false);
  });
  satisKimlikTipi(); satisKurumsalDegisti();
  document.querySelectorAll('#wa-modal .alan-hata').forEach(e => e.classList.remove('alan-hata'));
  if (_adresOnbellek.iller && !window._adresListeYok) satisAdresVarsayilan().catch(() => {});   // varsayılan: Kahramanmaraş / Onikişubat
}
function _satisFormOku() {
  const g = _el;
  const ilAd = id => { const s = g(id); return s && s.value ? s.options[s.selectedIndex].text : ''; };
  return {
    ad: g('cust-name')?.value, tel: g('cust-phone')?.value, tel2: g('cust-phone2')?.value,
    tc: g('cust-tc')?.value, pasaport: !!g('cust-pasaport')?.checked, email: g('cust-email')?.value,
    ilAd: ilAd('cust-il'), ilce: g('cust-ilce')?.value, mah: _mahOku('cust'), acik: g('cust-address')?.value,
    kurumsal: !!g('cust-kurumsal')?.checked, firma: g('cust-firma')?.value, vd: g('cust-vergi-dairesi')?.value, vno: g('cust-vergi-no')?.value,
    faturaAyni: g('cust-f-ayni')?.checked !== false,
    fIlAd: ilAd('cust-f-il'), fIlce: g('cust-f-ilce')?.value, fMah: _mahOku('cust-f'), fAcik: g('cust-f-address')?.value,
    adresListeYok: window._adresListeYok === true
  };
}

// V11.36b: çift dokunma koruması — satış/teklif kaydı sürerken ikinci basış yok sayılır (çift satış + çift sevkiyat olmasın)
let _finalizeMesgul = false, _finalizeT0 = 0;
async function finalizeAksiyon() {
  // V11.54: kayıt sürerken basış sessizce yutulmaz (düğme "ölü" görünmesin); 25 sn'den uzun takılı kalan kilit kendiliğinden açılır
  if (_finalizeMesgul) {
    if (Date.now() - _finalizeT0 < 25000) { try { showToast('Satış kaydediliyor, lütfen bekleyin…', 'info'); } catch (_e) { /* yoksay */ } return; }
    console.warn('finalizeAksiyon: önceki işlem 25 sn’den uzun sürdü, kilit açıldı');
  }
  _finalizeMesgul = true; _finalizeT0 = Date.now();
  try { await _finalizeAksiyonIc(); }
  finally { _finalizeMesgul = false; }
}
async function _finalizeAksiyonIc() {
  haptic(22);
  if (!basket.length) {
    await ayAlert('Sepet boş!');
    return;
  }

  // V11.36b: düz kesme işareti (') → ’ ; ad HTML-kaçışlı saklandığı için "O&#39;Neil" görünüp PDF'te çift kaçışa düşüyordu
  const _adHam = _boslukDuzelt(document.getElementById('cust-name')?.value).replace(/'/g, '’');   // V11.36: çift boşluk temizlenir
  const custName = _esc(_adHam || '-');
  const phone = (document.getElementById('cust-phone')?.value || '').trim();
  const extraNote = (document.getElementById('extra-info')?.value || '').trim();
  const _dh = disHesap();                                                                 // V11.69: dış ödeme ayrımı
  const totalItemDisc = _dh.itemDisc;
  const nakitFiyat = _dh.listeToplam;                                                     // mağazaya ait (❖ olmayan) liste toplamı
  const altIndirim    = _dh.altIndirim;
  const toplamIndirim = totalItemDisc + altIndirim;                                       // satır + alt indirim
  const indirimliNakit = _dh.magaza;                                                      // kart bazı = mağazaya ödenecek

  // Pazarlık indirimi — kart seçiliyse abakusSelection'dan
  // Nakit seçiliyse: önce global saklanan değer, yoksa input, yoksa 0
  const _ekIndirimF    = abakusSelection
    ? (abakusSelection.ekIndirim || 0)
    : (window._nakitEkIndirim ||
       parseFloat(document.getElementById('ab-ek-indirim')?.value || '0') || 0);
  const _pazarlikNotuF = (document.getElementById('ab-pazarlik-notu')?.value || '').trim();

  // Nakit tahsilat = indirimliNakit - pazarlık
  const nakitTahsilat = Math.max(0, indirimliNakit - _ekIndirimF);

  let od = '', odText = '';
  let tahsilat = nakitTahsilat; // default nakit

  if (abakusSelection && abakusSelection.type === 'proje') {
    // ❖ Proje fiyatı — komisyon/POS yok
    tahsilat = abakusSelection.nakit;
    od      = '❖ ' + abakusSelection.projeLabel + ': ' + fmt(tahsilat);
    odText  = '❖ ' + abakusSelection.projeLabel + ' — ' + fmt(tahsilat);
  } else if (abakusSelection) {
    // ✅ DOĞRU: Kart farkı indirim SONRASI nakit üzerinden hesaplanır
    tahsilat = abakusSelection.tahsilat;
    const taksitSayisi = abakusSelection.taksit;
    const aylikTutar   = taksitSayisi === 1 ? tahsilat : Math.floor(tahsilat / taksitSayisi) + (tahsilat % taksitSayisi > 0 ? 1 : 0);
    od      = abakusSelection.label + ' (' + abakusSelection.zincir + ' POS): ' + fmtK(tahsilat) + '\nAylık taksit: ' + fmtK(aylikTutar);
    odText  = pesinMetin(abakusSelection)
      + kartMetni(abakusSelection);
  } else if (_abHepsiDis()) {
    od     = 'Tamamı 3P Tahsilat (firmaya ödenir)';   // V11.73: mağazaya tahsilat yok
    odText = od;
    tahsilat = 0;
  } else {
    od     = _abNakitMetin(nakitTahsilat);   // V11.63/64
    odText = od;
    tahsilat = nakitTahsilat;
  }

  if (disVar(_dh)) odText += (odText ? ' | ' : '') + '3P Tahsilat: ' + _dh.liste.map(d => d.ad + ' ' + fmt(d.tutar)).join(' + ');

  // ── WA MODU ──────────────────────────────────────────────────
  if (_aksiyonMode === 'wa') {
    if (!phone || phone.length !== 11 || phone[0] !== '0') {
      await ayAlert('WhatsApp için 0 ile başlayan 11 haneli telefon giriniz.');
      haptic(80);
      return;
    }

    // Geçerlilik tarihi öncelik sırası:
    // 1. Kaydedilmiş teklifteki sureBitis (propFromInput ile eşleşen teklif)
    // 2. Formdaki tarih inputu
    // 3. Varsayılan: +3 gün
    const sureBitisInputWa = document.getElementById('teklif-sure-bitis');
    const kaydedilenSure = (() => {
      // Mevcut düzenleme modunda olan teklifi bul
      const editId = document.getElementById('prop-edit-id')?.value;
      if (editId) {
        const mevcut = proposals.find(p => p.id === editId);
        if (mevcut?.sureBitis) return mevcut.sureBitis;
      }
      return null;
    })();
    const sureDegeri = sureBitisInputWa?.value   // form inputu dolu mu?
                    || kaydedilenSure            // kaydedilmiş teklif
                    || null;
    const expDateObj = sureDegeri
      ? new Date(sureDegeri)
      : new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const expDate = String(expDateObj.getDate()).padStart(2, '0') + '.' +
      String(expDateObj.getMonth() + 1).padStart(2, '0') + '.' +
      String(expDateObj.getFullYear()).slice(-2);

    let waMsg = `Aygün AVM Teklif\n\n`;
    waMsg += `*Sn* ${_adHam || '-'}\n`;   // V11.36b: WhatsApp düz metindir — HTML-kaçışlı ad (&amp; &#39;) gitmesin
    waMsg += `*Telefon* ${phone}\n\n`;
    waMsg += `\`Ürünler\`\n`;
    basket.forEach(i => { waMsg += `  - ${i.urun}\n`; });

    // WA indirim: tüm indirimler birleşik tek satır
    const _waToplamInd = Math.max(0, toplamIndirim + _ekIndirimF);   // V11.81: artış (ek<0) indirimi azaltır; müşteriye 'artış' yazılmaz
    if (_waToplamInd > 0) {
      waMsg += `\n_Toplam İndirim: -${fmt(_waToplamInd)}_\n\n`;
    } else {
      waMsg += `\n\n`;
    }

    waMsg += disWaBlok(_dh);
    waMsg += (_dh.magaza > 0 || !disVar(_dh) ? (disVar(_dh) ? '`Mağazaya ödenecek`\n' : '') + odemeWaBlok(odemeOzeti(abakusSelection, nakitTahsilat, _abOdemeEk(abakusSelection)), false) : '') + '\n\n';

    waMsg += `> Teklifimize konu ürünlerin fiyatlarını değerlendirmelerinize sunar, ihtiyaç duyacağınız her konuda memnuniyetle destek vermeye hazır olduğumuzu belirtir; çalışmalarınızda kolaylıklar dileriz. Teklif geçerlilik *${expDate}* tarihidir.\n\n`;
    waMsg += `*Saygılarımızla,* ${currentUser?.Ad || currentUser?.Email?.split('@')[0] || 'fatih'}`;

    const wpLink = `https://wa.me/9${phone}?text=${encodeURIComponent(waMsg)}`;
    window.open(wpLink, '_blank');

    const sureBitisElWa = document.getElementById('teklif-sure-bitis');
    const sureBitisWa = sureBitisElWa?.value ? new Date(sureBitisElWa.value).toISOString() : null;
    const gizlilikElWa = document.querySelector('input[name="teklif-gizlilik"]:checked');
    _kaydetTeklif(custName, phone, odText, tahsilat, extraNote, sureBitisWa, gizlilikElWa?.value || 'acik', _ekIndirimF, _pazarlikNotuF);
    await clearBasket(true, 'teklif', 'WhatsApp');
    closeWaModal();
    closeAbakus();
    // Sepet + abakus modallarını kapat, ana ekrana dön
    const _cm1 = document.getElementById('cart-modal');
    if (_cm1) { _cm1.style.display='none'; _cm1.classList.remove('open'); }
    _clearAksiyonForm();
    return;
  }

  // ── TEKLİF MODU (SADECE KAYIT) ────────────────────────────────
  if (_aksiyonMode === 'teklif') {
    const sureBitisEl = document.getElementById('teklif-sure-bitis');
    let expDateObj = sureBitisEl?.value
      ? new Date(sureBitisEl.value)
      : new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const sureBitis = expDateObj.toISOString();
    const gizlilikEl = document.querySelector('input[name="teklif-gizlilik"]:checked');
    const gizlilik = gizlilikEl?.value || 'acik';

    _kaydetTeklif(custName, phone, odText, tahsilat, extraNote, sureBitis, gizlilik, _ekIndirimF, _pazarlikNotuF);
    await clearBasket(true, 'teklif', 'Form/PDF');
    closeWaModal();
    closeAbakus();
    const _cm2 = document.getElementById('cart-modal');
    if (_cm2) { _cm2.style.display='none'; _cm2.classList.remove('open'); }
    _clearAksiyonForm();
    return;
  }

  // ── SATIŞ BELGESİ MODU ──────────────────────────────────────
  if (_aksiyonMode === 'satis' && window._satisRevize) return _satisRevizeKaydet({ nakitTahsilat, toplamIndirim, _ekIndirimF, _pazarlikNotuF, odText, tahsilat, _dh });   // V11.83
  if (_aksiyonMode === 'satis') {
    // V11.36: tüm alanlar tek yerde doğrulanır (TC / vergi no algoritması, e-posta, adres, kurumsal fatura)
    const _sf = satisFormDogrula(_satisFormOku());
    if (!_sf.ok) {
      document.querySelectorAll('#wa-modal .alan-hata').forEach(e => e.classList.remove('alan-hata'));
      const _hataEl = document.getElementById(_sf.alan); if (_hataEl) { _hataEl.classList.add('alan-hata'); try { _hataEl.focus(); } catch (_e) { /* yoksay */ } }
      await ayAlert(_sf.hata);
      haptic(80);
      return;
    }
    const _sd = _sf.d;
    // ✅ Rev 10.0: teslimat bilgisi (sevkiyat.js) — tarih zorunlu
    const svk = window.Sevkiyat ? window.Sevkiyat.formOku() : null;
    if (svk && !svk.ok) {
      await ayAlert(svk.hata);
      haptic(80);
      return;
    }
    const tc = _sd.tc, email = _sd.email, address = _sd.address, phone2 = _sd.phone2;

    // V11.57: onay kutuları eksikse belge WhatsApp'a gönderilemez → kalıcı uyarı (kısa toast kaçıyordu). Vazgeçilirse form açık kalır, düzeltilebilir.
    const _gk0 = gonderimKuyrukKarar(document.getElementById('cust-izin-aydinlatma')?.checked === true, document.getElementById('cust-izin-whatsapp')?.checked === true, _telNorm(phone));
    if (!_gk0.ok) {
      haptic(40);
      const _kart = { kat: 'Belge gönderimi', baslik: 'Müşteri onayı eksik', ozet: _gk0.neden + '\nBu haliyle satış belgesi WhatsApp gönderim kuyruğuna ALINMAZ. Satış yine kaydedilir.',
        oneri: 'Geri dönüp onay kutularını işaretleyin. Sonra fark ederseniz: Sevkiyat → “Müşteri bilgisi / onayı düzelt”.', tamam: 'Yine de onayla', vazgec: 'Geri dön' };
      const _devam = (window.Sevkiyat && window.Sevkiyat.uyariKarti) ? await window.Sevkiyat.uyariKarti(_kart) : await ayConfirm('⚠️ ' + _kart.baslik + '\n\n' + _kart.ozet + '\n\nYine de satışı onaylayayım mı?');
      if (!_devam) return;
    }

    // V12.3c: Samsung sipariş numarası Abaküs'teki karttan gelir (isteğe bağlı; sevkiyatta da eklenebilir). Kod varsa fatura Samsung'a kesilmiştir.
    const _samsungKod = String(window._abSamsungKod || '').trim().toLocaleUpperCase('en-US');
    const _samsungFatura = /^TR\d{4,}/.test(_samsungKod);
    const _satisNokta = (svk && svk.veri && svk.veri.nokta) || _abNokta();   // V11.65: mağaza harfi için satış noktası
    // V12.32: personel indirim sınırı — aşılırsa yönetici kodu gerekir (admin muaf; ayar kapalıysa / okunamazsa satış engellenmez)
    let _indirimDenetim = null;
    try {
      const _fb0 = fiyatBlokOlustur(basket, abakusSelection, { ek: _abOdemeEk(abakusSelection), netNakit: nakitTahsilat, toplamIndirim, ekIndirim: _ekIndirimF, pazarlikNotu: _pazarlikNotuF, odemeMetni: odText, dis: _dh });
      const _ik = await _indirimSinirKontrol(basket, _fb0);
      if (_ik === false) return;   // personel vazgeçti → indirimi düzenlesin
      _indirimDenetim = _ik;
    } catch (_e) { console.warn('indirim sınırı kontrolü:', _e && _e.message); }
    const saleNo = await satisNoUret(_satisNoHarf(abakusSelection, _abOdemeEk(abakusSelection)), _satisNokta);   // V11.65: AYG + mağaza + ödeme + YYMMDD + sıra + kontrol

    let odemeTipi = 'nakit',
      kartAdi = '',
      taksitSayisi = 0,
      aylikTaksit = 0,
      toplamKartOdeme = tahsilat;
    if (abakusSelection) {
      const _o = odemeOzeti(abakusSelection, tahsilat);
      if (_o.tip === 'proje') { odemeTipi = 'proje'; kartAdi = _o.projeLabel; taksitSayisi = 0; aylikTaksit = 0; toplamKartOdeme = _o.toplam; }
      else { kartAdi = _o.kartAdi; taksitSayisi = _o.taksit; toplamKartOdeme = _o.toplam; aylikTaksit = _o.aylik; odemeTipi = _o.tip; }
    }

    // V11.45/52: belge WhatsApp ile yalnız müşteri onayları (KVKK aydınlatma + WhatsApp açık rızası) işaretliyse kuyruğa alınır. surum '2': rıza metni yurt dışı (WhatsApp) bilgisini içerir; tel = rıza verilen numara
    const _gk = gonderimKuyrukKarar(document.getElementById('cust-izin-aydinlatma')?.checked === true, document.getElementById('cust-izin-whatsapp')?.checked === true, _telNorm(phone));
    const _aydKayit = document.getElementById('cust-izin-aydinlatma')?.checked === true ? { t: new Date().toISOString(), u: currentUser?.Email || '-', surum: '2' } : null;   // V12.7: yalnız aydınlatma yapıldıysa (WhatsApp rızası yok) kanıt kaydı
    const _izin = _gk.ok ? { aydinlatma: true, whatsapp: true, t: new Date().toISOString(), u: currentUser?.Email || '-', surum: '2', tel: _telNorm(phone) } : null;
    const pdfData = {
      belgeNo: saleNo,
      tarih: new Date().toLocaleDateString('tr-TR'),
      musteriIsim: custName,
      telefon: phone,
      musteriTc: _sd.kurumsal ? _sd.vergiNo : tc,
      kurumsal: _sd.kurumsal,
      firmaUnvan: _sd.firmaUnvan,
      vergiDairesi: _sd.kurumsal ? _sd.vergiDairesi : '',
      musteriAdres: address,
      faturaAdres: _sd.faturaAdres,
      satici: _saticiAdi(currentUser?.Email, currentUser?.Ad),
      not: extraNote,
      odemeTipi,
      kartAdi,
      taksitSayisi,
      aylikTaksit,
      ...pdfPesin(abakusSelection, _abOdemeEk(abakusSelection)),
      toplamOdeme: odemeTipi === 'nakit' ? nakitTahsilat : toplamKartOdeme,
      toplamIndirim,
      ...(disVar(_dh) ? { dis: _dh.liste, disToplam: _dh.disToplam, magazaTutar: _dh.magaza } : {}),   // V11.69
      ekIndirim:    _ekIndirimF || 0,
      pazarlikNotu: _pazarlikNotuF || '',
      urunler: basket.map(i => ({ ...i })),
      // V11.52: Satış ve Teslimat Bilgilendirme Belgesi — varsayılan teslimat (gönderim sırasında sevkiyat kaydındaki güncel değerle tazelenir) + müşteri onay kaydı
      teslimat: svk && svk.veri ? { sekil: svk.veri.tur === 'musteri' ? 'musteri' : 'servis', tarih: svk.veri.tarih || '', saat: svk.veri.saat || '' } : null,
      izin: _izin, aydinlatmaKaydi: _aydKayit
    };

    // V11.14: satış onayında PDF açılmaz — sevkiyat detayına gidilir. Sözleşme verisi bu cihazda saklanır;
    // sevkiyat detayındaki “Satış sözleşmesi (PDF)” düğmesi buradan üretir.
    try {
      const _k = 'aygun_salepdf'; const _m = JSON.parse(localStorage.getItem(_k) || '{}');
      _m[saleNo] = pdfData;
      const _ids = Object.keys(_m); if (_ids.length > 40) _ids.slice(0, _ids.length - 40).forEach(i => delete _m[i]);
      localStorage.setItem(_k, JSON.stringify(_m));
    } catch (_) {}

    const saleRecord = {
      id: saleNo,
      satisNo: saleNo,
      satisNoktasi: _satisNokta,   // V11.65: arama sonucunda mağaza görünsün (sevkiyat kaydı olmayan satışlarda da)
      ts: new Date().toISOString(),
      custName,
      custTC: tc,
      kimlikTipi: _sd.kimlikTipi,
      kurumsal: _sd.kurumsal,
      vergiDairesi: _sd.vergiDairesi,
      vergiNo: _sd.vergiNo,
      firmaUnvan: _sd.firmaUnvan,
      adresYapi: _sd.adresYapi,
      faturaAdres: _sd.faturaAdres,
      faturaAdresYapi: _sd.faturaAdresYapi,
      faturaAdresAyni: _sd.faturaAdresAyni,
      custPhone: phone,
      custPhone2: phone2,
      telNorm: _telNorm(phone),
      telNorm2: _telNorm(phone2),
      custEmail: email,
      address,
      method: odText,
      fiyat: fiyatBlokOlustur(basket, abakusSelection, { ek: _abOdemeEk(abakusSelection), netNakit: nakitTahsilat, toplamIndirim, ekIndirim: _ekIndirimF, pazarlikNotu: _pazarlikNotuF, odemeMetni: odText, dis: _dh }),
      urunler: basket.map(i => ({ ...i })),
      nakit: tahsilat,
      indirim: discountAmount,
      user: currentUser?.Email || '-',
      userAd: String(currentUser?.Ad || '').trim(),   // V11.59: PDF "Satış Danışmanı" için
      izin: _izin, ...(_aydKayit ? { aydinlatmaKaydi: _aydKayit } : {}),
      ...(_indirimDenetim ? { indirimDenetim: _indirimDenetim } : {}),   // V12.32
      ...(_samsungFatura ? { faturaKesen: 'samsung', ...(_samsungKod ? { samsungKod: _samsungKod } : {}), faturaKesenAd: 'SAMSUNG ELECTRONICS İSTANBUL PAZ. VE TİC.LTD.ŞTİ.' } : {}),   // V12.3
      tip: 'satis'
    };
    try { const _pd = window.Prim && window.Prim.damga ? window.Prim.damga(saleRecord) : null; if (_pd) saleRecord.prim = _pd; } catch (_e) { /* V12: prim damgası satışı ASLA engellemez */ }
    sales.unshift(saleRecord);
    try { if (window.Prim && window.Prim.satisKutla) window.Prim.satisKutla(saleRecord); } catch (_e) { /* V12.46: kutlama satışı ASLA engellemez */ }
    try { localStorage.setItem('aygun_sales', JSON.stringify(sales)); } catch (_e) { console.warn('aygun_sales yerel yazım:', _e.message); }   // V11.36b: depolama dolsa bile satış yarıda kesilmesin
    _obEkle(saleNo, { sale: JSON.parse(JSON.stringify(_fbSerialize(saleRecord))), svk: svk && svk.ok ? { veri: JSON.parse(JSON.stringify(svk.veri)), not: extraNote || '' } : null, gk: _gk.ok ? JSON.parse(JSON.stringify(pdfData)) : null });   // V11.61: önce yerel yedek
    const _salesSoz = fbSaveSale(saleRecord);
    if (_gk.ok) { gonderimKuyrugunaEkle(saleRecord, pdfData).catch(e => { console.warn('gönderim kuyruğu:', e && e.message); try { showToast('Satış kaydedildi ama WhatsApp gönderim kuyruğuna eklenemedi.', 'warn'); } catch (_e) { /* yoksay */ } }); }
    else { try { showToast('Belge WhatsApp kuyruğuna alınmadı: ' + _gk.neden, 'info'); } catch (_e) { /* yoksay */ } }
    // ✅ Rev 10.0: sevkiyat kaydı (aynı SAT-no ile) — hata satışı engellemez
    let _svkOk = false, _svkHata = '';
    if (svk && svk.ok) { try { await window.Sevkiyat.olustur(saleRecord, svk.veri, extraNote); _svkOk = true; } catch (_e) { _svkHata = _e && _e.message ? _e.message : 'bilinmeyen hata'; console.error('sevkiyat oluşturulamadı:', _e); } }
    // V11.54: istatistik yazımı (Firestore onayı) ağ/çevrimdışı yüzünden takılırsa satış akışı (sevkiyat ekranına geçiş) beklemesin
    try { await Promise.race([logSessionResult('satis'), new Promise(r => setTimeout(r, 2500))]); } catch (_e) { console.warn('logSessionResult:', _e && _e.message); }
    const _ack = await _obOnayBekle(saleNo, _salesSoz);   // V11.61: sunucu onayı (≤~9 sn); yoksa kalıcı kırmızı şerit + otomatik tekrar
    logAnalytics('sale', custName);
    incrementDailyStat('teklif_sayisi', 1).catch(() => {});
    incrementDailyStat('satis_sayisi',  1).catch(() => {});
    _syncSatisTeklif(custName, phone);
    try {   // V11.35: teklifden dönüştürülen satışta teklif, müşteri adı değişse bile kapanır (sepette teklifin ürünü varsa)
      const _st = window._satisTeklif; window._satisTeklif = null;
      const _tp = _st && Date.now() - _st.ts < 4 * 60 * 60 * 1000 ? proposals.find(x => x.id === _st.id) : null;
      if (_tp && _tp.durum === 'bekliyor') {
        const _sepetAd = new Set(basket.map(i => (i.urun || '').toLowerCase().trim()));
        if ((_tp.urunler || []).some(u => _sepetAd.has((u.urun || '').toLowerCase().trim()))) await updatePropStatus(_tp.id, 'satisDondu', { satisNo: saleNo });
      }
    } catch (_e) { console.warn('teklif bağlama:', _e.message); }
    await clearBasket(true, 'satis', 'Satış Belgesi');
    closeWaModal();
    closeAbakus();
    const _cm3 = document.getElementById('cart-modal');
    if (_cm3) { _cm3.style.display='none'; _cm3.classList.remove('open'); }
    _clearAksiyonForm();
    // V11.14: satışı onayladıktan sonra çalışılan sevkiyatın detayına bağlan
    if (_svkOk && window.Sevkiyat && window.Sevkiyat.detayAc) { try { Promise.resolve(window.Sevkiyat.detayAc(saleNo)).catch(e => console.warn('sevkiyat detayı açılamadı:', e && e.message)); } catch (_) { /* yoksay */ } }   // V11.54: beklenmez (kilit takılmasın)
    if (!_ack.ok) {   // V11.61: sunucu onayı yok → kalıcı uyarı kartı (yedek cihazda güvende)
      const _k = { kat: 'Satış güvenliği', baslik: 'Satış sunucuya ULAŞMADI', ozet: saleNo + ' cihazınızda güvende, ancak sunucuya (Firestore) henüz yazılamadı.\nTeknik: ' + _ack.kod + (navigator.onLine === false ? ' · cihaz çevrimdışı' : ''),
        oneri: 'ÇEREZ / SİTE VERİSİNİ SİLMEYİN. Üstteki kırmızı şeritten “Şimdi dene”ye basın; sürerse “Bilgiyi kopyala” ile yöneticiye iletin. Bağlantı gelince otomatik gönderilir.', tamam: 'Anladım' };
      try { if (window.Sevkiyat && window.Sevkiyat.uyariKarti) window.Sevkiyat.uyariKarti(_k); else ayAlert('⚠️ ' + _k.baslik + '\n\n' + _k.ozet + '\n\n' + _k.oneri); } catch (_e) { /* şerit zaten görünür */ }
    }
    // V11.36b: sevkiyat kaydı açılamadıysa satış kaydedilmiştir ama kullanıcı sessizce bırakılmasın
    if (_svkHata) await ayAlert('Satış kaydedildi (' + saleNo + ') ancak sevkiyat kaydı oluşturulamadı: ' + _svkHata + '\n\nYönetici Araçları → "Sevkiyat kaydı olmayan satışlar" bölümünden tamamlanabilir.');
    return;
  }
}

// Telefonu karşılaştırılabilir hale getirir (yalnızca rakam, son 10 hane) — Müşteri sorgula için
function _telNorm(t) { const d = String(t == null ? '' : t).replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; }
function _kaydetTeklif(custName, phone, odText, tahsilat, extraNote, sureBitis, gizlilik, ekIndirim = 0, pazarlikNotu = '') {
  if (_intentLevel < 4) _intentLevel = 4; // Intent L4: Teklif oluşturuldu
  const prop = {
    id:uid(), ts:new Date().toISOString(),
    custName, phone, telNorm: _telNorm(phone), urunler:basket.map(i=>({...i})),
    odeme:odText, nakit:tahsilat, indirim:discountAmount, indirimTip:discountType,
    abakus: abakusSelection ? {...abakusSelection} : null,
    odemeEk: abakusSelection ? null : _abOdemeEk(null),   // V11.63: Nakit / EFT (+ hesap) — teklif yeniden gönderilirken korunur
    ekIndirim: ekIndirim || 0,         // Pazarlık indirimi (yuvarlama sonrası)
    pazarlikNotu: pazarlikNotu || '',   // Pazarlık notu
    ...(disVar(disHesap()) ? (h => ({ dis: h.liste, disToplam: h.disToplam, magazaTutar: h.magaza }))(disHesap()) : {}),   // V11.69
    user:currentUser?.Email||'-', durum:'bekliyor', not:extraNote, tip:'teklif',
    sureBitis: sureBitis || new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(), // Varsayılan: 3 gün
    gizlilik: gizlilik || 'acik'
  };
  proposals.unshift(prop);
  localStorage.setItem('aygun_proposals', JSON.stringify(proposals));
  updateProposalBadge();
  logAnalytics('proposal', custName);
  // Firebase'e kaydet (realtime listener array'i güncelleyecek)
  fbSaveProp(prop);
}

// Eski fonksiyon adı — geriye dönük uyumluluk
function finalizeProposal() { finalizeAksiyon(); }


// ─── TEKLİFLER ──────────────────────────────────────────────────
let currentPropFilter = 'all'; // all | bekliyor | satisDondu | iptal | sureDoldu
let currentPropPersonel = ''; // '' = tümü, email = personel filtresi

function openProposals() {
  haptic(16);
  const m=document.getElementById('proposals-modal'); if(!m) return;
  m.style.display='flex'; m.classList.add('open');
  currentPropFilter = 'bekliyor';
  currentPropPersonel = '';
  document.querySelectorAll('.pseg-btn').forEach(b=>b.classList.toggle('active', b.dataset.filter==='bekliyor'));
  _buildPersonelSelect();
  try { renderProposals(); }
  catch(e) {
    const body = document.getElementById('proposals-body');
    if(body) body.innerHTML = '<div class="admin-empty" style="color:#dc2626">⚠️ Hata: ' + e.message + '</div>';
    console.error('renderProposals error:', e);
  }
  // ✅ Rev 8.0: modal açılır açılmaz güncel veriyi çek (cache'ten değil).
  // Zaten cache'ten hemen render ettik (yukarıda), bu güncelleme geldiğinde
  // sessizce tekrar render eder — kullanıcı boş ekran görmez.
  const _btn = document.getElementById('prop-refresh-btn');
  if (_btn) _btn.classList.add('loading');
  const _dot = document.getElementById('prop-fresh-dot');
  if (_dot) _dot.className = 'prop-fresh-dot loading';
  fetchProposalsOnce().then(ok => {
    try { renderProposals(); } catch (e) { /* yoksay */ }
    if (_btn) { _btn.classList.remove('loading'); if (ok) { _btn.classList.add('success'); setTimeout(()=>_btn.classList.remove('success'), 900); } }
    _startPropFreshTicker();
  });
}
function closeProposals() {
  const m=document.getElementById('proposals-modal');
  m.classList.remove('open'); m.style.display='none';
  _stopPropFreshTicker();
}
function filterProposals(filter) {
  if(filter !== undefined) {
    currentPropFilter = filter;
    haptic(12);
  }
  document.querySelectorAll('.pseg-btn').forEach(b=>b.classList.toggle('active', b.dataset.filter===currentPropFilter));
  const q = (document.getElementById('prop-search-input')?.value||'').toLowerCase().trim();
  const clearBtn = document.getElementById('prop-search-clear');
  if(clearBtn) clearBtn.style.display = q ? 'flex' : 'none';
  // Personel filtresi dropdown değeri
  const pSel = document.getElementById('prop-personel-select');
  if(pSel) currentPropPersonel = pSel.value || '';
  renderProposals(null, false, q);
}

// Personel dropdown'ını doldur (admin için — bekliyor + tümünden unique user'lar)
function _buildPersonelSelect() {
  const sel = document.getElementById('prop-personel-select');
  if(!sel || !isAdmin()) return;
  const users = [...new Set(proposals.map(p=>p.user).filter(Boolean).filter(u=>u!=='-'))].sort();
  const cur = sel.value;
  sel.innerHTML = '<option value="">👥 Tüm Personel</option>' +
    users.map(u=>`<option value="${u}"${u===cur?' selected':''}>${u.split('@')[0]}</option>`).join('');
  sel.style.display = users.length > 1 ? 'block' : 'none';
}

function clearPropSearch() {
  const inp = document.getElementById('prop-search-input');
  if(inp) inp.value = '';
  const clearBtn = document.getElementById('prop-search-clear');
  if(clearBtn) clearBtn.style.display = 'none';
  renderProposals();
}
// ── Müşteri Isı Skoru (Lead Scoring) 0-100 ──────────────────────
// Faktörler: teklifin yaşı, ürün adedi, toplam tutar, not sayısı,
// müşterinin önceki satışları, bekliyor durumu.
function _calcHeatScore(p) {
  if(p.durum !== 'bekliyor') return 0;
  let score = 50; // temel puan

  // 1. Yaş (taze = daha sıcak)
  const ageDays = (Date.now() - new Date(p.ts||0).getTime()) / 86400000;
  if      (ageDays <= 1)  score += 20;
  else if (ageDays <= 3)  score += 12;
  else if (ageDays <= 7)  score += 4;
  else if (ageDays <= 14) score -= 5;
  else if (ageDays <= 30) score -= 15;
  else                    score -= 25;

  // 2. Ürün adedi (çok ürün = yüksek niyet)
  const urunAdet = (p.urunler||[]).length;
  score += Math.min(urunAdet * 4, 16);

  // 3. Toplam tutar (değerli teklif = öncelikli)
  const tutar = (p.urunler||[]).reduce((s,u)=>s+(parseFloat(u.nakit)||0),0);
  if      (tutar >= 50000) score += 15;
  else if (tutar >= 20000) score += 10;
  else if (tutar >= 5000)  score += 5;

  // 4. Takip notları (not varsa = sıcak ilişki, ama çok not = sorunlu)
  const notSayisi = (p.adminNot||[]).length;
  if      (notSayisi === 0) score -= 5;  // hiç aranmamış
  else if (notSayisi === 1) score += 8;
  else if (notSayisi === 2) score += 4;
  else                      score -= notSayisi * 3; // çok aranıp sonuç yok

  // 5. Müşteri önceki satış geçmişi (proposals içinde aynı phone'dan satisDondu var mı)
  if(p.phone && p.phone !== '—') {
    const cleanPhone = (p.phone||'').replace(/\D/g,'');
    const prevSales = sales.filter(s=>(s.phone||'').replace(/\D/g,'')===cleanPhone).length;
    score += Math.min(prevSales * 8, 16);
  }

  // 6. Stok aciliyeti — ürün stoğu düşükse ekstra bonus
  if(window._cachedUrunler) {
    const hasLowStock = (p.urunler||[]).some(u => {
      const found = window._cachedUrunler.find(pr=>{
        const k=Object.keys(pr).find(kk=>(kk||'').toLowerCase()==='urun');
        return k && pr[k]===u.urun;
      });
      return found && Number(found.Stok||0) > 0 && Number(found.Stok||0) <= 3;
    });
    if(hasLowStock) score += 12;
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}

// Isı skoru etiket/renk
function _heatBadge(score) {
  if(score >= 80) return { icon:'🔥', label:'Acil Ara', color:'#dc2626', bg:'#fef2f2' };
  if(score >= 40) return { icon:'📞', label:'Sıcak',    color:'#d97706', bg:'#fffbeb' };
  return               { icon:'❄️', label:'Soğuk',    color:'#6b7280', bg:'#f3f4f6' };
}

// Stok uyarısı: teklifteki ürünlerin güncel stoğunu kontrol et
function _propStockWarning(p) {
  if(p.durum !== 'bekliyor') return null;
  if(!window._cachedUrunler) return null;
  const low = [];
  (p.urunler||[]).forEach(u=>{
    const found = window._cachedUrunler.find(pr=>{
      const k=Object.keys(pr).find(kk=>(kk||'').toLowerCase()==='urun');
      return k && pr[k]===u.urun;
    });
    if(!found) return;
    const stok = Number(found.Stok||0);
    if(stok > 0 && stok <= 3) low.push({ urun: u.urun, stok });
    if(stok === 0) low.push({ urun: u.urun, stok: 0 });
  });
  return low.length ? low : null;
}

// Fiyat/kampanya değişimi kontrolü: teklifte kaydedilen fiyat vs güncel
function _propPriceChange(p) {
  if(p.durum !== 'bekliyor') return null;
  if(!window._cachedUrunler) return null;
  const changed = [];
  (p.urunler||[]).forEach(u=>{
    const found = window._cachedUrunler.find(pr=>{
      const k=Object.keys(pr).find(kk=>(kk||'').toLowerCase()==='urun');
      return k && pr[k]===u.urun;
    });
    if(!found) return;
    const teklifFiyat = parseFloat(u.nakit||0);
    const guncelFiyat = parseFloat(found.Nakit||found.nakit||0);
    if(!teklifFiyat || !guncelFiyat) return;
    const diff = guncelFiyat - teklifFiyat;
    const pct  = Math.abs(diff/teklifFiyat*100);
    // Kampanya değişimi (Kampanya alanı varsa)
    const teklifKamp  = (u._campaigns||[]).map(c=>c.grup+'_'+c.tutar).sort().join('|');
    const guncelKamps = (found.Kampanyalar||found.kampanyalar||[]);
    const guncelKampStr = Array.isArray(guncelKamps)
      ? guncelKamps.map(c=>(c.grup||c.Grup||'')+'_'+(c.tutar||c.Tutar||0)).sort().join('|')
      : '';
    const kampanyaDegisti = teklifKamp !== guncelKampStr && guncelKampStr !== '';
    if(pct >= 1 || kampanyaDegisti) {
      changed.push({ urun: u.urun, teklifFiyat, guncelFiyat, diff, pct: pct.toFixed(1), kampanyaDegisti });
    }
  });
  return changed.length ? changed : null;
}

function renderProposals(container, forceAll, searchQ) {
  const target = container || document.getElementById('proposals-body');
  if(!target) return;

  // ── Render sırasında süresi dolan teklifleri lazy işaretle ──────────────
  // Firebase'e yazma: yalnızca kullanıcı o teklife "dokunduğunda" (_lazyMarkExpired)
  // Burada sadece local state güncellenir (kota koruması).
  proposals.forEach(p => {
    if (isExpired(p)) {
      p.durum = 'sureDoldu';
      if (!p.archivedAt)  p.archivedAt  = new Date().toISOString();
      if (!p.iptalNedeni) p.iptalNedeni = 'Sadece Bilgi Aldı';
    }
  });

  // Arşiv süreleri:
  // satisDondu / iptal → 1 hafta sonra listeden düşer
  // sureDoldu          → 1 ay sonra listeden düşer
  const now = Date.now();
  const _birHafta = 7  * 24 * 60 * 60 * 1000;
  const _birAy    = 30 * 24 * 60 * 60 * 1000;
  const isArchived = p => {
    if (!p.archivedAt) return false;
    const gecen = now - new Date(p.archivedAt).getTime();
    if (p.durum === 'satisDondu' || p.durum === 'iptal') return gecen > _birHafta;
    if (p.durum === 'sureDoldu')                          return gecen > _birAy;
    return false; // bekliyor arşivlenmez
  };

  let myProps = isAdmin()
    ? proposals.filter(p => !isArchived(p))
    : proposals.filter(p =>
        !isArchived(p) &&
        (p.user === (currentUser?.Email||'') ||
         p.gizlilik === 'acik' ||
         !p.gizlilik)
      );

  // Filtre uygula
  if(!forceAll && currentPropFilter !== 'all') {
    myProps = myProps.filter(p => p.durum === currentPropFilter);
  }
  // Personel filtresi (admin için)
  if(isAdmin() && currentPropPersonel) {
    myProps = myProps.filter(p => p.user === currentPropPersonel);
  }
  // Arama filtresi
  if(searchQ) {
    const sq = searchQ.toLowerCase();
    myProps = myProps.filter(p => {
      const urunler = (p.urunler||[]).map(u=>u.urun||'').join(' ').toLowerCase();
      return (p.custName||'').toLowerCase().includes(sq) ||
             (p.phone||'').includes(sq) ||
             (p.user||'').toLowerCase().includes(sq) ||
             (p.odeme||'').toLowerCase().includes(sq) ||
             (p.not||'').toLowerCase().includes(sq) ||
             urunler.includes(sq);
    });
  }
  // Personel dropdown'ını doldur (admin için)
  _buildPersonelSelect();

  const badge=document.getElementById('prop-modal-count');
  if(badge) {
    const bek = myProps.filter(p=>p.durum==='bekliyor'||p.durum==='sureDoldu').length;
    badge.textContent = myProps.length + ' teklif' + (bek>0 ? ' · ' + bek + ' bekliyor' : '');
  }

  const propBadge=document.getElementById('prop-badge');
  if(propBadge) {
    const allProps = isAdmin() ? proposals : proposals.filter(p=>p.user===(currentUser?.Email||''));
    const waiting = allProps.filter(p=>p.durum==='bekliyor').length;
    propBadge.style.display = waiting>0 ? 'flex' : 'none';
    propBadge.textContent = waiting;
  }

  if(!myProps.length) {
    target.innerHTML = '<div class="empty-cart" style="height:160px;"><span class="empty-cart-icon">📋</span>Teklif yok</div>';
    return;
  }
  // Bekliyor filtresi: ısı skoruna göre önceliklendir; diğerlerinde yeniden eskiye
  if(currentPropFilter === 'bekliyor') {
    myProps.sort((a,b) => _calcHeatScore(b) - _calcHeatScore(a));
  } else {
    myProps.sort((a,b) => (b.ts||'').localeCompare(a.ts||''));
  }


  // Gruplandırma: sadece TELEFON numarasına göre
  // (isim yazım farklılıklarından etkilenmez)
  const phoneMap = new Map();
  myProps.forEach(p => {
    const key = (p.phone||'').replace(/\D/g,''); // sadece rakamlar
    if(!key || key.length < 7) { // telefonsuz teklifler gruplanmaz
      // direkt render edilecek
      return;
    }
    if(!phoneMap.has(key)) phoneMap.set(key, []);
    phoneMap.get(key).push(p);
  });

  let renderHtml = '';
  const renderedIds = new Set();

  phoneMap.forEach((group, phone) => {
    if(group.length > 1) {
      const rep = group[0];
      const bekCnt = group.filter(p => p.durum==='bekliyor'||p.durum==='sureDoldu').length;
      // Güvenli ID: sadece rakam
      const grpId = 'grp' + phone.slice(-8);
      renderedIds.add('__grp_' + grpId); // placeholder
      group.forEach(p => renderedIds.add(p.id));

      renderHtml += '<div class="prop-group">'
        + '<div class="prop-group-header" onclick="togglePropGroup(\'' + grpId + '\')">' 
        + '<span class="prop-group-avatar">' + (rep.custName||'?').slice(0,2).toUpperCase() + '</span>'
        + '<div class="prop-group-info">'
        + '<span class="prop-group-name">' + (rep.custName||'—') + '</span>'
        + '<span class="prop-group-sub">' + (rep.phone||'—') + ' &nbsp;·&nbsp; ' + group.length + ' teklif' + (bekCnt>0?' &nbsp;·&nbsp; '+bekCnt+' bekliyor':'') + '</span>'
        + '</div>'
        + '<span class="prop-group-chevron" id="' + grpId + '_chv">▼</span>'
        + '</div>'
        + '<div class="prop-group-items" id="' + grpId + '">';

      group.forEach(p => { renderHtml += _renderSingleProp(p); });
      renderHtml += '</div></div>';
    }
  });

  // Gruplanmamış teklifler
  myProps.forEach(p => {
    if(!renderedIds.has(p.id)) renderHtml += _renderSingleProp(p);
  });

  // Toplu işlem çubuğu + checkbox'lar
  const _bulkBar = `
    <div id="prop-bulk-bar" style="display:none;position:sticky;bottom:0;background:var(--surface);
      border-top:1.5px solid var(--border);padding:10px 14px;display:none;
      align-items:center;gap:8px;flex-wrap:wrap;z-index:10;box-shadow:0 -4px 16px rgba(0,0,0,.08)">
      <span id="prop-bulk-count" style="font-size:.72rem;font-weight:700;color:var(--text-2);min-width:70px"></span>
      <button onclick="bulkUpdateStatus('satisDondu')"
        style="padding:6px 12px;background:#16a34a;color:#fff;border:none;border-radius:8px;font-size:.70rem;font-weight:700;cursor:pointer;font-family:inherit">
        ✓ Satışa Döndü
      </button>
      <button onclick="bulkUpdateStatus('iptal')"
        style="padding:6px 12px;background:#dc2626;color:#fff;border:none;border-radius:8px;font-size:.70rem;font-weight:700;cursor:pointer;font-family:inherit">
        ✕ İptal Et
      </button>
      <button onclick="bulkPrintProposals()"
        style="padding:6px 12px;background:#0f172a;color:#fff;border:none;border-radius:8px;font-size:.70rem;font-weight:700;cursor:pointer;font-family:inherit">
        🖨 Toplu PDF
      </button>
      <button onclick="mergeProposals()"
        style="padding:6px 12px;background:#7c3aed;color:#fff;border:none;border-radius:8px;font-size:.70rem;font-weight:700;cursor:pointer;font-family:inherit">
        🔗 Birleştir
      </button>
      <button onclick="clearBulkSelection()"
        style="padding:6px 10px;background:none;color:var(--text-3);border:1px solid var(--border);border-radius:8px;font-size:.70rem;cursor:pointer;font-family:inherit;margin-left:auto">
        ✕ İptal
      </button>
    </div>`;
  target.innerHTML = (renderHtml || '<div class="admin-empty">Teklif bulunamadı</div>') + _bulkBar;

  // Toplu seçim checkbox event'lerini bağla
  target.querySelectorAll('.prop-checkbox').forEach(cb => {
    cb.addEventListener('change', _updateBulkBar);
  });
  _updateBulkBar();
}

function togglePropGroup(grpId) {
  const el = document.getElementById(grpId);
  const chv = document.getElementById(grpId+'_chv');
  if(!el) return;
  const open = el.style.display !== 'none';
  el.style.display = open ? 'none' : 'block';
  if(chv) chv.textContent = open ? '▶' : '▼';
  haptic(8);
}

function _renderSingleProp(p) {
  try {
  const statusMap = {bekliyor:'⏳ Bekliyor', satisDondu:'✅ Satışa Döndü', iptal:'✕ İptal', sureDoldu:'⌛ Süresi Doldu'};
  const statusCls = {bekliyor:'status-bekliyor', satisDondu:'status-satis-dondu', iptal:'status-iptal', sureDoldu:'status-sure-doldu'};
  const me = currentUser?.Email||'';
  const canAct = isAdmin() || p.user===me;
    const propDate = _tarih(p.ts);
    const todayStr = new Date().toISOString().split('T')[0];
    const salesCanEdit = propDate === todayStr;
    const canEdit = isAdmin() || (p.user===me && salesCanEdit);

    // Süre kontrolü — UI tarafında isExpired() ile, lazy Firebase yazma
    if (isExpired(p)) {
      p.durum = 'sureDoldu';
      if (!p.archivedAt) p.archivedAt = new Date().toISOString();
      // Lazy: Firebase'e yaz (süresi dolan teklife ilk kez dokunulunca)
      _lazyMarkExpired(p.id);
    }

    const isActive = p.durum==='bekliyor'||p.durum==='sureDoldu';

    // ── Isı Skoru ─────────────────────────────────────────────────
    const heatScore = _calcHeatScore(p);
    const heatInfo  = _heatBadge(heatScore);

    // ── Stok Uyarısı (FOMO) ───────────────────────────────────────
    const stockWarn = _propStockWarning(p);

    // ── Fiyat/Kampanya Değişimi ───────────────────────────────────
    const priceChg = _propPriceChange(p);

    // Not göstergesi
    const noteCount = (p.adminNot||[]).length;
    const noteDot = noteCount ? `<span class="note-dot">${noteCount}</span>` : '';

    // Buton grubu — ikon tabanlı pill tasarım
    const btns = [];
    if(canAct && isActive) {
      btns.push(`<button class="pact-btn pact-green haptic-btn" onclick="propSatisDon('${p.id}')" title="Satışa Döndü"><svg width="13" height="13" viewBox="0 0 16 16" fill="none"><path d="M2 8l4 4 8-7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="pact-label"> Satışa Döndü</span></button>`);
      btns.push(`<button class="pact-btn pact-red haptic-btn" onclick="propIptalEt('${p.id}')" title="İptal Et"><svg width="11" height="11" viewBox="0 0 16 16" fill="none"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg><span class="pact-label"> İptal</span></button>`);
    }
    if(p.phone && p.phone!=='—') {
      btns.push(`<button class="pact-btn pact-pdf haptic-btn" onclick="printTeklif('${p.id}')" title="PDF Teklif"><svg width="13" height="13" viewBox="0 0 16 16" fill="none"><rect x="2" y="1" width="9" height="12" rx="1.5" stroke="currentColor" stroke-width="1.4"/><path d="M5 5h5M5 8h5M5 11h3" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><path d="M9 1v3.5H12" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg><span class="pact-label"> PDF</span></button>`);
      btns.push(`<button class="pact-btn pact-wa haptic-btn" onclick="resendProposalWa('${p.id}')" title="WhatsApp"><svg width="13" height="13" viewBox="0 0 32 32" fill="currentColor"><path d="M16 2C8.27 2 2 8.27 2 16c0 2.44.65 4.72 1.78 6.7L2 30l7.53-1.74A13.94 13.94 0 0016 30c7.73 0 14-6.27 14-14S23.73 2 16 2zm0 25.5a11.44 11.44 0 01-5.86-1.6l-.42-.25-4.47 1.03 1.06-4.34-.27-.44A11.5 11.5 0 1116 27.5zm6.3-8.6c-.34-.17-2.02-.99-2.33-1.1-.31-.12-.54-.17-.76.17-.23.34-.88 1.1-1.08 1.33-.2.23-.4.25-.74.08-.34-.17-1.43-.52-2.73-1.66-1.01-.9-1.69-2-1.89-2.34-.2-.34-.02-.52.15-.69.15-.15.34-.4.51-.6.17-.2.23-.34.34-.57.12-.23.06-.43-.03-.6-.08-.17-.76-1.83-1.04-2.5-.27-.65-.55-.56-.76-.57h-.65c-.22 0-.57.08-.87.4s-1.14 1.11-1.14 2.7 1.17 3.13 1.33 3.35c.17.22 2.3 3.5 5.57 4.77.78.34 1.39.54 1.86.69.78.25 1.49.21 2.05.13.63-.09 1.93-.79 2.2-1.55.28-.76.28-1.41.2-1.55-.09-.13-.32-.2-.65-.36z"/></svg></button>`);
    }
    // Not: kendi teklifi VEYA admin not ekleyebilir; herkese açık tekliflerde de satış kullanıcısı not ekleyebilir
    const canNote = isAdmin() || p.user===me || p.gizlilik==='acik' || !p.gizlilik;
    if(canNote) btns.push(`<button class="pact-btn pact-note haptic-btn" onclick="openPropNote('${p.id}')" title="Not Ekle"><svg width="13" height="13" viewBox="0 0 16 16" fill="none"><path d="M2 12V14h2l7.5-7.5-2-2L2 12zm12.7-7.3a1 1 0 000-1.4l-1-1a1 1 0 00-1.4 0L11 3.6l2.4 2.4 1.3-1.3z" fill="currentColor"/></svg>${noteDot}</button>`);
    // Sepete Ekle: tüm kullanıcılar her teklifi sepete alabilir — güncel fiyat + açıklamalar ile
    btns.push(`<button class="pact-btn haptic-btn" onclick="teklifSepeteEkle('${p.id}')" title="Güncel fiyat ve açıklamalarla sepete ekle" style="color:#16a34a;border-color:#bbf7d0;background:#f0fdf4;font-weight:700">🛒</button>`);
    // Fiyat/Kampanya Değişimi: "Revize Et" butonu
    if(priceChg && (isAdmin() || p.user===me)) {
      btns.push(`<button class="pact-btn haptic-btn" onclick="teklifRevizeSepet('${p.id}')" title="Fiyat/kampanya değişti — revize et" style="color:#0369a1;border-color:#bae6fd;background:#f0f9ff;font-weight:700;animation:prop-pulse 1.8s infinite">🟢 Revize</button>`);
    }
    if(canEdit) {
      if(isAdmin() || p.user === (currentUser?.Email||'')) btns.push(`<button class="pact-btn pact-edit haptic-btn" onclick="teklifRevizeSepet('${p.id}')" title="Revize Düzenle — güncel fiyat + teklif indirimleri" style="color:#7c3aed;border-color:#e9d5ff;background:#faf5ff">✏️</button>`);
      if(isAdmin()) btns.push(`<button class="pact-btn pact-edit haptic-btn" onclick="openEditProp('${p.id}')" title="Teklif Verilerini Düzenle"><svg width="13" height="13" viewBox="0 0 16 16" fill="none"><rect x="1" y="11" width="14" height="1.5" rx=".75" fill="currentColor"/><path d="M10.5 2.5l2 2-7 7-2.5.5.5-2.5 7-7z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg></button>`);
      if(isAdmin()) btns.push(`<button class="pact-btn pact-del haptic-btn" onclick="deleteProp('${p.id}')" title="Sil"><svg width="13" height="13" viewBox="0 0 16 16" fill="none"><path d="M3 4h10M6 4V2h4v2M5 4l.5 9h5L11 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`);
    }

    const userTag = `<span class="proposal-tag prop-user-tag" style="${p.user===me?'background:#dcfce7;color:#15803d':''}">👤 ${p.user.split('@')[0]}</span>`;
    const gizliTag = p.gizlilik==='kapali' ? `<span class="proposal-tag" style="background:#f3e8ff;color:#7c3aed">🔒</span>` : '';
    const sureTag = p.sureBitis ? `<span class="proposal-tag" style="background:#fff7ed;color:#c2410c">⏰ ${new Date(p.sureBitis).toLocaleDateString('tr-TR')}</span>` : '';
    const adminNotes = (p.adminNot||[]).length
      ? `<div class="prop-note-timeline">${(p.adminNot||[]).map(n=>`
          <div class="prop-tl-item">
            <div class="prop-tl-dot"></div>
            <div class="prop-tl-body">
              <span class="prop-tl-who">${n.who.split('@')[0]}</span>
              <span class="prop-tl-time">${fmtDate(n.ts)}</span>
              <div class="prop-tl-text">${n.text}</div>
            </div>
          </div>`).join('')}</div>`
      : '';

    // ── Stok uyarı bandı ──────────────────────────────────────────
    const stockBanner = stockWarn
      ? `<div class="prop-fomo-banner">⚠️ Stok Kritik: ${stockWarn.map(s=>s.stok===0?`${s.urun} <b>TÜKENDİ</b>`:`${s.urun} — son <b>${s.stok} adet</b>`).join(' · ')}</div>`
      : '';

    // ── Fiyat değişim bandı ───────────────────────────────────────
    const priceBanner = priceChg
      ? `<div class="prop-price-banner">🟢 Güncelleme: ${priceChg.map(c=>c.diff<0?`${c.urun} <b>−${Math.abs(c.diff).toLocaleString('tr-TR')}₺ (%${c.pct})</b>`:`${c.urun} <b>+${c.diff.toLocaleString('tr-TR')}₺</b>`).join(' · ')} — revize et</div>`
      : '';

    // ── Isı skoru rozeti (sadece bekliyor) ────────────────────────
    const heatTag = p.durum==='bekliyor'
      ? `<span class="proposal-tag prop-heat-tag" style="background:${heatInfo.bg};color:${heatInfo.color};font-weight:700" title="Isı Skoru: ${heatScore}/100">${heatInfo.icon} ${heatInfo.label} <span style="opacity:.6;font-size:.60rem">${heatScore}</span></span>`
      : '';

    return `<div class="proposal-card status-card-${p.durum||'bekliyor'}${p.durum==='satisDondu'?' prop-card-converted':''}" id="pcard-${p.id}">
      ${stockBanner}${priceBanner}
      <div class="proposal-card-header">
        <label style="display:flex;align-items:center;gap:0;margin-right:4px;cursor:pointer" onclick="event.stopPropagation()">
          <input type="checkbox" class="prop-checkbox" data-id="${p.id}"
            style="width:15px;height:15px;accent-color:var(--red);cursor:pointer;border-radius:3px">
        </label>
        <span class="proposal-status ${statusCls[p.durum]||'status-bekliyor'}">${statusMap[p.durum]||p.durum}</span>
        <span class="proposal-name">${p.custName}</span>
        <span class="proposal-meta">${fmtDate(p.ts)}</span>
      </div>
      <div class="proposal-body">
        <div class="proposal-row">
          <span class="proposal-tag"><a href="tel:${p.phone}" style="color:inherit;text-decoration:none">📞 ${p.phone}</a></span>
          <span class="proposal-tag">💳 ${p.odeme||'—'}</span>
          ${userTag}${gizliTag}${sureTag}${heatTag}
          ${p.not?`<span class="proposal-tag prop-note-inline">💬 ${p.not}</span>`:''}
        </div>
        <div class="proposal-products">${(p.urunler||[]).map(u=>{
          const camps    = u._campaigns || [];
          const selCamps = u._selectedCamps || {};
          const campLabels = Object.entries(selCamps)
            .filter(([ci, sel]) => sel && camps[parseInt(ci)])
            .map(([ci]) => {
              const c = camps[parseInt(ci)];
              const iconMap = { birlesen:'⎇', kilitli:'🔒', proje:'❖', bagimsiz:'⌗', bilgi:'✦' };
              const icon = iconMap[c.tip] || '⌗';
              const tutar = c.tip === 'proje'
                ? (c.tutar >= 1000 ? (c.tutar/1000).toFixed(c.tutar%1000===0?0:1)+'k' : c.tutar)
                : '-' + (c.tutar >= 1000 ? (c.tutar/1000).toFixed(c.tutar%1000===0?0:1)+'k' : c.tutar);
              const bgMap = { birlesen:'#f0fdf4', kilitli:'#fef3c7', proje:'#f5f3ff', bagimsiz:'#eff6ff', bilgi:'#f8fafc' };
              const txMap = { birlesen:'#166534', kilitli:'#92400e', proje:'#7c3aed', bagimsiz:'#1d4ed8', bilgi:'#64748b' };
              const bg = bgMap[c.tip] || '#eff6ff';
              const tx = txMap[c.tip] || '#1d4ed8';
              return `<span style="font-size:.63rem;background:${bg};color:${tx};padding:1px 5px;border-radius:4px;margin-left:4px;white-space:nowrap">${c.tip === 'proje' ? _esc(c.grup) + ' ' + tutar + '❖' : icon + ' ' + _esc(c.grup) + ' ' + tutar}</span>`;
            }).join('');
          return `• ${u.urun}${campLabels}`;
        }).join('<br>')}</div>
        ${adminNotes}
      </div>
      ${btns.length ? `<div class="proposal-action-bar">${btns.join('')}</div>` : ''}
    </div>`;
  } catch(e) {
    console.error('_renderSingleProp error:', e, p);
    return `<div class="proposal-card" style="padding:10px;color:#dc2626">⚠️ ${p.custName||'?'} — render hatası: ${e.message}</div>`;
  }
}

async function updatePropStatus(id, durum, extraFields = {}) {
  if (window._renderProposalsPaused) {
    // Toplu işlem sırasında render bastırılır — bulkUpdateStatus sonunda tek sefer render
    const idx2 = proposals.findIndex(p => p.id === id);
    if (idx2 === -1) return;
    // Sadece state güncelle, render çağırma
  }
  const idx = proposals.findIndex(p => p.id === id);
  if (idx === -1) return;

  const mevcut = proposals[idx].durum;

  // ── 1. Durum Makinesi: geçersiz geçişleri engelle ──────────────────────
  if (!_propTransitionAllowed(mevcut, durum)) {
    console.warn(`Geçersiz durum geçişi: ${mevcut} → ${durum} (teklif: ${id})`);
    return;
  }

  // ── 2. Satış anında finalSnapshot — fiyatları dondur ───────────────────
  // Arşivdeki teklif her zaman o günkü fiyatları yansıtır.
  if (durum === 'satisDondu' && !proposals[idx].finalSnapshot) {
    proposals[idx].finalSnapshot = {
      ts:       new Date().toISOString(),
      urunler:  (proposals[idx].urunler || []).map(u => ({ ...u })),
      nakit:    proposals[idx].nakit,
      indirim:  proposals[idx].indirim,
      ekIndirim:proposals[idx].ekIndirim || 0,
      abakus:   proposals[idx].abakus ? { ...proposals[idx].abakus } : null,
      odeme:    proposals[idx].odeme   || null,
    };
  }

  proposals[idx].durum = durum;

  // ── 3. Arşiv tarihi ─────────────────────────────────────────────────────
  if (durum === 'iptal' || durum === 'satisDondu' || durum === 'sureDoldu') {
    proposals[idx].archivedAt = new Date().toISOString();
  } else {
    delete proposals[idx].archivedAt;
  }

  // ── 4. Ekstra alanları uygula (iptalNedeni vb.) ─────────────────────────
  Object.assign(proposals[idx], extraFields);

  localStorage.setItem('aygun_proposals', JSON.stringify(proposals));
  // Toplu işlem sırasında render bastırılır — bulkUpdateStatus sonunda tek sefer çağırır
  if (!window._renderProposalsPaused) {
    renderProposals();
    const adminList = document.getElementById('admin-proposals-list');
    if (adminList) renderProposals(adminList, true);
  }

  // Firebase'e yaz
  const fbFields = {
    durum,
    archivedAt: proposals[idx].archivedAt || null,
    ...extraFields,
  };
  if (proposals[idx].finalSnapshot) fbFields.finalSnapshot = proposals[idx].finalSnapshot;
  fbUpdateProp(proposals[idx].id, fbFields);
  if (durum === 'satisDondu') {
    incrementDailyStat('satis_sayisi', 1).catch(() => {});
  }
}

// ── Teklif: Satışa Döndü ─────────────────────────────────────────────────
// V11.35: yalnız işaret koymaz; teklifi sepete (güncel fiyatla) alır, ödeme seçimini ve "Satışı Onayla" ekranını
// (adres/telefon/teslimat) açar. Satış onaylanınca teklif otomatik "Satışa Döndü" olur.
async function propSatisDon(id) {
  haptic(20);
  const p = proposals.find(pr => pr.id === id);
  if (!p) return;
  if (!_propTransitionAllowed(p.durum, 'satisDondu')) {
    ayAlert('Bu teklif artık değiştirilemez.'); return;
  }
  if (!(await ayConfirm(`"${p.custName}" teklifi satışa dönüştürülsün mü?\n\nÜrünler güncel fiyatla sepete alınır; ödeme, adres ve teslimat bilgisi bir sonraki ekranda girilir.`))) return;
  const sepeteAlindi = await teklifSepeteEkle(id);   // sepet doluysa sorar; fiyat değişimini gösterir; teklifler penceresini kapatır
  if (!sepeteAlindi || !basket.length) return;
  window._satisTeklif = { id, custName: p.custName || '', phone: p.phone || '', ts: Date.now() };
  const fiyatDegisti = basket.some(i => i._fiyatDegisti);
  const cm = document.getElementById('cart-modal');
  if (cm) { cm.style.display = 'none'; cm.classList.remove('open'); }
  await openAbakus();
  // Fiyat değişmediyse teklifteki ödeme satırı otomatik seçilir ve doğrudan "Satışı Onayla" açılır
  let satirBulundu = false;
  if (!fiyatDegisti) {
    const hedef = p.abakus || { type: 'nakit' };
    const satir = [...document.querySelectorAll('[data-abrow]')].find(r => {
      try {
        const d = JSON.parse(r.dataset.abrow || '{}');
        if (hedef.type === 'nakit' || !p.abakus) return d.type === 'nakit';
        return d.type === hedef.type && d.label === hedef.label && d.zincir === hedef.zincir && Number(d.pesin || 0) === Number(hedef.pesin || 0);
      } catch (_e) { return false; }
    });
    if (satir) { selectAbakusRow(satir); satirBulundu = true; }
  }
  if (satirBulundu) { openAbakusAction('satis'); }
  else {
    const ct = document.getElementById('change-toast');
    if (ct) { ct.textContent = fiyatDegisti ? 'Fiyatlar değişti: ödeme yöntemini yeniden seçip "Satışı Onayla"ya basın' : 'Ödeme yöntemini seçip "Satışı Onayla"ya basın'; ct.classList.add('show'); setTimeout(() => ct.classList.remove('show'), 3500); }
  }
}

// ── V11.83: SATIŞ REVİZE (yönetici) — mevcut satış aynı satış no ile sepete geri açılır, abaküste yeniden hesaplanır, aynı kayıt güncellenir ──
const _satisToplamTL = f => { const o = (f && f.odeme) || {}; return Math.round(((o.tip || 'nakit') === 'nakit' ? Number(f && f.netNakit || o.toplam || 0) : Number(o.toplam || 0)) * 100) / 100; };
function _revizeBaslik() {   // V11.84: Teklif Taslağı başlığında hangi satışın revize edildiği görünür
  const h = document.querySelector('#cart-modal .modal-header h3'); if (!h) return;
  h.textContent = window._satisRevize ? '🛒 Teklif Taslağı · ' + window._satisRevize.saleNo + ' güncelleniyor' : '🛒 Teklif Taslağı';
}
async function satisRevizeSepet(saleNo) {
  let sale = sales.find(x => x.id === saleNo);
  try { const sn = await getDoc(doc(_db, 'sales', saleNo)); if (sn.exists()) sale = { ...sn.data(), id: saleNo }; } catch (_e) { /* yerel kopya */ }
  if (!sale || !Array.isArray(sale.urunler) || !sale.urunler.length) { await ayAlert('Satış kaydı veya ürünleri bulunamadı.'); return false; }
  if (!(await ayConfirm('Satış ' + saleNo + ' (' + (sale.custName || '') + ')\nMevcut tutar: ' + fmt(_satisToplamTL(sale.fiyat)) + '\n\nÜrünler müşteri bilgisiyle 🛒 Teklif Taslağı\'na alınır. Orada ürünü değiştirin / çıkarın, abaküste ödemeyi seçin, "Satışı Onayla" ile belgeyi güncelleyin.\nSatış no, seri ve teslim kayıtları KORUNUR.'))) return false;
  const ok = await teklifSepeteEkle(null, { id: saleNo, urunler: sale.urunler, custName: sale.custName });
  if (!ok || !basket.length) return false;
  window._satisRevize = { saleNo, ts: Date.now(), custName: sale.custName || '', phone: sale.custPhone || '', adres: sale.address || '', firma: sale.kurumsal ? (sale.firmaUnvan || '') : '', eskiToplam: _satisToplamTL(sale.fiyat) };
  try { if (window.Sevkiyat && window.Sevkiyat.kapat) window.Sevkiyat.kapat(); } catch (_e) { /* yoksay */ }
  _revizeBaslik();   // Teklif Taslağı zaten açık (teklifSepeteEkle açtı)
  return true;
}
async function _satisRevizeKaydet(c) {
  const R = window._satisRevize;
  if (!R || Date.now() - R.ts > 2 * 3600 * 1000) { window._satisRevize = null; await ayAlert('Revize oturumu zaman aşımına uğradı. Satışı sevkiyat ekranından yeniden açın.'); return; }
  let eskiSale = sales.find(x => x.id === R.saleNo);
  try { const sn = await getDoc(doc(_db, 'sales', R.saleNo)); if (sn.exists()) eskiSale = { ...sn.data(), id: R.saleNo }; } catch (_e) { /* yerel kopya */ }
  if (!eskiSale) { await ayAlert('Satış kaydı bulunamadı.'); return; }
  const fiyat = fiyatBlokOlustur(basket, abakusSelection, { ek: _abOdemeEk(abakusSelection), netNakit: c.nakitTahsilat, toplamIndirim: c.toplamIndirim, ekIndirim: c._ekIndirimF, pazarlikNotu: c._pazarlikNotuF, odemeMetni: c.odText, dis: c._dh });
  const eskiT = _satisToplamTL(eskiSale.fiyat), yeniT = _satisToplamTL(fiyat), fark = Math.round((yeniT - eskiT) * 100) / 100;
  if (!isAdmin() && Math.abs(fark) > 0.5) { await ayAlert('Bu işlem satış tutarını değiştiriyor (' + fmt(eskiT) + ' → ' + fmt(yeniT) + ').\nFiyat değişimini yalnız yönetici yapabilir; yöneticiye bildirin. Fiyat aynı kalacak şekilde düzenleyin ya da taslağı boşaltıp vazgeçin.'); return; }
  if (!(await ayConfirm('Satış ' + R.saleNo + ' güncellensin mi?\n\nEski tutar: ' + fmt(eskiT) + '\nYeni tutar: ' + fmt(yeniT) + ' (' + (fark >= 0 ? '+' : '−') + fmt(Math.abs(fark)) + ')\nÜrün sayısı: ' + (eskiSale.urunler || []).length + ' → ' + basket.length + '\n\nSatış no aynı kalır; seri ve teslim kayıtları korunur.'))) return;
  const rev = Date.now();
  const svkOk = window.Sevkiyat && window.Sevkiyat.satisRevize ? await window.Sevkiyat.satisRevize(R.saleNo, { urunler: basket.map(i => ({ ...i })), fiyat, method: c.odText, rev, eskiToplam: eskiT, yeniToplam: yeniT }) : true;
  if (!svkOk) return;   // sevkiyat reddetti (teslim edilmiş ürün vb.) — uyarı zaten gösterildi, sepet korunur
  const kayit = { ...eskiSale, urunler: basket.map(i => ({ ...i })), fiyat, method: c.odText, nakit: c.tahsilat, indirim: discountAmount, fiyatRev: rev,
    revizeler: [...(eskiSale.revizeler || []), { t: new Date(rev).toISOString(), u: currentUser?.Email || '-', eski: eskiT, yeni: yeniT }].slice(-20) };
  try { const _pd = window.Prim && window.Prim.damga ? window.Prim.damga(kayit) : null; if (_pd) kayit.prim = _pd; } catch (_e) { /* V12: damga yenilenemezse eskisi kalır */ }
  sales = sales.map(x => x.id === R.saleNo ? kayit : x);
  try { localStorage.setItem('aygun_sales', JSON.stringify(sales)); } catch (_e) { /* yoksay */ }
  try { const _m = JSON.parse(localStorage.getItem('aygun_salepdf') || '{}'); delete _m[R.saleNo]; localStorage.setItem('aygun_salepdf', JSON.stringify(_m)); } catch (_e) { /* yoksay */ }
  _obEkle(R.saleNo, { sale: JSON.parse(JSON.stringify(_fbSerialize(kayit))), svk: null, gk: null });
  const soz = fbSaveSale(kayit);
  // WhatsApp belge kuyruğu: henüz gönderilmediyse yeni PDF verisiyle güncelle; gönderilmişse yöneticiye bildir
  let kuyruk = 'yok';
  try {
    const kref = doc(_db, 'gonderimKuyrugu', R.saleNo), ks = await getDoc(kref);
    if (ks.exists()) {
      if (ks.data().durum === 'bekliyor') { const eski = ks.data().pdf || {}, yp = _pdfVeriSatistan(kayit); await updateDoc(kref, { pdf: JSON.parse(JSON.stringify({ ...eski, ...yp, teslimat: eski.teslimat || yp.teslimat, izin: eski.izin || yp.izin, not: eski.not || '' })) }); kuyruk = 'guncellendi'; }
      else kuyruk = 'gonderilmis';
    }
  } catch (e) { kuyruk = 'hata'; console.warn('revize kuyruk:', e && e.message); }
  const ack = await _obOnayBekle(R.saleNo, soz);
  window._satisRevize = null; _revizeBaslik();
  await clearBasket(true, 'satis', 'Satış Revize');
  closeWaModal(); closeAbakus();
  const _cm = document.getElementById('cart-modal'); if (_cm) { _cm.style.display = 'none'; _cm.classList.remove('open'); }
  _clearAksiyonForm();
  if (window.Sevkiyat && window.Sevkiyat.detayAc) { try { Promise.resolve(window.Sevkiyat.detayAc(R.saleNo)).catch(() => {}); } catch (_e) { /* yoksay */ } }
  let msg = 'Satış ' + R.saleNo + ' güncellendi: ' + fmt(eskiT) + ' → ' + fmt(yeniT) + '.';
  if (kuyruk === 'gonderilmis') msg += '\n\n⚠️ Müşteriye ESKİ satış belgesi daha önce gönderilmiş. Güncel belgeyi sevkiyat → "Satış sözleşmesi (PDF)" ile üretip elle gönderin.';
  else if (kuyruk === 'guncellendi') msg += '\n\nWhatsApp kuyruğundaki belge yeni tutarla güncellendi.';
  if (!ack.ok) msg += '\n\n⚠️ Satış kaydı sunucuya henüz ulaşmadı (' + ack.kod + '). Üstteki kırmızı şeritten "Şimdi dene"ye basın.';
  await ayAlert(msg);
}

// Satışı Onayla ekranından sepete / ödeme seçimine geri dön (fiyat değiştiyse düzeltmek için)
function satisGeriDon() {
  haptic(14);
  closeWaModal();
  const cm = document.getElementById('cart-modal');
  if (cm) { cm.style.display = 'flex'; cm.classList.add('open'); }
}

// ── Teklif: İptal — zorunlu neden seçimi ────────────────────────────────
const _IPTAL_NEDENLER = [
  'Fiyat Pahalı',
  'Taksit Uygun Değil',
  'Sadece Bilgi Aldı',
  'Düşünmek İstiyor',
  'Rakip Daha Ucuz',
  'Ürün/Stok Yok',
  'Teklif güncellendi',
];

async function propIptalEt(id) {
  haptic(16);
  const p = proposals.find(pr => pr.id === id);
  if (!p) return;
  if (!_propTransitionAllowed(p.durum, 'iptal')) {
    ayAlert('Bu teklif artık değiştirilemez.'); return;
  }

  // İptal nedeni seçim modalı
  const neden = await _iptalNedenSec(p.custName);
  if (!neden) return; // kullanıcı vazgeçti

  await updatePropStatus(id, 'iptal', { iptalNedeni: neden, iptalTs: new Date().toISOString() });
}

async function _iptalNedenSec(custName) {
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9999;display:flex;align-items:flex-end;justify-content:center';

    const btns = _IPTAL_NEDENLER.map((n, i) =>
      `<button data-idx="${i}" style="display:block;width:100%;text-align:left;padding:12px 16px;`
      + `background:none;border:none;border-bottom:1px solid var(--border);font-family:inherit;`
      + `font-size:.85rem;color:var(--text-1);cursor:pointer" class="_iptal-neden-btn">${n}</button>`
    ).join('');

    overlay.innerHTML = `
      <div style="background:var(--surface);border-radius:16px 16px 0 0;width:100%;max-width:540px;
        padding-bottom:env(safe-area-inset-bottom,0px);max-height:80vh;overflow-y:auto">
        <div style="padding:16px;border-bottom:1px solid var(--border)">
          <div style="font-weight:700;font-size:.92rem">İptal Nedeni</div>
          <div style="font-size:.74rem;color:var(--text-2);margin-top:3px">${custName} — lütfen bir neden seçin</div>
        </div>
        ${btns}
        <button id="_iptal-vazgec" style="display:block;width:100%;padding:14px;background:none;border:none;
          font-family:inherit;font-size:.82rem;color:var(--text-3);cursor:pointer">Vazgeç</button>
      </div>`;

    overlay.querySelectorAll('._iptal-neden-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.idx);
        overlay.remove();
        resolve(_IPTAL_NEDENLER[idx]);
      });
    });
    overlay.querySelector('#_iptal-vazgec').addEventListener('click', () => {
      overlay.remove(); resolve(null);
    });
    overlay.addEventListener('click', e => { if (e.target === overlay) { overlay.remove(); resolve(null); } });
    document.body.appendChild(overlay);
  });
}
function _getSelectedPropIds() {
  return [...document.querySelectorAll('.prop-checkbox:checked')].map(cb => cb.dataset.id);
}

function _updateBulkBar() {
  const ids = _getSelectedPropIds();
  const bar  = document.getElementById('prop-bulk-bar');
  const cnt  = document.getElementById('prop-bulk-count');
  if (!bar) return;
  if (ids.length > 0) {
    bar.style.display = 'flex';
    if (cnt) cnt.textContent = ids.length + ' seçili';
  } else {
    bar.style.display = 'none';
  }
}

function clearBulkSelection() {
  document.querySelectorAll('.prop-checkbox').forEach(cb => cb.checked = false);
  _updateBulkBar();
}

// Modül 1: Toplu durum güncelleme
async function bulkUpdateStatus(newStatus) {
  const ids = _getSelectedPropIds();
  if (!ids.length) return;
  const label = newStatus === 'satisDondu' ? 'Satışa Döndü' : 'İptal';
  if (!(await ayConfirm(`${ids.length} teklif "${label}" olarak işaretlensin mi?`))) return;
  // renderProposals'ı batch sonrası tek seferlik çağır
  window._renderProposalsPaused = true;
  ids.forEach(id => updatePropStatus(id, newStatus));
  window._renderProposalsPaused = false;
  renderProposals();
  clearBulkSelection();
  haptic(22);
}

// Modül 2: Toplu PDF — seçilen teklifleri tek pencerede aç
function bulkPrintProposals() {
  const ids = _getSelectedPropIds();
  if (!ids.length) { ayAlert('Önce teklif seçin.'); return; }
  const selected = ids.map(id => proposals.find(p => p.id === id)).filter(Boolean);
  if (!selected.length) return;
  haptic(16);

  // Her teklif için PDF HTML'i oluştur, tek pencerede birleştir
  let combinedHTML = `<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8">
    <title>Toplu Teklif PDF</title>
    <style>
      body { font-family: -apple-system, sans-serif; padding: 20px; }
      .page-break { page-break-after: always; border-top: 2px dashed #e2e8f0; margin: 32px 0; padding-top: 16px; }
      @media print { .page-break { page-break-after: always; } }
    </style>
  </head><body>`;

  selected.forEach((p, i) => {
    const ab = p.abakus;
    const urunler = p.urunler || [];
    const toplamNakit = urunler.reduce((s,u) => s + Number(u.nakit||u.fiyat||0), 0);
    const toplamItemDisc = urunler.reduce((s,u) => s + Number(u.itemDisc||0), 0);
    const indirimTip = p.indirimTip || 'TRY';
    const indirimMiktar = Number(p.indirim || 0);
    const altIndirim = indirimTip === 'TRY' ? indirimMiktar : (toplamNakit - toplamItemDisc) * indirimMiktar / 100;
    const toplamIndirim = toplamItemDisc + altIndirim;
    const ekIndirim = Number(p.ekIndirim || 0);
    let odemeTipi = 'nakit', kartAdi = '', taksitSayisi = 0, aylikTaksit = 0;
    // ✅ nakitNet = ham fiyat - satır indirimleri - alt indirim - pazarlık
    const nakitNetHesap = toplamNakit - toplamItemDisc - altIndirim - ekIndirim;
    let toplamOdeme = nakitNetHesap;
    if (ab) {
      const _o = odemeOzeti(ab, nakitNetHesap);
      toplamOdeme = _o.toplam; odemeTipi = _o.tip;
      if (_o.tip === 'proje') { kartAdi = _o.projeLabel; taksitSayisi = 0; aylikTaksit = 0; }
      else { kartAdi = _o.kartAdi; taksitSayisi = _o.taksit; aylikTaksit = _o.aylik; }
    }
    const _topluProjeItems = (urunler||[]).filter(u => u._projeNakit !== undefined && u._projeGrup);
    const _topluProjeLabel = _topluProjeItems.length > 0
      ? [...new Set(_topluProjeItems.map(u => (u._projeGrup||'Proje').replace(/\s+[\d.,[\]\s]+.*$/, '').trim()))].join(' · ')
      : '';
    const pdfData = {
      belgeNo:      (p.id||'').slice(-8).toUpperCase(),
      tarih:        new Date(p.ts||Date.now()).toLocaleDateString('tr-TR'),
      musteriIsim:  p.custName || '—',
      telefon:      p.phone || '—',
      satici:       _saticiAdi(p.user, p.userAd),
      not:          p.not || '',
      odemeTipi, kartAdi, taksitSayisi, aylikTaksit, ...pdfPesin(ab, p.odemeEk),
      toplamOdeme, toplamIndirim, ekIndirim,
      pazarlikNotu: p.pazarlikNotu || '',
      projeLabel:   _topluProjeLabel,
      sureBitis:    p.sureBitis || '',
      urunler
    };
    combinedHTML += (i > 0 ? '<div class="page-break"></div>' : '');
    // buildPremiumPDF'in body kısmını al
    const fullHtml = buildPremiumPDF('TEKLİF FORMU', pdfData);
    // <body>...</body> arasını çıkar
    const bodyMatch = fullHtml.match(/<body[^>]*>([\s\S]*)<\/body>/);
    combinedHTML += bodyMatch ? bodyMatch[1].replace(/<script[\s\S]*?<\/script>/gi, '') : `<p>${p.custName}</p>`;
  });

  combinedHTML += `<script>window.addEventListener('load',()=>setTimeout(()=>window.print(),400));<\/script></body></html>`;
  const win = window.open('', '_blank', 'width=820,height=960,scrollbars=yes');
  if (!win) { ayAlert('Popup engellendi, tarayıcı izin verin.'); return; }
  win.document.write(combinedHTML);
  win.document.close();
}

// Modül 3: Teklif birleştirme — aynı müşterinin seçili tekliflerini tek sözleşmede topla
async function mergeProposals() {
  const ids = _getSelectedPropIds();
  if (ids.length < 2) { ayAlert('Birleştirmek için en az 2 teklif seçin.'); return; }
  const selected = ids.map(id => proposals.find(p => p.id === id)).filter(Boolean);

  // Müşteri tutarlılık kontrolü
  const names = [...new Set(selected.map(p => (p.custName||'').toLowerCase().trim()))];
  if (names.length > 1) {
    if (!(await ayConfirm(`Farklı müşterilere ait teklifler seçildi (${names.join(', ')}). Yine de birleştir?`))) return;
  }

  // Tüm ürünleri ve toplamları birleştir
  const allUrunler = selected.flatMap(p => p.urunler || []);
  const toplamNakit = allUrunler.reduce((s,u) => s + Number(u.nakit||u.fiyat||0), 0);
  const toplamItemDisc = allUrunler.reduce((s,u) => s + Number(u.itemDisc||0), 0);
  const toplamOdeme = toplamNakit - toplamItemDisc;
  const rep = selected[0];

  const pdfData = {
    belgeNo:      'BIRLESTIRME-' + Date.now().toString(36).toUpperCase().slice(-6),
    tarih:        new Date().toLocaleDateString('tr-TR'),
    musteriIsim:  rep.custName || '—',
    telefon:      rep.phone || '—',
    satici:       _saticiAdi(rep.user, rep.userAd),
    not:          `Birleştirilen teklifler: ${selected.map(p=>'#'+(p.id||'').slice(-6)).join(', ')}`,
    odemeTipi:    'nakit',
    kartAdi: '', taksitSayisi: 0, aylikTaksit: 0,
    toplamOdeme,
    toplamIndirim: toplamItemDisc,
    ekIndirim: 0,
    pazarlikNotu: '',
    urunler: allUrunler
  };

  haptic(20);
  const html = buildPremiumPDF('BİRLEŞİK TEKLİF', pdfData);
  _openPdfWindow(html);
}

async function deleteProp(id) {
  if(!isAdmin()) return;
  if(!(await ayDanger('Bu teklif kalıcı olarak silinsin mi?'))) return;
  haptic(30);
  const idx = proposals.findIndex(p=>p.id===id);
  if(idx===-1) return;
  proposals.splice(idx, 1);
  localStorage.setItem('aygun_proposals', JSON.stringify(proposals));
  renderProposals();
  const adminList=document.getElementById('admin-proposals-list');
  if(adminList) renderProposals(adminList, true);
  // Firestore'dan kalıcı sil
  try {
    await deleteDoc(doc(_db, 'proposals', id));
  } catch(e) { console.warn('FB delete:', e); }
  updateProposalBadge();
}

// ─── TEKLİFE NOT EKLE (sadece admin) ────────────────────────────
async function openPropNote(id) {
  haptic(14);
  const p = proposals.find(pr=>pr.id===id); if(!p) return;

  // Timeline modal — mevcut notlar + yeni not girişi
  const _notes = (p.adminNot||[]);
  const _notesHTML = _notes.length
    ? _notes.map(n=>`<div style="display:flex;gap:8px;margin-bottom:10px">
        <div style="width:7px;height:7px;background:var(--red);border-radius:50%;margin-top:5px;flex-shrink:0"></div>
        <div style="flex:1">
          <div style="display:flex;gap:6px;align-items:baseline;flex-wrap:wrap">
            <span style="font-size:.70rem;font-weight:700;color:var(--red)">${n.who.split('@')[0]}</span>
            <span style="font-size:.60rem;color:var(--text-3)">${fmtDate(n.ts)}</span>
          </div>
          <div style="font-size:.74rem;color:var(--text-1);margin-top:2px;line-height:1.45">${n.text}</div>
        </div>
      </div>`).join('')
    : '<div style="font-size:.72rem;color:var(--text-3);text-align:center;padding:12px 0">Henüz not yok</div>';

  const _gecmisMetni = _notes.length
    ? '─── Geçmiş ───\n' + _notes.map(n => n.who.split('@')[0] + ' (' + fmtDate(n.ts) + '): ' + n.text).join('\n') + '\n\n'
    : '';
  const text = await ayPrompt('📋 ' + p.custName + ' — Notlar\n\n' + _gecmisMetni + 'Yeni not:', '');
  if(!text || !text.trim()) return;
  const idx = proposals.findIndex(pr=>pr.id===id);
  if(idx===-1) return;
  if(!proposals[idx].adminNot) proposals[idx].adminNot = [];
  const newNote = {
    ts: new Date().toISOString(),
    who: currentUser?.Email||'?',
    text: text.trim()
  };
  proposals[idx].adminNot.unshift(newNote);
  localStorage.setItem('aygun_proposals', JSON.stringify(proposals));
  renderProposals();
  const adminList=document.getElementById('admin-proposals-list');
  if(adminList) renderProposals(adminList, true);
  fbUpdateProp(proposals[idx].id, { adminNot: proposals[idx].adminNot });
  _showNoteToast(p.custName, text.trim());
}
// Sözleşme kaydedilince aynı müşterinin bekleyen tekliflerini otomatik kapat
function _syncSatisTeklif(custName, phone) {
  try {
    const _name  = (custName||'').toLowerCase().trim();
    const _phone = (phone||'').replace(/\D/g,'');

    // Sepetteki ürün adları kümesi — eşleşme için
    const _sepetUrunler = new Set(basket.map(i => (i.urun||'').toLowerCase().trim()));

    // abakusSelection'daki ödeme yöntemi (kart adı + taksit)
    const _abKart    = abakusSelection ? (abakusSelection.kart||abakusSelection.label||'').toLowerCase() : 'nakit';
    const _abTaksit  = abakusSelection ? (abakusSelection.taksit||1) : 0;

    const matched = proposals.filter(p => {
      if (p.durum !== 'bekliyor') return false;

      // 1. Telefon veya isim eşleşmesi zorunlu
      const pPhone = (p.phone||'').replace(/\D/g,'');
      const pName  = (p.custName||'').toLowerCase().trim();
      const phoneMatch = _phone && _phone.length > 6 && pPhone === _phone;
      const nameMatch  = _name.length > 2 && pName === _name;
      if (!phoneMatch && !nameMatch) return false;

      // 2. Ürün örtüşmesi — teklifin ürünlerinden en az biri sepette olmalı
      const pUrunler = (p.urunler||[]).map(u => (u.urun||'').toLowerCase().trim());
      const urunEslesti = pUrunler.some(u => _sepetUrunler.has(u));
      if (!urunEslesti) return false;

      // 3. Ödeme eşleşmesi opsiyonel — kart+taksit aynıysa öncelikli, yoksa sadece isim/telefon+ürün yeterli
      const pAb     = p.abakus;
      const pKart   = pAb ? (pAb.kart||pAb.label||'').toLowerCase() : 'nakit';
      const pTaksit = pAb ? (pAb.taksit||1) : 0;
      const odemeEslesti = pKart === _abKart && pTaksit === _abTaksit;

      // Ödeme eşleşmesi varsa kesin eşleşme; yoksa isim/telefon+ürün yeterli
      return odemeEslesti || true; // gevşetildi: isim+ürün yeterli
    });

    matched.forEach(p => {
      updatePropStatus(p.id, 'satisDondu');
      console.log('🔗 Teklif kapatıldı (ürün+ödeme eşleşti):', p.id, p.custName, p.odeme);
    });

    if (matched.length > 0) {
      const _ct = document.getElementById('change-toast');
      if (_ct) {
        _ct.textContent = '✅ ' + matched.length + ' teklif "Satışa Döndü" olarak güncellendi';
        _ct.classList.add('show');
        setTimeout(() => _ct.classList.remove('show'), 2800);
      }
    }
  } catch(e) { console.warn('_syncSatisTeklif:', e); }
}

function _showNoteToast(custName, noteText) {
  let toast = document.getElementById('note-toast');
  if(!toast) {
    toast = document.createElement('div');
    toast.id = 'note-toast';
    toast.style.cssText = [
      'position:fixed','top:70px','left:50%','transform:translateX(-50%) translateY(-20px)',
      'background:#1e293b','color:#fff','padding:10px 16px','border-radius:10px',
      'font-size:.76rem','font-weight:600','z-index:9999','box-shadow:0 4px 20px rgba(0,0,0,.25)',
      'opacity:0','transition:all .25s','max-width:300px','text-align:center',
      'border-left:3px solid #22c55e','pointer-events:none'
    ].join(';');
    document.body.appendChild(toast);
  }
  toast.innerHTML = '📌 <strong>Yeni not eklendi:</strong> <span style="opacity:.9">' + custName + '</span><br><span style="opacity:.7;font-size:.68rem">' + noteText.slice(0,60) + (noteText.length>60?'…':'') + '</span>';
  requestAnimationFrame(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateX(-50%) translateY(0)';
  });
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(-50%) translateY(-20px)';
  }, 3500);
}
// ─── PDF TEKLİF ─────────────────────────────────────────────────
async function printTeklif(id) {
  const p = proposals.find(pr => pr.id === id);
  if (!p) {
    await ayAlert('Teklif bulunamadı');
    return;
  }
  haptic(16);
  try {
    _doPrintTeklif(p);
  } catch (e) {
    console.error('printTeklif hata:', e);
    await ayAlert('PDF oluşturulurken hata: ' + e.message);
  }
}
// ═══════════════════════════════════════════════════════════════
// PREMIUM PDF ŞABLON MOTORU — SIFIR BİLGİ PRENSİBİ
// Taksitli işlemlerde nakit fiyat asla gösterilmez.
// Fiyatlar vade farkı yedirilmiş şekilde otomatik dağıtılır.
// ═══════════════════════════════════════════════════════════════
function buildPremiumPDF(docType, data) {
  const isTeklif  = docType === 'TEKLİF FORMU';
  // KVKK: satış belgelerinde kişisel veriler maskelenir (ad, telefon, T.C./vergi no, adres); teklif müşterinin kendisine gittiği için açık kalır
  const kvkk = /SATIŞ/.test(docType);
  const BY = x => kvkk ? String(x ?? '').toLocaleUpperCase('tr-TR') : String(x ?? '');   // V11.59: satış belgesinde (teklif formu aynen kalır) tüketici bilgileri (ad, adres, firma, vergi dairesi) büyük harf
  const mAd = x => BY(kvkk ? kvkkAd(x) : x), mTel = x => kvkk ? kvkkTel(x) : x, mKim = x => kvkk ? kvkkKimlik(x) : x, mAdr = x => BY(kvkk ? kvkkAdres(x) : x);
  const kurumsalBelge = kvkk && data.kurumsal === true;
  const tarih     = data.tarih || new Date().toLocaleDateString('tr-TR');
  const isNakit   = data.odemeTipi === 'nakit';
  const isProje   = data.odemeTipi === 'proje';   // ❖ Proje fiyatı
  const isTaksit  = data.odemeTipi === 'taksit';
  // tek_cekim de "nakit gibi" gösterilir, komisyon satırı olmadan

  // ── LOGO ──────────────────────────────────────────────────────
  const originUrl = window.location.origin + window.location.pathname.replace(/[^\/]*$/, '');
  const logoUrl   = originUrl + 'logo.png';
  const logoHTML  = `<img src="${logoUrl}" alt="Aygün AVM"
    style="max-height:52px;width:auto;display:block;"
    onerror="this.outerHTML='<div style=\\'font-size:1.5rem;font-weight:900;color:#D01F2E;\\'>aygün<span style=\\'font-weight:400;color:#475569;\\'> AVM</span></div>'">`;

  // ── TEMEL HESAPLAR ─────────────────────────────────────────────
  const urunler      = data.urunler || [];
  const toplamOdeme  = Number(data.toplamOdeme  || 0);
  const aylikTaksit  = Number(data.aylikTaksit  || 0);
  const taksitSayisi = Number(data.taksitSayisi || 1);
  const kartAdi      = data.kartAdi || 'Kart';

  // Ürün bazlı efektif nakit (❖ proje varsa _projeNakit öncelikli)
  const urunNakitler = urunler.map(u =>
    u._projeNakit !== undefined
      ? Math.max(0, Number(u._projeNakit))
      : Math.max(0, Number(u.nakit || u.fiyat || 0) - Number(u.itemDisc || 0))
  );
  const nakitToplam = urunNakitler.reduce((s,v) => s+v, 0) || toplamOdeme || 1;

  const _disListePdf = Array.isArray(data.dis) ? data.dis : [], _disVarPdf = _disListePdf.length > 0;   // V11.69
  const _disUrun = urunler.map(u => u._projeNakit !== undefined && !!u._projeGrup && _disVarPdf);
  const _magIdx = urunler.map((_, i) => i).filter(i => !_disUrun[i]);
  // V11.79: elle 3P hedef ürünü = mağaza payı en büyük ürün (kopyala metniyle aynı kural)
  const _elleTop = _disListePdf.filter(d => d.tur !== 'proje').reduce((a, d) => a + Math.round(Number(d.tutar) || 0), 0);
  let _elleHedef = -1; _magIdx.forEach(j => { if (_elleHedef < 0 || urunNakitler[j] > urunNakitler[_elleHedef]) _elleHedef = j; });
  // Her ürünün PDF fiyatı — nakit: kendi değeri, kartlı: oransal dağılım
  const urunFaturaFiyatlari = urunler.map((u, idx) => {
    // Nakit ve ❖ Proje: oransal dağılım yok, her ürünün kendi efektif fiyatı
    if (isProje || (isNakit && !(Number(data.ekIndirim) !== 0))) return urunNakitler[idx];   // V11.81: anlaşılan tutar (indirim/artış) varsa nakitte de toplam, nakit fiyatlar oranında satırlara dağılır
    if (_disVarPdf) {   // V11.69: ❖ ürün kendi (firma) fiyatında; kart/taksit toplamı yalnız mağaza ürünlerine dağılır
      if (_disUrun[idx]) return urunNakitler[idx];
      const mi = _magIdx.indexOf(idx), mt = _magIdx.reduce((s, j) => s + urunNakitler[j], 0) || 1;
      const _pay = mi === _magIdx.length - 1
        ? Math.max(0, toplamOdeme - _magIdx.slice(0, -1).reduce((s, j) => s + Math.round(toplamOdeme * (urunNakitler[j] / mt)), 0))
        : Math.round(toplamOdeme * (urunNakitler[idx] / mt));
      return _pay + (idx === _elleHedef ? _elleTop : 0);   // V11.79: elle 3P tutarı mağaza ürününün fiyatına eklenir (toplam ödeme + elle 3P)
    }
    // Tek çekim ve taksit: toplamOdeme (komisyon dahil) oransal dağıtılır
    const pay = urunNakitler[idx] / nakitToplam;
    return idx === urunler.length - 1
      ? Math.max(0, toplamOdeme - urunler.slice(0,-1).reduce((s,_,j) => s + Math.round(toplamOdeme*(urunNakitler[j]/nakitToplam)), 0))
      : Math.round(toplamOdeme * pay);
  });

  // ── ÜRÜN SATIRLARI ─────────────────────────────────────────────
  let urunlerHTML = '';
  urunler.forEach((u, i) => {
    // Ürün adı ve marka
    let markaStr = '', urunAdi = u.urun || '—', kampanyaStr = '';
    // Rev 11.3: ürün gamı — sepet satırında kayıtlı (u.gam), eski kayıtlarda ürün listesinden (kod metin olarak karşılaştırılır)
    const gamStr = String(u.gam || (() => {
      const lst = window._cachedUrunler || allProducts || [];
      const pr = u.kod ? lst.find(x => String(x.Kod ?? x.kod ?? '') === String(u.kod)) : null;
      if (!pr) return '';
      const gk = Object.keys(pr).find(k => (k || '').toLowerCase().replace(/\s/g, '').includes('gam'));
      return gk ? pr[gk] : '';
    })() || '').trim();
    if (window.allProducts?.length && u.kod) {
      const op = window.allProducts.find(p => p.Kod === u.kod);
      if (op) {
        if (op.Marka && op.Marka !== '-') markaStr = op.Marka + ' ';
        urunAdi = op.Urun || op.urun || u.urun;
      }
    }

    // Kampanya etiketi — seçili pill'lerin etiketi
    const campPills = u.campPills || u.kampanyalar || [];
    const secilenCamp = Array.isArray(campPills)
      ? campPills.filter(c => c.sel && !c.pending).map(c => c.label || c.etiket || c.ad).filter(Boolean)
      : [];
    if (u._projeNakit !== undefined) {
      const _pdfItemLabel = u._projeGrup
        ? (u._projeGrup.replace(/\s+[\d.,[\]\s]+.*$/, '').trim() || '')
        : '';
      secilenCamp.unshift((_pdfItemLabel || 'Proje Fiyatı') + '❖');   // V11.90: ikon sonda
    }
    if (secilenCamp.length) kampanyaStr = secilenCamp.join(' · ');
    else if (u.kampanya) kampanyaStr = u.kampanya;

    const itemDisc   = u._projeNakit !== undefined ? 0 : Number(u.itemDisc || 0);
    const faturaFiyat = urunFaturaFiyatlari[i];
    const listefiyat  = faturaFiyat + itemDisc;

    let fiyatHTML = '';
    if (itemDisc > 0) {
      fiyatHTML = `
        <div style="text-decoration:line-through;color:#94a3b8;font-size:.78em;line-height:1.2">${fmt(listefiyat)}</div>
        <div style="font-weight:800;color:#15803d;font-size:1em">${fmt(faturaFiyat)}</div>`;
    } else {
      fiyatHTML = `<div style="font-weight:800;color:#0f172a;font-size:1em">${fmt(faturaFiyat)}</div>`;
    }
    if (isTaksit && !isProje && taksitSayisi > 1 && !(Number(data.pesin) > 0)) {
      // Birim taksit: aşağı yuvarla (Math.floor) — taksit×aylık ≤ birimFiyat garantisi
      // yuvarlaKademe yukarı yuvarlayıp taksit×aylık > fiyat gösterirse müşteri şaşırır
      const aylikHam = faturaFiyat / taksitSayisi;
      // Kademe: 50 altı → 1'e, 50-500 arası → 50'ye, 500+ → 100'e yuvarla (aşağı)
      let aylik;
      if (aylikHam < 50)        aylik = Math.floor(aylikHam);
      else if (aylikHam < 500)  aylik = Math.floor(aylikHam / 50) * 50;
      else                       aylik = Math.floor(aylikHam / 100) * 100;
      fiyatHTML += `<div style="font-size:.72em;color:#7c3aed;margin-top:2px">${taksitSayisi}×${fmt(aylik)}</div>`;
    }

    const zebra = i % 2 === 0 ? '#ffffff' : '#f8fafd';
    urunlerHTML += `
      <tr style="background:${zebra}">
        <td style="padding:12px 8px;text-align:center;color:#94a3b8;font-weight:700;font-size:.82em;width:32px;border-bottom:1px solid #f1f5f9">${i+1}</td>
        <td style="padding:12px 12px;border-bottom:1px solid #f1f5f9">
          <div style="font-weight:600;color:#0f172a;font-size:.92em;line-height:1.35">${markaStr}${urunAdi}</div>
          <div style="font-size:.70em;color:#94a3b8;margin-top:3px"><span style="font-family:'DM Mono',monospace">${u.kod||''}</span>${gamStr && gamStr !== '-' ? ` <span style="color:#64748b;font-weight:600">· ${_esc(gamStr)}</span>` : ''}</div>
          ${kampanyaStr ? `<div style="font-size:.68em;color:#7c3aed;margin-top:3px;font-weight:600">🏷 ${kampanyaStr}</div>` : ''}
        </td>
        <td style="padding:12px 8px;text-align:center;color:#475569;font-size:.88em;width:36px;border-bottom:1px solid #f1f5f9">${u.adet||1}</td>
        <td style="padding:12px 14px;text-align:right;font-family:'DM Mono',monospace;white-space:nowrap;border-bottom:1px solid #f1f5f9">${fiyatHTML}</td>
      </tr>`;
  });

  // ── ÖDEME ÖZETİ (sadeleştirilmiş) ─────────────────────────────
  // Sadece: Liste Toplamı | Ödeme Şekli | (Taksit Sayısı) | Toplam Ödenecek
  // listeToplam = indirimsiz ham fiyat toplamı (üst satır için)
  const listeToplam = urunler.reduce((s,u) => s + Number(u.nakit||u.fiyat||0), 0);
  // indirimliToplam = urunNakitler toplamı (satır indirimleri düşülmüş)
  const indirimliToplam = urunNakitler.reduce((s,v) => s+v, 0);

  const projeLabel = data.projeLabel || (data.kartAdi && isProje ? data.kartAdi : '') || '';

  let odemeHTML = '';
  if (isProje) {
    // ❖ Proje: Liste Toplamı gösterilmez (nakit fiyatla uyuşmaz, müşteri yanıltılmasın)
    odemeHTML = `
      <tr><td class="rl">Ödeme Şekli</td><td class="rr"><span class="badge-nakit">❖ ${projeLabel}</span></td></tr>
      <tr class="grand-row"><td class="rl">Toplam Ödenecek</td><td class="rr total-amt">${fmtK(toplamOdeme)}</td></tr>`;
  } else if (isNakit && tahsilatTemiz(data.tahsilatlar).length) {
    // V11.88: Nakit / EFT / Teslimde tahsilat satırları — tutarın tamamı (komisyonsuz)
    odemeHTML = `
      ${_pdfTahSatirlari(data, _esc)}
      <tr class="grand-row"><td class="rl">Toplam Ödenecek</td><td class="rr total-amt">${fmtK(toplamOdeme)}</td></tr>`;
  } else if (Number(data.pesin) > 0 && isNakit) {
    // V11.64: Nakit/EFT karması: peşin + kalan (ikisi de komisyonsuz)
    const pesinV = Number(data.pesin), kalanV = Math.max(0, toplamOdeme - pesinV);
    const pLbl = data.pesinSekli === 'Teslimde' ? 'Teslimde Nakit' : 'Peşin (' + _esc(data.pesinSekli || 'Nakit') + ')';
    odemeHTML = `
      <tr><td class="rl">${pLbl}</td><td class="rr"><span class="badge-nakit">💵 ${fmt(pesinV)}</span></td></tr>
      <tr><td class="rl">Kalan Ödeme (${_esc(data.kalanSekil || 'Nakit')})</td><td class="rr"><span class="badge-nakit">💵 ${fmt(kalanV)}</span></td></tr>
      <tr class="grand-row"><td class="rl">Toplam Ödenecek</td><td class="rr total-amt">${fmtK(toplamOdeme)}</td></tr>`;
  } else if (Number(data.pesin) > 0 && !isNakit) {
    // Peşin + kart/kredi: müşteriye yalnızca "peşin" ve "kartla ödenecek" gösterilir; nakit eşdeğeri / vade farkı ASLA gösterilmez
    const pesinV = Number(data.pesin), kt = Number(data.kartTutar) || Math.max(0, toplamOdeme - pesinV);
    const pLbl = data.pesinSekli === 'Teslimde' ? 'Teslimde Nakit' : 'Peşin (' + _esc(data.pesinSekli || 'Nakit') + ')';
    const aylikP = taksitSayisi > 1 ? (aylikTaksit > 0 ? aylikTaksit : yuvarlaKademe(kt / taksitSayisi, 1)) : 0;
    odemeHTML = `
      ${_pdfTahSatirlari(data, _esc) || `<tr><td class="rl">${pLbl}</td><td class="rr"><span class="badge-nakit">💵 ${fmt(pesinV)}</span></td></tr>`}
      <tr><td class="rl">Kalan Ödeme</td><td class="rr"><span class="badge-${taksitSayisi > 1 ? 'taksit' : 'kart'}">💳 ${_esc(kartAdi)}${taksitSayisi > 1 ? '' : ' — Tek Çekim'}</span></td></tr>
      ${taksitSayisi > 1 ? `<tr><td class="rl">Taksit Sayısı</td><td class="rr"><strong>${taksitSayisi} Taksit</strong></td></tr>
      <tr style="background:#f5f3ff"><td class="rl" style="color:#7c3aed;font-weight:700">Aylık Taksit</td><td class="rr" style="color:#7c3aed;font-weight:900;font-size:1.1em">${fmt(aylikP)}</td></tr>` : ''}
      <tr><td class="rl">Kartla Ödenecek</td><td class="rr">${fmt(kt)}</td></tr>
      <tr class="grand-row"><td class="rl">Toplam Ödenecek</td><td class="rr total-amt">${fmtK(toplamOdeme)}</td></tr>`;
  } else if (isNakit) {
    const _satirIndStr = (listeToplam - indirimliToplam) > 0
      ? `<tr style="color:#15803d"><td class="rl">Satır İndirimleri</td><td class="rr" style="font-weight:700;color:#15803d">-${fmt(listeToplam - indirimliToplam)}</td></tr>` : '';
    odemeHTML = `
      ${kvkk ? '' : `<tr><td class="rl">Liste Toplamı</td><td class="rr">${fmt(listeToplam)}</td></tr>
      ${_satirIndStr}`}
      <tr><td class="rl">Ödeme Şekli</td><td class="rr"><span class="badge-nakit">💵 Nakit</span></td></tr>
      <tr class="grand-row"><td class="rl">Toplam Ödenecek</td><td class="rr total-amt">${fmtK(toplamOdeme)}</td></tr>`;
  } else if (data.odemeTipi === 'tek_cekim') {
    // Tek çekim: Liste Toplamı gösterilmez (vade farkı yok, müşteri yanıltılmasın)
    odemeHTML = `
      <tr><td class="rl">Ödeme Şekli</td><td class="rr"><span class="badge-kart">💳 ${kartAdi} — Tek Çekim</span></td></tr>
      <tr class="grand-row"><td class="rl">Toplam Ödenecek</td><td class="rr total-amt">${fmtK(toplamOdeme)}</td></tr>`;
  } else {
    // Taksit: Liste Toplamı gösterilmez (müşteri "vade farkı var" diye çekinmesin)
    const aylik = aylikTaksit > 0 ? aylikTaksit : yuvarlaKademe(toplamOdeme / taksitSayisi, 1);
    // Anlaşılan tutar kuruşlu olabilir (ör. 23.500 ÷ 6): toplam, aylık × taksitten değil gerçek toplamdan gösterilir
    const toplamKontrol = Math.abs(aylik * taksitSayisi - toplamOdeme) < taksitSayisi ? toplamOdeme : aylik * taksitSayisi;
    const _sonNot = sonTaksitNotu(aylik, toplamKontrol, taksitSayisi);
    odemeHTML = `
      <tr><td class="rl">Ödeme Şekli</td><td class="rr"><span class="badge-taksit">💳 ${kartAdi}</span></td></tr>
      <tr><td class="rl">Taksit Sayısı</td><td class="rr"><strong>${taksitSayisi} Taksit</strong></td></tr>
      <tr style="background:#f5f3ff"><td class="rl" style="color:#7c3aed;font-weight:700">Aylık Taksit</td><td class="rr" style="color:#7c3aed;font-weight:900;font-size:1.1em">${fmtK(aylik)}${_sonNot ? `<div style="font-size:.6em;font-weight:600">${_sonNot.trim()}</div>` : ''}</td></tr>
      <tr class="grand-row"><td class="rl">Toplam Ödenecek</td><td class="rr total-amt">${fmtK(toplamKontrol)}</td></tr>`;
  }

  // V11.69: dış ödeme — "Firmaya ödenecek" satırları + mağaza bloğu + genel toplam (nakit/kart/taksit hepsinde aynı)
  if (_disVarPdf) {
    const _magT = Number(data.magazaTutar != null ? data.magazaTutar : toplamOdeme) || 0;
    const _disRows = _disListePdf.map(d => `<tr><td class="rl">3P·${_esc(d.ad)}</td><td class="rr"><span class="badge-nakit">🏢 ${fmt(d.tutar)}</span></td></tr>`).join('');
    // V11.79: mağaza bölümü sade — Peşin + Kartlı Ödeme (kart + taksit tek satırda); Kalan/Taksit sayısı/Aylık/Kartla/Mağazaya satırları yok
    let _magRows = '';
    if (_magT > 0) {
      if (!isNakit && !isProje) {
        const _pv = Number(data.pesin) > 0 ? Number(data.pesin) : 0, _kt = _pv > 0 ? (Number(data.kartTutar) || Math.max(0, toplamOdeme - _pv)) : toplamOdeme;
        const _pLbl = data.pesinSekli === 'Teslimde' ? 'Teslimde Nakit' : 'Peşin (' + _esc(data.pesinSekli || 'Nakit') + ')';
        _magRows = (_pv > 0 ? (_pdfTahSatirlari(data, _esc) || `<tr><td class="rl">${_pLbl}</td><td class="rr"><span class="badge-nakit">💵 ${fmt(_pv)}</span></td></tr>`) : '')
          + (_kt > 0 ? `<tr><td class="rl">Kartlı Ödeme (💳 ${_esc(kartAdi)} ${taksitSayisi > 1 ? taksitSayisi + ' Taksit' : 'Tek Çekim'})</td><td class="rr">${fmt(_kt)}</td></tr>` : '');
      } else if (!isProje) {
        const _pv = Number(data.pesin) > 0 ? Number(data.pesin) : 0;
        _magRows = tahsilatTemiz(data.tahsilatlar).length ? _pdfTahSatirlari(data, _esc) : _pv > 0
          ? `<tr><td class="rl">${data.pesinSekli === 'Teslimde' ? 'Teslimde Nakit' : 'Peşin (' + _esc(data.pesinSekli || 'Nakit') + ')'}</td><td class="rr"><span class="badge-nakit">💵 ${fmt(_pv)}</span></td></tr><tr><td class="rl">Kalan Ödeme (${_esc(data.kalanSekil || 'Nakit')})</td><td class="rr"><span class="badge-nakit">💵 ${fmt(Math.max(0, toplamOdeme - _pv))}</span></td></tr>`
          : `<tr><td class="rl">Ödeme Şekli</td><td class="rr"><span class="badge-nakit">💵 Nakit</span></td></tr>`;
      }
    }
    odemeHTML = _disRows + _magRows + `<tr class="grand-row"><td class="rl">Toplam</td><td class="rr total-amt">${fmtK((Number(data.disToplam) || 0) + (_magT > 0 ? toplamOdeme : 0))}</td></tr>`;
  }

  // V11.58/59: "Size Sağlanan Avantajlar" (kampanya + indirim dökümü) belgede YER ALMAZ; yalnız net fiyat/ödeme yansır.
  const avantajHTML = '';

  // ── NOT & GEÇERLİLİK ──────────────────────────────────────────
  const sureBitis = data.sureBitis ? new Date(data.sureBitis).toLocaleDateString('tr-TR') : '';
  const notHtml   = data.not ? `
    <div style="background:#fffbeb;border-left:4px solid #f59e0b;border-radius:0 10px 10px 0;padding:10px 14px;margin:0 40px 16px">
      <div style="font-size:.62em;font-weight:700;color:#92400e;text-transform:uppercase;letter-spacing:.05em;margin-bottom:3px">Not</div>
      <div style="font-size:.85em;color:#78350f">${_esc(data.not)}</div>
    </div>` : '';

  // ── SATIŞ SÖZLEŞMESİ: "Taraflar" kartları (KVKK maskeli; ad, adres vb. baş harfleri görünür) ──
  const _tr = (et, v) => v ? `<div class="pt-row"><span>${_esc(BY(et))}</span><b>${_esc(BY(v))}</b></div>` : '';   // V11.60: satış belgesinde TARAFLAR tamamı büyük harf
  const _ayniAdres = !!data.faturaAdres && data.faturaAdres === data.musteriAdres;
  const _aliciSat = kurumsalBelge
    ? [_tr('Firma Ünvanı', BY(data.firmaUnvan)), _tr('Vergi Dairesi', BY(data.vergiDairesi)), _tr('Vergi No', mKim(data.musteriTc)), _tr('Yetkili', mAd(data.musteriIsim)), _tr('Telefon', mTel(data.telefon)),
       _tr(_ayniAdres ? 'Fatura / Teslimat Adresi' : 'Fatura Adresi', mAdr(data.faturaAdres || data.musteriAdres)), _ayniAdres ? '' : _tr('Teslimat Adresi', mAdr(data.musteriAdres))]
    : [_tr('Ad Soyad', mAd(data.musteriIsim)), _tr('Telefon', mTel(data.telefon)), _tr('T.C. / Pasaport No', mKim(data.musteriTc)), _tr('Adres', mAdr(data.musteriAdres))];
  const tarafHTML = `<div class="taraflar">
    <div class="taraf"><div class="taraf-bas">SATICI</div><div class="taraf-ad">${BY('Aygün AVM')}</div>${_tr('Ticaret Ünvanı', SATICI_BILGI.unvan)}${_tr('Adres', SATICI_BILGI.adres)}${_tr('Telefon', SATICI_BILGI.tel)}${_tr('Vergi Dairesi / No', SATICI_BILGI.vergi)}${_tr('Mersis No', SATICI_BILGI.mersis)}${_tr('Satış Danışmanı', kvkk ? kvkkSatici(data.satici) : data.satici)}${_tr('Belge Tarihi', tarih)}${_tr('Belge No', data.belgeNo)}</div>
    <div class="taraf"><div class="taraf-bas">ALICI · ${kurumsalBelge ? 'KURUMSAL FATURA' : 'BİREYSEL'}</div>${_aliciSat.join('')}</div>
  </div>`;

  // V11.52: satış belgesi (KVKK maskeli) → Satış ve Teslimat Bilgilendirme Belgesi düzeni
  if (kvkk) return _satisBelgesiHtml({ data, tarih, logoHTML, tarafHTML, urunlerHTML, notHtml, avantajHTML, odemeHTML, isTaksitBirim: isTaksit && !(Number(data.pesin) > 0), mAdr });

  // ── FULL HTML ──────────────────────────────────────────────────
  return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8">
<title>${docType} | Aygün AVM</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=DM+Mono:wght@400;500&display=swap');
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:'Inter',-apple-system,BlinkMacSystemFont,sans-serif;background:#e8ecf3;color:#0f172a;padding:28px;font-size:14px;line-height:1.5}
  .page{max-width:820px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.13)}

  /* HEADER: üst koyu bant + altta logo beyaz alanı */
  .hdr-top{background:linear-gradient(135deg,#0f172a 0%,#1e293b 70%,#0f2744 100%);padding:22px 40px 18px;display:flex;align-items:center;justify-content:flex-end}
  .hdr-meta{text-align:right}
  .doc-tip{font-size:.58rem;font-weight:800;color:rgba(255,255,255,.4);letter-spacing:.14em;text-transform:uppercase;margin-bottom:4px}
  .doc-no{font-size:1.45rem;font-weight:900;color:#fff;letter-spacing:-.02em;line-height:1}
  .doc-tarih{font-size:.72rem;color:rgba(255,255,255,.5);margin-top:4px}

  /* LOGO BANDI — beyaz zemin */
  .logo-band{background:#fff;padding:16px 40px;border-bottom:1px solid #e8ecf5;display:flex;align-items:center;justify-content:space-between;gap:16px}
  .logo-band .tagline{font-size:.72rem;color:#94a3b8;font-weight:500}

  /* GEÇERLİLİK CHIP */
  .validity-chip{display:inline-flex;align-items:center;gap:6px;background:#fef3c7;color:#92400e;border:1px solid #fde68a;border-radius:8px;padding:5px 11px;font-size:.75rem;font-weight:700}

  /* BİLGİ BANTI */
  .info-band{background:#f8fafd;border-bottom:1px solid #e8ecf5;padding:16px 40px;display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px}
  .info-item label{font-size:.58rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:.08em;display:block;margin-bottom:2px}
  .info-item span{font-size:.85rem;font-weight:600;color:#1e293b}

  /* BÖLÜM BAŞLIĞI */
  .sec-title{padding:16px 40px 8px;font-size:.60rem;font-weight:800;color:#64748b;text-transform:uppercase;letter-spacing:.1em;display:flex;align-items:center;gap:6px}

  /* TABLO */
  table{width:100%;border-collapse:collapse}
  thead th{background:#0f172a;color:rgba(255,255,255,.45);font-size:.58rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;padding:8px 12px;text-align:left}
  thead th:last-child{text-align:right;padding-right:14px}
  thead th:nth-child(3){text-align:center}
  tbody tr{transition:background .06s}

  /* ÖDEME */
  .odeme-wrap{padding:20px 40px 28px}
  .odeme-table{max-width:380px;margin-left:auto;border:1.5px solid #e2e8f0;border-radius:12px;overflow:hidden}
  .rl{padding:10px 14px;font-size:.83rem;color:#475569;border-bottom:1px solid #f1f5f9;white-space:nowrap}
  .rr{padding:10px 16px;font-size:.83rem;font-weight:600;color:#0f172a;text-align:right;border-bottom:1px solid #f1f5f9;font-family:'DM Mono',monospace;white-space:nowrap}
  .grand-row .rl,.grand-row .rr{border-bottom:none}
  .grand-row .rl{background:#0f172a;color:rgba(255,255,255,.65);font-weight:700;font-size:.88rem}
  .grand-row .rr{background:#0f172a}
  .total-amt{color:#D01F2E!important;font-size:1.15rem!important;font-weight:900!important}
  .badge-nakit{background:#dcfce7;color:#15803d;border-radius:6px;padding:2px 8px;font-size:.78em;font-weight:700}
  .badge-kart{background:#eff6ff;color:#1d4ed8;border-radius:6px;padding:2px 8px;font-size:.78em;font-weight:700}
  .badge-taksit{background:#f5f3ff;color:#7c3aed;border-radius:6px;padding:2px 8px;font-size:.78em;font-weight:700}

  /* KOŞULLAR */
  .kosullar{padding:0 40px 20px}
  .kosul-box{background:#f8fafd;border:1px solid #e8ecf5;border-radius:10px;padding:13px 16px}
  .kosul-box h4{font-size:.62rem;font-weight:800;color:#64748b;text-transform:uppercase;letter-spacing:.08em;margin-bottom:6px}
  .kosul-box p{font-size:.74rem;color:#64748b;line-height:1.6}

  /* FOOTER */
  .footer{background:#f8fafd;border-top:1px solid #e8ecf5;padding:14px 40px;display:flex;align-items:center;justify-content:space-between;gap:12px}
  .footer-note{font-size:.68rem;color:#94a3b8;line-height:1.45}
  .footer-brand{font-size:.82rem;font-weight:900;color:#D01F2E;white-space:nowrap}

  /* SATIŞ SÖZLEŞMESİ — Taraflar (V11.36d) */
  .hdr-top.prestij{border-bottom:3px solid #b8924a}
  .doc-tip-buyuk{font-size:.8rem!important;color:rgba(255,255,255,.78)!important;letter-spacing:.22em!important}
  .taraflar{display:grid;grid-template-columns:1fr 1.4fr;gap:14px;padding:18px 40px 4px}
  .taraf{border:1px solid #e2e8f0;border-top:3px solid #D01F2E;border-radius:10px;padding:12px 16px;background:#fff}
  .taraf-bas{font-size:.58rem;font-weight:800;letter-spacing:.14em;color:#94a3b8;margin-bottom:6px}
  .taraf-ad{font-size:1.05rem;font-weight:800;color:#0f172a;margin-bottom:6px;letter-spacing:-.01em}
  .pt-row{display:flex;justify-content:space-between;gap:12px;padding:4px 0;border-bottom:1px dotted #e2e8f0;font-size:.8rem}
  .pt-row:last-child{border-bottom:none}.pt-row span{color:#64748b;white-space:nowrap}.pt-row b{color:#1e293b;font-weight:600;text-align:right;word-break:break-word}
  .kvkk-not{margin:12px 40px 0;padding:7px 12px;border-left:3px solid #94a3b8;background:#f8fafd;font-size:.64rem;color:#64748b;border-radius:0 8px 8px 0}
  @media (max-width:640px){.taraflar{grid-template-columns:1fr}}

  /* YAZDIR */
  .print-btn{display:flex;justify-content:center;padding:16px 40px 22px}
  .print-btn button{padding:11px 30px;background:linear-gradient(135deg,#D01F2E,#b91c1c);color:#fff;border:none;border-radius:10px;font-size:.88rem;font-weight:700;cursor:pointer;font-family:inherit;box-shadow:0 4px 14px rgba(208,31,46,.3)}

  @media print{
    body{padding:0;background:#fff}
    .page{box-shadow:none;border-radius:0}
    .print-btn{display:none}
    .hdr-top,.logo-band,.info-band,thead th,.grand-row .rl,.grand-row .rr{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  }
</style>
</head>
<body>
<div class="page">

  <!-- ÜST KOYU BANT: sadece belge no/tarih -->
  <div class="hdr-top${kvkk ? ' prestij' : ''}">
    <div class="hdr-meta">
      <div class="doc-tip${kvkk ? ' doc-tip-buyuk' : ''}">${docType}</div>
      <div class="doc-no">#${data.belgeNo || '—'}</div>
      <div class="doc-tarih">📅 ${tarih}</div>
    </div>
  </div>

  <!-- LOGO BANDI: beyaz zemin, logo sol -->
  <div class="logo-band">
    <div>${logoHTML}</div>
    <div class="tagline">Aygün AVM Teknoloji Merkezi</div>
  </div>

  <!-- GEÇERLİLİK (teklif ise) -->
  ${isTeklif && sureBitis ? `<div style="padding:12px 40px 0"><div class="validity-chip">⏰ Teklif Geçerlilik: ${sureBitis} tarihine kadar</div></div>` : ''}

  <!-- BİLGİ BANTI -->
  ${kvkk ? tarafHTML : `<div class="info-band">
    ${kvkk ? `<div class="info-item"><label>Fatura Tipi</label><span>${kurumsalBelge ? '🏢 Kurumsal Fatura' : 'Bireysel'}</span></div>` : ''}
    ${kurumsalBelge && data.firmaUnvan ? `<div class="info-item"><label>Firma Ünvanı</label><span>${_esc(BY(data.firmaUnvan))}</span></div>` : ''}
    <div class="info-item"><label>${kurumsalBelge ? 'Yetkili / İrtibat' : 'Müşteri'}</label><span>${_esc(mAd(data.musteriIsim || '—'))}</span></div>
    ${data.telefon ? `<div class="info-item"><label>Telefon</label><span>📞 ${_esc(mTel(data.telefon))}</span></div>` : ''}
    ${data.musteriTc ? `<div class="info-item"><label>${kurumsalBelge ? 'Vergi No' : 'T.C. / Pasaport No'}</label><span>${_esc(mKim(data.musteriTc))}</span></div>` : ''}
    ${data.vergiDairesi ? `<div class="info-item"><label>Vergi Dairesi</label><span>${_esc(BY(data.vergiDairesi))}</span></div>` : ''}
    ${kurumsalBelge && data.faturaAdres ? `<div class="info-item"><label>Fatura (Şirket) Adresi</label><span>${_esc(mAdr(data.faturaAdres))}</span></div>` : ''}
    ${data.musteriAdres && !(kurumsalBelge && data.faturaAdres === data.musteriAdres) ? `<div class="info-item"><label>${kurumsalBelge ? 'Teslimat Adresi' : 'Adres'}</label><span>${_esc(mAdr(data.musteriAdres))}</span></div>` : ''}
    <div class="info-item"><label>Satış Danışmanı</label><span>👤 ${_esc((kvkk ? kvkkSatici(data.satici) : data.satici) || '—')}</span></div>
  </div>`}
  ${kvkk ? '<div class="kvkk-not">🔒 Kişisel veriler 6698 sayılı KVKK kapsamında maskelenmiştir.</div>' : ''}

  <!-- ÜRÜN LİSTESİ -->
  <div class="sec-title">📦 Ürün Listesi</div>
  <table>
    <thead>
      <tr>
        <th style="width:32px;text-align:center">#</th>
        <th>Ürün / Hizmet Tanımı</th>
        <th style="width:36px;text-align:center">Adet</th>
        <th style="text-align:right;padding-right:14px">${(isTaksit && !(Number(data.pesin) > 0)) ? 'Birim Fiyat / Taksit' : 'Birim Fiyat'}</th>
      </tr>
    </thead>
    <tbody>${urunlerHTML}</tbody>
  </table>

  ${notHtml}

  ${avantajHTML}

  <!-- ÖDEME ÖZETİ -->
  <div class="sec-title">💳 Ödeme Özeti</div>
  <div class="odeme-wrap">
    <table class="odeme-table">
      <tbody>${odemeHTML}</tbody>
    </table>
  </div>

  <!-- KOŞULLAR -->
  <div class="kosullar">
    <div class="kosul-box">
      <h4>Genel Koşullar</h4>
      <p>${isTeklif
        ? 'Bu teklif yukarıda belirtilen geçerlilik tarihine kadar geçerlidir. Stok ve fiyatlar değişkenlik gösterebilir.'
        : 'Ürünlerin teslim alınmasından sonra iade ve değişim koşulları için mağazamızı ziyaret ediniz.'
      } Kampanya ve indirimler birleştirilemez. Aygün AVM tüm hakları saklıdır.</p>
    </div>
  </div>

  <!-- FOOTER -->
  <div class="footer">
    <div class="footer-note">Bu belge elektronik olarak oluşturulmuştur. İmza gerektirmez.</div>
    <div class="footer-brand">aygün AVM</div>
  </div>

  <!-- YAZDIR -->
  <div class="print-btn">
    <button onclick="window.print()">🖨 Yazdır / PDF Kaydet</button>
  </div>

</div>
</body>
</html>`;
}

// ═══════════════════════════════════════════════════════════════
// V11.52 — SATIŞ VE TESLİMAT BİLGİLENDİRME BELGESİ (müşteriye WhatsApp ile giden, KVKK maskeli, premium düzen)
// buildPremiumPDF (satış belgesi dalı) hazırladığı parçaları buraya verir. Yazı tipi: sistem yazı tipleri (dış kaynak beklenmez).
// ═══════════════════════════════════════════════════════════════
// V11.52: Satış ve Teslimat Bilgilendirme Belgesi — SATICI bilgileri. Boş bırakılan alan belgede hiç görünmez; bilgileri doldurun (ör. adres: '…Mah. …Cd. No:… Onikişubat/Kahramanmaraş').
const SATICI_BILGI = {
  unvan: 'Aygün Alışveriş Merkezi Ticaret ve Pazarlama Ltd. Şti.',
  adres: 'İsmetpaşa Mah. Azerbaycan Bulv. No:1/E Dulkadiroğlu / Kahramanmaraş', tel: '0530 311 5041', vergi: '1200 444 336', vergiDairesi: 'Aslanbey', mersis: '', web: '', kep: ''
};
const _trTarih = t => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(t || '')); return m ? m[3] + '.' + m[2] + '.' + m[1] : String(t || ''); };
const _trTarihSaat = t => { try { const d = new Date(t); return isNaN(d) ? '' : d.toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (_e) { return ''; } };
function _satisBelgesiHtml(c) {
  const d = c.data, tz = d.teslimat || null, S = SATICI_BILGI;
  const sekil = tz && ['servis', 'musteri', 'karma'].includes(tz.sekil) ? tz.sekil : '';
  const tarihStr = tz && tz.tarih ? _trTarih(tz.tarih) + (tz.saat ? ' · ' + tz.saat : '') : '';
  const teslimBaslik = { servis: 'Adrese teslim', musteri: 'Mağazadan teslim alma', karma: 'Ürüne göre değişir' }[sekil] || 'Sevkiyat planına göre';
  const teslimAlt = { servis: 'Aygün AVM sevkiyat / servis ekibi', musteri: 'Ürün(ler) mağazamızdan müşteri tarafından teslim alınır', karma: 'Bazı ürünler adrese teslim, bazıları mağazadan teslimdir' }[sekil] || 'Teslimat bilgisi ayrıca bildirilecektir';
  const adresStr = sekil === 'musteri' ? 'Aygün AVM mağazası' : (c.mAdr(d.musteriAdres) || '—');
  const teslimNotu = sekil === 'musteri'
    ? 'Ürün(ler)i mağazamızdan teslim alırken dış ambalajı, kutuyu ve ürünü lütfen kontrol ediniz. Görünür bir hasar/problem tespit etmeniz hâlinde teslim almadan önce mağaza personelimize bildiriniz.'
    : 'Ürün(ler), yukarıda belirtilen adrese teslim edilecektir. Lütfen teslimat anında ürünün dış ambalajını ve kutusunu kontrol ediniz. Görünür bir hasar/problem tespit etmeniz hâlinde teslimat görevlisine tutanak tutturunuz.';
  const iz = d.izin && d.izin.aydinlatma === true && d.izin.whatsapp === true ? d.izin : null;
  const ak = iz || (d.aydinlatmaKaydi && d.aydinlatmaKaydi.t ? d.aydinlatmaKaydi : null);   // V12.7: aydınlatma kanıtı (WhatsApp rızası olmasa da)
  const ck = '<svg width="13" height="13" viewBox="0 0 16 16" style="flex:none;margin-top:2px"><circle cx="8" cy="8" r="8" fill="#15803d"/><path d="M4.3 8.3l2.4 2.4 5-5" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const kayitStr = ak ? [_trTarihSaat(ak.t), ak.u ? 'Satış danışmanı: ' + kvkkSatici(_saticiAdi(ak.u, '')) : '', ak.surum ? 'Metin sürümü: ' + ak.surum : ''].filter(Boolean).join(' · ') : '';
  const veriSorumlusu = [S.unvan, S.adres, S.vergiDairesi && S.vergi ? 'V.D.: ' + S.vergiDairesi + ' / ' + S.vergi : ''].filter(Boolean).join(' · ');
  const iletisim = [S.tel ? 'Tel: ' + S.tel : '', S.web || '', S.kep ? 'KEP: ' + S.kep : ''].filter(Boolean).join(' · ');
  const sh = (n, t) => `<div class="sh"><span class="n">${n}</span><span class="tt">${t}</span><span class="ln"></span></div>`;
  const hak = ['Sözleşmeden dönme (bedel iadesi isteme)', 'Satış bedelinden indirim isteme', 'Ücretsiz onarım isteme', 'Misli ile değiştirme isteme'];
  return `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Satış ve Teslimat Bilgilendirme Belgesi | Aygün AVM</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:'Inter','Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;background:#e8ecf3;color:#0f172a;padding:28px;font-size:14px;line-height:1.5}
  .page{max-width:820px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.13)}
  .hdr{background:linear-gradient(135deg,#0b1220 0%,#16233b 62%,#0f2744 100%);border-bottom:3px solid #b8924a;padding:20px 40px 16px;display:flex;align-items:flex-end;justify-content:space-between;gap:18px}
  .hdr .k{font-size:.58rem;font-weight:800;letter-spacing:.3em;color:#d6b56f;margin-bottom:8px}
  .hdr .t{font-size:1.28rem;font-weight:800;color:#fff;letter-spacing:.02em;line-height:1.22}
  .hdr .m{text-align:right;white-space:nowrap}
  .hdr .m .l{font-size:.55rem;font-weight:700;letter-spacing:.16em;color:rgba(255,255,255,.45)}
  .hdr .m .v{font-size:1.02rem;font-weight:800;color:#fff;margin-bottom:6px}
  .logo-band{background:#fff;padding:9px 40px;border-bottom:1px solid #e8ecf5;display:flex;align-items:center;justify-content:space-between;gap:16px}
  .logo-band .tagline{font-size:.72rem;color:#94a3b8;font-weight:500}
  .sh{display:flex;align-items:center;gap:10px;padding:13px 40px 7px}
  .sh .n{width:22px;height:22px;border-radius:50%;background:#0f172a;color:#d6b56f;font-size:.7rem;font-weight:800;display:flex;align-items:center;justify-content:center;flex:none}
  .sh .tt{font-size:.66rem;font-weight:800;color:#334155;letter-spacing:.12em;white-space:nowrap}
  .sh .ln{flex:1;height:1px;background:linear-gradient(90deg,#d9dee8,rgba(217,222,232,0))}
  .sec-title{padding:12px 40px 8px;font-size:.60rem;font-weight:800;color:#64748b;text-transform:uppercase;letter-spacing:.1em}
  .taraflar{display:grid;grid-template-columns:1fr 1.25fr;gap:14px;padding:2px 40px 4px}
  .taraf{border:1px solid #e2e8f0;border-top:3px solid #D01F2E;border-radius:10px;padding:12px 16px;background:#fff}
  .taraf-bas{font-size:.58rem;font-weight:800;letter-spacing:.14em;color:#94a3b8;margin-bottom:6px}
  .taraf-ad{font-size:1.05rem;font-weight:800;color:#0f172a;margin-bottom:6px;letter-spacing:-.01em}
  .pt-row{display:flex;justify-content:space-between;gap:12px;padding:4px 0;border-bottom:1px dotted #e2e8f0;font-size:.78rem}
  .pt-row:last-child{border-bottom:none}.pt-row span{color:#64748b;white-space:nowrap}.pt-row b{color:#1e293b;font-weight:600;text-align:right;word-break:break-word}
  .kvkk-not{margin:12px 40px 0;padding:7px 12px;border-left:3px solid #b8924a;background:#faf7f0;font-size:.64rem;color:#6b5a2e;border-radius:0 8px 8px 0}
  table{width:100%;border-collapse:collapse}
  thead th{background:#0f172a;color:rgba(255,255,255,.55);font-size:.58rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;padding:8px 12px;text-align:left}
  thead th:last-child{text-align:right;padding-right:14px}thead th:nth-child(3){text-align:center}
  tr,.sb-blk{break-inside:avoid;page-break-inside:avoid}
  .odeme-wrap{padding:4px 40px 2px}
  .odeme-table{max-width:380px;margin-left:auto;border:1.5px solid #e2e8f0;border-radius:12px;overflow:hidden}
  .rl{padding:10px 14px;font-size:.83rem;color:#475569;border-bottom:1px solid #f1f5f9;white-space:nowrap}
  .rr{padding:10px 16px;font-size:.83rem;font-weight:600;color:#0f172a;text-align:right;border-bottom:1px solid #f1f5f9;font-family:'DM Mono',ui-monospace,Consolas,monospace;white-space:nowrap}
  .grand-row .rl,.grand-row .rr{border-bottom:none}
  .grand-row .rl{background:#0f172a;color:rgba(255,255,255,.7);font-weight:700;font-size:.88rem}
  .grand-row .rr{background:#0f172a}
  .total-amt{color:#f2b84b!important;font-size:1.15rem!important;font-weight:900!important}
  .badge-nakit{background:#dcfce7;color:#15803d;border-radius:6px;padding:2px 8px;font-size:.78em;font-weight:700}
  .badge-kart{background:#eff6ff;color:#1d4ed8;border-radius:6px;padding:2px 8px;font-size:.78em;font-weight:700}
  .badge-taksit{background:#f5f3ff;color:#7c3aed;border-radius:6px;padding:2px 8px;font-size:.78em;font-weight:700}
  .tiles{display:grid;grid-template-columns:1fr 1fr 1.4fr;gap:10px;padding:0 40px}
  .tile{border:1px solid #e2e8f0;border-radius:10px;padding:8px 12px;background:#f8fafd}
  .tile label{display:block;font-size:.56rem;font-weight:800;color:#94a3b8;letter-spacing:.1em;text-transform:uppercase;margin-bottom:3px}
  .tile b{display:block;font-size:.88rem;color:#0f172a;line-height:1.3;word-break:break-word}
  .tile small{display:block;font-size:.68rem;color:#64748b;margin-top:2px;line-height:1.35}
  .box{margin:6px 40px 0;border-radius:10px;padding:9px 14px;font-size:.71rem;line-height:1.5;color:#475569;background:#f8fafd;border:1px solid #e8ecf5}
  .box.gold{background:#faf7f0;border-color:#eadfc3;color:#5c4b21}
  .box b{color:#0f172a}
  .box p+p{margin-top:5px}
  .haklar{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px}
  .hak{display:flex;gap:9px;align-items:center;background:#fff;border:1px solid #e2e8f0;border-radius:9px;padding:5px 9px;font-size:.7rem;color:#1e293b;font-weight:600}
  .hak i{font-style:normal;width:18px;height:18px;border-radius:50%;background:#b8924a;color:#fff;font-size:.62rem;font-weight:800;display:flex;align-items:center;justify-content:center;flex:none}
  .rz{margin:6px 40px 0;border:1px solid #bbe5c9;background:#f2fbf5;border-radius:10px;padding:11px 15px;font-size:.74rem;color:#14532d;line-height:1.5}
  .rz .rt{font-size:.58rem;font-weight:800;letter-spacing:.14em;margin-bottom:6px;color:#15803d}
  .rz .rw{display:flex;gap:8px;align-items:flex-start;margin-bottom:3px}
  .rz .rm{margin-top:6px;padding-top:6px;border-top:1px dashed #a7d9b8;font-size:.66rem;color:#3f6d51}
  .ftr{margin-top:14px;background:linear-gradient(135deg,#0b1220,#16233b);border-top:3px solid #b8924a;padding:12px 40px;display:flex;align-items:center;justify-content:space-between;gap:14px}
  .ftr .fn{font-size:.66rem;color:rgba(255,255,255,.62);line-height:1.5}
  .ftr .fb{font-size:.9rem;font-weight:900;color:#fff;white-space:nowrap;letter-spacing:-.01em}.ftr .fb span{color:#D01F2E}
  .print-btn{display:flex;justify-content:center;padding:16px 40px 22px}
  .print-btn button{padding:11px 30px;background:linear-gradient(135deg,#D01F2E,#b91c1c);color:#fff;border:none;border-radius:10px;font-size:.88rem;font-weight:700;cursor:pointer;font-family:inherit}
  @media (max-width:640px){.taraflar,.tiles,.haklar{grid-template-columns:1fr}}
  @media print{body{padding:0;background:#fff}.page{box-shadow:none;border-radius:0}.print-btn{display:none}.hdr,.ftr,thead th,.grand-row .rl,.grand-row .rr,.sh .n,.hak i{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style>
</head>
<body>
<div class="page">
  <div class="hdr">
    <div><div class="k">AYGÜN AVM</div><div class="t">SATIŞ VE TESLİMAT<br>BİLGİLENDİRME BELGESİ</div></div>
    <div class="m"><div class="l">BELGE NO</div><div class="v">${_esc(d.belgeNo || '—')}</div><div class="l">BELGE TARİHİ</div><div class="v" style="margin:0">${_esc(c.tarih)}</div></div>
  </div>
  <div class="logo-band"><div>${c.logoHTML}</div><div class="tagline">Aygün AVM Teknoloji Merkezi</div></div>

  <div class="sb-blk">${sh(1, 'TARAFLAR')}${c.tarafHTML}
  <div class="kvkk-not">Kişisel veriler 6698 sayılı KVKK kapsamında maskelenmiştir.</div></div>

  ${sh(2, 'SATIN ALINAN ÜRÜNLER VE ÖDEME BİLGİLERİ')}
  <table>
    <thead><tr><th style="width:32px;text-align:center">#</th><th>Ürün Kodu / Tanımı</th><th style="width:40px;text-align:center">Adet</th><th style="text-align:right;padding-right:14px">${c.isTaksitBirim ? 'Birim Fiyat (KDV Dahil) / Taksit' : 'Birim Fiyat (KDV Dahil)'}</th></tr></thead>
    <tbody>${c.urunlerHTML}</tbody>
  </table>
  ${c.notHtml}
  ${c.avantajHTML}
  <div class="odeme-wrap sb-blk" style="padding-top:10px"><table class="odeme-table"><tbody>${c.odemeHTML}</tbody></table></div>

  <div class="sb-blk">${sh(3, 'TESLİMAT BİLGİLERİ')}
  <div class="tiles">
    <div class="tile"><label>Teslimat Şekli</label><b>${teslimBaslik}</b><small>${teslimAlt}</small></div>
    <div class="tile"><label>Planlanan Teslim Tarihi</label><b>${_esc(tarihStr || 'Ayrıca bildirilecek')}</b><small>Tarih, sevkiyat planlamasına göre değişebilir; değişirse bilgilendirilirsiniz.</small></div>
    <div class="tile"><label>${sekil === 'musteri' ? 'Teslim Yeri' : 'Teslimat Adresi'}</label><b>${_esc(adresStr)}</b></div>
  </div>
  <div class="box"><b>Teslimat Notu:</b> ${teslimNotu}</div></div>

  <div class="sb-blk">${sh(4, 'GARANTİ VE YETKİLİ SERVİS')}
  <div class="box"><p>Satın almış olduğunuz ürün(ler), üretici/ithalatçı firmanın garantisi altındadır. Garanti süresi ve kapsamı, ürünün kutusunda bulunan Garanti Belgesi’nde belirtilmiştir. Lütfen bu belgeyi ve faturanızı saklayınız.</p>
  <p>Kurulum, montaj, arıza ve bakım gibi servis hizmetleri, ilgili markanın yetkili servisleri tarafından yürütülmektedir. Servis süreçlerinde ilgili markanın yetkili servisi ile iletişime geçebilirsiniz; ayrıca yasal haklarınız bakımından Aygün AVM’ye de başvurabilirsiniz.</p></div></div>

  <div class="sb-blk">${sh(5, 'İADE VE SEÇİMLİK HAKLAR')}
  <div class="box"><p>İşbu satış, mağazamızda ürün(ler)in fiziksel olarak incelenmesi ve görülmesi suretiyle gerçekleştirilmiş olup Mesafeli Sözleşmeler Yönetmeliği kapsamında bir mesafeli satış değildir; bu nedenle kanuni cayma hakkı bulunmamaktadır.</p>
  <p>Bununla birlikte, 6502 sayılı Tüketicinin Korunması Hakkında Kanun’un 11. maddesi uyarınca, üründe ayıp (gizli ya da açık arıza/bozukluk vb.) çıkması durumunda yasal seçimlik haklarınız saklıdır:</p>
  <div class="haklar">${hak.map((h, i) => `<div class="hak"><i>${i + 1}</i>${h}</div>`).join('')}</div></div></div>

  <div class="sb-blk">${sh(6, 'KİŞİSEL VERİLERİN KORUNMASI (KVKK) BİLGİLENDİRMESİ')}
  <div class="box"><p><b>Veri sorumlusu:</b> ${_esc(veriSorumlusu)}.</p><p><b>Aydınlatma:</b> 6698 sayılı KVKK uyarınca; ad-soyad, iletişim, adres ve fatura bilgileriniz; satış sözleşmesinin kurulması, faturanızın düzenlenmesi, ürün teslimatı, garanti ve yetkili servis süreçlerinin yürütülmesi amaçlarıyla “sözleşmenin ifası” ve “hukuki yükümlülük” hukuki sebeplerine dayanılarak işlenmekte ve yalnızca yetkili servisler ile lojistik ortaklarımıza aktarılmaktadır. Kanun’un 11. maddesi kapsamındaki haklarınız (bilgi talep etme, düzeltme, silme vb.) için mağazamıza${iletisim ? ' veya ' + _esc(iletisim) + ' üzerinden' : ' '} başvurabilirsiniz. Detaylı Aydınlatma Metni’ne mağazamızdan${S.web ? ' veya ' + _esc(S.web) + ' adresinden' : ' veya kurumsal web sitemizden'} ulaşabilirsiniz.</p>
  ${iz ? `<p><b>Belge Gönderimi Hakkında Bilgi:</b> Kişisel verilerinizin güvenliği gözetilerek işbu belgenin bir kopyası, kişisel verileriniz maskelenmiş (gizlenmiş) haliyle, açık rızanıza dayanarak, bildirdiğiniz telefon numarasına Aygün AVM kurumsal WhatsApp hattı üzerinden bilgilendirme amacıyla gönderilmektedir. WhatsApp hizmeti yurt dışı merkezli bir servis sağlayıcı tarafından sunulmaktadır. Verdiğiniz rızayı dilediğiniz zaman, mağazamıza başvurarak geri alabilirsiniz.</p>` : ''}</div>
  ${ak ? `<div class="rz"><div class="rt">MÜŞTERİ ONAY KAYDI</div>
    <div class="rw">${ck}<span>KVKK Aydınlatma Metni müşteriye sunuldu ve müşteri bilgilendirildi.</span></div>
    ${iz ? `<div class="rw">${ck}<span>Müşteri, belgenin kişisel verileri maskeli olarak bildirdiği telefon numarasına şirket WhatsApp hattından gönderilmesine (WhatsApp’ın yurt dışı merkezli bir hizmet olduğunu bilerek) açık rıza verdi.</span></div>` : ''}
    ${kayitStr ? `<div class="rm">${_esc(kayitStr)}</div>` : ''}</div>` : ''}</div>

  <div class="ftr"><div class="fn">Bu belge bilgilendirme amaçlıdır; tarafların imzasını gerektirmez.<br>Elektronik ortamda oluşturulmuştur · Belge No: ${_esc(d.belgeNo || '—')}</div><div class="fb">aygün<span> AVM</span></div></div>
  <div class="print-btn"><button onclick="window.print()">Yazdır / PDF Kaydet</button></div>
</div>
</body>
</html>`;
}

// ── Yardımcı: PDF penceresini aç ─────────────────────────────────
function _openPdfWindow(html) {
  const win = window.open('', '_blank', 'width=820,height=960,scrollbars=yes');
  if(!win) { _showPdfInline(html); return; }
  win.document.write(html);
  win.document.close();
}

// ── Yardımcı: Popup engellenirse PDF'i sayfa içinde göster ──────
// ✅ Rev 9.2: _showPdfInline daha önce hiç tanımlanmamıştı — popup
// engelleyici devredeyken _openPdfWindow bu satıra düşünce ReferenceError
// fırlatıyor ve PDF hiç açılmıyordu. Şimdi tam ekran bir iframe overlay
// içinde PDF'i gösteriyor; yazdırma ve kapatma butonları var.
function _showPdfInline(html) {
  const eski = document.getElementById('_pdf-inline-overlay');
  if (eski) eski.remove();

  const overlay = document.createElement('div');
  overlay.id = '_pdf-inline-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.65);'
    + 'display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;';

  const bar = document.createElement('div');
  bar.style.cssText = 'width:100%;max-width:860px;display:flex;justify-content:space-between;'
    + 'align-items:center;margin-bottom:8px;gap:8px;';
  bar.innerHTML =
    '<span style="color:#fff;font-size:.78rem;opacity:.85;flex:1">'
    + 'Tarayıcınız açılır pencereyi engelledi — PDF burada gösteriliyor.</span>'
    + '<button id="_pdf-inline-print" style="padding:6px 14px;border:none;border-radius:6px;'
    + 'background:#fff;color:#1e293b;font-weight:600;cursor:pointer;font-size:.78rem;white-space:nowrap">Yazdır</button>'
    + '<button id="_pdf-inline-close" style="padding:6px 14px;border:none;border-radius:6px;'
    + 'background:#374151;color:#fff;font-weight:600;cursor:pointer;font-size:.78rem;white-space:nowrap">Kapat ✕</button>';

  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'width:100%;max-width:860px;flex:1;background:#fff;border:none;border-radius:8px;';
  iframe.srcdoc = html;

  overlay.appendChild(bar);
  overlay.appendChild(iframe);
  document.body.appendChild(overlay);

  bar.querySelector('#_pdf-inline-close').onclick = () => overlay.remove();
  bar.querySelector('#_pdf-inline-print').onclick = () => {
    try { iframe.contentWindow.focus(); iframe.contentWindow.print(); } catch (e) { /* yoksay */ }
  };
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
}
window._showPdfInline = _showPdfInline;

// ── V11.55: satış sonrası müşteri bilgisi / onay düzeltme (Sevkiyat → "Müşteri bilgisi ve onayı düzelt") ──
// Satış kaydını (sales), gerekirse WhatsApp kuyruğunu günceller. Sevkiyat kaydını çağıran (sevkiyat.js, log ile) yazar.
function _pdfVeriSatistan(sale) {
  const f = sale.fiyat || {}, o = f.odeme || {}, nakit = (o.tip || 'nakit') === 'nakit';
  return JSON.parse(JSON.stringify({
    belgeNo: sale.id, tarih: sale.ts ? new Date(sale.ts).toLocaleDateString('tr-TR') : new Date().toLocaleDateString('tr-TR'),
    _rev: Number(sale.fiyatRev) || 0,   // V11.83: satış revize edildiyse eski önbellekli PDF verisi atılır
    musteriIsim: sale.custName || '', telefon: sale.custPhone || '',
    musteriTc: sale.kurumsal ? (sale.vergiNo || '') : (sale.custTC || ''), kurumsal: sale.kurumsal === true, firmaUnvan: sale.firmaUnvan || '',
    vergiDairesi: sale.kurumsal ? (sale.vergiDairesi || '') : '', musteriAdres: sale.address || '', faturaAdres: sale.faturaAdres || '',
    satici: _saticiAdi(sale.user, sale.userAd), not: '',
    odemeTipi: o.tip || 'nakit', kartAdi: o.kart || '', taksitSayisi: Number(o.taksit) || 0, aylikTaksit: Number(o.aylik) || 0,
    ...(Number(o.pesin) > 0 ? { pesin: Number(o.pesin), pesinSekli: o.pesinSekli || 'Nakit', kartTutar: Number(o.kartTutar) || 0 } : {}),
    ...(tahsilatTemiz(o.tahsilatlar).length ? { tahsilatlar: tahsilatTemiz(o.tahsilatlar) } : {}),   // V11.88
    toplamOdeme: nakit ? Number(f.netNakit || o.toplam || 0) : Number(o.toplam || 0),
    toplamIndirim: Number(f.urunIndirim || 0) + Number(f.altIndirim || 0), ekIndirim: Number(f.pazarlik || 0), pazarlikNotu: f.pazarlikNotu || '',
    ...(Array.isArray(f.dis) && f.dis.length ? { dis: f.dis, disToplam: Number(f.disToplam) || 0, magazaTutar: Number(f.magazaTutar) || 0 } : {}),   // V11.69
    urunler: Array.isArray(sale.urunler) ? sale.urunler : [], teslimat: null, izin: sale.izin || null, aydinlatmaKaydi: sale.aydinlatmaKaydi || null
  }));
}
// Müşteri alanlarının doğrulaması (satış formuyla aynı kurallar). tc/email/vno === null → "değişmez" (maskeli gösterilen kullanıcı için).
function _musteriAlanDogrula(v, sale) {
  const hata = m => ({ ok: false, hata: m });
  const ad = _boslukDuzelt(v.ad), kurumsal = !!v.kurumsal;
  if (!ad) return hata(kurumsal ? 'Yetkili / irtibat kişisinin adı zorunludur.' : 'Müşteri adı zorunludur.');
  if (!_adSoyadDogru(ad)) return hata('Ad ve soyadı birlikte yazın (en az iki kelime, rakam kullanmayın).');
  const tel = String(v.tel || '').trim(), tel2 = String(v.tel2 || '').trim();
  if (!/^0\d{10}$/.test(tel)) return hata('Geçerli telefon giriniz (0 ile başlayan 11 rakam).');
  if (tel2) {
    if (!/^0\d{10}$/.test(tel2)) return hata('Tel 2 geçerli değil (11 hane, 0 ile başlamalı) veya boş bırakın.');
    if (tel2 === tel) return hata('Tel 2, telefonla aynı olamaz.');
  }
  let email = sale.custEmail || '';
  if (v.email !== null && v.email !== undefined) { email = _boslukDuzelt(v.email).toLowerCase(); if (email && !_emailDogru(email)) return hata('E-posta adresi geçerli değil.'); }
  let tc = sale.custTC || '', kimlikTipi = sale.kimlikTipi || '', firmaUnvan = '', vergiDairesi = '', vergiNo = '';
  if (kurumsal) {
    firmaUnvan = _boslukDuzelt(v.firma); vergiDairesi = _boslukDuzelt(v.vd);
    vergiNo = v.vno === null || v.vno === undefined ? String(sale.vergiNo || '') : String(v.vno).replace(/\s/g, '');
    if (firmaUnvan.length < 3 || firmaUnvan.length > 120 || !_firmaRe.test(firmaUnvan)) return hata('Firma ünvanını yazın (en az 3 karakter; faturadaki tam ünvan).');
    if (vergiDairesi.length < 3 || !_harflerTR.test(vergiDairesi)) return hata('Vergi dairesi adını yazın (yalnız harf).');
    if (!/^\d+$/.test(vergiNo) || !_vergiNoDogru(vergiNo)) return hata('Vergi numarası geçersiz: 10 haneli vergi no (veya şahıs firmasında geçerli 11 haneli T.C. no) yazın.');
    tc = ''; kimlikTipi = '';
  } else if (v.tc !== null && v.tc !== undefined) {
    const k = String(v.tc).replace(/\s/g, '');
    if (!k) { tc = ''; kimlikTipi = ''; }
    else if (v.pasaport) { if (!/^[A-Za-z0-9]{5,20}$/.test(k)) return hata('Pasaport numarası geçersiz (5–20 harf/rakam).'); tc = k.toUpperCase(); kimlikTipi = 'pasaport'; }
    else { if (!_tcDogru(k)) return hata('T.C. kimlik numarası geçersiz. 11 hane olmalı ve doğrulama kuralına uymalı; kontrol edin.'); tc = k; kimlikTipi = 'tc'; }
  }
  const adres = _boslukDuzelt(v.adres), faturaAyni = sale.faturaAdresAyni !== false;
  if (kurumsal && faturaAyni && adres.length < 5) return hata('Kurumsal fatura için şirket adresi (en az 5 karakter) zorunludur.');
  if (adres && adres.length < 5) return hata('Adres çok kısa; açık adresi yazın ya da boş bırakın.');
  return { ok: true, d: { custName: ad, custPhone: tel, custPhone2: tel2, telNorm: _telNorm(tel), telNorm2: _telNorm(tel2), custEmail: email, custTC: tc, kimlikTipi,
    kurumsal, firmaUnvan, vergiDairesi, vergiNo, address: adres, adresYapi: adres === _boslukDuzelt(sale.address) ? (sale.adresYapi || null) : null,
    faturaAdres: kurumsal && faturaAyni ? adres : (kurumsal ? (sale.faturaAdres || '') : '') } };
}
async function _musteriDuzelt(saleNo, v) {
  const ref = doc(_db, 'sales', saleNo), snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Satış kaydı bulunamadı (' + saleNo + ').');
  const sale = snap.data();
  const dg = _musteriAlanDogrula(v || {}, sale);
  if (!dg.ok) throw new Error(dg.hata);
  const ad = dg.d.custName, tel = dg.d.custPhone, adres = dg.d.address, tn = dg.d.telNorm;
  const mevcutIzin = sale.izin && sale.izin.aydinlatma && sale.izin.whatsapp ? sale.izin : null;
  const yeniOnay = !!(v && v.aydinlatma && v.whatsapp);
  const kim = currentUser?.Email || '-';
  // izin: telefon değiştiyse rıza eski numara içindi → yeniden onay gerekir
  const telDegisti = !!(mevcutIzin && mevcutIzin.tel && mevcutIzin.tel !== tn);
  let izin = telDegisti ? null : mevcutIzin;
  if (yeniOnay) izin = { aydinlatma: true, whatsapp: true, t: new Date().toISOString(), u: kim, surum: '2', tel: tn, sonradan: true };
  const yaz = { ...dg.d, izin: izin || null };
  await updateDoc(ref, yaz);
  const guncel = { ...sale, ...yaz, id: saleNo };
  try { const _k = 'aygun_sales', _l = JSON.parse(localStorage.getItem(_k) || '[]'); const i = _l.findIndex(x => x.id === saleNo); if (i >= 0) { Object.assign(_l[i], yaz); localStorage.setItem(_k, JSON.stringify(_l)); } const sx = sales.find(x => x.id === saleNo); if (sx) Object.assign(sx, yaz); } catch (_e) { /* yoksay */ }
  // PDF verisi (bu cihazda varsa o, yoksa satış kaydından yeniden kurulur)
  let pdf; try { pdf = (JSON.parse(localStorage.getItem('aygun_salepdf') || '{}'))[saleNo]; } catch (_e) { pdf = null; }
  pdf = pdf ? { ...pdf } : _pdfVeriSatistan(guncel);
  Object.assign(pdf, { musteriIsim: ad, telefon: tel, musteriAdres: adres, musteriTc: dg.d.kurumsal ? dg.d.vergiNo : dg.d.custTC, kurumsal: dg.d.kurumsal, firmaUnvan: dg.d.firmaUnvan, vergiDairesi: dg.d.kurumsal ? dg.d.vergiDairesi : '', faturaAdres: dg.d.faturaAdres, izin: izin || null });
  pdf = JSON.parse(JSON.stringify(pdf));
  try { const _k = 'aygun_salepdf', _m = JSON.parse(localStorage.getItem(_k) || '{}'); if (_m[saleNo]) { _m[saleNo] = pdf; localStorage.setItem(_k, JSON.stringify(_m)); } } catch (_e) { /* yoksay */ }
  let kuyruk = 'yok';   // yok | eklendi | guncellendi | mevcut (zaten gönderilmiş/çıkarılmış)
  const kref = doc(_db, 'gonderimKuyrugu', saleNo), onayli = !!(izin && izin.aydinlatma && izin.whatsapp);
  let ks = null;
  try { ks = await getDoc(kref); } catch (_e) { ks = null; /* satış personeli kuyruğu okuyamaz (kural: yalnız admin/destek) → aşağıda oluşturmayı dener */ }
  try {
    if (ks && ks.exists()) {
      if (ks.data().durum === 'bekliyor') { await updateDoc(kref, { musteri: ad, telefon: tel, telNorm: tn, izin: izin || null, pdf }); kuyruk = 'guncellendi'; }
      else kuyruk = 'mevcut';
    } else if (onayli) { await gonderimKuyrugunaEkle({ ...guncel, izin }, pdf); kuyruk = 'eklendi'; }
  } catch (e) { kuyruk = 'hata'; console.warn('kuyruk düzeltme:', e && e.message); }
  const d = dg.d;
  return { kuyruk, izinVar: !!izin, telDegisti, yeniOnay,
    svk: { musteri: d.custName, telefon: d.custPhone, telefon2: d.custPhone2, telNorm: d.telNorm, telNorm2: d.telNorm2, adres: d.address, tc: d.custTC, email: d.custEmail,
      kurumsal: d.kurumsal, firmaUnvan: d.firmaUnvan, vergiDairesi: d.vergiDairesi, vergiNo: d.vergiNo, faturaAdres: d.faturaAdres } };
}


// ✅ Rev 10.0: Sevkiyat modülü (sevkiyat.js) köprüsü. Modül app.js'in
// iç değişkenlerine dokunmaz; sadece bu nesne üzerinden Firestore ve
// birkaç yardımcıyı kullanır. Böylece app.js şişmez, modül bağımsız kalır.
// V12.0: prim modülleri (prim-personel.js / prim-admin.js) sepet ve ürün listesini buradan okur
// V12.15: analiz.js (yeni Analiz sekmesi) bu yardımcıları buradan alır
window.AnalizYardim = {
  oturumlar: (bas, bit) => _fetchFunnelHybrid(bas, bit),
  urunler: async () => { const r = await fetch(dataUrl('urunler.json'), { cache: 'no-cache' }); const j = safeJSON(await r.text()); const rows = Array.isArray(j.data) ? j.data : (Array.isArray(j) ? j : []); window._cachedUrunler = rows; if (!allProducts.length) allProducts = rows; return rows; },
  haric: () => analizHaricListe(), haricMi: (ad, l) => analizHaricMi(ad, l),
  birlikte: (s, gamOf, n) => analizBirlikteSatis(s, gamOf, n),
  saatDagilim: (l, o) => analizSaatDagilim(l, o), vardiya: d => analizVardiya(d)
};
window._primBridge = { sepet: () => basket, urunler: () => (window._cachedUrunler || allProducts || []) };
window._svkBridge = {
  db: _db, collection, doc, setDoc, updateDoc, getDocs, deleteDoc, writeBatch, query, where, orderBy, limit,
  // ✅ Rev 11.0: transaction (kritik durum değişiklikleri), arrayUnion (çevrimdışı güvenli log),
  // getCountFromServer (hafif bildirim sayacı), waitForPendingWrites (bekleyen yazma rozeti)
  runTransaction, arrayUnion, getCountFromServer, waitForPendingWrites, getDoc, deleteField,
  satisHtml: d => buildPremiumPDF('SATIŞ SÖZLEŞMESİ', d),   // V11.45: şirket telefonundaki gönderim kuyruğu PDF'i buradan üretir (KVKK maskeli, mevcut şablon)
  user: () => currentUser,
  musteriDuzelt: _musteriDuzelt,   // V11.55
  satisYazimHatasi: (id, e) => { const o = _obOku(); if (o[id]) { o[id].svkHata = _obKod(e); _obYaz(o); _obBannerGuncelle(); } },   // V11.61: sevkiyat yazımı reddedilirse yedekte işaretle
  oturumYenile: async () => { try { await _auth.authStateReady(); if (!_auth.currentUser) return 'yok'; await _auth.currentUser.getIdToken(true); return 'ok'; } catch (_e) { return 'hata'; } },   // V11.59
  urunBul: kod => { // Kod → ürün satırı (SeriTakip sütunu vb. için)
    // V11.20: O(N) tarama yerine liste başına bir kez kurulan Map (seriGerekir her kalem/render'da çağırıyor)
    const list = window._cachedUrunler || allProducts || [];
    if (_urunBulKaynak !== list || _urunBulUzunluk !== list.length) {
      _urunBulHarita = new Map();
      for (const x of list) { const k = String(x.Kod ?? x.kod ?? ''); if (!_urunBulHarita.has(k)) _urunBulHarita.set(k, x); }
      _urunBulKaynak = list; _urunBulUzunluk = list.length;
    }
    return _urunBulHarita.get(String(kod)) || null;
  },
  // Rev 11.2: sevkiyatta ürün ekle/değiştir için ürün arama (ad veya kod; tüm kelimeler eşleşmeli)
  urunAra: (q, n) => {
    const list = window._cachedUrunler || allProducts || [];
    const t = String(q || '').toLocaleLowerCase('tr').split(/\s+/).filter(Boolean);
    const out = [];
    for (const p of list) {
      const kod = String(p.Kod ?? p.kod ?? '').trim(); if (!kod) continue;
      const uk = Object.keys(p).find(k => norm(k) === 'urun');   // V11.18: “Ürün” sütunu (Ü) — eski karşılaştırma bulamayıp kodu ad yazıyordu
      const ad = String((uk && p[uk]) || kod);
      const hay = (ad + ' ' + kod).toLocaleLowerCase('tr');
      if (t.every(x => hay.includes(x))) { out.push({ kod, urun: ad }); if (out.length >= (n || 30)) break; }
    }
    return out;
  },
  openPdf: _openPdfWindow,
  satisPdf: id => { // V11.14: bu cihazda saklanan satış sözleşmesi verisinden PDF üret
    try { const d = (JSON.parse(localStorage.getItem('aygun_salepdf') || '{}'))[id]; if (!d) return false; _openPdfWindow(buildPremiumPDF('SATIŞ SÖZLEŞMESİ', d)); return true; } catch (_) { return false; }
  },
  // V11.60: satış belgesi PDF'i — bu cihazdaki kayıt yoksa (başka cihaz / çerez temizliği) satış kaydından (Firestore) yeniden kurulur
  satisPdfAc: async (id, sv) => {
    try {
      let d = null; try { d = (JSON.parse(localStorage.getItem('aygun_salepdf') || '{}'))[id] || null; } catch (_e) { d = null; }
      if (!d) { const sn = await getDoc(doc(_db, 'sales', id)); if (!sn.exists()) return false; d = _pdfVeriSatistan({ ...sn.data(), id }); }
      else d = { ...d };
      if (d && sv && Number(sv.fiyatRev || 0) > Number(d._rev || 0)) { const sn2 = await getDoc(doc(_db, 'sales', id)); if (sn2.exists()) d = _pdfVeriSatistan({ ...sn2.data(), id }); }   // V11.83
      if (sv) {   // teslimat bölümü sevkiyat kaydındaki güncel değerle
        const turler = [...new Set(Object.values(sv.kalemler || {}).map(k => k && k.teslimSekli).filter(Boolean))];
        const sekil = turler.length > 1 ? 'karma' : (turler[0] || sv.teslimTuru || (d.teslimat && d.teslimat.sekil) || '');
        if (sekil) d.teslimat = { sekil: sekil === 'musteri' ? 'musteri' : sekil === 'karma' ? 'karma' : 'servis', tarih: sv.teslimTarihi || (d.teslimat && d.teslimat.tarih) || '', saat: sv.teslimSaati || (d.teslimat && d.teslimat.saat) || '' };
      }
      _openPdfWindow(buildPremiumPDF('SATIŞ SÖZLEŞMESİ', d)); return true;
    } catch (e) { console.warn('satisPdfAc:', e && e.message); return false; }
  },
  satisRevizeSepet: id => satisRevizeSepet(id),   // V11.83
  satisPdfVar: id => { try { return !!(JSON.parse(localStorage.getItem('aygun_salepdf') || '{}'))[id]; } catch (_) { return false; } },
  dataUrl,
  urunAdi: kod => { // Kod → Urun adı (SERI_STOK çapraz kontrolünde okunabilir hata mesajı için)
    const list = window._cachedUrunler || allProducts || [];
    const p = list.find(x => String(x.Kod ?? x.kod ?? '') === String(kod));
    if (!p) return kod;
    const uk = Object.keys(p).find(k => norm(k) === 'urun');   // V11.18: “Ürün” sütunu (Ü) — eski karşılaştırma bulamayıp kodu ad yazıyordu
    return (uk && p[uk]) || kod;
  }
};

function _doPrintTeklif(p) {
  const ab = p.abakus;
  const today = new Date().toLocaleDateString('tr-TR',{day:'2-digit',month:'2-digit',year:'numeric'});
  const sureTarih = p.sureBitis
    ? new Date(p.sureBitis).toLocaleDateString('tr-TR',{day:'2-digit',month:'2-digit',year:'numeric'})
    : null;

  // İndirim hesapları — indirimTip ile doğru alt indirim
  const toplamNakit    = (p.urunler||[]).reduce((s,u) => s + Number(u.nakit||u.fiyat||0), 0);
  const toplamItemDisc = (p.urunler||[]).reduce((s,u) => s + Number(u.itemDisc||0), 0);
  const _indirimTip    = p.indirimTip || 'TRY';
  const _indirimMiktar = Number(p.indirim || 0);
  const toplamAltIndirim = _indirimTip === 'TRY'
    ? _indirimMiktar
    : (toplamNakit - toplamItemDisc) * _indirimMiktar / 100;
  const toplamIndirim  = toplamItemDisc + toplamAltIndirim;           // satır + alt (pazarlık hariç)
  const ekIndirimPdf   = Number(p.ekIndirim || 0);                   // pazarlık
  const nakitNet       = toplamNakit - toplamIndirim - ekIndirimPdf; // tüm indirimler sonrası

  // Ödeme tipi belirle
  let odemeTipi = 'nakit', kartAdi = '', taksitSayisi = 0, aylikTaksit = 0;
  let toplamOdeme = nakitNet;
  const _pdis = Array.isArray(p.dis) && p.dis.length > 0;   // V11.69
  if (_pdis) toplamOdeme = Number(p.magazaTutar) || 0;
  if(ab && ab.type === 'proje') {
    // ❖ Proje: her ürünün proje fiyatı toplamını kullan, komisyon/vade farkı yok
    const _projeToplam = (p.urunler||[]).reduce((s,u) =>
      s + (u._projeNakit !== undefined
        ? Math.max(0, Number(u._projeNakit))
        : Math.max(0, Number(u.nakit||u.fiyat||0) - Number(u.itemDisc||0))), 0);
    toplamOdeme = _projeToplam;
    odemeTipi   = 'proje';
    kartAdi     = ab.projeLabel || '';
  } else if(ab) {
    toplamOdeme  = Number(ab.tahsilat) || nakitNet;   // abaküs tahsilatı tek kaynak
    kartAdi      = ab.kart || ab.label || '';
    taksitSayisi = ab.taksit || 1;
    const _taksTaban = taksitSayisi <= 1 ? toplamOdeme : Math.floor(toplamOdeme / taksitSayisi);
    const _taksKalan = taksitSayisi <= 1 ? 0 : (toplamOdeme - _taksTaban * taksitSayisi);
    aylikTaksit  = ab.aylik || (_taksTaban + _taksKalan);
    odemeTipi    = taksitSayisi <= 1 ? 'tek_cekim' : 'taksit';
  }

  // ❖ Proje gerekçesi — sepette proje fiyatlı ürün varsa PDF'e taşı
  const _pdfProjeItems = (p.urunler||[]).filter(u => u._projeNakit !== undefined && u._projeGrup);
  const _pdfProjeLabel = _pdfProjeItems.length > 0
    ? [...new Set(_pdfProjeItems.map(u => (u._projeGrup||'Proje').replace(/\s+[\d.,[\]\s]+.*$/, '').trim()))].join(' · ')
    : '';

  const data = {
    belgeNo:          (p.id||''  ).slice(-8).toUpperCase(),
    tarih:            today,
    gecerlilikTarihi: sureTarih,
    sureBitis:        p.sureBitis || '',   // geçerlilik tarihi raw ISO (PDF validity chip için)
    musteriIsim:      p.custName || '—',
    telefon:          p.phone || '—',
    satici:           _saticiAdi(p.user, p.userAd),
    not:              p.not || '',
    odemeTipi,
    kartAdi,
    taksitSayisi,
    aylikTaksit,
    ...pdfPesin(ab, p.odemeEk),
    toplamOdeme,                                   // nakit: nakitNet, kart: ab.tahsilat
    toplamIndirim,                                 // satır + alt indirim (pazarlık ayrı)
    ekIndirim:    ekIndirimPdf,
    pazarlikNotu: p.pazarlikNotu || '',
    projeLabel:   _pdis ? '' : _pdfProjeLabel,     // ❖ gerekçe etiketi (boş ise normal)
    ...(_pdis ? { dis: p.dis, disToplam: Number(p.disToplam) || 0, magazaTutar: Number(p.magazaTutar) || 0 } : {}),
    urunler:      p.urunler || []
  };

  const html = buildPremiumPDF('TEKLİF FORMU', data);
  _openPdfWindow(html);
}

// ─── DEĞİŞİKLİK KONTROLÜ ────────────────────────────────────────
// Strateji: Her versiyon geçişi ayrı bir "log kaydı" olarak biriktirilir.
// Kullanıcı uygulamayı açtığında tüm görülmemiş kayıtlar birleşik gösterilir.
// Bu sayede v1→v2→v3→v4 geçişlerinin hiçbiri kaçırılmaz.

const CHANGE_LOG_KEY = 'aygun_change_log_';    // + email
const CHANGE_SEEN_KEY = 'aygun_change_seen_';  // + email
const LAST_JSON_KEY  = 'last_json_';           // + email

function _parseCampSegments(oldAc, newAc) {
  // parseCampaigns ile aynı ayraç mantığını kullan
  // Her segment için özgün metin → normalize edilmiş boşluk ile anahtar
  function toSegList(ac) {
    if (!ac || ac === '-') return [];
    const segs = parseCampaigns(ac);
    // Her segmentin ham metnini normalize et → key olarak kullan
    return segs.map(s => {
      const raw = (s.metin || s.text || '').trim().replace(/\s+/g, ' ');
      return { key: raw.toUpperCase(), raw };
    }).filter(s => s.raw);
  }
  const oldList = toSegList(oldAc);
  const newList = toSegList(newAc);
  const oldMap  = new Map(oldList.map(s => [s.key, s.raw]));
  const newMap  = new Map(newList.map(s => [s.key, s.raw]));
  const eklendi = [], kaldirildi = [], degisti = [];
  newMap.forEach((raw, key) => {
    if (!oldMap.has(key)) eklendi.push(raw);
    else if (oldMap.get(key) !== raw) degisti.push({ old: oldMap.get(key), new: raw });
  });
  oldMap.forEach((raw, key) => { if (!newMap.has(key)) kaldirildi.push(raw); });
  return { eklendi, kaldirildi, degisti };
}

function _diffJson(oldJson, newJson) {
  // İki JSON snapshot arasındaki farkları döndür
  const changes = [];
  if(!oldJson?.data || !Array.isArray(newJson?.data)) return changes;
  newJson.data.forEach(p => {
    const old = (oldJson.data||[]).find(ld => ld.Kod === p.Kod);
    if(!old) return; // yeni ürün — şimdilik atla
    const keys     = Object.keys(p);
    const urunKey  = keys.find(k=>norm(k)==='urun')||'Kod';
    const descKey  = keys.find(k=>norm(k)==='aciklama')||'';
    const bundleKey= keys.find(k=>norm(k)==='bundle')||'';  // Bundle sütunu varsa kamp diff'ten çıkar
    const urunAdi  = p[urunKey]||p.Kod||'?';
    // Nakit fiyat
    const marka=(p['Marka']||p['marka']||'').trim();
    const nv=parseFloat(p['Nakit']), ov=parseFloat(old['Nakit']);
    if(!isNaN(nv)&&!isNaN(ov)&&nv!==ov) {
      const diff=nv-ov, pct=((diff/ov)*100).toFixed(1);
      changes.push({type:'price',urun:urunAdi,field:'Nakit',old:ov,new:nv,diff,pct,marka});
    }
    const ns=Number(p.Stok), os=Number(old.Stok);
    if(!isNaN(ns)&&!isNaN(os)&&ns!==os)
      changes.push({type:'stok',urun:urunAdi,old:os,new:ns,diff:ns-os,marka});
    // Açıklama kampanya diff — Bundle sütunu ayrı yönetiliyorsa Açıklama'daki ⤚ satırlarını atla
    if(descKey && p[descKey]!==old[descKey]) {
      const oldAc = old[descKey]||'', newAc = p[descKey]||'';
      // Eğer her iki değer de yalnızca ⤚ bundle etiketi içeriyorsa → Bundle sütunu henüz yokken
      // Açıklama'ya yazılmış; bundle metaveri değişimi kampanya değişimi sayılmaz
      const isBundleOnly = s => !s || s.trim().startsWith('⤚');
      if(!(isBundleOnly(oldAc) && isBundleOnly(newAc))) {
        const segs=_parseCampSegments(oldAc, newAc);
        segs.kaldirildi.forEach(seg=>changes.push({type:'kamp_kaldirildi',urun:urunAdi,seg,marka}));
        segs.eklendi.forEach(seg=>changes.push({type:'kamp_eklendi',urun:urunAdi,seg,marka}));
        segs.degisti.forEach(d=>changes.push({type:'kamp_degisti',urun:urunAdi,segOld:d.old,seg:d.new,marka}));
      }
    }
    // Bundle sütunu değişimleri hiçbir zaman kampanya diff'i tetiklemez
    // (Bundle sütunu yönetim aracı — bilgi amaçlı değil, karşılama ekranı logic'i)
    // Ürün adı
    if(old[urunKey]&&p[urunKey]&&old[urunKey]!==p[urunKey])
      changes.push({ type:'urunadi', urun:p[urunKey], old:old[urunKey], new:p[urunKey] });
  });
  return changes;
}

function checkChanges(json) {
  const email   = currentUser?.Email||'guest';
  const logKey  = CHANGE_LOG_KEY  + email;
  const seenKey = CHANGE_SEEN_KEY + email;
  const lastKey = LAST_JSON_KEY   + email;
  const vKey    = json.metadata?.v || 'v?';

  // Çerez silinmişse Firebase'deki popupSeen versiyonlarını seen[]'e aktar
  let seen = JSON.parse(localStorage.getItem(seenKey)||'[]');
  if(seen.length === 0 && window._fbAnalytics) {
    const userDocs = Object.values(window._fbAnalytics)
      .filter(d => d.email === email && (d.currentAppVer || d.popupSeen))
      .sort((a,b) => (b.date||'').localeCompare(a.date||''));
    if(userDocs.length) {
      const fbVer = userDocs[0].currentAppVer || userDocs[0].popupSeen;
      if(fbVer && !seen.includes(fbVer)) {
        seen.push(fbVer);
        localStorage.setItem(seenKey, JSON.stringify(seen));
      }
    }
  }

  if(!seen.includes(vKey)) {
    // Makro changelog'u var mı? (en güvenilir kaynak)
    const serverChangelog = Array.isArray(json.metadata?.changelog) ? json.metadata.changelog : null;
    const lastJson = JSON.parse(localStorage.getItem(lastKey)||'null');

    if(serverChangelog && serverChangelog.length > 0) {
      // Sunucu changelog'undan görülmemiş versiyonları bul
      const localLog = JSON.parse(localStorage.getItem(logKey)||'[]');
      const loggedVersions = new Set(localLog.map(e => e.toV));

      // Changelog en yeniden eskiye sıralı geliyor
      // Atlanmış versiyonları tespit et: seen'de olmayan + logda olmayan
      const missed = serverChangelog.filter(entry =>
        !seen.includes(entry.v) && !loggedVersions.has(entry.v) && entry.v !== vKey
      );

      if(missed.length > 0 && lastJson) {
        // Atlanmış her versiyon için sahte bir log girişi oluştur
        // (diff yapamayız ama versiyonun var olduğunu gösterebiliriz)
        missed.reverse().forEach(entry => {
          localLog.push({
            fromV: '?',
            toV:   entry.v,
            ts:    entry.ts || new Date().toISOString(),
            changes: [{ type: 'info', msg: entry.v + ' versiyonunda değişimler yapıldı (detay mevcut değil)' }],
            shown: false
          });
        });
      }

      // Mevcut versiyon için gerçek diff
      if(lastJson) {
        const changes = _diffJson(lastJson, json);
        if(changes.length > 0) {
          const prevV = lastJson.metadata?.v || serverChangelog[1]?.v || '?';
          localLog.push({
            fromV: prevV,
            toV:   vKey,
            ts:    new Date().toISOString(),
            changes,
            shown: false
          });
        }
      }

      if(localLog.length > 20) localLog.splice(0, localLog.length - 20);
      localStorage.setItem(logKey, JSON.stringify(localLog));

    } else if(lastJson) {
      // Changelog yok — eski yöntem: direkt diff
      const changes = _diffJson(lastJson, json);
      if(changes.length > 0) {
        const localLog = JSON.parse(localStorage.getItem(logKey)||'[]');
        localLog.push({
          fromV: lastJson.metadata?.v || '?',
          toV:   vKey,
          ts:    new Date().toISOString(),
          changes,
          shown: false
        });
        if(localLog.length > 20) localLog.splice(0, localLog.length - 20);
        localStorage.setItem(logKey, JSON.stringify(localLog));
      }
    }

    // Snapshot güncelle, versiyon işlendi işaretle
    localStorage.setItem(lastKey, JSON.stringify(json));
    seen.push(vKey);
    if(seen.length > 30) seen.splice(0, seen.length - 30);
    localStorage.setItem(seenKey, JSON.stringify(seen));
  }

  // Görülmemiş log girişleri varsa popup aç
  showPendingChanges(logKey);
}

function _isMandatory(type) {
  return type==='price'||type==='kamp_eklendi'||type==='kamp_kaldirildi'||type==='kamp_degisti';
}

function showPendingChanges(logKey) {
  const log = JSON.parse(localStorage.getItem(logKey)||'[]');
  if(!log.length) return;

  const newEntries = log.filter(e => !e.shown);
  if(!newEntries.length) return;

  // Max 3 yeni versiyon göster — fazlası varsa en yeniler önce
  // Önce tüm yenileri shown=true yap, sadece son 3'ü popup'ta göster
  if(newEntries.length > 3) {
    // En eski olanları sessizce shown=true yap
    const toSkip = newEntries.slice(0, newEntries.length - 3);
    toSkip.forEach(e => { e.shown = true; });
    localStorage.setItem(logKey, JSON.stringify(log));
  }

  const p = document.getElementById('change-popup');
  if(p && p.style.display === 'flex') return;

  // Tüm değişimleri düzleştir
  const allChanges = [];
  log.forEach(entry => {
    // Versiyon başlığı
    allChanges.push({
      type: 'versiyon', from: entry.fromV, to: entry.toV,
      ts: entry.ts, isOld: !!entry.shown
    });
    entry.changes.forEach(c => allChanges.push({ ...c, isOld: !!entry.shown }));
  });

  const newOptional  = allChanges.filter(c => !c.isOld && c.type !== 'versiyon' && !_isMandatory(c.type));
  const newMandatory = allChanges.filter(c => !c.isOld && c.type !== 'versiyon' &&  _isMandatory(c.type));
  const oldItems     = allChanges.filter(c =>  c.isOld && c.type !== 'versiyon');
  const newVerItems  = allChanges.filter(c => !c.isOld && c.type === 'versiyon');
  const oldVerItems  = allChanges.filter(c =>  c.isOld && c.type === 'versiyon');

  const sortByGamMarka = (a,b) => {
    const ga=a.gam||'',gb=b.gam||'';
    if(ga!==gb) return ga.localeCompare(gb,'tr');
    const ma=a.marka||'',mb=b.marka||'';
    if(ma!==mb) return ma.localeCompare(mb,'tr');
    return (a.urun||'').localeCompare(b.urun||'','tr');
  };
  newOptional.sort(sortByGamMarka);
  newMandatory.sort(sortByGamMarka);

  // ÜSTE: bilgi amaçlı (versiyon başlığı + opsiyoneller) → ALTTA: zorunlular
  const sorted = [...newVerItems, ...newOptional, ...newMandatory, ...oldVerItems, ...oldItems];

  showChangePopup(sorted, logKey);
}

function _renderMergedItem(m, idx, isRequired=true) {
  const hasPrice    = !!m.price;
  const hasStok     = !!m.stok;

  const kampKal=m.kamp_kaldirildi||[], kampEk=m.kamp_eklendi||[], kampDeg=m.kamp_degisti||[];
  const hasKamp=!!(kampKal.length||kampEk.length||kampDeg.length);
  const _emoji = hasPrice?(m.price.diff>0?'📈':'📉'):hasKamp?'📋':'📦';
  let _badges='';
  if(hasPrice){const up=m.price.diff>0,sign=up?'+':'';_badges+=`<span class="change-badge ${up?'badge-price-up':'badge-price-down'}">${sign}${m.price.pct}%</span>`;}
  if(kampEk.length)  _badges+=`<span class="change-badge badge-kamp-eklendi">+${kampEk.length} Kampanya</span>`;
  if(kampKal.length) _badges+=`<span class="change-badge badge-kamp-kaldirildi">-${kampKal.length} Kampanya</span>`;
  if(kampDeg.length) _badges+=`<span class="change-badge badge-kamp-degisti">±${kampDeg.length} Kampanya</span>`;
  if(hasStok){const up=m.stok.diff>0;_badges+=`<span class="change-badge ${up?'badge-stok-up':'badge-stok-down'}">Stok ${up?'+':''}${m.stok.diff}</span>`;}
  let details = '';
  if(hasPrice) details+=`<span class="ci-row">Nakit: ${fmt(m.price.old)} → <strong>${fmt(m.price.new)}</strong></span>`;
  kampKal.forEach(c=>{details+=`<span class="ci-row ci-kamp-kaldirildi">➖ <s>${c.seg}</s></span>`;});
  kampEk.forEach(c=>{details+=`<span class="ci-row ci-kamp-eklendi">+ ${c.seg}</span>`;});
  kampDeg.forEach(c=>{details+=`<span class="ci-row ci-kamp-degisti">🔄 <s style="opacity:.5">${c.segOld}</s> → <strong>${c.seg}</strong></span>`;});
  const mandCls  = isRequired ? 'change-item-mandatory' : 'change-item-readonly';
  const clickEvt = isRequired ? 'onclick="toggleChangeItemRow(this)"' : '';
  const readTag  = isRequired ? '' : '<span class="ci-read-tag" title="Okumak yeterli">📖</span>';
  return `<div class="change-item ${mandCls}" data-idx="${idx}" ${clickEvt}>
    <span class="ci-emoji">${_emoji}</span>
    <div class="ci-body">
      <span class="ci-urun">${m.urun}</span>
      <span class="ci-detail">${details}</span>
    </div>
    <div class="ci-badges">${_badges}${readTag}</div>
  </div>`;
}

function showChangePopup(changes, logKey) {
  const list = document.getElementById('change-list');
  if(!list) return;

  const isSatisUser = !isAdmin();

  // ── Istisna (marka) filtresi ──────────────────────────────
  const istisnalar = (!isAdmin() ? (currentUser?.Istisna||'') : '')
    .split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
  function _markaGizli(c) {
    if(!istisnalar.length) return false;
    const mk=(c.marka||'').trim().toLowerCase();
    if(!mk) return false;
    // Tam eşleşme VEYA marka adı istisna kelimesini içeriyor mu
    // (örn: ist="samsung", mk="samsung" → true)
    return istisnalar.some(ist => mk === ist || mk.includes(ist) || ist.includes(mk));
  }

  const verItems  = changes.filter(c=>c.type==='versiyon'&&!c.isOld);
  const stokTumu  = changes.filter(c=>c.type==='stok'&&!c.isOld);
  const mandItems = changes.filter(c=>c.type!=='versiyon'&&!c.isOld&&_isMandatory(c.type)&&!_markaGizli(c));

  let html = '';

  // ── BÖLÜM 1: Bilgi Amaçlı ─────────────────────────────────

  if(stokTumu.length || verItems.length) {
    const firstVer = verItems.length ? verItems[0] : null;
    const lastVer  = verItems.length ? verItems[verItems.length-1] : null;
    let verRangeStr = '';
    if(firstVer && lastVer && firstVer !== lastVer) verRangeStr = firstVer.from + ' → ' + lastVer.to;
    else if(firstVer) verRangeStr = firstVer.from + ' → ' + firstVer.to;

    // Stokları düz metin listesi olarak göster
    let stokListHtml = '';
    stokTumu.forEach(c => {
      const up   = c.diff > 0;
      const sign = up ? '+' : '';
      const icon = up ? '▲' : '▼';
      const color= up ? '#16a34a' : '#dc2626';
      stokListHtml += `<div class="info-stok-row">
        <span class="info-stok-urun">${c.urun}</span>
        <span class="info-stok-val" style="color:${color}">${icon} ${sign}${c.diff} (${c.old}→<strong>${c.new}</strong>)</span>
      </div>`;
    });

    html += `<div class="section-block section-low">
      <div class="section-header section-header-low">
        <span class="sh-icon">📋</span>
        <div>
          <div class="sh-title">Bilgi Amaçlı Değişimler</div>
          <div class="sh-sub">${verRangeStr ? verRangeStr + ' · ' : ''}${stokTumu.length} stok güncellendi</div>
        </div>
      </div>
      <div class="info-stok-list">${stokListHtml || '<div class="info-stok-row" style="color:#94a3b8">Stok değişimi yok</div>'}</div>
      <button class="section-confirm-btn section-confirm-low" onclick="confirmSection('low',this)">
        <span class="scb-icon">☐</span> Okudum, devam ediyorum
      </button>
    </div>`;
  }

  // ── BÖLÜM 2: Önemli Değişimler ────────────────────────────
  if(mandItems.length) {
    // Tüm mandatory değişimleri ürün bazında birleştir (price + aciklama + stok)
    const mergedMap = new Map();
    mandItems.forEach(c => {
      const key=c.urun||c.new||'?';
      if(!mergedMap.has(key)) mergedMap.set(key,{urun:key,price:null,stok:null,kamp_eklendi:[],kamp_kaldirildi:[],kamp_degisti:[]});
      const m=mergedMap.get(key);
      if(c.type==='price')           m.price=c;
      if(c.type==='stok')            m.stok=c;
      if(c.type==='kamp_eklendi')    m.kamp_eklendi.push(c);
      if(c.type==='kamp_kaldirildi') m.kamp_kaldirildi.push(c);
      if(c.type==='kamp_degisti')    m.kamp_degisti.push(c);
    });
    const mergedItems = Array.from(mergedMap.values());

    // %5 seçim (satış kullanıcısı) — en az 1, her zaman EN SON eleman zorunlu
    let randomSelected = null;
    let requiredCount  = mergedItems.length;
    if(isSatisUser && mergedItems.length > 1) {
      requiredCount = Math.max(1, Math.ceil(mergedItems.length * 0.05));
      // En son ürünü her zaman zorunlu yap (en alta inmeden geçemesin)
      const idxs = [...Array(mergedItems.length - 1).keys()].sort(() => Math.random() - 0.5);
      const selected = new Set(idxs.slice(0, requiredCount - 1));
      selected.add(mergedItems.length - 1); // son eleman her zaman zorunlu
      randomSelected = selected;
    } else if(isAdmin()) {
      // Admin: hiçbir satır tek tek zorunlu değil — "Tümünü Onayla" yeterli
      randomSelected = new Set(); // boş set → hiç satır zorunlu değil
    }

    const subLabel = isAdmin()
      ? `${mergedItems.length} değişim — Tümünü Onayla ile geçin`
      : `${requiredCount} tanesini onaylayın (en az %5)`;

    html += `<div class="section-block section-high">
      <div class="section-header section-header-high">
        <span class="sh-icon">⚠️</span>
        <div>
          <div class="sh-title">Önemli Değişimler</div>
          <div class="sh-sub">${subLabel}</div>
        </div>
      </div>
      <div class="section-items">`;

    mergedItems.forEach((m, mIdx) => {
      const isRequired = !randomSelected || randomSelected.has(mIdx);
      html += _renderMergedItem(m, mIdx, isRequired);
    });

    html += `</div></div>`;
  }

  list.innerHTML = html;

   // Header bandını güncelle (satış kullanıcısı için)
  _updateChangeBanner(mandItems.length, mergedMap_count(mandItems));

  _updateChangeBtn();

  const p = document.getElementById('change-popup');
  p.dataset.logKey = logKey || '';
  p.style.display = 'flex';
  p.classList.add('open');
}

function mergedMap_count(mandItems) {
  const s = new Set();
  mandItems.forEach(c => s.add(c.urun || c.new || '?'));
  return s.size;
}

function _updateChangeBanner(totalMand, uniqueUrun) {
  // Siyah başlık bandındaki bilgilendirme
  const sub = document.getElementById('change-header-sub');
  if(!sub) return;
  if(!isAdmin() && uniqueUrun > 0) {
    const req = Math.max(1, Math.ceil(uniqueUrun * 0.10));
    sub.textContent = uniqueUrun + ' önemli değişim — ' + req + ' tanesini onaylayın';
  } else if(isAdmin() && uniqueUrun > 0) {
    sub.textContent = uniqueUrun + ' önemli değişim · Tümünü işaretle ile geç';
  } else {
    sub.textContent = 'Değişimleri okuyun';
  }
}

function confirmSection(type, btn) {
  // "Okudum" butonuna basılınca bölümü kapat, butonu işaretle
  const block = btn.closest('.section-block');
  if(!block) return;
  btn.classList.add('scb-confirmed');
  btn.innerHTML = '<span class="scb-icon">✓</span> Okundu';
  btn.disabled = true;
  block.classList.add('section-confirmed');
  _doUpdateChangeBtn();
  haptic(12);
}

function toggleChangeItem(el) {
  const item = el.closest('.change-item');
  if(!item) return;
  const done = item.classList.toggle('change-item-done');
  el.textContent = done ? '✓' : '';
  el.classList.toggle('chk-done', done);
  _updateChangeBtn();
  haptic(8);
}

function toggleChangeItemRow(item) {
  // Zorunlu satıra herhangi bir yerden tıklayınca toggle
  if(!item.classList.contains('change-item-mandatory')) return;
  const chk = item.querySelector('.chk-box');
  if(chk) { toggleChangeItem(chk); return; }
  // chk yoksa direkt item toggle
  item.classList.toggle('change-item-done');
  _updateChangeBtn();
  haptic(8);
}

function _updateChangeBtn() {
  // DOM'un kesin hazır olması için hem sync hem async çalıştır
  _doUpdateChangeBtn();
  setTimeout(_doUpdateChangeBtn, 50);
}

function _doUpdateChangeBtn() {
  const btn = document.getElementById('change-close-btn');
  if(!btn) return;
  const lowSection = document.querySelector('#change-list .section-low');
  const lowConfirmed = !lowSection || lowSection.classList.contains('section-confirmed');
  const mandatoryLeft = document.querySelectorAll('#change-list .change-item-mandatory:not(.change-item-done)').length;
  const canClose = lowConfirmed && mandatoryLeft === 0;

  // Admin: "Tümünü Onayla" siyah bantta — kapatma butonu gizli
  const markAllBtn = document.getElementById('change-mark-all-btn');
  if(markAllBtn) markAllBtn.style.display = (isAdmin() && (mandatoryLeft > 0 || !lowConfirmed)) ? 'inline-flex' : 'none';

  // Kapatma butonu her iki kullanıcıda da GİZLİ — otomatik kapanır
  btn.style.display = 'none';

  // Durum bilgisi siyah banta yaz
  const sub = document.getElementById('change-header-sub');
  if(sub) {
    if(canClose) {
      sub.textContent = '';
      setTimeout(() => closeChangePopup(), 350);
    } else if(!lowConfirmed && mandatoryLeft > 0) {
      sub.innerHTML = '<span class="chg-sub-info">⬆ Önce bilgi bölümünü onaylayın</span>';
    } else if(!lowConfirmed) {
      sub.innerHTML = '<span class="chg-sub-info">⬆ Bilgi bölümünü onaylayın</span>';
    } else {
      sub.innerHTML = '<span class="chg-sub-info">' + mandatoryLeft + ' onay kaldı</span>';
    }
  }
}

function markAllChanges() {
  // Tüm zorunlu + readonly satırları işaretle
  document.querySelectorAll('#change-list .change-item-mandatory:not(.change-item-done), #change-list .change-item-readonly').forEach(item => {
    item.classList.add('change-item-done');
  });
  // Bilgi bölümü "Okudum" butonunu onayla
  document.querySelectorAll('.section-confirm-btn:not(.scb-confirmed)').forEach(btn => {
    confirmSection('low', btn);
  });
  haptic(18);
  _updateChangeBtn();
}

function closeChangePopup() {
  const p = document.getElementById('change-popup');
  const logKey = p.dataset.logKey;
  if(logKey) {
    const log = JSON.parse(localStorage.getItem(logKey) || '[]');
    let changed = false;
    log.forEach(e => { if(!e.shown) { e.shown = true; changed = true; } });
    if(changed) localStorage.setItem(logKey, JSON.stringify(log));
  }
  // Mevcut versiyonu seen'e ekle (henüz yoksa)
  const email = currentUser?.Email || 'guest';
  const seenKey = CHANGE_SEEN_KEY + email;
  const seen = JSON.parse(localStorage.getItem(seenKey) || '[]');
  const curVer = window._currentVersion || '';
  if(curVer && !seen.includes(curVer)) {
    seen.push(curVer);
    if(seen.length > 30) seen.splice(0, seen.length - 30);
    localStorage.setItem(seenKey, JSON.stringify(seen));
  }
  // seen güncellendikten SONRA Firebase'e yaz
  _fbSavePopupSeen();
  p.style.display = 'none';
  p.classList.remove('open');
  if(allProducts && allProducts.length) filterData();
}

function _fbSavePopupSeen() {
  if(!currentUser || !_db) return;
  const email = currentUser.Email;
  const today = new Date().toISOString().split('T')[0];
  const seenArr = JSON.parse(localStorage.getItem('aygun_change_seen_' + email) || '[]');
  const lastSeen = seenArr.length ? seenArr[seenArr.length - 1] : null;
  const now = new Date().toISOString();
  const local = JSON.parse(localStorage.getItem('analytics_local') || '{}');
  if(!local[today]) local[today] = {};
  if(!local[today][email]) local[today][email] = { logins: 0, proposals: 0, basketAdds: 0, sales: 0, products: {} };
  local[today][email].popupSeen = lastSeen;
  local[today][email].popupSeenTs = now;
  localStorage.setItem('analytics_local', JSON.stringify(local));
  // Firebase'e yaz — versiyonu da ekle
  if(_db) {
    const docId = email.replace(/[^a-zA-Z0-9]/g, '_') + '_' + today;
    setDoc(doc(_db, 'analytics', docId), {
      email, date: today,
      popupSeen: lastSeen,
      popupSeenTs: now,
      currentAppVer: window._currentVersion || ''
    }, { merge: true }).catch(() => {});
  }
}

// ─── SEPET LOGLAMA (Firebase sepet_loglari) ─────────────────────
// Firebase ücretsiz plan uyumlu: günde ~500 yazma, koleksiyon hafif tutulur
async function logSepet(islem, tutar, urunAdi) {
  if (!currentUser || !_db) return;
  try {
    await addDoc(collection(_db, 'sepet_loglari'), {
      personelId:  currentUser.Email,
      personelAd:  currentUser.Ad || currentUser.Email.split('@')[0],
      ts:          serverTimestamp(),
      islem,
      tutar:        tutar || 0,
      urun:         urunAdi || null,
      sepetAdet:    basket.length,
      tarih:        new Date().toISOString().split('T')[0],
      magazaTipi:   getMagazaTipi(),
      sepetTipi:    getSepetTipi()
    });
  } catch(e) { console.warn('logSepet:', e); }
}
// ─── SATIŞ HUNİSİ (Sales Funnel) ───────────────────────────────
// Müşteri oturumu sonucunu Firebase'e kaydet
// ─── FLOATING FEEDBACK BAR ──────────────────────────────────────
// Abaküs kapatılınca veya teklif tamamlanınca ekranda kalıcı bar çıkar.
// Kullanıcı seçim yapmadan bar kaybolmaz (sadece ✕ ile kapatılır → belirsiz kalır).
// Admin'de gösterilmez.

let _floatingBarActive = false;

function _showFloatingFeedback() {
  // Admin için floating bar yok
  if (isAdmin()) return;
  // Sepet boşsa gösterme (zaten clearBasket akışı var)
  if (!basket.length) return;
  // Zaten aktifse tekrar oluşturma
  if (_floatingBarActive) return;
  _floatingBarActive = true;

  // Mevcut bar varsa kaldır
  document.getElementById('_float-feedback')?.remove();

  const bar = document.createElement('div');
  bar.id = '_float-feedback';
  bar.style.cssText = [
    'position:fixed', 'bottom:0', 'left:0', 'right:0',
    'z-index:9998',
    'background:#0f172a',
    'color:#fff',
    'padding:14px 16px calc(14px + env(safe-area-inset-bottom,0px))',
    'display:flex', 'align-items:center', 'gap:10px',
    'box-shadow:0 -4px 24px rgba(0,0,0,0.35)',
    'animation:slideUpFeed .3s cubic-bezier(.16,1,.3,1)',
    'font-family:inherit'
  ].join(';');

  bar.innerHTML = `
    <div style="flex:1;font-size:.76rem;font-weight:600;color:rgba(255,255,255,.75)">
      Bu müşteri nasıl sonuçlandı?
    </div>
    <button onclick="_feedbackSelect('satis')"
      style="padding:9px 16px;background:#16a34a;color:#fff;border:none;border-radius:10px;
        font-family:inherit;font-size:.76rem;font-weight:800;cursor:pointer;
        transition:filter .12s;flex-shrink:0">
      ✅ Satıldı
    </button>
    <button onclick="_feedbackSelect('kacti')"
      style="padding:9px 16px;background:#dc2626;color:#fff;border:none;border-radius:10px;
        font-family:inherit;font-size:.76rem;font-weight:800;cursor:pointer;
        transition:filter .12s;flex-shrink:0">
      ❌ Kaçtı
    </button>
    <button onclick="_feedbackDismiss()"
      style="padding:9px 14px;background:rgba(255,255,255,.10);color:rgba(255,255,255,.7);
        border:1px solid rgba(255,255,255,.18);border-radius:10px;font-size:.72rem;font-weight:600;
        cursor:pointer;flex-shrink:0;font-family:inherit;white-space:nowrap">
      ← Sepete Dön
    </button>
  `;

  // Animasyon CSS (bir kez eklenir)
  if (!document.getElementById('_feed-css')) {
    const st = document.createElement('style');
    st.id = '_feed-css';
    st.textContent = `
      @keyframes slideUpFeed {
        from { transform:translateY(100%); opacity:0; }
        to   { transform:translateY(0);    opacity:1; }
      }
    `;
    document.head.appendChild(st);
  }

  document.body.appendChild(bar);
}

async function _feedbackSelect(sonuc) {
  // Bar'ı kapat
  _floatingBarActive = false;
  document.getElementById('_float-feedback')?.remove();
  if (sonuc === 'satis') {
    if (_intentLevel < 4) _intentLevel = 4;
    incrementDailyStat('satis_sayisi', 1).catch(() => {});
    await logSessionResult('satis', 'Floating bar - Satis');
    _doClearBasket();
    return;
  }

  // 'kacti' → ayPrompt yerine 4 butonlu neden paneli göster
  _showNedenPanel();
}

// 4 butonlu neden paneli — floating bar'ın devamı
function _showNedenPanel() {
  document.getElementById('_neden-panel')?.remove();

  const nedenler = [
    { ikon: '💸', metin: 'Fiyat Pahalı' },
    { ikon: '💳', metin: 'Taksit Uygun Değil' },
    { ikon: 'ℹ️', metin: 'Sadece Bilgi Aldı' },
    { ikon: '🤔', metin: 'Düşünmek İstiyor' },
    { ikon: '🏷️', metin: 'Rakip Daha Ucuz' },
    { ikon: '📦', metin: 'Ürün/Stok Yok' }
  ];

  const panel = document.createElement('div');
  panel.id = '_neden-panel';
  panel.style.cssText = [
    'position:fixed', 'bottom:0', 'left:0', 'right:0',
    'z-index:9999',
    'background:#0f172a',
    'padding:14px 16px calc(14px + env(safe-area-inset-bottom,0px))',
    'box-shadow:0 -4px 24px rgba(0,0,0,0.4)',
    'animation:slideUpFeed .25s cubic-bezier(.16,1,.3,1)',
    'font-family:inherit'
  ].join(';');

  const btnsHTML = nedenler.map(n =>
    '<button onclick="_nedenSec(&apos;' + n.metin + '&apos;)" style="' +
      'flex:1 1 30%;display:flex;flex-direction:column;align-items:center;gap:5px;' +
      'padding:10px 6px;background:rgba(255,255,255,.08);color:#fff;border:1.5px solid rgba(255,255,255,.15);' +
      'border-radius:12px;font-family:inherit;font-size:.66rem;font-weight:700;cursor:pointer;' +
      'transition:background .12s;min-width:0">' +
      '<span style="font-size:1.2rem">' + n.ikon + '</span>' +
      '<span style="text-align:center;line-height:1.2">' + n.metin + '</span>' +
    '</button>'
  ).join('');

  panel.innerHTML =
    '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">' +
      '<span style="font-size:.72rem;font-weight:700;color:rgba(255,255,255,.6);text-transform:uppercase;letter-spacing:.06em">Neden kaçtı?</span>' +
      '<button title="Vazgeç — kayıt oluşmaz" onclick="_nedenVazgec()" style="background:rgba(255,255,255,.1);border:none;color:rgba(255,255,255,.5);' +
        'border-radius:50%;width:26px;height:26px;font-size:.72rem;cursor:pointer;font-family:inherit">✕</button>' +
    '</div>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap">' + btnsHTML + '</div>';

  document.body.appendChild(panel);
}

// V11.97: neden seçmeden kapatılırsa kaçış "Belirtilmedi" diye KAYDEDİLMEZ (sonuç belirsiz kalır)
function _nedenVazgec() { document.getElementById('_neden-panel')?.remove(); _feedbackDismiss(); }
window._nedenVazgec = _nedenVazgec;
async function _nedenSec(neden) {
  if (!neden) { _nedenVazgec(); return; }
  document.getElementById('_neden-panel')?.remove();
  await logSessionResult('kacti', neden);
  _doClearBasket();
}

function _feedbackDismiss() {
  _floatingBarActive = false;
  document.getElementById('_float-feedback')?.remove();
  // Seçim yapılmadı → sonuç 'belirsiz' olarak kalır, kaçtı SAYILMAZ
  // intentLevel ve diğer veriler funnel_logs'a gitmez
  console.log('📊 Floating bar kapatıldı — sonuç belirsiz kaldı');
}

async function logSessionResult(sonuc, neden) {
  if (!currentUser || !_db) return;
  // Sepet boşsa ama blur açıldıysa: 'kacti' loglanabilir
  // Sepet boşsa ve blur da yoksa: hiç loglama
  const _blurCount = Object.keys(_sessionData.blurUrunler||{}).length;

  if (basket.length === 0 && sonuc !== 'kacti') return;
  if (basket.length === 0 && sonuc === 'kacti' && _blurCount === 0) return; // blur yoksa anlamsız

  // localStorage'dan güncel session datasını al (kaçış korumasında yazdık)
  try { const sd = JSON.parse(localStorage.getItem('_sd')||'{}');
    if (sd.searches)       _sessionData.searches       = sd.searches;
    if (sd.revealedPrices) _sessionData.revealedPrices = sd.revealedPrices;
  } catch (e) { /* yoksay */ }

  // toplamTutar: sepetten hesapla; sepet boşsa blurUrunler üzerinden allProducts'tan tahmini değer topla
  let toplamTutar = basket.reduce((s,i)=>s+(i.nakit-(i.itemDisc||0)),0);
  if (toplamTutar === 0 && sonuc === 'kacti' && Object.keys(_sessionData.blurUrunler||{}).length > 0) {
    // Blur açılan ürünlerin nakit fiyatlarını topla (kayıp potansiyeli tahmini)
    Object.keys(_sessionData.blurUrunler).forEach(urunAdi => {
      const p = (window._cachedUrunler || allProducts).find(pr => {
        const k = Object.keys(pr).find(kk => (kk||'').toLowerCase() === 'urun');
        return k && pr[k] === urunAdi;
      });
      if (p) toplamTutar += parseFloat(p.Nakit || p.nakit || 0);
    });
  }
  const sure = _sessionData.startTime ? Math.round((Date.now()-_sessionData.startTime)/1000) : 0;

  // ✅ DÜZELTİLMİŞ KISIM: Sepet kategorisi (Bundle puanlama)
  // Artık ürün çeşitliliğine (benzersiz ürün sayısı) göre puanlama yapılıyor
  // Aynı üründen 3 tane eklemek "Altın" sayılmaz, farklı ürünler gerekir
  const benzersizUrunSayisi = new Set(basket.filter(i => !i._hizmet).map(i => i.urun)).size;   // V11.89: sigorta hizmet satırı ürün sayılmaz
  const sepetKategorisi = benzersizUrunSayisi >= 3 ? 'Altin' : 
                          benzersizUrunSayisi === 2 ? 'Gumus' : 'Standart';
  
  // Eski kod için referans: const sepetDerini = basket.filter(i => !i._hizmet).length;
  // Not: "derinlik" alanına hala toplam ürün adedi yazılıyor (istatistik için)
  const sepetDerini = basket.length;

  // Bundle kontrolü — açıklamalı ürün var mı? (Bu kısım değişmedi)
  const bundleUrunler = basket.filter(i => {
    const urun = allProducts.find(p=>p.Kod===i.kod);
    const ac   = (urun?.Aciklama || i.aciklama || '').toLowerCase();
    return ac && ac !== '-' && ac !== 'nan' && ac.trim() !== '';
  });
  const _sigVar = basket.some(i => !i._hizmet && sigortaSecenekleri(i).length > 0), _sigYapildi = basket.some(i => i._hizmet);   // V11.89: sigorta fırsatı / satışı bundle sayılır
  const bundleVarMi   = bundleUrunler.length > 0 || _sigVar;
  const bundleYapildi = bundleVarMi && (benzersizUrunSayisi > 1 || _sigYapildi);  // ✅ bundle kontrolü de benzersiz sayıya göre

  // ✅ DÜZELTİLMİŞ: funnelRol - admin kendi kategorisinde
  let funnelRol = 'saha';
  if (currentUser.Rol === 'satis') funnelRol = 'saha';
  else if (currentUser.Rol === 'destek') funnelRol = 'destek';
  else if (currentUser.Rol === 'admin') funnelRol = 'admin';
  else funnelRol = 'saha';

  try {
    // UTC+3 (Europe/Istanbul) formatında tarih/saat hesapla
    // İstanbul saatini Intl.DateTimeFormat ile kesin hesapla
    // toLocaleString('en-US') bazı ortamlarda yanlış olabilir
    const _now = new Date();
    const _dtf = new Intl.DateTimeFormat('tr-TR', {
      timeZone: 'Europe/Istanbul',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', weekday: 'short',
      hour12: false
    });
    const _parts = Object.fromEntries(
      _dtf.formatToParts(_now)
        .filter(p => p.type !== 'literal')
        .map(p => [p.type, p.value])
    );
    const _tarih = _parts.year + '-' + _parts.month + '-' + _parts.day;
    // weekday kısa Türkçe → sayıya çevir (Paz=0 Pzt=1 ... Cts=6)
    const _weekdayMap = {'Paz':0,'Pzt':1,'Sal':2,'Çar':3,'Per':4,'Cum':5,'Cmt':6};
    const _gun  = _weekdayMap[_parts.weekday] ?? _now.getDay();
    const _saat = parseInt(_parts.hour, 10); // 0-23 İstanbul saati

    await addDoc(collection(_db, 'funnel_logs'), {
      personelId:      currentUser.Email,
      personelAd:      currentUser.Ad || currentUser.Email.split('@')[0],
      funnelRol:       funnelRol,
      magazaTipi:      getMagazaTipi(),
      sepetTipi:       getSepetTipi(),
      ts:              serverTimestamp(),
      tarih:           _tarih,
      gun:             _gun,
      saat:            _saat,
      sonuc,
      neden:           neden || '',
      derinlik:        sepetDerini,           // Toplam ürün adedi (istatistik için)
      benzersizUrun:   benzersizUrunSayisi,   // ✅ YENİ: Benzersiz ürün sayısı
      sepetKategorisi,                         // 'Altin' | 'Gumus' | 'Standart' (artık çeşitliliğe göre)
      toplamTutar,
      sure,
      sepetAcikKaldi:  sure > 1800,
      bundleVarMi,
      bundleYapildi,
      // Intent Scoring
      intentLevel:        _intentLevel,   // 1:blur 2:blur+sepet 3:abakus 4:teklif
      benzersizBlurSayisi: Object.keys(_sessionData.blurUrunler || {}).length,

      bakilanFiyatlar: _sessionData.revealedPrices || [],
      aramalar:        _sessionData.searches       || [],
      zincir:          abakusSelection?.zincir || null,
      kart:            abakusSelection?.kart   || null,
      taksit:          abakusSelection?.taksit || null,
      indirimVarMi:    discountAmount > 0 || basket.some(i=>i.itemDisc>0),
      ekIndirim:       abakusSelection?.ekIndirim || 0,
      pazarlikNotu:    (document.getElementById('ab-pazarlik-notu')?.value || '').trim(),
      urunler:         basket.map(i=>({urun:i.urun,nakit:i.nakit,itemDisc:i.itemDisc||0})),

      // ── Gam Bazlı Analiz Alanları ─────────────────────────────
      // Sepete eklenen ürün adları
      sepeteEklenenUrunler: basket.map(i => i.urun),

      // Fiyatı sorulup sepete eklenmeyen ürünler
      // (blur açıldı ama sepette yok)
      alinmayanUrunler: (_sessionData.revealedPrices || []).filter(
        u => !basket.some(b => b.urun === u)
      ),

      // Gam bazlı özet { 'Klima': { sorulan:3, alinan:1 }, ... }
      // Ürün ısı haritası için blur verisi — ürün odağı
      // gamAnaliz kaldırıldı: ürün bazlı analiz daha doğru
      blurUrunListesi: Object.keys(_sessionData.blurUrunler || {})
    });
  } catch(e) { console.warn('logSessionResult:', e); }
}

function logAnalytics(action, detail) {
  if(!currentUser) return;
  const today = new Date().toISOString().split('T')[0];
  const email = currentUser.Email;
  const local = JSON.parse(localStorage.getItem('analytics_local')||'{}');
  if(!local[today]) local[today] = {};
  if(!local[today][email]) local[today][email] = {
    logins: 0, proposals: 0, basketAdds: 0, sales: 0, products: {},
    basketSessions: 0,
    loginTimes: [], basketTimes: []
  };
  const rec = local[today][email];
  if(action === 'login') {
    rec.logins++;
    if(!rec.loginTimes) rec.loginTimes = [];
    rec.loginTimes.push(new Date().getHours());
    if(rec.loginTimes.length > 20) rec.loginTimes = rec.loginTimes.slice(-20);
  }
  if(action === 'proposal') rec.proposals++;
  if(action === 'sale')     rec.sales++;
  if(action === 'basketSession') {
    rec.basketSessions = (rec.basketSessions || 0) + 1;
  }
  if(action === 'addToBasket') {
    rec.basketAdds++;
    if(!rec.basketTimes) rec.basketTimes = [];
    rec.basketTimes.push(new Date().getHours());
    if(rec.basketTimes.length > 100) rec.basketTimes = rec.basketTimes.slice(-100);
    if(detail) rec.products[detail] = (rec.products[detail]||0)+1;
  }
  localStorage.setItem('analytics_local', JSON.stringify(local));
  _fbWriteAnalytics(email, today, rec);
}

async function _fbWriteAnalytics(email, today, rec) {
  if(!_db) return;
  try {
    const docId = email.replace(/[^a-zA-Z0-9]/g,'_') + '_' + today;
    await setDoc(doc(_db, 'analytics', docId), { email, date: today, magazaTipi: getMagazaTipi(), sepetTipi: getSepetTipi(), ...rec }, { merge: true });
  } catch(e) { /* sessiz */ }
}

async function loadAnalyticsData() {
  const local = JSON.parse(localStorage.getItem('analytics_local')||'{}');
  if(window._fbAnalytics && Object.keys(window._fbAnalytics).length > 0) {
    const merged = JSON.parse(JSON.stringify(local));
    Object.values(window._fbAnalytics).forEach(fbRec => {
      const date  = fbRec.date;
      const email = fbRec.email;
      if(!date || !email) return;
      const hasAnalytics = (fbRec.logins != null) || (fbRec.proposals != null) || (fbRec.sales != null);
      if(!hasAnalytics) return;

      if(!merged[date]) merged[date] = {};
      const existing = merged[date][email] || {};
      merged[date][email] = {
        logins:      (fbRec.logins      || 0) + (existing.logins      || 0),
        proposals:   (fbRec.proposals   || 0) + (existing.proposals   || 0),
        sales:       (fbRec.sales       || 0) + (existing.sales       || 0),
        basketAdds:  (fbRec.basketAdds || 0) + (existing.basketAdds || 0),
        basketSessions: (fbRec.basketSessions || 0) + (existing.basketSessions || 0),
        basketTimes: [...(fbRec.basketTimes||[]), ...(existing.basketTimes||[])].slice(-200),
        products:    Object.assign({}, existing.products || {}, fbRec.products || {}),
        loginTimes:  fbRec.loginTimes || existing.loginTimes || [],
        popupSeen:   fbRec.popupSeen  || existing.popupSeen  || null,
        currentAppVer: fbRec.currentAppVer || existing.currentAppVer || '',
      };
    });
    return merged;
  }
  return local;
}


// ─── SEPET ANALİZ (Özet Panel İçin Kompakt Versiyon) ─────────────

async function loadSepetAnaliz() {
  if (window.Analiz && window.Analiz.bugunKart && document.getElementById('analiz-bugun')) return window.Analiz.bugunKart('analiz-bugun');   // V12.15
  const cont = document.getElementById('analiz-konteynir');
  if (!cont) return;
  cont.innerHTML = '<div class="admin-empty" style="padding:12px">⏳ Analiz yükleniyor…</div>';

  try {
    // Son 30 günlük veri: hybrid fetcher (ham bugün/dün + özet öncesi)
    const _30gunBas = _istanbulTarih(new Date(Date.now() - 30 * 86400000));
    const _30gunBit = _istanbulTarih(new Date());
    const logs = await _fetchFunnelHybrid(_30gunBas, _30gunBit);

    // fiyat_bakislari — blur açılış saatleri
    const blurSnap = await getDocs(query(collection(_db,'fiyat_bakislari'), limit(1500))); // Rev 11.8: sınırsız okuma kapatıldı
    const blurKayitlar = []; blurSnap.forEach(d => blurKayitlar.push(d.data()));

    if (!logs.length && !blurKayitlar.length) {
      cont.innerHTML = '<div class="admin-empty" style="padding:16px">📭 Henüz veri yok.</div>';
      return;
    }

    // ── Saatlik yoğunluk: Sepet (satis+kacti) vs Blur (sadece fiyat)
    const saatSepet = Array(24).fill(0);
    const saatKacti = Array(24).fill(0);
    const saatSatis = Array(24).fill(0);
    logs.forEach(l => {
      const h = l.saat ?? (l.ts?.toDate ? l.ts.toDate().getHours() : -1);
      if (h < 0) return;
      saatSepet[h]++;
      if (l.sonuc === 'kacti' || l.sonuc === 'Kacti') saatKacti[h]++;
      if (l.sonuc === 'satis' || l.sonuc === 'Satis') saatSatis[h]++;
    });

    // Blur oturumları — anlık fiyat_bakislari koleksiyonundan
    // (Her personel için son güncelleme saatini al)
    const saatBlur = Array(24).fill(0);
    blurKayitlar.forEach(b => {
      if (b.lastSeen?.toDate) saatBlur[b.lastSeen.toDate().getHours()]++;
    });

    // ── KPI'lar
    const totN  = logs.length;
    const totS  = logs.filter(l => l.sonuc==='satis'||l.sonuc==='Satis').length;
    const totK  = logs.filter(l => l.sonuc==='kacti'||l.sonuc==='Kacti').length;
    const totB  = blurKayitlar.length;
    const donusum = totN === 0 ? 0 : ((totS/totN)*100).toFixed(1);

    // En yoğun saat (sepet)
    const enSaat = saatSepet.indexOf(Math.max(...saatSepet));
    const enBlurSaat = saatBlur.indexOf(Math.max(...saatBlur,0));

    // ── Saatlik harita — CSS bar (Chart.js gerektirmez, daha hafif)
    const saatMax = Math.max(...saatSepet.map((v,h) => v + saatBlur[h]), 1);
    const saatHtml = [...Array(24).keys()].map(h => {
      const topSepet = saatSepet[h];
      const topBlur  = saatBlur[h];
      const wS = Math.round(topSepet / saatMax * 100);
      const wB = Math.round(topBlur  / saatMax * 100);
      const wSatis = topSepet===0?0:Math.round(saatSatis[h]/topSepet*wS);
      const wKacti = Math.max(0, wS - wSatis);
      return `<div style="display:flex;align-items:center;gap:4px;margin-bottom:2px;font-size:.58rem">
        <span style="min-width:24px;color:var(--text-3);text-align:right">${h<10?'0'+h:h}</span>
        <div style="flex:1;height:11px;border-radius:5px;overflow:hidden;background:#f1f5f9;display:flex">
          <div style="width:${wSatis}%;background:#16a34a;height:100%"></div>
          <div style="width:${wKacti}%;background:#dc2626;height:100%"></div>
          <div style="width:${wB}%;background:#f59e0b55;height:100%"></div>
        </div>
        <span style="min-width:14px;color:var(--text-3);font-size:.54rem">${topSepet+topBlur||''}</span>
      </div>`;
    }).join('');

    // ── Blur → Sepet Dönüşüm (kaç blur açılıp sonra sepete eklendi?)
    let blurSepet = 0, blurKacti = 0;
    logs.forEach(l => {
      if ((l.bakilanFiyatlar||[]).length > 0) {
        if (l.sonuc==='satis'||l.sonuc==='Satis') blurSepet++;
        if (l.sonuc==='kacti'||l.sonuc==='Kacti') blurKacti++;
      }
    });

    cont.innerHTML = `
      <!-- KPI'lar -->
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:5px;padding:8px 10px 10px;border-bottom:1px solid var(--border)">
        <div style="text-align:center">
          <div style="font-size:1.1rem;font-weight:800;color:#16a34a">${totS}</div>
          <div style="font-size:.58rem;color:var(--text-3)">Satış</div>
        </div>
        <div style="text-align:center">
          <div style="font-size:1.1rem;font-weight:800;color:#dc2626">${totK}</div>
          <div style="font-size:.58rem;color:var(--text-3)">Kaçan</div>
        </div>
        <div style="text-align:center">
          <div style="font-size:1.1rem;font-weight:800;color:#2563eb">${donusum}%</div>
          <div style="font-size:.58rem;color:var(--text-3)">Dönüşüm</div>
        </div>
        <div style="text-align:center">
          <div style="font-size:1.1rem;font-weight:800;color:#f59e0b">${totB}</div>
          <div style="font-size:.58rem;color:var(--text-3)">Blur Otur.</div>
        </div>
      </div>

      <!-- Blur → Sepet dönüşüm özeti -->
      <div style="padding:6px 10px 8px;border-bottom:1px solid var(--border);font-size:.68rem;display:flex;gap:8px;flex-wrap:wrap">
        <span style="background:#f0fdf4;border-radius:6px;padding:3px 8px;color:#16a34a;font-weight:700">
          👁→🛒 ${blurSepet} satış (fiyat baktı, aldı)
        </span>
        <span style="background:#fef2f2;border-radius:6px;padding:3px 8px;color:#dc2626;font-weight:700">
          👁→❌ ${blurKacti} kaçan (fiyat baktı, gitti)
        </span>
        <span style="background:#fffbeb;border-radius:6px;padding:3px 8px;color:#92400e;font-weight:700">
          👁 ${totB} aktif blur oturumu
        </span>
      </div>

      <!-- Saatlik harita -->
      <div style="padding:8px 10px 4px">
        <div style="font-size:.62rem;font-weight:700;color:var(--text-3);margin-bottom:3px;text-transform:uppercase;letter-spacing:.05em">📊 Operasyonel İş Yükü (Aktivite)</div>
        <div style="font-size:.56rem;color:var(--text-3);margin-bottom:5px">Mağazadaki aktivite — fiyat sorgulama ve sepet hareketleri</div>
        <div style="display:flex;gap:8px;font-size:.58rem;margin-bottom:5px">
          <span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:#16a34a;margin-right:2px"></span>Satış</span>
          <span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:#dc2626;margin-right:2px"></span>Kaçan</span>
          <span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:#f59e0b55;border:1px solid #f59e0b;margin-right:2px"></span>Blur</span>
        </div>
        ${saatHtml}
        <div style="font-size:.6rem;color:var(--text-3);margin-top:6px">
          En yoğun saat: <b>${enSaat}:00</b> · En çok blur: <b>${enBlurSaat}:00</b>
        </div>
      </div>
    `;

    // EventBus: analiz güncellendi
    EventBus.emit(EV.UI_REFRESH, { panel: 'sepetAnaliz' });

  } catch (e) {
    console.error('loadSepetAnaliz:', e);
    cont.innerHTML = `<div class="admin-empty" style="padding:12px;color:#dc2626">⚠️ Veri çekilemedi: ${e.message}</div>`;
  }
}

// EventBus tarafından tetiklenen hafif yenileme (Chart gerektirmez)
function _renderSepetAnalizHeatmap() {
  const cont = document.getElementById('analiz-konteynir');
  if (!cont) return;
  loadSepetAnaliz(); // debounce opsiyonel
}

// ✅ YENİ: Funnel filtreleme için yardımcı fonksiyon (global)
// ✅ YENİ: Funnel filtreleme için yardımcı fonksiyon (global)
window.setFunnelFilter = function(filter) {
  const cont = document.getElementById('funnel-analiz-konteynir');
  if (cont) cont.dataset.funnelFiltre = filter;
  document.querySelectorAll('.funnel-filter-btn').forEach(btn => {
    const isActive = btn.dataset.filter === filter;
    btn.style.borderColor = isActive ? 'var(--red)' : 'var(--border)';
    btn.style.background  = isActive ? 'var(--red)' : 'var(--surface)';
    btn.style.color       = isActive ? '#fff' : 'var(--text-2)';
  });
  if (typeof loadFunnelAnaliz === 'function') loadFunnelAnaliz(null, true);
};

window.setMagazaFiltre = function(filtre) {
  const cont = document.getElementById('funnel-analiz-konteynir');
  if (cont) cont.dataset.magazaFiltre = filtre;
  document.querySelectorAll('.magaza-filter-btn').forEach(btn => {
    const isActive = btn.dataset.magaza === filtre;
    btn.style.borderColor = isActive ? '#2563eb' : 'var(--border)';
    btn.style.background  = isActive ? '#2563eb' : 'var(--surface)';
    btn.style.color       = isActive ? '#fff' : 'var(--text-2)';
  });
  if (typeof loadFunnelAnaliz === 'function') loadFunnelAnaliz(null, true);
};

// Tarih aralığı hızlı seçim
window.setTarihAralik = function(tip) {
  const cont = document.getElementById('funnel-analiz-konteynir');
  if (!cont) return;
  // ✅ DÜZELTME: Artık tarayıcının yerel saat dilimine bağımlı Date metodları
  // (getFullYear/getMonth/getDate) KULLANILMIYOR. Tüm hesap Istanbul tarih
  // string'i üzerinden yapılıyor — _fetchFunnelHybrid ile AYNI "bugün" tanımı.
  const bugunStr = _bugunIstanbul();
  let basStr, bitGosterimStr;
  if (tip === 'bugun') {
    // "Bugün" artık dünü gösterir — özet dün gece oluşur
    basStr = _istanbulTarihEkle(bugunStr, -1);
    bitGosterimStr = basStr;
  } else if (tip === 'hafta') {
    basStr = _istanbulTarihEkle(bugunStr, -6);
    bitGosterimStr = bugunStr;
  } else if (tip === '30') {
    basStr = _istanbulTarihEkle(bugunStr, -29);
    bitGosterimStr = bugunStr;
  } else if (tip === '90') {
    basStr = _istanbulTarihEkle(bugunStr, -89);
    bitGosterimStr = bugunStr;
  } else if (tip === '365') {
    basStr = _istanbulTarihEkle(bugunStr, -364);
    bitGosterimStr = bugunStr;
  } else if (tip === 'tumveri') {
    // Tüm veri: uygulama başlangıcından bugüne (5 yıl geriye kadar)
    basStr = _istanbulTarihEkle(bugunStr, -365 * 5);
    bitGosterimStr = bugunStr;
  }
  if (basStr && bitGosterimStr) {
    // Firebase sorgusu için bitGosterim+1 gün kullanılır (gece 00:00 sınırı)
    const bitQueryStr = _istanbulTarihEkle(bitGosterimStr, 1);
    cont.dataset.tarihBas = basStr;
    cont.dataset.tarihBit = bitGosterimStr; // ✅ görüntüde doğru tarih
    cont.dataset.tarihBitQuery = bitQueryStr; // Firebase için +1 gün

    const inpBas = document.getElementById('funnel-tarih-bas');
    const inpBit = document.getElementById('funnel-tarih-bit');
    if (inpBas) inpBas.value = basStr;
    if (inpBit) inpBit.value = bitGosterimStr;
  }
  cont.dataset.tarihTip = tip;
  document.querySelectorAll('.tarih-hizli-btn').forEach(btn => {
    const isActive = btn.dataset.tip === tip;
    btn.style.background  = isActive ? '#0f172a' : 'var(--surface)';
    btn.style.color       = isActive ? '#fbbf24' : 'var(--text-2)';
    btn.style.borderColor = isActive ? '#0f172a' : 'var(--border)';
  });
  if (typeof loadFunnelAnaliz === 'function') loadFunnelAnaliz(null, true);
};

window.setTarihManuel = function() {
  const cont = document.getElementById('funnel-analiz-konteynir');
  if (!cont) return;
  const inpBas = document.getElementById('funnel-tarih-bas');
  const inpBit = document.getElementById('funnel-tarih-bit');
  if (!inpBas?.value || !inpBit?.value) return;
  cont.dataset.tarihBas = inpBas.value;
  cont.dataset.tarihBit = inpBit.value;
  cont.dataset.tarihBitQuery = ''; // manuel girişte sorguda aynı tarih kullanılır
  cont.dataset.tarihTip = 'ozel';
  document.querySelectorAll('.tarih-hizli-btn').forEach(btn => {
    btn.style.background  = 'var(--surface)';
    btn.style.color       = 'var(--text-2)';
    btn.style.borderColor = 'var(--border)';
  });
  // Uygula butonunu gizle
  const uygulaBtn = document.getElementById('funnel-uygula-btn');
  if (uygulaBtn) uygulaBtn.style.display = 'none';
  if (typeof loadFunnelAnaliz === 'function') loadFunnelAnaliz(null, true);
};

// Manuel tarih inputu değişince Uygula butonunu göster
window._onTarihInputChange = function() {
  const btn = document.getElementById('funnel-uygula-btn');
  if (btn) {
    btn.style.display = 'block';
    btn.style.animation = 'none';
    btn.offsetHeight; // reflow
    btn.style.animation = 'fadeIn .15s ease';
  }
};

// ── Haftalık Bilgi Paylaş ─────────────────────────────────────
window.paylasBilgi = function() {
  const cont = document.getElementById('funnel-analiz-konteynir');
  if (!cont) return;

  const s = window._funnelCache;
  if (!s) {
    navigator.clipboard.writeText('Veri henüz yüklenmedi — Personel Analizi sayfasını açın.').catch(() => {});
    return;
  }

  const tarihBas    = cont.dataset.tarihBas || '';
  const tarihBit    = cont.dataset.tarihBit || '';
  const aktifFiltre = s.aktifFiltre || cont.dataset.funnelFiltre || 'saha';
  const aktifMagaza = s.aktifMagaza || cont.dataset.magazaFiltre || 'hepsi';
  // gosterimLabel zaten _funnelCache'e kondu — doğrudan kullan
  const tarihStr = s.gosterimLabel || (tarihBas
    ? (tarihBit && tarihBit !== tarihBas ? `${tarihBas} – ${tarihBit}` : tarihBas)
    : 'Son 7 Gün');

  // ── Bugünün adı + haftanın gün numarası
  const haftaGunleri = ['Pazar','Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi'];
  const bugunAdi = haftaGunleri[new Date().getDay()];

  // ── Personel sıralaması (satış oranına göre)
  const pMap = s.pMap || {};
  // aktifFiltre: 'saha' | 'destek' | 'admin' | 'hepsi'
  // pMap zaten filtrelenmiş logs'tan oluştu — rol filtresi tekrar uygulamaya gerek yok
  // sadece toplam > 0 olanları al (boş kayıtlar olmasın)
  const pSirali = Object.values(pMap)
    .filter(p => p.toplam > 0)
    .sort((a, b) => {
      const oA = a.toplam > 0 ? a.satis / a.toplam : 0;
      const oB = b.toplam > 0 ? b.satis / b.toplam : 0;
      return oB - oA;
    });

  // ── Genel mağaza metrikleri
  const totN  = s.totN  || 0;
  const totS  = s.totS  || 0;
  const totK  = s.totK  || 0;
  const donPct = totN > 0 ? ((totS / totN) * 100).toFixed(1) : '0.0';
  const mom   = parseFloat(s.momOturum || 0);
  const momStr = mom > 0 ? `📈 +${mom}% ↑` : mom < 0 ? `📉 ${mom}% ↓` : `➡️ değişim yok`;

  // ── En iyi / en zayıf personel
  const enIyi  = pSirali[0];
  const enZayif = pSirali[pSirali.length - 1];

  // ── L3 kapanış (abaküs) verisi
  const l3D   = s.l3Toplam  || 0;
  const l3S   = s.l3Satis   || 0;
  const l3Pct = l3D > 0 ? Math.round((l3S / l3D) * 100) : 0;
  const l3Kay = s.l3KayipCiro || 0;

  // ── Momentum karşılaştırma
  const s7S = s.s7S || (s.son7Logs || []).filter(l => l.sonuc === 'satis').length;
  const o7S = s.o7S || (s.onc7Logs || []).filter(l => l.sonuc === 'satis').length;
  const satMom = o7S > 0 ? ((s7S - o7S) / o7S * 100).toFixed(1) : null;
  const satMomStr = satMom !== null
    ? (parseFloat(satMom) > 0 ? `📈 +${satMom}% ↑` : `📉 ${satMom}% ↓`)
    : '—';

  // ── Fırsat kaybı uyarısı (L3 kaçan + yüksek kaçma oranı)
  const kacmaUyari = totN > 0 && (totK / totN) > 0.50
    ? `⚠️ Bu hafta müşterilerin %${((totK/totN)*100).toFixed(0)}'i kaçtı — fiyat itirazı odak noktası olmalı.`
    : null;

  // ── Personel satırları (max 8 kişi, özlü format)
  const rozEmo = oran => oran >= 70 ? '🥇' : oran >= 45 ? '🥈' : oran >= 25 ? '🥉' : '📌';
  const pSatirlari = pSirali.slice(0, 8).map((p, i) => {
    const oran = p.toplam > 0 ? Math.round((p.satis / p.toplam) * 100) : 0;
    const mag  = p.magazaTipi ? ` [${p.magazaTipi}]` : '';
    const l3   = p.l3Giris > 0 ? `, Abaküs %${Math.round(p.l3Satis/p.l3Giris*100)}` : '';
    const bun  = p.bundleFirsat > 0 ? `, Bundle %${Math.round(p.bundleYapilan/p.bundleFirsat*100)}` : '';
    const trend = i === 0 ? ' ⭐' : i === pSirali.length - 1 && pSirali.length > 1 ? ' 👀' : '';
    return `${i + 1}. ${rozEmo(oran)} *${p.ad}*${mag}: %${oran} (${p.satis}/${p.toplam})${l3}${bun}${trend}`;
  }).join('\n');

  // ── Stratejik tavsiye seçimi (en kritik 2 öneri)
  const tavsiyeler = [];
  if (l3D > 0 && l3Pct < 40) {
    tavsiyeler.push(`💡 Abaküs kapanışı zayıf (%${l3Pct}) — fiyat sunumunu güçlendirin.`);
  }
  if (enZayif && enZayif.toplam >= 5) {
    const zOran = Math.round(enZayif.satis / enZayif.toplam * 100);
    tavsiyeler.push(`💡 ${enZayif.ad} odak noktası — %${zOran} dönüşüm, birebir koçluk önerilir.`);
  }
  if (enIyi && enIyi.toplam >= 5) {
    const iOran = Math.round(enIyi.satis / enIyi.toplam * 100);
    tavsiyeler.push(`💡 ${enIyi.ad} bu hafta zirvede (%${iOran}) — tekniği ekiple paylaşılsın.`);
  }
  if (l3Kay > 50000) {
    tavsiyeler.push(`💡 Abaküs'te ${(l3Kay/1000).toFixed(0)}k₺ fırsat kaçtı — kapanış pratiği öncelik.`);
  }
  const tavsiyeSatiri = tavsiyeler.slice(0, 2).join('\n');

  // ── Metin oluştur
  // Filtre etiketleri
  const rolEtiket = { saha:'👷 Saha', destek:'🖥️ Destek', admin:'👑 Admin', hepsi:'🌐 Tümü' }[aktifFiltre] || aktifFiltre;
  const magEtiket = !aktifMagaza || aktifMagaza === 'hepsi' ? '🏬 Tüm Mağazalar'
    : aktifMagaza === 'AVM' ? '🏬 AVM' : aktifMagaza === 'CARSI' ? '🏪 Çarşı' : aktifMagaza;

  const metin = [
    `📊 *HAFTALIK PERSONEL ANALİZİ*`,
    `📅 ${tarihStr} | ${bugunAdi}`,
    `🔍 ${rolEtiket} · ${magEtiket}`,
    ``,
    `🏪 *GENEL TABLO*`,
    `• Toplam Müşteri: *${totN}* | Satış: *${totS}* | Kaçan: *${totK}*`,
    `• Dönüşüm Oranı: *%${donPct}*`,
    `• Oturum Trendi: ${momStr}`,
    `• Satış Trendi (7 gün): ${satMomStr} (${s7S} → ${o7S})`,
    ``,
    `👥 *PERSONEL SIRALAMASI*`,
    pSatirlari || '— Veri yok',
    ``,
    `🎯 *ABAKÜS KAPANIŞ*`,
    `• Kapanış Oranı: *%${l3Pct}* (${l3S}/${l3D} fırsat)`,
    l3Kay > 0 ? `• Kaçırılan Ciro: *${(l3Kay/1000).toFixed(0)}k ₺*` : null,
    ``,
    kacmaUyari || null,
    kacmaUyari ? `` : null,
    tavsiyeSatiri ? `📌 *STRATEJİK TAVSİYELER*` : null,
    tavsiyeSatiri || null,
    ``,
    `_Aygün AVM Teknoloji Merkezi · ${new Date().toLocaleDateString('tr-TR')}_`
  ].filter(s => s !== null).join('\n');

  // ── Gönder / Kopyala
  const btn = cont.querySelector('button[onclick="paylasBilgi()"]');
  const _resetBtn = () => { if (btn) { btn.textContent = '✅ Kopyalandı'; setTimeout(() => btn.innerHTML = '📤 Haftalık Bilgi', 2500); } };

  if (navigator.share) {
    navigator.share({ text: metin }).catch(() => {
      navigator.clipboard.writeText(metin).then(_resetBtn).catch(() => prompt('Kopyalayın:', metin));
    });
  } else {
    navigator.clipboard.writeText(metin).then(_resetBtn).catch(() => prompt('Kopyalayın:', metin));
  }
};

// ═══════════════════════════════════════════════════════════════
//  SATIŞ HUNİSİ ANALİZ — Aggregation Mimarisi
//  Ham log → günlük özet (daily_funnel_summary) sistemi.
//  Spark planı kota tasarrufu: 3.000 okuma/analiz → 30 okuma/analiz.
//  90 gün/yıllık/her türlü aralık limitssiz desteklenir.
// ═══════════════════════════════════════════════════════════════

// ── Yardımcı: İstanbul tarih string'i (YYYY-MM-DD) ───────────
function _istanbulTarih(d) {
  const dtf = new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric', month: '2-digit', day: '2-digit'
  });
  const parts = Object.fromEntries(
    dtf.formatToParts(d).filter(p => p.type !== 'literal').map(p => [p.type, p.value])
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// ── Yardımcı: Istanbul tarih string'ine N gün ekle/çıkar ─────
// Tarayıcının yerel saat dilimine bağımlı DEĞİLDİR — saf string/gün
// aritmetiği yapar (UTC öğlen referansıyla DST/timezone kaymalarını önler).
// setTarihAralik VE _fetchFunnelHybrid AYNI "bugün" tanımını kullansın diye
// her iki yerde de bu fonksiyon kullanılır.
function _istanbulTarihEkle(tarihStr, gunSayisi) {
  // Öğlen (12:00 UTC) referans alınır ki gün sınırı kaymaları (DST vb.) sorun çıkarmasın
  const d = new Date(tarihStr + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + gunSayisi);
  return d.toISOString().slice(0, 10);
}

// ── Yardımcı: "Bugün" — her zaman Istanbul saat dilimine göre ─
function _bugunIstanbul() {
  return _istanbulTarih(new Date());
}

// ── Gün Sonu Özet Yazıcı ─────────────────────────────────────
// Bir günün funnel_logs kayıtlarını okur, özetler ve
// daily_funnel_summary/{tarih} dokümanına yazar.
// Özet zaten varsa hiç dokunmaz (idempotent).
async function _pushDailyFunnelSummary(tarih) {
  if (!_db) return;
  try {
    // Guard: Özet zaten var mı?
    const summaryRef = doc(_db, 'daily_funnel_summary', tarih);
    const existing = await getDoc(summaryRef);
    if (existing.exists()) return; // Zaten oluşturulmuş

    // O günün ham loglarını çek
    const baslangic = new Date(tarih + 'T00:00:00+03:00');
    const bitis     = new Date(tarih + 'T23:59:59+03:00');
    const q = query(
      collection(_db, 'funnel_logs'),
      where('ts', '>=', baslangic),
      where('ts', '<=', bitis),
      orderBy('ts', 'asc')
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      // Boş gün için placeholder yaz — bir daha kontrol edilmesin
      await setDoc(summaryRef, { tarih, bos: true, olusturulma: serverTimestamp(), oturumlar: [] });
      return;
    }

    // Personel bazında grupla
    const byP = {};
    snap.forEach(d => {
      const l = d.data();
      const pid = l.personelId || 'bilinmiyor';
      if (!byP[pid]) {
        byP[pid] = {
          personelId:  pid,
          personelAd:  l.personelAd || pid.split('@')[0],
          funnelRol:   l.funnelRol  || 'saha',
          magazaTipi:  l.magazaTipi || '',
          gun:         l.gun ?? 0,
          oturumSayisi: 0,
          satis: 0, kacti: 0, bekliyor: 0, hareketsizlik: 0,
          toplamTutar: 0, toplamSure: 0,
          altinSepet: 0, gumusSepet: 0, standartSepet: 0,
          toplamBlur: 0, intentL3Plus: 0,
          bundleFirsat: 0, bundleYapilan: 0, sepetOturum: 0,
          kacisCiro: {}, saatSatis: {}, saatKacti: {},
          saatDagilimi:  {},
          kacisNedenleri: {},
          blurUrunSayac:  {},
        };
      }
      const p = byP[pid];
      p.oturumSayisi++;
      const sonuc = l.sonuc || '';
      const neden  = l.neden || '';
      const HAREKETSIZ = 'Hareketsizlik (Arka Plan)';
      if (sonuc === 'satis') p.satis++;
      else if (sonuc === 'kacti' && neden === HAREKETSIZ) p.hareketsizlik++;
      else if (sonuc === 'kacti') p.kacti++;
      else p.bekliyor++;
      p.toplamTutar += l.toplamTutar || 0;
      p.toplamSure  += l.sure        || 0;
      const kat = l.sepetKategorisi || 'Standart';
      if (kat === 'Altin')      p.altinSepet++;
      else if (kat === 'Gumus') p.gumusSepet++;
      else                      p.standartSepet++;
      const blurListesi = l.blurUrunListesi || l.bakilanFiyatlar || [];
      p.toplamBlur += blurListesi.length;
      if ((l.intentLevel || 0) >= 3) p.intentL3Plus++;
      if (l.bundleVarMi)  { p.bundleFirsat++;  if (l.bundleYapildi) p.bundleYapilan++; }
      const saat = l.saat ?? -1;
      if (saat >= 0 && saat <= 23) p.saatDagilimi[saat] = (p.saatDagilimi[saat] || 0) + 1;
      if (sonuc === 'kacti' && neden && neden !== HAREKETSIZ) {
        p.kacisNedenleri[neden] = (p.kacisNedenleri[neden] || 0) + 1;
        p.kacisCiro[neden] = (p.kacisCiro[neden] || 0) + (l.toplamTutar || 0);
      }
      if ((l.derinlik || 0) > 0 || (l.urunler || []).length > 0) p.sepetOturum++;
      if (saat >= 0 && saat <= 23) { if (sonuc === 'satis') p.saatSatis[saat] = (p.saatSatis[saat] || 0) + 1; else if (sonuc === 'kacti' && neden !== HAREKETSIZ) p.saatKacti[saat] = (p.saatKacti[saat] || 0) + 1; }
      blurListesi.forEach(u => {
        if (u) p.blurUrunSayac[u] = (p.blurUrunSayac[u] || 0) + 1;
      });
      // Ürün listesi (satış/sepet için)
      (l.urunler || []).forEach(u => {
        const ad = u.urun || u;
        if (ad) p.blurUrunSayac['__sepet__' + ad] = (p.blurUrunSayac['__sepet__' + ad] || 0) + 1;
      });
    });

    // Özet dizisini oluştur
    const oturumlar = Object.values(byP).map(p => {
      const topBlurUrunler = Object.entries(p.blurUrunSayac)
        .filter(([k]) => !k.startsWith('__sepet__'))
        .sort((a, b) => b[1] - a[1])
        .slice(0, 15)
        .map(([urun, sayi]) => ({ urun, sayi }));
      const { blurUrunSayac, ...rest } = p;
      return {
        ...rest,
        topBlurUrunler,
        ortaTutar: p.satis > 0 ? Math.round(p.toplamTutar / p.satis) : 0,
      };
    });

    await setDoc(summaryRef, {
      tarih,
      olusturulma:   serverTimestamp(),
      personelSayisi: oturumlar.length,
      toplamOturum:   snap.size,
      oturumlar,
    });
    console.log(`📦 daily_funnel_summary/${tarih} oluşturuldu (${snap.size} log → ${oturumlar.length} personel).`);
  } catch (e) {
    console.warn(`_pushDailyFunnelSummary(${tarih}):`, e);
  }
}

// ── Lazy Push: Admin analiz sekmesi açılınca eksik günleri doldur ─
// Bugün dahil edilmez (gün bitmemiş); dünden geriye gider.
//
// ✅ Rev 7.0 — KRİTİK OKUMA KOTASI DÜZELTMESİ:
// Önceki sürümde bu fonksiyon "analiz" sekmesine her tıklamada
// varsayılan 365 gün için TEK TEK getDoc() çağırıyordu. Özet zaten
// var olsa bile bu bir Firestore okuması sayılıyor, yani her sekme
// tıklaması = 365 okuma. Günde onlarca kez tıklanınca kısa sürede
// yüz binlerce okumaya ulaşıp Spark limitini zorluyordu.
//
// ✅ Rev 7.1 — "SU İŞARETİ" (WATERMARK) MİMARİSİ:
// Sabit "son 30 gün" penceresi bir açık verdi: admin panele 30
// günden uzun süre girmezse (tatil, sezon kapanışı, uzun izin vb.),
// o aralıktaki günler pencerenin dışına kayar ve BİR DAHA ASLA otomatik
// olarak yakalanmaz — ham funnel_logs verisi hâlâ dursa da özet hiç
// üretilmez ve "Tüm Veri" raporunda kalıcı bir delik oluşur.
// Çözüm: kayan pencere yerine, en son hangi güne kadar özetlerin
// tamamlandığını meta/funnelWatermark dokümanında kalıcı olarak
// (cihazdan bağımsız, Firestore'da) işaretliyoruz. Her çalışmada
// sadece işaretten bugüne kadar olan GERÇEK boşluk taranır:
//   · Normal günde boşluk çoğunlukla 1 gündir → maliyet ~1-2 okuma.
//   · Uzun bir aradan sonra boşluk büyükse, tek seferde devasa bir
//     okuma patlaması yaşanmasın diye maxCatchUp ile sınırlanır;
//     kalan kısmı bir sonraki çalışmalar tamamlar.
//   · Hiçbir gün kalıcı olarak atlanmaz — sadece gecikmeli tamamlanır.
// Günde en fazla 1 kez çalışması için localStorage kilidi korunuyor.
async function _ensureSummariesExist(maxCatchUp = 90) {
  if (!currentUser || !_db) return;

  const bugunStr = _bugunIstanbul();
  const KILIT_ANAHTARI = 'aygun_summaries_checked_' + bugunStr;
  if (localStorage.getItem(KILIT_ANAHTARI)) {
    // Bugün zaten kontrol edildi — tekrar Firestore'a gitme.
    return;
  }

  try {
    const wmRef  = doc(_db, 'meta', 'funnelWatermark');
    const wmSnap = await getDoc(wmRef);                 // +1 okuma

    // İşaret hiç yoksa (ilk kurulum / eski sürümden geçiş) güvenli
    // varsayılan: son 30 günden başla. Böylece ilk çalıştırmada da
    // 5 yıl geriye gidip devasa bir okuma yapılmaz.
    const baslangicTarih = wmSnap.exists()
      ? _istanbulTarihEkle(wmSnap.data().sonTamamlananTarih, 1)
      : _istanbulTarihEkle(bugunStr, -30);

    // Bugüne kadar olan gerçek boşluk (gün sayısı), üst sınırla sınırlı.
    const bosluk = Math.round((new Date(bugunStr) - new Date(baslangicTarih)) / 86400000);
    const gunSayisi = Math.max(0, Math.min(bosluk, maxCatchUp));

    if (gunSayisi === 0) {
      localStorage.setItem(KILIT_ANAHTARI, '1');
      return;
    }

    const isler = [];
    for (let i = 0; i < gunSayisi; i++) {
      isler.push(_pushDailyFunnelSummary(_istanbulTarihEkle(baslangicTarih, i)));
    }
    // Sessiz — hepsi paralel, hata olsa devam
    const results = await Promise.allSettled(isler);

    // İşareti sadece gerçekten taranan son güne taşı (maxCatchUp'a takıldıysa
    // tamamı bitmemiş olabilir — kalanı bir sonraki çalıştırma tamamlayacak).
    const yeniSonTarih = _istanbulTarihEkle(baslangicTarih, gunSayisi - 1);
    await setDoc(wmRef, { sonTamamlananTarih: yeniSonTarih, guncellenme: serverTimestamp() }, { merge: true }); // +1 yazma

    console.log(`✅ _ensureSummariesExist: ${gunSayisi} gün tarandı (${baslangicTarih} → ${yeniSonTarih}).`);
    localStorage.setItem(KILIT_ANAHTARI, '1');
  } catch (e) {
    // ✅ Rev 8.3: Bu hata genelde _initFirebaseWatchdog()'un
    // disableNetwork()→enableNetwork() döngüsüyle çakışan ~1-2 sn'lik
    // pencerede oluşur (bkz. "client is offline"), gerçek bir sorun
    // değildir. Bir kere, kısa bir gecikmeyle sessizce tekrar dene;
    // yine olmazsa normal davranışa dön (kilit koyma, bir sonraki
    // açılışta tekrar denensin).
    const offlineHatasi = /client is offline/i.test(e?.message || '');
    if (offlineHatasi && !_ensureSummariesExist._retried) {
      _ensureSummariesExist._retried = true;
      console.warn('_ensureSummariesExist: geçici "offline" hatası, 3 sn sonra tekrar denenecek.');
      setTimeout(() => { _ensureSummariesExist._retried = false; _ensureSummariesExist(maxCatchUp); }, 3000);
      return;
    }
    console.warn('_ensureSummariesExist:', e);
    // Kilidi koymuyoruz — hata varsa yarın (ya da bir sonraki açılışta) tekrar denensin.
  }
}

// ── Özet Okuyucu ──────────────────────────────────────────────
// Tarih aralığı için daily_funnel_summary dokümanlarını çeker.
// 1 yıllık analiz = max 365 doküman okuma (çok verimli).
async function _fetchDailySummaries(baslangicTarih, bitisTarih) {
  const q = query(
    collection(_db, 'daily_funnel_summary'),
    where('tarih', '>=', baslangicTarih),
    where('tarih', '<=', bitisTarih),
    orderBy('tarih', 'desc')
  );
  const snap = await getDocs(q);
  const sonuc = [];
  snap.forEach(d => sonuc.push(d.data()));
  return sonuc;
}

// ── Hybrid Veri Çekici ────────────────────────────────────────
// Bugün/dün → ham funnel_logs (henüz özet yok)
// Önceki günler → daily_funnel_summary (özet)
// Özet dokümanlarındaki oturumlar[] dizisini
// _renderFunnelHTML'in beklediği log formatına dönüştürür.
async function _fetchFunnelHybrid(baslangicTarih, bitisTarih) {
  // ✅ DÜZELTME: setTarihAralik ile AYNI "bugün" tanımı (Istanbul string aritmetiği)
  const bugun = _bugunIstanbul();
  const dun   = _istanbulTarihEkle(bugun, -1);

  // ── A: Bugün / Dün için ham log çek (henüz özet yok) ────────
  const hamLogs = [];
  const hamGunler = [bugun, dun].filter(t => t >= baslangicTarih && t <= bitisTarih);
  if (hamGunler.length > 0) {
    const hamBas = new Date(hamGunler[hamGunler.length - 1] + 'T00:00:00+03:00');
    const hamBit = new Date(hamGunler[0] + 'T23:59:59+03:00');
    try {
      const q = query(
        collection(_db, 'funnel_logs'),
        where('ts', '>=', hamBas),
        where('ts', '<=', hamBit),
        orderBy('ts', 'desc'),
        limit(1000) // Bugün+dün için 1000 yeterli
      );
      const snap = await getDocs(q);
      snap.forEach(d => hamLogs.push({ ...d.data(), _kaynak: 'ham' }));
      console.log(`🔍 Hybrid ham log: [${hamBas.toISOString()} → ${hamBit.toISOString()}] → ${snap.size} kayıt bulundu.`);
    } catch (e) {
      // ⚠️ Artık sessizce yutmuyoruz — composite index hatası, izin hatası
      // veya başka bir Firestore sorunu konsolda görünür hale gelir.
      console.error('❌ Hybrid ham log çekme hatası (funnel_logs):', e.code || e.message, e);
    }
  } else {
    console.log(`🔍 Hybrid: [${baslangicTarih} → ${bitisTarih}] aralığı bugün/dün dışında, ham log atlandı.`);
  }

  // ── B: Önceki günler için özet çek ──────────────────────────
  // Özet aralığı: baslangic → dün-1 (dün zaten hamda var)
  const ozetBitis = _istanbulTarihEkle(bugun, -2);
  const ozetLogs  = [];
  if (baslangicTarih <= ozetBitis) {
    const summaries = await _fetchDailySummaries(baslangicTarih, ozetBitis);
    summaries.forEach(s => {
      if (s.bos) return; // Boş gün placeholder
      (s.oturumlar || []).forEach(o => {
        // Her personel-gün özetini, render fonksiyonunun beklediği tekil
        // log formatına dönüştür. _isAggregate=true → hesaplama dalları bunu bilir.
        ozetLogs.push({
          _kaynak:         'ozet',
          _isAggregate:    true,
          tarih:           s.tarih,
          gun:             o.gun ?? 0,
          personelId:      o.personelId,
          personelAd:      o.personelAd,
          funnelRol:       o.funnelRol,
          magazaTipi:      o.magazaTipi,
          // Sonuç alanları (tekil log formatı uyumluluğu için en yüksek çıktıyı ver)
          sonuc:           o.satis > 0 ? 'satis' : o.kacti > 0 ? 'kacti' : 'bekliyor',
          neden:           '',
          // Aggregate sayılar — hesaplama katmanı _isAggregate true'sa bunları kullanır
          _satis:          o.satis,
          _kacti:          o.kacti,
          _bekliyor:       o.bekliyor,
          _hareketsizlik:  o.hareketsizlik || 0,
          _oturumSayisi:   o.oturumSayisi,
          // Metrikler
          toplamTutar:     o.toplamTutar   || 0,
          toplamSure:      o.toplamSure    || 0,
          derinlik:        o.oturumSayisi  || 0,
          benzersizUrun:   0,
          benzersizBlurSayisi: o.toplamBlur > 0 ? Math.round(o.toplamBlur / Math.max(o.oturumSayisi, 1)) : 0,
          bakilanFiyatlar: [],
          blurUrunListesi: (o.topBlurUrunler || []).map(u => u.urun),
          urunler:         [],
          intentLevel:     o.intentL3Plus > 0 ? 3 : 1,
          sepetKategorisi: o.altinSepet  > 0 ? 'Altin'
                         : o.gumusSepet > 0 ? 'Gumus' : 'Standart',
          bundleVarMi:     o.bundleFirsat  > 0,
          bundleYapildi:   o.bundleYapilan > 0,
          saat:            -1, // Özette saat dağılımı ayrı tutulur
          _saatDagilimi:   o.saatDagilimi  || {},
          _kacisNedenleri: o.kacisNedenleri || {},
          _topBlurUrunler: o.topBlurUrunler || [],
          indirimVarMi:    false,
          _l3Sayisi:       o.intentL3Plus || 0,   // V11.97: özet satırı tüm oturumları L3/Altın/Bundle saymasın
          _bundleFirsat:   o.bundleFirsat || 0, _bundleYapilan: o.bundleYapilan || 0,
          _altin: o.altinSepet || 0, _gumus: o.gumusSepet || 0, _standart: o.standartSepet || 0,
          _kacisCiro: o.kacisCiro || null, _saatSatis: o.saatSatis || null, _saatKacti: o.saatKacti || null,
          _sepetOturum: o.sepetOturum != null ? o.sepetOturum : null,
        });
      });
    });
  }

  // ── C: Birleştir ve döndür ───────────────────────────────────
  const tumLogs = [...hamLogs, ...ozetLogs];
  tumLogs._tavanaTakildi = false; // Artık tavan yok
  return tumLogs;
}

// ═══ V11.97 ANALİZ YARDIMCILARI — saf fonksiyonlar (DOM/Firestore yok; testler vm ile dilimler) ═══
const ANALIZ_HAREKETSIZ = 'Hareketsizlik (Arka Plan)';
function analizMinOrnek() { try { const n = parseInt(localStorage.getItem('aygun_analiz_min_ornek'), 10); return n > 0 ? n : 20; } catch (_e) { return 20; } }
function analizHaricListe() {
  try { const a = JSON.parse(localStorage.getItem('aygun_analiz_haric') || 'null'); if (Array.isArray(a)) return a.map(x => String(x).trim()).filter(Boolean); } catch (_e) { /* yoksay */ }
  return ['deneme', 'test ürün'];
}
function analizHaricMi(ad, liste) {
  const k = String(ad || '').toLocaleLowerCase('tr-TR');
  return (liste || analizHaricListe()).some(x => x && k.includes(String(x).toLocaleLowerCase('tr-TR')));
}
// Özet (aggregate) satırı "içinde en az biri L3/Altın/Bundle" diye TÜM oturumları saymasın: sayaçlar özetten gelir
function analizL3Sayi(l) { return l._isAggregate ? Math.min(l._oturumSayisi || 0, l._l3Sayisi != null ? l._l3Sayisi : ((l.intentLevel || 0) >= 3 ? (l._oturumSayisi || 1) : 0)) : ((l.intentLevel || 0) >= 3 ? 1 : 0); }
function analizL3Satis(l) { return l._isAggregate ? Math.min(l._satis || 0, analizL3Sayi(l) || (l._satis || 0)) : ((l.intentLevel || 0) >= 3 && l.sonuc === 'satis' ? 1 : 0); }   // satış = L4 ⊂ L3+
function analizL3Kacti(l) { return l._isAggregate ? Math.min(l._kacti || 0, Math.max(0, analizL3Sayi(l) - analizL3Satis(l))) : ((l.intentLevel || 0) >= 3 && l.sonuc === 'kacti' && l.neden !== ANALIZ_HAREKETSIZ ? 1 : 0); }
function analizKategoriSayi(l) {
  if (!l._isAggregate) { const k = l.sepetKategorisi || 'Standart'; return { Altin: k === 'Altin' ? 1 : 0, Gumus: k === 'Gumus' ? 1 : 0, Standart: k !== 'Altin' && k !== 'Gumus' ? 1 : 0 }; }
  if (l._altin != null || l._gumus != null || l._standart != null) return { Altin: l._altin || 0, Gumus: l._gumus || 0, Standart: l._standart || 0 };
  const n = l._oturumSayisi || 1, k = l.sepetKategorisi || 'Standart';   // eski özet: ayrıntı yok → tek kovaya (eskisi gibi)
  return { Altin: k === 'Altin' ? n : 0, Gumus: k === 'Gumus' ? n : 0, Standart: k !== 'Altin' && k !== 'Gumus' ? n : 0 };
}
function analizBundleSayi(l) {
  if (!l._isAggregate) return { firsat: l.bundleVarMi ? 1 : 0, yapilan: l.bundleVarMi && l.bundleYapildi ? 1 : 0 };
  if (l._bundleFirsat != null) return { firsat: l._bundleFirsat || 0, yapilan: Math.min(l._bundleYapilan || 0, l._bundleFirsat || 0) };
  return { firsat: l.bundleVarMi ? (l._oturumSayisi || 1) : 0, yapilan: l.bundleVarMi && l.bundleYapildi ? (l._oturumSayisi || 1) : 0 };
}
// Rozet: yeterli örnek yoksa rozet verilmez ("Az veri")
function analizRozet(p, minOrnek) {
  const oran = p.toplam === 0 ? 0 : p.satis / p.toplam;
  if (p.toplam < (minOrnek == null ? analizMinOrnek() : minOrnek)) return { e: '🔎', l: 'Az veri', c: '#94a3b8', az: true };
  if (oran >= 0.70) return { e: '🥇', l: 'Altın', c: '#f59e0b' };
  if (oran >= 0.45) return { e: '🥈', l: 'Gümüş', c: '#64748b' };
  if (oran >= 0.25) return { e: '🥉', l: 'Bronz', c: '#b45309' };
  return { e: '🎯', l: 'Gelişiyor', c: '#6366f1' };
}
// Huni: tüm oturumlardan başlar, her aşama kendi kaynağından (kırpma yok). Blur/Sepet yalnız ayrıntılı kayıtlardan bilinir → "bilgi" satırı.
function analizHuni(v) {
  const a = [
    { k: 'oturum', ad: '👥 Tüm Oturum', sayi: v.oturum, renk: '#3b82f6' },
    { k: 'abakus', ad: '🧮 Abaküs Açtı (L3)', sayi: Math.min(v.abakus, v.oturum), renk: '#f59e0b' },
    { k: 'teklif', ad: '📋 Teklif Verdi', sayi: v.teklif, renk: '#f97316' },
    { k: 'satis', ad: '✅ Satış', sayi: v.satis, renk: '#16a34a' }
  ];
  return { asamalar: a, bilgi: [{ ad: '👁 Fiyat baktı (ayrıntılı kayıt)', sayi: v.blur || 0 }, { ad: '🛒 Sepete ekledi (ayrıntılı kayıt)', sayi: v.sepet || 0 }] };
}
// Önceki 7 gün karşılaştırması için veri yeterli mi? (en eski kayıt, önceki dönem başlangıcında veya öncesinde olmalı)
function analizOncekiYeterli(logs, onc7Basi) {
  let min = '9999-99-99';
  (logs || []).forEach(l => { const t = String(l.tarih || ''); if (t && t < min) min = t; });
  return min <= onc7Basi;
}
// Kaçış nedeni + ciro (ayrıntılı kayıtta tutar bilinir; özette yalnız adet)
function analizNedenCiro(logs) {
  const m = {};
  const ekle = (n, adet, ciro) => { if (!m[n]) m[n] = { neden: n, adet: 0, ciro: 0 }; m[n].adet += adet; m[n].ciro += ciro; };
  (logs || []).forEach(l => {
    if (l._isAggregate) {
      let say = 0; Object.entries(l._kacisNedenleri || {}).forEach(([n, c]) => { ekle(n, c, (l._kacisCiro && l._kacisCiro[n]) || 0); say += c; });
      const bos = Math.max(0, (l._kacti || 0) - say); if (bos > 0) ekle('Belirtilmedi', bos, 0);
      return;
    }
    if (l.sonuc !== 'kacti' || l.neden === ANALIZ_HAREKETSIZ) return;
    ekle(l.neden || 'Belirtilmedi', 1, Number(l.toplamTutar) || 0);
  });
  const liste = Object.values(m).sort((a, b) => (a.neden === 'Belirtilmedi') - (b.neden === 'Belirtilmedi') || b.adet - a.adet);
  const toplam = liste.reduce((s, x) => s + x.adet, 0), belirtilmedi = (m['Belirtilmedi'] || { adet: 0 }).adet;
  return { liste, toplam, belirtilmedi, belirtilmediPct: toplam ? Math.round(belirtilmedi / toplam * 100) : 0 };
}
// Saat dağılımı; gun: 'hepsi' | 'haftaici' | 'haftasonu' | 0-6 (Paz=0). geceHaric: 08–22 dışı saatleri sayma
function analizGunUygun(tarih, gun) {
  if (gun == null || gun === 'hepsi') return true;
  const d = new Date(String(tarih) + 'T12:00:00+03:00').getDay();
  if (gun === 'haftaici') return d >= 1 && d <= 5;
  if (gun === 'haftasonu') return d === 0 || d === 6;
  return d === Number(gun);
}
function analizSaatDagilim(logs, secenek) {
  const o = Object.assign({ gun: 'hepsi', geceHaric: true }, secenek || {});
  const oturum = Array(24).fill(0), satis = Array(24).fill(0), kacti = Array(24).fill(0);
  const uygunSaat = h => h >= 0 && h <= 23 && (!o.geceHaric || (h >= 8 && h <= 22));
  (logs || []).forEach(l => {
    if (!analizGunUygun(l.tarih, o.gun)) return;
    if (l._isAggregate) {
      const sd = l._saatDagilimi || {}, n = l._oturumSayisi || 1;
      Object.entries(sd).forEach(([h, c]) => {
        const hi = parseInt(h, 10); if (!uygunSaat(hi)) return;
        oturum[hi] += c;
        satis[hi] += l._saatSatis && l._saatSatis[h] != null ? l._saatSatis[h] : Math.round((l._satis || 0) * c / n);
        kacti[hi] += l._saatKacti && l._saatKacti[h] != null ? l._saatKacti[h] : Math.round((l._kacti || 0) * c / n);
      });
      return;
    }
    const h = l.saat == null ? -1 : l.saat; if (!uygunSaat(h)) return;
    oturum[h]++;
    if (l.sonuc === 'satis') satis[h]++;
    if (l.sonuc === 'kacti' && l.neden !== ANALIZ_HAREKETSIZ) kacti[h]++;
  });
  return { oturum, satis, kacti };
}
function analizVardiya(d) {   // en çok kaçanın olduğu 3 saatlik pencere → öneri cümlesi
  let en = -1, bas = -1;
  for (let h = 0; h <= 21; h++) { const t = d.kacti[h] + d.kacti[h + 1] + d.kacti[h + 2]; if (t > en) { en = t; bas = h; } }
  if (en < 3) return '';
  const o = d.oturum[bas] + d.oturum[bas + 1] + d.oturum[bas + 2], pad = h => String(h).padStart(2, '0');
  return pad(bas) + ':00–' + pad(bas + 3) + ':00 aralığında ' + en + ' kaçan var (' + o + ' oturum). Bu saatlerde ek personel/destek planlayın.';
}
// Ölü stok: stok değeri (stok × nakit) sırası + en az fiyat eşiği
function analizOluStok(liste, minFiyat) {
  return (liste || []).map(u => ({ ...u, deger: (Number(u.stok) || 0) * (Number(u.nakit) || 0) })).filter(u => (Number(u.nakit) || 0) >= (minFiyat || 0)).sort((a, b) => b.deger - a.deger);
}
// Direkten dönenler: en az 3 blur + liste fiyatı eşiği
function analizDirektenSuz(liste, minBlur, minFiyat) {
  return (liste || []).filter(u => (u.blur || 0) >= (minBlur || 3) && (Number(u.nakit) || 0) >= (minFiyat || 0));
}
// Satış tutarı (müşterinin toplam ödediği: kart/peşin + firmaya dış ödeme)
function analizSatisTutar(s) {
  const f = s && s.fiyat;
  if (f && f.odeme && Number(f.odeme.toplam) > 0) return Number(f.odeme.toplam) + (Number(f.disToplam) || 0);
  return Number(s && s.nakit) || 0;
}
function analizSatisTarih(s) { return String((s && s.ts) || '').slice(0, 10); }
// Personel × satış kayıtları: ortalama sepet, elle indirim % (yalnız alanı olan kayıtlar)
function analizPersonelSatis(sales, bas, bit) {
  const m = {};
  (sales || []).forEach(s => {
    const t = analizSatisTarih(s); if (!t || (bas && t < bas) || (bit && t > bit)) return;
    const u = s.user || '?'; if (!m[u]) m[u] = { adet: 0, tutar: 0, liste: 0, elle: 0, elleAdet: 0 };
    const x = m[u]; x.adet++; x.tutar += analizSatisTutar(s);
    const f = s.fiyat;
    if (f && f.personelInisiyatifiIndirim != null && Number(f.listeToplam) > 0) { x.elle += Number(f.personelInisiyatifiIndirim) || 0; x.liste += Number(f.listeToplam) || 0; x.elleAdet++; }
  });
  Object.values(m).forEach(x => { x.ortSepet = x.adet ? Math.round(x.tutar / x.adet) : 0; x.elleOran = x.liste > 0 ? Math.round(x.elle / x.liste * 1000) / 10 : null; });
  return m;
}
// Birlikte satış: iki farklı ürün gamının aynı satışta görülme sayısı
function analizBirlikteSatis(sales, gamOf, ilk) {
  const m = {};
  (sales || []).forEach(s => {
    const gam = new Set((s.urunler || []).filter(u => !u._hizmet).map(u => String(gamOf(u) || '').trim()).filter(Boolean));
    const a = [...gam].sort();
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) { const k = a[i] + ' + ' + a[j]; m[k] = (m[k] || 0) + 1; }
  });
  return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, ilk || 8);
}
// Personel bazlı yardımcı tavsiye (suçlayıcı olmayan ton)
function analizPersonelTavsiye(p) {
  const o = [], minO = analizMinOrnek();
  if (p.toplam < minO) return ['Henüz ' + p.toplam + ' oturum var; ' + minO + ' oturumdan sonra anlamlı karşılaştırma yapılır.'];
  const oran = p.satis / Math.max(p.toplam, 1);
  if (p.l3Giris >= 5 && p.l3Satis / p.l3Giris < 0.4) o.push('Abaküse gelen müşterilerin kapanışı düşük: taksit seçeneklerini ve peşin/kart dengesini birlikte önermeyi deneyin.');
  if (p.bundleFirsat >= 5 && p.bundleYapilan / p.bundleFirsat < 0.4) o.push('Tamamlayıcı ürün/sigorta önerisini sepete eklemeyi sıklaştırmak ortalama sepeti artırır.');
  if (p.elleOran != null && p.elleOran >= 6) o.push('Elle indirim oranı %' + p.elleOran + ': önce kampanya/taksit avantajını anlatıp indirimi son adım olarak kullanın.');
  if (p.kactiBelirtilmedi >= 3 && p.kacti > 0 && p.kactiBelirtilmedi / p.kacti > 0.5) o.push('Kaçış nedeni sık boş bırakılıyor: tek dokunuşla neden seçmek ekibin işini kolaylaştırır.');
  if (!o.length) o.push(oran >= 0.5 ? 'Dönüşüm güçlü; yöntemini ekiple paylaşabilirsiniz.' : 'Belirgin bir sorun görünmüyor; veri biriktikçe öneriler netleşecek.');
  return o;
}
// "Bugün" kartı verisi — bellekteki kayıtlardan (ek Firestore okuması YOK)
function analizBugunOzet(me, proposals, sales, bugun) {
  const ay = bugun.slice(0, 7), pt = p => String((p && p.ts) || '').slice(0, 10);
  const benTeklif = (proposals || []).filter(p => p.user === me), benSatis = (sales || []).filter(s => s.user === me);
  const bugunSatis = benSatis.filter(s => analizSatisTarih(s) === bugun);
  const bekleyen = benTeklif.filter(p => p.durum === 'bekliyor');
  const eskiGun = p => Math.floor((Date.parse(bugun + 'T12:00:00Z') - Date.parse(pt(p) + 'T12:00:00Z')) / 86400000);
  const ayS = analizPersonelSatis(benSatis, ay + '-01', ay + '-31')[me];
  return {
    teklifBugun: benTeklif.filter(p => pt(p) === bugun).length, satisBugun: bugunSatis.length, tutarBugun: Math.round(bugunSatis.reduce((s, x) => s + analizSatisTutar(x), 0)),
    bekleyen: bekleyen.length, bekleyen7: bekleyen.filter(p => eskiGun(p) >= 7).length,
    ayAdet: ayS ? ayS.adet : 0, ayOrtSepet: ayS ? ayS.ortSepet : 0, ayElleOran: ayS ? ayS.elleOran : null
  };
}
// Destek (depo) performansı: talepler (olusturuldu→yola_cikti→teslim_alindi) ve sevkiyat log'ları
function analizDestekPerformans(talepler, sevkiyatlar, basMs) {
  const kisi = {}, k = e => { const a = String(e || '?'); if (!kisi[a]) kisi[a] = { yola: 0, teslimAlindi: 0, seri: 0, teslim: 0 }; return kisi[a]; };
  const dk = ms => Math.round(ms / 60000);
  let hazSure = [], yolSure = [], bekleyen = 0, enYasli = 0, tTop = 0;
  const simdi = Date.now();
  (talepler || []).forEach(t => {
    const log = t.log || [], ol = log.find(x => x.a === 'olusturuldu'), yo = log.find(x => x.a === 'yola_cikti'), te = log.find(x => x.a === 'teslim_alindi');
    if (ol && ol.t < basMs) return; tTop++;
    if (yo) { k(yo.u).yola++; if (ol) hazSure.push(yo.t - ol.t); }
    if (te) { k(te.u).teslimAlindi++; if (yo) yolSure.push(te.t - yo.t); }
    if (t.durum === 'bekliyor' && ol) { bekleyen++; enYasli = Math.max(enYasli, simdi - ol.t); }
  });
  let svkTop = 0, svkTeslim = 0, hazirlikSure = [];
  (sevkiyatlar || []).forEach(s => {
    const log = s.log || [], ol = log.find(x => x.a === 'olusturuldu'), ilkSeri = log.find(x => x.a === 'seri_girildi'), te = log.find(x => x.a === 'teslim_edildi');
    if (!ol || ol.t < basMs) { log.forEach(x => { if (x.t >= basMs && x.a === 'seri_girildi') k(x.u).seri++; if (x.t >= basMs && x.a === 'teslim_edildi') { k(x.u).teslim++; svkTeslim++; } }); return; }
    svkTop++;
    if (ilkSeri) hazirlikSure.push(ilkSeri.t - ol.t);
    log.forEach(x => { if (x.t >= basMs && x.a === 'seri_girildi') k(x.u).seri++; if (x.t >= basMs && x.a === 'teslim_edildi') { k(x.u).teslim++; svkTeslim++; } });
  });
  const ort = a => a.length ? dk(a.reduce((x, y) => x + y, 0) / a.length) : null;
  return { talepToplam: tTop, talepBekleyen: bekleyen, talepEnYasliDk: dk(enYasli), talepHazirlamaDk: ort(hazSure), talepYoldaDk: ort(yolSure), svkYeni: svkTop, svkTeslim, svkHazirlikDk: ort(hazirlikSure), kisi };
}
const _dkTR = dk => dk == null ? '—' : (dk >= 120 ? Math.round(dk / 60) + ' sa' : dk + ' dk');
async function _destekPerfYukle() {
  const kutu = document.getElementById('destek-perf-kutu'); if (!kutu) return;
  if (!window.Sevkiyat || !window.Sevkiyat.destekVeri) { kutu.textContent = 'Sevkiyat modülü yüklenmedi.'; return; }
  kutu.textContent = '⏳ Okunuyor…';
  try {
    const v = await window.Sevkiyat.destekVeri(), bas = Date.now() - 30 * 86400000, r = analizDestekPerformans(v.talep, v.sevkiyat, bas);
    const kisiler = Object.entries(r.kisi).filter(([, x]) => x.yola + x.teslimAlindi + x.seri + x.teslim > 0).sort((a, b) => (b[1].seri + b[1].teslim + b[1].yola) - (a[1].seri + a[1].teslim + a[1].yola));
    const kt = (a, b) => '<div style="background:var(--surface-2);border-radius:10px;padding:8px;text-align:center"><div style="font-size:1rem;font-weight:800;color:var(--text-1)">' + a + '</div><div style="font-size:.56rem;color:var(--text-3)">' + b + '</div></div>';
    kutu.innerHTML = '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px">' +
      kt(r.talepToplam, 'Talep (30 gün)') + kt(_dkTR(r.talepHazirlamaDk), 'Talep → yola çıkış') + kt(_dkTR(r.talepYoldaDk), 'Yolda → teslim alındı') +
      kt(r.talepBekleyen, 'Bekleyen talep') + kt(_dkTR(r.talepEnYasliDk), 'En eski bekleyen') + kt(_dkTR(r.svkHazirlikDk), 'Sevkiyat → ilk seri') + '</div>' +
      '<div style="font-size:.62rem;color:var(--text-2);margin-bottom:4px">Sevkiyat: ' + r.svkYeni + ' yeni · ' + r.svkTeslim + ' teslim işlemi</div>' +
      (kisiler.length ? '<table style="width:100%;border-collapse:collapse;font-size:.64rem"><thead><tr style="color:var(--text-3);font-size:.56rem"><th style="text-align:left">Kişi</th><th>Seri girişi</th><th>Teslim</th><th>Talep yola</th></tr></thead><tbody>' + kisiler.map(([u, x]) => '<tr style="border-bottom:1px solid var(--border)"><td style="padding:4px 0">' + String(u).split('@')[0].replace(/</g, '') + '</td><td style="text-align:center">' + x.seri + '</td><td style="text-align:center">' + x.teslim + '</td><td style="text-align:center">' + x.yola + '</td></tr>').join('') + '</tbody></table>' : '') +
      '<div style="font-size:.56rem;color:var(--text-3);margin-top:6px">Veri kayıt günlüklerinden (log) hesaplanır; V11.97 öncesi kayıtlarda bazı adımlar eksik olabilir.</div>';
  } catch (e) { kutu.textContent = '⚠️ Okunamadı: ' + (e && e.message || e); }
}
window._destekPerfYukle = _destekPerfYukle;
// ── Personel açılış "Bugün" kartı — bellekteki teklif/satış kayıtlarından (ek Firestore okuması YOK)
function renderBugunKarti() {
  try {
    if (!currentUser || isAdmin()) return;
    const host = document.getElementById('app-content'), hdr = host && host.querySelector('.sticky-header'); if (!host || !hdr) return;
    const bugun = _bugunIstanbul(); let kapali = ''; try { kapali = localStorage.getItem('aygun_bugun_kapat') || ''; } catch (_e) { /* yoksay */ }
    let el = document.getElementById('bugun-karti');
    if (kapali === bugun) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'bugun-karti'; hdr.insertAdjacentElement('afterend', el); }
    const me = currentUser.Email, ad = String(currentUser.Ad || me.split('@')[0]).split(' ')[0];
    const kt = (a, b, renk) => '<div style="flex:1;min-width:72px;text-align:center;background:rgba(255,255,255,.07);border-radius:10px;padding:7px 4px"><div style="font-size:1.05rem;font-weight:800;color:' + (renk || '#fff') + '">' + a + '</div><div style="font-size:.54rem;opacity:.65;margin-top:1px">' + b + '</div></div>';
    let govde = '', oneri = '';
    if (isDestek()) {
      const sv = window.Sevkiyat && window.Sevkiyat.ozet ? window.Sevkiyat.ozet() : null, tl = window.Sevkiyat && window.Sevkiyat.talepOzet ? window.Sevkiyat.talepOzet() : null;
      govde = (sv ? kt(sv.bekleyen, 'hazırlanacak sevkiyat', '#fbbf24') + kt(sv.hazir, 'depoda hazır') + kt(sv.bugunSeri, 'bugün seri girişi') + kt(sv.bugunTeslim, 'bugün teslim', '#4ade80') : '')
            + (tl && tl.yuklu ? kt(tl.bekleyen, 'bekleyen talep', '#fbbf24') + kt(tl.bugunYola, 'bugün yola çıkan') : '');
      if (!sv || !sv.yuklu) oneri = 'Sevkiyat/Talepler sekmesini açınca sayılar güncellenir.';
      else if (sv.bekleyen + (tl && tl.yuklu ? tl.bekleyen : 0) > 0) oneri = 'Bekleyen işlerle başlayabilirsiniz.';
    } else {
      const o = analizBugunOzet(me, proposals, sales, bugun);
      govde = kt(o.teklifBugun, 'bugün teklif') + kt(o.satisBugun, 'bugün satış', '#4ade80') + kt(o.tutarBugun ? Math.round(o.tutarBugun / 1000) + 'k₺' : '—', 'bugün ciro')
            + kt(o.bekleyen, 'bekleyen teklif', o.bekleyen7 ? '#fbbf24' : '#fff') + kt(o.ayOrtSepet ? (o.ayOrtSepet / 1000).toFixed(1) + 'k₺' : '—', 'ay ort. sepet')
            + (o.ayElleOran != null ? kt('%' + o.ayElleOran, 'elle indirim (ay)', o.ayElleOran >= 6 ? '#fbbf24' : '#fff') : '');
      if (o.bekleyen7 > 0) oneri = o.bekleyen7 + ' teklifiniz 7 günü geçti — müşteriyi arayıp durumunu öğrenebilirsiniz.';
      else if (o.ayElleOran != null && o.ayElleOran >= 6) oneri = 'Bu ay elle indirim oranınız %' + o.ayElleOran + ': önce kampanya/taksit avantajını anlatmak marjı korur.';
      else if (o.bekleyen > 0) oneri = o.bekleyen + ' bekleyen teklifiniz var; hatırlatma mesajı göndermek dönüşümü artırır.';
    }
    el.innerHTML = '<div style="margin:8px 12px 0;padding:10px 12px;border-radius:16px;background:linear-gradient(135deg,#0f172a,#1e293b);color:#fff;box-shadow:0 4px 18px rgba(15,23,42,.25)">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px"><div style="font-size:.78rem;font-weight:800">☀️ Merhaba ' + String(ad).replace(/</g, '') + ' — Bugün</div>' +
      '<button onclick="kapatBugunKarti()" aria-label="Kapat" style="background:rgba(255,255,255,.12);border:none;color:#fff;border-radius:50%;width:24px;height:24px;font-size:.7rem;cursor:pointer">✕</button></div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap">' + govde + '</div>' +
      (oneri ? '<div style="margin-top:8px;font-size:.64rem;opacity:.85;line-height:1.4">💡 ' + oneri + '</div>' : '') + '</div>';
  } catch (e) { console.warn('renderBugunKarti:', e); }
}
function kapatBugunKarti() { try { localStorage.setItem('aygun_bugun_kapat', _bugunIstanbul()); } catch (_e) { /* yoksay */ } const el = document.getElementById('bugun-karti'); if (el) el.remove(); }
window.renderBugunKarti = renderBugunKarti; window.kapatBugunKarti = kapatBugunKarti;
function analizSaatBarHTML(d) {
  const mx = Math.max(1, ...d.satis.map((v, h) => v + d.kacti[h]));
  return [...Array(24).keys()].map(h => {
    const sa = d.satis[h], ka = d.kacti[h], top = sa + ka, sW = top ? Math.min(100, Math.round(sa / mx * 100)) : 0, kW = top ? Math.min(100 - sW, Math.round(ka / mx * 100)) : 0;
    return '<div style="display:flex;align-items:center;gap:4px;margin-bottom:2px"><span style="width:20px;color:var(--text-3);text-align:right;font-size:.50rem;flex-shrink:0">' + String(h).padStart(2, '0') + '</span>' +
      '<div style="flex:1;height:8px;border-radius:2px;background:#f1f5f9;overflow:hidden;display:flex"><div style="width:' + sW + '%;background:#16a34a;height:100%;flex-shrink:0"></div><div style="width:' + kW + '%;background:#dc2626;height:100%;flex-shrink:0"></div></div>' +
      '<span style="width:18px;color:var(--text-2);font-size:.50rem;flex-shrink:0">' + (top > 0 ? top : '') + '</span></div>';
  }).join('');
}
function _analizYenidenCiz() {
  const c = document.getElementById('funnel-analiz-konteynir'), s = window._funnelCache;
  if (c && s) _renderFunnelHTML(c, s.aktifFiltre, s);
}
window._analizSaatFiltre = (gun, gece) => { if (gun !== undefined) window._analizSaatGun = gun; if (gece !== undefined) window._analizSaatGece = gece; _analizYenidenCiz(); };
window._analizFiyatEsik = v => { window._analizMinFiyat = Number(v) || 0; _analizYenidenCiz(); };
window._analizMinOrnekAyar = () => { const v = parseInt(prompt('Personel rozeti/sıralaması için en az kaç oturum gereksin? (şu an ' + analizMinOrnek() + ')', String(analizMinOrnek())), 10); if (v > 0) { try { localStorage.setItem('aygun_analiz_min_ornek', String(v)); } catch (_e) { /* yoksay */ } loadFunnelAnaliz(null, true); } };
window._analizHaricAyar = () => { const v = prompt('Analizden hariç tutulacak ürün adı parçaları (virgülle ayırın):', analizHaricListe().join(', ')); if (v != null) { try { localStorage.setItem('aygun_analiz_haric', JSON.stringify(v.split(',').map(x => x.trim()).filter(Boolean))); } catch (_e) { /* yoksay */ } loadFunnelAnaliz(null, true); } };
// ═══ /V11.97 ═══

async function loadFunnelAnaliz(gunAralik = null, force = false) {
  // V12.15: yeni Analiz düzeni (analiz.js) varsa eski huni ekranı çizilmez
  if (window.Analiz && window.Analiz.ac && document.getElementById('analiz-yeni')) { const _t = document.getElementById('tab-analiz'); return (_t && _t.classList.contains('active')) ? window.Analiz.ac(!!force) : undefined; }
  const cont = document.getElementById('funnel-analiz-konteynir');
  if (!cont) return;
  
  // Cooldown kaldırıldı — aggregation sistemi çok hızlı (eski 5 dk bekleme gereksiz)
  // Ardışık hızlı tıklamalar için sadece reqToken koruması yeterli.
  const simdi = Date.now();
  
  // ✅ DÜZELTME: Eski "zaten çalışıyorsa hiç başlama" engeli kaldırıldı.
  // Bu engel, hızlı ardışık filtre tıklamalarında (örn. 30 gün → 90 gün → Özel)
  // sonraki tıklamaların sorgusunu hiç başlatmadan iptal ediyor, ekran butonları
  // güncellenmiş görünse de rakamlar ÖNCEKİ filtreden kalıyordu.
  // Artık her çağrı kendi kimliğini (token) alır; render anında sadece EN SON
  // başlatılan istek ekrana yazar — daha eski biri tamamlanırsa sessizce yutulur.
  const _myReqToken = ++_funnelReqToken;
  _isFunnelLoading = true;
  _lastFunnelLoadTime = simdi;
  
  cont.innerHTML = '<div class="admin-empty" style="padding:24px">⏳ Analiz yükleniyor…</div>';

  // ── TARİH ARALIĞI BELİRLE ────────────────────────────────────
  let limitDate, limitDateEnd, gosterimLabel;
  const tarihBas = cont.dataset.tarihBas;
  const tarihBit = cont.dataset.tarihBit;
  
  if (tarihBas && tarihBit) {
    limitDate    = new Date(tarihBas + 'T00:00:00');
    // tarihBitQuery = hızlı seçimde gün+1 (gece 00:00); tarihBit ise görüntü tarihi
    const tarihBitQuery = cont.dataset.tarihBitQuery || tarihBit;
    limitDateEnd = new Date(tarihBitQuery + 'T23:59:59');
    // Gün farkını hesapla
    const diffMs  = limitDateEnd - limitDate;
    const diffGun = Math.round(diffMs / 86400000);
    gosterimLabel = diffGun <= 1
      ? tarihBas
      : `${tarihBas} → ${tarihBit}`;
    gunAralik = diffGun;
  } else {
    // Default: son 90 gün (artık özet tabanlı — hızlı ve limitssiz)
    const g = gunAralik || 90;
    const _defBugun = new Date();
    const _defBas   = new Date(_defBugun.getTime() - g*86400000);
    limitDate    = _defBas; // hybrid fetcher artık bunu kullanmıyor ama uyumluluk için bırak
    limitDateEnd = null;
    gosterimLabel = `Son ${g} gün`;
    gunAralik = g;
    // Dataset'e yaz ki render tarafı bilsin
    cont.dataset.tarihBas = _istanbulTarih(_defBas);
    cont.dataset.tarihBit = _istanbulTarih(_defBugun);
    cont.dataset.tarihTip = cont.dataset.tarihTip || '90';
  }

  console.log(`📊 Funnel analiz: ${gosterimLabel} (${new Date().toISOString()})`);

  // ── FİLTRE SEÇİMİ (Saha / Destek / Admin / Tümü) ─────────────────
  // ✅ DÜZELTME: aktifFiltre/aktifMagaza artık sorgudan ÖNCE okunuyor; böylece
  // "veri yok" durumunda da doğru/aktif filtre paneli render edilebiliyor.
  let aktifFiltre = cont.dataset.funnelFiltre || 'saha';
  const aktifMagaza = cont.dataset.magazaFiltre || 'hepsi';

  try {
    // ── Hybrid veri çekici: bugün/dün ham log + öncesi özet dokümanlar ──
    // Artık startAfter sayfalama yok; tavan yok; yıllık/çok yıllık analiz sorunsuz.
    const allLogs = await _fetchFunnelHybrid(
      cont.dataset.tarihBas,
      cont.dataset.tarihBit || _istanbulTarih(new Date())
    );

    // ✅ DÜZELTME: Bu sırada kullanıcı başka bir filtreye tıklayıp daha yeni
    // bir istek başlattıysa, bu eski (bayat) isteğin sonucu ekrana YAZILMAZ.
    if (_myReqToken !== _funnelReqToken) return;

    if (!allLogs.length) {
      // ✅ DÜZELTME: Filtre paneli SİLİNMİYOR — kullanıcı her zaman tarih/rol/
      // mağaza filtresini değiştirebilir, ekranda kilitli kalmaz.
      cont.innerHTML = _renderFunnelFilterPanelHTML(cont, aktifFiltre, 0, gosterimLabel)
        + `<div class="admin-empty" style="margin-top:10px">📭 ${gosterimLabel} için veri yok.<br><span style="font-size:.72rem;color:var(--text-3)">Sepet kapatılınca burada görünecek.</span></div>`;
      return;
    }

    // ✅ Filtre butonlarının stillerini güncelle
    document.querySelectorAll('.funnel-filter-btn').forEach(btn => {
      const isActive = btn.dataset.filter === aktifFiltre;
      btn.style.borderColor = isActive ? 'var(--red)' : 'var(--border)';
      btn.style.background = isActive ? 'var(--red)' : 'var(--surface)';
      btn.style.color = isActive ? '#fff' : 'var(--text-2)';
    });
    
    // Logları filtrele
    // Funnel filtre eşleşmesi:
    //   Saha   → funnelRol === 'saha'   (Rol: 'satis')
    //   Destek → funnelRol === 'destek' (Rol: 'destek')
    //   Admin  → funnelRol === 'admin'  (Rol: 'admin')
    //   Tümü   → hepsi
    const rolFiltreli = aktifFiltre === 'hepsi'
      ? allLogs
      : allLogs.filter(l => {
          const rol = l.funnelRol || 'saha';
          if (aktifFiltre === 'saha')   return rol === 'saha';
          if (aktifFiltre === 'destek') return rol === 'destek';
          if (aktifFiltre === 'admin')  return rol === 'admin';
          return false;
        });
    const logs = aktifMagaza === 'hepsi'
      ? rolFiltreli
      : rolFiltreli.filter(l => (l.magazaTipi||'BELIRSIZ').toUpperCase() === aktifMagaza.toUpperCase());
    
    // Log sayısı sıfırsa uyarı göster
    if (logs.length === 0) {
      // ✅ DÜZELTME: Burada da filtre paneli korunuyor — "Destek" gibi boş
      // sonuç veren bir filtrede artık ekran kilitlenmiyor, kullanıcı aynı
      // panelden tek tıkla başka bir role/tarihe geçebiliyor.
      cont.innerHTML = _renderFunnelFilterPanelHTML(cont, aktifFiltre, 0, gosterimLabel)
        + `<div class="admin-empty" style="margin-top:10px">📭 "${aktifFiltre === 'saha' ? '👷 Saha' : aktifFiltre === 'destek' ? '🖥 Destek' : aktifFiltre === 'admin' ? '👑 Admin' : '🌐 Tümü'}" filtresinde veri yok.<br><span style="font-size:.72rem;color:var(--text-3)">Yukarıdaki butonlardan farklı bir filtre deneyin.</span></div>`;
      return;
    }
    // ── TARİH DİLİMLERİ (Momentum) ────────────────────────────
    const bugun    = new Date().toISOString().split('T')[0];
    const son7Basi = new Date(Date.now() -  7*86400000).toISOString().split('T')[0];
    const onc7Basi = new Date(Date.now() - 14*86400000).toISOString().split('T')[0];

    const son7Logs  = logs.filter(l => (l.tarih||'') >= son7Basi);
    const onc7Logs  = logs.filter(l => (l.tarih||'') >= onc7Basi && (l.tarih||'') < son7Basi);
    const bugunLogs = logs.filter(l => (l.tarih||'').startsWith(bugun));

    // ── GENEL SAYILAR ──────────────────────────────────────────
    // Aggregate-aware: özet satırlarında _satis/_kacti/_hareketsizlik kullan
    const HAREKETSIZLIK_NEDEN = 'Hareketsizlik (Arka Plan)';
    function _logSatis(l)        { return l._isAggregate ? (l._satis        || 0) : (l.sonuc === 'satis' ? 1 : 0); }
    function _logKacti(l)        { return l._isAggregate ? (l._kacti        || 0) : (l.sonuc === 'kacti' && l.neden !== HAREKETSIZLIK_NEDEN ? 1 : 0); }
    function _logHareketsiz(l)   { return l._isAggregate ? (l._hareketsizlik|| 0) : (l.sonuc === 'kacti' && l.neden === HAREKETSIZLIK_NEDEN ? 1 : 0); }
    function _logOturum(l)       { return l._isAggregate ? (l._oturumSayisi || 1) : 1; }

    const totN = logs.reduce((s,l) => s + _logOturum(l), 0);
    const totS = logs.reduce((s,l) => s + _logSatis(l), 0);
    const totK = logs.reduce((s,l) => s + _logKacti(l), 0);
    const totHareketsiz = logs.reduce((s,l) => s + _logHareketsiz(l), 0);

    // Gerçek dönüşüm oranı (hareketsizlik hariç)
    const donusumGercek = totN === 0 ? 0 : ((totS / totN) * 100).toFixed(1);

    // ── MOMENTUM ──────────────────────────────────────────────
    const s7S = son7Logs.reduce((s,l) => s + _logSatis(l), 0);
    const o7S = onc7Logs.reduce((s,l) => s + _logSatis(l), 0);
    const momOturum = onc7Logs.length === 0
      ? (son7Logs.length > 0 ? '+100' : '0')
      : ((son7Logs.length - onc7Logs.length) / onc7Logs.length * 100).toFixed(1);
    const momSatis = onc7Logs.length === 0 ? 0 : ((s7S - o7S) / Math.max(onc7Logs.length, 1) * 100).toFixed(1);
    const momYeterli = analizOncekiYeterli(logs, onc7Basi);   // V11.97: sistem yeniyse +%163 gibi yanıltıcı kıyas gösterme
    const momIcon  = parseFloat(momOturum) > 0 ? '📈' : parseFloat(momOturum) < 0 ? '📉' : '➡️';
    const momCol   = parseFloat(momOturum) > 0 ? '#22c55e' : parseFloat(momOturum) < 0 ? '#ef4444' : '#94a3b8';

    // ── SEPETKATEGORİSİ DAĞILIMI ──────────────────────────────
    const katMap = { Altin:0, Gumus:0, Standart:0 };
    logs.forEach(l => { const kc = analizKategoriSayi(l); katMap.Altin += kc.Altin; katMap.Gumus += kc.Gumus; katMap.Standart += kc.Standart; });

    // ── FİYAT İTİRAZI ALAN TOP 3 ÜRÜN ────────────────────────
    const fiyatiPahali = {};
    logs.forEach(l => {
      if (l.sonuc === 'kacti' && l.neden === 'Fiyat Pahalı') {
        (l.bakilanFiyatlar || []).forEach(u => {
          if (u) fiyatiPahali[u] = (fiyatiPahali[u] || 0) + 1;
        });
      }
    });
    // Minimum 3 itiraz eşiği: daha az itiraz istatistiksel anlamsız
    const MIN_ITIRAZ = 3;
    const top3Pahali = Object.entries(fiyatiPahali)
      .filter(([,n]) => n >= MIN_ITIRAZ)
      .sort((a,b) => b[1]-a[1]).slice(0,3);

    // ── ÜRÜN ISI HARİTASI ─────────────────────────────────────
    // Ürünler yüklü değilse önce yükle
    let _urunlerForMap = window._cachedUrunler || allProducts || [];
    if (!_urunlerForMap.length) {
      try {
        const _r = await fetch(dataUrl('urunler.json'), { cache: 'no-cache' });
        const _j = safeJSON(await _r.text());
        _urunlerForMap = Array.isArray(_j.data) ? _j.data : (Array.isArray(_j) ? _j : []);
        window._cachedUrunler = _urunlerForMap;
        if (!allProducts.length) allProducts = _urunlerForMap;
      } catch(e) { console.warn('Urun listesi yuklenemedi:', e); }
    }

    // Ürün adı → stok, nakit, kod haritası
    const _urunBilgi = {};
    _urunlerForMap.forEach(p => {
      const keys = Object.keys(p);
      const uKey = keys.find(k => norm(k) === 'urun');
      if (uKey && p[uKey]) {
        _urunBilgi[p[uKey]] = {
          stok:  Number(p.Stok || p.stok || 0),
          nakit: parseFloat(p.Nakit || p.nakit || 0),
          kod:   p.Kod || p.kod || ''
        };
      }
    });

    // Her ürün için blur (ilgi) ve satış sayısını hesapla
    const urunIsiMap = {}; // { urunAdi: { blur:n, satis:n, sepet:n, l3:n, l3Kacti:n, nedenMap:{} } }

    logs.forEach(log => {
      // Blur kaynağı: blurUrunListesi (yeni) veya bakilanFiyatlar (eski)
      const blurListesi = log.blurUrunListesi || log.bakilanFiyatlar || [];
      blurListesi.forEach(u => {
        if (!u) return;
        if (!urunIsiMap[u]) urunIsiMap[u] = { blur:0, satis:0, sepet:0, l3:0, l3Kacti:0, nedenMap:{} };
        urunIsiMap[u].blur++;
        // Kaçış nedeni ürün bazında topla
        if (log.sonuc === 'kacti' && log.neden) {
          const n = log.neden;
          // Hareketsizlik sistem temizliğidir, gerçek kaçış nedeni değildir —
          // nedenMap'e yazılmaz, ayrıca takip edilir.
          if (n !== 'Hareketsizlik (Arka Plan)') {
            urunIsiMap[u].nedenMap[n] = (urunIsiMap[u].nedenMap[n] || 0) + 1;
          }
        }
        if ((log.intentLevel || 0) >= 3) {
          urunIsiMap[u].l3++;
          if (log.sonuc === 'kacti') urunIsiMap[u].l3Kacti++;
        }
      });
      // Sepet sayısı
      (log.urunler || []).forEach(u => {
        const ad = u.urun || u;
        if (!ad) return;
        if (!urunIsiMap[ad]) urunIsiMap[ad] = { blur:0, satis:0, sepet:0, l3:0, l3Kacti:0, nedenMap:{} };
        urunIsiMap[ad].sepet++;
      });
      // Satış kaynağı: sepete eklenen + sonuç satis
      if (log.sonuc === 'satis' || log.sonuc === 'teklif') {
        (log.urunler || []).forEach(u => {
          const ad = u.urun || u;
          if (!ad) return;
          if (!urunIsiMap[ad]) urunIsiMap[ad] = { blur:0, satis:0, sepet:0, l3:0, l3Kacti:0, nedenMap:{} };
          if (log.sonuc === 'satis') urunIsiMap[ad].satis++;
        });
      }
    });

    // proposals + sales'tan da satış ekle (daha geniş veri)
    proposals.forEach(p => (p.urunler||[]).forEach(u => {
      if (!u.urun) return;
      if (!urunIsiMap[u.urun]) urunIsiMap[u.urun] = { blur:0, satis:0, sepet:0, l3:0, l3Kacti:0, nedenMap:{} };
      if (p.durum === 'satisDondu') urunIsiMap[u.urun].satis++;
    }));
    sales.forEach(s => (s.urunler||[]).forEach(u => {
      if (!u.urun) return;
      if (!urunIsiMap[u.urun]) urunIsiMap[u.urun] = { blur:0, satis:0, sepet:0, l3:0, l3Kacti:0, nedenMap:{} };
      urunIsiMap[u.urun].satis++;
    }));

    // Toplam blur ve stok bilgisi
    const toplamBlur = Object.values(urunIsiMap).reduce((s,v) => s + v.blur, 0);

    // 4 Davranış Grubu
    const vitrinsampiyonlari = []; // Çok blur + çok satış
    const direktenDonenler   = []; // Çok blur + az satış (L3'te kayıp var)
    const sessizDegerler     = []; // Az blur + çok satış
    const olduStok           = []; // Sıfır blur + stok > 0

    // Eşik: blur medyanının üstü = "çok", altı = "az"
    const blurDeger = Object.values(urunIsiMap).map(v => v.blur).filter(v => v > 0);
    const blurMedyan = blurDeger.length
      ? blurDeger.sort((a,b)=>a-b)[Math.floor(blurDeger.length/2)]
      : 1;
    const satisDeger = Object.values(urunIsiMap).map(v => v.satis).filter(v => v > 0);
    const satisMedyan = satisDeger.length
      ? satisDeger.sort((a,b)=>a-b)[Math.floor(satisDeger.length/2)]
      : 1;

    const _haricL = analizHaricListe();
    Object.entries(urunIsiMap).forEach(([ad, v]) => {
      if (analizHaricMi(ad, _haricL)) return;   // V11.97: test/deneme ürünleri analizden hariç
      const blurCok  = v.blur >= blurMedyan;
      const satisCok = v.satis >= Math.max(1, satisMedyan);
      const bilgi    = _urunBilgi[ad] || { stok:0, nakit:0 };

      // En sık kaçış nedeni "Hareketsizlik" mi? → gerçek kaçış verisi yok
      const topNeden = Object.entries(v.nedenMap || {}).sort((a,b) => b[1]-a[1])[0];
      const topNedenAdi = topNeden ? topNeden[0] : '';
      const sadceHareketsizlik =
        topNedenAdi === 'Hareketsizlik (Arka Plan)' &&
        Object.keys(v.nedenMap || {}).length === 1;

      const obj = { ad, ...v, ...bilgi,
        donusum: v.blur === 0 ? 0 : Math.round((v.satis / v.blur) * 100),
        l3DonuPct: v.l3 === 0 ? null : Math.round(((v.l3-v.l3Kacti)/v.l3)*100),
        sadceHareketsizlik  // DD tablosunda uyarı için
      };
      if (blurCok && satisCok) {
        vitrinsampiyonlari.push(obj);
      } else if (blurCok && !satisCok) {
        // Tüm kaçışları hareketsizlik olan ürünleri DD'ye ALMA
        // Sistem temizliği nedeniyle kaçmış — gerçek müşteri kararı değil
        if (!sadceHareketsizlik) direktenDonenler.push(obj);
      } else if (!blurCok && satisCok) {
        sessizDegerler.push(obj);
      }
      // olduStok: allProducts üzerinden — hiç blur almamış stoklu ürünler
    });

    // Ölü stok: stok > 0 ama hiç blur yok
    _urunlerForMap.forEach(p => {
      const keys = Object.keys(p);
      const uKey = keys.find(k => norm(k) === 'urun');
      if (!uKey || !p[uKey]) return;
      const ad = p[uKey];
      const stok = Number(p.Stok || 0);
      if (analizHaricMi(ad, _haricL)) return;
      if (stok > 0 && (!urunIsiMap[ad] || urunIsiMap[ad].blur === 0)) {
        olduStok.push({ ad, stok, nakit: parseFloat(p.Nakit||0) });
      }
    });

    // Sırala
    direktenDonenler.sort((a,b) => b.blur - a.blur);
    vitrinsampiyonlari.sort((a,b) => b.satis - a.satis);
    sessizDegerler.sort((a,b) => b.satis - a.satis);
    olduStok.sort((a,b) => (b.stok * (b.nakit||0)) - (a.stok * (a.nakit||0)) || b.stok - a.stok);   // V11.97: stok değeri sırası

    console.log('🌡 Urun Isi Haritasi:', Object.keys(urunIsiMap).length,
      'urun | VS:', vitrinsampiyonlari.length,
      'DD:', direktenDonenler.length,
      'SD:', sessizDegerler.length,
      'OS:', olduStok.length);

    // gamSirali/gamEnIyi/gamEnKotu artık kullanılmıyor — uyumluluk için boş
    const gamSirali = [], gamEnIyi = [], gamEnKotu = [];

// ── PERSONEL İSTATİSTİKLERİ ──────────────────────────────
const pMap = {};
const saatSatis = Array(24).fill(0), saatKacti = Array(24).fill(0);
const saatBlur = Array(24).fill(0);  // Saatlik blur sayacı

logs.forEach(l => {
  const eid = l.personelId || '?';
  if (!pMap[eid]) pMap[eid] = {
    ad:l.personelAd||eid.split('@')[0], rol:l.funnelRol||'saha',
    magazaTipi: l.magazaTipi || '',
    toplam:0, satis:0, kacti:0, derinlikToplam:0, tutarToplam:0,
    benzersizToplam:0,
    bundleFirsat:0, bundleYapilan:0,
    altin:0, gumus:0, standart:0,
    blurToplam:0, kactiBelirtilmedi:0,
    // L3 Pazarlık Analizi
    l3Giris:0,    // Abaküs açan = L3'e giren
    l3Satis:0,   // L3'ten satışa dönen
    l3Kacti:0,   // L3'ten kaçan
    l3Ciro:0     // L3'te kaçırılan potansiyel ciro
  };
  const p = pMap[eid];
  // Aggregate-aware sayaçlar
  const _oturum  = _logOturum(l);
  const _lSatis  = _logSatis(l);
  const _lKacti  = _logKacti(l);
  p.toplam   += _oturum;
  p.satis    += _lSatis;
  p.kacti    += _lKacti;
  p.derinlikToplam  += l.derinlik||0;
  p.benzersizToplam += l.benzersizUrun || l.derinlik||0;
  p.tutarToplam     += l.toplamTutar||0;
  p.blurToplam      += l._isAggregate
    ? (l.benzersizBlurSayisi || 0) * _oturum
    : (l.bakilanFiyatlar || []).length;
  { const bs = analizBundleSayi(l); p.bundleFirsat += bs.firsat; p.bundleYapilan += bs.yapilan; }
  // L3 pazarlık analizi (intentLevel >= 3 → abaküs açıldı)
  // V11.97: özet satırları tüm oturumları L3/Bundle/Altın saymasın — sayaçlar özetten
  p.l3Giris += analizL3Sayi(l);
  p.l3Satis += analizL3Satis(l);
  p.l3Kacti += analizL3Kacti(l);
  p.l3Ciro  += (!l._isAggregate && (l.intentLevel || 0) >= 3 && _lKacti > 0) ? (l.toplamTutar || 0) : 0;
  { const kc = analizKategoriSayi(l); p.altin += kc.Altin; p.gumus += kc.Gumus; p.standart += kc.Standart; }
  if (l._isAggregate) { const ns = Object.values(l._kacisNedenleri || {}).reduce((a, b) => a + b, 0); p.kactiBelirtilmedi += Math.max(0, (l._kacti || 0) - ns) + ((l._kacisNedenleri || {})['Belirtilmedi'] || 0); }
  else if (l.sonuc === 'kacti' && l.neden !== HAREKETSIZLIK_NEDEN && !l.neden) p.kactiBelirtilmedi++;
  // Saatlik grafik: özet satırlarında _saatDagilimi kullan
  if (l._isAggregate && l._saatDagilimi) {
    Object.entries(l._saatDagilimi).forEach(([h, n]) => {
      const hi = parseInt(h, 10);
      if (hi >= 0 && hi <= 23) {
        saatSatis[hi] += _lSatis > 0 ? Math.round(_lSatis * n / Math.max(_oturum,1)) : 0;
        saatKacti[hi] += _lKacti > 0 ? Math.round(_lKacti * n / Math.max(_oturum,1)) : 0;
      }
    });
  } else {
    const h = l.saat ?? -1;
    if (h >= 0 && h <= 23) {
      if(l.sonuc==='satis') saatSatis[h]++;
      if(l.sonuc==='kacti' && l.neden !== HAREKETSIZLIK_NEDEN) saatKacti[h]++;
      saatBlur[h] += (l.bakilanFiyatlar || []).length;
    }
  }
});

    // ── L3 GLOBAL İSTATİSTİKLER (aggregate-aware) ──────────────
    const l3Toplam    = logs.reduce((s,l) => s + analizL3Sayi(l), 0);
    const l3Satis     = logs.reduce((s,l) => s + analizL3Satis(l), 0);
    // Hareketsizlik kaçışını gerçek L3 kaçışından ayır
    const l3Kacti          = logs.reduce((s,l) => s + analizL3Kacti(l), 0);
    const l3KactiHareketsiz= logs.reduce((s,l) => s + (analizL3Sayi(l) > 0 ? _logHareketsiz(l) : 0), 0);
    // Ciro kaybı: L3 (intentLevel>=3) gerçek kaçışlar.
    // toplamTutar 0 ise bakilanFiyatlar içindeki ürünlerin nakit fiyatından tahmin et
    const _urunNakitHarita = {};
    (window._cachedUrunler || allProducts || []).forEach(p => {
      const k = Object.keys(p).find(kk => (kk||'').toLowerCase() === 'urun');
      if (k && p[k]) _urunNakitHarita[p[k]] = parseFloat(p.Nakit || p.nakit || 0);
    });
    const _ciroSeen = new Set();
    const l3KayipCiro = logs
      .filter(l => (l.intentLevel||0) >= 3 && l.sonuc === 'kacti' && l.neden !== HAREKETSIZLIK_NEDEN)
      .reduce((s, l) => {
        const _ck = (l.personelId||'?') + '_' + (l.tarih||'') + '_' + (l.saat??'');
        if (_ciroSeen.has(_ck)) return s;
        _ciroSeen.add(_ck);
        const tutar = l.toplamTutar || 0;
        if (tutar > 0) return s + tutar;
        const tahmin = (l.bakilanFiyatlar || []).reduce((a, u) => a + (_urunNakitHarita[u] || 0), 0);
        return s + tahmin;
      }, 0);
    const l3Donusum   = l3Toplam === 0 ? 0 : ((l3Satis / l3Toplam) * 100).toFixed(1);

    // L3'te kaçanların neden dağılımı (hareketsizlik ayrı kategori)
    const l3NedenMap = {};
    logs.filter(l => (l.intentLevel||0) >= 3 && l.sonuc === 'kacti' && l.neden !== HAREKETSIZLIK_NEDEN).forEach(l => {
      const n = l.neden || 'Belirtilmedi';
      l3NedenMap[n] = (l3NedenMap[n] || 0) + 1;
    });
    const l3NedenSirali = Object.entries(l3NedenMap).sort((a,b) => b[1]-a[1]);

    // L3'te en çok kaçırılan ürünler (bakilanFiyatlar + intentLevel>=3 + kacti)
    const l3UrunMap = {};
    logs.filter(l => (l.intentLevel||0) >= 3 && l.sonuc === 'kacti').forEach(l => {
      (l.bakilanFiyatlar || []).forEach(u => {
        if (!u) return;
        if (!l3UrunMap[u]) l3UrunMap[u] = { kacti:0, ciro:0 };
        l3UrunMap[u].kacti++;
        l3UrunMap[u].ciro += l.toplamTutar || 0;
      });
    });
    const l3UrunSirali = Object.entries(l3UrunMap)
      .sort((a,b) => b[1].kacti - a[1].kacti).slice(0, 8);

    // Saatlik L3 kaçış dağılımı (hangi saatte abaküsten kaçılıyor)
    const saatL3Kacti = Array(24).fill(0);
    logs.filter(l => (l.intentLevel||0) >= 3 && l.sonuc === 'kacti').forEach(l => {
      const h = l.saat ?? -1;
      if (h >= 0) saatL3Kacti[h]++;
    });
    const l3SaatMax = Math.max(...saatL3Kacti, 1);

    // ── PERSONEL KARTLARI (Rozet Hesaplama) ───────────────────
    const _minOrnek = analizMinOrnek();
    function rozet(p) { return analizRozet(p, _minOrnek); }
    // V11.97: ortalama sepet + elle indirim satış kayıtlarından (kaçan tutarları karışmaz)
    const _satisPers = analizPersonelSatis(sales, cont.dataset.tarihBas || '', cont.dataset.tarihBit || '');
    Object.entries(pMap).forEach(([eid, p]) => { const x = _satisPers[eid]; p.ortSepet = x ? x.ortSepet : 0; p.satisKayit = x ? x.adet : 0; p.elleOran = x ? x.elleOran : null; p.elleAdet = x ? x.elleAdet : 0; });

    const personelHTML = Object.entries(pMap)
      .sort((a,b) => ((b[1].toplam >= _minOrnek) - (a[1].toplam >= _minOrnek)) || (b[1].satis/Math.max(b[1].toplam,1) - a[1].satis/Math.max(a[1].toplam,1)))
      .map(([,s]) => {
        const r    = rozet(s);
        const kO   = s.toplam===0?0:((s.kacti/s.toplam)*100).toFixed(0);
        const satis_kalan = s.toplam - s.satis - s.kacti;
        // Satış Oranı: Satış / Toplam Oturum
        const satisOranPct = s.toplam===0 ? 0 : ((s.satis/s.toplam)*100).toFixed(0);
        const satisCol = parseFloat(satisOranPct)>=50?'#16a34a':parseFloat(satisOranPct)>=25?'#f59e0b':'#dc2626';
        // Kapanış Oranı: L3 Satış / L3 Giriş (Abaküs'ten satışa dönüş)
        // l3Giris=0 → abaküs hiç açılmamış; "—" göster, renk gri
        // l3Giris>0 ama l3Satis=0 → abaküs açıldı ama hiç satış yok; kırmızı
        const _l3Oran = (s.l3Giris > 0 && s.l3Satis >= 0)
          ? s.l3Satis / s.l3Giris : null;
        const l3KapanisOran = s.l3Giris === 0
          ? '—'
          : (_l3Oran * 100).toFixed(0) + '%';
        const l3KapCol = s.l3Giris === 0 ? '#94a3b8'
          : _l3Oran >= 0.6 ? '#16a34a'
          : _l3Oran >= 0.3 ? '#f59e0b' : '#dc2626';
        // Rol etiketi
        let rolEtiketi = '';
        if (s.rol === 'saha') rolEtiketi = '👷 Saha';
        else if (s.rol === 'destek') rolEtiketi = '🖥 Destek';
        else if (s.rol === 'admin') rolEtiketi = '👑 Admin';
        else rolEtiketi = '👤 Personel';

        // Derinlik ve çeşitlilik ortalama
        const aD = s.toplam === 0 ? 0 : (s.derinlikToplam  / s.toplam).toFixed(1);
        const aC = s.toplam === 0 ? 0 : (s.benzersizToplam / s.toplam).toFixed(1);
        // Rozet tooltip kriteri
        const rozetTooltip = r.az ? ('Az veri: en az ' + _minOrnek + ' oturum gerekir — rozet/sıralama verilmez')
                           : r.l === 'Altın'     ? 'Satış oranı ≥ %70'
                           : r.l === 'Gümüş'     ? 'Satış oranı %45–69'
                           : r.l === 'Bronz'      ? 'Satış oranı %25–44'
                           : 'Satış oranı < %25 — gelişme potansiyeli var';
        // Kaçan vurgu rengi
        const kactiVurgu = parseFloat(kO) >= 50 ? '#dc2626' : parseFloat(kO) >= 30 ? '#f59e0b' : '#64748b';

        // Mağaza badge
        const magazaBadge = s.magazaTipi
          ? (s.magazaTipi.toUpperCase() === 'AVM'
            ? `<span style="font-size:.56rem;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;border-radius:6px;padding:1px 6px;font-weight:700">🏬 AVM</span>`
            : `<span style="font-size:.56rem;background:#fdf4ff;color:#7e22ce;border:1px solid #e9d5ff;border-radius:6px;padding:1px 6px;font-weight:700">🏪 Çarşı</span>`)
          : '';

        // Kazanç özeti (tutar varsa)
        const ortTutar = s.ortSepet || 0;
        const tutarStr = (ortTutar > 0
          ? `<span title="Satış kayıtlarından ortalama sepet (${s.satisKayit} satış)" style="font-size:.56rem;color:#059669;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:6px;padding:1px 6px;font-weight:700">⌀ ${(ortTutar/1000).toFixed(1)}k₺ sepet</span>` : '')
          + (s.elleOran != null ? `<span title="Elle verilen indirim / liste toplamı (kampanya indirimi hariç; ${s.elleAdet} satış)" style="font-size:.56rem;color:${s.elleOran>=6?'#b45309':'#475569'};background:${s.elleOran>=6?'#fffbeb':'#f1f5f9'};border:1px solid ${s.elleOran>=6?'#fde68a':'#e2e8f0'};border-radius:6px;padding:1px 6px;font-weight:700">✂ elle %${s.elleOran}</span>` : '')
          + (r.az ? `<span style="font-size:.56rem;color:#64748b;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:6px;padding:1px 6px;font-weight:700">🔎 az veri</span>` : '');

        // Bundle oranı
        const bundleOran = s.bundleFirsat > 0 ? Math.round(s.bundleYapilan/s.bundleFirsat*100) : null;
        const bundleStr = bundleOran !== null
          ? `<div style="text-align:center;background:${bundleOran>=50?'#f0fdf4':'#fff7ed'};border-radius:8px;padding:6px 4px;border:1px solid ${bundleOran>=50?'#bbf7d0':'#fed7aa'}">
              <b style="font-size:.86rem;color:${bundleOran>=50?'#15803d':'#c2410c'}">${bundleOran}%</b>
              <div style="font-size:.56rem;color:${bundleOran>=50?'#15803d':'#c2410c'};margin-top:1px;font-weight:700">🎁 Bundle</div>
              <div style="font-size:.52rem;color:#94a3b8" title="Bundle dönüşümü: ${s.bundleYapilan} başarılı / ${s.bundleFirsat} fırsat">${s.bundleYapilan}/${s.bundleFirsat}</div>
            </div>`
          : `<div style="text-align:center;background:#f8fafc;border-radius:8px;padding:6px 4px;border:1px solid #e2e8f0">
              <b style="font-size:.86rem;color:#cbd5e1">—</b>
              <div style="font-size:.56rem;color:#94a3b8;margin-top:1px;font-weight:700">Bundle</div>
              <div style="font-size:.52rem;color:#cbd5e1">Fırsat yok</div>
            </div>`;

        return `
<div data-personel-id="1"
  data-personel-ad="${s.ad}"
  data-satis-oran="${satisOranPct}"
  data-satis-adet="${s.satis}"
  data-toplam-adet="${s.toplam}"
  data-magaza="${s.magazaTipi||''}"
  data-rozet="${r.e}"
  style="background:var(--surface);border:1.5px solid #e8ecf5;border-radius:20px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,.06)">

  <!-- Kart Başlık Bandı -->
  <div style="background:linear-gradient(135deg,#0f172a 0%,#1e293b 100%);padding:12px 14px;display:flex;align-items:center;justify-content:space-between">
    <div style="display:flex;align-items:center;gap:10px">
      <div style="width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,${r.c},${r.c}cc);display:flex;align-items:center;justify-content:center;font-size:.72rem;font-weight:800;color:#fff;flex-shrink:0;box-shadow:0 2px 8px ${r.c}44">
        ${s.ad.slice(0,2).toUpperCase()}
      </div>
      <div>
        <div style="font-size:.88rem;font-weight:800;color:#f1f5f9;line-height:1.2">${s.ad}</div>
        <div style="display:flex;gap:4px;align-items:center;margin-top:3px;flex-wrap:wrap">
          <span style="font-size:.58rem;color:#64748b;font-weight:600">${rolEtiketi}</span>
          ${magazaBadge}
          ${tutarStr}
        </div>
      </div>
    </div>
    <!-- Rozet -->
    <div title="${rozetTooltip}" style="background:${r.c}20;border:1.5px solid ${r.c}55;border-radius:20px;padding:3px 10px;font-size:.63rem;font-weight:800;color:${r.c};cursor:help;white-space:nowrap;flex-shrink:0">
      ${r.e} ${r.l}
    </div>
  </div>

  <!-- Progress Bar: Satış / Bekleyen / Kaçan -->
  <div style="height:10px;display:flex;gap:1px;background:#f1f5f9">
    <div style="flex:${s.satis||0};background:#22c55e;min-width:0"></div>
    <div style="flex:${satis_kalan>0?satis_kalan:0};background:#f59e0b;min-width:0"></div>
    <div style="flex:${s.kacti||0};background:#ef4444;min-width:0"></div>
  </div>

  <!-- Metrik Grid -->
  <div style="padding:12px 14px">

    <!-- 3 Ana KPI -->
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:10px">
      <!-- Satış Oranı -->
      <div style="background:#f0fdf4;border-radius:12px;padding:8px 6px;text-align:center;border:1px solid #bbf7d0">
        <div style="font-size:1.25rem;font-weight:900;color:${satisCol};line-height:1">${satisOranPct}%</div>
        <div style="font-size:.58rem;color:#15803d;font-weight:700;margin-top:3px">Satış Oranı</div>
        <div style="font-size:.52rem;color:#86efac;margin-top:1px">${s.satis} / ${s.toplam}</div>
      </div>
      <!-- Kapanış Oranı -->
      <div style="background:${s.l3Giris===0?'#f8fafc':l3KapCol==='#16a34a'?'#f0fdf4':l3KapCol==='#f59e0b'?'#fffbeb':'#fef2f2'};border-radius:12px;padding:8px 6px;text-align:center;border:1.5px solid ${s.l3Giris===0?'#e2e8f0':l3KapCol}44">
        <div style="font-size:1.25rem;font-weight:900;color:${l3KapCol};line-height:1">${l3KapanisOran}</div>
        <div style="font-size:.58rem;color:${l3KapCol};font-weight:700;margin-top:3px">${s.l3Giris===0?'Abaküs Yok':'Kapanış'}</div>
        <div style="font-size:.52rem;color:#94a3b8;margin-top:1px">${s.l3Giris===0?'açılmadı':s.l3Giris+' abaküs'}</div>
      </div>
      <!-- Kaçan -->
      <div style="background:${parseFloat(kO)>=50?'#fef2f2':parseFloat(kO)>=30?'#fffbeb':'#f8fafc'};border-radius:12px;padding:8px 6px;text-align:center;border:1px solid ${kactiVurgu}30">
        <div style="font-size:1.25rem;font-weight:900;color:${kactiVurgu};line-height:1">${kO}%</div>
        <div style="font-size:.58rem;color:${kactiVurgu};font-weight:700;margin-top:3px">Kaçan</div>
        <div style="font-size:.52rem;color:#94a3b8;margin-top:1px">${s.kacti} müşteri</div>
      </div>
    </div>

    <!-- Alt Detay Satırı -->
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:8px">
      <!-- Bundle -->
      ${bundleStr}
      <!-- Sepet Kalitesi -->
      <div style="text-align:center;background:#fafbff;border-radius:8px;padding:6px 4px;border:1px solid #e0e7ff">
        <div style="font-size:.86rem;font-weight:800;color:#4338ca">🥇${s.altin} 🥈${s.gumus}</div>
        <div style="font-size:.56rem;color:#4338ca;margin-top:1px;font-weight:700">Sepet Kalitesi</div>
        <div style="font-size:.52rem;color:#94a3b8">${s.standart} standart</div>
      </div>
      <!-- Derinlik & Çeşitlilik -->
      <div title="Derinlik: ort. ürün sayısı | Çeşitlilik: ort. farklı ürün" style="text-align:center;background:#f8fafc;border-radius:8px;padding:6px 4px;border:1px solid #e2e8f0;cursor:help">
        <div style="font-size:.86rem;font-weight:800;color:#475569">D:${aD}</div>
        <div style="font-size:.56rem;color:#475569;margin-top:1px;font-weight:700">Ç:${aC}</div>
        <div style="font-size:.52rem;color:#94a3b8">Derinlik/Çeş.</div>
      </div>
    </div>

    <!-- Müşteri sayısı footer -->
    <div style="display:flex;align-items:center;justify-content:space-between;padding-top:8px;border-top:1px solid #f1f5f9">
      <span style="font-size:.60rem;color:#94a3b8">${s.toplam} müşteri oturumu</span>
      <span style="font-size:.60rem;color:#94a3b8">${s.blurToplam} fiyat bakışı</span>
    </div>
  </div>
</div>`;
      }).join('');

    // ── SAATLİK YOĞUNLUK BARI — null/undefined korumalı ──────────
    const saatMax = Math.max(...saatSatis.map((v,i)=>(v||0)+(saatKacti[i]||0)), 1);
    const saatBar = [...Array(24).keys()].map(h => {
      const s = saatSatis[h] || 0;
      const k = saatKacti[h] || 0;
      const top = s + k;
      // sW + kW <= 100 garantisi
      const sW = top === 0 ? 0 : Math.min(100, Math.round(s / saatMax * 100));
      const kW = top === 0 ? 0 : Math.min(100 - sW, Math.round(k / saatMax * 100));
      const label = h < 10 ? '0' + h : String(h);
      return '<div style="display:flex;align-items:center;gap:4px;margin-bottom:2px">' +
        '<span style="width:20px;color:var(--text-3);text-align:right;font-size:.50rem;flex-shrink:0">' + label + '</span>' +
        '<div style="flex:1;height:8px;border-radius:2px;background:#f1f5f9;overflow:hidden;display:flex">' +
          '<div style="width:' + sW + '%;background:#16a34a;height:100%;flex-shrink:0"></div>' +
          '<div style="width:' + kW + '%;background:#dc2626;height:100%;flex-shrink:0"></div>' +
        '</div>' +
        '<span style="width:18px;color:var(--text-2);font-size:.50rem;flex-shrink:0;text-align:left">' + (top > 0 ? top : '') + '</span>' +
      '</div>';
    }).join('');

    // Saatlik Blur Yoğunluğu Grafiği
    const blurMax = Math.max(...saatBlur, 1);
    const blurBar = [...Array(24).keys()].map(h => {
      const blur = saatBlur[h];
      const width = blur===0?0:Math.round(blur/blurMax*80);
      return `<div style="display:flex;align-items:center;gap:5px;margin-bottom:2px;font-size:.58rem">
        <span style="min-width:26px;color:var(--text-3);text-align:right">${h<10?'0'+h:h}:00</span>
        <div style="flex:1;height:10px;border-radius:4px;background:#f1f5f9;overflow:hidden">
          <div style="width:${width}%;height:100%;background:#f59e0b;border-radius:4px"></div>
        </div>
        <span style="min-width:16px;color:var(--text-2)">${blur||''}</span>
      </div>`;
    }).join('');

    // ── FUNNEL AŞAMA TOTALLERİ — Session-Based (tekil oturum sayımı) ──
    const _uniqueSessionKey = l => `${l.personelId||'?'}_${l.tarih||''}_${l.saat??''}`;
    const _seenSessions = new Set();
    const _uniqueLogs = logs.filter(l => {
      const key = _uniqueSessionKey(l);
      if (_seenSessions.has(key)) return false;
      _seenSessions.add(key);
      return true;
    });
    const funnelBlur = _uniqueLogs.filter(l =>
      (l.benzersizBlurSayisi || 0) > 0 ||
      (l.blurUrunListesi || l.bakilanFiyatlar || []).length > 0
    ).length;
    const _rawSepet   = _uniqueLogs.filter(l => (l.derinlik || 0) > 0 || (l.urunler||[]).length > 0).length;
    const _rawL3      = l3Toplam;
    const _rawTeklif  = proposals.filter(p => p.durum !== 'iptal').length;
    const _rawSatis   = totS;

    // Huni uyarısı kaldırıldı — eski kayıtlarda benzersizBlurSayisi eksik, UI Math.min ile kırpıyor

    // UI için kırpılmış değerler (görsel tutarlılık)
    // V11.97: huni artık blur oturumlarına KIRPILMAZ — tüm oturumlardan başlar, her aşama kendi kaynağından
    const funnelSepet  = Math.min(funnelBlur, _rawSepet);   // eski alanlar (uyumluluk)
    const funnelL3     = _rawL3;
    const funnelTeklif = _rawTeklif;
    const funnelSatis  = _rawSatis;
    const _teklifDonem = proposals.filter(p => p.durum !== 'iptal' && String(p.ts || '').slice(0, 10) >= (cont.dataset.tarihBas || '') && String(p.ts || '').slice(0, 10) <= (cont.dataset.tarihBit || '9999')).length;
    const huni = analizHuni({ oturum: totN, abakus: l3Toplam, teklif: Math.max(_teklifDonem, 0), satis: totS, blur: funnelBlur, sepet: _rawSepet });

    // ── OTOMATİK TAVSİYE KURALLARI — if-else koşul mantığı ─────────
    let _tavsiyeKurallari;
    try {
      _tavsiyeKurallari = JSON.parse(localStorage.getItem('aygun_tavsiye_kurallari') || 'null');
    } catch(e) { _tavsiyeKurallari = null; }
    if (!_tavsiyeKurallari) {
      _tavsiyeKurallari = [
        { id:'r1', aktif:true, durum:'Blur > 10, Satış = 0, Abaküs açıldı', oneri:'Fiyat veya taksit seçeneklerini gözden geçirin.', icon:'💸',
          test: (u) => u.blur > 10 && u.satis === 0 && u.l3 > 0 },
        { id:'r2', aktif:true, durum:'Blur > 10, Sepet = 0', oneri:'Teşhir konumunu değiştirin, öne çıkarın.', icon:'📍',
          test: (u) => u.blur > 10 && u.sepet === 0 },
        { id:'r3', aktif:true, durum:'Blur < 3, Satış > 2', oneri:'Fiyat avantajlı — reklam yapın.', icon:'📢',
          test: (u) => u.blur < 3 && u.satis > 2 },
        { id:'r4', aktif:true, durum:'Blur = 0, Stok > 0', oneri:'Vitrinden kaldırın, yerine yeni ürün koyun.', icon:'🔄',
          test: (u) => u.blur === 0 && (u.stok || 0) > 0 },
      ];
    }

    // Dinamik öneri metni üret (3 ana koşul if-else zinciri)
    function _dinamikOneri(u) {
      const yuksekBlur = u.blur > 5;
      const dusukSepet = (u.sepet || 0) === 0 || (u.sepet || 0) < u.blur * 0.2;
      const yuksekSepet = (u.sepet || 0) > 2;
      const sifirSatis  = u.satis === 0;
      const yuksekSatis = u.satis > 2;
      const dusukBlur   = u.blur < 3;

      if (yuksekBlur && dusukSepet) {
        return { oneri: 'Fiyat/Teşhir Revizyonu — Çok bakılıyor ama sepete eklenmiyor.', icon: '💸', renk: '#fef2f2', kenar: '#fecaca', gerekce: 'Düşük Dönüşüm' };
      } else if (yuksekSepet && sifirSatis) {
        return { oneri: 'Taksit/Vade Farkı Kontrolü — Sepete alınıyor ama satışa dönmüyor.', icon: '📋', renk: '#fff7ed', kenar: '#fed7aa', gerekce: 'Yüksek Sepet / Sıfır Satış' };
      } else if (dusukBlur && yuksekSatis) {
        return { oneri: 'Fiyat Avantajlı — Az bakılan ama çok satan ürün. Öne çıkarın.', icon: '📢', renk: '#eff6ff', kenar: '#bfdbfe', gerekce: 'Keşfedilmemiş Değer' };
      }
      return null;
    }

    // Map<productId, öneri> — aynı ürün için duplicate oluşmaz
    const _tavsiyeMap = new Map();
    direktenDonenler.concat(sessizDegerler).concat(olduStok).forEach(u => {
      const entry = { urun: u.ad, blur: u.blur, satis: u.satis, sepet: u.sepet || 0, stok: u.stok || 0 };
      const dinamik = _dinamikOneri(u);
      if (dinamik) {
        if (!_tavsiyeMap.has(u.ad)) _tavsiyeMap.set(u.ad, { ...entry, kural: { ...dinamik, durum: dinamik.gerekce }, _oncelik: 1 });
        return;
      }
      _tavsiyeKurallari.filter(k => k.aktif).forEach(kural => {
        try { if (kural.test(u) && !_tavsiyeMap.has(u.ad)) _tavsiyeMap.set(u.ad, { ...entry, kural: { ...kural, renk: '#f8fafc', kenar: '#e2e8f0' }, _oncelik: 2 }); } catch (e) { /* yoksay */ }
      });
    });
    const _tavsiyeListesiFinal = [..._tavsiyeMap.values()].sort((a,b) => b.blur - a.blur).slice(0,15);

    // ── V11.97: yeni kartlar (mevcut yüklenen veri üstünde; ek okuma yok) ─────────
    const nedenCiro = analizNedenCiro(logs);
    const _esc97 = x => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    // Mağaza bazlı kırılım: oturum, satış oranı, ortalama sepet, "sepet × oran"
    const magazaKirilimHTML = (() => {
      const g = {};
      Object.entries(pMap).forEach(([eid, p]) => {
        const k = (p.magazaTipi || '—').toUpperCase() === 'AVM' ? 'AVM' : (p.magazaTipi ? 'Çarşı' : '—');
        if (!g[k]) g[k] = { oturum: 0, satis: 0, tutar: 0, satisKayit: 0 };
        g[k].oturum += p.toplam; g[k].satis += p.satis; g[k].tutar += (p.ortSepet || 0) * (p.satisKayit || 0); g[k].satisKayit += p.satisKayit || 0;
      });
      const satirlar = Object.entries(g).filter(([, v]) => v.oturum > 0).map(([k, v]) => {
        const oran = v.oturum ? v.satis / v.oturum : 0, ort = v.satisKayit ? Math.round(v.tutar / v.satisKayit) : 0;
        return '<tr style="border-bottom:1px solid var(--border)"><td style="padding:6px 4px;font-weight:700">' + k + '</td><td style="text-align:center">' + v.oturum + '</td><td style="text-align:center">' + Math.round(oran * 100) + '%</td><td style="text-align:center">' + (ort ? fmt(ort) : '—') + '</td><td style="text-align:center;font-weight:700">' + (ort ? fmt(Math.round(ort * oran)) : '—') + '</td></tr>';
      });
      if (!satirlar.length) return '';
      return '<div style="background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:12px;margin-bottom:12px"><div style="font-size:.68rem;font-weight:700;color:var(--text-3);margin-bottom:6px;text-transform:uppercase;letter-spacing:.06em">🏬 Mağaza Kırılımı</div>' +
        '<table style="width:100%;border-collapse:collapse;font-size:.7rem"><thead><tr style="color:var(--text-3);font-size:.6rem"><th style="text-align:left">Mağaza</th><th>Oturum</th><th>Satış oranı</th><th>Ort. sepet</th><th title="Ortalama sepet × satış oranı = oturum başına beklenen ciro">Sepet×oran</th></tr></thead><tbody>' + satirlar.join('') + '</tbody></table>' +
        '<div style="font-size:.58rem;color:var(--text-3);margin-top:6px">Yüksek sepet + düşük dönüşüm, pahalı teklif/pazarlık sorununa işaret edebilir. Veri kısa dönemlidir; kesin hüküm değil, yön gösterir.</div></div>';
    })();
    const personelTavsiyeHTML = (() => {
      const rows = Object.values(pMap).filter(p => p.rol !== 'destek').map(p => ({ ad: p.ad, t: analizPersonelTavsiye(p) }));
      if (!rows.length) return '';
      return '<div style="background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:12px;margin-bottom:12px"><div style="font-size:.68rem;font-weight:700;color:var(--text-3);margin-bottom:6px;text-transform:uppercase;letter-spacing:.06em">💡 Personel Gelişim Önerileri</div>' +
        rows.map(r => '<div style="margin-bottom:7px"><b style="font-size:.7rem">' + _esc97(r.ad) + '</b>' + r.t.map(x => '<div style="font-size:.64rem;color:#475569;margin-top:2px">• ' + _esc97(x) + '</div>').join('') + '</div>').join('') + '</div>';
    })();
    const birlikteHTML = (() => {
      const gamOf = u => { const p = (window._cachedUrunler || allProducts || []).find(x => String(x.Kod) === String(u.kod)); return p ? (p['Ürün Gamı'] || p['Urun Gami'] || '') : ''; };
      const sd = (sales || []).filter(x => analizSatisTarih(x) >= (cont.dataset.tarihBas || '') && analizSatisTarih(x) <= (cont.dataset.tarihBit || '9999'));
      const b = analizBirlikteSatis(sd, gamOf, 8);
      if (!b.length) return '';
      return '<div style="background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:12px;margin-bottom:12px"><div style="font-size:.68rem;font-weight:700;color:var(--text-3);margin-bottom:6px;text-transform:uppercase;letter-spacing:.06em">🧺 Birlikte Satılanlar</div>' +
        b.map(([k, n]) => '<div style="display:flex;justify-content:space-between;font-size:.68rem;padding:3px 0;border-bottom:1px solid var(--border)"><span>' + _esc97(k) + '</span><b>' + n + ' satış</b></div>').join('') + '<div style="font-size:.58rem;color:var(--text-3);margin-top:6px">Aynı satışta görülen ürün gamı çiftleri (satış kayıtlarından).</div></div>';
    })();
    const destekHTML = isAdmin() ? '<div style="background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:12px;margin-bottom:12px"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><div style="font-size:.68rem;font-weight:700;color:var(--text-3);text-transform:uppercase;letter-spacing:.06em">🖥 Destek (Depo) Performansı</div><button onclick="_destekPerfYukle()" style="font-size:.62rem;padding:5px 10px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2);color:var(--text-2);cursor:pointer;font-family:inherit">Hesapla (son 30 gün)</button></div><div id="destek-perf-kutu" style="font-size:.66rem;color:var(--text-3);margin-top:8px">Düğmeye basınca talepler ve sevkiyatlar bir kez okunur (en çok ~1.400 doküman okuma). Açık sayılar gösterilir; puan uydurulmaz.</div></div>' : '';

    // ── HESAPLAMA SONUÇLARINI stats objesine topla ──────────────
    const _funnelStats = {
      gunAralik, gosterimLabel,
      tarihBas: cont.dataset.tarihBas, tarihBit: cont.dataset.tarihBit,
      totN, totS, totK, totHareketsiz, donusumGercek,
      momOturum, momSatis, momIcon, momCol,
      son7Logs, onc7Logs, bugunLogs,
      katMap,
      top3Pahali,
      // Ürün Isı Haritası
      vitrinsampiyonlari, direktenDonenler, sessizDegerler, olduStok,
      // L3 Pazarlık
      l3Toplam, l3Satis, l3Kacti, l3KactiHareketsiz, l3KayipCiro, l3Donusum,
      l3NedenSirali, l3UrunSirali, saatL3Kacti, l3SaatMax,
      // Personel
      personelHTML,
      // Saatlik barlar
      saatBar, blurBar, saatBlur, saatSatis, saatKacti,
      // YENİ: Funnel aşama totalleri
      funnelBlur, funnelSepet, funnelL3, funnelTeklif, funnelSatis,
      // YENİ: Otomatik tavsiyeler
      _tavsiyeListesi: _tavsiyeListesiFinal, _tavsiyeKurallari,
      huni, momYeterli, nedenCiro, tumLogs: logs, magazaKirilimHTML, personelTavsiyeHTML, birlikteHTML, destekHTML,
      // paylasBilgi için gereken ham veriler
      pMap,
      s7S, o7S,
      // Aktif filtreler — paylasBilgi doğru okusun diye
      aktifFiltre,
      aktifMagaza,
      // ✅ YENİ: Güvenlik tavanına (FUNNEL_MAX_PAGES) ulaşıldıysa kullanıcıyı uyar
      tavanaTakildi: !!allLogs._tavanaTakildi
    };
    window._funnelCache = _funnelStats; // paylasBilgi doğrudan okur
    // ✅ DÜZELTME: Hesaplama sırasında (örn. urunler.json fetch'i) geçen
    // sürede daha yeni bir filtre isteği başlamış olabilir — son kontrol.
    if (_myReqToken !== _funnelReqToken) return;
    _renderFunnelHTML(cont, aktifFiltre, _funnelStats);

        console.log(`✅ Funnel analiz tamamlandı: ${totN} oturum işlendi (ham+özet hybrid).`);

  } catch(e) {
    console.error('loadFunnelAnaliz:', e);
    // ✅ DÜZELTME: Hata durumunda da filtre paneli korunuyor; ayrıca bu
    // sırada daha yeni bir istek başladıysa bayat hata mesajını basma.
    if (_myReqToken === _funnelReqToken) {
      cont.innerHTML = _renderFunnelFilterPanelHTML(cont, aktifFiltre, 0, gosterimLabel || '')
        + `<div class="admin-empty" style="color:#dc2626;margin-top:10px">⚠️ Veri çekilemedi: ${e.message}</div>`;
    }
  } finally {
    _isFunnelLoading = false;
  }
}


// ═══════════════════════════════════════════════════════════════
// FUNNEL RENDER FONKSİYONU — Katman Ayrımı
// Hesaplama (loadFunnelAnaliz) ile UI (render) birbirinden bağımsız
// ═══════════════════════════════════════════════════════════════
// ✅ DÜZELTME: Filtre paneli (tarih/rol/mağaza butonları) artık ayrı bir
// fonksiyonda üretiliyor. Önceden bu HTML doğrudan _renderFunnelHTML içinde
// üretiliyordu ve "veri yok" durumlarında cont.innerHTML komple silinince bu
// butonlar da yok oluyor, kullanıcı filtreyi geri değiştirecek hiçbir kontrol
// bulamıyordu (ör. "Destek" filtresinde sıkışma sorunu). Artık "veri yok"
// ekranı da bu paneli koruyarak gösteriliyor.
function _renderFunnelFilterPanelHTML(cont, aktifFiltre, totN, gosterimLabel) {
  const aktifMagaza   = cont.dataset.magazaFiltre || 'hepsi';
  const aktifTarihTip = cont.dataset.tarihTip || '90';
  const tarihBas = cont.dataset.tarihBas || '';
  const tarihBit = cont.dataset.tarihBit || '';
  return `
<!-- ═══════════════════════════════════════════════════════
     PREMIUM FİLTRE PANELİ
     ═══════════════════════════════════════════════════════ -->
<div style="background:linear-gradient(160deg,#0f172a 0%,#1e293b 100%);border-radius:20px;padding:14px;margin-bottom:12px;box-shadow:0 4px 24px rgba(0,0,0,.18)">

  <!-- Başlık satırı -->
  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
    <span style="font-size:.72rem;font-weight:800;color:#f1f5f9;letter-spacing:.04em">📊 ANALİZ FİLTRELERİ</span>
    <span style="font-size:.60rem;color:#64748b;background:#1e293b;border:1px solid #334155;border-radius:8px;padding:2px 8px">
      ${totN} oturum · ${gosterimLabel}
    </span>
  </div>

  <!-- Hızlı Tarih Butonları -->
  <div style="display:flex;gap:5px;margin-bottom:10px;flex-wrap:wrap">
    ${[
      {tip:'bugun',   l:'Dün'},
      {tip:'hafta',   l:'Son 7 Gün'},
      {tip:'30',      l:'Son 30 Gün'},
      {tip:'90',      l:'Son 90 Gün'},
      {tip:'365',     l:'Son 1 Yıl'},
      {tip:'tumveri', l:'Tüm Veri'},
    ].map(t=>`
      <button class="tarih-hizli-btn" data-tip="${t.tip}"
        onclick="setTarihAralik('${t.tip}')"
        style="padding:5px 12px;border-radius:20px;font-size:.68rem;font-weight:700;cursor:pointer;font-family:inherit;
          border:1.5px solid ${aktifTarihTip===t.tip?'#fbbf24':'#334155'};
          background:${aktifTarihTip===t.tip?'#0f172a':'rgba(255,255,255,.04)'};
          color:${aktifTarihTip===t.tip?'#fbbf24':'#94a3b8'};
          transition:all .12s">
        ${t.l}
      </button>`).join('')}
  </div>

  <!-- Manuel Tarih Aralığı -->
  <div style="display:flex;align-items:center;gap:6px;margin-bottom:12px;flex-wrap:wrap">
    <span style="font-size:.62rem;color:#64748b;font-weight:600;white-space:nowrap">📅 Özel:</span>
    <input id="funnel-tarih-bas" type="date" value="${tarihBas}"
      onchange="_onTarihInputChange()"
      style="padding:5px 9px;border-radius:10px;border:1.5px solid #334155;background:#1e293b;color:#f1f5f9;font-size:.68rem;font-family:inherit;outline:none;cursor:pointer">
    <span style="color:#475569;font-size:.75rem">→</span>
    <input id="funnel-tarih-bit" type="date" value="${tarihBit}"
      onchange="_onTarihInputChange()"
      style="padding:5px 9px;border-radius:10px;border:1.5px solid #334155;background:#1e293b;color:#f1f5f9;font-size:.68rem;font-family:inherit;outline:none;cursor:pointer">
    <button id="funnel-uygula-btn" onclick="setTarihManuel()"
      style="padding:5px 13px;border-radius:10px;border:none;background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#fff;font-size:.68rem;font-weight:700;cursor:pointer;font-family:inherit;box-shadow:0 2px 8px rgba(37,99,235,.35);display:none">
      Uygula
    </button>
  </div>

  <!-- Ayraç -->
  <div style="height:1px;background:rgba(255,255,255,.06);margin-bottom:10px"></div>

  <!-- Rol + Mağaza Filtreleri -->
  <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
    <span style="font-size:.60rem;color:#475569;font-weight:700;margin-right:2px">ROL</span>
    ${['saha','destek','admin','hepsi'].map(f=>`
      <button class="funnel-filter-btn" data-filter="${f}"
        onclick="setFunnelFilter('${f}')"
        style="padding:4px 11px;border-radius:20px;font-size:.66rem;font-weight:700;cursor:pointer;font-family:inherit;
          border:1.5px solid ${aktifFiltre===f?'var(--red)':'#334155'};
          background:${aktifFiltre===f?'var(--red)':'rgba(255,255,255,.04)'};
          color:${aktifFiltre===f?'#fff':'#94a3b8'}">
        ${f==='saha'?'👷 Saha':f==='destek'?'🖥 Destek':f==='admin'?'👑 Admin':'🌐 Tümü'}
      </button>`).join('')}
    <span style="font-size:.60rem;color:#475569;font-weight:700;margin-left:6px;margin-right:2px">MAĞAZA</span>
    ${[{k:'hepsi',l:'Tümü'},{k:'AVM',l:'🏬 AVM'},{k:'CARSI',l:'🏪 Çarşı'}].map(m=>`
      <button class="magaza-filter-btn" data-magaza="${m.k}"
        onclick="setMagazaFiltre('${m.k}')"
        style="padding:4px 11px;border-radius:20px;font-size:.66rem;font-weight:700;cursor:pointer;font-family:inherit;
          border:1.5px solid ${aktifMagaza===m.k?'#2563eb':'#334155'};
          background:${aktifMagaza===m.k?'#2563eb':'rgba(255,255,255,.04)'};
          color:${aktifMagaza===m.k?'#fff':'#94a3b8'}">
        ${m.l}
      </button>`).join('')}
  </div>

</div>`;
}

function _renderFunnelHTML(cont, aktifFiltre, s) {
  const { gunAralik, gosterimLabel,
    totN, totS, totK, totHareketsiz, donusumGercek,
    momOturum, momSatis, momIcon, momCol,
    son7Logs, onc7Logs, bugunLogs,
    katMap, top3Pahali,
    vitrinsampiyonlari, sessizDegerler,
    l3Toplam, l3Satis, l3Kacti, l3KactiHareketsiz, l3KayipCiro, l3Donusum,
    l3NedenSirali, l3UrunSirali, saatL3Kacti, l3SaatMax,
    personelHTML, saatBar, blurBar, saatBlur, saatSatis, saatKacti,
    funnelBlur, funnelSepet, funnelL3, funnelTeklif, funnelSatis,
    _tavsiyeListesi, _tavsiyeKurallari, tavanaTakildi,
    huni, momYeterli, nedenCiro, tumLogs, magazaKirilimHTML, personelTavsiyeHTML, birlikteHTML, destekHTML } = s;
  // V11.97: fiyat eşiği (Direkten dönenler: ≥3 blur + eşik; Ölü stok: stok değerine göre + eşik)
  const _minF = window._analizMinFiyat != null ? window._analizMinFiyat : 1000;
  const direktenDonenler = analizDirektenSuz(s.direktenDonenler, 3, _minF);
  const olduStok = analizOluStok(s.olduStok, _minF);
  const _saatGun = window._analizSaatGun != null ? window._analizSaatGun : 'hepsi';
  const _saatGece = window._analizSaatGece !== false;
  const _saatD = analizSaatDagilim(tumLogs, { gun: _saatGun, geceHaric: _saatGece });

  cont.innerHTML = _renderFunnelFilterPanelHTML(cont, aktifFiltre, totN, gosterimLabel) + `
      <!-- Genel Özet -->
      <div style="background:linear-gradient(135deg,#1e293b,#0f172a);border-radius:16px;padding:14px;margin-bottom:12px;color:#fff">
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;text-align:center;margin-bottom:10px">
          <div><div style="font-size:1.4rem;font-weight:800">${totN}</div><div style="font-size:.62rem;opacity:.6">Müşteri</div></div>
          <div><div style="font-size:1.4rem;font-weight:800;color:#22c55e">${totS}</div><div style="font-size:.62rem;opacity:.6">Satış</div></div>
          <div>
            <div style="font-size:1.4rem;font-weight:800;color:#ef4444">${totK}</div>
            <div style="font-size:.62rem;opacity:.6">Gerçek Kaçan</div>
            ${totHareketsiz > 0 ? `<div style="font-size:.56rem;opacity:.4;margin-top:1px">+${totHareketsiz} hareketsiz</div>` : ''}
          </div>
          <div><div style="font-size:1.4rem;font-weight:800;color:#22c55e">${donusumGercek}%</div><div style="font-size:.62rem;opacity:.6">Dönüşüm</div></div>
        </div>
        <div style="display:flex;justify-content:space-between;padding-top:8px;border-top:1px solid rgba(255,255,255,.1);font-size:.72rem">
          ${momYeterli ? `<span>${momIcon} Son 7 gün vs önceki 7 gün: <b style="color:${momCol}">${Math.abs(momOturum)}% ${parseFloat(momOturum)>0?'↑ artış':'↓ azalış'}</b></span>` : `<span title="Önceki 7 günün tamamı için kayıt yok">📊 Hafta kıyası: <b style="color:#94a3b8">yeterli veri yok</b></span>`}
          <span>🎯 Dönüşüm Oranı: <b style="color:#22c55e">${donusumGercek}%</b></span>
        </div>
        <div style="font-size:.62rem;opacity:.4;text-align:center;margin-top:5px">Son 7 gün: ${son7Logs.length} · Önceki 7 gün: ${onc7Logs.length} · Bugün: ${bugunLogs.length}</div>
        ${totHareketsiz > 0 ? `<div style="margin-top:6px;padding:5px 8px;background:rgba(255,255,255,.06);border-radius:7px;font-size:.60rem;opacity:.65;text-align:center">
          🔕 Sistem Temizliği: ${totHareketsiz} hareketsizlik oturumu ciro kaybı hesabına dahil edilmedi
        </div>` : ''}
      </div>

      <!-- Sepet Kategorisi (Çeşitlilik Bazlı) -->
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:12px">
        <div style="background:#fef3c7;border-radius:12px;padding:10px;text-align:center">
          <div style="font-size:1.3rem;font-weight:800;color:#92400e">🥇 ${katMap.Altin}</div>
          <div style="font-size:.62rem;color:#92400e;margin-top:2px">Altın (3+ çeşit)</div>
        </div>
        <div style="background:#f1f5f9;border-radius:12px;padding:10px;text-align:center">
          <div style="font-size:1.3rem;font-weight:800;color:#475569">🥈 ${katMap.Gumus}</div>
          <div style="font-size:.62rem;color:#475569;margin-top:2px">Gümüş (2 çeşit)</div>
        </div>
        <div style="background:#f8fafc;border-radius:12px;padding:10px;text-align:center">
          <div style="font-size:1.3rem;font-weight:800;color:#64748b">📦 ${katMap.Standart}</div>
          <div style="font-size:.62rem;color:#64748b;margin-top:2px">Standart (1 çeşit)</div>
        </div>
      </div>

      <!-- Fiyat İtirazı Top3 — min 3 itiraz eşiği. Eşik karşılanmazsa L3 kaçan ürünler gösterilir -->
      ${(() => {
        if (top3Pahali.length) {
          return `<div style="background:#fff5f5;border:1.5px solid #fecaca;border-radius:14px;padding:12px;margin-bottom:12px">
            <div style="font-size:.7rem;font-weight:800;color:#dc2626;margin-bottom:4px">💸 Fiyat İtirazı Alan Ürünler</div>
            <div style="font-size:.58rem;color:#dc2626;opacity:.6;margin-bottom:8px">En az 3 itiraz alan ürünler gösteriliyor</div>
            ${top3Pahali.map(([u,n],i)=>`
              <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid #fee2e2;font-size:.75rem">
                <span>${['🥇','🥈','🥉'][i]} ${u}</span>
                <span style="font-weight:700;color:#dc2626">${n} itiraz</span>
              </div>`).join('')}
          </div>`;
        }
        if (l3UrunSirali && l3UrunSirali.length) {
          return `<div style="background:#fff5f5;border:1.5px solid #fecaca;border-radius:14px;padding:12px;margin-bottom:12px">
            <div style="font-size:.7rem;font-weight:800;color:#dc2626;margin-bottom:4px">🚪 L3'te En Çok Kaçan Ürünler</div>
            <div style="font-size:.58rem;color:#dc2626;opacity:.6;margin-bottom:8px">Fiyat itirazı eşiği karşılanmadı — abaküs pazarlığında kaçan ürünler</div>
            ${l3UrunSirali.slice(0,3).map(([u,v],i)=>`
              <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid #fee2e2;font-size:.75rem">
                <span>${['🥇','🥈','🥉'][i]} ${u}</span>
                <span style="font-weight:700;color:#dc2626">${v.kacti} kaçış</span>
              </div>`).join('')}
          </div>`;
        }
        return '';
      })()}

      <!-- ÜRÜN ISI HARİTASI — 4 Davranış Grubu -->
      <div style="margin-bottom:14px">

        <!-- Grup başlık kutuları -->
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">
          <div style="background:linear-gradient(135deg,#fef3c7,#fffbeb);border:1.5px solid #fde68a;border-radius:12px;padding:10px;cursor:pointer" onclick="document.getElementById('_isi-dd').style.display=document.getElementById('_isi-dd').style.display==='none'?'block':'none'">
            <div style="font-size:.72rem;font-weight:800;color:#92400e">🔥 Direkten Dönenler</div>
            <div style="font-size:1.4rem;font-weight:900;color:#92400e">${direktenDonenler.length}</div>
            <div style="font-size:.60rem;color:#b45309">Çok ilgi, az satış — fiyat sorunu</div>
          </div>
          <div style="background:linear-gradient(135deg,#d1fae5,#f0fdf4);border:1.5px solid #6ee7b7;border-radius:12px;padding:10px;cursor:pointer" onclick="document.getElementById('_isi-vs').style.display=document.getElementById('_isi-vs').style.display==='none'?'block':'none'">
            <div style="font-size:.72rem;font-weight:800;color:#065f46">🏆 Vitrin Şampiyonları</div>
            <div style="font-size:1.4rem;font-weight:900;color:#065f46">${vitrinsampiyonlari.length}</div>
            <div style="font-size:.60rem;color:#15803d">Çok ilgi, çok satış — stok artır</div>
          </div>
          <div style="background:linear-gradient(135deg,#eff6ff,#dbeafe);border:1.5px solid #93c5fd;border-radius:12px;padding:10px;cursor:pointer" onclick="document.getElementById('_isi-sd').style.display=document.getElementById('_isi-sd').style.display==='none'?'block':'none'">
            <div style="font-size:.72rem;font-weight:800;color:#1e40af">💎 Sessiz Değerler</div>
            <div style="font-size:1.4rem;font-weight:900;color:#1e40af">${sessizDegerler.length}</div>
            <div style="font-size:.60rem;color:#1d4ed8">Az ilgi, çok satış — öne çıkar</div>
          </div>
          <div style="background:linear-gradient(135deg,#f8fafc,#f1f5f9);border:1.5px solid #cbd5e1;border-radius:12px;padding:10px;cursor:pointer" onclick="document.getElementById('_isi-os').style.display=document.getElementById('_isi-os').style.display==='none'?'block':'none'">
            <div style="font-size:.72rem;font-weight:800;color:#475569">❄️ Ölü Stok</div>
            <div style="font-size:1.4rem;font-weight:900;color:#475569">${olduStok.length}</div>
            <div style="font-size:.60rem;color:#64748b">Hiç ilgi yok — teşhir değiştir</div>
          </div>
        </div>

        <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;font-size:.62rem;color:var(--text-2)">Fiyat eşiği:
          <select onchange="_analizFiyatEsik(this.value)" style="font-size:.62rem;padding:2px 6px;border-radius:6px;border:1px solid var(--border);background:var(--surface-2);font-family:inherit">
            ${[[0,'Tümü'],[1000,'≥ 1.000 ₺'],[2500,'≥ 2.500 ₺'],[5000,'≥ 5.000 ₺']].map(([v,l]) => `<option value="${v}" ${v === _minF ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
          <span style="opacity:.6">Ölü stok stok değerine göre sıralanır</span>
        </div>
        <!-- Direkten Dönenler tablosu — Sayfalama + Kaçış Nedeni -->
        <div id="_isi-dd" style="display:block;background:#fffbeb;border:1px solid #fde68a;border-radius:10px;overflow:hidden;margin-bottom:8px">
          <div style="padding:8px 10px;background:#fef3c7;font-size:.64rem;font-weight:800;color:#92400e;display:flex;justify-content:space-between">
            <span>🔥 Direkten Dönenler — Fiyat/Taksit Revizyonu <span style="font-weight:600;opacity:.7">(≥3 blur · ≥${fmt(_minF)} ₺)</span></span>
            <span style="opacity:.6">${direktenDonenler.length} ürün</span>
          </div>
          <div style="display:grid;grid-template-columns:1fr 38px 38px 38px 50px 1fr;gap:0;padding:4px 8px;background:#fef9c3;font-size:.56rem;font-weight:800;color:#78350f;border-bottom:1px solid #fde68a">
            <span>Ürün</span><span style="text-align:center">Blur</span><span style="text-align:center">Sepet</span><span style="text-align:center">Satış</span><span style="text-align:center">Dönüşüm</span><span style="text-align:center">En Sık Kaçış Nedeni</span>
          </div>
          <div id="_dd-rows"></div>
          <div id="_dd-pagination" style="display:flex;align-items:center;justify-content:space-between;padding:6px 10px;background:#fef9c3;border-top:1px solid #fde68a;font-size:.60rem"></div>
        </div>

        <!-- Vitrin Şampiyonları -->
        <div id="_isi-vs" style="display:none;background:#f0fdf4;border:1px solid #86efac;border-radius:10px;overflow:hidden;margin-bottom:8px">
          <div style="padding:8px 10px;background:#d1fae5;font-size:.64rem;font-weight:800;color:#065f46;display:flex;justify-content:space-between">
            <span>🏆 Vitrin Şampiyonları — Stok Artır, Öne Çıkar</span>
            <span style="opacity:.6">${vitrinsampiyonlari.length} ürün</span>
          </div>
          ${vitrinsampiyonlari.slice(0,6).map(u =>
            '<div style="display:flex;align-items:center;gap:8px;padding:6px 10px;border-bottom:1px solid #bbf7d0">' +
              '<span style="flex:1;font-size:.68rem;font-weight:600;color:#1e293b">' + u.ad + '</span>' +
              '<span style="font-size:.65rem;color:#f59e0b">👁 ' + u.blur + '</span>' +
              '<span style="font-size:.65rem;color:#16a34a;font-weight:700">✅ ' + u.satis + '</span>' +
            '</div>'
          ).join('')}
        </div>

        <!-- Sessiz Değerler -->
        <div id="_isi-sd" style="display:none;background:#eff6ff;border:1px solid #93c5fd;border-radius:10px;overflow:hidden;margin-bottom:8px">
          <div style="padding:8px 10px;background:#dbeafe;font-size:.64rem;font-weight:800;color:#1e40af;display:flex;justify-content:space-between">
            <span>💎 Sessiz Değerler — Görünürlüğü Artır veya Fiyatı Yükselt</span>
            <span style="opacity:.6">${sessizDegerler.length} ürün</span>
          </div>
          ${sessizDegerler.slice(0,6).map(u =>
            '<div style="display:flex;align-items:center;gap:8px;padding:6px 10px;border-bottom:1px solid #bfdbfe">' +
              '<span style="flex:1;font-size:.68rem;font-weight:600;color:#1e293b">' + u.ad + '</span>' +
              '<span style="font-size:.65rem;color:#94a3b8">👁 ' + u.blur + '</span>' +
              '<span style="font-size:.65rem;color:#16a34a;font-weight:700">✅ ' + u.satis + '</span>' +
            '</div>'
          ).join('')}
        </div>

        <!-- Ölü Stok -->
        <div id="_isi-os" style="display:none;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;margin-bottom:8px">
          <div style="padding:8px 10px;background:#f1f5f9;font-size:.64rem;font-weight:800;color:#475569;display:flex;justify-content:space-between">
            <span>❄️ Ölü Stok — Teşhir veya İndirim Gerekiyor</span>
            <span style="opacity:.6">${olduStok.length} ürün</span>
          </div>
          ${olduStok.slice(0,8).map(u =>
            '<div style="display:flex;align-items:center;gap:8px;padding:6px 10px;border-bottom:1px solid #e2e8f0">' +
              '<span style="flex:1;font-size:.68rem;font-weight:600;color:#475569">' + u.ad + '</span>' +
              '<span style="font-size:.65rem;color:#94a3b8">Stok: ' + u.stok + '</span>' +
              '<span style="font-size:.65rem;color:#64748b">' + fmt(u.nakit) + '</span>' +
            '</div>'
          ).join('')}
        </div>

      </div>

            <!-- Personel Kartları -->
      <div style="background:linear-gradient(135deg,#0f172a,#1e293b);border-radius:16px;padding:10px 14px;margin-bottom:10px;display:flex;align-items:center;justify-content:space-between">
        <div>
          <div style="font-size:.72rem;font-weight:800;color:#f1f5f9;letter-spacing:.04em">👤 PERSONEL ANALİZİ</div>
          <div style="font-size:.60rem;color:#64748b;margin-top:2px">${gosterimLabel} · ${Object.keys(s.personelHTML ? {} : {}).length || ''} ${aktifFiltre==='saha'?'Saha':aktifFiltre==='destek'?'Destek':aktifFiltre==='admin'?'Admin':'Tüm'} personel</div>
        </div>
        <button onclick="paylasBilgi()"
          style="padding:6px 13px;border-radius:12px;border:none;background:linear-gradient(135deg,#16a34a,#15803d);color:#fff;font-size:.66rem;font-weight:700;cursor:pointer;font-family:inherit;box-shadow:0 2px 8px rgba(22,163,74,.35);white-space:nowrap">
          📤 Haftalık Bilgi
        </button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;margin-bottom:14px">
        ${personelHTML}
      </div>
      ${magazaKirilimHTML}
      ${personelTavsiyeHTML}
      ${birlikteHTML}
      ${destekHTML}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <button onclick="_analizMinOrnekAyar()" style="font-size:.62rem;padding:5px 10px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2);color:var(--text-2);cursor:pointer;font-family:inherit">⚙️ Min. oturum eşiği: ${analizMinOrnek()}</button>
        <button onclick="_analizHaricAyar()" style="font-size:.62rem;padding:5px 10px;border-radius:8px;border:1px solid var(--border);background:var(--surface-2);color:var(--text-2);cursor:pointer;font-family:inherit">🚫 Analizden hariç ürünler</button>
      </div>

      <!-- Satış & Kaçan Yoğunluğu -->
      <div style="background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:12px;margin-bottom:12px">
        <div style="font-size:.68rem;font-weight:700;color:var(--text-3);margin-bottom:8px;text-transform:uppercase;letter-spacing:.06em">⏰ Satış & Kaçan Yoğunluğu</div>
        <div style="display:flex;gap:10px;font-size:.6rem;margin-bottom:6px">
          <span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:#16a34a;margin-right:3px"></span>Satış</span>
          <span><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:#dc2626;margin-right:3px"></span>Kaçan</span>
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px">
          ${[['hepsi','Tümü'],['haftaici','Hafta içi'],['haftasonu','Hafta sonu'],[1,'Pzt'],[2,'Sal'],[3,'Çar'],[4,'Per'],[5,'Cum'],[6,'Cmt'],[0,'Paz']].map(([k,l]) => `<button onclick="_analizSaatFiltre(${typeof k === 'number' ? k : "'" + k + "'"})" style="font-size:.58rem;padding:3px 8px;border-radius:12px;border:1px solid ${_saatGun === k ? '#0f172a' : 'var(--border)'};background:${_saatGun === k ? '#0f172a' : 'var(--surface-2)'};color:${_saatGun === k ? '#fff' : 'var(--text-2)'};cursor:pointer;font-family:inherit">${l}</button>`).join('')}
          <button onclick="_analizSaatFiltre(undefined, ${!_saatGece})" style="font-size:.58rem;padding:3px 8px;border-radius:12px;border:1px solid var(--border);background:var(--surface-2);color:var(--text-2);cursor:pointer;font-family:inherit">${_saatGece ? '🌙 Gece gizli (08–22)' : '🌙 Gece dahil'}</button>
        </div>
        ${analizSaatBarHTML(_saatD)}
        ${analizVardiya(_saatD) ? `<div style="margin-top:8px;padding:7px 9px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;font-size:.64rem;color:#92400e">🗓 Vardiya önerisi: ${analizVardiya(_saatD)}</div>` : ''}
      </div>

      <!-- KAÇIŞ NEDENİ + CİRO -->
      <div style="background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:12px;margin-bottom:12px">
        <div style="font-size:.68rem;font-weight:700;color:var(--text-3);margin-bottom:6px;text-transform:uppercase;letter-spacing:.06em">💸 Kaçış Nedeni ve Kaçan Ciro</div>
        ${nedenCiro.liste.length ? nedenCiro.liste.map(x => `<div style="display:flex;align-items:center;gap:8px;font-size:.68rem;padding:4px 0;border-bottom:1px solid var(--border)"><span style="flex:1;${x.neden === 'Belirtilmedi' ? 'color:var(--text-3)' : 'font-weight:600'}">${x.neden}</span><span>${x.adet} kişi</span><b style="min-width:70px;text-align:right;color:#dc2626">${x.ciro > 0 ? fmt(x.ciro) : '—'}</b></div>`).join('') : '<div style="font-size:.66rem;color:var(--text-3)">Bu dönemde kaçış kaydı yok.</div>'}
        <div style="font-size:.58rem;color:var(--text-3);margin-top:6px">${nedenCiro.belirtilmediPct > 30 ? `⚠️ Kaçanların %${nedenCiro.belirtilmediPct}'inde neden boş. ` : ''}Ciro yalnız ayrıntılı kayıtlardan (özet günlerde adet bilinir, tutar yoktur).</div>
      </div>

      <!-- L3 PAZARLİK ANALİZİ -->
      <div style="background:linear-gradient(135deg,#1e293b,#0f172a);border-radius:14px;padding:14px;margin-bottom:12px;color:#fff">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
          <div>
            <div style="font-size:.72rem;font-weight:800;letter-spacing:.04em">🎯 Pazarlık (L3) Analizi</div>
            <div style="font-size:.62rem;opacity:.5;margin-top:2px">Abaküse kadar gelen müşteriler</div>
          </div>
          <div style="text-align:right">
            <div style="font-size:1.5rem;font-weight:900;color:#dc2626;letter-spacing:-.02em;line-height:1">${fmt(l3KayipCiro)}</div>
            <div style="font-size:.58rem;color:#dc2626;opacity:.7;font-weight:700;margin-top:2px">⚠️ kaçırılan ciro</div>
          </div>
        </div>

        <!-- L3 özet sayaçlar -->
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:12px">
          <div style="background:rgba(255,255,255,.07);border-radius:10px;padding:8px;text-align:center">
            <div style="font-size:1.1rem;font-weight:800">${l3Toplam}</div>
            <div style="font-size:.58rem;opacity:.5">Abaküs</div>
          </div>
          <div style="background:rgba(34,197,94,.15);border-radius:10px;padding:8px;text-align:center">
            <div style="font-size:1.1rem;font-weight:800;color:#22c55e">${l3Satis}</div>
            <div style="font-size:.58rem;opacity:.5">Satış</div>
          </div>
          <div style="background:rgba(239,68,68,.15);border-radius:10px;padding:8px;text-align:center">
            <div style="font-size:1.1rem;font-weight:800;color:#ef4444">${l3Kacti}</div>
            <div style="font-size:.58rem;opacity:.5">Kaçan</div>
          </div>
          <div style="background:rgba(255,255,255,.07);border-radius:10px;padding:8px;text-align:center">
            <div style="font-size:1.1rem;font-weight:800;color:${parseFloat(l3Donusum)>=50?'#22c55e':parseFloat(l3Donusum)>=30?'#f59e0b':'#ef4444'}">${l3Donusum}%</div>
            <div style="font-size:.58rem;opacity:.5">Kapanış</div>
          </div>
        </div>

        <!-- Neden dağılımı -->
        ${l3NedenSirali.length ? '<div style="margin-bottom:10px">' +
          '<div style="font-size:.62rem;font-weight:700;opacity:.5;text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">Kaçış Nedenleri (Gerçek Müşteri)</div>' +
          l3NedenSirali.map(([n,c]) => {
            const pct = l3Kacti===0?0:Math.round(c/l3Kacti*100);
            return '<div style="display:flex;align-items:center;gap:8px;margin-bottom:5px">' +
              '<div style="flex:1;font-size:.68rem;color:rgba(255,255,255,.75)">' + n + '</div>' +
              '<div style="width:90px;height:5px;background:rgba(255,255,255,.1);border-radius:3px;overflow:hidden">' +
                '<div style="width:' + pct + '%;height:100%;background:#ef4444;border-radius:3px"></div>' +
              '</div>' +
              '<div style="font-size:.65rem;font-weight:700;color:#ef4444;min-width:26px;text-align:right">' + c + '</div>' +
            '</div>';
          }).join('') +
          (l3KactiHareketsiz > 0 ?
            '<div style="margin-top:8px;padding:6px 8px;background:rgba(255,255,255,.05);border-radius:6px;display:flex;align-items:center;justify-content:space-between">' +
              '<div style="font-size:.62rem;color:rgba(255,255,255,.4)">🔕 Sistem Temizliği (Hareketsizlik)</div>' +
              '<div style="font-size:.65rem;color:rgba(255,255,255,.3);font-weight:700">' + l3KactiHareketsiz + ' — ciro dahil değil</div>' +
            '</div>' : '') +
          '</div>' : ''}

        <!-- En çok kaçırılan ürünler -->
        ${l3UrunSirali.length ? '<div>' +
          '<div style="font-size:.62rem;font-weight:700;opacity:.5;text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">Direkten Dönen Ürünler</div>' +
          l3UrunSirali.map(([u, v], i) =>
            '<div style="display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid rgba(255,255,255,.06)">' +
              '<span style="font-size:.60rem;font-weight:800;color:rgba(255,255,255,.3);min-width:14px">' + (i+1) + '</span>' +
              '<span style="flex:1;font-size:.68rem;color:rgba(255,255,255,.8);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + u + '</span>' +
              '<span style="font-size:.65rem;font-weight:700;color:#ef4444">' + v.kacti + ' kacti</span>' +
            '</div>'
          ).join('') + '</div>' : ''}

        <!-- Saatlik L3 kaçış dağılımı -->
        <div style="margin-top:10px">
          <div style="font-size:.62rem;font-weight:700;opacity:.5;text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">Saatlik L3 Kayıp</div>
          <!-- Çubuk + sayı etiketi — sadece değer>0 olanlarda göster -->
          <div style="display:flex;align-items:flex-end;gap:2px;height:44px">
            ${[...Array(24).keys()].map(h => {
              const v = saatL3Kacti[h];
              const hPct = v === 0 ? 0 : Math.round(v/l3SaatMax*100);
              const barH = Math.max(2, hPct);
              const etiket = v > 0
                ? '<span style="position:absolute;bottom:100%;left:50%;transform:translateX(-50%);font-size:.44rem;font-weight:800;color:#ef4444;white-space:nowrap;margin-bottom:1px">' + v + '</span>'
                : '';
              return '<div title="' + (h<10?'0'+h:h) + ':00 — ' + v + ' kaçan" ' +
                'style="flex:1;position:relative;display:flex;align-items:flex-end;justify-content:center">' +
                etiket +
                '<div style="width:100%;background:' +
                (hPct>0?'rgba(239,68,68,'+Math.max(0.2,hPct/100)+')':'rgba(255,255,255,.05)') +
                ';border-radius:2px 2px 0 0;height:' + barH + '%;min-height:2px"></div>' +
                '</div>';
            }).join('')}
          </div>
          <div style="display:flex;justify-content:space-between;font-size:.52rem;opacity:.3;margin-top:2px">
            <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:00</span>
          </div>
        </div>
      </div>

      <!-- Saatlik Blur Yoğunluğu — Isı Haritası -->
      <div style="background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:12px;margin-bottom:12px">
        <div style="font-size:.68rem;font-weight:700;color:var(--text-3);margin-bottom:3px;text-transform:uppercase;letter-spacing:.06em">🔥 Ticari Verimlilik (Satış vs Kaçan)</div>
        <div style="font-size:.58rem;color:var(--text-3);margin-bottom:8px">Hangi saatte para kazandık, hangi saatte müşteri kaçırdık?</div>
        ${(() => {
          // En yoğun 3 saati belirle
          const combined = [...Array(24).keys()].map(h => ({ h, tot: saatSatis[h]+saatKacti[h]+saatBlur[h] }));
          const top3 = [...combined].sort((a,b)=>b.tot-a.tot).slice(0,3);
          const top3html = top3.filter(x=>x.tot>0).map((x,i)=>`
            <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:6px 10px;font-size:.62rem;text-align:center">
              <div style="font-weight:800;font-size:.8rem;color:#1e293b">${x.h<10?'0'+x.h:x.h}:00</div>
              <div style="color:#64748b;margin-top:2px">${saatBlur[x.h]} blur · ${saatSatis[x.h]} satış · ${saatKacti[x.h]} kaçan</div>
              <div style="font-size:.56rem;color:#94a3b8">${['🥇 En yoğun','🥈 2. yoğun','🥉 3. yoğun'][i]}</div>
            </div>`).join('');
          const maxHeat = Math.max(...combined.map(x=>x.tot), 1);
          const heatColors = ['#dbeafe','#93c5fd','#3b82f6','#1d4ed8','#1e3a8a'];
          const heatGrid = `<div style="display:grid;grid-template-columns:repeat(24,1fr);gap:2px;margin:8px 0">
            ${combined.map(({h,tot}) => {
              const idx = tot===0?0:Math.min(4,Math.ceil(tot/maxHeat*5));
              const pct = tot===0?0:Math.round(tot/maxHeat*100);
              return `<div title="${h<10?'0'+h:h}:00 — ${saatBlur[h]} blur, ${saatSatis[h]} satış, ${saatKacti[h]} kaçan"
                style="height:28px;border-radius:3px;background:${heatColors[idx]};cursor:help;position:relative"></div>`;
            }).join('')}
          </div>
          <div style="display:flex;justify-content:space-between;font-size:.52rem;color:var(--text-3)">
            <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:00</span>
          </div>
          <div style="display:flex;align-items:center;gap:4px;margin-top:6px;font-size:.58rem;color:var(--text-3)">
            <span>Düşük</span>
            ${heatColors.map(c=>`<div style="width:14px;height:8px;border-radius:2px;background:${c}"></div>`).join('')}
            <span>Yüksek</span>
          </div>`;
          return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:6px;margin-bottom:8px">${top3html}</div>${heatGrid}`;
        })()}
      </div>

      <!-- SATIŞ HUNİSİ (Funnel) GRAFİĞİ -->
      <div style="background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:14px;margin-bottom:12px">
        <div style="font-size:.68rem;font-weight:700;color:var(--text-3);margin-bottom:4px;text-transform:uppercase;letter-spacing:.06em">🔽 Satış Hunisi — Darboğaz Analizi</div>
        <div style="font-size:.58rem;color:var(--text-3);margin-bottom:12px">Her aşamadaki müşteri kaybı</div>
        ${(() => {
          const asamalar = huni.asamalar;
          const maxSayi = Math.max(asamalar[0].sayi, 1);
          return asamalar.map((a, i) => {
            // Çubuk genişliği: her zaman ilk adıma (Blur) göre - görsel proporsiyon için
            const barPct = Math.min(100, Math.round(a.sayi / maxSayi * 100));
            // Adım oranı: bir önceki adıma göre (kademeli dönüşüm)
            const oncekiSayi = i === 0 ? a.sayi : asamalar[i-1].sayi;
            const adimDonusumPct = oncekiSayi === 0 ? 0 : Math.min(100, Math.round(a.sayi / oncekiSayi * 100));
            const kayip = Math.max(0, oncekiSayi - a.sayi);
            const kayipPct = oncekiSayi === 0 ? 0 : Math.min(100, Math.round(kayip / oncekiSayi * 100));
            return `<div style="margin-bottom:8px">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px">
                <span style="font-size:.68rem;font-weight:600;color:#1e293b">${a.ad}</span>
                <div style="display:flex;align-items:center;gap:8px">
                  ${i>0 && kayip>0 ? `<span style="font-size:.58rem;color:#dc2626;font-weight:700">▼ ${kayipPct}% (${kayip} kişi)</span>` : ''}
                  <span style="font-size:.72rem;font-weight:800;color:${a.renk}">${a.sayi}</span>
                </div>
              </div>
              <div style="height:20px;border-radius:6px;background:#f1f5f9;overflow:hidden">
                <div style="width:${barPct}%;height:100%;background:${a.renk};border-radius:6px;transition:width .3s;display:flex;align-items:center;padding-left:6px">
                  ${barPct>10 && i>0 ? `<span style="font-size:.56rem;color:#fff;font-weight:700">${adimDonusumPct}%</span>` : ''}
                </div>
              </div>
            </div>`;
          }).join('');
        })()}
        <div style="font-size:.58rem;color:var(--text-3);margin-top:6px">Taban: ${totN} oturum · aşamalar aynı dönemden, kırpma yok. ${huni.bilgi.map(b => b.ad + ': ' + b.sayi).join(' · ')}</div>
        ${totN > 0 ? `
        <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
          <div style="flex:1;min-width:120px;background:#fef2f2;border-radius:8px;padding:8px;font-size:.64rem;color:#dc2626">
            ⚠️ Abaküs → Satış: <b>${l3Donusum}%</b> — ${parseFloat(l3Donusum)<20?'Acil müdahale!':parseFloat(l3Donusum)<40?'İyileştirme gerekli.':'İyi seviye.'}
          </div>
          ${l3KayipCiro > 0 ? `<div style="flex:1;min-width:120px;background:#fef2f2;border:1.5px solid #fecaca;border-radius:8px;padding:8px;text-align:center">
            <div style="font-size:.58rem;color:#dc2626;font-weight:700;margin-bottom:2px">💸 Kaçırılan Potansiyel Ciro</div>
            <div style="font-size:1.1rem;font-weight:900;color:#dc2626;letter-spacing:-.01em">${fmt(l3KayipCiro)}</div>
          </div>` : ''}
        </div>` : ''}
      </div>

      <!-- OTOMATİK TAVSİYE MOTORU -->
      <div style="background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:14px;margin-bottom:12px">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">
          <div style="font-size:.68rem;font-weight:700;color:var(--text-3);text-transform:uppercase;letter-spacing:.06em">🤖 Otomatik Tavsiye Motoru</div>
          <button onclick="document.getElementById('_tavsiye-kural-panel').style.display=document.getElementById('_tavsiye-kural-panel').style.display==='none'?'block':'none'"
            style="font-size:.60rem;padding:3px 10px;border-radius:6px;border:1px solid var(--border);background:var(--surface-2);color:var(--text-2);cursor:pointer;font-family:inherit">
            ⚙️ Kuralları Düzenle
          </button>
        </div>
        <div style="font-size:.58rem;color:var(--text-3);margin-bottom:10px">${_tavsiyeListesi.length} aksiyon önerisi üretildi</div>

        <!-- Tavsiye Listesi -->
        ${_tavsiyeListesi.length ? `
        <div style="display:flex;flex-direction:column;gap:6px;max-height:260px;overflow-y:auto;padding-right:2px">
          ${_tavsiyeListesi.slice(0,15).map(t=>`
          <div style="display:flex;align-items:flex-start;gap:8px;background:${t.kural.renk||'#f8fafc'};border-radius:8px;padding:8px 10px;border:1px solid ${t.kural.kenar||'#e2e8f0'}">
            <span style="font-size:1rem;margin-top:1px">${t.kural.icon}</span>
            <div style="flex:1;min-width:0">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:2px">
                <span style="font-size:.68rem;font-weight:700;color:#1e293b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:60%">${t.urun}</span>
                <span style="font-size:.56rem;font-weight:700;padding:1px 6px;border-radius:10px;background:rgba(0,0,0,.07);color:#475569;white-space:nowrap">${t.kural.durum || t.kural.oneri.split('—')[0].trim()}</span>
              </div>
              <div style="font-size:.62rem;color:#475569;margin-bottom:3px">${t.kural.oneri}</div>
              <div style="display:flex;gap:8px;font-size:.56rem;color:#94a3b8">
                <span>Görüntüleme (Blur): <b style="color:#f59e0b">${t.blur}</b></span>
                <span>Sepet: <b>${t.sepet}</b></span>
                <span>Satış: <b style="color:#16a34a">${t.satis}</b></span>
                <span>Stok: <b>${t.stok}</b></span>
              </div>
            </div>
          </div>`).join('')}
        </div>` : `<div style="text-align:center;padding:16px;color:var(--text-3);font-size:.68rem">✅ Kritik aksiyon gerektiren ürün bulunamadı</div>`}

        <!-- Kural Düzenleme Paneli -->
        <div id="_tavsiye-kural-panel" style="display:none;margin-top:12px;border-top:1px solid var(--border);padding-top:10px">
          <div style="font-size:.64rem;font-weight:700;color:var(--text-2);margin-bottom:8px">🛠 Tavsiye Kuralları — Aktif/Pasif yapabilirsiniz</div>
          <div id="_kural-listesi"></div>
          <button onclick="_saveTavsiyeKurallari()"
            style="margin-top:8px;width:100%;padding:8px;background:var(--black);color:#fff;border:none;border-radius:8px;font-size:.68rem;font-weight:700;cursor:pointer;font-family:inherit">
            💾 Kuralları Kaydet
          </button>
        </div>
      </div>

      <!-- Sistem Şeffaflığı Footer -->
      ${totHareketsiz > 0 ? `
      <div style="margin-top:8px;padding:8px 12px;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:10px;font-size:.60rem;color:#64748b;text-align:center">
        💡 Bilgi: <b>${totHareketsiz}</b> adet sistem temizliği (hareketsizlik) oturumu, ciro kaybı hesabından hariç tutulmuştur. Gerçek kaçış verisi kirletilmemektedir.
      </div>` : ''}
    `;  /* ── RENDER SONU ── */


  // ── POST-RENDER: Direkten Dönenler Pagination ──────────────────
  (function() {
    const PER_PAGE = 20;
    let _ddPage = 0;
    const ddData = direktenDonenler;

    function _renderDDPage(page) {
      const rows = document.getElementById('_dd-rows');
      const pag  = document.getElementById('_dd-pagination');
      if (!rows || !pag) return;
      const start = page * PER_PAGE;
      const slice = ddData.slice(start, start + PER_PAGE);
      rows.innerHTML = slice.map(u => {
        const don = u.blur===0?0:Math.round(u.satis/u.blur*100);
        const donCol = don>=30?'#16a34a':don>=10?'#f59e0b':'#dc2626';
        // Ürün bazında en sık kaçış nedeni
        const nedenEntries = Object.entries(u.nedenMap || {}).sort((a,b)=>b[1]-a[1]);
        const topNeden = nedenEntries.length ? nedenEntries[0] : null;
        const nedenHtml = topNeden
          ? `<span style="font-size:.58rem;color:#92400e;font-weight:700">${topNeden[0]} <span style="opacity:.6">(${topNeden[1]}x)</span></span>`
          : `<span style="font-size:.58rem;color:#94a3b8">—</span>`;
        return `<div style="display:grid;grid-template-columns:1fr 38px 38px 38px 50px 1fr;padding:5px 8px;border-bottom:1px solid #fef3c7;align-items:center">
          <span style="font-size:.66rem;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#1e293b">${u.ad}</span>
          <span style="text-align:center;font-size:.68rem;font-weight:700;color:#f59e0b">${u.blur}</span>
          <span style="text-align:center;font-size:.68rem;font-weight:700;color:#8b5cf6">${u.sepet||0}</span>
          <span style="text-align:center;font-size:.68rem;font-weight:700;color:#16a34a">${u.satis}</span>
          <span style="text-align:center;font-size:.68rem;font-weight:800;color:${donCol}">${don}%</span>
          <span style="padding-left:4px">${nedenHtml}</span>
        </div>`;
      }).join('');

      const totalPages = Math.ceil(ddData.length / PER_PAGE);
      pag.innerHTML = totalPages <= 1 ? '' :
        `<span style="color:#92400e;font-weight:700">${start+1}–${Math.min(start+PER_PAGE,ddData.length)} / ${ddData.length}</span>
         <div style="display:flex;gap:4px">
           <button onclick="window._ddNav(-1)" style="padding:3px 8px;border-radius:5px;border:1px solid #fde68a;background:${page===0?'#fef3c7':'#92400e'};color:${page===0?'#b45309':'#fff'};font-size:.60rem;cursor:pointer;font-family:inherit" ${page===0?'disabled':''}>‹</button>
           <button onclick="window._ddNav(1)"  style="padding:3px 8px;border-radius:5px;border:1px solid #fde68a;background:${page>=totalPages-1?'#fef3c7':'#92400e'};color:${page>=totalPages-1?'#b45309':'#fff'};font-size:.60rem;cursor:pointer;font-family:inherit" ${page>=totalPages-1?'disabled':''}>›</button>
         </div>`;
    }

    window._ddNav = function(dir) {
      const totalPages = Math.ceil(ddData.length / PER_PAGE);
      _ddPage = Math.max(0, Math.min(totalPages-1, _ddPage + dir));
      _renderDDPage(_ddPage);
    };
    _renderDDPage(0);
  })();

  // ── POST-RENDER: Kural Paneli Yükle ─────────────────────────────
  (function() {
    const kListEl = document.getElementById('_kural-listesi');
    if (!kListEl) return;
    let _editKurallari = JSON.parse(JSON.stringify(_tavsiyeKurallari));
    kListEl.innerHTML = _editKurallari.map((k,i) => `
      <div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--border)">
        <label style="position:relative;width:32px;height:18px;flex-shrink:0">
          <input type="checkbox" id="_kural_${i}" ${k.aktif?'checked':''} onchange="window._tavsiyeKurallariEdit[${i}].aktif=this.checked"
            style="opacity:0;width:0;height:0;position:absolute">
          <span style="position:absolute;inset:0;background:${k.aktif?'#16a34a':'#cbd5e1'};border-radius:9px;cursor:pointer;transition:background .2s"></span>
          <span style="position:absolute;top:2px;left:${k.aktif?'16':'2'}px;width:14px;height:14px;background:#fff;border-radius:50%;transition:left .2s"></span>
        </label>
        <div style="flex:1;min-width:0">
          <div style="font-size:.62rem;font-weight:700;color:#1e293b">${k.icon} ${k.durum}</div>
          <input type="text" value="${k.oneri}" onchange="window._tavsiyeKurallariEdit[${i}].oneri=this.value"
            style="width:100%;margin-top:2px;padding:4px 6px;font-size:.60rem;border:1px solid var(--border);border-radius:5px;font-family:inherit;color:var(--text-1);background:var(--surface)">
        </div>
      </div>`).join('');
    window._tavsiyeKurallariEdit = _editKurallari;
  })();

  window._saveTavsiyeKurallari = function() {
    try {
      // Toggle'ları da güncelle
      if (window._tavsiyeKurallariEdit) {
        window._tavsiyeKurallariEdit.forEach((k,i) => {
          const cb = document.getElementById('_kural_'+i);
          if (cb) k.aktif = cb.checked;
        });
        localStorage.setItem('aygun_tavsiye_kurallari', JSON.stringify(window._tavsiyeKurallariEdit));
        showToast('✅ Kurallar kaydedildi');
        document.getElementById('_tavsiye-kural-panel').style.display = 'none';
      }
    } catch(e) { showToast('❌ Kayıt hatası'); }
  };

} // _renderFunnelHTML sonu

// loadFunnelAnaliz üzerine filtre değişkeni ekle (butonlar için)
loadFunnelAnaliz.filtre = 'saha';

window.openAdmin = async function() {
  console.log("Admin Paneli Açılıyor, Kullanıcı:", currentUser?.Email);
  
  // Rol kontrolü (büyük/küçük harf duyarsız)
  const userRole = (currentUser?.Rol || "").toLowerCase();
  if (userRole !== 'admin') {
    console.warn("Yetkisiz erişim denemesi. Rol:", userRole);
    if (typeof ayAlert === 'function') {
      await ayAlert("Yetkisiz Erişim! Admin paneli için admin yetkisi gerekir.");
    } else {
      alert("Yetkisiz Erişim! Admin paneli için admin yetkisi gerekir.");
    }
    return;
  }

  const modal = document.getElementById('admin-modal');
  if (!modal) {
    console.error("HATA: 'admin-modal' ID'li element HTML içinde bulunamadı!");
    return;
  }

  // Modalı göster
  modal.style.zIndex = "9999";
  modal.style.display = 'flex';
  modal.classList.add('open');
  try { if (window.PrimAdmin && window.PrimAdmin.arkaPlan) window.PrimAdmin.arkaPlan(); } catch (_e) { /* V12.8: prim sigortası günde bir kez arka planda */ }

  // ✅ DÜZELTME — 5 sekme mobil CSS enjeksiyonu (bir kez eklenir)
  if (!document.getElementById('_admin-5tab-css')) {
    const st = document.createElement('style');
    st.id = '_admin-5tab-css';
    st.textContent = `
      /* 5 sekme: scrollable tab bar, kompakt */
      .admin-tabs {
        display: flex;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
        scrollbar-width: none;
        gap: 0;
        border-bottom: 2px solid var(--border);
        background: var(--surface);
      }
      .admin-tabs::-webkit-scrollbar { display: none; }
      .admin-tab {
        flex: 0 0 auto;
        padding: 10px 16px;
        font-size: .75rem;
        font-weight: 700;
        white-space: nowrap;
        border-bottom: 2px solid transparent;
        cursor: pointer;
        color: var(--text-2);
        background: none;
        border-left: none;
        border-right: none;
        border-top: none;
        transition: color .15s, border-color .15s;
      }
      .admin-tab.active {
        color: var(--red);
        border-bottom-color: var(--red);
      }
      /* Analiz sekmesi içi: Funnel üstte, Ürün Pop. + Uyuyan alt panel */
      .analiz-sub-section {
        margin-top: 18px;
        border-top: 1.5px solid var(--border);
        padding-top: 14px;
      }
      .analiz-sub-title {
        font-size: .68rem;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: .07em;
        color: var(--text-3);
        margin-bottom: 10px;
      }
      /* Proposals sekmesi içi: arşiv alt panel */
      .arsiv-sub-section {
        margin-top: 18px;
        border-top: 1.5px solid var(--border);
        padding-top: 14px;
      }
    `;
    document.head.appendChild(st);
  }

  // Admin header'ı güncelle
  const hdrUser = document.getElementById('admin-header-user');
  if (hdrUser) {
    hdrUser.textContent = currentUser?.Email?.split('@')[0] || '—';
  }

  // İçeriği try-catch ile yükle (hata olsa bile modal açık kalır)
  try {
    // ✅ Rev 8.0: panel açılırken güncel veriyi çek (cache'ten değil)
    await Promise.allSettled([fetchProposalsOnce(), fetchSalesOnce(), fetchAnalyticsOnce()]);
    await renderAdminPanel();
    console.log("Admin paneli başarıyla yüklendi.");
  } catch (err) {
    console.error("Admin Paneli içeriği yüklenirken hata oluştu:", err);
    const body = document.querySelector('.admin-body');
    if (body) {
      body.innerHTML = '<div class="admin-empty" style="color:#dc2626; padding:20px;">⚠️ Admin paneli yüklenirken hata oluştu. Sayfayı yenileyip tekrar deneyin.</div>';
    }
  }

  // ✅ Rev 8.0: 60 saniyelik otomatik yenileme KALDIRILDI — admin panel
  // günde bir kez, kısa süre açılıp kontrol ediliyor; panel açıkken bile
  // sürekli arkaplanda yenilemenin bir değeri yok, sadece gereksiz maliyet
  // olurdu. Panel açılışında zaten güncel veri çekiliyor (yukarıda);
  // panel açık kalırken tekrar güncellemek isterseniz "Yenile" butonu
  // (refreshAdminPanel()) kullanılır.
  if (window._adminRefreshTimer) { clearInterval(window._adminRefreshTimer); window._adminRefreshTimer = null; }
};
function closeAdmin() {
  const m=document.getElementById('admin-modal');
  m.classList.remove('open'); m.style.display='none';
  if(window._adminRefreshTimer) { clearInterval(window._adminRefreshTimer); window._adminRefreshTimer=null; }
}
async function switchAdminTab(tab, force = false) {
  // ✅ DÜZELTME — 5 sekme yapısı:
  // 'products' → 'analiz' sekmesinin içindeki alt bölüm olarak açılır
  // 'arsiv'    → 'proposals' (Teklif) sekmesinin içinde görünür
  // Eski sekme adı gelirse yönlendir
  if (tab === 'products') { tab = 'analiz'; }
  if (tab === 'arsiv')    { tab = 'proposals'; }
  // V12.44: 4 ana sekme (Özet · Prim · Analiz · Tanımlamalar); Personel/Sepetler/Banka/Teklif arşivi Tanımlamalar'ın alt bölümleri
  const TANIM = ['personel', 'sepetler', 'banka', 'teklifarsiv'];
  if (tab === 'siparis') { try { closeAdmin(); } catch (_e) { /* yoksay */ } try { window.Talep && window.Talep.siparisAc && window.Talep.siparisAc(); } catch (_e) { /* yoksay */ } return true; }
  if (tab === 'tanim') { let son = ''; try { son = localStorage.getItem('aygun_tanim_son') || ''; } catch (_e) { /* yoksay */ } tab = TANIM.includes(son) ? son : 'personel'; }
  if (TANIM.includes(tab)) { try { localStorage.setItem('aygun_tanim_son', tab); } catch (_e) { /* yoksay */ } }
  { const alt = document.getElementById('tanim-alt'); if (alt) { alt.style.display = TANIM.includes(tab) ? 'flex' : 'none'; alt.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.sub === tab)); } }
  const _ustSekme = TANIM.includes(tab) ? 'tanim' : tab;

  document.querySelectorAll('.admin-tab').forEach(t=>t.classList.toggle('active',t.dataset.tab===_ustSekme));
  document.querySelectorAll('.admin-tab-content').forEach(c=>c.classList.toggle('active',c.id==='tab-'+tab));
  // ✅ Rev 8.1: sekme değişince ilgili veriyi tek seferlik tazele (cache'ten
  // hemen render + arkadan güncel veri gelince tekrar render — boş ekran yok).
  // Bu fonksiyon artık bir Promise DÖNDÜRÜYOR — refreshAdminPanel() gibi
  // çağıranlar KENDİ ayrı bir fetch yapmak yerine bunu bekleyebilir (aksi
  // halde aynı veri iki kez çekiliyordu — bkz. Rev 8.1 notu).
  let fetchPromise = Promise.resolve(true);
  if(tab==='banka') { renderAdminBanka(true); }   // V11.63
  if(tab==='prim' && window.PrimAdmin) { window.PrimAdmin.ac(); }   // V12.0
  if(tab==='proposals') {
    renderProposals(document.getElementById('admin-proposals-list'), true);
    renderArchivedProposals();
    fetchPromise = fetchProposalsOnce(force).then(ok => {
      renderProposals(document.getElementById('admin-proposals-list'), true);
      renderArchivedProposals();
      return ok;
    });
  }
  if(tab==='teklifarsiv') {
    renderArchivedProposals();
    fetchPromise = fetchProposalsOnce(force).then(ok => { renderArchivedProposals(); return ok; });
  }
  if(tab==='siparis')  {
    renderSiparisPanel(); updateSiparisBadge();
    // V11.21: yeni sipariş notları geç görünmesin — önbellek 2 dk'dan eskiyse tazele (en çok 300 okuma)
    const _sipEski = Date.now() - Number(localStorage.getItem('aygun_siparis_ts') || 0) > 120000;
    fetchPromise = fetchSiparisOnce(force || _sipEski).then(ok => { renderSiparisPanel(); updateSiparisBadge(); return ok; });
  }
  if(tab==='sepetler') {
    renderSepetDetay();
    fetchPromise = fetchProposalsOnce(force).then(ok => { renderSepetDetay(); return ok; });
  }
  if(tab==='personel') {
    renderAdminUsers();
    fetchPromise = Promise.allSettled([fetchProposalsOnce(force), fetchSalesOnce(force), fetchAnalyticsOnce(force), aktifKullanicilariYukle()])
      .then(results => { renderAdminUsers(); try { renderKullaniciYonetimi(false); } catch (_e) { /* yoksay */ } return results.some(r => r.status==='fulfilled' && r.value !== false); });
  }
  if(tab==='analiz')   {
    // Analiz sekmesi: Funnel + Ürün Popülerliği + Uyuyan Stok
    // Eksik günlük özetleri arka planda lazy oluştur (sessiz, hata olsa devam)
    // ✅ Rev 7.1: watermark tabanlı — günde 1 kez çalışır, sadece gerçek
    // boşluğu tarar, hiçbir gün kalıcı olarak atlanmaz (bkz. fonksiyon tanımı).
    _ensureSummariesExist().catch(() => {});
    loadFunnelAnaliz(null, !!force);
    renderAdminProducts();
    const urunList = (allProducts&&allProducts.length) ? allProducts
                   : (window._cachedUrunler&&window._cachedUrunler.length) ? window._cachedUrunler
                   : [];
    if(urunList.length) {
      renderUyuyanStok(urunList);
    } else {
      const uyuEl = document.getElementById('admin-uyuyan-stok');
      if(uyuEl) uyuEl.innerHTML='<div class="admin-empty">Yükleniyor...</div>';
      fetch(dataUrl('urunler.json'), { cache: 'no-cache' })
        .then(r=>r.json())
        .then(j=>{
          const rows=Array.isArray(j.data)?j.data:(Array.isArray(j)?j:[]);
          window._cachedUrunler=rows;
          if(!allProducts.length) allProducts=rows;
          renderUyuyanStok(rows);
        }).catch(e=>{
          const uyuEl2=document.getElementById('admin-uyuyan-stok');
          if(uyuEl2) uyuEl2.innerHTML='<div class="admin-empty" style="color:#dc2626">⚠️ Yüklenemedi</div>';
        });
    }
  }
  if(tab==='overview' || !tab) {
    fetchPromise = Promise.allSettled([fetchProposalsOnce(force), fetchSalesOnce(force), fetchAnalyticsOnce(force)])
      .then(async results => { await renderAdminPanel(); setTimeout(() => { try { renderKampanyaKontrol(true); } catch (e) { console.warn('kampanya kontrolü:', e.message); } }, 0); return results.some(r => r.status==='fulfilled' && r.value !== false); });
  }
  return fetchPromise;
}

// V11.21: Personel tabloları teklif/satış/analytics geçmişinden kurulur; Excel'den kaldırılan kişinin eski kayıtları da
// orada durduğu için görünmeye devam ediyordu. Artık Firestore profillerindeki (kapatılmamış) e-postalarla süzülür.
async function aktifKullanicilariYukle() {
  try { await kullanicilariGetir(false); } catch (e) { console.warn('aktifKullanicilar:', e.message); }
}
const _aktifMi = email => !window._aktifEposta || window._aktifEposta.has(String(email || '').toLowerCase().trim());

// V11.34 — sunucu işlevini çağırır, hataları Türkçe mesaja çevirir
async function _kyIslem(veri) {
  try { return (await _kyCagir(veri)).data; }
  catch (e) {
    const m = String(e.message || '');
    const kurulu = e.code === 'functions/unavailable' || m === 'NOT_FOUND' || /not.?found.*function|function.*not.?found/i.test(m);
    const er = new Error(kurulu ? 'Sunucu işlevi kurulu değil veya ulaşılamıyor (Cloud Function).' : (m || 'İşlem başarısız.'));
    er.code = e.code; throw er;
  }
}
// Geçici şifre YALNIZ burada, bir kez gösterilir
function _kySifreGoster(email, ad, sifre, baslik) {
  const adres = location.href.split('?')[0].split('#')[0].replace(/index\.html$/, '');
  const mesaj = 'Aygün AVM giriş bilgileriniz\nAdres: ' + adres + '\nE-posta: ' + email + '\nGeçici şifre: ' + sifre + '\n(İlk girişte kendi şifrenizi belirleyeceksiniz.)';
  const ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:100000;display:flex;align-items:center;justify-content:center;padding:16px;';
  ov.innerHTML = '<div style="background:#fff;color:#111;border-radius:16px;padding:20px;max-width:360px;width:100%;font-family:inherit;">'
    + '<div style="font-weight:700;font-size:17px;margin-bottom:6px;">' + _kyH(baslik || 'Geçici şifre') + '</div>'
    + '<div style="font-size:13px;color:#555;margin-bottom:10px;">' + _kyH(ad || email) + ' için. <b>Bu şifre bir daha gösterilmez</b>; şimdi kopyalayın veya gönderin.</div>'
    + '<div style="font-family:monospace;font-size:22px;letter-spacing:1px;text-align:center;background:#f2f2f2;border-radius:10px;padding:12px;margin-bottom:12px;user-select:all;">' + _kyH(sifre) + '</div>'
    + '<div style="display:flex;gap:8px;margin-bottom:8px;"><button id="ks-kopya" style="flex:1;padding:12px;border:1px solid #ccc;border-radius:10px;background:#fff;font-size:15px;">📋 Kopyala</button>'
    + '<a id="ks-wa" target="_blank" rel="noopener" style="flex:1;padding:12px;border:1px solid #ccc;border-radius:10px;background:#fff;font-size:15px;text-align:center;text-decoration:none;color:#111;">💬 WhatsApp</a></div>'
    + '<button id="ks-tamam" style="width:100%;padding:12px;border:0;border-radius:10px;background:#1C1C1E;color:#fff;font-size:15px;font-weight:600;">Tamam</button></div>';
  document.body.appendChild(ov);
  ov.querySelector('#ks-wa').href = 'https://wa.me/?text=' + encodeURIComponent(mesaj);
  ov.querySelector('#ks-kopya').onclick = async (ev) => {
    const btn = ev.currentTarget; let ok = false;
    try { await navigator.clipboard.writeText(mesaj); ok = true; } catch (_e) { /* yedek yönteme geç */ }
    if (!ok) {
      try { const ta = document.createElement('textarea'); ta.value = mesaj; ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;'; ov.appendChild(ta); ta.focus(); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch (_e) { /* yoksay */ }
    }
    btn.textContent = ok ? '✅ Kopyalandı' : '⚠️ Kopyalanamadı — şifreyi elle seçin';   // bildirim pencerenin arkasında kalıyordu: geri bildirim düğmenin üstünde
  };
  ov.querySelector('#ks-tamam').onclick = () => ov.remove();
}

// ─── V11.33: ADMİN PANEL → KULLANICI YÖNETİMİ ─────────────────────────────────
async function renderKullaniciYonetimi(force) {
  const el = document.getElementById('admin-kullanici-yonetim');
  if (!el || !isAdmin()) return;
  let liste;
  try { liste = await kullanicilariGetir(!!force); }
  catch (e) { el.innerHTML = '<div class="admin-empty">Kullanıcılar okunamadı: ' + _kyH(e.code || e.message) + '</div>'; return; }
  const oturumlar = Object.values(window._activeSessions || {});   // V12.15: çevrimiçi / eski sürüm bilgisi bu listede
  const satir = u => {
    const kapali = u.Kilitli === true;
    const mt = _kyMagazaNorm(u.MagazaTipi);
    const oturum = oturumlar.find(x => String(x.email || '').toLowerCase() === String(u.Email || '').toLowerCase());
    const eski = !!oturum && oturum.appVersion !== APP_BUILD_VERSION;
    return '<div style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--border,#eee);' + (kapali ? 'opacity:.55;' : '') + '">'
      + '<div style="flex:1;min-width:0;">'
      + '<div style="font-weight:700;font-size:.8rem;">' + (oturum ? '<span title="Şu an çevrimiçi" style="width:7px;height:7px;background:#16a34a;border-radius:50%;display:inline-block;margin-right:5px;vertical-align:middle"></span>' : '') + _kyH(u.Ad || u.Email.split('@')[0]) + (kapali ? ' <span style="color:#dc2626;font-size:.65rem;">• KAPALI</span>' : '') + (eski ? ' <span style="color:#dc2626;font-size:.62rem;font-weight:800;background:#fef2f2;border-radius:5px;padding:1px 6px">⚠️ Eski sürüm</span>' : '') + (oturum && oturum.appVersion ? ' <span style="color:#6b6b74;font-size:.6rem;font-weight:600;background:#F0F1F5;border-radius:5px;padding:1px 6px">' + _kyH(String(oturum.appVersion).split('-')[0]) + '</span>' : '') + '</div>'
      + '<div style="font-size:.68rem;color:var(--text-2,#666);overflow:hidden;text-overflow:ellipsis;">' + _kyH(u.Email) + '</div>'
      + '<div style="font-size:.66rem;color:var(--text-2,#666);margin-top:2px;">' + _kyH(u.Rol || '—')
      + ' · ' + _kyH(_KY_MAGAZA[mt] || 'Mağaza yok') + ' · ' + _kyH(_KY_SEPET[u.SepetTipi] || 'Sepet varsayılan')
      + (u.Istisna ? ' · İstisna: ' + _kyH(u.Istisna) : '') + (u.sifreDegistir === true ? ' · ilk giriş bekliyor' : '') + '</div>'
      + '</div>'
      + (oturum ? '<button class="btn-reset" style="font-size:.64rem;padding:4px 8px;color:#dc2626;border-color:#fecaca;" data-ky="' + _kyH(u.Email) + '" onclick="adminForceLogout(this.dataset.ky)" title="Oturumu kapat">⏏ Çıkar</button>' : '')
      + '<button class="btn-reset" style="font-size:.68rem;padding:4px 10px;" data-ky="' + _kyH(u.Email) + '" onclick="kullaniciDuzenle(this.dataset.ky)">✏️ Düzenle</button>'
      + '</div>';
  };
  el.innerHTML = liste.length ? liste.map(satir).join('') : '<div class="admin-empty">Kullanıcı yok</div>';
}

function kullaniciDuzenle(email) {
  if (!isAdmin()) return;
  const yeni = !email;
  const u = yeni ? { Rol: 'satis', Kilitli: false } : ((window._kullaniciListe || []).find(x => x.Email === email) || { Email: email });
  const benim = !yeni && u.Email === String(currentUser?.Email || '').toLowerCase();
  const markalar = [...new Set((allProducts || []).map(p => String(p['Marka'] || p['marka'] || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  const secili = String(u.Istisna || '').split(',').map(x => x.trim()).filter(Boolean);
  secili.forEach(m => { if (!markalar.some(x => x.toLowerCase() === m.toLowerCase())) markalar.push(m); });
  const seciliK = new Set(secili.map(x => x.toLowerCase()));
  const opt = (map, cur, bos) => '<option value="">' + bos + '</option>' + Object.keys(map).map(k => '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + _kyH(map[k]) + '</option>').join('');
  const inp = 'width:100%;box-sizing:border-box;padding:10px;margin:3px 0 10px;border:1px solid #ccc;border-radius:10px;font-size:15px;background:#fff;color:#111;';
  const lbl = 'font-size:12px;font-weight:600;color:#555;';
  const ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;';
  ov.innerHTML = '<div style="background:#fff;color:#111;border-radius:16px;padding:18px;max-width:380px;width:100%;max-height:92vh;overflow:auto;font-family:inherit;">'
    + '<div style="font-weight:700;font-size:17px;margin-bottom:10px;">' + (yeni ? 'Yeni kullanıcı' : 'Kullanıcıyı düzenle') + '</div>'
    + '<div style="' + lbl + '">E-posta</div><input id="ky-email" type="email" autocomplete="off" value="' + _kyH(u.Email || '') + '"' + (yeni ? '' : ' readonly') + ' style="' + inp + (yeni ? '' : 'background:#f2f2f2;') + '">'
    + '<div style="' + lbl + '">Ad Soyad</div><input id="ky-ad" type="text" value="' + _kyH(u.Ad || '') + '" style="' + inp + '">'
    + '<div style="' + lbl + '">Rol</div><select id="ky-rol" style="' + inp + '">' + _KY_ROLLER.map(r => '<option value="' + r + '"' + (r === u.Rol ? ' selected' : '') + '>' + r + '</option>').join('') + '</select>'
    + '<div style="' + lbl + '">Mağaza tipi</div><select id="ky-magaza" style="' + inp + '">' + opt(_KY_MAGAZA, _kyMagazaNorm(u.MagazaTipi), '— seçilmedi —') + '</select>'
    + '<div style="' + lbl + '">Sepet tipi</div><select id="ky-sepet" style="' + inp + '">' + opt(_KY_SEPET, u.SepetTipi, '— varsayılan —') + '</select>'
    + '<div style="' + lbl + '">Marka istisnası (bu markaların değişiklik bildirimleri gizlenir)</div>'
    + '<div id="ky-ist" style="display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 12px;">'
    + markalar.map(m => '<label style="display:flex;align-items:center;gap:4px;font-size:13px;border:1px solid #ccc;border-radius:16px;padding:4px 10px;"><input type="checkbox" value="' + _kyH(m) + '"' + (seciliK.has(m.toLowerCase()) ? ' checked' : '') + '>' + _kyH(m) + '</label>').join('')
    + '</div>'
    + '<div style="border:1px solid #e5e5ea;border-radius:12px;padding:10px;margin:0 0 12px;"><label style="display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;"><input id="ky-kapanis" type="checkbox"' + (u.KapanisYetkili === true ? ' checked' : '') + '> 🏁 Kapanış raporu butonu</label>'
    + '<div style="font-size:11px;color:#888;margin:4px 0 8px;">İşaretlenince bu kullanıcının üst çubuğunda 🏁 düğmesi çıkar; basınca günlük kapanış raporu kopyalanır. Başka bir şey göstermez.</div>'
    + '<div style="display:flex;align-items:center;gap:6px;font-size:13px;">Görünme saati: <input id="ky-kap-bas" type="number" min="0" max="23" value="' + (Number.isFinite(Number(u.KapanisBas)) && u.KapanisBas !== '' && u.KapanisBas != null ? Number(u.KapanisBas) : 21) + '" style="width:56px;padding:6px;border:1px solid #ccc;border-radius:8px;"> – <input id="ky-kap-bit" type="number" min="1" max="24" value="' + (Number.isFinite(Number(u.KapanisBit)) && u.KapanisBit !== '' && u.KapanisBit != null ? Number(u.KapanisBit) : 23) + '" style="width:56px;padding:6px;border:1px solid #ccc;border-radius:8px;"> (saat)</div></div>'
    + '<label style="display:flex;align-items:center;gap:8px;font-size:14px;margin-bottom:6px;"><input id="ky-kilitli" type="checkbox"' + (u.Kilitli === true ? ' checked' : '') + ((benim || yeni) ? ' disabled' : '') + '> Hesabı kapat (girişi engelle)</label>'
    + (yeni ? '<div style="font-size:11px;color:#888;margin-bottom:6px;">Kaydedince giriş hesabı otomatik açılır ve geçici şifre gösterilir.</div>' : '')
    + (yeni ? '' : '<div style="display:flex;gap:8px;margin:8px 0;"><button id="ky-sifre" style="flex:1;padding:10px;border:1px solid #ccc;border-radius:10px;background:#fff;font-size:13px;">🔑 Şifre sıfırla / hesabı aç</button>'
      + (benim ? '' : '<button id="ky-sil" style="flex:1;padding:10px;border:1px solid #dc2626;border-radius:10px;background:#fff;color:#dc2626;font-size:13px;">🗑️ Sil</button>') + '</div>')
    + (benim ? '<div style="font-size:11px;color:#888;margin-bottom:6px;">Kendi rolünüzü düşüremez ve hesabınızı kapatamazsınız.</div>' : '')
    + '<div id="ky-err" style="color:#c00;font-size:13px;min-height:18px;margin:4px 0;"></div>'
    + '<div style="display:flex;gap:8px;"><button id="ky-iptal" style="flex:1;padding:12px;border:1px solid #ccc;border-radius:10px;background:#fff;font-size:15px;">Vazgeç</button>'
    + '<button id="ky-kaydet" style="flex:1;padding:12px;border:0;border-radius:10px;background:#1C1C1E;color:#fff;font-size:15px;font-weight:600;">Kaydet</button></div></div>';
  document.body.appendChild(ov);
  const q = s => ov.querySelector(s);
  if (benim) q('#ky-rol').addEventListener('change', () => { q('#ky-rol').value = 'admin'; });
  q('#ky-iptal').onclick = () => ov.remove();
  q('#ky-kaydet').onclick = async () => {
    const em = q('#ky-email').value.trim().toLowerCase(), err = q('#ky-err'), b = q('#ky-kaydet');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { err.textContent = 'Geçerli bir e-posta yazın.'; return; }
    if (yeni && (window._kullaniciListe || []).some(x => x.Email === em)) { err.textContent = 'Bu e-posta zaten kayıtlı.'; return; }
    const rol = q('#ky-rol').value;
    if (!_KY_ROLLER.includes(rol)) { err.textContent = 'Rol geçersiz.'; return; }
    if (benim && rol !== 'admin') { err.textContent = 'Kendi rolünüzü düşüremezsiniz.'; return; }
    const veri = {
      Email: em, Ad: q('#ky-ad').value.trim().slice(0, 60), Rol: rol,
      MagazaTipi: q('#ky-magaza').value, SepetTipi: q('#ky-sepet').value,
      Istisna: [...ov.querySelectorAll('#ky-ist input:checked')].map(c => c.value).join(',')
    };
    if (!yeni) {   // ASAMA-L: kapanış raporu butonu (yalnız düzenlemede; yeni kullanıcıda önce oluştur, sonra düzenle)
      veri.KapanisYetkili = !!q('#ky-kapanis').checked;
      veri.KapanisBas = Math.max(0, Math.min(23, parseInt(q('#ky-kap-bas').value, 10) || 0));
      veri.KapanisBit = Math.max(1, Math.min(24, parseInt(q('#ky-kap-bit').value, 10) || 23));
    }
    const kilitliYeni = benim ? false : q('#ky-kilitli').checked;
    b.disabled = true; b.textContent = 'Kaydediliyor…';
    try {
      if (yeni) {
        const r = await _kyIslem({ islem: 'olustur', email: em, Ad: veri.Ad, Rol: rol, MagazaTipi: veri.MagazaTipi, SepetTipi: veri.SepetTipi, Istisna: veri.Istisna });
        ov.remove(); await renderKullaniciYonetimi(true);
        _kySifreGoster(em, veri.Ad, r.sifre, 'Kullanıcı oluşturuldu');
      } else {
        await updateDoc(doc(_db, 'kullanicilar', em), veri);
        if (kilitliYeni !== (u.Kilitli === true)) await _kyIslem({ islem: 'kapat', email: em, kapali: kilitliYeni });
        ov.remove(); await renderKullaniciYonetimi(true);
        showToast('Kullanıcı güncellendi', 'info');
      }
    } catch (er) {
      b.disabled = false; b.textContent = 'Kaydet';
      err.textContent = er.code === 'permission-denied' ? 'İzin yok (Firestore kuralları güncel mi?).' : (er.message || er.code || 'Kaydedilemedi');
    }
  };
  const sifreBtn = q('#ky-sifre');
  if (sifreBtn) sifreBtn.onclick = async () => {
    if (u.Kilitli === true) { q('#ky-err').textContent = "Bu hesap KAPALI. Önce 'Hesabı kapat' kutusunun işaretini kaldırıp Kaydet'e basın, sonra şifre sıfırlayın."; return; }
    if (!(await ayConfirm('Yeni geçici şifre oluşturulsun mu?\n\nKişinin mevcut şifresi geçersiz olur; hesap yoksa açılır.'))) return;
    sifreBtn.disabled = true; q('#ky-err').textContent = '';
    try {
      const r = await _kyIslem({ islem: 'sifreSifirla', email: u.Email });
      ov.remove(); await renderKullaniciYonetimi(true);
      _kySifreGoster(u.Email, u.Ad, r.sifre, r.hesapAcildi ? 'Hesap açıldı' : 'Şifre sıfırlandı');
    } catch (er) { sifreBtn.disabled = false; q('#ky-err').textContent = er.message || 'Başarısız'; }
  };
  const silBtn = q('#ky-sil');
  if (silBtn) silBtn.onclick = async () => {
    if (!(await ayConfirm(u.Email + ' kalıcı olarak silinsin mi?\n\nGiriş hesabı ve profil silinir (geçmiş teklif/satış kayıtları korunur). Geri alınamaz.'))) return;
    silBtn.disabled = true; q('#ky-err').textContent = '';
    try {
      await _kyIslem({ islem: 'sil', email: u.Email });
      ov.remove(); await renderKullaniciYonetimi(true); showToast('Kullanıcı silindi', 'info');
    } catch (er) { silBtn.disabled = false; q('#ky-err').textContent = er.message || 'Başarısız'; }
  };
}

async function renderAdminPanel() {
  await aktifKullanicilariYukle();
  try { renderKullaniciYonetimi(false); } catch (_e) { /* yoksay */ }
  try { if (window.Analiz && window.Analiz.bugunKart) window.Analiz.bugunKart('analiz-bugun'); } catch (_e) { /* yoksay */ }   // V12.15
  // Firebase analytics henüz yüklenmediyse kısa süre bekle
  if(!window._fbAnalytics || Object.keys(window._fbAnalytics).length === 0) {
    const personelEl = document.getElementById('admin-personel-bugun');
    if(personelEl) personelEl.innerHTML = '<div class="admin-empty">⏳ Veriler yükleniyor...</div>';
    try { await fetchAnalyticsOnce(false); } catch (_e) { /* yoksay */ }   // V11.21: sabit 1,2 sn bekleme yerine gerçek yükleme
  }
  const data=await loadAnalyticsData();
  Object.keys(data).forEach(dt => { Object.keys(data[dt]||{}).forEach(em => { if(!_aktifMi(em)) delete data[dt][em]; }); });   // V11.21: kaldırılan kullanıcılar
  const dates=Object.keys(data).sort().slice(-7);
  const today=new Date().toISOString().split('T')[0];
  // Özet modeli: admin panelinde "bugün" yerine "dün" gösterilir
  // (bugünün özeti gece oluştuğundan, sabah açıldığında dün en güncel veridir)
  const _dunDate = new Date(); _dunDate.setDate(_dunDate.getDate()-1);
  const dun = _dunDate.toISOString().split('T')[0];

  // Tüm kullanıcı verilerini proposals + sales + analytics'ten topla
  const allUsers = new Set();

  // proposals ve sales'dan kullanıcıları çıkar
  proposals.forEach(p=>{ if(p.user && p.user!=='-' && _aktifMi(p.user)) allUsers.add(p.user); });
  sales.forEach(s=>{ if(s.user && s.user!=='-' && _aktifMi(s.user)) allUsers.add(s.user); });

  // analytics'ten de ekle
  Object.values(data).forEach(byUser => {
    Object.keys(byUser).forEach(email => allUsers.add(email));
  });

  // Toplam logins analytics'ten
  let tL=0;
  Object.values(data).forEach(byUser => {
    Object.values(byUser).forEach(rec => { tL+=rec.logins||0; });
  });

  const pendingProps = proposals.filter(p=>p.durum==='bekliyor'||p.durum==='sureDoldu').length;

  // Dünkü login sayısı (özet modeli: dün en güncel özettir)
  const dunData=data[dun]||{};
  let dunLogins=0; Object.values(dunData).forEach(r=>dunLogins+=r.logins||0);
  // Bugün de varsa ekle (ham veri, henüz özete girmedi)
  const todayData=data[today]||{};
  let todayLogins=0; Object.values(todayData).forEach(r=>todayLogins+=r.logins||0);

  // Dün aktif kullanıcı (login yapan)
  const todayActive=Object.keys(todayData).filter(u=>(todayData[u].logins||0)>0).length;

  document.getElementById('stat-logins').innerHTML    = `${tL}<span class="stat-today">+${dunLogins||todayLogins} dün</span>`;
  document.getElementById('stat-proposals').innerHTML = `${proposals.length}<span class="stat-today">${pendingProps} bekliyor</span>`;
  const siparisCount = getSiparisNotlari().filter(s=>s.durum==='bekliyor').length;
  const siparisEl = document.getElementById('stat-siparis');
  if(siparisEl) siparisEl.innerHTML = `${siparisCount}<span class="stat-today">${siparisCount>0?siparisCount+' bekliyor':'Temiz'}</span>`;
  // Kart tıklama navigasyonu
  const scProp = document.getElementById('stat-card-proposals');
  if(scProp) scProp.onclick = () => { closeAdmin(); openProposals(); };
  const scSiparis = document.getElementById('stat-card-siparis');
  if(scSiparis) scSiparis.onclick = () => switchAdminTab('siparis');
  const scUsers = document.getElementById('stat-card-users');
  if(scUsers) scUsers.onclick = () => switchAdminTab('personel');
  document.getElementById('stat-users').innerHTML     = `${allUsers.size}<span class="stat-today">${todayActive} aktif</span>`;

  // Kullanıcı başına teklif/satış sayısı özeti (proposals/sales'dan)
  const perUser={};
  allUsers.forEach(u=>{ perUser[u]={proposals:0,sales:0}; });
  proposals.forEach(p=>{ if(p.user && perUser[p.user]) perUser[p.user].proposals++; });
  sales.forEach(s=>{ if(s.user && perUser[s.user]) perUser[s.user].sales++; });

  const dc=dates.map(date=>{ let c=0; Object.values(data[date]||{}).forEach(r=>c+=r.logins||0); return{date,c}; });
  const md=Math.max(1,...dc.map(d=>d.c));
  const dcEl=document.getElementById('admin-daily-chart');
  if(dcEl) dcEl.innerHTML=dc.map(d=>
    `<div class="chart-bar-wrap"><div class="chart-bar ${d.date===today?'today':''}" style="height:${Math.max(4,Math.round(d.c/md*100))}%"><span class="chart-bar-val">${d.c||''}</span></div><span class="chart-label">${d.date.slice(5)}</span></div>`
  ).join('');

  // YENİ: Grafik istatistikleri
  const maxDaily = Math.max(0, ...dc.map(d => d.c));   // V11.36b: analiz verisi yokken -Infinity çıkmasın
  const todayCount = dc.find(d => d.date === today)?.c || 0;
  let statsDiv = document.getElementById('chart-stats');
  if(!statsDiv) {
    statsDiv = document.createElement('div');
    statsDiv.id = 'chart-stats';
    statsDiv.style.cssText = 'display:flex; justify-content:space-between; margin-top:8px; font-size:.7rem; color:var(--text-3);';
    dcEl.parentNode.appendChild(statsDiv);
  }
  statsDiv.innerHTML = `<span>📊 En yüksek giriş: ${maxDaily}</span><span>📅 Bugün: ${todayCount}</span>`;
  // Kritik Stok — her açılışta tazele
  const _stokEl = document.getElementById('admin-stok-uyari');
  if(_stokEl) { renderStokUyari(); }
  // Personel bugün
  renderPersonelBugun(data, dun, today); // dün birincil, bugün fallback
  // İndirim raporu özeti — indirim kullanan personel
  _renderIndirimOzet();
  // Motd listesi — admin görüntüleyebilsin
  renderMotdPanel();
  // Vitrin ürünleri listesi
  renderAdminVitrinList();
}
// Özet panelinde analizi yükle (manuel buton ile yapılacak)
// loadSepetAnaliz();

function toggleStokPanel() {
  const panel = document.getElementById('admin-stok-uyari');
  const arrow = document.getElementById('stok-panel-arrow');
  if(!panel) return;
  const isOpen = panel.style.display !== 'none';
  panel.style.display = isOpen ? 'none' : 'block';
  if(arrow) arrow.style.transform = isOpen ? 'rotate(0deg)' : 'rotate(180deg)';
  if(!isOpen) renderStokUyari(); // İlk açılışta yükle
}
function renderStokUyari() {
  const el = document.getElementById('admin-stok-uyari');
  if(!el) return;
  el.innerHTML = '<div class="admin-empty" style="color:#64748b">⏳ Stok kontrol ediliyor...</div>';
  const rows = (allProducts && allProducts.length) ? allProducts
             : (window._cachedUrunler && window._cachedUrunler.length) ? window._cachedUrunler
             : null;
  if(rows && rows.length) { window._cachedUrunler = rows; _doStokUyari(el, rows); return; }
  // Yoksa fetch et
  el.innerHTML = '<div class="admin-empty">Yükleniyor...</div>';
  fetch(dataUrl('urunler.json'), { cache: 'no-cache' })
    .then(r => { if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(json => {
      const fetched = Array.isArray(json.data) ? json.data : (Array.isArray(json) ? json : []);
      if(!fetched.length) throw new Error('Veri boş');
      window._cachedUrunler = fetched;
      allProducts = fetched;
      _doStokUyari(el, fetched);
    })
    .catch(err => {
      el.innerHTML = '<div class="admin-empty" style="color:#dc2626">⚠️ ' + err.message + ' — <button class="btn-stok-load" onclick="renderStokUyari()">Tekrar Dene</button></div>';
    });
}

function _getUrunAdi(r) {
  const k = Object.keys(r).find(k=>{
    const n=k.toLowerCase().replace(/\s/g,'');
    return n==='ürün'||n==='urun'||n==='urunadi'||n==='ürünadi'||n==='product'||n==='name';
  });
  return k ? r[k] : (r.urun||r['Ürün']||r.Urun||Object.values(r)[0]||'?');
}
function _getStok(r) {
  const k = Object.keys(r).find(k=>k.toLowerCase().replace(/\s/g,'').includes('stok')||k.toLowerCase()==='stock');
  return k ? Number(r[k])||0 : Number(r.Stok||r.stok||0);
}
function _doStokUyari(el, rows) {
  const stokSifir  = rows.filter(r => _getStok(r)===0);
  const stokKritik = rows.filter(r => { const s=_getStok(r); return s>=1&&s<=3; });
  if(!stokSifir.length && !stokKritik.length) {
    el.innerHTML='<div class="stok-ok">✅ Tüm ürünlerde stok normal</div>'; return;
  }
  const html = [
    ...stokSifir.map(r=>`<div class="stok-alert stok-0"><span class="stok-dot red"></span><span class="stok-urun">${_getUrunAdi(r)}</span><span class="stok-badge s0">Stok Yok</span></div>`),
    ...stokKritik.map(r=>`<div class="stok-alert stok-kritik"><span class="stok-dot orange"></span><span class="stok-urun">${_getUrunAdi(r)}</span><span class="stok-badge sk">${_getStok(r)} adet</span></div>`)
  ].join('');
  el.innerHTML = html;
}
function renderSepetDetay() {
  const el = document.getElementById('admin-sepet-detay');
  if(!el) return;

  const html_parts = [];
  const myEmail = currentUser?.Email || '';

  // 1. Mevcut admin oturumunun sepeti
  const myBasket = JSON.parse(localStorage.getItem('aygun_basket')||'[]');
  if(myBasket.length > 0) {
    const myEmailLocal = currentUser?.Email||'Ben';
    const ini = myEmailLocal.split('@')[0].slice(0,2).toUpperCase();
    const rows = myBasket.map(item =>
      '<div class="sepet-item-row">' +
      '<span class="sepet-item-urun">' + (item.urun||item.ad||'?') + '</span>' +
      '<span class="sepet-item-price">' + fmt(item.nakit||item.fiyat||0) + '</span>' +
      (item.itemDisc ? `<span class="sepet-item-disc">-${fmt(item.itemDisc)}</span>` : '') +
      '</div>'
    ).join('');
    html_parts.push(
      '<div class="sepet-user-block">' +
      '<div class="sepet-user-header">' +
      '<div class="user-avatar" style="width:32px;height:32px;font-size:.75rem;background:var(--red)">' + ini + '</div>' +
      '<span style="font-weight:700">' + myEmailLocal.split('@')[0] + '</span>' +
      '<span class="stok-badge sk" style="background:#dcfce7;color:#166534">' + myBasket.length + ' ürün</span>' +
      '<button class="btn-reset haptic-btn" onclick="clearBasket()" style="margin-left:auto;font-size:.65rem;padding:3px 8px">Boşalt</button>' +
      '</div>' +
      rows +
      '</div>'
    );
  }

  // 2. Diğer kullanıcıların canlı sepetleri
  if(window._liveBaskets) {
    Object.entries(window._liveBaskets).forEach(([userEmail, basketData]) => {
      if(userEmail === myEmail) return;
      if(!basketData.items || basketData.items.length === 0) return;

      const ini = userEmail.split('@')[0].slice(0,2).toUpperCase();
      const userName = basketData.userName || userEmail.split('@')[0];
      const itemRows = basketData.items.map(item =>
        '<div class="sepet-item-row">' +
        '<span class="sepet-item-urun">' + (item.urun||'?') + '</span>' +
        '<span class="sepet-item-price">' + fmt(item.nakit||0) + '</span>' +
        (item.itemDisc ? `<span class="sepet-item-disc">-${fmt(item.itemDisc)}</span>` : '') +
        '</div>'
      ).join('');

      const lastUpdate = basketData.ts?.toDate ? new Date(basketData.ts.toDate()).toLocaleTimeString('tr-TR') : '-';

      html_parts.push(
        '<div class="sepet-user-block">' +
        '<div class="sepet-user-header">' +
        '<div class="user-avatar" style="width:32px;height:32px;font-size:.75rem">' + ini + '</div>' +
        '<span style="font-weight:700">' + userName + '</span>' +
        '<span class="stok-badge sk" style="background:#fef3c7;color:#92400e">' + basketData.items.length + ' ürün</span>' +
        `<span class="stok-badge sk" style="background:#e2e8f0;color:#1e293b">${lastUpdate}</span>` +
        `<button onclick="clearUserBasket('${userEmail}')" style="margin-left:auto;background:#fee2e2;border:none;border-radius:6px;padding:4px 12px;font-size:.68rem;cursor:pointer;color:#dc2626;font-weight:600">🗑 Boşalt</button>` +
        '</div>' +
        itemRows +
        '</div>'
      );
    });
  }

  if(!html_parts.length) {
    el.innerHTML = '<div class="admin-empty">Aktif sepet bulunamadı</div>';
    return;
  }
  
  const clearBtn = isAdmin()
    ? '<div style="display:flex;justify-content:flex-end;margin-bottom:10px">' +
      '<button class="btn-reset haptic-btn" onclick="clearAllLiveBaskets()" style="background:#fee2e2;color:#dc2626;border-color:#fca5a5">🗑 Tüm Canlı Sepetleri Sil</button>' +
      '</div>'
    : '';
  el.innerHTML = clearBtn + html_parts.join('');
}
function renderPersonelBugun(data, today, bugunFallback) {
  const el = document.getElementById('admin-personel-bugun');
  if(!el) return;
  // Dünkü veri tercih edilir; yoksa bugünkü ham veriye düş (henüz özetlenmemiş)
  const todayData = Object.keys(data[today]||{}).length > 0
    ? data[today]
    : (bugunFallback ? data[bugunFallback] || {} : {});

  // Veri yoksa son 7 günün verilerini göster
  if(Object.keys(todayData).length === 0) {
    const dates = Object.keys(data).sort().slice(-7);
    const aggregatedData = {};
    dates.forEach(date => {
      Object.entries(data[date] || {}).forEach(([email, rec]) => {
        if(!aggregatedData[email]) {
          aggregatedData[email] = {
            proposals: 0, sales: 0, logins: 0,
            basketSessions: 0,   // ⬅️ YENİ
            days: 0
          };
        }
        aggregatedData[email].proposals += rec.proposals || 0;
        aggregatedData[email].sales += rec.sales || 0;
        aggregatedData[email].logins += rec.logins || 0;
        aggregatedData[email].basketSessions += rec.basketSessions || 0; // ⬅️ YENİ
        aggregatedData[email].days++;
      });
    });
    
    const sortedUsers = Object.entries(aggregatedData)
      .map(([email, rec]) => {
        const proposals = rec.proposals;
        const sales = rec.sales;
        const logins = rec.logins;
        const basketSessions = rec.basketSessions;
        const conversionRate = proposals > 0 ? ((sales / proposals) * 100).toFixed(1) : 0;
        return { email, proposals, sales, logins, basketSessions, conversionRate };
      })
      .sort((a, b) => b.proposals - a.proposals);
    
    if(sortedUsers.length === 0) {
      el.innerHTML = '<div class="admin-empty">Henüz veri yok. Kullanıcılar giriş yaptıkça burada görünecektir.</div>';
      return;
    }
    
    const html = `
      <div class="admin-section-header" style="margin-bottom:12px">📈 Personel Performansı (Son 7 Gün)</div>
      <div style="overflow-x:auto">
        <table style="width:100%; border-collapse:collapse; font-size:.75rem">
          <thead>
            <tr style="background:var(--surface-2); border-bottom:2px solid var(--border)">
              <th style="padding:8px 6px; text-align:left">Personel</th>
              <th style="padding:8px 6px; text-align:center" title="Giriş/Çıkış sayısı">Giriş</th>
              <th style="padding:8px 6px; text-align:center" title="Sepet oturumu sayısı">🛒 İşlem</th>
              <th style="padding:8px 6px; text-align:center">Teklif</th>
              <th style="padding:8px 6px; text-align:center">Satış</th>
              <th style="padding:8px 6px; text-align:center" title="Teklif → Satış dönüşüm oranı">🎯 Dön.</th>
              <th style="padding:8px 6px; text-align:center" title="Bekliyor / Kapatılmamış teklif sayısı — düşük iyi">😴 Unk.</th>
              <th style="padding:8px 6px; text-align:center" title="En çok hangi saat aralığında aktif">Aktif Saat</th>
            </tr>
          </thead>
          <tbody>
            ${sortedUsers.map(user => {
              const peakHour = _getPeakHour(user.loginTimes || []);
              const activityScore = (user.logins||0) + (user.basketSessions||0)*0.5 + (user.proposals||0)*2;
              const scoreColor = activityScore===0?'#94a3b8':activityScore<3?'#f59e0b':'#16a34a';
              const cr = user.proposals > 0 ? ((user.sales/user.proposals)*100).toFixed(0) : 0;
              const crColor = cr>=50?'#16a34a':cr>=25?'#d97706':'#dc2626';
              const forgot = proposals.filter(p=>p.user===user.email && p.durum==='bekliyor').length;
              const forgotColor = forgot===0?'#16a34a':forgot<=2?'#d97706':'#dc2626';
              return `
              <tr style="border-bottom:1px solid var(--border)">
                <td style="padding:8px 6px; font-weight:600">
                  ${user.email.split('@')[0]}
                  <span style="display:block;font-size:.58rem;color:${scoreColor};font-weight:700">
                    ${activityScore===0?'⚪ İnaktif':activityScore<3?'🟡 Düşük':'🟢 Aktif'}
                  </span>
                </td>
                <td style="padding:8px 6px; text-align:center">${user.logins||0}</td>
                <td style="padding:8px 6px; text-align:center; font-weight:700; color:var(--red)">${user.basketSessions||0}</td>
                <td style="padding:8px 6px; text-align:center">${user.proposals||0}</td>
                <td style="padding:8px 6px; text-align:center">${user.sales||0}</td>
                <td style="padding:8px 6px; text-align:center; font-weight:700; color:${crColor}">%${cr}</td>
                <td style="padding:8px 6px; text-align:center; font-weight:700; color:${forgotColor}" title="${forgot} bekliyor teklif">${forgot===0?'✓':forgot}</td>
                <td style="padding:8px 6px; text-align:center; font-size:.72rem; color:var(--text-3)">${peakHour}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
      <div style="font-size:.65rem; color:var(--text-3); margin-top:8px">ℹ️ Bugün veri yok, son 7 gün · 🎯 Dön.=Teklif→Satış oranı · 😴 Unk.=Kapatılmamış bekliyor</div>
    `;
    el.innerHTML = html;
    return;
  }
  
  // Bugün veri varsa normal gösterim
  const sortedUsers = Object.entries(todayData)
    .map(([email, rec]) => {
      const proposals = rec.proposals || 0;
      const sales = rec.sales || 0;
      const logins = rec.logins || 0;
      const basketSessions = rec.basketSessions || 0;   // ⬅️ YENİ
      const conversionRate = proposals > 0 ? ((sales / proposals) * 100).toFixed(1) : 0;
      return { email, ...rec, proposals, sales, logins, basketSessions, conversionRate };
    })
    .sort((a, b) => b.proposals - a.proposals);

  const html = `
    <div class="admin-section-header" style="margin-bottom:12px">📈 Personel Performansı (Dün — ${today})</div>
    <div style="overflow-x:auto">
      <table style="width:100%; border-collapse:collapse; font-size:.75rem">
        <thead>
          <tr style="background:var(--surface-2); border-bottom:2px solid var(--border)">
            <th style="padding:8px 6px; text-align:left">Personel</th>
            <th style="padding:8px 6px; text-align:center" title="Giriş/Çıkış">Giriş</th>
            <th style="padding:8px 6px; text-align:center" title="Sepet oturumu sayısı">🛒 İşlem</th>
            <th style="padding:8px 6px; text-align:center">Teklif</th>
            <th style="padding:8px 6px; text-align:center">Satış</th>
            <th style="padding:8px 6px; text-align:center" title="Teklif → Satış dönüşüm oranı">🎯 Dön.</th>
            <th style="padding:8px 6px; text-align:center" title="Açık bekliyor teklif sayısı — 0 ideal">😴 Unk.</th>
            <th style="padding:8px 6px; text-align:center">Aktif Saat</th>
          </tr>
        </thead>
        <tbody>
          ${sortedUsers.map(user => {
            const peakHour = _getPeakHour([...(user.loginTimes||[]), ...(user.basketTimes||[])]);
            const activityScore = (user.logins||0) + (user.basketSessions||0)*0.5 + (user.proposals||0)*2;
            const scoreColor = activityScore===0?'#94a3b8':activityScore<3?'#f59e0b':'#16a34a';
            const cr = user.proposals > 0 ? ((user.sales/user.proposals)*100).toFixed(0) : 0;
            const crColor = cr>=50?'#16a34a':cr>=25?'#d97706':'#dc2626';
            const forgot = proposals.filter(p=>p.user===user.email && p.durum==='bekliyor').length;
            const forgotColor = forgot===0?'#16a34a':forgot<=2?'#d97706':'#dc2626';
            return `
            <tr style="border-bottom:1px solid var(--border)">
              <td style="padding:8px 6px; font-weight:600">
                ${user.email.split('@')[0]}
                <span style="display:block;font-size:.58rem;color:${scoreColor};font-weight:700">
                  ${activityScore===0?'⚪ İnaktif':activityScore<3?'🟡 Düşük':'🟢 Aktif'}
                </span>
              </td>
              <td style="padding:8px 6px; text-align:center">${user.logins||0}</td>
              <td style="padding:8px 6px; text-align:center; font-weight:700; color:var(--red)">${user.basketSessions||0}</td>
              <td style="padding:8px 6px; text-align:center">${user.proposals||0}</td>
              <td style="padding:8px 6px; text-align:center">${user.sales||0}</td>
              <td style="padding:8px 6px; text-align:center; font-weight:700; color:${crColor}">%${cr}</td>
              <td style="padding:8px 6px; text-align:center; font-weight:700; color:${forgotColor}" title="${forgot} bekliyor teklif">${forgot===0?'✓':forgot}</td>
              <td style="padding:8px 6px; text-align:center; font-size:.72rem; color:var(--text-3)">${peakHour}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
    <div style="font-size:.65rem; color:var(--text-3); margin-top:6px">🎯 Dön.=Teklif→Satış · 😴 Unk.=Bekliyor teklif adedi (0=mükemmel, kırmızı=takip gerekli)</div>
  `;
  el.innerHTML = html;
}
// ─── YARDIMCI: Zirve saat hesapla ───────────────────────────────
function _getPeakHour(times) {
  if(!times || !times.length) return '—';
  const counts = {};
  times.forEach(h => { counts[h] = (counts[h]||0)+1; });
  const peak = Object.entries(counts).sort((a,b)=>b[1]-a[1])[0];
  const h = parseInt(peak[0]);
  const hNext = (h + 1) % 24;   // bir sonraki saat
  const pad = n => (n < 10 ? '0' : '') + n;
  return `${pad(h)}:00 – ${pad(hNext)}:00`;
}

// ─── EŞ ZAMANLI OTURUM KONTROLÜ ────────────────────────────────
// ✅ Rev 8.3 — KRİTİK DÜZELTME (okuma/maliyet patlamasının asıl kaynağı):
// Eskiden her girişte YENİ bir doküman açılıyordu (ses_email_timestamp)
// ve kullanıcı "Çıkış" butonuna basmadan sekmeyi/tarayıcıyı kapatırsa
// (çoğu personel öyle yapar) o doküman SONSUZA KADAR kalıyordu — hiçbir
// temizlik yoktu. Aylar içinde `sessions` koleksiyonu yüzlerce/binlerce
// yetim kayda büyüyor, admin panelindeki sınırsız/filtresiz
// onSnapshot(collection(_db,'sessions')) dinleyicisi de HER sayfa
// yüklemesinde (hard-refresh dahil, önceden persistence de kapalıydı)
// bunların TAMAMINI server'dan yeniden okuyordu — 7.4K+/dk okuma
// patlamasının ana kaynağı buydu. Artık email başına TEK doküman var
// (doc id = email), üzerine yazılıyor (upsert). Koleksiyon boyutu artık
// en fazla personel sayısı kadar, otomatik büyümüyor.
async function _checkAndRegisterSession(email, rol) {
  if(!_db || rol==='admin') return; // Admin kısıtlanmaz
  try {
    const sessionRef = doc(_db,'sessions', email);
    // Bu login'e özel cihaz kimliği. Aynı email başka bir cihazda/sekmede
    // tekrar giriş yaparsa doküman üzerine yazılır ve deviceId değişir;
    // eski sekme bunu _startSessionListener() içinde fark edip kendini
    // otomatik kapatır (aşağıda).
    const oncekiId = localStorage.getItem('_aygun_device_id') || '';   // V12.3c: aynı cihaz mı? (yenileme engellenmesin)
    const deviceId = oncekiId || ('dev_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8));
    localStorage.setItem('_aygun_device_id', deviceId);

    const twoMinAgo = new Date(Date.now() - 360000).toISOString();   // V11.20: heartbeat 3 dk → eşik 6 dk
    // Aynı email için hâlâ aktif (son 2 dk içinde heartbeat atmış)
    // başka bir cihaz var mı?
    const existingSnap = await getDoc(sessionRef);
    if (existingSnap.exists()) {
      const s = existingSnap.data();
      // V12.3c: İKİNCİ GİRİŞ ENGELLENİR — hesap başka cihazda açıksa orası kapatılmadan yeni cihazdan açılamaz (şifre paylaşımına karşı).
      // Serbest kalma: oradan Çıkış yapılır · yönetici "çıkış yaptır" der (forceLogout) · ya da 6 dk hareketsizlik. Aynı cihaz/sekme yenilenmesi engellenmez.
      if (s.lastSeen > twoMinAgo && s.deviceId && s.deviceId !== oncekiId && s.forceLogout !== true) {
        const sn = new Date(s.lastSeen), saat = String(sn.getHours()).padStart(2, '0') + ':' + String(sn.getMinutes()).padStart(2, '0');
        localStorage.removeItem('_aygun_device_id');
        await ayAlert('🔒 Bu hesap başka bir cihazda açık.\n\nCihaz: ' + (s.device || 'Bilinmiyor') + '\nSon hareket: ' + saat + '\n\nGiriş yapabilmek için önce o cihazdan "Çıkış" yapın. Cihaza ulaşamıyorsanız yöneticiden oturumu kapattırın (ya da 6 dakika hareketsiz kalınca oturum kendiliğinden serbest kalır).');
        currentUser = null; localStorage.removeItem('aygun_user'); localStorage.removeItem('aygun_authmode');
        try { await signOut(_auth); } catch (_e) { /* yoksay */ }
        location.reload(); return;
      }
    }
    // Oturumu kaydet — tek doküman üzerine yazılır (yeni doküman AÇILMAZ)
    await setDoc(sessionRef, {
      email, rol, deviceId,
      lastSeen: new Date().toISOString(),
      device: navigator.userAgent.split('(')[1]?.split(')')[0]?.split(';')[0]?.trim() || 'Web',
      loginAt: new Date().toISOString(),
      forceLogout: false,
      appVersion: APP_BUILD_VERSION
    });
    // Heartbeat — her 60 sn'de güncelle (appVersion de tazelenir —
    // gece yarısı SW güncellemesi olsa da bir sonraki heartbeat'te
    // yeni sekme zaten yeni build'i yükleyeceği için burada ekstra
    // maliyet oluşturmaz, aynı yazmanın üstüne bindirilir)
    if(window._sessionHeartbeat) clearInterval(window._sessionHeartbeat);
    // V11.20: 60 sn → 3 dk ve arka plandayken yazma yok (cihaz başına günde ~1440 yazma → ~160)
    window._sessionHeartbeat = setInterval(()=>{
      if(!currentUser||!_db) { clearInterval(window._sessionHeartbeat); return; }
      if(document.hidden) return;
      setDoc(sessionRef,{lastSeen:new Date().toISOString(), appVersion: APP_BUILD_VERSION},{merge:true}).catch(()=>{});
    },180000);
  } catch(e) { console.warn('Session check failed:', e); }
}

// Sessions listener — admin tüm oturumları, personel kendi oturumunu dinler
window._fbSessions = {};
function _startSessionListener() {
  if(!_db) return;

  // Personel: kendi session belgesini (doc id = email) dinle —
  // forceLogout VE cihaz devralma (başka yerden giriş) kontrolü
  if(!isAdmin()) {
    const myEmail = currentUser?.Email;
    if(myEmail) {
      if(window._mySessionUnsub) window._mySessionUnsub();
      window._mySessionUnsub = onSnapshot(
        doc(_db, 'sessions', myEmail),
        (snap) => {
          if(!snap.exists()) {
            if(currentUser) ayAlert('⚠️ Oturumunuz sonlandırıldı. Lütfen tekrar giriş yapın.').then(() => logoutUser(true));
            return;
          }
          const s = snap.data();
          if(s.forceLogout === true) {
            if(currentUser) ayAlert('⚠️ Yönetici tarafından oturumunuz kapatıldı. Lütfen tekrar giriş yapın.').then(() => logoutUser(true));
            return;
          }
          // ✅ Rev 8.3: Aynı hesapla başka bir cihazdan/sekmeden giriş
          // yapılınca doküman üzerine yazılır ve deviceId değişir —
          // eski sekme burada bunu fark edip nazikçe çıkış yapar.
          const myDeviceId = localStorage.getItem('_aygun_device_id');
          if(currentUser && myDeviceId && s.deviceId && s.deviceId !== myDeviceId) {
            ayAlert('⚠️ Hesabınız başka bir cihazda açıldı. Bu oturum kapatılıyor; şifre ekranına döneceksiniz.').then(() => logoutUser(true));
          }
        },
        (err) => console.warn('Session listener:', err)
      );
    }
    return;
  }

  // Admin: tüm oturumları izle (Rev 8.3 sonrası en fazla personel
  // sayısı kadar doküman — önceden sınırsız büyüyordu)
  if(window._adminSessionsUnsub) { try { window._adminSessionsUnsub(); } catch(_e) {} }
  window._adminSessionsUnsub = onSnapshot(collection(_db,'sessions'), snap => {
    window._fbSessions    = {};
    window._activeSessions = {};
    snap.docs.forEach(d => {
      window._fbSessions[d.id]    = d.data();
      window._activeSessions[d.id] = d.data();
    });
    const adminOpen = document.getElementById('admin-modal')?.classList.contains('open');
    if(adminOpen && document.querySelector('.admin-tab.active')?.dataset?.tab === 'personel') {
      renderAdminUsers();
    }
  }, ()=>{});
}

// ─── ARŞİV PANEL ────────────────────────────────────────────────
function renderArchivedProposals() {
  const el = document.getElementById('admin-arsiv-list');
  if(!el) { return; }

  // Janitor butonu
  const lastRun = parseInt(localStorage.getItem(_JANITOR_KEY) || '0', 10);
  const daysSince = lastRun ? Math.round((Date.now()-lastRun)/86400000) : null;
  const janitorInfo = daysSince !== null
    ? `Son temizlik: ${daysSince} gün önce`
    : 'Henüz temizlik yapılmadı';
  const janitorBar = `<div style="display:flex;align-items:center;justify-content:space-between;`
    + `padding:10px 14px;background:var(--surface-2);border-bottom:1px solid var(--border);`
    + `font-size:.72rem;color:var(--text-2);">`
    + `<span>🧹 <strong>Arşiv Temizliği</strong> — ${janitorInfo} (30 gün+ silinir)</span>`
    + `<button onclick="adminRunJanitor()" style="background:#fee2e2;border:none;border-radius:6px;`
    + `padding:5px 12px;font-size:.70rem;color:#dc2626;cursor:pointer;font-family:inherit;font-weight:700;`
    + `transition:background .15s" onmouseover="this.style.background='#fecaca'" `
    + `onmouseout="this.style.background='#fee2e2'">Temizle</button></div>`;

  const archived = proposals
    .filter(p => !!p.archivedAt)
    .sort((a,b)=>new Date(b.archivedAt)-new Date(a.archivedAt));

  if(!archived.length) {
    el.innerHTML = janitorBar + '<div class="admin-empty">📦 Arşiv boş<br><span style="font-size:.72rem;color:var(--text-3)">İptal, satışa dönen ve süresi dolan teklifler burada listelenir</span></div>';
    return;
  }
  const statusLabel = {bekliyor:'⏳',satisDondu:'✅',iptal:'✕',sureDoldu:'⌛'};
  el.innerHTML = janitorBar + archived.map(p => {
    const iptalNeden = p.iptalNedeni ? `<div style="font-size:.62rem;color:#dc2626;margin-top:2px">↳ ${p.iptalNedeni}</div>` : '';
    const snapshotTag = p.finalSnapshot ? `<span style="font-size:.60rem;background:#dcfce7;color:#15803d;padding:1px 5px;border-radius:3px;font-weight:600">📸 Snapshot</span>` : '';
    return `<div style="display:flex;align-items:flex-start;gap:10px;padding:9px 12px;border-bottom:1px solid var(--border);font-size:.76rem;">
      <span style="font-size:1rem;margin-top:1px">${statusLabel[p.durum]||'📄'}</span>
      <div style="flex:1">
        <div style="font-weight:700;display:flex;gap:6px;align-items:center">${p.custName||'—'} ${snapshotTag}</div>
        <div style="font-size:.65rem;color:var(--text-3)">${p.user?.split('@')[0]||'—'} · ${fmtDate(p.archivedAt)}</div>
        ${iptalNeden}
      </div>
      <div style="font-family:'DM Mono',monospace;font-size:.73rem;color:var(--text-2)">${p.urunler?.length||0} ürün</div>
      <button onclick="deleteProp('${p.id}')" style="background:#fee2e2;border:none;border-radius:6px;padding:4px 8px;font-size:.65rem;color:#dc2626;cursor:pointer;font-family:inherit;font-weight:700">Sil</button>
    </div>`;
  }).join('');
}

// İndirim Kullanım Raporu — admin özet panelinde
function _renderIndirimOzet() {
  const el = document.getElementById('admin-indirim-ozet');
  if (!el) return;

  // Sadece personelin ek pazarlık indirimi (ekIndirim) — kampanya/satır hariç
  const pazarlikliTeklifler = proposals.filter(p => Number(p.ekIndirim || 0) > 0);

  const perUser = {};
  pazarlikliTeklifler.forEach(p => {
    const u = p.user || '-';
    if (!perUser[u]) perUser[u] = { teklifSayisi: 0, toplamPazarlik: 0 };
    perUser[u].teklifSayisi++;
    perUser[u].toplamPazarlik += Number(p.ekIndirim || 0);
  });

  const artisliTeklifler = proposals.filter(p => Number(p.ekIndirim || 0) < 0);   // V11.81: anlaşılan tutarı standardın üstünde olan
  const artisliSayi = artisliTeklifler.length, artisToplam = artisliTeklifler.reduce((a, p) => a - Number(p.ekIndirim || 0), 0);
  const toplam         = proposals.length;
  const pazarlikliSayi = pazarlikliTeklifler.length;
  const pazarlikOrani  = toplam > 0 ? ((pazarlikliSayi / toplam) * 100).toFixed(0) : 0;
  Object.keys(perUser).forEach(em => { if(!_aktifMi(em)) delete perUser[em]; });   // V11.21
  const sorted         = Object.entries(perUser).sort((a, b) => b[1].toplamPazarlik - a[1].toplamPazarlik);

  el.innerHTML = '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px">'
    + '<div style="flex:1;min-width:100px;background:#fef3c7;border-radius:8px;padding:8px 10px;text-align:center">'
    +   '<div style="font-size:1.2rem;font-weight:800;color:#92400e">' + pazarlikOrani + '%</div>'
    +   '<div style="font-size:.62rem;color:#92400e">teklifte pazarlık</div>'
    + '</div>'
    + '<div style="flex:1;min-width:100px;background:#fef2f2;border-radius:8px;padding:8px 10px;text-align:center">'
    +   '<div style="font-size:1.2rem;font-weight:800;color:#dc2626">' + pazarlikliSayi + '</div>'
    +   '<div style="font-size:.62rem;color:#dc2626">pazarlıklı teklif</div>'
    + '</div>'
    + '<div style="flex:1;min-width:100px;background:#f0fdf4;border-radius:8px;padding:8px 10px;text-align:center">'
    +   '<div style="font-size:1.2rem;font-weight:800;color:#16a34a">' + (toplam - pazarlikliSayi) + '</div>'
    +   '<div style="font-size:.62rem;color:#16a34a">pazarlıksız teklif</div>'
    + '</div>'
    + '</div>'
    + '<div style="font-size:.65rem;color:var(--text-3);margin-bottom:8px;text-align:center">💰 Sadece personelin ek pazarlık indirimi (kampanya/satır indirimleri hariç)</div>'
    + (artisliSayi ? '<div style="font-size:.68rem;color:#b45309;margin-bottom:8px;text-align:center">📈 Fiyat artışlı teklif: <b>' + artisliSayi + '</b> · toplam +' + fmt(artisToplam) + '</div>' : '')
    + (sorted.length
        ? sorted.map(([email, s]) =>
            '<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--border);font-size:.74rem">'
            + '<span style="font-weight:700;flex:1">' + email.split('@')[0] + '</span>'
            + '<span style="color:#92400e;font-size:.68rem">' + s.teklifSayisi + ' teklif · ' + fmt(s.toplamPazarlik) + ' pazarlık</span>'
            + '</div>'
          ).join('')
        : '<div style="font-size:.72rem;color:var(--text-3);text-align:center;padding:8px">Henüz pazarlık verisi yok</div>'
      );
}

function renderAdminUsers() {
  const us = {};

  // 1. Proposals ve sales'dan kullanıcı verisi
  proposals.forEach(p => {
    const u = p.user||'-'; if(!u||u==='-') return;
    if(!us[u]) us[u] = { proposals:0, sales:0, lastSeen:'', logins:0, magazaTipi:'?' };
    us[u].proposals++;
    const d = _tarih(p.ts);
    if(d > us[u].lastSeen) us[u].lastSeen = d;
  });
  sales.forEach(s => {
    const u = s.user||'-'; if(!u||u==='-') return;
    if(!us[u]) us[u] = { proposals:0, sales:0, lastSeen:'', logins:0, magazaTipi:'?' };
    us[u].sales++;
    const d = s.ts ? s.ts.split('T')[0] : '';
    if(d > us[u].lastSeen) us[u].lastSeen = d;
  });

  // 2. Firebase analytics — logins + magazaTipi
  if(window._fbAnalytics) {
    Object.values(window._fbAnalytics).forEach(rec => {
      const email = rec.email;
      if(!email) return;
      if(!us[email]) us[email] = { proposals:0, sales:0, lastSeen:'', logins:0, magazaTipi:'?' };
      us[email].logins += (rec.logins||0);
      if(rec.magazaTipi) us[email].magazaTipi = rec.magazaTipi;
      if(rec.date && rec.date > us[email].lastSeen) us[email].lastSeen = rec.date;
    });
  }

  // 3. localStorage analytics (bu cihaz fallback)
  const analData = JSON.parse(localStorage.getItem('analytics_local')||'{}');
  Object.entries(analData).forEach(([date,byUser]) => {
    Object.entries(byUser).forEach(([email,rec]) => {
      if(!us[email]) us[email] = { proposals:0, sales:0, lastSeen:'', logins:0, magazaTipi:'?' };
      us[email].logins += rec.logins||0;
      if(date > us[email].lastSeen) us[email].lastSeen = date;
    });
  });

  // 4. Aktif session'lardan online durumu
  const activeSessions = window._activeSessions || {};

  Object.keys(us).forEach(em => { if(!_aktifMi(em)) delete us[em]; });   // V11.21
  const su = Object.entries(us).sort((a,b) => (b[1].proposals+b[1].sales) - (a[1].proposals+a[1].sales));
  const el = document.getElementById('admin-user-list');
  if(!el) return;
  if(!su.length) {
    el.innerHTML = '<div class="admin-empty">Henüz kullanıcı verisi yok</div>';
    return;
  }

  const today = new Date().toISOString().split('T')[0];

  el.innerHTML = su.map(([email, s]) => {
    const ini = email.split('@')[0].slice(0,2).toUpperCase();
    const name = email.split('@')[0];
    const pending = proposals.filter(p => p.user===email && p.durum==='bekliyor').length;
    const userCR = s.proposals > 0 ? Math.round((s.sales/s.proposals)*100) : null;
    const crBadgeColor = userCR === null ? '' : userCR >= 50 ? '#16a34a' : userCR >= 25 ? '#d97706' : '#dc2626';
    const crBadgeBg = userCR === null ? '' : userCR >= 50 ? '#dcfce7' : userCR >= 25 ? '#fef3c7' : '#fef2f2';
    const isOnline = Object.values(activeSessions).some(sess => sess.email === email);
    const isToday  = s.lastSeen === today;
    const mySession = Object.values(activeSessions).find(sess => sess.email === email);
    // ✅ Rev 8.3 — bu kullanıcı şu an açıksa ve eski bir app.js build'i
    // çalıştırıyorsa (sessions dokümanındaki appVersion, mevcut
    // APP_BUILD_VERSION ile eşleşmiyorsa) burada görünür hale gelir —
    // artık "hard-refresh gerekiyor mu?" sorusunu tahmin etmenize gerek yok.
    // ✅ Rev 8.4 düzeltmesi: appVersion alanı HİÇ YOKSA (bu doküman
    // rev84 öncesi bir login ile açıldıysa — heartbeat sadece
    // {lastSeen} merge ettiği için appVersion'ı asla yazmaz) bu durum
    // bizzat en net "eski kod çalışıyor" sinyalidir. Önceki halde
    // `mySession?.appVersion &&` ön-koşulu bu durumu (alan undefined
    // olduğu için) yanlışlıkla GİZLİYORDU — rozet hiç çıkmıyordu.
    const staleBuild = isOnline && !!mySession && mySession.appVersion !== APP_BUILD_VERSION;
    const mtBadge  = s.magazaTipi && s.magazaTipi !== '?'
      ? `<span style="font-size:.58rem;background:#eff6ff;color:#1d4ed8;border-radius:4px;padding:1px 5px;font-weight:700">${s.magazaTipi === 'AVM' ? '🏬 AVM' : '🏪 Çarşı'}</span>` : '';
    const onlineDot = isOnline
      ? '<span title="Şu an aktif" style="width:7px;height:7px;background:#16a34a;border-radius:50%;display:inline-block;margin-right:3px;vertical-align:middle"></span>'
      : '';

    return `<div class="user-row" style="border-left:3px solid ${isOnline?'#16a34a':isToday?'#f59e0b':'var(--border)'}">
      <div class="user-avatar" style="background:${isOnline?'#dcfce7;color:#15803d':isToday?'#fef3c7;color:#92400e':'var(--surface-2);color:var(--text-2)'}">${ini}</div>
      <div class="user-info" style="flex:1">
        <div class="user-email" style="display:flex;align-items:center;gap:4px;flex-wrap:wrap">
          ${onlineDot}<strong>${name}</strong>${mtBadge}
        </div>
        <div class="user-meta">Son görülme: ${s.lastSeen||'—'}</div>
      </div>
      <div class="user-badges" style="display:flex;align-items:center;gap:4px;flex-wrap:wrap">
        ${s.logins ? `<span class="badge badge-green" title="Toplam Giriş">${s.logins}G</span>` : ''}
        <span class="badge badge-blue"   title="Teklif">${s.proposals}T</span>
        <span class="badge badge-orange" title="Satış">${s.sales}S</span>
        ${userCR !== null ? `<span class="badge" style="background:${crBadgeBg};color:${crBadgeColor};font-weight:800" title="Teklif→Satış Dönüşüm Oranı">🎯%${userCR}</span>` : ''}
        ${pending ? `<span class="badge" style="background:#fef3c7;color:#92400e" title="${pending} açık bekliyor teklif">${pending}⏳</span>` : ''}
        ${staleBuild ? `<span class="badge" style="background:#fef2f2;color:#dc2626;font-weight:800" title="Bu cihaz eski bir sürüm çalıştırıyor (${mySession.appVersion || 'rev84 öncesi / bilinmiyor'}) — hard-refresh gerekiyor">⚠️ Eski sürüm</span>` : ''}
        <button onclick="adminForceLogout('${email}')"
          style="padding:3px 8px;font-size:.60rem;font-weight:700;border:1px solid #fecaca;border-radius:5px;
                 background:#fff5f5;color:#dc2626;cursor:pointer;font-family:inherit;white-space:nowrap"
          title="Oturumu kapat">
          ⏏ Çıkar
        </button>
      </div>
    </div>`;
  }).join('');
}

// ✅ Rev 8.7 — Toplu güncelleme: şu an çevrimiçi VE eski build çalıştıran
// TÜM oturumları tek tıkla zorla çıkışa uğratır (bkz. logoutUser'daki
// silent=true → location.reload() düzeltmesi). Bu, "personeli eski
// sürümden nasıl kurtarırım" sorusunun asıl pratik cevabıdır — rozet
// sadece kimin eski olduğunu gösterir, bu buton onları fiilen günceller.
async function adminForceLogoutAllStale() {
  if(!isAdmin()) return;
  try {
    // ✅ Rev 8.9 düzeltmesi: doküman YOLU için data() içindeki 'email'
    // alanına güvenmek yerine, koleksiyondaki GERÇEK doküman ID'sini
    // (Object.entries anahtarı) kullanıyoruz. Rev 8.3 öncesinden kalma
    // bazı eski/bozuk kayıtlarda 'email' alanı boş olabiliyordu — bu da
    // doc(_db,'sessions', undefined) çağrısında Firestore SDK'nın
    // "Cannot read properties of undefined (reading 'indexOf')"
    // hatasıyla patlamasına sebep oluyordu. Doküman ID'si ise her zaman
    // vardır (aksi halde zaten listede olamaz).
    const entries = Object.entries(window._fbSessions || {})
      .filter(([id, s]) => s && s.appVersion !== APP_BUILD_VERSION);
    if(entries.length === 0) {
      await ayAlert('✅ Şu an çevrimiçi kimse eski sürüm çalıştırmıyor.');
      return;
    }
    const names = entries.map(([id, s]) => (s.email || id || '?').split('@')[0]).join(', ');
    if(!(await ayConfirm(entries.length + ' kişi eski sürümde görünüyor: ' + names + '\nHepsi zorla çıkış yapıp sayfaları otomatik yenilenecek. Devam edilsin mi?'))) return;
    let ok = 0, failed = 0;
    for(const [id, s] of entries) {
      try {
        if(s && s.email) {
          // Normal (Rev 8.3+) kayıt: forceLogout bayrağını koy — canlı
          // sekme bunu yakalayıp kendini gerçekten reload edecek
          // (bkz. _startSessionListener + logoutUser(silent)).
          await updateDoc(doc(_db,'sessions', id), { forceLogout: true, forceLogoutAt: serverTimestamp() });
          setTimeout(async () => { try { await deleteDoc(doc(_db,'sessions', id)); } catch (e) { /* yoksay */ } }, 5000);
        } else {
          // 'email' alanı olmayan bozuk/yetim eski kayıt — kimseye
          // bildirim gitmez (zaten kimse dinlemiyor), doğrudan temizle.
          await deleteDoc(doc(_db,'sessions', id));
        }
        ok++;
      } catch(e) { console.warn('adminForceLogoutAllStale — ' + id + ':', e); failed++; }
    }
    haptic(22);
    showToast('🔄 ' + ok + ' cihaz güncellemeye zorlandı' + (failed ? ' (' + failed + ' başarısız)' : '') + '.', failed ? 'warning' : 'success');
    renderAdminUsers();
  } catch(e) { console.warn('adminForceLogoutAllStale:', e); await ayAlert('İşlem başarısız: ' + e.message); }
}

// Admin'in başka kullanıcının oturumunu kapatması
async function adminForceLogout(targetEmail) {
  if(!isAdmin()) return;
  if(!(await ayConfirm(targetEmail.split('@')[0] + ' kullanıcısının oturumu kapatılsın mı?'))) return;
  try {
    const sesSnap = await getDocs(
      query(collection(_db, 'sessions'), where('email', '==', targetEmail))
    );
    if(sesSnap.empty) {
      return;   // V11.55: "aktif oturumu yok" bildirimi kaldırıldı (gereksiz ve ekranda takılıyordu)
    }
    // forceLogout flag'ini true yap — personelin cihazına anlık bildirim gider
    for(const d of sesSnap.docs) {
      await updateDoc(doc(_db,'sessions',d.id), { forceLogout: true, forceLogoutAt: serverTimestamp() });
      const _id = d.id;
      setTimeout(async () => { try { await deleteDoc(doc(_db,'sessions',_id)); } catch (e) { /* yoksay */ } }, 5000);
    }
    haptic(22);
    const _ct = document.getElementById('change-toast');
    if(_ct) { _ct.textContent = '✅ ' + targetEmail.split('@')[0] + ' oturumu kapatılıyor…'; _ct.classList.add('show'); setTimeout(()=>_ct.classList.remove('show'),2800); }
    renderAdminUsers();
  } catch(e) { console.warn('adminForceLogout:', e); await ayAlert('Oturum kapatılamadı: ' + e.message); }
}

function renderAdminProducts() {
  const pm={};
  // 1. Firebase analytics — tüm kullanıcılar (en güvenilir)
  if(window._fbAnalytics) {
    Object.values(window._fbAnalytics).forEach(rec => {
      Object.entries(rec.products||{}).forEach(([p,c]) => pm[p]=(pm[p]||0)+Number(c));
    });
  }
  // 2. localStorage analytics (bu cihaz — Firebase yoksa fallback)
  const localData=JSON.parse(localStorage.getItem('analytics_local')||'{}');
  Object.values(localData).forEach(byUser=>Object.values(byUser).forEach(rec=>
    Object.entries(rec.products||{}).forEach(([p,c])=>{ if(!pm[p]) pm[p]=(pm[p]||0)+c; })
  ));
  // 3. Firestore proposals — gerçek kullanım verisi
  proposals.forEach(prop=>(prop.urunler||[]).forEach(u=>{ if(u.urun) pm[u.urun]=(pm[u.urun]||0)+1; }));
  // 4. Firestore sales
  sales.forEach(s=>(s.urunler||[]).forEach(u=>{ if(u.urun) pm[u.urun]=(pm[u.urun]||0)+2; })); // satış daha değerli
  const tp=Object.entries(pm).sort((a,b)=>b[1]-a[1]).slice(0,15);
  const mx=tp.length?tp[0][1]:1;
  const el=document.getElementById('admin-product-list');
  if(!el) return;
  el.innerHTML=tp.map(([p,c],i)=>
    `<div class="product-row" style="gap:6px">
      <span class="product-rank">${i+1}</span>
      <div class="product-bar-wrap">
        <div class="product-bar-name">${p}</div>
        <div class="product-bar-track"><div class="product-bar-fill" style="width:${Math.round(c/mx*100)}%"></div></div>
      </div>
      <span class="product-bar-count">${c}x</span>
      <button onclick="adminHizliDuzenle('${p.replace(/'/g,"\\'")}')"
        style="flex-shrink:0;padding:3px 7px;font-size:.58rem;font-weight:700;border:1px solid #cbd5e1;border-radius:5px;background:#f8fafc;color:#475569;cursor:pointer;font-family:inherit;white-space:nowrap">
        ✏️ Düzenle
      </button>
    </div>`
  ).join('')||'<div class="admin-empty">Veri yok</div>';
}

// ─── ADMIN HIZLI DÜZENLE — Fiyat Override + Sipariş Notu ──────────
window.adminHizliDuzenle = async function(urunAdi) {
  if(!isAdmin()) return;
  // Ürünü allProducts'tan bul
  const urun = (window._cachedUrunler || allProducts).find(p => {
    const k = Object.keys(p).find(kk => (kk||'').toLowerCase() === 'urun');
    return k && p[k] === urunAdi;
  });
  const eskiFiyat = urun ? (urun.Nakit || urun.nakit || '—') : '—';

  const sebepVeFiyat = await ayPrompt(
    `"${urunAdi}" için yeni nakit fiyat ve not girin:\nMevcut Nakit: ${eskiFiyat} ${_tlSym()}\n\nFormat: YENİFİYAT | NOT (örn: 12500 | Kampanya indirimi)`,
    '',
    ''
  );
  if (!sebepVeFiyat || !sebepVeFiyat.trim()) return;

  const parcalar = sebepVeFiyat.split('|');
  const yeniFiyat = parcalar[0]?.trim();
  const not = parcalar[1]?.trim() || 'Manuel güncelleme';

  if (!yeniFiyat || isNaN(Number(yeniFiyat.replace(/\D/g,'')))) {
    await ayAlert('Geçersiz fiyat formatı. Örnek: 12500 | Kampanya indirimi');
    return;
  }

  // Sipariş notuna otomatik olarak yaz
  const manuelNot = `⚠️ MANUEL MÜDAHALE: ${urunAdi} | ${eskiFiyat} ${_tlSym()} → ${Number(yeniFiyat.replace(/\D/g,'')).toLocaleString('tr-TR')} ${_tlSym()} (Not: ${not})`;
  const yeniKayit = {
    id: uid(),
    ts: new Date().toISOString(),
    urun: urunAdi,
    not: manuelNot,
    user: currentUser?.Email || '-',
    durum: 'bekliyor',
    son: new Date().toISOString()
  };
  try {
    await setDoc(doc(_db, 'siparis', yeniKayit.id), yeniKayit);
  } catch(e) {
    const ls = JSON.parse(localStorage.getItem('aygun_siparis')||'[]');
    ls.unshift(yeniKayit);
    localStorage.setItem('aygun_siparis', JSON.stringify(ls));
    if(!window._siparisData) window._siparisData = [];
    window._siparisData.unshift(yeniKayit);
  }

  renderSiparisPanel();
  updateSiparisBadge();

  // EventBus reaktif tetikleme + funnel yenile
  EventBus.emit(EV.FUNNEL_RECALC);
  EventBus.emit(EV.CART_UPDATED, { source: 'adminHizliDuzenle' });
  // Grafikleri otomatik yenile
  if (typeof loadFunnelAnaliz === 'function') {
    setTimeout(() => loadFunnelAnaliz(90, true), 300);
  }

  showToast(`✅ Manuel müdahale kaydedildi: ${urunAdi}`);
  haptic && haptic(20);
};
// ─── TÜM CANLI SEPETLERİ TEMİZLE (ADMİN) ────────────────────────
async function clearAllLiveBaskets() {
  if (!isAdmin()) return;
  
  // ayDanger veya confirm kontrolü
  const onay = typeof ayDanger === 'function' 
    ? await ayDanger('Tüm kullanıcıların canlı sepetleri silinsin mi?')
    : confirm('Tüm kullanıcıların canlı sepetleri silinsin mi?');
    
  if (!onay) return;
  
  if (typeof haptic === 'function') haptic(30);

  try {
    const querySnapshot = await getDocs(collection(_db, 'live_baskets'));
    const deletePromises = querySnapshot.docs.map(d => deleteDoc(d.ref));
    await Promise.all(deletePromises);
    
    // Yerel sepeti de sıfırla
    basket = []; 
    discountAmount = 0;
    localStorage.setItem('aygun_basket', JSON.stringify(basket));
    
    if (typeof updateCartUI === 'function') updateCartUI();
    if (typeof renderSepetDetay === 'function') renderSepetDetay();
    
    console.log("Tüm canlı sepetler başarıyla silindi.");
  } catch (e) { 
    console.error('Tüm canlı sepetler silinemedi:', e); 
    if (typeof ayAlert === 'function') ayAlert('Silme hatası!'); 
  }
}

// ─── KULLANICI TEKLİFLERİNİ TEMİZLE (ADMİN) ──────────────────────────
async function clearUserProps(userEmail) {
  // ✅ YETKİ KONTROLÜ: Sadece admin silebilir
  if (!isAdmin()) {
    console.warn('Yetkisiz erişim: clearUserProps sadece admin tarafından kullanılabilir.');
    if (typeof ayAlert === 'function') await ayAlert('Bu işlem için admin yetkisi gerekir.');
    return;
  }
  
  if (!userEmail) {
    console.warn('clearUserProps: userEmail parametresi gerekli');
    return;
  }
  
  try {
    const q = query(collection(_db, 'proposals'), where('user', '==', userEmail));
    const snap = await getDocs(q);
    
    if (snap.empty) {
      console.log(`${userEmail} için silinecek teklif bulunamadı.`);
      if (typeof ayAlert === 'function') await ayAlert(`${userEmail.split('@')[0]} kullanıcısının teklifi yok.`);
      return;
    }
    
    const sils = snap.docs.map(d => deleteDoc(d.ref));
    await Promise.all(sils);
    console.log(`${userEmail} için ${snap.size} teklif silindi.`);
    
    // Yerel proposals dizisini de güncelle
    const remainingProps = proposals.filter(p => p.user !== userEmail);
    proposals.length = 0;
    proposals.push(...remainingProps);
    localStorage.setItem('aygun_proposals', JSON.stringify(proposals));
    
    if (typeof renderSepetDetay === 'function') renderSepetDetay();
    if (typeof updateProposalBadge === 'function') updateProposalBadge();
    
  } catch (e) { 
    console.error("Teklif silme hatası:", e); 
    if (typeof ayAlert === 'function') await ayAlert('Silme işlemi sırasında hata oluştu: ' + e.message);
  }
}
async function clearAllPendingProps() {
  if(!isAdmin()) return;
  const pending = proposals.filter(p=>p.durum==='bekliyor'||p.durum==='sureDoldu');
  if(!pending.length) { await ayAlert('Bekleyen teklif yok'); return; }
  if(!(await ayDanger(pending.length+' bekleyen teklif silinsin mi?'))) return;
  haptic(30);
  pending.forEach(async p=>{
    const idx=proposals.findIndex(pr=>pr.id===p.id);
    if(idx>-1) proposals.splice(idx,1);
    try { await deleteDoc(doc(_db,'proposals',p.id)); } catch (e) { /* yoksay */ }
  });
  localStorage.setItem('aygun_proposals', JSON.stringify(proposals));
  renderSepetDetay();
  updateProposalBadge();
}

async function clearUserBasket(email) {
  if(!isAdmin()) return;
  if(!(await ayDanger(email.split('@')[0] + ' kullanıcısının sepeti boşaltılsın mı?'))) return;
  haptic(20);
  try {
    const basketRef = doc(_db, 'live_baskets', email);
    // Silmek yerine boş sepet yaz + cleared bayrağı — kullanıcının cihazı bu bayrağı görünce localStorage'ı da temizler
    await setDoc(basketRef, {
      items: [],
      cleared: true,
      clearedAt: new Date().toISOString(),
      clearedBy: currentUser?.Email || 'admin',
      ts: new Date(),
    });
    renderSepetDetay();
    showToast('✅ ' + email.split('@')[0] + ' sepeti temizlendi', 'success');
  } catch(e) { ayAlert('Hata: ' + e.message); console.error(e); }
}

function renderUyuyanStok(urunler) {
  urunler = urunler || window._cachedUrunler || allProducts || [];
  if(!Array.isArray(urunler) || !urunler.length) {
    const el2 = document.getElementById('admin-uyuyan-stok');
    if(el2) el2.innerHTML='<div class="admin-empty">Ürün listesi yükleniyor...</div>';
    return;
  }
  const el = document.getElementById('admin-uyuyan-stok');
  if(!el) return;
  // Analytics + proposals + sales'tan sepete giren ürünler
  const data=JSON.parse(localStorage.getItem('analytics_local')||'{}');
  const eklenen = new Set();
  Object.values(data).forEach(byUser=>Object.values(byUser).forEach(rec=>Object.keys(rec.products||{}).forEach(p=>eklenen.add(p))));
  proposals.forEach(p=>(p.urunler||[]).forEach(u=>{ if(u.urun) eklenen.add(u.urun); }));
  sales.forEach(s=>(s.urunler||[]).forEach(u=>{ if(u.urun) eklenen.add(u.urun); }));

  const uyuyan = urunler.filter(r=>{
    const stok = _getStok(r);
    const ad = _getUrunAdi(r);
    return stok > 0 && !eklenen.has(ad);
  });
  if(!uyuyan.length){ el.innerHTML='<div class="stok-ok">✅ Uyuyan stok yok</div>'; return; }
  el.innerHTML = uyuyan.slice(0,20).map(r=>{
    const ad = _getUrunAdi(r);
    const stok = _getStok(r);
    return `<div class="stok-alert"><span class="stok-dot" style="background:#a78bfa"></span><span class="stok-urun">${ad}</span><span class="stok-badge sk" style="background:#f3e8ff;color:#7c3aed">${stok} adet</span></div>`;
  }).join('');
}

async function resetProductStats() {
  if(!(await ayConfirm('Ürün popülerlik verileri sıfırlansın mı?'))) return;
  const data=JSON.parse(localStorage.getItem('analytics_local')||'{}');
  Object.values(data).forEach(byUser=>Object.values(byUser).forEach(rec=>rec.products={}));
  localStorage.setItem('analytics_local', JSON.stringify(data));
  renderAdminProducts();
  haptic(30);
}

// ─── EXCEL'E AKTAR (Sepet) ────────────────────────────────────
async function exportBasketToExcel() {
  if(!basket.length) { ayAlert('Sepet boş!'); return; }
  haptic(18);
  const _mv = await _excelMusteriSor(); if (!_mv) return;
  const _mRows = _excelMusteriSatirlari(_mv, '');
  const t = basketTotals();
  const disc = discountAmount > 0
    ? (discountType==='PERCENT' ? '%'+discountAmount : fmt(discountAmount)+' TL')
    : '-';

  // CSV içeriği oluştur
  const totalItemDiscCSV = basket.reduce((s,i)=>s+(i.itemDisc||0),0);
  if(isAdmin()) {
    // Admin CSV: Liste Fiyatı + Satır İnd. + Net Fiyat
    const rows = [
      ['Ürün', 'Stok', 'Açıklama', 'Liste ('+_tlSym()+')', 'Satır İnd. ('+_tlSym()+')', 'Net ('+_tlSym()+')', 'Kod']
    ];
    basket.forEach(item => {
      const itemDisc = item.itemDisc || 0;
      rows.push([
        item.urun, item.stok, item.aciklama||'-',
        item.nakit, itemDisc||0,
        Math.max(0, item.nakit - itemDisc), item.kod||''
      ]);
    });
    if(totalItemDiscCSV > 0) {
      rows.push(['Satır İnd. Toplamı', '', '', t.nakit, -totalItemDiscCSV, (t.nakit-totalItemDiscCSV).toFixed(2), '']);
    }
    const baseAfterItem = t.nakit - totalItemDiscCSV;
    if(discountAmount > 0) {
      const getD = v => discountType==='TRY' ? discountAmount : v*discountAmount/100;
      rows.push(['Alt İndirim ('+disc+')', '', '', baseAfterItem, -getD(baseAfterItem).toFixed(2), (baseAfterItem-getD(baseAfterItem)).toFixed(2), '']);
    }
    const nakitFinalCSV = baseAfterItem - (discountType==='TRY'?discountAmount:baseAfterItem*discountAmount/100);
    rows.push(['NET TOPLAM', '', '', t.nakit, -(t.nakit-Math.max(0,nakitFinalCSV)).toFixed(2), Math.max(0,nakitFinalCSV).toFixed(2), '']);
    const BOM2 = '\uFEFF';
    const csv2 = BOM2 + _mRows.concat(rows).map(r =>
      r.map(v => {
        const s = String(v ?? '').replace(/"/g, '""');
        return /[,;"\n]/.test(s) ? `"${s}"` : s;
      }).join(';')
    ).join('\r\n');
    const blob2 = new Blob([csv2], { type: 'text/csv;charset=utf-8;' });
    const url2  = URL.createObjectURL(blob2);
    const a2    = document.createElement('a');
    a2.href     = url2;
    a2.download = 'aygun-admin-teklif-' + new Date().toLocaleDateString('tr-TR').replace(/\./g,'-') + '.csv';
    document.body.appendChild(a2); a2.click(); document.body.removeChild(a2); URL.revokeObjectURL(url2);
    return;
  }

  const rows = [
    ['Ürün', 'Stok', 'Açıklama', 'D.Kart ('+_tlSym()+')', '4T AWM ('+_tlSym()+')', 'Tek Çekim ('+_tlSym()+')', 'Nakit ('+_tlSym()+')', 'Kod']
  ];
  basket.forEach(item => {
    rows.push([
      item.urun, item.stok, item.aciklama,
      item.dk, item.awm, item.tek, item.nakit, item.kod||''
    ]);
  });
  // İndirim satırı
  if(discountAmount > 0) {
    const getD = v => discountType==='TRY' ? discountAmount : v*discountAmount/100;
    rows.push(['İNDİRİM ('+disc+')', '', '',
      -getD(t.dk).toFixed(2), -getD(t.awm).toFixed(2),
      -getD(t.tek).toFixed(2), -getD(t.nakit).toFixed(2), '']);
  }
  // Toplam satırı
  rows.push(['NET TOPLAM', '', '',
    (t.dk-( discountType==='TRY'?discountAmount:t.dk*discountAmount/100 )).toFixed(2),
    (t.awm-(discountType==='TRY'?discountAmount:t.awm*discountAmount/100)).toFixed(2),
    (t.tek-(discountType==='TRY'?discountAmount:t.tek*discountAmount/100)).toFixed(2),
    (t.nakit-(discountType==='TRY'?discountAmount:t.nakit*discountAmount/100)).toFixed(2),
    '']);

  // BOM + CSV oluştur (Excel Türkçe karakter uyumlu)
  const BOM = '﻿';
  const csv = BOM + _mRows.concat(rows).map(r =>
    r.map(v => {
      const s = String(v ?? '').replace(/"/g, '""');
      return /[,;"\n]/.test(s) ? `"${s}"` : s;
    }).join(';')   // Türkiye Excel ayarı: noktalı virgül
  ).join('\r\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = 'aygun-teklif-' + new Date().toLocaleDateString('tr-TR').replace(/\./g,'-') + '.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ─── TEKLİF DÜZENLEME MODAL (Admin) ──────────────────────────

// ─── TEKLİF → SEPETE EKLE (tüm kullanıcılar) ────────────────────
async function teklifSepeteEkle(propId, pObj) {   // V11.83: pObj verilirse (satış revize) teklif yerine o nesne kullanılır
  const p = pObj || proposals.find(pr => pr.id === propId);
  if (!p) return false;

  if (basket.length > 0) {
    const onay = await ayDanger('Mevcut sepet temizlenip teklifin ürünleri eklenecek. Devam edilsin mi?');
    if (!onay) return false;
    _doClearBasket();
  }

  const degisimler = [];
  const yeniUrunler = [];

  // allProducts için anahtar çözümleyici (her seferinde yeniden hesaplama yerine bir kez)
  const _keys0  = allProducts.length ? Object.keys(allProducts[0]) : [];
  const _urunKey = _keys0.find(k => norm(k) === 'urun')    || '';
  const _kodKey  = _keys0.find(k => norm(k) === 'kod')     || 'Kod';
  const _kartKey = _keys0.find(k => k.includes('Kart'))    || '';
  const _cekKey  = _keys0.find(k => k.includes('ekim'))    || '';
  const _descKey = _keys0.find(k => norm(k) === 'aciklama')|| '';
  const _gamKey  = _keys0.find(k => norm(k).includes('gam')) || '';

  (p.urunler || []).forEach(tu => {
    // Önce Kod ile eşleştir (daha güvenilir), sonra ürün adıyla
    const guncel = allProducts.find(ap => {
      const apKod  = String(ap[_kodKey]  || '').trim().toLowerCase();
      const apUrun = String(ap[_urunKey] || '').trim().toLowerCase();
      const tuKod  = String(tu.kod       || '').trim().toLowerCase();
      const tuUrun = String(tu.urun      || '').trim().toLowerCase();
      return (tuKod && apKod === tuKod) || apUrun === tuUrun;
    });

    let nakit    = tu.nakit    || 0;
    let dk       = tu.dk       || nakit;
    let awm      = tu.awm      || nakit;
    let tek      = tu.tek      || nakit;
    let aciklama = tu.aciklama || '-';
    let stok     = tu.stok     || 0;
    let kod      = tu.kod      || '';
    let gam      = tu.gam      || '';
    let degisti  = false;

    if (guncel) {
      const yNakit = parseFloat(guncel.Nakit)          || nakit;
      const yDk    = parseFloat(guncel[_kartKey])       || dk;
      const yAwm   = parseFloat(guncel['4T AWM'])       || awm;
      const yTek   = parseFloat(guncel[_cekKey])        || tek;
      const yAc    = (guncel[_descKey] !== undefined && guncel[_descKey] !== null)
                     ? String(guncel[_descKey]) : aciklama;
      const yStok  = (guncel.Stok !== undefined && guncel.Stok !== null && guncel.Stok !== '' && !isNaN(Number(guncel.Stok))) ? Number(guncel.Stok) : stok;   // V11.36b: güncel stok 0 ise eski teklif stoğu geri gelmesin
      const yKod   = guncel[_kodKey]     || kod;
      const yGam   = guncel[_gamKey]     || gam;

      if (Math.abs(yNakit - nakit) / Math.max(nakit, 1) > 0.01) {
        degisimler.push({ urun: tu.urun, eskiFiyat: nakit, yeniFiyat: yNakit, fark: yNakit - nakit });
        degisti = true;
      }

      nakit = yNakit; dk = yDk; awm = yAwm; tek = yTek;
      aciklama = yAc; stok = yStok; kod = yKod; gam = yGam;
    }

    yeniUrunler.push({
      urun: tu.urun, nakit, dk, awm, tek, aciklama, stok, kod, gam,
      _teklifFiyati: tu.nakit,
      _fiyatDegisti: degisti,
      // Kampanyalar güncel aciklama'dan yeniden parse edilecek — _campaigns: null ile tetiklenir
      itemDisc: 0, _campDisc: 0, _selectedCamps: {}, _campaigns: null, _pendingGroups: {},
    });
  });

  // Fiyat değişimi uyarısı — özel HTML modal (ayAlert textContent kullanır, HTML render etmez)
  if (degisimler.length > 0) {
    await new Promise(resolve => {
      const ov = document.createElement('div');
      ov.style.cssText = 'position:fixed;inset:0;z-index:999999;background:rgba(28,28,30,.55);display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(4px)';
      const satirlar = degisimler.map(d => {
        const sign = d.fark > 0 ? '+' : '';
        const renk = d.fark > 0 ? '#dc2626' : '#16a34a';
        return `<div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid #fef3c7;font-size:.80rem">
          <span>📦 ${d.urun}</span>
          <span style="text-align:right">${fmt(d.eskiFiyat)} → <b style="color:${renk}">${fmt(d.yeniFiyat)}</b>
            <span style="color:${renk};font-size:.72rem"> (${sign}${fmt(d.fark)})</span></span>
        </div>`;
      }).join('');
      ov.innerHTML = `<div style="background:#fff;border-radius:18px;padding:24px;max-width:400px;width:100%;box-shadow:0 24px 64px rgba(0,0,0,.22);font-family:'DM Sans',system-ui,sans-serif">
        <div style="font-size:1.4rem;text-align:center;margin-bottom:8px">💰</div>
        <div style="font-weight:700;font-size:.95rem;margin-bottom:6px;text-align:center">Fiyat Değişikliği Tespit Edildi</div>
        <div style="font-size:.75rem;color:#6b7280;margin-bottom:14px;text-align:center">Güncel fiyatlar tekliften farklı. Sepete güncel fiyatla eklenecek.</div>
        <div style="background:#fffbeb;border-radius:10px;padding:8px 12px;margin-bottom:16px">${satirlar}</div>
        <button style="width:100%;padding:11px;background:#1a1a1a;color:#fff;border:none;border-radius:10px;font-family:inherit;font-size:.88rem;font-weight:700;cursor:pointer" onclick="this.closest('div[style]').parentElement.remove();arguments[0].stopPropagation()">Anladım, Devam Et</button>
      </div>`;
      ov.addEventListener('click', e => { if(e.target===ov){ov.remove();resolve();} });
      ov.querySelector('button').addEventListener('click', () => { ov.remove(); resolve(); });
      document.body.appendChild(ov);
    });
  }

  // Sepete ekle
  basket = yeniUrunler;
  if (basket.length > 0) {
    _sessionData.startTime = _sessionData.startTime || Date.now();
    localStorage.setItem('_sd', JSON.stringify({
      searches: _sessionData.searches || [],
      revealedPrices: _sessionData.revealedPrices || [],
      blurUrunler: _sessionData.blurUrunler || {},
      startTime: _sessionData.startTime
    }));
  }
  saveBasket();
  EventBus.emit(EV.PROPOSAL_SEPETE, { propId, urunSayisi: basket.length, degisimler });

  // Teklif modalını kapat, sepeti aç
  const pm = document.getElementById('proposals-modal');
  if (pm) { pm.classList.remove('open'); pm.style.display = 'none'; }
  const cart = document.getElementById('cart-modal');
  if (cart) { cart.style.display = 'flex'; cart.classList.add('open'); }

  haptic(22);
  const ct = document.getElementById('change-toast');
  if (ct) {
    const el = document.createElement('div');
    el.className = 'toast-item';
    el.innerHTML = `<span>🛒</span><span style="flex:1">${basket.length} ürün sepete eklendi${degisimler.length ? ' — <b>fiyatlar güncellendi</b>' : '.'}</span>`;
    ct.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }
  return true;
}

// ─── TEKLİF REVİZE SEPETE ───────────────────────────────────────
// Kalem butonu: Güncel fiyat+açıklama + teklif zamanındaki satır indirimleri
// Kampanyalar sıfırlanır ama manuel indirimler (itemDisc - campDisc) korunur
async function teklifRevizeSepet(propId) {
  const p = proposals.find(pr => pr.id === propId);
  if (!p) return;

  if (basket.length > 0) {
    const onay = await ayDanger('Mevcut sepet temizlenip teklifin ürünleri revize modda eklenecek. Devam edilsin mi?');
    if (!onay) return;
    _doClearBasket();
  }

  const degisimler = [];
  const yeniUrunler = [];

  const _keys0r  = allProducts.length ? Object.keys(allProducts[0]) : [];
  const _urunKeyR = _keys0r.find(k => norm(k) === 'urun')     || '';
  const _kodKeyR  = _keys0r.find(k => norm(k) === 'kod')      || 'Kod';
  const _kartKeyR = _keys0r.find(k => k.includes('Kart'))     || '';
  const _cekKeyR  = _keys0r.find(k => k.includes('ekim'))     || '';
  const _descKeyR = _keys0r.find(k => norm(k) === 'aciklama') || '';
  const _gamKeyR  = _keys0r.find(k => norm(k).includes('gam'))|| '';

  (p.urunler || []).forEach(tu => {
    const guncel = allProducts.find(ap => {
      const apKod  = String(ap[_kodKeyR]  || '').trim().toLowerCase();
      const apUrun = String(ap[_urunKeyR] || '').trim().toLowerCase();
      const tuKod  = String(tu.kod        || '').trim().toLowerCase();
      const tuUrun = String(tu.urun       || '').trim().toLowerCase();
      return (tuKod && apKod === tuKod) || apUrun === tuUrun;
    });

    let nakit    = tu.nakit    || 0;
    let dk       = tu.dk       || nakit;
    let awm      = tu.awm      || nakit;
    let tek      = tu.tek      || nakit;
    let aciklama = tu.aciklama || '-';
    let stok     = tu.stok     || 0;
    let kod      = tu.kod      || '';
    let gam      = tu.gam      || '';
    let degisti  = false;

    if (guncel) {
      const yNakit = parseFloat(guncel.Nakit)           || nakit;
      const yDk    = parseFloat(guncel[_kartKeyR])       || dk;
      const yAwm   = parseFloat(guncel['4T AWM'])        || awm;
      const yTek   = parseFloat(guncel[_cekKeyR])        || tek;
      const yAc    = (guncel[_descKeyR] !== undefined && guncel[_descKeyR] !== null)
                     ? String(guncel[_descKeyR]) : aciklama;
      const yStok  = Number(guncel.Stok)                 || stok;
      const yKod   = guncel[_kodKeyR]                    || kod;
      const yGam   = guncel[_gamKeyR]                    || gam;

      if (Math.abs(yNakit - nakit) / Math.max(nakit, 1) > 0.01) {
        degisimler.push({ urun: tu.urun, eskiFiyat: nakit, yeniFiyat: yNakit, fark: yNakit - nakit });
        degisti = true;
      }

      nakit = yNakit; dk = yDk; awm = yAwm; tek = yTek;
      aciklama = yAc; stok = yStok; kod = yKod; gam = yGam;
    }

    // Teklif zamanındaki manuel satır indirimi koru
    // (itemDisc - _campDisc) = manuel kısım; kampanya kısmı sıfırlanır
    const manuelItemDisc = Math.max(0, (tu.itemDisc || 0) - (tu._campDisc || 0));

    yeniUrunler.push({
      urun: tu.urun, nakit, dk, awm, tek, aciklama, stok, kod,
      itemDisc: manuelItemDisc,  // teklifteki manuel indirim korunur
      _campDisc: 0,              // kampanya indirimi sıfır
      _selectedCamps: {},        // kampanya seçimleri temizlendi
      _campaigns: null,          // yeniden parse edilecek
      _pendingGroups: {},
      _teklifFiyati: tu.nakit,
      _fiyatDegisti: degisti,
    });
  });

  if (degisimler.length > 0) {
    await new Promise(resolve => {
      const ov = document.createElement('div');
      ov.style.cssText = 'position:fixed;inset:0;z-index:999999;background:rgba(28,28,30,.55);display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(4px)';
      const satirlar = degisimler.map(d => {
        const sign = d.fark > 0 ? '+' : '';
        const renk = d.fark > 0 ? '#dc2626' : '#16a34a';
        return `<div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid #fef3c7;font-size:.80rem">
          <span>📦 ${d.urun}</span>
          <span style="text-align:right">${fmt(d.eskiFiyat)} → <b style="color:${renk}">${fmt(d.yeniFiyat)}</b>
            <span style="color:${renk};font-size:.72rem"> (${sign}${fmt(d.fark)})</span></span>
        </div>`;
      }).join('');
      ov.innerHTML = `<div style="background:#fff;border-radius:18px;padding:24px;max-width:400px;width:100%;box-shadow:0 24px 64px rgba(0,0,0,.22);font-family:'DM Sans',system-ui,sans-serif">
        <div style="font-size:1.4rem;text-align:center;margin-bottom:8px">💰</div>
        <div style="font-weight:700;font-size:.95rem;margin-bottom:6px;text-align:center">Fiyat Değişikliği Tespit Edildi</div>
        <div style="font-size:.75rem;color:#6b7280;margin-bottom:14px;text-align:center">Güncel fiyatlar tekliften farklı. Sepete güncel fiyatla, teklifteki manuel indirimlerle eklenecek.</div>
        <div style="background:#fffbeb;border-radius:10px;padding:8px 12px;margin-bottom:16px">${satirlar}</div>
        <button style="width:100%;padding:11px;background:#1a1a1a;color:#fff;border:none;border-radius:10px;font-family:inherit;font-size:.88rem;font-weight:700;cursor:pointer">Anladım, Devam Et</button>
      </div>`;
      ov.addEventListener('click', e => { if(e.target===ov){ov.remove();resolve();} });
      ov.querySelector('button').addEventListener('click', () => { ov.remove(); resolve(); });
      document.body.appendChild(ov);
    });
  }

  basket = yeniUrunler;
  if (basket.length > 0) {
    _sessionData.startTime = _sessionData.startTime || Date.now();
    localStorage.setItem('_sd', JSON.stringify({
      searches: _sessionData.searches || [],
      revealedPrices: _sessionData.revealedPrices || [],
      blurUrunler: _sessionData.blurUrunler || {},
      startTime: _sessionData.startTime
    }));
  }
  saveBasket();
  EventBus.emit(EV.PROPOSAL_SEPETE, { propId, urunSayisi: basket.length, degisimler });

  const pm = document.getElementById('proposals-modal');
  if (pm) { pm.classList.remove('open'); pm.style.display = 'none'; }
  const cart = document.getElementById('cart-modal');
  if (cart) { cart.style.display = 'flex'; cart.classList.add('open'); }

  haptic(22);
  const ct = document.getElementById('change-toast');
  if (ct) {
    const el = document.createElement('div');
    el.className = 'toast-item';
    el.innerHTML = `<span>✏️</span><span style="flex:1">${basket.length} ürün revize modda sepete eklendi${degisimler.length ? ' — <b>fiyatlar güncellendi</b>' : '.'}</span>`;
    ct.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }
}

function openEditProp(id) {
  // Admin düzenleyebilir; diğerleri de kendi tekliflerini sepete ekleyebilir
  haptic(16);
  const p = proposals.find(pr=>pr.id===id);
  if(!p) return;

  // Mevcut düzenleme modalı varsa kaldır
  const existing = document.getElementById('edit-prop-modal');
  if(existing) existing.remove();

  const urunRows = (p.urunler||[]).map((u,i) =>
    `<div class="edit-urun-row" data-idx="${i}">
      <input class="edit-urun-name" value="${u.urun||''}" placeholder="Ürün adı">
      <input class="edit-urun-nakit" type="number" value="${u.nakit||0}" placeholder="Nakit ${_tlSym()}" style="width:100px">
      <button class="btn-del-urun haptic-btn" onclick="this.closest('.edit-urun-row').remove()">🗑</button>
    </div>`
  ).join('');

  const sureVal = p.sureBitis ? p.sureBitis.split('T')[0] : '';

  const modal = document.createElement('div');
  modal.id = 'edit-prop-modal';
  modal.className = 'modal-overlay';
  modal.style.cssText = 'display:flex;z-index:9999';
  modal.innerHTML = `
    <div class="wa-modal-content" style="max-width:560px;max-height:90vh;overflow-y:auto">
      <div class="modal-header">
        <h3>✏️ Teklif Düzenle</h3>
        <button class="close-modal-btn haptic-btn" onclick="document.getElementById('edit-prop-modal').remove()">✕</button>
      </div>
      <div class="wa-modal-body">
        <div class="wa-grid">
          <div class="footer-field">
            <label>Müşteri Adı</label>
            <input type="text" id="ep-name" value="${p.custName||''}">
          </div>
          <div class="footer-field">
            <label>Telefon</label>
            <input type="tel" id="ep-phone" value="${p.phone||''}">
          </div>
          <div class="footer-field">
            <label>Ödeme Şekli</label>
            <input type="text" id="ep-odeme" value="${p.odeme||''}">
          </div>
          <div class="footer-field">
            <label>İndirim (${_tlSym()})</label>
            <input type="number" id="ep-indirim" value="${p.indirim||0}">
          </div>
          <div class="footer-field">
            <label>Teklif Geçerlilik Tarihi</label>
            <input type="date" id="ep-sure" value="${sureVal}">
          </div>
          <div class="footer-field">
            <label>Durum</label>
            <select id="ep-durum">
              <option value="bekliyor"    ${p.durum==='bekliyor'?'selected':''}>⏳ Bekliyor</option>
              <option value="satisDondu"  ${p.durum==='satisDondu'?'selected':''}>✅ Satışa Döndü</option>
              <option value="iptal"       ${p.durum==='iptal'?'selected':''}>✕ İptal</option>
              <option value="sureDoldu"   ${p.durum==='sureDoldu'?'selected':''}>⌛ Süresi Doldu</option>
            </select>
          </div>
          <div class="footer-field full">
            <label>Not</label>
            <textarea id="ep-not" rows="2">${p.not||''}</textarea>
          </div>
        </div>
        <div class="wa-section-divider">Ürünler</div>
        <div id="ep-urun-list">${urunRows}</div>
        <button class="btn-add-urun haptic-btn" onclick="addEditUrunRow()" style="margin-top:8px;width:100%">+ Ürün Ekle</button>
        <button class="wa-send-btn haptic-btn" onclick="saveEditProp('${p.id}')" style="margin-top:16px">💾 Kaydet</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  requestAnimationFrame(()=>modal.classList.add('open'));
}

function addEditUrunRow() {
  const list = document.getElementById('ep-urun-list');
  if(!list) return;
  const div = document.createElement('div');
  div.className = 'edit-urun-row';
  div.innerHTML = `<input class="edit-urun-name" placeholder="Ürün adı" value="">
    <input class="edit-urun-nakit" type="number" placeholder="Nakit ${_tlSym()}" value="0" style="width:100px">
    <button class="btn-del-urun haptic-btn" onclick="this.closest('.edit-urun-row').remove()">🗑</button>`;
  list.appendChild(div);
}

async function saveEditProp(id) {
  haptic(22);
  const idx = proposals.findIndex(p=>p.id===id);
  if(idx===-1) return;

  const urunRows = document.querySelectorAll('#ep-urun-list .edit-urun-row');
  const yeniUrunler = [];
  urunRows.forEach(row => {
    const name  = row.querySelector('.edit-urun-name')?.value?.trim() || '';
    const nakit = parseFloat(row.querySelector('.edit-urun-nakit')?.value) || 0;
    if(name) yeniUrunler.push({ urun:name, nakit, dk:nakit, awm:nakit, tek:nakit, stok:0, aciklama:'-', kod:'' });
  });

  const sureVal = document.getElementById('ep-sure')?.value;
  proposals[idx] = {
    ...proposals[idx],
    custName: document.getElementById('ep-name')?.value?.trim() || proposals[idx].custName,
    phone:    document.getElementById('ep-phone')?.value?.trim() || proposals[idx].phone,
    telNorm:  _telNorm(document.getElementById('ep-phone')?.value?.trim() || proposals[idx].phone),
    odeme:    document.getElementById('ep-odeme')?.value?.trim() || proposals[idx].odeme,
    indirim:  parseFloat(document.getElementById('ep-indirim')?.value) || 0,
    durum:    document.getElementById('ep-durum')?.value || proposals[idx].durum,
    not:      document.getElementById('ep-not')?.value?.trim() || '',
    urunler:  yeniUrunler.length ? yeniUrunler : proposals[idx].urunler,
    sureBitis: sureVal ? new Date(sureVal).toISOString() : proposals[idx].sureBitis,
    editedAt: new Date().toISOString(),
    editedBy: currentUser?.Email||'admin'
  };

  localStorage.setItem('aygun_proposals', JSON.stringify(proposals));
  await fbSaveProp(proposals[idx]);
  document.getElementById('edit-prop-modal')?.remove();
  renderProposals();
  const adminList = document.getElementById('admin-proposals-list');
  if(adminList) renderProposals(adminList, true);

}

// ─── SATIŞ BELGESİ MODAL ─────────────────────────────────────────
async function openSaleDoc() {
  if (!basket.length) {
    await ayAlert('Sepet boş!');
    return;
  }
  haptic(16);
  const m = document.getElementById('sale-modal');
  if (!m) return;
  m.style.display = 'flex';
  m.classList.add('open');
  updateSalePreview();
}

function closeSaleDoc() {
  const m = document.getElementById('sale-modal');
  if (m) {
    m.classList.remove('open');
    m.style.display = 'none';
  }
}

function updateSalePreview() {
  const get = id => (document.getElementById(id) || {}).value || '';
  const t = basketTotals();
  const nakit = t.nakit - getDisc(t.nakit);
  const today = new Date().toLocaleDateString('tr-TR');
  const saleNo = 'SAT-' + Date.now().toString(36).toUpperCase();
  const logoEl = document.querySelector('.header-logo img');
  const logoSrc = logoEl ? logoEl.src : '';
  const preview = document.getElementById('sale-preview');
  if (!preview) return;
  
  preview.innerHTML = `
    <div class="sale-preview-logo">${logoSrc ? `<img src="${logoSrc}" alt="Aygün AVM" style="height:40px">` : '<div style="font-weight:900;font-size:1.2rem;color:var(--red)">aygün® AVM</div>'}</div>
    <div class="sale-preview-title">SATIŞ BELGESİ</div>
    <div class="sale-preview-sub">No: ${saleNo} · Tarih: ${today}</div>
    <div class="sale-preview-section">
      <div class="sale-preview-section-title">Müşteri Bilgileri</div>
      ${[['Ad Soyad', get('sale-name')], ['TC / Pasaport', get('sale-tc')], ['Adres', get('sale-address')], ['Telefon', get('sale-phone')], ['Tel 2', get('sale-phone2')], ['E-Mail', get('sale-email')]].filter(r => r[1]).map(r => `<div class="sale-preview-row"><span>${r[0]}</span><span>${r[1]}</span></div>`).join('')}
    </div>
    <div class="sale-preview-section">
      <div class="sale-preview-section-title">Ürünler</div>
      ${basket.map(i => `<div class="sale-preview-row"><span>${i.urun}</span><span>${fmt(i.nakit)}</span></div>`).join('')}
      ${discountAmount > 0 ? `<div class="sale-preview-row"><span>İndirim</span><span style="color:var(--green)">-${fmt(getDisc(nakit))}</span></div>` : ''}
    </div>
    ${window._abSamsungKod ? `<div class="sale-preview-row"><span>Samsung sipariş no</span><span>${window._abSamsungKod}</span></div>` : ''}
    <div class="sale-total-row"><span>${get('sale-method') || 'Ödeme Yöntemi'}</span><span>${fmt(nakit)}</span></div>
  `;
  preview.dataset.saleNo = saleNo;
}

async function generateSalePDF() {
  haptic(22);
  const get = id => (document.getElementById(id) || {}).value || '';
  if (!get('sale-name')) {
    await ayAlert('Müşteri adı zorunludur.');
    return;
  }

  const t = basketTotals();
  const totalItemDisc = basket.reduce((s, i) => s + (i.itemDisc || 0), 0);
  const altIndirimTutar = getDisc(t.nakit - totalItemDisc);
  const toplamIndirim = totalItemDisc + altIndirimTutar;
  const toplamOdeme = t.nakit - toplamIndirim;

  const today = new Date().toLocaleDateString('tr-TR');
  const belgeNo = document.getElementById('sale-preview')?.dataset.saleNo || ('SAT-' + uid().toUpperCase());

  // Ödeme yöntemi parse et
  const methodStr = get('sale-method') || 'Nakit';
  let odemeTipi = 'nakit', kartAdi = '', taksitSayisi = 0, aylikTaksit = 0, toplamKartOdeme = toplamOdeme;
  
  if (abakusSelection) {
    const _o = odemeOzeti(abakusSelection, toplamOdeme);
    if (_o.tip === 'proje') { odemeTipi = 'proje'; kartAdi = _o.projeLabel; taksitSayisi = 0; aylikTaksit = 0; toplamKartOdeme = _o.toplam; }
    else { kartAdi = _o.kartAdi; taksitSayisi = _o.taksit; toplamKartOdeme = _o.toplam; aylikTaksit = _o.aylik; odemeTipi = _o.tip; }
  } else if (methodStr.toLowerCase().includes('taksit')) {
    odemeTipi = 'taksit';
    kartAdi = methodStr.split('-')[0]?.trim() || methodStr;
  } else if (methodStr.toLowerCase().includes('tek') || methodStr.toLowerCase().includes('çekim')) {
    odemeTipi = 'tek_cekim';
    kartAdi = methodStr.split('-')[0]?.trim() || methodStr;
  }

  const data = {
    belgeNo,
    tarih: today,
    musteriIsim: get('sale-name'),
    telefon: get('sale-phone'),
    musteriTc: get('sale-tc'),
    musteriAdres: get('sale-address'),
    satici: _saticiAdi(currentUser?.Email, currentUser?.Ad),
    odemeYontemi: methodStr,
    odemeTipi,
    kartAdi,
    taksitSayisi,
    aylikTaksit,
    ...pdfPesin(abakusSelection, _abOdemeEk(abakusSelection)),
    toplamOdeme: odemeTipi === 'nakit' ? toplamOdeme : toplamKartOdeme,
    toplamIndirim,
    urunler: basket.map(i => ({ ...i }))
  };

  const html = buildPremiumPDF('SATIŞ SÖZLEŞMESİ', data);
  const win = window.open('', '_blank', 'width=820,height=960,scrollbars=yes');
  if (!win) {
    _showPdfInline(html);
  } else {
    win.document.write(html);
    win.document.close();
  }

  // Satışı kaydet
  const saleRecord = {
    id: belgeNo,
    ts: new Date().toISOString(),
    custName: data.musteriIsim,
    custTC: data.musteriTc,
    custPhone: data.telefon,
    custEmail: get('sale-email'),
    address: data.musteriAdres,
    method: methodStr,
    urunler: basket.map(i => ({ ...i })),
    nakit: data.toplamOdeme,
    indirim: totalItemDisc,
    user: currentUser?.Email || '-',
    tip: 'satis'
  };
  sales.unshift(saleRecord);
  localStorage.setItem('aygun_sales', JSON.stringify(sales));
  logAnalytics('sale', data.musteriIsim);
  closeSaleDoc();
}

// ─── SİPARİŞ NOTU (Firebase) ─────────────────────────────────
function getSiparisNotlari() {
  return window._siparisData || [];
}

async function openSiparisNot(urunAdi, urunIdx) {
  haptic(16);
  const not = await ayPrompt(urunAdi + ' için sipariş notu:', '', '');
  if(!not || !not.trim()) return;
  await siparisOlustur(urunAdi, not.trim(), '');
}
async function siparisOlustur(urunAdi, notMetni, kod) {
  const yeni = {
    id: uid(),
    ts: new Date().toISOString(),
    urun: urunAdi,
    not: String(notMetni).trim(),
    user: currentUser?.Email||'-',
    ...(kod ? { kod: String(kod) } : {}),
    durum: 'bekliyor',
    son: new Date().toISOString()
  };
  try {
    await setDoc(doc(_db, 'siparis', yeni.id), yeni);
    if (!window._siparisData) window._siparisData = [];
    if (!window._siparisData.some(z => z.id === yeni.id)) window._siparisData.unshift(yeni);
    _siparisYerelKaydet(); siparisGoruldu();
  } catch(e) {
    // Firebase başarısızsa localStorage'a yaz
    const ls = JSON.parse(localStorage.getItem('aygun_siparis')||'[]');
    ls.unshift(yeni);
    localStorage.setItem('aygun_siparis', JSON.stringify(ls));
    if(!window._siparisData) window._siparisData = [];
    window._siparisData.unshift(yeni);
  }
  renderSiparisPanel();
  updateSiparisBadge();
  // Toast bildirimi
  const ct = document.getElementById('change-toast');
  if(ct) {
    const el = document.createElement('div'); el.className='toast-item';
    el.innerHTML='<span>📦</span><span style="flex:1">Sipariş notu eklendi: '+urunAdi+'</span><button class="toast-close" onclick="this.parentElement.remove()">×</button>';
    ct.appendChild(el); setTimeout(()=>el.remove(), 3500);
  }
}

function renderSiparisPanel() {
  const el = document.getElementById('admin-siparis-list');
  if(!el) return;
  const list = getSiparisNotlari();
  if(!list.length) { el.innerHTML='<div class="admin-empty">Siparis notu yok</div>'; return; }
  el.innerHTML = list.map(s => `
    <div class="siparis-row ${s.durum==='tamamlandi'?'siparis-done':''}">
      <div style="flex:1">
        <div class="siparis-urun">${s.urun}</div>
        <div class="siparis-meta">${(s.user||'').split('@')[0]} · ${fmtDate(s.ts)}</div>
        <div class="siparis-not">${_esc(s.not)}</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:4px;align-items:flex-end">
        ${s.durum==='bekliyor'
          ? `<button class="pact-btn pact-green haptic-btn" style="font-size:.65rem;padding:4px 8px" onclick="siparisToggle('${s.id}')">&#10003; Tamamlandi</button>`
          : '<span style="font-size:.65rem;color:#10b981;font-weight:700">&#10003; Tamamlandi</span>'}
        <button class="pact-btn pact-del haptic-btn" style="font-size:.65rem;padding:4px 8px;margin-left:0" onclick="siparisDelete('${s.id}')">&#128465;</button>
      </div>
    </div>`).join('');
}

// V11.21: canlı dinleyici olmadığından yazma başarılı olsa bile ekran eski kalıyordu (15 dk önbellek). Artık
// önce ekran/önbellek anında güncellenir (iyimser), Firestore yazması arkada biter; hata olursa geri alınır.
function _siparisYerelKaydet() {
  try { localStorage.setItem('aygun_siparis', JSON.stringify(window._siparisData || [])); } catch (_e) { /* yoksay */ }
}
// V12.42: Talepler ekranındaki "Sipariş notları" sekmesi için
async function siparisPanelAl(force) { await fetchSiparisOnce(!!force); return (window._siparisData || []).slice().sort((x, y) => String(y.ts).localeCompare(String(x.ts))); }
function siparisGoruldu() { try { localStorage.setItem('aygun_siparis_seen', new Date().toISOString()); } catch (_e) { /* yoksay */ } }
async function siparisYanitEkle(id, metin) {
  const item = (window._siparisData || []).find(s => s.id === id); if (!item) return false;
  const m = metin != null ? metin : await ayPrompt('Nota ekle / yanıtla:', '', ''); if (!m || !m.trim()) return false;
  const y = { u: currentUser?.Email || '-', r: isAdmin() ? 'a' : 'p', t: new Date().toISOString(), m: m.trim().slice(0, 300) };
  const eskiY = item.yanitlar, eskiSon = item.son;
  item.yanitlar = [...(item.yanitlar || []), y]; item.son = y.t; _siparisYerelKaydet();
  try { await updateDoc(doc(_db, 'siparis', id), { yanitlar: arrayUnion(y), son: y.t }); siparisGoruldu(); return true; }
  catch (e) { console.warn('siparisYanit:', e); item.yanitlar = eskiY; item.son = eskiSon; _siparisYerelKaydet(); showToast('Not eklenemedi, bağlantıyı kontrol edin', 'error'); return false; }
}
async function siparisToggle(id) {
  const item = (window._siparisData||[]).find(s=>s.id===id);
  if(!item) return;
  const eski = item.durum;
  const yeniDurum = eski==='tamamlandi'?'bekliyor':'tamamlandi';
  item.durum = yeniDurum;
  _siparisYerelKaydet(); renderSiparisPanel(); updateSiparisBadge();
  try { await updateDoc(doc(_db,'siparis',id), {durum: yeniDurum}); }
  catch(e) {
    console.warn('siparisToggle:', e);
    item.durum = eski; _siparisYerelKaydet(); renderSiparisPanel(); updateSiparisBadge();
    showToast('İşaretlenemedi, bağlantıyı kontrol edin', 'error');
  }
}

async function siparisDelete(id) {
  const liste = window._siparisData || [];
  const idx = liste.findIndex(s=>s.id===id);
  if(idx < 0) return;
  const [silinen] = liste.splice(idx, 1);
  _siparisYerelKaydet(); renderSiparisPanel(); updateSiparisBadge();
  try { await deleteDoc(doc(_db,'siparis',id)); }
  catch(e) {
    console.warn('siparisDelete:', e);
    liste.splice(Math.min(idx, liste.length), 0, silinen); _siparisYerelKaydet(); renderSiparisPanel(); updateSiparisBadge();
    showToast('Silinemedi, bağlantıyı kontrol edin', 'error');
  }
}

async function clearSiparisNotlari() {
  if(!(await ayDanger('Tüm sipariş notları silinsin mi?'))) return;
  const list = [...getSiparisNotlari()];
  if(!list.length) return;
  const yedek = list;
  window._siparisData = []; _siparisYerelKaydet(); renderSiparisPanel(); updateSiparisBadge();
  haptic(30);
  try {
    // V11.21: tek tek (sıralı) silme yerine 400'lük toplu yazma
    for (let i = 0; i < list.length; i += 400) {
      const wb = writeBatch(_db);
      list.slice(i, i + 400).forEach(x => wb.delete(doc(_db,'siparis',x.id)));
      await wb.commit();
    }
  } catch(e) {
    console.warn('clearSiparisNotlari:', e);
    window._siparisData = yedek; _siparisYerelKaydet(); renderSiparisPanel(); updateSiparisBadge();
    showToast('Toplu silme tamamlanamadı', 'error');
  }
}

function updateSiparisBadge() {
  const bekleyen = getSiparisNotlari().filter(s=>s.durum==='bekliyor').length;
  const badge = document.getElementById('siparis-badge');
  if(badge) { badge.style.display=bekleyen>0?'flex':'none'; badge.textContent=bekleyen; }
  const statEl = document.getElementById('stat-siparis');
  if(statEl) statEl.innerHTML=bekleyen>0
    ? bekleyen+'<span class="stat-today">'+bekleyen+' bekliyor</span>'
    : '0<span class="stat-today">Temiz</span>';
  
  // Nav bar admin badge — prop-badge ile aynı yapı, sayı gösterir
  const siparisNavBadge = document.getElementById('siparis-nav-badge');
  if(siparisNavBadge) {
    siparisNavBadge.style.display = bekleyen > 0 ? 'flex' : 'none';
    siparisNavBadge.textContent = bekleyen > 99 ? '99+' : bekleyen;
  }
  
  // --- YENİ: Toast bildirimi (sadece yeni eklendiğinde) ---
  if(window._lastSiparisCount !== bekleyen && bekleyen > window._lastSiparisCount) {
    showSiparisToast(bekleyen);
  }
  window._lastSiparisCount = bekleyen;
}

// YENİ FONKSİYON: Sipariş bildirimi gösterme
function showSiparisToast(count) {
  let toast = document.getElementById('siparis-toast');
  if(!toast) {
    toast = document.createElement('div');
    toast.id = 'siparis-toast';
    toast.style.cssText = [
      'position:fixed','bottom:20px','right:20px','z-index:10000',
      'background:#1e293b','color:#fff','padding:12px 20px','border-radius:12px',
      'font-size:.85rem','font-weight:600','box-shadow:0 4px 20px rgba(0,0,0,.25)',
      'border-left:4px solid #e11d48','animation:slideInRight 0.3s ease',
      'display:flex','align-items:center','gap:10px','cursor:pointer'
    ].join(';');
    toast.onclick = () => {
      document.getElementById('admin-btn')?.click();
      setTimeout(() => switchAdminTab('siparis'), 300);
      toast.remove();
    };
    document.body.appendChild(toast);
  }
  toast.innerHTML = `<span>📦</span> <strong>${count}</strong> yeni sipariş notu var! <span style="font-size:.7rem">→</span>`;
  setTimeout(() => {
    if(toast) toast.style.opacity = '0';
    setTimeout(() => toast?.remove(), 500);
  }, 5000);
}


// ─── ÇIKIŞ ────────────────────────────────────────────────────
// ✅ Rev 8.3: silent=true olduğunda (forceLogout / başka cihazdan giriş
// gibi otomatik tetiklenen çıkışlarda) onay penceresi sorulmaz ve — daha
// önemlisi — Firestore'daki session dokümanı SİLİNMEZ. Çünkü bu durumda
// doküman zaten ya admin'in forceLogout akışı tarafından 5 sn sonra
// silinecek ya da yeni cihazın deviceId'siyle güncellenmiş durumda;
// eski sekme kendi email'iyle silme çağrısı yaparsa yeni cihazın
// oturumunu da silmiş olur.
async function logoutUser(silent = false) {
  if(!silent) {
    haptic(22);
    if(!(await ayConfirm('Çıkış yapmak istediğinize emin misiniz?'))) return;
  }
  // Oturumu Firestore'dan temizle — sadece kullanıcının kendi isteğiyle
  // çıkış yaptığı normal akışta (silent değilken).
  if(_db && currentUser && !silent) {
    deleteDoc(doc(_db, 'sessions', currentUser.Email)).catch(()=>{});
  }
  // ✅ Rev 8.7 — KRİTİK DÜZELTME: silent=true (admin'in "zorla çıkış"
  // yaptırması VEYA başka cihazdan giriş nedeniyle oturumun elden
  // alınması) ile tetiklenen çıkışlarda, önceden sadece login ekranı
  // gösteriliyor, sayfa HİÇ yenilenmiyordu. Bu, cihaz eski bir app.js
  // build'inde donmuş kaldıysa, kullanıcı tekrar giriş yapsa bile aynı
  // eski koda geri dönmesi anlamına geliyordu — yani "zorla çıkış"
  // özelliği, personeli eski sürümden gerçekten KURTARMIYORDU.
  // Artık silent modda gerçek bir location.reload() yapılıyor: bu,
  // network-first kuralı sayesinde index.html + app.js'i sunucudan
  // taze çeker. Admin panelinden bir kullanıcıya "zorla çıkış"
  // uyguladığınızda artık o cihazı GERÇEKTEN güncel build'e taşımış
  // olursunuz — saatlik otomatik kontrolü beklemenize gerek kalmaz.
  // V12.3: zorunlu (silent) çıkışta da kimlik bilgisi ÖNCE silinir; aksi halde yenilenen sayfa kullanıcıyı otomatik geri girer,
  // o da öbür cihazı düşürür ve iki cihaz sonsuz yenileme döngüsüne girerdi. Şimdi: oturum kapanır → şifre ekranı → (taze sürüm için) bir kez yenile.
  currentUser = null;
  localStorage.removeItem('aygun_user');
  localStorage.removeItem('aygun_authmode');
  localStorage.removeItem('_aygun_device_id');
  const _soP = Promise.resolve().then(() => signOut(_auth)).catch(()=>{});
  // Firebase listener'ları durdur
  if(window._propUnsub)        { window._propUnsub(); window._propUnsub=null; }
  if(window._saleUnsub)        { window._saleUnsub(); window._saleUnsub=null; }
  if(window._siparisUnsub)     { window._siparisUnsub(); window._siparisUnsub=null; }
  if(window._analyticsUnsub)   { window._analyticsUnsub(); window._analyticsUnsub=null; }
  if(window._adminClearUnsub)  { window._adminClearUnsub(); window._adminClearUnsub=null; }
  // V11.20: çıkışta kapanmayan dinleyiciler / zamanlayıcılar
  if(window._liveBasketsUnsub)    { try { window._liveBasketsUnsub(); } catch(_e) {} window._liveBasketsUnsub=null; }
  if(window._mySessionUnsub)      { try { window._mySessionUnsub(); } catch(_e) {} window._mySessionUnsub=null; }
  if(window._profilUnsub)         { try { window._profilUnsub(); } catch(_e) {} window._profilUnsub=null; window._profilEmail=null; }
  window._kullaniciListe=null; window._aktifEposta=null;
  if(window._adminSessionsUnsub)  { try { window._adminSessionsUnsub(); } catch(_e) {} window._adminSessionsUnsub=null; }
  if(window._sessionHeartbeat)    { clearInterval(window._sessionHeartbeat); window._sessionHeartbeat=null; }
  if(typeof _stopPropFreshTicker === 'function') _stopPropFreshTicker();
  if(_motdTicker) { clearInterval(_motdTicker); _motdTicker=null; }
  window._siparisData = [];
  window._fbAnalytics = {};
  if(window._dataPollingTimer) { clearInterval(window._dataPollingTimer); window._dataPollingTimer=null; }
  proposals = []; sales = [];
  // Admin paneli kapat
  const adminModal = document.getElementById('admin-modal');
  if(adminModal) { adminModal.style.display='none'; adminModal.classList.remove('open'); }
  // Giriş ekranına dön
  document.getElementById('app-content').style.display='none';
  document.getElementById('login-screen').style.display='flex';
  document.getElementById('user-input').value='';
  document.getElementById('pass-input').value='';
  document.getElementById('login-err').style.display='none';
  if(silent) {
    // Taze build için bir kez yenile — en çok 1 kez/20 sn (yenileme döngüsü olamaz); kimlik silindiği için şifre ekranı açılır.
    let son = 0; try { son = Number(sessionStorage.getItem('_aygun_zorunlu_yenile') || 0); } catch (_) {}
    if(Date.now() - son > 20000) {
      try { sessionStorage.setItem('_aygun_zorunlu_yenile', String(Date.now())); } catch (_) {}
      _soP.then(() => setTimeout(() => (window.__guvenliYenile || (() => location.reload()))(), 300));
    }
  }
}

// ─── ES MODULE → WINDOW BAĞLANTISI ──────────────────────────────
Object.assign(window, {
  // Temel fonksiyonlar
  checkAuth, toggleCart, toggleZeroStock, filterData, clearMainSearch, normalizePhoneInput, iosLoadMore,
  openAbakus, closeAbakus, calcAbakus, selectAbakusRow,
  openQuickFinance, closeQuickFinance, qfAddToBasket, qfGoToPayment, _qfSwitchTab, _qfTaksitKartSec, _qfKrediKurumSec, _qfSelectPlan,
  openAbakusAction, openWaFromAbakus,
  closeWaModal, finalizeAksiyon, finalizeProposal,
  openProposals, closeProposals, filterProposals, clearPropSearch,
  openAdmin, closeAdmin, switchAdminTab, renderKullaniciYonetimi, kullaniciDuzenle,
  openSaleDoc, closeSaleDoc, generateSalePDF,
  openWelcomeInfo, closeWelcomeInfo,
  closeChangePopup,
  
  // Optimizasyon + Upsell
  optimizeCampaigns, checkUpsellOpportunities,

  // Sepet işlemleri
  addToBasket, removeFromBasket, sigortaSec, fiyatGoster, _fyGos, abAnlasMod, abAnlasDeger, abAnlasTip, abAnlasAcKapa,
  siparisPanelAl, siparisGoruldu, siparisOlustur, siparisYanitEkle, adminKodAc, tahEkle, tahHizli, tahDuzenle, tahSil, tahForm, krediElleSec, renderKampanyaKontrol, kkFiltre,   // V11.71: app.js modül → onclick için window'a açılmalı
  addToBasketPrim, openSiparisNotSafe, _initStockFilterBtn,
  deleteSelectedItems,   // Toplu silme fonksiyonu
  
  // Teklif işlemleri
  updatePropStatus, propSatisDon, propIptalEt, resendProposalWa, openPropNote, deleteProp,
  openEditProp, addEditUrunRow, saveEditProp, printTeklif, teklifSepeteEkle, teklifRevizeSepet, satisGeriDon, satisGirdiTemizle, satisKimlikTipi, satisMahDegisti, satisIlDegisti, satisIlceDegisti, satisKurumsalDegisti,
  
  // Admin işlemleri
  resetProductStats, exportBasketToExcel, exportAbakusExcel, renderUyuyanStok,
  renderSepetDetay, clearUserProps, clearUserBasket, toggleStokPanel,
  clearAllPendingProps, clearAllLiveBaskets,
  renderArchivedProposals,
  
  // Sipariş notları
  openSiparisNot, siparisToggle, siparisDelete, clearSiparisNotlari,
  
  // Funnel analiz
  loadFunnelAnaliz, loadSepetAnaliz, setFunnelFilter,
  
  // Canlı sepet
  fetchLiveBasket,
  
  // Değişiklik yönetimi
  toggleChangeItem, toggleChangeItemRow, markAllChanges, confirmSection,
  toggleCampaign, clearAllCampaigns, recalculateAllGroupCampaigns,
  togglePropGroup, setItemDisc, setNakitOverride, toggleCartDiscPanel,
  
  // Toplu teklif işlemleri
  bulkUpdateStatus, bulkPrintProposals, mergeProposals, clearBulkSelection,
  adminForceLogout,
  adminForceLogoutAllStale,

  // Çıkış
  logoutUser,

  // Kayan yazı (Motd) + Karşılama metni
  saveMotdMessage, deleteMotdMessage, toggleMotdMessage, renderMotdPanel,
  adminGreetingSave, adminGreetingPreview,
  
  // Premium modal yardımcı
  closeReasonPanel,

  // Floating feedback bar
  _feedbackSelect, _feedbackDismiss, _nedenSec, _showNedenPanel,
  showReasonModal,      // Her silme işleminde açılan modal
  showEmptyCartModal,   // Sepet boşaldığında açılan modal
  
  // ✅ Rev 9.2: openMessages daha önce hiç tanımlanmamıştı. #user-msg-bar
  // şu an .visible class'ı hiçbir yerden eklenmediği için görünmüyor
  // (display:none kalıyor), o yüzden bugüne kadar hata vermedi — ama
  // özellik ileride aktifleşirse ReferenceError fırlatırdı. Mesaj
  // ekranı henüz yapılmadığından güvenli bir stub bırakıldı.
});

function openMessages() {
  // Mesaj özelliği henüz uygulanmadı — bkz. Rev 9.2 notu yukarıda.
}
window.openMessages = openMessages;

// ═══════════════════════════════════════════════════════════════
// ✨ EN İYİ FİYAT OPTİMİZASYON MOTORU  v8
//
// Dinamik Net Kazanç: Her çift onaylanırken, o ana kadar
// alınan kararları (atanmış ürünleri) baz alarak gerçek
// birlesen kayıbını hesaplar. Kaskad etkiler doğru görülür.
// ═══════════════════════════════════════════════════════════════

function optimizeCampaigns(opts) {
  // opts.sessiz: önizleme — toast/haptic/arayüz yenilemesi yok (çağıran durumu geri yüklemekten sorumlu)
  const sessiz = !!(opts && opts.sessiz === true);
  if (!basket.length) return;
  if (!sessiz) haptic(20);

  // V12.20: kredi destek planı (🏦) ödeme planıdır, indirim değil — En İyi sıfırlamasında korunur ve o ürün ⎇/🔒 adaylarından çıkar
  const _krediKorunan = basket.map(item => Object.keys(item._selectedCamps || {}).filter(ci => item._selectedCamps[ci] && item._campaigns && item._campaigns[parseInt(ci)] && item._campaigns[parseInt(ci)].kredi));
  // 1. Sıfırla
  basket.forEach((item, _bix) => {
    item._selectedCamps = {};
    item._pendingGroups = {};
    if (item._projeNakit !== undefined) delete item._projeNakit;
    const m = (item.itemDisc||0) - (item._campDisc||0);
    item._campDisc = 0; item.itemDisc = Math.max(0, m);
  });
  basket.forEach(item => {
    if (!item._campaigns) item._campaigns = parseCampaigns(item.aciklama||'');
  });
  basket.forEach((item, bi) => { (_krediKorunan[bi] || []).forEach(ci => { item._selectedCamps[ci] = true; }); });

  // 2. Adayları topla
  const adaylar = [];
  basket.forEach((item, bi) => {
    if ((_krediKorunan[bi] || []).length) return;   // V12.20: kredi destekli ürüne indirim kampanyası eklenmez (birleşmez)
    (item._campaigns||[]).forEach((camp, ci) => {
      if (camp.tip !== 'birlesen' && camp.tip !== 'kilitli') return;
      if (camp.tutar <= 0) return;
      if (camp.sonTarih && new Date() > camp.sonTarih) return;
      adaylar.push({ bi, ci, camp });
    });
  });

  if (!adaylar.length) {
    if (!sessiz) _campToast('Optimize edilecek ⎇/🔒 kampanya bulunamadı.', 'info');
    return;
  }

  // Grup → zorunlu rol haritası (Rev V11) — bkz. recalculateAllGroupCampaigns.
  // Optimizasyon motoru da mustRol'u bilmeden "en iyi turu" bulursa, zorunlu
  // ürün (örn. Kurutma Makinesi) olmadan da tur kurup geçersiz indirim seçebilir.
  const optMustRol = {};
  basket.forEach(item => {
    (item._campaigns || []).forEach(camp => {
      if (camp && camp.mustRol && camp.grup) optMustRol[camp.grup] = camp.mustRol;
    });
  });

  // 3. Birleşen (⎇) planı — V11.67: eşikli (esik≥2) birleşen gruplar BİRBİRİNİ DIŞLAR: bir ürün aynı anda en fazla BİR eşikli ⎇ gruba girer
  //    (esik=1, ör. PAP, serbest). Aynı ürünü paylaşan eşikli gruplar arasında toplam indirimi yüksek olan seçilir
  //    (eşitlikte: önce tutarı yüksek, sonra grup adı alfabetik). Hem kilitli karar hesabı hem son atama bu tek fonksiyonu kullanır.
  function turlar(list, esik, mustR) {
    const u = {};
    list.forEach(k => { if (!u[k.bi] || k.camp.tutar > u[k.bi].camp.tutar) u[k.bi] = k; });
    const l = Object.values(u);
    const hANY = l.every(k => !k.camp.rol || k.camp.rol === 'ANY');
    const out = [];
    if (hANY) { for (let i = 0; i + esik <= l.length; i += esik) out.push(l.slice(i, i + esik)); return out; }
    let kalan = [...l];
    while (kalan.length >= esik) {
      const H = new Set(), U = new Set(), cift = [], rest = [];
      for (const k of kalan) {
        const r = k.camp.rol || 'ANY';
        if (!H.has(r) && !U.has(k.bi) && cift.length < esik) { cift.push(k); H.add(r); U.add(k.bi); }
        else rest.push(k);
      }
      if (cift.length === esik) {
        if (mustR && !cift.some(k => (k.camp.rol || 'ANY') === mustR)) break; // zorunlu rol yok — geçersiz tur
        out.push(cift); kalan = rest;
      } else break;
    }
    return out;
  }
  function birlesenPlan(haricSet, dolu) {
    const grpMap = {};
    adaylar.forEach(k => {
      if (k.camp.tip !== 'birlesen' || haricSet.has(k.bi)) return;
      (grpMap[k.camp.grup] = grpMap[k.camp.grup] || []).push(k);
    });
    let toplam = 0; const atamalar = [], esikli = [], kul = new Set(dolu || []);
    Object.entries(grpMap).forEach(([g, list]) => {
      const esik = list[0].camp.esik || 1;
      if (esik === 1) { list.forEach(k => { toplam += k.camp.tutar; atamalar.push(k); }); return; }
      esikli.push({ g, list, esik, tutar: Math.max(...list.map(k => k.camp.tutar)), mustR: optMustRol[g] || null });
    });
    while (esikli.length) {
      let best = null;
      esikli.forEach(G => {
        G.turlar = turlar(G.list.filter(k => !kul.has(k.bi)), G.esik, G.mustR);
        G.deger = G.turlar.length * G.tutar;
        if (!best || G.deger > best.deger || (G.deger === best.deger && (G.tutar > best.tutar || (G.tutar === best.tutar && G.g < best.g)))) best = G;
      });
      if (!best || best.deger <= 0) break;
      best.turlar.forEach(t => t.forEach(k => { kul.add(k.bi); atamalar.push(k); }));
      toplam += best.deger;
      esikli.splice(esikli.indexOf(best), 1);
    }
    return { toplam, atamalar };
  }
  function birlesenPot(haricSet) { return birlesenPlan(haricSet, new Set()).toplam; }

  // 4. Tüm mümkün kilitli çiftleri bul
  const kilitliGruplar = {};
  adaylar.forEach(k => {
    if (k.camp.tip !== 'kilitli') return;
    const g = k.camp.grup;
    if (!kilitliGruplar[g]) kilitliGruplar[g] = [];
    kilitliGruplar[g].push(k);
  });

  function kilitliCiftler(list) {
    const esik = list[0].camp.esik||1;
    const mustR = optMustRol[list[0].camp.grup] || null;
    const ciftler = [];
    const hANY = list.every(k => !k.camp.rol || k.camp.rol === 'ANY');
    if (esik === 1) { list.forEach(k => ciftler.push([k])); return ciftler; }
    if (hANY) {
      for (let i = 0; i+esik <= list.length; i += esik) ciftler.push(list.slice(i, i+esik));
    } else {
      let kalan = [...list];
      while (kalan.length >= esik) {
        const H=new Set(), U=new Set(), cift=[], rest=[];
        for (const k of kalan) {
          const r = k.camp.rol||'ANY';
          if (!H.has(r) && !U.has(k.bi) && cift.length < esik) { cift.push(k); H.add(r); U.add(k.bi); }
          else rest.push(k);
        }
        if (cift.length === esik) {
          if (mustR && !cift.some(k => (k.camp.rol||'ANY') === mustR)) break; // zorunlu rol yok — geçersiz tur
          ciftler.push(cift); kalan = rest;
        } else break;
      }
    }
    return ciftler;
  }

  // 5. Greedy: Her adımda mevcut duruma göre en kârlı çifti seç
  const urunDurum = {}; // bi → { kilitliAtandi, birlesenGruplar }
  const sonSecimler = [];

  function atanabilir(k) {
    const d = urunDurum[k.bi]; if (!d) return true;
    if (k.camp.tip === 'kilitli') { if (d.ki || (d.bg && d.bg.size>0)) return false; }
    if (k.camp.tip === 'birlesen' && d.ki) return false;
    if (k.camp.tip === 'birlesen' && (k.camp.esik || 1) >= 2 && d.bgE && d.bgE.size > 0 && !d.bgE.has(k.camp.grup)) return false;   // V11.67: ürün başına tek eşikli ⎇ grup
    return true;
  }
  function ata(k) {
    if (!urunDurum[k.bi]) urunDurum[k.bi] = { ki: false, bg: new Set(), bgE: new Set() };
    if (k.camp.tip === 'kilitli') urunDurum[k.bi].ki = true;
    if (k.camp.tip === 'birlesen') { urunDurum[k.bi].bg.add(k.camp.grup); if ((k.camp.esik || 1) >= 2) urunDurum[k.bi].bgE.add(k.camp.grup); }
    sonSecimler.push(k);
  }

  // Mevcut atanmış kilitli ürün seti
  function kilitliAtanmisBiSet() {
    return new Set(Object.entries(urunDurum).filter(([,d]) => d.ki).map(([bi]) => parseInt(bi)));
  }

  // Greedy döngüsü: her turda mevcut duruma göre en kârlı çifti bul ve uygula
  let devam = true, _guvenlik = 0;
  while (devam && ++_guvenlik <= 500) {   // V11.20: sonsuz döngü emniyeti
    devam = false;
    let enIyi = null;

    // Mevcut kilitli atanmış ürünleri al
    const mevcutKilitli = kilitliAtanmisBiSet();

    Object.values(kilitliGruplar).forEach(list => {
      const atanabilirler = list.filter(k => atanabilir(k));
      if (!atanabilirler.length) return;
      const ciftler = kilitliCiftler(atanabilirler);
      const tutar = Math.max(...list.map(k => k.camp.tutar));

      ciftler.forEach(cift => {
        if (!cift.every(k => atanabilir(k))) return;
        const ciftBi = new Set(cift.map(k => k.bi));
        // Şu anki mevcut durumda birlesen potansiyeli
        const mevcutBP = birlesenPot(mevcutKilitli);
        // Bu çift eklenirse birlesen potansiyeli
        const yeniBP = birlesenPot(new Set([...mevcutKilitli, ...ciftBi]));
        const kayip = mevcutBP - yeniBP;
        const netKazanc = tutar - kayip;

        if (netKazanc > 0 && (!enIyi || netKazanc > enIyi.netKazanc)) {
          enIyi = { cift, netKazanc, tutar, kayip };
        }
      });
    });

    if (enIyi) {
      enIyi.cift.forEach(k => ata(k));
      devam = true; // bir sonraki turda tekrar dene
    }
  }

  // 6. Kalan ürünlere birleşen kampanyaları uygula (V11.67: eşikli gruplar ürün başına tek; bkz. birlesenPlan)
  birlesenPlan(kilitliAtanmisBiSet(), new Set()).atamalar.forEach(k => ata(k));

  // 7. Uygula
  if (!sonSecimler.length) {
    if (!sessiz) { _campToast('Uygulanabilir kampanya kombinasyonu bulunamadı.', 'info'); updateCartUI(); }
    return;
  }
  sonSecimler.forEach(s => {
    if (!basket[s.bi]._selectedCamps) basket[s.bi]._selectedCamps = {};
    basket[s.bi]._selectedCamps[s.ci] = true;
  });
  recalculateAllGroupCampaigns();
  if (sessiz) return;
  updateCartUI();

  const toplamDisc = basket.reduce((t,i) => t+(i._campDisc||0), 0);
  const fmtD = toplamDisc>=1000 ? (toplamDisc/1000).toFixed(toplamDisc%1000===0?0:1)+'k' : toplamDisc;
  _campToast('✨ En iyi kombinasyon seçildi — '+fmtD+''+_tlSym()+' kampanya indirimi', 'ok');
  haptic(30);
}


// ═══════════════════════════════════════════════════════════════
// ✨ ANINDA EN İYİ FİYAT ÖNERİSİ  (💳 Abaküs paneli — Rev 11.3)
// Mevcut "En İyi" motoru önizleme modunda çalıştırılır; sepet geri yüklenir, kullanıcıya YALNIZCA ÖNERİ gösterilir.
// "Uygula" ile gerçek seçim yapılır, "Geri al" ile önceki seçimlere dönülür. Elle yapılan seçimler asla sessizce ezilmez.
// Not: motor ⎇/🔒 kampanyalarını optimize eder; ❖ proje fiyatı seçiliyse öneri yalnızca daha düşük net fiyat varsa çıkar.
// ═══════════════════════════════════════════════════════════════
let _enIyiHesaplaniyor = false;
let _oneriSig = '', _oneriSonuc = null, _oneriGeri = null, _oneriUygSig = '';
function _sepetImza() {
  return basket.map(i => [i.kod, i.nakit, i.itemDisc || 0, i._projeNakit ?? '', Object.keys(i._selectedCamps || {}).filter(k => i._selectedCamps[k]).join(',')].join('|')).join(';')
    + '#' + discountType + ':' + discountAmount;
}
function _enIyiHesapla() {
  if (!basket.length || typeof structuredClone !== 'function') return null;
  const adayVar = basket.some(i => (i._campaigns || parseCampaigns(i.aciklama || '')).some(k =>
    (k.tip === 'birlesen' || k.tip === 'kilitli') && k.tutar > 0 && !(k.sonTarih && new Date() > k.sonTarih)));
  if (!adayVar) return null;
  let snap;
  try { snap = basket.map(i => structuredClone(i)); } catch (e) { return null; }
  _enIyiHesaplaniyor = true;
  const mevcut = Basket.nakitNet();
  const mevcutInd = basket.reduce((t, i) => t + (i._campDisc || 0), 0);
  let onerilen = mevcut, secim = [];
  try {
    optimizeCampaigns({ sessiz: true });
    onerilen = Basket.nakitNet();
    basket.forEach(i => { if ((i._campDisc || 0) > 0) secim.push({ urun: i.urun, tutar: i._campDisc }); });   // gerçek (paylaştırılmış) satır indirimi
  } catch (e) { console.warn('en iyi önizleme:', e); onerilen = mevcut; secim = []; }
  finally { basket.forEach((it, ix) => { Object.keys(it).forEach(k => delete it[k]); Object.assign(it, snap[ix]); }); _enIyiHesaplaniyor = false; }
  return { mevcut, onerilen, kazanc: Math.round(mevcut - onerilen), mevcutInd, secim };
}
function renderEnIyiOneri() {
  const el = document.getElementById('ab-oneri'); if (!el) return;
  const sig = _sepetImza();
  if (_oneriGeri && sig !== _oneriUygSig) _oneriGeri = null;           // sepet başka şekilde değişti → geri al artık geçersiz
  if (sig !== _oneriSig) { _oneriSig = sig; _oneriSonuc = _enIyiHesapla(); }
  const r = _oneriSonuc;
  const kutu = (renk, ic) => 'margin:10px 0;padding:11px 12px;border-radius:12px;border:1px solid ' + renk[0] + ';background:' + renk[1] + ';' + (ic || '');
  if (_oneriGeri) {
    el.innerHTML = '<div style="' + kutu(['#BBF7D0', '#F0FDF4']) + 'display:flex;align-items:center;gap:10px;justify-content:space-between">' +
      '<div style="font-size:.8rem;color:#166534"><b>✨ En iyi kombinasyon uygulandı</b><br>Net nakit: ' + fmt(Basket.nakitNet()) + '</div>' +
      '<button class="haptic-btn" style="padding:8px 12px;border-radius:9px;border:1px solid #86EFAC;background:#fff;font-weight:700;font-size:.78rem" onclick="enIyiGeriAl()">Geri al</button></div>';
    return;
  }
  if (!r) { el.innerHTML = ''; return; }
  if (r.kazanc >= 1) {
    const satirlar = r.secim.slice(0, 4).map(x => '<div style="display:flex;justify-content:space-between;gap:8px"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + _esc(x.urun) + '</span><b>−' + fmt(x.tutar) + '</b></div>').join('') +
      (r.secim.length > 4 ? '<div style="color:#92400E">+ ' + (r.secim.length - 4) + ' kampanya daha</div>' : '');
    el.innerHTML = '<div style="' + kutu(['#FDE68A', '#FFFBEB']) + '">' +
      '<div style="font-weight:800;font-size:.84rem;color:#92400E">✨ Anında en iyi fiyat önerisi</div>' +
      '<div style="font-size:.8rem;color:#78350F;margin-top:3px">Kampanyalar en iyi seçilirse net nakit <b>' + fmt(r.onerilen) + '</b> (şu an ' + fmt(r.mevcut) + ') — <b>' + fmt(r.kazanc) + ' daha avantajlı</b></div>' +
      '<div style="font-size:.74rem;color:#78350F;margin-top:6px;display:flex;flex-direction:column;gap:2px">' + satirlar + '</div>' +
      '<div style="font-size:.7rem;color:#A16207;margin-top:6px">Öneridir; uygulanana kadar sepetiniz değişmez. Uygulama, mevcut kampanya seçimlerinin yerine geçer.</div>' +
      '<button class="haptic-btn" style="margin-top:9px;width:100%;padding:10px;border-radius:10px;border:0;background:#16171B;color:#fff;font-weight:800;font-size:.84rem" onclick="enIyiUygula()">Öneriyi uygula</button></div>';
  } else if (r.mevcutInd > 0 || basket.some(i => i._projeNakit !== undefined)) {
    el.innerHTML = '<div style="' + kutu(['#BBF7D0', '#F0FDF4']) + 'font-size:.78rem;color:#166534">✓ Seçili kampanyalar/fiyat şu an en avantajlı kombinasyon.</div>';
  } else el.innerHTML = '';
}
// V11.14: önbellekli sonuç (sepet imzası değişmedikçe yeniden hesaplanmaz)
function _enIyiSonuc() {
  if (_enIyiHesaplaniyor) return null;
  const sig = _sepetImza();
  if (sig !== _oneriSig) { _oneriSig = sig; _oneriSonuc = _enIyiHesapla(); }
  return _oneriSonuc;
}
// Teklif Taslağı: en iyilenecek kampanya varken “En İyi” uygulanmadıysa uyarı bandı + buton vurgusu
function renderEnIyiUyari() {
  const el = document.getElementById('enyi-uyari'); if (!el) return;
  const btn = document.querySelector('.btn-en-iyi');
  const r = (basket.length && !_enIyiHesaplaniyor) ? _enIyiSonuc() : null;
  const var_ = !!(r && r.kazanc >= 1);
  if (btn) btn.classList.toggle('enyi-dikkat', var_);
  if (!var_) { el.innerHTML = ''; el.style.display = 'none'; return; }
  el.style.display = 'block';
  el.innerHTML = '<div class="enyi-bant"><span class="enyi-ik">✨</span><div class="enyi-tx"><b>Daha iyi fiyat var — ' + fmt(r.kazanc) + ' avantaj</b>' +
    '<small>Kampanyalar “En İyi” ile seçilmedi. Net nakit ' + fmt(r.mevcut) + ' → ' + fmt(r.onerilen) + '. Müşteriye en doğru fiyatı sunmak için uygulayın.</small></div>' +
    '<button class="haptic-btn enyi-uyg" onclick="optimizeCampaigns()">En İyi’yi uygula</button></div>';
}
// “Ödeme Seçenekleri” girişi: en iyilenecek bir şey varsa personeli uyarır (uygula / yine de devam)
function _enIyiSor(r) {
  return new Promise(res => {
    const ov = document.createElement('div');
    ov.className = 'enyi-ov';
    ov.innerHTML = '<div class="enyi-box" role="dialog" aria-modal="true"><div class="enyi-h">✨ Daha iyi fiyat mevcut</div>' +
      '<p>Bu sepette “En İyi” kampanya seçimi <b>uygulanmadı</b>. Uygulanırsa net nakit <b>' + fmt(r.onerilen) + '</b> olur (şu an ' + fmt(r.mevcut) + ') — müşteri için <b>' + fmt(r.kazanc) + ' daha avantajlı</b>.</p>' +
      '<button class="enyi-p" data-v="uygula">✨ En İyi’yi uygula ve devam et</button>' +
      '<button class="enyi-s" data-v="devam">Yine de mevcut seçimle devam et</button>' +
      '<button class="enyi-x" data-v="iptal">Vazgeç</button></div>';
    ov.addEventListener('click', e => { const v = e.target.dataset && e.target.dataset.v; if (v || e.target === ov) { ov.remove(); res(v || 'iptal'); } });
    document.body.appendChild(ov);
  });
}
async function openAbakusGuard() {
  try {
    if (basket.length && !_oneriGeri) {
      const r = _enIyiSonuc();
      if (r && r.kazanc >= 1) {
        const c = await _enIyiSor(r);
        if (c === 'iptal') return;
        if (c === 'uygula') optimizeCampaigns({ sessiz: true });
      }
    }
  } catch (e) { console.warn('en iyi kontrol:', e); }
  return openAbakus();
}
window.openAbakusGuard = openAbakusGuard; window.renderEnIyiUyari = renderEnIyiUyari;
function enIyiUygula() {
  let snap; try { snap = basket.map(i => structuredClone(i)); } catch (e) { snap = null; }
  optimizeCampaigns();
  if (snap) { _oneriGeri = { snap }; _oneriUygSig = _sepetImza(); }
  calcAbakus();
}
function enIyiGeriAl() {
  if (!_oneriGeri) return;
  const snap = _oneriGeri.snap; _oneriGeri = null;
  basket.forEach((it, ix) => { if (snap[ix]) { Object.keys(it).forEach(k => delete it[k]); Object.assign(it, snap[ix]); } });
  updateCartUI(); calcAbakus();
}
window.enIyiUygula = enIyiUygula; window.enIyiGeriAl = enIyiGeriAl;

// ═══════════════════════════════════════════════════════════════
// 🎁 BUNDLE TAVSİYE MOTORU  (⤚ operatörü tabanlı)
// ═══════════════════════════════════════════════════════════════
// Aksesuar ürününün Açıklama sütununa yazılan ⤚ etiketiyle
// sepetteki ürünlerle eşleştirme yapar. JSON şişmez — yazım
// yalnızca aksesuar tarafında, ana ürünlere dokunulmaz.
//
// Format:  ⤚KOŞUL|SİMGE
//   ⤚*|⌗           → Sepette herhangi ürün varsa öner (global)
//   ⤚CEP|✦         → Sepette "Cep Telefonu" gamı varsa öner
//   ⤚SM-A175F|⌗    → Sepette tam Kod = SM-A175F olan ürün varsa öner
// ═══════════════════════════════════════════════════════════════

// ─── Bundle koşul eşleştirici ────────────────────────────────────────────────
// Desteklenen format:
//   *                        → sepette herhangi ürün varsa (global)
//   Tv                       → sepette "Tv" gamı / adı geçen ürün varsa
//   Tv+CepTelefonu           → "Tv" VEYA "Cep Telefonu" (OR, + ile)
//   S26&CepTelefonu          → "S26" VE "Cep Telefonu" aynı üründe (AND, & ile)
//   ^55&Tv                   → ürün adı/kodu 55 ile BAŞLIYOR VE gam Tv (boyut eşleşmesi)
//   *~Adaptör~Epilasyon      → herkese ama bu gamlar sepette varsa gösterme
//
// ^ (şapka) operatörü — BAŞLANGIÇ eşleşmesi:
//   Ürün adı veya kodun başında (ya da QE/UE/SM gibi 2-3 harf prefixten sonra) arar.
//   Örn: ^55 → 55UT9740 ✓, QE55S90 ✓, 43UV9750 ✗, 65UV9750 ✗
//   Bu sayede '43UV9750' içindeki '50' ve '75' yanlış eşleşmesi engellenir.
//
// Eşleşme kuralları:
//   Kod   → TAM eşleşme (===) veya ^ ile başlangıç
//   Gam   → kısmi (includes)
//   Ürün  → kısmi (includes) veya ^ ile başlangıç
// ─────────────────────────────────────────────────────────────────────────────
function _bundleMatches(condition, basket) {
  if (!condition || !basket.length) return false;

  const cond = condition.trim();
  const ns = s => (s || '').toLowerCase().replace(/\s+/g, '');

  // ── [N≥X] / [N≤X] / [N>X] / [N<X] Nakit fiyat filtresi ─────────────────
  // Syntax: ⤚*[N≥10000]|⌗  →  sepette nakiti ≥10000 olan ürün varsa eşleş
  // Koşul: includePart veya tam cond içinde [N op sayı] formatı
  const priceFilterRe = /\[N([><=≥≤]+)(\d+)\]/g;
  let condWithoutFilter = cond;
  let priceFilters = [];
  let pm;
  while ((pm = priceFilterRe.exec(cond)) !== null) {
    const op  = pm[1];
    const val = parseInt(pm[2], 10);
    priceFilters.push({ op, val });
    condWithoutFilter = condWithoutFilter.replace(pm[0], '');
  }
  if (priceFilters.length > 0) {
    // Sepette fiyat koşulunu sağlayan en az bir ürün olmalı
    const priceOk = basket.some(item => {
      const nakit = item.nakit || item._nakitOrijinal || 0;
      return priceFilters.every(({ op, val }) => {
        if (op === '>=' || op === '≥') return nakit >= val;
        if (op === '<=' || op === '≤') return nakit <= val;
        if (op === '>')               return nakit >  val;
        if (op === '<')               return nakit <  val;
        if (op === '==' || op === '=')return nakit == val;
        return false;
      });
    });
    if (!priceOk) return false;
    // Fiyat koşulu geçti — geri kalan koşulu kontrol et
    condWithoutFilter = condWithoutFilter.trim();
    if (!condWithoutFilter || condWithoutFilter === '*') return true;
    // Devam — fiyat filtresi kaldırılmış cond ile normal eşleşme yap
    return _bundleMatches(condWithoutFilter, basket);
  }

  // ── ^ Başlangıç eşleşmesi ────────────────────────────────────────────────
  function startsWith(term, item) {
    const t = ns(term);
    const u = ns(item.urun);
    const k = ns(item.kod ?? '');
    if (u.startsWith(t)) return true;
    if (k.startsWith(t)) return true;
    const afterPrefix = k.replace(/^[a-z]{2,3}/, '');
    if (afterPrefix.startsWith(t)) return true;
    return false;
  }

  // ── Standart eşleşme (kısmi — includes) ──────────────────────────────────
  function includes(term, item) {
    const t = ns(term);
    return String(item.kod ?? '').toLowerCase() === t ||
           ns(item.gam).includes(t)  ||
           ns(item.urun).includes(t);
  }

  function termHits(rawTerm, bskt) {
    const isStart = rawTerm.startsWith('^');
    const term    = isStart ? rawTerm.slice(1) : rawTerm;
    return bskt.some(item => isStart ? startsWith(term, item) : includes(term, item));
  }

  // ── Hariç tutma: '~' ayracından sonra ────────────────────────────────────
  const tildeIdx = cond.indexOf('~');
  const includePart = tildeIdx >= 0 ? cond.slice(0, tildeIdx) : cond;
  const excludePart = tildeIdx >= 0 ? cond.slice(tildeIdx + 1) : '';

  if (excludePart) {
    const excTerms = excludePart.split('~').map(s => s.trim()).filter(Boolean);
    if (excTerms.some(t => termHits(t, basket))) return false;
  }

  if (includePart === '*') return true;

  // ── AND: '&' ile ayrılmış ─────────────────────────────────────────────────
  if (includePart.includes('&')) {
    const andTerms = includePart.split('&').map(s => s.trim()).filter(Boolean);
    return basket.some(item =>
      andTerms.every(rawTerm => {
        const isStart = rawTerm.startsWith('^');
        const term    = isStart ? rawTerm.slice(1) : rawTerm;
        return isStart ? startsWith(term, item) : includes(term, item);
      })
    );
  }

  // ── OR: '+' ile ayrılmış ──────────────────────────────────────────────────
  return includePart.split('+').map(s => s.trim()).filter(Boolean)
    .some(t => termHits(t, basket));
}

function _getBundleSuggestions() {
  if (!basket.length || !allProducts?.length) return [];
  // Sepetteki kodları string olarak tut (JSON'dan integer gelebilir)
  const basketKodlar = new Set(basket.map(i => String(i.kod ?? '').toLowerCase()));
  const results = [];

  allProducts.forEach((p, idx) => {
    const keys      = Object.keys(p);
    const bundleKey = keys.find(k => norm(k) === 'bundle') || '';   // önce Bundle sütunu
    const descKey   = keys.find(k => norm(k) === 'aciklama') || ''; // yoksa Açıklama'ya bak
    const gamKey    = keys.find(k => norm(k).includes('gam')) || '';
    const urunKey   = keys.find(k => norm(k) === 'urun') || '';

    // Bundle sütunu varsa onu kullan (temiz), yoksa Açıklama'daki ⤚ etiketlerine bak
    const bundleRaw = bundleKey ? (p[bundleKey] || '') : (p[descKey] || '');
    if (!bundleRaw.includes('⤚')) return;

    const segs = parseCampaigns(bundleRaw);
    const bundleSegs = segs.filter(s => s.tip === 'bundle');
    if (!bundleSegs.length) return;
    // Integer Kod → String'e zorla (JSON'dan sayı olarak gelebilir)
    if (basketKodlar.has(String(p.Kod ?? '').toLowerCase())) return;

    // Birden fazla ⤚ koşulu varsa (örn: ⤚CEP|✦⤚A17|⌗), herhangi biri eşleşirse öner
    const matched = bundleSegs.find(bs => _bundleMatches(bs.condition, basket));
    if (!matched) return;

    results.push({
      _idx: idx, urun: p[urunKey] || '', kod: String(p.Kod ?? ''),
      gam: p[gamKey] || '', nakit: parseFloat(p.Nakit) || 0,
      condition: matched.condition, icon: matched.icon,
    });
  });

  // Öncelik: tam kod eşleşmesi > gam eşleşmesi > global (*)
  // Özelden genele sırala — spesifik öneri öne çıkar
  results.sort((a, b) => {
    const score = r => {
      if (r.condition === '*') return 0;                                          // global → en son
      const cLow = r.condition.toLowerCase();
      // Tam kod eşleşmesi → en yüksek puan
      if (basket.some(i => String(i.kod??'').toLowerCase() === cLow)) return 10;
      // ^ başlangıç eşleşmesi içeren AND koşulları (örn: ^55&Tv) → yüksek
      if (r.condition.includes('^') && r.condition.includes('&')) return 8;
      // ^ operatörü var (boyut/model) → yüksek
      if (r.condition.includes('^')) return 7;
      // AND koşulu → orta-yüksek
      if (r.condition.includes('&')) return 6;
      // + OR koşulu (birden fazla gam) → orta
      if (r.condition.includes('+')) return 4;
      // Tek gam/ürün adı eşleşmesi → düşük-orta
      return 3;
    };
    return score(b) - score(a);
  });
  return results.slice(0, 8);
}

function checkUpsellOpportunities() {
  const container = document.getElementById('upsell-bar-container');
  if (!container) return;
  const suggestions = _getBundleSuggestions();

  if (!suggestions.length) {
    container.innerHTML = '';
    container.style.display = 'none';
    return;
  }
  container.style.display = 'block';

  const iconColor = { '⌗':'#6366f1','✦':'#0ea5e9','🔒':'#f59e0b','❖':'#8b5cf6' };
  const cards = suggestions.map(s => `
    <div class="bundle-pill" onclick="addToBasket(${s._idx})" title="Sepete ekle: ${s.urun}">
      <span class="bundle-pill-icon" style="color:${iconColor[s.icon]||'#6366f1'}">${s.icon||'⌗'}</span>
      <div class="bundle-pill-body">
        <span class="bundle-pill-urun">${s.urun}</span>
        ${s.gam ? `<span class="bundle-pill-gam">${s.gam}</span>` : ''}
      </div>
      ${s.nakit > 0 ? `<span class="bundle-pill-price">${fmt(s.nakit)}</span>` : ''}
      <span class="bundle-pill-add">＋</span>
    </div>`).join('');

  container.innerHTML = `
    <div class="bundle-bar-header">
      <span>🎁</span>
      <span class="bundle-bar-title">Birlikte alınabilir</span>
    </div>
    <div class="bundle-pills-row">${cards}</div>`;
}

window.optimizeCampaigns        = optimizeCampaigns;
window.checkUpsellOpportunities = checkUpsellOpportunities;

// ═══════════════════════════════════════════════════════════════
// 🔥 TREND + SEKMELİ NAVİGASYON
// ═══════════════════════════════════════════════════════════════

let _aktifMainTab = 'urunler';

// switchMainTab — tek tanım (aşağıdaki window.switchMainTab override kaldırıldı)
// ✅ Rev 9.2: window.renderKategoriGrid ataması kaldırıldı — renderKategoriGrid
// hiçbir yerde tanımlı değildi, bu satır her zaman boş bir no-op fonksiyon
// atıyordu (kod kirliliği, işlevsel etkisi yoktu).

// ═══════════════════════════════════════════════════════════════
// 🔥 TREND / VİTRİN FONKSİYONLARI
// ═══════════════════════════════════════════════════════════════

// Son 14 günde en çok blur/detay açılan ürünler
function _trendSkoru() {
  const onceki14 = new Date(Date.now() - 14*24*60*60*1000).toISOString().split('T')[0];
  const skorlar = {};
  if (window._fbAnalytics) {
    Object.values(window._fbAnalytics).forEach(rec => {
      if (!rec.products || (rec.date && rec.date < onceki14)) return;
      Object.entries(rec.products).forEach(([urun, cnt]) => {
        skorlar[urun] = (skorlar[urun] || 0) + cnt;
      });
    });
  }
  try {
    const local = JSON.parse(localStorage.getItem('analytics_local') || '{}');
    Object.entries(local).forEach(([gun, gunRec]) => {
      if (gun < onceki14) return;
      Object.values(gunRec).forEach(userRec => {
        if (!userRec.products) return;
        Object.entries(userRec.products).forEach(([urun, cnt]) => {
          skorlar[urun] = (skorlar[urun] || 0) + cnt;
        });
      });
    });
  } catch (e) { /* yoksay */ }

  if (!allProducts.length) return [];

  const keys0 = Object.keys(allProducts[0]);
  const urunKey = keys0.find(k => k.toLowerCase().replace(/\s/g,'') === 'urun') ||
                  keys0.find(k => k.toLowerCase().includes('ürün') || k.toLowerCase().includes('urun')) ||
                  keys0[1] || '';

  const analitikSonuc = allProducts
    .map(u => ({ u, urunAdi: u[urunKey] || '', addCnt: skorlar[u[urunKey] || ''] || 0 }))
    .filter(x => x.addCnt > 0)
    .sort((a, b) => b.addCnt - a.addCnt);

  // Analytics verisi varsa döndür
  if (analitikSonuc.length >= 3) return analitikSonuc;

  // Fallback: prim değerine göre sırala (analytics henüz oluşmamışsa)
  const primKey = keys0.find(k => k.toLowerCase() === 'prim') || '';
  const stokKey = keys0.find(k => k.toLowerCase() === 'stok') || '';
  return allProducts
    .filter(u => {
      const stok = stokKey ? parseFloat(u[stokKey]) : 1;
      return isNaN(stok) || stok > 0; // stok > 0 olanlar
    })
    .map(u => ({
      u,
      urunAdi: u[urunKey] || '',
      addCnt: 0,
      _prim: _urunPrimTL(u)
    }))
    .filter(x => x._prim > 0)
    .sort((a, b) => b._prim - a._prim)
    .slice(0, 20);
}

// Ürün nesnesinden nakit fiyatı al (sayı döner, fmt() KULLANMA)
function _nakitFiyat(u) {
  const keys = Object.keys(u);
  const k = keys.find(kk => kk.toLowerCase() === 'nakit') || '';
  return k ? (parseFloat(u[k]) || 0) : 0;
}

// Ürün nesnesinden prim al
function _primDeger(u) { return _urunPrimTL(u); }
// V12.8: ürün primi (₺) — PWA hesaplar (KDV'siz nakit × gam oranı; aktif tekil özel prim varsa o). Ayar yoksa Excel'deki Prim sütununa döner.
function _urunPrimTL(u) {
  try { const x = window.Prim && window.Prim.urunPrim ? window.Prim.urunPrim(u) : null; if (x != null && isFinite(x)) return x; } catch (_e) { /* eski değer */ }
  const keys = Object.keys(u || {}), k = keys.find(kk => kk.toLowerCase() === 'prim') || '';
  return k ? (parseFloat(u[k]) || 0) : 0;
}

// Prim sayısını okunabilir metne çevir
function _primStr(prim0) {
  if (!prim0 || prim0 <= 0) return '';
  const prim = (window.Prim && window.Prim.puan) ? window.Prim.puan(prim0) : prim0;   // V12.6: ₺ → puan (katsayı Admin'den)
  if (!prim || prim <= 0) return '';
  if (prim >= 1000) return (prim/1000).toFixed(prim%1000===0?0:1) + 'K puan';
  return Math.round(prim) + ' puan';
}

// Ürün adından marka önekini çıkar (kartlarda marka tekrar yazmasın)
function _temizAd(item) {
  const keys = Object.keys(item.u);
  const mk = keys.find(k => k.toLowerCase() === 'marka') || '';
  const marka = mk ? (item.u[mk] || '').trim() : '';
  let ad = item.urunAdi || '';
  if (marka && ad.toLowerCase().startsWith(marka.toLowerCase()))
    ad = ad.slice(marka.length).trim();
  return ad || item.urunAdi;
}

function _urunIdx(u) { return allProducts.indexOf(u); }

// Vitrin ürününü allProducts'ta bul
function _vitrinOi(v) {
  if (typeof v.productIdx === 'number' && v.productIdx >= 0) return v.productIdx;
  const keys0 = allProducts.length ? Object.keys(allProducts[0]) : [];
  const uk = keys0.find(k => k.toLowerCase() === 'urun') || '';
  return allProducts.findIndex(u =>
    (u[uk] || '').toLowerCase() === (v.urunAdi || '').toLowerCase()
  );
}

// ── Vitrin arama (admin) ────────────────────────────────────
let _vitrinSeciliIdx = -1;

function vitrinUrunAra(query) {
  const dropdown = document.getElementById('vitrin-urun-dropdown');
  if (!dropdown) return;
  const q = (query || '').trim().toLowerCase();
  if (!q || q.length < 2) {
    dropdown.style.display = 'none';
    _vitrinSeciliIdx = -1;
    return;
  }

  // allProducts henüz dolmadıysa bekle
  if (!allProducts.length) {
    dropdown.innerHTML = '<div class="vitrin-dd-item"><span class="vitrin-dd-ad" style="color:var(--text-3)">Ürün listesi yükleniyor…</span></div>';
    dropdown.style.display = 'block';
    return;
  }

  const keys0 = Object.keys(allProducts[0]);
  // Ürün sütununu bul — büyük/küçük harf ve boşluk toleranslı
  const urunKey = keys0.find(k => k.toLowerCase().replace(/\s/g,'') === 'urun') ||
                  keys0.find(k => k.toLowerCase().includes('ürün') || k.toLowerCase().includes('urun')) ||
                  keys0.find(k => k.toLowerCase() === 'product') || keys0[1] || '';
  const nakitKey = keys0.find(k => k.toLowerCase().replace(/\s/g,'') === 'nakit') || '';
  const notKey   = keys0.find(k => ['not','sipariş notu','aciklama','açıklama','note'].includes(k.toLowerCase())) || '';

  const hits = allProducts
    .map((u, idx) => ({ u, idx }))
    .filter(({ u }) => (u[urunKey] || '').toLowerCase().includes(q))
    .slice(0, 15);

  if (!hits.length) {
    dropdown.innerHTML = '<div class="vitrin-dd-item"><span class="vitrin-dd-ad" style="color:var(--text-3)">Sonuç yok</span></div>';
    dropdown.style.display = 'block';
    return;
  }

  dropdown.style.display = 'block';
  // Veriyi JS dizisinde sakla — inline JS/tırnak sorunları tamamen önlenir
  dropdown._vitrinHits = hits.map(({ u, idx }) => ({
    idx,
    ad:    u[urunKey] || '',
    nakit: nakitKey ? (parseFloat(u[nakitKey]) || 0) : 0,
    not:   notKey ? (u[notKey] || '') : '',
  }));
  dropdown.innerHTML = dropdown._vitrinHits.map((item, i) => `
    <div class="vitrin-dd-item" data-i="${i}">
      <span class="vitrin-dd-ad">${item.ad}</span>
      ${item.nakit > 0 ? `<span class="vitrin-dd-fiyat">${fmt(item.nakit)}</span>` : ''}
    </div>`).join('');
  // Event delegation — tek listener, hiç inline JS yok
  dropdown.onclick = function(e) {
    const row = e.target.closest('.vitrin-dd-item');
    if (!row) return;
    const i = parseInt(row.dataset.i);
    const hit = dropdown._vitrinHits[i];
    if (hit) vitrinUrunSec(hit.idx, hit.ad, hit.nakit, hit.not);
  };
}

function vitrinUrunSec(idx, urunAdi, nakit, not) {
  _vitrinSeciliIdx = typeof idx === 'number' ? idx : parseInt(idx) || -1;
  const g = id => document.getElementById(id);

  const inp = g('vitrin-urun-input');
  if (inp) {
    inp.value = urunAdi || '';
    inp.style.borderColor = '#16a34a';
    inp.style.background  = '#f0fdf4';
    setTimeout(() => { inp.style.borderColor = ''; inp.style.background = ''; }, 1500);
  }
  const fiyatInp = g('vitrin-fiyat-input');
  if (fiyatInp && nakit > 0) fiyatInp.value = nakit;

  const acInp = g('vitrin-aciklama-input');
  if (acInp) acInp.value = not || '';

  // Dropdown'ı kapat
  const dd = g('vitrin-urun-dropdown');
  if (dd) dd.style.display = 'none';

  // Toast
  if (typeof _campToast === 'function') {
    const ad = (urunAdi || '').slice(0, 28) + ((urunAdi||'').length > 28 ? '…' : '');
    _campToast('✓ ' + ad + ' seçildi', 'ok');
  }
}
window.vitrinUrunSec = vitrinUrunSec;

// ── Trend Kartlar — ana ekran yatay scroll ──────────────────
function renderTrendCards() {
  const container = document.getElementById('trend-cards');
  if (!container) return;

  const vitrinAktif = _vitrinUrunler.filter(v => v.aktif !== false);
  const trendLimit  = vitrinAktif.length > 0 ? 6 : 12;
  const trendData   = _trendSkoru().slice(0, trendLimit);

  if (!vitrinAktif.length && !trendData.length) {
    // Fallback: puan sıralamasıyla göster
    const keys0 = allProducts.length ? Object.keys(allProducts[0]) : [];
    const urunKey = keys0.find(k => k.toLowerCase().replace(/\s/g,'') === 'urun') ||
                    keys0.find(k => k.toLowerCase().includes('urun')) || keys0[1] || '';
    const primKey = keys0.find(k => k.toLowerCase() === 'prim') || '';
    const stokKey = keys0.find(k => k.toLowerCase() === 'stok') || '';
    const fallback = allProducts
      .filter(u => {
        const prim = _urunPrimTL(u);
        const stok = stokKey ? parseFloat(u[stokKey]) : 1;
        return prim > 0 && (isNaN(stok) || stok > 0);
      })
      .sort((a, b) => _urunPrimTL(b) - _urunPrimTL(a))
      .slice(0, 8);

    if (!fallback.length) {
      document.getElementById('trend-panel')?.classList.add('search-active');
      return;
    }
    const subEl = document.getElementById('trend-date-range');
    if (subEl) subEl.textContent = 'yüksek puan';

    container.innerHTML = fallback.map(u => {
      const oi    = allProducts.indexOf(u);
      const ad    = u[urunKey] || '';
      const nakit = _nakitFiyat(u);
      const prim  = _primDeger(u);
      const primT = _primStr(prim);
      return `<div class="trend-card"
        onclick="switchMainTab('urunler');setTimeout(()=>{const s=document.getElementById('search');if(s){s.value=${JSON.stringify(ad.split(' ').slice(0,3).join(' '))};filterData();}},100)">
        <div class="trend-rank" style="color:#b45309">★</div>
        <div class="trend-card-name">${ad}</div>
        <div class="trend-card-meta">
          ${nakit > 0 ? `<span class="trend-card-price">${fmt(nakit)}</span>` : ''}
        </div>
        ${primT ? `<div style="font-size:.58rem;color:#b45309;font-weight:700;margin:1px 0 2px">${primT}</div>` : ''}
        <button class="trend-card-add haptic-btn"
          onclick="event.stopPropagation();${oi >= 0 ? 'vitrinSepeteEkle(' + oi + ')' : ''}"
          title="Sepete ekle">+ Sepete</button>
      </div>`;
    }).join('');
    return;
  }
  const subEl = document.getElementById('trend-date-range');
  if (subEl) subEl.textContent = 'son 14 gün';

  // Vitrin Şampiyonları kartları — premium açık altın/amber tema
  const vitrinHtml = vitrinAktif.map(v => {
    const oi    = _vitrinOi(v);
    const prim  = oi >= 0 ? _primDeger(allProducts[oi]) : 0;
    const primT = _primStr(prim);
    return `<div class="trend-card vitrin-card"
      onclick="switchMainTab('urunler');setTimeout(()=>{const s=document.getElementById('search');if(s){s.value=${JSON.stringify(v.urunAdi.split(' ').slice(0,3).join(' '))};filterData();}},100)">
      <div class="trend-rank" style="font-size:.62rem;font-weight:900;color:#d97706">🛍️</div>
      <div class="trend-card-name">${v.urunAdi}</div>
      <div class="trend-card-meta">
        <span class="trend-card-price">${fmt(v.fiyat)}</span>
        ${primT ? `<span class="trend-card-score">${primT}</span>` : ''}
      </div>
      ${v.aciklama ? `<div style="font-size:.59rem;color:#78716c;line-height:1.3;margin:2px 0 4px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical">${v.aciklama}</div>` : ''}
      <button class="trend-card-add haptic-btn"
        onclick="event.stopPropagation();${oi >= 0 ? 'vitrinSepeteEkle(' + oi + ')' : ''}"
        title="Sepete ekle">＋ Ekle</button>
    </div>`;
  }).join('');

  // Popüler ürün kartları — isim + fiyat + prim
  const trendHtml = trendData.map((item, i) => {
    const rank    = i + 1;
    const rankCls = rank <= 3 ? 'rank-' + rank : '';
    const oi      = _urunIdx(item.u);
    const gorAd   = _temizAd(item);
    const nakit   = _nakitFiyat(item.u);
    const prim    = _primDeger(item.u);
    const primT   = _primStr(prim);
    return `<div class="trend-card"
      onclick="switchMainTab('urunler');setTimeout(()=>{
        const s=document.getElementById('search');
        if(s){s.value=${JSON.stringify(item.urunAdi.split(' ').slice(0,3).join(' '))};filterData();}
      },100)">
      <div class="trend-rank ${rankCls}">#${rank}</div>
      <div class="trend-card-name">${gorAd}</div>
      <div class="trend-card-meta">
        ${nakit > 0 ? `<span class="trend-card-price">${fmt(nakit)}</span>` : ''}
        ${item.addCnt > 0 ? `<span class="trend-card-score">${item.addCnt}×</span>` : ''}
      </div>
      ${primT ? `<div style="font-size:.57rem;color:#b45309;font-weight:700;margin:1px 0 4px;background:#fffbeb;padding:1px 6px;border-radius:5px;display:inline-block">${primT}</div>` : ''}
      <button class="trend-card-add haptic-btn"
        onclick="event.stopPropagation();${oi >= 0 ? 'vitrinSepeteEkle(' + oi + ')' : ''}"
        title="Sepete ekle">＋ Ekle</button>
    </div>`;
  }).join('');

  container.innerHTML = vitrinHtml + trendHtml;
}

// ── Kampanya Sekmesi Tam Liste ───────────────────────────────
function renderTrendFullList() {
  const container = document.getElementById('trend-full-list');
  if (!container) return;

  const vitrinAktif = _vitrinUrunler.filter(v => v.aktif !== false);
  const trendData   = _trendSkoru().slice(0, 20);

  if (!vitrinAktif.length && !trendData.length) {
    // Prim'e göre fallback göster — her zaman bir şey çıksın
    const keys0 = allProducts.length ? Object.keys(allProducts[0]) : [];
    const urunKey = keys0.find(k => k.toLowerCase().replace(/\s/g,'') === 'urun') ||
                    keys0.find(k => k.toLowerCase().includes('urun')) || keys0[1] || '';
    const primKey = keys0.find(k => k.toLowerCase() === 'prim') || '';
    const stokKey = keys0.find(k => k.toLowerCase() === 'stok') || '';
    const fallback = allProducts
      .filter(u => {
        const stok = stokKey ? parseFloat(u[stokKey]) : 1;
        const prim = _urunPrimTL(u);
        return prim > 0 && (isNaN(stok) || stok > 0);
      })
      .sort((a, b) => _urunPrimTL(b) - _urunPrimTL(a))
      .slice(0, 12);

    if (!fallback.length) {
      container.innerHTML = `<div style="grid-column:1/-1;padding:32px 16px;text-align:center">
        <div style="font-size:2rem;margin-bottom:8px">🛍️</div>
        <div style="font-size:.78rem;color:var(--text-3);line-height:1.6">
          Admin panelinden vitrin ürünü ekleyin.
        </div>
      </div>`;
      return;
    }

    container.innerHTML =
      `<div style="grid-column:1/-1;display:flex;align-items:center;gap:8px;margin-bottom:4px">
        <span style="font-size:.72rem;font-weight:800;color:var(--text-1)">🏆 ${(window.Prim && window.Prim.sozluk) ? window.Prim.sozluk.yuksekUrun : 'Yüksek Puanlı Ürünler'}</span>
        <span style="font-size:.60rem;color:var(--text-3)">puan sıralaması</span>
      </div>` +
      fallback.map(u => {
        const oi    = allProducts.indexOf(u);
        const ad    = u[urunKey] || '';
        const nakit = _nakitFiyat(u);
        const prim  = _primDeger(u);
        const primT = _primStr(prim);
        return `<div class="trend-full-card">
          <div class="trend-full-rank" style="color:#b45309">★</div>
          <div class="trend-full-name">${ad}</div>
          ${nakit > 0 ? `<div class="trend-full-price">${fmt(nakit)}</div>` : ''}
          ${primT ? `<div class="trend-full-meta" style="color:#b45309;font-weight:700">${primT}</div>` : ''}
          <button class="trend-full-add haptic-btn"
            onclick="${oi >= 0 ? 'vitrinSepeteEkle(' + oi + ')' : ''}">🛒 Sepete Ekle</button>
        </div>`;
      }).join('');
    return;
  }

  let html = '';

  // Vitrin Şampiyonları
  if (vitrinAktif.length) {
    html += `<div style="grid-column:1/-1;display:flex;align-items:center;gap:8px;margin-bottom:4px">
      <span style="font-size:.72rem;font-weight:800;color:var(--text-1)">🛍️ Vitrin Şampiyonları</span>
      <span style="font-size:.60rem;color:var(--text-3)">admin seçimi</span>
    </div>`;
    html += vitrinAktif.map(v => {
      const oi    = _vitrinOi(v);
      const prod  = (oi >= 0 && oi < allProducts.length) ? allProducts[oi] : null;
      const prim  = prod ? _primDeger(prod) : 0;
      const primT = _primStr(prim);
      return `<div class="trend-full-card vitrin-full-card" style="border-left:3px solid #7c3aed">
        <div class="trend-full-rank" style="color:#7c3aed">🛍️</div>
        <div class="trend-full-name">${v.urunAdi}</div>
        <div class="trend-full-price">${fmt(v.fiyat)}</div>
        ${primT ? `<div class="trend-full-meta" style="color:#b45309;font-weight:700">${primT}</div>` : ''}
        ${v.kampanya ? `<div class="trend-full-meta" style="color:#92400e">${v.kampanya}</div>` : ''}
        ${v.aciklama ? `<div style="font-size:.66rem;color:var(--text-2);line-height:1.4;margin-top:2px">${v.aciklama}</div>` : ''}
        <button class="trend-full-add haptic-btn"
          onclick="${oi >= 0 ? 'vitrinSepeteEkle(' + oi + ')' : ''}">🛒 Sepete Ekle</button>
      </div>`;
    }).join('');
  }

  // Popüler Ürünler
  if (trendData.length) {
    html += `<div style="grid-column:1/-1;display:flex;align-items:center;gap:8px;
      margin-top:${vitrinAktif.length ? '12px' : '0'};margin-bottom:4px">
      <span style="font-size:.72rem;font-weight:800;color:var(--text-1)">🔥 Popüler Ürünler</span>
      <span style="font-size:.60rem;color:var(--text-3)">son 14 gün</span>
    </div>`;
    html += trendData.map((item, i) => {
      const rank    = i + 1;
      const rankCls = rank <= 3 ? 'rank-' + rank : '';
      const oi      = _urunIdx(item.u);
      const gorAd   = _temizAd(item);
      const nakit   = _nakitFiyat(item.u);
      const prim    = _primDeger(item.u);
      const primT   = _primStr(prim);
      return `<div class="trend-full-card">
        <div class="trend-full-rank ${rankCls}">#${rank}</div>
        <div class="trend-full-name">${gorAd}</div>
        ${nakit > 0 ? `<div class="trend-full-price">${fmt(nakit)}</div>` : ''}
        <div class="trend-full-meta">
          ${item.addCnt > 0 ? item.addCnt + '× görüntülendi' : ''}
          ${primT ? (item.addCnt > 0 ? ' · ' : '') + primT : ''}
        </div>
        <button class="trend-full-add haptic-btn"
          onclick="${oi >= 0 ? 'vitrinSepeteEkle(' + oi + ')' : ''}">🛒 Sepete Ekle</button>
      </div>`;
    }).join('');
  }

  container.innerHTML = html;
}

// ── window export ───────────────────────────────────────────

// ── Vitrin ürününü sepete ekle ve sepeti aç ─────────────────
// addToBasket + toggleCart açar, abaküse yönlendirmez (kullanıcı seçer)
function vitrinSepeteEkle(oi) {
  if (oi < 0 || oi >= allProducts.length) {
    _campToast('Ürün listede bulunamadı.', 'warn');
    return;
  }
  addToBasket(oi);
  // Sepet modalını aç
  setTimeout(() => {
    const cart = document.getElementById('cart-modal');
    if (cart && !cart.classList.contains('open')) {
      cart.style.display = 'flex';
      cart.classList.add('open');
      updateCartUI();
    }
  }, 120);
  haptic(22);
}
window.vitrinSepeteEkle = vitrinSepeteEkle;

window.renderTrendCards    = renderTrendCards;
window.renderTrendFullList = renderTrendFullList;
window.vitrinUrunAra       = vitrinUrunAra;
window.vitrinUrunSec       = vitrinUrunSec;

// ═══════════════════════════════════════════════════════════════
// 🛍️ VİTRİN (KAMPANYA ÜRÜNLERİ) YÖNETİMİ
// ═══════════════════════════════════════════════════════════════

async function saveVitrinUrun() {
  const urunAdi  = document.getElementById('vitrin-urun-input')?.value?.trim();
  const fiyat    = parseFloat(document.getElementById('vitrin-fiyat-input')?.value || '0');
  const kampanya = document.getElementById('vitrin-kampanya-input')?.value?.trim() || '';
  const aciklama = document.getElementById('vitrin-aciklama-input')?.value?.trim() || '';

  if (!urunAdi) { _campToast('Ürün adı girilmedi.', 'warn'); return; }
  if (!fiyat)   { _campToast('Fiyat girilmedi.', 'warn'); return; }

  // Dropdown'dan seçilmemişse isim ile eşleştir
  let productIdx = _vitrinSeciliIdx;
  if (productIdx < 0 && allProducts.length) {
    const keys0 = Object.keys(allProducts[0]);
    const urunKey = keys0.find(k => k.toLowerCase().replace(/\s/g,'') === 'urun') ||
                    keys0.find(k => k.toLowerCase().includes('urun')) || keys0[1] || '';
    productIdx = allProducts.findIndex(u =>
      (u[urunKey] || '').toLowerCase() === urunAdi.toLowerCase()
    );
  }

  try {
    await setDoc(doc(_db, 'vitrin', 'vitrin_' + Date.now()), {
      urunAdi, fiyat, kampanya, aciklama, productIdx,
      aktif: true,
      ts: serverTimestamp(),
      ekleyen: currentUser?.Email || '-'
    });
    ['vitrin-urun-input','vitrin-fiyat-input','vitrin-kampanya-input','vitrin-aciklama-input']
      .forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
    const dd = document.getElementById('vitrin-urun-dropdown');
    if (dd) dd.style.display = 'none';
    _vitrinSeciliIdx = -1;
    _campToast('Vitrine eklendi! 🛍️', 'ok');
    fetchVitrinOnce(true);
  } catch(e) {
    _campToast('Kayıt hatası: ' + e.message, 'warn');
  }
}

async function deleteVitrinUrun(id) {
  try { await deleteDoc(doc(_db, 'vitrin', id)); await fetchVitrinOnce(true); }
  catch(e) { console.warn('vitrin sil:', e); }
}

async function toggleVitrinUrun(id, aktif) {
  try { await updateDoc(doc(_db, 'vitrin', id), { aktif: !aktif }); await fetchVitrinOnce(true); }
  catch(e) { console.warn('vitrin toggle:', e); }
}

function renderAdminVitrinList() {
  const el = document.getElementById('admin-vitrin-list');
  if (!el) return;
  if (!_vitrinUrunler.length) {
    el.innerHTML = '<div class="admin-empty">Henüz vitrin ürünü yok.</div>';
    return;
  }
  el.innerHTML = _vitrinUrunler.map(v => `
    <div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--border)">
      <div style="flex:1;min-width:0">
        <div style="font-size:.76rem;font-weight:700;color:var(--text-1)">${v.urunAdi}</div>
        <div style="font-size:.65rem;color:var(--text-3)">
          ${fmt(v.fiyat)}${_tlSym()}${v.kampanya ? ' · ' + v.kampanya : ''}
        </div>
      </div>
      <button onclick="toggleVitrinUrun('${v.id}', ${v.aktif !== false})"
        style="font-size:.62rem;padding:3px 8px;border-radius:6px;border:1px solid var(--border);
          background:${v.aktif !== false ? '#dcfce7' : '#f1f5f9'};
          color:${v.aktif !== false ? '#15803d' : '#64748b'};cursor:pointer;font-family:inherit">
        ${v.aktif !== false ? '✓ Aktif' : '○ Pasif'}
      </button>
      <button onclick="deleteVitrinUrun('${v.id}')"
        style="font-size:.62rem;padding:3px 8px;border-radius:6px;border:1px solid #fca5a5;
          background:#fee2e2;color:#dc2626;cursor:pointer;font-family:inherit">🗑</button>
    </div>`).join('');
}

// ═══════════════════════════════════════════════════════════════
// 📦 SİPARİŞ BİLDİRİM BARI — Tüm kullanıcılara görünür
// ═══════════════════════════════════════════════════════════════

function renderSiparisBildirimBar() {
  const BAR_ID = 'siparis-bildirim-bar';
  let bar = document.getElementById(BAR_ID);

  if (!bar) {
    const searchEl = document.querySelector('.search-container');
    if (!searchEl) return;
    bar = document.createElement('div');
    bar.id = BAR_ID;
    searchEl.insertAdjacentElement('afterend', bar);
  }

  // Admin için gizle — admin paneli zaten yeterli
  if (isAdmin()) { bar.style.display = 'none'; return; }

  // Hafif hesaplama — sadece mevcut proposals array kullanılır, ağ isteği yok
  try {
    const me         = currentUser?.Email || '';
    const bugun      = new Date().toISOString().slice(0, 10);
    const haftaOnce  = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const benimler   = (proposals || []).filter(p => p.user === me);
    const bugunTeklif = benimler.filter(p => _tarih(p.ts) === bugun).length;
    const bugunSatis  = benimler.filter(p => p.durum === 'satisDondu' && (_tarih(p.archivedAt) || _tarih(p.ts)) === bugun).length;
    const haftaTeklif = benimler.filter(p => _tarih(p.ts) >= haftaOnce && _tarih(p.ts) !== '').length;
    const haftaSatis  = benimler.filter(p => p.durum === 'satisDondu' && (_tarih(p.archivedAt) || _tarih(p.ts)) >= haftaOnce).length;
    const donusum     = haftaTeklif > 0 ? Math.round((haftaSatis / haftaTeklif) * 100) : 0;

    let emoji, mesaj, alt = '', renk;
    if      (bugunSatis >= 3) { emoji='🔥'; renk='#15803d'; mesaj=`Bugün ${bugunSatis} satış kapattın!`; alt='Harika performans!'; }
    else if (bugunSatis === 2) { emoji='💪'; renk='#1d4ed8'; mesaj=`Bugün ${bugunSatis} satış`; alt='Bir tane daha!'; }
    else if (bugunSatis === 1) { emoji='✅'; renk='#0369a1'; mesaj='Bugün 1 satış yaptın'; alt='İkinciye ulaş!'; }
    else if (bugunTeklif >= 2) { emoji='⚡'; renk='#b45309'; mesaj=`${bugunTeklif} aktif teklif`; alt='Birini satışa dönüştür!'; }
    else if (haftaSatis > 0)   { emoji='📈'; renk='#0369a1'; mesaj=`Bu hafta ${haftaSatis} satış · %${donusum} dönüşüm`; alt='Bugün yeni teklif oluştur!'; }
    else if (haftaTeklif > 0)  { emoji='🎯'; renk='#7c3aed'; mesaj=`${haftaTeklif} teklif takipte`; alt='Satışa dönüştürmek için ara!'; }
    else                       { emoji='🚀'; renk='#7c3aed'; mesaj='İlk teklifini oluştur!'; alt='Bugün bir müşteri kazan.'; }

    bar.style.display = 'block';
    bar.innerHTML = `<div style="display:flex;align-items:center;gap:10px;
      background:var(--surface-2);border-bottom:1px solid var(--border);
      padding:7px 13px;font-size:.66rem;line-height:1.4;">
      <span style="font-size:1.05rem;flex-shrink:0">${emoji}</span>
      <div style="flex:1;min-width:0">
        <div style="font-weight:700;color:${renk}">${mesaj}</div>
        ${alt ? `<div style="color:var(--text-3);font-size:.60rem;margin-top:1px">${alt}</div>` : ''}
      </div>
      ${haftaTeklif > 0 ? `<span style="font-size:.58rem;color:var(--text-3);flex-shrink:0;text-align:right">${haftaTeklif} teklif<br>7 gün</span>` : ''}
    </div>`;
  } catch(e) { bar.style.display = 'none'; }
}

// ═══════════════════════════════════════════════════════════════
// 🔥 TREND VE VİTRİN RENDER — Yeniden yazım
// ═══════════════════════════════════════════════════════════════


// switchMainTab — tek ve kesin tanım
function switchMainTab(tab) {
  _aktifMainTab = tab;

  // Tüm sekme içeriklerini gizle/göster — display:none/block doğrudan
  ['urunler','trend'].forEach(t => {
    const el = document.getElementById('tab-' + t);
    if (!el) return;
    el.style.cssText = el.style.cssText.replace(/display\s*:\s*[^;]+;?/gi, '');
    el.style.display = (t === tab) ? 'block' : 'none';
  });

  // Buton aktif sınıfı
  document.querySelectorAll('.tab-btn[data-tab]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });

  // Trend sekmesi içeriğini doldur
  if (tab === 'trend') {
    // allProducts henüz dolmamışsa kısa bekleme
    if (!allProducts.length) {
      const container = document.getElementById('trend-full-list');
      if (container) container.innerHTML =
        '<div style="grid-column:1/-1;padding:32px;text-align:center;color:var(--text-3);font-size:.78rem">Ürün listesi yükleniyor…</div>';
      setTimeout(() => { if (_aktifMainTab === 'trend') renderTrendFullList(); }, 1500);
    } else {
      renderTrendFullList();
    }
  }

  // Arama kutusunu temizle
  if (tab !== 'urunler') {
    const s = document.getElementById('search');
    if (s && s.value) { s.value = ''; filterData(); }
  }

  // Ana ekran trend paneli gizle/göster
  const tp = document.getElementById('trend-panel');
  if (tp) tp.classList.toggle('search-active', tab !== 'urunler');

  haptic(8);
}
window.switchMainTab = switchMainTab;

// ═══════════════════════════════════════════════════════════════
// 📊 MY STATS — Personel Performans Dashboard (BTB / BTS / Gamification)
// ═══════════════════════════════════════════════════════════════

// ── Daily Stats: Atomic Increment ───────────────────────────────
// Her satış veya sepet oluşturmada `users/{email}/daily_stats` dokümanını günceller.
// Tüm logları okumak yerine tek doküman okuyarak performans gösterilebilir.
async function incrementDailyStat(field, value = 1) {
  if (!currentUser || !_db) return;
  const today = new Date().toISOString().split('T')[0];
  const ref = doc(_db, 'users', currentUser.Email, 'daily_stats', today);
  try {
    await setDoc(ref, {
      personelId:  currentUser.Email,
      personelAd:  currentUser.Ad || currentUser.Email.split('@')[0],
      tarih:       today,
      magazaTipi:  getMagazaTipi(),
      [field]:     increment(value),
      lastUpdate:  serverTimestamp()
    }, { merge: true });
  } catch (e) { console.warn('incrementDailyStat:', e); }
}
window.incrementDailyStat = incrementDailyStat;

// ── Haftanın Yıldızı + Tam Sıralama ──────────────────────────
async function fetchWeeklyStar() {
  if (!_db) return null;
  try {
    const haftaOnceTar = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const dsSnap = await getDocs(query(collectionGroup(_db, 'daily_stats'), where('tarih', '>=', haftaOnceTar)));

    const counts = {};
    dsSnap.docs.forEach(d => {
      const pathParts = d.ref.path.split('/');
      const email = pathParts[1]; if (!email) return;
      const sd = d.data();
      if (!counts[email]) counts[email] = { satis:0, blur:0, teklif:0, magazaTipi: sd.magazaTipi||'' };
      counts[email].satis  += sd.satis_sayisi || 0;
      counts[email].blur   += sd.blur_count   || 0;
      counts[email].teklif += sd.teklif_count || 0;
      if (!counts[email].magazaTipi && sd.magazaTipi) counts[email].magazaTipi = sd.magazaTipi;
    });

    if (!Object.keys(counts).length) return null;

    const ranked = Object.entries(counts)
      .sort((a,b) => b[1].satis - a[1].satis)
      .map(([email, data], i) => ({
        email, count: data.satis, blur: data.blur,
        teklif: data.teklif, magazaTipi: data.magazaTipi, rank: i+1
      }));

    // Mağaza bazlı lig
    const magazaMap = {};
    ranked.forEach(r => {
      const m = (r.magazaTipi||'BELIRSIZ').toUpperCase();
      if (!magazaMap[m]) magazaMap[m] = { satis:0, kisi:0 };
      magazaMap[m].satis += r.count;
      magazaMap[m].kisi++;
    });
    const magazaLigi = Object.entries(magazaMap)
      .sort((a,b) => b[1].satis - a[1].satis)
      .map(([mag, data]) => ({ mag, ...data, ortSatis: data.kisi > 0 ? +(data.satis/data.kisi).toFixed(1) : 0 }));

    // Mikro rozetler
    const kapanisUstasi  = ranked.filter(r=>r.teklif>0).sort((a,b)=>(b.count/b.teklif)-(a.count/a.teklif))[0];
    const teklifCanavarı = [...ranked].sort((a,b)=>b.teklif-a.teklif)[0];
    const sepetSihirbazi = ranked.filter(r=>r.blur>0).sort((a,b)=>(b.teklif/b.blur)-(a.teklif/a.blur))[0];

    return {
      email: ranked[0]?.email, count: ranked[0]?.count,
      ranked, total: ranked.length,
      magazaLigi,
      rozetler: { kapanisUstasi, teklifCanavarı, sepetSihirbazi }
    };
  } catch(e) { console.warn('fetchWeeklyStar:', e); return null; }
}

// ── MyStats Modal Aç ──────────────────────────────────────────
async function openMyStats() {
  haptic(18);
  const modal = document.getElementById('mystats-modal');
  if (!modal) return;
  modal.style.display = 'flex';
  modal.classList.add('open');
  renderMyStats();
}
window.openMyStats = openMyStats;

function closeMyStats() {
  const modal = document.getElementById('mystats-modal');
  if (modal) { modal.classList.remove('open'); modal.style.display = 'none'; }
}
window.closeMyStats = closeMyStats;

// ── Ana render fonksiyonu ─────────────────────────────────────
// ── Aktif dönem seçimi (segmented control state) ────────────
let _myStatsCache = null;    // hesaplanan ham veriler
let _myStatsPeriod = 'hafta'; // 'bugun' | 'hafta' | 'ay'

async function renderMyStats() {
  const container = document.getElementById('mystats-body');
  if (!container) return;
  // V12.15: yeni Performansım (performans.js) — yönetici yayını (meta/analizPaylasim) üzerinden
  if (window.Performans && window.Performans.ac) return window.Performans.ac(false);
  container.innerHTML = '<div class="mystats-loading">⏳ Yükleniyor…</div>';

  const me  = currentUser?.Email || '';
  const ad  = currentUser?.Ad || me.split('@')[0];
  const now = new Date();
  const bugun     = now.toISOString().slice(0, 10);
  const haftaOnce = new Date(now - 7  * 86400000).toISOString().slice(0, 10);
  const ayOnce    = new Date(now - 30 * 86400000).toISOString().slice(0, 10);

  const benimler = (proposals || []).filter(p => p.user === me);
  const blurData = await _getMyBlurStats(me);
  const dun = new Date(now - 86400000).toISOString().slice(0, 10);

  // daily_stats'tan doğrudan satis_sayisi oku (dün dahil)
  let dsStats = { bugun: 0, hafta: 0, ay: 0, dun: 0, dunTeklif: 0 };
  try {
    if (_db && me) {
      const dsSnap = await getDocs(query(
        collection(_db, 'users', me, 'daily_stats'), where('tarih', '>=', ayOnce)
      ));
      dsSnap.docs.forEach(d => {
        const sd = d.data(); const tarih = sd.tarih || d.id; const s = sd.satis_sayisi || 0;
        dsStats.ay += s;
        if (tarih >= haftaOnce) dsStats.hafta += s;
        if (tarih === bugun)    dsStats.bugun  += s;
        if (tarih === dun)    { dsStats.dun     = s; dsStats.dunTeklif = sd.teklif_sayisi || 0; }
      });
    }
  } catch(e) { console.warn('renderMyStats ds:', e); }

  const _calc = (tarihFiltre, satisTarih, blurN, dsS) => {
    const teklif = benimler.filter(p => _tarih(p.ts) >= tarihFiltre && _tarih(p.ts) !== '').length;
    const satis  = dsS;
    const ciro   = benimler.filter(p => p.durum==='satisDondu' && (_tarih(p.archivedAt) || _tarih(p.ts)) >= satisTarih)
                           .reduce((s,p) => s + (p.nakit||0), 0);
    const bts = teklif > 0 ? Math.min(100, (satis / teklif) * 100) : null;
    const btb = (blurN > 0 && teklif <= blurN) ? Math.round((teklif / blurN) * 100) : null;
    return { teklif, satis, ciro, blur: blurN, btb, bts };
  };

  const d = {
    bugun: (() => {
      const t = benimler.filter(p => _tarih(p.ts) === bugun).length;
      const s = dsStats.bugun;
      const c = benimler.filter(p => p.durum==='satisDondu' && (_tarih(p.archivedAt) || _tarih(p.ts)) === bugun)
                        .reduce((sum,p) => sum + (p.nakit||0), 0);
      const blurN = blurData.bugun || 0;
      const bts   = t > 0 ? Math.min(100, (s / t) * 100) : null;
      const btb   = (blurN > 0 && t <= blurN) ? Math.round((t / blurN) * 100) : null;
      return { teklif:t, satis:s, ciro:c, blur:blurN, btb, bts };
    })(),
    hafta: _calc(haftaOnce, haftaOnce, blurData.hafta || 0, dsStats.hafta),
    ay:    _calc(ayOnce,    ayOnce,    blurData.ay    || 0, dsStats.ay),
  };
  // Mağaza ortalaması: star objesinden haftalık hesaplanacak (fetchWeeklyStar sonrası)
  _myStatsCache = { d, me, ad, bugun, dun, dsStats };

  // Haftanın Yıldızı (async — UI'dan bağımsız)
  const star = await fetchWeeklyStar();
  const benimYildiz = star && star.email === me;
  _myStatsCache.star = star;
  _myStatsCache.benimYildiz = benimYildiz;

  _renderMyStatsUI();
}
window.renderMyStats = renderMyStats;

// ── Segmented Control: dönem değiştir ────────────────────────
function switchMyStatsPeriod(p) {
  _myStatsPeriod = p;
  // Butonları güncelle
  ['bugun','hafta','ay'].forEach(t => {
    const btn = document.getElementById('ms-seg-' + t);
    if (btn) btn.classList.toggle('ms-seg-active', t === p);
  });
  if (_myStatsCache) _renderMyStatsUI();
  haptic(8);
}
window.switchMyStatsPeriod = switchMyStatsPeriod;

// ── Saf UI render (veri değişmeden yeniden çizilebilir) ──────

function _renderMyStatsUI() {
  const container = document.getElementById('mystats-body');
  if (!container || !_myStatsCache) return;
  const { d, me, ad, bugun, dun, dsStats, star, benimYildiz } = _myStatsCache;
  const p  = _myStatsPeriod;
  const v  = d[p];
  const tlS = _tlSym();

  const BTS_HEDEF = 30;

  // ── Motivasyon ──────────────────────────────────────────────────
  const { emoji: motEmoji, mesaj: motMesaj, renk: motRenk } =
    _getMotivation(d.bugun.satis, d.bugun.teklif, d.hafta.satis, v.bts, d.bugun.blur);

  const periodLabel = { bugun:'Bugün', hafta:'Bu Hafta', ay:'Bu Ay' }[p];

  // ── Kapanış Oranı ───────────────────────────────────────────────
  const btsVal      = v.bts !== null ? v.bts : 0;
  const btsHedefPct = Math.min(100, (btsVal / BTS_HEDEF) * 100);
  const btsRenk     = btsVal >= BTS_HEDEF ? '#15803d' : btsVal >= 15 ? '#b45309' : '#dc2626';
  const btsHint     = v.bts === null
    ? '🚀 Henüz teklif yok — hemen bir teklif oluştur!'
    : btsVal >= BTS_HEDEF ? '✅ Hedefi aştın! Kapanış ustasısın.'
    : btsVal >= 15 ? `👍 İyi gidiyorsun — hedef %${BTS_HEDEF}`
    : `⚠️ Her 5 tekliften en az 1'i satışa dönüşmeli`;

  // ── Sepet Dönüşüm Oranı ─────────────────────────────────────────
  const btbRaw  = v.btb !== null ? Math.min(100, v.btb) : null;
  const btbVal  = btbRaw !== null ? btbRaw : 0;
  const btbWarn = btbRaw !== null && btbVal < 20;
  const btbAcil = btbRaw !== null && btbVal < 5 && (v.blur||0) > 10;
  const btbHint = btbRaw === null
    ? '🚀 Hemen bir ürün fiyatı sorgula, veriler burada görünsün!'
    : btbAcil       ? `🚨 Çok fazla fiyat sorgusu boşa gidiyor — acil müdahale et! (%${btbVal})`
    : btbVal < 20   ? `⚠️ Fiyat gören müşterilerin %${btbVal}'i teklife döndü — konuşmayı ilerlet`
    : btbVal < 50   ? `👍 ${btbVal}% — her 2 fiyat bakışından biri teklife dönüyor`
    : `🔥 ${btbVal}% — fiyat gören müşterilerin çoğu teklif alıyor`;

  // ── Lider & sıralama verileri ───────────────────────────────────
  const meRank = star?.ranked?.find(r => r.email === me);
  const lider  = star?.ranked?.[0];
  const ranked = star?.ranked || [];
  const topN   = ranked.slice(0, 3);
  const total  = star?.total || topN.length;

  // ── Dün vs Bugün delta ──────────────────────────────────────────
  const dunSatis  = dsStats?.dun || 0;
  const dunTeklif = dsStats?.dunTeklif || 0;
  const bugSatis  = d.bugun.satis;
  const bugTeklif = d.bugun.teklif;
  const deltaS    = bugSatis  - dunSatis;
  const deltaT    = bugTeklif - dunTeklif;
  const _delta = (val, label) => {
    if (val === 0) return `<span style="color:#64748b">= ${label}</span>`;
    const col = val > 0 ? '#15803d' : '#dc2626';
    const ico = val > 0 ? '▲' : '▼';
    return `<span style="color:${col}">${ico}${Math.abs(val)} ${label}</span>`;
  };

  // ── Mağaza ortalaması (haftalık star verisinden) ─────────────────
  const magazaLig  = star?.magazaLigi || [];
  const beniMag    = typeof getMagazaTipi === 'function' ? getMagazaTipi() : '';
  const magData    = magazaLig.find(m => m.mag === beniMag);
  const magOrt     = magData?.ortSatis || 0;
  const magLiderS  = lider?.count || 0;
  const meSatis    = meRank?.count || 0;

  // ── Rozet puanı / sonraki rozet ─────────────────────────────────
  const roz = star?.rozetler || {};
  let sonrakiRozetHtml = '';
  const hafSatis = d.hafta.satis;
  const hafTeklif = d.hafta.teklif;
  if (!roz.kapanisUstasi && hafTeklif > 0) {
    const hedefBTS = 40; // Kapanış Ustası için %40 BTS gerekli
    const meHafBTS = hafTeklif > 0 ? Math.round(hafSatis/hafTeklif*100) : 0;
    const eksik = Math.ceil((hedefBTS/100 * hafTeklif) - hafSatis);
    if (eksik > 0 && eksik <= 5) {
      sonrakiRozetHtml = `
        <div style="background:linear-gradient(135deg,#1e293b,#0f172a);border-radius:12px;padding:10px 14px;margin-top:8px;border:1px solid #fbbf2433;display:flex;align-items:center;gap:10px">
          <span style="font-size:1.1rem">🎯</span>
          <div style="flex:1">
            <div style="font-size:.62rem;font-weight:800;color:#fbbf24">Kapanış Ustası rozetine ${eksik} satış kaldı!</div>
            <div style="font-size:.56rem;color:#64748b">Bu hafta BTS %${meHafBTS} → hedef %${hedefBTS}</div>
          </div>
          <div style="background:#fbbf2422;border-radius:8px;padding:4px 8px;font-size:.72rem;font-weight:900;color:#fbbf24">${eksik}</div>
        </div>`;
    }
  }

  // ── Liderden fark çubuğu (kıyaslama) ────────────────────────────
  const _karsilastirmaHtml = (() => {
    if (!star || ranked.length < 2) return '';
    const benimSatis = meSatis;
    const liderSatis = magLiderS || 1;
    const magOrtSat  = magOrt || 0;
    const benimPct   = Math.round((benimSatis  / liderSatis) * 100);
    const ortPct     = Math.round((magOrtSat   / liderSatis) * 100);
    const benimRenk  = meRank?.rank === 1 ? '#f59e0b' : benimSatis >= magOrtSat ? '#15803d' : '#3b82f6';
    const ortOnda    = magOrtSat > 0 && benimSatis < magOrtSat;

    return `
      <div style="background:#0f172a;border-radius:14px;padding:14px 16px;margin-top:10px;border:1px solid #1e293b">
        <div style="font-size:.58rem;font-weight:800;color:#64748b;letter-spacing:.08em;text-transform:uppercase;margin-bottom:12px">📊 HAFTALIK KIYASLAMA</div>

        <!-- Kişi çubukları -->
        <div style="display:flex;flex-direction:column;gap:7px">

          <!-- Lider -->
          <div style="display:flex;align-items:center;gap:8px">
            <div style="width:52px;font-size:.58rem;color:#f59e0b;font-weight:700;text-align:right;flex-shrink:0">👑 Lider</div>
            <div style="flex:1;background:#1e293b;border-radius:4px;height:10px;overflow:hidden">
              <div style="height:100%;width:100%;background:linear-gradient(90deg,#f59e0b,#fbbf24);border-radius:4px"></div>
            </div>
            <div style="width:32px;font-size:.66rem;font-weight:900;color:#f59e0b;text-align:left">${liderSatis}</div>
          </div>

          <!-- Ben -->
          <div style="display:flex;align-items:center;gap:8px">
            <div style="width:52px;font-size:.58rem;color:${benimRenk};font-weight:700;text-align:right;flex-shrink:0">👤 Sen</div>
            <div style="flex:1;background:#1e293b;border-radius:4px;height:10px;overflow:hidden;position:relative">
              <div style="height:100%;width:${Math.min(100,benimPct)}%;background:${benimRenk};border-radius:4px;transition:width .5s ease"></div>
              ${magOrtSat > 0 ? `<div style="position:absolute;top:0;bottom:0;left:${Math.min(100,ortPct)}%;width:2px;background:#64748b;opacity:.7" title="Mağaza ort."></div>` : ''}
            </div>
            <div style="width:32px;font-size:.66rem;font-weight:900;color:${benimRenk};text-align:left">${benimSatis}</div>
          </div>

          <!-- Mağaza ort -->
          ${magOrtSat > 0 ? `
          <div style="display:flex;align-items:center;gap:8px">
            <div style="width:52px;font-size:.58rem;color:#64748b;font-weight:700;text-align:right;flex-shrink:0">⌀ Ort.</div>
            <div style="flex:1;background:#1e293b;border-radius:4px;height:10px;overflow:hidden">
              <div style="height:100%;width:${Math.min(100,ortPct)}%;background:#334155;border-radius:4px"></div>
            </div>
            <div style="width:32px;font-size:.66rem;font-weight:900;color:#64748b;text-align:left">${magOrtSat}</div>
          </div>` : ''}
        </div>

        <!-- Fark mesajı -->
        <div style="margin-top:10px;padding:8px 10px;border-radius:8px;background:#1e293b;font-size:.63rem;font-weight:700;color:#f1f5f9;line-height:1.5">
          ${meRank?.rank === 1
            ? `🏆 Lidersin! ${ranked[1] ? `${meSatis - ranked[1].count} satış önündesin — durma!` : 'Tebrikler!'}`
            : liderSatis > meSatis
              ? `Zirveye <span style="color:#fbbf24;font-size:.76rem;font-weight:900"> ${liderSatis - meSatis} satış</span> kaldı`
              : '🎯 Hedef yakın!'}
          ${magOrtSat > 0 && ortOnda
            ? `<span style="display:block;margin-top:3px;font-weight:600;color:#94a3b8">Mağaza ortalaması: ${magOrtSat} — <span style="color:#f87171">${magOrtSat - meSatis} satış geriden geliyorsun</span></span>`
            : magOrtSat > 0 && !ortOnda && meRank?.rank !== 1
              ? `<span style="display:block;margin-top:3px;font-weight:600;color:#86efac">Mağaza ortalamasının üzündesin ✓</span>`
              : ''}
        </div>
      </div>`;
  })();

  // ── Dün vs Bugün kartı ───────────────────────────────────────────
  const _dunBugunHtml = `
    <div style="background:#0f172a;border-radius:14px;padding:12px 16px;margin-top:10px;border:1px solid #1e293b">
      <div style="font-size:.58rem;font-weight:800;color:#64748b;letter-spacing:.08em;text-transform:uppercase;margin-bottom:10px">📅 DÜN vs BUGÜN</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div style="background:#1e293b;border-radius:10px;padding:10px;text-align:center">
          <div style="font-size:.55rem;color:#64748b;font-weight:600;text-transform:uppercase;margin-bottom:4px">Dün Satış</div>
          <div style="font-size:1.4rem;font-weight:900;color:#94a3b8">${dunSatis}</div>
          <div style="font-size:.54rem;color:#475569;margin-top:2px">${dunTeklif} teklif</div>
        </div>
        <div style="background:#1e293b;border-radius:10px;padding:10px;text-align:center;border:1px solid ${deltaS > 0 ? '#15803d44' : deltaS < 0 ? '#dc262644' : '#1e293b'}">
          <div style="font-size:.55rem;color:#64748b;font-weight:600;text-transform:uppercase;margin-bottom:4px">Bugün Satış</div>
          <div style="font-size:1.4rem;font-weight:900;color:${deltaS > 0 ? '#4ade80' : deltaS < 0 ? '#f87171' : '#f1f5f9'}">${bugSatis}</div>
          <div style="font-size:.58rem;margin-top:4px;font-weight:700">${_delta(deltaS,'')}</div>
        </div>
        <div style="background:#1e293b;border-radius:10px;padding:10px;text-align:center">
          <div style="font-size:.55rem;color:#64748b;font-weight:600;text-transform:uppercase;margin-bottom:4px">Dün Teklif</div>
          <div style="font-size:1.4rem;font-weight:900;color:#94a3b8">${dunTeklif}</div>
        </div>
        <div style="background:#1e293b;border-radius:10px;padding:10px;text-align:center;border:1px solid ${deltaT > 0 ? '#3b82f644' : '#1e293b'}">
          <div style="font-size:.55rem;color:#64748b;font-weight:600;text-transform:uppercase;margin-bottom:4px">Bugün Teklif</div>
          <div style="font-size:1.4rem;font-weight:900;color:${deltaT > 0 ? '#60a5fa' : '#f1f5f9'}">${bugTeklif}</div>
          <div style="font-size:.58rem;margin-top:4px;font-weight:700">${_delta(deltaT,'')}</div>
        </div>
      </div>
    </div>`;

  // ── Podyum (lider/2./3.) ─────────────────────────────────────────
  const podyumHtml = (() => {
    if (!topN.length) return '';
    const [bir, iki, uc] = topN;
    const _kart = (r, boyut, madalya, renk, border) => {
      if (!r) return '<div></div>';
      const isMe = r.email === me;
      const ad2  = r.email.split('@')[0];
      const bts  = r.teklif > 0 ? Math.round(r.count/r.teklif*100) : null;
      const fark = meRank && !isMe ? r.count - meSatis : null;
      return `<div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex:1">
        <div style="font-size:${boyut==='lg'?'1.8rem':'1.4rem'}">${madalya}</div>
        <div style="width:${boyut==='lg'?'62px':'50px'};height:${boyut==='lg'?'62px':'50px'};
          border-radius:50%;background:linear-gradient(135deg,${renk},${renk}bb);
          display:flex;align-items:center;justify-content:center;
          font-size:${boyut==='lg'?'1.1rem':'.9rem'};font-weight:900;color:#fff;
          border:3px solid ${border};
          box-shadow:0 4px 16px ${renk}44;
          ${isMe?'outline:3px solid #fbbf24;outline-offset:2px':''}">
          ${ad2.slice(0,2).toUpperCase()}
        </div>
        <div style="font-size:${boyut==='lg'?'.72rem':'.62rem'};font-weight:800;color:#f1f5f9;text-align:center;max-width:70px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
          ${ad2}${isMe?' 👈':''}
        </div>
        <div style="font-size:${boyut==='lg'?'.78rem':'.64rem'};font-weight:900;color:${renk}">${r.count} satış</div>
        ${fark !== null && fark > 0 ? `<div style="font-size:.52rem;color:#f87171;font-weight:700">+${fark} ileride</div>` : ''}
        ${bts!==null?`<div style="font-size:.56rem;color:#64748b">BTS %${bts}</div>`:''}
      </div>`;
    };
    return `<div style="
      background:linear-gradient(160deg,#0f172a 0%,#1e293b 80%,#0f2744 100%);
      border-radius:20px;padding:18px 10px 14px;margin-top:10px;
      border:1px solid #1e3a5f;
      box-shadow:0 8px 32px rgba(0,0,0,.25)">
      <div style="text-align:center;font-size:.60rem;font-weight:800;color:#64748b;letter-spacing:.1em;text-transform:uppercase;margin-bottom:14px">🏆 HAFTALIK PODYUM</div>
      <div style="display:flex;align-items:flex-end;justify-content:center;gap:8px">
        ${_kart(iki,'md','🥈','#64748b','#94a3b8')}
        ${_kart(bir,'lg','👑','#d97706','#fbbf24')}
        ${_kart(uc,'md','🥉','#92400e','#b45309')}
      </div>
    </div>`;
  })();

  // ── Benim sıram bandı ────────────────────────────────────────────
  const rankBand = meRank
    ? (() => {
        const medals = ['🥇','🥈','🥉'];
        const medal  = medals[meRank.rank - 1] || '#' + meRank.rank;
        const color  = meRank.rank === 1 ? '#b45309' : meRank.rank === 2 ? '#475569' : meRank.rank === 3 ? '#92400e' : 'var(--text-2)';
        const detay  = meRank.rank === 1
          ? '👑 Haftanın liderisin!'
          : lider
            ? `${meRank.rank}. sıradasın — ${lider.count - meRank.count} satış ile zirveye ulaş`
            : `${meRank.rank}. sıradasın`;
        return `<div class="ms-rank-band" style="border-left-color:${color}">
          <span class="ms-rank-pos" style="color:${color}">${medal}</span>
          <div class="ms-rank-info">
            <span class="ms-rank-label">${total} kişi arasında</span>
            <span class="ms-rank-detail">${detay}</span>
          </div>
          <div class="ms-rank-score">${meRank.count}<span>satış</span></div>
        </div>`;
      })()
    : `<div class="ms-rank-band ms-rank-zero">
        <span class="ms-rank-pos" style="color:var(--text-3)">—</span>
        <div class="ms-rank-info">
          <span class="ms-rank-label">${total} kişi arasında</span>
          <span class="ms-rank-detail">${lider ? `İlk satışını yap — lider ${lider.count} satışta!` : 'Bu hafta henüz satış yok — ilk satışını yap!'}</span>
        </div>
      </div>`;

  // ── Mikrorozetler ────────────────────────────────────────────────
  const rozetHtmlFull = (roz.kapanisUstasi || roz.teklifCanavarı || roz.sepetSihirbazi) ? `
    <div style="background:#0f172a;border-radius:16px;padding:12px 14px;margin-top:10px;border:1px solid #1e293b">
      <div style="font-size:.58rem;font-weight:800;color:#64748b;letter-spacing:.1em;text-transform:uppercase;margin-bottom:8px">🏅 HAFTANIN ROZETLERİ</div>
      <div style="display:flex;flex-direction:column;gap:5px">
        ${roz.kapanisUstasi ? `
          <div style="display:flex;align-items:center;gap:8px;background:#1e293b;border-radius:10px;padding:7px 10px">
            <span style="font-size:1rem">🎯</span>
            <div style="flex:1;min-width:0">
              <div style="font-size:.64rem;font-weight:800;color:#fbbf24">Kapanış Ustası</div>
              <div style="font-size:.58rem;color:#94a3b8">${roz.kapanisUstasi.email.split('@')[0]} · BTS %${roz.kapanisUstasi.teklif>0?Math.round(roz.kapanisUstasi.count/roz.kapanisUstasi.teklif*100):0}</div>
            </div>
            ${roz.kapanisUstasi.email===me?`<span style="font-size:.56rem;background:#fbbf2422;color:#fbbf24;border-radius:5px;padding:1px 6px;font-weight:700">SEN!</span>`:''}
          </div>` : ''}
        ${roz.teklifCanavarı ? `
          <div style="display:flex;align-items:center;gap:8px;background:#1e293b;border-radius:10px;padding:7px 10px">
            <span style="font-size:1rem">⚡</span>
            <div style="flex:1;min-width:0">
              <div style="font-size:.64rem;font-weight:800;color:#a78bfa">Teklif Canavarı</div>
              <div style="font-size:.58rem;color:#94a3b8">${roz.teklifCanavarı.email.split('@')[0]} · ${roz.teklifCanavarı.teklif} teklif</div>
            </div>
            ${roz.teklifCanavarı.email===me?`<span style="font-size:.56rem;background:#a78bfa22;color:#a78bfa;border-radius:5px;padding:1px 6px;font-weight:700">SEN!</span>`:''}
          </div>` : ''}
        ${roz.sepetSihirbazi ? `
          <div style="display:flex;align-items:center;gap:8px;background:#1e293b;border-radius:10px;padding:7px 10px">
            <span style="font-size:1rem">🛒</span>
            <div style="flex:1;min-width:0">
              <div style="font-size:.64rem;font-weight:800;color:#34d399">Sepet Sihirbazı</div>
              <div style="font-size:.58rem;color:#94a3b8">${roz.sepetSihirbazi.email.split('@')[0]} · ${roz.sepetSihirbazi.blur>0?Math.round(roz.sepetSihirbazi.teklif/roz.sepetSihirbazi.blur*100):0}% dönüşüm</div>
            </div>
            ${roz.sepetSihirbazi.email===me?`<span style="font-size:.56rem;background:#34d39922;color:#34d399;border-radius:5px;padding:1px 6px;font-weight:700">SEN!</span>`:''}
          </div>` : ''}
      </div>
    </div>` : '';

  // ── Mağaza Ligi ──────────────────────────────────────────────────
  const magazaLigiHtml = magazaLig.length > 1 ? `
    <div style="background:#0f172a;border-radius:16px;padding:12px 14px;margin-top:10px;border:1px solid #1e293b">
      <div style="font-size:.58rem;font-weight:800;color:#64748b;letter-spacing:.1em;text-transform:uppercase;margin-bottom:8px">🏢 MAĞAZA LİGİ</div>
      ${magazaLig.map((m,i)=>{
        const medals = ['🥇','🥈','🥉'];
        const isMyMag = (beniMag === m.mag);
        const bar = Math.round((m.satis / (magazaLig[0]?.satis||1)) * 100);
        return `<div style="margin-bottom:6px;background:#1e293b;border-radius:10px;padding:8px 10px;${isMyMag?'border:1px solid #fbbf2444':''}">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">
            <span style="font-size:.66rem;font-weight:800;color:#f1f5f9">${medals[i]||'·'} ${m.mag==='AVM'?'🏬 AVM':m.mag==='CARSI'?'🏪 Çarşı':m.mag} ${isMyMag?'<span style="font-size:.54rem;color:#fbbf24">(senin mağazan)</span>':''}</span>
            <span style="font-size:.70rem;font-weight:900;color:${i===0?'#fbbf24':'#94a3b8'}">${m.satis} satış</span>
          </div>
          <div style="background:#0f172a;border-radius:4px;height:5px;overflow:hidden">
            <div style="height:100%;width:${bar}%;background:${i===0?'linear-gradient(90deg,#f59e0b,#fbbf24)':'#334155'};border-radius:4px;transition:width .4s"></div>
          </div>
          <div style="font-size:.54rem;color:#475569;margin-top:3px">${m.kisi} personel · Ort. ${m.ortSatis} satış</div>
        </div>`;
      }).join('')}
    </div>` : '';

  // ── Tam sıralama (4. ve altı) ────────────────────────────────────
  const altListeHtml = (() => {
    const altlar = ranked.slice(3);
    if (!altlar.length) return '';
    const liderSatis = (ranked[0] && ranked[0].count) || 0;
    return `<div style="margin-top:10px;background:#0f172a;border-radius:16px;overflow:hidden;border:1px solid #1e293b">
      <div style="padding:10px 14px 6px;font-size:.58rem;font-weight:800;color:#64748b;letter-spacing:.1em;text-transform:uppercase">TAM SIRALAMA</div>
      ${altlar.map(r => {
        const isMe = r.email === me;
        const bts = r.teklif > 0 ? Math.round(r.count/r.teklif*100) : null;
        const fark = liderSatis > r.count ? liderSatis - r.count : 0;
        return `<div style="display:flex;align-items:center;gap:10px;padding:8px 14px;border-top:1px solid #1e293b;${isMe?'background:#1e2a1a':''}">
          <span style="font-size:.60rem;color:#64748b;font-weight:700;width:18px;text-align:center">${r.rank}.</span>
          <div style="flex:1;min-width:0">
            <div style="font-size:.68rem;font-weight:700;color:${isMe?'#fbbf24':'#f1f5f9'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
              ${r.email.split('@')[0]}${isMe?' 👈':''}
            </div>
            <div style="font-size:.54rem;color:#475569">${bts!==null?`BTS %${bts} · `:''} ${r.teklif} teklif${fark>0?` · <span style="color:#f87171">zirveye ${fark}</span>`:''}</div>
          </div>
          <span style="font-size:.72rem;font-weight:800;color:${isMe?'#fbbf24':'#94a3b8'}">${r.count}</span>
        </div>`;
      }).join('')}
    </div>`;
  })();

  // ── Kapanış oranı hero hero kartındaki rozet mesajı ─────────────
  const rozetHtmlHero = meRank?.rank === 1
    ? `<div style="position:absolute;top:12px;right:12px;font-size:1.4rem" title="Haftanın lideri!">👑</div>`
    : meRank && lider
      ? `<div style="position:absolute;top:12px;right:12px;font-size:.62rem;color:#b45309;font-weight:700;text-align:right;line-height:1.3">
           ${lider.count - meRank.count} satış ile<br>zirveye ulaş!
         </div>`
      : lider
        ? `<div style="position:absolute;top:12px;right:12px;font-size:.62rem;color:#7c3aed;font-weight:700;text-align:right;line-height:1.3">
             ${lider.count} satış ile<br>lider ol!
           </div>`
        : '';

  // ── RENDER ───────────────────────────────────────────────────────
  container.innerHTML = `
    <!-- Profil -->
    <div class="ms-hero" style="position:relative">
      <div class="ms-hero-avatar">${ad.charAt(0).toUpperCase()}</div>
      <div class="ms-hero-info">
        <div class="ms-hero-name">${ad}</div>
        <div class="ms-hero-role">${_getRolLabel()}</div>
      </div>
      ${rozetHtmlHero}
    </div>

    <!-- Motivasyon -->
    <div class="ms-motivasyon" style="background:${motRenk}15;border-left:3px solid ${motRenk}">
      <span style="font-size:1.3rem">${motEmoji}</span>
      <span style="color:${motRenk};font-weight:700;font-size:.80rem">${motMesaj}</span>
    </div>

    <!-- Dün vs Bugün -->
    ${_dunBugunHtml}

    <!-- Haftalık kıyaslama çubuğu -->
    ${_karsilastirmaHtml}

    <!-- Sonraki rozet sayacı -->
    ${sonrakiRozetHtml}

    <!-- Hero Kart: Kapanış Oranı -->
    <div style="background:linear-gradient(135deg,#1e293b 0%,#0f172a 100%);border-radius:14px;padding:16px 18px;margin-top:10px;position:relative;overflow:hidden">
      <div style="font-size:.60rem;font-weight:800;letter-spacing:.08em;color:#94a3b8;text-transform:uppercase;margin-bottom:4px">Kapanış Oranı</div>
      <div style="font-size:.65rem;color:#64748b;margin-bottom:10px">Satış ÷ Teklif × 100</div>
      <div style="font-size:2.6rem;font-weight:900;color:${btsRenk};line-height:1;margin-bottom:12px">${v.bts !== null && v.teklif > 0 ? btsVal.toFixed(1) + '%' : v.teklif === 0 ? '—' : btsVal.toFixed(1) + '%'}</div>
      <div style="background:rgba(255,255,255,.10);border-radius:4px;height:7px;margin-bottom:6px;overflow:hidden">
        <div style="height:100%;width:${btsHedefPct}%;background:${btsRenk};border-radius:4px;transition:width .4s ease"></div>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:.60rem;color:#94a3b8;margin-bottom:8px">
        <span style="color:${btsRenk};font-weight:700">${btsVal.toFixed(0)}%</span>
        <span>Hedef %${BTS_HEDEF}</span>
      </div>
      <div style="font-size:.72rem;color:${btsRenk};font-weight:600">${btsHint}</div>
    </div>

    <!-- Segmented Control -->
    <div class="ms-seg-control">
      <button class="ms-seg-btn ${p==='bugun'?'ms-seg-active':''}" onclick="switchMyStatsPeriod('bugun')">Bugün</button>
      <button class="ms-seg-btn ${p==='hafta' ?'ms-seg-active':''}" onclick="switchMyStatsPeriod('hafta')">Bu Hafta</button>
      <button class="ms-seg-btn ${p==='ay'    ?'ms-seg-active':''}" onclick="switchMyStatsPeriod('ay')">Bu Ay</button>
    </div>

    <!-- Dönem Özeti — 3 kart -->
    <div class="ms-stat-row">
      <div class="ms-stat-card">
        <div class="ms-stat-val">${v.teklif}</div>
        <div class="ms-stat-lbl">TEKLİF</div>
      </div>
      <div class="ms-stat-card ms-stat-green">
        <div class="ms-stat-val">${v.satis}</div>
        <div class="ms-stat-lbl">SATIŞ</div>
      </div>
      <div class="ms-stat-card ms-stat-blue">
        <div class="ms-stat-val">${v.ciro > 0 ? _fmtK(v.ciro) : '—'}</div>
        <div class="ms-stat-lbl">CİRO ${tlS}</div>
      </div>
    </div>

    <!-- Sepet Dönüşüm Oranı -->
    <div class="ms-metric-card ${btbAcil ? 'ms-metric-acil' : btbWarn ? 'ms-metric-warn' : 'ms-metric-ok'}" style="margin-top:10px">
      <div class="ms-metric-header">
        <span class="ms-metric-name">Sepet Dönüşüm Oranı</span>
        <span class="ms-metric-formula">Teklif ÷ Fiyat Sorgulama × 100</span>
        ${btbAcil ? `<span style="font-size:.58rem;background:#dc2626;color:#fff;border-radius:6px;padding:1px 7px;font-weight:800">🚨 ACİL</span>` : ''}
      </div>
      <div class="ms-metric-val" style="color:${btbAcil?'#dc2626':btbWarn?'#d97706':'inherit'}">${btbRaw !== null ? btbVal.toFixed(1) + '%' : '—'}</div>
      <div class="ms-metric-bar-bg">
        <div class="ms-metric-bar-fill ${btbAcil?'ms-bar-acil':btbWarn?'ms-bar-warn':''}" style="width:${Math.min(btbVal,100)}%"></div>
      </div>
      <div class="ms-metric-hint">${btbHint}</div>
      ${v.blur > 0
        ? `<div style="font-size:.60rem;color:var(--text-3);margin-top:5px">${periodLabel}: <strong>${v.blur}</strong> fiyat sorgusu · <strong>${v.teklif}</strong> teklif</div>`
        : `<div style="font-size:.60rem;color:var(--text-3);margin-top:5px">Bu dönemde fiyat sorgulaması kaydedilmedi</div>`}
      ${btbAcil ? `<div style="font-size:.62rem;background:#fee2e2;color:#dc2626;border-radius:8px;padding:6px 8px;margin-top:6px;font-weight:700">⚡ ${v.blur} fiyat sorgusu var — teklife dönüştürme fırsatın kaçıyor!</div>` : ''}
    </div>

    <!-- Sıralama bandı -->
    ${star ? rankBand : ''}

    <!-- Podyum -->
    ${star ? podyumHtml : ''}

    <!-- Rozetler -->
    ${star ? rozetHtmlFull : ''}

    <!-- Mağaza Ligi -->
    ${star ? magazaLigiHtml : ''}

    <!-- Tam sıralama -->
    ${star ? altListeHtml : ''}

    <div style="text-align:center;font-size:.58rem;color:var(--text-3);padding:16px 0 4px">
      daily_stats koleksiyonundan anlık hesaplanmaktadır
    </div>
  `;
}


// ── Blur istatistiklerini daily_stats'tan çek ──────────
async function _getMyBlurStats(email) {
  if (!_db || !email) return { bugun: 0, hafta: 0, ay: 0, toplam: 0 };
  try {
    const now    = new Date();
    const bugun  = now.toISOString().slice(0, 10);
    const haftaTs = new Date(now - 7  * 86400000);
    const ayTs    = new Date(now - 30 * 86400000);
    const haftaOnceTar = haftaTs.toISOString().slice(0, 10);
    const ayOnceTar    = ayTs.toISOString().slice(0, 10);

    const dailySnap = await getDocs(
      query(collection(_db, 'users', email, 'daily_stats'),
        where('tarih', '>=', ayOnceTar))
    );
    let b = 0, h = 0, a = 0;
    dailySnap.docs.forEach(d => {
      const sd = d.data(); const tarih = sd.tarih || d.id;
      const blurN = sd.blur_sayisi || 0; if (!blurN) return;
      a += blurN;
      if (tarih >= haftaOnceTar) h += blurN;
      if (tarih === bugun) b += blurN;
    });
    if (a === 0) {
      const sessSnap = await getDocs(query(collection(_db, 'sessions'),
        where('user', '==', email), where('zaman', '>=', ayTs)));
      sessSnap.docs.forEach(d => {
        const sd = d.data(); const blurN = (sd.bakilanFiyatlar || sd.revealedPrices || []).length;
        if (!blurN) return;
        let t; if (sd.zaman?.toDate) t = sd.zaman.toDate(); else if (typeof sd.zaman==='string') t=new Date(sd.zaman); else return;
        const tarih = t.toISOString().slice(0,10);
        a += blurN; if (t >= haftaTs) h += blurN; if (tarih === bugun) b += blurN;
      });
    }
    return { bugun: b, hafta: h, ay: a, toplam: a };
  } catch(e) { console.warn('_getMyBlurStats:', e); return { bugun:0, hafta:0, ay:0, toplam:0 }; }
}

// ── Rol etiketi ───────────────────────────────────────────────
function _getRolLabel() {
  if (!currentUser) return '';
  const r = (currentUser.Rol || '').toLowerCase();
  if (r === 'satis')  return '🏬 Satış Personeli · ' + getMagazaTipiLabel();
  if (r === 'destek') return '🎧 Destek Personeli';
  return '';
}

// ── Motivasyon mesajı hesapla ────────────────────────────────
function _getMotivation(bugSatis, bugTeklif, hftSatis, bts, bugBlur) {
  if (bugSatis >= 3)  return { emoji:'🔥', mesaj:'Bugün 3+ satış! Muhteşem!',                       renk:'#15803d' };
  if (bugSatis === 2) return { emoji:'💪', mesaj:'Bugün 2 satış — bir tane daha!',                  renk:'#1d4ed8' };
  if (bugSatis === 1) return { emoji:'✅', mesaj:'Bugün 1 satış yaptın. İyi gidiyorsun!',           renk:'#0369a1' };
  if (bugTeklif >= 2) return { emoji:'⚡', mesaj:`${bugTeklif} aktif teklifin var — birini kapat!`, renk:'#b45309' };
  if (bugBlur  >= 5)  return { emoji:'👁️', mesaj:`Bugün ${bugBlur} fiyat sorgulandı — teklif oluştur!`, renk:'#0891b2' };
  if (hftSatis > 0)   return { emoji:'📈', mesaj:`Bu hafta ${hftSatis} satış — devam et!`,          renk:'#0369a1' };
  if (bts !== null && bts < 10) return { emoji:'🎯', mesaj:'Teklifleri takip et, satışa çevir!',    renk:'#7c3aed' };
  return { emoji:'🚀', mesaj:'İlk fiyatı sorgula, teklif oluştur ve yarışa gir!',                  renk:'#7c3aed' };
}

// ── Ciro kısaltma (1.250.000 → 1,25M) ──────────────────────────────────
function _fmtK(v) {
  if (v >= 1_000_000) return (v/1_000_000).toFixed(2) + 'M';
  if (v >= 1_000)     return (v/1_000).toFixed(1) + 'K';
  return fmt(v);
}

// ── Mevcut satış/teklif hookları ile daily_stats entegrasyonu ──
// saveProposal ve satış tamamlama noktalarından otomatik çağrılır.
// Bu fonksiyonlar ilgili yerlere entegre edilecek:

// Sepete eklendiğinde (Basket.add) → blur_acilan zaten fiyat_bakislari'nda
// Teklif oluşturulduğunda → incrementDailyStat('teklif_sayisi')
// Satış tamamlandığında  → incrementDailyStat('satis_sayisi')

// window exports
window.renderStokUyari         = renderStokUyari;
window.refreshProposals      = refreshProposals;
window.refreshAdminPanel     = refreshAdminPanel;
window.adminRunJanitor       = adminRunJanitor;
window.saveVitrinUrun        = saveVitrinUrun;
window.deleteVitrinUrun      = deleteVitrinUrun;
window.toggleVitrinUrun      = toggleVitrinUrun;
window.renderAdminVitrinList = renderAdminVitrinList;
window.renderSiparisBildirimBar = renderSiparisBildirimBar;


// ═══════════════════════════════════════════════════════════════
// ⬅️ GERİ TUŞU YÖNETİCİSİ  (Rev 11.5)
// Telefonun/tarayıcının geri hareketi uygulamadan ÇIKMAZ; bir önceki katmana döner:
//   açık pencere/diyalog/kamera → sevkiyat detayı → sevkiyat listesi → Trendler → Ürünler (ana ekran)
// Ana ekranda geri: "Çıkmak için tekrar geri basın" uyarısı; 2 sn içinde ikinci geri çıkışa izin verir.
// Çalışma biçimi: açık her katman için tarayıcı geçmişine 1 kayıt eklenir; katman UI'dan kapanınca kayıt geri alınır.
// ═══════════════════════════════════════════════════════════════
(function () {
  const $id = id => document.getElementById(id);
  const gorunur = el => !!el && getComputedStyle(el).display !== 'none';
  const tikla = (root, sel) => { const b = root && root.querySelector(sel); if (b) { b.click(); return true; } return false; };
  const modal = (id, kapat) => ({ id, acik: () => gorunur($id(id)), kapat });
  // Üstteki katman sonda; yeni açılanlar açılış sırasına göre eklenir
  const KATMANLAR = [
    { id: 'trend', acik: () => typeof _aktifMainTab !== 'undefined' && _aktifMainTab === 'trend', kapat: () => switchMainTab('urunler') },
    modal('welcome-info-modal', () => closeWelcomeInfo()),
    modal('admin-modal', () => closeAdmin()),
    modal('proposals-modal', () => closeProposals()),
    modal('cart-modal', () => toggleCart()),
    modal('abakus-modal', () => closeAbakus()),
    modal('wa-modal', () => closeWaModal()),
    modal('sale-modal', () => closeSaleDoc()),
    modal('mystats-modal', () => closeMyStats()),
    { id: 'qf-modal', acik: () => { const m = $id('qf-modal'); return !!m && m.classList.contains('open'); }, kapat: () => closeQuickFinance() },
    modal('session-result-modal', () => { if (!tikla($id('session-result-modal'), '#session-result-vazgec')) $id('session-result-modal').style.display = 'none'; }),
    { id: 'edit-prop-modal', acik: () => !!$id('edit-prop-modal'), kapat: () => $id('edit-prop-modal') && $id('edit-prop-modal').remove() },
    { id: 'svk', acik: () => !!(window.Sevkiyat && Sevkiyat.derinlik && Sevkiyat.derinlik() >= 1), kapat: () => Sevkiyat.geri() },
    { id: 'svk-detay', acik: () => !!(window.Sevkiyat && Sevkiyat.derinlik && Sevkiyat.derinlik() >= 2), kapat: () => Sevkiyat.geri() },
    { id: 'svk-detay2', acik: () => !!(window.Sevkiyat && Sevkiyat.derinlik && Sevkiyat.derinlik() >= 3), kapat: () => Sevkiyat.geri() },
    { id: 'talep', acik: () => !!(window.Talep && window.Talep.derinlik && window.Talep.derinlik() >= 1), kapat: () => window.Talep.geri() },
    { id: 'talep-detay', acik: () => !!(window.Talep && window.Talep.derinlik && window.Talep.derinlik() >= 2), kapat: () => window.Talep.geri() },
    { id: 'svk-dlg', acik: () => !!document.querySelector('.svk-mdl'), kapat: () => { const d = document.querySelector('.svk-mdl'); if (d && !tikla(d, '[data-d="vazgec"]') && !tikla(d, '[data-d="tamam"]')) d.remove(); } },
    { id: 'svk-cam', acik: () => !!document.querySelector('.svk-cam'), kapat: () => tikla(document, '.svk-cam-close') },
    { id: 'ay-dlg', acik: () => !!$id('_ay-dlg-ov'), kapat: () => { const o = $id('_ay-dlg-ov'); if (o && !tikla(o, '._ay-btn-cancel') && !tikla(o, '._ay-btn')) o.remove(); } },
  ];
  let yigin = [];          // açık katman kimlikleri (açılış sırası)
  let derinlik = 0;        // geçmişe eklenmiş katman kaydı sayısı
  let yoksay = 0;          // kendi history.go() çağrılarımızın popstate'i
  let cikisSilahli = false, cikisZamani = null, bekliyor = false;

  function esitle() {
    bekliyor = false;
    const acik = new Set(KATMANLAR.filter(k => { try { return k.acik(); } catch (e) { return false; } }).map(k => k.id));
    yigin = yigin.filter(id => acik.has(id));
    KATMANLAR.forEach(k => { if (acik.has(k.id) && !yigin.includes(k.id)) yigin.push(k.id); });
    const n = yigin.length;
    if (n > derinlik) { for (let i = derinlik; i < n; i++) history.pushState({ katman: i + 1 }, ''); derinlik = n; }
    else if (n < derinlik) { const fark = derinlik - n; derinlik = n; yoksay++; history.go(-fark); }
  }
  function planla() { if (!bekliyor) { bekliyor = true; requestAnimationFrame(esitle); } }

  function uyar(m) {
    let t = $id('geri-uyari');
    if (!t) { t = document.createElement('div'); t.id = 'geri-uyari'; t.style.cssText = 'position:fixed;left:50%;bottom:92px;transform:translateX(-50%);z-index:2147483000;background:rgba(28,28,30,.92);color:#fff;padding:10px 16px;border-radius:12px;font:600 .82rem system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.3);pointer-events:none;transition:opacity .2s'; document.body.appendChild(t); }
    t.textContent = m; t.style.opacity = '1';
    clearTimeout(t._z); t._z = setTimeout(() => { t.style.opacity = '0'; }, 1800);
  }

  window.addEventListener('popstate', () => {
    if (yoksay > 0) { yoksay--; return; }
    if (derinlik > 0) {
      // Kullanıcı geri bastı: tarayıcı bir kaydı zaten tüketti → en üstteki katmanı kapat
      derinlik--;
      const ust = KATMANLAR.find(k => k.id === yigin[yigin.length - 1]);
      try { if (ust) ust.kapat(); } catch (e) { console.warn('geri:', e); }
      planla();
      return;
    }
    // Ana ekrandayız: korumadan da geriye düşüldü
    if (cikisSilahli) { cikisSilahli = false; history.back(); return; }   // ikinci geri → gerçekten çık
    cikisSilahli = true; clearTimeout(cikisZamani); cikisZamani = setTimeout(() => { cikisSilahli = false; }, 2000);
    history.pushState({ katman: 0, kok: true }, '');
    uyar('Çıkmak için tekrar geri basın');
  });

  function baslat() {
    try { history.replaceState({ koruma: true }, ''); history.pushState({ katman: 0, kok: true }, ''); } catch (e) { return; }
    new MutationObserver(planla).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style'] });
    planla();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', baslat); else baslat();
})();

// Anlaşılan tutar paneli: Tahsilat bölümünün hemen altına taşınır (fiyatı korumak ilk hedef)
(function () {
  const kur = () => {
    const res = document.getElementById('ab-result'), tah = document.getElementById('ab-tah'); if (!res || !tah) return false;
    const mo = new MutationObserver(() => {
      mo.disconnect();
      try {
        document.querySelectorAll('.abakus-body > #ab-pazarlik-panel').forEach(x => x.remove());
        const p = res.querySelector('#ab-pazarlik-panel'); if (p) tah.insertAdjacentElement('afterend', p);
      } catch (_e) { /* yoksay */ }
      mo.observe(res, { childList: true });
    });
    mo.observe(res, { childList: true }); return true;
  };
  if (!kur()) document.addEventListener('DOMContentLoaded', kur);
})();
