"""Bounded G2 parent/candidate value diagnostics; no optimizer, updates or model writes.

Default: parent starts a disposable worker, enforces the shared wall deadline and
maximum duration, prints one compact JSON object.  --schema-only inspects hashes
and trajectory metadata using only the standard library; no torch import/model.
Explicit --out writes a new local report only after the worker exits cleanly.
"""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import time

REPO = Path(__file__).resolve().parents[2]
MASTER = REPO / 'working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000'
FIT = MASTER / 'generalization-loop-v4-recovery/g002/fit'
DEADLINE_MS = 1795365000000
PARENT_SHA = 'd0fcb520debee87f4952a605ba0a88e4e3d8758b8817f5e9a447622ec73a8c15'
CANDIDATE_SHA = 'bfc28d6156cc3fc835ed2fc6f18050104061cd42f30c36fd353ac9d8137f0e7a'


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def read(path):
    raw = Path(path).read_bytes()
    return raw, json.loads(raw)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def base_metadata():
    config_raw, config = read(FIT / 'config.json')
    receipt_raw, receipt = read(FIT / 'fit-receipt.json')
    index_raw, index = read(FIT / 'prepared-index.json')
    require(receipt['status'] == 'FIT_COMPLETE_NOT_ADMITTED' and receipt['completed_updates'] == 400, 'Bad fit receipt')
    require(sha(config_raw) == receipt['config_sha256'] and sha(index_raw) == receipt['prepared_index_sha256'], 'Config/index mismatch')
    require(receipt['candidate_sha256'] == CANDIDATE_SHA and receipt['parent_candidate_sha256'] == PARENT_SHA, 'Unexpected model identity')
    require(len(index['records']) == receipt['prepared_records'] == 148, 'Unexpected record count')
    require(sum(r['unit_count'] for r in index['records']) == receipt['prepared_rows'] == 2343, 'Unexpected row count')
    manifest_raw, manifest = read(config['manifestPath'])
    require(sha(manifest_raw) == receipt['manifest_sha256'] == config['manifestSha256'], 'Manifest mismatch')
    return config, receipt, index, manifest, {'config_sha256':sha(config_raw),'receipt_sha256':sha(receipt_raw),
        'index_sha256':sha(index_raw),'manifest_sha256':sha(manifest_raw),'script_sha256':sha(Path(__file__).read_bytes())}


def row_metadata(index, manifest, dataset, check_deadline):
    require(len(index['records']) == len(manifest['records']), 'Record length mismatch')
    meta, trajectory_pins, kinds = {}, {}, {}
    root = Path(dataset).resolve(strict=True)
    for item, record in zip(index['records'], manifest['records']):
        check_deadline()
        for k in ('id','split','game_group','opening_group','kind'):
            require(item[k] == record[k], 'Index record mismatch')
        ref = record['trajectory']; path = (root / ref['path']).resolve(strict=True)
        require(root in path.parents and item['trajectory_sha256'] == ref['sha256'], 'Trajectory path/identity mismatch')
        if path not in trajectory_pins:
            raw, traj = read(path)
            require(sha(raw) == ref['sha256'], 'Trajectory hash mismatch')
            trajectory_pins[path] = (ref['sha256'], traj)
        expected, traj = trajectory_pins[path]
        require(expected == ref['sha256'], 'Trajectory re-used with different hash')
        result = traj.get('result', {})
        natural = result.get('kind') == 'natural_terminal' and isinstance(traj.get('actions'), list)
        kinds[result.get('kind', 'missing')] = kinds.get(result.get('kind', 'missing'), 0) + 1
        meta[record['id']] = {'group':record['game_group'],'trajectory_sha256':ref['sha256'],
            'natural_actions':len(traj['actions']) if natural else None,'trajectory':traj}
    return meta, trajectory_pins, kinds


def distance_bucket(row, metadata):
    """Count actual recorded actions from the decision through the terminal action, inclusive."""
    item = metadata[row['record_id']]
    n, step = item['natural_actions'], row.get('decision_index')
    if n is None or type(step) is not int or not 0 <= step < n:
        return 'unknown'
    action = item['trajectory']['actions'][step]
    if action.get('before_sha256') != row.get('source_state_sha256') or action.get('actor') != row.get('actor'):
        return 'unknown'
    distance = n - step
    if distance <= 3: return '0-3'
    if distance <= 7: return '4-7'
    if distance <= 15: return '8-15'
    return '16+'


def validate_max_seconds(value):
    require(math.isfinite(value) and 0 < value <= 120, 'max-seconds must be in (0,120]')
    return value


def output_destination(path):
    destination=Path(path).resolve()
    allowed=(REPO/'working/local_artifacts').resolve(); temp=(REPO/'working/tmp').resolve()
    require(allowed in destination.parents or temp in destination.parents, 'Output must be under working/local_artifacts or working/tmp')
    return destination


