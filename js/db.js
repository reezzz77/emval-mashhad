var DB = {
  read: function (key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v === null ? fallback : JSON.parse(v);
    } catch (e) { return fallback; }
  },
  write: function (key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  },

  getPending: function () { return DB.read(AppConfig.STORAGE.PENDING, []); },
  setPending: function (ops) { DB.write(AppConfig.STORAGE.PENDING, ops); },
  addOp: function (op) {
    var ops = DB.getPending();
    ops.push(op);
    DB.setPending(ops);
  },
  removeOps: function (ids) {
    var set = {};
    (ids || []).forEach(function (id) { set[id] = true; });
    DB.setPending(DB.getPending().filter(function (o) { return !set[o.id]; }));
  },
  pendingCount: function () { return DB.getPending().length; },

  getOverrides: function () { return DB.read(AppConfig.STORAGE.OVERRIDES, {}); },
  setOverride: function (rowIndex, data) {
    var o = DB.getOverrides();
    o[String(rowIndex)] = data;
    DB.write(AppConfig.STORAGE.OVERRIDES, o);
  },
  removeOverrides: function (rowIndexes) {
    var o = DB.getOverrides();
    (rowIndexes || []).forEach(function (ri) { delete o[String(ri)]; });
    DB.write(AppConfig.STORAGE.OVERRIDES, o);
  },

  getAdded: function () { return DB.read(AppConfig.STORAGE.ADDED, {}); },
  setAddedAsset: function (rowIndex, item) {
    var a = DB.getAdded();
    a[String(rowIndex)] = item;
    DB.write(AppConfig.STORAGE.ADDED, a);
  },
  removeAdded: function (rowIndexes) {
    var a = DB.getAdded();
    (rowIndexes || []).forEach(function (ri) { delete a[String(ri)]; });
    DB.write(AppConfig.STORAGE.ADDED, a);
  },

  getCustodiansCache: function () { return DB.read(AppConfig.STORAGE.CACHE_CUSTODIANS, null); },
  setCustodiansCache: function (list) { DB.write(AppConfig.STORAGE.CACHE_CUSTODIANS, list); },
  getAssetsCache: function (code) { return DB.read(AppConfig.STORAGE.CACHE_ASSETS + code, null); },
  setAssetsCache: function (code, data) { DB.write(AppConfig.STORAGE.CACHE_ASSETS + code, data); },

  getLastCode: function () {
    try { return localStorage.getItem(AppConfig.STORAGE.LAST_CODE) || ''; } catch (e) { return ''; }
  },
  setLastCode: function (code) {
    try { localStorage.setItem(AppConfig.STORAGE.LAST_CODE, code || ''); } catch (e) {}
  },
};
