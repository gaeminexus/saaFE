import { DecimalPipe } from '@angular/common';
import { Component, Inject, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { PreviaFallecimiento } from '../../model/estado-participe-acciones';
import { EstadoParticipeAccionesService } from '../../service/estado-participe-acciones.service';

export interface RegistrarFallecimientoDialogData {
  idEntidad: number;
  nombre: string;
}

const EXTENSIONES = /\.(pdf|jpe?g|png|gif)$/i;

function hoyLocal(): string {
  const d = new Date();
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

/**
 * «Registrar fallecimiento»: previa (préstamos con su saldo a la fecha del deceso, aportes por tipo, beneficiarios y advertencias,
 * que se recalcula al cambiar la fecha), acta de defunción obligatoria (PDF o imagen), fecha del deceso sin futuras, causa y
 * observaciones. Cierra con `true` si se registró. Los errores del backend salen tal cual.
 */
@Component({
  selector: 'app-registrar-fallecimiento-dialog',
  standalone: true,
  imports: [
    DecimalPipe,
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
  ],
  template: `
    <div class="fall-dialog">
      <div class="cabecera">
        <mat-icon class="icono">sentiment_very_dissatisfied</mat-icon>
        <h2 mat-dialog-title>Registrar fallecimiento</h2>
      </div>
      <mat-dialog-content>
        <p class="participe"><strong>{{ data.nombre }}</strong></p>

        <mat-form-field appearance="outline" class="campo">
          <mat-label>Fecha del deceso *</mat-label>
          <input matInput type="date" [max]="hoy" [ngModel]="fecha()" (ngModelChange)="cambiarFecha($event)" name="fechaDeceso" />
          @if (fechaFutura()) { <mat-error>No puede ser una fecha futura</mat-error> }
        </mat-form-field>
        @if (fechaFutura()) { <p class="error" role="alert">La fecha no puede ser futura.</p> }

        @if (cargandoPrevia()) {
          <div class="centro"><mat-spinner diameter="26"></mat-spinner><span>Consultando…</span></div>
        } @else if (errorPrevia()) {
          <p class="error" role="alert">{{ errorPrevia() }}</p>
        } @else if (previa(); as p) {
          @if (!p.puede) { <p class="error" role="alert">{{ p.motivo || 'No se puede registrar el fallecimiento.' }}</p> }
          @for (a of p.advertencias ?? []; track a) {
            <p class="aviso"><mat-icon>warning</mat-icon><span>{{ a }}</span></p>
          }
          @if (!(p.beneficiarios?.length)) {
            <p class="aviso"><mat-icon>warning</mat-icon><span>No tiene beneficiarios registrados: la devolución de aportes los exige.</span></p>
          }

          <p class="sub">Préstamos vivos a la fecha del deceso</p>
          @if (p.prestamosVivos?.length) {
            <div class="tabla">
              <table>
                <thead>
                  <tr>
                    <th>Operación</th><th>Producto</th><th class="num">Capital</th><th class="num">Interés</th><th class="num">Mora</th>
                    <th class="num">Desgravamen</th><th class="num">Seg. incendio</th><th class="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  @for (pr of p.prestamosVivos; track pr.idPrestamo) {
                    <tr>
                      <td>{{ pr.idAsoprep ?? pr.idPrestamo }}</td>
                      <td>{{ pr.producto || '—' }}</td>
                      <td class="num">{{ pr.capital | number: '1.2-2' }}</td>
                      <td class="num">{{ pr.interes | number: '1.2-2' }}</td>
                      <td class="num">{{ pr.mora | number: '1.2-2' }}</td>
                      <td class="num">{{ pr.desgravamen | number: '1.2-2' }}</td>
                      <td class="num">{{ pr.seguroIncendio | number: '1.2-2' }}</td>
                      <td class="num"><b>{{ pr.total | number: '1.2-2' }}</b></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <p class="total">Deuda total al deceso: <b>{{ p.totalDeudaAlDeceso | number: '1.2-2' }}</b></p>
          } @else {
            <p class="vacio">Sin préstamos vivos.</p>
          }

          <p class="sub">Aportes por tipo</p>
          @if (p.aportes?.length) {
            <ul class="lista">
              @for (a of p.aportes; track a.nombre) {
                <li>{{ a.nombre }} — {{ a.saldo | number: '1.2-2' }} <span class="clase">{{ claseAporte(a.clase) }}</span></li>
              }
            </ul>
          } @else {
            <p class="vacio">Sin aportes.</p>
          }

          <p class="sub">Beneficiarios</p>
          @if (p.beneficiarios?.length) {
            <ul class="lista">
              @for (b of p.beneficiarios; track b.nombre) {
                <li>{{ b.nombre }} — {{ b.porcentaje | number: '1.2-2' }}%</li>
              }
            </ul>
          } @else {
            <p class="vacio">Sin beneficiarios.</p>
          }
        }

        @if (!errorPrevia() && (previa()?.puede ?? true)) {
          <div class="archivo">
            <label class="etiqueta">Acta de defunción * (PDF o imagen)</label>
            <input type="file" accept=".pdf,.jpg,.jpeg,.png,.gif" (change)="alElegirArchivo($event)" />
            @if (archivo(); as a) { <span class="nombre-archivo">{{ a.name }}</span> }
            @if (errorArchivo()) { <p class="error" role="alert">{{ errorArchivo() }}</p> }
          </div>

          <mat-form-field appearance="outline" class="campo">
            <mat-label>Causa</mat-label>
            <input matInput maxlength="200" [ngModel]="causa()" (ngModelChange)="causa.set($event)" name="causaDeceso" />
          </mat-form-field>
          <mat-form-field appearance="outline" class="campo">
            <mat-label>Observaciones</mat-label>
            <textarea matInput rows="3" maxlength="500" [ngModel]="observaciones()" (ngModelChange)="observaciones.set($event)" name="obsDeceso"></textarea>
          </mat-form-field>
        }

        @if (errorEnvio()) { <p class="error" role="alert">{{ errorEnvio() }}</p> }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" [disabled]="enviando()" (click)="cancelar()">Cancelar</button>
        <button mat-raised-button color="warn" type="button" [disabled]="!puedeConfirmar()" (click)="confirmar()">
          @if (enviando()) { <mat-spinner diameter="18"></mat-spinner> } @else { Registrar fallecimiento }
        </button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .fall-dialog { width: min(760px, 92vw); max-width: 100%; box-sizing: border-box; padding: 0.5rem; }
      .cabecera { display: flex; align-items: center; gap: 0.6rem; }
      .icono { color: #455a64; flex-shrink: 0; }
      h2 { margin: 0; font-size: 1.2rem; font-weight: 600; }
      .participe { margin: 0 0 0.5rem; }
      .centro { display: flex; align-items: center; gap: 0.6rem; padding: 0.5rem 0; }
      .campo { width: 100%; }
      .sub { margin: 0.6rem 0 0.25rem; font-weight: 600; }
      .total { margin: 0.3rem 0; text-align: right; }
      .vacio { color: #64748b; margin: 0 0 0.3rem; }
      .aviso { display: flex; gap: 0.5rem; background: #fff8e1; border: 1px solid #ffe082; color: #5d4037; padding: 0.4rem 0.7rem; border-radius: 6px; margin: 0.3rem 0; }
      .error { color: #b71c1c; margin: 0.25rem 0 0.5rem; font-size: 0.88rem; }
      .tabla { max-height: 28vh; overflow: auto; border: 1px solid #e2e8f0; border-radius: 6px; }
      table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
      th, td { padding: 4px 8px; text-align: left; white-space: nowrap; border-bottom: 1px solid #eef2f6; }
      th { background: #f1f5f9; }
      .num { text-align: right; font-variant-numeric: tabular-nums; }
      .lista { margin: 0 0 0.3rem 1rem; padding: 0; }
      .clase { color: #64748b; font-size: 0.75rem; margin-left: 0.4rem; }
      .archivo { margin: 0.8rem 0 1rem; }
      .etiqueta { display: block; font-size: 0.85rem; color: #475569; margin-bottom: 0.25rem; }
      .nombre-archivo { margin-left: 0.5rem; font-size: 0.85rem; color: #166534; }
      mat-dialog-actions { gap: 0.5rem; flex-wrap: wrap; }
    `,
  ],
})
export class RegistrarFallecimientoDialogComponent implements OnInit {
  readonly hoy = hoyLocal();

  previa = signal<PreviaFallecimiento | null>(null);
  cargandoPrevia = signal(false);
  errorPrevia = signal('');
  /** Descarta respuestas de una fecha que ya no es la elegida. */
  private consultaVigente = 0;

  fecha = signal(hoyLocal());
  archivo = signal<File | null>(null);
  errorArchivo = signal('');
  causa = signal('');
  observaciones = signal('');
  enviando = signal(false);
  errorEnvio = signal('');

  fechaFutura = computed(() => !!this.fecha() && this.fecha() > this.hoy);

  puedeConfirmar = computed(
    () =>
      !this.enviando() &&
      !this.cargandoPrevia() &&
      !this.errorPrevia() &&
      !!this.previa()?.puede &&
      !!this.archivo() &&
      !!this.fecha() &&
      !this.fechaFutura(),
  );

  constructor(
    private dialogRef: MatDialogRef<RegistrarFallecimientoDialogComponent, boolean>,
    @Inject(MAT_DIALOG_DATA) public data: RegistrarFallecimientoDialogData,
    private servicio: EstadoParticipeAccionesService,
  ) {}

  ngOnInit(): void {
    this.consultar();
  }

  cambiarFecha(valor: string): void {
    this.fecha.set(valor);
    if (valor && !this.fechaFutura()) this.consultar();
  }

  private consultar(): void {
    const mia = ++this.consultaVigente;
    this.cargandoPrevia.set(true);
    this.errorPrevia.set('');
    this.servicio.previaFallecimiento(this.data.idEntidad, this.fecha() || undefined).subscribe({
      next: (p) => {
        if (mia !== this.consultaVigente) return;
        this.previa.set(p);
        this.cargandoPrevia.set(false);
      },
      error: (mensaje: string) => {
        if (mia !== this.consultaVigente) return;
        this.errorPrevia.set(mensaje);
        this.cargandoPrevia.set(false);
      },
    });
  }

  claseAporte(clase: string): string {
    const nombres: Record<string, string> = {
      CESANTIA: 'cesantía',
      JUBILACION: 'jubilación',
      RENDIMIENTO: 'rendimiento (se queda)',
      POR_ENTREGAR: 'por entregar',
      OTRO: '',
    };
    return nombres[clase] ?? clase ?? '';
  }

  alElegirArchivo(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0] ?? null;
    input.value = '';
    if (!archivo) return;
    if (!EXTENSIONES.test(archivo.name)) {
      this.errorArchivo.set('El acta debe ser un PDF o una imagen (.pdf, .jpg, .png, .gif).');
      this.archivo.set(null);
      return;
    }
    this.errorArchivo.set('');
    this.archivo.set(archivo);
  }

  cancelar(): void {
    this.dialogRef.close(false);
  }

  confirmar(): void {
    const archivo = this.archivo();
    if (!archivo || !this.puedeConfirmar()) return;
    this.enviando.set(true);
    this.errorEnvio.set('');
    this.servicio
      .registrarFallecimiento(this.data.idEntidad, {
        archivo,
        fechaDeceso: this.fecha(),
        causa: this.causa().trim(),
        observaciones: this.observaciones().trim(),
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
