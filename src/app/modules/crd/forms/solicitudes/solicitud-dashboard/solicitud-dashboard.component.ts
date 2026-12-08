import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router } from '@angular/router';

import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { Producto } from '../../../model/producto';
import { CLASE_ESTADO_SOLICITUD, ResumenSolicitudes } from '../../../model/solicitud/solicitud-prestamo';
import { ParticipeService } from '../../../service/participe.service';
import { ProductoService } from '../../../service/producto.service';
import { ErrorSolicitud, SolicitudPrestamoService, textoErrorSolicitud } from '../../../service/solicitud-prestamo.service';
import { opcionesParticipe } from '../participe-buscador/participe-buscador.component';
import { ingresadaPor } from '../ingresada-por';

const NOMBRE_OPERACION: Record<string, string> = { NUEVO: 'Nuevo', NOVACION: 'Novación', REESTRUCTURACION: 'Reestructuración' };
const NOMBRE_CANAL: Record<string, string> = { CREDITO: 'Crédito (ventanilla)', APP: 'App' };

/**
 * Dashboard de solicitudes (`GET /slpr/resumen`): conteos y monto por estado, por operación y por canal, monto solicitado contra
 * aprobado, días promedio por estado y por nivel, y las pendientes más viejas. El período se mide por la fecha de registro; las
 * «pendientes más viejas» NO respetan el período ni los filtros (son las más antiguas que hoy están en aprobación).
 */
