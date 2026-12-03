import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, switchMap, throwError, from } from 'rxjs';

import { FileService } from '../../../shared/services/file.service';
import { mensajeDeError } from '../../../shared/utils/mensaje-error.util';
import {
  AccionSolicitud,
  ComiteSolicitud,
  AdjuntoSolicitud,
  CriterioSolicitud,
  EstadoAprobacionSolicitud,
  EvaluacionSolicitud,
  GaranteSolicitud,
  ReglasOtorgamientoSolicitud,
  RequisitoSolicitud,
  ResultadoAprobacionSolicitud,
  ResumenSolicitudes,
  SimulacionSolicitud,
  SolicitudDetalle,
  SolicitudEvento,
  SolicitudPrestamo,
} from '../model/solicitud/solicitud-prestamo';
import { ServiciosCrd } from './ws-crd';

/** Error de `/slpr`: `{exito:false, etapa, mensaje, error}`. Mostrar siempre `mensaje`; `codigo` solo para ramificar. */
export class ErrorSolicitud extends Error {
  constructor(
    readonly mensaje: string,
    readonly codigo: string | null,
    readonly status: number,
  ) {
    super(mensaje);
  }

  get moduloApagado(): boolean {
    return this.codigo === 'SOLICITUDES_NO_HABILITADAS';
  }
}

/** true si el error es el «La búsqueda no devolvió registros» del BE, venga como string, {text}, {message}, {mensaje}, JSON con comillas, etc. */
export function esBusquedaSinRegistros(e: any): boolean {
  const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const re = /no devolvi\w*\s+(ningun\s+)?registro/;
  const candidatos: unknown[] = [e, e?.error, e?.error?.text, e?.error?.mensaje, e?.error?.message, e?.text, e?.mensaje, e?.message, mensajeDeError(e, '')];
  for (const c of candidatos) {
    if (c && typeof c === 'object') {
      try { if (re.test(norm(JSON.stringify(c)))) return true; } catch { /* circular: se ignora */ }
    } else if (re.test(norm(c))) return true;
  }
  return false;
}

/** Quita el código técnico del BE («RUTEO_COMITE: …», «SESION_COMITE: …») y deja el texto de negocio, con una frase de contexto. */
export function legibleComite(texto: string): string {
  const m = /^\s*(RUTEO_COMITE|SESION_COMITE|CONDICION_COMITE)\s*:\s*([\s\S]*)$/.exec(texto);
  if (!m) return texto;
  const cuerpo = m[2].trim();
  return m[1] === 'RUTEO_COMITE' ? `No se pudo enviar a comité: ${cuerpo}` : cuerpo;
}

/** Texto para mostrar de cualquier error que salga de este servicio. */
export function textoErrorSolicitud(e: unknown, porDefecto = 'Ocurrió un error.'): string {
  if (e instanceof ErrorSolicitud) return legibleComite(e.mensaje);
  if (typeof e === 'string') return legibleComite(e);
  return legibleComite(mensajeDeError(e, porDefecto));
}

/** Tope de tamaño de un adjunto: el BE no lo aplica, se valida aquí. */
export const MAX_BYTES_ADJUNTO = 10 * 1024 * 1024;
const EXTENSIONES_ADJUNTO = /\.(pdf|doc|docx|xls|xlsx|jpg|jpeg|png|gif|txt)$/i;

/**
 * Módulo de solicitudes (`/rest/slpr`) y sus hijas (RQPR, ADJN, GRPR por solicitud). Con `saa.crd.solicitudesSeparadas` apagada
 * TODO responde 409 `SOLICITUDES_NO_HABILITADAS` (ver `ErrorSolicitud.moduloApagado`).
 */
@Injectable({ providedIn: 'root' })
export class SolicitudPrestamoService {
  private http = inject(HttpClient);
  private archivos = inject(FileService);

  private get base(): string {
    return ServiciosCrd.RS_SLPR;
  }

  /** Convierte la respuesta de error del BE en `ErrorSolicitud`. */
  private falla<T>(porDefecto: string) {
    return catchError<T, Observable<never>>((e: unknown) => {
      const h = e as HttpErrorResponse;
      const cuerpo = h?.error;
      if (cuerpo && typeof cuerpo === 'object' && typeof cuerpo.mensaje === 'string') {
        return throwError(() => new ErrorSolicitud(cuerpo.mensaje, cuerpo.error ?? null, h.status));
      }
      return throwError(() => new ErrorSolicitud(mensajeDeError(e, porDefecto), null, h?.status ?? 0));
    });
  }

