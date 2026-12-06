"""First install on the existing Ubuntu VPS. Docker is read only until cutover."""
import os,sys,json,subprocess as sp,hashlib,tarfile,io,pwd,shutil,re
from update import BASE,DATA,CACHE,REPO,URL,BRANCH,SERVICE,P,build,git,prepare,activate,healthy,run
HERE=P(__file__).resolve().parent
CONF=P('/etc/vasebot')
def read(cid,path):
    with tarfile.open(fileobj=io.BytesIO(run('docker','cp',cid+':'+path,'-'))) as tar:
        m=tar.next()
        if not m or not m.isfile() or m.size>32000000:raise ValueError(path)
        return tar.extractfile(m).read()
def account(user,home):
    try:
        info=pwd.getpwnam(user)
        if info.pw_dir!=str(home) or info.pw_shell!='/usr/sbin/nologin':sys.exit('Existing account mismatch')
    except KeyError:
        run('useradd','--system','--user-group','--no-create-home','--home-dir',home,'--shell','/usr/sbin/nologin',user)
    home.mkdir(exist_ok=True,mode=0o700)
    shutil.chown(home,user,user)
def main():
    if len(sys.argv)!=2 or not re.fullmatch(r'\d{17,20}',sys.argv[1]) or sys.argv[1]=='1519328681968009257':sys.exit('Specify new guild ID')
    if os.geteuid()!=0:sys.exit('Run as root on the original VPS')
    if (BASE/'installed').exists():sys.exit('Already installed')
    os.umask(0o022)
    found=[]
    for cid in run('docker','ps','-q','--no-trunc').decode().split():
        d=json.loads(run('docker','inspect',cid))[0]
        e=dict(v.split('=',1) for v in d['Config'].get('Env',[]) if '=' in v)
        if d['Name']=='/discord-recruitment-bot-bot-1' and e.get('CLIENT_ID')=='1518923738047975466':found.append((cid,e))
    if len(found)!=1:sys.exit('Expected exactly one running vase bot')
    cid,e=found[0]
    if not e.get('ADMIN_WEB_PASSWORD') or not e.get('DISCORD_TOKEN'):sys.exit('Existing credentials unavailable')
    digest=hashlib.sha256(read(cid,'/app/src/index.js').replace(b'\r\n',b'\n')).hexdigest()
    if digest!='87e630a9e4cb45284286236c278014fe3318231a962e78e7192be4ac58f54ff1':sys.exit('Different source revision. Stopping before migration: '+digest)
    state=json.loads(read(cid,e.get('DATA_FILE') or '/app/data/state.json'))
    ver=str(state.get('botVersion') or state.get('version') or e.get('BOT_VERSION') or '0.0')
    if not re.fullmatch(r'[vV]?\d+(?:\.\d+){0,3}',ver):sys.exit('Unexpected version')
    sha=run('git','-C',HERE.parent,'rev-parse','HEAD').decode().strip()
    if run('git','-C',HERE.parent,'status','--porcelain').strip():sys.exit('Install from a clean production checkout')
    print('Verified old bot',ver,'New commit',sha,flush=True)
    manual=(DATA/'manual.json').is_file()
    question='Verify operator-made channels and roles (no changes), switch bot and enable production updates? Type YES: ' if manual else 'Create 13 channels, a category and 12 roles, switch bot and enable production updates? Type YES: '
    if input(question)!='YES':sys.exit('Cancelled')
    for cmd in ['git','systemctl','runuser','python3','apt-get']:
        if not shutil.which(cmd):sys.exit('Missing: '+cmd)
    account('vasebuild',CACHE)
    account('vasebot',DATA)
    for p in (BASE,BASE/'releases',BASE/'runtime',CONF):p.mkdir(exist_ok=True)
    if not REPO.exists():build('git','init','--bare',REPO)
    git('fetch','--no-tags',URL,BRANCH)
    if git('rev-parse','FETCH_HEAD^{commit}').decode().strip()!=sha:sys.exit('production changed. Use the latest reviewed revision.')
    for item in ['package.json','pnpm-lock.yaml']:
        raw=read(cid,'/app/'+item)
        if raw.replace(b'\r\n',b'\n')!=(HERE.parent/item).read_bytes().replace(b'\r\n',b'\n'):sys.exit('Dependency mismatch: '+item)
        (BASE/item).write_bytes(raw)
    runtime=BASE/'runtime'
    for item,name in [('/usr/local/bin/node','node'),('/usr/local/bin/yt-dlp','yt-dlp'),('/app/node_modules','node_modules')]:
        if not (runtime/name).exists():
            run('docker','cp',cid+':'+item,runtime/name)
    build(runtime/'node','--version')
    build(runtime/'yt-dlp','--version')
    dest=prepare(sha)
    sp.run(['apt-get','update'],check=True)
    sp.run(['apt-get','install','-y','--no-install-recommends','ffmpeg','open-jtalk','open-jtalk-mecab-naist-jdic','hts-voice-nitech-jp-atr503-m001','fonts-noto-cjk'],check=True,env={**os.environ,'DEBIAN_FRONTEND':'noninteractive','NEEDRESTART_MODE':'l'})
    env={k:e[k] for k in ['CLIENT_ID','DISCORD_TOKEN','ADMIN_WEB_PASSWORD','HENRIK_API_KEY','PERSONAL_MUSIC_GUILD_ID'] if e.get(k)}
    env.update(PRIMARY_GUILD_ID=sys.argv[1],PATH=str(runtime)+':/usr/bin:/bin',HOME=str(DATA),NODE_ENV='production',BOT_VERSION=ver.lstrip('vV'),ADMIN_WEB_PORT='18300',DATA_FILE=str(DATA/'state.json'),HELP_CONTENT_FILE=str(DATA/'help.md'))
    secret=CONF/'runtime.json'
    with open(os.open(secret,os.O_CREAT|os.O_TRUNC|os.O_WRONLY|os.O_NOFOLLOW,0o600),'w') as f:json.dump(env,f)
    shutil.chown(secret,'root','vasebot')
    secret.chmod(0o640)
    for filename in ['launch.py','update.py']:shutil.copyfile(HERE/filename,BASE/filename)
    for filename in ['vasebot.service','vasebot-update.service','vasebot-update.timer']:
        shutil.copyfile(HERE/filename,P('/etc/systemd/system')/filename)
    run('systemctl','daemon-reload')
    activate(dest)
    sp.run(['runuser','-u','vasebot','--','python3',str(BASE/'launch.py'),'setup'],check=True,cwd=dest)
    (BASE/'previous-container').write_text(cid)
    try:
        run('docker','stop',cid)
        run('systemctl','enable','--now',SERVICE)
        if not healthy():raise RuntimeError('Admin or Discord did not start')
        run('systemctl','enable','--now','vasebot-update.timer')
        (BASE/'installed').write_text(sha)
    except BaseException:
        sp.run(['systemctl','disable','--now','vasebot-update.timer',SERVICE])
        if sp.run(['systemctl','is-active','--quiet',SERVICE]).returncode!=0:run('docker','start',cid)
        raise
    print('VASE ONLINE',sha,'Web 127.0.0.1:18300')
if __name__=='__main__':main()
