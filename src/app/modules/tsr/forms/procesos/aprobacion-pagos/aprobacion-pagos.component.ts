import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { catchError, forkJoin, map, of } from 'rxjs';
import { PrestamoService } from '../../../../crd/service/prestamo.service';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { mostrarAdvertencias } from '../../../../../shared/components/advertencias-dialog/advertencias-dialog.component';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';

import { AppStateService } from '../../../../../shared/services/app-state.service';
import { empresaSesionCodigo } from '../../../../../shared/services/empresa-sesion';
import { mensajeDeError } from '../../../../../shared/utils/mensaje-error.util';
import { MotivoDialogComponent } from '../../../../../shared/components/motivo-dialog/motivo-dialog.component';
import { AsignarCuentaDestinoDialogComponent } from './asignar-cuenta-destino-dialog/asignar-cuenta-destino-dialog.component';
import { FuncionesDatosService, TipoFormatoFechaBackend } from '../../../../../shared/services/funciones-datos.service';
import { FormaPagoAplicacion } from '../../../../../shared/model/pagos-cobros/catalogos-aplicacion-pago';
import { CuentaBancaria } from '../../../model/cuenta-bancaria';
import { CuentaBancariaService } from '../../../service/cuenta-bancaria.service';
import {
  AprobarPagosResponse,
  DisponibilidadCuenta,
  ORIGEN_PAGO_LABELS,
  OrigenPago,
  PagoPorAprobar,
} from '../../../../cxp/model/pago-programado';
import { PagoProgramadoService } from '../../../../cxp/service/pago-programado.service';

/**
 * Aprobación de pagos en lote. Ver
 * docs/logica-negocio/pagos/PLAN-REDISENO-APROBACION-PAGOS.md en saaBE —
 * la solicitud nace sin cuenta bancaria ni forma de pago (`POR_APROBAR`);
 * tesorería ve todos los pagos pendientes juntos, elige una cuenta y
 * aprueba en bloque. Al elegir cuenta se consulta GET /pgtr/disponibilidad
 * (§3.3/§7 del plan) y se advierte si el total seleccionado la supera, pero
 * no bloquea el botón: la validación real (y bloqueante) la hace el backend
 * al aprobar — esto es solo para que el usuario no llegue a intentarlo a
 * ciegas.
 *
 * Vive en tsr (no en cxp): quien aprueba, elige el banco y gira el cheque es
 * tesorería, aunque el pago se haya originado en CxP, TSR, RRHH o CRD. El
 * servicio que consume /pgtr/* se queda en cxp/service — un componente de
 * tsr importándolo no es un problema de Angular.
 */
@Component({
  selector: 'app-aprobacion-pagos',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatCardModule,
    MatTableModule,
    MatCheckboxModule,
    MatRadioModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    MatSnackBarModule,
    MatDialogModule,
  ],
  templateUrl: './aprobacion-pagos.component.html',
  styleUrls: ['./aprobacion-pagos.component.scss'],
})
export class AprobacionPagosComponent implements OnInit {
  private pagoS = inject(PagoProgramadoService);
  private prestamoS = inject(PrestamoService);
  private cuentaS = inject(CuentaBancariaService);
  private appState = inject(AppStateService);
  private snackBar = inject(MatSnackBar);
  private funcionesDatos = inject(FuncionesDatosService);
  private dialog = inject(MatDialog);
  private router = inject(Router);

  readonly FormaPagoAplicacion = FormaPagoAplicacion;
  readonly origenOptions = (Object.entries(ORIGEN_PAGO_LABELS) as [OrigenPago, string][]).map(
    ([codigo, texto]) => ({ codigo, texto }),
  );

  // ── Filtros y bandeja ──────────────────────────────────────────────
  /** Vacío = todos los orígenes (docs/pagos/API-BANDEJA-APROBACION-MULTIORIGEN.md §5.1). */
  filtroOrigenes = signal<OrigenPago[]>([]);
  filtroDesde = signal<string>('');
  filtroHasta = signal<string>('');
  /** N° de pago exacto — filtro en cliente, ya está todo cargado. */
  filtroNumero = signal<number | null>(null);
  /** N° de desembolso (p. ej. DES-001-2026): contiene, sin distinguir mayúsculas. */
  filtroDesembolso = signal<string>('');

  pagos = signal<PagoPorAprobar[]>([]);
  /** Lo que de verdad pinta la tabla — con el filtro de N° de pago aplicado. */
  pagosFiltrados = computed<PagoPorAprobar[]>(() => {
    const numero = this.filtroNumero();
    const des = this.filtroDesembolso().trim().toLowerCase();
    let base = this.pagos();
    if (numero != null) base = base.filter((p) => p.id === numero);
    if (des) base = base.filter((p) => (p.numeroDesembolso ?? '').toLowerCase().includes(des));
    return base;
  });
  seleccionados = signal<Set<number>>(new Set());
  cargando = signal(false);
  errorCarga = signal('');

