import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, of, throwError } from 'rxjs';
import { AccionNovedad, AnuladoConComprobanteVivo, DocumentoCxp, RespuestaAnularDocumento } from '../model/documento-cxp';
import { DetalleCargaTxt } from '../model/detalle-carga-txt';
import { CuadraturaReembolso } from '../model/reembolso-factura-compra';
import { ProgresoLote } from '../model/progreso-lote';
import { ClasificarProductosLotePayload, ProductosSinClasificarLote, ResultadoClasificacion } from '../model/productos-sin-clasificar';
import { PlanCuenta } from '../../cnt/model/plan-cuenta';
import { Empresa } from '../../../shared/model/empresa';
import { environment } from '../../../../environments/environment';
import { idUsuarioSesionObligatorio } from '../../../shared/services/usuario-sesion';

const PROCESS_URL = `${environment.apiUrl}/carga-documentos`;

export interface ResumenCarga {
  cabecera: any;
  lineas: DetalleCargaTxt[];
}

/**
 * Respuesta de GET /carga-documentos/xml/{idDocumentoCxp} (docs/cxp/API-DESCARGA-XML-Y-DESGLOSE-IVA.md
 * §2). Base64 y no un flujo binario, mismo motivo que el archivo del banco: el frontend decodifica
 * y arma la descarga. 404 con `{mensaje}` si el documento no existe, no tiene XML (nota de venta
 * manual) o la ruta está grabada pero el archivo no está en disco — nunca un archivo vacío.
 */
export interface DescargaXmlResponse {
  nombreArchivo: string;
  contenidoBase64: string;
  mimeType: string;
  tamanoBytes: number;
}

/**
 * Lo que devuelve /gruposProducto: la entidad completa, con el identificador en `codigo`
 * (NO `id`) — verificado contra el endpoint real. Ojo al consumirla:
 *  · trae los grupos de TODAS las empresas y sin filtrar estado → filtrar por
 *    empresa.codigo y estado === 1;
 *  · rubroTipoGrupoH === 3 es el grupo POR CLASIFICAR, del que hay que sacar los productos;
 *  · planCuenta puede venir null, y ese grupo no destraba nada: solo cambia el bloqueante
 *    PRODUCTOS_SIN_CLASIFICAR por GRUPOS_SIN_CUENTA_CONTABLE.
 */
export interface GrupoProducto {
  codigo: number;
  nombre: string;
  rubroTipoGrupoH: number;
  planCuenta: PlanCuenta | null;
  estado: number;
  empresa: Empresa;
}

export interface ProductoNuevo {
  nombre: string;
  codigo: string;
  codigoAux: string;
  precioUnitario: number;
  idGrupo?: number;
}

@Injectable({ providedIn: 'root' })
export class CargaDocumentosService {

  private httpOptions = { headers: new HttpHeaders({ 'Content-Type': 'application/json' }) };

  constructor(private http: HttpClient) {}

  /** FASE 1 — Lee el TXT y crea/actualiza registros en DCXP */
  cargarTxt(payload: {
    contenidoTxt: string;
    nombreArchivo: string;
    idEmpresa: number;
    idUsuario: number;
    idPeriodo: number;
  }): Observable<any> {
    return this.http.post<any>(`${PROCESS_URL}/cargarTxt`, { ...payload, idUsuario: idUsuarioSesionObligatorio() }, this.httpOptions).pipe(catchError(this.handleError));
  }

  /** Consulta resumen de una carga (cabecera + lineas con DocumentoCxp embebido) */
  getResumen(idCargaTxt: number): Observable<ResumenCarga | null> {
    return this.http.get<ResumenCarga>(`${PROCESS_URL}/resumen/${idCargaTxt}`).pipe(catchError(this.handleError));
  }

  /** Consulta un DocumentoCxp específico */
  getDocumento(idDocumentoCxp: number): Observable<DocumentoCxp | null> {
    return this.http.get<DocumentoCxp>(`${PROCESS_URL}/documento/${idDocumentoCxp}`).pipe(catchError(this.handleError));
  }

  /** Consulta novedades pendientes de una empresa — retorna DocumentoCxp[] con estadoDocumento=5 */
  getNovedades(idEmpresa: number): Observable<DocumentoCxp[] | null> {
    return this.http.get<DocumentoCxp[]>(`${PROCESS_URL}/novedades/${idEmpresa}`).pipe(catchError(this.handleError));
  }

