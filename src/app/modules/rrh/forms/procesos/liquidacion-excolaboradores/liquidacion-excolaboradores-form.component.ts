import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, distinctUntilChanged, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../../../../../shared/basics/confirm-dialog/confirm-dialog.component';
import {
  MotivoDialogComponent,
  MotivoDialogData,
} from '../../../../../shared/components/motivo-dialog/motivo-dialog.component';
import {
  PlanCuentaSelectorDialogComponent,
} from '../../../../../shared/components/plan-cuenta-selector-dialog/plan-cuenta-selector-dialog.component';
import { guardarArchivo, mensajeReporteFallido } from '../../../../../shared/services/descarga-reporte';
import { AppStateService } from '../../../../../shared/services/app-state.service';
import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { JasperReportesService } from '../../../../../shared/services/jasper-reportes.service';
import { usuarioSesion } from '../../../../../shared/services/usuario-sesion';
import { esConceptoRepartible, repartoPorDias } from './reparto-saa';
import { empresaSesionCodigo } from '../../../../../shared/services/empresa-sesion';
import { PlanCuenta } from '../../../../cnt/model/plan-cuenta';
import { PlanCuentaService } from '../../../../cnt/service/plan-cuenta.service';
import { BancoExternoService } from '../../../../tsr/service/banco-externo.service';
import { CausalTerminacionService } from '../../../service/causal-terminacion.service';
import { LiquidacionExternaService } from '../../../service/liquidacion-externa.service';
import {
  CuentaSugeridaLiquidacion,
  DetalleLiquidacionExterna,
  ESTADO_LIQUIDACION_EXTERNA_LABELS,
  EstadoLiquidacionExterna,
  LiquidacionExterna,
  OPCIONES_TIPO_CONCEPTO_LIQUIDACION_EXTERNA,
  RegistrarLiquidacionExternaRequest,
  TIPO_CONCEPTO_LIQUIDACION_EXTERNA_LABELS,
  esDescuentoLiquidacionExterna,
  esIngresoLiquidacionExterna,
} from '../../../model/liquidacion-externa';
import { criteriosPorEmpresa, extraerCodigo, referenciaEmpresa } from '../../parametrizacion/utiles-parametrizacion';
import { InlineAutocompleteComponent } from '../../comunes/inline-autocomplete/inline-autocomplete.component';
import { CampoFormularioComponent } from '../../comunes/campo-formulario/campo-formulario.component';
import { referencia, referenciaSinResolver } from '../../comunes/cuerpo-entidad';
import { mensajeDeError } from '../../comunes/mensajes';
import { CampoFormulario } from '../../comunes/modelo-formulario';
import { ReportesNomina } from '../descarga-reporte';
import { opcionesAviso } from '../../comunes/avisos';
import { camposLiquidacionExterna } from './liquidacion-externa.campos';

interface GrupoCampos {
  titulo: string;
  campos: CampoFormulario[];
}

/** Una fila de la grilla de conceptos, en edición (contrato §5.1, R1). `valor` siempre positivo. */
interface FilaConcepto {
  tipoConcepto: number | null;
  descripcion: string;
  valor: number | null;
  /** Cuenta de MOVIMIENTO del plan de cuentas (R1) — opcional para guardar, obligatoria para enviar a Tesorería. */
  cuentaContable: PlanCuenta | null;
}

const FECHA_LIMITE_SALIDA = '2026-01-01';

/** `fechaSalida` debe ser anterior a 2026-01-01 (D7 del contrato) — se valida también en pantalla. */
function validadorFechaSalida(control: AbstractControl): ValidationErrors | null {
  const valor: string | null = control.value;
  if (!valor) return null; // Validators.required ya cubre el caso vacío
  return valor < FECHA_LIMITE_SALIDA ? null : { fechaSalidaPosterior2026: true };
}

/**
 * Liquidación de un ex-colaborador de la administración anterior, en vista propia. Contrato:
 * `docs/rrh/API-LIQUIDACION-EXCOLABORADORES.md`.
 *
 * **`tipoIdentificacion` no pasa por `app-campo-formulario`**: es `'C'/'P'` fijo (CHECK de la
 * base), no una tabla ni un rubro, y ningún `TipoCampo` de `modelo-formulario.ts` lo representa
 * sin forzarlo — se pinta aparte, como control propio del mismo `FormGroup`.
 *
 * El circuito (contrato §4): REGISTRADA (editable) → enviarATesoreria → EN_TESORERIA →
 * (Tesorería confirma) → sincronizarPago → PAGADA. Anular es posible desde REGISTRADA y desde
 * EN_TESORERIA (si el pago sigue POR_APROBAR); una PAGADA no se anula acá.
 */
