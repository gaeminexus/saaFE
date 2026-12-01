/** Sesión de comité y acta (contrato API-SESION-COMITE, /rest/sscm). No hay votos ni miembros. */

export const ESTADO_SESION_ABIERTA = 1;
export const ESTADO_SESION_CERRADA = 2;
export const TIPO_SESION_ORDINARIA = 1;
export const TIPO_SESION_EXTRAORDINARIA = 2;

export const RESOLUCION_APROBADO = 1;
export const RESOLUCION_NEGADO = 2;
export const RESOLUCION_CON_CONDICIONES = 3;

export interface SesionComite {
  codigo?: number | null;
  numero: string;
  /** yyyy-MM-dd */
  fecha: string;
  tema: string | null;
  tipo: number;
  modalidad: string | null;
  /** HH:mm */
  horaInicio: string | null;
  horaFin: string | null;
  asuntosVarios: string | null;
  estado?: number | null;
}

export interface SolicitudDeSesion {
  idAsignacion: number;
  orden: number;
  idSolicitud: number;
  idEntidad: number;
  participe: string | null;
  identificacion: string | null;
  producto: string | null;
  operacion: string | null;
  montoSolicitado: number | null;
  plazo: number | null;
  valorCuota: number | null;
  estadoSolicitud: number | null;
  estadoSolicitudNombre: string | null;
  /** null = pendiente. */
  resolucion: number | null;
  resolucionNombre: string | null;
  razon: string | null;
  usuarioResolucion: string | null;
  fechaResolucion: unknown;
}

export interface DetalleSesionComite {
  sesion: SesionComite;
  tipoNombre: string;
  estadoNombre: string;
  pendientes: number;
  resueltas: number;
  montoTotal: number | null;
  solicitudes: SolicitudDeSesion[] | null;
}

export interface ItemResolucion {
  idSolicitud: number;
  resolucion: number;
  razon: string | null;
}

export interface ResolverSesionComite {
  usuario: string;
  idEmpresa: number | null;
  /** yyyy-MM-dd; solo cuenta si la aprobación completa y nace el préstamo. */
  fechaContable: string;
  items: ItemResolucion[];
}

export interface ResultadoResolucion {
  idSolicitud: number;
  ok: boolean;
  mensaje: string | null;
  resolucion?: number | null;
  resolucionNombre?: string | null;
  /** false = la solicitud pasó al siguiente nivel (la decisión del comité quedó registrada igual). */
  aprobacionCompleta?: boolean | null;
  idPrestamo?: number | null;
}

/** Sesión en la que se vio una solicitud (GET /sscm/porSolicitud/{id} y `sesionesComite` del agregado del comité). */
export interface SesionDeSolicitud {
  idSesion: number;
  numero: string;
  fecha: unknown;
  tema: string | null;
  tipoNombre: string | null;
  estadoSesion: number | null;
  resolucion: number | null;
  resolucionNombre: string | null;
  razon: string | null;
  usuarioResolucion: string | null;
  fechaResolucion: unknown;
}