  columnas = ['sel', 'numero', 'numeroDesembolso', 'origen', 'beneficiario', 'concepto', 'pagare', 'valor', 'fechaSolicitada', 'acciones'];

  /** Id del pago cuya anulación está en curso — deshabilita solo el botón de esa fila. */
  anulando = signal<number | null>(null);

  totalSeleccionado = computed(() => {
    const sel = this.seleccionados();
    return this.pagos()
      .filter((p) => sel.has(p.id))
      .reduce((s, p) => s + (Number(p.valor) || 0), 0);
  });

  // ── Cuenta y forma de pago ─────────────────────────────────────────
  cuentas = signal<CuentaBancaria[]>([]);
  cuentaSeleccionada = signal<CuentaBancaria | null>(null);
  formaPago = signal<number>(FormaPagoAplicacion.TRANSFERENCIA);
  // Arranca en hoy (yyyy-MM-dd, con componentes locales — nunca toISOString(),
  // que en Ecuador (UTC-5) muestra el día siguiente desde las 19:00) pero sigue
  // siendo editable: el binding del input no cambia.
  fechaPago = signal<string>(
    this.funcionesDatos.formatearFechaParaBackend(new Date(), TipoFormatoFechaBackend.SOLO_FECHA) ?? '',
  );

  /**
   * «Un solo cheque para varios pagos» — solo aplica con CHEQUE y solo si
   * todos los seleccionados son del mismo beneficiario (docs/tsr/API-UN-CHEQUE-VARIOS-PAGOS.md §2 D1).
   */
  agruparEnUnCheque = signal<boolean>(false);

  mostrarAgruparEnUnCheque = computed(() => this.formaPago() === FormaPagoAplicacion.CHEQUE);

  beneficiariosSeleccionados = computed(() => {
    const sel = this.seleccionados();
    return new Set(this.pagos().filter((p) => sel.has(p.id)).map((p) => p.beneficiario));
  });

  hayBeneficiariosDistintos = computed(() => this.beneficiariosSeleccionados().size > 1);

  puedeMarcarAgruparEnUnCheque = computed(
    () => this.mostrarAgruparEnUnCheque() && !this.hayBeneficiariosDistintos(),
  );

  /** Mantiene la casilla coherente con lo que se puede marcar de verdad — se llama en cada cambio que afecta la condición. */
  private sincronizarAgrupacion(): void {
    if (!this.puedeMarcarAgruparEnUnCheque()) {
      this.agruparEnUnCheque.set(false);
    }
  }

  get cuentaManejaChequera(): boolean {
    return Number(this.cuentaSeleccionada()?.manejaChequera) === 1;
  }

  /**
   * `null` = desconocida (nada seleccionado todavía, o falló el GET) — nunca se muestra 0 ni un
   * número inventado, mismo criterio que el interruptor de contabilidad de CRD.
   */
  disponibilidad = signal<DisponibilidadCuenta | null>(null);
  cargandoDisponibilidad = signal(false);
  disponibilidadDesconocida = signal(false);

  excedeDisponible = computed(() => {
    const d = this.disponibilidad();
    return d != null && this.totalSeleccionado() > d.disponible;
  });

  aprobando = signal(false);
  errorAprobar = signal('');
  resultado = signal<AprobarPagosResponse | null>(null);

  puedeAprobar = computed(() => {
    if (this.seleccionados().size === 0) return false;
    if (!this.cuentaSeleccionada()) return false;
    if (this.formaPago() === FormaPagoAplicacion.CHEQUE && !this.cuentaManejaChequera) return false;
    return !this.aprobando();
  });

  ngOnInit(): void {
    this.cargarCuentas();
    this.buscar();
  }

  private idEmpresa(): number | null {
    return empresaSesionCodigo() ?? this.appState.getEmpresa()?.codigo ?? null;
  }

  private cargarCuentas(): void {
    this.cuentaS.getAll().subscribe({
      next: (data) => this.cuentas.set(Array.isArray(data) ? (data as CuentaBancaria[]).filter((c) => Number(c.estado) === 1) : []),
      error: () => this.cuentas.set([]),
    });
  }

