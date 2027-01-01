# Catálogo canônico v1 (AT-006, base da 0.5.0)

O arquivo [catalog-v1.json](../catalogs/catalog-v1.json) é a fonte canônica de componentes e perfis da CLI. O [schema JSON](../schemas/catalog-v1.schema.json) usa JSON Schema draft-07 e Ajv 8.20.0, com validação estrita antes de qualquer operação. A versão do schema (1) é independente da versão da CLI e da versão do catálogo (1.0.0).

A migração preserva os 206 componentes e cinco perfis da v0.4.1 (o catálogo atual soma 209 componentes e seis perfis), inclusive itens manuais, pins, evidências e configurações desabilitadas. Os JSONs em catalogs/opencode-v2 e o README daquele diretório são projeções de compatibilidade, não fontes independentes. A CLI projeta o catálogo validado em memória para continuar utilizando o executor anterior. Nenhum instalador novo foi introduzido nesta tarefa.

## Identidade e estrutura

IDs são estáveis e qualificados por categoria: skill:graphify, mcp:graphify, tool:graphify, hook:graphify e plugin:graphify.opencode são cinco componentes distintos. O runtimeId preserva o identificador nativo do plugin/hook, que pode ser diferente do ID canônico.

| Campo | Finalidade |
|---|---|
| id, category, name | Identidade e nome |
| source | Origem tipada: Git, npm, PyPI, release, bundled, remoto, binário, gerador, externo ou desconhecido |
| install.strategy | Estratégia suportada, com opções específicas e sem campo genérico de shell |
| license | declared com expressão, ou unknown |
| compatibility | Agentes, escopos, plataformas e nível declarado/desconhecido |
| evidence | Nível, detalhe anterior quando disponível e data de registro |
| dependencies | Referências obrigatórias e opcionais |
| conflicts, overlaps | Conflitos e possíveis sobreposições para investigação |
| auth | Nomes de variáveis, nunca valores de credenciais |
| reason | Justificativa para componentes manuais ou somente catalogados |

Exemplo simplificado de um componente incluído:

```json
{
  "id": "skill:incident-response",
  "category": "skill",
  "name": "incident-response",
  "source": {
    "kind": "bundled",
    "path": "mine/incident-response/SKILL.md"
  },
  "install": { "strategy": "bundled-skill" },
  "license": { "status": "declared", "expression": "MIT" },
  "compatibility": {
    "agents": ["shared-skills", "opencode-v2", "claude-code-skills"],
    "scopes": ["global", "project", "custom"],
    "platforms": ["linux", "darwin", "win32"],
    "status": "declared"
  },
  "evidence": { "level": "bundled", "recordedAt": "2026-12-04" },
  "dependencies": { "required": [], "optional": [] },
  "conflicts": [],
  "overlaps": [],
  "auth": { "environment": [], "connection": "not-applicable" }
}
```

## Validação

- Schema estrito, propriedades desconhecidas recusadas, categorias e estratégias tipadas.
- IDs, nomes por categoria e IDs nativos sem duplicidade; referências existentes; sem auto-referências, ciclos (incluindo dependências opcionais), dependência também marcada como conflito ou duplicação required/optional.
- Commits Git completos, versões npm/PyPI exatas, SHA-256 dos assets RTK, caminhos relativos de skills sem traversal, origens e estratégias consistentes.
- MCPs remotos desabilitados; somente HTTPS ou HTTP de loopback para relays locais. URLs não incluem credenciais, query ou fragmento. Cabeçalhos aceitam apenas placeholders de ambiente.
- Campos de instalação desconhecidos e chaves perigosas de protótipo recusados. Metadados de auth devem corresponder aos placeholders reais.
- Perfis referenciam skills existentes. O catálogo não busca dados remotos ao validar.

## Como manter

Edite exclusivamente catalogs/catalog-v1.json. Revise origem, pin, licença e evidência de cada mudança. Use:

```bash
npm ci --ignore-scripts
npm run catalog:generate
npm run catalog:check
npm test
npm run test:package
```

O comando de migração scripts/catalog-v1.mjs --migrate-v2 importa o formato anterior somente se o arquivo canônico ainda não existe; exige que a projeção preserve integralmente as definições anteriores. O check detecta drift de JSONs e da documentação gerada. Novos arquivos de distribuição exigem revisão explícita da allowlist em package.json e tests/package-files.json.

## Evidência e limites

A evidência foi transportada do catálogo 0.4.1; recordedAt indica registro, não data de uma auditoria nova de todos os componentes. Registered não comprova execução funcional. Declared em compatibility não significa suporte certificado para todos os SOs, arquiteturas ou agentes. Os nomes de agentes de skills indicam destino, não adaptadores completos. Licenças não verificadas permanecem unknown; isso não autoriza redistribuição. Overlaps são hipóteses, não incompatibilidades comprovadas. As dependências são metadados iniciais e não representam ainda a resolução completa das transitivas dos pacotes.

Validação estrutural não prova autenticidade da origem nem ausência de vulnerabilidades. Catálogos externos não são aceitos pela CLI como entrada de instalação nesta etapa. A política de confiança e auditoria serão aprofundadas no roadmap. O manifesto, estado, lock portátil, resolver de dependências e journal serão implementados em tarefas subsequentes da 0.5.0. A versão npm permanece 0.4.1 enquanto a 0.5.0 está em desenvolvimento.
