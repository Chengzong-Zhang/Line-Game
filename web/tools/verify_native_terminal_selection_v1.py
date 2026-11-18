"""Standard-library tests for actual trainer selection validation; no Torch."""
import ast
import unittest
from pathlib import Path

path = Path(__file__).with_name('train_native_policy_value_v1.py')
module = ast.parse(path.read_text(encoding='utf-8'), filename=str(path))
names = {'check', 'validate_terminal_decision_selection'}
nodes = [node for node in module.body if isinstance(node, ast.FunctionDef) and node.name in names]
if {node.name for node in nodes} != names:
    raise RuntimeError('Missing terminal selection validation')
scope = {}
exec(compile(ast.Module(body=nodes, type_ignores=[]), str(path), 'exec'), scope)
validate = scope['validate_terminal_decision_selection']


def fixture():
    indices = [0, 2]
    record = {'kind': 'native_terminal_value', 'terminal_decision_indices': indices[:],
              'states': [{'decision_index': i} for i in indices]}
    item = {'terminal_decision_indices': indices[:]}
    prepared = {'terminal_decision_indices': indices[:], 'units': [{'decision_index': i} for i in indices]}
    trajectory = {'actions': [{}, {}, {}], 'result': {'kind': 'natural_terminal'}}
    return record, item, prepared, trajectory


class SelectionTests(unittest.TestCase):
    def test_selected_and_default(self):
        record, item, prepared, trajectory = fixture()
        validate(record, item, prepared, trajectory)
        for obj in (record, item, prepared): del obj['terminal_decision_indices']
        validate(record, item, prepared, trajectory)

    def test_reject_invalid_selection_and_kinds(self):
        for mutation in ('empty', 'duplicate', 'reverse', 'bounds', 'bool', 'wrong_kind', 'nonterminal',
                         'index_mismatch', 'record_mismatch', 'state_mismatch', 'unit_mismatch', 'missing'):
            with self.subTest(mutation=mutation):
                record, item, prepared, trajectory = fixture()
                if mutation in ('empty', 'duplicate', 'reverse', 'bounds', 'bool'):
                    record['terminal_decision_indices'] = {'empty': [], 'duplicate': [0, 0], 'reverse': [2, 0],
                                                           'bounds': [0, 3], 'bool': [False, 2]}[mutation]
                if mutation == 'wrong_kind': record['kind'] = 'native_search_policy-v1'
                if mutation == 'nonterminal': trajectory['result']['kind'] = 'truncated'
                if mutation == 'index_mismatch': item['terminal_decision_indices'] = [0, 1]
                if mutation == 'record_mismatch': prepared['terminal_decision_indices'] = [0, 1]
                if mutation == 'state_mismatch': record['states'][1]['decision_index'] = 1
                if mutation == 'unit_mismatch': prepared['units'][1]['decision_index'] = 1
                if mutation == 'missing': del item['terminal_decision_indices']
                with self.assertRaises(ValueError): validate(record, item, prepared, trajectory)

    def test_selection_not_injected_into_old_record(self):
        record, item, prepared, trajectory = fixture()
        del record['terminal_decision_indices']
        with self.assertRaises(ValueError): validate(record, item, prepared, trajectory)


if __name__ == '__main__':
    unittest.main()
