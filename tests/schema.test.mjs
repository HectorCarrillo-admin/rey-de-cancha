// Pruebas de permisos e integridad de supabase/schema.sql en un PostgreSQL local (PGlite).
// No toca ninguna base real. Ejecutar:
//   npm i @electric-sql/pglite      (en cualquier carpeta aparte)
//   node tests/schema.test.mjs file:///ruta/node_modules/@electric-sql/pglite/dist/index.js

import { readFileSync } from 'node:fs';

const { PGlite } = await import(process.argv[2] || '@electric-sql/pglite');
const sql = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
const db = new PGlite();
let fails = 0; let count = 0;
const ok = (cond, name, extra = '') => { count++; if (!cond) { fails++; console.log(`FALLA  ${name} ${extra}`); } };

// Lo mínimo que Supabase ya trae.
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
  create publication supabase_realtime;
  grant usage on schema public, auth, storage to anon, authenticated;
  grant all on storage.objects to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`);
await db.exec(sql);
await db.exec(sql); // debe poder ejecutarse dos veces

const U = {};
for (const n of ['ana', 'beto', 'colab', 'anot', 'deleg', 'admin']) {
  U[n] = (await db.query('insert into auth.users (email) values ($1) returning id', [`${n}@x.co`])).rows[0].id;
}
await db.query("update profiles set role = 'admin' where id = $1", [U.admin]);

async function as(user, q, params = []) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('app.uid', $1, true)`, [user ? U[user] : '']);
    await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
    return (await tx.query(q, params)).rows;
  });
}
const rejects = async (p, name) => { let e = null; try { await p; } catch (x) { e = x; } ok(!!e, name); return e?.message || ''; };
const affects = async (p, n, name) => { try { const r = await p; ok(r.length === n, name, `filas: ${r.length}`); } catch (e) { ok(false, name, e.message); } };

// ---------- Altas con devolución de la fila (como hace la app) ----------
const [lg] = await as('ana', "insert into leagues (owner_id, slug, name, is_public) values ($1, 'liga-ana', 'Liga Ana', false) returning *", [U.ana]);
ok(!!lg, 'crear liga privada devuelve la fila');
const [t] = await as('ana', "insert into tournaments (owner_id, name, league_id, is_public, format) values ($1, 'Edición 1', $2, false, 'custom') returning *", [U.ana, lg.id]);
ok(!!t, 'crear torneo privado devuelve la fila');
const [t2] = await as('ana', "insert into tournaments (owner_id, name, is_public) values ($1, 'Suelto', true) returning *", [U.ana]);
await rejects(as('beto', "insert into leagues (owner_id, slug, name) values ($1, 'otra', 'X1') returning *", [U.ana]), 'no se crea una liga a nombre de otro');
await rejects(as('beto', "insert into leagues (owner_id, slug, name) values ($1, 'liga-ana', 'Copia') returning *", [U.beto]), 'dirección repetida');
await rejects(as('beto', "insert into leagues (owner_id, slug, name) values ($1, 'Mal Slug', 'Copia') returning *", [U.beto]), 'dirección inválida');
await rejects(as('beto', "insert into tournaments (owner_id, name, league_id) values ($1, 'Colado', $2) returning *", [U.beto, lg.id]), 'torneo en liga ajena');

