var Utils = {
  normalizeDigits: function (input) {
    var map = {
      '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
      '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
      '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
      '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
    };
    return String(input || '').replace(/[۰-۹٠-٩]/g, function (d) { return map[d] || d; });
  },

  normalizeAssetCode: function (input) {
    var s = Utils.normalizeDigits(input);
    s = String(s).replace(/[^0-9-]/g, '');
    if (s.indexOf('-') >= 0) {
      var parts = s.split('-');
      var out = '';
      for (var i = parts.length - 1; i >= 0; i--) {
        if (parts[i].length > 0) { out = parts[i]; break; }
      }
      s = out;
    }
    return s;
  },

  escapeHtml: function (s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  pad2: function (n) { return (n < 10 ? '0' : '') + n; },

  toJalali: function (gy, gm, gd) {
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
  },

  jalaliNow: function () {
    var d = new Date();
    var j = Utils.toJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
    return j[0] + '/' + Utils.pad2(j[1]) + '/' + Utils.pad2(j[2]) + ' ' + Utils.pad2(d.getHours()) + ':' + Utils.pad2(d.getMinutes());
  },

  beep: function () {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!Utils._audio) Utils._audio = new Ctx();
      if (Utils._audio.state === 'suspended') Utils._audio.resume();
      var o = Utils._audio.createOscillator();
      var g = Utils._audio.createGain();
      o.type = 'square';
      o.frequency.value = 880;
      g.gain.value = 0.08;
      o.connect(g);
      g.connect(Utils._audio.destination);
      o.start();
      o.stop(Utils._audio.currentTime + 0.08);
    } catch (e) {}
  },

  beepLow: function () {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!Utils._audio) Utils._audio = new Ctx();
      if (Utils._audio.state === 'suspended') Utils._audio.resume();
      var o = Utils._audio.createOscillator();
      var g = Utils._audio.createGain();
      o.type = 'sine';
      o.frequency.value = 220;
      g.gain.value = 0.12;
      o.connect(g);
      g.connect(Utils._audio.destination);
      o.start();
      o.stop(Utils._audio.currentTime + 0.25);
    } catch (e) {}
  },

  vibrate: function (ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms || 60); } catch (e) {}
  },

  isOnline: function () { return navigator.onLine !== false; },

  debounce: function (fn, ms) {
    var t;
    return function () {
      var self = this;
      var args = arguments;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  },
};
