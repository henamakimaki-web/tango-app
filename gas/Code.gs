/**
 * 英単語 毎日テストアプリ — Apps Script (JSON API)
 *
 * 使い方は README.md を参照。
 *  1. このファイルの中身をスプレッドシートの Apps Script に貼り付ける
 *  2. setup() を1回実行する(合言葉 API_KEY も自動で作られ、実行ログに出る)
 *  3. 実行ログの API_KEY を js/config.js にコピーする
 *  4. ウェブアプリとしてデプロイ(実行ユーザー:自分 / アクセス:全員)
 *
 * 先生がエディタから手動で実行してよい関数:
 *  - setup()        … シート作成・見出し設定・第1週の単語登録(何度実行しても安全)
 *  - seedWeek1()    … Words シートが空のときだけ第1週の単語を入れる
 *  - rebuildDaily() … Attempts から Daily シートを作り直す
 */

var TZ = 'Asia/Tokyo';

var SHEET = {
  WORDS: 'Words',
  ATTEMPTS: 'Attempts',
  DAILY: 'Daily',
  SETTINGS: 'Settings'
};

var HEADERS = {
  Words: ['week', 'week_title', 'no', 'en', 'en_kana', 'ja', 'ja_kana', 'ng', 'active'],
  Attempts: ['attempt_id', 'student_id', 'date', 'started_at', 'finished_at', 'week', 'mode',
    'score', 'total', 'attempt_no', 'wrong', 'duration_sec', 'received_at',
    'review_score', 'review_total', 'review_wrong', 'review_words'],
  Daily: ['date', 'student_id', 'week', 'first_score', 'best_score', 'total', 'attempts', 'minutes',
    'review_score', 'review_total', 'ja2en_first', 'ja2en_best', 'ja2en_attempts'],
  Settings: ['key', 'value', 'description']
};

// Attempts の列番号(0始まり)
var A = {
  ID: 0, STUDENT: 1, DATE: 2, STARTED: 3, FINISHED: 4, WEEK: 5, MODE: 6,
  SCORE: 7, TOTAL: 8, NO: 9, WRONG: 10, DURATION: 11, RECEIVED: 12,
  REV_SCORE: 13, REV_TOTAL: 14, REV_WRONG: 15, REV_WORDS: 16
};

var DEFAULT_SETTINGS = [
  ['current_week', '', '空欄なら自動。数字を入れるとその週を「今週」にする'],
  ['student_name', 'たろう', '画面とLINEのメッセージに出す名前'],
  ['day_start_hour', 0, '日付が切り替わる時刻(JST)。夜中に勉強するなら 3 など'],
  ['review_count', 10, '毎日の1回目のテストに混ぜる、前の週の復習の問題数。0 にすると復習なし']
];

var WEEK1 = [
  [1, '一般動詞', 1, 'go', 'ゴウ', '行く', 'いく', 'come'],
  [1, '', 2, 'eat', 'イート', '食べる', 'たべる', 'drink'],
  [1, '', 3, 'play', 'プレイ', '(スポーツを)する', '', ''],
  [1, '', 4, 'like', 'ライク', '好きだ', 'すきだ', 'want'],
  [1, '', 5, 'run', 'ラン', '走る', 'はしる', 'walk'],
  [1, '', 6, 'swim', 'スウィム', '泳ぐ', 'およぐ', ''],
  [1, '', 7, 'sing', 'スィング', '歌う', 'うたう', ''],
  [1, '', 8, 'cook', 'クック', '料理する', 'りょうりする', 'make'],
  [1, '', 9, 'help', 'ヘルプ', '手伝う', 'てつだう', ''],
  [1, '', 10, 'drink', 'ドゥリンク', '飲む', 'のむ', 'eat'],
  [1, '', 11, 'come', 'カム', '来る', 'くる', 'go'],
  [1, '', 12, 'walk', 'ウォーク', '歩く', 'あるく', 'run'],
  [1, '', 13, 'read', 'リード', '読む', 'よむ', ''],
  [1, '', 14, 'write', 'ライト', '書く', 'かく', ''],
  [1, '', 15, 'study', 'スタディ', '勉強する', 'べんきょうする', ''],
  [1, '', 16, 'speak', 'スピーク', '話す', 'はなす', ''],
  [1, '', 17, 'make', 'メイク', '作る', 'つくる', 'cook'],
  [1, '', 18, 'use', 'ユーズ', '使う', 'つかう', ''],
  [1, '', 19, 'have', 'ハヴ', '持っている', 'もっている', ''],
  [1, '', 20, 'watch', 'ウォッチ', '(じっと)見る', 'みる', 'see'],
  [1, '', 21, 'see', 'スィー', '見える・会う', 'みえる・あう', 'watch'],
  [1, '', 22, 'listen', 'リスン', '聞く', 'きく', ''],
  [1, '', 23, 'know', 'ノウ', '知っている', 'しっている', ''],
  [1, '', 24, 'want', 'ウォント', 'ほしい', '', 'like'],
  [1, '', 25, 'live', 'リヴ', '住む', 'すむ', '']
];

