// «Planificación del año», en Estadísticas de la ficha del alumno: el coach arma semana por semana
// la fase (definición, volumen, mantenimiento…) y las calorías y macros, como en su planilla. Al
// lado de cada semana ve el peso y los pasos promedio del alumno (body_weights y daily_logs, que ya
// están en la ficha). Cuando arranca una semana, la app del alumno toma esas calorías y macros como
// su meta en Comida (supabase/planificacion-anual.sql → semana_planificada, core/supabase.js).
//
// Lo que se edita queda en d.paForm hasta «Guardar planificación»: las semanas cambiadas van con un
// upsert y las borradas con un delete. Al escribir los macros, las calorías se calculan solas
// (4 por gramo de carbos y proteína, 9 por gramo de grasa); también se pueden escribir a mano.
//
// Las fases son las del coach (CoachState.paFases, tabla coach_phases): arranca con las de siempre
// y con «Editar fases» les cambia el nombre, saca las que no usa o agrega las suyas. La lista vale
// para todos sus alumnos; la base guarda la clave de cada fase, así un nombre nuevo se ve en todas
// las semanas y en la app del alumno.
import { State } from '../../core/state.js';
import { fasesNoTable, planNoTable, sbOk } from '../../core/supabase.js';
import { esc, fmtDate, mondayOf, today, ymd } from '../../core/utils.js';
import { FASES, faseNombre } from '../../core/fases.js';
import { weeklyAvg } from './clientes.js';
import { renderCoach } from './index.js';
import { CoachState } from './state.js';

// La etapa de la ficha (client_info.stage) para arrancar la planificación con esa fase.
const DE_ETAPA = { "Volumen": "volumen", "Mantenimiento": "mantenimiento", "Recomposición": "recomposicion", "Definición": "definicion", "Déficit": "definicion" };
const NUMS = ["kcal", "carbs", "fat", "protein"];
const MAX_SEMANAS = 200;
const MAX_FASES = 30;

// Las fases del coach ([{k, n}, …]); sin lista guardada (o sin la tabla), las de siempre.
const deSiempre = () => FASES.map(x => ({ k: x[0], n: x[1] }));
const fases = () => Array.isArray(CoachState.paFases) ? CoachState.paFases : deSiempre();
const nombre = k => faseNombre(k, fases());
// Color de la fase en la tabla: las de siempre tienen el suyo; las agregadas, uno de 6 según su lugar.
const claseFase = k => !k ? "nada" : FASES.some(x => x[0] === k) ? k : "c" + (Math.max(0, fases().findIndex(x => x.k === k)) % 6);

const sumarDias = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return ymd(d); };
const num = v => { const n = parseInt(String(v == null ? "" : v).replace(/\D/g, ""), 10); return isFinite(n) ? n : null; };
const kcalDe = r => (r.carbs != null && r.fat != null && r.protein != null) ? r.carbs * 4 + r.protein * 4 + r.fat * 9 : null;
const limpia = r => ({ week_start: r.week_start, phase: r.phase || null, kcal: num(r.kcal), carbs: num(r.carbs), fat: num(r.fat), protein: num(r.protein) });
const igual = (a, b) => JSON.stringify(limpia(a)) === JSON.stringify(limpia(b));

// Las filas que se están editando (las guardadas si todavía no se tocó nada).
function form(d) {
  if (!d.paForm) d.paForm = { rows: (d.weekly || []).map(limpia).sort((a, b) => a.week_start.localeCompare(b.week_start)), dirty: false };
  return d.paForm;
}
export const planAnualDirty = d => !!(d && d.paForm && d.paForm.dirty) || !!(CoachState.paFasesForm && CoachState.paFasesForm.dirty);

