import { Component, Inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { MaterialFormModule } from '../../../../shared/modules/material-form.module';
import { VistaPreviaReversoComponent } from './vista-previa-reverso.component';

export interface AnularOperacionDialogData {
  titulo: string;
  advertencia?: string;
  /** Evento que se anula: con él se consulta la vista previa de los posteriores (D11/D16 fase 1, informativa). */
  idEvento: number;
}

/**
 * Anulación de una operación de préstamo: motivo obligatorio y doble confirmación (igual que el diálogo genérico de motivo),
 * más la vista previa INFORMATIVA de los eventos posteriores que el reverso afectaría. La vista previa no condiciona el botón.
 * Devuelve el motivo, o `null` si cancela.
 */
@Component({
  selector: 'app-anular-operacion-dialog',
  standalone: true,
  imports: [FormsModule, MatDialogModule, MaterialFormModule, VistaPreviaReversoComponent],
  template: `
    <h2 mat-dialog-title>{{ data.titulo }}</h2>

    <mat-dialog-content>
      @if (data.advertencia) {
        <p class="advertencia">{{ data.advertencia }}</p>
      }

      <app-vista-previa-reverso modo="anulacion" [idEvento]="data.idEvento" />

      <mat-form-field appearance="outline" style="width: 100%;">
        <mat-label>Motivo</mat-label>
        <textarea matInput [ngModel]="motivo()" (ngModelChange)="motivo.set($event)" rows="3" maxlength="300"
                  placeholder="Explique el motivo de esta acción" required></textarea>
        <mat-hint align="end">{{ motivo().length }}/300</mat-hint>
      </mat-form-field>

      <mat-checkbox [ngModel]="confirmado()" (ngModelChange)="confirmado.set($event)" color="warn">
        Entiendo que esta acción revierte los pagos y movimientos ya registrados.
      </mat-checkbox>
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button mat-button (click)="cancelar()">Cancelar</button>
      <button mat-raised-button color="warn" [disabled]="!puedeConfirmar()" (click)="confirmar()">Anular operación</button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .advertencia { margin-bottom: 12px; color: #c62828; }
      mat-checkbox { display: block; margin-top: 4px; }
    `,
  ],
})
export class AnularOperacionDialogComponent {
  motivo = signal('');
  confirmado = signal(false);

  constructor(
    private dialogRef: MatDialogRef<AnularOperacionDialogComponent, string | null>,
    @Inject(MAT_DIALOG_DATA) public data: AnularOperacionDialogData,
  ) {}

  puedeConfirmar(): boolean {
    return !!this.motivo().trim() && this.confirmado();
  }

  confirmar(): void {
    if (this.puedeConfirmar()) this.dialogRef.close(this.motivo().trim());
  }

  cancelar(): void {
    this.dialogRef.close(null);
  }
}
