import { DecimalPipe } from '@angular/common';
import { Component, Inject, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Observable } from 'rxjs';

import { ResultadoNormalizacionSaldoOtros } from '../../model/normalizacion-saldo-otros';
import { NormalizacionSaldoOtrosService } from '../../service/normalizacion-saldo-otros.service';

export type ModoNormalizacionSaldoOtros = 'normalizar' | 'reversar';

export interface NormalizarSaldoOtrosDialogData {
  modo: ModoNormalizacionSaldoOtros;
  idEmpresa: number;
  /** Para `normalizar`: el mes que se cierra. */
  anio?: number;
  mes?: number;
  /** «Septiembre 2026» (solo para el título). */
  periodo?: string;
  /** Para `reversar`: el préstamo. */
  idPrestamo?: number;
}

/**
 * N-5 — «Revisar y normalizar» el saldo otros (`DTPRSLOT`) sin respaldo, que bloquea el cierre de cartera (C35), o revertirlo por
 * préstamo. Al abrir llama con `simular=true` y muestra la tabla; el botón pide un motivo obligatorio y llama con `simular=false`.
 * Devuelve `true` si se aplicó algo (el llamador vuelve a previsualizar / recarga).
 */
@Component({
  selector: 'app-normalizar-saldo-otros-dialog',
  standalone: true,
  imports: [
    DecimalPipe,
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
  ],
  template: `
    <div class="normalizar-dialog">
      <div class="cabecera">
        <mat-icon class="icono">{{ esReverso ? 'undo' : 'build' }}</mat-icon>
        <h2 mat-dialog-title>{{ titulo }}</h2>
      </div>

      <mat-dialog-content>
        @if (cargando()) {
          <div class="centro"><mat-spinner diameter="36"></mat-spinner></div>
        }

        @if (error()) {
          <p class="error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></p>
        }

        @if (resultado(); as r) {
          <p class="mensaje">{{ r.mensaje }}</p>

          @if (!aplicado()) {
            <div class="resumen">
              <span><strong>{{ r.cuotas }}</strong> cuota(s)</span>
              <span><strong>{{ r.prestamos }}</strong> préstamo(s)</span>
              <span>Total: <strong>{{ r.total | number: '1.2-2' }}</strong></span>
            </div>
          } @else {
            <div class="resumen ok">
              <mat-icon>check_circle</mat-icon>
              <span>{{ esReverso ? 'Restauradas' : 'Normalizadas' }}: <strong>{{ r.normalizadas }}</strong> cuota(s).</span>
            </div>
          }

          @if (r.detalle?.length) {
            <div class="tabla-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Préstamo</th>
                    <th>Operación</th>
                    <th>Estado</th>
                    <th class="num">Cuota</th>
                    <th class="num">Valor actual</th>
                    <th class="num">Respaldado</th>
                    <th class="num">Valor nuevo</th>
                  </tr>
                </thead>
                <tbody>
                  @for (d of r.detalle; track $index) {
                    <tr>
                      <td>{{ d.idPrestamo }}</td>
                      <td>{{ d.operacion ?? '—' }}</td>
                      <td>{{ d.estadoPrestamo ?? '—' }}</td>
                      <td class="num">{{ d.numeroCuota }}</td>
                      <td class="num">{{ d.valorActual | number: '1.2-2' }}</td>
                      <td class="num">{{ d.respaldado | number: '1.2-2' }}</td>
                      <td class="num">{{ d.valorNuevo | number: '1.2-2' }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }

          @if (r.omitidas?.length) {
            <div class="omitidas">
              <strong>No se restauraron:</strong>
              <ul>
                @for (o of r.omitidas; track $index) {
                  <li>{{ o }}</li>
                }
              </ul>
            </div>
          }
        }

        @if (puedeAplicar()) {
          <p class="ayuda">
            {{ esReverso
              ? 'Restaura el valor anterior de las cuotas que siguen en lo respaldado.'
              : 'Deja cada cuota con el valor respaldado por sus pagos. No genera asientos ni toca pagos, estados ni saldos; queda rastro en el historial de la cuota.' }}
          </p>
          <mat-form-field appearance="outline" class="campo">
            <mat-label>Motivo *</mat-label>
            <textarea matInput rows="2" maxlength="500" [ngModel]="motivo()" (ngModelChange)="motivo.set($event)" name="motivoNormalizacion"></textarea>
          </mat-form-field>
        }
      </mat-dialog-content>

      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="cerrar()">{{ aplicado() ? 'Cerrar' : 'Cancelar' }}</button>
        @if (puedeAplicar()) {
          <button mat-raised-button color="warn" type="button" [disabled]="!motivo().trim() || aplicando()" (click)="aplicar()">
            {{ aplicando() ? 'Aplicando…' : esReverso ? 'Revertir' : 'Normalizar' }}
          </button>
        }
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .normalizar-dialog { width: min(860px, 94vw); max-width: 100%; box-sizing: border-box; padding: 0.5rem; }
      .cabecera { display: flex; align-items: center; gap: 0.6rem; }
      .icono { color: #1976d2; flex-shrink: 0; }
      h2 { margin: 0; font-size: 1.2rem; font-weight: 600; }
      .centro { display: flex; justify-content: center; padding: 1rem; }
      .error { display: flex; gap: 0.5rem; align-items: flex-start; padding: 0.6rem 0.8rem; background: #ffebee; color: #b71c1c; border-radius: 6px; word-break: break-word; }
      .error mat-icon { flex-shrink: 0; }
      .mensaje { color: #334155; margin: 0 0 0.6rem; word-break: break-word; }
      .resumen { display: flex; flex-wrap: wrap; gap: 1rem; margin-bottom: 0.6rem; font-size: 0.95rem; }
      .resumen.ok { color: #2e7d32; align-items: center; gap: 0.4rem; }
      .tabla-wrapper { max-height: 40vh; overflow: auto; border: 1px solid #e2e8f0; border-radius: 6px; margin-bottom: 0.7rem; }
      table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
      th, td { padding: 4px 8px; text-align: left; white-space: nowrap; border-bottom: 1px solid #eef2f6; }
      th { position: sticky; top: 0; background: #f1f5f9; }
      .num { text-align: right; font-variant-numeric: tabular-nums; }
      .omitidas { background: #fffbeb; border-left: 3px solid #f59e0b; padding: 0.4rem 0.8rem; border-radius: 4px; margin-bottom: 0.7rem; font-size: 0.85rem; }
      .omitidas ul { margin: 0.2rem 0 0; padding-left: 1.1rem; }
      .ayuda { color: #475569; margin: 0 0 0.5rem; font-size: 0.9rem; }
      .campo { width: 100%; }
      mat-dialog-actions { gap: 0.5rem; flex-wrap: wrap; }
    `,
  ],
})
export class NormalizarSaldoOtrosDialogComponent implements OnInit {
  cargando = signal(true);
  aplicando = signal(false);
  aplicado = signal(false);
  error = signal<string | null>(null);
  resultado = signal<ResultadoNormalizacionSaldoOtros | null>(null);
  motivo = signal('');