/* =========================================================
 * セットアップ(エディタから手動実行)
 * ========================================================= */

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(HEADERS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    var header = HEADERS[name];
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });

  // 日付やIDが勝手に日付型・数値型に変換されないよう、文字列の列は書式を「書式なしテキスト」にする
  ss.getSheetByName(SHEET.ATTEMPTS).getRange('A:E').setNumberFormat('@');
  ss.getSheetByName(SHEET.ATTEMPTS).getRange('K:K').setNumberFormat('@');
  ss.getSheetByName(SHEET.ATTEMPTS).getRange('M:M').setNumberFormat('@');
  ss.getSheetByName(SHEET.ATTEMPTS).getRange('P:Q').setNumberFormat('@');
  ss.getSheetByName(SHEET.DAILY).getRange('A:B').setNumberFormat('@');

  // Settings:足りない項目だけ追加する(先生が変えた値はそのまま)
  var settings = ss.getSheetByName(SHEET.SETTINGS);
  var have = {};
  if (settings.getLastRow() >= 2) {
    settings.getRange(2, 1, settings.getLastRow() - 1, 1).getValues().forEach(function (r) {
      have[String(r[0]).trim()] = true;
    });
  }
  var missing = DEFAULT_SETTINGS.filter(function (r) { return !have[r[0]]; });
  if (missing.length) {
    settings.getRange(settings.getLastRow() + 1, 1, missing.length, 3).setValues(missing);
  }

  seedWeek1();

  // 初期シート(シート1 / Sheet1)が空で残っていれば削除する
  ['シート1', 'Sheet1'].forEach(function (n) {
    var s = ss.getSheetByName(n);
    if (s && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s);
  });

  // 合言葉(API_KEY)がなければ自動で作る。値は実行ログに出るので js/config.js にコピーする
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('API_KEY')) {
    props.setProperty('API_KEY', Utilities.getUuid().replace(/-/g, ''));
  }
  Logger.log('API_KEY = ' + props.getProperty('API_KEY') + '  (js/config.js の API_KEY にコピーする)');
  Logger.log('setup 完了');
}

function seedWeek1() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.WORDS);
  if (!sh) throw new Error('Words シートがありません。先に setup() を実行してください。');
  if (sh.getLastRow() >= 2) {
    Logger.log('Words シートにすでにデータがあるので、何もしません。');
    return;
  }
  var rows = WEEK1.map(function (r) { return r.concat([true]); });
  sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  Logger.log('第1週の単語を ' + rows.length + ' 語登録しました。');
}

/** Attempts から Daily を作り直す(エディタから手動実行) */
function rebuildDaily() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var daily = ss.getSheetByName(SHEET.DAILY);
    var attempts = readAttempts_();
    var groups = {};
    attempts.forEach(function (a) {
      var k = a.date + '\u0000' + a.studentId;
      (groups[k] = groups[k] || []).push(a);
    });
    var rows = Object.keys(groups).map(function (k) {
      var first = groups[k][0];
      return dailyRow_(first.date, first.studentId, summarize_(groups[k]));
    });
    rows.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : (a[1] < b[1] ? -1 : 1); });

    if (daily.getLastRow() > 1) {
      daily.getRange(2, 1, daily.getLastRow() - 1, HEADERS.Daily.length).clearContent();
    }
    if (rows.length) daily.getRange(2, 1, rows.length, HEADERS.Daily.length).setValues(rows);
    Logger.log('Daily を ' + rows.length + ' 行で作り直しました。');
  } finally {
    lock.releaseLock();
  }
}

