# ADR-002: Fonte canônica do catálogo e evidência

**Status:** adotado na implementação AT-006, sujeito ao gate de CI. Consulte [catálogo v1](../catalog-v1.md).
**Contexto:** a CLI moderna lê catalogs/opencode-v2, enquanto o repositório mantém inventários, perfis e scripts históricos.

## Decisão proposta

- A CLI lê um catálogo declarativo versionado, com IDs estáveis por categoria, origem, pin, licença, compatibilidade, dependências, método de instalação e evidência.
- Manter importador do layout 0.4.0; separar catálogo público de inventário observado localmente. Não copiar tokens, caminhos pessoais ou conteúdos privados para metadados.
- Catálogo indica evidência de instalação, configuração, registro, conexão e execução separadamente. Componentes sem origem verificável continuam manual/unknown.
- Manifesto define estado desejado; lock fixa resolução; ambos são diferentes de estado observado. Não usar metadados de inventário histórico como evidência de portabilidade.
- CI rejeita IDs duplicados, pins inválidos, referências ausentes, schema inválido e divergência entre docs geradas e fonte.

## Consequências

Migração explícita e schema versionado; maior facilidade de auditoria. Pins de plugins resolvidos pelo host podem não fixar todas as transitivas. Declarar esse limite.

## Alternativas rejeitadas

Manter catálogos concorrentes com autoridade equivalente; inferir upstream pelo nome; declarar um plugin funcional apenas por constar na listagem.
