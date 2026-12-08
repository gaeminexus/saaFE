import { CommonModule } from '@angular/common';
import { Component, Inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { MaterialFormModule } from '../../../../shared/modules/material-form.module';
import { hoyIso } from '../../forms/desembolsos/desembolso-util';

export interface DesembolsoDatosData {
  titulo: string;
  /** `armar`: fecha programada y observación. `autorizar`: observación y fecha contable. `generarYAutorizar`: las tres. */
  modo: 'armar' | 'autorizar' | 'generarYAutorizar';
  resumen?: string;
  fechaProgramada?: string | null;
  observacion?: string | null;
  textoConfirmar?: string;
}

export interface DesembolsoDatosResultado {
  fechaProgramada: string | null;
  observacion: string | null;
  fechaContable: string | null;
}

/** Datos opcionales al generar o autorizar un desembolso. Fechas `yyyy-MM-dd`. */
@Component({
  selector: 'app-desembolso-datos-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MaterialFormModule],
  template: `
    <h2 mat-dialog-title>{{ data.titulo }}</h2>
    <mat-dialog-content>
      @if (data.resumen) { <p>{{ data.resumen }}</p> }
      @if (data.modo !== 'autorizar') {
        <mat-form-field appearance="outline" class="campo">
          <mat-label>Fecha programada (opcional)</mat-label>
          <input matInput type="date" [(ngModel)]="fechaProgramada" />
        </mat-form-field>
      }
      @if (data.modo !== 'armar') {
        <mat-form-field appearance="outline" class="campo">
          <mat-label>Fecha contable de las órdenes</mat-label>
          <input matInput type="date" [max]="hoy" [(ngModel)]="fechaContable" />
          <mat-hint>No futura y con el mes abierto. Solo cuenta al autorizar el último nivel.</mat-hint>
        </mat-form-field>
      }
      <mat-form-field appearance="outline" class="campo">
        <mat-label>Observación (opcional)</mat-label>
        <textarea matInput rows="3" maxlength="300" [(ngModel)]="observacion"></textarea>
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="ref.close(null)">Cancelar</button>
      <button mat-flat-button color="primary" type="button" (click)="aceptar()">{{ data.textoConfirmar ?? 'Aceptar' }}</button>
    </mat-dialog-actions>
  `,
  styles: [`.campo { width: 100%; margin-top: 6px; }`],
})
export class DesembolsoDatosDialogComponent {
  readonly hoy = hoyIso();
  fechaProgramada: string;
  fechaContable = hoyIso();
  observacion: string;

  constructor(
    public ref: MatDialogRef<DesembolsoDatosDialogComponent, DesembolsoDatosResultado | null>,
    @Inject(MAT_DIALOG_DATA) public data: DesembolsoDatosData,
  ) {
    this.fechaProgramada = data.fechaProgramada ?? '';
    this.observacion = data.observacion ?? '';
  }

  aceptar(): void {
    this.ref.close({
      fechaProgramada: this.fechaProgramada || null,
      observacion: this.observacion.trim() || null,
      fechaContable: this.data.modo === 'armar' ? null : this.fechaContable || null,
    });
  }
}
