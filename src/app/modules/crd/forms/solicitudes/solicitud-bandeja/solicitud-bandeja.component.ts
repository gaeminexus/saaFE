import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';

import { empresaSesionCodigo } from '../../../../../shared/services/empresa-sesion';
import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { idUsuarioSesion, usuarioSesion } from '../../../../../shared/services/usuario-sesion';
import {
  DecisionSolicitudDialogComponent,
  DecisionSolicitudResultado,
  ModoDecisionSolicitud,
} from '../../../dialog/solicitudes/decision-solicitud-dialog.component';
import {
  AccionSolicitud,
  CLASE_ESTADO_SOLICITUD,
  EstadoAprobacionSolicitud,
  NOMBRE_ESTADO_SOLICITUD,
  NOMBRE_OPERACION_SOLICITUD,
  SolicitudPrestamo,
} from '../../../model/solicitud/solicitud-prestamo';
import { ParticipeService } from '../../../service/participe.service';
import { ProductoService } from '../../../service/producto.service';
import { ErrorSolicitud, SolicitudPrestamoService, textoErrorSolicitud } from '../../../service/solicitud-prestamo.service';
import { opcionesParticipe } from '../participe-buscador/participe-buscador.component';
import { normalizar } from '../texto-busqueda';
import { SolicitudDocumentosComponent } from '../solicitud-documentos/solicitud-documentos.component';
import { SolicitudSesionesComiteComponent } from '../solicitud-sesiones-comite/solicitud-sesiones-comite.component';
import { ingresadaPor } from '../ingresada-por';

const CLAVE_BUSQUEDA = 'saa.bandejaSolicitudes.busqueda';

function leerBusqueda(): string {
  try {
    return localStorage.getItem(CLAVE_BUSQUEDA) ?? '';
  } catch {
    return '';
  }
}

function guardarBusqueda(v: string): void {
  try {
    localStorage.setItem(CLAVE_BUSQUEDA, v);
  } catch {
    /* sin almacenamiento: el texto no se recuerda */
  }
}

/**
 * Bandeja de aprobación por nivel: las solicitudes EN_APROBACION (y, si se quiere, DEVUELTAS) con el nivel que falta decidir.
 * Aprobar, rechazar y devolver piden número y fecha de acta; la excepción de capacidad solo la registra un usuario del nivel
 * Comité (marca NVAPCMTE): el servidor lo valida y su mensaje se muestra tal cual.
 */
