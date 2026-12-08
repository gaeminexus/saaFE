import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, switchMap, throwError } from 'rxjs';

import { FileService } from '../../../shared/services/file.service';
import { mensajeDeError } from '../../../shared/utils/mensaje-error.util';
import {
  AntiguedadHerederos,
  CuentaHerederos,
  DetalleCuentaHerederos,
  FilaCuentaHerederos,
  FilaMovimientoPendiente,
  MovimientoCuentaHerederos,
  SolicitudCastigoHerederos,
  SolicitudCompensacionHerederos,
  SolicitudPagoHerederos,
} from '../model/fallecimiento';
import { TipoAdjuntoService } from './tipo-adjunto.service';
import { ServiciosCrd } from './ws-crd';

const NOMBRE_TIPO_ADJUNTO_CASTIGO = 'DECISION DE CASTIGO';
const MAX_BYTES = 10 * 1024 * 1024;
const EXTENSIONES = /\.(pdf|jpg|jpeg|png|gif|doc|docx)$/i;

/**
 * Cuenta por cobrar a los herederos (`/rest/cphd`). Los movimientos (pago, compensación, castigo) los registra crédito y los
 * aprueba contabilidad. Los errores (409 SEPELIO_NO_COMPENSABLE, TIPO_NO_COMPENSABLE, VALOR_MAYOR_QUE_SALDO,
 * DECISION_CASTIGO_OBLIGATORIA, ADJUNTO_DECISION_INVALIDO, FLUJO_NO_DISPONIBLE…) se rechazan con su `mensaje`, listo para mostrar.
 */
@Injectable({ providedIn: 'root' })
export class CphdService {
  private http = inject(HttpClient);
  private archivos = inject(FileService);
  private tiposAdjunto = inject(TipoAdjuntoService);

  private rechazo(porDefecto: string): (e: unknown) => Observable<never> {
    return (e) => throwError(() => mensajeDeError(e, porDefecto));
  }

  /** Las cuentas VIGENTES, de la más vieja a la más nueva. Sin `idEmpresa`, todas. */
  vigentes(idEmpresa?: number | null): Observable<FilaCuentaHerederos[]> {
    const params = idEmpresa != null ? new HttpParams().set('idEmpresa', String(idEmpresa)) : undefined;
    return this.http
      .get<FilaCuentaHerederos[]>(`${ServiciosCrd.RS_CPHD}/vigentes`, { params })
      .pipe(catchError(this.rechazo('No se pudieron cargar las cuentas por cobrar a herederos.')));
  }

  antiguedad(idEmpresa?: number | null): Observable<AntiguedadHerederos> {
    const params = idEmpresa != null ? new HttpParams().set('idEmpresa', String(idEmpresa)) : undefined;
    return this.http
      .get<AntiguedadHerederos>(`${ServiciosCrd.RS_CPHD}/antiguedad`, { params })
      .pipe(catchError(this.rechazo('No se pudo cargar la antigüedad de las cuentas.')));
  }

  getId(id: number): Observable<DetalleCuentaHerederos> {
    return this.http.get<DetalleCuentaHerederos>(`${ServiciosCrd.RS_CPHD}/getId/${id}`).pipe(catchError(this.rechazo('No se pudo cargar la cuenta.')));
  }

  porEntidad(idEntidad: number): Observable<CuentaHerederos[]> {
    return this.http.get<CuentaHerederos[]>(`${ServiciosCrd.RS_CPHD}/porEntidad/${idEntidad}`).pipe(catchError(this.rechazo('No se pudieron cargar las cuentas del partícipe.')));
  }

  pago(idCuenta: number, cuerpo: SolicitudPagoHerederos): Observable<MovimientoCuentaHerederos> {
    return this.http.post<MovimientoCuentaHerederos>(`${ServiciosCrd.RS_CPHD}/${idCuenta}/pago`, cuerpo).pipe(catchError(this.rechazo('No se pudo registrar el pago.')));
  }

  compensacion(idCuenta: number, cuerpo: SolicitudCompensacionHerederos): Observable<MovimientoCuentaHerederos> {
    return this.http.post<MovimientoCuentaHerederos>(`${ServiciosCrd.RS_CPHD}/${idCuenta}/compensacion`, cuerpo).pipe(catchError(this.rechazo('No se pudo registrar la compensación.')));
  }

  castigo(idCuenta: number, cuerpo: SolicitudCastigoHerederos): Observable<MovimientoCuentaHerederos> {
    return this.http.post<MovimientoCuentaHerederos>(`${ServiciosCrd.RS_CPHD}/${idCuenta}/castigo`, cuerpo).pipe(catchError(this.rechazo('No se pudo registrar el castigo.')));
  }

  /** Bandeja de contabilidad: los movimientos REGISTRADO. */
  pendientes(idEmpresa?: number | null): Observable<FilaMovimientoPendiente[]> {
    const params = idEmpresa != null ? new HttpParams().set('idEmpresa', String(idEmpresa)) : undefined;
    return this.http
      .get<FilaMovimientoPendiente[]>(`${ServiciosCrd.RS_CPHD}/pendientes`, { params })
      .pipe(catchError(this.rechazo('No se pudieron consultar los movimientos pendientes.')));
  }

