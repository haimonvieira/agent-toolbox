# Agent Toolbox

Ambiente de agentes de IA reproduzível com um comando, priorizando **OpenCode V2.4.1**. Inclui skills fixadas por commit, plugins, MCPs, hooks e ferramentas auxiliares. Não inclui credenciais nem configurações privadas.

## Instalação rápida

Requisitos: Node.js 22+ (recomendado: uma linha LTS atual 22, 24 ou 26), npm e Git. Linux, macOS e Windows (compatibilidade por componente; Linux testado localmente). Para RTK: curl e tar. Para ferramentas Python: uv ou pipx conforme a ferramenta.

```bash
npx -y github:haimonvieira/agent-toolbox install
```

Para conferir antes de instalar:

```bash
npx -y github:haimonvieira/agent-toolbox install --dry-run
```

Se preferir o checkout local:

```bash
git clone https://github.com/haimonvieira/agent-toolbox.git
cd agent-toolbox
bash install.sh
```

O nome npm escolhido é `@haimonvieira/agent-toolbox` (o nome sem escopo já está ocupado). **A versão 0.4.1 ainda não foi publicada no npm.** Após a publicação, use `npx -y @haimonvieira/agent-toolbox install` ou instale a CLI globalmente e execute `agent-toolbox install`. Nenhum postinstall oculto altera a configuração.

## Escolha onde instalar

A CLI abre um assistente no terminal quando chamada sem opções. Escolha instalação global, por projeto ou em uma pasta personalizada, destino das skills, perfil e componentes. O padrão global agora é `~/.agents/skills/` (compartilhado entre agentes compatíveis).

| Destino | Comando (prefixo: npx -y github:haimonvieira/agent-toolbox) |
|---|---|
| Global compartilhado | install --scope global --target shared --yes |
| Global exclusivo OpenCode | install --scope global --target opencode --only skills |
| Claude Code | install --target claude-code --only skills |
| Projeto | install --scope project --profile development |
| Pasta personalizada | install --scope custom --skills-dir "CAMINHO" --profile design |

Perfis: full, minimal, development, design e security. Na versão 0.4.1, o assistente sugere minimal e a instalação sem terminal exige uma seleção explícita ou --yes. O escopo projeto e o personalizado instalam somente skills por padrão. O modo project permite registrar MCPs remotos e plugins locais explicitamente; ferramentas executáveis são globais.

Leia o [guia de escopos, Windows/macOS/Linux e manutenção](docs/install-scopes.md) antes de instalar. O instalador não requer permissão de administrador nem configura todos os usuários da máquina.

## O que é instalado

| Categoria | Inventário | Evidência |
|---|---:|---|
| Skills | 147 | 133 instaladas em HOME isolado; 14 manuais |
| MCPs | 37 | 31 registrados em teste; 5 pacotes npm baixados |
| Plugins npm/Git | 10 | 10 instalações nativas testadas; 10 IDs observados |
| Hooks locais | 4 | RTK gerado e testado; 3 manuais |
| Ferramentas | OpenCode, RTK, Graphify, Browse | Versões fixadas; RTK com SHA-256 verificado |

### Plugins (OpenCode V2)

| Plugin | Versão | Finalidade |
|---|---|---|
| Ponytail | 5.3.3 | Simplificação e contexto |
| OpenCode Todolist | 0.6.1 | Gerenciamento de tarefas |
| Mobile Notifications | 0.1.2 | Notificações |
| Vercel Plugin | e787691 | Integração Vercel |
| Dynamic Context Pruning | 3.2.2 | Redução de contexto |
| Context Mode | 2.2.5 | Gerenciamento de contexto |
| Graphify OpenCode | 1.1.1 | Integração Graphify |
| Oh My OpenCode Slim | 3.0.8 | Orquestração |
| Envsitter Guard | 0.1.0 | Proteção do ambiente |
| OpenCode Mem | 2.34.0 | Memória persistente |

O catálogo contém os identificadores nativos, versões completas e evidências. Os 14 plugins/hooks aparecem na listagem global; isso não comprova a execução de cada funcionalidade. Hooks Better Design, Graphify local e LGPD permanecem manuais por dependências, sobreposição ou caminhos específicos da máquina.

