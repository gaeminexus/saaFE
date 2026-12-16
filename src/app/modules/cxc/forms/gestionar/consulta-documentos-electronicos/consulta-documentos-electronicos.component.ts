import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnInit, ViewChild, inject, signal } from '@angular/core';
import { FormsModule, ReactiveFormsModule, UntypedFormControl } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableDataSource } from '@angular/material/table';
import { forkJoin, of, Observable } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { MaterialFormModule } from '../../../../../shared/modules/material-form.module';
import { AppStateService } from '../../../../../shared/services/app-state.service';
import { PermisosService } from '../../../../../shared/services/permisos.service';
import { Permisos } from '../../../../../shared/model/permisos';
import { mensajeDeError } from '../../../../../shared/utils/mensaje-error.util';
import { MovimientoRelacionado } from '../../../../../shared/model/pagos-cobros/movimiento-relacionado';
import { ContabilizarDocumentoResponse } from '../../../model/contabilizar-documento';
import { ExportService } from '../../../../../shared/services/export.service';
import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { JasperReportesService } from '../../../../../shared/services/jasper-reportes.service';
import { PortapapelesService } from '../../../../../shared/services/portapapeles.service';
import { FacturaEmitirService } from '../../../service/emitir/factura-emitir.service';
import { NotaCreditoEmitirService } from '../../../service/emitir/nota-credito-emitir.service';
import { NotaDebitoEmitirService } from '../../../service/emitir/nota-debito-emitir.service';
import { RetencionV2EmitirService } from '../../../service/emitir/retencion-v2-emitir.service';
import { LiquidacionEmitirService } from '../../../service/emitir/liquidacion-emitir.service';
import { RetencionEmitirService } from '../../../service/emitir/retencion-emitir.service';
import { DetalleSriService } from '../../../service/detalle-sri.service';
import { ActualizarEstadoResultadoDialogComponent } from '../actualizar-estado-resultado-dialog/actualizar-estado-resultado-dialog.component';
import { ConsultaSriDialogComponent } from '../consulta-sri-dialog/consulta-sri-dialog.component';
import {
  AnularDocumentoCompraDialogComponent,
  AnularDocumentoCompraDialogResult,
} from '../../../../cxp/forms/procesos/dialogs/anular-documento-compra-dialog/anular-documento-compra-dialog.component';
import { criteriosDocumentoEmitido } from '../../../../../shared/utils/criterios-documento-emitido.util';
import { usuarioSesion as usuarioDeSesion } from '../../../../../shared/services/usuario-sesion';

export type TipoDocumento = 'TODOS' | 'FACTURA' | 'NOTA_CREDITO' | 'NOTA_DEBITO' | 'RETENCION' | 'RETENCION_V1' | 'LIQUIDACION';

/** `ESTADOEMISION` que graban los `anular` del backend en todos los documentos emitidos (LSRI 603). */
const ESTADO_EMISION_ANULADA = 3;

export interface DocumentoElectronico {
  id: number;
  tipo: TipoDocumento;
  tipoLabel: string;
  numero: string;
  clienteIdentificacion: string;
  clienteNombre: string;
  fecha: Date | string | null;
  autorizacion: string;
  subtotal: number;
  subcero: number;
  /** Solo la Factura de venta guarda base 5% (NC, ND y liquidación no tienen esa columna en el backend) — null = no aplica. */
  subtotal5: number | null;
  vIVA: number;
  total: number;
  estadoEmision: number | string | null;
  ambiente: number;
  /**
   * El `estado` de los cinco documentos electrónicos (1/3/4/5/6: creada/firmada/enviada/
   * autorizada/no autorizada — el flujo de emisión electrónica, mismo campo sobrecargado de
   * `CriterioVentaVigente` en los cinco, docs/cxc/API-CONTABILIZAR-DOCUMENTO-AUTORIZADO.md §5.3).
   * NO es lo mismo que `estadoEmision` (LSRI 603, el flag genérico Pendiente/Emitida/Anulada de
   * arriba) — se llamaba `estadoRetencion` cuando solo cubría RETENCION (reenviar al SRI).
   */
  estadoElectronico?: number;
  anulada: boolean;
  /** Los tres datos de la anulación llegan vacíos en la liquidación: `CBR.LQCS` no tiene esas columnas. */
  fechaAnulacion: Date | null;
  usuarioAnulacion: string;
  motivoAnulacion: string;
}

@Component({
  selector: 'app-consulta-documentos-electronicos',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, MaterialFormModule, ConsultaSriDialogComponent],
  templateUrl: './consulta-documentos-electronicos.component.html',
  styleUrl: './consulta-documentos-electronicos.component.scss',
})
export class ConsultaDocumentosElectronicosComponent implements OnInit {
  @ViewChild('fechaDesdeInput', { read: ElementRef }) fechaDesdeInputRef!: ElementRef<HTMLInputElement>;
  @ViewChild('fechaHastaInput', { read: ElementRef }) fechaHastaInputRef!: ElementRef<HTMLInputElement>;

  private facturaService    = inject(FacturaEmitirService);
  private ncService         = inject(NotaCreditoEmitirService);
  private ndService         = inject(NotaDebitoEmitirService);
  private retService        = inject(RetencionV2EmitirService);
  private retV1Service      = inject(RetencionEmitirService);
  private liquidacionService = inject(LiquidacionEmitirService);
  private detalleSriService = inject(DetalleSriService);
  private jasperReportes    = inject(JasperReportesService);
  private exportService     = inject(ExportService);
  private funcionesDatosS   = inject(FuncionesDatosService);
  private snackBar          = inject(MatSnackBar);
  private dialog            = inject(MatDialog);
  private permisosService   = inject(PermisosService);
  private portapapeles      = inject(PortapapelesService);
  private appState          = inject(AppStateService);

