import { DecimalPipe } from '@angular/common';
import { Component, Inject, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { PreviaCesante } from '../../model/estado-participe-acciones';
import { EstadoParticipeAccionesService } from '../../service/estado-participe-acciones.service';

export interface AccionEstadoParticipeDialogData {
  modo: 'cesante' | 'reintegro';
  idEntidad: number;
  nombre: string;
}

const EXTENSIONES = /\.(pdf|jpe?g|png|gif)$/i;

/** Fecha de hoy en hora local, yyyy-MM-dd (sin pasar por Date ISO/UTC). */
function hoyLocal(): string {
  const d = new Date();
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

/**
 * «Pasar a cesante» (previa + advertencia de préstamos vigentes con confirmación + documento + fecha de salida + observaciones) y
 * «Reintegrar a activo» (documento + fecha de reingreso + motivo, todo obligatorio). Cierra con `true` si la acción se completó.
 * Los errores del backend se muestran tal cual.
 */
@Component({
  selector: 'app-accion-estado-participe-dialog',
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
  ],
  template: `
    <div class="accion-dialog">
      <div class="cabecera">
        <mat-icon class="icono">{{ esCesante ? 'person_off' : 'person_add' }}</mat-icon>
        <h2 mat-dialog-title>{{ esCesante ? 'Pasar a cesante' : 'Reintegrar a activo' }}</h2>
      </div>
      <mat-dialog-content>
        <p class="participe"><strong>{{ data.nombre }}</strong></p>

        @if (esCesante) {
          @if (cargandoPrevia()) {
            <div class="centro"><mat-spinner diameter="26"></mat-spinner><span>Consultando…</span></div>
          } @else if (errorPrevia()) {
            <p class="error" role="alert">{{ errorPrevia() }}</p>
          } @else if (previa(); as p) {
            @if (!p.puede) {
              <p class="error" role="alert">{{ p.motivo || 'No se puede pasar a cesante.' }}</p>
            }
            @if (p.advertencia) {
              <p class="aviso">{{ p.advertencia }}</p>
            }
            @if (p.prestamosVigentes?.length) {
              <p class="sub">Préstamos vigentes (Petro deja de descontarlos):</p>
              <div class="tabla">
                <table>
                  <thead>
                    <tr><th>Operación</th><th>Producto</th><th class="num">Saldo capital</th><th class="num">Saldo total</th><th class="num">Cuota</th><th class="num">En mora</th></tr>
                  </thead>
                  <tbody>
                    @for (pr of p.prestamosVigentes; track pr.idPrestamo) {
                      <tr>
                        <td>{{ pr.idAsoprep ?? pr.idPrestamo }}</td>
                        <td>{{ pr.producto || '—' }}</td>
                        <td class="num">{{ pr.saldoCapital | number: '1.2-2' }}</td>
                        <td class="num">{{ pr.saldoTotal | number: '1.2-2' }}</td>
                        <td class="num">{{ pr.valorCuota | number: '1.2-2' }}</td>
                        <td class="num">{{ pr.cuotasEnMora ?? 0 }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
            @if (p.aportes?.length) {
              <p class="sub">Aportes que dejan de descontarse:</p>
              <ul class="aportes">
                @for (a of p.aportes; track a.nombre) {
                  <li>{{ a.nombre }}@if (a.saldo != null) { — saldo {{ a.saldo | number: '1.2-2' }} }</li>
                }
              </ul>
            }
            @if (p.requiereConfirmacion) {
              <mat-checkbox class="confirma" [ngModel]="confirmado()" (ngModelChange)="confirmado.set($event)">Entiendo y confirmo</mat-checkbox>
            }
          }
        }

        @if (!esCesante || (previa()?.puede && !errorPrevia())) {
          <div class="archivo">
            <label class="etiqueta">Documento * (PDF o imagen)</label>
            <input type="file" accept=".pdf,.jpg,.jpeg,.png,.gif" (change)="alElegirArchivo($event)" />
            @if (archivo(); as a) { <span class="nombre-archivo">{{ a.name }}</span> }
            @if (errorArchivo()) { <p class="error" role="alert">{{ errorArchivo() }}</p> }
          </div>

          <mat-form-field appearance="outline" class="campo">
            <mat-label>{{ esCesante ? 'Fecha de salida *' : 'Fecha de reingreso *' }}</mat-label>
            <input matInput type="date" [max]="hoy" [ngModel]="fecha()" (ngModelChange)="fecha.set($event)" name="fechaAccion" />
            @if (fechaFutura()) { <mat-error>No puede ser una fecha futura</mat-error> }
          </mat-form-field>
          @if (fechaFutura()) { <p class="error" role="alert">La fecha no puede ser futura.</p> }

          <mat-form-field appearance="outline" class="campo">
            <mat-label>{{ esCesante ? 'Observaciones' : 'Motivo *' }}</mat-label>
            <textarea matInput rows="3" maxlength="500" [ngModel]="texto()" (ngModelChange)="texto.set($event)" name="textoAccion"></textarea>
          </mat-form-field>
        }

        @if (errorEnvio()) {
          <p class="error" role="alert">{{ errorEnvio() }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" [disabled]="enviando()" (click)="cancelar()">Cancelar</button>
        <button mat-raised-button color="primary" type="button" [disabled]="!puedeConfirmar()" (click)="confirmar()">
          @if (enviando()) { <mat-spinner diameter="18"></mat-spinner> } @else { {{ esCesante ? 'Pasar a cesante' : 'Reintegrar' }} }
        </button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .accion-dialog { width: min(640px, 92vw); max-width: 100%; box-sizing: border-box; padding: 0.5rem; }
      .cabecera { display: flex; align-items: center; gap: 0.6rem; }
      .icono { color: #1565c0; flex-shrink: 0; }
      h2 { margin: 0; font-size: 1.2rem; font-weight: 600; }
      .participe { margin: 0 0 0.5rem; }
      .centro { display: flex; align-items: center; gap: 0.6rem; padding: 0.5rem 0; }
      .campo { width: 100%; }
      .sub { margin: 0.5rem 0 0.25rem; font-weight: 600; }
      .aviso { background: #fff8e1; border: 1px solid #ffe082; color: #5d4037; padding: 0.5rem 0.7rem; border-radius: 6px; }
      .error { color: #b71c1c; margin: 0.25rem 0 0.5rem; font-size: 0.88rem; }
      .tabla { max-height: 30vh; overflow: auto; border: 1px solid #e2e8f0; border-radius: 6px; }
      table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
      th, td { padding: 4px 8px; text-align: left; white-space: nowrap; border-bottom: 1px solid #eef2f6; }
      th { background: #f1f5f9; }
      .num { text-align: right; font-variant-numeric: tabular-nums; }
      .aportes { margin: 0 0 0.5rem 1rem; padding: 0; }
      .confirma { display: block; margin: 0.5rem 0; }
      .archivo { margin: 0.5rem 0 1rem; }
      .etiqueta { display: block; font-size: 0.85rem; color: #475569; margin-bottom: 0.25rem; }
      .nombre-archivo { margin-left: 0.5rem; font-size: 0.85rem; color: #166534; }
      mat-dialog-actions { gap: 0.5rem; flex-wrap: wrap; }
    `,
  ],
})
export class AccionEstadoParticipeDialogComponent implements OnInit {
  readonly hoy = hoyLocal();

