import { CommonModule } from '@angular/common';
import { AfterViewChecked, AfterViewInit, Component, ElementRef, OnInit, ViewChild, inject, signal } from '@angular/core';
import { FormsModule, ReactiveFormsModule, UntypedFormControl } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatPaginator } from '@angular/material/paginator';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableDataSource } from '@angular/material/table';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PermisosService } from '../../../../../shared/services/permisos.service';
import { Permisos } from '../../../../../shared/model/permisos';
import { DatosBusqueda } from '../../../../../shared/model/datos-busqueda/datos-busqueda';
import { TipoComandosBusqueda } from '../../../../../shared/model/datos-busqueda/tipo-comandos-busqueda';
import { TipoDatosBusqueda as TipoDatos } from '../../../../../shared/model/datos-busqueda/tipo-datos-busqueda';
import { MaterialFormModule } from '../../../../../shared/modules/material-form.module';
import { AppStateService } from '../../../../../shared/services/app-state.service';
import { ExportService } from '../../../../../shared/services/export.service';
import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { mensajeDeError } from '../../../../../shared/utils/mensaje-error.util';
import { DocumentoCxp } from '../../../model/documento-cxp';
import { FacturaCompra } from '../../../model/factura-compra';
import { AnularDocumentoCompraRequest, MovimientoRelacionadoCompra } from '../../../model/anulacion-documento-compra';
import { HistorialAbonosFacturaComponent } from '../../pagos/historial-abonos-factura/historial-abonos-factura.component';
import { ReembolsosFacturaComponent } from '../reembolsos-factura/reembolsos-factura.component';
import {
  AnularDocumentoCompraDialogComponent,
  AnularDocumentoCompraDialogResult,
} from '../dialogs/anular-documento-compra-dialog/anular-documento-compra-dialog.component';
import { CargaDocumentosService, DescargaXmlResponse } from '../../../service/carga-documentos.service';
import { SustentoTributarioService } from '../../../service/sustento-tributario.service';
import { CatalogoSustento } from '../../../model/sustento-tributario';
import { DetalleFacturaCompraService } from '../../../service/detalle-factura-compra.service';
import { DetalleLiquidacionCompraCompraService } from '../../../service/detalle-liquidacion-compra-compra.service';
import { DetalleNotaCreditoCompraService } from '../../../service/detalle-nota-credito-compra.service';
import { DetalleNotaDebitoCompraService } from '../../../service/detalle-nota-debito-compra.service';
import { DetalleRetencionCompraService } from '../../../service/detalle-retencion-compra.service';
import { DetalleRetencionCompraV2Service } from '../../../service/detalle-retencion-compra-v2.service';
import { DocumentoCxpService } from '../../../service/documento-cxp.service';
import { FacturaCompraService } from '../../../service/factura-compra.service';
import { FormaPagoFacturaCompraService } from '../../../service/forma-pago-factura-compra.service';
import { FormaPagoLiquidacionCompraCompraService } from '../../../service/forma-pago-liquidacion-compra-compra.service';
import { LiquidacionCompraCompraService } from '../../../service/liquidacion-compra-compra.service';
import { NotaCreditoCompraService } from '../../../service/nota-credito-compra.service';
import { NotaDebitoCompraService } from '../../../service/nota-debito-compra.service';
import { RetencionCompraService } from '../../../service/retencion-compra.service';
import { RetencionCompraV2Service } from '../../../service/retencion-compra-v2.service';
import { MENSAJE_SIN_USUARIO_SESION, nombreUsuarioSesion } from '../../../../../shared/utils/usuario-sesion.util';

/** Tablas destino de compra que sí admiten anulación (ítem 12/13, 2026-08-28). Las retenciones quedan fuera: sin endpoint. */
const TABLAS_ANULABLES = ['FACTURA_COMPRA', 'LIQUIDACION_COMPRA', 'LIQUIDACION_COMPRA_COMPRA', 'NOTA_CREDITO_COMPRA', 'NOTA_DEBITO_COMPRA'];
/** La liquidación de compra no tiene movimientos que cascadear — anulación simple, sin consulta previa. */
const TABLAS_LIQUIDACION = ['LIQUIDACION_COMPRA', 'LIQUIDACION_COMPRA_COMPRA'];

/**
 * Nota de venta de compra manual — vive en la MISMA tabla que la factura de compra electrónica
 * (`FacturaCompraServiceImpl.registrarNotaVentaManual` graba en `FacturaCompra`, distinguida por
 * `tipoComprobante`), no en una tabla propia. Por eso nunca aparece en `DocumentoCxp` (el índice
 * que arma la carga de documentos XML/SRI — no hay XML detrás de una nota de venta física) y esta
 * pantalla no la encontraba: no era un filtro que faltaba, era una fuente de datos que faltaba.
 * `'02'` copiado tal cual de `FacturaCompraServiceImpl.TIPO_COMPROBANTE_NOTA_VENTA` (saaBE).
 */
const TIPO_COMPROBANTE_NOTA_VENTA = '02';
/** Tabla destino sintética (no existe en el backend) para que la nota de venta entre en el mismo combo/grid que el resto. */
const TABLA_NOTA_VENTA = 'NOTA_VENTA_COMPRA';

/**
 * Columnas del detalle de una retención (RTCM/DRCM y RCV2/DRC2 comparten los
 * mismos nombres de campo en el backend). Ojo: son `codRetencion`,
 * `porcentajeReten` y `valorReten` — no `codigoRetencion`/`porcentaje`/
 * `valorRetenido`, que dejaban la tabla con las celdas en blanco.
 */
const COLUMNAS_RETENCION = ['codRetencion', 'codImpuesto', 'numDocReten', 'baseImponible', 'porcentajeReten', 'valorReten'];

@Component({
  selector: 'app-consulta-documentos',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, MaterialFormModule, HistorialAbonosFacturaComponent, ReembolsosFacturaComponent],
  templateUrl: './consulta-documentos.component.html',
  styleUrl: './consulta-documentos.component.scss',
})
export class ConsultaDocumentosComponent implements OnInit, AfterViewInit, AfterViewChecked {
  @ViewChild('filtroFechaDesdeInput', { read: ElementRef }) filtroFechaDesdeInputRef!: ElementRef<HTMLInputElement>;
  @ViewChild('filtroFechaHastaInput', { read: ElementRef }) filtroFechaHastaInputRef!: ElementRef<HTMLInputElement>;
  @ViewChild(MatPaginator) paginator?: MatPaginator;

