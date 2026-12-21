import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, catchError, finalize, switchMap, tap, throwError } from 'rxjs';

import { MotivoDialogComponent, MotivoDialogData } from '../../../../../shared/components/motivo-dialog/motivo-dialog.component';
import { guardarArchivo, mensajeReporteFallido } from '../../../../../shared/services/descarga-reporte';
import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { JasperReportesService } from '../../../../../shared/services/jasper-reportes.service';
import { usuarioSesion } from '../../../../../shared/services/usuario-sesion';
import { mensajeDeError } from '../../../../../shared/utils/mensaje-error.util';
import { DocumentosFirmadosComponent } from '../../prestamo/documentos-firmados/documentos-firmados.component';
import { PagareFirmadoLineaComponent } from '../../prestamo/pagare-firmado/pagare-firmado-linea.component';
import { DocumentoAplicable, DocumentosAplicables } from '../../../model/documento-impreso';
import { PrestamoSustituible, TipoOperacionPrestamo } from '../../../model/prestamo-sustituible';
import { Producto } from '../../../model/producto';
import {
  CLASE_ESTADO_SOLICITUD,
  ESTADO_SOLICITUD,
  EvaluacionSolicitud,
  NOMBRE_ESTADO_SOLICITUD,
  NOMBRE_OPERACION_SOLICITUD,
  SimulacionSolicitud,
  SolicitudPrestamo,
  solicitudEditable,
} from '../../../model/solicitud/solicitud-prestamo';
import { DocumentoImpresoService } from '../../../service/documento-impreso.service';
import { PrestamoService } from '../../../service/prestamo.service';
import { ProductoService } from '../../../service/producto.service';
import { ErrorSolicitud, SolicitudPrestamoService, textoErrorSolicitud } from '../../../service/solicitud-prestamo.service';
import {
  ErrorListaDocumentos,
  MODULO_DOCUMENTOS_IMPRESOS,
  nombreArchivoImpreso,
  parametrosDeImpresion,
  reportesDelLote,
} from '../../../util/documentos-impresos';
import { OpcionParticipe, ParticipeBuscadorComponent } from '../participe-buscador/participe-buscador.component';
import { SolicitudDocumentosComponent } from '../solicitud-documentos/solicitud-documentos.component';
import { SolicitudCondicionAbiertaComponent } from '../solicitud-condicion-abierta/solicitud-condicion-abierta.component';
import { SolicitudSesionesComiteComponent } from '../solicitud-sesiones-comite/solicitud-sesiones-comite.component';
import { SolicitudGaranteComponent } from '../solicitud-garante/solicitud-garante.component';
import { ingresadaPor } from '../ingresada-por';

/** Tasa única de los créditos nuevos y novaciones: el servidor rechaza con 422 cualquier otra. */
const TASA_OTORGAMIENTO = 9;

/**
 * Ingreso y edición de una solicitud de préstamo (módulo de solicitudes, `/rest/slpr`). No toca el préstamo: crédito arma la
 * solicitud (datos, garante, documentos, tabla simulada, evaluación de capacidad) y la envía a aprobación. Solo se edita en
 * INGRESADA y DEVUELTA. Si el módulo está apagado en el servidor (409 SOLICITUDES_NO_HABILITADAS) se muestra el aviso y el
 * ingreso sigue por «Préstamos > Ingreso», como hoy.
 */
