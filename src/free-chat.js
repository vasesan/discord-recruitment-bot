'use strict';
// 手動構成のフリーチャット計画（純粋関数）。
// base: 運営者が作った常設のフリーチャット1。削除・改名・権限変更をしない。
// extras: Bot が管理する追加VC（2以降）。使用中のものは残して前詰めし、
//         「全部使用中」になったら空きを1つだけ用意する。空いたものは削除する。
function planFreeChat({ base, extras, displayName, max = 20 }) {
  const activeExtras = extras.filter((extra) => extra.active);
  const emptyExtras = extras.filter((extra) => !extra.active);
  // 常設1が空いていれば、それが空きVCの役目をする
  const needSpare = base.active && 1 + activeExtras.length < max;
  const spare = needSpare ? emptyExtras[0] || null : null;
  const remove = emptyExtras.filter((extra) => extra !== spare).map((extra) => extra.id);
  const rename = [];
  const activeByIndex = { 1: base.active };
  let index = 2;
  for (const extra of activeExtras) {
    activeByIndex[index] = true;
    const name = displayName(index++);
    if (extra.name !== name) rename.push({ id: extra.id, name });
  }
  if (spare) {
    const name = displayName(index++);
    if (spare.name !== name) rename.push({ id: spare.id, name });
  }
  const create = needSpare && !spare ? displayName(index) : null;
  // 1の直後に並べる順番（作成するVCはこの後ろに付く）
  const order = [...activeExtras, ...(spare ? [spare] : [])].map((extra) => extra.id);
  return { remove, rename, create, activeByIndex, order };
}

// 常設1の名前から番号付きの名前を作る（例：フリーチャット1 → フリーチャット2、〇〇-① → 〇〇-②）
const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫', '⑬', '⑭', '⑮', '⑯', '⑰', '⑱', '⑲', '⑳'];
function nameFromBase(baseName) {
  const name = String(baseName || 'フリーチャット');
  if (name.endsWith('①')) return (i) => name.slice(0, -1) + (CIRCLED[i - 1] || String(i));
  if (/1$/.test(name) && !/\d1$/.test(name)) return (i) => name.slice(0, -1) + i;
  if (/１$/.test(name)) return (i) => name.slice(0, -1) + String(i).replace(/\d/g, (d) => String.fromCharCode(0xff10 + Number(d)));
  return (i) => `${name}-${i}`;
}

module.exports = { planFreeChat, nameFromBase };
