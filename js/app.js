var state = {
  personnel: null,
  assets: [],
  custodians: [],
  filter: 'all',
  subFilter: 'all',
  syncing: false,
};

var el = {};

function qs(sel) { return document.querySelector(sel); }

function init() {
  el = {
    settings: qs('#view-settings'),
    login: qs('#view-login'),
    dashboard: qs('#view-dashboard'),
    inputGasUrl: qs('#input-gas-url'),
    btnSaveUrl: qs('#btn-save-url'),
    btnTestUrl: qs('#btn-test-url'),
    settingsStatus: qs('#settings-status'),
    inputPersonnel: qs('#input-personnel'),
    btnLogin: qs('#btn-login'),
    inputCustodianSearch: qs('#input-custodian-search'),
    custodianList: qs('#custodian-list'),
    inputAssetCode: qs('#input-asset-code'),
    btnSubmitCode: qs('#btn-submit-code'),
    summaryCard: qs('#summary-card'),
    tabs: qs('#tabs'),
    selectSubfilter: qs('#select-subfilter'),
    assetList: qs('#asset-list'),
    syncBarText: qs('#sync-bar-text'),
    btnSync: qs('#btn-sync'),
    btnSyncBadge: qs('#btn-sync-badge'),
    syncCount: qs('#sync-count'),
    btnSettings: qs('#btn-settings'),
    modalRoot: qs('#modal-root'),
    toastRoot: qs('#toast-root'),
  };

  bindEvents();
  registerSW();
  updateSyncBadge();

  if (!AppConfig.getGasUrl()) {
    showView('settings');
  } else {
    el.inputGasUrl.value = AppConfig.getGasUrl();
    restoreLastLogin();
    showView('login');
    loadCustodians();
  }
}

function registerSW() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }
}

function showView(name) {
  var views = { settings: el.settings, login: el.login, dashboard: el.dashboard };
  Object.keys(views).forEach(function (k) {
    if (views[k]) views[k].hidden = (k !== name);
  });
}

function bindEvents() {
  el.btnSaveUrl.addEventListener('click', function () {
    var url = el.inputGasUrl.value.trim();
    if (!url) { toast('آدرس را وارد کنید', 'error'); return; }
    AppConfig.setGasUrl(url);
    el.settingsStatus.textContent = 'ذخیره شد';
    toast('آدرس ذخیره شد', 'ok');
    showView('login');
    loadCustodians();
  });

  el.btnTestUrl.addEventListener('click', function () {
    var url = el.inputGasUrl.value.trim();
    if (!url) { toast('آدرس را وارد کنید', 'error'); return; }
    AppConfig.setGasUrl(url);
    el.settingsStatus.textContent = 'در حال تست...';
    Api.get({ action: 'health' }).then(function (res) {
      if (res && res.ok) {
        el.settingsStatus.textContent = 'اتصال برقرار است (' + (res.data && res.data.time ? res.data.time : '') + ')';
      } else {
        el.settingsStatus.textContent = 'خطا: ' + (res && res.error ? res.error : 'نامشخص');
      }
    });
  });

  el.btnSettings.addEventListener('click', function () {
    el.inputGasUrl.value = AppConfig.getGasUrl();
    showView('settings');
  });

  el.btnLogin.addEventListener('click', function () { doLogin(el.inputPersonnel.value); });
  el.inputPersonnel.addEventListener('keydown', function (e) { if (e.key === 'Enter') doLogin(el.inputPersonnel.value); });
  el.inputPersonnel.addEventListener('input', function () { this.value = Utils.normalizeDigits(this.value); });

  el.inputCustodianSearch.addEventListener('input', Utils.debounce(function () { renderCustodianList(); }, 150));
  el.custodianList.addEventListener('click', function (e) {
    var b = e.target.closest('.custodian-item');
    if (!b) return;
    var code = b.getAttribute('data-code');
    el.inputPersonnel.value = code;
    doLogin(code);
  });

  el.btnSubmitCode.addEventListener('click', handleQuickSubmit);
  el.inputAssetCode.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); handleQuickSubmit(); }
  });
  el.inputAssetCode.addEventListener('input', function () { this.value = Utils.normalizeDigits(this.value); });

  el.tabs.addEventListener('click', function (e) {
    var t = e.target.closest('.tab');
    if (!t) return;
    el.tabs.querySelectorAll('.tab').forEach(function (x) { x.classList.remove('active'); });
    t.classList.add('active');
    state.filter = t.getAttribute('data-filter');
    renderList();
  });

  el.selectSubfilter.addEventListener('change', function () {
    state.subFilter = el.selectSubfilter.value;
    renderList();
  });

  el.assetList.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    var rowIndex = Number(btn.getAttribute('data-row'));
    var item = findByRow(rowIndex);
    if (!item) return;
    if (btn.getAttribute('data-act') === 'confirm') confirmAsset(item);
    else openDiscrepancy(item);
  });

  el.btnSync.addEventListener('click', sync);
  el.btnSyncBadge.addEventListener('click', sync);

  window.addEventListener('online', function () {
    toast('اتصال برقرار شد', 'ok');
    if (DB.pendingCount() > 0) sync();
  });
  window.addEventListener('offline', function () {
    toast('آفلاین هستید — تغییرات به صورت محلی ذخیره می شوند', 'warn');
  });
}

