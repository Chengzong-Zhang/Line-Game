// Fresh profile only; two short UI/search fixtures, never human strength evidence.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from '../../wechat/minigame/node_modules/playwright-core/index.mjs';
const started=Date.now(),deadline=1795365000000;
assert(started+60000<deadline,'Insufficient original compute window');
const base='http://127.0.0.1:8918',dir=resolve('working/tmp/high-level-ai-20261117/native-pv-generalization-10h-1795329000000/anonymous-live-check-20261122');
await mkdir(dir);const errors=[],cases=[];let browser,context;
const hard=setTimeout(()=>process.exit(75),60000);
try{
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 context=await browser.newContext({locale:'zh-CN',viewport:{width:1200,height:850}});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/',{waitUntil:'load',timeout:15000});
 const landing=await page.locator('body').innerText();
 assert(landing.includes('两位对手，四局比较'));
 assert(!/bfc28d61|d0fcb520|71927bf1|73b2639d/i.test(landing));
 const locations={};
 for(const label of ['a','b']){
  await page.goto(base+'/'+label+'/',{waitUntil:'load',timeout:15000});
  await page.waitForFunction(()=>{const s=globalThis.__NATIVE_PV_LAB_DEBUG__?.snapshot();return s?.ready&&!s.operating;},null,{timeout:20000});
  locations[label]=page.url();assert(new URL(locations[label]).pathname.includes('/'+label+'/'));
  assert(await page.locator('#new-game').isEnabled());
  assert(!/bfc28d61|d0fcb520|71927bf1|73b2639d/i.test(await page.locator('body').innerText()));
  await page.selectOption('#seat','WHITE');await page.click('#new-game');
  await page.waitForFunction(()=>{const s=globalThis.__NATIVE_PV_LAB_DEBUG__?.snapshot();return s?.actions.length>=1&&!s.thinking&&Number.isFinite(s.actions.at(-1)?.ai?.paintOpportunityMs);},null,{timeout:20000});
  const snap=await page.evaluate(()=>globalThis.__NATIVE_PV_LAB_DEBUG__.snapshot());
  const timing=snap.actions.at(-1).ai;assert(timing.paintOpportunityMs<10000);
  cases.push({label,offline_ready:true,ai_actions:snap.actions.filter(x=>x.ai).length,paint_opportunity_ms:timing.paintOpportunityMs});
 }
 await context.setOffline(true);
 for(const label of ['a','b']){
  await page.goto(locations[label],{waitUntil:'load',timeout:15000});
  await page.waitForFunction(()=>{const s=globalThis.__NATIVE_PV_LAB_DEBUG__?.snapshot();return s?.ready&&!s.operating;},null,{timeout:15000});
  cases.find(x=>x.label===label).offline_reload=true;
 }
 assert.equal(errors.length,0);
 const source=await readFile(new URL('./anonymous-native-pv-comparison-20261122.mjs',import.meta.url));
 const report={schema:'lifeline-anonymous-live-preview-v1',status:'PASS_FRESH_CHROMIUM_BOTH_SLOTS_AND_OFFLINE',source_sha256:createHash('sha256').update(source).digest('hex'),origin:base,cases,errors,wall_ms:Date.now()-started,scope:'Two automatic UI fixtures. Slot mapping is private; not a human game, human blind test, phone or strength admission.'};
 await writeFile(resolve(dir,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(report));
}finally{await context?.close();await browser?.close();clearTimeout(hard);}