@Component({
  selector: 'app-solicitud-edit',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatCardModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatTooltipModule,
    ParticipeBuscadorComponent,
    SolicitudGaranteComponent,
    SolicitudDocumentosComponent,
    SolicitudCondicionAbiertaComponent,
    SolicitudSesionesComiteComponent,
    PagareFirmadoLineaComponent,
    DocumentosFirmadosComponent,
  ],
  templateUrl: './solicitud-edit.component.html',
  styleUrl: './solicitud-edit.component.scss',
})
export class SolicitudEditComponent implements OnInit {
  readonly ingresadaPor = ingresadaPor;
  private fb = inject(FormBuilder);
  private servicio = inject(SolicitudPrestamoService);
  private productoService = inject(ProductoService);
  private prestamoService = inject(PrestamoService);
  private jasper = inject(JasperReportesService);
  private documentoImpresoService = inject(DocumentoImpresoService);
  private funcionesDatos = inject(FuncionesDatosService);
  private snackBar = inject(MatSnackBar);
  private dialog = inject(MatDialog);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  readonly TASA = TASA_OTORGAMIENTO;
  readonly nombreEstado = NOMBRE_ESTADO_SOLICITUD;
  readonly claseEstado = CLASE_ESTADO_SOLICITUD;
  readonly nombreOperacion = NOMBRE_OPERACION_SOLICITUD;

  moduloApagado = signal(false);
  cargando = signal(true);
  guardando = signal(false);
  accion = signal<'simular' | 'evaluar' | 'enviar' | 'desistir' | 'imprimir' | null>(null);
  errorGeneral = signal('');

  solicitud = signal<SolicitudPrestamo | null>(null);
  simulacion = signal<SimulacionSolicitud | null>(null);
  evaluacion = signal<EvaluacionSolicitud | null>(null);

  /** Documentos que se imprimen con esta solicitud según su monto (`GET /doim/aplicables/solicitud/{id}`); `null` mientras no llegó. */
  documentosAplicables = signal<DocumentosAplicables | null>(null);
  documentosAImprimir = computed<DocumentoAplicable[]>(() => this.documentosAplicables()?.documentos ?? []);
  /** Mensaje del BE si no se pudo pedir la lista; sin ella no hay qué imprimir (no hay lista fija de respaldo). */
  errorDocumentos = signal<string | null>(null);
  /** El monto se puede cambiar: cada vez que la solicitud se guarda o cambia de estado se vuelve a pedir qué se imprime. */
  private pedirDocumentosAlCambiarSolicitud = effect(() => {
    const id = this.solicitud()?.codigo ?? null;
    untracked(() => {
      if (id) {
        this.recargarDocumentos();
      } else {
        this.documentosAplicables.set(null);
        this.errorDocumentos.set(null);
      }
    });
  });

  productos = signal<Producto[]>([]);
  /** El nombre del producto se resuelve cuando llega la lista (aplicar() puede correr antes de que cargue). */
  private resolverProductoTexto = effect(() => {
    const l = this.productos();
    if (!l.length) return;
    untracked(() => {
      if (this.productoTexto()) return;
      const p = l.find((x) => x.codigo === this.idProductoSig());
      if (p) this.productoTexto.set(p.nombre);
    });
  });
  productoTexto = signal('');
  idEntidad = signal<number | null>(null);
  tipoOperacion = signal<TipoOperacionPrestamo>('NUEVO');
  sustituibles = signal<PrestamoSustituible[]>([]);
  cargandoSustituibles = signal(false);
  errorSustituibles = signal('');
  original = signal<PrestamoSustituible | null>(null);
  private garantiaOriginal = signal<number | null>(null);

  editable = computed(() => !this.solicitud()?.codigo || solicitudEditable(this.solicitud()?.estado));
  /**
   * El firmado exigido se puede subir con la solicitud Ingresada, En aprobación o Devuelta (el BE, en En aprobación, solo admite ese tipo de
   * adjunto: docs/crd/API-FIRMADO-CON-SOLICITUD-EN-COMITE.md). En los demás estados la tarjeta queda de solo lectura.
   */
  puedeSubirFirmado = computed(() => {
    const s = this.solicitud();
    return (
      !!s?.codigo &&
      (s.estado === ESTADO_SOLICITUD.INGRESADA || s.estado === ESTADO_SOLICITUD.EN_APROBACION || s.estado === ESTADO_SOLICITUD.DEVUELTA)
    );
  });
  esNueva = computed(() => !this.solicitud()?.codigo);
  esReestructuracion = computed(() => this.tipoOperacion() === 'REESTRUCTURACION');
  productoElegido = computed(() => this.productos().find((p) => p.codigo === this.idProductoSig()) ?? null);
  idProductoSig = signal<number | null>(null);
  /** Prendario o hipotecario: pide valor asegurado y avalúo. */
  requiereGarantiaReal = computed(() => {
    const t = (this.productoElegido()?.tipoPrestamo?.nombre ?? '').toUpperCase();
    return t.includes('PRENDARIO') || t.includes('HIPOTECARIO');
  });

