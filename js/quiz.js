/*
 * 出題と採点のロジック
 *
 * ブラウザのコンソールで動作確認できる:
 *   Tango.quiz.selfTest()          … 第1週のデータで 300 回出題してルール違反がないか調べる
 *   Tango.quiz.build(words, pool)  … 問題の配列を作る
 */
window.Tango = window.Tango || {};

Tango.quiz = (function () {
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function lc(s) { return String(s || "").trim().toLowerCase(); }

  function ngList(w) { return (w.ng || []).map(lc); }

  /** candidate を answer の外れ選択肢にしてよいか */
  function canBeDistractor(answer, candidate) {
    if (lc(candidate.en) === lc(answer.en)) return false;
    if (candidate.ja === answer.ja) return false;
    if (ngList(answer).indexOf(lc(candidate.en)) >= 0) return false; // 正解の ng に入っている
    if (ngList(candidate).indexOf(lc(answer.en)) >= 0) return false; // 相手の ng に正解が入っている
    return true;
  }

  /** 外れ選択肢を3つ選ぶ。同じ週から優先し、足りなければ他の週から補う */
  function pickDistractors(answer, sameWeek, otherWeeks, count) {
    count = count || 3;
    var picked = [];
    var usedJa = {};
    usedJa[answer.ja] = true;

    function take(pool) {
      shuffle(pool).forEach(function (w) {
        if (picked.length >= count) return;
        if (usedJa[w.ja]) return;
        if (!canBeDistractor(answer, w)) return;
        // すでに選んだ外れどうしの ng も避ける(初心者が混乱しないように)
        for (var i = 0; i < picked.length; i++) {
          if (!canBeDistractor(picked[i], w)) return;
        }
        usedJa[w.ja] = true;
        picked.push(w);
      });
    }

    take(sameWeek);
    if (picked.length < count) take(otherWeeks || []);
    return picked;
  }

  /**
   * 問題の配列を作る
   * @param targets   出題する単語(この順番をシャッフルする)
   * @param sameWeek  外れ選択肢の候補(同じ週の単語すべて)
   * @param otherWeeks 足りないときに使う候補(他の週の単語)
   */
  function build(targets, sameWeek, otherWeeks) {
    sameWeek = sameWeek || targets;
    return shuffle(targets).map(function (w) {
      var choices = [w].concat(pickDistractors(w, sameWeek, otherWeeks, 3));
      return {
        word: w,
        // en も持たせて、日本語→英語(英単語を選ぶ)でも同じ問題が使えるようにする。
        // 外れは「意味が同じ」「ng の組み合わせ」を除いてあるので、どちら向きでも正解は1つだけ。
        choices: shuffle(choices).map(function (c) {
          return { ja: c.ja, jaKana: c.jaKana || "", en: c.en, enKana: c.enKana || "", correct: c === w };
        }),
      };
    });
  }

  /** wordsData(GAS の words レスポンス)から、ある週の単語と他の週の単語を取り出す */
  function poolsFor(wordsData, week) {
    var same = [], others = [];
    (wordsData.weeks || []).forEach(function (wk) {
      if (wk.week === week) same = same.concat(wk.words);
      else others = others.concat(wk.words);
    });
    return { same: same, others: others };
  }

  /**
   * いろいろな週の単語をまぜて出題する(復習・まちがえた単語の練習用)。
   * 外れの選択肢は、それぞれの単語の週から選ぶ。
   * @param items [{word, week}]
   */
  function buildMixed(items, wordsData) {
    var byWeek = {};
    items.forEach(function (it) { (byWeek[it.week] = byWeek[it.week] || []).push(it.word); });
    var qs = [];
    Object.keys(byWeek).forEach(function (wk) {
      var week = Number(wk);
      var pools = poolsFor(wordsData, week);
      var same = pools.same.length ? pools.same : byWeek[wk];
      build(byWeek[wk], same, pools.others).forEach(function (q) {
        q.week = week;
        qs.push(q);
      });
    });
    return shuffle(qs);
  }

  /** ルールが守られているか確かめる(コンソール用) */
  function selfTest(wordsData, runs) {
    wordsData = wordsData || Tango.FALLBACK_WORDS;
    runs = runs || 300;
    var errors = [];
    var orders = {};
    (wordsData.weeks || []).forEach(function (wk) {
      var pools = poolsFor(wordsData, wk.week);
      var byJa = {};
      pools.same.concat(pools.others).forEach(function (w) { byJa[w.ja] = w; });
      for (var r = 0; r < runs; r++) {
        var qs = build(pools.same, pools.same, pools.others);
        var seen = {};
        if (qs.length !== pools.same.length) errors.push("問題数がちがう");
        orders[qs.map(function (q) { return q.word.en; }).join(",")] = true;
        qs.forEach(function (q) {
          if (seen[q.word.en]) errors.push("同じ単語が2回: " + q.word.en);
          seen[q.word.en] = true;
          var correct = q.choices.filter(function (c) { return c.correct; });
          if (correct.length !== 1) errors.push("正解が1つでない: " + q.word.en);
          if (q.choices.length !== 4) errors.push("選択肢が4つでない: " + q.word.en);
          var jas = q.choices.map(function (c) { return c.ja; });
          if (new Set(jas).size !== jas.length) errors.push("同じ意味が2つ: " + q.word.en);
          var ens = q.choices.map(function (c) { return String(c.en).toLowerCase(); });
          if (new Set(ens).size !== ens.length) errors.push("同じ英単語が2つ: " + q.word.en);
          if (q.choices.filter(function (c) { return c.correct; })[0].en !== q.word.en) errors.push("正解の英単語がちがう: " + q.word.en);
          q.choices.forEach(function (c) {
            if (c.correct) return;
            var w = byJa[c.ja];
            if (!canBeDistractor(q.word, w)) errors.push("ng の組み合わせ: " + q.word.en + " / " + w.en);
          });
        });
      }
    });
    var result = {
      ok: errors.length === 0,
      runs: runs,
      distinctOrders: Object.keys(orders).length,
      errors: errors.slice(0, 20),
    };
    console.log("[quiz.selfTest]", result);
    return result;
  }

  return {
    shuffle: shuffle,
    canBeDistractor: canBeDistractor,
    pickDistractors: pickDistractors,
    build: build,
    buildMixed: buildMixed,
    poolsFor: poolsFor,
    selfTest: selfTest,
  };
})();
