import { CommonModule } from '@angular/common';
import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';

import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { usuarioSesion } from '../../../../../shared/services/usuario-sesion';
import {
  MarcarDescuentoIndebidoDialogComponent,
  MarcarDescuentoIndebidoResultado,
} from '../../../dialog/archivos-petro/marcar-descuento-indebido-dialog.component';
import {
  AnularMarcaDescuentoDialogComponent,
} from '../../../dialog/archivos-petro/anular-marca-descuento-dialog.component';
import { FilaDescuentoIndebido, NOMBRE_DESTINO_DESCUENTO, NOMBRE_FORMA_DESCUENTO, NOMBRE_TIPO_APORTE } from '../../../model/descuento-indebido';
import { DescuentoIndebidoService } from '../../../service/descuento-indebido.service';

/**
 * D18 — «Descuento indebido / pago de más» de una carga Petro/ARCH ya procesada. Se carga al abrir el panel. Solo lectura salvo
 * «Marcar» por fila; una fila marcada no se vuelve a marcar (se muestra la marca, quién, cuándo y el asiento). Sin nombres de
 * personas: código de la fila y rol de Petro tal como vienen.
 */
@Component({
  selector: 'app-descuento-indebido-seccion',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatCheckboxModule, MatExpansionModule, MatIconModule, MatProgressSpinnerModule],
  template: `
    <mat-expansion-panel class="di-panel" (opened)="alAbrir()">
      <mat-expansion-panel-header>
        <mat-panel-title><mat-icon>flag</mat-icon>&nbsp;Descuento indebido / pago de más</mat-panel-title>
      </mat-expansion-panel-header>

      <div class="di-barra">
        <mat-checkbox [ngModel]="todas()" (ngModelChange)="cambiarTodas($event)">Ver todas las filas descontadas</mat-checkbox>
        <button mat-icon-button type="button" (click)="cargar()" [disabled]="cargando()" aria-label="Actualizar"><mat-icon>refresh</mat-icon></button>
      </div>

      @if (cargando()) {
        <div class="di-centro"><mat-spinner diameter="28"></mat-spinner></div>
      } @else if (error()) {
        <p class="di-error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></p>
      } @else if (!filas().length) {
        <p class="di-vacio">No hay filas {{ todas() ? 'descontadas' : 'con descuento indebido' }} en esta carga.</p>
      } @else {
        <div class="di-tabla">
          <table>
            <thead>
              <tr>
                <th>Fila</th><th>Rol Petro</th><th>Producto</th><th class="num">Aporte</th><th class="num">Total descontado</th><th class="num">Sin aplicar</th>
                <th>Préstamo</th><th>Novedades carga</th><th>Novedades financieras</th><th>Marca</th><th></th>
              </tr>
            </thead>
            <tbody>
              @for (f of filas(); track f.idFila) {
                <tr [class.marcada]="!!f.destino">
                  <td>{{ f.idFila }}</td>
                  <td>{{ f.codigoPetro ?? '—' }}</td>
                  <td>{{ f.producto || '—' }}</td>
                  <td class="num">{{ f.aporte | number: '1.2-2' }}</td>
                  <td class="num">{{ f.totalDescontado | number: '1.2-2' }}</td>
                  <td class="num">{{ f.sinAplicar != null ? (f.sinAplicar | number: '1.2-2') : '—' }}</td>
                  <td>{{ f.conPrestamo ? 'Sí' : 'No' }}</td>
                  <td class="txt">{{ f.novedadesCarga || '—' }}</td>
                  <td class="txt">{{ f.novedadesFinancieras || '—' }}</td>
                  <td class="txt">
                    @if (f.destino) {
                      <b>{{ nombreDestino(f.destino) }}</b> por {{ f.valorDestino | number: '1.2-2' }}<br />
                      {{ detalleForma(f) }}<br />
                      {{ f.usuarioDestino || '—' }} · {{ formatFecha(f.fechaDestino) }}<br />
                      <span class="asiento">Asiento {{ f.asiento ?? '—' }}</span>
                      @if (f.ordenPago != null) { · Orden de pago {{ f.ordenPago }} ({{ f.ordenPagada ? 'pagada' : 'sin pagar' }}) }
                      @if (f.motivo) { <br /><i>{{ f.motivo }}</i> }
                    } @else {
                      —
                    }
                  </td>
                  <td>
                    @if (!f.destino) {
                      <button mat-stroked-button color="warn" type="button" [disabled]="marcando() === f.idFila" (click)="marcar(f)">Marcar</button>
                    } @else if (f.anulable) {
                      <button mat-stroked-button type="button" [disabled]="marcando() === f.idFila" (click)="anularMarca(f)">Anular marca</button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </mat-expansion-panel>
  `,
  styles: [
    `
      .di-panel { margin: 1rem 0; }
      .di-barra { display: flex; align-items: center; gap: 1rem; margin-bottom: 0.5rem; }
      .di-centro { display: flex; justify-content: center; padding: 0.8rem; }
      .di-error { display: flex; gap: 0.5rem; color: #b71c1c; background: #ffebee; padding: 0.6rem 0.8rem; border-radius: 6px; }
      .di-vacio { color: #475569; }
      .di-tabla { max-height: 50vh; overflow: auto; border: 1px solid #e2e8f0; border-radius: 6px; }
      table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
      th, td { padding: 4px 8px; text-align: left; white-space: nowrap; border-bottom: 1px solid #eef2f6; vertical-align: top; }
      td.txt { white-space: normal; min-width: 160px; max-width: 280px; }
      th { position: sticky; top: 0; background: #f1f5f9; }
      .num { text-align: right; font-variant-numeric: tabular-nums; }
      tr.marcada { background: #f0fdf4; }
      .asiento { color: #166534; font-weight: 600; }
    `,
  ],
})
export class DescuentoIndebidoSeccionComponent {
  private servicio = inject(DescuentoIndebidoService);
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);
  private funcionesDatos = inject(FuncionesDatosService);

  idCarga = input.required<number>();

  filas = signal<FilaDescuentoIndebido[]>([]);
  cargando = signal(false);
  error = signal<string | null>(null);
  todas = signal(false);
  marcando = signal<number | null>(null);
  private yaCargo = false;

  alAbrir(): void {
    if (!this.yaCargo) this.cargar();
  }

  cambiarTodas(valor: boolean): void {
    this.todas.set(valor);
    this.cargar();
  }

  cargar(): void {
    this.yaCargo = true;
    this.cargando.set(true);
    this.error.set(null);
    this.servicio.listar(this.idCarga(), this.todas()).subscribe({
      next: (filas) => {
        this.cargando.set(false);
        this.filas.set(filas ?? []);
      },
      error: (mensaje: string) => {
        this.cargando.set(false);
        this.filas.set([]);
        this.error.set(mensaje);
      },
    });
  }

  marcar(fila: FilaDescuentoIndebido): void {
    if (fila.destino) return;
    this.dialog
      .open(MarcarDescuentoIndebidoDialogComponent, {
        data: { idFila: fila.idFila, codigoPetro: fila.codigoPetro, totalDescontado: fila.totalDescontado, sinAplicar: fila.sinAplicar ?? null },
        width: '520px',
        maxWidth: '95vw',
      })
      .afterClosed()
      .subscribe((res?: MarcarDescuentoIndebidoResultado) => {
        if (!res) return;
        this.marcando.set(fila.idFila);
        this.servicio.marcar({ idFila: fila.idFila, ...res, usuario: usuarioSesion() }).subscribe({
          next: (actualizada) => {
            this.marcando.set(null);
            this.snackBar.open(
              `Fila ${fila.idFila} marcada${actualizada?.asiento != null ? `. Asiento ${actualizada.asiento}` : ''}.`,
              'Cerrar',
              { duration: 7000 },
            );
            this.cargar();
          },
          error: (mensaje: string) => {
            this.marcando.set(null);
            this.snackBar.open(mensaje, 'Cerrar', { duration: 10000, panelClass: ['error-snackbar'] });
            // «Ya está marcada» u otro cambio en el servidor: lo que se ve quedó viejo.
            this.cargar();
          },
        });
      });
  }

  anularMarca(fila: FilaDescuentoIndebido): void {
    if (!fila.destino || !fila.anulable) return;
    this.dialog
      .open(AnularMarcaDescuentoDialogComponent, { data: { idFila: fila.idFila, codigoPetro: fila.codigoPetro }, width: '480px', maxWidth: '95vw' })
      .afterClosed()
      .subscribe((motivo?: string) => {
        if (!motivo) return;
        this.marcando.set(fila.idFila);
        this.servicio.anular(fila.idFila, usuarioSesion(), motivo).subscribe({
          next: () => {
            this.marcando.set(null);
            this.snackBar.open(`Marca de la fila ${fila.idFila} anulada.`, 'Cerrar', { duration: 7000 });
            this.cargar();
          },
          error: (mensaje: string) => {
            this.marcando.set(null);
            this.snackBar.open(mensaje, 'Cerrar', { duration: 10000, panelClass: ['error-snackbar'] });
            this.cargar();
          },
        });
      });
  }

  /** «Devolución al partícipe», «Siguiente cuota (préstamo N)» o «Aporte de Cesantía». */
  detalleForma(f: FilaDescuentoIndebido): string {
    const base = f.forma ? NOMBRE_FORMA_DESCUENTO[f.forma] ?? f.forma : 'Devolución al partícipe';
    if (f.forma === 'SIGUIENTE_CUOTA') {
      const p = this.codigoDe(f.prestamo);
      return p != null ? `${base} (préstamo ${p})` : base;
    }
    if (f.forma === 'APORTE') {
      const t = this.codigoDe(f.tipoAporte);
      return t != null ? `${base} de ${NOMBRE_TIPO_APORTE[Number(t)] ?? t}` : base;
    }
    return base;
  }

  /** El BE puede mandar el número o un objeto con `codigo`/`idTipoAporte`. */
  private codigoDe(v: unknown): number | string | null {
    if (v == null) return null;
    if (typeof v === 'object') {
      const o = v as Record<string, unknown>;
      const c = o['codigo'] ?? o['idTipoAporte'] ?? o['id'];
      return typeof c === 'number' || typeof c === 'string' ? c : null;
    }
    return typeof v === 'number' || typeof v === 'string' ? v : null;
  }

  nombreDestino(destino: string): string {
    return NOMBRE_DESTINO_DESCUENTO[destino as keyof typeof NOMBRE_DESTINO_DESCUENTO] ?? destino;
  }

  formatFecha(fecha: unknown): string {
    return this.funcionesDatos.formatoFecha(fecha, 2) || '—';
  }
}
