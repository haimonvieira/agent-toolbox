# ADR-001: Escopo da instalação e fronteiras por agente

**Status:** proposta para adoção na 0.4.1 (AT-002/AT-003).
**Contexto:** a 0.4.0 oferece global, project e custom, com targets shared, opencode e claude-code. A escolha do destino não deve alterar escopos alheios.

## Decisão proposta

- Global significa o usuário atual. Shared usa o store .agents/skills; targets específicos usam diretórios nativos documentados. XDG_CONFIG_HOME é respeitado para OpenCode.
- Project usa a raiz real selecionada. Custom é skills-only e registra a descoberta apenas quando há suporte nativo e autorização. Não instalar executáveis globais por escopo project.
- Resolver paths em módulo puro e injetável; adaptador OpenCode descobre configuração e precedência. Ambiguidade, symlink/junction que escape da raiz e arquivo inválido causam recusa segura.
- Não impor um layout universal a outros agentes. Claude Code target atual é apenas destino de skills. Adaptadores completos entram após o contrato de capacidades.
- Validar com fixtures por sistema operacional e smoke real do host. Preservar comportamento existente até documentar alterações de compatibilidade.

## Consequências

Mais testes de path e resolução, mas menor risco de alterações globais acidentais. Pode ser necessário solicitar escolha explícita para configs ambíguas. Não substituir caminhos pessoais existentes automaticamente.

## Alternativas rejeitadas

Instalar tudo em store global sem seleção; criar symlinks automáticos entre todos os agentes; assumir o mesmo formato de configuração para V1 e V2.
