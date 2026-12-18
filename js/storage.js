/*
 * localStorage の読み書きと、日付・記録の計算
 *
 *  tango.words     最後に取得した単語データ
 *  tango.attempts  自分の挑戦の記録(直近90日分)
 *  tango.queue     送信できなかった挑戦
 *  tango.settings  自動読み上げの ON/OFF など
 */
window.Tango = window.Tango || {};

Tango.storage = (function () {
  var KEYS = {
    words: "tango.words",
    attempts: "tango.attempts",
    queue: "tango.queue",
    settings: "tango.settings",
  };

  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  function getAttempts() {
    var list = read(KEYS.attempts, []);
    return Array.isArray(list) ? list : [];
  }

  function addAttempt(attempt) {
    var list = getAttempts().filter(function (a) { return a.attemptId !== attempt.attemptId; });
    list.push(attempt);
    var limit = Tango.dates.addDays(attempt.date, -89);
    list = list.filter(function (a) { return a.date >= limit; });
    write(KEYS.attempts, list);
  }

  function getQueue() {
    var q = read(KEYS.queue, []);
    return Array.isArray(q) ? q : [];
  }

  function enqueue(attempt) {
    var q = getQueue().filter(function (a) { return a.attemptId !== attempt.attemptId; });
    q.push(attempt);
    write(KEYS.queue, q);
  }

  function removeFromQueue(attemptId) {
    write(KEYS.queue, getQueue().filter(function (a) { return a.attemptId !== attemptId; }));
  }

  var DEFAULT_SETTINGS = { autoSpeak: false };

  function getSettings() {
    var s = read(KEYS.settings, {});
    var out = {};
    for (var k in DEFAULT_SETTINGS) out[k] = DEFAULT_SETTINGS[k];
    for (var k2 in s) out[k2] = s[k2];
    return out;
  }

  function saveSettings(s) { write(KEYS.settings, s); }

  return {
    getWords: function () { return read(KEYS.words, null); },
    saveWords: function (w) { write(KEYS.words, w); },
    getAttempts: getAttempts,
    addAttempt: addAttempt,
    getQueue: getQueue,
    enqueue: enqueue,
    removeFromQueue: removeFromQueue,
    getSettings: getSettings,
    saveSettings: saveSettings,
    getSrs: function () { return read("tango.srs", null); },
    saveSrs: function (s) { write("tango.srs", s); },
  };
})();

/* ---------- 日付(すべて JST / Asia/Tokyo で計算する) ---------- */
Tango.dates = (function () {
  var JST_OFFSET = 9 * 3600 * 1000;

  function pad(n) { return (n < 10 ? "0" : "") + n; }

  /** 学習日 "YYYY-MM-DD"。dayStartHour 時より前は前日あつかい。端末のタイムゾーンには左右されない */
  function learningDate(now, dayStartHour) {
    var t = (now || new Date()).getTime() + JST_OFFSET - (dayStartHour || 0) * 3600 * 1000;
    var d = new Date(t);
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
  }

  function parse(dateStr) {
    var p = dateStr.split("-").map(Number);
    return new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  }

  function addDays(dateStr, n) {
    var d = new Date(parse(dateStr).getTime() + n * 86400000);
    return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
  }

  /** 0=日曜 */
  function weekday(dateStr) { return parse(dateStr).getUTCDay(); }

  var WD = ["日", "月", "火", "水", "木", "金", "土"];

  /** "12/1" */
  function short(dateStr) {
    var d = parse(dateStr);
    return (d.getUTCMonth() + 1) + "/" + d.getUTCDate();
  }

  /** "12月1日(月)" */
  function long(dateStr) {
    var d = parse(dateStr);
    return (d.getUTCMonth() + 1) + "月" + d.getUTCDate() + "日(" + WD[d.getUTCDay()] + ")";
  }

  return { learningDate: learningDate, addDays: addDays, weekday: weekday, short: short, long: long, WD: WD };
})();

