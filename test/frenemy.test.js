process.env.MANUAL_CONFIG_FILE = require('node:path').join(__dirname, 'no-manual-config.json');
const test = require('node:test');
const assert = require('node:assert/strict');
const frenemy = require('../src/frenemy');
const { commands, handleFrenemyButton } = require('../src/index');

// 0=そう思う, 4=そう思わない
const all = (frenemyish) => frenemy.QUESTIONS.map((q) => ((q.sign === 1) === frenemyish ? '0' : '4')).join('');

test('フレネミー診断: 20問で 0〜100% と段階が出る', () => {
  assert.equal(frenemy.QUESTIONS.length, 20);
  assert.deepEqual(frenemy.score(all(true)), { percent: 100, title: '真性フレネミー', text: frenemy.LEVELS[0][2] });
  assert.equal(frenemy.score(all(false)).percent, 0);
  assert.equal(frenemy.score(all(false)).title, '天使の親友');
  const mid = frenemy.score('2'.repeat(20));
  assert.equal(mid.percent, 50);
  assert.equal(mid.title, 'グレーゾーン');
});

test('フレネミー診断: 回答を customId で持ち回り、結果に共有ボタン', () => {
  let answers = '';
  for (let i = 0; i < 20; i++) {
    const ids = frenemy.questionPayload(answers).components[0].toJSON().components.map((c) => c.custom_id);
    assert(ids.every((id) => id.length <= 100));
    answers = frenemy.parseCustomId(ids[i % 5]);
  }
  assert.equal(answers.length, 20);
  const payload = frenemy.resultPayload(frenemy.score(answers), answers);
  const share = payload.components[0].toJSON().components[0].custom_id;
  assert.equal(frenemy.parseShareId(share), answers);
  const e = frenemy.shareEmbed(frenemy.score(all(true)), 'はなこ').toJSON();
  assert.equal(e.title, 'はなこ さんのフレネミー度：100%');
  assert(e.description.includes('真性フレネミー'));
});

test('フレネミー診断: ロールは付けない（最後の回答で結果に切り替わるだけ）', async () => {
  const calls = [];
  const interaction = {
    customId: 'frenemy:a:' + '2'.repeat(19) + ':2',
    member: { roles: { add: () => calls.push('add'), remove: () => calls.push('remove'), cache: new Map() } },
    update: async (payload) => calls.push(['update', payload.embeds[0].toJSON().title]),
    reply: async () => calls.push('reply'),
  };
  await handleFrenemyButton(interaction);
  assert.deepEqual(calls, [['update', 'フレネミー診断の結果：グレーゾーン']]);
  assert(commands.find((c) => c.name === 'フレネミー診断'));
});