@Component({
  selector: 'app-solicitud-bandeja',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatCardModule,
    MatCheckboxModule,
    MatExpansionModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    SolicitudDocumentosComponent,
    SolicitudSesionesComiteComponent,
  ],
  template: `
    <div class="sb">
      <header class="titulo">
        <h2><mat-icon>fact_check</mat-icon> Bandeja de aprobación</h2>
        <span class="espacio"></span>
        <button mat-button type="button" (click)="cargar()" [disabled]="cargando()"><mat-icon>refresh</mat-icon> Actualizar</button>
      </header>

      @if (moduloApagado()) {
        <mat-card class="aviso-modulo"><mat-card-content>
          <mat-icon>info</mat-icon>
          <div><b>El módulo de solicitudes todavía no está habilitado.</b><p>La aprobación de préstamos sigue por <i>Préstamos &gt; Ingreso</i>, como hasta ahora.</p></div>
        </mat-card-content></mat-card>
      } @else {
        <mat-card>
          <mat-card-content class="filtros">
            <mat-checkbox [ngModel]="conDevueltas()" (ngModelChange)="conDevueltas.set($event); cargar()" name="bDev">Incluir devueltas</mat-checkbox>
            <mat-form-field appearance="outline">
              <mat-label>Nivel pendiente</mat-label>
              <mat-select [ngModel]="nivel()" (ngModelChange)="nivel.set($event); cargar()" name="bNivel">
                <mat-option [value]="null">Todos</mat-option>
                @for (n of nivelesConocidos(); track n.orden) { <mat-option [value]="n.orden">Nivel {{ n.orden }} · {{ n.nombre }}</mat-option> }
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline" class="buscar">
              <mat-label>Buscar (solicitud, cédula, nombre…)</mat-label>
              <input matInput [ngModel]="texto()" (ngModelChange)="cambiarTexto($event)" name="bBuscar" autocomplete="off" />
              @if (texto()) { <button mat-icon-button matSuffix type="button" aria-label="Limpiar búsqueda" (click)="cambiarTexto('')"><mat-icon>close</mat-icon></button> }
            </mat-form-field>
            <span class="total">{{ hayFiltro() ? filasFiltradas().length + ' de ' + filas().length : filas().length }} pendiente(s)</span>
          </mat-card-content>
        </mat-card>

        @if (error()) { <p class="error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></p> }
        @if (cargando()) { <div class="centro"><mat-spinner diameter="32"></mat-spinner></div> }

        @if (!cargando() && !filas().length && !error()) {
          <mat-card><mat-card-content class="vacio"><mat-icon>task_alt</mat-icon><p>No hay solicitudes pendientes de aprobación.</p></mat-card-content></mat-card>
        }

        @if (filas().length) {
          <div class="split">
            <mat-card class="lista">
              <mat-card-content>
                @for (s of filasFiltradas(); track s.codigo) {
                  <button type="button" class="item" [class.activa]="seleccionada()?.codigo === s.codigo" (click)="seleccionar(s)">
                    <span class="n">{{ s.codigo }}</span>
                    <span class="desc">{{ nombreParticipe(s.idEntidad) }}<small>{{ operaciones[s.operacion ?? 1] }} · {{ nombreProducto(s.idProducto) }}</small></span>
                    <span class="monto">{{ s.montoSolicitado | number: '1.2-2' }}</span>
                    <span class="meta">
                      <span class="chip" [ngClass]="claseEstado[s.estado ?? 1]">{{ estados[s.estado ?? 1] }}</span>
                      @if (s.nombreNivelPendiente) { <span class="chip nivel">{{ s.nombreNivelPendiente }}</span> }
                      <small>{{ dias(s) }} d</small>
                    </span>
                  </button>
                } @empty {
                  <p class="nota">Ninguna solicitud coincide con la búsqueda.</p>
                }
              </mat-card-content>
            </mat-card>

            <mat-card class="detalle">
              <mat-card-content>
                @if (!seleccionada()) {
                  <p class="vacio-detalle">Elija una solicitud de la lista para ver su estado de aprobación y decidir.</p>
                } @else {
                  @let s = seleccionada()!;
                  <div class="cab-detalle">
                    <h3>Solicitud {{ s.codigo }}</h3>
                    <span class="chip" [ngClass]="claseEstado[s.estado ?? 1]">{{ estados[s.estado ?? 1] }}</span>
                    <button mat-button type="button" (click)="abrir(s)"><mat-icon>open_in_new</mat-icon> Abrir</button>
                  </div>
                  <div class="datos">
                    <div><small>Partícipe</small><b>{{ nombreParticipe(s.idEntidad) }}</b></div>
                    <div><small>Operación</small><b>{{ operaciones[s.operacion ?? 1] }}</b></div>
                    <div><small>Producto</small><b>{{ nombreProducto(s.idProducto) }}</b></div>
                    <div><small>Monto</small><b>{{ s.montoSolicitado | number: '1.2-2' }}</b></div>
                    <div><small>Plazo</small><b>{{ s.plazo }} meses</b></div>
                    <div><small>Cuota</small><b>{{ s.valorCuota != null ? (s.valorCuota | number: '1.2-2') : '—' }}</b></div>
                    <div><small>Enviada</small><b>{{ formatFecha(s.fechaEnvio) }}</b></div>
                    <div><small>Ingresada por</small><b>{{ ingresadaPor(s) }}</b></div>
                    <div><small>Excepción de capacidad</small><b>{{ s.excepcionUsuario ? 'Sí (' + s.excepcionUsuario + ')' : 'No' }}</b></div>
                  </div>
                  @if (s.excepcionMotivo) { <p class="nota">Motivo de la excepción: {{ s.excepcionMotivo }}</p> }

                  <!-- En qué sesión de comité está la solicitud (GET /sscm/porSolicitud); sin sesión, no pinta nada -->
                  <app-solicitud-sesiones-comite [idSolicitud]="s.codigo ?? null"></app-solicitud-sesiones-comite>

                  <h4>Niveles de aprobación</h4>
                  @if (cargandoEstado()) { <mat-spinner diameter="22"></mat-spinner> }
                  @else if (estadoAprobacion(); as ea) {
                    @if (ea.sinNiveles) { <p class="nota">{{ ea.mensaje }}</p> }
                    @else if (ea.mensaje) { <p class="error">{{ ea.mensaje }}</p> }
                    <ol class="niveles">
                      @for (n of ea.niveles ?? []; track n.idNivel) {
                        <li [class.hecho]="n.decision === 1" [class.negado]="n.decision === 2" [class.actual]="n.orden === ea.nivelPendiente">
                          <b>Nivel {{ n.orden }} · {{ n.nombre }}@if (n.esComite) { <span class="chip nivel">Comité</span> }</b>
                          <small>
                            @if (n.decision === 1) { Aprobó {{ n.aprobadoPor }} · {{ formatFecha(n.fecha) }} }
                            @else if (n.decision === 2) { Negó {{ n.aprobadoPor }} · {{ formatFecha(n.fecha) }} }
                            @else { Pendiente: {{ (n.usuarios ?? []).join(', ') || 'sin usuarios' }} }
                          </small>
                        </li>
                      }
                    </ol>
                  }

                  <mat-expansion-panel class="docs" [expanded]="true">
                    <mat-expansion-panel-header><mat-panel-title>Requisitos y documentos</mat-panel-title></mat-expansion-panel-header>
                    <ng-template matExpansionPanelContent>
                      <app-solicitud-documentos [solicitud]="s" [editable]="false" [soloLectura]="true"></app-solicitud-documentos>
                    </ng-template>
                  </mat-expansion-panel>

                  @if (errorAccion()) { <p class="error" role="alert">{{ errorAccion() }}</p> }

                  <div class="acciones">
                    @if (s.estado === 2) {
                      <button mat-flat-button color="primary" type="button" [disabled]="!puedeAprobar() || procesando()" (click)="decidir('aprobar')">
                        <mat-icon>check_circle</mat-icon> {{ textoAprobar() }}
                      </button>
                      <button mat-stroked-button color="warn" type="button" [disabled]="procesando()" (click)="decidir('rechazar')"><mat-icon>block</mat-icon> Rechazar</button>
                      <button mat-stroked-button type="button" [disabled]="procesando()" (click)="decidir('devolver')"><mat-icon>undo</mat-icon> Devolver</button>
                    }
                    @if (estadoAprobacion()?.puedeExcepcion) {
                      <button mat-button type="button" [disabled]="procesando()" (click)="decidir('excepcion')"><mat-icon>gavel</mat-icon> Excepción de capacidad</button>
                    }
                    @if (procesando()) { <mat-spinner diameter="22"></mat-spinner> }
                  </div>
                  @if (!cargandoEstado() && estadoAprobacion() && !estadoAprobacion()!.puedeExcepcion && !s.excepcionUsuario && (s.estado === 1 || s.estado === 2 || s.estado === 3)) {
                    <p class="nota">La excepción de capacidad la registra un usuario del nivel Comité cuando la evaluación no pasa. Si la solicitud nunca se evaluó, evalúe la capacidad primero (en la pantalla de ingreso).</p>
                  }
                  @if (s.estado === 2 && !puedeAprobar() && !cargandoEstado()) {
                    <p class="nota">No le corresponde aprobar en este momento: su usuario no es del nivel pendiente, o ya aprobó otro nivel. Aun así puede rechazar o devolver si pertenece a algún nivel.</p>
                  }
                }
              </mat-card-content>
            </mat-card>
          </div>
        }
      }
    </div>
  `,
  styles: [
    `
      .sb { max-width: 1300px; margin: 0 auto; padding: 16px; display: grid; gap: 14px; }
      .titulo { display: flex; align-items: center; gap: 10px; }
      .titulo h2 { margin: 0; display: flex; align-items: center; gap: 8px; font-size: 1.3rem; }
      .espacio { flex: 1; }
      .filtros { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; }
      .total { margin-left: auto; color: #64748b; }
      .buscar { min-width: 280px; flex: 1 1 280px; max-width: 440px; }
      .docs { margin-top: 14px; box-shadow: none; border: 1px solid #e2e8f0; }
      .centro { display: flex; justify-content: center; padding: 2rem; }
      .error { display: flex; gap: 8px; align-items: center; color: #b71c1c; background: #fee2e2; padding: 8px 12px; border-radius: 8px; margin: 6px 0; }
      .aviso-modulo mat-card-content { display: flex; gap: 12px; }
      .vacio { display: grid; place-items: center; color: #64748b; padding: 2rem; }
      .split { display: grid; grid-template-columns: minmax(340px, 440px) 1fr; gap: 14px; align-items: start; }
      @media (max-width: 1000px) { .split { grid-template-columns: 1fr; } }
      .lista .item { display: grid; grid-template-columns: 56px 1fr auto; gap: 4px 10px; width: 100%; text-align: left; background: transparent; border: 1px solid transparent; border-bottom-color: #eef2f6; padding: 10px 8px; cursor: pointer; font: inherit; color: inherit; border-radius: 10px; }
      .lista .item:hover { background: #f8fafc; }
      .lista .item.activa { background: #dbeafe; border-color: #1d4ed8; }
      .item .n { font-weight: 700; }
      .item .desc small { display: block; color: #64748b; }
      .item .monto { font-variant-numeric: tabular-nums; font-weight: 600; }
      .item .meta { grid-column: 2 / 4; display: flex; gap: 6px; align-items: center; }
      .chip { display: inline-flex; padding: 1px 9px; border-radius: 999px; font-size: 0.75rem; font-weight: 600; }
      .chip.nivel { background: #ede9fe; color: #6d28d9; }
      .est-ingresada { background: #dbeafe; color: #1d4ed8; } .est-aprobacion { background: #fef3c7; color: #b45309; }
      .est-devuelta { background: #ffedd5; color: #c2410c; } .est-aprobada { background: #dcfce7; color: #166534; }
      .est-rechazada { background: #fee2e2; color: #b91c1c; } .est-desistida { background: #e2e8f0; color: #475569; }
      .vacio-detalle { color: #64748b; }
      .cab-detalle { display: flex; align-items: center; gap: 10px; }
      .cab-detalle h3 { margin: 0; }
      .datos { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; margin: 12px 0; }
      .datos > div { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 6px 10px; }
      .datos small { display: block; color: #64748b; font-size: 0.7rem; text-transform: uppercase; }
      h4 { margin: 14px 0 6px; }
      .nota { color: #64748b; font-size: 0.85rem; }
      .niveles { list-style: none; padding: 0; margin: 0; display: grid; gap: 6px; }
      .niveles li { border: 1px solid #e2e8f0; border-radius: 10px; padding: 6px 12px; display: grid; }
      .niveles li small { color: #64748b; }
      .niveles li.hecho { background: #f0fdf4; border-color: #bbf7d0; }
      .niveles li.negado { background: #fff1f2; border-color: #fecdd3; }
      .niveles li.actual { border-color: #1d4ed8; box-shadow: 0 0 0 2px #dbeafe; }
      .acciones { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin-top: 16px; }
    `,
  ],
})
export class SolicitudBandejaComponent implements OnInit {
  readonly ingresadaPor = ingresadaPor;
  private servicio = inject(SolicitudPrestamoService);
  private productoService = inject(ProductoService);
  private participeService = inject(ParticipeService);
  private funcionesDatos = inject(FuncionesDatosService);
  private snackBar = inject(MatSnackBar);
  private dialog = inject(MatDialog);
  private router = inject(Router);

