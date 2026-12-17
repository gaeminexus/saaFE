import { Injectable, inject } from '@angular/core';
import { Observable, catchError, switchMap, throwError } from 'rxjs';
import { FileService } from '../../../shared/services/file.service';
import { usuarioSesion } from '../../../shared/services/usuario-sesion';
import { Adjunto } from '../model/adjunto';
import { AdjuntoService } from './adjunto.service';
import { SolicitudPrestamoService } from './solicitud-prestamo.service';

export interface OpcionesSubidaAdjuntoPrestamo {
  /** Entidad (partícipe) del préstamo; si no se conoce, la fila va sin entidad. */
  idEntidad?: number | null;
  /** Prefijo del nombre del archivo guardado (`pagare-firmado`, `licitud-fondos-firmado`…); lleva la marca de tiempo. */
  prefijo: string;
}

/**
 * Sube un adjunto de un tipo dado al préstamo: el archivo en `/file/upload/custom` y luego la fila en `POST /adjn` con
 * `prestamo` y `tipoAdjunto`. Es el flujo del pagaré firmado, generalizado por tipo de adjunto (también lo usan los
 * documentos firmados que parametriza `CRD.DOIM`). Si la fila no se crea, el archivo subido se descarta.
 * Los errores salen sin reescribir: `Error` con el texto del servidor de archivos, o el error HTTP de `/adjn`.
 */
@Injectable({ providedIn: 'root' })
export class AdjuntoPrestamoSubidaService {
  private archivos = inject(FileService);
  private adjuntos = inject(AdjuntoService);
  private solicitudes = inject(SolicitudPrestamoService);

  subir(idPrestamo: number, idTipoAdjunto: number, archivo: File, opciones: OpcionesSubidaAdjuntoPrestamo): Observable<Adjunto | null> {
    const dot = archivo.name.lastIndexOf('.');
    const ext = dot >= 0 ? archivo.name.slice(dot).toLowerCase() : '';
    const nombre = `${opciones.prefijo}-${Date.now()}${ext}`;
    return this.archivos.uploadFileCustomPath(archivo, `crd/prestamos/${idPrestamo}`, nombre).pipe(
      switchMap((resp) => {
        if (!resp?.success || !resp.filePath) {
          return throwError(() => new Error(resp?.message || 'No se pudo subir el archivo.'));
        }
        const filePath = resp.filePath;
        const fila = {
          tipoAdjunto: { codigo: idTipoAdjunto },
          prestamo: { codigo: idPrestamo },
          ...(opciones.idEntidad ? { entidad: { codigo: opciones.idEntidad } } : {}),
          nombreArchivo: archivo.name,
          urlArchivo: filePath,
          mimeType: archivo.type || null,
          estado: 1,
          fechaRegistro: this.solicitudes.ahoraLocalIso(),
          usuarioRegistro: usuarioSesion(),
        };
        return this.adjuntos.add(fila).pipe(
          catchError((e) => {
            // La fila no se creó: el archivo huérfano se descarta.
            this.archivos.deleteFile(filePath).subscribe({ error: () => undefined });
            return throwError(() => e);
          }),
        );
      }),
    );
  }
}
