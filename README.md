# 🎬 Mídia Otaku

App simples para organizar os **filmes, séries, animes e conteúdo adulto** que você quer ver, está vendo ou já viu, e os seus **wallpapers**.

## Funcionalidades

- Adicionar, editar e remover itens, escolhendo os vídeos direto na janela do Windows
- Tipo: filme, série, anime, hentai ou NSFW, cada um com seus gêneros sugeridos
- Status: quero ver, assistindo, concluído ou abandonado
- Nota de 1 a 100
- Episódio atual e total de episódios (séries e animes), com barra de progresso e botão **+1 ep**
- Capa a partir de uma URL de imagem, ou pelo botão **🔎 Buscar capa** (procura no AniList e no TVmaze;
  só o título é enviado, e só quando você clica)
- Busca por título e filtros por tipo, status e gênero
- **Prateleiras** por categoria (Assistindo, Quero ver, Maiores notas, um por gênero...), ou grade e lista
- **Destaque "Continuar assistindo"**: um clique e o próximo episódio começa, de onde você parou
- **Página da obra**: clique na capa para ver os episódios (✓ vistos, "parou em 12:34", duração),
  marcar episódios como vistos e escrever suas anotações
- **📊 Estatísticas**: tempo assistido, sequência de dias, gênero favorito e gráfico da semana
  (conta o que for assistido pelo app)
- **Assistir os vídeos baixados no seu PC direto no app** (galeria com miniaturas e player com
  **pular abertura**, **modo cinema** e atalhos de teclado; aperte **?** para ver os atalhos)
- **Playlists no estilo streaming**: capa em mosaico, **Minha lista** (um clique em **＋ Lista** no cartão
  ou na página da obra), tocar em ordem ou no **🔀 Aleatório**, e arrastar para mudar a ordem
- Dados salvos no seu computador (arquivo `data/midias.json`)

## Assistir vídeos do seu PC

1. Clique em **⚙ Configurações** e depois em **🔎 Procurar vídeos no PC todo**: o app procura em todos
   os discos (C:, D:, HDs externos...), mostra as pastas onde achou vídeos e você marca quais quer.
   Também dá para adicionar uma pasta pelo caminho ou tirar uma pasta da lista. Subpastas também são lidas.
   (Pastas do Windows, de programas e de jogos são ignoradas na busca.)
2. Abra a **🎞️ Galeria de vídeos** para ver tudo o que tem na pasta. Dá para assistir qualquer vídeo,
   assistir uma pasta inteira em sequência, ou clicar em **+ Criar item com a pasta**
   (ótimo para uma temporada de anime: cada vídeo vira um episódio).
3. Ou, ao adicionar/editar um item, clique em **📂 Escolher vídeos no PC** (ou **📁 Escolher pasta inteira**):
   abre a janela normal do Windows e você escolhe os episódios direto, sem procurar numa lista.
   Se o título estiver vazio, o app sugere um a partir do nome da pasta (sem as tags tipo [Grupo] e (1080p)),
   e a pasta escolhida entra sozinha nas suas pastas de vídeos.
4. No cartão do item, clique no **▶** da capa para assistir direto, ou na capa para abrir a página da obra
   e escolher o episódio. Séries e animes começam no próximo episódio que você ainda não viu; ao terminar
   um episódio, o progresso avança sozinho e o próximo começa.

Formatos: **MP4** e **WebM** funcionam sempre. **MKV** funciona na maioria dos casos no Chrome/Edge,
mas depende do codec do arquivo. AVI e WMV não são suportados pelos navegadores.

Os vídeos **não são copiados nem movidos**: o app só lê os arquivos onde eles já estão.
Remover um item do app não apaga nenhum vídeo.

## Wallpapers

Em **⚙ Configurações** → **Pastas de wallpapers**, escolha a pasta com suas imagens (JPG, PNG, BMP ou WebP).
Na aba **🖼️ Wallpapers**, clique numa imagem para ver em tamanho grande e em **🖥️ Definir** para
transformá-la no wallpaper do Windows na hora. Wallpapers animados não são suportados.

## Esconder o conteúdo adulto

Em **⚙ Configurações**, desmarque **Mostrar conteúdo adulto no app**: somem de todo o app os itens do tipo
Hentai e NSFW, os vídeos ligados a eles e os vídeos e wallpapers em pastas com "hentai", "nsfw", "porn" ou
"+18" no nome. Marque de novo para ver tudo. Nada é apagado.

## Como baixar e instalar (Windows)

