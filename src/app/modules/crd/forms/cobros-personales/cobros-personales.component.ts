import { CommonModule } from '@angular/common';
import { Component, OnDestroy, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { avisarPagoRetroactivo } from '../../dialog/pagos/aviso-pago-retroactivo-dialog.component';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, forkJoin, of } from 'rxjs';

import { MaterialFormModule } from '../../../../shared/modules/material-form.module';
import { DatosBusqueda } from '../../../../shared/model/datos-busqueda/datos-busqueda';
import { TipoComandosBusqueda } from '../../../../shared/model/datos-busqueda/tipo-comandos-busqueda';
import { TipoDatosBusqueda } from '../../../../shared/model/datos-busqueda/tipo-datos-busqueda';
import { empresaSesionCodigo } from '../../../../shared/services/empresa-sesion';
import { FuncionesDatosService } from '../../../../shared/services/funciones-datos.service';
import { usuarioSesion } from '../../../../shared/services/usuario-sesion';
import { PermisosService } from '../../../../shared/services/permisos.service';
import { Permisos } from '../../../../shared/model/permisos';

import { CuentaBancaria } from '../../../tsr/model/cuenta-bancaria';
import { CuentaBancariaService } from '../../../tsr/service/cuenta-bancaria.service';

import { AbonoCapitalDialogComponent } from '../../dialog/pagos/abono-capital-dialog.component';
import { CobroRegistradoDetalleLinea, CobroRegistradoDialogComponent } from '../../dialog/pagos/cobro-registrado-dialog.component';
import { ContextoPrestamo, SalidaDialogoPago, contextoDesdePrestamo } from '../../dialog/pagos/contexto-prestamo';
import { HistorialOperacionesDialogComponent } from '../../dialog/pagos/historial-operaciones-dialog.component';
import { PagoPrestamoDialogComponent } from '../../dialog/pagos/pago-prestamo-dialog.component';
import { DestinoExcedenteCobroDialogComponent } from '../../dialog/pagos/destino-excedente-cobro-dialog.component';
import { PrecancelacionDialogComponent } from '../../dialog/pagos/precancelacion-dialog.component';
import { ReciboOperacionDialogComponent } from '../../dialog/pagos/recibo-operacion-dialog.component';
import { MetodoCobro } from '../../dialog/pagos/respaldo-cobro.component';
import { DetalleCobroCredito } from '../../model/cobros/cobro-credito';
import { TipoOperacionCobro } from '../../model/cobros/catalogos-cobro';
import { DetallePrestamo } from '../../model/detalle-prestamo';
import { Entidad } from '../../model/entidad';
import { CodigoEstadoParticipe } from '../../model/estado-participe';
import { ContratoPorEntidadDTO, ID_TIPO_APORTE } from '../../model/vigencia-contrato';
import {
  CLASES_ESTADO_CUOTA,
  NOMBRES_ESTADO_CUOTA,
  obtenerCodigoEstadoCuota,
} from '../../model/estado-cuota-prestamo';
import { NOMBRE_ESTADO_PRESTAMO, admiteOperaciones } from '../../model/pagos/catalogos-pago';
import {
  ResultadoPagoCuota,
  ResultadoRegistroAporte,
  SaldoAporte,
} from '../../model/pagos/operaciones-pago';
import { MovimientoAporte, mensajeDeRespuesta } from '../../model/pagos/respuesta-pago';
import { PendienteCuotaALaFecha } from '../../model/pagos/pendiente-a-la-fecha';
import { pendientesALaFecha, textoDePendiente } from '../../util/pendientes-a-la-fecha';
import { Prestamo } from '../../model/prestamo';
import { TipoAporte } from '../../model/tipo-aporte';
import { PagoPrestamoService } from '../../service/pago-prestamo.service';
import { CobroCreditoService } from '../../service/cobro-credito.service';
import { DetallePrestamoService } from '../../service/detalle-prestamo.service';
import { EntidadService } from '../../service/entidad.service';
import { ComprobanteCobroService } from '../../service/comprobante-cobro.service';
import { OperacionesPagoPrestamoService } from '../../service/operaciones-pago-prestamo.service';
import { PrestamoService } from '../../service/prestamo.service';
import { ComponentesPagados, SaldoPrestamoService } from '../../service/saldo-prestamo.service';
import { TipoAporteService } from '../../service/tipo-aporte.service';
import { VigenciaContratoService } from '../../service/vigencia-contrato.service';
import { enviarConOmisionDeDuplicado } from '../../util/omision-cobro-duplicado';
import { SolicitudRegistroCobro, ResultadoRegistroCobro } from '../../model/cobros/cobro-credito';
import { DecisionExcedente, TipoAporteExcedente } from '../../model/cobros/destino-excedente';

/**
 * Los tipos de aporte del socio que esta pantalla puede cobrar (docs/crd/
 * API-COBRO-APORTE-PENSION-COMPLEMENTARIA.md §5 y API-COBROS-APORTES-RETIRO-VOLUNTARIO.md §3). NO
 * incluye `'prestamo'`: eso es `CuentaKey`, que además cubre la fila de préstamo de la tabla.
 */
type ClaveAporteSocio = 'cesantia' | 'jubilacion' | 'cesantiaRV' | 'jubilacionRV' | 'pension';
type CuentaKey = 'prestamo' | ClaveAporteSocio;
/** Cuentas de las que se puede debitar el pago de un préstamo (la pensión no). */
type ClaveOrigenAporte = Exclude<ClaveAporteSocio, 'pension'>;

const CLAVES_APORTE_SOCIO: ClaveAporteSocio[] = ['cesantia', 'jubilacion', 'cesantiaRV', 'jubilacionRV', 'pension'];
const CLAVES_CUENTA: CuentaKey[] = ['prestamo', ...CLAVES_APORTE_SOCIO];
const CLAVES_ORIGEN_APORTE: ClaveOrigenAporte[] = ['cesantia', 'jubilacion', 'cesantiaRV', 'jubilacionRV'];
/** Se resuelven por id, nunca por nombre: «jubila» agarraba el 22 y «cesant» el 12 RENDIMIENTO CESANTIA. */
const ID_TIPO_POR_CLAVE: Record<ClaveOrigenAporte, number> = {
  cesantia: ID_TIPO_APORTE.CESANTIA,
  jubilacion: ID_TIPO_APORTE.JUBILACION,
  cesantiaRV: ID_TIPO_APORTE.CESANTIA_RETIRO_VOLUNTARIO,
  jubilacionRV: ID_TIPO_APORTE.JUBILACION_RETIRO_VOLUNTARIO,
};
type MetodoPago = 'debito' | 'transferencia' | 'deposito';

/** §4 de `docs/crd/API-VALOR-MENSUAL-APORTE-COBROS-PERSONALES.md`: "no se sabe" no puede verse igual que "0". */
type EstadoValorAporte = 'ENCONTRADO' | 'SIN_VIGENCIA' | 'SIN_CONTRATO' | 'NO_DISPONIBLE';

interface ValorMensualAporte {
  estado: EstadoValorAporte;
  /** Solo tiene sentido cuando `estado === 'ENCONTRADO'`; en el resto queda en 0 y no se muestra. */
  monto: number;
}

interface AsignacionCuota {
  cuota: DetallePrestamo;
  /** Cuánto de lo asignado caería sobre esta cuota (0 en las ya liquidadas). */
  aplicado: number;
  /** Pendiente de la cuota con la mora a la fecha de pago. `null` mientras no se haya podido calcular. */
  pendiente: number | null;
  /** Estado real de la cuota en la base (DTPRESTD). */
  estadoCuota: number | null;
  /** La cuota ya está liquidada: PAGADA (4) o CANCELADA_ANTICIPADA (7). */
  liquidada: boolean;
  /** Es la primera cuota no liquidada: la que el backend cobra a continuación. */
  esProxima: boolean;
  /** Efecto previsto del monto asignado sobre las cuotas que siguen pendientes. */
  resultado: 'cubierta' | 'parcial' | 'pendiente' | 'sin-saldo' | 'sin-calcular';
}

/** Qué muestra la franja de puesta al día. */
type EstadoFranja = 'oculta' | 'calculando' | 'error' | 'al-dia' | 'debe';

/** Último instante del último día del mes de `fecha` (23:59:59.999). */
function finDeMes(fecha: Date): Date {
  return new Date(fecha.getFullYear(), fecha.getMonth() + 1, 0, 23, 59, 59, 999);
}

@Component({
  selector: 'app-cobros-personales',
  standalone: true,
  imports: [CommonModule, FormsModule, MaterialFormModule],
  templateUrl: './cobros-personales.component.html',
  styleUrl: './cobros-personales.component.scss',
})
export class CobrosPersonalesComponent implements OnDestroy {
  private topObserver?: IntersectionObserver;
  private confirmObserver?: IntersectionObserver;
  private topEnVista = true;
  private confirmEnVista = false;
  mostrarIndicadorFlotante = signal(false);

  /**
   * Destino elegible del excedente (docs/crd/API-DESTINO-EXCEDENTE-COBROS.md). Apagado por defecto: con `false`, o si la
   * consulta falla, la pantalla y la solicitud quedan idénticas a las de siempre.
   */
  destinoExcedenteActivo = signal(false);

  constructor() {
    this.cobroCreditoService.destinoExcedenteHabilitado().subscribe((h) => {
      this.destinoExcedenteActivo.set(h === true);
      if (h === null) {
        this.snackBar.open('No se pudo consultar si el destino del excedente está habilitado: se usa el comportamiento de siempre.', 'Cerrar', { duration: 6000 });
      }
    });
    // El indicador flotante solo tiene sentido una vez que la sección del participante
    // (con el campo de monto total y la confirmación) está renderizada en el DOM.
    effect(() => {
      if (this.entidadSeleccionada()) {
        setTimeout(() => this.configurarObservadoresScroll(), 0);
      } else {
        this.desconectarObservadoresScroll();
        this.mostrarIndicadorFlotante.set(false);
      }
    });
  }

  ngOnDestroy(): void {
    this.desconectarObservadoresScroll();
  }

  private configurarObservadoresScroll(): void {
    this.desconectarObservadoresScroll();
    const indicadorSuperior = document.getElementById('cp-indicador-superior');
    const botonConfirmar = document.getElementById('cp-boton-confirmar');
    if (!indicadorSuperior || !botonConfirmar) return;

    this.topObserver = new IntersectionObserver(([entry]) => {
      this.topEnVista = entry.isIntersecting;
      this.mostrarIndicadorFlotante.set(!this.topEnVista && !this.confirmEnVista);
    });
    this.topObserver.observe(indicadorSuperior);

    this.confirmObserver = new IntersectionObserver(([entry]) => {
      this.confirmEnVista = entry.isIntersecting;
      this.mostrarIndicadorFlotante.set(!this.topEnVista && !this.confirmEnVista);
    });
    this.confirmObserver.observe(botonConfirmar);
  }

  private desconectarObservadoresScroll(): void {
    this.topObserver?.disconnect();
    this.confirmObserver?.disconnect();
  }

  private entidadService = inject(EntidadService);
  private prestamoService = inject(PrestamoService);
  private detallePrestamoService = inject(DetallePrestamoService);
  private pagoPrestamoService = inject(PagoPrestamoService);
  private vigenciaContratoService = inject(VigenciaContratoService);
  private cuentaBancariaService = inject(CuentaBancariaService);
  private operaciones = inject(OperacionesPagoPrestamoService);
  private cobroCreditoService = inject(CobroCreditoService);
  private saldoPrestamo = inject(SaldoPrestamoService);
  private funcionesDatos = inject(FuncionesDatosService);
  private comprobantes = inject(ComprobanteCobroService);
  private tipoAporteService = inject(TipoAporteService);
  private snackBar = inject(MatSnackBar);
  private permisosService = inject(PermisosService);
  private dialog = inject(MatDialog);

  // ---- búsqueda ----
  criterioIdentificacion = '';
  criterioRolPetro = '';
  criterioIdPrestamoAsoprep = '';
  criterioNombre = '';
  buscando = signal(false);
  resultados = signal<Entidad[]>([]);
  mostrandoResultados = signal(false);
  entidadSeleccionada = signal<Entidad | null>(null);

  // ---- datos del participante seleccionado ----
  cargandoPrestamos = signal(false);
  cargandoDatos = computed(() => this.cargandoPrestamos() || this.cargandoSaldos() || this.cargandoPagos());
  /** Todos los préstamos del partícipe que admiten operaciones de pago (idEstado no terminal). */
  prestamosOperables = signal<Prestamo[]>([]);
  prestamoVigente = signal<Prestamo | null>(null);
  /**
   * Tabla de amortización COMPLETA por préstamo (todas las cuotas, pagadas incluidas), indexada por
   * `Prestamo.codigo`. Se necesita entera —y no solo las cuotas con saldo— por dos motivos: para
   * mostrar el estado real de cada cuota y para recalcular los saldos vigentes del crédito, que en
   * PRST están desactualizados (ver `saldoCapitalPrestamo`).
   */
  cuotasPorPrestamo = signal<Record<number, DetallePrestamo[]>>({});
  /** Contrato ACTIVO de la entidad con su historial de vigencias. Ver `valorMensualPorTipo`. */
  private contratoEntidad = signal<ContratoPorEntidadDTO | null>(null);
  /** La consulta de `porEntidad` falló o devolvió un cuerpo vacío por el fallback de `handleError`. */
  private consultaContratoFallo = signal(false);
  cuentasBancarias = signal<CuentaBancaria[]>([]);

