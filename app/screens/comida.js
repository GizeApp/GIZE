import { FOODS, RC } from '../core/data.js';

import { cookVariant } from '../core/foods.js';

const barcodeSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 8v8M10 8v8M13 8v8M16 8v8"/></svg>';

import { alertSvg, cameraSvg, checkSvg, chevronRightSvg, clockSvg, flameSvg, imageSvg, infoSvg, messageSvg, micSvg, minusSvg, plateHeroSvg, plusSvg, resetSvg, scanSvg, searchSvg, sparkleSvg, swapSvg, wifiOffSvg, xSvg } from '../core/icons.js';

import { state } from '../core/state.js';

import { dec, esc, norm, num, today, ymd } from '../core/utils.js';

import { addDays, dayLabel, dayShort, pastDay } from './comida-historial.js';

import { foodEmoji } from '../core/foodemoji.js';

import { foodIcon } from '../core/foodicon.js';

import { foodUnit } from '../core/foodunits.js';

import { planSections } from './checkin.js';

import { IA, iaDisponible, iaVisible } from '../core/ia.js';
import { plusLimiteSemanal, plusOfertaHtml } from '../ui/ia-plus.js';
import { appAndroid } from '../core/plataforma.js';
import { appIOS } from '../core/tienda.js';
import { faseNombre } from '../core/fases.js';

// Nombre sin la aclaración de la unidad, que ya muestra la hoja del alimento:
// "Pan lactal blanco (1 rebanada ≈ 25 g)" → "Pan lactal blanco". Las demás aclaraciones
// ("(tipo Cindor)", "(crudo)") quedan.
export const shortName = n => String(n || "").replace(/\s*\((1 [^)]*|medida \d+ ml)\)/gi, "").trim();

// Las 4 comidas del día (como Fitia). Lo anotado antes de que existieran queda en "otras".
export const MEALS = [["desayuno", "Desayuno", "☀️"], ["almuerzo", "Almuerzo", "🍽️"], ["merienda", "Merienda", "🧉"], ["cena", "Cena", "🌙"]];
export const mealName = id => (MEALS.find(m => m[0] === id) || [0, "Otras comidas"])[1];
// La comida que corresponde a esta hora: la que se elige sola al agregar un alimento.
export function mealNow(){ const h = new Date().getHours(); return h < 11 ? "desayuno" : h < 16 ? "almuerzo" : h < 20 ? "merienda" : "cena"; }

// Botones para elegir la comida (arriba del buscador y en la hoja del alimento).
export function mealChips(sel, action){
  return '<div class="meal-chips" role="radiogroup" aria-label="Comida">' + MEALS.map(m =>
    `<button class="meal-chip${m[0]===sel?' on':''}" role="radio" aria-checked="${m[0]===sel}" data-action="${action}" data-meal="${m[0]}">${m[1]}</button>`).join("") + '</div>';
}

export const ComidaState = {

  // Comida a la que se agregan los alimentos (null = la de la hora, ver mealNow).
  meal: null,

  // Ventana de búsqueda abierta (desde "Buscar alimento" o el "+" de una comida).
  searchOpen: false,

  // Día que se está mirando (null = hoy). En uno anterior también se carga y se borra.
  viewDate: null,

  // Hidratación con todas sus opciones a la vista.
  waterOpen: false,
  planOpen: false,   // pantalla «Mi plan» (plan de comidas del coach)
  planTab: "comidas",
  planDay: null,     // "entreno" | "descanso" (null: entreno)

  calEditing: false,

  creatingFood: false,

  // Pedido de un producto que no está (core/productos.js → sendProductRequest):
  // { name, brand, code, label, labelUrl, front, frontUrl, sending }.
  requestingProduct: false,
  reqForm: null,

  selectedFood: null,

  // Cómo pesó el cliente el alimento elegido: "crudo" o "cocido" (solo si el alimento
  // tiene esa opción, ver food.cook en core/foods.js).
  cookState: null,

  // Búsqueda en Open Food Facts: { q, status: "loading" | "done" | "error", items }.
  off: null,

  editEntry: null,

  foodQuery: "",

  calForm: {sex:"m",age:"",height:"",weight:"",activity:"mod",goal:"mantener"},

  foodForm: {name:"",kcal:"",p:"",c:"",f:"",unit:"g"},

  // Foto del plato (IA): la hoja de revisión, ver renderPlateSheet.
  plate: null,
  // Con la hoja del plato abierta, el buscador elige un alimento para ella: el índice de la fila
  // que se cambia, o -1 para agregar uno que falta (null: el buscador de siempre).
  plateSwap: null,

};

export let lastResults = [];

export let calRingPrevOffset = null;

export let calRingPrevOver = null;

export let calRingPrevKcal = null;

export let calRingNumRaf = null;
// Calorías con punto de miles (1.840), como el resto de los números de la app.
const kNum = n => (Math.round(Number(n) || 0)).toLocaleString("es-AR");

export function animateCalRing(){
  const circle = document.getElementById("calRing");
  if (!circle) return;
  const target = circle.style.strokeDashoffset;
  const isOver = circle.classList.contains("over");
  if (calRingPrevOffset !== null) {
    circle.style.transition = "none";
    circle.style.strokeDashoffset = calRingPrevOffset;
    circle.classList.toggle("over", calRingPrevOver);
    void circle.getBoundingClientRect();
    circle.style.transition = "";
    requestAnimationFrame(()=>{
      circle.style.strokeDashoffset = target;
      circle.classList.toggle("over", isOver);
    });
  }
  calRingPrevOffset = target;
  calRingPrevOver = isOver;

  const numEl = document.getElementById("calRingNum");
  if (!numEl) return;
  const targetKcal = parseInt(numEl.dataset.val, 10) || 0;
  const fromKcal = calRingPrevKcal;
  calRingPrevKcal = targetKcal;
  if (fromKcal === null || fromKcal === targetKcal) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (calRingNumRaf) cancelAnimationFrame(calRingNumRaf);
  const dur = 400, t0 = performance.now(); // igual a la transition-duration de .ring-fill
  const ease = x => 1 - Math.pow(1 - x, 3); // easeOutCubic: misma "desaceleración rápida" que --ease-drawer,
                                             // aproximada a mano porque un cubic-bezier() de CSS no se puede
                                             // evaluar directo dentro de un loop de rAF sin un solver aparte.
  const step = now => {
    const p = Math.min(1, (now - t0) / dur);
    numEl.textContent = kNum(Math.round(fromKcal + (targetKcal - fromKcal) * ease(p)));
    if (p < 1) calRingNumRaf = requestAnimationFrame(step);
    else { numEl.textContent = kNum(targetKcal); calRingNumRaf = null; }
  };
  calRingNumRaf = requestAnimationFrame(step);
}

export function calcTarget(p){
  let bmr = 10*num(p.weight) + 6.25*num(p.height) - 5*num(p.age) + (p.sex==="m"?5:-161);
  const act = {sed:1.2,lig:1.375,mod:1.55,act:1.725,muy:1.9}[p.activity] || 1.55;
  const g = {bajar:0.8,mantener:1.0,ganar:1.1}[p.goal] || 1.0;
  return Math.round(bmr*act*g);
}

// Macros puestos a mano en "Tu meta diaria" (van dentro de calProfile, que ya se sube a la nube).
export function customMacros(){
  const m = state.calProfile && state.calProfile.macros;
  return m && (+m.p > 0 || +m.c > 0 || +m.f > 0) ? { p: +m.p||0, c: +m.c||0, f: +m.f||0 } : null;
}
// Al lado del anillo, como en la referencia del dueño: «TE QUEDAN» chiquito, el número grande y
// «kcal» abajo, sin caja. Si se pasó, «TE PASASTE» en ámbar; justo en la meta, «LLEGASTE». En un
// día anterior, «TE QUEDARON». Sin meta no se muestra.
export function kcalLeftHtml(t, kcal, past){
  if (!(t > 0)) return "";
  const d = Math.round(t - (Number(kcal) || 0)), n = Math.abs(d).toLocaleString("es-AR");
  const [cls, tit] = d < 0 ? [" up", "Te pasaste"] : d === 0 ? [" eq", "Llegaste"] : ["", past ? "Te quedaron" : "Te quedan"];
  return `<div class="kcal-left${cls}"><span class="kl-t">${tit}</span><span class="kl-n">${n}</span><span class="kl-u">kcal</span></div>`;
}
export const macroKcal = m => Math.round((+m.p||0)*4 + (+m.c||0)*4 + (+m.f||0)*9);

// La meta la fija el coach solo si su plan trae calorías. Un plan con solo hábitos, cardio, agua
// u opciones de menú (kcal en null) deja al alumno con su propia meta: antes quedaba «de 0 kcal».
export const coachGoal = () => !!(state.coachPlan && +state.coachPlan.kcal > 0);

