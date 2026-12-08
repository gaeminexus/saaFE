import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute } from '@angular/router';

import { MotivoDialogComponent } from '../../../../../shared/components/motivo-dialog/motivo-dialog.component';
import { ConfirmDialogComponent } from '../../../../../shared/basics/confirm-dialog/confirm-dialog.component';
import { empresaSesionCodigo } from '../../../../../shared/services/empresa-sesion';
import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { idUsuarioSesion, usuarioSesion } from '../../../../../shared/services/usuario-sesion';
import { mensajeReporteFallido } from '../../../../../shared/services/descarga-reporte';
import {
  DesembolsoDatosDialogComponent,
  DesembolsoDatosResultado,
} from '../../../dialog/desembolsos/desembolso-datos-dialog.component';
import {
  CLASE_ESTADO_DESEMBOLSO,
  CabeceraDesembolso,
  DetalleDesembolso,
  ESTADO_DESEMBOLSO,
  ESTADO_ORDEN_TESORERIA,
  ESTADO_PRESTAMO_DESEMBOLSO,
  NOMBRE_OPERACION_DESEMBOLSO,
  PrestamoDeDesembolso,
} from '../../../model/desembolso/desembolso';
import { DesembolsoService, textoErrorDesembolso } from '../../../service/desembolso.service';
import { ESTILOS_DESEMBOLSO, TEXTO_SIN_BUSCAR, abrirPdf, norm } from '../desembolso-util';

