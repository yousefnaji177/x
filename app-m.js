const { createClient } = window.supabase;

const SUPABASE_URL = 'https://rllrkvbiqqxseyvlyaej.supabase.co';
const SUPABASE_KEY = 'sb_publishable_KZidZ7Ycn1T2M10zDZ2-mg_x-WHw7u1';

const db = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

const STATUS = [
  { key: 'new', label: 'جديد' },
  { key: 'contacted', label: 'تم التواصل' },
  { key: 'replied', label: 'رد' },
  { key: 'meeting', label: 'اجتماع' },
  { key: 'client', label: 'عميل' },
  { key: 'rejected', label: 'مرفوض' }
];
const STATUS_LABEL = Object.fromEntries(STATUS.map(s => [s.key, s.label]));

const state = {
  plans: null,
  engine: null,
  profile: null,
  leads: [],
  people: [],
  invites: [],
  city: 'all',
  category: 'all',
  status: 'all',
  q: '',
  showExcluded: false,
  view: 'leads',
  niche: 'care',
  dates: [],
  datesLoaded: false
};

const $ = id => document.getElementById(id);
const el = {
  bootView: $('bootView'), bootMsg: $('bootMsg'), bootDetail: $('bootDetail'), retryBtn: $('retryBtn'),
  authView: $('authView'), appView: $('appView'),
  loginForm: $('loginForm'), email: $('email'), password: $('password'),
  loginBtn: $('loginBtn'), authMsg: $('authMsg'),
  whoBtn: $('whoBtn'), whoName: $('whoName'), whoRole: $('whoRole'),
  tabs: $('tabs'), teamTab: $('teamTab'), leadsBar: $('leadsBar'),
  funnel: $('funnel'), sub: $('sub'),
  city: $('cityFilter'), category: $('categoryFilter'), status: $('statusFilter'),
  niche: $('nicheFilter'),
  search: $('searchInput'),
  viewLeads: $('view-leads'), viewDash: $('view-dash'), viewTeam: $('view-team'),
  list: $('list'), empty: $('empty'), error: $('error'),
  banner: $('sampleBanner'), footNote: $('footNote'),
  sheet: $('sheet'), sheetBody: $('sheetBody'), close: $('closeBtn'),
  toast: $('toast')
};

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function scoreClass(n) { return n >= 80 ? 'hi' : n >= 60 ? 'mid' : 'lo'; }
function digitsOnly(s) { return String(s || '').replace(/[^0-9]/g, ''); }
function isManager() { return state.profile && state.profile.role === 'manager'; }
function cityLabel(c) { return c || 'غير محدد'; }
function ownerName(id) {
  if (!id) return 'مش متسند';
  const p = state.people.find(x => x.id === id);
  return p ? (p.full_name || p.email) : 'مستخدم';
}

const SOCIAL_LABELS = {
  instagram: 'انستقرام',
  tiktok: 'تيك توك',
  snapchat: 'سناب شات',
  facebook: 'فيسبوك',
  youtube: 'يوتيوب',
  x: 'إكس'
};

function socialUrl(item) {
  const h = item.handle || '';
  switch (item.platform) {
    case 'instagram': return 'https://www.instagram.com/' + h;
    case 'tiktok': return 'https://www.tiktok.com/@' + h;
    case 'snapchat': return 'https://www.snapchat.com/add/' + h;
    case 'facebook': return 'https://www.facebook.com/' + h;
    case 'youtube': return 'https://www.youtube.com/' + h;
    case 'x': return 'https://x.com/' + h;
    default: return null;
  }
}

function socialCounts(item) {
  if (item.counts_status === 'measured' && item.followers != null) {
    const f = Number(item.followers).toLocaleString('en-US');
    const p = item.posts != null ? Number(item.posts).toLocaleString('en-US') : null;
    return f + ' متابع' + (p ? ' · ' + p + ' بوست' : '');
  }
  if (item.counts_status === 'measured_text' && item.followers_text) {
    return item.followers_text + (item.posts_text ? ' · ' + item.posts_text : '');
  }
  return null;
}

const GAP = {
  absent: 'مش موجود',
  not_published: 'مش منشور من المنصة',
  needs_login: 'مش متاح من غير تسجيل دخول',
  not_in_code: 'مش ظاهر في كود الصفحة',
  unmeasured: 'محتاج قياس'
};
const PLATFORM_GAP = {
  instagram: ['needs_login', 'انستقرام بيحجب عدد المتابعين قبل تسجيل الدخول'],
  snapchat: ['not_published', 'سناب مش بينشر عدد المتابعين للبروفايلات غير العامة'],
  tiktok: ['unmeasured', 'عدد المتابعين لسه ما اتقاسش'],
  facebook: ['unmeasured', 'الصفحة لسه ما اتقاستش'],
  youtube: ['unmeasured', 'القناة لسه ما اتقاستش'],
  x: ['unmeasured', 'الحساب لسه ما اتقاس']
};
function arabicOnly(t) { return t && /[\u0600-\u06FF]/.test(t) ? t : ''; }
function gapLine(code, reason) {
  const label = GAP[code] || GAP.unmeasured;
  const clean = (reason || '').replace(/\s*[—–-]?\s*يحتاج تأكيد\s*$/,'').trim();
  return '<span class="soc-state"><b>' + esc(label) + '</b>' + (clean ? ' · ' + esc(clean) : '') + '</span>';
}

function igCount(lead) {
  const e = engineFor(lead) || {};
  const f = lead.instagram_followers != null ? lead.instagram_followers : e.instagram_followers;
  if (f == null) return '';
  const at = lead.instagram_last_post || e.measured_at || '';
  return Number(f).toLocaleString('en-US') + ' متابع' + (at ? ' · قياس ' + at : '');
}

function socialsHtml(lead) {
  const found = {};
  (lead.socials || []).forEach(s => { if (s && s.platform) found[s.platform] = s; });

  const order = ['instagram', 'tiktok', 'facebook', 'youtube', 'x'];
  const rows = order.map(p => {
    const item = found[p];
    const label = SOCIAL_LABELS[p] || p;
    if (!item) {
      return '<div class="social-row missing"><span class="soc-name">' + esc(label) + '</span>' +
        gapLine('absent', 'مفيش لينك على صفحة المتجر') + '</div>';
    }
    if (item.verified === false || !item.handle) {
      return '<div class="social-row missing"><span class="soc-name">' + esc(label) + '</span>' +
        gapLine('unverified', 'مش مقيس — الـhandle مش متحقق') + '</div>';
    }
    const counts = socialCounts(item);
    const url = socialUrl(item);
    return '<div class="social-row found"><span class="soc-name">' + esc(label) + '</span>' +
      (url
        ? '<a class="soc-handle" href="' + esc(url) + '" target="_blank" rel="noopener">@' + esc(item.handle) + '</a>'
        : '<span class="soc-handle">' + esc(item.handle) + '</span>') +
      (counts
        ? '<span class="soc-count">' + esc(counts) + '</span>'
        : (p === 'instagram' && igCount(lead)
            ? '<span class="soc-count">' + esc(igCount(lead)) + '</span>'
            : gapLine.apply(null, PLATFORM_GAP[p] || ['unmeasured', 'العدد لسه ما اتقاس']))) +
      '</div>';
  }).join('');

  const dates = Array.from(new Set((lead.socials || []).map(s => s.measured_at).filter(Boolean)));
  return '<section class="section"><h3>حسابات السوشيال — من صفحة المتجر</h3><div class="panel">' +
    '<p class="note">ثلاث أنواع من الحقول: مقاس ومعاه مصدره وتاريخه · تقديري ومكتوب عليه إنه تقديري · ومش متاح لأن المصدر نفسه مش عام (زي إنفاق ميتا). اللي لسه بيتقاس بس هو اللي بيتكتب «محتاج قياس».</p>' +
    '<div class="social-list">' + rows + '</div>' +
    '<p class="note">المصدر: صفحة المتجر نفسها' +
      (dates.length ? ' · قياس ' + esc(dates.join(', ')) : '') +
      ' · كل رقم معاه تاريخه، وكل فراغ معاه اسمه وسببه.</p>' +
  '</div></section>';
}

function adsHtml(lead) {
  const ads = lead.ads || {};
  const g = ads.google || null;
  const m = ads.meta || null;
  const rows = [];

  if (g && g.status === 'measured') {
    rows.push('<div class="social-row found"><span class="soc-name">جوجل</span>' +
      '<a class="soc-handle" href="' + esc(g.source) + '" target="_blank" rel="noopener">' + esc(String(g.ads)) + ' إعلان</a>' +
      '<span class="soc-count">قياس ' + esc(g.measured_at || '') + '</span></div>');
  } else if (g && g.status === 'confirmed_zero') {
    rows.push('<div class="social-row found"><span class="soc-name">جوجل</span>' +
      '<a class="soc-handle" href="' + esc(g.source) + '" target="_blank" rel="noopener">صفر إعلان للنطاق ده</a>' +
      '<span class="soc-count">قياس ' + esc(g.measured_at || '') + '</span></div>');
  } else {
    rows.push('<div class="social-row missing"><span class="soc-name">جوجل</span>' +
      gapLine('unmeasured', arabicOnly(g && g.note) || 'لسه ما اتقاس — يتعاد في الباس اللي بعده') + '</div>');
  }

  if (m && m.status === 'measured') {
    rows.push('<div class="social-row found"><span class="soc-name">ميتا</span>' +
      '<a class="soc-handle" href="' + esc(m.source) + '" target="_blank" rel="noopener">' + esc(String(m.active_ads)) + ' إعلان نشط</a>' +
      '<span class="soc-count">قياس ' + esc(m.measured_at || '') + '</span></div>');
  } else if (m && m.status === 'confirmed_zero_active') {
    rows.push('<div class="social-row found"><span class="soc-name">ميتا</span>' +
      '<a class="soc-handle" href="' + esc(m.source) + '" target="_blank" rel="noopener">صفر إعلان نشط</a>' +
      '<span class="soc-count">قياس ' + esc(m.measured_at || '') + '</span></div>');
  } else {
    const note = arabicOnly(m && m.note);
    const code = /مش ظاهر|كود الصفحة/.test(note) ? 'not_in_code' : 'unmeasured';
    rows.push('<div class="social-row missing"><span class="soc-name">ميتا</span>' +
      gapLine(code, note || 'الصفحة مش مربوطة بحساب ميتا') + '</div>');
  }

  return '<section class="section"><h3>الإعلانات — من المكتبات العامة</h3><div class="panel">' +
    '<div class="social-list">' + rows.join('') + '</div>' +
    '<p class="note">المصدر: Google Ads Transparency و Meta Ad Library، مقروءة من غير تسجيل دخول. الصفر معناه مفيش إعلان للنطاق أو الصفحة دي — مش إن المتجر مش بيعمل إعلانات. اللي مش متقاس بيقول «محتاج قياس» وسببه، وعمره ما يتحسب صفر.</p>' +
  '</div></section>';
}

