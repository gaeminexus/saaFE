import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, of, throwError } from 'rxjs';
import { DocumentoCxp, RespuestaNoAceptar, RespuestaRevertirNoAceptado } from '../model/documento-cxp';
import { ServiciosCxp } from './ws-cxp';
import { idUsuarioSesionObligatorio } from '../../../shared/services/usuario-sesion';

@Injectable({ providedIn: 'root' })
export class DocumentoCxpService {

  private httpOptions = { headers: new HttpHeaders({ 'Content-Type': 'application/json' }) };

  constructor(private http: HttpClient) {}

  getAll(): Observable<DocumentoCxp[] | null> {
    return this.http.get<DocumentoCxp[]>(`${ServiciosCxp.RS_DCXP}/getAll`).pipe(catchError(this.handleError));
  }

  getById(id: number): Observable<DocumentoCxp | null> {
    return this.http.get<DocumentoCxp>(`${ServiciosCxp.RS_DCXP}/getId/${id}`).pipe(catchError(this.handleError));
  }

  getByEmpresa(idEmpresa: number): Observable<DocumentoCxp[] | null> {
    return this.http.get<DocumentoCxp[]>(`${ServiciosCxp.RS_DCXP}/getByEmpresa/${idEmpresa}`).pipe(catchError(this.handleError));
  }

  getByEmpresaEstado(idEmpresa: number, estado: number): Observable<DocumentoCxp[] | null> {
    return this.http.get<DocumentoCxp[]>(`${ServiciosCxp.RS_DCXP}/getByEmpresaEstado/${idEmpresa}/${estado}`).pipe(catchError(this.handleError));
  }

  getByEmpresaPeriodo(idEmpresa: number, idPeriodo: number): Observable<DocumentoCxp[] | null> {
    return this.http.get<DocumentoCxp[]>(`${ServiciosCxp.RS_DCXP}/getByEmpresaPeriodo/${idEmpresa}/${idPeriodo}`).pipe(catchError(this.handleError));
  }

  getByEmpresaPeriodoEstado(idEmpresa: number, idPeriodo: number, estado: number): Observable<DocumentoCxp[] | null> {
    return this.http.get<DocumentoCxp[]>(`${ServiciosCxp.RS_DCXP}/getByEmpresaPeriodoEstado/${idEmpresa}/${idPeriodo}/${estado}`).pipe(catchError(this.handleError));
  }

  novedadesPendientes(idEmpresa: number): Observable<DocumentoCxp[] | null> {
    return this.http.get<DocumentoCxp[]>(`${ServiciosCxp.RS_DCXP}/novedadesPendientes/${idEmpresa}`).pipe(catchError(this.handleError));
  }

  add(item: DocumentoCxp): Observable<DocumentoCxp | null> {
    return this.http.post<DocumentoCxp>(`${ServiciosCxp.RS_DCXP}/add`, item, this.httpOptions).pipe(catchError(this.handleError));
  }

  update(item: DocumentoCxp): Observable<DocumentoCxp | null> {
    return this.http.put<DocumentoCxp>(`${ServiciosCxp.RS_DCXP}/update`, item, this.httpOptions).pipe(catchError(this.handleError));
  }

  selectByCriteria(criteria: any[]): Observable<DocumentoCxp[] | null> {
    return this.http.post<DocumentoCxp[]>(`${ServiciosCxp.RS_DCXP}/selectByCriteria`, criteria, this.httpOptions).pipe(catchError(this.handleError));
  }

  /**
   * Lote #21 — POST /dcxp/noAceptar. Un documento que no se puede marcar NO falla el lote: vuelve en `omitidos` con la razón.
   * 409 `{error}` si falta el motivo (obligatorio, hasta 500) o los ids; 400 sin usuario válido.
   */
  noAceptar(ids: number[], motivo: string): Observable<RespuestaNoAceptar | null> {
    return this.http.post<RespuestaNoAceptar>(`${ServiciosCxp.RS_DCXP}/noAceptar`, { ids, motivo, idUsuario: idUsuarioSesionObligatorio() }, this.httpOptions)
      .pipe(catchError(this.handleError));
  }

  /** Lote #21 — POST /dcxp/revertirNoAceptado/{id}. 409 si el documento no está en estado 8. */
  revertirNoAceptado(id: number): Observable<RespuestaRevertirNoAceptado | null> {
    return this.http.post<RespuestaRevertirNoAceptado>(`${ServiciosCxp.RS_DCXP}/revertirNoAceptado/${id}`, { idUsuario: idUsuarioSesionObligatorio() }, this.httpOptions)
      .pipe(catchError(this.handleError));
  }

  delete(id: number): Observable<any> {
    return this.http.delete<any>(`${ServiciosCxp.RS_DCXP}/delete/${id}`).pipe(catchError(this.handleError));
  }

  private handleError(error: HttpErrorResponse): Observable<null> {
    if (+error.status === 200) { return of(null); }
    return throwError(() => error.error);
  }
}
