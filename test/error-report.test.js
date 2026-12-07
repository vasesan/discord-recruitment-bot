const test = require('node:test');
const assert = require('node:assert/strict');
const { createReporter, format } = require('../src/error-report');

function setup(options = {}) {
  let t = 0;
  const sent = [];
  const r = createReporter({ send: async (text) => sent.push(text), now: () => t, secrets: ['SuperSecretPassword'], ...options });
  return { r, sent, tick: (ms) => { t += ms; } };
}

test('エラー通知: 秘密情報・トークン・動画URLを伏せる', async () => {
  const { r, sent } = setup();
  // トークン形式の偽物を実行時に組み立てる（ソースに token 形式の文字列を置かない）
  const fakeToken = ['A'.repeat(26), 'GaBcDe', 'b'.repeat(38)].join('.');
  r.add(`login failed SuperSecretPassword ${fakeToken} https://rr1.googlevideo.com/videoplayback?sig=abc token=xyz`);
  await r.flush();
  assert.equal(sent.length, 1);
  assert(!sent[0].includes('SuperSecretPassword'));
  assert(!sent[0].includes('GaBcDe'));
  assert(!sent[0].includes('googlevideo'));
  assert(!sent[0].includes('xyz'));
});

test('エラー通知: 同じエラーはまとめ、投稿回数を制限する', async () => {
  const { r, sent, tick } = setup({ maxPosts: 2 });
  for (let i = 0; i < 5; i++) r.add('same error');
  await r.flush();
  assert.equal(sent.length, 1);
  tick(61_000); r.add('second'); await r.flush();
  tick(1_000); r.add('third'); await r.flush();
  assert.equal(sent.length, 2, '10分で2件まで');
  tick(10 * 60_000); r.add('fourth'); await r.flush();
  assert.equal(sent.length, 3);
  assert.match(sent[2], /省略/);
});

test('エラー通知: Error はスタックで整形、長文は切り詰め', async () => {
  assert.match(format([new Error('boom')]), /Error: boom/);
  const { r, sent } = setup({ maxChars: 50 });
  r.add('x'.repeat(500));
  await r.flush();
  assert(sent[0].length < 150);
});
