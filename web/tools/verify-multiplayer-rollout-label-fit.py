"""Report unweighted unique held-out teacher-label fit, separately from arena strength."""
import argparse
import importlib.util
import json
from pathlib import Path
import sys
import subprocess
import torch
from neural_posttraining_core import ROOT, build_model, file_hash


def module(name, filename):
    loader = importlib.util.spec_from_file_location(name,ROOT / 'web/tools' / filename)
    value = importlib.util.module_from_spec(loader)
    loader.loader.exec_module(value)
    return value


def main():
    p = argparse.ArgumentParser()
    for name in ('data-root','parent-output','parent-verification','candidate-output','candidate-verification','output'):
        p.add_argument('--'+name,type=Path,required=True)
    args = p.parse_args()
    training, refine = module('training','train-multiplayer-models.py'),module('refine','train-multiplayer-refine.py')
    dataset,samples,_,_ = training.load_dataset(args.data_root)
    unique,metadata,offset = [],[],0
    for record in dataset['episodes']:
        episode = json.loads((args.data_root / record['path']).read_text(encoding='utf-8'))
        for i, raw in enumerate(episode['samples']):
            teacher = raw.get('rolloutTeacher')
            if teacher and teacher['repetition'] == 0 and record['split'] == 'validation':
                unique.append(samples[offset+i]);metadata.append(teacher)
        offset += len(episode['samples'])
    assert len({m['labelId'] for m in metadata}) == len(unique) > 0
    torch.set_num_threads(1)
    results = {}
    for label,output,verification in [('parent',args.parent_output,args.parent_verification),('candidate',args.candidate_output,args.candidate_verification)]:
        provider,_ = refine.parent_provider(output.resolve(),verification.resolve())
        spec = next(s for s in provider()[0] if s['id'] == 'multiplayer-ultimate-v1')
        model = build_model(spec,'cpu')
        grouped = {}
        groups = {'all':list(range(len(unique)))}
        for source in ['rollout24-complete','medium-fallback']:
            groups[source]=[i for i,m in enumerate(metadata) if m['source']==source]
        for players in range(3,7):
            groups[f'players-{players}']=[i for i,s in enumerate(unique) if s['players']==players]
        for name, indices in groups.items():
            if indices:
                metric=training.evaluate(model,torch.zeros(16),[unique[i] for i in indices],'cpu',batch_size=4)
                grouped[name]={'unique_samples':len(indices),'policy_ce':metric['policy_ce'],'top1':metric['teacher_top1_agreement']}
        results[label]={'asset_sha256':spec['asset_sha256'],'groups':grouped}
    report={'status':'PASS_UNIQUE_ROLLOUT_TEACHER_FIT_MEASUREMENT','dataset_identity':dataset['identity'],
            'manifest_sha256':file_hash(args.data_root / 'manifest.json'),'unique_validation_labels':len(unique),
            'results':results,'scope':'Unweighted unique labels in whole-trajectory validation split; not independent playing-strength evidence; no evaluation games used',
            'source_hashes':{str(Path(__file__).resolve()):file_hash(Path(__file__)),
                             str(ROOT / 'web/tools/train-multiplayer-models.py'):file_hash(ROOT / 'web/tools/train-multiplayer-models.py')},
            'parent_verification_sha256':file_hash(args.parent_verification),
            'candidate_verification_sha256':file_hash(args.candidate_verification),
            'command':subprocess.list2cmdline([sys.executable,'-B',str(Path(__file__).resolve()),*sys.argv[1:]])}
    training.atomic_json(args.output,report)
    print(json.dumps(report,indent=2))


if __name__ == '__main__':
    main()