@Component({
  selector: 'app-liquidacion-excolaboradores-form',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    CampoFormularioComponent,
    InlineAutocompleteComponent,
  ],
  templateUrl: './liquidacion-excolaboradores-form.component.html',
  styleUrls: ['./liquidacion-excolaboradores-form.component.scss'],
})
export class LiquidacionExcolaboradoresFormComponent implements OnInit {
  readonly cargando = signal<boolean>(true);
  readonly ocupado = signal<boolean>(false);
  readonly descargandoActa = signal<boolean>(false);
  readonly liquidacion = signal<LiquidacionExterna | null>(null);
  readonly campos = signal<CampoFormulario[]>([]);
  readonly detalles = signal<FilaConcepto[]>([]);

  formulario: FormGroup = new FormGroup({});

  private codigo: number | null = null;
  /** Cuentas de MOVIMIENTO (tipo 2) del plan de la empresa, para resolver las sugeridas (R1). */
  private cuentasMovimiento: PlanCuenta[] = [];
  /** P3 H05: cuentas sugeridas por la plantilla (BE), una llamada por carga del formulario. Sin números en el código. */
  private sugerenciasPlantilla = signal<CuentaSugeridaLiquidacion[]>([]);
  /** Avisos del BE (línea sin configurar, sin plantilla) o del fallo de la llamada; no bloquean. */
  readonly avisosSugeridas = signal<string[]>([]);
  /** H05 (3): el corte (fecha de arranque del SAA) y si la salida cae desde él; los da el backend. */
  private fechaArranqueSaa = signal<string | null>(null);
  readonly salidaDesdeElCorte = signal<boolean>(false);
  /** Descarta respuestas de sugerencias de una fecha anterior. */
  private turnoSugeridas = 0;

  readonly esNuevo = computed(() => this.liquidacion() === null);

  readonly estadoActual = computed<number | null>(() => {
    const l = this.liquidacion();
    return l ? Number(l.estado) : null;
  });

  /** REGISTRADA (o todavía sin guardar): la cabecera y los conceptos se editan. */
  readonly puedeEditar = computed(() => this.esNuevo() || this.estadoActual() === EstadoLiquidacionExterna.REGISTRADA);

  readonly puedeEnviarATesoreria = computed(() => this.estadoActual() === EstadoLiquidacionExterna.REGISTRADA);
  readonly puedeSincronizarPago = computed(() => this.estadoActual() === EstadoLiquidacionExterna.EN_TESORERIA);
  readonly puedeAnular = computed(
    () =>
      this.estadoActual() === EstadoLiquidacionExterna.REGISTRADA ||
      this.estadoActual() === EstadoLiquidacionExterna.EN_TESORERIA,
  );
  /** Disponible en cualquier estado salvo ANULADA (contrato §7), y sólo si ya se guardó. */
  readonly puedeDescargarActa = computed(
    () => !this.esNuevo() && this.estadoActual() !== EstadoLiquidacionExterna.ANULADA,
  );

  readonly titulo = computed(() => {
    const l = this.liquidacion();
    if (!l) return 'Nueva liquidación de ex-colaborador';
    return `Liquidación N.º ${l.codigo} · ${l.apellidos ?? ''} ${l.nombres ?? ''}`.trim();
  });

  readonly etiquetaEstado = computed(() => {
    const estado = this.estadoActual();
    return estado === null ? 'Sin guardar' : ESTADO_LIQUIDACION_EXTERNA_LABELS[estado] || `Estado ${estado}`;
  });

  readonly tiposConcepto = OPCIONES_TIPO_CONCEPTO_LIQUIDACION_EXTERNA;

  readonly totalIngresos = computed(() => this.sumar(esIngresoLiquidacionExterna));
  readonly totalDescuentos = computed(() => this.sumar(esDescuentoLiquidacionExterna));
  readonly neto = computed(() => this.totalIngresos() - this.totalDescuentos());

