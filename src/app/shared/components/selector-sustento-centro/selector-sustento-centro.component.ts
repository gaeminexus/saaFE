import { Component, effect, inject, input, model, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SustentosPermitidosCentro } from '../../../modules/cnt/model/centro-costo-cxp';
import { CentroCostoCxpService } from '../../../modules/cnt/service/centro-costo-cxp.service';
import { MaterialFormModule } from '../../modules/material-form.module';
import { mensajeDeError } from '../../utils/mensaje-error.util';

/**
 * Sustento tributario (ATS Tabla 5) del documento CXP, filtrado por el centro de costo de la cabecera.
 *
 * - Solo se muestra si `GET /ccsi/activas` dice `sustentoPorCentro` (propiedad apagada = el componente no pinta nada).
 * - Con centro elegido, carga `GET /ccsi/sustentosPermitidos/{centro}?conIva=` y recarga al cambiar de centro.
 * - `restringe = true` (el centro tiene códigos): hay que escoger uno y se preselecciona el `sugerido`.
 *   `restringe = false`: es opcional; sin escoger, el sistema pone el automático como hoy.
 * - Uso: `<app-selector-sustento-centro [idCentroCosto]="idCentroCosto" [(value)]="codigoSustento" [(exigido)]="sustentoExigido" />`.
 *   `value` es el código de 2 dígitos o `null`; `exigido` le dice a la pantalla que no deje confirmar sin sustento.
 */
@Component({
  selector: 'app-selector-sustento-centro',
  standalone: true,
  imports: [FormsModule, MaterialFormModule],
  template: `
    @if (visible()) {
      <mat-form-field appearance="outline" class="selector-sustento">
        <mat-label>Sustento tributario{{ exigido() ? ' *' : '' }}</mat-label>
        <mat-select [ngModel]="value()" (ngModelChange)="value.set($event)" [disabled]="cargando() || !opciones().length">
          @if (!exigido()) { <mat-option [value]="null">Automático</mat-option> }
          @for (s of opciones(); track s.codigo) { <mat-option [value]="s.codigo">{{ s.codigo }} · {{ s.nombre }}</mat-option> }
        </mat-select>
        @if (error()) {
          <mat-hint class="error-carga">{{ error() }}</mat-hint>
        } @else if (exigido()) {
          <mat-hint>Este centro de costo exige escoger el sustento.</mat-hint>
        } @else {
          <mat-hint>Opcional: sin escoger, se usa el sustento automático.</mat-hint>
        }
      </mat-form-field>
    }
  `,
  styles: [
    `
      :host { display: block; }
      .selector-sustento { width: 100%; }
      .error-carga { color: #b71c1c; }
    `,
  ],
})
export class SelectorSustentoCentroComponent {
  private servicio = inject(CentroCostoCxpService);

  idCentroCosto = input<number | null>(null);
  /** false para un documento sin IVA (el automático es 02). */
  conIva = input<boolean>(true);
  /** Código escogido (2 dígitos) o null. Enlazable con `[(value)]`. */
  value = model<string | null>(null);
  /** true cuando el centro tiene códigos configurados: la pantalla no debe dejar confirmar con `value` vacío. */
  exigido = model<boolean>(false);

  private activa = signal(false);
  cargando = signal(false);
  error = signal('');
  opciones = signal<SustentosPermitidosCentro['sustentos']>([]);
  visible = () => this.activa() && this.idCentroCosto() != null;

  constructor() {
    this.servicio.activas().subscribe({
      next: (a) => this.activa.set(a?.sustentoPorCentro === true),
      error: () => this.activa.set(false),
    });
    effect(() => {
      const centro = this.idCentroCosto();
      const conIva = this.conIva();
      const activa = this.activa();
      untracked(() => this.cargar(activa ? centro : null, conIva));
    });
  }

  private cargar(centro: number | null, conIva: boolean): void {
    this.value.set(null);
    this.opciones.set([]);
    this.error.set('');
    this.exigido.set(false);
    if (centro == null) return;
    this.cargando.set(true);
    this.servicio.sustentosPermitidos(centro, conIva).subscribe({
      next: (r) => {
        // Si el usuario cambió de centro mientras cargaba, esta respuesta ya no vale.
        if (this.idCentroCosto() !== centro) return;
        this.cargando.set(false);
        this.opciones.set(r?.sustentos ?? []);
        this.exigido.set(r?.restringe === true);
        if (r?.restringe && r.sugerido) this.value.set(r.sugerido);
      },
      error: (e) => {
        if (this.idCentroCosto() !== centro) return;
        this.cargando.set(false);
        // No bloquea: el backend sigue validando y responde CENTRO_COSTO_SUSTENTO si hace falta.
        this.error.set(mensajeDeError(e, 'No se pudieron consultar los sustentos del centro.'));
      },
    });
  }
}
