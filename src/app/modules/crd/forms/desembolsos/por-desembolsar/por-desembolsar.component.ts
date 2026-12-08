import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router, RouterLink } from '@angular/router';

import { empresaSesionCodigo } from '../../../../../shared/services/empresa-sesion';
import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { usuarioSesion } from '../../../../../shared/services/usuario-sesion';
import {
  DesembolsoDatosDialogComponent,
  DesembolsoDatosResultado,
} from '../../../dialog/desembolsos/desembolso-datos-dialog.component';
import { ElegirDesembolsoDialogComponent } from '../../../dialog/desembolsos/elegir-desembolso-dialog.component';
import { NOMBRE_OPERACION_DESEMBOLSO, PrestamoPorDesembolsar } from '../../../model/desembolso/desembolso';
import { DesembolsoService, textoErrorDesembolso } from '../../../service/desembolso.service';
import { AprobacionDetalleComponent } from '../aprobacion-detalle.component';
import { ESTILOS_DESEMBOLSO, norm } from '../desembolso-util';

/**
 * Aprobados con pagaré firmado y sin orden: el operador marca los que van juntos, y «Generar desembolso» arma el desembolso
 * (en preparación). Con un solo nivel activo, «Generar y autorizar» lo arma y lo autoriza de una vez.
 */