// «Editar fases»: la lista del coach para cambiarles el nombre, sacar o agregar. Vale para todos sus alumnos.
function editorFases() {
  const f = CoachState.paFasesForm; if (!f) return "";
  return '<div class="pa-fases-ed"><div class="form-sub">Cambiales el nombre, sacá las que no usás o agregá las tuyas. Las fases valen para todos tus alumnos.</div>' +
    f.rows.map((x, i) => '<div class="pa-fase-fila"><span class="pa-fase-color pa-f-' + (FASES.some(y => y[0] === x.k) ? x.k : "c" + (i % 6)) + '"></span>' +
      '<input class="pa-fase-nom" data-coach="pa-fn" data-i="' + i + '" maxlength="40" value="' + esc(x.n) + '" placeholder="Nombre de la fase" aria-label="Nombre de la fase ' + (i + 1) + '">' +
      '<button class="pa-btn" data-coach="pa-fdel" data-i="' + i + '" title="Sacar esta fase" aria-label="Sacar la fase ' + (i + 1) + '">×</button></div>').join("") +
    (f.rows.length < MAX_FASES ? '<button class="co-add-day" data-coach="pa-fadd">+ Agregar fase</button>' : '') +
    '<div class="pa-mas-fila"><button class="co-save-rt" data-coach="pa-fsave"' + (f.saving ? " disabled" : "") + '>' + (f.saving ? "Guardando…" : "Guardar fases") + '</button>' +
    '<button class="co-add-day" data-coach="pa-fcancel">Cancelar</button></div></div>';
}

// Promedio de pasos por semana (lunes), con los días que tienen pasos.
function pasosSemana(daily) {
  const wk = {};
  (daily || []).forEach(r => { const s = Number(r.steps) || 0; if (s > 0 && r.log_date) { const k = mondayOf(r.log_date); (wk[k] = wk[k] || []).push(s); } });
  const out = {}; Object.keys(wk).forEach(k => { out[k] = Math.round(wk[k].reduce((a, b) => a + b, 0) / wk[k].length); });
  return out;
}

// Texto de la tarjeta en el menú de Estadísticas.
export function planAnualTile(d) {
  if (d.weeklyError === "tabla") return "Todavía no está disponible";
  const rows = d.weekly || []; if (!rows.length) return "Sin planificar";
  const hoy = mondayOf(today()), w = rows.find(r => r.week_start === hoy);
  return rows.length + (rows.length === 1 ? " semana" : " semanas") + (w && w.phase && nombre(w.phase) ? " · esta semana: " + nombre(w.phase) : "");
}

