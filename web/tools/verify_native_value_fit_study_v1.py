"""Standard-library tests by default; numerical checks require a new approved window."""
import ast
import argparse
import base64
import importlib.util
import json
import os
from pathlib import Path
import socket
import sys
import subprocess
import tempfile
import time
import unittest

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('study_runner',HERE/'run_native_value_fit_study_v1.py')
study=importlib.util.module_from_spec(spec); spec.loader.exec_module(study)


def config():
    return {'schema':study.SCHEMA,'runRoot':str((HERE/'example').resolve()),'device':'cpu','maxSeconds':30,
      'cohortSha256':study.COHORT,'cohortFileSha256':study.COHORT_FILE,'cohortPath':str((HERE/'fixture').resolve()),'preparedIndexSha256':study.INDEX,
      'fitConfigSha256':'a'*64,'fitReceiptSha256':'b'*64,
      'sourceSha256':{k:'c'*64 for k in ('runner','cohort','trainer','core','verifier','process_verifier')},
      'authorization':None}


class Contracts(unittest.TestCase):
    def test_controls_and_committed_checkpoint(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); self.assertIsNone(study.control_status(root))
            (root/'PAUSE').touch(); self.assertEqual(study.control_status(root),'PAUSED')
            (root/'STOP').touch(); self.assertEqual(study.control_status(root),'STOPPED')
            p={'schema':study.SCHEMA,'identity':'fixed','arm':0,'step':4,'completed':[],
               'curve':[],'status':'RUNNING','progress_units':4}
            raw=b'opaque-runtime-fixture'
            study.atomic(root/'checkpoint.json',study.sealed({**p,'payload':base64.b64encode(raw).decode(),
                         'payload_sha256':study.sha(raw)}))
            prior={**p,'step':3,'progress_units':3}
            study.atomic(root/'progress.json',study.canonical({**prior,'integrity':study.sha(study.canonical(prior))}))
            current,payload=study.load_committed_progress(root,'fixed',True)
            self.assertEqual(current['step'],4); self.assertEqual(payload,raw)
            prior['step']=5; prior['progress_units']=5
            study.atomic(root/'progress.json',study.canonical({**prior,'integrity':study.sha(study.canonical(prior))}))
            with self.assertRaises(ValueError): study.load_committed_progress(root,'fixed',True)
            with self.assertRaises(ValueError): study.finish_arm(p,{'arm':'head_slow'})
            p['step']=256; done=study.finish_arm(p,{'arm':'head_slow'})
            self.assertEqual((done['arm'],done['step'],done['progress_units']),(1,0,256))

    def test_window(self):
        c=config(); self.assertFalse(study.validate_config(c,now_ms=study.OLD_DEADLINE+1))
        with self.assertRaises(ValueError): study.validate_config(c,require_window=True)
        with tempfile.TemporaryDirectory() as tmp:
            w=Path(tmp)/'window.json'; approval=Path(tmp)/'approval.json'; start=study.OLD_DEADLINE+1
            window={'schema':'lifeline-authorized-compute-window-v1','scope':'native-value-fit-study-v1',
                    'start_epoch_ms':start,'deadline_epoch_ms':start+36000000,'max_wall_ms':36000000}
            w.write_text(json.dumps(window),encoding='utf-8')
            permit={'schema':'lifeline-value-study-compute-approval-v1','approved':True,'training_allowed':True,
                    'paid_compute_allowed':False,'publication_allowed':False,'window_sha256':study.file_hash(w),
                    'cohort_canonical_sha256':study.COHORT,'definition_sha256':study.file_hash(study.DEFINITION),
                    'owner_reply':'Approved','approved_epoch_ms':start}
            approval.write_text(json.dumps(permit),encoding='utf-8')
            c['authorization']={'startEpochMs':start,'deadlineEpochMs':start+36000000,
                'windowPath':str(w),'windowSha256':study.file_hash(w),'approvalPath':str(approval),'approvalSha256':study.file_hash(approval)}
            self.assertTrue(study.validate_config(c,now_ms=start+1,require_window=True))
            self.assertFalse(study.validate_config(c,now_ms=start+36000000))
            c['authorization']['deadlineEpochMs']+=1
            with self.assertRaises(ValueError): study.validate_config(c)
            c['authorization']['deadlineEpochMs']-=1
            approval.write_text('{}',encoding='utf-8')
            with self.assertRaises(ValueError): study.validate_config(c)
        c=config(); c['maxSeconds']=float('nan')
        with self.assertRaises(ValueError): study.validate_config(c)
        c=config(); c['cohortSha256']='f'*64
        with self.assertRaises(ValueError): study.validate_config(c)

    def test_state_integrity_and_order(self):
        p={'schema':study.SCHEMA,'identity':'abc','arm':1,'step':16,
           'completed':[{'arm':'head_slow'}],'status':'RUNNING'}
        study.validate_progress(p,'abc'); self.assertEqual(study.unseal(study.sealed(p)),p)
        envelope=json.loads(study.sealed(p)); envelope['body']['step']=17
        with self.assertRaises(ValueError): study.unseal(study.canonical(envelope))
        p['completed'][0]['arm']='wrong'
        with self.assertRaises(ValueError): study.validate_progress(p,'abc')
        p['arm']=5; p['step']=1; p['completed']=[{'arm':a[0]} for a in study.ARMS]; p['status']='COMPLETE'
        with self.assertRaises(ValueError): study.validate_progress(p,'abc')

    def test_fake_cohort(self):
        rows=[]; plan={'splits':{}}
        for split in ('train','validation'):
            refs=[]
            for i in range(32):
                row={'split':split,'record_id':f'{split}-{i}','decision_index':i,
                  'source_state_sha256':f'state-{i}','actor':'BLACK','value_target':1,
                  'policy_mask':True,'value_mask':True,'shared_genesis':False,'target_kind':'native_search_policy-v1'}
                rows.append(row); refs.append({k:row[k] for k in ('record_id','decision_index','source_state_sha256','actor','value_target')})
            plan['splits'][split]={'references':refs}
        self.assertEqual(len(study.select_rows(rows,plan)['validation']),32)
        rows[0]['target_kind']='native_immediate_win_proof-v1'
        with self.assertRaises(ValueError): study.select_rows(rows,plan)

    def test_duplicate_lease(self):
        root=HERE/'lease-fake'; first=study.lease(root)
        try:
            with self.assertRaises(OSError): study.lease(root)
        finally: first.close()

    def test_no_torch_and_static_syntax(self):
        ast.parse((HERE/'run_native_value_fit_study_v1.py').read_text(encoding='utf-8'))
        self.assertNotIn('torch',sys.modules)
        self.assertEqual([a[0] for a in study.ARMS],['head_slow','head_fast','full_value_only','joint_equal','joint_value6'])
        self.assertEqual(study.CURVE,(0,16,64,128,256))

    def test_policy_entropy_and_unchanged_parameters(self):
        rows=[{'policy_mask':True,'policy_target':[.5,.5,0]},
              {'policy_mask':True,'policy_target':[1,0,0]},
              {'policy_mask':False,'policy_target':None}]
        self.assertAlmostEqual(study.policy_target_entropy(rows),study.math.log(2)/2)
        names={'input.weight','point1.weight','pass2.bias','value1.weight','value2.bias'}
        self.assertEqual(study.unchanged_parameter_names(names,'head_only',0),names-{'value1.weight','value2.bias'})
        self.assertEqual(study.unchanged_parameter_names(names,'joint',0),{'point1.weight','pass2.bias'})
        self.assertEqual(study.unchanged_parameter_names(names,'joint',1),set())

    def test_recovery_receipt_binding(self):
        c=config();now=int(time.time()*1000)
        c['authorization']={'startEpochMs':now-10000,'deadlineEpochMs':now+10000,'windowSha256':'d'*64}
        r={'schema':'lifeline-value-study-runtime-recovery-v1','status':'PASS_RUNTIME_RECOVERY',
           'config_sha256':'e'*64,'device':'cpu','cohort_canonical_sha256':c['cohortSha256'],
           'window_sha256':'d'*64,'source_sha256':c['sourceSha256'],'completed_epoch_ms':now-1,
           'checks':[{'device':'cpu','arm':arm,'before_checkpoint':True,'after_checkpoint':True,'arm_boundary':True}
                     for arm in ('head_slow','full_value_only','joint_equal')]}
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/'fixture-receipt.json';p.write_bytes(study.canonical(r));h=study.file_hash(p)
            self.assertEqual(study.validate_inprocess_recovery_receipt(str(p),h,c,'e'*64),r)
            with self.assertRaises(ValueError): study.validate_inprocess_recovery_receipt(str(p),h,c,'f'*64)
            r['checks'][0]['after_checkpoint']=False;p.write_bytes(study.canonical(r))
            with self.assertRaises(ValueError): study.validate_inprocess_recovery_receipt(str(p),study.file_hash(p),c,'e'*64)
            with self.assertRaises(ValueError): study.validate_inprocess_recovery_receipt(str(p),h,c,'e'*64)

    def test_inprocess_receipt_cannot_admit_study(self):
        c=config();c['sourceSha256']['process_verifier']=study.file_hash(study.sources()['process_verifier'])
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/'old-recovery.json'
            p.write_bytes(study.sealed({'schema':'lifeline-value-study-runtime-recovery-v1',
                                       'status':'PASS_RUNTIME_RECOVERY'}))
            with self.assertRaises(ValueError):
                study.validate_recovery_receipt(str(p),study.file_hash(p),c,'e'*64)
        self.assertNotIn('torch',sys.modules)