export function macroTargets(){
  if(coachGoal()){ const p=state.coachPlan; return {p:+p.protein||0, c:+p.carbs||0, f:+p.fat||0}; }
  const cm = customMacros(); if(cm) return cm;
  const t = state.calTarget||0;
  const w = state.calProfile && state.calProfile.weight ? +state.calProfile.weight : 0;
  let p = w>0 ? Math.round(w*2) : Math.round(t*0.30/4);
  const f = Math.round(t*0.25/9);
  const c = Math.max(0, Math.round((t - p*4 - f*9)/4));
  return {p,c,f};
}

export function diaryTotals(){ return state.diary.reduce((a,e)=>({kcal:a.kcal+e.kcal,p:a.p+e.p,c:a.c+e.c,f:a.f+e.f}),{kcal:0,p:0,c:0,f:0}); }

export function renderResults(q){
  const nq = norm(q);
  if(!nq) return renderRecents();
  // Mis alimentos, los productos de marca que ya usé y la base. Se busca en el nombre sin la
  // aclaración de la unidad ("bana" no trae "Pan lactal (1 rebanada…)").
  const all = (state.foods||[]).concat(state.offRecent||[], FOODS);
  const own = new Set(state.foods||[]);
  // "pan integral bimbo" también encuentra "Pan integral · Bimbo" (la marca va después del ·).
  // Sin cortar acá: se ordena todo (genéricos primero) y después se muestran los primeros 60.
  // Cortar antes dejaba afuera "Té" al buscar "te", o todos los genéricos a quien usó muchas marcas.
  lastResults = all.filter(f=>{ const n=norm(shortName(f.name)); return n.includes(nq) || n.replace(/\s*·\s*/g," ").includes(nq); });
  offResults = brandResults(); // los de marca (base compartida y Open Food Facts), cuando llegan
  // Primero los genéricos (Pan integral) y después los de marca (Pan integral · Fargo); cada
  // grupo, de lo más parecido a lo buscado a lo menos.
  const words = nq.split(/\s+/).filter(Boolean);
  const items = sinRepetidos(lastResults.map((f,i)=>({f, i, act:"food-pick"})).concat(offResults.map((f,i)=>({f, i, act:"off-pick"}))), own);
  items.forEach(it=>{ it.r = relevance(it.f, nq, words); it.own = own.has(it.f) ? 0 : 1; it.len = norm(shortName(it.f.name)).length; it.brand = isBranded(it.f) ? 1 : 0; });
  items.sort((a,b)=>a.brand-b.brand || a.r[0]-b.r[0] || a.r[1]-b.r[1] || a.own-b.own || a.len-b.len);
  const rows = items.slice(0,60).map(it=>foodRow(it.f, it.act, it.i)).join("");
  const o = ComidaState.off || {};
  const loading = o.q && o.q.length >= 3 && o.status === "loading" ? '<div class="cal-hint">Buscando productos de marca…</div>' : '';
  // Sin resultados, con la voz: «¿No está? Decilo con tu voz» (abre la hoja con lo buscado).
  const voz = ComidaState.plateSwap == null && iaDisponible("texto") ? `<button class="ia-nores" data-action="ia-voz" data-q="1">${micSvg}<span>¿No está? Decilo con tu voz</span><span class="ia-tag" aria-hidden="true">IA</span></button>` : '';
  if (!rows) return loading || (nq.length < 3 || (o.status && o.status !== "loading") ? ssEmpty(searchSvg, "Sin resultados", "Probá con otra palabra o creá el alimento abajo.") + voz : '');
  return rows + loading;
}

// El mismo producto puede venir varias veces: la base compartida lo tiene una vez por cada
// tamaño o supermercado (cada uno con su código de barras y a veces valores apenas
// distintos), Open Food Facts lo vuelve a traer y también está en "los que ya usé". Se
// muestra uno solo. Es el mismo si tiene las mismas palabras (sin el tamaño del envase y en
// cualquier orden: "Bimbo pan integral 550 g" = "Pan integral · Bimbo") y calorías parecidas;
// "Pan integral con semillas" es otro. Queda el propio, después el que ya usó, el verificado,
// el de la base de GIZE y por último el de Open Food Facts. Los de la base de la app no se
// tocan (no tienen repetidos).
const PACK = /\b(\d+\s*x\s*)?(x\s*)?\d+([.,]\d+)?\s*(grs?|gr\.|g|kg|kgs|ml|cc|l|lt|lts|litros?|un|u|unid|unidades|uni|sobres?)\b\.?/g;
const DUP_STOP = new Set(["de", "del", "la", "el", "los", "las", "y", "con", "en", "x", "a", "al"]);
export function dupKey(f){
  return norm(shortName(f && f.name)).replace(PACK, " ").replace(/[^a-z0-9ñ]+/g, " ").split(" ")
    .filter(w => w && !DUP_STOP.has(w)).sort().join(" ");
}
const kcalNear = (a, b) => Math.abs((+a||0) - (+b||0)) <= Math.max(15, 0.15 * Math.max(+a||0, +b||0));
let _baseSet = null;
function sinRepetidos(items, own){
  if (!_baseSet) _baseSet = new Set(FOODS);
  const recent = new Set(state.offRecent || []);
  const rank = f => own.has(f) ? 0 : recent.has(f) ? 1 : (f.src === "GIZE" && f.verified) ? 2 : f.src === "GIZE" ? 3 : 4;
  const keep = new Set(), byKey = new Map();
  items.map((it, n) => ({ it, n, r: rank(it.f) })).sort((a, b) => a.r - b.r || a.n - b.n).forEach(({ it }) => {
    if (_baseSet.has(it.f)) { keep.add(it); return; }
    const k = dupKey(it.f);
    const same = byKey.get(k) || [];
    if (k && same.some(f => kcalNear(f.kcal, it.f.kcal))) return;
    same.push(it.f); byKey.set(k, same); keep.add(it);
  });
  return items.filter(it => keep.has(it));
}

// De marca: productos de supermercado (Open Food Facts o la base compartida) o con la marca
// en el nombre. Los de la base de GIZE y los propios cuentan como genéricos.
function isBranded(f){ return f.src === "OFF" || f.src === "GIZE" || !!f.brand || / · /.test(f.name || ""); }

// Qué tan parecido es un alimento a lo buscado: [nivel, palabras de más] (menos = más parecido).
// Nivel: 0 el nombre exacto, 1 empieza con lo buscado como palabra entera ("pan" → Pan
// francés), 2 empieza con lo buscado ("pan" → Panceta), 3 todas las palabras buscadas son
// comienzo de palabras del nombre (la primera al principio), 4 igual pero en otro orden,
// 5 lo buscado aparece dentro del nombre, 6 solo coincide la marca u otra parte.
function relevance(f, nq, words){
  const name = norm(shortName(f.name)).split(" · ")[0].trim();
  const ws = name.split(/[\s,()\/+-]+/).filter(Boolean);
  const extra = Math.max(0, ws.length - words.length);
  if (name === nq) return [0, 0];
  if (name.startsWith(nq)) return [/[a-z0-9ñ]/.test(name.charAt(nq.length)) ? 2 : 1, extra];
  if (words.every(w=>ws.some(x=>x.startsWith(w)))) return [ws[0] && ws[0].startsWith(words[0]) ? 3 : 4, extra];
  if (name.includes(nq)) return [5, extra];
  return [6, extra];
}

// Sin nada escrito: «Búsquedas recientes» (los últimos 5 alimentos que eligió buscando) y
// «Comidas recientes» (lo último que anotó, sin repetir). Tocar uno abre la porción con los
// gramos de la última vez.
function renderRecents(){
  const same = (a, b) => a.name === b.name && (a.code || "") === (b.code || "");
  // Si también lo anotó, se usa esa copia (trae los gramos de la última vez).
  const searched = (state.recentSearch || []).slice(0, 5).map(f => (state.recentFoods || []).find(r => same(r, f)) || f);
  const recent = (state.recentFoods || []).filter(f => !searched.some(s => same(s, f))).slice(0, 10);
  lastResults = searched.concat(recent);
  const foto = iaDisponible("plato"), voz = iaDisponible("texto");
  if (!lastResults.length) return ssEmpty(searchSvg, "Escribí para buscar un alimento", foto && voz ? "O tocá «Foto» o «Voz» y la IA lo arma por vos." : foto ? "O tocá «Foto» y la IA arma el plato por vos." : voz ? "O tocá «Voz», contá lo que comiste y la IA lo arma por vos." : "Lo que elijas queda acá para la próxima.");
  let i = 0;
  const block = (title, list) => list.length ? '<div class="rs-head">' + title + '</div>' + list.map(f => foodRow(f, "food-pick", i++)).join("") : "";
  return block("Búsquedas recientes", searched) + block("Comidas recientes", recent);
}

