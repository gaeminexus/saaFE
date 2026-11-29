/**
 * Módulo de solicitudes de préstamo (`/rest/slpr`). Contrato: saaBE docs/logica-negocio/crd/API-SOLICITUDES.md («Contrato JSON
 * exacto de /slpr»). Las `LocalDate`/`LocalDateTime` llegan como arreglo de Jackson ([2026,11,10] o [2026,11,10,9,30,...]); al
 * enviar, `LocalDate` va como `yyyy-MM-dd` y `LocalDateTime` como ISO local sin zona. Se leen con
 * `FuncionesDatosService.formatoFecha`.
 */
export const ESTADO_SOLICITUD = {
  INGRESADA: 1,
  EN_APROBACION: 2,
  DEVUELTA: 3,
  APROBADA: 4,
  RECHAZADA: 5,
  DESISTIDA: 6,
} as const;

export const NOMBRE_ESTADO_SOLICITUD: Record<number, string> = {
  1: 'Ingresada',
  2: 'En aprobación',
  3: 'Devuelta',
  4: 'Aprobada',
  5: 'Rechazada',
  6: 'Desistida',
};

export const CLASE_ESTADO_SOLICITUD: Record<number, string> = {
  1: 'est-ingresada',
  2: 'est-aprobacion',
  3: 'est-devuelta',
  4: 'est-aprobada',
  5: 'est-rechazada',
  6: 'est-desistida',
};

/** 1 nuevo, 2 novación, 3 reestructuración (la calcula el servidor). */
export const NOMBRE_OPERACION_SOLICITUD: Record<number, string> = {
  1: 'Nuevo',
  2: 'Novación',
  3: 'Reestructuración',
};

export const NOMBRE_CANAL_SOLICITUD: Record<number, string> = { 1: 'Crédito', 2: 'App' };

/** Solo se edita (datos, tabla, garantes, documentos) en INGRESADA y DEVUELTA. */
export function solicitudEditable(estado: number | null | undefined): boolean {
  return estado === ESTADO_SOLICITUD.INGRESADA || estado === ESTADO_SOLICITUD.DEVUELTA;
}

export interface SolicitudPrestamo {
  codigo: number | null;
  idEntidad: number;
  idProducto: number;
  idFilial: number | null;
  idMotivo: number | null;
  operacion: number | null;
  canal: number | null;
  estado: number | null;
  fechaEstado: unknown;
  tipoAmortizacion: number | null;
  montoSolicitado: number;
  plazo: number;
  /** Anual, en porcentaje (9.0 = 9 %). */
  tasa: number | null;
  cuotaCero: number | null;
  fechaInicio: unknown;
  valorAsegurado: number | null;
  /** Avalúo. */
  valorGarantia: number | null;
  observacion: string | null;
  idPrestamoOriginal: number | null;
  motivoDecision: string | null;
  valorCuota: number | null;
  fechaFin: unknown;
  totalCapital: number | null;
  totalInteres: number | null;
  totalPrestamo: number | null;
  idAsoprepHistorico: number | null;
  /** Préstamo que nace al aprobar el último nivel. */
  idPrestamo: number | null;
  usuarioRegistro: string | null;
  fechaRegistro: unknown;
  usuarioModificacion: string | null;
  fechaModificacion: unknown;
  usuarioEnvio: string | null;
  fechaEnvio: unknown;
  usuarioDecision: string | null;
  fechaDecision: unknown;
  fechaFoto: unknown;
  excepcionUsuario: string | null;
  excepcionFecha: unknown;
  excepcionMotivo: string | null;
  informeLegalVigente: number | null;
  informeLegalCubre: number | null;
  informeLegalUsuario: string | null;
  informeLegalFecha: unknown;
  /** Solo en la bandeja: `orden` del nivel que falta decidir; null fuera de EN_APROBACION o sin regla. */
  nivelPendiente?: number | null;
  nombreNivelPendiente?: string | null;
}