  productosFiltrados = computed(() => {
    const q = this.productoTexto().trim().toLowerCase();
    const lista = this.productos().filter((p) => p.estado == null || p.estado === 1);
    if (!q || this.productoElegido()?.nombre?.toLowerCase() === q) return lista.slice(0, 40);
    return lista
      .filter(
        (p) =>
          (p.nombre ?? '').toLowerCase().includes(q) ||
          String(p.codigoPetro ?? '').toLowerCase().includes(q) ||
          String(p.codigoSBS ?? '').toLowerCase().includes(q),
      )
      .slice(0, 40);
  });

  form = this.fb.group({
    monto: [null as number | null, [Validators.required, Validators.min(0.01)]],
    plazo: [null as number | null, [Validators.required, Validators.min(1)]],
    tasa: [TASA_OTORGAMIENTO as number | null],
    tipoAmortizacion: [1],
    cuotaCero: [false],
    fechaInicio: ['', Validators.required],
    valorAsegurado: [null as number | null],
    valorGarantia: [null as number | null],
    observacion: [''],
  });

  ngOnInit(): void {
    this.productoService.getAll().subscribe({
      next: (l) => this.productos.set(l ?? []),
      error: () => this.snackBar.open('Error cargando productos', 'Cerrar', { duration: 3500 }),
    });

    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (id) {
      this.cargarSolicitud(id);
    } else {
      this.sondearModulo();
    }
  }

  /** Una solicitud nueva no llama a nada hasta guardar; esta consulta barata detecta de entrada si el módulo está apagado. */
  private sondearModulo(): void {
    this.servicio.bandeja().subscribe({
      next: () => this.cargando.set(false),
      error: (e) => {
        if (e instanceof ErrorSolicitud && e.moduloApagado) this.moduloApagado.set(true);
        this.cargando.set(false);
      },
    });
  }

  private cargarSolicitud(id: number): void {
    this.cargando.set(true);
    this.servicio.getId(id).subscribe({
      next: (s) => {
        this.aplicar(s);
        this.cargando.set(false);
        this.cargarTablaYFoto(s);
      },
      error: (e) => {
        if (e instanceof ErrorSolicitud && e.moduloApagado) this.moduloApagado.set(true);
        else this.errorGeneral.set(textoErrorSolicitud(e));
        this.cargando.set(false);
      },
    });
  }

  /** Si la solicitud ya tiene tabla simulada, se muestra. */
  private cargarTablaYFoto(s: SolicitudPrestamo): void {
    if (!s.codigo || s.valorCuota == null) return;
    this.servicio.tabla(s.codigo).subscribe({
      next: (cuotas) =>
        this.simulacion.set({
          solicitud: s,
          cuotas: cuotas ?? [],
          valorCuota: s.valorCuota,
          totalInteres: s.totalInteres,
          totalPrestamo: s.totalPrestamo,
          fechaUltimaCuota: s.fechaFin,
        }),
      error: () => undefined,
    });
  }

