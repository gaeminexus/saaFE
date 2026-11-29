import { CommonModule } from '@angular/common';
import { Component, Inject, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

import { ExcepcionCandado, FallaCandado, ResultadoCandado } from '../../model/periodo';

export interface ExcepcionesCierreDialogData {
  /** «Julio 2026». */
  periodo: string;
  resultado: ResultadoCandado;
}

/**
 * C51 — el candado de cierre encontró fallas. Cada falla excepcionable pide un motivo obligatorio; las que no se
 * pueden excusar (G no generadas / incompletas / con errores / desactualizadas) bloquean el cierre hasta
 * corregirlas. Devuelve la lista `[{codigoControl, motivo}]` del cuerpo de `POST /prdo/cerrar`.
 */
@Component({
  selector: 'app-excepciones-cierre-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule],
  template: `
    <div class="excepciones-dialog">
      <div class="dialog-header">
        <div class="dialog-icon"><mat-icon>gpp_maybe</mat-icon></div>
        <h2 mat-dialog-title>No se puede cerrar {{ data.periodo }} sin resolver {{ fallas.length }} falla(s)</h2>
      </div>

      <mat-dialog-content>
        @if (noExcepcionables().length > 0) {
          <p class="bloqueo" role="alert">
            <mat-icon>block</mat-icon>
            <span>
              Hay {{ noExcepcionables().length }} falla(s) que no se pueden excusar: regenere o corrija y vuelva a
              intentar. Mientras existan, no se puede cerrar.
            </span>
          </p>
        } @else {
          <p class="ayuda">
            Para cerrar igual, escriba un motivo por cada control en ERROR. Los motivos quedan en la bitácora del
            cierre con su usuario.
          </p>
        }

        @for (f of fallas; track f.codigo) {
          <section class="falla" [class.sin-excusa]="!f.excepcionable">
            <div class="falla-cabecera">
              <mat-icon>{{ f.excepcionable ? 'error_outline' : 'block' }}</mat-icon>
              <div class="falla-texto">
                <strong>{{ f.descripcion }}</strong>
                <span class="codigo">{{ f.codigo }} · {{ f.origen === 'G' ? 'Estructuras G' : 'Control de cierre' }}</span>
                @if (f.valor !== null && f.valor !== undefined && f.valor !== '') {
                  <span class="valor">Valor: {{ textoValor(f) }}</span>
                }
                @if (f.detalle) {
                  <span class="detalle">{{ f.detalle }}</span>
                }
              </div>
            </div>

            @if (f.excepcionable) {
              <mat-form-field appearance="outline" class="campo">
                <mat-label>Motivo de la excepción *</mat-label>
                <textarea
                  matInput
                  rows="2"
                  maxlength="500"
                  [ngModel]="motivos()[f.codigo] ?? ''"
                  (ngModelChange)="cambiarMotivo(f.codigo, $event)"
                  [name]="'motivo-' + f.codigo"
                  placeholder="Ej. Conciliación pendiente, extracto del banco aún no llega"
                ></textarea>
              </mat-form-field>
            } @else {
              <p class="no-excusable">No se puede excusar: regenere o corrija.</p>
            }
          </section>
        }
      </mat-dialog-content>

      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="cancelar()">Cancelar</button>
        <button mat-raised-button color="warn" type="button" [disabled]="!puedeCerrar()" (click)="confirmar()">
          Cerrar con excepciones
        </button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .excepciones-dialog { width: min(720px, 92vw); max-width: 100%; box-sizing: border-box; padding: 0.5rem; }
      .dialog-header { display: flex; align-items: center; gap: 0.75rem; margin-bottom: 0.5rem; }
      .dialog-icon {
        display: flex; align-items: center; justify-content: center; flex-shrink: 0;
        width: 44px; height: 44px; border-radius: 50%; background: #ffebee; color: #d32f2f;
      }
      h2 { margin: 0; font-size: 1.15rem; font-weight: 600; line-height: 1.3; }
      .ayuda { color: #475569; margin: 0 0 0.75rem; }
      .bloqueo {
        display: flex; gap: 0.5rem; align-items: flex-start; margin: 0 0 0.75rem; padding: 0.6rem 0.8rem;
        background: #ffebee; border-left: 3px solid #d32f2f; border-radius: 4px; color: #7f1d1d;
      }
      .bloqueo mat-icon { flex-shrink: 0; color: #d32f2f; }
      .falla { border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.6rem 0.8rem; margin-bottom: 0.6rem; }
      .falla.sin-excusa { background: #fef2f2; border-color: #fecaca; }
      .falla-cabecera { display: flex; gap: 0.5rem; align-items: flex-start; }
      .falla-cabecera mat-icon { flex-shrink: 0; color: #d32f2f; }
      .falla-texto { display: flex; flex-direction: column; gap: 2px; min-width: 0; word-break: break-word; }
      .codigo { font-size: 0.75rem; color: #64748b; }
      .valor, .detalle { font-size: 0.85rem; color: #334155; }
      .campo { width: 100%; margin-top: 0.5rem; }
      .no-excusable { margin: 0.4rem 0 0; font-weight: 600; color: #b91c1c; font-size: 0.9rem; }
      mat-dialog-actions { gap: 0.5rem; flex-wrap: wrap; }
    `,
  ],
})
export class ExcepcionesCierreDialogComponent {
  readonly fallas: FallaCandado[];
  motivos = signal<Record<string, string>>({});

  noExcepcionables = computed(() => this.fallas.filter((f) => !f.excepcionable));

  /** Cerrar solo si no hay fallas sin excusa y todas las excepcionables traen motivo. */
  puedeCerrar = computed(() => {
    if (this.noExcepcionables().length > 0 || this.fallas.length === 0) return false;
    const m = this.motivos();
    return this.fallas.every((f) => !!(m[f.codigo] ?? '').trim());
  });

  constructor(
    private dialogRef: MatDialogRef<ExcepcionesCierreDialogComponent, ExcepcionCandado[]>,
    @Inject(MAT_DIALOG_DATA) public data: ExcepcionesCierreDialogData,
  ) {
    this.fallas = data.resultado.fallas ?? [];
  }

  cambiarMotivo(codigo: string, valor: string): void {
    this.motivos.update((m) => ({ ...m, [codigo]: valor }));
  }

  textoValor(f: FallaCandado): string {
    return typeof f.valor === 'number'
      ? f.valor.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : String(f.valor);
  }

  cancelar(): void {
    this.dialogRef.close();
  }

  confirmar(): void {
    if (!this.puedeCerrar()) return;
    const m = this.motivos();
    this.dialogRef.close(this.fallas.map((f) => ({ codigoControl: f.codigo, motivo: (m[f.codigo] ?? '').trim() })));
  }
}
