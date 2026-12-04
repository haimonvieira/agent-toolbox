# ADR-003: Propriedade, estado e alterações reversíveis

**Status:** fundação de formatos e migração implementada na AT-007; journal e lifecycle aguardam AT-010 e tarefas seguintes. Consulte [documentação](../environment-state.md).
**Contexto:** a 0.4.0 mantém lock com fingerprints para skills, sem controle equivalente dos outros componentes.

## Decisão proposta

- Separar manifesto portátil, lock de resolução, inventário observado, estado local de ownership e journal de transações.
- Estados de propriedade: managed, adopted (consentimento explícito com evidência) e external. Ausência de registro nunca implica propriedade.
- Migrar registro de skills da 0.4.0 sem mover conteúdo. Instalações 0.3.0 sem lock permanecem externas. Proteger componentes compartilhados com dependências ativas.
- Antes de escrever, registrar plano, precondições e fingerprints. Preservar propriedades alheias em config; revalidar antes de aplicar ou reverter. Se houver drift, recusar automaticamente.
- Journal e compensação antes de expandir comandos mutantes. Sistemas externos podem não suportar rollback; declarar reversibilidade por ação e não prometer atomicidade entre agentes/npm/uv.
- Exportar somente referências e dados permitidos. Backups e estado local podem conter informação sensível e ficam fora do Git e do pacote.

## Consequências

Maior rigor em lifecycle e recuperação. Remoção pode exigir revisão manual quando o usuário modificou uma ferramenta. Gerenciamento completo dependerá de testes por tipo de componente.

## Alternativas rejeitadas

Sobrescrever ou remover todos os componentes com nome conhecido; usar um único lock como prova de instalação; restaurar arquivo completo sobre alterações legítimas do usuário.
