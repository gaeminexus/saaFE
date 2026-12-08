import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../../../../../shared/basics/confirm-dialog/confirm-dialog.component';
import {
  MotivoDialogComponent,
  MotivoDialogData,
} from '../../../../../shared/components/motivo-dialog/motivo-dialog.component';
import { DatosBusqueda } from '../../../../../shared/model/datos-busqueda/datos-busqueda';
import { TipoComandosBusqueda } from '../../../../../shared/model/datos-busqueda/tipo-comandos-busqueda';
import { TipoDatosBusqueda } from '../../../../../shared/model/datos-busqueda/tipo-datos-busqueda';
import { AppStateService } from '../../../../../shared/services/app-state.service';
import { guardarArchivo, mensajeReporteFallido } from '../../../../../shared/services/descarga-reporte';
import { DetalleRubroService } from '../../../../../shared/services/detalle-rubro.service';
import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { JasperReportesService } from '../../../../../shared/services/jasper-reportes.service';
import { empresaSesionCodigo } from '../../../../../shared/services/empresa-sesion';
import { usuarioSesion } from '../../../../../shared/services/usuario-sesion';
import { Liquidacion } from '../../../model/Liquidacion';
import {
  AccionLiquidacion,
  ESTADOS_EN_FIRME,
  EstadoLiquidacion,
  accionesDisponibles,
  estadoEn,
  etiquetaEstadoLiquidacion,
  motivoNoDisponible,
  mostrarPagarLiquidacion,
  puedeAnularLiquidacion,
  puedePagarLiquidacion,
  salidaEjecutada,
} from '../../../model/estados-liquidacion';
import { ResultadoLiquidacion } from '../../../model/resultados-nomina';
import { RubrosRrh } from '../../../model/rubros-rrh';
import { CausalTerminacionService } from '../../../service/causal-terminacion.service';
import { ContratoEmpleadoService } from '../../../service/contrato-empleado.service';
import { CuentaBancariaEmpleadoService } from '../../../service/cuenta-bancaria-empleado.service';
import { DetalleLiquidacionService } from '../../../service/detalle-liquidacion.service';
import { EmpleadoService } from '../../../service/empleado.service';
import { LiquidacionService } from '../../../service/liquidacion.service';
import { RubroFiniquitoDialogComponent, RubroFiniquitoResultado } from './rubro-finiquito-dialog.component';
import { CampoFormularioComponent } from '../../comunes/campo-formulario/campo-formulario.component';
import { mensajeDeError } from '../../comunes/mensajes';
import { CampoFormulario } from '../../comunes/modelo-formulario';
import { criteriosPorEmpresa } from '../../parametrizacion/utiles-parametrizacion';
import { ReportesNomina } from '../descarga-reporte';
import { MENSAJE_EXITO, textoConfirmacionSalida } from './liquidacion.acciones';
import { camposLiquidacion, criteriosDetalleLiquidacion } from './liquidacion.campos';
import { opcionesAviso } from '../../comunes/avisos';

/**
 * Finiquito de un colaborador, en vista propia.
 *
 * El orden manda: **simular** enseña el desglose sin comprometer nada, **calcular** lo persiste,
 * y de ahí salen aprobar, ejecutar la salida y contabilizar. Ejecutar la salida es el paso que
 * no se deshace —cierra el contrato y caduca los saldos de vacaciones—, así que se pide
 * confirmación escribiendo, no con un botón más.
 */
@Component({
  selector: 'app-liquidacion-form',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    CampoFormularioComponent,
  ],
  templateUrl: './liquidacion-form.component.html',
  styleUrls: ['./liquidacion-form.component.scss'],
})
export class LiquidacionFormComponent implements OnInit {
  readonly cargando = signal<boolean>(true);
  readonly ocupado = signal<boolean>(false);
  readonly liquidacion = signal<Liquidacion | null>(null);
  readonly simulacion = signal<ResultadoLiquidacion | null>(null);
  readonly detalle = signal<any[]>([]);
  readonly campos = signal<CampoFormulario[]>([]);

  formulario: FormGroup = new FormGroup({});

  private readonly dialog = inject(MatDialog);
  private readonly appState = inject(AppStateService);
  private readonly cuentaEmpleadoService = inject(CuentaBancariaEmpleadoService);

