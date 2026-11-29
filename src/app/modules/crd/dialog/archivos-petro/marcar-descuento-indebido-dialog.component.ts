import { DecimalPipe } from '@angular/common';
import { Component, Inject, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import { DestinoDescuentoIndebido, NOMBRE_DESTINO_DESCUENTO } from '../../model/descuento-indebido';

export interface MarcarDescuentoIndebidoDialogData {
  idFila: number;
  codigoPetro: string | number | null;
  totalDescontado: number;
}

export interface MarcarDescuentoIndebidoResultado {
  destino: DestinoDescuentoIndebido;
  /** `undefined` = todo lo descontado. */
  valor?: number;
  motivo: string;
}

/**
 * D18 — marcar una fila como DESCUENTO_INDEBIDO o PAGO_DE_MAS: destino, valor (opcional; vacío = todo lo descontado;
 * 0 < valor ≤ totalDescontado) y motivo obligatorio. Devuelve la selección, o `undefined` si cancela.
 */
@Component({
  selector: 'app-marcar-descuento-indebido-dialog',
  standalone: true,
  imports: [DecimalPipe, FormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, MatSelectModule],
  template: `
    <div class="marcar-dialog">
      <div class="cabecera">
        <mat-icon class="icono">flag</mat-icon>
        <h2 mat-dialog-title>Marcar fila {{ data.codigoPetro ?? data.idFila }}</h2>
      </div>
      <mat-dialog-content>
        <p class="ayuda">
          Total descontado en la fila: <strong>{{ data.totalDescontado | number: '1.2-2' }}</strong>. Se genera un asiento y la marca no se
          puede repetir.
        </p>
        <mat-form-field appearance="outline" class="campo">
          <mat-label>Destino *</mat-label>
          <mat-select [ngModel]="destino()" (ngModelChange)="destino.set($event)" name="destinoDescuento">
            @for (d of destinos; track d.valor) {
              <mat-option [value]="d.valor">{{ d.texto }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline" class="campo">
          <mat-label>Valor (opcional)</mat-label>
          <input matInput type="number" step="0.01" min="0.01" [ngModel]="valorTexto()" (ngModelChange)="valorTexto.set($event)" name="valorDescuento" />
          <mat-hint>Vacío = todo lo descontado. Si lo indica: mayor que 0 y hasta {{ data.totalDescontado | number: '1.2-2' }}</mat-hint>
          @if (valorInvalido()) {
            <mat-error>El valor debe ser mayor que 0 y no pasar de lo descontado</mat-error>
          }
        </mat-form-field>
        @if (valorInvalido()) {
          <p class="error" role="alert">El valor debe ser mayor que 0 y no pasar de {{ data.totalDescontado | number: '1.2-2' }}.</p>
        }
        <mat-form-field appearance="outline" class="campo">
          <mat-label>Motivo *</mat-label>
          <textarea matInput rows="3" maxlength="500" [ngModel]="motivo()" (ngModelChange)="motivo.set($event)" name="motivoDescuento"></textarea>
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="cancelar()">Cancelar</button>
        <button mat-raised-button color="warn" type="button" [disabled]="!puedeConfirmar()" (click)="confirmar()">Marcar</button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .marcar-dialog { width: min(520px, 92vw); max-width: 100%; box-sizing: border-box; padding: 0.5rem; }
      .cabecera { display: flex; align-items: center; gap: 0.6rem; }
      .icono { color: #d32f2f; flex-shrink: 0; }
      h2 { margin: 0; font-size: 1.2rem; font-weight: 600; }
      .ayuda { color: #475569; margin: 0 0 0.75rem; }
      .campo { width: 100%; }
      .error { color: #b71c1c; margin: 0 0 0.5rem; font-size: 0.85rem; }
      mat-dialog-actions { gap: 0.5rem; flex-wrap: wrap; }
    `,
  ],
})
export class MarcarDescuentoIndebidoDialogComponent {
  readonly destinos = (Object.keys(NOMBRE_DESTINO_DESCUENTO) as DestinoDescuentoIndebido[]).map((valor) => ({
    valor,
    texto: NOMBRE_DESTINO_DESCUENTO[valor],
  }));

  destino = signal<DestinoDescuentoIndebido | null>(null);
  valorTexto = signal<number | string | null>(null);
  motivo = signal('');

  /** `null` si se dejó vacío (= todo lo descontado). */
  private valor = computed(() => {
    const v = this.valorTexto();
    if (v === null || v === '' || v === undefined) return null;
    return Math.round(Number(v) * 100) / 100;
  });

  valorInvalido = computed(() => {
    const v = this.valor();
    if (v === null) return false;
    return isNaN(v) || v <= 0 || v > this.data.totalDescontado + 0.001;
  });

  puedeConfirmar = computed(() => !!this.destino() && !!this.motivo().trim() && !this.valorInvalido());

  constructor(
    private dialogRef: MatDialogRef<MarcarDescuentoIndebidoDialogComponent, MarcarDescuentoIndebidoResultado>,
    @Inject(MAT_DIALOG_DATA) public data: MarcarDescuentoIndebidoDialogData,
  ) {}

  cancelar(): void {
    this.dialogRef.close();
  }

  confirmar(): void {
    const destino = this.destino();
    if (!destino || !this.puedeConfirmar()) return;
    const valor = this.valor();
    this.dialogRef.close({ destino, ...(valor !== null ? { valor } : {}), motivo: this.motivo().trim() });
  }
}
