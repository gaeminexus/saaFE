import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, throwError } from 'rxjs';

import { mensajeDeError } from '../../../shared/utils/mensaje-error.util';
import { FilaDescuentoIndebido, SolicitudMarcarDescuentoIndebido } from '../model/descuento-indebido';
import { ServiciosCrd } from './ws-crd';

/**
 * D18 — descuento indebido / pago de más de una carga (`/crar/descuentoIndebido`). Los errores (409 propiedad apagada, ya
 * marcada, valor sobre lo descontado, falta la línea 62/63; 400 usuario inválido) llegan como TEXTO listo para mostrar.
 */
@Injectable({ providedIn: 'root' })
export class DescuentoIndebidoService {
  private http = inject(HttpClient);
  private httpOptions = { headers: new HttpHeaders({ 'Content-Type': 'application/json' }) };

  /** Solo lectura. `todas=true` incluye las filas descontadas aunque no tengan nada indebido que marcar. */
  listar(idCarga: number, todas: boolean): Observable<FilaDescuentoIndebido[]> {
    const params = new HttpParams().set('todas', String(todas));
    return this.http
      .get<FilaDescuentoIndebido[]>(`${ServiciosCrd.RS_CRAR}/descuentoIndebido/${idCarga}`, { params })
      .pipe(catchError((e) => throwError(() => mensajeDeError(e, 'No se pudo cargar el descuento indebido de la carga.'))));
  }

  /** Marca la fila y devuelve la fila con su asiento. */
  marcar(solicitud: SolicitudMarcarDescuentoIndebido): Observable<FilaDescuentoIndebido> {
    return this.http
      .post<FilaDescuentoIndebido>(`${ServiciosCrd.RS_CRAR}/descuentoIndebido/marcar`, solicitud, this.httpOptions)
      .pipe(catchError((e) => throwError(() => mensajeDeError(e, 'No se pudo marcar la fila.'))));
  }
}
