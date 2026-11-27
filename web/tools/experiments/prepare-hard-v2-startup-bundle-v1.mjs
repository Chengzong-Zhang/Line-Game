// Single-file Hard startup candidate. Build only: never performs search/tests.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve, extname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const SELF=fileURLToPath(import.meta.url);
const [parentName,toolName,outName]=process.argv.slice(2);assert(parentName&&toolName&&outName);
const root=resolve(outName),toolRoot=resolve(toolName),parentPath=resolve(parentName,'preparation.json');
const sha=x=>createHash('sha256').update(x).digest('hex'),ref=async path=>({path,sha256:sha(await readFile(path))});
const unseal=x=>{const{integrity,...body}=x;assert.equal(integrity,sha(JSON.stringify(body)));return body;};
const parent=unseal(JSON.parse(await readFile(parentPath)));
assert.equal(sha(JSON.stringify(parent)),'69dfc6663a62cef96411c77cf2d4ec08c6d1e8499944795c930d2fb786da088f');
for(const row of parent.sources)assert.equal(sha(await readFile(row.path)),row.sha256,`Parent source drift ${row.name}`);
const packagePath=resolve(toolRoot,'node_modules/esbuild/package.json'),packageInfo=JSON.parse(await readFile(packagePath));
assert.equal(packageInfo.version,'0.25.12');
const esbuild=await import(pathToFileURL(resolve(toolRoot,'node_modules/esbuild/lib/main.js')));
assert.equal(esbuild.version,'0.25.12');
const canonical=new Map(parent.sources.filter(row=>/\.m?js$/.test(row.url)).map(row=>[row.url,row]));
const byPath=new Map([...canonical.values()].map(row=>[row.path,row]));
const inputSources=[],resolutions=[],transforms=[];
const namespace='hard-frozen';
const plugin={name:'frozen-hard-graph-canonical-urls',setup(build){
  build.onResolve({filter:/.*/},args=>{
    let route;
    if(args.kind==='entry-point')route='/isolated/web/tools/experiments/HardV2StartupBundleEntryV1.mjs';
    else{
      const importer=byPath.get(args.importer);assert(importer,`Unknown importer ${args.importer}`);
      const url=new URL(args.path,`https://isolated.invalid${importer.url}`);assert.equal(url.origin,'https://isolated.invalid');route=decodeURIComponent(url.pathname);
      // Preserve unrelated original Worker strategies as explicit external routes.
      // None belong to this experiment's accepted model/strategy graph.
      if(importer.name==='worker-original-bytes'&&['/isolated/web/web前端/ResearchAI.js','/isolated/web/web前端/ModelFreeAI.js','/isolated/web/web前端/HexPlayerRuntime.js'].includes(route)){
        assert.equal(args.kind,'dynamic-import');resolutions.push({importer:importer.url,requested:args.path,canonical:route,external:true});
        return{path:route+url.search,external:true};
      }
      resolutions.push({importer:importer.url,requested:args.path,canonical:route,external:false});
    }
    const row=canonical.get(route);assert(row,`Unmapped frozen import ${route}`);return{path:row.path,namespace};
  });
  build.onLoad({filter:/.*/,namespace},async args=>{
    const row=byPath.get(args.path);assert(row);const original=await readFile(row.path,'utf8');assert.equal(sha(original),row.sha256);
    // Bundling changes import.meta.url. Retain each original module's browser
    // URL as the base of model-asset new URL calls; never bake in host/port.
    const occurrences=original.split('import.meta.url').length-1;
    const contents=original.replaceAll('import.meta.url',`new URL(${JSON.stringify(row.url)}, self.location.href).href`);
    inputSources.push({name:row.name,path:row.path,url:row.url,sha256:row.sha256,transformedSha256:sha(contents)});
    if(occurrences)transforms.push({source:row.name,kind:'preserve-original-import-meta-url-base',occurrences,originalModuleUrl:row.url});
    return{contents,loader:'js',resolveDir:dirname(row.path)};
  });
}};
await mkdir(root);await mkdir(resolve(root,'served'),{recursive:true});
const entryUrl='/isolated/web/tools/experiments/HardV2StartupBundleEntryV1.mjs',entryPath=resolve(root,'bundle-entry.mjs');
const entrySource="// Static resource API exports also permit independent spec verification.\nexport { prepareHardResources, loadMultiplayerRuntime, EXPERIMENT_MODEL_ID } from '/isolated/web/web前端/MultiplayerRuntime.js';\nawait import('/isolated/web/tools/experiments/HardV2StartupWorkerV1.mjs');\n";
await writeFile(entryPath,entrySource,{flag:'wx'});
const entryRow={name:'startup-bundle-entry',path:entryPath,url:entryUrl,sha256:sha(entrySource)};canonical.set(entryUrl,entryRow);byPath.set(entryPath,entryRow);
const bundleUrl='/isolated/web/tools/experiments/HardV2StartupBundleV1.mjs';
const bundlePath=resolve(root,'served',bundleUrl.slice(1));await mkdir(dirname(bundlePath),{recursive:true});
const buildOptions={entryPoints:['hard-startup-entry'],outfile:bundlePath,bundle:true,format:'esm',platform:'browser',target:'es2022',
  splitting:false,minify:false,treeShaking:false,keepNames:true,sourcemap:'external',sourcesContent:true,metafile:true,write:true,plugins:[plugin],logLevel:'silent'};