/** Lista de desembolsos y su detalle: autorizar por nivel, devolver, anular, retirar un préstamo e imprimir el acta. */
@Component({
  selector: 'app-desembolsos',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatProgressSpinnerModule, MatSelectModule],
  template: `
    <div class="pg">
      <header class="titulo">
        <h2><mat-icon>receipt_long</mat-icon> Desembolsos</h2>
        <span class="espacio"></span>
      </header>

      <mat-card><mat-card-content class="filtros">
        <mat-form-field appearance="outline">
          <mat-label>Estado</mat-label>
          <mat-select [ngModel]="estado()" (ngModelChange)="estado.set($event)" name="dEst">
            <mat-option [value]="null">Todos</mat-option>
            @for (e of estadosLista; track e.id) { <mat-option [value]="e.id">{{ e.nombre }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Creado desde</mat-label>
          <input matInput type="date" [ngModel]="desde()" (ngModelChange)="desde.set($event ?? '')" name="dDes" />
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Creado hasta</mat-label>
          <input matInput type="date" [ngModel]="hasta()" (ngModelChange)="hasta.set($event ?? '')" name="dHas" />
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>N° de desembolso</mat-label>
          <input matInput [ngModel]="numero()" (ngModelChange)="numero.set($event ?? '')" (keyup.enter)="buscar()" name="dNum" placeholder="Ej. DES-001-2026" autocomplete="off" />
        </mat-form-field>
        <button mat-flat-button color="primary" type="button" (click)="buscar()" [disabled]="cargando()"><mat-icon>search</mat-icon> Buscar</button>
        <button mat-button type="button" (click)="limpiar()" [disabled]="cargando()"><mat-icon>filter_alt_off</mat-icon> Limpiar</button>
      </mat-card-content></mat-card>

      @if (error()) { <p class="error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></p> }
      @if (cargando()) { <div class="centro"><mat-spinner diameter="32"></mat-spinner></div> }
      @if (!buscado() && !cargando() && !error() && !detalle()) {
        <mat-card><mat-card-content class="vacio"><mat-icon>search</mat-icon><p>{{ textoSinBuscar }}</p></mat-card-content></mat-card>
      }
      @if (buscado() && !cargando() && !visibles().length && !error()) {
        <mat-card><mat-card-content class="vacio"><mat-icon>inbox</mat-icon><p>No hay desembolsos con estos filtros.</p></mat-card-content></mat-card>
      }

      @if (visibles().length || detalle()) {
        <div class="split">
          <mat-card class="lista"><mat-card-content>
            @for (c of visibles(); track c.idDesembolso) {
              <button type="button" class="item" [class.activa]="detalle()?.desembolso?.idDesembolso === c.idDesembolso" (click)="abrir(c.idDesembolso)">
                <span class="n">{{ c.numero }}</span>
                <span class="monto">{{ c.montoTotal | number: '1.2-2' }}</span>
                <span class="meta">
                  <span class="chip" [ngClass]="clases[c.estado]">{{ estados[c.estado] }}</span>
                  <small>{{ c.numeroPrestamos }} préstamo(s) · {{ f(c.fechaCreacion) }}</small>
                </span>
              </button>
            }
          </mat-card-content></mat-card>

          <mat-card class="detalle"><mat-card-content>
            @if (cargandoDetalle()) { <div class="centro"><mat-spinner diameter="28"></mat-spinner></div> }
            @else if (!detalle()) { <p class="nota">Elija un desembolso de la lista.</p> }
            @else {
              @let d = detalle()!;
              @let c = d.desembolso;
              <div class="titulo"><h3>{{ c.numero }}</h3><span class="chip" [ngClass]="clases[c.estado]">{{ estados[c.estado] }}</span>
                <span class="espacio"></span>
                <button mat-stroked-button type="button" (click)="imprimirActa()" [disabled]="imprimiendo()"><mat-icon>picture_as_pdf</mat-icon> Acta (PDF)</button>
              </div>
              <div class="datos">
                <div><small>Préstamos vigentes</small><b>{{ c.numeroPrestamos }}</b></div>
                <div><small>Monto neto</small><b>{{ c.montoTotal | number: '1.2-2' }}</b></div>
                <div><small>Creado</small><b>{{ c.usuarioCreacion }} · {{ f(c.fechaCreacion) }}</b></div>
                <div><small>Fecha programada</small><b>{{ f(c.fechaProgramada) }}</b></div>
                @if (c.fechaAutorizacion) { <div><small>Autorizado</small><b>{{ c.usuarioAutorizacion }} · {{ f(c.fechaAutorizacion) }}</b></div> }
                @if (c.estado === 4) { <div><small>Anulado</small><b>{{ c.usuarioAnulacion }} · {{ f(c.fechaAnulacion) }}</b></div> }
              </div>
              @if (c.estado === 4 && c.motivoAnulacion) { <p class="error"><mat-icon>block</mat-icon><span>Anulado: {{ c.motivoAnulacion }}</span></p> }

              @if (c.estado === 1) {
                <div class="filtros">
                  <mat-form-field appearance="outline"><mat-label>Fecha programada</mat-label><input matInput type="date" [(ngModel)]="progEdit" name="dProg" /></mat-form-field>
                  <mat-form-field appearance="outline" class="obs"><mat-label>Observación</mat-label><input matInput maxlength="300" [(ngModel)]="obsEdit" name="dObs" /></mat-form-field>
                  <button mat-stroked-button type="button" [disabled]="procesando()" (click)="guardarCabecera()"><mat-icon>save</mat-icon> Guardar</button>
                </div>
              } @else if (c.observacion) { <p class="nota">Observación: {{ c.observacion }}</p> }

              <h4>Préstamos</h4>
              <table class="tabla">
                <thead><tr><th>N°</th><th>Operación</th><th>Socio</th><th>Tipo</th><th class="num">Monto</th><th class="num">A liquidar</th><th class="num">Otros</th><th class="num">Neto</th><th>Tesorería</th><th></th></tr></thead>
                <tbody>
                  @for (p of d.prestamos; track p.idDetalle) {
                    <tr class="fila" [class.tachada]="p.estado !== 1">
                      <td>{{ p.orden }}</td>
                      <td>{{ p.numeroOperacion }}<small class="nota"> · {{ operaciones[p.operacion] }}</small></td>
                      <td>{{ p.socio }}<small class="nota"> {{ p.cedula }}</small></td>
                      <td>{{ p.tipoPrestamo }}</td>
                      <td class="num">{{ p.monto | number: '1.2-2' }}</td>
                      <td class="num">{{ p.valorLiquidar | number: '1.2-2' }}</td>
                      <td class="num">{{ p.otrosDescuentos | number: '1.2-2' }}</td>
                      <td class="num">{{ p.neto | number: '1.2-2' }}</td>
                      <td class="sin-tachar">
                        @if (p.estado !== 1) { <span class="chip anul">{{ estadosPrestamo[p.estado] }}</span><small class="nota">{{ p.motivoRetiro }}</small> }
                        @else if (p.ordenTesoreria) { {{ estadosOrden[p.ordenTesoreria.estado] }} <small class="nota">orden {{ p.ordenTesoreria.idOrden }}</small> }
                        @else { <span class="nota">—</span> }
                      </td>
                      <td class="sin-tachar">
                        @if (p.estado === 1 && c.estado === 1) {
                          <button mat-button type="button" color="warn" [disabled]="procesando()" (click)="quitar(p)">Quitar</button>
                        } @else if (p.estado === 1 && c.estado === 3) {
                          <button mat-button type="button" color="warn" [disabled]="procesando()" (click)="retirar(p)">Retirar</button>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>

              <h4>Niveles de autorización</h4>
              @if (!d.niveles.length) { <p class="nota">Sin niveles activos: nadie puede autorizar hasta configurarlos en Parametrización.</p> }
              <ol class="niveles">
                @for (n of d.niveles; track n.idNivel) {
                  <li [class.hecho]="n.autorizado" [class.actual]="d.nivelPendiente?.idNivel === n.idNivel">
                    <b>Nivel {{ n.orden }} · {{ n.nombre }}</b>
                    <small>{{ textoNivel(d, n.idNivel) }}</small>
                  </li>
                }
              </ol>
              @for (a of invalidadas(d); track a.idAutorizacion) {
                <p class="nota">Autorización invalidada: nivel {{ a.nivel }} · {{ a.usuario }} · {{ a.motivoInvalidacion }}</p>
              }

              @if (errorAccion()) { <p class="error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ errorAccion() }}</span></p> }
              <div class="acciones">
                @if ((c.estado === 1 || c.estado === 2) && d.nivelPendiente) {
                  <button mat-flat-button color="primary" type="button" [disabled]="procesando() || !puedeAutorizar(d)" (click)="autorizar(d)">
                    <mat-icon>verified</mat-icon> Autorizar nivel {{ d.nivelPendiente.orden }}
                  </button>
                }
                @if (c.estado === 2) { <button mat-stroked-button type="button" [disabled]="procesando()" (click)="devolver()"><mat-icon>undo</mat-icon> Devolver a preparación</button> }
                @if (c.estado >= 1 && c.estado <= 3) { <button mat-stroked-button color="warn" type="button" [disabled]="procesando()" (click)="anular()"><mat-icon>block</mat-icon> Anular</button> }
                @if (procesando()) { <mat-spinner diameter="22"></mat-spinner> }
              </div>
              @if ((c.estado === 1 || c.estado === 2) && d.nivelPendiente && !puedeAutorizar(d)) {
                <p class="nota">Su usuario no está habilitado en el nivel pendiente ({{ d.nivelPendiente.nombre }}).</p>
              }
              @if ((c.estado === 1 || c.estado === 2) && !d.nivelPendiente) {
                <p class="nota">No hay un nivel pendiente de autorizar.</p>
              }
            }
          </mat-card-content></mat-card>
        </div>
      }
    </div>
  `,
  styles: [ESTILOS_DESEMBOLSO + `
    .split { display: grid; grid-template-columns: minmax(280px, 360px) 1fr; gap: 14px; align-items: start; }
    @media (max-width: 1000px) { .split { grid-template-columns: 1fr; } }
    .lista .item { display: grid; grid-template-columns: 1fr auto; gap: 2px 10px; width: 100%; text-align: left; background: transparent; border: 1px solid transparent; border-bottom-color: #eef2f6; padding: 10px 8px; cursor: pointer; font: inherit; color: inherit; border-radius: 10px; }
    .lista .item:hover { background: #f8fafc; }
    .lista .item.activa { background: #dbeafe; border-color: #1d4ed8; }
    .item .n { font-weight: 700; } .item .monto { font-variant-numeric: tabular-nums; font-weight: 600; }
    .item .meta { grid-column: 1 / 3; display: flex; gap: 8px; align-items: center; }
    .titulo h3 { margin: 0; }
    .obs { flex: 1 1 260px; }
    .niveles { list-style: none; padding: 0; margin: 0; display: grid; gap: 6px; }
    .niveles li { border: 1px solid #e2e8f0; border-radius: 10px; padding: 6px 12px; display: grid; }
    .niveles li small { color: #64748b; }
    .niveles li.hecho { background: #f0fdf4; border-color: #bbf7d0; }
    .niveles li.actual { border-color: #1d4ed8; box-shadow: 0 0 0 2px #dbeafe; }
  `],
})
export class DesembolsosComponent implements OnInit {
  private servicio = inject(DesembolsoService);
  private funciones = inject(FuncionesDatosService);
  private dialog = inject(MatDialog);
  private snack = inject(MatSnackBar);
  private ruta = inject(ActivatedRoute);

