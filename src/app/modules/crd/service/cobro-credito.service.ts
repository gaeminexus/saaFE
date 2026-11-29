import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';

import {
  CobroCredito,
  FilaBandejaAprobacion,
  RespuestaCobroCreditoDetalle,
  ResultadoProcesoCobro,
  ResultadoRegistroCobro,
  SolicitudAprobacionCobro,
  SolicitudEdicionCobro,
  SolicitudRegistroCobro,
} from '../model/cobros/cobro-credito';
import { ConfiguracionDestinoExcedente, TipoAporteExcedente } from '../model/cobros/destino-excedente';
import { FilaSeguimientoCobro } from '../model/cobros/seguimiento-cobro';
import { ServiciosCrd } from './ws-crd';

/**
 * Envoltorio LOCAL de este servicio — no es parte del contrato. El backend de `/cbcr` no usa el
 * sobre `{exito, etapa, mensaje, error, resultado}` de `RespuestaPago`/`RespuestaDevolucion`: en
 * éxito el cuerpo es el objeto directo (con tres formas distintas según el endpoint) y en error es
 * `{mensaje}` con HTTP 500 casi siempre. Se normaliza acá para que el resto de la pantalla no tenga
 * que ramificar por código HTTP en cada lugar donde se llama.
 */
export interface ResultadoOperacionCobro<T> {
  exito: boolean;
  resultado?: T;
  mensaje?: string;
  /**
   * `true` solo en el HTTP 400 de RESTEasy por una clave que el DTO no reconoce: el request nunca
   * llegó a ejecutarse. Es un bug de cliente, no un rechazo de negocio — distinguirlo ayuda a no
   * confundir "el usuario mandó algo inválido" con "el frontend armó mal el body".
   */
  errorCliente?: boolean;
}

/**
 * Circuito de cobros de crédito con aprobación de contabilidad (`CRD.CBCR`).
 * Contrato congelado: docs/crd/API-COBROS-APROBACION-CONTABILIDAD.md.
 */
@Injectable({ providedIn: 'root' })
export class CobroCreditoService {
  private http = inject(HttpClient);

  private httpOptions = {
    headers: new HttpHeaders({ 'Content-Type': 'application/json' }),
  };

  // ===================== Lectura =====================

  /**
   * Un cobro con su detalle. ⚠️ Envuelto — `{ cabecera: CobroCredito, detalle: [...] }` — NO es un
   * `CobroCredito` directo, a diferencia de `bandeja`/`porEntidad`/`getAll`. Ver el comentario de
   * `RespuestaCobroCreditoDetalle`.
   */
  getId(id: number): Observable<RespuestaCobroCreditoDetalle | null> {
    const url = `${ServiciosCrd.RS_CBCR}/getId/${id}`;
    return this.http.get<RespuestaCobroCreditoDetalle>(url).pipe(
      // `aportesConsumidos` llega `undefined` hasta que el backend lo publique: siempre una lista.
      map((resp) => (resp ? { ...resp, aportesConsumidos: resp.aportesConsumidos ?? [] } : resp)),
      catchError(() => of(null))
    );
  }

  /** Cobros en un estado dado. `1` = bandeja de contabilidad, `2` = aprobados (proceso de crédito), `4` = rechazados. */
  bandeja(estado: number): Observable<CobroCredito[]> {
    const url = `${ServiciosCrd.RS_CBCR}/bandeja/${estado}`;
    return this.http.get<CobroCredito[]>(url).pipe(catchError(() => of([])));
  }

  /** La bandeja combinada de contabilidad: cobros de crédito + cargas Petro pendientes. */
  bandejaAprobacion(): Observable<FilaBandejaAprobacion[]> {
    const url = `${ServiciosCrd.RS_CBCR}/bandejaAprobacion`;
    return this.http.get<FilaBandejaAprobacion[]>(url).pipe(catchError(() => of([])));
  }

  /** Historial de cobros de un partícipe. */
  porEntidad(idEntidad: number): Observable<CobroCredito[]> {
    const url = `${ServiciosCrd.RS_CBCR}/porEntidad/${idEntidad}`;
    return this.http.get<CobroCredito[]>(url).pipe(catchError(() => of([])));
  }

  /**
   * `desde`/`hasta` en `yyyy-MM-dd`, inclusive los dos (docs/crd/API-SEGUIMIENTO-COBROS.md §3).
   * `null` distingue "la consulta falló" de `[]` ("no hubo cobros en el rango") — quien llama
   * tiene que ramificar por eso en el punto de consumo, no tratar `null` como lista vacía.
   */
  seguimiento(desde: string, hasta: string): Observable<FilaSeguimientoCobro[] | null> {
    const url = `${ServiciosCrd.RS_CBCR}/seguimiento?desde=${desde}&hasta=${hasta}`;
    return this.http.get<FilaSeguimientoCobro[]>(url).pipe(catchError(() => of(null)));
  }

