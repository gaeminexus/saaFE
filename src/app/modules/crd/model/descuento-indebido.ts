/**
 * D18 — descuento indebido / pago de más en una carga Petro/ARCH ya procesada. Base `/crar`:
 *  · GET  /descuentoIndebido/{idCarga}?todas=false
 *  · POST /descuentoIndebido/marcar
 * Sin nombres de personas: se muestra el código de la fila y el rol de Petro tal como vienen.
 */
export type DestinoDescuentoIndebido = 'DESCUENTO_INDEBIDO' | 'PAGO_DE_MAS';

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
  conPrestamo: boolean;
  novedadesCarga: string | null;
  novedadesFinancieras: string | null;
  /** `null` mientras la fila no está marcada. Una fila marcada no se vuelve a marcar. */
  destino: DestinoDescuentoIndebido | null;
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
  /** Vacío/ausente = todo lo descontado. Si viene: 0 < valor ≤ totalDescontado. */
  valor?: number;
  motivo: string;
  usuario: string;
}
