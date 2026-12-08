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
  /** Lo que falta después de lo recibido y de la cuenta individual: pasa a la cuenta por cobrar a los herederos (ya no se condona). */
  porCobrar: number | null;
  /** Lo único que paga el depósito cuando el tratamiento es GARANTE_SALDO_VIVO. */
  exigibleADeceso: number | null;
  /** false: el depósito no alcanza para lo exigible a la fecha del deceso (el BE lo explica en las advertencias). */
  depositoCubreExigible: boolean | null;
  /** Hay un garante activo en el préstamo. */
  tieneGarante: boolean | null;
  /** Vacío si no hay faltante: CUENTA_POR_COBRAR_HEREDEROS y/o GARANTE_SALDO_VIVO. */
  tratamientosPermitidos: string[] | null;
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
  /** CUENTA_POR_COBRAR_HEREDEROS por defecto; no se manda mientras no se ofrezca otra opción. */
  tratamientoFaltante?: string;
  /** 1 reduce plazo, 2 reduce cuota. Obligatoria con GARANTE_SALDO_VIVO, sin valor por defecto. */
  modalidadAbono?: number;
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
  /** Faltante que pasó a la cuenta por cobrar a los herederos. */
  valorPorCobrar: number | null;
  /** CUENTA_POR_COBRAR_HEREDEROS (por defecto) o GARANTE_SALDO_VIVO. */
  tratamientoFaltante: string | null;
  valorExceso: number | null;
  destinoExceso: string | null;
  idPrestamoDestino: number | null;
  alcance: string | null;
  idsAporte: number[] | null;
  observacion: string | null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Cuenta por cobrar a los herederos (`/rest/cphd`): nace al aprobar un desgravamen con faltante.
// ---------------------------------------------------------------------------------------------------------------------

export const TRATAMIENTO_CUENTA_POR_COBRAR = 'CUENTA_POR_COBRAR_HEREDEROS';
export const TRATAMIENTO_GARANTE_SALDO_VIVO = 'GARANTE_SALDO_VIVO';

export const NOMBRE_TRATAMIENTO_FALTANTE: Record<string, string> = {
  CUENTA_POR_COBRAR_HEREDEROS: 'Pasa a cuenta por cobrar a los herederos (el préstamo se cancela)',
  GARANTE_SALDO_VIVO: 'El préstamo sigue vivo a cargo del garante (con intereses y mora, sin retroactivo)',
};

export const NOMBRE_ESTADO_CUENTA_HEREDEROS: Record<number, string> = { 1: 'Vigente', 2: 'Cobrada', 3: 'Castigada', 4: 'Anulada' };
export const NOMBRE_TIPO_MOVIMIENTO_CPHD: Record<number, string> = { 1: 'Pago de los herederos', 2: 'Compensación', 3: 'Castigo' };
export const NOMBRE_ESTADO_MOVIMIENTO_CPHD: Record<number, string> = { 1: 'Registrado', 2: 'Aprobado', 3: 'Rechazado', 4: 'Anulado' };

export interface CuentaHerederos {
  codigo: number;
  idRegistro: number;
  idEntidad: number;
  idPrestamo: number | null;
  /** 1 VIGENTE, 2 COBRADA, 3 CASTIGADA, 4 ANULADA. */
  estado: number;
  valorOriginal: number;
  saldo: number;
  fechaOrigen: unknown;
  idEmpresa: number | null;
  idAsiento: number | null;
  observacion: string | null;
  usuarioRegistro: string | null;
  fechaRegistro: unknown;
}

export interface MovimientoCuentaHerederos {
  codigo: number;
  idCuenta: number;
  /** 1 PAGO, 2 COMPENSACION, 3 CASTIGO. */
  tipoMovimiento: number;
  /** 1 REGISTRADO, 2 APROBADO, 3 RECHAZADO, 4 ANULADO. */
  estado: number;
  valor: number;
  fecha: unknown;
  idCuentaBancaria: number | null;
  referencia: string | null;
  rutaRespaldo: string | null;
  idTipoAporte: number | null;
  idAdjuntoDecision: number | null;
  usuarioResponsable: string | null;
  motivo: string | null;
  idAsiento: number | null;
  usuarioRegistro: string | null;
  fechaRegistro: unknown;
  usuarioAprobacion: string | null;
  fechaAprobacion: unknown;
  usuarioRechazo: string | null;
  fechaRechazo: unknown;
  motivoRechazo: string | null;
  usuarioAnulacion: string | null;
  fechaAnulacion: unknown;
  motivoAnulacion: string | null;
}

/** GET /cphd/getId/{id}. */
export interface DetalleCuentaHerederos {
  cuenta: CuentaHerederos;
  movimientos: MovimientoCuentaHerederos[] | null;
  nombreParticipe: string | null;
  cedulaParticipe: string | null;
  idAsoprep: number | string | null;
  /** Solo con la cuenta VIGENTE (si no, 0). */
  antiguedadDias: number;
  tramoAntiguedad: string | null;
  /** Lo registrado sin aprobar. */
  comprometido: number;
  saldoDisponible: number;
}

/** Fila de GET /cphd/vigentes (la lista general). */
export interface FilaCuentaHerederos {
  id: number;
  idRegistro: number;
  idEntidad: number;
  nombreParticipe: string | null;
  cedulaParticipe: string | null;
  idPrestamo: number | null;
  idAsoprep: number | string | null;
  valorOriginal: number;
  saldo: number;
  fechaOrigen: unknown;
  antiguedadDias: number;
  tramoAntiguedad: string | null;
  idEmpresa: number | null;
}

export interface TramoAntiguedadHerederos {
  tramo: string;
  cuentas: number;
  saldo: number;
}

/** GET /cphd/antiguedad: siempre los cinco tramos (0-30, 31-90, 91-180, 181-360, MAS_DE_360). */
export interface AntiguedadHerederos {
  idEmpresa: number | null;
  totalCuentas: number;
  totalSaldo: number;
  tramos: TramoAntiguedadHerederos[];
}

/** Fila de GET /cphd/pendientes (movimientos REGISTRADO, bandeja de contabilidad). */
export interface FilaMovimientoPendiente {
  id: number;
  idCuenta: number;
  tipoMovimiento: number;
  /** PAGO, COMPENSACION o CASTIGO. */
  tipo: string;
  idEntidad: number;
  nombreParticipe: string | null;
  cedulaParticipe: string | null;
  valor: number;
  fecha: unknown;
  usuarioRegistro: string;
  fechaRegistro: unknown;
  idEmpresa: number | null;
}

export interface SolicitudPagoHerederos {
  valor: number;
  /** yyyy-MM-dd; opcional (por defecto hoy en el BE). */
  fecha?: string;
  idCuentaBancaria: number;
  referencia: string;
  rutaRespaldo: string;
  usuario: string;
}

export interface SolicitudCompensacionHerederos {
  valor: number;
  fecha?: string;
  /** Opcional: por defecto «EXCEDENTE DE DESGRAVAMEN POR ENTREGAR». El sepelio (27) y cualquier otro tipo se rechazan. */
  idTipoAporte?: number;
  usuario: string;
}

export interface SolicitudCastigoHerederos {
  /** Por defecto, todo el saldo. */
  valor?: number;
  fecha?: string;
  idAdjuntoDecision: number;
  usuarioResponsable: string;
  motivo: string;
  usuario: string;
}