function creativeHtml(lead) {
  const ads = lead.ads || {};
  const c = ads.creative || null;
  const g = ads.google || null;
  const m = ads.meta || null;
  if (!c || !c.ads) {
    const why = [];
    if (g && g.status === 'confirmed_zero') why.push('جوجل: صفر إعلان للنطاق');
    if (g && g.status === 'measured') why.push('جوجل: ' + g.ads + ' إعلان — التفاصيل لسه ما اتقرتش');
    if (m && m.status === 'confirmed_zero_active') why.push('ميتا: صفر إعلان نشط');
    if (!m || (m && m.status !== 'measured' && m.status !== 'confirmed_zero_active')) why.push('ميتا: الصفحة مش مربوطة');
    return '<section class="section"><h3>أوديت الكرياتيف</h3><div class="panel">' +
      '<p class="bd-note">مفيش إعلانات متقاسة للمتجر ده، فمفيش أوديت إعلاني يتكتب. ' +
      (why.length ? 'السبب: ' + esc(why.join(' · ')) : '') + '</p></div></section>';
  }
  const rows = [];
  const row = (k, v, cls) => '<div class="social-row ' + (cls || 'found') + '"><span class="soc-name">' + esc(k) + '</span><span class="soc-handle" style="text-align:right">' + v + '</span><span class="soc-count">' + esc(c.measured_at || '') + '</span></div>';
  rows.push(row('إعلانات مباشرة', esc(String(c.ads)) + ' إعلان'));
  if (c.advertisers && c.advertisers.length) {
    rows.push(row('المعلن', c.advertisers.map(a => esc(a.name) + (a.verified ? ' (موثّق)' : '')).join('، ')));
  }
  if (c.formats && (c.formats.video != null || c.formats.image != null)) {
    const parts = [];
    if (c.formats.video != null) parts.push('فيديو ' + c.formats.video);
    if (c.formats.image != null) parts.push('صورة ' + c.formats.image);
    rows.push(row('الأشكال', esc(parts.join(' · '))));
  }
  if (c.newest_first_shown) rows.push(row('أحدث كرياتيف', esc(c.newest_first_shown)));
  if (c.oldest_first_shown) rows.push(row('أقدم كرياتيف لسه شغال', esc(c.oldest_first_shown)));
  if (c.repeat_note) rows.push(row('التكرار', esc(c.repeat_note)));
  if (c.hook) rows.push(row('الهوك', esc(c.hook)));
  if (c.offer) rows.push(row('العرض', esc(c.offer)));
  if (c.landing_match) rows.push(row('صفحة الوصول', esc(c.landing_match)));

  const probs = (c.problems || []).map(x => '<li>' + esc(x) + '</li>').join('');
  const imps = (c.improvements || []).map(x => '<li>' + esc(x) + '</li>').join('');
  const gaps = (c.gaps || []).map(x => '<li>' + esc(x) + '</li>').join('');

  return '<section class="section"><h3>أوديت الكرياتيف</h3><div class="panel">' +
    '<div class="social-list">' + rows.join('') + '</div>' +
    (probs ? '<div class="audit-block"><div class="audit-title"><i class="dot warn"></i> المشاكل في الإعلانات</div><ul class="audit-list">' + probs + '</ul></div>' : '') +
    (imps ? '<div class="audit-block"><div class="audit-title"><i class="dot"></i> تحسينات مقترحة</div><ul class="audit-list">' + imps + '</ul></div>' : '') +
    (gaps ? '<div class="audit-block"><div class="audit-title"><i class="dot warn"></i> لسه محتاج تأكيد</div><ul class="audit-list">' + gaps + '</ul></div>' : '') +
    '<p class="note">المصدر: ' + esc(c.source || 'مكتبة الإعلانات العامة') + ' · قياس ' + esc(c.measured_at || '') + '. كل سطر فوق متقاس؛ اللي ما اتقاسش مكتوب في «لسه محتاج تأكيد» ومش داخل في أي مشكلة أو تحسين.</p>' +
  '</div></section>';
}

const PLAN_PHASE_COLORS = { p1: '#0f766e', p2: '#a16207', p3: '#7c2d12' };

function engineFor(lead) {
  if (!state.engine || !state.engine.idx) return null;
  return state.engine.idx[lead.website] || null;
}

function organicHtml(lead) {
  const e = engineFor(lead);
  const o = e && e.organic_rank;
  if (!o) return '';
  const kws = (o.keywords || []).map(k => {
    const pos = k.position == null ? 'مش في أول ١٠ نتائج' : '#' + k.position;
    return '<div class="social-row"><span class="soc-name">' + esc(k.q) + '</span>' +
      '<span class="soc-handle" style="text-align:right">' + esc(pos) + '</span>' +
      '<span class="soc-count">' + esc(k.provider_label || k.provider || '') + '</span></div>';
  }).join('');
  const fresh = o.freshness || (o.age_days != null ? (o.age_days === 0 ? 'قياس النهاردة' : 'قياس بتاريخ ' + (o.measured_at || '') + ' — مش النهاردة') : '');
  const best = o.best_position == null ? 'مش في أول ١٠ نتائج' : 'أحسن ترتيب #' + o.best_position;
  return '<section class="section"><h3>ترتيب جوجل العضوي</h3><div class="panel">' +
    '<div class="social-list">' + kws + '</div>' +
    '<p class="note">' + esc(best) + ' · ' + esc(fresh) + (o.note ? ' · ' + esc(o.note) : '') + '</p>' +
    '</div></section>';
}

function socialExtraHtml(lead) {
  const e = engineFor(lead) || {};
  const rows = [];
  const row = (label, value, note) =>
    '<div class="social-row"><span class="soc-name">' + esc(label) + '</span>' +
    '<span class="soc-handle" style="text-align:right">' + esc(value) + '</span>' +
    (note ? '<span class="soc-count" style="white-space:normal;text-align:left">' + esc(note) + '</span>' : '') + '</div>';
  const gapRow = (label, label2, reason) =>
    '<div class="social-row missing"><span class="soc-name">' + esc(label) + '</span>' +
    '<span class="soc-state"><b>' + esc(label2) + '</b>' + (reason ? ' · ' + esc(reason) : '') + '</span></div>';

  const igName = lead.instagram_display_name || e.instagram_display_name;
  const igF = lead.instagram_followers != null ? lead.instagram_followers : e.instagram_followers;
  if (igF != null) {
    rows.push(row('انستقرام', igName || '', Number(igF).toLocaleString('en-US') + ' متابع' + (lead.instagram_last_post ? ' · آخر بوست ' + lead.instagram_last_post : '')));
  } else if (igName) {
    rows.push(gapRow('انستقرام', 'محتاج قياس', 'الهاندل ' + igName + ' ظاهر بس العدد لسه ما اتقاسش'));
  } else {
    rows.push(gapRow('انستقرام', 'مش متاح', 'مفيش هاندل انستقرام ظاهر للمتجر — الحقل سايب فاضي مش صفر'));
  }

  const bs = lead.brand_search;
  if (bs && bs.query) {
    const pos = bs.position != null ? '#' + bs.position : 'مش في أول ١٠ نتائج';
    rows.push(row('بحث البراند', bs.query + ' → ' + pos, (bs.in_top10 ? 'في أول ١٠' : 'مش في أول ١٠') + (bs.provider ? ' · ' + bs.provider : '') + (bs.measured_at ? ' · قياس ' + String(bs.measured_at).slice(0,10) : '')));
  }

  if (lead.ai_visibility_score != null) {
    const aid = lead.ai_detail || {};
    const gb = aid.gemini_basis || '';
    const basis = 'أساس القياس: ChatGPT + Perplexity + Gemini' + (gb ? ' — ' + gb : '') + ' · ٢٥ نقطة من بلوك الظهور في AI';
    rows.push(row('ظهور في AI', String(lead.ai_visibility_score) + ' من ٢٥ نقطة', basis));
  }

  if (lead.rating != null) {
    const rsRaw = lead.rating_source || '';
    const rsNote = /^https?:\/\//.test(rsRaw) ? 'مصدر: ' + rsRaw.replace(/^https?:\/\//, '').split('/')[0] : rsRaw;
    rows.push(row('التقييم', Number(lead.rating).toFixed(1) + ' من ٥' + (lead.rating_count ? ' · ' + lead.rating_count + ' مراجعة' : ''), rsNote));
  } else {
    rows.push(gapRow('التقييم', 'مش متاح', 'مفيش مصدر مجاني بينشر تقييمات المتجر'));
  }

  if (lead.city && lead.city !== 'غير محدد') {
    rows.push(row('المدينة', lead.city, lead.city_evidence || ''));
  } else {
    rows.push(gapRow('المدينة', 'مش معلنة', 'المتجر مش ناشر مدينة في صفحته ولا في بروفايله — سايبها فاضية مش صفر'));
  }

  if (lead.problems && lead.problems.length) {
    const items = lead.problems.map(t => '<li><bdi dir="auto">' + esc(t) + '</bdi></li>').join('');
    rows.push('<div class="social-row" style="align-items:flex-start"><span class="soc-name">مشاكل مقاسة (' + lead.problems.length + ')</span>' +
      '<ul dir="rtl" style="margin:4px 0;padding-inline-start:18px;list-style:disc;text-align:right;flex:1">' + items + '</ul></div>');
  }

  const covGaps = (lead.coverage && lead.coverage.gaps) || [];
  const impossible = covGaps.filter(g => /الإنفاق|سناب/.test(g));
  const pending = covGaps.filter(g => !/الإنفاق|سناب/.test(g));
  if (pending.length) rows.push(gapRow('محتاج قياس', 'محتاج قياس', pending.slice(0,4).join(' · ')));
  impossible.forEach(g => {
    const nm = g.split('(')[0].trim();
    const rs = ((g.match(/\(([^)]+)\)/) || [,''])[1] || '').replace('محتاج قياس:','').trim();
    rows.push(gapRow(nm, 'مش متاح', rs || 'المصدر مش عام'));
  });

  const unmeasured = (lead.gaps || []);
  if (unmeasured.length) {
    const txt = unmeasured.map(g => (g.claim || '') + ' — ' + (g.reason || '')).filter(Boolean).join(' · ');
    rows.push(gapRow('مش مقيس (' + unmeasured.length + ')', 'مش مقيس', txt));
  }

  const px = (lead.ads || {}).meta_pixel;
  if (px && px.status === 'found') {
    rows.push(row('بيكسل ميتا', 'موجود في الكود', 'قراية كود صفحة المتجر ' + (px.measured_at || '') + ' — لقينا بيكسل ميتا شغال'));
  } else if (px && px.status === 'not_found') {
    rows.push(row('بيكسل ميتا', 'مفيش بيكسل في الكود', 'قراية كود صفحة المتجر ' + (px.measured_at || '') + ' — اتقرت كاملة ومفيش بيكسل ميتا'));
  } else if (px && px.status === 'not_measured') {
    rows.push(row('بيكسل ميتا', 'مش مقيس', px.evidence || 'الصفحة مش مقروءة'));
  } else {
    rows.push(gapRow('بيكسل ميتا', 'محتاج قياس', 'لسه ما اتقراش كود صفحة المتجر للمتجر ده — مش صفر'));
  }

  const m = (lead.ads || {}).meta;
  if (m && m.active_ads > 0) {
    const lo = m.active_ads * 14 * 20, hi = m.active_ads * 30 * 80;
    rows.push(row('الإنفاق التقديري', lo.toLocaleString('en-US') + ' – ' + hi.toLocaleString('en-US') + ' ر.س/شهر',
      'تقديري — من عدد الإعلانات النشطة ومدتها، مش مقاس · المعادلة: ' + m.active_ads + ' إعلان × ١٤–٣٠ يوم × ٢٠–٨٠ ر.س صرف يومي مفترض · مش داخل في السكور'));
  }

  if (!rows.length) return '';
  return '<section class="section"><h3>قياسات إضافية</h3><div class="panel"><div class="social-list">' + rows.join('') + '</div>' +
    '<p class="note">من ملف القياس بتاريخ ' + esc(e.measured_at || '') + ' · المقاس معاه مصدره، والتقديري مكتوب عليه تقديري، واللي مصدره مش عام مكتوب «مش متاح» بدل ما يتحسب صفر.</p></div></section>';
}

function planFor(lead) {
  if (!state.plans || !state.plans.stores) return null;
  return state.plans.stores[lead.id] || state.plans.stores[lead.website] ||
    state.plans.stores[(lead.website || '').replace(/\/$/, '')] || null;
}

