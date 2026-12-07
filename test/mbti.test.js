process.env.MANUAL_CONFIG_FILE = require('node:path').join(__dirname, 'no-manual-config.json');
const test = require('node:test');
const assert = require('node:assert/strict');
const mbti = require('../src/mbti');
const manualConfig = require('../src/manual-config');
const { commands } = require('../src/index');

// 各質問で「そう思う」なら first 寄りになる答え（0=そう思う, 4=そう思わない）
const toward = (letters) => mbti.QUESTIONS.map((q) => {
  const wantFirst = (letters[q.axis] || mbti.AXES[q.axis].second) === mbti.AXES[q.axis].first;
  return (q.sign === 1) === wantFirst ? '0' : '4';
}).join('');

test('MBTI: 50問・各軸10問（A/T含む）', () => {
  assert.equal(mbti.QUESTIONS.length, 50);
  for (let i = 0; i < 5; i++) assert.equal(mbti.QUESTIONS.filter((q) => q.axis === i).length, 10);
  assert.equal(mbti.TYPES.length, 16);
});

test('MBTI: 16タイプすべて判定できる', () => {
  for (const type of mbti.TYPES) for (const id of 'AT') {
    const r = mbti.score(toward(type + id));
    assert.equal(r.type, type);
    assert.equal(r.full, `${type}-${id}`);
    assert(mbti.PROFILES[type][0] && mbti.PROFILES[type][1]);
    assert(r.percents.every((p) => p === 0 || p === 100));
  }
});

test('MBTI: すべて「どちらでもない」でも結果が出る', () => {
  const r = mbti.score('2'.repeat(50));
  assert.equal(r.full, 'INFP-T');
  assert.deepEqual(r.percents, [50, 50, 50, 50, 50]);
});

test('MBTI: customId に回答を持ち回る（100文字以内）', () => {
  let answers = '';
  for (let i = 0; i < 50; i++) {
    const payload = mbti.questionPayload(answers);
    const ids = payload.components[0].toJSON().components.map((c) => c.custom_id);
    assert.equal(ids.length, 5);
    assert(ids.every((id) => id.length <= 100));
    answers = mbti.parseCustomId(ids[i % 5]);
    assert.equal(answers.length, i + 1);
  }
  assert.equal(mbti.parseCustomId('mbti:a:12345:1'), null);
  assert.equal(mbti.parseCustomId('mbti:a:' + '0'.repeat(50) + ':1'), null);
});

test('MBTI: /mbti コマンドとロール設定キー', () => {
  const cmd = commands.find((c) => c.name === 'mbti');
  assert(cmd);
  assert.equal((cmd.options || []).length, 0); // 診断を受けずにタイプを決めることはできない
  assert(manualConfig.ROLE_KEYS.includes('mbtiINTJ'));
  const cfg = manualConfig.parse({ mode: 'manual', guildId: '11111111111111111', bot: '22222222222222222', roles: { mbtiESFP: '33333333333333333' } });
  assert.equal(cfg.mbtiESFP, '33333333333333333');
  assert.equal(cfg.mbtiINTJ, null);
});

test('MBTI: 結果は軸ごとにバーとタイプ側の割合を出す', () => {
  const f = mbti.axisField(mbti.AXES[0], 30, 'I');
  assert.equal(f.name, '興味の方向：内向型 70%');
  assert.equal(f.value, '外向 E `███░░░░░░░` I 内向');
  assert.equal(mbti.axisField(mbti.AXES[3], 80, 'J').name, '外界への接し方：判断型 80%');
  const embed = mbti.resultEmbed(mbti.score('0'.repeat(50)), 'ロール').toJSON();
  assert.equal(embed.fields.length, 5);
  assert(embed.description.endsWith('ロール'));
});

test('MBTI: 結果に共有ボタン、共有用の結果は割合・説明・A/T入り', () => {
  const answers = toward('ENFPA');
  const r = mbti.score(answers);
  const payload = mbti.resultPayload(r, answers, '');
  const id = payload.components[0].toJSON().components[0].custom_id;
  assert(id.length <= 100);
  assert.equal(mbti.parseShareId(id), answers);
  assert.equal(mbti.parseShareId('mbti:s:0123'), null);
  const e = mbti.shareEmbed(r, 'たろう').toJSON();
  assert.equal(e.title, 'たろう さんのMBTI：ENFP-A');
  assert(e.description.includes('自由な情熱家') && e.description.includes('自己主張型（A）'));
  assert.equal(e.fields.length, 5);
  assert.equal(e.fields[4].name, '心の持ちよう：自己主張型 100%');
});

test('MBTI: 共有先設定は管理者向けコマンド', () => {
  const cmd = commands.find((c) => c.name === 'mbti共有先');
  assert.equal(cmd.default_member_permissions, String(require('discord.js').PermissionFlagsBits.Administrator));
});