  constructor(
    private fb: FormBuilder,
    private route: ActivatedRoute,
    private router: Router,
    private liquidacionExternaService: LiquidacionExternaService,
    private causalService: CausalTerminacionService,
    private planCuentaService: PlanCuentaService,
    private bancoService: BancoExternoService,
    private jasperService: JasperReportesService,
    private appState: AppStateService,
    private funcionesDatosS: FuncionesDatosService,
    private dialog: MatDialog,
    private snackBar: MatSnackBar,
  ) {}

  ngOnInit(): void {
    const param = this.route.snapshot.paramMap.get('codigo');
    this.codigo = param && param !== 'nuevo' ? Number(param) : null;
    this.cargar();
  }

  /** Pide al BE las cuentas por plantilla de la empresa de la sesión. Si falla, el formulario sigue sin sugerencias. */
  private cargarSugeridas(): void {
    const turno = ++this.turnoSugeridas;
    const fecha: string | null = this.formulario?.get('fechaSalida')?.value || null;
    const fechaSalida = fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : null;
    const empresa = empresaSesionCodigo();
    if (empresa == null) {
      this.avisosSugeridas.set(['No se pudieron cargar las cuentas sugeridas: no hay empresa en la sesión. Elija las cuentas a mano.']);
      return;
    }
    this.liquidacionExternaService.cuentasSugeridas(empresa, fechaSalida).subscribe({
      next: (r) => {
        if (turno !== this.turnoSugeridas) return;
        this.sugerenciasPlantilla.set(r?.sugerencias ?? []);
        this.avisosSugeridas.set(r?.avisos ?? []);
        this.fechaArranqueSaa.set(r?.fechaArranqueSaa ?? null);
        this.salidaDesdeElCorte.set(r?.salidaDesdeElCorte === true);
      },
      error: (err) => {
        if (turno !== this.turnoSugeridas) return;
        this.sugerenciasPlantilla.set([]);
        this.salidaDesdeElCorte.set(false);
        this.avisosSugeridas.set([mensajeDeError(err, 'No se pudieron cargar las cuentas sugeridas.') + ' Elija las cuentas a mano.']);
      },
    });
  }

  private cargar(): void {
    this.cargando.set(true);

    /**
     * Un catálogo que falla no puede dejar el combo vacío en silencio: se avisa y se sigue con
     * lista vacía, para no bloquear toda la pantalla por un catálogo secundario. El detalle de la
     * liquidación NO pasa por acá — si `/lqex/detalle` falla, tiene que fallar toda la carga (ver
     * más abajo), porque mostrar la cabecera sin sus conceptos es la trampa del contrato §8.1.
     */
    const sinFallo = (fuente: Observable<any[] | null>, etiqueta: string): Observable<any[]> =>
      fuente.pipe(
        map((filas) => filas ?? []),
        catchError((err) => {
          this.avisar(mensajeDeError(err, `No se pudo cargar ${etiqueta}.`), true);
          return of<any[]>([]);
        }),
      );

    forkJoin({
      causales: sinFallo(this.causalService.selectByCriteria(criteriosPorEmpresa('nombre')), 'las causales de terminación'),
      planCuentas: sinFallo(this.planCuentaService.getAll(), 'el plan de cuentas'),
      bancos: sinFallo(this.bancoService.getAll(), 'los bancos'),
      liquidacion: this.codigo ? this.liquidacionExternaService.getById(this.codigo) : of(null),
      // Sin catchError a propósito: si el detalle no carga, toda la carga tiene que fallar (ver
      // el `error` de abajo) en vez de mostrar la liquidación sin sus conceptos.
      detalles: this.codigo
        ? this.liquidacionExternaService.detalle(this.codigo)
        : of([] as DetalleLiquidacionExterna[]),
    }).subscribe({
      next: ({ causales, planCuentas, bancos, liquidacion, detalles }) => {
        // Solo las de MOVIMIENTO (tipo 2) son seleccionables — mismo criterio que
        // PlanCuentaSelectorDialogComponent.puedeSeleccionar() con mostrarSoloMovimiento.
        this.cuentasMovimiento = (planCuentas as PlanCuenta[]).filter((c) => c.tipo === 2);
        this.construirCampos(causales, bancos);
        this.construirFormulario(liquidacion);
        this.liquidacion.set(liquidacion);
        this.detalles.set(
          (detalles ?? []).map((d) => ({
            tipoConcepto: d.tipoConcepto,
            descripcion: d.descripcion ?? '',
            valor: d.valor,
            cuentaContable: (d.cuentaContable as PlanCuenta) ?? null,
          })),
        );
        this.cargando.set(false);
        // La lista ya no sincroniza con Tesorería: al abrir una EN_TESORERIA se consulta el pago una vez.
        if (liquidacion && Number(liquidacion.estado) === EstadoLiquidacionExterna.EN_TESORERIA) {
          this.sincronizarAlAbrir(liquidacion.codigo);
        }
      },
      error: (err) => {
        this.cargando.set(false);
        this.avisar(mensajeDeError(err, 'No se pudo abrir la liquidación.'), true);
        this.volver();
      },
    });
  }