  /** Hay algo que aplicar: la simulación encontró cuotas y todavía no se aplicó. */
  puedeAplicar = computed(() => {
    const r = this.resultado();
    return !!r && r.cuotas > 0 && !this.aplicado();
  });

  constructor(
    private dialogRef: MatDialogRef<NormalizarSaldoOtrosDialogComponent, boolean>,
    private servicio: NormalizacionSaldoOtrosService,
    @Inject(MAT_DIALOG_DATA) public data: NormalizarSaldoOtrosDialogData,
  ) {}

  get esReverso(): boolean {
    return this.data.modo === 'reversar';
  }

  get titulo(): string {
    return this.esReverso
      ? `Revertir la normalización del saldo otros — préstamo ${this.data.idPrestamo}`
      : `Normalizar el saldo otros sin respaldo${this.data.periodo ? ' — ' + this.data.periodo : ''}`;
  }

  ngOnInit(): void {
    this.llamar(true).subscribe({
      next: (r) => {
        this.resultado.set(r);
        this.cargando.set(false);
      },
      error: (mensaje: string) => {
        this.error.set(mensaje);
        this.cargando.set(false);
      },
    });
  }

  private llamar(simular: boolean, motivo?: string): Observable<ResultadoNormalizacionSaldoOtros> {
    const d = this.data;
    return this.esReverso
      ? this.servicio.reversar(d.idEmpresa, d.idPrestamo as number, simular, motivo)
      : this.servicio.normalizar(d.idEmpresa, d.anio as number, d.mes as number, simular, motivo);
  }

  aplicar(): void {
    const motivo = this.motivo().trim();
    if (!motivo || this.aplicando()) return;
    this.aplicando.set(true);
    this.error.set(null);
    this.llamar(false, motivo).subscribe({
      next: (r) => {
        this.resultado.set(r);
        this.aplicado.set(true);
        this.aplicando.set(false);
      },
      error: (mensaje: string) => {
        this.error.set(mensaje);
        this.aplicando.set(false);
      },
    });
  }

  cerrar(): void {
    this.dialogRef.close(this.aplicado());
  }
}
