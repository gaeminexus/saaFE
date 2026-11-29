import { Component, OnInit, computed, inject, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { CentroCosto } from '../../../modules/cnt/model/centro-costo';
import { CentroCostoService } from '../../../modules/cnt/service/centro-costo.service';
import { DatosBusqueda } from '../../model/datos-busqueda/datos-busqueda';
import { TipoComandosBusqueda } from '../../model/datos-busqueda/tipo-comandos-busqueda';
import { TipoDatosBusqueda } from '../../model/datos-busqueda/tipo-datos-busqueda';
import { MaterialFormModule } from '../../modules/material-form.module';
import { AppStateService } from '../../services/app-state.service';
import { mensajeDeError } from '../../utils/mensaje-error.util';

/**
 * N-8 (b2): selector de centro de costo por DOCUMENTO (compras y gastos).
 *
 * - Catálogo de `cnt/service/centro-costo.service.ts`, solo ACTIVOS (estado 1) y de MOVIMIENTO (tipo 2): el mismo
 *   criterio que `isCentroSeleccionable` del asiento manual.
 * - Se busca por número Y por nombre (regla de combos del proyecto: al menos dos campos).
 * - Si la carga falla, muestra el error con «Reintentar»: nunca lo trata como «sin centros». Una lista vacía sí es
 *   «sin centros activos de movimiento», y se dice aparte.
 * - Uso: `<app-selector-centro-costo [(value)]="idCentroCosto" [requerido]="true" [(obligatorio)]="centroObligatorio" />`.
 *   `value` es el código (`idCentroCosto`, Long) o `null`. Es requerido solo si la pantalla lo pide Y el backend
 *   lo declara obligatorio; si no, es opcional y, si se elige, igual viaja.
 */
@Component({
  selector: 'app-selector-centro-costo',
  standalone: true,
  imports: [FormsModule, MaterialFormModule],
  template: `
    <mat-form-field appearance="outline" class="selector-centro-costo">
      <mat-label>Centro de costo{{ exigido() ? ' *' : '' }}</mat-label>
      <input
        matInput
        type="text"
        [ngModel]="texto()"
        (ngModelChange)="alEscribir($event)"
        (blur)="tocado.set(true)"
        [matAutocomplete]="auto"
        [disabled]="deshabilitado() || cargando() || !!errorCarga()"
        [placeholder]="cargando() ? 'Cargando centros…' : 'Busque por número o nombre'"
        autocomplete="off" />
      <mat-autocomplete #auto="matAutocomplete" (optionSelected)="alElegir($event)">
        @for (c of filtrados(); track c.codigo) {
          <mat-option [value]="etiqueta(c)">{{ etiqueta(c) }}</mat-option>
        }
        @if (filtrados().length === 0) {
          <mat-option disabled>Sin coincidencias</mat-option>
        }
      </mat-autocomplete>
      @if (value() != null) {
        <button matSuffix mat-icon-button type="button" aria-label="Quitar centro de costo" (click)="limpiar()">
          <mat-icon>close</mat-icon>
        </button>
      }
      @if (errorCarga()) {
        <mat-hint class="error-carga">{{ errorCarga() }}</mat-hint>
      } @else if (!cargando() && centros().length === 0) {
        <mat-hint>No hay centros de costo activos de movimiento.</mat-hint>
      } @else if (exigido() && value() == null && tocado()) {
        <mat-error>El centro de costo es requerido</mat-error>
      }
    </mat-form-field>
    @if (errorCarga()) {
      <button mat-button type="button" (click)="cargar()">Reintentar</button>
    }
  `,
  styles: [
    `
      :host { display: block; }
      .selector-centro-costo { width: 100%; }
      .error-carga { color: #b71c1c; }
    `,
  ],
})
export class SelectorCentroCostoComponent implements OnInit {
  private centroCostoService = inject(CentroCostoService);
  private appState = inject(AppStateService);

  /** Código del centro elegido (`idCentroCosto`), o null. Enlazable con `[(value)]`. */
  value = model<number | null>(null);
  /** La pantalla PUEDE exigir el centro; se exige de verdad solo si el backend dice `obligatorio` (propiedad). */
  requerido = input<boolean>(false);
  /**
   * `saa.cxp.centroCostoObligatorio`, leído de `GET /cncs/obligatorio` al abrir la pantalla (falla → false).
   * Enlazable con `[(obligatorio)]` para que la pantalla use el mismo valor en sus validaciones.
   */
  obligatorio = model<boolean>(false);
  exigido = computed(() => this.requerido() && this.obligatorio());
  deshabilitado = input<boolean>(false);

  centros = signal<CentroCosto[]>([]);
  cargando = signal<boolean>(false);
  errorCarga = signal<string>('');
  tocado = signal<boolean>(false);
  /** Lo que está escrito en el cuadro de búsqueda. */
  texto = signal<string>('');

  filtrados = computed(() => {
    const q = this.texto().trim().toLowerCase();
    const lista = this.centros();
    // Con un centro ya elegido el cuadro muestra su etiqueta: no se filtra con ella.
    if (!q || this.elegido()?.codigo === this.value() && this.texto() === this.etiqueta(this.elegido()!)) return lista;
    return lista.filter((c) => String(c.numero ?? '').toLowerCase().includes(q) || (c.nombre ?? '').toLowerCase().includes(q));
  });

  private elegido = computed(() => this.centros().find((c) => c.codigo === this.value()) ?? null);

  ngOnInit(): void {
    this.centroCostoService.obligatorio().subscribe((o) => this.obligatorio.set(o));
    this.cargar();
  }

  /** Solo activos y de movimiento, igual que el asiento manual. */
  cargar(): void {
    const empresa = this.appState.getEmpresa()?.codigo ?? parseInt(localStorage.getItem('idSucursal') || '0', 10);
    if (!empresa) {
      this.errorCarga.set('No se pudo determinar la empresa para cargar los centros de costo.');
      return;
    }
    this.cargando.set(true);
    this.errorCarga.set('');
    const criterio = new DatosBusqueda();
    criterio.asignaUnCampoSinTrunc(TipoDatosBusqueda.LONG, 'empresa.codigo', String(empresa), TipoComandosBusqueda.IGUAL);
    this.centroCostoService.selectByCriteria([criterio]).subscribe({
      next: (data) => {
        this.cargando.set(false);
        if (!Array.isArray(data)) {
          // El servicio convierte un 200 ilegible en null: eso es un fallo, no «sin centros».
          this.errorCarga.set('No se pudo cargar el catálogo de centros de costo.');
          return;
        }
        this.centros.set(
          data
            .filter((c) => c.estado === 1 && c.tipo === 2)
            .sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '')),
        );
        const e = this.elegido();
        if (e) this.texto.set(this.etiqueta(e));
      },
      error: (err) => {
        this.cargando.set(false);
        this.errorCarga.set(`No se pudo cargar los centros de costo: ${mensajeDeError(err, 'error desconocido')}`);
      },
    });
  }

  etiqueta(c: CentroCosto): string {
    return `${c.numero} - ${c.nombre}`;
  }

  alEscribir(texto: string): void {
    this.texto.set(texto ?? '');
    // Escribir invalida la selección anterior: solo vale un centro ELEGIDO de la lista.
    if (this.value() != null) this.value.set(null);
  }

  alElegir(ev: MatAutocompleteSelectedEvent): void {
    // La opción lleva la etiqueta («número - nombre»): el número es único dentro de la empresa.
    const c = this.centros().find((x) => this.etiqueta(x) === ev.option.value);
    this.value.set(c ? c.codigo : null);
    this.texto.set(c ? this.etiqueta(c) : '');
    this.tocado.set(true);
  }

  limpiar(): void {
    this.value.set(null);
    this.texto.set('');
    this.tocado.set(true);
  }
}
