"""Reconstruct a new isolated service stage using hash-verified published assets."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import stat
import zipfile

OLD_STAGE = Path('/home/ubuntu/line-game/.deploy-artifacts/player-feedback-release-20261113-r1/services')
NEW_STAGE = Path('/home/ubuntu/line-game/.deploy-artifacts/geometric-space-release-20261114-r1/services')
ROOTS = ('shared', 'collector', 'tools')


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def safe_name(name):
    path = PurePosixPath(name)
    if (not name or path.is_absolute() or '\\' in name or ':' in name
        or path.as_posix() != name or any(part in ('', '.', '..') for part in path.parts)):
        raise ValueError('Unsafe stage member')
    if name != 'preparation.json' and (path.parts[0] not in ROOTS or len(path.parts) < 2):
        raise ValueError('Member outside service stage')
    return name


def ordinary_file(path, root):
    if not path.resolve().is_relative_to(root.resolve()):
        raise ValueError('Source outside reviewed old stage')
    for ancestor in (path, *path.parents):
        if ancestor.is_symlink():
            raise ValueError('Linked source refused')
        if ancestor == root:
            break
    info = path.stat()
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        raise ValueError('Ordinary single-link source required')


def build(previous, candidate, output):
    sources = {}
    for role in ROOTS:
        for file in sorted((previous / role).rglob('*')):
            if file.is_file():
                raw = file.read_bytes()
                sources.setdefault(sha(raw), file.relative_to(previous).as_posix())
    files, payload = {}, {}
    paths = [candidate / 'preparation.json']
    for role in ROOTS:
        paths.extend(file for file in sorted((candidate / role).rglob('*')) if file.is_file())
    for file in paths:
        name = safe_name(file.relative_to(candidate).as_posix())
        raw = file.read_bytes()
        digest = sha(raw)
        source = sources.get(digest)
        files[name] = {'sha256': digest, 'bytes': len(raw), 'source': source}
        if source is None:
            payload[digest] = raw
    manifest = {'kind': 'geometric-service-isolated-stage-v1', 'oldStage': OLD_STAGE.as_posix(),
        'newStage': NEW_STAGE.as_posix(), 'files': files}
    with zipfile.ZipFile(output, 'x', compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr('release-stage.json', json.dumps(manifest, ensure_ascii=False, indent=2).encode('utf-8'))
        for digest, raw in payload.items():
            archive.writestr('payload/' + digest, raw)
    result = {'status': 'FROZEN_HASH_BOUND_SERVICE_STAGE', 'archiveSha256': sha(output.read_bytes()),
        'archiveBytes': output.stat().st_size, 'files': len(files), 'uniqueNewPayloads': len(payload),
        'reusedFiles': sum(item['source'] is not None for item in files.values())}
    print(json.dumps(result))


def apply(archive_path, expected):
    if sha(archive_path.read_bytes()) != expected:
        raise ValueError('Stage archive hash mismatch')
    with zipfile.ZipFile(archive_path) as archive:
        document = json.loads(archive.read('release-stage.json'))
        if (document['kind'] != 'geometric-service-isolated-stage-v1'
            or document['oldStage'] != str(OLD_STAGE) or document['newStage'] != str(NEW_STAGE)):
            raise ValueError('Stage identity mismatch')
        files = document['files']
        payload = {'payload/' + item['sha256'] for item in files.values() if item['source'] is None}
        if len(archive.namelist()) != len(set(archive.namelist())) or set(archive.namelist()) != payload | {'release-stage.json'}:
            raise ValueError('Stage archive inventory mismatch')
        if NEW_STAGE.parent.resolve() != NEW_STAGE.parent or NEW_STAGE.exists():
            raise ValueError('New ordinary stage required')
        NEW_STAGE.mkdir()
        for name, item in files.items():
            safe_name(name)
            if item['source'] is None:
                raw = archive.read('payload/' + item['sha256'])
            else:
                source = OLD_STAGE / safe_name(item['source'])
                ordinary_file(source, OLD_STAGE)
                raw = source.read_bytes()
            if len(raw) != item['bytes'] or sha(raw) != item['sha256']:
                raise ValueError('Stage source content drift')
            destination = NEW_STAGE / name
            destination.parent.mkdir(parents=True, exist_ok=True)
            with destination.open('xb') as handle:
                handle.write(raw)
    result = {'status': 'RECONSTRUCTED_ISOLATED_SERVICE_STAGE', 'stage': str(NEW_STAGE),
        'files': len(files), 'archiveSha256': expected, 'liveChanged': False}
    (NEW_STAGE.parent / 'stage-receipt.json').write_text(json.dumps(result, indent=2) + '\n')
    print(json.dumps(result))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['build', 'apply'])
    parser.add_argument('--archive', type=Path, required=True)
    parser.add_argument('--sha256')
    parser.add_argument('--previous', type=Path)
    parser.add_argument('--candidate', type=Path)
    args = parser.parse_args()
    if args.command == 'build':
        build(args.previous, args.candidate, args.archive)
    else:
        apply(args.archive, args.sha256)
