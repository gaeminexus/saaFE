/**
 * Una observación de la validación previa de las G40–G51 (`GET /ejrc/validar/{codigo}`).
 * Contrato L-3 (docs/rpr/L3-VALIDACION-G-BLOQUEA.md §3): una lista vacía es «sin observaciones».
 */
export interface ObservacionValidacionG {
  estructura: string;
  nivel: 'ERROR' | 'ADVERTENCIA';
  regla: string;
  cantidad: number;
  ejemplos: string | null;
}
