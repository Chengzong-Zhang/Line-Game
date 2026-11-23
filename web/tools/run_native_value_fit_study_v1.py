"""Isolated G2 value learnability study. No export or product admission.

The worker requires a new explicit compute window and an external supervisor.
--check is standard-library-only and never starts numerical work.
"""
import argparse
import base64
import hashlib
import importlib.util
import io
import json
import math
import os
from pathlib import Path
import socket
import sys
import time
import uuid

REPO = Path(__file__).resolve().parents[2]
FIT = REPO / 'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000/generalization-loop-v4-recovery/g002/fit'
PARENT = 'd0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15'
CANDIDATE = 'bfc28d6156cc3fc835ed2fc6f18050104061cd42f30c36fd353ac9d8137f0e7a'
MANIFEST = '59615d9c318322d54856a41c15983bf4cd59977197aee1ec397e01c3a61b6104'
COHORT = '36cb10020186c8b71330a6d6bdeae9806c49f10233a80235c36ddb120651af01'
COHORT_FILE = '65a480402df6f95537ed3bc5408ddb916742561c71c822c90f33702533967df7'
DEFINITION = REPO / 'working/task/high-level-ai-20261117/VALUE-LEARNABILITY-STUDY-v1-20261123.md'
INDEX = '2fb4ca6105b7cb71a9d0de6639a1dbf0f40be67b13b88d6802c907848119941a'
OLD_DEADLINE = 1795365000000
ARMS = [('head_slow','head_only',0.0001,0,1), ('head_fast','head_only',0.001,0,1),
        ('full_value_only','joint',0.001,0,1), ('joint_equal','joint',0.001,1,1),
        ('joint_value6','joint',0.001,1,6)]
CURVE = (0,16,64,128,256)
SCHEMA = 'lifeline-native-value-fit-study-v1'


def require(ok, message):
    if not ok: raise ValueError(message)