  // ---------------------------------------------------------------- solicitud

  /** POST si es nueva, PUT si ya tiene código. En una corrección hay que mandar el objeto COMPLETO (el BE sobrescribe con nulos). */
  ingresar(solicitud: Partial<SolicitudPrestamo>, usuario: string, canal?: number): Observable<SolicitudPrestamo> {
    let params = new HttpParams().set('usuario', usuario);
    if (canal != null && !solicitud.codigo) params = params.set('canal', String(canal));
    const llamada = solicitud.codigo
      ? this.http.put<SolicitudPrestamo>(this.base, solicitud, { params })
      : this.http.post<SolicitudPrestamo>(this.base, solicitud, { params });
    return llamada.pipe(this.falla('No se pudo guardar la solicitud.'));
  }

  getId(id: number): Observable<SolicitudPrestamo> {
    return this.http.get<SolicitudPrestamo>(`${this.base}/getId/${id}`).pipe(this.falla('No se pudo cargar la solicitud.'));
  }

  porEntidad(idEntidad: number): Observable<SolicitudPrestamo[]> {
    return this.http
      .get<SolicitudPrestamo[]>(`${this.base}/porEntidad/${idEntidad}`)
      .pipe(this.falla('No se pudieron cargar las solicitudes del partícipe.'));
  }

  /**
   * Sin `estados` = solo EN_APROBACION. Cada solicitud en aprobación trae `nivelPendiente` y `nombreNivelPendiente`; con `nivel`
   * (el `orden`) solo salen las que lo tienen pendiente; `idUsuario` es el que consulta (regla de niveles).
   */
  bandeja(estados?: number[], opciones?: { nivel?: number | null; idUsuario?: number | null }): Observable<SolicitudPrestamo[]> {
    let params = new HttpParams();
    if (estados?.length) params = params.set('estados', estados.join(','));
    if (opciones?.nivel != null) params = params.set('nivel', String(opciones.nivel));
    if (opciones?.idUsuario != null) params = params.set('idUsuario', String(opciones.idUsuario));
    return this.http.get<SolicitudPrestamo[]>(`${this.base}/bandeja`, { params }).pipe(this.falla('No se pudo cargar la bandeja.'));
  }

  /** `[]` = todas. Vacío responde 200 []. */
  selectByCriteria(criterios: CriterioSolicitud[]): Observable<SolicitudPrestamo[]> {
    return this.http
      .post<SolicitudPrestamo[]>(`${this.base}/selectByCriteria`, criterios)
      .pipe(this.falla('No se pudo consultar las solicitudes.'));
  }

  simular(id: number, usuario: string): Observable<SimulacionSolicitud> {
    return this.http
      .post<SimulacionSolicitud>(`${this.base}/simular/${id}`, null, { params: { usuario } })
      .pipe(this.falla('No se pudo simular la tabla.'));
  }

  evaluar(id: number, usuario: string): Observable<EvaluacionSolicitud> {
    return this.http
      .post<EvaluacionSolicitud>(`${this.base}/evaluar/${id}`, null, { params: { usuario } })
      .pipe(this.falla('No se pudo evaluar la solicitud.'));
  }

  enviar(id: number, usuario: string): Observable<SolicitudPrestamo> {
    return this.http
      .post<SolicitudPrestamo>(`${this.base}/enviar/${id}`, null, { params: { usuario } })
      .pipe(this.falla('No se pudo enviar la solicitud a aprobación.'));
  }

  aprobar(id: number, cuerpo: AccionSolicitud): Observable<ResultadoAprobacionSolicitud> {
    return this.http
      .post<ResultadoAprobacionSolicitud>(`${this.base}/aprobar/${id}`, cuerpo)
      .pipe(this.falla('No se pudo aprobar la solicitud.'));
  }

  rechazar(id: number, cuerpo: AccionSolicitud): Observable<SolicitudPrestamo> {
    return this.http.post<SolicitudPrestamo>(`${this.base}/rechazar/${id}`, cuerpo).pipe(this.falla('No se pudo rechazar la solicitud.'));
  }

