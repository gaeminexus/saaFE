import { Component, effect, inject, input, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { SolicitudPrestamoService, textoErrorSolicitud } from '../../../service/solicitud-prestamo.service';

/** Botón «Descargar todo (ZIP)» de los adjuntos de una solicitud. Hereda colores de la vista que lo contiene. */
@Component({
  selector: 'app-solicitud-adjuntos-zip',
  standalone: true,
  imports: [MatIconModule, MatProgressSpinnerModule],
  template: `
    <span [title]="cantidad() === 0 ? 'Sin adjuntos' : 'Descargar todos los adjuntos en un ZIP'">
      <button type="button" [disabled]="!cantidad() || descargando()" (click)="descargar()">
        @if (descargando()) { <mat-spinner diameter="16"></mat-spinner> } @else { <mat-icon>folder_zip</mat-icon> }
        Descargar todo (ZIP)
      </button>
    </span>
    @if (error()) { <small role="alert">{{ error() }}</small> }
  `,
  styles: [
    `
      :host { display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      button { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; font: inherit; font-size: 0.85rem; padding: 6px 12px; border-radius: 10px; border: 1px solid var(--line, #cbd5e1); background: var(--panel, #fff); color: var(--tx, #0f172a); }
      button:disabled { opacity: 0.55; cursor: default; }
      mat-icon { font-size: 18px; width: 18px; height: 18px; }
      small { color: var(--bad, #b71c1c); max-width: 320px; }
    `,
  ],
})
export class SolicitudAdjuntosZipComponent {
  private servicio = inject(SolicitudPrestamoService);

  idSolicitud = input<number | null | undefined>(null);
  /** Número de adjuntos; null mientras no se sabe. */
  cantidad = input<number | null>(null);

  descargando = signal(false);
  error = signal('');

  constructor() {
    effect(() => {
      this.idSolicitud();
      this.error.set('');
    });
  }

  descargar(): void {
    const id = this.idSolicitud();
    if (!id || this.descargando()) return;
    this.descargando.set(true);
    this.error.set('');
    this.servicio.adjuntosZip(id).subscribe({
      next: (zip) => {
        this.descargando.set(false);
        const url = URL.createObjectURL(zip);
        const enlace = document.createElement('a');
        enlace.href = url;
        enlace.download = `Solicitud_${id}_adjuntos.zip`;
        enlace.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: (e) => {
        this.descargando.set(false);
        if (this.idSolicitud() === id) this.error.set(textoErrorSolicitud(e, 'No se pudo descargar el ZIP.'));
      },
    });
  }
}
