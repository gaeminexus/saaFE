import { Component, Inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

export interface AnularDevolucionDialogData {
  titulo: string;
  advertencia?: string;
}

export interface AnularDevolucionDialogResult {
  motivo: string;
  /** `yyyy-MM-dd` o `null` si se dejó vacía (el backend toma la fecha de la devolución original). */
  fechaContable: string | null;
}

/** `yyyy-MM-dd` en hora local (nunca `toISOString()`, que convierte a UTC y corre el día). */
function hoyIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * A16b — anular una devolución de aportes: motivo obligatorio y «Fecha contable» opcional (`yyyy-MM-dd`, nunca futura).
 * Vacía = el backend usa la fecha de la devolución original. Devuelve `{motivo, fechaContable}` o `undefined` si cancela.
 */
@Component({
  selector: 'app-anular-devolucion-dialog',
  standalone: true,
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule],
  template: `
    <h2 mat-dialog-title>{{ data.titulo }}</h2>
    <mat-dialog-content>
      @if (data.advertencia) {
        <p class="advertencia">{{ data.advertencia }}</p>
      }
      <mat-form-field appearance="outline" class="campo">
        <mat-label>Motivo *</mat-label>
        <textarea matInput rows="3" maxlength="300" [ngModel]="motivo()" (ngModelChange)="motivo.set($event)" name="motivoAnulacion"
                  placeholder="Explique el motivo de esta acción" cdkFocusInitial></textarea>
        <mat-hint align="end">{{ motivo().length }}/300</mat-hint>
      </mat-form-field>
      <mat-form-field appearance="outline" class="campo">
        <mat-label>Fecha contable (opcional)</mat-label>
        <input matInput type="date" [max]="hoy" [ngModel]="fecha()" (ngModelChange)="fecha.set($event)" name="fechaContable" />
        <mat-hint>Vacía: se usa la fecha de la devolución original. No puede ser futura.</mat-hint>
        @if (fechaFutura()) {
          <mat-error>La fecha contable no puede ser futura</mat-error>
        }
      </mat-form-field>
      @if (fechaFutura()) {
        <p class="error" role="alert">La fecha contable no puede ser futura.</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="cancelar()">Cancelar</button>
      <button mat-raised-button color="warn" type="button" [disabled]="!puedeConfirmar()" (click)="confirmar()">Anular devolución</button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .advertencia { margin-bottom: 12px; color: #c62828; }
      .campo { width: 100%; }
      .error { color: #b71c1c; margin: 0; font-size: 0.85rem; }
    `,
  ],
})
export class AnularDevolucionDialogComponent {
  readonly hoy = hoyIso();
  motivo = signal('');
  fecha = signal('');

  constructor(
    private dialogRef: MatDialogRef<AnularDevolucionDialogComponent, AnularDevolucionDialogResult>,
    @Inject(MAT_DIALOG_DATA) public data: AnularDevolucionDialogData,
  ) {}

  /** Comparar `yyyy-MM-dd` como texto es correcto: el orden lexicográfico es el cronológico. */
  fechaFutura(): boolean {
    const f = this.fecha();
    return !!f && f > this.hoy;
  }

  puedeConfirmar(): boolean {
    return !!this.motivo().trim() && !this.fechaFutura();
  }

  confirmar(): void {
    if (!this.puedeConfirmar()) return;
    this.dialogRef.close({ motivo: this.motivo().trim(), fechaContable: this.fecha() || null });
  }

  cancelar(): void {
    this.dialogRef.close();
  }
}
