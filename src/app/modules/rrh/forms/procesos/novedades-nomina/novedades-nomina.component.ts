import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { DatosBusqueda } from '../../../../../shared/model/datos-busqueda/datos-busqueda';
import { TipoComandosBusqueda } from '../../../../../shared/model/datos-busqueda/tipo-comandos-busqueda';
import { TipoDatosBusqueda } from '../../../../../shared/model/datos-busqueda/tipo-datos-busqueda';
import { usuarioSesion } from '../../../../../shared/services/usuario-sesion';
import { PermisosService } from '../../../../../shared/services/permisos.service';
import { Permisos } from '../../../../../shared/model/permisos';
import { ConceptoNomina } from '../../../model/concepto-nomina';
import { ContratoEmpleado } from '../../../model/contrato-empleado';
import { Empleado } from '../../../model/empleado';
import { NovedadNomina } from '../../../model/novedad-nomina';
import { PeriodoNomina } from '../../../model/periodo-nomina';
import { ConceptoNominaService } from '../../../service/concepto-nomina.service';
import { ContratoEmpleadoService } from '../../../service/contrato-empleado.service';
import { EmpleadoService } from '../../../service/empleado.service';
import { NovedadNominaService } from '../../../service/novedad-nomina.service';
import { PeriodoNominaService } from '../../../service/periodo-nomina.service';
import { aniosDisponibles, filtrarPorAnio, criteriosPorEmpresa } from '../../parametrizacion/utiles-parametrizacion';
import { referencia } from '../../comunes/cuerpo-entidad';
import { registrarEjercicios } from '../../comunes/ejercicios';
import { opcionesAviso } from '../../comunes/avisos';
import { nombreMes } from '../../comunes/meses';
import { InlineAutocompleteComponent } from '../../comunes/inline-autocomplete/inline-autocomplete.component';

/**
 * Novedades del período (RHH.NVNM) — captura en línea.
 *
 * Rediseño de 2026-08-25: deja de colgar de `app-table-basic-hijos`. Es la vía de carga manual de
 * la nómina histórica de enero–julio de 2026, pensada para carga rápida —seleccionar período y
 * añadir filas seguidas—, así que la captura vive en la propia tabla: Tab entre campos, Enter
 * confirma la fila y deja el foco listo para la siguiente, Esc la descarta. Nunca se sale de la
 * tabla a un diálogo.
 */

/** `NVNMESTD` con `DEFAULT 1` en el DDL que JPA nunca aplica: se manda explícito. */
const ESTADO_ACTIVO = 1;

/** `MPLDESTD` = 4. El mismo valor con el que `selectActivosEnPeriodo` descarta a una persona. */
const ESTADO_EMPLEADO_CESANTE = 4;

/**
 * Si el motor va a mirar esta novedad. Las dos condiciones de `selectAprobadas`, no una.
 * Sin cambios desde antes del rediseño — D19.
 */
function entraEnElCalculo(novedad: NovedadNomina): boolean {
  return novedad?.aprobada === 'S' && Number(novedad?.estado) === ESTADO_ACTIVO;
}

/** Por qué no entra, que es más útil que un «No» a secas. D19. */
function motivoFueraDelCalculo(novedad: NovedadNomina): string {
  // Anulada (estado no activo; p. ej. al anular la aprobación de una solicitud de vacaciones): no hay nada que aprobar.
  if (Number(novedad?.estado) !== ESTADO_ACTIVO) return 'No · anulada';
  if (novedad?.aprobada !== 'S') return 'No · sin aprobar';
  return 'No · sin estado';
}

/** Una fecha del backend —arreglo, cadena o `Date`— comparable, a medianoche. */
function aFecha(valor: any): Date | null {
  if (valor === null || valor === undefined) return null;
  if (Array.isArray(valor) && valor.length >= 3) {
    return new Date(Number(valor[0]), Number(valor[1]) - 1, Number(valor[2]));
  }
  if (valor instanceof Date) {
    return Number.isNaN(valor.getTime())
      ? null
      : new Date(valor.getFullYear(), valor.getMonth(), valor.getDate());
  }
  if (typeof valor === 'string') {
    const partes = valor.slice(0, 10).split('-');
    if (partes.length === 3) {
      const fecha = new Date(Number(partes[0]), Number(partes[1]) - 1, Number(partes[2]));
      return Number.isNaN(fecha.getTime()) ? null : fecha;
    }
  }
  return null;
}