def describe(items, train_constant):
    if not items: return {'count':0}
    y = [x[0] for x in items]; p = [x[1] for x in items]; n = len(items)
    target_mean = sum(y) / n; prediction_mean = sum(p) / n
    return {'count':n, 'target_mean':target_mean, 'prediction_mean':prediction_mean,
      'prediction_variance_population':sum((x-prediction_mean)**2 for x in p)/n,
      'prediction_min':min(p), 'prediction_max':max(p),
      'mse':sum((a-b)**2 for a,b in items)/n,
      'zero_mse':sum(a*a for a in y)/n,
      'train_mean_constant_mse':sum((a-train_constant)**2 for a in y)/n,
      'same_group_best_constant_mse_descriptive':sum((a-target_mean)**2 for a in y)/n}


def run_worker(device_name, remaining_seconds):
    # External parent watchdog covers imports, strict validation and each single operation.
    start = time.monotonic(); end = start + remaining_seconds
    def check_deadline():
        if time.time()*1000 >= DEADLINE_MS or time.monotonic() >= end:
            raise TimeoutError('Shared deadline or bounded diagnostic time exceeded')
    check_deadline()
    sys.path.insert(0, str(REPO / 'web/tools'))
    import torch
    import train_native_policy_value_v2 as trainer
    import native_policy_value_core_v1 as core
    config, receipt, index, manifest, binding = base_metadata(); check_deadline()
    request = {**config,'preparedIndexPath':str(FIT/'prepared-index.json'),
        'preparedIndexSha256':binding['index_sha256'],'config':config['fit'],
        'sourceHashes':{k:v for k,v in receipt['source_hashes'].items() if not Path(k).is_absolute()}}
    trainer.validate_source_hashes(request['sourceHashes']); check_deadline()
    _, rows, pins = trainer.validate_dataset(request, config['fit']); check_deadline()
    require(len(rows) == 2343, 'Strict consumer row count mismatch')
    metadata, trajectories, result_kinds = row_metadata(index, manifest, config['datasetRoot'], check_deadline)
    value_rows = [r for r in rows if r['value_mask'] and not r['shared_genesis']]
    require(all(r['record_id'] in metadata for r in value_rows), 'Unbound row')
    device = core.device_for(device_name); torch.set_num_threads(1)
    train_targets = [r['value_target'] for r in value_rows if r['split']=='train']
    require(bool(train_targets), 'No train value targets for fixed constant baseline')
    train_constant = sum(train_targets) / len(train_targets)
    predictions, gradient = {}, {}
    # Fixed first <=32 dual-target train rows by frozen dataset order, selected before predictions.
    diagnostic_rows = [r for r in rows if r['split']=='train' and r['value_mask'] and r['policy_mask'] and not r['shared_genesis']][:32]
    def make_batch(batch):
        items = [core.encoded_tensors(r['observation'],config['fit']['size'],torch.device('cpu')) for r in batch]
        return tuple(torch.cat([t[k] for t in items],dim=0).to(device) for k in range(4))
    for name, path, expected in [('parent',config['parentCandidatePath'],PARENT_SHA),('candidate',FIT/'candidate.json',CANDIDATE_SHA)]:
        check_deadline(); raw,envelope = read(path); require(sha(raw)==expected,'Candidate hash mismatch')
        model = core.NativePolicyValue(); trainer.load_parent_candidate(envelope,model,config['fit']); model.to(device).eval()
        collected=[]
        with torch.no_grad():
            for start_index in range(0,len(value_rows),32):
                check_deadline(); batch=value_rows[start_index:start_index+32]
                nodes,adj,acts,_=make_batch(batch); _,v=model(nodes,adj,acts)
                vals=v.detach().cpu().tolist(); require(all(math.isfinite(x) for x in vals),'Nonfinite prediction')
                collected.extend(zip(batch,vals))
        groups={}
        for row,pred in collected:
            split=row['split']; kind=distance_bucket(row,metadata); outcome={-1:'loss',0:'draw',1:'win'}.get(row['value_target'],'other')
            keys=[f'{split}/all',f'{split}/distance/{kind}',f'{split}/actor/{row["actor"]}',
                  f'{split}/outcome/{outcome}',f'{split}/game_group/{metadata[row["record_id"]]["group"]}']
            for k in keys: groups.setdefault(k,[]).append((row['value_target'],pred))
        predictions[name]={k:describe(v,train_constant) for k,v in sorted(groups.items())}
        check_deadline()
        if diagnostic_rows:
            nodes,adj,acts,legal=make_batch(diagnostic_rows)
            logits,values=model(nodes,adj,acts)
            targets=torch.tensor([r['value_target'] for r in diagnostic_rows],device=device,dtype=values.dtype)
            distributions=torch.tensor([r['policy_target'] for r in diagnostic_rows],device=device,dtype=logits.dtype)
            logp=torch.log_softmax(logits.masked_fill(~legal,-1e9),dim=1)
            value_loss=(values-targets).square().mean(); policy_loss=-(distributions*logp).sum(dim=1).mean()
            shared=[p for name_,p in model.named_parameters() if name_.startswith(('input.','selfs.','relations.'))]
            vg=torch.autograd.grad(value_loss,shared,retain_graph=True,allow_unused=True)
            pg=torch.autograd.grad(policy_loss,shared,retain_graph=True,allow_unused=True)
            dot=sum((a*b).sum() for a,b in zip(vg,pg) if a is not None and b is not None)
            vn=sum((a*a).sum() for a in vg if a is not None).sqrt(); pn=sum((a*a).sum() for a in pg if a is not None).sqrt()
            vh=[p for n,p in model.named_parameters() if n.startswith(('value1.','value2.'))]
            vhead=torch.autograd.grad(value_loss,vh,allow_unused=True)
            hn=sum((x*x).sum() for x in vhead if x is not None).sqrt()
            vn_float,pn_float=float(vn.detach().cpu()),float(pn.detach().cpu())
            gradient[name]={'rows':len(diagnostic_rows),'selection':'first dual-target train rows in frozen order, no replacement',
              'shared_value_norm':vn_float,'shared_policy_norm':pn_float,
              'shared_cosine':float((dot/(vn*pn)).detach().cpu()) if vn_float and pn_float else None,
              'value_head_norm':float(hn.detach().cpu()),'value_head_all_zero':all(x is None or bool(torch.count_nonzero(x)==0) for x in vhead),
              'value_abs_ge_0_99_count':int((values.abs()>=0.99).sum().detach().cpu()),
              'limitation':'One nonrandom batch; gradients diagnose local optimization only, not causal evidence.'}
        del model
    check_deadline()
    for path,expected in pins.items():
        check_deadline(); require(sha(path.read_bytes())==expected,'Consumer input changed during diagnostic')
    for path,(expected,_) in trajectories.items():
        check_deadline(); require(sha(path.read_bytes())==expected,'Trajectory changed during diagnostic')
    for model_path, expected in ((config['parentCandidatePath'],PARENT_SHA),(FIT/'candidate.json',CANDIDATE_SHA)):
        check_deadline(); require(sha(Path(model_path).read_bytes())==expected,'Candidate changed during diagnostic')
    _, _, _, _, after_binding = base_metadata()
    require(after_binding == binding, 'Config, receipt, index, manifest or script changed during diagnostic')
    source_hashes={}
    for name in ('web/tools/train_native_policy_value_v2.py','web/tools/native_policy_value_core_v1.py',
                 'web/tools/train_defensive_neural_v1.py','web/tools/native_pv_v8_evidence_v2.py'):
        source_hashes[name]=sha((REPO/name).read_bytes())
        require(source_hashes[name] == receipt['source_hashes'].get(name), 'Diagnostic source changed during run')
    return {'schema':'lifeline-g2-value-diagnostic-v1','status':'COMPLETE_READ_ONLY_NOT_STRENGTH',
      'binding':{**binding,'parent_candidate_sha256':PARENT_SHA,'candidate_sha256':CANDIDATE_SHA,
                 'trajectory_sha256':sorted({x[0] for x in trajectories.values()}),'source_hashes':source_hashes},
      'device':device_name,'prepared_rows':len(rows),'value_rows':len(value_rows),
      'train_mean_constant':train_constant,'train_constant_target_rows':len(train_targets),'trajectory_result_record_counts':result_kinds,
      'distance_definition':'natural trajectory actions remaining including the decision action; unknown if unsupported',
      'predictions':predictions,'gradient':gradient,'elapsed_seconds':time.monotonic()-start,
      'limitations':['Value rows are correlated within game groups; training rows are fitted, validation is not a strength test.',
       'The fixed constant is the mean of train/all targets and is applied unchanged to validation and all subgroups.',
       'A same-group best constant is descriptive and uses that group labels; it is not a prospective baseline.',
       'Prediction differences, saturation and a single gradient cosine do not establish causal mechanism.',
       'No optimizer, parameter updates, checkpoint/candidate writes, game searches or strength evaluations.']}


