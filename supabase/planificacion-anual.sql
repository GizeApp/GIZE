-- Planificación del año: el coach arma, semana por semana, la fase de cada alumno (definición,
-- volumen, mantenimiento…) y sus calorías y macros, como en una planilla. Cuando arranca cada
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
alter table public.weekly_plan add constraint weekly_plan_fase
  check (phase is null or phase in ('reverse','definicion','mantenimiento','volumen','recomposicion','vacaciones'));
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

-- La semana de hoy (hora de Argentina) del alumno que la pide, si la planificó su coach actual.
-- Sin fila, o de un coach que ya no es el suyo: null.
create or replace function public.semana_planificada()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  lunes date := date_trunc('week', (now() at time zone 'America/Argentina/Buenos_Aires'))::date;
  w record;
begin
  if me is null then return null; end if;
  select * into w from public.weekly_plan where client_id = me and week_start = lunes;
  if not found or w.created_by is null or not public.coach_client_ok(w.created_by, me) then return null; end if;
  return jsonb_build_object('week_start', w.week_start, 'phase', w.phase, 'kcal', w.kcal,
    'carbs', w.carbs, 'fat', w.fat, 'protein', w.protein, 'note', w.note);
end $$;
revoke all on function public.semana_planificada() from public, anon;
grant execute on function public.semana_planificada() to authenticated;

notify pgrst, 'reload schema';
