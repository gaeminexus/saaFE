import { Component, Inject, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

export interface AnularMarcaDescuentoDialogData {
  idFila: number;
  codigoPetro: string | number | null;
}

/** D18 — anular la marca de una devolución con la orden sin pagar. Motivo obligatorio. Devuelve el motivo, o `undefined` si cancela. */
@Component({
  selector: 'app-anular-marca-descuento-dialog',
  standalone: true,
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule],
  template: `
    <div class="anular-dialog">
      <div class="cabecera">
        <mat-icon class="icono">undo</mat-icon>
        <h2 mat-dialog-title>Anular marca de la fila {{ data.codigoPetro ?? data.idFila }}</h2>
      </div>
      <mat-dialog-content>
        <p class="ayuda">Se anulan la orden de pago y el asiento, y la fila queda sin marca. Solo procede si la orden no se ha pagado.</p>
        <mat-form-field appearance="outline" class="campo">
          <mat-label>Motivo *</mat-label>
          <textarea matInput rows="3" maxlength="500" [ngModel]="motivo()" (ngModelChange)="motivo.set($event)" name="motivoAnulacion"></textarea>
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="cancelar()">Cancelar</button>
        <button mat-raised-button color="warn" type="button" [disabled]="!puedeConfirmar()" (click)="confirmar()">Anular marca</button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .anular-dialog { width: min(480px, 92vw); max-width: 100%; box-sizing: border-box; padding: 0.5rem; }
      .cabecera { display: flex; align-items: center; gap: 0.6rem; }
      .icono { color: #d32f2f; flex-shrink: 0; }
      h2 { margin: 0; font-size: 1.15rem; font-weight: 600; }
      .ayuda { color: #475569; margin: 0 0 0.75rem; }
      .campo { width: 100%; }
    `,
  ],
})
export class AnularMarcaDescuentoDialogComponent {
  motivo = signal('');
  puedeConfirmar = computed(() => !!this.motivo().trim());

  constructor(
    private dialogRef: MatDialogRef<AnularMarcaDescuentoDialogComponent, string>,
    @Inject(MAT_DIALOG_DATA) public data: AnularMarcaDescuentoDialogData,
  ) {}

  cancelar(): void {
    this.dialogRef.close();
  }

  confirmar(): void {
    if (this.puedeConfirmar()) this.dialogRef.close(this.motivo().trim());
  }
}
