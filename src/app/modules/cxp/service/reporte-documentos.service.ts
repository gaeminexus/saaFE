import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, from, switchMap, throwError } from 'rxjs';

import { RespuestaConsultaDocumentos } from '../model/consulta-documentos';
import { ServiciosCxc } from '../../cxc/service/ws-cxc';
import { ServiciosCxp } from './ws-cxp';

export type ModuloReporteDocumentos = 'cxp' | 'cxc';
export type EstadoReporteDocumentos = 'TODOS' | 'CON_SALDO' | 'PAGADOS';
export type FormatoReporteDocumentos = 'PDF' | 'EXCEL';

export interface FiltroReporteDocumentos {
  idEmpresa: number;
  /**
   * Fechas siempre como yyyy-MM-dd; `desde`/`hasta` son por fecha de emisión. Opcionales solo cuando
   * hay `idTitular` (el backend arranca en el primer documento y termina hoy); vacías no se envían.
   */
  desde?: string | null;
  hasta?: string | null;
  idTitular?: number | null;
  estado: EstadoReporteDocumentos;
  /** Vacío = saldos a hoy. */
  corte?: string | null;
  formato: FormatoReporteDocumentos;
  /** Sale como «Generado por» en el PDF. */
  idUsuario?: number | null;
}

/** Reporte de documentos por proveedor (CXP, `/aplp`) o por cliente (CXC, `/aplc`): datos para pantalla o archivo. */
@Injectable({ providedIn: 'root' })
export class ReporteDocumentosService {
  private http = inject(HttpClient);

  /** Los mismos filtros de la descarga, pero la información llega como datos para mostrarla en pantalla. */
  consultar(modulo: ModuloReporteDocumentos, f: Omit<FiltroReporteDocumentos, 'formato'>): Observable<RespuestaConsultaDocumentos> {
    return this.http
      .get<RespuestaConsultaDocumentos>(`${this.base(modulo)}/consultaDocumentos`, { params: this.parametros(f) })
      .pipe(catchError((e: HttpErrorResponse) => this.error(e, 'No se pudo consultar')));
  }

  descargar(modulo: ModuloReporteDocumentos, f: FiltroReporteDocumentos): Observable<Blob> {
    const params = this.parametros(f).set('formato', f.formato);
    return this.http
      .get(`${this.base(modulo)}/reporteDocumentos`, { params, responseType: 'blob' })
      .pipe(catchError((e: HttpErrorResponse) => this.error(e, 'No se pudo generar el reporte')));
  }

  private base(modulo: ModuloReporteDocumentos): string {
    return modulo === 'cxp' ? ServiciosCxp.RS_APLP : ServiciosCxc.RS_APLC;
  }

  private parametros(f: Omit<FiltroReporteDocumentos, 'formato'>): HttpParams {
    let params = new HttpParams()
      .set('idEmpresa', String(f.idEmpresa))
      .set('estado', f.estado);
    if (f.desde) params = params.set('desde', f.desde);
    if (f.hasta) params = params.set('hasta', f.hasta);
    if (f.idTitular) params = params.set('idTitular', String(f.idTitular));
    if (f.corte) params = params.set('corte', f.corte);
    if (f.idUsuario != null) params = params.set('idUsuario', String(f.idUsuario));
    return params;
  }

  /** Entrega solo el mensaje del servidor. En la descarga el error llega como Blob (por `responseType`); en la consulta, ya leído. */
  private error(e: HttpErrorResponse, porDefecto: string): Observable<never> {
    const cuerpo: unknown = e.error;
    const leido =
      cuerpo instanceof Blob
        ? cuerpo.text()
        : Promise.resolve(typeof cuerpo === 'string' ? cuerpo : ((cuerpo as { mensaje?: string } | null)?.mensaje ?? ''));
    return from(leido).pipe(
      switchMap((texto) => {
        let mensaje = texto.trim();
        try {
          mensaje = JSON.parse(mensaje)?.mensaje ?? mensaje;
        } catch {
          /* texto plano */
        }
        if (!mensaje || mensaje.startsWith('<') || mensaje.startsWith('{')) mensaje = `${porDefecto} (error ${e.status}).`;
        return throwError(() => mensaje);
      }),
    );
  }
}
