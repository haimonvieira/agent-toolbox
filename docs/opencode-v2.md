# Agent Toolbox para OpenCode V2

Base verificada em 04/12/2026: OpenCode 2.4.1, Node >=22, Linux/macOS/Windows (suporte por componente; testes reais em Linux). O Toolbox é um instalador explícito: instalar apenas o pacote npm não altera o ambiente do agente.

## Instalar

Antes de publicar, a partir do checkout:

~~~bash
bash install.sh --dry-run
bash install.sh
~~~

Ou, após criar o pacote com npm pack --pack-destination dist:

~~~bash
npx -y ./dist/haimonvieira-agent-toolbox-0.4.1.tgz install
~~~

Instalação diretamente do GitHub:

~~~bash
npx -y github:haimonvieira/agent-toolbox install
~~~

Depois de publicar a versão no registro npm:

~~~bash
npx -y @haimonvieira/agent-toolbox install
~~~

Alternativa para manter a CLI global: npm install -g @haimonvieira/agent-toolbox, seguida de agent-toolbox install. Não há postinstall oculto.

## Escopo e destino

Na v0.4.0 o padrão global das skills é ~/.agents/skills. O usuário escolhe escopo, alvo e perfil no assistente ou via flags. Consulte [Instalação por escopo e plataformas](install-scopes.md) para todos os comandos, limites e lifecycle de skills.

## Comandos disponíveis

| Comando | Resultado |
| --- | --- |
| agent-toolbox list | Lista ferramentas e status |
| agent-toolbox doctor | Inventário local; não comprova conexões ou plugins carregados |
| agent-toolbox install --dry-run | Simula a instalação sem downloads ou escritas |
| agent-toolbox install --only tools,skills | Seleciona categorias |
| agent-toolbox install --only skills --skill skill-creator | Instala uma skill |
| agent-toolbox install --only mcps --mcp graphify | Registra um MCP |
| agent-toolbox install --only plugins --plugin opencode-mem | Instala um plugin V2 |
| agent-toolbox install --only tools --tool rtk | Instala RTK |
| agent-toolbox install --only hooks | Gera hook RTK e informa hooks manuais |

Requisitos: Node.js >=22, npm, Git, curl e tar para RTK. Graphify e Semgrep requerem uv ou, quando suportado, pipx. Adicione ~/.local/bin ao PATH. Não execute como root. Respeite a política de scripts do npm: OpenCode usa o postinstall oficial do pacote @opencode/cli. O instalador não muda políticas globais.

## Organização

A fonte de verdade do instalador está em catalogs/opencode-v2/.

- skills.json: 147 registros (131 origens Git fixadas por commit, 2 skills próprias incluídas, 14 manuais).
- mcps.json: 37 servidores (22 remotos, 5 pacotes npm locais, 1 Semgrep, 1 Browse e 8 dependências externas/manuais).
- plugins.json: 10 pacotes, todos com instalação nativa verificada em OpenCode 2.4.1 e IDs observados na listagem global.
- hooks.json: 4 hooks locais; RTK gerado pelo instalador oficial; os 3 restantes requerem revisão.
- tools.json: OpenCode, RTK, Graphify local, Browse e pré-requisitos; outros itens podem ser apenas catalogados.

As skills são buscadas pelo commit exato; arquivos com symlinks ou caminhos inválidos são rejeitados. Skills já existentes (incluindo caminhos personalizados) são preservadas. A skill LGPD requer acesso autorizado ao repositório; não é redistribuída. Skills sem origem verificável também não são copiadas.

## Credenciais e ativação

Configuração global: ~/.config/opencode/opencode.json(c) ou $XDG_CONFIG_HOME/opencode/opencode.json(c).

O V2 usa mcp.servers e plugins. O Toolbox preserva entradas existentes, não sobrescreve configurações conflitantes e cria backups com permissão restrita antes de escrever. JSONC é aceito; se dois arquivos de configuração existirem simultaneamente, a instalação para e informa o conflito.

Novos MCPs são registrados com disabled: true. Ative individualmente, alterando para false. Para servidores com OAuth, use opencode mcp auth NOME ou /mcps. Para cabeçalhos com token, exporte a variável especificada em mcps.json, com o valor completo do cabeçalho quando necessário. Não coloque tokens no repositório.

Exemplo: export RENDER_AUTHORIZATION="Bearer SEU_TOKEN". No arquivo OpenCode, o valor é referenciado por {env:RENDER_AUTHORIZATION}. Não há preenchimento automático de segredos. Use /connect para cadastrar o provedor de IA.

MCP remoto não é um programa para baixar: é uma conexão HTTPS. MCP local npm é instalado em diretórios de dados separados com versões fixadas e scripts de instalação desabilitados. Alguns servidores podem precisar de etapas adicionais (Chromium para Playwright, extensão do Browse, aplicativo Desktop, módulos nativos). A instalação não testa autenticação nem execução de ferramentas remotas.

## Ferramentas especiais

- RTK 1.3.0: release oficial, verificação SHA-256 antes de instalar em ~/.local/bin. Hook V2 gerado em HOME temporário usando RTK; apenas rtk.ts é copiado para o OpenCode, sem alterar Claude Code. Hooks já existentes são preservados.
- Graphify local: graphifyy==0.9.126; o plugin graphify-opencode@1.1.1 e o MCP remoto são componentes separados. O MCP remoto precisa de autenticação; a instalação não envia código ou memória.
- Browse: @opencode/browse@0.1.5. Execute browse install para concluir a configuração de navegador se necessário.
- Semgrep: versão 1.188.0, por uv se não estiver disponível. A disponibilidade do executável não substitui o teste do servidor MCP.

## Verificação e manutenção

Execute agent-toolbox doctor, opencode --version, opencode mcp list e opencode plugin list. Execute as consultas a partir da pasta pessoal (cd ~). A listagem dentro do repositório retornou vazia, mas a listagem global confirmou os 14 IDs: 10 plugins npm/Git e 4 hooks locais. Não confunda instalação ou configuração com carregamento em execução.

Atualize pins e fontes no [catálogo canônico](../catalogs/catalog-v1.json) após verificar upstream e compatibilidade V2; execute npm run catalog:generate, npm test e npm run test:package. Consulte [schema e manutenção do catálogo](catalog-v1.md). O pacote npm possui allowlist exata verificada por tests/package-files.json. O smoke instala o tarball em consumidor temporário com configuração npm isolada, confere SHA-512, dependências e arquivos, testa a CLI e preservação do HOME. Não inclui snapshots pessoais, .env, caches, backups ou históricos.

Referências oficiais: https://opencode.ai/docs/, https://opencode.ai/docs/config/, https://opencode.ai/docs/mcp-servers/, https://opencode.ai/docs/plugins/, https://opencode.ai/docs/migrate-v1/, https://github.com/vercel-labs/skills, https://github.com/rtk-ai/rtk, https://github.com/Graphify-Labs/graphify e https://github.com/Graphify-Labs/graphify-opencode-plugin.

Instalador multiagente histórico: node bin/agent-toolbox.mjs legacy (somente no checkout). A sincronização histórica também é restrita ao checkout.
