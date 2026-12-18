// Planificación del año en la ficha del alumno (Estadísticas → «Planificación del año»,
// coach/planificacion.js): el coach la empieza (12 semanas desde este lunes con la etapa de la ficha
// y la meta del plan alimenticio), ve el peso y los pasos promedio de cada semana, al escribir los
// macros las calorías salen solas, copia una semana a la de abajo, saca una y guarda: van solo las
// semanas en un upsert a weekly_plan (client_id, week_start) y las sacadas con un delete. Sin la
// tabla en la base, la ficha carga igual y la sección lo avisa.
import { newPage, wait, text } from './lib.mjs';

const COACH = { id: '33333333-3333-3333-3333-333333333333', email: 'coach@prueba.test', aud: 'authenticated', role: 'authenticated' };
const A1 = '44444444-4444-4444-4444-444444444444';
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const lunes = (n = 0) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 7 * n); return ymd(d); };
const dia = (l, n) => { const d = new Date(l + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d); };

async function open(base, { sinTabla = false } = {}){
  const posts = [], dels = [];
  let guardadas = [];
  const L0 = lunes();
  const pg = await newPage({ user: COACH, viewport: { width: 1100, height: 900 },
    handlers: {
      '/profiles': (r, J, i) => { if (i.m !== 'GET') return undefined; const me = { id: COACH.id, role: 'coach', full_name: 'Coach Prueba' };
        if (/coach_id=eq/.test(i.url.search)) return J([{ id: A1, full_name: 'Kevin Alumno' }]); return J(i.one ? me : [me]); },
      '/coach_billing': (r, J, i) => { const b = { coach_id: COACH.id, plan: 'cortesia', max_clients: 25, trial_ends_at: '2099-01-01T00:00:00Z' }; return J(i.one ? b : [b]); },
      '/client_info': (r, J, i) => i.m === 'GET' ? J(i.one ? { client_id: A1, stage: 'Definición' } : [{ client_id: A1, stage: 'Definición' }]) : undefined,
      '/nutrition': (r, J, i) => { if (i.m !== 'GET') return undefined; const n = { client_id: A1, kcal: 2645, carbs: 365, fat: 65, protein: 150, plan: null }; return J(i.one ? n : [n]); },
      '/body_weights': (r, J, i) => i.m === 'GET' ? J(/client_id=eq\.4444/.test(i.url.search) ? [
        { client_id: A1, measured_on: dia(L0, -6), kg: 73 }, { client_id: A1, measured_on: dia(L0, 0), kg: 70 }, { client_id: A1, measured_on: dia(L0, 1), kg: 71 }] : []) : undefined,
      '/daily_logs': (r, J, i) => i.m === 'GET' ? J(/client_id=eq\.4444/.test(i.url.search) ? [
        { client_id: A1, log_date: dia(L0, 0), steps: 10000 }, { client_id: A1, log_date: dia(L0, 1), steps: 12000 }, { client_id: A1, log_date: dia(L0, 2), steps: 0 }] : []) : undefined,
      '/weekly_plan': (r, J, i) => {
        if (sinTabla) return J({ code: 'PGRST205', message: "Could not find the table 'public.weekly_plan' in the schema cache" }, 404);
        if (i.m === 'GET') return J(guardadas);
        if (i.m === 'POST') { const rows = JSON.parse(i.body); posts.push({ q: decodeURIComponent(i.url.search), rows }); guardadas = rows.map(x => Object.assign({}, x)); return J(rows, 201); }
        if (i.m === 'DELETE') { dels.push(decodeURIComponent(i.url.search)); return J([], 200); }
        return undefined;
      },
    } });
  await pg.p.goto(base + '/app/'); await wait(3500);
  await pg.p.click(`[data-coach="open"][data-id="${A1}"]`); await wait(1500);
  await pg.p.click('[data-coach="client-tab"][data-t="stats"]'); await wait(300);
  return Object.assign(pg, { posts, dels, L0 });
}
const filas = p => p.$$eval('#coachHost .pa-tbl tbody tr', l => l.map(tr => ({
  fase: tr.querySelector('select').value, nums: [...tr.querySelectorAll('input')].map(x => x.value), datos: [...tr.querySelectorAll('td.pa-dato')].map(x => x.textContent), hoy: tr.classList.contains('pa-hoy') })));

