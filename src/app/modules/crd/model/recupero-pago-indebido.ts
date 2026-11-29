/**
 * N-6b (D-251) — recupero de un pago indebido: se debita de la cuenta individual del partícipe (cesantía personal primero, jubilación
 * personal si no alcanza) con aporte NEGATIVO y asiento. Contrato: docs/crd/API-RECUPERO-PAGO-INDEBIDO.md.
 */

/** Cuerpo de `POST /aprt/recuperarPagoIndebido` (`SolicitudRecuperoPagoIndebido`). */
export interface SolicitudRecuperoPagoIndebido {
  idEmpresa: number;
  idEntidad: number;
  valor: number;
  /** yyyy-MM-dd: fecha del aporte negativo y del asiento. */
  fecha: string;
  motivo: string;
  usuario: string;
  /** Préstamo, cobro u operación del pago indebido: llave de idempotencia por partícipe. */
  referencia: string;
  /** true por defecto en el backend; el FE lo manda siempre explícito. */
  simular: boolean;
}

/** Respuesta (`ResultadoRecuperoPagoIndebido`). */
export interface ResultadoRecuperoPagoIndebido {
  simulado: boolean;
  /** true = ya existía un recupero con esa referencia: no se grabó nada. */
  yaRegistrado: boolean;
  idEntidad?: number | null;
  referencia?: string | null;
  valor: number;
  deCesantia: number;
  deJubilacion: number;
  idAsiento: number | null;
  aportes: number[];
  /** Líneas del asiento como texto, p. ej. «D 2.1.01.05.01 92.00». */
  lineas: string[];
  mensaje: string;
}