def self_test():
    actions=[{'before_sha256':'x','actor':'BLACK'} for _ in range(20)]
    meta={'r':{'natural_actions':20,'trajectory':{'actions':actions}}}
    def row(i): return {'record_id':'r','decision_index':i,'source_state_sha256':'x','actor':'BLACK'}
    require([distance_bucket(row(i),meta) for i in (19,17,16,13,12,5,4,0)] ==
            ['0-3','0-3','4-7','4-7','8-15','8-15','16+','16+'], 'Bucket boundary test')
    require(distance_bucket({**row(19),'actor':'WHITE'},meta)=='unknown', 'Wrong actor test')
    require(distance_bucket({**row(19),'source_state_sha256':'different'},meta)=='unknown', 'Wrong state hash test')
    require(distance_bucket(row(20),meta)=='unknown', 'Out of bounds test')
    meta['r']['natural_actions']=None
    require(distance_bucket(row(0),meta)=='unknown', 'Nonterminal test')
    stats=describe([(1,.5),(-1,-.5)],.25)
    require(stats['mse']==.25 and stats['zero_mse']==1 and stats['train_mean_constant_mse']==1.0625
            and stats['same_group_best_constant_mse_descriptive']==1 and stats['prediction_variance_population']==.25, 'MSE baseline test')
    all_wins=describe([(1,.5),(1,.8)],.25)
    require(all_wins['same_group_best_constant_mse_descriptive']==0 and all_wins['train_mean_constant_mse']==.5625,
            'Training constant must not refit subgroups')
    require(output_destination(REPO/'working/tmp/diagnostic-test.json') == (REPO/'working/tmp/diagnostic-test.json').resolve(), 'Output path accept')
    for path in (REPO/'web/forbidden.json', REPO/'working/tmp/../../web/forbidden.json'):
        try: output_destination(path)
        except ValueError: pass
        else: raise AssertionError('Unsafe output path accepted')
    for value in (0,-1,121,float('nan'),float('inf')):
        try: validate_max_seconds(value)
        except ValueError: pass
        else: raise AssertionError('Invalid watchdog accepted')
    require(validate_max_seconds(120)==120, 'Watchdog boundary')
    require('torch' not in sys.modules, 'self test loaded torch')
    print(json.dumps({'status':'SELF_TEST_PASS_NO_TORCH_NO_MODEL'}))


