import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, throwError } from 'rxjs';

import { mensajeDeError } from '../../../shared/utils/mensaje-error.util';
import { usuarioSesion } from '../../../shared/services/usuario-sesion';
import { ResultadoRecuperoPagoIndebido, SolicitudRecuperoPagoIndebido } from '../model/recupero-pago-indebido';
import { ServiciosCrd } from './ws-crd';

/**
 * N-6b (D-251) — `POST /aprt/recuperarPagoIndebido`. Contrato: docs/crd/API-RECUPERO-PAGO-INDEBIDO.md. Los errores de negocio llegan como
 * 400 con texto plano (p. ej. `SALDO_APORTES_INSUFICIENTE` con los dos saldos) y se propagan como texto para mostrarlos tal cual.
 */
@Injectable({ providedIn: 'root' })
export class RecuperoPagoIndebidoService {
  private http = inject(HttpClient);

  /** El usuario es siempre el de la sesión (si no hay, `usuarioSesion()` lanza y no se llama). */
  recuperar(datos: Omit<SolicitudRecuperoPagoIndebido, 'usuario'>): Observable<ResultadoRecuperoPagoIndebido> {
    const solicitud: SolicitudRecuperoPagoIndebido = { ...datos, usuario: usuarioSesion() };
    return this.http
      .post<ResultadoRecuperoPagoIndebido>(`${ServiciosCrd.RS_APRT}/recuperarPagoIndebido`, solicitud)
      .pipe(
        catchError((e: HttpErrorResponse) => throwError(() => mensajeDeError(e, 'No se pudo recuperar el pago indebido.'))),
      );
  }
}