  /**
   * Lo realmente cobrado a cada cuota, acumulado desde CRD.PGPR y indexado por `DetallePrestamo.codigo`
   * (los códigos de cuota son únicos, así que un solo mapa sirve para todos los créditos del socio).
   *
   * Es la fuente de verdad de los pagos, igual que en `MotorPagoPrestamoServiceImpl.calcularSaldosRealesCuota()`.
   * Las columnas «pagado» de DTPR NO sirven para esto: en los créditos migrados de Petrocomercial
   * vienen precargadas con el propio valor programado de la cuota (DTPRCPPG = DTPRCPTL, etc.) y
   * DTPRSLDO en 0, incluso en cuotas que vencen dentro de varios años y no ha pagado nadie. Leerlas
   * como si fueran pagos hacía que la pantalla diera por cubiertas cuotas que el socio debe.
   */
  private pagosPorCuota = signal<Record<number, ComponentesPagados>>({});
  /**
   * Códigos de préstamo cuyos pagos ya llegaron. Hace falta distinguir «este crédito no tiene pagos»
   * de «los pagos todavía no llegaron»: la primera situación significa que se debe la cuota completa,
   * y afirmarlo mientras la consulta está en vuelo mostraría una deuda inventada.
   */
  private prestamosConPagos = signal<number[]>([]);
  cargandoPagos = signal(false);

  /** Cuotas del préstamo seleccionado, en orden de número de cuota. */
  cuotasPrestamo = computed<DetallePrestamo[]>(() => {
    const codigo = this.prestamoVigente()?.codigo;
    return codigo == null ? [] : (this.cuotasPorPrestamo()[codigo] ?? []);
  });

  /** Las que el backend todavía puede cobrar: estado distinto de PAGADA (4) y CANCELADA_ANTICIPADA (7). */
  cuotasPendientes = computed(() => this.cuotasPrestamo().filter((c) => !this.esCuotaLiquidada(c)));

  /** La cuota que se cobra a continuación: la primera no liquidada, igual que el motor de pagos. */
  proximaCuota = computed<DetallePrestamo | null>(() => this.cuotasPendientes()[0] ?? null);

  cuotasLiquidadas = computed(() => this.cuotasPrestamo().length - this.cuotasPendientes().length);

  // ---- lo pendiente con la mora a la fecha de pago ----

  /**
   * ¿Ya llegaron la tabla de amortización y los pagos del crédito seleccionado? Sin ambas cosas no se
   * pueden reconstruir el saldo de capital ni el de tabla. Lo pendiente (franja, saldo total, cuotas) NO
   * sale de acá: lo calcula el backend (ver `pendientes`).
   */
  hayTablaAmortizacion = computed(
    () => this.cuotasPrestamo().length > 0 && this.pagosCargadosDe(this.prestamoVigente())
  );

  /**
   * Una consulta por cada crédito operable, no solo el seleccionado: los chips muestran el saldo de
   * todos y el diálogo del excedente necesita lo exigible de cada préstamo incluido en el cobro.
   */
  private pendientes = pendientesALaFecha(
    computed(() => this.prestamosOperables().map((p) => p.codigo)),
    () => this.fechaPago(),
  );

  private pendienteVigente = computed(() => {
    const prestamo = this.prestamoVigente();
    return prestamo ? this.pendientes.de(prestamo.codigo) : null;
  });

  private datosPendiente = computed(() => {
    const e = this.pendienteVigente();
    return e?.tipo === 'ok' ? e.datos : null;
  });

  /** La cuota que se cobra a continuación: la primera pendiente con saldo a la fecha de pago. */
  proximaACobrar = computed<DetallePrestamo | null>(() => {
    const e = this.pendienteVigente();
    if (e?.tipo !== 'ok') return this.proximaCuota();
    return this.cuotasPendientes().find((c) => (e.porCuota.get(c.codigo) ?? 0) > 0.004) ?? null;
  });

  estadoFranja = computed<EstadoFranja>(() => {
    const e = this.pendienteVigente();
    if (!e) return 'oculta';
    if (e.tipo !== 'ok') return e.tipo;
    if (e.datos.alDiaHastaFinDeMes > 0.004 || e.datos.vencidoAntesDelMes > 0.004) return 'debe';
    // Sin ninguna cuota, ni pendiente ni liquidada, no hay tabla de amortización: no se afirma «al día».
    return e.datos.cuotas.length || this.cuotasPrestamo().length ? 'al-dia' : 'oculta';
  });

  errorPendiente = computed(() => {
    const e = this.pendienteVigente();
    return e?.tipo === 'error' ? e.mensaje : null;
  });

  fechaPendienteDate = computed(() => this.funcionesDatos.convertirFechaDesdeBackend(this.pendientes.fecha()));
  /** Último día del mes de la fecha consultada: hasta ahí llega lo exigible, cuota de ese mes incluida. */
  finMesPendiente = computed(() => {
    const fecha = this.fechaPendienteDate();
    return fecha ? finDeMes(fecha) : null;
  });

  valorPonerseAlDia = computed(() => this.datosPendiente()?.alDiaHastaFinDeMes ?? 0);
  valorVencido = computed(() => this.datosPendiente()?.vencidoAntesDelMes ?? 0);
  enMora = computed(() => this.valorVencido() > 0.004);

  /** Solo para el texto de la franja (cantidad de cuotas). Los montos son los totales del backend. */
  cuotasHastaMesPendiente = computed<PendienteCuotaALaFecha[]>(() => {
    const fin = this.operaciones.formatearFecha(this.finMesPendiente());
    if (!fin) return [];
    return (this.datosPendiente()?.cuotas ?? []).filter(
      (c) => c.fechaVencimiento != null && c.fechaVencimiento <= fin && c.total > 0.004
    );
  });

  cuotasVencidas = computed<PendienteCuotaALaFecha[]>(() => {
    const inicioMes = `${this.pendientes.fecha().slice(0, -2)}01`;
    return this.cuotasHastaMesPendiente().filter((c) => (c.fechaVencimiento as string) < inicioMes);
  });

  /** Vencimiento de la cuota vencida más antigua: desde cuándo arrastra la mora. */
  moraDesde = computed<Date | null>(() => {
    const fechas = this.cuotasVencidas().map((c) => c.fechaVencimiento as string).sort();
    return fechas.length ? this.funcionesDatos.convertirFechaDesdeBackend(fechas[0]) : null;
  });

  reintentarPendiente(): void {
    this.pendientes.recargar();
  }

  /** Saldos reales por tipo de aporte, agregados por la base de datos. */
  saldosAporte = signal<SaldoAporte[]>([]);
  cargandoSaldos = signal(false);

  saldoCesantia = computed(() => this.saldoPorTipo(ID_TIPO_APORTE.CESANTIA));
  saldoJubilacion = computed(() => this.saldoPorTipo(ID_TIPO_APORTE.JUBILACION));
  saldoCesantiaRV = computed(() => this.saldoPorTipo(ID_TIPO_APORTE.CESANTIA_RETIRO_VOLUNTARIO));
  saldoJubilacionRV = computed(() => this.saldoPorTipo(ID_TIPO_APORTE.JUBILACION_RETIRO_VOLUNTARIO));
  /** Las filas de retiro voluntario solo existen si el socio tiene ese tipo, aunque su saldo sea 0. */
  tieneCesantiaRV = computed(() => this.tieneTipoAporte(ID_TIPO_APORTE.CESANTIA_RETIRO_VOLUNTARIO));
  tieneJubilacionRV = computed(() => this.tieneTipoAporte(ID_TIPO_APORTE.JUBILACION_RETIRO_VOLUNTARIO));
  /**
   * `'pension'` no matchea ningún otro nombre del catálogo de 25 tipos de aporte (verificado
   * contra `docs/crd/MAPEO-CUENTAS-TIPO-APORTE.md` §3: el único con "pensión" en el nombre es el
   * 23 PENSION COMPLEMENTARIA) — sin ambigüedad, no hace falta un fragmento más específico.
   */
  saldoPension = computed(() => this.saldoPorNombre('pension'));
  valorMensualCesantia = computed<ValorMensualAporte>(() => this.valorMensualPorTipo(ID_TIPO_APORTE.CESANTIA));
  valorMensualJubilacion = computed<ValorMensualAporte>(() => this.valorMensualPorTipo(ID_TIPO_APORTE.JUBILACION));

  /**
   * Fila de "Pensión complementaria" en la tabla de cuentas: solo existe para partícipes
   * JUBILADO_COMPLEMENTARIO (alterno 3), decisión 3 del §2 del contrato — no deshabilitada,
   * ausente. `idEstado` ya viene poblado en `entidadSeleccionada()` por `EntidadService`, igual
   * que lo usa `jubilar-participe.component.ts`: no hace falta una consulta nueva.
   */
  puedeCobrarPension = computed(
    () => this.entidadSeleccionada()?.idEstado === CodigoEstadoParticipe.JUBILADO_COMPLEMENTARIO
  );

  /**
   * §2 del contrato: la vigencia que rige es la de ese tipo de aporte con estado ACTIVO cuyo rango
   * cubre el último día del mes en curso; si hay más de una, la de `fechaInicio` mayor. NO se usa
   * `montoCesantia`/`montoJubilacion` del DTO: es el espejo de la vigencia ABIERTA, que puede
   * arrancar en un mes futuro y todavía no regir (§3 del contrato).
   */
  private valorMensualPorTipo(idTipoAporte: number): ValorMensualAporte {
    if (this.consultaContratoFallo()) return { estado: 'NO_DISPONIBLE', monto: 0 };
    const contrato = this.contratoEntidad();
    if (!contrato || contrato.idContrato == null) return { estado: 'SIN_CONTRATO', monto: 0 };

    const fechaRef = this.fechaRefFinDeMes();
    const vigente = (contrato.vigencias ?? [])
      .filter((v) => v.idTipoAporte === idTipoAporte && v.estado === 1)
      .filter((v) => this.aTexto(v.fechaInicio) <= fechaRef && (v.fechaFin === null || this.aTexto(v.fechaFin) >= fechaRef))
      .sort((a, b) => (this.aTexto(a.fechaInicio) < this.aTexto(b.fechaInicio) ? 1 : -1))[0];

    return vigente ? { estado: 'ENCONTRADO', monto: vigente.monto } : { estado: 'SIN_VIGENCIA', monto: 0 };
  }

