"""Standard-library-only unit checks of the trainer's pure search-label checks.

Extracts the actual functions with ast, so running this script does not import
Torch, execute fitting, prove native game rules, or test producer integration.
"""
import ast
import copy
import math
import unittest
from pathlib import Path
from types import SimpleNamespace

SOURCE = Path(__file__).with_name('train_native_policy_value_v1.py')
module = ast.parse(SOURCE.read_text(encoding='utf-8'), filename=str(SOURCE))
names = {'check', 'finite', 'is_hash', 'validate_targets', 'sampled_kind_keys', 'validate_search_policy',
         'validated_parent_body', 'load_parent_candidate'}
functions = [node for node in module.body if isinstance(node, ast.FunctionDef) and node.name in names]
if {node.name for node in functions} != names:
    raise RuntimeError('Missing trainer validation functions')
scope = {'math': math, 'HEX': set('0123456789abcdef'), 'SEARCH_KIND': 'native_search_policy-v1',
         'BASE_KINDS': ('native_terminal_value', 'native_immediate_win_proof-v1'),
         'SCHEMA': 'lifeline-native-relation-policy-value-trained-v1'}
exec(compile(ast.Module(body=functions, type_ignores=[]), str(SOURCE), 'exec'), scope)


def fixture():
    state, candidate, sidecar = 'a' * 64, 'b' * 64, 'c' * 64
    legal = [True, False, False, True]
    actions = [{'type': 'move', 'point': [0, 0]}, {'type': 'pass', 'point': None}]
    roots = [{'index': index, 'action': action, 'visits': count, 'network_leaves': count,
              'terminal_leaves': 0, 'proven_leaves': 0, 'valueSum': 0.0}
             for index, action, count in ((0, actions[0], 3), (3, actions[1], 1))]
    profile = {'strategy': 'native-pv-puct-v1', 'testOnly': True, 'candidateSha256': candidate,
               'maxSimulations': 4, 'maxNodes': 4, 'maxDepth': 2, 'cPuct': 1.4, 'priorMix': .05}
    budget = {'forceRootCoverage': True, 'rootCoverageComplete': True, 'rootLegalActions': 2,
              'rootVisitedActions': 2, 'simulations': 4, 'maxSimulations': 4,
              'maxNodes': 4, 'maxDepth': 2, 'cPuct': 1.4, 'priorMix': .05}
    search = {'schema': 'lifeline-native-policy-value-search-v1', 'decision_source': 'PUCT_APPROX_VISITS',
              'root_state_sha256': state, 'root_player': 'BLACK', 'legal_mask': legal, 'test_only': True,
              'runtime_admitted': False, 'selected_index': 0, 'selected_action': actions[0], 'roots': roots, 'budget': budget}
    decision = {'decision_index': 0, 'profile': profile, 'worker_evidence': {'candidateSha256': candidate,
                'stateHash': state, 'actor': 'BLACK', 'search': search}}
    unit = {'decision_index': 0, 'source_state_sha256': state, 'actor': 'BLACK', 'search_sha256': sidecar,
            'legal_mask': legal, 'observation': {'legal': legal}, 'target_kind': 'native_search_policy-v1',
            'policy_mask': True, 'policy_target': [.75, 0, 0, .25], 'value_mask': False, 'value_target': None,
            'search_target': {'method': 'root_visits_temperature_1', 'approximate': True, 'total_visits': 4,
                              'roots': [{'index': 0, 'visits': 3}, {'index': 3, 'visits': 1}]}}
    return unit, decision, sidecar, actions, {'testOnly': True}, 'game-1'