export function renderPlanAnual(d) {
  if (d.weeklyError === "tabla") return '<div class="cal-hint">La planificación del año todavía no está disponible. Avisale al equipo de GIZE.</div>';
  if (d.weeklyError) return '<div class="cal-hint">No se pudo cargar la planificación. Tocá «Actualizar».</div>';
  const f = form(d), rows = f.rows;
  const intro = '<div class="form-sub pa-intro">Planificá cada semana la fase, las calorías y los macros. Cuando empieza cada semana, ' +
    esc(String(d.name || "tu alumno").split(" ")[0]) + ' ve esas calorías y macros como su meta en Comida.</div>';
  if (!rows.length) return intro + '<button class="co-save-rt" data-coach="pa-start">Empezar planificación</button>';
  const hoy = mondayOf(today());
  const peso = {}; weeklyAvg(d.weights).forEach(a => { peso[a.date] = a.kg; });
  const pasos = pasosSemana(d.daily);
  const lista = fases();
  // Una semana con una fase que el coach sacó de su lista la conserva (con su nombre de siempre, si tenía).
  const sel = (r, i) => '<select class="pa-fase pa-f-' + claseFase(r.phase) + '" data-coach="pa-phase" data-i="' + i + '" aria-label="Fase de la semana ' + (i + 1) + '">' +
    '<option value="">—</option>' + lista.map(x => '<option value="' + esc(x.k) + '"' + (r.phase === x.k ? " selected" : "") + '>' + esc(x.n) + '</option>').join("") +
    (r.phase && !lista.some(x => x.k === r.phase) ? '<option value="' + esc(r.phase) + '" selected>' + esc(faseNombre(r.phase) || "Fase borrada") + '</option>' : '') + '</select>';
  const inp = (r, i, k, lbl) => '<input class="pa-num" inputmode="numeric" data-coach="pa-' + k + '" data-i="' + i + '" value="' + (r[k] == null ? "" : r[k]) + '" aria-label="' + lbl + ' de la semana ' + (i + 1) + '">';
  const body = rows.map((r, i) => {
    const pk = peso[r.week_start], ps = pasos[r.week_start];
    return '<tr class="' + (r.week_start === hoy ? "pa-hoy" : "") + '">' +
      '<td class="pa-n">' + (i + 1) + '</td><td class="dt">' + esc(fmtDate(r.week_start)) + (r.week_start === hoy ? ' <span class="pa-tag">Hoy</span>' : '') + '</td>' +
      '<td>' + sel(r, i) + '</td><td>' + inp(r, i, "kcal", "Calorías") + '</td><td>' + inp(r, i, "carbs", "Carbohidratos") + '</td><td>' + inp(r, i, "fat", "Grasas") + '</td><td>' + inp(r, i, "protein", "Proteínas") + '</td>' +
      '<td class="pa-dato">' + (pk ? pk.toFixed(1).replace(".", ",") + " kg" : "—") + '</td><td class="pa-dato">' + (ps ? ps.toLocaleString("es-AR") : "—") + '</td>' +
      '<td class="pa-acc"><button class="pa-btn" data-coach="pa-down" data-i="' + i + '" title="Copiar a la semana de abajo" aria-label="Copiar la semana ' + (i + 1) + ' a la de abajo"' + (i === rows.length - 1 ? " disabled" : "") + '>↓</button>' +
      '<button class="pa-btn" data-coach="pa-del" data-i="' + i + '" title="Sacar esta semana" aria-label="Sacar la semana ' + (i + 1) + '">×</button></td></tr>';
  }).join("");
  return intro + editorFases() +
    '<div class="pa-mas-fila"><button class="co-add-day pa-mas" data-coach="pa-prev">+ Semana antes</button>' +
    (CoachState.paFases !== null && !CoachState.paFasesForm ? '<button class="co-add-day pa-mas" data-coach="pa-fases">Editar fases</button>' : '') + '</div>' +
    '<div class="pa-wrap"><table class="co-tbl pa-tbl"><thead><tr><th>Sem.</th><th>Lunes</th><th>Fase</th><th>Kcal</th><th>Carbos</th><th>Grasas</th><th>Prot.</th><th>Peso prom.</th><th>Pasos prom.</th><th></th></tr></thead><tbody>' + body + '</tbody></table></div>' +
    '<div class="pa-mas-fila"><button class="co-add-day" data-coach="pa-add" data-n="1">+ 1 semana</button><button class="co-add-day" data-coach="pa-add" data-n="4">+ 4 semanas</button></div>' +
    (f.dirty ? '<div class="co-unsaved" role="status">Tenés cambios sin guardar.</div>' : '') +
    '<button class="co-save-rt" data-coach="pa-save"' + (f.saving ? " disabled" : "") + '>' + (f.saving ? "Guardando…" : "Guardar planificación") + '</button>';
}

// Arriba del plan alimenticio: si la semana de hoy está planificada con calorías, esa es la meta
// que ve el alumno (no las de las comidas del plan).
export function avisoSemanaPlan(d) {
  const w = (d.weekly || []).find(r => r.week_start === mondayOf(today()));
  if (!w || !(+w.kcal > 0)) return "";
  return '<div class="co-unsaved pa-aviso" role="note">Esta semana ' + esc(String(d.name || "tu alumno").split(" ")[0]) + ' tiene la meta de la planificación del año' +
    (w.phase && nombre(w.phase) ? ' (' + esc(nombre(w.phase)) + ')' : '') + ': <b>' + Number(w.kcal).toLocaleString("es-AR") + ' kcal</b>. Se cambia desde Estadísticas → Planificación del año.</div>';
}

// Una semana nueva igual a la de referencia (sin referencia: la fase de la ficha y la meta del plan alimenticio).
function nueva(d, week_start, ref) {
  if (ref) return Object.assign(limpia(ref), { week_start });
  const p = d.plan || {}, st = d.info && d.info.stage;
  const r = { week_start, phase: DE_ETAPA[st] || null, kcal: num(p.kcal), carbs: num(p.carbs), fat: num(p.fat), protein: num(p.protein) };
  return limpia(r);
}

