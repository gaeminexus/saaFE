import { mensajeDeError } from './mensaje-error.util';

/**
 * Mensaje de error del guardado de la ficha del partícipe (contrato L-4 §4).
 *
 * Los 400 de validación del backend empiezan con un código en mayúsculas
 * (`DATOS_OBLIGATORIOS_PARTICIPE:`, `CEDULA_INVALIDA:`, `IDENTIFICACION_YA_REGISTRADA:`…)
 * y se muestran TAL CUAL, sin prefijo: el backend es la última palabra. Cualquier
 * otro error conserva el prefijo de la pantalla ("Error al guardar entidad: …").
 *
 * `error` es lo que lanzan los servicios (`error.error` ya extraído): puede llegar como
 * string, `{mensaje}` o `{error, text}`; `mensajeDeError` cubre las tres formas.
 */
export function mensajeErrorGuardadoFicha(error: unknown, prefijo: string): string {
  const mensaje = mensajeDeError(error);
  if (/^[A-Z][A-Z0-9_]{2,}:/.test(mensaje)) return mensaje;
  return `${prefijo}: ${mensaje}`;
}
