/*
 * テスト画面の制御(ホーム → テスト → [復習] → 結果 / 単語リスト)
 *
 * その日の1回目のテスト(今週の週を選んだとき)は、
 *   今週の全問 → 休けい画面 → 前の週の復習(Settings の review_count 問)
 * と続く。2回目以降の「もう一回」は今週の問題だけ。
 */
(function () {
  var cfg = window.TANGO_CONFIG || {};
  var S = Tango.storage;
  var D = Tango.dates;
  var esc = Tango.esc;

  var $ = function (id) { return document.getElementById(id); };

  var state = {
    words: null,        // GAS の words レスポンスと同じ形
    selectedWeek: null,
    settings: S.getSettings(),
    session: null,      // 解いている最中のテスト
    lastResult: null,   // 最後に表示した結果
  };

  /* ================= 共通 ================= */

  function studentName() {
    return (state.words && state.words.studentName) || cfg.DEFAULT_STUDENT_NAME || "";
  }

  function dayStartHour() {
    return (state.words && state.words.dayStartHour) || 0;
  }

  function reviewCount() {
    var n = state.words && state.words.reviewCount;
    return typeof n === "number" ? n : 10;
  }

  function today() {
    return D.learningDate(new Date(), dayStartHour());
  }

  function weekObj(week) {
    var list = (state.words && state.words.weeks) || [];
    for (var i = 0; i < list.length; i++) if (list[i].week === week) return list[i];
    return null;
  }

  function weekLabel(w) {
    if (!w) return "";
    return "第" + w.week + "週" + (w.title ? ":" + w.title : "");
  }

  function myAttempts() {
    var sid = cfg.STUDENT_ID || "";
    return S.getAttempts().filter(function (a) { return a.studentId === sid; });
  }

  function todaysAttempts() {
    var t = today();
    return myAttempts().filter(function (a) { return a.date === t; });
  }

  function todaySummary() {
    return Tango.stats.summarizeDay(todaysAttempts());
  }

  function reviewDoneToday() {
    return todaysAttempts().some(function (a) { return a.reviewTotal > 0; });
  }

  /** 復習できる単語があるか(前の週がある・review_count が 0 でない) */
  function reviewAvailable() {
    return reviewCount() > 0 && !!state.words && Tango.review.pool(state.words).length > 0;
  }

  function currentStreak() {
    var set = {};
    myAttempts().forEach(function (a) { set[a.date] = true; });
    return Tango.stats.streak(set, today());
  }

  function show(screen) {
    ["home", "quiz", "break", "result", "list"].forEach(function (s) {
      $("screen-" + s).hidden = s !== screen;
    });
    window.scrollTo(0, 0);
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2200);
  }

  function confirmDialog(text) {
    return new Promise(function (resolve) {
      $("modal-text").textContent = text;
      $("modal").hidden = false;
      function done(v) {
        $("modal").hidden = true;
        $("modal-yes").onclick = $("modal-no").onclick = null;
        resolve(v);
      }
      $("modal-yes").onclick = function () { done(true); };
      $("modal-no").onclick = function () { done(false); };
    });
  }

  function speakBtn(en) {
    if (!Tango.speech.supported) return "";
    return '<button class="speak-mini" type="button" data-speak="' + esc(en) + '" aria-label="発音を聞く">🔊</button>';
  }

  function wordItemHtml(w, week) {
    return '<li class="word-item">' +
      '<div class="wi-main"><span class="wi-en" lang="en">' + esc(w.en) + '</span>' +
      '<span class="wi-kana">' + esc(w.enKana || "") + "</span>" +
      (week ? '<span class="wi-week">第' + week + "週</span>" : "") + "</div>" +
      '<div class="wi-ja">' + Tango.rubyJa(w.ja, w.jaKana) + "</div>" +
      speakBtn(w.en) +
      "</li>";
  }

  function todayHtml(sum) {
    if (!sum) {
      return '<p class="today-empty">きょうは まだだよ</p>' +
        (reviewAvailable() ? '<p class="today-review is-yet">1回目のテストのあとに ふくしゅう ' + reviewCount() + "問が あるよ</p>" : "");
    }
    var html = '<div class="today-grid">' +
      '<div><span class="tl">1<ruby>回目<rt>かいめ</rt></ruby></span><span class="tv">' + sum.firstScore + '<small>点</small></span></div>' +
      '<div><span class="tl"><ruby>最高<rt>さいこう</rt></ruby></span><span class="tv">' + sum.bestScore + '<small>点</small></span></div>' +
      '<div><span class="tl"><ruby>挑戦<rt>ちょうせん</rt></ruby></span><span class="tv">' + sum.attempts + '<small>回</small></span></div>' +
      "</div>";
    if (sum.reviewTotal) {
      html += '<p class="today-review">ふくしゅう ' + sum.reviewScore + "/" + sum.reviewTotal + " ✓</p>";
    } else if (reviewAvailable()) {
      html += '<p class="today-review is-yet">ふくしゅうは まだ(<ruby>今週<rt>こんしゅう</rt></ruby>のテストのあとに 出るよ)</p>';
    }
    return html;
  }

  /* ================= ホーム ================= */

  function renderHome() {
    var name = studentName();
    $("home-title").textContent = (name ? name + "の" : "") + "単語テスト";
    document.title = (name ? name + "の" : "") + "単語テスト";
    var t = today();
    $("home-date").textContent = D.long(t);

    var streak = currentStreak();
    $("home-streak").innerHTML = streak > 0
      ? '🔥 <b>' + streak + '</b> 日<ruby>連続<rt>れんぞく</rt></ruby>!'
      : '🔥 きょうから はじめよう!';
    $("home-streak").classList.toggle("is-zero", streak === 0);

    $("home-today").innerHTML =
      '<h2 class="card-title">きょうの<ruby>記録<rt>きろく</rt></ruby></h2>' + todayHtml(todaySummary());

    // 週の選択
    var sel = $("week-select");
    var weeks = (state.words && state.words.weeks) || [];
    sel.innerHTML = weeks.slice().sort(function (a, b) { return b.week - a.week; }).map(function (w) {
      var cur = w.week === state.words.currentWeek ? "(今週)" : "(ふくしゅう)";
      return '<option value="' + w.week + '"' + (w.week === state.selectedWeek ? " selected" : "") + ">" +
        esc(weekLabel(w) + " " + cur) + "</option>";
    }).join("");
    sel.disabled = weeks.length <= 1;
    $("btn-start").disabled = !weekObj(state.selectedWeek);

    renderMiniCal(t);

    $("row-autospeak").hidden = !Tango.speech.supported;
    $("set-autospeak").checked = !!state.settings.autoSpeak;

    $("home-note").textContent = Tango.api.isConfigured()
      ? ""
      : "ためし運転モード:記録はこの端末にだけ保存されます(js/config.js に GAS の URL を設定してください)";
  }

  function renderMiniCal(t) {
    var groups = Tango.stats.groupByDate(myAttempts());
    var html = "";
    var start = D.addDays(t, -13);
    for (var i = 0; i < 14; i++) {
      var d = D.addDays(start, i);
      var sum = Tango.stats.summarizeDay(groups[d]);
      var perfect = sum && sum.firstScore === sum.total;
      var cls = "mc-day" + (sum ? " done" : "") + (d === t ? " today" : "");
      var wd = D.weekday(d);
      html += '<div class="' + cls + '" title="' + esc(D.long(d)) + '">' +
        '<span class="mc-wd wd' + wd + '">' + D.WD[wd] + "</span>" +
        '<span class="mc-num">' + (perfect ? "⭐" : d.slice(8).replace(/^0/, "")) + "</span>" +
        "</div>";
    }
    $("home-cal").innerHTML = html;
  }

  /* ================= テスト ================= */

  function newAttemptId() {
    return "a_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  /**
   * @param practiceItems  null なら正式なテスト。[{word, week}] なら記録しない練習
   */
  function startTest(practiceItems) {
    var wk = weekObj(state.selectedWeek);
    if (!wk) return;
    var practice = !!practiceItems;
    var mainQs, reviewQs = [];

    if (practice) {
      mainQs = Tango.quiz.buildMixed(practiceItems, state.words);
    } else {
      var pools = Tango.quiz.poolsFor(state.words, wk.week);
      mainQs = Tango.quiz.build(pools.same, pools.same, pools.others);
      mainQs.forEach(function (q) { q.week = wk.week; });
      // 復習は「今週」のテストで、その日まだ復習していないときだけ
      if (wk.week === state.words.currentWeek && !reviewDoneToday()) {
        var items = Tango.review.pick(state.words, today(), reviewCount());
        reviewQs = Tango.quiz.buildMixed(items, state.words);
      }
    }

    state.session = {
      attemptId: practice ? null : newAttemptId(),
      practice: practice,
      week: wk.week,
      startedAt: new Date().toISOString(),
      startedMs: Date.now(),
      date: today(),
      mainQs: mainQs,
      reviewQs: reviewQs,
      phase: "main",
      index: 0,
      score: 0,
      wrong: [],        // [{word, week}]
      reviewScore: 0,
      reviewWrong: [],  // [{word, week}]
      locked: false,
    };

    $("q-practice").hidden = !practice;
    $("q-speak").hidden = !Tango.speech.supported;
    show("quiz");
    renderQuestion(); // タップの処理の中で読み上げる(iPhone 対策)
  }

  function currentList(s) {
    return s.phase === "review" ? s.reviewQs : s.mainQs;
  }

  function renderQuestion() {
    var s = state.session;
    var list = currentList(s);
    var q = list[s.index];
    var n = list.length;
    var isReview = s.phase === "review";
    s.locked = false;

    $("screen-quiz").classList.toggle("is-review", isReview);
    $("q-review").hidden = !isReview;
    if (isReview) $("q-review").textContent = "ふくしゅう(第" + q.week + "週の単語)";

    $("q-progress").textContent = (s.index + 1) + "/" + n;
    $("q-bar").style.width = (s.index / n * 100) + "%";
    $("q-en").textContent = q.word.en;
    $("q-en").classList.toggle("long", q.word.en.length >= 9);
    $("q-kana").textContent = q.word.enKana || "";
    $("btn-next").hidden = true;

    $("q-choices").innerHTML = q.choices.map(function (c, i) {
      return '<button class="choice" type="button" data-i="' + i + '">' +
        '<span class="choice-mark" aria-hidden="true"></span>' +
        '<span class="choice-ja">' + Tango.rubyJa(c.ja, c.jaKana) + "</span>" +
        "</button>";
    }).join("");

    if (state.settings.autoSpeak && Tango.speech.isUnlocked()) Tango.speech.speak(q.word.en);
  }

  function choose(i) {
    var s = state.session;
    if (!s || s.locked) return;
    s.locked = true;
    var q = currentList(s)[s.index];
    var buttons = $("q-choices").querySelectorAll(".choice");
    var chosen = q.choices[i];
    var isReview = s.phase === "review";

    buttons.forEach(function (b, k) {
      b.disabled = true;
      if (q.choices[k].correct) {
        b.classList.add("is-correct");
        b.querySelector(".choice-mark").textContent = "○";
      }
    });

    if (chosen.correct) {
      if (isReview) s.reviewScore++; else s.score++;
      Tango.sound.correct();
      setTimeout(nextQuestion, 600);
    } else {
      (isReview ? s.reviewWrong : s.wrong).push({ word: q.word, week: q.week });
      buttons[i].classList.add("is-wrong");
      buttons[i].querySelector(".choice-mark").textContent = "✕";
      $("btn-next").hidden = false;
      $("btn-next").focus({ preventScroll: true });
    }
  }

  function nextQuestion() {
    var s = state.session;
    if (!s) return;
    s.index++;
    if (s.index < currentList(s).length) {
      renderQuestion();
      return;
    }
    $("q-bar").style.width = "100%";
    if (s.phase === "main" && s.reviewQs.length) {
      showBreak();
    } else {
      finishTest();
    }
  }

  function showBreak() {
    var s = state.session;
    $("b-score").textContent = s.score;
    $("b-total").textContent = "/" + s.mainQs.length;
    $("b-main-total").textContent = s.mainQs.length;
    $("b-review-total").textContent = s.reviewQs.length;
    show("break");
  }

  function startReview() {
    var s = state.session;
    if (!s) return;
    Tango.speech.unlock();
    s.phase = "review";
    s.index = 0;
    show("quiz");
    renderQuestion();
  }

  function quitTest() {
    var s = state.session;
    var text = s && s.phase === "review"
      ? "ふくしゅうの とちゅうで やめると、きょうの このテストは きろくされないよ。やめる?"
      : "とちゅうで やめると、こんかいの きろくは のこらないよ。やめる?";
    confirmDialog(text).then(function (yes) {
      if (!yes || state.session !== s) return;
      state.session = null; // 途中でやめた挑戦は記録しない
      renderHome();
      show("home");
    });
  }

  /* ================= 結果 ================= */

  function finishTest() {
    var s = state.session;
    state.session = null;
    var enOf = function (it) { return it.word.en; };

    var result = {
      practice: s.practice,
      week: s.week,
      score: s.score,
      total: s.mainQs.length,
      wrongItems: s.wrong,
      reviewScore: s.reviewScore,
      reviewTotal: s.reviewQs.length,
      reviewWrongItems: s.reviewWrong,
      attemptId: s.attemptId,
      serverToday: null,
    };
    state.lastResult = result;

    if (!s.practice) {
      var attempt = {
        attemptId: s.attemptId,
        studentId: cfg.STUDENT_ID || "",
        date: s.date,
        startedAt: s.startedAt,
        finishedAt: new Date().toISOString(),
        week: s.week,
        mode: "en2ja",
        score: s.score,
        total: s.mainQs.length,
        wrong: s.wrong.map(enOf),
        durationSec: Math.round((Date.now() - s.startedMs) / 1000),
        reviewScore: s.reviewScore,
        reviewTotal: s.reviewQs.length,
        reviewWrong: s.reviewWrong.map(enOf),
        reviewWords: s.reviewQs.map(function (q) { return q.word.en; }),
      };
      S.addAttempt(attempt);
      if (attempt.reviewTotal) Tango.review.record(s.date, attempt.reviewWords, attempt.reviewWrong);
      if (Tango.api.isConfigured()) S.enqueue(attempt);
    }

    renderResult();
    show("result");

    if (!s.practice) sendAndUpdate(result);
  }

  function resultMessage(score, total) {
    if (score === total) return "パーフェクト!🎉";
    if (score / total >= 0.8) return "すごい!";
    return "毎日やれば ぜったい おぼえられる!";
  }

  function renderResult() {
    var r = state.lastResult;
    $("r-practice").hidden = !r.practice;
    $("r-score").textContent = r.score;
    $("r-total").textContent = "/" + r.total;
    $("r-msg").textContent = resultMessage(r.score, r.total);
    $("screen-result").classList.toggle("is-perfect", r.score === r.total);

    $("r-review").hidden = !r.reviewTotal;
    $("r-review").innerHTML = r.reviewTotal
      ? '<span>ふくしゅう</span><span class="rv-num">' + r.reviewScore + '</span><span class="rv-total">/' + r.reviewTotal + "</span>" +
        (r.reviewScore === r.reviewTotal ? "<span>🎉</span>" : "")
      : "";

    // 今日の記録(まずローカルで計算し、サーバーの返事が来たら上書き)
    var sum = r.serverToday || todaySummary();
    $("r-today").hidden = r.practice;
    $("r-today").innerHTML = '<h2 class="card-title">きょうの<ruby>記録<rt>きろく</rt></ruby></h2>' + todayHtml(sum);

    var mixed = r.practice; // 練習は いろいろな週がまざる
    $("r-wrong-card").hidden = r.wrongItems.length === 0;
    $("r-wrong-title").innerHTML = r.reviewTotal
      ? "<ruby>今週<rt>こんしゅう</rt></ruby>で まちがえた<ruby>単語<rt>たんご</rt></ruby>"
      : "まちがえた<ruby>単語<rt>たんご</rt></ruby>";
    $("r-wrong").innerHTML = r.wrongItems.map(function (it) {
      return wordItemHtml(it.word, mixed && it.week !== state.words.currentWeek ? it.week : null);
    }).join("");
    $("r-rwrong-card").hidden = r.reviewWrongItems.length === 0;
    $("r-rwrong").innerHTML = r.reviewWrongItems.map(function (it) { return wordItemHtml(it.word, it.week); }).join("");

    $("btn-line").hidden = r.practice;
    $("btn-copy").hidden = r.practice;
    $("btn-again").innerHTML = r.practice
      ? "ふつうのテストを する"
      : "もう<ruby>一回<rt>いっかい</rt></ruby>";
    $("btn-practice").hidden = r.wrongItems.length + r.reviewWrongItems.length === 0;

    if (r.practice) setStatus("", "");
  }

  function setStatus(text, cls) {
    var el = $("r-status");
    el.textContent = text;
    el.className = "send-status" + (cls ? " " + cls : "");
  }

  function sendAndUpdate(result) {
    if (!Tango.api.isConfigured()) {
      setStatus("この端末に保存しました(ためし運転モード)", "is-local");
      return;
    }
    setStatus("きろくを送っています…", "is-sending");
    Tango.api.flushQueue().then(function (res) {
      if (state.lastResult !== result) return;
      var mine = res.sent[result.attemptId];
      if (mine) {
        if (mine.today) result.serverToday = mine.today;
        renderResult();
        setStatus("記録しました ✓", "is-ok");
      } else if (res.error && res.error.message === "unauthorized") {
        setStatus("合言葉(API_KEY)がちがうため送れませんでした。先生に知らせてね", "is-error");
      } else {
        setStatus("オフラインのため、あとで送ります", "is-pending");
      }
    }).catch(function () {
      if (state.lastResult === result) setStatus("オフラインのため、あとで送ります", "is-pending");
    });
  }

  /* ---------- LINE で送る ---------- */

  function lineMessage() {
    var r = state.lastResult;
    var t = today();
    var local = todaySummary();
    var sum = local || {
      firstScore: r.score, bestScore: r.score, attempts: 1, total: r.total, firstWrong: [],
      reviewScore: r.reviewTotal ? r.reviewScore : null, reviewTotal: r.reviewTotal, reviewWrong: [],
    };
    var st = r.serverToday;
    var first = st ? st.firstScore : sum.firstScore;
    var best = st ? st.bestScore : sum.bestScore;
    var attempts = st ? st.attempts : sum.attempts;
    var total = st ? st.total : sum.total;
    var revScore = st && st.reviewTotal ? st.reviewScore : sum.reviewScore;
    var revTotal = st && st.reviewTotal ? st.reviewTotal : sum.reviewTotal;
    var streak = currentStreak();

    var lines = [
      "📚 " + studentName() + "の単語テスト(" + D.short(t) + ")",
      weekLabel(weekObj(r.week)),
      "1回目:" + first + "/" + total + "点",
      "最高点:" + best + "/" + total + "点(" + attempts + "回挑戦)",
    ];
    if (revTotal) lines.push("復習:" + revScore + "/" + revTotal + "点");
    if (streak > 0) lines.push("🔥 " + streak + "日連続!");
    if (first === total) {
      lines.push("1回目でパーフェクト!🎉");
    } else {
      var fw = (local && local.firstWrong) || [];
      lines.push("まちがえた単語:" + (fw.length ? fw.join(", ") : "―"));
    }
    var rw = (local && local.reviewWrong) || [];
    if (revTotal && rw.length) lines.push("復習でまちがえた単語:" + rw.join(", "));
    return lines.join("\n");
  }

  function sendLine() {
    var url = "https://line.me/R/share?text=" + encodeURIComponent(lineMessage());
    window.location.href = url;
  }

  function copyText() {
    var text = lineMessage();
    var done = function () { toast("コピーしました"); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text) ? done() : toast("コピーできませんでした"); });
    } else {
      fallbackCopy(text) ? done() : toast("コピーできませんでした");
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  /* ================= 単語リスト ================= */

  function renderList() {
    var wk = weekObj(state.selectedWeek);
    $("list-title").textContent = weekLabel(wk) + "(" + (wk ? wk.words.length : 0) + "語)";
    $("list-words").innerHTML = wk ? wk.words.map(function (w) { return wordItemHtml(w); }).join("") : "";
  }

  /* ================= 単語データ ================= */

  function applyWords(data, fromServer) {
    var prevCurrent = state.words && state.words.currentWeek;
    state.words = data;
    var exists = (data.weeks || []).some(function (w) { return w.week === state.selectedWeek; });
    // 初回、今週が変わったとき、選んでいた週がなくなったときは「今週」にする
    if (state.selectedWeek == null || !exists || (fromServer && prevCurrent !== data.currentWeek)) {
      state.selectedWeek = data.currentWeek;
    }
  }

  function loadWords() {
    var cached = S.getWords();
    applyWords(cached && cached.weeks && cached.weeks.length ? cached : Tango.FALLBACK_WORDS, false);
    renderHome();

    Tango.api.fetchWords().then(function (data) {
      if (!data.weeks || !data.weeks.length) return;
      S.saveWords(data);
      applyWords(data, true);
      if (!$("screen-home").hidden) renderHome();
    }).catch(function () { /* キャッシュのまま使う */ });

    maybeRebuildReview();
  }

  /** この端末に復習の記録がなければ、スプレッドシートの記録から作り直す(スマホを変えたとき用) */
  function maybeRebuildReview() {
    if (!Tango.api.isConfigured() || !Tango.review.needsRebuild()) return;
    Tango.api.fetchHistory().then(function (res) {
      if (Tango.review.needsRebuild()) Tango.review.rebuild(res.reviews || []);
    }).catch(function () { /* 次に開いたときにまた試す */ });
  }

  /* ================= イベント ================= */

  function bind() {
    $("btn-start").addEventListener("click", function () {
      Tango.speech.unlock();
      startTest(null);
    });
    $("week-select").addEventListener("change", function (e) {
      state.selectedWeek = parseInt(e.target.value, 10);
    });
    $("btn-list").addEventListener("click", function () {
      renderList();
      show("list");
    });
    $("btn-list-back").addEventListener("click", function () { renderHome(); show("home"); });
    $("btn-list-back2").addEventListener("click", function () { renderHome(); show("home"); });

    $("set-autospeak").addEventListener("change", function (e) {
      state.settings.autoSpeak = e.target.checked;
      S.saveSettings(state.settings);
    });

    $("q-choices").addEventListener("click", function (e) {
      var b = e.target.closest(".choice");
      if (b) choose(parseInt(b.getAttribute("data-i"), 10));
    });
    $("btn-next").addEventListener("click", nextQuestion);
    $("q-speak").addEventListener("click", function () {
      var s = state.session;
      if (s) Tango.speech.speak(currentList(s)[s.index].word.en);
    });
    $("btn-quit").addEventListener("click", quitTest);
    $("btn-review").addEventListener("click", startReview);

    $("btn-line").addEventListener("click", sendLine);
    $("btn-copy").addEventListener("click", copyText);
    $("btn-again").addEventListener("click", function () {
      Tango.speech.unlock();
      if (state.lastResult && weekObj(state.lastResult.week)) state.selectedWeek = state.lastResult.week;
      startTest(null);
    });
    $("btn-practice").addEventListener("click", function () {
      Tango.speech.unlock();
      var r = state.lastResult;
      if (!r) return;
      var items = r.wrongItems.concat(r.reviewWrongItems).filter(function (it) { return it.word.ja; });
      if (!items.length) return;
      startTest(items);
    });
    $("btn-home").addEventListener("click", function () { renderHome(); show("home"); });

    // 一覧の🔊
    document.addEventListener("click", function (e) {
      var b = e.target.closest("[data-speak]");
      if (b) Tango.speech.speak(b.getAttribute("data-speak"));
    });

    window.addEventListener("online", function () { Tango.api.flushQueue(); });

    // 日付が変わったあとにアプリへ戻ってきたら、ホームを描き直す
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible" && !$("screen-home").hidden) renderHome();
      if (document.visibilityState === "visible") Tango.api.flushQueue();
    });
  }

  bind();
  loadWords();
  Tango.api.flushQueue();

  // コンソールからの確認用
  Tango.app = { state: state, lineMessage: lineMessage };
})();
