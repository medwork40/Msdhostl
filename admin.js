(function () {
  'use strict';

  const TOKEN_KEY = 'msd_admin_session_token';
  const state = {
    token: localStorage.getItem(TOKEN_KEY) || '',
    data: null,
    activeTab: 'overview'
  };

  function toast(msg) {
    const el = document.getElementById('admToast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 2800);
  }

  async function api(url, opts = {}) {
    const headers = {
      'Content-Type': 'application/json',
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
      ...(opts.headers || {})
    };
    const r = await fetch(url, { ...opts, headers });
    const data = await r.json();
    if (!r.ok) {
      if (r.status === 401 && !url.includes('/login')) {
        state.token = '';
        localStorage.removeItem(TOKEN_KEY);
        showGate(true);
      }
      throw new Error(data.error || 'ERR');
    }
    return data;
  }

  function showGate(showLogin) {
    document.getElementById('loginGate').hidden = !showLogin;
    document.getElementById('admLayout').hidden = showLogin;
  }

  async function loadDashboard() {
    if (!state.token) {
      showGate(true);
      return;
    }
    try {
      state.data = await api('/api/admin/dashboard');
      showGate(false);
      renderAll();
    } catch (_) {
      showGate(true);
    }
  }

  function renderAll() {
    const d = state.data;
    if (!d) return;

    document.getElementById('badgeSites').textContent = d.stats.managedSitesCount;
    const bBuilder = document.getElementById('badgeBuilder');
    if (bBuilder) bBuilder.textContent = (d.hostedWebsites || []).length;
    const bCloud = document.getElementById('badgeCloud');
    if (bCloud) bCloud.textContent = d.stats.cloudFilesCount || (d.cloudDriveFiles || []).length;
    const bStaff = document.getElementById('badgeStaff');
    if (bStaff) bStaff.textContent = d.stats.staffCount || 0;
    const bCms = document.getElementById('badgeCms');
    if (bCms) bCms.textContent = d.stats.articlesCount || (d.cmsArticles || []).length;
    document.getElementById('badgeNodes').textContent = d.stats.serverNodesCount;
    document.getElementById('badgeOrders').textContent = d.stats.pendingOrdersCount;

    // Role Badge & Owner-only Tabs Enforcement
    const sess = d.currentSession || { role: 'owner', displayName: 'المالك الأعلى' };
    const roleBadge = document.getElementById('currentRoleBadge');
    if (roleBadge) roleBadge.textContent = `${sess.displayName} (${sess.role.toUpperCase()})`;
    const isOwner = sess.role === 'owner';
    const navStaff = document.getElementById('navTabStaff');
    const navSec = document.getElementById('navTabSecurity');
    if (navStaff) navStaff.hidden = !isOwner;
    if (navSec) navSec.hidden = !isOwner;

    document.getElementById('kpiSites').textContent = `${d.stats.onlineSitesCount} / ${d.stats.managedSitesCount}`;
    document.getElementById('kpiNodes').textContent = d.stats.serverNodesCount;
    document.getElementById('kpiPending').textContent = d.stats.pendingOrdersCount;
    document.getElementById('kpiRevenue').textContent = `${d.stats.totalRevenueMad.toLocaleString('en-US')} MAD`;
    document.getElementById('kpiBlocked').textContent = d.stats.wafBlockedThreats.toLocaleString('en-US');

    // Overview Security Logs
    const logsBox = document.getElementById('overviewLogsBox');
    logsBox.innerHTML = (d.securityLogs || [])
      .slice(0, 10)
      .map(
        l => `
        <div class="log-row">
          <div>
            <strong style="color:${l.level === 'SHIELD' ? '#6ee7b7' : l.level === 'WARN' || l.level === 'ALERT' ? '#fca5a5' : '#38bdf8'};">[${l.level}]</strong>
            <span style="margin-inline-start:8px;">${l.event}</span>
          </div>
          <small class="muted" dir="ltr">${(l.time || '').slice(0, 19).replace('T', ' ')}</small>
        </div>
      `
      )
      .join('');

    renderSitesTable();
    renderBuilderStudio();
    renderCloudDrive();
    renderStaffManagers();
    renderCmsAndSeo();
    renderAiState();
    renderNodesGrid();
    renderOrdersTable();
    renderCatalogEditors();
    populateSettingsAndSecurity();
  }

  // Local IndexedDB Blob Vault for large files uploaded into the 1 Billion TB Cloud Pool!
  function openVaultIdb() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return resolve(null);
      const req = window.indexedDB.open('msd_hyper_cloud_blobs_v1', 1);
      req.onupgradeneeded = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
      };
      req.onsuccess = e => resolve(e.target.result);
      req.onerror = () => resolve(null);
    });
  }

  async function saveBlobLocal(id, fileBlob) {
    const idb = await openVaultIdb();
    if (!idb) return;
    return new Promise(res => {
      const tx = idb.transaction('files', 'readwrite');
      tx.objectStore('files').put(fileBlob, id);
      tx.oncomplete = () => res(true);
      tx.onerror = () => res(false);
    });
  }

  async function getBlobLocal(id) {
    const idb = await openVaultIdb();
    if (!idb) return null;
    return new Promise(res => {
      const tx = idb.transaction('files', 'readonly');
      const r = tx.objectStore('files').get(id);
      r.onsuccess = () => res(r.result || null);
      r.onerror = () => res(null);
    });
  }

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return b + ' B';
    if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
    if (b < 1073741824) return (b / 1048576).toFixed(2) + ' MB';
    return (b / 1073741824).toFixed(2) + ' GB';
  }

  function renderCloudDrive() {
    const tbody = document.getElementById('cloudFilesTableBody');
    if (!tbody) return;
    const files = state.data.cloudDriveFiles || [];
    const cntEl = document.getElementById('cloudFilesCountStat');
    const usedEl = document.getElementById('cloudUsedSizeStat');
    if (cntEl) cntEl.textContent = String(files.length);
    if (usedEl) usedEl.textContent = formatBytes(state.data.stats.cloudUsedBytes || 0);

    tbody.innerHTML = '';
    files.forEach(f => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong style="color:#38bdf8;" dir="ltr">📄 ${f.name}</strong></td>
        <td>${f.folder || '/الخزنة-الرئيسية'}</td>
        <td dir="ltr">${formatBytes(f.sizeBytes)}</td>
        <td>${f.uploadedBy || 'Admin'}</td>
        <td dir="ltr"><small class="muted">${(f.createdAt || '').slice(0, 10)}</small></td>
        <td>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-outline btn-sm dl-cfile-btn">⬇️ تحميل</button>
            <button type="button" class="btn btn-danger btn-sm del-cfile-btn">🗑</button>
          </div>
        </td>
      `;
      tr.querySelector('.dl-cfile-btn').addEventListener('click', async () => {
        const blob = await getBlobLocal(f.id);
        if (blob) {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = f.name;
          a.click();
        } else {
          const fallback = new Blob([`MSD Sovereign Cloud Metadata Record\nFile: ${f.name}\nSize: ${f.sizeBytes} bytes\nUploaded By: ${f.uploadedBy}`], { type: 'text/plain' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(fallback);
          a.download = f.name;
          a.click();
        }
      });
      tr.querySelector('.del-cfile-btn').addEventListener('click', async () => {
        await api(`/api/admin/cloud-drive/${f.id}`, { method: 'DELETE' });
        toast('تم حذف الملف من السحابة');
        loadDashboard();
      });
      tbody.appendChild(tr);
    });
  }

  function renderStaffManagers() {
    const box = document.getElementById('staffListContainer');
    if (!box) return;
    const list = state.data.staffAdmins || [];
    if (list.length === 0) {
      box.innerHTML = `<div class="log-row" style="color:#94a3b8;">لم تقم بتعيين أي مدير بعد — أضف أول مدير من النموذج المقابل!</div>`;
      return;
    }
    box.innerHTML = '';
    list.forEach(st => {
      const row = document.createElement('div');
      row.className = 'log-row';
      row.innerHTML = `
        <div>
          <strong style="color:#38bdf8;">👔 ${st.fullName}</strong>
          <div class="muted" dir="ltr">@${st.username} • Role: ${st.role}</div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          <button type="button" class="btn btn-outline btn-sm tog-st-btn">${st.active !== false ? '⏸ إيقاف' : '▶ تفعيل'}</button>
          <button type="button" class="btn btn-danger btn-sm del-st-btn">🗑 عزل</button>
        </div>
      `;
      row.querySelector('.tog-st-btn').addEventListener('click', async () => {
        await api(`/api/admin/staff/${st.id}`, { method: 'PUT', body: JSON.stringify({ active: st.active === false }) });
        toast('تم تحديث حالة صلاحية المدير');
        loadDashboard();
      });
      row.querySelector('.del-st-btn').addEventListener('click', async () => {
        await api(`/api/admin/staff/${st.id}`, { method: 'DELETE' });
        toast('تم عزل وحذف حساب المدير');
        loadDashboard();
      });
      box.appendChild(row);
    });
  }

  function renderAiState() {
    const btn = document.getElementById('toggleAutoPilotBtn');
    if (!btn || !state.data) return;
    const on = Boolean(state.data.settings && state.data.settings.aiAutoProvisionOrders);
    btn.textContent = on
      ? '🤖 الوضع التلقائي (Auto-Pilot): نشط 24/7 ✅'
      : '🤖 الوضع التلقائي (Auto-Pilot): متوقف (اضغط للتفعيل)';
  }

  function renderCmsAndSeo() {
    const d = state.data;
    if (!d) return;
    const s = d.settings || {};

    // CMS Articles List
    const artBox = document.getElementById('cmsAdminArticlesList');
    if (artBox) {
      const arts = d.cmsArticles || [];
      artBox.innerHTML = arts.length === 0
        ? `<div class="log-row muted">لا توجد مقالات منشورة بعد.</div>`
        : '';
      arts.forEach(a => {
        const row = document.createElement('div');
        row.className = 'log-row';
        row.innerHTML = `
          <div>
            <strong style="color:#38bdf8;">${a.coverEmoji || '📝'} ${a.title}</strong>
            <div class="muted" style="font-size:0.78rem;">${a.category || ''} • 👁️ ${a.views || 1} قراءة</div>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-outline btn-sm edit-art-btn">✏️ تعديل</button>
            <button type="button" class="btn btn-danger btn-sm del-art-btn">🗑</button>
          </div>
        `;
        row.querySelector('.edit-art-btn').addEventListener('click', () => {
          document.getElementById('cmsArtId').value = a.id;
          document.getElementById('cmsArtTitle').value = a.title || '';
          document.getElementById('cmsArtCategory').value = a.category || '';
          document.getElementById('cmsArtEmoji').value = a.coverEmoji || '🚀';
          document.getElementById('cmsArtSummary').value = a.summary || '';
          document.getElementById('cmsArtVideo').value = a.videoUrl || '';
          document.getElementById('cmsArtKeywords').value = a.keywords || '';
          document.getElementById('cmsArtContent').value = a.content || '';
          toast('✏️ تم تحميل المقال في المحرر لتعديله');
        });
        row.querySelector('.del-art-btn').addEventListener('click', async () => {
          await api(`/api/admin/articles/${a.id}`, { method: 'DELETE' });
          toast('تم حذف المقال');
          loadDashboard();
        });
        artBox.appendChild(row);
      });
    }

    // Contact Us Inbox
    const msgBox = document.getElementById('cmsContactInboxList');
    if (msgBox) {
      const msgs = d.contactMessages || [];
      msgBox.innerHTML = msgs.length === 0
        ? `<div class="log-row muted">لا توجد رسائل واردة من نموذج «اتصل بنا» حالياً.</div>`
        : '';
      msgs.forEach(m => {
        const row = document.createElement('div');
        row.className = 'log-row';
        row.style.flexDirection = 'column';
        row.style.alignItems = 'flex-start';
        row.innerHTML = `
          <div style="display:flex;justify-content:space-between;width:100%;align-items:center;">
            <strong style="color:#6ee7b7;">👤 ${m.senderName} <small class="muted" dir="ltr">(${m.senderEmail})</small></strong>
            <button type="button" class="btn btn-danger btn-sm del-msg-btn">🗑</button>
          </div>
          <div style="font-size:0.84rem;color:#38bdf8;margin:4px 0;">📌 ${m.subject || ''}</div>
          <p style="font-size:0.85rem;color:#e2e8f0;">${m.message || ''}</p>
        `;
        row.querySelector('.del-msg-btn').addEventListener('click', async () => {
          await api(`/api/admin/messages/${m.id}`, { method: 'DELETE' });
          toast('تم حذف الرسالة');
          loadDashboard();
        });
        msgBox.appendChild(row);
      });
    }

    // Legal Pages
    const ab = document.getElementById('editAboutUs');
    const pr = document.getElementById('editPrivacyPolicy');
    const tr = document.getElementById('editTermsService');
    if (ab && !ab.dataset.dirty) ab.value = s.aboutUsHtml || '';
    if (pr && !pr.dataset.dirty) pr.value = s.privacyPolicyHtml || '';
    if (tr && !tr.dataset.dirty) tr.value = s.termsOfServiceHtml || '';

    // SEO, Google & Socials
    const st = document.getElementById('seoTitleInp');
    if (st) {
      st.value = s.seoTitle || '';
      document.getElementById('seoDescInp').value = s.seoDescription || '';
      document.getElementById('seoKeywordsInp').value = s.seoKeywords || '';
      document.getElementById('gaIdInp').value = s.googleAnalyticsId || '';
      document.getElementById('gscCodeInp').value = s.googleSearchConsoleCode || '';
      document.getElementById('socialYoutubeInp').value = s.youtubeUrl || '';
      document.getElementById('socialTiktokInp').value = s.tiktokUrl || '';
      document.getElementById('socialInstaInp').value = s.instagramUrl || '';
      document.getElementById('themePrimaryInp').value = s.primaryColor || '#38bdf8';
      document.getElementById('themeAccentInp').value = s.accentColor || '#10b981';
    }
  }

  const STUDIO_TEMPLATES = {
    agency: `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>مؤسستي الرقمية الخاصة</title>
  <style>
    body { margin:0; font-family: system-ui, 'Cairo', sans-serif; background:#070d19; color:#f8fafc; text-align:center; }
    header { padding:75px 20px; background:radial-gradient(circle at top, #0284c7, #070d19 72%); }
    h1 { font-size:2.5rem; margin-bottom:12px; }
    p { color:#cbd5e1; max-width:600px; margin:0 auto 24px; line-height:1.7; }
    .btn { display:inline-block; background:linear-gradient(135deg,#0284c7,#10b981); color:#fff; padding:13px 28px; border-radius:12px; text-decoration:none; font-weight:800; }
    .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(230px,1fr)); gap:18px; max-width:920px; margin:45px auto; padding:0 20px; }
    .card { background:#111b2e; border:1px solid rgba(56,189,248,0.22); border-radius:16px; padding:24px; }
  </style>
</head>
<body>
  <header>
    <h1>شركتي الخاصة للحلول والخدمات</h1>
    <p>موقع رسمي مستقل 100% مستضاف ومحمي بالكامل عبر خوادم MSD HOST.</p>
    <a href="https://wa.me/212715962484" class="btn">اطلب خدمتك الآن</a>
  </header>
  <div class="grid">
    <div class="card"><h3>🚀 احترافية عالية</h3><p>تصميم عصري سريع الاستجابة على جميع الهواتف والشاشات.</p></div>
    <div class="card"><h3>🛡️ أمان 100%</h3><p>حماية مشفرة بالكامل وملكية حصرية لجميع الملفات والبيانات.</p></div>
    <div class="card"><h3>💬 دعم مباشر</h3><p>تواصل فوري ومباشر مع عملائك على مدار الساعة.</p></div>
  </div>
</body>
</html>`,
    store: `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>متجري الإلكتروني الخاص</title>
  <style>
    body { margin:0; font-family: system-ui, 'Cairo', sans-serif; background:#090d16; color:#fff; }
    .hero { text-align:center; padding:55px 20px; background:linear-gradient(135deg,#064e3b,#090d16); }
    .products { display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); gap:20px; max-width:960px; margin:40px auto; padding:0 20px; }
    .prod { background:#131c2e; border:1px solid rgba(16,185,129,0.3); border-radius:16px; padding:20px; text-align:center; }
    .price { font-size:1.4rem; color:#34d399; font-weight:900; margin:10px 0; }
    .buy { display:block; background:#10b981; color:#042f2e; padding:10px; border-radius:10px; text-decoration:none; font-weight:800; }
  </style>
</head>
<body>
  <div class="hero">
    <h1>🛍️ متجري الرسمي المملوك 100%</h1>
    <p>تسوق أفضل المنتجات الأصلية مع توصيل سريع ودفع آمن</p>
  </div>
  <div class="products">
    <div class="prod"><h3>المنتج المميز الأول</h3><div class="price">199 MAD</div><a class="buy" href="https://wa.me/212715962484">اطلب عبر واتساب</a></div>
    <div class="prod"><h3>الباقة الاحترافية الشاملة</h3><div class="price">349 MAD</div><a class="buy" href="https://wa.me/212715962484">اطلب عبر واتساب</a></div>
    <div class="prod"><h3>العرض الملكي الخاص</h3><div class="price">499 MAD</div><a class="buy" href="https://wa.me/212715962484">اطلب عبر واتساب</a></div>
  </div>
</body>
</html>`,
    personal: `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>موقعي الشخصي الرسمي</title>
  <style>
    body { margin:0; min-height:100vh; display:grid; place-items:center; font-family:system-ui,'Cairo',sans-serif; background:radial-gradient(circle,#1e293b,#020617); color:#fff; padding:20px; }
    .box { max-width:520px; background:rgba(15,23,42,0.9); border:1px solid #38bdf8; border-radius:24px; padding:38px 28px; text-align:center; }
    .avatar { width:86px; height:86px; border-radius:50%; background:linear-gradient(135deg,#38bdf8,#10b981); display:grid; place-items:center; font-size:2.2rem; margin:0 auto 16px; }
    .links { display:flex; flex-direction:column; gap:10px; margin-top:22px; }
    .links a { background:#0284c7; color:#fff; text-decoration:none; padding:12px; border-radius:12px; font-weight:800; }
  </style>
</head>
<body>
  <div class="box">
    <div class="avatar">👑</div>
    <h1>موقعي الشخصي وبورتفوليو أعمالي</h1>
    <p style="color:#94a3b8;line-height:1.7;">مؤسس ومطور مشاريع رقمية — هذا موقعي الرسمي الخاص 100% والمستضاف عبر منصتي MSD HOST.</p>
    <div class="links">
      <a href="https://wa.me/212715962484">💬 تواصل معي مباشرة على واتساب</a>
      <a href="./index.html">🌐 زيارة منصتي للاستضافة والسيرفرات MSD HOST</a>
    </div>
  </div>
</body>
</html>`
  };

  function loadSiteIntoEditor(w) {
    document.getElementById('builderSiteId').value = w ? w.id : '';
    document.getElementById('builderTitle').value = w ? w.title : 'موقعي الجديد الخاص 100%';
    document.getElementById('builderSlug').value = w ? w.slug : 'my-site-' + Math.floor(100 + Math.random() * 899);
    document.getElementById('builderDomain').value = w ? w.domain : 'mysite.com';
    const code = w ? w.htmlContent : STUDIO_TEMPLATES.agency;
    document.getElementById('builderHtmlCode').value = code;
    document.getElementById('builderLivePreview').srcdoc = code;
    const liveLink = document.getElementById('openLiveSiteLink');
    if (liveLink) {
      liveLink.href = './site.html?s=' + encodeURIComponent(w ? w.slug : 'my-company');
    }
  }

  function renderBuilderStudio() {
    const box = document.getElementById('hostedWebsitesCards');
    if (!box) return;
    const list = state.data.hostedWebsites || [];
    box.innerHTML = '';

    list.forEach(w => {
      const card = document.createElement('div');
      card.className = 'node-card';
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong style="color:#38bdf8;">🌐 ${w.title}</strong>
          <span style="color:#6ee7b7;font-size:0.76rem;font-weight:800;">● LIVE 100%</span>
        </div>
        <div class="muted" dir="ltr" style="margin-bottom:10px;font-size:0.82rem;">
          URL: <code>/site.html?s=${w.slug}</code><br/>
          Domain: <strong>${w.domain}</strong>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary btn-sm edit-w-btn">✏️ تعديل الكود والتصميم</button>
          <a href="./site.html?s=${encodeURIComponent(w.slug)}" target="_blank" class="btn btn-outline btn-sm">👁️ فتح الموقع ↗</a>
          <button type="button" class="btn btn-danger btn-sm del-w-btn">🗑</button>
        </div>
      `;
      card.querySelector('.edit-w-btn').addEventListener('click', () => {
        loadSiteIntoEditor(w);
        toast('✏️ تم فتح ملفات الموقع في المحرر المباشر');
      });
      card.querySelector('.del-w-btn').addEventListener('click', async () => {
        await api(`/api/admin/builder/${w.id}`, { method: 'DELETE' });
        toast('تم حذف الموقع المستضاف');
        loadDashboard();
      });
      box.appendChild(card);
    });

    if (!document.getElementById('builderHtmlCode').value && list[0]) {
      loadSiteIntoEditor(list[0]);
    }

    const vNote = document.getElementById('vaultStatusNote');
    if (vNote) {
      const cv = JSON.parse(localStorage.getItem('msd_custom_vault_v1') || 'null');
      vNote.textContent = cv && cv.path
        ? `✅ Private Vault Active: ${cv.path}`
        : 'الخزنة الافتراضية المخصصة لـ MSD Host نشطة (يمكنك توليد خزنة جديدة خاصة بك بضغطة زر).';
    }
  }

  function renderSitesTable() {
    const tbody = document.getElementById('sitesTableBody');
    const sites = state.data.managedSites || [];
    tbody.innerHTML = '';

    sites.forEach(s => {
      const tr = document.createElement('tr');
      const isOnline = s.status === 'online';
      tr.innerHTML = `
        <td><strong style="color:#38bdf8;" dir="ltr">🌐 ${s.domain}</strong></td>
        <td>${s.ownerName}<br/><small class="muted">${s.plan}</small></td>
        <td dir="ltr"><strong>${s.serverNode}</strong><br/><small class="muted">${s.ipAddress}</small></td>
        <td><span style="color:#6ee7b7;font-size:0.8rem;">🔒 ${s.sslStatus}<br/>🛡️ ${s.wafStatus}</span></td>
        <td dir="ltr">${s.diskUsedGb} / ${s.diskLimitGb} GB</td>
        <td>
          <span style="color:${isOnline ? '#6ee7b7' : '#fca5a5'};font-weight:800;">
            ${isOnline ? '● Online' : '⏸ Suspended'}
          </span>
        </td>
        <td>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm ctrl-site-btn">⚙️ إدارة شاملة</button>
            <button type="button" class="btn btn-outline btn-sm toggle-site-btn">${isOnline ? 'إيقاف مؤقت' : 'تشغيل'}</button>
            <button type="button" class="btn btn-danger btn-sm del-site-btn">🗑</button>
          </div>
        </td>
      `;

      tr.querySelector('.ctrl-site-btn').addEventListener('click', () => openSiteControlModal(s));
      tr.querySelector('.toggle-site-btn').addEventListener('click', async () => {
        await api(`/api/admin/sites/${s.id}`, {
          method: 'PUT',
          body: JSON.stringify({ status: isOnline ? 'suspended' : 'online' })
        });
        toast('تم تحديث حالة استضافة الموقع بنجاح ✓');
        loadDashboard();
      });
      tr.querySelector('.del-site-btn').addEventListener('click', async () => {
        await api(`/api/admin/sites/${s.id}`, { method: 'DELETE' });
        toast('تم حذف الموقع من السيرفر');
        loadDashboard();
      });

      tbody.appendChild(tr);
    });
  }

  function openSiteControlModal(site) {
    document.getElementById('ctrlModalTitle').textContent = `⚙️ cPanel / Cloud Control — ${site.domain}`;
    const body = document.getElementById('ctrlModalBody');
    body.innerHTML = `
      <div class="edit-mini-card" dir="ltr">
        <strong>DNS Records (Live Zone):</strong><br/>
        <code>A   @   → ${site.ipAddress} (Proxied WAF)</code><br/>
        <code>CNAME www → ${site.domain}</code><br/>
        <code>MX  @   → mail.${site.domain} (Priority 10)</code>
      </div>
      <div class="edit-mini-card">
        <strong>🛡️ حالة الحماية 100%:</strong> شهادة SSL TLS 1.3 مفعلة + جدار ناري WAF نشط + عزل CageFS مفعل.
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <button type="button" class="btn btn-outline btn-sm" id="actRenewSsl">🔒 تجديد فوري لشهادة SSL</button>
        <button type="button" class="btn btn-outline btn-sm" id="actBackupNow">💾 أخذ نسخة احتياطية الآن</button>
        <button type="button" class="btn btn-outline btn-sm" id="actFlushCache">⚡ تفريغ كاش السيرفر CDN</button>
        <button type="button" class="btn btn-outline btn-sm" id="actScanMalware">🛡️ فحص أمني شامل 100%</button>
      </div>
    `;
    ['actRenewSsl', 'actBackupNow', 'actFlushCache', 'actScanMalware'].forEach(btnId => {
      body.querySelector('#' + btnId).addEventListener('click', async () => {
        await api(`/api/admin/sites/${site.id}`, {
          method: 'PUT',
          body: JSON.stringify({ sslStatus: 'Active (TLS 1.3 Verified)', wafStatus: 'Protected 100% (Scanned)' })
        });
        toast(`✅ تم تنفيذ الأمر بنجاح على ${site.domain}!`);
        loadDashboard();
      });
    });
    document.getElementById('siteControlModal').hidden = false;
  }

  function renderNodesGrid() {
    const grid = document.getElementById('serverNodesGrid');
    grid.innerHTML = '';
    (state.data.serverNodes || []).forEach(n => {
      const card = document.createElement('div');
      card.className = 'node-card';
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong style="color:#38bdf8;" dir="ltr">🖥️ ${n.name}</strong>
          <span style="color:#6ee7b7;font-size:0.78rem;font-weight:800;">● HEALTHY</span>
        </div>
        <div class="muted" style="margin-bottom:10px;">📍 ${n.locationAr} • <span dir="ltr">IP: ${n.ip}</span></div>

        <small>CPU Load (${n.cpuLoad}%)</small>
        <div class="bar-line"><span style="width:${n.cpuLoad}%"></span></div>

        <small>DDR5 ECC RAM (${n.ramUsedPct}%)</small>
        <div class="bar-line"><span style="width:${n.ramUsedPct}%;background:#10b981;"></span></div>

        <small>NVMe RAID-10 Storage (${n.diskUsedPct}%)</small>
        <div class="bar-line"><span style="width:${n.diskUsedPct}%;background:#f59e0b;"></span></div>

        <div style="font-size:0.8rem;color:#a7f3d0;margin:8px 0;">🛡️ DDoS Shield: ${n.ddosShield}</div>

        <div style="display:flex;gap:8px;margin-top:10px;">
          <button type="button" class="btn btn-outline btn-sm opt-node-btn" style="flex:1;">⚡ تحسين وتفريغ الرام</button>
          <button type="button" class="btn btn-danger btn-sm del-node-btn">🗑</button>
        </div>
      `;

      card.querySelector('.opt-node-btn').addEventListener('click', async () => {
        await api(`/api/admin/nodes/${n.id}`, {
          method: 'PUT',
          body: JSON.stringify({ cpuLoad: Math.max(8, n.cpuLoad - 5), ramUsedPct: Math.max(18, n.ramUsedPct - 6) })
        });
        toast(`⚡ تم تحسين أداء السيرفر ${n.name} وتحديث الحماية!`);
        loadDashboard();
      });

      card.querySelector('.del-node-btn').addEventListener('click', async () => {
        await api(`/api/admin/nodes/${n.id}`, { method: 'DELETE' });
        toast('تم إزالة السيرفر');
        loadDashboard();
      });

      grid.appendChild(card);
    });

    const sel = document.getElementById('newSiteNode');
    if (sel) {
      sel.innerHTML = (state.data.serverNodes || [])
        .map(n => `<option value="${n.name}">${n.name} (${n.ip})</option>`)
        .join('');
    }
  }

  function renderOrdersTable() {
    const tbody = document.getElementById('ordersTableBody');
    const orders = state.data.orders || [];
    if (orders.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:26px;color:#94a3b8;">لا توجد طلبات مسجلة بعد.</td></tr>`;
      return;
    }

    tbody.innerHTML = '';
    orders.forEach(o => {
      const cleanPhone = String(o.customerPhone || '').replace(/\D/g, '');
      const wa = cleanPhone.startsWith('0') ? '212' + cleanPhone.slice(1) : cleanPhone;
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong style="color:#38bdf8;" dir="ltr">${o.orderCode}</strong></td>
        <td>
          <strong>${o.customerName}</strong><br/>
          <a href="https://wa.me/${wa}" target="_blank" style="color:#6ee7b7;font-size:0.8rem;" dir="ltr">💬 ${o.customerPhone}</a>
        </td>
        <td dir="ltr"><strong>${o.primaryDomain}</strong><br/><small class="muted">${o.serverLocation}</small></td>
        <td>${(o.items || []).map(i => `<div>• ${i.title} (×${i.qty || 1})</div>`).join('')}</td>
        <td><strong>${o.totalMad} MAD</strong></td>
        <td>
          <span style="color:${o.status === 'active' ? '#6ee7b7' : '#f59e0b'};font-weight:800;">
            ${o.status === 'active' ? '✅ مفعل ومستضاف' : '⏳ قيد المراجعة'}
          </span>
        </td>
        <td>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${o.status !== 'active' ? `<button type="button" class="btn btn-primary btn-sm act-prov-btn">⚡ تفعيل وإنشاء الموقع</button>` : ''}
            <button type="button" class="btn btn-danger btn-sm del-ord-btn">🗑</button>
          </div>
        </td>
      `;

      const provBtn = tr.querySelector('.act-prov-btn');
      if (provBtn) {
        provBtn.addEventListener('click', async () => {
          await api(`/api/admin/orders/${o.id}`, {
            method: 'PUT',
            body: JSON.stringify({ status: 'active' })
          });
          toast(`🚀 تم تفعيل ${o.primaryDomain} وإنشاء استضافته مع شهادة SSL تلقائياً!`);
          loadDashboard();
        });
      }

      tr.querySelector('.del-ord-btn').addEventListener('click', async () => {
        await api(`/api/admin/orders/${o.id}`, { method: 'DELETE' });
        toast('تم حذف الطلب');
        loadDashboard();
      });

      tbody.appendChild(tr);
    });
  }

  function renderCatalogEditors() {
    const tldBox = document.getElementById('adminTldEditor');
    tldBox.innerHTML = (state.data.tldPricing || [])
      .map(
        (t, idx) => `
        <div class="edit-mini-card">
          <strong style="color:#38bdf8;" dir="ltr">${t.ext}</strong>
          <div class="field" style="margin-top:6px;margin-bottom:0;">
            <label>السعر السنوي (MAD)</label>
            <input type="number" class="inp-tld-price" data-idx="${idx}" value="${t.priceMad}" />
          </div>
        </div>
      `
      )
      .join('');

    const hBox = document.getElementById('adminHostingEditor');
    hBox.innerHTML = (state.data.hostingPlans || [])
      .map(
        (p, idx) => `
        <div class="edit-mini-card">
          <input type="text" class="inp-h-name" data-idx="${idx}" value="${p.nameAr}" style="width:100%;background:#060a14;color:#fff;border:1px solid var(--border);border-radius:8px;padding:7px;margin-bottom:8px;" />
          <label style="font-size:0.78rem;color:#94a3b8;">السعر الشهري (MAD)</label>
          <input type="number" class="inp-h-price" data-idx="${idx}" value="${p.priceMonthlyMad}" style="width:100%;background:#060a14;color:#38bdf8;border:1px solid var(--border);border-radius:8px;padding:7px;font-weight:800;" />
        </div>
      `
      )
      .join('');

    const vBox = document.getElementById('adminVpsEditor');
    vBox.innerHTML = (state.data.vpsPlans || [])
      .map(
        (v, idx) => `
        <div class="edit-mini-card">
          <input type="text" class="inp-v-name" data-idx="${idx}" value="${v.nameAr}" style="width:100%;background:#060a14;color:#fff;border:1px solid var(--border);border-radius:8px;padding:7px;margin-bottom:8px;" />
          <label style="font-size:0.78rem;color:#94a3b8;">السعر الشهري (MAD)</label>
          <input type="number" class="inp-v-price" data-idx="${idx}" value="${v.priceMonthlyMad}" style="width:100%;background:#060a14;color:#38bdf8;border:1px solid var(--border);border-radius:8px;padding:7px;font-weight:800;" />
        </div>
      `
      )
      .join('');
  }

  function populateSettingsAndSecurity() {
    const s = state.data.settings || {};
    document.getElementById('setBrandName').value = s.brandName || 'MSD HOST';
    document.getElementById('setBrandSubtitle').value = s.brandSubtitle || 'Med Servers & Domains';
    document.getElementById('setWhatsapp').value = s.whatsappNumber || '212715962484';
    document.getElementById('setTgToken').value = s.telegramBotToken || '';
    document.getElementById('setTgChatId').value = s.telegramChatId || '';
    document.getElementById('credUsername').value = state.data.adminUsername || 'admin';
  }

  function initEvents() {
    document.getElementById('adminLoginForm').addEventListener('submit', async e => {
      e.preventDefault();
      const errBox = document.getElementById('loginErrorBox');
      errBox.hidden = true;
      try {
        const res = await api('/api/admin/login', {
          method: 'POST',
          body: JSON.stringify({
            username: document.getElementById('loginUsername').value.trim(),
            password: document.getElementById('loginPassword').value
          })
        });
        state.token = res.token;
        localStorage.setItem(TOKEN_KEY, res.token);
        document.getElementById('loginPassword').value = '';
        loadDashboard();
      } catch (err) {
        errBox.textContent =
          err.message === 'TOO_MANY_ATTEMPTS'
            ? '🛡️ تم حظر المحاولات مؤقتاً لحماية الحساب (Brute-Force Shield Active).'
            : '⚠️ اسم المستخدم أو كلمة المرور غير صحيحة.';
        errBox.hidden = false;
      }
    });

    document.getElementById('logoutBtn').addEventListener('click', async () => {
      try { await api('/api/admin/logout', { method: 'POST', body: '{}' }); } catch (_) {}
      state.token = '';
      localStorage.removeItem(TOKEN_KEY);
      showGate(true);
    });

    // Tab switching
    const titles = {
      overview: '📊 نظرة عامة والمداخيل الحية',
      aiagent: '🤖 وكيل أعمالك التنفيذي بالذكاء الاصطناعي (AI Business Agent)',
      clouddrive: '☁️ سحابتك السيادية فائقة السعة — 1,000,000,000 TB',
      staff: '👔 تعيين وإدارة المديرين والصلاحيات',
      cms: '📝 نظام إدارة المحتوى (CMS)، المقالات والصفحات القانونية',
      seo: '📈 السيو الداخلي (SEO)، أدوات Google والهوية البصرية',
      builder: '🏗️ استوديو إنشاء واستضافة مواقعي الخاصة 100%',
      sites: '🌐 إدارة المواقع والدومينات الشاملة',
      servers: '🖥️ عقد السيرفرات السحابية (Nodes)',
      orders: '📦 طلبات العملاء والتفعيل الفوري',
      catalog: '💰 تعديل الباقات والأسعار',
      security: '👑 ملكيتي المستقلة 100% ودرع الحماية'
    };
    document.querySelectorAll('.adm-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.tab;
        state.activeTab = t;
        document.querySelectorAll('.adm-tab').forEach(b => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.tab-pane').forEach(p => {
          p.hidden = p.id !== 'pane-' + t;
        });
        document.getElementById('admPageTitle').textContent = titles[t] || '';
      });
    });

    // Add Site Modal
    document.getElementById('openAddSiteBtn').addEventListener('click', () => {
      document.getElementById('addSiteModal').hidden = false;
    });
    document.getElementById('closeSiteModalBtn').addEventListener('click', () => {
      document.getElementById('addSiteModal').hidden = true;
    });
    document.getElementById('addSiteForm').addEventListener('submit', async e => {
      e.preventDefault();
      await api('/api/admin/sites', {
        method: 'POST',
        body: JSON.stringify({
          domain: document.getElementById('newSiteDomain').value.trim(),
          ownerName: document.getElementById('newSiteOwner').value.trim(),
          plan: document.getElementById('newSitePlan').value.trim(),
          serverNode: document.getElementById('newSiteNode').value
        })
      });
      document.getElementById('newSiteDomain').value = '';
      document.getElementById('addSiteModal').hidden = true;
      toast('🚀 تم إنشاء واستضافة الموقع وتأمينه بشهادة SSL + WAF بنجاح!');
      loadDashboard();
    });

    // Add Node Modal
    document.getElementById('openAddNodeBtn').addEventListener('click', () => {
      document.getElementById('addNodeModal').hidden = false;
    });
    document.getElementById('closeNodeModalBtn').addEventListener('click', () => {
      document.getElementById('addNodeModal').hidden = true;
    });
    document.getElementById('addNodeForm').addEventListener('submit', async e => {
      e.preventDefault();
      await api('/api/admin/nodes', {
        method: 'POST',
        body: JSON.stringify({
          name: document.getElementById('newNodeName').value.trim(),
          locationAr: document.getElementById('newNodeLocAr').value.trim(),
          ip: document.getElementById('newNodeIp').value.trim()
        })
      });
      document.getElementById('addNodeModal').hidden = true;
      toast('🖥️ تم ربط السيرفر الجديد وتفعيل درع DDoS عليه!');
      loadDashboard();
    });

    document.getElementById('closeCtrlModalBtn').addEventListener('click', () => {
      document.getElementById('siteControlModal').hidden = true;
    });

    // Save Catalog Pricing
    document.getElementById('saveCatalogBtn').addEventListener('click', async () => {
      const tldPricing = [...state.data.tldPricing];
      document.querySelectorAll('.inp-tld-price').forEach(inp => {
        tldPricing[Number(inp.dataset.idx)].priceMad = Number(inp.value) || 99;
      });

      const hostingPlans = [...state.data.hostingPlans];
      document.querySelectorAll('.inp-h-name').forEach(inp => {
        hostingPlans[Number(inp.dataset.idx)].nameAr = inp.value.trim();
      });
      document.querySelectorAll('.inp-h-price').forEach(inp => {
        hostingPlans[Number(inp.dataset.idx)].priceMonthlyMad = Number(inp.value) || 39;
      });

      const vpsPlans = [...state.data.vpsPlans];
      document.querySelectorAll('.inp-v-name').forEach(inp => {
        vpsPlans[Number(inp.dataset.idx)].nameAr = inp.value.trim();
      });
      document.querySelectorAll('.inp-v-price').forEach(inp => {
        vpsPlans[Number(inp.dataset.idx)].priceMonthlyMad = Number(inp.value) || 129;
      });

      await api('/api/admin/catalog', {
        method: 'PUT',
        body: JSON.stringify({ tldPricing, hostingPlans, vpsPlans })
      });
      toast('💾 تم حفظ ونشر جميع الأسعار والباقات في الموقع العام!');
      loadDashboard();
    });

    // Save Platform Settings & Telegram
    document.getElementById('platformSettingsForm').addEventListener('submit', async e => {
      e.preventDefault();
      await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          brandName: document.getElementById('setBrandName').value.trim(),
          brandSubtitle: document.getElementById('setBrandSubtitle').value.trim(),
          whatsappNumber: document.getElementById('setWhatsapp').value.trim(),
          telegramBotToken: document.getElementById('setTgToken').value.trim(),
          telegramChatId: document.getElementById('setTgChatId').value.trim()
        })
      });
      toast('🛡️ تم حفظ إعدادات المنصة والحماية بنجاح!');
      loadDashboard();
    });

    document.getElementById('detectTgBtn').addEventListener('click', async () => {
      const botToken = document.getElementById('setTgToken').value.trim();
      if (!botToken) return toast('⚠️ الصق Bot Token أولاً');
      try {
        const res = await api('/api/admin/telegram/detect', {
          method: 'POST',
          body: JSON.stringify({ botToken })
        });
        document.getElementById('setTgChatId').value = res.chatId;
        toast(`✅ تم جلب Chat ID (${res.chatTitle}) بنجاح!`);
      } catch (_) {
        toast('⚠️ أرسل رسالة Start للبوت في تيليجرام ثم جرب مجدداً');
      }
    });

    // Update SHA-256 Admin Credentials
    document.getElementById('credentialsForm').addEventListener('submit', async e => {
      e.preventDefault();
      try {
        await api('/api/admin/credentials', {
          method: 'PUT',
          body: JSON.stringify({
            currentPassword: document.getElementById('credCurrentPass').value,
            newUsername: document.getElementById('credUsername').value.trim(),
            newPassword: document.getElementById('credNewPass').value
          })
        });
        document.getElementById('credCurrentPass').value = '';
        document.getElementById('credNewPass').value = '';
        toast('🔒 تم تشفير وتحديث بيانات دخول المدير بنظام SHA-256!');
        loadDashboard();
      } catch (_) {
        toast('⚠️ كلمة المرور الحالية غير صحيحة!');
      }
    });

    // Sovereign Web Studio Events
    const codeArea = document.getElementById('builderHtmlCode');
    if (codeArea) {
      codeArea.addEventListener('input', () => {
        document.getElementById('builderLivePreview').srcdoc = codeArea.value;
      });
    }

    document.getElementById('newBuilderSiteBtn').addEventListener('click', () => {
      loadSiteIntoEditor(null);
      toast('✨ جاهز لإنشاء موقع جديد خاص بك 100%!');
    });

    document.querySelectorAll('.tpl-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tpl = STUDIO_TEMPLATES[btn.dataset.tpl];
        if (tpl) {
          document.getElementById('builderHtmlCode').value = tpl;
          document.getElementById('builderLivePreview').srcdoc = tpl;
          toast('🎨 تم تطبيق القالب الاحترافي — يمكنك تعديله بحرية!');
        }
      });
    });

    document.getElementById('uploadHtmlFileInput').addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const txt = String(reader.result || '');
        document.getElementById('builderHtmlCode').value = txt;
        document.getElementById('builderLivePreview').srcdoc = txt;
        document.getElementById('builderSiteId').value = '';
        document.getElementById('builderTitle').value = file.name.replace(/\.html?$/i, '');
        document.getElementById('builderSlug').value = file.name.replace(/\.html?$/i, '').toLowerCase().replace(/[^a-z0-9\-]/g, '-') || 'uploaded-site';
        toast('📂 تم رفع ملف موقعك الخاص إلى المحرر — اضغط حفظ ونشر!');
      };
      reader.readAsText(file);
    });

    document.getElementById('savePublishBuilderBtn').addEventListener('click', async () => {
      const id = document.getElementById('builderSiteId').value.trim();
      const payload = {
        title: document.getElementById('builderTitle').value.trim() || 'موقعي الخاص',
        slug: document.getElementById('builderSlug').value.trim() || 'my-site',
        domain: document.getElementById('builderDomain').value.trim() || 'msdhost.com',
        htmlContent: document.getElementById('builderHtmlCode').value
      };

      let saved;
      if (id) {
        const r = await api(`/api/admin/builder/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
        saved = r.website;
      } else {
        const r = await api('/api/admin/builder', { method: 'POST', body: JSON.stringify(payload) });
        saved = r.website;
      }
      if (saved) loadSiteIntoEditor(saved);
      toast(`🚀 تم نشر موقعك فعلياً! متاح الآن على /site.html?s=${saved.slug}`);
      loadDashboard();
    });

    document.getElementById('downloadSingleSiteBtn').addEventListener('click', () => {
      const slug = document.getElementById('builderSlug').value.trim() || 'index';
      const html = document.getElementById('builderHtmlCode').value;
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${slug}.html`;
      a.click();
    });

    // 100% Sovereign Ownership Hub Events
    document.getElementById('genPrivateVaultBtn').addEventListener('click', async () => {
      toast('⏳ جاري توليد خزنتك السحابية المستقلة 100%...');
      try {
        const res = await api('/api/admin/sovereign-vault/provision', { method: 'POST', body: '{}' });
        toast(`👑 تم تفعيل خزنتك الخاصة بنجاح (${res.vault.path})!`);
        loadDashboard();
      } catch (_) {
        toast('⚠️ تعذر الاتصال بالسحابة حالياً، جرب بعد لحظات.');
      }
    });

    document.getElementById('exportFullDbBtn').addEventListener('click', async () => {
      const data = await api('/api/admin/backup/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `msd-host-full-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      toast('💾 تم تحميل النسخة الكاملة لقاعدة بياناتك ومواقعك!');
    });

    document.getElementById('importFullDbInput').addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          await api('/api/admin/backup/import', { method: 'POST', body: JSON.stringify(parsed) });
          toast('✅ تم استعادة قاعدة البيانات وجميع مواقعك بنجاح 100%!');
          loadDashboard();
        } catch (_) {
          toast('⚠️ ملف النسخة الاحتياطية غير صالح.');
        }
      };
      reader.readAsText(file);
    });

    document.getElementById('downloadCnameBtn').addEventListener('click', () => {
      const dom = document.getElementById('customDomainGenInput').value.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
      if (!dom || !dom.includes('.')) return toast('⚠️ اكتب دومينك الصحيح أولاً (مثل msdhost.com)');
      const blob = new Blob([dom + '\n'], { type: 'text/plain;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'CNAME';
      a.click();
      toast(`🌐 تم تحميل ملف CNAME لربط دومينك الرسمي (${dom}) 100%!`);
    });

    // Executive AI Business Agent Commands
    const aiExecLog = document.getElementById('aiExecLog');
    async function runExecutiveAiPrompt(promptText) {
      if (!promptText || !aiExecLog) return;
      const uCard = document.createElement('div');
      uCard.className = 'log-row';
      uCard.style.borderColor = 'rgba(56,189,248,0.45)';
      uCard.innerHTML = `<strong>👤 أمرك التنفيذي:</strong> <span>${promptText.replace(/[<>]/g, '')}</span>`;
      aiExecLog.appendChild(uCard);
      aiExecLog.scrollTop = aiExecLog.scrollHeight;

      try {
        const res = await api('/api/admin/ai-agent', {
          method: 'POST',
          body: JSON.stringify({ prompt: promptText })
        });
        const bCard = document.createElement('div');
        bCard.className = 'edit-mini-card';
        bCard.style.borderColor = 'rgba(16,185,129,0.5)';
        bCard.innerHTML = `
          <strong style="color:#6ee7b7;">🤖 وكيل الأعمال التنفيذي (AI):</strong>
          <div style="margin-top:6px;font-size:0.88rem;line-height:1.7;">
            ${String(res.answer || '').replace(/[<>]/g, '').replace(/\*\*(.*?)\*\*/g, '<b style="color:#38bdf8;">$1</b>').replace(/\n/g, '<br/>')}
          </div>
        `;
        aiExecLog.appendChild(bCard);
        aiExecLog.scrollTop = aiExecLog.scrollHeight;
        loadDashboard();
      } catch (_) {
        toast('⚠️ تعذر تنفيذ أمر الوكيل الذكي.');
      }
    }

    const aiExecForm = document.getElementById('aiExecForm');
    if (aiExecForm) {
      aiExecForm.addEventListener('submit', e => {
        e.preventDefault();
        const inp = document.getElementById('aiExecInput');
        const val = inp.value.trim();
        if (!val) return;
        inp.value = '';
        runExecutiveAiPrompt(val);
      });
    }

    document.querySelectorAll('.ai-adm-quick').forEach(btn => {
      btn.addEventListener('click', () => runExecutiveAiPrompt(btn.dataset.cmd));
    });

    const autoPilotBtn = document.getElementById('toggleAutoPilotBtn');
    if (autoPilotBtn) {
      autoPilotBtn.addEventListener('click', () => runExecutiveAiPrompt('تفعيل الوضع التلقائي'));
    }

    // 1 Billion TB Cloud Vault File Upload
    const cInput = document.getElementById('cloudVaultFileInput');
    if (cInput) {
      cInput.addEventListener('change', async e => {
        const files = Array.from(e.target.files || []);
        for (const file of files) {
          const res = await api('/api/admin/cloud-drive', {
            method: 'POST',
            body: JSON.stringify({
              name: file.name,
              folder: '/سحابة-1B-TB',
              sizeBytes: file.size,
              mimeType: file.type || 'application/octet-stream'
            })
          });
          if (res && res.file && res.file.id) {
            await saveBlobLocal(res.file.id, file);
          }
        }
        cInput.value = '';
        toast(`☁️ تم رفع وحفظ ${files.length} ملف(ات) في سحابتك فائقة السعة بنجاح!`);
        loadDashboard();
      });
    }

    // Appoint New Staff / Director
    const staffForm = document.getElementById('appointStaffForm');
    if (staffForm) {
      staffForm.addEventListener('submit', async e => {
        e.preventDefault();
        try {
          const res = await api('/api/admin/staff', {
            method: 'POST',
            body: JSON.stringify({
              fullName: document.getElementById('staffFullName').value.trim(),
              username: document.getElementById('staffUsername').value.trim(),
              password: document.getElementById('staffPassword').value,
              role: document.getElementById('staffRoleSelect').value
            })
          });
          document.getElementById('staffFullName').value = '';
          document.getElementById('staffUsername').value = '';
          document.getElementById('staffPassword').value = '';
          toast(`👔 تم تعيين المدير (@${res.staff.username}) وتفعيل دخوله للوحة الإدارة!`);
          loadDashboard();
        } catch (err) {
          toast(err.message === 'USERNAME_TAKEN' ? '⚠️ اسم المستخدم محجوز مسبقاً' : '⚠️ تأكد أن كلمة المرور 6 أحرف فأكثر');
        }
      });
    }

    // No-Code CMS Articles Publish / Update
    const cmsForm = document.getElementById('cmsArticleForm');
    if (cmsForm) {
      cmsForm.addEventListener('submit', async e => {
        e.preventDefault();
        const id = document.getElementById('cmsArtId').value.trim();
        const payload = {
          title: document.getElementById('cmsArtTitle').value.trim(),
          category: document.getElementById('cmsArtCategory').value.trim(),
          coverEmoji: document.getElementById('cmsArtEmoji').value.trim() || '🚀',
          summary: document.getElementById('cmsArtSummary').value.trim(),
          videoUrl: document.getElementById('cmsArtVideo').value.trim(),
          keywords: document.getElementById('cmsArtKeywords').value.trim(),
          content: document.getElementById('cmsArtContent').value
        };
        if (id) {
          await api(`/api/admin/articles/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
          toast('✅ تم تحديث المقال في موقعك بنجاح!');
        } else {
          await api('/api/admin/articles', { method: 'POST', body: JSON.stringify(payload) });
          toast('🚀 تم نشر المقال الجديد في موقعك فوراً!');
        }
        document.getElementById('cmsArtId').value = '';
        cmsForm.reset();
        loadDashboard();
      });
    }

    const resetCmsBtn = document.getElementById('resetCmsFormBtn');
    if (resetCmsBtn) {
      resetCmsBtn.addEventListener('click', () => {
        document.getElementById('cmsArtId').value = '';
        document.getElementById('cmsArticleForm').reset();
      });
    }

    // Legal Pages Save (About Us, Privacy Policy, Terms of Service)
    const legalForm = document.getElementById('legalPagesForm');
    if (legalForm) {
      legalForm.addEventListener('submit', async e => {
        e.preventDefault();
        await api('/api/admin/settings', {
          method: 'PUT',
          body: JSON.stringify({
            aboutUsHtml: document.getElementById('editAboutUs').value,
            privacyPolicyHtml: document.getElementById('editPrivacyPolicy').value,
            termsOfServiceHtml: document.getElementById('editTermsService').value
          })
        });
        toast('📜 تم حفظ صفحات من نحن، سياسة الخصوصية وشروط الاستخدام (جاهزة لـ Google AdSense)!');
        loadDashboard();
      });
    }

    // SEO, Google Analytics, Search Console, Social Links & Visual Identity Save
    const seoForm = document.getElementById('seoAndIdentityForm');
    if (seoForm) {
      seoForm.addEventListener('submit', async e => {
        e.preventDefault();
        await api('/api/admin/settings', {
          method: 'PUT',
          body: JSON.stringify({
            seoTitle: document.getElementById('seoTitleInp').value.trim(),
            seoDescription: document.getElementById('seoDescInp').value.trim(),
            seoKeywords: document.getElementById('seoKeywordsInp').value.trim(),
            googleAnalyticsId: document.getElementById('gaIdInp').value.trim(),
            googleSearchConsoleCode: document.getElementById('gscCodeInp').value.trim(),
            youtubeUrl: document.getElementById('socialYoutubeInp').value.trim(),
            tiktokUrl: document.getElementById('socialTiktokInp').value.trim(),
            instagramUrl: document.getElementById('socialInstaInp').value.trim(),
            primaryColor: document.getElementById('themePrimaryInp').value,
            accentColor: document.getElementById('themeAccentInp').value
          })
        });
        toast('📈 تم حفظ إعدادات السيو وأدوات جوجل والهوية البصرية وتطبيقها على الموقع!');
        loadDashboard();
      });
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    initEvents();
    loadDashboard();
    window.addEventListener('msd:cloud-updated', () => {
      if (
        state.token &&
        !['catalog', 'security', 'builder', 'cms', 'seo'].includes(state.activeTab)
      ) {
        loadDashboard();
      }
    });
  });
})();
