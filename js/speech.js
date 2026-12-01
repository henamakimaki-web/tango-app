/*
 * 発音の読み上げ(speechSynthesis)と、正解の効果音
 *
 * iPhone では最初の読み上げをユーザーの操作(タップ)の中で鳴らす必要がある。
 * そのため自動読み上げは「テストをはじめる」を押してから有効にする(unlock)。
 */
window.Tango = window.Tango || {};

Tango.speech = (function () {
  var supported = typeof window !== "undefined" &&
    "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
  var voice = null;
  var unlocked = false;

  function pickVoice() {
    if (!supported) return;
    var voices = window.speechSynthesis.getVoices() || [];
    var us = voices.filter(function (v) { return /^en[-_]US/i.test(v.lang); });
    var en = voices.filter(function (v) { return /^en/i.test(v.lang); });
    // ローカルの声(オフラインでも鳴る)を優先する
    var local = function (list) { return list.filter(function (v) { return v.localService; })[0]; };
    voice = local(us) || us[0] || local(en) || en[0] || null;
  }

  if (supported) {
    pickVoice();
    if (typeof window.speechSynthesis.addEventListener === "function") {
      window.speechSynthesis.addEventListener("voiceschanged", pickVoice);
    } else {
      window.speechSynthesis.onvoiceschanged = pickVoice;
    }
  }

  function speak(text) {
    if (!supported || !text) return;
    try {
      var synth = window.speechSynthesis;
      synth.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = "en-US";
      u.rate = 0.85;
      if (voice) u.voice = voice;
      synth.speak(u);
    } catch (e) { /* 鳴らなくても先に進める */ }
  }

  /** タップの処理の中で呼ぶ。以降は自動読み上げしてよい */
  function unlock() {
    unlocked = true;
    Tango.sound.unlock();
  }

  return {
    supported: supported,
    speak: speak,
    unlock: unlock,
    isUnlocked: function () { return unlocked; },
  };
})();

/* ---------- 効果音(Web Audio で作る。音声ファイルは使わない) ---------- */
Tango.sound = (function () {
  var ctx = null;

  function unlock() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!ctx) ctx = new AC();
      if (ctx.state === "suspended") ctx.resume();
    } catch (e) { ctx = null; }
  }

  function tone(freq, start, dur, gainValue) {
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  /** ピンポン♪ */
  function correct() {
    if (!ctx) return;
    try {
      var t = ctx.currentTime;
      tone(880, t, 0.12, 0.18);
      tone(1318.5, t + 0.1, 0.22, 0.18);
    } catch (e) { /* noop */ }
  }

  return { unlock: unlock, correct: correct };
})();
