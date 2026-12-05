# 🎬 Mídia Perigosa

App simples para organizar os **filmes, séries e animes** que você quer ver, está vendo ou já viu.

## Funcionalidades

- Adicionar, editar e remover itens
- Tipo: filme, série ou anime
- Status: quero ver, assistindo, concluído ou abandonado
- Nota de 1 a 10
- Episódio atual e total de episódios (séries e animes), com barra de progresso e botão **+1 ep**
- Capa a partir de uma URL de imagem
- Busca por título e filtros por tipo e status
- Dados salvos no seu computador (arquivo `data/midias.json`)

## Requisitos

- [Node.js](https://nodejs.org/) 20 ou mais recente (testado com o Node 24)

Não precisa instalar mais nada: o app não usa bibliotecas externas, então **não é necessário rodar `npm install`**.

## Como rodar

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

Tudo fica em `data/midias.json`, criado automaticamente na primeira vez que você adiciona algo.
Para fazer backup, basta copiar esse arquivo. Ele não é enviado para o Git (está no `.gitignore`).

## Testes

```powershell
npm test
```

## Como funciona (para curiosos)

| Arquivo | O que faz |
| --- | --- |
| `server.js` | Servidor Node que entrega a página e oferece a API `/api/midias` (listar, criar, editar, remover), salvando tudo em JSON |
| `public/index.html` | Estrutura da página |
| `public/style.css` | Visual (tema escuro) |
| `public/app.js` | Lógica da interface: lista, busca, filtros e formulário |
| `test/api.test.js` | Testes automáticos da API |

O servidor só aceita conexões do próprio computador (`127.0.0.1`), então outras pessoas na rede não conseguem acessar seus dados.
