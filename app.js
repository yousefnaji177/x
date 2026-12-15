(function () {
  'use strict';

  var state = {
    leads: [],
    meta: {},
    city: 'all',
    category: 'all',
    q: ''
  };

  var el = {
    list: document.getElementById('list'),
    empty: document.getElementById('empty'),
    error: document.getElementById('error'),
    counter: document.getElementById('counter'),
    sub: document.getElementById('sub'),
    banner: document.getElementById('sampleBanner'),
    city: document.getElementById('cityFilter'),
    category: document.getElementById('categoryFilter'),
    search: document.getElementById('searchInput'),
    sheet: document.getElementById('sheet'),
    sheetBody: document.getElementById('sheetBody'),
    close: document.getElementById('closeBtn'),
    toast: document.getElementById('toast'),
    footNote: document.getElementById('footNote')
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function scoreClass(n) {
    if (n >= 80) return 'hi';
    if (n >= 60) return 'mid';
    return 'lo';
  }

  function digitsOnly(s) {
    return String(s || '').replace(/[^0-9]/g, '');
  }

  function toast(text) {
    el.toast.textContent = text;
    el.toast.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.toast.hidden = true; }, 1800);
  }

  /* ---------- data ---------- */

  function init() {
    fetch('leads.json', { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        state.meta = data.meta || {};
        state.leads = (data.leads || [])
          .filter(function (l) { return l && typeof l.score === 'number'; })
          .sort(function (a, b) { return b.score - a.score; });
        renderMeta();
        buildFilters();
        render();
        openFromHash();
      })
      .catch(function (err) {
        el.error.hidden = false;
        el.error.textContent = 'مش قادر أحمّل ملف leads.json (' + err.message + '). اتأكد إن الملف موجود في نفس فولدر الصفحة.';
        el.counter.textContent = '';
      });
  }

  function renderMeta() {
    var meta = state.meta;
    var isSample = meta.is_sample === true;

    el.counter.textContent = state.leads.length + ' ليد';

    if (meta.generated_at) {
      el.sub.textContent = 'آخر تحديث ' + meta.generated_at;
    }

    if (isSample) {
      el.banner.hidden = false;
      el.banner.innerHTML =
        '<strong>بيانات تجريبية.</strong> الليدز اللي تحت أمثلة عشان تشوف شكل الأداة، ' +
        'مش متاجر حقيقية. أول ما التشغيل الحقيقي ينزل، بنستبدل ملف <code>leads.json</code> وبس.';
      el.footNote.innerHTML = 'الليدز دي نماذج من ملف <code>leads.json</code> — استبدل الملف وهتتحدث القايمة.';
    } else {
      el.banner.hidden = true;
      el.footNote.innerHTML = 'البيانات من ملف <code>leads.json</code>';
    }
  }

  function buildFilters() {
    var cities = uniq(state.leads.map(function (l) { return l.city; }));
    var cats = uniq(state.leads.map(function (l) { return l.category; }));

    fillSelect(el.city, 'كل المدن', cities);
    fillSelect(el.category, 'كل الفئات', cats);
  }

  function uniq(arr) {
    var seen = {};
    var out = [];
    arr.forEach(function (v) {
      if (v && !seen[v]) { seen[v] = 1; out.push(v); }
    });
    return out.sort(function (a, b) { return a.localeCompare(b, 'ar'); });
  }

  function fillSelect(select, allLabel, values) {
    var html = '<option value="all">' + esc(allLabel) + '</option>';
    values.forEach(function (v) {
      html += '<option value="' + esc(v) + '">' + esc(v) + '</option>';
    });
    select.innerHTML = html;
  }

  /* ---------- list ---------- */

  function visibleLeads() {
    var q = state.q.trim();
    return state.leads.filter(function (l) {
      if (state.city !== 'all' && l.city !== state.city) return false;
      if (state.category !== 'all' && l.category !== state.category) return false;
      if (q && String(l.name).indexOf(q) === -1) return false;
      return true;
    });
  }

  function render() {
    var leads = visibleLeads();
    el.counter.textContent = leads.length + ' ليد';

    if (!leads.length) {
      el.list.innerHTML = '';
      el.empty.hidden = false;
      return;
    }
    el.empty.hidden = true;

    el.list.innerHTML = leads.map(function (l) {
      var why = (l.audit && l.audit.summary) ? l.audit.summary : '';
      return '' +
        '<button class="lead" type="button" data-id="' + esc(l.id) + '">' +
          '<span class="score ' + scoreClass(l.score) + '">' + l.score + '</span>' +
          '<span class="lead-main">' +
            '<span class="lead-name">' + esc(l.name) +
              (l.sample ? '<span class="tag-sample">نموذج</span>' : '') +
            '</span>' +
            '<span class="lead-meta">' + esc(l.city) + ' · ' + esc(l.category) + '</span>' +
            (why ? '<span class="lead-why">' + esc(why) + '</span>' : '') +
          '</span>' +
          '<span class="chev" aria-hidden="true">' +
            '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>' +
          '</span>' +
        '</button>';
    }).join('');
  }

  /* ---------- detail ---------- */

  function openLead(id) {
    var lead = null;
    for (var i = 0; i < state.leads.length; i++) {
      if (state.leads[i].id === id) { lead = state.leads[i]; break; }
    }
    if (!lead) return;

    el.sheetBody.innerHTML = sheetHtml(lead);
    el.sheet.hidden = false;
    document.body.classList.add('locked');
    el.sheet.scrollTop = 0;

    var copyBtn = el.sheetBody.querySelector('[data-copy]');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () { copyMessage(lead.message, copyBtn); });
    }

    try { history.replaceState(null, '', '#' + encodeURIComponent(lead.id)); } catch (e) {}
  }

  function openFromHash() {
    var raw = (location.hash || '').replace(/^#/, '');
    if (!raw) return;
    var id = raw;
    try { id = decodeURIComponent(raw); } catch (e) {}
    openLead(id);
  }

  function closeSheet() {
    el.sheet.hidden = true;
    document.body.classList.remove('locked');
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  }

  function sheetHtml(lead) {
    var cls = scoreClass(lead.score);

    var breakdown = (lead.breakdown || []).map(function (b) {
      var pct = b.max ? Math.round((b.points / b.max) * 100) : 0;
      return '' +
        '<div class="bd-row">' +
          '<div class="bd-head">' +
            '<span class="bd-label">' + esc(b.label) + '</span>' +
            '<span class="bd-pts"><b>' + b.points + '</b> / ' + b.max + '</span>' +
          '</div>' +
          '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
          (b.note ? '<p class="bd-note">' + esc(b.note) + '</p>' : '') +
        '</div>';
    }).join('');

    var s = lead.signals || {};
    var signalRows = [
      ['المنصة', s.platform],
      ['المتابعين', s.followers],
      ['المنتجات', s.products],
      ['آخر إعلان', s.last_ad],
      ['التقييم', s.rating]
    ].filter(function (r) { return r[1]; }).map(function (r) {
      return '<div class="signal"><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></div>';
    }).join('');

    var audit = lead.audit || {};
    var adsList = listItems(audit.ads);
    var pageList = listItems(audit.page);

    var waNumber = digitsOnly(lead.whatsapp);
    var waLink = waNumber
      ? 'https://wa.me/' + waNumber + '?text=' + encodeURIComponent(lead.message || '')
      : '';

    return '' +
      '<section class="hero">' +
        '<div class="hero-top">' +
          '<div class="hero-score ' + cls + '">' + lead.score + '<small>من 100</small></div>' +
          '<div class="hero-text">' +
            '<h2 class="hero-name" id="sheetTitle">' + esc(lead.name) +
              (lead.sample ? '<span class="tag-sample">نموذج</span>' : '') +
            '</h2>' +
            '<p class="hero-meta">' + esc(lead.city) + ' · ' + esc(lead.category) +
              (lead.sample ? ' · بيانات تجريبية' : '') + '</p>' +
          '</div>' +
        '</div>' +
        (audit.summary ? '<p class="hero-summary">' + esc(audit.summary) + '</p>' : '') +
      '</section>' +

      '<section class="section">' +
        '<h3>ليه السكور ده</h3>' +
        '<div class="panel">' + breakdown + '</div>' +
      '</section>' +

      (signalRows
        ? '<section class="section"><h3>الإشارات</h3><div class="signals">' + signalRows + '</div></section>'
        : '') +

      '<section class="section">' +
        '<h3>الأوديت</h3>' +
        '<div class="panel">' +
          '<div class="audit-block">' +
            '<div class="audit-title"><i class="dot warn"></i> الإعلانات</div>' +
            '<ul class="audit-list">' + adsList + '</ul>' +
          '</div>' +
          '<div class="audit-block">' +
            '<div class="audit-title"><i class="dot"></i> الصفحة والمتجر</div>' +
            '<ul class="audit-list">' + pageList + '</ul>' +
          '</div>' +
        '</div>' +
      '</section>' +

      '<section class="section">' +
        '<h3>رسالة الواتساب</h3>' +
        '<div class="panel">' +
          '<div class="msg">' + esc(lead.message) + '</div>' +
          '<div class="actions">' +
            '<button class="btn primary" type="button" data-copy="1">نسخ الرسالة</button>' +
            (waLink
              ? '<a class="btn ghost" href="' + esc(waLink) + '" target="_blank" rel="noopener">فتح واتساب</a>'
              : '') +
          '</div>' +
          (lead.sample
            ? '<p class="note">الرقم ده وهمي لأن الليد نموذج. في التشغيل الحقيقي هيكون رقم المتجر.</p>'
            : '<p class="note">راجع الرسالة قبل الإرسال وعدّل اسمك أو أي تفصيلة تحبها.</p>') +
        '</div>' +
      '</section>';
  }

  function listItems(arr) {
    if (!arr || !arr.length) return '<li>مفيش ملاحظات مسجلة.</li>';
    return arr.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
  }

  function copyMessage(text, btn) {
    var done = function () {
      var old = btn.textContent;
      btn.textContent = 'اتنسخت ✓';
      setTimeout(function () { btn.textContent = old; }, 1600);
      toast('الرسالة اتنسخت');
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    if (ok) { done(); } else { toast('مش قادر أنسخ — حدد النص وانسخه بإيدك'); }
  }

  /* ---------- events ---------- */

  el.list.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.lead') : null;
    if (btn) openLead(btn.getAttribute('data-id'));
  });

  el.close.addEventListener('click', closeSheet);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !el.sheet.hidden) closeSheet();
  });

  el.city.addEventListener('change', function () { state.city = el.city.value; render(); });
  el.category.addEventListener('change', function () { state.category = el.category.value; render(); });
  el.search.addEventListener('input', function () { state.q = el.search.value; render(); });

  init();
})();