/** RRHH #20 §3: aviso antes de guardar la edición de una novedad aprobada. */
const AVISO_EDITAR_APROBADA =
  'Esta novedad está aprobada. Si cambia el empleado, el concepto, la cantidad o el valor, volverá a quedar pendiente de aprobación.';

/**
 * El BE responde los errores de /nvnm/aprobar como texto plano con Content-Type application/json, y HttpClient no lo
 * puede parsear: `err.error` llega como `{ error: SyntaxError, text }`. Orden: `err.error.text`, `err.error` string, genérico.
 */
export function textoErrorAprobar(err: any, generico: string): string {
  const e = err?.error;
  if (e && typeof e === 'object' && typeof e.text === 'string' && e.text.trim()) return e.text;
  if (typeof e === 'string' && e.trim()) return e;
  return generico;
}

/** La fila en captura: nada todavía tiene código, y `aprobada` no se pregunta aquí — Corrección 3. */
interface FilaBorrador {
  empleado: Empleado | null;
  conceptoNomina: ConceptoNomina | null;
  cantidad: number | null;
  valor: number | null;
  descripcion: string;
}

function filaVacia(): FilaBorrador {
  return { empleado: null, conceptoNomina: null, cantidad: null, valor: null, descripcion: '' };
}

/** Campos del borrador, en el orden en que se tabula. Sirve para saber cuál falla primero. */
const CAMPOS_BORRADOR = ['empleado', 'conceptoNomina', 'valor'] as const;

@Component({
  selector: 'app-novedades-nomina',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatSelectModule,
    MatTooltipModule,
    InlineAutocompleteComponent,
  ],
  templateUrl: './novedades-nomina.component.html',
  styleUrls: ['./novedades-nomina.component.scss'],
})
export class NovedadesNominaComponent implements OnInit {
  anios = aniosDisponibles();
  anio = signal<number>(new Date().getFullYear());
  periodos = signal<PeriodoNomina[]>([]);
  periodoSeleccionado = signal<number | null>(null);
  novedades = signal<NovedadNomina[]>([]);
  /** Mientras esto sea cierto, un desplegable vacío significa «todavía no sé», no «no hay». D17. */
  cargandoPeriodos = signal<boolean>(true);
  cargandoNovedades = signal<boolean>(false);

  // ─── Captura en línea ──────────────────────────────────────────────────
  borrador = signal<FilaBorrador>(filaVacia());
  guardandoBorrador = signal<boolean>(false);
  /** Si el servidor rechazó la fila: se queda escrita, marcada, con el motivo a la vista. D15/D22 son la misma familia — nunca perder el dato tecleado. */
  errorBorrador = signal<string | null>(null);
  /** Se puso a `true` en el primer Enter que no pasó la validación: recién ahí se pinta en rojo. */
  intentoConfirmar = signal<boolean>(false);
  /** El concepto de la última fila confirmada: menos tecleo si la siguiente es igual. */
  ultimoConcepto = signal<ConceptoNomina | null>(null);
  /** Fila recién agregada, con temporizador para poder deshacerla sin ir a buscarla. */
  deshacer = signal<{ codigo: number; venceEn: number } | null>(null);
  private temporizadorDeshacer: ReturnType<typeof setTimeout> | null = null;

  // ─── Edición en sitio de filas existentes ─────────────────────────────
  editando = signal<number | null>(null);
  edicion = signal<FilaBorrador>(filaVacia());
  guardandoEdicion = signal<boolean>(false);
  errorEdicion = signal<string | null>(null);

