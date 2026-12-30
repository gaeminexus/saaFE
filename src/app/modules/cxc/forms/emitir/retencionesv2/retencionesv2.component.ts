import { CommonModule } from '@angular/common';
import { Component, ElementRef, HostListener, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule, ReactiveFormsModule, UntypedFormControl } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableDataSource } from '@angular/material/table';
import { MaterialFormModule } from '../../../../../shared/modules/material-form.module';
import { BotonImprimirAsientoComponent } from '../../../../../shared/components/boton-imprimir-asiento/boton-imprimir-asiento.component';
import { TitularSelectorDialogComponent } from '../../../../../shared/components/titular-selector-dialog/titular-selector-dialog.component';
import { mensajeDeError } from '../../../../../shared/utils/mensaje-error.util';
import { FuncionesDatosService, TipoFormatoFechaBackend } from '../../../../../shared/services/funciones-datos.service';
import { JasperReportesService } from '../../../../../shared/services/jasper-reportes.service';
import { PortapapelesService } from '../../../../../shared/services/portapapeles.service';
import { RetencionV2Emitir } from '../../../model/retencion-v2-emitir';
import { DetalleRetencionV2Emitir } from '../../../model/detalle-retencion-v2-emitir';
import { Titular } from '../../../../tsr/model/titular';
import { TitularService } from '../../../../tsr/service/titular.service';
import { Facturador } from '../../../model/facturador';
import { PuntoEmision } from '../../../model/puntos-emision';
import { DetalleSri } from '../../../model/detalle-sri';
import { FacturaCompra } from '../../../../cxp/model/factura-compra';
import { NotaDebitoCompra } from '../../../../cxp/model/nota-debito-compra';
import { NotaCreditoCompra } from '../../../../cxp/model/nota-credito-compra';
import { LiquidacionEmitir } from '../../../model/liquidacion-emitir';
import { RetencionV2EmitirService } from '../../../service/emitir/retencion-v2-emitir.service';
import { FacturadorService } from '../../../service/facturador.service';
import { PuntoEmisionService } from '../../../service/punto-emision.service';
import { DetalleSriService } from '../../../service/detalle-sri.service';
import { MENSAJE_SIN_USUARIO_SESION, usuarioSesion } from '../../../../../shared/utils/usuario-sesion.util';
import {
  FacturaCompraSelectorDialogComponent,
  TipoDocumentoCompra,
} from '../../../../cxp/dialog/factura-compra-selector-dialog/factura-compra-selector-dialog.component';

const TABLA_TIPO_DOC = '3';             // Tipos de documentos (LSRI 3)
const TABLA_IMPUESTO = '19';            // Impuestos retención (LSRI 19)
const TABLA_PORCENTAJE_IVA_R = '20';   // % Retención IVA (LSRI 20)
const TABLA_PORCENTAJE_IR = '608';     // % Retención Renta (LSRI 608)
const TABLA_PORCENTAJE_ISD = '15';     // % Retención ISD
const TABLA_FORMA_PAGO = '610';        // Formas de pago SRI (LSRI 610)

@Component({
  selector: 'app-retencionesv2',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, MaterialFormModule, BotonImprimirAsientoComponent],
  templateUrl: './retencionesv2.component.html',
  styleUrl: './retencionesv2.component.scss',
})
export class Retencionesv2Component implements OnInit {
  @ViewChild('fechaRetencionV2Input', { read: ElementRef }) fechaRetencionV2InputRef!: ElementRef<HTMLInputElement>;
  @ViewChild('fechaEmiDocV2Input', { read: ElementRef }) fechaEmiDocV2InputRef!: ElementRef<HTMLInputElement>;

  private snackBar = inject(MatSnackBar);
  private portapapeles = inject(PortapapelesService);
  private dialog = inject(MatDialog);
  private service = inject(RetencionV2EmitirService);
  private facturadorService = inject(FacturadorService);
  private puntoEmisionService = inject(PuntoEmisionService);
  private detalleSriService = inject(DetalleSriService);
  private funcionesDatosS = inject(FuncionesDatosService);
  private jasperReportes = inject(JasperReportesService);
  private titularService = inject(TitularService);
  private route = inject(ActivatedRoute);

  /**
   * Sustento precargado desde una liquidación de compra (botón "Emitir
   * retención" en emitir/liquidaciones): codDocSustento=03, numDocSustento,
   * fechaEmisionDocSustento (yyyy-MM-dd) e idProveedor en los query params.
   * Desde el 2026-08-31 el '03' **sí** está en `tipoCompraDelDocumento()` y se puede buscar con
   * `buscarDocumentoRetenido()`. La razón que daba este comentario para excluirlo —"no hay tabla
   * CXP equivalente para liquidación"— era correcta y a la vez engañosa: no la hay en **CXP**,
   * pero sí en **CXC** (`CBR.LQCS`), porque la liquidación de compra la emite ASOPREP.
   *
   * Los dos caminos conviven a propósito: este precarga cuando se llega desde la liquidación ya
   * emitida, y el buscador sirve cuando el usuario entra directo a emitir la retención.
   */
  private prefillSustento: { codDocSustento: string; numDocSustento: string; fechaEmisionDocSustento: string; idProveedor: string } | null = null;

  cargando = signal(false);
  guardando = signal(false);
  documentoActual = signal<RetencionV2Emitir | null>(null);
  deshabilitado = false;

  /** Mientras corre POST /rtv2/reenviarSRI/{id}: llama a dos web services del SRI, puede demorar. */
  reenviando = signal(false);

