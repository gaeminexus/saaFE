import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, throwError } from 'rxjs';

import { mensajeDeError } from '../../../shared/utils/mensaje-error.util';
import { VistaPreviaReverso } from '../model/reverso-cascada';
import { ServiciosCrd } from './ws-crd';

const MENSAJE_POR_DEFECTO = 'No se pudo cargar la vista previa de eventos posteriores.';

/**
 * D11/D16 fase 1 — vistas previas informativas. El error se entrega ya como texto (`mensajeDeError`): la pantalla lo
 * muestra en la propia sección y NO bloquea la acción que acompaña (anular / abonar).
 */
@Injectable({ providedIn: 'root' })
export class ReversoCascadaService {
  private http = inject(HttpClient);

  /** Eventos posteriores que se verían afectados al anular `idEvento`. */
  vistaPreviaAnulacion(idEvento: number, idEmpresa: number): Observable<VistaPreviaReverso> {
    const params = new HttpParams().set('idEmpresa', String(idEmpresa));
    return this.http
      .get<VistaPreviaReverso>(`${ServiciosCrd.RS_PRST}/reversoCascada/vistaPrevia/${idEvento}`, { params })
      .pipe(catchError((e) => throwError(() => mensajeDeError(e, MENSAJE_POR_DEFECTO))));
  }

  /** Eventos posteriores a `fecha` (`yyyy-MM-dd`) que un abono a capital de ese día reordenaría. */
  vistaPreviaAbono(idPrestamo: number, fecha: string, idEmpresa: number): Observable<VistaPreviaReverso> {
    const params = new HttpParams().set('fecha', fecha).set('idEmpresa', String(idEmpresa));
    return this.http
      .get<VistaPreviaReverso>(`${ServiciosCrd.RS_PRST}/abono/vistaPreviaPosteriores/${idPrestamo}`, { params })
      .pipe(catchError((e) => throwError(() => mensajeDeError(e, MENSAJE_POR_DEFECTO))));
  }
}