// El buscador vacío o sin resultados: un ícono en su círculo, el título y una línea de ayuda.
function ssEmpty(svg, tit, sub){
  return `<div class="cal-hint ss-empty"><span class="ss-empty-ic" aria-hidden="true">${svg}</span><b>${tit}</b><span>${sub}</span></div>`;
}
// Cada resultado lleva el ícono de línea de su grupo (core/foodicon.js), no el emoji.
function foodRow(f, action, i){
  return `<div class="food-row" data-action="${action}" data-idx="${i}">
    <span class="food-emo food-ic" aria-hidden="true">${foodIcon(f.name, f.cat)}</span>
    <div class="food-name">${esc(shortName(f.name))}${f.cook?'<span class="food-cook">crudo / cocido</span>':''}${f.src==="OFF"||f.src==="GIZE"?`<span class="food-cook${f.verified?' ok':''}">${f.verified?'<span aria-hidden="true">'+checkSvg+'</span>verificado':'marca'}</span>`:''}</div>
    <div class="food-kcal">${f.kcal} kcal<span>por 100 ${f.unit==="ml"?"ml":"g"}${f.cook?" "+f.cook.base:""}</span></div>
  </div>`;
}

// Resultados de productos de marca (base compartida y Open Food Facts), arriba de la base propia.
// Se buscan aparte y sin bloquear la escritura (ver "food-search" en main.js).
export let offResults = [];
// Productos de marca que llegaron para la búsqueda (sin los que ya están entre los usados).
function brandResults(){
  const o = ComidaState.off || {};
  if (!o.q || o.q.length < 3 || o.status !== "done") return [];
  const shown = new Set((state.offRecent||[]).map(f=>f.code));
  return (o.items||[]).filter(f=>!f.code || !shown.has(f.code));
}

export function entryBase(e){ return e.base ? e.base : { kcal: e.grams? e.kcal/e.grams*100:0, p: e.grams? e.p/e.grams*100:0, c: e.grams? e.c/e.grams*100:0, f: e.grams? e.f/e.grams*100:0, unit: e.unit||"g" }; }

export function previewStr(food, grams){
  const fc=num(grams)/100;
  return `${Math.round(food.kcal*fc)} kcal · P ${dec(food.p*fc)} · C ${dec(food.c*fc)} · G ${dec(food.f*fc)}`;
}

export function renderCalForm(){
  if (coachGoal()) return renderCoachGoal();
  const c = ComidaState.calForm;
  const sb = (v,l)=>`<button class="${c.sex===v?'on':''}" data-action="cal-sex" data-val="${v}">${l}</button>`;
  const ab = (v,l)=>`<button class="${c.activity===v?'on':''}" data-action="cal-activity" data-val="${v}">${l}</button>`;
  const gb = (v,l)=>`<button class="${c.goal===v?'on':''}" data-action="cal-goal" data-val="${v}">${l}</button>`;
  return `
    <div class="form-head"><button class="form-back" data-action="cal-cancel">‹</button><div class="form-title">Tu meta diaria</div></div>
    <div class="form-sub">Calculamos tus calorías con la fórmula Mifflin-St Jeor.</div>
    <div class="form-group"><label class="form-label">Sexo</label><div class="seg">${sb("m","Hombre")}${sb("f","Mujer")}</div></div>
    <div class="form-row2">
      <div class="form-group"><label class="form-label">Edad</label><input class="form-input" type="text" inputmode="numeric" value="${esc(c.age)}" data-action="cal-field" data-field="age"></div>
      <div class="form-group"><label class="form-label">Altura (cm)</label><input class="form-input" type="text" inputmode="numeric" value="${esc(c.height)}" data-action="cal-field" data-field="height"></div>
      <div class="form-group"><label class="form-label">Peso (kg)</label><input class="form-input" type="text" inputmode="decimal" value="${esc(c.weight)}" data-action="cal-field" data-field="weight"></div>
    </div>
    <div class="form-group"><label class="form-label">Actividad</label><div class="seg">${ab("sed","Sedentario")}${ab("lig","Ligero")}${ab("mod","Moderado")}${ab("act","Activo")}${ab("muy","Muy activo")}</div></div>
    <div class="form-group"><label class="form-label">Objetivo</label><div class="seg">${gb("bajar","Bajar grasa")}${gb("mantener","Mantener")}${gb("ganar","Ganar músculo")}</div></div>
    <button class="form-save" data-action="cal-calc">Calcular mi meta</button>
    <div class="form-or">— o ingresá tu meta a mano —</div>
    <div class="form-row2">
      <input id="calManual" class="form-input" type="text" inputmode="numeric" placeholder="kcal" value="${state.calTarget||''}">
      <button class="form-save" style="width:auto;padding-left:22px;padding-right:22px;margin-top:0" data-action="cal-manual">Guardar</button>
    </div>
    ${renderMacroForm()}`;
}

// Proteína, carbos y grasas a mano. Al guardar, la meta de calorías pasa a ser la suma de los
// tres (4 kcal por gramo de proteína y de carbos, 9 por gramo de grasa), para que coincidan.
function renderMacroForm(){
  const m = macroTargets(), custom = !!customMacros();
  const inp = (k, l) => `<div class="form-group"><label class="form-label">${l} (g)</label><input id="macro_${k}" class="form-input" type="text" inputmode="numeric" value="${m[k]||""}" data-action="macro-field"></div>`;
  return `
    <div class="form-sec">Macros diarios</div>
    <div class="form-sub">${custom ? "Los pusiste a mano." : "Ahora se calculan solos a partir de tus calorías. Podés cambiarlos."}</div>
    <div class="form-row2">${inp("p","Proteína")}${inp("c","Carbos")}${inp("f","Grasas")}</div>
    <div class="macro-sum" id="macroSum">${macroSumText(m)}</div>
    <button class="form-save" data-action="macro-save">Guardar macros</button>
    ${custom ? '<button class="form-link" data-action="macro-auto">Volver a calcularlos solos</button>' : ""}`;
}
export function macroSumText(m){ return `Suman <b>${macroKcal(m).toLocaleString("es-AR")} kcal</b> por día`; }

// Con plan del coach, la meta la fija el coach desde su panel.
function renderCoachGoal(){
  const p = state.coachPlan;
  return `
    <div class="form-head"><button class="form-back" data-action="cal-cancel">‹</button><div class="form-title">Tu meta diaria</div></div>
    <div class="form-sub">Tu meta la fija tu coach. Si necesitás cambiarla, pedíselo: la actualiza desde su panel y te aparece acá.</div>
    ${state.semanaPlan ? `<div class="form-sub coach-goal-fase">Meta de esta semana${(state.semanaPlan.phaseName || faseNombre(state.semanaPlan.phase)) ? ` · <b>${esc(state.semanaPlan.phaseName || faseNombre(state.semanaPlan.phase))}</b>` : ""}, según la planificación de tu coach.</div>` : ""}
    <div class="coach-goal">
      <div><b>${(+p.kcal||0).toLocaleString("es-AR")||"-"}</b><span>kcal</span></div>
      <div><b>${+p.protein||"-"}</b><span>Proteína (g)</span></div>
      <div><b>${+p.carbs||"-"}</b><span>Carbos (g)</span></div>
      <div><b>${+p.fat||"-"}</b><span>Grasas (g)</span></div>
    </div>`;
}

// Alimento propio: queda solo en la cuenta del cliente (los productos para todos se piden
// con la foto de la tabla, ver renderRequestForm).
export function renderFoodForm(){
  const f = ComidaState.foodForm;
  const u = (f.unit||"g")==="ml" ? "ml" : "g";
  const ub=(v,l)=>`<button class="${(f.unit||"g")===v?'on':''}" data-action="cf-unit" data-val="${v}">${l}</button>`;
  return `
    <div class="form-head"><button class="form-back" data-action="food-create-cancel">‹</button><div class="form-title">Crear alimento</div></div>
    <div class="form-sub">Cargá los valores por cada 100 ${u}, como en la tabla del paquete. Queda guardado solo en tu cuenta.</div>
    <div class="form-group"><label class="form-label">Nombre</label><input class="form-input" type="text" maxlength="120" value="${esc(f.name)}" data-action="cf-field" data-field="name"></div>
    <div class="form-group"><label class="form-label">Se mide en</label><div class="seg">${ub("g","Gramos (sólido)")}${ub("ml","Mililitros (líquido)")}</div></div>
    <div class="form-group"><label class="form-label">Calorías (kcal) <span class="form-opt">cada 100 ${u}</span></label><input id="cf_kcal" class="form-input" type="text" inputmode="numeric" value="${esc(f.kcal)}" data-action="cf-field" data-field="kcal"></div>
    <div class="form-row2">
      <div class="form-group"><label class="form-label">Proteína (g)</label><input id="cf_p" class="form-input" type="text" inputmode="decimal" value="${esc(f.p)}" data-action="cf-field" data-field="p"></div>
      <div class="form-group"><label class="form-label">Carbos (g)</label><input id="cf_c" class="form-input" type="text" inputmode="decimal" value="${esc(f.c)}" data-action="cf-field" data-field="c"></div>
      <div class="form-group"><label class="form-label">Grasas (g)</label><input id="cf_f" class="form-input" type="text" inputmode="decimal" value="${esc(f.f)}" data-action="cf-field" data-field="f"></div>
    </div>
    <div class="form-group"><label class="form-label">Porción <span class="form-opt">(${u}, opcional)</span></label><input id="cf_portion" class="form-input" type="text" inputmode="decimal" value="${esc(f.portion||"")}" data-action="cf-field" data-field="portion" placeholder="Ej: 30"></div>
    <button class="form-save" data-action="food-create-save">Guardar alimento</button>`;
}

