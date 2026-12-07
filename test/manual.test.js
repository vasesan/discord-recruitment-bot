const test = require('node:test');
const assert = require('node:assert/strict');
const { Collection, ChannelType: T, PermissionsBitField, PermissionFlagsBits: P } = require('discord.js');
const { parse, verify, dangerousPermissions } = require('../src/manual-config');
const { planFreeChat, assignNumbers, nameFromBase } = require('../src/free-chat');

const G = '100000000000000001', BOT = '1518923738047975466';
const id = (n) => String(200000000000000000n + BigInt(n));

function raw(overrides = {}) {
  return {
    mode: 'manual', guildId: G, bot: BOT,
    channels: { recruit: id(1), staff: id(2), notice: id(3), support: id(4), music: id(5), free1: id(6), free2: id(7), free3: id(8), listen1: id(9), listen2: id(10), listen3: id(11) },
    roles: { member: id(20), admin: id(21), valorant: id(22) },
    support: { resolvedTag: id(30), admins: [{ userId: id(40), inProgressTag: id(31) }] },
    ...overrides,
  };
}

// 書き込みAPIを呼んだら記録する
function guildMock(cfg, { roleOverrides = {}, channelOverrides = {}, botPosition = 50 } = {}) {
  const writes = [];
  const w = (name) => async (...args) => { writes.push([name, ...args]); };
  const kinds = { recruit: T.GuildText, staff: T.GuildText, notice: T.GuildText, support: T.GuildForum, music: T.GuildText, free1: T.GuildVoice, free2: T.GuildVoice, free3: T.GuildVoice, listen1: T.GuildText, listen2: T.GuildText, listen3: T.GuildText };
  const channels = new Collection();
  for (const [key, type] of Object.entries(kinds)) {
    if (!cfg[key] || channelOverrides[key] === null) continue;
    channels.set(cfg[key], { id: cfg[key], type: channelOverrides[key] ?? type, availableTags: key === 'support' ? [{ id: id(30) }, { id: id(31) }] : undefined, delete: w('channel.delete'), setName: w('setName'), setAvailableTags: w('setAvailableTags') });
  }
  const roles = new Collection();
  for (const key of ['member', 'admin', 'valorant']) {
    if (!cfg[key] || roleOverrides[key] === null) continue;
    roles.set(cfg[key], { id: cfg[key], managed: false, position: 10, permissions: new PermissionsBitField(), edit: w('role.edit'), delete: w('role.delete'), ...roleOverrides[key] });
  }
  return {
    writes,
    guild: {
      id: G,
      channels: { cache: channels, fetch: async () => channels, create: w('channels.create') },
      roles: { cache: roles, fetch: async () => roles, create: w('roles.create') },
      members: { me: { id: BOT, roles: { highest: { position: botPosition } } } },
    },
  };
}

test('手動構成: 正しいJSONを平らな設定へ変換', () => {
  const cfg = parse(raw());
  assert.equal(cfg.manual, true);
  assert.equal(cfg.free2, id(7));
  assert.equal(cfg.r6s, null);
  assert.equal(cfg.owner, id(40));
  assert.deepEqual(cfg.supportAdmins, [{ userId: id(40), inProgressTag: id(31) }]);
});

test('手動構成: 不正なID・未知の用途・重複・mode違いは拒否', () => {
  assert.throws(() => parse({ ...raw(), mode: 'auto' }));
  assert.throws(() => parse(raw({ roles: { member: 'abc' } })));
  assert.throws(() => parse(raw({ roles: { boss: id(1) } })));
  assert.throws(() => parse(raw({ channels: { foo: id(1) } })));
  assert.throws(() => parse(raw({ channels: { recruit: id(1), staff: id(1) } })));
  assert.throws(() => parse(raw({ support: { admins: [{ inProgressTag: id(31) }] } })));
});

test('手動構成の検証: すべて正しければ停止なし・書き込みなし', async () => {
  const cfg = parse(raw());
  const { guild, writes } = guildMock(cfg);
  const result = await verify(guild, cfg);
  assert.deepEqual(result.problems, []);
  assert.deepEqual(writes, []);
});

test('手動構成の検証: 削除済み・種類違い・危険な権限・ロール順・タグ欠落は該当機能だけ停止し、何も作らない', async () => {
  const cfg = parse(raw());
  const { guild, writes } = guildMock(cfg, {
    roleOverrides: { member: { permissions: new PermissionsBitField(P.Administrator) }, valorant: { position: 60 }, admin: null },
    channelOverrides: { free2: T.GuildText, listen3: null },
  });
  guild.channels.cache.get(cfg.support).availableTags = [{ id: id(31) }];
  const result = await verify(guild, cfg);
  for (const key of ['member', 'valorant', 'admin', 'free2', 'listen3', 'support']) assert(result.disabled.has(key), key);
  assert(!result.disabled.has('recruit'));
  assert.deepEqual(writes, []);
});

