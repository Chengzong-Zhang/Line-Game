"""Read-only equality audit of the value network input; no torch or inference."""
import collections
import hashlib
import json
from pathlib import Path

def sha(b):return hashlib.sha256(b).hexdigest()
def key(x):return sha(json.dumps(x,ensure_ascii=False,separators=(',',':'),sort_keys=True).encode('utf8'))
base=Path('working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000/generalization-loop-v3/g001/fit')
index_raw=(base/'prepared-index.json').read_bytes();index=json.loads(index_raw);groups={}
for rec in index['records']:
    raw=(base/rec['path']).read_bytes();assert sha(raw)==rec['sha256']
    for u in json.loads(raw)['units']:
        obs=u['observation'];k=key([obs['nodes'],obs['relations']]);history=key(sorted(u['state'].get('historyHashes',[])))
        g=groups.setdefault(k,{'n':0,'legal':set(),'history':set(),'values':[],'splits':set(),'games':set(),
                              'history_values':collections.defaultdict(set)})
        g['n']+=1;g['legal'].add(key(obs['legal']));g['history'].add(history);g['splits'].add(rec['split']);g['games'].add(rec['game_group'])
        if u['value_mask']:
            g['values'].append(u['value_target']);g['history_values'][history].add(u['value_target'])
assert sum(g['n'] for g in groups.values())==1403
mixed=[g for g in groups.values() if len(set(g['values']))>1]
historical=[g for g in groups.values() if len(g['history'])>1]
by_split={}
for split in ('train','validation'):
    rows=[g['values'] for g in groups.values() if g['splits']=={split} and g['values']]
    conflict=[v for v in rows if len(set(v))>1];n=sum(map(len,rows));sse=sum(len(v)-sum(v)**2/len(v) for v in conflict)
    by_split[split]={'value_rows':n,'mixed_input_groups':len(conflict),'mixed_input_rows':sum(map(len,conflict)),
                     'unconstrained_empirical_mse_lower_bound':sse/n}
out={'schema':'lifeline-value-observation-audit-v1','prepared_index_sha256':sha(index_raw),'rows':1403,
 'unique_nodes_relations':len(groups),'repeated_input_groups':sum(g['n']>1 for g in groups.values()),
 'different_legal_mask_groups':sum(len(g['legal'])>1 for g in groups.values()),
 'different_history_set_groups':len(historical),'different_history_set_rows':sum(g['n'] for g in historical),
 'mixed_value_groups':len(mixed),'mixed_value_rows':sum(len(g['values']) for g in mixed),
 'mixed_groups_with_same_history_opposite_outcomes':sum(any(len(v)>1 for v in g['history_values'].values()) for g in mixed),
 'groups_spanning_splits':sum(len(g['splits'])>1 for g in groups.values()),'by_split':by_split,
 'scope':'value input equality and empirical targets only; no model inference, causal claim or general reachable-state proof'}
print(json.dumps(out,ensure_ascii=False,indent=2))
