'use strict';
// フレネミー診断（オリジナル質問20問・5段階評価）。ロールは付けない。
// 回答は customId に入れて持ち回るので、Bot が再起動しても途中から続けられる。
const { ActionRowBuilder, ButtonBuilder, EmbedBuilder } = require('discord.js');
const { SCALE } = require('./mbti');

const PREFIX = 'frenemy:';
const SHARE_PREFIX = 'frenemy:s:';

// sign: 1=「そう思う」ほどフレネミー寄り、-1=逆
const QUESTIONS = [
  { sign: 1, text: '友だちの良いニュースを聞くと、素直に喜べないことがある' },
  { sign: -1, text: '友だちが褒められていると、自分のことのようにうれしい' },
  { sign: 1, text: '本人がいないところで、その人の話題で盛り上がることがある' },
  { sign: 1, text: '友だちの失敗談を、つい他の人にも話してしまう' },
  { sign: -1, text: '誰かの悪口が始まっても、話を合わせずに流すほうだ' },
  { sign: 1, text: '「それいいね」と言いつつ、内心ではそう思っていないことがある' },
  { sign: 1, text: '友だちと自分を、見た目や持ち物などでつい比べてしまう' },
  { sign: -1, text: '友だちが自分より目立っていても、特に気にならない' },
  { sign: 1, text: '先に約束していても、もっと楽しそうな予定が入ったらそっちを選ぶ' },
  { sign: 1, text: '仲の良い人のSNSを、ついこまめにチェックしてしまう' },
  { sign: -1, text: '頼まれごとは、見返りを考えずに引き受ける' },
  { sign: 1, text: '冗談っぽく、相手が気にしていることをいじることがある' },
  { sign: 1, text: 'グループの中で、自分が一番の情報通でいたい' },
  { sign: -1, text: '友だちの恋愛や仕事がうまくいくと、心から応援できる' },
  { sign: 1, text: '仲が良いふりをしているけど、本当は苦手な人がいる' },
  { sign: 1, text: '秘密を打ち明けられると、誰かに話したくてうずうずする' },
  { sign: -1, text: '相手に不満があるときは、陰で言わずに本人に直接伝える' },
  { sign: 1, text: '友だちが新しいものを手に入れると、ちょっと張り合いたくなる' },
  { sign: 1, text: '相手がうまくいかなかった話を聞いて、少しスッとしたことがある' },
  { sign: -1, text: '誰に対しても、表と裏で態度を変えないほうだ' },
];

// フレネミー度の段階（下限%, 名前, 説明）
const LEVELS = [
  [80, '真性フレネミー', '友だちの顔をしたライバル。笑顔の裏で、しっかり張り合っているかも。ある意味ブレない強さの持ち主。'],
  [60, '隠れフレネミー', 'ふだんは仲良し、でも心の中ではちょっと黒い一面も。噂話や張り合いはほどほどに。'],
  [40, 'グレーゾーン', '誰もが持っている程度の黒さ。相手によって顔を使い分けているところがあるかも。'],
  [20, '頼れるいい友だち', 'たまに嫉妬することはあっても、基本はちゃんと味方。安心して付き合える人。'],
  [0, '天使の親友', '裏表ほぼゼロ。人の幸せを素直に喜べる、まわりにとって貴重な存在。'],
];

function parseCustomId(customId) {
  const m = new RegExp(`^frenemy:a:([0-4]{0,${QUESTIONS.length - 1}}):([0-4])$`).exec(customId || '');
  return m ? m[1] + m[2] : null;
}

function parseShareId(customId) {
  const m = new RegExp(`^frenemy:s:([0-4]{${QUESTIONS.length}})$`).exec(customId || '');
  return m ? m[1] : null;
}

function score(answers) {
  let total = 0;
  [...answers].forEach((ch, i) => { total += SCALE[Number(ch)].value * QUESTIONS[i].sign; });
  const max = QUESTIONS.length * 2;
  const percent = Math.round(((total + max) / (2 * max)) * 100);
  const [, title, text] = LEVELS.find(([min]) => percent >= min);
  return { percent, title, text };
}

function questionPayload(answers = '') {
  const i = answers.length;
  const filled = Math.round((i / QUESTIONS.length) * 10);
  const embed = new EmbedBuilder()
    .setTitle(`フレネミー診断 ${i + 1} / ${QUESTIONS.length}`)
    .setDescription(`**${QUESTIONS[i].text}**\n\n${'■'.repeat(filled)}${'□'.repeat(10 - filled)}`)
    .setColor(0x9b59b6);
  const row = new ActionRowBuilder().addComponents(SCALE.map((s, idx) =>
    new ButtonBuilder().setCustomId(`${PREFIX}a:${answers}:${idx}`).setLabel(s.label).setStyle(s.style)));
  return { embeds: [embed], components: [row] };
}

function bar(percent) {
  const filled = Math.round(percent / 10);
  return '█'.repeat(filled) + '░'.repeat(10 - filled);
}

function body(result) {
  return `フレネミー度 **${result.percent}%**\n天使 \`${bar(result.percent)}\` フレネミー\n\n**${result.title}**\n${result.text}`;
}

function resultPayload(result, answers) {
  const embed = new EmbedBuilder()
    .setTitle(`フレネミー診断の結果：${result.title}`)
    .setDescription(body(result))
    .setFooter({ text: 'もう一度 /フレネミー診断 でやり直せます' })
    .setColor(0x9b59b6);
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(SHARE_PREFIX + answers).setLabel('結果をみんなに共有する').setStyle(1));
  return { embeds: [embed], components: [row] };
}

function shareEmbed(result, name) {
  return new EmbedBuilder()
    .setTitle(`${name} さんのフレネミー度：${result.percent}%`)
    .setDescription(body(result))
    .setFooter({ text: '/フレネミー診断 で診断できます' })
    .setColor(0x9b59b6);
}

module.exports = { QUESTIONS, LEVELS, PREFIX, SHARE_PREFIX, parseCustomId, parseShareId, score, questionPayload, resultPayload, shareEmbed };
