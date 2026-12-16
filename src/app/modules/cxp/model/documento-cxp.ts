// Documento único por clave de acceso SRI — endpoint: /dcxp

import { Empresa } from "../../../shared/model/empresa";
import { Periodo } from "../../cnt/model/periodo";

/**
 * `com.saa.rubros.AccionNovedad` (rubro 177), documentado en
 * `ProcesoCargaDocumentosService:144-147` (saaBE). El endpoint `resolverNovedad`
 * (`ProcesoCargaDocumentosRest:344-345`) hace `Integer.valueOf(params.get("accion"))` — un
 * `Integer`, no el texto "MANTENER"/"REEMPLAZAR" que mandaba el frontend hasta este ítem
 * (`Error al resolver novedad: For input string: "MANTENER"`, sin funcionar desde 20/07).
 */
export enum AccionNovedad {
  MANTENER = 1,
  REEMPLAZAR = 2,
}

// Tabla PGS.DCXP — UN solo registro por documento (por claveAcceso)
export interface DocumentoCxp {
  id: number;
  empresa: Empresa;
  periodoContable: Periodo;          // FK a periodo contable
  claveAcceso: string;               // UNIQUE — clave SRI del documento
  rucEmisor: string;
  razonSocialEmisor: string;
  tipoComprobante: string;           // Factura / Nota de Crédito / etc.
  serieComprobante: string;          // Ej: 001-001-000000123
  fechaAutorizacion: string;         // ISO LocalDateTime
  fechaEmision: string;              // YYYY-MM-DD
  valorSinImpuestos: number;
  iva: number;
  importeTotal: number;
  // Estado: 1=LEIDO 2=XML_CARGADO 3=REGISTRADO_BD 4=ERROR 5=NOVEDAD 6=REVERTIDO 7=ANULADO 8=NO_ACEPTADO
  estadoDocumento: number;
  pathXml: string;
  idDocumentoBD: number;
  tipoTablaDestino: string;          // FACTURA_COMPRA / NOTA_CREDITO_COMPRA / etc.
  novedad: string;                   // Descripción de diferencias detectadas
  observacion?: string;              // DCXPOBSR — la escribe el SISTEMA (motivos de anulación, productos
                                      // pendientes...); cambia sola. Nunca mandar aquí lo que tipea el usuario.
  observacionAdicional?: string | null; // DCXPOBAD — la del USUARIO, capturada al registrar (docs/cxp/
                                      // API-OBSERVACION-ADICIONAL-REGISTRO-CXP.md). Se agrega al asiento.
  // Estado novedad: 1=PENDIENTE 2=REEMPLAZADO 3=MANTENIDO
  estadoNovedad: number;
  fechaRegistroBD: string;
  usuarioRegistroBD: number;
  fechaCargaXml: string;
  usuarioCargaXml: number;
  fechaReversion: string;
  usuarioReversion: number;
  /** Marcado como factura de reembolso de gastos: 0=No 1=Sí */
  esReembolso?: number;
  /** DCXPESSG: 1 = documento de seguros (p. ej. marcado por Crédito antes de registrarse). */
  esSeguro?: number | null;
  // ─── Lote #21: «No aceptada» (estadoDocumento = 8). Las fechas llegan como arreglo de Jackson ───
  /** Estado al que vuelve el documento si se revierte el «no aceptado». */
  estadoAnteriorNoAceptado?: number | null;
  motivoNoAceptado?: string | null;
  fechaNoAceptado?: any;
  usuarioNoAceptado?: number | null;
  fechaReversionNoAceptado?: any;
  usuarioReversionNoAceptado?: number | null;
  // ─── Carga automática desde el SRI (§5.1 del PLAN-CARGA-AUTOMATICA-SRI) ───
  /** DCXPORXM — 1=Manual 2=SRI. Null en los históricos */
  origenXml?: number;
  /** DCXPRSRI — DESCARGADO · FUERA_VENTANA · NO_ENCONTRADO · NO_AUTORIZADO · ERROR_CONEXION */
  resultadoSri?: string;
  /** DCXPMSRI — mensaje devuelto por el SRI o el motivo calculado */
  mensajeSri?: string;
  /** DCXPFDSC — fecha del último intento de descarga (ISO LocalDateTime) */
  fechaDescargaSri?: string;
}

/** Respuesta de POST /carga-documentos/anularDocumento/{id}. */
export interface RespuestaAnularDocumento {
  exito: boolean;
  idDocumentoCxp: number;
  estadoDocumento: number;
  /** true: ya estaba anulado y sin comprobante vivo. */
  sinCambios: boolean;
  /** No viene si detrás no había un comprobante vivo. */
  comprobanteAnulado?: { tipo: string; id: number; numero: string };
  /** Solo viene cuando hubo cascada. */
  movimientosReversados?: number;
  mensaje: string;
}

/** Item de GET /carga-documentos/anuladosConComprobanteVivo: DCXP en 7 cuyo comprobante sigue vivo. */
export interface AnuladoConComprobanteVivo {
  idDocumentoCxp: number;
  idEmpresa: number;
  serieComprobante: string;
  tipoTablaDestino: string;
  idComprobante: number;
  numero: string | null;
  observacion: string | null;
}

/** Respuesta de POST /dcxp/noAceptar (lote #21). */
export interface RespuestaNoAceptar {
  exito: boolean;
  marcados: number[];
  omitidos: { idDocumentoCxp: number; motivo: string }[];
  mensaje: string;
}

/** Respuesta de POST /dcxp/revertirNoAceptado/{id} (lote #21). */
export interface RespuestaRevertirNoAceptado {
  exito: boolean;
  idDocumentoCxp: number;
  /** Estado al que vuelve el documento. */
  estadoDocumento: number;
  mensaje: string;
}
