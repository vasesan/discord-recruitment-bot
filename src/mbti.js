'use strict';
// MBTI風の簡易診断（オリジナル質問50問・5段階評価）。4文字タイプに加えて A/T（自己主張型/慎重型）も出す。
// 回答は customId に入れて持ち回るので、Bot が再起動しても途中から続けられる。
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');

const AXES = [
  { first: 'E', second: 'I', label: ['外向', '内向'], name: '興味の方向' },
  { first: 'S', second: 'N', label: ['感覚', '直観'], name: 'ものの見方' },
  { first: 'T', second: 'F', label: ['思考', '感情'], name: '判断のしかた' },
  { first: 'J', second: 'P', label: ['判断', '知覚'], name: '外界への接し方' },
  // ロールには使わない5つ目の軸
  { first: 'A', second: 'T', label: ['自己主張', '慎重'], name: '心の持ちよう' },
];
const TYPES = [];
for (const a of 'EI') for (const b of 'SN') for (const c of 'TF') for (const d of 'JP') TYPES.push(a + b + c + d);

// axis: AXES の番号 / sign: 1=「そう思う」で first 寄り、-1=second 寄り
const BASE_QUESTIONS = [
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
  { axis: 0, sign: -1, text: '自分から話題を振るより、聞き役に回ることが多い' },
  { axis: 1, sign: 1, text: '物事は実際にやってみて、手で覚えるほうが得意だ' },
  { axis: 2, sign: -1, text: '誰かが落ち込んでいると、自分のことのように気になる' },
  { axis: 3, sign: 1, text: 'やることリストを作って、順番に片付けていくのが好きだ' },
  { axis: 0, sign: 1, text: '休みの日は家にいるより、外に出かけたくなる' },
  { axis: 1, sign: -1, text: '同じ作業をくり返すより、新しいやり方を試したくなる' },
  { axis: 2, sign: 1, text: 'ゲームや話し合いでは、勝ち負けや効率を重視するほうだ' },
  { axis: 3, sign: -1, text: '急な予定変更があっても、むしろ楽しめる' },
  { axis: 0, sign: -1, text: '知らない人が多い場では、なかなか自分から話しかけられない' },
  { axis: 1, sign: 1, text: '将来の夢より、今目の前にある現実的な問題を優先する' },
  { axis: 2, sign: -1, text: '正しいことでも、相手が傷つきそうなら言い方をかなり選ぶ' },
  { axis: 3, sign: 1, text: '待ち合わせには余裕を持って早めに着いておきたい' },
  { axis: 0, sign: 1, text: 'VCに誰かいると、つい入りたくなる' },
  { axis: 1, sign: -1, text: '本や映画は、裏にあるテーマや意味を考えるのが楽しい' },
  { axis: 2, sign: 1, text: '人を評価するときは、感情を抜きにして実力で見る' },
  { axis: 3, sign: -1, text: 'やるべきことがあっても、気分が乗るまで手をつけないことがある' },
  { axis: 0, sign: -1, text: '一人で黙々と作業しているときが一番落ち着く' },
  { axis: 1, sign: -1, text: '「なんとなくこうだ」という直感は、だいたい当たる' },
  { axis: 2, sign: -1, text: '議論で勝つより、場の雰囲気を壊さないことのほうが大事だ' },
  { axis: 3, sign: 1, text: '一度決めたことは、途中で変えずにやり切りたい' },
];
const IDENTITY_QUESTIONS = [
  { axis: 4, sign: 1, text: '失敗しても、あまり引きずらずに切り替えられる' },
  { axis: 4, sign: -1, text: '人からどう思われているか、つい気にしてしまう' },
  { axis: 4, sign: 1, text: '自分の判断には、わりと自信がある' },
  { axis: 4, sign: -1, text: 'うまくいっていても「このままで大丈夫かな」と不安になる' },
  { axis: 4, sign: 1, text: '緊張する場面でも、比較的落ち着いていられる' },
  { axis: 4, sign: -1, text: 'ちょっとした一言で、気分が大きく上下しやすい' },
  { axis: 4, sign: 1, text: '今の自分に、だいたい満足している' },
  { axis: 4, sign: -1, text: '終わったことを「ああすればよかった」と何度も考えてしまう' },
  { axis: 4, sign: 1, text: 'ストレスがかかっても、気分や体調にあまり出ない' },
  { axis: 4, sign: -1, text: '褒められても「本当かな」と素直に受け取れないことがある' },
];
// 4問ごとに A/T の質問を1問はさむ（全50問）
const QUESTIONS = IDENTITY_QUESTIONS.flatMap((q, i) => [...BASE_QUESTIONS.slice(i * 4, i * 4 + 4), q]);