// Pedir un producto que no está: foto de la tabla (obligatoria), la del frente, nombre y
// marca. Lo revisa y lo publica un administrador (gize.ar/admin → Productos → Pedidos).
export function renderRequestForm(){
  const r = ComidaState.reqForm || {};
  const slot = (k, label, hint, req) => `
    <div class="form-group"><label class="form-label">${label}${req ? '' : ' <span class="form-opt">(opcional)</span>'}</label>
      ${r[k+"Url"] ? `<div class="cf-photo has"><img src="${esc(r[k+"Url"])}" alt="${label}"></div>` : ''}
      <div class="cf-photo-btns">
        <label class="cf-photo-btn">${cameraSvg}<span>${r[k+"Url"] ? 'Sacar otra' : 'Sacar foto'}</span><input type="file" accept="image/*" capture="environment" data-action="rq-photo" data-k="${k}" hidden></label>
        <label class="cf-photo-btn">${imageSvg}<span>Elegir de la galería</span><input type="file" accept="image/*" data-action="rq-photo" data-k="${k}" hidden></label>
      </div>
      <div class="cf-photo-h">${hint}</div></div>`;
  return `
    <div class="form-head"><button class="form-back" data-action="rq-cancel">‹</button><div class="form-title">Pedir un producto</div></div>
    <div class="form-sub">Mandanos la foto de la tabla nutricional con la marca y el nombre. Revisamos los valores y lo agregamos a GIZE para todos. Te avisamos cuando esté.</div>
    ${r.code ? `<div class="cf-code">Código de barras <b>${esc(r.code)}</b></div>` : ''}
    <div class="form-group"><label class="form-label">Nombre del producto</label><input class="form-input rq-neon" type="text" maxlength="120" value="${esc(r.name||"")}" data-action="rq-field" data-field="name" placeholder="Ej: Yogur firme frutilla"></div>
    <div class="form-group"><label class="form-label">Marca</label><input class="form-input rq-neon" type="text" maxlength="60" value="${esc(r.brand||"")}" data-action="rq-field" data-field="brand" placeholder="Ej: La Serenísima"></div>
    ${slot("label", "Foto de la tabla nutricional", "Suele estar atrás del paquete. Sacala de cerca, derecha y con buena luz, que se lean los números.", true)}
    ${slot("front", "Foto del frente del paquete", "Nos ayuda a reconocer el producto.", false)}
    <button class="form-save rq-send" data-action="rq-send"${r.sending ? ' disabled' : ''}>${r.sending ? 'Enviando…' : 'Enviar pedido'}</button>`;
}

// Los botones de al lado del buscador: «Foto» y «Voz» (IA) y el escáner de códigos. «Voz» abre la
// hoja «Contá qué comiste»: se dicta con el micrófono del teclado (o se escribe).
const fotoBtn = () => `<button class="ia-foto-btn" data-action="ia-plato" aria-label="Registrar con una foto (IA)">${cameraSvg}<span aria-hidden="true">Foto</span><span class="ia-spark" aria-hidden="true">${sparkleSvg}</span></button>`;
const vozBtn = () => `<button class="ia-foto-btn ia-voz-btn" data-action="ia-voz" aria-label="Contar lo que comiste, con tu voz o escrito (IA)">${micSvg}<span aria-hidden="true">Voz</span><span class="ia-spark" aria-hidden="true">${sparkleSvg}</span></button>`;
const scanBtn = () => `<button class="scan-btn" data-action="scan-open" title="Escanear código de barras" aria-label="Escanear código de barras (beta)">${barcodeSvg}<span class="scan-beta" aria-hidden="true">BETA</span></button>`;
// Barra de arriba: abre la ventana de búsqueda (no se escribe acá). Al lado, «Foto» y «Voz» (IA),
// cada una si se puede usar; si no se puede usar ninguna (apagadas en el panel o en Ajustes, o sin
// aceptar el aviso y sin conexión), el escáner de códigos, como siempre.
const barBtns = () => {
  const f = iaDisponible("plato"), v = iaDisponible("texto");
  return (f ? fotoBtn() : "") + (v ? vozBtn() : "") + (f || v ? "" : scanBtn());
};
function searchBar(vd){
  return `<div class="food-search-row comida-barra">
      <button class="cal-search search-wrap search-open" data-action="search-open"><span class="search-ic">${searchSvg}</span><span class="search-ph">${vd===today() ? "Buscar alimento o marca…" : "Agregar a "+esc(dayLabel(vd).toLowerCase())+"…"}</span></button>
      ${barBtns()}
    </div>`;
}
// Cuando llega el estado de la IA (o cambia la conexión): cambian los botones de al lado de la barra
// de arriba (de 0 a 2 de la IA, o el escáner) sin redibujar la pantalla. Si el foco estaba en uno
// que sigue, queda en el nuevo; si no, en el primero.
export function paintBarraIA(){
  const row = document.querySelector("#view .comida-barra"); if (!row) return;
  const viejos = [...row.querySelectorAll(".ia-foto-btn, .scan-btn")];
  const tmp = document.createElement("div"); tmp.innerHTML = barBtns();
  const nuevos = [...tmp.children];
  if (viejos.map(b => b.dataset.action).join() === nuevos.map(b => b.dataset.action).join()) return;
  const foco = viejos.find(b => document.activeElement === b);
  viejos.forEach(b => b.remove());
  nuevos.forEach(b => row.appendChild(b));
  if (foco) { const n = nuevos.find(b => b.dataset.action === foco.dataset.action) || nuevos[0]; if (n) try { n.focus({ preventScroll: true }); } catch (e) {} }
}

// Ventana de búsqueda (como Fitia): comida elegida arriba, buscador con el teclado listo,
// resultados que se desplazan y, al final de la lista, "Crear alimento propio" y "Pedí que lo
// agreguemos". Antes esos dos iban fijos abajo y, con el teclado abierto en el celular, dejaban
// lugar para un solo resultado (pedido del dueño, 27/10): ahora se desplazan con la lista. Tocar un resultado abre la hoja
// del alimento; al cancelarla se vuelve acá con lo buscado.
export function renderSearchSheet(){
  const vd = (ComidaState.viewDate && ComidaState.viewDate < today()) ? ComidaState.viewDate : today();
  // Eligiendo un alimento para la hoja del plato (cambiar una fila).
  const swap = ComidaState.plateSwap != null && ComidaState.plate;
  const foto = !swap && iaVisible("plato"), voz = !swap && iaVisible("texto");
  // Al lado del buscador quedan solo «Foto» y «Voz» (IA). El escáner de códigos sale únicamente si
  // no se puede usar ninguna (apagadas en el panel o en Ajustes, o sin aceptar el aviso y sin
  // conexión), para que la barra no quede sin nada. Igual se puede escanear desde los avisos de la
  // IA (límite, sin conexión, pausada) y desde «Pedir un producto».
  const scan = !swap && !iaDisponible("plato") && !iaDisponible("texto");
  const tit = swap ? "Cambiar por…" : "Agregar" + (vd===today() ? "" : " a "+esc(dayLabel(vd).toLowerCase()));
  return `
    <div class="sheet-bg" data-action="search-close"></div>
    <div class="sheet search-sheet" role="dialog" aria-label="${swap ? "Elegir alimento" : "Buscar alimento"}">
      <div class="ss-head"><span class="sheet-title">${tit}</span><button class="ss-x" data-action="search-close" aria-label="${swap ? "Volver al plato" : "Cerrar"}">${xSvg}</button></div>
      ${swap ? "" : mealChips(ComidaState.meal || mealNow(), "search-meal")}
      <div class="food-search-row">
        <div class="cal-search search-wrap"><span class="search-ic">${searchSvg}</span><input id="foodSearch" type="text" placeholder="Buscar alimento o marca…" value="${esc(ComidaState.foodQuery)}" data-action="food-search" autocomplete="off" enterkeyhint="search"></div>
        ${foto ? fotoBtn() : ""}
        ${voz ? vozBtn() : ""}
        ${scan ? scanBtn() : ""}
      </div>
      <div class="ss-scroll">
        <div id="foodResults" class="ss-results">${renderResults(ComidaState.foodQuery)}</div>
        ${swap ? "" : `<button class="cal-create" data-action="food-create-open">${plusSvg}<span>Crear alimento propio</span></button>
        <button class="cal-create rq-open" data-action="rq-open">${messageSvg}<span>¿No encontrás un producto? Pedí que lo agreguemos</span></button>`}
      </div>
    </div>`;
}

