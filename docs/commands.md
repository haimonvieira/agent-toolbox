# Comandos por harness

> Gerado por `python3 scripts/sync_local.py`. Não edite à mão: rode o script de novo.
> Variáveis de ambiente aparecem só pelo nome (`$NOME`); defina-as no seu shell ou em `.env`.

## Atualizar o inventário a partir da máquina

```bash
python3 scripts/sync_local.py          # grava inventory/local-snapshot.json e este arquivo
python3 scripts/sync_local.py --diff   # itens locais que faltam em inventory/*.yaml
python3 scripts/sync_local.py --check  # falha se o snapshot estiver desatualizado
bash scripts/verify.sh                 # valida o repositório
```

## Skills (compartilhadas em `~/.agents/skills`)

Instaladas com o CLI `skills`, que cria links para Claude Code e OpenCode:

```bash
npx skills add <owner/repo>           # instalar
npx skills update                     # atualizar todas (usa ~/.agents/.skill-lock.json)
npx skills list                       # listar
```

| Harness | Onde lê skills | Recarregar |
|---|---|---|
| Claude Code | `~/.claude/skills/` (links para `~/.agents/skills`) + plugins | reiniciar sessão |
| OpenCode | `~/.config/opencode/skills/`, `~/.agents/skills`, `skills` em `opencode.json` | reiniciar `opencode` |
| omp | `~/.omp/agent/managed-skills/` + plugins | `omp skill --help` / reiniciar |

<details><summary>Reinstalar todas as fontes de skills (39)</summary>

```bash
npx skills add DietrichGebert/ponytail
npx skills add INSANE0777/awwwards-skills
npx skills add Jeffallan/claude-skills
npx skills add Leonxlnx/taste-skill
npx skills add Nutlope/hallmark
npx skills add addyosmani/agent-skills
npx skills add anthropics/knowledge-work-plugins
npx skills add autonnel/autonnel-skills
npx skills add better-auth/skills
npx skills add browseros-ai/browseros
npx skills add cloudflare/skills
npx skills add coderabbitai/skills
npx skills add coreyhaines31/marketingskills
npx skills add cq27-dev/rag-rat
npx skills add eabait/codebase-onboarding-skill
npx skills add figma/mcp-server-guide
npx skills add garrettw/php-arch-skills
npx skills add getsentry/skills
npx skills add heygen-com/hyperframes
npx skills add jalaalrd/anti-ai-slop-writing
npx skills add markthebault/code-wiki
npx skills add mattpocock/skills
npx skills add mcollina/skills
npx skills add mindrally/skills
npx skills add netresearch/php-modernization-skill
npx skills add netresearch/security-audit-skill
npx skills add nextlevelbuilder/ui-ux-pro-max-skill
npx skills add obra/superpowers
npx skills add openai/skills
npx skills add othmanadi/planning-with-files
npx skills add planetscale/database-skills
npx skills add remotion-dev/skills
npx skills add stablyai/orca
npx skills add superagent-ai/skills
npx skills add teng-lin/notebooklm-py
npx skills add typesafe-ai/skills
npx skills add vercel-labs/agent-skills
npx skills add vercel-labs/skills
npx skills add wshobson/agents
```

</details>

## Plugins

### Claude Code

```bash
claude plugin marketplace add anthropics/skills   # anthropic-agent-skills
claude plugin marketplace add cloudflare/skills   # cloudflare
claude plugin marketplace add https://github.com/affaan-m/ECC.git   # ecc
claude plugin marketplace add DietrichGebert/ponytail   # ponytail
claude plugin install ecc@ecc
claude plugin install mattpocock-skills@claude-plugins-official
claude plugin install ponytail@ponytail
claude plugin install render@anthropic-plugin-directory
claude plugin update --all 2>/dev/null || claude plugin list
```

### OpenCode

Lista `plugin` em `~/.config/opencode/opencode.json` (o OpenCode instala ao iniciar):

```json
{
  "plugin": [
    "@dietrichgebert/ponytail",
    "@tarquinen/opencode-dcp@latest",
    "context-mode",
    "ecc-universal",
    "envsitter-guard@0.1.0",
    "github:vercel/vercel-plugin",
    "oh-my-opencode-slim",
    "opencode-mem@2.34.0",
    "opencode-mobile-notifications",
    "opencode-mobile@latest",
    "opencode-todolist"
  ]
}
```

