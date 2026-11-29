import { HttpHeaders, HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, of, throwError } from 'rxjs';
import { Entidad } from '../model/entidad';
import {
  EntidadDashboardFiltros,
  EntidadResumenAportesDTO,
  EntidadResumenConsolidadoDTO,
  EntidadResumenEstadoDTO,
  EntidadResumenPrestamosDTO,
} from '../model/entidad-dashboard';
import { PadronParticipeDTO, PadronParticipeFiltros } from '../model/padron-participe';
import { ServiciosCrd } from './ws-crd';
import { usuarioSesion } from '../../../shared/services/usuario-sesion';
import { mensajeDeError } from '../../../shared/utils/mensaje-error.util';

@Injectable({
  providedIn: 'root'
})
export class EntidadService {

  httpOptions = {
    headers: new HttpHeaders({ 'Content-Type': 'application/json' })
  };

  constructor(
    private http: HttpClient
  ) { }

  getAll(): Observable<Entidad[] | null> {
    const wsGetById = '/getAll';
    const url = `${ServiciosCrd.RS_ENTD}${wsGetById}`;
    return this.http.get<Entidad[]>(url).pipe(
      catchError(this.handleError)
    );
  }

  getById(id: string): Observable<Entidad | null> {
    const wsGetById = '/getId/';
    const url = `${ServiciosCrd.RS_ENTD}${wsGetById}${id}`;
    return this.http.get<Entidad>(url).pipe(
      catchError(this.handleError)
    );
  }

  getCoincidencias(nombre: string): Observable<Entidad[] | null> {
    const wsGetById = '/getCoincidencias/';
    const url = `${ServiciosCrd.RS_ENTD}${wsGetById}${nombre}`;
    return this.http.get<Entidad[]>(url).pipe(
      catchError(this.handleError)
    );
  }

