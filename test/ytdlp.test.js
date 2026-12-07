const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const { createYtDlp, parseSums, assetName } = require('../src/ytdlp');

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function fakeRelease(zip, sums) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const body = url.endsWith('SHA2-256SUMS') ? Buffer.from(sums) : zip;
    return { ok: true, status: 200, arrayBuffer: async () => body };
  };
  return { fetchImpl, calls };
}

// 展開の代わりに、zip の中身をそのまま実行ファイルとして置く
const fakeExtract = async (zip, dest) => {
  fs.mkdirSync(path.join(dest, '_internal'), { recursive: true });
  fs.copyFileSync(zip, path.join(dest, 'yt-dlp_linux'));
};

function make(options) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ytdlp-'));
  let t = 1_000_000;
  const y = createYtDlp({ dir, platform: 'linux', arch: 'x64', now: () => t, run: async () => '2026.12.06', extract: fakeExtract, log: () => {}, ...options });
  return { y, dir, advance: (ms) => { t += ms; } };
}

test('yt-dlp: SHA2-256SUMS から対象ファイルのハッシュを読む', () => {
  const text = `${'a'.repeat(64)}  yt-dlp\n${'b'.repeat(64)}  yt-dlp_linux.zip\n`;
  assert.equal(parseSums(text, 'yt-dlp_linux.zip'), 'b'.repeat(64));
  assert.equal(parseSums(text, 'nope'), null);
  assert.deepEqual(assetName('x64'), { zip: 'yt-dlp_linux.zip', exe: 'yt-dlp_linux' });
  assert.equal(assetName('ia32'), null);
});

test('yt-dlp: ハッシュが合えば展開して使い、24時間は再確認しない', async () => {
  const zip = Buffer.from('fake-zip');
  const { fetchImpl, calls } = fakeRelease(zip, `${sha(zip)}  yt-dlp_linux.zip\n`);
  const { y, dir, advance } = make({ fetchImpl });
  assert.equal(y.command(), 'yt-dlp');
  assert.equal((await y.ensure()).updated, true);
  assert.notEqual(y.command(), 'yt-dlp');
  assert.deepEqual(fs.readFileSync(y.command()), zip);
  assert(!fs.existsSync(path.join(dir, 'yt-dlp.zip.tmp')), '一時ファイルを残さない');
  calls.length = 0;
  assert.equal((await y.ensure()).reason, 'recent');
  assert.equal(calls.length, 0);
  advance(25 * 60 * 60_000);
  assert.equal((await y.ensure()).reason, 'latest');
  assert.equal(calls.length, 1, 'ハッシュ一覧だけ確認');
});

test('yt-dlp: 新しい版が出たら切り替え、古い版のフォルダを消す', async () => {
  const first = Buffer.from('v1');
  let release = fakeRelease(first, `${sha(first)}  yt-dlp_linux.zip\n`);
  const { y, dir } = make({ fetchImpl: (...a) => release.fetchImpl(...a) });
  await y.ensure();
  const second = Buffer.from('v2');
  release = fakeRelease(second, `${sha(second)}  yt-dlp_linux.zip\n`);
  assert.equal((await y.ensure({ force: true })).updated, true);
  assert.deepEqual(fs.readFileSync(y.command()), second);
  assert.equal(fs.readdirSync(path.join(dir, 'yt-dlp-dist')).length, 1);
});

test('yt-dlp: ハッシュが違えば差し替えない', async () => {
  const { fetchImpl } = fakeRelease(Buffer.from('tampered'), `${'c'.repeat(64)}  yt-dlp_linux.zip\n`);
  const { y } = make({ fetchImpl });
  await assert.rejects(y.ensure(), /ハッシュ/);
  assert.equal(y.command(), 'yt-dlp');
});

test('yt-dlp: 起動確認に失敗した新しい版は使わない', async () => {
  const zip = Buffer.from('broken');
  const { fetchImpl } = fakeRelease(zip, `${sha(zip)}  yt-dlp_linux.zip\n`);
  const { y, dir } = make({ fetchImpl, run: async () => { throw Error('exec failed'); } });
  await assert.rejects(y.ensure(), /exec failed/);
  assert.equal(y.command(), 'yt-dlp');
  assert.deepEqual(fs.readdirSync(path.join(dir, 'yt-dlp-dist')), []);
});

test('yt-dlp: Bot 自身の Node を JavaScript 実行環境として渡す', () => {
  const { y } = make({ fetchImpl: async () => { throw Error('no'); } });
  assert.deepEqual(y.baseArgs(), ['--js-runtimes', 'node:' + process.execPath]);
});