Plugins locais em `~/.config/opencode/plugins/`: `better-design.js`, `lgpd-code-review.js`, `rtk.ts`

### omp

```bash
omp plugin marketplace add obra/superpowers-marketplace
omp plugin marketplace add nextlevelbuilder/ui-ux-pro-max-skill
omp plugin marketplace add DietrichGebert/ponytail
omp plugin marketplace add anthropics/claude-plugins-official
omp plugin marketplace add teimurjan/lethe
omp plugin marketplace add wolfiesch/omp-best-of
omp plugin install 42crunch-api-security-testing@claude-plugins-official
omp plugin install best-of@omp-best-of
omp plugin install coderabbit@claude-plugins-official
omp plugin install context7@claude-plugins-official
omp plugin install feature-dev@claude-plugins-official
omp plugin install github@claude-plugins-official
omp plugin install lethe@teimurjan
omp plugin install ponytail@ponytail
omp plugin install security-guidance@claude-plugins-official
omp plugin install sonarqube@claude-plugins-official
omp plugin install superpowers@superpowers-marketplace
omp install @oh-my-pi/swarm-extension@13.17.0
omp install pi-gitnexus@0.6.4
omp plugin list
```

Extensões locais em `~/.omp/agent/extensions/`: `orca-agent-status.ts`, `orca-prefill.ts`, `orca-titlebar-spinner.ts`, `pr-template-guard.ts`, `rtk.ts`

## MCPs

Claude Code usa `claude mcp add`. OpenCode: bloco em `mcp` do `opencode.json`. omp: bloco em `mcpServers` de `~/.omp/agent/mcp.json`.
Para gerar o bloco do catálogo curado: `python3 scripts/emit_config.py --tool claude-code|opencode|omp`.

### aas-core

Configurado em: opencode, omp

```bash
# Claude Code
claude mcp add --scope user "aas-core" -- npx --yes --ignore-scripts --package=agentic-awesome-skills@19.15.0 -- aas mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"aas-core": {"type": "local", "command": ["npx", "--yes", "--ignore-scripts", "--package=agentic-awesome-skills@19.15.0", "--", "aas", "mcp"]}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"aas-core": {"command": "npx", "args": ["--yes", "--ignore-scripts", "--package=agentic-awesome-skills@19.15.0", "--", "aas", "mcp"]}}
```

### awwwards

Configurado em: opencode

```bash
# Claude Code
claude mcp add --scope user "awwwards" -- npx -y awwwards-mcp@1.22.0
```

```jsonc
// OpenCode → opencode.json "mcp"
{"awwwards": {"type": "local", "command": ["npx", "-y", "awwwards-mcp@1.22.0"]}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"awwwards": {"command": "npx", "args": ["-y", "awwwards-mcp@1.22.0"]}}
```

### better-design

Configurado em: claude-code, opencode

```bash
# Claude Code
claude mcp add --scope user --transport http "better-design" https://better-design.com/api/mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"better-design": {"type": "remote", "url": "https://better-design.com/api/mcp"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"better-design": {"type": "http", "url": "https://better-design.com/api/mcp"}}
```

### browse

Configurado em: claude-code, opencode

```bash
# Claude Code
claude mcp add --scope user "browse" -- ~/.local/bin/browse mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"browse": {"type": "local", "command": ["~/.local/bin/browse", "mcp"]}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"browse": {"command": "~/.local/bin/browse", "args": ["mcp"]}}
```

### browseros-neo

Configurado em: claude-code, opencode, omp

```bash
# Claude Code
claude mcp add --scope user --transport http "browseros-neo" http://127.0.0.1:9010/mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"browseros-neo": {"type": "remote", "url": "http://127.0.0.1:9010/mcp"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"browseros-neo": {"type": "http", "url": "http://127.0.0.1:9010/mcp"}}
```

### cloudflare-api

Configurado em: claude-code, opencode, omp

```bash
# Claude Code
claude mcp add --scope user --transport http "cloudflare-api" https://mcp.cloudflare.com/mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"cloudflare-api": {"type": "remote", "url": "https://mcp.cloudflare.com/mcp"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"cloudflare-api": {"type": "http", "url": "https://mcp.cloudflare.com/mcp"}}
```

