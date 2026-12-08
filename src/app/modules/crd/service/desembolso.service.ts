import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, throwError } from 'rxjs';

import { mensajeDeError } from '../../../shared/utils/mensaje-error.util';
import {
  ArmarDesembolso,
  DetalleDesembolso,
  CabeceraDesembolso,
  HistoriaPrestamoDesembolso,
  NivelDesembolso,
  PrestamoObservado,
  PrestamoPorDesembolsar,
  ResumenDesembolsos,
  UsuarioNivelDesembolso,
} from '../model/desembolso/desembolso';
import { ServiciosCrd } from './ws-crd';

/** Error de `/dsmb`: `{exito:false, etapa, mensaje, error}`. Mostrar siempre `mensaje`; `codigo` solo para ramificar. */
export class ErrorDesembolso extends Error {
  constructor(
    readonly mensaje: string,
    readonly codigo: string | null,
    readonly status: number,
  ) {
    super(mensaje);
  }
}

export function textoErrorDesembolso(e: unknown, porDefecto = 'Ocurrió un error.'): string {
  if (e instanceof ErrorDesembolso) return e.mensaje;
  if (typeof e === 'string') return e;
  return mensajeDeError(e, porDefecto);
}

function sinVacios(o: Record<string, string | number | null | undefined>): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(o)) if (v !== null && v !== undefined && v !== '') p = p.set(k, String(v));
  return p;
}

/** Orden de desembolso por acta. Toda escritura lleva el usuario; las fechas de entrada van `yyyy-MM-dd`. */
@Injectable({ providedIn: 'root' })
export class DesembolsoService {
  private http = inject(HttpClient);

  private get base(): string {
    return ServiciosCrd.RS_DSMB;
  }

  private falla<T>(porDefecto: string) {
    return catchError<T, Observable<never>>((e: unknown) => {
      const h = e as HttpErrorResponse;
      const cuerpo = h?.error;
      if (cuerpo && typeof cuerpo === 'object' && typeof cuerpo.mensaje === 'string') {
        return throwError(() => new ErrorDesembolso(cuerpo.mensaje, cuerpo.error ?? null, h.status));
      }
      return throwError(() => new ErrorDesembolso(mensajeDeError(e, porDefecto), null, h?.status ?? 0));
    });
  }

  // ------------------------------------------------------------------ lecturas

  porDesembolsar(idEmpresa: number, idTipoPrestamo?: number | null, operacion?: string | null): Observable<PrestamoPorDesembolsar[]> {
    return this.http
      .get<PrestamoPorDesembolsar[]>(`${this.base}/porDesembolsar`, { params: sinVacios({ idEmpresa, idTipoPrestamo, operacion }) })
      .pipe(this.falla('No se pudieron cargar los préstamos por desembolsar.'));
  }

  sinPagare(idEmpresa: number): Observable<PrestamoPorDesembolsar[]> {
    return this.http
      .get<PrestamoPorDesembolsar[]>(`${this.base}/sinPagare`, { params: sinVacios({ idEmpresa }) })
      .pipe(this.falla('No se pudieron cargar los préstamos sin pagaré.'));
  }

  observados(idEmpresa: number): Observable<PrestamoObservado[]> {
    return this.http
      .get<PrestamoObservado[]>(`${this.base}/observados`, { params: sinVacios({ idEmpresa }) })
      .pipe(this.falla('No se pudieron cargar los préstamos observados.'));
  }

  listar(idEmpresa: number, estado?: number | null, desde?: string | null, hasta?: string | null): Observable<CabeceraDesembolso[]> {
    return this.http
      .get<CabeceraDesembolso[]>(`${this.base}/listar`, { params: sinVacios({ idEmpresa, estado, desde, hasta }) })
      .pipe(this.falla('No se pudieron cargar los desembolsos.'));
  }

  detalle(id: number): Observable<DetalleDesembolso> {
    return this.http.get<DetalleDesembolso>(`${this.base}/detalle/${id}`).pipe(this.falla('No se pudo cargar el desembolso.'));
  }

  porPrestamo(idPrestamo: number): Observable<HistoriaPrestamoDesembolso[]> {
    return this.http
      .get<HistoriaPrestamoDesembolso[]>(`${this.base}/porPrestamo/${idPrestamo}`)
      .pipe(this.falla('No se pudo cargar la historia del préstamo.'));
  }

  resumen(idEmpresa: number, desde?: string | null, hasta?: string | null): Observable<ResumenDesembolsos> {
    return this.http
      .get<ResumenDesembolsos>(`${this.base}/resumen`, { params: sinVacios({ idEmpresa, desde, hasta }) })
      .pipe(this.falla('No se pudo cargar el resumen.'));
  }

  /** PDF del acta (en cualquier estado). */
  acta(id: number): Observable<Blob> {
    return this.http.get(`${this.base}/acta/${id}`, { responseType: 'blob' });
  }

  // ----------------------------------------------------------------- escrituras

  armar(datos: ArmarDesembolso, usuario: string): Observable<DetalleDesembolso> {
    return this.http.post<DetalleDesembolso>(this.base, { usuario, ...datos }).pipe(this.falla('No se pudo generar el desembolso.'));
  }