  // ─── Aprobación en lote — Corrección 3 ─────────────────────────────────
  /**
   * Captura y aprobación se separan a propósito: el modelo ya tiene `usuarioAprueba`/
   * `fechaAprobacion` (NVNMUSAP/NVNMFCAP) y hoy nadie los escribe con sentido, porque aprobar era
   * responder un campo del mismo formulario de alta. Aquí se escriben de verdad, en el momento en
   * que alguien aprueba, no en el momento en que alguien teclea. No hay pantalla ni permiso propio
   * todavía —eso es backend y va por otra vía— pero el flujo ya vive separado de la captura, listo
   * para que el día que haya permiso, sea mover este bloque, no rehacerlo.
   */
  seleccionAprobar = signal<Set<number>>(new Set());
  aprobando = signal<boolean>(false);
  /** RRHH #20: ve la selección y el botón «Aprobar» solo quien tiene `RRH_APROBAR_NOVEDAD` (se verifica al entrar). */
  puedeAprobar = signal<boolean>(false);

  /** Totales vivos: se ven sin buscarlos. */
  fueraDelCalculo = computed(() => this.novedades().filter((n) => !entraEnElCalculo(n)).length);
  entranAlCalculo = computed(() => this.novedades().length - this.fueraDelCalculo());
  /** Por aprobar: sin aprobar Y activas. Una novedad anulada (estado 0) no se ofrece: el backend la rechazaría. */
  pendientesAprobar = computed(() =>
    this.novedades().filter((n) => n.aprobada !== 'S' && Number(n.estado) === ESTADO_ACTIVO),
  );
  totalesPorConcepto = computed(() => {
    const mapa = new Map<string, number>();
    for (const n of this.novedades()) {
      const nombre = (n.conceptoNomina as any)?.nombre ?? 'Sin concepto';
      mapa.set(nombre, (mapa.get(nombre) ?? 0) + (Number(n.valor) || 0));
    }
    return Array.from(mapa.entries())
      .map(([nombre, total]) => ({ nombre, total }))
      .sort((a, b) => b.total - a.total);
  });

  empleados: Empleado[] = [];
  conceptos: ConceptoNomina[] = [];
  private contratos: ContratoEmpleado[] = [];

  constructor(
    private periodoService: PeriodoNominaService,
    private empleadoService: EmpleadoService,
    private conceptoService: ConceptoNominaService,
    private contratoService: ContratoEmpleadoService,
    private novedadNominaService: NovedadNominaService,
    private snackBar: MatSnackBar,
    private permisosService: PermisosService,
  ) {}

  /**
   * Los períodos se piden **de entrada y por su cuenta** — D17. Antes colgaban del `forkJoin` de
   * colaboradores y conceptos, así que hasta que ésos no volvían el desplegable de Período estaba
   * vacío, y un desplegable vacío aquí se lee como «el período no está creado».
   */
  ngOnInit(): void {
    this.permisosService.verificar(Permisos.RRH_APROBAR_NOVEDAD).subscribe((r) => this.puedeAprobar.set(!!r?.permitido));
    this.cargarPeriodos();

    const sinFallo = (fuente: any) =>
      fuente.pipe(
        map((filas: any) => filas ?? []),
        catchError(() => of<any[]>([])),
      );

    forkJoin({
      empleados: sinFallo(this.empleadoService.selectByCriteria(criteriosPorEmpresa('apellidos'))),
      conceptos: sinFallo(this.conceptoService.selectByCriteria(criteriosPorEmpresa('nombre'))),
      contratos: sinFallo(this.contratoService.selectByCriteria([])),
    }).subscribe((datos: any) => {
      this.empleados = datos.empleados;
      this.conceptos = datos.conceptos;
      this.contratos = datos.contratos;
    });
  }

  onAnioChange(anio: number): void {
    this.anio.set(anio);
    this.periodoSeleccionado.set(null);
    this.novedades.set([]);
    this.cargarPeriodos();
  }

  /**
   * El combo de Ejercicio se busca tecleando: si se sale del campo sin haber elegido un año de
   * la lista, `InlineAutocompleteComponent` emite `null` — y aquí se ignora. La pantalla siempre
   * necesita un ejercicio válido; no hay «sin ejercicio» como sí lo hay «sin período».
   */
  onEjercicioSeleccionado(anio: number | null): void {
    if (anio !== null) this.onAnioChange(anio);
  }

