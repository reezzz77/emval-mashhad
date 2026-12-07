/**
 * تست آفلاین Code.gs با استاب سرویس‌های Apps Script.
 * اجرا: node emval-pwa/tools/test-codegs.js
 */
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var SHEET_NAME = 'اموال';
var values = [
  ['ردیف', 'کد اموال', 'نام کالا', 'امین اموال', 'کد پرسنلی', 'مرکز هزینه', 'محل استقرار', 'بخش', 'وضعیت', 'یادداشت', 'آخرین بررسی'],
  ['1', '1001', 'لپ‌تاپ', 'رضا احمدی', '6004', 'IT-01', 'اتاق ۲', 'فنی', 'تأیید شده', '', ''],
  ['2', '1002', 'مانیتور', 'رضا احمدی', '6004', 'IT-01', 'اتاق ۲', 'فنی', '', '', ''],
  ['3', '1003', 'صندلی', 'مریم کریمی', '7001', 'ADM-02', 'اتاق ۵', 'اداری', 'نیازمند تعمیر', '', ''],
  ['4', '1004', 'کیبورد', 'مریم کریمی', '7001', 'ADM-02', 'اتاق ۵', 'اداری', '', '', ''],
  ['5', '', '', '', '', '', '', '', '', '', ''],
];

function makeSheet() {
  return {
    getName: function () { return SHEET_NAME; },
    getLastColumn: function () { return 11; },
    getDataRange: function () { return { getValues: function () { return values.map(function (r) { return r.slice(); }); } }; },
    getRange: function (r, c) {
      return {
        getValues: function () { return [values[r - 1].slice()]; },
        setValue: function (v) { values[r - 1][c - 1] = v; return this; },
        setValues: function (m) { return this; },
        setFontWeight: function () { return this; },
        setBackground: function () { return this; },
        setFontColor: function () { return this; },
      };
    },
    setFrozenRows: function () {},
    autoResizeColumns: function () {},
  };
}

var sheet = makeSheet();
var sandbox = {
  console: console,
  Date: Date,
  JSON: JSON,
  String: String,
  Number: Number,
  Object: Object,
  Array: Array,
  Math: Math,
  RegExp: RegExp,
  SpreadsheetApp: { getActiveSpreadsheet: function () { return { getSheets: function () { return [sheet]; }, getSheetByName: function () { return sheet; } }; } },
  ContentService: {
    MimeType: { JSON: 'application/json' },
    createTextOutput: function (s) { return { body: s, setMimeType: function () { return this; } }; },
  },
  LockService: { getScriptLock: function () { return { tryLock: function () { return true; }, releaseLock: function () {} }; } },
  Utilities: {
    formatDate: function (d, tz, fmt) {
      var p = function (n) { return (n < 10 ? '0' : '') + n; };
      var map = {
        'yyyy/MM/dd HH:mm': d.getFullYear() + '/' + p(d.getMonth() + 1) + '/' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()),
        'yyyy-MM-dd-HH-mm': d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '-' + p(d.getHours()) + '-' + p(d.getMinutes()),
      };
      return map[fmt] || '';
    },
  },
};
sandbox.self = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8'), sandbox);

var pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra ? ' → ' + JSON.stringify(extra) : '')); }
}

function get(params) {
  var out = sandbox.doGet({ parameter: params || {} });
  return JSON.parse(out.body);
}
function post(body, raw) {
  var out = sandbox.doPost({ parameter: {}, postData: { contents: raw !== undefined ? raw : JSON.stringify(body) } });
  return JSON.parse(out.body);
}

console.log('\nhealth');
var h = get({ action: 'health' });
check('ok=true', h.ok === true, h);
check('rows=4', h.data && h.data.rows === 4, h.data && h.data.rows);
check('ستون‌ها شناسایی شدند', h.data.columns.indexOf('personnel') >= 0 && h.data.columns.indexOf('auditNote') >= 0, h.data.columns);

console.log('\nlistCustodians');
var lc = get({ action: 'listCustodians' });
check('دو امین', lc.ok && lc.data.length === 2, lc.data && lc.data.length);
var c6004 = (lc.data || []).filter(function (c) { return c.code === '6004'; })[0];
check('total/checked', c6004 && c6004.total === 2 && c6004.checked === 1, c6004);
check('name/location', c6004 && c6004.name === 'رضا احمدی' && c6004.location === 'اتاق ۲', c6004);

console.log('\ngetByPersonnel');
var gp = get({ action: 'getByPersonnel', code: '6004' });
check('دو آیتم', gp.ok && gp.data.items.length === 2, gp.data && gp.data.items.length);
check('rowIndex واقعی شیت', gp.data.items[0].rowIndex === 2 && gp.data.items[1].rowIndex === 3, gp.data.items.map(function (i) { return i.rowIndex; }));
check('فیلدهای آیتم', gp.data.items[0].code === '1001' && gp.data.items[0].personnel === '6004' && gp.data.items[0].section === 'فنی', gp.data.items[0]);
var gpFa = get({ action: 'getByPersonnel', code: '۶۰۰۴' });
check('رقم فارسی', gpFa.ok && gpFa.data.items.length === 2, gpFa.ok);
var gpNo = get({ action: 'getByPersonnel', code: '9999' });
check('کد بدون اموال → خطا', gpNo.ok === false && /9999/.test(gpNo.error), gpNo);

console.log('\nsearchAsset');
var sa = get({ action: 'searchAsset', code: '1003' });
check('پیدا شد', sa.ok && sa.data.items.length === 1 && sa.data.items[0].name === 'صندلی', sa.data);
var saNo = get({ action: 'searchAsset', code: '8888' });
check('خالی برای کد ناموجود', saNo.ok && saNo.data.items.length === 0, saNo);

console.log('\nupdateAudit');
var ua = post({ action: 'updateAudit', changes: [{ rowIndex: 3, status: 'تأیید شده', note: 'بررسی شد' }] });
check('updated=1', ua.ok && ua.data.updated === 1, ua);
check('وضعیت نوشته شد', values[2][8] === 'تأیید شده', values[2][8]);
check('یادداشت نوشته شد', values[2][9] === 'بررسی شد', values[2][9]);
check('آخرین بررسی پر شد', String(values[2][10]).length > 8, values[2][10]);
var uaBad = post({ action: 'updateAudit', changes: [{ rowIndex: 999, status: 'تأیید شده' }] });
check('ردیف ناموجود skip', uaBad.ok && uaBad.data.updated === 0 && uaBad.data.skipped[0] === 999, uaBad);

console.log('\ntransferCustodian');
var tr = post({ action: 'transferCustodian', rowIndex: 4, custodianCode: '6004', custodianName: 'رضا احمدی', costCenter: 'IT-01', location: 'اتاق ۲' });
check('ok', tr.ok === true, tr);
check('امین عوض شد', values[3][3] === 'رضا احمدی', values[3][3]);
check('کد پرسنلی عوض شد', String(values[3][4]) === '6004', values[3][4]);
check('وضعیت تأیید شد', values[3][8] === 'تأیید شده', values[3][8]);
var trBad = post({ action: 'transferCustodian', rowIndex: 500, custodianCode: '6004' });
check('ردیف ناموجود → خطا', trBad.ok === false, trBad);

console.log('\nخطاها');
var badJson = post(null, '{not json');
check('JSON خراب', badJson.ok === false && /JSON/.test(badJson.error), badJson);
var unknown = get({ action: 'nope' });
check('اکشن ناشناخته', unknown.ok === false && /ناشناخته/.test(unknown.error), unknown);

console.log('\n' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