function loadCustodians() {
  var cached = DB.getCustodiansCache();
  if (cached && cached.length) { state.custodians = cached; renderCustodianList(); }
  Api.listCustodians().then(function (res) {
    if (res && res.ok) {
      state.custodians = res.data || [];
      DB.setCustodiansCache(state.custodians);
      renderCustodianList();
    }
  });
}

function renderCustodianList() {
  var q = Utils.normalizeDigits(el.inputCustodianSearch.value).trim();
  var list = state.custodians || [];
  if (q) {
    list = list.filter(function (c) {
      return (c.name || '').indexOf(q) >= 0 || (c.code || '').indexOf(q) >= 0 || (c.location || '').indexOf(q) >= 0;
    });
  }
  list = list.slice(0, 40);
  var html = '';
  list.forEach(function (c) {
    html += '<button class="custodian-item" data-code="' + Utils.escapeHtml(c.code) + '">'
      + '<span class="ci-name">' + Utils.escapeHtml(c.name || 'بدون نام') + '</span>'
      + '<span class="ci-meta">کد: ' + Utils.escapeHtml(c.code) + ' · ' + Utils.escapeHtml(c.location || '—') + '</span>'
      + '<span class="ci-count">' + c.total + ' اموال · ' + c.checked + ' بررسی شده</span>'
      + '</button>';
  });
  el.custodianList.innerHTML = html || '<p class="empty">موردی یافت نشد</p>';
}

function doLogin(code) {
  code = Utils.normalizeDigits(code).trim();
  if (!code) { toast('کد پرسنلی را وارد کنید', 'error'); return; }
  var cust = null;
  (state.custodians || []).forEach(function (c) { if (String(c.code) === code) cust = c; });
  el.inputPersonnel.value = code;
  DB.setLastCode(code);
  showLoading(true);
  Api.getByPersonnel(code).then(function (res) {
    showLoading(false);
    if (res && res.ok && res.data) {
      var items = res.data.items || [];
      state.personnel = cust || {
        code: code, name: '', location: '', costCenter: '', section: '',
        total: items.length, checked: 0, remaining: items.length, locations: [],
      };
      if (!state.personnel.name && items.length) {
        state.personnel.name = items[0].custodian || '';
        state.personnel.location = items[0].location || '';
        state.personnel.costCenter = items[0].costCenter || '';
        state.personnel.section = items[0].section || '';
      }
      if (!state.personnel.locations || !state.personnel.locations.length) {
        state.personnel.locations = state.personnel.location ? [state.personnel.location] : [];
      }
      state.assets = items;
      DB.setAssetsCache(code, { items: state.assets, savedAt: Date.now() });
      state.filter = 'all';
      state.subFilter = 'all';
      buildSubFilter();
      showView('dashboard');
      renderDashboard();
      focusQuickInput();
    } else {
      var cached = DB.getAssetsCache(code);
      if (cached && cached.items) {
        state.assets = cached.items;
        state.personnel = cust || { code: code, name: '', location: '', total: cached.items.length, checked: 0, remaining: cached.items.length, locations: [] };
        if (!state.personnel.name && cached.items.length) {
          state.personnel.name = cached.items[0].custodian || '';
          state.personnel.location = cached.items[0].location || '';
        }
        state.personnel.locations = state.personnel.location ? [state.personnel.location] : [];
        state.filter = 'all';
        state.subFilter = 'all';
        buildSubFilter();
        showView('dashboard');
        renderDashboard();
        toast('حالت آفلاین: از داده ذخیره شده استفاده شد', 'warn');
      } else {
        toast(res && res.error ? res.error : 'خطا در دریافت اطلاعات', 'error');
      }
    }
  });
}

