/** Avance en vivo de «Procesar archivo» de una carga Petro: `GET /rest/asgn/avanceAplicacionPetro/{idCarga}`. */
export type EstadoAvanceProceso = 'EN_CURSO' | 'TERMINADO' | 'ERROR' | 'SIN_PROCESO';
export type EstadoPasoAvance = 'PENDIENTE' | 'EN_CURSO' | 'HECHO' | 'ERROR';

export interface PasoAvanceAplicacion {
  codigo: string;
  nombre: string;
  estado: EstadoPasoAvance;
  total?: number | null;
  procesados?: number | null;
  segundos?: number | null;
}

export interface AvanceAplicacionPetro {
  idCarga: number;
  estado: EstadoAvanceProceso;
  /** LocalDateTime de Jackson: puede venir como arreglo; convertir con FuncionesDatosService. */
  inicio?: unknown;
  fin?: unknown;
  segundos?: number | null;
  usuario?: string | null;
  pasoActual?: string | null;
  pasos?: PasoAvanceAplicacion[] | null;
  totalParticipes?: number | null;
  participesProcesados?: number | null;
  ultimoParticipe?: string | null;
  pagosCreados?: number | null;
  aportesCreados?: number | null;
  novedades?: number | null;
  mensaje?: string | null;
}
