#!/usr/bin/env node
// npx github:haimonvieira/agent-toolbox [install] [--dry-run] [--only ...] [--tool ...]
// npx github:haimonvieira/agent-toolbox sync   -> atualiza o snapshot a partir desta máquina
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let args = process.argv.slice(2);
let script = "install.py";
if (args[0] === "sync") { script = "sync_local.py"; args = args.slice(1); }
else if (args[0] === "install") { args = args.slice(1); }
if (args.includes("-h") && script === "install.py" && args.length === 1) {
  console.log("Uso: agent-toolbox [install|sync] [--dry-run] [--only skills,plugins,mcps,hooks] [--tool claude-code,opencode,omp]");
}

const py = process.platform === "win32" ? "python" : "python3";
const r = spawnSync(py, [join(root, "scripts", script), ...args], { stdio: "inherit" });
if (r.error) { console.error(`Não consegui rodar ${py}: ${r.error.message}`); process.exit(1); }
process.exit(r.status ?? 1);
