# FutTrack

App offline para guardar estatísticas de futebol. Os dados ficam numa base de dados SQLite ([sql.js](https://github.com/sql-js/sql.js)) e não é preciso internet. Funciona de três maneiras, todas com o mesmo código:

- **App de Windows** (Tauri): os dados são gravados em `Documentos\FutTrack\futtrack.sqlite` a cada alteração, com uma cópia por dia em `Documentos\FutTrack\Cópias` (ficam as últimas 7).
- **App de Android** (Capacitor): os dados ficam na app. Usa "Guardar uma cópia" para os guardar no Drive, por exemplo.
- **No browser** (PWA): os dados ficam no IndexedDB do browser.

Conta (opcional): na página inicial, "A tua conta" permite criar conta, entrar, recuperar a palavra-passe e apagar a conta (Supabase). Com conta, as equipas sincronizam entre aparelhos (as que já existiam podem juntar-se à conta). A partilha entre treinadores está a ser feita; a base de dados está em [`supabase/`](supabase/LEIA-ME.md).

Em todas, a página inicial tem "Guardar uma cópia" e "Abrir uma cópia…". Uma cópia é um ficheiro `.sqlite` com tudo (equipas, jogadores, jogos, tática e imagens), e serve também para passar os dados de um aparelho para outro.

## Instalar as apps

As apps são compiladas pelo GitHub Actions (`.github/workflows/apps.yml`):

- Numa **release** (Releases → Draft a new release, com uma tag como `v1.1.0`): os ficheiros `FutTrack-instalar.exe` e `FutTrack.apk` são anexados à release passados uns 15 minutos. A versão da app é a da tag.
- Em cada pull request e push para o `main`: os ficheiros ficam em Actions → a execução → Artifacts (num zip).

**Windows:** corre o `FutTrack-instalar.exe`. Como o instalador não tem uma assinatura paga, o Windows pode mostrar "O Windows protegeu o computador": carrega em "Mais informações" e depois em "Executar mesmo assim". Uma versão nova instala-se por cima e mantém os dados.

**Android:** abre o `FutTrack.apk` no telemóvel e permite a instalação de apps desta origem.

### Chave de assinatura do Android

O Android só aceita uma atualização se vier assinada com a mesma chave da versão instalada. Sem chave, o GitHub Actions gera um APK de teste com uma chave diferente de cada vez (para atualizar, era preciso desinstalar e perdiam-se os dados). Para criar a chave, uma vez, num PC com Java (`keytool` vem com o Java; no Windows, em PowerShell):

```bash
keytool -genkeypair -v -keystore futtrack.jks -alias futtrack -keyalg RSA -keysize 2048 -validity 10000
```

Usa a mesma palavra-passe para a chave e para o ficheiro. Depois converte o ficheiro para texto:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("futtrack.jks")) | Set-Content futtrack.txt
```

No GitHub, em Settings → Secrets and variables → Actions → New repository secret, cria:

- `ANDROID_KEYSTORE`: o conteúdo de `futtrack.txt`;
- `ANDROID_KEYSTORE_PASSWORD`: a palavra-passe.

Guarda o `futtrack.jks` e a palavra-passe num sítio seguro e não os ponhas no repositório: sem eles não há atualizações para quem já tem a app instalada.

### Compilar no próprio PC (opcional)

- Windows: instala o [Node.js](https://nodejs.org) 24, o [Rust](https://rustup.rs) e corre `npm install` e depois `npm run app:windows` (o instalador fica em `src-tauri/target/release/bundle/nsis`). Para experimentar sem instalar: `npm run app:windows:dev`.
- Android: com o Android Studio instalado, corre `nativo/preparar-android.sh` e abre a pasta `android/` no Android Studio.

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
| `golos_nossos`, `golos_adversario` | resultado (calculado a partir da tabela `eventos`) |
| `expulsos_nossos`, `expulsos_adversario` | número de expulsões (calculado a partir da tabela `eventos`) |
| `penaltis_nossos`, `penaltis_adversario` | só preenchidos se o jogo acabou empatado e foi a penáltis |
| `modo` | `simples` (só o resultado, marcadores e expulsos) ou `detalhado` (com onze e eventos: ao vivo com cronómetro, ou "in depth" depois do jogo, com `relogio.manual` = `true`) |
| `estado` | `em_curso` (jogo ao vivo a decorrer) ou `terminado` |
| `duracao_parte` | minutos de cada parte (45 por defeito) |
| `relogio` | estado do cronómetro em JSON: parte, se está a correr e tempo decorrido. Com `manual: true` é um jogo "in depth": sem cronómetro, o minuto de cada evento escreve-se à mão |
| `formacao` | já não é usada: cada titular guarda o lugar onde foi posto (`lugar` em `eventos`) |

Tabela `eventos` (o que aconteceu em cada jogo):

| coluna | descrição |
|---|---|
| `id_evento` | identificador do evento |
| `id_jogo` | jogo (liga a `games`; apagar o jogo apaga os eventos) |
| `tipo` | `titular`, `suplente`, `golo`, `penalti`, `autogolo`, `falta`, `substituicao`, `canto`, `remate`, `amarelo`, `encarnado`, `intervalo`, `fim_jogo`, `momento` (desde a migração 11) |
| `equipa` | `nossa` ou `adversario` (vazio no intervalo e no fim de jogo) |
| `participante1` | jogador do plantel: quem marcou, bateu o penálti, rematou, fez a falta, viu o cartão, saiu, ou o titular/suplente |
| `participante2` | jogador do plantel: quem assistiu, quem entrou, quem sofreu a falta ou o penálti, ou quem cometeu o penálti do adversário |
| `posicao` | no `titular`, a posição onde começou; na `substituicao`, a posição que o jogador que entra ocupa |
| `minuto`, `minuto_extra` | minuto do evento; 45+2 fica `minuto` 45 e `minuto_extra` 2. Vazio quando não se sabe |
| `segundo` | segundo (0–59) dentro do minuto, do cronómetro dos jogos ao vivo. Não aparece na app; serve para ordenar eventos do mesmo minuto e para o vídeo saltar para o segundo certo. No in depth também se pode escrever |
| `descricao` | só no `momento`: uma descrição curta (até 140 caracteres) de um lance a rever na análise de vídeo |
| `resultado` | no `penalti`: `golo`, `falhado` ou `defendido`; no `remate`: `baliza` ou `fora` (um remate à baliza conta também como remate; golos e penáltis marcados ou defendidos contam como remates à baliza) |
| `lugar` | só no `titular`: número do lugar da grelha onde o jogador foi posto, de 1 a 24 (ver abaixo); a `posicao` é a desse lugar |

Os jogadores do adversário não estão no plantel, por isso os eventos do adversário não têm `participante1`; na falta e no penálti do adversário, `participante2` pode ser o nosso jogador que sofreu a falta ou cometeu o penálti. Um `penalti` com `resultado` = `golo` conta como golo. Os eventos `suplente` dizem quem foi convocado para o banco; só esses aparecem nas substituições. Um `autogolo` com `equipa` = `nossa` é um golo para o adversário. Na app, o autogolo regista-se dentro do botão Golo ("Que golo foi?"): o Golo de uma coluna é sempre a favor dessa equipa, por isso um autogolo escolhido na coluna da nossa equipa fica com `equipa` = `adversario`. No in depth, o intervalo também se regista (um só, com minuto e segundo). Um segundo amarelo regista também um `encarnado`.

As alterações à estrutura de bases de dados já existentes estão em `MIGRACOES` (em `js/db.js`) e usam `PRAGMA user_version`. Na versão 1, os golos e expulsões dos jogos antigos foram convertidos em eventos sem jogador e sem minuto. Na versão 2, a tabela `eventos` foi refeita para aceitar `penalti` e `suplente` e ganhou a coluna `resultado`, e `games` ganhou `formacao`. Na versão 4, a tabela `eventos` foi refeita para o `resultado` aceitar também `baliza` e `fora` nos remates (os remates antigos ficam sem resultado). Na versão 5, os titulares passaram a guardar o número do lugar (`lugar`, de 1 a 24) em vez de `pos_x` e `pos_y` (os onzes antigos foram convertidos para o lugar mais perto) e foi criada a tabela `tatica`. Na versão 6, os logotipos e as fotos passaram do IndexedDB para a tabela `imagens` (`nome`, `tipo`, `dados`), para tudo ficar num só ficheiro. Na versão 7 (sincronização), `equipas`, `jogadores`, `games` e `eventos` ganharam `uid` (UUID, o id usado no servidor), `equipas` ganhou `nuvem`, `na_nuvem` e `papel`, e foram criadas `sync_fila` (o que falta enviar), `sync_apagados`, `sync_cursor` e `sync_meta`, preenchidas por triggers. Na versão 8, `sync_imagens` (imagens que já estão na nuvem) e `sync_imagens_apagar` (a apagar do servidor). Na versão 9 (várias táticas), os titulares ganharam `lugar_sem_bola` e `funcao` (nos jogos antigos o sem bola fica vazio e conta como igual ao com bola) e foi criada `taticas_perfil`. Na versão 3, `eventos` ganhou `pos_x` e `pos_y`: o onze deixa de ter formações predefinidas: escolhe-se um jogador e carrega-se num dos lugares da grelha (5 por linha, como no Football Manager), que ficam com a cor do nível do jogador nessa posição (cinzento se não a joga).

As estatísticas dos jogadores (separador Plantel e ficha do jogador) são calculadas a partir dos eventos em `js/estatisticas.js`. Os minutos jogados só contam nos jogos in depth terminados e não incluem a compensação.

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

Os 24 lugares da grelha (em `js/lugares.js`), de cima (ataque) para baixo:

| lugares | posições |
|---|---|
| 1–3 | PL, PL, PL |
| 4–8 | MOE, MOC, MOC, MOC, MOD |
| 9–13 | ME, MC, MC, MC, MD |
| 14–18 | ALE, MDC, MDC, MDC, ALD |
| 19–23 | DE, DC, DC, DC, DD |
| 24 | GR |

Tabela `tatica` (a tática de cada equipa, no máximo 11 jogadores; separador Tática):

| coluna | descrição |
|---|---|
| `team_id` | equipa |
| `id_jogador` | jogador (um jogador só aparece uma vez na tática da equipa) |
| `lugar_com_bola` | lugar (1 a 24) quando temos a bola |
| `lugar_sem_bola` | lugar (1 a 24) quando o adversário tem a bola |
| `funcao` | o que o jogador tem de fazer, texto livre até 300 caracteres |

Cada jogador da tática tem lugar com bola e sem bola. Dois jogadores não podem ter o mesmo lugar com bola, nem o mesmo lugar sem bola. Apagar uma equipa (botão do caixote no cabeçalho) apaga também os jogadores, jogos, tática, quadro e imagens dela. Um trigger (`tatica_maximo_11`) não deixa a tática passar de 11 jogadores.

**Várias táticas.** A tática da página Tática é sempre a última que se mexeu: ao começar um jogo in depth, a do onze desse jogo passa a ser a da equipa (com bola, sem bola e funções), e o onze de um jogo novo começa com ela. Cada jogo guarda a sua nos titulares (`eventos`: `lugar` = com bola, `lugar_sem_bola`, `funcao`). Duas táticas são iguais quando têm os mesmos pares lugar com bola → lugar sem bola (os jogadores e as funções não contam): `assinatura()` em `js/taticas.js`. As táticas usadas por uma equipa (`taticasUsadas()`) calculam-se a partir dos jogos, agrupadas pela assinatura, com vitórias, empates e derrotas.

Tabela `taticas_perfil` (táticas guardadas com nome; de quem usa a app, para todas as equipas, sem jogadores): `id_tatica`, `uid`, `nome`, `linhas` (JSON: até 11 `{ com, sem, funcao }`) e `conta` (a conta a que pertence; vazio se ainda só está no aparelho). Guardar uma tática igual a uma já guardada muda o nome e as funções dessa. Ao carregar uma tática guardada numa equipa, quem já está num lugar com bola que existe nela fica lá, os outros vão para o lugar livre mais perto e os que sobrarem são preenchidos com o melhor do plantel para cada posição (`aplicarModelo()`).

Os guarda-redes Naturais (nível 4 em GR) usam sempre o equipamento de guarda-redes, em todos os ecrãs.

Tabela `quadros_taticos`: guarda, para cada equipa (`team_id`), o estado do Tactics board em JSON (formações, posições dos ímanes, nomes dados aos ímanes sem jogador, cores do adversário, posição da bola e desenhos: setas, linhas, círculos e quadrados). A formação `ultimo` põe o onze do último jogo in depth nos lugares onde jogou, e `tatica` usa a tática da equipa. O `modo` diz o momento do jogo: `padrao` (cada equipa no seu meio-campo), `atacar` (a nossa equipa sobe com os lugares com bola e o adversário defende) ou `defender` (a nossa equipa recua com os lugares sem bola e o adversário ataca).

As imagens (logotipos e fotos) ficam na tabela `imagens`, dentro do ficheiro SQLite. Os logotipos são reduzidos para 256×256 px em PNG.

## Estrutura

- `index.html`: página principal
- `css/styles.css`: estilos
- `js/db.js`: base de dados (SQLite + IndexedDB)
- `js/app.js`: arranque e navegação entre ecrãs
- `js/vista-equipas.js`: lista de equipas, criação e edição de equipas (o lápis no cabeçalho da equipa)
- `js/vista-equipa.js`: página da equipa, últimos jogos e registo de jogos (simples, in depth ou ao vivo). O diálogo nunca faz scroll: só as listas (marcadores, plantel) rolam
- `js/vista-jogo.js`: ecrã de um jogo: marcador compacto, cronómetro, botões de eventos e três secções (onze com golos, assistências, substituições e cartões; cronologia, que depois do jogo só mostra golos, penáltis, cartões, substituições, intervalo e fim de jogo; estatísticas, com remates e remates à baliza), em separadores no telemóvel
- `js/eventos.js`: tipos de evento, ícones e minutos (45+2)
- `js/estatisticas.js`: estatísticas de cada jogador (jogos, minutos, golos, assistências, faltas, cartões…)
- `js/formacoes.js`: formações do Tactics board
- `js/lugares.js`: os 24 lugares da grelha (números de 1 a 24)
- `js/escolha-onze.js`: grelha para pôr jogadores nos lugares (escolha do onze de um jogo)
- `js/campo-onze.js`: onze inicial no ecrã do jogo, com símbolos de golos, assistências, substituições e cartões
- `js/i18n.js` e `js/idiomas/en.js`, `es.js`: idiomas (português, inglês, espanhol). O código continua com os textos em português; os dicionários usam esse texto como chave (com `{n}` para números e `{x}`, `{y}`, `{z}` para texto) e um MutationObserver traduz tudo o que aparece no ecrã, mais os avisos (`alert`/`confirm`/`prompt`). Textos montados a partir de várias partes usam `t()`; letras com vários sentidos usam chaves com contexto (`"V@sigla"`, `"C@local"`). As posições ficam guardadas sempre em português e só mudam no ecrã (`pos()`). O idioma escolhe-se no menu do círculo da conta, na página inicial (fica guardado neste aparelho); da primeira vez segue a língua do browser. **Um texto novo no código tem de ir também para os dois dicionários.**
- `js/vista-estatisticas.js`: separador Estatísticas (barra lateral): Resumo (registo, forma e onze habitual), Táticas (as usadas, com jogos e % de vitórias) e Plantel (tabela ordenável: minutos, golos e assistências por 90 min, remates, % à baliza, faltas, cartões…). O onze habitual usa a tática mais usada e, para cada lugar com → sem bola, os minutos de cada jogador com bola nessa posição mais os minutos sem bola na posição de destino (`minutosPorPosicao` e `onzeHabitual` em `js/estatisticas.js`). Não há tabelas próprias: tudo vem dos jogos e eventos.
- `js/taticas.js`: comparar táticas (assinatura), dar-lhes nome (desenho, ex.: 4-1-2-2-1) e pôr uma tática guardada numa equipa
- `js/vista-plano.js`: separador Tática (com «Guardar tática» e «Táticas»: as guardadas e as usadas nos jogos): os campos com bola e sem bola lado a lado e o plantel à direita; arrasta-se um jogador para um lugar (em cima de outro, substitui-o nos dois campos; para o plantel, sai da tática) e carregar num jogador abre a função dele
- `js/vista-plantel.js`: plantel (ordenável por coluna, com destaques ao lado no computador), ficha do jogador e criação de jogadores
- `js/vista-tatica.js`: Tactics board (ímanes que se arrastam; modos padrão, a atacar e a defender)
- `js/posicoes.js`: posições do campo e níveis
- `js/zona-imagem.js`: zona para arrastar imagens (logotipos e fotos)
- `js/util.js`: funções partilhadas
- `sw.js`: service worker (funcionamento offline, só no browser). Aumenta `VERSAO` sempre que mudares ficheiros.
- `js/armazenamento.js`: onde a base de dados é gravada (ficheiro no Windows e no Android, IndexedDB no browser)
- `js/sync.js`: sincronização com o Supabase (envia a fila, recebe o que mudou desde a última vez, traduz ids locais para UUID; corre depois de cada alteração, a cada 30 s e quando volta a rede). Os logotipos e as fotos vão para o Storage do Supabase (balde privado `imagens`, em `<uid da equipa>/<nome>`)
- `js/nuvem.js`: ligação ao Supabase (URL e chave pública do projeto, conta, mensagens de erro em português)
- `js/vista-conta.js`: secção "A tua conta" e a janela de entrar, criar conta, confirmar o email, recuperar a palavra-passe e gerir a conta
- `vendor/supabase.js`: biblioteca oficial do Supabase (supabase-js)
- `js/vista-video.js`: separador Análise de vídeo (só na app de Windows; no browser mostra um aviso para instalar a app, na app de Android não aparece): os jogos com e sem vídeo, o diálogo para associar vídeos à 1.ª e à 2.ª parte e o leitor, com a cronologia ao lado para saltar para cada lance
- `js/videos.js`: os ficheiros dos vídeos (ver "Análise de vídeo", em baixo)
- `src-tauri/src/videos.rs`: na app de Windows, copia os vídeos para a pasta da app aos bocados de 8 MB, com progresso e a possibilidade de cancelar, e apaga o original quando se pede (só se a cópia estiver completa)
- `js/barra-scroll.js`: barra de scroll da página desenhada pela app (só no PC, com rato), fina e por baixo do cabeçalho da equipa; a do sistema fica escondida
- `js/vista-dados.js`: "Guarda os teus dados localmente" na página inicial (guardar e abrir cópias)
- `js/vista-conta.js`: círculo da conta no topo da página inicial e o menu (conta, sincronização e idioma), mais a janela da conta
- `src-tauri/`: app de Windows (Tauri); `capabilities/default.json` diz que pastas a app pode usar
- `capacitor.config.json`, `nativo/`: app de Android (Capacitor); a pasta `android/` é gerada por `nativo/preparar-android.sh`
- `scripts/copiar-web.mjs`: copia os ficheiros da app para `dist/`, que é o que as apps levam
- `.github/workflows/apps.yml`: compila as apps
- `manifest.webmanifest`, `icons/`: instalação como app
- `vendor/`: sql.js 1.17.0 (licença MIT)

## Análise de vídeo

Só na app de Windows. Os vídeos de cada jogo são **copiados** para a pasta da app e ficam só no PC: não vão para a conta, para a sincronização nem para as cópias da base de dados.

```
Documentos\FutTrack\Videos\jogo-<id>\parte-1\video-1.mp4, video-2.mp4…
Documentos\FutTrack\Videos\jogo-<id>\parte-2\video-1.mp4…
Documentos\FutTrack\Videos\jogo-<id>\info.json
```

- `<id>` é o `game_id` local do jogo. Ao apagar o jogo, a pasta dele também é apagada.
- Vários vídeos escolhidos de uma vez ficam pela ordem do nome (VID_0001, VID_0002…), que é a ordem em que foram gravados. No leitor, quando um acaba começa o seguinte.
- O leitor abre os vídeos diretamente do disco (protocolo `asset` do Tauri, limitado à pasta `Videos`). Por isso começam logo, mesmo com vários GB, e saltar para outro minuto é imediato.
- Os vídeos em MP4 (H.264) abrem sempre. HEVC (iPhone) precisa da extensão HEVC do Windows.
- `info.json` guarda a duração de cada vídeo e o início de cada parte (`inicio`, em segundos no conjunto dos vídeos), marcado com "Sincronizar começo" (ao lado do jogo na lista, ou no leitor).
  - Por predefinição, a 1.ª parte começa no 0 do primeiro vídeo e a 2.ª no 0 do primeiro vídeo da 2.ª parte.
  - Um vídeo só com o jogo todo também funciona: põe-se na 1.ª parte e marca-se o início da 2.ª dentro dele.
- **Leitor:** não usa os controlos do sistema.
  - Só se pode tocar ou pausar: com o botão, carregando no vídeo ou com a tecla espaço.
  - Por baixo do vídeo há uma barra própria com o relógio do jogo (por exemplo, 47:12 na 2.ª parte) e os ícones dos eventos por cima. Carregar num ícone, ou carregar e arrastar na barra, salta para esse momento.
  - Os eventos `momento` aparecem com a estrela e a descrição.
- **Saltar para um lance:** os ícones ficam na barra no instante do evento (início da parte + minuto × 60 + segundo); carregar num salta para 30 segundos antes, para se ver a jogada.
- **Minuto ao vivo:** é o que o cronómetro mostra (12:07 é o minuto 12, segundo 7). Até esta versão era o minuto seguinte (12:07 era o 13').
  - Nos jogos ao vivo o segundo vem do cronómetro.
  - Nos jogos in depth vai para o início desse minuto.
  - 45+2 conta como o minuto 47 da 1.ª parte.

## Versões e atualizações das apps

1. **Chaves (uma vez só, no teu PC):** `npm ci` e depois `npm run chaves`. Cria a pasta `FutTrack-chaves` na tua pasta pessoal, com a chave do Android, a das atualizações do Windows e um `LEIA-ME.txt` com os 4 segredos a criar no GitHub (Settings → Secrets and variables → Actions). A chave pública das atualizações vai para `plugins.updater.pubkey` em `src-tauri/tauri.conf.json`. **Guarda uma cópia da pasta:** sem a chave do Android, as apps instaladas deixam de se poder atualizar.
2. **Publicar uma versão:** no GitHub, Releases → Draft a new release → etiqueta nova (ex.: `v1.1.0`) → Publish. O GitHub Actions compila as duas apps com esse número e anexa à release o `FutTrack-instalar.exe`, o `FutTrack.apk` e o `latest.json`.
3. **As apps instaladas** veem a release ao abrir (no máximo de 6 em 6 horas, `js/atualizacoes.js`): no Windows, "Atualizar" instala e reabre a app; no Android, o botão descarrega o APK e o Android pede para confirmar a instalação. A versão aparece na página inicial (`js/versao.js`, preenchido a partir do `package.json` ao compilar).

