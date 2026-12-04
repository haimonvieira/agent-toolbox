# Roadmap técnico: Agent Toolbox 0.4.0 → 1.0.0

Status: PROPOSTA DE IMPLEMENTAÇÃO (nenhuma funcionalidade desta proposta está implementada por este documento).
Data-base: 2026-12-04.
Baseline: commit 927086d89b22def53e2a1c336c6be28cc3c9e835, versão 0.4.0.
Repositório: https://github.com/haimonvieira/agent-toolbox.
Responsável pela aprovação de releases, alterações destrutivas e publicação: mantenedor.
Sem datas de entrega comprometidas: avance por gates de qualidade, não por calendário.

## 1. Objetivo e limites

Construir um gerenciador CLI de ambientes para agentes de IA, orientado a manifestos, com catálogo verificável, resolução de dependências, instalação por escopo, diagnóstico, histórico, segurança e adaptadores. OpenCode V2 é a primeira plataforma. Manter CLI local, open source, sem serviço pago obrigatório e sem necessidade de modelo de IA para instalar. Não é um novo harness, marketplace hospedado, cofre de tokens, instalador de todos os programas da máquina ou ferramenta de sincronização automática de segredos.

Usuários: pessoa que quer reproduzir seu ambiente em outro PC; desenvolvedor que precisa versionar ferramentas de projeto; mantenedor que quer auditar e compartilhar um conjunto de componentes. Priorizar o primeiro e o segundo.

## 2. Baseline verificada e dívida técnica

