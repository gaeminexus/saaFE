import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { DocumentoImpreso, DocumentosAplicables } from '../model/documento-impreso';
import { ServiciosCrd } from './ws-crd';

/**
 * Documentos que se imprimen con la solicitud y el préstamo, por monto (`CRD.DOIM`, REST `/doim`).
 * Los errores se dejan pasar tal cual: el 400 `PARAMETRO_INVALIDO` y el 404 traen `{exito, codigo, mensaje}` y la
 * pantalla los muestra con `mensajeDeError`, sin reescribirlos.
 */
@Injectable({ providedIn: 'root' })
export class DocumentoImpresoService {
  private http = inject(HttpClient);

  /** Todas las filas, activas e inactivas, sin orden garantizado. */
  getAll(): Observable<DocumentoImpreso[]> {
    return this.http.get<DocumentoImpreso[]>(`${ServiciosCrd.RS_DOIM}/getAll`);
  }

  /** Crea (el BE ignora `codigo`). 201 con la fila. */
  add(fila: DocumentoImpreso): Observable<DocumentoImpreso> {
    return this.http.post<DocumentoImpreso>(ServiciosCrd.RS_DOIM, fila);
  }

  /** Actualiza; `codigo` obligatorio. */
  update(fila: DocumentoImpreso): Observable<DocumentoImpreso> {
    return this.http.put<DocumentoImpreso>(ServiciosCrd.RS_DOIM, fila);
  }

  /** Borra (204). Para sacar un documento del lote basta con `estado: 0`. */
  delete(id: number): Observable<void> {
    return this.http.delete<void>(`${ServiciosCrd.RS_DOIM}/${id}`);
  }

  /** Lo que se imprime con una solicitud, según su monto. Solo lectura y sin depender del estado: sirve para imprimir antes de aprobar. */
  aplicablesSolicitud(idSolicitud: number): Observable<DocumentosAplicables> {
    return this.http.get<DocumentosAplicables>(`${ServiciosCrd.RS_DOIM}/aplicables/solicitud/${idSolicitud}`);
  }

  /** Lo que se imprime con un préstamo, según su monto. Solo lectura y sin depender del estado (GENERADO o cualquiera). */
  aplicablesPrestamo(idPrestamo: number): Observable<DocumentosAplicables> {
    return this.http.get<DocumentosAplicables>(`${ServiciosCrd.RS_DOIM}/aplicables/prestamo/${idPrestamo}`);
  }
}