/** Fila de la tabla simulada (CRD.SLDT). `numeroCuota` es Double (0.0 = cuota cero). */
export interface SolicitudDetalle {
  codigo: number;
  idSolicitud: number;
  numeroCuota: number;
  fechaVencimiento: unknown;
  capital: number | null;
  interes: number | null;
  desgravamen: number | null;
  /** Seguro de incendio. */
  otros: number | null;
  cuota: number | null;
  total: number | null;
  saldoCapital: number | null;
}

export interface SimulacionSolicitud {
  solicitud: SolicitudPrestamo;
  cuotas: SolicitudDetalle[];
  valorCuota: number | null;
  totalInteres: number | null;
  totalPrestamo: number | null;
  fechaUltimaCuota: unknown;
}

export interface EvaluacionOtorgamientoSolicitud {
  idEntidad: number | null;
  idPrestamo: number | null;
  idPrestamoOriginal: number | null;
  monto: number | null;
  aplicaReglas: boolean | null;
  motivoNoAplica: string | null;
  remuneracion: number | null;
  /** 50 % de la remuneración. */
  capacidadPago: number | null;
  cuotasVigentes: number | null;
  cuotaNueva: number | null;
  capacidadOk: boolean | null;
  saldoCuentaIndividual: number | null;
  saldoCapitalVigentes: number | null;
  saldoCapitalCupo: number | null;
  cupoOk: boolean | null;
  /** Uno por regla incumplida; vacío = cumple. */
  mensajes: string[] | null;
}

export interface EvaluacionGaranteSolicitud {
  idGarante: number;
  idEntidad: number | null;
  nombre: string | null;
  evaluacion: EvaluacionOtorgamientoSolicitud | null;
}

export interface EvaluacionSolicitud {
  idSolicitud: number;
  fecha: unknown;
  deudor: EvaluacionOtorgamientoSolicitud;
  garantes: EvaluacionGaranteSolicitud[] | null;
  pasa: boolean;
  hayExcepcion: boolean;
  /** `CAPACIDAD_INSUFICIENTE: …` si no pasa y no hay excepción; null si puede avanzar. */
  impedimento: string | null;
}

export interface ResultadoAprobacionSolicitud {
  solicitud: SolicitudPrestamo;
  aprobacionCompleta: boolean;
  nivelAprobado: number | null;
  totalNiveles: number | null;
  siguienteNivel: string | null;
  mensaje: string | null;
  idPrestamo: number | null;
  idAsoprep: number | null;
  estadoPrestamo: number | null;
}

/** Cuerpo de aprobar, rechazar, devolver, desistir, excepcion e informeLegal; cada acción usa los suyos. */
export interface AccionSolicitud {
  usuario: string;
  motivo?: string;
  observacion?: string;
  numeroActa?: string;
  /** yyyy-MM-dd; no puede ser futura. */
  fechaActa?: string;
  /** Obligatorio solo si el nivel que aprueba es el último. */
  idEmpresa?: number;
  /** yyyy-MM-dd; opcional, por defecto hoy. */
  fechaContable?: string;
  vigente?: boolean;
  cubreMonto?: boolean;
}

/** Garante de la solicitud (`GarantePrestamo`). El nombre y la cédula los sobrescribe el servidor desde la entidad. */
export interface GaranteSolicitud {
  codigo: number | null;
  idPrestamo: number | null;
  idEntidad: number | null;
  nombre: string | null;
  cedula: string | null;
  direccion: string | null;
  telefono: string | null;
  correo: string | null;
  estado: number | null;
  idSolicitud: number | null;
}

/** Evento del seguimiento (CRD.SLEV). */
export interface SolicitudEvento {
  codigo: number;
  idSolicitud: number;
  fecha: unknown;
  usuario: string | null;
  estadoAnterior: number | null;
  estadoNuevo: number | null;
  evento: string;
  orden: number | null;
  nombreNivel: string | null;
  nota: string | null;
}