  buscar(): void {
    const idEmpresa = this.idEmpresa();
    if (!idEmpresa) {
      this.pagos.set([]);
      this.errorCarga.set('No se pudo determinar la empresa de la sesión');
      return;
    }

    this.cargando.set(true);
    this.errorCarga.set('');
    this.resultado.set(null);

    this.pagoS.porAprobar({
      idEmpresa,
      origenes: this.filtroOrigenes(),
      desde: this.filtroDesde() || undefined,
      hasta: this.filtroHasta() || undefined,
    }).subscribe({
      next: (data) => {
        this.pagos.set(Array.isArray(data) ? data : []);
        this.seleccionados.set(new Set());
        this.cargando.set(false);
        this.cargarPagares();
      },
      error: (err) => {
        this.cargando.set(false);
        this.pagos.set([]);
        this.errorCarga.set(mensajeDeError(err, 'No se pudieron cargar los pagos por aprobar'));
      },
    });
  }

  // ---- Pagaré firmado (solo informa; el candado es del backend) ----
  /** idPréstamo → true/false (registrado) o null si la consulta falló. Caché mientras dure la pantalla. */
  private pagares = signal<Map<number, boolean | null>>(new Map());

  private idPrestamoDesembolso(p: PagoPorAprobar): number | null {
    const f = p as PagoPorAprobar & { origenExterno?: string | null; idOrigen?: number | null };
    return f.origenExterno === 'CRD_DESEMBOLSO_PRESTAMO' && f.idOrigen ? Number(f.idOrigen) : null;
  }

  /** Una consulta por préstamo que aún no está en la caché, todas en paralelo; si una falla queda «—». */
  private cargarPagares(): void {
    const cache = this.pagares();
    const ids = [...new Set(this.pagos().map((p) => this.idPrestamoDesembolso(p)).filter((x): x is number => x != null && !cache.has(x)))];
    if (!ids.length) return;
    forkJoin(
      ids.map((id) =>
        this.prestamoS.pagareFirmado(id).pipe(
          map((r) => [id, !!r?.registrado] as [number, boolean | null]),
          catchError(() => of([id, null] as [number, boolean | null])),
        ),
      ),
    ).subscribe((pares) => this.pagares.update((m) => new Map([...m, ...pares])));
  }

  /** «Sí» / «No» / «—» (falló o aún no llega); vacío si la fila no es un desembolso de préstamo. */
  textoPagare(p: PagoPorAprobar): string {
    const id = this.idPrestamoDesembolso(p);
    if (id == null) return '';
    const v = this.pagares().get(id);
    return v === undefined || v === null ? '—' : v ? 'Sí' : 'No';
  }

  limpiarFiltros(): void {
    this.filtroOrigenes.set([]);
    this.filtroDesde.set('');
    this.filtroHasta.set('');
    this.filtroNumero.set(null);
    this.filtroDesembolso.set('');
    this.buscar();
  }

  estaSeleccionado(id: number): boolean {
    return this.seleccionados().has(id);
  }

  toggleSeleccion(id: number, marcado: boolean): void {
    this.seleccionados.update((set) => {
      const nuevo = new Set(set);
      if (marcado) nuevo.add(id);
      else nuevo.delete(id);
      return nuevo;
    });
    this.sincronizarAgrupacion();
  }

  get todosSeleccionados(): boolean {
    const filas = this.pagosFiltrados();
    return filas.length > 0 && filas.every((p) => this.seleccionados().has(p.id));
  }

  toggleTodos(marcado: boolean): void {
    this.seleccionados.set(marcado ? new Set(this.pagosFiltrados().map((p) => p.id)) : new Set());
    this.sincronizarAgrupacion();
  }

  /** Enlaza al detalle de seguimiento del pago (ítem 8, pantalla nueva en /menutesoreria/pagos/seguimiento). */
  irASeguimiento(pago: PagoPorAprobar): void {
    this.router.navigate(['/menutesoreria/pagos/seguimiento', pago.id]);
  }

  onCambioFormaPago(valor: number): void {
    this.formaPago.set(valor);
    this.sincronizarAgrupacion();
  }

  onCambioCuenta(): void {
    if (this.formaPago() === FormaPagoAplicacion.CHEQUE && !this.cuentaManejaChequera) {
      this.formaPago.set(FormaPagoAplicacion.TRANSFERENCIA);
    }
    this.sincronizarAgrupacion();
    this.consultarDisponibilidad();
  }

  /** GET /pgtr/disponibilidad/{idCuenta} al elegir cuenta (§3.3/§7 del plan). */
  private consultarDisponibilidad(): void {
    const cuenta = this.cuentaSeleccionada();
    this.disponibilidad.set(null);
    this.disponibilidadDesconocida.set(false);
    if (!cuenta) return;

    const hoy = this.funcionesDatos.formatearFechaParaBackend(new Date(), TipoFormatoFechaBackend.SOLO_FECHA)!;
    this.cargandoDisponibilidad.set(true);
    this.pagoS.disponibilidad(cuenta.codigo, hoy).subscribe({
      next: (d) => {
        this.cargandoDisponibilidad.set(false);
        this.disponibilidad.set(d);
      },
      error: () => {
        this.cargandoDisponibilidad.set(false);
        this.disponibilidadDesconocida.set(true);
      },
    });
  }

