import { Component, Inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

export interface CobroDuplicadoDialogData {
  /** Texto del backend desde el código `POSIBLE_COBRO_DUPLICADO: …` (sin el prefijo «Error al … cobro: »). */
  mensaje: string;
}

/**
 * L-9 — el backend detectó un posible cobro duplicado (referencia «9»/«09»). El usuario puede cancelar («No registrar»)
 * o declarar que es otro depósito y registrarlo igual con un motivo obligatorio. Devuelve el motivo, o `undefined` si cancela.
 * Contrato: docs/crd/API-OMISION-COBRO-DUPLICADO.md §«Registro y reenvío».
 */
@Component({
  selector: 'app-cobro-duplicado-dialog',
  standalone: true,
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule],
  template: `
    <div class="duplicado-dialog">
      <div class="cabecera">
        <mat-icon class="icono">content_copy</mat-icon>
        <h2 mat-dialog-title>Posible cobro duplicado</h2>
      </div>
      <mat-dialog-content>
        <p class="mensaje" role="alert">{{ data.mensaje }}</p>
        <p class="ayuda">
          Si es realmente <strong>otro depósito</strong>, regístrelo igual explicando por qué. El motivo queda en la
          observación del cobro.
        </p>
        <mat-form-field appearance="outline" class="campo">
          <mat-label>Motivo *</mat-label>
          <textarea
            matInput
            rows="3"
            maxlength="500"
            [ngModel]="motivo()"
            (ngModelChange)="motivo.set($event)"
            name="motivoOmision"
            placeholder="Ej. Son dos depósitos distintos del mismo día: ventanilla y transferencia"
            cdkFocusInitial
          ></textarea>
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="cancelar()">No registrar</button>
        <button mat-raised-button color="warn" type="button" [disabled]="!motivo().trim()" (click)="confirmar()">
          Es otro depósito: registrar con motivo
        </button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .duplicado-dialog { width: min(560px, 92vw); max-width: 100%; box-sizing: border-box; padding: 0.5rem; }
      .cabecera { display: flex; align-items: center; gap: 0.6rem; }
      .icono { color: #d97706; flex-shrink: 0; }
      h2 { margin: 0; font-size: 1.2rem; font-weight: 600; }
      .mensaje {
        margin: 0 0 0.75rem; padding: 0.6rem 0.8rem; background: #fffbeb; border-left: 3px solid #f59e0b;
        border-radius: 4px; color: #78350f; word-break: break-word; white-space: pre-line;
      }
      .ayuda { color: #475569; margin: 0 0 0.5rem; }
      .campo { width: 100%; }
      mat-dialog-actions { gap: 0.5rem; flex-wrap: wrap; }
    `,
  ],
})
export class CobroDuplicadoDialogComponent {
  motivo = signal('');

  constructor(
    private dialogRef: MatDialogRef<CobroDuplicadoDialogComponent, string>,
    @Inject(MAT_DIALOG_DATA) public data: CobroDuplicadoDialogData,
  ) {}

  cancelar(): void {
    this.dialogRef.close();
  }

  confirmar(): void {
    const motivo = this.motivo().trim();
    if (motivo) this.dialogRef.close(motivo);
  }
}
