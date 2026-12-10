import { CommonModule } from '@angular/common';
import { Component, Inject, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { MaterialFormModule } from '../../../../shared/modules/material-form.module';
import { guardarArchivo } from '../../../../shared/services/descarga-reporte';
import { FuncionesDatosService } from '../../../../shared/services/funciones-datos.service';
import { formatearMoneda } from '../../../../shared/utils/moneda.util';
import { VersionLiquidacionPlazoVencido } from '../../model/plazo-vencido/plazo-vencido.model';
import { PlazoVencidoService } from '../../service/plazo-vencido.service';

export interface VersionesLiquidacionDialogData {
  idDeclaracion: number;
  numeroMemorando: string;
}

/** «Versiones de la liquidación» (§6bis): todas las versiones, de la más vieja a la más nueva, con PDF por versión (`?version=N`). */
@Component({
  selector: 'app-versiones-liquidacion-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MaterialFormModule, MatIconModule],
  template: `
    <h2 mat-dialog-title><mat-icon>history</mat-icon> Versiones de la liquidación — {{ data.numeroMemorando }}</h2>
    <mat-dialog-content>
      @if (cargando()) { <p>Cargando…</p> }
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (!cargando() && !error() && !versiones().length) { <p>Esta declaración no tiene liquidaciones.</p> }
      @if (versiones().length) {
        <table>
          <thead><tr><th>Versión</th><th>Corte</th><th class="n">Capital</th><th class="n">Int. vencido</th><th class="n">Desgrav.</th><th class="n">Seguro</th><th class="n">Mora</th><th class="n">Total</th><th class="n">Cuotas</th><th>Registró</th><th>Reemplazo</th><th></th></tr></thead>
          <tbody>
            @for (v of versiones(); track v.version) {
              <tr [class.vigente]="v.vigente">
                <td>{{ v.version }} @if (v.vigente) { <span class="chip">Vigente</span> }</td>
                <td>{{ fecha(v.fechaCorte) }}</td>
                <td class="n">{{ m(v.saldoCapital) }}</td><td class="n">{{ m(v.interesVencido) }}</td><td class="n">{{ m(v.desgravamen) }}</td>
                <td class="n">{{ m(v.seguroIncendio) }}</td><td class="n">{{ m(v.mora) }}</td><td class="n"><b>{{ m(v.total) }}</b></td><td class="n">{{ v.cuotasImpagas }}</td>
                <td>{{ v.usuario || '—' }}<br /><small>{{ fecha(v.fecha) }}</small></td>
                <td>@if (!v.vigente) { {{ v.usuarioReemplazo || '—' }}<br /><small>{{ fecha(v.fechaReemplazo) }}</small><br /><small>{{ v.motivoReemplazo }}</small> }</td>
                <td><button mat-stroked-button type="button" (click)="pdf(v)" matTooltip="PDF de esta versión"><mat-icon>picture_as_pdf</mat-icon></button></td>
              </tr>
            }
          </tbody>
        </table>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end"><button mat-button mat-dialog-close>Cerrar</button></mat-dialog-actions>
  `,
  styles: [`
    h2[mat-dialog-title] { display: flex; align-items: center; gap: 0.5rem; }
    table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
    th, td { padding: 0.3rem 0.4rem; border-bottom: 1px solid #e2e8f0; text-align: left; vertical-align: top; }
    .n { text-align: right; font-variant-numeric: tabular-nums; }
    tr.vigente td { background: #e8f5e9; }
    .chip { background: #c8e6c9; color: #1b5e20; border-radius: 10px; padding: 0 0.4rem; font-size: 0.75rem; }
    small { color: #64748b; }
    .error { color: #b71c1c; }
  `],
})
export class VersionesLiquidacionDialogComponent {
  private servicio = inject(PlazoVencidoService);
  private funcionesDatos = inject(FuncionesDatosService);

  versiones = signal<VersionLiquidacionPlazoVencido[]>([]);
  cargando = signal(true);
  error = signal<string | null>(null);

  constructor(@Inject(MAT_DIALOG_DATA) public data: VersionesLiquidacionDialogData) {
    this.servicio.versionesLiquidacion(data.idDeclaracion).subscribe({
      next: (l) => { this.versiones.set(l ?? []); this.cargando.set(false); },
      error: (e: Error) => { this.error.set(e.message); this.cargando.set(false); },
    });
  }

  m(x: number | null | undefined): string {
    return x == null ? '—' : formatearMoneda(x);
  }

  fecha(f: unknown): string {
    if (!f) return '—';
    const d = this.funcionesDatos.convertirFechaDesdeBackend(f as any);
    return (d && this.funcionesDatos.formatoFecha(d, FuncionesDatosService.SOLO_FECHA)) || String(f);
  }

  pdf(v: VersionLiquidacionPlazoVencido): void {
    this.servicio.liquidacionDocumento(this.data.idDeclaracion, 'PDF', v.version).subscribe({
      next: (doc) => guardarArchivo(doc.blob, doc.nombreArchivo || `LIQUIDACION_${this.data.numeroMemorando}_v${v.version}.pdf`),
      error: (e: Error) => this.error.set(e.message),
    });
  }
}
