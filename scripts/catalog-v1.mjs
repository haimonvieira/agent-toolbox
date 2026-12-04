import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {validateCatalog,projectLegacy,loadCatalog} from "../lib/core/catalog.mjs";
import assert from "node:assert/strict";
const root=fileURLToPath(new URL("../",import.meta.url));
const old=path.join(root,"catalogs","opencode-v2"),file=path.join(root,"catalogs","catalog-v1.json");
const categories={tools:"tool",skills:"skill",mcps:"mcp",plugins:"plugin",hooks:"hook"};
const read=f=>JSON.parse(fs.readFileSync(f,"utf8"));
const pretty=o=>JSON.stringify(o,null,2)+"\n";
function pinned(s,kind,sep){
 const i=s.lastIndexOf(sep);return {kind,package:s.slice(0,i),version:s.slice(i+sep.length)};
}
export function importLegacy(catalog,profiles){
 const components=[];
 for(const [bucket,category] of Object.entries(categories)){
  for(const row of catalog[bucket]){
   const name=category==="plugin"?row.id:row.name;
   const id=category+":"+(category==="hook"?name.replace(/\.(js|ts)$/,""):name).toLowerCase();
   let source,install,level="unknown",agents=["opencode-v2"],scopes=["global"],platforms=["linux","darwin","win32"],known=true;
   const required=[],optional=[],overlaps=[];
   if(category==="skill"){
    agents=["shared-skills","opencode-v2","claude-code-skills"];scopes=["global","project","custom"];
    if(row.status==="installable"){source={kind:"git",repository:row.source,commit:row.commit,path:row.path};install={strategy:"git-skill"};level="source-recorded";required.push("tool:git");}
    else if(row.status==="bundled"){source={kind:"bundled",path:row.path};install={strategy:"bundled-skill"};level="bundled";}
    else if(row.status==="manual"){source={kind:"unknown"};install={strategy:"manual"};known=false;}
   }else if(category==="plugin"){
    if(row.spec.startsWith("github:")){const [repository,commit]=row.spec.slice(7).split("#");source={kind:"git",repository,commit};install={strategy:"git-plugin"};}
    else{source=pinned(row.spec,"npm","@");install={strategy:"npm-plugin"};}
    level="registered";scopes=["global","project"];optional.push("tool:opencode");
    if(name==="graphify.opencode")overlaps.push("hook:graphify","tool:graphify","mcp:graphify");
    if(name==="opencode-mem")overlaps.push("tool:graphify");
    if(name==="context-mode")overlaps.push("plugin:opencode-dcp");
    if(name==="opencode-dcp")overlaps.push("plugin:context-mode");
   }else if(category==="hook"){
    if(row.status==="generated"){source={kind:"generated",tool:"tool:rtk"};install={strategy:"generated-hook"};level="registered";required.push("tool:rtk");scopes=["global","project"];platforms=["linux","darwin"];}
    else if(row.status==="review"){source={kind:"unknown"};install={strategy:"review-hook"};level="registered";known=false;if(name==="graphify.js")overlaps.push("plugin:graphify.opencode");}
   }else if(category==="mcp"){
    if(row.status==="remote"){source={kind:"remote",url:row.config.url};install={strategy:"remote-mcp",config:row.config};level="configured";scopes=["global","project"];}
    else if(row.status==="manual"){source=row.config?{kind:"remote",url:row.config.url}:{kind:"unknown"};install={strategy:"manual",...(row.config?{config:row.config}:{})};known=false;if(row.config)scopes=["global","project"];}
    else if(row.status==="npm"){source=pinned(row.package,"npm","@");install={strategy:"npm-mcp",bin:row.bin,args:row.args};level="package-verified";required.push("tool:node");}
    else if(row.status==="binary"){source={kind:"binary",name:row.bin};install={strategy:"binary-mcp",bin:row.bin,args:row.args};required.push("tool:browse");level="local-version";}
    else if(row.status==="uv"){source=pinned(row.package,"pypi","==");install={strategy:"uv-mcp",bin:row.bin,args:row.args,environment:row.environment};optional.push("tool:uv");level="local-version";}
   }else{
    if(row.status==="npm"){source=pinned(row.package,"npm","@");install={strategy:"npm-tool"};level="local-version";required.push("tool:node");}
    else if(row.status==="uv"){source=pinned(row.package,"pypi","==");install={strategy:"uv-tool"};level="local-version";optional.push("tool:uv");}
    else if(row.status==="release"){source={kind:"release",version:row.version,url:row.url,assets:row.assets};install={strategy:"release-tool"};level="release-verified";platforms=[...new Set(Object.keys(row.assets).map(x=>x.split("-")[0]))];}
    else if(row.status==="prerequisite"||row.status==="optional"){source={kind:"external",...(row.url?{url:row.url}:{})};install={strategy:row.status};known=false;}
    else if(row.status==="catalog-only"){source=pinned(row.package,"npm","@");install={strategy:"catalog-only"};known=false;}
   }
   if(!source||!install)throw Error("Unknown legacy strategy: "+id);
   const license=id==="skill:incident-response"?{status:"declared",expression:"MIT"}:{status:"unknown"};
   const component={id,category,name,source,install,...(row.id?{runtimeId:row.id}:{}),license,
    compatibility:{agents,scopes,platforms,status:known?"declared":"unknown"},
    evidence:{level,recordedAt:"2026-12-04",...(row.evidence?{detail:row.evidence}:{})},
    dependencies:{required,optional},conflicts:[],overlaps,
    auth:{environment:[...new Set(Object.values(row.config?.headers||{}).map(v=>v.slice(5,-1)))],connection:category==="mcp"?"unknown":"not-applicable"},
    ...(row.reason?{reason:row.reason}:{})};
   components.push(component);
  }
 }
 return validateCatalog({schemaVersion:1,catalogVersion:"1.0.0",components,profiles});
}
function legacyRead(){return {catalog:Object.fromEntries(Object.keys(categories).map(k=>[k,read(path.join(old,k+".json"))])),profiles:read(path.join(old,"profiles.json"))};}
function markdown(doc){
 const lines=["# Catálogos OpenCode V2","","Fonte canônica: [catalog-v1.json](../catalog-v1.json). Este documento e os JSONs V2 são projeções geradas; consulte [guia](../../docs/opencode-v2.md) e [schema](../../schemas/catalog-v1.schema.json).","","Metadados de compatibilidade são declarados, não certificação de runtime. Licença desconhecida não significa licença concedida.",""];
 const {catalog,profiles}=projectLegacy(doc);
 for(const [k,rows] of Object.entries(catalog)){
  lines.push("## "+k+" ("+rows.length+")","","[JSON]("+k+".json)","","| Item | Status | Origem / pacote |","|---|---|---|");
  for(const r of rows){
   const origin=r.source||r.spec||r.package||r.url||r.config?.url||r.path||r.reason||"Local / ver documentação";
   lines.push("| "+(r.name||r.spec)+" | "+r.status+" | "+origin.replaceAll("|","\\|")+" |");
  }
  lines.push("");
 }
 lines.push("## Perfis","","[profiles.json](profiles.json): "+Object.keys(profiles).join(", ")+".","");
 return lines.join("\n");
}
const args=process.argv.slice(2);
if(args[0]==="--migrate-v2"){
 if(fs.existsSync(file))throw Error("Canonical catalog already exists; edit it directly.");
 const before=legacyRead(),doc=importLegacy(before.catalog,before.profiles);
 assert.deepEqual(projectLegacy(doc),before,"Migration must preserve every legacy entry");
 fs.writeFileSync(file,pretty(doc),{flag:"wx"});console.log("Migrated",doc.components.length,"components");
}else if(args.length===0||args[0]==="--check"||args[0]==="--generate"){
 const doc=loadCatalog(file),projection=projectLegacy(doc);
 if(args[0]==="--generate"){
  for(const [k,v] of Object.entries({...projection.catalog,profiles:projection.profiles}))fs.writeFileSync(path.join(old,k+".json"),pretty(v));
  fs.writeFileSync(path.join(old,"README.md"),markdown(doc));
 }else{
  assert.deepEqual(projection,legacyRead(),"V2 projections drifted; run npm run catalog:generate");
  if(fs.readFileSync(path.join(old,"README.md"),"utf8").replace(/\r\n/g,"\n")!==markdown(doc))throw Error("Catalog documentation drifted; run npm run catalog:generate");
  console.log("Catalog OK:",doc.components.length,"components,",Object.keys(doc.profiles).length,"profiles, schema",doc.schemaVersion);
 }
}else throw Error("Usage: --check | --generate | --migrate-v2");