  readonly estados = ESTADO_DESEMBOLSO;
  readonly clases = CLASE_ESTADO_DESEMBOLSO;
  readonly estadosPrestamo = ESTADO_PRESTAMO_DESEMBOLSO;
  readonly estadosOrden = ESTADO_ORDEN_TESORERIA;
  readonly operaciones = NOMBRE_OPERACION_DESEMBOLSO;
  readonly estadosLista = Object.entries(ESTADO_DESEMBOLSO).map(([id, nombre]) => ({ id: +id, nombre }));

  cargando = signal(false);
  cargandoDetalle = signal(false);
  procesando = signal(false);
  imprimiendo = signal(false);
  error = signal('');
  errorAccion = signal('');
  lista = signal<CabeceraDesembolso[]>([]);
  detalle = signal<DetalleDesembolso | null>(null);
  estado = signal<number | null>(null);
  desde = signal('');
  hasta = signal('');
  numero = signal('');
  readonly textoSinBuscar = TEXTO_SIN_BUSCAR;
  buscado = signal(false);
  /** Lo que se mandó al BE en la última búsqueda: las acciones la repiten tal cual. */
  private ultima: { estado: number | null; desde: string; hasta: string } = { estado: null, desde: '', hasta: '' };
  /** El número se filtra aquí; estado, desde y hasta van al BE. */
  visibles = computed(() => {
    const q = norm(this.numero().trim());
    return q ? this.lista().filter((c) => norm(c.numero).includes(q)) : this.lista();
  });
  progEdit = '';
  obsEdit = '';

