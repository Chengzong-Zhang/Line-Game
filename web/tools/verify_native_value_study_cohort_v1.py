"""Bounded, standard-library-only tests for value-study cohort selection."""
import copy
import json
import tempfile
from pathlib import Path
import unittest
import native_value_study_cohort_v1 as cohort


def h(i):
    return format(i, '064x')


def fixture(count=48):
    records, index, trajectories, rows = [], [], {}, []
    for i in range(count):
        split = 'train' if i < count // 2 else 'validation'
        actor = ('BLACK', 'WHITE')[i % 2]
        z = (-1, 1)[(i // 2) % 2]
        distance = (1, 3, 4, 7, 8, 12)[(i // 4) % 6]
        state, th, rid = h(i + 1), h(i + 1000), f'r{i}'
        result = {'kind': 'natural_terminal', 'area': {actor: 10 if z == 1 else 1, ('WHITE' if actor == 'BLACK' else 'BLACK'): 1 if z == 1 else 10}}
        result['leaders'] = [a for a in cohort.ACTORS if result['area'][a] == 10]
        actions = [{} for _ in range(distance + 1)]
        actions[1] = {'before_sha256': state, 'actor': actor}
        trajectories[th] = {'actions': actions, 'result': result}
        rec = {'id': rid, 'split': split, 'game_group': rid, 'opening_group': rid, 'kind': cohort.SEARCH_KIND,
               'trajectory': {'sha256': th}, 'states': [{'decision_index': 1, 'source_state_sha256': state, 'actor': actor}]}
        records.append(rec)
        index.append({k: rec[k] for k in ('id', 'split', 'game_group', 'opening_group', 'kind')} | {'index': i, 'trajectory_sha256': th})
        rows.append({'record_id': rid, 'split': split, 'decision_index': 1, 'source_state_sha256': state, 'actor': actor,
                     'trajectory_sha256': th, 'shared_genesis': False, 'policy_mask': True, 'value_mask': True,
                     'value_target': z, 'policy_target': [.25, .75], 'legal_mask': [True, True],
                     'observation': {'nodes': [[i]], 'relations': [[]]}})
    return rows, {'manifest': {'records': records, 'source_hashes': {}, 'shared_initial_states': []},
                  'index': {'records': index, 'source_hashes': {}, 'shared_initial_states': []}, 'trajectories': trajectories}


class Tests(unittest.TestCase):
    def test_distance_boundaries(self):
        self.assertEqual([cohort._dist(x) for x in (1, 3, 4, 7, 8, None)], ['1-3', '1-3', '4-7', '4-7', '8+', 'unknown'])
        for x in (0, -1, True):
            with self.assertRaises(ValueError): cohort._dist(x)

    def test_determinism_dedup_and_deficits(self):
        rows, meta = fixture()
        first = cohort.select_cohort(rows, meta, 32, 32)
        second = cohort.select_cohort(list(reversed(rows)) + [rows[0]], meta, 32, 32)
        self.assertEqual(first, second)
        for split in ('train', 'validation'):
            out = first['splits'][split]
            self.assertEqual((out['selected'], out['deficit']), (24, 8))
            self.assertEqual(sum(x['deficit'] for x in out['strata'].values()), 8)
            self.assertEqual(len({r['source_state_sha256'] for r in out['references']}), 24)
        self.assertEqual(cohort.plan_sha256(first), cohort.plan_sha256(second))

    def test_redistribution_is_explicit_and_within_split(self):
        rows, meta = fixture()
        # Remove one train stratum entirely, leaving excess in others.
        rows = [r for r in rows if not (r['split'] == 'train' and r['actor'] == 'BLACK' and r['value_target'] == -1)]
        out = cohort.select_cohort(rows, meta, 12, 12)['splits']['train']
        self.assertEqual(out['selected'], 12)
        self.assertEqual(out['strata']['BLACK:-1']['deficit'], 3)
        self.assertEqual(out['redistributed'], 3)
        self.assertTrue(all(r['record_id'] in {row['record_id'] for row in rows if row['split'] == 'train'} for r in out['references']))

    def test_identity_label_and_policy_rejected(self):
        rows, meta = fixture()
        for key, value in [('actor', 'WHITE'), ('source_state_sha256', h(999)), ('value_target', 2), ('value_target', -rows[0]['value_target']), ('policy_target', [1, 1])]:
            bad = copy.deepcopy(rows)
            bad[0][key] = value
            with self.subTest(key=key, value=value), self.assertRaises(ValueError): cohort.select_cohort(bad, meta)
        bad_meta = copy.deepcopy(meta)
        bad_meta['trajectories'][rows[0]['trajectory_sha256']]['actions'][1]['actor'] = 'WHITE'
        with self.assertRaises(ValueError): cohort.select_cohort(rows, bad_meta)

    def test_group_and_state_leakage(self):
        rows, meta = fixture()
        for field in ('game_group', 'opening_group'):
            bad = copy.deepcopy(meta)
            for x in (bad['manifest']['records'], bad['index']['records']): x[24][field] = x[0][field]
            with self.subTest(field=field), self.assertRaises(ValueError): cohort.select_cohort(rows, bad)
        badrows, badmeta = copy.deepcopy(rows), copy.deepcopy(meta)
        badrows[24]['source_state_sha256'] = badrows[0]['source_state_sha256']
        badmeta['manifest']['records'][24]['states'][0]['source_state_sha256'] = badrows[0]['source_state_sha256']
        badmeta['trajectories'][badrows[24]['trajectory_sha256']]['actions'][1]['before_sha256'] = badrows[0]['source_state_sha256']
        with self.assertRaises(ValueError): cohort.select_cohort(badrows, badmeta)

    def test_frozen_artifact_hash_and_row_binding(self):
        rows, meta = fixture(4)
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            ds, run = root / 'dataset', root / 'run'
            ds.mkdir(); run.mkdir()
            for n, (record, item) in enumerate(zip(meta['manifest']['records'], meta['index']['records'])):
                tr = meta['trajectories'][record['trajectory']['sha256']]
                tr_bytes = cohort.canonical_bytes(tr)
                th = cohort._digest(tr_bytes)
                (ds / f'{n}.json').write_bytes(tr_bytes)
                record['trajectory'] = {'path': f'{n}.json', 'sha256': th}
                item['trajectory_sha256'] = th
                rows[n]['trajectory_sha256'] = th
                unit = {k: v for k, v in rows[n].items() if k not in ('split', 'record_id', 'shared_genesis')}
                prepared = {'id': record['id'], 'identity': 'identity', 'units': [unit]}
                raw = cohort.canonical_bytes(prepared)
                (run / f'{n}.json').write_bytes(raw)
                item.update(path=f'{n}.json', sha256=cohort._digest(raw))
            meta['index']['identity'] = 'identity'
            manifest = cohort.canonical_bytes(meta['manifest'])
            mh = cohort._digest(manifest)
            (ds / 'manifest.json').write_bytes(manifest)
            meta['index']['manifest_sha256'] = mh
            index = cohort.canonical_bytes(meta['index'])
            ih = cohort._digest(index)
            (run / 'index.json').write_bytes(index)
            args = (rows, ds, run, ds / 'manifest.json', run / 'index.json', mh, ih)
            cohort.build_plan_from_frozen_g2(*args)
            bad_rows = copy.deepcopy(rows); bad_rows[0]['policy_target'] = [.5, .5]
            with self.assertRaises(ValueError): cohort.build_plan_from_frozen_g2(bad_rows, *args[1:])
            (run / '0.json').write_bytes(b'{}')
            with self.assertRaises(ValueError): cohort.build_plan_from_frozen_g2(*args)

    def test_identical_value_inputs_are_audited(self):
        rows, meta = fixture()
        rows[1]['observation'] = copy.deepcopy(rows[0]['observation'])
        rows[24]['observation'] = copy.deepcopy(rows[0]['observation'])
        out = cohort.select_cohort(rows, meta)['splits']['train']
        self.assertEqual(out['value_input_audit']['duplicate_rows_removed'], 1)
        self.assertEqual(out['value_input_audit']['cross_split_input_groups_before_dedup'], 1)
        self.assertEqual(out['value_input_audit']['selected_duplicate_rows'], 0)
        self.assertEqual(out['value_input_audit']['selected_empirical_mse_lower_bound'], 0)

    def test_non_eligible_rows_and_genesis(self):
        rows, meta = fixture()
        rows[0]['policy_mask'] = False
        rows[1]['value_mask'] = False
        rows[2]['shared_genesis'] = True
        meta['trajectories'][rows[3]['trajectory_sha256']]['result']['kind'] = 'truncated'
        out = cohort.select_cohort(rows, meta)['splits']['train']
        self.assertEqual(out['selected'], 20)


if __name__ == '__main__':
    unittest.main()
