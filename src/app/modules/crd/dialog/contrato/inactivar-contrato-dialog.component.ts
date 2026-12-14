import { CommonModule } from '@angular/common';
import { Component, Inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { MaterialFormModule } from '../../../../shared/modules/material-form.module';

export interface InactivarContratoDialogData {
  idContrato: number;
  nombreParticipe: string;
}

export interface InactivarContratoDialogResult {
  fechaTerminacion: Date;
  motivo: string;
}

/**
 * Pide la fecha de terminación y el motivo (obligatorios) para `PUT /cntr/{id}/inactivar`. No llama al
 * backend: la pantalla confirma y envía. Las reglas de la fecha (inicio del contrato, vigencias abiertas)
 * las valida el backend y su mensaje se muestra tal cual.
 */
@Component({
  selector: 'app-inactivar-contrato-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MaterialFormModule, MatIconModule],
  template: `
    <h2 mat-dialog-title>
      <mat-icon class="titulo-icono" color="warn">block</mat-icon>
      Inactivar contrato
    </h2>

    <mat-dialog-content>
      <p>Contrato <b>#{{ data.idContrato }}</b> — {{ data.nombreParticipe }}</p>

      <mat-form-field appearance="outline" class="ancho-total">
        <mat-label>Fecha de terminación</mat-label>
        <input matInput [matDatepicker]="picker" [(ngModel)]="fecha" required>
        <mat-datepicker-toggle matIconSuffix [for]="picker"></mat-datepicker-toggle>
        <mat-datepicker #picker></mat-datepicker>
      </mat-form-field>

      <mat-form-field appearance="outline" class="ancho-total">
        <mat-label>Motivo de terminación</mat-label>
        <textarea matInput rows="4" maxlength="2000" [(ngModel)]="motivo" required></textarea>
        <mat-hint align="end">{{ motivo.length }} / 2000</mat-hint>
      </mat-form-field>
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="cancelar()">Cancelar</button>
      <button mat-raised-button color="warn" type="button" (click)="continuar()" [disabled]="!puedeContinuar()">
        <mat-icon>block</mat-icon> Continuar
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    h2[mat-dialog-title] { display: flex; align-items: center; gap: 0.5rem; }
    .ancho-total { width: 100%; margin-top: 0.5rem; }
  `],
})
export class InactivarContratoDialogComponent {
  fecha: Date | null = new Date();
  motivo = '';

  constructor(
    private dialogRef: MatDialogRef<InactivarContratoDialogComponent, InactivarContratoDialogResult>,
    @Inject(MAT_DIALOG_DATA) public data: InactivarContratoDialogData,
  ) {}

  puedeContinuar(): boolean {
    return !!this.fecha && !isNaN(this.fecha.getTime()) && !!this.motivo.trim();
  }

  cancelar(): void {
    this.dialogRef.close();
  }

  continuar(): void {
    if (!this.puedeContinuar()) return;
    this.dialogRef.close({ fechaTerminacion: this.fecha!, motivo: this.motivo.trim() });
  }
}
