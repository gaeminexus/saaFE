import { HttpHeaders, HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, defer, map, of, throwError } from 'rxjs';
import { usuarioSesion } from '../../../shared/services/usuario-sesion';
import { mensajeDeError } from '../../../shared/utils/mensaje-error.util';
import { Mayorizacion } from '../model/mayorizacion';
import { MayorizacionProceso, ProcesoResponse } from '../model/mayorizacion-proceso';
import { ServiciosCnt } from './ws-cnt';

/** Resultado de mayorizar: `aviso` = cabecera `X-Aviso-Redondeos` (null si no vino). */
export interface ResultadoMayorizacion {
  aviso: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class MayorizacionService {

  httpOptions = {
    headers: new HttpHeaders({ 'Content-Type': 'application/json' })
  };

  constructor(
    private http: HttpClient
  ) { }

  getAll(): Observable<Mayorizacion[] | null> {
    const wsGetById = '/getAll';
    const url = `${ServiciosCnt.RS_MYRZ}${wsGetById}`;
    return this.http.get<Mayorizacion[]>(url).pipe(
      catchError(this.handleError)
    );
  }

  getById(id: string): Observable<Mayorizacion | null> {
    const wsGetById = '/getId/';
    const url = `${ServiciosCnt.RS_MYRZ}${wsGetById}${id}`;
    return this.http.get<Mayorizacion>(url).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * GET /mayorizacion/mayorizacion/{empresa}/{desde}/{hasta}/{proceso}?usuario= (L-12).
   * Con `usuario` el backend regulariza los redondeos del mes antes de mayorizar. Si esa regularización no se pudo
   * hacer (sin plantilla, período cerrado...), la mayorización igual responde «OK» y la cabecera
   * `X-Aviso-Redondeos` trae el motivo: se devuelve en `aviso` (no es un error).
   * Sin sesión NO se llama: `usuarioSesion()` lanza y el Observable emite el error.
   * Se pide como texto porque el cuerpo es el literal «OK» (no es JSON).
   */
  mayorizacion(empresa: string, periodoDesde: number, periodoHasta: number, proceso: number): Observable<ResultadoMayorizacion> {
    return defer(() => {
      const usuario = usuarioSesion();
      const wsGetById = '/mayorizacion/';
      const url = `${ServiciosCnt.RS_MYRZ}${wsGetById}${empresa}/${periodoDesde}/${periodoHasta}/${proceso}`;
      return this.http.get(url, { params: { usuario }, observe: 'response', responseType: 'text' }).pipe(
        map((r): ResultadoMayorizacion => ({ aviso: r.headers.get('X-Aviso-Redondeos')?.trim() || null })),
        catchError((e: HttpErrorResponse) => throwError(() => mensajeDeError(e, ''))),
      );
    });
  }

  desmayorizacion(empresa: string, periodoDesde: number, periodoHasta: number, proceso: number): Observable<void | null> {
    const wsGetById = '/desmayorizacion/';
    const url = `${ServiciosCnt.RS_MYRZ}${wsGetById}${empresa}/${periodoDesde}/${periodoHasta}/${proceso}`;
    return this.http.get<void>(url).pipe(
      catchError(this.handleError)
    );
  }

  /** POST: add a new sesion to the server */
  add(datos: any): Observable<Mayorizacion | null> {
    return this.http.post<Mayorizacion>(ServiciosCnt.RS_MYRZ, datos, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }

  /** POST: add a new sesion to the server */
  update(datos: any): Observable<Mayorizacion | null> {
    return this.http.put<Mayorizacion>(ServiciosCnt.RS_MYRZ, datos, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }

  selectByCriteria(datos: any): Observable<Mayorizacion[] | null> {
    const wsGetById = '/selectByCriteria/';
    const url = `${ServiciosCnt.RS_MYRZ}${wsGetById}`;
    return this.http.post<any>(url, datos, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }

  /** DELETE: add a new sesion to the server */
  delete(datos: any): Observable<Mayorizacion | null> {
    const wsGetById = '/' + datos;
    const url = `${ServiciosCnt.RS_MYRZ}${wsGetById}`;
    return this.http.delete<Mayorizacion>(url, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }

  /** Ejecuta el proceso de mayorización */
  ejecutarMayorizacion(datos: MayorizacionProceso): Observable<ProcesoResponse | null> {
    const url = `${ServiciosCnt.RS_MYRZ}/proceso`;
    return this.http.post<ProcesoResponse>(url, datos, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }

  /** Ejecuta el proceso de desmayorización */
  ejecutarDesmayorizacion(datos: MayorizacionProceso): Observable<ProcesoResponse | null> {
    const url = `${ServiciosCnt.RS_MYRZ}/desmayorizacion`;
    return this.http.post<ProcesoResponse>(url, datos, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }

  // tslint:disable-next-line: typedef
  private handleError(error: HttpErrorResponse): Observable<null> {
    if (+error.status === 200) {
      return of(null);
    } else {
      return throwError(() => error.error);
    }
  }

}
