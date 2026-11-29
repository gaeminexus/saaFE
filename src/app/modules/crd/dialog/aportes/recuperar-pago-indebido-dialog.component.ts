import { DecimalPipe } from '@angular/common';
import { Component, Inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { ResultadoRecuperoPagoIndebido } from '../../model/recupero-pago-indebido';
import { RecuperoPagoIndebidoService } from '../../service/recupero-pago-indebido.service';

export interface RecuperarPagoIndebidoDialogData {
  idEmpresa: number;
  idEntidad: number;
  /** Nombre del partícipe, solo para el título. */
  nombre?: string | null;
}

/** `yyyy-MM-dd` en hora local (nunca `toISOString()`, que convierte a UTC y corre el día). */
function hoyIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * N-6b (D-251) — «Recuperar pago indebido»: debita el valor de la cuenta individual del partícipe (cesantía personal primero, jubilación
 * personal si no alcanza), con aporte negativo y asiento. Primero simula y muestra el reparto y las líneas del asiento; «Registrar» llama
 * con `simular=false`. Si el recupero ya existía (misma referencia) lo avisa y no repite. Devuelve `true` si se registró algo nuevo.
 */
@Component({
  selector: 'app-recuperar-pago-indebido-dialog',
  standalone: true,
  imports: [
    DecimalPipe,
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
  ],
  template: `
    <div class="recupero-dialog">
      <div class="cabecera">
        <mat-icon class="icono">price_change</mat-icon>
        <h2 mat-dialog-title>Recuperar pago indebido{{ data.nombre ? ' — ' + data.nombre : '' }}</h2>
      </div>

      <mat-dialog-content>
        <p class="ayuda">
          Se <strong>debita</strong> de la cuenta individual del partícipe: primero su <strong>cesantía personal</strong> y, si no alcanza, su
          <strong>jubilación personal</strong>. Queda un aporte negativo y su asiento. Si entre las dos no alcanza, se rechaza.
        </p>

        <form [formGroup]="form" class="campos">
          <mat-form-field appearance="outline">
            <mat-label>Valor *</mat-label>
            <input matInput type="number" step="0.01" min="0.01" formControlName="valor" />
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Fecha *</mat-label>
            <input matInput type="date" formControlName="fecha" />
          </mat-form-field>
          <mat-form-field appearance="outline" class="ancho">
            <mat-label>Referencia *</mat-label>
            <input matInput maxlength="100" formControlName="referencia" placeholder="Préstamo, cobro u operación del pago indebido" />
            <mat-hint>Identifica el recupero: con la misma referencia no se registra dos veces.</mat-hint>
          </mat-form-field>
          <mat-form-field appearance="outline" class="ancho">
            <mat-label>Motivo *</mat-label>
            <textarea matInput rows="2" maxlength="500" formControlName="motivo"></textarea>
          </mat-form-field>
        </form>

        @if (trabajando()) {
          <div class="centro"><mat-spinner diameter="32"></mat-spinner></div>
        }

        @if (error()) {
          <p class="error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></p>
        }

        @if (resultado(); as r) {
          @if (r.yaRegistrado) {
            <p class="aviso" role="status">
              <mat-icon>info</mat-icon>
              <span>Este recupero ya estaba registrado con esa referencia: no se repitió. {{ r.mensaje }}</span>
            </p>
          } @else if (registrado()) {
            <p class="exito" role="status">
              <mat-icon>check_circle</mat-icon>
              <span>Registrado. {{ r.mensaje }}{{ r.idAsiento ? ' Asiento ' + r.idAsiento + '.' : '' }}</span>
            </p>
          } @else {
            <p class="mensaje">{{ r.mensaje }}</p>
          }

          <div class="reparto">
            <span>De cesantía personal: <strong>{{ r.deCesantia | number: '1.2-2' }}</strong></span>
            <span>De jubilación personal: <strong>{{ r.deJubilacion | number: '1.2-2' }}</strong></span>
            <span>Total: <strong>{{ r.valor | number: '1.2-2' }}</strong></span>
          </div>

          @if (r.lineas?.length) {
            <div class="lineas">
              <strong>Asiento</strong>
              <ul>
                @for (l of r.lineas; track $index) {
                  <li>{{ l }}</li>
                }
              </ul>
            </div>
          }
        }
      </mat-dialog-content>

      <mat-dialog-actions align="end">
        <button mat-button type="button" (click)="cerrar()">{{ registrado() || resultado()?.yaRegistrado ? 'Cerrar' : 'Cancelar' }}</button>
        @if (!registrado() && !resultado()?.yaRegistrado) {
          <button mat-stroked-button type="button" [disabled]="form.invalid || trabajando()" (click)="llamar(true)">Simular</button>
          <button
            mat-raised-button
            color="warn"
            type="button"
            [disabled]="form.invalid || trabajando() || !simulado()"
            (click)="llamar(false)"
          >
            Registrar
          </button>
        }
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .recupero-dialog { width: min(640px, 94vw); max-width: 100%; box-sizing: border-box; padding: 0.5rem; }
      .cabecera { display: flex; align-items: center; gap: 0.6rem; }
      .icono { color: #1976d2; flex-shrink: 0; }
      h2 { margin: 0; font-size: 1.15rem; font-weight: 600; }
      .ayuda { color: #475569; margin: 0 0 0.75rem; font-size: 0.9rem; }
      .campos { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }
      .campos .ancho { grid-column: 1 / -1; }
      .centro { display: flex; justify-content: center; padding: 0.5rem; }
      .error, .aviso, .exito { display: flex; gap: 0.5rem; align-items: flex-start; padding: 0.6rem 0.8rem; border-radius: 6px; word-break: break-word; margin: 0 0 0.6rem; }
      .error { background: #ffebee; color: #b71c1c; }
      .aviso { background: #fffbeb; color: #78350f; border-left: 3px solid #f59e0b; }
      .exito { background: #e8f5e9; color: #1b5e20; }
      .error mat-icon, .aviso mat-icon, .exito mat-icon { flex-shrink: 0; }
      .mensaje { margin: 0 0 0.6rem; color: #334155; word-break: break-word; }
      .reparto { display: flex; flex-wrap: wrap; gap: 1rem; margin-bottom: 0.6rem; }
      .lineas { background: #f1f5f9; border-radius: 6px; padding: 0.5rem 0.8rem; }
      .lineas ul { margin: 0.2rem 0 0; padding-left: 1.1rem; font-variant-numeric: tabular-nums; }
      mat-dialog-actions { gap: 0.5rem; flex-wrap: wrap; }
      @media (max-width: 520px) { .campos { grid-template-columns: 1fr; } }
    `,
  ],
})
export class RecuperarPagoIndebidoDialogComponent {
  form = new FormGroup({
    valor: new FormControl<number | null>(null, { validators: [Validators.required, Validators.min(0.01)] }),
    fecha: new FormControl<string>(hoyIso(), { nonNullable: true, validators: [Validators.required] }),
    referencia: new FormControl<string>('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/.*\S.*/)] }),
    motivo: new FormControl<string>('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/.*\S.*/)] }),
  });

  trabajando = signal(false);
  error = signal<string | null>(null);
  resultado = signal<ResultadoRecuperoPagoIndebido | null>(null);
  /** Hay una simulación vigente (se invalida si se edita el formulario). */
  simulado = signal(false);
  /** Se registró algo nuevo (simular=false y no era un duplicado). */
  registrado = signal(false);

  constructor(
    private dialogRef: MatDialogRef<RecuperarPagoIndebidoDialogComponent, boolean>,
    private servicio: RecuperoPagoIndebidoService,
    @Inject(MAT_DIALOG_DATA) public data: RecuperarPagoIndebidoDialogData,
  ) {
    // Cambiar cualquier dato invalida la simulación: lo que se registra tiene que ser lo que se vio.
    this.form.valueChanges.subscribe(() => {
      if (this.simulado() && !this.registrado()) {
        this.simulado.set(false);
        this.resultado.set(null);
      }
    });
  }

  llamar(simular: boolean): void {
    if (this.form.invalid || this.trabajando()) return;
    const v = this.form.getRawValue();
    this.trabajando.set(true);
    this.error.set(null);
    this.servicio
      .recuperar({
        idEmpresa: this.data.idEmpresa,
        idEntidad: this.data.idEntidad,
        valor: Math.round((v.valor as number) * 100) / 100,
        fecha: v.fecha,
        motivo: v.motivo.trim(),
        referencia: v.referencia.trim(),
        simular,
      })
      .subscribe({
        next: (r) => {
          this.trabajando.set(false);
          this.resultado.set(r);
          if (simular) {
            this.simulado.set(!r.yaRegistrado);
          } else {
            this.registrado.set(!r.yaRegistrado);
          }
        },
        error: (mensaje: string) => {
          this.trabajando.set(false);
          this.error.set(mensaje);
        },
      });
  }

  cerrar(): void {
    this.dialogRef.close(this.registrado());
  }
}