  previa = signal<PreviaCesante | null>(null);
  cargandoPrevia = signal(false);
  errorPrevia = signal('');
  confirmado = signal(false);

  archivo = signal<File | null>(null);
  errorArchivo = signal('');
  fecha = signal('');
  texto = signal('');

  enviando = signal(false);
  errorEnvio = signal('');

  fechaFutura = computed(() => !!this.fecha() && this.fecha() > this.hoy);

  puedeConfirmar = computed(() => {
    if (this.enviando() || !this.archivo() || !this.fecha() || this.fechaFutura()) return false;
    if (this.esCesante) {
      const p = this.previa();
      if (this.cargandoPrevia() || !p || !p.puede) return false;
      if (p.requiereConfirmacion && !this.confirmado()) return false;
      return true;
    }
    return !!this.texto().trim();
  });

  constructor(
    private dialogRef: MatDialogRef<AccionEstadoParticipeDialogComponent, boolean>,
    @Inject(MAT_DIALOG_DATA) public data: AccionEstadoParticipeDialogData,
    private servicio: EstadoParticipeAccionesService,
  ) {}

  get esCesante(): boolean {
    return this.data.modo === 'cesante';
  }

  ngOnInit(): void {
    if (!this.esCesante) return;
    this.cargandoPrevia.set(true);
    this.servicio.previaCesante(this.data.idEntidad).subscribe({
      next: (p) => {
        this.previa.set(p);
        this.cargandoPrevia.set(false);
      },
      error: (mensaje: string) => {
        this.errorPrevia.set(mensaje);
        this.cargandoPrevia.set(false);
      },
    });
  }

  alElegirArchivo(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0] ?? null;
    input.value = '';
    if (!archivo) return;
    if (!EXTENSIONES.test(archivo.name)) {
      this.errorArchivo.set('El documento debe ser un PDF o una imagen (.pdf, .jpg, .png, .gif).');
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
    const llamada = this.esCesante
      ? this.servicio.pasarACesante(this.data.idEntidad, {
          archivo,
          fechaSalida: this.fecha(),
          observaciones: this.texto().trim(),
          confirmar: !!this.previa()?.requiereConfirmacion && this.confirmado(),
        })
      : this.servicio.reintegrarActivo(this.data.idEntidad, { archivo, fechaReingreso: this.fecha(), motivo: this.texto().trim() });
    llamada.subscribe({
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
