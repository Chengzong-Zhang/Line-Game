"""Exercise actual committed teacher labels and bounded independent recovery."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import time

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / 'web/tools/train-multiplayer-rollout-overlay.mjs'
SUPERVISOR = ROOT / 'web/tools/supervise-three-player-job.mjs'
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
read = lambda p: json.loads(p.read_text(encoding='utf-8'))


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--root', type=Path, required=True)
    args = p.parse_args()
    root = args.root.resolve()
    seed = root / 'run'
    assert read(seed / 'protocol.json')['fixture']
    labels = list((seed / 'labels').glob('*.json'))
    assert len(labels) == 1 and (seed / 'test-crashed').exists()
    first, first_hash = labels[0], sha(labels[0])
    (seed / 'labels/half-written.json.999.tmp').write_text('{partial', encoding='utf-8')
    cases = []

    def command(run, *extra):
        return ['node', str(SCRIPT), 'run', '--root', str(run), *extra]

    def invoke(run, *extra):
        r = subprocess.run(command(run, *extra), cwd=ROOT, capture_output=True, text=True, encoding='utf-8', timeout=90)
        return r.returncode, r.stdout + r.stderr

    def fresh(name):
        run = root / name
        run.mkdir()
        shutil.copy2(seed / 'protocol.json', run / 'protocol.json')
        shutil.copytree(seed / 'runtime', run / 'runtime')
        return run

    code, out = invoke(seed)
    assert code == 0, out
    assert sha(first) == first_hash and read(seed / 'progress.json')['progress_units'] == 4
    assert len(list((seed / 'interrupted-writes').iterdir())) == 1
    cases += ['actual-unexpected-exit-resume-preserves-committed-label-bytes', 'partial-label-write-quarantined']
    raw = first.read_bytes()
    first.write_text('{}', encoding='utf-8')
    code, _ = invoke(seed)
    assert code == 78
    first.write_bytes(raw)
    cases += ['committed-label-corruption-fails-closed']
    protocol = (seed / 'protocol.json').read_bytes()
    obj = read(seed / 'protocol.json')
    obj['copies'] = 9
    (seed / 'protocol.json').write_text(json.dumps(obj), encoding='utf-8')
    code, _ = invoke(seed)
    assert code == 78
    (seed / 'protocol.json').write_bytes(protocol)
    cases += ['protocol-drift-fails-closed']
    markers = fresh('markers')
    for marker, status in [('PAUSE','PAUSED'),('STOP','STOPPED')]:
        (markers / marker).write_text('test', encoding='utf-8')
        code, out = invoke(markers)
        assert code == 0 and read(markers / 'progress.json')['status'] == status, out
        (markers / marker).unlink()
    cases += ['pause-and-stop-without-label-generation']
    duplicate = fresh('duplicate')
    process = subprocess.Popen(command(duplicate, '--test-delay', '2000'), cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    deadline = time.monotonic() + 15
    while not (duplicate / 'progress.json').exists() and process.poll() is None and time.monotonic() < deadline:
        time.sleep(.03)
    assert (duplicate / 'progress.json').exists()
    code, _ = invoke(duplicate)
    assert code == 76
    process.kill()
    process.wait(timeout=10)
    code, out = invoke(duplicate)
    assert code == 0, out
    assert read(duplicate / 'progress.json')['progress_units'] == 4
    cases += ['duplicate-worker-excluded-and-actual-kill-resumed']
    supervised = fresh('supervised')
    job = {'schema':'lifeline-supervised-job-v1','run_root':str(supervised),'cwd':str(ROOT),
           'command':command(supervised,'--test-crash-after','1'),
           'identity_files':[str(SCRIPT),str(ROOT / 'web/tools/multiplayer-data-lib.mjs'),str(supervised / 'protocol.json')],
           'max_wall_seconds':120,'worker_wall_seconds':60,'max_restarts':3,'max_no_progress_exits':3,'stop_grace_seconds':3,'poll_ms':200}
    job_path = supervised / 'supervised-job.json'
    job_path.write_text(json.dumps(job, indent=2),encoding='utf-8')
    r = subprocess.run(['node',str(SUPERVISOR),'--job',str(job_path)],cwd=ROOT,capture_output=True,text=True,encoding='utf-8',timeout=140)
    assert r.returncode == 0, r.stdout + r.stderr
    assert read(supervised / 'supervisor-state.json')['status'] == 'COMPLETE'
    assert read(supervised / 'worker-1.exit.json')['exit_code'] == 71
    assert read(supervised / 'worker-2.exit.json')['exit_code'] == 0
    cases += ['independent-supervisor-automatically-recovers-unexpected-worker-exit']
    clean = fresh('clean')
    code, out = invoke(clean)
    assert code == 0, out
    for label in (seed / 'labels').glob('*.json'):
        for other in (duplicate, supervised, clean):
            a, b = read(label), read(other / 'labels' / label.name)
            assert a['target'] == b['target'] and a['rawScores'] == b['rawScores']
    cases += ['actual-complete-zero-ply-teacher-clean-and-recovered-targets-identical']
    report = {'status':'PASS_ROLLOUT_OVERLAY_RECOVERY','cases':cases,'scriptSha256':sha(SCRIPT),
              'librarySha256':sha(ROOT / 'web/tools/multiplayer-data-lib.mjs'),'supervisorSha256':sha(SUPERVISOR),
              'protocolSha256':sha(seed / 'protocol.json'),'scope':'Four real states, complete canonical zero-ply teacher; time-limited uncommitted labels are not required to be deterministic'}
    (root / 'recovery-report.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(report))


if __name__ == '__main__':
    main()
