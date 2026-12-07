/**
 * اموال گردانی مشهد — بک‌اند Google Apps Script (فاز ۱)
 * نسخه: 1.0.0
 *
 * نصب:
 *   1) شیت اموال را باز کنید ← Extensions ← Apps Script
 *   2) کل محتوای Code.gs را با این فایل جایگزین کنید و ذخیره کنید
 *   3) Deploy ← New deployment ← Web app
 *        Execute as: Me
 *        Who has access: Anyone
 *   4) آدرس .../exec را در تنظیمات اپ وارد کنید
 *
 * ستون‌های شیت با نام فارسی/انگلیسی خودکار شناسایی می‌شوند (نگاشت پایین).
 * ردیف هدر باید ردیف ۱ باشد و ردیف‌های داده از ردیف ۲ شروع شوند.
 */

var CONFIG = {
  VERSION: '1.0.0',
  SHEET_NAME: '',          // خالی = اولین شیت
  HEADER_ROW: 1,
  STATUS: {
    CONFIRMED: 'تأیید شده',
    LOCATION: 'مغایرت مکانی',
    REPAIR: 'نیازمند تعمیر',
    MISSING: 'کسری / ناموجود'
  },
  // اگر پر شود، هر درخواست باید پارامتر token با همین مقدار داشته باشد
  TOKEN: '',
  DEBUG: false
};

var FIELDS = [
  { key: 'rowId', aliases: ['ردیف', 'شماره ردیف', 'شماره', 'سریال', 'rowid', 'row', 'rowno', 'no', 'id'] },
  { key: 'personnel', aliases: ['کد پرسنلی', 'کد پرسنل', 'شماره پرسنلی', 'کد کارمند', 'کد پرسنلی امین', 'personnelcode', 'personnel', 'staffcode', 'staff', 'employeecode'] },
  { key: 'custodian', aliases: ['امین اموال', 'نام امین', 'امین', 'مالک', 'تحویل گیرنده', 'custodian', 'holder', 'owner'] },
  { key: 'code', aliases: ['کد اموال', 'کد کالا', 'کد دارایی', 'کد ثابت', 'پلاک', 'assetcode', 'asset', 'code', 'tag', 'plaque'] },
  { key: 'name', aliases: ['نام کالا', 'شرح کالا', 'نوع کالا', 'نام', 'شرح', 'name', 'item', 'description', 'desc'] },
  { key: 'costCenter', aliases: ['مرکز هزینه', 'مرکز هزینه', 'costcenter', 'cost center', 'cc'] },
  { key: 'location', aliases: ['محل استقرار', 'محل', 'اتاق', 'مکان', 'location', 'room', 'place'] },
  { key: 'section', aliases: ['بخش', 'واحد', 'دپارتمان', 'section', 'unit', 'department'] },
  { key: 'status', aliases: ['وضعیت', 'وضعیت بررسی', 'وضعیت اموال', 'status', 'state'] },
  { key: 'auditNote', aliases: ['یادداشت', 'یادداشت بررسی', 'توضیحات', 'ملاحظات', 'note', 'notes', 'comment'] },
  { key: 'lastCheck', aliases: ['آخرین بررسی', 'تاریخ بررسی', 'آخرین بازدید', 'lastcheck', 'last check', 'checkedat', 'date'] }
];

var STATUSES = [CONFIG.STATUS.CONFIRMED, CONFIG.STATUS.LOCATION, CONFIG.STATUS.REPAIR, CONFIG.STATUS.MISSING];

/* ------------------------------ ورودی‌ها ------------------------------ */

function doGet(e) {
  return handle_(e, 'GET');
}

function doPost(e) {
  return handle_(e, 'POST');
}

