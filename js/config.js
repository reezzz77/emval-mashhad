var AppConfig = {
  VERSION: '1.0.0',
  DEFAULT_GAS_URL: 'https://script.google.com/macros/s/AKfycbxM2oefHuJZbJj2g-4jpvyrgRtQpI4sJJFJ2Br_B3zO7Kca0mNK89xS7grB7TmsCsyk/exec',
  STORAGE: {
    GAS_URL: 'gas_web_app_url',
    PENDING: 'pending_ops_v1',
    OVERRIDES: 'overrides_v1',
    ADDED: 'added_assets_v1',
    CACHE_ASSETS: 'asset_cache_',
    CACHE_CUSTODIANS: 'custodians_cache_v1',
    LAST_CODE: 'last_personnel_code',
  },
  STATUS: {
    CONFIRMED: 'تأیید شده',
    LOCATION: 'مغایرت مکانی',
    REPAIR: 'نیازمند تعمیر',
    MISSING: 'کسری / ناموجود',
  },
  getGasUrl: function () {
    try {
      var stored = localStorage.getItem(AppConfig.STORAGE.GAS_URL);
      if (stored === null || !String(stored).trim()) return AppConfig.DEFAULT_GAS_URL;
      return String(stored).trim();
    }
    catch (e) { return AppConfig.DEFAULT_GAS_URL; }
  },
  setGasUrl: function (url) {
    try { localStorage.setItem(AppConfig.STORAGE.GAS_URL, (url || '').trim()); }
    catch (e) {}
  },
};