### codebase-memory

Configurado em: claude-code, opencode, omp

```bash
# Claude Code
claude mcp add --scope user "codebase-memory" -- codebase-memory-mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"codebase-memory": {"type": "local", "command": ["codebase-memory-mcp"]}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"codebase-memory": {"command": "codebase-memory-mcp", "args": []}}
```

### codegraph

Configurado em: opencode, omp

```bash
# Claude Code
claude mcp add --scope user "codegraph" -- codegraph serve --mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"codegraph": {"type": "local", "command": ["codegraph", "serve", "--mcp"]}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"codegraph": {"command": "codegraph", "args": ["serve", "--mcp"]}}
```

### doop

Configurado em: claude-code, opencode, omp

```bash
# Claude Code
claude mcp add --scope user --transport http "doop" https://doop.design/mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"doop": {"type": "remote", "url": "https://doop.design/mcp"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"doop": {"type": "http", "url": "https://doop.design/mcp"}}
```

### figma

Configurado em: claude-code, opencode

```bash
# Claude Code
claude mcp add --scope user --transport http "figma" https://mcp.figma.com/mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"figma": {"type": "remote", "url": "https://mcp.figma.com/mcp"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"figma": {"type": "http", "url": "https://mcp.figma.com/mcp"}}
```

### Figma Desktop

Configurado em: omp

```bash
# Claude Code
claude mcp add --scope user --transport http "Figma Desktop" https://mcp.figma.com/mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"Figma Desktop": {"type": "remote", "url": "https://mcp.figma.com/mcp"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"Figma Desktop": {"type": "http", "url": "https://mcp.figma.com/mcp"}}
```

### gemini-notebook-mcp

Configurado em: omp

```bash
# Claude Code
claude mcp add --scope user "gemini-notebook-mcp" -- ~/.local/bin/notebooklm-mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"gemini-notebook-mcp": {"type": "local", "command": ["~/.local/bin/notebooklm-mcp"]}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"gemini-notebook-mcp": {"command": "~/.local/bin/notebooklm-mcp", "args": []}}
```

### graft

Configurado em: claude-code, opencode

```bash
# Claude Code
claude mcp add --scope user "graft" -- graft mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"graft": {"type": "local", "command": ["graft", "mcp"]}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"graft": {"command": "graft", "args": ["mcp"]}}
```

### graphify

Configurado em: claude-code, opencode, omp

```bash
# Claude Code
claude mcp add --scope user --transport http "graphify" https://api.graphify.com/mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"graphify": {"type": "remote", "url": "https://api.graphify.com/mcp"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"graphify": {"type": "http", "url": "https://api.graphify.com/mcp"}}
```

### hostinger

Configurado em: claude-code, opencode

```bash
# Claude Code
claude mcp add --scope user --transport http "hostinger" https://mcp.hostinger.com
```

```jsonc
// OpenCode → opencode.json "mcp"
{"hostinger": {"type": "remote", "url": "https://mcp.hostinger.com"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"hostinger": {"type": "http", "url": "https://mcp.hostinger.com"}}
```

### hostinger-api

Configurado em: opencode, omp · env: `DEBUG`, `HOSTINGER_API_TOKEN`

```bash
# Claude Code
claude mcp add --scope user -e DEBUG=$DEBUG -e HOSTINGER_API_TOKEN=$HOSTINGER_API_TOKEN "hostinger-api" -- hostinger-api-mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"hostinger-api": {"type": "local", "command": ["hostinger-api-mcp"]}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"hostinger-api": {"command": "hostinger-api-mcp", "args": []}}
```

### insomnia

Configurado em: claude-code, opencode, omp

```bash
# Claude Code
claude mcp add --scope user "insomnia" -- npx -y mcp-insomnia@0.8.2
```

```jsonc
// OpenCode → opencode.json "mcp"
{"insomnia": {"type": "local", "command": ["npx", "-y", "mcp-insomnia@0.8.2"]}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"insomnia": {"command": "npx", "args": ["-y", "mcp-insomnia@0.8.2"]}}
```

### inspo

Configurado em: opencode

```bash
# Claude Code
claude mcp add --scope user --transport http "inspo" https://inspomcp.dev/api/mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"inspo": {"type": "remote", "url": "https://inspomcp.dev/api/mcp"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"inspo": {"type": "http", "url": "https://inspomcp.dev/api/mcp"}}
```

