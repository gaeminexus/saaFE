import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, input, model, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import { Filial } from '../../model/filial';
import { TipoPrestamo } from '../../model/tipo-prestamo';
import { FilialService } from '../../service/filial.service';
import { TipoPrestamoService } from '../../service/tipo-prestamo.service';
import { norm } from './desembolso-util';

interface Opcion { codigo: number; nombre: string; alterno: string; }

/**
 * Barra de filtros de las pantallas de desembolso: tipo de préstamo y filial (del catálogo, buscables por nombre y código),
 * operación (opcional), texto y fecha de aprobación desde/hasta, con «Buscar» y «Limpiar». No consulta nada por sí sola:
 * solo avisa con `buscar` / `limpiar`.
 */
@Component({
  selector: 'app-filtros-desembolso',
  standalone: true,
  imports: [CommonModule, FormsModule, MatAutocompleteModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule],
  template: `
    <div class="fd">
      <mat-form-field appearance="outline">
        <mat-label>Tipo de préstamo</mat-label>
        <input matInput [ngModel]="textoTipo()" (ngModelChange)="escribirTipo($event)" [matAutocomplete]="aTipo" name="fdTipo" autocomplete="off" placeholder="Nombre o código" />
        <mat-autocomplete #aTipo="matAutocomplete" [displayWith]="mostrar" (optionSelected)="elegirTipo($event.option.value)">
          @for (o of tiposFiltrados(); track o.codigo) { <mat-option [value]="o">{{ o.nombre }}@if (o.alterno) { · {{ o.alterno }} }</mat-option> }
        </mat-autocomplete>
      </mat-form-field>
      @if (conOperacion()) {
        <mat-form-field appearance="outline">
          <mat-label>Operación</mat-label>
          <mat-select [ngModel]="operacion()" (ngModelChange)="operacion.set($event)" name="fdOp">
            <mat-option [value]="null">Todas</mat-option>
            <mat-option value="NUEVO">Nuevo</mat-option>
            <mat-option value="NOVACION">Novación</mat-option>
          </mat-select>
        </mat-form-field>
      }
      <mat-form-field appearance="outline">
        <mat-label>Filial</mat-label>
        <input matInput [ngModel]="textoFilial()" (ngModelChange)="escribirFilial($event)" [matAutocomplete]="aFil" name="fdFil" autocomplete="off" placeholder="Nombre o código" />
        <mat-autocomplete #aFil="matAutocomplete" [displayWith]="mostrar" (optionSelected)="elegirFilial($event.option.value)">
          @for (o of filialesFiltradas(); track o.codigo) { <mat-option [value]="o">{{ o.nombre }}@if (o.alterno) { · {{ o.alterno }} }</mat-option> }
        </mat-autocomplete>
      </mat-form-field>
      <mat-form-field appearance="outline" class="txt">
        <mat-label>Socio, cédula u operación</mat-label>
        <input matInput [ngModel]="texto()" (ngModelChange)="texto.set($event ?? '')" (keyup.enter)="buscar.emit()" name="fdTxt" autocomplete="off" />
      </mat-form-field>
      <mat-form-field appearance="outline">
        <mat-label>Aprobado desde</mat-label>
        <input matInput type="date" [ngModel]="desde()" (ngModelChange)="desde.set($event ?? '')" name="fdDes" />
      </mat-form-field>
      <mat-form-field appearance="outline">
        <mat-label>Aprobado hasta</mat-label>
        <input matInput type="date" [ngModel]="hasta()" (ngModelChange)="hasta.set($event ?? '')" name="fdHas" />
      </mat-form-field>
      <button mat-flat-button color="primary" type="button" (click)="buscar.emit()" [disabled]="ocupado()"><mat-icon>search</mat-icon> Buscar</button>
      <button mat-button type="button" (click)="limpiarTodo()" [disabled]="ocupado()"><mat-icon>filter_alt_off</mat-icon> Limpiar</button>
    </div>
  `,
  styles: [`.fd { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; } .txt { min-width: 240px; flex: 1 1 240px; max-width: 380px; }`],
})
export class FiltrosDesembolsoComponent implements OnInit {
  private tiposSrv = inject(TipoPrestamoService);
  private filialesSrv = inject(FilialService);

  readonly conOperacion = input(false);
  readonly ocupado = input(false);
  readonly tipo = model<number | null>(null);
  readonly filial = model<number | null>(null);
  readonly operacion = model<string | null>(null);
  readonly texto = model('');
  readonly desde = model('');
  readonly hasta = model('');
  readonly buscar = output<void>();
  readonly limpiar = output<void>();

  private tipos = signal<Opcion[]>([]);
  private filiales = signal<Opcion[]>([]);
  textoTipo = signal('');
  textoFilial = signal('');

  tiposFiltrados = computed(() => this.filtrar(this.tipos(), this.textoTipo()));
  filialesFiltradas = computed(() => this.filtrar(this.filiales(), this.textoFilial()));

  ngOnInit(): void {
    this.tiposSrv.getAll().subscribe({
      next: (r) => this.tipos.set((r ?? []).filter((t: TipoPrestamo) => t.estado !== 0).map((t) => ({ codigo: t.codigo, nombre: t.nombre, alterno: t.codigoSBS ?? '' }))),
      error: () => this.tipos.set([]),
    });
    this.filialesSrv.getAll().subscribe({
      next: (r) => this.filiales.set((r ?? []).filter((f: Filial) => f.estado !== 0).map((f) => ({ codigo: f.codigo, nombre: f.nombre, alterno: f.codigoAlterno ?? '' }))),
      error: () => this.filiales.set([]),
    });
  }

  mostrar = (o: unknown): string => (typeof o === 'string' ? o : ((o as Opcion | null)?.nombre ?? ''));

  /** Busca por nombre y por código alterno. */
  private filtrar(lista: Opcion[], t: unknown): Opcion[] {
    const q = typeof t === 'string' ? norm(t.trim()) : '';
    return (q ? lista.filter((o) => norm(o.nombre).includes(q) || norm(o.alterno).includes(q)) : lista).slice(0, 40);
  }

  escribirTipo(v: unknown): void { if (typeof v !== 'string') return; this.textoTipo.set(typeof v === 'string' ? v : ''); this.tipo.set(null); }
  elegirTipo(o: Opcion): void { this.textoTipo.set(o.nombre); this.tipo.set(o.codigo); }
  escribirFilial(v: unknown): void { if (typeof v !== 'string') return; this.textoFilial.set(typeof v === 'string' ? v : ''); this.filial.set(null); }
  elegirFilial(o: Opcion): void { this.textoFilial.set(o.nombre); this.filial.set(o.codigo); }

  limpiarTodo(): void {
    this.textoTipo.set(''); this.textoFilial.set('');
    this.tipo.set(null); this.filial.set(null); this.operacion.set(null);
    this.texto.set(''); this.desde.set(''); this.hasta.set('');
    this.limpiar.emit();
  }
}
