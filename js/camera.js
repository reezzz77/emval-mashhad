/* اسکنر اموال — بارکد اول، OCR دوم
 * مسیر: دوربین/گالری ← بارکد (BarcodeDetector) ← OCR عددی ← تطبیق با کدهای شناخته‌شده
 */
var Camera = {
  _worker: null,
  _busy: false,

  init: function () {
    var btn = document.getElementById('btn-camera');
    var fileInput = document.getElementById('input-camera');
    if (!btn || !fileInput) return;
    btn.addEventListener('click', function () { fileInput.click(); });
    fileInput.addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      Camera.handle(file);
    });
  },

  handle: function (file) {
    if (!file.type || file.type.indexOf('image/') !== 0) {
      Camera.notify('فایل تصویر انتخاب کنید', 'error');
      return;
    }
    var reader = new FileReader();
    reader.onload = function () { Camera.show(reader.result); };
    reader.readAsDataURL(file);
  },

  show: function (dataUrl) {
    var html = ''
      + '<div class="cam-title">اسکن کد اموال</div>'
      + '<img class="cam-img" src="' + dataUrl + '" alt="عکس">'
      + '<div class="cam-status" id="cam-status">در حال پردازش...</div>'
      + '<input id="cam-code" class="cam-input" type="tel" inputmode="numeric" dir="ltr" placeholder="کد اموال">'
      + '<div class="cam-cands" id="cam-cands"></div>'
      + '<div class="modal-btns">'
      + '<button class="btn btn-secondary" id="cam-cancel">انصراف</button>'
      + '<button class="btn btn-primary" id="cam-ok">ثبت</button>'
      + '</div>';
    if (typeof openModal === 'function') {
      openModal(html, function () {
        document.getElementById('cam-cancel').addEventListener('click', closeModal);
        document.getElementById('cam-ok').addEventListener('click', function () {
          var code = Camera.norm(document.getElementById('cam-code').value);
          if (!code) { Camera.notify('کدی وارد نشد', 'error'); return; }
          closeModal();
          Camera.apply(code);
        });
        var inp = document.getElementById('cam-code');
        inp.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') { e.preventDefault(); document.getElementById('cam-ok').click(); }
        });
        Camera.scan(dataUrl);
      });
    }
  },

  scan: async function (dataUrl) {
    try {
      Camera.status('بارکد بررسی می‌شود...');
      var bc = await Camera.detectBarcode(dataUrl);
      if (bc) {
        var knownBc = Camera.bestMatch(bc, Camera.knownCodes());
        if (knownBc.score >= 100) {
          Camera.status('بارکد خوانده شد: ' + bc + ' — تأیید شد', 'ok');
          setTimeout(function () { Camera.applyCode(bc); }, 350);
          return;
        }
        Camera.fill(bc);
        Camera.status('بارکد خوانده شد — اگر درست است «ثبت» را بزنید', 'ok');
        return;
      }

      Camera.status('بارکد پیدا نشد — خواندن متن...');
      var text = await Camera.ocr(dataUrl);
      var cands = Camera.candidates(text);
      if (!cands.length) {
        Camera.status('کد خوانده نشد — لطفاً دستی وارد کنید یا عکس واضح‌تری بگیرید', 'warn');
        return;
      }
      // دقیقاً یکی از کدهای خودش: تأیید فوری
      if (cands[0].score >= 100 || (cands.length === 1 && cands[0].score >= 85)) {
        Camera.status('کد شناسایی شد: ' + cands[0].code, 'ok');
        setTimeout(function () { Camera.applyCode(cands[0].code); }, 350);
        return;
      }
      Camera.fill(cands[0].code);
      Camera.chips(cands);
      Camera.status('حدس: ' + cands[0].code + ' — یکی از گزینه‌ها را بزنید یا اصلاح کنید', 'warn');
    } catch (e) {
      Camera.status('خطا در پردازش تصویر — کد را دستی وارد کنید', 'warn');
    }
  },

  /* ---------- بارکد ---------- */

  detectBarcode: async function (dataUrl) {
    try {
      if (!('BarcodeDetector' in window)) return '';
      var formats = ['code_128', 'code_39', 'code_93', 'codabar', 'itf',
        'ean_13', 'ean_8', 'upc_a', 'upc_e', 'qr_code', 'data_matrix', 'pdf417'];
      var supported = [];
      try { supported = await BarcodeDetector.getSupportedFormats(); } catch (e) { supported = formats; }
      var use = formats.filter(function (f) { return supported.indexOf(f) >= 0; });
      if (!use.length) return '';
      var det = new BarcodeDetector({ formats: use });
      var img = await Camera.loadImage(dataUrl);
      var results = await det.detect(img);
      if (!results || !results.length) return '';
      var best = '';
      for (var i = 0; i < results.length; i++) {
        var code = Camera.norm(results[i].rawValue || '');
        if (code && code.length > best.length) best = code;
      }
      return best;
    } catch (e) {
      return '';
    }
  },

  loadImage: function (dataUrl) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = reject;
      img.src = dataUrl;
    });
  },

  /* ---------- OCR ---------- */

  prep: function (img, opts) {
    var maxW = 1800;
    var scale = Math.min(maxW / (img.width || 1), 2.5);
    if (!(scale > 0)) scale = 1;
    var w = Math.max(1, Math.round((img.width || 1) * scale));
    var h = Math.max(1, Math.round((img.height || 1) * scale));
    var cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    var ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    try {
      var d = ctx.getImageData(0, 0, w, h);
      var p = d.data;
      // خاکستری + کشش کنتراست + آستانه
      var min = 255, max = 0, i, g;
      var gray = new Uint8ClampedArray(w * h);
      for (i = 0; i < p.length; i += 4) {
        g = (p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114) | 0;
        gray[i / 4] = g;
        if (g < min) min = g;
        if (g > max) max = g;
      }
      var span = Math.max(1, max - min);
      for (i = 0; i < gray.length; i++) {
        var v = ((gray[i] - min) * 255) / span;
        if (opts && opts.threshold) v = v >= (opts.threshold || 150) ? 255 : 0;
        var idx = i * 4;
        p[idx] = p[idx + 1] = p[idx + 2] = v;
        p[idx + 3] = 255;
      }
      ctx.putImageData(d, 0, 0);
    } catch (e) {}
    return cv;
  },

  ocr: async function (dataUrl) {
    if (typeof Tesseract === 'undefined') return '';
    var img = await Camera.loadImage(dataUrl);
    var variants = [Camera.prep(img, null), Camera.prep(img, { threshold: 150 })];
    var worker = await Camera.getWorker();
    var text = '';
    for (var i = 0; i < variants.length; i++) {
      try {
        var res = await worker.recognize(variants[i]);
        text += ' ' + ((res && res.data && res.data.text) || '');
      } catch (e) {}
      if (/\d{4,}/.test(text)) break;
    }
    return text;
  },

  getWorker: async function () {
    if (Camera._worker) return Camera._worker;
    var w = await Tesseract.createWorker('eng', 1, {
      workerPath: 'vendor/tesseract/worker.min.js',
      corePath: 'vendor/tesseract/tesseract-core-simd.wasm.js',
      langPath: 'vendor/tesseract/',
      legacyCore: false,
      legacyLang: false,
    });
    try {
      await w.setParameters({
        tessedit_char_whitelist: '0123456789-',
        tessedit_pageseg_mode: '6',
        preserve_interword_spaces: '1',
      });
    } catch (e) {}
    Camera._worker = w;
    return w;
  },

  /* ---------- تطبیق کاندیدها ---------- */

  knownCodes: function () {
    var out = [];
    try {
      if (typeof mergedAssets === 'function') {
        mergedAssets().forEach(function (a) { if (a && a.code) out.push(String(a.code)); });
      }
    } catch (e) {}
    return out;
  },

  lev: function (a, b) {
    a = String(a); b = String(b);
    if (a === b) return 0;
    var m = a.length, n = b.length;
    if (!m) return n;
    if (!n) return m;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (j = 1; j <= n; j++) {
        var cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      for (j = 0; j <= n; j++) prev[j] = cur[j];
    }
    return prev[n];
  },

  bestMatch: function (code, known) {
    code = String(code || '');
    var best = { code: code, score: 0, known: false };
    if (!known || !known.length) {
      best.score = (code.length >= 4 && code.length <= 7) ? 60 : 40;
      return best;
    }
    for (var i = 0; i < known.length; i++) {
      var k = String(known[i]);
      if (k === code) return { code: code, score: 100, known: true };
      var d = Camera.lev(code, k);
      var s = 100 - d * 20;
      if (d <= 2 && s > best.score) best = { code: k, score: s, known: false };
    }
    return best;
  },

  candidates: function (text) {
    var runs = String(text || '').match(/\d{3,9}/g) || [];
    var known = Camera.knownCodes();
    var seen = {};
    var list = [];
    runs.forEach(function (r) {
      var m = Camera.bestMatch(r, known);
      if (m.score <= 40) return;
      var key = m.code;
      if (seen[key] && seen[key].score >= m.score) return;
      seen[key] = m;
    });
    Object.keys(seen).forEach(function (k) { list.push(seen[k]); });
    list.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return Math.abs(a.code.length - 5) - Math.abs(b.code.length - 5);
    });
    return list.slice(0, 4);
  },

  /* ---------- UI ---------- */

  status: function (msg, cls) {
    var el = document.getElementById('cam-status');
    if (!el) return;
    el.textContent = msg;
    el.className = 'cam-status' + (cls ? ' ' + cls : '');
  },

  fill: function (code) {
    var el = document.getElementById('cam-code');
    if (el) el.value = code;
  },

  chips: function (cands) {
    var box = document.getElementById('cam-cands');
    if (!box) return;
    box.innerHTML = cands.map(function (c) {
      return '<button class="cam-chip" data-code="' + c.code + '">' + c.code + '</button>';
    }).join('');
    box.querySelectorAll('.cam-chip').forEach(function (b) {
      b.addEventListener('click', function () {
        Camera.fill(b.getAttribute('data-code'));
        box.innerHTML = '';
      });
    });
  },

  setResult: function (code, msg) {
    Camera.status(msg, code ? 'ok' : 'warn');
    if (code) Camera.fill(code);
  },

  norm: function (s) {
    s = String(s || '').replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); });
    s = s.replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); });
    s = s.replace(/[^0-9-]/g, '');
    if (s.indexOf('-') >= 0) {
      var parts = s.split('-');
      for (var i = parts.length - 1; i >= 0; i--) {
        if (parts[i].length > 0) { s = parts[i]; break; }
      }
    }
    return s;
  },

  applyCode: function (code) {
    if (typeof closeModal === 'function') closeModal();
    Camera.apply(code);
  },

  apply: function (code) {
    var input = document.getElementById('input-asset-code');
    if (input) input.value = code;
    if (typeof handleQuickSubmit === 'function') handleQuickSubmit();
    else if (input) input.focus();
  },

  notify: function (msg, type) {
    if (typeof toast === 'function') toast(msg, type);
  },
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function () { Camera.init(); });
} else {
  Camera.init();
}
