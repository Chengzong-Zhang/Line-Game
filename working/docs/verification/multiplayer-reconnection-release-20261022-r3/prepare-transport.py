"""Prepare credential-free SSH transport for the frozen, validated release."""
import base64
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[3]
EVIDENCE = Path(__file__).resolve().parent
BUNDLE = ROOT / 'local_artifacts/multiplayer-reconnection-release-20261022-r3'
RELEASE_ID = 'web-multiplayer-reconnection-20261022-r3'


def main():
    checks = json.loads((EVIDENCE / 'candidate-checks.json').read_text(encoding='utf-8'))
    assert checks['status'] == 'PASS'
    files = {name: (BUNDLE / name).read_bytes() for name in
        ['frontend-overlay.zip', 'release-manifest.json', 'bundle-receipt.json']}
    files['atomic_frontend_release.py'] = (ROOT / 'web/tools/atomic_frontend_release.py').read_bytes()
    files['remote-release.py'] = (EVIDENCE / 'remote-release.py').read_bytes()
    for name in ['cross-target-checks.json', 'verify-server-rules.mjs', 'verify-installed-validator.mjs', 'server-regression.json', 'server-patch-manifest.json']:
        files[name] = (EVIDENCE / name).read_bytes()
    files['server-GameEngine.js'] = (BUNDLE / 'server-GameEngine.js').read_bytes()
    expected = {name: hashlib.sha256(raw).hexdigest() for name, raw in files.items()}
    receipt = json.loads(files['bundle-receipt.json'])
    assert expected['frontend-overlay.zip'] == receipt['archive_sha256']
    encoded = {name: base64.b64encode(raw).decode() for name, raw in files.items()}
    bootstrap = f'''import base64,fcntl,hashlib,json,os,pathlib,subprocess,sys,time
here=pathlib.Path('/home/ubuntu/line-game/.deploy-artifacts/{RELEASE_ID}')
assert here.parent.resolve(strict=True)==here.parent
files={encoded!r}
expected={expected!r}
here.mkdir(mode=0o700,exist_ok=True)
assert here.resolve(strict=True)==here
with (here/'upload.lock').open('a') as guard:
 fcntl.flock(guard,fcntl.LOCK_EX|fcntl.LOCK_NB)
 for name,encoded in files.items():
  raw=base64.b64decode(encoded,validate=True)
  assert hashlib.sha256(raw).hexdigest()==expected[name]
  path=here/name
  if path.exists():assert hashlib.sha256(path.read_bytes()).hexdigest()==expected[name],'Existing artifact changed'
  else:
   with path.open('xb') as handle:handle.write(raw);handle.flush();os.fsync(handle.fileno())
 result=here/'deployment.json'
 if not result.exists():
  with (here/'worker-output.txt').open('ab') as output:
   subprocess.Popen(['python3',str(here/'remote-release.py')],stdin=subprocess.DEVNULL,stdout=output,stderr=subprocess.STDOUT,start_new_session=True)
print('Release uploaded; independent deployment worker started.',flush=True)
for _ in range(180):
 if result.exists():
  value=json.loads(result.read_text())
  if value['status'] not in ('PREFLIGHT','PREPARED_HASHES_SYNTAX_HEALTH_VERIFIED'):
   print(json.dumps(value,ensure_ascii=False),flush=True)
   sys.exit(0 if value['status']=='ACTIVATED_HASHES_HEALTH_VERIFIED' else 2)
 time.sleep(1)
print('Worker still running; inspect durable deployment receipt.',flush=True)
sys.exit(3)
'''
    compile(bootstrap, 'remote-bootstrap.py', 'exec')
    (BUNDLE / 'remote-bootstrap.py').write_text(bootstrap, encoding='utf-8', newline='\n')
    runner = '''from pathlib import Path
import json,subprocess,sys,time
bundle=Path(__file__).resolve().parent
root=bundle.parents[1]
evidence=root/'docs/verification/multiplayer-reconnection-release-20261022-r3'
print('LIFELINE: deploy verified reconnection release to lifelinegame.cn',flush=True)
print('Enter the EXISTING server password at the SSH prompt. It is not stored.',flush=True)
print('This preserves current online features and keeps a full rollback.',flush=True)
started=time.time()
result=subprocess.run(['ssh','-o','BatchMode=no','-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=15','-o','ServerAliveInterval=15','-o','ServerAliveCountMax=3','ubuntu@81.70.240.251','python3 -'],input=(bundle/'remote-bootstrap.py').read_bytes(),stdout=subprocess.PIPE)
(bundle/'ssh-output.txt').write_bytes(result.stdout)
output=result.stdout.decode('utf-8',errors='replace');print(output,flush=True)
for line in output.splitlines():
 if line.startswith('{'):
  value=json.loads(line)
  if value.get('release_id')=='web-multiplayer-reconnection-20261022-r3':
   for folder in (bundle,evidence):(folder/'deployment.json').write_text(json.dumps(value,ensure_ascii=False,indent=2)+chr(10),encoding='utf-8')
transport={'exit_code':result.returncode,'started':started,'finished':time.time(),'credentials_stored':False,'authentication':'existing interactive SSH'}
for folder in (bundle,evidence):(folder/'ssh-exit.json').write_text(json.dumps(transport,indent=2)+chr(10),encoding='utf-8')
print('SSH exit code:',result.returncode,flush=True)
if result.returncode==0:
 checked=subprocess.run([sys.executable,str(root/'web/tools/verify_frontend_release.py'),'--bundle',str(bundle)],cwd=root)
 if (bundle/'public-after.json').exists():(evidence/'public-after.json').write_bytes((bundle/'public-after.json').read_bytes())
 if checked.returncode:raise SystemExit(checked.returncode)
raise SystemExit(result.returncode)
'''
    compile(runner, 'run-deploy.py', 'exec')
    (BUNDLE / 'run-deploy.py').write_text(runner, encoding='utf-8', newline='\n')
    launcher = ("$host.UI.RawUI.WindowTitle = 'LIFELINE - reconnection release server login'\n"
        "$env:PYTHONIOENCODING = 'utf-8'\n"
        f"& '{sys.executable}' -u '{BUNDLE / 'run-deploy.py'}'\n"
        "Write-Host 'Deployment command finished. You can return to Codex.'\n"
        "Read-Host 'Press Enter to close'\n")
    (BUNDLE / 'server-login.ps1').write_text(launcher, encoding='utf-8-sig')
    report = {'status': 'PREPARED_NOT_UPLOADED', 'release_id': RELEASE_ID, 'artifact_hashes': expected,
        'bootstrap_sha256': hashlib.sha256(bootstrap.encode()).hexdigest(),
        'runner_sha256': hashlib.sha256(runner.encode()).hexdigest(),
        'credentials_read_or_stored': False, 'interactive_authentication_required': True}
    (EVIDENCE / 'transport-preparation.json').write_text(json.dumps(report, indent=2)+'\n', encoding='utf-8')
    print(json.dumps({key: report[key] for key in ['status','release_id','interactive_authentication_required']}))


if __name__ == '__main__':
    main()
