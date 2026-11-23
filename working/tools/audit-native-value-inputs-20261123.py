"""Read-only stdlib audit of frozen G2 value observations; no model execution."""
import hashlib
import json
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FIT = ROOT / 'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000/generalization-loop-v4-recovery/g002/fit'
INDEX_HASH = '2fb4ca6105b7cb71a9d0de6639a1dbf0f40be67b13b88d6802c907848119941a'
MANIFEST_HASH = '59615d9c318322d54856a41c15983bf4cd59977197aee1ec397e01c3a61b6104'
COHORT_FILE_HASH = '65a480402df6f95537ed3bc5408ddb916742561c71c822c90f33702533967df7'
COHORT_HASH = '36cb10020186c8b71330a6d6bdeae9806c49f10233a80235c36ddb120651af01'
COHORT = ROOT / 'working/task/high-level-ai-20261117/VALUE-STUDY-COHORT-v1-20261123.json'


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def checked_json(path, expected):
    raw = Path(path).read_bytes()
    if digest(raw) != expected:
        raise ValueError('Input hash mismatch: ' + str(path))
    return json.loads(raw)


def child(root, relative):
    root = Path(root).resolve(strict=True)
    path = (root / relative).resolve(strict=True)
    if root not in path.parents:
        raise ValueError('Prepared path escaped fit root')
    return path


def key(row):
    obs = row['observation']
    # Only these two objects enter the value network. JSON canonicalization is
    # exact as serialized, not a floating-point or graph-isomorphism analysis.
    return json.dumps([obs['nodes'], obs['relations']], sort_keys=True,
                      ensure_ascii=False, separators=(',', ':'), allow_nan=False)


def audit(groups):
    count = sum(map(len, groups.values()))
    conflicts = [v for v in groups.values() if len({r['value_target'] for r in v}) > 1]
    error = sum(sum((r['value_target'] - sum(x['value_target'] for x in rows) / len(rows)) ** 2
                    for r in rows) for rows in groups.values())
    return {'value_rows': count, 'unique_exact_value_inputs': len(groups),
            'duplicate_rows': count - len(groups), 'conflicting_input_groups': len(conflicts),
            'rows_in_conflicting_groups': sum(map(len, conflicts)),
            'input_groups_with_different_legal_masks': sum(
                len({tuple(r['legal_mask']) for r in rows}) > 1 for rows in groups.values()),
            'empirical_mse_lower_bound': error / count if count else None}


def main():
    index = checked_json(FIT / 'prepared-index.json', INDEX_HASH)
    config = json.loads((FIT / 'config.json').read_text(encoding='utf-8'))
    manifest = checked_json(config['manifestPath'], MANIFEST_HASH)
    if index['manifest_sha256'] != MANIFEST_HASH or len(index['records']) != len(manifest['records']):
        raise ValueError('Index/manifest identity mismatch')
    groups = {'train': defaultdict(list), 'validation': defaultdict(list)}
    by_ref = {}
    for expected, record in zip(manifest['records'], index['records']):
        if any(record.get(k) != expected.get(k) for k in ('id', 'split', 'kind', 'game_group', 'opening_group')):
            raise ValueError('Record metadata mismatch')
        data = checked_json(child(FIT, record['path']), record['sha256'])
        if data['id'] != record['id'] or data['identity'] != index['identity']:
            raise ValueError('Prepared record identity mismatch')
        for row in data['units']:
            if row['value_mask']:
                if row['value_target'] not in (-1, 0, 1):
                    raise ValueError('Unexpected target')
                groups[record['split']][key(row)].append(row)
                ref = (record['split'], record['id'], row['decision_index'])
                if ref in by_ref:
                    raise ValueError('Duplicate prepared row identity')
                by_ref[ref] = row
    shared = set(groups['train']) & set(groups['validation'])
    cross_conflict = sum(len({r['value_target'] for r in groups['train'][k] + groups['validation'][k]}) > 1 for k in shared)
    plan = checked_json(COHORT, COHORT_FILE_HASH)
    canonical = json.dumps(plan, sort_keys=True, separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode('utf-8')
    if digest(canonical) != COHORT_HASH:
        raise ValueError('Cohort canonical hash mismatch')
    tiny = {'train': defaultdict(list), 'validation': defaultdict(list)}
    for split in tiny:
        refs = plan['splits'][split]['references']
        if len(refs) != 32:
            raise ValueError('Unexpected tiny cohort size')
        seen = set()
        for ref in refs:
            identity = (split, ref['record_id'], ref['decision_index'])
            if identity in seen or identity not in by_ref:
                raise ValueError('Invalid tiny cohort reference')
            seen.add(identity)
            row = by_ref[identity]
            if any(row[k] != ref[k] for k in ('actor', 'value_target', 'source_state_sha256')):
                raise ValueError('Tiny cohort reference mismatch')
            tiny[split][key(row)].append(row)
    result = {'schema': 'lifeline-value-input-alias-audit-v1', 'manifest_sha256': MANIFEST_HASH,
              'prepared_index_sha256': INDEX_HASH, 'prepared_records': len(index['records']),
              'splits': {name: audit(values) for name, values in groups.items()},
              'cross_split_exact_input_groups': len(shared),
              'cross_split_groups_with_conflicting_targets': cross_conflict,
              'tiny_cohort_sha256': COHORT_HASH,
              'tiny_splits': {name: audit(values) for name, values in tiny.items()},
              'tiny_cross_split_exact_input_groups': len(set(tiny['train']) & set(tiny['validation'])),
              'scope': 'All value-masked rows, including explicitly shared genesis; no model, search or optimization.'}
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == '__main__':
    main()
