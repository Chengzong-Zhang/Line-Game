// Freeze the actual application, then serve a bounded loopback-only validation
// host. No game or timing run occurs during preparation.
import assert from 'node:assert/strict';
import { readFile,writeFile,mkdir,readdir } from 'node:fs/promises';
import { resolve,dirname,extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
const SELF=fileURLToPath(import.meta.url),REPO=resolve(dirname(SELF),'../../..'),FRONTEND=resolve(REPO,'web/web前端');
const [mode,rootName,buildOrPort]=process.argv.slice(2);assert(rootName);const root=resolve(rootName);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),hash=async path=>sha(await readFile(path));
const plain=async path=>JSON.parse(await readFile(path)),unseal=raw=>{const{integrity,...body}=raw;assert.equal(integrity,sha(JSON.stringify(body)));return body;};
const writeNew=async(path,bytes)=>{await mkdir(dirname(path),{recursive:true});await writeFile(path,bytes,{flag:'wx'});};
const ref=async path=>({path,sha256:await hash(path)});
if(mode==='prepare'){
  assert(buildOrPort,'Pass the accepted build evidence directory');
  const buildPath=resolve(buildOrPort,'build-receipt.json'),build=unseal(await plain(buildPath));
  assert.equal(build.status,'BUILT_NOT_VERIFIED');
  for(const row of[build.output,build.manifestFile,...build.inputs,...build.evidence])assert.equal(await hash(row.path),row.sha256);
  const parentPath=resolve(REPO,'local_artifacts/multiplayer-20261023/hard-v2-startup-bundle-v1/preparation.json');
  const parent=unseal(await plain(parentPath));assert.equal(sha(JSON.stringify(parent)),'33e4461e23e05a014858c5ea9a08ae5260a1b9db2845a66b9edc902bc069d67b');
  const parentHarness=parent.sources.find(row=>row.name==='browser-harness');assert.equal(await hash(parentHarness.path),parentHarness.sha256);
  let harness=await readFile(parentHarness.path,'utf8');
  const change=(a,b)=>{assert.equal(harness.split(a).length,2);harness=harness.replace(a,b);};
  change('multiplayer-hard-heuristic-deadline-v2-experiment','multiplayer-hard-v1');
  change('worker = new Worker(new URL("/isolated/web/tools/experiments/HardV2StartupBundleV1.mjs?v=bundle1", location.href), { type: "module" });',
    'worker = createLocalAIWorker(state, [{ strategy: "multiplayer", modelId: MODEL_ID }]);');
  change('single-file-canonical-module-graph-v1','actual-application-factory-single-file-v1');
  change('stats: result.data.searchStats ?? null, startupStats: result.data.startupStats, diagnostic: result.diagnostic',
    'modelInfo: structuredClone(result.data.modelInfo), stats: result.data.searchStats ?? null, startupStats: result.data.startupStats, diagnostic: result.diagnostic');
  change('Single-file bundled startup with canonical module identity, original AIWorker input and isolated Hard V2 factory and requested topN5; not a production route or full interactive game.',
    'Actual application Worker factory and official Hard model with topN5; this fixed pool is separate from the interactive application-session record.');
  harness='import { createLocalAIWorker } from "/LocalAIWorkerFactory.js?v=20261023-hardbundle2";\n'+harness.replaceAll('/isolated/web/web前端/','/');
  assert(!harness.includes('/isolated/'));
  const page=(await readFile(resolve(REPO,'web/tools/experiments/hard-v2-browser.html'),'utf8'))
    .replaceAll('独立浏览器验证','实际应用入口固定局面验证').replace('也不代表候选已经加入游戏','完整实局操作另有验收记录');
  await mkdir(root);const sources=[];
  const freeze=async(name,url,bytes,originalPath=null)=>{const path=resolve(root,'served',url.slice(1));await writeNew(path,bytes);sources.push({name,url,path,sha256:sha(bytes),originalPath});};
  const names=(await readdir(FRONTEND,{withFileTypes:true})).filter(row=>row.isFile()&&/\.(?:js|mjs|html|css)$/.test(row.name)).map(row=>row.name);
  names.push('MultiplayerHardAIWorker.bundle.manifest.json',
    ...build.evidence.filter(row=>row.name.startsWith('assets/')).map(row=>row.name),
    'tests/multiplayer-hard-application-game.html','tests/multiplayer-hard-application-game.mjs',
    'tests/multiplayer-hard-application-game-lifecycle.html','tests/multiplayer-hard-application-game-lifecycle.mjs',
    'tests/multiplayer-hard-application-lifecycle.mjs');
  for(const name of[...new Set(names)].sort()){
    const path=resolve(FRONTEND,name);await freeze(name==='AIWorker.js'?'worker-original-bytes':`frozen/web/web前端/${name}`,'/'+name,await readFile(path),path);
  }
  const fixtures=parent.sources.find(row=>row.name==='fixtures');assert.equal(await hash(fixtures.path),fixtures.sha256);
  await freeze('fixtures','/__hard_v2/fixtures',await readFile(fixtures.path),fixtures.path);
  await freeze('browser-harness','/hard-v2-browser.mjs',Buffer.from(harness),parentHarness.path);
  await freeze('browser-page','/hard-v2-browser.html',Buffer.from(page));
  await freeze('server-source','/__hard_v2/server-source',await readFile(SELF),SELF);
  const body={schema:'lifeline-hard-application-browser-preparation-v1',status:'PREPARED_NOT_BROWSER_VERIFIED',modelId:'multiplayer-hard-v1',
    hardManifestSha256:parent.hardManifestSha256,originalWorkerRef:await ref(resolve(FRONTEND,'AIWorker.js')),sources,
    buildReceiptRef:await ref(buildPath),buildIdentity:sha(JSON.stringify(build)),bundleSha256:build.output.sha256,
    parentFixedPoolPreparation:await ref(parentPath),parentFixedPoolIdentity:sha(JSON.stringify(parent)),
    contract:{resident:28,cold:12,topN:5,timeMs:650,rolloutPlies:[12,24],fixedPoolTimerUnchanged:true,interactiveGameSeparate:true},
    preparationTool:await ref(SELF)};
  for(const row of[build.output,build.manifestFile,...build.inputs,...build.evidence])assert.equal(await hash(row.path),row.sha256);
  await writeNew(resolve(root,'preparation.json'),JSON.stringify({...body,integrity:sha(JSON.stringify(body))},null,2)+'\n');
  console.log(JSON.stringify({status:body.status,identity:sha(JSON.stringify(body)),sources:sources.length,root}));
}else if(mode==='serve'){
  const preparationPath=resolve(root,'preparation.json'),bytes=await readFile(preparationPath),prep=unseal(JSON.parse(bytes)),identity=sha(JSON.stringify(prep));
  assert.equal(prep.schema,'lifeline-hard-application-browser-preparation-v1');assert.equal(await hash(SELF),prep.preparationTool.sha256);
  const port=Number(buildOrPort??8785);assert(Number.isInteger(port)&&port>=1024&&port<=65535);
  const entries=new Map(prep.sources.map(row=>[row.url,row]));assert.equal(entries.size,prep.sources.length);
  const verified=async row=>{const bytes=await readFile(row.path);assert.equal(sha(bytes),row.sha256);return bytes;};
  for(const row of prep.sources)await verified(row);
  let serial=0;const catalogue={schema:'lifeline-hard-v2-browser-source-catalogue-v1',identity,modelId:prep.modelId,
    sources:prep.sources.map(({name,url,sha256})=>({name,url,sha256}))};
  const server=createServer(async(req,res)=>{try{
    assert.equal(req.headers.host,`127.0.0.1:${port}`);if(req.headers.origin)assert.equal(req.headers.origin,`http://127.0.0.1:${port}`);
    const path=decodeURIComponent(new URL(req.url,`http://127.0.0.1:${port}`).pathname);
    if(req.method==='POST'&&['/__hard_v2/report','/__hard_application/game-report'].includes(path)){
      let text='';for await(const chunk of req){text+=chunk;assert(text.length<=20e6);}
      const report=JSON.parse(text),game=path.endsWith('game-report');assert.equal(report.preparationIdentity,identity);assert.equal(report.modelId,prep.modelId);
      assert.equal(report.schema,game?'lifeline-hard-application-game-v1':'lifeline-hard-v2-browser-v1');
      await writeNew(resolve(root,game?'game-reports':'reports',`${Date.now()}-${serial++}.json`),JSON.stringify(report,null,2)+'\n');
      res.writeHead(200,{'Content-Type':'application/json'});res.end('{"saved":true}');return;
    }
    assert.equal(req.method,'GET');assert.equal(await hash(preparationPath),sha(bytes));
    if(path==='/__hard_v2/sources'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(catalogue));return;}
    const row=entries.get(path==='/'?'/index.html':path);if(!row){res.writeHead(404);res.end('Outside frozen application validation scope');return;}
    const content=await verified(row),type={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.css':'text/css'}[extname(row.path)]??'application/octet-stream';
    res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(content);
  }catch(error){res.writeHead(400,{'Content-Type':'text/plain'});res.end('Application verification rejected: '+error.message);}});
  const stop=()=>server.close(()=>process.exit(0));process.once('SIGINT',stop);process.once('SIGTERM',stop);
  const expiry=setTimeout(stop,900000);expiry.unref();
  const marker=setInterval(async()=>{try{await readFile(resolve(root,'STOP'));stop();}catch(error){if(error.code!=='ENOENT')stop();}},500);marker.unref();
  await new Promise((done,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',done);});
  const ready={status:'READY',pid:process.pid,identity,port,lifetimeSeconds:900,startedEpochMs:Date.now(),
    gameUrl:`http://127.0.0.1:${port}/tests/multiplayer-hard-application-game-lifecycle.html`,fixedPoolUrl:`http://127.0.0.1:${port}/hard-v2-browser.html`,stop:resolve(root,'STOP')};
  await writeNew(resolve(root,`server-ready-${process.pid}.json`),JSON.stringify(ready,null,2)+'\n');console.log(JSON.stringify(ready));
}else throw new Error('Expected prepare or serve');
