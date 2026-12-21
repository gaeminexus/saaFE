import { Component, computed, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';

import { usuarioSesion } from '../../../../../shared/services/usuario-sesion';
import { mensajeDeError } from '../../../../../shared/utils/mensaje-error.util';
import { DocumentoAplicable, DocumentosAplicables } from '../../../model/documento-impreso';
import { AdjuntoPrestamoSubidaService } from '../../../service/adjunto-prestamo-subida.service';
import { SolicitudPrestamoService } from '../../../service/solicitud-prestamo.service';

/**
 * Documentos de `CRD.DOIM` que exigen su firmado (formulario de licitud de fondos): muestra si el firmado está cargado
 * (`firmadoCargado` de `/doim/aplicables`, que cuenta el adjunto del préstamo y el de su solicitud) y deja subirlo como
 * adjunto del préstamo (`idPrestamo`) o de la solicitud (`idSolicitud`), del tipo que indica el documento (`idTipoAdjunto`). El candado de la aprobación es del BE
 * (409 `LICITUD_SIN_FIRMA`); aquí solo se informa. Sin `permiteSubir` queda en solo lectura con la `ayudaSubida`.
 */
@Component({
  selector: 'app-documentos-firmados',
  standalone: true,
  imports: [MatButtonModule, MatCardModule, MatIconModule, MatProgressSpinnerModule],
  template: `
    @if (docs().length) {
      <mat-card class="df">
        <mat-card-header>
          <mat-icon mat-card-avatar>draw</mat-icon>
          <mat-card-title>Documentos que se firman</mat-card-title>
          <mat-card-subtitle>
            @if (aplicables()?.exigenciaActiva) {
              Sin el firmado cargado no se puede aprobar el préstamo.
            } @else {
              Por ahora la aprobación no lo exige; cuando se active, sin el firmado no se podrá aprobar.
            }
          </mat-card-subtitle>
        </mat-card-header>
        <mat-card-content>
          @for (d of docs(); track d.codigo) {
            <div class="doc">
              <div class="cab">
                <b>{{ d.etiqueta }}</b>
                @if (d.firmadoCargado) {
                  <span class="chip ok"><mat-icon>check_circle</mat-icon> Firmado cargado</span>
                } @else {
                  <span class="chip falta"><mat-icon>error_outline</mat-icon> Falta el firmado</span>
                }
              </div>
              @if (permiteSubir() && d.idTipoAdjunto) {
                <div class="subida">
                  <input #archivo type="file" accept=".pdf,.jpg,.jpeg,.png,.gif,.doc,.docx,.xls,.xlsx,.txt" (change)="elegir(d, $event)" [disabled]="trabajando() !== null" />
                  <button mat-flat-button color="primary" type="button" [disabled]="trabajando() !== null || !elegido(d)" (click)="subir(d, archivo)">
                    @if (trabajando() === d.codigo) { <mat-spinner diameter="18"></mat-spinner> } @else { <mat-icon>upload_file</mat-icon> }
                    Subir firmado
                  </button>
                </div>
                @if (!d.firmadoCargado) {
                  <p class="nota"><mat-icon>info_outline</mat-icon> Imprímalo con «Imprimir documentos», hágalo firmar y súbalo aquí.</p>
                }
              } @else if (ayudaSubida()) {
                <p class="nota"><mat-icon>info_outline</mat-icon> {{ ayudaSubida() }}</p>
              }
              @if (errores()[d.codigo]; as e) {
                <p class="error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ e }}</span></p>
              }
            </div>
          }
        </mat-card-content>
      </mat-card>
    }
  `,
  styles: [
    `
      .df { margin: 12px 0; }
      .doc { padding: 8px 0; border-bottom: 1px solid #e2e8f0; }
      .doc:last-child { border-bottom: 0; }
      .cab { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
      .chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 10px 2px 6px; border-radius: 12px; font-size: 13px; }
      .chip mat-icon { font-size: 18px; width: 18px; height: 18px; }
      .chip.ok { background: #e3f4e5; color: #1b5e20; }
      .chip.falta { background: #fdecea; color: #b71c1c; }
      .subida { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; margin-top: 8px; }
      .nota { display: flex; align-items: center; gap: 6px; color: #64748b; margin: 6px 0 0; font-size: 13px; }
      .error { display: flex; gap: 8px; align-items: center; color: #b71c1c; background: #fee2e2; padding: 8px 12px; border-radius: 8px; margin: 8px 0 0; }
    `,
  ],
})
export class DocumentosFirmadosComponent {
  private subida = inject(AdjuntoPrestamoSubidaService);
  private solicitudes = inject(SolicitudPrestamoService);
  private snackBar = inject(MatSnackBar);

  /** Respuesta de `/doim/aplicables/...`; sin ella o sin documentos que exijan firmado, el panel no sale. */
  aplicables = input<DocumentosAplicables | null>(null);
  idPrestamo = input<number | null>(null);
  /** Alternativo a `idPrestamo`: el firmado se sube como adjunto de la SOLICITUD (requiere `idEntidad`). Con `idPrestamo` no se usa. */
  idSolicitud = input<number | null>(null);
  idEntidad = input<number | null>(null);
  /** El padre decide cuándo se puede subir (préstamo; solicitud Ingresada, En aprobación o Devuelta). */
  permiteSubir = input(false);
  /** Texto cuando no se puede subir desde aquí. */
  ayudaSubida = input('');
  /** Se subió un firmado: el padre vuelve a pedir los aplicables. */
  cambio = output<void>();

  docs = computed<DocumentoAplicable[]>(() => (this.aplicables()?.documentos ?? []).filter((d) => d.exigeFirmado));
  trabajando = signal<number | null>(null);
  errores = signal<Record<number, string>>({});
  private archivos = signal<Record<number, File>>({});

  elegido(d: DocumentoAplicable): boolean {
    return !!this.archivos()[d.codigo];
  }

  elegir(d: DocumentoAplicable, ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const f = input.files?.[0] ?? null;
    this.fijarError(d.codigo, '');
    const resto = { ...this.archivos() };
    delete resto[d.codigo];
    if (f) {
      const problema = this.solicitudes.problemaDelArchivo(f);
      if (problema) {
        this.fijarError(d.codigo, problema);
        input.value = '';
      } else {
        resto[d.codigo] = f;
      }
    }
    this.archivos.set(resto);
  }

  async subir(d: DocumentoAplicable, input: HTMLInputElement): Promise<void> {
    const idPrestamo = this.idPrestamo();
    const idSolicitud = this.idSolicitud();
    const archivo = this.archivos()[d.codigo];
    if ((!idPrestamo && !idSolicitud) || !d.idTipoAdjunto || !archivo || this.trabajando() !== null) return;
    this.fijarError(d.codigo, '');
    // El adjunto de una solicitud lleva la entidad obligatoria (misma fila que la sección Adjuntos).
    if (!idPrestamo && !this.idEntidad()) {
      this.fijarError(d.codigo, 'No se pudo determinar el partícipe de la solicitud.');
      return;
    }
    this.trabajando.set(d.codigo);
    try {
      if (idPrestamo) {
        await firstValueFrom(this.subida.subir(idPrestamo, d.idTipoAdjunto, archivo, { idEntidad: this.idEntidad(), prefijo: `firmado-${d.nombreReporte.toLowerCase()}` }));
      } else {
        // Igual que la sección Adjuntos de la solicitud: carpeta `crd/solicitudes/{id}` y fila en `POST /adjn` con `idSolicitud`.
        await firstValueFrom(this.solicitudes.subirAdjunto(idSolicitud!, this.idEntidad()!, d.idTipoAdjunto, archivo, '', usuarioSesion()));
      }
      const resto = { ...this.archivos() };
      delete resto[d.codigo];
      this.archivos.set(resto);
      input.value = '';
      this.snackBar.open(`${d.etiqueta}: firmado cargado`, 'Cerrar', { duration: 5000 });
      this.cambio.emit();
    } catch (e) {
      this.fijarError(d.codigo, e instanceof Error && !(e as { status?: number }).status ? e.message : mensajeDeError(e, 'No se pudo subir el firmado.'));
    } finally {
      this.trabajando.set(null);
    }
  }

  private fijarError(codigo: number, texto: string): void {
    const e = { ...this.errores() };
    if (texto) e[codigo] = texto;
    else delete e[codigo];
    this.errores.set(e);
  }
}