  readonly puedeAnular = computed(() => puedeAnularLiquidacion(this.liquidacion()));
  readonly mostrarPagar = computed(() => mostrarPagarLiquidacion(this.liquidacion()));
  readonly puedePagar = computed(() => puedePagarLiquidacion(this.liquidacion()));
  readonly anulada = computed(() => estadoEn(this.liquidacion(), [EstadoLiquidacion.ANULADA]));
  /** Agregar, ajustar y quitar rubros: solo con el finiquito CALCULADO. */
  readonly editaRubros = computed(() => estadoEn(this.liquidacion(), [EstadoLiquidacion.CALCULADA]));
  readonly pagada = computed(() => estadoEn(this.liquidacion(), [EstadoLiquidacion.PAGADA]));

  private readonly destroyRef = inject(DestroyRef);
  private contratosPorEmpleado = new Map<number, any[]>();
  private todosLosContratos: any[] = [];

  readonly esNuevo = computed(() => this.liquidacion() === null);

  readonly acciones = computed(() => accionesDisponibles(this.liquidacion()));

  /**
   * El acta es un documento legal que se firma y se registra ante el Ministerio de Trabajo: si se
   * pudiera descargar desde un borrador, alguien la imprimiría y la haría firmar con cifras que
   * todavía pueden cambiar. Se habilita desde `APROBADA` en adelante — cuando el finiquito «ya es
   * un hecho y no un borrador en curso» (`ESTADOS_EN_FIRME`) —, no desde que el registro existe.
   */
  readonly puedeDescargarActa = computed(() => estadoEn(this.liquidacion(), ESTADOS_EN_FIRME));
  readonly descargandoActa = signal<boolean>(false);

  readonly titulo = computed(() => {
    const l = this.liquidacion();
    if (!l) return 'Nuevo finiquito';
    return `Finiquito ${l.codigo}`;
  });

  readonly etiquetaEstado = computed(() => {
    const l = this.liquidacion();
    if (!l) return 'Sin calcular';
    return etiquetaEstadoLiquidacion(
      l,
      this.detalleRubroService.getDescripcionByParentAndAlterno(
        RubrosRrh.ESTADO_LIQUIDACION,
        Number(l.estado),
      ) || '—',
    );
  });

  /**
   * Si la salida ya está ejecutada, deducido de sus efectos.
   *
   * Aquí importa más que en el listado: ésta es la pantalla donde está el botón que la ejecuta,
   * y `generarAvisoSalida` **no es idempotente** —un segundo clic duplica el aviso al IESS—.
   */
  readonly salidaYaEjecutada = computed(() => salidaEjecutada(this.liquidacion()));

  constructor(
    private fb: FormBuilder,
    private route: ActivatedRoute,
    private router: Router,
    private liquidacionService: LiquidacionService,
    private jasperService: JasperReportesService,
    private detalleLiquidacionService: DetalleLiquidacionService,
    private empleadoService: EmpleadoService,
    private contratoService: ContratoEmpleadoService,
    private causalService: CausalTerminacionService,
    private detalleRubroService: DetalleRubroService,
    private funcionesDatosS: FuncionesDatosService,
    private snackBar: MatSnackBar,
  ) {}