  /** Vuelca la solicitud del servidor en el formulario. */
  private aplicar(s: SolicitudPrestamo): void {
    this.solicitud.set(s);
    this.idEntidad.set(s.idEntidad);
    this.idProductoSig.set(s.idProducto);
    this.tipoOperacion.set(s.operacion === 3 ? 'REESTRUCTURACION' : s.operacion === 2 ? 'NOVACION' : 'NUEVO');
    this.form.patchValue(
      {
        monto: s.montoSolicitado,
        plazo: s.plazo,
        tasa: s.tasa ?? TASA_OTORGAMIENTO,
        tipoAmortizacion: s.tipoAmortizacion ?? 1,
        cuotaCero: s.cuotaCero === 1,
        fechaInicio: this.aFechaInput(s.fechaInicio),
        valorAsegurado: s.valorAsegurado,
        valorGarantia: s.valorGarantia,
        observacion: s.observacion ?? '',
      },
      { emitEvent: false },
    );
    this.sincronizarTasa();
    if (this.editable()) this.form.enable({ emitEvent: false });
    else this.form.disable({ emitEvent: false });
    this.sincronizarTasa();
    const p = this.productos().find((x) => x.codigo === s.idProducto);
    if (p) this.productoTexto.set(p.nombre);
    if (s.idPrestamoOriginal) this.cargarSustituibles(s.idPrestamoOriginal);
  }

  /** `yyyy-MM-dd` para el input de fecha, desde el arreglo o el ISO que mande el servidor. */
  private aFechaInput(valor: unknown): string {
    const d = this.funcionesDatos.convertirFechaDesdeBackend(valor as never);
    if (!d) return '';
    const dos = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
  }

  /** En nuevo y novación la tasa es 9 % fija; en reestructuración es obligatoria y se captura. */
  private sincronizarTasa(): void {
    const c = this.form.controls.tasa;
    if (this.tipoOperacion() === 'REESTRUCTURACION') {
      c.setValidators([Validators.required, Validators.min(0.0001)]);
      if (this.editable()) c.enable({ emitEvent: false });
    } else {
      c.clearValidators();
      c.setValue(TASA_OTORGAMIENTO, { emitEvent: false });
      c.disable({ emitEvent: false });
    }
    c.updateValueAndValidity({ emitEvent: false });
  }

  // ------------------------------------------------------------------ partícipe y producto

  alElegirParticipe(op: OpcionParticipe | null): void {
    this.idEntidad.set(op?.idEntidad ?? null);
    this.cargarSustituibles();
  }

  alEscribirProducto(texto: string): void {
    this.productoTexto.set(texto);
    if (this.productoElegido() && this.productoElegido()!.nombre !== texto) this.idProductoSig.set(null);
  }

  elegirProducto(p: Producto): void {
    this.idProductoSig.set(p.codigo);
    this.productoTexto.set(p.nombre);
    this.sincronizarGarantiaReal();
  }

  private sincronizarGarantiaReal(): void {
    const asegurado = this.form.controls.valorAsegurado;
    const avaluo = this.form.controls.valorGarantia;
    if (this.requiereGarantiaReal()) {
      avaluo.setValidators([Validators.required, Validators.min(0.01)]);
      if (avaluo.value == null && this.garantiaOriginal() != null) avaluo.setValue(this.garantiaOriginal());
    } else {
      avaluo.clearValidators();
      avaluo.setValue(null);
      asegurado.setValue(null);
    }
    avaluo.updateValueAndValidity({ emitEvent: false });
  }

  cambiarOperacion(tipo: TipoOperacionPrestamo): void {
    this.tipoOperacion.set(tipo);
    this.sincronizarTasa();
    this.cargarSustituibles();
  }

  etiquetaSustituible(s: PrestamoSustituible): string {
    const base = `N° ${s.idAsoprep ?? s.idPrestamo} · ${s.producto}`;
    // Sin valor (préstamo que no se pudo evaluar) no se inventa un VS.
    return s.valorSustitucion == null ? base : `${base} · VS $${Number(s.valorSustitucion).toFixed(2)}`;
  }

  private cargarSustituibles(idPreseleccion?: number): void {
    if (!idPreseleccion) this.elegirOriginal(null);
    this.sustituibles.set([]);
    this.errorSustituibles.set('');
    const tipo = this.tipoOperacion();
    const entidad = this.idEntidad();
    if (tipo === 'NUEVO' || !entidad) return;
    this.cargandoSustituibles.set(true);
    this.prestamoService
      .sustituibles(entidad, tipo, this.solicitud()?.codigo)
      .pipe(finalize(() => this.cargandoSustituibles.set(false)))
      .subscribe({
        next: (l) => {
          this.sustituibles.set(l ?? []);
          if (idPreseleccion) this.original.set((l ?? []).find((s) => s.idPrestamo === idPreseleccion) ?? null);
        },
        error: (e) => this.errorSustituibles.set(textoErrorSolicitud(e, 'No se pudieron cargar los préstamos del partícipe.')),
      });
  }

