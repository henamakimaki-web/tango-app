/*
 * 復習(前の週の単語)の選び方 — 間隔をあけてくり返す方式
 *
 * 単語ごとに「箱」と「次に出す日」を覚えておく(tango.srs)。
 *   正解 → 箱を1つ上げて、間をあける(1日 → 3日 → 1週間 → 2週間 → 1か月)
 *   不正解 → 箱1にもどして、次の日にまた出す
 *
 * 毎日えらぶ順番:
 *   1. 最近まちがえて、出す日が来た単語
 *   2. まだ復習に一度も出ていない単語
 *   3. 出す日が来た単語(古いものから)
 *   4. それでも足りなければ、次に出す日が近いもの
 *
 * コンソールで確認: Tango.review.pick(Tango.app.state.words, "2026-12-01", 10)
 */
window.Tango = window.Tango || {};

Tango.review = (function () {
  var DAYS_BY_BOX = [0, 1, 3, 7, 14, 30];
  var MAX_BOX = DAYS_BY_BOX.length - 1;

  function lc(s) { return String(s || "").trim().toLowerCase(); }

  function load() {
    var s = Tango.storage.getSrs();
    if (!s || typeof s !== "object" || !s.words) s = { words: {}, rebuiltAt: null };
    return s;
  }

  function save(s) { Tango.storage.saveSrs(s); }

  /** 復習に出せる単語 = 生徒に見えている週のうち、今週以外の単語(今週にも入っている単語は除く) */
  function pool(wordsData) {
    var cur = wordsData.currentWeek;
    var inCurrent = {};
    var out = [];
    var seen = {};
    (wordsData.weeks || []).forEach(function (wk) {
      if (wk.week === cur) wk.words.forEach(function (w) { inCurrent[lc(w.en)] = true; });
    });
    (wordsData.weeks || []).slice().sort(function (a, b) { return b.week - a.week; }).forEach(function (wk) {
      if (wk.week === cur) return;
      wk.words.forEach(function (w) {
        var k = lc(w.en);
        if (inCurrent[k] || seen[k]) return;
        seen[k] = true;
        out.push({ word: w, week: wk.week });
      });
    });
    return out;
  }

  /** 今日の復習の単語をえらぶ。戻り値: [{word, week}] */
  function pick(wordsData, today, count) {
    if (!count) return [];
    var state = load();
    var items = pool(wordsData).map(function (it) {
      var st = state.words[lc(it.word.en)];
      var bucket;
      if (!st) bucket = 1;
      else if (st.due <= today && st.box <= 1) bucket = 0;
      else if (st.due <= today) bucket = 2;
      else bucket = 3;
      return { it: it, bucket: bucket, due: st ? st.due : "", r: Math.random() };
    });
    items.sort(function (a, b) {
      return a.bucket - b.bucket || (a.due < b.due ? -1 : a.due > b.due ? 1 : 0) || a.r - b.r;
    });
    return items.slice(0, count).map(function (x) { return x.it; });
  }

  function apply(state, date, words, wrong) {
    var wrongSet = {};
    (wrong || []).forEach(function (en) { wrongSet[lc(en)] = true; });
    (words || []).forEach(function (en) {
      var k = lc(en);
      var st = state.words[k] || { box: 0, due: date, last: "", seen: 0 };
      if (wrongSet[k]) {
        st.box = 1;
      } else {
        st.box = Math.min(MAX_BOX, Math.max(st.box, 1) + 1);
      }
      st.due = Tango.dates.addDays(date, DAYS_BY_BOX[st.box]);
      st.last = date;
      st.seen = (st.seen || 0) + 1;
      state.words[k] = st;
    });
  }

  /** 復習の結果を記録する */
  function record(date, words, wrong) {
    var state = load();
    apply(state, date, words, wrong);
    save(state);
  }

  /** サーバーの記録から作り直す(スマホを変えたとき・データが消えたとき) */
  function rebuild(reviews) {
    var state = { words: {}, rebuiltAt: new Date().toISOString() };
    (reviews || []).forEach(function (r) { apply(state, r.date, r.reviewWords, r.reviewWrong); });
    save(state);
    return Object.keys(state.words).length;
  }

  /** この端末に復習の記録がまだなく、サーバーからも作り直していない */
  function needsRebuild() {
    var s = load();
    return !s.rebuiltAt && Object.keys(s.words).length === 0;
  }

  return { pool: pool, pick: pick, record: record, rebuild: rebuild, needsRebuild: needsRebuild, DAYS_BY_BOX: DAYS_BY_BOX };
})();
