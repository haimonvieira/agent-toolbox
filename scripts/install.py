#!/usr/bin/env python3
"""Install everything in the toolbox onto this machine with one command.

Reads inventory/local-snapshot.json + config/portable.json (both produced by
scripts/sync_local.py) and brings the current machine up to that state:

  skills   npx skills add <repo> -g -y -a claude-code opencode -s ...   (+ mine/skills)
  plugins  claude / omp marketplaces + plugins, omp npm extensions, opencode plugin list
  mcps     merged into ~/.claude.json, opencode.json, ~/.omp/agent/mcp.json, ~/.agents/mcp.json
  hooks    Claude Code hooks merged into ~/.claude/settings.json

Idempotent: anything already present is skipped, nothing is overwritten or removed.
Every config file is backed up (<file>.bak-<timestamp>) before it is changed.
Secrets are never stored in the repo: ${VAR} placeholders are filled from the
environment, <repo>/.env or ~/.config/agent-toolbox/.env; an MCP whose variables
are missing is skipped and reported.

Usage:
  python3 scripts/install.py                       # everything, every tool found
  python3 scripts/install.py --dry-run             # show what would happen
  python3 scripts/install.py --only skills,mcps    # skills | plugins | mcps | hooks
  python3 scripts/install.py --tool claude-code    # claude-code | opencode | omp
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "scripts"))
import sync_local  # noqa: E402  (current-machine scanner)

HOME = Path.home()
SNAPSHOT = REPO / "inventory" / "local-snapshot.json"
PORTABLE = REPO / "config" / "portable.json"
STAMP = time.strftime("%Y%m%d-%H%M%S")
TOOLS = ("claude-code", "opencode", "omp")
PARTS = ("skills", "plugins", "mcps", "hooks")
VAR = re.compile(r"\$\{([A-Z0-9_]+)\}")

CFG = {
    "claude-code": HOME / ".claude.json",
    "opencode": HOME / ".config" / "opencode" / "opencode.json",
    "omp": HOME / ".omp" / "agent" / "mcp.json",
    "shared": HOME / ".agents" / "mcp.json",
}
CLAUDE_SETTINGS = HOME / ".claude" / "settings.json"


class Run:
    def __init__(self, dry: bool):
        self.dry = dry
        self.done: list[str] = []
        self.skipped: list[str] = []
        self.failed: list[str] = []

    def cmd(self, args: list[str], label: str) -> bool:
        print("  $ " + " ".join(args))
        if self.dry:
            self.done.append(label)
            return True
        try:
            r = subprocess.run(args, stdin=subprocess.DEVNULL)
        except FileNotFoundError:
            self.failed.append(f"{label} (comando não encontrado: {args[0]})")
            return False
        (self.done if r.returncode == 0 else self.failed).append(
            label if r.returncode == 0 else f"{label} (exit {r.returncode})")
        return r.returncode == 0


# ---------- helpers ----------

def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for f in (HOME / ".config" / "agent-toolbox" / ".env", REPO / ".env"):
        if f.is_file():
            for line in f.read_text().splitlines():
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    env[k.strip().removeprefix("export ").strip()] = v.strip().strip("'\"")
    env.update(os.environ)
    return env


def fill(value, env: dict[str, str], missing: set[str]):
    """Replace {{HOME}} and ${VAR} placeholders; collect missing variables."""
    if isinstance(value, str):
        value = value.replace("{{HOME}}", str(HOME))

        def sub(m):
            if m.group(1) in env and env[m.group(1)]:
                return env[m.group(1)]
            missing.add(m.group(1))
            return m.group(0)
        return VAR.sub(sub, value)
    if isinstance(value, list):
        return [fill(v, env, missing) for v in value]
    if isinstance(value, dict):
        return {k: fill(v, env, missing) for k, v in value.items()}
    return value


def read_json(p: Path) -> dict:
    try:
        return json.loads(p.read_text())
    except FileNotFoundError:
        return {}


def write_json(p: Path, data: dict, run: Run) -> None:
    if run.dry:
        print(f"  (dry-run) gravaria {p}")
        return
    p.parent.mkdir(parents=True, exist_ok=True)
    if p.exists():
        shutil.copy2(p, p.with_name(p.name + f".bak-{STAMP}"))
    p.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    print(f"  ✓ {p} atualizado (backup .bak-{STAMP})")


def pkg_name(spec: str) -> str:
    """'@scope/pkg@1.2' -> '@scope/pkg', 'pkg@latest' -> 'pkg'."""
    head, sep, _ = spec[1:].partition("@")
    return (spec[0] + head) if sep else spec


def have(binary: str) -> bool:
    return shutil.which(binary) is not None


# ---------- parts ----------

def install_skills(want: dict, cur: dict, run: Run) -> None:
    print("\n== Skills ==")
    present = {s["name"] for s in cur["shared"]["skills"]}
    by_src: dict[str, list[str]] = {}
    no_src = []
    for s in want["shared"]["skills"]:
        if s["name"] in present:
            continue
        (by_src.setdefault(s["source"], []) if s.get("source") else no_src).append(s["name"])
    if not by_src:
        print("  tudo instalado.")
    if by_src and not have("npx"):
        run.failed.append("skills: npx não encontrado (instale Node.js)")
        by_src = {}
    for src, names in sorted(by_src.items()):
        run.cmd(["npx", "-y", "skills", "add", src, "-g", "-y",
                 "-a", "claude-code", "opencode", "-s", *sorted(names)],
                f"skills {src} ({len(names)})")

    # skills de autoria própria versionadas no repo (mine/skills/<name>/SKILL.md)
    target = HOME / ".agents" / "skills"
    for skill_md in sorted((REPO / "mine").glob("*/SKILL.md")) + sorted((REPO / "mine" / "skills").glob("*/SKILL.md")):
        d = skill_md.parent
        dst = target / d.name
        if dst.exists() or dst.is_symlink():
            continue
        print(f"  link {dst} -> {d}")
        if not run.dry:
            target.mkdir(parents=True, exist_ok=True)
            dst.symlink_to(d)
        run.done.append(f"skill local {d.name}")
    for n in no_src:
        if not (target / n).exists():
            run.skipped.append(f"skill {n}: sem origem pública (instale manualmente)")


def install_plugins(want: dict, cur: dict, port: dict, tools: set[str], run: Run) -> None:
    print("\n== Plugins ==")
    if "claude-code" in tools:
        if not have("claude"):
            run.skipped.append("plugins claude-code: binário 'claude' ausente")
        else:
            have_mk = set(cur["claude-code"].get("marketplaces", {}))
            for name, spec in port.get("claude-code", {}).get("marketplaces", {}).items():
                if name in have_mk:
                    continue
                src = spec.get("source", {})
                ref = src.get("repo") or src.get("url")
                if ref:
                    run.cmd(["claude", "plugin", "marketplace", "add", ref], f"claude marketplace {name}")
            have_pl = set(cur["claude-code"].get("plugins", []))
            for p in want["claude-code"].get("plugins", []):
                if p not in have_pl:
                    run.cmd(["claude", "plugin", "install", p], f"claude plugin {p}")

    if "omp" in tools:
        if not have("omp"):
            run.skipped.append("plugins omp: binário 'omp' ausente")
        else:
            have_mk = set(cur["omp"].get("marketplaces", []))
            for ref in want["omp"].get("marketplaces", []):
                if ref not in have_mk:
                    run.cmd(["omp", "plugin", "marketplace", "add", ref], f"omp marketplace {ref}")
            have_pl = set(cur["omp"].get("plugins", []))
            for p in want["omp"].get("plugins", []):
                if p not in have_pl:
                    run.cmd(["omp", "plugin", "install", p], f"omp plugin {p}")
            have_npm = set(cur["omp"].get("npm_extensions", {}))
            for pkg, ver in want["omp"].get("npm_extensions", {}).items():
                if pkg not in have_npm:
                    run.cmd(["omp", "install", f"{pkg}@{ver}"], f"omp extensão {pkg}")

    if "opencode" in tools:
        cfg_path = CFG["opencode"]
        cfg = read_json(cfg_path)
        changed = False
        for key in ("plugin", "plugins"):
            wanted = port.get("opencode", {}).get(key, [])
            lst = cfg.setdefault(key, []) if wanted else cfg.get(key, [])
            have_names = {pkg_name(x) for x in lst}
            for p in wanted:
                if pkg_name(p) not in have_names:
                    lst.append(p)
                    changed = True
                    run.done.append(f"opencode plugin {p}")
        if changed:
            write_json(cfg_path, cfg, run)
        else:
            print("  opencode: plugins já configurados.")


def install_mcps(port: dict, tools: set[str], env: dict, run: Run) -> None:
    print("\n== MCPs ==")
    targets = [t for t in TOOLS if t in tools] + ["shared"]
    for tool in targets:
        servers = port.get("mcps", {}).get(tool, {})
        if not servers:
            continue
        path = CFG[tool]
        cfg = read_json(path)
        existing: set[str] = set()
        if tool == "opencode":
            # OpenCode 2.x lê mcp.servers; 1.x lê mcp.<nome>. Respeita o formato que já existe.
            mcp = cfg.setdefault("mcp", {})
            existing = {k for k in mcp if k != "servers"}
            bucket = mcp.setdefault("servers", {}) if "servers" in mcp or not existing else mcp
        else:
            bucket = cfg.setdefault("mcpServers", {})
        existing |= set(bucket)
        added = 0
        for name, spec in servers.items():
            if name in existing:
                continue
            missing: set[str] = set()
            spec = fill(spec, env, missing)
            if missing:
                run.skipped.append(f"MCP {name} ({tool}): defina {', '.join(sorted(missing))}")
                continue
            bucket[name] = spec
            added += 1
            run.done.append(f"MCP {name} ({tool})")
        if added:
            write_json(path, cfg, run)
        else:
            print(f"  {tool}: nada novo.")


def install_hooks(port: dict, env: dict, run: Run) -> None:
    print("\n== Hooks (Claude Code) ==")
    want = port.get("claude-code", {}).get("hooks", {})
    if not want:
        print("  nenhum hook exportado.")
        return
    cfg = read_json(CLAUDE_SETTINGS)
    hooks = cfg.setdefault("hooks", {})
    added = 0
    for event, groups in want.items():
        cur = hooks.setdefault(event, [])
        seen = {json.dumps(g, sort_keys=True) for g in cur}
        for g in groups:
            g = fill(g, env, set())
            if json.dumps(g, sort_keys=True) not in seen:
                cur.append(g)
                added += 1
    if added:
        run.done.append(f"{added} grupos de hooks")
        write_json(CLAUDE_SETTINGS, cfg, run)
    else:
        print("  hooks já presentes.")


# ---------- main ----------

def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", default=",".join(PARTS), help="skills,plugins,mcps,hooks")
    ap.add_argument("--tool", default=",".join(TOOLS), help="claude-code,opencode,omp")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()

    parts = {p.strip() for p in a.only.split(",") if p.strip()}
    tools = {t.strip() for t in a.tool.split(",") if t.strip()}
    bad = (parts - set(PARTS)) | (tools - set(TOOLS))
    if bad:
        ap.error(f"valor inválido: {', '.join(sorted(bad))}")

    want = json.loads(SNAPSHOT.read_text())
    port = json.loads(PORTABLE.read_text())
    cur = sync_local.snapshot()
    env = load_env()
    run = Run(a.dry_run)

    print(f"agent-toolbox install  ({'dry-run' if a.dry_run else 'aplicando'})  partes={sorted(parts)} ferramentas={sorted(tools)}")
    if "skills" in parts:
        install_skills(want, cur, run)
    if "plugins" in parts:
        install_plugins(want, cur, port, tools, run)
    if "mcps" in parts:
        install_mcps(port, tools, env, run)
    if "hooks" in parts and "claude-code" in tools:
        install_hooks(port, env, run)

    print(f"\nResumo: {len(run.done)} ok, {len(run.skipped)} pulados, {len(run.failed)} falharam")
    for s in run.skipped:
        print("  - pulado:", s)
    for f in run.failed:
        print("  ✗", f)
    if run.skipped and any("defina" in s for s in run.skipped):
        print("\nColoque as variáveis em ~/.config/agent-toolbox/.env e rode de novo.")
    return 1 if run.failed else 0


if __name__ == "__main__":
    sys.exit(main())