## Depois de instalar

1. Execute `cd ~ && opencode` e use `/connect` para configurar o provedor.
2. Ative os MCPs desejados em `~/.config/opencode/opencode.json(c)`, no bloco `mcp.servers` (novos servidores começam desabilitados).
3. Configure OAuth ou variáveis de ambiente de cada servidor. Nunca grave tokens no repositório.
4. Verifique a instalação com `cd ~ && opencode plugin list`, `opencode mcp list` e `agent-toolbox doctor` (se a CLI estiver instalada globalmente).

Alguns MCPs dependem de aplicações desktop, extensões, Chromium ou autenticação externa. O instalador não substitui essas etapas.

## Comandos

Nos exemplos, substitua `agent-toolbox` por `npx -y github:haimonvieira/agent-toolbox` se não tiver instalado a CLI globalmente.

| Comando | Ação |
|---|---|
| `agent-toolbox install` | Instala ferramentas e categorias suportadas |
| `agent-toolbox install --dry-run` | Simula localmente sem subprocessos, escritas ou rede após obter a CLI |
| `agent-toolbox install --only skills,mcps` | Seleciona categorias |
| `agent-toolbox install --only skills --skill skill-creator` | Instala uma ou várias skills (separadas por vírgula) |
| `agent-toolbox install --only plugins --plugin opencode-mem` | Instala um plugin |
| `agent-toolbox install --only mcps --mcp graphify` | Registra um MCP |
| `agent-toolbox install --only tools --tool rtk` | Instala uma ferramenta |
| `agent-toolbox install --only hooks` | Gera o hook RTK |
| `agent-toolbox doctor` | Inventário e IDs de plugins globais |
| `agent-toolbox locks` | Inspeciona bloqueios e staging de operações interrompidas, sem alterar arquivos |
| `agent-toolbox list` | Catálogo, perfis e status |
| `agent-toolbox update` | Atualiza apenas skills gerenciadas e intactas |
| `agent-toolbox uninstall --yes` | Remove apenas skills gerenciadas e intactas |

## Segurança e manutenção

O instalador preserva entradas existentes, aceita JSONC, faz backup antes de alterações, instala skills a partir de commits fixados e mantém dependências npm isoladas. Novos MCPs começam desabilitados. Não copia tokens, snapshots pessoais ou hooks específicos da máquina para a distribuição npm. Não atualiza automaticamente ferramentas já instaladas.

- [Guia completo OpenCode V2](docs/opencode-v2.md)
- [Catálogos por categoria](catalogs/opencode-v2/README.md)
- [Documentação histórica](https://github.com/haimonvieira/agent-toolbox/blob/main/LEGACY.md)
- [Baseline de engenharia e evidências](https://github.com/haimonvieira/agent-toolbox/blob/main/docs/ENGINEERING-BASELINE.md)
- [Roadmap técnico até 1.0.0](https://github.com/haimonvieira/agent-toolbox/blob/main/docs/ROADMAP.md)

O catálogo canônico da próxima versão está em [catalogs/catalog-v1.json](catalogs/catalog-v1.json), validado pelo [schema v1](schemas/catalog-v1.schema.json). Consulte [documentação do catálogo](docs/catalog-v1.md). Os arquivos V2 são projeções geradas.

A fundação dos formatos da 0.5.0 está documentada em [manifesto, lock e estado local](docs/environment-state.md). O comando `migrate-state --dry-run` inspeciona o registro de skills existente; `--yes` grava apenas um snapshot local. Não instala componentes nem adota itens sem registro.

Validação local: `npm ci --ignore-scripts && npm test && npm run test:package`. O CI valida as linhas Node 22, 24 e 26 em Linux, macOS e Windows (nove combinações), com instalação real do tarball e conferência exata dos arquivos distribuídos. A auditoria histórica roda no Linux. Consulte o [changelog](CHANGELOG.md) e [a documentação oficial de versões Node.js](https://nodejs.org/en/about/previous-releases). A lista de plugins deve ser consultada a partir da pasta pessoal, pois a descoberta do OpenCode pode variar por diretório.