function handle_(e, method) {
  var params = (e && e.parameter) || {};
  var body = {};
  if (method === 'POST' && e && e.postData && e.postData.contents) {
    try { body = JSON.parse(e.postData.contents) || {}; }
    catch (err) { return fail_('بدنهٔ درخواست JSON معتبر نیست'); }
  }
  var req = {};
  Object.keys(params).forEach(function (k) { req[k] = params[k]; });
  Object.keys(body).forEach(function (k) { req[k] = body[k]; });
  var action = String(req.action || '').trim();

  try {
    if (CONFIG.TOKEN && String(req.token || '') !== CONFIG.TOKEN) {
      return fail_('توکن نامعتبر است');
    }
    switch (action) {
      case 'health': return ok_(health_());
      case 'listCustodians': return ok_(listCustodians_());
      case 'getByPersonnel': return ok_(getByPersonnel_(req.code));
      case 'searchAsset': return ok_(searchAsset_(req.code));
      case 'updateAudit': return updateAudit_(req.changes);
      case 'transferCustodian': return transferCustodian_(req);
      default: return fail_('اکشن ناشناخته: ' + (action || '(خالی)'));
    }
  } catch (err) {
    return fail_(String((err && err.message) || err));
  }
}

/* ------------------------------ پاسخ‌ها ------------------------------ */

function ok_(data) { return out_({ ok: true, data: data }); }
function fail_(msg) { return out_({ ok: false, error: String(msg || 'خطای ناشناخته') }); }

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ------------------------------ شیت ------------------------------ */

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('شیت فعال پیدا نشد — اسکریپت باید به شیت وصل باشد');
  var sh = CONFIG.SHEET_NAME ? ss.getSheetByName(CONFIG.SHEET_NAME) : null;
  if (!sh) sh = ss.getSheets()[0];
  if (!sh) throw new Error('هیچ شیتی وجود ندارد');
  return sh;
}