@Component({
  selector: 'app-solicitud-dashboard',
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
    MatProgressSpinnerModule,
  ],
  template: `
    <div class="sd">
      <header class="titulo">
        <h2><mat-icon>monitoring</mat-icon> Dashboard de solicitudes</h2>
        <span class="espacio"></span>
        <button mat-button type="button" (click)="irConsulta()"><mat-icon>list</mat-icon> Consulta</button>
      </header>

      @if (moduloApagado()) {
        <mat-card class="aviso-modulo"><mat-card-content>
          <mat-icon>info</mat-icon>
          <div><b>El módulo de solicitudes todavía no está habilitado.</b><p>Los préstamos se siguen viendo en <i>Préstamos &gt; Dash</i>.</p></div>
        </mat-card-content></mat-card>
      } @else {
        <mat-card>
          <mat-card-content class="filtros">
            <mat-form-field appearance="outline"><mat-label>Desde</mat-label><input matInput type="date" [ngModel]="desde()" (ngModelChange)="desde.set($event)" name="dDesde" /></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Hasta</mat-label><input matInput type="date" [ngModel]="hasta()" (ngModelChange)="hasta.set($event)" name="dHasta" /></mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Producto</mat-label>
              <input matInput [ngModel]="productoTexto()" (ngModelChange)="alEscribirProducto($event)" [matAutocomplete]="autoProd" placeholder="Nombre o código" autocomplete="off" name="dProducto" />
              <mat-autocomplete #autoProd="matAutocomplete" (optionSelected)="elegirProducto($event.option.value)">
                @for (p of productosFiltrados(); track p.codigo) { <mat-option [value]="p">{{ p.nombre }}{{ p.codigoPetro ? ' · ' + p.codigoPetro : '' }}</mat-option> }
              </mat-autocomplete>
            </mat-form-field>
            <button mat-flat-button color="primary" type="button" [disabled]="cargando()" (click)="cargar()"><mat-icon>refresh</mat-icon> Actualizar</button>
          </mat-card-content>
        </mat-card>

        @if (error()) { <p class="error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></p> }
        @if (cargando()) { <div class="centro"><mat-spinner diameter="32"></mat-spinner></div> }

        @if (resumen(); as r) {
          <p class="periodo">Período: {{ formatFecha(r.desde) }} al {{ formatFecha(r.hasta) }} · {{ r.total }} solicitud(es)</p>

          <div class="estados">
            @for (e of r.porEstado; track e.estado) {
              <div class="kpi" [ngClass]="claseEstado[e.estado]">
                <small>{{ nombreCorto(e.nombre) }}</small>
                <b>{{ e.cantidad }}</b>
                <span>{{ e.monto | number: '1.2-2' }}</span>
              </div>
            }
          </div>

          <div class="dos">
            <mat-card>
              <mat-card-header><mat-card-title>Monto solicitado contra aprobado</mat-card-title></mat-card-header>
              <mat-card-content>
                <div class="comparar">
                  <div class="fila"><span>Solicitado</span><b>{{ r.montoSolicitado | number: '1.2-2' }}</b></div>
                  <div class="barra"><i class="solicitado" style="width: 100%"></i></div>
                  <div class="fila"><span>Aprobado</span><b>{{ r.montoAprobado | number: '1.2-2' }}</b></div>
                  <div class="barra"><i class="aprobado" [style.width.%]="pctAprobado()"></i></div>
                  <p class="nota">Aprobado es el {{ pctAprobado() | number: '1.0-1' }} % de lo solicitado.</p>
                </div>
              </mat-card-content>
            </mat-card>

            <mat-card>
              <mat-card-header><mat-card-title>Por operación y canal</mat-card-title></mat-card-header>
              <mat-card-content>
                @for (o of operaciones(); track o.clave) {
                  <div class="fila"><span>{{ o.texto }}</span><b>{{ o.cantidad }}</b></div>
                  <div class="barra"><i class="op" [style.width.%]="o.pct"></i></div>
                }
                @if (!operaciones().length) { <p class="nota">Sin solicitudes en el período.</p> }
                <hr />
                @for (c of canales(); track c.clave) {
                  <div class="fila"><span>{{ c.texto }}</span><b>{{ c.cantidad }}</b></div>
                  <div class="barra"><i class="canal" [style.width.%]="c.pct"></i></div>
                }
              </mat-card-content>
            </mat-card>
          </div>

          <div class="dos">
            <mat-card>
              <mat-card-header><mat-card-title>Días promedio por estado</mat-card-title></mat-card-header>
              <mat-card-content>
                @for (t of r.tiempoPorEstado ?? []; track t.clave) {
                  <div class="fila"><span>{{ t.clave }}</span><b>{{ t.diasPromedio | number: '1.1-1' }} d <small>({{ t.muestras }})</small></b></div>
                  <div class="barra"><i class="tiempo" [style.width.%]="pctTiempo(t.diasPromedio, r.tiempoPorEstado)"></i></div>
                } @empty { <p class="nota">Sin datos todavía.</p> }
              </mat-card-content>
            </mat-card>
            <mat-card>
              <mat-card-header><mat-card-title>Días promedio por nivel</mat-card-title></mat-card-header>
              <mat-card-content>
                @for (t of r.tiempoPorNivel ?? []; track t.clave) {
                  <div class="fila"><span>{{ t.clave }}</span><b>{{ t.diasPromedio | number: '1.1-1' }} d <small>({{ t.muestras }})</small></b></div>
                  <div class="barra"><i class="tiempo" [style.width.%]="pctTiempo(t.diasPromedio, r.tiempoPorNivel)"></i></div>
                } @empty { <p class="nota">Sin datos todavía.</p> }
              </mat-card-content>
            </mat-card>
          </div>

          <mat-card>
            <mat-card-header><mat-card-title>Las pendientes más viejas</mat-card-title></mat-card-header>
            <mat-card-content>
              <p class="nota">Las diez más antiguas de las que hoy están en aprobación; no dependen del período ni de los filtros.</p>
              @if ((r.pendientesMasViejas ?? []).length) {
                <table>
                  <thead><tr><th>Solicitud</th><th>Partícipe</th><th class="n">Monto</th><th>Enviada</th><th class="n">Días</th><th>Ingresada por</th><th></th></tr></thead>
                  <tbody>
                    @for (p of r.pendientesMasViejas; track p.idSolicitud) {
                      <tr [class.vieja]="p.dias >= 15">
                        <td><b>{{ p.idSolicitud }}</b></td><td>{{ nombreParticipe(p.idEntidad) }}</td>
                        <td class="n">{{ p.monto | number: '1.2-2' }}</td><td>{{ formatFecha(p.fechaEnvio) }}</td><td class="n">{{ p.dias }}</td><td>{{ ingresadaPor(p) }}</td>
                        <td><button mat-icon-button type="button" (click)="abrir(p.idSolicitud)" aria-label="Abrir"><mat-icon>open_in_new</mat-icon></button></td>
                      </tr>
                    }
                  </tbody>
                </table>
              } @else { <p class="nota">No hay solicitudes en aprobación.</p> }
            </mat-card-content>
          </mat-card>
        }
      }
    </div>
  `,
  styles: [
    `
      .sd { max-width: 1200px; margin: 0 auto; padding: 16px; display: grid; gap: 14px; }
      .titulo { display: flex; align-items: center; gap: 10px; }
      .titulo h2 { margin: 0; display: flex; align-items: center; gap: 8px; font-size: 1.3rem; }
      .espacio { flex: 1; }
      .filtros { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 0 14px; align-items: center; }
      .centro { display: flex; justify-content: center; padding: 2rem; }
      .error { display: flex; gap: 8px; align-items: center; color: #b71c1c; background: #fee2e2; padding: 8px 12px; border-radius: 8px; margin: 0; }
      .aviso-modulo mat-card-content { display: flex; gap: 12px; }
      .periodo { color: #64748b; margin: 0; }
      .estados { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }
      .kpi { border-radius: 14px; padding: 12px 16px; display: grid; gap: 2px; }
      .kpi small { text-transform: uppercase; letter-spacing: 0.05em; font-size: 0.72rem; opacity: 0.85; }
      .kpi b { font-size: 2rem; line-height: 1.1; }
      .kpi span { font-variant-numeric: tabular-nums; font-size: 0.85rem; }
      .est-ingresada { background: #dbeafe; color: #1d4ed8; }
      .est-aprobacion { background: #fef3c7; color: #b45309; }
      .est-devuelta { background: #ffedd5; color: #c2410c; }
      .est-aprobada { background: #dcfce7; color: #166534; }
      .est-rechazada { background: #fee2e2; color: #b91c1c; }
      .est-desistida { background: #e2e8f0; color: #475569; }
      .dos { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 14px; }
      .fila { display: flex; justify-content: space-between; margin-top: 8px; font-size: 0.9rem; }
      .barra { height: 10px; background: #eef2f6; border-radius: 999px; overflow: hidden; }
      .barra i { display: block; height: 100%; border-radius: 999px; }
      .solicitado { background: #93c5fd; } .aprobado { background: #22c55e; } .op { background: #7c3aed; } .canal { background: #0ea5e9; } .tiempo { background: #f59e0b; }
      .nota { color: #64748b; font-size: 0.85rem; margin: 8px 0 0; }
      hr { border: 0; border-top: 1px solid #e2e8f0; margin: 14px 0 4px; }
      table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
      th, td { padding: 6px 10px; text-align: left; border-bottom: 1px solid #eef2f6; white-space: nowrap; }
      th { background: #f1f5f9; }
      .n { text-align: right; font-variant-numeric: tabular-nums; }
      tr.vieja td { color: #b91c1c; }
    `,
  ],
})
export class SolicitudDashboardComponent implements OnInit {
  readonly ingresadaPor = ingresadaPor;
  private servicio = inject(SolicitudPrestamoService);
  private productoService = inject(ProductoService);
  private participeService = inject(ParticipeService);
  private funcionesDatos = inject(FuncionesDatosService);
  private router = inject(Router);

