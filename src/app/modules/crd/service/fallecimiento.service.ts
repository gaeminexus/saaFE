import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, throwError } from 'rxjs';

import { mensajeDeError } from '../../../shared/utils/mensaje-error.util';
import {
  DescuentosPostDeceso,
  FilaDsflPendiente,
  PreviaDesgravamen,
  RegistroDsfl,
  SolicitudDesgravamen,
  SolicitudPostDeceso,
} from '../model/fallecimiento';
import { ServiciosCrd } from './ws-crd';

/**
 * Desgravamen por fallecimiento (DSFL tipo 1) y devolución de lo descontado después del deceso (DSFL tipo 2). Los errores de
 * negocio (409 ACCION_NO_HABILITADA, CONGELAMIENTO_REQUERIDO, DESGRAVAMEN_YA_REGISTRADO, REGISTRO_DESACTUALIZADO,
 * FLUJO_NO_DISPONIBLE, COBRO_NO_PROCESADO, APORTE_YA_INCLUIDO, DESGRAVAMEN_NO_APLICADO…) llegan como texto: se rechazan con el
 * mensaje listo para mostrar.
 */
@Injectable({ providedIn: 'root' })
export class FallecimientoService {
  private http = inject(HttpClient);

  private rechazo(porDefecto: string): (e: unknown) => Observable<never> {
    return (e) => throwError(() => mensajeDeError(e, porDefecto));
  }

  /** `valor` = lo recibido de la aseguradora; sin él solo trae el saldo a la fecha del deceso. */
  previaDesgravamen(idPrestamo: number, valor?: number): Observable<PreviaDesgravamen> {
    const params = valor != null ? new HttpParams().set('valor', String(valor)) : undefined;
    return this.http
      .get<PreviaDesgravamen>(`${ServiciosCrd.RS_PRST}/${idPrestamo}/previaDesgravamen`, { params })
      .pipe(catchError(this.rechazo('No se pudo calcular el reparto del desgravamen.')));
  }

  registrarDesgravamen(idPrestamo: number, solicitud: SolicitudDesgravamen): Observable<RegistroDsfl> {
    return this.http
      .post<RegistroDsfl>(`${ServiciosCrd.RS_DSFL}/prestamo/${idPrestamo}`, solicitud)
      .pipe(catchError(this.rechazo('No se pudo registrar el desgravamen.')));
  }

  descuentosPostDeceso(idEntidad: number): Observable<DescuentosPostDeceso> {
    return this.http
      .get<DescuentosPostDeceso>(`${ServiciosCrd.RS_ENTD}/${idEntidad}/descuentosPostDeceso`)
      .pipe(catchError(this.rechazo('No se pudieron consultar los descuentos posteriores al deceso.')));
  }

  registrarPostDeceso(idEntidad: number, solicitud: SolicitudPostDeceso): Observable<RegistroDsfl> {
    return this.http
      .post<RegistroDsfl>(`${ServiciosCrd.RS_DSFL}/postDeceso/${idEntidad}`, solicitud)
      .pipe(catchError(this.rechazo('No se pudo registrar la devolución posterior al deceso.')));
  }

  /** Bandeja de contabilidad: los REGISTRADO de los dos tipos. Sin `idEmpresa`, todos. */
  pendientes(idEmpresa?: number): Observable<FilaDsflPendiente[]> {
    const params = idEmpresa != null ? new HttpParams().set('idEmpresa', String(idEmpresa)) : undefined;
    return this.http
      .get<FilaDsflPendiente[]>(`${ServiciosCrd.RS_DSFL}/pendientes`, { params })
      .pipe(catchError(this.rechazo('No se pudieron consultar los registros de fallecimiento pendientes.')));
  }

  getId(id: number): Observable<RegistroDsfl> {
    return this.http.get<RegistroDsfl>(`${ServiciosCrd.RS_DSFL}/getId/${id}`).pipe(catchError(this.rechazo('No se pudo cargar el registro.')));
  }

  porEntidad(idEntidad: number): Observable<RegistroDsfl[]> {
    return this.http
      .get<RegistroDsfl[]>(`${ServiciosCrd.RS_DSFL}/porEntidad/${idEntidad}`)
      .pipe(catchError(this.rechazo('No se pudieron consultar los registros del partícipe.')));
  }

  aprobar(id: number, usuario: string): Observable<unknown> {
    return this.http.post(`${ServiciosCrd.RS_DSFL}/aprobar/${id}`, { usuario }).pipe(catchError(this.rechazo('No se pudo aprobar el registro.')));
  }

  /** El motivo es obligatorio. */
  rechazar(id: number, usuario: string, motivo: string): Observable<unknown> {
    return this.http
      .post(`${ServiciosCrd.RS_DSFL}/rechazar/${id}`, { usuario, motivo })
      .pipe(catchError(this.rechazo('No se pudo rechazar el registro.')));
  }

  /** El motivo es obligatorio. Anular un APROBADO reversa el cobro. */
  anular(id: number, usuario: string, motivo: string): Observable<unknown> {
    return this.http
      .post(`${ServiciosCrd.RS_DSFL}/anular/${id}`, { usuario, motivo })
      .pipe(catchError(this.rechazo('No se pudo anular el registro.')));
  }
}
