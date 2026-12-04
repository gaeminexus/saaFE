import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

/** Advertencia del backend tras una operación que SÍ se realizó; solo se cierra con el botón. */
@Component({
  selector: 'app-aviso-documento-dialog',
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, MatIconModule],
  template: `
    <h2 mat-dialog-title class="titulo"><mat-icon>warning_amber</mat-icon> Aviso</h2>
    <mat-dialog-content>
      <p class="aviso" role="alert">{{ data.aviso }}</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-flat-button color="primary" type="button" mat-dialog-close cdkFocusInitial>Entendido</button>
    </mat-dialog-actions>
  `,
  styles: [`
    .titulo { display: flex; align-items: center; gap: 8px; }
    .titulo mat-icon { color: #b26a00; }
    .aviso { margin: 0; padding: 10px 14px; border-left: 4px solid #f0a000; border-radius: 4px; background: #fff4e0; color: #5c3b00; white-space: pre-line; }
  `],
})
export class AvisoDocumentoDialogComponent {
  readonly data = inject<{ aviso: string }>(MAT_DIALOG_DATA);
}
