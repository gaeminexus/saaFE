/** Sesión de comité y acta (contrato API-SESION-COMITE, /rest/sscm). No hay votos ni miembros. */

export const ESTADO_SESION_ABIERTA = 1;
export const ESTADO_SESION_CERRADA = 2;
export const TIPO_SESION_ORDINARIA = 1;
export const TIPO_SESION_EXTRAORDINARIA = 2;

export const RESOLUCION_APROBADO = 1;
export const RESOLUCION_NEGADO = 2;
export const RESOLUCION_CON_CONDICIONES = 3;

/** Asistente de la sesión (solo para las firmas del acta). En el PUT va la lista completa; `codigo` y `orden` los asigna el servidor. */
export interface AsistenteSesion {
  codigo?: number | null;
  orden?: number | null;
  nombre: string;
  cargo?: string | null;
  correo?: string | null;
}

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
  /** Texto libre, hasta 4000; el PUT lo deja vacío si no se manda: mandarlo siempre. */
  compromisos?: string | null;
  /** Solo de entrada (PUT/POST): lista completa que reemplaza a la anterior. En la lectura viaja null; la lista está en `DetalleSesionComite.asistentes`. */
  asistentes?: AsistenteSesion[] | null;
}

export interface SolicitudDeSesion {
  /** PROVISIONAL: se muestra «—» mientras el BE no lo mande en esta respuesta. */
  usuarioRegistro?: string | null;
  nombreUsuarioRegistro?: string | null;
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
  /** Ajuste 442: topes de la condición (resolución 3); opcionales. */
  montoMaximo?: number | null;
  cuotaMaxima?: number | null;
  montoOriginal?: number | null;
  cuotaOriginal?: number | null;
  /** 1 confirmada, 2 no aceptada, nulo = abierta (solo con resolución 3). */
  confirmacion?: number | null;
  confirmacionNombre?: string | null;
  condicionAbierta?: boolean | null;
}

export interface DetalleSesionComite {
  sesion: SesionComite;
  tipoNombre: string;
  estadoNombre: string;
  pendientes: number;
  resueltas: number;
  montoTotal: number | null;
  solicitudes: SolicitudDeSesion[] | null;
  asistentes?: AsistenteSesion[] | null;
}

export interface ItemResolucion {
  idSolicitud: number;
  resolucion: number;
  razon: string | null;
  /** Solo con resolución 3; opcionales, mayores que cero. */
  montoMaximo?: number | null;
  cuotaMaxima?: number | null;
}

/** POST /sscm/{id}/confirmar/{idSolicitud}: aprueba la solicitud con condición abierta, con el acta de la sesión original. */
export interface ConfirmarCondicion {
  usuario: string;
  observacion: string | null;
  idEmpresa: number | null;
  /** yyyy-MM-dd; solo cuenta si la aprobación completa y nace el préstamo. */
  fechaContable: string;
}

/** POST /sscm/{id}/noAceptada/{idSolicitud}: el cliente no acepta la condición. */
export interface NoAceptadaCondicion {
  usuario: string;
  accion: 'NEGAR' | 'DESISTIR';
  razon: string;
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
  /** true = la solicitud quedó DEVUELTA con una condición por cumplir. */
  condicionAbierta?: boolean | null;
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
  montoMaximo?: number | null;
  cuotaMaxima?: number | null;
  confirmacion?: number | null;
  confirmacionNombre?: string | null;
  condicionAbierta?: boolean | null;
}
