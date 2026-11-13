"""Verify prepared service files, reverse overlay and both exact ranked runtimes."""
import argparse
import importlib.util
import json
from pathlib import Path
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('feedback_activation', ROOT / 'wechat/tools/activate_player_feedback_service_release.py')
activation = importlib.util.module_from_spec(spec)
spec.loader.exec_module(activation)
base, require = activation.base, activation.require


def collector_bundle(directory, expected):
    path = directory / 'manifest.json'
    raw = path.read_bytes()
    require(base.sha(raw) == expected, 'COLLECTOR_MANIFEST_HASH')
    document = json.loads(raw)
    module = activation.load_module('activate_collector_no_copy_release.py', 'web/tools')
    module.PREVIOUS_SHA = activation.COLLECTOR_MANIFEST
    module.check_contract(document)
    require(base.tree(directory / 'service') == document['candidate'], 'COLLECTOR_CANDIDATE_DRIFT')
    require(base.tree(directory / 'baseline-runtime') == document['baseline'], 'COLLECTOR_BASELINE_DRIFT')
    for name, field in [('collector-probe.py', 'probeSha256'), ('collector-ordered-http-probe.py', 'orderedProbeSha256')]:
        require(base.sha((directory / name).read_bytes()) == document[field], 'COLLECTOR_PROBE_DRIFT')
    for folder, field in [('fixtures', 'fixtureHashes'), ('ordered-fixtures', 'orderedFixtureHashes')]:
        require(base.tree(directory / folder) == document[field], 'COLLECTOR_FIXTURE_DRIFT')
    return document


def fingerprint(service, node):
    entry = (service / 'wechat/minigame/tools/ranked-ai.mjs').resolve()
    script = 'import {runtimeFingerprint} from ' + json.dumps(entry.as_uri()) + ';console.log(await runtimeFingerprint());'
    return subprocess.check_output([node, '--input-type=module', '-e', script], cwd=service, text=True, timeout=45).strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--bundle', type=Path, required=True)
    parser.add_argument('--shared-sha256', required=True)
    parser.add_argument('--collector-sha256', required=True)
    parser.add_argument('--legacy-sha256')
    parser.add_argument('--node', default='node')
    parser.add_argument('--archive', action='store_true')
    args = parser.parse_args()
    directory = args.bundle.resolve(strict=True)
    shared = activation.load_manifest(directory / 'shared/release-manifest.json', args.shared_sha256)
    payload = {name: value for name, value in shared['candidate'].items() if name != 'service-manifest.json'}
    require(base.tree(directory / 'shared/service') == payload, 'SHARED_CANDIDATE_DRIFT')
    for filename, field in [('probe.py', 'probeSha256'), ('rollback-probe.py', 'rollbackProbeSha256'), ('rehearsal.py', 'rehearsalSha256')]:
        require(base.sha((directory / 'shared' / filename).read_bytes()) == shared[field], 'SHARED_PROBE_DRIFT')
    forward = collector_bundle(directory / 'collector', args.collector_sha256)
    reverse_path = directory / 'collector/rollback-bundle/manifest.json'
    reverse = collector_bundle(reverse_path.parent, base.sha(reverse_path.read_bytes()))
    require(reverse['rollbackOfManifestSha256'] == args.collector_sha256
        and reverse['baseline'] == forward['candidate'] and reverse['candidate'] == forward['baseline'], 'COLLECTOR_REVERSE_PLAN_DRIFT')
    r4 = fingerprint(directory / 'shared/service/ranked-predecessor-r4/service', args.node)
    r6 = fingerprint(directory / 'shared/service/ranked-predecessor-r6/service', args.node)
    require(r4 == activation.rollback_scan.R4_RUNTIME and r6 == activation.rollback_scan.R6_RUNTIME, 'RANKED_RUNTIME_FINGERPRINT_DRIFT')
    result = {'status': 'PASS_LOCAL_SERVICE_PREPARATION', 'sharedManifestSha256': args.shared_sha256,
        'collectorManifestSha256': args.collector_sha256, 'collectorRollbackManifestSha256': base.sha(reverse_path.read_bytes()),
        'sharedFiles': len(shared['candidate']), 'collectorFiles': len(forward['candidate']),
        'rankedR4Fingerprint': r4, 'rankedR6Fingerprint': r6,
        'verificationScope': 'Prepared local source and synthetic fixture identity, before remote service preflight'}
    if args.legacy_sha256:
        legacy_path = directory / 'legacy/manifest.json'
        legacy_raw = legacy_path.read_bytes()
        require(base.sha(legacy_raw) == args.legacy_sha256, 'LEGACY_MANIFEST_HASH')
        legacy = json.loads(legacy_raw)
        require(len(legacy['files']) == 4 and set(legacy['additions']) == {'web/tools/generate_online_roots.mjs'}, 'LEGACY_FIVE_FILE_CONTRACT')
        for name, pins in legacy['files'].items():
            require(base.sha((directory / 'legacy' / name).read_bytes()) == pins['sha256'], 'LEGACY_PAYLOAD_DRIFT')
        for name, pins in legacy['additions'].items():
            require(pins['beforeSha256'] is None and base.sha((directory / 'legacy' / name).read_bytes()) == pins['sha256'], 'LEGACY_ADDITION_DRIFT')
        require(base.tree(directory / 'legacy/frontend') == legacy['frontendFiles'], 'LEGACY_FRONTEND_PROBE_DRIFT')
        result['legacyManifestSha256'] = args.legacy_sha256
    (directory / 'local-verification.json').write_text(json.dumps(result, indent=2) + '\n', encoding='utf8')
    if args.archive:
        preparation = json.loads((directory / 'preparation.json').read_text(encoding='utf8'))
        require(preparation['shared']['manifestSha256'] == args.shared_sha256
            and preparation['collector']['manifestSha256'] == args.collector_sha256
            and args.legacy_sha256 is not None and preparation['legacy']['manifestSha256'] == args.legacy_sha256
            and base.tree(directory / 'tools') == preparation['toolchainSha256'], 'PREPARATION_OR_TOOLCHAIN_DRIFT')
        paths = [directory / 'preparation.json', directory / 'local-verification.json']
        for name in ('collector', 'shared', 'legacy', 'tools'):
            paths.extend(source for source in sorted((directory / name).rglob('*')) if source.is_file())
        archive = directory / 'services.zip'
        with zipfile.ZipFile(archive, 'x', compression=zipfile.ZIP_DEFLATED) as zipped:
            for source in paths:
                require(not source.is_symlink(), 'LINKED_ARCHIVE_SOURCE')
                zipped.write(source, source.relative_to(directory).as_posix())
        result.update(archiveSha256=base.sha(archive.read_bytes()), archiveBytes=archive.stat().st_size,
            archiveFiles=len(paths))
        (directory / 'service-archive.json').write_text(json.dumps(result, indent=2) + '\n', encoding='utf8')
    print(json.dumps(result))


if __name__ == '__main__':
    main()