function planHtml(lead) {
  const plan = planFor(lead);
  const meta = (state.plans && state.plans.meta) || {};
  if (!plan) {
    return '<section class="section"><h3>خطة ٣ شهور</h3><div class="panel">' +
      '<p class="bd-note">مفيش خطة لهذا المتجر في آخر ملف خطط' + (meta.generated_for ? ' (الملف بتاريخ ' + esc(meta.generated_for) + ')' : '') + '. مش مكتوب هنا أي كلام بالنيابة عنه.</p></div></section>';
  }
  const today = meta.generated_for || '';
  const newToday = plan.items.filter(i => i.first_seen === today).length;
  const phases = (meta.phases || []).map(ph => {
    const items = plan.items.filter(i => i.phase === ph.key);
    if (!items.length) return '';
    const rows = items.map(i =>
      '<li class="plan-item' + (i.urgent ? ' urgent' : '') + '">' +
        '<b>' + esc(i.title || i.item_key) + '</b>' +
        (i.urgent ? ' <span class="plan-chip urgent">مستعجل</span>' : '') +
        (i.status ? ' <span class="plan-chip">' + esc(i.status) + '</span>' : '') +
        '<div class="plan-why">' + esc(i.why || '') + '</div>' +
        (i.what ? '<div class="plan-what">إيه اللي يتعمل: ' + esc(i.what) + '</div>' : '') +
        (i.deadline ? '<div class="plan-when">ميعاد: ' + esc(i.deadline) + (i.deadline_anchor ? ' · ' + esc(i.deadline_anchor) : '') + '</div>' : '') +
      '</li>').join('');
    return '<div class="plan-phase"><div class="plan-phase-head"><span class="plan-dot" style="background:' +
      (PLAN_PHASE_COLORS[ph.key] || '#334155') + '"></span>' + esc(ph.name) +
      ' <span class="plan-dates">' + esc(ph.start) + ' → ' + esc(ph.end) + '</span></div><ul class="plan-list">' + rows + '</ul></div>';
  }).join('');
  return '<section class="section"><h3>خطة ٣ شهور' +
      (newToday ? ' <span class="plan-chip new">اتغير النهارى: ' + newToday + '</span>' : '') +
      '</h3><div class="panel">' +
      '<p class="note">من ' + esc(meta.generated_for || '') + ' لحد ' + esc(meta.window_end || '') +
      ' · مراحل محسوبة من تواريخ المواسم، مش شهور تقويم · ' + esc(String(plan.items.length)) + ' بند لهذا المتجر من ' +
      esc(String(meta.items || '')) + ' بند في الملف كله.</p>' +
      phases +
      (plan.closed && plan.closed.length ? '<p class="note">بنود اتقفلت: ' + esc(String(plan.closed.length)) + '</p>' : '') +
      '</div></section>';
}

function digitsOf(v) {
  const d = String(v || '').replace(/[^0-9]/g, '');
  if (!d) return '';
  if (d.startsWith('00')) return d.slice(2);
  if (d.startsWith('966')) return d;
  if (d.startsWith('0')) return '966' + d.slice(1);
  return d;
}

function sharedNumberCount(num) {
  if (!num) return 0;
  return (state.leads || []).filter(l => digitsOf(l.whatsapp) === num).length;
}

function identityHtml(lead) {
  const site = (lead.website || '').trim();
  const num = digitsOf(lead.whatsapp);
  const shared = sharedNumberCount(num);
  const siteHost = site ? site.replace(/^https?:\/\//, '').replace(/\/$/, '') : '';
  const rows = [];
  if (site) {
    rows.push('<div class="id-row"><span class="id-label">الموقع</span>' +
      '<a class="id-link" href="' + esc(site) + '" target="_blank" rel="noopener">' + esc(siteHost) + '</a>' +
      '</div>');
  } else {
    rows.push('<div class="id-row"><span class="id-label">الموقع</span><span class="soc-state">مش متاح</span></div>');
  }
  if (num) {
    const suspect = shared > 1;
    const okPhone = saudiMobileOk(lead.whatsapp) && !suspect;
    rows.push('<div class="id-row"><span class="id-label">واتساب</span>' +
      (okPhone
        ? '<a class="id-link" href="https://wa.me/' + esc(normSaudiPhone(lead.whatsapp)) + '" target="_blank" rel="noopener" dir="ltr">+' + esc(normSaudiPhone(lead.whatsapp)) + '</a>'
        : '<span class="soc-state" dir="ltr">' + esc(lead.whatsapp) + '</span><span class="plan-chip urgent">رقم مش متحقق</span>' +
          (suspect ? '<span class="id-note">الرقم ده متكرر على ' + shared + ' متاجر — شكله قيمة قالب مش رقم المتجر.</span>' : '')) +
      '</div>');
  } else {
    rows.push('<div class="id-row"><span class="id-label">واتساب</span><span class="soc-state">مفيش رقم منشور</span></div>');
  }
  rows.push(googleRow(lead.ads));
  return '<section class="section"><div class="panel id-panel">' + rows.join('') + '</div></section>';
}

function isUnmeasured(v) {
  if (v == null) return true;
  const s = String(v).trim();
  return s === '' || s === 'غير متاح' || s === 'غير محدد' || s === 'مفيش بيانات' || s === '—';
}

function signalCell(label, value) {
  if (isUnmeasured(value)) {
    return '<div class="signal is-unmeasured"><span>' + esc(label) + '</span>' +
      '<b class="unconfirmed">يحتاج تأكيد</b></div>';
  }
  return '<div class="signal"><span>' + esc(label) + '</span><b>' + esc(value) + '</b></div>';
}

function coverage(l) {
  const total = Number(l.weight_total || 0);
  const conf = Number(l.weight_confirmed || 0);
  if (!total) return 0;
  return Math.round((conf / total) * 100);
}

function leadScore(l) {
  if (l.score_confirmed != null) return l.score_confirmed;
  return l.score ?? 0;
}

function toast(text) {
  el.toast.textContent = text;
  el.toast.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.toast.hidden = true; }, 2200);
}

function daysSince(iso) {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  return Math.floor(ms / 86400000);
}

/* ---------------- auth ---------------- */

const sleep = ms => new Promise(r => setTimeout(r, ms));

function authMsg(text, isError) {
  el.authMsg.textContent = text;
  el.authMsg.hidden = !text;
  el.authMsg.classList.toggle('err', !!isError);
}

function showBoot(msg) {
  el.bootView.hidden = false;
  el.authView.hidden = true;
  el.appView.hidden = true;
  el.sheet.hidden = true;
  el.bootMsg.textContent = msg || 'بيفتح...';
  el.retryBtn.hidden = true;
  el.bootDetail.textContent = '';
}

function showBootError(detail) {
  el.bootView.hidden = false;
  el.authView.hidden = true;
  el.appView.hidden = true;
  el.bootMsg.textContent = 'مش قادر أحمّل حسابك';
  el.bootDetail.textContent = detail || '';
  el.retryBtn.hidden = false;
}

function showLogin() {
  el.bootView.hidden = true;
  el.authView.hidden = false;
  el.appView.hidden = true;
  el.sheet.hidden = true;
}

el.retryBtn.addEventListener('click', () => boot());

function tokenIsStale(session) {
  if (!session || !session.access_token) return true;
  if (!session.expires_at) return false;
  return session.expires_at * 1000 < Date.now() + 60 * 1000;
}

async function freshSession(session) {
  if (!tokenIsStale(session)) return session;
  const { data, error } = await db.auth.refreshSession();
  if (!error && data && data.session) return data.session;
  return session;
}

async function fetchProfile(userId) {
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await db
      .from('profiles')
      .select('id, email, full_name, role, active')
      .eq('id', userId)
      .maybeSingle();
    if (!error && data) return { profile: data, error: null };
    lastError = error;
    if (error && /jwt|token|401|expired/i.test(error.message)) await db.auth.refreshSession();
    await sleep(600 * (attempt + 1));
  }
  return { profile: null, error: lastError };
}

async function boot() {
  showBoot();
  try {
    const { data } = await db.auth.getSession();
    if (!data.session) return showLogin();
    const session = await freshSession(data.session);
    if (!session) return showLogin();
    return start(session);
  } catch (e) {
    return showBootError(e && e.message ? e.message : '');
  }
}

async function start(session) {
  showBoot('بجيب حسابك...');
  const { profile, error } = await fetchProfile(session.user.id);

  if (!profile) {
    if (error) return showBootError(error.message || '');
    showBoot();
    el.bootMsg.textContent = 'مفيش صلاحية على الحساب ده. كلّم المدير يضيفك للفريق.';
    el.retryBtn.hidden = false;
    return;
  }
  if (profile.active === false) {
    showBoot();
    el.bootMsg.textContent = 'حسابك موقوف. كلّم المدير.';
    el.retryBtn.hidden = false;
    return;
  }

  state.profile = profile;
  el.bootView.hidden = true;
  el.authView.hidden = true;
  el.appView.hidden = false;

  el.whoName.textContent = profile.full_name || profile.email;
  el.whoRole.textContent = profile.role === 'manager' ? 'مدير' : 'سيلز';
  el.whoRole.className = 'who-role ' + (profile.role === 'manager' ? 'manager' : 'rep');
  el.teamTab.hidden = !isManager();
  el.sub.textContent = isManager() ? 'كل الليدز' : 'الليدز بتاعتك';

  buildStatusFilter();
  await loadAll();
}

el.loginForm.addEventListener('submit', async e => {
  e.preventDefault();
  authMsg('');
  el.loginBtn.disabled = true;
  el.loginBtn.textContent = 'بيتحقق...';
  const { data, error } = await db.auth.signInWithPassword({
    email: el.email.value.trim(),
    password: el.password.value
  });
  el.loginBtn.disabled = false;
  el.loginBtn.textContent = 'دخول';
  if (error) return authMsg(loginErrorText(error), true);
  el.password.value = '';
  start(data.session);
});

function loginErrorText(error) {
  const m = (error.message || '').toLowerCase();
  if (m.includes('invalid login')) return 'الإيميل أو الباسورد غلط.';
  if (m.includes('email not confirmed')) return 'الحساب لسه مش متأكد. افتح لينك الدعوة في الإيميل الأول.';
  if (m.includes('rate limit') || m.includes('too many')) return 'محاولات كتير. استنى شوية وجرب تاني.';
  return 'مش قادر أسجل الدخول: ' + (error.message || 'خطأ غير معروف');
}

db.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT' || !session) showLogin();
});

el.whoBtn.addEventListener('click', async () => {
  if (confirm('تسجيل خروج؟')) await db.auth.signOut();
});

/* ---------------- data ---------------- */

async function loadEngine() {
  if (state.engine) return;
  try {
    const [ra, rb] = await Promise.all([fetch('leads-a.json?v=20261216m'), fetch('leads-b.json?v=20261216m')]);
    const parts = [];
    if (ra.ok) parts.push(await ra.json());
    if (rb.ok) parts.push(await rb.json());
    const idx = {};
    parts.forEach(p => (p.leads || []).forEach(r => { if (r && r.url) idx[r.url] = r; }));
    state.engine = { meta: (parts[0] && parts[0].meta) || {}, idx };
  } catch (e) { /* blocks stay absent and say so */ }
}

async function loadPlans() {
  if (state.plans) return;
  try {
    const [{ data: plans }, { data: items }] = await Promise.all([
      db.from('plans').select('store_id, run_date, fingerprint, phases, meta'),
      db.from('plan_items').select('store_id, item_key, phase, title, why, what, deadline, deadline_anchor, urgent, status, first_seen, last_changed')
    ]);
    if (plans && plans.length) {
      const latest = plans.reduce((a, p) => (!a || p.run_date > a.run_date ? p : a), null);
      const merged = { meta: latest.meta || {}, stores: {} };
      plans.forEach(p => { merged.stores[p.store_id] = { store_id: p.store_id, fingerprint: p.fingerprint, items: [] }; });
      (items || []).forEach(it => {
        const row = merged.stores[it.store_id];
        if (row) row.items.push(it);
      });
      state.plans = merged;
      return;
    }
  } catch (e) { /* fall through to the static files */ }
  try {
    const files = ['plans-a.json', 'plans-b.json', 'plans-c.json', 'plans-d.json'];
    const res = await Promise.all(files.map(f => fetch(f + '?v=20261216v')));
    const parts = [];
    for (const r of res) { if (r.ok) parts.push(await r.json()); }
    if (!parts.length) return;
    const merged = { meta: parts[0].meta || {}, stores: {} };
    parts.forEach(p => Object.assign(merged.stores, p.stores || {}));
    state.plans = merged;
  } catch (e) { /* the card says the plan is absent rather than inventing one */ }
}

