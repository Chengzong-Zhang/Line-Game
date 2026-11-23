"""Bounded supervised process-crash recovery proof; no production training.

--check and --prepare-job are standard-library-only. Numerical work requires a
new authorized window and the existing generic supervisor. A proof worker uses
real child process exits at checkpoint boundaries; no candidate is exported.
"""
import argparse
import base64
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import tempfile
import uuid

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('study_runner',HERE/'run_native_value_fit_study_v1.py')
study=importlib.util.module_from_spec(spec);spec.loader.exec_module(study)
SUPERVISOR=HERE/'supervise-ai-experiment-20261122.mjs'
SCHEMA='lifeline-value-study-process-recovery-proof-v1'
ARMS=(0,2,3)
MAX_SECONDS=600


def req(ok,msg): study.require(ok,msg)


def gate(c,config_path,config_hash,proof_root,end=None):
    study.validate_config(c,require_window=True)
    req(study.file_hash(config_path)==config_hash,'Config changed')
    req(study.control_status(c['runRoot']) is None and study.control_status(proof_root) is None,'Paused or stopped')
    if end is not None and time.monotonic()>=end: raise TimeoutError('Proof budget expired')


def check_config(path,config_hash,require_window=False):
    req(Path(path).is_absolute() and study.hash_ok(config_hash) and study.file_hash(path)==config_hash,'Invalid config pin')
    c=study.read_json(path);study.validate_config(c,require_window=require_window);study.check_pins(c)
    return c


def proof_root(c):
    root=Path(c['runRoot']).resolve(strict=True)
    req(any(p.resolve() in root.parents for p in (study.REPO/'working/tmp',study.REPO/'working/local_artifacts')),'Invalid run root')
    return root/'process-recovery-proof'


def job_prepare(c,config_path,config_hash,python,node):
    req(os.name=='nt','Process proof supports the Windows supervisor guardian only')
    root=proof_root(c);root.mkdir(exist_ok=True)
    gate(c,config_path,config_hash,root)
    py=Path(python).resolve(strict=True); nd=Path(node).resolve(strict=True)
    req(py.is_file() and nd.is_file(),'Python or node executable missing')
    existing=study.read_json(study.FIT/'job.json')
    paths={str(Path(x).resolve(strict=True)) for x in existing['identity_files']}
    paths.update(str(Path(p).resolve(strict=True)) for p in [__file__,SUPERVISOR,config_path,py,
                 c['authorization']['windowPath'],c['authorization']['approvalPath'],c['cohortPath'],study.DEFINITION,nd])
    paths.update(str(p.resolve(strict=True)) for p in study.sources().values())
    path=root/'job.json'
    previous=study.read_json(path) if path.exists() else None
    deadline=previous['absolute_deadline_epoch_ms'] if previous else min(c['authorization']['deadlineEpochMs'],int(time.time()*1000)+MAX_SECONDS*1000)
    duration=previous['max_wall_seconds'] if previous else min(MAX_SECONDS,(deadline-int(time.time()*1000))/1000)
    req(int(time.time()*1000)<deadline<=c['authorization']['deadlineEpochMs'] and deadline-int(time.time()*1000)<=MAX_SECONDS*1000, 'Proof job deadline invalid')
    req(duration>0,'No proof time left')
    job={'schema':'lifeline-supervised-job-v1','cwd':str(study.REPO),'run_root':str(root),
         'command':[str(py),str(Path(__file__).resolve()),'--worker','--config',config_path,
                    '--config-sha256',config_hash,'--deadline-ms',str(deadline)],
         'identity_files':sorted(paths),'max_wall_seconds':duration,'absolute_deadline_epoch_ms':deadline,
         'worker_wall_seconds':duration,'max_restarts':2,'max_no_progress_exits':2,'poll_ms':1000,'stop_grace_seconds':5}
    raw=study.canonical(job)
    req(not path.exists() or path.read_bytes()==raw,'Existing proof job differs; preserve it')
    if not path.exists():
        with path.open('xb') as f: f.write(raw);f.flush();os.fsync(f.fileno())
    return {'status':'PROOF_JOB_PREPARED_NOT_STARTED','job':str(path),'job_sha256':study.file_hash(path),'deadline_ms':deadline,
            'supervisor_command':[str(nd),str(SUPERVISOR),'--job',str(path),'--detach']}