### mobbin

Configurado em: opencode

```bash
# Claude Code
claude mcp add --scope user --transport http "mobbin" https://api.mobbin.com/mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"mobbin": {"type": "remote", "url": "https://api.mobbin.com/mcp"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"mobbin": {"type": "http", "url": "https://api.mobbin.com/mcp"}}
```

### obsidian-mcp-connector

Configurado em: claude-code, opencode, omp

```bash
# Claude Code
claude mcp add --scope user --transport http "obsidian-mcp-connector" http://127.0.0.1:27200/mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"obsidian-mcp-connector": {"type": "remote", "url": "http://127.0.0.1:27200/mcp"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"obsidian-mcp-connector": {"type": "http", "url": "http://127.0.0.1:27200/mcp"}}
```

### omgskills

Configurado em: claude-code, opencode

```bash
# Claude Code
claude mcp add --scope user --transport http "omgskills" https://omgskills.com/mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"omgskills": {"type": "remote", "url": "https://omgskills.com/mcp"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"omgskills": {"type": "http", "url": "https://omgskills.com/mcp"}}
```

### omgskills-my-skills

Configurado em: claude-code, opencode

```bash
# Claude Code
claude mcp add --scope user --transport http "omgskills-my-skills" https://omgskills.com/my/mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"omgskills-my-skills": {"type": "remote", "url": "https://omgskills.com/my/mcp"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"omgskills-my-skills": {"type": "http", "url": "https://omgskills.com/my/mcp"}}
```

### openreels

Configurado em: claude-code

```bash
# Claude Code
claude mcp add --scope user --transport http "openreels" http://127.0.0.1:43341/mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"openreels": {"type": "remote", "url": "http://127.0.0.1:43341/mcp"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"openreels": {"type": "http", "url": "http://127.0.0.1:43341/mcp"}}
```

### pencil

Configurado em: claude-code, opencode, omp

```bash
# Claude Code
claude mcp add --scope user "pencil" -- ~/Applications/pen/resources/app.asar.unpacked/out/mcp-server-linux-x64 --app desktop --agent claudeCodeCLI
```

```jsonc
// OpenCode → opencode.json "mcp"
{"pencil": {"type": "local", "command": ["~/Applications/pen/resources/app.asar.unpacked/out/mcp-server-linux-x64", "--app", "desktop", "--agent", "claudeCodeCLI"]}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"pencil": {"command": "~/Applications/pen/resources/app.asar.unpacked/out/mcp-server-linux-x64", "args": ["--app", "desktop", "--agent", "claudeCodeCLI"]}}
```

### penpot

Configurado em: claude-code, opencode

```bash
# Claude Code
claude mcp add --scope user --transport http "penpot" https://design.penpot.app/mcp/stream
```

```jsonc
// OpenCode → opencode.json "mcp"
{"penpot": {"type": "remote", "url": "https://design.penpot.app/mcp/stream"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"penpot": {"type": "http", "url": "https://design.penpot.app/mcp/stream"}}
```

### playwright

Configurado em: opencode

```bash
# Claude Code
claude mcp add --scope user "playwright" -- npx -y @playwright/mcp@0.0.86 --headless --isolated --browser chromium --block-service-workers --output-dir ~/.local/share/opencode-design-stack/playwright-output
```

```jsonc
// OpenCode → opencode.json "mcp"
{"playwright": {"type": "local", "command": ["npx", "-y", "@playwright/mcp@0.0.86", "--headless", "--isolated", "--browser", "chromium", "--block-service-workers", "--output-dir", "~/.local/share/opencode-design-stack/playwright-output"]}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"playwright": {"command": "npx", "args": ["-y", "@playwright/mcp@0.0.86", "--headless", "--isolated", "--browser", "chromium", "--block-service-workers", "--output-dir", "~/.local/share/opencode-design-stack/playwright-output"]}}
```

### rea

Configurado em: shared, claude-code, opencode, omp

```bash
# Claude Code
claude mcp add --scope user "rea" -- npx -y rea-agents@6.8.0 mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"rea": {"type": "local", "command": ["npx", "-y", "rea-agents@6.8.0", "mcp"]}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"rea": {"command": "npx", "args": ["-y", "rea-agents@6.8.0", "mcp"]}}
```

