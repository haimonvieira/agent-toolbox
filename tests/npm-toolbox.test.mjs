import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {parse} from "jsonc-parser";
const cli=path.resolve("bin/agent-toolbox.mjs");
function fixture(t){
 const home=fs.mkdtempSync(path.join(os.tmpdir(),"toolbox-test-"));
 t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const config=path.join(home,"config","opencode");
 fs.mkdirSync(config,{recursive:true});
 const env={...process.env,HOME:home,USERPROFILE:home,XDG_CONFIG_HOME:path.join(home,"config"),XDG_DATA_HOME:path.join(home,"data")};
 const run=(...args)=>spawnSync(process.execPath,[cli,...args],{env,encoding:"utf8",timeout:30000});
 return {home,config,run};
}
test("dry run does not write or download",t=>{
 const f=fixture(t),r=f.run("install","--dry-run","--only","mcps","--mcp","deepwiki");
 assert.equal(r.status,0,r.stderr);assert.deepEqual(fs.readdirSync(f.config),[]);
});
test("native V2 merge preserves settings and existing servers; idempotent",t=>{
 const f=fixture(t),file=path.join(f.config,"opencode.jsonc");
 fs.writeFileSync(file,'{\n // keep this comment\n "model": "custom/model",\n "mcp": {"servers":{"existing":{"type":"remote","url":"https://example.org/mcp"}}},\n}\n');
 const r=f.run("install","--only","mcps","--mcp","deepwiki");assert.equal(r.status,0,r.stderr);
 const text=fs.readFileSync(file,"utf8"),d=parse(text);
 assert.match(text,/keep this comment/);assert.equal(d.model,"custom/model");assert.equal(d.mcp.servers.existing.url,"https://example.org/mcp");assert.equal(d.mcp.servers.deepwiki.disabled,true);
 assert.equal(fs.readdirSync(f.config).filter(x=>x.includes(".bak-")).length,1);
 assert.equal(f.run("install","--only","mcps","--mcp","deepwiki").status,0);
 assert.equal(fs.readFileSync(file,"utf8"),text);
 assert.equal(fs.readdirSync(f.config).filter(x=>x.includes(".bak-")).length,1);
});
test("credential placeholders only; no secret interpolation",t=>{
 const f=fixture(t);const r=f.run("install","--only","mcps","--mcp","render");assert.equal(r.status,0,r.stderr);
 const d=JSON.parse(fs.readFileSync(path.join(f.config,"opencode.json"),"utf8"));
 assert.equal(d.mcp.servers.render.headers.Authorization,"{env:RENDER_AUTHORIZATION}");
});
test("V1 config rejected without changes",t=>{
 const f=fixture(t),file=path.join(f.config,"opencode.json"),original='{"mcp":{"old":{"type":"remote","url":"https://example.org/mcp"}}}';
 fs.writeFileSync(file,original);
 assert.equal(f.run("install","--only","mcps","--mcp","deepwiki").status,1);
 assert.equal(fs.readFileSync(file,"utf8"),original);
});
test("bundled skill is copied and repeat is safe",t=>{
 const f=fixture(t),r=f.run("install","--target","opencode","--only","skills","--skill","incident-response");assert.equal(r.status,0,r.stderr);
 const p=path.join(f.config,"skills","incident-response","SKILL.md");assert.ok(fs.statSync(p).isFile());assert.ok(!fs.lstatSync(path.dirname(p)).isSymbolicLink());
 assert.equal(f.run("install","--target","opencode","--only","skills","--skill","incident-response").status,0);
});
test("all ten pinned plugins are eligible for installation",t=>{
 const f=fixture(t),r=f.run("install","--dry-run","--only","plugins");
 assert.equal(r.status,0,r.stderr);assert.equal((r.stdout.match(/\[plan\] \["opencode","plugin","add",/g)||[]).length,10);
 assert.deepEqual(fs.readdirSync(f.config),[]);
});
test("existing legacy and V2 plugin entries are not duplicated",t=>{
 const f=fixture(t),file=path.join(f.config,"opencode.json");
 const old=JSON.stringify({plugin:["oh-my-opencode-slim@3.0.8"],plugins:["@tarquinen/opencode-dcp@3.2.2"]});
 fs.writeFileSync(file,old);
 for(const p of ["oh-my-opencode-slim","@tarquinen/opencode-dcp"]){
  const r=f.run("install","--only","plugins","--plugin",p);assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/Configured already/);
 }
 assert.equal(fs.readFileSync(file,"utf8"),old);
});
test("local custom hooks remain manual",t=>{
 const f=fixture(t),r=f.run("install","--only","hooks","--dry-run");
 assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/\[manual\] hook lgpd-code-review.js/);assert.match(r.stdout,/\[manual\] hook graphify.js/);
 assert.deepEqual(fs.readdirSync(f.config),[]);
});
test("invalid configs not overwritten",t=>{
 const f=fixture(t),file=path.join(f.config,"opencode.json");fs.writeFileSync(file,"{bad");
 assert.equal(f.run("install","--only","mcps","--mcp","deepwiki").status,1);assert.equal(fs.readFileSync(file,"utf8"),"{bad");
});
test("catalog exact pins and disabled remote definitions",()=>{
 const root=path.resolve("catalogs/opencode-v2");
 const skills=JSON.parse(fs.readFileSync(path.join(root,"skills.json")));assert.equal(new Set(skills.map(s=>s.name)).size,skills.length);
 for(const s of skills.filter(s=>s.status==="installable")){assert.match(s.commit,/^[a-f0-9]{40}$/);assert.match(s.source,/^[\w.-]+\/[\w.-]+$/);}
 for(const m of JSON.parse(fs.readFileSync(path.join(root,"mcps.json")))){if(m.config)assert.equal(m.config.disabled,true);if(m.status==="npm")assert.match(m.package,/@\d+\.\d+\.\d+$/);}
});