async function loadAll() {
  loadPlans();
  loadEngine();
  el.error.hidden = true;
  if (!state.leads.length) el.list.innerHTML = '<p class="loading-row">بجيب الليدز...</p>';

  const [{ data: leads, error: leadsErr }, { data: people }] = await Promise.all([
    db.from('leads_scored')
      .select('id, name, city, category, platform, whatsapp, website, score, score_confirmed, weight_confirmed, weight_total, ai_visibility, facts, signals, audit, draft_message, status, owner_id, last_touch_at, report_reviewed_at, report_reviewed_by, is_sample, excluded, excluded_reason, is_client, socials, ads, problems, n_problems, brand_search, ai_visibility_score, publish_status, assigned_at, rating, rating_count, rating_source, instagram_followers, instagram_display_name, instagram_last_post, city_evidence, ai_detail, gaps')
      .order('score_confirmed', { ascending: false })
      .limit(500),
    db.from('profiles').select('id, email, full_name, role')
  ]);

  if (leadsErr) {
    el.error.hidden = false;
    el.error.textContent = 'مش قادر أجيب الليدز: ' + leadsErr.message;
    el.list.innerHTML = '';
    return;
  }

  state.leads = (leads || []).slice().sort((a, b) => {
    const pa = a.n_problems == null ? -1 : a.n_problems, pb = b.n_problems == null ? -1 : b.n_problems;
    if (pb !== pa) return pb - pa;
    return (b.score_confirmed || 0) - (a.score_confirmed || 0);
  });
  state.people = people || [];

  if (isManager()) {
    const { data: invites } = await db.from('invites')
      .select('id, email, role, created_at, accepted_at')
      .order('created_at', { ascending: false })
      .limit(50);
    state.invites = invites || [];
  }

  buildFilters();
  renderFunnel();
  render();
  renderDash();
  renderTeam();
}

function uniq(arr) {
  const seen = new Set(), out = [];
  arr.forEach(v => { if (v && !seen.has(v)) { seen.add(v); out.push(v); } });
  return out.sort((a, b) => a.localeCompare(b, 'ar'));
}

function fillSelect(select, allLabel, values, keep) {
  const cur = keep ? select.value : 'all';
  select.innerHTML = '<option value="all">' + esc(allLabel) + '</option>' +
    values.map(v => '<option value="' + esc(v) + '">' + esc(v) + '</option>').join('');
  select.value = values.includes(cur) ? cur : 'all';
}

function buildFilters() {
  const cities = uniq(state.leads.map(l => l.city));
  if (state.leads.some(l => !l.city)) cities.push('غير محدد');
  fillSelect(el.city, 'كل المدن', cities, true);
  fillSelect(el.category, 'كل الفئات', uniq(state.leads.map(l => l.category)), true);
}

function buildStatusFilter() {
  fillSelect(el.status, 'كل الحالات', STATUS.map(s => s.label), true);
}

function activeLeads() {
  return state.leads.filter(l => l.publish_status === 'published' && (state.showExcluded ? true : !l.excluded));
}

function renderFunnel() {
  const nt = NICHE_TABLES[state.niche];
  if (nt) {
    const rows = state['niche_' + nt.table] || [];
    const total = rows.length;
    const held = rows.filter(d => d.msg_status !== 'ready').length;
    el.funnel.innerHTML = STATUS.map(s =>
      '<div class="funnel-cell" data-status="' + s.key + '"><b>' + (s.key === 'new' ? total : 0) + '</b><span>' + s.label + '</span></div>'
    ).join('') +
      '<div class="funnel-cell"><b>' + held + '</b><span>محتاج قياس</span></div>' +
      '<div class="funnel-cell toggle" data-excluded="1"><b>0</b><span>مستبعد</span></div>';
    return;
  }
  const pool = activeLeads();
  const counts = {};
  STATUS.forEach(s => counts[s.key] = 0);
  pool.forEach(l => { counts[l.status] = (counts[l.status] || 0) + 1; });

  el.funnel.innerHTML = STATUS.map(s =>
    '<div class="funnel-cell' + (state.status === s.label ? ' on' : '') + '" data-status="' + s.key + '">' +
      '<b>' + counts[s.key] + '</b><span>' + s.label + '</span></div>'
  ).join('') +
    '<div class="funnel-cell"><b>' + state.leads.filter(l => l.publish_status !== 'published').length + '</b><span>محتاج قياس</span></div>' +
    (isManager()
      ? '<div class="funnel-cell toggle' + (state.showExcluded ? ' on' : '') + '" data-excluded="1">' +
        '<b>' + state.leads.filter(l => l.excluded).length + '</b><span>مستبعد</span></div>'
      : '');
}

el.funnel.addEventListener('click', e => {
  const ex = e.target.closest('[data-excluded]');
  if (ex) {
    state.showExcluded = !state.showExcluded;
    renderFunnel();
    render();
    return;
  }
  const cell = e.target.closest('.funnel-cell');
  if (!cell) return;
  const label = STATUS_LABEL[cell.getAttribute('data-status')];
  state.status = state.status === label ? 'all' : label;
  el.status.value = state.status;
  renderFunnel();
  render();
});

/* ---------------- tabs ---------------- */

el.tabs.addEventListener('click', e => {
  const btn = e.target.closest('button[data-view]');
  if (!btn) return;
  setView(btn.getAttribute('data-view'));
});

function setView(view) {
  state.view = view;
  Array.from(el.tabs.querySelectorAll('button')).forEach(b => {
    b.classList.toggle('on', b.getAttribute('data-view') === view);
  });
  el.viewLeads.hidden = view !== 'leads';
  el.viewDash.hidden = view !== 'dash';
  el.viewTeam.hidden = view !== 'team';
  el.leadsBar.hidden = view !== 'leads';
}

/* ---------------- leads list ---------------- */

function visibleLeads() {
  const q = state.q.trim();
  return activeLeads().filter(l => {
    if (state.city !== 'all') {
      if (state.city === 'غير محدد') { if (l.city) return false; }
      else if (l.city !== state.city) return false;
    }
    if (state.category !== 'all' && l.category !== state.category) return false;
    if (state.status !== 'all' && STATUS_LABEL[l.status] !== state.status) return false;
    if (q && String(l.name).indexOf(q) === -1) return false;
    return true;
  });
}

function aiHeadline(leads) {
  const engines = {}; const named = []; const missing = [];
  let counted = 0; let date = ''; let gb = '';
  leads.forEach(l => {
    const d = l.ai_detail;
    if (!d || !Array.isArray(d.engines) || !d.engines.length) return;
    counted++;
    if (d.measured_on) date = d.measured_on;
    if (!gb && d.gemini_basis) gb = d.gemini_basis;
    let hit = 0;
    d.engines.forEach(e => {
      const k = e.engine || '';
      engines[k] = (engines[k] || 0) + (e.appeared_in || 0);
      hit += (e.appeared_in || 0);
    });
    if (hit) named.push(l.name);
  });
  if (!counted) return '';
  const per = Object.keys(engines).map(k => esc(k) + ' ' + engines[k]).join(' · ');
  return '<div class="ai-head" style="margin:0 0 10px;padding:10px 12px;border-radius:10px;' +
    'background:#0f172a;color:#e2e8f0;font-size:13px;line-height:1.7">' +
    '<b>الظهور في AI</b> · ' + counted + ' متجر متقاس (' + per + ')' +
    ' · ' + (named.length ? 'اتذكروا في إجابة: ' + named.map(esc).join('، ') : 'ولا متجر منهم اتذكر') +
    (gb ? ' · Gemini: ' + esc(gb) : '') +
    (date ? ' · ' + esc(date) : '') + '</div>';
}


/* ---------------- نيتش التمور ---------------- */

async function loadDates() {
  if (state.datesLoaded) return;
  const { data, error } = await db.from('dates_leads')
    .select('lead_id, store_name, priority, score, call_by, phone, phone_checked, url, niche, hook, products_count, msg_status, note, draft_message, message_plain, wa_link_short, ads, extra')
    .order('score', { ascending: false })
    .limit(200);
  if (error) { el.error.hidden = false; el.error.textContent = 'مش قادر أجيب ليدز التمور: ' + error.message; return; }
  const order = { A: 0, B: 1, C: 2, D: 3 };
  state.dates = (data || []).slice().sort((a, b) =>
    (order[a.priority] ?? 9) - (order[b.priority] ?? 9) || (b.score || 0) - (a.score || 0));
  state.datesLoaded = true;
}

/* ---------------- كارت ليد مشترك: العناية الشخصية + التمور ---------------- */

const NICHE_SEASON = {
  'عسل': 'رمضان وشتاء العسل · الطلب يذرو في رمضان والهدايا',
  'حلويات': 'رمضان والعشر الأواخر · عيد الفطر ٩ مارس'
};

const SEASON_CARE = 'الموسم: رمضان ٨ فبراير → يوم التأسيس ٢٢ فبراير ٢٠٢٧ · سوق العناية الشخصية ٨.٠٣ مليار دولار في ٢٠٢٦ (Mordor Intelligence)';

function priorityOf(score) {
  const n = Number(score) || 0;
  return n >= 90 ? 'A' : n >= 80 ? 'B' : n >= 65 ? 'C' : 'D';
}

function platformLabel(v, url) {
  const t = String(v || '') + ' ' + String(url || '');
  if (/zid|زد/i.test(t)) return 'زد';
  if (/salla|سلة/i.test(t)) return 'سلة';
  return '';
}

function normSaudiPhone(raw) {
  const dig = digitsOnly(raw);
  if (!dig) return '';
  let intl = dig;
  if (intl.indexOf('00966') === 0) intl = intl.slice(2);
  else if (intl.indexOf('00') === 0) intl = intl.slice(2);
  if (/^05[0-9]{8}$/.test(intl)) intl = '966' + intl.slice(1);
  else if (/^5[0-9]{8}$/.test(intl)) intl = '966' + intl;
  return intl;
}

function saudiMobileOk(raw) {
  return /^9665[0-9]{8}$/.test(normSaudiPhone(raw));
}

function gads(obj) {
  return (obj && obj.google) ? obj.google : null;
}

function googleLine(items) {
  let live = 0, ads = 0, zero = 0, un = 0;
  items.forEach(it => {
    const g = gads(it.ads);
    if (!g) { un++; return; }
    if (g.status === 'measured') { live++; ads += (Number(g.ads) || 0); }
    else if (g.status === 'confirmed_zero') zero++;
    else un++;
  });
  if (!items.length) return '';
  return '<div class="ai-head" style="margin:0 0 10px;padding:10px 12px;border-radius:10px;background:#eef6ff;color:#0b3d66;font-size:13px;line-height:1.7">' +
    '<b>إعلانات جوجل</b> · ' + live + ' عندهم إعلانات شغالة (' + ads + ' إعلان) · ' + zero + ' صفر مؤكد · ' + un + ' مش متاح' +
    '</div>';
}

function googleRow(obj) {
  const g = gads(obj);
  if (!g) return '<div class="id-row"><span class="id-label">إعلانات جوجل</span><span class="soc-state">مش مقيس</span></div>';
  let val;
  if (g.status === 'measured') val = '<b>' + esc(g.ads) + '</b> إعلان شغال';
  else if (g.status === 'confirmed_zero') val = 'مفيش إعلانات جوجل على الدومين (صفر مؤكد)';
  else val = 'مش متاح' + (g.note ? ' — ' + esc(g.note) : '');
  return '<div class="id-row"><span class="id-label">إعلانات جوجل</span><span class="soc-state">' + val + '</span>' +
    (g.source ? '<a class="id-note" href="' + esc(g.source) + '" target="_blank" rel="noopener">المصدر</a>' : '') +
    (g.measured_at ? '<span class="id-note">' + esc(g.measured_at) + '</span>' : '') +
    '</div>';
}

function phoneLine(cards) {
  let ok = 0, bad = 0;
  cards.forEach(c => { if (c.phoneOk) ok++; else bad++; });
  return '<div class="ai-head" style="margin:0 0 10px;padding:10px 12px;border-radius:10px;background:#fff7ed;color:#7c2d12;font-size:13px;line-height:1.7">' +
    '<b>فحص الأرقام</b> · ' + ok + ' رقم متحقق · ' + bad + ' مش متحقق (بعد ٩٦٦ لازم ٩ أرقام تبدأ بـ٥)' +
    '</div>';
}

function waHref(phone, msg) {
  const num = digitsOnly(phone);
  if (!num) return '';
  const txt = String(msg || '').trim();
  if (txt && encodeURIComponent(txt).length <= 3000) return 'https://wa.me/' + num + '?text=' + encodeURIComponent(txt);
  return 'https://wa.me/' + num;
}