def runtime_child(c, config_hash, seconds):
    """Actual core/Adam recovery checks, exclusively inside a new approved window."""
    study.validate_config(c,require_window=True)
    root=Path(c['runRoot']).resolve(strict=True)
    study.require(study.control_status(root) is None,'Study is paused/stopped')
    config,receipt,_=study.check_pins(c)
    started=time.monotonic()
    def gate():
        study.validate_config(c,require_window=True)
        study.require(study.control_status(root) is None,'Study is paused/stopped')
        if time.monotonic()-started>=seconds: raise TimeoutError('Runtime recovery check time limit')
    gate()
    os.environ.setdefault('CUBLAS_WORKSPACE_CONFIG',':4096:8')
    import torch
    import train_native_policy_value_v2 as trainer
    import native_policy_value_core_v1 as core
    import native_value_study_cohort_v1 as cohort
    torch.set_num_threads(1); torch.use_deterministic_algorithms(True)
    request={**config,'preparedIndexPath':str(study.FIT/'prepared-index.json'),
        'preparedIndexSha256':c['preparedIndexSha256'],'config':config['fit'],
        'sourceHashes':{k:v for k,v in receipt['source_hashes'].items() if not Path(k).is_absolute()}}
    trainer.validate_source_hashes(request['sourceHashes']);gate()
    _,rows,pins=trainer.validate_dataset(request,config['fit']);gate()
    plan=cohort.build_plan_from_frozen_g2(rows,config['datasetRoot'],config['runRoot'],config['manifestPath'],
        str(study.FIT/'prepared-index.json'),study.MANIFEST,c['preparedIndexSha256'])
    study.require(study.sha(study.canonical(plan))==c['cohortSha256'],'Runtime cohort changed')
    selected=study.select_rows(rows,plan)['train']; parent=study.read_json(config['parentCandidatePath'])
    devices=['cpu','cuda'] if c['device']=='cuda' else ['cpu']
    scratch=root/'runtime-check';scratch.mkdir(exist_ok=True)
    attempt=Path(tempfile.mkdtemp(prefix='attempt-',dir=scratch));checks=[]
    def equal(a,b):
        if isinstance(a,torch.Tensor): return isinstance(b,torch.Tensor) and torch.equal(a,b)
        if type(a) is not type(b): return False
        if isinstance(a,dict): return a.keys()==b.keys() and all(equal(a[k],b[k]) for k in a)
        if isinstance(a,(list,tuple)): return len(a)==len(b) and all(equal(x,y) for x,y in zip(a,b))
        return a==b
    with study.lease(root):
        for name_device in devices:
            device=core.device_for(name_device)
            for arm_index in (0,2,3):
                gate();name,mode,lr,pw,vw=study.ARMS[arm_index]
                identity=study.sha(study.canonical({'config':config_hash,'device':name_device,'arm':name,'runtime_steps':8}))
                def init():
                    torch.manual_seed(20261125)
                    if device.type=='cuda': torch.cuda.manual_seed_all(20261125)
                    model=core.NativePolicyValue();trainer.load_parent_candidate(parent,model,config['fit']);model.to(device)
                    if mode=='head_only':
                        for k,v in model.named_parameters():v.requires_grad_(k in core.VALUE_KEYS)
                    active=[p for p in model.parameters() if p.requires_grad]
                    return model,torch.optim.Adam(active,lr=lr),torch.Generator(device='cpu').manual_seed(20261126),active
                def steps(model,opt,gen,count):
                    for _ in range(count):
                        gate();idx=torch.randint(32,(16,),generator=gen).tolist()
                        opt.zero_grad(set_to_none=True)
                        loss,_=trainer.batch_loss(model,[selected[i] for i in idx],device,config['fit']['size'],mode,pw,vw)
                        loss.backward();opt.step()
                model,opt,gen,_=init();steps(model,opt,gen,8)
                clean=torch.load(__import__('io').BytesIO(study.runtime_payload(torch,identity,arm_index,8,model,opt,gen,device)),
                                 map_location='cpu',weights_only=True)
                flags={}
                for fault in ('before_checkpoint','after_checkpoint'):
                    gate();case=attempt/(name_device+'-'+name+'-'+fault);case.mkdir()
                    model,opt,gen,_=init();steps(model,opt,gen,4)
                    raw=study.runtime_payload(torch,identity,arm_index,4,model,opt,gen,device)
                    p={'schema':study.SCHEMA,'identity':identity,'arm':arm_index,'step':4,
                       'completed':[{'arm':a[0]} for a in study.ARMS[:arm_index]],'curve':[],
                       'status':'RUNNING','progress_units':arm_index*256+4}
                    study.atomic(case/'checkpoint.json',study.sealed({**p,'payload':base64.b64encode(raw).decode(),
                                                                    'payload_sha256':study.sha(raw)}))
                    prior={**p,'step':3 if fault=='after_checkpoint' else 4,
                           'progress_units':arm_index*256+(3 if fault=='after_checkpoint' else 4)}
                    study.atomic(case/'progress.json',study.canonical({**prior,'integrity':study.sha(study.canonical(prior))}))
                    if fault=='before_checkpoint': steps(model,opt,gen,1)  # Uncommitted update is discarded.
                    restored,blob=study.load_committed_progress(case,identity,True)
                    model,opt,gen,active=init()
                    study.restore_runtime(torch,trainer,blob,identity,arm_index,restored['step'],model,opt,active,gen,device)
                    steps(model,opt,gen,8-restored['step'])
                    actual=torch.load(__import__('io').BytesIO(study.runtime_payload(torch,identity,arm_index,8,model,opt,gen,device)),
                                      map_location='cpu',weights_only=True)
                    flags[fault]=equal(clean,actual);study.require(flags[fault],'Numerical recovery mismatch')
                # Exercise actual arm-boundary metadata with the production 256 counter;
                # only eight numerical updates above are run, no full study arm is claimed.
                boundary={**p,'step':256,'progress_units':(arm_index+1)*256}
                nxt=study.finish_arm(boundary,{'arm':name,'runtime_metadata_fixture':True})
                study.atomic(case/'checkpoint.json',study.sealed(nxt))
                study.atomic(case/'progress.json',study.canonical({**boundary,'integrity':study.sha(study.canonical(boundary))}))
                loaded,blob=study.load_committed_progress(case,identity,True)
                flags['arm_boundary']=loaded['arm']==arm_index+1 and loaded['step']==0 and blob is None
                study.require(flags['arm_boundary'],'Arm-boundary recovery mismatch')
                checks.append({'device':name_device,'arm':name,**flags,'numerical_steps':8,
                               'comparison':'all model/Adam/CPU/CUDA/sampling RNG fields exact'})
        gate();study.check_pins(c);trainer.validate_source_hashes(request['sourceHashes'])
        for path,expected in pins.items(): study.require(study.file_hash(path)==expected,'Runtime input drift')
    return {'schema':'lifeline-value-study-runtime-recovery-v1','status':'PASS_RUNTIME_RECOVERY',
        'config_sha256':config_hash,'device':c['device'],'cohort_canonical_sha256':c['cohortSha256'],
        'window_sha256':c['authorization']['windowSha256'],'source_sha256':c['sourceSha256'],
        'completed_epoch_ms':int(time.time()*1000),'checks':checks,'elapsed_seconds':time.monotonic()-started,
        'scope':'Bounded actual eight-step numerical recovery plus synthetic production-counter arm-boundary metadata; no full arm or candidate.'}