  readonly claseEstado = CLASE_ESTADO_SOLICITUD;

  desde = signal('');
  hasta = signal('');
  productoTexto = signal('');
  producto = signal<Producto | null>(null);
  productos = signal<Producto[]>([]);
  private nombres = signal<Map<number, string>>(new Map());

  cargando = signal(false);
  error = signal('');
  moduloApagado = signal(false);
  resumen = signal<ResumenSolicitudes | null>(null);

  productosFiltrados = computed(() => {
    const q = this.productoTexto().trim().toLowerCase();
    const lista = this.productos();
    if (!q || this.producto()?.nombre?.toLowerCase() === q) return lista.slice(0, 40);
    return lista
      .filter((p) => (p.nombre ?? '').toLowerCase().includes(q) || String(p.codigoPetro ?? '').toLowerCase().includes(q) || String(p.codigoSBS ?? '').toLowerCase().includes(q))
      .slice(0, 40);
  });

  pctAprobado = computed(() => {
    const r = this.resumen();
    return r && r.montoSolicitado > 0 ? Math.min(100, (r.montoAprobado / r.montoSolicitado) * 100) : 0;
  });

  operaciones = computed(() => this.proporciones(this.resumen()?.porOperacion, NOMBRE_OPERACION));
  canales = computed(() => this.proporciones(this.resumen()?.porCanal, NOMBRE_CANAL));

