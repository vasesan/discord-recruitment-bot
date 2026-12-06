// 開発フォルダの data/manual.json に影響されないようにする
process.env.MANUAL_CONFIG_FILE = require('node:path').join(__dirname, 'no-manual-config.json');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'vase-test-'));
process.env.MUSIC_MP3_DIR=tmp;
process.env.DATA_FILE=path.join(tmp,'state.json');
process.env.ADMIN_WEB_PASSWORD='test-only';
let handler;
const orig=http.createServer;
http.createServer=cb=>{handler=cb;return {once(){},listen(port,host,done){done()}}};
const {startAdminWeb}=require('../src/index');
const ready=startAdminWeb();
http.createServer=orig;
async function call(method,url,headers={}){
 await ready;
 const out={writeHead(code){this.code=code},setHeader(){},end(body){this.body=body}};
 await handler({method,url,headers:{host:'127.0.0.1:18300',...headers}},out);
 return out;
}
const auth={authorization:'Basic '+Buffer.from('admin:test-only').toString('base64')};
test('管理画面は認証必須',async()=>assert.equal((await call('GET','/')).code,401));
test('別のホストと外部ページからの送信は拒否',async()=>{
 assert.equal((await call('GET','/',{...auth,host:'external.invalid'})).code,403);
 assert.equal((await call('POST','/help',{...auth,origin:'https://external.invalid'})).code,403);
});
test('認証後の管理画面にステータスを表示',async()=>{
 const out=await call('GET','/',auth);assert.equal(out.code,200);assert.match(out.body,/Bot稼働/);assert.match(out.body,/<\/html>/);assert(!out.body.includes('test-only'));
});
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
