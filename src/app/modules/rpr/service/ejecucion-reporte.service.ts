import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, of, throwError } from 'rxjs';
import { DatosBusqueda } from '../../../shared/model/datos-busqueda/datos-busqueda';
import { EjecucionReporte } from '../model/ejecucion-reporte';
import { ObservacionValidacionG } from '../model/observacion-validacion-g';
import { ResultadoFaltantesG } from '../model/resultado-faltantes-g';
import { ServiciosRpr } from './ws-rpr';

/** Payload para ejecutar la generación de reportes G40-G51 */
export interface EjecutarReporteRequest {
  mes: number;
  anio: number;
  usuario: string;
  /**
   * C15/I-6: true = crear una ejecución nueva aunque el mes ya tenga una (regenerar las G de un mes
   * re-procesado). El backend sigue exigiendo el mes cerrado (`REPORTE_MES_NO_CERRADO`, 400).
   */
  regenerar?: boolean;
}

/**
 * Respuesta cuando los reportes ya estaban generados (HTTP 200 con mensaje).
 * estado EJRC: 1=En proceso | 2=Con novedades | 3=Completo | 4=Con errores de validación
 * tipoEjecucion: 1=Inicial | 2=Corrección
 */
export type EjecutarReporteResponse = EjecucionReporte | { mensaje: string };

@Injectable({
  providedIn: 'root',
})
export class EjecucionReporteService {
  httpOptions = {
    headers: new HttpHeaders({ 'Content-Type': 'application/json' }),
  };

  constructor(private http: HttpClient) {}

  getAll(): Observable<EjecucionReporte[] | null> {
    const url = `${ServiciosRpr.RS_EJRC}/getAll`;
    return this.http.get<EjecucionReporte[]>(url).pipe(catchError(this.handleError));
  }

  getById(id: number): Observable<EjecucionReporte | null> {
    const url = `${ServiciosRpr.RS_EJRC}/getId/${id}`;
    return this.http.get<EjecucionReporte>(url).pipe(catchError(this.handleError));
  }

  getByMesAnio(mes: number, anio: number): Observable<EjecucionReporte[] | null> {
    const url = `${ServiciosRpr.RS_EJRC}/getByMesAnio/${mes}/${anio}`;
    return this.http.get<EjecucionReporte[]>(url).pipe(catchError(this.handleError));
  }

  add(datos: EjecucionReporte): Observable<EjecucionReporte | null> {
    return this.http
      .post<EjecucionReporte>(ServiciosRpr.RS_EJRC, datos, this.httpOptions)
      .pipe(catchError(this.handleError));
  }

  update(datos: EjecucionReporte): Observable<EjecucionReporte | null> {
    return this.http
      .put<EjecucionReporte>(ServiciosRpr.RS_EJRC, datos, this.httpOptions)
      .pipe(catchError(this.handleError));
  }

  delete(id: number): Observable<EjecucionReporte | null> {
    const url = `${ServiciosRpr.RS_EJRC}/${id}`;
    return this.http
      .delete<EjecucionReporte>(url, this.httpOptions)
      .pipe(catchError(this.handleError));
  }

  selectByCriteria(criterios: DatosBusqueda[]): Observable<EjecucionReporte[] | null> {
    const url = `${ServiciosRpr.RS_EJRC}/selectByCriteria`;
    return this.http
      .post<EjecucionReporte[]>(url, criterios, this.httpOptions)
      .pipe(catchError(this.handleError));
  }

  /**
   * Validación previa de las G40–G51 de una ejecución (`GET /ejrc/validar/{codigo}`). Una lista vacía es
   * «sin observaciones».
   *
   * A propósito NO pasa por `handleError`: ese helper convierte un HTTP 200 con cuerpo ilegible en `null`, y
   * aquí `null`/error nunca puede leerse como «sin observaciones». Cualquier fallo se propaga; la pantalla
   * trata la validación como desconocida y la descarga sale preliminar.
   */
  validar(codigo: number): Observable<ObservacionValidacionG[]> {
    const url = `${ServiciosRpr.RS_EJRC}/validar/${codigo}`;
    return this.http.get<ObservacionValidacionG[]>(url);
  }

  /**
   * Datos faltantes de la ficha de los partícipes de una ejecución (`GET /ejrc/faltantes/{codigo}`, L-6).
   * Una lista vacía (`faltantes: []`) es que no falta nada.
   *
   * Igual que `validar`: NO pasa por `handleError` (un 200 ilegible no puede volverse `null` = «sin
   * faltantes»). Cualquier fallo se propaga y la pantalla lo muestra como «no disponible».
   */
  faltantes(codigo: number): Observable<ResultadoFaltantesG> {
    const url = `${ServiciosRpr.RS_EJRC}/faltantes/${codigo}`;
    return this.http.get<ResultadoFaltantesG>(url);
  }

  /**
   * Ejecuta la generación de reportes G40-G51 para el mes/año indicado.
   *
   * Respuestas posibles (todas HTTP 200):
   *  - EjecucionReporte: estado 1=En proceso | 2=Con novedades | 3=Completo | 4=Con errores de validación
   *  - { mensaje: string }: ya estaban todos generados correctamente
   *
   * Si estado=2 volver a llamar con el mismo mes/anio para re-ejecutar
   * solo los G fallidos; los que ya están OK no se reprocesen.
   */
  ejecutar(request: EjecutarReporteRequest): Observable<EjecutarReporteResponse | null> {
    const url = `${ServiciosRpr.RS_EJRC}/ejecutar`;
    return this.http
      .post<EjecutarReporteResponse>(url, request, this.httpOptions)
      .pipe(catchError(this.handleError));
  }

  private handleError(error: HttpErrorResponse | any): Observable<null> {
    if (error && +error.status === 200) {
      return of(null);
    }
    return throwError(() => error ?? { message: 'Error desconocido' });
  }
}