// Clicks (data-coach="pa-…"). Devuelve true si era de acá.
export async function planAnualAction(a, b) {
  const d = CoachState.coachData; if (!d || d.lectura) return false;
  const f = form(d), i = parseInt(b.dataset.i, 10), ff = CoachState.paFasesForm;
  const lleno = () => { if (f.rows.length >= MAX_SEMANAS) { alert("Llegaste al máximo de " + MAX_SEMANAS + " semanas planificadas."); return true; } return false; };
  if (a === "pa-start") {
    const lunes = mondayOf(today());
    for (let k = 0; k < 12; k++) f.rows.push(nueva(d, sumarDias(lunes, 7 * k), k ? f.rows[0] : null));
    f.dirty = true;
  } else if (a === "pa-add") {
    const n = parseInt(b.dataset.n, 10) || 1;
    for (let k = 0; k < n; k++) { if (lleno()) break; const ult = f.rows[f.rows.length - 1]; f.rows.push(nueva(d, ult ? sumarDias(ult.week_start, 7) : mondayOf(today()), ult)); }
    f.dirty = true;
  } else if (a === "pa-prev") {
    if (lleno()) return true;
    const pri = f.rows[0]; f.rows.unshift(nueva(d, pri ? sumarDias(pri.week_start, -7) : mondayOf(today()), pri)); f.dirty = true;
  } else if (a === "pa-down") {
    if (!(i >= 0 && i < f.rows.length - 1)) return true;
    f.rows[i + 1] = Object.assign(limpia(f.rows[i]), { week_start: f.rows[i + 1].week_start }); f.dirty = true;
  } else if (a === "pa-del") {
    if (!(i >= 0 && i < f.rows.length)) return true;
    f.rows.splice(i, 1); f.dirty = true;
  } else if (a === "pa-save") {
    await guardar(d, f); return true;
  } else if (a === "pa-fases") {
    CoachState.paFasesForm = { rows: fases().map(x => ({ k: x.k, n: x.n })), dirty: false };
  } else if (a === "pa-fadd") {
    if (!ff || ff.rows.length >= MAX_FASES) return true;
    ff.rows.push({ k: "c" + Date.now().toString(36) + ff.rows.length, n: "" }); ff.dirty = true;
    renderCoach();
    const ins = document.querySelectorAll('[data-coach="pa-fn"]'); if (ins.length) ins[ins.length - 1].focus();
    return true;
  } else if (a === "pa-fdel") {
    if (!ff || !(i >= 0 && i < ff.rows.length)) return true;
    ff.rows.splice(i, 1); ff.dirty = true;
  } else if (a === "pa-fcancel") {
    CoachState.paFasesForm = null;
  } else if (a === "pa-fsave") {
    if (ff) await guardarFases(ff); return true;
  } else return false;
  renderCoach(); return true;
}

// Lo que se escribe en la tabla. Sin redibujar (el campo conserva el foco), salvo la fase (cambia el color).
export function planAnualInput(a, el) {
  const d = CoachState.coachData; if (!d || d.lectura) return;
  const f = form(d), r = f.rows[parseInt(el.dataset.i, 10)]; if (!r) return;
  if (a === "pa-fn") { const ff = CoachState.paFasesForm, x = ff && ff.rows[parseInt(el.dataset.i, 10)]; if (x) { x.n = el.value; ff.dirty = true; } return; }
  const k = a.slice(3);
  if (k === "phase") { r.phase = el.value || null; f.dirty = true; el.className = "pa-fase pa-f-" + claseFase(r.phase); return; }
  if (NUMS.indexOf(k) < 0) return;
  r[k] = num(el.value); f.dirty = true;
  // Con los tres macros, las calorías salen solas.
  if (k !== "kcal") {
    const kc = kcalDe(r);
    if (kc != null) { r.kcal = kc; const ki = el.closest("tr") && el.closest("tr").querySelector('[data-coach="pa-kcal"]'); if (ki) ki.value = kc; }
  }
}

