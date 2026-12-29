import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {loadCatalog} from "../lib/core/catalog.mjs";
import {validateManifest,buildLock,validateLock,validateState,canonicalJSON,fingerprintDocument} from "../lib/core/environment-docs.mjs";
import {locations} from "../lib/core/paths.mjs";
import {digestSkill} from "../lib/core/skill-fingerprint.mjs";
import {inspectMigration,migrateState,statePath} from "../lib/core/state-migration.mjs";
const catalog=loadCatalog();
const base=()=>({schemaVersion:1,agent:{id:"opencode",version:"2.4.1"},scope:"project",skillTarget:"shared",profile:"minimal",components:[{id:"skill:skill-creator"},{id:"mcp:deepwiki",enabled:false}],policy:{allowUnreviewedSources:false,allowLifecycleScripts:false,enableRemoteMcp:false,telemetry:false}});
const clone=structuredClone;
const ids=["skill:skill-creator","tool:git","mcp:deepwiki"];
test("portable manifest validates explicit components, not profile expansion",()=>{
 const m=base();assert.equal(validateManifest(m,catalog),m);
 m.components=[];assert.equal(buildLock(m,catalog,[]).components.length,0);
});
test("manifest rejects arbitrary fields, credentials, paths, versions and scope escapes",()=>{
 for(const change of [
  m=>m.schemaVersion=2,m=>m.localPath="/private",m=>m.components[0].source="unknown",
  m=>m.components[0].version="1.2.3",m=>m.components[0].commit="0".repeat(40),
  m=>m.components.push({id:m.components[0].id}),m=>m.components.push({id:"tool:git"}),
  m=>m.components[0].enabled=false,m=>m.components[1].enabled=true,
  m=>m.policy.allowLifecycleScripts=true,m=>m.policy.enableRemoteMcp=true,
  m=>m.policy.allowUnreviewedSources=true,m=>m.policy.telemetry=true,
  m=>m.scope="custom",m=>m.skillTarget="claude-code",m=>m.profile="unknown",
  m=>m.components[0].id="skill:unknown"
 ]){const m=base();change(m);assert.throws(()=>validateManifest(m,catalog));}
});
test("resolution lock is deterministic and excludes local paths and timestamps",()=>{
 const m=base(),a=buildLock(m,catalog,ids),b=buildLock(clone(m),catalog,[...ids].reverse());
 assert.deepEqual(a,b);assert.equal(validateLock(a,m,catalog),a);
 assert.equal(fingerprintDocument({a:1,b:2}),fingerprintDocument({b:2,a:1}));
 assert.equal(a.components.find(x=>x.id==="tool:git").resolution,"unversioned");
 assert.equal(a.components.find(x=>x.id==="mcp:deepwiki").resolution,"unversioned");
 assert.equal(a.components.find(x=>x.id==="skill:skill-creator").resolution,"pinned");
 assert.equal(a.components.find(x=>x.id==="tool:git").requested,false);
 assert.ok(!canonicalJSON(a).includes(os.homedir()));assert.ok(!Object.hasOwn(a,"createdAt"));
});
test("lock rejects incomplete, excessive, conflicting and altered resolution",()=>{
 const m=base();
 assert.throws(()=>buildLock(m,catalog,["skill:skill-creator","mcp:deepwiki"]),/Required dependency/);
 assert.throws(()=>buildLock(m,catalog,[...ids,"tool:node"]),/Unrequested/);
 assert.throws(()=>buildLock(m,catalog,[...ids,ids[0]]),/Duplicate/);
 const lock=buildLock(m,catalog,ids);
 for(const change of [l=>l.catalogSha256="0".repeat(64),l=>l.manifestSha256="1".repeat(64),l=>l.components[0].source.url="https://example.org/mcp",l=>l.components[0].localPath="/private",l=>l.components[1].requested=false]){
  const l=clone(lock);change(l);assert.throws(()=>validateLock(l,m,catalog));
 }
 const changed=base();changed.profile="full";assert.throws(()=>validateLock(lock,changed,catalog));
 const conflicting=clone(catalog);conflicting.components.find(c=>c.id==="mcp:deepwiki").conflicts.push("skill:skill-creator");
 assert.throws(()=>buildLock(m,conflicting,ids),/conflicting/);
});
test("bundled skill requires content fingerprint and manual component stays manual",()=>{
 const m=base();m.components=[{id:"skill:incident-response"},{id:"skill:lgpd-code-review"}];
 const ids=m.components.map(x=>x.id);assert.throws(()=>buildLock(m,catalog,ids),/fingerprint/);
 const options={bundledFingerprint:c=>digestSkill(path.dirname(c.source.path))};
 const lock=buildLock(m,catalog,ids,options);
 assert.match(lock.components[0].bundledSha256,/^[a-f0-9]{64}$/);
 assert.equal(lock.components[1].resolution,"manual");
 assert.throws(()=>validateLock(lock,m,catalog,{bundledFingerprint:()=>"0".repeat(64)}));
});
function fixture(t,{scope="global",target="shared"}={}){
 const home=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),"at007-")));
 t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const project=path.join(home,"projeto com espaço");fs.mkdirSync(project);
 const env={...process.env,HOME:home,USERPROFILE:home,XDG_CONFIG_HOME:path.join(home,"config"),XDG_DATA_HOME:path.join(home,"data")};
 for(const k of ["OPENCODE_CONFIG","OPENCODE_CONFIG_DIR","OPENCODE_CONFIG_CONTENT"])delete env[k];
 const flags=["--scope",scope,"--target",target,...(scope==="project"?["--project-dir",project]:[])];
 const loc=locations({"--scope":scope,"--target":target,...(scope==="project"?{"--project-dir":project}:{})},home,project,env);
 const run=(...args)=>spawnSync(process.execPath,[path.resolve("bin/agent-toolbox.mjs"),...args,...flags],{env,encoding:"utf8",timeout:30000});
 const skill=(n,text="fixture")=>{const dir=path.join(loc.skillDir,n);fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,"SKILL.md"),text);return dir;};
 const legacy=path.join(loc.skillDir,".agent-toolbox-lock.json");
 const record=(dir,version="0.4.0")=>({sha256:digestSkill(dir),source:"bundled",commit:null,toolboxVersion:version});
 const writeLegacy=skills=>fs.writeFileSync(legacy,JSON.stringify({version:1,skills},null,2)+"\n");
 return {home,project,loc,env,run,skill,legacy,record,writeLegacy};
}
test("migration separates intact, modified, missing and untracked skills and is idempotent",t=>{
 const f=fixture(t,{scope:"project"});
 const intact=f.skill("incident-response"),changed=f.skill("changed"),missing=f.skill("missing"),external=f.skill("old-v03");
 const records={"incident-response":f.record(intact),changed:f.record(changed),missing:f.record(missing)};
 f.writeLegacy(records);const old=fs.readFileSync(f.legacy);
 fs.appendFileSync(path.join(changed,"SKILL.md"),"\nuser changes");
 fs.rmSync(missing,{recursive:true});
 const preview=migrateState(f.loc,{dryRun:true});
 assert.equal(preview.managed,3);assert.equal(preview.intact,1);assert.equal(preview.modified,1);assert.equal(preview.missing,1);assert.equal(preview.external,1);
 assert.ok(!fs.existsSync(f.loc.dataDir));assert.throws(()=>migrateState(f.loc),/--yes/);
 const r=migrateState(f.loc,{confirmed:true});assert.equal(r.action,"written");
 assert.deepEqual(r.doc,preview.doc);
 assert.deepEqual(fs.readFileSync(f.legacy),old);
 const file=statePath(f.loc),bytes=fs.readFileSync(file),before=fs.statSync(file).mtimeMs;
 assert.equal(validateState(JSON.parse(bytes)).components.find(x=>x.id==="skill:old-v03").ownership,"external");
 assert.equal(migrateState(f.loc,{confirmed:true}).action,"unchanged");
 assert.deepEqual(fs.readFileSync(file),bytes);assert.equal(fs.statSync(file).mtimeMs,before);
 assert.equal(fs.readFileSync(path.join(external,"SKILL.md"),"utf8"),"fixture");
 assert.ok(!fs.existsSync(path.join(f.home,".agents")));
 // A later legacy uninstall cannot leave an old migrated ownership assertion.
 delete records["incident-response"];f.writeLegacy(records);
 assert.equal(migrateState(f.loc,{confirmed:true}).doc.components.find(x=>x.id==="skill:incident-response").ownership,"external");
});
test("untracked v0.3 skills stay external; no store means no write",t=>{
 const f=fixture(t);
 assert.equal(migrateState(f.loc,{confirmed:true}).action,"no-store");
 assert.ok(!fs.existsSync(f.loc.skillDir));assert.ok(!fs.existsSync(f.loc.dataDir));
 f.skill("old-v03");const r=migrateState(f.loc,{confirmed:true});
 assert.equal(r.managed,0);assert.equal(r.external,1);assert.equal(r.doc.legacyLockSha256,null);
 assert.ok(!fs.existsSync(f.legacy));assert.ok(!fs.existsSync(path.join(f.loc.skillDir,".agent-toolbox-operation.lock")));
});
test("actual legacy CLI lock is imported through explicit migration command",t=>{
 const f=fixture(t,{scope:"project"});
 const i=f.run("install","--skill","incident-response");assert.equal(i.status,0,i.stderr);
 const original=fs.readFileSync(f.legacy);
 const no=f.run("migrate-state");assert.equal(no.status,1,no.stderr);
 const p=f.run("migrate-state","--dry-run");assert.equal(p.status,0,p.stderr);assert.match(p.stdout,/"intact": 1/);
 assert.ok(!fs.existsSync(statePath(f.loc)));
 const r=f.run("migrate-state","--yes");assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/"action": "written"/);
 assert.deepEqual(fs.readFileSync(f.legacy),original);
 assert.equal(f.run("uninstall","--skill","incident-response","--yes").status,0);
 const reconciled=f.run("migrate-state","--yes");assert.equal(reconciled.status,0,reconciled.stderr);
 assert.equal(JSON.parse(fs.readFileSync(statePath(f.loc))).components.length,0);
});
test("migration rejects malformed, unsupported and dangerous legacy lock records without mutation",t=>{
 const f=fixture(t),dir=f.skill("incident-response"),r=f.record(dir);
 for(const raw of ["bad",JSON.stringify({version:2,skills:{}}),JSON.stringify({version:1,skills:{"../escape":r}}),JSON.stringify({version:1,skills:{"incident-response":{...r,toolboxVersion:"0.3.0"}}}),JSON.stringify({version:1,skills:{"incident-response":{...r,source:"file:///private"}}})]){
  fs.writeFileSync(f.legacy,raw);assert.throws(()=>migrateState(f.loc,{confirmed:true}));
  assert.equal(fs.readFileSync(f.legacy,"utf8"),raw);assert.ok(!fs.existsSync(f.loc.dataDir));
 }
});
test("migration does not follow symlinked skills and refuses redirected state destination",t=>{
 const f=fixture(t),outside=path.join(f.home,"outside");fs.mkdirSync(outside);
 fs.writeFileSync(path.join(outside,"SKILL.md"),"outside");
 const dst=path.join(f.loc.skillDir,"linked");fs.mkdirSync(f.loc.skillDir,{recursive:true});
 fs.symlinkSync(outside,dst,process.platform==="win32"?"junction":"dir");
 f.writeLegacy({linked:{...f.record(outside)}});
 assert.equal(inspectMigration(f.loc).doc.components[0].health,"unverified");
 fs.mkdirSync(path.dirname(f.loc.dataDir),{recursive:true});
 fs.symlinkSync(outside,f.loc.dataDir,process.platform==="win32"?"junction":"dir");
 assert.throws(()=>migrateState(f.loc,{confirmed:true}),/Symlink|junction/);
 assert.deepEqual(fs.readdirSync(outside),["SKILL.md"]);
});
test("state rejects forged ownership and preserves unknown future schema",t=>{
 const f=fixture(t);f.skill("old-v03");migrateState(f.loc,{confirmed:true});
 const file=statePath(f.loc),doc=JSON.parse(fs.readFileSync(file));
 const bad=clone(doc);bad.components.push({...bad.components[0],health:"unverified"});assert.throws(()=>validateState(bad),/Duplicate/);
 const future={schemaVersion:2,privateMarker:randomUUID()};fs.writeFileSync(file,JSON.stringify(future));
 const original=fs.readFileSync(file);assert.throws(()=>migrateState(f.loc,{confirmed:true}),/schema invalid/);
 assert.deepEqual(fs.readFileSync(file),original);
});
test("migration respects active or unknown skill operation lock",t=>{
 const f=fixture(t);f.skill("old-v03");
 const lock=path.join(f.loc.skillDir,".agent-toolbox-operation.lock");
 fs.writeFileSync(lock,"legacy operation");
 assert.throws(()=>migrateState(f.loc,{dryRun:true}),/operation lock exists/);
 assert.throws(()=>migrateState(f.loc,{confirmed:true}),/operation lock exists/);
 assert.equal(fs.readFileSync(lock,"utf8"),"legacy operation");assert.ok(!fs.existsSync(f.loc.dataDir));
});
