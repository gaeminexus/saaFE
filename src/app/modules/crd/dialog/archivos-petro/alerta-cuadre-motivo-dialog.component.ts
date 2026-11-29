import { Component, Inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

export interface AlertaCuadreMotivoDialogData {
  /** Texto de la alerta de cuadre de la carga. */
  alerta: string;
  /** Lo que se va a hacer: «aplicar los pagos de la carga», «confirmar la recepción»... */
  accion: string;
}

/**
 * L-10 — la carga tiene una alerta de cuadre (CRARALCD): para continuar hay que registrar una excepción con motivo.
 * Devuelve el motivo, o `undefined` si el usuario cancela.
 */
@Component({
  selector: 'app-alerta-cuadre-motivo-dialog',
  standalone: true,
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule],
  template: `
    <div class="alerta-dialog">
      <div class="cabecera">
        <mat-icon class="icono">warning</mat-icon>
        <h2 mat-dialog-title>La carga tiene una alerta de cuadre</h2>
      </div>
      <mat-dialog-content>
        <p class="alerta" role="alert">{{ data.alerta }}</p>
        <p class="ayuda">
          Para {{ data.accion }} hay que registrar una <strong>excepción con motivo</strong>. Queda guardada junto a la alerta,
          con su fecha y usuario, y vale también para el otro paso de esta carga.
        </p>
        <mat-form-field appearance="outline" class="campo">
          <mat-label>Motivo de la excepción *</mat-label>
          <textarea
            matInput
            rows="3"
            maxlength="500"
            [ngModel]="motivo()"
            (ngModelChange)="motivo.set($event)"
            name="motivoExcepcionAlerta"
            placeholder="Ej. Diferencia conocida: la línea sin rol se cuadra a mano"
            cdkFocusInitial
          ></textarea>
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="cancelar()">Cancelar</button>
        <button mat-raised-button color="warn" type="button" [disabled]="!motivo().trim()" (click)="confirmar()">
          Continuar con excepción
        </button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .alerta-dialog { width: min(600px, 92vw); max-width: 100%; box-sizing: border-box; padding: 0.5rem; }
      .cabecera { display: flex; align-items: center; gap: 0.6rem; }
      .icono { color: #d97706; flex-shrink: 0; }
      h2 { margin: 0; font-size: 1.2rem; font-weight: 600; }
      .alerta {
        margin: 0 0 0.75rem; padding: 0.6rem 0.8rem; background: #fffbeb; border-left: 3px solid #f59e0b;
        border-radius: 4px; color: #78350f; word-break: break-word; white-space: pre-line; max-height: 30vh; overflow: auto;
      }
      .ayuda { color: #475569; margin: 0 0 0.5rem; }
      .campo { width: 100%; }
      mat-dialog-actions { gap: 0.5rem; flex-wrap: wrap; }
    `,
  ],
})
export class AlertaCuadreMotivoDialogComponent {
  motivo = signal('');

  constructor(
    private dialogRef: MatDialogRef<AlertaCuadreMotivoDialogComponent, string>,
    @Inject(MAT_DIALOG_DATA) public data: AlertaCuadreMotivoDialogData,
  ) {}

  cancelar(): void {
    this.dialogRef.close();
  }

  confirmar(): void {
    const motivo = this.motivo().trim();
    if (motivo) this.dialogRef.close(motivo);
  }
}