  personaSeleccionada = signal<Titular | null>(null);
  textoTitularSeleccionado = computed(() => this.displayPersona(this.personaSeleccionada()));
  readonly rolProveedorCodigo = 2;
  readonly documentoNombre = 'Retención';

  vFacturador = {} as Facturador;
  vUsuario: any = { codigo: 0 };
  ptosEmision: PuntoEmision[] = [];
  ptoEmision: PuntoEmision | null = null;

  tablaTiposDoc: DetalleSri[] = [];
  tablaImpuestos: DetalleSri[] = [];
  tablaPorcentajesIR: DetalleSri[] = [];
  tablaPorcentajesIVA: DetalleSri[] = [];
  tablaPorcentajesISD: DetalleSri[] = [];
  tablaPorcentajes: DetalleSri[] = [];
  tablaFormasPago: DetalleSri[] = [];

  idDocumento: DetalleSri | null = null;
  idImpuesto: DetalleSri | null = null;
  idPorcentaje: DetalleSri | null = null;
  filtroPorcentaje = '';
  idFormaPago: DetalleSri | null = null;
  numDocReten = '';
  drAutorizacion = '';
  fechaEmiDocControl = new UntypedFormControl(null);
  txtBaseImponible = 0;
  txtPorcentaje = 0;
  txtValorReten = 0;

  // Documento CXP que se retiene; se elige desde el diálogo de búsqueda.
  documentoRetenidoSeleccionado: (FacturaCompra | NotaDebitoCompra | NotaCreditoCompra | LiquidacionEmitir) | null = null;

  docResTSinImpuestos = 0;
  docResIVACero = 0;
  docResPorIVA = 0;
  docResTotalIVA = 0;
  docResTotal = 0;

  fechaControl = new UntypedFormControl(new Date());
  periodoFiscal = '';
  observacion = '';
  totalRetenido = 0;

  listaDetalles: DetalleRetencionV2Emitir[] = [];
  dataSource = new MatTableDataSource<DetalleRetencionV2Emitir>([]);
  columnas = ['tipoDoc', 'numDoc', 'autorizacion', 'fechaEmision', 'impuesto', 'codReten', 'baseImponible', 'porcentaje', 'valor', 'acciones'];

  vertical = false;

  @HostListener('window:resize')
  onResize(): void { this.responsive(window.innerWidth); }

  ngOnInit(): void {
    this.leerSustentoDeQueryParams();
    this.cargarSesion();
    this.setFecha();
    this.responsive(window.innerWidth);
    this.cargarCatalogos();
    this.cargarFacturadorYPtoEmision();
    if (this.prefillSustento?.idProveedor) {
      this.cargarProveedorPrefill(this.prefillSustento.idProveedor);
    }
  }

  private leerSustentoDeQueryParams(): void {
    const params = this.route.snapshot.queryParamMap;
    const codDocSustento = params.get('codDocSustento');
    const numDocSustento = params.get('numDocSustento');
    if (!codDocSustento || !numDocSustento) return;
    this.prefillSustento = {
      codDocSustento,
      numDocSustento,
      fechaEmisionDocSustento: params.get('fechaEmisionDocSustento') || '',
      idProveedor: params.get('idProveedor') || '',
    };
  }

  private cargarProveedorPrefill(idProveedor: string): void {
    this.titularService.getById(idProveedor).subscribe({
      next: (proveedor) => {
        if (proveedor) this.personaSeleccionada.set(proveedor);
      },
    });
  }

  /** Aplica el sustento precargado una vez que `tablaTiposDoc` ya trajo el código '03'. */
  private aplicarSustentoPrefill(): void {
    const datos = this.prefillSustento;
    if (!datos) return;
    const tipoDoc = this.tablaTiposDoc.find((t) => t.codigo === datos.codDocSustento);
    if (tipoDoc) this.idDocumento = tipoDoc;
    this.numDocReten = datos.numDocSustento;
    if (datos.fechaEmisionDocSustento) {
      const [anio, mes, dia] = datos.fechaEmisionDocSustento.split('-').map(Number);
      if (anio && mes && dia) {
        const fecha = new Date(anio, mes - 1, dia);
        this.fechaEmiDocControl.setValue(fecha, { emitEvent: false });
        setTimeout(() => {
          if (this.fechaEmiDocV2InputRef?.nativeElement) {
            this.fechaEmiDocV2InputRef.nativeElement.value =
              this.funcionesDatosS.formatoFecha(fecha, FuncionesDatosService.SOLO_FECHA) || '';
          }
        });
      }
    }
    this.prefillSustento = null;
  }

  get accionPrincipal(): string {
    return this.documentoActual()?.id ? 'Retención emitida' : 'Emitir Retención';
  }

  buscaProveedor(): void {
    const dialogRef = this.dialog.open(TitularSelectorDialogComponent, {
      width: '1100px', maxWidth: '98vw',
      data: { rolCodigo: this.rolProveedorCodigo, rolNombre: 'PROVEEDOR', titulo: 'Buscar Proveedor' },
    });
    dialogRef.afterClosed().subscribe((t: Titular | null) => {
      if (t) {
        this.personaSeleccionada.set(t);
        // El documento retenido pertenece al proveedor anterior: se descarta.
        this.limpiarDocumentoRetenido();
      }
    });
  }

  limpiarProveedor(): void {
    this.personaSeleccionada.set(null);
    this.limpiarDocumentoRetenido();
  }