  /**
   * GET /cnfg/destinoExcedente. `true` solo si el backend lo habilita; `null` si la consulta falló (quien llama lo
   * trata como `false` y avisa sin bloquear).
   */
  destinoExcedenteHabilitado(): Observable<boolean | null> {
    return this.http.get<ConfiguracionDestinoExcedente>(`${ServiciosCrd.RS_CNFG}/destinoExcedente`).pipe(
      map((r) => r?.habilitado === true),
      catchError(() => of(null))
    );
  }

  /**
   * GET /cbcr/tiposAporteExcedente/{idEntidad}: tipos de aporte (11 y 9) a donde puede ir un excedente. `null` si
   * falló; `[]` si el partícipe no tiene ninguno o la propiedad está apagada.
   */
  tiposAporteExcedente(idEntidad: number): Observable<TipoAporteExcedente[] | null> {
    return this.http.get<TipoAporteExcedente[]>(`${ServiciosCrd.RS_CBCR}/tiposAporteExcedente/${idEntidad}`).pipe(
      map((r) => r ?? []),
      catchError(() => of(null))
    );
  }

  // ===================== Escritura =====================

  /** HTTP 201 con `ResultadoRegistroCobro`. */
  registrar(solicitud: SolicitudRegistroCobro): Observable<ResultadoOperacionCobro<ResultadoRegistroCobro>> {
    const url = `${ServiciosCrd.RS_CBCR}/registrar`;
    return this.http.post<ResultadoRegistroCobro>(url, solicitud, this.httpOptions).pipe(
      map((resultado) => ({ exito: true, resultado })),
      catchError((e: HttpErrorResponse) => of(this.normalizarError<ResultadoRegistroCobro>(e)))
    );
  }

  /** HTTP 200 con el `CobroCredito` completo. */
  aprobar(id: number, solicitud: SolicitudAprobacionCobro): Observable<ResultadoOperacionCobro<CobroCredito>> {
    const url = `${ServiciosCrd.RS_CBCR}/${id}/aprobar`;
    return this.http.post<CobroCredito>(url, solicitud, this.httpOptions).pipe(
      map((resultado) => ({ exito: true, resultado })),
      catchError((e: HttpErrorResponse) => of(this.normalizarError<CobroCredito>(e)))
    );
  }

  /** HTTP 200 con el `CobroCredito` completo. `motivo` obligatorio. */
  rechazar(id: number, solicitud: SolicitudAprobacionCobro): Observable<ResultadoOperacionCobro<CobroCredito>> {
    const url = `${ServiciosCrd.RS_CBCR}/${id}/rechazar`;
    return this.http.post<CobroCredito>(url, solicitud, this.httpOptions).pipe(
      map((resultado) => ({ exito: true, resultado })),
      catchError((e: HttpErrorResponse) => of(this.normalizarError<CobroCredito>(e)))
    );
  }

  /** HTTP 200 con el `CobroCredito` completo. Sobre un RECHAZADO — vuelve a REGISTRADO. */
  reenviar(id: number, solicitud: SolicitudEdicionCobro): Observable<ResultadoOperacionCobro<CobroCredito>> {
    const url = `${ServiciosCrd.RS_CBCR}/${id}/reenviar`;
    return this.http.post<CobroCredito>(url, solicitud, this.httpOptions).pipe(
      map((resultado) => ({ exito: true, resultado })),
      catchError((e: HttpErrorResponse) => of(this.normalizarError<CobroCredito>(e)))
    );
  }

  /** HTTP 200 con el `CobroCredito` completo. `motivo` obligatorio. Quien anula es CRÉDITO. */
  anular(id: number, solicitud: SolicitudAprobacionCobro): Observable<ResultadoOperacionCobro<CobroCredito>> {
    const url = `${ServiciosCrd.RS_CBCR}/${id}/anular`;
    return this.http.post<CobroCredito>(url, solicitud, this.httpOptions).pipe(
      map((resultado) => ({ exito: true, resultado })),
      catchError((e: HttpErrorResponse) => of(this.normalizarError<CobroCredito>(e)))
    );
  }

  /**
   * HTTP 200 con el `CobroCredito` completo. `motivo` obligatorio. Solo sobre un cobro `PROCESADO`
   * (docs/crd/API-REVERSO-COBRO-CREDITO.md §4) — vuelve a `APROBADO`, no a `REGISTRADO`, y queda
   * reprocesable desde `proceso-credito`. No confundir con `anular`: el depósito acá SÍ llegó.
   */
  reversar(id: number, solicitud: SolicitudAprobacionCobro): Observable<ResultadoOperacionCobro<CobroCredito>> {
    const url = `${ServiciosCrd.RS_CBCR}/${id}/reversar`;
    return this.http.post<CobroCredito>(url, solicitud, this.httpOptions).pipe(
      map((resultado) => ({ exito: true, resultado })),
      catchError((e: HttpErrorResponse) => of(this.normalizarError<CobroCredito>(e)))
    );
  }