/* ---------- 記録の集計(ホーム・結果・記録ページで共通) ---------- */
Tango.stats = (function () {
  function byStarted(a, b) {
    return a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0;
  }

  /** 出題モード。古い記録(mode なし)は英語→日本語 */
  function modeOf(a) { return a.mode === "ja2en" ? "ja2en" : "en2ja"; }

  /** 1つのモードの挑戦(startedAt 順)→ 1回目・最高点・回数 */
  function scoresOf(list) {
    if (!list.length) return null;
    var best = 0;
    list.forEach(function (a) { if (a.score > best) best = a.score; });
    return { firstScore: list[0].score, bestScore: best, attempts: list.length, total: list[0].total, firstWrong: list[0].wrong || [] };
  }

  /**
   * ある日の挑戦の配列 → その日のまとめ。1回目 = startedAt が一番早いもの。
   * firstScore / bestScore / attempts は「英語→日本語」だけ(GAS と同じ)。「日本語→英語」は ja2en に分ける。
   * 挑戦がある日は、どちらのモードでも null 以外を返す。
   */
  function summarizeDay(list) {
    if (!list || !list.length) return null;
    var sorted = list.slice().sort(byStarted);
    var sec = 0;
    sorted.forEach(function (a) { sec += a.durationSec || 0; });
    var en = scoresOf(sorted.filter(function (a) { return modeOf(a) === "en2ja"; }));
    var ja = scoresOf(sorted.filter(function (a) { return modeOf(a) === "ja2en"; }));
    // 復習は、その日最初の「復習つき」の挑戦の点数
    var rev = sorted.filter(function (a) { return a.reviewTotal > 0; })[0];
    return {
      date: sorted[0].date,
      week: sorted[sorted.length - 1].week,
      firstScore: en ? en.firstScore : null,
      bestScore: en ? en.bestScore : null,
      total: en ? en.total : ja.total,
      attempts: en ? en.attempts : 0,
      minutes: sec > 0 ? Math.max(1, Math.round(sec / 60)) : 0,
      reviewScore: rev ? rev.reviewScore : null,
      reviewTotal: rev ? rev.reviewTotal : 0,
      firstWrong: en ? en.firstWrong : [],
      reviewWrong: rev ? rev.reviewWrong || [] : [],
      ja2en: ja,
    };
  }

  function groupByDate(attempts) {
    var g = {};
    attempts.forEach(function (a) { (g[a.date] = g[a.date] || []).push(a); });
    return g;
  }

  /** 今日(まだなら昨日)からさかのぼって、挑戦した日が何日続いているか */
  function streak(dateSet, today) {
    var n = 0;
    var cur = dateSet[today] ? today : Tango.dates.addDays(today, -1);
    while (dateSet[cur]) { n++; cur = Tango.dates.addDays(cur, -1); }
    return n;
  }

  function longestStreak(dates) {
    var sorted = dates.slice().sort();
    var best = 0, run = 0, prev = null;
    sorted.forEach(function (d) {
      run = prev && Tango.dates.addDays(prev, 1) === d ? run + 1 : 1;
      if (run > best) best = run;
      prev = d;
    });
    return best;
  }

  /** ローカルの挑戦から、GAS の records と同じ形を作る(ためし運転モード用) */
  function buildRecords(attempts, today, days, wordsData, studentName) {
    var groups = groupByDate(attempts);
    var dates = Object.keys(groups);
    var set = {};
    dates.forEach(function (d) { set[d] = true; });
    var from = Tango.dates.addDays(today, -(days - 1));
    var daily = dates.filter(function (d) { return d >= from && d <= today; }).sort().map(function (d) {
      var s = summarizeDay(groups[d]);
      delete s.firstWrong;
      delete s.reviewWrong;
      if (s.ja2en) delete s.ja2en.firstWrong;
      return s;
    });

    var jaOf = {};
    ((wordsData && wordsData.weeks) || []).forEach(function (w) {
      w.words.forEach(function (x) { jaOf[x.en.toLowerCase()] = x.ja; });
    });
    var weakFrom = Tango.dates.addDays(today, -13);
    var counts = {};
    attempts.forEach(function (a) {
      if (a.date < weakFrom || a.date > today) return;
      (a.wrong || []).concat(a.reviewWrong || []).forEach(function (en) {
        var k = en.toLowerCase();
        var c = counts[k] = counts[k] || { en: en, ja: jaOf[k] || "", wrongCount: 0, lastWrong: "" };
        c.wrongCount++;
        if (a.date > c.lastWrong) c.lastWrong = a.date;
      });
    });
    var weakWords = Object.keys(counts).map(function (k) { return counts[k]; })
      .sort(function (x, y) {
        return y.wrongCount - x.wrongCount || (y.lastWrong < x.lastWrong ? -1 : y.lastWrong > x.lastWrong ? 1 : 0);
      })
      .slice(0, 10);

    return {
      ok: true,
      studentName: studentName,
      today: today,
      currentWeek: wordsData ? wordsData.currentWeek : null,
      streak: streak(set, today),
      longestStreak: longestStreak(dates),
      daily: daily,
      weakWords: weakWords,
    };
  }

  return {
    modeOf: modeOf,
    summarizeDay: summarizeDay,
    groupByDate: groupByDate,
    streak: streak,
    longestStreak: longestStreak,
    buildRecords: buildRecords,
  };
})();

