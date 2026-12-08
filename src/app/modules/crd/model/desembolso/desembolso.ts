/** Contrato: saaBE docs/logica-negocio/crd/API-ORDEN-DESEMBOLSO.md (`/rest/dsmb`). Las fechas llegan como arreglo de Jackson. */

export type OperacionDesembolso = 'NUEVO' | 'NOVACION';

export const NOMBRE_OPERACION_DESEMBOLSO: Record<string, string> = { NUEVO: 'Nuevo', NOVACION: 'Novación' };

export interface AprobacionNivel {
  orden: number;
  nivel: string;
  usuario: string;
  fecha: unknown;
  numeroActa?: string | null;
  fechaActa?: unknown;
  esComite?: boolean;
}

export interface PrestamoPorDesembolsar {
  idPrestamo: number;
  numeroOperacion: number;
  idSocio: number;
  socio: string;
  cedula: string;
  idFilial?: number | null;
  filial?: string | null;
  idTipoPrestamo: number;
  tipoPrestamo: string;
  producto?: string | null;
  operacion: OperacionDesembolso;
  monto: number;
  plazo?: number | null;
  valorCuota?: number | null;
  tasa?: number | null;
  fechaAprobacion: unknown;
  usuarioAprobacion?: string | null;
  diasEsperando?: number | null;
  valorLiquidar: number;
  otrosDescuentos: number;
  neto: number;
  solicitud?: { idSolicitud: number; usuarioIngreso?: string | null; fechaIngreso?: unknown } | null;
  aprobaciones?: AprobacionNivel[] | null;
  /** `comite.paso` puede venir solo, sin sesión. `resolucion`: 1 aprobado, 2 negado, 3 aprobado con condiciones. */
  comite?: {
    paso: boolean;
    idSesion?: number | null;
    numeroSesion?: string | null;
    fechaSesion?: unknown;
    resolucion?: number | null;
    razon?: string | null;
  } | null;
  excepcionCapacidad?: { usuario?: string | null; fecha?: unknown; motivo?: string | null } | null;
  pagare?: { firmado: boolean; fechaFirma?: unknown; usuarioRegistro?: string | null; fechaRegistro?: unknown } | null;
}

/** Fila de «Observados»: la de por desembolsar más los motivos por los que no puede desembolsarse (solo lectura). */
export interface PrestamoObservado extends PrestamoPorDesembolsar {
  /** `NOVACION_NO_NOVABLE`, `NETO_NO_POSITIVO`, `SIN_PAGARE`. */
  codigosMotivo: string[];
  /** Mismo orden que `codigosMotivo`; se muestran tal cual. */
  motivos: string[];
}

export const RESOLUCION_COMITE: Record<number, string> = { 1: 'Aprobado', 2: 'Negado', 3: 'Aprobado con condiciones' };

/** Estado del desembolso. */
export const ESTADO_DESEMBOLSO: Record<number, string> = { 1: 'En preparación', 2: 'En autorización', 3: 'Autorizado', 4: 'Anulado' };
export const CLASE_ESTADO_DESEMBOLSO: Record<number, string> = { 1: 'prep', 2: 'aut', 3: 'ok', 4: 'anul' };
/** Estado del préstamo dentro del desembolso. */
export const ESTADO_PRESTAMO_DESEMBOLSO: Record<number, string> = { 1: 'Vigente', 2: 'Retirado', 3: 'Rechazado en Tesorería' };
/** Estado de la orden de Tesorería. */
export const ESTADO_ORDEN_TESORERIA: Record<number, string> = {
  0: 'Por aprobar', 1: 'Registrado', 2: 'En archivo', 3: 'Confirmado', 4: 'Rechazado', 5: 'Anulado',
};

export interface CabeceraDesembolso {
  idDesembolso: number;
  idEmpresa: number;
  numero: string;
  anio: number;
  correlativo: number;
  estado: number;
  estadoTexto?: string;
  fechaCreacion: unknown;
  usuarioCreacion: string;
  fechaProgramada?: unknown;
  observacion?: string | null;
  numeroPrestamos: number;
  montoTotal: number;
  fechaAutorizacion?: unknown;
  usuarioAutorizacion?: string | null;
  fechaAnulacion?: unknown;
  usuarioAnulacion?: string | null;
  motivoAnulacion?: string | null;
}

export interface PrestamoDeDesembolso {
  idDetalle: number;
  idDesembolso: number;
  idPrestamo: number;
  numeroOperacion: number;
  socio: string;
  cedula: string;
  idTipoPrestamo: number;
  tipoPrestamo: string;
  operacion: OperacionDesembolso;
  orden: number;
  monto: number;
  valorLiquidar: number;
  otrosDescuentos: number;
  neto: number;
  estado: number;
  estadoTexto?: string;
  fechaRetiro?: unknown;
  usuarioRetiro?: string | null;
  motivoRetiro?: string | null;
  ordenTesoreria?: { idOrden: number; estado: number; estadoTexto?: string } | null;
}

export interface AutorizacionDesembolso {
  idAutorizacion: number;
  idNivel: number;
  orden: number;
  nivel: string;
  idUsuario: number;
  usuario: string;
  fecha: unknown;
  observacion?: string | null;
  vigente: boolean;
  fechaInvalidacion?: unknown;
  motivoInvalidacion?: string | null;
}

export interface DetalleDesembolso {
  desembolso: CabeceraDesembolso;
  prestamos: PrestamoDeDesembolso[];
  autorizaciones: AutorizacionDesembolso[];
  niveles: { idNivel: number; orden: number; nombre: string; autorizado: boolean }[];
  nivelPendiente?: { idNivel: number; orden: number; nombre: string; idsUsuario: number[] } | null;
  nivelesActivos: number;
}

export interface HistoriaPrestamoDesembolso {
  desembolso: CabeceraDesembolso;
  prestamos: PrestamoDeDesembolso[];
}

export interface ResumenDesembolsos {
  total: number;
  numeroPrestamos: number;
  porTipoPrestamo: { tipoPrestamo: string; numeroPrestamos: number; monto: number }[];
  porOperacion: { operacion: string; numeroPrestamos: number; monto: number }[];
  porMes: { mes: string; numeroPrestamos: number; monto: number }[];
  porDesembolso: { idDesembolso: number; numero: string; fechaAutorizacion: unknown; numeroPrestamos: number; monto: number }[];
  porDesembolsar: { numeroPrestamos: number; monto: number };
  pendienteDePagarEnTesoreria: { numeroPrestamos: number; monto: number };
}

export interface NivelDesembolso {
  codigo?: number;
  idEmpresa: number;
  orden: number;
  nombre: string;
  estado: number;
  usuarioRegistro?: string | null;
  fechaRegistro?: unknown;
}

export interface UsuarioNivelDesembolso {
  codigo?: number;
  idNivel: number;
  idUsuario: number;
  estado: number;
}

export interface ArmarDesembolso {
  idEmpresa: number;
  /** yyyy-MM-dd */
  fechaProgramada?: string | null;
  observacion?: string | null;
  idsPrestamo: number[];
}