function normCare(l) {
  const a = l.audit || {};
  const score = leadScore(l);
  const angle = a.summary || (l.problems && l.problems[0]) || '';
  const measuredOn = (l.ai_detail && l.ai_detail.measured_on) || '';
  const num = digitsOnly(l.whatsapp);
  const shared = num ? sharedNumberCount(num) : 0;
  const okPhone = saudiMobileOk(l.whatsapp) && shared < 2;
  return {
    key: l.id,
    name: l.name,
    score: score,
    priority: priorityOf(score),
    niche: l.category || 'العناية الشخصية',
    city: cityLabel(l.city),
    platform: platformLabel(l.platform, l.website),
    season: SEASON_CARE,
    angle: angle,
    angleDate: (angle.indexOf('قياس') >= 0) ? '' : measuredOn,
    msg: l.draft_message || '',
    ready: !!(l.draft_message && l.draft_message.trim()),
    phone: l.whatsapp || '',
    phoneIntl: okPhone ? normSaudiPhone(l.whatsapp) : '',
    phoneOk: okPhone,
    phoneNote: !num ? 'مفيش رقم منشور' : (shared > 1 ? 'مكرر على ' + shared + ' متاجر — غير مؤكد' : (okPhone ? 'متحقق' : 'رقم مش متحقق')),
    wa: okPhone ? waHref(normSaudiPhone(l.whatsapp), l.draft_message) : '',
    url: l.website || '',
    tags: (l.is_sample ? 'نموذج' : '') + (l.excluded ? ' مستبعد' : ''),
    detail: true
  };
}

function normDates(d) {
  const msg = d.draft_message || d.message_plain || '';
  return {
    key: d.lead_id,
    name: d.store_name,
    score: d.score,
    priority: d.priority || priorityOf(d.score),
    niche: d.niche || 'التمور',
    products: NICHE_SEASON[d.niche] ? '' : (d.niche || ''),
    city: d.city || '',
    callBy: d.call_by || '',
    platform: platformLabel('', d.url),
    season: 'الموسم: ' + (NICHE_SEASON[d.niche] || 'موسم التمور') + ' · آخر يوم للمكالمة: ' + (d.call_by || '—'),
    angle: d.hook || '',
    angleDate: '',
    msg: msg,
    ready: d.msg_status === 'ready' && !!msg,
    phone: d.phone || '',
    phoneIntl: saudiMobileOk(d.phone) ? normSaudiPhone(d.phone) : '',
    phoneOk: saudiMobileOk(d.phone),
    phoneNote: !d.phone ? 'مفيش رقم' : (saudiMobileOk(d.phone) ? (d.phone_checked || 'متحقق') : 'رقم مش متحقق'),
    wa: (saudiMobileOk(d.phone) && !!msg) ? waHref(normSaudiPhone(d.phone), msg) : '',
    url: d.url || '',
    pageTitle: (d.extra && d.extra['العنوان كما في الصفحة']) || '',
    note: d.note || '',
    tags: '',
    detail: false
  };
}

function sharedCard(c) {
  const meta = [c.niche, c.city, c.platform].filter(Boolean).join(' · ');
  return '<article class="lead card2" data-key="' + esc(c.key) + '">' +
    '<div class="c2-head">' +
      '<span class="score ' + scoreClass(c.score) + '">' + esc(c.score == null ? '—' : c.score) + '</span>' +
      '<b class="c2-name">' + esc(c.name) + '</b>' +
      '<span class="coverage-pill">أولوية ' + esc(c.priority) + '</span>' +
      '<span class="coverage-pill' + (c.ready ? '' : ' thin') + '">' + (c.ready ? 'رسالة جاهزة' : 'مش متسند') + '</span>' +
      (c.tags ? '<span class="thin-note">' + esc(c.tags) + '</span>' : '') +
    '</div>' +
    (meta ? '<p class="thin-note c2-meta">' + esc(meta) + '</p>' : '') +
    '<p class="thin-note c2-season">' + esc(c.season) + '</p>' +
    (c.angle ? '<p class="c2-angle"><b>الزاوية:</b> ' + esc(c.angle) +
      (c.angleDate ? ' <span class="coverage-pill thin">قياس ' + esc(c.angleDate) + '</span>' : '') + '</p>' : '') +
    (c.msg ? '<pre class="c2-msg" dir="rtl">' + esc(c.msg) + '</pre>' : '') +
    '<div class="c2-actions">' +
      (c.msg ? '<button class="btn small" type="button" data-copy="' + esc(c.key) + '">نسخ الرسالة</button>' : '') +
      (c.phoneOk ? '<span class="coverage-pill" dir="ltr">+' + esc(c.phoneIntl) + '</span>'
        : (c.phone ? '<span class="coverage-pill thin" dir="ltr">' + esc(c.phone) + '</span>' : '')) +
      '<span class="thin-note">الرقم متأكد؟ ' + esc(c.phoneNote) + '</span>' +
      (c.wa ? '<a class="btn primary small" href="' + esc(c.wa) + '" target="_blank" rel="noopener">افتح واتساب بالرسالة</a>' : '') +
      (c.url ? '<a class="thin-note" href="' + esc(c.url) + '" target="_blank" rel="noopener">المتجر</a>' : '') +
      (c.detail ? '<button class="btn small" type="button" data-id="' + esc(c.key) + '">تفاصيل</button>' : '') +
    '</div>' +
    '<div class="c2-log">' +
      '<div class="c2-log-t">سجل الليد</div>' +
      '<div class="tl" data-key="' + esc(c.key) + '"><p class="muted">' +
        (c.detail ? 'بيتحمّل...' : 'مفيش سجل حركة لليد ده لسه.') + '</p></div>' +
    '</div>' +
  '</article>';
}

async function fillTimelines(leads) {
  const ids = leads.map(l => l.id);
  if (!ids.length) return;
  const { data } = await db.from('activities')
    .select('store_id, actor_id, kind, body, from_status, to_status, created_at')
    .in('store_id', ids)
    .order('created_at', { ascending: false })
    .limit(500);
  const by = {};
  (data || []).forEach(a => { (by[a.store_id] = by[a.store_id] || []).push(a); });
  ids.forEach(id => {
    const box = el.list.querySelector('.tl[data-key="' + id + '"]');
    if (!box) return;
    const rows = by[id] || [];
    box.innerHTML = rows.length
      ? rows.slice(0, 3).map(a =>
          '<div class="act-row"><span class="act-who">' + esc(ownerName(a.actor_id)) + '</span>' +
          '<span class="act-what">' + esc(activityText(a)) + '</span>' +
          '<span class="act-when">' + esc(new Date(a.created_at).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })) + '</span></div>'
        ).join('')
      : '<p class="muted">مفيش حركة على الليد ده لسه.</p>';
  });
}

function shortAngle(t) {
  return String(t || '').replace(/\(قياس[^)]*\)/g, '').replace(/\s+/g, ' ').trim();
}

function shortDate(v) {
  if (!v) return '';
  const d = new Date(String(v).slice(0, 10) + 'T00:00:00');
  if (isNaN(d.getTime())) return String(v);
  return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' });
}

function hookFromMsg(msg) {
  const m = String(msg || '').match(/(?:انتباهكم|وقفتكم):\s*([^.]*)\./);
  return m ? m[1].replace(/\s+/g, ' ').trim() : '';
}

function dateRow(c) {
  const meta = [c.niche, c.city, c.platform].filter(Boolean).join(' · ');
  const hook = hookFromMsg(c.msg) || shortAngle(c.angle);
  const summary = hook + (c.callBy ? ' + آخر يوم للمكالمة ' + shortDate(c.callBy) : '');
  return '<button class="lead" type="button" data-id="' + esc(c.key) + '" data-niche="dates">' +
    '<span class="score ' + scoreClass(c.score) + '">' + esc(c.score == null ? '—' : c.score) + '</span>' +
    '<span class="lead-main">' +
      '<span class="lead-name">' + esc(c.name) + '</span>' +
      '<span class="lead-meta">' + esc(meta) +
        '<span class="status-pill st-new">جديد</span>' +
        '<span class="coverage-pill' + (c.ready ? '' : ' thin') + '">' + (c.ready ? 'رسالة جاهزة' : 'محتاج قياس') + '</span>' +
        '<span class="coverage-pill">أولوية ' + esc(c.priority) + '</span>' +
        (c.phoneOk ? '' : (c.phone ? '<span class="coverage-pill thin">رقم مش متحقق</span>' : '')) +
      '</span>' +
      (summary ? '<span class="lead-why">' + esc(summary) + '</span>' : '') +
    '</span>' +
    '<span class="chev" aria-hidden="true">' +
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>' +
    '</span>' +
  '</button>';
}

