/**
 * Documentos que se imprimen con la solicitud y el préstamo, por monto (`CRD.DOIM`, REST `/doim`).
 * Contrato: docs/logica-negocio/crd/API-DOCUMENTOS-IMPRESOS-POR-MONTO.md (saaBE).
 */

/** Dónde sale el documento: S = solicitud, P = préstamo, A = ambas. */
export type AplicaDocumento = 'S' | 'P' | 'A';

/** Una fila de `CRD.DOIM` tal como la maneja la pantalla de parametrización (`GET /doim/getAll`, `POST/PUT /doim`). */
export interface DocumentoImpreso {
  codigo?: number | null;
  /** Hoy siempre `crd`; el BE lo guarda en minúsculas. */
  modulo: string;
  nombreReporte: string;
  etiqueta: string;
  aplica: AplicaDocumento;
  /** Orden en el lote, de menor a mayor. */
  orden: number;
  /** Sale si el monto es igual o mayor. `null` = siempre. */
  montoDesde: number | null;
  /** 1 = la aprobación final exige el firmado cargado (con 1, `idTipoAdjunto` es obligatorio). */
  exigeFirmado: number | null;
  /** `CRD.TPDJ.TPDJCDGO` del firmado. */
  idTipoAdjunto: number | null;
  /** 1 = el reporte recibe `P_USUARIO` (pie «Impreso por»). */
  llevaUsuario: number | null;
  /** 1 activo, 0 inactivo. */
  estado: number | null;
}

/** Un documento de `GET /doim/aplicables/...`: ya trae el parámetro del id armado. */
export interface DocumentoAplicable {
  codigo: number;
  modulo: string;
  nombreReporte: string;
  etiqueta: string;
  orden: number;
  montoDesde: number | null;
  exigeFirmado: boolean;
  idTipoAdjunto: number | null;
  llevaUsuario: boolean;
  /** `P_PRSTCDGO` (préstamo) o `P_SLPRCDGO` (solicitud): solo uno. */
  parametros: Record<string, number>;
  /** `true`/`false` solo si `exigeFirmado`; `null` si no. */
  firmadoCargado: boolean | null;
}

/** Respuesta de `GET /doim/aplicables/solicitud/{id}` y `/prestamo/{id}`. No depende del estado del documento. */
export interface DocumentosAplicables {
  contexto: 'SOLICITUD' | 'PRESTAMO';
  id: number;
  monto: number;
  /** La propiedad `saa.crd.licitudFondosAntesDeAprobar` está encendida: si es false, `faltaFirmado` es solo informativo. */
  exigenciaActiva: boolean;
  /** Algún documento aplicable exige firmado y no está cargado. */
  faltaFirmado: boolean;
  documentos: DocumentoAplicable[];
}