  generarYAutorizar(
    datos: ArmarDesembolso & { observacionAutorizacion?: string | null; fechaContable?: string | null },
    usuario: string,
  ): Observable<DetalleDesembolso> {
    return this.http
      .post<DetalleDesembolso>(`${this.base}/generarYAutorizar`, { usuario, ...datos })
      .pipe(this.falla('No se pudo generar y autorizar el desembolso.'));
  }

  agregarPrestamos(id: number, idsPrestamo: number[], usuario: string): Observable<DetalleDesembolso> {
    return this.http
      .post<DetalleDesembolso>(`${this.base}/${id}/prestamos`, { usuario, idsPrestamo })
      .pipe(this.falla('No se pudieron agregar los préstamos.'));
  }

  quitarPrestamo(id: number, idPrestamo: number, usuario: string): Observable<DetalleDesembolso> {
    return this.http
      .delete<DetalleDesembolso>(`${this.base}/${id}/prestamos/${idPrestamo}`, { params: sinVacios({ usuario }) })
      .pipe(this.falla('No se pudo quitar el préstamo.'));
  }

  /** Cambia la cabecera: un campo ausente se borra, así que siempre se mandan los dos. */
  cambiarCabecera(id: number, fechaProgramada: string | null, observacion: string | null, usuario: string): Observable<DetalleDesembolso> {
    return this.http
      .put<DetalleDesembolso>(`${this.base}/${id}`, { usuario, fechaProgramada, observacion })
      .pipe(this.falla('No se pudo guardar el desembolso.'));
  }

  autorizar(id: number, usuario: string, observacion?: string | null, fechaContable?: string | null): Observable<DetalleDesembolso> {
    return this.http
      .post<DetalleDesembolso>(`${this.base}/${id}/autorizar`, { usuario, observacion: observacion || undefined, fechaContable: fechaContable || undefined })
      .pipe(this.falla('No se pudo autorizar el desembolso.'));
  }

  devolver(id: number, usuario: string, motivo: string): Observable<DetalleDesembolso> {
    return this.http.post<DetalleDesembolso>(`${this.base}/${id}/devolver`, { usuario, motivo }).pipe(this.falla('No se pudo devolver el desembolso.'));
  }

  anular(id: number, usuario: string, motivo: string): Observable<DetalleDesembolso> {
    return this.http.post<DetalleDesembolso>(`${this.base}/${id}/anular`, { usuario, motivo }).pipe(this.falla('No se pudo anular el desembolso.'));
  }

  retirar(id: number, idPrestamo: number, usuario: string, motivo: string): Observable<DetalleDesembolso> {
    return this.http
      .post<DetalleDesembolso>(`${this.base}/${id}/retirar/${idPrestamo}`, { usuario, motivo })
      .pipe(this.falla('No se pudo retirar el préstamo.'));
  }

  // -------------------------------------------------------------- parametrización

  niveles(idEmpresa: number): Observable<NivelDesembolso[]> {
    return this.http.get<NivelDesembolso[]>(`${this.base}/niveles`, { params: sinVacios({ idEmpresa }) }).pipe(this.falla('No se pudieron cargar los niveles.'));
  }

  guardarNivel(nivel: NivelDesembolso, usuario: string): Observable<NivelDesembolso> {
    const params = sinVacios({ usuario });
    const c = nivel.codigo
      ? this.http.put<NivelDesembolso>(`${this.base}/niveles`, nivel, { params })
      : this.http.post<NivelDesembolso>(`${this.base}/niveles`, nivel, { params });
    return c.pipe(this.falla('No se pudo guardar el nivel.'));
  }

  inactivarNivel(id: number, usuario: string): Observable<unknown> {
    return this.http.delete(`${this.base}/niveles/${id}`, { params: sinVacios({ usuario }) }).pipe(this.falla('No se pudo desactivar el nivel.'));
  }

  usuariosDelNivel(idNivel: number): Observable<UsuarioNivelDesembolso[]> {
    return this.http
      .get<UsuarioNivelDesembolso[]>(`${this.base}/niveles/${idNivel}/usuarios`)
      .pipe(this.falla('No se pudieron cargar los usuarios del nivel.'));
  }

  habilitarUsuario(u: UsuarioNivelDesembolso, usuario: string): Observable<UsuarioNivelDesembolso> {
    const params = sinVacios({ usuario });
    const c = u.codigo
      ? this.http.put<UsuarioNivelDesembolso>(`${this.base}/niveles/usuarios`, u, { params })
      : this.http.post<UsuarioNivelDesembolso>(`${this.base}/niveles/usuarios`, u, { params });
    return c.pipe(this.falla('No se pudo guardar el usuario del nivel.'));
  }

  inactivarUsuario(id: number, usuario: string): Observable<unknown> {
    return this.http.delete(`${this.base}/niveles/usuarios/${id}`, { params: sinVacios({ usuario }) }).pipe(this.falla('No se pudo desactivar el usuario.'));
  }
}
