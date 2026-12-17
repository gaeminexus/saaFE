import { SesionDeSolicitud } from './sesion-comite';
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
  /** PROVISIONAL: nombre completo de quien ingresó, si el BE lo agrega. */
  nombreUsuarioRegistro?: string | null;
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
  /** true = el nivel pendiente es el de comité; null/false = no lo es (o no hay nivel pendiente). Ausente = BE viejo. */
  nivelPendienteEsComite?: boolean | null;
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
  /** Total de egresos del partícipe (ficha); `null` si está vacío. `capacidadPago` ya viene con los egresos restados. */
  egresos?: number | null;
  /** 50 % de la remuneración, menos los egresos si los hay. */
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
  tipoRequisito: { codigo: number; nombre?: string | null } | null;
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
  /** PROVISIONAL: se muestra «—» mientras el BE no lo mande en esta respuesta. */
  usuarioRegistro?: string | null;
  nombreUsuarioRegistro?: string | null;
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

// ---------------------------------------------------------------------------------------------------------------------
// Agregado del comité: GET /slpr/comite/{id}?idUsuario= (solo lectura, una llamada).
// ---------------------------------------------------------------------------------------------------------------------

export interface AlertaComite {
  /** COMPLETITUD, CAPACIDAD, EXCEPCION, INFORME_LEGAL, GARANTE. */
  codigo: string;
  nivel: 'VERDE' | 'AMBAR' | 'ROJO';
  mensaje: string;
}

export interface AporteResumenComite {
  idTipoAporte: number;
  nombre: string;
  saldo: number | null;
}

/** Aporte de un mes: `mes` es «2026-11». */
export interface AporteMesComite {
  mes: string;
  idTipoAporte: number;
  tipo: string;
  valor: number | null;
}

export interface PrestamoResumenComite {
  idPrestamo: number;
  idAsoprep: number | null;
  producto: string | null;
  estado: number | null;
  monto: number | null;
  /** Valor original del préstamo (PRSTTTPR, el «Monto Total» del dash del partícipe). Aún no lo manda el BE: mientras tanto se usa `monto`. */
  montoOriginal?: number | null;
  saldoCapital: number | null;
  saldoTotal: number | null;
  cuotasEnMora: number | null;
  valorCuota: number | null;
  diasVencido: number | null;
  /** Calificación de riesgo (A1, B…). Solo en los vigentes; puede venir null. */
  calificacion?: string | null;
  porcentajeProvision?: number | null;
  calificacionFecha?: unknown;
}

export interface AnteriorResumenComite {
  idSolicitud: number;
  estado: number;
  estadoNombre: string;
  monto: number | null;
  fecha: unknown;
}

export interface ComportamientoPagoComite {
  ventanaMeses: number;
  diasGracia: number;
  cuotasEnVentana: number;
  aTiempo: number;
  atrasadasPagadas: number;
  vencidasImpagas: number;
  /** No entran al porcentaje. */
  sinFechaDePago: number;
  porcentajeATiempo: number | null;
  diasPromedioDeAtraso: number;
  maximoDiasDeAtraso: number;
}

export interface ParticipeComite {
  idEntidad: number;
  nombre: string | null;
  /** Cédula completa: el FE la enmascara en el modo presentación. */
  identificacion: string | null;
  telefono: string | null;
  correo: string | null;
  idEstado: number | null;
  idFilial: number | null;
  /** Texto del estado del partícipe (ACTIVO, CESANTE, JUBILADO…). */
  estadoNombre?: string | null;
  condicion?: string | null;
  nombreFilial?: string | null;
  /** Estos cuatro PUEDEN venir null (la fecha de nacimiento es texto en la base): se muestra «—». */
  fechaIngresoFondo?: unknown;
  antiguedadAnios?: number | null;
  fechaNacimiento?: unknown;
  edad?: number | null;
  /** 0.5 = la capacidad de pago es el 50 % de la remuneración. */
  porcentajeCapacidadPago?: number | null;
  /** 1.0 = el cupo es el 100 % del saldo de la cuenta individual. */
  porcentajeCupoCuentaIndividual?: number | null;
  aportesUltimos12Meses?: AporteMesComite[] | null;
  remuneracion: number | null;
  /** Total de egresos de la ficha del partícipe; `null` si está vacío. */
  egresos?: number | null;
  aportes: AporteResumenComite[] | null;
  totalAportes: number | null;
  prestamosVigentes: PrestamoResumenComite[] | null;
  prestamosCancelados: PrestamoResumenComite[] | null;
  solicitudesAnteriores: AnteriorResumenComite[] | null;
  comportamientoPago12: ComportamientoPagoComite | null;
  comportamientoPago24: ComportamientoPagoComite | null;
}

export interface OperacionQueSeCancelaComite {
  idPrestamo: number;
  idAsoprep: number | null;
  capital: number | null;
  interes: number | null;
  mora: number | null;
  seguros: number | null;
  valorSustitucion: number | null;
  puede: boolean;
  motivo: string | null;
}

export interface GaranteComite {
  garante: GaranteSolicitud;
  evaluacion: EvaluacionOtorgamientoSolicitud | null;
  prestamosVigentes: PrestamoResumenComite[] | null;
  garantiasVigentes: number;
}

