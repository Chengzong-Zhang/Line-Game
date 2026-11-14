"""Freeze the v6 service dependency delta against a captured production baseline."""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('geometric_activation', ROOT / 'web/tools/activate_geometric_service_release.py')
activation = importlib.util.module_from_spec(spec)
spec.loader.exec_module(activation)


def inventory(directory):
    return activation.base.tree(directory)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write_json(path, document):
    path.write_text(json.dumps(document, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def tree_sha256(files):
    result = hashlib.sha256()
    for name, value in sorted(files.items()):
        label = name.encode('utf-8')
        result.update(len(label).to_bytes(8, 'big'))
        result.update(label)
        result.update(bytes.fromhex(value))
    return result.hexdigest()


def prepare(previous_bundle, capture_path, output):
    capture = json.loads(capture_path.read_text(encoding='utf-8'))
    previous_shared = previous_bundle / 'shared/release-manifest.json'
    previous_collector = previous_bundle / 'collector/manifest.json'
    assert digest(previous_shared) == activation.SHARED_PREDECESSOR
    assert digest(previous_collector) == activation.COLLECTOR_PREDECESSOR
    old_shared = json.loads(previous_shared.read_bytes())
    old_collector = json.loads(previous_collector.read_bytes())
    for role, document, live in [
        ('shared', old_shared, '.deploy-artifacts/wechat-service-20261021/release'),
        ('collector', old_collector, '.deploy-artifacts/collector-v2-current-sync-20261023-r2/service'),
    ]:
        actual = inventory(previous_bundle / role / 'service')
        assert actual == document['candidate'], 'Previous bundle runtime drift'
        assert actual == capture['backendFiles'][live]['files'], 'Captured production runtime drift'
        assert tree_sha256(actual) == capture['backendFiles'][live]['treeSha256'], 'Captured production tree digest drift'
    output.mkdir(parents=True, exist_ok=False)
    standalone = output / 'standalone-input'
    subprocess.run(['node', str(ROOT / 'wechat/minigame/tools/prepare-service.mjs'), '--output', str(standalone)],
        cwd=ROOT, check=True, timeout=180, capture_output=True)
    shared = output / 'shared'
    shared.mkdir()
    shutil.copytree(previous_bundle / 'shared/service', shared / 'service')
    for source in sorted((standalone / 'service').rglob('*')):
        if source.is_file():
            target = shared / 'service' / source.relative_to(standalone / 'service')
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
    nested = shared / 'service' / activation.FEEDBACK_PREFIX
    nested.mkdir()
    shutil.copytree(previous_bundle / 'shared/service', nested / 'service')
    shutil.copyfile(previous_shared, nested / 'release-manifest.json')
    shutil.copyfile(previous_shared, shared / 'predecessor-release-manifest.json')
    for name in ['probe.py', 'rollback-probe.py', 'rehearsal.py']:
        shutil.copyfile(previous_bundle / 'shared' / name, shared / name)
    shared_document = {
        **old_shared,
        'releaseId': 'wechat-service-all-20261114-r1',
        'baseline': old_shared['candidate'],
        'candidate': inventory(shared / 'service'),
        'predecessorManifestSha256': activation.SHARED_PREDECESSOR,
        'rollbackScanSha256': digest(ROOT / 'web/tools/geometric_service_rollback_scan.py'),
    }
    write_json(shared / 'release-manifest.json', shared_document)
    activation.load_shared_manifest(shared / 'release-manifest.json', digest(shared / 'release-manifest.json'))

    collector = output / 'collector'
    collector.mkdir()
    shutil.copytree(previous_bundle / 'collector/service', collector / 'service')
    shutil.copytree(previous_bundle / 'collector/service', collector / 'baseline-runtime')
    for name in sorted(activation.COLLECTOR_CHANGED):
        shutil.copyfile(ROOT / name, collector / 'service' / name)
    for name in ['collector-probe.py', 'collector-ordered-http-probe.py']:
        shutil.copyfile(previous_bundle / 'collector' / name, collector / name)
    shutil.copytree(previous_bundle / 'collector/fixtures', collector / 'fixtures')
    (collector / 'ordered-fixtures').mkdir()
    generated = subprocess.check_output(['node', str(ROOT / 'web/tools/create-ordered-contribution-fixtures.mjs')], cwd=ROOT, timeout=60)
    for name, payload in json.loads(generated).items():
        write_json(collector / 'ordered-fixtures' / (name + '.json'), payload)
    shutil.copyfile(previous_collector, collector / 'predecessor-release-manifest.json')
    collector_document = {
        **old_collector,
        'baseline': old_collector['candidate'],
        'candidate': inventory(collector / 'service'),
        'previousReleaseManifestSha256': activation.COLLECTOR_PREDECESSOR,
        'orderedFixtureHashes': inventory(collector / 'ordered-fixtures'),
        'sourceHashes': {name: digest(ROOT / name) for name in sorted(activation.COLLECTOR_CHANGED)},
        'baselineCaptureSha256': digest(capture_path),
    }
    write_json(collector / 'manifest.json', collector_document)
    activation.check_collector_manifest(collector / 'manifest.json')
    reverse = collector / 'rollback-bundle'
    reverse.mkdir()
    shutil.copytree(collector / 'baseline-runtime', reverse / 'service')
    shutil.copytree(collector / 'service', reverse / 'baseline-runtime')
    for name in ['collector-probe.py', 'collector-ordered-http-probe.py']:
        shutil.copyfile(collector / name, reverse / name)
    shutil.copytree(previous_bundle / 'collector/fixtures', reverse / 'fixtures')
    shutil.copytree(previous_bundle / 'collector/ordered-fixtures', reverse / 'ordered-fixtures')
    shutil.copyfile(previous_collector, reverse / 'predecessor-release-manifest.json')
    shutil.copyfile(collector / 'manifest.json', reverse / 'forward-release-manifest.json')
    reverse_document = {
        **collector_document,
        'baseline': collector_document['candidate'],
        'candidate': collector_document['baseline'],
        'orderedFixtureHashes': inventory(reverse / 'ordered-fixtures'),
        'rollbackOfManifestSha256': digest(collector / 'manifest.json'),
    }
    write_json(reverse / 'manifest.json', reverse_document)
    activation.check_collector_manifest(reverse / 'manifest.json')
    tools = output / 'tools'
    tools.mkdir()
    for name in [
        'wechat/tools/activate_profile_service_live.py',
        'wechat/tools/activate_service_schema6_r6_release.py',
        'wechat/tools/activate_player_feedback_service_release.py',
        'wechat/tools/player_feedback_rollback_scan.py',
        'web/tools/activate_collector_unified_release.py',
        'web/tools/activate_collector_no_copy_release.py',
        'web/tools/activate_geometric_service_release.py',
        'web/tools/geometric_service_rollback_scan.py',
    ]:
        shutil.copyfile(ROOT / name, tools / Path(name).name)
    result = {
        'status': 'PREPARED_EXACT_BASELINE_V6_SERVICE_DELTA',
        'sourceCommit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip(),
        'sourceChanges': subprocess.check_output(['git', 'status', '--porcelain'], cwd=ROOT, text=True, encoding='utf-8').splitlines(),
        'baselineCaptureSha256': digest(capture_path),
        'sharedManifestSha256': digest(shared / 'release-manifest.json'),
        'collectorManifestSha256': digest(collector / 'manifest.json'),
        'collectorRollbackManifestSha256': digest(reverse / 'manifest.json'),
        'sharedPreviousManifestSha256': activation.SHARED_PREDECESSOR,
        'collectorPreviousManifestSha256': activation.COLLECTOR_PREDECESSOR,
        'sharedChanged': sorted(activation.check_delta(shared_document['baseline'], shared_document['candidate'], activation.SHARED_CHANGED)),
        'sharedAddedFiles': len(shared_document['candidate']) - len(shared_document['baseline']),
        'collectorChanged': sorted(activation.check_delta(collector_document['baseline'], collector_document['candidate'], activation.COLLECTOR_CHANGED)),
        'tools': inventory(tools),
        'productionDatabaseCopied': False,
    }
    write_json(output / 'preparation.json', result)
    archive = output / 'services.zip'
    with zipfile.ZipFile(archive, 'x', compression=zipfile.ZIP_DEFLATED) as bundle:
        for directory in [shared, collector, tools]:
            for source in sorted(directory.rglob('*')):
                if source.is_file():
                    bundle.write(source, source.relative_to(output).as_posix())
        bundle.write(output / 'preparation.json', 'preparation.json')
    result.update(archiveSha256=digest(archive), archiveBytes=archive.stat().st_size)
    write_json(output / 'archive-receipt.json', result)
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--previous-bundle', type=Path, required=True)
    parser.add_argument('--capture', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    arguments = parser.parse_args()
    print(json.dumps(prepare(arguments.previous_bundle.resolve(), arguments.capture.resolve(), arguments.output.resolve())))
