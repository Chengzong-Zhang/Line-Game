"""Create a distinct successor release without overwriting the cancelled one."""
from pathlib import Path

HERE = Path(__file__).resolve().parent
OLD = HERE / 'release'
NEW = HERE / 'release-r2'


def main():
    NEW.mkdir(exist_ok=True)
    outputs = {}
    for name in ('remote-release.py', 'prepare-transport.py', 'verify-orchestration.py', 'verify-public.py'):
        source = (OLD / name).read_text(encoding='utf-8')
        source = source.replace('web-current-sync-20261023', 'web-current-sync-20261023-r2')
        source = source.replace('collector-v2-20261023-0121-02', 'collector-v2-current-sync-20261023-r2')
        source = source.replace('ALREADY_ACTIVATED_EXACT_0121_PACKAGE', 'ALREADY_ACTIVATED_EXACT_CURRENT_SYNC_R2_PACKAGE')
        source = source.replace('current-sync-20261023/frontend', 'current-sync-20261023/frontend-r2')
        source = source.replace('current-sync-20261023/transport', 'current-sync-20261023/transport-r2')
        source = source.replace('current-sync-20261023/release\'', 'current-sync-20261023/release-r2\'')
        source = source.replace("EVIDENCE.parent / 'frontend/release-readiness.json'", "EVIDENCE.parent / 'frontend-r2/release-readiness.json'")
        source = source.replace('LIFELINE - current sync server login', 'LIFELINE - current sync r2 server login')
        if name == 'prepare-transport.py':
            source = source.replace("assert checks['checks_passed'] == 23 and len(checks['checks']) == 23",
                "assert checks['checks_passed'] >= 23 and len(checks['checks']) == checks['checks_passed']")
            start = source.index('    assert collector_expected == {')
            end = source.index('\n    encoded = ', start)
            source = source[:start] + """    descriptor = json.loads((EVIDENCE / 'backend/collector-package.json').read_text(encoding='utf-8'))
    assert Path(descriptor['localPackageDirectory']).resolve() == COLLECTOR.resolve()
    assert descriptor['remoteRoot'] == '/home/ubuntu/line-game/.deploy-artifacts/collector-v2-current-sync-20261023-r2'
    assert collector_expected == {name: descriptor['artifactHashes'][name] for name in collector_files}
""".rstrip() + source[end:]
            source = source.replace("MINI / 'local_artifacts/wechat-contribution-deploy-20261023-0121-02'",
                "MINI / 'local_artifacts/collector-v2-current-sync-20261023-r2'")
        compile(source, name, 'exec')
        outputs[name] = source
    assert not any((NEW / name).exists() for name in outputs), 'Successor scripts already exist'
    for name, source in outputs.items():
        with (NEW / name).open('x', encoding='utf-8', newline='\n') as handle:
            handle.write(source)
    print('PREPARED_R2_RELEASE_SCRIPTS_NOT_UPLOADED')


if __name__ == '__main__':
    main()