/* ---------- 小さな道具 ---------- */
Tango.esc = function (s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
};

/**
 * 意味にふりがなをつけた HTML。
 * ふりがなは漢字の部分にだけつける(送りがなや「(じっと)」には つけない)。
 *   作る / つくる          → <ruby>作<rt>つく</rt></ruby>る
 *   見える・会う / みえる・あう → <ruby>見<rt>み</rt></ruby>える・<ruby>会<rt>あ</rt></ruby>う
 */
Tango.rubyJa = (function () {
  var KANJI = /[㐀-鿿豈-﫿々〆ヶ]/;
  var esc = function (s) { return Tango.esc(s); };

  function plainRuby(base, kana) {
    return "<ruby>" + esc(base) + "<rt>" + esc(kana) + "</rt></ruby>";
  }

  function onePart(ja, kana) {
    if (!kana || !KANJI.test(ja)) return esc(ja);
    var a = Array.from(ja), b = Array.from(kana);
    // 共通の後ろ(送りがな)
    var tail = [];
    while (a.length && b.length && a[a.length - 1] === b[b.length - 1] && !KANJI.test(a[a.length - 1])) {
      tail.unshift(a.pop()); b.pop();
    }
    // 共通の前
    var head = [];
    while (a.length && b.length && a[0] === b[0] && !KANJI.test(a[0])) {
      head.push(a.shift()); b.shift();
    }
    // 漢字より前・後ろにある記号や かな(「(じっと)」など)は ふりがなの外に出す
    while (a.length && !KANJI.test(a[0])) head.push(a.shift());
    while (a.length && !KANJI.test(a[a.length - 1])) tail.unshift(a.pop());
    if (!a.length || !b.length) return esc(ja);
    return esc(head.join("")) + plainRuby(a.join(""), b.join("")) + esc(tail.join(""));
  }

  return function (ja, jaKana) {
    ja = String(ja == null ? "" : ja);
    jaKana = String(jaKana == null ? "" : jaKana);
    if (!jaKana) return esc(ja);
    var sep = /([・、,，/／])/;
    var pa = ja.split(sep), pb = jaKana.split(sep);
    if (pa.length > 1 && pa.length === pb.length) {
      return pa.map(function (p, i) { return i % 2 ? esc(p) : onePart(p, pb[i]); }).join("");
    }
    return onePart(ja, jaKana);
  };
})();