def main():
    parser=argparse.ArgumentParser(); parser.add_argument('--device',choices=('cpu','cuda'),default='cpu')
    parser.add_argument('--max-seconds',type=float,default=120);parser.add_argument('--out')
    parser.add_argument('--schema-only',action='store_true');parser.add_argument('--self-test',action='store_true')
    parser.add_argument('--worker',action='store_true',help=argparse.SUPPRESS)
    args=parser.parse_args();validate_max_seconds(args.max_seconds)
    require(not (args.self_test and (args.schema_only or args.worker)), 'Conflicting modes')
    if args.self_test:
        self_test();return
    if args.schema_only:
        config,receipt,index,manifest,binding=base_metadata()
        meta,trajectories,kinds=row_metadata(index,manifest,config['datasetRoot'],lambda:None)
        print(json.dumps({'status':'SCHEMA_ONLY_NO_TORCH_NO_MODEL','records':len(meta),'distinct_trajectories':len(trajectories),
              'result_kind_records':kinds,'binding':binding},ensure_ascii=False));return
    if args.worker:
        print(json.dumps(run_worker(args.device,args.max_seconds),ensure_ascii=False,separators=(',',':'),allow_nan=False));return
    remaining=min(args.max_seconds,(DEADLINE_MS-time.time()*1000)/1000)
    if remaining<=0:
        print(json.dumps({'status':'NOT_STARTED_DEADLINE_EXPIRED','deadline_epoch_ms':DEADLINE_MS}));sys.exit(2)
    cmd=[sys.executable,str(Path(__file__).resolve()),'--worker','--device',args.device,'--max-seconds',str(remaining)]
    started=time.monotonic(); child=subprocess.Popen(cmd,cwd=str(REPO),stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8')
    try:
        stdout,stderr=child.communicate(timeout=remaining)
    except subprocess.TimeoutExpired:
        child.kill();child.communicate();print(json.dumps({'status':'STOPPED_TIME_LIMIT_NO_RESULT','elapsed_seconds':time.monotonic()-started}));sys.exit(2)
    if child.returncode!=0:
        print(json.dumps({'status':'FAILED_NO_RESULT','worker_exit':child.returncode,'error_tail':stderr[-1200:]}));sys.exit(2)
    result=json.loads(stdout);require(result.get('status')=='COMPLETE_READ_ONLY_NOT_STRENGTH','Worker did not complete')
    if time.time()*1000 >= DEADLINE_MS or time.monotonic()-started >= remaining:
        print(json.dumps({'status':'STOPPED_TIME_LIMIT_NO_RESULT'}));sys.exit(2)
    result['supervised_wall_seconds']=time.monotonic()-started
    output=json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False)+'\n'
    if args.out:
        destination=output_destination(args.out)
        with destination.open('x',encoding='utf-8',newline='\n') as stream: stream.write(output)
    print(output,end='')


if __name__=='__main__':
    main()
