/**
 * N-5 — normalización del saldo otros (`DTPRSLOT`) sin respaldo (C35-02) y su reverso (C35-02b).
 * Contrato: docs/crd/API-NORMALIZAR-SALDO-OTROS.md (espejo de saaBE N5-NORMALIZAR-SALDO-OTROS.md).
 */

/** Una cuota del detalle. */
export interface CuotaSaldoOtros {
  idPrestamo: number;
  operacion: number | null;
  estadoPrestamo: number | null;
  numeroCuota: number;
  valorActual: number;
  respaldado: number;
  valorNuevo: number;
}

/** Respuesta de `normalizarSaldoOtros` y `reversarNormalizacionSaldoOtros` (`ResultadoNormalizacionSaldoOtros`). */
export interface ResultadoNormalizacionSaldoOtros {
  idEmpresa?: number | null;
  anio?: number | null;
  mes?: number | null;
  /** true = solo se listó, no se escribió nada. */
  simulado: boolean;
  cuotas: number;
  prestamos: number;
  /** Suma de los residuos. */
  total: number;
  normalizadas: number;
  detalle: CuotaSaldoOtros[];
  /** Reverso: las cuotas que no se restauraron, con su motivo. */
  omitidas?: string[];
  mensaje: string;
}
