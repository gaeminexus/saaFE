import { AplicaDocumento, DocumentoAplicable } from '../model/documento-impreso';

/** Módulo con el que se pide el lote (`POST /rprt/generarLote`): hoy todos los documentos de `CRD.DOIM` son de `crd`. */
export const MODULO_DOCUMENTOS_IMPRESOS = 'crd';

/** Código del 409 de la aprobación final cuando falta el firmado que exige un documento de `CRD.DOIM`. */
export const CODIGO_LICITUD_SIN_FIRMA = 'LICITUD_SIN_FIRMA';

/** ¿Es el 409 `LICITUD_SIN_FIRMA`? Cuerpo `{exito, etapa, codigo, mensaje}`; se mira también `error` y el prefijo del mensaje, como en otros códigos del módulo. */
export function esLicitudSinFirma(err: any): boolean {
  return (
    err?.codigo === CODIGO_LICITUD_SIN_FIRMA ||
    err?.error === CODIGO_LICITUD_SIN_FIRMA ||
    new RegExp(`^\\s*${CODIGO_LICITUD_SIN_FIRMA}\\b`).test(String(err?.mensaje ?? ''))
  );
}

/** No se pudo pedir la lista de documentos (`/doim/aplicables`): el mensaje ya es el del BE, listo para mostrar. */
export class ErrorListaDocumentos extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorListaDocumentos';
  }
}

/** Etiqueta de «dónde sale» el documento (`CRD.DOIM.DOIMAPLC`). */
export const NOMBRES_APLICA: Record<AplicaDocumento, string> = {
  S: 'Solicitud',
  P: 'Préstamo',
  A: 'Ambas',
};

/** Orden de la grilla de parametrización: primero lo que sale en la solicitud, luego el préstamo, luego ambas. */
const PESO_APLICA: Record<string, number> = { S: 0, P: 1, A: 2 };

export function pesoAplica(aplica: string | null | undefined): number {
  return PESO_APLICA[String(aplica ?? '').toUpperCase()] ?? 9;
}

/** Parámetros del reporte: los que arma el BE (el id) y `P_USUARIO` solo si el documento lleva usuario. */
export function parametrosDeImpresion(doc: DocumentoAplicable, usuario: string): Record<string, unknown> {
  const parametros: Record<string, unknown> = { ...(doc.parametros ?? {}) };
  if (doc.llevaUsuario) parametros['P_USUARIO'] = usuario;
  return parametros;
}

/** Cuerpo de `POST /rprt/generarLote`: los documentos en el orden recibido del BE. */
export function reportesDelLote(docs: DocumentoAplicable[], usuario: string): { nombreReporte: string; parametros: Record<string, unknown> }[] {
  return docs.map((d) => ({ nombreReporte: d.nombreReporte, parametros: parametrosDeImpresion(d, usuario) }));
}

/** Nombre del PDF de un documento: la etiqueta sin tildes ni espacios, más el id (`formulario-de-licitud-de-fondos-70123.pdf`). */
export function nombreArchivoImpreso(doc: DocumentoAplicable, id: number): string {
  const base =
    String(doc.etiqueta || doc.nombreReporte || 'documento')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'documento';
  return `${base}-${id}.pdf`;
}
