import { Component, Inject, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

import { BloqueoN4, ExcepcionesCierreCartera } from '../../util/excepciones-cierre-cartera';

export interface ExcepcionesCierreCarteraDialogData {
  /** «Septiembre 2026». */
  periodo: string;
  bloqueos: BloqueoN4[];
}

/**
 * N-4b — el cierre de cartera tiene bloqueos (residuo del neteo ⑥ sobre su tope y/o neto del ⑨ sobre su tolerancia). Muestra cuál
 * es cada uno con su texto y pide UN motivo obligatorio por tipo. Devuelve los campos de excepción de `SolicitudCierreCartera`
 * (si son las dos, las dos van en el mismo envío), o `undefined` si cancela. Un bloqueo que no se sabe clasificar no se puede exceptuar.
 */
@Component({
  selector: 'app-excepciones-cierre-cartera-dialog',
  standalone: true,
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule],
  template: `
    <div class="excepciones-dialog">
      <div class="cabecera">
        <mat-icon class="icono">gpp_maybe</mat-icon>
        <h2 mat-dialog-title>El cierre de {{ data.periodo }} supera un límite</h2>
      </div>
      <mat-dialog-content>
        <p class="ayuda">
          Se ejecuta el cierre y se <strong>contabiliza dinero real</strong>. Para liberar cada bloqueo registre un motivo: queda en la
          observación de la corrida con su usuario. La alternativa es explicar la diferencia con un asiento o que el contador ajuste el límite.
        </p>

        @if (neteo().length) {
          <section class="bloque">
            <h3>Tope del neteo ⑥</h3>
            @for (b of neteo(); track $index) {
              <p class="texto" role="alert">{{ b.texto }}</p>
            }
            <mat-form-field appearance="outline" class="campo">
              <mat-label>Motivo de la excepción del tope del neteo *</mat-label>
              <textarea matInput rows="2" maxlength="500" [ngModel]="motivoNeteo()" (ngModelChange)="motivoNeteo.set($event)" name="motivoNeteo"></textarea>
            </mat-form-field>
          </section>
        }

        @if (bandas().length) {
          <section class="bloque">
            <h3>Tolerancia del ajuste de bandas ⑨</h3>
            @for (b of bandas(); track $index) {
              <p class="texto" role="alert">{{ b.texto }}</p>
            }
            <mat-form-field appearance="outline" class="campo">
              <mat-label>Motivo de la excepción de la tolerancia del ⑨ *</mat-label>
              <textarea matInput rows="2" maxlength="500" [ngModel]="motivoBandas()" (ngModelChange)="motivoBandas.set($event)" name="motivoBandas"></textarea>
            </mat-form-field>
          </section>
        }

        @if (otros().length) {
          <section class="bloque sin-excusa">
            <h3>No se puede exceptuar desde aquí</h3>
            @for (b of otros(); track $index) {
              <p class="texto" role="alert">{{ b.texto }}</p>
            }
          </section>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="cancelar()">Cancelar</button>
        <button mat-raised-button color="warn" type="button" [disabled]="!puedeEjecutar()" (click)="confirmar()">
          Ejecutar con excepción
        </button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .excepciones-dialog { width: min(720px, 92vw); max-width: 100%; box-sizing: border-box; padding: 0.5rem; }
      .cabecera { display: flex; align-items: center; gap: 0.6rem; }
      .icono { color: #d32f2f; flex-shrink: 0; }
      h2 { margin: 0; font-size: 1.2rem; font-weight: 600; }
      h3 { margin: 0 0 0.4rem; font-size: 1rem; }
      .ayuda { color: #475569; margin: 0 0 0.75rem; }
      .bloque { border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.6rem 0.8rem; margin-bottom: 0.7rem; }
      .bloque.sin-excusa { background: #fef2f2; border-color: #fecaca; }
      .texto {
        margin: 0 0 0.5rem; padding: 0.5rem 0.7rem; background: #fffbeb; border-left: 3px solid #f59e0b; border-radius: 4px;
        color: #78350f; word-break: break-word; white-space: pre-line; max-height: 22vh; overflow: auto; font-size: 0.88rem;
      }
      .sin-excusa .texto { background: #fff; border-left-color: #d32f2f; color: #7f1d1d; }
      .campo { width: 100%; }
      mat-dialog-actions { gap: 0.5rem; flex-wrap: wrap; }
    `,
  ],
})
export class ExcepcionesCierreCarteraDialogComponent {
  motivoNeteo = signal('');
  motivoBandas = signal('');

  neteo = computed(() => this.data.bloqueos.filter((b) => b.tipo === 'NETEO'));
  bandas = computed(() => this.data.bloqueos.filter((b) => b.tipo === 'BANDAS'));
  otros = computed(() => this.data.bloqueos.filter((b) => b.tipo === 'OTRO'));

  /** Habilitado si hay algo que exceptuar, no hay bloqueos sin excusa y cada tipo presente tiene su motivo. */
  puedeEjecutar = computed(() => {
    if (this.otros().length > 0) return false;
    if (!this.neteo().length && !this.bandas().length) return false;
    if (this.neteo().length && !this.motivoNeteo().trim()) return false;
    if (this.bandas().length && !this.motivoBandas().trim()) return false;
    return true;
  });

  constructor(
    private dialogRef: MatDialogRef<ExcepcionesCierreCarteraDialogComponent, ExcepcionesCierreCartera>,
    @Inject(MAT_DIALOG_DATA) public data: ExcepcionesCierreCarteraDialogData,
  ) {}

  cancelar(): void {
    this.dialogRef.close();
  }

  confirmar(): void {
    if (!this.puedeEjecutar()) return;
    const r: ExcepcionesCierreCartera = {};
    if (this.neteo().length) {
      r.excepcionTopeNeteo = true;
      r.motivoExcepcionTopeNeteo = this.motivoNeteo().trim();
    }
    if (this.bandas().length) {
      r.excepcionToleranciaBandas = true;
      r.motivoExcepcionToleranciaBandas = this.motivoBandas().trim();
    }
    this.dialogRef.close(r);
  }
}