  origenLabel(origen: string): string {
    return ORIGEN_PAGO_LABELS[origen as OrigenPago] || origen;
  }

  /**
   * Solo `=== false` activa el aviso — con un WAR viejo el campo llega `undefined` y no se
   * muestra nada (docs/pagos/API-ASIGNAR-CUENTA-DESTINO.md §4.2/§5.2).
   */
  faltaCuentaDestino(pago: PagoPorAprobar): boolean {
    return pago.tieneCuentaDestino === false;
  }

  /** Además de faltarle la cuenta, el pago necesita tener titular: sin él no hay de dónde elegir una cuenta. */
  puedeAsignarCuenta(pago: PagoPorAprobar): boolean {
    return this.faltaCuentaDestino(pago) && pago.idTitular != null;
  }

  /** Abre el diálogo de cuentas del titular y, si asigna, recarga la bandeja (§4.2). */
  asignarCuenta(pago: PagoPorAprobar): void {
    if (pago.idTitular == null) return;

    this.dialog.open(AsignarCuentaDestinoDialogComponent, {
      width: '520px',
      data: {
        idPago: pago.id,
        idTitular: pago.idTitular,
        beneficiario: pago.beneficiario,
        idUsuario: this.appState.getIdUsuarioObligatorio(),
      },
    }).afterClosed().subscribe((mensaje: string | null) => {
      if (!mensaje) return;
      this.snackBar.open(mensaje, 'Cerrar', { duration: 5000, panelClass: ['snackbar-success'] });
      this.buscar();
    });
  }

  aprobar(): void {
    const cuenta = this.cuentaSeleccionada();
    if (!this.puedeAprobar() || !cuenta) return;

    this.aprobando.set(true);
    this.errorAprobar.set('');
    this.resultado.set(null);

    this.pagoS.aprobar({
      idsPagos: Array.from(this.seleccionados()),
      idCuentaBancaria: cuenta.codigo,
      formaPago: this.formaPago(),
      fechaPago: this.fechaPago() || undefined,
      idUsuario: this.appState.getIdUsuarioObligatorio(),
      agruparEnUnCheque: (this.puedeMarcarAgruparEnUnCheque() && this.agruparEnUnCheque()) || undefined,
    }).subscribe({
      next: (resp) => {
        this.aprobando.set(false);
        this.resultado.set(resp);
        mostrarAdvertencias(this.dialog, resp, 'Pagos aprobados con advertencia');
        this.snackBar.open(resp.mensaje || 'Pagos aprobados', 'Cerrar', {
          duration: 5000,
          panelClass: ['snackbar-success'],
        });
        this.buscar();
      },
      error: (err) => {
        this.aprobando.set(false);
        // El backend rechaza el lote completo si un solo pago no está
        // POR_APROBAR y nombra cuáles — no resumir este mensaje.
        this.errorAprobar.set(mensajeDeError(err, 'No se pudo aprobar el lote'));
      },
    });
  }

  cerrarResultado(): void {
    this.resultado.set(null);
  }

  /**
   * Anula un pago ingresado desde CxP que todavía no se aprobó. `POST /pgtr/anular/{id}` ya
   * existe y libera sola la factura de origen: `selectVigentesByFactura` no cuenta los pagos
   * ANULADO entre los vigentes, así que vuelve a quedar disponible para pagar sin un paso más.
   *
   * El backend rechaza (con mensaje) si el pago ya no admite anulación — no se duplica esa
   * regla acá: se muestra el mensaje tal cual llega.
   */
  anularPago(pago: PagoPorAprobar): void {
    const ref = this.dialog.open(MotivoDialogComponent, {
      width: '480px',
      data: {
        titulo: 'Anular pago',
        advertencia: 'Anular libera la factura: vuelve a quedar disponible para pagar.',
        textoConfirmar: 'Anular pago',
      },
    });

    ref.afterClosed().subscribe((motivo) => {
      if (!motivo) return;

      this.anulando.set(pago.id);
      this.pagoS.anular(pago.id, { motivo, idUsuario: this.appState.getIdUsuarioObligatorio() }).subscribe({
        next: () => {
          this.anulando.set(null);
          this.snackBar.open('Pago anulado.', 'Cerrar', { duration: 5000, panelClass: ['snackbar-success'] });
          this.buscar();
        },
        error: (err) => {
          this.anulando.set(null);
          this.snackBar.open(mensajeDeError(err, 'No se pudo anular el pago'), 'Cerrar', { duration: 6000 });
        },
      });
    });
  }
}
