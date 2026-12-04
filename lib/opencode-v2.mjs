#!/usr/bin/env node
import fs from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { parse, modify, applyEdits } from "jsonc-parser";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalog = Object.fromEntries(["skills","mcps","plugins","hooks","tools"].map(k=>[k,JSON.parse(fs.readFileSync(path.join(root,"catalogs/opencode-v2",k+".json"),"utf8"))]));
const home = os.homedir();
const configDir = path.join(process.env.XDG_CONFIG_HOME || path.join(home,".config"),"opencode");
const dataDir = path.join(process.env.XDG_DATA_HOME || path.join(home,".local/share"),"agent-toolbox");
const skillDir = path.join(configDir,"skills");
function skillRoots(){let extra=[];try{const c=config().value; extra=Array.isArray(c.skills)?c.skills:c.skills?.paths||[];}catch{}return [skillDir,path.join(home,".agents/skills"),...extra.filter(x=>typeof x==="string"&&path.isAbsolute(x))];}
function skillPresent(name){return skillRoots().some(p=>exists(path.join(p,name,"SKILL.md")));}
const args = process.argv.slice(2);
const cmd = args[0] && !args[0].startsWith("-") ? args.shift() : "install";
const dry = args.includes("--dry-run");
const failures=[], manual=[], done=[];
const exists = p => fs.existsSync(p);
const occupied = p => {try{fs.lstatSync(p);return true;}catch(e){if(e.code==="ENOENT")return false;throw e;}};
function option(name) { const i=args.indexOf(name); if(i<0)return null; if(!args[i+1]||args[i+1].startsWith("-"))throw Error("Missing value: "+name); return args[i+1]; }
function run(program, argv, opts={}) {
  console.log((dry?"[plan] ":"[exec] ")+JSON.stringify([program,...argv]));
  if(dry)return;
  const r=spawnSync(program,argv,{stdio:"inherit",timeout:300000,...opts});
  if(r.error||r.status!==0)throw Error(program+" failed ("+(r.error?.code||r.status)+")");
}
function binary(name) {
  for(const dir of (process.env.PATH||"").split(path.delimiter)){
    const p=path.join(dir,name);try{fs.accessSync(p,fs.constants.X_OK); if(fs.statSync(p).isFile())return p;}catch{}
  }
  return null;
}
function version(name) { const p=binary(name); if(!p)return ""; const r=spawnSync(p,["--version"],{encoding:"utf8",timeout:5000});return r.status===0?r.stdout.trim():""; }
function attempt(label,fn) {
  try {fn();done.push(label);} catch(e){failures.push(label+": "+e.message);console.error("[failed] "+label+": "+e.message);}
}
function config() {
  const paths=["opencode.json","opencode.jsonc"].map(x=>path.join(configDir,x));
  const found=paths.filter(exists);
  if(found.length>1)throw Error("Both opencode.json and opencode.jsonc exist; consolidate manually before installing.");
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
  fs.mkdirSync(configDir,{recursive:true});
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
  if(!a)throw Error("No verified RTK asset for this platform");
  const dest=path.join(home,".local/bin/rtk");
  if(occupied(dest))throw Error("Existing RTK binary outside PATH: "+dest);
  const url="https://github.com/rtk-ai/rtk/releases/download/v"+t.version+"/"+a.file;
  if(dry){console.log("[plan] verified RTK release "+url+" -> "+dest);return;}
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"agent-toolbox-rtk-"));
  try{
    const archive=path.join(tmp,"rtk.tar.gz");
    run("curl",["--fail","--location","--silent","--show-error","--max-time","120","--output",archive,url]);
    if(createHash("sha256").update(fs.readFileSync(archive)).digest("hex")!==a.sha256)throw Error("RTK checksum mismatch");
    const names=spawnSync("tar",["-tzf",archive],{encoding:"utf8",timeout:30000});
    if(names.status!==0)throw Error("Cannot list RTK archive");
    const entries=names.stdout.trim().split("\n").filter(x=>path.posix.basename(x)==="rtk"&&!x.startsWith("/")&&!x.split("/").includes(".."));
    if(entries.length!==1)throw Error("Expected exactly one RTK executable");
    const file=spawnSync("tar",["-xOzf",archive,entries[0]],{maxBuffer:128*1024*1024,timeout:30000});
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
function copySkill(s,src){
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(s.name))throw Error("Invalid skill name");
  const dst=path.join(skillDir,s.name);
  if(occupied(dst)||skillPresent(s.name)){console.log("Already present: "+s.name);return;}
  if(!exists(path.join(src,"SKILL.md")))throw Error("SKILL.md missing");
  safeTree(src);
  if(dry){console.log("[plan] copy "+s.name+" -> "+dst);return;}
  fs.mkdirSync(skillDir,{recursive:true});
  const tmp=fs.mkdtempSync(path.join(skillDir,".toolbox-"));
  try{fs.cpSync(src,path.join(tmp,"skill"),{recursive:true,errorOnExist:true,force:false});if(occupied(dst))throw Error("Destination appeared concurrently");fs.renameSync(path.join(tmp,"skill"),dst);}finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
function installSkills(){
  const selected=option("--skill");const rows=catalog.skills.filter(s=>!selected||s.name===selected);
  if(!rows.length)throw Error("Unknown skill: "+selected);
  const groups=new Map();
  for(const s of rows){
    if(skillPresent(s.name)){done.push("skill present "+s.name);continue;}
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
      run("git",["-c","credential.helper=","-c","core.askPass=/bin/false","-C",tmp,"fetch","--quiet","--depth=1","https://github.com/"+source+".git",commit],{env:{...process.env,GIT_TERMINAL_PROMPT:"0",GIT_ASKPASS:"/bin/false"},timeout:60000,stdin:"ignore"});
      run("git",["-C",tmp,"checkout","--quiet","--detach","FETCH_HEAD"]);
      const rev=spawnSync("git",["-C",tmp,"rev-parse","HEAD"],{encoding:"utf8"});if(rev.status||rev.stdout.trim()!==commit)throw Error("Commit mismatch");
      for(const s of ss)attempt("skill "+s.name,()=>{const src=path.resolve(tmp,path.dirname(s.path));if(!src.startsWith(tmp+path.sep)&&src!==tmp)throw Error("Invalid skill path");if(!fs.realpathSync(src).startsWith(fs.realpathSync(tmp)+path.sep)&&src!==tmp)throw Error("Path escaped checkout");if(src===tmp)throw Error("Root-level skill needs manual packaging to exclude .git");copySkill(s,src);});
    }catch(e){failures.push("skill source "+key+": "+e.message);}finally{fs.rmSync(tmp,{recursive:true,force:true});}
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
      if(m.status==="npm"){
        const dir=path.join(dataDir,"mcp",m.name);
        const bin=path.join(dir,"node_modules",".bin",m.bin);
        const manifest=path.join(dir,"node_modules",...packageName(m.package).split("/"),"package.json");
        let installed=false;try{installed=exists(bin)&&JSON.parse(fs.readFileSync(manifest,"utf8")).version===m.package.split("@").at(-1);}catch{}
        if(!installed){if(!dry)fs.mkdirSync(dir,{recursive:true});const env={...process.env}; delete env.npm_config_allow_scripts; delete env.NPM_CONFIG_ALLOW_SCRIPTS; run("npm",["install","--prefix",dir,"--ignore-scripts","--no-audit","--no-fund","--save-exact",m.package],{env});}
        if(!dry&&!exists(bin))throw Error("Expected npm binary missing");
        additions[m.name]={type:"local",command:[bin,...m.args],disabled:true};
      }else if(m.status==="binary"){
        additions[m.name]={type:"local",command:[binary(m.bin)||m.bin,...m.args],disabled:true};
        if(!binary(m.bin))manual.push("MCP "+m.name+": install CLI with tools category and complete browser setup");
      }else if(m.status==="uv"){
        let bin=binary(m.bin);
        if(!bin){if(!dry&&!binary("uv"))throw Error("Install uv or Semgrep first");run("uv",["tool","install",m.package]);bin=binary(m.bin)||m.bin;}
        if(!dry&&!binary(m.bin))throw Error("Semgrep executable not on PATH");
        additions[m.name]={type:"local",command:[bin,...m.args],environment:m.environment,disabled:true};
      }
    });
  }
  if(Object.keys(additions).length)writeConfig(c,[[["mcp","servers"],{...map,...additions}]]);
}
function installHooks(){
  const dst=path.join(configDir,"plugins","rtk.ts");
  for(const h of catalog.hooks){
    if(h.status!=="generated"){manual.push("hook "+h.name+": "+h.reason);continue;}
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
  console.log("Skills present:",catalog.skills.filter(s=>skillPresent(s.name)).length+"/"+catalog.skills.length);
  console.log("MCP names configured:",catalog.mcps.filter(s=>Object.hasOwn(configured,s.name)).length+"/"+catalog.mcps.length);
  console.log("Plugin config entries:",pluginEntries.length,"(not runtime verification)");
  console.log("Global runtime checks (run from HOME): cd ~ && opencode mcp list; cd ~ && opencode plugin list");
  if(binary("opencode")){
    const r=spawnSync("opencode",["plugin","list"],{cwd:home,encoding:"utf8",timeout:20000});
    if(r.status===0){
      const lines=r.stdout.split(/\r?\n/);
      const loaded=new Set(lines.map(l=>l.trim().split(/\s+/)[0]));
      const expected=[...catalog.plugins,...catalog.hooks];
      console.log("Global plugin IDs observed:",expected.filter(p=>loaded.has(p.id)).length+"/"+expected.length,"(registration only)");
      for(const p of expected)if(!loaded.has(p.id))console.log("  Not observed: "+p.id);
    }else console.log("Global plugin list unavailable; check service and logs manually.");
  }
}
function list(){
  for(const [k,rows] of Object.entries(catalog)){console.log("\n"+k.toUpperCase());for(const row of rows)console.log((row.name||row.spec)+"\t"+row.status);}
}
function help(){console.log("agent-toolbox [install|list|doctor] [--dry-run] [--only tools,skills,plugins,mcps,hooks] [--skill NAME] [--plugin NAME] [--mcp NAME] [--tool NAME]\nDefault: install OpenCode V2, pinned skills, candidate plugins, disabled MCP definitions. Manual items are reported. Existing entries are preserved.");}
try{
  if(args.includes("--version")||cmd==="version"){console.log(JSON.parse(fs.readFileSync(path.join(root,"package.json"),"utf8")).version);process.exit(0);}
  if(args.includes("--help")||args.includes("-h")||cmd==="help"){help();process.exit(0);}
  if(cmd==="list"){list();process.exit(0);}
  if(cmd==="doctor"){doctor();process.exit(0);}
  if(cmd!=="install")throw Error("Unknown command: "+cmd);
  if(!["linux","darwin"].includes(process.platform))throw Error("Linux/macOS only for this release.");
  const parts=(option("--only")||"tools,skills,plugins,mcps,hooks").split(",");
  if(parts.some(p=>!["tools","skills","plugins","mcps","hooks"].includes(p)))throw Error("Invalid --only category");
  for(const a of args)if(a.startsWith("-")&&!["--dry-run","--only","--skill","--plugin","--mcp","--tool"].includes(a))throw Error("Unknown option "+a);
  if(parts.includes("tools"))attempt("tools category",installTools);
  if(parts.includes("skills"))attempt("skills category",installSkills);
  if(parts.includes("mcps"))attempt("MCP category",installMcps);
  if(parts.includes("plugins"))attempt("plugins category",installPlugins);
  if(parts.includes("hooks"))attempt("hooks category",installHooks);
  if(!option("--only"))for(const x of catalog.tools.filter(x=>["manual","catalog-only"].includes(x.status)))manual.push("tool "+x.name+": "+x.reason);
  console.log("\n"+(dry?"PLAN":"RESULT")+": "+done.length+" successful steps, "+manual.length+" manual items, "+failures.length+" failures.");
  for(const x of manual)console.log("[manual] "+x);
  for(const x of failures)console.error("[failed] "+x);
  process.exitCode=failures.length?1:0;
}catch(e){console.error(e.message);process.exitCode=1;}