const result=await esbuild.build(buildOptions);assert.equal(result.errors.length,0);assert.equal(result.warnings.length,0);
const metadataPath=resolve(root,'bundle-metafile.json');await writeFile(metadataPath,JSON.stringify(result.metafile,null,2)+'\n',{flag:'wx'});
assert(!inputSources.some(row=>['ResearchAI.js','MultiplayerModel.js'].includes(row.url.split('/').at(-1))),'Unused GNN graph unexpectedly bundled');
assert(inputSources.some(row=>row.name==='worker-original-bytes'));assert(inputSources.some(row=>row.name==='runtime-shim'));
const sources=[];
sources.push(entryRow);
async function freeze(name,url,bytes,originalSourcePath){
  const path=resolve(root,'served',url.slice(1)||'index.html');await mkdir(dirname(path),{recursive:true});await writeFile(path,bytes,{flag:'wx'});
  const row={name,path,url,sha256:sha(bytes),originalSourcePath};sources.push(row);return row;
}
for(const row of parent.sources){
  if(['browser-harness','browser-lifecycle','server-source'].includes(row.name))continue;
  await freeze(row.name,row.url,await readFile(row.path),row.path);
}
for(const name of['browser-harness','browser-lifecycle']){
  const row=parent.sources.find(row=>row.name===name);let text=await readFile(row.path,'utf8');
  assert.equal(text.split('/isolated/web/tools/experiments/HardV2StartupWorkerV1.mjs?v=startup1').length,2);
  text=text.replace('/isolated/web/tools/experiments/HardV2StartupWorkerV1.mjs?v=startup1',bundleUrl+'?v=bundle1');
  if(name==='browser-harness'){
    text=text.replace('minimal-dependencies-explicit-queue-v1','single-file-canonical-module-graph-v1');
    text=text.replace('New minimal startup bootstrap around unchanged real AIWorker bytes with isolated Hard V2 factory',
      'Single-file bundled startup with canonical module identity, original AIWorker input and isolated Hard V2 factory');
  }
  await freeze(name,row.url,Buffer.from(text),row.path);
}
const server=parent.sources.find(row=>row.name==='server-source'),serverPath=resolve(root,'hard-v2-startup-bundle-server.mjs');
await writeFile(serverPath,await readFile(server.path),{flag:'wx'});sources.push({...server,path:serverPath,originalSourcePath:server.path});
sources.push({name:'startup-bundle',path:bundlePath,url:bundleUrl,sha256:sha(await readFile(bundlePath))});
sources.push({name:'startup-bundle-map',path:bundlePath+'.map',url:bundleUrl+'.map',sha256:sha(await readFile(bundlePath+'.map'))});
await freeze('startup-bundle-metafile','/__hard_v2/bundle-metafile',await readFile(metadataPath),metadataPath);
await freeze('startup-bundle-preparation','/__hard_v2/bundle-preparation-tool',await readFile(SELF),SELF);
const binaryPath=resolve(toolRoot,'node_modules/@esbuild/win32-x64/esbuild.exe');
const tool={version:esbuild.version,package:await ref(packagePath),lock:await ref(resolve(toolRoot,'package-lock.json')),binary:await ref(binaryPath)};
const body={...parent,status:'PREPARED_SINGLE_FILE_STARTUP_NOT_VERIFIED',sources,
  bundle:{parentPreparation:await ref(parentPath),parentIdentity:sha(JSON.stringify(parent)),tool,inputSources,resolutions,transforms,
    options:{bundle:true,format:'esm',platform:'browser',target:'es2022',splitting:false,minify:false,treeShaking:false,keepNames:true,sourcemap:'external',sourcesContent:true},
    metadataRef:await ref(metadataPath),entryUrl:bundleUrl+'?v=bundle1',algorithmAndBudgetChanged:false,
    boundary:'Original source bytes are pinned inputs. Compiler output canonicalizes internal module URLs and preserves resource asset bases; unrelated original Worker strategies remain explicit external routes. No search or browser measurement occurs during preparation.'}};
await writeFile(resolve(root,'preparation.json'),JSON.stringify({...body,integrity:sha(JSON.stringify(body))})+'\n',{flag:'wx'});
console.log(JSON.stringify({status:body.status,root,identity:sha(JSON.stringify(body)),sources:sources.length,bundleBytes:(await readFile(bundlePath)).length,modules:inputSources.length}));
