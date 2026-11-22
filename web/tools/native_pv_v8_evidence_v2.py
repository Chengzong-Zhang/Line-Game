"""Strict V8 persistent-transport evidence checks; no model forward or mutation."""
import hashlib
import json
import math
from pathlib import Path
import native_policy_value_core_v1 as core

REPO = Path(__file__).resolve().parents[2]
PROFILE_FIELDS = {'strategy','candidatePath','candidateSha256','testOnly','timeLimitMs','searchTimeMs',
                  'maxSimulations','maxNodes','maxDepth','cPuct','priorMix','proofTimeMs'}
SEARCH_FIELDS = ('searchTimeMs','maxSimulations','maxNodes','maxDepth','cPuct','priorMix','proofTimeMs')
REQUIRED_SOURCES = {'web/tools/native-policy-value-search-v1.mjs','web/tools/native-pv-arena-worker-v2.mjs',
    'web/tools/native-pv-arena-session-v2.mjs','web/tools/native-pv-arena-adapter-v2.mjs',
    'web/tools/native-pv-arena-adapter-v1.mjs','web/tools/native-policy-value-trained-inference-v2.mjs',
    'web/tools/run-native-pv-arena-v8.mjs','web/tools/native-policy-value-search-evaluator-v1.mjs',
    'web/tools/native-search-sampling-v1.mjs'}

def check(ok, message):
    if not ok: raise ValueError(message)

def sha(raw): return hashlib.sha256(raw).hexdigest()
def is_hash(x): return isinstance(x,str) and len(x)==64 and all(c in '0123456789abcdef' for c in x)
def finite(x): return type(x) in (int,float) and math.isfinite(x)

def configs(entries):
    check(isinstance(entries,list) and len(entries)<=16, 'Invalid V8 source config list')
    result, paths = {}, {}
    for entry in entries:
        check(isinstance(entry,dict) and set(entry)=={'path','sha256'} and is_hash(entry['sha256'])
              and isinstance(entry['path'],str) and Path(entry['path']).is_absolute(), 'Invalid V8 config reference')
        path=Path(entry['path']).resolve(strict=True)
        check(REPO in path.parents and path.is_file(), 'V8 config outside workspace')
        raw=path.read_bytes(); check(sha(raw)==entry['sha256'] and entry['sha256'] not in result, 'V8 config hash or duplicate mismatch')
        cfg=json.loads(raw.decode('utf-8',errors='strict'))
        check(cfg.get('schema')=='lifeline-baseline-arena-v8-native-selfplay' and isinstance(cfg.get('openings'),list)
              and isinstance(cfg.get('schedule'),list) and isinstance(cfg.get('profiles'),list)
              and isinstance(cfg.get('dataPolicy'),dict) and cfg['dataPolicy'].get('selection')=='root-visits-temperature-1'
              and type(cfg['dataPolicy'].get('seed')) is int, 'Invalid V8 source config')
        result[entry['sha256']]=cfg;paths[path]=entry['sha256']
    return result,paths

def _source_files(source,paths,cache):
    claims=source.get('search_source_hashes')
    check(isinstance(claims,dict) and REQUIRED_SOURCES<=set(claims),'Incomplete V8 source closure')
    converter=REPO/'web/tools/native-search-dataset-from-arena-v2.mjs'
    all_claims={**claims,'web/tools/native-search-dataset-from-arena-v2.mjs':source.get('generator_source_sha256')}
    for name,h in all_claims.items():
        check(isinstance(name,str) and not name.startswith('/') and '\\' not in name and ':' not in name
              and all(x not in ('','.','..') for x in name.split('/')) and is_hash(h),'Invalid V8 source pin')
        path=(REPO/name).resolve(strict=True);check(REPO in path.parents and path.is_file(),'V8 source escaped repository')
        if path not in cache: cache[path]=sha(path.read_bytes())
        check(cache[path]==h,'V8 producer/source drift');paths[path]=h
    check(paths[converter]==source['generator_source_sha256'],'V8 converter mismatch')

