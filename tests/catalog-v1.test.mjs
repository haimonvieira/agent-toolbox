import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {loadCatalog,validateCatalog,projectLegacy} from "../lib/core/catalog.mjs";
const canonical=loadCatalog();
const copy=()=>structuredClone(canonical);
const item=(doc,id)=>doc.components.find(c=>c.id===id);
const reject=(change,pattern)=>{const doc=copy();change(doc);assert.throws(()=>validateCatalog(doc),pattern);};
test("canonical migration preserves every V2 definition, manual status and profile",()=>{
 const {catalog,profiles}=projectLegacy(canonical);
 const counts={skills:147,mcps:37,plugins:10,hooks:4,tools:8};
 for(const [key,rows] of Object.entries(catalog)){
  assert.equal(rows.length,counts[key]);
  assert.deepEqual(rows,JSON.parse(fs.readFileSync(path.join("catalogs/opencode-v2",key+".json"),"utf8")));
 }
 assert.deepEqual(profiles,JSON.parse(fs.readFileSync("catalogs/opencode-v2/profiles.json","utf8")));
 assert.equal(catalog.skills.filter(x=>x.status==="manual").length,14);
 assert.equal(catalog.mcps.filter(x=>x.status==="manual").length,8);
 assert.equal(catalog.hooks.filter(x=>x.status==="review").length,3);
});
test("IDs are stable, category-qualified and distinct across kinds",()=>{
 for(const id of ["skill:graphify","mcp:graphify","hook:graphify","tool:graphify","plugin:graphify.opencode"])assert.ok(item(canonical,id));
 reject(d=>d.components.push(structuredClone(d.components[0])),/duplicate/);
 reject(d=>item(d,"skill:graphify").id="mcp:graphify",/noncanonical/);
 reject(d=>item(d,"hook:graphify").runtimeId="graphify.opencode",/duplicate native/);
});
test("unknown schema version, fields and nested dangerous keys fail closed",()=>{
 reject(d=>d.schemaVersion=2,/schema invalid/);
 reject(d=>item(d,"skill:graphify").command=["sh","-c","whoami"],/schema invalid/);
 reject(d=>item(d,"mcp:deepwiki").install.config.command=["sh"],/schema invalid/);
 reject(d=>Object.defineProperty(item(d,"skill:graphify"),"__proto__",{value:{},enumerable:true}),/Forbidden/);
});
test("exact Git, npm, PyPI and release pins are mandatory",()=>{
 reject(d=>item(d,"skill:skill-creator").source.commit="main",/schema invalid/);
 reject(d=>item(d,"plugin:vercel-plugin").source.commit="abcdef0",/schema invalid/);
 reject(d=>item(d,"plugin:ponytail").source.version="latest",/schema invalid/);
 reject(d=>item(d,"plugin:ponytail").source.version="^5.3.3",/schema invalid/);
 reject(d=>item(d,"tool:graphify").source.version=">=0.9.126",/schema invalid/);
 reject(d=>item(d,"tool:rtk").source.assets["linux-x64"].sha256="no-checksum",/schema invalid/);
 reject(d=>item(d,"tool:rtk").source.url="https://example.org/releases/tag/v1.3.0",/unsupported release/);
});
test("source, category and install strategy must agree",()=>{
 reject(d=>item(d,"skill:skill-creator").install.strategy="npm-plugin",/incompatible/);
 reject(d=>delete item(d,"skill:skill-creator").source.path,/invalid Git source path/);
 reject(d=>item(d,"mcp:browse").install.bin="another-bin",/binary name mismatch/);
 reject(d=>item(d,"hook:rtk").source.tool="tool:node",/unsupported hook/);
});
test("skill source paths cannot traverse, escape or redirect bundled roots",()=>{
 reject(d=>item(d,"skill:skill-creator").source.path="../private/SKILL.md",/unsafe skill path/);
 reject(d=>item(d,"skill:skill-creator").source.path="/absolute/SKILL.md",/schema invalid/);
 reject(d=>item(d,"skill:skill-creator").source.path="C:\\private\\SKILL.md",/schema invalid/);
 reject(d=>item(d,"skill:incident-response").source.path="mine/other/SKILL.md",/outside approved/);
});
test("MCP config must remain disabled and cannot contain literal secrets or unsafe URLs",()=>{
 const fixtureValue=randomUUID();
 reject(d=>item(d,"mcp:render").install.config.headers.Authorization=fixtureValue,/schema invalid/);
 reject(d=>item(d,"mcp:render").auth.environment=[],/placeholder metadata mismatch/);
 reject(d=>item(d,"mcp:render").install.config.disabled=false,/schema invalid/);
 reject(d=>item(d,"mcp:deepwiki").install.config.url="https://example.org/mcp",/mismatch/);
 reject(d=>{const c=item(d,"mcp:deepwiki");c.source.url=c.install.config.url="http://example.org/mcp";},/unsafe source URL/);
 reject(d=>{const u=new URL("https://example.org/mcp");u.searchParams.set("token",fixtureValue);item(d,"mcp:deepwiki").source.url=u.href;},/schema invalid/);
 assert.throws(()=>{const d=copy();item(d,"mcp:render").install.config.headers.Authorization=fixtureValue;validateCatalog(d);},e=>!e.message.includes(fixtureValue));
});
test("references must exist; self references, cycles and conflicts fail",()=>{
 reject(d=>item(d,"tool:node").dependencies.required.push("tool:absent"),/invalid component reference/);
 reject(d=>item(d,"tool:node").dependencies.required.push("tool:node"),/invalid component reference/);
 reject(d=>item(d,"tool:node").dependencies.required.push("tool:opencode"),/dependency cycle/);
 reject(d=>item(d,"tool:node").dependencies.optional.push("tool:opencode"),/dependency cycle/);
 reject(d=>item(d,"tool:opencode").dependencies.optional.push("tool:node"),/both required and optional/);
 reject(d=>item(d,"tool:opencode").conflicts.push("tool:node"),/also marked as conflict/);
 reject(d=>item(d,"mcp:browse").overlaps.push("tool:absent"),/invalid component reference/);
 reject(d=>item(d,"hook:rtk").dependencies.required=[],/generator dependency missing/);
});
test("profile references and evidence metadata are validated",()=>{
 reject(d=>d.profiles.minimal.skills.push("not-present"),/unknown skill/);
 reject(d=>d.profiles.minimal.categories.push("arbitrary"),/schema invalid/);
 reject(d=>delete d.profiles.full,/profiles missing/);
 reject(d=>item(d,"plugin:ponytail").license.expression="MIT",/invalid license/);
 reject(d=>item(d,"mcp:deepwiki").evidence.level="verified-runtime",/schema invalid/);
});
