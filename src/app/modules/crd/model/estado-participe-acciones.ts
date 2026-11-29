/**
 * Acciones propias del estado del partícipe (saaBE docs/logica-negocio/crd/API-ESTADO-PARTICIPE-Y-ACCIONES.md), base `/rest/entd`:
 *  · GET  /{id}/previaCesante      (solo lectura)
 *  · POST /{id}/pasarACesante      (multipart)
 *  · POST /{id}/reintegrarActivo   (multipart)
 */
export interface PrestamoVigentePreviaCesante {
  idPrestamo: number;
  /** Número de operación (idAsoprep). */
  idAsoprep: number | string | null;
  producto: string | null;
  saldoCapital: number | null;
  saldoTotal: number | null;
  valorCuota: number | null;
  cuotasEnMora: number | null;
}

export interface AporteDejaDeDescontarse {
  nombre: string;
  saldo: number | null;
}

export interface PreviaCesante {
  estadoActual: number | string | null;
  puede: boolean;
  /** Por qué no se puede, cuando `puede` es false. */
  motivo: string | null;
  prestamosVigentes: PrestamoVigentePreviaCesante[] | null;
  /** true si hay préstamos vigentes: hay que mandar `confirmar=true`. */
  requiereConfirmacion: boolean;
  aportes: AporteDejaDeDescontarse[] | null;
  advertencia: string | null;
}
