import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, from, switchMap, throwError } from 'rxjs';

import { ServiciosCxc } from '../../cxc/service/ws-cxc';
import { ServiciosCxp } from './ws-cxp';

export type ModuloReporteDocumentos = 'cxp' | 'cxc';
export type EstadoReporteDocumentos = 'TODOS' | 'CON_SALDO' | 'PAGADOS';
export type FormatoReporteDocumentos = 'PDF' | 'EXCEL';

export interface FiltroReporteDocumentos {
  idEmpresa: number;
  /** Fechas siempre como yyyy-MM-dd; `desde`/`hasta` son por fecha de emisión. */
  desde: string;
  hasta: string;
  idTitular?: number | null;
  estado: EstadoReporteDocumentos;
  /** Vacío = saldos a hoy. */
  corte?: string | null;
  formato: FormatoReporteDocumentos;
  /** Sale como «Generado por» en el PDF. */
  idUsuario?: number | null;
}

/** Reporte de documentos por proveedor (CXP, `/aplp`) o por cliente (CXC, `/aplc`): el BE devuelve el archivo. */
@Injectable({ providedIn: 'root' })
export class ReporteDocumentosService {
  private http = inject(HttpClient);

  /** El error llega como Blob (por `responseType`): se lee y se entrega solo el mensaje del servidor. */
  descargar(modulo: ModuloReporteDocumentos, f: FiltroReporteDocumentos): Observable<Blob> {
    const base = modulo === 'cxp' ? ServiciosCxp.RS_APLP : ServiciosCxc.RS_APLC;
    let params = new HttpParams()
      .set('idEmpresa', String(f.idEmpresa))
      .set('desde', f.desde)
      .set('hasta', f.hasta)
      .set('estado', f.estado)
      .set('formato', f.formato);
    if (f.idTitular) params = params.set('idTitular', String(f.idTitular));
    if (f.corte) params = params.set('corte', f.corte);
    if (f.idUsuario != null) params = params.set('idUsuario', String(f.idUsuario));

    return this.http.get(`${base}/reporteDocumentos`, { params, responseType: 'blob' }).pipe(
      catchError((e: HttpErrorResponse) =>
        from(e.error instanceof Blob ? e.error.text() : Promise.resolve('')).pipe(
          switchMap((texto) => {
            let mensaje = texto.trim();
            try {
              mensaje = JSON.parse(mensaje)?.mensaje ?? mensaje;
            } catch {
              /* texto plano */
            }
            if (!mensaje || mensaje.startsWith('<') || mensaje.startsWith('{')) mensaje = `No se pudo generar el reporte (error ${e.status}).`;
            return throwError(() => mensaje);
          }),
        ),
      ),
    );
  }
}
