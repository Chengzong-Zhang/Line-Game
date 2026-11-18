// Bounded real Chromium acceptance for an already built, isolated v2 bundle.
// Run only in an approved compute gap. No training or user profile access.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, open, readFile, realpath, rename, writeFile } from 'node:fs/promises';
import { dirname, extname, isAbsolute, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../wechat/minigame/node_modules/playwright-core/index.mjs';
import { verifyNativePvPlaySessionV2 } from './verify-native-pv-play-session-v2.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const allowedBase = resolve(repo, 'working/tmp/high-level-ai-20261117/native-pv-play-lab-v2');
const scratch = resolve(repo, 'working/tmp');
const fixedDeadline = 1795034400277;
const hex = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const norm = path => process.platform === 'win32' ? resolve(path).toLowerCase() : resolve(path);
const inside = (path, parent) => norm(path).startsWith(norm(parent) + sep);
const check = (ok, message) => { if (!ok) throw Error(message); };
const args = process.argv.slice(2), opts = {};
for (let i=0;i<args.length;i+=2) {
  check(['--bundle','--candidate-sha256','--report','--run-root'].includes(args[i]) && args[i+1] && !Object.hasOwn(opts,args[i]), 'Invalid options');
  opts[args[i]]=args[i+1];
}
check(args.length===8 && isAbsolute(opts['--bundle']??'') && isAbsolute(opts['--report']??'')
  && isAbsolute(opts['--run-root']??'') && hex(opts['--candidate-sha256']),
  'Use --bundle ABS --candidate-sha256 HEX --report NEW_ABS --run-root SUPERVISED_ABS');
const bundle=resolve(opts['--bundle']), reportPath=resolve(opts['--report']), candidate=opts['--candidate-sha256'];
const runRoot=resolve(opts['--run-root']),self=fileURLToPath(import.meta.url);
check(inside(bundle,allowedBase) && inside(reportPath,scratch), 'Bundle/report must be in their isolated local directories');
check(inside(runRoot,scratch) && norm(reportPath)===norm(resolve(runRoot,'browser-report.json'))
  && norm(await realpath(runRoot))===norm(runRoot) && norm(await realpath(bundle))===norm(bundle)
  && norm(await realpath(dirname(reportPath)))===norm(dirname(reportPath)),
  'Bundle/report parent must be physical');
const started=Date.now(), deadline=Math.min(started+120000,fixedDeadline);
check(deadline-started>5000,'Insufficient time remains in the original compute window');
// The external supervisor's Job Object owns the actual browser tree and the
// full initialization/cleanup wall budget. Its state is sealed and bound to
// this exact worker PID; standalone execution is intentionally refused.
let supervisor=null;
for(let n=0;n<50;n++){
  const value=JSON.parse(await readFile(resolve(runRoot,'supervisor-state.json'),'utf8'));
  const {integrity,...body}=value;
  check(integrity===sha(JSON.stringify(body)),'Corrupt supervisor state');
  if(body.status==='RUNNING' && body.worker_pid===process.pid){supervisor=body;break;}
  await new Promise(done=>setTimeout(done,100));
}
const job=JSON.parse(await readFile(resolve(runRoot,'job.json'),'utf8'));
check(supervisor && norm(job.run_root)===norm(runRoot) && job.absolute_deadline_epoch_ms===fixedDeadline
  && job.max_wall_seconds<=120 && job.worker_wall_seconds<=120 && job.max_restarts===0
  && job.command.includes(self) && job.command.includes(bundle) && job.command.includes(reportPath)
  && job.command.includes(runRoot) && job.command.includes(candidate), 'A bounded independent supervisor job is required');
const identity=sha(JSON.stringify({bundle,candidate,reportPath}));
async function progress(status,units){
  const dest=resolve(runRoot,'progress.json'),tmp=dest+`.${process.pid}.tmp`;
  await writeFile(tmp,JSON.stringify({status,identity,progress_units:units})+'\n');
  for(let n=0;;n++){try{await rename(tmp,dest);break;}catch(e){if(!['EPERM','EACCES','EBUSY'].includes(e.code)||n>=7)throw e;await new Promise(r=>setTimeout(r,20*(n+1)));}}
}
await progress('RUNNING',0);
const manifest=JSON.parse(await readFile(resolve(bundle,'offline-manifest.json')));
const build=JSON.parse(await readFile(resolve(bundle,'build-receipt.json')));
check(manifest.schema==='lifeline-native-pv-play-lab-v2' && manifest.version===build.version
  && norm(bundle)===norm(resolve(allowedBase,manifest.version)) && build.candidate_sha256===candidate,
  'Bundle version/candidate mismatch');
const files=new Map(manifest.files.map(row=>[row.path,row]));
check(files.size===manifest.files.length && files.get('web/assets/candidate.json')?.sha256===candidate, 'Invalid manifest list');
files.set(manifest.worker.path,manifest.worker);
for(const [name,row] of files) {
  check(Date.now()<deadline-1000,'Deadline reached during package inspection');
  const path=resolve(bundle,...name.split('/'));check(inside(path,bundle),'Invalid bundle path');
  const bytes=await readFile(path);check(bytes.length===row.size && sha(bytes)===row.sha256,`Bundle drift: ${name}`);
}
const output=await open(reportPath,'wx'); await output.close();
const evidenceDir=await mkdtemp(resolve(dirname(reportPath),'native-pv-v2-browser-'));
const report={schema:'lifeline-native-pv-play-lab-v2-browser-v1',status:'IN_PROGRESS',candidate_sha256:candidate,
  bundle_version:manifest.version,started_epoch_ms:started,absolute_deadline_epoch_ms:fixedDeadline,
  test_deadline_epoch_ms:deadline,evidence_directory:evidenceDir,cases:[],errors:[],
  scope:'Isolated fresh Chromium profile and fresh 127.0.0.1 origin; real worker/model search; not human, mobile, training or strength acceptance.'};
async function save() {
  const tmp=reportPath+'.tmp';await writeFile(tmp,JSON.stringify(report,null,2)+'\n');
  for(let n=0;;n++){try{await rename(tmp,reportPath);return;}catch(e){if(!['EPERM','EACCES','EBUSY'].includes(e.code)||n>=7)throw e;await new Promise(r=>setTimeout(r,20*(n+1)));}}
}
await save();
let server,browser,context,timedOut=false;
const expiry=setTimeout(()=>{timedOut=true;void context?.close().catch(()=>{});void browser?.close().catch(()=>{});
  server?.closeAllConnections?.();server?.close();},Math.max(1,deadline-Date.now()-1000));
const hardStop=setTimeout(()=>process.exit(75),Math.max(1,deadline-Date.now()));
async function bounded(promise,label,max=30000) {
  const ms=Math.min(max,deadline-Date.now()-1000);check(ms>0,`Deadline before ${label}`);let timer;
  try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(`Timeout: ${label}`)),ms);})]);}
  finally{clearTimeout(timer);}
}
const remaining=(max=30000)=>Math.max(1,Math.min(max,deadline-Date.now()-1000));
const mime={'.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8',
  '.json':'application/json; charset=utf-8','.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8'};
