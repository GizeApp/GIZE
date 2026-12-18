// Fases de la planificación del año (coach/planificacion.js, supabase/planificacion-anual.sql):
// la clave que guarda la base y el nombre que se ve. Las usan el panel del coach y Comida del alumno.
export const FASES = [
  ["reverse", "Reverse diet"], ["definicion", "Definición"], ["mantenimiento", "Mantenimiento"],
  ["volumen", "Volumen"], ["recomposicion", "Recomposición"], ["vacaciones", "Vacaciones"],
];
export const faseNombre = k => { const f = FASES.find(x => x[0] === k); return f ? f[1] : ""; };