// 各タイプの説明（このBotのオリジナル）
const PROFILES = {
  INTJ: ['構想する戦略家', '先を読んで計画を立てるのが得意な頭脳派。効率の悪いやり方には黙っていられず、目標に向かって一人でも着実に進める。一見クールだけど、認めた相手にはとことん誠実。'],
  INTP: ['探究する理論家', '「なぜ？」を突き詰めるのが好きな考えるタイプ。アイデアは次々に湧くけど、興味がなくなるとあっさり手放すことも。マイペースで、独自の視点を持っている。'],
  ENTJ: ['道を切り開くリーダー', '決断が早く、みんなを引っぱっていく行動派。目標達成までの段取りが得意で、困難があるほど燃える。ストレートな物言いは信頼の裏返し。'],
  ENTP: ['ひらめきの発明家', '好奇心旺盛で、新しいアイデアや議論が大好き。決まったやり方より「もっと面白い方法」を探してしまう。頭の回転が速く、場をかき回して盛り上げる。'],
  INFJ: ['静かな理想家', '人の気持ちを深く読み取る、思慮深いタイプ。自分の信じる理想のために、静かに努力を続ける。少人数との深いつながりを大切にする。'],
  INFP: ['心やさしい夢想家', '自分の価値観と想像力を大切にするロマンチスト。人にやさしく、創作や空想の世界で力を発揮する。表には出さなくても、内側に強い情熱を持っている。'],
  ENFJ: ['人を導く教育者', '周りの人の可能性を信じて、背中を押すのが得意。気配り上手で、気づけば人の輪の中心にいる。誰かの役に立つことが何よりのやりがい。'],
  ENFP: ['自由な情熱家', '明るく好奇心いっぱいで、人との出会いを楽しむタイプ。ひらめきと行動力でみんなを巻き込む。飽きっぽいところも魅力のうち。'],
  ISTJ: ['誠実な実務家', '約束や決まりをきちんと守る、頼れる存在。コツコツ積み上げるのが得意で、任されたことは最後までやり遂げる。口数は少なくても責任感は人一倍。'],
  ISFJ: ['献身的な守り手', '周りをさりげなく支える、やさしい縁の下の力持ち。人の好みや小さな変化によく気づく。身近な人を大切にし、安心できる場所をつくる。'],
  ESTJ: ['しっかり者のまとめ役', '物事を筋道立てて進める実行力の持ち主。ルールや段取りを整えて、チームを効率よく動かす。はっきりした性格で、頼られることが多い。'],
  ESFJ: ['面倒見のいい世話役', 'みんなが楽しく過ごせるよう気を配る、場の調整役。人の役に立つのが好きで、イベントの準備などで大活躍。仲間思いで人情に厚い。'],
  ISTP: ['器用な職人', '冷静で、手を動かしながら仕組みを理解していくタイプ。トラブルにも慌てず、その場で最適な対処を見つける。自由を好み、ここぞという時に本気を出す。'],
  ISFP: ['感性豊かなアーティスト', '自分の「好き」に正直な、穏やかでやさしい人。美しいものや心地よい空間へのこだわりが強い。争いを好まず、今この瞬間を楽しむ。'],
  ESTP: ['行動派のチャレンジャー', '考えるより先に体が動く、エネルギッシュなタイプ。勝負ごとやスリルが好きで、場の空気を読むのもうまい。どんな状況も臨機応変に楽しめる。'],
  ESFP: ['場を明るくするムードメーカー', 'その場をパッと明るくする、天性のエンターテイナー。人と楽しむことが大好きで、ノリのよさは一級品。周りへの気配りも自然とできる。'],
};
const IDENTITY_TEXT = {
  A: '自己主張型（A）：気持ちが安定していて、失敗やストレスを引きずりにくい。自分を信じて前に進めるタイプ。',
  T: '慎重型（T）：周りの目や結果を気にしやすいぶん、向上心が強く細やか。自分を磨き続けられるタイプ。',
};
const SCALE = [
  { value: 2, label: 'そう思う', style: ButtonStyle.Success },
  { value: 1, label: 'ややそう思う', style: ButtonStyle.Success },
  { value: 0, label: 'どちらでもない', style: ButtonStyle.Secondary },
  { value: -1, label: 'ややそう思わない', style: ButtonStyle.Danger },
  { value: -2, label: 'そう思わない', style: ButtonStyle.Danger },
];
// 回答は 0..4 の数字1文字（SCALE の並び順）で記録する
const PREFIX = 'mbti:';
const SHARE_PREFIX = 'mbti:s:';