function showLoading(busy) {
  document.body.classList.toggle('loading', !!busy);
  if (el.btnLogin) {
    el.btnLogin.disabled = busy;
    el.btnLogin.textContent = busy ? 'در حال دریافت...' : 'ورود و مشاهده اموال';
  }
}

function goBackToLogin() {
  state.personnel = null;
  state.assets = [];
  state.filter = 'all';
  state.subFilter = 'all';
  showView('login');
  renderCustodianList();
  el.inputPersonnel.focus();
}

function focusQuickInput() {
  setTimeout(function () { if (el.inputAssetCode) el.inputAssetCode.focus(); }, 100);
}

function restoreLastLogin() {
  var code = DB.getLastCode();
  if (code) el.inputPersonnel.value = code;
}

function buildSubFilter() {
  var vals = {};
  mergedAssets().forEach(function (a) {
    if (a.location) vals[a.location] = true;
    if (a.section) vals[a.section] = true;
  });
  var html = '<option value="all">همه</option>';
  Object.keys(vals).forEach(function (k) {
    html += '<option value="' + Utils.escapeHtml(k) + '">' + Utils.escapeHtml(k) + '</option>';
  });
  el.selectSubfilter.innerHTML = html;
  el.selectSubfilter.value = 'all';
}

function mergedAssets() {
  var byKey = {};
  state.assets.forEach(function (a) { byKey[String(a.rowIndex)] = a; });
  var added = DB.getAdded();
  Object.keys(added).forEach(function (k) { byKey[k] = added[k]; });
  var overrides = DB.getOverrides();
  var list = [];
  Object.keys(byKey).forEach(function (k) {
    list.push(applyOverride(byKey[k], overrides[k]));
  });
  return list;
}

function applyOverride(item, ov) {
  if (!ov) return item;
  var out = {};
  Object.keys(item).forEach(function (k) { out[k] = item[k]; });
  if (ov.status !== undefined) out.status = ov.status;
  if (ov.note !== undefined) out.auditNote = ov.note;
  if (ov.lastCheck !== undefined) out.lastCheck = ov.lastCheck;
  return out;
}

function findByRow(rowIndex) {
  var list = mergedAssets();
  for (var i = 0; i < list.length; i++) {
    if (Number(list[i].rowIndex) === Number(rowIndex)) return list[i];
  }
  return null;
}

function findByRowInServer(rowIndex) {
  for (var i = 0; i < state.assets.length; i++) {
    if (Number(state.assets[i].rowIndex) === Number(rowIndex)) return state.assets[i];
  }
  return null;
}

function copyInto(dst, src) {
  Object.keys(src).forEach(function (k) { dst[k] = src[k]; });
}

function renderDashboard() {
  renderSummary();
  renderList();
  updateSyncBadge();
}

function statBox(label, val, cls) {
  return '<div class="stat ' + (cls || '') + '"><span class="stat-val">' + val + '</span><span class="stat-label">' + Utils.escapeHtml(label) + '</span></div>';
}

