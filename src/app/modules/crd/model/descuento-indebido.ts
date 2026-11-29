/**
 * D18 — descuento indebido / pago de más en una carga Petro/ARCH ya procesada. Base `/crar`:
 *  · GET  /descuentoIndebido/{idCarga}?todas=false
 *  · POST /descuentoIndebido/marcar
 * Sin nombres de personas: se muestra el código de la fila y el rol de Petro tal como vienen.
 */
export type DestinoDescuentoIndebido = 'DESCUENTO_INDEBIDO' | 'PAGO_DE_MAS';

/** Forma del destino (P5). Con la propiedad tresDestinos apagada solo DEVOLUCION es válida. */
export type FormaDescuentoIndebido = 'DEVOLUCION' | 'SIGUIENTE_CUOTA' | 'APORTE';

export const NOMBRE_FORMA_DESCUENTO: Record<FormaDescuentoIndebido, string> = {
  DEVOLUCION: 'Devolución al partícipe',
  SIGUIENTE_CUOTA: 'Siguiente cuota',
  APORTE: 'Aporte',
};

export const NOMBRE_TIPO_APORTE: Record<number, string> = { 9: 'Jubilación', 11: 'Cesantía' };

export const NOMBRE_DESTINO_DESCUENTO: Record<DestinoDescuentoIndebido, string> = {
  DESCUENTO_INDEBIDO: 'Descuento indebido',
  PAGO_DE_MAS: 'Pago de más',
};

export interface FilaDescuentoIndebido {
  idFila: number;
  codigoPetro: string | number | null;
  producto: string | null;
  aporte: number | null;
  totalDescontado: number;
  /** Máximo marcable de la fila (lo descontado menos lo ya aplicado). El valor se valida contra este, no contra totalDescontado. */
  sinAplicar: number | null;
  conPrestamo: boolean;
  novedadesCarga: string | null;
  novedadesFinancieras: string | null;
  /** `null` mientras la fila no está marcada. Una fila marcada no se vuelve a marcar. */
  destino: DestinoDescuentoIndebido | null;
  /** Forma del destino; null mientras la fila no está marcada. */
  forma: FormaDescuentoIndebido | null;
  /** 9 jubilación o 11 cesantía (solo con APORTE). Puede llegar como número o como objeto con código. */
  tipoAporte: unknown;
  /** Préstamo al que fue (solo con SIGUIENTE_CUOTA). Número u objeto con código. */
  prestamo: unknown;
  ordenPago: number | string | null;
  ordenPagada: boolean | null;
  /** true solo para una devolución con la orden sin pagar. */
  anulable: boolean | null;
  valorDestino: number | null;
  usuarioDestino: string | null;
  /** `yyyy-MM-dd`, ISO o arreglo de Jackson: se formatea con `FuncionesDatosService.formatoFecha`. */
  fechaDestino: unknown;
  asiento: number | string | null;
  motivo: string | null;
}

export interface SolicitudMarcarDescuentoIndebido {
  idFila: number;
  destino: DestinoDescuentoIndebido;
  /** Por defecto DEVOLUCION en el BE; se manda siempre. */
  forma: FormaDescuentoIndebido;
  /** Solo con APORTE: 9 o 11. */
  tipoAporte?: number;
  /** Solo con SIGUIENTE_CUOTA; ausente = el vigente/en mora con la cuota pendiente más antigua. */
  idPrestamo?: number;
  /** Vacío/ausente = todo lo descontado. Si viene: 0 < valor ≤ sinAplicar. */
  valor?: number;
  motivo: string;
  usuario: string;
}
