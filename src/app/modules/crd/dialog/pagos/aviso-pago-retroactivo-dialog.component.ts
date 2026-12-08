import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

/**
 * Aviso de cobro con fecha anterior a un pago ya registrado. Es una ADVERTENCIA, no un error: la operación sí quedó registrada.
 * Solo se cierra con el botón, para que no pase desapercibido.
 */
@Component({
  selector: 'app-aviso-pago-retroactivo-dialog',
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, MatIconModule],
  template: `
    <h2 mat-dialog-title class="titulo"><mat-icon>warning_amber</mat-icon> Aviso de pago retroactivo</h2>
    <mat-dialog-content>
      @for (aviso of avisos; track $index) {
        <p class="aviso" role="alert">{{ aviso }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-flat-button color="primary" type="button" mat-dialog-close cdkFocusInitial>Entendido</button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .titulo { display: flex; align-items: center; gap: 8px; }
      .titulo mat-icon { color: #b26a00; }
      .aviso { margin: 0 0 8px; padding: 10px 14px; border-left: 4px solid #f0a000; border-radius: 4px; background: #fff4e0; color: #5c3b00; white-space: pre-line; }
    `,
  ],
})
export class AvisoPagoRetroactivoDialogComponent {
  readonly avisos = inject<string[]>(MAT_DIALOG_DATA);
}

/** Abre el aviso solo si el backend mandó alguno; sin aviso no hace nada. */
export function avisarPagoRetroactivo(dialog: MatDialog, avisos: (string | null | undefined)[] | null | undefined): void {
  const textos = (avisos ?? []).filter((a): a is string => !!a?.trim());
  if (!textos.length) return;
  dialog.open(AvisoPagoRetroactivoDialogComponent, { data: textos, width: '560px', maxWidth: '96vw', disableClose: true });
}