function renderSummary() {
  var p = state.personnel || {};
  var list = mergedAssets();
  var total = list.length;
  var confirmed = 0, discrepancy = 0;
  list.forEach(function (a) {
    if (a.status === AppConfig.STATUS.CONFIRMED) confirmed++;
    else if (a.status) discrepancy++;
  });
  var remaining = total - confirmed - discrepancy;
  var pct = total ? Math.round((confirmed / total) * 100) : 0;

  var html = '';
  html += '<div class="summary-top">';
  html += '<button class="btn btn-ghost btn-back" id="btn-back">تغییر پرسنل</button>';
  html += '<h3 class="cust-name">' + Utils.escapeHtml(p.name || 'امین اموال') + '</h3>';
  html += '<div class="cust-meta">کد پرسنلی: ' + Utils.escapeHtml(p.code || '—')
    + ' · ' + Utils.escapeHtml(p.location || '—')
    + (p.section ? ' · بخش: ' + Utils.escapeHtml(p.section) : '') + '</div>';
  html += '</div>';
  html += '<div class="progress-track"><div class="progress-fill" style="width:' + pct + '%"></div></div>';
  html += '<div class="progress-label">' + pct + '٪ انجام شده</div>';
  html += '<div class="stat-grid">';
  html += statBox('کل اموال', total, '');
  html += statBox('تأیید شده', confirmed, 'ok');
  html += statBox('باقیمانده', remaining, 'warn');
  html += statBox('مغایرت دار', discrepancy, 'err');
  html += '</div>';
  el.summaryCard.innerHTML = html;

  var back = qs('#btn-back');
  if (back) back.addEventListener('click', goBackToLogin);
}

function renderList() {
  var list = mergedAssets();
  list = list.filter(function (a) {
    if (state.filter === 'confirmed') return a.status === AppConfig.STATUS.CONFIRMED;
    if (state.filter === 'discrepancy') return !!a.status && a.status !== AppConfig.STATUS.CONFIRMED;
    if (state.filter === 'remaining') return !a.status;
    return true;
  });
  if (state.subFilter && state.subFilter !== 'all') {
    list = list.filter(function (a) {
      return a.location === state.subFilter || a.section === state.subFilter;
    });
  }
  list.sort(function (a, b) {
    var sa = a.status ? 1 : 0;
    var sb = b.status ? 1 : 0;
    return sa - sb;
  });

  if (!list.length) {
    el.assetList.innerHTML = '<p class="empty">موردی برای نمایش نیست</p>';
    return;
  }
  var html = '';
  list.forEach(function (a) { html += cardHtml(a); });
  el.assetList.innerHTML = html;
}

function statusClass(s) {
  if (s === AppConfig.STATUS.CONFIRMED) return 'st-ok';
  if (s === AppConfig.STATUS.LOCATION) return 'st-loc';
  if (s === AppConfig.STATUS.REPAIR) return 'st-repair';
  if (s === AppConfig.STATUS.MISSING) return 'st-missing';
  return 'st-empty';
}

function cardHtml(a) {
  var cls = statusClass(a.status);
  var label = a.status || 'باقیمانده';
  var isConfirmed = a.status === AppConfig.STATUS.CONFIRMED;
  var html = '<div class="asset-card ' + cls + '" data-row="' + a.rowIndex + '">';
  html += '<div class="ac-head">';
  html += '<span class="ac-code">' + Utils.escapeHtml(a.code || '—') + '</span>';
  html += '<span class="ac-status ' + cls + '">' + Utils.escapeHtml(label) + '</span>';
  html += '</div>';
  html += '<div class="ac-name">' + Utils.escapeHtml(a.name || 'بدون نام') + '</div>';
  html += '<div class="ac-meta">ردیف: ' + Utils.escapeHtml(a.rowId || '—') + ' · ' + Utils.escapeHtml(a.location || '—')
    + (a.section ? ' · ' + Utils.escapeHtml(a.section) : '') + '</div>';
  if (a.auditNote) html += '<div class="ac-note">' + Utils.escapeHtml(a.auditNote) + '</div>';
  if (a.lastCheck) html += '<div class="ac-check">آخرین بررسی: ' + Utils.escapeHtml(a.lastCheck) + '</div>';
  html += '<div class="ac-actions">';
  if (!isConfirmed) html += '<button class="act act-confirm" data-act="confirm" data-row="' + a.rowIndex + '">تأیید</button>';
  html += '<button class="act act-discrepancy" data-act="discrepancy" data-row="' + a.rowIndex + '">مغایرت / تعمیر</button>';
  html += '</div>';
  html += '</div>';
  return html;
}

