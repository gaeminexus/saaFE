/** Tipo de operación del alta de un préstamo (docs/crd/API-REESTRUCTURACION-NOVACION.md §1). */
export type TipoOperacionPrestamo = 'NUEVO' | 'REESTRUCTURACION' | 'NOVACION';

/** Un elemento de `GET /prst/sustituibles/{idEntidad}?tipo=` (§2). */
/** GET /prst/garantiaSustitucion/{idOriginal} (K01). */
export interface GarantiaSustitucion {
  /** El original es prendario/hipotecario y hay garantía que trasladar. */
  aplica: boolean;
  familia: string | null;
  /** Valor de la garantía del préstamo original. */
  valorAnterior: number | null;
  propiedadEncendida: boolean;
}

export interface PrestamoSustituible {
  idPrestamo: number;
  idAsoprep: number | null;
  producto: string;
  familia: string;
  /** Código Petro del producto (PQ quirografario, PE emergente, PH hipotecario…). */
  codigoPetro: string | null;
  estado: number;
  /** `false` → no se puede usar; `motivo` dice por qué. */
  puede: boolean;
  motivo: string | null;
  /** El BE solo los llena cuando el préstamo se pudo evaluar (puede=true); si no, vienen null. */
  valorSustitucion?: number | null;
  desglose?: { capital: number; interes: number; mora: number; seguros: number } | null;
  productoSugerido: { idProducto: number; nombre: string } | null;
}