export default async function ({ base, t }){
  {
    const { p, errs, posts, dels, L0, close } = await open(base);
    t.has(await text(p, '#coachHost'), 'Planificación del año', 'la tarjeta está en Estadísticas');
    t.has(await text(p, '[data-coach="sec-open"][data-v="anual"]'), 'Sin planificar', 'todavía sin planificar');
    await p.click('[data-coach="sec-open"][data-v="anual"]'); await wait(300);
    t.has(await text(p, '#coachHost'), 've esas calorías y macros como su meta en Comida', 'explica que se le aplican al alumno');
    await p.click('[data-coach="pa-start"]'); await wait(300);
    let f = await filas(p);
    t.eq(f.length, 12, 'arranca con 12 semanas');
    t.eq(f[0].fase, 'definicion', 'con la etapa de la ficha');
    t.eq(f[0].nums, ['2645', '365', '65', '150'], 'y la meta del plan alimenticio');
    t.ok(f[0].hoy && !f[1].hoy, 'la primera es la semana de hoy');
    t.eq(f[0].datos, ['70,5 kg', '11.000'], 'peso y pasos promedio de la semana (los días sin pasos no cuentan)');
    t.eq(f[1].datos, ['—', '—'], 'semanas que no llegaron: sin datos');
    // Carbos de la semana 2: las calorías salen solas.
    await p.fill('#coachHost [data-coach="pa-carbs"][data-i="1"]', '315'); await wait(100);
    t.eq(await p.inputValue('#coachHost [data-coach="pa-kcal"][data-i="1"]'), '2445', 'las calorías se calculan con los macros');
    await p.selectOption('#coachHost [data-coach="pa-phase"][data-i="1"]', 'volumen'); await wait(100);
    await p.click('#coachHost [data-coach="pa-down"][data-i="1"]'); await wait(200);
    f = await filas(p);
    t.eq([f[2].fase, f[2].nums], ['volumen', ['2445', '315', '65', '150']], 'copiar a la semana de abajo');
    await p.click('#coachHost [data-coach="pa-del"][data-i="11"]'); await wait(200);
    t.eq((await filas(p)).length, 11, 'sacar una semana');
    const aviso = await p.evaluate(async () => (await import('/app/screens/coach/index.js')).clientUnsaved());
    t.has(aviso, 'la planificación del año', 'sin guardar: avisa antes de salir');
    await p.click('#coachHost [data-coach="pa-save"]'); await wait(800);
    t.eq(posts.length, 1, 'se guarda en un solo pedido');
    t.has(posts[0] && posts[0].q, 'on_conflict=client_id,week_start', 'upsert por alumno y semana');
    const rows = (posts[0] && posts[0].rows) || [];
    t.eq(rows.length, 11, 'van las 11 semanas');
    t.eq(rows[0], { client_id: A1, week_start: L0, phase: 'definicion', kcal: 2645, carbs: 365, fat: 65, protein: 150 }, 'cada semana con su lunes, fase, calorías y macros');
    t.eq(rows.map(r => r.week_start), Array.from({ length: 11 }, (_, k) => lunes(k)), 'semanas seguidas, desde este lunes');
    t.eq(dels, [], 'nada para borrar todavía');
    t.has(await text(p, '#coachHost'), 'Guardar planificación', 'sigue en la sección');
    t.eq(await p.evaluate(async () => (await import('/app/screens/coach/index.js')).clientUnsaved()), '', 'guardada: sin cambios pendientes');
    // En «Plan alimenticio», el aviso de que esta semana manda la planificación.
    await p.click('[data-coach="client-tab"][data-t="plan"]'); await wait(300);
    t.has(await text(p, '#coachHost .pa-aviso'), 'Esta semana Kevin tiene la meta de la planificación del año (Definición): 2.645 kcal', 'el plan alimenticio avisa la meta de esta semana');
    await p.click('[data-coach="client-tab"][data-t="stats"]'); await wait(300);
    await p.click('[data-coach="sec-open"][data-v="anual"]'); await wait(300);
    // Sacar la última y guardar: va un delete de esa semana y ningún upsert.
    await p.click('#coachHost [data-coach="pa-del"][data-i="10"]'); await wait(200);
    await p.click('#coachHost [data-coach="pa-save"]'); await wait(800);
    t.eq(posts.length, 1, 'sin cambios en las demás, no se vuelven a mandar');
    t.ok(dels.length === 1 && dels[0].includes('week_start=in.(' + lunes(10) + ')') && dels[0].includes('client_id=eq.' + A1), 'se borra solo la semana sacada: ' + dels.join(' | '));
    t.eq(errs, [], 'errores de la página');
    await close();
  }
  // Sin la tabla en la base: la ficha carga y la sección lo avisa.
  {
    const { p, errs, close } = await open(base, { sinTabla: true });
    t.has(await text(p, '[data-coach="sec-open"][data-v="anual"]'), 'Todavía no está disponible', 'sin la tabla: la tarjeta lo dice');
    t.has(await text(p, '#coachHost'), 'Peso corporal', 'y la ficha carga igual');
    t.eq(errs, [], 'errores de la página (sin tabla)');
    await close();
  }
}
