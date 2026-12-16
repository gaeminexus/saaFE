import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { PendienteALaFecha } from '../model/pagos/pendiente-a-la-fecha';
import { ServiciosCrd } from './ws-crd';

@Injectable({ providedIn: 'root' })
export class PendienteALaFechaService {
  private http = inject(HttpClient);

  /**
   * Pendiente del préstamo con la mora a `fecha` (`yyyy-MM-dd`). Sin `catchError` a propósito: un
   * fallo tiene que llegar a la pantalla como error, nunca como un monto en cero ni como «al día».
   */
  consultar(idPrestamo: number, fecha: string): Observable<PendienteALaFecha> {
    const params = new HttpParams().set('fecha', fecha);
    return this.http
      .get<unknown>(`${ServiciosCrd.RS_PRST}/pendienteALaFecha/${idPrestamo}`, { params })
      .pipe(map((cuerpo) => this.validar(cuerpo)));
  }

  private validar(cuerpo: unknown): PendienteALaFecha {
    const r = cuerpo as Partial<PendienteALaFecha> | null;
    if (
      !r ||
      !Number.isFinite(r.vencidoAntesDelMes) ||
      !Number.isFinite(r.alDiaHastaFinDeMes) ||
      !Number.isFinite(r.totalPendiente) ||
      !Array.isArray(r.cuotas) ||
      !r.cuotas.every((c) => c?.idDetalle != null && Number.isFinite(c.total))
    ) {
      throw new Error('El servidor devolvió una respuesta que la pantalla no reconoce.');
    }
    return r as PendienteALaFecha;
  }
}
