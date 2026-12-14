import { HttpHeaders, HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, of, throwError } from 'rxjs';
import { Contrato } from '../model/contrato';
import { ContratoPorEntidadDTO, InactivarContratoRequest } from '../model/vigencia-contrato';
import { ServiciosCrd } from './ws-crd';

@Injectable({
  providedIn: 'root'
})
export class ContratoService {

  httpOptions = {
    headers: new HttpHeaders({ 'Content-Type': 'application/json' })
  };

  constructor(
    private http: HttpClient
  ) { }

  getAll(): Observable<Contrato[] | null> {
    const wsGetById = '/getAll';
    const url = `${ServiciosCrd.RS_CNTR}${wsGetById}`;
    return this.http.get<Contrato[]>(url).pipe(
      catchError(this.handleError)
    );
  }

  getById(id: string): Observable<Contrato | null> {
    const wsGetById = '/getId/';
    const url = `${ServiciosCrd.RS_CNTR}${wsGetById}${id}`;
    return this.http.get<Contrato>(url).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * El contrato con sus vigencias, en CUALQUIER estado (`porEntidad` solo devuelve el activo). Sin `catchError`:
   * el 404 llega como texto y `mensajeDeError` lo saca del `HttpErrorResponse`.
   */
  conVigencias(idContrato: number): Observable<ContratoPorEntidadDTO> {
    return this.http.get<ContratoPorEntidadDTO>(`${ServiciosCrd.RS_CNTR}/conVigencias/${idContrato}`);
  }

  /** Inactiva el contrato y cierra sus vigencias abiertas. Errores `{exito:false, error, mensaje}`: mostrar `mensaje`. */
  inactivar(idContrato: number, datos: InactivarContratoRequest): Observable<Contrato> {
    return this.http.put<Contrato>(`${ServiciosCrd.RS_CNTR}/${idContrato}/inactivar`, datos, this.httpOptions);
  }

  /** POST: add new record */
  add(datos: any): Observable<Contrato | null> {
    return this.http.post<Contrato>(ServiciosCrd.RS_CNTR, datos, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }

  /** PUT: update record */
  update(datos: any): Observable<Contrato | null> {
    return this.http.put<Contrato>(ServiciosCrd.RS_CNTR, datos, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }

  selectByCriteria(datos: any): Observable<Contrato[] | null> {
    const wsEndpoint = '/selectByCriteria/';
    const url = `${ServiciosCrd.RS_CNTR}${wsEndpoint}`;
    return this.http.post<any>(url, datos, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }

  /** DELETE: delete record */
  delete(id: any): Observable<Contrato | null> {
    const wsGetById = '/' + id;
    const url = `${ServiciosCrd.RS_CNTR}${wsGetById}`;
    return this.http.delete<Contrato>(url, this.httpOptions).pipe(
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
