"""Verify three immutable ranked routes and v6 rules using synthetic positions."""
import argparse
import ast
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess


class ProbeHTTPError(Exception):
    def __init__(self, status_code, detail):
        self.status_code, self.detail = status_code, detail


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify(shared, collector, node):
    module = shared / 'web/web后端/wechat_online.py'
    selected = []
    for statement in ast.parse(module.read_text(encoding='utf-8')).body:
        if isinstance(statement, ast.FunctionDef) and statement.name in {'canonical', 'fail', 'ranked_predecessor_validator', 'verify_rules'}:
            selected.append(statement)
        elif isinstance(statement, ast.Assign) and any(isinstance(item, ast.Name)
            and item.id.startswith('RANKED_PREDECESSOR_') for item in statement.targets):
            selected.append(statement)
    namespace = {
        'ROOT': shared, 'VALIDATOR': shared / 'wechat/minigame/tools/validate-action.mjs',
        'hashlib': hashlib, 'json': json, 'os': os, 'Path': Path, 're': re,
        'subprocess': subprocess, 'HTTPException': ProbeHTTPError,
    }
    exec(compile(ast.Module(body=selected, type_ignores=[]), str(module), 'exec'), namespace)
    settings = {'gridSize': 5, 'playerCount': 2, 'startPlayer': 'BLACK', 'rulesVersion': 'territory-v3'}
    report = {'scope': 'Exact module AST and actual Node executables, synthetic positions, no service/DB initialization',
        'moduleSha256': sha(module), 'routes': []}
    previous_node = os.environ.get('LIFELINE_NODE')
    os.environ['LIFELINE_NODE'] = node
    try:
        for version, prefix in [('R4', 'ranked-predecessor-r4'), ('R6', 'ranked-predecessor-r6'), ('20261113', 'ranked-predecessor-20261113')]:
            runtime = namespace['RANKED_PREDECESSOR_' + version + '_FINGERPRINT']
            validator = namespace['ranked_predecessor_validator'](runtime)
            assert validator == shared / prefix / 'service/wechat/minigame/tools/validate-action.mjs'
            script = 'import {runtimeFingerprint} from ' + json.dumps((validator.parent / 'ranked-ai.mjs').as_uri()) + ';console.log(await runtimeFingerprint());'
            observed = subprocess.check_output([node, '--input-type=module', '-e', script], text=True, timeout=45).strip()
            assert observed == runtime
            state = namespace['verify_rules'](settings, [], ai_runtime=runtime)
            ai = namespace['verify_rules'](settings, [], ai_profile='greedy', ai_runtime=runtime)
            assert state['currentPlayer'] == 'BLACK' and state['stateHash'].startswith('sha256:')
            assert ai['aiAction']['player'] == 'BLACK' and ai['currentPlayer'] == 'WHITE'
            report['routes'].append({'version': version, 'fingerprint': runtime, 'exactRoute': True, 'state': True, 'greedyAiAction': True})
        for value in ['', '0' * 64]:
            try:
                namespace['verify_rules'](settings, [], ai_profile='greedy', ai_runtime=value)
            except ProbeHTTPError as error:
                assert error.status_code == 409 and error.detail == 'AI_VERSION_CHANGED'
            else:
                raise AssertionError('Unknown runtime accepted')
        current_script = 'import {runtimeFingerprint} from ' + json.dumps((shared / 'wechat/minigame/tools/ranked-ai.mjs').as_uri()) + ';console.log(await runtimeFingerprint());'
        current = subprocess.check_output([node, '--input-type=module', '-e', current_script], text=True, timeout=45).strip()
        created = namespace['verify_rules'](settings, [], ranked_setup={'profile': 'greedy'})
        assert created['context']['runtime'] == current
        report['currentRankedSetupFingerprint'] = current
        report['unknownRuntimeRejections'] = 2
        fixture = json.loads((collector / 'ordered-fixtures/ordered_topology.json').read_bytes())
        v6_settings = fixture['replay']['config']
        assert v6_settings['boardDefinition']['topology']['movementStrategy'] == 'simple-rays-v6'
        before = namespace['verify_rules'](v6_settings, [])
        applied = namespace['verify_rules'](v6_settings, [], action=fixture['replay']['actions'][0])
        terminal = namespace['verify_rules'](v6_settings, fixture['replay']['actions'])
        assert before['currentPlayer'] == 'PURPLE' and applied['currentPlayer'] == 'BLACK' and terminal['gameOver']
        report['v6Shared'] = {'initialState': True, 'authoritativeApply': True, 'terminalReplay': True}
        collector_script = (
            'import fs from "node:fs/promises"; import {validateV4Replay} from '
            + json.dumps((collector / 'service/web/tools/validate_contribution_v4.mjs').as_uri())
            + '; const fixture=JSON.parse(await fs.readFile(process.argv[1],"utf8"));'
            + 'await validateV4Replay(fixture.replay,fixture.context);console.log("PASS_V6_COLLECTOR_REPLAY");'
        )
        observed = subprocess.check_output([node, '--input-type=module', '-e', collector_script,
            str(collector / 'ordered-fixtures/ordered_topology.json')], text=True, timeout=60).strip()
        assert observed == 'PASS_V6_COLLECTOR_REPLAY'
        report['v6Collector'] = True
        report['status'] = 'PASS_THREE_PREDECESSORS_CURRENT_RANKED_AND_V6_CORE'
        return report
    finally:
        if previous_node is None:
            os.environ.pop('LIFELINE_NODE', None)
        else:
            os.environ['LIFELINE_NODE'] = previous_node


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--shared', type=Path, required=True)
    parser.add_argument('--collector', type=Path, required=True)
    parser.add_argument('--node', default='node')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    result = verify(args.shared.resolve(), args.collector.resolve(), args.node)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(result))
