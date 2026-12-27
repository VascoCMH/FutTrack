-- =====================================================================
-- FutTrack na nuvem (Supabase): tabelas, regras de acesso e funções.
--
-- Como usar: no Supabase, abre "SQL Editor", cola este ficheiro inteiro e carrega em "Run".
-- Pode correr-se mais do que uma vez (não apaga dados).
--
-- Ideias principais:
-- - Os ids são UUID criados na própria app, para se poder criar dados sem internet.
-- - Nada se apaga de verdade na sincronização: as linhas ficam com `apagado = true`
--   (assim os outros aparelhos ficam a saber). Só apagar a equipa apaga tudo de vez.
-- - `atualizado_em` é posto pelo servidor em cada alteração: cada aparelho pede
--   "o que mudou desde a última vez".
-- - Cada equipa tem membros com um papel:
--     dono       pode tudo (apagar a equipa, convidar, mudar papéis, tirar pessoas)
--     treinador  regista jogos, mexe no plantel e na tática
--     leitor     só vê
-- - Entra-se numa equipa com um código de convite (6 letras, válido 7 dias, usa-se uma vez).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Perfis (um por conta) ----------

create table if not exists public.perfis (
  id         uuid primary key references auth.users (id) on delete cascade,
  nome       text not null default '' check (length(nome) <= 80),
  criado_em  timestamptz not null default now()
);

-- Cria o perfil quando alguém cria conta (o nome vem do formulário de registo).
create or replace function public.criar_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfis (id, nome)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'nome', ''), 80))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists ao_criar_conta on auth.users;
create trigger ao_criar_conta after insert on auth.users
  for each row execute function public.criar_perfil();

-- ---------- Equipas e membros ----------

create table if not exists public.equipas (
  id              uuid primary key,
  dono            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome_equipa     text not null check (length(nome_equipa) between 1 and 80),
  cor_principal   text not null default '#1e7a3c',
  cor_secundaria  text not null default '#ffffff',
  nome_imagem     text,
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  atualizado_por  uuid,
  apagado         boolean not null default false
);