  cargando    = signal(false);
  imprimiendo = signal(false);
  anulando    = signal(false);
  estados     = signal<Array<{ value: string; label: string }>>([]);
  sinBusqueda = signal(true);
  /** id de la retención cuyo reenvío al SRI está en curso; null si ninguna. */
  idReenviando = signal<number | null>(null);
  /** id del documento cuya contabilización está en curso; null si ninguna. */
  idContabilizando = signal<number | null>(null);

  /** Usuario de sesión, sin relleno: si no hay, `usuarioDeSesion()` cierra la sesión y lanza error. */
  private get usuarioSesion(): string {
    return usuarioDeSesion();
  }

  // Filtros
  tipoDocumento: TipoDocumento = 'TODOS';
  estadoFiltro: string = 'TODOS';
  fechaDesdeControl = new UntypedFormControl(null);
  fechaHastaControl = new UntypedFormControl(null);
  numeroAutorizacion = '';
  cliente = '';

  private _rawFechaDesde = '';
  private _rawFechaHasta = '';

  tiposDocumento: Array<{ value: TipoDocumento; label: string }> = [
    { value: 'TODOS',        label: 'Todos' },
    { value: 'FACTURA',      label: 'Factura' },
    { value: 'NOTA_CREDITO', label: 'Nota de Crédito' },
    { value: 'NOTA_DEBITO',  label: 'Nota de Débito' },
    { value: 'RETENCION',    label: 'Retención' },
    { value: 'LIQUIDACION',  label: 'Liquidación de compra' },
  ];

  columnas = [
    'tipo',
    'numero',
    'clienteIdentificacion',
    'clienteNombre',
    'fecha',
    'autorizacion',
    'subtotal',
    'subcero',
    'subtotal5',
    'vIVA',
    'total',
    'estadoEmision',
    'acciones',
  ];

  dataSource = new MatTableDataSource<DocumentoElectronico>([]);
  registros: DocumentoElectronico[] = [];

