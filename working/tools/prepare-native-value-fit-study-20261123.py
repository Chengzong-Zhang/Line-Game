"""Prepare source-pinned study files only; never launch a process or import torch."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import sys
import time

REPO = Path(__file__).resolve().parents[2]
FIT = REPO / 'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000/generalization-loop-v4-recovery/g002/fit'
DEFINITION = REPO / 'working/task/high-level-ai-20261117/VALUE-LEARNABILITY-STUDY-v1-20261123.md'
RUNNER = REPO / 'web/tools/run_native_value_fit_study_v1.py'
SUPERVISOR = REPO / 'web/tools/supervise-ai-experiment-20261122.mjs'


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def exact_file(path):
    p = Path(path)
    require(p.is_absolute() and p.resolve(strict=True) == p.absolute() and p.is_file(), 'Expected physical absolute file')
    return p


def local_root(path):
    p = Path(path)
    require(p.is_absolute(), 'Use an absolute output root')
    p = p.absolute()
    resolved = p.resolve(strict=False)
    require(resolved == p, 'Redirected output root')
    allowed = [REPO / 'working/tmp', REPO / 'working/local_artifacts']
    require(any(parent.resolve() in resolved.parents for parent in allowed), 'Output must be under local scratch')
    return resolved


def put(path, raw):
    if path.exists():
        require(path.read_bytes() == raw, 'Existing prepared file differs; use a fresh output root')
        return
    with path.open('xb') as stream:
        stream.write(raw)
        stream.flush()
        import os
        os.fsync(stream.fileno())


def payload(value):
    return (json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + '\n').encode('utf-8')


def load_runner():
    spec = importlib.util.spec_from_file_location('lifeline_value_study_preparation', RUNNER)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    require('torch' not in sys.modules, 'Preparation unexpectedly imported torch')
    return module


def prepare(output_root, cohort_path, python_path, device='cuda', window_path=None, approval_path=None,
            recovery_receipt=None, recovery_sha256=None):
    require(device in ('cpu', 'cuda'), 'Invalid device')
    root = local_root(output_root)
    cohort = exact_file(cohort_path)
    python = exact_file(python_path)
    require((window_path is None) == (approval_path is None), 'Supply both window and approval, or neither')
    require((recovery_receipt is None) == (recovery_sha256 is None), 'Supply both recovery receipt and hash, or neither')
    require(recovery_receipt is None or window_path is not None, 'Recovery receipt requires an authorized window')
    study = load_runner()
    plan = read(cohort)
    require(digest(cohort.read_bytes()) == study.COHORT_FILE
            and digest(study.canonical(plan)) == study.COHORT, 'Unexpected fixed cohort')
    root.mkdir(parents=True, exist_ok=True)
    run_root = root / 'run'
    run_root.mkdir(exist_ok=True)
    require(run_root.resolve() == run_root, 'Redirected run root')
    authorization = None
    max_seconds = 3600
    if window_path is not None:
        window, approval = exact_file(window_path), exact_file(approval_path)
        w, a = read(window), read(approval)
        require(w['deadline_epoch_ms'] - w['start_epoch_ms'] == w['max_wall_ms'], 'Inconsistent window span')
        authorization = {'startEpochMs': w['start_epoch_ms'], 'deadlineEpochMs': w['deadline_epoch_ms'],
                         'windowPath': str(window), 'windowSha256': digest(window.read_bytes()),
                         'approvalPath': str(approval), 'approvalSha256': digest(approval.read_bytes())}
        max_seconds = min(3600, w['max_wall_ms'] / 1000)
        require(a.get('definition_sha256') == digest(DEFINITION.read_bytes()), 'Approval definition mismatch')
    config = {'schema': study.SCHEMA, 'runRoot': str(run_root), 'device': device,
              'maxSeconds': max_seconds, 'cohortPath': str(cohort),
              'cohortSha256': study.COHORT, 'cohortFileSha256': study.COHORT_FILE,
              'sourceSha256': {name: digest(path.read_bytes()) for name, path in study.sources().items()},
              'fitConfigSha256': digest((FIT / 'config.json').read_bytes()),
              'fitReceiptSha256': digest((FIT / 'fit-receipt.json').read_bytes()),
              'preparedIndexSha256': digest((FIT / 'prepared-index.json').read_bytes()),
              'authorization': authorization}
    study.validate_config(config, require_window=authorization is not None)
    study.check_pins(config)
    config_path = run_root / 'config.json'
    config_bytes = payload(config)
    put(config_path, config_bytes)
    receipt_path = None
    job_path = None
    if authorization is None:
        status, stage = 'UNARMED', 'unarmed'
        recovery_status = 'NOT_RUN'
    elif recovery_receipt is None:
        status, stage = 'AWAITING_RUNTIME_RECOVERY', 'awaiting-runtime-recovery'
        recovery_status = 'NOT_RUN'
    else:
        receipt_path = exact_file(recovery_receipt)
        study.validate_recovery_receipt(str(receipt_path), recovery_sha256, config, digest(config_bytes))
        proof_job=read(receipt_path.parent/'job.json')
        require(Path(proof_job['command'][0]).resolve(strict=True)==python,
                'Study Python must match the actual process recovery environment')
        status, stage = 'READY_NOT_STARTED', 'ready'
        recovery_status = 'PASS_PROCESS_RECOVERY'
        job = {'schema':'lifeline-supervised-job-v1','run_root':str(run_root),'cwd':str(REPO),
               'command':[str(python),str(RUNNER),'--config',str(config_path),
                          '--config-sha256',digest(config_bytes),'--resume',
                          '--recovery-receipt',str(receipt_path),'--recovery-sha256',recovery_sha256],
               'identity_files':list(dict.fromkeys(str(p) for p in
                    [SUPERVISOR,REPO/'web/tools/supervise-three-player-job-v2.mjs',Path(__file__),
                     RUNNER,python,config_path,cohort,DEFINITION,receipt_path,
                     Path(authorization['windowPath']),Path(authorization['approvalPath']),
                     *study.sources().values(),FIT/'config.json',FIT/'fit-receipt.json',FIT/'prepared-index.json'])),
               'max_wall_seconds':max_seconds,'absolute_deadline_epoch_ms':authorization['deadlineEpochMs'],
               'worker_wall_seconds':max_seconds,'max_restarts':2,'max_no_progress_exits':2,
               'poll_ms':100,'stop_grace_seconds':1}
        job_path=run_root/'job.json'
        put(job_path,payload(job))
    if job_path is None:
        require(not (run_root/'job.json').exists(), 'Unready preparation contains an executable job')
    report = {'schema': 'lifeline-value-study-preparation-v1', 'status': status,
              'config_path': str(config_path), 'config_sha256': digest(config_bytes),
              'cohort_canonical_sha256': study.COHORT, 'cohort_file_sha256': study.COHORT_FILE,
              'definition_sha256': digest(DEFINITION.read_bytes()), 'arms': study.ARMS,
              'updates_per_arm': 256, 'batch_size': 16, 'job_path': str(job_path) if job_path else None,
              'supervisor_entry': str(SUPERVISOR), 'runtime_recovery_check': recovery_status,
              'recovery_receipt_path': str(receipt_path) if receipt_path else None,
              'recovery_receipt_sha256': recovery_sha256 if receipt_path else None,
              'scope': 'Preparation only; no torch, model, optimizer, search, training or process launch.'}
    put(root / ('preparation-' + stage + '.json'), payload(report))
    require('torch' not in sys.modules, 'Preparation imported torch')
    return report


def self_test():
    for bad in [str(REPO), str(REPO / 'working/tmp/../..')]:
        try:
            local_root(bad)
        except ValueError:
            pass
        else:
            raise AssertionError('Invalid output accepted')
    require(local_root(str(REPO / 'working/tmp/value-study-test')) == REPO / 'working/tmp/value-study-test', 'Local root rejected')
    require('torch' not in sys.modules, 'Self-test imported torch')
    return {'status': 'PREPARER_PURE_PATH_TESTS_PASS', 'training': False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output-root')
    parser.add_argument('--cohort')
    parser.add_argument('--python')
    parser.add_argument('--device', choices=('cpu', 'cuda'), default='cuda')
    parser.add_argument('--window')
    parser.add_argument('--approval')
    parser.add_argument('--recovery-receipt')
    parser.add_argument('--recovery-sha256')
    parser.add_argument('--self-test', action='store_true')
    args = parser.parse_args()
    if args.self_test:
        print(json.dumps(self_test()))
    else:
        require(args.output_root and args.cohort and args.python, 'Need --output-root, --cohort and --python')
        result = prepare(args.output_root, args.cohort, args.python, args.device, args.window, args.approval,
                         args.recovery_receipt, args.recovery_sha256)
        print(json.dumps(result, ensure_ascii=False))


if __name__ == '__main__':
    main()