test("default global installs in shared store, not OpenCode",t=>{
 const f=fixture(t),r=f.run("install","--skill","incident-response");assert.equal(r.status,0,r.stderr);
 const shared=path.join(f.home,".agents","skills");
 assert.ok(fs.existsSync(path.join(shared,"incident-response","SKILL.md")));
 assert.ok(!fs.existsSync(path.join(f.config,"skills","incident-response")));
 assert.equal(JSON.parse(fs.readFileSync(path.join(shared,".agent-toolbox-lock.json"))).skills["incident-response"].source,"bundled");
});
test("project skills are isolated even when global copy exists",t=>{
 const f=fixture(t),project=path.join(f.home,"my project");fs.mkdirSync(project);
 assert.equal(f.run("install","--skill","incident-response").status,0);
 const r=f.run("install","--scope","project","--project-dir",project,"--skill","incident-response");assert.equal(r.status,0,r.stderr);
 assert.ok(fs.existsSync(path.join(project,".agents","skills","incident-response","SKILL.md")));
 assert.ok(fs.existsSync(path.join(f.home,".agents","skills","incident-response","SKILL.md")));
 assert.ok(!fs.existsSync(path.join(project,".opencode")));
});
test("explicit OpenCode and Claude targets",t=>{
 const f=fixture(t);
 for(const target of ["opencode","claude-code"]){
  const r=f.run("install","--target",target,"--skill","incident-response");assert.equal(r.status,0,r.stderr);
 }
 assert.ok(fs.existsSync(path.join(f.config,"skills","incident-response","SKILL.md")));
 assert.ok(fs.existsSync(path.join(f.home,".claude","skills","incident-response","SKILL.md")));
});
test("custom skills path registered in native V2 array, preserves other sources",t=>{
 const f=fixture(t),dir=path.join(f.home,"custom skills"),file=path.join(f.config,"opencode.jsonc");
 fs.writeFileSync(file,'{"skills":["~/prior"],"model":"user/model"}');
 const r=f.run("install","--scope","custom","--skills-dir",dir,"--skill","incident-response");assert.equal(r.status,0,r.stderr);
 assert.ok(fs.existsSync(path.join(dir,"incident-response","SKILL.md")));
 assert.deepEqual(parse(fs.readFileSync(file,"utf8")).skills,["~/prior",dir]);
 assert.equal(f.run("install","--scope","custom","--skills-dir",dir,"--skill","incident-response").status,0);
 assert.equal(parse(fs.readFileSync(file,"utf8")).skills.length,2);
});
test("project configuration does not touch global or register machine-dependent MCP paths",t=>{
 const f=fixture(t),project=path.join(f.home,"project");fs.mkdirSync(project);
 const prefix=["install","--scope","project","--project-dir",project];
 assert.equal(f.run(...prefix,"--mcp","deepwiki").status,0);
 assert.equal(f.run(...prefix,"--plugin","opencode-mem").status,0);
 const m=f.run(...prefix,"--mcp","insomnia");assert.equal(m.status,0,m.stderr);assert.match(m.stdout,/\[manual\]/);
 const d=JSON.parse(fs.readFileSync(path.join(project,".opencode","opencode.json"),"utf8"));
 assert.equal(d.mcp.servers.deepwiki.disabled,true);assert.equal(d.mcp.servers.insomnia,undefined);
 assert.deepEqual(d.plugins,["opencode-mem@2.34.0"]);assert.deepEqual(fs.readdirSync(f.config),[]);
 assert.equal(f.run(...prefix,"--only","tools").status,1);
});
test("project existing root config is reused",t=>{
 const f=fixture(t),project=path.join(f.home,"project");fs.mkdirSync(project);
 const file=path.join(project,"opencode.json");fs.writeFileSync(file,'{"model":"custom"}');
 const r=f.run("install","--scope","project","--project-dir",project,"--mcp","deepwiki");assert.equal(r.status,0,r.stderr);
 assert.equal(JSON.parse(fs.readFileSync(file)).model,"custom");assert.ok(!fs.existsSync(path.join(project,".opencode")));
});
test("update and uninstall only manage tracked unchanged skill directories",t=>{
 const f=fixture(t),dir=path.join(f.home,".agents","skills");
 fs.mkdirSync(path.join(dir,"preexisting"),{recursive:true});fs.writeFileSync(path.join(dir,"preexisting","SKILL.md"),"user content");
 assert.equal(f.run("install","--skill","incident-response,acquire-codebase-knowledge").status,0);
 const lock=path.join(dir,".agent-toolbox-lock.json");
 assert.equal(Object.keys(JSON.parse(fs.readFileSync(lock)).skills).length,2);
 assert.equal(f.run("update","--skill","incident-response").status,0);
 const own=path.join(dir,"incident-response","SKILL.md");fs.appendFileSync(own,"\nmy changes");
 assert.equal(f.run("uninstall","--yes","--skill","incident-response").status,1);
 assert.match(fs.readFileSync(own,"utf8"),/my changes/);
 assert.equal(f.run("uninstall","--dry-run","--skill","acquire-codebase-knowledge").status,0);
 assert.ok(fs.existsSync(path.join(dir,"acquire-codebase-knowledge","SKILL.md")));
 assert.equal(f.run("uninstall","--yes","--skill","acquire-codebase-knowledge").status,0);
 assert.ok(!fs.existsSync(path.join(dir,"acquire-codebase-knowledge")));
 assert.ok(fs.existsSync(path.join(dir,"preexisting","SKILL.md")));
 assert.ok(fs.existsSync(own));
});
test("invalid options and dry-run do not change files",t=>{
 const f=fixture(t);
 for(const args of [["--scope","custom"],["--skill","does-not-exist"],["--scope","project","--project-dir",f.home],["--scope","custom","--skills-dir",f.home],["--unknown"],["--only","plugins","--skill","incident-response"]]){
  assert.equal(f.run("install",...args).status,1);
 }
 assert.equal(f.run("install","--skill","incident-response","--dry-run").status,0);
 assert.ok(!fs.existsSync(path.join(f.home,".agents")));
});
test("all profile skill names belong to the catalog",()=>{
 const base=path.resolve("catalogs/opencode-v2");
 const names=new Set(JSON.parse(fs.readFileSync(path.join(base,"skills.json"))).map(s=>s.name));
 const profiles=JSON.parse(fs.readFileSync(path.join(base,"profiles.json")));
 for(const p of Object.values(profiles))if(Array.isArray(p.skills))for(const n of p.skills)assert.ok(names.has(n),n);
});
