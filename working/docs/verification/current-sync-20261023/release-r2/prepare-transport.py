"""Build a hash-bound SSH transfer; authentication stays in the user's terminal."""
import base64
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[4]
EVIDENCE = Path(__file__).resolve().parent
FRONTEND = ROOT / 'local_artifacts/current-sync-20261023/frontend-r2'
OUTPUT = ROOT / 'local_artifacts/current-sync-20261023/transport-r2'
MINI = Path('C:/Users/zcz/.codex/worktrees/wechat-minigame/line game')
COLLECTOR = MINI / 'local_artifacts/collector-v2-current-sync-20261023-r2'
RELEASE_ID = 'web-current-sync-20261023-r2'


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def main():
    checks = json.loads((EVIDENCE.parent / 'frontend-r2/release-readiness.json').read_text(encoding='utf-8'))
    assert checks['status'] == 'PASS_LOCAL_COMPLETE_FRONTEND_CANDIDATE', 'Frontend verification not complete'
    assert checks['checks_passed'] >= 23 and len(checks['checks']) == checks['checks_passed']
    assert all(check['exit_code'] == 0 for check in checks['checks'])
    sources = json.loads((FRONTEND / 'prepare-state.json').read_text(encoding='utf-8'))
    for row in sources['sources']:
        assert sha((ROOT / 'web/web前端' / row['path']).read_bytes()) == row['source_sha256'], 'Source drift: ' + row['path']
    files = {name: (FRONTEND / name).read_bytes() for name in
             ('frontend-overlay.zip', 'release-manifest.json', 'bundle-receipt.json')}
    files['atomic_frontend_release.py'] = (ROOT / 'web/tools/atomic_frontend_release.py').read_bytes()
    files['remote-release.py'] = (EVIDENCE / 'remote-release.py').read_bytes()
    files['server-GameEngine.js'] = (ROOT / 'web/web前端/GameEngine.js').read_bytes()
    for name in ('preflight-wechat-engine.py', 'guard-wechat-engine.py', 'compare-service-engine.mjs',
                 'profile-source-baseline.json', 'server-regression.json', 'bind-collector-site.py',
                 'profile-release-lock.py', 'replace-wechat-engine.py'):
        files['backend/' + name] = (EVIDENCE / 'backend' / name).read_bytes()
    collector_files = {name: (COLLECTOR / name).read_bytes() for name in
                       ('bundle.zlib', 'activate.py', 'unpack.py', 'launch.py')}
    expected = {name: sha(raw) for name, raw in files.items()}
    collector_expected = {name: sha(raw) for name, raw in collector_files.items()}
    receipt = json.loads(files['bundle-receipt.json'])
    manifest = json.loads(files['release-manifest.json'])
    for metadata in (checks, sources, receipt, manifest):
        assert metadata['release_id'] == RELEASE_ID, 'Release metadata mismatch'
    assert expected['frontend-overlay.zip'] == receipt['archive_sha256']
    assert expected['frontend-overlay.zip'] == checks['archive_sha256']
    assert expected['release-manifest.json'] == checks['manifest_sha256']
    assert expected['server-GameEngine.js'] == '469b9c47377f47633589c29039ee849922ec525c17be859945209622586b8238'
    descriptor = json.loads((EVIDENCE / 'backend/collector-package.json').read_text(encoding='utf-8'))
    assert descriptor['status'] == 'PASS_LOCAL_COLLECTOR_R2_PREPARED_NOT_ACTIVATED'
    assert Path(descriptor['localPackageDirectory']).resolve() == COLLECTOR.resolve()
    assert descriptor['remoteRoot'] == '/home/ubuntu/line-game/.deploy-artifacts/collector-v2-current-sync-20261023-r2'
    assert collector_expected == {name: descriptor['artifactHashes'][name] for name in collector_files}
    for name, digest in descriptor['helperHashes'].items():
        assert sha(files['backend/' + name]) == digest, 'Backend helper drift: ' + name
    for name, digest in descriptor['files'].items():
        if name != 'web/package.json':
            source = MINI / name.replace('web/backend/', 'web/web后端/')
            assert sha(source.read_bytes()) == digest, 'Collector source drift: ' + name
    encoded = {name: base64.b64encode(raw).decode() for name, raw in files.items()}
    encoded_collector = {name: base64.b64encode(raw).decode() for name, raw in collector_files.items()}
    bootstrap = f'''import base64,fcntl,hashlib,json,os,pathlib,subprocess,sys,time
artifacts=pathlib.Path('/home/ubuntu/line-game/.deploy-artifacts')
assert artifacts.resolve(strict=True)==artifacts
here=artifacts/'{RELEASE_ID}'
collector=artifacts/'collector-v2-current-sync-20261023-r2'
files={encoded!r}
expected={expected!r}
collector_files={encoded_collector!r}
collector_expected={collector_expected!r}
def install(root,items,pins):
 root.mkdir(mode=0o750,exist_ok=True)
 assert root.resolve(strict=True)==root
 for name,encoded in items.items():
  rel=pathlib.PurePosixPath(name)
  assert not rel.is_absolute() and '..' not in rel.parts
  raw=base64.b64decode(encoded,validate=True)
  assert hashlib.sha256(raw).hexdigest()==pins[name]
  path=root/name
  path.parent.mkdir(mode=0o750,parents=True,exist_ok=True)
  assert path.parent.resolve()==path.parent
  if path.exists(): assert hashlib.sha256(path.read_bytes()).hexdigest()==pins[name], 'Existing artifact drift: '+name
  else:
   with path.open('xb') as handle: handle.write(raw);handle.flush();os.fsync(handle.fileno())
here.mkdir(mode=0o750,exist_ok=True)
with (here/'upload.lock').open('a') as guard:
 fcntl.flock(guard,fcntl.LOCK_EX|fcntl.LOCK_NB)
 install(here,files,expected)
 install(collector,collector_files,collector_expected)
 if not (collector/'service').exists(): subprocess.run(['python3',str(collector/'unpack.py')],check=True)
 result=here/'deployment.json'
 if not result.exists():
  with (here/'worker-output.txt').open('ab') as output:
   subprocess.Popen(['python3',str(here/'remote-release.py')],stdin=subprocess.DEVNULL,stdout=output,stderr=subprocess.STDOUT,start_new_session=True)
print('Verified release uploaded; independent deployment worker started.',flush=True)
last=None
for _ in range(480):
 if result.exists():
  value=json.loads(result.read_text())
  if value.get('phase')!=last:
   last=value.get('phase');print('Deployment phase: '+str(last),flush=True)
  if value['status']!='RUNNING':
   print(json.dumps(value,ensure_ascii=False),flush=True)
   sys.exit(0 if value['status']=='ACTIVATED_ALL_COMPONENTS_VERIFIED' else 2)
 time.sleep(2)
print('Worker still running; inspect durable receipt. Do not repeat activation.',flush=True)
sys.exit(3)
'''
    compile(bootstrap, 'remote-bootstrap.py', 'exec')
    OUTPUT.mkdir(parents=True, exist_ok=False)
    (OUTPUT / 'remote-bootstrap.py').write_text(bootstrap, encoding='utf-8', newline='\n')
    runner = '''from pathlib import Path
import json,subprocess,sys,time
bundle=Path(__file__).resolve().parent
root=bundle.parents[2]
evidence=root/'docs/verification/current-sync-20261023/release-r2'
print('LIFELINE: sync current product release to lifelinegame.cn',flush=True)
print('Enter the EXISTING server password at the SSH prompt. It is not stored.',flush=True)
print('The verified release preserves profiles and data, with component rollback.',flush=True)
started=time.time()
with (bundle/'remote-bootstrap.py').open('rb') as source, (bundle/'ssh-output.txt').open('wb') as output:
 process=subprocess.Popen(['ssh','-o','BatchMode=no','-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=15','-o','ServerAliveInterval=15','-o','ServerAliveCountMax=3','ubuntu@81.70.240.251','python3 -'],stdin=source,stdout=subprocess.PIPE)
 for raw in process.stdout:
  output.write(raw);output.flush()
  line=raw.decode('utf-8',errors='replace').strip();print(line,flush=True)
  if line.startswith('{'):
   value=json.loads(line)
   if value.get('release_id')=='web-current-sync-20261023-r2':
    for folder in (bundle,evidence):(folder/'deployment.json').write_text(json.dumps(value,ensure_ascii=False,indent=2)+chr(10),encoding='utf-8')
 exit_code=process.wait()
transport={'exit_code':exit_code,'started':started,'finished':time.time(),'credentials_stored':False,'authentication':'existing interactive SSH'}
for folder in (bundle,evidence):(folder/'ssh-exit.json').write_text(json.dumps(transport,indent=2)+chr(10),encoding='utf-8')
print('SSH exit code:',exit_code,flush=True)
raise SystemExit(exit_code)
'''
    compile(runner, 'run-deploy.py', 'exec')
    (OUTPUT / 'run-deploy.py').write_text(runner, encoding='utf-8', newline='\n')
    launcher = ("$host.UI.RawUI.WindowTitle = 'LIFELINE - current sync r2 server login'\n"
                "$env:PYTHONIOENCODING = 'utf-8'\n"
                f"& '{sys.executable}' -u '{OUTPUT / 'run-deploy.py'}'\n"
                "Write-Host 'Deployment command finished. You can return to Codex.'\n"
                "Read-Host 'Press Enter to close'\n")
    (OUTPUT / 'server-login.ps1').write_text(launcher, encoding='utf-8-sig')
    report = {'status': 'PREPARED_NOT_UPLOADED', 'release_id': RELEASE_ID,
              'artifactHashes': expected, 'collectorArtifactHashes': collector_expected,
              'bootstrapSha256': sha(bootstrap.encode()), 'runnerSha256': sha(runner.encode()),
              'credentialsReadOrStored': False, 'interactiveAuthenticationRequired': True}
    (EVIDENCE / 'transport-preparation.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'status': report['status'], 'release_id': RELEASE_ID,
                      'interactiveAuthenticationRequired': True}))


if __name__ == '__main__':
    main()
