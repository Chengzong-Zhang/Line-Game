import { createHash } from 'node:crypto';
import { createServer } from 'node:net';
import { readFile, writeFile, mkdir, rename, open, readdir, copyFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

export const sha = value => createHash('sha256').update(value).digest('hex');
export const seal = value => ({ ...value, integrity: sha(JSON.stringify(value)) });
export function unseal(value) {
  const { integrity, ...body } = value;
  if (integrity !== sha(JSON.stringify(body))) throw new Error('Corrupt data integrity');
  return body;
}
export async function json(path, optional = false) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) { if (optional && error.code === 'ENOENT') return null; throw error; }
}
export async function atomic(path, value) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  const file = await open(temporary, 'w');
  try { await file.writeFile(`${JSON.stringify(value)}\n`); await file.sync(); } finally { await file.close(); }
  for (let attempt = 0; ; attempt++) {
    try { await rename(temporary, path); return; }
    catch (error) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(error.code) || attempt > 7) throw error;
      await new Promise(done => setTimeout(done, (attempt + 1) * 10));
    }
  }
}
export async function immutable(path, value) {
  const prior = await json(path, true);
  if (prior) {
    unseal(prior);
    if (JSON.stringify(prior) !== JSON.stringify(value)) throw new Error(`Immutable evidence conflict: ${path}`);
  } else await atomic(path, value);
}
export async function lease(root) {
  const port = 42000 + parseInt(sha(resolve(root).toLowerCase()).slice(0, 8), 16) % 18000;
  const server = createServer(s => s.destroy());
  await new Promise((done, reject) => { server.once('error', reject); server.listen({host:'127.0.0.1',port,exclusive:true},done); });
  server.unref();
  return () => new Promise(done => server.close(done));
}
export function rng(seed) { return { state: seed >>> 0, next() { this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0; return this.state / 4294967296; } }; }
export function choose(items, random) { return items[Math.min(items.length-1, Math.floor(random.next()*items.length))]; }
export function softmax(values, temperature=1) {
  const max=Math.max(...values), exp=values.map(v=>Math.exp(Math.max(-60,(v-max)/temperature))), total=exp.reduce((s,x)=>s+x,0);
  return exp.map(x=>x/total);
}
export const sourceNames = ['GameEngine.js','AIEngine.js','MultiplayerSearch.js','ResearchAI.js','AIStateProtocol.js'];
export async function freezeRuntime(source, target) {
  await mkdir(target,{recursive:true});
  const hashes={};
  for(const name of sourceNames) {
    const bytes=await readFile(resolve(source,name)); hashes[name]=sha(bytes);
    const prior=await readFile(resolve(target,name)).catch(e=>e.code==='ENOENT'?null:Promise.reject(e));
    if(prior && sha(prior)!==hashes[name]) throw new Error('Snapshot already exists with different source');
    if(!prior) await writeFile(resolve(target,name),bytes);
  }
  await writeFile(resolve(target,'package.json'),'{"type":"module"}\n');
  return hashes;
}
export async function loadRuntime(source) {
  const result={};
  for(const name of sourceNames) Object.assign(result,await import(pathToFileURL(resolve(source,name)).href));
  return result;
}
export async function identityFiles(paths) { return Object.fromEntries(await Promise.all(paths.map(async p=>[resolve(p),sha(await readFile(p))]))); }
export async function quarantineTemps(root) {
  for (const name of await readdir(root)) if(name.endsWith('.tmp')) {
    await mkdir(resolve(root,'interrupted-writes'),{recursive:true});
    await rename(resolve(root,name),resolve(root,'interrupted-writes',`${Date.now()}-${name}`));
  }
}
export function encode(engine, candidates) {
  const N=engine.validPositions.length, player=engine.currentPlayer, opponents=engine._getOpponents(player), own=engine._getPlayerStates(player);
  const opponentStates=opponents.map(p=>engine._getPlayerStates(p));
  const scale=(engine.gridSize-1)*(engine.boardShape==='hexagon'?2:1);
  const ownStart=engine.initialPositions[player].join(','), otherStarts=new Set(opponents.map(p=>engine.initialPositions[p].join(',')));
  const features=engine.validPositions.map(([x,y],i)=>{
    const state=engine._getState([x,y]);
    return [+(state===0),+(state===own.node),+(state===own.line),+opponentStates.some(s=>state===s.node),+opponentStates.some(s=>state===s.line),x/scale,y/scale,+(engine._adjIdxList[i].length<6),+(`${x},${y}`===ownStart),+otherStarts.has(`${x},${y}`),Math.min(Math.max(engine.consecutiveSkips,0),2)/2];
  });
  const relations=[engine._adjIdxList.map(x=>[...x]),Array.from({length:N},()=>[]),Array.from({length:N},()=>[])];
  for(const [relation,owners] of [[1,[player]],[2,opponents]]) for(const owner of owners) for(const edge of engine.edges[owner]) {
    const [a,b]=edge.split('|').map(k=>engine._keyToIdx.get(k));
    if(!Number.isInteger(a)||!Number.isInteger(b))throw new Error('Invalid logical edge');
    relations[relation][a].push(b);relations[relation][b].push(a);
  }
  for(const relation of relations)for(let i=0;i<N;i++)relation[i]=[...new Set(relation[i])].sort((a,b)=>a-b);
  const candidateFeatures=candidates.map(c=>({index:engine._keyToIdx.get(c.point.join(',')),features:c.features}));
  return {features,relations,legal:candidateFeatures.map(x=>x.index),candidateFeatures,player};
}
export function restoreEngine(runtime, serialized) {
  const e=new runtime.GameEngine({...serialized,deferTerritoryUpdates:true});
  Object.assign(e,{grid:new Map(serialized.gridEntries),edges:Object.fromEntries(e.activePlayers.map(p=>[p,new Set(serialized.edges[p])])),historyHashes:new Set(serialized.historyHashes),resignedPlayers:new Set(serialized.resignedPlayers),currentPlayer:serialized.currentPlayer,gameOver:serialized.gameOver,turnCount:serialized.turnCount,consecutiveSkips:serialized.consecutiveSkips,positionRevision:serialized.positionRevision});
  // A serialized board never carries the constructor's territory cache. This
  // also matters when recovery happens after the final move, before its receipt.
  e._territoryStateRevision=serialized.positionRevision;
  e._territoryCacheRevision=-1;
  e._isReplayingBatch=true;
  return runtime.isolatedSearchEngine(e);
}
export function outcome(engine) {
  if(!engine.gameOver) return null;
  engine.getWinner();
  const scores=Object.fromEntries(engine.activePlayers.map(p=>[p,engine.cachedTerritories[p].area]));
  const alive=engine.activePlayers.filter(p=>!engine.resignedPlayers.has(p));
  const max=Math.max(...alive.map(p=>scores[p])),leaders=alive.filter(p=>scores[p]===max);
  return {scores,leaders,shares:Object.fromEntries(engine.activePlayers.map(p=>[p,leaders.includes(p)?1/leaders.length:0]))};
}
export async function modelCatalog(assetRoot) {
  const manifests=await Promise.all(['manifest.json','transfer-v1/manifest.json'].map(f=>json(resolve(assetRoot,f))));
  return manifests.flatMap(m=>m.models).map(spec=>({...spec,assetPath:resolve(assetRoot,spec.asset)}));
}
export async function modelFromSpec(runtime,spec) {
  const bytes=await readFile(spec.assetPath);
  if(sha(bytes)!==spec.asset_sha256)throw new Error(`Model hash mismatch: ${spec.id}`);
  return runtime.createResearchModel(spec,bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
}
