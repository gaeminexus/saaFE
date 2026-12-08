import { DecimalPipe } from '@angular/common';
import { Component, Inject, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatRadioModule } from '@angular/material/radio';

import { FuncionesDatosService } from '../../../../shared/services/funciones-datos.service';
import { usuarioSesion } from '../../../../shared/services/usuario-sesion';
import {
  AlcancePostDeceso,
  DescuentoPostDeceso,
  DescuentosPostDeceso,
  NOMBRE_ALCANCE_POST_DECESO,
} from '../../model/fallecimiento';
import { FallecimientoService } from '../../service/fallecimiento.service';

export interface PostDecesoDialogData {
  idEntidad: number;
  nombre: string;
}

/**
 * Lo que Petro descontó después del deceso: pagos de préstamo (solo informativos, no se reclasifican) y aportes. Los aportes
 * reclasificables se eligen para la devolución a los herederos, con un alcance OBLIGATORIO y sin valor por defecto (lo decide el
 * usuario). Registra un DSFL tipo 2 que contabilidad aprueba. Los errores del BE salen tal cual.
 */
@Component({
  selector: 'app-post-deceso-dialog',
  standalone: true,
  imports: [
    DecimalPipe,
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatRadioModule,
  ],
  template: `
    <div class="pd-dialog">
      <div class="cabecera">
        <mat-icon class="icono">undo</mat-icon>
        <h2 mat-dialog-title>Descuentos posteriores al deceso</h2>
      </div>
      <mat-dialog-content>
        <p class="participe"><strong>{{ data.nombre }}</strong></p>

        @if (cargando()) {
          <div class="centro"><mat-spinner diameter="26"></mat-spinner><span>Consultando…</span></div>
        } @else if (errorCarga()) {
          <p class="error" role="alert">{{ errorCarga() }}</p>
        } @else if (datos(); as d) {
          <p class="ayuda">Fecha del deceso: <b>{{ fecha(d.fechaDeceso) }}</b>. Los pagos de préstamo no se reclasifican: se corrigen al aplicar el desgravamen.</p>
          @for (a of d.advertencias ?? []; track a) {
            <p class="aviso"><mat-icon>warning</mat-icon><span>{{ a }}</span></p>
          }

          @if (!(d.descuentos?.length)) {
            <p class="vacio">Petro no descontó nada después del deceso.</p>
          } @else {
            <div class="tabla">
              <table>
                <thead>
                  <tr><th></th><th>Clase</th><th>Detalle</th><th>Carga</th><th>Fecha</th><th class="num">Días</th><th class="num">Valor</th></tr>
                </thead>
                <tbody>
                  @for (x of d.descuentos; track x.clase + '-' + x.id) {
                    <tr [class.no]="x.clase === 'PAGO' || !x.reclasificable">
                      <td>
                        @if (x.clase === 'APORTE' && x.reclasificable) {
                          <mat-checkbox [checked]="elegidos().has(x.id)" (change)="alternar(x, $event.checked)"></mat-checkbox>
                        }
                      </td>
                      <td>{{ x.clase === 'PAGO' ? 'Pago de préstamo' : 'Aporte' }}</td>
                      <td>{{ detalle(x) }}</td>
                      <td>{{ x.idCarga ?? '—' }}</td>
                      <td>{{ fecha(x.fecha) }}</td>
                      <td class="num">{{ x.diasDespuesDelDeceso }}</td>
                      <td class="num">{{ x.valor | number: '1.2-2' }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <p class="totales">
              Pagos {{ d.totalPagos | number: '1.2-2' }} · Aportes {{ d.totalAportes | number: '1.2-2' }} · Total {{ d.total | number: '1.2-2' }}
            </p>

            @if (reclasificables().length) {
              <div class="barra">
                <button mat-button type="button" (click)="elegirTodos(true)">Elegir todos los aportes</button>
                <button mat-button type="button" (click)="elegirTodos(false)">Ninguno</button>
                <span class="sel">Elegidos: {{ elegidos().size }} · {{ totalElegido() | number: '1.2-2' }}</span>
              </div>

              <p class="sub">Alcance *</p>
              <mat-radio-group class="alcances" [ngModel]="alcance()" (ngModelChange)="alcance.set($event)" name="alcancePostDeceso">
                @for (a of alcances; track a.valor) {
                  <mat-radio-button [value]="a.valor">{{ a.texto }}</mat-radio-button>
                }
              </mat-radio-group>

              <mat-form-field appearance="outline" class="campo">
                <mat-label>Observación</mat-label>
                <textarea matInput rows="2" maxlength="500" [ngModel]="observacion()" (ngModelChange)="observacion.set($event)" name="obsPostDeceso"></textarea>
              </mat-form-field>
            } @else {
              <p class="vacio">No hay aportes que se puedan reclasificar.</p>
            }
          }
        }

        @if (errorEnvio()) { <p class="error" role="alert">{{ errorEnvio() }}</p> }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" [disabled]="enviando()" (click)="cancelar()">{{ reclasificables().length ? 'Cancelar' : 'Cerrar' }}</button>
        @if (reclasificables().length) {
          <button mat-raised-button color="primary" type="button" [disabled]="!puedeRegistrar()" (click)="registrar()">
            @if (enviando()) { <mat-spinner diameter="18"></mat-spinner> } @else { Registrar devolución }
          </button>
        }
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .pd-dialog { width: min(820px, 94vw); max-width: 100%; box-sizing: border-box; padding: 0.5rem; }
      .cabecera { display: flex; align-items: center; gap: 0.6rem; }
      .icono { color: #1565c0; flex-shrink: 0; }
      h2 { margin: 0; font-size: 1.2rem; font-weight: 600; }
      .participe { margin: 0 0 0.3rem; }
      .ayuda { color: #475569; margin: 0 0 0.5rem; }
      .centro { display: flex; align-items: center; gap: 0.6rem; padding: 0.5rem 0; }
      .campo { width: 100%; }
      .sub { margin: 0.6rem 0 0.25rem; font-weight: 600; }
      .vacio { color: #64748b; }
      .aviso { display: flex; gap: 0.5rem; background: #fff8e1; border: 1px solid #ffe082; color: #5d4037; padding: 0.4rem 0.7rem; border-radius: 6px; margin: 0.3rem 0; }
      .error { color: #b71c1c; margin: 0.25rem 0 0.5rem; font-size: 0.88rem; }
      .tabla { max-height: 34vh; overflow: auto; border: 1px solid #e2e8f0; border-radius: 6px; }
      table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
      th, td { padding: 3px 8px; text-align: left; white-space: nowrap; border-bottom: 1px solid #eef2f6; }
      th { position: sticky; top: 0; background: #f1f5f9; }
      tr.no { color: #64748b; }
      .num { text-align: right; font-variant-numeric: tabular-nums; }
      .totales { margin: 0.3rem 0; text-align: right; }
      .barra { display: flex; align-items: center; gap: 0.5rem; }
      .sel { margin-left: auto; font-weight: 600; }
      .alcances { display: flex; flex-direction: column; margin-bottom: 0.5rem; }
      mat-dialog-actions { gap: 0.5rem; flex-wrap: wrap; }
    `,
  ],
})
export class PostDecesoDialogComponent implements OnInit {
  private servicio = inject(FallecimientoService);
  private funcionesDatos = inject(FuncionesDatosService);