  private snackBar = inject(MatSnackBar);
  private route = inject(ActivatedRoute);
  private funcionesDatosS = inject(FuncionesDatosService);
  private dialog = inject(MatDialog);
  private permisosService = inject(PermisosService);
  private appState = inject(AppStateService);
  private exportService = inject(ExportService);

  private _rawFiltroFechaDesde = '';
  private _rawFiltroFechaHasta = '';
  private docService = inject(DocumentoCxpService);
  private cargaDocumentosService = inject(CargaDocumentosService);
  private sustentoService = inject(SustentoTributarioService);
  private facturaService = inject(FacturaCompraService);
  private detalleFacturaService = inject(DetalleFacturaCompraService);
  private formaPagoFacturaService = inject(FormaPagoFacturaCompraService);
  private liqService = inject(LiquidacionCompraCompraService);
  private detalleLiqService = inject(DetalleLiquidacionCompraCompraService);
  private formaPagoLiqService = inject(FormaPagoLiquidacionCompraCompraService);
  private ncService = inject(NotaCreditoCompraService);
  private detalleNcService = inject(DetalleNotaCreditoCompraService);
  private ndService = inject(NotaDebitoCompraService);
  private detalleNdService = inject(DetalleNotaDebitoCompraService);
  private retService = inject(RetencionCompraService);
  private detalleRetService = inject(DetalleRetencionCompraService);
  private retV2Service = inject(RetencionCompraV2Service);
  private detalleRetV2Service = inject(DetalleRetencionCompraV2Service);

  // Vista
  vista: 'lista' | 'detalle' = 'lista';
  cargando = signal(false);
  cargandoDetalle = signal(false);
  errorDetalle = signal('');

  // Lista (usa DocumentoCxp estado=3 como índice)
  todosDocumentos: DocumentoCxp[] = [];
  dsDocumentos = new MatTableDataSource<DocumentoCxp>([]);
  columnas = ['tipoComprobante', 'tipoTablaDestino', 'rucEmisor', 'razonSocialEmisor', 'serieComprobante', 'fechaEmision', 'valorSinImpuestos', 'iva', 'importeTotal', 'acciones'];

  // Filtros
  filtroRuc = '';
  filtroProveedor = '';
  filtroTipo = '';
  filtroFechaDesdeControl = new UntypedFormControl(null);
  filtroFechaHastaControl = new UntypedFormControl(null);

  /**
   * Ítem 12 — plegado/desplegado del panel de filtros. Arranca desplegado; se pliega solo la
   * primera vez que llegan resultados, salvo que el usuario ya haya elegido un estado antes (ese
   * se respeta siempre, esté cargando lo que esté cargando). Se recuerda en localStorage por
   * usuario, con try/catch: si el storage falla, arranca desplegado.
   */
  panelFiltrosExpanded = signal(true);
  private preferenciaFiltrosGuardada = false;

  // Detalle — datos reales de la tabla destino
  docSeleccionado: DocumentoCxp | null = null;
  docReal: any = null;
  detallesDoc = new MatTableDataSource<any>([]);
  formasPagoDoc: any[] = [];
  columnasDetalle: string[] = [];

  // Anulación (ítem 12/13, 2026-08-28)
  consultandoMovimientos = signal(false);
  anulando = signal(false);

  /** Id del DocumentoCxp cuyo XML se está bajando; null si ninguno (ítem 11). */
  descargandoXml = signal<number | null>(null);

  // Visor de XML (ficha del documento): el contenido se muestra tal como está guardado.
  xmlVisible = signal(false);
  xmlCargando = signal(false);
  xmlContenido = signal('');
  xmlInfo = signal('');
  /** Mensaje cuando no hay XML que mostrar: los 404 del endpoint son casos normales, no fallos. */
  xmlAviso = signal('');
  xmlAvisoEsError = signal(false);

  /** Tabla 5 del ATS (código → descripción). Se pide una vez; si falla, la ficha muestra solo el código. */
  private catalogoSustento: CatalogoSustento | null = null;

  private get idEmpresa(): number { return Number(localStorage.getItem('empresaCodigo') || localStorage.getItem('empresaId') || 1); }

  ngOnInit(): void {
    this.cargarPreferenciaPanelFiltros();
    this.cargar();
    this.abrirDocumentoDeLaUrl();
  }

  /**
   * `?documento=<id de DCXP>`: llega desde Gestión de documentos («Ir a anular la factura»). Se pide
   * por id porque la lista solo trae los REGISTRADO(3), y un comprobante con la contabilidad anulada
   * está en 2.
   */
  private abrirDocumentoDeLaUrl(): void {
    const id = Number(this.route.snapshot.queryParamMap.get('documento'));
    if (!Number.isInteger(id) || id <= 0) return;
    this.cargaDocumentosService.getDocumento(id).subscribe({
      next: (doc) => {
        if (!doc?.idDocumentoBD) {
          this.snackBar.open('El documento no tiene un comprobante registrado', 'Cerrar', { duration: 6000 });
          return;
        }
        this.verDetalle(doc);
      },
      error: (err: any) => this.snackBar.open(mensajeDeError(err, 'No se pudo abrir el documento'), 'Cerrar', { duration: 6000 }),
    });
  }

  ngAfterViewInit(): void {
    this.conectarPaginador();
  }

  /**
   * Idempotente (docs/logica-negocio/REGISTRO-RESERVAS-EQUIPOS.md §9): el paginador vive detrás
   * de un `@if (cargando()) {...} @else {...}` que arranca en `cargando()=true`, así que
   * `@ViewChild` resuelve `undefined` en `ngAfterViewInit`. Se reintenta acá, y solo se reasigna
   * cuando la referencia realmente cambió — si no, el enganche real nunca llega a pasar.
   */
  ngAfterViewChecked(): void {
    this.conectarPaginador();
  }

  private conectarPaginador(): void {
    if (this.paginator && this.dsDocumentos.paginator !== this.paginator) {
      this.dsDocumentos.paginator = this.paginator;
    }
  }

  // ─── FILTROS PLEGABLES (ítem 12) ────────────────────────

  private storageKeyPanelFiltros(): string {
    return `cxp.consultaDocumentos.filtrosExpandido.${this.usuarioSesion()}`;
  }

  private cargarPreferenciaPanelFiltros(): void {
    try {
      const guardado = localStorage.getItem(this.storageKeyPanelFiltros());
      if (guardado != null) {
        this.panelFiltrosExpanded.set(guardado === '1');
        this.preferenciaFiltrosGuardada = true;
      }
    } catch {
      // localStorage no disponible: arranca desplegado (valor por defecto del signal).
    }
  }