  /** Al elegir el original se propone el producto sugerido, el monto (VS en reestructuración) y el avalúo del original. */
  elegirOriginal(idPrestamo: number | null): void {
    const o = idPrestamo == null ? null : (this.sustituibles().find((s) => s.idPrestamo === idPrestamo) ?? null);
    const elegido = o && o.puede ? o : null;
    this.original.set(elegido);
    this.garantiaOriginal.set(null);
    if (!elegido) return;
    const sugerido = elegido.productoSugerido?.idProducto;
    const prod = sugerido != null ? this.productos().find((p) => p.codigo === sugerido) : undefined;
    if (prod) this.elegirProducto(prod);
    if (this.tipoOperacion() === 'REESTRUCTURACION' && !this.form.controls.monto.value) {
      if (elegido.valorSustitucion != null) this.form.controls.monto.setValue(elegido.valorSustitucion);
    }
    const id = elegido.idPrestamo;
    this.prestamoService.garantiaSustitucion(id).subscribe({
      next: (g) => {
        if (this.original()?.idPrestamo !== id) return;
        if (g?.aplica && g.valorAnterior != null) {
          this.garantiaOriginal.set(g.valorAnterior);
          this.sincronizarGarantiaReal();
        }
      },
      error: () => undefined,
    });
  }

  /** Desembolso neto de una novación = monto − VS. */
  desembolsoNeto = computed(() => {
    const vs = Number(this.original()?.valorSustitucion ?? 0);
    return +(Number(this.form.controls.monto.value ?? 0) - vs).toFixed(2);
  });

  // ------------------------------------------------------------------ guardar

  private motivoNoGuardar(): string | null {
    if (!this.idEntidad()) return 'Elija el partícipe.';
    if (!this.idProductoSig()) return 'Elija el producto.';
    if (this.tipoOperacion() !== 'NUEVO' && !this.original()) return 'Elija la operación que se cancela.';
    if (this.form.invalid) return 'Complete los campos obligatorios.';
    if (this.requiereGarantiaReal() && !this.form.controls.valorAsegurado.value) return 'Indique el valor asegurado del bien.';
    return null;
  }

  /** Para guardar se manda solo lo que el servidor toma; lo que se «pisa» (filial, motivo) se reenvía con lo ya guardado. */
  private armarSolicitud(): Partial<SolicitudPrestamo> {
    const v = this.form.getRawValue();
    const previa = this.solicitud();
    return {
      codigo: previa?.codigo ?? null,
      idEntidad: this.idEntidad()!,
      idProducto: this.idProductoSig()!,
      idFilial: previa?.idFilial ?? null,
      idMotivo: previa?.idMotivo ?? null,
      tipoAmortizacion: v.tipoAmortizacion,
      montoSolicitado: Math.round(Number(v.monto) * 100) / 100,
      plazo: Number(v.plazo),
      tasa: this.tipoOperacion() === 'REESTRUCTURACION' ? Number(v.tasa) : TASA_OTORGAMIENTO,
      cuotaCero: v.cuotaCero ? 1 : 0,
      fechaInicio: `${v.fechaInicio}T00:00:00` as unknown as string,
      valorAsegurado: this.requiereGarantiaReal() && v.valorAsegurado != null ? Number(v.valorAsegurado) : null,
      valorGarantia: this.requiereGarantiaReal() && v.valorGarantia != null ? Number(v.valorGarantia) : null,
      observacion: v.observacion?.trim() || null,
      idPrestamoOriginal: this.tipoOperacion() === 'NUEVO' ? null : (this.original()?.idPrestamo ?? previa?.idPrestamoOriginal ?? null),
    };
  }

