#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
if(Number(process.versions.node.split(".")[0])<22){console.error("Agent Toolbox requires Node.js 22 or newer. Use a supported LTS release.");process.exit(1);}
const args=process.argv.slice(2);
if(args[0]==="sync"||args[0]==="legacy"){
 const script=fileURLToPath(new URL("../scripts/"+(args.shift()==="sync"?"sync_local.py":"install.py"),import.meta.url));
 if(!existsSync(script)){console.error("Legacy/sync commands require the repository checkout, not the npm distribution.");process.exit(1);}
 const result=spawnSync(process.platform==="win32"?"python":"python3",[script,...args],{stdio:"inherit"});process.exit(result.status??1);
}else await import("../lib/opencode-v2.mjs");
