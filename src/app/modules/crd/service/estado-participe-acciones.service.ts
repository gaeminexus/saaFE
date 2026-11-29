import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, throwError } from 'rxjs';

import { usuarioSesion } from '../../../shared/services/usuario-sesion';
import { mensajeDeError } from '../../../shared/utils/mensaje-error.util';
import { PreviaCesante } from '../model/estado-participe-acciones';
import { ServiciosCrd } from './ws-crd';

/**
 * «Pasar a cesante» y «Reintegrar a activo» del partícipe. Los errores del BE (409 YA_CESANTE, ESTADO_NO_PERMITE,
 * CONFIRMACION_REQUERIDA, ACCION_NO_HABILITADA; 400 DOCUMENTO_OBLIGATORIO, FECHA_INVALIDA, EXTENSION_NO_PERMITIDA, ARCHIVO_VACIO,
 * ARCHIVO_MUY_GRANDE, TIPO_ADJUNTO_NO_CONFIGURADO) llegan como texto: se rechazan con el mensaje listo para mostrar.
 * Multipart sin Content-Type (el navegador pone el boundary), como `GarantePrestamoService.addConAutorizacion`.
 */
@Injectable({ providedIn: 'root' })
export class EstadoParticipeAccionesService {
  private http = inject(HttpClient);

  previaCesante(idEntidad: number): Observable<PreviaCesante> {
    return this.http
      .get<PreviaCesante>(`${ServiciosCrd.RS_ENTD}/${idEntidad}/previaCesante`)
      .pipe(catchError((e) => throwError(() => mensajeDeError(e, 'No se pudo consultar la previa de cesantía.'))));
  }

  /** `fechaSalida` en yyyy-MM-dd. `confirmar` solo debe ser true si el usuario marcó «Entiendo y confirmo». */
  pasarACesante(
    idEntidad: number,
    datos: { archivo: File; fechaSalida: string; observaciones: string; confirmar: boolean },
  ): Observable<unknown> {
    const formData = new FormData();
    formData.append('archivo', datos.archivo);
    formData.append('archivoNombre', encodeURIComponent(datos.archivo.name));
    formData.append('fechaSalida', datos.fechaSalida);
    formData.append('observaciones', datos.observaciones);
    formData.append('confirmar', String(datos.confirmar));
    formData.append('usuario', usuarioSesion());
    return this.http
      .post(`${ServiciosCrd.RS_ENTD}/${idEntidad}/pasarACesante`, formData)
      .pipe(catchError((e) => throwError(() => mensajeDeError(e, 'No se pudo pasar al partícipe a cesante.'))));
  }

  /** `fechaReingreso` en yyyy-MM-dd. Solo desde CESANTE (2). */
  reintegrarActivo(idEntidad: number, datos: { archivo: File; fechaReingreso: string; motivo: string }): Observable<unknown> {
    const formData = new FormData();
    formData.append('archivo', datos.archivo);
    formData.append('archivoNombre', encodeURIComponent(datos.archivo.name));
    formData.append('fechaReingreso', datos.fechaReingreso);
    formData.append('motivo', datos.motivo);
    formData.append('usuario', usuarioSesion());
    return this.http
      .post(`${ServiciosCrd.RS_ENTD}/${idEntidad}/reintegrarActivo`, formData)
      .pipe(catchError((e) => throwError(() => mensajeDeError(e, 'No se pudo reintegrar al partícipe a activo.'))));
  }
}
