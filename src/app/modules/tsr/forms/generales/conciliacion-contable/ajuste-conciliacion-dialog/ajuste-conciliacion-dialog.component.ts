import { DecimalPipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MaterialFormModule } from '../../../../../../shared/modules/material-form.module';

export interface AjusteConciliacionDialogData {
  /** Cuántas líneas de contabilidad se van a conciliar. */
  lineas: number;
  /** Suma neta de esas líneas. */
  suma: number;
}

export interface AjusteConciliacionResultado {
  motivo: string;
  referencia: string;
}

export const MAX_MOTIVO_AJUSTE = 500;
export const MAX_REFERENCIA_AJUSTE = 100;

/** Pide motivo y referencia (obligatorios) para conciliar líneas de contabilidad sin fila de extracto. */
@Component({
  selector: 'app-ajuste-conciliacion-dialog',
  standalone: true,
  imports: [FormsModule, MatDialogModule, MaterialFormModule, DecimalPipe],
  template: `
    <h2 mat-dialog-title>Conciliar como ajuste</h2>

    <mat-dialog-content>
      <p class="aviso-ajuste">
        Solo para regularizar partidas de períodos anteriores que no pasan por el extracto. El cierre igual exige que
        la ecuación cuadre.
      </p>

      <p class="suma-ajuste">
        {{ data.lineas }} línea(s) de contabilidad · suma <strong>\${{ data.suma | number: '1.2-2' }}</strong>
      </p>

      <mat-form-field appearance="outline" class="campo-ajuste">
        <mat-label>Motivo</mat-label>
        <textarea matInput [(ngModel)]="motivo" rows="4" [maxlength]="maxMotivo" required
                  placeholder="Por qué se regulariza esta partida"></textarea>
        <mat-hint align="end">{{ motivo.length }}/{{ maxMotivo }}</mat-hint>
      </mat-form-field>

      <mat-form-field appearance="outline" class="campo-ajuste">
        <mat-label>Referencia</mat-label>
        <input matInput [(ngModel)]="referencia" [maxlength]="maxReferencia" required autocomplete="off"
               placeholder="Ej.: número de cheque o de documento" />
        <mat-hint align="end">{{ referencia.length }}/{{ maxReferencia }}</mat-hint>
      </mat-form-field>
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="cancelar()">Cancelar</button>
      <button mat-raised-button color="primary" type="button" [disabled]="!puedeConfirmar" (click)="confirmar()">
        Conciliar como ajuste
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .aviso-ajuste {
        margin: 0 0 12px;
        padding: 8px 12px;
        border-left: 4px solid #f9a825;
        background: #fff8e1;
        border-radius: 4px;
        font-size: 13px;
      }
      .suma-ajuste {
        margin: 0 0 12px;
      }
      .campo-ajuste {
        width: 100%;
        margin-bottom: 4px;
      }
    `,
  ],
})
export class AjusteConciliacionDialogComponent {
  readonly data = inject<AjusteConciliacionDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<AjusteConciliacionDialogComponent, AjusteConciliacionResultado | null>);

  readonly maxMotivo = MAX_MOTIVO_AJUSTE;
  readonly maxReferencia = MAX_REFERENCIA_AJUSTE;

  motivo = '';
  referencia = '';

  get puedeConfirmar(): boolean {
    return (
      this.motivo.trim().length > 0 &&
      this.motivo.length <= this.maxMotivo &&
      this.referencia.trim().length > 0 &&
      this.referencia.length <= this.maxReferencia
    );
  }

  confirmar(): void {
    if (!this.puedeConfirmar) return;
    this.ref.close({ motivo: this.motivo.trim(), referencia: this.referencia.trim() } as AjusteConciliacionResultado);
  }

  cancelar(): void {
    this.ref.close(null);
  }
}
