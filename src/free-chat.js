'use strict';
// 手動構成のフリーチャット計画（純粋関数）。
// base: 運営者が作った常設のフリーチャット1。削除・改名・権限変更をしない。
// extras: Bot が管理する追加VC（番号2以降）。名前は作成時に一度だけ付け、改名しない
//         （Discord はチャンネル名の変更を10分に2回までに制限しているため）。
// 規則：空いたVCはすぐ削除し、空きのVCは常に一番下（使用中の最大番号の次）に1つだけ置く。
//   - 1が空いていれば、空の追加VCはすべて削除（1が空きの役目）。
//   - 1が使用中なら、使用中の最大番号より大きい空きVCを1つだけ残し、他の空きは削除。無ければ最大番号+1で作る。
//   - 並び順は番号順。番号は飛ぶことがある（例：1・3・4）。
function planFreeChat({ base, extras, max = 20 }) {
  const sorted = [...extras].sort((a, b) => a.number - b.number);
  const active = sorted.filter((extra) => extra.active);
  const top = Math.max(1, ...active.map((extra) => extra.number));
  const needSpare = base.active && 1 + active.length < max;
  const spare = needSpare ? sorted.find((extra) => !extra.active && extra.number > top) || null : null;
  const remove = sorted.filter((extra) => !extra.active && extra !== spare).map((extra) => extra.id);
  const kept = sorted.filter((extra) => extra.active || extra === spare);
  const create = needSpare && !spare ? top + 1 : null;
  const activeByNumber = { 1: base.active };
  for (const extra of active) activeByNumber[extra.number] = true;
  return { remove, create, order: kept.map((extra) => ({ id: extra.id, number: extra.number })), activeByNumber };
}

// 追加VCに番号を割り当てる。保存済みの番号 → 名前から読んだ番号 → 空いている番号の順。重複したら後ろのものに別の番号を振る。
function assignNumbers(extras, parse) {
  const used = new Set();
  // 1回目：保存済み・名前どおりの番号を先に確保する（重複は後回し）
  const wanted = extras.map((extra) => {
    const number = Number.isInteger(extra.stored) && extra.stored >= 2 ? extra.stored : parse(extra.name);
    if (Number.isInteger(number) && number >= 2 && !used.has(number)) { used.add(number); return number; }
    return null;
  });
  // 2回目：残りに空いている番号を振る
  return extras.map((extra, i) => {
    let number = wanted[i];
    if (number === null) {
      number = 2;
      while (used.has(number)) number++;
      used.add(number);
    }
    return { ...extra, number };
  });
}

// 常設1の名前から番号付きの名前を作る（例：フリーチャット1 → フリーチャット2、〇〇-① → 〇〇-②）。parse はその逆。
const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫', '⑬', '⑭', '⑮', '⑯', '⑰', '⑱', '⑲', '⑳'];
const FULL = (text) => String(text).replace(/\d/g, (d) => String.fromCharCode(0xff10 + Number(d)));
const HALF = (text) => String(text).replace(/[０-９]/g, (d) => String(d.charCodeAt(0) - 0xff10));
function nameFromBase(baseName) {
  const name = String(baseName || 'フリーチャット');
  let prefix, format, parse;
  if (name.endsWith('①')) {
    prefix = name.slice(0, -1);
    format = (i) => prefix + (CIRCLED[i - 1] || String(i));
    parse = (text) => (CIRCLED.indexOf(text) + 1) || Number(text);
  } else if (/１$/.test(name)) {
    prefix = name.slice(0, -1);
    format = (i) => prefix + FULL(i);
    parse = (text) => Number(HALF(text));
  } else if (/1$/.test(name) && !/\d1$/.test(name)) {
    prefix = name.slice(0, -1);
    format = (i) => prefix + i;
    parse = (text) => Number(text);
  } else {
    prefix = name + '-';
    format = (i) => prefix + i;
    parse = (text) => Number(text);
  }
  const display = (i) => format(i);
  display.parse = (channelName) => {
    const text = String(channelName || '');
    if (!text.startsWith(prefix)) return null;
    const number = parse(text.slice(prefix.length));
    return Number.isInteger(number) ? number : null;
  };
  return display;
}

module.exports = { planFreeChat, assignNumbers, nameFromBase };
