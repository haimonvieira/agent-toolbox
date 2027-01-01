# Changelog

## Unreleased (0.5.0)

- Perfil `daily` com as skills de uso diário; entram no catálogo `basecoat`, `emil-design-eng` e `php-modernization`, fixadas por commit. MCPs do dia a dia em docs/daily-stack.md.
- Perfil `emil` com as 18 skills de `emilkowalski/skills` (MIT), no mesmo commit; 16 são novas no catálogo e `break-ui` foi atualizada.
- AT-006: catálogo canônico versionado com 206 componentes, schema estrito, projeções V2 e validação de referências.

## 0.4.1

- AT-001: baseline de engenharia, roadmap e ADRs.
- AT-002: resolução de paths e escopos; proteção contra links/junções e descoberta de configuração V2.
- AT-003: preflight antes de mutações, perfil minimal interativo, intenção explícita sem TTY e dry-run local sem subprocessos.
- AT-004: bloqueios cooperativos por recurso, diagnóstico locks e preservação de staging para recuperação manual.
- AT-005: Node.js mínimo 22; matriz CI das linhas LTS 22, 24 e 26 nos três SOs; auditoria exata e smoke do tarball instalado.
- Compatibilidade: Node 20 está EOL. Atualize o runtime antes de usar esta versão. O suporte a componentes externos continua específico de cada plataforma.

## 0.4.0

- Escopos global, projeto e personalizado; perfis e assistente interativo.
- Skills gerenciadas com fingerprints, update/uninstall seguro e CI inicial nos três SOs.

## 0.3.0

- CLI npm/GitHub, catálogo OpenCode V2 com pins, MCPs desabilitados por padrão e inventário de ferramentas, plugins e hooks.
