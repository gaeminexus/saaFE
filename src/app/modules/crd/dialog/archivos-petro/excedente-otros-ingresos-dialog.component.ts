import { Component, Inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

export interface ExcedenteOtrosIngresosDialogData {
  /** Texto del excedente: el del backend o el armado con los totales de la carga. */
  texto: string;
}

/**
 * N-14 (D-218) — las transferencias de Petro superan lo descontado en la carga. Si el excedente no tiene dueño puede llevarse a
 * 5.3.90.90 OTROS INGRESOS en el asiento transitorio, con aprobación explícita y motivo. Devuelve el motivo, o `undefined` si cancela.
 */
@Component({
  selector: 'app-excedente-otros-ingresos-dialog',
  standalone: true,
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule],
  template: `
    <div class="excedente-dialog">
      <div class="cabecera">
        <mat-icon class="icono">savings</mat-icon>
        <h2 mat-dialog-title>Excedente de las transferencias</h2>
      </div>
      <mat-dialog-content>
        <p class="texto" role="alert">{{ data.texto }}</p>
        <p class="advertencia">
          <mat-icon>warning</mat-icon>
          <span>
            Si continúa, el excedente se reconoce como <strong>ingreso de ASOPREP</strong> (cuenta 5.3.90.90 Otros ingresos, decisión
            D-218). Ese dinero <strong>no se devuelve</strong> ni se asigna a ningún partícipe. Hágalo solo si verificó que el excedente
            no tiene dueño.
          </span>
        </p>
        <mat-form-field appearance="outline" class="campo">
          <mat-label>Motivo *</mat-label>
          <textarea
            matInput
            rows="3"
            maxlength="500"
            [ngModel]="motivo()"
            (ngModelChange)="motivo.set($event)"
            name="motivoExcedente"
            placeholder="Ej. Verificado a detalle: el excedente no corresponde a ningún partícipe de la carga"
            cdkFocusInitial
          ></textarea>
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="cancelar()">Cancelar</button>
        <button mat-raised-button color="warn" type="button" [disabled]="!motivo().trim()" (click)="confirmar()">
          Llevar a otros ingresos y confirmar
        </button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .excedente-dialog { width: min(600px, 92vw); max-width: 100%; box-sizing: border-box; padding: 0.5rem; }
      .cabecera { display: flex; align-items: center; gap: 0.6rem; }
      .icono { color: #1976d2; flex-shrink: 0; }
      h2 { margin: 0; font-size: 1.2rem; font-weight: 600; }
      .texto { margin: 0 0 0.75rem; padding: 0.6rem 0.8rem; background: #f1f5f9; border-radius: 4px; word-break: break-word; white-space: pre-line; max-height: 25vh; overflow: auto; }
      .advertencia {
        display: flex; gap: 0.5rem; align-items: flex-start; margin: 0 0 0.75rem; padding: 0.6rem 0.8rem;
        background: #fffbeb; border-left: 3px solid #f59e0b; border-radius: 4px; color: #78350f;
      }
      .advertencia mat-icon { flex-shrink: 0; color: #d97706; }
      .campo { width: 100%; }
      mat-dialog-actions { gap: 0.5rem; flex-wrap: wrap; }
    `,
  ],
})
export class ExcedenteOtrosIngresosDialogComponent {
  motivo = signal('');

  constructor(
    private dialogRef: MatDialogRef<ExcedenteOtrosIngresosDialogComponent, string>,
    @Inject(MAT_DIALOG_DATA) public data: ExcedenteOtrosIngresosDialogData,
  ) {}

  cancelar(): void {
    this.dialogRef.close();
  }

  confirmar(): void {
    const motivo = this.motivo().trim();
    if (motivo) this.dialogRef.close(motivo);
  }
}