export function renderComida(){
  if (ComidaState.calEditing) return renderCalForm();
  if (ComidaState.planOpen && state.coachPlan) return renderPlanScreen();
  if (ComidaState.requestingProduct) return renderRequestForm();
  if (ComidaState.creatingFood) return renderFoodForm();
  // El plan del coach tiene su propia pantalla («Mi plan»): acá abajo queda solo una tarjeta
  // compacta con las calorías y macros, así Comida es solo lo del día.
  const cp = state.coachPlan;
  const planCard = cp ? `<button class="plan-card" data-action="plan-open">
      <span class="plan-card-t">Plan de tu coach</span>
      <span class="plan-card-m">${(+cp.kcal||0) ? `<b>${(+cp.kcal).toLocaleString("es-AR")}</b> kcal` : ''}${[["P",cp.protein],["C",cp.carbs],["G",cp.fat]].filter(x=>+x[1]).map(x=>`<span class="pcm">${x[0]} <b>${+x[1]}</b></span>`).join("")}</span>
      <span class="plan-card-go">Ver plan<span aria-hidden="true">›</span></span>
    </button>` : '';
  // Sin meta propia ni del coach. Si el coach mandó un plan sin calorías, su tarjeta queda igual
  // a mano para ver «Mi plan».
  if (!state.calTarget && !coachGoal()) {
    return `<div class="cal-empty">
      <div class="cal-empty-ic">${flameSvg}</div>
      <div class="cal-empty-title">Configurá tu meta</div>
      <div class="cal-empty-sub">Calculamos cuántas calorías necesitás según tu cuerpo y tu objetivo. Después registrás lo que comés y la app va sumando.</div>
      <button class="ctrl primary" style="max-width:240px;margin:0 auto" data-action="cal-open">Configurar meta</button>
    </div>${planCard}`;
  }
  const t = coachGoal() ? +state.coachPlan.kcal : state.calTarget, mt = macroTargets();
  // Día que se mira: hoy (se carga y se edita) o uno anterior (solo para ver, de la nube).
  const td = today(), vd = (ComidaState.viewDate && ComidaState.viewDate < td) ? ComidaState.viewDate : td, past = vd !== td;
  const pd = past ? pastDay(vd) : null;
  const items = past ? pd.items : state.diary;
  const tot = past ? items.reduce((a,e)=>({kcal:a.kcal+(Number(e.kcal)||0), p:a.p+(Number(e.p)||0), c:a.c+(Number(e.c)||0), f:a.f+(Number(e.f)||0)}), {kcal:0,p:0,c:0,f:0}) : diaryTotals();
  const dayNav = `<div class="day-nav">
      <button class="day-arrow" data-action="day-prev" aria-label="Día anterior">‹</button>
      <div class="day-lbl"><b>${dayLabel(vd)}</b><span>${vd===td ? dayShort(vd) : (dayLabel(vd)===dayShort(vd) ? "Día anterior" : dayShort(vd))}</span></div>
      <button class="day-arrow" data-action="day-next" aria-label="Día siguiente"${past?'':' disabled'}>›</button>
    </div>`;
  const wml = state.water||0, wgoal = state.waterGoal||3000, wpct = wgoal?Math.min(Math.round(wml/wgoal*100),100):0;
  const Lstr = v => (v/1000).toLocaleString("es-AR",{maximumFractionDigits:2});
  const pct = t ? Math.min(tot.kcal/t, 1) : 0;
  const over = t > 0 && tot.kcal > t;
  const mbar = (lbl, cons, tgt) => {
    const w = tgt ? Math.min(Math.round(cons/tgt*100),100) : 0;
    return `<div><div class="macro-top"><b>${lbl}</b><span>${Math.round(cons)} / ${tgt} g</span></div><div class="bar"><div style="width:${w}%"></div></div></div>`;
  };
  const r1 = n => (Math.round((Number(n)||0)*10)/10).toLocaleString("es-AR");
  const item = e=>`
    <div class="diary-item" data-action="diary-edit" data-id="${esc(e.id)}">
      <span class="food-emo" aria-hidden="true">${foodEmoji(e.name)}</span>
      <div class="diary-name">${esc(shortName(e.name))}${e.fuente==="ia"||e.fuente==="ia-editado" ? `<span class="ia-chip" title="${e.fuente==="ia"?"Estimado con IA":"Estimado con IA y editado"}">IA${e.fuente==="ia-editado"?" · editado":""}</span>` : ""}<span>${e.grams} ${e.unit==="ml"?"ml":"g"} · P ${r1(e.p)} · C ${r1(e.c)} · G ${r1(e.f)}</span></div>
      <div class="diary-kcal">${e.kcal} kcal</div>
      <button class="diary-rm" data-action="diary-remove" data-id="${esc(e.id)}" title="Quitar">${xSvg}</button>
    </div>`;
  const known = new Set(MEALS.map(m=>m[0]));
  const sections = (past && pd.status!=="done") ? `<div class="cal-hint">${pd.status==="loading" ? "Cargando…" : esc(pd.msg)}</div>` : MEALS.concat(items.some(e=>!known.has(e.meal)) ? [["otras","Otras comidas","🍴"]] : []).map(m=>{
    const list = items.filter(e=> m[0]==="otras" ? !known.has(e.meal) : e.meal===m[0]);
    const kc = list.reduce((a,e)=>a+(Number(e.kcal)||0),0);
    return `<section class="meal">
      <div class="meal-head"><span class="meal-ic" aria-hidden="true">${m[2]}</span><span class="meal-t">${m[1]}</span><span class="meal-k">${kc ? kc.toLocaleString("es-AR")+" kcal" : ""}</span>
        ${m[0]!=="otras" ? `<button class="meal-add" data-action="meal-add" data-meal="${m[0]}" aria-label="Agregar a ${m[1]}">+</button>` : ""}</div>
      ${list.length ? list.map(item).join("") : `<div class="meal-empty">${past?"Nada anotado":"Todavía nada"}</div>`}
    </section>`;
  }).join("");
  return `
    <div class="day-swipe">
    ${dayNav}
    <div class="cal-top">
    <div class="ring-wrap">
      <svg class="ring" viewBox="0 0 120 120">
        <defs><linearGradient id="calRingGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--gize-r1)"/><stop offset=".35" style="stop-color:var(--gize-r2)"/><stop offset=".7" style="stop-color:var(--gize-r3)"/><stop offset="1" style="stop-color:var(--gize-r4)"/></linearGradient></defs>
        <circle class="ring-track" cx="60" cy="60" r="52"></circle>
        <circle id="calRing" class="ring-fill${over?' over':''}" cx="60" cy="60" r="52" style="stroke-dasharray:${RC};stroke-dashoffset:${RC*(1-pct)}"></circle>
      </svg>
      <div class="ring-center">
        <div id="calRingNum" class="ring-num${over?' over':''}" data-val="${tot.kcal}">${kNum(tot.kcal)}</div>
        <div class="ring-lbl">de ${kNum(t)} kcal</div>
      </div>
    </div>
    ${kcalLeftHtml(t, tot.kcal, past)}
    </div>
    <div class="macros">
      ${mbar("Proteína", tot.p, mt.p)}
      ${mbar("Carbos", tot.c, mt.c)}
      ${mbar("Grasas", tot.f, mt.f)}
    </div>
    ${past ? (pd.status!=="done" ? `<div class="meals">${sections}</div>` : `
    ${searchBar(vd)}
    <div class="meals">${sections}</div>`)+`
    <button class="ctrl day-today" data-action="day-today">Volver a hoy</button>
    </div>` : `
    <button class="cal-edit" data-action="cal-open">Editar meta</button>
    ${searchBar(vd)}
    <div class="meals">${sections}</div>
    <div class="water-mini${ComidaState.waterOpen?' open':''}">
      <div class="wm-row">
        <span class="wm-ic" aria-hidden="true">💧</span>
        <div class="wm-main"><div class="wm-top"><span class="wm-t">Agua</span><span class="wm-v">${Lstr(wml)} / ${Lstr(wgoal)} L</span></div>
          <div class="wm-bar"><i style="width:${wpct}%"></i></div></div>
        <button class="wm-add" data-action="water-add" data-n="250">+250 ml</button>
        <button class="wm-more" data-action="water-toggle" aria-expanded="${ComidaState.waterOpen}" aria-label="Más opciones de agua"><span></span></button>
      </div>
      ${ComidaState.waterOpen ? `<div class="wm-extra">
        <button class="qbtn" data-action="water-add" data-n="500">+500 ml</button>
        <button class="qbtn" data-action="water-add" data-n="1000">+1 L</button>
        <button class="qbtn water-undo" data-action="water-add" data-n="-250">−250 ml</button>
        <button class="water-goal" data-action="water-goal">Meta: ${Lstr(wgoal)} L</button>
      </div>` : ""}
    </div>
    ${planCard}
    </div>`}`;
}

// ---- Crudo / cocido ----
const COOK_PREF_KEY = "gize_cook_pref";
function cookPrefs(){ try{ return JSON.parse(localStorage.getItem(COOK_PREF_KEY)||"{}")||{}; }catch(e){ return {}; } }