  onPanelFiltrosToggle(expandido: boolean): void {
    this.panelFiltrosExpanded.set(expandido);
    this.preferenciaFiltrosGuardada = true;
    try {
      localStorage.setItem(this.storageKeyPanelFiltros(), expandido ? '1' : '0');
    } catch {
      // Sin persistencia disponible: el plegado de esta sesión igual funciona en memoria.
    }
  }

  /** Texto de una línea para la cabecera del panel plegado — vacío = "Sin filtros activos". */
  resumenFiltros(): string {
    const partes: string[] = [];
    if (this.filtroRuc.trim()) partes.push(`RUC ${this.filtroRuc.trim()}`);
    if (this.filtroProveedor.trim()) partes.push(`Proveedor: ${this.filtroProveedor.trim()}`);
    if (this.filtroTipo.trim()) partes.push(`Tipo: ${this.filtroTipo.trim()}`);
    const desde = this.filtroFechaDesdeControl.value as Date | null;
    const hasta = this.filtroFechaHastaControl.value as Date | null;
    if (desde || hasta) {
      const fmt = (d: Date | null) => d ? (this.funcionesDatosS.formatoFecha(d, FuncionesDatosService.SOLO_FECHA) || '') : '…';
      partes.push(`${fmt(desde)}–${fmt(hasta)}`);
    }
    return partes.join(' · ');
  }

  // ─── LISTA ─────────────────────────────────────────────

  cargar(): void {
    this.cargando.set(true);
    // Búsqueda nueva: se descarta el resaltado de "última fila vista" (ver volverLista()).
    this.docSeleccionado = null;
    forkJoin({
      documentos: this.docService.getByEmpresaEstado(this.idEmpresa, 3),
      // Las notas de venta no están en DocumentoCxp (ver TABLA_NOTA_VENTA arriba): se traen
      // aparte, directo de FacturaCompra, y se agregan a la misma lista. Si este fetch falla no
      // se pierde el resto de la pantalla — es un agregado, no la fuente principal. Pero el fallo
      // se avisa: "sin filas" llega como 200/lista vacía (no entra acá), un error de verdad sí.
      notasVenta: this.facturaService.selectByCriteria(this.criteriosNotaVentaManual()).pipe(
        catchError((err) => {
          this.snackBar.open(mensajeDeError(err, 'No se pudieron cargar las notas de venta'), 'Cerrar', { duration: 6000 });
          return of(null);
        }),
      ),
    }).subscribe({
      next: ({ documentos, notasVenta }) => {
        const sinteticos = (notasVenta || []).map((f) => this.notaVentaComoDocumentoCxp(f));
        this.todosDocumentos = [...(documentos || []), ...sinteticos];
        this.aplicarFiltros();
        // Arranca plegado cuando ya hay resultados, salvo que el usuario ya haya elegido un
        // estado antes (ese se respeta siempre — ver cargarPreferenciaPanelFiltros()).
        if (!this.preferenciaFiltrosGuardada && this.todosDocumentos.length > 0) {
          this.panelFiltrosExpanded.set(false);
        }
        this.cargando.set(false);
      },
      error: () => { this.snackBar.open('No se pudo cargar los documentos', 'Cerrar', { duration: 4000 }); this.cargando.set(false); },
    });
  }

  /** `empresa.codigo` (campo padre: `empresa` es un @ManyToOne) + `tipoComprobante = '02'` (plano) sobre FacturaCompra. */
  private criteriosNotaVentaManual(): DatosBusqueda[] {
    const dbEmpresa = new DatosBusqueda();
    dbEmpresa.asignaValorConCampoPadre(TipoDatos.LONG, 'empresa', 'codigo', String(this.idEmpresa), TipoComandosBusqueda.IGUAL);

    const dbTipo = new DatosBusqueda();
    dbTipo.asignaUnCampoSinTrunc(TipoDatos.STRING, 'tipoComprobante', TIPO_COMPROBANTE_NOTA_VENTA, TipoComandosBusqueda.IGUAL);
    dbTipo.setNumeroCampoRepetido(0);

    return [dbEmpresa, dbTipo];
  }

  /**
   * Adapta una `FacturaCompra` (tipoComprobante='02') a la forma `DocumentoCxp` que ya consume
   * toda la pantalla (lista, filtros, `verDetalle`). Los campos que ningún lugar de esta pantalla
   * lee (`empresa`, `periodoContable`, `claveAcceso`, auditoría de carga XML) quedan con un valor
   * vacío — no aplican a un documento que nunca tuvo XML.
   */
  private notaVentaComoDocumentoCxp(f: FacturaCompra): DocumentoCxp {
    return {
      id: -Number(f.id), // negativo a propósito: nunca colisiona con un id real de DocumentoCxp
      empresa: null as any,
      periodoContable: null as any,
      claveAcceso: '',
      rucEmisor: f.titular?.identificacion || '',
      razonSocialEmisor: f.titular?.razonSocial || f.titular?.nombre || '',
      tipoComprobante: 'Nota de Venta',
      serieComprobante: f.numero || '',
      fechaAutorizacion: '',
      fechaEmision: this.strFecha(f.fecha),
      valorSinImpuestos: Number(f.subtotal || 0),
      iva: Number(f.vIVA || 0),
      importeTotal: Number(f.total || 0),
      estadoDocumento: 3,
      pathXml: '',
      idDocumentoBD: f.id,
      tipoTablaDestino: TABLA_NOTA_VENTA,
      novedad: '',
      estadoNovedad: 3,
      fechaRegistroBD: '',
      usuarioRegistroBD: 0,
      fechaCargaXml: '',
      usuarioCargaXml: 0,
      fechaReversion: '',
      usuarioReversion: 0,
    };
  }

  buscar(): void { this.aplicarFiltros(); }

  limpiarFiltros(): void {
    this.filtroRuc = ''; this.filtroProveedor = ''; this.filtroTipo = '';
    this.filtroFechaDesdeControl.setValue(null, { emitEvent: false });
    this.filtroFechaHastaControl.setValue(null, { emitEvent: false });
    setTimeout(() => {
      if (this.filtroFechaDesdeInputRef?.nativeElement) this.filtroFechaDesdeInputRef.nativeElement.value = '';
      if (this.filtroFechaHastaInputRef?.nativeElement) this.filtroFechaHastaInputRef.nativeElement.value = '';
    });
    this.aplicarFiltros();
  }

