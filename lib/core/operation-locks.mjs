import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {assertScopedPath,statIfPresent} from "./paths.mjs";

const MAX_BYTES=8192;
export class RecoveryRequired extends Error{
 constructor(message){super(message);this.name="RecoveryRequired";}
}
function localIdentity(){
 let boot=null,namespace=null;
 if(process.platform==="linux"){
  try{boot=fs.readFileSync("/proc/sys/kernel/random/boot_id","utf8").trim();}catch{}
  try{namespace=fs.readlinkSync("/proc/self/ns/pid");}catch{}
 }
 return {host:os.hostname(),platform:process.platform,boot,namespace};
}
function sameContext(record,identity){
 return record.host===identity.host&&record.platform===identity.platform&&record.boot===identity.boot&&record.namespace===identity.namespace;
}
function validRecord(r){
 return r&&r.version===1&&typeof r.id==="string"&&/^[a-f0-9-]{36}$/.test(r.id)&&
 Number.isSafeInteger(r.pid)&&r.pid>0&&r.pid<=2147483647&&typeof r.host==="string"&&
 typeof r.platform==="string"&&(r.boot===null||typeof r.boot==="string")&&
 (r.namespace===null||typeof r.namespace==="string")&&typeof r.startedAt==="string"&&
 Number.isFinite(Date.parse(r.startedAt))&&["install","update","uninstall","migrate-state"].includes(r.command)&&
 ["skills","config","tools","mcp-data"].includes(r.resource);
}
function readRecord(resource){
 const st=statIfPresent(resource.file);
 if(!st)return {state:"absent"};
 if(st.isSymbolicLink()||!st.isFile()||st.size>MAX_BYTES||st.nlink!==1)return {state:"unknown",reason:"unsafe lock file"};
 try{
  const r=JSON.parse(fs.readFileSync(resource.file,"utf8"));
  if(!validRecord(r)||r.resource!==resource.kind)return {state:"unknown",reason:"legacy, incomplete or invalid lock"};
  return {state:"record",record:r,stat:st};
 }catch{return {state:"unknown",reason:"legacy, incomplete or invalid lock"};}
}
// PID liveness is a conservative test, never permission to delete a lock.
// A reused PID is considered active. A different boot/namespace/host is unknown.
export function inspectLock(resource,{identity=localIdentity(),probe=pid=>process.kill(pid,0)}={}){
 try{assertScopedPath(resource.anchor,resource.file,{leaf:"file"});}catch{return {state:"unknown",reason:"unsafe lock path"};}
 let found;try{found=readRecord(resource);}catch{return {state:"unknown",reason:"lock could not be read"};}
 if(found.state!=="record")return found;
 const r=found.record,owner={pid:r.pid,startedAt:r.startedAt,command:r.command};
 if(!sameContext(r,identity))return {state:"unknown",reason:"different host, boot or PID namespace",...owner};
 try{probe(r.pid);return {state:"active",...owner};}
 catch(e){
  if(e.code==="ESRCH")return {state:"stale",reason:"recorded PID not running; manual recovery required",...owner};
  return {state:"unknown",reason:"process liveness could not be established",...owner};
 }
}
function resource(kind,anchor,dir,name){return {kind,anchor,file:path.join(dir,name)};}
export function operationResources(loc,parts,command){
 const all=[
  resource("skills",loc.skillAnchor,loc.skillDir,".agent-toolbox-operation.lock"),
  resource("config",loc.configAnchor,loc.projectDir||loc.configDir,".agent-toolbox-config-operation.lock"),
  resource("tools",loc.home,loc.home,".agent-toolbox-tools-operation.lock"),
  resource("mcp-data",loc.dataAnchor,loc.dataDir,".agent-toolbox-mcp-operation.lock")
 ];
 if(!parts)return all;
 const needsConfig=parts.some(x=>["mcps","plugins","hooks"].includes(x))||(loc.scope==="custom"&&parts.includes("skills")&&command==="install");
 const globalExternal=loc.scope==="global"&&parts.some(x=>["tools","plugins","mcps"].includes(x));
 return all.filter(r=>r.kind==="skills"?parts.includes("skills"):r.kind==="config"?needsConfig:r.kind==="tools"?globalExternal:r.kind==="mcp-data"?loc.scope==="global"&&parts.includes("mcps"):false);
}
function pendingNames(anchor,dir,match){
 try{assertScopedPath(anchor,dir);}catch{return [];}
 const st=statIfPresent(dir);
 if(!st)return [];
 if(!st.isDirectory()||st.isSymbolicLink())return [];
 return fs.readdirSync(dir).filter(match).sort().map(n=>path.join(dir,n));
}
export function pendingArtifacts(resource,loc){
 if(resource.kind==="skills")return pendingNames(loc.skillAnchor,loc.skillDir,n=>/^\.toolbox-/.test(n)||/^\.agent-toolbox-lock\.json\.tmp-/.test(n));
 if(resource.kind==="config"){
  return [...new Set([loc.configDir,...(loc.projectDir?[loc.projectDir]:[])])].flatMap(dir=>pendingNames(loc.configAnchor,dir,n=>/^opencode\.jsonc?\.agent-toolbox\.tmp-/.test(n)));
 }
 return [];
}
export function assertOperationClear(resources,loc,{owned=new Set()}={}){
 for(const r of resources){
  if(!owned.has(r.file)){
   const info=inspectLock(r);
   if(info.state!=="absent")throw Error("operation lock exists ("+info.state+"): "+r.file+". Run agent-toolbox locks with the same scope; manual recovery may be required.");
  }
  const pending=pendingArtifacts(r,loc);
  if(pending.length)throw Error("Interrupted operation artifacts require review: "+pending[0]+". Run agent-toolbox locks.");
 }
}
function acquire(resource,command){
 assertScopedPath(resource.anchor,resource.file,{leaf:"file"});
 fs.mkdirSync(path.dirname(resource.file),{recursive:true});
 assertScopedPath(resource.anchor,resource.file,{leaf:"file"});
 const record={version:1,id:randomUUID(),pid:process.pid,...localIdentity(),startedAt:new Date().toISOString(),command,resource:resource.kind};
 let fd;
 try{fd=fs.openSync(resource.file,"wx",0o600);}
 catch(e){if(e.code==="EEXIST")throw Error("Operation lock exists: "+resource.file);throw e;}
 try{
  fs.writeFileSync(fd,JSON.stringify(record)+"\n");
  fs.fsyncSync(fd);
 }catch{
  // Empty/partial lock must remain. Its state is unknown and fail closed.
  throw new RecoveryRequired("Could not persist operation lock; inspect manually: "+resource.file);
 }finally{fs.closeSync(fd);}
 return {resource,record};
}
function release({resource,record}){
 assertScopedPath(resource.anchor,resource.file,{leaf:"file"});
 const found=readRecord(resource);
 if(found.state!=="record"||found.record.id!==record.id)throw new RecoveryRequired("Operation lock ownership changed; preserved: "+resource.file);
 fs.unlinkSync(resource.file);
}
export function withOperationLocks(resources,command,loc,fn){
 const acquired=[];
 let retain=false;
 try{
  // Global deterministic order prevents cooperating processes deadlocking.
  for(const resource of [...resources].sort((a,b)=>a.file<b.file?-1:a.file>b.file?1:0))acquired.push(acquire(resource,command));
  const owned=new Set(acquired.map(x=>x.resource.file));
  assertOperationClear(resources,loc,{owned});
  return fn(owned);
 }catch(e){
  if(e instanceof RecoveryRequired)retain=true;
  throw e;
 }finally{
  if(!retain){
   // Release only our own tokens; never remove another owner's lock.
   const errors=[];
   for(const entry of acquired.reverse())try{release(entry);}catch(e){errors.push(e.message);}
   if(errors.length)throw new RecoveryRequired(errors.join("; "));
  }
 }
}
export function reportLocks(loc){
 for(const r of operationResources(loc)){
  const info=inspectLock(r);
  console.log(r.kind+": "+info.state+" | "+r.file);
  if(info.pid)console.log("  PID "+info.pid+" | "+info.command+" | "+info.startedAt);
  if(info.reason)console.log("  "+info.reason);
  for(const f of pendingArtifacts(r,loc))console.log("  Pending artifact (preserved): "+f);
 }
 console.log("Read-only inspection. Never remove an active or unknown lock. Review recovery instructions before quarantining stale locks.");
}
