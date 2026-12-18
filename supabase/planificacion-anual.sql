-- Planificación del año: el coach arma, semana por semana, la fase de cada alumno (definición,
-- volumen, mantenimiento… o las que se arme él, coach_phases) y sus calorías y macros, como en una planilla. Cuando arranca cada
-- semana, la app del alumno toma esas calorías y macros como su meta en Comida (semana_planificada).
-- Al lado de cada semana el coach ve el peso y los pasos promedio del alumno (los calcula la app con
-- body_weights y daily_logs, que ya puede leer).
--
-- Correr con el workflow "Supabase" → tarea sql → supabase/planificacion-anual.sql, después de
-- gimnasios-vinculo.sql (usa is_my_client y coach_client_ok). Se puede correr varias veces.
--
-- Una fila por alumno y semana (la semana empieza el lunes). Todo es opcional menos la semana: una
-- fila sin calorías deja la meta del plan alimenticio de siempre.
create table if not exists public.weekly_plan (
  client_id   uuid not null references public.profiles(id) on delete cascade,
  week_start  date not null,
  phase       text,
  kcal        int,
  carbs       int,
  fat         int,
  protein     int,
  note        text,
  created_by  uuid default auth.uid() references public.profiles(id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (client_id, week_start)
);

alter table public.weekly_plan drop constraint if exists weekly_plan_lunes;
alter table public.weekly_plan add constraint weekly_plan_lunes check (extract(isodow from week_start) = 1);
alter table public.weekly_plan drop constraint if exists weekly_plan_fase;
-- La fase es la clave de una de las fases del coach (coach_phases, más abajo): las de siempre
-- (reverse, definicion, mantenimiento…) o las que agrega él.
alter table public.weekly_plan add constraint weekly_plan_fase
  check (phase is null or phase ~ '^[a-z0-9_]{1,24}$');
alter table public.weekly_plan drop constraint if exists weekly_plan_numeros;
alter table public.weekly_plan add constraint weekly_plan_numeros check (
  (kcal is null or kcal between 0 and 20000) and (carbs is null or carbs between 0 and 2000)
  and (fat is null or fat between 0 and 2000) and (protein is null or protein between 0 and 2000));
alter table public.weekly_plan drop constraint if exists weekly_plan_nota;
alter table public.weekly_plan add constraint weekly_plan_nota check (note is null or char_length(note) <= 200);

-- Quién la tocó último es el coach que la cuenta (si el alumno cambia de coach, la del anterior no
-- se le aplica hasta que el nuevo la guarde). Fechas razonables y un tope de filas por alumno.
create or replace function public.weekly_plan_guardia()
returns trigger language plpgsql security definer set search_path = public as $$
declare hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  new.created_by := auth.uid();
  new.updated_at := now();
  if new.week_start < hoy - 1100 or new.week_start > hoy + 1100 then
    raise exception 'Elegí una semana de los próximos 3 años.' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.weekly_plan where client_id = new.client_id) >= 200 then
    raise exception 'Llegaste al máximo de semanas planificadas para este alumno.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.weekly_plan_guardia() from public, anon, authenticated;

drop trigger if exists weekly_plan_guardia on public.weekly_plan;
create trigger weekly_plan_guardia before insert or update on public.weekly_plan
  for each row execute function public.weekly_plan_guardia();

alter table public.weekly_plan enable row level security;
drop policy if exists "coach planifica el año" on public.weekly_plan;
create policy "coach planifica el año" on public.weekly_plan
  for all using (is_my_client(client_id)) with check (is_my_client(client_id));
drop policy if exists "alumno ve su planificación" on public.weekly_plan;
create policy "alumno ve su planificación" on public.weekly_plan
  for select using (client_id = auth.uid());
revoke all on public.weekly_plan from anon;

-- Las fases de cada coach, con el nombre que él quiera: una fila por coach con la lista
-- [{"k": clave, "n": nombre}, …] en orden. Sin fila, la app usa las de siempre (core/fases.js).
-- Le cambia el nombre a una y se ve así en todas las semanas de todos sus alumnos.
create table if not exists public.coach_phases (
  coach_id   uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  phases     jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.coach_phases drop constraint if exists coach_phases_lista;
alter table public.coach_phases add constraint coach_phases_lista
  check (jsonb_typeof(phases) = 'array' and jsonb_array_length(phases) <= 30);

-- Cada fase con su clave (letras minúsculas, números o _) y un nombre de 1 a 40 letras, sin
-- claves repetidas. La fila siempre queda a nombre del coach que la guarda.
create or replace function public.coach_phases_guardia()
returns trigger language plpgsql security definer set search_path = public as $$
declare e jsonb;
begin
  new.coach_id := auth.uid();
  new.updated_at := now();
  for e in select x from jsonb_array_elements(new.phases) x loop
    if jsonb_typeof(e) <> 'object' or coalesce(e->>'k', '') !~ '^[a-z0-9_]{1,24}$'
       or char_length(btrim(coalesce(e->>'n', ''))) not between 1 and 40 then
      raise exception 'Revisá los nombres de las fases (de 1 a 40 letras).' using errcode = 'P0001';
    end if;
  end loop;
  if (select count(distinct x->>'k') from jsonb_array_elements(new.phases) x) <> jsonb_array_length(new.phases) then
    raise exception 'Hay una fase repetida.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.coach_phases_guardia() from public, anon, authenticated;

drop trigger if exists coach_phases_guardia on public.coach_phases;
create trigger coach_phases_guardia before insert or update on public.coach_phases
  for each row execute function public.coach_phases_guardia();

alter table public.coach_phases enable row level security;
drop policy if exists "coach arma sus fases" on public.coach_phases;
create policy "coach arma sus fases" on public.coach_phases
  for all using (coach_id = auth.uid()) with check (coach_id = auth.uid());
revoke all on public.coach_phases from anon;

-- La semana de hoy (hora de Argentina) del alumno que la pide, si la planificó su coach actual.
-- Sin fila, o de un coach que ya no es el suyo: null.
create or replace function public.semana_planificada()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  lunes date := date_trunc('week', (now() at time zone 'America/Argentina/Buenos_Aires'))::date;
  w record;
  nombre text;
begin
  if me is null then return null; end if;
  select * into w from public.weekly_plan where client_id = me and week_start = lunes;
  if not found or w.created_by is null or not public.coach_client_ok(w.created_by, me) then return null; end if;
  -- El nombre de la fase como lo puso su coach (sin nombre propio, la app usa el de siempre).
  select e->>'n' into nombre from public.coach_phases c, jsonb_array_elements(c.phases) e
    where c.coach_id = w.created_by and e->>'k' = w.phase limit 1;
  return jsonb_build_object('week_start', w.week_start, 'phase', w.phase, 'phase_name', nombre, 'kcal', w.kcal,
    'carbs', w.carbs, 'fat', w.fat, 'protein', w.protein, 'note', w.note);
end $$;
revoke all on function public.semana_planificada() from public, anon;
grant execute on function public.semana_planificada() to authenticated;

notify pgrst, 'reload schema';
