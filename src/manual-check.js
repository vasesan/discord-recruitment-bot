'use strict';
// 手動構成の確認だけを行う。setup() を読み込まないので、設定ファイルが無くても何も作らない。
// 使い方: node src/manual-check.js [manual.json のパス]
const { Client, GatewayIntentBits: I } = require('discord.js');
const manualConfig = require('./manual-config');

async function main() {
  const file = process.argv[2] || process.env.MANUAL_CONFIG_FILE || './data/manual.json';
  const cfg = manualConfig.load(file);
  if (!cfg) throw Error('手動構成ファイルが見つかりません: ' + file);
  if (process.env.PRIMARY_GUILD_ID && cfg.guildId !== process.env.PRIMARY_GUILD_ID) throw Error('PRIMARY_GUILD_ID と手動構成のサーバーが一致しません');
  if (process.env.CLIENT_ID && cfg.bot !== process.env.CLIENT_ID) throw Error('CLIENT_ID と手動構成のBotが一致しません');
  const client = new Client({ intents: [I.Guilds, I.GuildMembers] });
  const timeout = setTimeout(() => { console.error('タイムアウト'); process.exit(2); }, 60000);
  try {
    const ready = new Promise((resolve) => client.once('clientReady', resolve));
    await client.login(process.env.DISCORD_TOKEN);
    await ready;
    if (client.user.id !== cfg.bot) throw Error('ログインしたBotが手動構成と異なります');
    const guild = client.guilds.cache.get(cfg.guildId);
    if (!guild) throw Error('Bot が対象サーバーに参加していません');
    console.log('対象', guild.name, guild.id, client.user.tag);
    const me = guild.members.me || await guild.members.fetchMe();
    console.log('Botの最上位ロール位置', me.roles.highest.position, '管理者権限', me.permissions.has('Administrator'));
    const result = await manualConfig.verify(guild, cfg);
    console.log(manualConfig.report(result));
    if (result.problems.length) process.exitCode = 1;
  } finally {
    clearTimeout(timeout);
    client.destroy();
  }
}

if (require.main === module) main().catch((error) => { console.error(error.message); process.exitCode = 1; });
