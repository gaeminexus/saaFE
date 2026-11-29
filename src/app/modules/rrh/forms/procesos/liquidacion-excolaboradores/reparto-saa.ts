/**
 * P3 H05 (3) — Ayuda para repartir un concepto entre «anterior al SAA» y «SAA» por días. Es solo una PROPUESTA:
 * el operador digita las dos partes y el formulario no bloquea por la proporción. El corte (`fechaArranqueSaa`) lo
 * da el backend; aquí no se escribe ninguna fecha de corte.
 *
 * Todas las fechas son `yyyy-MM-dd` (sin horas ni zona).
 */

/** Conceptos que se reparten (vacaciones, 13.º, 14.º, fondos de reserva y desahucio). */
export const CONCEPTOS_REPARTIBLES = [2, 3, 4, 5, 6];

export function esConceptoRepartible(tipo: number | null | undefined): boolean {
  return tipo != null && CONCEPTOS_REPARTIBLES.includes(Number(tipo));
}

const MS_DIA = 86_400_000;

/** `yyyy-MM-dd` → día absoluto (UTC); `null` si no es una fecha válida. */
function dia(fecha: string | null | undefined): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha ?? '');
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(t) ? null : Math.round(t / MS_DIA);
}

function aIso(d: number): string {
  const f = new Date(d * MS_DIA);
  return `${f.getUTCFullYear()}-${String(f.getUTCMonth() + 1).padStart(2, '0')}-${String(f.getUTCDate()).padStart(2, '0')}`;
}

/** Último `mes/día` (mes 1–12) que ocurrió en o antes de `ref`, como día absoluto. */
function ultimaOcurrencia(ref: number, mes: number, diaDelMes: number): number {
  const anio = new Date(ref * MS_DIA).getUTCFullYear();
  const esteAnio = Date.UTC(anio, mes - 1, diaDelMes) / MS_DIA;
  return esteAnio <= ref ? esteAnio : Date.UTC(anio - 1, mes - 1, diaDelMes) / MS_DIA;
}

/**
 * Inicio de la ventana del concepto, según su regla:
 * - 3 (décimo tercero): 1-dic al 30-nov; - 4 (décimo cuarto): 1-ago al 31-jul (Sierra);
 * - 2 (vacaciones) y 5 (fondos de reserva): desde el último aniversario de `fechaIngreso`;
 * - 6 (desahucio): años de servicio, desde `fechaIngreso`.
 * Devuelve `null` si falta un dato para calcularla.
 */
export function inicioVentana(tipo: number, fechaSalida: string, fechaIngreso: string | null): string | null {
  const salida = dia(fechaSalida);
  if (salida === null) return null;
  const ingreso = dia(fechaIngreso);
  switch (Number(tipo)) {
    case 3:
      return aIso(ultimaOcurrencia(salida, 12, 1));
    case 4:
      return aIso(ultimaOcurrencia(salida, 8, 1));
    case 2:
    case 5: {
      if (ingreso === null) return null;
      const f = new Date(ingreso * MS_DIA);
      return aIso(ultimaOcurrencia(salida, f.getUTCMonth() + 1, f.getUTCDate()));
    }
    case 6:
      return ingreso === null ? null : aIso(ingreso);
    default:
      return null;
  }
}

const redondear2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;

export interface RepartoSaa {
  /** Parte «anterior al SAA». */
  anterior: number;
  /** Parte «SAA»: el total menos la anterior (la diferencia de redondeo cae aquí). */
  saa: number;
  diasAntes: number;
  diasTotal: number;
}

/**
 * Propone el reparto: `anterior = total × díasAntes ÷ díasTotal`, `saa = total − anterior`, a 2 decimales y con la
 * diferencia en SAA. El inicio es `max(inicio de la ventana, fechaIngreso)` y el fin es `fechaSalida`; los días
 * cuentan ambos extremos. `fechaCorte` es la fecha de arranque del SAA (la da el backend): los días anteriores son
 * los anteriores a ella. Devuelve `null` si falta un dato o el total no es válido.
 */
export function repartoPorDias(
  total: number | null | undefined,
  tipo: number,
  fechaSalida: string | null | undefined,
  fechaIngreso: string | null | undefined,
  fechaCorte: string | null | undefined,
): RepartoSaa | null {
  if (total == null || !Number.isFinite(Number(total)) || Number(total) < 0) return null;
  const salida = dia(fechaSalida);
  const corte = dia(fechaCorte);
  if (salida === null || corte === null) return null;
  const ventana = dia(inicioVentana(tipo, fechaSalida as string, fechaIngreso ?? null));
  if (ventana === null) return null;
  const ingreso = dia(fechaIngreso);
  const inicio = ingreso !== null ? Math.max(ventana, ingreso) : ventana;
  if (salida < inicio) return null;

  const diasTotal = salida - inicio + 1;
  const diasAntes = Math.max(0, Math.min(salida, corte - 1) - inicio + 1);
  const anterior = redondear2((Number(total) * diasAntes) / diasTotal);
  return { anterior, saa: redondear2(Number(total) - anterior), diasAntes, diasTotal };
}
