import fs from "node:fs";
import path from "node:path";
import {parse} from "jsonc-parser";
import {ancestors,assertScopedPath,statIfPresent} from "../core/paths.mjs";

const names=["opencode.json","opencode.jsonc"];
export function configCandidates(dir,p=path){return names.map(n=>p.join(dir,n));}
// Discovery mirrors documented low-to-high project ordering. It is
// informational only: the writer may never select an ancestor config.
export function discoverConfigSources(loc,{io=fs,p=path}={}){
 const global=configCandidates(loc.globalConfig,p);
 const tree=loc.projectDir?ancestors(loc.projectDir,p):[];
 const direct=tree.flatMap(d=>configCandidates(d,p));
 const dot=tree.flatMap(d=>configCandidates(p.join(d,".opencode"),p));
 return [...new Set([...global,...direct,...dot])].filter(f=>{try{return !!statIfPresent(f,io);}catch{return false;}});
}
export function writableConfigFile(loc,{io=fs,p=path}={}){
 assertScopedPath(loc.configAnchor,loc.configDir,{io,p});
 const candidates=configCandidates(loc.configDir,p);
 if(loc.projectDir)candidates.push(...configCandidates(loc.projectDir,p));
 const found=candidates.filter(f=>{try{return !!statIfPresent(f,io);}catch{return false;}});
 if(found.length>1)throw Error("Multiple OpenCode config files exist in this scope; consolidate manually before installing.");
 const file=found[0]||candidates[0];
 return assertScopedPath(loc.configAnchor,file,{leaf:"file",io,p});
}
export function readConfig(loc,{io=fs,p=path}={}){
 const file=writableConfigFile(loc,{io,p});
 const original=statIfPresent(file,io)?io.readFileSync(file,"utf8"):"{}\n";
 const errors=[],value=parse(original,errors,{allowTrailingComma:true});
 if(errors.length||!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid OpenCode JSON/JSONC; original kept.");
 return {file,original,value};
}
export function configuredLocalRoots(values,home,cwd,p=path){
 if(!Array.isArray(values))return [];
 return values.filter(v=>typeof v==="string"&&v&&!/^https?:\/\//i.test(v)&&!v.includes("{")).map(v=>p.resolve(cwd,/^~[\\/]/.test(v)?p.join(home,v.slice(2)):v));
}
// Read-only approximate discovery, not proof of runtime loading. Skip
// inaccessible/invalid or linked config sources instead of reading secrets
// through indirection, and do not fetch HTTP catalogs.
export function discoverSkillRoots(loc,{io=fs,p=path}={}){
 const home=loc.home,cwd=loc.projectDir||home;
 const tree=loc.projectDir?ancestors(cwd,p):[];
 const roots=[p.join(home,".claude","skills"),...tree.map(d=>p.join(d,".claude","skills")),p.join(home,".agents","skills"),...tree.map(d=>p.join(d,".agents","skills")),p.join(loc.globalConfig,"skill"),p.join(loc.globalConfig,"skills"),...tree.flatMap(d=>[p.join(d,".opencode","skill"),p.join(d,".opencode","skills")])];
 for(const f of discoverConfigSources(loc,{io,p})){
  try{
   const st=io.lstatSync(f);if(!st.isFile()||st.isSymbolicLink()||io.lstatSync(p.dirname(f)).isSymbolicLink())continue;
   const errors=[],c=parse(io.readFileSync(f,"utf8"),errors,{allowTrailingComma:true});
   if(!errors.length)roots.push(...configuredLocalRoots(Array.isArray(c?.skills)?c.skills:c?.skills?.paths,home,cwd,p));
  }catch{/* read-only best effort */}
 }
 return [...new Set([...roots,loc.skillDir])];
}