try {
  server=createServer(async(req,res)=>{
    try {
      const url=new URL(req.url,'http://127.0.0.1'),prefix=`/${manifest.version}/`;
      if(req.method!=='GET'||!url.pathname.startsWith(prefix)){res.writeHead(404).end();return;}
      const name=decodeURIComponent(url.pathname.slice(prefix.length)),row=files.get(name);
      if(!row){res.writeHead(404).end();return;}
      const path=resolve(bundle,...name.split('/'));check(inside(path,bundle),'Unexpected served path');
      const bytes=await readFile(path);check(bytes.length===row.size&&sha(bytes)===row.sha256,'Served resource drift');
      res.writeHead(200,{'content-type':mime[extname(path)]??'application/octet-stream','cache-control':'no-store'}).end(bytes);
    }catch(e){report.errors.push(`HTTP: ${e.message}`);res.writeHead(500).end();}
  });
  await bounded(new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);}), 'isolated server');
  const port=server.address().port;check(port!==8879,'Refusing the existing v1 origin');
  report.isolated_origin=`http://127.0.0.1:${port}`;
  const browserPath=process.env.LIFELINE_TEST_BROWSER_EXECUTABLE || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  browser=await bounded(chromium.launch({executablePath:browserPath,headless:true}), 'launch isolated Chromium');
  context=await bounded(browser.newContext({viewport:{width:1200,height:850},locale:'zh-CN',acceptDownloads:true}), 'new isolated profile');
  const page=await bounded(context.newPage(),'new page');
  page.on('pageerror',error=>report.errors.push(`page: ${error.message}`));
  const host='web/tools/relation-play-lab-20261118/index.html',url=`${report.isolated_origin}/${manifest.version}/${host}`;
  await bounded(page.goto(url,{waitUntil:'load',timeout:remaining()}),'open');
  await bounded(page.waitForFunction(()=>{const s=globalThis.__NATIVE_PV_LAB_DEBUG__?.snapshot();return s?.ready && !s.operating;},
    null,{timeout:remaining(30000)}),'offline install');
  const snapshot=()=>page.evaluate(()=>globalThis.__NATIVE_PV_LAB_DEBUG__.snapshot());
  async function waitActions(n,label) {
    await bounded(page.waitForFunction(n=>{const s=globalThis.__NATIVE_PV_LAB_DEBUG__?.snapshot();
      return s && s.actions.length>=n && !s.thinking
        && Number.isFinite(s.actions.at(-1)?.ai?.paintOpportunityMs);},n,{timeout:remaining(25000)}),label,25000);
    const s=await snapshot();check(s.actions.at(-1).ai.paintOpportunityMs<10000,'AI draw opportunity exceeded ten seconds');return s;
  }
  async function exported(label) {
    const waiting=page.waitForEvent('download',{timeout:remaining(10000)});
    await bounded(page.click('#export',{timeout:remaining(10000)}),`${label} export click`,10000);
    const download=await bounded(waiting,`${label} export`,10000),path=resolve(evidenceDir,`${label}.json`);
    await bounded(download.saveAs(path),`${label} save`,10000);
    await bounded(page.waitForFunction(()=>!globalThis.__NATIVE_PV_LAB_DEBUG__?.snapshot().operating,
      null,{timeout:remaining(10000)}),`${label} export idle`,10000);
    const raw=await readFile(path),envelope=JSON.parse(raw);
    return {path,sha256:sha(raw),replay:verifyNativePvPlaySessionV2(envelope,candidate)};
  }
  // Human WHITE: real AI as BLACK. One recorded AI action must complete.
  await bounded(page.selectOption('#seat','WHITE',{timeout:remaining()}),'select white');
  await bounded(page.click('#new-game',{timeout:remaining()}),'white new game');
  const white=await waitActions(1,'black AI action');
  check(white.human==='WHITE' && white.actions[0].actor==='BLACK' && white.actions[0].ai?.candidateSha256===candidate,
    'Black AI result missing candidate evidence');
  await bounded(page.click('#pause',{timeout:remaining()}),'pause after black AI');
  const whiteExport=await exported('human-white');
  check(whiteExport.replay.ai>=1 && whiteExport.replay.human_seat==='WHITE','White replay lacks AI action');
  const saved=await snapshot();
  await bounded(context.setOffline(true),'go offline');
  await bounded(page.reload({waitUntil:'load',timeout:remaining()}),'offline reload');
  await bounded(page.waitForFunction(()=>{const s=globalThis.__NATIVE_PV_LAB_DEBUG__?.snapshot();return s?.ready && !s.operating;},
    null,{timeout:remaining()}),'offline restore');
  const recovered=await snapshot();
  assert.deepEqual(recovered.state,saved.state);assert.deepEqual(recovered.actions,saved.actions);
  await bounded(context.setOffline(false),'return online');
  report.cases.push({case:'human-white-black-ai-offline-restore',status:'PASS',session:whiteExport});await save();await progress('RUNNING',1);
  // Human BLACK: pause/resume, PASS then real AI as WHITE, replay and undo.
  await bounded(page.selectOption('#seat','BLACK',{timeout:remaining()}),'select black');
  await bounded(page.click('#new-game',{timeout:remaining()}),'black new game');
  await bounded(page.click('#pause',{timeout:remaining()}),'pause');check((await snapshot()).paused,'Pause did not persist');
  await bounded(page.click('#resume',{timeout:remaining()}),'resume');
  await bounded(page.click('#pass',{timeout:remaining()}),'human PASS');
  const black=await waitActions(2,'white AI action');
  check(black.human==='BLACK' && black.actions[0].type==='skip' && black.actions[1].actor==='WHITE'
    && black.actions[1].ai?.candidateSha256===candidate,'White AI result missing candidate evidence');
  const blackExport=await exported('human-black');
  check(blackExport.replay.ai>=1 && blackExport.replay.human_seat==='BLACK','Black replay lacks AI action');
  await bounded(page.click('#undo',{timeout:remaining()}),'undo');
  await bounded(page.waitForFunction(()=>{const s=globalThis.__NATIVE_PV_LAB_DEBUG__?.snapshot();return s && s.paused && s.actions.length===0;},
    null,{timeout:remaining(10000)}),'undo completion');
  report.cases.push({case:'human-black-white-ai-pass-pause-undo',status:'PASS',session:blackExport});await save();await progress('RUNNING',2);
  check(report.errors.length===0,'Unexpected browser or server errors');
  report.status='CLEANUP_PENDING';await save();
} catch(e) {
  report.status=timedOut || Date.now()>=deadline-1000 ? 'INCOMPLETE_DEADLINE' : 'FAIL';
  report.errors.push(e.stack??String(e));process.exitCode=report.status==='INCOMPLETE_DEADLINE'?75:1;
  try{await save();}catch{}
} finally {
  const cleanup=[];
  try{if(context)await context.close();}catch(e){cleanup.push(`context: ${e.message}`);}
  try{if(browser)await browser.close();}catch(e){cleanup.push(`browser: ${e.message}`);}
  server?.closeAllConnections?.();
  await new Promise(done=>server?server.close(error=>{if(error)cleanup.push(`server: ${error.message}`);done();}):done());
  if(report.status==='CLEANUP_PENDING') {
    if(!timedOut && Date.now()<deadline && cleanup.length===0) report.status='PASS_SCOPED_REAL_CHROMIUM';
    else {report.status=timedOut || Date.now()>=deadline?'INCOMPLETE_DEADLINE':'FAIL';process.exitCode=report.status==='FAIL'?1:75;}
  }
  report.finished_epoch_ms=Date.now();report.wall_ms=report.finished_epoch_ms-started;
  report.errors.push(...cleanup);
  try{
    await save();
    // A short UI acceptance is one-shot. YIELDED would allow the generic
    // supervisor to launch again after progress despite max_restarts=0.
    await progress(report.status==='PASS_SCOPED_REAL_CHROMIUM'?'COMPLETE':'FAILED',report.cases.length);
  }catch(e){console.error('Cannot save browser report:',e.message);process.exitCode=1;}
  clearTimeout(expiry);clearTimeout(hardStop);
  console.log(JSON.stringify({status:report.status,report:reportPath,cases:report.cases.length}));
}
