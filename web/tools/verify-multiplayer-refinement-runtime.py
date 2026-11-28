"""Bind Python/JS parity to unchanged runtime sources before and after verification."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
from neural_posttraining_core import ROOT, file_hash


def main():
    p = argparse.ArgumentParser()
    for name in ('run-root','data-root','parent-output','parent-verification'):
        p.add_argument('--'+name,type=Path,required=True)
    args = p.parse_args()
    run = args.run_root.resolve()
    assert not (run / 'numerical-verification.json').exists(), 'Do not overwrite frozen numerical evidence'
    paths = ['web/web前端/GameEngine.js','web/web前端/AIEngine.js','web/web前端/AIStateProtocol.js',
             'web/web前端/MultiplayerModel.js','web/web前端/MultiplayerSearch.js',
             'web/web前端/tests/verify-multiplayer-model-parity.mjs',
             'web/tools/verify-multiplayer-training.py','web/tools/train-multiplayer-refine.py']
    before = {path:file_hash(ROOT / path) for path in paths}
    command = [sys.executable,'-B',str(ROOT / 'web/tools/train-multiplayer-refine.py'),'--verify',
               '--parent-output',str(args.parent_output.resolve()),'--parent-verification',str(args.parent_verification.resolve()),
               '--run-root',str(run),'--data-root',str(args.data_root.resolve()),'--output-dir',str(run / 'output')]
    with (run / 'numerical-verification.stdout.log').open('w',encoding='utf-8') as stdout, (run / 'numerical-verification.stderr.log').open('w',encoding='utf-8') as stderr:
        result = subprocess.run(command,cwd=ROOT,stdout=stdout,stderr=stderr,timeout=300)
    after = {path:file_hash(ROOT / path) for path in paths}
    assert result.returncode == 0, (run / 'numerical-verification.stderr.log').read_text(encoding='utf-8')
    assert before == after, 'Runtime changed during numerical verification'
    report = {'status':'PASS_MULTIPLAYER_RUNTIME_BOUND_NUMERICS','sourceHashes':before,'sourcesUnchangedDuringVerification':True,
              'numericalReportSha256':file_hash(run / 'numerical-verification.json'),
              'javascriptParitySha256':file_hash(run / 'javascript-parity-report.json'),'exitCode':result.returncode,
              'command':subprocess.list2cmdline(command),'wrapperSha256':file_hash(Path(__file__))}
    (run / 'numerical-runtime-sources.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(report))


if __name__ == '__main__':
    main()
