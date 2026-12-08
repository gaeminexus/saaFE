import { Component, effect, inject, input, signal } from '@angular/core';
import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { SesionDeSolicitud } from '../../../model/solicitud/sesion-comite';
import { SesionComiteService } from '../../../service/sesion-comite.service';

/** En qué sesión de comité se vio la solicitud, con la resolución y la razón (GET /sscm/porSolicitud). Si no hubo sesión, no pinta nada. */
@Component({
  selector: 'app-solicitud-sesiones-comite',
  standalone: true,
  template: `
    @if (sesiones().length) {
      <h4>Sesión de comité</h4>
      @for (s of sesiones(); track s.idSesion) {
        <div class="ses">
          <b>{{ s.numero }}</b> · {{ fecha(s.fecha) }}@if (s.tema) { · {{ s.tema }} }
          <div>
            <span class="chip" [class.ok]="s.resolucion === 1" [class.mal]="s.resolucion === 2" [class.cond]="s.resolucion === 3">{{ s.resolucionNombre || 'PENDIENTE' }}</span>
            @if (s.resolucion === 3) { <span class="chip" [class.ok]="s.confirmacion === 1" [class.mal]="s.confirmacion === 2" [class.cond]="s.confirmacion == null">{{ s.confirmacion === 1 ? 'Confirmada' : s.confirmacion === 2 ? 'No aceptada' : 'Condición abierta' }}</span> }
            @if (s.razon) { <span> — {{ s.razon }}</span> }
            @if (s.montoMaximo) { <span> · Monto máximo {{ s.montoMaximo }}</span> }
            @if (s.cuotaMaxima) { <span> · Cuota máxima {{ s.cuotaMaxima }}</span> }
          </div>
          @if (s.usuarioResolucion) { <small>{{ s.usuarioResolucion }} · {{ fecha(s.fechaResolucion) }}</small> }
        </div>
      }
    }
  `,
  styles: [
    `
      h4 { margin: 0.6rem 0 0.3rem; }
      .ses { border-bottom: 1px solid #e2e8f0; padding: 0.3rem 0; }
      small { color: #64748b; }
      .chip { display: inline-block; padding: 0.05rem 0.5rem; border-radius: 10px; background: #e2e8f0; color: #475569; font-size: 0.78rem; }
      .chip.ok { background: #e3f4e5; color: #1b5e20; }
      .chip.mal { background: #fdecea; color: #b71c1c; }
      .chip.cond { background: #fff4e0; color: #8a5a00; }
    `,
  ],
})
export class SolicitudSesionesComiteComponent {
  private servicio = inject(SesionComiteService);
  private funcionesDatos = inject(FuncionesDatosService);
  idSolicitud = input<number | null>(null);
  sesiones = signal<SesionDeSolicitud[]>([]);

  constructor() {
    effect(() => {
      const id = this.idSolicitud();
      this.sesiones.set([]);
      // Un fallo aquí no es un error de la pantalla: la solicitud se ve igual, sin esta sección.
      if (id) this.servicio.porSolicitud(id).subscribe({ next: (l) => this.sesiones.set(l ?? []), error: () => undefined });
    });
  }

  fecha(f: unknown): string {
    return f ? this.funcionesDatos.formatoFecha(f, 2) || String(f) : '—';
  }
}
