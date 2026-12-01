/** Configuración CXP por centro de costo (contrato API-CENTRO-COSTO-SUSTENTO-IVA). */

/** CNT.CCSS: código de sustento tributario (ATS Tabla 5) permitido para el centro. */
export interface CentroSustentoPermitido {
  codigo?: number;
  idCentroCosto: number;
  codigoSustento: string;
  estado: number;
}

/** CNT.CCIV: cuenta del plan a la que va el IVA de una tarifa (código de la tabla 17 del SRI) en el centro. */
export interface CentroCuentaIva {
  codigo?: number;
  idCentroCosto: number;
  codigoIva: string;
  idPlanCuenta: number;
  estado: number;
}

/** GET /cnct/activas */
export interface ActivasCentroCosto {
  sustentoPorCentro: boolean;
  ivaPorCentro: boolean;
}

/** GET /ccsi/sustentosPermitidos/{idCentro}?conIva= */
export interface SustentosPermitidosCentro {
  idCentroCosto: number;
  activa: boolean;
  /** true = el centro tiene códigos: hay que escoger uno de la lista. */
  restringe: boolean;
  sustentos: { codigo: string; nombre: string }[];
  automatico: string | null;
  /** El automático si está dentro de la lista (preseleccionarlo); null si queda fuera. */
  sugerido: string | null;
}
