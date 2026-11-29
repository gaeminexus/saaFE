import { CommonModule } from '@angular/common';
import { Component, Inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { MaterialFormModule } from '../../../../shared/modules/material-form.module';
import { DecisionExcedente, DestinoExcedente, TipoAporteExcedente } from '../../model/cobros/destino-excedente';

export interface DestinoExcedenteCobroData {
  idPrestamo: number;
  etiquetaPrestamo: string;
  /** Lo que el operador digitó para el préstamo. */
  monto: number;
  /** Lo exigible del préstamo a la fecha del pago: vencidas más la cuota del mes de esa fecha. */
  exigible: number;
  tipos: TipoAporteExcedente[];
  /** Tipos que ya están en otra línea de aporte del cobro CON período de devengo: no se pueden mezclar. */
  tiposOcupados: number[];
  /** Con `false`, la devolución sale deshabilitada con este motivo. */
  motivoSinDevolucion: string | null;
}

/**
 * Diálogo del destino del excedente de UN préstamo cuando el monto supera lo exigible a la fecha del pago
 * (docs/crd/API-DESTINO-EXCEDENTE-COBROS.md §4). Cerrar con «Cancelar» devuelve `undefined`: no se envía nada.
 */
@Component({
  selector: 'app-destino-excedente-cobro-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MaterialFormModule],
  template: `
    <h2 mat-dialog-title>Excedente en el préstamo {{ data.etiquetaPrestamo }}</h2>
    <mat-dialog-content>
      <p>
        El monto cobrado ({{ moneda(data.monto) }}) supera lo exigible a la fecha del pago
        ({{ moneda(data.exigible) }}). Excedente: <b>{{ moneda(excedente) }}</b>. ¿Qué se hace con él?
      </p>

      <mat-radio-group [(ngModel)]="destino" class="opciones">
        <mat-radio-button value="SIGUIENTE_CUOTA">
          <b>Siguiente cuota</b> — se deja todo en el préstamo; el sistema lo aplica por prelación.
        </mat-radio-button>

        <mat-radio-button value="APORTE" [disabled]="tiposDisponibles.length === 0">
          <b>A aporte</b> — el excedente queda a favor del partícipe en su cuenta de aportes, sin período de devengo.
        </mat-radio-button>
        @if (tiposDisponibles.length === 0) {
          <p class="motivo">{{ motivoSinAporte }}</p>
        } @else if (destino === 'APORTE') {
          <mat-form-field appearance="outline" class="campo">
            <mat-label>Tipo de aporte</mat-label>
            <mat-select [(ngModel)]="idTipoAporte">
              @for (t of tiposDisponibles; track t.idTipoAporte) {
                <mat-option [value]="t.idTipoAporte">{{ t.nombre }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        }

        <mat-radio-button value="DEVOLUCION" [disabled]="!!data.motivoSinDevolucion">
          <b>Devolución</b> — se devuelve al partícipe (orden de pago en Tesorería).
        </mat-radio-button>
        @if (data.motivoSinDevolucion) {
          <p class="motivo">{{ data.motivoSinDevolucion }}</p>
        }
      </mat-radio-group>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="cancelar()">Cancelar</button>
      <button mat-flat-button color="primary" type="button" [disabled]="!puedeAceptar" (click)="aceptar()">Aceptar</button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .opciones { display: flex; flex-direction: column; gap: 8px; }
      .motivo { margin: 0 0 4px 32px; font-size: 12px; color: #b45309; }
      .campo { margin-left: 32px; width: 280px; }
    `,
  ],
})
export class DestinoExcedenteCobroDialogComponent {
  destino: DestinoExcedente = 'SIGUIENTE_CUOTA';
  idTipoAporte: number | null = null;
  readonly excedente: number;
  readonly tiposDisponibles: TipoAporteExcedente[];
  readonly motivoSinAporte: string;

  constructor(
    private ref: MatDialogRef<DestinoExcedenteCobroDialogComponent, DecisionExcedente>,
    @Inject(MAT_DIALOG_DATA) public data: DestinoExcedenteCobroData
  ) {
    this.excedente = +(data.monto - data.exigible).toFixed(2);
    this.tiposDisponibles = data.tipos.filter((t) => !data.tiposOcupados.includes(t.idTipoAporte));
    this.motivoSinAporte = data.tipos.length === 0
      ? 'El partícipe no tiene aportes de cesantía ni de jubilación'
      : 'Los aportes del partícipe ya están en el cobro con período de devengo: el excedente no se puede mezclar con ellos.';
    if (this.tiposDisponibles.length === 1) this.idTipoAporte = this.tiposDisponibles[0].idTipoAporte;
  }

  get puedeAceptar(): boolean {
    return this.destino !== 'APORTE' || this.idTipoAporte != null;
  }

  moneda(n: number): string {
    return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  aceptar(): void {
    if (!this.puedeAceptar) return;
    const sigue = this.destino === 'SIGUIENTE_CUOTA';
    this.ref.close({
      idPrestamo: this.data.idPrestamo,
      destino: this.destino,
      idTipoAporte: this.destino === 'APORTE' ? (this.idTipoAporte ?? undefined) : undefined,
      valorPrestamo: sigue ? this.data.monto : this.data.exigible,
      excedente: sigue ? 0 : this.excedente,
    });
  }

  cancelar(): void {
    this.ref.close(undefined);
  }
}