  getByNombrePetro35(nombre: string): Observable<Entidad[] | null> {
    const wsGetById = '/getByNombrePetro35/';
    const url = `${ServiciosCrd.RS_ENTD}${wsGetById}${nombre}`;
    return this.http.get<Entidad[]>(url).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * POST: add new record.
   *
   * `usuario` (opcional): el backend sella `usuarioModificacion`/`fechaModificacion` de ENTD con
   * este valor en la misma transacción (pedido 9). Sin él, el guardado funciona igual pero la
   * "última actualización" queda sin usuario.
   */
  add(datos: any, usuario?: string): Observable<Entidad | null> {
    return this.http.post<Entidad>(ServiciosCrd.RS_ENTD, datos, { ...this.httpOptions, params: this.paramsUsuario(usuario) }).pipe(
      catchError(this.handleError)
    );
  }

  /** Estados del partícipe que se pueden poner a mano (los que no tienen funcionalidad propia). Vacío = no se ofrece el cambio. */
  estadosManuales(): Observable<{ codigo: number; nombre: string }[]> {
    return this.http
      .get<{ codigo: number; nombre: string }[]>(`${ServiciosCrd.RS_ENTD}/estadosManuales`)
      .pipe(catchError(() => of([])));
  }

  /** POST: cambia el estado a uno manual. 409 ESTADO_NO_MANUAL y 400 llegan como texto del BE (se rechaza con el mensaje). */
  cambiarEstadoManual(id: number, cuerpo: { idEstado: number; motivo: string; usuario: string }): Observable<Entidad> {
    return this.http
      .post<Entidad>(`${ServiciosCrd.RS_ENTD}/${id}/cambiarEstadoManual`, cuerpo, this.httpOptions)
      .pipe(catchError((e) => throwError(() => mensajeDeError(e, 'No se pudo cambiar el estado del partícipe.'))));
  }

  /** PUT: update record. `usuario` (opcional): ver `add()`. */
  update(datos: any, usuario?: string): Observable<Entidad | null> {
    return this.http.put<Entidad>(ServiciosCrd.RS_ENTD, datos, { ...this.httpOptions, params: this.paramsUsuario(usuario) }).pipe(
      catchError(this.handleError)
    );
  }

  private paramsUsuario(usuario?: string): HttpParams {
    // U-2: el backend exige el usuario (sellarActualizacion). Siempre el de la sesión; el parámetro
    // `usuario` se conserva por compatibilidad con los llamadores pero ya no se usa.
    return new HttpParams().set('usuario', usuarioSesion());
  }

  selectByCriteria(datos: any): Observable<Entidad[] | null> {
    const wsEndpoint = '/selectByCriteria/';
    const url = `${ServiciosCrd.RS_ENTD}${wsEndpoint}`;
    return this.http.post<any>(url, datos, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }

  private buildDashboardParams(filtros?: EntidadDashboardFiltros): HttpParams {
    let params = new HttpParams();

    if (filtros?.estados) {
      params = params.set('estados', filtros.estados);
    }

    return params;
  }

  getResumenPorEstado(filtros?: EntidadDashboardFiltros): Observable<EntidadResumenEstadoDTO[] | null> {
    const url = `${ServiciosCrd.RS_ENTD}/resumen-por-estado`;
    return this.http.get<EntidadResumenEstadoDTO[]>(url, { params: this.buildDashboardParams(filtros) }).pipe(
      catchError(this.handleError)
    );
  }

  getResumenPrestamosPorEstado(filtros?: EntidadDashboardFiltros): Observable<EntidadResumenPrestamosDTO[] | null> {
    const url = `${ServiciosCrd.RS_ENTD}/resumen-prestamos-por-estado`;
    return this.http.get<EntidadResumenPrestamosDTO[]>(url, { params: this.buildDashboardParams(filtros) }).pipe(
      catchError(this.handleError)
    );
  }

  getResumenAportesPorEstado(filtros?: EntidadDashboardFiltros): Observable<EntidadResumenAportesDTO[] | null> {
    const url = `${ServiciosCrd.RS_ENTD}/resumen-aportes-por-estado`;
    return this.http.get<EntidadResumenAportesDTO[]>(url, { params: this.buildDashboardParams(filtros) }).pipe(
      catchError(this.handleError)
    );
  }

  getResumenConsolidadoPorEstado(
    filtros?: EntidadDashboardFiltros,
  ): Observable<EntidadResumenConsolidadoDTO[] | null> {
    const url = `${ServiciosCrd.RS_ENTD}/resumen-consolidado-por-estado`;
    return this.http
      .get<EntidadResumenConsolidadoDTO[]>(url, { params: this.buildDashboardParams(filtros) })
      .pipe(catchError(this.handleError));
  }

  /** GET: padrón de partícipes elegibles (reporte) */
  getPadronParticipes(filtros?: PadronParticipeFiltros): Observable<PadronParticipeDTO[] | null> {
    let params = new HttpParams();
    if (filtros?.fechaEjecucion) {
      params = params.set('fechaEjecucion', filtros.fechaEjecucion);
    }
    if (filtros?.calidadId != null) {
      params = params.set('calidadId', filtros.calidadId);
    }
    if (filtros?.minimoAportes != null) {
      params = params.set('minimoAportes', filtros.minimoAportes);
    }

    const url = `${ServiciosCrd.RS_ENTD}/padron-participes`;
    return this.http.get<PadronParticipeDTO[]>(url, { params }).pipe(
      catchError(this.handleError)
    );
  }

  /** DELETE */
  delete(id: any): Observable<Entidad | null> {
    const wsEndpoint = '/' + id;
    const url = `${ServiciosCrd.RS_ENTD}${wsEndpoint}`;
    return this.http.delete<Entidad>(url, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }

  private handleError(error: HttpErrorResponse): Observable<null> {
    if (+error.status === 200) {
      return of(null);
    } else {
      return throwError(() => error.error);
    }
  }
}