@Component({
  selector: 'app-por-desembolsar',
  standalone: true,
  imports: [
    CommonModule, FormsModule, MatButtonModule, MatCardModule, MatCheckboxModule, MatFormFieldModule, MatIconModule,
    MatInputModule, MatProgressSpinnerModule, MatSelectModule, MatTooltipModule, AprobacionDetalleComponent, RouterLink,
  ],
  template: `
    <div class="pg">
      <header class="titulo">
        <h2><mat-icon>payments</mat-icon> Por desembolsar</h2>
        <span class="espacio"></span>
        <button mat-button type="button" (click)="cargar()" [disabled]="cargando()"><mat-icon>refresh</mat-icon> Actualizar</button>
      </header>

      <mat-card>
        <mat-card-content class="filtros">
          <mat-form-field appearance="outline">
            <mat-label>Tipo de préstamo</mat-label>
            <mat-select [ngModel]="tipo()" (ngModelChange)="tipo.set($event)" name="fTipo">
              <mat-option [value]="null">Todos</mat-option>
              @for (t of tipos(); track t) { <mat-option [value]="t">{{ t }}</mat-option> }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Operación</mat-label>
            <mat-select [ngModel]="operacion()" (ngModelChange)="operacion.set($event)" name="fOp">
              <mat-option [value]="null">Todas</mat-option>
              <mat-option value="NUEVO">Nuevo</mat-option>
              <mat-option value="NOVACION">Novación</mat-option>
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Filial</mat-label>
            <mat-select [ngModel]="filial()" (ngModelChange)="filial.set($event)" name="fFil">
              <mat-option [value]="null">Todas</mat-option>
              @for (f of filiales(); track f) { <mat-option [value]="f">{{ f }}</mat-option> }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" class="buscar">
            <mat-label>Buscar (socio, cédula, operación…)</mat-label>
            <input matInput [ngModel]="texto()" (ngModelChange)="texto.set($event ?? '')" name="fTxt" autocomplete="off" />
          </mat-form-field>
          <span class="espacio"></span>
          <span class="nota">{{ filtradas().length }} de {{ filas().length }} préstamo(s)</span>
        </mat-card-content>
      </mat-card>

      @if (observados() > 0) {
        <p class="aviso" role="status"><mat-icon>report_problem</mat-icon>
          <span>{{ observados() }} préstamo(s) aprobados no se pueden desembolsar: <a routerLink="/menucreditos/desembolso-observados">ver Observados</a>.</span></p>
      }
      @if (error()) { <p class="error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></p> }
      @if (cargando()) { <div class="centro"><mat-spinner diameter="32"></mat-spinner></div> }

      @if (seleccionados().length) {
        <mat-card class="barra">
          <mat-card-content>
            <div class="total"><small>Seleccionados</small><b>{{ seleccionados().length }}</b></div>
            <div class="total"><small>Neto total</small><b>{{ totalSeleccionado() | number: '1.2-2' }}</b></div>
            <div class="subtotales">
              @for (s of subtotales(); track s.tipo) { <span class="chip nivel">{{ s.tipo }}: {{ s.cantidad }} · {{ s.neto | number: '1.2-2' }}</span> }
            </div>
            <span class="espacio"></span>
            <button mat-stroked-button type="button" [disabled]="procesando()" (click)="generar(false)"><mat-icon>playlist_add_check</mat-icon> Generar desembolso</button>
            <button mat-stroked-button type="button" [disabled]="procesando()" (click)="agregar()"><mat-icon>library_add</mat-icon> Agregar a desembolso en preparación</button>
            @if (unSoloNivel()) {
              <button mat-flat-button color="primary" type="button" [disabled]="procesando()" (click)="generar(true)"
                      matTooltip="Un solo nivel de autorización: lo arma y lo autoriza de una vez"><mat-icon>bolt</mat-icon> Generar y autorizar</button>
            }
            @if (procesando()) { <mat-spinner diameter="22"></mat-spinner> }
          </mat-card-content>
        </mat-card>
      }

      @if (!cargando() && !filas().length && !error()) {
        <mat-card><mat-card-content class="vacio"><mat-icon>task_alt</mat-icon><p>No hay préstamos por desembolsar.</p></mat-card-content></mat-card>
      }

      @if (filtradas().length) {
        <mat-card>
          <mat-card-content>
            <table class="tabla">
              <thead><tr>
                <th><mat-checkbox [checked]="todosMarcados()" [indeterminate]="algunosMarcados()" (change)="marcarTodos($event.checked)" aria-label="Marcar todos"></mat-checkbox></th>
                <th></th><th>Operación</th><th>Socio</th><th>Tipo</th><th>Filial</th><th>Aprobado</th><th class="num">Días</th>
                <th class="num">Monto</th><th class="num">A liquidar</th><th class="num">Otros desc.</th><th class="num">Neto</th>
              </tr></thead>
              <tbody>
                @for (p of filtradas(); track p.idPrestamo) {
                  <tr class="fila">
                    <td><mat-checkbox [checked]="sel().has(p.idPrestamo)" (change)="marcar(p.idPrestamo, $event.checked)" [aria-label]="'Marcar ' + p.numeroOperacion"></mat-checkbox></td>
                    <td><button mat-icon-button type="button" (click)="alternar(p.idPrestamo)" [attr.aria-expanded]="abierta() === p.idPrestamo" aria-label="Ver cómo se aprobó">
                      <mat-icon>{{ abierta() === p.idPrestamo ? 'expand_less' : 'expand_more' }}</mat-icon></button></td>
                    <td>{{ p.numeroOperacion }}<small class="nota"> · {{ operaciones[p.operacion] }}</small></td>
                    <td>{{ p.socio }}<small class="nota"> {{ p.cedula }}</small></td>
                    <td>{{ p.tipoPrestamo }}</td>
                    <td>{{ p.filial || '—' }}</td>
                    <td>{{ f(p.fechaAprobacion) }}</td>
                    <td class="num">{{ p.diasEsperando ?? '—' }}</td>
                    <td class="num">{{ p.monto | number: '1.2-2' }}</td>
                    <td class="num">{{ p.valorLiquidar | number: '1.2-2' }}</td>
                    <td class="num">{{ p.otrosDescuentos | number: '1.2-2' }}</td>
                    <td class="num"><b>{{ p.neto | number: '1.2-2' }}</b></td>
                  </tr>
                  @if (abierta() === p.idPrestamo) {
                    <tr><td></td><td colspan="11"><app-aprobacion-detalle [fila]="p"></app-aprobacion-detalle></td></tr>
                  }
                }
              </tbody>
            </table>
          </mat-card-content>
        </mat-card>
      }
    </div>
  `,
  styles: [ESTILOS_DESEMBOLSO + `
    .buscar { min-width: 260px; flex: 1 1 260px; max-width: 420px; }
    .barra mat-card-content { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; }
    .total small { display: block; color: #64748b; font-size: 0.7rem; text-transform: uppercase; }
    .total b { font-size: 1.15rem; }
    .subtotales { display: flex; gap: 6px; flex-wrap: wrap; }
    .aviso { display: flex; gap: 8px; align-items: center; color: #92400e; background: #fef3c7; padding: 8px 12px; border-radius: 8px; margin: 0; }
  `],
})
export class PorDesembolsarComponent implements OnInit {
  private servicio = inject(DesembolsoService);
  private funciones = inject(FuncionesDatosService);
  private dialog = inject(MatDialog);
  private snack = inject(MatSnackBar);
  private router = inject(Router);