  /** El combo de Período es de objetos, no de códigos: aquí se destapa el `codigo` para reusar `onPeriodoChange`. */
  onPeriodoSeleccionado(periodo: PeriodoNomina | null): void {
    this.onPeriodoChange(periodo?.codigo ?? null);
  }

  /** El objeto período seleccionado, para precargar el autocompletado de la cabecera. */
  periodoActual(): PeriodoNomina | null {
    return this.periodos().find((p) => p.codigo === this.periodoSeleccionado()) ?? null;
  }

  private cargarPeriodos(): void {
    this.cargandoPeriodos.set(true);
    this.periodoService.selectByCriteria(criteriosPorEmpresa('mes')).subscribe({
      next: (data) => {
        registrarEjercicios(data ?? []);
        this.anios = aniosDisponibles();
        this.periodos.set(filtrarPorAnio(data, this.anio()));
        this.cargandoPeriodos.set(false);
      },
      error: () => {
        this.periodos.set([]);
        this.cargandoPeriodos.set(false);
        this.avisar('No se pudieron cargar los períodos de nómina', true);
      },
    });
  }

  onPeriodoChange(codigo: number | null): void {
    this.periodoSeleccionado.set(codigo);
    this.reiniciarBorrador();
    this.editando.set(null);
    this.seleccionAprobar.set(new Set());

    if (codigo === null) {
      this.novedades.set([]);
      return;
    }

    this.cargandoNovedades.set(true);
    this.novedadNominaService.selectByCriteria(this.criteriosDelPeriodo(codigo)).subscribe({
      next: (data) => {
        this.novedades.set(data ?? []);
        this.cargandoNovedades.set(false);
        // Al elegir el período, el foco salta solo a Colaborador: listo para teclear la primera fila.
        this.enfocarColaborador();
      },
      error: () => {
        this.novedades.set([]);
        this.cargandoNovedades.set(false);
        this.avisar('No se pudieron cargar las novedades del período', true);
      },
    });
  }

  /**
   * El recorrido de teclado que pide el encargo: entrar, elegir período y quedar en Colaborador
   * sin un clic de por medio. `setTimeout` deja que la tabla —oculta hasta que hay período— se
   * pinte antes de buscar el elemento; sin él, el `focus()` cae sobre un nodo que todavía no
   * existe en el DOM.
   */
  private enfocarColaborador(): void {
    setTimeout(() => document.getElementById('borrador-empleado')?.focus());
  }

  /** El botón «Nueva línea»: mismo destino que tras confirmar una fila, por si el foco se perdió. */
  nuevaFila(): void {
    this.enfocarColaborador();
  }

  private criteriosDelPeriodo(codigo: number): DatosBusqueda[] {
    const db = new DatosBusqueda();
    db.asignaValorConCampoPadre(
      TipoDatosBusqueda.LONG,
      'periodoNomina',
      'codigo',
      codigo.toString(),
      TipoComandosBusqueda.IGUAL,
    );
    return [db];
  }

  /**
   * Colaboradores a los que tiene sentido registrarle una novedad de **este** período — D18.
   * Sin cambios desde antes del rediseño: mismo criterio que `selectActivosEnPeriodo`, la
   * asimetría incluida (el mes de la salida no va por nómina, lo paga el finiquito).
   */
  empleadosDelPeriodo(): Empleado[] {
    const periodo = this.periodos().find((p) => p.codigo === this.periodoSeleccionado());
    if (!periodo || this.contratos.length === 0) return this.empleados;

    const desde = aFecha(periodo.fechaInicio);
    const hasta = aFecha(periodo.fechaFin);
    if (!desde || !hasta) return this.empleados;

    const conContrato = new Set<number>();
    for (const contrato of this.contratos) {
      const codigo = (contrato.empleado as any)?.codigo;
      if (codigo == null) continue;

      const inicio = aFecha(contrato.fechaInicio);
      if (!inicio || inicio > hasta) continue;

      const fin = aFecha(contrato.fechaFin);
      if (fin && fin < desde) continue;

      const terminacion = aFecha(contrato.fechaTerminacion);
      if (terminacion) {
        if (terminacion <= hasta) continue;
      } else {
        const estado = (contrato.empleado as any)?.estado;
        if (estado != null && Number(estado) === ESTADO_EMPLEADO_CESANTE) continue;
      }

      conContrato.add(Number(codigo));
    }

    const propios = this.empleados.filter((e) => conContrato.has(Number(e.codigo)));
    return propios.length > 0 ? propios : this.empleados;
  }