  private construirCampos(causales: any[], bancos: any[]): void {
    this.campos.set(camposLiquidacionExterna(causales, bancos));
  }

  private construirFormulario(l: LiquidacionExterna | null): void {
    const controles: Record<string, any> = {
      tipoIdentificacion: [l?.tipoIdentificacion ?? 'C', Validators.required],
    };

    for (const campo of this.campos()) {
      let valor: any = l ? (l as any)[campo.name] : (campo.valor ?? null);
      if (campo.tipo === 'fecha') {
        valor = l ? this.aValorDeInput((l as any)[campo.name]) : null;
      }
      const validadores = [];
      if (campo.requerido) validadores.push(Validators.required);
      if (campo.name === 'fechaSalida') validadores.push(validadorFechaSalida);
      controles[campo.name] = [valor, validadores];
    }

    this.formulario = this.fb.group(controles);
    // H05 (3): las sugerencias dependen de la fecha de salida; se piden al cargar y cada vez que cambia.
    this.cargarSugeridas();
    this.formulario.get('fechaSalida')?.valueChanges.pipe(distinctUntilChanged()).subscribe(() => this.cargarSugeridas());
  }

  private aValorDeInput(valor: any): string | null {
    if (!valor) return null;
    const fecha = this.funcionesDatosS.convertirFechaDesdeBackend(valor);
    if (!(fecha instanceof Date) || Number.isNaN(fecha.getTime())) return null;
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const dia = String(fecha.getDate()).padStart(2, '0');
    return `${fecha.getFullYear()}-${mes}-${dia}`;
  }

  // ─── Grilla de conceptos ───────────────────────────────────────────────────

  agregarConcepto(): void {
    this.detalles.update((filas) => [
      ...filas,
      { tipoConcepto: null, descripcion: '', valor: null, cuentaContable: null },
    ]);
  }

  quitarConcepto(indice: number): void {
    this.detalles.update((filas) => filas.filter((_, i) => i !== indice));
  }

  readonly etiquetaOpcionTipo = (tipo: { texto: string }): string => tipo.texto;
  readonly valorOpcionTipo = (tipo: { codigo: number }): number => tipo.codigo;

  /**
   * Al elegir el tipo, si `cuentasSugeridasPara` resuelve EXACTAMENTE una cuenta se asigna sola.
   * Con 0 o 2+ no se toca la cuenta de la fila: quedan los chips de sugeridas para que el
   * contador elija (los tipos 1 a 4 tienen dos cuentas y está pendiente que diga cuál va).
   */
  actualizarTipoConcepto(indice: number, tipoConcepto: number | null): void {
    this.detalles.update((filas) => filas.map((f, i) => (i === indice ? { ...f, tipoConcepto } : f)));
    const sugeridas = this.cuentasSugeridasPara(tipoConcepto);
    // Con dos sugerencias (anterior y SAA) NO se asigna sola: el operador reparte o elige.
    if (sugeridas.length === 1) this.asignarCuenta(indice, sugeridas[0]);
  }

  actualizarDescripcionConcepto(indice: number, descripcion: string): void {
    this.detalles.update((filas) => filas.map((f, i) => (i === indice ? { ...f, descripcion } : f)));
  }

  actualizarValorConcepto(indice: number, valor: string): void {
    const numero = valor === '' ? null : Number(valor);
    this.detalles.update((filas) => filas.map((f, i) => (i === indice ? { ...f, valor: numero } : f)));
  }

  etiquetaTipoConcepto(tipo: number | null): string {
    if (tipo === null) return '—';
    return TIPO_CONCEPTO_LIQUIDACION_EXTERNA_LABELS[tipo] || `Tipo ${tipo}`;
  }

