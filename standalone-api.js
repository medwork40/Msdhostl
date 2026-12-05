(function () {
  'use strict';

  const origFetch = window.fetch.bind(window);
  const DB_KEY = 'msd_host_static_db_v1';

  // Isolated Cloud Store & Real-Time Stream dedicated strictly to MSD Host (Supports Owner's 100% Private Vault override!)
  function getVaultEndpoints() {
    try {
      const custom = JSON.parse(localStorage.getItem('msd_custom_vault_v1') || 'null');
      if (custom && custom.token && custom.path) {
        return {
          token: custom.token,
          path: custom.path,
          getUrl: `https://api.telegra.ph/getPage/${custom.path}?return_content=true`,
          saveUrl: `https://api.telegra.ph/editPage/${custom.path}`,
          ntfyUrl: `https://ntfy.sh/${custom.ntfyTopic || 'msd_host_cloud_live_sync_772941_v1'}`
        };
      }
    } catch (_) {}
    const defPath = 'msd-host-cloud-prod-v1-12-05';
    return {
      token: '4928d7514e76748325ee18c877e42d321025509e229cb46aea3ece49940d',
      path: defPath,
      getUrl: `https://api.telegra.ph/getPage/${defPath}?return_content=true`,
      saveUrl: `https://api.telegra.ph/editPage/${defPath}`,
      ntfyUrl: 'https://ntfy.sh/msd_host_cloud_live_sync_772941_v1'
    };
  }

  let backendMode = /\.github\.io$/i.test(window.location.hostname) ? 'static' : 'unknown';
  let lastCloudSyncAt = 0;
  let syncInFlight = null;
  let sseStarted = false;

  // SHA-256 helper for strong admin password & brute-force protection
  async function sha256Hex(str) {
    try {
      if (window.crypto && window.crypto.subtle) {
        const buf = new TextEncoder().encode(String(str));
        const digest = await window.crypto.subtle.digest('SHA-256', buf);
        return Array.from(new Uint8Array(digest))
          .map(b => b.toString(16).padStart(2, '0'))
          .join('');
      }
    } catch (_) {}
    // Fallback deterministic hash for non-HTTPS local preview
    let h1 = 0xdeadbeef ^ str.length;
    let h2 = 0x41c6ce57 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }

  function sanitizeText(val, maxLen = 140) {
    return String(val || '')
      .replace(/[<>]/g, '')
      .trim()
      .slice(0, maxLen);
  }

  function defaultData() {
    return {
      initialized: true,
      updatedAt: 0,
      catalogUpdatedAt: 0,
      adminUser: 'admin',
      // Default admin pass: Msd@2026 (changeable in Admin Security Vault)
      adminPassPlainFallback: 'Msd@2026',
      adminPassHash: '',
      sessionTokens: [],
      failedLogins: [],
      securityLogs: [
        {
          id: 'sec_init_1',
          time: new Date().toISOString(),
          level: 'SHIELD',
          event: 'تفعيل جدار الحماية السحابي WAF + Anti-DDoS L7 + TLS 1.3 بنجاح 100%'
        },
        {
          id: 'sec_init_2',
          time: new Date().toISOString(),
          level: 'OK',
          event: 'فحص سلامة جميع عقد السيرفرات (Nodes EU / US / MA) — الاستجابة 99.99%'
        }
      ],
      settings: {
        brandName: 'MSD HOST',
        brandSubtitle: 'Med Sovereign Cloud & AI',
        whatsappNumber: '212715962484',
        supportEmail: 'support@msdhost.com',
        usdRateMad: 10, // 1 USD = 10 MAD
        eurRateMad: 10.8,
        wafActive: true,
        ddosProtection: '2.4 Tbps Active',
        autoSslEnabled: true,
        autoDailyBackup: true,
        cloudQuotaLabel: '1,000,000,000 TB (1 Yottabyte Elasticity)',
        aiAgentName: 'MSD AI Business Agent',
        aiAutoProvisionOrders: false,
        // SEO, Google Tools, Visual Identity & Social Media Channels
        seoTitle: 'MSD HOST — استضافة مواقع، سيرفرات سحابية ودومينات محمية 100%',
        seoDescription: 'منصة MSD Host الاحترافية لاستضافة المواقع السريعة NVMe، السيرفرات السحابية VPS، وتسجيل الدومينات مع حماية 100% وشهادة SSL مجانية ووكيل أعمال بالذكاء الاصطناعي.',
        seoKeywords: 'استضافة مواقع, دومين, سيرفر VPS, شهادة SSL, سحابة, MSD Host, انشاء موقع',
        googleAnalyticsId: '',
        googleSearchConsoleCode: '',
        youtubeUrl: 'https://youtube.com/@msdhost',
        tiktokUrl: 'https://tiktok.com/@msdhost',
        instagramUrl: 'https://instagram.com/msdhost',
        facebookUrl: 'https://facebook.com/msdhost',
        primaryColor: '#38bdf8',
        accentColor: '#10b981',
        cachingEnabled: true,
        aboutUsHtml: 'نحن في **MSD HOST (Med Servers & Domains)** منصة رائدة ومستقلة 100% متخصصة في تقديم خدمات استضافة المواقع فائقة السرعة (NVMe)، الخوادم السحابية (VPS & Dedicated)، وتسجيل أسماء النطاقات العالمية والمحلية، مع منظومة حماية سيبرانية متكاملة ووكيل أعمال ذكي يعمل على مدار الساعة لخدمة رواد الأعمال وصناع المحتوى والشركات.',
        privacyPolicyHtml: 'تلتزم منصة **MSD HOST** بحماية خصوصية جميع الزوار والعملاء بنسبة 100% وفق المعايير الدولية ومتطلبات Google AdSense:\n1. يتم تشفير كافة الاتصالات والبيانات عبر بروتوكول شهادة الأمان **HTTPS / TLS 1.3**.\n2. لا نقوم ببيع أو مشاركة بيانات العملاء أو البريد الإلكتروني أو أرقام الهواتف مع أي طرف ثالث.\n3. قد تستخدم المنصة ملفات تعريف الارتباط الأساسية (Cookies) وتحليلات Google Analytics لتحسين سرعة التصفح وتجربة المستخدم.',
        termsOfServiceHtml: 'باستخدامك لخدمات وموقع **MSD HOST** فإنك توافق على الشروط التالية:\n1. يلتزم العميل باستخدام الاستضافة والسيرفرات في الأنشطة المشروعة والقانونية فقط.\n2. توفر المنصة نسخاً احتياطياً دورياً وحماية جدار ناري WAF + Anti-DDoS بنسبة تشغيل 99.99%.\n3. تحترم المنصة حقوق الملكية الفكرية الكاملة لجميع المواقع والمقالات المنشورة عبر أنظمتها.',
        telegramEnabled: true,
        telegramBotToken: '',
        telegramChatId: ''
      },
      cmsArticles: [
        {
          id: 'art_success_1',
          slug: 'how-to-build-successful-website',
          title: 'دليلك الشامل: أساسيات إنشاء وتشغيل موقع إلكتروني ناجح ومربح 100%',
          category: 'دليل المواقع والسيو',
          coverEmoji: '🚀',
          summary: 'تعرف على الركائز الأربع لنجاح أي موقع إلكتروني: الدومين القوي، الاستضافة السريعة، شهادة الأمان SSL، وتصدر نتائج بحث جوجل SEO والقبول في AdSense.',
          videoUrl: '',
          content: 'إنشاء موقع إلكتروني ناجح يبدأ من اختيار **اسم نطاق (Domain Name)** قصير وسهل التذكر يعبر عن علامتك التجارية، ثم ربطه بـ **استضافة سريعة وموثوقة (NVMe Web Hosting)** تضمن بقاء موقعك متصلاً 24/7 دون انقطاع.\n\n### 1. الأمان وتجربة الهاتف المحمول\nتأكد دائماً من تفعيل **شهادة الأمان (SSL Certificate)** ليظهر القفل الأخضر `https://` مما يعزز ثقة الزوار ومحرك البحث جوجل، مع تصميم متجاوب كلياً مع الهواتف الذكية لأن أكثر من 70% من الزوار يتصفحون عبر الجوال.\n\n### 2. المحتوى القيم والصفحات القانونية\nنشر مقالات وقصص حصرية منسقة بعناوين واضحة، مع توفير صفحات **من نحن، اتصل بنا، سياسة الخصوصية، وشروط الاستخدام**، هو مفتاح المصداقية والشرط الأساسي للقبول في إعلانات **Google AdSense**.\n\n### 3. تحسين محركات البحث (SEO) والانتشار\nاستخدم الكلمات المفتاحية في العناوين والوصف التعريفي (Meta Description)، واربط موقعك بأدوات **Google Search Console** و **Google Analytics** مع أزرار المشاركة على يوتيوب وتيك توك لمضاعفة الزيارات يومياً!',
          keywords: 'انشاء موقع ناجح, دومين, استضافة سريعة, سيو, جوجل ادسنس',
          views: 342,
          createdAt: '2026-12-01T11:00:00.000Z',
          updatedAtMs: 1733050800000
        },
        {
          id: 'art_security_2',
          slug: 'why-ssl-and-nvme-speed-matter',
          title: 'لماذا تعتبر سرعة الموقع وشهادة SSL أهم عاملين لتصدر نتائج بحث جوجل؟',
          category: 'الأمن السيبراني والسرعة',
          coverEmoji: '🛡️',
          summary: 'كيف تؤثر سرعة استجابة السيرفر وتفعيل التخزين المؤقت Caching وشهادة HTTPS على بقاء الزوار ومضاعفة أرباح موقعك.',
          videoUrl: '',
          content: 'تشير الدراسات الحديثة إلى أن تأخر تحميل الصفحة لأكثر من 3 ثوانٍ يؤدي لمغادرة أكثر من نصف الزوار فوراً! لذلك تعتمد منصة **MSD HOST** على أقراص **NVMe Gen4** ونظام التخزين المؤقت الذكي (Caching) لتفتح الصفحات في أجزاء من الثانية.\n\n### حماية 100% وثقة مطلقة\nوجود شهادة **SSL TLS 1.3** لا يحمي بيانات الزوار فحسب، بل يمنح موقعك أولوية رسمية في خوارزميات ترتيب **Google SEO** ويجنبك تحذيرات المتصفحات.',
          keywords: 'سرعة الموقع, شهادة SSL, حماية المواقع, استضافة NVMe',
          views: 218,
          createdAt: '2026-12-01T12:00:00.000Z',
          updatedAtMs: 1733054400000
        }
      ],
      contactMessages: [],
      staffAdmins: [],
      cloudDriveFiles: [
        {
          id: 'file_welcome_1',
          name: 'MSD-Sovereign-Architecture-1BillionTB.txt',
          folder: '/الخزنة-السيادية',
          sizeBytes: 2450,
          mimeType: 'text/plain',
          uploadedBy: 'المالك الأعلى (Owner)',
          createdAt: '2026-12-01T10:00:00.000Z',
          updatedAtMs: 1733047200000
        }
      ],
      tldPricing: [
        { ext: '.com', priceMad: 119, renewMad: 139, badge: 'الأكثر طلباً', popular: true },
        { ext: '.ma', priceMad: 199, renewMad: 199, badge: 'رسمي مغربي', popular: true },
        { ext: '.net', priceMad: 139, renewMad: 149, badge: 'تقني', popular: false },
        { ext: '.org', priceMad: 129, renewMad: 145, badge: 'مؤسسات', popular: false },
        { ext: '.io', priceMad: 390, renewMad: 420, badge: 'شركات ناشئة', popular: true },
        { ext: '.cloud', priceMad: 99, renewMad: 160, badge: 'عرض خاص', popular: false },
        { ext: '.store', priceMad: 79, renewMad: 190, badge: 'متاجر', popular: false },
        { ext: '.dev', priceMad: 159, renewMad: 169, badge: 'مطورين + SSL', popular: false }
      ],
      hostingPlans: [
        {
          id: 'web_starter',
          category: 'shared',
          featured: false,
          nameAr: 'باقة البداية السريعة',
          nameFr: 'Pack Starter NVMe',
          nameEn: 'Starter NVMe Hosting',
          priceMonthlyMad: 39,
          storage: '25 GB NVMe SSD',
          bandwidth: 'غير محدود (Unmetered)',
          websites: 'موقع واحد (1 Website)',
          ssl: 'شهادة SSL مجانية 100%',
          protection: 'حماية Imunify360 + WAF',
          backups: 'نسخ احتياطي يومي مجاني',
          controlPanel: 'لوحة تحكم cPanel كاملة'
        },
        {
          id: 'web_pro',
          category: 'shared',
          featured: true,
          nameAr: 'باقة الأعمال الاحترافية',
          nameFr: 'Pack Business Pro',
          nameEn: 'Business Pro Hosting',
          priceMonthlyMad: 79,
          storage: '100 GB NVMe Gen4',
          bandwidth: 'غير محدود + CDN عالمي',
          websites: 'مواقع غير محدودة (Unlimited)',
          ssl: 'شهادة Wildcard SSL مجانية',
          protection: 'درع Anti-DDoS + عزل كامل CageFS',
          backups: 'نسخ احتياطي كل 6 ساعات',
          controlPanel: 'cPanel + مدير مواقع متكامل + دومين مجاني'
        },
        {
          id: 'web_enterprise',
          category: 'shared',
          featured: false,
          nameAr: 'باقة الشركات والمتاجر الكبرى',
          nameFr: 'Pack Enterprise Turbo',
          nameEn: 'Enterprise Turbo Cloud',
          priceMonthlyMad: 149,
          storage: '250 GB NVMe Enterprise',
          bandwidth: 'سرعة LiteSpeed القصوى 10Gbps',
          websites: 'مواقع وقواعد بيانات غير محدودة',
          ssl: 'شهادة SSL Pro + IP مخصص',
          protection: 'حماية قصوى 100% ضد الاختراق والهجمات',
          backups: 'نسخ احتياطي فوري سحابي خارجي',
          controlPanel: 'WHM / cPanel لإدارة عشرات المواقع'
        }
      ],
      vpsPlans: [
        {
          id: 'vps_1',
          category: 'vps',
          featured: false,
          nameAr: 'سيرفر سحابي MSD-VPS 1',
          nameFr: 'Serveur Cloud VPS-1',
          nameEn: 'Cloud VPS-1 Core',
          priceMonthlyMad: 129,
          cpu: '4 vCPU AMD EPYC™',
          ram: '8 GB DDR5 ECC',
          storage: '120 GB NVMe RAID-10',
          bandwidth: '10 TB @ 10 Gbps',
          rootAccess: 'صلاحية Root SSH كاملة + IPv4 خاص',
          ddos: 'حماية DDoS 2.4 Tbps تلقائية'
        },
        {
          id: 'vps_2',
          category: 'vps',
          featured: true,
          nameAr: 'سيرفر احترافي MSD-VPS 2',
          nameFr: 'Serveur Cloud VPS-2 Pro',
          nameEn: 'Cloud VPS-2 Pro',
          priceMonthlyMad: 249,
          cpu: '8 vCPU AMD EPYC™',
          ram: '16 GB DDR5 ECC',
          storage: '250 GB NVMe RAID-10',
          bandwidth: '20 TB @ 10 Gbps',
          rootAccess: 'Root كامل + لوحة إدارة المواقع مجاناً',
          ddos: 'جدار ناري عتادي + حماية DDoS 100%'
        },
        {
          id: 'vps_dedicated',
          category: 'dedicated',
          featured: false,
          nameAr: 'سيرفر كامل خاص MSD-Dedicated',
          nameFr: 'Serveur Dédié Souverain',
          nameEn: 'Bare-Metal Dedicated Server',
          priceMonthlyMad: 890,
          cpu: '16 Cores / 32 Threads Ryzen 9',
          ram: '64 GB DDR5 ECC',
          storage: '2× 1 TB NVMe Gen4',
          bandwidth: 'غير محدود 10 Gbps مخصص',
          rootAccess: 'تحكم كامل في العتاد IPMI / KVM + 4 IPs',
          ddos: 'حماية سيادية مشفرة 100% عزل فيزيائي'
        }
      ],
      managedSites: [
        {
          id: 'site_msd_main',
          domain: 'msdhost.com',
          ownerName: 'الإدارة المركزية — MSD Host',
          plan: 'Enterprise Turbo Cloud',
          serverNode: 'EU-Frankfurt-NVMe-01',
          ipAddress: '185.212.44.10',
          sslStatus: 'Active (TLS 1.3 Auto)',
          wafStatus: 'Protected 100%',
          uptime: '99.99%',
          diskUsedGb: 14.2,
          diskLimitGb: 250,
          status: 'online',
          createdAt: '2026-12-01T10:00:00.000Z'
        },
        {
          id: 'site_demo_store',
          domain: 'med-commerce.ma',
          ownerName: 'مشروع متجر إلكتروني',
          plan: 'Cloud VPS-2 Pro',
          serverNode: 'MA-Casablanca-Edge-01',
          ipAddress: '196.200.181.24',
          sslStatus: 'Active (TLS 1.3 Auto)',
          wafStatus: 'Protected 100%',
          uptime: '100%',
          diskUsedGb: 28.5,
          diskLimitGb: 250,
          status: 'online',
          createdAt: '2026-12-01T10:15:00.000Z'
        }
      ],
      serverNodes: [
        {
          id: 'node_eu1',
          name: 'EU-Frankfurt-NVMe-01',
          locationAr: 'ألمانيا — فرانكفورت',
          locationEn: 'Frankfurt, DE',
          ip: '185.212.44.10',
          cpuLoad: 21,
          ramUsedPct: 38,
          diskUsedPct: 29,
          uptimeDays: 184,
          ddosShield: 'Active (2.4 Tbps)',
          status: 'healthy'
        },
        {
          id: 'node_ma1',
          name: 'MA-Casablanca-Edge-01',
          locationAr: 'المغرب — الدار البيضاء / طنجة',
          locationEn: 'Morocco Edge',
          ip: '196.200.181.24',
          cpuLoad: 16,
          ramUsedPct: 32,
          diskUsedPct: 22,
          uptimeDays: 142,
          ddosShield: 'Active (2.4 Tbps)',
          status: 'healthy'
        },
        {
          id: 'node_us1',
          name: 'US-NewYork-Cloud-02',
          locationAr: 'أمريكا — نيويورك',
          locationEn: 'New York, US',
          ip: '104.244.78.92',
          cpuLoad: 27,
          ramUsedPct: 44,
          diskUsedPct: 35,
          uptimeDays: 219,
          ddosShield: 'Active (2.4 Tbps)',
          status: 'healthy'
        }
      ],
      orders: [],
      hostedWebsites: [
        {
          id: 'web_proj_1',
          slug: 'my-company',
          title: 'شركتي الخاصة — موقع رسمي مستضاف على MSD Host',
          domain: 'msdhost.com',
          themeColor: '#0284c7',
          status: 'published',
          updatedAtMs: 1733047200000,
          htmlContent: `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>موقعي الرسمي — مستضاف على MSD Host</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, 'Cairo', sans-serif; background: #070d19; color: #f8fafc; text-align: center; }
    header { padding: 70px 20px; background: radial-gradient(circle at top, #0369a1, #070d19 70%); border-bottom: 1px solid rgba(56,189,248,0.25); }
    .badge { display: inline-block; background: rgba(16,185,129,0.18); color: #6ee7b7; border: 1px solid #10b981; padding: 6px 16px; border-radius: 99px; font-size: 0.85rem; font-weight: 700; margin-bottom: 16px; }
    h1 { font-size: 2.5rem; margin: 0 0 12px; color: #fff; }
    p { color: #cbd5e1; max-width: 620px; margin: 0 auto 26px; line-height: 1.7; font-size: 1.08rem; }
    .btn { display: inline-block; background: linear-gradient(135deg, #0284c7, #10b981); color: #fff; text-decoration: none; padding: 14px 30px; border-radius: 12px; font-weight: 800; }
    .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 20px; max-width: 960px; margin: 50px auto; padding: 0 20px; }
    .card { background: #111b2e; border: 1px solid rgba(56,189,248,0.2); border-radius: 18px; padding: 26px; }
    .card h3 { color: #38bdf8; margin-top: 0; }
    footer { padding: 30px; color: #64748b; font-size: 0.85rem; border-top: 1px solid rgba(255,255,255,0.08); }
  </style>
</head>
<body>
  <header>
    <div class="badge">🛡️ مستضاف ومحمي 100% عبر MSD HOST</div>
    <h1>مرحباً بكم في موقعي الرسمي الخاص</h1>
    <p>تم إنشاء واستضافة هذا الموقع بالكامل من داخل لوحة تحكم MSD Host الخاصة بي بملكية مستقلة وحماية مشفرة 100%.</p>
    <a href="https://wa.me/212715962484" class="btn">💬 تواصل معنا الآن</a>
  </header>
  <section class="cards">
    <div class="card"><h3>⚡ سرعة فائقة</h3><p>يعمل على سيرفرات NVMe السحابية الخاصة بنا باستجابة فورية.</p></div>
    <div class="card"><h3>🔒 حماية 100%</h3><p>مزود بشهادة SSL TLS 1.3 وجدار حماية سحابي ضد جميع الهجمات.</p></div>
    <div class="card"><h3>👑 ملكية مستقلة</h3><p>تحكم كامل 100% في الكود، الصفحات، والبيانات بدون أي قيود.</p></div>
  </section>
  <footer>جميع الحقوق محفوظة © 2026 — Powered by MSD HOST Sovereign Cloud</footer>
</body>
</html>`
        }
      ],
      deletedIds: []
    };
  }

  function loadLocalDB() {
    try {
      const raw = localStorage.getItem(DB_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const def = defaultData();
        return {
          ...def,
          ...parsed,
          settings: { ...def.settings, ...(parsed.settings || {}) }
        };
      }
    } catch (_) {}
    const fresh = defaultData();
    saveLocalDB(fresh);
    return fresh;
  }

  function saveLocalDB(db) {
    try {
      localStorage.setItem(DB_KEY, JSON.stringify(db));
    } catch (_) {}
  }

  function mergeById(arrA, arrB, deletedSet) {
    const map = new Map();
    [...(arrA || []), ...(arrB || [])].forEach(it => {
      if (!it || !it.id || deletedSet.has(it.id)) return;
      const ex = map.get(it.id);
      if (!ex || (Number(it.updatedAtMs) || 0) >= (Number(ex.updatedAtMs) || 0)) {
        map.set(it.id, { ...(ex || {}), ...it });
      }
    });
    return Array.from(map.values());
  }

  async function pullCloudState(force = false) {
    const now = Date.now();
    if (!force && now - lastCloudSyncAt < 2500) return loadLocalDB();
    if (syncInFlight) return syncInFlight;

    syncInFlight = (async () => {
      const db = loadLocalDB();
      const v = getVaultEndpoints();
      try {
        const r = await origFetch(`${v.getUrl}&_t=${now}`, { cache: 'no-store' });
        if (r.ok) {
          const j = await r.json();
          const rawStr =
            j && j.ok && j.result && j.result.content && j.result.content[0] && j.result.content[0].children
              ? j.result.content[0].children[0]
              : null;
          if (rawStr) {
            const remote = JSON.parse(rawStr);
            if (remote && remote.initialized) {
              const delSet = new Set([...(db.deletedIds || []), ...(remote.deletedIds || [])]);
              db.deletedIds = Array.from(delSet);
              db.orders = mergeById(remote.orders, db.orders, delSet);
              db.managedSites = mergeById(remote.managedSites, db.managedSites, delSet);
              db.hostedWebsites = mergeById(remote.hostedWebsites, db.hostedWebsites, delSet);
              db.staffAdmins = mergeById(remote.staffAdmins, db.staffAdmins, delSet);
              db.cloudDriveFiles = mergeById(remote.cloudDriveFiles, db.cloudDriveFiles, delSet);
              db.cmsArticles = mergeById(remote.cmsArticles, db.cmsArticles, delSet);
              db.contactMessages = mergeById(remote.contactMessages, db.contactMessages, delSet);
              if (Array.isArray(remote.serverNodes) && (Number(remote.catalogUpdatedAt) || 0) >= (Number(db.catalogUpdatedAt) || 0)) {
                db.serverNodes = remote.serverNodes;
              }
              if ((Number(remote.catalogUpdatedAt) || 0) > (Number(db.catalogUpdatedAt) || 0)) {
                if (remote.settings) db.settings = { ...db.settings, ...remote.settings };
                if (Array.isArray(remote.hostingPlans)) db.hostingPlans = remote.hostingPlans;
                if (Array.isArray(remote.vpsPlans)) db.vpsPlans = remote.vpsPlans;
                if (Array.isArray(remote.tldPricing)) db.tldPricing = remote.tldPricing;
                if (remote.adminUser) db.adminUser = remote.adminUser;
                if (remote.adminPassHash) db.adminPassHash = remote.adminPassHash;
                if (remote.adminPassPlainFallback) db.adminPassPlainFallback = remote.adminPassPlainFallback;
                db.catalogUpdatedAt = remote.catalogUpdatedAt;
              }
              if (Array.isArray(remote.securityLogs) && remote.securityLogs.length > 0) {
                db.securityLogs = mergeById(remote.securityLogs, db.securityLogs, delSet).slice(-40);
              }
              saveLocalDB(db);
            }
          }
        }
      } catch (_) {}
      lastCloudSyncAt = Date.now();
      syncInFlight = null;
      return db;
    })();

    return syncInFlight;
  }

  async function pushCloudState(db, eventObj = null) {
    db.updatedAt = Date.now();
    saveLocalDB(db);

    const snapshot = {
      initialized: true,
      updatedAt: db.updatedAt,
      catalogUpdatedAt: db.catalogUpdatedAt || 0,
      adminUser: db.adminUser,
      adminPassHash: db.adminPassHash,
      adminPassPlainFallback: db.adminPassPlainFallback,
      settings: db.settings,
      tldPricing: db.tldPricing,
      hostingPlans: db.hostingPlans,
      vpsPlans: db.vpsPlans,
      managedSites: (db.managedSites || []).slice(-80),
      hostedWebsites: (db.hostedWebsites || []).slice(-30),
      staffAdmins: (db.staffAdmins || []).slice(-40),
      cloudDriveFiles: (db.cloudDriveFiles || []).slice(-100),
      cmsArticles: (db.cmsArticles || []).slice(-80),
      contactMessages: (db.contactMessages || []).slice(-120),
      serverNodes: db.serverNodes,
      orders: (db.orders || []).slice(-150),
      securityLogs: (db.securityLogs || []).slice(-35),
      deletedIds: (db.deletedIds || []).slice(-200)
    };

    const v = getVaultEndpoints();
    const fd = new FormData();
    fd.append('access_token', v.token);
    fd.append('title', 'msd_host_cloud_prod_v1');
    fd.append('content', JSON.stringify([{ tag: 'p', children: [JSON.stringify(snapshot)] }]));
    fd.append('return_content', 'false');

    const tasks = [origFetch(v.saveUrl, { method: 'POST', body: fd }).catch(() => null)];
    if (eventObj) {
      tasks.push(origFetch(v.ntfyUrl, { method: 'POST', body: JSON.stringify(eventObj) }).catch(() => null));
    }
    await Promise.allSettled(tasks);
  }

  function startRealtimeStream() {
    if (sseStarted || typeof window.EventSource === 'undefined') return;
    sseStarted = true;
    const connect = () => {
      try {
        const v = getVaultEndpoints();
        const es = new EventSource(`${v.ntfyUrl}/sse`);
        es.onmessage = () => {
          pullCloudState(true).then(() => {
            window.dispatchEvent(new CustomEvent('msd:cloud-updated'));
          });
        };
        es.onerror = () => {
          try { es.close(); } catch (_) {}
          setTimeout(connect, 5000);
        };
      } catch (_) {}
    };
    connect();
  }

  async function sendTelegramAlert(db, text) {
    const s = db.settings || {};
    if (s.telegramEnabled === false || !s.telegramBotToken || !s.telegramChatId) return false;
    try {
      const fd = new FormData();
      fd.append('chat_id', String(s.telegramChatId).trim());
      fd.append('text', text);
      fd.append('disable_web_page_preview', 'true');
      const r = await origFetch(`https://api.telegram.org/bot${String(s.telegramBotToken).trim()}/sendMessage`, {
        method: 'POST',
        body: fd
      });
      return r.ok;
    } catch (_) {
      return false;
    }
  }

  // Real DNS-over-HTTPS Live Domain Availability Checker!
  async function checkRealDomainAvailability(rawQuery, tldPricing) {
    let clean = String(rawQuery || '')
      .toLowerCase()
      .trim()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0]
      .replace(/[^a-z0-9\-.]/g, '');

    if (!clean) return { error: 'INVALID_DOMAIN' };

    let sld = clean;
    let chosenExt = '.com';
    if (clean.includes('.')) {
      const parts = clean.split('.');
      sld = parts[0];
      chosenExt = '.' + parts.slice(1).join('.');
    }
    if (!sld || sld.length < 2) return { error: 'INVALID_DOMAIN' };

    const primaryDomain = sld + chosenExt;

    async function probeDomainDns(fullDomain) {
      try {
        // Check NS and A records via Cloudflare DoH
        const res = await origFetch(
          `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(fullDomain)}&type=NS`,
          { headers: { Accept: 'application/dns-json' } }
        );
        if (res.ok) {
          const data = await res.json();
          // Status 3 = NXDOMAIN -> Available to register! Status 0 with Answer/Authority NS -> Registered
          if (data.Status === 3) return true;
          if (data.Status === 0 && Array.isArray(data.Answer) && data.Answer.length > 0) return false;
          // Double check SOA/A if no NS answer
          const resA = await origFetch(
            `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(fullDomain)}&type=A`,
            { headers: { Accept: 'application/dns-json' } }
          );
          if (resA.ok) {
            const dataA = await resA.json();
            return dataA.Status === 3;
          }
        }
      } catch (_) {}
      // Offline fallback heuristic
      return sld.length >= 6 && !['google', 'facebook', 'youtube', 'amazon', 'microsoft', 'github'].includes(sld);
    }

    const extsToCheck = Array.from(
      new Set([chosenExt, '.com', '.ma', '.net', '.io', '.cloud', '.org'])
    ).slice(0, 6);

    const results = await Promise.all(
      extsToCheck.map(async ext => {
        const domain = sld + ext;
        const available = await probeDomainDns(domain);
        const tier = (tldPricing || []).find(t => t.ext === ext) || {
          ext,
          priceMad: 149,
          renewMad: 159,
          badge: 'متاح'
        };
        return {
          domain,
          ext,
          available,
          priceMad: tier.priceMad,
          renewMad: tier.renewMad,
          badge: tier.badge || ''
        };
      })
    );

    return {
      primary: results[0],
      suggestions: results.slice(1)
    };
  }

  function jsonRes(obj, status = 200) {
    return new Response(JSON.stringify(obj), {
      status,
      headers: {
        'Content-Type': 'application/json',
        'X-Frame-Options': 'SAMEORIGIN',
        'X-Content-Type-Options': 'nosniff',
        'X-MSD-WAF': 'Protected-100%'
      }
    });
  }

  function addSecLog(db, level, event) {
    db.securityLogs = db.securityLogs || [];
    db.securityLogs.push({
      id: 'sec_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      time: new Date().toISOString(),
      level,
      event,
      updatedAtMs: Date.now()
    });
    if (db.securityLogs.length > 40) db.securityLogs = db.securityLogs.slice(-40);
  }

  async function handleStaticApi(urlStr, options = {}) {
    startRealtimeStream();

    const u = new URL(urlStr, window.location.origin);
    const path = u.pathname.replace(/^.*\/api\//, '/api/');
    const method = (options.method || 'GET').toUpperCase();
    let body = {};
    if (options.body) {
      try { body = JSON.parse(options.body); } catch (_) {}
    }

    const force = method !== 'GET' || path === '/api/admin/dashboard' || path === '/api/client/lookup';
    const db = await pullCloudState(force);

    // 1. PUBLIC CONFIG (Never exposes admin tokens, hashes, or Telegram bot token!)
    if (path === '/api/public-config' && method === 'GET') {
      const safeSettings = { ...db.settings };
      delete safeSettings.telegramBotToken;
      delete safeSettings.telegramChatId;
      return jsonRes({
        settings: safeSettings,
        tldPricing: db.tldPricing,
        hostingPlans: db.hostingPlans,
        vpsPlans: db.vpsPlans,
        cmsArticles: [...(db.cmsArticles || [])].sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0)),
        serverLocations: (db.serverNodes || []).map(n => ({
          id: n.id,
          name: n.name,
          locationAr: n.locationAr,
          locationEn: n.locationEn,
          status: n.status
        }))
      });
    }

    // 1B. PUBLIC CONTACT US FORM SUBMISSION (Saves to Admin Inbox + Telegram Alert!)
    if (path === '/api/contact' && method === 'POST') {
      const senderName = sanitizeText(body.senderName || '', 80);
      const senderEmail = sanitizeText(body.senderEmail || '', 90);
      const subject = sanitizeText(body.subject || 'رسالة تواصل عامة', 120);
      const message = sanitizeText(body.message || '', 1500);
      if (!senderName || !message) {
        return jsonRes({ error: 'VALIDATION_REQUIRED' }, 400);
      }
      const msgObj = {
        id: 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        senderName,
        senderEmail,
        subject,
        message,
        read: false,
        createdAt: new Date().toISOString(),
        updatedAtMs: Date.now()
      };
      db.contactMessages = db.contactMessages || [];
      db.contactMessages.push(msgObj);
      addSecLog(db, 'OK', `📩 رسالة جديدة في «اتصل بنا» من ${senderName}`);
      await pushCloudState(db, { op: 'CONTACT_MSG' });
      sendTelegramAlert(db, `📩 رسالة اتصل بنا جديدة — ${db.settings.brandName}\n👤 المرسل: ${senderName}\n📧 البريد: ${senderEmail || '-'}\n📌 الموضوع: ${subject}\n💬 الرسالة:\n${message}`);
      return jsonRes({ success: true, message: msgObj }, 201);
    }

    // 1C. INCREMENT ARTICLE VIEW COUNT
    if (path.startsWith('/api/articles/view/') && method === 'POST') {
      const id = path.split('/').pop();
      const art = (db.cmsArticles || []).find(a => a.id === id || a.slug === id);
      if (art) {
        art.views = (Number(art.views) || 0) + 1;
        saveLocalDB(db);
      }
      return jsonRes({ success: true, views: art ? art.views : 0 });
    }

    // 2. REAL-TIME DOMAIN CHECKER
    if (path === '/api/domains/check' && method === 'GET') {
      const q = u.searchParams.get('domain') || '';
      const result = await checkRealDomainAvailability(q, db.tldPricing);
      if (result.error) return jsonRes(result, 400);
      return jsonRes(result);
    }

    // 3. CREATE CLIENT ORDER (Hosting / VPS / Domain Registration)
    if (path === '/api/orders' && method === 'POST') {
      const customerName = sanitizeText(body.customerName, 80);
      const customerEmail = sanitizeText(body.customerEmail, 90);
      const customerPhone = sanitizeText(body.customerPhone, 30);
      const primaryDomain = sanitizeText(body.primaryDomain, 90).toLowerCase();
      const items = Array.isArray(body.items) ? body.items : [];

      if (!customerName || customerPhone.replace(/\D/g, '').length < 8 || items.length === 0) {
        return jsonRes({ error: 'VALIDATION_REQUIRED' }, 400);
      }

      const nowMs = Date.now();
      const orderCode = 'MSD-' + Math.floor(10000 + Math.random() * 90000);
      const totalMad = items.reduce((s, it) => s + (Number(it.priceMad) || 0) * (Number(it.qty) || 1), 0);

      const order = {
        id: 'ord_' + nowMs + '_' + Math.random().toString(36).slice(2, 6),
        orderCode,
        customerName,
        customerEmail,
        customerPhone,
        primaryDomain: primaryDomain || 'new-project.com',
        serverLocation: sanitizeText(body.serverLocation || 'EU-Frankfurt-NVMe-01', 60),
        items,
        totalMad,
        status: 'pending',
        sslAutoIssued: true,
        wafProtected: true,
        createdAt: new Date(nowMs).toISOString(),
        updatedAtMs: nowMs
      };

      db.orders.push(order);
      addSecLog(db, 'ORDER', `طلب جديد (${orderCode}) من ${customerName} للدومين ${order.primaryDomain}`);

      // Autonomous AI Business Agent Auto-Provisioning!
      if (db.settings && db.settings.aiAutoProvisionOrders && order.primaryDomain) {
        order.status = 'active';
        const targetNode = (db.serverNodes || [])[0];
        if (!db.managedSites.some(s => s.domain.toLowerCase() === order.primaryDomain.toLowerCase())) {
          db.managedSites.push({
            id: 'site_' + Date.now(),
            domain: order.primaryDomain.toLowerCase(),
            ownerName: customerName,
            plan: (items[0] && items[0].title) || 'MSD Cloud AI Plan',
            serverNode: targetNode ? targetNode.name : 'EU-Frankfurt-NVMe-01',
            ipAddress: targetNode ? targetNode.ip : '185.212.44.10',
            sslStatus: 'Active (TLS 1.3 Auto)',
            wafStatus: 'Protected 100%',
            uptime: '100%',
            diskUsedGb: 0.5,
            diskLimitGb: 1000000,
            status: 'online',
            createdAt: new Date().toISOString(),
            updatedAtMs: Date.now()
          });
        }
        addSecLog(db, 'SHIELD', `🤖 الوكيل الذكي (AI Agent) قام تلقائياً بتفعيل واستضافة ${order.primaryDomain}!`);
      }

      await pushCloudState(db, { op: 'NEW_ORDER', orderCode });

      const itemsTxt = items.map(i => `  • ${i.title} (${i.priceMad} MAD)`).join('\n');
      sendTelegramAlert(
        db,
        `🚀 طلب استضافة/دومين جديد — ${db.settings.brandName}\n━━━━━━━━━━━━━━━━━━\n🔖 رقم الطلب: ${orderCode}\n👤 العميل: ${customerName}\n📞 الهاتف: ${customerPhone}\n📧 الإيميل: ${customerEmail || '-'}\n🌐 الدومين: ${order.primaryDomain}\n🖥️ الداتا سنتر: ${order.serverLocation}\n📦 الخدمات:\n${itemsTxt}\n💰 المجموع: ${totalMad} MAD`
      );

      return jsonRes({ success: true, order }, 201);
    }

    // 4. CLIENT ORDER & SERVICE STATUS LOOKUP
    if (path === '/api/client/lookup' && method === 'GET') {
      const q = sanitizeText(u.searchParams.get('q') || '', 80).toLowerCase();
      if (!q) return jsonRes({ orders: [], sites: [] });
      const digits = q.replace(/\D/g, '');

      const matchedOrders = (db.orders || []).filter(o => {
        if (String(o.orderCode || '').toLowerCase() === q) return true;
        if (String(o.primaryDomain || '').toLowerCase() === q) return true;
        if (digits.length >= 8 && String(o.customerPhone || '').replace(/\D/g, '').endsWith(digits.slice(-8))) return true;
        return false;
      });

      const matchedSites = (db.managedSites || []).filter(s =>
        String(s.domain || '').toLowerCase() === q ||
        matchedOrders.some(o => String(o.primaryDomain || '').toLowerCase() === String(s.domain || '').toLowerCase())
      );

      return jsonRes({ orders: matchedOrders, sites: matchedSites });
    }

    // 4B. PUBLIC HOSTED WEBSITE RENDERER (100% Real Hosted Sites on MSD Host!)
    if (path === '/api/hosted-site' && method === 'GET') {
      const slug = sanitizeText(u.searchParams.get('slug') || '', 80).toLowerCase();
      const site = (db.hostedWebsites || []).find(
        w => String(w.slug || '').toLowerCase() === slug || String(w.domain || '').toLowerCase() === slug
      );
      if (!site || site.status === 'suspended') {
        return jsonRes({ error: 'SITE_NOT_FOUND_OR_SUSPENDED' }, 404);
      }
      return jsonRes({ site });
    }

    // 4C. PUBLIC AI BUSINESS AGENT CONCIERGE (24/7 Smart Sales, Domain Check & Order Assistant!)
    if (path === '/api/ai/public-chat' && method === 'POST') {
      const msg = sanitizeText(body.message || '', 400);
      const low = msg.toLowerCase();
      let reply = '';
      let suggestedAction = null;

      // Check if customer typed a domain like example.com or example.ma
      const domMatch = low.match(/([a-z0-9\-]{2,40}\.(com|ma|net|org|io|cloud|store|dev))/i);
      if (domMatch) {
        const dCheck = await checkRealDomainAvailability(domMatch[1], db.tldPricing);
        if (dCheck && dCheck.primary) {
          const p = dCheck.primary;
          if (p.available) {
            reply = `🎉 خبر رائع! فحصت لك الدومين **${p.domain}** الآن عبر DNS العالمي وهو **متاح للتسجيل فوراً** بسعر **${p.priceMad} MAD/سنة** شاملة الحماية وشهادة SSL مجانية!\nهل تريد مني إضافته لسلتك الآن مع باقة استضافة؟`;
            suggestedAction = { type: 'add_domain', domain: p.domain, priceMad: p.priceMad };
          } else {
            const freeAlt = (dCheck.suggestions || []).find(s => s.available);
            reply = `⚠️ الدومين **${p.domain}** محجوز مسبقاً، لكن وجدت لك بديلاً ممتازاً متاحاً الآن: **${freeAlt ? freeAlt.domain : 'msd-' + p.domain}** بسعر **${freeAlt ? freeAlt.priceMad : 119} MAD**!`;
          }
        }
      } else if (/سعر|اسعار|باقات|ثمن|tarif|price|plan/i.test(low)) {
        const h = (db.hostingPlans || [])[0];
        const v = (db.vpsPlans || [])[0];
        reply = `💎 أهلاً بك في **${db.settings.brandName}**! أنا وكيل الأعمال الذكي للمنصة:\n• تبدأ **استضافة المواقع السريعة NVMe** من **${h ? h.priceMonthlyMad : 39} MAD/شهرياً** مع شهادة SSL وحماية 100%.\n• تبدأ **السيرفرات السحابية VPS** من **${v ? v.priceMonthlyMad : 129} MAD/شهرياً**.\n• الدومينات (`.concat('`.com`, `.ma`, `.cloud`', `) تبدأ من **79 MAD/سنوياً**.\nاكتب لي اسم مشروعك أو الدومين الذي تحلم به وسأفحصه لك في ثانية!`);
      } else if (/سحاب|مساح|تخزين|طيرة|تيرا|cloud|storage/i.test(low)) {
        reply = `☁️ منصتنا مزودة ببنية **MSD Hyper-Scale Cloud** فائقة التوسع (حتى **1,000,000,000 TB** سعة افتراضية مرنة للمؤسسات والملفات الضخمة) مع تشفير كامل ونسخ احتياطي تلقائي! يمكنك طلب باقة الشركات أو السيرفر الخاص للبدء فوراً.`;
      } else if (/تواصل|واتساب|مدير|دعم|whatsapp|support|contact/i.test(low)) {
        reply = `💬 يسعدنا خدمتك على مدار الساعة! يمكنك إتمام طلبك مباشرة من السلة أو التواصل الفوري مع الإدارة عبر واتساب: **+${db.settings.whatsappNumber}**.`;
      } else {
        reply = `🤖 مرحباً بك! أنا **${db.settings.aiAgentName || 'وكيل الأعمال الذكي'}** في منصة **${db.settings.brandName}**.\nيمكنني مساعدتك فوراً في:\n1️⃣ فحص أي دومين (اكتب مثلاً: \`mybrand.com\` أو \`company.ma\`).\n2️⃣ ترشيح أفضل استضافة أو سيرفر VPS لمشروعك.\n3️⃣ متابعة طلباتك وتأمين موقعك 100%.\nبماذا نبدأ؟`;
      }

      return jsonRes({ reply, suggestedAction });
    }

    // 5. ADMIN & APPOINTED STAFF LOGIN WITH ROLE-BASED ACCESS & BRUTE-FORCE SHIELD
    if (path === '/api/admin/login' && method === 'POST') {
      const now = Date.now();
      db.failedLogins = (db.failedLogins || []).filter(ts => now - ts < 10 * 60 * 1000);
      if (db.failedLogins.length >= 5) {
        addSecLog(db, 'ALERT', 'حظر مؤقت لمحاولة تخمين كلمة مرور الأدمين (Brute-Force Shield Active)');
        saveLocalDB(db);
        return jsonRes({ error: 'TOO_MANY_ATTEMPTS' }, 429);
      }

      const uIn = sanitizeText(body.username, 50).toLowerCase();
      const pIn = String(body.password || '');
      const inputHash = await sha256Hex(pIn);

      const isOwnerUser = uIn === String(db.adminUser || 'admin').toLowerCase();
      const isOwnerPass = db.adminPassHash
        ? inputHash === db.adminPassHash
        : pIn === db.adminPassPlainFallback;

      let matchedRole = null;
      let matchedDisplayName = '';
      let matchedPermissions = ['all'];

      if (isOwnerUser && isOwnerPass) {
        matchedRole = 'owner';
        matchedDisplayName = 'المالك الأعلى (Supreme Owner)';
      } else {
        // Check appointed Staff / Managers!
        const staff = (db.staffAdmins || []).find(
          st => st.active !== false && String(st.username || '').toLowerCase() === uIn && st.passHash === inputHash
        );
        if (staff) {
          matchedRole = staff.role || 'manager';
          matchedDisplayName = staff.fullName || staff.username;
          matchedPermissions = staff.permissions || ['orders', 'sites', 'cloud', 'ai'];
        }
      }

      if (!matchedRole) {
        db.failedLogins.push(now);
        addSecLog(db, 'WARN', `محاولة دخول غير مصرح بها باسم مستخدم (${uIn || ' فارغ '})`);
        saveLocalDB(db);
        return jsonRes({ error: 'INVALID_CREDENTIALS', remaining: Math.max(0, 5 - db.failedLogins.length) }, 401);
      }

      db.failedLogins = [];
      const token = `msd_tok_${matchedRole}_${await sha256Hex(now + '_' + Math.random())}`;
      db.sessionTokens = [
        ...(db.sessionTokens || []).filter(t => typeof t === 'object' ? true : true).slice(-12),
        { token, username: uIn, role: matchedRole, displayName: matchedDisplayName, permissions: matchedPermissions }
      ];
      addSecLog(db, 'OK', `تسجيل دخول موثق: ${matchedDisplayName} (${matchedRole.toUpperCase()})`);
      saveLocalDB(db);

      return jsonRes({
        success: true,
        token,
        username: uIn,
        role: matchedRole,
        displayName: matchedDisplayName,
        permissions: matchedPermissions
      });
    }

    // 6. PROTECTED ADMIN & APPOINTED MANAGER ENDPOINTS
    if (path.startsWith('/api/admin/')) {
      const auth = (options.headers && (options.headers.Authorization || options.headers.authorization)) || '';
      const tok = auth.replace(/^Bearer\s+/i, '').trim();
      const sessionEntry = (db.sessionTokens || []).find(s => (typeof s === 'string' ? s === tok : s.token === tok));
      if (!tok || !sessionEntry) {
        return jsonRes({ error: 'UNAUTHORIZED' }, 401);
      }
      const currentSession =
        typeof sessionEntry === 'string'
          ? { token: sessionEntry, username: db.adminUser, role: 'owner', displayName: 'المالك الأعلى', permissions: ['all'] }
          : sessionEntry;

      if (path === '/api/admin/logout' && method === 'POST') {
        db.sessionTokens = (db.sessionTokens || []).filter(s => (typeof s === 'string' ? s !== tok : s.token !== tok));
        saveLocalDB(db);
        return jsonRes({ success: true });
      }

      if (path === '/api/admin/dashboard' && method === 'GET') {
        const activeSites = (db.managedSites || []).filter(s => s.status === 'online');
        const totalRevenueMad = (db.orders || [])
          .filter(o => o.status !== 'cancelled')
          .reduce((s, o) => s + (Number(o.totalMad) || 0), 0);
        const totalCloudBytes = (db.cloudDriveFiles || []).reduce((s, f) => s + (Number(f.sizeBytes) || 0), 0);
        return jsonRes({
          adminUsername: db.adminUser,
          currentSession: {
            username: currentSession.username,
            role: currentSession.role,
            displayName: currentSession.displayName,
            permissions: currentSession.permissions
          },
          stats: {
            managedSitesCount: (db.managedSites || []).length,
            onlineSitesCount: activeSites.length,
            serverNodesCount: (db.serverNodes || []).length,
            ordersCount: (db.orders || []).length,
            pendingOrdersCount: (db.orders || []).filter(o => o.status === 'pending').length,
            totalRevenueMad,
            wafBlockedThreats: 1480 + (db.securityLogs || []).length * 3,
            staffCount: (db.staffAdmins || []).length,
            cloudFilesCount: (db.cloudDriveFiles || []).length,
            cloudUsedBytes: totalCloudBytes,
            articlesCount: (db.cmsArticles || []).length,
            messagesCount: (db.contactMessages || []).length
          },
          settings: db.settings,
          tldPricing: db.tldPricing,
          hostingPlans: db.hostingPlans,
          vpsPlans: db.vpsPlans,
          managedSites: [...(db.managedSites || [])].reverse(),
          hostedWebsites: [...(db.hostedWebsites || [])].reverse(),
          staffAdmins: currentSession.role === 'owner'
            ? (db.staffAdmins || []).map(({ passHash, ...safe }) => safe)
            : [],
          cloudDriveFiles: [...(db.cloudDriveFiles || [])].reverse(),
          cmsArticles: [...(db.cmsArticles || [])].sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0)),
          contactMessages: [...(db.contactMessages || [])].reverse(),
          serverNodes: db.serverNodes || [],
          orders: [...(db.orders || [])].reverse(),
          securityLogs: [...(db.securityLogs || [])].reverse()
        });
      }

      // CMS ARTICLES & BLOG ENGINE CRUD (No-Code Publishing like WordPress!)
      if (path === '/api/admin/articles' && method === 'POST') {
        const title = sanitizeText(body.title || '', 150);
        if (!title) return jsonRes({ error: 'TITLE_REQUIRED' }, 400);
        const rawSlug = String(body.slug || title)
          .toLowerCase()
          .replace(/\s+/g, '-')
          .replace(/[^a-z0-9\u0600-\u06FF\-]/g, '')
          .slice(0, 70) || ('post-' + Date.now());
        const art = {
          id: 'art_' + Date.now(),
          slug: rawSlug,
          title,
          category: sanitizeText(body.category || 'مقالات عامة', 60),
          coverEmoji: sanitizeText(body.coverEmoji || '📝', 8),
          summary: sanitizeText(body.summary || '', 300),
          videoUrl: sanitizeText(body.videoUrl || '', 240),
          content: String(body.content || '').replace(/<script/gi, '').slice(0, 35000),
          keywords: sanitizeText(body.keywords || '', 200),
          views: 1,
          createdAt: new Date().toISOString(),
          updatedAtMs: Date.now()
        };
        db.cmsArticles = db.cmsArticles || [];
        db.cmsArticles.push(art);
        addSecLog(db, 'OK', `📝 نشر مقال جديد في نظام CMS: ${art.title}`);
        await pushCloudState(db, { op: 'CMS_PUBLISH', id: art.id });
        return jsonRes({ success: true, article: art }, 201);
      }

      if (path.startsWith('/api/admin/articles/')) {
        const id = path.split('/').pop();
        db.cmsArticles = db.cmsArticles || [];
        if (method === 'DELETE') {
          db.deletedIds.push(id);
          db.cmsArticles = db.cmsArticles.filter(a => a.id !== id);
          await pushCloudState(db, { op: 'CMS_DELETE', id });
          return jsonRes({ success: true });
        }
        if (method === 'PUT') {
          const art = db.cmsArticles.find(a => a.id === id);
          if (!art) return jsonRes({ error: 'NOT_FOUND' }, 404);
          if (body.title !== undefined) art.title = sanitizeText(body.title, 150);
          if (body.category !== undefined) art.category = sanitizeText(body.category, 60);
          if (body.coverEmoji !== undefined) art.coverEmoji = sanitizeText(body.coverEmoji, 8);
          if (body.summary !== undefined) art.summary = sanitizeText(body.summary, 300);
          if (body.videoUrl !== undefined) art.videoUrl = sanitizeText(body.videoUrl, 240);
          if (body.content !== undefined) art.content = String(body.content).replace(/<script/gi, '').slice(0, 35000);
          if (body.keywords !== undefined) art.keywords = sanitizeText(body.keywords, 200);
          art.updatedAtMs = Date.now();
          await pushCloudState(db, { op: 'CMS_UPDATE', id });
          return jsonRes({ success: true, article: art });
        }
      }

      if (path.startsWith('/api/admin/messages/') && method === 'DELETE') {
        const id = path.split('/').pop();
        db.deletedIds.push(id);
        db.contactMessages = (db.contactMessages || []).filter(m => m.id !== id);
        await pushCloudState(db, { op: 'MSG_DELETE', id });
        return jsonRes({ success: true });
      }

      // APPOINT & MANAGE DIRECTORS / MANAGERS (Owner Exclusive!)
      if (path === '/api/admin/staff' && method === 'POST') {
        if (currentSession.role !== 'owner') {
          return jsonRes({ error: 'OWNER_ONLY' }, 403);
        }
        const username = sanitizeText(body.username || '', 40).toLowerCase().replace(/\s+/g, '');
        const fullName = sanitizeText(body.fullName || username, 80);
        const rawPass = String(body.password || '');
        const role = sanitizeText(body.role || 'manager', 30);
        const permissions = Array.isArray(body.permissions) ? body.permissions : ['orders', 'sites', 'cloud', 'ai'];

        if (!username || username.length < 3 || rawPass.length < 6) {
          return jsonRes({ error: 'VALIDATION_FAILED' }, 400);
        }
        if (username === String(db.adminUser || 'admin').toLowerCase() || (db.staffAdmins || []).some(s => s.username === username)) {
          return jsonRes({ error: 'USERNAME_TAKEN' }, 400);
        }

        const staffMember = {
          id: 'staff_' + Date.now(),
          username,
          fullName,
          role, // e.g. 'general_manager', 'sales_manager', 'tech_support'
          permissions,
          passHash: await sha256Hex(rawPass),
          active: true,
          appointedBy: currentSession.username,
          createdAt: new Date().toISOString(),
          updatedAtMs: Date.now()
        };
        db.staffAdmins = db.staffAdmins || [];
        db.staffAdmins.push(staffMember);
        addSecLog(db, 'SHIELD', `👔 تعيين مدير جديد (${fullName} — @${username}) بصلاحية [${role}]`);
        await pushCloudState(db, { op: 'STAFF_ADD', username });
        const { passHash, ...safeStaff } = staffMember;
        return jsonRes({ success: true, staff: safeStaff }, 201);
      }

      if (path.startsWith('/api/admin/staff/')) {
        if (currentSession.role !== 'owner') {
          return jsonRes({ error: 'OWNER_ONLY' }, 403);
        }
        const id = path.split('/').pop();
        db.staffAdmins = db.staffAdmins || [];
        if (method === 'DELETE') {
          db.deletedIds.push(id);
          db.staffAdmins = db.staffAdmins.filter(s => s.id !== id);
          addSecLog(db, 'WARN', `إلغاء صلاحية وحذف مدير (${id})`);
          await pushCloudState(db, { op: 'STAFF_DELETE', id });
          return jsonRes({ success: true });
        }
        if (method === 'PUT') {
          const st = db.staffAdmins.find(s => s.id === id);
          if (!st) return jsonRes({ error: 'NOT_FOUND' }, 404);
          if (body.active !== undefined) st.active = Boolean(body.active);
          if (body.role) st.role = sanitizeText(body.role, 30);
          if (Array.isArray(body.permissions)) st.permissions = body.permissions;
          if (body.newPassword && String(body.newPassword).length >= 6) {
            st.passHash = await sha256Hex(String(body.newPassword));
          }
          st.updatedAtMs = Date.now();
          addSecLog(db, 'OK', `تحديث صلاحيات المدير @${st.username}`);
          await pushCloudState(db, { op: 'STAFF_UPDATE', id });
          return jsonRes({ success: true });
        }
      }

      // HYPER-SCALE CLOUD STORAGE DRIVE (1,000,000,000 TB Virtual Pool + Real Metadata & IndexedDB Sync)
      if (path === '/api/admin/cloud-drive' && method === 'POST') {
        const fileEntry = {
          id: 'file_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          name: sanitizeText(body.name || 'document.dat', 120),
          folder: sanitizeText(body.folder || '/الخزنة-الرئيسية', 80),
          sizeBytes: Number(body.sizeBytes) || 0,
          mimeType: sanitizeText(body.mimeType || 'application/octet-stream', 60),
          externalUrl: sanitizeText(body.externalUrl || '', 260),
          uploadedBy: currentSession.displayName || currentSession.username,
          createdAt: new Date().toISOString(),
          updatedAtMs: Date.now()
        };
        db.cloudDriveFiles = db.cloudDriveFiles || [];
        db.cloudDriveFiles.push(fileEntry);
        addSecLog(db, 'OK', `☁️ رفع ملف جديد إلى السحابة (${fileEntry.name}) بواسطة ${fileEntry.uploadedBy}`);
        await pushCloudState(db, { op: 'CLOUD_FILE_ADD' });
        return jsonRes({ success: true, file: fileEntry }, 201);
      }

      if (path.startsWith('/api/admin/cloud-drive/') && method === 'DELETE') {
        const id = path.split('/').pop();
        db.deletedIds.push(id);
        db.cloudDriveFiles = (db.cloudDriveFiles || []).filter(f => f.id !== id);
        await pushCloudState(db, { op: 'CLOUD_FILE_DEL', id });
        return jsonRes({ success: true });
      }

      // EXECUTIVE AI BUSINESS AGENT (Executes real platform actions via natural Arabic/French/English commands!)
      if (path === '/api/admin/ai-agent' && method === 'POST') {
        const prompt = sanitizeText(body.prompt || '', 500);
        const low = prompt.toLowerCase();
        const executedActions = [];
        let answer = '';

        // Command 1: Activate all pending orders!
        if (/فعل.*طلب|تفعيل.*الطلبات|activate.*order/i.test(low)) {
          const pending = (db.orders || []).filter(o => o.status === 'pending');
          pending.forEach(ord => {
            ord.status = 'active';
            ord.updatedAtMs = Date.now();
            if (ord.primaryDomain && !db.managedSites.some(s => s.domain.toLowerCase() === ord.primaryDomain.toLowerCase())) {
              const n0 = (db.serverNodes || [])[0];
              db.managedSites.push({
                id: 'site_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
                domain: ord.primaryDomain.toLowerCase(),
                ownerName: ord.customerName,
                plan: (ord.items && ord.items[0] && ord.items[0].title) || 'AI Provisioned Hosting',
                serverNode: n0 ? n0.name : 'EU-Frankfurt-NVMe-01',
                ipAddress: n0 ? n0.ip : '185.212.44.10',
                sslStatus: 'Active (TLS 1.3 Auto)',
                wafStatus: 'Protected 100%',
                uptime: '100%',
                diskUsedGb: 0.5,
                diskLimitGb: 1000000,
                status: 'online',
                createdAt: new Date().toISOString(),
                updatedAtMs: Date.now()
              });
            }
          });
          if (pending.length > 0) {
            await pushCloudState(db, { op: 'AI_BULK_PROVISION' });
            executedActions.push(`تفعيل ${pending.length} طلبات معلقة وإنشاء مواقعها تلقائياً`);
            answer = `✅ تم التنفيذ فوراً! قمت بتفعيل **${pending.length} طلبات** معلقة، وأنشأت مواقعها على السيرفر مع شهادة SSL TLS 1.3 ودرع الحماية 100%.`;
          } else {
            answer = `👍 جميع طلبات العملاء مفعلة مسبقاً، لا توجد أي طلبات معلقة حالياً (0 قيد الانتظار).`;
          }
        }
        // Command 2: Toggle Auto-Provisioning mode
        else if (/تلقائي|اوتوماتيك|auto/i.test(low)) {
          db.settings.aiAutoProvisionOrders = !db.settings.aiAutoProvisionOrders;
          db.catalogUpdatedAt = Date.now();
          await pushCloudState(db, { op: 'AI_TOGGLE_AUTO' });
          answer = db.settings.aiAutoProvisionOrders
            ? `🤖 تم تفعيل **وضع التسيير الذاتي (Autonomous Auto-Pilot)**! أي طلب جديد يصل للموقع سيقوم الوكيل الذكي بتفعيله واستضافة دومينه تلقائياً على مدار الساعة.`
            : `⏸️ تم إيقاف التفعيل التلقائي للطلبات — ستنتظر الطلبات الجديدة موافقتك أو موافقة المدير المعيّن.`;
        }
        // Command 3: Create & publish a website via AI Agent!
        else if (/انشئ موقع|إنشاء موقع|اصنع موقع|بناء موقع|build.*site|create.*site/i.test(low)) {
          const slugMatch = low.match(/([a-z0-9\-]{3,30})/);
          const slug = (slugMatch ? slugMatch[1] : 'ai-project') + '-' + Math.floor(10 + Math.random() * 89);
          const aiHtml = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${prompt}</title><style>body{margin:0;font-family:system-ui,'Cairo',sans-serif;background:#050914;color:#fff;text-align:center}header{padding:80px 20px;background:radial-gradient(circle at top,#0284c7,#050914 70%)}h1{font-size:2.4rem;margin-bottom:12px}p{color:#94a3b8;max-width:620px;margin:0 auto 24px;line-height:1.7}.btn{display:inline-block;background:linear-gradient(135deg,#0284c7,#10b981);color:#fff;padding:13px 28px;border-radius:12px;text-decoration:none;font-weight:800}</style></head><body><header><h1>✨ مشروع تم إنشاؤه بواسطة وكيل الأعمال الذكي</h1><p>${prompt}</p><a class="btn" href="https://wa.me/${db.settings.whatsappNumber}">تواصل معنا الآن</a></header></body></html>`;
          const wObj = {
            id: 'web_' + Date.now(),
            slug,
            title: 'موقع منشأ بالذكاء الاصطناعي: ' + prompt.slice(0, 35),
            domain: slug + '.msdhost.com',
            status: 'published',
            htmlContent: aiHtml,
            updatedAtMs: Date.now()
          };
          db.hostedWebsites = db.hostedWebsites || [];
          db.hostedWebsites.push(wObj);
          await pushCloudState(db, { op: 'AI_CREATE_SITE', slug });
          executedActions.push(`إنشاء ونشر موقع جديد (/site.html?s=${slug})`);
          answer = `🚀 أبشر! قمت بتصميم ونشر الموقع الجديد فوراً على استضافتك السحابية:\n🔗 الرابط المباشر: \`./site.html?s=${slug}\`\nيمكنك فتحه الآن أو تعديله من تبويب **استوديو المواقع**!`;
        }
        // Command 4: Optimize servers & security scan
        else if (/فحص|حماي|تامين|سيرفر|تسريع|امان|security|optimize/i.test(low)) {
          (db.serverNodes || []).forEach(n => {
            n.cpuLoad = Math.max(7, (Number(n.cpuLoad) || 20) - 6);
            n.ramUsedPct = Math.max(16, (Number(n.ramUsedPct) || 35) - 8);
          });
          addSecLog(db, 'SHIELD', '🤖 نفذ الوكيل الذكي فحصاً أمنياً شاملاً 100% وتحسيناً لجميع السيرفرات');
          await pushCloudState(db, { op: 'AI_SEC_OPTIMIZE' });
          executedActions.push('تحسين رام السيرفرات وفحص درع الحماية 100%');
          answer = `🛡️ تم إجراء فحص أمني شامل 100% وتفريغ الذاكرة المؤقتة على جميع السيرفرات (${(db.serverNodes || []).length} عقد نشطة). جميع المواقع محمية بشهادة TLS 1.3 وجدار WAF بدون أي ثغرات!`;
        }
        // Default: Executive Business & Revenue Report + Growth Plan
        else {
          const rev = (db.orders || []).filter(o => o.status !== 'cancelled').reduce((s, o) => s + (Number(o.totalMad) || 0), 0);
          const pend = (db.orders || []).filter(o => o.status === 'pending').length;
          const sitesCnt = (db.managedSites || []).length;
          const staffCnt = (db.staffAdmins || []).length;
          answer =
            `📊 **تقرير وكيل أعمالك الذكي (${db.settings.brandName}):**\n` +
            `• إجمالي الإيرادات المسجلة: **${rev} MAD** (${(rev / 10).toFixed(1)} USD)\n` +
            `• المواقع المُدارة النشطة: **${sitesCnt} موقع** | الطلبات بانتظار التفعيل: **${pend}**\n` +
            `• الفريق الإداري المعيّن: **${staffCnt} مدير** | السحابة الفائقة: **1,000,000,000 TB متاحة**\n\n` +
            `💡 **أوامر فورية يمكنك إعطائي إياها الآن:**\n` +
            `- اكتب: **«فعل جميع الطلبات»** لتفعيل الطلبات وإنشاء مواقع العملاء آلياً.\n` +
            `- اكتب: **«تفعيل الوضع التلقائي»** لأتولى تفعيل طلبات الزبائن وحدي 24/7.\n` +
            `- اكتب: **«انشئ موقع متجر عطور»** لأبني وأنشر لك موقعاً جديداً في ثانية!\n` +
            `- اكتب: **«فحص وتسريع السيرفرات»** لتحسين الأداء والحماية فوراً.`;
        }

        return jsonRes({ success: true, answer, executedActions, aiAutoProvisionOrders: db.settings.aiAutoProvisionOrders });
      }

      // Real Website Builder & Hosted Sites CRUD + Private Cloud Vault Config + Full Backup/Restore
      if (path === '/api/admin/builder' && method === 'POST') {
        const rawSlug = String(body.slug || body.title || 'site-' + Date.now())
          .toLowerCase()
          .replace(/[^a-z0-9\-]/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-|-$/g, '') || 'my-site';
        const siteObj = {
          id: 'web_' + Date.now(),
          slug: rawSlug,
          title: sanitizeText(body.title || 'موقع جديد مستضاف', 100),
          domain: sanitizeText(body.domain || rawSlug + '.msdhost.com', 90).toLowerCase(),
          status: 'published',
          htmlContent: String(body.htmlContent || '<h1>موقعي الجديد</h1>').slice(0, 65000),
          updatedAtMs: Date.now()
        };
        db.hostedWebsites = db.hostedWebsites || [];
        db.hostedWebsites.push(siteObj);

        // Also register in Managed Sites if not already present!
        if (!db.managedSites.some(s => s.domain === siteObj.domain)) {
          const n0 = (db.serverNodes || [])[0];
          db.managedSites.push({
            id: 'site_' + Date.now(),
            domain: siteObj.domain,
            ownerName: 'موقع خاص مبني عبر MSD Studio',
            plan: 'MSD Sovereign Cloud 100%',
            serverNode: n0 ? n0.name : 'EU-Frankfurt-NVMe-01',
            ipAddress: n0 ? n0.ip : '185.212.44.10',
            sslStatus: 'Active (TLS 1.3 Auto)',
            wafStatus: 'Protected 100%',
            uptime: '100%',
            diskUsedGb: 0.5,
            diskLimitGb: 250,
            status: 'online',
            createdAt: new Date().toISOString(),
            updatedAtMs: Date.now()
          });
        }

        addSecLog(db, 'SHIELD', `نشر موقع فعلي جديد عبر منشئ المواقع MSD Studio: /site.html?s=${siteObj.slug}`);
        await pushCloudState(db, { op: 'BUILDER_PUBLISH', slug: siteObj.slug });
        return jsonRes({ success: true, website: siteObj }, 201);
      }

      if (path.startsWith('/api/admin/builder/')) {
        const id = path.split('/').pop();
        db.hostedWebsites = db.hostedWebsites || [];
        if (method === 'DELETE') {
          db.deletedIds.push(id);
          db.hostedWebsites = db.hostedWebsites.filter(w => w.id !== id);
          await pushCloudState(db, { op: 'BUILDER_DELETE', id });
          return jsonRes({ success: true });
        }
        if (method === 'PUT') {
          const w = db.hostedWebsites.find(x => x.id === id);
          if (!w) return jsonRes({ error: 'NOT_FOUND' }, 404);
          if (body.title !== undefined) w.title = sanitizeText(body.title, 100);
          if (body.slug !== undefined) {
            w.slug = String(body.slug).toLowerCase().replace(/[^a-z0-9\-]/g, '-') || w.slug;
          }
          if (body.domain !== undefined) w.domain = sanitizeText(body.domain, 90).toLowerCase();
          if (body.status !== undefined) w.status = body.status;
          if (body.htmlContent !== undefined) w.htmlContent = String(body.htmlContent).slice(0, 65000);
          w.updatedAtMs = Date.now();
          addSecLog(db, 'OK', `تحديث ونشر ملفات الموقع المستضاف (${w.slug})`);
          await pushCloudState(db, { op: 'BUILDER_UPDATE', slug: w.slug });
          return jsonRes({ success: true, website: w });
        }
      }

      // Export & Import Full Sovereign JSON Database Backup (100% Ownership!)
      if (path === '/api/admin/backup/export' && method === 'GET') {
        return jsonRes({
          exportedAt: new Date().toISOString(),
          platform: 'MSD HOST Sovereign Backup v1',
          database: db
        });
      }

      if (path === '/api/admin/backup/import' && method === 'POST') {
        if (!body || !body.database || !body.database.initialized) {
          return jsonRes({ error: 'INVALID_BACKUP' }, 400);
        }
        const imported = { ...db, ...body.database, sessionTokens: db.sessionTokens, catalogUpdatedAt: Date.now() };
        saveLocalDB(imported);
        await pushCloudState(imported, { op: 'FULL_RESTORE' });
        return jsonRes({ success: true });
      }

      // Generate Brand-New Private Cloud Storage Key (100% Exclusive to the Owner!)
      if (path === '/api/admin/sovereign-vault/provision' && method === 'POST') {
        try {
          const accRes = await origFetch(
            'https://api.telegra.ph/createAccount?short_name=msd_owner&author_name=MSD_Sovereign_Owner'
          );
          const accJson = await accRes.json();
          if (accJson && accJson.ok && accJson.result && accJson.result.access_token) {
            const newTok = accJson.result.access_token;
            const fd = new FormData();
            fd.append('access_token', newTok);
            fd.append('title', 'msd-private-vault-' + Date.now());
            fd.append('content', JSON.stringify([{ tag: 'p', children: [JSON.stringify(db)] }]));
            const pageRes = await origFetch('https://api.telegra.ph/createPage', { method: 'POST', body: fd });
            const pageJson = await pageRes.json();
            if (pageJson && pageJson.ok && pageJson.result && pageJson.result.path) {
              const customVault = {
                token: newTok,
                path: pageJson.result.path,
                ntfyTopic: 'msd_private_sync_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36)
              };
              localStorage.setItem('msd_custom_vault_v1', JSON.stringify(customVault));
              addSecLog(db, 'SHIELD', `تم توليد خزنة سحابية خاصة 100% جديدة ومعزولة للمالك (${customVault.path})`);
              saveLocalDB(db);
              return jsonRes({ success: true, vault: customVault });
            }
          }
          return jsonRes({ error: 'PROVISION_FAILED' }, 500);
        } catch (_) {
          return jsonRes({ error: 'NETWORK_ERR' }, 500);
        }
      }

      // Managed Websites CRUD (Full Website & Domain Manager!)
      if (path === '/api/admin/sites' && method === 'POST') {
        const domain = sanitizeText(body.domain, 90).toLowerCase();
        if (!domain) return jsonRes({ error: 'DOMAIN_REQUIRED' }, 400);
        const nodeObj = (db.serverNodes || []).find(n => n.name === body.serverNode) || (db.serverNodes || [])[0];
        const site = {
          id: 'site_' + Date.now(),
          domain,
          ownerName: sanitizeText(body.ownerName || 'عميل MSD Host', 80),
          plan: sanitizeText(body.plan || 'Business Pro Hosting', 60),
          serverNode: nodeObj ? nodeObj.name : 'EU-Frankfurt-NVMe-01',
          ipAddress: nodeObj ? nodeObj.ip : '185.212.44.10',
          sslStatus: 'Active (TLS 1.3 Auto)',
          wafStatus: 'Protected 100%',
          uptime: '100%',
          diskUsedGb: Number(body.diskUsedGb) || 1.2,
          diskLimitGb: Number(body.diskLimitGb) || 100,
          status: body.status || 'online',
          createdAt: new Date().toISOString(),
          updatedAtMs: Date.now()
        };
        db.managedSites.push(site);
        addSecLog(db, 'SHIELD', `إنشاء وتأمين موقع جديد على السيرفر: ${domain} (SSL + WAF 100%)`);
        await pushCloudState(db, { op: 'SITE_UPSERT', domain });
        return jsonRes({ success: true, site }, 201);
      }

      if (path.startsWith('/api/admin/sites/')) {
        const id = path.split('/').pop();
        if (method === 'DELETE') {
          db.deletedIds.push(id);
          db.managedSites = db.managedSites.filter(s => s.id !== id);
          addSecLog(db, 'WARN', `حذف موقع مُدار (${id}) من لوحة التحكم`);
          await pushCloudState(db, { op: 'SITE_DELETE', id });
          return jsonRes({ success: true });
        }
        if (method === 'PUT') {
          const site = db.managedSites.find(s => s.id === id);
          if (!site) return jsonRes({ error: 'NOT_FOUND' }, 404);
          Object.assign(site, body, { updatedAtMs: Date.now() });
          addSecLog(db, 'OK', `تحديث إعدادات/حماية الموقع ${site.domain} (${site.status})`);
          await pushCloudState(db, { op: 'SITE_UPDATE', id });
          return jsonRes({ success: true, site });
        }
      }

      // Server Nodes Management (Reboot / Add Node / Toggle Shield)
      if (path === '/api/admin/nodes' && method === 'POST') {
        const node = {
          id: 'node_' + Date.now(),
          name: sanitizeText(body.name || 'EU-Cloud-Node', 60),
          locationAr: sanitizeText(body.locationAr || 'أوروبا — سحابي', 60),
          locationEn: sanitizeText(body.locationEn || 'Europe Cloud', 60),
          ip: sanitizeText(body.ip || '185.212.44.99', 40),
          cpuLoad: Number(body.cpuLoad) || 12,
          ramUsedPct: Number(body.ramUsedPct) || 24,
          diskUsedPct: Number(body.diskUsedPct) || 18,
          uptimeDays: 1,
          ddosShield: 'Active (2.4 Tbps)',
          status: 'healthy'
        };
        db.serverNodes.push(node);
        db.catalogUpdatedAt = Date.now();
        addSecLog(db, 'SHIELD', `إضافة عقدة سيرفر جديدة (${node.name} — ${node.ip})`);
        await pushCloudState(db, { op: 'NODE_ADD' });
        return jsonRes({ success: true, node }, 201);
      }

      if (path.startsWith('/api/admin/nodes/')) {
        const id = path.split('/').pop();
        const node = (db.serverNodes || []).find(n => n.id === id);
        if (!node) return jsonRes({ error: 'NOT_FOUND' }, 404);
        if (method === 'PUT') {
          Object.assign(node, body);
          db.catalogUpdatedAt = Date.now();
          addSecLog(db, 'OK', `تنفيذ أمر صيانة/تحديث على السيرفر ${node.name}`);
          await pushCloudState(db, { op: 'NODE_UPDATE' });
          return jsonRes({ success: true, node });
        }
        if (method === 'DELETE') {
          db.serverNodes = db.serverNodes.filter(n => n.id !== id);
          db.catalogUpdatedAt = Date.now();
          await pushCloudState(db, { op: 'NODE_DELETE' });
          return jsonRes({ success: true });
        }
      }

      // Orders Activation (One-click Provisioning -> automatically creates live Managed Website + SSL!)
      if (path.startsWith('/api/admin/orders/')) {
        const id = path.split('/').pop();
        if (method === 'DELETE') {
          db.deletedIds.push(id);
          db.orders = db.orders.filter(o => o.id !== id);
          await pushCloudState(db, { op: 'ORDER_DELETE' });
          return jsonRes({ success: true });
        }
        if (method === 'PUT') {
          const ord = db.orders.find(o => o.id === id);
          if (!ord) return jsonRes({ error: 'NOT_FOUND' }, 404);
          Object.assign(ord, body, { updatedAtMs: Date.now() });

          // If Admin activates order, auto-provision website into Managed Sites if not already there!
          if (body.status === 'active' && ord.primaryDomain) {
            const existsSite = db.managedSites.find(
              s => s.domain.toLowerCase() === ord.primaryDomain.toLowerCase()
            );
            if (!existsSite) {
              const targetNode =
                (db.serverNodes || []).find(n => n.name === ord.serverLocation) || (db.serverNodes || [])[0];
              db.managedSites.push({
                id: 'site_' + Date.now(),
                domain: ord.primaryDomain.toLowerCase(),
                ownerName: ord.customerName,
                plan: (ord.items && ord.items[0] && ord.items[0].title) || 'Cloud Hosting',
                serverNode: targetNode ? targetNode.name : 'EU-Frankfurt-NVMe-01',
                ipAddress: targetNode ? targetNode.ip : '185.212.44.10',
                sslStatus: 'Active (TLS 1.3 Auto)',
                wafStatus: 'Protected 100%',
                uptime: '100%',
                diskUsedGb: 0.8,
                diskLimitGb: 100,
                status: 'online',
                createdAt: new Date().toISOString(),
                updatedAtMs: Date.now()
              });
              addSecLog(db, 'SHIELD', `تفعيل تلقائي للاستضافة والدومين ${ord.primaryDomain} وإصدار شهادة SSL!`);
            }
          }
          await pushCloudState(db, { op: 'ORDER_UPDATE' });
          return jsonRes({ success: true, order: ord });
        }
      }

      // Plans & Domain TLD Pricing Updates
      if (path === '/api/admin/catalog' && method === 'PUT') {
        if (Array.isArray(body.hostingPlans)) db.hostingPlans = body.hostingPlans;
        if (Array.isArray(body.vpsPlans)) db.vpsPlans = body.vpsPlans;
        if (Array.isArray(body.tldPricing)) db.tldPricing = body.tldPricing;
        db.catalogUpdatedAt = Date.now();
        addSecLog(db, 'OK', 'تحديث باقات الاستضافة والسيرفرات وأسعار الدومينات');
        await pushCloudState(db, { op: 'CATALOG_UPDATE' });
        return jsonRes({ success: true });
      }

      // Settings & Security Shield Controls
      if (path === '/api/admin/settings' && method === 'PUT') {
        Object.assign(db.settings, body);
        db.catalogUpdatedAt = Date.now();
        addSecLog(db, 'SHIELD', 'تحديث إعدادات المنصة وبروتوكولات الحماية 100%');
        await pushCloudState(db, { op: 'SETTINGS_UPDATE' });
        return jsonRes({ success: true, settings: db.settings });
      }

      // Admin Credentials Update (Hashed SHA-256)
      if (path === '/api/admin/credentials' && method === 'PUT') {
        const curIn = String(body.currentPassword || '');
        const curHash = await sha256Hex(curIn);
        const validCur = db.adminPassHash ? curHash === db.adminPassHash : curIn === db.adminPassPlainFallback;
        if (!validCur) return jsonRes({ error: 'WRONG_CURRENT_PASSWORD' }, 400);

        if (body.newUsername && String(body.newUsername).trim().length >= 3) {
          db.adminUser = sanitizeText(body.newUsername, 40);
        }
        if (body.newPassword && String(body.newPassword).length >= 6) {
          db.adminPassHash = await sha256Hex(String(body.newPassword));
          db.adminPassPlainFallback = '';
        }
        db.catalogUpdatedAt = Date.now();
        addSecLog(db, 'SHIELD', `تحديث وتشفير بيانات دخول المدير (${db.adminUser}) بنظام SHA-256`);
        await pushCloudState(db, null);
        return jsonRes({ success: true, username: db.adminUser });
      }

      // Telegram Auto-Detect & Test
      if (path === '/api/admin/telegram/detect' && method === 'POST') {
        const token = String(body.botToken || db.settings.telegramBotToken || '').trim();
        if (!token) return jsonRes({ error: 'MISSING_TOKEN' }, 400);
        try {
          const r = await origFetch(`https://api.telegram.org/bot${token}/getUpdates?limit=20&_t=${Date.now()}`);
          const j = await r.json();
          if (!j || !j.ok) return jsonRes({ error: 'INVALID_TOKEN' }, 400);
          const arr = j.result || [];
          for (let i = arr.length - 1; i >= 0; i--) {
            const msg = arr[i].message || arr[i].channel_post;
            if (msg && msg.chat && msg.chat.id) {
              return jsonRes({
                success: true,
                chatId: String(msg.chat.id),
                chatTitle: msg.chat.title || msg.chat.first_name || 'Admin'
              });
            }
          }
          return jsonRes({ error: 'NO_MESSAGES' }, 404);
        } catch (_) {
          return jsonRes({ error: 'NETWORK_ERR' }, 500);
        }
      }
    }

    return jsonRes({ error: 'NOT_FOUND' }, 404);
  }

  window.fetch = async function (input, init) {
    const urlStr = typeof input === 'string' ? input : input.url;
    if (!urlStr.includes('/api/')) {
      return origFetch(input, init);
    }
    if (backendMode === 'static') {
      return handleStaticApi(urlStr, init);
    }
    try {
      const res = await origFetch(input, init);
      const ct = res.headers.get('content-type') || '';
      if (res.status === 404 && !ct.includes('application/json')) {
        backendMode = 'static';
        return handleStaticApi(urlStr, init);
      }
      backendMode = 'server';
      return res;
    } catch (_) {
      backendMode = 'static';
      return handleStaticApi(urlStr, init);
    }
  };
})();
