# Baseline de engenharia: Agent Toolbox 0.4.0

**Data:** 2026-12-04
**Referência imutável:** [927086d](https://github.com/haimonvieira/agent-toolbox/commit/927086d89b22def53e2a1c336c6be28cc3c9e835)
**Próxima entrega:** 0.4.1, conforme [roadmap](ROADMAP.md).

Este documento distingue o catálogo, os resultados de testes e as funcionalidades em produção. Não é uma certificação de segurança ou de execução de todos os componentes.

## Inventário e evidências

| Componente | Catálogo | Evidência histórica |
|---|---:|---|
| Skills | 147 | 133 instaladas em ambiente isolado (131 origens fixadas por commit, 2 incluídas); 14 manuais |
| MCPs | 37 | 31 entradas registradas desabilitadas no teste da 0.3.0; 5 pacotes npm locais instalados; conexões autenticadas não verificadas |
| Plugins npm/Git | 10 | Instalação individual testada em OpenCode 2.4.1, IDs registrados; execução funcional não comprovada |
| Hooks | 4 | RTK gerado pelo upstream; Better Design, Graphify local e LGPD permanecem manuais |
| Perfis | 5 | full, minimal, development, design e security |
| Ferramentas | 8 registros | 4 ferramentas de instalação (OpenCode, RTK, Graphify, Browse), 2 pré-requisitos, 1 opcional, 1 apenas catalogada |

O catálogo da CLI é catalogs/opencode-v2. A documentação e inventários históricos da stack pessoal não são fonte de instalação da CLI.

## Evidência de CI

- [Validate OpenCode V2 package](https://github.com/haimonvieira/agent-toolbox/actions/runs/47405807255): success; jobs ubuntu-latest, macos-latest e windows-latest concluídos com sucesso no commit acima; Node 24, testes npm e pack --dry-run.
- [Validate toolbox](https://github.com/haimonvieira/agent-toolbox/actions/runs/47405807209): success; auditoria histórica e testes Python em Linux.
- Suite baseline: 19 testes JavaScript e 33 testes Python. Esses números representam casos distintos, não a soma por plataforma.
- Smoke histórico da 0.4.0: pacote GitHub pinado, instalação de skill de projeto em HOME isolado, sem escrever em store global; assistente PTY testado em Linux; fetch da skill-creator pelo commit fixado e remoção gerenciada verificados.

## Matriz de capacidade atual

| Recurso | Estado comprovado | Limitação |
|---|---|---|
| Escopos global/project/custom | CI de fixtures nos três SOs | Descoberta pelo host precisa de smoke real por escopo |
| Skills compartilhadas, OpenCode, Claude Code | CI de instalação de fixtures nos três SOs | Claude Code target não é adaptador completo |
| MCP remoto | CI de registro em JSONC | Registro não comprova conexão ou autorização |
| MCP local npm | Histórico de instalação em Linux | Binários e dependências nativas em macOS/Windows não comprovados |
| Plugins globais | Instalações isoladas anteriores em Linux | Não implica execução de hooks ou compatibilidade de combinação |
| Plugins de projeto | CI de registro no array plugins | Resolução/carregamento real pelo agente ainda precisa de teste |
| RTK | Binário Linux x64 e gerador testados anteriormente | Assets macOS e Windows x64 têm pins; execução não certificada |
| Semgrep | Caminho uv documentado | Windows nativo manual se ausente |
| WSL2 | Não verificado | HOME e binários devem ser tratados como ambiente Linux separado |

## Dívida técnica prioritária

- A resolução de escopo e descoberta de arquivos não está isolada em adaptador com contract tests.
- Preflight ainda aceita combinações que podem falhar depois de iniciar outra categoria. Dry-run deve ser estritamente read-only, inclusive subprocessos.
- O lock protege skills gerenciadas, mas ainda não gerencia propriedade de plugins, MCPs ou ferramentas; recuperação após interrupção é limitada.
- CI 0.4.0 usa Node 24; o engines declara Node >=20. Falta executar a matriz mínima declarada e smoke de pacote real nos três sistemas.
- A configuração de backup pode conter credenciais preexistentes; não publicar backups nem logs do ambiente real.
- O estado de registro, o estado funcional e a compatibilidade de versões precisam ser evidenciados separadamente.

## Limites de mudança

As tarefas AT-001–005 constituem a fundação. AT-006–010 (schema, resolver, planner, journal) precedem lifecycle geral. Não adicionar novas integrações sem prova de origem e compatibilidade; não publicar npm sem autorização do mantenedor.

Decisões propostas: [ADR-001 Escopo](adr/0001-installation-scope.md), [ADR-002 Fonte canônica](adr/0002-catalog-source.md), [ADR-003 Propriedade](adr/0003-component-ownership.md).
