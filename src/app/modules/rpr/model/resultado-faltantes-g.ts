/**
 * Un dato faltante de la ficha de un partícipe para las G40–G51 (`GET /ejrc/faltantes/{codigo}`).
 * Contrato L-6 (docs/rpr/L6-DATOS-FALTANTES-ANTES-DE-GENERAR.md §2). No trae la cédula.
 */
export interface FaltanteG {
  /** Puede venir nulo (p. ej. un ex-jubilado de la G44 sin ENTD): sin código no hay enlace a la ficha. */
  codigoEntidad: number | null;
  razonSocial: string | null;
  estructuras: string[];
  campo: string;
  descripcion: string;
}

export interface ResultadoFaltantesG {
  codigoEjecucion: number;
  mes: number;
  anio: number;
  totalParticipes: number;
  totalCampos: number;
  /** Lista vacía = no falta nada. */
  faltantes: FaltanteG[];
}
