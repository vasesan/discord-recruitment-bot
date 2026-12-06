'use strict';
// 手動構成のフリーチャット計画（純粋関数）。
// slots: 運営者が作った常設VC（順番どおり）。削除・改名・権限変更をしない。
// extras: Bot が作った追加VC。常設がすべて使用中のときだけ空きを1つ用意し、不要になったら削除する。
function planFreeChat({ slots, extras, displayName }) {
  const anyActive = slots.some((slot) => slot.active) || extras.some((extra) => extra.active);
  const needSpare = slots.length > 0 && slots.every((slot) => slot.active);
  const activeExtras = extras.filter((extra) => extra.active);
  const emptyExtras = extras.filter((extra) => !extra.active);
  const spare = needSpare ? emptyExtras[0] || null : null;
  const remove = emptyExtras.filter((extra) => extra !== spare).map((extra) => extra.id);
  const rename = [];
  let index = slots.length + 1;
  for (const extra of [...activeExtras, ...(spare ? [spare] : [])]) {
    const name = displayName(index++);
    if (extra.name !== name) rename.push({ id: extra.id, name });
  }
  const create = needSpare && !spare ? displayName(index) : null;
  const activeBySlot = {};
  slots.forEach((slot, i) => { activeBySlot[i + 1] = slot.active; });
  return { anyActive, remove, rename, create, activeBySlot };
}

module.exports = { planFreeChat };