  /**
   * HTTP 200 SIEMPRE con `ResultadoProcesoCobro`, incluso cuando NO se procesó nada:
   * `procesado: false` con `estado: 4` es el rechazo automático por staleness. El HTTP 200 de acá
   * NO significa éxito de negocio — `exito` en el envoltorio solo indica "la llamada no fue un
   * error de transporte"; quien llama tiene que revisar `resultado.procesado` aparte, siempre.
   */
  procesar(id: number, solicitud: SolicitudAprobacionCobro): Observable<ResultadoOperacionCobro<ResultadoProcesoCobro>> {
    const url = `${ServiciosCrd.RS_CBCR}/${id}/procesar`;
    return this.http.post<ResultadoProcesoCobro>(url, solicitud, this.httpOptions).pipe(
      map((resultado) => ({ exito: true, resultado })),
      catchError((e: HttpErrorResponse) => of(this.normalizarError<ResultadoProcesoCobro>(e)))
    );
  }

  // ===================== utilidades =====================

  /** `yyyy-MM-dd` local, para el campo `fecha` (`LocalDate`). Nunca `toISOString()`: descarta el offset. */
  formatearFecha(fecha: Date | string | null | undefined): string | null {
    if (!fecha) return null;
    const d = fecha instanceof Date ? fecha : new Date(fecha);
    if (isNaN(d.getTime())) return null;
    const mes = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${mes}-${dia}`;
  }

  /**
   * `true` si la fecha de PAGO cae antes del mes calendario actual (docs/crd/API-FECHA-AFECTACION-COBRO.md
   * §3.1) — dispara el aviso de «pago reportado tarde» en el registro. No depende de la fecha de
   * afectación: es sobre cuándo ocurrió el pago real, no cuándo se contabiliza.
   */
  esPagoTardio(fechaPago: Date | null | undefined): boolean {
    if (!fechaPago || isNaN(fechaPago.getTime())) return false;
    const hoy = new Date();
    return (
      fechaPago.getFullYear() < hoy.getFullYear() ||
      (fechaPago.getFullYear() === hoy.getFullYear() && fechaPago.getMonth() < hoy.getMonth())
    );
  }

  /**
   * Las dos validaciones de pantalla del §1 que SÍ se pueden anticipar sin ir al backend:
   * `fechaAfectacion ≥ fecha` y no futura. El período contable cerrado (400 `PERIODO_CERRADO`) solo
   * lo sabe el backend — eso se muestra tal cual cuando llega, nunca se intenta adivinar acá.
   * Comparación por string `yyyy-MM-dd`: para fechas sin hora, lexicográfico = cronológico.
   */
  fechaAfectacionValida(fechaAfectacion: Date | null | undefined, fechaPago: Date | null | undefined): boolean {
    const afectacion = this.formatearFecha(fechaAfectacion ?? null);
    const pago = this.formatearFecha(fechaPago ?? null);
    if (!afectacion || !pago) return false;
    const hoy = this.formatearFecha(new Date())!;
    return afectacion >= pago && afectacion <= hoy;
  }

  /**
   * Casi siempre HTTP 500 con `{mensaje}` — no hay 404 ni 409, el contrato es explícito en que no
   * los busquemos. La única excepción es el 400 de RESTEasy por una clave desconocida en el body
   * (bug de cliente, antes de entrar al método): se marca `errorCliente` para que la pantalla no lo
   * confunda con un rechazo de negocio real.
   */
  private normalizarError<T>(e: HttpErrorResponse): ResultadoOperacionCobro<T> {
    const cuerpo = e.error;
    // Dos formas de error conviven: `{"mensaje": "..."}` (objeto) y, en registrar/reenviar (`respuestaErrorFechaAfectacion`
    // del REST), un String plano con prefijo («Error al registrar el cobro: POSIBLE_COBRO_DUPLICADO: …») declarado como JSON.
    // El string se usa como mensaje (sin comillas JSON si las trae).
    // Un texto plano anunciado como JSON llega como `{ error: SyntaxError, text }`: el mensaje real está en `text`.
    const textoCrudo = typeof cuerpo === 'string' ? cuerpo : typeof cuerpo?.text === 'string' ? cuerpo.text : '';
    const textoPlano = textoCrudo.trim().replace(/^"([\s\S]*)"$/, '$1').trim();
    const mensajeCuerpo =
      cuerpo && typeof cuerpo === 'object' && typeof cuerpo.mensaje === 'string'
        ? cuerpo.mensaje
        : textoPlano || null;
    // Un 400 con texto del backend («Error al …») es un rechazo de negocio (FECHA_AFECTACION_*, PERIODO_CERRADO,
    // CARTERA_CERRADA), no el 400 de RESTEasy por una clave desconocida del DTO.
    const esRechazoDeNegocio = !!mensajeCuerpo && (typeof cuerpo === 'object' || /^Error al /.test(mensajeCuerpo));

    if (e.status === 400 && !esRechazoDeNegocio) {
      return {
        exito: false,
        errorCliente: true,
        mensaje: mensajeCuerpo ?? 'El request no se pudo interpretar (campo inesperado en el cuerpo). Esto es un error del frontend, no del dato ingresado.',
      };
    }

    return {
      exito: false,
      mensaje:
        mensajeCuerpo ??
        (e.status === 0
          ? 'No se pudo contactar al servidor. Verifique su conexión e intente nuevamente.'
          : `Error inesperado del servidor (HTTP ${e.status}).`),
    };
  }
}
