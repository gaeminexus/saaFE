import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Observable, map, shareReplay } from 'rxjs';

import { Participe } from '../../../model/participe';
import { ParticipeService } from '../../../service/participe.service';

export interface OpcionParticipe {
  idEntidad: number;
  identificacion: string;
  nombre: string;
  etiqueta: string;
}

/** Los partícipes se cargan una sola vez: la lista es la misma para todos los buscadores y las tablas. */
let cache$: Observable<OpcionParticipe[]> | null = null;

function mapear(lista: Participe[]): OpcionParticipe[] {
  const vistos = new Set<number>();
  const salida: OpcionParticipe[] = [];
  for (const p of lista) {
    const e = p?.entidad;
    if (!e?.codigo || vistos.has(e.codigo)) continue;
    vistos.add(e.codigo);
    const identificacion = String(e.numeroIdentificacion || '-');
    const nombre = String(e.razonSocial || e.nombreComercial || 'Sin nombre');
    salida.push({ idEntidad: e.codigo, identificacion, nombre, etiqueta: `${identificacion} - ${nombre}` });
  }
  return salida;
}

/** Lista de partícipes compartida (una sola carga). También sirve para poner nombre a un `idEntidad` en una tabla. */
export function opcionesParticipe(servicio: ParticipeService): Observable<OpcionParticipe[]> {
  cache$ ??= servicio.getAll().pipe(
    map((lista) => mapear(lista ?? [])),
    shareReplay(1),
  );
  return cache$;
}

/**
 * Buscador de partícipe por identificación o nombre (dos campos, como pide el estándar de combos). Emite la opción elegida, o
 * `null` si el usuario borra o cambia el texto sin elegir.
 */
@Component({
  selector: 'app-participe-buscador',
  standalone: true,
  imports: [FormsModule, MatAutocompleteModule, MatFormFieldModule, MatIconModule, MatInputModule],
  template: `
    <mat-form-field appearance="outline" class="pb-campo">
      <mat-label>{{ etiqueta() }}</mat-label>
      <input
        matInput
        [ngModel]="texto()"
        (ngModelChange)="escribir($event)"
        [matAutocomplete]="auto"
        [disabled]="deshabilitado()"
        placeholder="Cédula o nombre"
        autocomplete="off"
        name="buscadorParticipe"
      />
      <mat-icon matSuffix>search</mat-icon>
      <mat-autocomplete #auto="matAutocomplete" (optionSelected)="elegir($event.option.value)">
        @for (o of filtradas(); track o.idEntidad) {
          <mat-option [value]="o">{{ o.etiqueta }}</mat-option>
        }
      </mat-autocomplete>
      @if (cargando()) { <mat-hint>Cargando partícipes…</mat-hint> }
      @else if (texto().length >= 2 && !filtradas().length && !seleccion()) { <mat-hint>Sin coincidencias</mat-hint> }
    </mat-form-field>
  `,
  styles: [`.pb-campo { width: 100%; }`],
})
export class ParticipeBuscadorComponent {
  private participes = inject(ParticipeService);

  etiqueta = input('Partícipe *');
  /** Entidad preseleccionada (por ejemplo, al abrir una solicitud ya guardada). */
  idEntidad = input<number | null>(null);
  deshabilitado = input(false);
  elegido = output<OpcionParticipe | null>();

  private todas = signal<OpcionParticipe[]>([]);
  cargando = signal(true);
  texto = signal('');
  seleccion = signal<OpcionParticipe | null>(null);

  filtradas = computed(() => {
    const q = this.texto().trim().toLowerCase();
    if (q.length < 2 || this.seleccion()?.etiqueta === this.texto()) return [];
    return this.todas()
      .filter((o) => o.identificacion.toLowerCase().includes(q) || o.nombre.toLowerCase().includes(q))
      .slice(0, 30);
  });

  constructor() {
    opcionesParticipe(this.participes).subscribe({
      next: (l) => {
        this.todas.set(l);
        this.cargando.set(false);
      },
      error: () => this.cargando.set(false),
    });

    // Preselección: cuando llegan la lista y la entidad, se muestra su etiqueta.
    effect(() => {
      const id = this.idEntidad();
      const lista = this.todas();
      if (id == null) return;
      const op = lista.find((o) => o.idEntidad === id);
      if (op && this.seleccion()?.idEntidad !== id) {
        this.seleccion.set(op);
        this.texto.set(op.etiqueta);
      }
    });
  }

  escribir(valor: string | OpcionParticipe): void {
    if (typeof valor !== 'string') return;
    this.texto.set(valor);
    if (this.seleccion() && this.seleccion()!.etiqueta !== valor) {
      this.seleccion.set(null);
      this.elegido.emit(null);
    }
  }

  elegir(op: OpcionParticipe): void {
    this.seleccion.set(op);
    this.texto.set(op.etiqueta);
    this.elegido.emit(op);
  }
}
