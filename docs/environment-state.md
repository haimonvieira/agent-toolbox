# Manifesto, resolução e estado local (AT-007)

A versão 0.5.0 separa o ambiente desejado, a resolução exata e a propriedade local. Nesta etapa os três formatos v1 e as APIs de validação estão disponíveis; a migração é uma operação explícita. O executor 0.4.x continua usando seu registro anterior de skills, até a migração do lifecycle nas tarefas seguintes.

## Arquivos portáteis

### agent-toolbox.json (manifesto)

[Schema do manifesto](../schemas/manifest-v1.schema.json). O documento declara componentes desejados e o contexto, sem comandos arbitrários ou dados pessoais.

```json
{
  "schemaVersion": 1,
  "agent": { "id": "opencode", "version": "2.4.1" },
  "scope": "project",
  "skillTarget": "shared",
  "profile": "minimal",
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

A lista de componentes é explícita. Profile opcional é proveniência da seleção, não uma instrução para expandir novamente a lista. Version e commit opcionais são restrições exatas do catálogo atual. Escopo custom usa binding local separado, nunca um caminho pessoal no manifesto. Esta primeira implementação só aceita OpenCode V2 como agente e mantém as políticas declaradas em false. Essas políticas ainda não controlam o executor legado, nem permitem ativar serviços externos automaticamente.

### agent-toolbox.lock.json (resolução)

[Schema do lock portátil](../schemas/lock-v1.schema.json). Contém schemaVersion, catalogVersion, catalogSha256, manifestSha256 e componentes com ID, origem exata, estratégia, estado de resolução, dependências incluídas e indicador requested. Os assets por plataforma e seus checksums são parte da origem de releases. Skills incluídas no pacote exigem hash da árvore de conteúdo.

A representação de hash ordena chaves dos objetos e não inclui timestamps nem paths pessoais; a ordem de arrays no manifesto é significativa. As entradas resolvidas e referências de dependência são ordenadas. Um lock criado do mesmo manifesto, catálogo e conjunto de resolução, com bytes iguais de conteúdo incluído, é determinístico. Diferenças nos bytes reais de skills, inclusive CRLF/LF, produzem hashes de conteúdo diferentes deliberadamente.

- pinned: Git commit, versão de pacote/release ou hash da skill incluída.
- unversioned: serviço remoto, executável externo ou gerador sem pin próprio.
- manual: componente que exige revisão/instalação manual.

O lock não certifica execução, não instala nada e não congela as transitivas que o host resolve autonomamente. O validador compara fontes e pins com o catálogo confiável fornecido e rejeita divergências. O catálogo atual é o único aceito nesta etapa; suporte a snapshots históricos e instalação frozen são tarefas futuras.

API interna em lib/core/environment-docs.mjs: validateManifest, buildLock, validateLock, validateState e fingerprintDocument. O buildLock recebe IDs já selecionados pelo chamador e verifica o fechamento das dependências obrigatórias, alcançabilidade, conflitos e pins. Ele não escolhe automaticamente dependências: o resolver (AT-008) fará isso. Os comandos init, install por manifesto e export/import serão introduzidos nas etapas próprias.

## Estado local: snapshot de migração

[Schema de estado local](../schemas/state-v1.schema.json). O estado v1 desta tarefa representa exclusivamente um snapshot de migração de skills. Não é uma lista autoritativa para remover ferramentas. Fica em:

```text
<diretório de dados Agent Toolbox>/state/v1/<scopeKey>.json
```

A base atual respeita XDG_DATA_HOME, ou ~/.local/share, inclusive o fallback implementado no Windows. O scopeKey é SHA-256 da identidade do store canônico de skills e do namespace OpenCode; aliases de caminho são normalizados pelo sistema operacional. O documento registra escopo e alvo; um binding diferente para o mesmo store exige revisão. Não é necessário gravar o path absoluto no conteúdo. Embora não tenha credenciais, o snapshot é local e não deve ser compartilhado ou commitado. Não é uma prova criptográfica independente de propriedade: representa o registro anterior observado.

## Migração explícita

Escolha o mesmo escopo e destino usados na instalação anterior. Exemplos:

```bash
agent-toolbox migrate-state --scope global --target shared --dry-run
agent-toolbox migrate-state --scope global --target shared --yes
agent-toolbox migrate-state --scope project --project-dir ./meu-projeto --dry-run
agent-toolbox migrate-state --scope project --project-dir ./meu-projeto --yes
```

O comando dry-run apenas inspeciona. --yes confirma a criação/atualização do snapshot, sem mover ou editar skills e sem sobrescrever o .agent-toolbox-lock.json anterior. O comando respeita o lock de operação da store, revalida a inspeção sob bloqueio, valida o schema e grava com arquivo temporário e publicação atômica; se o conteúdo já for igual, não reescreve o estado. Uma store inexistente não é criada pela migração. Se a plataforma/volume não suportar a publicação segura do arquivo, a operação falha em vez de recorrer a sobrescrita insegura.

| Registro | Propriedade | Health |
|---|---|---|
| Skill registrada pelo lock 0.4.x, hash igual | managed | intact |
| Skill registrada, conteúdo modificado | managed | modified |
| Skill registrada, diretório ausente | managed | missing |
| Skill registrada, caminho inseguro ou ilegível | managed | unverified |
| Skill encontrada sem registro, inclusive 0.3.0 | external | present/unverified |

Um item modificado, ausente ou não verificado nunca se torna seguro para remoção apenas por estar no snapshot. Links simbólicos/junções não são seguidos para calcular fingerprints. Um lock malformado, formato futuro, estado existente inválido, binding diferente ou operação concorrente causa recusa segura. A migração não adota automaticamente nenhum item externo. Uma reexecução reflete o lock anterior vigente: se o registro de ownership foi retirado, o snapshot não preserva uma falsa atribuição de propriedade. Se toda a store desaparecer, o snapshot existente é preservado para revisão.

A migração não instala, atualiza, remove nem ativa plugins, MCPs ou ferramentas. O estado de lifecycle geral, refcounts, adoção explícita, journal e rollback serão adicionados em tarefas posteriores, sem confundir este snapshot com prova de ownership de outros tipos.

## Validação

```bash
npm test
npm run test:package
```

Os testes usam ambientes temporários: integridade do lock, campos desconhecidos, conflitos e dependências, determinismo, fingerprints, migração de registros 0.4.x, itens 0.3 sem registro, drift, links/junções, lock ativo/desconhecido e reexecução idempotente. O pacote inclui os schemas e módulos de migração, mas não inclui snapshots locais.
