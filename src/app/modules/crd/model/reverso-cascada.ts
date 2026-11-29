/**
 * D11/D16 fase 1 — vista previa INFORMATIVA de la re-aplicación en cascada.
 *  · GET /prst/reversoCascada/vistaPrevia/{idEvento}?idEmpresa=        (antes de anular un evento)
 *  · GET /prst/abono/vistaPreviaPosteriores/{idPrestamo}?fecha=yyyy-MM-dd&idEmpresa=   (antes de un abono a capital)
 * No cambia lo que hacen los botones de anular ni de abonar: la re-aplicación llega en una fase posterior.
 */
export interface EventoPosterior {
  idEvento: number;
  tipoOperacion: string;
  /** `yyyy-MM-dd` o arreglo de Jackson: se formatea con `FuncionesDatosService.formatoFecha`. */
  fecha: unknown;
  valor: number;
  usuario: string | null;
  /** El evento que se está anulando (en la vista previa del abono nunca viene en true). */
  esElOriginal: boolean;
  conCbcr: boolean;
  mes: string | null;
  carteraAbierta: boolean;
  contableAbierta: boolean;
  /** ¿Se podría volver a aplicar este evento tras el reverso? */
  reaplicable: boolean;
  /** Por qué no se puede re-aplicar (cuando `reaplicable` es false). */
  motivo: string | null;
}

export interface VistaPreviaReverso {
  idEvento: number | null;
  idPrestamo: number;
  fechaAbono: unknown;
  /** Todo el conjunto de posteriores es re-aplicable. */
  reaplicable: boolean;
  /** Si hay impedimento, el texto dice cuál evento lo impide. */
  impedimento: string | null;
  eventos: EventoPosterior[] | null;
}
