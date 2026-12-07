var Api = {
  base: function () {
    var u = AppConfig.getGasUrl();
    if (u) {
      u = u.trim();
      if (u.indexOf('/exec') < 0 && u.indexOf('/dev') < 0 && u.indexOf('/macros/') >= 0) {
        u = u.replace(/\/+$/, '') + '/exec';
      }
    }
    return u;
  },

  qs: function (params) {
    return Object.keys(params).map(function (k) {
      return encodeURIComponent(k) + '=' + encodeURIComponent(params[k] === null || params[k] === undefined ? '' : params[k]);
    }).join('&');
  },

  parseResponse: function (r) {
    return r.text().then(function (t) {
      try { return JSON.parse(t); }
      catch (e) { return { ok: false, error: 'پاسخ نامعتبر از سرور', raw: t.slice(0, 200) }; }
    });
  },

  get: function (params) {
    return fetch(Api.base() + '?' + Api.qs(params), { method: 'GET', cache: 'no-store' })
      .then(Api.parseResponse)
      .catch(function (e) { return { ok: false, error: 'خطای شبکه: ' + e.message }; });
  },

  post: function (payload) {
    return fetch(Api.base(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      cache: 'no-store',
    })
      .then(Api.parseResponse)
      .catch(function (e) { return { ok: false, error: 'خطای شبکه: ' + e.message }; });
  },

  listCustodians: function () { return Api.get({ action: 'listCustodians' }); },
  getByPersonnel: function (code) { return Api.get({ action: 'getByPersonnel', code: code }); },
  searchAsset: function (code) { return Api.get({ action: 'searchAsset', code: code }); },
  updateAudit: function (changes) { return Api.post({ action: 'updateAudit', changes: changes }); },
  transferCustodian: function (payload) {
    var body = { action: 'transferCustodian' };
    Object.keys(payload || {}).forEach(function (k) { body[k] = payload[k]; });
    return Api.post(body);
  },
};
