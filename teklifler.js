/* teklifler.js — V12.86: TEKLİF KARTI görünümü app.js'ten ayrıldı.
   app.js yalnızca veriyi ve işlemleri (satışa dön, düzenle, not, kaydet) tutar; kartın çizimi, ürün/fiyat dökümü,
   önceki teklifler ve ❖ kontrolü burada. Dış bağımlılık: app.js'in verdiği X (bağlam) nesnesi. */
(function (W) {
  'use strict';
  const sayi = v => Math.round((Number(v) || 0) * 100) / 100;
  const TL = v => Math.round(Number(v) || 0).toLocaleString('tr-TR') + ' ₺';
  const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // Sepet satırlarından ürün ürün fiyat (teklifte verilen NET fiyat) — eski teklifler için de aynı formül
  function kalemler(urunler) {
    return (urunler || []).map(u => {
      const proje = u._projeNakit !== undefined, liste = sayi(u.nakit || u.fiyat || 0);
      const ov = !proje && u._nakitOverride !== undefined && sayi(u._nakitOverride) !== liste ? sayi(u._nakitOverride) : null;
      const net = proje ? sayi(u._projeNakit) : Math.max(0, (ov != null ? ov : liste) - sayi(u.itemDisc || 0));
      return { urun: String(u.urun || ''), kod: String(u.kod || ''), adet: Number(u.adet) || 1, liste, net, indirim: Math.max(0, sayi(liste - net)), proje, grup: String(u._projeGrup || '') };
    });
  }
  const altToplam = k => sayi(k.reduce((s, x) => s + x.net, 0));

  // ❖ (proje) kampanya: ödeme firmaya 3P ile yapılır. Teklifin ödeme yapısı bununla örtüşmeli, bu kısımdan indirim düşülemez.
  // dönüş: { engel:[...], uyari:[...] }
  function projeKontrol(sepet, sel, dis, ekIndirim, altIndirim) {
    const k = kalemler(sepet), pr = k.filter(x => x.proje), out = { engel: [], uyari: [] };
    if (!pr.length) return out;
    const projeOdeme = !!(sel && sel.type === 'proje'), disVar = Array.isArray(dis) && dis.length > 0;
    if (!projeOdeme && !disVar) out.uyari.push('❖ kampanyalı ürün (' + pr.map(x => x.urun).slice(0, 3).join(', ') + ') firmaya 3P ile ödenir; ödeme bölümünde 3P / proje ödemesi görünmüyor.');
    if (projeOdeme && k.some(x => !x.proje)) out.uyari.push('Sepette ❖ olmayan ürün de var; ❖ ödemesi yalnız proje ürünlerini kapsar, diğerleri için ayrı tahsilat gerekir.');
    if ((Number(ekIndirim) > 0 || Number(altIndirim) > 0) && pr.length === k.length) out.engel.push('❖ kampanyalı ürünlerde ödeme firmaya yapılır; pazarlık / alt indirim bu tutardan düşülemez. İndirimi kaldırın.');
    return out;
  }

  function kampEtiket(u, X) {
    const isAdmin = () => X.isAdmin, _esc = X.esc, fmt = X.fmt;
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
              // V12.81: ⌗ bağımsız kampanyada grup 'BAGIMSIZ' yazar; asıl ad metnin ilk sözcüğüdür. Aygun/marka desteğinde gerekçe adı + tür; tutar yalnız yönetici görür
              const ilk = String(c.metin || '').trim().split(/\s+/)[0] || c.grup, dl = (window.Prim && window.Prim.destekListe ? window.Prim.destekListe() : []).find(x => x.grup === ilk.toUpperCase() && String(x.kod) === String(u.kod)), adm = isAdmin();
              if (dl && c.tip !== 'proje') return `<span style="font-size:.63rem;background:${dl.tur === 'marka' ? '#f5f3ff' : '#fef9e7'};color:${dl.tur === 'marka' ? '#6d28d9' : '#92400e'};padding:1px 5px;border-radius:4px;margin-left:4px;white-space:nowrap;font-weight:700">${dl.tur === 'marka' ? '🏭 Marka desteği' : '🏷 Aygun desteği'} · ${_esc(dl.ad || ilk)}${adm ? ' ' + tutar : ''}</span>`;
              return `<span style="font-size:.63rem;background:${bg};color:${tx};padding:1px 5px;border-radius:4px;margin-left:4px;white-space:nowrap">${c.tip === 'proje' ? _esc(c.grup) + ' ' + tutar + '❖' : icon + ' ' + _esc(c.tip === 'bagimsiz' ? ilk : c.grup) + ' ' + tutar}</span>`;
            }).join('');
    return campLabels;
  }

  const CSS = `
.tkl-urunler{margin:6px 0 4px;border:1px solid var(--border,#e5e7eb);border-radius:14px;overflow:hidden;background:var(--surface,#fff)}
.tkl-u{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:10px 12px;border-bottom:1px solid var(--border,#eee)}
.tkl-u:last-of-type{border-bottom:0}
.tkl-ad{min-width:0;font-weight:700;font-size:.84rem;line-height:1.35;overflow-wrap:anywhere}
.tkl-ad small{display:block;font-weight:500;opacity:.7;font-size:.68rem;margin-top:2px}
.tkl-fy{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;flex-shrink:0}
.tkl-fy b{font-size:.95rem}
.tkl-fy s{display:block;font-size:.68rem;opacity:.55}
.tkl-3p{margin-top:4px;display:inline-block;font-size:.64rem;font-weight:700;background:#f5f3ff;color:#6d28d9;border-radius:6px;padding:2px 7px}
.tkl-top{background:linear-gradient(135deg,rgba(168,128,31,.10),rgba(127,127,127,.05));padding:10px 12px;display:grid;gap:3px;font-size:.78rem;font-variant-numeric:tabular-nums}
.tkl-top div{display:flex;justify-content:space-between;gap:10px}
.tkl-top .tkl-gt{font-weight:800;font-size:1.08rem;border-top:1px dashed rgba(127,127,127,.4);padding-top:7px;margin-top:4px;align-items:baseline}
.tkl-top .tkl-gt span:last-child{font-size:1.2rem;letter-spacing:-.01em}
.tkl-top .tkl-plan{font-size:.72rem;font-weight:600;opacity:.8;text-align:right;display:block}
.tkl-top .tkl-plan i{font-style:normal;opacity:.7;font-weight:500}
.proposal-action-bar .pact-label{display:inline!important}
.tkl-top .tkl-ek{opacity:.75}
.tkl-top .tkl-ind{color:#15803d}
.tkl-top .tkl-fm{color:#6d28d9;font-weight:700}
.tkl-pn{font-size:.68rem;opacity:.7;padding:0 12px 8px}
.prop-prev{margin:0 12px 10px 16px;font-size:.76rem;border:1px dashed rgba(127,127,127,.4);border-radius:12px;padding:8px 10px}
.prop-prev>summary{cursor:pointer;font-weight:800;opacity:.9}
.prop-prev .pv-rev{margin-top:8px;border:1px solid var(--border,#e5e7eb);border-radius:10px;overflow:hidden;background:var(--surface,#fff)}
.prop-prev .pv-rev>summary{cursor:pointer;display:flex;justify-content:space-between;gap:8px;padding:7px 10px;font-weight:700;list-style:none}
.prop-prev .pv-rev>summary::-webkit-details-marker{display:none}
.prop-prev .pv-rev>summary span:last-child{font-variant-numeric:tabular-nums}
.prop-prev .pv-sat{display:flex;justify-content:space-between;gap:10px;padding:5px 10px;border-top:1px solid rgba(127,127,127,.18);font-variant-numeric:tabular-nums}
.prop-prev .pv-sat span:first-child{min-width:0;overflow-wrap:anywhere}
.prop-prev .pv-alt{padding:6px 10px;border-top:1px solid rgba(127,127,127,.25);font-weight:800;display:flex;justify-content:space-between}
.prop-prev .pv-not{padding:5px 10px;opacity:.8;border-top:1px solid rgba(127,127,127,.18)}
.proposal-action-bar{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:8px!important;overflow:visible!important}
.proposal-action-bar .pact-btn{justify-content:center;padding:11px 8px!important;font-size:.8rem;border-radius:12px;min-width:0}
@media(max-width:380px){.proposal-action-bar .pact-green{grid-column:1/-1}}
.tkl-card-sel{outline:2px solid #7f1d1d}
`;
  try { if (document && !document.getElementById('tkl-css')) { const st = document.createElement('style'); st.id = 'tkl-css'; st.textContent = CSS; document.head.appendChild(st); } } catch (_e) { /* yoksay */ }

  function urunBlok(p, X) {
    const k = kalemler(p.urunler), dis = Array.isArray(p.dis) ? p.dis : [], projeOdeme = !!(p.abakus && p.abakus.type === 'proje');
    const satir = (p.urunler || []).map((u, i) => {
      const x = k[i], cl = kampEtiket(u, X);
      const disU = dis.filter(d => d.urun && String(d.urun).toLowerCase().trim() === x.urun.toLowerCase().trim());
      const p3 = x.proje || disU.length ? '<span class="tkl-3p">❖ Ödeme firmaya (3P)' + (disU.length ? ' · ' + esc(disU.map(d => d.ad || d.tur).join(', ')) + ' ' + TL(disU.reduce((s, d) => s + (Number(d.tutar) || 0), 0)) : '') + '</span>' : '';
      return '<div class="tkl-u"><div class="tkl-ad">' + esc(x.urun) + (x.adet > 1 ? ' <small>' + x.adet + ' adet</small>' : '') + (cl ? '<div style="margin-top:3px;line-height:1.7">' + cl + '</div>' : '') + p3 + '</div>'
        + '<div class="tkl-fy">' + (x.indirim > 0 && !x.proje ? '<s>' + TL(x.liste) + '</s>' : '') + '<b>' + TL(x.net) + '</b></div></div>';
    }).join('');
    // V14.6: ANLAŞILAN TUTAR = müşterinin ödeyeceği toplam (Sepet/Abaküs ile aynı). Kart/taksit varsa vade farkı dahil tutar gösterilir; nakit karşılığı yalnız yöneticiye.
    const alt = altToplam(k), ind = sayi((Number(p.indirim) || 0) + (Number(p.ekIndirim) || 0)), nak = sayi(p.nakit);
    const yon = !!X.isAdmin;
    const firma = sayi(dis.reduce((s, d) => s + (Number(d.tutar) || 0), 0));
    const nakitK = Math.max(0, sayi(alt - ind));                       // standart nakit karşılığı
    const genel = (nak > 0 || firma > 0) ? sayi(nak + firma) : nakitK;   // anlaşılan genel toplam (mağaza + 3P)
    const fark = sayi(genel - nakitK);                                  // + : vade farkı / ek, − : başka düzeltme
    const ab = p.abakus && p.abakus.type !== 'proje' ? p.abakus : null, tks = ab ? Number(ab.taksit) || 0 : 0;
    let top = '<div class="tkl-top"><div><span>Alt toplam · ' + k.length + ' ürün</span><span>' + TL(alt) + '</span></div>';
    if (ind > 0) top += '<div class="tkl-ind"><span>İndirim' + (p.pazarlikNotu ? ' · ' + esc(p.pazarlikNotu) : '') + '</span><span>− ' + TL(ind) + '</span></div>';
    else if (ind < -0.5) top += '<div class="tkl-ek"><span>Fiyat artışı (anlaşma)</span><span>+ ' + TL(-ind) + '</span></div>';
    if (yon && Math.abs(fark) >= 1 && ab) top += '<div class="tkl-ek"><span>' + (fark > 0 ? 'Vade farkı / ek' : 'Diğer düzeltme') + '</span><span>' + (fark > 0 ? '+ ' : '− ') + TL(Math.abs(fark)) + '</span></div>';
    if (genel > 0) top += '<div class="tkl-gt"><span>🤝 Anlaşılan tutar</span><span>' + TL(genel) + '</span></div>';
    if (ab && tks >= 1 && nak > 0) {
      const kartK = sayi(Number(ab.kartTutar) > 0 ? ab.kartTutar : nak), pes = sayi(ab.pesin), aylik = Number(ab.aylik) > 0 ? Number(ab.aylik) : Math.ceil(kartK / tks);
      top += '<div class="tkl-plan">💳 ' + esc(ab.kart || ab.label || 'Kart') + ' · ' + (pes > 0 ? 'peşin ' + TL(pes) + ' + ' : '') + (tks > 1 ? tks + ' taksit × ' + TL(aylik) : 'tek çekim') + (!yon && fark >= 1 ? ' <i>(vade dahil)</i>' : '') + '</div>';
    } else if (!firma && !projeOdeme && nak > 0) top += '<div class="tkl-plan">💵 Nakit / EFT</div>';
    if (yon && ab && Math.abs(fark) >= 1) top += '<div class="tkl-ek"><span>Nakit karşılığı</span><span>' + TL(nakitK) + '</span></div>';
    if (firma > 0) top += '<div class="tkl-fm"><span>Mağazaya ' + TL(Math.max(0, (Number(p.magazaTutar) || nak))) + '</span><span>Firmaya (3P) ' + TL(firma) + '</span></div>';
    else if (projeOdeme) top += '<div class="tkl-fm"><span>❖ Ödeme firmaya (3P) yapılır</span><span></span></div>';
    top += '</div>';
    const odk = p.abakus && p.abakus.odemeInd > 0 ? '<div class="tkl-pn">💳 Ödeme kampanyası' + (X.isAdmin ? ' −' + X.fmt(p.abakus.odemeInd) + ' · ' + esc(p.abakus.kart || '') + ' ' + (p.abakus.taksit || '') + ' taksit' : '') + '</div>' : '';
    const tamN = (p.urunler || []).some(u => u && u._tamDurum && u._tamDurum.durum === 'acik') ? '<div class="tkl-pn">Paket fiyatı: bu fiyat, paketteki aksesuarlarla birlikte geçerlidir.</div>' : '';   // V14.25
    return '<div class="tkl-urunler">' + satir + top + '</div>' + odk + tamN;
  }

  function oncekiBlok(p, X) {
    const L = p.oncekiler || []; if (!L.length) return '';
    const tr = d => new Date(d).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' }) + ' ' + new Date(d).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    return '<details class="prop-prev"><summary>📜 Önceki teklifler (' + L.length + ')</summary>' + L.map(o => {
      const k = Array.isArray(o.kalem) ? o.kalem : [];
      return '<details class="pv-rev"><summary><span>' + tr(o.ts) + ' · <b>' + esc(String(o.user || '').split('@')[0]) + '</b></span><span>' + ((o.tutar || o.altToplam) ? TL(o.tutar || o.altToplam) : (o.adet + ' ürün')) + '</span></summary>'
        + (k.length ? k.map(x => '<div class="pv-sat"><span>' + esc(x.urun) + (x.proje ? ' ❖' : '') + '</span><span>' + TL(x.net) + '</span></div>').join('') + '<div class="pv-alt"><span>Alt toplam</span><span>' + TL(o.altToplam || k.reduce((s, x) => s + x.net, 0)) + '</span></div>' : '<div class="pv-sat"><span>' + esc(o.urun || '') + '</span><span>' + o.adet + ' ürün</span></div>')
        + (o.odeme ? '<div class="pv-not">💳 ' + esc(o.odeme) + '</div>' : '') + (o.not ? '<div class="pv-not">📝 ' + esc(o.not) + '</div>' : '') + '</details>';
    }).join('') + '</details>';
  }

  // Eski teklifin sade özeti — yeni teklifte "Önceki teklifler" olarak durur
  function ozet(o) {
    const k = kalemler(o.urunler);
    return { ts: o.ts, user: o.user, tutar: Math.round(Number(o.nakit) || 0), adet: k.length, kalem: k.map(x => ({ urun: x.urun, net: x.net, proje: x.proje })), altToplam: altToplam(k), odeme: String(o.odeme || '').slice(0, 90), not: String(o.not || '').slice(0, 160) };
  }


  // V12.89: WhatsApp teklif gövdesi — tek yer. Kurallar: ürün ürün fiyat yazılır; indirim / pazarlık / vade farkı YAZILMAZ;
  // ❖ (proje) ürün sabit fiyatıyla "firmaya ödenir" notuyla; mağaza ürünlerinin fiyatları, müşterinin mağazaya ödeyeceği toplama
  // orantılanır (toplam = ödeme bloğundaki toplam, indirim fiyata yedirilmiş olur).
  function waGovde(d) {
    const k = kalemler(d.urunler), m = k.map((x, i) => i).filter(i => !k[i].proje), net = k.map(x => x.net);
    const S = m.reduce((s, i) => s + net[i], 0), hedef = Math.round(Number(d.magazaToplam) || 0);
    if (m.length && S > 0 && hedef > 0) {
      let dag = 0;
      m.forEach((i, j) => { const v = j === m.length - 1 ? hedef - dag : Math.round(net[i] * hedef / S); net[i] = Math.max(0, v); dag += net[i]; });
    } else m.forEach(i => { net[i] = Math.round(net[i]); });
    let o = 'Aygün AVM Teklif\n\n*Sn* ' + (d.ad || '-') + '\n*Telefon* ' + (d.phone || '') + '\n\n`Ürünler`\n';
    k.forEach((x, i) => { o += '  - ' + x.urun + (x.adet > 1 ? ' (' + x.adet + ' adet)' : '') + ' *' + TL(net[i]) + '*' + (x.proje ? ' ❖ _(firmaya ödenir)_' : '') + '\n'; });
    const proj = k.some(x => x.proje);
    o += '\n';
    if (d.disBlok) o += d.disBlok;
    if (d.magazaBlok) o += d.magazaBlok;
    if (proj && d.magazaBlok && k.length > 1) o += '\n_Genel toplam ' + TL(net.reduce((s, v) => s + v, 0)) + '_';
    if ((d.urunler || []).some(u => u && u._tamDurum && u._tamDurum.durum === 'acik')) o += '\n\n_Paket fiyatı: bu fiyat, paketteki aksesuarlarla birlikte geçerlidir._';   // V14.26
    return o.replace(/\s+$/, '');
  }

  function kart(p, X) {
    const { fmtDate, _tarih, isExpired, _lazyMarkExpired, _calcHeatScore, _heatBadge, _propStockWarning, _propPriceChange, teklifSureGun } = X;
    const isAdmin = () => X.isAdmin, _esc = X.esc, fmt = X.fmt, currentUser = { Email: X.me };
  try {
  const statusMap = {bekliyor:'⏳ Bekliyor', satisDondu:'✅ Satışa Döndü', iptal:'✕ İptal', sureDoldu:'⌛ Süresi Doldu'};
  const statusCls = {bekliyor:'status-bekliyor', satisDondu:'status-satis-dondu', iptal:'status-iptal', sureDoldu:'status-sure-doldu'};
  const me = X.me;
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

    // Düğmeler (V12.86): Satışa döndü · Düzenle (sepete döndürür) · Not. Diğer işlemler kaldırıldı.
    const btns = [];
    if (canAct && isActive) btns.push(`<button class="pact-btn pact-green haptic-btn" onclick="propSatisDon('${p.id}')" title="Satışa döndü">✓ <span class="pact-label">Satışa döndü</span></button>`);
    if (isActive) btns.push(`<button class="pact-btn pact-edit haptic-btn" onclick="teklifRevizeSepet('${p.id}')" title="Teklifi sepete al: ürün ekle/çıkar; müşteri bilgisi, indirim ve ödeme korunur" style="color:#7c3aed;border-color:#e9d5ff;background:#faf5ff;font-weight:700${priceChg ? ';animation:prop-pulse 1.8s infinite' : ''}">🛒 <span class="pact-label">Düzenle${priceChg ? ' · fiyat değişti' : ''}</span></button>`);
    const canNote = isAdmin() || p.user === me || p.gizlilik === 'acik' || !p.gizlilik;
    if (isActive && p.phone && (isAdmin() || p.user === me)) btns.push(`<button class="pact-btn pact-wa haptic-btn" onclick="teklifKuyrugaGonder('${p.id}')" title="Teklifi müşteriye şirket WhatsApp hattından gönder" style="color:#0f6b3a;border-color:#bbf7d0;background:#f0fdf4;font-weight:700">📲 <span class="pact-label">Müşteriye gönder</span></button>`);   // V14.7
    if (isAdmin() && isActive) btns.push(`<button class="pact-btn pact-urun haptic-btn" onclick="teklifSepeteEkle('${p.id}')" title="Yalnız ürünleri güncel fiyatla sepete al (müşteri bilgisi ve indirim alınmaz)">🧺 <span class="pact-label">Yalnız ürünler</span></button>`);
    if (isAdmin() && !isActive) btns.push(`<button class="pact-btn haptic-btn" onclick="propYenidenAc('${p.id}')" title="Teklifi tekrar bekliyor durumuna al (yönetici)" style="color:#0f6b3a;border-color:#bbf7d0;background:#f0fdf4;font-weight:700">↩ <span class="pact-label">Yeniden aç</span></button>`);
    if (isAdmin() && p.durum === 'sureDoldu') btns.push(`<button class="pact-btn haptic-btn" onclick="propSureUzat('${p.id}')" title="Süreyi uzat ve aç (yönetici)">📅 <span class="pact-label">Süre uzat</span></button>`);
    if (isAdmin() && p.durum === 'bekliyor') btns.push(`<button class="pact-btn haptic-btn" onclick="propSureUzat('${p.id}')" title="Süreyi uzat (yönetici)">📅 <span class="pact-label">Süre uzat</span></button>`);
    if (canNote) btns.push(`<button class="pact-btn pact-note haptic-btn" onclick="openPropNote('${p.id}')" title="Not ekle">📝 <span class="pact-label">Not${noteCount ? ' (' + noteCount + ')' : ''}</span></button>`);

    const userTag = `<span class="proposal-tag prop-user-tag" style="${p.user===me?'background:#dcfce7;color:#15803d':''}">👤 ${p.user.split('@')[0]}</span>`;
    const gizliTag = p.gizlilik==='kapali' ? `<span class="proposal-tag" style="background:#f3e8ff;color:#7c3aed">🔒</span>` : '';
    const _sg = teklifSureGun(p);
    const sureTag = (p.sureBitis ? `<span class="proposal-tag" style="background:#fff7ed;color:#c2410c">⏰ ${new Date(p.sureBitis).toLocaleDateString('tr-TR')}</span>` : '')
      + (_sg <= 0 ? '<span class="proposal-tag" style="background:#fee2e2;color:#b91c1c;font-weight:800">🔔 Bugün son gün</span>' : _sg === 1 ? '<span class="proposal-tag" style="background:#fef3c7;color:#92400e">🔔 Yarın son gün</span>' : '')
      + (p.takipSatisi ? `<span class="proposal-tag" style="background:#dcfce7;color:#15803d;font-weight:800">🏅 Takip satışı · ${p.takipGun} gün</span>` : '')
      + (p.bilgiSatistaGuncellendi ? '<span class="proposal-tag" style="background:#e0f2fe;color:#0369a1">📇 Bilgi satışta tamamlandı</span>' : '')
      + (p.oncekiId ? '<span class="proposal-tag" style="background:#ede9fe;color:#6d28d9">🔁 Güncel teklif</span>' : '');
    const adminNotes = (p.adminNot||[]).length
      ? `<div class="prop-note-timeline">${(p.adminNot||[]).map(n=>`
          <div class="prop-tl-item">
            <div class="prop-tl-dot"></div>
            <div class="prop-tl-body">
              <span class="prop-tl-who">${n.who.split('@')[0]}${n.sepet ? ' · 📝 teklif notu' : ''}</span>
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
        <span class="proposal-name">${esc(p.custName)}</span>
        <span class="proposal-meta">${fmtDate(p.ts)}</span>
      </div>
      <div class="proposal-body">
        <div class="proposal-row">
          <span class="proposal-tag"><a href="tel:${p.phone}" style="color:inherit;text-decoration:none">📞 ${p.phone}</a></span>
          <span class="proposal-tag">💳 ${p.odeme||'—'}</span>
          ${userTag}${gizliTag}${sureTag}${heatTag}
        </div>
        ${urunBlok(p, X)}
        ${adminNotes}
      </div>
      ${oncekiBlok(p, X)}
      ${btns.length ? `<div class="proposal-action-bar">${btns.join('')}</div>` : ''}
    </div>`;
  } catch(e) {
    console.error('Teklifler.kart hatası:', e, p);
    return `<div class="proposal-card" style="padding:10px;color:#dc2626">⚠️ ${esc(p.custName||'?')} — render hatası: ${esc(e.message)}</div>`;
  }
  }

  W.Teklifler = { kart, waGovde, kalemler, altToplam, projeKontrol, ozet, surum: 'V14.6' };
})(window);
