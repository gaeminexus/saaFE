import { CommonModule, DatePipe } from '@angular/common';
import { Component, ElementRef, HostListener, OnInit, ViewChild, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { MatTableDataSource } from '@angular/material/table';
import { ActivatedRoute, Router } from '@angular/router';
import { MaterialFormModule } from '../../../../../shared/modules/material-form.module';
import { idUsuarioSesion, MENSAJE_SIN_USUARIO_SESION } from '../../../../../shared/utils/usuario-sesion.util';
import { Periodo } from '../../../../cnt/model/periodo';
import { PeriodoService } from '../../../../cnt/service/periodo.service';
import { DatosBusqueda } from '../../../../../shared/model/datos-busqueda/datos-busqueda';
import { TipoComandosBusqueda } from '../../../../../shared/model/datos-busqueda/tipo-comandos-busqueda';
import { TipoDatosBusqueda as TipoDatos } from '../../../../../shared/model/datos-busqueda/tipo-datos-busqueda';
import { CargaArchivoTxt } from '../../../model/carga-archivo-txt';
import { DetalleCargaTxt } from '../../../model/detalle-carga-txt';
import { AccionNovedad, DocumentoCxp } from '../../../model/documento-cxp';
import { CargaArchivoTxtService } from '../../../service/carga-archivo-txt.service';
import { CentroCostoDialogComponent, CentroCostoDialogResult } from '../../../../../shared/components/centro-costo-dialog/centro-costo-dialog.component';
import { mensajeErrorGuardadoFicha } from '../../../../../shared/utils/mensaje-error-ficha.util';
import { CargaDocumentosService, GrupoProducto, ProductoNuevo } from '../../../service/carga-documentos.service';
import { DocumentoCxpService } from '../../../service/documento-cxp.service';
import { mensajeDeError } from '../../../../../shared/utils/mensaje-error.util';
import { NoAceptarDocumentosDialogComponent } from '../dialogs/no-aceptar-documentos-dialog/no-aceptar-documentos-dialog.component';
import { DetalleCargaTxtService } from '../../../service/detalle-carga-txt.service';

@Component({
  selector: 'app-bandeja-electronica',
  standalone: true,
  imports: [CommonModule, FormsModule, MaterialFormModule, DatePipe],
  templateUrl: './bandeja-electronica.component.html',
  styleUrl: './bandeja-electronica.component.scss',
})
export class BandejaElectronicaComponent implements OnInit {
  @ViewChild('inputXml') inputXml!: ElementRef<HTMLInputElement>;

  private snackBar = inject(MatSnackBar);
  private dialog = inject(MatDialog);
  private cargaService = inject(CargaArchivoTxtService);
  private detalleService = inject(DetalleCargaTxtService);
  private processService = inject(CargaDocumentosService);
  private documentoService = inject(DocumentoCxpService);
  private periodoService = inject(PeriodoService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  // Periodos contables
  periodos = signal<Periodo[]>([]);
  periodoSeleccionado = signal<number | null>(null);

  // Señales de estado
  cargando = signal(false);
  procesando = signal(false);

  // Historial de cargas
  cargas: CargaArchivoTxt[] = [];
  dsCargas = new MatTableDataSource<CargaArchivoTxt>([]);
  columnasHistorial = ['id', 'nombreArchivo', 'fechaCarga', 'totalRegistros', 'registrosNuevos', 'registrosDuplicados', 'registrosNovedad', 'noAceptados', 'estado'];

  // Detalle de una carga seleccionada (líneas DCTX con documento DCXP embebido)
  cargaSeleccionada: CargaArchivoTxt | null = null;
  detalles: DetalleCargaTxt[] = [];
  dsDetalles = new MatTableDataSource<DetalleCargaTxt>([]);
  columnasDetalle = ['seleccion', 'id', 'resultado', 'tipoComprobante', 'rucEmisor', 'razonSocialEmisor', 'serieComprobante', 'fechaEmision', 'valorSinImpuestosCarga', 'ivaCarga', 'importeTotalCarga', 'estadoDocumento', 'novedad', 'acciones'];

  // Lote #21: «No aceptada». Se puede marcar desde 1 LEIDO, 2 XML_CARGADO, 4 ERROR, 5 NOVEDAD y 6 REVERTIDO; nunca desde 3, 7 ni 8.
  static readonly ESTADO_NO_ACEPTADO = 8;
  private static readonly ESTADOS_MARCABLES = [1, 2, 4, 5, 6];
  /** Ids de documento (DCXP) tildados para marcar. */
  seleccionados = new Set<number>();
  /** Filtro por estado del documento en el detalle (null = todos). */
  filtroEstado: number | null = null;
  readonly opcionesEstado: { valor: number; texto: string }[] = [1, 2, 3, 4, 5, 6, 7, 8].map((v) => ({ valor: v, texto: this.estadoLabel(v) }));

  // Detalle activo para subir XML
  detalleParaXml: DetalleCargaTxt | null = null;
  detalleParaResolverNovedad: DetalleCargaTxt | null = null;

  // Estado de productos pendientes
  requiereProductos = signal(false);
  documentoCxpPendiente: DocumentoCxp | null = null;
  /** N-8 (b2): centro elegido al registrar; se reenvía si el registro sigue por `crearProductosYRegistrar`. */
  private centroCostoPendiente: number | null = null;
  private sustentoPendiente: string | null = null;
  productosNuevos: ProductoNuevo[] = [];
  gruposProducto: GrupoProducto[] = [];

  // IDs de sesión (se deben obtener del localStorage/session)
  private get idEmpresa(): number { return Number(localStorage.getItem('empresaCodigo') || localStorage.getItem('empresaId') || 1); }
  private get idUsuario(): number | null { return idUsuarioSesion(); }

  ngOnInit(): void {
    this.cargarPeriodos();
    this.preseleccionarDesdeQueryParams();
  }

  /**
   * Ítem 13: "Ver documentos" (carga-txt / consulta-cargas) navega para acá con `idCargaTxt` +
   * `idPeriodo` en la query string, mismo patrón que `confirmacion.component.ts` (`idLote`). No
   * existía antes un mecanismo para preseleccionar una carga desde afuera de esta pantalla — hoy
   * se elige a mano (combo de período + clic en la fila). Se agrega este método aparte, sin
   * tocar `cargarHistorial()`/`verDetalle()`, que siguen funcionando igual para quien entra sin
   * query params.
   */
  private preseleccionarDesdeQueryParams(): void {
    const params = this.route.snapshot.queryParamMap;
    const idCargaTxtStr = params.get('idCargaTxt');
    const idPeriodoStr = params.get('idPeriodo');
    if (!idCargaTxtStr || !idPeriodoStr) return;

    const idPeriodo = Number(idPeriodoStr);
    const idCargaTxt = Number(idCargaTxtStr);
    this.periodoSeleccionado.set(idPeriodo);
    this.cargando.set(true);

    const criterios: DatosBusqueda[] = [];
    const dbEmpresa = new DatosBusqueda();
    dbEmpresa.asignaValorConCampoPadre(TipoDatos.LONG, 'empresa', 'codigo', String(this.idEmpresa), TipoComandosBusqueda.IGUAL);
    criterios.push(dbEmpresa);
    const dbPeriodo = new DatosBusqueda();
    dbPeriodo.asignaValorConCampoPadre(TipoDatos.LONG, 'periodoContable', 'codigo', String(idPeriodo), TipoComandosBusqueda.IGUAL);
    criterios.push(dbPeriodo);

    this.cargaService.selectByCriteria(criterios).subscribe({
      next: (data) => {
        this.cargas = (data || []);
        this.dsCargas.data = this.cargas;
        this.cargando.set(false);
        const carga = this.cargas.find((c) => c.id === idCargaTxt);
        if (carga) this.verDetalle(carga);
      },
      error: () => { this.cargas = []; this.dsCargas.data = []; this.cargando.set(false); },
    });
  }

  /** Ítem 13: la carga del TXT vive en su propia pantalla — esta queda solo para trabajar los documentos. */
  irACargaTxt(): void {
    this.router.navigate(['/menucuentaxpagar/procesos/carga-txt']);
  }

  @HostListener('window:resize')
  onResize(): void {}

  // ─── PERIODOS ───────────────────────────────────────────

  cargarPeriodos(): void {
    this.periodoService.getAll().subscribe({
      next: (data) => {
        const sorted = (data || []).sort((a, b) => b.anio !== a.anio ? b.anio - a.anio : b.mes - a.mes);
        this.periodos.set(sorted);
      },
      error: () => this.mostrarError('No se pudieron cargar los périodos contables'),
    });
  }

  // ─── HISTORIAL ──────────────────────────────────────────

  cargarHistorial(): void {
    const idPeriodo = this.periodoSeleccionado();
    this.cargas = [];
    this.dsCargas.data = [];
    this.cerrarDetalle();
    if (!idPeriodo) return;
    this.cargando.set(true);
    const criterios: DatosBusqueda[] = [];
    const dbEmpresa = new DatosBusqueda();
    dbEmpresa.asignaValorConCampoPadre(TipoDatos.LONG, 'empresa', 'codigo', String(this.idEmpresa), TipoComandosBusqueda.IGUAL);
    criterios.push(dbEmpresa);
    const dbPeriodo = new DatosBusqueda();
    dbPeriodo.asignaValorConCampoPadre(TipoDatos.LONG, 'periodoContable', 'codigo', String(idPeriodo), TipoComandosBusqueda.IGUAL);
    criterios.push(dbPeriodo);
    this.cargaService.selectByCriteria(criterios).subscribe({
      next: (data) => {
        this.cargas = (data || []);
        this.dsCargas.data = this.cargas;
        this.cargando.set(false);
      },
      error: () => { this.cargas = []; this.dsCargas.data = []; this.cargando.set(false); },
    });
  }

  // ─── VER DETALLE DE UNA CARGA ───────────────────────────

  verDetalle(carga: CargaArchivoTxt): void {
    if (this.cargaSeleccionada?.id === carga.id) return; // ya seleccionado
    this.cargaSeleccionada = carga;
    this.cargando.set(true);
    this.requiereProductos.set(false);
    this.documentoCxpPendiente = null;
    // Consulta líneas DCTX filtradas por carga usando selectByCriteria
    const db = new DatosBusqueda();
    db.asignaValorConCampoPadre(TipoDatos.LONG, 'cargaTxt', 'id', String(carga.id), TipoComandosBusqueda.IGUAL);
    this.detalleService.selectByCriteria([db]).subscribe({
      next: (data) => {
        this.detalles = (data || []) as DetalleCargaTxt[];
        this.seleccionados.clear();
        this.aplicarFiltroEstado();
        this.cargando.set(false);
      },
      error: () => { this.detalles = []; this.dsDetalles.data = []; this.cargando.set(false); },
    });
  }

  cerrarDetalle(): void {
    this.cargaSeleccionada = null;
    this.detalles = [];
    this.dsDetalles.data = [];
    this.seleccionados.clear();
    this.filtroEstado = null;
    this.requiereProductos.set(false);
  }

  // ─── LOTE #21: NO ACEPTADA ──────────────────────────────

  puedeNoAceptar(d: DetalleCargaTxt): boolean {
    return BandejaElectronicaComponent.ESTADOS_MARCABLES.includes(d.documento.estadoDocumento);
  }

  esNoAceptado(d: DetalleCargaTxt): boolean {
    return d.documento.estadoDocumento === BandejaElectronicaComponent.ESTADO_NO_ACEPTADO;
  }

  /** Contadores de la carga abierta, calculados con sus documentos (sirven aunque el selectByCriteria no traiga `noAceptados`). */
  get totalRegistrados(): number { return this.detalles.filter((d) => d.documento.estadoDocumento === 3).length; }
  get totalNoAceptados(): number { return this.detalles.filter((d) => this.esNoAceptado(d)).length; }
  get totalPendientes(): number { return this.detalles.length - this.totalRegistrados - this.totalNoAceptados; }

  aplicarFiltroEstado(): void {
    const f = this.filtroEstado;
    this.dsDetalles.data = f == null ? this.detalles : this.detalles.filter((d) => d.documento.estadoDocumento === f);
    // lo oculto por el filtro no queda seleccionado a escondidas
    const visibles = new Set(this.dsDetalles.data.map((d) => d.documento.id));
    this.seleccionados.forEach((id) => { if (!visibles.has(id)) this.seleccionados.delete(id); });
  }

  get marcables(): DetalleCargaTxt[] { return this.dsDetalles.data.filter((d) => this.puedeNoAceptar(d)); }
  get todosSeleccionados(): boolean { return this.marcables.length > 0 && this.marcables.every((d) => this.seleccionados.has(d.documento.id)); }
  get algunoSeleccionado(): boolean { return this.seleccionados.size > 0 && !this.todosSeleccionados; }

  alternarSeleccion(d: DetalleCargaTxt, marcado: boolean): void {
    if (marcado && this.puedeNoAceptar(d)) this.seleccionados.add(d.documento.id);
    else this.seleccionados.delete(d.documento.id);
  }

  alternarTodos(marcado: boolean): void {
    this.seleccionados.clear();
    if (marcado) this.marcables.forEach((d) => this.seleccionados.add(d.documento.id));
  }

  noAceptarSeleccionados(): void {
    const docs = this.detalles.filter((d) => this.seleccionados.has(d.documento.id) && this.puedeNoAceptar(d));
    if (!docs.length) { this.mostrarError("Seleccione al menos un documento que se pueda marcar como no aceptado"); return; }
    this.dialog.open(NoAceptarDocumentosDialogComponent, {
      width: "600px",
      maxWidth: "95vw",
      data: { documentos: docs.map((d) => `${d.documento.serieComprobante} — ${this.decodeHtml(d.documento.razonSocialEmisor)}`) },
    }).afterClosed().subscribe((motivo: string | undefined) => {
      if (!motivo) return;
      this.procesando.set(true);
      this.documentoService.noAceptar(docs.map((d) => d.documento.id), motivo).subscribe({
        next: (resp) => {
          this.procesando.set(false);
          const marcados = resp?.marcados?.length ?? 0;
          const omitidos = resp?.omitidos ?? [];
          if (omitidos.length) {
            const serie = (id: number) => this.detalles.find((x) => x.documento.id === id)?.documento.serieComprobante ?? `#${id}`;
            const texto = omitidos.map((o) => `${serie(o.idDocumentoCxp)}: ${o.motivo}`).join(" · ");
            this.snackBar.open(`Marcados: ${marcados}. No se pudieron marcar ${omitidos.length}: ${texto}`, "Cerrar", { duration: 12000, panelClass: ["snack-error"] });
          } else {
            this.mostrarExito(resp?.mensaje || `Marcados como no aceptados: ${marcados}`);
          }
          this.recargarDetalle();
        },
        error: (err) => { this.procesando.set(false); this.mostrarError(mensajeDeError(err, "Error al marcar como no aceptada")); },
      });
    });
  }

  revertirNoAceptado(d: DetalleCargaTxt): void {
    if (!this.esNoAceptado(d)) return;
    if (!confirm(`¿Revertir el «no aceptado» del documento ${d.documento.serieComprobante}? Volverá a su estado anterior.`)) return;
    this.procesando.set(true);
    this.documentoService.revertirNoAceptado(d.documento.id).subscribe({
      next: (resp) => {
        this.procesando.set(false);
        this.mostrarExito(resp?.mensaje || `Documento vuelto a ${this.estadoLabel(resp?.estadoDocumento ?? 0)}`);
        this.recargarDetalle();
      },
      error: (err) => { this.procesando.set(false); this.mostrarError(mensajeDeError(err, "Error al revertir el no aceptado")); },
    });
  }

  // ─── FASE 2: SUBIR XML ──────────────────────────────────

  abrirSelectorXml(detalle: DetalleCargaTxt): void {
    this.detalleParaXml = detalle;
    this.detalleParaResolverNovedad = null;
    this.inputXml.nativeElement.value = '';
    this.inputXml.nativeElement.click();
  }

  // ─── MARCAR / DESMARCAR REEMBOLSO ───────────────────────
  // NOTA: en esta pantalla SOLO se marca/desmarca. La subida de XML y la
  // captura de sustentos viven en Gestión de Documentos (decisión del usuario).

  toggleReembolso(detalle: DetalleCargaTxt): void {
    const idUsuario = this.idUsuario;
    if (idUsuario == null) { this.mostrarError(MENSAJE_SIN_USUARIO_SESION); return; }
    const doc = detalle.documento;
    if (doc.estadoDocumento === 3) { this.mostrarError('No se puede marcar reembolso en un documento ya registrado'); return; }
    const esMarcado = doc.esReembolso === 1;
    const accion = esMarcado ? 'desmarcar' : 'marcar como';
    if (!confirm(`¿Desea ${accion} reembolso de gastos el documento ${doc.serieComprobante}?`)) return;
    this.procesando.set(true);
    this.processService.marcarReembolso(doc.id, !esMarcado, idUsuario).subscribe({
      next: () => { this.procesando.set(false); this.mostrarExito(esMarcado ? 'Reembolso desmarcado' : 'Documento marcado como reembolso'); this.recargarDetalle(); },
      error: (err) => { this.procesando.set(false); this.mostrarError(this.extraerMensajeError(err)); },
    });
  }

  private subirXml(file: File, detalle: DetalleCargaTxt): void {
    const idUsuario = this.idUsuario;
    if (idUsuario == null) { this.mostrarError(MENSAJE_SIN_USUARIO_SESION); return; }
    const idDocumentoCxp = detalle.documento.id;
    this.procesando.set(true);
    const reader = new FileReader();
    reader.onload = (e) => {
      const contenidoXml = (e.target?.result as string) || '';
      this.processService.cargarXml(idDocumentoCxp, { contenidoXml, idUsuario: idUsuario }).subscribe({
        next: () => {
          this.procesando.set(false);
          this.mostrarExito('XML subido correctamente');
          this.recargarDetalle();
        },
        error: (err) => { this.procesando.set(false); this.mostrarError('Error al subir el XML: ' + this.extraerMensajeError(err)); },
      });
    };
    reader.readAsText(file, 'UTF-8');
  }

  // ─── FASE 3: REGISTRAR EN BD ────────────────────────────

  registrarEnBD(detalle: DetalleCargaTxt): void {
    const idUsuario = this.idUsuario;
    if (idUsuario == null) { this.mostrarError(MENSAJE_SIN_USUARIO_SESION); return; }
    // N-8 (b2): el confirm() pasa a un diálogo que pide SOLO el centro de costo (sin intermediario ni observación),
    // con el mismo texto de confirmación que tenía.
    this.dialog.open(CentroCostoDialogComponent, {
      width: '480px',
      maxWidth: '95vw',
      data: {
        titulo: 'Registrar en BD',
        aviso: `¿Registrar en BD el documento ${detalle.documento.serieComprobante}?`,
        textoConfirmar: 'Registrar',
        conSustento: true,
      },
    }).afterClosed().subscribe((res: CentroCostoDialogResult | null) => {
      if (res) this.registrarBDConCentro(detalle, idUsuario, res.idCentroCosto, res.codigoSustento ?? null);
    });
  }

  private registrarBDConCentro(detalle: DetalleCargaTxt, idUsuario: number, idCentroCosto: number | null, codigoSustento: string | null = null): void {
    this.procesando.set(true);
    const idDocumentoCxp = detalle.documento.id;
    this.processService.registrarBD(idDocumentoCxp, {
      idEmpresa: this.idEmpresa,
      idUsuario: idUsuario,
      ...(idCentroCosto != null ? { idCentroCosto } : {}),
      ...(codigoSustento ? { codigoSustento } : {}),
    }).subscribe({
      next: (resp) => {
        this.procesando.set(false);
        if (resp?.requiereProductos) {
          this.documentoCxpPendiente = detalle.documento;
          this.centroCostoPendiente = idCentroCosto;
          this.sustentoPendiente = codigoSustento;
          this.productosNuevos = (resp.productosNuevos || []).map((p: ProductoNuevo) => ({ ...p, idGrupo: undefined }));
          this.requiereProductos.set(true);
          this.processService.getGruposProducto().subscribe({
            next: (grupos) => { this.gruposProducto = grupos || []; },
            error: () => { this.gruposProducto = []; },
          });
        } else if (resp?.error === 'TITULAR_NO_ENCONTRADO') {
          this.mostrarError(`Proveedor no encontrado — RUC: ${resp.rucEmisor}. Créelo en TSR primero.`);
        } else {
          this.mostrarExito(`Registrado: ${resp?.mensaje || 'OK'}`);
          this.recargarDetalle();
        }
      },
      error: (err) => { this.procesando.set(false); this.mostrarError(mensajeErrorGuardadoFicha(err, 'Error al registrar')); },
    });
  }

  // ─── FASE 3b: CREAR PRODUCTOS Y REGISTRAR ─────────────────────

  confirmarProductosYRegistrar(): void {
    const idUsuario = this.idUsuario;
    if (idUsuario == null) { this.mostrarError(MENSAJE_SIN_USUARIO_SESION); return; }
    if (!this.documentoCxpPendiente) return;
    const sinGrupo = this.productosNuevos.filter(p => !p.idGrupo);
    if (sinGrupo.length > 0) { this.mostrarError('Debe asignar un grupo a todos los productos.'); return; }
    this.procesando.set(true);
    this.processService.crearProductosYRegistrar(this.documentoCxpPendiente.id, {
      idEmpresa: this.idEmpresa,
      idUsuario: idUsuario,
      productosConGrupo: this.productosNuevos,
      ...(this.centroCostoPendiente != null ? { idCentroCosto: this.centroCostoPendiente } : {}),
      ...(this.sustentoPendiente ? { codigoSustento: this.sustentoPendiente } : {}),
    }).subscribe({
      next: (resp) => {
        this.procesando.set(false);
        this.requiereProductos.set(false);
        this.documentoCxpPendiente = null;
        this.centroCostoPendiente = null;
        this.sustentoPendiente = null;
        this.mostrarExito(`Registrado: ${resp?.mensaje || 'OK'}`);
        this.recargarDetalle();
      },
      error: (err) => { this.procesando.set(false); this.mostrarError('Error al registrar: ' + this.extraerMensajeError(err)); },
    });
  }

  cancelarProductos(): void {
    this.requiereProductos.set(false);
    this.documentoCxpPendiente = null;
    this.productosNuevos = [];
  }

  // ─── HELPER: recargar detalle activo ───────────────────

  private recargarDetalle(): void {
    if (this.cargaSeleccionada) {
      const carga = this.cargaSeleccionada;
      this.cargaSeleccionada = null; // forzar recarga
      this.verDetalle(carga);
    }
  }

  // ─── FASE 4: RESOLVER NOVEDAD ───────────────────────────

  resolverNovedad(detalle: DetalleCargaTxt, accion: 'MANTENER' | 'REEMPLAZAR', xmlFile?: File): void {
    const idUsuario = this.idUsuario;
    if (idUsuario == null) { this.mostrarError(MENSAJE_SIN_USUARIO_SESION); return; }
    const idDocumentoCxp = detalle.documento.id;
    if (accion === 'MANTENER') {
      if (!confirm(`¿Mantener el documento ${detalle.documento.serieComprobante} sin cambios?`)) return;
      this.procesando.set(true);
      this.processService.resolverNovedad(idDocumentoCxp, { accion: AccionNovedad.MANTENER, idUsuario: idUsuario }).subscribe({
        next: () => { this.procesando.set(false); this.mostrarExito('Documento mantenido sin cambios'); this.recargarDetalle(); },
        error: (err) => { this.procesando.set(false); this.mostrarError(this.extraerMensajeError(err) || 'Error al resolver'); },
      });
    } else if (xmlFile) {
      this.procesando.set(true);
      const reader = new FileReader();
      reader.onload = (e) => {
        const contenidoXml = (e.target?.result as string) || '';
        this.processService.resolverNovedad(idDocumentoCxp, { accion: AccionNovedad.REEMPLAZAR, contenidoXml, idUsuario: idUsuario }).subscribe({
          next: (resp) => { this.procesando.set(false); this.mostrarExito(resp?.mensaje || 'Reemplazado correctamente'); this.recargarDetalle(); },
          error: (err) => { this.procesando.set(false); this.mostrarError(this.extraerMensajeError(err)); },
        });
      };
      reader.readAsText(xmlFile, 'UTF-8');
    }
  }

  abrirResolverReemplazar(detalle: DetalleCargaTxt): void {
    this.detalleParaResolverNovedad = detalle;
    this.detalleParaXml = null;
    this.inputXml.nativeElement.value = '';
    this.inputXml.nativeElement.click();
  }

  // Dispatcher del input de archivo XML (compartido para subir XML y resolver novedad)
  onXmlFileChange(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (this.detalleParaResolverNovedad) {
      this.resolverNovedad(this.detalleParaResolverNovedad, 'REEMPLAZAR', file);
      this.detalleParaResolverNovedad = null;
    } else if (this.detalleParaXml) {
      this.subirXml(file, this.detalleParaXml);
      this.detalleParaXml = null;
    }
  }

  // ─── FASE 5: REVERTIR ───────────────────────────────────

  revertir(detalle: DetalleCargaTxt): void {
    const idUsuario = this.idUsuario;
    if (idUsuario == null) { this.mostrarError(MENSAJE_SIN_USUARIO_SESION); return; }
    if (!confirm(`¿Revertir el documento ${detalle.documento.serieComprobante}? Se eliminarán los registros creados en BD.`)) return;
    this.procesando.set(true);
    this.processService.revertir(detalle.documento.id, idUsuario).subscribe({
      next: () => { this.procesando.set(false); this.mostrarExito('Documento revertido'); this.recargarDetalle(); },
      error: (err) => { this.procesando.set(false); this.mostrarError('Error al revertir: ' + this.extraerMensajeError(err)); },
    });
  }

  // ─── HELPERS ────────────────────────────────────────────

  estadoLabel(estado: number): string {
    const labels: Record<number, string> = { 1: 'LEÍDO', 2: 'XML CARGADO', 3: 'REGISTRADO', 4: 'ERROR', 5: 'NOVEDAD', 6: 'REVERTIDO', 7: 'ANULADO', 8: 'NO ACEPTADA' };
    return labels[estado] || String(estado);
  }

  estadoColor(estado: number): string {
    const colors: Record<number, string> = { 1: 'badge-leido', 2: 'badge-xml', 3: 'badge-registrado', 4: 'badge-error', 5: 'badge-novedad', 6: 'badge-revertido', 7: 'badge-revertido', 8: 'badge-no-aceptado' };
    return colors[estado] || '';
  }

  resultadoLabel(resultado: string): string {
    const map: Record<string, string> = {
      'NUEVO':                    'NUEVO',
      'DUPLICADO':                'DUPLICADO',
      'NOVEDAD':                  'NOVEDAD',
      'IGNORADO':                 'IGNORADO',
      'DESAPARECIDO':             'DESAPARECIDO',
      'REGISTRADO_CON_DIFERENCIAS': 'REG. DIFERENCIAS',
      'REGISTRADO_DESAPARECIDO':  'REG. NO APARECE',
    };
    return map[resultado] || resultado;
  }

  resultadoColor(resultado: string): string {
    const map: Record<string, string> = {
      'NUEVO':                    'badge-registrado',
      'DUPLICADO':                'badge-leido',
      'NOVEDAD':                  'badge-novedad',
      'IGNORADO':                 'badge-revertido',
      'DESAPARECIDO':             'badge-error',
      'REGISTRADO_CON_DIFERENCIAS': 'badge-xml',
      'REGISTRADO_DESAPARECIDO':  'badge-reg-desaparecido',
    };
    return map[resultado] || '';
  }

  estadoCargaLabel(estado: number): string {
    return estado === 1 ? 'PROCESADO' : estado === 2 ? 'ERROR PARCIAL' : String(estado);
  }

  /**
   * Convierte cualquier formato de fecha del backend a Date:
   * - Array [año,mes,dia,h,m,s,ns] que Java serializa como LocalDateTime/LocalDate
   * - String ISO "2026-07-19T09:53:50"
   * - String fecha "2026-07-19"
   * - null/undefined → null
   */
  toDate(value: any): Date | null {
    if (!value) return null;
    if (Array.isArray(value)) {
      // [year, month(1-based), day, hour?, min?, sec?]
      const [y, mo, d, h = 0, m = 0, s = 0] = value as number[];
      return new Date(y, mo - 1, d, h, m, s);
    }
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }

  /** Decodifica entidades HTML (ej: &#xf3; → ó) que vienen del SRI en tipoComprobante */
  decodeHtml(str: string | null | undefined): string {
    if (!str) return '';
    const txt = document.createElement('textarea');
    txt.innerHTML = str;
    return txt.value;
  }

  private mostrarExito(msg: string): void {
    this.snackBar.open(msg, 'Cerrar', { duration: 4000, panelClass: ['snack-success'] });
  }

  private mostrarError(msg: string): void {
    this.snackBar.open(msg, 'Cerrar', { duration: 5000, panelClass: ['snack-error'] });
  }

  private extraerMensajeError(err: any): string {
    if (!err) return 'Error desconocido';
    if (typeof err === 'string') return err;
    return err?.error || err?.mensaje || err?.message || JSON.stringify(err);
  }
}
