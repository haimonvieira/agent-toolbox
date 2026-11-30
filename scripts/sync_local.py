#!/usr/bin/env python3
"""Snapshot local AI-agent tooling (skills, MCPs, plugins, hooks) without secrets.

Scans ~/.agents, ~/.claude, ~/.config/opencode and ~/.omp and writes
inventory/local-snapshot.json plus a diff against the curated inventory/*.yaml.

Only names, commands, package specs and paths are recorded. Environment
variable VALUES, headers, tokens and URLs query strings are never written.

Usage:
    python3 scripts/sync_local.py            # write inventory/local-snapshot.json
    python3 scripts/sync_local.py --check    # exit 1 if snapshot is stale
    python3 scripts/sync_local.py --diff     # print items missing from curated inventory
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path

HOME = Path(os.environ.get("AGENT_HOME", Path.home()))
REPO = Path(__file__).resolve().parent.parent
OUT = REPO / "inventory" / "local-snapshot.json"


def tilde(p: Path | str) -> str:
    s = str(p)
    h = str(HOME)
    return "~" + s[len(h):] if s.startswith(h) else s


def load_json(p: Path):
    try:
        return json.loads(p.read_text())
    except (OSError, ValueError):
        return None


def strip_query(s: str) -> str:
    return re.sub(r"\?.*$", "", s)


def scrub_cmd(s: str) -> str:
    s = tilde(s).replace(str(HOME), "~")
    # drop anything that looks like an inline secret
    return re.sub(r"(?i)(token|key|secret|password)=\S+", r"\1=<redacted>", s)


# ---------- skills ----------

def list_skills(root: Path) -> list[str]:
    if not root.is_dir():
        return []
    out = []
    for e in sorted(root.iterdir()):
        if e.name.startswith(".") or e.suffix == ".zip":
            continue
        if (e / "SKILL.md").exists() or (e.is_symlink() and e.resolve().is_dir()):
            out.append(e.name)
    return out


def skill_sources() -> dict:
    lock = load_json(HOME / ".agents" / ".skill-lock.json") or {}
    skills = lock.get("skills", lock) if isinstance(lock, dict) else {}
    src = {}
    if isinstance(skills, dict):
        for name, meta in skills.items():
            if isinstance(meta, dict):
                s = meta.get("source") or meta.get("sourceUrl") or meta.get("repo")
                if s:
                    src[name] = strip_query(str(s))
    return src


# ---------- MCPs ----------

def mcp_entry(name: str, cfg: dict) -> dict:
    e = {"name": name}
    if not isinstance(cfg, dict):
        return e
    cmd = cfg.get("command")
    if isinstance(cmd, list):
        e["command"] = scrub_cmd(" ".join(map(str, cmd)))
    elif cmd:
        args = " ".join(map(str, cfg.get("args", []) or []))
        e["command"] = scrub_cmd(f"{cmd} {args}".strip())
    url = cfg.get("url") or cfg.get("serverUrl")
    if url:
        e["url"] = strip_query(str(url))
    t = cfg.get("type") or ("http" if url else "stdio")
    e["transport"] = t
    env = cfg.get("env") or cfg.get("environment") or {}
    if isinstance(env, dict) and env:
        e["env_keys"] = sorted(env)
    if cfg.get("enabled") is False or cfg.get("disabled") is True:
        e["enabled"] = False
    return e


def mcps_from(d, *path) -> list[dict]:
    for k in path:
        if not isinstance(d, dict):
            return []
        d = d.get(k)
    if not isinstance(d, dict):
        return []
    return [mcp_entry(n, c) for n, c in sorted(d.items())]


# ---------- hooks ----------

def claude_hooks(settings: dict) -> list[dict]:
    out = []
    for ev, arr in (settings.get("hooks") or {}).items():
        for h in arr or []:
            for c in h.get("hooks", []):
                out.append({
                    "event": ev,
                    "matcher": h.get("matcher", ""),
                    "command": scrub_cmd(str(c.get("command", "")))[:200],
                })
    return out


def files(dirp: Path, pattern="*") -> list[str]:
    return sorted(p.name for p in dirp.glob(pattern)) if dirp.is_dir() else []


# ---------- harnesses ----------

def snapshot() -> dict:
    src = skill_sources()
    agents_skills = list_skills(HOME / ".agents" / "skills")

    cs = load_json(HOME / ".claude" / "settings.json") or {}
    cj = load_json(HOME / ".claude.json") or {}
    cp = load_json(HOME / ".claude" / "plugins" / "installed_plugins.json") or {}
    claude = {
        "config": ["~/.claude/settings.json", "~/.claude.json"],
        "skills": list_skills(HOME / ".claude" / "skills"),
        "mcps": mcps_from(cj, "mcpServers"),
        "plugins": sorted((cp.get("plugins") or {}).keys()),
        "enabled_plugins": sorted(k for k, v in (cs.get("enabledPlugins") or {}).items() if v),
        "marketplaces": {k: (v.get("source") or {}).get("repo") or strip_query(str((v.get("source") or {}).get("url", "")))
                         for k, v in (cs.get("extraKnownMarketplaces") or {}).items()},
        "hooks": claude_hooks(cs),
        "commands": files(HOME / ".claude" / "commands", "*.md"),
        "agents": files(HOME / ".claude" / "agents", "*.md"),
    }

    oc_dir = HOME / ".config" / "opencode"
    oc = load_json(oc_dir / "opencode.json") or {}
    oc_mcp = oc.get("mcp") or {}
    oc_mcps = mcps_from(oc_mcp, "servers") or [m for m in mcps_from(oc, "mcp") if m["name"] != "servers"]
    opencode = {
        "config": ["~/.config/opencode/opencode.json"],
        "skills": list_skills(oc_dir / "skills"),
        "skill_paths": [tilde(p) for p in (oc.get("skills") or []) if isinstance(p, str)],
        "mcps": oc_mcps,
        "plugins": sorted(set(map(str, (oc.get("plugin") or []) + (oc.get("plugins") or [])))),
        "local_plugins": files(oc_dir / "plugins"),
        "commands": files(oc_dir / "commands", "*.md"),
    }

    omp_dir = HOME / ".omp"
    om = load_json(omp_dir / "agent" / "mcp.json") or {}
    oi = load_json(omp_dir / "plugins" / "installed_plugins.json") or {}
    opkg = load_json(omp_dir / "plugins" / "package.json") or {}
    omk = load_json(omp_dir / "marketplaces.json") or {}
    omp = {
        "config": ["~/.omp/agent/config.yml", "~/.omp/agent/mcp.json"],
        "managed_skills": files(omp_dir / "agent" / "managed-skills"),
        "mcps": mcps_from(om, "mcpServers") or mcps_from({"x": om}, "x"),
        "plugins": sorted((oi.get("plugins") or oi or {}).keys()) if isinstance(oi, dict) else [],
        "npm_extensions": opkg.get("dependencies") or {},
        "extensions": files(omp_dir / "agent" / "extensions"),
        "marketplaces": [m.get("sourceUri") for m in omk.get("marketplaces", [])],
    }

    shared = {
        "path": "~/.agents",
        "skills": [{"name": n, **({"source": src[n]} if n in src else {})} for n in agents_skills],
        "mcps": mcps_from(load_json(HOME / ".agents" / "mcp.json") or {}, "mcpServers"),
    }

    return {
        "schema": "agent-toolbox/local-snapshot@1",
        "note": "Generated by scripts/sync_local.py. No secret values are stored.",
        "shared": shared,
        "claude-code": claude,
        "opencode": opencode,
        "omp": omp,
        "counts": {
            "shared_skills": len(agents_skills),
            "claude_skills": len(claude["skills"]),
            "opencode_skills": len(opencode["skills"]),
            "omp_managed_skills": len(omp["managed_skills"]),
            "mcps_unique": len({m["name"] for h in (claude, opencode, omp, shared) for m in h["mcps"]}),
            "plugins_unique": len(set(claude["plugins"]) | set(opencode["plugins"]) | set(omp["plugins"])),
            "claude_hooks": len(claude["hooks"]),
        },
    }


# ---------- portable (installable) export ----------

PORTABLE = REPO / "config" / "portable.json"
SECRETISH = re.compile(r"(?i)(token|key|secret|password|auth|bearer|cookie|session)")


def _envname(*parts: str) -> str:
    return re.sub(r"[^A-Z0-9]+", "_", "_".join(parts).upper()).strip("_")


def portable_value(v, server: str, field: str):
    """Make a config value portable: HOME -> {{HOME}}, secrets -> ${VAR}."""
    if isinstance(v, dict):
        out = {}
        for k, x in v.items():
            if field in ("env", "environment") and isinstance(x, str):
                out[k] = x if x.startswith("${") or x.startswith("{env:") else "${%s}" % k
            elif field == "headers" and isinstance(x, str):
                out[k] = "${%s}" % _envname(server, k)
            else:
                out[k] = portable_value(x, server, k if field == "" else field)
        return out
    if isinstance(v, list):
        out, hide_next = [], False
        for x in v:
            if hide_next and isinstance(x, str):
                out.append("${%s}" % _envname(server, "arg"))
                hide_next = False
                continue
            hide_next = isinstance(x, str) and x.startswith("--") and bool(SECRETISH.search(x)) and "=" not in x
            out.append(portable_value(x, server, field))
        return out
    if isinstance(v, str):
        s = v.replace(str(HOME), "{{HOME}}")
        if field in ("url", "serverUrl"):
            s = strip_query(s)
        return re.sub(r"(?i)((?:token|key|secret|password)=)[^\s&\"']+", r"\1${%s}" % _envname(server, "secret"), s)
    return v


def portable_mcps(d: dict) -> dict:
    return {n: portable_value(c, n, "") for n, c in sorted((d or {}).items())
            if isinstance(c, dict) and n != "servers"}


def portable() -> dict:
    cs = load_json(HOME / ".claude" / "settings.json") or {}
    cj = load_json(HOME / ".claude.json") or {}
    oc = load_json(HOME / ".config" / "opencode" / "opencode.json") or {}
    om = load_json(HOME / ".omp" / "agent" / "mcp.json") or {}
    oc_mcp = oc.get("mcp") or {}
    if isinstance(oc_mcp.get("servers"), dict) and oc_mcp["servers"]:
        oc_mcp = {**oc_mcp["servers"], **{k: v for k, v in oc_mcp.items() if k != "servers"}}
    return {
        "schema": "agent-toolbox/portable@1",
        "note": "Generated by scripts/sync_local.py. {{HOME}} = home dir; ${VAR} = read from env/.env at install time.",
        "mcps": {
            "shared": portable_mcps((load_json(HOME / ".agents" / "mcp.json") or {}).get("mcpServers")),
            "claude-code": portable_mcps(cj.get("mcpServers")),
            "opencode": portable_mcps(oc_mcp),
            "omp": portable_mcps(om.get("mcpServers")),
        },
        "claude-code": {
            "hooks": portable_value(cs.get("hooks") or {}, "hooks", "hooks"),
            "marketplaces": {k: portable_value(v, k, "") for k, v in (cs.get("extraKnownMarketplaces") or {}).items()},
        },
        "opencode": {
            "plugin": [str(p) for p in (oc.get("plugin") or [])],
            "plugins": [str(p) for p in (oc.get("plugins") or [])],
            "skills": [portable_value(p, "skills", "") for p in (oc.get("skills") or []) if isinstance(p, str)],
        },
    }


def curated_names(fname: str) -> set[str]:
    p = REPO / "inventory" / fname
    if not p.exists():
        return set()
    names = re.findall(r"^- name: (.+?)\s*$", p.read_text(), re.M)
    return {n.strip("'\"") for n in names}


def diff(snap: dict) -> dict:
    sk = curated_names("skills.yaml")
    mc = curated_names("mcps.yaml")
    pl = curated_names("plugins.yaml")
    all_skills = {s["name"] for s in snap["shared"]["skills"]} | set(snap["claude-code"]["skills"]) | set(snap["opencode"]["skills"])
    all_mcps = {m["name"] for h in ("claude-code", "opencode", "omp", "shared") for m in snap[h]["mcps"]}
    all_plugins = set(snap["claude-code"]["plugins"]) | set(snap["opencode"]["plugins"]) | set(snap["omp"]["plugins"])
    base = lambda s: re.split(r"[@:/]", s.lstrip("@"))[0] if not s.startswith("@") else s.split("/")[-1].split("@")[0]
    return {
        "skills_not_in_inventory": sorted(all_skills - sk),
        "mcps_not_in_inventory": sorted(all_mcps - mc),
        "plugins_not_in_inventory": sorted(p for p in all_plugins if base(p) not in pl and p not in pl),
    }


DOC = REPO / "docs" / "commands.md"


def _mcp_cmds(m: dict) -> tuple[str, str, str]:
    n = m["name"]
    if m.get("url"):
        cc = f"claude mcp add --scope user --transport http {json.dumps(n)} {m['url']}"
        oc = json.dumps({n: {"type": "remote", "url": m["url"]}})
        om = json.dumps({n: {"type": "http", "url": m["url"]}})
    else:
        parts = (m.get("command") or "").split()
        cmd, args = (parts[0] if parts else ""), parts[1:]
        env = "".join(f" -e {k}=${k}" for k in m.get("env_keys", []))
        cc = f"claude mcp add --scope user{env} {json.dumps(n)} -- {' '.join(parts)}"
        oc = json.dumps({n: {"type": "local", "command": parts}})
        om = json.dumps({n: {"command": cmd, "args": args}})
    return cc, oc, om


def render_commands(snap: dict) -> str:
    L = ["# Comandos por harness", "",
         "> Gerado por `python3 scripts/sync_local.py`. Não edite à mão: rode o script de novo.",
         "> Variáveis de ambiente aparecem só pelo nome (`$NOME`); defina-as no seu shell ou em `.env`.", "",
         "## Atualizar o inventário a partir da máquina", "",
         "```bash",
         "python3 scripts/sync_local.py          # grava inventory/local-snapshot.json e este arquivo",
         "python3 scripts/sync_local.py --diff   # itens locais que faltam em inventory/*.yaml",
         "python3 scripts/sync_local.py --check  # falha se o snapshot estiver desatualizado",
         "bash scripts/verify.sh                 # valida o repositório",
         "```", "",
         "## Skills (compartilhadas em `~/.agents/skills`)", "",
         "Instaladas com o CLI `skills`, que cria links para Claude Code e OpenCode:", "",
         "```bash",
         "npx skills add <owner/repo>           # instalar",
         "npx skills update                     # atualizar todas (usa ~/.agents/.skill-lock.json)",
         "npx skills list                       # listar",
         "```", "",
         "| Harness | Onde lê skills | Recarregar |",
         "|---|---|---|",
         "| Claude Code | `~/.claude/skills/` (links para `~/.agents/skills`) + plugins | reiniciar sessão |",
         "| OpenCode | `~/.config/opencode/skills/`, `~/.agents/skills`, `skills` em `opencode.json` | reiniciar `opencode` |",
         "| omp | `~/.omp/agent/managed-skills/` + plugins | `omp skill --help` / reiniciar |", ""]
    srcs = sorted({s["source"] for s in snap["shared"]["skills"] if s.get("source")})
    if srcs:
        L += ["<details><summary>Reinstalar todas as fontes de skills (" + str(len(srcs)) + ")</summary>", "", "```bash"]
        L += [f"npx skills add {s}" for s in srcs]
        L += ["```", "", "</details>", ""]

    L += ["## Plugins", "", "### Claude Code", "", "```bash"]
    for k, r in sorted(snap["claude-code"]["marketplaces"].items()):
        if r:
            L.append(f"claude plugin marketplace add {r}   # {k}")
    L += [f"claude plugin install {p}" for p in snap["claude-code"]["plugins"]]
    L += ["claude plugin update --all 2>/dev/null || claude plugin list", "```", "",
          "### OpenCode", "", "Lista `plugin` em `~/.config/opencode/opencode.json` (o OpenCode instala ao iniciar):", "",
          "```json", json.dumps({"plugin": snap["opencode"]["plugins"]}, indent=2, ensure_ascii=False), "```", ""]
    if snap["opencode"]["local_plugins"]:
        L += ["Plugins locais em `~/.config/opencode/plugins/`: " + ", ".join(f"`{x}`" for x in snap["opencode"]["local_plugins"]), ""]
    L += ["### omp", "", "```bash"]
    L += [f"omp plugin marketplace add {m}" for m in snap["omp"]["marketplaces"] if m]
    L += [f"omp plugin install {p}" for p in snap["omp"]["plugins"]]
    L += [f"omp install {k}@{v.lstrip('^~')}" for k, v in sorted(snap["omp"]["npm_extensions"].items())]
    L += ["omp plugin list", "```", ""]
    if snap["omp"]["extensions"]:
        L += ["Extensões locais em `~/.omp/agent/extensions/`: " + ", ".join(f"`{x}`" for x in snap["omp"]["extensions"]), ""]

    L += ["## MCPs", "",
          "Claude Code usa `claude mcp add`. OpenCode: bloco em `mcp` do `opencode.json`. omp: bloco em `mcpServers` de `~/.omp/agent/mcp.json`.",
          "Para gerar o bloco do catálogo curado: `python3 scripts/emit_config.py --tool claude-code|opencode|omp`.", ""]
    seen: dict[str, dict] = {}
    where: dict[str, list[str]] = {}
    for h in ("shared", "claude-code", "opencode", "omp"):
        for m in snap[h]["mcps"]:
            seen.setdefault(m["name"], m)
            where.setdefault(m["name"], []).append(h)
    for n in sorted(seen, key=str.lower):
        m = seen[n]
        cc, oc, om = _mcp_cmds(m)
        L += [f"### {n}", "", f"Configurado em: {', '.join(where[n])}" + (f" · env: {', '.join('`'+k+'`' for k in m['env_keys'])}" if m.get("env_keys") else ""), "",
              "```bash", f"# Claude Code\n{cc}", "```", "", "```jsonc", f"// OpenCode → opencode.json \"mcp\"\n{oc}", f"// omp → ~/.omp/agent/mcp.json \"mcpServers\"\n{om}", "```", ""]

    L += ["## Hooks (Claude Code)", "", "Definidos em `~/.claude/settings.json` → `hooks`. Ver também [hooks.md](hooks.md).", "",
          "| Evento | Matcher | Comando |", "|---|---|---|"]
    for h in snap["claude-code"]["hooks"]:
        c = h["command"].replace("|", "\\|")
        mt = (h["matcher"] or "*").replace("|", "\\|")
        L.append(f"| {h['event']} | `{mt}` | `{c[:90]}` |")
    L += ["", "OpenCode e omp usam plugins/extensões no lugar de hooks (ver seções acima).", ""]
    return "\n".join(L)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true", help="fail if the snapshot on disk is stale")
    ap.add_argument("--diff", action="store_true", help="print items missing from curated inventory")
    a = ap.parse_args()
    snap = snapshot()
    snap["inventory_gaps"] = diff(snap)
    text = json.dumps(snap, indent=2, ensure_ascii=False) + "\n"
    doc = render_commands(snap)
    port = json.dumps(portable(), indent=2, ensure_ascii=False) + "\n"
    if a.check:
        stale = (not OUT.exists() or OUT.read_text() != text or not DOC.exists() or DOC.read_text() != doc
                 or not PORTABLE.exists() or PORTABLE.read_text() != port)
        if stale:
            print("local-snapshot.json is stale: run python3 scripts/sync_local.py", file=sys.stderr)
            return 1
        print("local-snapshot.json is up to date")
        return 0
    if a.diff:
        print(json.dumps(snap["inventory_gaps"], indent=2))
        return 0
    OUT.write_text(text)
    DOC.write_text(doc)
    PORTABLE.write_text(port)
    print(f"wrote {tilde(OUT) if str(OUT).startswith(str(HOME)) else OUT.relative_to(REPO)}")
    print(json.dumps(snap["counts"]))
    g = snap["inventory_gaps"]
    print("gaps:", {k: len(v) for k, v in g.items()})
    return 0


if __name__ == "__main__":
    sys.exit(main())
