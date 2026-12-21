# FutTrack

App web offline (PWA) para guardar estatísticas de futebol. Os dados ficam numa base de dados SQLite dentro do browser ([sql.js](https://github.com/sql-js/sql.js)) e não é preciso internet depois da primeira visita.

## Correr localmente

```bash
python3 -m http.server 8000
```

Depois abre http://localhost:8000. É preciso um servidor: abrir o `index.html` diretamente não funciona.

## Base de dados

Tabela `equipas`:

| coluna | tipo | descrição |
|---|---|---|
| `team_id` | INTEGER (chave primária) | identificador da equipa |
| `nome_equipa` | TEXT | nome da equipa |
| `cor_principal` | TEXT | cor principal (`#rrggbb`) |
| `cor_secundaria` | TEXT | cor secundária (`#rrggbb`) |
| `nome_imagem` | TEXT | nome do ficheiro do logotipo |

Tabela `games` (jogos de uma equipa):

| coluna | descrição |
|---|---|
| `game_id` | identificador do jogo |
| `team_id` | equipa (liga a `equipas`) |
| `data` | data do jogo (`AAAA-MM-DD`) |
| `competicao` | nome da competição |
| `nome_adversario` | nome da equipa adversária |
| `cor_principal_adversario`, `cor_secundaria_adversario` | cores do adversário |
| `local` | `casa`, `fora` ou `neutro` |
| `golos_nossos`, `golos_adversario` | resultado |
| `expulsos_nossos`, `expulsos_adversario` | número de expulsões |
| `penaltis_nossos`, `penaltis_adversario` | só preenchidos se o jogo acabou empatado e foi a penáltis |

Tabela `jogadores` (plantel de uma equipa):

| coluna | descrição |
|---|---|
| `id_jogador` | identificador do jogador |
| `team_id` | equipa (liga a `equipas`) |
| `nome_jogador` | nome completo |
| `numero` | número da camisola (0–99, opcional) |
| `nome_foto` | nome do ficheiro da foto |
| `alcunha` | nome mostrado na app; se for NULL mostra-se o nome |

Tabela `jogador_posicoes` (uma linha por posição em que o jogador pode jogar):

| coluna | descrição |
|---|---|
| `id_jogador` | jogador (liga a `jogadores`) |
| `posicao` | `GR`, `DD`, `DC`, `DE`, `ALD`, `ALE`, `MDC`, `MD`, `MC`, `ME`, `MOD`, `MOC`, `MOE`, `PL` |
| `nivel` | 4 = Natural, 3 = Eficiente, 2 = Competente, 1 = Pouco eficaz |

Uma posição sem linha nesta tabela quer dizer que o jogador não joga lá.

Tabela `quadros_taticos`: guarda, para cada equipa (`team_id`), o estado do Tactics board em JSON (formações, posições dos ímanes, nomes dados aos ímanes sem jogador, cores do adversário, posição da bola e desenhos: setas, círculos e quadrados).

O ficheiro SQLite e as imagens dos logotipos são guardados no IndexedDB do browser. Os logotipos são reduzidos para 256×256 px em PNG.

## Estrutura

- `index.html`: página principal
- `css/styles.css`: estilos
- `js/db.js`: base de dados (SQLite + IndexedDB)
- `js/app.js`: arranque e navegação entre ecrãs
- `js/vista-equipas.js`: lista de equipas e criação de equipas
- `js/vista-equipa.js`: página da equipa, últimos jogos e registo de jogos
- `js/vista-plantel.js`: plantel, ficha do jogador e criação de jogadores
- `js/vista-tatica.js`: Tactics board (ímanes que se arrastam)
- `js/posicoes.js`: posições do campo e níveis
- `js/zona-imagem.js`: zona para arrastar imagens (logotipos e fotos)
- `js/util.js`: funções partilhadas
- `sw.js`: service worker (funcionamento offline). Aumenta `VERSAO` sempre que mudares ficheiros.
- `manifest.webmanifest`, `icons/`: instalação como app
- `vendor/`: sql.js 1.17.0 (licença MIT)
