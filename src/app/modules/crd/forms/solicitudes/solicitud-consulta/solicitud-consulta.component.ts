import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { Router } from '@angular/router';

import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { Producto } from '../../../model/producto';
import {
  CLASE_ESTADO_SOLICITUD,
  CriterioSolicitud,
  NOMBRE_CANAL_SOLICITUD,
  NOMBRE_ESTADO_SOLICITUD,
  NOMBRE_OPERACION_SOLICITUD,
  SolicitudPrestamo,
} from '../../../model/solicitud/solicitud-prestamo';
import { ParticipeService } from '../../../service/participe.service';
import { ProductoService } from '../../../service/producto.service';
import { ErrorSolicitud, SolicitudPrestamoService, textoErrorSolicitud } from '../../../service/solicitud-prestamo.service';
import { OpcionParticipe, ParticipeBuscadorComponent, opcionesParticipe } from '../participe-buscador/participe-buscador.component';
import { normalizar } from '../texto-busqueda';
import { ingresadaPor } from '../ingresada-por';

/**
 * Consulta de solicitudes con filtros: estado, rango de fechas de registro, producto, operación, canal y partícipe. Arma los
 * criterios de `POST /slpr/selectByCriteria` (fechas con `tipoDato` 6 «yyyy-MM-dd HH:mm»; rango inclusivo del día con «menor que
 * el día siguiente»). El filtro por NIVEL PENDIENTE no existe en el servidor todavía (se calcula, no es una columna): llega con la
 * bandeja por niveles.
 */
