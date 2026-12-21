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

O ficheiro SQLite e as imagens dos logotipos são guardados no IndexedDB do browser. Os logotipos são reduzidos para 256×256 px em PNG.

## Estrutura

- `index.html`: página principal
- `css/styles.css`: estilos
- `js/db.js`: base de dados (SQLite + IndexedDB)
- `js/app.js`: ecrãs e interação
- `sw.js`: service worker (funcionamento offline). Aumenta `VERSAO` sempre que mudares ficheiros.
- `manifest.webmanifest`, `icons/`: instalação como app
- `vendor/`: sql.js 1.17.0 (licença MIT)