  aprobarMovimiento(id: number, usuario: string): Observable<MovimientoCuentaHerederos> {
    return this.http.post<MovimientoCuentaHerederos>(`${ServiciosCrd.RS_CPHD}/mov/aprobar/${id}`, { usuario }).pipe(catchError(this.rechazo('No se pudo aprobar el movimiento.')));
  }

  /** Motivo obligatorio. */
  rechazarMovimiento(id: number, usuario: string, motivo: string): Observable<MovimientoCuentaHerederos> {
    return this.http.post<MovimientoCuentaHerederos>(`${ServiciosCrd.RS_CPHD}/mov/rechazar/${id}`, { usuario, motivo }).pipe(catchError(this.rechazo('No se pudo rechazar el movimiento.')));
  }

  /** Motivo obligatorio. Anular un movimiento aprobado anula su asiento y devuelve el saldo. */
  anularMovimiento(id: number, usuario: string, motivo: string): Observable<MovimientoCuentaHerederos> {
    return this.http.post<MovimientoCuentaHerederos>(`${ServiciosCrd.RS_CPHD}/mov/anular/${id}`, { usuario, motivo }).pipe(catchError(this.rechazo('No se pudo anular el movimiento.')));
  }

  problemaDelArchivo(archivo: File): string | null {
    if (!EXTENSIONES.test(archivo.name)) return 'El documento debe ser PDF, imagen o Word.';
    if (archivo.size <= 0) return 'El archivo está vacío.';
    if (archivo.size > MAX_BYTES) return 'El archivo supera los 10 MB permitidos.';
    return null;
  }

  /**
   * Crea un adjunto (ADJN) en dos pasos —sube el archivo y crea la fila— del tipo indicado por NOMBRE. Devuelve el código del
   * adjunto. Si la fila no se puede crear, el archivo subido se borra para no dejarlo huérfano.
   */
  private crearAdjunto(
    nombreTipo: string,
    carpeta: string,
    prefijoArchivo: string,
    idEntidad: number,
    idReferencia: number,
    archivo: File,
    observacion: string,
    usuario: string,
  ): Observable<number> {
    const problema = this.problemaDelArchivo(archivo);
    if (problema) return throwError(() => problema);
    return this.tiposAdjunto.getAll().pipe(
      map((tipos) => {
        const t = (tipos ?? []).find((x) => (x.nombre ?? '').trim().toUpperCase() === nombreTipo);
        if (!t) throw `El tipo de documento «${nombreTipo}» no está configurado (semilla 432).`;
        return t.codigo;
      }),
      switchMap((idTipo) => {
        const ext = archivo.name.slice(archivo.name.lastIndexOf('.')).toLowerCase();
        const nombre = `${prefijoArchivo}-${Date.now()}${ext}`;
        return this.archivos.uploadFileCustomPath(archivo, carpeta, nombre).pipe(
          switchMap((resp) => {
            if (!resp?.success || !resp.filePath) return throwError(() => resp?.message || 'No se pudo subir el archivo.');
            const filePath = resp.filePath;
            return this.http
              .post<{ codigo: number }>(ServiciosCrd.RS_ADJN, {
                entidad: { codigo: idEntidad },
                tipoAdjunto: { codigo: idTipo },
                nombreArchivo: archivo.name,
                urlArchivo: filePath,
                mimeType: archivo.type || null,
                observacion: observacion || null,
                idReferencia,
                fechaRegistro: this.ahoraLocalIso(),
                usuarioRegistro: usuario,
              })
              .pipe(
                map((a) => a.codigo),
                catchError((e) => {
                  this.archivos.deleteFile(filePath).subscribe({ error: () => undefined });
                  return throwError(() => mensajeDeError(e, 'No se pudo registrar el documento.'));
                }),
              );
          }),
        );
      }),
      catchError((e) => throwError(() => (typeof e === 'string' ? e : mensajeDeError(e, 'No se pudo crear el documento.')))),
    );
  }

  /** Adjunto de la decisión del castigo: ADJN del partícipe fallecido, tipo «DECISION DE CASTIGO». El código va como `idAdjuntoDecision`. */
  crearAdjuntoDecisionCastigo(idEntidad: number, idCuenta: number, archivo: File, observacion: string, usuario: string): Observable<number> {
    return this.crearAdjunto(NOMBRE_TIPO_ADJUNTO_CASTIGO, `cphd/castigos/${idCuenta}`, `decision-castigo-${idCuenta}`, idEntidad, idCuenta, archivo, observacion, usuario);
  }

  /**
   * «AVISO AL GARANTE» (opcional): adjunto de la entidad del GARANTE con `idReferencia` = el código del registro de desgravamen.
   * Se sube DESPUÉS de registrar el desgravamen.
   */
  crearAvisoGarante(idEntidadGarante: number, idRegistro: number, archivo: File, usuario: string): Observable<number> {
    return this.crearAdjunto('AVISO AL GARANTE', `fallecimientos/avisos/${idRegistro}`, `aviso-garante-${idRegistro}`, idEntidadGarante, idRegistro, archivo, '', usuario);
  }
  private ahoraLocalIso(): string {
    const d = new Date();
    const dos = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`;
  }
}
