// Format/path guard only; no data selection, labels, scoring or audit rules.
import assert from 'node:assert/strict';
import { readFile, realpath, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createReader, sha, HEX } from './multiplayer-conditional-io-v2.mjs';

export function createHeuristicReader(){
  const base=createReader(),physical=new Set(),canonical=new Set();let dirty=false;
  function block(paths){base.block(paths);dirty=true;}
  async function guard(path){
    if(dirty){for(const forbidden of base.forbidden){
      try{const real=await realpath(forbidden),info=await stat(real);canonical.add(real.toLowerCase());physical.add(`${info.dev}:${info.ino}`);}
      catch(error){if(error.code!=='ENOENT')throw error;}
    }dirty=false;}
    const absolute=resolve(path);assert(!base.forbidden.has(absolute.toLowerCase()),'Heldout artifact must remain unopened');
    const real=await realpath(absolute),info=await stat(real);
    assert(!canonical.has(real.toLowerCase())&&!physical.has(`${info.dev}:${info.ino}`),'Heldout physical alias must remain unopened');
    return absolute;
  }
  async function read(ref,options){await guard(ref.path);return base.read(ref,options);}
  async function readPath(path,options){await guard(path);return base.readPath(path,options);}
  async function readBytes(ref){assert(ref&&HEX.test(ref.sha256),'Explicit binary/source byte identity required');
    const path=await guard(ref.path),bytes=await readFile(path);assert.equal(sha(bytes),ref.sha256,`Artifact drift: ${path}`);base.files[path]=ref.sha256;return bytes;}
  return{files:base.files,forbidden:base.forbidden,block,guard,read,readPath,readBytes};
}
