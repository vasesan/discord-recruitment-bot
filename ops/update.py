"""Deploy reviewed production snapshots. Run as root via systemd, never execute repository code as root."""
import os, sys, json, subprocess as sp, time, pathlib, re, fcntl, urllib.request, base64, shutil, tempfile
P=pathlib.Path
BASE=P('/opt/vasebot')
DATA=P('/var/lib/vasebot')
CACHE=P('/var/cache/vasebuild')
REPO=CACHE/'upstream.git'
URL='https://github.com/vasesan/discord-recruitment-bot.git'
BRANCH='refs/heads/production'
SERVICE='vasebot.service'
def run(*args):
    return sp.check_output([str(x) for x in args],stderr=sp.DEVNULL,timeout=100)
def build(*args):
    return run('runuser','-u','vasebuild','--','env','-i','HOME='+str(CACHE),'PATH=/usr/bin:/bin','GIT_TERMINAL_PROMPT=0',*args)
def git(*args):
    return build('git','--git-dir='+str(REPO),*args)
def files(sha):
    for path in git('ls-tree','-r','--name-only','-z',sha).decode().split(chr(0)):
        if path in ('package.json','pnpm-lock.yaml','help.md') or re.fullmatch(r'(src|test)/[a-zA-Z0-9_./-]+\.(js|cjs|json)',path):
            if '..' in path.split('/') or len(path)>200:raise ValueError('Unsafe path')
            yield path
def prepare(sha):
    if not re.fullmatch('[0-9a-f]{40}',sha):raise ValueError('Bad commit')
    dest=BASE/'releases'/sha
    if dest.is_dir():return dest
    tmp=P(tempfile.mkdtemp(dir=BASE/'releases'))
    try:
        for rel in files(sha):
            path=tmp/rel
            path.parent.mkdir(exist_ok=True,parents=True)
            blob=git('show',sha+':'+rel)
            if rel in ('package.json','pnpm-lock.yaml') and blob.replace(b'\r\n',b'\n')!=(BASE/rel).read_bytes().replace(b'\r\n',b'\n'):
                raise ValueError('Dependency change needs a separate install')
            path.write_bytes(blob)
        for rel in ['src/index.js','src/setup.js','package.json','pnpm-lock.yaml','test/smoke.test.js','test/migration.test.js','test/web.test.js','help.md']:
            if not (tmp/rel).is_file():raise ValueError('Incomplete release')
        tmp.chmod(0o755)
        (tmp/'node_modules').symlink_to(BASE/'runtime/node_modules')
        testdir=P(build('mktemp','-d',str(CACHE/'test-XXXXXXXX')).decode().strip())
        if testdir.parent!=CACHE or not testdir.name.startswith('test-'):raise ValueError('Bad test directory')
        try:
            build('cp','-r',str(tmp)+'/.',testdir)
            build('sh','-c','cd "$1" && /opt/vasebot/runtime/node --check src/index.js && /opt/vasebot/runtime/node --test test/*.test.js','test',testdir)
        finally:shutil.rmtree(testdir,ignore_errors=True)
        (tmp/'data').symlink_to(DATA)
        tmp.rename(dest)
        return dest
    finally:
        if tmp.exists():shutil.rmtree(tmp)
def activate(path):
    link=BASE/'next'
    link.unlink(missing_ok=True)
    link.symlink_to(path)
    link.replace(BASE/'current')
def healthy():
    secret=json.loads((P('/etc/vasebot/runtime.json')).read_text())['ADMIN_WEB_PASSWORD']
    header=base64.b64encode(('admin:'+secret).encode()).decode()
    req=urllib.request.Request('http://127.0.0.1:18300/',headers={'Authorization':'Basic '+header})
    for _ in range(40):
        try:
            with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req,timeout=3) as r:
                if r.status==200 and b'</html>' in r.read() and run('systemctl','is-active',SERVICE).strip()==b'active':return True
        except Exception:pass
        time.sleep(2)
    return False
def deploy(sha):
    old=(BASE/'current').resolve(strict=True)
    if old.name==sha:return
    if (BASE/'failed').exists() and (BASE/'failed').read_text().strip()==sha:return
    git('merge-base','--is-ancestor',old.name,sha)
    new=prepare(sha)
    try:
        activate(new)
        run('systemctl','restart',SERVICE)
        if not healthy():raise RuntimeError('Health check failed')
    except BaseException:
        (BASE/'failed').write_text(sha)
        activate(old)
        run('systemctl','restart',SERVICE)
        if not healthy():raise RuntimeError('Rollback failed')
        raise
    print('Active',sha)
def main():
    with (BASE/'update.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        git('fetch','--no-tags',URL,BRANCH)
        deploy(git('rev-parse','FETCH_HEAD^{commit}').decode().strip())
if __name__=='__main__':main()