  esIngreso(tipo: number | null): boolean {
    return tipo !== null && esIngresoLiquidacionExterna(tipo);
  }

  // ─── Cuenta contable por concepto (R1) ─────────────────────────────────────

  /**
   * Cuentas sugeridas para el tipo de concepto: las que devuelve el BE según la plantilla (`idPlanCuenta`),
   * resueltas contra el plan cargado; si no está allí, se arma con lo que trae la sugerencia. Un concepto sin
   * entrada queda sin cuenta: el usuario la elige.
   */
  cuentasSugeridasPara(tipoConcepto: number | null): PlanCuenta[] {
    if (tipoConcepto === null) return [];
    return this.sugerenciasPlantilla()
      .filter((s) => Number(s.tipoConcepto) === tipoConcepto)
      .map(
        (s) =>
          this.cuentasMovimiento.find((c) => c.codigo === s.idPlanCuenta) ??
          ({ codigo: s.idPlanCuenta, cuentaContable: s.cuentaContable, nombre: s.nombreCuenta } as PlanCuenta),
      );
  }

  /** Sugeridas del tipo con su parte (ANTERIOR / SAA / UNICA), para rotular los chips. */
  sugeridasConParte(tipoConcepto: number | null): { cuenta: PlanCuenta; parte: string }[] {
    if (tipoConcepto === null) return [];
    return this.sugerenciasPlantilla()
      .filter((s) => Number(s.tipoConcepto) === tipoConcepto)
      .map((s) => ({ cuenta: this.resolverCuenta(s), parte: s.parte ?? 'UNICA' }));
  }

  private resolverCuenta(s: CuentaSugeridaLiquidacion): PlanCuenta {
    return (
      this.cuentasMovimiento.find((c) => c.codigo === s.idPlanCuenta) ??
      ({ codigo: s.idPlanCuenta, cuentaContable: s.cuentaContable, nombre: s.nombreCuenta } as PlanCuenta)
    );
  }

  /** ¿Se ofrece «Repartir entre anterior y SAA» en esta fila? Salida desde el corte, concepto 2 a 6 con las dos partes. */
  puedeRepartir(fila: FilaConcepto): boolean {
    if (!this.salidaDesdeElCorte() || !esConceptoRepartible(fila.tipoConcepto)) return false;
    const partes = this.sugeridasConParte(fila.tipoConcepto).map((s) => s.parte);
    return partes.includes('ANTERIOR') && partes.includes('SAA');
  }

  /**
   * H05 (3): reemplaza la fila por dos del mismo concepto, ANTERIOR y SAA, cada una con su cuenta sugerida y su
   * descripción. Si hay valor, propone el reparto por días (`repartoPorDias`); es solo una propuesta: los dos
   * valores se pueden cambiar y no se bloquea por la proporción.
   */
  repartirEntreAnteriorYSaa(indice: number): void {
    const fila = this.detalles()[indice];
    if (!fila || !this.puedeRepartir(fila)) return;
    const sug = this.sugeridasConParte(fila.tipoConcepto);
    const anterior = sug.find((s) => s.parte === 'ANTERIOR')!;
    const saa = sug.find((s) => s.parte === 'SAA')!;
    const base = (fila.descripcion || this.etiquetaTipoConcepto(fila.tipoConcepto)).replace(/\s*\((anterior al SAA|SAA)\)\s*$/, '');
    const v = this.formulario.getRawValue();
    const propuesta = repartoPorDias(fila.valor, fila.tipoConcepto as number, v.fechaSalida, v.fechaIngreso, this.fechaArranqueSaa());
    const filaAnterior: FilaConcepto = {
      ...fila,
      descripcion: `${base} (anterior al SAA)`,
      valor: propuesta ? propuesta.anterior : null,
      cuentaContable: anterior.cuenta,
    };
    const filaSaa: FilaConcepto = {
      ...fila,
      descripcion: `${base} (SAA)`,
      valor: propuesta ? propuesta.saa : null,
      cuentaContable: saa.cuenta,
    };
    this.detalles.update((filas) => [...filas.slice(0, indice), filaAnterior, filaSaa, ...filas.slice(indice + 1)]);
    this.avisar(
      propuesta
        ? 'Reparto propuesto por días: revise y corrija los dos valores si hace falta.'
        : 'Digite los dos valores: falta un dato (valor, fecha de ingreso o de salida) para proponer el reparto.',
    );
  }