  etiquetaEmpleado = (empleado: any): string => {
    if (!empleado) return '';
    return `${empleado.identificacion ?? ''} — ${empleado.apellidos ?? ''} ${empleado.nombres ?? ''}`.trim();
  };

  buscarPorEmpleado = (empleado: any): string[] => [
    empleado?.identificacion ?? '',
    empleado?.apellidos ?? '',
    empleado?.nombres ?? '',
  ];

  etiquetaConcepto = (concepto: any): string => concepto?.nombre ?? '';

  buscarPorConcepto = (concepto: any): string[] => [
    concepto?.nombre ?? '',
    concepto?.codigoAlterno != null ? String(concepto.codigoAlterno) : '',
  ];

  /** El nombre del mes entra en la etiqueta a propósito: es una de las tres formas de buscarlo. */
  etiquetaPeriodo = (periodo: any): string => {
    if (!periodo) return '';
    return `${nombreMes(periodo.mes)} ${periodo.anio} · PRDN ${periodo.codigo}`;
  };

  /** Se busca por mes, por el nombre del mes y por el código PRDN — no sólo por la etiqueta. */
  buscarPorPeriodo = (periodo: any): string[] => [
    String(periodo?.mes ?? ''),
    nombreMes(periodo?.mes),
    periodo?.codigo != null ? String(periodo.codigo) : '',
    periodo?.codigo != null ? `PRDN ${periodo.codigo}` : '',
  ];

  etiquetaEjercicio = (anio: any): string => String(anio ?? '');
  buscarPorEjercicio = (anio: any): string[] => [String(anio ?? '')];

  calculoLabel(n: NovedadNomina): string {
    return entraEnElCalculo(n) ? 'Sí' : motivoFueraDelCalculo(n);
  }

  /** Envuelve la función de módulo — D19 sin tocar — para que la plantilla pueda llamarla. */
  entra(n: NovedadNomina): boolean {
    return entraEnElCalculo(n);
  }

  /** `conceptoNomina` es `ConceptoNomina | { codigo }` según venga del backend o de un borrador local. */
  nombreConcepto(n: NovedadNomina): string {
    return (n?.conceptoNomina as any)?.nombre ?? '';
  }

  // ─── Captura en línea ──────────────────────────────────────────────────

  private reiniciarBorrador(): void {
    const vacia = filaVacia();
    // Menos tecleo: si la fila anterior fue de este concepto, seguramente la siguiente también.
    const concepto = this.ultimoConcepto();
    if (concepto) {
      vacia.conceptoNomina = concepto;
      if (concepto.valor !== null && concepto.valor !== undefined) vacia.valor = concepto.valor;
    }
    this.borrador.set(vacia);
    this.errorBorrador.set(null);
    this.intentoConfirmar.set(false);
  }

  onBorradorConceptoChange(item: ConceptoNomina | null): void {
    const actual = this.borrador();
    // Si el concepto elegido es de valor fijo, se propone: menos tecleo, y se puede corregir.
    const valor =
      item && item.valor !== null && item.valor !== undefined ? item.valor : actual.valor;
    this.borrador.set({ ...actual, conceptoNomina: item, valor });
  }

  onBorradorCampo(campo: keyof FilaBorrador, valor: any): void {
    this.borrador.set({ ...this.borrador(), [campo]: valor });
  }