  private aplicarFiltros(): void {
    let r = [...this.todosDocumentos];
    if (this.filtroRuc.trim()) r = r.filter(d => d.rucEmisor?.toLowerCase().includes(this.filtroRuc.trim().toLowerCase()));
    if (this.filtroProveedor.trim()) r = r.filter(d => d.razonSocialEmisor?.toLowerCase().includes(this.filtroProveedor.trim().toLowerCase()));
    if (this.filtroTipo.trim()) r = r.filter(d => d.tipoComprobante?.toLowerCase().includes(this.filtroTipo.trim().toLowerCase()));
    const desde = this.toISODate(this.filtroFechaDesdeControl.value);
    const hasta = this.toISODate(this.filtroFechaHastaControl.value);
    if (desde) r = r.filter(d => this.strFecha(d.fechaEmision) >= desde);
    if (hasta) r = r.filter(d => this.strFecha(d.fechaEmision) <= hasta);
    this.dsDocumentos.data = r;
  }

  /** Exporta lo que está filtrado en pantalla — mismas columnas visibles, montos con punto decimal (ExportService.formatCSVValue ya usa toFixed). */
  exportarCSV(): void {
    const filas = this.dsDocumentos.data;
    if (!filas.length) {
      this.snackBar.open('No hay documentos para exportar', 'Cerrar', { duration: 3500 });
      return;
    }

    const plano = filas.map((d) => ({
      tipo: d.tipoComprobante,
      registradoEn: this.tipoTablaLabel(d.tipoTablaDestino),
      ruc: d.rucEmisor,
      proveedor: d.razonSocialEmisor,
      numero: d.serieComprobante,
      fecha: this.strFecha(d.fechaEmision),
      subtotal: Number(d.valorSinImpuestos || 0),
      iva: Number(d.iva || 0),
      total: Number(d.importeTotal || 0),
    }));

    const headers = ['Tipo', 'Registrado en', 'RUC', 'Proveedor', 'N° Documento', 'Fecha Emisión', 'Subtotal', 'IVA', 'Total'];
    const keys = ['tipo', 'registradoEn', 'ruc', 'proveedor', 'numero', 'fecha', 'subtotal', 'iva', 'total'];
    this.exportService.exportToCSV(plano, `consulta_documentos_cxp_${this.fechaArchivo()}`, headers, keys);
    this.snackBar.open('Exportación CSV iniciada', 'Cerrar', { duration: 2500 });
  }