  readonly alcances = (Object.keys(NOMBRE_ALCANCE_POST_DECESO) as AlcancePostDeceso[]).map((valor) => ({
    valor,
    texto: NOMBRE_ALCANCE_POST_DECESO[valor],
  }));

  datos = signal<DescuentosPostDeceso | null>(null);
  cargando = signal(true);
  errorCarga = signal('');

  elegidos = signal<Set<number>>(new Set());
  /** Sin valor por defecto: lo elige el usuario. */
  alcance = signal<AlcancePostDeceso | null>(null);
  observacion = signal('');
  enviando = signal(false);
  errorEnvio = signal('');

  /** Solo los aportes con `reclasificable` = true se ofrecen. */
  reclasificables = computed<DescuentoPostDeceso[]>(() =>
    (this.datos()?.descuentos ?? []).filter((x) => x.clase === 'APORTE' && x.reclasificable),
  );

  totalElegido = computed(() => {
    const ids = this.elegidos();
    return this.reclasificables()
      .filter((x) => ids.has(x.id))
      .reduce((s, x) => s + (x.valor ?? 0), 0);
  });

  puedeRegistrar = computed(() => !this.enviando() && this.elegidos().size > 0 && !!this.alcance());

  constructor(
    private dialogRef: MatDialogRef<PostDecesoDialogComponent, boolean>,
    @Inject(MAT_DIALOG_DATA) public data: PostDecesoDialogData,
  ) {}

  ngOnInit(): void {
    this.servicio.descuentosPostDeceso(this.data.idEntidad).subscribe({
      next: (d) => {
        this.datos.set(d);
        this.cargando.set(false);
      },
      error: (mensaje: string) => {
        this.errorCarga.set(mensaje);
        this.cargando.set(false);
      },
    });
  }

  fecha(f: unknown): string {
    return this.funcionesDatos.formatoFecha(f, 2) || '—';
  }

  detalle(x: DescuentoPostDeceso): string {
    if (x.clase === 'PAGO') return `Operación ${x.idAsoprep ?? x.idPrestamo ?? '—'}`;
    return x.tipoAporte ?? '—';
  }

  alternar(x: DescuentoPostDeceso, marcado: boolean): void {
    const s = new Set(this.elegidos());
    if (marcado) s.add(x.id);
    else s.delete(x.id);
    this.elegidos.set(s);
  }

  elegirTodos(todos: boolean): void {
    this.elegidos.set(todos ? new Set(this.reclasificables().map((x) => x.id)) : new Set());
  }

  cancelar(): void {
    this.dialogRef.close(false);
  }

  registrar(): void {
    const alcance = this.alcance();
    if (!alcance || !this.puedeRegistrar()) return;
    this.enviando.set(true);
    this.errorEnvio.set('');
    this.servicio
      .registrarPostDeceso(this.data.idEntidad, {
        alcance,
        idsAporte: [...this.elegidos()],
        ...(this.observacion().trim() ? { observacion: this.observacion().trim() } : {}),
        usuario: usuarioSesion(),
      })
      .subscribe({
        next: () => {
          this.enviando.set(false);
          this.dialogRef.close(true);
        },
        error: (mensaje: string) => {
          this.enviando.set(false);
          this.errorEnvio.set(mensaje);
        },
      });
  }
}