  /** Primer campo del borrador que le falta, en el orden en que se tabula, o `null` si está listo. */
  campoBorradorInvalido(): (typeof CAMPOS_BORRADOR)[number] | null {
    const fila = this.borrador();
    if (!fila.empleado) return 'empleado';
    if (!fila.conceptoNomina) return 'conceptoNomina';
    if (fila.valor === null || fila.valor === undefined || Number.isNaN(Number(fila.valor))) {
      return 'valor';
    }
    return null;
  }

  /** Enter en cualquier campo de la fila en captura: confirma, o se queda si algo falta. */
  confirmarBorrador(): void {
    if (this.guardandoBorrador()) return;

    const invalido = this.campoBorradorInvalido();
    if (invalido) {
      this.intentoConfirmar.set(true);
      this.errorBorrador.set(null);
      document.getElementById(`borrador-${invalido}`)?.focus();
      return;
    }

    const fila = this.borrador();
    const cuerpo = {
      periodoNomina: { codigo: this.periodoSeleccionado() },
      empleado: referencia(fila.empleado),
      conceptoNomina: referencia(fila.conceptoNomina),
      cantidad: fila.cantidad,
      valor: fila.valor,
      descripcion: fila.descripcion || null,
      // Corrección 3: la captura no pregunta «Aprobada» fila por fila. Nace sin aprobar y sin
      // firma; la firma de verdad se escribe al aprobar, no al capturar.
      aprobada: 'N',
      estado: ESTADO_ACTIVO,
      usuarioAprueba: null,
      fechaAprobacion: null,
      usuarioRegistro: usuarioSesion(),
    };

    this.guardandoBorrador.set(true);
    this.errorBorrador.set(null);
    this.novedadNominaService.add(cuerpo).subscribe({
      next: (creada) => {
        this.guardandoBorrador.set(false);
        if (creada) {
          // El dato que se ve viene siempre de lo que el servidor devolvió, nunca del tecleo — D11.
          // Pero «lo que el servidor devolvió» del POST no es lo mismo que trae selectByCriteria:
          // aquí empleado/conceptoNomina llegan como {codigo}, sin apellidos ni nombre — el POST
          // no hace el mismo fetch con join que la lista. Sin esto, colaborador y concepto se ven
          // vacíos en la fila recién creada aunque el alta fue perfecta.
          const filaCompleta = this.hidratarRelaciones(creada, fila.empleado, fila.conceptoNomina);
          this.novedades.set([...this.novedades(), filaCompleta]);
          this.ofrecerDeshacer(filaCompleta.codigo);
        } else {
          // El backend respondió sin cuerpo; se relee el período para no enseñar un dato inventado.
          this.recargarNovedades();
        }
        this.ultimoConcepto.set(fila.conceptoNomina);
        this.reiniciarBorrador();
        // Al terminar una fila, el foco vuelve a Colaborador de la siguiente — sin tocar el ratón.
        this.enfocarColaborador();
      },
      error: (err) => {
        this.guardandoBorrador.set(false);
        // La fila NO se pierde ni se vacía: se queda tecleada, con el motivo a la vista.
        this.errorBorrador.set(this.mensajeDeError(err));
      },
    });
  }

  cancelarBorrador(): void {
    this.reiniciarBorrador();
  }

  private ofrecerDeshacer(codigo: number): void {
    if (this.temporizadorDeshacer) clearTimeout(this.temporizadorDeshacer);
    const SEGUNDOS = 8;
    this.deshacer.set({ codigo, venceEn: SEGUNDOS });
    this.temporizadorDeshacer = setTimeout(() => this.deshacer.set(null), SEGUNDOS * 1000);
  }

  deshacerUltimaFila(): void {
    const pendiente = this.deshacer();
    if (!pendiente) return;
    if (this.temporizadorDeshacer) clearTimeout(this.temporizadorDeshacer);
    this.deshacer.set(null);

    this.novedadNominaService.delete(pendiente.codigo).subscribe({
      next: () => {
        this.novedades.set(this.novedades().filter((n) => n.codigo !== pendiente.codigo));
        this.avisar('Fila deshecha.');
      },
      error: (err) => this.avisar(this.mensajeDeError(err, 'No se pudo deshacer la fila.'), true),
    });
  }

