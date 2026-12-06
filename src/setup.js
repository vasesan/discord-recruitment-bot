const fs=require('node:fs');
const {Client,GatewayIntentBits:I,PermissionFlagsBits:P,PermissionsBitField,ChannelType:T}=require('discord.js');
const guildId=process.env.PRIMARY_GUILD_ID;
const permissions=new PermissionsBitField(['ViewChannel','SendMessages','EmbedLinks','AttachFiles','ReadMessageHistory','ManageChannels','ManageRoles','MoveMembers','Connect','Speak','ManageThreads','SendMessagesInThreads','MentionEveryone','AddReactions','UseVAD','CreatePublicThreads']);
const names={valorant:'VALORANT',r6s:'R6S',mahjong:'雀魂',splatoon:'スプラトゥーン',minecraft:'Minecraft',overwatch:'Overwatch 2',apex:'APEX',madamis:'マダミス・TRPG',other:'その他ゲーム',drinking:'飲み会'};
const file='./data/guild.json';
function invite(id){
 if(!/^\d{17,20}$/.test(id))throw Error('CLIENT_ID を確認してください');
 return 'https://discord.com/oauth2/authorize?client_id='+id+'&scope=bot%20applications.commands&permissions='+permissions.bitfield+'&guild_id='+guildId+'&disable_guild_select=true';
}
async function setup(g,c,save){
 if(g.id!==guildId || c.guildId!==guildId || c.bot!==g.client.user.id)throw Error('サーバーまたはBotが一致しません');
 const me=g.members.me;
 const missing=me.permissions.missing(permissions);
 if(missing.length)throw Error('権限不足 '+missing.join(', '));
 await g.roles.fetch(); await g.channels.fetch();
 c.owner=g.ownerId; save();
 async function role(key,name){
  if(c[key]){
   const r=g.roles.cache.get(c[key]);
   if(!r?.editable || r.permissions.bitfield!==0n)throw Error(name+' の権限・ロール順を確認してください');
   return r.id;
  }
  const r=await g.roles.create({name,permissions:[],reason:'ばーせbot 初期設定'});
  c[key]=r.id;save();return r.id;
 }
 await role('member','ばーせ｜メンバー');await role('admin','ばーせ｜運営');
 for(const [key,name] of Object.entries(names))await role(key,name);
 const bot={id:me.id,allow:permissions.bitfield};
 const staff=[{id:g.id,deny:[P.ViewChannel]},bot,{id:c.admin,allow:[P.ViewChannel,P.SendMessages,P.ReadMessageHistory]}];
 async function channel(key,name,type=T.GuildText,extra={}){
  let ch;
  if(c[key]){
   ch=g.channels.cache.get(c[key]);
   if(!ch||ch.type!==type||(key!=='category'&&ch.parentId!==c.category))throw Error(name+' が移動または削除されています');
  }else{
   ch=await g.channels.create({name,type,...(key==='category'?{}:{parent:c.category}),permissionOverwrites:[bot],...extra});
   c[key]=ch.id;save();
  }
  if(key==='staff'&&(!ch.permissionOverwrites.cache.get(g.id)?.deny.has(P.ViewChannel)||ch.permissionOverwrites.cache.some(o=>o.id!==me.id&&o.id!==c.admin&&o.allow.has(P.ViewChannel))))throw Error('運営チャンネルの公開範囲を確認してください');
  return ch;
 }
 await channel('category','ばーせbot',T.GuildCategory);
 await channel('staff','運営専用',T.GuildText,{permissionOverwrites:staff});
 await channel('notice','お知らせ',T.GuildText,{permissionOverwrites:[bot,{id:g.id,deny:[P.SendMessages]}]});
 await channel('recruit','募集一覧');
 await channel('music','音楽コマンド');
 await channel('support','公開サポート',T.GuildText,{topic:'投稿は全員に見えます。個人情報や通報は運営へ直接DMしてください。'});
 await channel('room','＋VCを作る',T.GuildVoice);
 await channel('limited','募集用VC',T.GuildVoice);
 await channel('free','フリーチャット📞-①',T.GuildVoice);
 for(let i=1;i<=3;i++)await channel('listen'+i,'聞き専-'+i,T.GuildText,i===1?{}:{permissionOverwrites:[bot,{id:g.id,deny:[P.ViewChannel]}]});
 for(let i=1;i<=2;i++)await channel('extra'+i,'ゲームVC-'+i,T.GuildVoice);
 c.ready=true;save();
}
async function main(){
 const id=process.env.CLIENT_ID;
 if(!/^\d{17,20}$/.test(guildId)||id!=='1518923738047975466')throw Error('対象外のBotです');
 console.log(invite(id));
 const client=new Client({intents:[I.Guilds,I.GuildMembers,I.GuildVoiceStates,I.GuildMessages,I.MessageContent]});
 const timeout=setTimeout(()=>process.exit(2),120000);
 try{
  const ready=new Promise(resolve=>client.once('clientReady',resolve));
  await client.login(process.env.DISCORD_TOKEN);await ready;
  if(client.user.id!==id)throw Error('CLIENT_ID とログインしたBotが異なります');
  const g=client.guilds.cache.get(guildId);
  if(!g)throw Error('上記URLで招待後、もう一度実行してください');
  console.log('対象',g.name,g.id,client.user.tag);
  const manual=require('./manual-config').load(process.env.MANUAL_CONFIG_FILE||'./data/manual.json');
  if(manual){
   // 手動構成: 読み取りだけで検証する。作成・変更はしない。
   if(manual.guildId!==guildId||manual.bot!==id)throw Error('手動構成のサーバーまたはBotが一致しません');
   const result=await require('./manual-config').verify(g,manual);
   console.log(require('./manual-config').report(result));
   // 切り替え前の確認なので、1つでも問題があれば失敗にして旧版を止めさせない
   if(result.problems.length)process.exitCode=1;
   return;
  }
  const c=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):{guildId,bot:id};
  await setup(g,c,()=>{fs.writeFileSync(file+'.tmp',JSON.stringify(c,null,2));fs.renameSync(file+'.tmp',file)});
 }finally{clearTimeout(timeout);client.destroy()}
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={setup,invite,guildId,names,permissions};
