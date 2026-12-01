/*
 * 設定ファイル(README.md の「フロントエンド」を参照)
 *
 * GAS_URL が空のあいだは「ためし運転モード」になる。
 *   - 単語は js/data.js の第1週を使う
 *   - 記録はこの端末(localStorage)にだけ保存する
 */
window.TANGO_CONFIG = {
  // Apps Script をウェブアプリとしてデプロイしたときの URL(.../exec)
  GAS_URL: "https://script.google.com/macros/s/AKfycby2dEIA3yOiyWURVfVbFMzeuQP-g57Jp45F4GshZGU19iAO087pnBddIBSrFlPY1FMd/exec",

  // スクリプトプロパティ API_KEY と同じ合言葉
  API_KEY: "153e402e9681447dbd2027c39b490b45",

  // 生徒ID(Attempts シートの student_id 列に入る)
  STUDENT_ID: "taro",

  // サーバーから名前が取れないときに使う名前
  DEFAULT_STUDENT_NAME: "しょうご",
};
