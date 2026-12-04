#!/usr/bin/env node
import fs from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { modify, applyEdits } from "jsonc-parser";
import { parseArgs, locations, selectedParts, wizard } from "./install-options.mjs";
import { createInterface } from "node:readline/promises";
import {assertScopedPath} from "./core/paths.mjs";
import {RecoveryRequired,operationResources,assertOperationClear,withOperationLocks,reportLocks} from "./core/operation-locks.mjs";
import {validateCommandOptions,assertInstallIntent,buildSelection,validateDestinations,packageName,pluginEntries,pluginPresent,mcpServers,customRoots} from "./core/preflight.mjs";
import {readConfig, writableConfigFile, discoverSkillRoots} from "./adapters/opencode-v2-config.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalog = Object.fromEntries(["skills","mcps","plugins","hooks","tools"].map(k=>[k,JSON.parse(fs.readFileSync(path.join(root,"catalogs/opencode-v2",k+".json"),"utf8"))]));
const home = os.homedir();
const profiles=JSON.parse(fs.readFileSync(path.join(root,"catalogs/opencode-v2/profiles.json"),"utf8"));
const rawArgs=process.argv.slice(2);
let cmd, opts={}, loc, configDir, dataDir, skillDir, profile, selected, dry=false;
const failures=[], manual=[], done=[];
const exists = p => fs.existsSync(p);
const occupied = p => {try{fs.lstatSync(p);return true;}catch(e){if(e.code==="ENOENT")return false;throw e;}};
const option = name => opts[name]||null;
function skillRoots(){return discoverSkillRoots(loc);}
function skillPresent(name){try{return fs.statSync(path.join(skillDir,name,"SKILL.md")).isFile();}catch(e){if(["ENOENT","ENOTDIR"].includes(e.code))return false;throw e;}}
function otherSkill(name){return skillRoots().find(p=>p!==skillDir&&exists(path.join(p,name,"SKILL.md")));}
function platformNote(){console.log("Platform:",process.platform,process.arch,"| scope:",loc.scope,"| skills:",skillDir,"| OpenCode config:",configDir);}
function npmCli(){
 const candidates=[process.env.npm_execpath,path.join(path.dirname(process.execPath),"node_modules","npm","bin","npm-cli.js")];
 for(const dir of (process.env.PATH||"").split(path.delimiter))candidates.push(path.join(dir,"node_modules","npm","bin","npm-cli.js"));
 return candidates.find(x=>typeof x==="string"&&path.basename(x)==="npm-cli.js"&&exists(x));
}
let npmRoot;
function globalNpmRoot(){
 if(dry)return null; // a dry run must never spawn npm or the agent
 if(npmRoot)return npmRoot;
 const cli=npmCli();if(!cli)return null;
 const r=spawnSync(process.execPath,[cli,"root","-g"],{encoding:"utf8",timeout:5000,windowsHide:true});
 if(r.status===0)npmRoot=r.stdout.trim();return npmRoot||null;
}
function binary(name){
 for(const dir of (process.env.PATH||"").split(path.delimiter)){
  for(const suffix of (process.platform==="win32"?["",".exe"]:[""])){
   const p=path.join(dir,name+suffix);try{fs.accessSync(p,fs.constants.X_OK);if(fs.statSync(p).isFile())return p;}catch{}
  }
 }
 if(process.platform==="win32"&&["opencode","browse"].includes(name)){
  const r=globalNpmRoot();
  if(r){const p=name==="opencode"?path.join(r,"@opencode","cli","bin","opencode.exe"):path.join(r,"@opencode","browse","dist","cli.mjs");if(exists(p))return p;}
 }
 return null;
}
function executable(program,argv){
 if(process.platform==="win32"&&program==="npm"){
  const cli=npmCli();if(!cli)throw Error("npm-cli.js not found; install Node.js with npm");
  return [process.execPath,[cli,...argv]];
 }
 const p=binary(program)||program;
 if(/\.(?:mjs|cjs|js)$/i.test(p))return [process.execPath,[p,...argv]];
 return [p,argv];
}
function run(program,argv,opts={}){
 console.log((dry?"[plan] ":"[exec] ")+JSON.stringify([program,...argv]));
 if(dry)return;
 const [exe,params]=executable(program,argv);
 const r=spawnSync(exe,params,{stdio:"inherit",timeout:300000,windowsHide:true,...opts});
 if(r.error||r.status!==0)throw Error(program+" failed ("+(r.error?.code||r.status)+")");
}
function version(name){
 if(dry)return "";
 if(!binary(name))return "";
 const [exe,args]=executable(name,["--version"]);
 const r=spawnSync(exe,args,{encoding:"utf8",timeout:5000,windowsHide:true});return r.status===0?r.stdout.trim():"";
}
function attempt(label,fn) {
  try {fn();done.push(label);} catch(e){if(e instanceof RecoveryRequired)throw e;failures.push(label+": "+e.message);console.error("[failed] "+label+": "+e.message);}
}
function config(){return readConfig(loc);}
function writeConfig(c, edits) {
  let text=c.original;
  for(const [key,value] of edits)text=applyEdits(text,modify(text,key,value,{formattingOptions:{insertSpaces:true,tabSize:2,eol:"\n"}}));
  if(text===c.original)return;
  if(writableConfigFile(loc)!==c.file)throw Error("Config source changed concurrently; retry.");
  console.log((dry?"[plan] ":"[write] ")+c.file);
  if(dry)return;
  // Detect another editor modifying the file between read and write.
  if((exists(c.file)?fs.readFileSync(c.file,"utf8"):"{}\n")!==c.original)throw Error("Config changed concurrently; retry.");
  assertScopedPath(loc.configAnchor,c.file,{leaf:"file"});
  fs.mkdirSync(path.dirname(c.file),{recursive:true});
  assertScopedPath(loc.configAnchor,c.file,{leaf:"file"});
  if(exists(c.file)){const backup=c.file+".agent-toolbox.bak-"+Date.now();fs.copyFileSync(c.file,backup,fs.constants.COPYFILE_EXCL);fs.chmodSync(backup,0o600);}
  const tmp=c.file+".agent-toolbox.tmp-"+process.pid;
  try{fs.writeFileSync(tmp,text,{mode:0o600,flag:"wx"});assertScopedPath(loc.configAnchor,c.file,{leaf:"file"});fs.renameSync(tmp,c.file);}finally{if(exists(tmp))fs.unlinkSync(tmp);}
}
function servers(c){return mcpServers(c);}
function installTool(){
  if(dry&&binary("opencode")){console.log("[plan] OpenCode detected; verify V2 version before applying");return;}
  const v=version("opencode");
  if(/^opencode\s+v?2\./i.test(v)||/^v?2\./.test(v)){console.log("OpenCode already present: "+v);return;}
  if(v||binary("opencode"))throw Error("Existing non-V2 OpenCode: migrate/remove it manually before continuing.");
  run("npm",["install","--global",catalog.tools[0].package]);
  if(!dry&&!/^((opencode\s+)?v?2\.)/i.test(version("opencode")))throw Error("OpenCode V2 not found on PATH after npm install.");
}
function installRtk(t){
  if(binary("rtk")){console.log("RTK detected"+(dry?"; version not probed":": "+version("rtk")));return;}
  const a=t.assets[process.platform+"-"+process.arch];
  if(!a){manual.push("RTK: no verified release asset for this platform; install upstream manually.");return;}
  const dest=path.join(loc.home,".local","bin",process.platform==="win32"?"rtk.exe":"rtk");
  if(occupied(dest))throw Error("Existing RTK binary outside PATH: "+dest);
  const url="https://github.com/rtk-ai/rtk/releases/download/v"+t.version+"/"+a.file;
  if(dry){console.log("[plan] verified RTK release "+url+" -> "+dest);return;}
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"agent-toolbox-rtk-"));
  try{
    const zip=a.file.endsWith(".zip"),archive=path.join(tmp,zip?"rtk.zip":"rtk.tar.gz");
    run("curl",["--fail","--location","--silent","--show-error","--max-time","120","--output",archive,url]);
    if(createHash("sha256").update(fs.readFileSync(archive)).digest("hex")!==a.sha256)throw Error("RTK checksum mismatch");
    const names=spawnSync("tar",[zip?"-tf":"-tzf",archive],{encoding:"utf8",timeout:30000,windowsHide:true});
    if(names.status!==0)throw Error("Cannot list RTK archive");
    const entries=names.stdout.trim().split(/\r?\n/).filter(x=>path.posix.basename(x)===(zip?"rtk.exe":"rtk")&&!x.startsWith("/")&&!x.split("/").includes(".."));
    if(entries.length!==1)throw Error("Expected exactly one RTK executable");
    const file=spawnSync("tar",[zip?"-xOf":"-xOzf",archive,entries[0]],{maxBuffer:128*1024*1024,timeout:30000});
    if(file.status!==0||!file.stdout.length)throw Error("Cannot extract verified RTK executable");
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,file.stdout,{mode:0o755,flag:"wx"});
    const v=spawnSync(dest,["--version"],{encoding:"utf8",timeout:5000});
    if(v.status!==0||!v.stdout.includes(t.version))throw Error("RTK version verification failed");
    if(!binary("rtk"))manual.push("RTK installed; add ~/.local/bin to PATH");
  }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
