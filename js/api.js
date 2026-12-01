/*
 * GAS との通信と、送信待ちキュー
 *
 * - POST は Content-Type: text/plain で JSON を送る(プリフライトを起こさないため)
 * - 送れなかった挑戦は tango.queue に残し、起動時・結果画面・online イベントで再送する
 * - 同じ attemptId は GAS 側で1行にまとめられるので、何度送っても安全
 */
window.Tango = window.Tango || {};

Tango.api = (function () {
  var cfg = window.TANGO_CONFIG || {};
  var TIMEOUT_MS = 15000;

  function isConfigured() {
    return !!(cfg.GAS_URL && /^https?:\/\//.test(cfg.GAS_URL));
  }

  function withTimeout(promise) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error("timeout")); }, TIMEOUT_MS);
      promise.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }

  function get(params) {
    var q = Object.keys(params).map(function (k) {
      return encodeURIComponent(k) + "=" + encodeURIComponent(params[k]);
    }).join("&");
    var url = cfg.GAS_URL + (cfg.GAS_URL.indexOf("?") >= 0 ? "&" : "?") + q;
    return withTimeout(fetch(url, { method: "GET", redirect: "follow", cache: "no-store" }))
      .then(function (r) { return r.json(); })
      .then(check);
  }

  function post(body) {
    return withTimeout(fetch(cfg.GAS_URL, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body),
    }))
      .then(function (r) { return r.json(); })
      .then(check);
  }

  function check(json) {
    if (!json || json.ok !== true) {
      var err = new Error((json && json.error) || "bad_response");
      err.server = true; // サーバーが答えた(通信はできている)
      throw err;
    }
    return json;
  }

  function fetchWords() {
    if (!isConfigured()) return Promise.reject(new Error("not_configured"));
    return get({ action: "words", key: cfg.API_KEY || "", studentId: cfg.STUDENT_ID || "" });
  }

  function fetchHistory() {
    if (!isConfigured()) return Promise.reject(new Error("not_configured"));
    return get({ action: "history", key: cfg.API_KEY || "", studentId: cfg.STUDENT_ID || "" });
  }

  function fetchRecords(days) {
    if (!isConfigured()) return Promise.reject(new Error("not_configured"));
    return get({ action: "records", key: cfg.API_KEY || "", studentId: cfg.STUDENT_ID || "", days: days || 60 });
  }

  function sendAttempt(attempt) {
    return post({ action: "attempt", key: cfg.API_KEY || "", attempt: attempt });
  }

  /* ---------- 送信待ちキュー ---------- */

  var flushing = null;
  var sent = {}; // attemptId → サーバーの返事(このページを開いているあいだ覚えておく)

  /**
   * キューにある挑戦を古い順に送る。
   * 戻り値: { sent: {attemptId: response}, remaining: 件数, error: 最後のエラー }
   * 送信中に呼ばれたら、今の送信が終わってからもう一度キューを見る。
   */
  function flushQueue() {
    if (!isConfigured()) {
      return Promise.resolve({ sent: sent, remaining: Tango.storage.getQueue().length, error: null });
    }
    if (flushing) return flushing.then(flushQueue, flushQueue);

    flushing = (function run() {
      var lastError = null;
      var queue = Tango.storage.getQueue().slice().sort(function (a, b) {
        return a.startedAt < b.startedAt ? -1 : 1;
      });

      var chain = Promise.resolve(false);
      queue.forEach(function (attempt) {
        chain = chain.then(function (stop) {
          if (stop) return true;
          return sendAttempt(attempt).then(function (res) {
            Tango.storage.removeFromQueue(attempt.attemptId);
            sent[attempt.attemptId] = res;
            return false;
          }, function (err) {
            lastError = err;
            // 内容がおかしくてサーバーが受け付けないものは、残しても永遠に送れないので外す
            if (err.server && /^bad_/.test(err.message)) {
              Tango.storage.removeFromQueue(attempt.attemptId);
              return false;
            }
            return true; // 通信できない・合言葉違いなどは、あとで再送する
          });
        });
      });

      return chain.then(function () {
        return { sent: sent, remaining: Tango.storage.getQueue().length, error: lastError };
      });
    })().then(function (r) {
      flushing = null;
      return r;
    }, function (e) {
      flushing = null;
      throw e;
    });

    return flushing;
  }

  return {
    isConfigured: isConfigured,
    fetchWords: fetchWords,
    fetchRecords: fetchRecords,
    fetchHistory: fetchHistory,
    sendAttempt: sendAttempt,
    flushQueue: flushQueue,
  };
})();
