/**
 * N-4b — el cierre de cartera bloquea (prefijo `N4_BLOQUEA:`) cuando el residuo del neteo ⑥ supera su tope o el neto de un
 * grupo del ajuste de bandas ⑨ supera su tolerancia. Se libera con una excepción explícita con motivo en `ejecutar`.
 * Contrato: docs/crd/API-CIERRE-CARTERA.md §«N-4b».
 */

export const PREFIJO_BLOQUEO_N4 = 'N4_BLOQUEA:';

/** NETEO = tope del neteo ⑥; BANDAS = tolerancia del ⑨; OTRO = un bloqueo N4 que no se sabe clasificar (no se puede exceptuar). */
export type TipoBloqueoN4 = 'NETEO' | 'BANDAS' | 'OTRO';

export interface BloqueoN4 {
  tipo: TipoBloqueoN4;
  /** Texto del backend sin el prefijo. */
  texto: string;
}

/** Campos opcionales de `SolicitudCierreCartera` para liberar los bloqueos. */
export interface ExcepcionesCierreCartera {
  excepcionTopeNeteo?: boolean;
  motivoExcepcionTopeNeteo?: string;
  excepcionToleranciaBandas?: boolean;
  motivoExcepcionToleranciaBandas?: string;
}

function clasificar(texto: string): TipoBloqueoN4 {
  if (texto.includes('⑨')) return 'BANDAS';
  if (texto.includes('neteo ⑥') || texto.includes('neteo')) return 'NETEO';
  return 'OTRO';
}

/** Bloqueos de una lista de advertencias de la previsualización (las que empiezan por `N4_BLOQUEA:`). */
export function bloqueosDeAdvertencias(advertencias: string[] | null | undefined): BloqueoN4[] {
  return (advertencias ?? [])
    .filter((a) => a?.trimStart().startsWith(PREFIJO_BLOQUEO_N4))
    .map((a) => {
      const texto = a.trimStart().slice(PREFIJO_BLOQUEO_N4.length).trim();
      return { tipo: clasificar(texto), texto };
    });
}

/**
 * Bloqueos de un mensaje de error de `ejecutar`: puede traer un prefijo del backend y uno o varios avisos separados por
 * salto de línea, cada uno con `N4_BLOQUEA:`. Devuelve [] si el error no es de este tipo.
 */
export function bloqueosDeMensaje(mensaje: string | null | undefined): BloqueoN4[] {
  const texto = mensaje ?? '';
  if (!texto.includes(PREFIJO_BLOQUEO_N4)) return [];
  return texto
    .split(PREFIJO_BLOQUEO_N4)
    .slice(1)
    .map((p) => p.trim())
    .filter((p) => p)
    .map((p) => ({ tipo: clasificar(p), texto: p }));
}

/** Une excepciones ya enviadas con las nuevas (las nuevas pisan el motivo del mismo tipo). */
export function unirExcepciones(a: ExcepcionesCierreCartera, b: ExcepcionesCierreCartera): ExcepcionesCierreCartera {
  return { ...a, ...b };
}

/** ¿Ya hay excepción para ese tipo de bloqueo? */
export function cubreTipo(ex: ExcepcionesCierreCartera, tipo: TipoBloqueoN4): boolean {
  if (tipo === 'NETEO') return !!ex.excepcionTopeNeteo && !!ex.motivoExcepcionTopeNeteo?.trim();
  if (tipo === 'BANDAS') return !!ex.excepcionToleranciaBandas && !!ex.motivoExcepcionToleranciaBandas?.trim();
  return false;
}

/**
 * N-5 — ¿este texto del backend es el bloqueo C35 «saldo otros (DTPRSLOT) sin respaldo»? En `ejecutar` viene con el código
 * `SALDO_OTROS_SIN_RESPALDO`; en la previsualización es una advertencia sin código («… con DTPRSLOT … sin pagos que lo respalden …»).
 * Un control ya omitido por decisión del usuario («CONTROL C35 OMITIDO») no cuenta como bloqueo.
 */
export function esBloqueoSaldoOtros(texto: string | null | undefined): boolean {
  const t = texto ?? '';
  if (t.includes('CONTROL C35 OMITIDO')) return false;
  return t.includes('SALDO_OTROS_SIN_RESPALDO') || (t.includes('DTPRSLOT') && t.includes('sin pagos que lo respalden'));
}