def write_progress(root,identity,completed,status):
    p={'schema':SCHEMA,'identity':identity,'status':status,'progress_units':len(completed),'completed':completed}
    study.atomic(root/'checkpoint.json',study.sealed(p))
    study.atomic(root/'progress.json',study.canonical({**p,'integrity':study.sha(study.canonical(p))}))


def read_progress(root,identity):
    cp=root/'checkpoint.json'; pp=root/'progress.json'
    if not cp.exists():
        req(not pp.exists(),'Progress exists without checkpoint');return []
    p=study.unseal(cp.read_bytes())
    req(p.get('schema')==SCHEMA and p.get('identity')==identity and isinstance(p.get('completed'),list)
        and p.get('progress_units')==len(p['completed']) and p.get('status') in ('RUNNING','COMPLETE'), 'Invalid proof checkpoint')
    if pp.exists():
        q=study.read_json(pp);seal=q.pop('integrity',None)
        req(seal==study.sha(study.canonical(q)) and q.get('identity')==identity
            and type(q.get('progress_units')) is int and 0<=q['progress_units']<=len(p['completed']), 'Invalid proof progress')
    return p['completed']


def worker_fault_boundary(root,identity,done,attempt):
    marker=root/'worker-fault-injected.json'
    if marker.exists():
        f=study.unseal(marker.read_bytes())
        req(f.get('schema')==SCHEMA and f.get('identity')==identity and f.get('completed_units')==1 and
            done and f.get('first_case_sha256')==study.sha(study.canonical(done[0])) and
            type(f.get('attempt')) is int and attempt>f['attempt'], 'Worker restart marker mismatch')
        return f
    if done:
        req(len(done)==1,'Missing first-case worker fault marker')
        f={'schema':SCHEMA,'identity':identity,'attempt':attempt,'completed_units':1,
           'first_case_sha256':study.sha(study.canonical(done[0]))}
        study.atomic(marker,study.sealed(f))
        os._exit(19)
    return None


def after_case_boundary(root,identity,done,attempt,worker_fault_record):
    if len(done)==1 and worker_fault_record is None:
        return worker_fault_boundary(root,identity,done,attempt)
    return worker_fault_record


def supervisor_evidence(root,identity,cases,supervisor):
    fault=study.unseal((root/'worker-fault-injected.json').read_bytes())
    n=fault.get('attempt')
    req(fault.get('schema')==SCHEMA and fault.get('identity')==identity and
        fault.get('completed_units')==1 and type(n) is int and n>0 and cases and
        fault.get('first_case_sha256')==study.sha(study.canonical(cases[0])), 'Worker fault evidence mismatch')
    ex=study.read_json(root/f'worker-{n}.exit.json')
    next_launch=study.read_json(root/f'worker-{n+1}.launch.json')
    req(ex.get('attempt')==n and ex.get('exit_code')==19 and ex.get('cancelled') is None and
        ex.get('identity')==supervisor.get('identity') and next_launch.get('attempt')==n+1 and
        next_launch.get('identity')==supervisor.get('identity'), 'Missing real supervisor restart receipts')
    events=[json.loads(line) for line in (root/'supervisor-events.jsonl').read_text(encoding='utf-8').splitlines()]
    exits=[i for i,x in enumerate(events) if x.get('type')=='WORKER_EXIT' and x.get('attempt')==n
           and x.get('code')==19 and x.get('progress_units',0)>=1]
    req(exits and any(x.get('type')=='WORKER_START' and x.get('attempt')==n+1 and
                      x.get('progress_units',0)>=1 for x in events[exits[-1]+1:]), 'Missing supervisor restart event')
    return fault


