(function () {
  'use strict';

  const state = {
    lang: localStorage.getItem('msd_lang') || 'ar',
    currency: localStorage.getItem('msd_curr') || 'MAD',
    config: null,
    cart: JSON.parse(localStorage.getItem('msd_cart_v1') || '[]'),
    lastDomainResult: null
  };

  function dict() {
    return window.MSD_I18N[state.lang] || window.MSD_I18N.ar;
  }

  function formatMoney(amountMad) {
    const mad = Number(amountMad) || 0;
    const s = (state.config && state.config.settings) || {};
    const usdRate = Number(s.usdRateMad) || 10;
    const eurRate = Number(s.eurRateMad) || 10.8;

    if (state.currency === 'USD') {
      return '$' + (mad / usdRate).toFixed(2);
    }
    if (state.currency === 'EUR') {
      return '€' + (mad / eurRate).toFixed(2);
    }
    return `${mad} MAD`;
  }

  function planName(p) {
    if (state.lang === 'fr') return p.nameFr || p.nameAr;
    if (state.lang === 'en') return p.nameEn || p.nameAr;
    return p.nameAr;
  }

  function showToast(msg) {
    const el = document.getElementById('msdToast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      el.hidden = true;
    }, 2800);
  }

  function saveCart() {
    localStorage.setItem('msd_cart_v1', JSON.stringify(state.cart));
    renderCart();
  }

  function addToCart(item) {
    const existing = state.cart.find(x => x.id === item.id);
    if (existing) {
      existing.qty = (existing.qty || 1) + 1;
    } else {
      state.cart.push({ ...item, qty: 1 });
    }
    if (item.domainName) {
      const domInp = document.getElementById('checkoutDomainInput');
      if (domInp && !domInp.value.trim()) domInp.value = item.domainName;
    }
    saveCart();
    document.getElementById('cartBackdrop').hidden = false;
  }

  function renderTldStrip() {
    const box = document.getElementById('tldStripContainer');
    if (!box || !state.config) return;
    box.innerHTML = '';
    (state.config.tldPricing || []).forEach(t => {
      const chip = document.createElement('div');
      chip.className = 'tld-chip';
      chip.innerHTML = `<strong>${t.ext}</strong> <span>${formatMoney(t.priceMad)}</span>`;
      chip.addEventListener('click', () => {
        const inp = document.getElementById('domainSearchInput');
        const base = inp.value.trim().split('.')[0] || 'msdproject';
        inp.value = base + t.ext;
        document.getElementById('domainSearchForm').requestSubmit();
      });
      box.appendChild(chip);
    });
  }

  function renderDomainResults(res) {
    const box = document.getElementById('domainResultsBox');
    if (!box || !res || !res.primary) return;
    const d = dict().domainRes;
    box.hidden = false;

    const p = res.primary;
    const inCartPrimary = state.cart.some(c => c.id === 'dom_' + p.domain);

    let html = `
      <div class="dom-primary-banner ${p.available ? 'available' : 'taken'}">
        <div>
          <div style="font-size:0.84rem;font-weight:700;margin-bottom:4px;">
            ${p.available ? d.availableBadge : d.takenBadge}
          </div>
          <strong style="font-size:1.3rem;" dir="ltr">${p.domain}</strong>
        </div>
        <div style="display:flex;align-items:center;gap:12px;">
          <strong style="font-size:1.2rem;color:#38bdf8;">${formatMoney(p.priceMad)} <small style="font-weight:500;color:#94a3b8;">${d.perYear}</small></strong>
          ${
            p.available
              ? `<button type="button" class="btn btn-primary add-dom-btn" data-dom="${p.domain}" data-price="${p.priceMad}">
                   ${inCartPrimary ? d.addedBtn : d.addDomainBtn}
                 </button>`
              : ''
          }
        </div>
      </div>
    `;

    const availAlts = (res.suggestions || []).filter(s => s.available);
    if (availAlts.length > 0) {
      html += `<div style="font-size:0.84rem;color:#94a3b8;margin-bottom:8px;">${d.altTitle}</div><div class="dom-alt-grid">`;
      availAlts.forEach(alt => {
        html += `
          <div class="dom-alt-card">
            <div>
              <strong dir="ltr">${alt.domain}</strong>
              <div style="font-size:0.78rem;color:#38bdf8;">${formatMoney(alt.priceMad)} ${d.perYear}</div>
            </div>
            <button type="button" class="btn btn-outline add-dom-btn" style="padding:7px 12px;font-size:0.8rem;" data-dom="${alt.domain}" data-price="${alt.priceMad}">
              +
            </button>
          </div>
        `;
      });
      html += `</div>`;
    }

    box.innerHTML = html;
    box.querySelectorAll('.add-dom-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const dom = btn.dataset.dom;
        const pr = Number(btn.dataset.price) || 119;
        addToCart({
          id: 'dom_' + dom,
          type: 'domain',
          title: `Domain Registration: ${dom} (1 Year + Privacy)`,
          domainName: dom,
          priceMad: pr
        });
        renderDomainResults(res);
      });
    });
  }

  function renderHostingAndVpsPlans() {
    if (!state.config) return;
    const d = dict();

    const hGrid = document.getElementById('hostingPlansGrid');
    if (hGrid) {
      hGrid.innerHTML = '';
      (state.config.hostingPlans || []).forEach(p => {
        const card = document.createElement('div');
        card.className = 'plan-card' + (p.featured ? ' featured' : '');
        card.innerHTML = `
          ${p.featured ? `<div class="plan-pop-ribbon">${d.hosting.popularTag}</div>` : ''}
          <h3 class="plan-title">${planName(p)}</h3>
          <div class="plan-price">
            <strong>${formatMoney(p.priceMonthlyMad)}</strong>
            <small>${d.hosting.perMonth}</small>
          </div>
          <ul class="plan-specs">
            <li>${p.storage}</li>
            <li>${p.websites}</li>
            <li>${p.bandwidth}</li>
            <li>${p.ssl}</li>
            <li>${p.protection}</li>
            <li>${p.backups}</li>
            <li>${p.controlPanel}</li>
          </ul>
          <button type="button" class="btn ${p.featured ? 'btn-primary' : 'btn-outline'} btn-block">
            ${d.hosting.orderBtn}
          </button>
        `;
        card.querySelector('button').addEventListener('click', () => {
          addToCart({
            id: p.id,
            type: 'hosting',
            title: planName(p),
            priceMad: p.priceMonthlyMad
          });
        });
        hGrid.appendChild(card);
      });
    }

    const vGrid = document.getElementById('vpsPlansGrid');
    if (vGrid) {
      vGrid.innerHTML = '';
      (state.config.vpsPlans || []).forEach(v => {
        const card = document.createElement('div');
        card.className = 'plan-card' + (v.featured ? ' featured' : '');
        card.innerHTML = `
          ${v.featured ? `<div class="plan-pop-ribbon">${d.hosting.popularTag}</div>` : ''}
          <h3 class="plan-title">${planName(v)}</h3>
          <div class="plan-price">
            <strong>${formatMoney(v.priceMonthlyMad)}</strong>
            <small>${d.hosting.perMonth}</small>
          </div>
          <ul class="plan-specs">
            <li><strong>CPU:</strong> ${v.cpu}</li>
            <li><strong>RAM:</strong> ${v.ram}</li>
            <li><strong>NVMe:</strong> ${v.storage}</li>
            <li><strong>Network:</strong> ${v.bandwidth}</li>
            <li>${v.rootAccess}</li>
            <li>${v.ddos}</li>
          </ul>
          <button type="button" class="btn ${v.featured ? 'btn-primary' : 'btn-outline'} btn-block">
            ${d.servers.orderServerBtn}
          </button>
        `;
        card.querySelector('button').addEventListener('click', () => {
          addToCart({
            id: v.id,
            type: 'vps',
            title: planName(v),
            priceMad: v.priceMonthlyMad
          });
        });
        vGrid.appendChild(card);
      });
    }
  }

  function renderSecurityAndManager() {
    const d = dict();
    const sGrid = document.getElementById('securityCardsGrid');
    if (sGrid) {
      sGrid.innerHTML = (d.security.cards || [])
        .map(
          c => `
          <div class="sec-card">
            <div class="sec-ico">${c.icon}</div>
            <h3>${c.title}</h3>
            <p>${c.desc}</p>
          </div>
        `
        )
        .join('');
    }

    const mList = document.getElementById('managerFeatList');
    if (mList) {
      mList.innerHTML = (d.managerPreview.features || []).map(f => `<li>${f}</li>`).join('');
    }
  }

  function renderCart() {
    const d = dict().cart;
    const countBadge = document.getElementById('cartCountBadge');
    const totalCount = state.cart.reduce((s, i) => s + (i.qty || 1), 0);
    if (countBadge) countBadge.textContent = String(totalCount);

    const listEl = document.getElementById('cartItemsList');
    if (!listEl) return;

    if (state.cart.length === 0) {
      listEl.innerHTML = `<p style="color:#94a3b8;text-align:center;padding:28px 0;">${d.empty}</p>`;
    } else {
      listEl.innerHTML = '';
      state.cart.forEach(item => {
        const row = document.createElement('div');
        row.className = 'cart-row';
        row.innerHTML = `
          <div>
            <strong style="font-size:0.9rem;">${item.title}</strong>
            <div style="font-size:0.8rem;color:#38bdf8;">${formatMoney(item.priceMad)} × ${item.qty || 1}</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="close-btn dec-btn" style="width:28px;height:28px;">−</button>
            <b>${item.qty || 1}</b>
            <button type="button" class="close-btn inc-btn" style="width:28px;height:28px;">+</button>
          </div>
        `;
        row.querySelector('.dec-btn').addEventListener('click', () => {
          if ((item.qty || 1) > 1) item.qty--;
          else state.cart = state.cart.filter(x => x.id !== item.id);
          saveCart();
        });
        row.querySelector('.inc-btn').addEventListener('click', () => {
          item.qty = (item.qty || 1) + 1;
          saveCart();
        });
        listEl.appendChild(row);
      });
    }

    const totalMad = state.cart.reduce((s, i) => s + (Number(i.priceMad) || 0) * (i.qty || 1), 0);
    const totEl = document.getElementById('cartTotalDisplay');
    if (totEl) totEl.textContent = formatMoney(totalMad);
  }

  function applyLanguage(lang) {
    if (!window.MSD_I18N[lang]) lang = 'ar';
    state.lang = lang;
    localStorage.setItem('msd_lang', lang);
    const d = dict();

    document.documentElement.lang = lang;
    document.documentElement.dir = d.dir;

    document.querySelectorAll('.lang-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.lang === lang);
    });

    document.querySelectorAll('[data-i18n]').forEach(el => {
      const keys = el.dataset.i18n.split('.');
      let val = d;
      for (const k of keys) val = val && val[k];
      if (typeof val === 'string') el.textContent = val;
    });

    document.getElementById('domainSearchInput').placeholder = d.hero.domainPlaceholder;
    document.getElementById('clientLookupInput').placeholder = d.portal.placeholder;
    document.getElementById('checkoutNameInput').placeholder = d.cart.namePlaceholder;
    document.getElementById('checkoutEmailInput').placeholder = d.cart.emailPlaceholder;
    document.getElementById('checkoutPhoneInput').placeholder = d.cart.phonePlaceholder;

    renderTldStrip();
    if (state.lastDomainResult) renderDomainResults(state.lastDomainResult);
    renderHostingAndVpsPlans();
    renderSecurityAndManager();
    renderCart();
  }

  function formatRichMarkdown(txt) {
    return String(txt || '')
      .replace(/[<>]/g, '')
      .replace(/^###\s+(.*)$/gm, '<h4 style="color:#38bdf8;margin:14px 0 6px;font-size:1.08rem;">$1</h4>')
      .replace(/\*\*(.*?)\*\*/g, '<strong style="color:#fff;">$1</strong>')
      .replace(/`(.*?)`/g, '<code style="background:rgba(56,189,248,0.14);padding:2px 6px;border-radius:6px;color:#38bdf8;">$1</code>')
      .replace(/\n/g, '<br/>');
  }

  function openArticleModal(art) {
    if (!art) return;
    document.getElementById('readerArtCategory').textContent = `${art.coverEmoji || '📝'} ${art.category || 'مقال'}`;
    document.getElementById('readerArtTitle').textContent = art.title;
    document.getElementById('readerArtMeta').textContent = `📅 ${(art.createdAt || '').slice(0, 10)} • 👁️ ${(art.views || 1) + 1} قراءة • 🏷️ ${art.keywords || ''}`;
    document.getElementById('readerArtBody').innerHTML = formatRichMarkdown(art.content);

    const vBox = document.getElementById('readerArtVideoBox');
    if (art.videoUrl && /^https?:\/\//i.test(art.videoUrl)) {
      vBox.hidden = false;
      vBox.innerHTML = `<a href="${art.videoUrl}" target="_blank" class="btn btn-outline btn-block">▶️ مشاهدة الفيديو المرفق بالمقال ↗</a>`;
    } else {
      vBox.hidden = true;
      vBox.innerHTML = '';
    }

    const shareUrl = encodeURIComponent(window.location.href.split('#')[0] + '#articles-section');
    const shareTxt = encodeURIComponent(`${art.title} — عبر منصة MSD HOST`);
    document.getElementById('shareArtWhatsapp').href = `https://wa.me/?text=${shareTxt}%20${shareUrl}`;
    document.getElementById('shareArtFacebook').href = `https://www.facebook.com/sharer/sharer.php?u=${shareUrl}`;
    document.getElementById('shareArtTwitter').href = `https://twitter.com/intent/tweet?text=${shareTxt}&url=${shareUrl}`;

    document.getElementById('articleReaderModal').hidden = false;
    fetch(`/api/articles/view/${encodeURIComponent(art.id)}`, { method: 'POST' }).catch(() => {});
  }

  function renderArticlesAndPages() {
    if (!state.config) return;
    const s = state.config.settings || {};

    // Visual Identity Custom Colors
    if (s.primaryColor) document.documentElement.style.setProperty('--cyan', s.primaryColor);
    if (s.accentColor) document.documentElement.style.setProperty('--emerald', s.accentColor);

    // Dynamic On-Page SEO + Google Verification + Google Analytics
    if (s.seoTitle) {
      document.title = s.seoTitle;
      const ogT = document.getElementById('ogTitleTag');
      if (ogT) ogT.content = s.seoTitle;
    }
    if (s.seoDescription) {
      const mD = document.getElementById('metaDescTag');
      const ogD = document.getElementById('ogDescTag');
      if (mD) mD.content = s.seoDescription;
      if (ogD) ogD.content = s.seoDescription;
    }
    if (s.seoKeywords) {
      const mK = document.getElementById('metaKeywordsTag');
      if (mK) mK.content = s.seoKeywords;
    }
    if (s.googleSearchConsoleCode) {
      const gsc = document.getElementById('metaGscTag');
      if (gsc) gsc.content = s.googleSearchConsoleCode;
    }
    if (s.googleAnalyticsId && !window.__msdGaLoaded) {
      window.__msdGaLoaded = true;
      const gaScript = document.createElement('script');
      gaScript.async = true;
      gaScript.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(s.googleAnalyticsId)}`;
      document.head.appendChild(gaScript);
    }

    // About Us & Social Channels
    const aboutEl = document.getElementById('publicAboutUsText');
    if (aboutEl && s.aboutUsHtml) {
      aboutEl.innerHTML = formatRichMarkdown(s.aboutUsHtml);
    }
    const yt = document.getElementById('linkYoutube');
    const tk = document.getElementById('linkTiktok');
    const ig = document.getElementById('linkInstagram');
    if (yt && s.youtubeUrl) yt.href = s.youtubeUrl;
    if (tk && s.tiktokUrl) tk.href = s.tiktokUrl;
    if (ig && s.instagramUrl) ig.href = s.instagramUrl;

    // CMS Articles Cards
    const aGrid = document.getElementById('cmsArticlesGrid');
    if (aGrid) {
      const articles = state.config.cmsArticles || [];
      aGrid.innerHTML = '';
      articles.forEach(art => {
        const card = document.createElement('article');
        card.className = 'plan-card';
        card.style.display = 'flex';
        card.style.flexDirection = 'column';
        card.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <span class="sec-badge" style="margin:0;">${art.coverEmoji || '📝'} ${art.category || 'مقال'}</span>
            <small style="color:#94a3b8;">👁️ ${art.views || 1}</small>
          </div>
          <h3 style="font-size:1.15rem;margin-bottom:10px;line-height:1.45;">${art.title}</h3>
          <p style="color:#94a3b8;font-size:0.88rem;line-height:1.7;flex:1;margin-bottom:16px;">
            ${art.summary || String(art.content || '').slice(0, 130) + '...'}
          </p>
          <button type="button" class="btn btn-outline btn-block read-art-btn">📖 قراءة المقال كاملاً والمشاركة</button>
        `;
        card.querySelector('.read-art-btn').addEventListener('click', () => openArticleModal(art));
        aGrid.appendChild(card);
      });
    }
  }

  async function loadPublicConfig() {
    // Fast Instant Cache paint first (Page Speed Optimization!)
    try {
      const cached = sessionStorage.getItem('msd_fast_cfg_cache');
      if (cached && !state.config) {
        state.config = JSON.parse(cached);
        renderArticlesAndPages();
      }
    } catch (_) {}

    try {
      const r = await fetch('/api/public-config');
      if (!r.ok) return;
      state.config = await r.json();
      try { sessionStorage.setItem('msd_fast_cfg_cache', JSON.stringify(state.config)); } catch (_) {}

      const s = state.config.settings || {};
      if (s.brandName) document.getElementById('publicBrandTitle').textContent = s.brandName;
      if (s.brandSubtitle) document.getElementById('publicBrandSub').textContent = s.brandSubtitle;

      const dcSel = document.getElementById('checkoutServerNodeSelect');
      if (dcSel && Array.isArray(state.config.serverLocations)) {
        dcSel.innerHTML = state.config.serverLocations
          .map(loc => `<option value="${loc.name}">${loc.name} (${loc.locationEn})</option>`)
          .join('');
      }
      applyLanguage(state.lang);
      renderArticlesAndPages();
    } catch (_) {}
  }

  async function submitCheckout(viaWhatsapp) {
    const d = dict().cart;
    const errEl = document.getElementById('checkoutErrorMsg');
    errEl.hidden = true;

    if (state.cart.length === 0) {
      errEl.textContent = d.empty;
      errEl.hidden = false;
      return;
    }

    const customerName = document.getElementById('checkoutNameInput').value.trim();
    const customerEmail = document.getElementById('checkoutEmailInput').value.trim();
    const customerPhone = document.getElementById('checkoutPhoneInput').value.trim();
    const primaryDomain = document.getElementById('checkoutDomainInput').value.trim();
    const serverLocation = document.getElementById('checkoutServerNodeSelect').value;

    if (!customerName || customerPhone.replace(/\D/g, '').length < 8 || !primaryDomain) {
      errEl.textContent = d.fillAlert;
      errEl.hidden = false;
      return;
    }

    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName,
        customerEmail,
        customerPhone,
        primaryDomain,
        serverLocation,
        items: state.cart
      })
    });

    const data = await res.json();
    if (!res.ok) {
      errEl.textContent = d.fillAlert;
      errEl.hidden = false;
      return;
    }

    const ord = data.order;
    if (viaWhatsapp) {
      const waNum = ((state.config && state.config.settings && state.config.settings.whatsappNumber) || '212715962484').replace(/\D/g, '');
      const txt = [
        `🛡️ *MSD HOST — NEW CLOUD ORDER*`,
        `🔖 Code: *${ord.orderCode}*`,
        `👤 ${ord.customerName}`,
        `📞 ${ord.customerPhone}`,
        `🌐 Domain: *${ord.primaryDomain}*`,
        `🖥️ Data Center: ${ord.serverLocation}`,
        `📦 Items: ${ord.items.map(i => `${i.title} (×${i.qty})`).join(' + ')}`,
        `💰 Total: *${formatMoney(ord.totalMad)}*`
      ].join('\n');
      window.open(`https://wa.me/${waNum}?text=${encodeURIComponent(txt)}`, '_blank');
    }

    state.cart = [];
    saveCart();
    document.getElementById('cartBackdrop').hidden = true;

    const cert = document.getElementById('orderCertBox');
    cert.innerHTML = `
      <div>🔖 <strong>Order Code:</strong> <span dir="ltr" style="color:#38bdf8;font-weight:900;">${ord.orderCode}</span></div>
      <div>🌐 <strong>Domain:</strong> <span dir="ltr">${ord.primaryDomain}</span></div>
      <div>🖥️ <strong>Server Node:</strong> <span dir="ltr">${ord.serverLocation}</span></div>
      <div>🔒 <strong>Security:</strong> TLS 1.3 Auto-SSL + WAF 100% Active</div>
      <div>💰 <strong>Total:</strong> ${formatMoney(ord.totalMad)}</div>
    `;
    document.getElementById('orderSuccessModal').hidden = false;
  }

  function initEvents() {
    document.querySelectorAll('.lang-btn').forEach(b => {
      b.addEventListener('click', () => applyLanguage(b.dataset.lang));
    });

    const currSel = document.getElementById('currencySelect');
    currSel.value = state.currency;
    currSel.addEventListener('change', () => {
      state.currency = currSel.value;
      localStorage.setItem('msd_curr', state.currency);
      renderTldStrip();
      if (state.lastDomainResult) renderDomainResults(state.lastDomainResult);
      renderHostingAndVpsPlans();
      renderCart();
    });

    // Discreet 5-click shortcut on MSD HOST Brand Logo -> Opens Private Admin Cloud Control Center!
    const logo = document.getElementById('msdBrandLogo');
    let clicks = 0;
    let clickTimer = null;
    logo.addEventListener('click', e => {
      clicks++;
      clearTimeout(clickTimer);
      if (clicks >= 5) {
        e.preventDefault();
        clicks = 0;
        window.location.href = './admin.html';
      } else {
        clickTimer = setTimeout(() => { clicks = 0; }, 1600);
      }
    });

    document.getElementById('mobileMenuBtn').addEventListener('click', () => {
      document.getElementById('navLinks').classList.toggle('open');
    });

    document.getElementById('domainSearchForm').addEventListener('submit', async e => {
      e.preventDefault();
      const q = document.getElementById('domainSearchInput').value.trim();
      if (!q) return;
      const btn = document.getElementById('domainSearchBtn');
      const d = dict().hero;
      btn.disabled = true;
      btn.textContent = d.searchingBtn;
      try {
        const r = await fetch(`/api/domains/check?domain=${encodeURIComponent(q)}`);
        const res = await r.json();
        if (r.ok) {
          state.lastDomainResult = res;
          renderDomainResults(res);
        }
      } finally {
        btn.disabled = false;
        btn.textContent = d.searchBtn;
      }
    });

    document.getElementById('openCartBtn').addEventListener('click', () => {
      document.getElementById('cartBackdrop').hidden = false;
    });
    document.getElementById('closeCartBtn').addEventListener('click', () => {
      document.getElementById('cartBackdrop').hidden = true;
    });
    document.getElementById('cartBackdrop').addEventListener('click', e => {
      if (e.target.id === 'cartBackdrop') document.getElementById('cartBackdrop').hidden = true;
    });

    document.getElementById('submitOrderDirectBtn').addEventListener('click', () => submitCheckout(false));
    document.getElementById('submitOrderWhatsappBtn').addEventListener('click', () => submitCheckout(true));
    document.getElementById('closeOrderModalBtn').addEventListener('click', () => {
      document.getElementById('orderSuccessModal').hidden = true;
    });

    // Close Article Reader & Legal Pages Modals
    const closeArtBtn = document.getElementById('closeArticleReaderBtn');
    if (closeArtBtn) {
      closeArtBtn.addEventListener('click', () => {
        document.getElementById('articleReaderModal').hidden = true;
      });
    }

    document.querySelectorAll('.legal-open-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const s = (state.config && state.config.settings) || {};
        const isPrivacy = btn.dataset.doc === 'privacy';
        document.getElementById('legalModalTitle').textContent = isPrivacy
          ? '🔒 سياسة الخصوصية (Privacy Policy — متوافقة مع Google AdSense)'
          : '📜 شروط الاستخدام (Terms of Service)';
        document.getElementById('legalModalBody').innerHTML = formatRichMarkdown(
          isPrivacy ? s.privacyPolicyHtml : s.termsOfServiceHtml
        );
        document.getElementById('legalDocModal').hidden = false;
      });
    });

    ['closeLegalModalBtn', 'okLegalModalBtn'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', () => { document.getElementById('legalDocModal').hidden = true; });
    });

    // Public Contact Us Form
    const cForm = document.getElementById('publicContactForm');
    if (cForm) {
      cForm.addEventListener('submit', async e => {
        e.preventDefault();
        const r = await fetch('/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            senderName: document.getElementById('contactSenderName').value.trim(),
            senderEmail: document.getElementById('contactSenderEmail').value.trim(),
            subject: document.getElementById('contactSubject').value.trim(),
            message: document.getElementById('contactMessageText').value.trim()
          })
        });
        if (r.ok) {
          cForm.reset();
          document.getElementById('contactSuccessNote').hidden = false;
          setTimeout(() => { document.getElementById('contactSuccessNote').hidden = true; }, 4500);
        }
      });
    }

    // Client Portal Lookup
    document.getElementById('clientLookupForm').addEventListener('submit', async e => {
      e.preventDefault();
      const q = document.getElementById('clientLookupInput').value.trim();
      const box = document.getElementById('clientLookupResults');
      if (!q) return;
      const r = await fetch(`/api/client/lookup?q=${encodeURIComponent(q)}`);
      const data = await r.json();
      const d = dict().portal;

      if ((!data.orders || data.orders.length === 0) && (!data.sites || data.sites.length === 0)) {
        box.innerHTML = `<div class="portal-item-card" style="color:#fca5a5;">${d.noMatch}</div>`;
        return;
      }

      let html = '';
      (data.sites || []).forEach(s => {
        html += `
          <div class="portal-item-card" style="border-color:#10b981;">
            <div>
              <strong style="color:#6ee7b7;font-size:1.05rem;" dir="ltr">🌐 ${s.domain}</strong>
              <div style="font-size:0.84rem;color:#cbd5e1;" dir="ltr">IP: ${s.ipAddress} • Node: ${s.serverNode}</div>
              <div style="font-size:0.8rem;color:#38bdf8;">🔒 ${s.sslStatus} • 🛡️ ${s.wafStatus}</div>
            </div>
            <span class="sec-badge" style="background:rgba(16,185,129,0.18);color:#6ee7b7;">● ${s.status.toUpperCase()}</span>
          </div>
        `;
      });
      (data.orders || []).forEach(o => {
        html += `
          <div class="portal-item-card">
            <div>
              <strong style="color:#38bdf8;" dir="ltr">${o.orderCode} — ${o.primaryDomain}</strong>
              <div style="font-size:0.84rem;color:#94a3b8;">${(o.items || []).map(i => i.title).join(' + ')}</div>
            </div>
            <strong>${o.status === 'active' ? '✅ Active' : '⏳ Pending Provisioning'}</strong>
          </div>
        `;
      });
      box.innerHTML = html;
    });

    // Public AI Business Agent Chat Widget
    const aiFab = document.getElementById('aiAgentFab');
    const aiDrawer = document.getElementById('aiAgentDrawer');
    const closeAiBtn = document.getElementById('closeAiAgentBtn');
    const aiForm = document.getElementById('aiPublicForm');
    const aiInput = document.getElementById('aiPublicInput');
    const aiMsgs = document.getElementById('aiChatMessages');

    async function sendPublicAiMessage(text) {
      if (!text || !aiMsgs) return;
      const uBubble = document.createElement('div');
      uBubble.style.cssText = 'align-self:flex-end;background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;padding:9px 13px;border-radius:14px;max-width:85%;';
      uBubble.textContent = text;
      aiMsgs.appendChild(uBubble);
      aiMsgs.scrollTop = aiMsgs.scrollHeight;

      try {
        const r = await fetch('/api/ai/public-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text })
        });
        const data = await r.json();
        const bBubble = document.createElement('div');
        bBubble.style.cssText = 'background:#131f36;border:1px solid rgba(56,189,248,0.25);padding:10px 13px;border-radius:14px;color:#e2e8f0;line-height:1.6;';
        bBubble.innerHTML = String(data.reply || '')
          .replace(/[<>]/g, '')
          .replace(/\*\*(.*?)\*\*/g, '<strong style="color:#38bdf8;">$1</strong>')
          .replace(/\n/g, '<br/>');

        if (data.suggestedAction && data.suggestedAction.type === 'add_domain') {
          const actBtn = document.createElement('button');
          actBtn.type = 'button';
          actBtn.className = 'btn btn-primary';
          actBtn.style.cssText = 'margin-top:8px;width:100%;padding:8px 12px;font-size:0.8rem;';
          actBtn.textContent = `🛒 أضف ${data.suggestedAction.domain} للسلة الآن`;
          actBtn.addEventListener('click', () => {
            addToCart({
              id: 'dom_' + data.suggestedAction.domain,
              type: 'domain',
              title: `Domain Registration: ${data.suggestedAction.domain} (1 Year + SSL)`,
              domainName: data.suggestedAction.domain,
              priceMad: data.suggestedAction.priceMad
            });
          });
          bBubble.appendChild(actBtn);
        }

        aiMsgs.appendChild(bBubble);
        aiMsgs.scrollTop = aiMsgs.scrollHeight;
      } catch (_) {}
    }

    if (aiFab && aiDrawer) {
      aiFab.addEventListener('click', () => {
        aiDrawer.hidden = !aiDrawer.hidden;
      });
      if (closeAiBtn) closeAiBtn.addEventListener('click', () => { aiDrawer.hidden = true; });
      if (aiForm) {
        aiForm.addEventListener('submit', e => {
          e.preventDefault();
          const val = aiInput.value.trim();
          if (!val) return;
          aiInput.value = '';
          sendPublicAiMessage(val);
        });
      }
      document.querySelectorAll('.ai-quick-chip').forEach(chip => {
        chip.addEventListener('click', () => sendPublicAiMessage(chip.dataset.msg));
      });
    }

    // Live animated CPU / RAM telemetry on Manager Preview
    setInterval(() => {
      const cpu = 14 + Math.floor(Math.random() * 11);
      const ram = 31 + Math.floor(Math.random() * 7);
      const cEl = document.getElementById('liveDemoCpu');
      const cBar = document.getElementById('liveDemoCpuBar');
      const rEl = document.getElementById('liveDemoRam');
      const rBar = document.getElementById('liveDemoRamBar');
      if (cEl) cEl.textContent = cpu + '%';
      if (cBar) cBar.style.width = cpu + '%';
      if (rEl) rEl.textContent = ram + '%';
      if (rBar) rBar.style.width = ram + '%';
    }, 3200);
  }

  document.addEventListener('DOMContentLoaded', () => {
    initEvents();
    applyLanguage(state.lang);
    loadPublicConfig();
    window.addEventListener('msd:cloud-updated', loadPublicConfig);
  });
})();
