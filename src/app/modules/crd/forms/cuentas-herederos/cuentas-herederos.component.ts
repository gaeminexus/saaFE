import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';

import { Permisos } from '../../../../shared/model/permisos';
import { empresaSesionCodigo } from '../../../../shared/services/empresa-sesion';
import { FuncionesDatosService } from '../../../../shared/services/funciones-datos.service';
import { PermisosService } from '../../../../shared/services/permisos.service';
import { AccionCuentaHerederosDialogComponent, ModoCuentaHerederos } from '../../dialog/fallecimiento/accion-cuenta-herederos-dialog.component';
import {
  AntiguedadHerederos,
  DetalleCuentaHerederos,
  FilaCuentaHerederos,
  NOMBRE_ESTADO_CUENTA_HEREDEROS,
  NOMBRE_ESTADO_MOVIMIENTO_CPHD,
  NOMBRE_TIPO_MOVIMIENTO_CPHD,
} from '../../model/fallecimiento';
import { CphdService } from '../../service/cphd.service';

const TRAMOS = ['0-30', '31-90', '91-180', '181-360', 'MAS_DE_360'];
const NOMBRE_TRAMO: Record<string, string> = { '0-30': '0 a 30 días', '31-90': '31 a 90', '91-180': '91 a 180', '181-360': '181 a 360', MAS_DE_360: 'Más de 360' };

/**
 * «Cuentas por cobrar a herederos»: el faltante del desgravamen por fallecimiento que no cubrieron la aseguradora ni la cuenta
 * individual. Lista de cuentas vigentes con su antigüedad por tramos; al elegir una, su detalle y movimientos; y las acciones:
 * pago de los herederos, compensación manual (solo contra el excedente) y castigo con decisión escrita. Cada movimiento
 * lo aprueba contabilidad desde su bandeja.
 */
