# Real heuristic v2 assembly: live frontend dependency inspection

Status: **PASS_NO_LIVE_FRONTEND_PATH_BINDING**, inspected 2026-10-23. This is a metadata/path dependency inspection, not a repeat assembly, target audit, loader acceptance or integrity verification of all referenced files.

| Metadata | SHA256 | Bytes | Stored status |
| --- | --- | ---: | --- |
| `local_artifacts/multiplayer-20261023/heuristic-real-assembly-v2-r1/assembled/manifest.json` | `b982e68004eb54d87a15c0e975d3afae3e9571fe1163eec3441a47e30e7c1a1a` | 1,458,694 | `ASSEMBLED_PENDING_INDEPENDENT_AUDIT` |
| `local_artifacts/multiplayer-20261023/heuristic-real-assembly-v2-r1/assembly-audit.json` | `940820e0317fd29016dbe7fbac7f30a40843d7fb92a21715bce24aa2bf3ae6f0` | 1,428,167 | `PASS_UNQUALIFIED_HEURISTIC_ASSEMBLY_V2` |

Both identify dataset `445388db7ba21aed357f1aff6ceaf046af10decef4aef0bf006f16ad8c87cff9`. The assembly manifest is immutable and retains its pre-audit status; the separate audit contains the PASS.

- Manifest `inputFiles`: 5,842; manifest `sourceHashes`: 3; audit `files`: 5,976. Their union contains 5,976 distinct bound paths.
- Recursive inspection of every JSON key and string value in both metadata files found **0** `web前端` or `/frontend` mentions.
- Resolving all 5,976 bound paths found **0** paths inside the live `C:\coding\py\line game\web\web前端` directory. No live frontend file or directory binding was found in these metadata.
- The union contains 28 frozen references. Of these, 14 have a same-named live file directly under the frontend directory; `os.path.samefile` returned false for all 14, including `GameEngine.js`, `MultiplayerSearch.js` and `MultiplayerRuntime.js`. This physical-identity check covers those 14 pairs, not every possible differently named hard link or asset under nested folders.
- Only the two metadata bodies were opened and hashed. Other bound paths received filesystem resolution/stat checks only. No model binary, trajectory, heldout body or frozen source body was read or hashed; no experiment or test was started.

This assembly therefore does not add a live frontend path dependency beyond the producer inspection. Its frozen runtime files and all other bound inputs must remain unchanged. Future training preparation can establish new bindings and needs its own check if its manifests differ.

Exact read-only reproduction command, from `C:\coding\py\line game` in PowerShell:

```powershell
@'
import hashlib, json, pathlib, os
root = pathlib.Path.cwd()
relative = ['local_artifacts/multiplayer-20261023/heuristic-real-assembly-v2-r1/assembled/manifest.json', 'local_artifacts/multiplayer-20261023/heuristic-real-assembly-v2-r1/assembly-audit.json']
docs, metadata = [], []
for name in relative:
    p = root / name
    raw = p.read_bytes()
    doc = json.loads(raw)
    docs.append(doc)
    metadata.append({'path':str(p),'sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'status':doc['status']})
refs = set(docs[0]['inputFiles']) | set(docs[0]['sourceHashes']) | set(docs[1]['files'])
front = (root/'web/web前端').resolve()
live = [s for s in refs if pathlib.Path(s).resolve().is_relative_to(front)]
frozen = [pathlib.Path(s) for s in refs if '/frozen/' in s.replace('\\','/').lower()]
pairs = [(p,front/p.name) for p in frozen if (front/p.name).is_file()]
strings = []
def walk(x):
    if isinstance(x,dict):
        for k,v in x.items(): walk(k); walk(v)
    elif isinstance(x,list):
        for v in x: walk(v)
    elif isinstance(x,str): strings.append(x)
for doc in docs: walk(doc)
mentions = [s for s in strings if 'web前端' in s.replace('\\','/').lower() or '/frontend' in s.replace('\\','/').lower()]
print(json.dumps({'metadata':metadata,'datasetIdentity':docs[0]['identity'],'auditIdentityMatches':docs[0]['identity']==docs[1]['datasetIdentity'],'inputFiles':len(docs[0]['inputFiles']),'sourceHashes':len(docs[0]['sourceHashes']),'auditFiles':len(docs[1]['files']),'uniqueBoundPaths':len(refs),'recursiveFrontendMentions':len(mentions),'boundPathsResolvingIntoLiveFrontend':len(live),'frozenReferences':len(frozen),'sameNamePhysicalIdentityPairs':len(pairs),'sharedPhysicalFiles':sum(os.path.samefile(a,b) for a,b in pairs),'noHeldoutBodiesRead':True},ensure_ascii=False,indent=2))
'@ | python -
```
