import { DecimalPipe } from '@angular/common';
import { Component, effect, inject, input, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { SesionDeSolicitud } from '../../../model/solicitud/sesion-comite';
import { SesionComiteService } from '../../../service/sesion-comite.service';

/**
 * Aviso para la asesora cuando el comité aprobó «con condiciones» y la condición sigue abierta (GET /sscm/porSolicitud/{id}):
 * muestra la condición, el monto máximo y la cuota máxima, y recuerda ajustar, simular y reenviar. Sin condición abierta no pinta nada.
 * `estado` solo sirve para volver a consultar cuando la solicitud cambia de estado (se reenvió, se confirmó, no se aceptó).
 */
@Component({
  selector: 'app-solicitud-condicion-abierta',
  standalone: true,
  imports: [DecimalPipe, MatIconModule],
  template: `
    @if (abierta(); as c) {
      <div class="cond" role="status">
        <mat-icon>rule</mat-icon>
        <div>
          <b>El comité aprobó con condiciones y la condición sigue abierta.</b>
          <div>Condición: {{ c.razon || '—' }}</div>
          @if (c.montoMaximo) { <div>Monto máximo: {{ c.montoMaximo | number: '1.2-2' }}</div> }
          @if (c.cuotaMaxima) { <div>Cuota máxima: {{ c.cuotaMaxima | number: '1.2-2' }}</div> }
          <small>Ajuste la solicitud, <b>simule la tabla</b> antes de reenviar (se valida la cuota máxima) y envíela de nuevo: solo vuelve al comité.</small>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .cond { display: flex; gap: 0.6rem; align-items: flex-start; background: #fff4e0; color: #5c3b00; border: 1px solid #f0c36d; border-radius: 6px; padding: 0.6rem 0.8rem; margin: 0.5rem 0; }
      small { display: block; margin-top: 0.3rem; }
    `,
  ],
})
export class SolicitudCondicionAbiertaComponent {
  private servicio = inject(SesionComiteService);
  idSolicitud = input<number | null>(null);
  estado = input<number | null | undefined>(null);
  abierta = signal<SesionDeSolicitud | null>(null);

  constructor() {
    effect(() => {
      const id = this.idSolicitud();
      this.estado();
      this.abierta.set(null);
      // Un fallo aquí no es un error de la pantalla: la solicitud se ve igual, sin el aviso.
      if (id) {
        this.servicio.porSolicitud(id).subscribe({
          next: (l) => this.abierta.set((l ?? []).find((s) => s.resolucion === 3 && s.confirmacion == null && s.condicionAbierta !== false) ?? null),
          error: () => undefined,
        });
      }
    });
  }
}
