import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute } from '@angular/router';
import { TitularSelectorDialogComponent } from '../../../../shared/components/titular-selector-dialog/titular-selector-dialog.component';
import {
  ESTADO_PAGO_LABELS,
  EstadoAplicacion,
  FORMA_PAGO_LABELS,
  FilaAbono,
  TIPO_DOC_PAGO_LABELS,
  TipoDocPago,
} from '../../../../shared/model/pagos-cobros/catalogos-aplicacion-pago';
import { MaterialFormModule } from '../../../../shared/modules/material-form.module';
import { AppStateService } from '../../../../shared/services/app-state.service';
import { empresaSesionCodigo } from '../../../../shared/services/empresa-sesion';
import { ExportService } from '../../../../shared/services/export.service';
import { FuncionesDatosService } from '../../../../shared/services/funciones-datos.service';
import { idUsuarioSesion } from '../../../../shared/services/usuario-sesion';
import { etiquetaTipoComprobanteFactura } from '../../../../shared/utils/tipo-comprobante-cxp.util';
import {
  AsientoRelacionado,
  DocumentoEstadoCuenta,
  RESUMEN_VACIO,
  ResumenEstadoCuenta,
  RolTitular,
  TIPOS_DOCUMENTO,
  TIPO_DOCUMENTO_LABELS,
  TipoDocumentoEstadoCuenta,
} from '../../model/estado-cuenta-titular';
import { Titular } from '../../model/titular';
import { NotaCreditoSaldoService } from '../../../cxp/service/nota-credito-saldo.service';
import {
  EstadoReporteDocumentos,
  FormatoReporteDocumentos,
  ReporteDocumentosService,
} from '../../../cxp/service/reporte-documentos.service';
import { EstadoCuentaTitularService } from '../../service/estado-cuenta-titular.service';

/** Filtro de estado de pago; agrupa varios estadoPago en una sola opción. */
type FiltroEstado = 'TODOS' | 'PENDIENTE' | 'PARCIAL' | 'PAGADA';

/**
 * Estado de cuenta de un titular, por rol. Reúne en una pantalla los
 * documentos emitidos y recibidos, su saldo, los abonos que los cancelaron,
 * los asientos contables que generaron y el saldo a favor por anticipos.
 *
 * Toda la consulta al backend ocurre una vez por titular/rol; los filtros son
 * locales y por eso responden al instante.
 */