  devolver(id: number, cuerpo: AccionSolicitud): Observable<SolicitudPrestamo> {
    return this.http.post<SolicitudPrestamo>(`${this.base}/devolver/${id}`, cuerpo).pipe(this.falla('No se pudo devolver la solicitud.'));
  }

  desistir(id: number, cuerpo: AccionSolicitud): Observable<SolicitudPrestamo> {
    return this.http.post<SolicitudPrestamo>(`${this.base}/desistir/${id}`, cuerpo).pipe(this.falla('No se pudo desistir de la solicitud.'));
  }

  /** Solo un usuario de un nivel «Comité». Cuerpo `{usuario, motivo}`. */
  excepcion(id: number, cuerpo: AccionSolicitud): Observable<SolicitudPrestamo> {
    return this.http.post<SolicitudPrestamo>(`${this.base}/excepcion/${id}`, cuerpo).pipe(this.falla('No se pudo registrar la excepción.'));
  }

  /** Cuerpo `{usuario, vigente, cubreMonto}`. */
  informeLegal(id: number, cuerpo: AccionSolicitud): Observable<SolicitudPrestamo> {
    return this.http.post<SolicitudPrestamo>(`${this.base}/informeLegal/${id}`, cuerpo).pipe(this.falla('No se pudo guardar el informe legal.'));
  }

  /** Agregado del comité: todo lo que se necesita para decidir, en una llamada (solo lectura). `idUsuario` solo afecta estadoAprobacion.puedeAprobar. */
  comite(id: number, idUsuario?: number | null): Observable<ComiteSolicitud> {
    const params = idUsuario != null ? new HttpParams().set('idUsuario', String(idUsuario)) : undefined;
    return this.http.get<ComiteSolicitud>(this.base + '/comite/' + id, { params }).pipe(this.falla('No se pudo cargar la solicitud para el comité.'));
  }

  /** Reglas de otorgamiento y documentos obligatorios (solo lectura). Con la propiedad apagada responde activa:false. */
  reglas(id: number): Observable<ReglasOtorgamientoSolicitud> {
    return this.http.get<ReglasOtorgamientoSolicitud>(`${this.base}/reglas/${id}`).pipe(this.falla('No se pudieron consultar las reglas de otorgamiento.'));
  }

  tabla(id: number): Observable<SolicitudDetalle[]> {
    return this.http.get<SolicitudDetalle[]>(`${this.base}/tabla/${id}`).pipe(this.falla('No se pudo cargar la tabla simulada.'));
  }

  seguimiento(id: number): Observable<SolicitudEvento[]> {
    return this.http.get<SolicitudEvento[]>(`${this.base}/seguimiento/${id}`).pipe(this.falla('No se pudo cargar el seguimiento.'));
  }

  estadoAprobacion(id: number, idUsuario?: number | null): Observable<EstadoAprobacionSolicitud> {
    const params = idUsuario != null ? new HttpParams().set('idUsuario', String(idUsuario)) : undefined;
    return this.http
      .get<EstadoAprobacionSolicitud>(`${this.base}/estadoAprobacion/${id}`, { params })
      .pipe(this.falla('No se pudo consultar el estado de aprobación.'));
  }

  /** Dashboard. Fechas yyyy-MM-dd (vacías = por defecto del servidor: el mes de hoy). */
  resumen(filtros: { desde?: string; hasta?: string; idFilial?: number | null; idProducto?: number | null }): Observable<ResumenSolicitudes> {
    let params = new HttpParams();
    if (filtros.desde) params = params.set('desde', filtros.desde);
    if (filtros.hasta) params = params.set('hasta', filtros.hasta);
    if (filtros.idFilial != null) params = params.set('idFilial', String(filtros.idFilial));
    if (filtros.idProducto != null) params = params.set('idProducto', String(filtros.idProducto));
    return this.http.get<ResumenSolicitudes>(this.base + '/resumen', { params }).pipe(this.falla('No se pudo cargar el resumen.'));
  }

  // ------------------------------------------------------------------ garante
  // El garante de una solicitud va SOLO por /slpr/garante: /grpr lo rechaza.

