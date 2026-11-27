"""Freeze supervised jobs for the append-only rollout distillation stage."""
import argparse
import importlib.util
import json
from pathlib import Path
import sys
from neural_posttraining_core import ROOT, canonical, digest, file_hash

read = lambda p: json.loads(p.read_text(encoding='utf-8'))


def module(name, filename):
    spec = importlib.util.spec_from_file_location(name, ROOT / 'web/tools' / filename)
    obj = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(obj)
    return obj


def write_new(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = canonical(value) + b'\n'
    if path.exists():
        assert path.read_bytes() == raw, 'Frozen job changed'
    else:
        path.write_bytes(raw)


def main():
    p = argparse.ArgumentParser()
    p.add_argument('mode', choices=['data','training'])
    for name in ['data-root','recovery-report']:
        p.add_argument('--'+name, type=Path, required=True)
    for name in ['run-root','config','parent-output','parent-verification','audit']:
        p.add_argument('--'+name, type=Path)
    args = p.parse_args()
    data = args.data_root.resolve()
    protocol, recovery = read(data / 'protocol.json'), read(args.recovery_report)
    assert protocol['schema'] == 'lifeline-multiplayer-rollout-overlay-v1' and not protocol['fixture']
    assert len(protocol['selected']) <= 176 and protocol['copies'] == 8
    base = Path(protocol['baseRoot'])
    assert file_hash(base / 'manifest.json') == protocol['baseManifestSha256']
    files = [Path(__file__).resolve(), data / 'protocol.json', args.recovery_report.resolve()]
    for mapping in ['baseFiles','frozen','implementation']:
        for name, expected in protocol[mapping].items():
            assert file_hash(Path(name)) == expected
            files.append(Path(name))
    if args.mode == 'data':
        source = ROOT / 'web/tools/train-multiplayer-rollout-overlay.mjs'
        assert recovery['status'] == 'PASS_ROLLOUT_OVERLAY_RECOVERY'
        assert recovery['scriptSha256'] == file_hash(source)
        assert recovery['librarySha256'] == file_hash(ROOT / 'web/tools/multiplayer-data-lib.mjs')
        assert recovery['supervisorSha256'] == file_hash(ROOT / 'web/tools/supervise-three-player-job.mjs')
        run = data
        command = ['node', str(source), 'run', '--root', str(data)]
        gate = {'status':'PASS_ROLLOUT_DATA_PREPARATION','unique_labels':len(protocol['selected']), 'copies':8}
    else:
        for name in ['run_root','config','parent_output','parent_verification','audit']:
            assert getattr(args,name) is not None, name
        source = ROOT / 'web/tools/train-multiplayer-refine.py'
        assert recovery['status'] == 'PASS_MULTIPLAYER_TRAINING_RECOVERY'
        assert recovery['script_sha256'] == file_hash(source)
        assert recovery['reused_harness_sha256'] == file_hash(ROOT / 'web/tools/verify-multiplayer-training-recovery.py')
        for name, expected in recovery['parent_artifacts'].items():
            assert file_hash(Path(name)) == expected
        refine = module('refine','train-multiplayer-refine.py')
        provider, parent_files = refine.parent_provider(args.parent_output.resolve(), args.parent_verification.resolve())
        parent = next(s for s in provider()[0] if s['id'] == 'multiplayer-ultimate-v1')
        assert parent['asset_sha256'] == recovery['parent_asset_sha256']
        audit, report = read(args.audit), read(data / 'overlay-verification.json')
        assert audit['status'].startswith('PASS')
        assert file_hash(data / 'manifest.json') in json.dumps(audit), 'Audit is not bound to this manifest'
        assert report['status'] == 'PASS_ROLLOUT_TARGET_OVERLAY'
        assert report['manifestSha256'] == file_hash(data / 'manifest.json')
        assert report['protocolSha256'] == file_hash(data / 'protocol.json')
        manifest, original = read(data / 'manifest.json'), read(base / 'manifest.json')
        assert len(manifest['episodes']) == len(original['episodes']) == 110
        total, appended = 0, 0
        for current, old in zip(manifest['episodes'],original['episodes']):
            assert current['id'] == old['id'] and current['split'] == old['split']
            assert file_hash(data / current['path']) == current['sha256']
            a,b = read(base / old['path']),read(data / current['path'])
            assert b['samples'][:len(a['samples'])] == a['samples'], 'Original sample modified'
            assert b['split'] == a['split'] and b['actions'] == a['actions']
            selected = [s for s in protocol['selected'] if s['episodeId'] == current['id']]
            assert len(b['samples'])-len(a['samples']) == 8*len(selected)
            if not selected:
                assert (base / old['path']).read_bytes() == (data / current['path']).read_bytes()
            total += len(a['samples']);appended += len(b['samples'])-len(a['samples'])
            files.append(data / current['path'])
        assert total == 3323 and appended == 8*len(protocol['selected'])
        config = read(args.config)
        assert config['updates'] == 100 and config['device'] == recovery['device']
        files += [args.config.resolve(),args.audit.resolve(),data / 'manifest.json',data / 'overlay-verification.json',*parent_files,
                  ROOT / 'web/tools/train-multiplayer-models.py', ROOT / 'web/tools/neural_posttraining_core.py',
                  ROOT / 'research/iclr2027/lifeline_rl/alphazero/network.py']
        files += list((data / 'labels').glob('*.json'))
        run = args.run_root.resolve()
        command = [sys.executable,'-B',str(source),'--parent-output',str(args.parent_output.resolve()),
                   '--parent-verification',str(args.parent_verification.resolve()),'--run-root',str(run),
                   '--data-root',str(data),'--config',str(args.config.resolve()),'--max-seconds','240']
        gate = {'status':'PASS_ROLLOUT_REFINEMENT_PREPARATION','prior_policy_updates':parent['prior_policy_updates'],
                'unique_labels':len(protocol['selected']),'copies':8,'original_samples':total,'appended_weighted_samples':appended,
                'parent_asset_sha256':parent['asset_sha256'],'scope':'Development distillation, not playing strength evidence'}
    files.append(source)
    gate['evidence_sha256'] = {str(f):file_hash(f) for f in dict.fromkeys(files)}
    gate_path = run / 'preparation-gates.json'
    write_new(gate_path,{**gate,'integrity':digest(gate)})
    job = {'schema':'lifeline-supervised-job-v1','run_root':str(run),'cwd':str(ROOT),'command':command,
           'identity_files':list(dict.fromkeys([*(str(f) for f in files),str(gate_path)])),
           'max_wall_seconds':900,'worker_wall_seconds':300,'max_restarts':3,'max_no_progress_exits':3,'stop_grace_seconds':3,'poll_ms':200}
    write_new(run / 'supervised-job.json',job)
    print(json.dumps({'status':gate['status'],'job':str(run / 'supervised-job.json'),'job_sha256':file_hash(run / 'supervised-job.json')}))


if __name__ == '__main__':
    main()