@Component({
  selector: 'app-estado-cuenta-titular',
  standalone: true,
  imports: [CommonModule, FormsModule, MaterialFormModule, MatButtonToggleModule],
  templateUrl: './estado-cuenta-titular.component.html',
  styleUrl: './estado-cuenta-titular.component.scss',
})
export class EstadoCuentaTitularComponent implements OnInit {
  private estadoCuentaS = inject(EstadoCuentaTitularService);
  private notaCreditoS = inject(NotaCreditoSaldoService);
  private funcionesDatos = inject(FuncionesDatosService);
  private exportS = inject(ExportService);
  private reporteDocumentosS = inject(ReporteDocumentosService);
  private appState = inject(AppStateService);
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);
  private route = inject(ActivatedRoute);

  readonly RolTitular = RolTitular;
  readonly tiposDocumento = TIPOS_DOCUMENTO;

  // ─── Titular y rol ───────────────────────────────────────
  titular = signal<Titular | null>(null);
  rol = signal<RolTitular>(RolTitular.CLIENTE);

  // ─── Estado de la consulta ───────────────────────────────
  cargando = signal(false);
  consultado = signal(false);
  advertencias = signal<string[]>([]);
  /** Formato del archivo con detalle de pagos que se está descargando; deshabilita los botones de exportar. */
  descargandoDetalle = signal<FormatoReporteDocumentos | null>(null);
  private documentos = signal<DocumentoEstadoCuenta[]>([]);

  // ─── Saldo a favor de las notas de crédito (solo rol Proveedor) ───
  // docs/cxp/NC-EXCEDE-SALDO-FACTURA.md §7.4. `null` = no consultado o falló; el aviso distingue los dos.
  private saldosNotaCredito = signal<Map<number, number> | null>(null);
  avisoSaldoNotaCredito = signal('');

  // ─── Filtros (signals para que la grilla reaccione sola) ──
  fDesde = signal<Date | null>(null);
  fHasta = signal<Date | null>(null);
  fTipos = signal<TipoDocumentoEstadoCuenta[]>([]);
  fEstado = signal<FiltroEstado>('TODOS');
  fTexto = signal('');
  fSoloConSaldo = signal(false);
  fMontoDesde = signal<string>('');
  fMontoHasta = signal<string>('');

  // ─── Grilla ──────────────────────────────────────────────
  expandido = signal<string | null>(null);
  readonly columnas = [
    'expandir', 'tipo', 'numero', 'fecha', 'origen', 'estadoDoc',
    'total', 'aplicado', 'saldo', 'estado', 'asiento',
  ];
  readonly columnasAbono = ['fecha', 'tipo', 'documento', 'monto', 'estado', 'asiento'];

  /**
   * Documentos que pasan todos los filtros. Los anticipos se listan aparte
   * (son saldo a favor, no deuda) pero comparten los filtros de fecha y texto.
   */
  readonly documentosFiltrados = computed(() =>
    this.documentos().filter((d) => this.pasaFiltros(d))
  );

  /** Deuda: todo menos anticipos. Es lo que va en la grilla principal. */
  readonly documentosDeuda = computed(() =>
    this.documentosFiltrados().filter((d) => d.tipo !== TipoDocumentoEstadoCuenta.ANTICIPO)
  );

  /** Saldo a favor: anticipos con saldo o ya consumidos, según el filtro. */
  readonly anticipos = computed(() =>
    this.documentosFiltrados().filter((d) => d.tipo === TipoDocumentoEstadoCuenta.ANTICIPO)
  );

  readonly resumen = computed<ResumenEstadoCuenta>(() => {
    const filas = this.documentosFiltrados();
    if (!filas.length) return { ...RESUMEN_VACIO };

    const resumen: ResumenEstadoCuenta = { ...RESUMEN_VACIO, totalDocumentos: filas.length };

    for (const d of filas) {
      switch (d.tipo) {
        case TipoDocumentoEstadoCuenta.FACTURA:
          if (!this.documentoAutorizado(d)) break;
          resumen.totalFacturado += d.total;
          resumen.totalAbonado += Number(d.totalAplicado ?? 0);
          resumen.saldoPendiente += Number(d.saldoPendiente ?? 0);
          if (Number(d.saldoPendiente ?? 0) > 0) resumen.documentosPendientes++;
          break;
        case TipoDocumentoEstadoCuenta.NOTA_CREDITO:
          if (!this.documentoAutorizado(d)) break;
          resumen.totalNotasCredito += d.total;
          resumen.saldoNotasCredito += this.saldoNotaCredito(d) ?? 0;
          break;
        case TipoDocumentoEstadoCuenta.NOTA_DEBITO:
          if (!this.documentoAutorizado(d)) break;
          resumen.totalNotasDebito += d.total;
          break;
        case TipoDocumentoEstadoCuenta.RETENCION:
          resumen.totalRetenciones += d.total;
          break;
        case TipoDocumentoEstadoCuenta.ANTICIPO:
          resumen.saldoAnticipos += Number(d.saldoPendiente ?? 0);
          break;
      }
    }

    return resumen;
  });

  /** Cuántos filtros hay puestos; alimenta el badge de "filtros activos". */
  readonly filtrosActivos = computed(() => {
    let total = 0;
    if (this.fDesde()) total++;
    if (this.fHasta()) total++;
    if (this.fTipos().length) total++;
    if (this.fEstado() !== 'TODOS') total++;
    if (this.fTexto().trim()) total++;
    if (this.fSoloConSaldo()) total++;
    if (this.fMontoDesde().trim() || this.fMontoHasta().trim()) total++;
    return total;
  });

  ngOnInit(): void {
    // Solo se preselecciona el rol: el titular lo elige el usuario, porque la
    // cabecera necesita sus datos completos y no hay un getById por código.
    const rolParam = this.route.snapshot.queryParamMap.get('rol');
    if (rolParam) {
      this.rol.set(Number(rolParam) === RolTitular.PROVEEDOR ? RolTitular.PROVEEDOR : RolTitular.CLIENTE);
    }
  }

  // ═══ TITULAR Y CONSULTA ═════════════════════════════════

  get nombreTitular(): string {
    const t = this.titular();
    if (!t) return '';
    return t.razonSocial || t.nombre || t.identificacion || `Titular ${t.codigo}`;
  }

  get etiquetaRol(): string {
    return this.rol() === RolTitular.CLIENTE ? 'Cliente' : 'Proveedor';
  }

  /** Como cliente se cobra; como proveedor se paga. Cambia toda la lectura. */
  get etiquetaSaldo(): string {
    return this.rol() === RolTitular.CLIENTE ? 'Saldo por cobrar' : 'Saldo por pagar';
  }

  buscarTitular(): void {
    const rol = this.rol();
    this.dialog.open(TitularSelectorDialogComponent, {
      width: '1100px',
      maxWidth: '98vw',
      data: {
        rolCodigo: rol,
        rolNombre: rol === RolTitular.CLIENTE ? 'CLIENTE' : 'PROVEEDOR',
        titulo: rol === RolTitular.CLIENTE ? 'Buscar Cliente' : 'Buscar Proveedor',
      },
    }).afterClosed().subscribe((titular: Titular | null) => {
      if (!titular) return;
      this.titular.set(titular);
      this.consultar();
    });
  }

  /** Al cambiar de rol el titular puede no tenerlo: se limpia la consulta. */
  onCambioRol(): void {
    this.documentos.set([]);
    this.consultado.set(false);
    this.advertencias.set([]);
    this.limpiarSaldoNotaCredito();
    this.expandido.set(null);
    if (this.titular()) {
      this.consultar();
    }
  }

  consultar(): void {
    const titular = this.titular();
    if (!titular?.codigo) {
      this.snackBar.open('Seleccione un titular para consultar su estado de cuenta', 'Cerrar', { duration: 3500 });
      return;
    }

    this.cargando.set(true);
    this.advertencias.set([]);
    this.expandido.set(null);
    this.cargarSaldoNotaCredito(titular.codigo);

    this.estadoCuentaS.consultar(titular.codigo, this.rol()).subscribe({
      next: (resultado) => {
        this.documentos.set(resultado.documentos);
        this.advertencias.set(resultado.advertencias);
        this.cargando.set(false);
        this.consultado.set(true);
      },
      error: () => {
        this.documentos.set([]);
        this.cargando.set(false);
        this.consultado.set(true);
        this.snackBar.open('No se pudo consultar el estado de cuenta', 'Cerrar', { duration: 5000 });
      },
    });
  }

  // ═══ SALDO A FAVOR DE LAS NOTAS DE CRÉDITO ══════════════

  private limpiarSaldoNotaCredito(): void {
    this.saldosNotaCredito.set(null);
    this.avisoSaldoNotaCredito.set('');
  }

  /**
   * UNA llamada por titular (no una por NC: la pantalla ya hace N+1 con las facturas). Corre en
   * paralelo con la consulta principal; si falla, el estado de cuenta carga igual y la tarjeta
   * muestra «—» con un aviso — nunca se confunde con "sin saldo".
   */
  private cargarSaldoNotaCredito(codigoTitular: number): void {
    this.limpiarSaldoNotaCredito();
    if (this.rol() !== RolTitular.PROVEEDOR) return;

    const rolConsultado = this.rol();
    this.notaCreditoS.disponibles(codigoTitular, this.idEmpresaSesion()).subscribe({
      next: (lista) => {
        // Si mientras tanto cambió el rol o el titular, la respuesta ya no corresponde.
        if (this.rol() !== rolConsultado || this.titular()?.codigo !== codigoTitular) return;
        const mapa = new Map<number, number>();
        for (const n of lista ?? []) mapa.set(Number(n.idNotaCredito), Number(n.saldo ?? 0));
        this.saldosNotaCredito.set(mapa);
      },
      error: () => {
        if (this.rol() !== rolConsultado || this.titular()?.codigo !== codigoTitular) return;
        this.saldosNotaCredito.set(null);
        this.avisoSaldoNotaCredito.set('No se pudo consultar el saldo a favor de las notas de crédito; se muestra «—».');
      },
    });
  }

  /** Cargado solo en rol Proveedor y con respuesta válida; la tarjeta muestra «—» en cualquier otro caso. */
  get saldoNotaCreditoDisponible(): boolean {
    return this.rol() === RolTitular.PROVEEDOR && this.saldosNotaCredito() !== null;
  }

  /**
   * Saldo de una NC RECIBIDA según el endpoint, buscada por id; una NC que no viene en la respuesta
   * tiene saldo 0. `null` si no aplica (otro tipo/origen, rol Cliente) o si el endpoint no respondió.
   */
  saldoNotaCredito(d: DocumentoEstadoCuenta): number | null {
    if (d.tipo !== TipoDocumentoEstadoCuenta.NOTA_CREDITO || d.origen !== 'RECIBIDO') return null;
    const mapa = this.saldosNotaCredito();
    if (this.rol() !== RolTitular.PROVEEDOR || !mapa) return null;
    return mapa.get(Number(d.id)) ?? 0;
  }

  /** Saldo que muestra la columna: el de la NC recibida si aplica; si no, el propio de la fila. */
  saldoDeFila(d: DocumentoEstadoCuenta): number | null {
    if (d.tipo === TipoDocumentoEstadoCuenta.NOTA_CREDITO && d.origen === 'RECIBIDO' && this.rol() === RolTitular.PROVEEDOR) {
      return this.saldoNotaCredito(d);
    }
    return d.saldoPendiente ?? null;
  }

  private idEmpresaSesion(): number {
    return +(sessionStorage.getItem('idEmpresa') || localStorage.getItem('idEmpresa') || '0');
  }

  // ═══ FILTROS ════════════════════════════════════════════

  private pasaFiltros(d: DocumentoEstadoCuenta): boolean {
    // Un documento anulado no forma parte del estado de cuenta: no suma en las
    // tarjetas de resumen, no aparece en la grilla ni se exporta. Cada fuente
    // trae su propio ciclo de estados (ver estadosAnulados en el servicio);
    // `anulado` ya viene resuelto por documento.
    if (this.esAnulado(d)) return false;

    const tipos = this.fTipos();
    if (tipos.length && !tipos.includes(d.tipo)) return false;

    const texto = this.fTexto().trim().toLowerCase();
    if (texto) {
      const buscable = `${d.numero} ${d.observacion ?? ''} ${d.asiento?.numeroAlterno ?? ''}`.toLowerCase();
      if (!buscable.includes(texto)) return false;
    }

    const tiempo = this.estadoCuentaS.aTiempo(d.fecha);
    const desde = this.fDesde();
    const hasta = this.fHasta();
    if (desde && tiempo && tiempo < this.inicioDelDia(desde)) return false;
    if (hasta && tiempo && tiempo > this.finDelDia(hasta)) return false;

    const montoDesde = parseFloat(this.fMontoDesde().replace(',', '.'));
    const montoHasta = parseFloat(this.fMontoHasta().replace(',', '.'));
    if (Number.isFinite(montoDesde) && d.total < montoDesde) return false;
    if (Number.isFinite(montoHasta) && d.total > montoHasta) return false;

    if (this.fSoloConSaldo() && Number(d.saldoPendiente ?? 0) <= 0) return false;

    // El estado de pago solo existe en facturas y anticipos; el resto de
    // documentos se aplica entero, así que un filtro de estado los excluye.
    // Una factura sin saldo porque falló su consulta (saldoDesconocido) no se
    // excluye: no se puede clasificar, pero sigue siendo parte del estado de
    // cuenta y se muestra con saldo "—".
    const estado = this.fEstado();
    if (estado !== 'TODOS' && !d.saldoDesconocido) {
      if (d.saldoPendiente == null) return false;
      const saldo = Number(d.saldoPendiente ?? 0);
      const aplicado = Number(d.totalAplicado ?? 0);
      if (estado === 'PENDIENTE' && !(aplicado <= 0 && saldo > 0)) return false;
      if (estado === 'PARCIAL' && !(aplicado > 0 && saldo > 0)) return false;
      if (estado === 'PAGADA' && saldo > 0.005) return false;
    }

    return true;
  }

  alternarTipo(tipo: TipoDocumentoEstadoCuenta): void {
    const actuales = this.fTipos();
    this.fTipos.set(
      actuales.includes(tipo) ? actuales.filter((t) => t !== tipo) : [...actuales, tipo]
    );
  }

  /** Ya resuelto por el servicio según el ciclo de estados de la fuente del documento. */
  private esAnulado(d: DocumentoEstadoCuenta): boolean {
    return d.anulado === true;
  }

  /**
   * Solo como CLIENTE: una factura/NC/ND de venta (familia de estados CXC: 1 ingresada, 3
   * firmada, 4 enviada, 5 autorizada — los anulados 0/6 ya se filtraron con `anulado`) cuenta
   * como autorizada recién en estado 5. Mientras no lo esté se lista igual, pero no suma en el
   * resumen de la cabecera. El rol PROVEEDOR usa la familia CXP (0/1, sin este ciclo) y no se
   * toca.
   */
  documentoAutorizado(d: DocumentoEstadoCuenta): boolean {
    if (this.rol() !== RolTitular.CLIENTE) return true;
    const esFacturaLike = d.tipo === TipoDocumentoEstadoCuenta.FACTURA
      || d.tipo === TipoDocumentoEstadoCuenta.NOTA_CREDITO
      || d.tipo === TipoDocumentoEstadoCuenta.NOTA_DEBITO;
    return !esFacturaLike || d.estado === 5;
  }

  tipoActivo(tipo: TipoDocumentoEstadoCuenta): boolean {
    return this.fTipos().includes(tipo);
  }

  limpiarFiltros(): void {
    this.fDesde.set(null);
    this.fHasta.set(null);
    this.fTipos.set([]);
    this.fEstado.set('TODOS');
    this.fTexto.set('');
    this.fSoloConSaldo.set(false);
    this.fMontoDesde.set('');
    this.fMontoHasta.set('');
  }

  /** Atajos de periodo: lo que el usuario pide el 90% de las veces. */
  aplicarPeriodo(periodo: 'MES' | 'TRIMESTRE' | 'ANIO' | 'TODO'): void {
    const hoy = new Date();
    if (periodo === 'TODO') {
      this.fDesde.set(null);
      this.fHasta.set(null);
      return;
    }
    const desde = new Date(hoy);
    if (periodo === 'MES') desde.setMonth(hoy.getMonth() - 1);
    if (periodo === 'TRIMESTRE') desde.setMonth(hoy.getMonth() - 3);
    if (periodo === 'ANIO') desde.setFullYear(hoy.getFullYear() - 1);
    this.fDesde.set(desde);
    this.fHasta.set(hoy);
  }

  private inicioDelDia(fecha: Date): number {
    const d = new Date(fecha);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  private finDelDia(fecha: Date): number {
    const d = new Date(fecha);
    d.setHours(23, 59, 59, 999);
    return d.getTime();
  }

  // ═══ FILA EXPANDIDA: ABONOS Y ASIENTOS ══════════════════

  alternarExpansion(doc: DocumentoEstadoCuenta): void {
    if (this.expandido() === doc.clave) {
      this.expandido.set(null);
      return;
    }
    this.expandido.set(doc.clave);

    // Los abonos solo existen para facturas y se piden una sola vez.
    if (doc.tipo !== TipoDocumentoEstadoCuenta.FACTURA || doc.abonosCargados || doc.cargandoAbonos) {
      return;
    }

    doc.cargandoAbonos = true;
    // El endpoint sale de la FUENTE que trajo la fila (doc.saldo), no de adivinar por el dato:
    // la LQCC sí trae tipoComprobante ('03'), así que discriminar por su presencia/ausencia
    // confundía liquidaciones con facturas en los dos sentidos (P1, AUDITORIA-ESTADO-CUENTA-TITULAR.md).
    const tipoDocumento = doc.saldo === 'LIQUIDACION' ? 'LIQUIDACION' : 'FACTURA';
    this.estadoCuentaS.abonosDeFactura(doc.id, this.rol(), tipoDocumento).subscribe((abonos) => {
      doc.abonos = abonos;
      doc.abonosCargados = true;
      doc.cargandoAbonos = false;
      // La referencia cambia para que la grilla repinte los totales derivados.
      this.documentos.set([...this.documentos()]);
    });
  }

  estaExpandido(doc: DocumentoEstadoCuenta): boolean {
    return this.expandido() === doc.clave;
  }

  /**
   * Asientos que tocaron el documento: el propio de su contabilización más
   * el de cada abono que lo fue cancelando.
   */
  asientosDe(doc: DocumentoEstadoCuenta): AsientoRelacionado[] {
    const asientos: AsientoRelacionado[] = [];
    if (doc.asiento) asientos.push(doc.asiento);

    (doc.abonos ?? []).forEach((abono) => {
      if (!abono.asiento?.codigo) return;
      asientos.push({
        codigo: abono.asiento.codigo,
        numeroAlterno: abono.asiento.numeroAlterno,
        fecha: abono.fechaAplicacion,
        origen: `Abono · ${this.etiquetaTipoAbono(abono)}`,
        observaciones: abono.observacion ?? null,
      });
    });

    // Un mismo asiento puede aparecer por el documento y por un abono.
    const vistos = new Set<number>();
    return asientos.filter((a) => (vistos.has(a.codigo) ? false : vistos.add(a.codigo)));
  }

  etiquetaTipoAbono(abono: FilaAbono): string {
    if (abono.tipoDocPago === TipoDocPago.PAGO_DIRECTO && abono.formaPago != null) {
      const forma = FORMA_PAGO_LABELS[abono.formaPago];
      if (forma) return forma;
    }
    return TIPO_DOC_PAGO_LABELS[abono.tipoDocPago]?.texto ?? `Tipo ${abono.tipoDocPago}`;
  }

  documentoDeAbono(abono: FilaAbono): string {
    // El cruce estándar contra un anticipo llena `anticipoOrigen`, no `anticipo` (ese es el
    // histórico de movimiento negativo) — sin leer los dos, el abono salía sin número.
    const doc = abono.notaCredito ?? abono.retencionV2 ?? abono.retencion ?? abono.notaDebito
      ?? abono.anticipo ?? abono.anticipoOrigen;
    if (doc) return doc.numero ?? doc.numeroDoc ?? `N° ${doc.id ?? doc.codigo ?? ''}`;
    const partes = [abono.referencia, abono.banco].filter((p) => !!p);
    return partes.length ? partes.join(' — ') : '—';
  }

  abonoReversado(abono: FilaAbono): boolean {
    return abono.estado === EstadoAplicacion.REVERSADO;
  }

  // ═══ PRESENTACIÓN ═══════════════════════════════════════

  /**
   * "Facturas de compra" es una sola fuente (PGS.FCTC) que mezcla facturas cargadas por XML y
   * notas de venta ingresadas a mano (tipoComprobante '01'/'02') — la etiqueta de la fila sale
   * de ese campo, no del tipo de documento agrupado (§4.2 de
   * docs/cxp/API-NOTA-VENTA-COMPRA-MANUAL.md). Liquidaciones de compra comparte el mismo
   * `tipo: FACTURA` y SÍ trae su propio `tipoComprobante` ('03'), así que se distingue por
   * `doc.saldo` (la fuente), no por ese campo — de ahí el orden de los `if`.
   */
  etiquetaTipo(doc: DocumentoEstadoCuenta): string {
    if (doc.saldo === 'LIQUIDACION') {
      return 'Liquidación de compra';
    }
    if (doc.tipo === TipoDocumentoEstadoCuenta.FACTURA && doc.original?.tipoComprobante) {
      return etiquetaTipoComprobanteFactura(doc.original.tipoComprobante);
    }
    return TIPO_DOCUMENTO_LABELS[doc.tipo]?.etiqueta ?? doc.tipo;
  }

  iconoTipo(tipo: TipoDocumentoEstadoCuenta): string {
    return TIPO_DOCUMENTO_LABELS[tipo]?.icono ?? 'description';
  }

  claseTipo(tipo: TipoDocumentoEstadoCuenta): string {
    return `chip-${tipo.toLowerCase().replace('_', '-')}`;
  }

  /** Badge de estado de pago; los documentos sin saldo propio no llevan. */
  etiquetaEstadoPago(doc: DocumentoEstadoCuenta): { texto: string; clase: string } | null {
    if (doc.saldoPendiente == null) return null;

    if (doc.tipo === TipoDocumentoEstadoCuenta.ANTICIPO) {
      if (doc.saldoPendiente > 0.005) {
        return { texto: 'Disponible', clase: 'badge-pagada' };
      }
      return { texto: 'Consumido', clase: 'badge-neutro' };
    }

    const estado = doc.estadoPago
      ?? (doc.saldoPendiente <= 0.005 ? 3 : Number(doc.totalAplicado ?? 0) > 0 ? 2 : 1);
    return ESTADO_PAGO_LABELS[estado] ?? { texto: '—', clase: 'badge-neutro' };
  }

  formatearFecha(fecha: any): string {
    const d = this.funcionesDatos.convertirFechaDesdeBackend(fecha);
    if (!d) return '—';
    return d.toLocaleDateString('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  formatearMonto(monto: number | null | undefined): string {
    return (Number(monto) || 0).toLocaleString('es-EC', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  // ═══ EXPORTACIÓN ════════════════════════════════════════

  private filasExportables(): Record<string, string>[] {
    return this.documentosFiltrados().map((d) => ({
      tipo: this.etiquetaTipo(d),
      origen: d.origen === 'EMITIDO' ? 'Emitido' : 'Recibido',
      numero: d.numero,
      fecha: this.formatearFecha(d.fecha),
      total: this.formatearMonto(d.total),
      aplicado: d.totalAplicado != null ? this.formatearMonto(d.totalAplicado) : '',
      saldo: d.saldoPendiente != null ? this.formatearMonto(d.saldoPendiente) : '',
      estado: this.etiquetaEstadoPago(d)?.texto ?? '',
      asiento: d.asiento?.numeroAlterno ?? '',
    }));
  }

  private readonly cabecerasExport = [
    'Tipo', 'Origen', 'Número', 'Fecha', 'Total', 'Aplicado', 'Saldo', 'Estado', 'Asiento',
  ];

  private readonly clavesExport = [
    'tipo', 'origen', 'numero', 'fecha', 'total', 'aplicado', 'saldo', 'estado', 'asiento',
  ];

  private nombreArchivo(): string {
    const titular = (this.nombreTitular || 'titular').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_');
    return `EstadoCuenta_${titular}_${this.etiquetaRol}`;
  }

  exportarCSV(): void {
    if (!this.hayDatosParaExportar()) return;
    this.exportS.exportToCSV(
      this.filasExportables(),
      this.nombreArchivo(),
      this.cabecerasExport,
      this.clavesExport
    );
    this.snackBar.open('Exportación CSV iniciada', 'Cerrar', { duration: 2500 });
  }

  exportarPDF(): void {
    if (!this.hayDatosParaExportar()) return;
    const r = this.resumen();
    const identificacion = this.titular()?.identificacion?.trim();
    const lineasCabecera = [
      `${this.nombreTitular} (${this.etiquetaRol})`,
      ...(identificacion ? [`Identificación: ${identificacion}`] : []),
      `${this.etiquetaSaldo}: ${this.formatearMonto(r.saldoPendiente)}`,
    ];

    this.exportS.exportToPDF(
      this.filasExportables(),
      this.nombreArchivo(),
      'Estado de Cuenta',
      this.cabecerasExport,
      this.clavesExport,
      lineasCabecera
    );
    this.snackBar.open('Generando PDF...', 'Cerrar', { duration: 2500 });
  }

  /**
   * Archivo del reporte de documentos por tercero (PDF o Excel) con el detalle de cómo y cuándo se
   * pagó cada factura. Lo arma el backend; docs/cxp/API-ESTADO-CUENTA-DETALLE-PAGOS.md §5 F1.
   */
  exportarDetalle(formato: FormatoReporteDocumentos): void {
    if (this.descargandoDetalle()) return;
    // Misma guarda que el resumen: sin documentos con los filtros actuales no se descarga.
    if (!this.hayDatosParaExportar()) return;

    const titular = this.titular();
    if (!titular?.codigo) return;
    const idEmpresa = empresaSesionCodigo() ?? this.appState.getEmpresa()?.codigo ?? null;
    if (!idEmpresa) {
      this.snackBar.open('No se pudo determinar la empresa de la sesión.', 'Cerrar', { duration: 5000 });
      return;
    }

    const noAplicados = this.filtrosQueElDetalleNoAplica();
    if (noAplicados.length) {
      this.snackBar.open(
        `El detalle de pagos no aplica estos filtros: ${noAplicados.join(', ')}; incluye todas las facturas del titular en el rango y estado elegidos.`,
        'Cerrar',
        { duration: 9000 }
      );
    }

    const nombre = `${this.nombreArchivo()}_detalle.${formato === 'PDF' ? 'pdf' : 'xlsx'}`;
    this.descargandoDetalle.set(formato);
    this.reporteDocumentosS
      .descargar(this.rol() === RolTitular.CLIENTE ? 'cxc' : 'cxp', {
        idEmpresa,
        idTitular: titular.codigo,
        idUsuario: idUsuarioSesion(),
        desde: this.fechaIso(this.fDesde()),
        hasta: this.fechaIso(this.fHasta()),
        estado: this.estadoParaReporte(),
        formato,
      })
      .subscribe({
        next: (archivo) => {
          this.descargandoDetalle.set(null);
          const url = URL.createObjectURL(archivo);
          const enlace = document.createElement('a');
          enlace.href = url;
          enlace.download = nombre;
          enlace.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        },
        error: (mensaje: string) => {
          this.descargandoDetalle.set(null);
          this.snackBar.open(mensaje, 'Cerrar', { duration: 7000 });
        },
      });
  }

  /** Estado del reporte: no distingue PENDIENTE de PARCIAL, así que ambos (y «solo con saldo») van como CON_SALDO. */
  private estadoParaReporte(): EstadoReporteDocumentos {
    const estado = this.fEstado();
    if (estado === 'TODOS' && !this.fSoloConSaldo()) return 'TODOS';
    if (estado === 'PENDIENTE' || estado === 'PARCIAL' || this.fSoloConSaldo()) return 'CON_SALDO';
    return 'PAGADOS'; // PAGADA
  }

  /** Filtros de la pantalla que el reporte del backend no recibe. No bloquea la descarga: solo se avisa. */
  private filtrosQueElDetalleNoAplica(): string[] {
    const lista: string[] = [];
    if (this.fTexto().trim()) lista.push('texto');
    if (this.fMontoDesde().trim() || this.fMontoHasta().trim()) lista.push('monto');
    if (this.fTipos().length) lista.push('tipos de documento');
    if (this.fEstado() === 'PENDIENTE' || this.fEstado() === 'PARCIAL') {
      lista.push(`estado ${this.fEstado() === 'PENDIENTE' ? 'Pendiente' : 'Parcial'} (el detalle trae ambos juntos)`);
    }
    return lista;
  }

  /** yyyy-MM-dd con la fecha local; vacío si no está puesta. Nunca un `Date` crudo ni zona horaria. */
  private fechaIso(fecha: Date | null): string {
    if (!fecha) return '';
    const dos = (n: number) => String(n).padStart(2, '0');
    return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
  }

  private hayDatosParaExportar(): boolean {
    if (this.documentosFiltrados().length) return true;
    this.snackBar.open('No hay documentos para exportar con los filtros actuales', 'Cerrar', { duration: 3500 });
    return false;
  }
}
