'use strict';
// MBTI風の簡易診断（オリジナル質問20問・5段階評価）。
// 回答は customId に入れて持ち回るので、Bot が再起動しても途中から続けられる。
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');

const AXES = [
  { first: 'E', second: 'I', label: ['外向', '内向'], name: '興味の方向' },
  { first: 'S', second: 'N', label: ['感覚', '直観'], name: 'ものの見方' },
  { first: 'T', second: 'F', label: ['思考', '感情'], name: '判断のしかた' },
  { first: 'J', second: 'P', label: ['判断', '知覚'], name: '外界への接し方' },
];
const TYPES = [];
for (const a of 'EI') for (const b of 'SN') for (const c of 'TF') for (const d of 'JP') TYPES.push(a + b + c + d);

// axis: AXES の番号 / sign: 1=「そう思う」で first 寄り、-1=second 寄り
const QUESTIONS = [
  { axis: 0, sign: 1, text: '初対面の人ともすぐに打ち解けられる' },
  { axis: 1, sign: 1, text: '説明書やレシピは書いてある手順どおりに進めたい' },
  { axis: 2, sign: 1, text: '相談されたら、気持ちに寄り添うより解決策を伝えたい' },
  { axis: 3, sign: 1, text: '旅行は行き先や時間を事前にしっかり決めておきたい' },
  { axis: 0, sign: -1, text: '大人数で遊んだ後は、一人の時間で回復したくなる' },
  { axis: 1, sign: -1, text: '「もしも〜だったら」と空想するのが好きだ' },
  { axis: 2, sign: -1, text: '決めごとをするとき、みんなが気持ちよく過ごせるかを一番に考える' },
  { axis: 3, sign: -1, text: '予定はざっくりにして、その場の気分で動きたい' },
  { axis: 0, sign: 1, text: '考えごとは、誰かに話しながら整理するほうだ' },
  { axis: 1, sign: 1, text: '新しいアイデアより、実績のあるやり方を信頼する' },
  { axis: 2, sign: 1, text: '仲の良い相手でも、間違っていればはっきり指摘する' },
  { axis: 3, sign: 1, text: '締め切りのある作業は早めに片付けておきたい' },
  { axis: 0, sign: -1, text: '通話やVCより、テキストでやりとりするほうが気楽だ' },
  { axis: 1, sign: -1, text: '細かい事実より、全体の流れや意味のほうが気になる' },
  { axis: 2, sign: -1, text: '人の気持ちの変化に気づきやすいほうだ' },
  { axis: 3, sign: -1, text: '部屋や持ち物は多少散らかっていても気にならない' },
  { axis: 0, sign: 1, text: 'イベントや集まりがあると聞くとワクワクする' },
  { axis: 1, sign: 1, text: '話をするときは、具体的な例や数字があるほうが分かりやすい' },
  { axis: 2, sign: 1, text: '物事は感情よりも筋が通っているかで判断する' },
  { axis: 3, sign: -1, text: 'いくつも選択肢を残しておき、決めるのはギリギリでいい' },
];
const SCALE = [
  { value: 2, label: 'そう思う', style: ButtonStyle.Success },
  { value: 1, label: 'ややそう思う', style: ButtonStyle.Success },
  { value: 0, label: 'どちらでもない', style: ButtonStyle.Secondary },
  { value: -1, label: 'ややそう思わない', style: ButtonStyle.Danger },
  { value: -2, label: 'そう思わない', style: ButtonStyle.Danger },
];
// 回答は 0..4 の数字1文字（SCALE の並び順）で記録する
const PREFIX = 'mbti:';

function parseCustomId(customId) {
  const m = /^mbti:a:([0-4]{0,19}):([0-4])$/.exec(customId || '');
  return m ? m[1] + m[2] : null;
}

function score(answers) {
  const totals = [0, 0, 0, 0];
  const max = [0, 0, 0, 0];
  const last = [0, 0, 0, 0];
  [...answers].forEach((ch, i) => {
    const q = QUESTIONS[i];
    const v = SCALE[Number(ch)].value * q.sign;
    totals[q.axis] += v;
    max[q.axis] += 2;
    if (v) last[q.axis] = v;
  });
  const letters = AXES.map((axis, i) => {
    // 同点なら、最後にはっきり答えた質問の向きで決める（すべて中立なら second）
    const t = totals[i] || last[i];
    return t > 0 ? axis.first : axis.second;
  });
  const percents = AXES.map((_, i) => Math.round(50 + (totals[i] / (max[i] || 1)) * 50));
  return { type: letters.join(''), percents };
}

function questionPayload(answers = '') {
  const i = answers.length;
  const q = QUESTIONS[i];
  const filled = Math.round((i / QUESTIONS.length) * 10);
  const embed = new EmbedBuilder()
    .setTitle(`MBTI簡易診断 ${i + 1} / ${QUESTIONS.length}`)
    .setDescription(`**${q.text}**\n\n${'■'.repeat(filled)}${'□'.repeat(10 - filled)}`)
    .setColor(0x5865f2);
  const row = new ActionRowBuilder().addComponents(SCALE.map((s, idx) =>
    new ButtonBuilder().setCustomId(`${PREFIX}a:${answers}:${idx}`).setLabel(s.label).setStyle(s.style)));
  return { embeds: [embed], components: [row] };
}

// 軸ごとに「どちら寄りか」をバーと割合で見せる（結果のタイプ側の割合を表示）
function axisField(axis, percentFirst, letter) {
  const firstSide = letter === axis.first;
  const pct = firstSide ? percentFirst : 100 - percentFirst;
  const filled = Math.round(percentFirst / 10);
  const bar = '█'.repeat(filled) + '░'.repeat(10 - filled);
  const label = axis.label[firstSide ? 0 : 1];
  return {
    name: `${axis.name}：${label}型 ${pct}%`,
    value: `${axis.label[0]} ${axis.first} \`${bar}\` ${axis.second} ${axis.label[1]}`,
  };
}

function resultEmbed(result, roleNote) {
  const embed = new EmbedBuilder()
    .setTitle(`診断結果：${result.type}`)
    .setFooter({ text: 'もう一度 /mbti でやり直せます' })
    .setColor(0x57f287);
  embed.addFields(AXES.map((axis, i) => axisField(axis, result.percents[i], result.type[i])));
  if (roleNote) embed.setDescription(roleNote);
  return embed;
}

module.exports = { axisField, AXES, TYPES, QUESTIONS, SCALE, PREFIX, parseCustomId, score, questionPayload, resultEmbed };
