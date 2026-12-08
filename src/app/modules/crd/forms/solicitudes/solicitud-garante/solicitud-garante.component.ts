import { Component, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { usuarioSesion } from '../../../../../shared/services/usuario-sesion';
import { GaranteSolicitud } from '../../../model/solicitud/solicitud-prestamo';
import { SolicitudPrestamoService, textoErrorSolicitud } from '../../../service/solicitud-prestamo.service';
import { OpcionParticipe, ParticipeBuscadorComponent } from '../participe-buscador/participe-buscador.component';

/**
 * Garante de la solicitud. Hay UN garante activo por solicitud (opcional); va solo por `POST /slpr/garante/{id}` (`/grpr` lo
 * rechaza). El garante debe ser partícipe y distinto del deudor; el nombre y la cédula los pone el servidor desde la entidad.
 * Agregar o quitar uno borra la evaluación guardada: hay que evaluar de nuevo (`cambio` avisa al padre).
 */
@Component({
  selector: 'app-solicitud-garante',
  standalone: true,
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressSpinnerModule, ParticipeBuscadorComponent],
  template: `
    <div class="sg">
      @if (cargando()) {
        <mat-spinner diameter="24"></mat-spinner>
      } @else if (garante(); as g) {
        <div class="tarjeta">
          <div>
            <b>{{ g.nombre }}</b> · cédula {{ g.cedula }}<br />
            <small>{{ g.telefono || 'Sin teléfono' }} · {{ g.correo || 'Sin correo' }} · {{ g.direccion || 'Sin dirección' }}</small>
          </div>
          @if (editable()) {
            <button mat-stroked-button color="warn" type="button" [disabled]="guardando()" (click)="quitar(g)">
              <mat-icon>person_remove</mat-icon> Quitar
            </button>
          }
        </div>
      } @else if (editable()) {
        <p class="ayuda">Sin garante. Es opcional: si lo agrega, se evalúa también su capacidad de pago.</p>
        <app-participe-buscador etiqueta="Garante (partícipe)" (elegido)="elegido.set($event)"></app-participe-buscador>
        <div class="fila">
          <mat-form-field appearance="outline"><mat-label>Teléfono</mat-label><input matInput [ngModel]="telefono()" (ngModelChange)="telefono.set($event)" name="gTel" /></mat-form-field>
          <mat-form-field appearance="outline"><mat-label>Correo</mat-label><input matInput [ngModel]="correo()" (ngModelChange)="correo.set($event)" name="gCorreo" /></mat-form-field>
        </div>
        <mat-form-field appearance="outline" class="ancho"><mat-label>Dirección</mat-label><input matInput [ngModel]="direccion()" (ngModelChange)="direccion.set($event)" name="gDir" /></mat-form-field>
        <button mat-flat-button color="primary" type="button" [disabled]="!elegido() || guardando()" (click)="agregar()">
          @if (guardando()) { <mat-spinner diameter="18"></mat-spinner> } @else { <ng-container><mat-icon>person_add</mat-icon> Agregar garante</ng-container> }
        </button>
      } @else {
        <p class="ayuda">Sin garante.</p>
      }
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    </div>
  `,
  styles: [
    `
      .tarjeta { display: flex; justify-content: space-between; align-items: center; gap: 1rem; border: 1px solid #e2e8f0; border-radius: 10px; padding: 0.7rem 1rem; }
      .ayuda { color: #64748b; margin: 0 0 0.5rem; }
      .error { color: #b71c1c; margin: 0.4rem 0 0; }
      .fila { display: grid; grid-template-columns: 1fr 1fr; gap: 0.8rem; }
      .ancho { width: 100%; }
    `,
  ],
})
export class SolicitudGaranteComponent {
  private servicio = inject(SolicitudPrestamoService);

  idSolicitud = input.required<number>();
  editable = input(false);
  /** Avisa al padre que el garante cambió: la evaluación guardada ya no vale. */
  cambio = output<void>();

  garante = signal<GaranteSolicitud | null>(null);
  cargando = signal(false);
  guardando = signal(false);
  error = signal('');

  elegido = signal<OpcionParticipe | null>(null);
  telefono = signal('');
  correo = signal('');
  direccion = signal('');

  constructor() {
    effect(() => {
      this.cargar(this.idSolicitud());
    });
  }

  private cargar(id: number): void {
    this.cargando.set(true);
    this.error.set('');
    this.servicio.garantes(id).subscribe({
      next: (l) => {
        this.garante.set(l[0] ?? null);
        this.cargando.set(false);
      },
      error: (e) => {
        this.error.set(textoErrorSolicitud(e));
        this.cargando.set(false);
      },
    });
  }

  agregar(): void {
    const op = this.elegido();
    if (!op) return;
    this.guardando.set(true);
    this.error.set('');
    this.servicio
      .guardarGarante(
        this.idSolicitud(),
        { idEntidad: op.idEntidad, telefono: this.telefono().trim() || null, correo: this.correo().trim() || null, direccion: this.direccion().trim() || null },
        usuarioSesion(),
      )
      .subscribe({
        next: (g) => {
          this.guardando.set(false);
          this.garante.set(g);
          this.cambio.emit();
        },
        error: (e) => {
          this.guardando.set(false);
          this.error.set(textoErrorSolicitud(e));
        },
      });
  }

  quitar(g: GaranteSolicitud): void {
    if (!g.codigo) return;
    this.guardando.set(true);
    this.error.set('');
    this.servicio.anularGarante(this.idSolicitud(), g.codigo, usuarioSesion()).subscribe({
      next: () => {
        this.guardando.set(false);
        this.garante.set(null);
        this.elegido.set(null);
        this.cambio.emit();
      },
      error: (e) => {
        this.guardando.set(false);
        this.error.set(textoErrorSolicitud(e));
      },
    });
  }
}
