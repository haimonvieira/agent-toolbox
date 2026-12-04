import path from "node:path";
import { statIfPresent, assertScopedPath } from "./paths.mjs";

const scopeFlags=["--scope","--target","--skills-dir","--project-dir"];
const filterFlags=["--only","--profile","--skill","--plugin","--mcp","--tool"];
const confirmations=["--yes","-y"];
const commandOptions={
 install:[...scopeFlags,...filterFlags,...confirmations,"--dry-run","--interactive"],
 update:[...scopeFlags,"--only","--skill",...confirmations,"--dry-run"],
 uninstall:[...scopeFlags,"--only","--skill",...confirmations,"--dry-run"],
 doctor:scopeFlags,
 list:[],
 help:[],
 version:[]
};
export function validateCommandOptions(command,opts){
 if(!Object.hasOwn(commandOptions,command))throw Error("Unknown command: "+command);
 const allowed=new Set([...commandOptions[command],"--help","-h","--version"]);
 for(const k of Object.keys(opts))if(!allowed.has(k))throw Error("Option "+k+" is not valid for "+command);
 if(opts["--yes"]&&opts["-y"])throw Error("Duplicate confirmation option");
 if(opts["--interactive"]&&(opts["--yes"]||opts["-y"]||opts["--dry-run"]))throw Error("--interactive cannot be combined with --yes or --dry-run");
}
export function assertInstallIntent(opts,{tty,confirmed=false}){
 if(opts["--dry-run"]||opts["--yes"]||opts["-y"]||confirmed)return;
 const selected=filterFlags.some(k=>Object.hasOwn(opts,k));
 if(!selected)throw Error(tty?
  "Choose --interactive, a component/profile/category, or --yes before installing.":
  "Non-interactive installation requires explicit --profile, --only, a component filter, or --yes. No changes made.");
}
export function packageName(s){return s.startsWith("github:")?s.split("#")[0]:s.replace(/@[^@/]+$/,"");}
export function pluginEntries(c){
 const list=[];
 for(const key of ["plugin","plugins"]){
  const v=c.value[key];
  if(v===undefined)continue;
  if(!Array.isArray(v)||v.some(x=>typeof x!=="string"&&(!x||typeof x!=="object"||Array.isArray(x)||typeof x.package!=="string")))throw Error("Invalid "+key+" array; original configuration preserved.");
  list.push(...v);
 }
 return list;
}
export function pluginPresent(c,p){return pluginEntries(c).some(x=>packageName(typeof x==="string"?x:x.package)===packageName(p.spec));}
export function mcpServers(c){
 const m=c.value.mcp===undefined?{}:c.value.mcp;
 if(!m||typeof m!=="object"||Array.isArray(m))throw Error("Unsupported MCP config.");
 if(m.servers!==undefined){
  if(!m.servers||typeof m.servers!=="object"||Array.isArray(m.servers))throw Error("Invalid mcp.servers");
  if(Object.entries(m).some(([k,v])=>k!=="servers"&&v&&typeof v==="object"&&["local","remote"].includes(v.type)))throw Error("Mixed V1/V2 MCP config; migrate manually.");
  return {map:{...m.servers},legacy:false};
 }
 if(Object.values(m).some(v=>v&&typeof v==="object"&&["local","remote"].includes(v.type)))throw Error("Legacy MCP config detected. Back up and migrate to mcp.servers first; no changes made.");
 return {map:{},legacy:false};
}
export function customRoots(c){
 const v=c.value.skills;
 if(v!==undefined&&(!Array.isArray(v)||v.some(x=>typeof x!=="string")))throw Error("Custom skills require a V2 skills array; migrate old config manually first.");
 return v||[];
}
function select(rows,filter,match,label){
 const chosen=filter?rows.filter(r=>match(r,filter)):rows;
 if(!chosen.length)throw Error("Unknown or empty "+label+" selection: "+(filter||"(none)"));
 return chosen;
}
export function buildSelection({catalog,profiles,profile,parts,opts,command}){
 const result={skills:[],mcps:[],plugins:[],tools:[],hooks:[],uninstallNames:null};
 if(parts.includes("skills")){
  const filter=opts["--skill"]?.split(",");
  if(filter&&(new Set(filter).size!==filter.length||filter.some(n=>!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(n))))throw Error("Invalid or duplicate skill selection");
  if(command==="uninstall")result.uninstallNames=filter||null;
  else{
   if(filter&&filter.some(n=>!catalog.skills.some(s=>s.name===n)))throw Error("Unknown or duplicate skill in --skill");
   const wanted=profiles[profile]?.skills||"all";
   result.skills=catalog.skills.filter(s=>filter?filter.includes(s.name):wanted==="all"||wanted.includes(s.name));
   if(!result.skills.length)throw Error("No skills selected");
  }
 }
 if(parts.includes("mcps"))result.mcps=select(catalog.mcps,opts["--mcp"],(m,n)=>m.name===n,"MCP");
 if(parts.includes("plugins"))result.plugins=select(catalog.plugins,opts["--plugin"],(p,n)=>p.spec===n||packageName(p.spec)===n||p.id===n,"plugin");
 if(parts.includes("tools"))result.tools=select(catalog.tools,opts["--tool"],(t,n)=>t.name===n,"tool");
 if(parts.includes("hooks"))result.hooks=catalog.hooks;
 return result;
}
// Pure inspection only. Callers perform all static checks before probing
// external binaries. Never call installers or spawn from here.
export function validateDestinations({loc,parts,selection,command,readConfig,readLock,digestSkill,skillPresent,root,exists,platform=process.platform}){
 const needsConfig=parts.includes("mcps")||parts.includes("plugins")||(loc.scope==="custom"&&parts.includes("skills")&&command==="install");
 const c=needsConfig?readConfig():null;
 if(parts.includes("mcps"))mcpServers(c);
 if(parts.includes("plugins"))pluginEntries(c);
 if(loc.scope==="custom"&&command==="install")customRoots(c);
 if(parts.includes("skills")){
  assertScopedPath(loc.skillAnchor,loc.skillDir);
  const lockPath=path.join(loc.skillDir,".agent-toolbox-lock.json");
  assertScopedPath(loc.skillAnchor,lockPath,{leaf:"file"});
  if(statIfPresent(path.join(loc.skillDir,".agent-toolbox-operation.lock")))throw Error("Skill operation lock exists; inspect it before retrying.");
  const lock=readLock();
  if(command==="uninstall"||command==="update"){
   const names=command==="uninstall"?(selection.uninstallNames||Object.keys(lock.skills)):selection.skills.map(s=>s.name);
   for(const name of names){
    if(!Object.hasOwn(lock.skills,name))continue;
    const dst=path.join(loc.skillDir,name);
    assertScopedPath(loc.skillAnchor,dst);
    if(!exists(dst)||digestSkill(dst)!==lock.skills[name].sha256)throw Error("Managed skill changed or missing: "+name+"; no changes made.");
   }
  }else for(const s of selection.skills){
   if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(s.name))throw Error("Invalid skill name in catalog");
   const dst=path.join(loc.skillDir,s.name);
   // Existing valid skills are external/preserved, including links.
   if(statIfPresent(dst)&&!skillPresent(s.name)&&s.status!=="manual")throw Error("Destination already exists without SKILL.md: "+s.name);
   if(skillPresent(s.name)||s.status==="manual")continue;
   if(s.status==="bundled"){
    const src=path.resolve(root,path.dirname(s.path));
    assertScopedPath(root,src);
    if(!exists(path.join(src,"SKILL.md")))throw Error("Bundled skill missing: "+s.name);
    digestSkill(src);
   }else if(s.status!=="installable"||!/^[\w.-]+\/[\w.-]+$/.test(s.source)||!/^[a-f0-9]{40}$/.test(s.commit))throw Error("Invalid skill source: "+s.name);
  }
 }
 if(parts.includes("mcps")&&loc.scope!=="project"){
  const map=mcpServers(c).map;
  for(const m of selection.mcps)if(m.status==="npm"&&!Object.hasOwn(map,m.name))assertScopedPath(loc.dataAnchor,path.join(loc.dataDir,"mcp",m.name));
 }
 if(parts.includes("hooks"))assertScopedPath(loc.configAnchor,path.join(loc.configDir,"plugins","rtk.ts"),{leaf:"file"});
 if(selection.tools.some(t=>t.name==="rtk"))assertScopedPath(loc.home,path.join(loc.home,".local","bin",platform==="win32"?"rtk.exe":"rtk"),{leaf:"file"});
 return c;
}
