#!/usr/bin/env python3
"""Bounded, serial, byte-preserving AI regression receipt; no build or deployment."""
from __future__ import annotations

import argparse
import hashlib
import json
import shlex
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TEST_DIR = 'web/web前端/tests/'
NODE_PROBE = r'''
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { GameEngine } from './web/web前端/GameEngine.js';
import { serializeEngineState,captureWorkerRequest,isWorkerResultForRequest } from './web/web前端/AIStateProtocol.js';
import { localAIWorkerRoute } from './web/web前端/LocalAIWorkerFactory.js';
const mode=process.argv[1],number=Number(process.argv[2]);
const opts=mode==='duel'?{gridSize:number,playerCount:2,boardShape:'triangle'}:{gridSize:5,playerCount:number,boardShape:'hexagon'};
const game=new GameEngine({...opts,rulesVersion:'territory-v3'}),before=JSON.stringify(serializeEngineState(game));
const profile=mode==='duel'?{strategy:'minimax',depth:2}:{strategy:'multiplayer',modelId:'multiplayer-hard-v1'};
const route=localAIWorkerRoute(game,[profile]);assert.equal(route.kind,mode==='duel'?'ordinary':'native-hard-source');
const adapter=`const {parentPort,workerData}=require('node:worker_threads');const fs=require('node:fs/promises');const {fileURLToPath}=require('node:url');
 const originalFetch=globalThis.fetch;globalThis.fetch=async x=>{const u=new URL(x);return u.protocol==='file:'?new Response(await fs.readFile(fileURLToPath(u)),{status:200}):originalFetch(x);};
 const listeners=[];globalThis.self={location:{href:workerData},onmessage:null,addEventListener:(t,fn)=>{if(t==='message')listeners.push(fn)},postMessage:m=>parentPort.postMessage(m)};
 import(workerData).then(()=>parentPort.on('message',data=>{let stopped=false;const event={data,stopImmediatePropagation(){stopped=true}};for(const fn of listeners){if(!stopped)fn(event)}if(!stopped&&self.onmessage)self.onmessage(event)})).catch(e=>{throw e});`;
const worker=new Worker(adapter,{eval:true,execArgv:[],workerData:route.url.href}),requestId=`small-${mode}-${number}`,identity=captureWorkerRequest(game,requestId);
try{const response=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('native Worker final RESULT timeout')),8000);
 worker.on('error',reject);worker.on('message',m=>{if(m.requestId!==requestId)return;if(m.type==='RESULT'){clearTimeout(timer);resolve(m)}else if(m.type==='ERROR'){clearTimeout(timer);reject(Error(m.message));}});
 worker.postMessage({type:'COMPUTE',requestId,...profile,serializedState:serializeEngineState(game),aiPlayer:game.currentPlayer,topN:1,timeLimitMs:1500});});
 assert(isWorkerResultForRequest(game,identity,response));const move=response.moves[0];assert(move&&(move.type==='pass'||game._evaluateMove(move.point).legal));
 assert.equal(JSON.stringify(serializeEngineState(game)),before);
 console.log(JSON.stringify({status:'PASS',scope:'bounded initial-state Node Worker request; not strength or browser acceptance',mode,number,route:route.kind,worker:route.url.href,move,searchStats:response.searchStats}));
}finally{await worker.terminate();}
'''
TESTS = [
    ('verify-ai-result-contract-20261117.mjs', []),
    ('verify-ai-result-compatibility-20261117.mjs', []),
    ('verify-root-stability-mode-20261117.mjs', []),
    ('verify-root-stability.mjs', []),
    ('verify-root-actions.mjs', []),
    ('verify-minimax-voluntary-pass.mjs', []),
    ('verify-worker-terminal-winning-pass.mjs', []),
    ('verify-ai-control-flow.mjs', []),
    ('verify-root-action-ai.mjs', []),
    ('verify-worker-session-recovery-20261112.mjs', []),
    ('verify-multiplayer-standard-defense.mjs', []),
    ('verify-multiplayer-hard-reply-resilience.mjs', []),
    ('verify-defensive-training-v1.mjs', []),
    ('verify-exact-endgame-20261117.mjs', []),
    ('verify-winning-pass-completion-20261117.mjs', []),
    ('verify-hard-worker-routing-20261117.mjs', []),
    ('verify-frozen-hard-worker.mjs', ['3']),
    ('verify-frozen-hard-worker.mjs', ['4']),
    ('verify-turn-order-hard-worker.mjs', []),
    ('verify-territory-v3-hard-source-worker-20261117.mjs', []),
    ('verify-classic-minimax-complete-iterations.mjs', []),
    ('verify-minimax-defense.mjs', []),
    ('verify-minimax-defense-invariants.mjs', []),
    ('verify-minimax-offensive-cut-chain.mjs', []),
    ('verify-ai-budget-worker-r5.mjs', []),
    ('verify-root-ai-deadline.mjs', []),
    ('verify-model-free-worker-pass.mjs', []),
    (':node-probe', ['duel', '7']),
    (':node-probe', ['duel', '9']),
    (':node-probe', ['hard', '5']),
    (':node-probe', ['hard', '6']),
]
CORE = [
    'web/web前端/AIWorker.js', 'web/web前端/ExactEndgame.js',
    'web/web前端/LocalAIWorkerFactory.js', 'web/web前端/GameEngine.js',
    'web/web前端/AIEngine.js', 'web/web前端/AIStateProtocol.js',
    'web/web前端/MultiplayerHardWorkerEntry.js', 'web/web前端/MultiplayerHardWorkerRuntime.js',
    'web/web前端/MultiplayerHardRuntime.js', 'web/web前端/RootTacticalOverlay.js',
    'working/tools/verify-ai-root-cause-20261117.py',
]


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write_new(path: Path, data: dict) -> None:
    with path.open('x', encoding='utf-8', newline='\n') as file:
        json.dump(data, file, ensure_ascii=False, indent=2)
        file.write('\n')


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', default='working/docs/verification/ai-root-cause-20261117/regressions-final-v1.json')
    args = parser.parse_args()
    target = Path(args.output)
    if not target.is_absolute(): target = ROOT / target
    target = target.resolve()
    if target.exists(): parser.error(f'refusing to overwrite {target}')
    baseline = 'c83d177dd38f262363a4c1c9347776a91a173b5e'
    head = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()
    ancestry = subprocess.run(['git', 'merge-base', '--is-ancestor', baseline, head], cwd=ROOT, capture_output=True)
    if ancestry.returncode != 0:
        parser.error(f'baseline is not an ancestor of HEAD (git exit {ancestry.returncode}): {head}')
    paths = sorted(set(CORE + [TEST_DIR + name for name, _ in TESTS if name != ':node-probe']))
    hashes = {p: digest(ROOT / p) for p in paths}
    expected = {
        'web/web前端/AIWorker.js': 'cb0589c6f1eeb49814ed00a5cd439c12d00a2282cfb76050f0795f17c3e58d61',
        'web/web前端/ExactEndgame.js': 'aec4f7444bed85d3b0612adbf158416ed044df4b50aba27febf56acff5507463',
        'web/web前端/LocalAIWorkerFactory.js': 'edbe13ab74c0a98369c3a26ac9879f351f5e8eb123e779de0bab689c152f259e',
    }
    for file, expected_hash in expected.items():
        if hashes[file] != expected_hash:
            parser.error(f'{file} does not match the frozen candidate')
    run_id = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S.%fZ')
    raw = ROOT / 'working/tmp/ai-root-cause-20261117' / ('regressions-final-v1-' + run_id)
    raw.mkdir(parents=True, exist_ok=False)
    target.parent.mkdir(parents=True, exist_ok=True)
    started = time.monotonic()
    records = []
    for number, (name, extra) in enumerate(TESTS):
        command = (['node', '--input-type=module', '-e', NODE_PROBE, *extra] if name == ':node-probe'
                   else ['node', TEST_DIR + name, *extra])
        recorded_command = (['node', '--input-type=module', '-e', '<NODE_PROBE from this hashed runner>', *extra]
                            if name == ':node-probe' else command)
        unit = f'{number:02d}-{Path(name).stem.replace(":", "")}' + ('-' + '-'.join(extra) if extra else '')
        stdout_path, stderr_path = raw / (unit + '.stdout'), raw / (unit + '.stderr')
        remaining = max(0.0, 120.0 - (time.monotonic() - started))
        t0 = time.monotonic()
        code, timed_out, not_run, error = None, False, False, None
        with stdout_path.open('xb') as stdout, stderr_path.open('xb') as stderr:
            if remaining <= 0.05:
                not_run = True
            else:
                try:
                    process = subprocess.Popen(command, cwd=ROOT, stdout=stdout, stderr=stderr)
                    try: code = process.wait(timeout=min(120.0, remaining))
                    except subprocess.TimeoutExpired:
                        timed_out = True
                        process.kill()
                        process.wait()
                except OSError as exc:
                    error = repr(exc)
        result = {'index': number, 'command': recorded_command,
                  **({'embeddedProbeSha256': hashlib.sha256(NODE_PROBE.encode('utf-8')).hexdigest()} if name == ':node-probe' else {}),
                  'exitCode': code, 'timedOut': timed_out,
                  'notRun': not_run, 'error': error, 'durationSeconds': round(time.monotonic() - t0, 3),
                  'stdout': stdout_path.relative_to(ROOT).as_posix(), 'stderr': stderr_path.relative_to(ROOT).as_posix(),
                  'stdoutSha256': digest(stdout_path), 'stderrSha256': digest(stderr_path)}
        write_new(raw / (unit + '.receipt.json'), result)
        records.append(result)
        print(json.dumps({k: result[k] for k in ('index','command','exitCode','timedOut','notRun','durationSeconds')}, ensure_ascii=False), flush=True)
    drift = {p: {'before': h, 'after': digest(ROOT / p)} for p, h in hashes.items() if digest(ROOT / p) != h}
    ok = not drift and all(r['exitCode'] == 0 and not r['timedOut'] and not r['notRun'] and not r['error'] for r in records)
    summary = {'schema': 'lifeline-ai-root-cause-final-regressions-v1', 'baseCommit': baseline, 'actualHead': head,
               'branch': subprocess.run(['git','branch','--show-current'], cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip(),
               'startedUtc': run_id, 'durationSeconds': round(time.monotonic() - started, 3),
               'totalLimitSeconds': 120, 'individualExternalLimitSeconds': 120,
               'runnerCommand': shlex.join(['python', *sys.argv]), 'sourceAndTestSha256': hashes,
               'postRunDrift': drift, 'checks': records, 'status': 'PASS' if ok else 'FAIL_OR_INCOMPLETE',
               'scope': 'serial Node regression only; no build, deployment, browser, device, training or general strength claim'}
    write_new(target, summary)
    print(json.dumps({'status':summary['status'],'checks':len(records),'durationSeconds':summary['durationSeconds'],'output':str(target)},ensure_ascii=False),flush=True)
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