function dateSheetHtml(d, c) {
  const meta = [c.niche, c.city, c.platform].filter(Boolean).join(' · ');
  return '<section class="section"><div class="panel">' +
      '<div class="c2-head">' +
        '<span class="score ' + scoreClass(c.score) + '">' + esc(c.score == null ? '—' : c.score) + '</span>' +
        '<b class="c2-name">' + esc(c.name) + '</b>' +
        '<span class="coverage-pill">أولوية ' + esc(c.priority) + '</span>' +
        '<span class="coverage-pill' + (c.ready ? '' : ' thin') + '">' + (c.ready ? 'رسالة جاهزة' : 'مش متسند') + '</span>' +
      '</div>' +
      (meta ? '<p class="thin-note" style="margin:6px 0 0">' + esc(meta) + '</p>' : '') +
      (c.products ? '<p class="thin-note" style="margin:2px 0 0">الأصناف: ' + esc(c.products) + '</p>' : '') +
      '<p class="thin-note" style="margin:2px 0 0">' + esc(c.season) + '</p>' +
      (c.angle ? '<p style="margin:8px 0 0;line-height:1.75"><b>الزاوية:</b> ' + esc(c.angle) + '</p>' : '') +
    '</div></section>' +
    (c.msg ? '<section class="section"><div class="panel"><pre class="c2-msg" dir="rtl">' + esc(c.msg) + '</pre>' +
      '<button class="btn primary wide" type="button" data-copy="' + esc(c.key) + '">نسخ الرسالة</button></div></section>' : '') +
    '<section class="section"><div class="panel">' +
      '<div class="id-row"><span class="id-label">الموقع</span>' +
        (c.url ? '<a class="id-link" href="' + esc(c.url) + '" target="_blank" rel="noopener">' + esc(String(c.url).replace(/^https?:\/\//, '').replace(/\/$/, '')) + '</a>' : '<span class="soc-state">مش متاح</span>') +
      '</div>' +
      '<div class="id-row"><span class="id-label">واتساب</span>' +
        (c.phoneOk
          ? '<a class="id-link" href="https://wa.me/' + esc(c.phoneIntl) + '" target="_blank" rel="noopener" dir="ltr">+' + esc(c.phoneIntl) + '</a>'
          : (c.phone ? '<span class="soc-state" dir="ltr">' + esc(c.phone) + '</span><span class="plan-chip urgent">رقم مش متحقق</span>' : '<span class="soc-state">مفيش رقم منشور</span>')) +
      '</div>' +
      googleRow(d.ads) +
      (c.wa ? '<a class="btn primary wide" style="margin-top:10px" href="' + esc(c.wa) + '" target="_blank" rel="noopener">افتح واتساب بالرسالة</a>'
        : '<p class="thin-note" style="margin:10px 0 0">مفيش رسالة — محتاج قياس. مش هينفع يتبعت واتساب قبل ما القياس يوصل.</p>') +
      (c.pageTitle ? '<p class="thin-note" style="margin:6px 0 0">العنوان على الصفحة: ' + esc(c.pageTitle) + '</p>' : '') +
    '</div></section>' +
    '<section class="section"><h3>سجل الليد</h3><div class="panel"><p class="muted">مفيش سجل حركة لليد ده لسه.</p></div></section>';
}

function openDate(id) {
  const nt = NICHE_TABLES[state.niche];
  const pool = nt ? (state['niche_' + nt.table] || []) : (state.dates || []);
  const d = pool.find(x => x.lead_id === id);
  if (!d) return;
  const c = normDates(d);
  currentLeadId = null;
  el.sheetBody.innerHTML = dateSheetHtml(d, c);
  el.sheet.hidden = false;
  document.body.classList.add('locked');
  el.sheet.scrollTop = 0;
  const cp = el.sheetBody.querySelector('[data-copy]');
  if (cp) cp.addEventListener('click', () => copyText(c.msg || '', cp));
}

const DATE_PROBLEMS = [
  { key: 'مفيش إعلانات جوجل', re: /إعلان لجوجل|إعلانات جوجل/ },
  { key: 'أداة تتبع (بيكسل)', re: /أداة تتبع|بيكسل|pixel/i },
  { key: 'تيك توك', re: /تيك توك/ },
  { key: 'انستقرام', re: /انستقرام|إنستقرام/ },
  { key: 'تقسيط', re: /تقسيط|تابي|تمارا/ },
  { key: 'كتالوج', re: /كتالوج/ },
  { key: 'ظهور في البحث', re: /البحث|نتائج البحث/ }
];

const NICHE_FACTS = {
  dates: [
    'الهيئة العامة للإحصاء (٢٤ نوفمبر ٢٠٢٦): إنتاج التمور تعدّى ٢ مليون طن ٢٠٢٥ بنمو ٧٫٦٪ · ٣٧٩ مليون نخلة',
    'تقويم ١٤٤٨/٢٠٢٧: رمضان يبدأ ٨ فبراير · يوم التأسيس ٢٢ فبراير',
    'داتا ريبورتال الرقمي (بيانات أواخر ٢٠٢٥): سناب ٢٥٫٣ مليون مستخدم',
    'هيئة الاتصالات والفضاء والتقنية، تقرير إنترنت السعودية ٢٠٢٥: ٧٧٪ من مستخدمي الإنترنت يعدّون تيك توك من أكثر التطبيقات استخدامًا',
    'ستات كاونتر (نوفمبر ٢٠٢٦): جوجل ٩٦٫٣٪ من البحث في السعودية'
  ],
  honey: [
    'وزارة البيئة والمياه والزراعة (٢٠٢٦): إنتاج العسل الطبيعي في السعودية ٧٬٧٨٦ طن في السنة (مؤكد من وكالة الأنباء السعودية)',
    'أكثر من ١٠٬٠٠٠ نحال ونحّالة مرخّص يديرون أكثر من مليوني خلية (وزارة البيئة والمياه والزراعة) · تقدير أوسع: ٣٠٬٠٠٠ نحال (٢٠٢٥، الشرق الأوسط نقلاً عن واس)',
    'SallaData/ZidData (نوفمبر ٢٠٢٦): ٤٨٩ متجر فئة تمور وعسل على سلة مقابل ١٥٠ على زد',
    'تقويم ١٤٤٨/٢٠٢٧: رمضان يبدأ ٨ فبراير · يوم التأسيس ٢٢ فبراير'
  ],
  sweets: [
    'Euromonitor (٢٠٢٥): ٥١٫٩٪ من حجم سوق الشوكولاتة والحلويات في السعودية مستورد',
    'صحيفة الاقتصادية (٢٠٢٥): صادرات الشوكولاتة السعودية ٢٨٨ مليون ريال · ٥٥ مصنع حلويات (٢٠٢٦)',
    'صحيفة عكاظ: ذروة شراء الشوكولاتة والهدايا في العشر الأواخر من رمضان',
    'SallaData (نوفمبر ٢٠٢٦): ١٬٨٨٧ متجر أغذية وقهوة على سلة مقابل ٨٨٤ على زد',
    'تقويم ١٤٤٨/٢٠٢٧: رمضان يبدأ ٨ فبراير · يوم التأسيس ٢٢ فبراير'
  ]
};

function datesAnalytics(dates, nicheKey) {
  const n = dates.length;
  const ready = dates.filter(d => d.msg_status === 'ready').length;
  const held = dates.filter(d => d.msg_status !== 'ready');

  const prio = { A: 0, B: 0, C: 0, D: 0 };
  dates.forEach(d => { const k = String(d.priority || '').trim(); if (prio[k] != null) prio[k]++; });
  const prioTxt = ['A', 'B', 'C', 'D'].map(k => k + ' ' + prio[k]).join(' · ');

  const probs = DATE_PROBLEMS.map(p => {
    const c = dates.filter(d => { const h = hookFromMsg(d.draft_message); return h ? p.re.test(h) : false; }).length;
    return { key: p.key, n: c };
  }).filter(p => p.n > 0);
  const probTxt = probs.map(p => p.key + ' ' + p.n).join(' · ');

  const aiMeasured = dates.filter(d => d.ai_detail && Array.isArray(d.ai_detail.engines) && d.ai_detail.engines.length);
  const aiLine = aiMeasured.length
    ? '<b>الظهور في AI</b> · ' + aiMeasured.length + ' متجر متقاس'
    : '<b>الظهور في AI</b> · مش مقيس — القياس لسه ما اشتغلش. السبب: الـ' + n + ' ليد اتقاسوا على الظهور في البحث وأداة التتبع وكتالوج المنتجات، ومفيش أي محرك AI اتسأل عن النيتش ده لحد الآن. الرقم ده مش صفر — ده «مفيش قياس»، وأول ما القياس يوصل هيتحدث هنا لوحده.';

  const sources = NICHE_FACTS[nicheKey] || NICHE_FACTS.dates;

  return '<div class="ai-head" style="margin:0 0 10px;padding:10px 12px;border-radius:10px;background:#0f172a;color:#e2e8f0;font-size:13px;line-height:1.7">' +
      aiLine + '</div>' +
    '<div class="panel" style="margin:0 0 10px;padding:12px 14px;font-size:13px;line-height:1.9">' +
      '<div><b>الليدز</b> · ' + n + ' ليد · ' + ready + ' رسالة جاهزة · ' + held.length + ' محتاج قياس</div>' +
      '<div><b>الأولويات</b> · ' + prioTxt + '</div>' +
      '<div><b>المشاكل المقاسة</b> · ' + (probTxt || 'مفيش') + '</div>' +
      '<div><b>المصادر والتواريخ</b>' + sources.map(t => '<div class="thin-note" style="margin:2px 0 0">— ' + esc(t) + '</div>').join('') + '</div>' +
      (held.length
        ? '<div style="margin-top:6px"><b>محتاجة قياس (' + held.length + ')</b>' + held.map(d =>
            '<div class="thin-note" style="margin:2px 0 0">— ' + esc(d.store_name) + ': ' + esc(String(d.note || 'مفيش رسالة').replace(/^مفيش رسالة \s*\(/, '').replace(/\)$/, '')) + '</div>').join('') + '</div>'
        : '') +
    '</div>';
}

function renderDates() {
  const ready = state.dates.filter(d => d.msg_status === 'ready').length;
  el.sub.textContent = 'نيتش التمور · ' + state.dates.length + ' ليد · ' + ready + ' رسالة جاهزة';
  el.banner.hidden = true;
  if (!state.dates.length) {
    el.list.innerHTML = '<p class="loading-row">بجيب ليدز التمور...</p>';
    loadDates().then(renderDates);
    return;
  }
  el.empty.hidden = true;
  renderFunnel();
  const q = (state.q || '').trim();
  const pool = q ? state.dates.filter(d => String(d.store_name || '').indexOf(q) >= 0) : state.dates;
  const dcards = pool.map(d => normDates(d));
  el.list.innerHTML = datesAnalytics(state.dates) + googleLine(state.dates) + phoneLine(dcards) + dcards.map(dateRow).join('');
}

const NICHE_TABLES = {
  dates: { table: 'dates_leads', label: 'نيتش التمور' },
  honey: { table: 'honey_leads', label: 'نيتش العسل' },
  sweets: { table: 'sweets_leads', label: 'نيتش الحلويات' }
};

async function loadNicheTable(table) {
  const key = 'niche_' + table;
  if (state[key]) return;
  const { data, error } = await db.from(table)
    .select('lead_id, store_name, priority, score, call_by, phone, phone_checked, url, niche, hook, products_count, msg_status, note, draft_message, message_plain, wa_link_short, ads, extra')
    .order('score', { ascending: false })
    .limit(300);
  if (error) { el.error.hidden = false; el.error.textContent = 'مش قادر أجيب ليدز ' + table + ': ' + error.message; return; }
  const order = { A: 0, B: 1, C: 2, D: 3 };
  state[key] = (data || []).slice().sort((a, b) =>
    (order[a.priority] ?? 9) - (order[b.priority] ?? 9) || (b.score || 0) - (a.score || 0));
}

function renderNicheTable(table, label) {
  const key = 'niche_' + table;
  const rows = state[key];
  if (!rows) {
    el.list.innerHTML = '<p class="loading-row">بجيب ليدز ' + esc(label) + '...</p>';
    loadNicheTable(table).then(() => renderNicheTable(table, label));
    return;
  }
  const ready = rows.filter(d => d.msg_status === 'ready').length;
  el.sub.textContent = label + ' · ' + rows.length + ' ليد · ' + ready + ' رسالة جاهزة · ' + (rows.length - ready) + ' محتاج قياس';
  el.banner.hidden = true;
  el.empty.hidden = true;
  renderFunnel();
  const q = (state.q || '').trim();
  const pool = q ? rows.filter(d => String(d.store_name || '').indexOf(q) >= 0) : rows;
  const cards = pool.map(d => normDates(d));
  el.list.innerHTML = datesAnalytics(rows, state.niche) + googleLine(rows) + phoneLine(cards) + cards.map(dateRow).join('');
}

function render() {
  const nt = NICHE_TABLES[state.niche];
  if (nt) { renderNicheTable(nt.table, nt.label); return; }
  const leads = visibleLeads();
  const pub = state.leads.filter(l => l.publish_status === 'published').length;
  const stag = state.leads.length - pub;
  el.sub.textContent = (isManager() ? 'كل الليدز' : 'الليدز بتاعتك') + ' · ' + leads.length + ' منشور' +
    (stag ? ' · ' + stag + ' في الاستعداد (ناقصهم حقل لسه بيتقاس)' : '');

  const samples = leads.filter(l => l.is_sample).length;
  el.banner.hidden = !samples;
  if (samples) {
    el.banner.innerHTML = '<strong>بيانات تجريبية.</strong> ' + samples + ' ليد نماذج، مش متاجر حقيقية.';
  }

  if (!leads.length) {
    el.list.innerHTML = '';
    el.empty.hidden = false;
    return;
  }
  el.empty.hidden = true;

  el.list.innerHTML = googleLine(leads) + phoneLine(leads.map(l => ({ phoneOk: saudiMobileOk(l.whatsapp) && sharedNumberCount(digitsOnly(l.whatsapp)) < 2 }))) + aiHeadline(leads) + leads.map(l => {
    const why = (l.audit && l.audit.summary) ? l.audit.summary : '';
    const reviewed = !!l.report_reviewed_at;
    return '<button class="lead' + (l.excluded ? ' is-excluded' : '') + '" type="button" data-id="' + esc(l.id) + '">' +
      '<span class="score ' + scoreClass(leadScore(l)) + '">' + leadScore(l) + '</span>' +
      '<span class="lead-main">' +
        '<span class="lead-name">' + esc(l.name) +
          (l.is_sample ? '<span class="tag-sample">نموذج</span>' : '') +
          (l.excluded ? '<span class="tag-excluded">مستبعد</span>' : '') +
        '</span>' +
        '<span class="lead-meta">' + esc(cityLabel(l.city)) + ' · ' + esc(l.category || '') +
          '<span class="coverage-pill' + (coverage(l) < 100 ? ' thin' : '') + '">' + coverage(l) + '% متقاس</span>' +
          '<span class="status-pill st-' + esc(l.status) + '">' + esc(STATUS_LABEL[l.status] || l.status) + '</span>' +
          (reviewed ? '<span class="review-pill ok">معتمد</span>' : '') +
          (isManager() ? '<span class="owner-pill">' + esc(ownerName(l.owner_id)) + '</span>' : '') +
        '</span>' +
        (why ? '<span class="lead-why">' + esc(why) + '</span>' : '') +
      '</span>' +
      '<span class="chev" aria-hidden="true">' +
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>' +
      '</span>' +
    '</button>';
  }).join('');
}

el.list.addEventListener('click', e => {
  const cp = e.target.closest('[data-copy]');
  if (cp) {
    const k = cp.getAttribute('data-copy');
    const lead = (state.leads || []).find(x => x.id === k);
    const dt = (state.dates || []).find(x => x.lead_id === k);
    copyText(lead ? (lead.draft_message || '') : (dt ? (dt.draft_message || dt.message_plain || '') : ''), cp);
    return;
  }
  const btn = e.target.closest('[data-id]');
  if (btn) {
    if (btn.getAttribute('data-niche') === 'dates') openDate(btn.getAttribute('data-id'));
    else openLead(btn.getAttribute('data-id'));
  }
});

el.niche.addEventListener('change', () => {
  state.niche = el.niche.value;
  const isDates = state.niche === 'dates';
  [el.city, el.category, el.status].forEach(sel => { if (sel) { sel.disabled = isDates; } });
  renderFunnel();
  render();
});
el.city.addEventListener('change', () => { state.city = el.city.value; render(); });
el.category.addEventListener('change', () => { state.category = el.category.value; render(); });
el.status.addEventListener('change', () => { state.status = el.status.value; renderFunnel(); render(); });
el.search.addEventListener('input', () => { state.q = el.search.value; render(); });

/* ---------------- dashboard ---------------- */

function renderDash() {
  if (!isManager()) {
    el.viewDash.innerHTML = dashForRep();
    return;
  }
  const pool = activeLeads();
  const byOwner = new Map();
  pool.forEach(l => {
    const k = l.owner_id || 'none';
    if (!byOwner.has(k)) byOwner.set(k, {});
    const m = byOwner.get(k);
    m[l.status] = (m[l.status] || 0) + 1;
  });

  const rows = Array.from(byOwner.entries()).map(([id, counts]) => {
    const cells = STATUS.map(s => '<td>' + (counts[s.key] || 0) + '</td>').join('');
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    return '<tr><th>' + esc(ownerName(id === 'none' ? null : id)) + '</th>' + cells + '<td class="tot">' + total + '</td></tr>';
  }).join('');

  const needReview = pool.filter(l => !l.report_reviewed_at && ['contacted', 'replied', 'meeting'].includes(l.status));
  const dueFollow = pool.filter(l => {
    const d = daysSince(l.last_touch_at);
    return d != null && d >= 3 && ['contacted', 'replied', 'meeting'].includes(l.status);
  });
  const unassigned = pool.filter(l => !l.owner_id);

  el.viewDash.innerHTML =
    '<section class="section"><h3>الفانل حسب السيلز</h3><div class="panel table-wrap">' +
      '<table class="dash"><thead><tr><th></th>' + STATUS.map(s => '<th>' + s.label + '</th>').join('') + '<th>الإجمالي</th></tr></thead>' +
      '<tbody>' + (rows || '<tr><td colspan="8" class="muted">مفيش بيانات</td></tr>') + '</tbody></table>' +
    '</div></section>' +
    '<section class="section"><h3>مستني قرارك</h3><div class="panel">' +
      '<div class="wait-row"><b>' + needReview.length + '</b><span>تقرير مستني اعتماد قبل ما الرسالة تتبعت</span></div>' +
      '<div class="wait-row"><b>' + dueFollow.length + '</b><span>متابعة فات عليها 3 أيام أو أكتر</span></div>' +
      '<div class="wait-row"><b>' + unassigned.length + '</b><span>ليد من غير مسؤول</span></div>' +
      (needReview.length
        ? '<div class="wait-list">' + needReview.slice(0, 8).map(l =>
            '<button type="button" class="wait-item" data-id="' + esc(l.id) + '">' +
              esc(l.name) + ' · ' + esc(ownerName(l.owner_id)) + '</button>').join('') + '</div>'
        : '') +
    '</div></section>' +
    '<section class="section"><h3>نشاط الفريق آخر 7 أيام</h3><div class="panel" id="dashActivity">' +
      '<p class="muted">بيتحمّل...</p></div></section>';

  Array.from(el.viewDash.querySelectorAll('.wait-item')).forEach(b => {
    b.addEventListener('click', () => openLead(b.getAttribute('data-id')));
  });
  loadTeamActivity();
}

async function loadTeamActivity() {
  const box = $('dashActivity');
  if (!box) return;
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const { data, error } = await db.from('activities')
    .select('id, store_id, actor_id, kind, body, from_status, to_status, created_at')
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) { box.innerHTML = '<p class="muted">مش قادر أجيب النشاط: ' + esc(error.message) + '</p>'; return; }
  if (!data || !data.length) { box.innerHTML = '<p class="muted">مفيش نشاط مسجل آخر 7 أيام.</p>'; return; }
  box.innerHTML = data.map(a =>
    '<div class="act-row"><span class="act-who">' + esc(ownerName(a.actor_id)) + '</span>' +
    '<span class="act-what">' + esc(activityText(a)) + '</span>' +
    '<span class="act-when">' + esc(new Date(a.created_at).toLocaleDateString('ar-EG')) + '</span></div>'
  ).join('');
}

function activityText(a) {
  if (a.kind === 'status_change') {
    return 'نقل الحالة من «' + (STATUS_LABEL[a.from_status] || a.from_status) + '» إلى «' + (STATUS_LABEL[a.to_status] || a.to_status) + '»';
  }
  return a.body || a.kind;
}

function dashForRep() {
  const pool = activeLeads();
  const counts = STATUS.map(s => {
    const n = pool.filter(l => l.status === s.key).length;
    return '<div class="funnel-cell"><b>' + n + '</b><span>' + s.label + '</span></div>';
  }).join('');
  return '<section class="section"><h3>شغلك</h3><div class="panel"><div class="funnel static">' + counts + '</div></div></section>';
}

/* ---------------- team / invites ---------------- */

function renderTeam() {
  if (!isManager()) return;
  const pending = state.invites.filter(i => !i.accepted_at);
  el.viewTeam.innerHTML =
    '<section class="section"><h3>دعوة حد للفريق</h3><div class="panel">' +
      '<form id="inviteForm" class="invite-form">' +
        '<label class="field-block"><span>الإيميل</span>' +
          '<input id="invEmail" type="email" required dir="ltr" placeholder="name@company.com"></label>' +
        '<label class="field-block"><span>الاسم</span>' +
          '<input id="invName" type="text" placeholder="اسم الشخص"></label>' +
        '<label class="field-block"><span>الدور</span>' +
          '<select id="invRole"><option value="rep">سيلز</option><option value="manager">مدير</option></select></label>' +
        '<button class="btn primary wide" type="submit" id="invBtn">ابعت الدعوة</button>' +
        '<p class="auth-msg" id="invMsg" hidden></p>' +
      '</form>' +
    '</div></section>' +
    '<section class="section"><h3>دعوات</h3><div class="panel">' +
      (state.invites.length
        ? state.invites.map(i =>
            '<div class="invite-row"><span class="inv-email">' + esc(i.email) + '</span>' +
            '<span class="inv-role">' + (i.role === 'manager' ? 'مدير' : 'سيلز') + '</span>' +
            '<span class="inv-state">' + (i.accepted_at ? 'قبل الدعوة' : 'مستنية') + '</span></div>').join('')
        : '<p class="muted">مفيش دعوات لسه.</p>') +
    '</div></section>' +
    '<section class="section"><h3>الفريق</h3><div class="panel">' +
      state.people.map(p =>
        '<div class="invite-row"><span class="inv-email">' + esc(p.full_name || p.email) + '</span>' +
        '<span class="inv-role">' + (p.role === 'manager' ? 'مدير' : 'سيلز') + '</span>' +
        '<span class="inv-state">' + esc(p.email) + '</span></div>').join('') +
    '</div></section>';

  const form = $('inviteForm');
  if (form) form.addEventListener('submit', sendInvite);
}

async function sendInvite(e) {
  e.preventDefault();
  const msg = $('invMsg');
  const btn = $('invBtn');
  const email = $('invEmail').value.trim();
  const full_name = $('invName').value.trim();
  const role = $('invRole').value;

  msg.hidden = true;
  btn.disabled = true;
  btn.textContent = 'بيبعت...';

  const { data, error } = await db.functions.invoke('invite', {
    body: { email, role, full_name: full_name || null }
  });

  btn.disabled = false;
  btn.textContent = 'ابعت الدعوة';

  if (error || (data && data.error)) {
    const detail = (data && (data.message || data.error)) || (error && error.message) || 'خطأ غير معروف';
    msg.textContent = 'الدعوة ما اتبعتتش: ' + detail;
    msg.hidden = false;
    msg.classList.add('err');
    return;
  }

  msg.textContent = 'الدعوة اتبعتت لـ ' + email;
  msg.hidden = false;
  msg.classList.remove('err');
  $('invEmail').value = '';
  $('invName').value = '';
  toast('الدعوة اتبعتت');
  await loadAll();
}

/* ---------------- lead sheet ---------------- */

let currentLeadId = null;

async function openLead(id) {
  const lead = state.leads.find(l => l.id === id);
  if (!lead) return;
  currentLeadId = id;
  el.sheetBody.innerHTML = sheetHtml(lead);
  el.sheet.hidden = false;
  document.body.classList.add('locked');
  el.sheet.scrollTop = 0;
  wireSheet(lead);
  loadTimeline(lead);
}

function closeSheet() {
  el.sheet.hidden = true;
  document.body.classList.remove('locked');
  currentLeadId = null;
}
el.close.addEventListener('click', closeSheet);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !el.sheet.hidden) closeSheet();
});