function handleQuickSubmit() {
  var code = Utils.normalizeAssetCode(el.inputAssetCode.value);
  el.inputAssetCode.value = '';
  if (!code) { el.inputAssetCode.focus(); return; }

  var matches = mergedAssets().filter(function (a) { return String(a.code) === code; });

  if (matches.length === 1) {
    var item = matches[0];
    if (item.status === AppConfig.STATUS.CONFIRMED) {
      Utils.beepLow();
      toast('این کالا قبلاً تأیید شده است', 'info');
    } else {
      confirmAsset(item);
    }
    focusQuickInput();
    return;
  }

  if (matches.length > 1) {
    openDuplicateModal(matches, code);
    return;
  }

  globalSearch(code);
}

function confirmAsset(item) {
  queueUpdate(item.rowIndex, AppConfig.STATUS.CONFIRMED, '');
  Utils.beep();
  Utils.vibrate(80);
  toast('تأیید شد', 'ok');
  renderDashboard();
}

function queueUpdate(rowIndex, status, note) {
  var id = 'u_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
  DB.addOp({ id: id, type: 'updateAudit', rowIndex: rowIndex, status: status, note: note || '' });
  DB.setOverride(rowIndex, { opId: id, status: status, note: note || '', lastCheck: Utils.jalaliNow() });
  updateSyncBadge();
}

function openDiscrepancy(item) {
  var types = [
    { v: AppConfig.STATUS.LOCATION, label: 'مغایرت مکانی' },
    { v: AppConfig.STATUS.REPAIR, label: 'نیازمند تعمیر' },
    { v: AppConfig.STATUS.MISSING, label: 'کسری / ناموجود' },
  ];
  var opts = '';
  types.forEach(function (t) {
    opts += '<option value="' + Utils.escapeHtml(t.v) + '">' + Utils.escapeHtml(t.label) + '</option>';
  });
  var body = '<div class="modal-title">ثبت مغایرت — کد ' + Utils.escapeHtml(item.code || '—') + '</div>'
    + '<div class="modal-name">' + Utils.escapeHtml(item.name || '') + '</div>'
    + '<label class="field-label">نوع مغایرت</label>'
    + '<select id="disc-type" class="select">' + opts + '</select>'
    + '<label class="field-label">یادداشت (اختیاری)</label>'
    + '<input id="disc-note" class="input" type="text" placeholder="مثلاً: در اتاق ۲ یافت شد">'
    + '<div class="modal-btns">'
    + '<button class="btn btn-secondary" data-close="1">انصراف</button>'
    + '<button class="btn btn-primary" id="disc-ok">ثبت مغایرت</button>'
    + '</div>';
  openModal(body, function () {
    qs('#disc-ok').addEventListener('click', function () {
      var type = qs('#disc-type').value;
      var note = qs('#disc-note').value.trim();
      closeModal();
      queueUpdate(item.rowIndex, type, note);
      Utils.beepLow();
      Utils.vibrate(120);
      toast('مغایرت ثبت شد', 'warn');
      renderDashboard();
    });
  });
}