async function guardar(d, f) {
  if (f.saving) return;
  const id = d.id, antes = {}; (d.weekly || []).forEach(r => { antes[r.week_start] = r; });
  const vistas = {}, cambios = [];
  for (const r of f.rows) {
    if (vistas[r.week_start]) { alert("La semana del " + fmtDate(r.week_start) + " está dos veces. Sacá una."); return; }
    vistas[r.week_start] = 1;
    if (r.kcal != null && r.kcal > 20000) { alert("Revisá las calorías de la semana del " + fmtDate(r.week_start) + "."); return; }
    if ([r.carbs, r.fat, r.protein].some(v => v != null && v > 2000)) { alert("Revisá los macros de la semana del " + fmtDate(r.week_start) + "."); return; }
    if (!antes[r.week_start] || !igual(antes[r.week_start], r)) cambios.push(Object.assign({ client_id: id }, limpia(r)));
  }
  const borrar = Object.keys(antes).filter(w => !vistas[w]);
  f.saving = true; renderCoach();
  try {
    if (cambios.length) sbOk(await State.sb.from("weekly_plan").upsert(cambios, { onConflict: "client_id,week_start" }));
    if (borrar.length) sbOk(await State.sb.from("weekly_plan").delete().eq("client_id", id).in("week_start", borrar));
    const r = await State.sb.from("weekly_plan").select("week_start, phase, kcal, carbs, fat, protein, note").eq("client_id", id).order("week_start");
    if (CoachState.coachData !== d) return;
    if (!r.error) d.weekly = r.data || [];
    d.paForm = null;
    alert("Planificación guardada ✓");
  } catch (e) {
    f.saving = false;
    alert("No se pudo guardar: " + ((e && e.message) || e));
  }
  if (d.paForm) d.paForm.saving = false;
  renderCoach();
}

async function guardarFases(ff) {
  if (ff.saving) return;
  const rows = ff.rows.map(x => ({ k: x.k, n: String(x.n || "").trim() })), vistos = {};
  if (!rows.length) { alert("Dejá al menos una fase."); return; }
  for (const x of rows) {
    if (!x.n) { alert("Ponele nombre a todas las fases (o sacá las que están vacías)."); return; }
    if (x.n.length > 40) { alert("«" + x.n.slice(0, 40) + "…» es muy largo: hasta 40 letras."); return; }
    const c = x.n.toLowerCase(); if (vistos[c]) { alert("Hay dos fases que se llaman «" + x.n + "»."); return; }
    vistos[c] = 1;
  }
  const u = State.cloudUser; if (!u) return;
  ff.saving = true; renderCoach();
  try {
    sbOk(await State.sb.from("coach_phases").upsert({ coach_id: u.id, phases: rows }, { onConflict: "coach_id" }));
    CoachState.paFases = rows; CoachState.paFasesForm = null;
    alert("Fases guardadas ✓");
  } catch (e) {
    ff.saving = false;
    alert("No se pudieron guardar las fases: " + ((e && e.message) || e));
  }
  renderCoach();
}

// Lectura de la ficha (clientes.js → openClient): tolerante, sin la tabla la ficha carga igual.
// La primera vez (por cuenta) también trae las fases del coach: sin su tabla quedan las de siempre
// y no se pueden editar (CoachState.paFases = null); si falla por otra cosa, se pide de nuevo después.
let fasesDe = null;
export function leerPlanAnual(sb, id) {
  const u = State.cloudUser, uid = u && u.id;
  if (fasesDe !== uid) { fasesDe = uid; CoachState.paFases = undefined; CoachState.paFasesForm = null; }
  const fs = (!uid || CoachState.paFases !== undefined) ? null
    : Promise.resolve(sb.from("coach_phases").select("phases").eq("coach_id", uid).maybeSingle()).then(r => r, e => ({ data: null, error: e }));
  const wp = Promise.resolve(sb.from("weekly_plan").select("week_start, phase, kcal, carbs, fat, protein, note").eq("client_id", id).order("week_start"))
    .then(r => r, e => ({ data: null, error: e }));
  return Promise.all([wp, fs]).then(([r, f]) => {
    if (f) {
      if (!f.error) CoachState.paFases = (f.data && Array.isArray(f.data.phases) && f.data.phases.length) ? f.data.phases : deSiempre();
      else if (fasesNoTable(f.error)) CoachState.paFases = null;
    }
    return r;
  });
}
export const planAnualDe = r => ({ weekly: (r && !r.error && Array.isArray(r.data)) ? r.data : [], weeklyError: (r && r.error) ? (planNoTable(r.error) ? "tabla" : "error") : "" });