@Component({
  selector: 'app-cuentas-herederos',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatCardModule, MatCheckboxModule, MatIconModule, MatProgressSpinnerModule],
  template: `
    <div class="ch">
      <header class="titulo">
        <h2><mat-icon>family_restroom</mat-icon> Cuentas por cobrar a herederos</h2>
        <span class="espacio"></span>
        @if (empresaSesion) {
          <mat-checkbox [ngModel]="soloMiEmpresa()" (ngModelChange)="soloMiEmpresa.set($event); cargar()" name="chEmp">Solo mi empresa</mat-checkbox>
        }
        <button mat-button type="button" (click)="cargar()" [disabled]="cargando()"><mat-icon>refresh</mat-icon> Actualizar</button>
      </header>

      @if (error()) { <p class="error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></p> }
      @if (cargando()) { <div class="centro"><mat-spinner diameter="32"></mat-spinner></div> }

      @if (antiguedad(); as a) {
        <mat-card>
          <mat-card-content>
            <div class="cab-ant"><b>Antigüedad del saldo vigente</b><span>{{ a.totalCuentas }} cuenta(s) · {{ a.totalSaldo | number: '1.2-2' }}</span></div>
            <div class="tramos">
              @for (t of tramos(); track t.tramo) {
                <div class="tramo" [class.vacio]="t.cuentas === 0" [class.activo]="filtroTramo() === t.tramo" (click)="filtrarTramo(t.tramo)" role="button" tabindex="0" (keydown.enter)="filtrarTramo(t.tramo)">
                  <small>{{ nombreTramo[t.tramo] ?? t.tramo }}</small>
                  <b>{{ t.saldo | number: '1.2-2' }}</b>
                  <span>{{ t.cuentas }} cuenta(s)</span>
                  <div class="barra"><i [style.width.%]="pct(t.saldo, a.totalSaldo)"></i></div>
                </div>
              }
            </div>
            @if (filtroTramo()) { <button mat-button type="button" (click)="filtrarTramo(null)">Quitar filtro de tramo</button> }
          </mat-card-content>
        </mat-card>
      }

      <div class="split">
        <mat-card class="lista">
          <mat-card-content>
            @for (c of filasVisibles(); track c.id) {
              <button type="button" class="item" [class.activa]="seleccionada() === c.id" (click)="seleccionar(c.id)">
                <span class="desc">{{ c.nombreParticipe }}<small>{{ c.cedulaParticipe }} · operación {{ c.idAsoprep ?? c.idPrestamo ?? '—' }}</small></span>
                <span class="saldo">{{ c.saldo | number: '1.2-2' }}</span>
                <span class="meta"><span class="chip">{{ nombreTramo[c.tramoAntiguedad ?? ''] ?? c.tramoAntiguedad }}</span><small>{{ c.antiguedadDias }} d · origen {{ formatFecha(c.fechaOrigen) }}</small></span>
              </button>
            } @empty {
              @if (!cargando()) { <p class="nota">No hay cuentas por cobrar vigentes.</p> }
            }
          </mat-card-content>
        </mat-card>

        <mat-card class="detalle">
          <mat-card-content>
            @if (!seleccionada()) {
              <p class="nota">Elija una cuenta para ver su detalle y sus movimientos.</p>
            } @else if (cargandoDetalle()) {
              <div class="centro"><mat-spinner diameter="28"></mat-spinner></div>
            } @else if (detalle(); as d) {
              <div class="cab-det">
                <h3>{{ d.nombreParticipe }}</h3>
                <span class="chip">{{ estadoCuenta[d.cuenta.estado] }}</span>
              </div>
              <div class="datos">
                <div><small>Cédula</small><b>{{ d.cedulaParticipe }}</b></div>
                <div><small>Operación</small><b>{{ d.idAsoprep ?? d.cuenta.idPrestamo ?? '—' }}</b></div>
                <div><small>Origen</small><b>{{ formatFecha(d.cuenta.fechaOrigen) }}</b></div>
                <div><small>Antigüedad</small><b>{{ d.cuenta.estado === 1 ? d.antiguedadDias + ' días' : '—' }}</b></div>
                <div><small>Valor original</small><b>{{ d.cuenta.valorOriginal | number: '1.2-2' }}</b></div>
                <div><small>Saldo</small><b>{{ d.cuenta.saldo | number: '1.2-2' }}</b></div>
                <div><small>Registrado sin aprobar</small><b>{{ d.comprometido | number: '1.2-2' }}</b></div>
                <div><small>Disponible</small><b>{{ d.saldoDisponible | number: '1.2-2' }}</b></div>
              </div>

              <div class="acciones">
                <button mat-flat-button color="primary" type="button" [disabled]="!puedeActuar(d)" (click)="accion('pago', d)"><mat-icon>payments</mat-icon> Pago de los herederos</button>
                <button mat-stroked-button type="button" [disabled]="!puedeActuar(d)" (click)="accion('compensacion', d)"><mat-icon>swap_horiz</mat-icon> Compensación</button>
                <button mat-stroked-button color="warn" type="button" [disabled]="!puedeActuar(d)" (click)="accion('castigo', d)"><mat-icon>gavel</mat-icon> Castigo</button>
              </div>
              @if (!puedeActuar(d)) { <p class="nota">Solo se registran movimientos en una cuenta vigente con saldo disponible.</p> }

              <h4>Movimientos</h4>
              @if ((d.movimientos ?? []).length) {
                <div class="tabla">
                  <table>
                    <thead><tr><th>Tipo</th><th>Estado</th><th class="n">Valor</th><th>Fecha</th><th>Registró</th><th>Detalle</th></tr></thead>
                    <tbody>
                      @for (m of d.movimientos; track m.codigo) {
                        <tr [class.inactivo]="m.estado === 3 || m.estado === 4">
                          <td>{{ tipoMov[m.tipoMovimiento] }}</td>
                          <td><span class="chip" [ngClass]="'mov-' + m.estado">{{ estadoMov[m.estado] }}</span></td>
                          <td class="n">{{ m.valor | number: '1.2-2' }}</td>
                          <td>{{ formatFecha(m.fecha) }}</td>
                          <td>{{ m.usuarioRegistro }}</td>
                          <td class="txt">
                            @if (m.referencia) { Ref. {{ m.referencia }}<br /> }
                            @if (m.motivo) { {{ m.motivo }}<br /> }
                            @if (m.motivoRechazo) { Rechazo: {{ m.motivoRechazo }}<br /> }
                            @if (m.motivoAnulacion) { Anulación: {{ m.motivoAnulacion }}<br /> }
                            @if (m.idAsiento) { Asiento {{ m.idAsiento }} }
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              } @else { <p class="nota">Sin movimientos todavía.</p> }
            }
          </mat-card-content>
        </mat-card>
      </div>
    </div>
  `,
  styles: [
    `
      .ch { max-width: 1300px; margin: 0 auto; padding: 16px; display: grid; gap: 14px; }
      .titulo { display: flex; align-items: center; gap: 12px; }
      .titulo h2 { margin: 0; display: flex; align-items: center; gap: 8px; font-size: 1.3rem; }
      .espacio { flex: 1; }
      .centro { display: flex; justify-content: center; padding: 1.5rem; }
      .error { display: flex; gap: 8px; align-items: center; color: #b71c1c; background: #fee2e2; padding: 8px 12px; border-radius: 8px; margin: 0; }
      .nota { color: #64748b; font-size: 0.88rem; }
      .cab-ant { display: flex; justify-content: space-between; margin-bottom: 10px; }
      .tramos { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; }
      .tramo { border: 1px solid #e2e8f0; border-radius: 12px; padding: 8px 12px; display: grid; gap: 2px; cursor: pointer; }
      .tramo.vacio { opacity: 0.6; }
      .tramo.activo { border-color: #1d4ed8; background: #eff6ff; }
      .tramo small { color: #64748b; text-transform: uppercase; font-size: 0.7rem; }
      .tramo b { font-size: 1.15rem; font-variant-numeric: tabular-nums; }
      .tramo span { font-size: 0.8rem; color: #475569; }
      .barra { height: 8px; background: #eef2f6; border-radius: 999px; overflow: hidden; }
      .barra i { display: block; height: 100%; background: #f59e0b; }
      .split { display: grid; grid-template-columns: minmax(340px, 440px) 1fr; gap: 14px; align-items: start; }
      @media (max-width: 1000px) { .split { grid-template-columns: 1fr; } }
      .lista .item { display: grid; grid-template-columns: 1fr auto; gap: 2px 10px; width: 100%; text-align: left; background: transparent; border: 1px solid transparent; border-bottom-color: #eef2f6; padding: 10px 8px; cursor: pointer; font: inherit; color: inherit; border-radius: 10px; }
      .lista .item:hover { background: #f8fafc; }
      .lista .item.activa { background: #dbeafe; border-color: #1d4ed8; }
      .item .desc small { display: block; color: #64748b; }
      .item .saldo { font-weight: 700; font-variant-numeric: tabular-nums; }
      .item .meta { grid-column: 1 / 3; display: flex; align-items: center; gap: 8px; }
      .chip { display: inline-flex; padding: 1px 9px; border-radius: 999px; font-size: 0.75rem; font-weight: 600; background: #eef2f6; color: #475569; }
      .mov-1 { background: #fef3c7; color: #b45309; } .mov-2 { background: #dcfce7; color: #166534; } .mov-3 { background: #fee2e2; color: #b91c1c; } .mov-4 { background: #e2e8f0; color: #475569; }
      .cab-det { display: flex; align-items: center; gap: 10px; }
      .cab-det h3 { margin: 0; }
      .datos { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin: 12px 0; }
      .datos > div { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 6px 10px; }
      .datos small { display: block; color: #64748b; font-size: 0.7rem; text-transform: uppercase; }
      .acciones { display: flex; gap: 10px; flex-wrap: wrap; }
      h4 { margin: 16px 0 6px; }
      .tabla { overflow: auto; }
      table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
      th, td { padding: 5px 8px; text-align: left; border-bottom: 1px solid #eef2f6; vertical-align: top; }
      th { background: #f1f5f9; }
      td.txt { white-space: normal; min-width: 160px; }
      .n { text-align: right; font-variant-numeric: tabular-nums; }
      tr.inactivo td { color: #94a3b8; }
    `,
  ],
})
export class CuentasHerederosComponent implements OnInit {
  private servicio = inject(CphdService);
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);
  private permisos = inject(PermisosService);
  private funcionesDatos = inject(FuncionesDatosService);

  readonly nombreTramo = NOMBRE_TRAMO;
  readonly estadoCuenta = NOMBRE_ESTADO_CUENTA_HEREDEROS;
  readonly tipoMov = NOMBRE_TIPO_MOVIMIENTO_CPHD;
  readonly estadoMov = NOMBRE_ESTADO_MOVIMIENTO_CPHD;
  readonly empresaSesion = empresaSesionCodigo();

  cargando = signal(false);
  error = signal('');
  soloMiEmpresa = signal(false);
  filas = signal<FilaCuentaHerederos[]>([]);
  antiguedad = signal<AntiguedadHerederos | null>(null);
  filtroTramo = signal<string | null>(null);
  seleccionada = signal<number | null>(null);
  detalle = signal<DetalleCuentaHerederos | null>(null);
  cargandoDetalle = signal(false);

  /** Siempre los cinco tramos, en orden, aunque el BE no mande alguno. */
  tramos = computed(() => {
    const a = this.antiguedad();
    return TRAMOS.map((t) => a?.tramos.find((x) => x.tramo === t) ?? { tramo: t, cuentas: 0, saldo: 0 });
  });

  filasVisibles = computed(() => {
    const t = this.filtroTramo();
    return t ? this.filas().filter((f) => f.tramoAntiguedad === t) : this.filas();
  });

  ngOnInit(): void {
    this.cargar();
  }

  private idEmpresa(): number | null {
    return this.soloMiEmpresa() ? this.empresaSesion : null;
  }

  cargar(): void {
    this.cargando.set(true);
    this.error.set('');
    const emp = this.idEmpresa();
    this.servicio.vigentes(emp).subscribe({
      next: (l) => {
        this.filas.set(l ?? []);
        this.cargando.set(false);
        const sel = this.seleccionada();
        if (sel) this.seleccionar(sel);
      },
      error: (e: string) => {
        this.error.set(e);
        this.cargando.set(false);
      },
    });
    this.servicio.antiguedad(emp).subscribe({ next: (a) => this.antiguedad.set(a), error: () => this.antiguedad.set(null) });
  }

  filtrarTramo(t: string | null): void {
    this.filtroTramo.set(this.filtroTramo() === t ? null : t);
  }

  seleccionar(id: number): void {
    this.seleccionada.set(id);
    this.cargandoDetalle.set(true);
    this.servicio.getId(id).subscribe({
      next: (d) => {
        if (this.seleccionada() !== id) return;
        this.detalle.set(d);
        this.cargandoDetalle.set(false);
      },
      error: (e: string) => {
        this.cargandoDetalle.set(false);
        this.error.set(e);
      },
    });
  }

  puedeActuar(d: DetalleCuentaHerederos): boolean {
    return d.cuenta.estado === 1 && d.saldoDisponible > 0.004;
  }

  accion(modo: ModoCuentaHerederos, d: DetalleCuentaHerederos): void {
    this.permisos.ejecutarSiPermitido(
      Permisos.CRD_AUDITORIA,
      () => {
        this.dialog
          .open(AccionCuentaHerederosDialogComponent, {
            width: '700px',
            maxWidth: '95vw',
            autoFocus: 'first-tabbable',
            disableClose: true,
            data: {
              modo,
              idCuenta: d.cuenta.codigo,
              idEntidad: d.cuenta.idEntidad,
              nombreParticipe: d.nombreParticipe ?? '',
              saldoDisponible: d.saldoDisponible,
            },
          })
          .afterClosed()
          .subscribe((hecho?: boolean) => {
            if (!hecho) return;
            this.snackBar.open('Movimiento registrado: queda pendiente de la aprobación de contabilidad', 'Cerrar', { duration: 6000 });
            this.seleccionar(d.cuenta.codigo);
          });
      },
      (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 4000 }),
    );
  }

  pct(v: number, total: number): number {
    return total > 0 ? Math.min(100, (v / total) * 100) : 0;
  }

  formatFecha(f: unknown): string {
    return this.funcionesDatos.formatoFecha(f, 2) || '—';
  }
}