class SearchPolicyValidation(unittest.TestCase):
    def verify(self, data, action_index=0):
        unit, decision, sidecar, actions, config, game = data
        scope['validate_targets'](unit)
        scope['validate_search_policy'](unit, decision, sidecar, actions[action_index], config, game)

    def test_covered_search_and_legacy_counts(self):
        data = fixture(); self.verify(data)
        unit = copy.deepcopy(data[0]); unit['value_mask'] = True; unit['value_target'] = -1
        scope['validate_targets'](unit)
        self.assertEqual(scope['sampled_kind_keys']([{'target_kind': 'native_terminal_value'}]),
                         {'native_terminal_value', 'native_immediate_win_proof-v1'})
        self.assertEqual(scope['sampled_kind_keys']([data[0]]),
                         {'native_terminal_value', 'native_immediate_win_proof-v1', 'native_search_policy-v1'})

    def test_uncovered_and_corrupt_policy_rejected(self):
        for mutation in ('uncovered', 'root_count', 'policy', 'sidecar', 'actor', 'source', 'mask'):
            with self.subTest(mutation=mutation):
                data = fixture(); unit, decision = data[:2]; search = decision['worker_evidence']['search']
                if mutation == 'uncovered': search['budget']['rootCoverageComplete'] = False
                if mutation == 'root_count': search['roots'][1]['visits'] = 0
                if mutation == 'policy': unit['policy_target'] = [.5, 0, 0, .5]
                if mutation == 'sidecar': unit['search_sha256'] = 'd' * 64
                if mutation == 'actor': decision['worker_evidence']['actor'] = 'WHITE'
                if mutation == 'source': search['decision_source'] = 'PRIORS_FALLBACK'
                if mutation == 'mask': search['legal_mask'] = [True, True, False, True]
                with self.assertRaises(ValueError): self.verify(data)

    def test_sampled_action_is_separate_from_argmax(self):
        data = fixture(); unit, decision, _, _, _, game = data
        decision['selection'] = {'schema': 'lifeline-native-search-sampling-v1', 'method': 'sha256_uint52_cdf_v1',
                                 'run_seed': 42, 'game_id': game, 'decision_index': 0,
                                 'state_sha256': unit['source_state_sha256'], 'draw_sha256': 'd' * 64,
                                 'sampled_index': 3}
        self.verify(data, action_index=1)
        with self.assertRaises(ValueError): self.verify(data, action_index=0)
        decision['selection']['draw_sha256'] = 'bad'
        with self.assertRaises(ValueError): self.verify(data, action_index=1)

    def test_trained_parent_weights_only_and_scope(self):
        # Fake model tests routing and all 24 names only; a future authorized
        # Torch test must compare loaded values and a fresh optimizer/RNG.
        weights = {f'weight-{i}': [float(i)] for i in range(24)}
        core = SimpleNamespace(SCHEMA='lifeline-native-relation-policy-value-v1', unseal=lambda x: x,
            state_from_weights=lambda model, values, keys: values if set(values) == keys else (_ for _ in ()).throw(ValueError('keys')),
            validate_candidate=lambda envelope, model: envelope)
        scope['core'] = core
        class Model:
            def __init__(self): self.loaded = None
            def state_dict(self): return dict.fromkeys(weights)
            def load_state_dict(self, state, strict): self.loaded = (copy.deepcopy(state), strict)
        parent = {'schema': scope['SCHEMA'], 'status': 'FIT_PENDING_STRENGTH_VERIFICATION',
                  'runtime_admitted': False, 'value_head_trained': True, 'size': 5, 'step': 3,
                  'identity': 'a' * 64, 'parent_candidate_sha256': 'b' * 64,
                  'dataset_manifest_sha256': 'c' * 64, 'prepared_index_sha256': 'd' * 64,
                  'config': {'size': 5, 'testOnly': True, 'mode': 'joint', 'totalUpdates': 3}, 'weights': weights}
        model = Model()
        self.assertIs(scope['load_parent_candidate'](parent, model, {'size': 5, 'testOnly': True}), parent)
        self.assertEqual(model.loaded, (weights, True))
        for key, wrong in [('runtime_admitted', True), ('value_head_trained', False), ('size', 11)]:
            bad = copy.deepcopy(parent); bad[key] = wrong
            with self.assertRaises(ValueError): scope['load_parent_candidate'](bad, Model(), {'size': 5, 'testOnly': True})
        bad = copy.deepcopy(parent); bad['config']['testOnly'] = False
        with self.assertRaises(ValueError): scope['load_parent_candidate'](bad, Model(), {'size': 5, 'testOnly': True})
        bad = copy.deepcopy(parent); bad['weights'].pop('weight-0')
        with self.assertRaises(ValueError): scope['load_parent_candidate'](bad, Model(), {'size': 5, 'testOnly': True})
        old = {'schema': core.SCHEMA, 'status': 'UNTRAINED_VALUE_HEAD', 'runtime_admitted': False,
               'value_head_trained': False, 'size': 5, 'weights': weights}
        self.assertIs(scope['load_parent_candidate'](old, Model(), {'size': 5, 'testOnly': True}), old)


if __name__ == '__main__':
    unittest.main()
