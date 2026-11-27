// Local-only browser verification host, including compact test receipts.
import { createServer } from "node:http";
import { readFile,mkdir,writeFile } from "node:fs/promises";
import { resolve,extname,sep } from "node:path";
const frontend=resolve("web/web前端"), local=resolve("local_artifacts/multiplayer-20261022/browser");
await mkdir(local,{recursive:true});
const types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".json":"application/json",".css":"text/css",".svg":"image/svg+xml",".png":"image/png",".f32":"application/octet-stream"};
createServer(async(req,res)=>{
  try{
    const path=decodeURIComponent(new URL(req.url,"http://127.0.0.1").pathname);
    if(req.method==="POST"&&path==="/__multiplayer/report"){
      let body=""; for await(const chunk of req){body+=chunk;if(body.length>5e6)throw new Error("Oversized report");}
      const data=JSON.parse(body);if(data.schema!=="lifeline-multiplayer-browser-v1")throw new Error("Invalid receipt");
      await writeFile(resolve(local,`report-${Date.now()}.json`),JSON.stringify(data,null,2)+"\n");
      res.writeHead(200,{"Content-Type":"application/json"});res.end('{"saved":true}');return;
    }
    if(req.method!=="GET"){res.writeHead(405);res.end();return;}
    const file=path==="/__multiplayer/fixtures"?resolve("local_artifacts/multiplayer-20261022/latency/fixtures.json")
      :resolve(frontend,`.${path==="/"?"/index.html":path}`);
    if(path!=="/__multiplayer/fixtures"&&!file.startsWith(frontend+sep))throw new Error("Invalid path");
    const bytes=await readFile(file);res.writeHead(200,{"Content-Type":types[extname(file)]??"application/octet-stream","Cache-Control":"no-store"});res.end(bytes);
  }catch(e){res.writeHead(e.code==="ENOENT"?404:400);res.end("Local verification request failed");}
}).listen(8782,"127.0.0.1",()=>console.log("Multiplayer verification http://127.0.0.1:8782"));