function openDuplicateModal(items, code) {
  var html = '<div class="modal-title">کد تکراری: ' + Utils.escapeHtml(code) + '</div>'
    + '<p class="modal-sub">چند ردیف با این کد اموال وجود دارد. ردیف دقیق را انتخاب کنید:</p>'
    + '<div class="dup-list">';
  items.forEach(function (a) {
    html += '<button class="dup-item" data-row="' + a.rowIndex + '">'
      + '<span class="di-name">' + Utils.escapeHtml(a.name || 'بدون نام') + '</span>'
      + '<span class="di-meta">ردیف: ' + Utils.escapeHtml(a.rowId || '—') + ' · ' + Utils.escapeHtml(a.location || '—')
      + (a.custodian ? ' · ' + Utils.escapeHtml(a.custodian) : '') + '</span>'
      + '</button>';
  });
  html += '</div><div class="modal-btns"><button class="btn btn-secondary" data-close="1">انصراف</button></div>';
  openModal(html, function (root) {
    root.querySelectorAll('.dup-item').forEach(function (b) {
      b.addEventListener('click', function () {
        var rowIndex = Number(b.getAttribute('data-row'));
        var item = null;
        items.forEach(function (x) { if (Number(x.rowIndex) === rowIndex) item = x; });
        closeModal();
        if (!item) return;
        var inList = findByRow(rowIndex);
        if (inList) {
          if (inList.status === AppConfig.STATUS.CONFIRMED) {
            Utils.beepLow();
            toast('این ردیف قبلاً تأیید شده است', 'info');
          } else {
            confirmAsset(inList);
          }
        } else {
          openFoundElsewhereModal(item);
        }
      });
    });
  });
}

function globalSearch(code) {
  Api.searchAsset(code).then(function (res) {
    if (!res || !res.ok) {
      toast(res && res.error ? res.error : 'خطا در جستجو', 'error');
      return;
    }
    var items = (res.data && res.data.items) || [];
    if (!items.length) { openNotFoundModal(code); return; }
    var mine = items.filter(function (a) { return String(a.personnel) === String(state.personnel.code); });
    if (mine.length) { openDuplicateModal(items, code); return; }
    if (items.length === 1) openFoundElsewhereModal(items[0]);
    else openDuplicateModal(items, code);
  });
}

function openNotFoundModal(code) {
  var body = '<div class="modal-title">کد یافت نشد</div>'
    + '<div class="notfound-code" dir="ltr">' + Utils.escapeHtml(code) + '</div>'
    + '<p class="modal-sub gray">این کد در هیچ یک از ردیف های شیت اموال وجود ندارد.</p>'
    + '<div class="modal-btns"><button class="btn btn-primary" data-close="1">باشه</button></div>';
  openModal(body);
}

function openFoundElsewhereModal(item) {
  var a = item;
  var html = '<div class="modal-title warn-title">این کالا متعلق به این کد پرسنلی نیست</div>'
    + '<div class="modal-name">' + Utils.escapeHtml(a.name || 'بدون نام') + '</div>'
    + '<div class="owner-box">'
    + '<div>امین فعلی: <b>' + Utils.escapeHtml(a.custodian || '—') + '</b></div>'
    + '<div>محل اصلی: <b>' + Utils.escapeHtml(a.location || '—') + '</b></div>'
    + '<div>کد پرسنلی: <b dir="ltr">' + Utils.escapeHtml(a.personnel || '—') + '</b></div>'
    + '</div>'
    + '<div class="modal-btns col">'
    + '<button class="btn btn-green" id="btn-transfer">انتقال به این کد پرسنلی</button>'
    + '<button class="btn btn-warn" id="btn-discrepancy">ثبت مغایرت مکانی</button>'
    + '<button class="btn btn-secondary" data-close="1">انصراف</button>'
    + '</div>';
  openModal(html, function () {
    qs('#btn-transfer').addEventListener('click', function () { closeModal(); openTransferModal(a); });
    qs('#btn-discrepancy').addEventListener('click', function () {
      var note = 'مشاهده در محل «' + (state.personnel.location || '') + '» توسط ' + (state.personnel.name || state.personnel.code || '');
      closeModal();
      queueUpdate(a.rowIndex, AppConfig.STATUS.LOCATION, note);
      Utils.beepLow();
      Utils.vibrate(120);
      toast('مغایرت مکانی ثبت شد', 'warn');
      renderDashboard();
    });
  });
}