  displayPersona(persona: Titular | null): string {
    if (!persona) return '';
    return `${persona.identificacion || ''} - ${persona.razonSocial || persona.nombre || ''}`.trim();
  }

  /** Cambiar el tipo invalida el documento ya elegido, que era de otro tipo. */
  onCambioTipoDocRetenido(): void {
    this.limpiarDocumentoRetenido();
  }

  /**
   * Solo estos tipos del SRI tienen su tabla equivalente en el sistema; para el
   * resto el usuario captura el documento a mano.
   *
   * El `03` (liquidación de compra) se agregó el 2026-08-31. A diferencia de los otros, su
   * tabla **no** está en CXP sino en CXC (`CBR.LQCS`): es el documento que **ASOPREP emite** al
   * proveedor que no puede facturar, y sobre esa liquidación es sobre la que se retiene. La
   * liquidación *recibida* de un tercero (`PGS.LQCC`, cxp) es otra cosa y está vacía en
   * producción — ver el comentario en `factura-compra-selector-dialog.consultaPorTipo()`.
   *
   * El `02` (nota de venta manual) se agregó el 2026-09-15. Es una `FacturaCompra` (`PGS.FCTC`)
   * con `tipoComprobante = '02'`; el selector filtra por ese campo, no hay tabla propia — ver
   * saaFE/docs/cxc/API-RETENCION-SOBRE-NOTA-DE-VENTA.md.
   */
  private tipoCompraDelDocumento(): TipoDocumentoCompra | null {
    switch (this.idDocumento?.codigo) {
      case '01': return 'FACTURA';
      case '02': return 'NOTA_VENTA';
      case '03': return 'LIQUIDACION';
      case '04': return 'NOTA_CREDITO';
      case '05': return 'NOTA_DEBITO';
      default: return null;
    }
  }

  tipoDocRetenidoBuscable(): boolean {
    return this.tipoCompraDelDocumento() !== null;
  }

  puedeBuscarDocumentoRetenido(): boolean {
    return !!this.personaSeleccionada()?.codigo && this.tipoDocRetenidoBuscable();
  }

  displayDocumentoRetenido(): string {
    const doc = this.documentoRetenidoSeleccionado;
    return doc ? this.displayDocumento(doc) : '';
  }

  /**
   * Reemplaza al combo: con muchas facturas por proveedor un desplegable es
   * inmanejable. El diálogo lista solo lo que no está pagado por completo,
   * que es lo único sobre lo que tiene sentido emitir una retención.
   */
  buscarDocumentoRetenido(): void {
    const proveedor = this.personaSeleccionada();
    if (!proveedor?.codigo) { this.mostrarError('Primero seleccione un proveedor'); return; }

    const tipo = this.tipoCompraDelDocumento();
    if (!tipo) {
      this.mostrarError('Seleccione un tipo de documento que exista en el sistema (factura, nota de venta, liquidación de compra, nota de crédito o nota de débito)');
      return;
    }

    this.dialog.open(FacturaCompraSelectorDialogComponent, {
      width: '900px', maxWidth: '98vw',
      data: {
        codigoTitular: proveedor.codigo,
        nombreTitular: this.displayPersona(proveedor),
        soloPendientes: true,
        tipoDocumento: tipo,
      },
    }).afterClosed().subscribe((doc: FacturaCompra | NotaCreditoCompra | NotaDebitoCompra | LiquidacionEmitir | null) => {
      if (!doc) return;
      this.documentoRetenidoSeleccionado = doc;
      this.onSelectDocumentoRetenido(doc);
    });
  }

  limpiarDocumentoRetenido(): void {
    this.documentoRetenidoSeleccionado = null;
    this.limpiarCamposDocRetenido();
  }

  onSelectDocumentoRetenido(doc: FacturaCompra | NotaDebitoCompra | NotaCreditoCompra | LiquidacionEmitir | null): void {
    if (!doc) { this.limpiarCamposDocRetenido(); return; }
    this.numDocReten = doc.numero || '';
    this.drAutorizacion = (doc as FacturaCompra).autorizacion || (doc as FacturaCompra).clave || '';
    const fechaDoc = this.parseIsoArrayDate(doc.fecha);
    this.fechaEmiDocControl.setValue(fechaDoc, { emitEvent: false });
    if (this.fechaEmiDocV2InputRef?.nativeElement) {
      this.fechaEmiDocV2InputRef.nativeElement.value =
        this.funcionesDatosS.formatoFecha(fechaDoc, FuncionesDatosService.SOLO_FECHA) || '';
    }
    // `subtotal` NO significa lo mismo en todos los documentos:
    //  - 01 factura, 02 nota de venta, 04 NC y 05 ND de compra: `subtotal` es el total sin impuestos,
    //    que YA incluye la base 0 (`subcero` es solo una parte de él).
    //  - 03 liquidación de compra emitida (LiquidacionEmitir, CBR.LQCS): `subtotal` es solo la base
    //    gravada y la base 0 va aparte en `subcero`.
    const fac = doc as FacturaCompra;
    const subtotal = Number(fac.subtotal || 0);
    const subcero  = Number(fac.subcero  || 0);
    const vIVA     = Number(fac.vIVA     || 0);
    const total    = Number(fac.total    || 0);
    const pIVA     = Number(fac.pIVA     || 0);
    this.docResIVACero       = this.rd(subcero);
    // El tipo se toma de `idDocumento.codigo`: el selector devuelve un objeto sin discriminador propio,
    // y cambiar el tipo limpia el documento elegido (onCambioTipoDocRetenido), así que no se desfasan.
    const esLiquidacion = this.idDocumento?.codigo === '03';
    this.docResTSinImpuestos = this.rd(esLiquidacion ? subtotal + subcero : subtotal);
    this.docResPorIVA        = this.rd(pIVA);
    this.docResTotalIVA      = this.rd(vIVA);
    this.docResTotal         = this.rd(total);
    // Rellenar base imponible según el impuesto actualmente seleccionado (sin resetear porcentaje)
    this.actualizarBaseImponible();
    // Período fiscal: usar mes/año de la fecha de emisión del documento retenido
    const mes = String(fechaDoc.getMonth() + 1).padStart(2, '0');
    this.periodoFiscal = `${mes}/${fechaDoc.getFullYear()}`;
    // Forma de pago: intentar mapear por código si existe
    if ((fac as any).formaPago && this.tablaFormasPago.length) {
      const fpCod = String((fac as any).formaPago);
      const fp = this.tablaFormasPago.find(f => String(f.id) === fpCod || f.codigo === fpCod);
      if (fp) this.idFormaPago = fp;
    }
  }