  // ─── Edición en sitio ──────────────────────────────────────────────────

  editarFila(fila: NovedadNomina): void {
    if (this.anulada(fila)) return;
    if (this.editando() === fila.codigo) return;
    this.editando.set(fila.codigo);
    this.edicion.set({
      empleado: (fila.empleado as any) ?? null,
      conceptoNomina: (fila.conceptoNomina as any) ?? null,
      cantidad: fila.cantidad ?? null,
      valor: fila.valor ?? null,
      descripcion: fila.descripcion ?? '',
    });
    this.errorEdicion.set(null);
  }

  onEdicionConceptoChange(item: ConceptoNomina | null): void {
    this.edicion.set({ ...this.edicion(), conceptoNomina: item });
  }

  onEdicionCampo(campo: keyof FilaBorrador, valor: any): void {
    this.edicion.set({ ...this.edicion(), [campo]: valor });
  }

  cancelarEdicion(): void {
    this.editando.set(null);
    this.errorEdicion.set(null);
  }

  confirmarEdicion(): void {
    const codigo = this.editando();
    if (codigo === null || this.guardandoEdicion()) return;

    const fila = this.edicion();
    if (!fila.empleado || !fila.conceptoNomina || fila.valor === null || fila.valor === undefined) {
      this.errorEdicion.set('Falta colaborador, concepto o valor.');
      return;
    }

    const original = this.novedades().find((n) => n.codigo === codigo);
    if (!original) return;

    // RRHH #20 (§3): editar una novedad aprobada puede devolverla a pendiente; se avisa antes de guardar.
    if (original.aprobada === 'S' && !window.confirm(AVISO_EDITAR_APROBADA)) return;

    // `aprobada`, `usuarioAprueba` y `fechaAprobacion` van como se cargaron (`...original`): la edición no los cambia.
    const cuerpo = {
      ...original,
      empleado: referencia(fila.empleado),
      conceptoNomina: referencia(fila.conceptoNomina),
      cantidad: fila.cantidad,
      valor: fila.valor,
      descripcion: fila.descripcion || null,
      periodoNomina: referencia(original.periodoNomina),
    };

    this.guardandoEdicion.set(true);
    this.errorEdicion.set(null);
    this.novedadNominaService.update(cuerpo).subscribe({
      next: (actualizada) => {
        this.guardandoEdicion.set(false);
        if (actualizada) {
          // Mismo motivo que en el alta: el PUT no re-hidrata empleado/conceptoNomina.
          const filaCompleta = this.hidratarRelaciones(actualizada, fila.empleado, fila.conceptoNomina);
          this.novedades.set(
            this.novedades().map((n) => (n.codigo === codigo ? filaCompleta : n)),
          );
        } else {
          this.recargarNovedades();
        }
        this.editando.set(null);
      },
      error: (err) => {
        this.guardandoEdicion.set(false);
        // La edición tampoco se pierde: se queda abierta, con el motivo a la vista.
        this.errorEdicion.set(this.mensajeDeError(err));
      },
    });
  }

  /**
   * Número de la solicitud de vacaciones que creó esta línea, o `null` si no la creó una. Las crea la aprobación de una solicitud
   * (concepto «Vacaciones pagadas», descripción «Solicitud de vacaciones #N»). Borrarlas aquí no devuelve los días al saldo y después
   * la solicitud ya no se podría anular: se corrigen anulando la aprobación en Gestión → Vacaciones.
   */
  solicitudDeVacaciones(fila: NovedadNomina): number | null {
    const concepto = this.nombreConcepto(fila)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .trim()
      .toLowerCase();
    if (concepto !== 'vacaciones pagadas') return null;
    const m = /^Solicitud de vacaciones #(\d+)/i.exec((fila.descripcion ?? '').trim());
    return m ? Number(m[1]) : null;
  }

  /** Novedad anulada (estado no activo): no entra en el rol y no se edita ni se borra. */
  anulada(fila: NovedadNomina): boolean {
    return Number(fila?.estado) !== ESTADO_ACTIVO;
  }