  /** Alta (codigo nulo) o edición. Un garante activo por solicitud; el nombre y la cédula salen de la entidad. */
  guardarGarante(idSolicitud: number, garante: Partial<GaranteSolicitud>, usuario: string): Observable<GaranteSolicitud> {
    return this.http
      .post<GaranteSolicitud>(`${this.base}/garante/${idSolicitud}`, garante, { params: { usuario } })
      .pipe(this.falla('No se pudo guardar el garante.'));
  }

  anularGarante(idSolicitud: number, idGarante: number, usuario: string): Observable<GaranteSolicitud> {
    return this.http
      .delete<GaranteSolicitud>(`${this.base}/garante/${idSolicitud}/${idGarante}`, { params: { usuario } })
      .pipe(this.falla('No se pudo anular el garante.'));
  }

  /** Garantes activos de la solicitud (lectura por /grpr/selectByCriteria; sin filas responde 400 y se trata como vacío). */
  garantes(idSolicitud: number): Observable<GaranteSolicitud[]> {
    return this.hijas<GaranteSolicitud>(ServiciosCrd.RS_GRPR, idSolicitud).pipe(map((l) => l.filter((g) => g.estado === 1)));
  }

  // ------------------------------------------------------------------- hijas

  private criterioSolicitud(idSolicitud: number): CriterioSolicitud[] {
    return [{ tipoDato: 2, campo: 'idSolicitud', valor: String(idSolicitud), tipoComparacion: 1 }];
  }

  /** `selectByCriteria` de las hijas responde 400 con texto cuando no hay filas: aquí es lista vacía. */
  private hijas<T>(url: string, idSolicitud: number): Observable<T[]> {
    return this.http.post<T[]>(`${url}/selectByCriteria`, this.criterioSolicitud(idSolicitud)).pipe(
      map((l) => (Array.isArray(l) ? l : [])),
      catchError((e: HttpErrorResponse) => {
        // El BE manda texto plano con Content-Type JSON: HttpClient no lo parsea y e.error llega como {error, text}.
        // Sin importar el status (400/500), «la búsqueda no devolvió registros» es lista vacía; el texto puede venir de cualquier forma.
        if (esBusquedaSinRegistros(e)) return of([] as T[]);
        return throwError(() => new ErrorSolicitud(mensajeDeError(e, 'No se pudo consultar los datos de la solicitud.'), null, e.status));
      }),
    );
  }

  requisitos(idSolicitud: number): Observable<RequisitoSolicitud[]> {
    return this.hijas<RequisitoSolicitud>(ServiciosCrd.RS_RQPR, idSolicitud).pipe(map((l) => l.filter((r) => r.estado !== 0)));
  }

  /** Marca o desmarca un requisito (RQPR). El BE no pone usuario ni fecha: se mandan aquí. */
  guardarRequisito(r: Partial<RequisitoSolicitud>, usuario: string, fechaIso: string): Observable<RequisitoSolicitud> {
    const cuerpo = { ...r, prestamo: null, usuarioRegistro: r.usuarioRegistro ?? usuario, fechaRegistro: r.codigo ? undefined : fechaIso };
    const llamada = r.codigo
      ? this.http.put<RequisitoSolicitud>(ServiciosCrd.RS_RQPR, cuerpo)
      : this.http.post<RequisitoSolicitud>(ServiciosCrd.RS_RQPR, cuerpo);
    return llamada.pipe(catchError((e) => throwError(() => new ErrorSolicitud(mensajeDeError(e, 'No se pudo guardar el requisito.'), null, e?.status ?? 0))));
  }

  adjuntos(idSolicitud: number): Observable<AdjuntoSolicitud[]> {
    return this.hijas<AdjuntoSolicitud>(ServiciosCrd.RS_ADJN, idSolicitud).pipe(map((l) => l.filter((a) => a.estado !== 0)));
  }