// Estado con el que se abre un alimento: el último que eligió el cliente para ese
// alimento (la mayoría pesa siempre igual) o, si nunca eligió, el de los valores base.
export function defaultCookState(food){
  if(!food || !food.cook) return null;
  const p = cookPrefs()[food.name];
  return (p === "crudo" || p === "cocido") ? p : food.cook.base;
}

export function rememberCookState(food, st){
  if(!food || !food.cook || !st) return;
  try{ const p = cookPrefs(); p[food.name] = st; localStorage.setItem(COOK_PREF_KEY, JSON.stringify(p)); }catch(e){}
}

// Porción sugerida en ese estado: 80 g de arroz crudo ≈ 210 g cocido.
// Peso de 1 unidad del alimento (1 banana, 1 feta, 1 bife…, ver core/foodunits.js) en el
// estado elegido: 1 bife de 200 g crudo pesa 144 g cocido.
export function cookPortion(food, st){
  if(!food) return 0;
  const g = foodUnit(food).g;
  if(!food.cook || !st || st === food.cook.base) return g;
  return Math.round(st === "cocido" ? g * food.cook.factor : g / food.cook.factor);
}

// Alimento de la base que corresponde a lo anotado (para editar con sus unidades).
// Se rearma cuando cambian los alimentos propios o los de marca usados (si no, los nuevos de
// la sesión no se encontraban y al editarlos no salían los botones de unidades).
let _byName = null, _byNameKey = "";
export function foodByName(name){
  const fo = state.foods||[], of = state.offRecent||[];
  const key = fo.length + "/" + of.length + "/" + (fo.length ? fo[fo.length-1].name : "") + "/" + (of.length ? of[0].name : "");
  if(!_byName || key !== _byNameKey){ _byNameKey = key; _byName = new Map(); (state.foods||[]).concat(state.offRecent||[], FOODS).forEach(f=>{ if(f && f.name && !_byName.has(f.name)) _byName.set(f.name, f); }); }
  return _byName.get(String(name||"").replace(/ \((crudo|cocido)\)$/, "")) || null;
}
export function entryCookState(name){ const m = String(name||"").match(/ \((crudo|cocido)\)$/); return m ? m[1] : null; }

// El alimento elegido con los valores del estado en que lo pesó el cliente.
export function selectedFoodValues(){
  return cookVariant(ComidaState.selectedFood, ComidaState.cookState);
}

// ---- Promedio de calorías de los últimos 7 días ----
// Se guarda el total del día cuando la app pasa al día siguiente (ver checkDaily) y se
// completa con la nube al abrir la app. Se conservan 60 días.
export function logDayKcal(date, diary){
  if(!date || !Array.isArray(diary) || !diary.length) return;
  const tot = diary.reduce((a,e)=>a+(Number(e.kcal)||0), 0);
  state.kcalLog = Object.assign({}, state.kcalLog||{}); state.kcalLog[date] = Math.round(tot);
  const keys = Object.keys(state.kcalLog).sort(); while(keys.length > 60) delete state.kcalLog[keys.shift()];
}

// Promedio de los 7 días anteriores a hoy (hoy no cuenta: todavía no terminó). Solo
// promedia los días en que se anotó algo: un día sin registrar no es un día de 0 kcal.
export function weekKcal(){
  const log = state.kcalLog || {}; const vals = [];
  for(let i=1;i<=7;i++){ const d=new Date(); d.setDate(d.getDate()-i); const v=log[ymd(d)]; if(v>0) vals.push(v); }
  return vals.length ? { avg: Math.round(vals.reduce((a,b)=>a+b,0)/vals.length), days: vals.length } : null;
}


// «Mi plan»: el plan de comidas del coach en su propia pantalla, con tres pestañas.
//   · Comidas: la tabla del día, con Día de entreno / Día de descanso (arranca en entreno).
//   · Opciones: las opciones de comidas, cada una plegable.
//   · Pautas: pautas, suplementos, agua y sal, adicionales y reemplazos.
export function renderPlanScreen(){
  const cp = state.coachPlan || {}, ps = planSections(cp.plan) || { train: "", rest: "", ws: "", pautas: "", options: [] };
  const tabs = [["comidas", "Comidas", ps.train || ps.rest], ["opciones", "Opciones", ps.options.length], ["pautas", "Pautas", ps.pautas || ps.ws]].filter(t => t[2]);
  let tab = ComidaState.planTab; if (!tabs.some(t => t[0] === tab)) tab = tabs.length ? tabs[0][0] : "";
  const dayType = ComidaState.planDay || (ps.train ? "entreno" : "descanso");
  const macro = (v, l) => +v ? `<div><b>${(+v).toLocaleString("es-AR")}</b><span>${l}</span></div>` : '';
  let body = "";
  if (tab === "comidas"){
    const seg = (ps.train && ps.rest) ? `<div class="seg plan-seg"><button class="${dayType==="entreno"?'on':''}" data-action="plan-day" data-v="entreno">Día de entreno</button><button class="${dayType==="descanso"?'on':''}" data-action="plan-day" data-v="descanso">Día de descanso</button></div>` : '';
    body = seg + (dayType === "entreno" ? (ps.train || ps.rest) : (ps.rest || ps.train));
  } else if (tab === "opciones"){
    body = `<div class="plan-hint">Tocá una comida para ver sus opciones.</div>` + ps.options.map(o => `<details class="plan-acc" name="plan-opc"><summary><span>${esc(o.title)}</span><i aria-hidden="true"></i></summary><div class="plan-acc-b">${o.html}</div></details>`).join("");
  } else if (tab === "pautas"){
    body = (ps.ws || "") + ps.pautas;
  }
  return `
    <div class="form-head"><button class="form-back" data-action="plan-close" aria-label="Volver a Comida">‹</button><div class="form-title">Mi plan</div></div>
    <div class="plan-top">
      <div class="plan-top-t">Plan de tu coach</div>
      <div class="plan-top-m">${macro(cp.kcal, "kcal")}${macro(cp.protein, "Proteína")}${macro(cp.carbs, "Carbos")}${macro(cp.fat, "Grasas")}</div>
      ${cp.notes ? `<div class="plan-top-n">${esc(cp.notes)}</div>` : ''}
    </div>
    ${tabs.length > 1 ? `<div class="plan-tabs" role="tablist">${tabs.map(t => `<button role="tab" aria-selected="${t[0]===tab}" class="plan-tab${t[0]===tab?' on':''}" data-action="plan-tab" data-v="${t[0]}">${t[1]}</button>`).join("")}</div>` : ''}
    <div class="mc-wrap plan-body">${body || '<div class="cal-hint">Tu coach todavía no cargó el detalle del plan.</div>'}</div>`;
}

// Cuando llega el estado de la IA (o cambia la conexión) con el buscador abierto: pone o saca
// «Foto», «Voz» y el escáner y rehace los resultados, sin redibujar la hoja (el campo de búsqueda no
// pierde el foco ni lo que se está escribiendo).
export function paintSearchIA(){
  const card = document.querySelector("#sheetHost .search-sheet");
  if (!card) return false;
  const tmp = document.createElement("div"); tmp.innerHTML = renderSearchSheet();
  const nuevo = tmp.querySelector(".search-sheet"); if (!nuevo) return false;
  const row = card.querySelector(".food-search-row"), res = card.querySelector("#foodResults");
  card.querySelectorAll(".ia-foto-btn, .food-search-row .scan-btn").forEach(b => b.remove());
  if (row) nuevo.querySelectorAll(".ia-foto-btn, .food-search-row .scan-btn").forEach(b => row.appendChild(b));
  if (res) res.innerHTML = renderResults(ComidaState.foodQuery);
  return true;
}

