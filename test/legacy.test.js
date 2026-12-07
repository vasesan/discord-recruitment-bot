// 保存データの読み込みと、旧Docker版からのおみくじ取り込みを確認する
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vase-legacy-'));
const stateFile = path.join(dir, 'state.json');
fs.writeFileSync(stateFile, JSON.stringify({ recruitments: {}, managedFree: { '300000000000000001': 4 } }));
process.env.DATA_FILE = stateFile;
process.env.MANUAL_CONFIG_FILE = path.join(dir, 'none.json');

const test = require('node:test');
const assert = require('node:assert/strict');
const bot = require('../src/index');

test('保存データ: 一覧に無い項目（managedFree）も再起動後に残る', () => {
  assert.deepEqual(bot.__store().data.managedFree, { '300000000000000001': 4 });
});

const sections = { 待人: 'a', 失物: 'b', 通信: 'c', 健康: 'd', VC運: 'e', 人間関係: 'f', 教祖様からのひとこと: 'g' };

test('旧おみくじ: ファイルが無ければ何もせず、次回また試す', async () => {
  assert.equal(await bot.importLegacyFortunes(path.join(dir, 'missing.json')), null);
  assert.equal(bot.__store().data.legacyFortuneImport, undefined);
});

test('旧おみくじ: 既定のままなら旧データで置き換え、2回目は何もしない', async () => {
  const legacyFile = path.join(dir, 'old.json');
  fs.writeFileSync(legacyFile, JSON.stringify({
    recruitments: {},
    fortuneItems: [
      { id: 'default-1', type: 'regular', fortune: '大吉', sections },
      { id: 'custom-1', type: 'regular', fortune: '末吉', sections },
      { id: 'love-1', type: 'love', fortune: '恋みくじ大吉', sections },
    ],
  }));
  const result = await bot.importLegacyFortunes(legacyFile);
  assert.equal(result.found, 3);
  assert.equal(result.added, 3);
  assert.equal(result.love, 1);
  assert.equal(result.custom, 2);
  const ids = bot.__store().data.fortuneItems.map((item) => item.id);
  assert(ids.includes('custom-1') && ids.includes('love-1'));
  fs.writeFileSync(legacyFile, JSON.stringify({ recruitments: {}, fortuneItems: [{ id: 'custom-2', type: 'regular', fortune: '吉', sections }] }));
  await bot.importLegacyFortunes(legacyFile);
  assert(!bot.__store().data.fortuneItems.some((item) => item.id === 'custom-2'), '一度取り込んだら繰り返さない');
});