// ---------- Staff, fases, equipos ----------
const find = async (who, mail) => (await as(who, 'select find_user_by_email($1) as r', [mail]))[0].r;
await rejects(as('ana', "insert into tournament_staff (tournament_id, user_id, role) values ($1, $2, 'scorer')", [t.id, U.beto]), 'no se vincula a alguien sin buscar su correo');
await rejects(as('ana', "insert into teams (tournament_id, name, delegate_id) values ($1, 'X', $2)", [t.id, U.beto]), 'no se pone de delegado a alguien sin buscar su correo');
for (const n of ['colab', 'anot', 'deleg']) ok((await find('ana', `${n}@x.co`)).id === U[n], `buscar a ${n}`);
await as('ana', "insert into tournament_staff (tournament_id, user_id, role) values ($1, $2, 'collaborator'), ($1, $3, 'scorer')", [t.id, U.colab, U.anot]);
const [ph] = await as('colab', "insert into phases (tournament_id, name, kind) values ($1, 'Regular', 'league') returning *", [t.id]);
ok(!!ph, 'el colaborador crea fases');
await rejects(as('anot', "insert into phases (tournament_id, name) values ($1, 'X') returning *", [t.id]), 'el anotador no crea fases');
await affects(as('anot', "update phases set name = 'X' where id = $1 returning *", [ph.id]), 0, 'el anotador no edita fases');
await affects(as('anot', 'select * from phases'), 1, 'el anotador ve las fases');
await affects(as('beto', 'select * from phases'), 0, 'un extraño no ve fases privadas');
await affects(as(null, 'select * from phases'), 0, 'el público no ve fases privadas');
const [club] = await as('ana', "insert into clubs (owner_id, name) values ($1, 'Halcones') returning *", [U.ana]);
await affects(as('beto', 'select * from clubs'), 0, 'los equipos reutilizables son privados');
await affects(as('beto', "update clubs set name = 'X' where id = $1 returning *", [club.id]), 0, 'nadie edita equipos ajenos');
const [tm] = await as('ana', "insert into teams (tournament_id, name, club_id, delegate_id) values ($1, 'Halcones', $2, $3) returning *", [t.id, club.id, U.deleg]);
const [tmB] = await as('ana', "insert into teams (tournament_id, name) values ($1, 'Pumas') returning *", [t.id]);
await rejects(as('ana', "insert into teams (tournament_id, name, club_id) values ($1, 'Halcones 2', $2) returning *", [t.id, club.id]), 'el mismo equipo no se inscribe dos veces');
await affects(as('ana', "update tournaments set name = 'Edición I' where id = $1 returning *", [t.id]), 1, 'el dueño edita');
await affects(as('colab', "update tournaments set name = 'Edición II' where id = $1 returning *", [t.id]), 1, 'el colaborador edita sin tocar la liga');

// ---------- Partidos y fases ----------
await affects(as('colab', "insert into matches (tournament_id, phase_id, home_team_id, away_team_id) values ($1, $2, $3, $4) returning *", [t.id, ph.id, tm.id, tmB.id]), 1, 'partido en su fase');
await rejects(as('ana', 'insert into matches (tournament_id, phase_id) values ($1, $2) returning *', [t2.id, ph.id]), 'partido con fase de otro torneo');

// ---------- Deportistas y datos privados ----------
const [at] = await as('ana', "insert into athletes (league_id, full_name) values ($1, 'Juan Inventado') returning *", [lg.id]);
await rejects(as('ana', "insert into athlete_private (id, league_id, doc_number) values ($1, $2, '100')", [at.id, lg.id]), 'datos privados sin autorización');
await as('ana', "insert into athlete_private (id, league_id, doc_type, doc_number, consent_at) values ($1, $2, 'CC', '100', now())", [at.id, lg.id]);
for (const who of ['beto', 'colab', 'anot', 'deleg', null]) {
  await affects(as(who, 'select * from athlete_private'), 0, `datos privados ocultos para ${who || 'público'}`);
  await affects(as(who, 'select * from athletes'), 0, `deportistas ocultos para ${who || 'público'}`);
}
await affects(as('admin', 'select * from athlete_private'), 1, 'el administrador los ve');
await rejects(as('colab', "insert into athletes (league_id, full_name) values ($1, 'Colado') returning *", [lg.id]), 'el colaborador no registra deportistas');
const [at2] = await as('ana', "insert into athletes (league_id, full_name) values ($1, 'Pedro Inventado') returning *", [lg.id]);
await rejects(as('ana', "insert into athlete_private (id, league_id, doc_type, doc_number, consent_at) values ($1, $2, 'CC', '100', now())", [at2.id, lg.id]), 'documento repetido en la liga');
const [pl] = await as('ana', "insert into players (tournament_id, team_id, full_name, athlete_id) values ($1, $2, 'Juan', $3) returning *", [t.id, tm.id, at.id]);
await rejects(as('ana', "insert into players (tournament_id, team_id, full_name, athlete_id) values ($1, $2, 'Juan', $3)", [t.id, tmB.id, at.id]), 'un deportista en dos equipos del mismo torneo');
await affects(as('deleg', "insert into players (tournament_id, team_id, full_name) values ($1, $2, 'Nuevo') returning *", [t.id, tm.id]), 1, 'el delegado agrega jugadores');
await rejects(as('deleg', "insert into players (tournament_id, team_id, full_name) values ($1, $2, 'Nuevo')", [t.id, tmB.id]), 'el delegado no toca otro equipo');
const [tmS] = await as('ana', "insert into teams (tournament_id, name) values ($1, 'Suelto') returning *", [t2.id]);
await rejects(as('ana', "insert into players (tournament_id, team_id, full_name, athlete_id) values ($1, $2, 'Juan', $3)", [t2.id, tmS.id, at.id]), 'deportista fuera de su liga');