function openTransferModal(item) {
  var p = state.personnel;
  var locs = (p.locations && p.locations.length) ? p.locations : (p.location ? [p.location] : []);
  if (!locs.length) locs = ['—'];
  var opts = '';
  locs.forEach(function (l) {
    opts += '<option value="' + Utils.escapeHtml(l) + '">' + Utils.escapeHtml(l) + '</option>';
  });
  var html = '<div class="modal-title">انتقال اموال</div>'
    + '<div class="modal-name">' + Utils.escapeHtml(item.name || '') + ' (کد ' + Utils.escapeHtml(item.code || '—') + ')</div>'
    + '<p class="modal-sub">این اموال به کد پرسنلی <b dir="ltr">' + Utils.escapeHtml(p.code) + '</b> (' + Utils.escapeHtml(p.name || '') + ') منتقل می شود.</p>'
    + '<label class="field-label">محل استقرار جدید</label>'
    + '<select id="transfer-loc" class="select">' + opts + '</select>'
    + '<div class="modal-btns">'
    + '<button class="btn btn-secondary" data-close="1">انصراف</button>'
    + '<button class="btn btn-green" id="btn-transfer-ok">تأیید انتقال</button>'
    + '</div>';
  openModal(html, function () {
    qs('#btn-transfer-ok').addEventListener('click', function () {
      doTransfer(item, qs('#transfer-loc').value);
    });
  });
}

function doTransfer(item, location) {
  var p = state.personnel;
  var id = 't_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
  DB.addOp({
    id: id,
    type: 'transferCustodian',
    rowIndex: item.rowIndex,
    custodianCode: p.code,
    custodianName: p.name || '',
    costCenter: p.costCenter || '',
    location: (location && location !== '—') ? location : (p.location || ''),
  });
  var newItem = {};
  Object.keys(item).forEach(function (k) { newItem[k] = item[k]; });
  newItem.custodian = p.name || '';
  newItem.personnel = p.code;
  newItem.costCenter = p.costCenter || item.costCenter || '';
  newItem.location = (location && location !== '—') ? location : (p.location || '');
  newItem.status = AppConfig.STATUS.CONFIRMED;
  newItem.auditNote = 'انتقال به ' + (p.name || p.code || '');
  newItem.lastCheck = Utils.jalaliNow();
  DB.setAddedAsset(item.rowIndex, newItem);
  DB.setOverride(item.rowIndex, { opId: id, status: AppConfig.STATUS.CONFIRMED, note: newItem.auditNote, lastCheck: newItem.lastCheck });
  closeModal();
  Utils.beep();
  Utils.vibrate(100);
  toast('انتقال ثبت شد (در صف همگام سازی)', 'ok');
  renderDashboard();
}

async function sync() {
  var ops = DB.getPending();
  if (!ops.length) { toast('همه تغییرات ذخیره شده اند', 'info'); return; }
  if (!Utils.isOnline()) { toast('آفلاین هستید. اتصال اینترنت را بررسی کنید.', 'error'); return; }
  if (state.syncing) return;
  state.syncing = true;
  updateSyncBadge();

  var updates = [];
  var transfers = [];
  ops.forEach(function (o) {
    if (o.type === 'updateAudit') updates.push({ rowIndex: o.rowIndex, status: o.status, note: o.note });
    else if (o.type === 'transferCustodian') transfers.push(o);
  });

  var acked = [];
  var error = null;
  try {
    if (updates.length) {
      var res = await Api.updateAudit(updates);
      if (res && res.ok) {
        ops.forEach(function (o) { if (o.type === 'updateAudit') acked.push(o.id); });
      } else {
        throw new Error(res && res.error ? res.error : 'خطا در ذخیره');
      }
    }
    for (var i = 0; i < transfers.length; i++) {
      var t = transfers[i];
      var r2 = await Api.transferCustodian({
        rowIndex: t.rowIndex,
        custodianCode: t.custodianCode,
        custodianName: t.custodianName,
        costCenter: t.costCenter,
        location: t.location,
      });
      if (r2 && r2.ok) acked.push(t.id);
      else throw new Error(r2 && r2.error ? r2.error : 'خطا در انتقال');
    }
  } catch (err) {
    error = err;
  }
  finalizeSync(acked, transfers, error);
}