  asignarCuenta(indice: number, cuenta: PlanCuenta | null): void {
    this.detalles.update((filas) => filas.map((f, i) => (i === indice ? { ...f, cuentaContable: cuenta } : f)));
  }

  limpiarCuentaConcepto(indice: number): void {
    this.asignarCuenta(indice, null);
  }

  /**
   * Abre el selector con TODO el plan de cuentas — mismo componente y mismo criterio que
   * `CuentasBancariasComponent.buscarCuentaContable()` (tsr, commit `df6eb1f`):
   * `mostrarSoloMovimiento` se deja en su default (`true`), que no filtra la lista, sólo impide
   * *elegir* una cuenta de grupo.
   */
  abrirSelectorCuenta(indice: number): void {
    const fila = this.detalles()[indice];
    this.dialog
      .open(PlanCuentaSelectorDialogComponent, {
        width: '900px',
        maxWidth: '98vw',
        data: {
          titulo: 'Seleccionar cuenta contable',
          cuentaPreseleccionada: fila?.cuentaContable ?? undefined,
        },
      })
      .afterClosed()
      .subscribe((cuenta: PlanCuenta | null) => {
        // Cancelar (null/undefined) no debe perder la selección previa.
        if (cuenta) this.asignarCuenta(indice, cuenta);
      });
  }

  private sumar(filtro: (tipo: number) => boolean): number {
    return this.detalles()
      .filter((f) => f.tipoConcepto !== null && filtro(f.tipoConcepto))
      .reduce((suma, f) => suma + (Number(f.valor) || 0), 0);
  }

  // ─── Guardar ───────────────────────────────────────────────────────────────

  guardar(): void {
    if (this.ocupado()) return;

    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      this.avisar('Revise los campos obligatorios.', true);
      return;
    }

    const aMedias = referenciaSinResolver(this.campos(), this.formulario.getRawValue());
    if (aMedias) {
      this.avisar(`Elija «${aMedias}» de la lista: no basta con escribirlo.`, true);
      return;
    }

    const filas = this.detalles();
    if (filas.some((f) => f.tipoConcepto === null || !(Number(f.valor) > 0))) {
      this.avisar('Revise los conceptos: todos necesitan un tipo y un valor mayor que cero.', true);
      return;
    }
    if (!filas.some((f) => esIngresoLiquidacionExterna(f.tipoConcepto!))) {
      this.avisar('Agregue al menos un concepto de ingreso.', true);
      return;
    }
    if (this.neto() <= 0) {
      this.avisar('El neto a pagar debe ser mayor que cero.', true);
      return;
    }

    const v = this.formulario.getRawValue();
    const actual = this.liquidacion();
    const cuerpoLiquidacion: any = {
      ...(actual ? { codigo: actual.codigo } : {}),
      empresa: referenciaEmpresa(),
      tipoIdentificacion: v.tipoIdentificacion,
      identificacion: String(v.identificacion ?? '').trim(),
      apellidos: v.apellidos,
      nombres: v.nombres,
      cargo: v.cargo || null,
      fechaIngreso: v.fechaIngreso || null,
      fechaSalida: v.fechaSalida,
      causalTerminacion: referencia(v.causalTerminacion),
      ultimaRemuneracion: v.ultimaRemuneracion === '' || v.ultimaRemuneracion === null ? null : Number(v.ultimaRemuneracion),
      banco: referencia(v.banco),
      tipoCuenta: extraerCodigo(v.tipoCuenta),
      numeroCuenta: v.numeroCuenta || null,
      observacion: v.observacion || null,
      usuarioRegistro: usuarioSesion(),
    };

    const cuerpo: RegistrarLiquidacionExternaRequest = {
      liquidacion: cuerpoLiquidacion,
      detalles: filas.map((f, i) => ({
        tipoConcepto: f.tipoConcepto!,
        descripcion: f.descripcion || null,
        valor: Number(f.valor),
        orden: i + 1,
        cuentaContable: referencia(f.cuentaContable),
      })),
    };

    this.ocupado.set(true);
    const peticion = this.esNuevo()
      ? this.liquidacionExternaService.registrar(cuerpo)
      : this.liquidacionExternaService.actualizar(cuerpo);

