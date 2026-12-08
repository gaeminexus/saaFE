import { CuentaBancaria } from './cuenta-bancaria';

/**
 * Fila del resumen por cuenta bancaria de la pantalla de Conciliación
 * Contable: para un período dado, ¿esta cuenta ya está verificada, tiene
 * diferencias, o todavía no se ha tocado? idConciliacionContable/estadoRevision
 * vienen null cuando esa cuenta/período nunca se ha abierto todavía.
 *
 * extractoCargado distingue "0 pendientes porque nunca se cargó el extracto"
 * de "0 pendientes porque ya se concilió todo" - antes de este campo ambos
 * casos se veían igual en la pantalla (badge "Sin movimientos").
 */
export interface ResumenConciliacionCuenta {
  cuentaBancaria: CuentaBancaria;
  idConciliacionContable: number | null;
  estadoRevision: number | null;
  totalPendientesExtracto: number;
  totalPendientesAsiento: number;
  usuarioVerifica: string | null;
  fechaVerificacion: string | null;
  extractoCargado: boolean;
  /**
   * Código del extracto activo de esa cuenta registrado en ESE período, o null. A diferencia de
   * `extractoCargado` (cobertura de fechas, sin mirar el período), es el mismo criterio que usa
   * `/exbc/recargar`. Opcional: el backend viejo no lo manda.
   */
  idExtractoPeriodo?: number | null;
  /** Grupos de ajuste (solo contabilidad) activos en el período. Viejo BE: no viene. */
  totalGruposAjuste?: number | null;
  /** Líneas de asiento conciliadas por ajuste. */
  totalLineasAjuste?: number | null;
  /** Avisos informativos sobre los ajustes. No bloquean nada. */
  avisosAjuste?: string[] | null;
}