### refcat

Configurado em: opencode

```bash
# Claude Code
claude mcp add --scope user --transport http "refcat" https://mcp.refcat.app/mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"refcat": {"type": "remote", "url": "https://mcp.refcat.app/mcp"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"refcat": {"type": "http", "url": "https://mcp.refcat.app/mcp"}}
```

### render

Configurado em: opencode

```bash
# Claude Code
claude mcp add --scope user --transport http "render" https://mcp.render.com/mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"render": {"type": "remote", "url": "https://mcp.render.com/mcp"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"render": {"type": "http", "url": "https://mcp.render.com/mcp"}}
```

### skillselion

Configurado em: claude-code, opencode

```bash
# Claude Code
claude mcp add --scope user --transport http "skillselion" https://mcp.skillselion.com/mcp
```

```jsonc
// OpenCode → opencode.json "mcp"
{"skillselion": {"type": "remote", "url": "https://mcp.skillselion.com/mcp"}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"skillselion": {"type": "http", "url": "https://mcp.skillselion.com/mcp"}}
```

### teams-mcp

Configurado em: claude-code, opencode, omp

```bash
# Claude Code
claude mcp add --scope user "teams-mcp" -- npx -y @floriscornel/teams-mcp@1.0.1
```

```jsonc
// OpenCode → opencode.json "mcp"
{"teams-mcp": {"type": "local", "command": ["npx", "-y", "@floriscornel/teams-mcp@1.0.1"]}}
// omp → ~/.omp/agent/mcp.json "mcpServers"
{"teams-mcp": {"command": "npx", "args": ["-y", "@floriscornel/teams-mcp@1.0.1"]}}
```

## Hooks (Claude Code)

Definidos em `~/.claude/settings.json` → `hooks`. Ver também [hooks.md](hooks.md).

| Evento | Matcher | Comando |
|---|---|---|
| SessionStart | `*` | `[ ! -f '~/.claude/skills/impeccable/scripts/impeccable' ] \|\| '~/.claude/skills/impeccabl` |
| SessionStart | `*` | `node "~/.claude/helpers/graft-hooks.cjs" session-start \|\| exit 0` |
| PostToolUse | `Edit\|Write` | `[ ! -f '~/.claude/skills/impeccable/scripts/impeccable' ] \|\| '~/.claude/skills/impeccabl` |
| PostToolUse | `Write\|Edit\|MultiEdit` | `node "~/.claude/helpers/graft-hooks.cjs" post-edit \|\| exit 0` |
| PostToolUse | `Bash\|mcp__graft__\|mcp__trail__\|Read\|Grep\|Glob\|Skill` | `node "~/.claude/helpers/graft-hooks.cjs" tool-savings \|\| exit 0` |
| PostToolUse | `Write\|Edit\|MultiEdit` | `npx -y better-design@0.54.0 review --hook` |
| PostToolUse | `mcp__.*[Bb]etter[-_][Dd]esign.*` | `npx -y better-design@0.54.0 review --hook` |
| Stop | `*` | `[ ! -f '~/.claude/skills/impeccable/scripts/impeccable' ] \|\| '~/.claude/skills/impeccabl` |
| Stop | `*` | `node "~/.claude/helpers/graft-hooks.cjs" stop \|\| exit 0` |
| Stop | `*` | `npx -y better-design@0.54.0 review --hook` |
| UserPromptSubmit | `*` | `node "~/.claude/helpers/graft-hooks.cjs" prompt \|\| exit 0` |
| UserPromptSubmit | `*` | `python3` |
| PreToolUse | `Write\|Edit\|MultiEdit` | `node "~/.claude/helpers/graft-hooks.cjs" pre-edit \|\| exit 0` |
| PreToolUse | `Bash` | `node "~/.claude/helpers/graft-hooks.cjs" pre-bash \|\| exit 0` |
| PreToolUse | `Bash` | `rtk hook claude` |
| PostToolUseFailure | `Bash` | `node "~/.claude/helpers/graft-hooks.cjs" post-bash-fail \|\| exit 0` |
| SessionEnd | `*` | `node "~/.claude/helpers/graft-hooks.cjs" session-end \|\| exit 0` |

OpenCode e omp usam plugins/extensões no lugar de hooks (ver seções acima).