  /** Último día del mes en curso, como texto `yyyy-MM-dd` — misma fechaRef que usa la generación Petro. */
  private fechaRefFinDeMes(): string {
    const ultimoDia = new Date(this.hoy.getFullYear(), this.hoy.getMonth() + 1, 0);
    const y = ultimoDia.getFullYear();
    const m = String(ultimoDia.getMonth() + 1).padStart(2, '0');
    const d = String(ultimoDia.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  /** Copiado de `contrato-edit.component.ts` (~255-261): `fechaInicio`/`fechaFin` llegan como texto o `[y,m,d]`. */
  private aTexto(fecha: string | number[]): string {
    if (Array.isArray(fecha)) {
      const [y, m, d] = fecha;
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return fecha;
  }

  /** Texto de la columna «Valor mensual»: nunca `0,00` cuando no hay dato real (§4 del contrato). */
  textoValorMensual(v: ValorMensualAporte): string {
    switch (v.estado) {
      case 'ENCONTRADO':
        return this.formatMoneda(v.monto);
      case 'SIN_VIGENCIA':
        return 'Sin vigencia';
      case 'SIN_CONTRATO':
        return 'Sin contrato';
      case 'NO_DISPONIBLE':
        return 'No disponible';
    }
  }

  /**
   * Saldo total y saldo de capital VIGENTES del préstamo seleccionado.
   *
   * No se leen de PRST (`saldoTotal` / `saldoCapital`): esas dos columnas solo las reescribe el
   * proceso de carga del archivo de Petrocomercial, así que entre cargas quedan congeladas. El total
   * lo calcula el backend con la mora a la fecha de pago; el capital se reconstruye desde la tabla de
   * amortización y los pagos, sumando sobre las cuotas no liquidadas.
   */
  saldoTotalPrestamo = computed(() => this.saldoTotalDe(this.prestamoVigente()));
  saldoCapitalPrestamo = computed(() => this.saldoCapitalDe(this.prestamoVigente()));

  /**
   * Saldo de capital tal como lo muestra la tabla de amortización: el `DTPRSLCP` de la mínima
   * cuota no pagada ni cancelada anticipada (`proximaCuota()`), sin sumar nada más.
   *
   * Es un número distinto a propósito de `saldoCapitalPrestamo()` (pedido 6, decidido por el
   * usuario): `saldoCapitalPrestamo()` es lo que falta pagar para cancelar el crédito HOY,
   * cuota en curso incluida — el capital pendiente sumado de TODAS las cuotas no liquidadas.
   * `DTPRSLCP` es, en cambio, el saldo que queda DESPUÉS de cubrir la cuota en curso: el número
   * que trae el cronograma impreso y el que el usuario tiene en la cabeza al mirar la tabla.
   * `null` cuando no hay ninguna cuota pendiente (crédito liquidado) — no hay "saldo en tabla"
   * que mostrar.
   */
  saldoTablaAmortizacion = computed<number | null>(() => this.proximaCuota()?.saldoCapital ?? null);

  /**
   * Valor de la cuota que se cobra a continuación, tomado del campo `total` de la cuota. Solo si no
   * hay tabla de amortización se cae a `Prestamo.valorCuota`, que no incluye desgravamen ni seguro.
   */
  valorCuotaPrestamo = computed(() => {
    const proxima = this.proximaCuota() ?? this.cuotasPrestamo()[0] ?? null;
    return proxima ? this.valorCuotaDe(proxima) : (this.prestamoVigente()?.valorCuota ?? 0);
  });

  estadoPrestamoTexto = computed(() => {
    const idEstado = this.prestamoVigente()?.idEstado;
    if (idEstado == null) return '—';
    return this.nombreEstadoPrestamo(Number(idEstado));
  });

  /** Nombre de un estado de préstamo por su código, para pantallas que no tienen un `Prestamo` a mano. */
  nombreEstadoPrestamo(idEstado: number): string {
    return NOMBRE_ESTADO_PRESTAMO[idEstado] ?? `Estado ${idEstado}`;
  }

  // ---- monto del pago y asignación por cuenta ----
  montoTotalTexto = signal('$0.00');
  montoTotal = computed(() => this.parseMoneda(this.montoTotalTexto()));

  cuentaChecked: Record<CuentaKey, boolean> = this.cuentasChecked();
  cuentaMontoTexto: Record<CuentaKey, string> = this.cuentasMontoTexto();
  cuentaMontoVersion = signal(0); // se incrementa para forzar recomputo de los `computed` de abajo

  detallePrestamoAbierto = signal(false);

  /** Asignado en TODA la operación: todos los préstamos incluidos (uno o varios) + aportes del socio. */
  asignado = computed(() => +(this.montoTotalPrestamosIncluidos() + this.montoAportesSocio()).toFixed(2));
  restante = computed(() => +(this.montoTotal() - this.asignado()).toFixed(2));
  completamenteAsignado = computed(() => Math.abs(this.restante()) < 0.005);

  montoPrestamo = computed(() => {
    this.cuentaMontoVersion();
    return this.cuentaChecked.prestamo ? this.parseMoneda(this.cuentaMontoTexto.prestamo) : 0;
  });

  /**
   * Total asignado a las cuentas de aportes del socio (cesantía, jubilación, retiro voluntario, pensión): un aporte del socio a sus propias cuentas, que se registra
   * con `POST /aprt/registrarAporte` (una llamada por tipo). No es un pago de préstamo.
   */
  montoAportesSocio = computed(() => {
    this.cuentaMontoVersion();
    return +CLAVES_APORTE_SOCIO
      .filter((k) => this.cuentaChecked[k])
      .reduce((s, k) => s + this.parseMoneda(this.cuentaMontoTexto[k]), 0)
      .toFixed(2);
  });

  /**
   * Detalle de cuotas del crédito. Se calcula aunque la fila del préstamo no esté marcada: el
   * detalle también sirve para consultar el estado de las cuotas sin estar cobrando nada.
   */
  asignacionesPrestamo = computed<AsignacionCuota[]>(() => {
    this.cuentaMontoVersion();
    const monto = this.cuentaChecked.prestamo ? this.parseMoneda(this.cuentaMontoTexto.prestamo) : 0;
    return this.calcularAsignacionPrestamo(monto);
  });

  /**
   * Las cuotas ya liquidadas se ocultan por defecto: hay créditos de más de 100 cuotas y el usuario
   * trabaja siempre sobre las últimas, así que arrancar con todas obliga a bajar media pantalla
   * antes de llegar a la que interesa. El resumen de arriba sigue diciendo cuántas hay.
   */
  ocultarCuotasPagadas = signal(true);

  /** Lo que se pinta en la tabla de detalle; el reparto se calcula igual sobre todas las cuotas. */
  asignacionesVisibles = computed<AsignacionCuota[]>(() =>
    this.ocultarCuotasPagadas()
      ? this.asignacionesPrestamo().filter((a) => !a.liquidada)
      : this.asignacionesPrestamo()
  );

  coberturaCesantia = computed(() => {
    this.cuentaMontoVersion();
    if (!this.cuentaChecked.cesantia) return null;
    const v = this.valorMensualCesantia();
    return this.calcularCoberturaAporte(this.parseMoneda(this.cuentaMontoTexto.cesantia), v.estado === 'ENCONTRADO' ? v.monto : 0);
  });
  coberturaJubilacion = computed(() => {
    this.cuentaMontoVersion();
    if (!this.cuentaChecked.jubilacion) return null;
    const v = this.valorMensualJubilacion();
    return this.calcularCoberturaAporte(this.parseMoneda(this.cuentaMontoTexto.jubilacion), v.estado === 'ENCONTRADO' ? v.monto : 0);
  });

  // ---- método de pago ----
  metodoPago = signal<MetodoPago>('transferencia');
  cuentaOrigenAporte = signal<ClaveOrigenAporte>('cesantia');

  /** Cuentas de las que se puede debitar: solo las que el socio tiene con saldo mayor a cero. */
  opcionesOrigenAporte = computed(() =>
    CLAVES_ORIGEN_APORTE.map((clave) => ({
      clave,
      nombre: this.nombreAporte(ID_TIPO_POR_CLAVE[clave], clave),
      saldo: this.saldoDeClave(clave),
    })).filter((o) => o.saldo > 0.004)
  );
  /** La elegida si sigue ofrecida; si no (cambió el socio o su saldo), la primera disponible. */
  cuentaOrigenEfectiva = computed<ClaveOrigenAporte | null>(() => {
    const opciones = this.opcionesOrigenAporte();
    const elegida = this.cuentaOrigenAporte();
    return opciones.some((o) => o.clave === elegida) ? elegida : (opciones[0]?.clave ?? null);
  });
  cuentaAsopropDestino = signal<CuentaBancaria | null>(null);
  /**
   * Referencia y fecha son signals —y no campos planos como la observación— porque `puedeConfirmar`
   * es un `computed` que los evalúa: con un campo plano el cálculo no se volvería a ejecutar al
   * teclearlos y el botón de confirmar quedaría deshabilitado con todo ya lleno.
   */
  numeroReferencia = signal('');
  fechaPago = signal<Date | null>(new Date());
  /**
   * Fecha de afectación contable (docs/crd/API-FECHA-AFECTACION-COBRO.md, 2026-10-05), por defecto
   * hoy. Solo aplica con `requiereComprobante()` (transferencia/depósito, vía CBCR): el débito de
   * cuenta de aportes usa `pagarConAportes`, que no pasa por CBCR y no tiene este campo.
   */
  fechaAfectacion = signal<Date | null>(new Date());
  observacion = '';
  archivoComprobante = signal<File | null>(null);
  readonly hoy = new Date();

  registrando = signal(false);
  errorOperacion = signal<string | null>(null);
  errorCodigo = signal<string | null>(null);

  saldoAporteOrigen = computed(() => {
    const c = this.cuentaOrigenEfectiva();
    return c ? this.saldoDeClave(c) : 0;
  });
  /** En débito solo sale de aportes la parte destinada al préstamo. */
  saldoDebitoInsuficiente = computed(
    () => this.metodoPago() === 'debito' && this.montoPrestamo() > this.saldoAporteOrigen() + 0.004
  );

  prestamoAdmiteOperaciones = computed(() => admiteOperaciones(this.prestamoVigente()?.idEstado));

  /**
   * Transferencia y depósito son dinero que entró por fuera del sistema: exigen la cuenta de ASOPREP
   * en la que se recibió y el comprobante que presentó el socio. El débito, en cambio, sale del saldo
   * de aportes que el propio sistema lleva, así que no tiene ningún respaldo externo que adjuntar.
   */
  requiereComprobante = computed(() => this.metodoPago() !== 'debito');

  /** La fecha del pago es parte del registro del cobro: tiene que estar y no puede ser futura. */
  fechaValida = computed(() => {
    const fecha = this.fechaPago();
    if (!fecha || isNaN(fecha.getTime())) return false;
    const limite = new Date(this.hoy);
    limite.setHours(23, 59, 59, 999);
    return fecha.getTime() <= limite.getTime();
  });

  /** Solo se exige con comprobante (transferencia/depósito, vía CBCR): el débito no tiene este campo. */
  fechaAfectacionValida = computed(
    () => !this.requiereComprobante() || this.cobroCreditoService.fechaAfectacionValida(this.fechaAfectacion(), this.fechaPago())
  );

  /** Aviso del §3.1: la mora que se generó después del pago real se elimina al recalcular. */
  esPagoTardio = computed(() => this.requiereComprobante() && this.cobroCreditoService.esPagoTardio(this.fechaPago()));

  /** ¿El cobro incluye al menos un préstamo? Uno o varios, da igual: `prestamosIncluidos()` cubre ambos. */
  cobraPrestamo = computed(() => this.prestamosIncluidos().length > 0);

  /** Préstamos incluidos que NO admiten operaciones de pago (estado terminal). Para `motivosNoConfirmar`. */
  private prestamosNoAdmitenOperaciones = computed(() =>
    this.prestamosIncluidos().filter((item) => !admiteOperaciones(item.prestamo.idEstado))
  );

  /**
   * Qué falta para poder confirmar. Es la lista que se muestra junto al botón: un botón de cobro
   * deshabilitado sin explicación obliga al usuario a adivinar cuál de las cinco condiciones no se
   * cumple, y varias (el reparto por centavos, el estado del préstamo) no son evidentes en pantalla.
   *
   * `puedeConfirmar` se deriva de acá para que no puedan quedar desalineados: si la lista está
   * vacía, se puede confirmar.
   */
  motivosNoConfirmar = computed<string[]>(() => {
    if (this.registrando()) return ['Registrando el cobro…'];

    const motivos: string[] = [];

    if (!this.cobraPrestamo() && this.montoAportesSocio() <= 0.004) {
      motivos.push('Cargue un monto mayor a cero en al menos un préstamo o en una cuenta de aportes.');
    }
    const noAdmiten = this.prestamosNoAdmitenOperaciones();
    if (noAdmiten.length === 1) {
      const p = noAdmiten[0].prestamo;
      motivos.push(`El préstamo #${p.idAsoprep} está en estado «${this.nombreEstadoPrestamo(Number(p.idEstado))}» y no admite operaciones de pago.`);
    } else if (noAdmiten.length > 1) {
      motivos.push(`${noAdmiten.length} de los préstamos incluidos no admiten operaciones de pago: revise sus estados.`);
    }
    if (this.metodoPago() === 'debito' && this.prestamosIncluidos().length > 1) {
      motivos.push('El débito de cuenta de aportes no está disponible para cobrar varios préstamos juntos: use transferencia o depósito.');
    }
    if (!this.completamenteAsignado()) {
      const restante = this.restante();
      motivos.push(
        restante > 0
          ? `Falta asignar ${this.formatMoneda(restante)} de los ${this.formatMoneda(this.montoTotal())} del monto del pago.`
          : `Hay ${this.formatMoneda(-restante)} asignados de más sobre el monto del pago: ajuste los montos.`
      );
    }
    if (this.saldoDebitoInsuficiente()) {
      motivos.push('El monto destinado al préstamo supera el saldo disponible en la cuenta de aportes de origen.');
    }

    if (!this.fechaValida()) {
      motivos.push('Indique la fecha del pago: no puede quedar vacía ni ser posterior a hoy.');
    }

    if (this.fechaValida() && !this.fechaAfectacionValida()) {
      motivos.push('La fecha de afectación contable no puede ser anterior a la fecha de pago ni posterior a hoy.');
    }

    const motivoExigible = this.motivoExigibleSinCalcular();
    if (motivoExigible) motivos.push(motivoExigible);

    if (this.requiereComprobante()) {
      if (!this.cuentaAsopropDestino()) {
        motivos.push('Seleccione la cuenta de ASOPREP a la que ingresó el dinero.');
      }
      if (!this.numeroReferencia().trim()) {
        motivos.push('Ingrese el número de referencia de la transferencia o depósito.');
      }
      if (!this.archivoComprobante()) {
        motivos.push('Adjunte el comprobante de respaldo (PDF o imagen).');
      }
    } else if (!this.cuentaOrigenEfectiva()) {
      motivos.push('Seleccione la cuenta de aportes de la que se debita el pago.');
    }

    return motivos;
  });

  puedeConfirmar = computed(() => this.motivosNoConfirmar().length === 0);

  // ================= búsqueda =================

  buscar(): void {
    const criterios: DatosBusqueda[] = [];

    if (this.criterioIdentificacion.trim()) {
      const c = new DatosBusqueda();
      c.asignaUnCampoSinTrunc(TipoDatosBusqueda.STRING, 'numeroIdentificacion', this.criterioIdentificacion.trim(), TipoComandosBusqueda.IGUAL);
      criterios.push(c);
    } else if (this.criterioRolPetro.trim()) {
      const c = new DatosBusqueda();
      c.asignaUnCampoSinTrunc(TipoDatosBusqueda.LONG, 'rolPetroComercial', this.criterioRolPetro.trim(), TipoComandosBusqueda.IGUAL);
      criterios.push(c);
    } else if (this.criterioIdPrestamoAsoprep.trim()) {
      this.buscarPorPrestamoAsoprep(this.criterioIdPrestamoAsoprep.trim());
      return;
    } else if (this.criterioNombre.trim()) {
      const c = new DatosBusqueda();
      c.asignaUnCampoSinTrunc(TipoDatosBusqueda.STRING, 'razonSocial', this.criterioNombre.trim(), TipoComandosBusqueda.LIKE);
      criterios.push(c);
    } else {
      this.snackBar.open('Ingrese al menos un criterio de búsqueda.', 'Cerrar', { duration: 3000 });
      return;
    }

    this.buscando.set(true);
    this.entidadService.selectByCriteria(criterios).subscribe({
      next: (entidades) => {
        this.buscando.set(false);
        this.resultados.set(entidades ?? []);
        this.mostrandoResultados.set(true);
        this.entidadSeleccionada.set(null);
        if (!entidades || entidades.length === 0) {
          this.snackBar.open('No se encontraron coincidencias.', 'Cerrar', { duration: 3000 });
        }
      },
      error: () => {
        this.buscando.set(false);
        this.snackBar.open('Ocurrió un error al buscar. Intente nuevamente.', 'Cerrar', { duration: 4000 });
      },
    });
  }

  // Busca por el ID de préstamo del sistema ASOPREP (Prestamo.idAsoprep) en lugar de un campo
  // propio de Entidad, y resuelve a la(s) entidad(es) dueñas del préstamo encontrado.
  private buscarPorPrestamoAsoprep(idAsoprep: string): void {
    const c = new DatosBusqueda();
    c.asignaUnCampoSinTrunc(TipoDatosBusqueda.LONG, 'idAsoprep', idAsoprep, TipoComandosBusqueda.IGUAL);

    this.buscando.set(true);
    this.prestamoService.selectByCriteria([c]).subscribe({
      next: (prestamos) => {
        this.buscando.set(false);
        const entidades: Entidad[] = [];
        const codigosVistos = new Set<number>();
        for (const p of prestamos ?? []) {
          if (p.entidad && !codigosVistos.has(p.entidad.codigo)) {
            codigosVistos.add(p.entidad.codigo);
            entidades.push(p.entidad);
          }
        }
        this.resultados.set(entidades);
        this.mostrandoResultados.set(true);
        this.entidadSeleccionada.set(null);
        if (entidades.length === 0) {
          this.snackBar.open('No se encontraron coincidencias.', 'Cerrar', { duration: 3000 });
        }
      },
      error: () => {
        this.buscando.set(false);
        this.snackBar.open('Ocurrió un error al buscar. Intente nuevamente.', 'Cerrar', { duration: 4000 });
      },
    });
  }

  /**
   * Deja la pantalla como recién abierta: criterios en blanco, sin resultados y sin partícipe
   * seleccionado, para arrancar una búsqueda nueva sin tener que borrar campo por campo.
   */
  limpiarBusqueda(): void {
    this.criterioIdentificacion = '';
    this.criterioRolPetro = '';
    this.criterioIdPrestamoAsoprep = '';
    this.criterioNombre = '';
    // Si una confirmación anterior quedó a medias, el flag dejaría el botón deshabilitado para siempre.
    this.registrando.set(false);
    this.resultados.set([]);
    this.mostrandoResultados.set(false);
    this.entidadSeleccionada.set(null);
    this.prestamosOperables.set([]);
    this.prestamoVigente.set(null);
    this.cuotasPorPrestamo.set({});
    this.pagosPorCuota.set({});
    this.prestamosConPagos.set([]);
    this.saldosAporte.set([]);
    this.contratoEntidad.set(null);
    this.consultaContratoFallo.set(false);
    this.resetAsignacion();
    this.montoTotalTexto.set('$0.00');
    this.numeroReferencia.set('');
    this.observacion = '';
    this.fechaPago.set(new Date());
    this.fechaAfectacion.set(new Date());
    this.archivoComprobante.set(null);
  }

  seleccionarEntidad(entidad: Entidad): void {
    this.entidadSeleccionada.set(entidad);
    this.mostrandoResultados.set(false);
    this.registrando.set(false);
    this.resetAsignacion();
    this.cargarDatosParticipante(entidad);
  }

  volverABuscar(): void {
    this.mostrandoResultados.set(true);
    this.entidadSeleccionada.set(null);
  }

  private cargarDatosParticipante(entidad: Entidad): void {
    this.prestamosOperables.set([]);
    this.prestamoVigente.set(null);
    this.cuotasPorPrestamo.set({});
    this.pagosPorCuota.set({});
    this.prestamosConPagos.set([]);
    this.saldosAporte.set([]);
    this.contratoEntidad.set(null);
    this.consultaContratoFallo.set(false);

    this.cargarPrestamos(entidad.codigo);
    this.cargarSaldosAporte(entidad.codigo);
    this.cargarContratoEntidad(entidad.codigo);

    this.cargarCuentasAsoprep();
  }

  /**
   * Contrato ACTIVO de la entidad y su historial de vigencias — fuente del valor mensual de
   * cesantía/jubilación (§2-3 del contrato de API). No bloquea la pantalla: si la consulta falla,
   * la columna «Valor mensual» pasa a mostrar «No disponible» en vez de quedar en $0,00 (§4).
   */
  private cargarContratoEntidad(codigoEntidad: number): void {
    this.vigenciaContratoService.porEntidad(codigoEntidad).subscribe({
      next: (dto) => {
        this.contratoEntidad.set(dto);
        this.consultaContratoFallo.set(dto === null);
      },
      error: () => this.consultaContratoFallo.set(true),
    });
  }

  /**
   * Trae los préstamos del partícipe y descarta los terminales por `idEstado`.
   *
   * El filtro va del lado del cliente a propósito: el estado operativo que evalúan los servicios
   * de pago está en `PRST.idEstado` (valores 1, 2, 8 y 11 admiten operaciones), que es una columna
   * distinta de `estadoPrestamo`. Filtrar por `estadoPrestamo = 2` en el criterio de búsqueda,
   * como hacía antes esta pantalla, dejaba fuera los créditos de plazo vencido y en mora, que sí
   * se pueden cobrar.
   */
  private cargarPrestamos(codigoEntidad: number): void {
    const criterioEntidad = new DatosBusqueda();
    criterioEntidad.asignaValorConCampoPadre(TipoDatosBusqueda.LONG, 'entidad', 'codigo', String(codigoEntidad), TipoComandosBusqueda.IGUAL);

    const criterioOrdenPrestamo = new DatosBusqueda();
    criterioOrdenPrestamo.orderBy('codigo');
    criterioOrdenPrestamo.setTipoOrden(DatosBusqueda.ORDER_DESC);

    this.cargandoPrestamos.set(true);
    this.prestamoService.selectByCriteria([criterioEntidad, criterioOrdenPrestamo]).subscribe({
      next: (prestamos) => {
        this.cargandoPrestamos.set(false);
        const operables = (prestamos ?? []).filter((p) => admiteOperaciones(p.idEstado));
        this.prestamosOperables.set(operables);
        // Se conserva el préstamo elegido si sigue estando: recargar tras una operación no debe
        // mover al usuario a otro crédito.
        const codigoActual = this.prestamoVigente()?.codigo;
        const seleccionado = operables.find((p) => p.codigo === codigoActual) ?? operables[0] ?? null;
        this.prestamoVigente.set(seleccionado);
        this.pendientes.recargar();
        // Se descarta el cache anterior antes de recargar: tras un pago o un abono las cuotas
        // cambiaron (y en el abono hasta los códigos), así que reusarlas mostraría datos viejos.
        this.cuotasPorPrestamo.set({});
        this.pagosPorCuota.set({});
        this.prestamosConPagos.set([]);
        // Se piden las cuotas de todos los créditos operables, no solo el elegido: los chips del
        // selector muestran el saldo de cada uno y ese saldo se calcula desde sus cuotas y pagos.
        this.cargandoPagos.set(operables.length > 0);
        for (const p of operables) {
          this.cargarCuotas(p);
          this.cargarPagos(p);
        }
      },
      error: () => {
        this.cargandoPrestamos.set(false);
        this.snackBar.open('No se pudo cargar el préstamo del partícipe.', 'Cerrar', { duration: 4000 });
      },
    });
  }

  /**
   * Cuentas de ASOPREP que pueden recibir el cobro: vigentes (CNBCESTD = 1) y habilitadas para
   * cobro de crédito (CNBCCBCR = 1). El filtro va en el criterio de búsqueda, no del lado del
   * cliente: `getAll` trae todas las cuentas de tesorería, incluidas las de pagos y las dadas de
   * baja, y ninguna de esas es un destino válido para un cobro de préstamo.
   */
  private cargarCuentasAsoprep(): void {
    const criterioEstado = new DatosBusqueda();
    criterioEstado.asignaUnCampoSinTrunc(TipoDatosBusqueda.LONG, 'estado', '1', TipoComandosBusqueda.IGUAL);

    const criterioCobroCredito = new DatosBusqueda();
    criterioCobroCredito.asignaUnCampoSinTrunc(TipoDatosBusqueda.LONG, 'cobroCredito', '1', TipoComandosBusqueda.IGUAL);

    this.cuentaBancariaService.selectByCriteria([criterioEstado, criterioCobroCredito]).subscribe({
      next: (cuentas) => {
        const habilitadas = (cuentas ?? []).filter(
          (c) => Number(c.estado) === 1 && Number(c.cobroCredito) === 1
        );
        this.cuentasBancarias.set(habilitadas);
        if (!habilitadas.length) {
          this.snackBar.open(
            'No hay cuentas de ASOPREP habilitadas para cobro de crédito. Revise la parametrización de cuentas bancarias.',
            'Cerrar',
            { duration: 6000 }
          );
        }
      },
      error: () => this.snackBar.open('No se pudieron cargar las cuentas bancarias de ASOPREP.', 'Cerrar', { duration: 4000 }),
    });
  }

  /**
   * Check/monto ya cargados para el préstamo, por código: cuando el partícipe tiene varios créditos
   * operables, el operador puede ir cargando montos en más de uno antes de confirmar (préstamo por
   * préstamo, ver `registrarCobro`) y necesita encontrar lo que ya escribió al volver a uno.
   */
  private prestamoAsignacionGuardada: Record<number, { checked: boolean; montoTexto: string }> = {};

  seleccionarPrestamo(prestamo: Prestamo): void {
    // Se guarda lo que el operador ya cargó para el préstamo que se deja: antes esto se borraba al
    // cambiar de crédito, lo que impedía cargar valores en más de uno antes de confirmar.
    const anterior = this.prestamoVigente();
    if (anterior) {
      this.prestamoAsignacionGuardada[anterior.codigo] = {
        checked: this.cuentaChecked.prestamo,
        montoTexto: this.cuentaMontoTexto.prestamo,
      };
    }

    this.prestamoVigente.set(prestamo);
    // Las cuotas y los pagos de todos los créditos operables ya se cargaron; solo se repite el
    // pedido si el elegido todavía no está en el cache (p. ej. porque su llamada falló).
    if (!this.cuotasPorPrestamo()[prestamo.codigo]) this.cargarCuotas(prestamo);
    if (!this.pagosCargadosDe(prestamo)) {
      this.cargandoPagos.set(true);
      this.cargarPagos(prestamo);
    }

    const guardado = this.prestamoAsignacionGuardada[prestamo.codigo];
    this.cuentaChecked.prestamo = guardado?.checked ?? false;
    this.cuentaMontoTexto.prestamo = guardado?.montoTexto ?? '';
    this.cuentaMontoVersion.update((v) => v + 1);
  }

  /**
   * Monto cargado para este préstamo específico, esté vigente o no: para el vigente lee el estado
   * en vivo (`cuentaChecked.prestamo`/`cuentaMontoTexto.prestamo`); para los demás, lo que quedó en
   * `prestamoAsignacionGuardada` la última vez que se dejó de mirar. Es 0 si no está marcado.
   */
  montoIncluidoDe(prestamo: Prestamo): number {
    this.cuentaMontoVersion();
    if (this.prestamoVigente()?.codigo === prestamo.codigo) {
      return this.cuentaChecked.prestamo ? this.parseMoneda(this.cuentaMontoTexto.prestamo) : 0;
    }
    const guardado = this.prestamoAsignacionGuardada[prestamo.codigo];
    return guardado?.checked ? this.parseMoneda(guardado.montoTexto) : 0;
  }

  /**
   * Préstamos del partícipe con un monto cargado (marcados y con valor > 0), sea el vigente o
   * cualquier otro que el operador haya dejado con datos al cambiar de crédito. Es la base del
   * bloque de confirmación de la operación completa: 0, 1 o varios préstamos, todos con el mismo
   * botón (ver `registrarCobro`).
   */
  prestamosIncluidos = computed<{ prestamo: Prestamo; monto: number }[]>(() => {
    this.cuentaMontoVersion();
    return this.prestamosOperables()
      .map((prestamo) => ({ prestamo, monto: this.montoIncluidoDe(prestamo) }))
      .filter((item) => item.monto > 0.004);
  });

  /** Suma de `prestamosIncluidos()`: la parte de la operación que va a préstamos. */
  montoTotalPrestamosIncluidos = computed(() => +this.prestamosIncluidos().reduce((s, item) => s + item.monto, 0).toFixed(2));

  /** Quita un préstamo de la operación sin tener que seleccionarlo primero. */
  quitarPrestamoIncluido(prestamo: Prestamo): void {
    if (this.prestamoVigente()?.codigo === prestamo.codigo) {
      this.cuentaChecked.prestamo = false;
      this.cuentaMontoTexto.prestamo = '';
    } else {
      delete this.prestamoAsignacionGuardada[prestamo.codigo];
    }
    this.cuentaMontoVersion.update((v) => v + 1);
  }


  /**
   * Saldos por tipo de aporte agregados en la base de datos. Sustituye a la descarga completa de
   * CRD.APRT que hacía esta pantalla, que es la causa conocida del OutOfMemoryError de WildFly.
   */
  private cargarSaldosAporte(codigoEntidad: number): void {
    this.cargandoSaldos.set(true);
    this.operaciones.saldosPorEntidad(codigoEntidad).subscribe((resp) => {
      this.cargandoSaldos.set(false);
      if (resp.exito) {
        this.saldosAporte.set(resp.resultado ?? []);
      } else {
        this.saldosAporte.set([]);
        this.snackBar.open(`No se pudieron cargar los saldos de aportes: ${mensajeDeRespuesta(resp)}`, 'Cerrar', { duration: 5000 });
      }
    });
  }

  /**
   * Trae la tabla de amortización COMPLETA del préstamo, ordenada por número de cuota.
   *
   * Antes se pedía solo `saldo > 0`. Con ese filtro la pantalla no podía distinguir una cuota
   * pagada de una que nunca existió: todas las que llegaban se pintaban como «Pendiente» y no había
   * forma de ver hasta qué cuota está cubierto el crédito. Ahora llegan todas y el estado real
   * (DTPRESTD) decide cuáles siguen cobrables.
   */
  private cargarCuotas(prestamo: Prestamo): void {
    const criterioPrestamo = new DatosBusqueda();
    criterioPrestamo.asignaValorConCampoPadre(TipoDatosBusqueda.LONG, 'prestamo', 'codigo', String(prestamo.codigo), TipoComandosBusqueda.IGUAL);

    const criterioOrdenCuota = new DatosBusqueda();
    criterioOrdenCuota.orderBy('numeroCuota');
    criterioOrdenCuota.setTipoOrden(DatosBusqueda.ORDER_ASC);

    this.detallePrestamoService.selectByCriteria([criterioPrestamo, criterioOrdenCuota]).subscribe({
      next: (cuotas) => {
        const ordenadas = [...(cuotas ?? [])]
          .map((c) => this.normalizarCuota(c))
          .sort((a, b) => (a.numeroCuota ?? 0) - (b.numeroCuota ?? 0));
        this.cuotasPorPrestamo.update((mapa) => ({ ...mapa, [prestamo.codigo]: ordenadas }));
      },
      error: () => this.snackBar.open('No se pudo cargar el detalle de cuotas del préstamo.', 'Cerrar', { duration: 4000 }),
    });
  }

  /** Consultas de pagos todavía en vuelo; mientras haya alguna, la pantalla sigue en «cargando». */
  private pagosEnVuelo = 0;

  /**
   * Trae los pagos de CRD.PGPR del préstamo y los acumula por cuota.
   *
   * Se descargan todos los pagos del crédito de una sola vez, no cuota por cuota: el partícipe puede
   * tener más de cien cuotas y una consulta por cada una dejaría la pantalla haciendo cientos de
   * llamadas para pintar un número.
   *
   * Solo cuentan los pagos vigentes: un pago anulado se revirtió, y sumarlo daría por cubierto algo
   * que se volvió a deber. `pagoVigente()` trata como vigente el pago sin la columna `anulado`,
   * igual que el `anulado IS NULL OR anulado = 0` del backend.
   *
   * Si la consulta falla, el préstamo NO se marca como cargado: es preferible que la pantalla siga
   * mostrando los saldos de PRST y oculte el indicador de puesta al día, a afirmar que se debe el
   * crédito completo porque no se pudieron leer los pagos.
   */
  private cargarPagos(prestamo: Prestamo): void {
    const criterioPrestamo = new DatosBusqueda();
    criterioPrestamo.asignaValorConCampoPadre(TipoDatosBusqueda.LONG, 'prestamo', 'codigo', String(prestamo.codigo), TipoComandosBusqueda.IGUAL);

    this.pagosEnVuelo++;
    this.pagoPrestamoService.selectByCriteria([criterioPrestamo]).subscribe({
      next: (pagos) => {
        const acumulado = this.saldoPrestamo.acumularPagosPorCuota(pagos);

        this.pagosPorCuota.update((mapa) => ({ ...mapa, ...acumulado }));
        this.prestamosConPagos.update((codigos) =>
          codigos.includes(prestamo.codigo) ? codigos : [...codigos, prestamo.codigo]
        );
        this.terminarCargaPagos();
      },
      error: () => {
        this.terminarCargaPagos();
        this.snackBar.open(
          'No se pudieron cargar los pagos registrados del préstamo: no se puede calcular el valor para ponerse al día.',
          'Cerrar',
          { duration: 5000 }
        );
      },
    });
  }

  private terminarCargaPagos(): void {
    this.pagosEnVuelo = Math.max(this.pagosEnVuelo - 1, 0);
    if (this.pagosEnVuelo === 0) this.cargandoPagos.set(false);
  }

  // ================= estado y saldos reales de las cuotas =================

  /**
   * Las fechas del backend llegan como `LocalDateTime` de Java en tres formas posibles (arreglo
   * `[y,m,d,...]`, string formateado o `Date`). El pipe `date` no entiende el arreglo y deja la
   * celda en blanco, así que se normalizan al recibirlas.
   */
  private normalizarCuota(cuota: DetallePrestamo): DetallePrestamo {
    return {
      ...cuota,
      fechaVencimiento: this.funcionesDatos.convertirFechaDesdeBackend(cuota.fechaVencimiento) as Date,
      fechaPagado: this.funcionesDatos.convertirFechaDesdeBackend(cuota.fechaPagado) as Date,
    };
  }

  /**
   * ¿La cuota ya no admite aplicación de pagos? Delegado en `SaldoPrestamoService` para que
   * cobros-personales y cruce-de-valores compartan el mismo criterio.
   */
  private esCuotaLiquidada(cuota: DetallePrestamo): boolean {
    return this.saldoPrestamo.esCuotaLiquidada(cuota);
  }

  /** Capital que sigue vivo en la cuota. Ver `SaldoPrestamoService.capitalPendienteDe`. */
  private capitalPendienteDe(cuota: DetallePrestamo): number {
    return this.saldoPrestamo.capitalPendienteDe(cuota, this.pagosPorCuota());
  }

  /**
   * Valor de la cuota tal como lo cobra el sistema: el campo `total` (DTPRTTLL), que el backend
   * arma como `cuota + desgravamen + valorSeguroIncendio` (`PrestamoServiceImpl.java:223`).
   *
   * NO se usa `Prestamo.valorCuota` (PRSTVLCT): esa columna es solo capital + interés y deja fuera
   * el desgravamen y el seguro de incendio, así que subestima lo que el socio tiene que pagar.
   */
  valorCuotaDe(cuota: DetallePrestamo | null | undefined): number {
    if (!cuota) return 0;
    if (cuota.total != null) return +cuota.total.toFixed(2);
    // Dato legado sin DTPRTTLL: mismo respaldo que el motor de pagos (MotorPagoPrestamoServiceImpl.java:108-115).
    return +(
      (cuota.capital ?? 0) +
      (cuota.interes ?? 0) +
      (cuota.desgravamen ?? 0) +
      (cuota.valorSeguroIncendio ?? 0)
    ).toFixed(2);
  }

  /** Cuotas ya descargadas del préstamo, o `undefined` si su pedido todavía no volvió. */
  private cuotasDe(prestamo: Prestamo | null): DetallePrestamo[] | undefined {
    return prestamo ? this.cuotasPorPrestamo()[prestamo.codigo] : undefined;
  }

  /** ¿Ya llegaron los pagos vigentes de este crédito? Sin ellos todo pendiente saldría inflado. */
  private pagosCargadosDe(prestamo: Prestamo | null): boolean {
    return !!prestamo && this.prestamosConPagos().includes(prestamo.codigo);
  }

  /**
   * Saldo total con la mora a la fecha de pago (`totalPendiente` del backend). `null` mientras no se
   * haya podido calcular: no se cae a la mora guardada ni a PRST.
   */
  saldoTotalDe(prestamo: Prestamo | null): number | null {
    if (!prestamo) return null;
    const e = this.pendientes.de(prestamo.codigo);
    return e.tipo === 'ok' ? e.datos.totalPendiente : null;
  }

  textoSaldoTotal(prestamo: Prestamo): string {
    return textoDePendiente(this.pendientes.de(prestamo.codigo), (d) => d.totalPendiente, (n) => this.formatMoneda(n));
  }

  /** Saldo de capital vigente. Ver `SaldoPrestamoService.saldoCapitalDe`. */
  saldoCapitalDe(prestamo: Prestamo | null): number {
    return this.saldoPrestamo.saldoCapitalDe(prestamo, this.cuotasDe(prestamo), this.pagosPorCuota(), this.pagosCargadosDe(prestamo));
  }

  /** Pendiente de una cuota con la mora a la fecha de pago. Si no viene en la respuesta, no debe nada. */
  textoPendienteDeCuota(cuota: DetallePrestamo): string {
    const e = this.pendienteVigente();
    if (e?.tipo === 'ok') return this.formatMoneda(e.porCuota.get(cuota.codigo) ?? 0);
    return e?.tipo === 'error' ? 'No disponible' : 'Calculando…';
  }

  /** Nombre del estado real de la cuota, para la columna «Estado» del detalle. */
  nombreEstadoCuota(estado: number | null): string {
    return estado != null ? (NOMBRES_ESTADO_CUOTA[estado] ?? `Estado ${estado}`) : 'Pendiente';
  }

  /** Sufijo de clase CSS del estado real de la cuota. */
  claseEstadoCuota(estado: number | null): string {
    return estado != null ? (CLASES_ESTADO_CUOTA[estado] ?? 'pendiente') : 'pendiente';
  }

  /** Saldo del tipo de aporte con ese id (0 si el socio no lo tiene). */
  private saldoPorTipo(idTipoAporte: number): number {
    const encontrado = this.saldosAporte().find((a) => a.idTipoAporte === idTipoAporte);
    return Math.max(encontrado?.saldo ?? 0, 0);
  }

  private tieneTipoAporte(idTipoAporte: number): boolean {
    return this.saldosAporte().some((a) => a.idTipoAporte === idTipoAporte);
  }

  private saldoDeClave(clave: ClaveOrigenAporte): number {
    return this.saldoPorTipo(ID_TIPO_POR_CLAVE[clave]);
  }

  private cuentasChecked(): Record<CuentaKey, boolean> {
    return { prestamo: false, cesantia: false, jubilacion: false, cesantiaRV: false, jubilacionRV: false, pension: false };
  }

  private cuentasMontoTexto(): Record<CuentaKey, string> {
    return { prestamo: '', cesantia: '', jubilacion: '', cesantiaRV: '', jubilacionRV: '', pension: '' };
  }

  /** Hay alguna cuenta de aportes del socio marcada (para la plantilla). */
  hayAporteMarcado(): boolean {
    return CLAVES_APORTE_SOCIO.some((k) => this.cuentaChecked[k]);
  }

  /** Busca el saldo del tipo de aporte cuyo nombre contiene el fragmento (sin tildes, minúsculas). */
  private saldoPorNombre(fragmento: string): number {
    const encontrado = this.saldosAporte().find((a) =>
      (a.nombre ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(fragmento)
    );
    return Math.max(encontrado?.saldo ?? 0, 0);
  }

  /**
   * `idTipoAporte` del tipo correspondiente. Cesantía, jubilación y sus cuentas de retiro voluntario
   * se resuelven por id (API-COBROS-APORTES-RETIRO-VOLUNTARIO.md §3, F1) y solo si el socio las
   * tiene en `saldosAporte()`. La pensión sigue por nombre — nunca un literal 23 en el frontend
   * (§5.2 del contrato de pensión complementaria).
   */
  private idTipoAportePara(clave: ClaveAporteSocio): number | null {
    if (clave !== 'pension') {
      const id = ID_TIPO_POR_CLAVE[clave];
      return this.tieneTipoAporte(id) ? id : null;
    }
    const fragmento = 'pension';
    const encontrado = this.saldosAporte().find((a) =>
      (a.nombre ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(fragmento)
    );
    return encontrado?.idTipoAporte ?? null;
  }

  // ================= asignación por cuenta =================

  toggleCuenta(key: CuentaKey, checked: boolean): void {
    this.cuentaChecked[key] = checked;
    if (checked) {
      const otras = CLAVES_CUENTA
        .filter((k) => k !== key && this.cuentaChecked[k])
        .reduce((s, k) => s + this.parseMoneda(this.cuentaMontoTexto[k]), 0);
      const restante = Math.max(this.montoTotal() - otras, 0);
      this.cuentaMontoTexto[key] = this.formatMoneda(restante);
    } else {
      this.cuentaMontoTexto[key] = '';
    }

    if (key === 'prestamo' && !checked && this.metodoPago() === 'debito') {
      this.metodoPago.set('transferencia');
    }

    this.cuentaMontoVersion.update((v) => v + 1);
  }

  onMontoCuentaCambio(): void {
    this.cuentaMontoVersion.update((v) => v + 1);
  }

  onMontoCuentaBlur(key: CuentaKey): void {
    const v = Math.max(this.parseMoneda(this.cuentaMontoTexto[key]), 0);
    this.cuentaMontoTexto[key] = this.formatMoneda(v);
    this.cuentaMontoVersion.update((n) => n + 1);
  }

  onMontoTotalBlur(): void {
    this.montoTotalTexto.set(this.formatMoneda(Math.max(this.montoTotal(), 0)));
    this.sincronizarCuentaUnica();
  }

  /** El campo «Monto del pago» cambió: se reasigna y se recomputan los indicadores. */
  onMontoTotalCambio(): void {
    this.sincronizarCuentaUnica();
    this.cuentaMontoVersion.update((v) => v + 1);
  }

  /**
   * El monto del pago es el dato maestro: cuando cambia y hay UNA sola cuenta marcada, se le asigna
   * entero.
   *
   * Sin esto, marcar la cuenta antes de teclear el monto —o corregir el monto después de haberlo
   * repartido— dejaba la fila con el valor viejo y el cobro quedaba sin poder confirmarse hasta
   * reasignar a mano. Con dos o más cuentas marcadas no se toca nada: el reparto lo decide el
   * usuario y no hay forma de adivinarlo.
   */
  private sincronizarCuentaUnica(): void {
    const marcadas = CLAVES_CUENTA.filter((k) => this.cuentaChecked[k]);
    if (marcadas.length !== 1) return;
    this.cuentaMontoTexto[marcadas[0]] = this.formatMoneda(Math.max(this.montoTotal(), 0));
  }

  toggleDetallePrestamo(): void {
    this.detallePrestamoAbierto.update((v) => !v);
  }

  private resetAsignacion(): void {
    this.cuentaChecked = this.cuentasChecked();
    this.cuentaMontoTexto = this.cuentasMontoTexto();
    this.prestamoAsignacionGuardada = {};
    this.detallePrestamoAbierto.set(false);
    this.metodoPago.set('transferencia');
    this.errorOperacion.set(null);
    this.errorCodigo.set(null);
    this.cuentaMontoVersion.update((v) => v + 1);
  }

  // ================= cobertura: préstamo (cronológico, sobre cuotas reales) =================

  /**
   * Detalle de TODAS las cuotas del crédito con su estado real, más la vista previa de cómo caería
   * el monto asignado sobre las que siguen pendientes.
   *
   * Las liquidadas (pagadas y canceladas anticipadamente) se incluyen para que se vea hasta dónde
   * está cubierto el préstamo; el monto solo se reparte sobre las pendientes, en el mismo orden en
   * que el backend las cobra (número de cuota ascendente, la más antigua primero).
   *
   * La distribución es una estimación por saldo de cuota: el reparto real lo hace el backend con la
   * prelación desgravamen → mora → interés vencido → interés → capital → seguro, y el desglose
   * exacto llega en la respuesta del pago.
   */
  private calcularAsignacionPrestamo(monto: number): AsignacionCuota[] {
    let restante = monto;
    const codigoProxima = this.proximaACobrar()?.codigo;
    const consulta = this.pendienteVigente();
    const porCuota = consulta?.tipo === 'ok' ? consulta.porCuota : null;
    const asignaciones: AsignacionCuota[] = [];

    for (const cuota of this.cuotasPrestamo()) {
      const estadoCuota = obtenerCodigoEstadoCuota(cuota);
      const liquidada = this.esCuotaLiquidada(cuota);
      const pendiente = liquidada ? 0 : porCuota ? (porCuota.get(cuota.codigo) ?? 0) : null;

      let aplicado = 0;
      let resultado: AsignacionCuota['resultado'] = 'pendiente';

      if (!liquidada) {
        if (pendiente === null) {
          resultado = 'sin-calcular';
        } else if (pendiente <= 0.004) {
          resultado = 'sin-saldo';
        } else if (restante >= pendiente - 0.004) {
          aplicado = pendiente;
          resultado = 'cubierta';
          restante = +(restante - pendiente).toFixed(2);
        } else if (restante > 0.004) {
          aplicado = +restante.toFixed(2);
          resultado = 'parcial';
          restante = 0;
        }
      }

      asignaciones.push({
        cuota,
        aplicado,
        pendiente,
        estadoCuota,
        liquidada,
        esProxima: !liquidada && cuota.codigo === codigoProxima,
        resultado,
      });
    }
    return asignaciones;
  }

  // ================= cobertura: aportes (mensual, sobre el valor del histórico) =================

  calcularCoberturaAporte(monto: number, valorMensual: number): { mensajeHtml: string } | null {
    if (monto <= 0 || valorMensual <= 0) return null;
    const mesesCompletos = Math.floor((monto + 0.004) / valorMensual);
    const residuo = +(monto - mesesCompletos * valorMensual).toFixed(2);
    if (mesesCompletos > 0 && residuo < 0.005) {
      return { mensajeHtml: `Este pago cubre completamente <b>${mesesCompletos}</b> mes(es) de aporte.` };
    }
    if (mesesCompletos > 0) {
      return {
        mensajeHtml: `Este pago cubre completamente ${mesesCompletos} mes(es) y aplica <b>${this.formatMoneda(residuo)}</b> de ${this.formatMoneda(valorMensual)} al siguiente mes.`,
      };
    }
    return { mensajeHtml: `Este pago cubre parcialmente el mes en curso, aplicando ${this.formatMoneda(residuo)} de ${this.formatMoneda(valorMensual)}.` };
  }

  // ================= archivo comprobante =================

  /** Valor del `accept` del input de comprobante. */
  readonly extensionesComprobante = this.comprobantes.extensionesAceptadas;

  /**
   * El `accept` del input es solo un filtro sugerido en el diálogo del sistema —el usuario puede
   * cambiarlo a «todos los archivos»—, así que el archivo se vuelve a verificar acá. Se rechaza al
   * seleccionarlo y no al confirmar: para entonces el cobro ya está registrado y el comprobante
   * quedaría sin subir.
   */
  onArchivoSeleccionado(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    if (file) {
      const problema = this.comprobantes.problemaDelArchivo(file);
      if (problema) {
        input.value = '';
        this.snackBar.open(problema, 'Cerrar', { duration: 5000 });
        return;
      }
    }

    this.archivoComprobante.set(file);
  }

  // ================= confirmar pago =================

  /**
   * Confirma el cobro. Son dos etapas encadenadas:
   *
   * 1. **Archivar el comprobante.** `rutaDocumentoRespaldo` viaja dentro del request del pago, así
   *    que el archivo tiene que estar en el servidor antes de llamar al endpoint. Si no se puede
   *    subir se aborta acá, sin haber tocado plata: es preferible a dejar el pago registrado y sin
   *    respaldo, que es exactamente lo que la ruta en `PGPRRTRS`/`PGAPRTRS` viene a evitar.
   * 2. **Registrar el cobro**, con esa ruta estampada en cada pago que se genere.
   */
  confirmarPago(): void {
    if (!this.puedeConfirmar()) return;
    const entidad = this.entidadSeleccionada();
    if (!entidad) return;

    this.errorOperacion.set(null);
    this.errorCodigo.set(null);

    // La resolución de pensión puede necesitar el catálogo completo (docs/crd/
    // API-COBRO-APORTE-PENSION-COMPLEMENTARIA.md §5.2, corregido 2026-09-16) — de ahí el callback
    // en vez de un valor sincrónico como antes.
    this.resolverAportes((aportes, avisoPension) => {
      if (aportes === null) {
        this.errorOperacion.set(
          'No se encontró el tipo de aporte (cesantía, jubilación o retiro voluntario) entre los tipos vigentes del partícipe. Actualice los saldos e intente nuevamente.'
        );
        return;
      }
      // Uno, varios o ninguno: el mismo botón cubre los tres casos (ver `registrarCobro`).
      const prestamos = this.cobraPrestamo() ? this.prestamosIncluidos() : [];

      // Si pensión era la ÚNICA línea marcada y quedó excluida (avisoPension), no queda nada que
      // registrar: se avisa y se corta acá, en vez de mandar un cobro vacío a CRD.CBCR.
      if (avisoPension) {
        this.snackBar.open(avisoPension, 'Cerrar', { duration: 8000 });
        if (!aportes.length && !prestamos.length) return;
      }

      // Excedente sobre lo exigible a la fecha del pago: se decide ANTES de subir el comprobante; cancelar no toca nada.
      this.decidirExcedentes(entidad, prestamos, aportes).subscribe((decisiones) => {
        if (decisiones === null) return;
        this.registrando.set(true);
        this.subirComprobante(prestamos, entidad.codigo, (ruta, exito) => {
          if (!exito) {
            this.registrando.set(false);
            return;
          }
          this.registrarCobro(entidad, prestamos, aportes, ruta, decisiones);
        });
      });
    });
  }

  /**
   * Exigible del préstamo a la FECHA DEL PAGO: `alDiaHastaFinDeMes` del backend, el mismo valor que muestra la
   * franja. `null` mientras se calcula o si la consulta falló.
   */
  private exigibleAFechaDePago(prestamo: Prestamo): number | null {
    const e = this.pendientes.de(prestamo.codigo);
    return e.tipo === 'ok' ? e.datos.alDiaHastaFinDeMes : null;
  }

  /** Por qué todavía no se puede decidir el destino del excedente. `null` si se puede o si no aplica. */
  motivoExigibleSinCalcular = computed<string | null>(() => {
    if (!this.destinoExcedenteActivo() || !this.requiereComprobante()) return null;
    for (const { prestamo } of this.prestamosIncluidos()) {
      const e = this.pendientes.de(prestamo.codigo);
      if (e.tipo === 'calculando') {
        return `Se está calculando lo exigible del préstamo #${prestamo.idAsoprep} a la fecha de pago. Espere un momento.`;
      }
      if (e.tipo === 'error') {
        return `No se pudo calcular lo exigible del préstamo #${prestamo.idAsoprep} a la fecha de pago (${e.mensaje}). Sin ese valor no se puede confirmar el cobro.`;
      }
    }
    return null;
  });

  hayExigibleConError = computed(
    () =>
      this.motivoExigibleSinCalcular() != null &&
      this.prestamosIncluidos().some((item) => this.pendientes.de(item.prestamo.codigo).tipo === 'error')
  );

  private tiposExcedenteCache: { idEntidad: number; tipos: TipoAporteExcedente[] } | null = null;

  /**
   * Un diálogo por préstamo cuyo monto supera lo exigible + 0,005 (§4 del contrato). Devuelve `[]` si no hay nada que
   * decidir (propiedad apagada, débito de aportes o ningún excedente) y `null` si el operador canceló: el formulario
   * queda como estaba y no se envía nada.
   */
  private decidirExcedentes(
    entidad: Entidad,
    prestamos: { prestamo: Prestamo; monto: number }[],
    aportes: { clave: ClaveAporteSocio; idTipoAporte: number; valor: number }[]
  ): Observable<DecisionExcedente[] | null> {
    if (!this.destinoExcedenteActivo() || this.metodoPago() === 'debito' || !this.requiereComprobante()) return of([]);

    const conExigible = prestamos.map((p) => ({ ...p, exigible: this.exigibleAFechaDePago(p.prestamo) }));
    // Sin el valor del backend no se sigue: ni con un exigible viejo ni saltándose la pregunta.
    if (conExigible.some((p) => p.exigible === null)) {
      this.errorOperacion.set(
        this.motivoExigibleSinCalcular() ?? 'No se pudo calcular lo exigible a la fecha de pago. Intente nuevamente.'
      );
      return of(null);
    }
    const excedidos = conExigible.filter((p) => p.exigible !== null && p.monto > p.exigible + 0.005);
    if (!excedidos.length) return of([]);

    return new Observable<DecisionExcedente[] | null>((observador) => {
      const abrir = (tipos: TipoAporteExcedente[]) => {
        const decisiones: DecisionExcedente[] = [];
        const siguiente = (i: number) => {
          if (i >= excedidos.length) {
            observador.next(decisiones);
            observador.complete();
            return;
          }
          const e = excedidos[i];
          const exigible = e.exigible as number;
          // La devolución no cuenta como línea «propia»: tiene que quedar al menos una línea que no sea de devolución.
          const quedaOtraLinea = exigible > 0.004 || prestamos.length > 1 || aportes.length > 0;
          this.dialog
            .open(DestinoExcedenteCobroDialogComponent, {
              data: {
                idPrestamo: e.prestamo.codigo,
                etiquetaPrestamo: `#${e.prestamo.idAsoprep ?? e.prestamo.codigo}`,
                monto: +e.monto.toFixed(2),
                exigible,
                tipos,
                tiposOcupados: aportes.map((a) => a.idTipoAporte),
                motivoSinDevolucion: quedaOtraLinea
                  ? null
                  : 'El cobro necesita al menos una línea que no sea de devolución.',
              },
              width: '560px',
              maxWidth: '96vw',
              autoFocus: false,
              disableClose: true,
            })
            .afterClosed()
            .subscribe((d: DecisionExcedente | undefined) => {
              if (!d) {
                observador.next(null);
                observador.complete();
                return;
              }
              decisiones.push(d);
              siguiente(i + 1);
            });
        };
        siguiente(0);
      };

      if (this.tiposExcedenteCache?.idEntidad === entidad.codigo) {
        abrir(this.tiposExcedenteCache.tipos);
        return;
      }
      this.cobroCreditoService.tiposAporteExcedente(entidad.codigo).subscribe((tipos) => {
        if (tipos === null) {
          this.snackBar.open('No se pudieron consultar los aportes del partícipe: la opción «A aporte» no está disponible.', 'Cerrar', { duration: 6000 });
          abrir([]);
          return;
        }
        this.tiposExcedenteCache = { idEntidad: entidad.codigo, tipos };
        abrir(tipos);
      });
    });
  }

  /**
   * Registra el cobro completo con el comprobante ya archivado.
   *
   * - Débito de cuenta de aportes (solo con un préstamo — el método de pago lo bloquea con varios):
   *   no entra dinero al banco, queda fuera del circuito por decisión del usuario del 2026-08-18
   *   (docs/crd/PLAN-CUTOVER-COBROS-POR-CONTABILIDAD.md §1) — sigue con `pagarConAportes`.
   * - Todo lo demás —ningún préstamo (solo aportes del socio), un préstamo, varios, con o sin
   *   aportes combinados, en efectivo/transferencia/depósito— es dinero real entrando al banco: ya
   *   pasa por `CRD.CBCR` (`REGISTRO_APORTE`/`PAGO_CUOTA`/`PAGO_MULTIPLE`/`COBRO_MIXTO` según el
   *   caso). Hasta el 2026-08-31 el caso "ningún préstamo" se saltaba CBCR entero llamando a
   *   `registrarAporte` directo: el aporte entraba pero no generaba contabilidad ni aparecía en
   *   ninguna bandeja de aprobación — reporte del usuario, corregido unificándolo con el resto.
   */
  private registrarCobro(
    entidad: Entidad,
    prestamos: { prestamo: Prestamo; monto: number }[],
    aportes: { clave: ClaveAporteSocio; idTipoAporte: number; valor: number }[],
    rutaDocumentoRespaldo: string | null,
    decisiones: DecisionExcedente[] = []
  ): void {
    const usuario = usuarioSesion();
    const fecha = this.operaciones.formatearFecha(this.fechaPago());
    const observacion = this.armarObservacion();

    if (this.metodoPago() === 'debito') {
      const idEmpresa = empresaSesionCodigo();
      if (idEmpresa == null) {
        this.registrando.set(false);
        this.errorOperacion.set('No se pudo determinar la empresa de la sesión. Vuelva a iniciar sesión y reintente.');
        this.descartarComprobanteHuerfano(rutaDocumentoRespaldo);
        return;
      }

      const prestamo = prestamos[0].prestamo;
      const monto = +prestamos[0].monto.toFixed(2);
      const origen = this.cuentaOrigenEfectiva();
      const idTipoAporte = origen ? this.idTipoAportePara(origen) : null;
      if (idTipoAporte == null) {
        this.registrando.set(false);
        this.errorOperacion.set(
          'No se encontró el tipo de aporte seleccionado entre los saldos vigentes del partícipe. Actualice los saldos e intente nuevamente.'
        );
        return;
      }

      this.operaciones
        .pagarConAportes({
          idEmpresa,
          idPrestamo: prestamo.codigo,
          usuario,
          observacion,
          fechaPago: fecha,
          rutaDocumentoRespaldo,
          aportes: [{ idTipoAporte, valor: monto }],
        })
        .subscribe((resp) => {
          if (!resp.exito || !resp.resultado) {
            this.registrando.set(false);
            this.registrarError(resp.error, mensajeDeRespuesta(resp));
            if (resp.error === 'SALDO_APORTES_INSUFICIENTE' || resp.error === 'TIPO_APORTE_NO_VIGENTE') {
              this.cargarSaldosAporte(entidad.codigo);
            }
            this.descartarComprobanteHuerfano(rutaDocumentoRespaldo);
            return;
          }
          const pago = resp.resultado;
          const movimientos = resp.movimientosAporte ?? [];
          this.registrarAportesDelSocio(idEmpresa, entidad.codigo, aportes, usuario, observacion, fecha, rutaDocumentoRespaldo, (registrados) => {
            this.registrando.set(false);
            this.mostrarRecibo('PAGO_APORTES', resp.mensaje, fecha, pago, movimientos, registrados, rutaDocumentoRespaldo);
            avisarPagoRetroactivo(this.dialog, [pago.avisoPagoRetroactivo]);
          });
        });
      return;
    }

    const fechaAfectacion = this.operaciones.formatearFecha(this.fechaAfectacion());
    this.registrarCobroCreditoUnificado(entidad, prestamos, aportes, usuario, observacion, fecha, fechaAfectacion, rutaDocumentoRespaldo, decisiones);
  }

  /**
   * Dinero real entrando al banco, a través de CRD.CBCR: cubre `PAGO_CUOTA` (un préstamo, sin
   * aportes), `PAGO_MULTIPLE` (varios préstamos, sin aportes) y `COBRO_MIXTO` (uno o varios
   * préstamos MÁS aportes del socio en el mismo depósito) —
   * docs/crd/PLAN-CUTOVER-COBROS-POR-CONTABILIDAD.md y docs/crd/API-COBROS-APROBACION-CONTABILIDAD.md
   * §2. El cobro queda REGISTRADO, pendiente de aprobación: ningún préstamo se modifica y ningún
   * aporte se acredita todavía, así que el diálogo de resultado muestra el detalle completo
   * —préstamos y aportes por separado— pero encabezado como REGISTRADO, no como aplicado.
   */
  private registrarCobroCreditoUnificado(
    entidad: Entidad,
    prestamos: { prestamo: Prestamo; monto: number }[],
    aportes: { clave: ClaveAporteSocio; idTipoAporte: number; valor: number }[],
    usuario: string,
    observacion: string | null,
    fecha: string | null,
    fechaAfectacion: string | null,
    rutaDocumentoRespaldo: string | null,
    decisiones: DecisionExcedente[] = []
  ): void {
    // Con la decisión de excedente, el préstamo baja a lo exigible y el resto va a un aporte `sinDevengo` o a la devolución.
    // Sin decisiones (propiedad apagada o sin excedente) las líneas son exactamente las de siempre.
    const valorDe = (idPrestamo: number, monto: number) =>
      decisiones.find((d) => d.idPrestamo === idPrestamo)?.valorPrestamo ?? monto;
    prestamos = prestamos
      .map((p) => ({ prestamo: p.prestamo, monto: valorDe(p.prestamo.codigo, p.monto) }))
      .filter((p) => p.monto > 0.004);
    const aportesSinDevengo = new Map<number, number>();
    let devolucion = 0;
    for (const d of decisiones) {
      if (d.destino === 'APORTE' && d.idTipoAporte != null) {
        aportesSinDevengo.set(d.idTipoAporte, +((aportesSinDevengo.get(d.idTipoAporte) ?? 0) + d.excedente).toFixed(2));
      } else if (d.destino === 'DEVOLUCION') {
        devolucion = +(devolucion + d.excedente).toFixed(2);
      }
    }

    const cuenta = this.cuentaAsopropDestino();
    // Defensivo: `motivosNoConfirmar()` ya exige cuenta, referencia, comprobante y fecha antes de
    // habilitar el botón — no debería poder llegar acá sin ellos.
    if (!cuenta || !fecha || !fechaAfectacion || !rutaDocumentoRespaldo) {
      this.registrando.set(false);
      this.errorOperacion.set('Faltan datos del respaldo del cobro. Intente nuevamente.');
      this.descartarComprobanteHuerfano(rutaDocumentoRespaldo);
      return;
    }

    // Sin préstamos: REGISTRO_APORTE (líneas de idTipoAporte solas — mismo caso que ya cubrían
    // las líneas de aporte de COBRO_MIXTO, ahora también sin ningún préstamo al lado). Antes esto
    // no llegaba acá: se saltaba CBCR entero por `registrarAporte` directo (2026-08-31, reporte
    // del usuario — el aporte entraba y no generaba contabilidad ni aparecía en ninguna bandeja).
    const tipoOperacion: TipoOperacionCobro = !prestamos.length
      ? 'REGISTRO_APORTE'
      : aportes.length || aportesSinDevengo.size
        ? 'COBRO_MIXTO'
        : prestamos.length > 1
          ? 'PAGO_MULTIPLE'
          : 'PAGO_CUOTA';

    // periodoDevengo: primer día del mes de la fecha del pago (docs/crd/PLAN-APORTES-DEVENGO-CONTRATOS.md
    // D3). Esta pantalla todavía no tiene un selector de período —el devengo es un frente aparte, en
    // curso— así que se asume que el aporte es del mes en que se recibe: es el caso normal de
    // ventanilla, y el único que esta pantalla puede expresar hoy.
    const periodoDevengo = `${(fecha ?? '').slice(0, 7)}-01`;

    const detalles: DetalleCobroCredito[] = [
      ...prestamos.map(({ prestamo, monto }) => ({ idPrestamo: prestamo.codigo, valor: +monto.toFixed(2) })),
      ...aportes.map((a) => ({ idTipoAporte: a.idTipoAporte, periodoDevengo, valor: +a.valor.toFixed(2) })),
      // Excedente a aporte: sin período de devengo (no se manda `periodoDevengo`).
      ...[...aportesSinDevengo].map(([idTipoAporte, valor]) => ({ idTipoAporte, sinDevengo: true, valor })),
      // Excedente a devolución: una sola línea, sin préstamo ni tipo de aporte.
      ...(devolucion > 0.004 ? [{ destinoExcedente: 'DEVOLUCION' as const, valor: devolucion }] : []),
    ];
    const valorTotal = +detalles.reduce((s, d) => s + d.valor, 0).toFixed(2);

    enviarConOmisionDeDuplicado<SolicitudRegistroCobro, ResultadoRegistroCobro>(this.dialog, {
        idEntidad: entidad.codigo,
        tipoOperacion,
        idCuentaBancaria: cuenta.codigo,
        referencia: this.numeroReferencia().trim(),
        rutaRespaldo: rutaDocumentoRespaldo,
        valor: valorTotal,
        fecha,
        fechaAfectacion,
        observacion,
        usuario,
        detalles,
      }, (s) => this.cobroCreditoService.registrar(s)).subscribe((resp) => {
        this.registrando.set(false);
        if (!resp.exito || !resp.resultado) {
          this.errorOperacion.set(resp.mensaje ?? 'No se pudo registrar el cobro.');
          this.descartarComprobanteHuerfano(rutaDocumentoRespaldo);
          return;
        }

        const registro = resp.resultado;
        const lineasDetalle: CobroRegistradoDetalleLinea[] = [
          ...prestamos.map(({ prestamo, monto }) => ({
            tipo: 'prestamo' as const,
            etiqueta: `Préstamo #${prestamo.idAsoprep ?? prestamo.codigo}`,
            valor: +monto.toFixed(2),
          })),
          ...aportes.map((a) => ({
            tipo: 'aporte' as const,
            etiqueta: this.nombreAporte(a.idTipoAporte, a.clave),
            valor: +a.valor.toFixed(2),
          })),
          ...[...aportesSinDevengo].map(([idTipoAporte, valor]) => ({
            tipo: 'aporte' as const,
            etiqueta: `Aporte ${this.nombreTipoExcedente(idTipoAporte)}, sin período de devengo`,
            valor,
          })),
          ...(devolucion > 0.004
            ? [{ tipo: 'devolucion' as const, etiqueta: 'Devolución al partícipe (orden de pago en Tesorería)', valor: devolucion }]
            : []),
        ];
        const esMultilinea = prestamos.length > 1 || aportes.length > 0 || aportesSinDevengo.size > 0 || devolucion > 0.004;

        // No se verifica: muestra el resultado del cobro que el `.subscribe()` de arriba ya
        // registró (recibe los datos por parámetro, sin llamada propia al backend) — no abre una
        // funcionalidad nueva. Mismo criterio que los diálogos de error de cxp/gestion-documentos.
        this.dialog.open(CobroRegistradoDialogComponent, {
          data: {
            tipoOperacion,
            idCobro: registro.idCobro,
            valor: registro.valor,
            contabilidadActiva: registro.contabilidadActiva,
            tituloPrestamo: prestamos.length === 1 && !esMultilinea ? this.tituloPrestamo() : undefined,
            participante: entidad.razonSocial,
            fecha,
            referencia: this.numeroReferencia().trim(),
            detalles: esMultilinea ? lineasDetalle : undefined,
          },
          width: esMultilinea ? '760px' : '640px',
          maxWidth: '96vw',
          autoFocus: false,
        });

        this.resetAsignacion();
        this.montoTotalTexto.set('$0.00');
        this.numeroReferencia.set('');
        this.observacion = '';
        this.archivoComprobante.set(null);
      });
  }

  /** Nombre del tipo de aporte de un excedente, sin números de cuenta. */
  private nombreTipoExcedente(idTipoAporte: number): string {
    return (
      this.tiposExcedenteCache?.tipos.find((t) => t.idTipoAporte === idTipoAporte)?.nombre ??
      this.saldosAporte().find((a) => a.idTipoAporte === idTipoAporte)?.nombre ??
      `tipo ${idTipoAporte}`
    );
  }

  /** Nombre del tipo de aporte, para el detalle del diálogo de resultado. */
  private nombreAporte(idTipoAporte: number, clave: ClaveAporteSocio): string {
    return (
      this.saldosAporte().find((a) => a.idTipoAporte === idTipoAporte)?.nombre ??
      this.etiquetaClaveAporte(clave)
    );
  }

  /** Etiqueta de respaldo cuando el tipo no aparece en `saldosAporte()` (p. ej. recién creado). */
  private etiquetaClaveAporte(clave: ClaveAporteSocio): string {
    switch (clave) {
      case 'cesantia': return 'Cesantía';
      case 'jubilacion': return 'Jubilación';
      case 'cesantiaRV': return 'Cesantía retiro voluntario';
      case 'jubilacionRV': return 'Jubilación retiro voluntario';
      case 'pension': return 'Pensión complementaria';
    }
  }

  /**
   * Archiva el comprobante en el servidor y llama a `continuar(ruta, exito)`.
   *
   * `exito` es `false` solo si había un archivo que subir y la subida falló; con `true` la ruta
   * puede venir en `null` porque el método de pago no exige comprobante (débito de aportes).
   *
   * El vínculo con la operación queda en el otro sentido: el `PagoPrestamo`/`PagoAporte` guarda
   * esta ruta en `PGPRRTRS`/`PGAPRTRS`.
   *
   * @param idPrestamo `null` en un cobro que es solo de aportes: ahí no hay carpeta de préstamo.
   */
  private subirComprobante(
    prestamos: { prestamo: Prestamo; monto: number }[],
    idEntidad: number,
    continuar: (ruta: string | null, exito: boolean) => void
  ): void {
    const archivo = this.archivoComprobante();
    if (!archivo || !this.requiereComprobante()) {
      continuar(null, true);
      return;
    }

    const carpeta =
      prestamos.length === 1
        ? this.comprobantes.carpetaDePrestamo(prestamos[0].prestamo.codigo)
        : prestamos.length > 1
          ? this.comprobantes.carpetaDeCobroMultiple(idEntidad)
          : this.comprobantes.carpetaDeAportes(idEntidad);
    const nombreBase =
      prestamos.length === 1
        ? `${prestamos[0].prestamo.codigo}`
        : prestamos.length > 1
          ? `MULTI-${idEntidad}`
          : `ENTD-${idEntidad}`;

    this.comprobantes.archivar(archivo, carpeta, nombreBase).subscribe((resultado) => {
      if (resultado.error || !resultado.ruta) {
        this.snackBar.open(this.comprobantes.mensajeDeFallo(resultado.error ?? ''), 'Cerrar', { duration: 10000 });
        continuar(null, false);
        return;
      }
      continuar(resultado.ruta, true);
    });
  }

  /**
   * Borra un comprobante que quedó subido pero cuyo pago no llegó a registrarse. Es limpieza: si
   * falla no hay nada que avisarle al usuario, que ya tiene el error del pago en pantalla.
   */
  private descartarComprobanteHuerfano(ruta: string | null): void {
    this.comprobantes.descartar(ruta);
  }

  /**
   * Catálogo completo de tipos de aporte (los 25 de `CRD.TPAP`, sin filtrar por entidad),
   * cargado bajo demanda y cacheado — NO se pide en cada selección de partícipe, solo la primera
   * vez que hace falta resolver pensión y `saldosAporte()` no trajo la fila.
   *
   * Un fallo NO se cachea: el próximo cobro reintenta el `GET` en vez de quedar bloqueado hasta
   * refrescar la pantalla.
   */
  private catalogoTipoAporte: TipoAporte[] | null = null;
  private cargandoCatalogoTipoAporte = false;
  private esperandoCatalogoTipoAporte: ((catalogo: TipoAporte[] | null) => void)[] = [];

  private obtenerCatalogoTipoAporte(callback: (catalogo: TipoAporte[] | null) => void): void {
    if (this.catalogoTipoAporte) {
      callback(this.catalogoTipoAporte);
      return;
    }
    this.esperandoCatalogoTipoAporte.push(callback);
    if (this.cargandoCatalogoTipoAporte) return;

    this.cargandoCatalogoTipoAporte = true;
    this.tipoAporteService.getAll().subscribe({
      next: (tipos) => {
        this.cargandoCatalogoTipoAporte = false;
        this.catalogoTipoAporte = tipos ?? [];
        this.esperandoCatalogoTipoAporte.splice(0).forEach((cb) => cb(this.catalogoTipoAporte));
      },
      error: () => {
        this.cargandoCatalogoTipoAporte = false;
        this.esperandoCatalogoTipoAporte.splice(0).forEach((cb) => cb(null));
      },
    });
  }

  /**
   * Resuelve un `idTipoAporte` por nombre contra el catálogo completo — mismo fragmento y misma
   * normalización sin tildes que `saldoPorNombre`/`idTipoAportePara`. `null` si el catálogo no se
   * pudo cargar, si ninguna fila matchea, o si matchea más de una: no se adivina (§5.2/§5.6 del
   * contrato de pensión complementaria, corregido 2026-09-16).
   */
  private resolverIdTipoAportePorCatalogo(fragmento: string, callback: (idTipoAporte: number | null) => void): void {
    this.obtenerCatalogoTipoAporte((catalogo) => {
      if (!catalogo) {
        callback(null);
        return;
      }
      const coincidencias = catalogo.filter((t) =>
        (t.nombre ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(fragmento)
      );
      callback(coincidencias.length === 1 ? coincidencias[0].codigo : null);
    });
  }

  /**
   * Renglones de aporte del socio a registrar, ya resueltos a su `idTipoAporte`.
   *
   * Cesantía, jubilación y sus cuentas de retiro voluntario: si alguna está marcada y no se puede resolver
   * contra `saldosAporte()`, `callback(null, ...)` — se bloquea el cobro ENTERO, igual que antes.
   *
   * Pensión es distinta a propósito (§5.6 del contrato, corregido 2026-09-16): un jubilado sin
   * movimientos de tipo 23 todavía (dato migrado, nunca procesado por `procesarJubilacion`) no
   * tiene fila en `saldosAporte()` — ahí se cae al catálogo completo. Si tampoco así se resuelve
   * (catálogo inalcanzable o, algo que hoy no debería pasar, más de una coincidencia), NO se
   * bloquea el cobro completo: se excluye solo la línea de pensión y se avisa por qué, dejando
   * que préstamo/cesantía/jubilación se cobren igual.
   */
  private resolverAportes(
    callback: (
      aportes: { clave: ClaveAporteSocio; idTipoAporte: number; valor: number }[] | null,
      avisoPension: string | null
    ) => void
  ): void {
    const renglones: { clave: ClaveAporteSocio; idTipoAporte: number; valor: number }[] = [];

    for (const clave of CLAVES_ORIGEN_APORTE) {
      if (!this.cuentaChecked[clave]) continue;
      const valor = +this.parseMoneda(this.cuentaMontoTexto[clave]).toFixed(2);
      if (valor <= 0.004) continue;
      const idTipoAporte = this.idTipoAportePara(clave);
      if (idTipoAporte == null) {
        callback(null, null);
        return;
      }
      renglones.push({ clave, idTipoAporte, valor });
    }

    if (!this.cuentaChecked.pension) {
      callback(renglones, null);
      return;
    }
    const valorPension = +this.parseMoneda(this.cuentaMontoTexto.pension).toFixed(2);
    if (valorPension <= 0.004) {
      callback(renglones, null);
      return;
    }

    const idDesdeSaldos = this.idTipoAportePara('pension');
    if (idDesdeSaldos != null) {
      renglones.push({ clave: 'pension', idTipoAporte: idDesdeSaldos, valor: valorPension });
      callback(renglones, null);
      return;
    }

    this.resolverIdTipoAportePorCatalogo('pension', (idTipoAporte) => {
      if (idTipoAporte != null) {
        renglones.push({ clave: 'pension', idTipoAporte, valor: valorPension });
        callback(renglones, null);
        return;
      }
      callback(
        renglones,
        'No se pudo determinar el tipo de aporte de pensión complementaria: esa línea NO se va a incluir en el cobro; el resto se registra igual.'
      );
    });
  }

  /**
   * Registra un aporte por tipo y llama a `continuar` con los que se guardaron.
   *
   * Cada renglón es su propia transacción: si uno falla, los anteriores ya quedaron guardados. Por
   * eso el fallo no aborta el flujo —el comprobante tiene que reflejar lo que realmente entró— sino
   * que se avisa aparte cuáles no se pudieron registrar.
   */
  private registrarAportesDelSocio(
    idEmpresa: number,
    idEntidad: number,
    renglones: { clave: ClaveAporteSocio; idTipoAporte: number; valor: number }[],
    usuario: string,
    observacion: string | null,
    fecha: string | null,
    rutaDocumentoRespaldo: string | null,
    continuar: (registrados: ResultadoRegistroAporte[]) => void
  ): void {
    if (!renglones.length) {
      continuar([]);
      return;
    }

    const llamadas = renglones.map((r) =>
      this.operaciones.registrarAporte({
        idEmpresa,
        idEntidad,
        idTipoAporte: r.idTipoAporte,
        valor: r.valor,
        usuario,
        observacion,
        fechaTransaccion: fecha,
        // El mismo comprobante respalda todos los renglones: es un solo recibo del socio.
        rutaDocumentoRespaldo,
      })
    );

    forkJoin(llamadas).subscribe((respuestas) => {
      const registrados: ResultadoRegistroAporte[] = [];
      const fallidos: string[] = [];
      respuestas.forEach((resp, i) => {
        if (resp.exito && resp.resultado) {
          registrados.push(resp.resultado);
        } else {
          fallidos.push(`${this.nombreAporte(renglones[i].idTipoAporte, renglones[i].clave)} (${this.formatMoneda(renglones[i].valor)}): ${mensajeDeRespuesta(resp)}`);
        }
      });

      if (fallidos.length) {
        this.snackBar.open(`No se pudo registrar: ${fallidos.join(' · ')}`, 'Entendido', { duration: 12000 });
      }
      continuar(registrados);
    });
  }

  /** El backend guarda una sola observación: se le agregan los datos del comprobante. */
  private armarObservacion(): string | null {
    const partes: string[] = [];
    if (this.observacion.trim()) partes.push(this.observacion.trim());
    if (this.metodoPago() === 'transferencia') partes.push('Transferencia bancaria');
    if (this.metodoPago() === 'deposito') partes.push('Depósito directo');
    if (this.numeroReferencia().trim()) partes.push(`Ref. ${this.numeroReferencia().trim()}`);
    const cuenta = this.cuentaAsopropDestino();
    if (cuenta && this.metodoPago() !== 'debito') {
      partes.push(`Cta. ${cuenta.banco?.nombre ?? ''} ${cuenta.numeroCuenta ?? ''}`.trim());
    }
    const texto = partes.join(' · ');
    return texto ? texto.slice(0, 200) : null;
  }

  private mostrarRecibo(
    tipo: 'PAGO_MANUAL' | 'PAGO_APORTES' | 'REGISTRO_APORTE',
    mensaje: string | undefined,
    fecha: string | null,
    resultado: ResultadoPagoCuota | undefined,
    movimientosAporte: MovimientoAporte[],
    aportesRegistrados: ResultadoRegistroAporte[],
    rutaComprobante: string | null
  ): void {
    const nombres: Record<number, string> = {};
    for (const a of this.saldosAporte()) nombres[a.idTipoAporte] = a.nombre;

    const extras: { label: string; valor: string }[] = [];
    if (rutaComprobante) {
      // El cobro no llega hasta acá sin el comprobante archivado, así que la ruta es la definitiva:
      // la misma que quedó guardada en PGPRRTRS/PGAPRTRS.
      extras.push({ label: 'Comprobante adjunto', valor: this.archivoComprobante()?.name ?? '—' });
      extras.push({ label: 'Archivado en', valor: rutaComprobante });
    }

    // No se verifica: `mostrarRecibo` recibe el resultado de una operación ya autorizada por
    // parámetro y solo lo muestra, sin llamada propia al backend — no abre una funcionalidad nueva.
    this.dialog.open(ReciboOperacionDialogComponent, {
      data: {
        tipo,
        tituloPrestamo: tipo === 'REGISTRO_APORTE' ? 'Aportes del socio' : this.tituloPrestamo(),
        participante: this.entidadSeleccionada()?.razonSocial ?? undefined,
        mensaje,
        fecha: fecha ?? undefined,
        pago: resultado,
        movimientosAporte,
        aportesRegistrados: aportesRegistrados.length ? aportesRegistrados : undefined,
        nombresTipoAporte: nombres,
        detalleExtra: extras.length ? extras : undefined,
      },
      width: '880px',
      maxWidth: '96vw',
      autoFocus: false,
    });

    this.recargarPrestamo();
    this.resetAsignacion();
    this.montoTotalTexto.set('$0.00');
    this.numeroReferencia.set('');
    this.observacion = '';
    this.archivoComprobante.set(null);
  }

  private registrarError(codigo: string | undefined, mensaje: string): void {
    this.errorCodigo.set(String(codigo ?? ''));
    this.errorOperacion.set(mensaje);
  }

  /** Vuelve a leer préstamo, cuotas y saldos tras cualquier operación que los modifique. */
  private recargarPrestamo(): void {
    const entidad = this.entidadSeleccionada();
    if (!entidad) return;
    this.cargarPrestamos(entidad.codigo);
    this.cargarSaldosAporte(entidad.codigo);
  }

  // ================= operaciones sobre el préstamo =================

  /**
   * Contexto para los diálogos, con los saldos recalculados desde las cuotas. `contextoDesdePrestamo`
   * copia `saldoTotal`/`saldoCapital` de PRST, que están congelados desde la última carga de
   * Petrocomercial: si se pasaran tal cual, los diálogos mostrarían el capital de hace meses y
   * validarían contra una deuda que ya no existe.
   */
  private contextoActual(): ContextoPrestamo | null {
    const prestamo = this.prestamoVigente();
    if (!prestamo) return null;
    return {
      ...contextoDesdePrestamo(prestamo, this.entidadSeleccionada()?.razonSocial),
      saldoTotal: this.saldoTotalPrestamo(),
      saldoCapital: this.saldoCapitalPrestamo(),
      valorCuota: this.valorCuotaPrestamo(),
      respaldoSugerido: this.respaldoSugerido(),
    };
  }

  /**
   * Banco, referencia y comprobante que ya se cargaron en la pantalla, para que los diálogos los
   * precarguen. En débito de aportes no hay nada que sugerir: el dinero no entró de fuera.
   */
  private respaldoSugerido() {
    if (this.metodoPago() === 'debito') return null;
    return {
      metodo: this.metodoPago() as MetodoCobro,
      cuenta: this.cuentaAsopropDestino(),
      referencia: this.numeroReferencia(),
      archivo: this.archivoComprobante(),
    };
  }

  tituloPrestamo(): string {
    return this.contextoActual()?.titulo ?? 'Préstamo';
  }

  /**
   * Monto con el que se precarga el campo de valor de los diálogos de operación. Se prefiere el
   * asignado a la fila del préstamo cuando existe (es el que realmente va al crédito) y si no, el
   * total tecleado en «Monto del pago».
   */
  private valorSugeridoParaDialogo(): number {
    const asignadoAlPrestamo = this.montoPrestamo();
    if (asignadoAlPrestamo > 0.004) return +asignadoAlPrestamo.toFixed(2);
    return +Math.max(this.montoTotal(), 0).toFixed(2);
  }

  abrirPago(modoInicial: 'efectivo' | 'aportes' = 'efectivo'): void {
    const contexto = this.contextoActual();
    if (!contexto) return;
    this.permisosService.ejecutarSiPermitido(
      Permisos.CRD_COBROS_PERSONALES_PAGO_DE_PRESTAMO,
      () => {
        this.dialog
          .open(PagoPrestamoDialogComponent, {
            data: { ...contexto, modoInicial },
            width: '780px',
            maxWidth: '96vw',
            autoFocus: false,
          })
          .afterClosed()
          .subscribe((salida?: SalidaDialogoPago) => this.procesarSalida(salida));
      },
      (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 4000 }),
    );
  }

  abrirAbonoCapital(): void {
    const contexto = this.contextoActual();
    if (!contexto) return;
    this.permisosService.ejecutarSiPermitido(
      Permisos.CRD_COBROS_PERSONALES_ABONO_A_CAPITAL,
      () => {
        this.dialog
          .open(AbonoCapitalDialogComponent, {
            data: { ...contexto, valorSugerido: this.valorSugeridoParaDialogo() },
            width: '820px',
            maxWidth: '96vw',
            autoFocus: false,
          })
          .afterClosed()
          .subscribe((salida?: SalidaDialogoPago) => this.procesarSalida(salida));
      },
      (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 4000 }),
    );
  }

  abrirPrecancelacion(): void {
    const contexto = this.contextoActual();
    if (!contexto) return;
    this.permisosService.ejecutarSiPermitido(
      Permisos.CRD_COBROS_PERSONALES_PRECANCELACION,
      () => {
        this.dialog
          .open(PrecancelacionDialogComponent, {
            data: contexto,
            width: '820px',
            maxWidth: '96vw',
            autoFocus: false,
          })
          .afterClosed()
          .subscribe((salida?: SalidaDialogoPago) => this.procesarSalida(salida));
      },
      (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 4000 }),
    );
  }

  abrirHistorial(): void {
    const contexto = this.contextoActual();
    if (!contexto) return;
    this.dialog
      .open(HistorialOperacionesDialogComponent, {
        data: contexto,
        width: '840px',
        maxWidth: '96vw',
        autoFocus: false,
      })
      .afterClosed()
      // Siempre se recarga: cerrar con Esc o clic fuera no devuelve resultado, y para entonces
      // el usuario ya pudo haber anulado una operación desde el diálogo.
      .subscribe(() => this.recargarPrestamo());
  }

  /**
   * Encadena las derivaciones que sugiere la guía: cuando un flujo se rechaza porque en realidad
   * corresponde otro (pagar antes de abonar, precancelar en vez de pagar de más), el diálogo se
   * cierra devolviendo la acción y acá se abre el flujo correcto sin perder el préstamo elegido.
   */
  private procesarSalida(salida?: SalidaDialogoPago): void {
    if (!salida) return;
    switch (salida.accion) {
      case 'aplicado':
      case 'anulado':
        this.recargarPrestamo();
        this.resetAsignacion();
        this.montoTotalTexto.set('$0.00');
        break;
      case 'ir-a-pagar':
        this.abrirPago('efectivo');
        break;
      case 'ir-a-precancelar':
        this.abrirPrecancelacion();
        break;
      case 'ir-a-abonar':
        this.abrirAbonoCapital();
        break;
    }
  }

  // ================= utilidades =================

  formatMoneda(n: number | null | undefined): string {
    // 'es-EC' formats with a decimal comma ("500,00"), which parseMoneda() then mis-reads as
    // thousands (stripping the comma turns it into "50000") — use 'en-US' so format/parse round-trip.
    return '$' + (n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  parseMoneda(texto: string | null | undefined): number {
    if (!texto) return 0;
    const n = parseFloat(String(texto).replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? 0 : n;
  }
}