  ngOnInit(): void {
    this.cargarEstados();
    // Precargar fechas con el mes actual
    const hoy = new Date();
    const primerDia = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
    const ultimoDia = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0);
    this.fechaDesdeControl.setValue(primerDia, { emitEvent: false });
    this.fechaHastaControl.setValue(ultimoDia, { emitEvent: false });
  }

  private cargarEstados(): void {
    const LSRI_ESTADOS = '603';
    this.detalleSriService.getAll().subscribe({
      next: (detalles) => {
        const estadosFiltered = (detalles || [])
          .filter((d) => d.estado === 1 && this.getTablaCodigo(d.lsri) === LSRI_ESTADOS)
          .map((d) => ({ value: d.codigo, label: d.detalle }))
          .sort((a, b) => Number(a.value) - Number(b.value));
        this.estados.set(estadosFiltered);
      },
      error: () => this.estados.set([]),
    });
  }

  private getTablaCodigo(lsri: number | { tabla?: string }): string {
    if (typeof lsri === 'object' && lsri?.tabla) return String(lsri.tabla);
    if (typeof lsri === 'number') return String(lsri);
    return '';
  }

  buscar(): void {
    const fechaDesde = this.fechaDesdeControl.value as Date | null;
    const fechaHasta = this.fechaHastaControl.value as Date | null;
    const tieneCliente = this.cliente.trim().length > 0;
    const tieneAutorizacion = this.numeroAutorizacion.trim().length > 0;

    if (!fechaDesde && !fechaHasta && !tieneCliente && !tieneAutorizacion) {
      this.mostrarError('Debe ingresar al menos un filtro de búsqueda (fecha, cliente o autorización).');
      return;
    }

    this.sinBusqueda.set(false);
    this.cargando.set(true);

    const filtrosBase = {
      textoCliente: this.cliente,
      autorizacion: this.numeroAutorizacion,
      fechaDesde,
      fechaHasta,
      estadoEmision: this.estadoFiltro !== 'TODOS' ? Number(this.estadoFiltro) : null,
    };

    // Cada entidad tiene su propio criterio: mismos filtros, pero `campoRelacion` cambia
    // ('proveedor' en RetencionV2, 'titular' en las otras cuatro — ver criteriosDocumentoEmitido)
    // y `fechaConHora` también (Factura.fecha es LocalDate; las otras cuatro son LocalDateTime).
    const criteriosFactura = criteriosDocumentoEmitido(filtrosBase, 'titular', false);
    const criteriosNC = criteriosDocumentoEmitido(filtrosBase, 'titular', true);
    const criteriosND = criteriosDocumentoEmitido(filtrosBase, 'titular', true);
    const criteriosRet = criteriosDocumentoEmitido(filtrosBase, 'proveedor', true);
    const criteriosLiq = criteriosDocumentoEmitido(filtrosBase, 'titular', true);
    const criteriosRetV1 = criteriosDocumentoEmitido(filtrosBase, 'proveedor', true);

    const cargarFacturas   = (this.tipoDocumento === 'TODOS' || this.tipoDocumento === 'FACTURA')
      ? this.facturaService.selectByCriteria(criteriosFactura).pipe(catchError(() => of(null))) : of(null);
    const cargarNC         = (this.tipoDocumento === 'TODOS' || this.tipoDocumento === 'NOTA_CREDITO')
      ? this.ncService.selectByCriteria(criteriosNC).pipe(catchError(() => of(null)))      : of(null);
    const cargarND         = (this.tipoDocumento === 'TODOS' || this.tipoDocumento === 'NOTA_DEBITO')
      ? this.ndService.selectByCriteria(criteriosND).pipe(catchError(() => of(null)))      : of(null);
    const cargarRet        = (this.tipoDocumento === 'TODOS' || this.tipoDocumento === 'RETENCION')
      ? this.retService.selectByCriteria(criteriosRet).pipe(catchError(() => of(null)))     : of(null);
    const cargarLiq        = (this.tipoDocumento === 'TODOS' || this.tipoDocumento === 'LIQUIDACION')
      ? this.liquidacionService.selectByCriteria(criteriosLiq).pipe(catchError(() => of(null))) : of(null);

    // «Retención» son dos tablas: la v2 (CBR.RTV2) y la v1 (CBR.RTNC).
    const cargarRetV1      = (this.tipoDocumento === 'TODOS' || this.tipoDocumento === 'RETENCION')
      ? this.retV1Service.selectByCriteria(criteriosRetV1).pipe(catchError(() => of(null))) : of(null);

    forkJoin([cargarFacturas, cargarNC, cargarND, cargarRet, cargarLiq, cargarRetV1]).subscribe({
      next: ([facturas, notasC, notasD, retenciones, liquidaciones, retencionesV1]) => {
        const docs: DocumentoElectronico[] = [];

        (facturas || []).forEach((f: any) => docs.push(this.normalizarFactura(f)));
        (notasC   || []).forEach((n: any) => docs.push(this.normalizarNotaCredito(n)));
        (notasD   || []).forEach((n: any) => docs.push(this.normalizarNotaDebito(n)));
        (retenciones || []).forEach((r: any) => docs.push(this.normalizarRetencion(r)));
        (liquidaciones || []).forEach((l: any) => docs.push(this.normalizarLiquidacion(l)));
        (retencionesV1 || []).forEach((r: any) => docs.push(this.normalizarRetencionV1(r)));

        const ordenados = docs.sort((a, b) => {
          const fa = this.asDate(a.fecha)?.getTime() || 0;
          const fb = this.asDate(b.fecha)?.getTime() || 0;
          return fb - fa || (b.id || 0) - (a.id || 0);
        });

        this.registros = ordenados;
        this.dataSource.data = ordenados;
        this.cargando.set(false);
      },
      error: () => {
        this.cargando.set(false);
        this.mostrarError('Error al cargar los documentos electrónicos');
      },
    });
  }

  limpiarFiltros(): void {
    this.tipoDocumento     = 'TODOS';
    this.estadoFiltro      = 'TODOS';
    const hoy = new Date();
    this.fechaDesdeControl.setValue(new Date(hoy.getFullYear(), hoy.getMonth(), 1), { emitEvent: false });
    this.fechaHastaControl.setValue(new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0), { emitEvent: false });
    this.numeroAutorizacion = '';
    this.cliente           = '';
    this.registros         = [];
    this.dataSource.data   = [];
    this.sinBusqueda.set(true);
    setTimeout(() => {
      if (this.fechaDesdeInputRef?.nativeElement) this.fechaDesdeInputRef.nativeElement.value = '';
      if (this.fechaHastaInputRef?.nativeElement) this.fechaHastaInputRef.nativeElement.value = '';
    });
    this.buscar();
  }

  capturarFechaDesdeRaw(event: Event): void {
    this._rawFechaDesde = (event.target as HTMLInputElement).value;
  }

  syncFechaDesdeFromRaw(event: FocusEvent): void {
    const rawValue = (this._rawFechaDesde || (event.target as HTMLInputElement)?.value || '').trim();
    this._rawFechaDesde = '';
    if (!rawValue) return;
    const parts = rawValue.split('/');
    if (parts.length !== 3) return;
    const dia = Number(parts[0]), mes = Number(parts[1]) - 1, anio = Number(parts[2]);
    if (!isNaN(dia) && dia >= 1 && dia <= 31 && !isNaN(mes) && mes >= 0 && mes <= 11 && !isNaN(anio) && anio >= 1000 && anio <= 9999) {
      const date = new Date(anio, mes, dia);
      if (date.getFullYear() === anio && date.getMonth() === mes && date.getDate() === dia) {
        const formatted = this.funcionesDatosS.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '';
        this.fechaDesdeControl.setValue(date, { emitEvent: false });
        setTimeout(() => {
          if (this.fechaDesdeInputRef?.nativeElement) this.fechaDesdeInputRef.nativeElement.value = formatted;
        });
      }
    }
  }

  onFechaDesdePickerChange(date: Date | null | undefined): void {
    this.fechaDesdeControl.setValue(date || null, { emitEvent: false });
    const formatted = date ? this.funcionesDatosS.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '' : '';
    setTimeout(() => {
      if (this.fechaDesdeInputRef?.nativeElement) this.fechaDesdeInputRef.nativeElement.value = formatted;
    });
  }

  capturarFechaHastaRaw(event: Event): void {
    this._rawFechaHasta = (event.target as HTMLInputElement).value;
  }

  syncFechaHastaFromRaw(event: FocusEvent): void {
    const rawValue = (this._rawFechaHasta || (event.target as HTMLInputElement)?.value || '').trim();
    this._rawFechaHasta = '';
    if (!rawValue) return;
    const parts = rawValue.split('/');
    if (parts.length !== 3) return;
    const dia = Number(parts[0]), mes = Number(parts[1]) - 1, anio = Number(parts[2]);
    if (!isNaN(dia) && dia >= 1 && dia <= 31 && !isNaN(mes) && mes >= 0 && mes <= 11 && !isNaN(anio) && anio >= 1000 && anio <= 9999) {
      const date = new Date(anio, mes, dia);
      if (date.getFullYear() === anio && date.getMonth() === mes && date.getDate() === dia) {
        const formatted = this.funcionesDatosS.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '';
        this.fechaHastaControl.setValue(date, { emitEvent: false });
        setTimeout(() => {
          if (this.fechaHastaInputRef?.nativeElement) this.fechaHastaInputRef.nativeElement.value = formatted;
        });
      }
    }
  }

  onFechaHastaPickerChange(date: Date | null | undefined): void {
    this.fechaHastaControl.setValue(date || null, { emitEvent: false });
    const formatted = date ? this.funcionesDatosS.formatoFecha(date, FuncionesDatosService.SOLO_FECHA) || '' : '';
    setTimeout(() => {
      if (this.fechaHastaInputRef?.nativeElement) this.fechaHastaInputRef.nativeElement.value = formatted;
    });
  }

  imprimir(row: DocumentoElectronico): void {
    let reporte: string;
    let parametros: Record<string, unknown>;

    switch (row.tipo) {
      case 'FACTURA':      reporte = 'RPRT_RIDE_FACTURA';       parametros = { P_ID_FACTURA: row.id };       break;
      case 'NOTA_CREDITO': reporte = 'RPRT_RIDE_NOTA_CREDITO';  parametros = { P_ID_NOTA_CREDITO: row.id };  break;
      case 'NOTA_DEBITO':  reporte = 'RPRT_RIDE_NOTA_DEBITO';   parametros = { P_ID_NOTA_DEBITO: row.id };   break;
      case 'RETENCION':    reporte = 'RPRT_RIDE_RETENCION_V2';   parametros = { P_ID_RETENCION_V2: row.id };   break;
      // El comentario que estuvo acá decía que el .jasper de RIDE de liquidación "aún no
      // está compilado en el backend" y por eso caía a descargar los archivos de CBR.PTLC.
      // Verificado el 2026-08-31: RPRT_RIDE_LIQUIDACION.jasper SÍ existe en
      // saaBE/src/main/resources/rep/cxc/ y el backend ya lo invoca con P_ID_LIQUIDACION
      // (LiquidacionCompraServiceImpl.generarPDFLiquidacion). El comentario era cierto
      // cuando se escribió y quedó viejo.
      //
      // El fallback no era inofensivo: PTLC sólo tiene archivos si la liquidación llegó a
      // autorizarse, así que para una liquidación emitida y no autorizada la pantalla decía
      // "No hay archivos generados todavía" y no había forma de ver el RIDE.
      case 'LIQUIDACION':  reporte = 'RPRT_RIDE_LIQUIDACION';  parametros = { P_ID_LIQUIDACION: row.id };  break;
      default: this.mostrarError('Tipo de documento sin reporte configurado'); return;
    }

    this.imprimiendo.set(true);
    this.jasperReportes.generar('cxc', reporte, parametros, 'PDF').subscribe({
      next: (blob) => {
        this.imprimiendo.set(false);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.target = '_blank'; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      },
      error: () => { this.imprimiendo.set(false); this.mostrarError('No se pudo generar el reporte'); },
    });
  }

  // imprimirLiquidacion() se eliminó el 2026-08-31: descargaba los archivos de CBR.PTLC como
  // sustituto del RIDE, y el RIDE real ya se genera arriba con RPRT_RIDE_LIQUIDACION. El XML
  // firmado y el autorizado siguen estando disponibles desde la pantalla de emisión
  // (emitir/liquidaciones → descargarRideXml), que es donde tiene sentido buscarlos.

  // ─── Acciones por fila ──────────────────────────────────────────────────

  autorizar(row: DocumentoElectronico): void {
    if (this.estaAnulada(row)) { this.mostrarInfo(this.tooltipSriAnulado); return; }
    if (!this.puedeAutorizar(row)) {
      this.mostrarInfo('Solo se puede autorizar documentos en estado pendiente');
      return;
    }
    const req$ = (() => {
      switch (row.tipo) {
        case 'FACTURA':      return this.facturaService.reintentarAutorizacion({ idFactura: row.id });
        case 'NOTA_CREDITO': return this.ncService.reintentarAutorizacion({ idNotaCredito: row.id });
        case 'NOTA_DEBITO':  return this.ndService.reintentarAutorizacion({ idNotaDebito: row.id });
        case 'RETENCION':    return this.retService.reintentarAutorizacion({ idRetencion: row.id });
        case 'LIQUIDACION':  return this.liquidacionService.reintentarAutorizacion(row.id);
        default: return of(null);
      }
    })();
    req$.subscribe({
      next: () => { this.mostrarExito('Reintento de autorización enviado'); this.buscar(); },
      error: () => this.mostrarError('No se pudo reintentar la autorización'),
    });
  }

  reenviarMail(row: DocumentoElectronico): void {
    if (!this.puedeEmitida(row)) {
      this.mostrarInfo('Solo se puede reenviar mail para documentos en estado emitida');
      return;
    }
    const correoDefecto = this.obtenerCorreoRow(row);
    const ingresado = window.prompt('Ingrese correos separados por ;', correoDefecto);
    if (ingresado === null) return;
    const destinatarios = ingresado.split(';').map(c => c.trim()).filter(c => c.length > 0);
    if (!destinatarios.length) { this.mostrarInfo('Debe ingresar al menos un correo'); return; }
    const invalido = destinatarios.find(c => !this.esCorreoValido(c));
    if (invalido) { this.mostrarError(`Correo inválido: ${invalido}`); return; }
    const dest = destinatarios.join(';');
    const req$ = (() => {
      switch (row.tipo) {
        case 'FACTURA':      return this.facturaService.reenviarEmail({ idFactura: row.id, destinatarios: dest });
        case 'NOTA_CREDITO': return this.ncService.reenviarEmail({ idNotaCredito: row.id, destinatarios: dest });
        case 'NOTA_DEBITO':  return this.ndService.reenviarEmail({ idNotaDebito: row.id, destinatarios: dest });
        case 'RETENCION':    return this.retService.reenviarEmail({ idRetencion: row.id, destinatarios: dest });
        case 'LIQUIDACION':  return this.liquidacionService.reenviarEmail({ idLiquidacion: row.id, destinatarios: dest });
        default: return of(null);
      }
    })();
    req$.subscribe({
      next: () => this.mostrarExito('Reenvío de correo solicitado'),
      error: () => this.mostrarError('No se pudo reenviar el correo'),
    });
  }

  /**
   * Anulación en cascada (ítem 14, 2026-08-28): antes de preguntar el motivo, consulta si el
   * documento tiene movimientos relacionados (cobros, notas, retenciones, anticipos cruzados —
   * o, para una retención, facturas de COMPRA afectadas) y, si los tiene, exige confirmación
   * explícita de cascada. Reemplaza el aviso ad-hoc que solo miraba NCs de una factura
   * (`AdvertenciaNcDialogComponent`, ya no se llama desde acá): ahora cubre los 5 tipos con el
   * mismo mecanismo real que usa el backend para bloquear (409) si no se confirma la cascada.
   */
  anular(row: DocumentoElectronico): void {
    if (Number(row.estadoEmision) === 3) {
      this.mostrarInfo('El documento ya está anulado'); return;
    }
    const tipoLabel = row.tipoLabel || 'Documento';

    this.anulando.set(true);
    this.movimientosRelacionadosDe(row).subscribe({
      next: (movs) => {
        this.anulando.set(false);
        this.abrirDialogoAnular(row, tipoLabel, movs || []);
      },
      error: (err: Error) => {
        this.anulando.set(false);
        this.mostrarError(mensajeDeError(err, 'No se pudieron consultar los movimientos relacionados'));
      },
    });
  }

  private movimientosRelacionadosDe(row: DocumentoElectronico): Observable<MovimientoRelacionado[]> {
    switch (row.tipo) {
      case 'FACTURA':      return this.facturaService.movimientosRelacionados(row.id);
      case 'NOTA_CREDITO':  return this.ncService.movimientosRelacionados(row.id);
      case 'NOTA_DEBITO':   return this.ndService.movimientosRelacionados(row.id);
      case 'RETENCION':     return this.retService.movimientosRelacionados(row.id);
      case 'LIQUIDACION':   return this.liquidacionService.movimientosRelacionados(row.id);
      default: return of([]);
    }
  }

  private abrirDialogoAnular(row: DocumentoElectronico, tipoLabel: string, movimientos: MovimientoRelacionado[]): void {
    this.permisosService.ejecutarSiPermitido(
      Permisos.CXC_DOCUMENTOS_ELECTRONICOS_ANULAR_DOCUMENTO_DE_COMPRA,
      () => {
        this.dialog.open(AnularDocumentoCompraDialogComponent, {
          width: '560px', disableClose: true,
          data: { tipoLabel, numero: row.numero || String(row.id), movimientos },
        }).afterClosed().subscribe((result: AnularDocumentoCompraDialogResult | null) => {
          if (!result) return;

          this.anulando.set(true);
          const usuario = this.usuarioSesion;
          const idUsuario = this.appState.getIdUsuarioObligatorio();
          const { motivo, anularEnCascada } = result;
          const req$: Observable<any> = (() => {
            switch (row.tipo) {
              case 'FACTURA':      return this.facturaService.anularFactura({ idFactura: row.id, usuario, idUsuario, motivo, anularEnCascada });
              case 'NOTA_CREDITO': return this.ncService.anular({ idNotaCredito: row.id, usuario, idUsuario, motivo, anularEnCascada });
              case 'NOTA_DEBITO':  return this.ndService.anular({ idNotaDebito: row.id, usuario, idUsuario, motivo, anularEnCascada });
              case 'RETENCION':    return this.retService.anular({ idRetencion: row.id, usuario, idUsuario, motivo, anularEnCascada });
              case 'LIQUIDACION':  return this.liquidacionService.anular({ idLiquidacion: row.id, usuario, idUsuario, motivo, anularEnCascada });
              default: return of(null);
            }
          })();
          req$.subscribe({
            next: (resp: any) => {
              this.anulando.set(false);
              this.mostrarExito(resp?.mensaje || `${tipoLabel} anulada correctamente`);
              this.buscar();
            },
            error: (err: Error) => {
              this.anulando.set(false);
              this.mostrarError(mensajeDeError(err, 'No se pudo anular el documento'));
            },
          });
        });
      },
      (mensaje) => this.mostrarError(mensaje.toUpperCase()),
    );
  }

  /** Busca NCs relacionadas con la factura. Si existen, abre advertencia y retorna Observable<boolean>. */
  consultarYActualizarEstado(row: DocumentoElectronico): void {
    if (this.estaAnulada(row)) { this.mostrarInfo(this.tooltipSriAnulado); return; }
    if (!row.autorizacion) {
      this.mostrarInfo('Este documento no tiene clave de acceso disponible');
      return;
    }
    this.permisosService.ejecutarSiPermitido(
      Permisos.CXC_ACTUALIZAR_ESTADO_RESULTADO,
      () => {
        const req$ = (() => {
          switch (row.tipo) {
            case 'FACTURA':      return this.facturaService.consultarYActualizarEstado(row.id);
            case 'NOTA_CREDITO': return this.ncService.consultarYActualizarEstado(row.id);
            case 'NOTA_DEBITO':  return this.ndService.consultarYActualizarEstado(row.id);
            case 'RETENCION':    return this.retService.consultarYActualizarEstado(row.id);
            case 'LIQUIDACION':  return this.liquidacionService.consultarYActualizarEstado(row.id);
            default: return of(null);
          }
        })();
        this.imprimiendo.set(true);
        req$.subscribe({
          next: (resp) => {
            this.imprimiendo.set(false);
            if (resp) {
              this.dialog.open(ActualizarEstadoResultadoDialogComponent, {
                data: resp,
                width: '520px',
                disableClose: false,
              });
            } else {
              this.mostrarExito('Consulta realizada');
            }
            this.buscar();
          },
          error: () => {
            this.imprimiendo.set(false);
            this.mostrarError('No se pudo consultar el estado en el SRI');
          },
        });
      },
      (mensaje) => this.mostrarError(mensaje.toUpperCase()),
    );
  }

  /**
   * Visible solo para retenciones en estado ∈ {3,4,6} (firmada / enviada / no autorizada) —
   * docs/cxc/API-REENVIAR-RETENCION-AL-SRI.md §3. Con 5 (autorizada) o 1 (creada) no se muestra.
   * No es el mismo botón que "Actualizar estado SRI" (consultarYActualizarEstado): ese solo
   * consulta autorización y no sirve mientras el SRI nunca recibió el comprobante.
   */
  puedeReenviarSRI(row: DocumentoElectronico): boolean {
    if (row.tipo !== 'RETENCION') return false;
    const estado = Number(row.estadoElectronico);
    return [3, 4, 6].includes(estado);
  }

  reenviarSRI(row: DocumentoElectronico): void {
    if (!this.puedeReenviarSRI(row) || this.idReenviando() !== null) return;
    if (!window.confirm('Se volverá a enviar el comprobante al SRI. ¿Continuar?')) return;

    this.idReenviando.set(row.id);
    this.retService.reenviarSRI(row.id).subscribe({
      next: (resp) => {
        this.idReenviando.set(null);
        // El mensaje del backend se muestra TAL CUAL, sin reemplazarlo: trae la causa real que
        // dio el SRI, no un texto genérico.
        if (resp?.exito) {
          this.mostrarExito(resp.mensaje);
        } else {
          this.mostrarAdvertencia(resp?.mensaje || 'El SRI no autorizó el reenvío.');
        }
        this.buscar();
      },
      error: (err: Error) => {
        this.idReenviando.set(null);
        this.mostrarError(mensajeDeError(err, 'No se pudo reenviar el comprobante al SRI'));
      },
    });
  }

  /**
   * Visible solo para documentos autorizados (`estado = 5`), en los cinco tipos —
   * docs/cxc/API-CONTABILIZAR-DOCUMENTO-AUTORIZADO.md §4/§5.3. NO calcula si falta el asiento o
   * el cruce: eso lo decide el backend (es idempotente, responde `yaEstabaCompleto` si no había
   * nada que hacer) — duplicar esa cuenta acá es cómo el frontend y el backend se desincronizan.
   */
  puedeContabilizar(row: DocumentoElectronico): boolean {
    return !this.soloConsulta(row) && Number(row.estadoElectronico) === 5;
  }

  /**
   * La retención v1 se lista para que la numeración esté completa, sin acciones que escriban: todas
   * las de esta pantalla van contra los endpoints de la v2, y los ids de las dos tablas se cruzan.
   */
  soloConsulta(row: DocumentoElectronico): boolean {
    return row.tipo === 'RETENCION_V1';
  }

  readonly tooltipSriAnulado = 'Documento anulado: no se consulta al SRI';

  /**
   * Protección mientras el backend no lo valide: sus `consultarYActualizarEstado` y
   * `reintentarAutorizacion` solo miran `estado = 5`, y un anulado (`estado = 0`) al que el SRI
   * le responda AUTORIZADO vuelve a quedar autorizado.
   */
  estaAnulada(row: DocumentoElectronico): boolean {
    return row.anulada || row.estadoElectronico === 0;
  }

  detalleAnulacion(row: DocumentoElectronico): string {
    const lineas: string[] = [];
    if (row.fechaAnulacion) lineas.push(`Anulada el ${this.formatearFechaHora(row.fechaAnulacion)}`);
    if (row.usuarioAnulacion) lineas.push(`Por: ${row.usuarioAnulacion}`);
    if (row.motivoAnulacion) lineas.push(`Motivo: ${row.motivoAnulacion}`);
    if (lineas.length) return lineas.join('\n');
    return row.tipo === 'LIQUIDACION'
      ? 'La liquidación de compra no guarda la fecha, el usuario ni el motivo de la anulación.'
      : 'No hay fecha, usuario ni motivo de anulación registrados.';
  }

  private formatearFechaHora(fecha: Date | null): string {
    if (!fecha) return '';
    const dos = (n: number) => String(n).padStart(2, '0');
    return `${dos(fecha.getDate())}/${dos(fecha.getMonth() + 1)}/${fecha.getFullYear()} ${dos(fecha.getHours())}:${dos(fecha.getMinutes())}`;
  }

  /**
   * Solo la ETIQUETA cambia para LIQUIDACION: a diferencia de los otros cuatro, su contabilidad
   * vive dentro del método que también crea el documento CXP entero (cabecera, detalles, formas
   * de pago, path del XML, codSustento) — no hay un paso de "solo el asiento" que aislar. El
   * tratamiento de la respuesta es el mismo para los cinco (§ contabilizar() más abajo): la
   * diferencia es de rótulo, no de lógica.
   */
  etiquetaContabilizar(row: DocumentoElectronico): string {
    return row.tipo === 'LIQUIDACION' ? 'Generar documento CXP' : 'Contabilizar';
  }

  private mensajeConfirmacionContabilizar(row: DocumentoElectronico): string {
    return row.tipo === 'LIQUIDACION'
      ? 'Se generará el documento de cuentas por pagar (cabecera, detalles y formas de pago) y su asiento contable. ¿Continuar?'
      : 'Se generará el asiento contable y la aplicación de pago si corresponde. ¿Continuar?';
  }

  contabilizar(row: DocumentoElectronico): void {
    if (!this.puedeContabilizar(row) || this.idContabilizando() !== null) return;
    if (!window.confirm(this.mensajeConfirmacionContabilizar(row))) return;

    const req$: Observable<ContabilizarDocumentoResponse | null> = (() => {
      switch (row.tipo) {
        case 'FACTURA':      return this.facturaService.contabilizar(row.id);
        case 'NOTA_CREDITO': return this.ncService.contabilizar(row.id);
        case 'NOTA_DEBITO':  return this.ndService.contabilizar(row.id);
        case 'RETENCION':    return this.retService.contabilizar(row.id);
        case 'LIQUIDACION':  return this.liquidacionService.contabilizar(row.id);
        default: return of(null);
      }
    })();

    this.idContabilizando.set(row.id);
    req$.subscribe({
      next: (resp) => {
        this.idContabilizando.set(null);
        if (!resp) { this.mostrarError('Tipo de documento sin contabilización configurada'); return; }
        // El mensaje del backend se muestra TAL CUAL. Si vienen erroresContables, uno por línea
        // (mismo tratamiento que retencionesv2.component.ts le da a VALIDACION_CONTABLE) — el
        // texto ya viene redactado para el usuario, no hay que resumirlo.
        if (resp.exito) {
          this.mostrarExito(resp.mensaje);
        } else if (Array.isArray(resp.erroresContables) && resp.erroresContables.length) {
          const lista = resp.erroresContables.map((e: string) => `• ${e}`).join('\n');
          this.mostrarAdvertencia(`${resp.mensaje}\n${lista}`);
        } else {
          this.mostrarAdvertencia(resp.mensaje || 'No se pudo completar la contabilización.');
        }
        this.buscar();
      },
      error: (err: unknown) => {
        this.idContabilizando.set(null);
        this.mostrarError(mensajeDeError(err, 'No se pudo contabilizar el documento'));
      },
    });
  }

  consultarSri(row: DocumentoElectronico): void {
    const clave = row.autorizacion;
    if (!clave) { this.mostrarInfo('Este documento no tiene clave de acceso disponible'); return; }

    // Obtener ambiente del facturador guardado en sesión; fallback 1 (pruebas)
    let ambiente = row.ambiente || 1;
    try {
      const fStr = sessionStorage.getItem('facturador') || localStorage.getItem('facturador');
      if (fStr) { const f = JSON.parse(fStr); if (f?.ambiente) ambiente = Number(f.ambiente); }
    } catch { /* ignore */ }

    this.permisosService.ejecutarSiPermitido(
      Permisos.CXC_CONSULTA_AL_SRI,
      () => {
        this.dialog.open(ConsultaSriDialogComponent, {
          width: '620px',
          disableClose: false,
          data: { clave, ambiente, tipoLabel: row.tipoLabel },
        });
      },
      (mensaje) => this.mostrarError(mensaje.toUpperCase()),
    );
  }

  copiarClave(row: DocumentoElectronico): void {
    const valor = row.autorizacion;
    if (!valor) { this.mostrarInfo('No existe autorización/clave disponible'); return; }
    this.portapapeles.copiar(valor).then((copiado) => {
      if (copiado) {
        this.mostrarExito('Clave copiada al portapapeles');
      } else {
        this.mostrarInfo('No se pudo copiar automáticamente. Seleccione la clave y use Ctrl+C.');
      }
    });
  }

  puedeAutorizar(row: DocumentoElectronico): boolean {
    const codigo = String(Number(row.estadoEmision));
    const estadoMapeado = this.estados().find((e) => e.value === codigo);
    if (!estadoMapeado?.label) return false;
    return /^pendiente\b/i.test(estadoMapeado.label.trim());
  }

  puedeEmitida(row: DocumentoElectronico): boolean {
    const codigo = String(Number(row.estadoEmision));
    const estadoMapeado = this.estados().find((e) => e.value === codigo);
    if (!estadoMapeado?.label) return false;
    return /^emitida\b/i.test(estadoMapeado.label.trim());
  }

  puedeAnular(row: DocumentoElectronico): boolean {
    const codigo = String(Number(row.estadoEmision));
    const estadoMapeado = this.estados().find((e) => e.value === codigo);
    if (!estadoMapeado?.label) return true;
    return !/^anulada\b/i.test(estadoMapeado.label.trim());
  }

  private obtenerCorreoRow(row: DocumentoElectronico): string {
    // La info del titular no está en DocumentoElectronico normalizado; devuelve vacío como fallback
    return '';
  }

  private esCorreoValido(correo: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo);
  }

  exportarCSV(): void {
    if (!this.registros.length) { this.mostrarInfo('No hay datos para exportar'); return; }

    const headers = ['Tipo', 'Número', 'CI/RUC', 'Nombre', 'Fecha', 'Autorización', 'Subtotal', 'Sub.Cero', 'Sub.5%', 'IVA', 'Total', 'Estado', 'Fecha anulación', 'Usuario anulación', 'Motivo anulación'];
    const keys = ['tipoLabel', 'numero', 'clienteIdentificacion', 'clienteNombre', 'fecha', 'autorizacion', 'subtotal', 'subcero', 'subtotal5', 'vIVA', 'total', 'estado', 'fechaAnulacion', 'usuarioAnulacion', 'motivoAnulacion'];
    // El estado va en texto: el código numérico el exportador lo escribía como «3.00».
    const filas = this.registros.map((r) => ({
      ...r,
      estado: r.anulada ? 'ANULADA' : this.estadoLabel(r.estadoEmision),
      fechaAnulacion: this.formatearFechaHora(r.fechaAnulacion),
    }));

    const fecha = new Date().toISOString().slice(0, 10);
    this.exportService.exportToCSV(filas, `documentos_electronicos_${fecha}`, headers, keys);
  }

  puedeImprimir(row: DocumentoElectronico): boolean {
    return Number(row.estadoEmision) === 2;   // Emitida
  }

  estadoLabel(estadoEmision: number | string | null): string {
    const codigo = String(Number(estadoEmision));
    const encontrado = this.estados().find((e) => e.value === codigo);
    return encontrado?.label || `Estado ${codigo || 'desconocido'}`;
  }

  // ─── Normalización ────────────────────────────────────────────────────────

  private normalizarFactura(f: any): DocumentoElectronico {
    return {
      id:                    f.id,
      tipo:                  'FACTURA',
      tipoLabel:             'Factura',
      numero:                f.numero || '',
      clienteIdentificacion: f.titular?.identificacion || '',
      clienteNombre:         f.titular?.razonSocial || f.titular?.nombre || '',
      fecha:                 f.fecha,
      autorizacion:          f.autorizacion || f.clave || '',
      subtotal:              this.toNum(f.subtotal),
      subcero:               this.toNum(f.subcero),
      subtotal5:             this.toNum(f.subtotal5),
      vIVA:                  this.toNum(f.vIVA),
      total:                 this.toNum(f.total),
      estadoEmision:         f.estadoEmision,
      ambiente:              Number(f.ambiente || 1),
      estadoElectronico:     this.toEstadoElectronico(f.estado),
      ...this.datosAnulacion(f),
    };
  }

  private normalizarNotaCredito(n: any): DocumentoElectronico {
    return {
      id:                    n.id,
      tipo:                  'NOTA_CREDITO',
      tipoLabel:             'Nota de Crédito',
      numero:                n.numero || '',
      clienteIdentificacion: n.titular?.identificacion || '',
      clienteNombre:         n.titular?.razonSocial || n.titular?.nombre || '',
      fecha:                 n.fecha,
      autorizacion:          n.autorizacion || n.clave || '',
      subtotal:              this.toNum(n.subtotal),
      subcero:               this.toNum(n.subcero),
      subtotal5:             null,
      vIVA:                  this.toNum(n.vIVA),
      total:                 this.toNum(n.total),
      estadoEmision:         n.estadoEmision,
      ambiente:              Number(n.ambiente || 1),
      estadoElectronico:     this.toEstadoElectronico(n.estado),
      ...this.datosAnulacion(n),
    };
  }

  private normalizarNotaDebito(n: any): DocumentoElectronico {
    return {
      id:                    n.id,
      tipo:                  'NOTA_DEBITO',
      tipoLabel:             'Nota de Débito',
      numero:                n.numero || '',
      clienteIdentificacion: n.titular?.identificacion || '',
      clienteNombre:         n.titular?.razonSocial || n.titular?.nombre || '',
      fecha:                 n.fecha,
      autorizacion:          n.autorizacion || n.clave || '',
      subtotal:              this.toNum(n.subtotal),
      subcero:               this.toNum(n.subcero),
      subtotal5:             null,
      vIVA:                  this.toNum(n.vIVA),
      total:                 this.toNum(n.total),
      estadoEmision:         n.estadoEmision,
      ambiente:              Number(n.ambiente || 1),
      estadoElectronico:     this.toEstadoElectronico(n.estado),
      ...this.datosAnulacion(n),
    };
  }

  private normalizarRetencion(r: any): DocumentoElectronico {
    return {
      id:                    r.id,
      tipo:                  'RETENCION',
      tipoLabel:             'Retención',
      numero:                r.numero || '',
      clienteIdentificacion: r.titular?.identificacion || r.proveedor?.identificacion || '',
      clienteNombre:         r.titular?.razonSocial || r.titular?.nombre || r.proveedor?.razonSocial || r.proveedor?.nombre || '',
      fecha:                 r.fecha,
      autorizacion:          r.autorizacion || r.clave || '',
      subtotal:              0,
      subcero:               0,
      subtotal5:             0,
      vIVA:                  0,
      total:                 this.toNum(r.total || r.totalRetenido),
      estadoEmision:         r.estadoEmision,
      ambiente:              Number(r.ambiente || 1),
      estadoElectronico:     this.toEstadoElectronico(r.estado),
      ...this.datosAnulacion(r),
    };
  }

  private normalizarRetencionV1(r: any): DocumentoElectronico {
    return { ...this.normalizarRetencion(r), tipo: 'RETENCION_V1', tipoLabel: 'Retención v1' };
  }

  private datosAnulacion(doc: any): Pick<DocumentoElectronico, 'anulada' | 'fechaAnulacion' | 'usuarioAnulacion' | 'motivoAnulacion'> {
    return {
      anulada:          Number(doc.estadoEmision) === ESTADO_EMISION_ANULADA,
      fechaAnulacion:   this.asDate(doc.fechaAnulacion),
      usuarioAnulacion: doc.usuarioAnulacion || '',
      motivoAnulacion:  doc.motivoAnulacion || '',
    };
  }

  private normalizarLiquidacion(l: any): DocumentoElectronico {
    return {
      id:                    l.id,
      tipo:                  'LIQUIDACION',
      tipoLabel:             'Liquidación de compra',
      numero:                l.numero || '',
      clienteIdentificacion: l.titular?.identificacion || '',
      clienteNombre:         l.titular?.razonSocial || l.titular?.nombre || '',
      fecha:                 l.fecha,
      autorizacion:          l.autorizacion || l.clave || '',
      subtotal:              this.toNum(l.subtotal),
      subcero:               this.toNum(l.subcero),
      subtotal5:             null,
      vIVA:                  this.toNum(l.vIVA),
      total:                 this.toNum(l.total),
      estadoEmision:         l.estadoEmision,
      ambiente:              Number(l.ambiente || 1),
      estadoElectronico:     this.toEstadoElectronico(l.estado),
      ...this.datosAnulacion(l),
    };
  }

  // ─── Utilidades ──────────────────────────────────────────────────────────

  /** Convierte el formato LocalDateTime del backend ("2026,7,22,18,38,...") a Date. */
  parseFechaArray(value: Date | string | null | undefined): Date | null {
    return this.asDate(value);
  }

  private asDate(value: Date | string | null | undefined): Date | null {
    if (!value) return null;
    if (value instanceof Date) return value;
    const str = String(value).trim();
    if (str.includes(',')) {
      const parts = str.split(',').map(Number);
      const [year, month, day, hour = 0, min = 0, sec = 0] = parts;
      if (year && month && day) return new Date(year, month - 1, day, hour, min, sec);
    }
    const parsed = new Date(str);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  private toNum(value: unknown): number {
    const n = Number(value ?? 0);
    return Number.isFinite(n) ? n : 0;
  }

  private toEstadoElectronico(value: unknown): number | undefined {
    return value !== undefined && value !== null ? Number(value) : undefined;
  }

  private mostrarExito(msg: string): void { this.snackBar.open(msg, 'Cerrar', { duration: 3000, panelClass: ['snackbar-success'] }); }
  private mostrarInfo(msg: string): void  { this.snackBar.open(msg, 'Cerrar', { duration: 3000 }); }
  private mostrarError(msg: string): void { this.snackBar.open(msg, 'Cerrar', { duration: 4500, panelClass: ['snackbar-error'] }); }
  // La clase amber real está definida globalmente como `.snackbar-warn` (src/styles/styles.scss),
  // no `.snackbar-warning` — con ese nombre el snackbar quedaba sin color (bug preexistente,
  // corregido acá y en retencionesv2.component.ts porque los dos necesitan el ámbar de verdad).
  private mostrarAdvertencia(msg: string): void { this.snackBar.open(msg, 'Cerrar', { duration: 7000, panelClass: ['snackbar-warn'] }); }
}