  guardar(): void {
    const problema = this.motivoNoGuardar();
    if (problema) {
      this.form.markAllAsTouched();
      this.snackBar.open(problema, 'Cerrar', { duration: 4000 });
      return;
    }
    this.guardando.set(true);
    this.errorGeneral.set('');
    const eraNueva = this.esNueva();
    this.servicio.ingresar(this.armarSolicitud(), usuarioSesion(), 1).subscribe({
      next: (s) => {
        this.guardando.set(false);
        // Guardar cambios que se aprueban borra la tabla simulada y la foto de la evaluación.
        const cambioAprobable = !eraNueva && (s.valorCuota == null || s.fechaFoto == null);
        this.aplicar(s);
        if (cambioAprobable) {
          this.simulacion.set(null);
          this.evaluacion.set(null);
        }
        this.snackBar.open(eraNueva ? `Solicitud ${s.codigo} ingresada` : 'Solicitud guardada', 'Cerrar', { duration: 4000 });
        if (eraNueva && s.codigo) this.router.navigate(['/menucreditos/solicitud-edit', s.codigo], { replaceUrl: true });
      },
      error: (e) => {
        this.guardando.set(false);
        this.errorGeneral.set(textoErrorSolicitud(e));
      },
    });
  }

  // ------------------------------------------------------------------ acciones

  private ejecutar<T>(nombre: NonNullable<ReturnType<typeof this.accion>>, llamada: Observable<T>, ok: (r: T) => void): void {
    this.accion.set(nombre);
    this.errorGeneral.set('');
    llamada.pipe(finalize(() => this.accion.set(null))).subscribe({
      next: ok,
      error: (e) => this.errorGeneral.set(textoErrorSolicitud(e)),
    });
  }

  simular(): void {
    const id = this.solicitud()?.codigo;
    if (!id) return;
    this.ejecutar('simular', this.servicio.simular(id, usuarioSesion()), (r) => {
      this.solicitud.set(r.solicitud);
      this.simulacion.set(r);
      this.evaluacion.set(null); // simular borra la foto y las aprobaciones
      this.snackBar.open('Tabla simulada generada', 'Cerrar', { duration: 3000 });
    });
  }

  evaluar(): void {
    const id = this.solicitud()?.codigo;
    if (!id) return;
    this.ejecutar('evaluar', this.servicio.evaluar(id, usuarioSesion()), (r) => this.evaluacion.set(r));
  }

  /** Agregar o quitar el garante borra la foto: la evaluación mostrada ya no vale. */
  alCambiarGarante(): void {
    this.evaluacion.set(null);
  }

  alActualizarSolicitud(s: SolicitudPrestamo): void {
    this.solicitud.set(s);
  }

  enviar(): void {
    const id = this.solicitud()?.codigo;
    if (!id) return;
    this.ejecutar('enviar', this.servicio.enviar(id, usuarioSesion()), (s) => {
      this.aplicar(s);
      this.snackBar.open('Solicitud enviada a aprobación', 'Cerrar', { duration: 5000 });
    });
  }

  desistir(): void {
    const id = this.solicitud()?.codigo;
    if (!id) return;
    const data: MotivoDialogData = {
      titulo: 'Desistir de la solicitud',
      advertencia: 'El partícipe se retira: la solicitud queda DESISTIDA y ya no se puede editar. Indique el motivo.',
      textoConfirmar: 'Desistir',
    };
    this.dialog
      .open(MotivoDialogComponent, { width: '480px', data })
      .afterClosed()
      .subscribe((motivo?: string | null) => {
        if (!motivo) return;
        this.ejecutar('desistir', this.servicio.desistir(id, { usuario: usuarioSesion(), motivo }), (s) => {
          this.aplicar(s);
          this.snackBar.open('Solicitud desistida', 'Cerrar', { duration: 4000 });
        });
      });
  }

