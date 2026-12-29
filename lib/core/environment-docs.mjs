import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import Ajv from "ajv";
import {validateCatalog} from "./catalog.mjs";

const schemaDir=fileURLToPath(new URL("../../schemas/",import.meta.url));
const readSchema=name=>JSON.parse(fs.readFileSync(path.join(schemaDir,name+".schema.json"),"utf8"));
const ajv=new Ajv({strict:true,allErrors:false,ownProperties:true});
ajv.addSchema(readSchema("catalog-v1"),"https://agent-toolbox.local/schemas/catalog-v1.schema.json");
const manifestSchema=ajv.compile(readSchema("manifest-v1"));
const lockSchema=ajv.compile(readSchema("lock-v1"));
const stateSchema=ajv.compile(readSchema("state-v1"));
const dangerous=new Set(["__proto__","constructor","prototype"]);
const compare=(a,b)=>a<b?-1:a>b?1:0;
function guard(value){
 if(!value||typeof value!=="object")return;
 for(const [k,v] of Object.entries(value)){
  if(dangerous.has(k))throw Error("Forbidden document property");
  guard(v);
 }
}
function check(schema,doc,label){
 guard(doc);
 if(!schema(doc))throw Error(label+" schema invalid ("+schema.errors[0].keyword+")");
 return doc;
}
// Canonical encoding is deliberately independent of JSON property order,
// platform line endings, dates and local path names. Array order is meaningful.
export function canonicalJSON(value){
 if(value===null||typeof value!=="object")return JSON.stringify(value);
 if(Array.isArray(value))return "["+value.map(canonicalJSON).join(",")+"]";
 return "{"+Object.keys(value).sort(compare).map(k=>JSON.stringify(k)+":"+canonicalJSON(value[k])).join(",")+"}";
}
export function sha256(data){return createHash("sha256").update(data).digest("hex");}
export function fingerprintDocument(doc){guard(doc);return sha256(canonicalJSON(doc));}
function byId(catalog){return new Map(validateCatalog(catalog).components.map(c=>[c.id,c]));}
export function validateManifest(doc,catalog){
 check(manifestSchema,doc,"Manifest");
 const items=byId(catalog),seen=new Set();
 if(doc.profile!==undefined&&!Object.hasOwn(catalog.profiles,doc.profile))throw Error("Unknown manifest profile");
 if(doc.scope==="custom"&&doc.skillTarget!=="shared")throw Error("Custom scope requires a local binding; skillTarget must be shared");
 for(const entry of doc.components){
  const c=items.get(entry.id);
  if(!c)throw Error("Manifest component not in catalog");
  if(seen.has(entry.id))throw Error("Duplicate manifest component ID");
  seen.add(entry.id);
  if((doc.scope==="custom"||doc.skillTarget==="claude-code")&&c.category!=="skill")throw Error("Scope/target accepts skills only");
  if(doc.scope==="project"&&c.category==="tool")throw Error("Project cannot request global tool installation");
  if(c.compatibility.status==="declared"&&!c.compatibility.scopes.includes(doc.scope))throw Error("Component scope is not declared");
  if(entry.version!==undefined&&(c.source.version!==entry.version))throw Error("Requested version does not match catalog pin");
  if(entry.commit!==undefined&&(c.source.commit!==entry.commit))throw Error("Requested commit does not match catalog pin");
  if(entry.enabled!==undefined&&c.category!=="mcp")throw Error("enabled is only applicable to MCPs");
 }
 return doc;
}
function resolution(c){
 if(["manual","review-hook","catalog-only"].includes(c.install.strategy))return "manual";
 if(["git","npm","pypi","release","bundled"].includes(c.source.kind))return "pinned";
 return "unversioned";
}
// AT-007 does not choose dependencies: the caller supplies the already
// selected set. AT-008 will implement solving and platform selection.
export function buildLock(manifest,catalog,resolvedIds,{bundledFingerprint}={}){
 validateManifest(manifest,catalog);
 const items=byId(catalog),wanted=new Set(manifest.components.map(c=>c.id)),resolved=new Set(resolvedIds);
 if(!Array.isArray(resolvedIds)||resolved.size!==resolvedIds.length)throw Error("Duplicate or invalid resolution IDs");
 for(const id of wanted)if(!resolved.has(id))throw Error("Requested component missing from resolution");
 const reachable=new Set();
 function visit(id){
  if(reachable.has(id))return;
  const c=items.get(id);
  if(!c)throw Error("Resolution component not in catalog");
  reachable.add(id);
  for(const dep of c.dependencies.required){if(!resolved.has(dep))throw Error("Required dependency missing from resolution");visit(dep);}
  for(const dep of c.dependencies.optional)if(resolved.has(dep))visit(dep);
 }
 for(const id of wanted)visit(id);
 if(reachable.size!==resolved.size)throw Error("Unrequested or unreachable resolution component");
 const components=[...resolved].sort(compare).map(id=>{
  const c=items.get(id);
  if(c.conflicts.some(dep=>resolved.has(dep)))throw Error("Resolution contains conflicting components");
  const entry={id,source:structuredClone(c.source),strategy:c.install.strategy,resolution:resolution(c),requested:wanted.has(id),required:[...c.dependencies.required].sort(compare),optional:c.dependencies.optional.filter(dep=>resolved.has(dep)).sort(compare)};
  if(c.source.kind==="bundled"){
   if(typeof bundledFingerprint!=="function")throw Error("Bundled fingerprint is required");
   entry.bundledSha256=bundledFingerprint(c);
  }
  return entry;
 });
 return check(lockSchema,{schemaVersion:1,catalogVersion:catalog.catalogVersion,catalogSha256:fingerprintDocument(catalog),manifestSha256:fingerprintDocument(manifest),components},"Resolution lock");
}
export function validateLock(lock,manifest,catalog,options){
 check(lockSchema,lock,"Resolution lock");
 // Compare with the pinned catalog and selected manifest rather than trust
 // an imported lock to introduce a new source, command or credential.
 const expected=buildLock(manifest,catalog,lock.components.map(x=>x.id),options);
 if(canonicalJSON(lock)!==canonicalJSON(expected))throw Error("Resolution lock differs from manifest/catalog/pins");
 return lock;
}
export function validateState(doc){
 check(stateSchema,doc,"Local state");
 const seen=new Set();
 for(const row of doc.components){
  if(seen.has(row.id))throw Error("Duplicate local state ID");
  seen.add(row.id);
  if(row.ownership==="managed"){
   const actual=row.observedSha256;
   if(row.health==="intact"&&actual!==row.recordedSha256||row.health==="modified"&&(!actual||actual===row.recordedSha256)||["missing","unverified"].includes(row.health)&&actual!==null)throw Error("Inconsistent local skill fingerprint");
   if(row.source.kind==="git"&&row.source.repository.split("/").some(s=>s==="."||s===".."))throw Error("Invalid legacy repository");
  }
 }
 if(doc.legacyLockSha256===null&&doc.components.some(r=>r.ownership==="managed"))throw Error("Managed skill state requires legacy ownership evidence");
 return doc;
}
