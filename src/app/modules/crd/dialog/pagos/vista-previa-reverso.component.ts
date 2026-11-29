import { CommonModule } from '@angular/common';
import { Component, effect, inject, input, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { empresaSesionCodigo } from '../../../../shared/services/empresa-sesion';
import { FuncionesDatosService } from '../../../../shared/services/funciones-datos.service';
import { NOMBRE_TIPO_OPERACION } from '../../model/pagos/catalogos-pago';
import { VistaPreviaReverso } from '../../model/reverso-cascada';
import { ReversoCascadaService } from '../../service/reverso-cascada.service';

/**
 * D11/D16 fase 1 — tabla de SOLO LECTURA con los eventos posteriores: cuáles se podrían re-aplicar y el motivo de los que no.
 * Dos modos: `anulacion` (necesita `idEvento`) y `abono` (necesita `idPrestamo` y `fecha` válida). Es informativa: no condiciona
 * ningún botón. Si falla, lo dice en su propia sección sin bloquear nada.
 */
@Component({
  selector: 'app-vista-previa-reverso',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatProgressSpinnerModule],
  template: `
    <div class="vpr">
      <div class="vpr-titulo">
        <mat-icon>history</mat-icon>
        Operaciones posteriores {{ modo() === 'anulacion' ? 'afectadas' : 'a la fecha del abono' }}
      </div>

      @if (cargando()) {
        <div class="vpr-cargando"><mat-spinner diameter="20"></mat-spinner> Consultando…</div>
      } @else if (error()) {
        <div class="vpr-error" role="alert"><mat-icon>info</mat-icon><span>{{ error() }}</span></div>
      } @else if (vista(); as v) {
        @if (v.impedimento) {
          <div class="vpr-impedimento" role="alert">
            <mat-icon>block</mat-icon>
            <span><b>Impedimento para re-aplicar:</b> {{ v.impedimento }}</span>
          </div>
        }

        @if (v.eventos?.length) {
          <div class="vpr-tabla">
            <table>
              <thead>
                <tr>
                  <th>#</th><th>Operación</th><th>Fecha</th><th class="num">Valor</th><th>Usuario</th>
                  <th>Mes</th><th>Cartera</th><th>Contab.</th><th>Re-aplicable</th><th>Motivo</th>
                </tr>
              </thead>
              <tbody>
                @for (e of v.eventos; track e.idEvento) {
                  <tr [class.original]="e.esElOriginal" [class.no-reaplicable]="!e.reaplicable">
                    <td>{{ e.idEvento }}@if (e.esElOriginal) { <span class="tag">a anular</span> }</td>
                    <td>{{ nombreTipo(e.tipoOperacion) }}@if (e.conCbcr) { <span class="tag">cobro</span> }</td>
                    <td>{{ formatFecha(e.fecha) }}</td>
                    <td class="num">{{ formatMoneda(e.valor) }}</td>
                    <td>{{ e.usuario || '—' }}</td>
                    <td>{{ e.mes || '—' }}</td>
                    <td>{{ e.carteraAbierta ? 'Abierta' : 'Cerrada' }}</td>
                    <td>{{ e.contableAbierta ? 'Abierta' : 'Cerrada' }}</td>
                    <td [class.ok]="e.reaplicable" [class.mal]="!e.reaplicable">{{ e.reaplicable ? 'Sí' : 'No' }}</td>
                    <td>{{ e.motivo || '—' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="vpr-nota">Solo informativo: no cambia lo que hace el botón. La re-aplicación se habilita más adelante.</div>
        } @else if (!v.impedimento) {
          <div class="vpr-vacio"><mat-icon>check_circle</mat-icon> No hay operaciones posteriores.</div>
        }
      }
    </div>
  `,
  styles: [
    `
      .vpr { border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.6rem 0.8rem; margin: 0.6rem 0; background: #f8fafc; }
      .vpr-titulo { display: flex; align-items: center; gap: 0.4rem; font-weight: 600; margin-bottom: 0.4rem; }
      .vpr-cargando, .vpr-vacio { display: flex; align-items: center; gap: 0.4rem; color: #475569; font-size: 0.9rem; }
      .vpr-error { display: flex; gap: 0.4rem; align-items: flex-start; color: #78350f; font-size: 0.88rem; }
      .vpr-impedimento { display: flex; gap: 0.5rem; align-items: flex-start; padding: 0.5rem 0.7rem; margin-bottom: 0.5rem; background: #ffebee; border-left: 4px solid #c62828; color: #b71c1c; border-radius: 4px; }
      .vpr-tabla { max-height: 28vh; overflow: auto; }
      table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
      th, td { padding: 3px 6px; text-align: left; white-space: nowrap; border-bottom: 1px solid #eef2f6; }
      td:last-child { white-space: normal; min-width: 160px; }
      th { position: sticky; top: 0; background: #f1f5f9; }
      .num { text-align: right; font-variant-numeric: tabular-nums; }
      tr.original { background: #eff6ff; }
      tr.no-reaplicable td:last-child { color: #b71c1c; }
      .ok { color: #2e7d32; font-weight: 600; }
      .mal { color: #b71c1c; font-weight: 600; }
      .tag { margin-left: 4px; padding: 0 5px; border-radius: 8px; background: #e0e7ff; color: #3730a3; font-size: 0.7rem; }
      .vpr-nota { margin-top: 0.4rem; color: #64748b; font-size: 0.78rem; }
    `,
  ],
})
export class VistaPreviaReversoComponent {
  private servicio = inject(ReversoCascadaService);
  private funcionesDatos = inject(FuncionesDatosService);

  modo = input.required<'anulacion' | 'abono'>();
  idEvento = input<number | null>(null);
  idPrestamo = input<number | null>(null);
  /** `yyyy-MM-dd`, o `null` si la fecha todavía no es válida (no se consulta). */
  fecha = input<string | null>(null);

  cargando = signal(false);
  error = signal<string | null>(null);
  vista = signal<VistaPreviaReverso | null>(null);

  private pedido = 0;

  constructor() {
    effect(() => {
      this.consultar(this.modo(), this.idEvento(), this.idPrestamo(), this.fecha(), empresaSesionCodigo());
    });
  }

  private consultar(
    modo: 'anulacion' | 'abono',
    idEvento: number | null,
    idPrestamo: number | null,
    fecha: string | null,
    idEmpresa: number | null,
  ): void {
    const n = ++this.pedido;
    this.vista.set(null);
    this.error.set(null);
    const listo = idEmpresa != null && (modo === 'anulacion' ? idEvento != null : idPrestamo != null && !!fecha);
    if (!listo) {
      this.cargando.set(false);
      return;
    }

    this.cargando.set(true);
    const peticion =
      modo === 'anulacion'
        ? this.servicio.vistaPreviaAnulacion(idEvento as number, idEmpresa as number)
        : this.servicio.vistaPreviaAbono(idPrestamo as number, fecha as string, idEmpresa as number);
    peticion.subscribe({
      next: (v) => {
        if (n !== this.pedido) return;
        this.cargando.set(false);
        this.vista.set(v);
      },
      error: (mensaje: string) => {
        if (n !== this.pedido) return;
        this.cargando.set(false);
        this.error.set(mensaje);
      },
    });
  }

  nombreTipo(tipo: string): string {
    return NOMBRE_TIPO_OPERACION[tipo] ?? tipo;
  }

  formatFecha(fecha: unknown): string {
    return this.funcionesDatos.formatoFecha(fecha, 2) || '—';
  }

  formatMoneda(n: number | null | undefined): string {
    return '$' + (n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
}
