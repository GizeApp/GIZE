// Planificación del año (supabase/planificacion-anual.sql): cuando arranca una semana que el coach
// planificó con calorías, Comida del alumno usa esas calorías y macros como meta (el resto del plan
// alimenticio sigue igual) y «Editar meta» dice la fase (con el nombre que le puso el coach, si
// le cambió el nombre o es una fase suya). Sin semana planificada (o si la función
// todavía no está en la base), queda la meta del plan alimenticio.
import { newPage, wait, text, ALUMNO, profile } from './lib.mjs';

const PLAN = { kcal: 2645, protein: 150, carbs: 365, fat: 65, plan: { habits: ['Caminar 30 min'] } };
const SEMANA = { week_start: '2026-10-19', phase: 'definicion', kcal: 2445, carbs: 315, fat: 65, protein: 150 };
const bars = p => p.$$eval('.macros .macro-top span', l => l.map(e => e.textContent.trim()));

async function open(base, np, semana){
  const rpc = [];
  const pg = await newPage({ user: ALUMNO,
    state: { days: [{ id: 'd1', name: 'A', exercises: [] }], sessions: [], weights: [], daily: {} },
    handlers: {
      '/profiles': profile('client', { coach_id: 'c1' }),
      '/nutrition': (r, J, i) => i.m === 'GET' ? J(i.one ? np : [np]) : undefined,
      '/rpc/semana_planificada': (r, J) => { rpc.push(1); return semana === 'falla' ? J({ code: 'PGRST202', message: 'Could not find the function' }, 404) : J(semana); },
    } });
  await pg.p.goto(base + '/app/'); await wait(2500);
  await pg.p.click('#nav-comida'); await wait(500);
  return Object.assign(pg, { rpc });
}

export default async function ({ base, t }){
  // 1) Semana planificada: la meta es la de la semana.
  {
    const { p, errs, rpc, close } = await open(base, PLAN, SEMANA);
    t.ok(rpc.length > 0, 'la app pide la semana planificada');
    t.has(await text(p, '.ring-lbl'), 'de 2.445 kcal', 'el anillo usa las calorías de la semana');
    t.eq(await bars(p), ['0 / 150 g', '0 / 315 g', '0 / 65 g'], 'las barras usan los macros de la semana');
    await p.click('[data-action="cal-open"]'); await wait(300);
    const v = await text(p, '#view');
    t.has(v, 'Meta de esta semana · Definición', '«Editar meta» dice la fase de la semana');
    t.has(v, '2.445', 'y las calorías de la semana');
    t.ok(!!(await p.$('[data-action="cal-cancel"]')), 'se puede volver');
    t.eq(errs, [], 'errores de la página (semana planificada)');
    await close();
  }
  // 2) Sin semana planificada: la meta del plan alimenticio.
  {
    const { p, errs, close } = await open(base, PLAN, null);
    t.has(await text(p, '.ring-lbl'), 'de 2.645 kcal', 'sin semana: la meta del plan');
    await p.click('[data-action="cal-open"]'); await wait(300);
    t.ok(!(await text(p, '#view')).includes('Meta de esta semana'), 'sin semana no habla de la planificación');
    t.eq(errs, [], 'errores de la página (sin semana)');
    await close();
  }
  // 3) La función todavía no está en la base: sigue igual que antes.
  {
    const { p, errs, close } = await open(base, PLAN, 'falla');
    t.has(await text(p, '.ring-lbl'), 'de 2.645 kcal', 'sin la función: la meta del plan');
    t.eq(errs, [], 'errores de la página (sin la función)');
    await close();
  }
  // 5) Fase propia del coach: se ve con el nombre que él le puso.
  {
    const { p, errs, close } = await open(base, PLAN, Object.assign({}, SEMANA, { phase: 'cmabc1236', phase_name: 'Peak week' }));
    await p.click('[data-action="cal-open"]'); await wait(300);
    t.has(await text(p, '#view'), 'Meta de esta semana · Peak week', 'la fase con el nombre del coach');
    t.eq(errs, [], 'errores de la página (fase propia)');
    await close();
  }
  // 4) Semana planificada sin plan alimenticio cargado: igual hay meta del coach.
  {
    const { p, errs, close } = await open(base, null, SEMANA);
    t.has(await text(p, '.ring-lbl'), 'de 2.445 kcal', 'sin plan alimenticio, la semana igual pone la meta');
    t.eq(errs, [], 'errores de la página (sin plan)');
    await close();
  }
}