export interface NivelEstadoSolicitud {
  idNivel: number;
  orden: number;
  nombre: string;
  /** El nivel lleva la marca NVAPCMTE (Comité). */
  esComite?: boolean;
  usuarios: string[] | null;
  aprobadoPor: string | null;
  fecha: unknown;
  /** 1 aprobado, 2 negado, null = pendiente. */
  decision: number | null;
}

export interface EstadoAprobacionSolicitud {
  regla: { id: number; nombre: string } | null;
  sinNiveles: boolean;
  niveles: NivelEstadoSolicitud[] | null;
  nivelPendiente: number | null;
  totalNiveles: number;
  puedeAprobar: boolean;
  /** true si quien consulta es de un nivel Comité, la solicitud admite excepción (1, 2 o 3), la evaluación guardada NO pasa y aún no hay excepción. */
  puedeExcepcion?: boolean;
  mensaje: string | null;
  motivoSinCuentaDestino: string | null;
}

/** Requisito de la solicitud (RQPR). `validado` 1 = cumplido. */
export interface RequisitoSolicitud {
  codigo: number | null;
  prestamo: null;
  tipoRequisitoPrestamo: { codigo: number; nombre?: string | null } | null;
  validado: number | null;
  alerta?: number | null;
  descripcion?: string | null;
  observacion: string | null;
  usuarioRegistro: string | null;
  fechaRegistro: unknown;
  estado: number | null;
  idSolicitud: number | null;
}

/** Adjunto de la solicitud (ADJN). `idSolicitud` ≠ `idSolicitudCambio` (esa es otra cosa). */
export interface AdjuntoSolicitud {
  codigo: number | null;
  entidad: { codigo: number } | null;
  prestamo?: null;
  tipoAdjunto: { codigo: number; nombre?: string | null } | null;
  nombreArchivo: string | null;
  urlArchivo: string | null;
  observacion: string | null;
  mimeType: string | null;
  estado: number | null;
  fechaRegistro: unknown;
  usuarioRegistro: string | null;
  idSolicitud: number | null;
}

export interface TipoCatalogoSolicitud {
  codigo: number;
  nombre: string;
  estado?: number | null;
}

/** Criterio de `DatosBusqueda` tal como lo espera el servidor (solo los campos que se usan). */
export interface CriterioSolicitud {
  tipoDato?: number;
  campo: string;
  valor?: string;
  valor1?: string;
  tipoComparacion?: number;
  numeroCampoRepetido?: number;
  campoOrderBy?: number;
  tipoOrden?: number;
}

/** GET /slpr/resumen */
export interface CifraEstadoSolicitud {
  estado: number;
  nombre: string;
  cantidad: number;
  monto: number;
}

export interface TiempoPromedioSolicitud {
  clave: string;
  muestras: number;
  diasPromedio: number;
}

export interface PendienteSolicitud {
  idSolicitud: number;
  idEntidad: number;
  monto: number;
  fechaEnvio: unknown;
  dias: number;
}

export interface ResumenSolicitudes {
  desde: unknown;
  hasta: unknown;
  total: number;
  /** Siempre las seis filas (estados 1 a 6). */
  porEstado: CifraEstadoSolicitud[];
  /** Solo aparecen las claves con al menos una: NUEVO, NOVACION, REESTRUCTURACION. */
  porOperacion: Record<string, number> | null;
  /** Solo aparecen las claves con al menos una: CREDITO, APP. */
  porCanal: Record<string, number> | null;
  montoSolicitado: number;
  montoAprobado: number;
  tiempoPorEstado: TiempoPromedioSolicitud[] | null;
  tiempoPorNivel: TiempoPromedioSolicitud[] | null;
  /** Hasta 10; NO respeta el período ni los filtros: son las más antiguas de las que están hoy EN_APROBACION. */
  pendientesMasViejas: PendienteSolicitud[] | null;
}