function norm_(s) {
  return String(s === null || s === undefined ? '' : s)
    .toLowerCase()
    .replace(/[\u200c\u200e\u200f]/g, ' ')
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[()[\]{}:;،,.\/_\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildCols_(headers) {
  var normalized = headers.map(norm_);
  var cols = {};
  var used = {};
  FIELDS.forEach(function (f) {
    for (var i = 0; i < f.aliases.length; i++) {
      var a = norm_(f.aliases[i]);
      for (var c = 0; c < normalized.length; c++) {
        if (used[c]) continue;
        if (normalized[c] === a) {
          cols[f.key] = c;
          used[c] = true;
          return;
        }
      }
    }
  });
  return cols;
}

function readTable_() {
  var sh = getSheet_();
  var values = sh.getDataRange().getValues();
  if (!values || values.length < CONFIG.HEADER_ROW) throw new Error('شیت خالی است');
  var headers = values[CONFIG.HEADER_ROW - 1];
  var cols = buildCols_(headers);
  if (cols.code === undefined && cols.name === undefined) {
    throw new Error('ستون «کد اموال» یا «نام کالا» در ردیف هدر پیدا نشد');
  }
  var rows = [];
  for (var r = CONFIG.HEADER_ROW; r < values.length; r++) {
    var raw = values[r];
    if (!raw || raw.join('').trim() === '') continue;
    var item = { rowIndex: r + 1 };
    Object.keys(cols).forEach(function (key) {
      var v = raw[cols[key]];
      item[key] = (v === null || v === undefined) ? '' : v;
    });
    // ردیف‌هایی که نه کد دارند نه نام، داده نیستند (ردیف‌های آماده/خالی)
    if (String(item.code || '').trim() === '' && String(item.name || '').trim() === '') continue;
    if (Object.prototype.toString.call(item.rowId) === '[object Date]') {
      item.rowId = formatDate_(item.rowId);
    }
    if (Object.prototype.toString.call(item.lastCheck) === '[object Date]') {
      item.lastCheck = formatDate_(item.lastCheck);
    }
    rows.push(item);
  }
  return { sheet: sh, headers: headers, cols: cols, rows: rows };
}

/* ------------------------------ اکشن‌ها ------------------------------ */

function health_() {
  var t = readTable_();
  return {
    time: new Date().toISOString(),
    version: CONFIG.VERSION,
    sheet: t.sheet.getName(),
    rows: t.rows.length,
    columns: Object.keys(t.cols)
  };
}

function listCustodians_() {
  var t = readTable_();
  var map = {};
  var order = [];
  t.rows.forEach(function (it) {
    var code = canon_(it.personnel);
    if (!code) return;
    if (!map[code]) {
      map[code] = {
        code: code,
        name: String(it.custodian || ''),
        location: String(it.location || ''),
        total: 0,
        checked: 0
      };
      order.push(code);
    }
    map[code].total++;
    if (String(it.status || '') === CONFIG.STATUS.CONFIRMED) map[code].checked++;
    if (!map[code].name && it.custodian) map[code].name = String(it.custodian);
    if (!map[code].location && it.location) map[code].location = String(it.location);
  });
  return order.map(function (c) { return map[c]; });
}

function getByPersonnel_(code) {
  var want = canon_(code);
  if (!want) return { items: [] };
  var t = readTable_();
  var items = t.rows.filter(function (it) { return canon_(it.personnel) === want; });
  if (!items.length) {
    throw new Error('برای کد پرسنلی ' + want + ' اموالی ثبت نشده است');
  }
  return { items: items };
}

function searchAsset_(code) {
  var want = canon_(code);
  if (!want) return { items: [] };
  var t = readTable_();
  var items = t.rows.filter(function (it) { return canon_(it.code) === want; });
  return { items: items };
}

function updateAudit_(changes) {
  if (!changes || !changes.length) return ok_({ updated: 0 });
  var t = readTable_();
  if (t.cols.status === undefined) return fail_('ستون «وضعیت» در شیت پیدا نشد');
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return fail_('شیت در حال استفاده است — دوباره تلاش کنید');
  var updated = 0;
  var skipped = [];
  try {
    var now = jalaliNow_();
    changes.forEach(function (ch) {
      var rowIndex = Number(ch && ch.rowIndex);
      var row = findRow_(t, rowIndex);
      if (!row) { skipped.push(rowIndex); return; }
      var status = String(ch.status || '').trim();
      if (status && STATUSES.indexOf(status) < 0) status = CONFIG.STATUS.CONFIRMED;
      t.sheet.getRange(rowIndex, t.cols.status + 1).setValue(status || CONFIG.STATUS.CONFIRMED);
      if (t.cols.auditNote !== undefined) {
        t.sheet.getRange(rowIndex, t.cols.auditNote + 1).setValue(String(ch.note || ''));
      }
      if (t.cols.lastCheck !== undefined) {
        t.sheet.getRange(rowIndex, t.cols.lastCheck + 1).setValue(now);
      }
      row.status = status;
      row.lastCheck = now;
      updated++;
    });
  } finally {
    lock.releaseLock();
  }
  return ok_({ updated: updated, skipped: skipped });
}

function transferCustodian_(req) {
  var rowIndex = Number(req.rowIndex);
  if (!rowIndex) return fail_('rowIndex لازم است');
  var t = readTable_();
  if (t.cols.custodian === undefined) return fail_('ستون «امین اموال» در شیت پیدا نشد');
  var row = findRow_(t, rowIndex);
  if (!row) return fail_('ردیف ' + rowIndex + ' در شیت پیدا نشد');

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return fail_('شیت در حال استفاده است — دوباره تلاش کنید');
  try {
    var now = jalaliNow_();
    var name = String(req.custodianName || '');
    var code = canon_(req.custodianCode);
    t.sheet.getRange(rowIndex, t.cols.custodian + 1).setValue(name);
    if (t.cols.personnel !== undefined && code) {
      t.sheet.getRange(rowIndex, t.cols.personnel + 1).setValue(code);
    }
    if (t.cols.costCenter !== undefined && req.costCenter) {
      t.sheet.getRange(rowIndex, t.cols.costCenter + 1).setValue(String(req.costCenter));
    }
    if (t.cols.location !== undefined && req.location) {
      t.sheet.getRange(rowIndex, t.cols.location + 1).setValue(String(req.location));
    }
    if (t.cols.status !== undefined) {
      t.sheet.getRange(rowIndex, t.cols.status + 1).setValue(CONFIG.STATUS.CONFIRMED);
    }
    if (t.cols.auditNote !== undefined) {
      t.sheet.getRange(rowIndex, t.cols.auditNote + 1).setValue('انتقال به ' + (name || code));
    }
    if (t.cols.lastCheck !== undefined) {
      t.sheet.getRange(rowIndex, t.cols.lastCheck + 1).setValue(now);
    }
  } finally {
    lock.releaseLock();
  }
  return ok_({ rowIndex: rowIndex });
}

function findRow_(t, rowIndex) {
  for (var i = 0; i < t.rows.length; i++) {
    if (Number(t.rows[i].rowIndex) === Number(rowIndex)) return t.rows[i];
  }
  return null;
}

/* ------------------------------ کمکی ------------------------------ */

function canon_(v) {
  if (v === null || v === undefined) return '';
  var s = String(v)
    .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
    .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); })
    .replace(/[\s\u200c]+/g, '')
    .trim();
  if (/^\d+\.0+$/.test(s)) s = s.replace(/\.0+$/, '');
  return s;
}