def numeric_child(args,c):
    root=proof_root(c)
    req(type(args.deadline_ms) is int and args.deadline_ms<=c['authorization']['deadlineEpochMs'], 'Missing child absolute deadline')
    end=time.monotonic()+max(0,min(args.max_seconds,MAX_SECONDS,(args.deadline_ms-time.time()*1000)/1000))
    def guard(): gate(c,args.config,args.config_sha256,root,end)
    guard();req(os.environ.get('LIFELINE_VALUE_PROOF_PARENT')==args.config_sha256,'Missing proof parent')
    os.environ.setdefault('CUBLAS_WORKSPACE_CONFIG',':4096:8')
    req(os.environ['CUBLAS_WORKSPACE_CONFIG'] in (':4096:8',':16:8'),'Invalid CUDA determinism config')
    import torch
    import train_native_policy_value_v2 as trainer
    import native_policy_value_core_v1 as core
    torch.set_num_threads(1);torch.use_deterministic_algorithms(True)
    guard();req(study.file_hash(args.snapshot)==args.snapshot_sha256,'Snapshot changed')
    snapshot=study.read_json(args.snapshot); rows=snapshot['rows'];fit=snapshot['fit'];parent=snapshot['parent']
    device=core.device_for(args.device);arm_index=args.arm;name,mode,lr,pw,vw=study.ARMS[arm_index]
    identity=study.sha(study.canonical({'schema':SCHEMA,'config':args.config_sha256,'device':args.device,'arm':arm_index}))
    case=Path(args.case).resolve(strict=True);req(root.resolve() in case.parents,'Case outside proof root')
    torch.manual_seed(20261125)
    if device.type=='cuda':torch.cuda.manual_seed_all(20261125)
    model=core.NativePolicyValue();trainer.load_parent_candidate(parent,model,fit);model.to(device)
    if mode=='head_only':
        for k,v in model.named_parameters():v.requires_grad_(k in core.VALUE_KEYS)
    active=[v for v in model.parameters() if v.requires_grad];opt=torch.optim.Adam(active,lr=lr)
    gen=torch.Generator(device='cpu').manual_seed(20261126)
    cp=case/'checkpoint.json';progress=case/'progress.json'
    if args.phase=='resume':
        p,raw=study.load_committed_progress(case,identity,True)
        req(p is not None and raw is not None and p['step'] in (3,4),'Missing interrupted checkpoint')
        study.restore_runtime(torch,trainer,raw,identity,arm_index,p['step'],model,opt,active,gen,device)
        start=p['step']
    else:
        req(not cp.exists() and not progress.exists(),'Case already initialized');start=0
    def save(step, write_progress=True):
        guard();raw=study.runtime_payload(torch,identity,arm_index,step,model,opt,gen,device)
        p={'schema':study.SCHEMA,'identity':identity,'arm':arm_index,'step':step,
           'completed':[{'arm':a[0]} for a in study.ARMS[:arm_index]],'curve':[],
           'status':'RUNNING','progress_units':arm_index*256+step}
        study.atomic(cp,study.sealed({**p,'payload':base64.b64encode(raw).decode(),'payload_sha256':study.sha(raw)}))
        if write_progress: study.atomic(progress,study.canonical({**p,'integrity':study.sha(study.canonical(p))}))
    for step in range(start+1,9):
        guard();idx=torch.randint(32,(16,),generator=gen).tolist();opt.zero_grad(set_to_none=True)
        loss,_=trainer.batch_loss(model,[rows[i] for i in idx],device,fit['size'],mode,pw,vw)
        loss.backward();opt.step()
        if args.phase in ('crash-before','crash-after') and step==3: save(step)
        if args.phase=='crash-before' and step==4: os._exit(19)
        if args.phase=='crash-after' and step==4:
            save(step,write_progress=False);os._exit(19)
    guard();raw=study.runtime_payload(torch,identity,arm_index,8,model,opt,gen,device)
    out=case/'result.bin';req(not out.exists(),'Result already exists')
    with out.open('xb') as f:f.write(raw);f.flush();os.fsync(f.fileno())
    return 0


def worker(args,c):
    req(os.name=='nt','Process proof supports the Windows supervisor guardian only')
    root=proof_root(c)
    gate(c,args.config,args.config_sha256,root)
    # Serialize against the study itself before importing torch or loading data.
    with study.lease(Path(c['runRoot']).resolve(strict=True)):
        return worker_locked(args,c)