create table if not exists public.membros (
  team_id    uuid not null references public.equipas (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  papel      text not null check (papel in ('dono', 'treinador', 'leitor')),
  desde      timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index if not exists idx_membros_user on public.membros (user_id);

create table if not exists public.convites (
  codigo      text primary key,
  team_id     uuid not null references public.equipas (id) on delete cascade,
  papel       text not null check (papel in ('treinador', 'leitor')),
  criado_por  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  criado_em   timestamptz not null default now(),
  expira_em   timestamptz not null default now() + interval '7 days',
  usado_por   uuid references auth.users (id) on delete set null,
  usado_em    timestamptz
);
create index if not exists idx_convites_team on public.convites (team_id);

-- ---------- Dados de cada equipa ----------

create table if not exists public.jogadores (
  id              uuid primary key,
  team_id         uuid not null references public.equipas (id) on delete cascade,
  nome_jogador    text not null check (length(nome_jogador) between 1 and 80),
  numero          integer check (numero between 0 and 99),
  alcunha         text check (length(alcunha) <= 40),
  nome_foto       text,
  posicoes        jsonb not null default '{}'::jsonb,   -- ex.: {"MC": 4, "MOC": 3}
  atualizado_em   timestamptz not null default now(),
  atualizado_por  uuid,
  apagado         boolean not null default false,
  unique (id, team_id)
);
create index if not exists idx_jogadores_sync on public.jogadores (team_id, atualizado_em);

create table if not exists public.jogos (
  id                         uuid primary key,
  team_id                    uuid not null references public.equipas (id) on delete cascade,
  data                       date not null,
  competicao                 text not null,
  nome_adversario            text not null,
  cor_principal_adversario   text not null default '#888888',
  cor_secundaria_adversario  text not null default '#ffffff',
  local                      text not null check (local in ('casa', 'fora', 'neutro')),
  golos_nossos               integer not null default 0 check (golos_nossos >= 0),
  golos_adversario           integer not null default 0 check (golos_adversario >= 0),
  expulsos_nossos            integer not null default 0 check (expulsos_nossos >= 0),
  expulsos_adversario        integer not null default 0 check (expulsos_adversario >= 0),
  penaltis_nossos            integer check (penaltis_nossos >= 0),
  penaltis_adversario        integer check (penaltis_adversario >= 0),
  modo                       text not null default 'simples' check (modo in ('simples', 'detalhado')),
  estado                     text not null default 'terminado' check (estado in ('em_curso', 'terminado')),
  duracao_parte              integer not null default 45 check (duracao_parte between 1 and 90),
  relogio                    jsonb,
  atualizado_em              timestamptz not null default now(),
  atualizado_por             uuid,
  apagado                    boolean not null default false,
  unique (id, team_id)
);
create index if not exists idx_jogos_sync on public.jogos (team_id, atualizado_em);

create table if not exists public.eventos (
  id              uuid primary key,
  team_id         uuid not null,
  id_jogo         uuid not null,
  tipo            text not null check (tipo in ('titular', 'suplente', 'golo', 'autogolo', 'falta', 'substituicao',
                    'canto', 'remate', 'amarelo', 'encarnado', 'penalti', 'intervalo', 'fim_jogo', 'momento')),
  equipa          text check (equipa in ('nossa', 'adversario')),
  participante1   uuid,
  participante2   uuid,
  posicao         text,
  minuto          integer check (minuto between 0 and 200),
  minuto_extra    integer check (minuto_extra between 0 and 60),
  resultado       text check (resultado in ('golo', 'falhado', 'defendido', 'baliza', 'fora')),
  lugar           integer check (lugar between 1 and 24),
  atualizado_em   timestamptz not null default now(),
  atualizado_por  uuid,
  apagado         boolean not null default false,
  -- O jogo e os jogadores têm de ser da mesma equipa do evento.
  foreign key (id_jogo, team_id) references public.jogos (id, team_id) on delete cascade,
  foreign key (participante1, team_id) references public.jogadores (id, team_id) on delete set null (participante1),
  foreign key (participante2, team_id) references public.jogadores (id, team_id) on delete set null (participante2)
);
-- Nos titulares: lugar = lugar com bola; lugar_sem_bola e funcao completam a tática usada no jogo.
alter table public.eventos add column if not exists lugar_sem_bola integer check (lugar_sem_bola between 1 and 24);
alter table public.eventos add column if not exists funcao text check (funcao is null or length(funcao) <= 300);
-- Segundo do evento (0-59), do cronómetro dos jogos ao vivo.
alter table public.eventos add column if not exists segundo integer check (segundo between 0 and 59);
-- Momento: um lance marcado para rever no vídeo, com uma descrição curta.
alter table public.eventos add column if not exists descricao text check (descricao is null or length(descricao) <= 140);
alter table public.eventos drop constraint if exists eventos_tipo_check;
alter table public.eventos add constraint eventos_tipo_check check (tipo in ('titular', 'suplente', 'golo', 'autogolo', 'falta',
  'substituicao', 'canto', 'remate', 'amarelo', 'encarnado', 'penalti', 'intervalo', 'fim_jogo', 'momento'));
create index if not exists idx_eventos_sync on public.eventos (team_id, atualizado_em);
create index if not exists idx_eventos_jogo on public.eventos (id_jogo);

-- Tática e quadro tático: um por equipa, guardados inteiros (JSON).
create table if not exists public.taticas (
  team_id         uuid primary key references public.equipas (id) on delete cascade,
  linhas          jsonb not null default '[]'::jsonb
                    check (jsonb_typeof(linhas) = 'array' and jsonb_array_length(linhas) <= 11),
  atualizado_em   timestamptz not null default now(),
  atualizado_por  uuid
);

create table if not exists public.quadros_taticos (
  team_id         uuid primary key references public.equipas (id) on delete cascade,
  estado          jsonb not null,
  atualizado_em   timestamptz not null default now(),
  atualizado_por  uuid
);

-- Táticas guardadas com nome: são de cada pessoa (não de uma equipa) e não têm jogadores.
-- linhas: até 11 lugares [{ "com": 1-24, "sem": 1-24, "funcao": texto }].
create table if not exists public.taticas_perfil (
  id              uuid primary key,
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome            text not null check (length(nome) between 1 and 60),
  linhas          jsonb not null default '[]'::jsonb
                    check (jsonb_typeof(linhas) = 'array' and jsonb_array_length(linhas) <= 11),
  atualizado_em   timestamptz not null default now(),
  atualizado_por  uuid,
  apagado         boolean not null default false
);
create index if not exists idx_taticas_perfil_sync on public.taticas_perfil (user_id, atualizado_em);

-- ---------- Funções de acesso ----------

-- Papel de quem está a usar a app nesta equipa (null se não for membro).
create or replace function public.papel_em(equipa uuid) returns text
language sql stable security definer set search_path = public as $$
  select papel from public.membros where team_id = equipa and user_id = auth.uid()
$$;

create or replace function public.pode_ver(equipa uuid) returns boolean
language sql stable as $$ select public.papel_em(equipa) is not null $$;

create or replace function public.pode_editar(equipa uuid) returns boolean
language sql stable as $$ select coalesce(public.papel_em(equipa) in ('dono', 'treinador'), false) $$;

create or replace function public.e_dono(equipa uuid) returns boolean
language sql stable as $$ select coalesce(public.papel_em(equipa) = 'dono', false) $$;

-- ---------- Triggers ----------

-- Data da alteração e quem a fez (postas pelo servidor, não pela app).
create or replace function public.marcar_alteracao() returns trigger
language plpgsql as $$
begin
  new.atualizado_em := clock_timestamp();
  new.atualizado_por := auth.uid();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['equipas', 'jogadores', 'jogos', 'eventos', 'taticas', 'quadros_taticos', 'taticas_perfil'] loop
    execute format('drop trigger if exists marcar_alteracao on public.%I', t);
    execute format('create trigger marcar_alteracao before insert or update on public.%I
                    for each row execute function public.marcar_alteracao()', t);
  end loop;
end $$;

-- Quem cria a equipa fica dono dela. Só o dono a pode marcar como apagada e o dono não muda aqui.
create or replace function public.ao_criar_equipa() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.membros (team_id, user_id, papel) values (new.id, new.dono, 'dono')
  on conflict (team_id, user_id) do update set papel = 'dono';
  return new;
end $$;

drop trigger if exists ao_criar_equipa on public.equipas;
create trigger ao_criar_equipa after insert on public.equipas
  for each row execute function public.ao_criar_equipa();

create or replace function public.proteger_equipa() returns trigger
language plpgsql as $$
begin
  if new.dono is distinct from old.dono then
    raise exception 'O dono da equipa não se muda assim.';
  end if;
  if new.apagado is distinct from old.apagado and not public.e_dono(old.id) then
    raise exception 'Só o dono pode apagar a equipa.';
  end if;
  return new;
end $$;

drop trigger if exists proteger_equipa on public.equipas;
create trigger proteger_equipa before update on public.equipas
  for each row execute function public.proteger_equipa();

-- Uma equipa tem sempre exatamente um dono.
create or replace function public.proteger_membros() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and (old.papel = 'dono' or new.papel = 'dono') and old.papel is distinct from new.papel then
    raise exception 'O papel de dono não se muda assim.';
  end if;
  if tg_op = 'DELETE' and old.papel = 'dono'
     and exists (select 1 from public.equipas where id = old.team_id) then
    raise exception 'O dono não pode sair da equipa (pode apagá-la).';
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists proteger_membros on public.membros;
create trigger proteger_membros before update or delete on public.membros
  for each row execute function public.proteger_membros();

-- ---------- Regras de acesso (Row Level Security) ----------

alter table public.perfis          enable row level security;
alter table public.equipas         enable row level security;
alter table public.membros         enable row level security;
alter table public.convites        enable row level security;
alter table public.jogadores       enable row level security;
alter table public.jogos           enable row level security;
alter table public.eventos         enable row level security;
alter table public.taticas         enable row level security;
alter table public.quadros_taticos enable row level security;
alter table public.taticas_perfil  enable row level security;

-- Recriar as regras do zero (para o ficheiro poder correr outra vez).
do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies where schemaname = 'public'
           and tablename in ('perfis', 'equipas', 'membros', 'convites', 'jogadores', 'jogos', 'eventos', 'taticas', 'quadros_taticos', 'taticas_perfil')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

-- Perfis: vês o teu e os das pessoas das tuas equipas; só mudas o teu.
create policy "ver perfis" on public.perfis for select to authenticated
  using (id = auth.uid() or exists (
    select 1 from public.membros a join public.membros b on a.team_id = b.team_id
    where a.user_id = auth.uid() and b.user_id = perfis.id));
create policy "mudar o meu perfil" on public.perfis for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Equipas
-- (O dono também, mesmo antes de estar em membros: num upsert, a linha nova tem de ser visível.)
create policy "ver equipas" on public.equipas for select to authenticated
  using (public.pode_ver(id) or dono = auth.uid());
create policy "criar equipas" on public.equipas for insert to authenticated with check (dono = auth.uid());
create policy "editar equipas" on public.equipas for update to authenticated
  using (public.pode_editar(id)) with check (public.pode_editar(id));
create policy "apagar equipas" on public.equipas for delete to authenticated using (public.e_dono(id));

-- Membros: vês os colegas; o dono muda papéis e tira pessoas; cada um pode sair.
create policy "ver membros" on public.membros for select to authenticated using (public.pode_ver(team_id));
create policy "mudar papeis" on public.membros for update to authenticated
  using (public.e_dono(team_id)) with check (public.e_dono(team_id));
create policy "tirar ou sair" on public.membros for delete to authenticated
  using (public.e_dono(team_id) or user_id = auth.uid());

-- Convites: só o dono os vê e apaga (criam-se e usam-se pelas funções abaixo).
create policy "ver convites" on public.convites for select to authenticated using (public.e_dono(team_id));
create policy "apagar convites" on public.convites for delete to authenticated using (public.e_dono(team_id));

-- Dados da equipa: membros veem; dono e treinadores escrevem.
do $$
declare t text;
begin
  foreach t in array array['jogadores', 'jogos', 'eventos', 'taticas', 'quadros_taticos'] loop
    execute format('create policy "ver" on public.%I for select to authenticated using (public.pode_ver(team_id))', t);
    execute format('create policy "criar" on public.%I for insert to authenticated with check (public.pode_editar(team_id))', t);
    execute format('create policy "editar" on public.%I for update to authenticated
                    using (public.pode_editar(team_id)) with check (public.pode_editar(team_id))', t);
    execute format('create policy "apagar" on public.%I for delete to authenticated using (public.pode_editar(team_id))', t);
  end loop;
end $$;

-- Táticas guardadas: cada pessoa só vê e mexe nas suas.
create policy "as minhas taticas" on public.taticas_perfil for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Ninguém sem conta mexe em nada.
-- (Não depende da opção "Grant API access to new tables automatically" do Supabase: as permissões dão-se aqui.)
grant usage on schema public to authenticated;
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- ---------- Funções chamadas pela app ----------

-- Cria um código de convite (só o dono). Devolve o código.
create or replace function public.criar_convite(equipa uuid, papel_convite text) returns text
language plpgsql security definer set search_path = public as $$
declare
  letras constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- sem 0/O nem 1/I
  novo text;
begin
  if not public.e_dono(equipa) then raise exception 'Só o dono pode convidar.'; end if;
  if papel_convite not in ('treinador', 'leitor') then raise exception 'Papel inválido.'; end if;
  loop
    novo := '';
    for i in 1..6 loop
      novo := novo || substr(letras, 1 + (get_byte(gen_random_bytes(1), 0) % length(letras)), 1);
    end loop;
    exit when not exists (select 1 from public.convites where codigo = novo);
  end loop;
  insert into public.convites (codigo, team_id, papel, criado_por) values (novo, equipa, papel_convite, auth.uid());
  return novo;
end $$;

-- Entra numa equipa com um código. Devolve o id da equipa.
create or replace function public.aceitar_convite(codigo_convite text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c public.convites;
begin
  if auth.uid() is null then raise exception 'Tens de entrar na tua conta.'; end if;
  select * into c from public.convites where codigo = upper(trim(codigo_convite)) for update;
  if not found or c.usado_por is not null or c.expira_em < now() then
    raise exception 'Código inválido ou expirado.';
  end if;
  if exists (select 1 from public.equipas where id = c.team_id and apagado) then
    raise exception 'Esta equipa foi apagada.';
  end if;
  update public.convites set usado_por = auth.uid(), usado_em = now() where codigo = c.codigo;
  insert into public.membros (team_id, user_id, papel) values (c.team_id, auth.uid(), c.papel)
  on conflict (team_id, user_id) do nothing;  -- quem já é membro fica com o papel que tinha
  return c.team_id;
end $$;

-- Apaga a conta de quem a chama: as equipas de que é dono (com tudo) e a conta.
-- Nas equipas dos outros, só sai.
create or replace function public.apagar_conta() returns void
language plpgsql security definer set search_path = public as $$
declare eu uuid := auth.uid();
begin
  if eu is null then raise exception 'Tens de entrar na tua conta.'; end if;
  delete from public.equipas where dono = eu;
  delete from auth.users where id = eu;
end $$;

revoke all on function public.criar_convite(uuid, text), public.aceitar_convite(text), public.apagar_conta() from public, anon;
grant execute on function public.criar_convite(uuid, text), public.aceitar_convite(text), public.apagar_conta() to authenticated;

-- ---------- Imagens (logotipos e fotos) ----------
-- Ficam no Storage, no balde privado "imagens", em <id da equipa>/<nome do ficheiro>.

insert into storage.buckets (id, name, public) values ('imagens', 'imagens', false)
on conflict (id) do nothing;

do $$
declare p text;
begin
  foreach p in array array['ver imagens da equipa', 'enviar imagens da equipa', 'mudar imagens da equipa', 'apagar imagens da equipa'] loop
    execute format('drop policy if exists %I on storage.objects', p);
  end loop;
end $$;

create or replace function public.equipa_da_imagem(caminho text) returns uuid
language plpgsql immutable as $$
begin
  return split_part(caminho, '/', 1)::uuid;
exception when others then
  return null;
end $$;

create policy "ver imagens da equipa" on storage.objects for select to authenticated
  using (bucket_id = 'imagens' and public.pode_ver(public.equipa_da_imagem(name)));
create policy "enviar imagens da equipa" on storage.objects for insert to authenticated
  with check (bucket_id = 'imagens' and public.pode_editar(public.equipa_da_imagem(name)));
create policy "mudar imagens da equipa" on storage.objects for update to authenticated
  using (bucket_id = 'imagens' and public.pode_editar(public.equipa_da_imagem(name)));
create policy "apagar imagens da equipa" on storage.objects for delete to authenticated
  using (bucket_id = 'imagens' and public.pode_editar(public.equipa_da_imagem(name)));