  textoEliminar(fila: NovedadNomina): string {
    if (this.anulada(fila)) return 'Novedad anulada: no entra en el rol';
    const solicitud = this.solicitudDeVacaciones(fila);
    return solicitud
      ? `Esta novedad la creó la solicitud de vacaciones #${solicitud}. Para corregirla, anule la aprobación en Gestión → Vacaciones`
      : 'Eliminar';
  }

  eliminarFila(fila: NovedadNomina): void {
    if (this.anulada(fila) || this.solicitudDeVacaciones(fila)) return;
    this.novedadNominaService.delete(fila.codigo).subscribe({
      next: () => {
        this.novedades.set(this.novedades().filter((n) => n.codigo !== fila.codigo));
        if (this.editando() === fila.codigo) this.editando.set(null);
      },
      error: (err) => this.avisar(this.mensajeDeError(err, 'No se pudo eliminar la fila.'), true),
    });
  }

  // ─── Aprobación en lote ────────────────────────────────────────────────

  seleccionadaParaAprobar(codigo: number): boolean {
    return this.seleccionAprobar().has(codigo);
  }

  alternarSeleccion(codigo: number): void {
    const set = new Set(this.seleccionAprobar());
    if (set.has(codigo)) set.delete(codigo);
    else set.add(codigo);
    this.seleccionAprobar.set(set);
  }

  seleccionarTodasPendientes(): void {
    this.seleccionAprobar.set(new Set(this.pendientesAprobar().map((n) => n.codigo)));
  }

  limpiarSeleccion(): void {
    this.seleccionAprobar.set(new Set());
  }

  aprobarSeleccionadas(): void {
    const codigos = Array.from(this.seleccionAprobar());
    if (codigos.length === 0 || this.aprobando()) return;

    // Una sola llamada, todo o nada. El servidor escribe aprobada, usuarioAprueba y fechaAprobacion.
    this.aprobando.set(true);
    this.novedadNominaService.aprobar(codigos, usuarioSesion()).subscribe({
      next: (cantidad) => {
        this.aprobando.set(false);
        this.limpiarSeleccion();
        this.avisar(`${cantidad} novedad(es) aprobada(s).`);
        this.recargarNovedades();
      },
      error: (err: HttpErrorResponse) => {
        this.aprobando.set(false);
        // 400/403/404/500: se muestra el texto del servidor. En 403 no se reintenta; en los demás se recarga.
        this.avisar(textoErrorAprobar(err, 'No se pudieron aprobar las novedades seleccionadas.'), true);
        if (err.status !== 403) this.recargarNovedades();
      },
    });
  }

  /**
   * `add()`/`update()` devuelven la fila persistida, pero `empleado`/`conceptoNomina` llegan como
   * `{ codigo }` — el POST/PUT no hace el mismo fetch con join que `selectByCriteria`. Sin esto,
   * colaborador y concepto se ven vacíos justo después de guardar, aunque el guardado fue
   * perfecto: es la referencia ya hidratada —del combo, o de la fila que ya se tenía cargada— la
   * que rellena lo que el servidor no reenvía.
   */
  private hidratarRelaciones(
    respuesta: NovedadNomina,
    empleado: Empleado | any,
    conceptoNomina: ConceptoNomina | any,
  ): NovedadNomina {
    return { ...respuesta, empleado, conceptoNomina };
  }

  private recargarNovedades(): void {
    const codigo = this.periodoSeleccionado();
    if (codigo === null) return;
    this.novedadNominaService.selectByCriteria(this.criteriosDelPeriodo(codigo)).subscribe({
      next: (data) => this.novedades.set(data ?? []),
    });
  }

  private mensajeDeError(error: any, generico = 'El proceso no se pudo completar.'): string {
    if (typeof error === 'string' && error.trim()) return error;
    return error?.mensaje || error?.message || generico;
  }

  private avisar(mensaje: string, esError = false): void {
    this.snackBar.open(mensaje, 'Cerrar', { ...opcionesAviso(esError, mensaje) });
  }
}