def worker_locked(args,c):
    root=proof_root(c);req(root.is_dir(),'Prepare proof job first')
    req(os.environ.get('LIFELINE_SUPERVISOR_ATTEMPT','').isdigit() and int(os.environ['LIFELINE_SUPERVISOR_ATTEMPT'])>0,'Supervisor required')
    req(type(args.deadline_ms) is int and 0<args.deadline_ms-int(time.time()*1000)<=MAX_SECONDS*1000 and
        args.deadline_ms<=c['authorization']['deadlineEpochMs'],'Invalid proof deadline')
    end=time.monotonic()+min(MAX_SECONDS,(args.deadline_ms-time.time()*1000)/1000)
    def guard(): gate(c,args.config,args.config_sha256,root,end)
    guard();os.environ.setdefault('CUBLAS_WORKSPACE_CONFIG',':4096:8')
    req(os.environ['CUBLAS_WORKSPACE_CONFIG'] in (':4096:8',':16:8'),'Invalid CUDA determinism config')
    import torch
    import train_native_policy_value_v2 as trainer
    import native_value_study_cohort_v1 as cohort
    config,receipt,_=study.check_pins(c)
    request={**config,'preparedIndexPath':str(study.FIT/'prepared-index.json'),
        'preparedIndexSha256':c['preparedIndexSha256'],'config':config['fit'],
        'sourceHashes':{k:v for k,v in receipt['source_hashes'].items() if not Path(k).is_absolute()}}
    trainer.validate_source_hashes(request['sourceHashes']);guard()
    _,rows,pins=trainer.validate_dataset(request,config['fit']);guard()
    plan=cohort.build_plan_from_frozen_g2(rows,config['datasetRoot'],config['runRoot'],config['manifestPath'],
        str(study.FIT/'prepared-index.json'),study.MANIFEST,c['preparedIndexSha256'])
    req(study.sha(study.canonical(plan))==c['cohortSha256'],'Cohort changed')
    selected=study.select_rows(rows,plan)['train']
    snap={'rows':selected,'fit':config['fit'],'parent':study.read_json(config['parentCandidatePath'])}
    raw=study.canonical(snap);snapshot=root/'snapshot.json'
    req(not snapshot.exists() or snapshot.read_bytes()==raw,'Snapshot differs')
    if not snapshot.exists():study.atomic(snapshot,raw)
    sh=study.file_hash(snapshot)
    identity=study.sha(study.canonical({'schema':SCHEMA,'config':args.config_sha256,'source':study.file_hash(__file__),
                                      'snapshot':sh,'deadline':args.deadline_ms}))
    devices=['cpu','cuda'] if c['device']=='cuda' else ['cpu']
    cases=[(dev,arm,fault) for dev in devices for arm in ARMS for fault in ('before','after')]
    with study.lease(root):
        done=read_progress(root,identity)
        req([x['case'] for x in done]==[list(x) for x in cases[:len(done)]],'Completed proof cases changed')
        for entry in done:
            for kind in ('clean','resume'):
                output=Path(entry[kind+'_result_path']).resolve(strict=True)
                req(root.resolve() in output.parents and study.file_hash(output)==entry[kind+'_result_sha256'],
                    'Completed proof output changed')
        write_progress(root,identity,done,'RUNNING')
        worker_fault_record=worker_fault_boundary(root,identity,done,int(os.environ['LIFELINE_SUPERVISOR_ATTEMPT']))
        def equal(a,b):
            if isinstance(a,torch.Tensor):return isinstance(b,torch.Tensor) and torch.equal(a,b)
            if type(a) is not type(b):return False
            if isinstance(a,dict):return a.keys()==b.keys() and all(equal(a[k],b[k]) for k in a)
            if isinstance(a,(list,tuple)):return len(a)==len(b) and all(equal(x,y) for x,y in zip(a,b))
            return a==b
        for dev,arm,child_fault in cases[len(done):]:
            guard();attempt=root/('case-'+dev+'-'+str(arm)+'-'+child_fault+'-'+uuid.uuid4().hex);attempt.mkdir()
            clean=attempt/'clean';crash=attempt/'crash';clean.mkdir();crash.mkdir()
            base=[sys.executable,str(Path(__file__).resolve()),'--child','--config',args.config,
                  '--config-sha256',args.config_sha256,'--device',dev,'--arm',str(arm),
                  '--snapshot',str(snapshot),'--snapshot-sha256',sh,'--deadline-ms',str(args.deadline_ms)]
            env={**os.environ,'LIFELINE_VALUE_PROOF_PARENT':args.config_sha256}
            def invoke(case,phase,expected):
                guard();seconds=min(end-time.monotonic(),(c['authorization']['deadlineEpochMs']-time.time()*1000)/1000)
                req(seconds>0,'No time for child')
                command=base+['--case',str(case),'--phase',phase,'--max-seconds',str(seconds)]
                proc=subprocess.Popen(command,cwd=str(study.REPO),env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
                try: out,err=proc.communicate(timeout=seconds)
                except subprocess.TimeoutExpired:
                    proc.kill();proc.communicate();raise TimeoutError('Proof child timed out')
                req(proc.returncode==expected,'Proof child exit '+str(proc.returncode)+' expected '+str(expected)+': '+err.decode('utf-8','replace')[-800:])
            invoke(clean,'clean',0);invoke(crash,'crash-'+child_fault,19)
            cp_before=study.unseal((crash/'checkpoint.json').read_bytes())
            prior=study.read_json(crash/'progress.json')
            req(cp_before.get('step')==(3 if child_fault=='before' else 4) and prior.get('step')==3,
                'Crash was not at the expected commit boundary')
            invoke(crash,'resume',0)
            guard();a=torch.load(clean/'result.bin',map_location='cpu',weights_only=True)
            b=torch.load(crash/'result.bin',map_location='cpu',weights_only=True)
            req(equal(a,b),'Resumed model/Adam/RNG differs from clean eight-step control')
            # Production boundary metadata: completion must advance to next arm and discard payload.
            i=study.ARMS[arm][0];p={'schema':study.SCHEMA,'identity':'boundary','arm':arm,'step':256,
              'completed':[{'arm':v[0]} for v in study.ARMS[:arm]],'curve':[],'status':'RUNNING','progress_units':(arm+1)*256}
            boundary=study.finish_arm(p,{'arm':i,'proof_only':True});d=attempt/'boundary';d.mkdir()
            study.atomic(d/'checkpoint.json',study.sealed(boundary))
            study.atomic(d/'progress.json',study.canonical({**p,'integrity':study.sha(study.canonical(p))}))
            loaded,blob=study.load_committed_progress(d,'boundary',True)
            req(loaded['arm']==arm+1 and loaded['step']==0 and blob is None and
                [x['arm'] for x in loaded['completed']]==[x[0] for x in study.ARMS[:arm+1]],'Arm boundary lost')
            done.append({'case':[dev,arm,child_fault],'crash_exit':19,'resume_equal':True,'arm_boundary':True,
                         'clean_result_path':str(clean/'result.bin'),'resume_result_path':str(crash/'result.bin'),
                         'clean_result_sha256':study.file_hash(clean/'result.bin'),'resume_result_sha256':study.file_hash(crash/'result.bin')})
            guard();write_progress(root,identity,done,'RUNNING')
            worker_fault_record=after_case_boundary(root,identity,done,int(os.environ['LIFELINE_SUPERVISOR_ATTEMPT']),worker_fault_record)
        req(worker_fault_record is not None,'Supervisor worker restart was not observed')
        guard();study.check_pins(c);trainer.validate_source_hashes(request['sourceHashes'])
        for path,h in pins.items():req(study.file_hash(path)==h,'Source evidence changed')
        proof={'schema':SCHEMA,'status':'PASS_PROCESS_RECOVERY','config_sha256':args.config_sha256,
               'source_sha256':c['sourceSha256'],'proof_source_sha256':study.file_hash(__file__),
               'device':c['device'],'cohort_canonical_sha256':c['cohortSha256'],
               'window_sha256':c['authorization']['windowSha256'],'completed_epoch_ms':int(time.time()*1000),
               'cases':done,'worker_fault':worker_fault_record,'worker_identity':identity,'job_sha256':study.file_hash(root/'job.json'),
               'scope':'Real child exits and restarts; eight updates per run; no candidate.'}
        persist_receipt(root/'process-recovery-receipt.json',proof,c['authorization'])
        write_progress(root,identity,done,'COMPLETE')
    return 0


def persist_receipt(path,proof,authorization):
    if path.exists():
        old=study.unseal(path.read_bytes())
        req({k:v for k,v in old.items() if k!='completed_epoch_ms'}==
            {k:v for k,v in proof.items() if k!='completed_epoch_ms'},'Existing proof receipt differs')
        req(type(old.get('completed_epoch_ms')) is int and
            authorization['startEpochMs']<=old['completed_epoch_ms']<authorization['deadlineEpochMs'],
            'Invalid existing proof receipt time')
    else: study.atomic(path,study.sealed(proof))


def validate_receipt(path, expected_hash, config, config_hash):
    req(Path(path).is_absolute() and study.hash_ok(expected_hash) and study.file_hash(path)==expected_hash,
        'Process recovery receipt byte mismatch')
    r=study.unseal(Path(path).read_bytes())
    req(r.get('schema')==SCHEMA and r.get('status')=='PASS_PROCESS_RECOVERY' and
        r.get('config_sha256')==config_hash and r.get('device')==config['device'] and
        r.get('cohort_canonical_sha256')==config['cohortSha256'] and
        r.get('window_sha256')==config['authorization']['windowSha256'] and
        r.get('source_sha256')==config['sourceSha256'] and
        r.get('proof_source_sha256')==study.file_hash(__file__), 'Process receipt identity mismatch')
    devices=['cpu','cuda'] if config['device']=='cuda' else ['cpu']
    expected=[[d,a,f] for d in devices for a in ARMS for f in ('before','after')]
    cases=r.get('cases')
    req(isinstance(cases,list) and len(cases)==len(expected) and
        [x.get('case') for x in cases]==expected and all(
          x.get('crash_exit')==19 and x.get('resume_equal') is True and x.get('arm_boundary') is True and
          study.hash_ok(x.get('clean_result_sha256')) and study.hash_ok(x.get('resume_result_sha256')) for x in cases),
        'Incomplete process-crash recovery evidence')
    root=proof_root(config)
    for case in cases:
        for kind in ('clean','resume'):
            output=Path(case[kind+'_result_path']).resolve(strict=True)
            req(root.resolve() in output.parents and study.file_hash(output)==case[kind+'_result_sha256'],
                'Completed proof result changed')
    req(Path(path).resolve()==(root/'process-recovery-receipt.json').resolve() and
        study.file_hash(root/'job.json')==r.get('job_sha256'),'Unexpected proof receipt/job path')
    job=study.read_json(root/'job.json'); cmd=job.get('command',[])
    req(len(cmd)>=7 and Path(cmd[1]).resolve()==Path(__file__).resolve() and '--worker' in cmd and
        '--config-sha256' in cmd and cmd[cmd.index('--config-sha256')+1]==config_hash and
        str(root)==job.get('run_root') and str(Path(__file__).resolve()) in job.get('identity_files',[]),
        'Proof job mismatch')
    sup=study.read_json(root/'supervisor-state.json'); seal=sup.pop('integrity',None)
    raw=json.dumps(sup,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode('utf-8')
    req(seal==study.sha(raw) and sup.get('schema')=='lifeline-supervisor-state-v1' and
        sup.get('status')=='COMPLETE' and sup.get('worker_identity')==r.get('worker_identity') and
        sup.get('progress_units')==len(expected), 'Supervisor proof is not complete')
    req(supervisor_evidence(root,r['worker_identity'],cases,sup)==r.get('worker_fault'), 'Worker fault receipt mismatch')
    t=r.get('completed_epoch_ms')
    req(type(t) is int and config['authorization']['startEpochMs']<=t<config['authorization']['deadlineEpochMs']
        and t<=int(time.time()*1000),'Invalid process receipt completion time')
    return r


def self_test():
    import ast
    ast.parse(Path(__file__).read_text(encoding='utf-8'))
    req('torch' not in sys.modules,'Self-test imported torch')
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp);identity='fixture'
        write_progress(root,identity,[{'case':['cpu',0,'before']}],'RUNNING')
        req(read_progress(root,identity)==[{'case':['cpu',0,'before']}],'Committed proof state lost')
        p=study.read_json(root/'progress.json');p['progress_units']=2
        study.atomic(root/'progress.json',study.canonical(p))
        try: read_progress(root,identity)
        except ValueError: pass
        else: raise AssertionError('Corrupt progress accepted')
        injection_dir=root/'injection';injection_dir.mkdir()
        unit={'case':['cpu',0,'before'],'resume_equal':True}
        old_exit=os._exit
        def fake_exit(code): raise SystemExit(code)
        try:
            os._exit=fake_exit
            try: after_case_boundary(injection_dir,identity,[unit],1,None)
            except SystemExit as exc: req(exc.code==19,'Unexpected injected worker exit')
            else: raise AssertionError('First completed case failed to inject worker exit')
        finally: os._exit=old_exit
        req((injection_dir/'worker-fault-injected.json').exists(),'Worker fault marker absent')

        f={'schema':SCHEMA,'identity':identity,'attempt':1,'completed_units':1,
           'first_case_sha256':study.sha(study.canonical(unit))}
        study.atomic(root/'worker-fault-injected.json',study.sealed(f))
        req(worker_fault_boundary(root,identity,[unit],2)==f,'Restart did not retain completed case')
        for name,record in [('worker-1.exit.json',{'attempt':1,'exit_code':19,'cancelled':None,'identity':'sup'}),
                            ('worker-2.launch.json',{'attempt':2,'identity':'sup'})]:
            (root/name).write_bytes(study.canonical(record))
        events=[{'type':'WORKER_EXIT','attempt':1,'code':19,'progress_units':1},
                {'type':'WORKER_START','attempt':2,'progress_units':1}]
        (root/'supervisor-events.jsonl').write_text(''.join(json.dumps(x)+'\n' for x in events),encoding='utf-8')
        req(supervisor_evidence(root,identity,[unit],{'identity':'sup'})==f,'Supervisor restart evidence rejected')
        events[1]['progress_units']=0
        (root/'supervisor-events.jsonl').write_text(''.join(json.dumps(x)+'\n' for x in events),encoding='utf-8')
        try: supervisor_evidence(root,identity,[unit],{'identity':'sup'})
        except ValueError: pass
        else: raise AssertionError('Restart without prior progress accepted')
        durable=root/'durable-receipt.json'; authorization={'startEpochMs':10,'deadlineEpochMs':100}
        body={'completed_epoch_ms':20,'evidence':'fixed'}
        persist_receipt(durable,body,authorization);before=durable.read_bytes()
        persist_receipt(durable,{**body,'completed_epoch_ms':30},authorization)
        req(durable.read_bytes()==before,'Existing receipt was overwritten')
        try: persist_receipt(durable,{**body,'evidence':'changed'},authorization)
        except ValueError: pass
        else: raise AssertionError('Changed completed receipt accepted')
        fake=root/'invalid-receipt.json';fake.write_bytes(study.sealed({'schema':SCHEMA,'status':'INVALID'}))
        try: validate_receipt(str(fake),study.file_hash(fake),{},'0'*64)
        except (ValueError,KeyError): pass
        else: raise AssertionError('Invalid process receipt accepted')
        req('torch' not in sys.modules,'Self-test imported torch')
    return {'status':'STDLIB_PROCESS_PROOF_TESTS_PASS','numerical_recovery':'NOT_RUN'}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--config');p.add_argument('--config-sha256')
    p.add_argument('--self-test',action='store_true')
    mode=p.add_mutually_exclusive_group(required=False)
    for x in ('check','prepare-job','worker','child'):mode.add_argument('--'+x,action='store_true')
    p.add_argument('--python');p.add_argument('--node');p.add_argument('--deadline-ms',type=int);p.add_argument('--max-seconds',type=float,default=600)
    p.add_argument('--device',choices=('cpu','cuda'));p.add_argument('--arm',type=int,choices=ARMS)
    p.add_argument('--snapshot');p.add_argument('--snapshot-sha256');p.add_argument('--case')
    p.add_argument('--phase',choices=('clean','crash-before','crash-after','resume'))
    a=p.parse_args()
    if a.self_test:
        req(not any((a.check,a.prepare_job,a.worker,a.child)),'Self-test cannot be combined with an execution mode')
        print(json.dumps(self_test()));return 0
    req(sum(bool(x) for x in (a.check,a.prepare_job,a.worker,a.child))==1 and a.config and a.config_sha256,'Choose one mode and pinned config')
    req(0<a.max_seconds<=MAX_SECONDS,'Proof max-seconds invalid')
    c=check_config(a.config,a.config_sha256,require_window=not a.check)
    if a.check:
        print(json.dumps({'status':'CHECKED_NO_TORCH','window_active':study.validate_config(c),'proof':'NOT_RUN'}));return 0
    if a.prepare_job:
        req(a.python and Path(a.python).is_absolute() and a.node and Path(a.node).is_absolute(),'Absolute Python and node executables required')
        print(json.dumps(job_prepare(c,a.config,a.config_sha256,a.python,a.node)));return 0
    if a.child:
        req(all(x is not None for x in (a.device,a.arm,a.snapshot,a.snapshot_sha256,a.case,a.phase)),'Missing child arguments')
        return numeric_child(a,c)
    req(a.deadline_ms is not None,'Worker deadline required');return worker(a,c)


if __name__=='__main__':
    try:sys.exit(main())
    except Exception as e:
        print(json.dumps({'status':'ERROR','error':str(e)}),file=sys.stderr);sys.exit(78)