  displayDocumento(doc: FacturaCompra | NotaDebitoCompra | NotaCreditoCompra | LiquidacionEmitir): string {
    const num = doc.numero || `ID:${doc.id}`;
    const fecha = this.parseIsoArrayDate(doc.fecha);
    const fechaStr = `${String(fecha.getDate()).padStart(2,'0')}/${String(fecha.getMonth()+1).padStart(2,'0')}/${fecha.getFullYear()}`;
    return `${num}  |  ${fechaStr}  |  $${Number(doc.total || 0).toFixed(2)}`;
  }

  /**
   * Convierte fecha ISO o array LocalDateTime del backend a Date.
   *
   * Acepta `Date` además de `string` porque los modelos no son uniformes: los documentos de compra
   * declaran `fecha: string` y `LiquidacionEmitir` la declara `fecha: Date`, aunque por el cable
   * las dos llegan igual — como el arreglo de Jackson (`[2026,8,31]`), que es lo que resuelve la
   * rama del `includes(',')`. La declaración del modelo no dice lo que de verdad viaja.
   */
  parseIsoArrayDate(value: string | Date | number[] | null | undefined): Date {
    if (!value) return new Date();
    if (value instanceof Date) return isNaN(value.getTime()) ? new Date() : value;
    const str = String(value).trim();
    if (str.includes(',')) {
      const parts = str.split(',').map(Number);
      const [y, mo, d, h = 0, mi = 0, s = 0] = parts;
      if (y && mo && d) return new Date(y, mo - 1, d, h, mi, s);
    }
    const parsed = new Date(str);
    return isNaN(parsed.getTime()) ? new Date() : parsed;
  }

  private limpiarCamposDocRetenido(): void {
    this.numDocReten = ''; this.drAutorizacion = '';
    this.fechaEmiDocControl.setValue(this.fechaControl.value, { emitEvent: false });
    this.docResTSinImpuestos = 0; this.docResIVACero = 0;
    this.docResPorIVA = 0; this.docResTotalIVA = 0; this.docResTotal = 0;
  }

  onCambioImpuesto(): void {
    if (!this.idImpuesto) { this.tablaPorcentajes = []; this.idPorcentaje = null; this.filtroPorcentaje = ''; return; }
    const cod = this.idImpuesto.codigo;
    if (cod === '1') this.tablaPorcentajes = [...this.tablaPorcentajesIR];
    else if (cod === '2') this.tablaPorcentajes = [...this.tablaPorcentajesIVA];
    else if (cod === '6') this.tablaPorcentajes = [...this.tablaPorcentajesISD];
    else this.tablaPorcentajes = [];
    this.idPorcentaje = null;
    this.filtroPorcentaje = '';
    this.txtPorcentaje = 0;
    this.actualizarBaseImponible();
  }

  /** Rellena txtBaseImponible según el impuesto seleccionado y los valores del documento retenido. */
  private actualizarBaseImponible(): void {
    if (!this.idImpuesto) return;
    if (this.docResTSinImpuestos <= 0 && this.docResTotal <= 0) return; // sin documento
    const cod = this.idImpuesto.codigo;
    if (cod === '1') {
      // Renta: base = total sin impuestos del documento (ya calculado en onSelectDocumentoRetenido:
      // `subtotal` en 01/02/04/05, que incluye la base 0; `subtotal + subcero` en la liquidación 03)
      this.txtBaseImponible = this.rd(this.docResTSinImpuestos);
    } else if (cod === '2') {
      // IVA: base = valor total del IVA del documento
      this.txtBaseImponible = this.rd(this.docResTotalIVA);
    } else if (cod === '6') {
      // ISD: base = total del documento
      this.txtBaseImponible = this.rd(this.docResTotal);
    }
    this.calcularValorReten();
  }

  onCambioPorcentaje(): void {
    if (!this.idPorcentaje) { this.txtPorcentaje = 0; return; }
    this.txtPorcentaje = Number(this.idPorcentaje.porcentaje || 0);
    this.calcularValorReten();
  }

  calcularValorReten(): void {
    this.txtValorReten = this.rd(this.txtBaseImponible * this.txtPorcentaje / 100);
  }

  formatearPeriodoFiscal(): void {
    const actual = String(this.periodoFiscal || '').replace(/[^\d]/g, '').slice(0, 6);
    this.periodoFiscal = actual.length > 2 ? `${actual.slice(0, 2)}/${actual.slice(2)}` : actual;
  }

