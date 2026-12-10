import { CommonModule } from '@angular/common';
import { Component, Inject, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { MaterialFormModule } from '../../../../shared/modules/material-form.module';
import { usuarioSesion } from '../../../../shared/services/usuario-sesion';
import { formatearMoneda } from '../../../../shared/utils/moneda.util';
import {
  DeclaracionPlazoVencido,
  LiquidacionPlazoVencido,
  VistaPreviaLiquidacionPlazoVencido,
} from '../../model/plazo-vencido/plazo-vencido.model';
import { PlazoVencidoService } from '../../service/plazo-vencido.service';

export interface ReliquidarDeclaracionDialogData {
  declaracion: DeclaracionPlazoVencido;
}

function hoyIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * «Recalcular liquidación» (§6bis): fecha (hoy por defecto, no futura) y motivo; «Vista previa» muestra lado a lado la
 * liquidación vigente y la recalculada (solo lectura); «Confirmar» llama a `reliquidar` y cierra con la declaración nueva.
 * Los errores del BE (409 NO_LIQUIDADA, 409 DECLARACION_REVERTIDA, 400 PARAMETRO_INVALIDO…) se muestran tal cual.
 */
@Component({
  selector: 'app-reliquidar-declaracion-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MaterialFormModule, MatIconModule],
  template: `
    <h2 mat-dialog-title><mat-icon>calculate</mat-icon> Recalcular liquidación</h2>
    <mat-dialog-content>
      <p>Memorando <b>{{ data.declaracion.numeroMemorando }}</b> — {{ data.declaracion.nombreParticipe }}</p>

      <div class="fila">
        <mat-form-field appearance="outline">
          <mat-label>Fecha de corte</mat-label>
          <input matInput type="date" [ngModel]="fechaCorte()" (ngModelChange)="cambiarFecha($event)" [max]="hoy" required />
        </mat-form-field>
        <button mat-stroked-button type="button" (click)="vistaPrevia()" [disabled]="!fechaValida() || cargando()">
          <mat-icon>visibility</mat-icon> Vista previa
        </button>
      </div>

      @if (previa(); as p) {
        <table class="comparacion">
          <thead><tr><th>Concepto</th><th class="n">Vigente</th><th class="n">Recalculada</th></tr></thead>
          <tbody>
            @for (f of filas(p); track f.nombre) {
              <tr [class.cambia]="f.vigente !== f.nueva"><td>{{ f.nombre }}</td><td class="n">{{ f.fVigente }}</td><td class="n">{{ f.fNueva }}</td></tr>
            }
          </tbody>
        </table>
      }

      <mat-form-field appearance="outline" class="ancho-total">
        <mat-label>Motivo</mat-label>
        <textarea matInput rows="3" maxlength="500" [(ngModel)]="motivo" required></textarea>
      </mat-form-field>

      @if (error()) { <p class="error" role="alert"><mat-icon>error_outline</mat-icon> {{ error() }}</p> }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" (click)="cerrar()" [disabled]="cargando()">Cancelar</button>
      <button mat-raised-button color="primary" type="button" (click)="confirmar()" [disabled]="!puedeConfirmar()">
        <mat-icon>check</mat-icon> Confirmar
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    h2[mat-dialog-title] { display: flex; align-items: center; gap: 0.5rem; }
    .fila { display: flex; gap: 0.75rem; align-items: center; flex-wrap: wrap; }
    .ancho-total { width: 100%; margin-top: 0.5rem; }
    .comparacion { width: 100%; border-collapse: collapse; margin: 0.5rem 0 0.75rem; font-size: 0.9rem; }
    .comparacion th, .comparacion td { padding: 0.3rem 0.5rem; border-bottom: 1px solid #e2e8f0; text-align: left; }
    .comparacion .n { text-align: right; font-variant-numeric: tabular-nums; }
    .comparacion tr.cambia td { background: #fff8e1; }
    .error { display: flex; gap: 0.4rem; color: #b71c1c; }
  `],
})
export class ReliquidarDeclaracionDialogComponent {
  private servicio = inject(PlazoVencidoService);
  private dialogRef = inject(MatDialogRef<ReliquidarDeclaracionDialogComponent, DeclaracionPlazoVencido | undefined>);

  readonly hoy = hoyIso();
  fechaCorte = signal(hoyIso());
  motivo = '';
  previa = signal<VistaPreviaLiquidacionPlazoVencido | null>(null);
  cargando = signal(false);
  error = signal<string | null>(null);

  constructor(@Inject(MAT_DIALOG_DATA) public data: ReliquidarDeclaracionDialogData) {}

  fechaValida(): boolean {
    const f = this.fechaCorte();
    return !!f && f <= this.hoy;
  }

  cambiarFecha(f: string): void {
    this.fechaCorte.set(f);
    this.previa.set(null); // la comparación mostrada ya no es de esta fecha
  }

  puedeConfirmar(): boolean {
    return this.fechaValida() && this.motivo.trim().length > 0 && !this.cargando();
  }

  vistaPrevia(): void {
    if (!this.fechaValida()) return;
    this.cargando.set(true);
    this.error.set(null);
    this.servicio.vistaPreviaLiquidacion(this.data.declaracion.idDeclaracion, this.fechaCorte()).subscribe({
      next: (p) => { this.previa.set(p); this.cargando.set(false); },
      error: (e: Error) => { this.error.set(e.message); this.cargando.set(false); },
    });
  }

  confirmar(): void {
    if (!this.puedeConfirmar()) return;
    this.cargando.set(true);
    this.error.set(null);
    this.servicio
      .reliquidar(this.data.declaracion.idDeclaracion, { fechaCorte: this.fechaCorte(), usuario: usuarioSesion(), motivo: this.motivo.trim() })
      .subscribe({
        next: (d) => this.dialogRef.close(d),
        error: (e: Error) => { this.error.set(e.message); this.cargando.set(false); },
      });
  }

  cerrar(): void {
    this.dialogRef.close(undefined);
  }

  /** Vigente (la de la declaración) contra recalculada, concepto por concepto. */
  filas(p: VistaPreviaLiquidacionPlazoVencido): { nombre: string; vigente: number | null; nueva: number; fVigente: string; fNueva: string }[] {
    const v: LiquidacionPlazoVencido | null = this.data.declaracion.liquidacion;
    const m = (x: number | null | undefined) => (x == null ? '—' : formatearMoneda(x));
    const fila = (nombre: string, vig: number | null | undefined, nue: number, dinero = true) => ({
      nombre, vigente: vig ?? null, nueva: nue, fVigente: dinero ? m(vig) : (vig ?? '—').toString(), fNueva: dinero ? m(nue) : nue.toString(),
    });
    return [
      fila('Saldo de capital', v?.saldoCapital, p.saldoCapital),
      fila('Interés vencido', v?.interesVencido, p.interesVencido),
      fila('Desgravamen', v?.desgravamen, p.desgravamen),
      fila('Seguro de incendio', v?.seguroIncendio, p.seguroIncendio),
      fila('Mora', v?.mora, p.mora),
      fila('Total', v?.total, p.total),
      fila('Cuotas impagas', v?.cuotasImpagas, p.cuotasImpagas, false),
    ];
  }
}