// ---- Foto del plato y voz (IA) ----
// La voz («Contá qué comiste»): la persona dicta con el micrófono del teclado (o escribe) lo que
// comió, y la IA arma la misma lista que con la foto. GIZE no graba nada: va solo el texto.
// La hoja de revisión: la IA propone, la persona corrige (gramos, alimento, quitar) y recién al
// tocar «Agregar» se anota. Solo va lo que la IA vio en la foto (pedido del dueño): sin sumar
// aceite ni «algo que falta» acá; lo demás se agrega a mano después, desde el buscador. Cada fila
// guarda sus valores cada 100 g (de la base de GIZE o de la estimación de la IA): al cambiar los
// gramos se recalcula todo en el lugar.
// ComidaState.plate = { modo: "plato" | "texto", status: "elegir" | "contar" | "cargando" | "error" |
//   "vacio" | "ok", meal, photoUrl, b64, texto (lo que contó, en la voz), aviso (en «contar»: falta
//   escribir o no hay conexión), err, cargando (0: analizando, 1: buscando en la base),
//   items: [{ name, g, b: {kcal,p,c,f}, unit, base (de la base de GIZE), paso (gramos del − / +),
//   editado }], nota, raw }
export const PLATE_FINE = "Estimado con IA. Puede equivocarse: revisá los alimentos y los gramos antes de agregar. Las fotos suelen quedarse cortas con el aceite y las salsas.";
export const PLATE_FINE_TEXTO = "Estimado con IA. Puede equivocarse: revisá los alimentos y los gramos antes de agregar.";
// Lo más que se puede contar (lo mismo que acepta la función «ia»).
export const TEXTO_MAX = 400;
const r1p = v => (Math.round(v * 10) / 10).toLocaleString("es-AR");
export const plateGrams = it => Math.max(0, Math.min(5000, parseFloat(String(it.g).replace(",", ".")) || 0));
export function plateItemVals(it){
  const g = plateGrams(it), k = g / 100;
  return { g, kcal: Math.round(it.b.kcal * k), p: Math.round(it.b.p * k * 10) / 10, c: Math.round(it.b.c * k * 10) / 10, f: Math.round(it.b.f * k * 10) / 10 };
}
export function plateTotals(P){
  const t = { kcal: 0, p: 0, c: 0, f: 0, n: 0 };
  (P.items || []).forEach(it => { const v = plateItemVals(it); if (!(v.g > 0)) return; t.n++; t.kcal += v.kcal; t.p += v.p; t.c += v.c; t.f += v.f; });
  return t;
}
// Los macros en fichas (P, C, G). Entre ficha y ficha va « · » escondido: el texto (lo que lee un
// lector de pantalla al copiar, y las pruebas) sigue siendo «465 kcal · P 31,5 · C 18 · G 30».
const macroChips = v => ["p", "c", "f"].map(k => `<span class="pl8-sep"> · </span><span class="pl8-m pl8-m-${k}"><i>${k === "f" ? "G" : k.toUpperCase()}</i> ${r1p(v[k])}</span>`).join("");
export function plateTotalsText(P){
  const t = plateTotals(P);
  return `<span class="pl8-tot-k"><small>Total</small><b>${kNum(t.kcal)} kcal</b></span><span class="pl8-tot-m">${macroChips(t).replace('<span class="pl8-sep"> · </span>', "")}</span>`;
}
export function plateRowText(it){ const v = plateItemVals(it); return `${kNum(v.kcal)} kcal · P ${r1p(v.p)} · C ${r1p(v.c)} · G ${r1p(v.f)}`; }
export function plateRowHtml(it){ const v = plateItemVals(it); return `<b class="pl8-k">${kNum(v.kcal)} kcal</b>${macroChips(v)}`; }
// «al almuerzo», «a la cena»… y, si se está viendo otro día, «de ayer» / «del mié 14 oct».
export const alComida = m => m === "desayuno" ? "al desayuno" : m === "almuerzo" ? "al almuerzo" : m === "merienda" ? "a la merienda" : "a la cena";
export function plateDia(){
  const vd = ComidaState.viewDate;
  if (!vd || vd >= today()) return "";
  const l = dayLabel(vd);
  return (l === dayShort(vd) ? " del " : " de ") + l.toLowerCase();
}
export function plateAddLabel(P){
  const t = plateTotals(P);
  return t.n ? `Agregar ${alComida(P.meal)}${plateDia()} · ${kNum(t.kcal)} kcal` : "Agregar";
}
// «Te quedan 3 fotos con IA hoy»: solo con 3 o menos. Con el límite semanal de IA Plus, lo que
// queda de la semana (solo la foto: la voz no tiene límite semanal).
export function plateQuedan(modo){
  if (modo === "texto") {
    const q = IA.estado && IA.estado.quedan ? IA.estado.quedan.texto : null;
    if (q == null || q > 3) return "";
    return `<div class="pl8-quedan" id="pl8Quedan">${clockSvg}<span>${q ? "Te " + (q === 1 ? "queda " : "quedan ") + q + " con IA hoy" : "Hoy ya no te quedan usos con IA"}</span></div>`;
  }
  const q = IA.estado && IA.estado.quedan ? IA.estado.quedan.plato : null;
  if (q == null || q > 3) return "";
  const p = IA.estado.plus;
  if (plusLimiteSemanal() && p && Number(p.quedan_semana) === q)
    return `<div class="pl8-quedan">${clockSvg}<span>${q ? "Te " + (q === 1 ? "queda 1 foto gratis" : "quedan " + q + " fotos gratis") + " con IA esta semana" : "Esta semana ya usaste tus fotos gratis con IA"}</span></div>`;
  return `<div class="pl8-quedan">${clockSvg}<span>${q ? "Te " + (q === 1 ? "queda " : "quedan ") + q + " " + (q === 1 ? "foto" : "fotos") + " con IA hoy" : "Hoy ya no te quedan fotos con IA"}</span></div>`;
}

// Cada alimento: su ícono y el nombre, los gramos con − / + y «Cambiar», y abajo las calorías y
// los macros. Sin etiquetas de origen («Base GIZE», «Estimado con IA», «Revisá»): pedido del
// dueño, solo los gramos y los números (el aviso general de la estimación queda abajo de la lista).
// «¿O era café con leche?»: cuando la IA dudó entre dos que se parecen, un toque los cambia (y vuelve).
export const plateAltNombre = it => it.alt ? it.alt.nombre + (it.alt.cocido ? " (cocido)" : "") : it.altItem ? it.altItem.name : "";
function plateAltBtn(it, i){
  const n = plateAltNombre(it);
  return n ? `<button class="pl8-alt" data-action="plate-alt" data-i="${i}">¿O era ${esc(shortName(n).toLowerCase())}?</button>` : "";
}
function plateRow(it, i){
  const nm = esc(shortName(it.name));
  return `<div class="pl8-row" data-i="${i}">
      <div class="pl8-top">
        <span class="pl8-ic" aria-hidden="true">${foodIcon(it.name)}</span>
        <div class="pl8-head">
          <span class="pl8-name">${nm}</span>${plateAltBtn(it, i)}
        </div>
        <button class="pl8-x" data-action="plate-remove" data-i="${i}" aria-label="Quitar ${nm}">${xSvg}</button>
      </div>
      <div class="pl8-mid">
        <div class="pl8-stepper">
          <button class="pl8-step" data-action="plate-step" data-d="-1" data-i="${i}" aria-label="Menos ${nm}">${minusSvg}</button>
          <label class="pl8-g"><input type="text" inputmode="decimal" value="${esc(String(it.g))}" data-action="plate-grams" data-i="${i}" aria-label="Gramos de ${nm}"><span>${it.unit === "ml" ? "ml" : "g"}</span></label>
          <button class="pl8-step" data-action="plate-step" data-d="1" data-i="${i}" aria-label="Más ${nm}">${plusSvg}</button>
        </div>
        <button class="pl8-chg" data-action="plate-change" data-i="${i}" aria-label="Cambiar ${nm}">${swapSvg}<span>Cambiar</span></button>
      </div>
      <div class="pl8-vals" id="pl8v${i}">${plateRowHtml(it)}</div>
    </div>`;
}

// El ícono del aviso según lo que pasó: sin conexión, un límite o una pausa (vuelve más tarde) o un error.
const plateAlertIc = e => {
  const c = e && e.codigo;
  return c === "sin_conexion" ? wifiOffSvg : ["pausada", "ahorro", "ritmo", "tope_semana", "tope_dia", "tope_persona", "tope_mes"].includes(c) ? clockSvg : alertSvg;
};
const plateAlert = (svg, msg) => `<div class="pl8-err" role="alert"><span class="pl8-err-ic" aria-hidden="true">${svg}</span><span class="pl8-err-t">${msg}</span></div>`;

// ¿Se usa con el dedo (celular)? En la compu no hay micrófono del teclado: se pide que lo escriba.
const conDedo = () => !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
// La ayuda «¿No ves el micrófono?»: en cada app solo los pasos de ese celular; en la web, los dos.
function ayudaMic(){
  const iphone = "En el iPhone: Ajustes → General → Teclado → Activar dictado.";
  const gboard = "En Android con Gboard: el micrófono está arriba a la derecha del teclado.";
  if (appIOS()) return iphone;
  if (appAndroid()) return gboard;
  return iphone + " " + gboard;
}
// «Contalo con tu voz»: en la hoja de la foto y en el aviso del límite semanal de fotos.
const vozLink = () => iaDisponible("texto") ? `<button class="pl8-link pl8-voz" data-action="ia-voz">${micSvg}<span>Contalo con tu voz</span></button>` : "";
// Lo que contó, entre comillas (mientras espera, en la revisión y en los avisos).
const plateDijo = P => P.modo === "texto" && P.texto ? `<p class="pl8-dijo">«${esc(String(P.texto).trim())}»</p>` : "";
// La voz: el campo para dictar (con el micrófono del teclado) o escribir lo que comió.
function plateContar(P){
  const dedo = conDedo(), tx = P.texto || "";
  return `
      <div class="pl8-mic" aria-hidden="true">${micSvg}</div>
      <p class="pl8-hint">${dedo ? "<b>Tocá el micrófono del teclado y decí lo que comiste.</b> Ej: dos empanadas de carne y una coca" : "<b>Escribí lo que comiste.</b> Ej: dos empanadas de carne y una coca"}</p>
      <label class="pl8-lbl" for="pl8Txt">${dedo ? "Decilo o escribilo" : "Lo que comiste"}</label>
      <textarea id="pl8Txt" class="form-input pl8-txt" rows="3" maxlength="${TEXTO_MAX}" enterkeyhint="send" data-action="plate-text" placeholder="Ej: dos empanadas de carne y una coca">${esc(tx)}</textarea>
      <div class="pl8-cnt" aria-hidden="true"><span id="pl8Cnt">${tx.length}</span>/${TEXTO_MAX}</div>
      ${P.aviso ? plateAlert(P.aviso === "sin_conexion" ? wifiOffSvg : alertSvg, P.aviso === "sin_conexion" ? "Sin conexión. La IA necesita internet; lo que escribiste queda acá." : "Contá qué comiste (por ejemplo: dos empanadas de carne y una coca).") : ""}
      <button class="ctrl primary pl8-main" data-action="plate-text-go">${sparkleSvg}<span>Calcular con IA</span></button>
      ${dedo ? `<details class="pl8-ayuda"><summary>¿No ves el micrófono?</summary><p>${ayudaMic()}</p></details>` : ""}
      ${plateQuedan("texto")}`;
}

