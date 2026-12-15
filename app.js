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
  profile: null,
  leads: [],
  city: 'all',
  category: 'all',
  status: 'all',
  q: ''
};

const $ = id => document.getElementById(id);
const el = {
  bootView: $('bootView'), bootMsg: $('bootMsg'), bootDetail: $('bootDetail'), retryBtn: $('retryBtn'),
  authView: $('authView'), appView: $('appView'),
  loginForm: $('loginForm'), email: $('email'), password: $('password'),
  loginBtn: $('loginBtn'), authMsg: $('authMsg'),
  whoBtn: $('whoBtn'), whoName: $('whoName'), whoRole: $('whoRole'),
  funnel: $('funnel'), sub: $('sub'),
  city: $('cityFilter'), category: $('categoryFilter'), status: $('statusFilter'),
  search: $('searchInput'),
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

function leadScore(l) {
  if (l.score_confirmed != null) return l.score_confirmed;
  return l.score ?? 0;
}

function cityLabel(c) { return c || 'غير محدد'; }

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
function digitsOnly(s) { return String(s || '').replace(/[^0-9]/g, ''); }

function toast(text) {
  el.toast.textContent = text;
  el.toast.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.toast.hidden = true; }, 2000);
}

/* ---------------- auth ---------------- */

function authMsg(text, isError) {
  el.authMsg.textContent = text;
  el.authMsg.hidden = !text;
  el.authMsg.classList.toggle('err', !!isError);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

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
    if (error && /jwt|token|401|expired/i.test(error.message)) {
      await db.auth.refreshSession();
    }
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
  if (error) {
    authMsg(loginErrorText(error), true);
    return;
  }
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

async function start(session) {
  showBoot('بجيب حسابك...');

  const { profile, error } = await fetchProfile(session.user.id);

  if (!profile) {
    if (error) {
      showBootError(error.message || '');
      return;
    }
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

  el.bootView.hidden = true;
  el.authView.hidden = true;
  el.appView.hidden = false;

  state.profile = profile;
  el.whoName.textContent = profile.full_name || profile.email;
  el.whoRole.textContent = profile.role === 'manager' ? 'مدير' : 'سيلز';
  el.whoRole.className = 'who-role ' + (profile.role === 'manager' ? 'manager' : 'rep');
  el.sub.textContent = profile.role === 'manager' ? 'كل الليدز' : 'الليدز بتاعتك';

  buildStatusFilter();
  await loadLeads();
}

el.whoBtn.addEventListener('click', async () => {
  const out = confirm('تسجيل خروج؟');
  if (out) await db.auth.signOut();
});

/* ---------------- data ---------------- */

async function loadLeads() {
  el.error.hidden = true;
  if (!state.leads.length) {
    el.list.innerHTML = '<p class="loading-row">بجيب الليدز...</p>';
  }
  const { data, error } = await db
    .from('leads_scored')
    .select('id, name, city, category, platform, whatsapp, website, score, score_confirmed, weight_confirmed, weight_total, ai_visibility, facts, breakdown, signals, audit, draft_message, status, owner_id, last_touch_at, report_reviewed_at, is_sample')
    .order('score', { ascending: false })
    .limit(500);

  if (error) {
    el.error.hidden = false;
    el.error.textContent = 'مش قادر أجيب الليدز: ' + error.message;
    el.list.innerHTML = '';
    return;
  }

  state.leads = data || [];
  buildFilters();
  renderFunnel();
  render();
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

function renderFunnel() {
  const counts = {};
  STATUS.forEach(s => counts[s.key] = 0);
  state.leads.forEach(l => { counts[l.status] = (counts[l.status] || 0) + 1; });

  el.funnel.innerHTML = STATUS.map(s =>
    '<div class="funnel-cell' + (state.status === s.label ? ' on' : '') + '" data-status="' + s.key + '">' +
      '<b>' + counts[s.key] + '</b><span>' + s.label + '</span>' +
    '</div>'
  ).join('');
}

el.funnel.addEventListener('click', e => {
  const cell = e.target.closest('.funnel-cell');
  if (!cell) return;
  const key = cell.getAttribute('data-status');
  const label = STATUS_LABEL[key];
  state.status = state.status === label ? 'all' : label;
  el.status.value = state.status;
  renderFunnel();
  render();
});

/* ---------------- list ---------------- */

function visibleLeads() {
  const q = state.q.trim();
  return state.leads.filter(l => {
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

function render() {
  const leads = visibleLeads();
  el.sub.textContent = (state.profile.role === 'manager' ? 'كل الليدز' : 'الليدز بتاعتك') + ' · ' + leads.length;

  const samples = leads.filter(l => l.is_sample).length;
  if (samples) {
    el.banner.hidden = false;
    el.banner.innerHTML = '<strong>بيانات تجريبية.</strong> ' + samples + ' ليد من القايمة دي نماذج، ' +
      'مش متاجر حقيقية. لما التشغيل الحقيقي ينزل، الليدز الحقيقية هتظهر جنبها.';
  } else {
    el.banner.hidden = true;
  }

  if (!leads.length) {
    el.list.innerHTML = '';
    el.empty.hidden = false;
    return;
  }
  el.empty.hidden = true;

  el.list.innerHTML = leads.map(l => {
    const why = (l.audit && l.audit.summary) ? l.audit.summary : '';
    return '<button class="lead" type="button" data-id="' + esc(l.id) + '">' +
      '<span class="score ' + scoreClass(leadScore(l)) + '">' + leadScore(l) + '</span>' +
      '<span class="lead-main">' +
        '<span class="lead-name">' + esc(l.name) +
          (l.is_sample ? '<span class="tag-sample">نموذج</span>' : '') +
        '</span>' +
        '<span class="lead-meta">' + esc(cityLabel(l.city)) + ' · ' + esc(l.category || '') +
          '<span class="coverage-pill">' + coverage(l) + '% متقاس</span>' +
          '<span class="status-pill st-' + esc(l.status) + '">' + esc(STATUS_LABEL[l.status] || l.status) + '</span>' +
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
  const btn = e.target.closest('.lead');
  if (btn) openLead(btn.getAttribute('data-id'));
});

el.city.addEventListener('change', () => { state.city = el.city.value; render(); });
el.category.addEventListener('change', () => { state.category = el.category.value; render(); });
el.status.addEventListener('change', () => { state.status = el.status.value; renderFunnel(); render(); });
el.search.addEventListener('input', () => { state.q = el.search.value; render(); });

/* ---------------- detail ---------------- */

function openLead(id) {
  const lead = state.leads.find(l => l.id === id);
  if (!lead) return;
  el.sheetBody.innerHTML = sheetHtml(lead);
  el.sheet.hidden = false;
  document.body.classList.add('locked');
  el.sheet.scrollTop = 0;

  const copyBtn = el.sheetBody.querySelector('[data-copy]');
  if (copyBtn) copyBtn.addEventListener('click', () => copyText(lead.draft_message || '', copyBtn));

  const statusSel = el.sheetBody.querySelector('[data-status-select]');
  if (statusSel) statusSel.addEventListener('change', () => changeStatus(lead, statusSel));
}

function closeSheet() {
  el.sheet.hidden = true;
  document.body.classList.remove('locked');
}
el.close.addEventListener('click', closeSheet);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !el.sheet.hidden) closeSheet();
});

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
}

function listItems(arr, empty) {
  if (!arr || !arr.length) return '<li class="muted">' + esc(empty || 'مفيش') + '</li>';
  return arr.map(t => '<li>' + esc(t) + '</li>').join('');
}

function sheetHtml(lead) {
  const cls = scoreClass(lead.score || 0);
  const audit = lead.audit || {};

  const factsHtml = (lead.facts || []).map(f => {
    const confirmed = f.confirmed === true;
    const pct = confirmed && f.weight ? Math.round((f.points / f.weight) * 100) : 0;
    const value = confirmed && f.value ? esc(f.value) : '<span class="unconfirmed">يحتاج تأكيد</span>';
    const source = confirmed && f.source
      ? esc(f.source) + (f.measured_at ? ' · ' + esc(f.measured_at) : '')
      : 'لسه ما اتقاسش';

    return '<div class="bd-row' + (confirmed ? '' : ' is-unconfirmed') + '">' +
      '<div class="bd-head"><span class="bd-label">' + esc(f.label) + '</span>' +
      '<span class="bd-pts">' + (confirmed ? '<b>' + f.points + '</b> / ' + f.weight : 'مش داخل في السكور') + '</span></div>' +
      '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
      '<p class="fact-value">' + value + '</p>' +
      '<p class="bd-note">' + source + '</p>' +
    '</div>';
  }).join('');

  const s = lead.signals || {};
  const signals = [
    ['المنصة', s.platform], ['المتابعين', s.followers], ['المنتجات', s.products],
    ['آخر إعلان', s.last_ad], ['التقييم', s.rating]
  ].filter(r => r[1] !== undefined).map(r => signalCell(r[0], r[1])).join('');

  const waNumber = digitsOnly(lead.whatsapp);
  const waLink = waNumber ? 'https://wa.me/' + waNumber + '?text=' + encodeURIComponent(lead.draft_message || '') : '';
  const reviewed = !!lead.report_reviewed_at;

  const statusOptions = STATUS.map(s2 =>
    '<option value="' + s2.key + '"' + (s2.key === lead.status ? ' selected' : '') + '>' + s2.label + '</option>'
  ).join('');

  return '<section class="hero">' +
    '<div class="hero-top">' +
      '<div class="hero-score ' + cls + '">' + (lead.score ?? '—') + '<small>من 100</small></div>' +
      '<div class="hero-text">' +
        '<h2 class="hero-name" id="sheetTitle">' + esc(lead.name) +
          (lead.is_sample ? '<span class="tag-sample">نموذج</span>' : '') + '</h2>' +
        '<p class="hero-meta">' + esc(cityLabel(lead.city)) + ' · ' + esc(lead.category || '') + '</p>' +
      '</div>' +
    '</div>' +
    (audit.summary ? '<p class="hero-summary">' + esc(audit.summary) + '</p>' : '') +
    '<div class="hero-actions">' +
      '<label class="status-pick"><span>الحالة</span>' +
        '<select data-status-select>' + statusOptions + '</select></label>' +
      '<div class="review-flag ' + (reviewed ? 'ok' : 'pending') + '">' +
        (reviewed ? 'التقرير اتراجع ✓' : 'التقرير مستني مراجعة') + '</div>' +
    '</div>' +
  '</section>' +

  '<section class="section"><h3>السكور — من الحقائق المؤكدة بس</h3>' +
    '<div class="panel">' +
      '<div class="coverage-bar"><span>' + (coverage(lead) === 100 ? 'كل أبعاد السكور متقاسة' : 'أبعاد السكور المتقاسة ' + coverage(lead) + '%') + ' · الباقي في «يحتاج تأكيد» تحت</span>' +
        '<div class="bar"><i style="width:' + coverage(lead) + '%"></i></div></div>' +
      (factsHtml || '<p class="bd-note">مفيش حقائق متقاسة على الليد ده.</p>') +
      (lead.ai_visibility != null
        ? '<div class="ai-vis"><span>ظهور في الذكاء الاصطناعي</span><b>' + lead.ai_visibility + '/100</b></div>'
        : '') +
    '</div>' +
  '</section>' +

  (signals ? '<section class="section"><h3>الإشارات</h3><div class="signals">' + signals + '</div></section>' : '') +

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

  '<section class="section"><h3>رسالة الواتساب</h3><div class="panel">' +
    '<div class="msg">' + esc(lead.draft_message || 'مفيش رسالة جاهزة.') + '</div>' +
    '<div class="actions">' +
      '<button class="btn primary" type="button" data-copy="1"' + (reviewed ? '' : ' disabled') + '>نسخ الرسالة</button>' +
      (waLink && reviewed ? '<a class="btn ghost" href="' + esc(waLink) + '" target="_blank" rel="noopener">فتح واتساب</a>' : '') +
    '</div>' +
    (!reviewed ? '<p class="note">الرسالة مش جاهزة للإرسال قبل ما حد من الفريق يراجع التقرير.</p>' : '') +
  '</div></section>';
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

boot();
