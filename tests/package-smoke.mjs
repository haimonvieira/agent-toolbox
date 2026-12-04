import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";

const root=fileURLToPath(new URL("../",import.meta.url));
const pkg=JSON.parse(fs.readFileSync(path.join(root,"package.json"),"utf8"));
const expected=JSON.parse(fs.readFileSync(path.join(root,"tests/package-files.json"),"utf8"));
const temp=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),"agent-toolbox-package-")));
const npm=process.env.npm_execpath;
assert.ok(npm&&path.basename(npm)==="npm-cli.js","Run using npm run test:package");
const home=path.join(temp,"home"),work=path.join(temp,"consumer"),out=path.join(temp,"pack"),project=path.join(temp,"projeto com espaço");
for(const d of [home,work,out,project])fs.mkdirSync(d);
const config=path.join(home,"config"),data=path.join(home,"data");
const canary="AT005_PRIVATE_FIXTURE_NOT_FOR_DISTRIBUTION";
fs.mkdirSync(path.join(config,"opencode"),{recursive:true});
const configFile=path.join(config,"opencode","opencode.json");
const original=JSON.stringify({model:"example/user-model",provider:{fixture:{options:{apiKey:canary}}}});
fs.writeFileSync(configFile,original);
const emptyConfig=path.join(temp,"user.npmrc"),globalConfig=path.join(temp,"global.npmrc");fs.writeFileSync(emptyConfig,"");fs.writeFileSync(globalConfig,"");
// Isolate npm config/cache and agent paths; do not inherit credentials,
// auth-bearing npm overrides, agents' config overrides, or NODE_OPTIONS.
const env={};
for(const k of ["PATH","Path","SystemRoot","SYSTEMROOT","WINDIR","COMSPEC","PATHEXT","TEMP","TMP","LANG","LC_ALL","TZ"])if(process.env[k]!==undefined)env[k]=process.env[k];
Object.assign(env,{HOME:home,USERPROFILE:home,APPDATA:path.join(home,"AppData","Roaming"),LOCALAPPDATA:path.join(home,"AppData","Local"),XDG_CONFIG_HOME:config,XDG_DATA_HOME:data,XDG_CACHE_HOME:path.join(home,"cache"),XDG_STATE_HOME:path.join(home,"state"),npm_config_userconfig:emptyConfig,npm_config_globalconfig:globalConfig,npm_config_cache:path.join(temp,"npm-cache"),npm_config_registry:"https://registry.npmjs.org/",npm_config_audit:"false",npm_config_fund:"false",npm_config_ignore_scripts:"true",npm_config_engine_strict:"true",npm_config_fetch_retries:"1",npm_config_fetch_timeout:"30000"});
function run(exe,args,cwd=work){
 const r=spawnSync(exe,args,{cwd,env,encoding:"utf8",timeout:120000,maxBuffer:8*1024*1024,windowsHide:true});
 assert.equal(r.status,0,"Command failed: "+JSON.stringify(args)+"\n"+(r.error?.message||"")+"\n"+r.stderr);
 assert.ok(!((r.stdout||"")+(r.stderr||"")).includes(canary),"Private fixture exposed");
 return r.stdout;
}
const npmRun=(args,cwd)=>run(process.execPath,[npm,...args],cwd);
function fileList(dir,base=dir){
 return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
  const f=path.join(dir,e.name);
  assert.ok(!e.isSymbolicLink(),"Unexpected package symlink: "+e.name);
  if(e.isDirectory())return fileList(f,base);
  assert.ok(e.isFile(),"Unexpected nonregular package file: "+e.name);
  return [path.relative(base,f).split(path.sep).join("/")];
 }).sort();
}
try{
 const report=JSON.parse(npmRun(["pack","--ignore-scripts","--json","--pack-destination",out],root))[0];
 assert.equal(report.name,pkg.name);assert.equal(report.version,pkg.version);
 const files=report.files.map(f=>f.path).sort();
 assert.deepEqual(files,[...expected].sort(),"Unexpected/missing tarball files. Review allowlist explicitly.");
 const artifact=path.join(out,report.filename);
 assert.equal(createHash("sha512").update(fs.readFileSync(artifact)).digest("base64"),report.integrity.replace(/^sha512-/,""));
 console.log("PACK:",report.filename,"|",files.length,"files | SHA-512 verified");

 // Install the actual tarball, never source-tree imports or a global package.
 // npm fetches only its pinned runtime dependency into an isolated cache.
 fs.writeFileSync(path.join(work,"package.json"),JSON.stringify({name:"toolbox-smoke-consumer",version:"1.0.0",private:true}));
 npmRun(["install","--ignore-scripts","--no-audit","--no-fund","--save-exact",artifact]);
 const installed=path.join(work,"node_modules",...pkg.name.split("/"));
 assert.deepEqual(fileList(installed),[...expected].sort(),"Installed files differ from approved archive");
 const lock=JSON.parse(fs.readFileSync(path.join(work,"package-lock.json"),"utf8"));
 const repoLock=JSON.parse(fs.readFileSync(path.join(root,"package-lock.json"),"utf8"));
 for(const [key,v] of Object.entries(repoLock.packages)){
  if(!key)continue;
  assert.equal(lock.packages[key]?.version,v.version,"Dependency version drift");
  assert.equal(lock.packages[key]?.integrity,v.integrity,"Dependency integrity drift");
 }
 for(const f of files){
  const bytes=fs.readFileSync(path.join(installed,...f.split("/")));
  assert.ok(!bytes.includes(Buffer.from(canary)),"Private fixture in package");
 }
 const entry=path.join(installed,pkg.bin["agent-toolbox"]);
 const cli=(...args)=>run(process.execPath,[entry,...args],project);
 assert.equal(cli("--version").trim(),pkg.version);
 assert.match(cli("--help"),/agent-toolbox \[install\|list\|doctor\|locks/);
 assert.equal(npmRun(["exec","--offline","--no","--","agent-toolbox","--version"]).trim(),pkg.version);
 assert.equal(fs.readFileSync(configFile,"utf8"),original);
 const initial=fs.readdirSync(project);
 assert.match(cli("install","--scope","project","--skill","incident-response","--mcp","deepwiki","--dry-run"),/PLAN:/);
 assert.deepEqual(fs.readdirSync(project),initial);
 assert.match(cli("install","--scope","project","--skill","incident-response","--mcp","deepwiki"),/0 failures/);
 const skills=path.join(project,".agents","skills");
 assert.ok(fs.statSync(path.join(skills,"incident-response","SKILL.md")).isFile());
 const local=path.join(project,".opencode","opencode.json");
 assert.equal(JSON.parse(fs.readFileSync(local,"utf8")).mcp.servers.deepwiki.disabled,true);
 assert.match(cli("locks","--scope","project"),/skills: absent/);
 assert.equal(fs.readFileSync(configFile,"utf8"),original);
 assert.ok(!fs.existsSync(path.join(home,".agents")));
 assert.ok(!fs.existsSync(data));
 const legacyFile=path.join(skills,".agent-toolbox-lock.json"),legacyBefore=fs.readFileSync(legacyFile);
 assert.match(cli("migrate-state","--scope","project","--dry-run"),/"intact": 1/);
 assert.ok(!fs.existsSync(data));
 assert.match(cli("migrate-state","--scope","project","--yes"),/"action": "written"/);
 const stateDir=path.join(data,"agent-toolbox","state","v1"),stateFiles=fs.readdirSync(stateDir);
 assert.equal(stateFiles.length,1);assert.match(stateFiles[0],/^[a-f0-9]{64}\.json$/);
 const snapshotFile=path.join(stateDir,stateFiles[0]),snapshot=JSON.parse(fs.readFileSync(snapshotFile,"utf8"));
 assert.equal(snapshot.components[0].id,"skill:incident-response");
 assert.equal(snapshot.components[0].health,"intact");
 assert.equal(snapshot.components[0].ownership,"managed");
 assert.deepEqual(fs.readFileSync(legacyFile),legacyBefore);
 assert.match(cli("migrate-state","--scope","project","--yes"),/"action": "unchanged"/);
 assert.match(cli("uninstall","--scope","project","--skill","incident-response","--yes"),/0 failures/);
 assert.ok(!fs.existsSync(path.join(skills,"incident-response")));
 assert.match(cli("migrate-state","--scope","project","--yes"),/"managed": 0/);
 assert.equal(JSON.parse(fs.readFileSync(snapshotFile,"utf8")).components.length,0);
 assert.equal(fs.readFileSync(configFile,"utf8"),original);
 console.log("SMOKE PASS:",process.platform,process.arch,process.version,"| installed tarball, npm bin, help/version, dry-run, bundled skill, disabled MCP, state migration, removal, global isolation");
}finally{fs.rmSync(temp,{recursive:true,force:true});}
