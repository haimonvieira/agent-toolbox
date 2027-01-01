# Stack diária

O que é usado de fato no trabalho do dia a dia, separado do que só está no catálogo. Revisado em 2027-01-01.

Procedência: **declarado**. A lista vem das regras de trabalho e dos registros de projeto, não de contagem de chamadas. Para medir o uso na sua máquina, use o [prompt de mapeamento](prompts/map-ai-stack.md).

## Instalar

```bash
# Skills
npx -y github:haimonvieira/agent-toolbox install --profile daily --only skills

# MCPs (registrados desabilitados no OpenCode; ative e autentique cada um)
for m in graphify refcat better-design playwright hostinger; do
  npx -y github:haimonvieira/agent-toolbox install --only mcps --mcp "$m"
done
```

Acrescente `--dry-run` para conferir antes. No Claude Code, use `--target claude-code` para as skills; os MCPs são configurados no próprio cliente.

## Skills (perfil `daily`)

| Skill | Quando entra |
|---|---|
| `ponytail` | Todo código: a menor mudança que resolve o problema inteiro |
| `systematic-debugging` | Bug ou teste falhando: causa raiz antes da correção |
| `verification-before-completion` | Antes de dizer pronto: rodar e mostrar a evidência |
| `impeccable` | Toda tela: crítica e refinamento |
| `basecoat` | Toda tela: marcação do componente antes de criar do zero |
| `emil-design-eng` | Tela que cria ou muda movimento |
| `php-modernization` | Código PHP novo ou tocado |
| `lgpd-code-review` | Dado pessoal. Instalação manual, sem origem pública no catálogo |

## Coleção do Emil Kowalski (perfil `emil`)

`emil-design-eng` é uma das 18 skills de [emilkowalski/skills](https://github.com/emilkowalski/skills) (MIT). Para instalar todas:

```bash
npx -y github:haimonvieira/agent-toolbox install --profile emil --only skills
```

`animate-expo` é para React Native e `write-swift` para Swift. `review-animations`, que continua no catálogo, foi incorporada pelo autor à `improve-animations`.

## MCPs

| MCP | Para quê |
|---|---|
| `graphify` | Mapa do código, impacto de mudança, testes ligados, memória e revisão de PR |
| `refcat` | Como apps reais resolvem a mesma tela, antes de desenhar |
| `better-design` | Compreensão, estrutura e espaçamento da tela |
| `playwright` | Conferir no navegador, em computador e celular |
| `hostinger` | Publicar em homologação. Alcança a conta toda: produção só com autorização |

GitHub é usado pela CLI `gh`, sem MCP.

## Uso eventual

`semgrep` (varredura de segurança), `cloudflare-api` (DNS e cache) e `mobbin` (referência visual extra).

## Fora da rotina

- **RTK**: avaliado e deixado de fora da rotina em 2026-12-26. Continua no catálogo; os perfis `minimal` e `full` ainda o instalam.
- Conectores de marketing e de publicação em redes sociais.
- O restante do catálogo está disponível, mas não faz parte da rotina.