test('手動構成の検証: 別サーバーなら全体停止', async () => {
  const cfg = parse(raw());
  const { guild, writes } = guildMock(cfg);
  guild.id = '100000000000000099';
  const result = await verify(guild, cfg);
  assert(result.disabled.has('guild'));
  assert.deepEqual(writes, []);
});

test('管理者ロールは権限付きでも停止しない（人に付けないため）', async () => {
  const cfg = parse(raw());
  const { guild } = guildMock(cfg, { roleOverrides: { admin: { permissions: new PermissionsBitField(P.Administrator), position: 99 } } });
  const result = await verify(guild, cfg);
  assert(!result.disabled.has('admin'));
});

test('危険な権限の判定', () => {
  assert.deepEqual(dangerousPermissions({ permissions: new PermissionsBitField([P.ViewChannel, P.SendMessages, P.Connect]) }), []);
  assert(dangerousPermissions({ permissions: new PermissionsBitField(P.ManageRoles) }).includes('ManageRoles'));
});

const x = (id, number, active) => ({ id, number, active });
test('フリーチャット計画: 全部空なら何もしない（2以降は作らない）', () => {
  const plan = planFreeChat({ base: { active: false }, extras: [] });
  assert.deepEqual([plan.remove, plan.create], [[], null]);
});

test('フリーチャット計画: 1に人が入ったら2を作る', () => {
  assert.equal(planFreeChat({ base: { active: true }, extras: [] }).create, 2);
});

test('フリーチャット計画: 全部使用中なら次の番号を作る', () => {
  const plan = planFreeChat({ base: { active: true }, extras: [x('a', 2, true), x('b', 3, true)] });
  assert.equal(plan.create, 4);
  assert.deepEqual(plan.activeByNumber, { 1: true, 2: true, 3: true });
});

test('フリーチャット計画: 2が空いて3が使用中なら、2を消して4を作る（改名しない）', () => {
  const plan = planFreeChat({ base: { active: true }, extras: [x('b', 3, true), x('a', 2, false)] });
  assert.deepEqual(plan.remove, ['a']);
  assert.equal(plan.create, 4);
  assert.deepEqual(plan.order.map((o) => o.id), ['b']);
  assert.deepEqual(plan.activeByNumber, { 1: true, 3: true });
});

test('フリーチャット計画: 一番下の空きだけ残し、途中の空きは消す', () => {
  const plan = planFreeChat({ base: { active: true }, extras: [x('a', 2, false), x('b', 3, true), x('c', 4, false), x('d', 5, false)] });
  assert.deepEqual(plan.remove, ['a', 'd']);
  assert.equal(plan.create, null);
});

test('フリーチャット計画: 1が空なら空の追加VCはすべて削除', () => {
  const plan = planFreeChat({ base: { active: false }, extras: [x('a', 2, false), x('b', 3, true)] });
  assert.deepEqual(plan.remove, ['a']);
  assert.equal(plan.create, null);
});

test('フリーチャット計画: 使用中の最大番号の次で作る', () => {
  const plan = planFreeChat({ base: { active: true }, extras: [x('b', 3, true)] });
  assert.equal(plan.create, 4);
});

test('フリーチャット計画: 上限で止める', () => {
  const plan = planFreeChat({ base: { active: true }, extras: [x('a', 2, true), x('b', 3, true), x('c', 4, true), x('d', 5, true)], max: 5 });
  assert.equal(plan.create, null);
});

test('フリーチャットの名前は1の名前に合わせ、名前から番号を読める', () => {
  const half = nameFromBase('フリーチャット1');
  assert.equal(half(2), 'フリーチャット2');
  assert.equal(half.parse('フリーチャット12'), 12);
  assert.equal(half.parse('雑談2'), null);
  const circled = nameFromBase('フリーチャット📞-①');
  assert.equal(circled(3), 'フリーチャット📞-③');
  assert.equal(circled.parse('フリーチャット📞-③'), 3);
  const full = nameFromBase('フリーチャット１');
  assert.equal(full(2), 'フリーチャット２');
  assert.equal(full.parse('フリーチャット２'), 2);
  assert.equal(nameFromBase('雑談')(2), '雑談-2');
  assert.equal(nameFromBase('VC11')(2), 'VC11-2');
});

test('フリーチャット番号: 重複したら後ろに別の番号（2が2つできても直る）', () => {
  const parse = nameFromBase('F1').parse;
  const numbered = assignNumbers([
    { id: 'a', name: 'F2', stored: true },
    { id: 'b', name: 'F2', stored: true },
    { id: 'c', name: 'F3', stored: 3 },
  ], parse);
  assert.deepEqual(numbered.map((e) => e.number), [2, 4, 3]);
});

test('手動構成の検証: 削除済みのフリーチャット2・3は問題にしない', async () => {
  const cfg = parse(raw());
  const { guild } = guildMock(cfg, { channelOverrides: { free2: null, free3: null } });
  const result = await verify(guild, cfg);
  assert.deepEqual(result.problems, []);
});