function installTools(){
  const rows=selected.tools;
  for(const t of rows){
    if(t.name==="opencode"){attempt(t.name,installTool);continue;}
    if(t.status==="release"){attempt(t.name,()=>installRtk(t));continue;}
    if(t.status==="uv"||t.status==="npm"){

      attempt(t.name,()=>{
        if(binary(t.name)){console.log(t.name+" detected"+(dry?"; version not probed":": "+version(t.name)));return;}
        if(t.status==="npm")run("npm",["install","--global",t.package]);
        else if(dry||binary("uv"))run("uv",["tool","install",t.package]);
        else if(binary("pipx"))run("pipx",["install",t.package]);
        else{manual.push(t.name+": install uv or pipx, then "+t.package);return;}
        if(!dry&&!binary(t.name))throw Error("Installed binary not on PATH");
      });
    }
    if(t.status==="prerequisite"&&!binary(t.name)){if(dry)manual.push("Prerequisite must be available before applying: "+t.name);else failures.push("Missing prerequisite: "+t.name);}
  }
}
function safeTree(src) {
  if(fs.lstatSync(src).isSymbolicLink())throw Error("Symlink in skill source (manual review required)");
  for(const e of fs.readdirSync(src,{withFileTypes:true})){
    if(e.isSymbolicLink()||(!e.isDirectory()&&!e.isFile()))throw Error("Unsupported skill entry: "+e.name);
    if(e.isDirectory())safeTree(path.join(src,e.name));
  }
}
// Copy into an explicitly created staging directory. Avoid fs.cpSync's
// platform-specific recursive destination handling; verify the staged bytes
// before committing. Never merge into an existing destination.
function copySkillTree(src,dst){
 const st=fs.lstatSync(src);
 if(!st.isDirectory()||st.isSymbolicLink())throw Error("Invalid skill source directory");
 fs.mkdirSync(dst,{mode:0o700});
 for(const e of fs.readdirSync(src,{withFileTypes:true})){
  const a=path.join(src,e.name),b=path.join(dst,e.name);
  if(e.isSymbolicLink())throw Error("Symlink in skill source");
  if(e.isDirectory())copySkillTree(a,b);
  else if(e.isFile()){
   if(!fs.lstatSync(a).isFile()||fs.lstatSync(a).isSymbolicLink())throw Error("Skill source changed during copy");
   fs.copyFileSync(a,b,fs.constants.COPYFILE_EXCL);
  }else throw Error("Unsupported skill entry: "+e.name);
 }
}
function digestSkill(src){
 safeTree(src);
 const hash=createHash("sha256");
 function walk(dir,rel=""){
  for(const e of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
   const key=rel+e.name,p=path.join(dir,e.name);
   if(e.isDirectory()){hash.update(JSON.stringify(["dir",key]));walk(p,key+"/");}
   else hash.update(JSON.stringify(["file",key,createHash("sha256").update(fs.readFileSync(p)).digest("hex")]));
  }
 }
 walk(src);return hash.digest("hex");
}
function lockFile(){return path.join(skillDir,".agent-toolbox-lock.json");}
function readLock(){
 const f=lockFile();
 if(!occupied(f))return {version:1,skills:{}};
 if(fs.lstatSync(f).isSymbolicLink())throw Error("Skill lock is a symlink; refusing");
 const d=JSON.parse(fs.readFileSync(f,"utf8"));
 if(d.version!==1||!d.skills||typeof d.skills!=="object"||Array.isArray(d.skills))throw Error("Invalid skill lock");
 for(const [n,r] of Object.entries(d.skills)){
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(n)||!r||!/^[a-f0-9]{64}$/.test(r.sha256))throw Error("Invalid managed skill record");
 }
 return d;
}
function writeLock(d){
 const f=lockFile(),tmp=f+".tmp-"+process.pid;
 try{fs.writeFileSync(tmp,JSON.stringify(d,null,2)+"\n",{mode:0o600,flag:"wx"});fs.renameSync(tmp,f);}
 finally{if(exists(tmp))fs.unlinkSync(tmp);}
}
function safeSkillRoot(){assertScopedPath(loc.skillAnchor,skillDir);}
function skillRows(){return selected.skills;}
function copySkill(s,src){
 if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(s.name))throw Error("Invalid skill name");
 safeSkillRoot();
 const dst=path.join(skillDir,s.name),lock=readLock(),old=lock.skills[s.name];
 if(cmd==="update"&&!old)return;
 if(cmd!=="update"&&occupied(dst)){if(!skillPresent(s.name))throw Error("Destination already exists without SKILL.md");return;}
 if(cmd==="update"&&(!occupied(dst)||digestSkill(dst)!==old.sha256))throw Error("Managed skill changed or missing; preserve it and review manually.");
 if(!exists(path.join(src,"SKILL.md")))throw Error("SKILL.md missing");
 const sha256=digestSkill(src);
 if(cmd==="update"&&sha256===old.sha256){console.log("Up to date: "+s.name);return;}
 if(dry){console.log("[plan] "+cmd+" "+s.name+" -> "+dst);return;}
 fs.mkdirSync(skillDir,{recursive:true});
 const tmp=fs.mkdtempSync(path.join(skillDir,".toolbox-"));
 let moved=false,installed=false,cleanup=true;
 try{
  const staged=path.join(tmp,"skill");
  copySkillTree(src,staged);
  if(digestSkill(staged)!==sha256)throw Error("Staged skill integrity mismatch");
  // Native realpath resolves short Windows aliases before directory rename.
  // Keep the original canonical scope checks and never replace an occupied destination.
  const stagedReal=fs.realpathSync.native(staged),parentReal=fs.realpathSync.native(skillDir);
  assertScopedPath(loc.skillAnchor,skillDir);
  if(path.relative(parentReal,path.dirname(path.dirname(stagedReal)))!=="")throw Error("Staging escaped skills directory");
  if(cmd==="update"){fs.renameSync(dst,path.join(tmp,"previous"));moved=true;}
  if(occupied(dst))throw Error("Destination appeared concurrently");
  fs.renameSync(stagedReal,path.join(parentReal,s.name));installed=true;
  lock.skills[s.name]={sha256,source:s.source||"bundled",commit:s.commit||null,toolboxVersion:JSON.parse(fs.readFileSync(path.join(root,"package.json"),"utf8")).version};
  writeLock(lock);
 }catch(e){
  try{
   if(installed){
    if(digestSkill(dst)!==sha256)throw Error("Installed skill changed during compensation");
    fs.rmSync(dst,{recursive:true,force:true});
   }
   if(moved){if(occupied(dst))throw Error("Destination occupied during compensation");fs.renameSync(path.join(tmp,"previous"),dst);}
  }catch{cleanup=false;throw new RecoveryRequired("Skill recovery required; preserved staging at "+tmp);}
  throw e;
 }
 finally{if(cleanup)try{fs.rmSync(tmp,{recursive:true,force:true});}catch{throw new RecoveryRequired("Could not remove staging; inspect manually: "+tmp);}}
}
function registerCustom(){
 if(loc.scope!=="custom")return;
 const c=config(),v=customRoots(c);
 if(v.includes(skillDir))return;
 writeConfig(c,[[["skills"],[...v,skillDir]]]);
}
function installSkills(){
 safeSkillRoot();
 if(loc.scope==="custom"&&cmd==="install")customRoots(config());
 const rows=skillRows();
 if(!rows.length)throw Error("No skills selected");
 const groups=new Map(),lock=readLock();
 for(const s of rows){
  if(cmd==="update"){
   if(!Object.hasOwn(lock.skills,s.name))continue;
   const dst=path.join(skillDir,s.name);
   if(!occupied(dst)||digestSkill(dst)!==lock.skills[s.name].sha256){failures.push("Modified or missing skill: "+s.name);continue;}
  }else if(skillPresent(s.name)){done.push("skill present "+s.name);continue;}
  else if(otherSkill(s.name))console.log("[notice] "+s.name+" exists in another scope; selected destination will get its own copy.");
  if(s.status==="manual"){manual.push("skill "+s.name+": "+s.reason);continue;}
  if(s.status==="bundled"){attempt("skill "+s.name,()=>copySkill(s,path.dirname(path.join(root,s.path))));continue;}
  const key=s.source+"#"+s.commit;
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(s);
 }
 for(const [key,ss] of groups){
  if(dry){console.log("[plan] fetch "+key+" -> "+ss.map(s=>s.name).join(", "));continue;}
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"agent-toolbox-skill-"));
  try{
   const {source,commit}=ss[0];
   if(!/^[\w.-]+\/[\w.-]+$/.test(source)||!/^[a-f0-9]{40}$/.test(commit))throw Error("Invalid source");
   run("git",["init","--quiet",tmp]);
   const gitEnv={...process.env,GIT_TERMINAL_PROMPT:"0",GCM_INTERACTIVE:"Never"};delete gitEnv.GIT_ASKPASS;delete gitEnv.SSH_ASKPASS;
   run("git",["-c","credential.helper=","-c","core.askPass=","-c","core.autocrlf=false","-C",tmp,"fetch","--quiet","--depth=1","https://github.com/"+source+".git",commit],{env:gitEnv,timeout:60000,stdio:["ignore","inherit","inherit"]});
   run("git",["-c","core.autocrlf=false","-C",tmp,"checkout","--quiet","--detach","FETCH_HEAD"]);
   const rev=spawnSync("git",["-C",tmp,"rev-parse","HEAD"],{encoding:"utf8"});if(rev.status||rev.stdout.trim()!==commit)throw Error("Commit mismatch");
   for(const s of ss)attempt("skill "+s.name,()=>{const src=path.resolve(tmp,path.dirname(s.path)),real=fs.realpathSync(src),base=fs.realpathSync(tmp);if(!real.startsWith(base+path.sep))throw Error("Invalid skill path");copySkill(s,src);});
  }catch(e){if(e instanceof RecoveryRequired)throw e;failures.push("skill source "+key+": "+e.message);}finally{fs.rmSync(tmp,{recursive:true,force:true});}
 }
 if(cmd==="install"&&(dry||rows.some(s=>skillPresent(s.name))))registerCustom();
}
function uninstallSkills(){
 safeSkillRoot();
 const lock=readLock(),names=selected.uninstallNames||Object.keys(lock.skills);
 for(const n of names){
  if(!Object.hasOwn(lock.skills,n)){manual.push("Not managed; preserved: "+n);continue;}
  attempt("remove "+n,()=>{
   const dst=path.join(skillDir,n);
   if(!occupied(dst)||digestSkill(dst)!==lock.skills[n].sha256)throw Error("Skill changed or missing; preserved.");
   console.log((dry?"[plan] ":"[remove] ")+dst);
   if(dry)return;
   const tmp=fs.mkdtempSync(path.join(skillDir,".toolbox-remove-")),saved=path.join(tmp,"skill");
   fs.renameSync(dst,saved);
   let cleanup=true;
   try{delete lock.skills[n];writeLock(lock);}
   catch(e){
    try{if(occupied(dst))throw Error("Destination occupied during compensation");fs.renameSync(saved,dst);}
    catch{cleanup=false;throw new RecoveryRequired("Skill recovery required; preserved staging at "+tmp);}
    throw e;
   }
   finally{if(cleanup)try{fs.rmSync(tmp,{recursive:true,force:true});}catch{throw new RecoveryRequired("Could not remove staging; inspect manually: "+tmp);}}
  });
 }
}
function installPlugins(){
  const rows=selected.plugins;
  for(const p of rows){
    if(p.status!=="candidate"){manual.push("plugin "+p.spec+": "+p.evidence);continue;}
    attempt("plugin "+p.spec,()=>{
      const c=config();
      const present=pluginPresent(c,p);
      if(present){console.log("Configured already; runtime not proven: "+p.spec);return;}
      if(loc.scope==="project"){
        const existing=c.value.plugins||[];
        if(!Array.isArray(existing))throw Error("Invalid plugins array");
        writeConfig(c,[[["plugins"],[...existing,p.spec]]]);
        manual.push("Plugin "+p.spec+": configured; OpenCode loads packages at startup, runtime not tested in this scope.");
        return;
      }
      if(!dry&&!binary("opencode"))throw Error("OpenCode V2 not on PATH");
      if(!dry && exists(c.file)){const backup=c.file+".agent-toolbox.plugin.bak-"+Date.now();fs.copyFileSync(c.file,backup,fs.constants.COPYFILE_EXCL);fs.chmodSync(backup,0o600);}
      run("opencode",["plugin","add",p.spec],{cwd:loc.home});
    });
  }
}
function installMcps(){
  const rows=selected.mcps;
  const c=config(), state=servers(c), map=state.map, additions={};
  for(const m of rows){
    if(Object.hasOwn(map,m.name)){done.push("MCP configured "+m.name+" (unchanged)");continue;}
    if(m.status==="manual"&&!m.config){manual.push("MCP "+m.name+": "+m.reason);continue;}
    attempt("MCP "+m.name,()=>{
      if(m.config){additions[m.name]=m.config;if(m.status==="manual")manual.push("MCP "+m.name+": "+m.reason);return;}
      if(loc.scope==="project"&&["npm","binary","uv"].includes(m.status)){
        manual.push("MCP "+m.name+": local executable setup is user-level; configure manually for this scope/platform. No machine-specific path written.");
        return;
      }
      if(m.status==="npm"){
        const dir=path.join(dataDir,"mcp",m.name);
        assertScopedPath(loc.dataAnchor,dir);
        const bin=path.join(dir,"node_modules",".bin",m.bin+(process.platform==="win32"?".cmd":""));
        const manifest=path.join(dir,"node_modules",...packageName(m.package).split("/"),"package.json");
        let installed=false;try{installed=exists(bin)&&JSON.parse(fs.readFileSync(manifest,"utf8")).version===m.package.split("@").at(-1);}catch{}
        if(!installed){if(!dry)fs.mkdirSync(dir,{recursive:true});const env={...process.env}; delete env.npm_config_allow_scripts; delete env.NPM_CONFIG_ALLOW_SCRIPTS; run("npm",["install","--prefix",dir,"--ignore-scripts","--no-audit","--no-fund","--save-exact",m.package],{env});}
        if(!dry&&!exists(bin))throw Error("Expected npm binary missing");
        let command=[bin,...m.args];
        if(process.platform==="win32"){
          if(dry)command=["node","<verified npm bin>",...m.args];
          else{
            const pkg=JSON.parse(fs.readFileSync(manifest,"utf8"));
            const entry=typeof pkg.bin==="string"?pkg.bin:pkg.bin?.[m.bin];
            if(typeof entry!=="string")throw Error("Missing package executable mapping");
            const base=path.dirname(manifest),script=path.resolve(base,entry);
            if(!script.startsWith(base+path.sep)||!exists(script)||!(/\.(?:mjs|cjs|js)$/i.test(script)))throw Error("Unsupported native Windows MCP executable");
            command=[process.execPath,script,...m.args];
          }
        }
        additions[m.name]={type:"local",command,disabled:true};
      }else if(m.status==="binary"){
        const [exe,params]=dry?[binary(m.bin)||m.bin,m.args]:executable(m.bin,m.args);additions[m.name]={type:"local",command:[exe,...params],disabled:true};
        if(!binary(m.bin))manual.push("MCP "+m.name+": install CLI with tools category and complete browser setup");
      }else if(m.status==="uv"){
        let bin=binary(m.bin);
        if(process.platform==="win32"&&!bin){manual.push("Semgrep: native Windows installation not validated; install manually or use WSL2.");return;}
        if(!bin){if(!dry&&!binary("uv"))throw Error("Install uv or Semgrep first");run("uv",["tool","install",m.package]);bin=binary(m.bin)||m.bin;}
        if(!dry&&!binary(m.bin))throw Error("Semgrep executable not on PATH");
        additions[m.name]={type:"local",command:[bin,...m.args],environment:m.environment,disabled:true};
      }
    });
  }
  if(Object.keys(additions).length)writeConfig(c,[[["mcp","servers"],{...map,...additions}]]);
}
function installHooks(){
  assertScopedPath(loc.configAnchor,configDir);
  const dst=path.join(configDir,"plugins","rtk.ts");
  assertScopedPath(loc.configAnchor,dst,{leaf:"file"});
  for(const h of selected.hooks){
    if(h.status!=="generated"){manual.push("hook "+h.name+": "+h.reason);continue;}
    if(process.platform==="win32"){manual.push("RTK hook: Windows native generation not yet validated.");continue;}
    attempt("hook "+h.name,()=>{
      if(occupied(dst)){console.log("RTK hook already exists; unchanged");return;}
      const executable=binary("rtk")||path.join(home,".local/bin/rtk");
      if(!dry&&!exists(executable)){manual.push("RTK hook requires installed RTK");return;}
      if(dry){console.log("[plan] generate RTK hook in isolated HOME and copy only "+dst);return;}
      const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"agent-toolbox-rtk-hook-"));
      try{
        run(executable,["init","-g","--opencode","--hook-only","--no-patch","--no-trust-filters"],{env:{...process.env,HOME:tmp,XDG_CONFIG_HOME:path.join(tmp,"config"),XDG_DATA_HOME:path.join(tmp,"data"),XDG_CACHE_HOME:path.join(tmp,"cache"),XDG_RUNTIME_DIR:tmp},stdio:["ignore","inherit","inherit"]});
        const f=path.join(tmp,".config/opencode/plugins/rtk.ts");
        if(!exists(f)||fs.lstatSync(f).isSymbolicLink())throw Error("Official generator did not produce a regular hook");
        const text=fs.readFileSync(f,"utf8");
        if(!text.includes("execute.before")||!text.includes("setup(")||text.includes(tmp))throw Error("Generated hook not portable or not V2 compatible");
        fs.mkdirSync(path.dirname(dst),{recursive:true});
        assertScopedPath(loc.configAnchor,dst,{leaf:"file"});fs.writeFileSync(dst,text,{flag:"wx",mode:0o600});
      }finally{fs.rmSync(tmp,{recursive:true,force:true});}
    });
  }
}
function doctor(){
  console.log("OpenCode:",version("opencode")||"missing","| Node:",process.version,"| git:",version("git")||"missing");
  const c=config(),m=c.value.mcp||{},configured=m.servers||m;
  const entries=pluginEntries(c);
  platformNote();
  console.log("Skills in selected directory:",catalog.skills.filter(s=>skillPresent(s.name)).length+"/"+catalog.skills.length);
  console.log("Skills across recognized directories:",catalog.skills.filter(s=>skillRoots().some(p=>exists(path.join(p,s.name,"SKILL.md")))).length+"/"+catalog.skills.length);
  console.log("Toolbox-managed skills:",Object.keys(readLock().skills).length);
  console.log("MCP names configured:",catalog.mcps.filter(s=>Object.hasOwn(configured,s.name)).length+"/"+catalog.mcps.length);
  console.log("Plugin config entries:",entries.length,"(not runtime verification)");
  console.log("Runtime checks: opencode mcp list; opencode plugin list (from selected directory).");
  if(binary("opencode")){
    const [exe,params]=executable("opencode",["plugin","list"]);const r=spawnSync(exe,params,{cwd:loc.projectDir||home,encoding:"utf8",timeout:20000,windowsHide:true});
    if(r.status===0){
      const lines=r.stdout.split(/\r?\n/);
      const loaded=new Set(lines.map(l=>l.trim().split(/\s+/)[0]));
      const expected=[...catalog.plugins,...catalog.hooks];
      console.log("Plugin IDs observed:",expected.filter(p=>loaded.has(p.id)).length+"/"+expected.length,"(registration only)");
      for(const p of expected)if(!loaded.has(p.id))console.log("  Not observed: "+p.id);
    }else console.log("Global plugin list unavailable; check service and logs manually.");
  }
}
function list(){
  for(const [k,rows] of Object.entries(catalog)){console.log("\n"+k.toUpperCase());for(const row of rows)console.log((row.name||row.spec)+"\t"+row.status);}
}
function preflightExecutables(c){
 const need=(name,why)=>{if(!binary(name))throw Error("Missing prerequisite: "+name+" ("+why+"). No changes made.");};
 const needNpm=why=>{if(process.platform==="win32"){if(!npmCli())throw Error("npm-cli.js required ("+why+"). No changes made.");}else need("npm",why);};
 const tools=selected.tools,willInstallOpenCode=tools.some(t=>t.name==="opencode");
 const hasNewPlugin=loc.scope!=="project"&&selected.plugins.some(p=>p.status==="candidate"&&!pluginPresent(c,p));
 if(hasNewPlugin){
  for(const k of ["OPENCODE_CONFIG","OPENCODE_CONFIG_DIR","OPENCODE_CONFIG_CONTENT"]){
   if(process.env[k])throw Error(k+" overrides native plugin destination; unset it before installing global plugins.");
  }
  if(!dry&&!binary("opencode")&&!willInstallOpenCode)throw Error("OpenCode V2 not on PATH; install the tools category first. No changes made.");
 }
 if(dry)return;
 for(const t of tools){
  if(t.status==="prerequisite")need(t.name,"tools selection");
  if(t.status==="npm"&&!binary(t.name))needNpm(t.name);
  if(t.name==="rtk"&&!binary("rtk")&&t.assets[process.platform+"-"+process.arch]){
   const dest=path.join(loc.home,".local","bin",process.platform==="win32"?"rtk.exe":"rtk");
   if(occupied(dest))throw Error("Existing RTK binary outside PATH; add it to PATH before installing.");
   need("curl","RTK download");need("tar","RTK extraction");
  }
 }
 if(selected.skills.some(s=>s.status==="installable"&&(cmd==="install"?!skillPresent(s.name):cmd==="update"&&Object.hasOwn(readLock().skills,s.name))))need("git","pinned skill sources");
 if(loc.scope!=="project"&&selected.mcps.length){
  const map=mcpServers(c).map;
  for(const m of selected.mcps){
   if(Object.hasOwn(map,m.name))continue;
   if(m.status==="npm")needNpm("local MCP "+m.name);
   if(m.status==="uv"&&process.platform!=="win32"&&!binary(m.bin))need("uv","MCP "+m.name);
  }
 }
 // Actual version check is the final precondition; do not probe an external
 // program until all known static conflicts and missing requirements pass.
 if((willInstallOpenCode||hasNewPlugin)&&binary("opencode")){
  const v=version("opencode");
  if(!/^((opencode\s+)?v?2\.)/i.test(v))throw Error("Existing OpenCode is not a verified V2 executable; migrate it manually before installation.");
 }
}
function help(){console.log("agent-toolbox [install|list|doctor|locks|update|uninstall] [--scope global|project|custom] [--target shared|opencode|claude-code] [--project-dir PATH] [--skills-dir PATH]\n  [--profile full|minimal|development|design|security] [--only tools,skills,plugins,mcps,hooks] [--skill NAME,NAME] [--plugin NAME] [--mcp NAME] [--tool NAME] [--dry-run] [--yes] [--interactive]\n  Default global target: shared (.agents/skills); project/custom default to skills only.\n  Interactive default profile: minimal. Non-interactive installs require explicit selection or --yes.\n  Dry-run is local read-only; binary versions/network availability are not probed.\n  locks: read-only inspection of operation locks and interrupted staging.\n  update/uninstall manage only skills recorded by this Toolbox. Other components are not removed.\n  Linux tested; macOS/Windows support is component-specific. No system-wide install.");}
try{
 ({command:cmd,opts}=parseArgs(rawArgs));dry=!!opts["--dry-run"];
 validateCommandOptions(cmd,opts);
 if(opts["--version"]||cmd==="version"){console.log(JSON.parse(fs.readFileSync(path.join(root,"package.json"),"utf8")).version);process.exit(0);}
 if(opts["--help"]||opts["-h"]||cmd==="help"){help();process.exit(0);}
 if(cmd==="list"){list();console.log("\nProfiles:",Object.keys(profiles).join(", "));process.exit(0);}
 if(!["install","doctor","locks","update","uninstall"].includes(cmd))throw Error("Unknown command: "+cmd);
 if(!["linux","darwin","win32"].includes(process.platform))throw Error("Unsupported platform");
 let interactiveConfirmed=false;
 const tty=Boolean(process.stdin.isTTY&&process.stdout.isTTY);
 if(cmd==="install"&&!dry&&!opts["--yes"]&&!opts["-y"]&&(opts["--interactive"]||(Object.keys(opts).length===0&&tty))){
  if(!await wizard(opts,profiles)){console.log("Cancelled; no changes.");process.exit(0);}
  interactiveConfirmed=true;
 }
 if(cmd==="install")assertInstallIntent(opts,{tty,confirmed:interactiveConfirmed});
 loc=locations(opts,home);({configDir,dataDir,skillDir}=loc);
 if(cmd==="locks"){reportLocks(loc);process.exit(0);}
 if(cmd==="doctor"){reportLocks(loc);doctor();process.exit(0);}
 if(cmd==="update"||cmd==="uninstall"){
  if(opts["--only"]&&opts["--only"]!=="skills"||opts["--plugin"]||opts["--mcp"]||opts["--tool"]||opts["--profile"])throw Error("This release manages only skills with update/uninstall.");
  opts["--only"]="skills";
 }
 const selection=selectedParts(opts,loc,profiles);profile=selection.profile;const parts=selection.parts;
 selected=buildSelection({catalog,profiles,profile,parts,opts,command:cmd});
 const resources=operationResources(loc,parts,cmd);
 assertOperationClear(resources,loc);
 const validate=()=>validateDestinations({loc,parts,selection:selected,command:cmd,readConfig:config,readLock,digestSkill,skillPresent,root,exists});
 const currentConfig=validate();
 preflightExecutables(currentConfig);
 platformNote();
 if(cmd==="uninstall"){
  if(!dry&&!opts["--yes"]&&!opts["-y"]){
   if(!process.stdin.isTTY)throw Error("Use --yes to confirm removal of managed skills.");
   const rl=createInterface({input:process.stdin,output:process.stdout});
   try{if(!["y","yes","s","sim"].includes((await rl.question("Remove unchanged Toolbox-managed skills? [N]: ")).trim().toLowerCase())){console.log("Cancelled.");process.exit(0);}}finally{rl.close();}
  }
 }
 const apply=()=>{
  // Revalidate after all selected resource locks are held.
  if(!dry){const fresh=validate();preflightExecutables(fresh);}
  if(cmd==="uninstall")attempt("skills category",uninstallSkills);
  else{
   if(parts.includes("tools"))attempt("tools category",installTools);
   if(parts.includes("skills"))attempt("skills category",installSkills);
   if(parts.includes("mcps"))attempt("MCP category",installMcps);
   if(parts.includes("plugins"))attempt("plugins category",installPlugins);
   if(parts.includes("hooks"))attempt("hooks category",installHooks);
   if(parts.includes("tools"))for(const x of selected.tools.filter(x=>["manual","catalog-only"].includes(x.status)))manual.push("tool "+x.name+": "+x.reason);
  }
 };
 if(dry)apply();else withOperationLocks(resources,cmd,loc,apply);
 console.log("\n"+(dry?"PLAN":"RESULT")+": "+done.length+" successful steps, "+manual.length+" manual items, "+failures.length+" failures.");
 for(const x of manual)console.log("[manual] "+x);
 for(const x of failures)console.error("[failed] "+x);
 process.exitCode=failures.length?1:0;
}catch(e){console.error(e.message);process.exitCode=1;}