  obtenerFiscal(): void {
    const fecha = this.parseFechaLocal(this.fechaControl.value);
    if (Number.isNaN(fecha.getTime())) {
      return;
    }
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    this.periodoFiscal = `${mes}/${fecha.getFullYear()}`;
  }

  addDetalle(): void {
    if (!this.idDocumento?.codigo) { this.mostrarError('Seleccione el tipo de documento retenido'); return; }
    if (!this.numDocReten.trim()) { this.mostrarError('Ingrese el número del documento retenido'); return; }
    if (!this.idImpuesto?.codigo) { this.mostrarError('Seleccione el impuesto'); return; }
    if (!this.idPorcentaje?.codigo) { this.mostrarError('Seleccione el código de retención'); return; }
    if (this.txtBaseImponible <= 0) { this.mostrarError('La base imponible debe ser mayor que 0'); return; }

    const item: DetalleRetencionV2Emitir = {
      id: null as unknown as number,
      retencionv2: {} as RetencionV2Emitir,
      tipoDocReten: this.idDocumento.codigo,
      numDocReten: this.numDocReten.trim(),
      fechaEmiDoc: this.parseFechaLocal(this.fechaEmiDocControl.value),
      codImpuesto: this.idImpuesto.codigo,
      codRetencion: this.idPorcentaje.codigo,
      baseImponible: this.rd(this.txtBaseImponible),
      porcentajeReten: this.rd(this.txtPorcentaje),
      valorReten: this.rd(this.txtValorReten),
      fechaReg: new Date(),
      docResAutorizacion: this.drAutorizacion,
      docResForPago: this.idFormaPago?.codigo || '',
      docResTSinImpuestos: this.rd(this.docResTSinImpuestos),
      docResIVACero: this.rd(this.docResIVACero),
      docResPorIVA: this.rd(this.docResPorIVA),
      docResTotalIVA: this.rd(this.docResTotalIVA),
      docResTotal: this.rd(this.docResTotal),
      estado: 1,
    };

    this.listaDetalles.push(item);
    this.dataSource.data = [...this.listaDetalles];
    this.calcularTotalRetenido();
    this.limpiarDetalle();
  }

  eliminaDetalle(item: DetalleRetencionV2Emitir): void {
    this.listaDetalles = this.listaDetalles.filter((d) => d !== item);
    this.dataSource.data = [...this.listaDetalles];
    this.calcularTotalRetenido();
  }

  generaRetencionV2(): void {
    if (!(Number(this.vUsuario?.codigo) > 0)) { this.mostrarError(MENSAJE_SIN_USUARIO_SESION); return; }
    if (this.documentoActual()?.id) { this.mostrarError('La retención ya fue emitida'); return; }
    if (!this.listaDetalles.length) { this.mostrarError('Retención sin detalle'); return; }
    if (!this.personaSeleccionada()?.codigo) { this.mostrarError('Debe seleccionar un proveedor'); return; }
    if (!this.ptoEmision?.id) { this.mostrarError('No existe punto de emisión configurado'); return; }
    if (!this.periodoFiscal.trim()) { this.mostrarError('Ingrese el período fiscal (MM/YYYY)'); return; }

    const fechaDoc = this.parseFechaLocal(this.fechaControl.value);

    const payload: any = {
      retencion: {
        facturador:          { id: this.vFacturador.id },
        proveedor:           { codigo: (this.personaSeleccionada() as Titular).codigo },
        ptoEmision:          this.ptoEmision,
        usuario:             this.vUsuario,
        fecha:               fechaDoc,
        periodoFiscal:       this.periodoFiscal,
        observacion:         this.observacion,
        total:               this.totalRetenido,
        autorizacion:        '',
        clave:               '',
        pathGen:             '',
        estado:              1,
        estadoEmision:       1,
        ambiente:            this.vFacturador.ambiente ?? 1,
        detalleRetencionV2:  this.listaDetalles.map((item) => ({ ...item })),
      },
    };

    this.guardando.set(true);
    this.service.procesarCompleta(payload).subscribe({
      next: (resp: any) => {
        this.guardando.set(false);
        // El `estado` numérico (1/3/4/5/6, el flujo de emisión de RetencionV2 — ver
        // docs/cxc/API-REENVIAR-RETENCION-AL-SRI.md §3) vive en `resp.retencion.estado` en las
        // dos ramas envueltas (grabado antes de autorizar, ver RetencionV2Rest:1427) y directo en
        // `resp.estado` en la respuesta legacy sin envolver. OJO: `resp.estado` en las ramas
        // envueltas es un STRING de negocio ("AUTORIZADO"/"NO_AUTORIZADO"/"DEVUELTA"), no este
        // número — por eso `resp.retencion?.estado` va primero.
        const estadoNumerico = this.extraerEstadoNumerico(resp);

        // HTTP 200 + exito === false → SRI no autorizó, pero el registro quedó guardado en BD
        if (resp?.exito === false) {
          this.mostrarAdvertencia(resp.mensaje || 'La retención fue guardada pero no fue autorizada por el SRI.');
          // El registro quedó guardado; asignar id si viene para habilitar impresión
          if (resp.idRetencion) {
            this.documentoActual.set({ id: resp.idRetencion, autorizacion: resp.autorizacion, clave: resp.claveAcceso, estado: estadoNumerico } as any);
            this.deshabilitado = true;
            this.fechaControl.disable(); this.fechaEmiDocControl.disable();
          }
          return;
        }

        // HTTP 200 + exito === true → autorizado correctamente
        if (resp?.exito === true) {
          this.documentoActual.set({ id: resp.idRetencion, autorizacion: resp.autorizacion, clave: resp.claveAcceso, estado: estadoNumerico } as any);
          this.deshabilitado = true;
          this.fechaControl.disable(); this.fechaEmiDocControl.disable();
          this.mostrarExito(resp.mensaje || 'Retención autorizada correctamente');
          this.asientoEmitido.set({ idAsiento: (resp as any)?.idAsiento ?? null, numeroAlterno: (resp as any)?.asiento });
          return;
        }

        // Respuesta directa (objeto retención sin envolver — formato legacy)
        if (resp?.id) {
          this.documentoActual.set({ ...resp, estado: estadoNumerico });
          this.deshabilitado = true;
          this.fechaControl.disable(); this.fechaEmiDocControl.disable();
          this.mostrarExito('Retención generada correctamente');
          return;
        }

        // null o respuesta inesperada
        this.mostrarError('No se pudo emitir la retención. Verifique los datos e inténtelo nuevamente.');
      },
      error: (err: any) => {
        // El servicio hace throwError(() => error.error), así que err ES el body JSON:
        // { exito, etapa, mensaje, erroresContables?, error? }
        this.guardando.set(false);
        const etapa: string = err?.etapa ?? '';

        if (etapa === 'VALIDACION_CONTABLE') {
          if (Array.isArray(err?.erroresContables) && err.erroresContables.length) {
            const lista = (err.erroresContables as string[]).map((e: string) => `• ${e}`).join('\n');
            this.mostrarError(`Faltan cuentas contables configuradas:\n${lista}`);
          } else {
            this.mostrarError(err?.mensaje || 'No se puede emitir: faltan cuentas contables.');
          }
        } else if (etapa === 'XML_DEVUELTO') {
          this.mostrarError(err?.mensaje || 'El SRI rechazó el XML por errores de formato.');
        } else if (etapa === 'PARAMETROS') {
          this.mostrarError(err?.mensaje || 'Parámetros incorrectos o faltantes.');
        } else {
          // GRABADO_RETENCION, GRABADO_DETALLES, GENERACION_XML, ERROR_AUTORIZACION_SRI, ERROR_INESPERADO
          this.mostrarError(err?.mensaje || err?.error || 'No se pudo grabar la retención. Intente nuevamente.');
        }
      },
    });
  }