  recargarDocumentos(): void {
    const id = this.solicitud()?.codigo;
    if (!id) return;
    this.pedirDocumentos(id).subscribe({
      next: () => this.errorDocumentos.set(null),
      error: (err: ErrorListaDocumentos) => {
        this.documentosAplicables.set(null);
        this.errorDocumentos.set(err.message);
      },
    });
  }

  /** Pide la lista, la deja en pantalla y la entrega; el error sale como `ErrorListaDocumentos` con el mensaje del BE. */
  private pedirDocumentos(id: number): Observable<DocumentosAplicables> {
    return this.documentoImpresoService.aplicablesSolicitud(id).pipe(
      tap((ap) => {
        // Una respuesta tardía de otra solicitud no pisa la lista de la actual.
        if (this.solicitud()?.codigo === id) this.documentosAplicables.set(ap);
      }),
      catchError((err) => throwError(() => new ErrorListaDocumentos(mensajeDeError(err, 'No se pudo consultar los documentos que se imprimen con esta solicitud.')))),
    );
  }

  /** Un documento de la lista del BE (`CRD.DOIM`): el reporte y el parámetro del id vienen armados; `P_USUARIO` solo si lleva usuario. */
  imprimir(doc: DocumentoAplicable): void {
    const id = this.solicitud()?.codigo;
    if (!id) return;
    this.accion.set('imprimir');
    this.snackBar.open('Generando reporte...', '', { duration: 2000 });
    this.jasper
      .generar(doc.modulo || MODULO_DOCUMENTOS_IMPRESOS, doc.nombreReporte, parametrosDeImpresion(doc, usuarioSesion()), 'PDF')
      .pipe(finalize(() => this.accion.set(null)))
      .subscribe({
        next: (blob) => guardarArchivo(blob, nombreArchivoImpreso(doc, id)),
        error: async (err) =>
          this.snackBar.open(await mensajeReporteFallido(err), 'Cerrar', { duration: 6000, panelClass: ['error-snackbar'] }),
      });
  }

  /** Todos los documentos de la lista del BE en un solo PDF, en el orden recibido; la lista se pide de nuevo antes de imprimir (el monto pudo cambiar). */
  imprimirLote(): void {
    const id = this.solicitud()?.codigo;
    if (!id || this.accion() !== null) return;
    this.accion.set('imprimir');
    this.snackBar.open('Generando documentos...', '', { duration: 2000 });
    this.pedirDocumentos(id)
      .pipe(
        switchMap((ap) =>
          ap.documentos.length
            ? this.jasper.generarLote(MODULO_DOCUMENTOS_IMPRESOS, reportesDelLote(ap.documentos, usuarioSesion()), 'PDF')
            : throwError(() => new ErrorListaDocumentos('El BE no devolvió documentos para imprimir con esta solicitud.')),
        ),
        finalize(() => this.accion.set(null)),
      )
      .subscribe({
        next: (blob) => guardarArchivo(blob, `documentos-solicitud-${id}.pdf`),
        error: async (err) =>
          this.snackBar.open(err instanceof ErrorListaDocumentos ? err.message : await mensajeReporteFallido(err), 'Cerrar', {
            duration: 8000,
            panelClass: ['error-snackbar'],
          }),
      });
  }

  /** Texto de la tarjeta del firmado cuando no se puede subir desde ella. */
  get ayudaSubirFirmado(): string {
    return this.editable()
      ? 'Súbalo en «Requisitos y documentos» (sección Adjuntos), eligiendo el tipo de documento del firmado.'
      : 'La solicitud ya no admite adjuntos: el firmado se carga con la solicitud Ingresada, en aprobación o Devuelta.';
  }

  /** El usuario cargó un firmado: se vuelve a pedir la lista para que muestre «Firmado cargado». */
  alCargarFirmado(): void {
    this.recargarDocumentos();
  }

  formatFecha(f: unknown): string {
    return this.funcionesDatos.formatoFecha(f, 2) || '—';
  }

  irConsulta(): void {
    this.router.navigate(['/menucreditos/solicitud-consulta']);
  }
}
