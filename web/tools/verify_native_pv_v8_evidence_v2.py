"""Read-only real-data witness and in-memory tampering checks; no fit or model scoring."""
import copy
import json
from pathlib import Path
import train_native_policy_value_v1 as v1
import train_native_policy_value_v2 as v2
import native_pv_v8_evidence_v2 as helper

base=Path('working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000/generalization-loop-v3/g001')
config=json.loads((base/'fit/config.json').read_text(encoding='utf-8'))
root=Path(config['datasetRoot']); manifest=json.loads((root/'manifest.json').read_text(encoding='utf-8'))
source_path=(base/'data/config.json').resolve()
configs,paths=helper.configs([{'path':str(source_path),'sha256':helper.sha(source_path.read_bytes())}])
source_cache,candidate_cache={},{}

def witness(i):
    rec=manifest['records'][i]
    side=json.loads((root/rec['search']['path']).read_text(encoding='utf-8'))
    tr=json.loads((root/rec['trajectory']['path']).read_text(encoding='utf-8'))
    prepared=json.loads((base/'fit/prepared'/f'{i:08d}.json').read_text(encoding='utf-8'))
    u=prepared['units'][0];d=next(x for x in side['decisions'] if x['decision_index']==u['decision_index'])
    return rec,side,tr,u,d,tr['actions'][u['decision_index']]

def check_v8(rec,side,tr,u,d,a):
    helper.validate(u,d,a,config['fit'],tr,side['source'],configs,paths,source_cache,candidate_cache)
    v2.validate_search_policy(u,d,rec['search']['sha256'],a,config['fit'],tr['game_id'])

rec,side,tr,u,d,a=witness(60)
assert set(d)=={'decision_index','profile','selection','transport','worker_evidence'}
try:
    v1.validate_search_policy(u,d,rec['search']['sha256'],a,config['fit'],tr['game_id'])
    raise AssertionError('old consumer unexpectedly accepted V8 transport')
except ValueError as exc:
    assert str(exc)=='Search decision identity mismatch'
check_v8(rec,side,tr,u,d,a)
# Record 65 has a four-action setup; the request index is relative to it.
rec4,side4,tr4,u4,d4,a4=witness(65)
assert u4['decision_index']==4 and d4['transport']['requestId']==tr4['game_id']+'-0'
check_v8(rec4,side4,tr4,u4,d4,a4)
legacy,legacy_side,legacy_tr,legacy_u,legacy_d,legacy_a=witness(0)
assert 'transport' not in legacy_d
v1.validate_search_policy(legacy_u,legacy_d,legacy['search']['sha256'],legacy_a,config['fit'],legacy_tr['game_id'])
v2.validate_search_policy(legacy_u,legacy_d,legacy['search']['sha256'],legacy_a,config['fit'],legacy_tr['game_id'])

def rejected(name,mutate):
    u1,d1,side1=copy.deepcopy(u),copy.deepcopy(d),copy.deepcopy(side)
    mutate(u1,d1,side1)
    try:check_v8(rec,side1,tr,u1,d1,a)
    except (ValueError,KeyError,TypeError,IndexError):return
    raise AssertionError('tamper accepted: '+name)

cases={
 'missing-transport':lambda u,d,s:d.pop('transport'),
 'schema':lambda u,d,s:d['transport'].__setitem__('schema','bad'),
 'session':lambda u,d,s:d['transport'].__setitem__('sessionId',''),
 'request':lambda u,d,s:d['transport'].__setitem__('requestId','wrong-0'),
 'actor':lambda u,d,s:d['transport'].__setitem__('actor','WHITE'),
 'state':lambda u,d,s:d['transport'].__setitem__('stateHash','f'*64),
 'candidate':lambda u,d,s:d['transport'].__setitem__('candidateSha256','f'*64),
 'admission':lambda u,d,s:d['transport'].__setitem__('runtimeAdmitted',True),
 'cold-bool':lambda u,d,s:d['transport'].__setitem__('coldRequest',1),
 'extra-field':lambda u,d,s:d['transport'].__setitem__('untrusted',True),
 'negative-time':lambda u,d,s:d['transport']['timings'].__setitem__('responseWaitMs',-1),
 'inconsistent-time':lambda u,d,s:d['transport']['timings'].__setitem__('totalMs',0),
 'worker-request':lambda u,d,s:d['worker_evidence'].__setitem__('requestId','wrong-0'),
 'worker-identity':lambda u,d,s:d['worker_evidence'].__setitem__('candidateIdentity','f'*64),
 'worker-body':lambda u,d,s:d['worker_evidence'].__setitem__('embeddedBodySha256','f'*64),
 'worker-spec':lambda u,d,s:d['worker_evidence']['searchSpec'].__setitem__('maxDepth',1),
 'profile-seat':lambda u,d,s:d['profile'].__setitem__('maxDepth',1),
 'sampling-seed':lambda u,d,s:d['selection'].__setitem__('run_seed',42),
 'sampling-hash':lambda u,d,s:d['selection'].__setitem__('draw_sha256','f'*64),
 'sampling-index':lambda u,d,s:d['selection'].__setitem__('sampled_index',-1),
 'budget':lambda u,d,s:d['worker_evidence']['search']['budget'].__setitem__('proveLeafPassWins',False),
 'root-prior':lambda u,d,s:d['worker_evidence']['search']['roots'][0].__setitem__('prior',-1),
 'root-action':lambda u,d,s:d['worker_evidence']['search']['roots'][0]['action'].__setitem__('point',[9,9]),
 'config-hash':lambda u,d,s:s['source'].__setitem__('config_sha256','f'*64),
 'source-hash':lambda u,d,s:s['source']['search_source_hashes'].__setitem__('web/tools/native-pv-arena-worker-v2.mjs','f'*64),
}
for name,mutate in cases.items():rejected(name,mutate)
print(json.dumps({'status':'PASS_V8_TRANSPORT_REAL_WITNESS_TAMPER','v1_red':True,'legacy_pass':True,
                  'prefix_offsets':[0,4],'tamper_cases':len(cases),'model_scores':0}))