@Component({
  selector: 'app-solicitud-consulta',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatPaginatorModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    ParticipeBuscadorComponent,
  ],
  template: `
    <div class="sc">
      <header class="titulo">
        <h2><mat-icon>manage_search</mat-icon> Consulta de solicitudes</h2>
        <span class="espacio"></span>
        <button mat-flat-button color="primary" type="button" (click)="nueva()"><mat-icon>note_add</mat-icon> Nueva solicitud</button>
      </header>

      @if (moduloApagado()) {
        <mat-card class="aviso-modulo"><mat-card-content>
          <mat-icon>info</mat-icon>
          <div><b>El módulo de solicitudes todavía no está habilitado.</b><p>Los préstamos se siguen consultando en <i>Préstamos &gt; Consulta</i>.</p></div>
        </mat-card-content></mat-card>
      } @else {
        <mat-card>
          <mat-card-content>
            <div class="filtros">
              <mat-form-field appearance="outline">
                <mat-label>N.° de solicitud</mat-label>
                <input matInput type="number" min="1" step="1" [ngModel]="numero()" (ngModelChange)="numero.set($event)" (keydown.enter)="buscar()" name="fNumero" autocomplete="off" />
                @if (porNumero()) { <mat-hint>Buscando solo por número</mat-hint> }
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Estado</mat-label>
                <mat-select [ngModel]="estado()" (ngModelChange)="estado.set($event)" name="fEstado">
                  <mat-option [value]="null">Todos</mat-option>
                  @for (e of estados; track e.valor) { <mat-option [value]="e.valor">{{ e.texto }}</mat-option> }
                </mat-select>
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Operación</mat-label>
                <mat-select [ngModel]="operacion()" (ngModelChange)="operacion.set($event)" name="fOperacion">
                  <mat-option [value]="null">Todas</mat-option>
                  @for (o of operaciones; track o.valor) { <mat-option [value]="o.valor">{{ o.texto }}</mat-option> }
                </mat-select>
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Canal</mat-label>
                <mat-select [ngModel]="canal()" (ngModelChange)="canal.set($event)" name="fCanal">
                  <mat-option [value]="null">Todos</mat-option>
                  @for (c of canales; track c.valor) { <mat-option [value]="c.valor">{{ c.texto }}</mat-option> }
                </mat-select>
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Registradas desde</mat-label>
                <input matInput type="date" [ngModel]="desde()" (ngModelChange)="desde.set($event)" name="fDesde" />
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Registradas hasta</mat-label>
                <input matInput type="date" [ngModel]="hasta()" (ngModelChange)="hasta.set($event)" name="fHasta" />
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Producto</mat-label>
                <input matInput [ngModel]="productoTexto()" (ngModelChange)="alEscribirProducto($event)" [matAutocomplete]="autoProd" placeholder="Nombre o código" autocomplete="off" name="fProducto" />
                <mat-autocomplete #autoProd="matAutocomplete" (optionSelected)="elegirProducto($event.option.value)">
                  @for (p of productosFiltrados(); track p.codigo) { <mat-option [value]="p">{{ p.nombre }}{{ p.codigoPetro ? ' · ' + p.codigoPetro : '' }}</mat-option> }
                </mat-autocomplete>
              </mat-form-field>
            </div>
            <app-participe-buscador etiqueta="Partícipe" (elegido)="participe.set($event)"></app-participe-buscador>
          </mat-card-content>
          <mat-card-actions align="end">
            <button mat-button type="button" (click)="limpiar()">Limpiar</button>
            <button mat-flat-button color="primary" type="button" [disabled]="buscando()" (click)="buscar()"><mat-icon>search</mat-icon> Buscar</button>
          </mat-card-actions>
        </mat-card>

        @if (error()) { <p class="error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></p> }
        @if (buscando()) { <div class="centro"><mat-spinner diameter="32"></mat-spinner></div> }

        @if (buscado() && !buscando()) {
          <mat-card>
            <mat-card-content>
              <p class="contador">{{ hayFiltro() ? filtrados().length + ' de ' + resultados().length : resultados().length }} solicitud(es)</p>
              @if (resultados().length) {
                <mat-form-field appearance="outline" class="filtrar">
                  <mat-label>Filtrar resultados (n.°, cédula, nombre, producto, monto)</mat-label>
                  <input matInput [ngModel]="texto()" (ngModelChange)="cambiarTexto($event)" name="fFiltrar" autocomplete="off" />
                  @if (texto()) { <button mat-icon-button matSuffix type="button" aria-label="Limpiar filtro" (click)="cambiarTexto('')"><mat-icon>close</mat-icon></button> }
                </mat-form-field>
              }
              @if (resultados().length && !filtrados().length) { <p class="contador">Ninguna solicitud coincide con el filtro.</p> }
              @if (filtrados().length) {
                <div class="tabla">
                  <table>
                    <thead>
                      <tr><th>N.º</th><th>Cédula</th><th>Partícipe</th><th>Producto</th><th>Operación</th><th class="n">Monto</th><th class="n">Plazo</th><th>Estado</th><th>Canal</th><th>Registro</th><th>Ingresada por</th><th></th></tr>
                    </thead>
                    <tbody>
                      @for (s of pagina(); track s.codigo) {
                        <tr (dblclick)="abrir(s)">
                          <td><b>{{ s.codigo }}</b></td>
                          <td>{{ cedulaParticipe(s.idEntidad) }}</td>
                          <td>{{ nombreParticipe(s.idEntidad) }}</td>
                          <td>{{ nombreProducto(s.idProducto) }}</td>
                          <td>{{ operaciones_[s.operacion ?? 1] }}</td>
                          <td class="n">{{ s.montoSolicitado | number: '1.2-2' }}</td>
                          <td class="n">{{ s.plazo }}</td>
                          <td><span class="chip" [ngClass]="claseEstado[s.estado ?? 1]">{{ estados_[s.estado ?? 1] }}</span></td>
                          <td>{{ canales_[s.canal ?? 1] }}</td>
                          <td>{{ formatFecha(s.fechaRegistro) }}</td>
                          <td>{{ ingresadaPor(s) }}</td>
                          <td><button mat-icon-button type="button" (click)="abrir(s)" aria-label="Abrir"><mat-icon>open_in_new</mat-icon></button></td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
                <mat-paginator [length]="filtrados().length" [pageSize]="tamano()" [pageSizeOptions]="[10, 25, 50, 100]" [pageIndex]="indice()" (page)="cambiarPagina($event)"></mat-paginator>
              }
            </mat-card-content>
          </mat-card>
        }
      }
    </div>
  `,
  styles: [
    `
      .sc { max-width: 1250px; margin: 0 auto; padding: 16px; display: grid; gap: 14px; }
      .titulo { display: flex; align-items: center; gap: 10px; }
      .titulo h2 { margin: 0; display: flex; align-items: center; gap: 8px; font-size: 1.3rem; }
      .espacio { flex: 1; }
      .filtros { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 0 14px; }
      .filtrar { width: 100%; max-width: 480px; }
      .centro { display: flex; justify-content: center; padding: 2rem; }
      .error { display: flex; gap: 8px; align-items: center; color: #b71c1c; background: #fee2e2; padding: 8px 12px; border-radius: 8px; margin: 0; }
      .aviso-modulo mat-card-content { display: flex; gap: 12px; }
      .contador { color: #64748b; margin: 0 0 8px; }
      .tabla { overflow: auto; }
      table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
      th, td { padding: 6px 10px; text-align: left; white-space: nowrap; border-bottom: 1px solid #eef2f6; }
      th { background: #f1f5f9; position: sticky; top: 0; }
      tbody tr:hover { background: #f8fafc; }
      .n { text-align: right; font-variant-numeric: tabular-nums; }
      .chip { display: inline-flex; padding: 2px 10px; border-radius: 999px; font-size: 0.78rem; font-weight: 600; }
      .est-ingresada { background: #dbeafe; color: #1d4ed8; }
      .est-aprobacion { background: #fef3c7; color: #b45309; }
      .est-devuelta { background: #ffedd5; color: #c2410c; }
      .est-aprobada { background: #dcfce7; color: #166534; }
      .est-rechazada { background: #fee2e2; color: #b91c1c; }
      .est-desistida { background: #e2e8f0; color: #475569; }
    `,
  ],
})
export class SolicitudConsultaComponent implements OnInit {
  readonly ingresadaPor = ingresadaPor;
  private servicio = inject(SolicitudPrestamoService);
  private productoService = inject(ProductoService);
  private participeService = inject(ParticipeService);
  private funcionesDatos = inject(FuncionesDatosService);
  private router = inject(Router);