function parseCustomId(customId) {
  const m = new RegExp(`^mbti:a:([0-4]{0,${QUESTIONS.length - 1}}):([0-4])$`).exec(customId || '');
  return m ? m[1] + m[2] : null;
}

// 共有ボタン: 全回答を持っているので、押されたときに結果を作り直せる
function parseShareId(customId) {
  const m = new RegExp(`^mbti:s:([0-4]{${QUESTIONS.length}})$`).exec(customId || '');
  return m ? m[1] : null;
}

function score(answers) {
  const totals = AXES.map(() => 0);
  const max = AXES.map(() => 0);
  const last = AXES.map(() => 0);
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
  const type = letters.slice(0, 4).join('');
  return { type, identity: letters[4], full: `${type}-${letters[4]}`, percents };
}

function questionPayload(answers = '') {
  const i = answers.length;
  const q = QUESTIONS[i];
  const filled = Math.round((i / QUESTIONS.length) * 10);
  const embed = new EmbedBuilder()
    .setTitle(`MBTI診断 ${i + 1} / ${QUESTIONS.length}`)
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

function profileText(result) {
  const [title, text] = PROFILES[result.type];
  return `**${title}**\n${text}\n\n${IDENTITY_TEXT[result.identity]}`;
}

// 本人向けの結果。共有したいときだけボタンを押す
function resultEmbed(result, roleNote) {
  const embed = new EmbedBuilder()
    .setTitle(`診断結果：${result.full}`)
    .setDescription(profileText(result) + (roleNote ? `\n\n${roleNote}` : ''))
    .addFields(AXES.map((axis, i) => axisField(axis, result.percents[i], result.full.replace('-', '')[i])))
    .setFooter({ text: 'もう一度 /mbti でやり直せます' })
    .setColor(0x57f287);
  return embed;
}

function resultPayload(result, answers, roleNote) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(SHARE_PREFIX + answers).setLabel('結果をみんなに共有する').setStyle(ButtonStyle.Primary));
  return { embeds: [resultEmbed(result, roleNote)], components: [row] };
}

// 共有チャンネルに出す結果（パーセンテージ込み）
function shareEmbed(result, name) {
  return new EmbedBuilder()
    .setTitle(`${name} さんのMBTI：${result.full}`)
    .setDescription(profileText(result))
    .addFields(AXES.map((axis, i) => axisField(axis, result.percents[i], result.full.replace('-', '')[i])))
    .setFooter({ text: '/mbti で診断できます' })
    .setColor(0x57f287);
}

module.exports = { axisField, AXES, TYPES, QUESTIONS, PROFILES, IDENTITY_TEXT, SCALE, PREFIX, SHARE_PREFIX,
  parseCustomId, parseShareId, score, questionPayload, resultEmbed, resultPayload, shareEmbed };
