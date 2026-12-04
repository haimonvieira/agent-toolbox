import fs from "node:fs";
import path from "node:path";
import Ajv from "ajv";
import {fileURLToPath} from "node:url";

const root=fileURLToPath(new URL("../../",import.meta.url));
const schema=JSON.parse(fs.readFileSync(path.join(root,"schemas/catalog-v1.schema.json"),"utf8"));
const ajv=new Ajv({allErrors:true,strict:true,ownProperties:true});
const validate=ajv.compile(schema);
const mapping={
 "git-skill":["skill","git","installable"],
 "bundled-skill":["skill","bundled","bundled"],
 "npm-plugin":["plugin","npm","candidate"],
 "git-plugin":["plugin","git","candidate"],
 "remote-mcp":["mcp","remote","remote"],
 "npm-mcp":["mcp","npm","npm"],
 "uv-mcp":["mcp","pypi","uv"],
 "binary-mcp":["mcp","binary","binary"],
 "generated-hook":["hook","generated","generated"],
 "review-hook":["hook","unknown","review"],
 "npm-tool":["tool","npm","npm"],
 "uv-tool":["tool","pypi","uv"],
 "release-tool":["tool","release","release"],
 "prerequisite":["tool","external","prerequisite"],
 "optional":["tool","external","optional"],
 "catalog-only":["tool","npm","catalog-only"]
};
const buckets={tool:"tools",skill:"skills",plugin:"plugins",mcp:"mcps",hook:"hooks"};
const blockedKeys=new Set(["__proto__","constructor","prototype"]);
function noUnsafeKeys(value){
 if(!value||typeof value!=="object")return;
 for(const [key,v] of Object.entries(value)){
  if(blockedKeys.has(key))throw Error("Forbidden catalog property");
  noUnsafeKeys(v);
 }
}
function fail(id,message){throw Error("Catalog "+id+": "+message);}
function validateURL(s,id){
 let u;try{u=new URL(s);}catch{fail(id,"invalid source URL");}
 const loopback=u.hostname==="127.0.0.1"||u.hostname==="localhost";
 if((u.protocol!=="https:"&&!(u.protocol==="http:"&&loopback))||u.username||u.password||u.search||u.hash)fail(id,"unsafe source URL");
}
export function validateCatalog(doc){
 noUnsafeKeys(doc);
 if(!validate(doc)){
  // Never echo input values, credentials, unknown keys or source content.
  const e=validate.errors[0];throw Error("Catalog schema invalid: "+e.instancePath+" ("+e.keyword+")");
 }
 const entries=new Map(),names=new Set(),nativeIds=new Set();
 for(const c of doc.components){
  const {id,category,name,source,install}=c;
  if(id!==category+":"+(category==="hook"?name.replace(/\.(?:js|ts)$/,""):name).toLowerCase())fail(id,"noncanonical ID");
  if(entries.has(id)||names.has(category+":"+name.toLowerCase()))fail(id,"duplicate ID or name");
  entries.set(id,c);names.add(category+":"+name.toLowerCase());
  const m=mapping[install.strategy];
  if(install.strategy==="manual"){
   if(!["skill","mcp"].includes(category)||source.kind!==(install.config?"remote":"unknown")||(install.config&&category!=="mcp"))fail(id,"invalid manual component");
  }else if(!m||category!==m[0]||source.kind!==m[1])fail(id,"incompatible category/source/strategy");
  if(["plugin","hook"].includes(category)){
   if(!c.runtimeId)fail(id,"runtime ID required");
   if(category==="plugin"&&name!==c.runtimeId)fail(id,"plugin name must match native ID");
   if(nativeIds.has(c.runtimeId))fail(id,"duplicate native runtime ID");
   nativeIds.add(c.runtimeId);
  }else if(c.runtimeId!==undefined)fail(id,"unexpected runtime ID");
  if(source.path){
   if(source.path.split("/").some(x=>x==="."||x===".."))fail(id,"unsafe skill path");
   if(source.kind==="bundled"&&!["mine/incident-response/SKILL.md","mine/skills/acquire-codebase-knowledge/SKILL.md"].includes(source.path))fail(id,"bundled skill outside approved directories");
  }
  if(source.kind==="git"&&Boolean(source.path)!==(category==="skill"))fail(id,"invalid Git source path for category");
  if(source.kind==="git"&&source.repository.split("/").some(x=>x==="."||x===".."))fail(id,"invalid Git repository");
  if(source.url)validateURL(source.url,id);
  if(install.config){
   validateURL(install.config.url,id);
   if(install.config.url!==source.url)fail(id,"remote source/config URL mismatch");
  }
  if(source.kind==="binary"&&source.name!==install.bin)fail(id,"binary name mismatch");
  if(source.kind==="release"&&!source.url.endsWith("/releases/tag/v"+source.version))fail(id,"release URL/pin mismatch");
  if(source.kind==="release"&&(source.url!=="https://github.com/rtk-ai/rtk/releases/tag/v"+source.version||name!=="rtk"))fail(id,"unsupported release installer source");
  if(source.kind==="generated"&&(name!=="rtk.ts"||source.tool!=="tool:rtk"))fail(id,"unsupported hook generator");
  if(install.strategy==="uv-mcp"&&(name!=="semgrep"||source.package!=="semgrep"||install.bin!=="semgrep"))fail(id,"unsupported uv MCP installer");
  if(install.strategy==="binary-mcp"&&(name!=="browse"||source.name!=="browse"))fail(id,"unsupported binary MCP installer");
  if(install.strategy==="npm-tool"&&!["opencode","browse"].includes(name))fail(id,"unsupported npm tool installer");
  const envs=Object.values(install.config?.headers||{}).map(v=>v.slice(5,-1)).sort();
  if(JSON.stringify([...new Set(envs)])!==JSON.stringify([...c.auth.environment].sort()))fail(id,"credential placeholder metadata mismatch");
  if(c.license.status==="declared"?!c.license.expression:!!c.license.expression)fail(id,"invalid license evidence");
  if((install.strategy==="manual"||install.strategy==="review-hook"||install.strategy==="catalog-only")&&!c.reason)fail(id,"manual reason required");
 }
 for(const c of entries.values()){
  const required=c.dependencies.required,optional=c.dependencies.optional;
  if(required.some(x=>optional.includes(x)))fail(c.id,"dependency cannot be both required and optional");
  if([...required,...optional].some(x=>c.conflicts.includes(x)))fail(c.id,"dependency also marked as conflict");
  for(const ref of [...required,...optional,...c.conflicts,...c.overlaps]){
   if(ref===c.id||!entries.has(ref))fail(c.id,"invalid component reference");
  }
  if(c.source.kind==="generated"&&!required.includes(c.source.tool))fail(c.id,"generator dependency missing");
 }
 const visiting=new Set(),visited=new Set();
 function visit(id){
  if(visiting.has(id))fail(id,"dependency cycle");
  if(visited.has(id))return;
  visiting.add(id);const c=entries.get(id);
  for(const d of [...c.dependencies.required,...c.dependencies.optional])visit(d);
  visiting.delete(id);visited.add(id);
 }
 for(const id of entries.keys())visit(id);
 for(const [name,p] of Object.entries(doc.profiles)){
  if(!p.categories.length)fail("profile:"+name,"empty categories");
  if(p.skills!=="all")for(const s of p.skills)if(!entries.has("skill:"+s.toLowerCase()))fail("profile:"+name,"unknown skill");
 }
 if(!Object.hasOwn(doc.profiles,"full")||!Object.hasOwn(doc.profiles,"minimal"))throw Error("Required full/minimal profiles missing");
 return doc;
}
// Compatibility projection consumed by the 0.4.x executor. No generated
// legacy file is trusted as an independent source of installation instructions.
export function projectLegacy(doc){
 validateCatalog(doc);
 const catalog={skills:[],mcps:[],plugins:[],hooks:[],tools:[]};
 for(const c of doc.components){
  const {source:s,install:i}=c;
  const status=i.strategy==="manual"?"manual":mapping[i.strategy][2];
  const row={...(c.category==="plugin"?{spec:s.kind==="npm"?s.package+"@"+s.version:"github:"+s.repository+"#"+s.commit}:{name:c.name}),status};
  if(c.runtimeId)row.id=c.runtimeId;
  if(c.category==="skill"){
   if(s.kind==="git"){row.source=s.repository;row.commit=s.commit;row.path=s.path;}
   if(s.kind==="bundled")row.path=s.path;
  }
  if(c.category==="tool"||c.category==="mcp"){
   if(s.kind==="npm")row.package=s.package+"@"+s.version;
   if(s.kind==="pypi")row.package=s.package+"=="+s.version;
  }
  if(c.category==="tool"&&s.url)row.url=s.url;
  if(s.kind==="release"){row.version=s.version;row.assets=s.assets;}
  if(i.config)row.config=i.config;
  if(i.bin){row.bin=i.bin;row.args=i.args;}
  if(i.environment)row.environment=i.environment;
  if(c.evidence.detail!==undefined)row.evidence=c.evidence.detail;
  if(c.reason!==undefined)row.reason=c.reason;
  catalog[buckets[c.category]].push(row);
 }
 return {catalog,profiles:doc.profiles};
}
export function loadCatalog(file=path.join(root,"catalogs","catalog-v1.json")){
 let doc;try{doc=JSON.parse(fs.readFileSync(file,"utf8"));}catch{throw Error("Catalog file is missing, unreadable or invalid JSON");}
 return validateCatalog(doc);
}