1. Instale o **[Node.js](https://nodejs.org/)** (versão "LTS", 20 ou mais recente). É só avançar no instalador.
2. Aqui no GitHub, clique no botão verde **Code** → **Download ZIP**.
3. Antes de extrair: clique com o botão direito no ZIP → **Propriedades** → marque **Desbloquear** → **OK**.
   (Assim o Windows não reclama dos scripts que vieram da internet.)
4. Extraia o ZIP para um lugar fixo, por exemplo `C:\Users\SeuNome\Midia-Otaku`.
   Não use o app de dentro do ZIP nem da pasta Downloads, se você costuma limpá-la.
5. Na pasta extraída, clique com o botão direito em `criar-atalho.ps1` → **Executar com o PowerShell**.
   Isso cria o atalho **Midia Otaku** na Área de Trabalho e no Menu Iniciar.
6. Abra pelo atalho. Na primeira vez, vá em **⚙ Configurações** → **🔎 Procurar vídeos no PC todo**.

Para atualizar depois: baixe o ZIP de novo e extraia **por cima** da pasta antiga.
A pasta `data` (sua lista, notas e playlists) não vem no ZIP, então ela não é apagada.

## Requisitos

- [Node.js](https://nodejs.org/) 20 ou mais recente (testado com o Node 24)
- Windows 10 ou 11 para o atalho (o servidor em si também roda em Linux e macOS com `npm start`)

Não precisa instalar mais nada: o app não usa bibliotecas externas, então **não é necessário rodar `npm install`**.

## Como rodar

### Como um aplicativo (recomendado)

Use o atalho **Mídia Otaku** na Área de Trabalho. O app abre numa janela própria
(sem barra de endereço e sem a janela preta), com ícone na barra de tarefas.
Quando você fecha a janela, o app se desliga sozinho depois de alguns minutos.

Para criar o atalho (se ele ainda não existir), clique com o botão direito em `criar-atalho.ps1`
e escolha **Executar com o PowerShell**. Depois, dá para fixar o app na barra de tarefas:
abra o app, clique com o botão direito no ícone dele na barra de tarefas → **Fixar na barra de tarefas**.

> Por baixo, o atalho usa o Microsoft Edge (que já vem no Windows) no modo "aplicativo".

### Com a janela do servidor visível

Dê **dois cliques em `iniciar.bat`** na pasta do app. Uma janela preta vai abrir (é o servidor) e o navegador abre sozinho em <http://localhost:3000>.
Deixe a janela preta aberta enquanto usa o app; para fechar o app, feche essa janela.

> ⚠️ Não abra o arquivo `public/index.html` direto: sem o servidor rodando, o app não consegue adicionar nem salvar mídias (a página mostra um aviso quando isso acontece).

### Pelo PowerShell

1. Abra o PowerShell na pasta do projeto.
2. Rode:

   ```powershell
   npm start
   ```

3. Abra no navegador: <http://localhost:3000>
4. Para parar o app, volte ao PowerShell e pressione `Ctrl+C`.

Para usar outra porta (por exemplo, 8080):

```powershell
$env:PORT = 8080; npm start
```

## Onde ficam os dados

Tudo fica na pasta `data/`: `midias.json` (seus itens), `playlists.json`, `config.json`
(pastas de vídeos e se o hentai aparece), `historico.json` (tempo assistido, para as Estatísticas)
e a pasta `miniaturas` (fotos dos vídeos da Galeria; pode apagar, elas são refeitas sozinhas).
Para fazer backup, basta copiar essa pasta.
Ela não é enviada para o Git (está no `.gitignore`).

A cada gravação, o app guarda a versão anterior de cada arquivo como `.bak`. Se um arquivo estragar
(por exemplo, se o PC desligar no meio da gravação), o app volta sozinho para essa cópia e guarda
o arquivo estragado ao lado, com `estragado` no nome.

> Notas antigas, da época em que a escala era de 1 a 10, são convertidas sozinhas para a escala nova na primeira vez que o app abre (7 → 70).

## Testes

```powershell
npm test
```

## Como funciona (para curiosos)

| Arquivo | O que faz |
| --- | --- |
| `abrir-app.ps1` | Usado pelo atalho: liga o servidor escondido e abre o app numa janela própria |
| `criar-atalho.ps1` | Cria o atalho na Área de Trabalho e no Menu Iniciar |
| `iniciar.bat` | Alternativa: liga o servidor numa janela visível e abre o navegador |
| `server.js` | Servidor Node que entrega a página, oferece a API `/api/midias` (listar, criar, editar, remover), lista os vídeos da pasta (`/api/videos`) e transmite os vídeos (`/video`) |
| `public/index.html` | Estrutura da página |
| `public/style.css` | Visual (tema escuro) |
| `public/app.js` | Lógica da interface: lista, busca, filtros, formulário, galeria e player |
| `test/api.test.js` | Testes automáticos da API |

O servidor só aceita conexões do próprio computador (`127.0.0.1`), então outras pessoas na rede não conseguem acessar seus dados nem seus vídeos.
O app também só entrega arquivos de vídeo que estejam dentro das pastas de vídeos escolhidas.
Sites da internet também não conseguem usar o app escondido: o servidor recusa pedidos que vêm de outros sites,
não deixa o app ser aberto dentro de outra página e não deixa outros sites embutirem seus vídeos, capas ou dados.
