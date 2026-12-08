/**
 * Contrato de `GET .../consultaDocumentos` (CXP y CXC) y su agrupación para pantalla. Todo lo que depende de los nombres del
 * backend está en este archivo. La fila refleja el DTO `FilaDocumentoTercero` de saaBE.
 */

/** 1 = documento; 2 = anexo (nota de crédito/débito sin aplicar: informativa, no suma al saldo). */
export const SECCION_ANEXO = 2;

export interface FilaDocumentoTercero {
  seccion: number;
  idTercero: number | null;
  identificacion: string | null;
  tercero: string | null;
  claveDocumento: string;
  tipo: string | null;
  numero: string | null;
  /** Fechas ya vienen como texto dd/MM/yyyy. */
  fecha: string | null;
  asientoEmision: string | null;
  /** Los montos del documento vienen solo en la primera fila (null en las demás). */
  primera: boolean;
  marca: string | null;
  total: number | null;
  iva: number | null;
  retRenta: number | null;
  retIva: number | null;
  notaCredito: number | null;
  notaDebito: number | null;
  anticipo: number | null;
  pagado: number | null;
  saldo: number | null;
  movTipo: string | null;
  movFecha: string | null;
  movValor: number | null;
  movForma: string | null;
  movReferencia: string | null;
  movAsiento: string | null;
  sinAplicar: number | null;
  /** 1 = el estado guardado del documento no cuadra con su saldo. */
  descuadre: number | null;
}

export interface RespuestaConsultaDocumentos {
  filas: FilaDocumentoTercero[];
  /** Nunca vienen null. Los de documento no incluyen el anexo; `sinAplicar` es el pendiente del anexo. */
  totales: TotalesConsulta;
  /** Cuenta solo la sección 1: puede ser 0 si hay solo anexo. */
  documentos: number;
  /** yyyy-MM-dd; sin corte pedido, `corte` es hoy. */
  corte: string;
  desde: string;
  hasta: string;
}

export const COLUMNAS_MONTO = ['total', 'iva', 'retRenta', 'retIva', 'notaCredito', 'notaDebito', 'anticipo', 'pagado', 'saldo'] as const;
export type TotalesConsulta = Record<(typeof COLUMNAS_MONTO)[number] | 'sinAplicar', number>;

/** Movimiento informativo: no resta del saldo. */
export const MOV_EN_TRAMITE = 'En trámite';

export interface DocumentoConsulta {
  clave: string;
  anexo: boolean;
  cabecera: FilaDocumentoTercero;
  movimientos: FilaDocumentoTercero[];
  tercero: TerceroConsulta;
}

export interface TerceroConsulta {
  clave: string;
  identificacion: string;
  nombre: string;
  /** Suma del saldo de sus documentos (sin el anexo), aunque queden repartidos en varias páginas. */
  saldo: number;
}

export interface ConsultaAgrupada {
  /** En el orden del servidor: por tercero, documentos y después anexo. */
  documentos: DocumentoConsulta[];
  cantidadTerceros: number;
  cantidadDescuadres: number;
}

const redondear = (v: number) => Math.round(v * 100) / 100;

export function agruparConsulta(filas: FilaDocumentoTercero[]): ConsultaAgrupada {
  const terceros = new Map<string, TerceroConsulta>();
  const documentos = new Map<string, DocumentoConsulta>();
  let cantidadDescuadres = 0;

  for (const f of filas) {
    const claveTercero = String(f.idTercero ?? f.identificacion ?? f.tercero ?? '');
    let tercero = terceros.get(claveTercero);
    if (!tercero) {
      tercero = { clave: claveTercero, identificacion: f.identificacion ?? '', nombre: f.tercero ?? '', saldo: 0 };
      terceros.set(claveTercero, tercero);
    }
    const anexo = f.seccion === SECCION_ANEXO;
    const clave = `${claveTercero}|${f.seccion}|${f.claveDocumento}`;
    let documento = documentos.get(clave);
    if (!documento) {
      documento = { clave, anexo, cabecera: f, movimientos: [], tercero };
      documentos.set(clave, documento);
    }
    if (f.primera) {
      documento.cabecera = f;
      if (!anexo) {
        tercero.saldo = redondear(tercero.saldo + (f.saldo ?? 0));
        if (f.descuadre) cantidadDescuadres++;
      }
    }
    if (!anexo && f.movTipo) documento.movimientos.push(f);
  }

  return {
    documentos: [...documentos.values()],
    cantidadTerceros: terceros.size,
    cantidadDescuadres,
  };
}