/* =========================================================
 * Web API
 * ========================================================= */

function doGet(e) {
  return respond_(function () {
    var p = (e && e.parameter) || {};
    checkKey_(p.key);
    if (p.action === 'words') return getWords_(String(p.studentId || ''));
    if (p.action === 'records') {
      return getRecords_(String(p.studentId || ''), parseInt(p.days, 10) || 60);
    }
    if (p.action === 'history') return getHistory_(String(p.studentId || ''));
    throw apiError_('unknown_action');
  });
}

function doPost(e) {
  return respond_(function () {
    var body;
    try {
      body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    } catch (err) {
      throw apiError_('bad_json');
    }
    checkKey_(body.key);
    if (body.action === 'attempt') return postAttempt_(body.attempt);
    throw apiError_('unknown_action');
  });
}

function respond_(fn) {
  var out;
  try {
    out = fn();
  } catch (err) {
    out = { ok: false, error: err && err.apiCode ? err.apiCode : String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out))
    .setMimeType(ContentService.MimeType.JSON);
}

function apiError_(code) {
  var e = new Error(code);
  e.apiCode = code;
  return e;
}

function checkKey_(key) {
  var expected = PropertiesService.getScriptProperties().getProperty('API_KEY');
  if (!expected || String(key || '') !== expected) throw apiError_('unauthorized');
}

/* ---------- GET words ---------- */

/**
 * 生徒に見せる週 = 「今週」以前の週 + その生徒が一度でもテストした週。
 * current_week で前の週に戻しても、解いたことのある週は復習に出続ける。
 * まだ公開していない先の週は見えない。
 */
function getWords_(studentId) {
  var settings = readSettings_();
  var attempted = {};
  if (studentId) {
    readAttempts_().forEach(function (a) { if (a.studentId === studentId) attempted[a.week] = true; });
  }
  var all = readWords_();
  var byWeek = {};
  var titles = {};
  all.forEach(function (w) {
    if (w.title && !titles[w.week]) titles[w.week] = w.title;
    if (!w.active) return;
    (byWeek[w.week] = byWeek[w.week] || []).push(w);
  });

  var activeWeeks = Object.keys(byWeek).map(Number).sort(function (a, b) { return a - b; });
  var currentWeek = activeWeeks.length ? activeWeeks[activeWeeks.length - 1] : 0;
  var override = parseInt(settings.current_week, 10);
  if (!isNaN(override) && byWeek[override]) currentWeek = override;

  var weeks = activeWeeks
    .filter(function (wk) { return wk <= currentWeek || attempted[wk]; })
    .map(function (wk) {
      var words = byWeek[wk].slice().sort(function (a, b) { return a.no - b.no; });
      return {
        week: wk,
        title: titles[wk] || '',
        words: words.map(function (w) {
          return { no: w.no, en: w.en, enKana: w.enKana, ja: w.ja, jaKana: w.jaKana, ng: w.ng };
        })
      };
    });

  return {
    ok: true,
    currentWeek: currentWeek,
    studentName: settings.student_name || '',
    dayStartHour: dayStartHour_(settings),
    reviewCount: reviewCount_(settings),
    weeks: weeks
  };
}

function reviewCount_(settings) {
  var n = parseInt(settings.review_count, 10);
  if (settings.review_count === undefined || settings.review_count === '' || isNaN(n)) return 10;
  return Math.max(0, Math.min(n, 50));
}

/* ---------- GET history(復習の進み具合をスマホで作り直すための記録) ---------- */

function getHistory_(studentId) {
  if (!studentId) throw apiError_('bad_student_id');
  var list = readAttempts_()
    .filter(function (a) { return a.studentId === studentId && a.reviewWords.length; })
    .sort(function (a, b) { return a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0; })
    .map(function (a) {
      return { date: a.date, startedAt: a.startedAt, reviewWords: a.reviewWords, reviewWrong: a.reviewWrong };
    });
  return { ok: true, reviews: list };
}

/* ---------- POST attempt ---------- */

