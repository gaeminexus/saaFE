/**
 * Respuesta de `GET /rest/dssb/estimacion/{idCarga}/{idEntidad}[?tipoDestino=N]`.
 * Contrato: docs/crd/API-ESTIMACION-DESTINO-SOBRANTE.md §1. Los importes llegan con 2 decimales.
 */
export interface EstimacionDestinoSobrante {
  idCarga: number;
  idEntidad: number;
  /** Destino con que se estimó: el del parámetro si vino; si no, el activo. null si no hay ninguno. */
  tipoDestino: 1 | 2 | 3 | null;
  /** Destino activo registrado en la carga, venga o no el parámetro. */
  tipoDestinoRegistrado: 1 | 2 | 3 | null;
  /** `yyyy-MM-dd` (texto): último día del mes de afectación. */
  corte: string;
  recibido: number;
  exigible: number;
  sobrante: number;
  filas: EstimacionDestinoSobranteFila[];
  /** Texto listo para mostrar, tal cual llega. */
  avisos: string[];
}

export interface EstimacionDestinoSobranteFila {
  /** Código Petro de la fila (PH, PP, PQ, PE…). Las filas AH no aparecen. */
  producto: string;
  recibido: number;
  /** true si el HS del partícipe se sumó a esta fila. */
  incluyeHs: boolean;
  /** En el orden del reparto; puede venir vacía. */
  prestamos: EstimacionDestinoSobranteFilaPrestamo[];
  sobrante: number;
}

export interface EstimacionDestinoSobranteFilaPrestamo {
  idPrestamo: number;
  exigible: number;
  alPrestamo: number;
}
