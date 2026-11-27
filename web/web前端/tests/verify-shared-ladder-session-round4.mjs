import assert from 'node:assert/strict';
import { SharedLadderSession } from '../SharedLadderSession.js';
globalThis.location = new URL('https://example.test/');

const status = mode => ({enabled:true,protocol:1,ladder:'ladder-v3-conservative',webLogin:true,webAuthMode:mode,passwordLogin:mode==='password'});
const response = (body, code=200) => ({status:code,ok:code===200,json:async()=>body});
let calls=[];
const fetcher = async (path, options) => {
  calls.push({path,options});
  if(path==='/api/wechat/status')return response(status('legacy-jwt'));
  if(path==='/api/wechat/login/web')return response({protocol:1,token:'shared-test',expiresIn:3600});
  throw new Error('unexpected path');
};
const bridge=new SharedLadderSession({fetchImpl:fetcher});
bridge.setIdentity({username:'alice',token:'web-test',authOrigin:'https://example.test'});
assert.deepEqual(await bridge.ensure(),{status:'ready',token:'shared-test'});
assert.deepEqual(calls.map(c=>c.path),['/api/wechat/status','/api/wechat/login/web']);
assert.equal(calls[1].options.headers.Authorization,'Bearer web-test');
assert.ok(calls.every(c=>c.options.redirect==='error' && c.path.startsWith('/api/wechat/')));
await bridge.ensure();assert.equal(calls.length,2,'session is reused');
bridge.setIdentity({username:'bob',token:'web-test-2',authOrigin:'https://example.test'});assert.equal(bridge.session,null);
await bridge.ensure();assert.equal(calls[3].options.headers.Authorization,'Bearer web-test-2');
bridge.setIdentity({username:'',token:''});assert.equal((await bridge.ensure()).status,'signed-out');
bridge.dispose();

calls=[];
const passwordBridge=new SharedLadderSession({fetchImpl:async(path,options)=>{
  calls.push({path,options});
  if(path==='/api/wechat/status')return response(status('password'));
  if(path==='/api/wechat/login/password-session')return response({protocol:1,token:'password-shared',expiresIn:120});
  throw new Error('unexpected path');
}});
passwordBridge.setIdentity({username:'alice',token:'web-test',authOrigin:'https://example.test'});
assert.equal((await passwordBridge.ensure()).status,'password-required');
assert.deepEqual(calls.map(c=>c.path),['/api/wechat/status'],'no credentials sent without explicit password verification');
assert.equal((await passwordBridge.verifyPassword('test-password')).status,'ready');
assert.deepEqual(JSON.parse(calls[1].options.body),{username:'alice',password:'test-password'});
assert.equal(calls[1].options.headers.Authorization,undefined);
assert.equal(JSON.stringify({identity:passwordBridge.identity,session:passwordBridge.session,capability:passwordBridge.capability}).includes('test-password'),false,'password is not retained in session');
passwordBridge.dispose();

const unavailable=new SharedLadderSession({fetchImpl:async()=>response({enabled:false,protocol:1})});
unavailable.setIdentity({username:'alice',token:'web-test',authOrigin:'https://example.test'});
assert.equal((await unavailable.ensure()).status,'unavailable');unavailable.dispose();
const missingCapability=new SharedLadderSession({fetchImpl:async()=>response({enabled:true,protocol:1,webLogin:true})});
missingCapability.setIdentity({username:'alice',token:'web-test',authOrigin:'https://example.test'});
assert.equal((await missingCapability.ensure()).status,'unavailable');missingCapability.dispose();
for (const mode of [undefined, '', 'unknown']) {
  const attempted=[];
  const unsupported=new SharedLadderSession({fetchImpl:async(path)=>{
    attempted.push(path); return response({...status('legacy-jwt'),webAuthMode:mode});
  }});
  unsupported.setIdentity({username:'alice',token:'web-test',authOrigin:'https://example.test'});
  assert.equal((await unsupported.ensure()).status,'unavailable',`reject undeclared mode ${mode}`);
  assert.deepEqual(attempted,['/api/wechat/status'],'no login request without an explicit supported mode');
  unsupported.dispose();
}
for (const mode of ['legacy-jwt','password']) for (const origin of [undefined, 'https://other.example']) {
  const attempted=[];
  const isolated=new SharedLadderSession({fetchImpl:async(path)=>{attempted.push(path);return response(status(mode));}});
  isolated.setIdentity({username:'alice',token:'web-test',authOrigin:origin});
  assert.equal((await isolated.ensure()).status,'origin-mismatch');
  assert.equal((await isolated.verifyPassword('test-password')).status,'origin-mismatch');
  assert.deepEqual(attempted,['/api/wechat/status'],'unknown or cross-origin identity sends neither token nor password');
  isolated.dispose();
}