  /**
   * Todos los adjuntos en un ZIP. Path PROVISIONAL. Con `responseType: 'blob'` el cuerpo del error también llega como Blob:
   * se lee para mostrar el mensaje del servidor.
   */
  adjuntosZip(idSolicitud: number): Observable<Blob> {
    return this.http.get(`${this.base}/adjuntosZip/${idSolicitud}`, { responseType: 'blob' }).pipe(
      catchError((e: HttpErrorResponse) =>
        from(e.error instanceof Blob ? e.error.text() : Promise.resolve('')).pipe(
          switchMap((texto) => {
            let mensaje = texto.trim();
            try {
              mensaje = JSON.parse(mensaje)?.mensaje ?? mensaje;
            } catch {
              /* texto plano */
            }
            // Una página de error HTML del servidor no sirve como mensaje.
            if (!mensaje || mensaje.startsWith('<')) mensaje = `No se pudo descargar el ZIP (error ${e.status}).`;
            return throwError(() => new ErrorSolicitud(mensaje, null, e.status));
          }),
        ),
      ),
    );
  }

  /** Problema del archivo (extensión o tamaño), o null si sirve. El BE no aplica el tope de 10 MB. */
  problemaDelArchivo(archivo: File): string | null {
    if (!EXTENSIONES_ADJUNTO.test(archivo.name)) return 'El archivo debe ser PDF, imagen, Word, Excel o texto.';
    if (archivo.size <= 0) return 'El archivo está vacío.';
    if (archivo.size > MAX_BYTES_ADJUNTO) return 'El archivo supera los 10 MB permitidos.';
    return null;
  }

  /**
   * Un adjunto se sube en dos llamadas: el archivo (`/file/upload/custom`) y la fila (`POST /adjn` con `urlArchivo`). El servidor
   * sobrescribe un archivo del mismo nombre, por eso el nombre lleva la marca de tiempo y la carpeta es una por solicitud.
   */
  subirAdjunto(
    idSolicitud: number,
    idEntidad: number,
    idTipoAdjunto: number,
    archivo: File,
    observacion: string,
    usuario: string,
  ): Observable<AdjuntoSolicitud> {
    const problema = this.problemaDelArchivo(archivo);
    if (problema) return throwError(() => new ErrorSolicitud(problema, null, 0));
    const ext = archivo.name.slice(archivo.name.lastIndexOf('.')).toLowerCase();
    const nombre = `adjunto-${idTipoAdjunto}-${Date.now()}${ext}`;
    return this.archivos.uploadFileCustomPath(archivo, `crd/solicitudes/${idSolicitud}`, nombre).pipe(
      switchMap((resp) => {
        if (!resp?.success || !resp.filePath) {
          return throwError(() => new ErrorSolicitud(resp?.message || 'No se pudo subir el archivo.', null, 0));
        }
        const fila: Partial<AdjuntoSolicitud> = {
          tipoAdjunto: { codigo: idTipoAdjunto },
          entidad: { codigo: idEntidad },
          idSolicitud,
          nombreArchivo: archivo.name,
          urlArchivo: resp.filePath,
          mimeType: archivo.type || null,
          observacion: observacion || null,
          fechaRegistro: this.ahoraLocalIso(),
          usuarioRegistro: usuario,
        };
        return this.http.post<AdjuntoSolicitud>(ServiciosCrd.RS_ADJN, fila).pipe(
          catchError((e) => {
            // La fila no se creó: el archivo subido queda huérfano, se descarta.
            this.archivos.deleteFile(resp.filePath!).subscribe({ error: () => undefined });
            return throwError(() => new ErrorSolicitud(mensajeDeError(e, 'No se pudo registrar el adjunto.'), null, e?.status ?? 0));
          }),
        );
      }),
      catchError((e) => (e instanceof ErrorSolicitud ? throwError(() => e) : throwError(() => new ErrorSolicitud(mensajeDeError(e, 'No se pudo subir el archivo.'), null, 0)))),
    );
  }

  /** Borra la fila del adjunto (no el archivo). */
  quitarAdjunto(idAdjunto: number): Observable<void> {
    return this.http
      .delete<void>(`${ServiciosCrd.RS_ADJN}/${idAdjunto}`)
      .pipe(catchError((e) => throwError(() => new ErrorSolicitud(mensajeDeError(e, 'No se pudo quitar el adjunto.'), null, e?.status ?? 0))));
  }

  /** `LocalDateTime` ISO local sin zona (nunca un `Date` crudo ni algo terminado en Z). */
  ahoraLocalIso(): string {
    const d = new Date();
    const dos = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`;
  }
}