def _candidate(profile,evidence,paths,cache):
    path=Path(profile['candidatePath']).resolve(strict=True)
    check(REPO in path.parents and path.is_file(),'V8 candidate outside workspace')
    if path not in cache:
        raw=path.read_bytes();envelope=json.loads(raw.decode('utf-8',errors='strict'));body=core.unseal(envelope)
        cache[path]=(sha(raw),envelope['sha256'],body)
    raw_hash,embedded,body=cache[path]
    check(raw_hash==profile['candidateSha256'] and embedded==evidence.get('embeddedBodySha256')
          and body.get('identity')==evidence.get('candidateIdentity') and is_hash(body.get('identity'))
          and body.get('schema')=='lifeline-native-relation-policy-value-trained-v1'
          and body.get('status')=='FIT_PENDING_STRENGTH_VERIFICATION' and body.get('runtime_admitted') is False
          and body.get('value_head_trained') is True and body.get('size') in (5,11)
          and body.get('config',{}).get('testOnly') is profile['testOnly'], 'V8 candidate pin mismatch')
    paths[path]=raw_hash

def validate(unit,decision,action,fit_config,trajectory,source,source_configs,paths,source_cache,candidate_cache):
    check(trajectory.get('source',{}).get('generator')=='native_arena_search_converter_v8', 'Unexpected V8 generator')
    _source_files(source,paths,source_cache)
    config=source_configs.get(source.get('config_sha256'));check(config is not None,'Missing pinned V8 source config')
    game_id=trajectory.get('game_id'); schedule=[x for x in config['schedule'] if x.get('id')==game_id]
    check(isinstance(game_id,str) and len(schedule)==1,'V8 game schedule mismatch')
    scheduled=schedule[0];openings=[o for o in config['openings'] if o.get('id')==scheduled.get('openingId')]
    check(len(openings)==1 and isinstance(openings[0].get('actions'),list) and len(openings[0]['actions'])<=4,
          'V8 opening mismatch')
    prefix=openings[0]['actions']; actions=trajectory.get('actions');index=unit['decision_index']
    check(isinstance(actions,list) and len(actions)>=len(prefix) and index>=len(prefix)
          and all({k:actions[i].get(k) for k in ('type','actor','point')}==a for i,a in enumerate(prefix)),
          'V8 trajectory opening mismatch')
    request_id=f'{game_id}-{index-len(prefix)}'
    actor=unit['actor']; profile_index=scheduled.get('blackProfileIndex' if actor=='BLACK' else 'whiteProfileIndex')
    check(type(profile_index) is int and 0<=profile_index<len(config['profiles']), 'V8 profile seat mismatch')
    profile,evidence,transport=decision['profile'],decision['worker_evidence'],decision['transport']
    check(isinstance(profile,dict) and set(profile)==PROFILE_FIELDS and profile==config['profiles'][profile_index]
          and profile.get('strategy')=='native-pv-puct-v1' and profile.get('testOnly') is fit_config['testOnly']
          and isinstance(profile.get('candidatePath'),str) and Path(profile['candidatePath']).is_absolute()
          and is_hash(profile.get('candidateSha256')), 'V8 profile/source mismatch')
    check(isinstance(evidence,dict) and set(evidence)=={'requestId','stateHash','actor','candidateSha256','candidateIdentity',
          'embeddedBodySha256','searchSpec','search'} and evidence['requestId']==request_id
          and evidence['stateHash']==unit['source_state_sha256'] and evidence['actor']==actor
          and evidence['candidateSha256']==profile['candidateSha256']
          and evidence['searchSpec']=={k:profile[k] for k in SEARCH_FIELDS}, 'V8 worker identity/spec mismatch')
    _candidate(profile,evidence,paths,candidate_cache)
    check(isinstance(transport,dict) and set(transport)=={'schema','sessionId','requestId','candidateSha256','stateHash',
          'actor','coldRequest','timings','runtimeAdmitted'} and transport['schema']=='lifeline-native-pv-persistent-transport-v2'
          and isinstance(transport['sessionId'],str) and bool(transport['sessionId']) and transport['requestId']==request_id
          and transport['candidateSha256']==profile['candidateSha256'] and transport['stateHash']==unit['source_state_sha256']
          and transport['actor']==actor and type(transport['coldRequest']) is bool and transport['runtimeAdmitted'] is False,
          'V8 transport identity mismatch')
    t=transport['timings'];names=('engineMs','beforeSearchMs','searchMs','validationMs','totalMs','sessionRequestMs','readyWaitMs','responseWaitMs')
    check(isinstance(t,dict) and set(t)==set(names)|{'init'} and all(finite(t[k]) and t[k]>=0 for k in names)
          and isinstance(t['init'],dict) and set(t['init'])=={'initMs','readMs','envelopeMs','referenceMs'}
          and all(finite(x) and x>=0 for x in t['init'].values())
          and abs(t['totalMs']-sum(t[k] for k in ('engineMs','beforeSearchMs','searchMs','validationMs')))<=1e-6
          and abs(t['init']['initMs']-sum(t['init'][k] for k in ('readMs','envelopeMs','referenceMs')))<=1e-6
          and t['sessionRequestMs']+1e-6>=t['readyWaitMs']+t['responseWaitMs']
          and t['responseWaitMs']+1e-6>=t['totalMs'] and t['sessionRequestMs']<=profile['timeLimitMs'],
          'V8 transport timing mismatch')
    search=evidence['search'];budget=search['budget'];roots=search['roots'];legal=unit['legal_mask'];state=unit['state']
    check(search.get('policy_mask') is False and search.get('policy_target') is None
          and finite(budget.get('timeMs')) and 0<=budget['timeMs']<=profile['searchTimeMs']
          and budget.get('proofTimeMs')==min(profile['proofTimeMs'],budget['timeMs'])
          and budget.get('proveLeafPassWins') is (profile['maxSimulations']>0)
          and type(budget.get('nodes')) is int and 1<=budget['nodes']<=profile['maxNodes']
          and all(type(budget.get(k)) is int and 0<=budget[k]<=budget['simulations'] for k in ('depthLimited','nodeLimited'))
          and finite(budget.get('elapsedMs')) and 0<=budget['elapsedMs']<=t['searchMs']+1e-6
          and type(budget.get('timedOut')) is bool and budget.get('clock')=='performance.now'
          and budget.get('deadline')=='cooperative; native operations can overrun', 'V8 search budget mismatch')
    indices=[i for i,x in enumerate(legal) if x];grid=state.get('gridEntries');n=len(legal)-1
    check(isinstance(grid,list) and len(grid)==n and [r.get('index') for r in roots]==indices,'V8 root ordering mismatch')
    for root in roots:
        i=root['index'];prior=root.get('prior');check(finite(prior) and 0<=prior<=1,'V8 root prior mismatch')
        if i==n: expected={'type':'pass','point':None}
        else:
            check(isinstance(grid[i],list) and len(grid[i])==2 and isinstance(grid[i][0],str),'Invalid native grid point')
            parts=grid[i][0].split(',');check(len(parts)==2 and all(x.isdigit() for x in parts),'Invalid native grid point')
            expected={'type':'move','point':[int(x) for x in parts]}
        check(root.get('action')==expected,'V8 root action/index mismatch')
    selection=decision.get('selection');check(isinstance(selection,dict) and selection.get('run_seed')==config['dataPolicy']['seed'],
                                            'V8 sampling seed mismatch')
    draw_data=['sha256_uint52_cdf_v1',selection['run_seed'],game_id,index,unit['source_state_sha256']]
    draw=sha(json.dumps(draw_data,ensure_ascii=False,separators=(',',':')).encode('utf-8'))
    check(selection.get('draw_sha256')==draw,'V8 sampling draw mismatch')
    total=sum(r['visits'] for r in roots);num=int(draw[:13],16)*total;den=1<<52;cum=0;sampled=None
    for root in roots:
        cum+=root['visits']
        if num<cum*den:sampled=root['index'];break
    check(sampled==selection.get('sampled_index'),'V8 sampling CDF mismatch')
