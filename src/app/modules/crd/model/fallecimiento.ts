/**
 * Desgravamen por fallecimiento y descuentos posteriores al deceso. Contrato:
 * saaBE docs/logica-negocio/crd/API-FALLECIMIENTO-PARTICIPE.md («Contrato JSON exacto»).
 * Las `LocalDate` llegan como arreglo [aaaa,m,d] y las `LocalDateTime` como [aaaa,m,d,h,mi,s,ns]: se formatean con
 * `FuncionesDatosService.formatoFecha`. Al enviar, `LocalDate` va como `yyyy-MM-dd`.
 */
export const NOMBRE_DESTINO_EXCESO: Record<string, string> = {
  OTRO_PRESTAMO: 'Otro préstamo del fallecido',
  BENEFICIARIOS: 'Beneficiarios (excedente por entregar)',
  OTROS_INGRESOS: 'Otros ingresos',
};

/** GET /rest/prst/{id}/previaDesgravamen?valor= */
export interface PreviaDesgravamen {
  idPrestamo: number;
  idAsoprep: number | string | null;
  idEntidad: number;
  fechaDeceso: unknown;
  valorADeceso: number;
  capitalADeceso: number | null;
  interesADeceso: number | null;
  recibido: number | null;
  aplicadoDesgravamen: number | null;
  saldoCesantia: number | null;
  saldoJubilacion: number | null;
  desdeCesantia: number | null;
  desdeJubilacion: number | null;
  condonar: number | null;
  limiteCondonacion: number | null;
  requiereDecisionEscrita: boolean | null;
  exceso: number | null;
  excesoPorDescuentosPosterioresAlDeceso: number | null;
  /** Texto: OTRO_PRESTAMO, BENEFICIARIOS, OTROS_INGRESOS. Vacío si no hay exceso. */
  destinosExceso: string[] | null;
  /** Frases listas para mostrar (incluido el aviso del faltante). */
  advertencias: string[] | null;
}

/** POST /rest/dsfl/prestamo/{idPrestamo}. No se mandan los campos de condonación (el BE aún no la aplica). */
export interface SolicitudDesgravamen {
  valorRecibido: number;
  /** yyyy-MM-dd */
  fechaCredito: string;
  idCuentaBancaria: number;
  referencia: string;
  rutaRespaldo: string;
  destinoExceso?: string;
  idPrestamoDestino?: number;
  observacion?: string;
  usuario: string;
}

/** GET /rest/entd/{id}/descuentosPostDeceso */
export interface DescuentoPostDeceso {
  clase: 'PAGO' | 'APORTE';
  /** Para APORTE es el que va en `idsAporte[]`; para PAGO es informativo. */
  id: number;
  idPrestamo: number | null;
  idAsoprep: number | string | null;
  idTipoAporte: number | null;
  tipoAporte: string | null;
  idCarga: number | null;
  fecha: unknown;
  valor: number;
  diasDespuesDelDeceso: number;
  reclasificable: boolean;
}

export interface DescuentosPostDeceso {
  idEntidad: number;
  fechaDeceso: unknown;
  descuentos: DescuentoPostDeceso[] | null;
  totalPagos: number | null;
  totalAportes: number | null;
  total: number | null;
  advertencias: string[] | null;
}

export type AlcancePostDeceso = 'TODO_POSTERIOR' | 'SOLO_DESPUES_DEL_DESGRAVAMEN';

export const NOMBRE_ALCANCE_POST_DECESO: Record<AlcancePostDeceso, string> = {
  TODO_POSTERIOR: 'Todo lo posterior al día del deceso',
  SOLO_DESPUES_DEL_DESGRAVAMEN: 'Solo lo posterior al crédito del último desgravamen aprobado',
};

/** POST /rest/dsfl/postDeceso/{idEntidad} */
export interface SolicitudPostDeceso {
  alcance: AlcancePostDeceso;
  idsAporte: number[];
  observacion?: string;
  usuario: string;
}

/** Fila de GET /rest/dsfl/pendientes (bandeja de contabilidad). */
export interface FilaDsflPendiente {
  id: number;
  /** 1 desgravamen, 2 devolución de lo descontado después del deceso. */
  tipoRegistro: number;
  tipo: string;
  idEntidad: number;
  nombreParticipe: string | null;
  cedulaParticipe: string | null;
  idPrestamo: number | null;
  idAsoprep: number | string | null;
  valor: number | null;
  fecha: unknown;
  usuarioRegistro: string;
  fechaRegistro: unknown;
  idEmpresa: number | null;
  alcance: string | null;
  cantidadAportes: number | null;
}

/** Registro DSFL completo (GET /dsfl/getId/{id}, /dsfl/porEntidad/{id}). */
export interface RegistroDsfl {
  codigo: number;
  tipoRegistro: number;
  idPrestamo: number | null;
  idEntidad: number;
  /** 1 REGISTRADO, 2 APROBADO, 3 RECHAZADO, 4 ANULADO. */
  estado: number;
  fechaDeceso: unknown;
  valorRecibido: number | null;
  fechaCredito: unknown;
  idCuentaBancaria: number | null;
  referencia: string | null;
  rutaRespaldo: string | null;
  valorADeceso: number | null;
  valorAplicado: number | null;
  valorDesdeCesantia: number | null;
  valorDesdeJubilacion: number | null;
  valorCondonar: number | null;
  valorExceso: number | null;
  destinoExceso: string | null;
  idPrestamoDestino: number | null;
  alcance: string | null;
  idsAporte: number[] | null;
  observacion: string | null;
}
