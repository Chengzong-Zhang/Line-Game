"""Prepare current-baseline service overlays and complete hash-bound predecessors."""
import argparse
import base64
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[2]
R4_MANIFEST = 'd756e423ec1ada529b36bd146213f6d6d84253d99b1669e3a2ab210e63abdfaa'
COLLECTOR_MANIFEST = '8afb8f4a89073002b69c65e2844232f3c1a7d70f9dea1b3e94e983ba7f222d4f'
TOOLCHAIN = ['wechat/tools/activate_profile_service_live.py',
    'wechat/tools/activate_service_schema6_r6_release.py',
    'wechat/tools/activate_player_feedback_service_release.py',
    'wechat/tools/player_feedback_rollback_scan.py',
    'web/tools/activate_collector_unified_release.py', 'web/tools/activate_collector_no_copy_release.py',
    'web/tools/atomic_frontend_release.py', 'web/tools/activate_legacy_release.py',
    'web/tools/activate_legacy_unified_release.py', 'web/tools/activate_legacy_player_feedback_release.py',
    'web/tools/legacy_websocket_drain.py']


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def inventory(directory):
    result = {}
    for source in sorted(directory.rglob('*')):
        if source.is_symlink():
            raise ValueError('Linked package input')
        if source.is_file():
            result[source.relative_to(directory).as_posix()] = digest(source.read_bytes())
    return result


def write_json(path, document):
    path.write_text(json.dumps(document, ensure_ascii=False, indent=2) + '\n', encoding='utf8')


def original_model(name, expected):
    while name.startswith(('ranked-predecessor-r6/service/', 'ranked-predecessor-r4/service/')):
        name = name.split('/service/', 1)[1]
    frozen_prefix = 'web/web前端/frozen-workers/web-topology-fix-20261030-r2/'
    if name.startswith(frozen_prefix):
        name = 'web/web前端/' + name[len(frozen_prefix):]
    source = ROOT / name
    if not source.is_file() or source.is_symlink():
        raise ValueError('Missing local predecessor model ' + name)
    raw = source.read_bytes()
    if digest(raw) != expected:
        raise ValueError('Local predecessor model differs from captured identity ' + name)
    return raw


def rehydrate(captured, destination, expected_manifest):
    raw_manifest = base64.b64decode(captured['manifest'], validate=True)
    if digest(raw_manifest) != expected_manifest or captured['manifestSha256'] != expected_manifest:
        raise ValueError('Predecessor manifest identity drift')
    manifest = json.loads(raw_manifest)
    if captured['files'] != manifest['candidate'] or captured['site'] != manifest['site']:
        raise ValueError('Captured predecessor differs from its manifest')
    for name, expected in captured['files'].items():
        relative = Path(name)
        if relative.is_absolute() or '..' in relative.parts or '\\' in name or ':' in name:
            raise ValueError('Unsafe source path')
        encoded = captured['contents'].get(name)
        raw = base64.b64decode(encoded, validate=True) if encoded is not None else original_model(name, expected)
        if digest(raw) != expected:
            raise ValueError('Captured source content drift')
        target = destination / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)
    if inventory(destination) != captured['files']:
        raise ValueError('Rehydrated predecessor inventory drift')
    return manifest, raw_manifest


