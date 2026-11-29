import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { interpretarAlertaCuadre } from '../../../util/alerta-cuadre-carga';

/**
 * L-10 — banner de la alerta de cuadre de una carga Petro (`alertaCuadre`, CRD.CRAR.CRARALCD). Muestra el texto de la
 * diferencia y, si ya se excusó, el motivo, quién y cuándo. No se muestra si la carga no tiene alerta.
 */
@Component({
  selector: 'app-alerta-cuadre-banner',
  standalone: true,
  imports: [MatIconModule],
  template: `
    @if (datos(); as a) {
      <div class="banner" [class.excusada]="!!a.excepcion" role="alert">
        <mat-icon>{{ a.excepcion ? 'verified_user' : 'warning' }}</mat-icon>
        <div class="texto">
          <strong>Alerta de cuadre de la carga</strong>
          <span class="alerta">{{ a.alerta }}</span>
          @if (a.excepcion; as e) {
            <span class="excepcion">
              Excepción registrada{{ e.fecha ? ' el ' + e.fecha : '' }}{{ e.usuario ? ' por ' + e.usuario : '' }}:
              {{ e.motivo }}
            </span>
          } @else {
            <span class="pendiente">
              Sin excepción: para confirmar la recepción o aplicar los pagos hay que registrar un motivo.
            </span>
          }
        </div>
      </div>
    }
  `,
  styles: [
    `
      .banner {
        display: flex; gap: 10px; align-items: flex-start; margin: 0 0 16px; padding: 10px 14px; border-radius: 8px;
        background: #fff4e5; border: 1px solid #f5c26b; color: #7a4a00;
      }
      .banner.excusada { background: #eef6ff; border-color: #9cc3ee; color: #1e3a5f; }
      .banner mat-icon { flex-shrink: 0; }
      .texto { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
      .alerta, .excepcion, .pendiente { word-break: break-word; white-space: pre-line; font-size: 0.9rem; }
      .pendiente { font-weight: 600; }
    `,
  ],
})
export class AlertaCuadreBannerComponent {
  alerta = input<string | null | undefined>(null);
  datos = computed(() => interpretarAlertaCuadre(this.alerta()));
}