    peticion.subscribe({
      next: (guardada) => {
        this.ocupado.set(false);
        this.avisar(this.esNuevo() ? 'Liquidación registrada.' : 'Cambios guardados.');
        if (guardada?.codigo) {
          this.router.navigate(['/menurecursoshumanos/procesos/liquidaciones-excolaboradores', guardada.codigo]);
        }
      },
      error: (err) => {
        this.ocupado.set(false);
        this.avisar(mensajeDeError(err, 'No se pudo guardar la liquidación.'), true);
      },
    });
  }

  // ─── Circuito de pago ──────────────────────────────────────────────────────

  enviarATesoreria(): void {
    const l = this.liquidacion();
    if (!l || !this.puedeEnviarATesoreria() || this.ocupado()) return;

    // La cuenta es obligatoria en cada línea para enviar a Tesorería (R1) — se avisa antes de
    // llamar al backend, no después de que rechace la llamada.
    const sinCuenta = this.detalles().filter((f) => !f.cuentaContable);
    if (sinCuenta.length > 0) {
      const nombres = sinCuenta.map((f) => f.descripcion || this.etiquetaTipoConcepto(f.tipoConcepto)).join(', ');
      this.avisar(`Falta la cuenta contable de: ${nombres}`, true);
      return;
    }

    const data: ConfirmDialogData = {
      title: 'Enviar a tesorería',
      message: `Se registrará el pago de la liquidación N.º ${l.codigo} en la bandeja de tesorería. Tesorería asigna cuenta y forma de pago; esto no contabiliza todavía.`,
      type: 'warning',
      confirmText: 'Sí, enviar',
      details: [
        { label: 'Colaborador', value: `${l.apellidos ?? ''} ${l.nombres ?? ''}`.trim() },
        { label: 'Neto', value: Number(l.neto ?? 0).toFixed(2) },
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
        this.liquidacionExternaService.enviarATesoreria(l.codigo, { idUsuario }).subscribe({
          next: (resp) => {
            this.ocupado.set(false);
            this.avisar('Liquidación enviada a tesorería.');
            // H05 (3): avisos del backend al enviar (no bloquean).
            if (resp?.avisos?.length) this.avisosSugeridas.set(resp.avisos);
            this.recargar(l.codigo);
          },
          error: (err) => {
            this.ocupado.set(false);
            this.avisar(mensajeDeError(err, 'No se pudo enviar la liquidación a tesorería.'), true);
          },
        });
      });
  }

  /** Consulta silenciosa al abrir: solo avisa y refresca si el estado cambió; el botón «Actualizar estado» sigue disponible. */
  private sincronizarAlAbrir(codigo: number): void {
    this.liquidacionExternaService.sincronizarPago(codigo).subscribe({
      next: (actualizada) => {
        if (Number(actualizada?.estado) !== EstadoLiquidacionExterna.EN_TESORERIA) {
          this.avisar(
            Number(actualizada?.estado) === EstadoLiquidacionExterna.PAGADA
              ? 'Pago confirmado por tesorería. Liquidación pagada.'
              : 'El estado de la liquidación se actualizó.',
          );
          this.recargar(codigo);
        }
      },
      error: () => undefined,
    });
  }

  sincronizarPago(): void {
    const l = this.liquidacion();
    if (!l || !this.puedeSincronizarPago() || this.ocupado()) return;

    this.ocupado.set(true);
    this.liquidacionExternaService.sincronizarPago(l.codigo).subscribe({
      next: (actualizada) => {
        this.ocupado.set(false);
        if (Number(actualizada?.estado) === EstadoLiquidacionExterna.PAGADA) {
          this.avisar('Pago confirmado por tesorería. Liquidación pagada.');
        } else {
          this.avisar('Todavía no hay confirmación de tesorería para este pago.');
        }
        this.recargar(l.codigo);
      },
      error: (err) => {
        this.ocupado.set(false);
        this.avisar(mensajeDeError(err, 'No se pudo actualizar el estado del pago.'), true);
      },
    });
  }

  anular(): void {
    const l = this.liquidacion();
    if (!l || !this.puedeAnular() || this.ocupado()) return;

    const data: MotivoDialogData = {
      titulo: `Anular liquidación N.º ${l.codigo}`,
      advertencia: `Se anulará la liquidación de ${l.apellidos ?? ''} ${l.nombres ?? ''} por ${Number(l.neto ?? 0).toFixed(2)}.`,
      textoConfirmar: 'Sí, anular',
    };

    this.dialog
      .open(MotivoDialogComponent, { width: '520px', data })
      .afterClosed()
      .subscribe((motivo: string | null) => {
        if (!motivo) return;

        const idUsuario = this.appState.getIdUsuarioObligatorio();
        if (!idUsuario) {
          this.avisar('No se pudo determinar el usuario de la sesión.', true);
          return;
        }

        this.ocupado.set(true);
        this.liquidacionExternaService.anular(l.codigo, { idUsuario, motivo }).subscribe({
          next: () => {
            this.ocupado.set(false);
            this.avisar('Liquidación anulada.');
            this.recargar(l.codigo);
          },
          error: (err) => {
            this.ocupado.set(false);
            this.avisar(mensajeDeError(err, 'No se pudo anular la liquidación.'), true);
          },
        });
      });
  }

  /** `POST /rest/rprt/generar` con `modulo: 'rhh'` — mismo mecanismo que `liquidacion-form.descargarActa()`. */
  descargarActa(): void {
    const l = this.liquidacion();
    if (!l || !this.puedeDescargarActa() || this.descargandoActa()) return;

    this.descargandoActa.set(true);
    this.jasperService
      .generar('rhh', ReportesNomina.ACTA_FINIQUITO_EXCOLABORADOR, {
        P_LQEX_CODIGO: l.codigo,
        P_USUARIO: usuarioSesion(),
      })
      .subscribe({
        next: (blob) => {
          this.descargandoActa.set(false);
          guardarArchivo(blob, `acta-finiquito-excolaborador-${l.codigo}.pdf`);
        },
        error: (err) => {
          this.descargandoActa.set(false);
          mensajeReporteFallido(err).then((mensaje) => this.avisar(mensaje, true));
        },
      });
  }

  /**
   * Refresca tras una acción que ya se aplicó en el servidor (enviar a tesorería, sincronizar
   * pago, anular). Sin `catchError` en `detalles` a propósito, mismo motivo que en `cargar()`: si
   * el detalle no carga, no se pinta la cabecera nueva con los conceptos de antes o sin ninguno.
   * El `error` avisa que la acción sí se aplicó pero la pantalla no se pudo refrescar — antes se
   * tragaba en silencio (`error: () => undefined`), que es la misma trampa del contrato §8.1.
   */
  private recargar(codigo: number): void {
    forkJoin({
      liquidacion: this.liquidacionExternaService.getById(codigo),
      detalles: this.liquidacionExternaService.detalle(codigo),
    }).subscribe({
      next: ({ liquidacion, detalles }) => {
        this.liquidacion.set(liquidacion);
        this.detalles.set(
          (detalles ?? []).map((d) => ({
            tipoConcepto: d.tipoConcepto,
            descripcion: d.descripcion ?? '',
            valor: d.valor,
            cuentaContable: (d.cuentaContable as PlanCuenta) ?? null,
          })),
        );
      },
      error: (err) => {
        this.avisar(
          mensajeDeError(err, 'La acción se aplicó, pero la pantalla no se pudo refrescar. Vuelva a abrir la liquidación.'),
          true,
        );
      },
    });
  }

  // ─── Presentación ──────────────────────────────────────────────────────────

  fecha(valor: any): Date | null {
    if (!valor) return null;
    const f = this.funcionesDatosS.convertirFechaDesdeBackend(valor);
    return f instanceof Date && !Number.isNaN(f.getTime()) ? f : null;
  }

  causalLabel(): string {
    return this.liquidacion()?.causalTerminacion && 'nombre' in (this.liquidacion()!.causalTerminacion as any)
      ? (this.liquidacion()!.causalTerminacion as any).nombre
      : '—';
  }

  bancoLabel(): string {
    const b = this.liquidacion()?.banco as any;
    return b?.nombre ?? '—';
  }

  cuentaContableLabel(cuenta: PlanCuenta | null): string {
    return cuenta ? `${cuenta.cuentaContable} — ${cuenta.nombre}` : '';
  }

  volver(): void {
    this.router.navigate(['/menurecursoshumanos/procesos/liquidaciones-excolaboradores']);
  }

  private avisar(mensaje: string, esError = false): void {
    this.snackBar.open(mensaje, 'Cerrar', opcionesAviso(esError, mensaje));
  }
}