function formatDate_(d) {
  return Utilities.formatDate(d, 'Asia/Tehran', 'yyyy/MM/dd HH:mm');
}

function jalaliNow_() {
  var d = new Date();
  var g = Utilities.formatDate(d, 'Asia/Tehran', 'yyyy-MM-dd-HH-mm').split('-');
  var j = toJalali_(Number(g[0]), Number(g[1]), Number(g[2]));
  return j[0] + '/' + pad2_(j[1]) + '/' + pad2_(j[2]) + ' ' + g[3] + ':' + g[4];
}

function pad2_(n) { return (n < 10 ? '0' : '') + n; }

function toJalali_(gy, gm, gd) {
  var gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  var gy2 = (gm > 2) ? (gy + 1) : gy;
  var days = 355666 + (365 * gy) + Math.floor((gy2 + 3) / 4)
    - Math.floor((gy2 + 99) / 100) + Math.floor((gy2 + 399) / 400) + gd + gdm[gm - 1];
  var jy = -1595 + (33 * Math.floor(days / 12053));
  days = days % 12053;
  jy += 4 * Math.floor(days / 1461);
  days = days % 1461;
  if (days > 365) {
    jy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  var jm, jd;
  if (days < 186) {
    jm = 1 + Math.floor(days / 31);
    jd = 1 + (days % 31);
  } else {
    jm = 7 + Math.floor((days - 186) / 30);
    jd = 1 + ((days - 186) % 30);
  }
  return [jy, jm, jd];
}

/* ------------------------------ راه‌اندازی شیت خالی ------------------------------ */

/**
 * یک‌بار از داخل ویرایشگر Apps Script اجرا کنید تا هدرها ساخته شوند.
 * فقط روی شیت خالی یا شیتی که ردیف اولش خالی است کار می‌کند.
 */
function setupSheet() {
  var sh = getSheet_();
  var first = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0];
  var hasHeader = first.join('').trim() !== '';
  if (hasHeader) {
    throw new Error('شیت از قبل هدر دارد — برای جلوگیری از خرابی کار متوقف شد');
  }
  var headers = ['ردیف', 'کد اموال', 'نام کالا', 'امین اموال', 'کد پرسنلی',
    'مرکز هزینه', 'محل استقرار', 'بخش', 'وضعیت', 'یادداشت', 'آخرین بررسی'];
  sh.getRange(1, 1, 1, headers.length)
    .setValues([headers])
    .setFontWeight('bold')
    .setBackground('#1e293b')
    .setFontColor('#ffffff');
  sh.setFrozenRows(1);
  sh.autoResizeColumns(1, headers.length);
  return 'هدرها ساخته شد: ' + headers.join(' | ');
}
