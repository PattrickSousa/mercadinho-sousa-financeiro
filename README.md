# Mercadinho Sousa — Controle Financeiro

Aplicativo PWA simples para registrar entradas, saídas, fiados e pagamentos, com armazenamento local via IndexedDB.

## Arquivos
- `index.html`: estrutura das telas e formulários.
- `styles.css`: visual responsivo.
- `app.js`: lógica e banco de dados local IndexedDB.
- `manifest.webmanifest`: configuração instalável.
- `service-worker.js`: cache dos arquivos para abrir offline depois do primeiro acesso.
- `icon.svg`: ícone do aplicativo.

## Como testar
1. Envie os arquivos para um repositório GitHub.
2. Ative GitHub Pages nas configurações do repositório (branch `main`, pasta `/root`).
3. Abra o endereço HTTPS publicado no celular ou computador.
4. No Android/Chrome, use o menu do navegador e escolha **Instalar app** ou **Adicionar à tela inicial**.

Também pode abrir em um servidor local de desenvolvimento. Para o Service Worker e instalação PWA, use `localhost` ou HTTPS.

## Dados e privacidade
Os registros ficam no IndexedDB do navegador, neste dispositivo e na origem/site utilizado. Não há sincronização automática entre dispositivos. O backup exporta um arquivo JSON; restauração adiciona os dados do arquivo aos dados locais existentes, substituindo registros que tenham o mesmo ID.

**Importante:** faça backups regulares. Limpar os dados do site/navegador pode apagar o banco local. O cache offline é ativado depois que os arquivos são carregados pela primeira vez com conexão.

## Escopo desta primeira versão
- Entradas e saídas com descrição, data, valor e observação.
- Fiados com nome, valor, data e vencimento opcional.
- Pagamentos totais ou parciais, data e nome de quem pagou.
- Histórico de pagamentos por fiado.
- Filtros e resumo financeiro.
- Exportação e importação de backup.