function wireSheet(lead) {
  const copyBtn = el.sheetBody.querySelector('[data-copy]');
  if (copyBtn) copyBtn.addEventListener('click', () => copyText(lead.draft_message || '', copyBtn));

  const statusSel = el.sheetBody.querySelector('[data-status-select]');
  if (statusSel) statusSel.addEventListener('change', () => changeStatus(lead, statusSel));

  const ownerSel = el.sheetBody.querySelector('[data-owner-select]');
  if (ownerSel) ownerSel.addEventListener('change', () => assignOwner(lead, ownerSel));

  const reviewBtn = el.sheetBody.querySelector('[data-review]');
  if (reviewBtn) reviewBtn.addEventListener('click', () => toggleReview(lead, reviewBtn));

  const excludeBtn = el.sheetBody.querySelector('[data-exclude]');
  if (excludeBtn) excludeBtn.addEventListener('click', () => toggleExclude(lead, excludeBtn));

  const noteForm = el.sheetBody.querySelector('#noteForm');
  if (noteForm) noteForm.addEventListener('submit', ev => addNote(ev, lead));
}

async function changeStatus(lead, select) {
  const next = select.value;
  select.disabled = true;
  const { error } = await db.from('stores')
    .update({ status: next, last_touch_at: new Date().toISOString() })
    .eq('id', lead.id);
  select.disabled = false;
  if (error) { toast('مش قادر أحدّث الحالة: ' + error.message); return; }
  lead.status = next;
  lead.last_touch_at = new Date().toISOString();
  toast('الحالة اتحدثت: ' + (STATUS_LABEL[next] || next));
  renderFunnel();
  render();
  renderDash();
  loadTimeline(lead);
}

async function assignOwner(lead, select) {
  const next = select.value || null;
  select.disabled = true;
  const patch = next
    ? { owner_id: next, assigned_by: state.profile.id, assigned_at: new Date().toISOString() }
    : { owner_id: null, assigned_by: null, assigned_at: null };

  const { error } = await db.from('stores').update(patch).eq('id', lead.id);
  select.disabled = false;
  if (error) { toast('مش قادر أسند الليد: ' + error.message); return; }

  lead.owner_id = next;
  lead.assigned_at = patch.assigned_at;
  toast(next ? 'الليد اتسند لـ ' + ownerName(next) : 'الليد بقى مش متسند');
  render();
  renderDash();
  if (currentLeadId === lead.id) {
    el.sheetBody.innerHTML = sheetHtml(lead);
    wireSheet(lead);
    loadTimeline(lead);
  }
}

async function toggleReview(lead, btn) {
  btn.disabled = true;
  const reviewing = !lead.report_reviewed_at;
  const patch = reviewing
    ? { report_reviewed_by: state.profile.id, report_reviewed_at: new Date().toISOString() }
    : { report_reviewed_by: null, report_reviewed_at: null };

  const { error } = await db.from('stores').update(patch).eq('id', lead.id);
  btn.disabled = false;
  if (error) { toast('مش قادر: ' + error.message); return; }

  lead.report_reviewed_at = patch.report_reviewed_at;
  lead.report_reviewed_by = patch.report_reviewed_by;
  toast(reviewing ? 'التقرير اتعتمد' : 'الاعتماد اتشال');
  el.sheetBody.innerHTML = sheetHtml(lead);
  wireSheet(lead);
  loadTimeline(lead);
  render();
  renderDash();
}