function postAttempt_(a) {
  a = validateAttempt_(a);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.ATTEMPTS);
    var existing = readAttempts_();
    var dup = existing.filter(function (x) { return x.attemptId === a.attemptId; })[0];
    if (dup) {
      var sameDayDup = existing.filter(function (x) { return x.studentId === dup.studentId && x.date === dup.date; });
      return { ok: true, duplicate: true, attemptNo: dup.attemptNo, today: todayOf_(sameDayDup) };
    }

    var sameDay = existing.filter(function (x) { return x.studentId === a.studentId && x.date === a.date; });
    var attemptNo = sameDay.length + 1;
    var row = [
      a.attemptId, a.studentId, a.date, a.startedAt, a.finishedAt, a.week, a.mode,
      a.score, a.total, attemptNo, a.wrong.join(','), a.durationSec, new Date().toISOString(),
      a.reviewScore, a.reviewTotal, a.reviewWrong.join(','), a.reviewWords.join(',')
    ];
    var r = sh.getLastRow() + 1;
    sh.getRange(r, 1, 1, row.length).setNumberFormats([[
      '@', '@', '@', '@', '@', '0', '@', '0', '0', '0', '@', '0', '@', '0', '0', '@', '@'
    ]]).setValues([row]);

    var rec = rowToAttempt_(row);
    sameDay.push(rec);
    upsertDaily_(a.date, a.studentId, sameDay);

    return { ok: true, duplicate: false, attemptNo: attemptNo, today: todayOf_(sameDay) };
  } finally {
    lock.releaseLock();
  }
}

function validateAttempt_(a) {
  if (!a || typeof a !== 'object') throw apiError_('bad_attempt');
  var out = {
    attemptId: String(a.attemptId || ''),
    studentId: String(a.studentId || ''),
    date: String(a.date || ''),
    startedAt: String(a.startedAt || ''),
    finishedAt: String(a.finishedAt || ''),
    week: parseInt(a.week, 10),
    mode: a.mode === 'ja2en' ? 'ja2en' : 'en2ja',
    score: parseInt(a.score, 10),
    total: parseInt(a.total, 10),
    wrong: Array.isArray(a.wrong) ? a.wrong.map(String) : [],
    durationSec: Math.max(0, Math.round(Number(a.durationSec) || 0)),
    reviewScore: Math.max(0, parseInt(a.reviewScore, 10) || 0),
    reviewTotal: Math.max(0, parseInt(a.reviewTotal, 10) || 0),
    reviewWrong: Array.isArray(a.reviewWrong) ? a.reviewWrong.map(String) : [],
    reviewWords: Array.isArray(a.reviewWords) ? a.reviewWords.map(String) : []
  };
  if (out.reviewScore > out.reviewTotal) throw apiError_('bad_score');
  if (!/^[\w-]{4,64}$/.test(out.attemptId)) throw apiError_('bad_attempt_id');
  if (!out.studentId) throw apiError_('bad_student_id');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(out.date)) throw apiError_('bad_date');
  if (isNaN(out.week) || isNaN(out.score) || isNaN(out.total) || out.total <= 0 ||
      out.score < 0 || out.score > out.total) throw apiError_('bad_score');
  return out;
}

/* ---------- GET records ---------- */