function plateBody(P){
  if (P.status === "contar") return plateContar(P);
  if (P.status === "elegir") return `
      <div class="pl8-hero" aria-hidden="true"><span class="pl8-hero-c"></span><span class="pl8-hero-ic">${plateHeroSvg}</span></div>
      <p class="pl8-hint"><b>Sacale una foto a tu plato.</b> De arriba, con todo el plato a la vista y buena luz. La IA estima qué hay y cuánto; después lo revisás.</p>
      <div class="pl8-pick">
        <label class="pl8-op pl8-op-cam" tabindex="0" role="button" data-pick="1"><span class="pl8-op-ic">${cameraSvg}</span><span class="pl8-op-t"><b>Sacar foto</b><small>Con la cámara, ahora</small></span><span class="pl8-op-go">${chevronRightSvg}</span><input type="file" accept="image/*" capture="environment" data-action="plate-file" tabindex="-1" hidden></label>
        <label class="pl8-op" tabindex="0" role="button" data-pick="1"><span class="pl8-op-ic">${imageSvg}</span><span class="pl8-op-t"><b>Elegir de la galería</b><small>Una foto que ya tenés</small></span><span class="pl8-op-go">${chevronRightSvg}</span><input type="file" accept="image/*" data-action="plate-file" tabindex="-1" hidden></label>
      </div>${plateQuedan()}${vozLink()}`;
  const texto = P.modo === "texto";
  const photo = P.photoUrl ? `<img class="pl8-photo" src="${esc(P.photoUrl)}" alt="Foto del plato">` : plateDijo(P);
  // Mientras la IA lee: la foto con el marco y una línea que la recorre (quieta con movimiento
  // reducido, en liviano y en básico), y debajo el lugar de la lista que va a llegar.
  if (P.status === "cargando") return `${texto ? photo : `<div class="pl8-scan">${photo}<span class="pl8-scan-l" aria-hidden="true"></span></div>`}
      <div class="pl8-wait" role="status" aria-live="polite"><span class="pl8-spin" aria-hidden="true">${scanSvg}</span><span id="pl8Wait">${P.cargando ? "Buscando en la base de GIZE…" : texto ? "Leyendo lo que comiste…" : "Leyendo tu plato…"}</span></div>
      <div class="pl8-skel" aria-hidden="true">${'<div class="pl8-sk"><i></i><span><b></b><b></b></span></div>'.repeat(3)}</div>`;
  const otra = texto ? `<button class="ctrl primary pl8-main" data-action="plate-again">${micSvg}<span>Contar de nuevo</span></button>` : `<button class="ctrl primary pl8-main" data-action="plate-again">${cameraSvg}<span>Sacar otra foto</span></button>`;
  const manual = `<div class="pl8-btns2"><button class="ctrl ghost" data-action="plate-manual">${searchSvg}<span>Buscar alimento</span></button><button class="ctrl ghost" data-action="plate-scan">${barcodeSvg}<span>Escanear código</span></button></div>`;
  if (P.status === "error") return `${photo}
      ${plateAlert(plateAlertIc(P.err), esc(P.msg || ""))}${!texto && P.err && (P.err.codigo === "tope_semana" || (P.err.codigo === "ahorro" && plusLimiteSemanal())) ? plusOfertaHtml() : ""}
      ${!texto && P.err && P.err.codigo === "tope_semana" ? vozLink() : ""}
      <div class="pl8-btns">${P.reintento ? `<button class="ctrl primary pl8-main" data-action="plate-retry">${resetSvg}<span>Probar de nuevo</span></button>` : ""}${texto && P.texto ? `<button class="ctrl ghost" data-action="plate-again">${micSvg}<span>Contar de nuevo</span></button>` : ""}${manual}</div>`;
  if (P.status === "vacio") return `${photo}
      ${plateAlert(alertSvg, texto ? "No encontramos comida en lo que contaste. Probá así: un plato de fideos con tuco y una manzana." : "No vimos comida en la foto. Probá con el plato entero, de arriba y con buena luz.")}
      <div class="pl8-btns">${otra}${manual}</div>`;
  // ok: la lista para revisar
  const rows = (P.items || []).map(plateRow).join("");
  return `${photo}
      <div class="pl8-list">${rows || `<div class="pl8-empty">No quedó ningún alimento. ${texto ? "Contalo de nuevo" : "Sacá otra foto"} o cargalo a mano desde el buscador.</div>`}</div>
      <p class="pl8-fine">${infoSvg}<span>${texto ? PLATE_FINE_TEXTO : PLATE_FINE}</span></p>
      <button class="pl8-link" data-action="plate-report">${messageSvg}<span>¿Está mal? Avisanos</span></button>`;
}

export function renderPlateSheet(){
  const P = ComidaState.plate; if (!P) return "";
  const ok = P.status === "ok";
  const t = ok ? plateTotals(P) : null;
  const foot = ok ? `<div class="pl8-foot">
      ${mealChips(P.meal || mealNow(), "plate-meal")}
      <div class="pl8-tot" id="pl8Tot" aria-live="polite">${plateTotalsText(P)}</div>
      <div class="pl8-need" id="pl8Need"${t.n ? " hidden" : ""}>Agregá al menos un alimento con gramos.</div>
      <button class="form-save pl8-go" id="pl8Go" data-action="plate-add"${t.n ? "" : " disabled"}>${plateAddLabel(P)}</button>
      <button class="pl8-link pl8-again" data-action="plate-again">${P.modo === "texto" ? "Contar de nuevo" : "Sacar otra foto"}</button>
    </div>` : "";
  return `
    <div class="sheet-bg" data-action="plate-cancel"></div>
    <div class="sheet plate-sheet${ok ? " ok" : ""}" role="dialog" aria-modal="true" aria-labelledby="pl8T">
      <div class="ss-head"><span class="sheet-title" id="pl8T" tabindex="-1">${P.modo === "texto" ? "Contá qué comiste" : "Foto del plato"} <span class="ia-tag" aria-label="con IA">${sparkleSvg}IA</span>${plateDia() ? `<span class="pl8-dia">Para ${plateDia().replace(/^ de /, "").replace(/^ del /, "el ")}</span>` : ""}</span><button class="ss-x" data-action="plate-cancel" aria-label="Cerrar">${xSvg}</button></div>
      <div class="pl8-body">${plateBody(P)}</div>
      ${foot}
    </div>`;
}
// Redibuja solo el contenido de la hoja (sin volver a animarla ni perder el lugar).
export function paintPlate(){
  const card = document.querySelector("#sheetHost .plate-sheet");
  if (!card || !ComidaState.plate) return false;
  const tmp = document.createElement("div"); tmp.innerHTML = renderPlateSheet();
  const nuevo = tmp.querySelector(".plate-sheet");
  const body = card.querySelector(".pl8-body"), sc = body ? body.scrollTop : 0;
  card.className = nuevo.className; card.innerHTML = nuevo.innerHTML;
  const b2 = card.querySelector(".pl8-body"); if (b2) b2.scrollTop = sc;
  return true;
}
// Solo los números (al escribir los gramos): sin tocar el campo que se está escribiendo.
export function paintPlateNums(i){
  const P = ComidaState.plate; if (!P) return;
  const it = P.items[i], v = document.getElementById("pl8v" + i); if (it && v) v.innerHTML = plateRowHtml(it);
  const tt = document.getElementById("pl8Tot"); if (tt) tt.innerHTML = plateTotalsText(P);
  const t = plateTotals(P), go = document.getElementById("pl8Go"), need = document.getElementById("pl8Need");
  if (go) { go.disabled = !t.n; go.textContent = plateAddLabel(P); }
  if (need) need.hidden = !!t.n;
}