  readonly estados = Object.entries(NOMBRE_ESTADO_SOLICITUD).map(([v, t]) => ({ valor: +v, texto: t }));
  readonly operaciones = Object.entries(NOMBRE_OPERACION_SOLICITUD).map(([v, t]) => ({ valor: +v, texto: t }));
  readonly canales = Object.entries(NOMBRE_CANAL_SOLICITUD).map(([v, t]) => ({ valor: +v, texto: t }));
  readonly estados_ = NOMBRE_ESTADO_SOLICITUD;
  readonly operaciones_ = NOMBRE_OPERACION_SOLICITUD;
  readonly canales_ = NOMBRE_CANAL_SOLICITUD;
  readonly claseEstado = CLASE_ESTADO_SOLICITUD;

  /** N.° de solicitud: si viene lleno, la búsqueda es solo por `codigo` y se ignoran los demás filtros. */
  numero = signal<number | null>(null);
  porNumero = computed(() => this.numeroValido() != null);
  texto = signal('');
  estado = signal<number | null>(null);
  operacion = signal<number | null>(null);
  canal = signal<number | null>(null);
  desde = signal('');
  hasta = signal('');
  participe = signal<OpcionParticipe | null>(null);
  productoTexto = signal('');
  producto = signal<Producto | null>(null);

  productos = signal<Producto[]>([]);
  private nombresParticipe = signal<Map<number, string>>(new Map());
  private identificaciones = signal<Map<number, string>>(new Map());

  buscando = signal(false);
  buscado = signal(false);
  moduloApagado = signal(false);
  error = signal('');
  resultados = signal<SolicitudPrestamo[]>([]);
  indice = signal(0);
  tamano = signal(25);

