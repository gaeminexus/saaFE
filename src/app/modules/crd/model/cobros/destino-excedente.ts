/**
 * Destino elegible del excedente en cobros personales (CBCR).
 * Contrato: docs/crd/API-DESTINO-EXCEDENTE-COBROS.md.
 */

/** GET /rest/cnfg/destinoExcedente. Con `habilitado = false` la pantalla queda como antes. */
export interface ConfiguracionDestinoExcedente {
  habilitado: boolean;
}

/** GET /rest/cbcr/tiposAporteExcedente/{idEntidad}: solo los tipos 11 y 9 que el partícipe tiene. */
export interface TipoAporteExcedente {
  idTipoAporte: number;
  nombre: string;
}

export type DestinoExcedente = 'SIGUIENTE_CUOTA' | 'APORTE' | 'DEVOLUCION';

/** Lo que el operador decidió para el excedente de UN préstamo. */
export interface DecisionExcedente {
  idPrestamo: number;
  destino: DestinoExcedente;
  /** Solo con `destino === 'APORTE'`. */
  idTipoAporte?: number;
  /** Lo que se cobra al préstamo (el exigible si el destino no es la siguiente cuota). */
  valorPrestamo: number;
  /** Lo que va al aporte o a la devolución (0 con `SIGUIENTE_CUOTA`). */
  excedente: number;
}