def prepare_collector(captured, fixtures, output, work):
    prior = work / 'collector-prior'
    previous, raw = rehydrate(captured, prior, COLLECTOR_MANIFEST)
    previous_path = work / 'collector-previous-manifest.json'
    previous_path.write_bytes(raw)
    complete = {**captured, 'supportedVersions': previous['supportedVersions'],
        'contents': {name: base64.b64encode((prior / name).read_bytes()).decode('ascii') for name in captured['files']}}
    baseline_path = work / 'collector-complete-capture.json'
    write_json(baseline_path, complete)
    spec = importlib.util.spec_from_file_location('collector_prepare', ROOT / 'web/tools/prepare_collector_no_copy_release.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.PREVIOUS_SHA256 = COLLECTOR_MANIFEST
    module.prepare(baseline_path, digest(baseline_path.read_bytes()), previous_path, output)
    manifest_path = output / 'manifest.json'
    document = json.loads(manifest_path.read_text(encoding='utf8'))
    reverse = output / 'rollback-bundle'
    shutil.copytree(output / 'service', reverse / 'baseline-runtime')
    for field, folder in [('fixtureHashes', 'fixtures'), ('orderedFixtureHashes', 'ordered-fixtures')]:
        if folder == 'ordered-fixtures':
            (reverse / folder).mkdir()
        for name, expected in previous[field].items():
            encoded = fixtures['files'][folder + '/' + name]
            content = base64.b64decode(encoded, validate=True)
            if digest(content) != expected:
                raise ValueError('Historical synthetic fixture drift')
            (reverse / folder / name).write_bytes(content)
    shutil.copyfile(output / 'collector-ordered-http-probe.py', reverse / 'collector-ordered-http-probe.py')
    reverse_document = {**document, 'baseline': document['candidate'], 'candidate': document['baseline'],
        'baselineSupportedVersions': document['supportedVersions'], 'supportedVersions': document['baselineSupportedVersions'],
        'fixtureHashes': previous['fixtureHashes'], 'orderedFixtureHashes': previous['orderedFixtureHashes'],
        'sourceHashes': previous.get('sourceHashes', {}),
        'rollbackOfManifestSha256': digest(manifest_path.read_bytes())}
    reverse_document.pop('baselineCaptureSha256', None)
    write_json(reverse / 'manifest.json', reverse_document)
    return {'manifestSha256': digest(manifest_path.read_bytes()), 'runtimeFiles': len(document['candidate']),
        'rollbackManifestSha256': digest((reverse / 'manifest.json').read_bytes()),
        'previousManifestSha256': COLLECTOR_MANIFEST, 'productionDatabaseCopied': False}


def prepare_shared(captured, output, work, release_id):
    prior = work / 'shared-prior'
    previous, raw_manifest = rehydrate(captured, prior, R4_MANIFEST)
    standalone = work / 'standalone-service'
    subprocess.run(['node', str(ROOT / 'wechat/minigame/tools/prepare-service.mjs'), '--output', str(standalone)],
        cwd=ROOT, check=True, timeout=180, capture_output=True)
    service = output / 'service'
    shutil.copytree(prior, service)
    for source in sorted((standalone / 'service').rglob('*')):
        if source.is_file():
            target = service / source.relative_to(standalone / 'service')
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
    predecessor = service / 'ranked-predecessor-r4'
    shutil.copytree(prior, predecessor / 'service')
    (predecessor / 'release-manifest.json').write_bytes(raw_manifest)
    candidate = inventory(service)
    metadata = service / 'service-manifest.json'
    if metadata.is_file():
        if candidate['service-manifest.json'] != previous['candidate'].get('service-manifest.json'):
            raise ValueError('Retained service metadata drift')
        metadata.unlink()
    for source, name in [('web/tests/wechat_unified_release_probe.py', 'probe.py'),
            ('web/tests/wechat_unified_release_probe.py', 'rollback-probe.py'),
            ('wechat/tools/schema6_synthetic_rehearsal_r6.py', 'rehearsal.py')]:
        shutil.copyfile(ROOT / source, output / name)
    document = {'schemaVersion': 1, 'kind': 'wechat-complete-runtime-release', 'releaseId': release_id,
        'baseline': previous['candidate'], 'candidate': candidate, 'site': previous['site'],
        'predecessorManifestSha256': R4_MANIFEST,
        'probeSha256': digest((output / 'probe.py').read_bytes()),
        'rollbackProbeSha256': digest((output / 'rollback-probe.py').read_bytes()),
        'rehearsalSha256': digest((output / 'rehearsal.py').read_bytes()),
        'rollbackScanSha256': digest((ROOT / 'wechat/tools/player_feedback_rollback_scan.py').read_bytes())}
    write_json(output / 'release-manifest.json', document)
    return {'manifestSha256': digest((output / 'release-manifest.json').read_bytes()),
        'runtimeFiles': len(candidate), 'previousManifestSha256': R4_MANIFEST,
        'rankedPredecessors': ['r4', 'r6'], 'productionDatabaseCopied': False}


def prepare_legacy(baseline_path, output, work):
    baseline = json.loads(baseline_path.read_text(encoding='utf-8-sig'))
    addition = 'web/tools/generate_online_roots.mjs'
    if baseline.get(addition, 'missing') is not None:
        raise ValueError('Legacy addition baseline must prove original absence')
    targets = ['web/web后端/server.py', 'web/tools/online_bot_bridge.mjs',
        'web/web后端/board_validation.py', 'web/tools/online_bot_runtime.mjs']
    existing = {name: baseline[name] for name in targets}
    if not all(isinstance(value, str) and re.fullmatch(r'[a-f0-9]{64}', value) for value in existing.values()):
        raise ValueError('Legacy existing-source baseline identity required')
    existing_path = work / 'legacy-existing-baseline.json'
    write_json(existing_path, existing)
    spec = importlib.util.spec_from_file_location('legacy_prepare', ROOT / 'web/tools/prepare_legacy_unified_release.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.prepare(existing_path, output)
    raw = (ROOT / addition).read_bytes()
    target = output / addition
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(raw)
    path = output / 'manifest.json'
    document = json.loads(path.read_text(encoding='utf8'))
    document['additions'] = {addition: {'beforeSha256': None, 'sha256': digest(raw)}}
    write_json(path, document)
    return {'manifestSha256': digest(path.read_bytes()), 'existingFiles': len(targets), 'addedFiles': 1,
        'baselineSha256': digest(baseline_path.read_bytes()), 'databaseRestored': False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--capture', type=Path, required=True)
    parser.add_argument('--rollback-fixtures', type=Path, required=True)
    parser.add_argument('--legacy-baseline', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--shared-release-id', required=True)
    args = parser.parse_args()
    if not re.fullmatch(r'wechat-service-all-[0-9]{8}-r[1-9][0-9]*', args.shared_release_id):
        raise ValueError('Invalid shared service release identity')
    captured = json.loads(args.capture.read_text(encoding='utf-8-sig'))
    fixtures = json.loads(args.rollback_fixtures.read_text(encoding='utf-8-sig'))
    if captured.get('status') != 'READ_ONLY_VERIFIED_SOURCE_CAPTURE' or fixtures['manifestSha256'] != COLLECTOR_MANIFEST:
        raise ValueError('Verified capture contract required')
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=False)
    work = output / 'preparation-inputs'
    work.mkdir()
    collector = prepare_collector(captured['releases']['collector'], fixtures, output / 'collector', work)
    shared = prepare_shared(captured['releases']['shared'], output / 'shared', work, args.shared_release_id)
    legacy = prepare_legacy(args.legacy_baseline, output / 'legacy', work)
    tools = output / 'tools'
    tools.mkdir()
    for name in TOOLCHAIN:
        shutil.copyfile(ROOT / name, tools / Path(name).name)
    receipt = {'status': 'PREPARED_LOCAL_ONLY', 'commit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True, encoding='utf8').strip(),
        'workspaceDirty': bool(subprocess.check_output(['git', 'status', '--porcelain'], cwd=ROOT, text=True, encoding='utf8').strip()),
        'captureSha256': digest(args.capture.read_bytes()), 'collector': collector, 'shared': shared, 'legacy': legacy,
        'toolchainSha256': inventory(tools), 'sharedReleaseId': args.shared_release_id}
    write_json(output / 'preparation.json', receipt)
    print(json.dumps(receipt))


if __name__ == '__main__':
    main()