function finalizeSync(acked, transfers, error) {
  var overrides = DB.getOverrides();
  var added = DB.getAdded();
  var pending = DB.getPending();

  if (state.personnel) {
    pending.forEach(function (o) {
      if (acked.indexOf(o.id) < 0) return;
      if (o.type === 'updateAudit') {
        var item = findByRowInServer(o.rowIndex);
        if (item) {
          item.status = o.status;
          item.auditNote = o.note || '';
          var ov = overrides[String(o.rowIndex)];
          item.lastCheck = (ov && ov.lastCheck) ? ov.lastCheck : (item.lastCheck || '');
        }
      } else if (o.type === 'transferCustodian') {
        var addedItem = added[String(o.rowIndex)];
        if (addedItem) {
          var exists = findByRowInServer(o.rowIndex);
          if (exists) copyInto(exists, addedItem);
          else state.assets.push(addedItem);
        }
      }
    });
  }

  var overridesToRemove = [];
  var addedToRemove = [];
  acked.forEach(function (id) {
    Object.keys(overrides).forEach(function (k) {
      if (overrides[k].opId === id) overridesToRemove.push(k);
    });
  });
  transfers.forEach(function (t) {
    if (acked.indexOf(t.id) >= 0) addedToRemove.push(t.rowIndex);
  });

  DB.removeOps(acked);
  DB.removeOverrides(overridesToRemove);
  DB.removeAdded(addedToRemove);

  state.syncing = false;
  updateSyncBadge();

  if (error) {
    toast('همگام سازی ناتمام: ' + error.message, 'error');
  } else {
    Utils.beep();
    Utils.vibrate(80);
    toast('با موفقیت در گوگل شیت ذخیره شد', 'ok');
    if (state.personnel) refreshFromServer(true);
  }
  if (state.personnel) {
    DB.setAssetsCache(state.personnel.code, { items: state.assets, savedAt: Date.now() });
    buildSubFilter();
    renderDashboard();
  }
}

function refreshFromServer(silent) {
  if (!state.personnel) return;
  Api.getByPersonnel(state.personnel.code).then(function (res) {
    if (res && res.ok && res.data) {
      state.assets = res.data.items || [];
      DB.setAssetsCache(state.personnel.code, { items: state.assets, savedAt: Date.now() });
      buildSubFilter();
      renderDashboard();
    }
  });
}

function updateSyncBadge() {
  var n = DB.pendingCount();
  if (el.syncCount) el.syncCount.textContent = n;
  if (el.btnSyncBadge) el.btnSyncBadge.hidden = (n === 0);
  if (el.syncBarText) el.syncBarText.textContent = n + ' تغییر ارسال نشده';
  if (el.btnSync) {
    el.btnSync.disabled = state.syncing;
    el.btnSync.textContent = state.syncing ? 'در حال ذخیره...' : 'ذخیره در گوگل شیت (Sync)';
  }
}

function openModal(html, onReady) {
  el.modalRoot.innerHTML = '<div class="overlay"><div class="modal">' + html + '</div></div>';
  var overlay = el.modalRoot.querySelector('.overlay');
  overlay.addEventListener('click', function (e) {
    if (e.target === overlay) closeModal();
  });
  el.modalRoot.querySelectorAll('[data-close]').forEach(function (b) {
    b.addEventListener('click', closeModal);
  });
  if (onReady) onReady(el.modalRoot);
}

function closeModal() {
  el.modalRoot.innerHTML = '';
}

function toast(msg, type) {
  var div = document.createElement('div');
  div.className = 'toast ' + (type || '');
  div.textContent = msg;
  el.toastRoot.appendChild(div);
  setTimeout(function () { div.classList.add('show'); }, 10);
  setTimeout(function () {
    div.classList.remove('show');
    setTimeout(function () { if (div.parentNode) div.parentNode.removeChild(div); }, 300);
  }, 2600);
}

init();