  /** Asiento de la última emisión (resp.idAsiento, puede venir null), para «Imprimir asiento». */
  asientoEmitido = signal<{ idAsiento: number | null; numeroAlterno?: string } | null>(null);

  nueva(): void {
    this.asientoEmitido.set(null);
    this.documentoActual.set(null);
    this.deshabilitado = false;
    this.fechaControl.enable(); this.fechaEmiDocControl.enable();
    this.listaDetalles = [];
    this.dataSource.data = [];
    this.setFecha();
    this.observacion = '';
    this.totalRetenido = 0;
    this.idDocumento = null; this.idFormaPago = null;
    this.limpiarDetalle();
    this.limpiarProveedor();
    setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 100);
  }

  imprimirDocumento(): void {
    const id = this.documentoActual()?.id;
    if (!id) { this.mostrarError('Primero debe emitir la retención'); return; }
    this.jasperReportes.generar('cxc', 'RPRT_RIDE_RETENCION_V2', { P_ID_RETENCION_V2: id }, 'PDF').subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.target = '_blank'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      },
      error: () => this.mostrarError('No se pudo generar el reporte'),
    });
  }

  copiarAutorizacion(): void {
    const clv = this.documentoActual()?.autorizacion || this.documentoActual()?.clave;
    if (!clv) { this.mostrarError('No existe clave de acceso disponible'); return; }
    this.portapapeles.copiar(clv).then((copiado) => {
      if (copiado) {
        this.mostrarExito('Clave copiada al portapapeles');
      } else {
        this.mostrarError('No se pudo copiar automáticamente. Seleccione la clave y use Ctrl+C.');
      }
    });
  }

  /**
   * Visible solo con estado ∈ {3,4,6} (firmada / enviada / no autorizada) — docs/cxc/
   * API-REENVIAR-RETENCION-AL-SRI.md §3. Con 5 (autorizada) o 1 (creada) no se muestra. La regla
   * de estados la aplica el backend; esto solo evita el clic obvio, no la duplica.
   */
  puedeReenviarSRI(): boolean {
    const estado = Number(this.documentoActual()?.estado);
    return [3, 4, 6].includes(estado);
  }

  reenviarAlSri(): void {
    const id = this.documentoActual()?.id;
    if (!id || !this.puedeReenviarSRI() || this.reenviando()) return;
    if (!window.confirm('Se volverá a enviar el comprobante al SRI. ¿Continuar?')) return;

    this.reenviando.set(true);
    this.service.reenviarSRI(id).subscribe({
      next: (resp) => {
        this.reenviando.set(false);
        const actual = this.documentoActual();
        if (actual) {
          this.documentoActual.set({
            ...actual,
            estado: resp?.estado ?? actual.estado,
            autorizacion: resp?.autorizacion || actual.autorizacion,
            clave: resp?.clave || actual.clave,
          });
        }
        // El mensaje del backend se muestra TAL CUAL, sin reemplazarlo: trae la causa real que
        // dio el SRI (p. ej. un fault de su propia infraestructura), no un texto genérico.
        if (resp?.exito) {
          this.mostrarExito(resp.mensaje);
        } else {
          this.mostrarAdvertencia(resp?.mensaje || 'El SRI no autorizó el reenvío.');
        }
      },
      error: (err) => {
        this.reenviando.set(false);
        this.mostrarError(mensajeDeError(err, 'No se pudo reenviar el comprobante al SRI'));
      },
    });
  }

  private extraerEstadoNumerico(resp: any): number | undefined {
    const valor = resp?.retencion?.estado ?? resp?.estado;
    if (valor === undefined || valor === null) return undefined;
    const num = Number(valor);
    return Number.isNaN(num) ? undefined : num;
  }

  estadoLabel(estado: number | null | undefined): string { return Number(estado) === 1 ? 'Activo' : 'Inactivo'; }

  setFecha(): void {
    this.fechaControl.setValue(new Date(), { emitEvent: false });
    this.obtenerFiscal();
    if (!this.fechaEmiDocControl.value) this.fechaEmiDocControl.setValue(new Date(), { emitEvent: false });
  }

  private _rawFecha: string = '';
  private _rawFechaEmiDoc: string = '';

  capturarFechaRaw(event: Event): void {
    this._rawFecha = (event.target as HTMLInputElement).value;
  }

  syncFechaFromRaw(event: FocusEvent): void {
    const rawValue = (this._rawFecha || (event.target as HTMLInputElement)?.value || '').trim();
    this._rawFecha = '';
    if (!rawValue) return;
    const parts = rawValue.split('/');
    if (parts.length !== 3) return;
    const dia = Number(parts[0]), mes = Number(parts[1]) - 1, anio = Number(parts[2]);
    if (!isNaN(dia) && dia >= 1 && dia <= 31 && !isNaN(mes) && mes >= 0 && mes <= 11 && !isNaN(anio) && anio >= 1000 && anio <= 9999) {
      const date = new Date(anio, mes, dia);
      if (date.getFullYear() === anio && date.getMonth() === mes && date.getDate() === dia) {
        const formatted = this.funcionesDatosS.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '';
        this.fechaControl.setValue(date, { emitEvent: false });
        setTimeout(() => {
          if (this.fechaRetencionV2InputRef?.nativeElement) this.fechaRetencionV2InputRef.nativeElement.value = formatted;
          this.obtenerFiscal();
        });
      }
    }
  }

  onFechaPickerChange(date: Date | null | undefined): void {
    const d = date || new Date();
    this.fechaControl.setValue(d, { emitEvent: false });
    const formatted = this.funcionesDatosS.formatoFecha(d, FuncionesDatosService.SOLO_FECHA) || '';
    setTimeout(() => {
      if (this.fechaRetencionV2InputRef?.nativeElement) this.fechaRetencionV2InputRef.nativeElement.value = formatted;
    });
    this.obtenerFiscal();
  }

  capturarFechaEmiDocRaw(event: Event): void {
    this._rawFechaEmiDoc = (event.target as HTMLInputElement).value;
  }

  syncFechaEmiDocFromRaw(event: FocusEvent): void {
    const rawValue = (this._rawFechaEmiDoc || (event.target as HTMLInputElement)?.value || '').trim();
    this._rawFechaEmiDoc = '';
    if (!rawValue) return;
    const parts = rawValue.split('/');
    if (parts.length !== 3) return;
    const dia = Number(parts[0]), mes = Number(parts[1]) - 1, anio = Number(parts[2]);
    if (!isNaN(dia) && dia >= 1 && dia <= 31 && !isNaN(mes) && mes >= 0 && mes <= 11 && !isNaN(anio) && anio >= 1000 && anio <= 9999) {
      const date = new Date(anio, mes, dia);
      if (date.getFullYear() === anio && date.getMonth() === mes && date.getDate() === dia) {
        const formatted = this.funcionesDatosS.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '';
        this.fechaEmiDocControl.setValue(date, { emitEvent: false });
        setTimeout(() => {
          if (this.fechaEmiDocV2InputRef?.nativeElement) this.fechaEmiDocV2InputRef.nativeElement.value = formatted;
        });
      }
    }
  }

  onFechaEmiDocPickerChange(date: Date | null | undefined): void {
    const d = date || new Date();
    this.fechaEmiDocControl.setValue(d, { emitEvent: false });
    const formatted = this.funcionesDatosS.formatoFecha(d, FuncionesDatosService.SOLO_FECHA) || '';
    setTimeout(() => {
      if (this.fechaEmiDocV2InputRef?.nativeElement) this.fechaEmiDocV2InputRef.nativeElement.value = formatted;
    });
  }

  responsive(width: number): void { this.vertical = width < 1024; }

  private calcularTotalRetenido(): void {
    this.totalRetenido = this.rd(this.listaDetalles.reduce((s, d) => s + Number(d.valorReten || 0), 0));
  }

  private limpiarDetalle(): void {
    // Solo limpia los campos de la línea de detalle, NO los del documento retenido
    this.idImpuesto = null; this.idPorcentaje = null; this.filtroPorcentaje = '';
    this.txtBaseImponible = 0; this.txtPorcentaje = 0; this.txtValorReten = 0;
    this.tablaPorcentajes = [];
  }

  private cargarSesion(): void {
    const usuario = usuarioSesion();
    if (usuario) { this.vUsuario = usuario; }

    const f = sessionStorage.getItem('facturador') || localStorage.getItem('facturador');
    if (f) { try { this.vFacturador = JSON.parse(f) as Facturador; } catch { /* ignore */ } }
  }

  private cargarFacturadorYPtoEmision(): void {
    if (!this.vFacturador?.id) {
      this.facturadorService.getAll().subscribe({
        next: (fs) => { const f = (fs || [])[0]; if (f) { this.vFacturador = f; this.cargarPuntosEmision(); } },
      });
      return;
    }
    this.cargarPuntosEmision();
  }

  private cargarPuntosEmision(): void {
    this.puntoEmisionService.getAll().subscribe({
      next: (ps) => { const a = (ps || []).filter((p) => p.estado === 1); this.ptosEmision = a; this.ptoEmision = a[0] || null; },
    });
  }

  private cargarCatalogos(): void {
    this.detalleSriService.getAll().subscribe({
      next: (all) => {
        const d = (all || []).filter((x) => x.estado === 1);
        this.tablaTiposDoc = d.filter((x) => this.gTC(x.lsri) === TABLA_TIPO_DOC);
        this.tablaImpuestos = d.filter((x) => this.gTC(x.lsri) === TABLA_IMPUESTO);
        this.tablaPorcentajesIR = d.filter((x) => this.gTC(x.lsri) === TABLA_PORCENTAJE_IR);
        this.tablaPorcentajesIVA = d.filter((x) => this.gTC(x.lsri) === TABLA_PORCENTAJE_IVA_R);
        this.tablaPorcentajesISD = d.filter((x) => this.gTC(x.lsri) === TABLA_PORCENTAJE_ISD);
        this.tablaFormasPago = d.filter((x) => this.gTC(x.lsri) === TABLA_FORMA_PAGO);
        if (this.tablaTiposDoc.length) this.idDocumento = this.tablaTiposDoc[0];
        if (this.tablaImpuestos.length) { this.idImpuesto = this.tablaImpuestos[0]; this.onCambioImpuesto(); }
        const fpDefault = this.tablaFormasPago.find((x) => x.codigo === '20');
        if (fpDefault) this.idFormaPago = fpDefault;
        this.aplicarSustentoPrefill();
      },
    });
  }

  private parseFechaLocal(t: string | Date | null | undefined): Date {
    if (t instanceof Date) return t;
    const fechaTexto = String(t || '').trim();
    if (!fechaTexto) return new Date();
    if (fechaTexto.includes('/')) {
      const [d, m, a] = fechaTexto.split('/').map(Number);
      if (a && m && d) return new Date(a, m - 1, d);
    }
    const [a, m, d] = fechaTexto.split('-').map(Number);
    if (!a || !m || !d) return new Date(fechaTexto);
    return new Date(a, m - 1, d);
  }

  get tablaPorcentajesFiltrados(): DetalleSri[] {
    const q = this.filtroPorcentaje.trim().toLowerCase();
    if (!q) return this.tablaPorcentajes;
    return this.tablaPorcentajes.filter(
      (p) => p.codigo.toLowerCase().includes(q) || p.detalle.toLowerCase().includes(q)
    );
  }

  onFiltroPorcentajeChange(valor: string): void {
    this.filtroPorcentaje = valor || '';
  }

  compareSri(a: DetalleSri | null, b: DetalleSri | null): boolean {
    return !!a && !!b && a.id === b.id;
  }

  private gTC(lsri: number | { tabla?: string }): string {
    if (typeof lsri === 'object' && lsri?.tabla) return String(lsri.tabla);
    return typeof lsri === 'number' ? String(lsri) : '';
  }

  private rd(v: number, d = 2): number {
    const f = 10 ** d;
    return Math.round((Number(v || 0) + Number.EPSILON) * f) / f;
  }

  private parseError(error: unknown, fallback: string): string {
    if (!error) return fallback;
    if (typeof error === 'string') return error;
    if (typeof error === 'object' && error !== null) {
      const err = error as Record<string, unknown>;
      if (err['message'] && typeof err['message'] === 'string') return err['message'];
      if (err['error']) {
        if (typeof err['error'] === 'string') return err['error'];
        const inner = err['error'] as Record<string, unknown>;
        if (inner['message'] && typeof inner['message'] === 'string') return inner['message'];
        if (inner['mensaje'] && typeof inner['mensaje'] === 'string') return inner['mensaje'];
      }
      if (err['statusText'] && typeof err['statusText'] === 'string' && err['statusText'] !== 'Unknown Error')
        return err['statusText'] as string;
    }
    return fallback;
  }

  private mostrarExito(mensaje: string): void {
    this.snackBar.open(mensaje, 'Cerrar', { duration: 3500, panelClass: ['snackbar-success'], horizontalPosition: 'center', verticalPosition: 'bottom' });
  }

  // La clase amber real está definida globalmente como `.snackbar-warn` (src/styles/styles.scss),
  // no `.snackbar-warning` — con ese nombre el snackbar quedaba sin color (bug preexistente).
  private mostrarAdvertencia(mensaje: string): void {
    this.snackBar.open(mensaje, 'Cerrar', { duration: 7000, panelClass: ['snackbar-warn'], horizontalPosition: 'center', verticalPosition: 'bottom' });
  }

  private mostrarError(mensaje: string): void {
    this.snackBar.open(mensaje, 'Cerrar', { duration: 4500, panelClass: ['snackbar-error'], horizontalPosition: 'center', verticalPosition: 'bottom' });
  }
}
