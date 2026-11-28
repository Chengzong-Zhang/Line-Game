"""Assemble first-stage simple policy and a verified multi-refinement GNN chain."""
import argparse
import copy
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
from neural_posttraining_core import ROOT, canonical, digest, file_hash


RUNTIME_METADATA_FIELDS = ('action_contract', 'browser_inference', 'input_contract')


def runtime_metadata(verified_spec):
    """Correct inherited two-player interface descriptions, never weights/history."""
    spec = copy.deepcopy(verified_spec)
    assert spec['id'] == 'multiplayer-ultimate-v1'
    assert spec['model_kind'] in {'grid_gnn', 'topology_gnn'}
    spec['action_contract'].update({
        'point_count': 'engine.validPositions.length',
        'point_count_by_board_shape': {'triangle': 'n*(n+1)/2', 'hexagon': '1+3*n*(n-1)'},
        'n': 'engine.gridSize',
        'policy_output': 'Legal placement probabilities only; PASS is not included in this distribution',
    })
    spec['browser_inference'].pop('player_count', None)
    spec['browser_inference'].update({
        'player_counts': [3, 4, 5, 6],
        'board_size_range': [5, 15],
        'board_shape_by_player_count': {'3': 'triangle', '4': 'hexagon', '5': 'hexagon', '6': 'hexagon'},
        'rules_versions': ['territory-v2'],
        'evidence': 'Declared multiplayer runtime interface; numerical compatibility is verified separately, not a strength or device-latency claim',
    })
    spec['input_contract'].update({
        'features': ['empty', 'own_node', 'own_line', 'opponent_node', 'opponent_line',
                     'x/coordinate_scale', 'y/coordinate_scale', 'boundary', 'own_start',
                     'opponent_start', 'clamped_skips/2'],
        'coordinate_scale_by_board_shape': {'triangle': 'n-1', 'hexagon': '2*(n-1)'},
        'n': 'engine.gridSize',
        'opponent_encoding': 'All seats other than the current player; opponent node, line and start features are unions',
        'padding': 'None in runtime; variable number of valid board points',
        'relations': ['physical', 'current-player logical', 'union of all opponents logical edges'],
    })
    for name in set(spec) - set(RUNTIME_METADATA_FIELDS):
        assert spec[name] == verified_spec[name], f'Non-metadata field changed: {name}'
    return spec


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--stage', action='append', required=True, help='RUN_DIRECTORY containing output/ and numerical-verification.json')
    p.add_argument('--output', type=Path, required=True)
    args = p.parse_args()
    assert len(args.stage) >= 2
    spec = importlib.util.spec_from_file_location('assembly', ROOT / 'web/tools/assemble-multiplayer-models.py')
    core = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(core)
    stages, files = [], [Path(__file__).resolve(), ROOT / 'web/tools/assemble-multiplayer-models.py']
    previous, prior_updates = None, 0
    for directory in args.stage:
        run = Path(directory).resolve()
        output, report_path = run / 'output', run / 'numerical-verification.json'
        report, manifest = core.read(report_path), core.read(output / 'manifest.json')
        assert report['status'] == 'PASS_MULTIPLAYER_TRAINING_NUMERICS'
        assert report['javascript_parity']['status'] == 'PASS_MULTIPLAYER_MODEL_PARITY'
        assert file_hash(output / 'manifest.json') == report['output_manifest_sha256']
        simple = next(m for m in manifest['models'] if m['id'] == 'multiplayer-easy-v1')
        ultimate = next(m for m in manifest['models'] if m['id'] == 'multiplayer-ultimate-v1')
        asset = (output / ultimate['asset']).resolve()
        assert asset.is_relative_to(output) and file_hash(asset) == ultimate['asset_sha256'] == report['asset_sha256']
        assert ultimate['training']['updates'] == report['selected_step']
        if previous is not None:
            prev_output, prev = previous
            assert ultimate['parent_asset_sha256'] == prev['asset_sha256']
            assert ultimate['parent_training'] == prev['training']
            assert ultimate['prior_policy_updates'] == prior_updates
            assert report['warm_start_parent_artifacts'][str(prev_output / 'manifest.json')] == file_hash(prev_output / 'manifest.json')
        prior_updates += ultimate['training']['updates']
        previous = output, ultimate
        files.extend([output / 'manifest.json', report_path, asset])
        stages.append({'run':run,'manifest':manifest,'report':report,'simple':simple,'ultimate':ultimate,'asset':asset})
    output = args.output.resolve()
    assert all(output != item['run'] / 'output' for item in stages)
    simple, ultimate = copy.deepcopy(stages[0]['simple']), runtime_metadata(stages[-1]['ultimate'])
    manifest = {'schema':{'name':'lifeline-multiplayer-runtime','version':1},'rulesVersion':'territory-v2',
                'models':[simple,ultimate],'strength_verified':False,
                'selection':{'basis':'Original simple policy; separately verified SAC and rollout policy refinements',
                             'basic':stages[0]['manifest']['selection'],'ultimate':stages[-1]['manifest']['selection']},
                'provenance':{'stages':[{'run':str(s['run']),'manifest_sha256':file_hash(s['run'] / 'output/manifest.json'),
                              'numerical_sha256':file_hash(s['run'] / 'numerical-verification.json'),
                              'selected_updates':s['ultimate']['training']['updates']} for s in stages],
                              'basic_unchanged_from_first_stage':True}}
    output.mkdir(parents=True,exist_ok=True)
    core.write_new(output / ultimate['asset'], stages[-1]['asset'].read_bytes())
    core.write_new(output / 'manifest.json', core.seal(manifest))
    receipt = {'status':'PASS_MULTIPLAYER_VERIFIED_STAGE_CHAIN_ASSEMBLY','manifest_sha256':file_hash(output / 'manifest.json'),
               'asset_sha256':file_hash(output / ultimate['asset']),'asset_bytes':stages[-1]['asset'].stat().st_size,
               'basic_spec_sha256':digest(simple),'ultimate_spec_sha256':digest(ultimate),
               'basic_unchanged_from_first_stage':True,'ultimate_unchanged_from_verified_final_stage':False,
               'ultimate_parameters_and_training_unchanged_from_verified_final_stage':True,
               'runtime_metadata_contract_version':1,
               'runtime_metadata_changes':{name:{'before':stages[-1]['ultimate'][name],'after':ultimate[name]}
                                           for name in RUNTIME_METADATA_FIELDS if ultimate[name] != stages[-1]['ultimate'][name]},
               'basic_selected_updates':simple['training']['updates'],'ultimate_total_selected_policy_updates':prior_updates,
               'source_artifacts':{str(path):file_hash(path) for path in files},
               'command':subprocess.list2cmdline([sys.executable,'-B',str(Path(__file__).resolve()),*sys.argv[1:]]),
               'strength_status':'NOT_ESTABLISHED_BY_NUMERICAL_CHECKS',
               'limitations':['Trajectory holdout is not state-disjoint; original shared states remain.',
                              'Value/pass head tensors frozen but their hidden input changes.',
                              'Rollout teachers include disclosed medium fallbacks; labels condition on legal placements only.',
                              'Eightfold copies are loss weights, never additional independent observations.']}
    core.write_new(output / 'assembly-receipt.json', core.seal(receipt))
    print(json.dumps(receipt,indent=2))


if __name__ == '__main__':
    main()
