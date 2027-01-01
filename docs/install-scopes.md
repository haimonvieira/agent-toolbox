# Instalação e escopos do Agent Toolbox 0.4.1

O Agent Toolbox usa os diretórios reconhecidos pelo OpenCode V2. Veja a [documentação de skills](https://opencode.ai/docs/skills/), [configuração](https://opencode.ai/docs/config/) e [plugins](https://opencode.ai/docs/plugins/).

## 1. Assistente interativo

Execute em um terminal:

```bash
npx -y github:haimonvieira/agent-toolbox install
```

O assistente permite escolher escopo, destino, perfil, categorias e skills individuais. Confira os caminhos e confirme antes de instalar. O assistente detecta o sistema operacional e arquitetura automaticamente. Em automações sem terminal ou com parâmetros explícitos, não abre perguntas; use `--yes` para pular o assistente. `--dry-run` nunca instala nem escreve arquivos.

## 2. Escolha do destino

| Escopo e alvo | Linux/macOS | Windows nativo |
|---|---|---|
| Global shared (padrão) | `~/.agents/skills/` | `%USERPROFILE%\.agents\skills\` |
| Global OpenCode | `~/.config/opencode/skills/` | `%USERPROFILE%\.config\opencode\skills\` |
| Global Claude Code | `~/.claude/skills/` | `%USERPROFILE%\.claude\skills\` |
| Projeto shared | `.agents/skills/` | `.agents\skills\` |
| Projeto OpenCode | `.opencode/skills/` | `.opencode\skills\` |
| Projeto Claude Code | `.claude/skills/` | `.claude\skills\` |
| Custom | Caminho informado | Caminho informado |

A configuração global respeita XDG_CONFIG_HOME quando definido; caso contrário usa ~/.config/opencode. Os caminhos do usuário são resolvidos por Node.js, sem codificar nome de usuário ou letra de unidade. O escopo global significa **somente o usuário atual**, não todos os usuários da máquina. Não exige administrador por padrão.

O destino compartilhado é lido pelo OpenCode e por agentes compatíveis com .agents/skills (confirme o suporte do seu agente). O alvo Claude Code instala somente skills; não instala o Claude Code nem configura seus MCPs. Não há adaptador dedicado a outros agentes nesta versão.

### Global compartilhado, não interativo

```bash
npx -y github:haimonvieira/agent-toolbox install --scope global --target shared --yes
```

### Apenas um projeto

Execute na raiz do projeto ou use --project-dir com um caminho existente.

```bash
npx -y github:haimonvieira/agent-toolbox install --scope project --target shared --profile development
```

Por padrão, o escopo project instala somente skills. Não altera configuração global. Para solicitar também MCPs remotos e plugins registrados no projeto:

```bash
npx -y github:haimonvieira/agent-toolbox install --scope project --only skills,mcps,plugins --profile minimal
```

O Toolbox reutiliza opencode.json(c) existente na raiz ou em .opencode; sem arquivo, cria .opencode/opencode.json. Se houver múltiplos arquivos nesse escopo, recusa a alteração. Os plugins são declarados no array V2 plugins e o OpenCode resolve os pacotes na inicialização. Os MCPs locais que dependem de executáveis ou caminhos específicos da máquina ficam manuais nesse escopo. Não grava caminhos de binários pessoais no Git. Ferramentas executáveis não podem ser instaladas pelo escopo project; use global separadamente. Hooks RTK podem ser solicitados em .opencode/plugins, mas a execução precisa ser testada no projeto.

### Diretório personalizado

```bash
npx -y github:haimonvieira/agent-toolbox install --scope custom --skills-dir "/caminho/minhas-skills" --profile design
```

No PowerShell, exemplo:

```powershell
npx.cmd -y github:haimonvieira/agent-toolbox install --scope custom --skills-dir "D:\Minhas Skills" --profile design
```

O caminho é adicionado ao array skills da configuração global V2, preservando outras entradas. O escopo custom permite apenas skills; a descoberta por outros agentes não é automática. A versão anterior não tinha essa seleção.

### Descoberta e proteção dos diretórios

O Toolbox distingue a configuração efetiva descoberta pelo OpenCode do arquivo que pode alterar no escopo selecionado. O OpenCode V2 combina configurações de diretórios ancestrais: primeiro os arquivos diretos, do mais distante ao mais próximo, depois os arquivos em .opencode. O Toolbox não modifica configurações de ancestrais ao instalar em um projeto. Se existirem vários arquivos de configuração na raiz escolhida e em sua pasta .opencode, a operação é recusada por segurança; não é feita uma fusão automática.

Os caminhos do HOME, das bases XDG e da raiz escolhida são resolvidos para suas identidades reais. XDG_CONFIG_HOME e XDG_DATA_HOME devem ser caminhos absolutos. A CLI recusa links simbólicos/junções dentro de destinos gerenciados, arquivos de configuração não regulares, aliases de HOME/raiz como projeto ou destino de skills, e escapes da raiz selecionada. Para usar uma pasta de skills apontada por link, selecione seu caminho real explicitamente. Isso evita redirecionamentos já presentes; concorrência hostil e alterações simultâneas de diretório ainda exigem mecanismos adicionais (AT-004 e journal futuro).

A descoberta local de skills inclui fontes de ancestrais e caminhos explícitos das configurações locais acessíveis. Caminhos relativos são interpretados a partir do diretório de trabalho escolhido; URLs de catálogos e referências a variáveis não são resolvidas pela auditoria local. A descoberta é informativa: não comprova que o OpenCode carregou a skill, nem representa integralmente políticas gerenciadas pelo sistema ou todos os mecanismos do host. Nenhuma configuração de sistema ou credencial é alterada.

Evidência da AT-002: OpenCode v2.4.1, em HOME e projeto temporários, confirmou as bases XDG com `opencode debug paths` e a ordem dos documentos com `opencode debug config --standalone`. O modo standalone evita depender do serviço pessoal ativo. A matriz CI testa os caminhos nos sistemas declarados; WSL não foi executado nesta máquina.

Referência oficial: https://opencode.ai/docs/config/ e https://opencode.ai/docs/skills/.

### Validação antecipada e instalação não interativa (0.4.1)

A CLI verifica todos os filtros, opções, perfis, diretórios, configurações relevantes, registros de propriedade e pré-requisitos conhecidos antes de iniciar instalações. Se houver conflito detectável (por exemplo, MCP inexistente, configuração V1, plugin inválido, skill gerenciada modificada ou destino inseguro), não aplica as demais categorias. Variáveis de override de configuração do OpenCode são recusadas para adicionar novos plugins globais pela CLI nativa.

O assistente interativo passa a sugerir o perfil **minimal**. Para executar sem perguntas, informe uma seleção explícita (`--profile`, `--only`, `--skill`, `--mcp`, `--plugin` ou `--tool`) ou confirme o conjunto amplo com `--yes`. Apenas escolher o escopo ou o destino não autoriza uma instalação inteira. Use `--interactive` para abrir o assistente com escopo já escolhido. Opções incompatíveis e flags sem efeito no comando são recusadas. O identificador nativo do plugin também é aceito como filtro.

O `--dry-run` da CLI é estritamente local e somente leitura: não instala, não baixa, não executa subprocessos nem consulta versões de executáveis. A presença de binários pode ser inspecionada pelo filesystem; a compatibilidade de versões, conectividade e dependências externas é confirmada durante a aplicação. O plano não é uma promessa de sucesso futuro. Se estiver usando `npx` pela primeira vez, o próprio npm pode baixar o pacote da CLI antes de iniciar o modo dry-run; para simulação completamente offline, instale a CLI previamente. O wrapper `install.sh --dry-run` exige que as dependências já estejam instaladas e não executa npm ci.

Erros descobertos apenas durante downloads, instalação de programas externos ou alterações concorrentes ainda podem gerar resultado parcial. As fases AT-004 e 0.5.0 tratam recuperação e journal transacional; a pré-validação não promete atomicidade.

## 3. Perfis e filtros

| Perfil | Comportamento padrão global | Skills |
|---|---|---|
| full | Todas as categorias | Todo o catálogo |
| minimal | Ferramentas e skills | 6 essenciais |
| development | Skills | Desenvolvimento, testes e Git |
| design | Skills | UI/UX, acessibilidade, Figma e frontend |
| security | Skills | Auditoria, Semgrep, incidentes e LGPD (manual) |
| daily | Skills | As 8 de uso diário ([lista e MCPs](https://github.com/haimonvieira/agent-toolbox/blob/main/docs/daily-stack.md)); LGPD é manual |
| emil | Skills | As 18 skills de design e movimento do Emil Kowalski |

Consulte [profiles.json](../catalogs/opencode-v2/profiles.json) para a lista exata. --only substitui as categorias do perfil, e --skill substitui a seleção de skills. Os filtros individuais selecionam a respectiva categoria quando --only não foi informado.

```bash
npx -y github:haimonvieira/agent-toolbox install --skill skill-creator,find-skills
npx -y github:haimonvieira/agent-toolbox install --only plugins --plugin opencode-mem
npx -y github:haimonvieira/agent-toolbox install --profile security --dry-run
```

## 4. Atualizar, remover e verificar

Um arquivo oculto .agent-toolbox-lock.json é mantido no diretório escolhido. Ele registra as skills realmente instaladas pelo Toolbox, origem, commit, versão do Toolbox e hash SHA-256 do conteúdo. Um bloqueio exclusivo evita dois processos Toolbox alterarem o mesmo diretório simultaneamente. Skills preexistentes não são adotadas, sobrescritas ou removidas. Cópias em outros escopos são avisadas, mas não impedem uma instalação explícita no destino escolhido.

```bash
npx -y github:haimonvieira/agent-toolbox doctor --scope global --target shared
npx -y github:haimonvieira/agent-toolbox update --scope project --target shared
npx -y github:haimonvieira/agent-toolbox uninstall --scope global --target shared --skill incident-response --dry-run
npx -y github:haimonvieira/agent-toolbox uninstall --scope global --target shared --skill incident-response --yes
```

Update usa o catálogo da versão executada, não busca versões flutuantes. Só atualiza skills gerenciadas e intactas. Uninstall só remove skills gerenciadas cujo conteúdo continua igual ao hash gravado, mediante confirmação ou --yes. Não remove executáveis, plugins, MCPs, hooks, backups, credenciais, configurações nem o diretório custom do array skills. Esses componentes continuam com manutenção manual. Instalações da v0.3.0 não possuem registro e não são adotadas automaticamente.

## 5. Suporte por sistema operacional

| Componente | Linux | macOS | Windows nativo |
|---|---|---|---|
| Destinos e skills | Testado localmente | CI aprovado | CI aprovado |
| Configuração JSON/JSONC, MCP remoto, perfis e lock | Testado localmente | CI aprovado | CI aprovado |
| OpenCode via npm | Suportado; instalação prévia preservada | Caminho implementado | Caminho npm implementado sem chamar .cmd por shell |
| Plugins globais | Testado individualmente na 0.3.0 | Integração implementada | Integração implementada, ainda sem teste completo |
| MCPs npm locais | Testado na 0.3.0 | Integração implementada | Entrada JS resolvida pelo manifesto npm; sem teste completo |
| RTK | SHA-256 e execução x64 testados | Assets x64/arm64 fixados | Asset x64 fixado; arm64 manual |
| Hook RTK | Gerador oficial testado | Integração implementada | Manual |
| Semgrep | Instalação por uv | Integração implementada | Manual se executável ausente |

A matriz de CI da 0.4.1 está configurada para testar Node 22.x, 24.x e 26.x em ubuntu-latest, macos-latest e windows-latest, inclusive a instalação do tarball real. Node 20 encerrou o suporte em 24/03/2026; o requisito mínimo agora é Node 22, preferindo a última atualização de uma linha LTS suportada. Veja https://nodejs.org/en/about/previous-releases. Os três jobs da v0.4.0 passaram: https://github.com/haimonvieira/agent-toolbox/actions/runs/47405807255. Isso não garante que todos os servidores e plugins terceiros funcionam em todos os sistemas. Linux é o ambiente de teste real do conjunto de ferramentas. No Windows, execute npx.cmd no PowerShell se houver restrição de scripts; WSL2 é alternativa para ferramentas que não tenham binário nativo e usa o HOME Linux separado. Para RTK, adicione ~/.local/bin ao PATH (no Windows, %USERPROFILE%\.local\bin). Instale uv/pipx quando necessário.

## 6. Segurança

A instalação não importa tokens. Novos MCPs começam desabilitados; configure OAuth ou variáveis de ambiente e ative individualmente. Os plugins têm código executável e são instalados apenas quando a categoria é selecionada. Revise fontes de terceiros antes de usar. A CLI não altera políticas de execução, não executa scripts internos de skills e não usa privilégio administrativo. Backups de configuração podem conter credenciais preexistentes; não publique esses arquivos.


## Diagnóstico de bloqueios e recuperação básica (0.4.1)

Use `agent-toolbox locks` para inspecionar, sem instalar ou modificar arquivos. Repita as opções de escopo e destino da operação original (por exemplo, `agent-toolbox locks --scope project --project-dir ./meu-projeto`). `doctor` também exibe o estado dos bloqueios.

| Estado | Significado |
| --- | --- |
| absent | Nenhum arquivo de bloqueio encontrado |
| active | O PID registrado está presente no mesmo contexto de execução; não remova o lock |
| stale | O PID registrado não está presente; recuperação manual obrigatória |
| unknown | Identidade diferente, permissão insuficiente, formato antigo/incompleto ou caminho inseguro; não remova automaticamente |

O bloqueio de skills fica no diretório selecionado; o bloqueio de configuração fica na raiz do projeto ou na configuração global; os bloqueios de ferramentas e dados MCP serializam as operações globais relacionadas. A aquisição usa criação exclusiva de arquivos e ordem determinística. A operação valida novamente os destinos depois de adquirir todos os bloqueios. Dry-run e locks não adquirem bloqueios. O relatório lista os quatro recursos relevantes para inspeção, mesmo quando nem todos são necessários para a operação selecionada.

Cada registro contém UUID, PID, hostname, plataforma, horário e, quando disponíveis no Linux, identidade de boot e namespace de PID. Reutilização de PID é tratada conservadoramente como ativa. Um lock antigo que contém apenas um PID é desconhecido. Nenhum estado autoriza remoção automática por idade.

### Recuperação manual

1. Interrompa novas operações Toolbox para os recursos afetados. Confirme que o processo original, subprocessos de npm/Git/uv/OpenCode e qualquer operação em outra máquina terminaram. Um PID ausente não comprova o término de subprocessos.
2. Use `locks` com o escopo original. Não altere bloqueios ativos ou desconhecidos. Para um lock desconhecido, procure a máquina/processo responsável antes de qualquer intervenção manual.
3. Faça cópia privada dos arquivos afetados e do registro `.agent-toolbox-lock.json`, se houver. Inspecione staging `.toolbox-*`, arquivos temporários de configuração e o registro de propriedade. Não copie credenciais ou backups para o Git.
4. Restaure somente arquivos cuja origem e conteúdo foram verificados; não substitua arquivos externos que surgiram após a interrupção. Se houver divergência, preserve ambos e solicite revisão manual. Não apague a única cópia de uma skill.
5. Somente após comprovar que nenhuma operação continua ativa e reconciliar o estado, mova os bloqueios abandonados e os artefatos temporários resolvidos para uma pasta privada de quarentena fora dos destinos gerenciados. Não remova o registro permanente de propriedade.
6. Execute `locks` novamente e depois `install --dry-run` com a seleção original. O dry-run recusa staging pendente mesmo quando o arquivo de bloqueio não existe. Só aplique depois de revisar o plano.

Em projetos versionados, não faça commit de arquivos de bloqueio, backups ou staging. Adicione ao ignore local ou ao .gitignore apropriado os padrões abaixo, sem ignorar o registro permanente de propriedade por acidente.

```gitignore
.agent-toolbox-*-operation.lock
.agent-toolbox-operation.lock
.agent-toolbox-lock.json.tmp-*
.toolbox-*/
opencode.json*.agent-toolbox.*
```

**Limites:** bloqueios são cooperativos, entre processos Toolbox com os mesmos destinos e identidade local. Não são um lock de sistema operacional para todos os editores, não garantem atomicidade em volumes remotos, não impedem troca hostil de arquivos por outro processo e não revertem instaladores externos. Em caso de falha de compensação, a CLI preserva staging e bloqueios para revisão. Um journal transacional completo e rollback de ferramentas externas permanecem no roadmap.