function getRecords_(studentId, days) {
  if (!studentId) throw apiError_('bad_student_id');
  days = Math.min(Math.max(days, 1), 400);
  var settings = readSettings_();
  var today = learningDate_(new Date(), dayStartHour_(settings));

  var mine = readAttempts_().filter(function (a) { return a.studentId === studentId; });

  var groups = {};
  mine.forEach(function (a) { (groups[a.date] = groups[a.date] || []).push(a); });
  var allDates = Object.keys(groups).sort();

  var from = addDays_(today, -(days - 1));
  var daily = allDates
    .filter(function (d) { return d >= from && d <= today; })
    .map(function (d) {
      var s = summarize_(groups[d]);
      return {
        date: d, week: s.week, firstScore: s.firstScore, bestScore: s.bestScore,
        total: s.total, attempts: s.attempts, minutes: s.minutes,
        reviewScore: s.reviewScore, reviewTotal: s.reviewTotal, ja2en: s.ja2en
      };
    });

  // 連続日数
  var dateSet = {};
  allDates.forEach(function (d) { dateSet[d] = true; });
  var streak = 0;
  var cursor = dateSet[today] ? today : addDays_(today, -1);
  while (dateSet[cursor]) { streak++; cursor = addDays_(cursor, -1); }

  var longest = 0, run = 0, prev = null;
  allDates.forEach(function (d) {
    run = (prev && addDays_(prev, 1) === d) ? run + 1 : 1;
    if (run > longest) longest = run;
    prev = d;
  });

  // 苦手な単語(直近14日)
  var jaOf = {};
  readWords_().forEach(function (w) { jaOf[w.en.toLowerCase()] = w.ja; });
  var weakFrom = addDays_(today, -13);
  var counts = {};
  mine.forEach(function (a) {
    if (a.date < weakFrom || a.date > today) return;
    a.wrong.concat(a.reviewWrong).forEach(function (en) {
      var k = en.toLowerCase();
      var c = counts[k] = counts[k] || { en: en, ja: jaOf[k] || '', wrongCount: 0, lastWrong: '' };
      c.wrongCount++;
      if (a.date > c.lastWrong) c.lastWrong = a.date;
    });
  });
  var weakWords = Object.keys(counts).map(function (k) { return counts[k]; })
    .sort(function (x, y) {
      return y.wrongCount - x.wrongCount || (y.lastWrong < x.lastWrong ? -1 : y.lastWrong > x.lastWrong ? 1 : 0);
    })
    .slice(0, 10);

  var words = getWords_(studentId);
  return {
    ok: true,
    studentName: settings.student_name || '',
    today: today,
    currentWeek: words.currentWeek,
    streak: streak,
    longestStreak: longest,
    daily: daily,
    weakWords: weakWords
  };
}

/* =========================================================
 * 集計
 * ========================================================= */

/** 出題モード。古い行(mode が空)は英語→日本語あつかい */
function modeOf_(a) {
  return a.mode === 'ja2en' ? 'ja2en' : 'en2ja';
}

/** ある1つのモードの挑戦(startedAt 順)から、1回目・最高点・回数を出す */
function scoresOf_(list) {
  if (!list.length) return null;
  return {
    firstScore: list[0].score,
    bestScore: list.reduce(function (m, a) { return a.score > m ? a.score : m; }, 0),
    attempts: list.length,
    total: list[0].total
  };
}

/**
 * 同じ日・同じ生徒の挑戦の配列から、その日のまとめを作る。
 * firstScore / bestScore / attempts は「英語→日本語」だけで数える(これまでの記録と比べられるように)。
 * 「日本語→英語」は ja2en に分けて入れる。
 */
function summarize_(list) {
  var sorted = list.slice().sort(function (a, b) {
    return a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0;
  });
  var last = sorted[sorted.length - 1];
  var en = scoresOf_(sorted.filter(function (a) { return modeOf_(a) === 'en2ja'; }));
  var ja = scoresOf_(sorted.filter(function (a) { return modeOf_(a) === 'ja2en'; }));
  var sec = sorted.reduce(function (s, a) { return s + (a.durationSec || 0); }, 0);
  // 復習はその日の最初の「復習つき」の挑戦の点数
  var rev = sorted.filter(function (a) { return a.reviewTotal > 0; })[0];
  return {
    week: last.week,
    firstScore: en ? en.firstScore : null,
    bestScore: en ? en.bestScore : null,
    total: en ? en.total : (ja ? ja.total : 0),
    attempts: en ? en.attempts : 0,
    minutes: sec > 0 ? Math.max(1, Math.round(sec / 60)) : 0,
    reviewScore: rev ? rev.reviewScore : null,
    reviewTotal: rev ? rev.reviewTotal : 0,
    ja2en: ja
  };
}

function todayOf_(list) {
  if (!list.length) return null;
  var s = summarize_(list);
  return {
    firstScore: s.firstScore, bestScore: s.bestScore, attempts: s.attempts, total: s.total,
    reviewScore: s.reviewScore, reviewTotal: s.reviewTotal, ja2en: s.ja2en
  };
}

function dailyRow_(date, studentId, s) {
  var blank = function (v) { return v === null || v === undefined ? '' : v; };
  return [date, studentId, s.week, blank(s.firstScore), blank(s.bestScore), s.total, s.attempts, s.minutes,
    s.reviewTotal ? s.reviewScore : '', s.reviewTotal || '',
    s.ja2en ? s.ja2en.firstScore : '', s.ja2en ? s.ja2en.bestScore : '', s.ja2en ? s.ja2en.attempts : ''];
}