  readonly operaciones = NOMBRE_OPERACION_DESEMBOLSO;
  cargando = signal(false);
  procesando = signal(false);
  error = signal('');
  filas = signal<PrestamoPorDesembolsar[]>([]);
  nivelesActivos = signal(0);
  /** Aprobados que no se pueden desembolsar (pestaña «Observados»); el aviso no bloquea nada si falla. */
  observados = signal(0);

  tipo = signal<string | null>(null);
  operacion = signal<string | null>(null);
  filial = signal<string | null>(null);
  texto = signal('');
  abierta = signal<number | null>(null);
  sel = signal<Set<number>>(new Set());

  tipos = computed(() => [...new Set(this.filas().map((p) => p.tipoPrestamo))].sort());
  filiales = computed(() => [...new Set(this.filas().map((p) => p.filial).filter((x): x is string => !!x))].sort());
  unSoloNivel = computed(() => this.nivelesActivos() === 1);

  filtradas = computed(() => {
    const t = this.tipo(), o = this.operacion(), fi = this.filial(), q = norm(this.texto());
    return this.filas().filter((p) =>
      (!t || p.tipoPrestamo === t) && (!o || p.operacion === o) && (!fi || p.filial === fi) &&
      (!q || norm([p.socio, p.cedula, p.numeroOperacion, p.tipoPrestamo, p.producto].join(' | ')).includes(q)));
  });
  seleccionados = computed(() => this.filas().filter((p) => this.sel().has(p.idPrestamo)));
  totalSeleccionado = computed(() => this.seleccionados().reduce((s, p) => s + (Number(p.neto) || 0), 0));
  subtotales = computed(() => {
    const m = new Map<string, { tipo: string; cantidad: number; neto: number }>();
    for (const p of this.seleccionados()) {
      const x = m.get(p.tipoPrestamo) ?? { tipo: p.tipoPrestamo, cantidad: 0, neto: 0 };
      x.cantidad++; x.neto += Number(p.neto) || 0;
      m.set(p.tipoPrestamo, x);
    }
    return [...m.values()].sort((a, b) => a.tipo.localeCompare(b.tipo));
  });
  todosMarcados = computed(() => this.filtradas().length > 0 && this.filtradas().every((p) => this.sel().has(p.idPrestamo)));
  algunosMarcados = computed(() => !this.todosMarcados() && this.filtradas().some((p) => this.sel().has(p.idPrestamo)));

  ngOnInit(): void {
    this.cargar();
    const idEmpresa = empresaSesionCodigo();
    if (idEmpresa != null) {
      this.servicio.observados(idEmpresa).subscribe({ next: (r) => this.observados.set((r ?? []).length), error: () => this.observados.set(0) });
      this.servicio.niveles(idEmpresa).subscribe({
        next: (n) => this.nivelesActivos.set((n ?? []).filter((x) => x.estado === 1).length),
        error: () => this.nivelesActivos.set(0),
      });
    }
  }

