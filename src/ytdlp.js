'use strict';
// yt-dlp を Bot 自身が最新に保つ。公式リリースの単体バイナリ（Python不要）を取得し、
// SHA2-256SUMS と照合してから差し替える。取得に失敗したら既存のもの（無ければ PATH の yt-dlp）を使う。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');

const RELEASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/';
const DAY = 24 * 60 * 60_000;

function assetName(arch = process.arch) {
  if (arch === 'x64') return 'yt-dlp_linux';
  if (arch === 'arm64') return 'yt-dlp_linux_aarch64';
  return null;
}

function parseSums(text, name) {
  for (const line of String(text).split('\n')) {
    const match = line.trim().match(/^([0-9a-f]{64})\s+\*?(\S+)$/i);
    if (match && match[2] === name) return match[1].toLowerCase();
  }
  return null;
}

function createYtDlp({
  dir,
  fetchImpl = globalThis.fetch,
  run = (file, args) => new Promise((resolve, reject) => execFile(file, args, { timeout: 30_000 }, (error, stdout) => (error ? reject(error) : resolve(String(stdout).trim())))),
  now = Date.now,
  arch = process.arch,
  platform = process.platform,
  log = console.log,
}) {
  const binary = path.join(dir, 'yt-dlp');
  const stamp = path.join(dir, 'yt-dlp.checked');
  let running = null;

  function command() {
    return fs.existsSync(binary) ? binary : 'yt-dlp';
  }

  // 新しい YouTube は署名の計算に JavaScript 実行環境が必要。Bot 自身の Node を使わせる。
  function baseArgs() {
    return ['--js-runtimes', 'node:' + process.execPath];
  }

  async function download(url) {
    const response = await fetchImpl(url, { redirect: 'follow' });
    if (!response.ok) throw Error(`${url} の取得に失敗しました: ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  }

  async function update({ force = false } = {}) {
    const name = assetName(arch);
    if (platform !== 'linux' || !name) return { updated: false, reason: 'unsupported' };
    if (!force) {
      try {
        if (now() - Number(fs.readFileSync(stamp, 'utf8')) < DAY && fs.existsSync(binary)) return { updated: false, reason: 'recent' };
      } catch { /* 初回 */ }
    }
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const expected = parseSums((await download(RELEASE + 'SHA2-256SUMS')).toString('utf8'), name);
    if (!expected) throw Error('SHA2-256SUMS に ' + name + ' がありません');
    const current = fs.existsSync(binary) ? crypto.createHash('sha256').update(fs.readFileSync(binary)).digest('hex') : null;
    if (current === expected) {
      fs.writeFileSync(stamp, String(now()));
      return { updated: false, reason: 'latest' };
    }
    const body = await download(RELEASE + name);
    const actual = crypto.createHash('sha256').update(body).digest('hex');
    if (actual !== expected) throw Error('yt-dlp のハッシュが一致しません');
    const tmp = binary + '.new';
    fs.writeFileSync(tmp, body, { mode: 0o755 });
    try {
      const version = await run(tmp, ['--version']);
      fs.renameSync(tmp, binary);
      fs.writeFileSync(stamp, String(now()));
      log('yt-dlp を更新しました: ' + version);
      return { updated: true, version };
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }

  // 同時に何度も走らせない
  function ensure(options) {
    running ||= update(options).finally(() => { running = null; });
    return running;
  }

  return { command, baseArgs, ensure, binary };
}

module.exports = { createYtDlp, parseSums, assetName };
