// Fases de la planificación del año (coach/planificacion.js, supabase/planificacion-anual.sql):
// la clave que guarda la base y el nombre que se ve. Estas son las de siempre; cada coach puede
// cambiarles el nombre, sacarlas o agregar las suyas (coach_phases), y esa lista manda.
export const FASES = [
  ["reverse", "Reverse diet"], ["definicion", "Definición"], ["mantenimiento", "Mantenimiento"],
  ["volumen", "Volumen"], ["recomposicion", "Recomposición"], ["vacaciones", "Vacaciones"],
];
// El nombre de una fase: primero el de la lista del coach ([{k, n}, …]), si no el de siempre.
export const faseNombre = (k, lista) => {
  const p = (lista || []).find(x => x && x.k === k); if (p) return p.n;
  const f = FASES.find(x => x[0] === k); return f ? f[1] : "";
};
