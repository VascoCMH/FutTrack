\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema if not exists teste;
grant usage on schema teste to authenticated, anon;
-- Corre um comando como quem está ligado e devolve o resultado (ou o erro).
create or replace function teste.r(cmd text) returns text language plpgsql as $$
declare v text; n int;
begin
  if cmd ~* '^\s*select' then
    execute 'select string_agg(x::text, '','') from (' || cmd || ') s(x)' into v;
    return coalesce(v, '(nada)');
  end if;
  execute cmd; get diagnostics n = row_count;
  return 'ok (' || n || ')';
exception when others then return 'ERRO: ' || sqlerrm;
end $$;
grant execute on function teste.r(text) to authenticated, anon;
create or replace function teste.como(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', (select id::text from auth.users where email = u), false) $$;
grant execute on function teste.como(text) to authenticated, anon;
grant select on auth.users to authenticated, anon;

insert into auth.users (id, email, raw_user_meta_data) values
 ('a0000000-0000-0000-0000-00000000000a', 'ana', '{"nome":"Ana"}'),
 ('b0000000-0000-0000-0000-00000000000b', 'bruno', '{"nome":"Bruno"}'),
 ('c0000000-0000-0000-0000-00000000000c', 'carla', '{"nome":"Carla"}'),
 ('d0000000-0000-0000-0000-00000000000d', 'duarte', '{"nome":"Duarte"}');
select 'perfis criados: ' || count(*) from perfis;

set role authenticated;
-- T = equipa da Ana, U = equipa do Duarte
select teste.como('ana');
select '01 Ana cria equipa: ' || teste.r($$insert into equipas (id, nome_equipa) values ('11111111-1111-1111-1111-111111111111', 'Benfica')$$);
select '02 Ana é dona: ' || teste.r($$select papel from membros where team_id = '11111111-1111-1111-1111-111111111111'$$);
select '03 Ana cria jogador: ' || teste.r($$insert into jogadores (id, team_id, nome_jogador, numero, posicoes) values ('22222222-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Pavlidis', 14, '{"PL":4}')$$);
select '04 Ana cria jogo: ' || teste.r($$insert into jogos (id, team_id, data, competicao, nome_adversario, local) values ('33333333-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '2026-12-10', 'Liga', 'Porto', 'casa')$$);
select '05 Ana cria evento: ' || teste.r($$insert into eventos (id, team_id, id_jogo, tipo, equipa, participante1, minuto) values ('44444444-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '33333333-0000-0000-0000-000000000001', 'golo', 'nossa', '22222222-0000-0000-0000-000000000001', 10)$$);
select '06 atualizado_por é a Ana: ' || teste.r($$select atualizado_por = auth.uid() from eventos$$);
select '07 Ana tenta mudar o dono: ' || teste.r($$update equipas set dono = 'd0000000-0000-0000-0000-00000000000d'$$);
select '08 Ana cria equipa em nome de outro: ' || teste.r($$insert into equipas (id, nome_equipa, dono) values (gen_random_uuid(), 'X', 'b0000000-0000-0000-0000-00000000000b')$$);

select teste.como('duarte');
select '09 Duarte cria equipa U: ' || teste.r($$insert into equipas (id, nome_equipa) values ('55555555-5555-5555-5555-555555555555', 'Sub-15')$$);
select '10 Duarte cria jogador em U: ' || teste.r($$insert into jogadores (id, team_id, nome_jogador) values ('22222222-0000-0000-0000-0000000000dd', '55555555-5555-5555-5555-555555555555', 'Zé')$$);
select '11 Duarte vê equipas: ' || teste.r($$select nome_equipa from equipas$$);
select '12 Duarte vê jogos de T: ' || teste.r($$select count(*) from jogos$$);
select '13 Duarte cria jogador em T: ' || teste.r($$insert into jogadores (id, team_id, nome_jogador) values (gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'Intruso')$$);
select '14 Duarte convida para T: ' || teste.r($$select public.criar_convite('11111111-1111-1111-1111-111111111111', 'treinador')$$);
select '15 Duarte entra em T sozinho: ' || teste.r($$insert into membros (team_id, user_id, papel) values ('11111111-1111-1111-1111-111111111111', auth.uid(), 'dono')$$);

select teste.como('ana');
select set_config('teste.cod_b', public.criar_convite('11111111-1111-1111-1111-111111111111', 'treinador'), false);
select set_config('teste.cod_c', public.criar_convite('11111111-1111-1111-1111-111111111111', 'leitor'), false);
select '16 códigos: ' || (current_setting('teste.cod_b') ~ '^[A-HJ-NP-Z2-9]{6}$') || ' ' || (current_setting('teste.cod_c') ~ '^[A-HJ-NP-Z2-9]{6}$');
select '17 Ana convida como dono: ' || teste.r($$select public.criar_convite('11111111-1111-1111-1111-111111111111', 'dono')$$);
select '18 Ana evento com jogador de outra equipa: ' || teste.r($$insert into eventos (id, team_id, id_jogo, tipo, participante1) values (gen_random_uuid(), '11111111-1111-1111-1111-111111111111', '33333333-0000-0000-0000-000000000001', 'golo', '22222222-0000-0000-0000-0000000000dd')$$);
select '19 Ana tática com 12: ' || teste.r($$insert into taticas (team_id, linhas) select '11111111-1111-1111-1111-111111111111', jsonb_agg(i) from generate_series(1, 12) i$$);
select '20 Ana tática com 11: ' || teste.r($$insert into taticas (team_id, linhas) select '11111111-1111-1111-1111-111111111111', jsonb_agg(i) from generate_series(1, 11) i$$);
select '21 Ana envia logo: ' || teste.r($$insert into storage.objects (bucket_id, name) values ('imagens', '11111111-1111-1111-1111-111111111111/logo.png')$$);

select teste.como('bruno');
select '22 Bruno usa código (minúsculas): ' || teste.r(format($$select public.aceitar_convite(' %s ')$$, lower(current_setting('teste.cod_b'))));
select teste.como('carla');
select '23 Carla usa o código do Bruno: ' || teste.r(format($$select public.aceitar_convite('%s')$$, current_setting('teste.cod_b')));
select '24 Carla usa o dela: ' || teste.r(format($$select public.aceitar_convite('%s')$$, current_setting('teste.cod_c')));
select '25 Carla código inventado: ' || teste.r($$select public.aceitar_convite('ZZZZZZ')$$);

select teste.como('bruno');
select '26 Bruno vê a equipa: ' || teste.r($$select nome_equipa from equipas$$);
select '27 Bruno cria jogo: ' || teste.r($$insert into jogos (id, team_id, data, competicao, nome_adversario, local) values ('33333333-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', '2026-12-17', 'Taça', 'Braga', 'fora')$$);
select '28 Bruno muda o nome da equipa: ' || teste.r($$update equipas set nome_equipa = 'SL Benfica'$$);
select '29 Bruno apaga a equipa (marca): ' || teste.r($$update equipas set apagado = true$$);
select '30 Bruno apaga a equipa (de vez): ' || teste.r($$delete from equipas$$);
select '31 Bruno convida: ' || teste.r($$select public.criar_convite('11111111-1111-1111-1111-111111111111', 'leitor')$$);
select '32 Bruno vê convites: ' || teste.r($$select count(*) from convites$$);
select '33 Bruno passa a dono: ' || teste.r($$update membros set papel = 'dono' where user_id = auth.uid()$$);
select '34 Bruno vê perfis: ' || teste.r($$select nome from perfis order by nome$$);
select '35 Bruno vê o logo: ' || teste.r($$select count(*) from storage.objects$$);

select teste.como('carla');
select '36 Carla vê jogos: ' || teste.r($$select count(*) from jogos$$);
select '37 Carla cria jogo: ' || teste.r($$insert into jogos (id, team_id, data, competicao, nome_adversario, local) values (gen_random_uuid(), '11111111-1111-1111-1111-111111111111', '2026-12-20', 'Liga', 'X', 'casa')$$);
select '38 Carla muda golos: ' || teste.r($$update jogos set golos_nossos = 9$$);
select '39 Carla envia imagem: ' || teste.r($$insert into storage.objects (bucket_id, name) values ('imagens', '11111111-1111-1111-1111-111111111111/x.png')$$);

select teste.como('duarte');
select '40 Duarte vê o logo de T: ' || teste.r($$select count(*) from storage.objects$$);
select '41 Duarte envia imagem para T: ' || teste.r($$insert into storage.objects (bucket_id, name) values ('imagens', '11111111-1111-1111-1111-111111111111/y.png')$$);
select '42 Duarte vê perfis: ' || teste.r($$select nome from perfis order by nome$$);

select teste.como('ana');
select '43 Ana passa o Bruno a leitor: ' || teste.r($$update membros set papel = 'leitor' where user_id = 'b0000000-0000-0000-0000-00000000000b'$$);
select '44 Ana passa o Bruno a dono: ' || teste.r($$update membros set papel = 'dono' where user_id = 'b0000000-0000-0000-0000-00000000000b'$$);
select '45 Ana sai da equipa: ' || teste.r($$delete from membros where user_id = auth.uid()$$);
select set_config('teste.antes', (select atualizado_em::text from jogos where id = '33333333-0000-0000-0000-000000000001'), false);
select '46 Ana muda resultado: ' || teste.r($$update jogos set golos_nossos = 2 where id = '33333333-0000-0000-0000-000000000001'$$);
select '47 atualizado_em avançou: ' || teste.r($$select atualizado_em > current_setting('teste.antes')::timestamptz from jogos where id = '33333333-0000-0000-0000-000000000001'$$);
select teste.como('bruno');
select '48 Bruno (agora leitor) cria jogo: ' || teste.r($$insert into jogos (id, team_id, data, competicao, nome_adversario, local) values (gen_random_uuid(), '11111111-1111-1111-1111-111111111111', '2026-12-20', 'Liga', 'X', 'casa')$$);
select teste.como('carla');
select '49 Carla sai: ' || teste.r($$delete from membros where user_id = auth.uid()$$);
select '50 Carla já não vê: ' || teste.r($$select count(*) from jogos$$);
reset role;
update convites set expira_em = now() - interval '1 day' where usado_por is null;
set role authenticated;
select teste.como('ana');
select set_config('teste.cod_e', public.criar_convite('11111111-1111-1111-1111-111111111111', 'leitor'), false);
reset role;
update convites set expira_em = now() - interval '1 minute' where codigo = current_setting('teste.cod_e');
set role authenticated;
select teste.como('duarte');
select '51 Duarte código expirado: ' || teste.r(format($$select public.aceitar_convite('%s')$$, current_setting('teste.cod_e')));

set role anon;
select set_config('request.jwt.claim.sub', '', false);
select '52 sem conta vê equipas: ' || teste.r($$select count(*) from equipas$$);
select '53 sem conta aceita convite: ' || teste.r($$select public.aceitar_convite('ABCDEF')$$);

-- Táticas guardadas (de cada pessoa)
set role authenticated;
select teste.como('ana');
select '60 Ana guarda tática: ' || teste.r($$insert into taticas_perfil (id, nome, linhas) values ('70000000-0000-4000-8000-000000000001', '4-3-3 pressão', '[{"com": 24, "sem": 24}]')$$);
select '61 Ana guarda tática em nome do Bruno: ' || teste.r($$insert into taticas_perfil (id, user_id, nome) values ('70000000-0000-4000-8000-000000000002', (select id from auth.users where email = 'bruno@teste.pt'), 'x')$$);
select teste.como('bruno');
select '62 Bruno vê táticas da Ana: ' || teste.r($$select count(*) from taticas_perfil$$);
select '63 Bruno muda tática da Ana: ' || teste.r($$update taticas_perfil set nome = 'roubada' returning nome$$);
select '64 Bruno guarda a sua: ' || teste.r($$insert into taticas_perfil (id, nome) values ('70000000-0000-4000-8000-000000000003', 'minha')$$);
select '65 Bruno passa a sua para a Ana: ' || teste.r($$update taticas_perfil set user_id = (select id from auth.users where email = 'ana@teste.pt') returning nome$$);
select teste.como('ana');
select '66 Ana vê: ' || teste.r($$select string_agg(nome, ',') from taticas_perfil$$);
select '67 Ana muda o nome: ' || teste.r($$update taticas_perfil set nome = '4-3-3 alto' returning nome$$);
select '68 titular com sem bola e função: ' || teste.r($$select count(*) from eventos where lugar_sem_bola is null and funcao is null$$);

set role authenticated;
select teste.como('ana');
select '54 Ana apaga a conta: ' || teste.r($$select public.apagar_conta()$$);
reset role;
select '55 sobra: utilizadores=' || (select string_agg(email, ',' order by email) from auth.users)
  || ' equipas=' || (select string_agg(nome_equipa, ',') from equipas)
  || ' jogos=' || (select count(*) from jogos) || ' eventos=' || (select count(*) from eventos)
  || ' membros=' || (select count(*) from membros) || ' convites=' || (select count(*) from convites)
  || ' táticas=' || (select string_agg(nome, ',') from taticas_perfil);