  readonly estados = NOMBRE_ESTADO_SOLICITUD;
  readonly operaciones = NOMBRE_OPERACION_SOLICITUD;
  readonly claseEstado = CLASE_ESTADO_SOLICITUD;

  cargando = signal(false);
  moduloApagado = signal(false);
  error = signal('');
  filas = signal<SolicitudPrestamo[]>([]);
  conDevueltas = signal(false);
  nivel = signal<number | null>(null);
  /** Niveles vistos en las filas cargadas (el servidor no publica el catálogo de niveles). */
  private nivelesVistos = signal<Map<number, string>>(new Map());
  nivelesConocidos = computed(() =>
    [...this.nivelesVistos().entries()].map(([orden, nombre]) => ({ orden, nombre })).sort((a, b) => a.orden - b.orden),
  );

  seleccionada = signal<SolicitudPrestamo | null>(null);
  estadoAprobacion = signal<EstadoAprobacionSolicitud | null>(null);
  cargandoEstado = signal(false);
  procesando = signal(false);
  errorAccion = signal('');

  private nombresParticipe = signal<Map<number, string>>(new Map());
  private identificaciones = signal<Map<number, string>>(new Map());

  texto = signal(leerBusqueda());
  hayFiltro = computed(() => !!normalizar(this.texto()));
  /** Filtro en el cliente (sin tildes ni mayúsculas) por solicitud, partícipe (nombre y cédula), producto, operación, nivel pendiente y monto. */
  filasFiltradas = computed(() => {
    const q = normalizar(this.texto());
    const todas = this.filas();
    if (!q) return todas;
    return todas.filter((s) => {
      const m = Number(s.montoSolicitado ?? 0);
      const montos = [String(s.montoSolicitado ?? ''), m.toFixed(2), m.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')];
      const pajar = normalizar(
        [
          String(s.codigo ?? ''),
          this.nombreParticipe(s.idEntidad),
          this.identificaciones().get(s.idEntidad) ?? '',
          this.nombreProducto(s.idProducto),
          this.operaciones[s.operacion ?? 1] ?? '',
          s.nombreNivelPendiente ?? '',
          ...montos,
        ].join(' | '),
      );
      return pajar.includes(q);
    });
  });

  cambiarTexto(v: string): void {
    this.texto.set(v ?? '');
    guardarBusqueda(v ?? '');
  }
  private productos = signal<Map<number, string>>(new Map());

  /** Con niveles, solo aprueba quien el servidor dice; sin ninguna regla activa, se aprueba en un solo paso. */
  puedeAprobar = computed(() => {
    const e = this.estadoAprobacion();
    return !!e && (e.puedeAprobar || e.sinNiveles);
  });

  esUltimoNivel = computed(() => {
    const e = this.estadoAprobacion();
    return !!e && (e.sinNiveles || (e.nivelPendiente != null && e.nivelPendiente === e.totalNiveles));
  });

  textoAprobar = computed(() => {
    const e = this.estadoAprobacion();
    return e && !e.sinNiveles && e.nivelPendiente != null ? `Aprobar nivel ${e.nivelPendiente} de ${e.totalNiveles}` : 'Aprobar';
  });

  ngOnInit(): void {
    this.productoService.getAll().subscribe({
      next: (l) => this.productos.set(new Map((l ?? []).map((p) => [p.codigo, p.nombre]))),
      error: () => undefined,
    });
    opcionesParticipe(this.participeService).subscribe({
      next: (l) => {
        this.nombresParticipe.set(new Map(l.map((o) => [o.idEntidad, o.nombre])));
        this.identificaciones.set(new Map(l.map((o) => [o.idEntidad, o.identificacion])));
      },
      error: () => undefined,
    });
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.error.set('');
    const estados = this.conDevueltas() ? [2, 3] : [2];
    this.servicio.bandeja(estados, { nivel: this.nivel(), idUsuario: idUsuarioSesion() }).subscribe({
      next: (l) => {
        this.filas.set(l ?? []);
        const vistos = new Map(this.nivelesVistos());
        for (const s of l ?? []) if (s.nivelPendiente != null && s.nombreNivelPendiente) vistos.set(s.nivelPendiente, s.nombreNivelPendiente);
        this.nivelesVistos.set(vistos);
        const actual = this.seleccionada();
        const sigue = actual ? (l ?? []).find((s) => s.codigo === actual.codigo) ?? null : null;
        this.seleccionada.set(sigue);
        if (sigue) this.cargarEstado(sigue);
        else this.estadoAprobacion.set(null);
        this.cargando.set(false);
      },
      error: (e) => {
        if (e instanceof ErrorSolicitud && e.moduloApagado) this.moduloApagado.set(true);
        else this.error.set(textoErrorSolicitud(e));
        this.cargando.set(false);
      },
    });
  }

  seleccionar(s: SolicitudPrestamo): void {
    this.seleccionada.set(s);
    this.errorAccion.set('');
    this.cargarEstado(s);
  }

  private cargarEstado(s: SolicitudPrestamo): void {
    if (!s.codigo) return;
    this.cargandoEstado.set(true);
    this.estadoAprobacion.set(null);
    this.servicio.estadoAprobacion(s.codigo, idUsuarioSesion()).subscribe({
      next: (e) => {
        if (this.seleccionada()?.codigo !== s.codigo) return;
        this.estadoAprobacion.set(e);
        this.cargandoEstado.set(false);
      },
      error: (e) => {
        this.cargandoEstado.set(false);
        this.errorAccion.set(textoErrorSolicitud(e));
      },
    });
  }

  decidir(modo: ModoDecisionSolicitud): void {
    const s = this.seleccionada();
    if (!s?.codigo || this.procesando()) return;
    this.dialog
      .open(DecisionSolicitudDialogComponent, {
        width: '580px',
        maxWidth: '95vw',
        data: { modo, idSolicitud: s.codigo, esUltimoNivel: this.esUltimoNivel(), idEmpresa: empresaSesionCodigo() },
      })
      .afterClosed()
      .subscribe((r?: DecisionSolicitudResultado) => {
        if (!r) return;
        this.ejecutar(modo, s.codigo!, { usuario: usuarioSesion(), ...r });
      });
  }

  private ejecutar(modo: ModoDecisionSolicitud, id: number, cuerpo: AccionSolicitud): void {
    this.procesando.set(true);
    this.errorAccion.set('');
    const fin = () => this.procesando.set(false);
    const falla = (e: unknown) => {
      fin();
      this.errorAccion.set(textoErrorSolicitud(e));
      this.snackBar.open(textoErrorSolicitud(e), 'Cerrar', { duration: 12000, panelClass: ['error-snackbar'] });
    };
    if (modo === 'aprobar') {
      this.servicio.aprobar(id, cuerpo).subscribe({
        next: (r) => {
          fin();
          const texto = r.aprobacionCompleta
            ? `Solicitud ${id} aprobada. Nació el préstamo ${r.idPrestamo}${r.idAsoprep ? ' (operación ' + r.idAsoprep + ')' : ''}.`
            : (r.mensaje ?? 'Decisión del nivel registrada.');
          this.snackBar.open(texto, 'Cerrar', { duration: 10000 });
          this.cargar();
        },
        error: falla,
      });
      return;
    }
    const llamada =
      modo === 'rechazar' ? this.servicio.rechazar(id, cuerpo) : modo === 'devolver' ? this.servicio.devolver(id, cuerpo) : this.servicio.excepcion(id, cuerpo);
    llamada.subscribe({
      next: () => {
        fin();
        const msg = { rechazar: 'Solicitud rechazada.', devolver: 'Solicitud devuelta para corrección.', excepcion: 'Excepción de capacidad registrada.' }[modo];
        this.snackBar.open(msg, 'Cerrar', { duration: 6000 });
        this.cargar();
      },
      error: falla,
    });
  }

  nombreParticipe(id: number): string {
    return this.nombresParticipe().get(id) ?? `Entidad ${id}`;
  }

  nombreProducto(id: number): string {
    return this.productos().get(id) ?? `Producto ${id}`;
  }

  /** Días desde que se envió a aprobación (o desde el registro). */
  dias(s: SolicitudPrestamo): number {
    const f = this.funcionesDatos.convertirFechaDesdeBackend((s.fechaEnvio ?? s.fechaRegistro) as never);
    return f ? Math.max(0, Math.floor((Date.now() - f.getTime()) / 86_400_000)) : 0;
  }

  formatFecha(f: unknown): string {
    return this.funcionesDatos.formatoFecha(f, 2) || '—';
  }

  abrir(s: SolicitudPrestamo): void {
    this.router.navigate(['/menucreditos/solicitud-edit', s.codigo]);
  }
}
