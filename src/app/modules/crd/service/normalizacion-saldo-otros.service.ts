import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, throwError } from 'rxjs';

import { mensajeDeError } from '../../../shared/utils/mensaje-error.util';
import { usuarioSesion } from '../../../shared/services/usuario-sesion';
import { ResultadoNormalizacionSaldoOtros } from '../model/normalizacion-saldo-otros';
import { ServiciosCrd } from './ws-crd';

/**
 * N-5 — normaliza el `DTPRSLOT` sin respaldo (el bloqueo C35 del cierre de cartera) y lo revierte por préstamo.
 * Contrato: docs/crd/API-NORMALIZAR-SALDO-OTROS.md. Los errores de negocio llegan como 400 con texto plano; se propagan como
 * texto (`mensajeDeError` lo maneja) para mostrarlos tal cual. `simular` por defecto es true en el backend: aquí siempre se manda explícito.
 */
@Injectable({ providedIn: 'root' })
export class NormalizacionSaldoOtrosService {
  private http = inject(HttpClient);
  private readonly base = ServiciosCrd.RS_PRST;

  /** POST /prst/normalizarSaldoOtros — `simular=true` lista; `false` aplica (exige motivo y la cartera del mes abierta). */
  normalizar(idEmpresa: number, anio: number, mes: number, simular: boolean, motivo?: string): Observable<ResultadoNormalizacionSaldoOtros> {
    let params = new HttpParams()
      .set('idEmpresa', idEmpresa)
      .set('anio', anio)
      .set('mes', mes)
      .set('usuario', usuarioSesion())
      .set('simular', simular);
    if (motivo?.trim()) params = params.set('motivo', motivo.trim());
    return this.http
      .post<ResultadoNormalizacionSaldoOtros>(`${this.base}/normalizarSaldoOtros`, null, { params })
      .pipe(catchError(this.aTexto));
  }

  /** POST /prst/reversarNormalizacionSaldoOtros — por préstamo; las cuotas que no se restauran vienen en `omitidas`. */
  reversar(idEmpresa: number, idPrestamo: number, simular: boolean, motivo?: string): Observable<ResultadoNormalizacionSaldoOtros> {
    let params = new HttpParams()
      .set('idEmpresa', idEmpresa)
      .set('idPrestamo', idPrestamo)
      .set('usuario', usuarioSesion())
      .set('simular', simular);
    if (motivo?.trim()) params = params.set('motivo', motivo.trim());
    return this.http
      .post<ResultadoNormalizacionSaldoOtros>(`${this.base}/reversarNormalizacionSaldoOtros`, null, { params })
      .pipe(catchError(this.aTexto));
  }

  private aTexto = (error: HttpErrorResponse): Observable<never> =>
    throwError(() => mensajeDeError(error, 'No se pudo completar la operación.'));
}