  /**
   * Descarga el XML de un documento. Solo lectura: no re-descarga del SRI, no regenera nada.
   * `idDocumentoCxp` es el id de `DocumentoCxp` (PGS.DCXP), no el id del documento destino
   * (FacturaCompra/NotaCreditoCompra/etc.).
   */
  descargarXml(idDocumentoCxp: number): Observable<DescargaXmlResponse | null> {
    return this.http.get<DescargaXmlResponse>(`${PROCESS_URL}/xml/${idDocumentoCxp}`).pipe(catchError(this.handleError));
  }

  /** Consulta grupos de productos disponibles */
  getGruposProducto(): Observable<GrupoProducto[] | null> {
    return this.http.get<GrupoProducto[]>(`${PROCESS_URL}/gruposProducto`).pipe(catchError(this.handleError));
  }

  /** FASE 2 — Sube el XML de un documento (idDocumentoCxp = ID de DCXP) */
  cargarXml(idDocumentoCxp: number, payload: {
    contenidoXml: string;
    idUsuario: number;
    esReembolso?: number;
  }): Observable<DocumentoCxp | null> {
    return this.http.post<DocumentoCxp>(`${PROCESS_URL}/cargarXml/${idDocumentoCxp}`, { ...payload, idUsuario: idUsuarioSesionObligatorio() }, this.httpOptions).pipe(catchError(this.handleError));
  }

  /**
   * FASE 3 — Registra el documento en las tablas CXP.
   * `esIntermediario`/`idProductoIntermediario`: docs/logica-negocio/cxp/DISENO-FACTURA-INTERMEDIARIO.md
   * en saaBE. `esIntermediario` opcional — si no viene, el backend lo trata como `false` (mismo
   * criterio que `agruparEnUnCheque` en tsr/aprobación de pagos); `idProductoIntermediario`
   * obligatorio solo cuando `esIntermediario` va en `true`, el backend responde 422 si falta.
   */
  registrarBD(idDocumentoCxp: number, payload: {
    idEmpresa: number;
    idUsuario: number;
    esIntermediario?: boolean;
    idProductoIntermediario?: number;
    /** Factura de seguros (póliza): queda bloqueada para pago hasta que Crédito la libere. */
    esSeguro?: boolean;
    observacionAdicional?: string;
    /** N-8 (b2): centro de costo del documento (activo, de movimiento). Va en el cuerpo como `idCentroCosto`. */
    idCentroCosto?: number;
    /** Sustento tributario (ATS Tabla 5, 2 dígitos). Opcional; el BE lo exige si el centro tiene códigos configurados. */
    codigoSustento?: string;
    /** Solo retención recibida (RETENCION_COMPRA_V2): se contabiliza sin factura, el retenido va a rendimientos financieros. Con otro comprobante el BE da error y no graba. */
    sinFactura?: boolean;
  }): Observable<any> {
    return this.http.post<any>(`${PROCESS_URL}/registrarBD/${idDocumentoCxp}`, { ...payload, idUsuario: idUsuarioSesionObligatorio() }, this.httpOptions).pipe(catchError(this.handleError));
  }

  /**
   * Anula solo el asiento contable de un documento REGISTRADO_BD(3) — la factura queda intacta.
   * docs/cxp/API-ANULAR-RECONTABILIZAR-DOCUMENTO-CXP.md. 409 si no está en ese estado o si hay
   * pagos programados vigentes; el cuerpo del error es `{error}`, mostrarlo tal cual.
   */
  anularContabilidad(idDocumentoCxp: number, payload: { motivo: string; idUsuario: number }): Observable<any> {
    return this.http.post<any>(`${PROCESS_URL}/anularContabilidad/${idDocumentoCxp}`, { ...payload, idUsuario: idUsuarioSesionObligatorio() }, this.httpOptions)
      .pipe(catchError(this.handleError));
  }

  /**
   * Anula el documento de la bandeja cuando el emisor lo anuló ante el SRI, y en la misma transacción
   * el comprobante vivo que tenga detrás (factura, liquidación, NC o ND). Definitivo. Es también el
   * «Completar anulación» de un documento ya anulado cuyo comprobante siguió vivo.
   *
   * El 409 trae `{error}` y no cambia nada; si el texto contiene «anularEnCascada=true» se puede
   * reintentar con la cascada. Usa handleErrorConEstado porque la pantalla necesita ver el 409.
   */
  anularDocumento(idDocumentoCxp: number, payload: { motivo: string; idUsuario: number; anularEnCascada: boolean }): Observable<RespuestaAnularDocumento | null> {
    return this.http.post<RespuestaAnularDocumento>(`${PROCESS_URL}/anularDocumento/${idDocumentoCxp}`, { ...payload, idUsuario: idUsuarioSesionObligatorio() }, this.httpOptions)
      .pipe(catchError(this.handleErrorConEstado));
  }