  /**
   * El id se lee del flujo de la ruta, no de `snapshot`.
   *
   * `calcular()` navega de `/liquidacion/nuevo` a `/liquidacion/{id}` con **este mismo
   * componente**: Angular reutiliza la instancia y `ngOnInit` no vuelve a correr. Con el id leído
   * una sola vez del `snapshot`, la pantalla se quedaba en «Nuevo finiquito», con la cabecera en
   * «Sin calcular» y el pie diciendo «todavía no se ha guardado nada» — lo contrario de lo que
   * acababa de pasar—, e invitaba a pulsar otra vez.
   */
  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('codigo');
      this.cargar(id && id !== 'nuevo' ? Number(id) : null);
    });
  }

  private cargar(idLiquidacion: number | null): void {
    this.cargando.set(true);
    // Lo simulado pertenece a la pantalla anterior: no puede sobrevivir a un cambio de finiquito
    this.simulacion.set(null);
    this.detalle.set([]);

    const sinFallo = (fuente: Observable<any[] | null>): Observable<any[]> =>
      fuente.pipe(
        map((filas) => filas ?? []),
        catchError(() => of<any[]>([])),
      );

    forkJoin({
      empleados: sinFallo(this.empleadoService.selectByCriteria(criteriosPorEmpresa('apellidos'))),
      contratos: sinFallo(this.contratoService.selectByCriteria([])),
      causales: sinFallo(this.causalService.selectByCriteria(criteriosPorEmpresa('nombre'))),
      liquidacion: idLiquidacion
        ? this.liquidacionService.getById(idLiquidacion).pipe(catchError(() => of(null)))
        : of(null),
    }).subscribe({
      next: ({ empleados, contratos, causales, liquidacion }) => {
        this.todosLosContratos = contratos;
        this.indexarContratos(contratos);
        this.construirCampos(empleados, causales);
        this.liquidacion.set(liquidacion);
        if (liquidacion) this.cargarDetalle(liquidacion.codigo);
        this.cargando.set(false);
      },
      error: (err) => {
        this.cargando.set(false);
        this.avisar(mensajeDeError(err, 'No se pudo abrir el finiquito.'), true);
      },
    });
  }

  private indexarContratos(contratos: any[]): void {
    this.contratosPorEmpleado.clear();
    for (const contrato of contratos) {
      const codigo = contrato?.empleado?.codigo;
      if (!codigo) continue;
      if (!this.contratosPorEmpleado.has(codigo)) this.contratosPorEmpleado.set(codigo, []);
      this.contratosPorEmpleado.get(codigo)!.push(contrato);
    }
  }

  private construirCampos(empleados: any[], causales: any[]): void {
    const campos = camposLiquidacion(empleados, this.todosLosContratos, causales);

    this.campos.set(campos);

    const controles: Record<string, any> = {};
    for (const campo of campos) {
      controles[campo.name] = [null, campo.requerido ? Validators.required : []];
    }
    this.formulario = this.fb.group(controles);

    // Al cambiar de colaborador, el contrato deja de ser válido y la lista se acota
    this.formulario.get('empleado')?.valueChanges.subscribe((empleado: any) => {
      const codigo = empleado?.codigo;
      const propios = codigo ? (this.contratosPorEmpleado.get(codigo) ?? []) : this.todosLosContratos;
      this.campos.update((lista) =>
        lista.map((c) => (c.name === 'contrato' ? { ...c, coleccion: propios } : c)),
      );
      this.formulario.get('contrato')?.setValue(null, { emitEvent: false });
      this.simulacion.set(null);
    });
  }

  private cargarDetalle(idLiquidacion: number): void {
    this.detalleLiquidacionService.selectByCriteria(criteriosDetalleLiquidacion(idLiquidacion)).subscribe({
      next: (filas: any) => this.detalle.set(Array.isArray(filas) ? filas : []),
      error: () => this.detalle.set([]),
    });
  }

  // ─── Procesos ──────────────────────────────────────────────────────────────

  simular(): void {
    if (!this.datosCompletos()) return;

    const { contrato, fechaSalida, causal } = this.formulario.getRawValue();
    this.ocupado.set(true);
    this.liquidacionService.simular(contrato.codigo, fechaSalida, causal.codigo).subscribe({
      next: (resultado) => {
        this.ocupado.set(false);
        this.simulacion.set(resultado);
      },
      error: (err) => {
        this.ocupado.set(false);
        this.simulacion.set(null);
        this.avisar(mensajeDeError(err, 'No se pudo simular el finiquito.'), true);
      },
    });
  }

  calcular(): void {
    if (!this.datosCompletos()) return;

    const { contrato, fechaSalida, causal, observaciones } = this.formulario.getRawValue();
    this.ocupado.set(true);
    this.liquidacionService
      .calcular(contrato.codigo, fechaSalida, causal.codigo, observaciones ?? null)
      .subscribe({
        next: (creada) => {
          this.ocupado.set(false);
          this.avisar('Finiquito calculado y guardado.');
          if (creada?.codigo) {
            this.router.navigate(['/menurecursoshumanos/procesos/liquidacion', creada.codigo]);
          }
        },
        error: (err) => {
          this.ocupado.set(false);
          this.avisar(mensajeDeError(err, 'No se pudo calcular el finiquito.'), true);
        },
      });
  }

  ejecutar(accion: AccionLiquidacion): void {
    const l = this.liquidacion();
    if (!l) return;

    const confirmacion = textoConfirmacionSalida(this.nombreColaborador(), this.salidaYaEjecutada());
    if (accion === 'ejecutarSalida' && !confirm(confirmacion)) {
      return;
    }

    const llamada = {
      aprobar: () => this.liquidacionService.aprobar(l.codigo),
      ejecutarSalida: () => this.liquidacionService.ejecutarSalida(l.codigo),
      contabilizar: () => this.liquidacionService.contabilizar(l.codigo),
    }[accion];

    this.ocupado.set(true);
    llamada().subscribe({
      next: () => {
        this.ocupado.set(false);
        this.avisar(MENSAJE_EXITO[accion]);
        this.recargar(l.codigo);
      },
      error: (err) => {
        this.ocupado.set(false);
        this.avisar(mensajeDeError(err, 'El proceso no se pudo completar.'), true);
      },
    });
  }

  agregarRubro(): void {
    const l = this.liquidacion();
    if (!l || !this.editaRubros() || this.ocupado()) return;

    const idEmpresa = empresaSesionCodigo();
    if (idEmpresa == null) {
      this.avisar('No se pudo determinar la empresa de la sesión.', true);
      return;
    }

    this.ocupado.set(true);
    this.liquidacionService.conceptosManuales(idEmpresa).subscribe({
      next: (conceptos) => {
        this.ocupado.set(false);
        if (!conceptos?.length) {
          this.avisar('No hay conceptos habilitados para agregar a mano en el finiquito.', true);
          return;
        }
        this.dialog
          .open(RubroFiniquitoDialogComponent, { width: '520px', data: { titulo: 'Agregar rubro', conceptos } })
          .afterClosed()
          .subscribe((r: RubroFiniquitoResultado | null) => {
            if (!r) return;
            this.aplicarCambioDeRubro(
              this.liquidacionService.agregarRubro(l.codigo, {
                idConcepto: r.idConcepto!,
                descripcion: r.descripcion!,
                valor: r.valor,
                motivo: r.motivo,
              }),
              'Rubro agregado.',
              'No se pudo agregar el rubro.',
            );
          });
      },
      error: (err) => {
        this.ocupado.set(false);
        this.avisar(mensajeDeError(err, 'No se pudieron cargar los conceptos.'), true);
      },
    });
  }

  ajustarRubro(fila: any): void {
    const l = this.liquidacion();
    if (!l || !this.editaRubros() || this.ocupado()) return;

    this.dialog
      .open(RubroFiniquitoDialogComponent, {
        width: '520px',
        data: { titulo: `Ajustar: ${this.nombreRubro(fila)}`, valorActual: Number(fila.valor) },
      })
      .afterClosed()
      .subscribe((r: RubroFiniquitoResultado | null) => {
        if (!r) return;
        this.aplicarCambioDeRubro(
          this.liquidacionService.ajustarRubro(l.codigo, fila.codigo, { valor: r.valor, motivo: r.motivo }),
          'Rubro ajustado.',
          'No se pudo ajustar el rubro.',
        );
      });
  }

  quitarRubro(fila: any): void {
    const l = this.liquidacion();
    if (!l || !this.editaRubros() || this.ocupado()) return;

    const data: ConfirmDialogData = {
      title: 'Quitar rubro',
      message: `Se quitará «${this.nombreRubro(fila)}» del finiquito y se recalculan los totales.`,
      type: 'warning',
      confirmText: 'Sí, quitar',
    };
    this.dialog
      .open(ConfirmDialogComponent, { width: '440px', data })
      .afterClosed()
      .subscribe((confirmado: boolean) => {
        if (!confirmado) return;
        this.aplicarCambioDeRubro(
          this.liquidacionService.quitarRubro(l.codigo, fila.codigo),
          'Rubro quitado.',
          'No se pudo quitar el rubro.',
        );
      });
  }

  nombreRubro(fila: any): string {
    return fila.descripcion || fila.conceptoNomina?.nombre || '';
  }

  /** Tipo de concepto 2 (EGRESO): se resta del neto. */
  esDescuento(fila: any): boolean {
    return Number(fila.tipoConcepto) === 2;
  }

  /** Tipo de concepto 5 (informativo, p. ej. fondo de reserva acumulado en el IESS): no suma al neto. */
  esInformativo(fila: any): boolean {
    return Number(fila.tipoConcepto) === 5;
  }

  /** Ajustado = el backend guardó el valor calculado y no es un rubro manual. */
  esAjustado(fila: any): boolean {
    return fila.manual !== 'S' && fila.valorCalculado != null;
  }

  private aplicarCambioDeRubro(llamada: Observable<unknown>, exito: string, fallo: string): void {
    const l = this.liquidacion();
    if (!l) return;
    this.ocupado.set(true);
    llamada.subscribe({
      next: () => {
        this.ocupado.set(false);
        this.avisar(exito);
        this.recargar(l.codigo);
      },
      error: (err) => {
        this.ocupado.set(false);
        this.avisar(mensajeDeError(err, fallo), true);
      },
    });
  }

  /** Anula el finiquito (y su asiento si lo tiene). El motivo es obligatorio. */
  anular(): void {
    const l = this.liquidacion();
    if (!l || !this.puedeAnular() || this.ocupado()) return;

    const data: MotivoDialogData = {
      titulo: `Anular finiquito N.º ${l.codigo}`,
      advertencia:
        'Se anulará el finiquito y, si está contabilizado, su asiento. ' +
        'Los valores no pagados que absorbió vuelven a quedar retenidos.',
      textoConfirmar: 'Sí, anular',
      minimoSinEspacios: 10,
    };

    this.dialog
      .open(MotivoDialogComponent, { width: '520px', data })
      .afterClosed()
      .subscribe((motivo: string | null) => {
        if (!motivo) return;
        this.ocupado.set(true);
        this.liquidacionService.anular(l.codigo, usuarioSesion(), motivo).subscribe({
          next: () => {
            this.ocupado.set(false);
            this.avisar('Finiquito anulado.');
            this.recargar(l.codigo);
          },
          error: (err) => {
            this.ocupado.set(false);
            this.avisar(mensajeDeError(err, 'No se pudo anular el finiquito.'), true);
          },
        });
      });
  }

  /** Registra el pago en la bandeja de Tesorería, previa confirmación con el valor y la cuenta del colaborador. */
  pagar(): void {
    const l = this.liquidacion();
    if (!l || !this.puedePagar() || this.ocupado()) return;

    this.ocupado.set(true);
    this.cuentaPrincipal((l.empleado as any)?.codigo).subscribe((cuenta) => {
      this.ocupado.set(false);
      const data: ConfirmDialogData = {
        title: `Pagar finiquito N.º ${l.codigo}`,
        message: 'Se registrará el pago en la bandeja de Tesorería. El finiquito queda pagado cuando Tesorería lo confirme.',
        type: 'warning',
        confirmText: 'Sí, enviar a Tesorería',
        details: [
          { label: 'Colaborador', value: this.nombreColaborador() },
          { label: 'Valor', value: Number(l.neto ?? 0).toFixed(2) },
          { label: 'Cuenta del colaborador', value: cuenta },
        ],
      };

      this.dialog
        .open(ConfirmDialogComponent, { width: '480px', data })
        .afterClosed()
        .subscribe((confirmado: boolean) => {
          if (!confirmado) return;

          const idUsuario = this.appState.getIdUsuarioObligatorio();
          if (!idUsuario) {
            this.avisar('No se pudo determinar el usuario de la sesión.', true);
            return;
          }

          this.ocupado.set(true);
          this.liquidacionService.pagar(l.codigo, usuarioSesion(), idUsuario).subscribe({
            next: (resp) => {
              this.ocupado.set(false);
              this.avisar(`Pago N.º ${resp?.idPago} registrado en Tesorería.`);
              this.recargar(l.codigo);
            },
            error: (err) => {
              this.ocupado.set(false);
              this.avisar(mensajeDeError(err, 'No se pudo registrar el pago del finiquito.'), true);
            },
          });
        });
    });
  }

  /** Texto de la cuenta principal del colaborador, solo para la confirmación: quien valida es el backend. */
  private cuentaPrincipal(idEmpleado: number | undefined): Observable<string> {
    if (!idEmpleado) return of('No se pudo consultar');
    const criterio = new DatosBusqueda();
    criterio.asignaValorConCampoPadre(
      TipoDatosBusqueda.LONG,
      'empleado',
      'codigo',
      String(idEmpleado),
      TipoComandosBusqueda.IGUAL,
    );
    return this.cuentaEmpleadoService.selectByCriteria([criterio]).pipe(
      map((cuentas) => {
        const c = (cuentas ?? []).find((x) => x.principal === 'S');
        if (!c) return 'Sin cuenta principal registrada';
        const tipo = this.detalleRubroService.getDescripcionByParentAndAlterno(
          RubrosRrh.TIPO_CUENTA_BANCARIA,
          Number(c.tipoCuenta),
        );
        return [c.banco?.nombre, tipo, c.numeroCuenta].filter(Boolean).join(' · ');
      }),
      catchError(() => of('No se pudo consultar')),
    );
  }

  /** Descarga el acta de finiquito en PDF, por `POST /rest/rprt/generar` con `modulo: 'rhh'`. */
  descargarActa(): void {
    const l = this.liquidacion();
    if (!l || !this.puedeDescargarActa() || this.descargandoActa()) return;

    this.descargandoActa.set(true);
    this.jasperService
      .generar('rhh', ReportesNomina.ACTA_FINIQUITO, {
        P_LQDC_CODIGO: l.codigo,
        P_USUARIO: usuarioSesion(),
      })
      .subscribe({
        next: (blob) => {
          this.descargandoActa.set(false);
          guardarArchivo(blob, `acta-finiquito-${l.codigo}.pdf`);
        },
        error: (err) => {
          this.descargandoActa.set(false);
          mensajeReporteFallido(err).then((mensaje) => this.avisar(mensaje, true));
        },
      });
  }

  private recargar(idLiquidacion: number): void {
    this.liquidacionService.getById(idLiquidacion).subscribe({
      next: (l) => {
        this.liquidacion.set(l);
        this.cargarDetalle(idLiquidacion);
      },
      error: () => undefined,
    });
  }

  private datosCompletos(): boolean {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      this.avisar('Indique colaborador, contrato, fecha de salida y causal.', true);
      return false;
    }
    return this.contratoEsDelColaborador();
  }

  /**
   * Última red: el finiquito lo liquida **el dueño del contrato**, no el colaborador de pantalla.
   *
   * `/rest/lqdc/calcular` y `/rest/lqdc/simular` reciben sólo `idContrato`; el backend saca la
   * persona de `contrato.getEmpleado()`. Un contrato de otro no da error ni deja rastro: el
   * registro sale internamente coherente y sólo se ve mirando a quién se liquidó, cuando la
   * salida ya está ejecutada. Acotar la lista lo hace difícil; esto lo hace imposible.
   */
  private contratoEsDelColaborador(): boolean {
    const { empleado, contrato } = this.formulario.getRawValue();
    const elegido = empleado?.codigo;
    const dueno = contrato?.empleado?.codigo;
    if (elegido == null || dueno == null || Number(elegido) === Number(dueno)) return true;

    const nombre = `${contrato.empleado.apellidos ?? ''} ${contrato.empleado.nombres ?? ''}`.trim();
    this.avisar(
      `El contrato ${contrato.numero ?? ''} es de ${nombre || 'otro colaborador'}, no de ` +
        `${this.nombreColaborador()}. El finiquito liquidaría al dueño del contrato: elija uno suyo.`,
      true,
    );
    return false;
  }

  // ─── Presentación ──────────────────────────────────────────────────────────

  motivo(accion: AccionLiquidacion): string {
    return motivoNoDisponible(accion, this.liquidacion());
  }

  nombreColaborador(): string {
    const l = this.liquidacion();
    const emp: any = l ? l.empleado : this.formulario.get('empleado')?.value;
    if (!emp) return '';
    return `${emp.apellidos ?? ''} ${emp.nombres ?? ''}`.trim();
  }

  fecha(valor: any): Date | null {
    if (!valor) return null;
    const f = this.funcionesDatosS.convertirFechaDesdeBackend(valor);
    return f instanceof Date && !Number.isNaN(f.getTime()) ? f : null;
  }

  volver(): void {
    // No se verifica: vuelta a LiquidacionListComponent (la ida ya se verifica en
    // liquidacion-list.component.ts, abrir()/nuevo()).
    this.router.navigate(['/menurecursoshumanos/procesos/liquidacion']);
  }

  private avisar(mensaje: string, esError = false): void {
    this.snackBar.open(mensaje, 'Cerrar', {
      ...opcionesAviso(esError, mensaje),
    });
  }
}
