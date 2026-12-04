#!/usr/bin/env node
import fs from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { parse, modify, applyEdits } from "jsonc-parser";
import { parseArgs, locations, selectedParts, wizard } from "./install-options.mjs";
import { createInterface } from "node:readline/promises";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalog = Object.fromEntries(["skills","mcps","plugins","hooks","tools"].map(k=>[k,JSON.parse(fs.readFileSync(path.join(root,"catalogs/opencode-v2",k+".json"),"utf8"))]));
const home = os.homedir();
const profiles=JSON.parse(fs.readFileSync(path.join(root,"catalogs/opencode-v2/profiles.json"),"utf8"));
const rawArgs=process.argv.slice(2);
let cmd, opts={}, loc, configDir, dataDir, skillDir, profile, dry=false;
const failures=[], manual=[], done=[];
const exists = p => fs.existsSync(p);
const occupied = p => {try{fs.lstatSync(p);return true;}catch(e){if(e.code==="ENOENT")return false;throw e;}};
const option = name => opts[name]||null;
function skillRoots(){
 const bases=[skillDir,path.join(loc.globalConfig,"skills"),path.join(home,".agents","skills"),path.join(home,".claude","skills")];
 if(loc.projectDir)for(const n of [".opencode",".agents",".claude"])bases.push(path.join(loc.projectDir,n,"skills"));
 let extra=[];try{const c=config().value;extra=Array.isArray(c.skills)?c.skills:c.skills?.paths||[];}catch{}
 return [...new Set([...bases,...extra.filter(x=>typeof x==="string"&&path.isAbsolute(x))])];
}
function skillPresent(name){return exists(path.join(skillDir,name,"SKILL.md"));}
function otherSkill(name){return skillRoots().find(p=>p!==skillDir&&exists(path.join(p,name,"SKILL.md")));}
function platformNote(){console.log("Platform:",process.platform,process.arch,"| scope:",loc.scope,"| skills:",skillDir,"| OpenCode config:",configDir);}
function npmCli(){
 const candidates=[process.env.npm_execpath,path.join(path.dirname(process.execPath),"node_modules","npm","bin","npm-cli.js")];
 for(const dir of (process.env.PATH||"").split(path.delimiter))candidates.push(path.join(dir,"node_modules","npm","bin","npm-cli.js"));
 return candidates.find(x=>typeof x==="string"&&path.basename(x)==="npm-cli.js"&&exists(x));
}
let npmRoot;
function globalNpmRoot(){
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
 if(!binary(name))return "";
 const [exe,args]=executable(name,["--version"]);
 const r=spawnSync(exe,args,{encoding:"utf8",timeout:5000,windowsHide:true});return r.status===0?r.stdout.trim():"";
}
function attempt(label,fn) {
  try {fn();done.push(label);} catch(e){failures.push(label+": "+e.message);console.error("[failed] "+label+": "+e.message);}
}
function config() {
  if(loc.projectDir&&occupied(configDir)&&fs.lstatSync(configDir).isSymbolicLink())throw Error("Project .opencode is a symlink; refusing configuration changes.");
  const paths=["opencode.json","opencode.jsonc"].map(x=>path.join(configDir,x));
  if(loc.projectDir)paths.push(...["opencode.json","opencode.jsonc"].map(x=>path.join(loc.projectDir,x)));
  const found=paths.filter(exists);
  if(found.length>1)throw Error("Multiple OpenCode config files exist in this scope; consolidate manually before installing.");
  const file=found[0]||paths[0];
  if(exists(file)&&fs.lstatSync(file).isSymbolicLink())throw Error("Config is a symlink; edit its source manually.");
  const original=exists(file)?fs.readFileSync(file,"utf8"):"{}\n";
  const errors=[];const value=parse(original,errors,{allowTrailingComma:true});
  if(errors.length||!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid OpenCode JSON/JSONC; original kept.");
  return {file,original,value};
}
function writeConfig(c, edits) {
  let text=c.original;
  for(const [key,value] of edits)text=applyEdits(text,modify(text,key,value,{formattingOptions:{insertSpaces:true,tabSize:2,eol:"\n"}}));
  if(text===c.original)return;
  console.log((dry?"[plan] ":"[write] ")+c.file);
  if(dry)return;
  // Detect another editor modifying the file between read and write.
  if((exists(c.file)?fs.readFileSync(c.file,"utf8"):"{}\n")!==c.original)throw Error("Config changed concurrently; retry.");
  fs.mkdirSync(path.dirname(c.file),{recursive:true});
  if(exists(c.file)){const backup=c.file+".agent-toolbox.bak-"+Date.now();fs.copyFileSync(c.file,backup,fs.constants.COPYFILE_EXCL);fs.chmodSync(backup,0o600);}
  const tmp=c.file+".agent-toolbox.tmp-"+process.pid;
  try{fs.writeFileSync(tmp,text,{mode:0o600,flag:"wx"});fs.renameSync(tmp,c.file);}finally{if(exists(tmp))fs.unlinkSync(tmp);}
}
function servers(c) {
  const m=c.value.mcp??{};
  if(typeof m!=="object"||Array.isArray(m)||!m)throw Error("Unsupported MCP config.");
  if(m.servers!==undefined){
    if(!m.servers||typeof m.servers!=="object"||Array.isArray(m.servers))throw Error("Invalid mcp.servers");
    if(Object.entries(m).some(([k,v])=>k!=="servers"&&v&&typeof v==="object"&&["local","remote"].includes(v.type)))throw Error("Mixed V1/V2 MCP config; migrate manually.");
    return {map:{...m.servers},legacy:false};
  }
  const legacy=Object.entries(m).filter(([,v])=>v&&typeof v==="object"&&["local","remote"].includes(v.type));
  if(legacy.length)throw Error("Legacy MCP config detected. Back up and migrate to mcp.servers first; no changes made.");
  return {map:{},legacy:false};
}
function installTool(){

  const v=version("opencode");
  if(/^opencode\s+v?2\./i.test(v)||/^v?2\./.test(v)){console.log("OpenCode already present: "+v);return;}
  if(v||binary("opencode"))throw Error("Existing non-V2 OpenCode: migrate/remove it manually before continuing.");
  run("npm",["install","--global",catalog.tools[0].package]);
  if(!dry&&!/^((opencode\s+)?v?2\.)/i.test(version("opencode")))throw Error("OpenCode V2 not found on PATH after npm install.");
}
function installRtk(t){
  if(binary("rtk")){console.log("RTK already present: "+version("rtk"));return;}
  const a=t.assets[process.platform+"-"+process.arch];
  if(!a){manual.push("RTK: no verified release asset for this platform; install upstream manually.");return;}
  const dest=path.join(home,".local","bin",process.platform==="win32"?"rtk.exe":"rtk");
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
  const chosen=option("--tool");
  const rows=catalog.tools.filter(t=>!chosen||chosen===t.name);
  if(!rows.length)throw Error("Unknown tool: "+chosen);
  for(const t of rows){
    if(t.name==="opencode"){attempt(t.name,installTool);continue;}
    if(t.status==="release"){attempt(t.name,()=>installRtk(t));continue;}
    if(t.status==="uv"||t.status==="npm"){

      attempt(t.name,()=>{
        if(binary(t.name)){console.log(t.name+" already present: "+version(t.name));return;}
        if(t.status==="npm")run("npm",["install","--global",t.package]);
        else if(dry||binary("uv"))run("uv",["tool","install",t.package]);
        else if(binary("pipx"))run("pipx",["install",t.package]);
        else{manual.push(t.name+": install uv or pipx, then "+t.package);return;}
        if(!dry&&!binary(t.name))throw Error("Installed binary not on PATH");
      });
    }
    if(t.status==="prerequisite"&&!binary(t.name))failures.push("Missing prerequisite: "+t.name);
  }
}
function safeTree(src) {
  if(fs.lstatSync(src).isSymbolicLink())throw Error("Symlink in skill source (manual review required)");
  for(const e of fs.readdirSync(src,{withFileTypes:true})){
    if(e.isSymbolicLink()||(!e.isDirectory()&&!e.isFile()))throw Error("Unsupported skill entry: "+e.name);
    if(e.isDirectory())safeTree(path.join(src,e.name));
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
function safeSkillRoot(){
 if(occupied(skillDir)&&fs.lstatSync(skillDir).isSymbolicLink())throw Error("Skill destination is a symlink; choose its real path explicitly.");
 // Reject a symlinked .agents/.opencode/.claude directory inside a project.
 if(loc.projectDir){
  const relative=path.relative(loc.projectDir,skillDir);
  const first=path.join(loc.projectDir,relative.split(path.sep)[0]);
  if(occupied(first)&&fs.lstatSync(first).isSymbolicLink())throw Error("Project skill directory escapes through a symlink.");
 }
}
function skillRows(){
 const selected=option("--skill")?.split(",");
 if(selected&&(new Set(selected).size!==selected.length||selected.some(n=>!catalog.skills.some(s=>s.name===n))))throw Error("Unknown or duplicate skill in --skill");
 const wanted=profiles[profile]?.skills||"all";
 return catalog.skills.filter(s=>selected?selected.includes(s.name):wanted==="all"||wanted.includes(s.name));
}
function copySkill(s,src){
 if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(s.name))throw Error("Invalid skill name");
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
 let moved=false,installed=false;
 try{
  fs.cpSync(src,path.join(tmp,"skill"),{recursive:true,errorOnExist:true,force:false});
  if(cmd==="update"){fs.renameSync(dst,path.join(tmp,"previous"));moved=true;}
  if(occupied(dst))throw Error("Destination appeared concurrently");
  fs.renameSync(path.join(tmp,"skill"),dst);installed=true;
  lock.skills[s.name]={sha256,source:s.source||"bundled",commit:s.commit||null,toolboxVersion:JSON.parse(fs.readFileSync(path.join(root,"package.json"),"utf8")).version};
  writeLock(lock);
 }catch(e){if(installed)fs.rmSync(dst,{recursive:true,force:true});if(moved)fs.renameSync(path.join(tmp,"previous"),dst);throw e;}
 finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
function registerCustom(){
 if(loc.scope!=="custom")return;
 const c=config(),v=c.value.skills;
 if(v!==undefined&&(!Array.isArray(v)||v.some(x=>typeof x!=="string")))throw Error("Custom skills require a V2 skills array; migrate old config manually first.");
 if((v||[]).includes(skillDir))return;
 writeConfig(c,[[["skills"],[...(v||[]),skillDir]]]);
}
function withSkillLock(fn){
 safeSkillRoot();
 if(dry||(cmd==="uninstall"&&!exists(skillDir)))return fn();
 fs.mkdirSync(skillDir,{recursive:true});
 const guard=path.join(skillDir,".agent-toolbox-operation.lock");
 const fd=fs.openSync(guard,"wx",0o600);
 try{fs.writeFileSync(fd,String(process.pid)+"\n");return fn();}
 finally{fs.closeSync(fd);fs.unlinkSync(guard);}
}
function installSkills(){
 safeSkillRoot();
 if(loc.scope==="custom"){
  const v=config().value.skills;
  if(v!==undefined&&(!Array.isArray(v)||v.some(x=>typeof x!=="string")))throw Error("Custom skills require native V2 skills array; no changes made.");
 }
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
  }catch(e){failures.push("skill source "+key+": "+e.message);}finally{fs.rmSync(tmp,{recursive:true,force:true});}
 }
 if(cmd==="install"&&(dry||rows.some(s=>skillPresent(s.name))))registerCustom();
}
function uninstallSkills(){
 safeSkillRoot();
 const lock=readLock(),names=option("--skill")?option("--skill").split(","):Object.keys(lock.skills);
 for(const n of names){
  if(!Object.hasOwn(lock.skills,n)){manual.push("Not managed; preserved: "+n);continue;}
  attempt("remove "+n,()=>{
   const dst=path.join(skillDir,n);
   if(!occupied(dst)||digestSkill(dst)!==lock.skills[n].sha256)throw Error("Skill changed or missing; preserved.");
   console.log((dry?"[plan] ":"[remove] ")+dst);
   if(dry)return;
   const tmp=fs.mkdtempSync(path.join(skillDir,".toolbox-remove-")),saved=path.join(tmp,"skill");
   fs.renameSync(dst,saved);
   try{delete lock.skills[n];writeLock(lock);}catch(e){fs.renameSync(saved,dst);throw e;}
   finally{fs.rmSync(tmp,{recursive:true,force:true});}
  });
 }
}
function packageName(s){return s.startsWith("github:")?s.split("#")[0]:s.replace(/@[^@/]+$/,"");}
function installPlugins(){
  const filter=option("--plugin");
  const rows=catalog.plugins.filter(p=>!filter||p.spec===filter||packageName(p.spec)===filter);
  if(!rows.length)throw Error("Unknown plugin: "+filter);
  for(const p of rows){
    if(p.status!=="candidate"){manual.push("plugin "+p.spec+": "+p.evidence);continue;}
    attempt("plugin "+p.spec,()=>{
      const c=config();
      const present=[...(c.value.plugins||[]),...(c.value.plugin||[])].some(x=>{const v=typeof x==="string"?x:x.package;return typeof v==="string"&&packageName(v)===packageName(p.spec);});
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
      run("opencode",["plugin","add",p.spec],{cwd:home});
    });
  }
}
function installMcps(){
  const filter=option("--mcp");const rows=catalog.mcps.filter(m=>!filter||m.name===filter);
  if(!rows.length)throw Error("Unknown MCP: "+filter);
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
        const [exe,params]=executable(m.bin,m.args);additions[m.name]={type:"local",command:[exe,...params],disabled:true};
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
  if(loc.projectDir&&occupied(configDir)&&fs.lstatSync(configDir).isSymbolicLink())throw Error("Project .opencode is a symlink; refusing hook changes.");
  const dst=path.join(configDir,"plugins","rtk.ts");
  if(occupied(path.dirname(dst))&&fs.lstatSync(path.dirname(dst)).isSymbolicLink())throw Error("Plugin folder is a symlink; refusing hook changes.");
  for(const h of catalog.hooks){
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
        fs.writeFileSync(dst,text,{flag:"wx",mode:0o600});
      }finally{fs.rmSync(tmp,{recursive:true,force:true});}
    });
  }
}
function doctor(){
  console.log("OpenCode:",version("opencode")||"missing","| Node:",process.version,"| git:",version("git")||"missing");
  const c=config(),m=c.value.mcp||{},configured=m.servers||m;
  const pluginEntries=[...(c.value.plugins||[]),...(c.value.plugin||[])];
  platformNote();
  console.log("Skills in selected directory:",catalog.skills.filter(s=>skillPresent(s.name)).length+"/"+catalog.skills.length);
  console.log("Skills across recognized directories:",catalog.skills.filter(s=>skillRoots().some(p=>exists(path.join(p,s.name,"SKILL.md")))).length+"/"+catalog.skills.length);
  console.log("Toolbox-managed skills:",Object.keys(readLock().skills).length);
  console.log("MCP names configured:",catalog.mcps.filter(s=>Object.hasOwn(configured,s.name)).length+"/"+catalog.mcps.length);
  console.log("Plugin config entries:",pluginEntries.length,"(not runtime verification)");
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
function help(){console.log("agent-toolbox [install|list|doctor|update|uninstall] [--scope global|project|custom] [--target shared|opencode|claude-code] [--project-dir PATH] [--skills-dir PATH]\n  [--profile full|minimal|development|design|security] [--only tools,skills,plugins,mcps,hooks] [--skill NAME,NAME] [--plugin NAME] [--mcp NAME] [--tool NAME] [--dry-run] [--yes] [--interactive]\n  Default global target: shared (.agents/skills); project/custom default to skills only.\n  update/uninstall manage only skills recorded by this Toolbox. Other components are not removed.\n  Linux tested; macOS/Windows support is component-specific. No system-wide install.");}
try{
 ({command:cmd,opts}=parseArgs(rawArgs));dry=!!opts["--dry-run"];
 if(opts["--version"]||cmd==="version"){console.log(JSON.parse(fs.readFileSync(path.join(root,"package.json"),"utf8")).version);process.exit(0);}
 if(opts["--help"]||opts["-h"]||cmd==="help"){help();process.exit(0);}
 if(cmd==="list"){list();console.log("\nProfiles:",Object.keys(profiles).join(", "));process.exit(0);}
 if(!["install","doctor","update","uninstall"].includes(cmd))throw Error("Unknown command: "+cmd);
 if(!["linux","darwin","win32"].includes(process.platform))throw Error("Unsupported platform");
 if(cmd==="install"&&!dry&&!opts["--yes"]&&!opts["-y"]&&(opts["--interactive"]||(Object.keys(opts).length===0&&process.stdin.isTTY&&process.stdout.isTTY))){
  if(!await wizard(opts,profiles)){console.log("Cancelled; no changes.");process.exit(0);}
 }
 loc=locations(opts,home);({configDir,dataDir,skillDir}=loc);
 if(cmd==="doctor"){doctor();process.exit(0);}
 if(cmd==="update"||cmd==="uninstall"){
  if(opts["--only"]&&opts["--only"]!=="skills"||opts["--plugin"]||opts["--mcp"]||opts["--tool"]||opts["--profile"])throw Error("This release manages only skills with update/uninstall.");
  opts["--only"]="skills";
 }
 const selection=selectedParts(opts,loc,profiles);profile=selection.profile;const parts=selection.parts;
 if(parts.includes("skills")&&cmd!=="uninstall")skillRows();
 platformNote();
 if(cmd==="uninstall"){
  if(!dry&&!opts["--yes"]&&!opts["-y"]){
   if(!process.stdin.isTTY)throw Error("Use --yes to confirm removal of managed skills.");
   const rl=createInterface({input:process.stdin,output:process.stdout});
   try{if(!["y","yes","s","sim"].includes((await rl.question("Remove unchanged Toolbox-managed skills? [N]: ")).trim().toLowerCase())){console.log("Cancelled.");process.exit(0);}}finally{rl.close();}
  }
  attempt("skills category",()=>withSkillLock(uninstallSkills));
 }else{
  if(parts.includes("tools"))attempt("tools category",installTools);
  if(parts.includes("skills"))attempt("skills category",()=>withSkillLock(installSkills));
  if(parts.includes("mcps"))attempt("MCP category",installMcps);
  if(parts.includes("plugins"))attempt("plugins category",installPlugins);
  if(parts.includes("hooks"))attempt("hooks category",installHooks);
  if(parts.includes("tools"))for(const x of catalog.tools.filter(x=>["manual","catalog-only"].includes(x.status)))manual.push("tool "+x.name+": "+x.reason);
 }
 console.log("\n"+(dry?"PLAN":"RESULT")+": "+done.length+" successful steps, "+manual.length+" manual items, "+failures.length+" failures.");
 for(const x of manual)console.log("[manual] "+x);
 for(const x of failures)console.error("[failed] "+x);
 process.exitCode=failures.length?1:0;
}catch(e){console.error(e.message);process.exitCode=1;}