def canonical(obj):
    return json.dumps(obj, sort_keys=True, separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode('utf-8')


def sha(data): return hashlib.sha256(data).hexdigest()


def file_hash(path): return sha(Path(path).read_bytes())


def read_json(path): return json.loads(Path(path).read_text(encoding='utf-8'))


def hash_ok(s): return isinstance(s,str) and len(s)==64 and all(c in '0123456789abcdef' for c in s)


def validate_config(c, now_ms=None, require_window=False):
    keys = {'schema','runRoot','device','maxSeconds','cohortSha256','sourceSha256',
            'fitConfigSha256','fitReceiptSha256','preparedIndexSha256','authorization','cohortPath','cohortFileSha256'}
    require(isinstance(c,dict) and set(c)==keys and c['schema']==SCHEMA, 'Invalid study config schema/keys')
    require(Path(c['runRoot']).is_absolute() and c['device'] in ('cpu','cuda'), 'Invalid runRoot/device')
    require(type(c['maxSeconds']) in (int,float) and math.isfinite(c['maxSeconds']) and 0<c['maxSeconds']<=36000, 'Invalid maxSeconds')
    require(all(hash_ok(c[k]) for k in ('cohortSha256','fitConfigSha256','fitReceiptSha256','preparedIndexSha256')), 'Invalid evidence pin')
    require(c['cohortSha256']==COHORT and c['cohortFileSha256']==COHORT_FILE and c['preparedIndexSha256']==INDEX and Path(c['cohortPath']).is_absolute(), 'Unexpected frozen cohort/index')
    names = {'runner','cohort','trainer','core','verifier','process_verifier'}
    require(isinstance(c['sourceSha256'],dict) and set(c['sourceSha256'])==names and all(hash_ok(x) for x in c['sourceSha256'].values()), 'Invalid source pins')
    a=c['authorization']; valid=False
    if a is not None:
        expected={'startEpochMs','deadlineEpochMs','windowPath','windowSha256','approvalPath','approvalSha256'}
        require(isinstance(a,dict) and set(a)==expected and
                all(type(a[k]) is int for k in ('startEpochMs','deadlineEpochMs')) and
                a['startEpochMs']>OLD_DEADLINE and 0<a['deadlineEpochMs']-a['startEpochMs']<=36000000 and
                all(Path(a[k]).is_absolute() for k in ('windowPath','approvalPath')) and
                all(hash_ok(a[k]) for k in ('windowSha256','approvalSha256')), 'Invalid new authorization window')
        require(file_hash(a['windowPath'])==a['windowSha256'] and file_hash(a['approvalPath'])==a['approvalSha256'], 'Authorization bytes changed')
        w=read_json(a['windowPath']); approval=read_json(a['approvalPath'])
        require(w.get('schema')=='lifeline-authorized-compute-window-v1' and w.get('scope')=='native-value-fit-study-v1' and
                w.get('start_epoch_ms')==a['startEpochMs'] and w.get('deadline_epoch_ms')==a['deadlineEpochMs'] and
                type(w.get('max_wall_ms')) is int and 0<w['max_wall_ms']<=36000000 and
                w['deadline_epoch_ms']-w['start_epoch_ms']<=w['max_wall_ms'], 'Invalid authorization window file')
        require(approval.get('schema')=='lifeline-value-study-compute-approval-v1' and approval.get('approved') is True and
                approval.get('training_allowed') is True and approval.get('paid_compute_allowed') is False and
                approval.get('publication_allowed') is False and approval.get('window_sha256')==a['windowSha256'] and
                approval.get('cohort_canonical_sha256')==COHORT and approval.get('definition_sha256')==file_hash(DEFINITION) and
                approval.get('approved_epoch_ms')==a['startEpochMs'] and isinstance(approval.get('owner_reply'),str) and
                bool(approval['owner_reply'].strip()), 'Invalid owner approval')
        now_ms = int(time.time()*1000) if now_ms is None else now_ms
        valid = a['startEpochMs']<=now_ms<a['deadlineEpochMs']
    if require_window: require(valid, 'New explicit compute window absent, not started or expired')
    return valid


def sources():
    return {'runner':Path(__file__), 'cohort':REPO/'web/tools/native_value_study_cohort_v1.py',
            'trainer':REPO/'web/tools/train_native_policy_value_v2.py',
            'core':REPO/'web/tools/native_policy_value_core_v1.py',
            'verifier':REPO/'web/tools/verify_native_value_fit_study_v1.py',
            'process_verifier':REPO/'web/tools/verify_native_value_study_process_recovery_v1.py'}


def check_pins(c):
    require(all(file_hash(p)==c['sourceSha256'][k] for k,p in sources().items()), 'Study source changed')
    require(file_hash(c['cohortPath'])==COHORT_FILE and sha(canonical(read_json(c['cohortPath'])))==COHORT, 'Frozen cohort file changed')
    config_path=FIT/'config.json'; receipt_path=FIT/'fit-receipt.json'; index_path=FIT/'prepared-index.json'
    require(file_hash(config_path)==c['fitConfigSha256'] and file_hash(receipt_path)==c['fitReceiptSha256'] and
            file_hash(index_path)==c['preparedIndexSha256'], 'G2 evidence pin mismatch')
    config=read_json(config_path); receipt=read_json(receipt_path); index=read_json(index_path)
    require(receipt['status']=='FIT_COMPLETE_NOT_ADMITTED' and receipt['completed_updates']==400 and
            receipt['candidate_sha256']==CANDIDATE and receipt['parent_candidate_sha256']==PARENT and
            receipt['config_sha256']==c['fitConfigSha256'] and receipt['prepared_index_sha256']==c['preparedIndexSha256'] and
            receipt['manifest_sha256']==config['manifestSha256']==MANIFEST and
            file_hash(config['manifestPath'])==MANIFEST and file_hash(config['parentCandidatePath'])==PARENT and
            len(index['records'])==receipt['prepared_records']==148 and receipt['prepared_rows']==2343, 'Unexpected frozen G2 evidence')
    return config,receipt,index


def sealed(body): return canonical({'body':body,'sha256':sha(canonical(body))})


def unseal(raw):
    envelope=json.loads(raw); require(set(envelope)=={'body','sha256'} and sha(canonical(envelope['body']))==envelope['sha256'], 'Corrupt sealed state')
    return envelope['body']


def atomic(path, data):
    path=Path(path); tmp=path.with_name(path.name+'.'+uuid.uuid4().hex+'.tmp')
    with tmp.open('xb') as f:
        f.write(data); f.flush(); os.fsync(f.fileno())
    os.replace(tmp,path)


class ControlStop(Exception):
    pass


def control_status(root):
    root=Path(root)
    if (root/'STOP').exists(): return 'STOPPED'
    if (root/'PAUSE').exists(): return 'PAUSED'
    return None


def load_committed_progress(root, identity, resume):
    root=Path(root); cp=root/'checkpoint.json'; progress=root/'progress.json'
    if not cp.exists():
        require(not progress.exists(),'Progress exists without checkpoint')
        return None,None
    require(resume,'Existing checkpoint requires --resume')
    p=unseal(cp.read_bytes()); validate_progress(p,identity)
    raw=base64.b64decode(p.pop('payload'),validate=True) if p.get('payload') else None
    if raw is not None: require(sha(raw)==p.pop('payload_sha256'),'Checkpoint payload hash mismatch')
    if progress.exists():
        prior=read_json(progress); integrity=prior.pop('integrity',None)
        require(integrity==sha(canonical(prior)), 'Corrupt progress seal')
        validate_progress(prior,identity)
        units=p['arm']*256+p['step']
        require(type(prior.get('progress_units')) is int and prior['progress_units']==prior['arm']*256+prior['step']
                and 0<=units-prior['progress_units']<=1, 'Progress is ahead or excessively stale')
    p['progress_units']=p['arm']*256+p['step']
    return p,raw


def runtime_payload(torch, identity, arm, step, model, optimizer, generator, device):
    stream=io.BytesIO()
    torch.save({'identity':identity,'arm':arm,'step':step,'model':model.state_dict(),
        'optimizer':optimizer.state_dict(),'sampling_rng':generator.get_state(),
        'cpu_rng':torch.get_rng_state(),'cuda_rng':torch.cuda.get_rng_state_all() if device.type=='cuda' else []},stream)
    return stream.getvalue()


def restore_runtime(torch, trainer, raw, identity, arm, step, model, optimizer, active, generator, device):
    state=torch.load(io.BytesIO(raw),map_location='cpu',weights_only=True)
    require(set(state)=={'identity','arm','step','model','optimizer','sampling_rng','cpu_rng','cuda_rng'}
            and state['identity']==identity and state['arm']==arm and state['step']==step, 'Checkpoint state mismatch')
    model.load_state_dict(state['model'],strict=True)
    require(all(bool(torch.isfinite(v).all()) for v in model.parameters()), 'Nonfinite checkpoint weights')
    trainer._validate_optimizer_state(state['optimizer'],optimizer,active,step)
    optimizer.load_state_dict(state['optimizer']); generator.set_state(state['sampling_rng'])
    torch.set_rng_state(state['cpu_rng'])
    if device.type=='cuda': torch.cuda.set_rng_state_all(state['cuda_rng'])
    else: require(state['cuda_rng']==[], 'Unexpected CUDA RNG')


def finish_arm(p, result, updates=256):
    require(p['step']==updates and p['arm']<len(ARMS) and result['arm']==ARMS[p['arm']][0], 'Incomplete arm commit')
    out={**p,'completed':[*p['completed'],result],'arm':p['arm']+1,'step':0,'curve':[]}
    out['status']='COMPLETE' if out['arm']==len(ARMS) else 'RUNNING'
    out['progress_units']=out['arm']*256
    return out


def validate_inprocess_recovery_receipt(path, expected_hash, c, config_hash):
    require(Path(path).is_absolute() and hash_ok(expected_hash) and file_hash(path)==expected_hash, 'Runtime recovery receipt byte mismatch')
    r=read_json(path)
    require(r.get('schema')=='lifeline-value-study-runtime-recovery-v1' and r.get('status')=='PASS_RUNTIME_RECOVERY'
            and r.get('config_sha256')==config_hash and r.get('device')==c['device']
            and r.get('cohort_canonical_sha256')==c['cohortSha256']
            and r.get('window_sha256')==c['authorization']['windowSha256']
            and r.get('source_sha256')==c['sourceSha256'], 'Unbound runtime recovery receipt')
    require(type(r.get('completed_epoch_ms')) is int and c['authorization']['startEpochMs']<=r['completed_epoch_ms']
            <c['authorization']['deadlineEpochMs'] and r['completed_epoch_ms']<=int(time.time()*1000), 'Invalid recovery completion time')
    devices=['cpu','cuda'] if c['device']=='cuda' else ['cpu']
    expected={(d,arm) for d in devices for arm in ('head_slow','full_value_only','joint_equal')}
    checks=r.get('checks')
    require(isinstance(checks,list) and len(checks)==len(expected)
            and {(x.get('device'),x.get('arm')) for x in checks}==expected
            and all(x.get('before_checkpoint') is True and x.get('after_checkpoint') is True
                    and x.get('arm_boundary') is True for x in checks), 'Incomplete runtime recovery checks')
    return r


def validate_recovery_receipt(path, expected_hash, c, config_hash):
    verifier=sources()['process_verifier']
    require(file_hash(verifier)==c['sourceSha256']['process_verifier'], 'Process verifier source changed')
    spec=importlib.util.spec_from_file_location('lifeline_value_process_recovery',verifier)
    module=importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module.validate_receipt(path,expected_hash,c,config_hash)


def validate_progress(p, identity):
    require(isinstance(p,dict) and p.get('schema')==SCHEMA and p.get('identity')==identity and
            type(p.get('arm')) is int and 0<=p['arm']<=len(ARMS) and type(p.get('step')) is int and
            0<=p['step']<=256 and isinstance(p.get('completed'),list) and len(p['completed'])==p['arm'] and
            [x['arm'] for x in p['completed']]==[a[0] for a in ARMS[:p['arm']]] and
            p.get('status') in ('RUNNING','YIELDED','PAUSED','STOPPED','COMPLETE'), 'Invalid progress')
    require(p['arm']<len(ARMS) or (p['step']==0 and p['status']=='COMPLETE'), 'Invalid final progress')


def identity_for(c, config, receipt):
    # Authorization is immutable on resume; per-invocation time budget may be shortened.
    immutable={k:v for k,v in c.items() if k != 'maxSeconds'}
    return sha(canonical({'config':immutable,'fitManifest':config['manifestSha256'],
                          'g2Candidate':receipt['candidate_sha256'],'arms':ARMS,'curve':CURVE,
                          'updates':256,'batchSize':16,'seed':20261125}))


def lease(root):
    port=15000+int(sha(os.path.normcase(str(root)).encode())[:8],16)%5000
    s=socket.socket(socket.AF_INET,socket.SOCK_STREAM)
    if hasattr(socket,'SO_EXCLUSIVEADDRUSE'): s.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
    try:
        s.bind(('127.0.0.1',port)); s.listen(1); return s
    except BaseException:
        s.close(); raise


def select_rows(rows, plan):
    result={}
    for split in ('train','validation'):
        refs=plan['splits'][split]['references']; require(len(refs)==32,'Unexpected cohort size')
        matches=[]
        for ref in refs:
            found=[r for r in rows if r['split']==split and all(r.get(k)==ref[k] for k in
                   ('record_id','decision_index','source_state_sha256','actor','value_target'))]
            require(len(found)==1 and found[0]['policy_mask'] and found[0]['value_mask'] and not found[0]['shared_genesis'] and found[0]['target_kind']=='native_search_policy-v1', 'Cohort reference mismatch')
            matches.append(found[0])
        require(len({(r['record_id'],r['decision_index']) for r in matches})==32,'Duplicate cohort row')
        result[split]=matches
    return result


def policy_target_entropy(rows):
    targets=[r['policy_target'] for r in rows if r['policy_mask']]
    return (sum(-sum(p*math.log(p) for p in target if p>0) for target in targets)/len(targets)) if targets else None


def unchanged_parameter_names(names, mode, policy_weight):
    if mode=='head_only':
        return {name for name in names if not name.startswith(('value1.','value2.'))}
    if policy_weight==0:
        return {name for name in names if name.startswith(('point1.','point2.','pass1.','pass2.'))}
    return set()


def run(c, resume, config_path, config_hash, recovery_path, recovery_hash):
    validate_config(c, require_window=True)
    require(os.environ.get('LIFELINE_SUPERVISOR_ATTEMPT','').isdigit() and int(os.environ['LIFELINE_SUPERVISOR_ATTEMPT'])>0,
            'Supervisor launch marker required; marker alone is not supervision')
    root=Path(c['runRoot']).resolve(strict=True)
    require(any(base.resolve() in root.parents for base in (REPO/'working/tmp',REPO/'working/local_artifacts')), 'Run root outside local artifacts')
    if control_status(root): return 75
    started=time.monotonic()
    def budget():
        return time.time()*1000<c['authorization']['deadlineEpochMs'] and time.monotonic()-started<c['maxSeconds']
    def gate():
        if control_status(root): raise ControlStop(control_status(root))
        if not budget(): raise TimeoutError('Compute window or maxSeconds expired')
    with lease(root):
        config,receipt,index=check_pins(c); gate()
        validate_recovery_receipt(recovery_path,recovery_hash,c,config_hash)
        # No torch import, model, search or gradient occurs before the new window gate.
        os.environ.setdefault('CUBLAS_WORKSPACE_CONFIG', ':4096:8')
        require(os.environ['CUBLAS_WORKSPACE_CONFIG'] in (':4096:8', ':16:8'), 'Invalid deterministic CUDA configuration')
        import torch
        import train_native_policy_value_v2 as trainer
        import native_policy_value_core_v1 as core
        import native_value_study_cohort_v1 as cohort
        gate(); torch.set_num_threads(1); torch.use_deterministic_algorithms(True)
        request={**config,'preparedIndexPath':str(FIT/'prepared-index.json'),
                 'preparedIndexSha256':c['preparedIndexSha256'],'config':config['fit'],
                 'sourceHashes':{k:v for k,v in receipt['source_hashes'].items() if not Path(k).is_absolute()}}
        trainer.validate_source_hashes(request['sourceHashes']); gate()
        _,rows,paths=trainer.validate_dataset(request,config['fit']); gate()
        require(len(rows)==2343,'Unexpected full dataset size')
        plan=cohort.build_plan_from_frozen_g2(rows,config['datasetRoot'],config['runRoot'],config['manifestPath'],
             str(FIT/'prepared-index.json'),MANIFEST,c['preparedIndexSha256'])
        require(sha(canonical(plan))==c['cohortSha256'],'Fixed cohort pin mismatch')
        selected=select_rows(rows,plan); gate()
        environment={'python':sys.version,'torch':str(torch.__version__),'cuda':torch.version.cuda,
                     'device':c['device'],'cublas_workspace_config':os.environ['CUBLAS_WORKSPACE_CONFIG'],
                     'python_executable_sha256':file_hash(sys.executable),
                     'gpu':torch.cuda.get_device_name(0) if c['device']=='cuda' else None,
                     'cudnn':torch.backends.cudnn.version()}
        identity=sha(canonical({'study':identity_for(c,config,receipt),'environment':environment,
                               'recovery_receipt_sha256':recovery_hash})); cp=root/'checkpoint.json'; progress=root/'progress.json'
        def check_inputs():
            gate(); validate_config(c,require_window=True); require(file_hash(config_path)==config_hash,'Study config changed'); check_pins(c); trainer.validate_source_hashes(request['sourceHashes'])
            require(file_hash(recovery_path)==recovery_hash, 'Runtime recovery receipt changed')
            for p,h in paths.items(): require(file_hash(p)==h,'Input evidence drift: '+str(p))
        parent=read_json(config['parentCandidatePath']); device=core.device_for(c['device'])
        p={'schema':SCHEMA,'identity':identity,'arm':0,'step':0,'completed':[],'curve':[], 'status':'RUNNING','environment':environment,'full_validation_parent':None,'progress_units':0}
        committed,state=load_committed_progress(root,identity,resume)
        if committed is not None: p=committed
        # Checkpoint is authoritative when interruption preceded progress replacement.
        p['progress_units']=p['arm']*256+p['step']
        if cp.exists(): atomic(progress,canonical({**p,'integrity':sha(canonical(p))}))
        if p['arm']==len(ARMS): return 0
        def save(status, model=None, optimizer=None, generator=None):
            p['status']=status; validate_progress(p,identity); check_inputs()
            p['progress_units']=p['arm']*256+p['step']
            out=dict(p)
            if model is not None:
                raw=runtime_payload(torch,identity,p['arm'],p['step'],model,optimizer,generator,device)
                out.update(payload=base64.b64encode(raw).decode('ascii'),payload_sha256=sha(raw))
            atomic(cp,sealed(out)); atomic(progress,canonical({**p,'integrity':sha(canonical(p))}))
        def controls():
            if (root/'STOP').exists(): return 'STOPPED'
            if (root/'PAUSE').exists(): return 'PAUSED'
            if not budget(): return 'YIELDED'
            return None
        mean=sum(r['value_target'] for r in selected['train'])/32
        def evaluate(model):
            data={}
            for split,subset in selected.items():
                gate()
                with torch.no_grad(): _,m=trainer.batch_loss(model,subset,device,config['fit']['size'],'joint',1,1)
                ys=[r['value_target'] for r in subset]
                entropy=policy_target_entropy(subset)
                data[split]={'value_mse':m['value_loss'],'policy_cross_entropy':m['policy_loss'],
                    'policy_target_entropy':entropy,'policy_ce_minus_entropy':m['policy_loss']-entropy,
                    'zero_value_mse':sum(y*y for y in ys)/32,
                    'train_mean_value_mse':sum((y-mean)**2 for y in ys)/32,'rows':32}
            return data
        full_validation=[r for r in rows if r['split']=='validation']
        require(len(full_validation)==966,'Unexpected full validation cohort size')
        def evaluate_full(model):
            sums={'value':0.0,'policy':0.0}; counts={'value':0,'policy':0}; zero=constant=0.0
            for start in range(0,len(full_validation),16):
                gate(); batch=full_validation[start:start+16]
                with torch.no_grad(): _,m=trainer.batch_loss(model,batch,device,config['fit']['size'],'joint',1,1,allow_empty=True)
                for k in ('value','policy'):
                    n=m[k+'_count']; counts[k]+=n
                    if n: sums[k]+=n*m[k+'_loss']
                for r in batch:
                    if r['value_mask']:
                        y=r['value_target']; zero+=y*y; constant+=(y-mean)**2
            return {'rows':len(full_validation),'value_count':counts['value'],'policy_count':counts['policy'],
                    'value_mse':sums['value']/counts['value'],'policy_cross_entropy':sums['policy']/counts['policy'],
                    'policy_target_entropy':policy_target_entropy(full_validation),
                    'policy_ce_minus_entropy':sums['policy']/counts['policy']-policy_target_entropy(full_validation),
                    'zero_value_mse':zero/counts['value'],'train_mean_value_mse':constant/counts['value']}
        while p['arm']<len(ARMS):
            gate(); name,mode,lr,pw,vw=ARMS[p['arm']]
            torch.manual_seed(20261125)
            if device.type=='cuda': torch.cuda.manual_seed_all(20261125)
            model=core.NativePolicyValue(); trainer.load_parent_candidate(parent,model,config['fit']); model.to(device)
            params=dict(model.named_parameters())
            frozen={k:v.detach().clone() for k,v in params.items() if k in unchanged_parameter_names(params,mode,pw)}
            def assert_frozen():
                require(all(torch.equal(params[k],v) for k,v in frozen.items()), 'Frozen or unused parameters changed')
            if mode=='head_only':
                for k,v in params.items(): v.requires_grad_(k in core.VALUE_KEYS)
            active=[v for v in params.values() if v.requires_grad]; optimizer=torch.optim.Adam(active,lr=lr)
            gen=torch.Generator(device='cpu').manual_seed(20261126)
            if state is not None:
                restore_runtime(torch,trainer,state,identity,p['arm'],p['step'],model,optimizer,active,gen,device)
                assert_frozen()
                state=None
            else:
                require(p['step']==0 and not p['curve'],'Missing in-progress checkpoint')
                p['curve'].append({'update':0,**evaluate(model)})
                if p['full_validation_parent'] is None: p['full_validation_parent']=evaluate_full(model)
                save('RUNNING',model,optimizer,gen)
            while p['step']<256:
                status=controls()
                if status:
                    # Saving at an exhausted deadline must never perform numerical work.
                    if status=='YIELDED': raise TimeoutError('Budget expired')
                    save(status,model,optimizer,gen); return 75
                ids=torch.randint(32,(16,),generator=gen).tolist(); batch=[selected['train'][i] for i in ids]
                optimizer.zero_grad(set_to_none=True)
                loss,_=trainer.batch_loss(model,batch,device,config['fit']['size'],mode,pw,vw)
                loss.backward(); require(all(x.grad is None or bool(torch.isfinite(x.grad).all()) for x in active),'Nonfinite gradients')
                optimizer.step(); require(all(bool(torch.isfinite(x).all()) for x in active),'Nonfinite weights')
                assert_frozen()
                p['step']+=1
                if p['step'] in CURVE: p['curve'].append({'update':p['step'],**evaluate(model)})
                save('RUNNING',model,optimizer,gen)
            full_metrics=evaluate_full(model)
            p=finish_arm(p,{'arm':name,'mode':mode,'learning_rate':lr,'policy_weight':pw,
                           'value_weight':vw,'curve':p['curve'],'full_validation':full_metrics})
            save('COMPLETE' if p['arm']==len(ARMS) else 'RUNNING')
        return 0


def main():
    ap=argparse.ArgumentParser(); ap.add_argument('--config',required=True); ap.add_argument('--config-sha256',required=True); ap.add_argument('--check',action='store_true'); ap.add_argument('--resume',action='store_true')
    ap.add_argument('--recovery-receipt'); ap.add_argument('--recovery-sha256')
    args=ap.parse_args(); require(Path(args.config).is_absolute() and hash_ok(args.config_sha256) and file_hash(args.config)==args.config_sha256,'Study config byte pin mismatch'); c=read_json(args.config); active=validate_config(c)
    if args.check:
        config,receipt,_=check_pins(c)
        print(json.dumps({'status':'CHECKED_NO_TORCH','window_active':active,'identity':identity_for(c,config,receipt),
                          'cohort_sha256':c['cohortSha256'],'numerical_and_recovery_tests':'NOT_RUN'})); return 0
    validate_config(c,require_window=True)
    if control_status(c['runRoot']): return 75
    require(args.recovery_receipt and args.recovery_sha256, 'Real runtime recovery receipt is required before study')
    validate_recovery_receipt(args.recovery_receipt,args.recovery_sha256,c,args.config_sha256)
    try:
        return run(c,args.resume,args.config,args.config_sha256,args.recovery_receipt,args.recovery_sha256)
    except (TimeoutError,ControlStop) as exc:
        cp=Path(c['runRoot'])/'checkpoint.json'
        if cp.exists():
            with lease(Path(c['runRoot']).resolve()):
                saved=unseal(cp.read_bytes()); saved.pop('payload',None); saved.pop('payload_sha256',None)
                saved['status']=str(exc) if isinstance(exc,ControlStop) else 'YIELDED'
                saved['progress_units']=saved['arm']*256+saved['step']
                atomic(Path(c['runRoot'])/'progress.json',canonical({**saved,'integrity':sha(canonical(saved))}))
        return 75


if __name__=='__main__':
    try: sys.exit(main())
    except Exception as exc:
        print(json.dumps({'status':'ERROR','error':str(exc)}),file=sys.stderr); sys.exit(78)
