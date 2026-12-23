# FutTrack na nuvem (Supabase)

Com uma conta, os dados sincronizam entre aparelhos e podem partilhar-se com outros treinadores.
Sem conta, a app continua a funcionar como antes (tudo só no aparelho).

## Criar o projeto (uma vez)

1. Cria uma conta em https://supabase.com e carrega em **New project**.
   - **Name:** `futtrack`
   - **Database Password:** gera uma e guarda-a num sítio seguro (não é precisa na app; nunca a partilhes).
   - **Region:** `Central EU (Frankfurt)` — os dados ficam na União Europeia.
   - Plano **Free**.
2. Quando o projeto estiver pronto, abre **SQL Editor** → **New query**, cola o ficheiro
   [`esquema.sql`](esquema.sql) inteiro e carrega em **Run**. Deve aparecer "Success. No rows returned".
   Pode voltar a correr-se depois de atualizações (não apaga dados). **Sempre que este ficheiro mudar, volta a corrê-lo.**
3. Em **Authentication** → **Sign In / Providers** → **Email**: deixa ativo e com
   **Confirm email** ligado (quem cria conta recebe um email para confirmar).
4. Em **Authentication** → **URL Configuration**, em **Site URL**, põe o endereço onde usas a app
   (por agora pode ficar `http://localhost:8000`).
5. Em **Project Settings** → **API** (ou **Data API** / **API Keys**), copia:
   - **Project URL** (ex.: `https://abcdefgh.supabase.co`)
   - a chave **publishable** (começa por `sb_publishable_`) ou, em projetos antigos, a **anon public**.

   Estas duas podem estar no código da app: são públicas e as regras do `esquema.sql` é que protegem os dados.
   **A chave `secret` / `service_role` nunca se põe na app nem se partilha.**

## Emails (confirmar conta e recuperar a palavra-passe)

A app aceita o **link** do email (no browser) e também o **código** do email (útil nas apps de Windows
e Android, onde o link abre o browser). Para o código aparecer no email:

1. **Authentication** → **Emails** (ou **Email Templates**) → **Confirm signup**: acrescenta ao texto
   `<p>Ou escreve este código na app: <strong>{{ .Token }}</strong></p>` e guarda.
2. Faz o mesmo em **Reset Password**.
3. Em **Authentication** → **URL Configuration** → **Redirect URLs**, acrescenta os endereços onde abres a app
   no browser, por exemplo `http://localhost:8000/**` e `http://192.168.*.*:8000/**` (o do telemóvel na rede de casa).

O servidor de email que vem com o Supabase só envia **2 emails por hora** e serve para testar.
Antes de outros treinadores usarem a app, convém ligar um serviço de email próprio
(**Authentication** → **Emails** → **SMTP Settings**; por exemplo Resend ou Brevo, que têm planos gratuitos).

## O que está no esquema

- Tabelas `equipas`, `jogadores`, `jogos`, `eventos`, `taticas`, `quadros_taticos` (com ids UUID criados na app,
  `atualizado_em` posto pelo servidor e `apagado` para a sincronização saber o que foi apagado).
- `perfis` (nome de cada conta), `membros` (quem está em cada equipa e com que papel) e `convites`.
- Papéis: **dono** (pode tudo), **treinador** (regista jogos, mexe no plantel e na tática), **leitor** (só vê).
- Funções: `criar_convite(equipa, papel)` (só o dono; código de 6 letras, válido 7 dias, usa-se uma vez),
  `aceitar_convite(codigo)` e `apagar_conta()`.
- Balde privado `imagens` no Storage para logotipos e fotos, em `<id da equipa>/<ficheiro>`.

## Testes da sincronização

Além das regras, a sincronização foi testada com dois "aparelhos" (dois browsers) contra um servidor igual ao do
Supabase (PostgreSQL + PostgREST, com a imitação de `testes/imitar-supabase.sql` e um login falso): juntar equipas
à conta, receber noutro aparelho, alterações nos dois sentidos, sem rede, conflitos (fica a última a ser enviada),
apagar jogos e equipas, e mudar de conta no mesmo aparelho.
As táticas guardadas com nome (`taticas_perfil`, de cada pessoa) e o sem bola dos titulares também sincronizam; cada pessoa só vê e muda as suas táticas (testes 60–68 em `testes/regras.sql`).
As imagens (logotipos e fotos) foram testadas com uma imitação do Storage com as mesmas regras: enviar,
receber noutro aparelho, trocar e tirar fotos, apagar a equipa (a pasta sai do Storage), outra conta sem acesso,
sem rede, e apagar a conta (saem as imagens das equipas de que se é dono).

## Testes das regras

`testes/` tem uma imitação mínima do Supabase e 55 verificações das regras (quem vê, quem escreve, convites,
apagar conta). Para correr num PostgreSQL 15 ou mais recente:

```bash
psql -d teste -f supabase/testes/imitar-supabase.sql
psql -d teste -f supabase/esquema.sql
psql -d teste -f supabase/testes/regras.sql
```