  /** Documentos en ANULADO(7) cuyo comprobante sigue vivo. Trae los de todas las empresas. */
  anuladosConComprobanteVivo(): Observable<AnuladoConComprobanteVivo[] | null> {
    return this.http.get<AnuladoConComprobanteVivo[]>(`${PROCESS_URL}/anuladosConComprobanteVivo`)
      .pipe(catchError(this.handleErrorConEstado));
  }

  /**
   * Regenera el asiento de un documento XML_CARGADO(2) que viene de `anularContabilidad`. 409 si
   * no está en ese estado, si no es FACTURA_COMPRA, o si el asiento no se puede generar — en ese
   * caso el documento NO vuelve solo a REGISTRADO_BD, queda en XML_CARGADO para reintentar.
   */
  recontabilizar(idDocumentoCxp: number, payload: { idUsuario: number }): Observable<any> {
    return this.http.post<any>(`${PROCESS_URL}/recontabilizar/${idDocumentoCxp}`, { ...payload, idUsuario: idUsuarioSesionObligatorio() }, this.httpOptions)
      .pipe(catchError(this.handleError));
  }

  /**
   * Cambia la marca (normal, intermediario o seguros) de una factura con la contabilidad anulada y la recontabiliza. Mismo estado exigido que
   * `recontabilizar`; el error del backend se muestra tal cual.
   */
  recontabilizarComo(idDocumentoCxp: number, payload: { esIntermediario: boolean; idProductoIntermediario: number | null; esSeguro: boolean }): Observable<any> {
    return this.http.post<any>(`${PROCESS_URL}/recontabilizarComo/${idDocumentoCxp}`, { ...payload, idUsuario: idUsuarioSesionObligatorio() }, this.httpOptions)
      .pipe(catchError(this.handleError));
  }

  /** FASE 3b — Crea productos faltantes y registra en BD */
  crearProductosYRegistrar(idDocumentoCxp: number, payload: {
    idEmpresa: number;
    idUsuario: number;
    productosConGrupo: ProductoNuevo[];
    /** N-8 (b2): el mismo centro de costo que se eligió al registrar (si se eligió). */
    idCentroCosto?: number;
    /** El mismo sustento que se eligió al registrar (si se eligió). */
    codigoSustento?: string;
  }): Observable<any> {
    return this.http.post<any>(`${PROCESS_URL}/crearProductosYRegistrar/${idDocumentoCxp}`, { ...payload, idUsuario: idUsuarioSesionObligatorio() }, this.httpOptions).pipe(catchError(this.handleError));
  }

  /**
   * FASE 4 — Resuelve una novedad (MANTENER o REEMPLAZAR). `accion` va como `AccionNovedad`
   * (rubro 177, `Integer`) — el backend lo lee con `Integer.valueOf`, no acepta texto.
   */
  resolverNovedad(idDocumentoCxp: number, payload: {
    accion: AccionNovedad;
    contenidoXml?: string;
    idUsuario: number;
    esReembolso?: number;
  }): Observable<any> {
    return this.http.post<any>(`${PROCESS_URL}/resolverNovedad/${idDocumentoCxp}`, { ...payload, idUsuario: idUsuarioSesionObligatorio() }, this.httpOptions).pipe(catchError(this.handleError));
  }

  /** FASE 5 — Revierte un documento ya registrado en BD */
  revertir(idDocumentoCxp: number, idUsuario: number): Observable<any> {
    return this.http.post<any>(`${PROCESS_URL}/revertir/${idDocumentoCxp}`, { idUsuario: idUsuarioSesionObligatorio() }, this.httpOptions).pipe(catchError(this.handleError));
  }

  // ─── LOTES POR CARGA TXT (§6.1, §6.2, §6.3) ─────────────
  // Los tres usan handleErrorConEstado: la pantalla necesita el 409 (ya hay un lote corriendo)
  // para engancharse al lote existente en vez de tratarlo como un error cualquiera.

  /**
   * §6.1 — Descarga desde el SRI los XML de la carga. Asíncrono.
   * 202: {idCargaTxt, total, aProcesar, yaConXml, mensaje} · 409: {error}
   */
  descargarXmlLote(idCargaTxt: number, payload: { idEmpresa: number; idUsuario: number }): Observable<any> {
    return this.http.post<any>(`${PROCESS_URL}/descargarXmlLote/${idCargaTxt}`, { ...payload, idUsuario: idUsuarioSesionObligatorio() }, this.httpOptions)
      .pipe(catchError(this.handleErrorConEstado));
  }