  private fechaArchivo(): string {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}${mm}${dd}`;
  }

  private toISODate(date: Date | null): string {
    if (!date) return '';
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // ─── DETALLE ──────────────────────────────────────────

  /**
   * Criterios para traer las líneas hijas de un documento.
   *
   * El endpoint genérico selectByCriteria espera una lista de DatosBusqueda,
   * no un objeto plano como `{ factura: { id } }`: con esa forma el backend no
   * arma el filtro y la pantalla queda "sin líneas de detalle" sin ningún error
   * visible. Ver docs/transversal/guia-selectByCriteria.md.
   */
  private criteriosPorPadre(campoPadre: string, id: number): DatosBusqueda[] {
    const criterio = new DatosBusqueda();
    criterio.asignaValorConCampoPadre(
      TipoDatos.LONG, campoPadre, 'id', String(id), TipoComandosBusqueda.IGUAL,
    );
    criterio.setNumeroCampoRepetido(0);
    return [criterio];
  }

  verDetalle(doc: DocumentoCxp): void {
    this.docSeleccionado = doc;
    this.docReal = null;
    this.detallesDoc.data = [];
    this.formasPagoDoc = [];
    this.errorDetalle.set('');
    this.cerrarXml();
    this.cargarCatalogoSustento();
    this.vista = 'detalle';
    this.cargandoDetalle.set(true);
    const id = doc.idDocumentoBD;

    switch (doc.tipoTablaDestino) {
      // La nota de venta manual ES una FacturaCompra (tipoComprobante='02', ver TABLA_NOTA_VENTA
      // arriba): mismo detalle, mismas formas de pago, mismo servicio — solo cambia de dónde
      // salió la fila de la lista (FacturaCompra directo, no DocumentoCxp).
      case 'FACTURA_COMPRA':
      case TABLA_NOTA_VENTA:
        this.columnasDetalle = ['descripcion', 'cantidad', 'valor', 'subTotal', 'descuento', 'baseImponible', 'porcentajeIVA', 'valorIVA', 'total'];
        forkJoin({
          cab: this.facturaService.getById(id).pipe(catchError(() => of(null))),
          det: this.detalleFacturaService.selectByCriteria(this.criteriosPorPadre('factura', id)).pipe(this.capturarErrorDetalle()),
          fp:  this.formaPagoFacturaService.selectByCriteria(this.criteriosPorPadre('factura', id)).pipe(catchError(() => of([]))),
        }).subscribe(({ cab, det, fp }) => {
          this.docReal = cab; this.detallesDoc.data = det || []; this.formasPagoDoc = fp || []; this.cargandoDetalle.set(false);
        });
        break;

      // El backend graba las liquidaciones como LIQUIDACION_COMPRA_COMPRA
      // (ProcesoCargaDocumentosServiceImpl); LIQUIDACION_COMPRA queda por
      // registros antiguos.
      case 'LIQUIDACION_COMPRA':
      case 'LIQUIDACION_COMPRA_COMPRA':
        this.columnasDetalle = ['descripcion', 'cantidad', 'valor', 'subTotal', 'descuento', 'baseImponible', 'porcentajeIVA', 'valorIVA', 'total'];
        forkJoin({
          cab: this.liqService.getById(id).pipe(catchError(() => of(null))),
          det: this.detalleLiqService.selectByCriteria(this.criteriosPorPadre('liquidacion', id)).pipe(this.capturarErrorDetalle()),
          fp:  this.formaPagoLiqService.selectByCriteria(this.criteriosPorPadre('liquidacion', id)).pipe(catchError(() => of([]))),
        }).subscribe(({ cab, det, fp }) => {
          this.docReal = cab; this.detallesDoc.data = det || []; this.formasPagoDoc = fp || []; this.cargandoDetalle.set(false);
        });
        break;

      case 'NOTA_CREDITO_COMPRA':
        this.columnasDetalle = ['descripcion', 'cantidad', 'valor', 'subTotal', 'descuento', 'baseImponible', 'porcentajeIVA', 'valorIVA', 'total'];
        forkJoin({
          cab: this.ncService.getById(id).pipe(catchError(() => of(null))),
          det: this.detalleNcService.selectByCriteria(this.criteriosPorPadre('notaCredito', id)).pipe(this.capturarErrorDetalle()),
        }).subscribe(({ cab, det }) => {
          this.docReal = cab; this.detallesDoc.data = det || []; this.cargandoDetalle.set(false);
        });
        break;

      case 'NOTA_DEBITO_COMPRA':
        this.columnasDetalle = ['descripcion', 'valor', 'baseImponible', 'porcentajeIVA', 'valorIVA', 'total'];
        forkJoin({
          cab: this.ndService.getById(id).pipe(catchError(() => of(null))),
          det: this.detalleNdService.selectByCriteria(this.criteriosPorPadre('notaDebito', id)).pipe(this.capturarErrorDetalle()),
        }).subscribe(({ cab, det }) => {
          this.docReal = cab; this.detallesDoc.data = det || []; this.cargandoDetalle.set(false);
        });
        break;

      // Retención "clásica" (PGS.RTCM). Sólo quedan registros antiguos: la carga
      // de documentos actual manda todo comprobante de retención a la V2.
      case 'RETENCION_COMPRA':
        this.columnasDetalle = COLUMNAS_RETENCION;
        forkJoin({
          cab: this.retService.getById(id).pipe(catchError(() => of(null))),
          det: this.detalleRetService.selectByCriteria(this.criteriosPorPadre('retencion', id)).pipe(this.capturarErrorDetalle()),
        }).subscribe(({ cab, det }) => {
          this.docReal = cab; this.detallesDoc.data = det || []; this.cargandoDetalle.set(false);
        });
        break;

      // Retención V2 (PGS.RCV2 + PGS.DRC2). Es la tabla destino que usa hoy la
      // carga de documentos tanto para "Comprobante de Retención" como para
      // "Comprobante de Retención electrónica versión 2.0".
      case 'RETENCION_COMPRA_V2':
        this.columnasDetalle = COLUMNAS_RETENCION;
        forkJoin({
          cab: this.retV2Service.getById(id).pipe(catchError(() => of(null))),
          det: this.detalleRetV2Service.getByRetencionCompraV2(id).pipe(this.capturarErrorDetalle()),
        }).subscribe(({ cab, det }) => {
          this.docReal = cab; this.detallesDoc.data = det || []; this.cargandoDetalle.set(false);
        });
        break;

      default:
        // Sin este aviso, una tabla destino no contemplada deja la pantalla en
        // blanco sin explicar por qué (fue el caso de RETENCION_COMPRA_V2).
        this.errorDetalle.set(`No hay vista de detalle para la tabla destino "${doc.tipoTablaDestino}".`);
        this.cargandoDetalle.set(false);
    }
  }

  /**
   * Un fallo al traer el detalle deja la tabla vacía, que se ve igual que un
   * documento sin líneas. Se registra el error para poder distinguirlos.
   */
  private capturarErrorDetalle<T>() {
    return catchError<T[] | null, Observable<T[]>>(() => {
      this.errorDetalle.set('No se pudo cargar el detalle del documento.');
      return of([] as T[]);
    });
  }

  /** `docSeleccionado` se conserva para resaltar la fila de la que se volvió (ítem 12c) — se
   * limpia recién en la próxima búsqueda (`cargar()`), no acá. */
  volverLista(): void { this.vista = 'lista'; this.docReal = null; }

  // ─── ANULACIÓN (ítem 12/13, 2026-08-28) ────────────────

  /** Solo factura/liquidación/NC/ND de compra admiten anulación — las retenciones no tienen endpoint. */
  esDocumentoAnulable(): boolean {
    return TABLAS_ANULABLES.includes(this.docSeleccionado?.tipoTablaDestino || '');
  }

  get documentoAnulado(): boolean {
    return Number(this.docReal?.estadoEmision) === 3;
  }

  get puedeAnularDocumento(): boolean {
    return !!this.docReal && this.esDocumentoAnulable() && !this.documentoAnulado
      && !this.consultandoMovimientos() && !this.anulando();
  }

  private numeroDocumento(): string {
    if (this.docReal?.numero) return this.docReal.numero;
    const { numEstablecimiento, numPtoEmision, secuencial } = this.docReal ?? {};
    if (numEstablecimiento && numPtoEmision && secuencial) {
      return `${numEstablecimiento}-${numPtoEmision}-${secuencial}`;
    }
    return this.docSeleccionado?.serieComprobante || String(this.docReal?.id ?? '');
  }

  /**
   * Antes de preguntar, hay que saber si el documento tiene movimientos relacionados
   * (pagos/notas/retenciones/anticipos cruzados) — la liquidación de compra es la única
   * excepción, no tiene nada que cascadear (verificado en backend, sin FK que la relacione).
   */
  anularDocumento(): void {
    const doc = this.docSeleccionado;
    const real = this.docReal;
    if (!doc || !real || !this.puedeAnularDocumento) return;

    const tipo = doc.tipoTablaDestino;
    if (TABLAS_LIQUIDACION.includes(tipo)) {
      this.abrirDialogoAnular(tipo, real.id, null);
      return;
    }

    this.consultandoMovimientos.set(true);
    this.servicioConMovimientos(tipo).movimientosRelacionados(real.id).subscribe({
      next: (movs) => {
        this.consultandoMovimientos.set(false);
        this.abrirDialogoAnular(tipo, real.id, movs || []);
      },
      error: (err: Error) => {
        this.consultandoMovimientos.set(false);
        this.snackBar.open(
          mensajeDeError(err, 'No se pudieron consultar los movimientos relacionados'),
          'Cerrar', { duration: 6000 },
        );
      },
    });
  }

  private servicioConMovimientos(tipo: string): FacturaCompraService | NotaCreditoCompraService | NotaDebitoCompraService {
    if (tipo === 'NOTA_CREDITO_COMPRA') return this.ncService;
    if (tipo === 'NOTA_DEBITO_COMPRA') return this.ndService;
    return this.facturaService;
  }

  private abrirDialogoAnular(tipo: string, id: number, movimientos: MovimientoRelacionadoCompra[] | null): void {
    this.permisosService.ejecutarSiPermitido(
      Permisos.CXP_ANULAR_DOCUMENTO_DE_COMPRA,
      () => {
        this.dialog.open(AnularDocumentoCompraDialogComponent, {
          width: '560px',
          disableClose: true,
          data: {
            tipoLabel: this.tipoTablaLabel(tipo),
            numero: this.numeroDocumento(),
            movimientos,
            aviso: tipo === 'FACTURA_COMPRA'
              ? 'La factura deja de salir por pagar y su documento en la bandeja queda anulado (definitivo).'
              : undefined,
          },
        }).afterClosed().subscribe((result: AnularDocumentoCompraDialogResult | null) => {
          if (!result) return;
          this.ejecutarAnulacion(tipo, id, result);
        });
      },
      (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 6000 }),
    );
  }

  private usuarioSesion(): string {
    try {
      const u = sessionStorage.getItem('usuario') || localStorage.getItem('usuario');
      if (u) return JSON.parse(u)?.username || JSON.parse(u)?.nombre || JSON.parse(u)?.login || 'sistema';
    } catch { /* */ }
    return 'sistema';
  }

  private ejecutarAnulacion(tipo: string, id: number, resultado: AnularDocumentoCompraDialogResult): void {
    const usuario = nombreUsuarioSesion();
    if (usuario == null) {
      this.snackBar.open(MENSAJE_SIN_USUARIO_SESION, 'Cerrar', { duration: 6000 });
      return;
    }
    this.anulando.set(true);

    const obs$ = TABLAS_LIQUIDACION.includes(tipo)
      ? this.liqService.anular(id, { motivo: resultado.motivo, usuario })
      : this.servicioConMovimientos(tipo).anular(id, {
          motivo: resultado.motivo,
          usuario,
          idUsuario: this.appState.getIdUsuarioObligatorio(),
          anularEnCascada: resultado.anularEnCascada,
        } as AnularDocumentoCompraRequest);

    obs$.subscribe({
      next: (resp) => {
        this.anulando.set(false);
        if (!resp.exito) {
          this.snackBar.open(resp.mensaje || 'No se pudo anular el documento', 'Cerrar', { duration: 6000 });
          return;
        }
        const anuladosEnBandeja = resp.documentosCxpAnulados ?? [];
        this.snackBar.open(resp.mensaje || 'Documento anulado correctamente', 'Cerrar', { duration: anuladosEnBandeja.length ? 9000 : 5000 });
        // Dejaron de estar REGISTRADOS: salen de la lista sin recargarla (cargar() cerraría la selección).
        if (anuladosEnBandeja.length) {
          this.todosDocumentos = this.todosDocumentos.filter((d) => !anuladosEnBandeja.includes(d.id));
          this.aplicarFiltros();
        }
        // Recarga el detalle para reflejar estadoEmision y los campos de auditoría nuevos.
        if (this.docSeleccionado) this.verDetalle(this.docSeleccionado);
      },
      error: (err: Error & { status?: number }) => {
        this.anulando.set(false);
        // 409 = el documento tenía movimientos relacionados y se llamó sin cascada (carrera con
        // la consulta previa) — mismo mensaje que ya trae el backend, con más tiempo en pantalla.
        this.snackBar.open(
          mensajeDeError(err, 'No se pudo anular el documento'),
          // El 409 explica qué hay que resolver antes (movimientos, pagos programados): queda hasta que lo cierren.
          'Cerrar', { duration: err.status === 409 ? 0 : 6000, panelClass: err.status === 409 ? ['snackbar-error'] : [] },
        );
      },
    });
  }

  tieneFormasPago(): boolean { return ['FACTURA_COMPRA', TABLA_NOTA_VENTA, 'LIQUIDACION_COMPRA', 'LIQUIDACION_COMPRA_COMPRA'].includes(this.docSeleccionado?.tipoTablaDestino || ''); }

  /** Las retenciones no llevan subtotales ni IVA propios: sólo base y valor retenido. */
  esRetencion(): boolean { return ['RETENCION_COMPRA', 'RETENCION_COMPRA_V2'].includes(this.docSeleccionado?.tipoTablaDestino || ''); }

  // La nota de venta manual es una FacturaCompra de verdad (mismo id, misma tabla de pagos):
  // abonos/saldo y reembolso funcionan igual que para una factura electrónica.
  esFacturaCompra(): boolean { return ['FACTURA_COMPRA', TABLA_NOTA_VENTA].includes(this.docSeleccionado?.tipoTablaDestino || ''); }

  /**
   * El historial de abonos (/aplp) aplica a facturas y a liquidaciones de compra — antes solo
   * mostraba la tarjeta para `esFacturaCompra()`, y una liquidación con anticipos cruzados no
   * tenía dónde verlo, aunque el cálculo del backend sí lo tuviera al día.
   */
  esLiquidacionCompra(): boolean {
    return TABLAS_LIQUIDACION.includes(this.docSeleccionado?.tipoTablaDestino || '');
  }

  // ─── HELPERS ──────────────────────────────────────────

  tipoTablaLabel(tabla: string): string {
    const map: Record<string, string> = {
      'FACTURA_COMPRA': 'Factura Compra', 'NOTA_CREDITO_COMPRA': 'Nota Crédito Compra',
      'NOTA_DEBITO_COMPRA': 'Nota Débito Compra',
      'LIQUIDACION_COMPRA': 'Liquidación Compra', 'LIQUIDACION_COMPRA_COMPRA': 'Liquidación Compra',
      'RETENCION_COMPRA': 'Retención Compra', 'RETENCION_COMPRA_V2': 'Retención Compra',
      [TABLA_NOTA_VENTA]: 'Nota de Venta',
    };
    return map[tabla] || tabla;
  }

  /** Códigos de impuesto del SRI usados en los comprobantes de retención. */
  impuestoLabel(cod: string): string {
    const map: Record<string, string> = { '1': 'Renta', '2': 'IVA', '6': 'ISD' };
    return map[String(cod ?? '').trim()] || cod || '';
  }

  tipoTablaColor(tabla: string): string {
    const map: Record<string, string> = {
      'FACTURA_COMPRA': 'chip-factura', 'NOTA_CREDITO_COMPRA': 'chip-nc',
      'NOTA_DEBITO_COMPRA': 'chip-nd',
      'LIQUIDACION_COMPRA': 'chip-liq', 'LIQUIDACION_COMPRA_COMPRA': 'chip-liq',
      'RETENCION_COMPRA': 'chip-ret', 'RETENCION_COMPRA_V2': 'chip-ret',
      [TABLA_NOTA_VENTA]: 'chip-factura',
    };
    return map[tabla] || '';
  }

  toDate(value: any): Date | null {
    if (!value) return null;
    if (Array.isArray(value)) { const [y, mo, d, h = 0, m = 0, s = 0] = value as number[]; return new Date(y, mo - 1, d, h, m, s); }
    const d = new Date(value); return isNaN(d.getTime()) ? null : d;
  }

  capturarFiltroFechaDesdeRaw(event: Event): void {
    this._rawFiltroFechaDesde = (event.target as HTMLInputElement).value;
  }

  syncFiltroFechaDesdeFromRaw(event: FocusEvent): void {
    const rawValue = (this._rawFiltroFechaDesde || (event.target as HTMLInputElement)?.value || '').trim();
    this._rawFiltroFechaDesde = '';
    if (!rawValue) return;
    const parts = rawValue.split('/');
    if (parts.length !== 3) return;
    const dia = Number(parts[0]), mes = Number(parts[1]) - 1, anio = Number(parts[2]);
    if (!isNaN(dia) && dia >= 1 && dia <= 31 && !isNaN(mes) && mes >= 0 && mes <= 11 && !isNaN(anio) && anio >= 1000 && anio <= 9999) {
      const date = new Date(anio, mes, dia);
      if (date.getFullYear() === anio && date.getMonth() === mes && date.getDate() === dia) {
        const formatted = this.funcionesDatosS.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '';
        this.filtroFechaDesdeControl.setValue(date, { emitEvent: false });
        setTimeout(() => {
          if (this.filtroFechaDesdeInputRef?.nativeElement) this.filtroFechaDesdeInputRef.nativeElement.value = formatted;
        });
      }
    }
  }

  onFiltroFechaDesdePickerChange(date: Date | null | undefined): void {
    this.filtroFechaDesdeControl.setValue(date || null, { emitEvent: false });
    const formatted = date ? this.funcionesDatosS.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '' : '';
    setTimeout(() => {
      if (this.filtroFechaDesdeInputRef?.nativeElement) this.filtroFechaDesdeInputRef.nativeElement.value = formatted;
    });
  }

  capturarFiltroFechaHastaRaw(event: Event): void {
    this._rawFiltroFechaHasta = (event.target as HTMLInputElement).value;
  }

  syncFiltroFechaHastaFromRaw(event: FocusEvent): void {
    const rawValue = (this._rawFiltroFechaHasta || (event.target as HTMLInputElement)?.value || '').trim();
    this._rawFiltroFechaHasta = '';
    if (!rawValue) return;
    const parts = rawValue.split('/');
    if (parts.length !== 3) return;
    const dia = Number(parts[0]), mes = Number(parts[1]) - 1, anio = Number(parts[2]);
    if (!isNaN(dia) && dia >= 1 && dia <= 31 && !isNaN(mes) && mes >= 0 && mes <= 11 && !isNaN(anio) && anio >= 1000 && anio <= 9999) {
      const date = new Date(anio, mes, dia);
      if (date.getFullYear() === anio && date.getMonth() === mes && date.getDate() === dia) {
        const formatted = this.funcionesDatosS.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '';
        this.filtroFechaHastaControl.setValue(date, { emitEvent: false });
        setTimeout(() => {
          if (this.filtroFechaHastaInputRef?.nativeElement) this.filtroFechaHastaInputRef.nativeElement.value = formatted;
        });
      }
    }
  }

  onFiltroFechaHastaPickerChange(date: Date | null | undefined): void {
    this.filtroFechaHastaControl.setValue(date || null, { emitEvent: false });
    const formatted = date ? this.funcionesDatosS.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '' : '';
    setTimeout(() => {
      if (this.filtroFechaHastaInputRef?.nativeElement) this.filtroFechaHastaInputRef.nativeElement.value = formatted;
    });
  }

  // ─── ÍTEM 11: DESCARGA DE XML ───────────────────────────
  // El desglose por tarifa (5%/8%/ICE) vive en la ficha del documento (bloque de totales), que
  // es donde el dato existe de verdad. La tabla de documentos NO lo repite: "Base 0%" saldría
  // vacía en casi todas las filas (DocumentoCxp/DCXP nunca guardó ese dato — solo
  // valorSinImpuestos/iva/importeTotal) y "Base gravada" hubiera sido la misma cifra que la
  // columna Subtotal que ya está. Una columna casi siempre vacía enseña a desconfiar de la tabla.

  /** Solo la nota de venta manual no tiene XML detrás: nunca pasó por la carga de DCXP. */
  tieneXml(doc: DocumentoCxp | null): boolean {
    return !!doc && doc.tipoTablaDestino !== TABLA_NOTA_VENTA;
  }

  descargarXml(doc: DocumentoCxp): void {
    if (!this.tieneXml(doc) || this.descargandoXml() != null) return;
    this.descargandoXml.set(doc.id);
    this.cargaDocumentosService.descargarXml(doc.id).subscribe({
      next: (resp) => {
        this.descargandoXml.set(null);
        if (resp) this.descargarBlobXml(resp);
      },
      error: (err: any) => {
        this.descargandoXml.set(null);
        this.snackBar.open(mensajeDeError(err, 'No se pudo descargar el XML'), 'Cerrar', { duration: 6000 });
      },
    });
  }

  /**
   * Mismo patrón que tsr/forms/pagos-transferencia/archivo-banco/archivo-banco.component.ts
   * (atob + Uint8Array + Blob): nunca como texto plano, el XML puede venir en una codificación
   * que `atob` a secas reinterpretaría mal.
   */
  private descargarBlobXml(resp: { nombreArchivo: string; contenidoBase64: string; mimeType: string }): void {
    const binario = atob(resp.contenidoBase64);
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
    const blob = new Blob([bytes], { type: resp.mimeType || 'application/xml' });

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = resp.nombreArchivo || `documento-${Date.now()}.xml`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  // ─── FICHA DEL DOCUMENTO (docs/cxp/API-FICHA-DOCUMENTO-CXP.md) ───────────────
  // Todo sale de `docReal` (el documento real que ya trae verDetalle) y de la fila DocumentoCxp:
  // no hay llamadas nuevas salvo el XML y el catálogo de sustentos (ya existentes).

  esNotaVenta(): boolean { return this.docSeleccionado?.tipoTablaDestino === TABLA_NOTA_VENTA; }

  /** Trazabilidad y XML salen de DocumentoCxp: la nota de venta (fila sintética) no los tiene. */
  tieneTrazabilidad(): boolean { return !!this.docSeleccionado && !this.esNotaVenta(); }

  /** `esIntermediario` solo existe en FacturaCompra (la nota de venta es una FacturaCompra). */
  aplicaIntermediario(): boolean { return this.esFacturaCompra(); }

  /** Anulación (motivo/fecha/usuario) existe en factura, NC, ND y liquidación; no en retenciones. */
  aplicaAnulacion(): boolean { return this.esDocumentoAnulable() || this.esNotaVenta(); }

  get esIntermediarioSi(): boolean { return Number(this.docReal?.esIntermediario) === 1; }

  /** `baseImpGrav` del ATS: no es una columna, es una resta. El 5% y el 8% quedan dentro. */
  get baseGravadaCalculada(): number {
    const d = this.docReal ?? {};
    const resta = (Number(d.subtotal) || 0) - (Number(d.subcero) || 0) - (Number(d.subnoobj) || 0) - (Number(d.subexent) || 0);
    return Math.round(resta * 100) / 100;
  }

  get gravadaInconsistente(): boolean { return this.baseGravadaCalculada < -0.005; }

  get hayDatosAnulacion(): boolean {
    const d = this.docReal ?? {};
    return !!(d.motivoAnulacion || d.fechaAnulacion || d.usuarioAnulacion);
  }

  private cargarCatalogoSustento(): void {
    if (this.catalogoSustento) return;
    this.sustentoService.catalogo().subscribe({
      next: (c) => { this.catalogoSustento = c || {}; },
      error: () => { /* sin catálogo se muestra solo el código */ },
    });
  }

  /** «01 — Crédito tributario…» si el catálogo llegó; el código solo si no. */
  sustentoTexto(codigo: string | null | undefined): string {
    const cod = String(codigo ?? '').trim();
    if (!cod) return '';
    const desc = this.catalogoSustento?.[cod];
    return desc ? `${cod} — ${desc}` : cod;
  }

  estadoAsientoLabel(estado: number | null | undefined): string {
    const map: Record<number, string> = { 1: 'Activo', 2: 'Anulado', 3: 'Reversado', 4: 'Incompleto' };
    return map[Number(estado)] || (estado != null ? `Estado ${estado}` : '');
  }

  estadoDocumentoLabel(estado: number | null | undefined): string {
    const map: Record<number, string> = { 1: 'Leído', 2: 'XML cargado', 3: 'Registrado', 4: 'Error', 5: 'Con novedad', 6: 'Revertido', 7: 'Anulado', 8: 'No aceptada' };
    return map[Number(estado)] || (estado != null ? `Estado ${estado}` : '');
  }

  estadoNovedadLabel(estado: number | null | undefined): string {
    const map: Record<number, string> = { 1: 'Pendiente', 2: 'Reemplazado', 3: 'Mantenido' };
    return map[Number(estado)] || '';
  }

  ambienteLabel(ambiente: number | null | undefined): string {
    const map: Record<number, string> = { 1: 'Pruebas', 2: 'Producción' };
    return map[Number(ambiente)] || (ambiente != null ? String(ambiente) : '');
  }

  /**
   * El backend serializa el usuario como objeto `Usuario` ({codigo, nombre, …}) aunque el modelo
   * TS de DocumentoCxp lo declare `number`: se acepta cualquiera de las dos formas.
   */
  usuarioTexto(u: unknown): string {
    if (u == null || u === 0) return '';
    if (typeof u === 'object') {
      const o = u as { nombre?: string; codigo?: number };
      return o.nombre ? String(o.nombre) : (o.codigo != null ? `Usuario #${o.codigo}` : '');
    }
    return `Usuario #${u}`;
  }

  /** «dd/MM/yyyy HH:mm:ss · usuario»; vacío si no hay ni fecha ni usuario. */
  cuando(fecha: unknown, usuario: unknown): string {
    return [this.fechaHoraTexto(fecha), this.usuarioTexto(usuario)].filter(Boolean).join(' · ');
  }

  fechaHoraTexto(v: unknown): string { return this.funcionesDatosS.formatoFecha(v, FuncionesDatosService.FECHA_HORA) || ''; }
  fechaTexto(v: unknown): string { return this.funcionesDatosS.formatoFecha(v, FuncionesDatosService.SOLO_FECHA) || ''; }

  // ─── Visor de XML ───────────────────────────────────────

  cerrarXml(): void {
    this.xmlVisible.set(false);
    this.xmlCargando.set(false);
    this.xmlContenido.set('');
    this.xmlInfo.set('');
    this.xmlAviso.set('');
    this.xmlAvisoEsError.set(false);
  }

  verXml(doc: DocumentoCxp): void {
    if (!this.tieneXml(doc) || this.xmlCargando()) return;
    if (this.xmlVisible()) { this.cerrarXml(); return; }
    this.cerrarXml();
    this.xmlVisible.set(true);
    this.xmlCargando.set(true);
    this.cargaDocumentosService.descargarXml(doc.id).subscribe({
      next: (resp) => {
        this.xmlCargando.set(false);
        if (!resp) { this.xmlAviso.set('El servidor no devolvió contenido para este documento.'); return; }
        try {
          const texto = this.decodificarXml(resp);
          if (!texto.trim()) { this.xmlAviso.set('El archivo del comprobante está vacío.'); return; }
          this.xmlContenido.set(texto);
          const kb = resp.tamanoBytes != null ? ` · ${(Number(resp.tamanoBytes) / 1024).toFixed(1)} KB` : '';
          this.xmlInfo.set(`${resp.nombreArchivo || 'comprobante.xml'}${kb}`);
        } catch {
          this.xmlAviso.set('No se pudo leer el contenido del archivo.');
          this.xmlAvisoEsError.set(true);
        }
      },
      error: (err: any) => {
        this.xmlCargando.set(false);
        const mensaje = mensajeDeError(err, 'No se pudo obtener el XML');
        this.xmlAviso.set(mensaje);
        // Los 404 (registrado a mano, o archivo ausente) son casos normales. El único fallo real
        // documentado es el 500, cuyo mensaje empieza así; el servicio no conserva el status.
        this.xmlAvisoEsError.set(/^Error al obtener el XML/i.test(mensaje));
      },
    });
  }

  /** `atob` + `TextDecoder('utf-8')`: sin el decoder, las tildes ("Eléctrica") salen rotas. */
  private decodificarXml(resp: DescargaXmlResponse): string {
    const binario = atob(resp.contenidoBase64 || '');
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  private strFecha(val: any): string {
    if (!val) return '';
    if (Array.isArray(val)) { const [y, mo, d] = val as number[]; return `${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`; }
    return String(val).substring(0, 10);
  }
}