  private proporciones(mapa: Record<string, number> | null | undefined, nombres: Record<string, string>) {
    const entradas = Object.entries(mapa ?? {});
    const total = entradas.reduce((s, [, v]) => s + v, 0);
    return entradas.map(([clave, cantidad]) => ({ clave, texto: nombres[clave] ?? clave, cantidad, pct: total ? (cantidad / total) * 100 : 0 }));
  }

  ngOnInit(): void {
    this.productoService.getAll().subscribe({ next: (l) => this.productos.set(l ?? []), error: () => undefined });
    opcionesParticipe(this.participeService).subscribe({
      next: (l) => this.nombres.set(new Map(l.map((o) => [o.idEntidad, o.nombre]))),
      error: () => undefined,
    });
    this.cargar();
  }

  alEscribirProducto(texto: string): void {
    this.productoTexto.set(texto);
    if (this.producto() && this.producto()!.nombre !== texto) this.producto.set(null);
  }

  elegirProducto(p: Producto): void {
    this.producto.set(p);
    this.productoTexto.set(p.nombre);
  }

  cargar(): void {
    if (this.desde() && this.hasta() && this.desde() > this.hasta()) {
      this.error.set('La fecha «desde» no puede ser posterior a «hasta».');
      return;
    }
    this.cargando.set(true);
    this.error.set('');
    this.servicio.resumen({ desde: this.desde(), hasta: this.hasta(), idProducto: this.producto()?.codigo ?? null }).subscribe({
      next: (r) => {
        this.resumen.set(r);
        this.cargando.set(false);
      },
      error: (e) => {
        if (e instanceof ErrorSolicitud && e.moduloApagado) this.moduloApagado.set(true);
        else this.error.set(textoErrorSolicitud(e));
        this.cargando.set(false);
      },
    });
  }

  /** «INGRESADA (1)» → «Ingresada». */
  nombreCorto(nombre: string): string {
    const base = nombre.replace(/\s*\(\d+\)\s*$/, '').replace(/_/g, ' ').toLowerCase();
    return base.charAt(0).toUpperCase() + base.slice(1);
  }

  pctTiempo(dias: number, lista: { diasPromedio: number }[] | null): number {
    const max = Math.max(...(lista ?? []).map((t) => t.diasPromedio), 0);
    return max > 0 ? (dias / max) * 100 : 0;
  }

  nombreParticipe(id: number): string {
    return this.nombres().get(id) ?? `Entidad ${id}`;
  }

  formatFecha(f: unknown): string {
    return this.funcionesDatos.formatoFecha(f, 2) || '—';
  }

  abrir(id: number): void {
    this.router.navigate(['/menucreditos/solicitud-edit', id]);
  }

  irConsulta(): void {
    this.router.navigate(['/menucreditos/solicitud-consulta']);
  }
}
