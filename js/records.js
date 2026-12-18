/*
 * 記録ページ(先生・保護者向け、閲覧のみ)
 * カレンダー / 折れ線グラフ(SVG 自前描画) / 苦手な単語 / 日別の表
 */
(function () {
  var cfg = window.TANGO_CONFIG || {};
  var D = Tango.dates;
  var esc = Tango.esc;
  var $ = function (id) { return document.getElementById(id); };

  var DAYS = 60;
  var data = null;
  var byDate = {};
  var selected = null;

  /* ---------- 色(1回目の点数の割合 → 濃さ) ---------- */
  var SCALE = ["#FFE7C7", "#FFCF8F", "#FBAE5C", "#F08C2E", "#D86A10"];

  function colorFor(ratio) {
    var i = Math.min(SCALE.length - 1, Math.floor(ratio * SCALE.length));
    if (ratio >= 1) i = SCALE.length - 1;
    return { bg: SCALE[i], fg: i >= 3 ? "#fff" : "#5A3A10" };
  }

  /* ---------- 読み込み ---------- */

  function load() {
    $("rec-loading").hidden = false;
    $("rec-error").hidden = true;

    var p;
    if (Tango.api.isConfigured()) {
      p = Tango.api.fetchRecords(DAYS).then(function (res) {
        $("rec-note").textContent = "";
        return res;
      });
    } else {
      p = Promise.resolve(localRecords());
      $("rec-note").textContent = "ためし運転モード:この端末に保存された記録を表示しています。";
    }

    p.then(function (res) {
      data = res;
      byDate = {};
      (res.daily || []).forEach(function (d) { byDate[d.date] = d; });
      render();
      $("rec-loading").hidden = true;
      $("rec-body").hidden = false;
    }).catch(function (err) {
      $("rec-loading").hidden = true;
      var msg = err && err.message === "unauthorized"
        ? "合言葉(API_KEY)がちがうため、記録を読みこめませんでした。"
        : "記録を読みこめませんでした。電波のよいところで、もう一度ひらいてください。";
      $("rec-error").textContent = msg;
      $("rec-error").hidden = false;
    });
  }

  function localRecords() {
    var words = Tango.storage.getWords() || Tango.FALLBACK_WORDS;
    var dsh = words.dayStartHour || 0;
    var today = D.learningDate(new Date(), dsh);
    var mine = Tango.storage.getAttempts().filter(function (a) { return a.studentId === (cfg.STUDENT_ID || ""); });
    return Tango.stats.buildRecords(mine, today, DAYS, words, words.studentName || cfg.DEFAULT_STUDENT_NAME || "");
  }

  function todayStr() {
    if (data && data.today) return data.today;
    var words = Tango.storage.getWords() || Tango.FALLBACK_WORDS;
    return D.learningDate(new Date(), words.dayStartHour || 0);
  }

  /* ---------- 描画 ---------- */

  function render() {
    var name = data.studentName || cfg.DEFAULT_STUDENT_NAME || "";
    $("rec-title").textContent = (name ? name + "の" : "") + "単語テストの記録";
    document.title = $("rec-title").textContent;
    $("rec-sub").textContent = D.long(todayStr()) + " 時点";

    $("st-streak").innerHTML = data.streak + "<small>日</small>";
    $("st-longest").innerHTML = data.longestStreak + "<small>日</small>";
    renderAverage();
    renderCalendar();
    renderChart();
    renderWeak();
    renderTable();
  }

  function renderAverage() {
    var daily = data.daily || [];
    var week = data.currentWeek;
    if (week == null && daily.length) week = daily[daily.length - 1].week;
    var list = daily.filter(function (d) { return d.week === week && d.firstScore != null; });
    if (!list.length) {
      $("st-avg").textContent = "―";
      return;
    }
    var avg = list.reduce(function (s, d) { return s + d.firstScore; }, 0) / list.length;
    var total = list[list.length - 1].total;
    $("st-avg-label").innerHTML = "第" + week + "週の平均<br>(1回目)";
    $("st-avg").innerHTML = (Math.round(avg * 10) / 10) + "<small>/" + total + "</small>";
  }

  function renderCalendar() {
    var today = todayStr();
    var start = D.addDays(today, -D.weekday(today) - 28); // 5週間前の日曜日
    var html = D.WD.map(function (w) { return '<div class="cal-wd">' + w + "</div>"; }).join("");
    for (var i = 0; i < 35; i++) {
      var d = D.addDays(start, i);
      var rec = byDate[d];
      var cls = "cal-day";
      var style = "";
      var inner = '<span>' + Number(d.slice(8)) + "</span>";
      if (d > today) {
        cls += " is-future";
      } else if (rec) {
        var main = rec.firstScore != null ? rec : rec.ja2en; // 英→日がない日は 日→英 の1回目
        var c = colorFor(main && main.total ? main.firstScore / main.total : 0);
        style = ' style="background:' + c.bg + ";color:" + c.fg + '"';
        inner += '<span class="cd-score">' + (main.firstScore === main.total ? "⭐" : main.firstScore) + "</span>";
      }
      if (d === today) cls += " is-today";
      if (d === selected) cls += " is-selected";
      html += '<button type="button" class="' + cls + '" data-date="' + d + '"' + style +
        (d > today ? " disabled" : "") + ' aria-label="' + esc(D.long(d)) + '">' + inner + "</button>";
    }
    $("rec-cal").innerHTML = html;

    $("rec-cal-scale").innerHTML = '<span class="sw" style="background:#EFEAE4"></span>なし　低 ' +
      SCALE.map(function (c) { return '<span class="sw" style="background:' + c + '"></span>'; }).join("") + " 高";
  }

  function showDay(d) {
    selected = d;
    renderCalendar();
    var rec = byDate[d];
    var box = $("rec-day");
    box.hidden = false;
    if (!rec) {
      box.innerHTML = "<b>" + esc(D.long(d)) + "</b><p class=\"empty\">この日はテストをしていません</p>";
      return;
    }
    var dl = function (s, label, withTime) {
      return (label ? '<p class="day-mode">' + label + "</p>" : "") + "<dl>" +
        "<div><dt>1回目</dt><dd>" + s.firstScore + "<small>/" + s.total + "</small></dd></div>" +
        "<div><dt>最高</dt><dd>" + s.bestScore + "<small>/" + s.total + "</small></dd></div>" +
        "<div><dt>回数</dt><dd>" + s.attempts + "<small>回</small></dd></div>" +
        (withTime ? "<div><dt>時間</dt><dd>" + rec.minutes + "<small>分</small></dd></div>" : "") +
        "</dl>";
    };
    var hasEn = rec.firstScore != null;
    box.innerHTML = "<b>" + esc(D.long(d)) + "</b>　第" + rec.week + "週" +
      (hasEn ? dl(rec, rec.ja2en ? "英語 → 日本語" : "", true) : "") +
      (rec.ja2en ? dl(rec.ja2en, "日本語 → 英語", !hasEn) : "") +
      (rec.reviewTotal
        ? '<p class="day-review">復習(前の週の単語):<b>' + rec.reviewScore + "/" + rec.reviewTotal + "</b></p>"
        : "");
  }

  /* ---------- 折れ線グラフ(SVG) ---------- */

  function renderChart() {
    var today = todayStr();
    var N = 30;
    var W = 340, H = 200, L = 30, R = 10, T = 12, B = 26;
    var pw = W - L - R, ph = H - T - B;
    var days = [];
    for (var i = N - 1; i >= 0; i--) days.push(D.addDays(today, -i));

    var points = days.map(function (d, i) { return { i: i, d: d, rec: byDate[d] }; })
      .filter(function (p) { return p.rec && p.rec.firstScore != null; });

    var maxTotal = points.reduce(function (m, p) { return Math.max(m, p.rec.total); }, 0) || 25;
    var x = function (i) { return L + (pw * i) / (N - 1); };
    var y = function (v) { return T + ph - (ph * v) / maxTotal; };

    var svg = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="直近30日の点数の変化">';

    // 目盛り
    [0, 0.5, 1].forEach(function (f) {
      var v = Math.round(maxTotal * f);
      svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) +
        '" stroke="#EFE3D3" stroke-width="1"' + (f === 0 ? "" : ' stroke-dasharray="3 3"') + "/>";
      svg += '<text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" font-size="10" text-anchor="end" fill="#8C7F75">' + v + "</text>";
    });
    [0, 7, 14, 21, 29].forEach(function (i) {
      svg += '<text x="' + x(i) + '" y="' + (H - 8) + '" font-size="10" text-anchor="middle" fill="#8C7F75">' +
        D.short(days[i]) + "</text>";
    });

    if (!points.length) {
      svg += '<text x="' + (L + pw / 2) + '" y="' + (T + ph / 2) + '" font-size="13" text-anchor="middle" fill="#8C7F75">まだ記録がありません</text>';
    } else {
      var line = function (key, color, dash) {
        var path = points.map(function (p, k) {
          return (k ? "L" : "M") + x(p.i).toFixed(1) + " " + y(p.rec[key]).toFixed(1);
        }).join(" ");
        var s = '<path d="' + path + '" fill="none" stroke="' + color + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"' +
          (dash ? ' stroke-dasharray="5 4"' : "") + "/>";
        points.forEach(function (p) {
          s += '<circle cx="' + x(p.i).toFixed(1) + '" cy="' + y(p.rec[key]).toFixed(1) + '" r="3.5" fill="#fff" stroke="' + color + '" stroke-width="2">' +
            "<title>" + D.short(p.d) + " " + p.rec[key] + "点</title></circle>";
        });
        return s;
      };
      svg += line("bestScore", "#1F9D55", true);
      svg += line("firstScore", "#E8711A", false);
    }
    svg += "</svg>";
    $("rec-chart").innerHTML = svg;
  }

  /* ---------- 苦手な単語 ---------- */

  function renderWeak() {
    var list = data.weakWords || [];
    if (!list.length) {
      $("rec-weak").innerHTML = '<li class="empty" style="display:block;border:0">まちがえた単語はありません</li>';
      return;
    }
    var max = list[0].wrongCount || 1;
    $("rec-weak").innerHTML = list.map(function (w, i) {
      return "<li>" +
        '<span class="weak-rank">' + (i + 1) + "</span>" +
        '<span><span class="weak-en" lang="en">' + esc(w.en) + '</span><span class="weak-ja">' + esc(w.ja) + "</span></span>" +
        '<span class="weak-count">' + w.wrongCount + "回</span>" +
        '<span class="weak-bar"><span style="width:' + Math.round((w.wrongCount / max) * 100) + '%"></span></span>' +
        "</li>";
    }).join("");
  }

  /* ---------- 日別の表 ---------- */

  function renderTable() {
    var rows = (data.daily || []).slice().reverse();
    if (!rows.length) {
      $("rec-table").innerHTML = '<tr><td colspan="8" class="empty">まだ記録がありません</td></tr>';
      return;
    }
    var dash = "―";
    $("rec-table").innerHTML = rows.map(function (d) {
      var hasEn = d.firstScore != null;
      var ja = d.ja2en;
      return '<tr class="' + (hasEn && d.firstScore === d.total ? "is-perfect" : "") + '">' +
        "<td>" + esc(D.short(d.date)) + "(" + D.WD[D.weekday(d.date)] + ")</td>" +
        "<td>" + d.week + "</td>" +
        '<td class="num first">' + (hasEn ? d.firstScore + "/" + d.total : dash) + "</td>" +
        '<td class="num">' + (hasEn ? d.bestScore + "/" + d.total : dash) + "</td>" +
        '<td class="num">' + (hasEn ? d.attempts : dash) + "</td>" +
        '<td class="num ja2en">' + (ja ? ja.firstScore + "/" + ja.total + (ja.attempts > 1 ? "(最高" + ja.bestScore + ")" : "") : dash) + "</td>" +
        '<td class="num review">' + (d.reviewTotal ? d.reviewScore + "/" + d.reviewTotal : "―") + "</td>" +
        '<td class="num">' + d.minutes + "分</td>" +
        "</tr>";
    }).join("");
  }

  /* ---------- イベント ---------- */

  $("rec-cal").addEventListener("click", function (e) {
    var b = e.target.closest(".cal-day");
    if (b && !b.disabled) showDay(b.getAttribute("data-date"));
  });
  $("btn-reload").addEventListener("click", function () {
    $("rec-body").hidden = true;
    load();
  });

  load();
})();