  private miId = computed(() => idUsuarioSesion());

  ngOnInit(): void {
    // Nada se consulta al abrir, salvo que se llegue con ?id= (enlace desde otro desembolso o el resumen): entonces solo el detalle.
    const id = Number(this.ruta.snapshot.queryParamMap.get('id'));
    if (id) this.abrir(id);
  }

  buscar(): void {
    this.ultima = { estado: this.estado(), desde: this.desde(), hasta: this.hasta() };
    this.buscado.set(true);
    this.cargar();
  }

  limpiar(): void {
    this.estado.set(null); this.desde.set(''); this.hasta.set(''); this.numero.set('');
    this.buscado.set(false);
    this.lista.set([]);
    this.detalle.set(null);
    this.error.set('');
  }

  cargar(): void {
    const idEmpresa = empresaSesionCodigo();
    if (idEmpresa == null) { this.error.set('No hay una empresa en la sesión.'); return; }
    this.cargando.set(true);
    this.error.set('');
    this.servicio.listar(idEmpresa, this.ultima.estado, this.ultima.desde || null, this.ultima.hasta || null).subscribe({
      next: (r) => { this.lista.set(r ?? []); this.cargando.set(false); },
      error: (e) => { this.error.set(textoErrorDesembolso(e)); this.cargando.set(false); },
    });
  }

  abrir(id: number): void {
    this.cargandoDetalle.set(true);
    this.errorAccion.set('');
    this.servicio.detalle(id).subscribe({
      next: (d) => { this.poner(d); this.cargandoDetalle.set(false); },
      error: (e) => { this.errorAccion.set(textoErrorDesembolso(e)); this.cargandoDetalle.set(false); },
    });
  }

  private poner(d: DetalleDesembolso): void {
    this.detalle.set(d);
    this.progEdit = this.aIso(d.desembolso.fechaProgramada);
    this.obsEdit = d.desembolso.observacion ?? '';
    this.lista.update((l) => l.map((c) => (c.idDesembolso === d.desembolso.idDesembolso ? d.desembolso : c)));
  }

  /** LocalDate de Jackson (`[y,m,d]`) → `yyyy-MM-dd` sin pasar por Date. */
  private aIso(v: unknown): string {
    if (Array.isArray(v) && v.length >= 3) return `${v[0]}-${String(v[1]).padStart(2, '0')}-${String(v[2]).padStart(2, '0')}`;
    return typeof v === 'string' ? v.slice(0, 10) : '';
  }

  f(v: unknown): string { return this.funciones.formatoFecha(v, 2) || '—'; }

  textoNivel(d: DetalleDesembolso, idNivel: number): string {
    const a = d.autorizaciones.find((x) => x.idNivel === idNivel && x.vigente);
    if (a) return `Autorizó ${a.usuario} · ${this.f(a.fecha)}${a.observacion ? ' · ' + a.observacion : ''}`;
    return d.nivelPendiente?.idNivel === idNivel ? 'Pendiente de autorizar' : 'En espera del nivel anterior';
  }

  invalidadas(d: DetalleDesembolso) { return d.autorizaciones.filter((a) => !a.vigente); }

  /** Orientación solamente: quien decide es el servidor, que devuelve su mensaje. */
  puedeAutorizar(d: DetalleDesembolso): boolean {
    const ids = d.nivelPendiente?.idsUsuario;
    const mio = this.miId();
    return !ids || mio == null || ids.includes(mio);
  }

