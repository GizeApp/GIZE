// supabase/planificacion-anual.sql (planificación del año del coach), leído: acá no hay Postgres.
// Revisa que solo el coach del alumno escriba sus semanas y el alumno solo lea las suyas, que nada
// quede para anon, una fila por alumno y semana (el upsert de la app) y que la semana empiece el
// lunes, límites de los números, que semana_planificada solo dé la semana de hoy del que la pide y
// solo si la planificó su coach actual, y que se pueda volver a correr.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sql = fs.readFileSync(path.join(ROOT, 'supabase/planificacion-anual.sql'), 'utf8');
const code = sql.replace(/--[^\n]*/g, '');
const fn = name => { const i = code.indexOf('create or replace function public.' + name + '('); if (i < 0) return ''; const a = code.indexOf('$$', i), b = code.indexOf('$$', a + 2); return code.slice(i, b + 2); };

export default async ({ t }) => {
  t.has(sql, 'Correr con el workflow "Supabase" → tarea sql → supabase/planificacion-anual.sql', 'encabezado: cómo correrlo');
  t.has(sql, 'después de\n-- gimnasios-vinculo.sql', 'encabezado: después de gimnasios-vinculo (usa coach_client_ok)');
  t.has(sql, 'Se puede correr varias veces', 'encabezado: se puede correr varias veces');
  t.ok(/create table if not exists public\.weekly_plan/.test(code), 'la tabla se crea solo si no está');
  t.ok(/client_id\s+uuid not null references public\.profiles\(id\) on delete cascade/.test(code), 'se borra con la cuenta del alumno');
  t.ok(/primary key \(client_id, week_start\)/.test(code), 'una fila por alumno y semana (on_conflict=client_id,week_start de la app)');
  t.ok(/extract\(isodow from week_start\) = 1/.test(code), 'la semana empieza el lunes');
  t.ok(/phase in \('reverse','definicion','mantenimiento','volumen','recomposicion','vacaciones'\)/.test(code), 'las fases son las de la app (core/fases.js)');
  t.ok(/kcal between 0 and 20000/.test(code) && /protein between 0 and 2000/.test(code), 'números con tope');
  t.ok(/char_length\(note\) <= 200/.test(code), 'nota corta');
  t.ok(/>= 200/.test(fn('weekly_plan_guardia')) && /hoy \+ 1100/.test(fn('weekly_plan_guardia')), 'tope de semanas por alumno y de fechas');
  t.ok(/new\.created_by := auth\.uid\(\)/.test(fn('weekly_plan_guardia')), 'la fila queda a nombre del coach que la tocó último');
  t.ok(/alter table public\.weekly_plan enable row level security/.test(code), 'RLS prendido');
  t.ok(/for all using \(is_my_client\(client_id\)\) with check \(is_my_client\(client_id\)\)/.test(code), 'el coach solo toca las de sus alumnos');
  t.ok(/for select using \(client_id = auth\.uid\(\)\)/.test(code), 'el alumno solo lee las suyas');
  t.ok(!/create policy[^;]*weekly_plan[^;]*for (insert|update|delete)[^;]*auth\.uid\(\)/.test(code), 'el alumno no escribe');
  t.ok(/revoke all on public\.weekly_plan from anon/.test(code) && !/grant[^;]*to anon/.test(code), 'nada para anon');
  const sp = fn('semana_planificada');
  t.ok(/client_id = me and week_start = lunes/.test(sp), 'semana_planificada: solo la semana de hoy del que la pide');
  t.ok(/America\/Argentina\/Buenos_Aires/.test(sp), 'con la fecha de Argentina');
  t.ok(/coach_client_ok\(w\.created_by, me\)/.test(sp), 'y solo si la planificó su coach actual');
  t.ok(/revoke all on function public\.semana_planificada\(\) from public, anon;\s*grant execute on function public\.semana_planificada\(\) to authenticated;/.test(code), 'semana_planificada: solo con sesión');
  t.ok(/revoke all on function public\.weekly_plan_guardia\(\) from public, anon, authenticated/.test(code), 'la guardia no se llama de afuera');
  t.ok((code.match(/drop policy if exists/g) || []).length === 2 && (code.match(/drop constraint if exists/g) || []).length === 4 && /drop trigger if exists/.test(code), 'se puede volver a correr (borra antes de crear)');
  t.ok(/notify pgrst, 'reload schema'/.test(code), 'la API ve la tabla sin esperar');
  t.ok(!/@[a-z0-9-]+\.[a-z]/i.test(sql), 'sin mails ni datos de nadie');
};
