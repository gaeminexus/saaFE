import { HttpHeaders, HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';
import { CentroCosto } from '../model/centro-costo';
import { ServiciosCnt } from './ws-cnt';

@Injectable({
  providedIn: 'root'
})
export class CentroCostoService {

  httpOptions = {
    headers: new HttpHeaders({ 'Content-Type': 'application/json' })
  };

  constructor(
    private http: HttpClient
  ) { }

  getAll(): Observable<CentroCosto[] | null> {
    const wsGetById = '/getAll';
    const url = `${ServiciosCnt.RS_CNCS}${wsGetById}`;
    return this.http.get<CentroCosto[]>(url).pipe(
      catchError(this.handleError)
    );
  }

  /**
   * N-8: ¿el backend exige centro de costo? (`GET /cncs/obligatorio` → `{obligatorio: boolean}`, la propiedad
   * `saa.cxp.centroCostoObligatorio`). Una sola propiedad gobierna compras, gastos y asiento manual.
   * Si la lectura falla se trata como `false`: no se bloquea la operación por un fallo de lectura, y el backend
   * sigue siendo la última palabra cuando la propiedad está encendida.
   */
  obligatorio(): Observable<boolean> {
    return this.http.get<{ obligatorio?: boolean }>(`${ServiciosCnt.RS_CNCS}/obligatorio`).pipe(
      map((r) => r?.obligatorio === true),
      catchError(() => of(false)),
    );
  }

  getById(id: string): Observable<CentroCosto | null> {
    const wsGetById = '/getId/';
    const url = `${ServiciosCnt.RS_CNCS}${wsGetById}${id}`;
    return this.http.get<CentroCosto>(url).pipe(
      catchError(this.handleError)
    );
  }

  /** POST: add a new sesion to the server */
  add(datos: any): Observable<CentroCosto | null> {
    return this.http.post<CentroCosto>(ServiciosCnt.RS_CNCS, datos, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }

  /** POST: add a new sesion to the server */
  update(datos: any): Observable<CentroCosto | null> {
    return this.http.put<CentroCosto>(ServiciosCnt.RS_CNCS, datos, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }

  selectByCriteria(datos: any): Observable<CentroCosto[] | null> {
    const wsGetById = '/selectByCriteria/';
    const url = `${ServiciosCnt.RS_CNCS}${wsGetById}`;
    return this.http.post<any>(url, datos, this.httpOptions).pipe(
      catchError(this.handleError)
    );
  }

  /** DELETE: add a new sesion to the server */
  delete(datos: any): Observable<CentroCosto | null> {
    const wsGetById = '/' + datos;
    const url = `${ServiciosCnt.RS_CNCS}${wsGetById}`;
    return this.http.delete<CentroCosto>(url, this.httpOptions).pipe(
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