  /**
   * §6.2 — Registra y contabiliza toda la carga. Asíncrono.
   * 202: {idCargaTxt, aProcesar, sinXml, yaRegistrados, mensaje} · 409: {error}
   */
  registrarLote(idCargaTxt: number, payload: { idEmpresa: number; idUsuario: number; idCentroCosto?: number }): Observable<any> {
    return this.http.post<any>(`${PROCESS_URL}/registrarLote/${idCargaTxt}`, { ...payload, idUsuario: idUsuarioSesionObligatorio() }, this.httpOptions)
      .pipe(catchError(this.handleErrorConEstado));
  }

  /** §6.3 — Progreso en vivo de la carga; sirve a los dos lotes. Se consulta cada 2 s mientras enCurso. */
  progresoLote(idCargaTxt: number): Observable<ProgresoLote | null> {
    return this.http.get<ProgresoLote>(`${PROCESS_URL}/progresoLote/${idCargaTxt}`)
      .pipe(catchError(this.handleErrorConEstado));
  }

  /** §6.5 — Productos de la carga que siguen en POR CLASIFICAR, con los documentos que los usan. */
  productosSinClasificarLote(idCargaTxt: number): Observable<ProductosSinClasificarLote | null> {
    return this.http.get<ProductosSinClasificarLote>(`${PROCESS_URL}/productosSinClasificarLote/${idCargaTxt}`)
      .pipe(catchError(this.handleErrorConEstado));
  }

  /** §6.4 — Asigna grupo a varios productos en un solo viaje. 200: {actualizados, noEncontrados} */
  clasificarProductosLote(payload: ClasificarProductosLotePayload): Observable<ResultadoClasificacion | null> {
    return this.http.post<ResultadoClasificacion>(`${PROCESS_URL}/clasificarProductosLote`, payload, this.httpOptions)
      .pipe(catchError(this.handleErrorConEstado));
  }

  // ─── REEMBOLSO DE GASTOS ────────────────────────────────

  /**
   * Marca/desmarca un documento como factura de reembolso de gastos.
   * Usa handleErrorConEstado porque la pantalla necesita distinguir el 422 (regla de negocio:
   * pagos aplicados / sustentos activos) de un error genérico para mostrar su texto tal cual.
   */
  marcarReembolso(idDocumentoCxp: number, esReembolso: boolean, idUsuario: number): Observable<any> {
    return this.http.post(`${PROCESS_URL}/marcarReembolso/${idDocumentoCxp}`,
      { esReembolso: esReembolso ? 1 : 0, idUsuario: idUsuarioSesionObligatorio() }, this.httpOptions)
      .pipe(catchError(this.handleErrorConEstado));
  }

  /** Contabiliza una factura de reembolso pendiente (requiere sustentos clasificados y cuadratura). */
  contabilizarReembolso(idFacturaCompra: number, idEmpresa: number, idUsuario: number): Observable<any> {
    return this.http.post(`${PROCESS_URL}/contabilizarReembolso/${idFacturaCompra}`,
      { idEmpresa, idUsuario: idUsuarioSesionObligatorio() }, this.httpOptions)
      .pipe(catchError(this.handleError));
  }

  /** Recalcula y persiste en la cabecera los totales de los sustentos; devuelve la cuadratura. */
  recalcularTotalesReembolso(idFacturaCompra: number): Observable<CuadraturaReembolso | null> {
    return this.http.post<CuadraturaReembolso>(
      `${PROCESS_URL}/recalcularTotalesReembolso/${idFacturaCompra}`, {}, this.httpOptions)
      .pipe(catchError(this.handleError));
  }

  /** Crea un producto en el grupo POR CLASIFICAR para asignar a un sustento. */
  crearProductoPorClasificar(nombre: string, codigo: string | null, idEmpresa: number): Observable<any> {
    return this.http.post(`${PROCESS_URL}/crearProductoPorClasificar`,
      { nombre, codigo, idEmpresa }, this.httpOptions)
      .pipe(catchError(this.handleError));
  }

  private handleError(error: HttpErrorResponse): Observable<null> {
    if (+error.status === 200) { return of(null); }
    return throwError(() => error.error);
  }

  /**
   * Igual que handleError pero agrega httpStatus al cuerpo lanzado, sin quitarle ninguna clave:
   * los llamadores que solo leen mensaje/message/error siguen funcionando igual.
   */
  private handleErrorConEstado(error: HttpErrorResponse): Observable<null> {
    if (+error.status === 200) { return of(null); }
    const cuerpo = error.error;
    if (cuerpo && typeof cuerpo === 'object') {
      return throwError(() => ({ ...cuerpo, httpStatus: error.status }));
    }
    return throwError(() => ({ mensaje: cuerpo || error.message, httpStatus: error.status }));
  }
}
