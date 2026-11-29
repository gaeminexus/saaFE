import { Component, Inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

export interface NoAceptarDocumentosDialogData {
  /** Una línea por documento (serie + emisor), para que el usuario vea qué está marcando. */
  documentos: string[];
}

/**
 * Lote #21 — «No aceptada»: el documento electrónico recibido no se registra porque no se acepta (servicio no recibido, factura
 * equivocada…). Pide un motivo obligatorio (hasta 500) y confirma. Devuelve el motivo, o `undefined` si cancela.
 */
@Component({
  selector: 'app-no-aceptar-documentos-dialog',
  standalone: true,
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule],
  template: `
    <div class="no-aceptar-dialog">
      <div class="cabecera">
        <mat-icon class="icono">block</mat-icon>
        <h2 mat-dialog-title>Marcar como no aceptada</h2>
      </div>
      <mat-dialog-content>
        <p class="ayuda">
          {{ data.documentos.length === 1 ? 'Se marcará este documento' : 'Se marcarán ' + data.documentos.length + ' documentos' }}
          como <strong>no aceptados</strong>. No se registrarán en el sistema; podrá revertirlo después.
        </p>
        <ul class="docs">
          @for (d of data.documentos; track $index) {
            <li>{{ d }}</li>
          }
        </ul>
        <mat-form-field appearance="outline" class="campo">
          <mat-label>Motivo *</mat-label>
          <textarea
            matInput
            rows="3"
            maxlength="500"
            [ngModel]="motivo()"
            (ngModelChange)="motivo.set($event)"
            name="motivoNoAceptada"
            placeholder="Ej. Servicio no recibido"
            cdkFocusInitial
          ></textarea>
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="cancelar()">Cancelar</button>
        <button mat-raised-button color="warn" type="button" [disabled]="!motivo().trim()" (click)="confirmar()">
          Marcar como no aceptada
        </button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .no-aceptar-dialog { width: min(560px, 92vw); max-width: 100%; box-sizing: border-box; padding: 0.5rem; }
      .cabecera { display: flex; align-items: center; gap: 0.6rem; }
      .icono { color: #d32f2f; flex-shrink: 0; }
      h2 { margin: 0; font-size: 1.2rem; font-weight: 600; }
      .ayuda { color: #475569; margin: 0 0 0.5rem; }
      .docs { margin: 0 0 0.75rem; padding: 0.4rem 0.8rem 0.4rem 1.6rem; background: #f1f5f9; border-radius: 4px; max-height: 20vh; overflow: auto; font-size: 0.88rem; }
      .campo { width: 100%; }
      mat-dialog-actions { gap: 0.5rem; flex-wrap: wrap; }
    `,
  ],
})
export class NoAceptarDocumentosDialogComponent {
  motivo = signal('');

  constructor(
    private dialogRef: MatDialogRef<NoAceptarDocumentosDialogComponent, string>,
    @Inject(MAT_DIALOG_DATA) public data: NoAceptarDocumentosDialogData,
  ) {}

  cancelar(): void {
    this.dialogRef.close();
  }

  confirmar(): void {
    const motivo = this.motivo().trim();
    if (motivo) this.dialogRef.close(motivo);
  }
}