def runtime_main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--runtime-check',action='store_true');parser.add_argument('--runtime-child',action='store_true')
    parser.add_argument('--config',required=True);parser.add_argument('--config-sha256',required=True)
    parser.add_argument('--out');parser.add_argument('--max-seconds',type=float,default=120)
    args=parser.parse_args()
    study.require(0<args.max_seconds<=120,'Runtime check limit must be <=120 seconds')
    study.require(study.file_hash(args.config)==args.config_sha256,'Config changed')
    c=study.read_json(args.config);study.validate_config(c,require_window=True)
    study.require(study.control_status(c['runRoot']) is None,'Study is paused/stopped');study.check_pins(c)
    if args.runtime_child:
        study.require(os.environ.get('LIFELINE_VALUE_RUNTIME_PARENT')==args.config_sha256,
                      'Internal runtime child requires its watchdog parent')
        print(json.dumps(runtime_child(c,args.config_sha256,args.max_seconds),allow_nan=False));return
    study.require(args.out and Path(args.out).is_absolute() and not Path(args.out).exists(),'Use a new absolute --out receipt')
    output=Path(args.out);root=Path(c['runRoot']).resolve(strict=True)
    study.require(root in output.resolve(strict=False).parents,'Receipt must stay under runRoot')
    seconds=min(args.max_seconds,(c['authorization']['deadlineEpochMs']-time.time()*1000)/1000)
    command=[sys.executable,str(Path(__file__).resolve()),'--runtime-child','--config',args.config,
             '--config-sha256',args.config_sha256,'--max-seconds',str(seconds)]
    env={**os.environ,'LIFELINE_VALUE_RUNTIME_PARENT':args.config_sha256}
    child=subprocess.Popen(command,cwd=str(study.REPO),env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8')
    try: stdout,stderr=child.communicate(timeout=seconds)
    except subprocess.TimeoutExpired:
        child.kill();child.communicate();raise TimeoutError('Runtime child stopped at time limit; no PASS receipt')
    study.require(child.returncode==0,'Runtime check failed: '+stderr[-1200:])
    result=json.loads(stdout);study.validate_config(c,require_window=True)
    with output.open('x',encoding='utf-8',newline='\n') as stream:stream.write(json.dumps(result,indent=2)+'\n')
    study.validate_inprocess_recovery_receipt(str(output),study.file_hash(output),c,args.config_sha256)
    print(json.dumps({'status':result['status'],'receipt':str(output),'sha256':study.file_hash(output)}))


if __name__=='__main__':
    if '--runtime-check' in sys.argv or '--runtime-child' in sys.argv: runtime_main()
    else: unittest.main(verbosity=2)
