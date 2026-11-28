"""Local isolated checks for site-binding helpers; never run Linux main()."""
import argparse
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--mini', type=Path, required=True)
    parser.add_argument('--node', type=Path, required=True)
    parser.add_argument('--python', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    here = Path(__file__).resolve().parent
    spec = importlib.util.spec_from_file_location('binding', here / 'bind-collector-site.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert module.selected_environment(b'JWT_SECRET=never-retain\0LIFELINE_NODE=/node\0PASSWORD=never-retain\0PATH=/bin\0LIFELINE_CONTRIBUTIONS_DIR=/data\0LIFELINE_NODE_EXTRA=no\0') == {
        'LIFELINE_NODE': '/node', 'PATH': '/bin', 'LIFELINE_CONTRIBUTIONS_DIR': '/data'}
    with tempfile.TemporaryDirectory(prefix='lifeline-site-binding-test-') as directory:
        target = Path(directory)
        module.write_new_or_archive(target, 'site.json', {'value': 1}, 'first')
        module.write_new_or_archive(target, 'site.json', {'value': 2}, 'second')
        assert json.loads((target / 'site.json').read_text()) == {'value': 2}
        assert json.loads((target / 'site.json.superseded-second').read_text()) == {'value': 1}
    package = args.mini / 'local_artifacts/wechat-contribution-deploy-20261023-0121-02'
    before = {name: module.sha(package / name) for name in module.PINS}
    assert before == module.PINS
    result = subprocess.run([str(args.python), '-B', '-c', module.PREFLIGHT,
        str(package / 'service/web/backend'), str(args.node), str(package / 'synthetic-fixtures.json')],
        capture_output=True, encoding='utf-8', timeout=90)
    assert result.returncode == 0, result.stderr[-1500:]
    synthetic = json.loads(result.stdout)
    assert synthetic['fixtures'] == 6 and synthetic['inboxRows'] == [1, 5]
    assert before == {name: module.sha(package / name) for name in module.PINS}
    report = {'status': 'PASS_LOCAL_BINDING_HELPERS_AND_ISOLATED_PREFLIGHT',
              'environmentWhitelist': True, 'priorBindingPreserved': True,
              'actualIsolatedCollector': synthetic, 'packageUnchanged': True,
              'liveLinuxUnitChecks': 'NOT-RUN', 'productionModified': False,
              'toolHashes': {p.name: module.sha(p) for p in here.iterdir() if p.is_file()}}
    args.output.write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'status': report['status'], 'synthetic': synthetic, 'liveLinuxUnitChecks': 'NOT-RUN'}))


if __name__ == '__main__':
    main()
