import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, from, map, switchMap, throwError } from 'rxjs';
import { mensajeDeError } from '../../../shared/utils/mensaje-error.util';
import {
  ConfirmarCondicion,
  DetalleSesionComite,
  NoAceptadaCondicion,
  ResolverSesionComite,
  ResultadoResolucion,
  SesionComite,
  SesionDeSolicitud,
} from '../model/solicitud/sesion-comite';
import { ServiciosCrd } from './ws-crd';

/** Sesión de comité y acta (`/sscm`). Los errores de negocio llegan como 400 «SESION_COMITE: …»: se muestran tal cual. */
@Injectable({ providedIn: 'root' })
export class SesionComiteService {
  private http = inject(HttpClient);
  private base = ServiciosCrd.RS_SSCM;

  private falla<T>(porDefecto: string) {
    return catchError<T, Observable<never>>((e: unknown) => throwError(() => new Error(mensajeDeError(e, porDefecto))));
  }

  /** `estado` 1 abiertas, 2 cerradas; sin estado, todas. */
  listar(estado?: number | null): Observable<SesionComite[]> {
    let params = new HttpParams();
    if (estado != null) params = params.set('estado', String(estado));
    return this.http.get<SesionComite[]>(`${this.base}/listar`, { params }).pipe(this.falla('No se pudieron cargar las sesiones.'));
  }

  detalle(id: number): Observable<DetalleSesionComite> {
    return this.http.get<DetalleSesionComite>(`${this.base}/detalle/${id}`).pipe(this.falla('No se pudo cargar la sesión.'));
  }

  crear(sesion: SesionComite, usuario: string): Observable<SesionComite> {
    return this.http
      .post<SesionComite>(this.base, sesion, { params: new HttpParams().set('usuario', usuario) })
      .pipe(this.falla('No se pudo crear la sesión.'));
  }

  actualizar(id: number, sesion: SesionComite): Observable<SesionComite> {
    return this.http.put<SesionComite>(`${this.base}/${id}`, sesion).pipe(this.falla('No se pudo guardar la sesión.'));
  }

  asignar(id: number, idSolicitud: number, usuario: string): Observable<DetalleSesionComite> {
    return this.http
      .post<DetalleSesionComite>(`${this.base}/${id}/asignar/${idSolicitud}`, null, { params: new HttpParams().set('usuario', usuario) })
      .pipe(this.falla('No se pudo asignar la solicitud.'));
  }

  quitar(id: number, idSolicitud: number): Observable<DetalleSesionComite> {
    return this.http.delete<DetalleSesionComite>(`${this.base}/${id}/solicitud/${idSolicitud}`).pipe(this.falla('No se pudo quitar la solicitud.'));
  }

  /** Una solicitud: 400 si falla. */
  resolver(id: number, cuerpo: ResolverSesionComite): Observable<ResultadoResolucion> {
    return this.http.post<ResultadoResolucion>(`${this.base}/${id}/resolver`, cuerpo).pipe(this.falla('No se pudo resolver la solicitud.'));
  }

  /** Varias: responde 200 siempre, con un resultado (ok/mensaje) por solicitud. */
  resolverLote(id: number, cuerpo: ResolverSesionComite): Observable<ResultadoResolucion[]> {
    return this.http.post<ResultadoResolucion[]>(`${this.base}/${id}/resolverLote`, cuerpo).pipe(this.falla('No se pudo resolver el lote.'));
  }

  /** Ajuste 442: aprueba la solicitud con condición abierta, desde la sesión original (también si está cerrada). */
  confirmar(id: number, idSolicitud: number, cuerpo: ConfirmarCondicion): Observable<unknown> {
    return this.http.post<unknown>(`${this.base}/${id}/confirmar/${idSolicitud}`, cuerpo).pipe(this.falla('No se pudo confirmar la aprobación.'));
  }

  /** Ajuste 442: el cliente no acepta la condición (NEGAR o DESISTIR, con razón). Vale también con la sesión cerrada. */
  noAceptada(id: number, idSolicitud: number, cuerpo: NoAceptadaCondicion): Observable<unknown> {
    return this.http.post<unknown>(`${this.base}/${id}/noAceptada/${idSolicitud}`, cuerpo).pipe(this.falla('No se pudo registrar que el cliente no acepta.'));
  }

  cerrar(id: number, usuario: string): Observable<SesionComite> {
    return this.http
      .post<SesionComite>(`${this.base}/${id}/cerrar`, null, { params: new HttpParams().set('usuario', usuario) })
      .pipe(this.falla('No se pudo cerrar la sesión.'));
  }

  porSolicitud(idSolicitud: number): Observable<SesionDeSolicitud[]> {
    return this.http.get<SesionDeSolicitud[]>(`${this.base}/porSolicitud/${idSolicitud}`).pipe(this.falla('No se pudieron consultar las sesiones de la solicitud.'));
  }

  /** Acta en PDF (acta + anexo 1). El error de un blob llega como blob: se lee su texto. */
  acta(id: number): Observable<Blob> {
    return this.http.get(`${this.base}/acta/${id}`, { responseType: 'blob' }).pipe(
      catchError((e: HttpErrorResponse) => {
        const cuerpo = e?.error;
        if (cuerpo instanceof Blob) {
          return from(cuerpo.text()).pipe(
            map((t) => t),
            switchMap((t) => throwError(() => new Error(t?.trim() || 'No se pudo generar el acta.'))),
          );
        }
        return throwError(() => new Error(mensajeDeError(e, 'No se pudo generar el acta.')));
      }),
    );
  }
}