  cargar(): void {
    const idEmpresa = empresaSesionCodigo();
    if (idEmpresa == null) { this.error.set('No hay una empresa en la sesión.'); return; }
    this.cargando.set(true);
    this.error.set('');
    this.servicio.porDesembolsar(idEmpresa).subscribe({
      next: (r) => {
        this.filas.set(r ?? []);
        const vivos = new Set((r ?? []).map((p) => p.idPrestamo));
        this.sel.set(new Set([...this.sel()].filter((id) => vivos.has(id))));
        this.cargando.set(false);
      },
      error: (e) => { this.error.set(textoErrorDesembolso(e)); this.cargando.set(false); },
    });
  }

  f(v: unknown): string { return this.funciones.formatoFecha(v, 2) || '—'; }
  alternar(id: number): void { this.abierta.set(this.abierta() === id ? null : id); }

  marcar(id: number, on: boolean): void {
    const s = new Set(this.sel());
    on ? s.add(id) : s.delete(id);
    this.sel.set(s);
  }

  marcarTodos(on: boolean): void {
    const s = new Set(this.sel());
    for (const p of this.filtradas()) on ? s.add(p.idPrestamo) : s.delete(p.idPrestamo);
    this.sel.set(s);
  }

  agregar(): void {
    const idEmpresa = empresaSesionCodigo();
    const elegidos = this.seleccionados();
    if (idEmpresa == null || !elegidos.length) return;
    const resumen = `${elegidos.length} préstamo(s) por un neto de ${this.totalSeleccionado().toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`;
    this.dialog.open(ElegirDesembolsoDialogComponent, { width: '520px', data: { idEmpresa, resumen } })
      .afterClosed().subscribe((c) => {
        if (!c) return;
        this.procesando.set(true);
        this.error.set('');
        this.servicio.agregarPrestamos(c.idDesembolso, elegidos.map((p) => p.idPrestamo), usuarioSesion()).subscribe({
          next: (d) => {
            this.procesando.set(false);
            this.snack.open(`Préstamos agregados a ${d.desembolso.numero}.`, 'Cerrar', { duration: 5000 });
            this.router.navigate(['/menucreditos/desembolsos'], { queryParams: { id: d.desembolso.idDesembolso } });
          },
          error: (e) => { this.procesando.set(false); this.error.set(textoErrorDesembolso(e)); this.cargar(); },
        });
      });
  }

  generar(autorizar: boolean): void {
    const idEmpresa = empresaSesionCodigo();
    const elegidos = this.seleccionados();
    if (idEmpresa == null || !elegidos.length) return;
    const resumen = `${elegidos.length} préstamo(s) por un neto de ${this.totalSeleccionado().toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`;
    this.dialog.open(DesembolsoDatosDialogComponent, {
      width: '460px',
      data: {
        titulo: autorizar ? 'Generar y autorizar desembolso' : 'Generar desembolso',
        modo: autorizar ? 'generarYAutorizar' : 'armar',
        resumen,
        textoConfirmar: autorizar ? 'Generar y autorizar' : 'Generar',
      },
    }).afterClosed().subscribe((r: DesembolsoDatosResultado | null) => {
      if (!r) return;
      const base = { idEmpresa, fechaProgramada: r.fechaProgramada, observacion: r.observacion, idsPrestamo: elegidos.map((p) => p.idPrestamo) };
      this.procesando.set(true);
      const llamada = autorizar
        ? this.servicio.generarYAutorizar({ ...base, observacionAutorizacion: r.observacion, fechaContable: r.fechaContable }, usuarioSesion())
        : this.servicio.armar(base, usuarioSesion());
      llamada.subscribe({
        next: (d) => {
          this.procesando.set(false);
          this.snack.open(`Desembolso ${d.desembolso.numero} ${autorizar ? 'generado y autorizado' : 'generado'}.`, 'Cerrar', { duration: 5000 });
          this.router.navigate(['/menucreditos/desembolsos'], { queryParams: { id: d.desembolso.idDesembolso } });
        },
        error: (e) => {
          this.procesando.set(false);
          this.error.set(textoErrorDesembolso(e));
          this.cargar();
        },
      });
    });
  }
}