async function toggleExclude(lead, btn) {
  btn.disabled = true;
  const next = !lead.excluded;
  const patch = next
    ? { excluded: true, excluded_reason: 'استبعاد يدوي من المدير' }
    : { excluded: false, excluded_reason: null };
  const { error } = await db.from('stores').update(patch).eq('id', lead.id);
  btn.disabled = false;
  if (error) { toast('مش قادر: ' + error.message); return; }
  lead.excluded = next;
  toast(next ? 'الليد اتستبعد' : 'الليد رجع للقايمة');
  el.sheetBody.innerHTML = sheetHtml(lead);
  wireSheet(lead);
  render();
  renderFunnel();
  renderDash();
}

async function addNote(ev, lead) {
  ev.preventDefault();
  const input = el.sheetBody.querySelector('#noteBody');
  const body = input.value.trim();
  if (!body) return;
  const btn = el.sheetBody.querySelector('#noteBtn');
  btn.disabled = true;
  const { error } = await db.from('activities').insert({
    store_id: lead.id,
    actor_id: state.profile.id,
    kind: 'note',
    body
  });
  btn.disabled = false;
  if (error) { toast('مش قادر أضيف الملاحظة: ' + error.message); return; }
  input.value = '';
  loadTimeline(lead);
}

async function loadTimeline(lead) {
  const box = el.sheetBody.querySelector('#timeline');
  if (!box) return;
  const { data, error } = await db.from('activities')
    .select('id, actor_id, kind, body, from_status, to_status, created_at')
    .eq('store_id', lead.id)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) { box.innerHTML = '<p class="muted">مش قادر أجيب السجل: ' + esc(error.message) + '</p>'; return; }
  if (!data || !data.length) { box.innerHTML = '<p class="muted">مفيش حركة على الليد ده لسه.</p>'; return; }
  box.innerHTML = data.map(a =>
    '<div class="act-row"><span class="act-who">' + esc(ownerName(a.actor_id)) + '</span>' +
    '<span class="act-what">' + esc(activityText(a)) + '</span>' +
    '<span class="act-when">' + esc(new Date(a.created_at).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })) + '</span></div>'
  ).join('');
}

function listItems(arr, empty) {
  if (!arr || !arr.length) return '<li class="muted">' + esc(empty || 'مفيش') + '</li>';
  return arr.map(t => '<li>' + esc(t) + '</li>').join('');
}

function sheetHtml(lead) {
  const cls = scoreClass(leadScore(lead));
  const audit = lead.audit || {};
  const reviewed = !!lead.report_reviewed_at;

  const factsHtml = (lead.facts || []).map(f => {
    const confirmed = f.confirmed === true;
    const pct = confirmed && f.weight ? Math.round((f.points / f.weight) * 100) : 0;
    const value = confirmed && f.value ? esc(f.value)
      : gapLine(f.gap || 'unmeasured', arabicOnly(f.value));
    const source = confirmed && f.source
      ? esc(f.source) + (f.measured_at ? ' · ' + esc(f.measured_at) : '')
      : 'لسه ما اتقاسش';
    return '<div class="bd-row' + (confirmed ? '' : ' is-unconfirmed') + '">' +
      '<div class="bd-head"><span class="bd-label">' + esc(f.label) + '</span>' +
      '<span class="bd-pts">' + (confirmed ? '<b>' + f.points + '</b> / ' + f.weight : 'مش داخل في السكور') + '</span></div>' +
      '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
      '<p class="fact-value">' + value + '</p>' +
      (Array.isArray(f.engines) && f.engines.length
        ? '<p class="bd-note">المحركات اللي اتسألت: ' + f.engines.map(e =>
            esc(e.name || e.engine || '') + (e.appeared_in != null && e.asked ? ' (' + e.appeared_in + ' من ' + e.asked + ')' : '')).join(' · ') +
            ' · ' + (confirmed ? f.points : 0) + ' من ' + f.weight +
            (f.measured_at ? ' · ' + esc(f.measured_at) : '') + '</p>' +
          '<p class="bd-note"><span class="plan-chip">اتغيرت طريقة القياس 16 ديسمبر</span> محركين بدل محرك، ومجموعة الخمس أسئلة الجديدة بقت المرجع — البلوك ده مش مقارنة بالقياس القديم.</p>' : '') +
      (Array.isArray(f.missing) && f.missing.length
        ? '<p class="bd-note warn">مش اتسأل: ' + f.missing.map(x => esc(x)).join('، ') + ' — البلوك محسوب على المحركات اللي اشتغلت بس</p>' : '') +
      '<p class="bd-note">' + source + '</p></div>';
  }).join('');

  const s = lead.signals || {};
  const signals = [
    ['المنصة', s.platform], ['المتابعين', s.followers], ['المنتجات', s.products],
    ['آخر إعلان', s.last_ad], ['التقييم', s.rating]
  ].filter(r => r[1] !== undefined).map(r => signalCell(r[0], r[1])).join('');

  const waNumber = digitsOnly(lead.whatsapp);
  const waLink = waNumber ? 'https://wa.me/' + waNumber + '?text=' + encodeURIComponent(lead.draft_message || '') : '';

  const statusOptions = STATUS.map(x =>
    '<option value="' + x.key + '"' + (x.key === lead.status ? ' selected' : '') + '>' + x.label + '</option>'
  ).join('');

  const lastTouch = lead.last_touch_at
    ? daysSince(lead.last_touch_at) + ' يوم'
    : 'مفيش';

  return '<section class="hero">' +
    '<div class="hero-top">' +
      '<div class="hero-score ' + cls + '">' + leadScore(lead) + '<small>من 100</small></div>' +
      '<div class="hero-text">' +
        '<h2 class="hero-name" id="sheetTitle">' + esc(lead.name) +
          (lead.is_sample ? '<span class="tag-sample">نموذج</span>' : '') +
          (lead.excluded ? '<span class="tag-excluded">مستبعد</span>' : '') + '</h2>' +
        '<p class="hero-meta">' + esc(cityLabel(lead.city)) + ' · ' + esc(lead.category || '') + '</p>' +
        '<p class="hero-meta">المسؤول: ' + esc(ownerName(lead.owner_id)) + ' · آخر حركة: ' + esc(lastTouch) + '</p>' +
      '</div>' +
    '</div>' +
    (audit.summary ? '<p class="hero-summary">' + esc(audit.summary) + '</p>' : '') +
    (coverage(lead) < 100
      ? '<p class="thin-note">الصورة ناقصة — متقاس ' + coverage(lead) + '% بس من الأبعاد. الباقي في «يحتاج تأكيد» تحت، والسكور مش بيحسبه.</p>'
      : '') +
    '<div class="hero-actions">' +
      '<label class="status-pick"><span>الحالة</span><select data-status-select>' + statusOptions + '</select></label>' +
      (isManager()
        ? '<button class="btn small ' + (reviewed ? 'ghost' : 'primary') + '" type="button" data-review="1">' +
            (reviewed ? 'إلغاء الاعتماد' : 'اعتماد التقرير') + '</button>'
        : '<div class="review-flag ' + (reviewed ? 'ok' : 'pending') + '">' +
            (reviewed ? 'التقرير معتمد ✓' : 'مستني اعتماد المدير') + '</div>') +
    '</div>' +
    (isManager()
      ? '<div class="assign-row"><label class="status-pick"><span>المسؤول</span>' +
          '<select data-owner-select>' +
            '<option value=""' + (!lead.owner_id ? ' selected' : '') + '>مش متسند</option>' +
            state.people.map(p =>
              '<option value="' + esc(p.id) + '"' + (p.id === lead.owner_id ? ' selected' : '') + '>' +
                esc(p.full_name || p.email) + '</option>').join('') +
          '</select></label>' +
          (lead.assigned_at ? '<span class="assign-when">اتسند ' + esc(new Date(lead.assigned_at).toLocaleDateString('ar-EG')) + '</span>' : '') +
        '</div>'
      : '') +
  '</section>' +

  identityHtml(lead) +

  '<section class="section"><h3>السكور — من الحقائق المؤكدة بس</h3><div class="panel">' +
    '<div class="coverage-bar"><span>' + (coverage(lead) === 100 ? 'كل أبعاد السكور متقاسة' : 'أبعاد السكور المتقاسة ' + coverage(lead) + '%') +
      ' · الباقي في «يحتاج تأكيد» تحت</span>' +
      '<div class="bar"><i style="width:' + coverage(lead) + '%"></i></div></div>' +
    (factsHtml || '<p class="bd-note">مفيش حقائق متقاسة على الليد ده.</p>') +
    (typeof lead.ai_visibility === 'number'
      ? '<div class="ai-vis"><span>ظهور في الذكاء الاصطناعي</span><b>' + lead.ai_visibility + '/100</b></div>' : '') +
  '</div></section>' +

  (signals ? '<section class="section"><h3>الإشارات</h3><div class="signals">' + signals + '</div></section>' : '') +

  socialsHtml(lead) +

  socialExtraHtml(lead) +

  adsHtml(lead) +

  organicHtml(lead) +

  creativeHtml(lead) +

  '<section class="section"><h3>الأوديت</h3><div class="panel">' +
    '<div class="audit-block"><div class="audit-title"><i class="dot warn"></i> المشاكل</div>' +
      '<ul class="audit-list">' + listItems(audit.problems, 'مفيش مشاكل مسجلة') + '</ul></div>' +
    '<div class="audit-block"><div class="audit-title"><i class="dot"></i> الفرص</div>' +
      '<ul class="audit-list">' + listItems(audit.opportunities, 'مفيش فرص مسجلة') + '</ul></div>' +
    '<div class="audit-block"><div class="audit-title"><i class="dot"></i> المصادر</div>' +
      '<ul class="audit-list">' + listItems(audit.sources, 'مفيش مصادر') + '</ul></div>' +
    '<div class="audit-block"><div class="audit-title"><i class="dot warn"></i> يحتاج تأكيد</div>' +
      '<ul class="audit-list">' + listItems(audit.unconfirmed, 'مفيش حاجة محتاجة تأكيد') + '</ul></div>' +
  '</div></section>' +

  planHtml(lead) +

  '<section class="section"><h3>رسالة الواتساب</h3><div class="panel">' +
    '<div class="msg">' + esc(lead.draft_message || 'مفيش رسالة جاهزة.') + '</div>' +
    '<div class="actions">' +
      '<button class="btn primary" type="button" data-copy="1"' + (reviewed ? '' : ' disabled') + '>نسخ الرسالة</button>' +
      (waLink && reviewed ? '<a class="btn ghost" href="' + esc(waLink) + '" target="_blank" rel="noopener">فتح واتساب</a>' : '') +
    '</div>' +
    (!reviewed ? '<p class="note">الرسالة مش جاهزة للإرسال قبل ما المدير يعتمد التقرير.</p>' : '') +
  '</div></section>' +

  '<section class="section"><h3>سجل الليد</h3><div class="panel">' +
    '<div id="timeline"><p class="muted">بيتحمّل...</p></div>' +
    '<form id="noteForm" class="note-form">' +
      '<input id="noteBody" type="text" placeholder="اكتب ملاحظة أو نتيجة مكالمة">' +
      '<button class="btn small primary" id="noteBtn" type="submit">أضف</button>' +
    '</form>' +
  '</div></section>' +

  (isManager()
    ? '<section class="section"><h3>الاستبعاد</h3><div class="panel">' +
        '<p class="bd-note">الليد المستبعد مش بيظهر في القايمة ولا في الفانل، ومش هيتحسب كليد جديد تاني.</p>' +
        '<button class="btn ' + (lead.excluded ? 'ghost' : 'danger') + ' wide" type="button" data-exclude="1">' +
          (lead.excluded ? 'رجّع الليد للقايمة' : 'استبعد الليد') + '</button>' +
      '</div></section>'
    : '');
}

function copyText(text, btn) {
  const done = () => {
    const old = btn.textContent;
    btn.textContent = 'اتنسخت ✓';
    setTimeout(() => { btn.textContent = old; }, 1600);
    toast('الرسالة اتنسخت');
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
  } else {
    fallbackCopy(text, done);
  }
}

function fallbackCopy(text, done) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.top = '-1000px';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  document.body.removeChild(ta);
  if (ok) done(); else toast('مش قادر أنسخ — حدد النص وانسخه بإيدك');
}

setView('leads');
boot();