function upsertDaily_(date, studentId, list) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.DAILY);
  var row = dailyRow_(date, studentId, summarize_(list));
  var last = sh.getLastRow();
  if (last >= 2) {
    var keys = sh.getRange(2, 1, last - 1, 2).getValues();
    for (var i = 0; i < keys.length; i++) {
      if (normDate_(keys[i][0]) === date && String(keys[i][1]) === studentId) {
        sh.getRange(i + 2, 1, 1, row.length).setValues([row]);
        return;
      }
    }
  }
  sh.getRange(last + 1, 1, 1, row.length)
    .setNumberFormats([['@', '@', '0', '0', '0', '0', '0', '0', '0', '0', '0', '0', '0']])
    .setValues([row]);
}

/* =========================================================
 * シートの読み込み
 * ========================================================= */

function readWords_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.WORDS);
  if (!sh || sh.getLastRow() < 2) return [];
  var values = sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS.Words.length).getValues();
  var out = [];
  values.forEach(function (r) {
    var en = String(r[3]).trim();
    var week = parseInt(r[0], 10);
    if (!en || isNaN(week)) return;
    var active = r[8];
    var isActive = !(active === false || String(active).trim().toUpperCase() === 'FALSE');
    out.push({
      week: week,
      title: String(r[1]).trim(),
      no: parseInt(r[2], 10) || 0,
      en: en,
      enKana: String(r[4]).trim(),
      ja: String(r[5]).trim(),
      jaKana: String(r[6]).trim(),
      ng: String(r[7]).split(/[,、，]/).map(function (s) { return s.trim(); }).filter(String),
      active: isActive
    });
  });
  return out;
}

function readAttempts_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.ATTEMPTS);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS.Attempts.length).getValues()
    .filter(function (r) { return String(r[A.ID]) !== ''; })
    .map(rowToAttempt_);
}

function rowToAttempt_(r) {
  return {
    attemptId: String(r[A.ID]),
    studentId: String(r[A.STUDENT]),
    date: normDate_(r[A.DATE]),
    startedAt: normIso_(r[A.STARTED]),
    finishedAt: normIso_(r[A.FINISHED]),
    week: parseInt(r[A.WEEK], 10) || 0,
    mode: String(r[A.MODE]),
    score: Number(r[A.SCORE]) || 0,
    total: Number(r[A.TOTAL]) || 0,
    attemptNo: Number(r[A.NO]) || 0,
    wrong: String(r[A.WRONG]).split(',').map(function (s) { return s.trim(); }).filter(String),
    durationSec: Number(r[A.DURATION]) || 0,
    reviewScore: Number(r[A.REV_SCORE]) || 0,
    reviewTotal: Number(r[A.REV_TOTAL]) || 0,
    reviewWrong: splitList_(r[A.REV_WRONG]),
    reviewWords: splitList_(r[A.REV_WORDS])
  };
}

function splitList_(v) {
  if (v === undefined || v === null) return [];
  return String(v).split(',').map(function (s) { return s.trim(); }).filter(String);
}

function readSettings_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET.SETTINGS);
  var out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (r) {
    var k = String(r[0]).trim();
    if (k) out[k] = r[1] === null || r[1] === undefined ? '' : String(r[1]).trim();
  });
  return out;
}

function dayStartHour_(settings) {
  var h = parseInt(settings.day_start_hour, 10);
  return isNaN(h) || h < 0 || h > 23 ? 0 : h;
}

/* =========================================================
 * 日付
 * ========================================================= */

/** 学習日(JST、day_start_hour 時より前は前日) */
function learningDate_(now, dayStartHour) {
  var shifted = new Date(now.getTime() - dayStartHour * 3600 * 1000);
  return Utilities.formatDate(shifted, TZ, 'yyyy-MM-dd');
}

function addDays_(dateStr, n) {
  var p = dateStr.split('-').map(Number);
  var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]) + n * 86400000);
  return d.getUTCFullYear() + '-' + pad2_(d.getUTCMonth() + 1) + '-' + pad2_(d.getUTCDate());
}

function pad2_(n) { return (n < 10 ? '0' : '') + n; }

/** シートから読んだ値が Date 型になっていても 'yyyy-MM-dd' にそろえる */
function normDate_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  return String(v).trim();
}

function normIso_(v) {
  if (v instanceof Date) return v.toISOString();
  return String(v).trim();
}
