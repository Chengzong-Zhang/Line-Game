"""Read-only aggregate audit of the frozen g001 prepared replay; no torch, model or games."""
import collections
import hashlib
import json
import statistics
from pathlib import Path

def sha(raw): return hashlib.sha256(raw).hexdigest()
def read(p):
    raw=p.read_bytes();return json.loads(raw.decode('utf-8',errors='strict')),sha(raw)
def clean(counter):
    return [{'key':list(k),'count':v} for k,v in sorted(counter.items())]
base=Path('working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000/generalization-loop-v3/g001')
fit=base/'fit';cfg,cfg_hash=read(fit/'config.json');root=Path(cfg['datasetRoot'])
manifest,mhash=read(Path(cfg['manifestPath']));index,ihash=read(fit/'prepared-index.json')
assert mhash==cfg['manifestSha256'] and index['manifest_sha256']==mhash
arena,arena_hash=read(base/'data/config.json');checkpoint,cphash=read(base/'data/checkpoint.json')
schedule={g['id']:g for g in arena['schedule']};assert len(schedule)==24
records=collections.Counter(); masks=collections.Counter(); signs=collections.Counter(); policy_signs=collections.Counter()
actors=collections.Counter(); games={}; game_rows=collections.Counter(); metrics=collections.defaultdict(list)
for i,(record,item) in enumerate(zip(manifest['records'],index['records'])):
    assert item['index']==i and item['id']==record['id']
    trajectory,thash=read(root/record['trajectory']['path']); assert thash==record['trajectory']['sha256']
    prepared,phash=read(fit/item['path']); assert phash==item['sha256'] and len(prepared['units'])==item['unit_count']
    source='new-v8' if trajectory['source']['generator']=='native_arena_search_converter_v8' else 'old-v1'
    result=trajectory['result']['kind'];game=trajectory['game_id'];split=record['split'];key=(source,game)
    assert key not in games or games[key]==(split,result);games[key]=(split,result)
    records[(source,split,result,record['kind'])]+=1
    for unit in prepared['units']:
        p,v=unit['policy_mask'],unit['value_mask'];assert type(p) is bool and type(v) is bool
        masks[(source,split,result,'policy' if p else 'no-policy','value' if v else 'no-value')]+=1
        game_rows[(source,game,split)]+=1
        if v:signs[(source,split,result,str(unit['value_target']))]+=1
        if source=='new-v8':
            row=schedule[game];ind=row['blackProfileIndex'] if unit['actor']=='BLACK' else row['whiteProfileIndex']
            profile=arena['profiles'][ind]; label=profile['strategy']+(f':{ind}' if profile['strategy']=='native-pv-puct-v1' else '')
            actors[(split,result,label,'policy' if p else 'value-only')]+=1
        if not p:continue
        policy_signs[(source,split,result,str(unit['value_target']))]+=1
        y,features,legal=unit['policy_target'],unit['observation']['actions'],unit['legal_mask']
        assert len(y)==len(features)==len(legal) and abs(sum(y)-1)<1e-6
        possible=[i for i,on in enumerate(legal) if on]; cut=[i for i in possible if features[i][10]>0]
        metric={'cut_mass':sum(y[i] for i in cut),'uniform_cut_mass':len(cut)/len(possible),
                'capture_mass':sum(y[i] for i in possible if features[i][6]>0),
                'own_line_mass':sum(y[i] for i in possible if features[i][11]>0),'pass_mass':y[-1],
                'cut_possible':bool(cut),'peak':max(y),'visits':unit['search_target']['total_visits'],
                'roots':len(unit['search_target']['roots'])}
        metrics[(source,split,result)].append(metric)
assert len(manifest['records'])==len(index['records'])==101 and sum(masks.values())==1403
new_games=[g for g in checkpoint['games'] if g.get('result')]
status=collections.Counter(g['result']['status'] for g in new_games)
assert len(new_games)==24 and status=={'terminal':18,'timeout':6}
policy_stats=[]
for key,rows in sorted(metrics.items()):
    d={'key':list(key),'rows':len(rows)}
    for name in ('cut_mass','uniform_cut_mass','capture_mass','own_line_mass','pass_mass','peak'):
        d['mean_'+name]=sum(x[name] for x in rows)/len(rows)
    d['states_with_cut_option']=sum(x['cut_possible'] for x in rows)
    d['median_visits']=statistics.median(x['visits'] for x in rows)
    d['median_roots']=statistics.median(x['roots'] for x in rows)
    policy_stats.append(d)
train_game_rows=[v for (src,game,split),v in game_rows.items() if split=='train']
result={'schema':'lifeline-prepared-defense-data-audit-v1','scope':'read-only aggregates; no model/search or action-quality claims',
 'file_sha256':{'fit_config':cfg_hash,'replay_manifest':mhash,'prepared_index':ihash,'arena_config':arena_hash,'arena_checkpoint':cphash},
 'planned_g1_games':len(schedule),'g1_outcomes':dict(status),'retained_games':len(games),'record_counts':clean(records),
 'game_counts':clean(collections.Counter((src,split,result) for (src,game),(split,result) in games.items())),
 'row_masks':clean(masks),'value_targets':clean(signs),'policy_outcomes':clean(policy_signs),'new_actor_profiles':clean(actors),
 'policy_feature_proxies':policy_stats,'train_per_game_rows':{'games':len(train_game_rows),'min':min(train_game_rows),
 'median':statistics.median(train_game_rows),'max':max(train_game_rows),'top_5_rows':sum(sorted(train_game_rows,reverse=True)[:5]),
 'total_rows':sum(train_game_rows)},'split_audit':index['split_audit']}
print(json.dumps(result,ensure_ascii=False,indent=2))