  private ejecutar(llamada: import('rxjs').Observable<DetalleDesembolso>, ok: string): void {
    this.procesando.set(true);
    this.errorAccion.set('');
    llamada.subscribe({
      next: (d) => { this.procesando.set(false); this.poner(d); this.snack.open(ok, 'Cerrar', { duration: 4000 }); },
      error: (e) => {
        this.procesando.set(false);
        this.errorAccion.set(textoErrorDesembolso(e));
        const id = this.detalle()?.desembolso.idDesembolso;
        if (id) this.abrir(id);
      },
    });
  }

  guardarCabecera(): void {
    const d = this.detalle(); if (!d) return;
    this.ejecutar(this.servicio.cambiarCabecera(d.desembolso.idDesembolso, this.progEdit || null, this.obsEdit.trim() || null, usuarioSesion()), 'Desembolso guardado.');
  }

  autorizar(d: DetalleDesembolso): void {
    const ultimo = (d.nivelPendiente?.orden ?? 0) >= Math.max(...d.niveles.map((n) => n.orden));
    this.dialog.open(DesembolsoDatosDialogComponent, {
      width: '460px',
      data: {
        titulo: `Autorizar nivel ${d.nivelPendiente?.orden} · ${d.nivelPendiente?.nombre}`,
        modo: 'autorizar',
        resumen: ultimo
          ? 'Es el último nivel: al autorizar se crea una orden de Tesorería por cada préstamo vigente.'
          : 'Al autorizar, el desembolso pasa al siguiente nivel.',
        textoConfirmar: 'Autorizar',
      },
    }).afterClosed().subscribe((r: DesembolsoDatosResultado | null) => {
      if (!r) return;
      this.ejecutar(this.servicio.autorizar(d.desembolso.idDesembolso, usuarioSesion(), r.observacion, ultimo ? r.fechaContable : null), 'Nivel autorizado.');
    });
  }

  private pedirMotivo(titulo: string, advertencia: string, textoConfirmar: string, siguiente: (motivo: string) => void): void {
    this.dialog.open(MotivoDialogComponent, { width: '480px', data: { titulo, advertencia, textoConfirmar } })
      .afterClosed().subscribe((m: string | null) => { if (m) siguiente(m); });
  }

  devolver(): void {
    const d = this.detalle(); if (!d) return;
    this.pedirMotivo('Devolver a preparación', 'Se invalidan las autorizaciones vigentes y el desembolso vuelve a preparación.', 'Devolver',
      (m) => this.ejecutar(this.servicio.devolver(d.desembolso.idDesembolso, usuarioSesion(), m), 'Desembolso devuelto a preparación.'));
  }

  anular(): void {
    const d = this.detalle(); if (!d) return;
    const adv = d.desembolso.estado === 3
      ? 'Se anulan las órdenes vivas en Tesorería y los préstamos vuelven a «por desembolsar». No se puede si alguna orden ya está en archivo o confirmada.'
      : 'Los préstamos del desembolso quedan retirados y vuelven a «por desembolsar».';
    this.pedirMotivo(`Anular ${d.desembolso.numero}`, adv, 'Anular',
      (m) => this.ejecutar(this.servicio.anular(d.desembolso.idDesembolso, usuarioSesion(), m), 'Desembolso anulado.'));
  }

  retirar(p: PrestamoDeDesembolso): void {
    const d = this.detalle(); if (!d) return;
    this.pedirMotivo(`Retirar el préstamo ${p.numeroOperacion}`, 'Se anula su orden en Tesorería y el préstamo vuelve a «por desembolsar». No se puede si la orden ya está en archivo o confirmada.', 'Retirar',
      (m) => this.ejecutar(this.servicio.retirar(d.desembolso.idDesembolso, p.idPrestamo, usuarioSesion(), m), 'Préstamo retirado.'));
  }

  quitar(p: PrestamoDeDesembolso): void {
    const d = this.detalle(); if (!d) return;
    this.dialog.open(ConfirmDialogComponent, {
      width: '440px',
      data: { title: 'Quitar préstamo', message: `¿Quitar el préstamo ${p.numeroOperacion} (${p.socio}) del desembolso? Vuelve a «por desembolsar».`, confirmText: 'Quitar', type: 'warning' },
    }).afterClosed().subscribe((ok) => {
      if (ok) this.ejecutar(this.servicio.quitarPrestamo(d.desembolso.idDesembolso, p.idPrestamo, usuarioSesion()), 'Préstamo quitado.');
    });
  }

  imprimirActa(): void {
    const d = this.detalle(); if (!d) return;
    this.imprimiendo.set(true);
    this.servicio.acta(d.desembolso.idDesembolso).subscribe({
      next: (b) => { this.imprimiendo.set(false); abrirPdf(b); },
      error: async (e) => { this.imprimiendo.set(false); this.errorAccion.set(await mensajeReporteFallido(e)); },
    });
  }
}
