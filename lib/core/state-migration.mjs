import fs from "node:fs";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {assertScopedPath,statIfPresent} from "./paths.mjs";
import {validateState,sha256,canonicalJSON} from "./environment-docs.mjs";
import {digestSkill} from "./skill-fingerprint.mjs";
import {assertOperationClear,operationResources,withOperationLocks} from "./operation-locks.mjs";

const LIMIT=8*1024*1024;
const skillName=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
const validName=n=>skillName.test(n)&&!["constructor","prototype","__proto__"].includes(n.toLowerCase());
function readSafe(file,anchor){
 assertScopedPath(anchor,file,{leaf:"file"});
 const st=statIfPresent(file);
 if(!st)return null;
 if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size>LIMIT)throw Error("Unsafe state or legacy lock file; preserved");
 return fs.readFileSync(file);
}
function parseJSON(bytes,label){
 try{return JSON.parse(bytes.toString("utf8"));}catch{throw Error(label+" is not valid JSON; preserved");}
}
function legacyRecords(bytes){
 if(!bytes)return new Map();
 const doc=parseJSON(bytes,"Legacy skill lock");
 if(!doc||doc.version!==1||!doc.skills||typeof doc.skills!=="object"||Array.isArray(doc.skills)||Object.keys(doc).some(k=>!["version","skills"].includes(k)))throw Error("Unsupported legacy skill lock; preserved");
 const result=new Map(),seen=new Set();
 for(const [name,r] of Object.entries(doc.skills)){
  if(!validName(name)||seen.has(name.toLowerCase())||!r||typeof r!=="object"||Array.isArray(r)||Object.keys(r).some(k=>!["sha256","source","commit","toolboxVersion"].includes(k))||!/^[a-f0-9]{64}$/.test(r.sha256)||typeof r.toolboxVersion!=="string"||!/^0\.4\.(0|[1-9][0-9]*)$/.test(r.toolboxVersion))throw Error("Invalid legacy ownership record; preserved");
  let source;
  if(r.source==="bundled"&&r.commit===null)source={kind:"bundled"};
  else if(typeof r.source==="string"&&/^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(r.source)&&typeof r.commit==="string"&&/^[a-f0-9]{40}$/.test(r.commit))source={kind:"git",repository:r.source,commit:r.commit};
  else throw Error("Invalid legacy skill origin; preserved");
  result.set(name,{id:"skill:"+name.toLowerCase(),ownership:"managed",evidence:"legacy-lock-v1",recordedSha256:r.sha256,source,toolboxVersion:r.toolboxVersion});
  seen.add(name.toLowerCase());
 }
 return result;
}
export function scopeIdentity(loc){
 const key=process.platform==="win32"?loc.skillDir.toLowerCase():loc.skillDir;
 return sha256("agent-toolbox:opencode:skill-store:v1\0"+key);
}
export function statePath(loc){return path.join(loc.dataDir,"state","v1",scopeIdentity(loc)+".json");}
function observeManaged(loc,name,record){
 const dst=path.join(loc.skillDir,name);
 let observedSha256=null,health="unverified";
 try{
  assertScopedPath(loc.skillAnchor,dst);
  if(!statIfPresent(dst))health="missing";
  else{
   const skill=statIfPresent(path.join(dst,"SKILL.md"));
   if(skill?.isFile()&&!skill.isSymbolicLink()){
    observedSha256=digestSkill(dst);
    health=observedSha256===record.recordedSha256?"intact":"modified";
   }
  }
 }catch{/* Never adopt or follow an unsafe or unreadable directory. */}
 return {...record,observedSha256,health};
}
export function inspectMigration(loc){
 assertScopedPath(loc.skillAnchor,loc.skillDir);
 const legacyFile=path.join(loc.skillDir,".agent-toolbox-lock.json");
 const legacyBytes=readSafe(legacyFile,loc.skillAnchor);
 const known=legacyRecords(legacyBytes),records=[],seen=new Set();
 const present=statIfPresent(loc.skillDir);
 for(const [name,record] of known){
  records.push(observeManaged(loc,name,record));
  seen.add(name.toLowerCase());
 }
 if(present){
  const names=fs.readdirSync(loc.skillDir,{withFileTypes:true});
  const observed=new Set();
  for(const ent of names){
   const n=ent.name;
   if(!validName(n))continue;
   const key=n.toLowerCase();
   if(observed.has(key))throw Error("Ambiguous case-insensitive skill names; preserved");
   observed.add(key);
   if(seen.has(key)){
    // On case-sensitive filesystems an unrelated case variant must not
    // inherit ownership from a legacy name.
    if(process.platform!=="win32"&&!known.has(n))throw Error("Legacy skill name casing differs; review manually");
    continue;
   }
   const dir=path.join(loc.skillDir,n);
   if(ent.isSymbolicLink()){
    records.push({id:"skill:"+key,ownership:"external",evidence:"observed-only",health:"unverified"});
   }else if(ent.isDirectory()){
    const skill=statIfPresent(path.join(dir,"SKILL.md"));
    if(skill?.isFile()||skill?.isSymbolicLink())records.push({id:"skill:"+key,ownership:"external",evidence:"observed-only",health:skill.isSymbolicLink()?"unverified":"present"});
   }
  }
 }
 records.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const doc=validateState({schemaVersion:1,kind:"skill-migration-snapshot",scopeKey:scopeIdentity(loc),scope:loc.scope,skillTarget:loc.target,legacyLockSha256:legacyBytes?sha256(legacyBytes):null,components:records});
 return {doc,present:!!present};
}
function readState(loc){
 const file=statePath(loc),bytes=readSafe(file,loc.dataAnchor);
 if(!bytes)return {file,bytes:null,doc:null};
 const doc=validateState(parseJSON(bytes,"Local state"));
 if(doc.scopeKey!==scopeIdentity(loc)||doc.scope!==loc.scope||doc.skillTarget!==loc.target)throw Error("Existing state belongs to a different scope binding; preserved");
 return {file,bytes,doc};
}
function persist(loc,doc,old){
 const file=old.file,dir=path.dirname(file);
 assertScopedPath(loc.dataAnchor,file,{leaf:"file"});
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 assertScopedPath(loc.dataAnchor,file,{leaf:"file"});
 const latest=readSafe(file,loc.dataAnchor);
 if((latest===null)!==(old.bytes===null)||latest&&old.bytes&&!latest.equals(old.bytes))throw Error("Local state changed concurrently; preserved");
 const tmp=file+".tmp-"+randomUUID();
 let owned=false,fd;
 try{
  fd=fs.openSync(tmp,"wx",0o600);owned=true;
  fs.writeFileSync(fd,JSON.stringify(doc,null,2)+"\n");
  fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
  assertScopedPath(loc.dataAnchor,file,{leaf:"file"});
  const current=readSafe(file,loc.dataAnchor);
  if((current===null)!==(old.bytes===null)||current&&old.bytes&&!current.equals(old.bytes))throw Error("Local state changed concurrently; preserved");
  if(old.bytes===null){
   // Publish without replacing a file created concurrently.
   fs.linkSync(tmp,file);fs.unlinkSync(tmp);owned=false;
  }else{fs.renameSync(tmp,file);owned=false;}
 }finally{if(fd!==undefined)fs.closeSync(fd);if(owned)fs.unlinkSync(tmp);}
}
function summarize(doc){
 const managed=doc.components.filter(x=>x.ownership==="managed");
 return {managed:managed.length,intact:managed.filter(x=>x.health==="intact").length,modified:managed.filter(x=>x.health==="modified").length,missing:managed.filter(x=>x.health==="missing").length,unverified:managed.filter(x=>x.health==="unverified").length,external:doc.components.length-managed.length};
}
export function migrateState(loc,{dryRun=false,confirmed=false}={}){
 if(!dryRun&&!confirmed)throw Error("Use --yes to confirm migration of local ownership metadata.");
 const resources=operationResources(loc,["skills"],"migrate-state");
 assertOperationClear(resources,loc);
 const preview=inspectMigration(loc),old=readState(loc);
 if(dryRun)return {action:"plan",...summarize(preview.doc),doc:preview.doc};
 if(!preview.present){
  // Do not create the skill store or replace an earlier snapshot merely
  // because its backing directory is temporarily absent.
  return {action:"no-store",...summarize(preview.doc),doc:preview.doc};
 }
 return withOperationLocks(resources,"migrate-state",loc,()=>{
  const {doc,present}=inspectMigration(loc),current=readState(loc);
  if(!present||canonicalJSON(doc)!==canonicalJSON(preview.doc)||canonicalJSON(current.doc)!==canonicalJSON(old.doc))throw Error("Migration inputs changed; inspect and retry.");
  if(current.doc&&canonicalJSON(current.doc)===canonicalJSON(doc))return {action:"unchanged",...summarize(doc),doc};
  persist(loc,doc,current);
  return {action:"written",...summarize(doc),doc};
 });
}