// ---------- Dueños, direcciones, imágenes ----------
await rejects(as('ana', 'update leagues set owner_id = $1 where id = $2 returning *', [U.beto, lg.id]), 'la liga no se transfiere');
await affects(as('beto', "update leagues set name = 'X1' where id = $1 returning *", [lg.id]), 0, 'liga ajena no se edita');
await affects(as('beto', 'select * from leagues'), 0, 'liga privada oculta');
ok((await as('beto', "select league_slug_available('liga-ana') as r"))[0].r === false, 'dirección ocupada, aunque la liga sea privada');
ok((await as('beto', "select league_slug_available('libre-1') as r"))[0].r === true, 'dirección libre');
await rejects(as(null, "select league_slug_available('libre-1')"), 'el público no consulta direcciones');
await affects(as('ana', "insert into storage.objects (bucket_id, name) values ('media', $1)", [`${U.ana}/a.webp`]), 0, 'sube a su carpeta');
ok((await db.query('select count(*)::int n from storage.objects')).rows[0].n === 1, 'la imagen quedó guardada');
await rejects(as('ana', "insert into storage.objects (bucket_id, name) values ('media', $1)", [`${U.beto}/a.webp`]), 'no sube a carpeta ajena');

// ---------- Datos cruzados, anotador, perfiles ----------
const [m1] = await as('ana', 'insert into matches (tournament_id, phase_id, home_team_id, away_team_id) values ($1, $2, $3, $4) returning *', [t.id, ph.id, tm.id, tmB.id]);
const ev = 'insert into match_events (tournament_id, match_id, team_id, player_id, type) values ($1, $2, $3, $4, $5) returning *';
await affects(as('anot', ev, [t.id, m1.id, tm.id, pl.id, 'goal']), 1, 'el anotador registra un evento');
const [tBeto] = await as('beto', "insert into tournaments (owner_id, name) values ($1, 'De Beto') returning *", [U.beto]);
await rejects(as('beto', ev, [tBeto.id, m1.id, null, null, 'goal']), 'evento en partido ajeno');
await rejects(as('ana', ev, [t.id, m1.id, tmS.id, null, 'goal']), 'evento con equipo de otro torneo');
await rejects(as('ana', 'insert into matches (tournament_id, home_team_id) values ($1, $2)', [t.id, tmS.id]), 'partido con equipo de otro torneo');
await affects(as('anot', "update matches set home_score = 1, status = 'played', clock = '{\"rev\":1}' where id = $1 returning *", [m1.id]), 1, 'el anotador guarda el resultado');
await affects(as('anot', 'select * from live_bump_score($1, 1, 0)', [m1.id]), 1, 'el anotador suma al marcador');
await rejects(as('anot', "update matches set venue = 'Otra' where id = $1", [m1.id]), 'el anotador no cambia la sede');
await rejects(as('anot', 'update matches set home_team_id = $2 where id = $1', [m1.id, tmB.id]), 'el anotador no cambia los equipos');
await affects(as('colab', "update matches set venue = 'Otra' where id = $1 returning *", [m1.id]), 1, 'el colaborador sí cambia la sede');
await rejects(as('ana', 'update matches set tournament_id = $2, phase_id = null where id = $1', [m1.id, t2.id]), 'un partido no cambia de torneo');
const [stolen] = await as('beto', "insert into teams (tournament_id, name, club_id) values ($1, 'Falso', $2) returning *", [tBeto.id, club.id]);
ok(stolen.club_id === null, 'no se vincula el equipo reutilizable de otra persona');
await rejects(as('ana', "update teams set color = 'red;background:url(//x)' where id = $1", [tm.id]), 'color inválido');
await as('ana', 'delete from players where id = $1 returning id', [(await as('ana', "insert into players (tournament_id, team_id, full_name) values ($1, $2, 'Temporal') returning *", [t.id, tm.id]))[0].id]);
await affects(as('beto', 'select * from profiles'), 1, 'cada quien ve solo su perfil');
await affects(as(null, 'select * from profiles'), 0, 'el público no lee perfiles');
await affects(as('admin', 'select * from profiles'), 6, 'el administrador los ve');
await affects(as(null, 'select * from people_names($1)', [[U.ana, U.colab, U.deleg]]), 1, 'el público solo ve el nombre de quien organiza un torneo público');
await affects(as('ana', 'select * from people_names($1)', [[U.colab, U.anot, U.deleg]]), 3, 'el dueño ve los nombres de su staff');
ok((await db.query("select count(*)::int n from profiles where full_name like '%@%' or full_name in ('ana', 'beto')")).rows[0].n === 0, 'el correo no se usa como nombre');
ok((await find('ana', 'beto@x.co')).id === U.beto, 'buscar por correo');
ok((await find('ana', 'nadie@x.co')).id === null, 'si no existe, devuelve id nulo');
await rejects(as(null, "select * from find_user_by_email('beto@x.co')"), 'el público no busca correos');
for (let i = 0; i < 15; i++) await as('ana', "select * from find_user_by_email('nadie@x.co')");
ok(/Demasiadas/.test(await rejects(as('ana', "select * from find_user_by_email('beto@x.co')"), 'límite de búsquedas')), 'mensaje del límite');
await rejects(as('ana', 'delete from email_lookups'), 'nadie borra su contador');
await as('beto', 'delete from tournaments where id = $1', [tBeto.id]);
const [t9] = await as('ana', "insert into tournaments (owner_id, name) values ($1, 'Para borrar') returning *", [U.ana]);
const [x9] = await as('ana', "insert into teams (tournament_id, name) values ($1, 'E') returning *", [t9.id]);
const [p9] = await as('ana', "insert into players (tournament_id, team_id, full_name) values ($1, $2, 'J') returning *", [t9.id, x9.id]);
const [m9] = await as('ana', 'insert into matches (tournament_id, home_team_id) values ($1, $2) returning *', [t9.id, x9.id]);
await as('ana', ev, [t9.id, m9.id, x9.id, p9.id, 'goal']);
await affects(as('ana', 'delete from tournaments where id = $1 returning id', [t9.id]), 1, 'borrar un torneo con eventos');

// ---------- Borrados y cambio de liga ----------
await as('ana', 'update tournaments set league_id = null where id = $1', [t.id]);
ok((await db.query('select athlete_id from players where id = $1', [pl.id])).rows[0].athlete_id === null, 'al salir de la liga se desvinculan');
await as('ana', 'update tournaments set league_id = $2 where id = $1', [t.id, lg.id]);
await as('ana', 'update players set athlete_id = $2 where id = $1', [pl.id, at.id]);
await as('colab', 'delete from phases where id = $1', [ph.id]);
ok((await db.query('select count(*)::int n from matches')).rows[0].n === 0, 'borrar la fase borra sus partidos');
await as('ana', 'delete from leagues where id = $1', [lg.id]);
const after = (await db.query('select (select count(*)::int from athletes) a, (select count(*)::int from athlete_private) p, (select count(*)::int from tournaments where league_id is null) t, (select count(*)::int from players) j')).rows[0];
ok(after.a === 0 && after.p === 0 && after.t === 2 && after.j === 2, 'borrar la liga conserva torneos y jugadores', JSON.stringify(after));

console.log(`${count - fails}/${count} pruebas del esquema correctas`);
process.exit(fails ? 1 : 0);
