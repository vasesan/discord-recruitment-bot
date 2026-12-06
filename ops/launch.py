import json,os,sys
from pathlib import Path
env=json.loads(Path('/etc/vasebot/runtime.json').read_text())
if len(sys.argv)>1 and sys.argv[1]=='setup':
    os.execve('/opt/vasebot/runtime/node',['node','src/setup.js'],env)
os.execve('/opt/vasebot/runtime/node',['node','src/index.js'],env)