  hayFiltro = computed(() => !!normalizar(this.texto()));
  /** Filtro en el cliente (sin tildes ni mayúsculas) por n.° de solicitud, cédula, partícipe, producto y monto. */
  filtrados = computed(() => {
    const q = normalizar(this.texto());
    const todas = this.resultados();
    if (!q) return todas;
    return todas.filter((s) => {
      const m = Number(s.montoSolicitado ?? 0);
      const montos = [String(s.montoSolicitado ?? ''), m.toFixed(2), m.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')];
      const pajar = normalizar(
        [String(s.codigo ?? ''), this.cedulaParticipe(s.idEntidad), this.nombreParticipe(s.idEntidad), this.nombreProducto(s.idProducto), ...montos].join(' | '),
      );
      return pajar.includes(q);
    });
  });

  pagina = computed(() => this.filtrados().slice(this.indice() * this.tamano(), (this.indice() + 1) * this.tamano()));

  cambiarTexto(v: string): void {
    this.texto.set(v ?? '');
    this.indice.set(0);
  }

  /** Entero positivo, o null si el campo está vacío o no es un número válido. */
  private numeroValido(): number | null {
    const n = this.numero();
    return n != null && Number.isInteger(Number(n)) && Number(n) > 0 ? Number(n) : null;
  }

  productosFiltrados = computed(() => {
    const q = this.productoTexto().trim().toLowerCase();
    const lista = this.productos();
    if (!q || this.producto()?.nombre?.toLowerCase() === q) return lista.slice(0, 40);
    return lista
      .filter((p) => (p.nombre ?? '').toLowerCase().includes(q) || String(p.codigoPetro ?? '').toLowerCase().includes(q) || String(p.codigoSBS ?? '').toLowerCase().includes(q))
      .slice(0, 40);
  });

  ngOnInit(): void {
    this.productoService.getAll().subscribe({ next: (l) => this.productos.set(l ?? []), error: () => undefined });
    opcionesParticipe(this.participeService).subscribe({
      next: (l) => {
        this.nombresParticipe.set(new Map(l.map((o) => [o.idEntidad, o.nombre])));
        this.identificaciones.set(new Map(l.map((o) => [o.idEntidad, o.identificacion])));
      },
      error: () => undefined,
    });
  }

  alEscribirProducto(texto: string): void {
    this.productoTexto.set(texto);
    if (this.producto() && this.producto()!.nombre !== texto) this.producto.set(null);
  }

  elegirProducto(p: Producto): void {
    this.producto.set(p);
    this.productoTexto.set(p.nombre);
  }

  limpiar(): void {
    this.numero.set(null);
    this.texto.set('');
    this.estado.set(null);
    this.operacion.set(null);
    this.canal.set(null);
    this.desde.set('');
    this.hasta.set('');
    this.producto.set(null);
    this.productoTexto.set('');
    this.participe.set(null);
  }

  /** Criterios para `selectByCriteria`. Las fechas son LocalDateTime: `tipoDato` 6 y «yyyy-MM-dd HH:mm». */
  private criterios(): CriterioSolicitud[] {
    const c: CriterioSolicitud[] = [];
    const igual = (campo: string, valor: number) => c.push({ tipoDato: 2, campo, valor: String(valor), tipoComparacion: 1 });
    // Por número: solo `codigo = N`; los demás filtros (incluido el rango de fechas) se ignoran.
    const n = this.numeroValido();
    if (n != null) {
      igual('codigo', n);
      c.push({ campo: 'codigo', campoOrderBy: 2, tipoOrden: 2 });
      return c;
    }
    if (this.estado() != null) igual('estado', this.estado()!);
    if (this.operacion() != null) igual('operacion', this.operacion()!);
    if (this.canal() != null) igual('canal', this.canal()!);
    if (this.producto()) igual('idProducto', this.producto()!.codigo);
    if (this.participe()) igual('idEntidad', this.participe()!.idEntidad);
    if (this.desde()) c.push({ tipoDato: 6, campo: 'fechaRegistro', valor: `${this.desde()} 00:00`, tipoComparacion: 4, numeroCampoRepetido: 1 });
    if (this.hasta()) c.push({ tipoDato: 6, campo: 'fechaRegistro', valor: `${this.diaSiguiente(this.hasta())} 00:00`, tipoComparacion: 5, numeroCampoRepetido: 2 });
    c.push({ campo: 'codigo', campoOrderBy: 2, tipoOrden: 2 });
    return c;
  }

  /** `yyyy-MM-dd` + 1 día, en hora local. */
  private diaSiguiente(iso: string): string {
    const [a, m, d] = iso.split('-').map(Number);
    const f = new Date(a, m - 1, d + 1);
    const dos = (n: number) => String(n).padStart(2, '0');
    return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`;
  }

  buscar(): void {
    if (this.numero() != null && this.numeroValido() == null) {
      this.error.set('El número de solicitud debe ser un entero mayor a cero.');
      return;
    }
    if (!this.porNumero() && this.desde() && this.hasta() && this.desde() > this.hasta()) {
      this.error.set('La fecha «desde» no puede ser posterior a «hasta».');
      return;
    }
    this.buscando.set(true);
    this.error.set('');
    this.servicio.selectByCriteria(this.criterios()).subscribe({
      next: (l) => {
        this.resultados.set(l ?? []);
        this.texto.set('');
        this.indice.set(0);
        this.buscado.set(true);
        this.buscando.set(false);
      },
      error: (e) => {
        if (e instanceof ErrorSolicitud && e.moduloApagado) this.moduloApagado.set(true);
        else this.error.set(textoErrorSolicitud(e));
        this.buscando.set(false);
      },
    });
  }

  cambiarPagina(e: PageEvent): void {
    this.indice.set(e.pageIndex);
    this.tamano.set(e.pageSize);
  }

  nombreParticipe(id: number): string {
    return this.nombresParticipe().get(id) ?? `Entidad ${id}`;
  }

  cedulaParticipe(id: number): string {
    return this.identificaciones().get(id) ?? '';
  }

  nombreProducto(id: number): string {
    return this.productos().find((p) => p.codigo === id)?.nombre ?? `Producto ${id}`;
  }

  formatFecha(f: unknown): string {
    return this.funcionesDatos.formatoFecha(f, 2) || '—';
  }

  abrir(s: SolicitudPrestamo): void {
    this.router.navigate(['/menucreditos/solicitud-edit', s.codigo]);
  }

  nueva(): void {
    this.router.navigate(['/menucreditos/solicitud-edit']);
  }
}
