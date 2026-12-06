process.env.PRIMARY_GUILD_ID='100000000000000000';
const test=require('node:test'), assert=require('node:assert/strict');
const {setup,invite,guildId,permissions,names}=require('../src/setup');
const {Collection,PermissionsBitField,PermissionFlagsBits:P}=require('discord.js');
const bot='1518923738047975466';
function mock(){
 let i=0;
 const roles={cache:new Collection(),fetch:async()=>{},create:async o=>{
  const r={id:String(++i),editable:true,permissions:new PermissionsBitField(o.permissions)};
  roles.cache.set(r.id,r);return r;
 }};
 const channels={cache:new Collection(),fetch:async()=>{},create:async o=>{
  const c={id:String(++i),type:o.type,parentId:o.parent,permissionOverwrites:{cache:new Collection(o.permissionOverwrites.map(x=>[x.id,{id:x.id,allow:new PermissionsBitField(x.allow),deny:new PermissionsBitField(x.deny)}]))}};
  channels.cache.set(c.id,c);return c;
 }};
 return {id:guildId,client:{user:{id:bot}},members:{me:{id:bot,permissions}},ownerId:'owner',roles,channels};
}
test('招待は指定サーバーに固定し管理者を要求しない',()=>{
 const url=new URL(invite(bot));assert.equal(url.searchParams.get('guild_id'),guildId);
 assert.equal(url.searchParams.get('disable_guild_select'),'true');assert(!permissions.has(P.Administrator));
});
test('異なるサーバー・Bot・権限不足は作成前に停止',async()=>{
 const g=mock();for(const cfg of [{bot,guildId:'other'},{bot:'other',guildId}])await assert.rejects(setup(g,cfg,()=>{}));
 g.members.me.permissions=new PermissionsBitField();await assert.rejects(setup(g,{bot,guildId},()=>{}));
 assert.equal(g.roles.cache.size+g.channels.cache.size,0);
});
test('再実行で重複作成なし・運営非公開・通知ロール独立',async()=>{
 const g=mock(),c={guildId,bot};await setup(g,c,()=>{});const before=JSON.stringify(c);
 await setup(g,c,()=>{});assert.equal(JSON.stringify(c),before);
 assert.equal(g.roles.cache.size,12);assert.equal(g.channels.cache.size,14);
 assert(g.channels.cache.get(c.staff).permissionOverwrites.cache.get(guildId).deny.has(P.ViewChannel));
 assert(!Object.keys(names).map(k=>c[k]).includes(c.admin));assert(c.ready);
});
test('権限付きになった通知ロールは再利用しない',async()=>{
 const g=mock(),c={guildId,bot};await setup(g,c,()=>{});g.roles.cache.get(c.apex).permissions=new PermissionsBitField(P.Administrator);
 await assert.rejects(setup(g,c,()=>{}));
});
test('途中失敗から保存済みのIDを使って再開',async()=>{
 const g=mock(),c={guildId,bot};let n=0;await assert.rejects(setup(g,c,()=>{if(++n===15)throw Error('stop')}));
 const id=c.category;await setup(g,c,()=>{});assert.equal(c.category,id);assert.equal(g.channels.cache.size,14);
});