- 147 skills catalogadas, 133 instaladas em HOME isolado na v0.3.0; 14 manuais. 37 MCPs, 31 registrados no teste anterior e 5 pacotes npm baixados.
- 10 plugins npm/Git instalados individualmente em OpenCode 2.4.1; 4 hooks encontrados na listagem global; apenas RTK gerado de modo portátil. IDs observados não comprovam execução funcional.
- v0.4.0: escolha de escopo global/shared/opencode/claude-code, projeto ou pasta customizada; cinco perfis, seleção por nome, modo interativo, dry-run e lock de skills com SHA-256.
- Atualização/remoção só de skills gerenciadas, intactas. Sem adoção automática das instalações v0.3.0.
- 19 testes JS e 33 testes Python locais aprovados; CI Linux/macOS/Windows aprovado em https://github.com/haimonvieira/agent-toolbox/actions/runs/47405807255. Não equivale à matriz completa de integração das ferramentas.
- Código atual: bin/agent-toolbox.mjs, lib/opencode-v2.mjs, lib/install-options.mjs, catalogs/opencode-v2/*.json; testes em tests/npm-toolbox.test.mjs. Documentação antiga e perfis Python permanecem no repositório.
- npm @haimonvieira/agent-toolbox ainda não publicado; instalação por GitHub verificada. Na consulta anterior à organização deste roadmap, não havia issues abertas nem tags. O backlog agora foi publicado no GitHub; veja o índice de issues abaixo.
- Riscos a tratar: monólito de instalação; lock cobre apenas skills; operações externas podem deixar efeitos parciais; config e backups podem conter segredos; locks abandonados; conflitos de escopo/preexistência; defaults muito amplos; dependências transitivas e lifecycle scripts; falso positivo de suporte Windows/macOS; diferença entre plugin configurado, registrado e executado; versões históricas e documentação duplicada.

## 3. Princípios de arquitetura

1. Desired state (manifesto) ≠ resolução (lock portátil) ≠ observed state (inventário local) ≠ propriedade (registro do Toolbox) ≠ histórico (journal). Nunca confundir estas cinco coisas.
2. A CLI produz um plano antes de mutar; plano enumera escopo, destino, dependências, alterações, risco e ações não reversíveis; dry-run não escreve nem instala, não invoca terceiros.
3. Configs JSON/JSONC editadas por caminho de propriedade, preservando chaves desconhecidas e comentários fora da alteração. Não escrever política de permissões, provider, modelo, credencial ou AGENTS.md de terceiros sem pedido explícito.
4. Instalação global é do usuário, não system-wide. Projeto é restrito ao seu diretório real, e caminhos relativos se resolvem em relação ao arquivo/raiz definida, não ao cwd incidental. Custom é skills-only até existir adaptador seguro. Sem privilégio de administrador por padrão.
5. Preferir as APIs/CLIs nativas e formatos oficiais de cada agente; nunca assumir que V1 é V2. Testar precedência, escopo e formato. O agente é quem carrega os plugins, não o catálogo.
6. Todo componente possui identidade estável, fonte, versão/commit, integridade quando possível, dependências, compatibilidade, capacidades, permissões e estado de evidência.
7. Não executar código de terceiros apenas para descobrir metadados. Não passar comandos shell construídos a partir de entradas externas. Spawn com argumentos, timeout, ambiente mínimo e redação de segredos.
8. Sem instalação arbitrária de fontes não revisadas por padrão, sem atualizações automáticas silenciosas, sem envio de código/memória/telemetria por padrão.
9. Fail closed para schema inválido, conflitos de propriedade, fonte não identificada, paths inseguros e dependência obrigatória irresolvida; manual/unsupported é estado legítimo.
10. Manter compatibilidade da CLI 0.4.0, com migrations versionadas e depreciação documentada; não implementar arquitetura para servidores distribuídos ou web UI antes de demanda.

## 4. Arquitetura proposta, incremental

Diretórios-alvo (não criar todos de uma vez):
- bin/agent-toolbox.mjs: entry point fino.
- lib/cli/: parse de flags, mensagens, assistente, output humano e JSON.
- lib/core/: catalog, manifest, resolver, planner, executor, state, transactions, integrity, paths e policy.
- lib/installers/: skill, npm, python, release-asset, mcp e hook; contrato de inspeção, plan, apply, verify, rollback quando viável.
- lib/adapters/: contrato AgentAdapter e opencode-v2; futuros claude-code, codex, omp; nenhum adaptador fictício.
- catalogs/: IDs estáveis e metadados declarativos; manter importador de catalogs/opencode-v2 para compatibilidade.
- schemas/: manifesto, catálogo, lock, state, journal, relatório.
- tests/unit, integration, fixtures, e2e, security, benchmarks/: testes sem rede por padrão, rede apenas em suites explícitas.
- docs/: referência da CLI, matriz de suporte, ADRs, segurança, releases, migração e roadmap.

Contrato AgentAdapter: detect(), discoverConfig(scope), inspect(), capabilities(), planConfigChanges(), applyConfigChanges(), checkRuntime(), rollbackConfigChanges(). Métodos de descoberta devem ser read-only. Expor suporte por agente, versão, sistema, arquitetura, escopo, tipo de componente. Não mascarar incompatibilidade com adaptação genérica.

Contrato ComponentInstaller: inspect, resolve, plan, apply, verify, rollback/uninstall se suportado; declarar reversibilidade, precondições, efeito externo, artefatos produzidos. O executor não implementa lógica específica de agentes.

## 5. Formatos de dados

### 5.1 Manifesto portátil agent-toolbox.json

Exemplo ilustrativo (schema ainda não publicado):

```json
{
  "schemaVersion": 1,
  "agent": { "id": "opencode", "version": "2.4.1" },
  "scope": "project",
  "skillTarget": "shared",
  "profile": "development",
  "components": [
    { "id": "skill:skill-creator" },
    { "id": "plugin:opencode-mem", "version": "2.34.0" },
    { "id": "mcp:deepwiki", "enabled": false }
  ],
  "policy": {
    "allowUnreviewedSources": false,
    "allowLifecycleScripts": false,
    "enableRemoteMcp": false,
    "telemetry": false
  }
}
```

Regras: schemaVersion obrigatório; IDs por categoria; sem credenciais, caminhos absolutos pessoais, comandos arbitrários ou dados de sessão. Profile é seleção inicial, não regra oculta que reinstala itens removidos: resolver a lista efetiva e armazená-la no lock; overrides e exclusões explícitas. Configurações específicas ficam em seção de parâmetros tipados, allowlist por adaptador. Importação valida e mostra diff; não altera manifesto existente sem autorização. Custom path é binding local escolhido no destino, não uma referência portátil.

### 5.2 agent-toolbox.lock.json

Resolução determinística para cada ID: versão/commit exato, origem, integridade/artifact SHA-256 quando fornecido, dependências resolvidas, artefatos por plataforma, versão do catálogo e schema, opcionalidade. Sem timestamps variáveis na resolução canônica ou paths pessoais. O lock não prova que os componentes já foram instalados. npm: usar lock/resolução de dependências transitivas quando houver controle de instalação; para plugins geridos pelo agente, documentar até onde a versão do host garante a resolução. Não prometer reproducibilidade total de serviços remotos e plugins cujo host resolve transitivas dinamicamente.

### 5.3 State local e journal

Projeto: manifesto e lock portátil podem ser commitados; estado local, locks de operação, backup, logs, binding e journal ignorados no Git. Global: XDG_DATA_HOME/agent-toolbox ou diretório de dados documentado para usuário; Windows escolher diretório de usuário compatível com convenções locais, sem migração silenciosa. Scope ID derivado da raiz real e agente. Para cada instalação: origem, resolved version, ownership (managed/adopted/external), fingerprint, caminho local, registros modificados, dependências/refcounts, transaction ID, health, data da evidência. Arquivo de estado versionado, validação e escrita atômica. Em 0.5 importar .agent-toolbox-lock.json antigo sem mover skills. v0.3 sem lock permanece external; adoção explícita com diff e confirmação, sem presumir origem. Nunca desinstalar itens external nem shared dependencies ainda usadas.

### 5.4 Catálogo

IDs como skill:impeccable, plugin:opencode-mem, mcp:graphify, tool:rtk, hook:rtk. Metadados: displayName, category, sourceType, official URL, version, exact pin, license, evidenceDate, evidenceKind, status, platforms/arch, agent range, scopes, capabilities, requires, optional, conflicts, overlap warnings, install strategy, auth requirements (nomes das variáveis apenas), runtime checks, ownership notes. Estados: verified-install, verified-runtime, configured, manual, deprecated, unsupported, unknown. Não chamar "verified-runtime" quando só houve instalação. IDs duplicados, dependência inexistente, ciclo e pin inválido quebram CI.

## 6. Fases e gates de entrega

### 0.4.1 — Fundação e correções (P0)

- Separar detecção de plataformas, resolução de paths e parsing CLI em módulos testáveis. Não alterar comportamento sem teste de regressão.
- Verificar matriz efetiva de OpenCode 2.4.1: root/project config, .agents/.claude/.opencode, XDG, Windows/WSL, arquivo custom. Atualizar docs que ainda dizem CI previsto.
- Defaults: prompt interativo prioriza perfil minimal e explicita riscos; chamadas sem TTY não fazem mutação ampla sem --yes ou seleção explícita. Manter comportamento 0.4 documentado; avisar na migração. Dry-run funciona sem HOME válido de instalação quando apropriado, sem writes.
- Corrigir preflight de todas as opções antes de qualquer mutação; estados e exit codes estáveis; não iniciar downloads com plano inválido.
- Locks de operação stale: recuperação manual verificável por PID/host e operação interrompida; não remover lock ativo. Testar symlinks/junctions, Unicode, espaços, paths case insensitive e concorrência.
- Inventário baseline, changelog, ADRs, matriz CI e smoke test do tarball.
Gate: regressão 52+ testes preservada; fixtures Linux/macOS/Windows; testes de caminho e no-write; README atualizado; sem alteração do ambiente real.

### 0.5.0 — Manifesto e lifecycle gerenciado (P0)

- Definir schemas e catálogo normalizado; migrar lock 0.4 e manter comando legacy/sync isolado.
- Resolver perfis, versão exata, requisitos transitivos, opcionais, plataforma, agente, scope e conflitos; DAG topológico com ciclo detectado; dependência compartilhada não removida enquanto usada.
- Planner determinístico: gerar actions e pré-condições; --dry-run / --json; revalidar fingerprints antes de aplicar.
- Journal transacional mínimo ANTES de novos comandos de mutação. Staging e commits atômicos quando possíveis, compensação por ação, registro de falha parcial e recovery. Não alegar atomicidade entre npm, uv e agentes.
- init, install, add, remove, list, search, status; manter aliases update/uninstall e opções existentes. Gerenciar configuração de plugins e MCPs por entrada, não por arquivo inteiro. Ferramentas: apenas instalações feitas/registradas pelo Toolbox; nunca desinstalar global npm de terceiros por inferência.
- export/import de manifesto/lock sem segredos; separar inventário observado read-only. Export default de managed; include-external é opt-in e não implica adoção. Não incluir código de repositório privado, tokens ou dados do usuário.
- outdated e update: consulta read-only de upstream, relatório current/resolved/latest, exibir major change, atualizar manifesto/lock só com aprovação explícita de atualização; install --frozen rejeita drift e não resolve versão nova. Plugins do host e serviços remotos: documentar limites de pin.
- rollback inicial para mudanças registradas; se config ou arquivos mudaram após a operação, recusar e mostrar diff redigido; nunca restaurar credencial antiga por cima de mudança legítima.
Gate: ambiente reproduzido a partir de manifesto+lock em dois HOME isolados, sem sobrescrever itens externos, rollback básico aprovado, export sem secret canary, testes de falha injetada. Suporte de cada tipo declarado; itens impossíveis permanecem manual. OpenCode V2 continua único adaptador completo.

### 0.6.0 — Segurança, confiabilidade, diagnóstico (P0/P1)

- Threat model supply chain (Git/npm/PyPI/releases), dependency/SBOM, checksum, allowlist de origens, validação de licença/proveniência, análise de lifecycle scripts e advisories (npm audit/OSV/PyPI quando viável). Não tratar estrelas como prova. Auditoria offline e online separadas; "não verificado" não é "seguro".
- Relatório de policy: allow/deny/review, motivo, data e evidência. Scripts de instalação bloqueados por padrão quando possível; exceções granulares e consentimento; não desligar políticas globais. Sanitizar archive traversal, symlink, zip bomb, subprocess env, host redirects, dados importados.
- Backup/rollback robusto: staging, atomic write, backup ACL/permissões por OS, patch inverso com CAS/fingerprints, recuperação de crash, idempotência, retenção configurável, sem incluir segredos no relatório. Rollback externo best effort, ações irreversíveis identificadas. Testes de interrupção e recuperação.
- doctor níveis: inventory (presença), config (schema/precedência), runtime (plugin ID e hooks), connection (MCP handshake/tools/list read-only, sem tool calls destrutivas), functional (fixtures controladas). MCP remoto só com opt-in; não realizar OAuth/transferir dados automaticamente. Timeout, cancelamento e rate limit.
- doctor --fix: plano explícito, somente correções seguras e gerenciadas; sem editar configs pessoais não relacionadas. audit --json com status machine-readable e redaction. status indica drift.
- Auditoria de sobreposição: Graphify/OpenCode Mem; DCP/Context Mode; Ponytail/RTK; Superpowers/Oh My OpenCode Slim; Graphify MCP/plugin/hook. Classificar como capabilities overlap, incompatibilidade confirmada ou desconhecida; não remover automaticamente. Evals com pares e baseline, registrar versão e cenário.
Gate: suite de segurança passa, sem dados sensíveis em pacote/export/log; recovery testado; diagnóstico distingue instalado/configurado/conectado/funcional; conflitos com evidência e fallback.

### 0.7.0 — Otimização e evidências (P1)

- benchmark offline reproduzível com repo sintético público, fixtures de edição/testes/documentação, sem enviar código privado.
- Baseline sem extras, stacks isoladas com um componente e pares selecionados; mesmas tarefas, modelo/harness/version, seed quando disponível, budget/permissions, cache cold/warm separado; repetições >=5 por cenário (meta inicial), medianas/p95 quando amostra permite, dispersão e taxa de conclusão. Se p95 instável com poucas amostras, reportar min/mediana/max.
- Métricas: tokens entrada/saída/cache se fornecidos pelo host, wall time, chamadas de ferramentas, erros/retries, sucesso por asserts, latência MCP, tempo de startup, RAM quando mensurável, custo apenas quando preço informado/verificado. Não inferir tokens inexistentes.
- benchmark --profile e relatório JSON/Markdown; sessões isoladas, opt-in de API/modelos remotos, limite de custo, sem gravação de tokens ou prompts sensíveis. Não prometer economia percentual antes de medir.
- Perfis recomendados por evidência: minimal, development, design, security; full explicitamente opt-in. Revisão humana antes de alterar recomendações.
Gate: benchmark reproduzível com fixtures, metodologia e resultados versionados; não aceitar ganho de tokens com queda de qualidade sem justificativa. Relatórios claros sobre limitações.

### 0.8.0 — Adaptadores multiagente (P1)

- AgentAdapter contract tests antes de novos adaptadores. OpenCode V2 permanece referência. Não introduzir dependência obrigatória de agentes ausentes.
- Claude Code: skills, plugins/marketplace, MCP, hooks, permissões e paths conforme documentação oficial da versão testada; nenhum token incluído.
- Codex: skills e MCP/config.toml conforme docs, regras/hooks/plugins somente capacidades realmente suportadas. Preservar TOML e configs desconhecidas.
- Oh My Pi: validar nomenclatura/pacotes e versionamento no upstream, skills, MCP, plugins/extensions, perfis. Nenhuma inferência por similaridade.
- Integrar export/import entre agentes por capabilities, com relatório de itens não portáveis e mapeamento explícito. Shared skills apenas onde suportadas. Não transformar hook ou MCP em plugin automaticamente.
- Catálogo de packs Skills.sh como importador/exportador opcional de skills; links unlisted não são privados; não publicar packs de skills privadas/sem licença; avaliar integração sem dependência de serviço hospedado. Pack é coleção de skills, manifesto Toolbox é ambiente inteiro.
Gate: contract suite e instalação real isolada por adaptador e SO declarado. Compatibilidade em matriz (não apenas "suporta"). Se recurso não existe, mostrar manual/unsupported.

### 0.9.0 — Beta e experiência de distribuição (P1)

- SemVer, CHANGELOG, guia de migração, documentação em português com Quick Start e referência em inglês se mantível. UX consistente de flags, help por comando, mensagens acionáveis, códigos de erro e saída JSON versionada.
- Pacote npm enxuto com allowlist, npm pack auditado, SBOM, LICENSE/NOTICE, SECURITY.md, CONTRIBUTING.md, políticas de disclosure, suporte e versão mínima Node. CI em versões Node suportadas (mínima e LTS escolhida) e Linux/macOS/Windows; WSL testado separado antes de declarar suporte.
- Publicação beta opt-in via dist-tag next; nome npm/escopo confirmado pelo mantenedor; configuração OIDC trusted publishing e provenance quando elegível; credencial inicial e permissões configuradas pelo mantenedor, nunca solicitadas em chat/commit. Ambiente de release protegido com aprovação. Build/test/tag a partir de commit limpo.
- Beta feedback: smoke install em máquina limpa, projeto com espaço/Unicode, sem Git credential helper, npm com lifecycle policy, falha de rede, config existente, upgrade/remove/rollback. Coletar logs redigidos e feedback voluntário.
Gate: pacote beta instalável a partir do npm e tarball em matriz declarada; sem regressões críticas conhecidas; docs e manifest migrations revisados.

### 1.0.0 — Estável (P0 final)

- Release candidate passa gates anteriores, resolve P0/P1 bloqueantes, lista limitações honestas e política de manutenção. Publicar stable somente após aprovação explícita do mantenedor, testar npx -y @haimonvieira/agent-toolbox install --dry-run, npx --version e instalação mínima real.
- Release notes, Git tag, GitHub Release, checksums e provenance. Não apagar/despublicar versões para rollback; usar correção e dist-tag quando autorizado.
- Política de atualizações: catálogo e CLI separados conceitualmente; upstream changes via PR, CI, revisão de compatibilidade, evidência e changelog. Atualizações automáticas são propostas, não aplicadas no computador do usuário.
Gate: sign-off manual, package registry e release verificados, CI verde, documentação consistente, rollback testado e matriz de suporte publicada.

## 7. Backlog executável (IDs internos e correspondência com issues)

P0 bloqueia fase, P1 importante, P2 opcional. Cada tarefa deve virar issue com contexto, arquivos afetados, dependências, critérios, testes e riscos; agrupar pequenas tarefas quando apropriado. Não criar duplicatas de issues existentes. IDs abaixo correspondem ao backlog publicado no GitHub. Consulte o índice de issues para os números reais.

| ID | Versão | Prioridade | Tarefa | Dependências | Critério verificável |
|---|---|---|---|---|---|
| AT-001 | 0.4.1 | P0 | Inventário baseline e ADRs | nenhuma | CI atual, decisões e limites registrados |
| AT-002 | 0.4.1 | P0 | Paths/scopes/adaptador V2 | 001 | fixtures root/XDG/Windows/WSL; sem escape de path |
| AT-003 | 0.4.1 | P0 | CLI preflight e defaults | 002 | plano inválido não escreve; non-TTY seguro |
| AT-004 | 0.4.1 | P0 | Locks/concorrência/recovery básico | 002 | lock ativo preservado; interrupção detectada |
| AT-005 | 0.4.1 | P0 | CI Node/OS e smoke tarball | 002,003 | mínimo Node e LTS; três OS verdes |
| AT-006 | 0.5.0 | P0 | Schemas + catálogo normalizado | 001,002 | IDs e tipos validados; pin/dep inválidos rejeitados |
| AT-007 | 0.5.0 | P0 | Manifesto/lock/state e migration | 006 | v0.4 skills importadas; v0.3 não adotadas |
| AT-008 | 0.5.0 | P0 | Resolver DAG e perfis | 006,007 | ciclo/conflito/optional/refcounts testados |
| AT-009 | 0.5.0 | P0 | Plano/diff/exit codes/JSON | 003,008 | determinístico; dry-run sem write/network |
| AT-010 | 0.5.0 | P0 | Journal e executor | 004,009 | failure injection; recovery e CAS |
| AT-011 | 0.5.0 | P0 | init, list, search, status | 007,009 | manifest válido; status managed/external |
| AT-012 | 0.5.0 | P0 | lifecycle skills e ownership | 010,011 | add/remove/update somente gerenciados |
| AT-013 | 0.5.0 | P0 | lifecycle plugins e hooks | 010,011 | entrada exata preservada; hook modificado não apagado |
| AT-014 | 0.5.0 | P0 | lifecycle MCPs | 010,011 | remoto disabled; local isolado; sem token |
| AT-015 | 0.5.0 | P0 | lifecycle tools | 010,011 | ferramenta externa não removida; reversibilidade declarada |
| AT-016 | 0.5.0 | P0 | export/import/frozen | 007,010,012-015 | dois HOME reproduzidos; secret canary ausente |
| AT-017 | 0.5.0 | P1 | outdated/update controlado | 008,010,012-015 | versão nova só após aprovação; lock frozen íntegro |
| AT-018 | 0.5.0 | P0 | rollback básico e gate | 010,012-016 | alteração própria revertida; drift bloqueado |
| AT-019 | 0.6.0 | P0 | Threat model e trust policy | 006,010 | allow/deny/review e ataques testados |
| AT-020 | 0.6.0 | P0 | Segurança de sources/archive/subprocess | 019 | traversal/symlinks/zip bomb/secret redaction |
| AT-021 | 0.6.0 | P1 | audit, SBOM, advisories, license | 019,020 | relatório distingue desconhecido e verificado |
| AT-022 | 0.6.0 | P0 | rollback/recovery robusto | 018,020 | crash e conflito concorrente testados |
| AT-023 | 0.6.0 | P0 | doctor níveis e runtime checks | 011,014,019 | estados e timeouts validados |
| AT-024 | 0.6.0 | P1 | doctor --fix | 022,023 | plano confirmado; só correções gerenciadas |
| AT-025 | 0.6.0 | P1 | conflitos/sobreposição | 008,023 | cinco pares investigados; evidências registradas |
| AT-026 | 0.7.0 | P1 | fixtures e protocolo benchmark | 023,025 | baseline + asserts + repetição |
| AT-027 | 0.7.0 | P1 | CLI benchmark/report | 026 | JSON/MD, métricas disponíveis, limite de custo |
| AT-028 | 0.7.0 | P1 | revisão de perfis por evidência | 027 | recomendação não reduz qualidade sem aviso |
| AT-029 | 0.8.0 | P0 | contrato adaptadores + contract tests | 006,010,023 | capabilities testadas, V2 regressão verde |
| AT-030 | 0.8.0 | P1 | adaptador Claude Code | 029 | teste real dos recursos declarados |
| AT-031 | 0.8.0 | P1 | adaptador Codex | 029 | preservação TOML e testes declarados |
| AT-032 | 0.8.0 | P1 | adaptador OMP | 029 | upstream e perfis validados |
| AT-033 | 0.8.0 | P2 | Skills.sh packs opcionais | 016,029 | importação com aviso; sem exposição privada |
| AT-034 | 0.9.0 | P0 | docs, changelog, security e UX | 018,021,029 | docs/CLI coerentes, testes de exemplos |
| AT-035 | 0.9.0 | P0 | pipeline release npm beta | 005,020,034 | aprovação OIDC, provenance, allowlist, beta verificado |
| AT-036 | 0.9.0 | P1 | beta E2E em matriz limpa | 035 | smoke real, relatório e bugs priorizados |
| AT-037 | 1.0.0 | P0 | gate RC e release estável | todos P0 e bloqueantes | aprovação humana, npm/tag/CI verificados |
| AT-038 | 1.0.0 | P1 | manutenção e política de atualizações | 037 | PR de catálogo testado, calendário de revisão definido |

Caminho crítico: 001→002→003/004→006→007→008→009→010→012–015→016/018→019/020/022/023→029→034/035→037. Não começar adaptadores completos ou publicação stable antes de resolver fundação de propriedade e transações. O benchmark não deve bloquear correções críticas; pode ser paralelizado após os pré-requisitos.

## 8. UX e comandos futuros

| Comando | Contrato esperado |
|---|---|
| init | cria manifesto sem instalar; --force não sobrescreve sem backup e aprovação |
| install | usa manifesto/lock quando indicado; sem manifesto mantém fluxo compatível 0.4 |
| install --frozen | só aplica lock exato, falha se faltar resolução ou compatibilidade |
| plan / install --dry-run | plano somente leitura, não baixa nem executa terceiros |
| list / status | catálogo vs desejado vs resolvido vs observado |
| search QUERY | busca local primeiro, rede apenas opção explícita |
| add TYPE:ID | preflight, diff, dependências, manifesto/lock e instalação transacional |
| remove TYPE:ID | exclui desejado, remove só managed intacto, dependências compartilhadas protegidas |
| outdated | consulta upstream sem alterações; offline/cache claramente indicado |
| update | atualização proposta por item/lock, aprovação, rollback quando possível |
| export | manifesto/lock sanitizados; --include-external apenas inventário/referência |
| import FILE | valida schema e trust, mostra plano, não executa fonte desconhecida |
| audit | análise local; --online opt-in para consulta de advisories |
| doctor | diagnóstico por nível; --fix exige plano e autorização |
| rollback TX_ID | aplica inversos se fingerprints conferem, sem restaurar mudanças alheias |
| benchmark | fixture controlada; --allow-network e budget explícitos |
| uninstall | compatível com 0.4; remover componentes registrados apenas quando suportado |

Flags comuns: --scope, --target, --project-dir, --skills-dir, --profile, --only, --yes, --dry-run, --json, --offline quando aplicável. --yes confirma ações já especificadas, não bypass de policy. Help documenta diferenças; output JSON não inclui progress bar ou tokens; erros em stderr; exit 0 sucesso (manual reportado conforme política), 1 falha operacional, 2 uso/schema inválido, 3 policy/conflict, 4 partial/needs recovery (contrato a testar e documentar antes de publicar). Requerimento obrigatório manual em frozen retorna falha, não sucesso enganoso.

## 9. Estratégia de testes

- Unit: validação schema, parser, resolução sem rede, grafos, semver, IDs, compatibilidade, normalização Windows/macOS/Linux, redaction, hash, seleção, ownership, state migrations.
- Integração: HOME temporário por teste; fixtures JSONC e TOML, fake executáveis/mcp servers, diretórios com espaço/Unicode, path traversal, symlink/junction, concorrência, crash após cada passo, restore CAS, config preexistente, state drift, archive checksum, lock stale. Não usar ambiente pessoal.
- E2E: pacote npm .tgz de verdade, instalação mínima e por projeto, manifest/lock frozen, export/import em segundo HOME, update/remove e rollback; testes com rede e upstream real explícitos, sem credenciais pessoais. Não executar remote MCP autenticado por padrão.
- Matriz CI: Linux/macOS/Windows, Node mínimo suportado e LTS; arquiteturas verificadas separadamente; WSL smoke dedicado. Mock tests não substituem execução real. CI PR sem segredos de produção e permissões mínimas. Workflow de release separado, protegido.
- Adversarial: fixture com token canary em config/env, maliciosos manifests, package source e arquivo com path escape; assegurar que exports, stdout, logs, tarball e diff não contenham canary.
- Benchmarks: suites isoladas e opt-in; orçamento e métricas transparentes.
- Gate por PR: npm test, Python audit/tests históricos enquanto existirem, schema lint, docs/link check, git diff --check, npm pack --dry-run e revisão de allowlist. Não reduzir cobertura para fazer passar. GitHub Actions green antes de merge.
- Definition of done: acceptance criteria cumpridos com evidência, docs + changelog atualizados, compatibilidade declarada por componente, código revisado, sem segredos nem mutações pessoais, rollback/recovery ou limitação documentada, versão coerente. Não fechar issue sem evidência.

## 10. Segurança operacional e governança

- Branch por issue ou pequeno conjunto dependente; PR com mudanças limitadas. Não implementar fase inteira em um commit. Proteger main com checks, evitar force push. Manter histórico de decisões ADR.
- Criar milestones 0.4.1, 0.5.0, 0.6.0, 0.7.0, 0.8.0, 0.9.0, 1.0.0 após aprovação; labels priority:P0/P1/P2, area:cli/catalog/resolver/security/adapters/testing/docs/release, type:feature/bug/research, blocked. Usar issues existentes quando houver. Dependências citadas nos corpos; número de issue real não inferido.
- Cada issue: objetivo, não escopo, mudanças esperadas, critérios verificáveis, testes, risco, dependências, documentação e evidências. O agente implementador deve ler contexto atual e não copiar segredos.
- Usar ferramentas instaladas com função clara: code review e testes; Semgrep para análise estática, skills de segurança para revisão; Graphify local opcional para navegação/registro de decisões do projeto, sem envio cloud sem autorização. Não tornar Graphify, MCP ou API paga requisito para executar o Toolbox.
- Automatizar documentação: PR exige atualizar docs impactadas, schema examples testados, docs de comandos geradas da definição CLI quando viável, catalog metadata gerada de fonte canônica; CI detecta drift. Roadmap atualizado após cada gate.
- O catálogo é público; nunca incluir tokens, snapshots do HOME, credenciais OAuth, logs de sessão, código de repositório privado ou dados pessoais. Packs compartilháveis devem conter somente materiais autorizados. Licença por fonte.
- Publicar no npm só com autorização específica do mantenedor; commit/push e release não implicam permissão para publicar pacote.

## 11. Indicadores de qualidade propostos

| Indicador | Meta de gate |
|---|---|
| Regressão da CLI | todos os testes obrigatórios verdes |
| Reprodutibilidade | 2 ambientes isolados com mesmo lock e conjunto resolvido; declarar exceções do host/serviços |
| Segurança de dados | zero secret canary em logs/exports/tarball |
| Idempotência | repetir plano aplicado sem novas mutações não necessárias |
| Propriedade | zero remoção/overwrite de componente external em fixtures |
| Rollback | todas as ações declaradas reversíveis recuperadas nos cenários testados |
| Suporte OS | matriz de recursos por OS/arch; nunca confundir CI unitário com integração |
| Diagnóstico | separar presence/config/registration/connection/functional/unknown |
| UX | help e exemplos executáveis; erros com próximo passo |
| Performance | baseline e comparação por tarefa; sem promessa de economia não medida |

## 12. Decisões e riscos em aberto

- Nome npm scoped ainda depende de conta/escopo e disponibilidade no momento da publicação; versão beta e stable precisam de autorização.
- Padrão minimal vs full: proposta minimal para instalação interativa nova e confirmação de full; documentar mudança do comportamento 0.4.
- Versões transitivas de plugins que o host baixa podem não ser controláveis. Provar limites por teste e documentação; não criar falsas garantias.
- Plugins/hook Graphify podem sobrepor interceptações, mas precisam de evidência funcional. Não desativar nenhum no computador original.
- Ferramentas Windows/macOS: CI 0.4 está verde, mas runtime de RTK hooks, Semgrep, navegadores e serviços ainda incompleto. Testar por recurso.
- Formato do catálogo externo, registro de integrações e políticas de trust precisam de ADR antes da implementação. Preferir bibliotecas pequenas e estáveis a reimplementar parsers, semver ou schema validators.
- Roadmap pode ser ajustado após AT-001–005; sem estimativa de duração sem equipe/capacidade conhecida.

## 13. Ordem para começar

1. Roadmap aprovado para execução; milestones e issues publicadas. Validar ADRs e executar AT-001–005 primeiro.
2. Executar 0.4.1 em PRs pequenos e fechar gate. Atualizar matriz de suporte e docs.
3. Implementar AT-006–010, validando schemas, state, resolver, plano e journal ANTES de add/remove de plugins/MCPs/executáveis.
4. Entregar lifecycle por tipo com testes, depois export/import, frozen e rollback.
5. Só então segurança avançada, diagnóstico, benchmarks, adaptadores e publicação. Não adicionar novas ferramentas ao catálogo apenas para aumentar contagem.

## 14. Referências primárias

Consultadas em 2026-12-04; revalidar a versão alvo em cada PR.
- OpenCode V2 config: https://opencode.ai/docs/config/
- Skills: https://opencode.ai/docs/skills/
- Plugins: https://opencode.ai/docs/plugins/
- MCPs: https://opencode.ai/docs/mcp-servers/
- Agent Skills: https://agentskills.io/specification
- Skills.sh packs: https://www.skills.sh/docs/packs
- npm trusted publishing: https://docs.npmjs.com/trusted-publishers/
- npm provenance: https://docs.npmjs.com/generating-provenance-statements/
- Baseline local: docs/install-scopes.md, docs/opencode-v2.md, lib/opencode-v2.mjs, lib/install-options.mjs, catalogs/opencode-v2, tests/npm-toolbox.test.mjs.

## 15. Índice do backlog publicado

[Issues do Agent Toolbox](https://github.com/haimonvieira/agent-toolbox/issues) · [Milestones](https://github.com/haimonvieira/agent-toolbox/milestones). Cada issue possui critérios e referências às dependências.

| ID | Issue | Milestone |
|---|---|---|
| AT-001 | [#5](https://github.com/haimonvieira/agent-toolbox/issues/5) | 0.4.1 |
| AT-002 | [#6](https://github.com/haimonvieira/agent-toolbox/issues/6) | 0.4.1 |
| AT-003 | [#7](https://github.com/haimonvieira/agent-toolbox/issues/7) | 0.4.1 |
| AT-004 | [#8](https://github.com/haimonvieira/agent-toolbox/issues/8) | 0.4.1 |
| AT-005 | [#9](https://github.com/haimonvieira/agent-toolbox/issues/9) | 0.4.1 |
| AT-006 | [#10](https://github.com/haimonvieira/agent-toolbox/issues/10) | 0.5.0 |
| AT-007 | [#11](https://github.com/haimonvieira/agent-toolbox/issues/11) | 0.5.0 |
| AT-008 | [#12](https://github.com/haimonvieira/agent-toolbox/issues/12) | 0.5.0 |
| AT-009 | [#13](https://github.com/haimonvieira/agent-toolbox/issues/13) | 0.5.0 |
| AT-010 | [#14](https://github.com/haimonvieira/agent-toolbox/issues/14) | 0.5.0 |
| AT-011 | [#15](https://github.com/haimonvieira/agent-toolbox/issues/15) | 0.5.0 |
| AT-012 | [#16](https://github.com/haimonvieira/agent-toolbox/issues/16) | 0.5.0 |
| AT-013 | [#17](https://github.com/haimonvieira/agent-toolbox/issues/17) | 0.5.0 |
| AT-014 | [#18](https://github.com/haimonvieira/agent-toolbox/issues/18) | 0.5.0 |
| AT-015 | [#19](https://github.com/haimonvieira/agent-toolbox/issues/19) | 0.5.0 |
| AT-016 | [#20](https://github.com/haimonvieira/agent-toolbox/issues/20) | 0.5.0 |
| AT-017 | [#21](https://github.com/haimonvieira/agent-toolbox/issues/21) | 0.5.0 |
| AT-018 | [#22](https://github.com/haimonvieira/agent-toolbox/issues/22) | 0.5.0 |
| AT-019 | [#23](https://github.com/haimonvieira/agent-toolbox/issues/23) | 0.6.0 |
| AT-020 | [#24](https://github.com/haimonvieira/agent-toolbox/issues/24) | 0.6.0 |
| AT-021 | [#25](https://github.com/haimonvieira/agent-toolbox/issues/25) | 0.6.0 |
| AT-022 | [#26](https://github.com/haimonvieira/agent-toolbox/issues/26) | 0.6.0 |
| AT-023 | [#27](https://github.com/haimonvieira/agent-toolbox/issues/27) | 0.6.0 |
| AT-024 | [#28](https://github.com/haimonvieira/agent-toolbox/issues/28) | 0.6.0 |
| AT-025 | [#29](https://github.com/haimonvieira/agent-toolbox/issues/29) | 0.6.0 |
| AT-026 | [#30](https://github.com/haimonvieira/agent-toolbox/issues/30) | 0.7.0 |
| AT-027 | [#31](https://github.com/haimonvieira/agent-toolbox/issues/31) | 0.7.0 |
| AT-028 | [#32](https://github.com/haimonvieira/agent-toolbox/issues/32) | 0.7.0 |
| AT-029 | [#33](https://github.com/haimonvieira/agent-toolbox/issues/33) | 0.8.0 |
| AT-030 | [#34](https://github.com/haimonvieira/agent-toolbox/issues/34) | 0.8.0 |
| AT-031 | [#35](https://github.com/haimonvieira/agent-toolbox/issues/35) | 0.8.0 |
| AT-032 | [#36](https://github.com/haimonvieira/agent-toolbox/issues/36) | 0.8.0 |
| AT-033 | [#37](https://github.com/haimonvieira/agent-toolbox/issues/37) | 0.8.0 |
| AT-034 | [#38](https://github.com/haimonvieira/agent-toolbox/issues/38) | 0.9.0 |
| AT-035 | [#39](https://github.com/haimonvieira/agent-toolbox/issues/39) | 0.9.0 |
| AT-036 | [#40](https://github.com/haimonvieira/agent-toolbox/issues/40) | 0.9.0 |
| AT-037 | [#41](https://github.com/haimonvieira/agent-toolbox/issues/41) | 1.0.0 |
| AT-038 | [#42](https://github.com/haimonvieira/agent-toolbox/issues/42) | 1.0.0 |

### Decisão AT-005: runtime e distribuição

Node 20 encerrou o suporte em 24/03/2026. A versão 0.4.1 exige Node >=22 e testa as linhas LTS 22.x, 24.x e 26.x (patch mais recente disponível no runner) nos três sistemas. A matriz valida o pacote e operações locais, não certifica todos os componentes terceiros. Publicação npm continua fora desta etapa. Fonte: https://nodejs.org/en/about/previous-releases.