export interface GarantiaRealComite {
  aplica: boolean;
  /** PRENDARIO, HIPOTECARIO u otro nombre del tipo de préstamo en mayúsculas. */
  tipo: string;
  valorAsegurado: number | null;
  avaluo: number | null;
  /** Avalúo / monto; null si no aplica o no hay avalúo. */
  cobertura: number | null;
  hayInformeLegal: boolean;
  vigente: number | null;
  cubreMonto: number | null;
  usuarioLegal: string | null;
  fechaMarcas: unknown;
}

export interface RequisitoComite {
  requisito: string | null;
  cumplido: boolean;
  observacion: string | null;
}

export interface PerfilEconomicoComite {
  codigo?: number;
  salarioFijo?: number | null;
  salarioVariable?: number | null;
  otrosIngresos?: number | null;
  totalIngresos?: number | null;
  gastosMensuales?: number | null;
  totalBienes?: number | null;
  totalVehiculos?: number | null;
  totalOtrosActivos?: number | null;
  totalActivos?: number | null;
  totalDeudas?: number | null;
  patrimonioNeto?: number | null;
  salarioNeto?: number | null;
  estado?: number | null;
}

export interface ComentarioComite {
  codigo?: number;
  fecha?: unknown;
  funcionario?: string | null;
  observacion?: string | null;
  estado?: number | null;
}

export interface DecisionNivelComite {
  codigo: number;
  idNivel: number;
  orden: number;
  nombreNivel: string | null;
  usuario: string | null;
  /** 1 aprobado, 2 negado. */
  decision: number;
  fecha: unknown;
  observacion: string | null;
  /** Las invalidadas (estado 0) también vienen: el FE filtra. */
  estado: number | null;
  numeroActa: string | null;
  fechaActa: unknown;
}

export interface LineaTiempoComite {
  fecha: unknown;
  evento: string;
  usuario: string | null;
  detalle: string | null;
  estadoNuevo: number | null;
  nivel: string | null;
  acta: string | null;
}

export interface ComiteSolicitud {
  solicitud: SolicitudPrestamo;
  /** NUEVO, NOVACION o REESTRUCTURACION. */
  operacionNombre: string;
  producto: string | null;
  nivelActual: string | null;
  diasEnTramite: number;
  alertas: AlertaComite[] | null;
  participe: ParticipeComite | null;
  capacidadDeudor: EvaluacionOtorgamientoSolicitud | null;
  fechaFoto: unknown;
  operacionQueSeCancela: OperacionQueSeCancelaComite | null;
  garantes: GaranteComite[] | null;
  garantiaReal: GarantiaRealComite | null;
  tablaSimulada: SimulacionSolicitud | null;
  requisitos: RequisitoComite[] | null;
  adjuntos: AdjuntoSolicitud[] | null;
  perfilEconomico: PerfilEconomicoComite[] | null;
  comentarios: ComentarioComite[] | null;
  decisiones: DecisionNivelComite[] | null;
  seguimiento: SolicitudEvento[] | null;
  lineaDeTiempo: LineaTiempoComite[] | null;
  estadoAprobacion: EstadoAprobacionSolicitud | null;
  /** Sesiones de comité en las que se vio la solicitud (la más reciente primero), con resolución y razón. */
  sesionesComite?: SesionDeSolicitud[] | null;
}


/** Respuesta de GET /slpr/reglas/{id}: reglas de otorgamiento y documentos obligatorios (solo lectura; detrás de saa.crd.reglasOtorgamiento). */
export type EstadoReglaOtorgamiento = 'CUMPLE' | 'NO_CUMPLE' | 'NO_EVALUADA';

export interface ReglaOtorgamiento {
  codigo: string;
  nombre: string;
  valorExigido: number | null;
  valorParticipe: number | null;
  estado: EstadoReglaOtorgamiento;
  motivo: string | null;
}

export interface DocumentoObligatorioSolicitud {
  idTipoAdjunto: number;
  codigo: string | null;
  nombre: string;
  presente: boolean;
  cubiertoPorRequisito: boolean;
}

export interface ReglasOtorgamientoSolicitud {
  idSolicitud: number;
  /** false = la propiedad está apagada: las listas vienen vacías y la pantalla no cambia. */
  activa: boolean;
  operacion?: number | null;
  operacionNombre?: string | null;
  condicion?: string | null;
  reglas: ReglaOtorgamiento[] | null;
  mensajes?: string[] | null;
  avisos: string[] | null;
  excedeTopeExcepcion: boolean;
  documentosFaltantes?: string[] | null;
  documentos: DocumentoObligatorioSolicitud[] | null;
  /** Ajuste 442: true con la propiedad apagada: se calcula igual pero no bloquea nada. */
  informativo?: boolean | null;
  /** true con la propiedad encendida (la evaluación bloquea). */
  bloquea?: boolean | null;
  /** Texto para mostrar arriba cuando es informativo; null si bloquea. */
  avisoInformativo?: string | null;
  /** Códigos alternos de los tipos de requisito que el sistema ya evalúa: no llevan casilla manual. */
  codigosEvaluados?: string[] | null;
}
