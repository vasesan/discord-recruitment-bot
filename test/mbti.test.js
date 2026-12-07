process.env.MANUAL_CONFIG_FILE = require('node:path').join(__dirname, 'no-manual-config.json');
const test = require('node:test');
const assert = require('node:assert/strict');
const mbti = require('../src/mbti');
const manualConfig = require('../src/manual-config');
const { commands } = require('../src/index');

// 各質問で「そう思う」なら first 寄りになる答え（0=そう思う, 4=そう思わない）
const toward = (letters) => mbti.QUESTIONS.map((q) => {
  const wantFirst = letters.includes(mbti.AXES[q.axis].first);
  return (q.sign === 1) === wantFirst ? '0' : '4';
}).join('');

test('MBTI: 20問・各軸5問', () => {
  assert.equal(mbti.QUESTIONS.length, 20);
  for (let i = 0; i < 4; i++) assert.equal(mbti.QUESTIONS.filter((q) => q.axis === i).length, 5);
  assert.equal(mbti.TYPES.length, 16);
});

test('MBTI: 16タイプすべて判定できる', () => {
  for (const type of mbti.TYPES) {
    const r = mbti.score(toward(type));
    assert.equal(r.type, type);
    assert(r.percents.every((p) => p === 0 || p === 100));
  }
});

test('MBTI: すべて「どちらでもない」でも結果が出る', () => {
  const r = mbti.score('2'.repeat(20));
  assert.equal(r.type, 'INFP');
  assert.deepEqual(r.percents, [50, 50, 50, 50]);
});

test('MBTI: customId に回答を持ち回る（100文字以内）', () => {
  let answers = '';
  for (let i = 0; i < 20; i++) {
    const payload = mbti.questionPayload(answers);
    const ids = payload.components[0].toJSON().components.map((c) => c.custom_id);
    assert.equal(ids.length, 5);
    assert(ids.every((id) => id.length <= 100));
    answers = mbti.parseCustomId(ids[i % 5]);
    assert.equal(answers.length, i + 1);
  }
  assert.equal(mbti.parseCustomId('mbti:a:12345:1'), null);
  assert.equal(mbti.parseCustomId('mbti:a:' + '0'.repeat(20) + ':1'), null);
});

test('MBTI: 自分で選んだ場合の結果表示', () => {
  const embed = mbti.resultEmbed({ type: 'ENFP', percents: null }, '').toJSON();
  assert.equal(embed.title, '診断結果：ENFP');
});

test('MBTI: /mbti コマンドとロール設定キー', () => {
  const cmd = commands.find((c) => c.name === 'mbti');
  assert(cmd);
  assert.equal(cmd.options[0].choices.length, 16);
  assert(manualConfig.ROLE_KEYS.includes('mbtiINTJ'));
  const cfg = manualConfig.parse({ mode: 'manual', guildId: '11111111111111111', bot: '22222222222222222', roles: { mbtiESFP: '33333333333333333' } });
  assert.equal(cfg.mbtiESFP, '33333333333333333');
  assert.equal(cfg.mbtiINTJ, null);
});