let resolveExchange, exchangeStarted;
const started=new Promise(resolve=>{exchangeStarted=resolve;});
const raced=new SharedLadderSession({fetchImpl:async(path,options)=>{
  if(path==='/api/wechat/status')return response(status('legacy-jwt'));
  exchangeStarted();return new Promise(resolve=>{resolveExchange=()=>resolve(response({protocol:1,token:'stale',expiresIn:3600}));});
}});
raced.setIdentity({username:'alice',token:'old',authOrigin:'https://example.test'});
const pending=raced.ensure();await started;
raced.setIdentity({username:'bob',token:'new',authOrigin:'https://example.test'});resolveExchange();
assert.equal((await pending).status,'cancelled');assert.equal(raced.session,null,'stale response cannot restore old identity');
raced.dispose();

let resolveBoard, boardSignal;
const readRace=new SharedLadderSession({fetchImpl:async(path,options)=>{
  boardSignal=options.signal;
  return new Promise(resolve=>{resolveBoard=()=>resolve(response({board:'ai',entries:[],total:0}));});
}});
readRace.setIdentity({username:'alice',token:'old',authOrigin:'https://example.test'});
const pendingBoard=readRace.request('/api/wechat/ladder/ai',{headers:{Authorization:'Bearer shared'}});
readRace.setIdentity({username:'',token:''});
assert.equal(boardSignal.aborted,true,'logout aborts in-flight leaderboard read');resolveBoard();
assert.equal((await pendingBoard).status,'cancelled');readRace.dispose();

let resolvePassword;
const passwordRace=new SharedLadderSession({fetchImpl:async(path)=>{
  if(path==='/api/wechat/status')return response(status('password'));
  return new Promise(resolve=>{resolvePassword=()=>resolve(response({protocol:1,token:'stale-password',expiresIn:3600}));});
}});
passwordRace.setIdentity({username:'alice',token:'old',authOrigin:'https://example.test'});await passwordRace.ensure();
const pendingPassword=passwordRace.verifyPassword('test-password');
passwordRace.setIdentity({username:'bob',token:'new',authOrigin:'https://example.test'});resolvePassword();
assert.equal((await pendingPassword).status,'cancelled');assert.equal(passwordRace.session,null);passwordRace.dispose();

let clock=1000, expired=0;
const expiry=new SharedLadderSession({now:()=>clock,onExpire:()=>expired++,fetchImpl:async path=>path.endsWith('/status')?response(status('legacy-jwt')):response({protocol:1,token:'short',expiresIn:61})});
expiry.setIdentity({username:'alice',token:'old',authOrigin:'https://example.test'});await expiry.ensure();
clock=3000;await expiry.ensure();assert.equal(expired,1,'expired session is cleared before reauthentication');expiry.dispose();

// Exercise the component's explicit password action, including clearing the
// form before the request and handling a real service-shaped response.
const watchers=[], mounted=[];
globalThis.Vue={ref:value=>({value}),watch:(source,callback)=>watchers.push({source,callback}),onMounted:callback=>mounted.push(callback),onBeforeUnmount:()=>{}};
let passwordRequest;
globalThis.fetch=async(path,options)=>{
  if(path==='/api/wechat/status')return response(status('password'));
  if(path==='/api/wechat/login/password-session')return new Promise(resolve=>{passwordRequest={options,resolve};});
  if(path==='/api/wechat/ladder/ai')return response({board:'ai',entries:[{rank:1,displayName:'A',points:800}],total:1});
  throw new Error('unexpected path');
};
const {SharedLadderPanel}=await import('../SharedLadder.js');
const props={auth:{username:'alice',token:'web-test',authOrigin:'https://example.test'},language:'en'};
const panel=SharedLadderPanel.setup(props);for(const run of mounted)run();
await panel.open('ai');assert.equal(panel.result.value.status,'password-required');
panel.password.value='test-password';const submitting=panel.submitPassword();
assert.equal(panel.password.value,'');assert.ok(passwordRequest);
passwordRequest.resolve(response({protocol:1,token:'shared',expiresIn:3600}));await submitting;
assert.equal(panel.result.value.status,'ready');
props.auth={username:'',token:''};watchers[0].callback();
assert.equal(panel.result.value,null,'logout clears previous account results');
let injectedCalls=0;
globalThis.LIFELINE_SHARED_LADDER={enabled:true,getSharedSession:async()=>{injectedCalls++;return {token:'stale'};}};
await panel.open('ai');
assert.equal(panel.result.value.status,'signed-out','logout cannot reopen an unbound injected session');
assert.equal(injectedCalls,0,'the unbound injection hook is no longer used');
delete globalThis.LIFELINE_SHARED_LADDER;
console.log('PASS: same-origin capability, both auth modes, logout, expiry, cancellation, and password form');
