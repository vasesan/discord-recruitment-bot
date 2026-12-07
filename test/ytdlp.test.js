const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const { createYtDlp, parseSums, assetName } = require('../src/ytdlp');

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function fakeRelease(binary, sums) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const body = url.endsWith('SHA2-256SUMS') ? Buffer.from(sums) : binary;
    return { ok: true, status: 200, arrayBuffer: async () => body };
  };
  return { fetchImpl, calls };
}

function make(options) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ytdlp-'));
  let t = 1_000_000;
  const y = createYtDlp({ dir, platform: 'linux', arch: 'x64', now: () => t, run: async () => '2026.12.01', log: () => {}, ...options });
  return { y, dir, advance: (ms) => { t += ms; } };
}

test('yt-dlp: SHA2-256SUMS から対象ファイルのハッシュを読む', () => {
  const text = `${'a'.repeat(64)}  yt-dlp\n${'b'.repeat(64)}  yt-dlp_linux\n`;
  assert.equal(parseSums(text, 'yt-dlp_linux'), 'b'.repeat(64));
  assert.equal(parseSums(text, 'nope'), null);
  assert.equal(assetName('x64'), 'yt-dlp_linux');
  assert.equal(assetName('ia32'), null);
});

test('yt-dlp: ハッシュが合えば配置し、24時間は再確認しない', async () => {
  const bin = Buffer.from('fake-binary');
  const { fetchImpl, calls } = fakeRelease(bin, `${sha(bin)}  yt-dlp_linux\n`);
  const { y, advance } = make({ fetchImpl });
  assert.equal(y.command(), 'yt-dlp');
  const result = await y.ensure();
  assert.equal(result.updated, true);
  assert.equal(y.command(), y.binary);
  assert.deepEqual(fs.readFileSync(y.binary), bin);
  calls.length = 0;
  assert.equal((await y.ensure()).reason, 'recent');
  assert.equal(calls.length, 0);
  advance(25 * 60 * 60_000);
  assert.equal((await y.ensure()).reason, 'latest');
});

test('yt-dlp: ハッシュが違えば差し替えない', async () => {
  const { fetchImpl } = fakeRelease(Buffer.from('tampered'), `${'c'.repeat(64)}  yt-dlp_linux\n`);
  const { y } = make({ fetchImpl });
  await assert.rejects(y.ensure(), /ハッシュ/);
  assert.equal(y.command(), 'yt-dlp');
});

test('yt-dlp: 起動確認に失敗した新しい版は使わない', async () => {
  const bin = Buffer.from('broken');
  const { fetchImpl } = fakeRelease(bin, `${sha(bin)}  yt-dlp_linux\n`);
  const { y } = make({ fetchImpl, run: async () => { throw Error('exec failed'); } });
  await assert.rejects(y.ensure(), /exec failed/);
  assert.equal(y.command(), 'yt-dlp');
});

test('yt-dlp: Bot 自身の Node を JavaScript 実行環境として渡す', () => {
  const { y } = make({ fetchImpl: async () => { throw Error('no'); } });
  assert.deepEqual(y.baseArgs(), ['--js-runtimes', 'node:' + process.execPath]);
});
