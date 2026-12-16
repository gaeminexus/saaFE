import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { avisarPagoRetroactivo } from '../../dialog/pagos/aviso-pago-retroactivo-dialog.component';
import { MatSnackBar } from '@angular/material/snack-bar';

import { ConfirmDialogComponent, ConfirmDialogData } from '../../../../shared/basics/confirm-dialog/confirm-dialog.component';
import { MaterialFormModule } from '../../../../shared/modules/material-form.module';
import { DatosBusqueda } from '../../../../shared/model/datos-busqueda/datos-busqueda';
import { TipoComandosBusqueda } from '../../../../shared/model/datos-busqueda/tipo-comandos-busqueda';
import { TipoDatosBusqueda } from '../../../../shared/model/datos-busqueda/tipo-datos-busqueda';
import { empresaSesionCodigo } from '../../../../shared/services/empresa-sesion';
import { FuncionesDatosService } from '../../../../shared/services/funciones-datos.service';
import { usuarioSesion } from '../../../../shared/services/usuario-sesion';
import { PermisosService } from '../../../../shared/services/permisos.service';
import { Permisos } from '../../../../shared/model/permisos';

import { AbonoCapitalDialogComponent } from '../../dialog/pagos/abono-capital-dialog.component';
import { ContextoPrestamo, SalidaDialogoPago, contextoDesdePrestamo } from '../../dialog/pagos/contexto-prestamo';
import { HistorialOperacionesDialogComponent } from '../../dialog/pagos/historial-operaciones-dialog.component';
import { PagoPrestamoDialogComponent } from '../../dialog/pagos/pago-prestamo-dialog.component';
import { PrecancelacionDialogComponent } from '../../dialog/pagos/precancelacion-dialog.component';
import { ReciboOperacionDialogComponent } from '../../dialog/pagos/recibo-operacion-dialog.component';
import { DetallePrestamo } from '../../model/detalle-prestamo';
import { Entidad } from '../../model/entidad';
import { GarantePrestamo } from '../../model/garante-prestamo';
import { NOMBRE_ESTADO_PRESTAMO, TOLERANCIA_MONTO, admiteOperaciones } from '../../model/pagos/catalogos-pago';
import { ResultadoPagoCuota, SaldoAporte } from '../../model/pagos/operaciones-pago';
import { DesgloseAporte, MovimientoAporte, mensajeDeRespuesta } from '../../model/pagos/respuesta-pago';
import { Prestamo } from '../../model/prestamo';
import { ComprobanteCobroService } from '../../service/comprobante-cobro.service';
import { DetallePrestamoService } from '../../service/detalle-prestamo.service';
import { EntidadService } from '../../service/entidad.service';
import { GarantePrestamoService } from '../../service/garante-prestamo.service';
import { OperacionesPagoPrestamoService } from '../../service/operaciones-pago-prestamo.service';
import { PagoPrestamoService } from '../../service/pago-prestamo.service';
import { PrestamoService } from '../../service/prestamo.service';
import { ComponentesPagados, SaldoPrestamoService } from '../../service/saldo-prestamo.service';
import { pendientesALaFecha, textoDePendiente } from '../../util/pendientes-a-la-fecha';

/** Fondo disponible del partícipe y cuánto decide usar de él en este cruce. */
interface FondoAporte {
  idTipoAporte: number;
  nombre: string;
  saldo: number;
  texto: string;
}

type EstadoCobertura = 'cubierta' | 'parcial' | 'pendiente';

interface CoberturaCuota {
  idDetalle: number;
  numeroCuota: number | null;
  vencimiento: Date | null;
  capital: number;
  interes: number;
  /** `cuotas[].total` de `pendienteALaFecha`: lo que falta pagar con la mora a la fecha del cruce. */
  pendiente: number;
  aplicado: number;
  estado: EstadoCobertura;
}

type EstadoCruce = 'pendiente' | 'procesando' | 'ok' | 'error';

interface PrestamoCruce {
  prestamo: Prestamo;
  cuotas: DetallePrestamo[];
  open: boolean;
  montoTexto: string;
  nota: string | null;
  estado: EstadoCruce;
  mensaje: string | null;
  idEvento: number | null;
  resultado: ResultadoPagoCuota | null;
  movimientos: MovimientoAporte[];
  /** De quién salieron los aportes del cruce aplicado (deudor o garante), para el resultado y el comprobante. */
  aportesDe: string | null;
  /**
   * Tabla de amortización COMPLETA del préstamo (todas las cuotas, no solo las de saldo > 0),
   * para reconstruir el saldo de capital y mostrar capital e interés pactados. `cuotas` (arriba)
   * NO sirve para esto: se filtra en el criterio de búsqueda por `DTPRSLDO > 0`, que en créditos
   * migrados de Petrocomercial puede venir en 0 en cuotas que en realidad siguen pendientes.
   */
  cuotasCompletas: DetallePrestamo[];
  /** ¿Ya volvió la consulta de `cuotasCompletas`? Distingue «vacío» de «todavía no llegó». */
  cuotasCompletasCargadas: boolean;
  /** ¿Ya volvieron los pagos vigentes de PGPR de este préstamo? Ver `saldoCapitalDe()`. */
  pagosCargados: boolean;
}

/**
 * Cruce de valores: cancelar cuotas de préstamo con el saldo de aportes del partícipe.
 *
 * Se apoya en `POST /prst/pagarConAportes` (§5 de la guía), que aplica el pago en cascada desde la
 * cuota más antigua con la prelación desgravamen → mora → interés vencido → interés → capital →
 * seguro. Por eso la pantalla ya no permite dirigir dinero a una cuota puntual: el usuario decide
 * cuánto va a cada préstamo y de qué tipos de aporte sale, y la tabla de cuotas es una
 * proyección de cómo caería ese monto.
 *
 * Cada préstamo es una llamada aparte: el backend no tiene una operación que abarque varios
 * créditos, así que un cruce sobre N préstamos son N transacciones independientes, cada una
 * anulable por separado desde el historial.
 */
@Component({
  selector: 'app-cruce-de-valores',
  standalone: true,
  imports: [CommonModule, FormsModule, MaterialFormModule],
  templateUrl: './cruce-de-valores.component.html',
  styleUrl: './cruce-de-valores.component.scss',
})
export class CruceDeValoresComponent {
  private entidadService = inject(EntidadService);
  private prestamoService = inject(PrestamoService);
  private detallePrestamoService = inject(DetallePrestamoService);
  private pagoPrestamoService = inject(PagoPrestamoService);
  private operaciones = inject(OperacionesPagoPrestamoService);
  private saldoPrestamo = inject(SaldoPrestamoService);
  private funcionesDatos = inject(FuncionesDatosService);
  private snackBar = inject(MatSnackBar);
  private permisosService = inject(PermisosService);
  private dialog = inject(MatDialog);
  private garanteService = inject(GarantePrestamoService);
  private comprobantes = inject(ComprobanteCobroService);

  /**
   * Lo realmente cobrado a cada cuota, acumulado desde CRD.PGPR e indexado por
   * `DetallePrestamo.codigo` (los códigos de cuota son únicos entre créditos). Junto con
   * `cuotasCompletas` de cada `PrestamoCruce`, alimenta `saldoCapitalDe()`.
   */
  private pagosPorCuota = signal<Record<number, ComponentesPagados>>({});

  /** Lo pendiente de cada préstamo con la mora a la fecha del cruce. */
  private pendientes = pendientesALaFecha(
    computed(() => this.prestamosCruce().map((pc) => pc.prestamo.codigo)),
    () => this.fechaPago(),
  );

  readonly hoy = new Date();

  // ---- búsqueda (mismos criterios que Cobros Personales, para consistencia entre pantallas) ----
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
  cargandoSaldos = signal(false);
  prestamosCruce = signal<PrestamoCruce[]>([]);

  /** Fondos disponibles por tipo de aporte vigente, tal como los agrega la base de datos. */
  fondos: FondoAporte[] = [];
  private fondosVersion = signal(0);

  fechaPago = signal<Date>(new Date());
  observacion = '';

  // ---- pago con los aportes del garante (DISENO-PAGO-CON-APORTES-DEL-GARANTE §G3) ----
  /** Garante activo partícipe (con `idEntidad`) de cada préstamo, por código de préstamo. */
  garantesPorPrestamo = signal<Record<number, GarantePrestamo>>({});
  /**
   * Si no es `null`, los fondos de la pantalla son los del garante y solo ese préstamo se puede
   * cruzar: el garante es de un préstamo, así que no se mezcla con los demás en un mismo pozo.
   */
  garanteActivo = signal<{ codigoPrestamo: number; garante: GarantePrestamo } | null>(null);
  /** Autorización firmada del garante: obligatoria con aportes del garante. */
  respaldoGarante = signal<File | null>(null);
  errorRespaldoGarante = signal<string | null>(null);
  readonly aceptaRespaldo = this.comprobantes.extensionesAceptadas;

  // Los objetos de prestamosCruce se mutan directamente (monto, nota, estado) en vez de
  // reconstruirse; este contador fuerza a los computed() de abajo a recalcular tras cada mutación.
  private version = signal(0);
  private bump(): void {
    this.version.update((v) => v + 1);
  }

  registrando = signal(false);
  cruceRegistrado = signal(false);
  resumenCruce = signal<{ exitosos: number; fallidos: number; total: number } | null>(null);

  // ---- totales ----

  saldoDisponibleTotal = computed(() => {
    this.fondosVersion();
    return +this.fondos.reduce((s, f) => s + Math.max(f.saldo, 0), 0).toFixed(2);
  });

  fondoDisponibleTotal = computed(() => {
    this.fondosVersion();
    return +this.fondos.reduce((s, f) => s + this.parseMoneda(f.texto), 0).toFixed(2);
  });

  fondoUtilizadoTotal = computed(() => {
    this.version();
    return +this.prestamosCruce().reduce((s, pc) => s + this.parseMoneda(pc.montoTexto), 0).toFixed(2);
  });

  fondoRestante = computed(() => +(this.fondoDisponibleTotal() - this.fondoUtilizadoTotal()).toFixed(2));

  hayExcesoEnAlgunFondo = computed(() => {
    this.fondosVersion();
    return this.fondos.some((f) => this.parseMoneda(f.texto) > f.saldo + TOLERANCIA_MONTO);
  });

  tieneSeleccion = computed(() => this.fondoUtilizadoTotal() > 0.004);

  prestamosACruzar = computed(() => {
    this.version();
    return this.prestamosCruce().filter(
      (pc) => this.parseMoneda(pc.montoTexto) > 0.004 && !this.bloqueadoPorGarante(pc)
    );
  });

  /**
   * Por qué los saldos a la fecha del cruce no permiten confirmar, o `null`. También atrapa un monto
   * asignado antes de cambiar la fecha del cruce y que ahora supera el saldo.
   */
  bloqueoPorSaldos = computed<string | null>(() => {
    for (const pc of this.prestamosACruzar()) {
      const e = this.pendientes.de(pc.prestamo.codigo);
      const id = pc.prestamo.idAsoprep ?? pc.prestamo.codigo;
      if (e.tipo === 'calculando') return `Calculando el saldo del préstamo #${id} a la fecha del cruce…`;
      if (e.tipo === 'error') return `No se pudo calcular el saldo del préstamo #${id} a la fecha del cruce: ${e.mensaje}`;
      const monto = this.parseMoneda(pc.montoTexto);
      if (monto > e.datos.totalPendiente + TOLERANCIA_MONTO) {
        return `El monto asignado al préstamo #${id} (${this.formatMoneda(monto)}) supera su saldo a la fecha del cruce (${this.formatMoneda(e.datos.totalPendiente)}). Ajuste el monto.`;
      }
    }
    return null;
  });

  hayErrorDeSaldos = computed(() =>
    this.prestamosACruzar().some((pc) => this.pendientes.de(pc.prestamo.codigo).tipo === 'error')
  );

  puedeConfirmar = computed(
    () =>
      this.tieneSeleccion() &&
      !this.bloqueoPorSaldos() &&
      (!this.garanteActivo() || this.respaldoGarante() != null) &&
      !this.hayExcesoEnAlgunFondo() &&
      this.fondoRestante() >= -TOLERANCIA_MONTO &&
      !this.registrando()
  );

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

  seleccionarEntidad(entidad: Entidad): void {
    this.entidadSeleccionada.set(entidad);
    this.mostrandoResultados.set(false);
    this.cargarDatosParticipante(entidad);
  }

  volverABuscar(): void {
    this.mostrandoResultados.set(true);
    this.entidadSeleccionada.set(null);
  }

  private cargarDatosParticipante(entidad: Entidad): void {
    this.prestamosCruce.set([]);
    this.fondos = [];
    this.fondosVersion.update((v) => v + 1);
    this.cruceRegistrado.set(false);
    this.resumenCruce.set(null);
    this.observacion = '';
    this.reiniciarFuenteGarante();

    this.cargarPrestamos(entidad.codigo);
    this.cargarSaldos(entidad.codigo);
  }

  /**
   * Se traen todos los préstamos del partícipe y se descartan los terminales por `idEstado`
   * (3, 4 y 5). El filtro va del lado del cliente porque el estado que evalúan los servicios de
   * pago está en `PRST.idEstado`, no en `estadoPrestamo`: filtrar por `estadoPrestamo = 2` dejaba
   * fuera los créditos de plazo vencido y en mora, que sí se pueden cruzar.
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
        const wrappers: PrestamoCruce[] = (prestamos ?? [])
          .filter((p) => admiteOperaciones(p.idEstado))
          .map((p) => ({
            prestamo: p,
            cuotas: [],
            open: false,
            montoTexto: '',
            nota: null,
            estado: 'pendiente' as EstadoCruce,
            mensaje: null,
            idEvento: null,
            resultado: null,
            movimientos: [],
            aportesDe: null,
            cuotasCompletas: [],
            cuotasCompletasCargadas: false,
            pagosCargados: false,
          }));
        this.prestamosCruce.set(wrappers);
        this.pendientes.recargar();
        wrappers.forEach((pc) => {
          this.cargarCuotas(pc);
          this.cargarCuotasCompletas(pc);
          this.cargarPagosPrestamo(pc);
          this.cargarGarante(pc);
        });
      },
      error: () => {
        this.cargandoPrestamos.set(false);
        this.snackBar.open('No se pudieron cargar los préstamos del partícipe.', 'Cerrar', { duration: 4000 });
      },
    });
  }

  /** Garante activo del préstamo (`GET /grpr/prestamo/{id}`). Solo cuenta si es partícipe; si falla, sin garante. */
  private cargarGarante(pc: PrestamoCruce): void {
    this.garanteService.porPrestamo(pc.prestamo.codigo).subscribe({
      next: (g) => {
        if (g?.codigo && g.idEntidad && g.estado !== 0) {
          this.garantesPorPrestamo.update((m) => ({ ...m, [pc.prestamo.codigo]: g }));
        }
      },
      error: () => {},
    });
  }

  garanteDe(pc: PrestamoCruce): GarantePrestamo | null {
    return this.garantesPorPrestamo()[pc.prestamo.codigo] ?? null;
  }

  bloqueadoPorGarante(pc: PrestamoCruce): boolean {
    const activo = this.garanteActivo();
    return !!activo && activo.codigoPrestamo !== pc.prestamo.codigo;
  }

  usaGarante(pc: PrestamoCruce): boolean {
    return this.garanteActivo()?.codigoPrestamo === pc.prestamo.codigo;
  }

  /** Cambia la fuente de los aportes de un préstamo. Los fondos se recargan y los montos se limpian. */
  elegirFuente(pc: PrestamoCruce, fuente: 'deudor' | 'garante'): void {
    const entidad = this.entidadSeleccionada();
    const garante = this.garanteDe(pc);
    if (!entidad) return;
    if (fuente === 'garante' && !garante?.idEntidad) return;
    if ((fuente === 'garante') === this.usaGarante(pc)) return;

    for (const p of this.prestamosCruce()) {
      p.montoTexto = '';
      p.nota = null;
    }
    this.respaldoGarante.set(null);
    this.errorRespaldoGarante.set(null);
    if (fuente === 'garante' && garante) {
      this.garanteActivo.set({ codigoPrestamo: pc.prestamo.codigo, garante });
    } else {
      this.garanteActivo.set(null);
    }
    this.fondos = [];
    this.fondosVersion.update((v) => v + 1);
    this.recargarSaldos();
    this.bump();
  }

  private reiniciarFuenteGarante(): void {
    this.garantesPorPrestamo.set({});
    this.garanteActivo.set(null);
    this.respaldoGarante.set(null);
    this.errorRespaldoGarante.set(null);
  }

  /** Recarga los saldos de quien pone los aportes ahora: el garante si está activo, si no el deudor. */
  private recargarSaldos(): void {
    const garante = this.garanteActivo()?.garante;
    const codigo = garante?.idEntidad ?? this.entidadSeleccionada()?.codigo;
    if (codigo != null) this.cargarSaldos(codigo);
  }

  alElegirRespaldo(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0] ?? null;
    input.value = '';
    if (!archivo) return;
    const problema = this.comprobantes.problemaDelArchivo(archivo);
    this.errorRespaldoGarante.set(problema);
    this.respaldoGarante.set(problema ? null : archivo);
  }

  quitarRespaldo(): void {
    this.respaldoGarante.set(null);
    this.errorRespaldoGarante.set(null);
  }

  /**
   * Saldos por tipo de aporte agregados por la base de datos. Sustituye a la descarga completa de
   * CRD.APRT que hacía esta pantalla, que es la causa conocida del OutOfMemoryError de WildFly.
   */
  private cargarSaldos(codigoEntidad: number): void {
    this.cargandoSaldos.set(true);
    this.operaciones.saldosPorEntidad(codigoEntidad).subscribe((resp) => {
      this.cargandoSaldos.set(false);
      if (!resp.exito) {
        this.fondos = [];
        this.fondosVersion.update((v) => v + 1);
        this.snackBar.open(`No se pudieron cargar los saldos de aportes: ${mensajeDeRespuesta(resp)}`, 'Cerrar', { duration: 5000 });
        return;
      }
      // Un saldo 0 o negativo indica inconsistencia de datos: no se ofrece pagar con ese tipo.
      this.fondos = (resp.resultado ?? [])
        .filter((a) => (a.saldo ?? 0) > 0.004)
        .map((a: SaldoAporte) => ({
          idTipoAporte: a.idTipoAporte,
          nombre: a.nombre,
          saldo: +(a.saldo ?? 0).toFixed(2),
          texto: '',
        }));
      this.fondosVersion.update((v) => v + 1);
    });
  }

  private cargarCuotas(pc: PrestamoCruce): void {
    const criterioPrestamo = new DatosBusqueda();
    criterioPrestamo.asignaValorConCampoPadre(TipoDatosBusqueda.LONG, 'prestamo', 'codigo', String(pc.prestamo.codigo), TipoComandosBusqueda.IGUAL);

    const criterioSaldo = new DatosBusqueda();
    criterioSaldo.asignaUnCampoSinTrunc(TipoDatosBusqueda.DOUBLE, 'saldo', '0', TipoComandosBusqueda.MAYOR);

    const criterioOrdenCuota = new DatosBusqueda();
    criterioOrdenCuota.orderBy('numeroCuota');
    criterioOrdenCuota.setTipoOrden(DatosBusqueda.ORDER_ASC);

    this.detallePrestamoService.selectByCriteria([criterioPrestamo, criterioSaldo, criterioOrdenCuota]).subscribe({
      next: (cuotas) => {
        // `fechaVencimiento` llega como arreglo `[y,m,d,h,mi]`; sin normalizar, el pipe `date` de la
        // proyección de cobertura tira NG02100 (ver AbonoCapitalDialogComponent.formatFecha).
        pc.cuotas = (cuotas ?? [])
          .filter((c) => (c.saldo ?? 0) > 0.004)
          .map((c) => ({
            ...c,
            fechaVencimiento: this.funcionesDatos.convertirFechaDesdeBackend(c.fechaVencimiento) as Date,
          }));
        this.bump();
      },
      error: () => this.snackBar.open(`No se pudo cargar el detalle de cuotas del préstamo #${pc.prestamo.idAsoprep}.`, 'Cerrar', { duration: 4000 }),
    });
  }

  /**
   * Tabla de amortización COMPLETA del préstamo (sin el filtro `DTPRSLDO > 0` de `cargarCuotas`),
   * para poder reconstruir el saldo de capital igual que Cobros Personales — ver `saldoCapitalDe()`.
   */
  private cargarCuotasCompletas(pc: PrestamoCruce): void {
    const criterioPrestamo = new DatosBusqueda();
    criterioPrestamo.asignaValorConCampoPadre(TipoDatosBusqueda.LONG, 'prestamo', 'codigo', String(pc.prestamo.codigo), TipoComandosBusqueda.IGUAL);

    const criterioOrdenCuota = new DatosBusqueda();
    criterioOrdenCuota.orderBy('numeroCuota');
    criterioOrdenCuota.setTipoOrden(DatosBusqueda.ORDER_ASC);

    this.detallePrestamoService.selectByCriteria([criterioPrestamo, criterioOrdenCuota]).subscribe({
      next: (cuotas) => {
        pc.cuotasCompletas = cuotas ?? [];
        pc.cuotasCompletasCargadas = true;
        this.bump();
      },
      // Sin este dato el saldo de capital cae al `Prestamo.saldoCapital` crudo (ver saldoCapitalDe).
      error: () => {},
    });
  }

  /** Pagos vigentes de PGPR del préstamo, acumulados por cuota — ver `saldoCapitalDe()`. */
  private cargarPagosPrestamo(pc: PrestamoCruce): void {
    const criterioPrestamo = new DatosBusqueda();
    criterioPrestamo.asignaValorConCampoPadre(TipoDatosBusqueda.LONG, 'prestamo', 'codigo', String(pc.prestamo.codigo), TipoComandosBusqueda.IGUAL);

    this.pagoPrestamoService.selectByCriteria([criterioPrestamo]).subscribe({
      next: (pagos) => {
        const acumulado = this.saldoPrestamo.acumularPagosPorCuota(pagos);
        this.pagosPorCuota.update((mapa) => ({ ...mapa, ...acumulado }));
        pc.pagosCargados = true;
        this.bump();
      },
      error: () => {},
    });
  }

  /**
   * Saldo total del préstamo con la mora a la fecha del cruce (`totalPendiente` del backend). `null`
   * mientras no se haya podido calcular: no se cae a la mora guardada ni a PRST.
   */
  saldoTotalDe(pc: PrestamoCruce): number | null {
    const e = this.pendientes.de(pc.prestamo.codigo);
    return e.tipo === 'ok' ? e.datos.totalPendiente : null;
  }

  textoSaldoTotal(pc: PrestamoCruce): string {
    return textoDePendiente(this.pendientes.de(pc.prestamo.codigo), (d) => d.totalPendiente, (n) => this.formatMoneda(n));
  }

  textoNuevoSaldo(pc: PrestamoCruce): string {
    return textoDePendiente(
      this.pendientes.de(pc.prestamo.codigo),
      (d) => d.totalPendiente - this.montoAplicadoPrestamo(pc),
      (n) => this.formatMoneda(n),
    );
  }

  errorSaldoDe(pc: PrestamoCruce): string | null {
    const e = this.pendientes.de(pc.prestamo.codigo);
    return e.tipo === 'error' ? e.mensaje : null;
  }

  private avisoSaldoDe(pc: PrestamoCruce): string {
    const error = this.errorSaldoDe(pc);
    return error
      ? `No se pudo calcular el saldo del préstamo a la fecha del cruce: ${error}`
      : 'Todavía se está calculando el saldo del préstamo a la fecha del cruce. Intente en unos segundos.';
  }

  reintentarSaldos(): void {
    this.pendientes.recargar();
  }

  /** Saldo de capital vigente del préstamo, reconstruido desde su tabla de amortización y sus pagos. */
  private saldoCapitalDe(pc: PrestamoCruce): number {
    return this.saldoPrestamo.saldoCapitalDe(
      pc.prestamo,
      pc.cuotasCompletasCargadas ? pc.cuotasCompletas : undefined,
      this.pagosPorCuota(),
      pc.pagosCargados,
    );
  }

  // ================= fondos de aportes =================

  onFondoTextoCambio(): void {
    this.fondosVersion.update((v) => v + 1);
  }

  onFondoBlur(fondo: FondoAporte): void {
    let v = Math.max(this.parseMoneda(fondo.texto), 0);
    if (v > fondo.saldo + TOLERANCIA_MONTO) {
      this.snackBar.open(`El monto no puede superar el saldo disponible de ${fondo.nombre} (${this.formatMoneda(fondo.saldo)}).`, 'Cerrar', { duration: 3500 });
      v = fondo.saldo;
    }
    v = +v.toFixed(2);
    fondo.texto = v > 0.004 ? this.formatMoneda(v) : '';
    this.fondosVersion.update((n) => n + 1);
    this.reconciliarSobreasignacion();
  }

  usarMaximoFondo(fondo: FondoAporte): void {
    fondo.texto = fondo.saldo > 0.004 ? this.formatMoneda(fondo.saldo) : '';
    this.fondosVersion.update((v) => v + 1);
  }

  usarTodosLosFondos(): void {
    for (const f of this.fondos) f.texto = f.saldo > 0.004 ? this.formatMoneda(f.saldo) : '';
    this.fondosVersion.update((v) => v + 1);
  }

  limpiarFondos(): void {
    for (const f of this.fondos) f.texto = '';
    this.fondosVersion.update((v) => v + 1);
    this.reconciliarSobreasignacion();
  }

  montoFondo(fondo: FondoAporte): number {
    this.fondosVersion();
    return this.parseMoneda(fondo.texto);
  }

  /**
   * Cuando el fondo disponible baja por debajo de lo ya repartido entre préstamos (típicamente
   * porque el usuario redujo un fondo después de asignar), se libera el excedente automáticamente:
   * se recorta desde el préstamo más reciente hacia el más antiguo, preservando lo que el usuario
   * asignó primero.
   */
  private reconciliarSobreasignacion(): void {
    let exceso = +(this.fondoUtilizadoTotal() - this.fondoDisponibleTotal()).toFixed(2);
    if (exceso <= TOLERANCIA_MONTO) return;

    const prestamos = this.prestamosCruce();
    for (let i = prestamos.length - 1; i >= 0 && exceso > TOLERANCIA_MONTO; i--) {
      const pc = prestamos[i];
      const asignado = this.parseMoneda(pc.montoTexto);
      if (asignado <= 0.004) continue;
      const reduccion = Math.min(asignado, exceso);
      const nuevo = +(asignado - reduccion).toFixed(2);
      pc.montoTexto = nuevo > 0.004 ? this.formatMoneda(nuevo) : '';
      pc.nota = null;
      exceso = +(exceso - reduccion).toFixed(2);
    }

    this.snackBar.open(
      'El fondo disponible se redujo — se ajustaron automáticamente los montos ya asignados a los préstamos.',
      'Cerrar',
      { duration: 4500 }
    );
    this.bump();
  }

  // ================= asignación por préstamo =================

  toggleAbierto(pc: PrestamoCruce): void {
    pc.open = !pc.open;
    this.bump();
  }

  montoAplicadoPrestamo(pc: PrestamoCruce): number {
    this.version();
    return this.parseMoneda(pc.montoTexto);
  }

  /**
   * Máximo asignable a este préstamo: su saldo a la fecha del cruce, acotado por lo que queda del fondo
   * compartido. Sin saldo calculado solo acota el fondo, y `bloqueoPorSaldos` impide confirmar.
   */
  private maxParaPrestamo(pc: PrestamoCruce): number {
    if (this.bloqueadoPorGarante(pc)) return 0;
    const usadoPorOtros = this.fondoUtilizadoTotal() - this.parseMoneda(pc.montoTexto);
    const presupuesto = this.fondoDisponibleTotal() - usadoPorOtros;
    const saldo = this.saldoTotalDe(pc);
    return Math.max(saldo === null ? presupuesto : Math.min(saldo, presupuesto), 0);
  }

  onMontoPrestamoBlur(pc: PrestamoCruce): void {
    const bruto = Math.max(this.parseMoneda(pc.montoTexto), 0);
    const max = this.maxParaPrestamo(pc);
    const v = +Math.min(bruto, max).toFixed(2);

    const saldo = this.saldoTotalDe(pc);
    if (saldo === null) {
      pc.nota = bruto > 0.004 ? 'El monto todavía no está validado contra el saldo del préstamo a la fecha del cruce.' : null;
    } else if (bruto > max + TOLERANCIA_MONTO) {
      pc.nota =
        max < saldo - TOLERANCIA_MONTO
          ? `El fondo disponible solo alcanza para ${this.formatMoneda(max)} en este préstamo.`
          : `El monto no puede superar el saldo del préstamo (${this.formatMoneda(saldo)}).`;
    } else {
      pc.nota = null;
    }

    pc.montoTexto = v > 0.004 ? this.formatMoneda(v) : '';
    this.bump();
  }

  cancelarSaldoTotal(pc: PrestamoCruce): void {
    if (this.fondoDisponibleTotal() <= 0.004) {
      this.snackBar.open('Primero indique cuánto va a usar de cada fondo de aportes.', 'Cerrar', { duration: 3000 });
      return;
    }
    const saldoTotal = this.saldoTotalDe(pc);
    if (saldoTotal === null) {
      this.snackBar.open(this.avisoSaldoDe(pc), 'Cerrar', { duration: 4000 });
      return;
    }
    const max = this.maxParaPrestamo(pc);
    const v = +Math.min(saldoTotal, max).toFixed(2);
    pc.montoTexto = v > 0.004 ? this.formatMoneda(v) : '';
    pc.nota =
      v < saldoTotal - TOLERANCIA_MONTO
        ? `El fondo disponible no alcanza para cancelar el saldo total (${this.formatMoneda(saldoTotal)}). Se asignaron ${this.formatMoneda(v)}.`
        : null;
    this.bump();
  }

  aplicarCuotas(pc: PrestamoCruce, cantidad: number): void {
    if (this.fondoDisponibleTotal() <= 0.004) {
      this.snackBar.open('Primero indique cuánto va a usar de cada fondo de aportes.', 'Cerrar', { duration: 3000 });
      return;
    }
    if (!this.proyeccionLista(pc)) {
      this.snackBar.open(this.avisoSaldoDe(pc), 'Cerrar', { duration: 4000 });
      return;
    }
    const objetivo = this.pendientesDe(pc).slice(0, cantidad).reduce((s, c) => s + c.pendiente, 0);
    const v = +Math.min(objetivo, this.maxParaPrestamo(pc)).toFixed(2);
    pc.montoTexto = v > 0.004 ? this.formatMoneda(v) : '';
    pc.nota = null;
    this.bump();
  }

  quitarCruce(pc: PrestamoCruce): void {
    pc.montoTexto = '';
    pc.nota = null;
    this.bump();
  }

  limpiarSeleccion(): void {
    for (const pc of this.prestamosCruce()) {
      pc.montoTexto = '';
      pc.nota = null;
      pc.estado = 'pendiente';
      pc.mensaje = null;
    }
    this.bump();
  }

  /** ¿Ya llegó lo pendiente a la fecha del cruce? Sin eso no se puede proyectar: sería inventar una cobertura. */
  proyeccionLista(pc: PrestamoCruce): boolean {
    return this.pendientes.de(pc.prestamo.codigo).tipo === 'ok';
  }

  /**
   * Cuotas con deuda real, de la más antigua a la más nueva. Lo pendiente es `cuotas[].total` del
   * backend, con la mora a la fecha del cruce; capital e interés son los pactados en la cuota si ya
   * llegó la tabla de amortización.
   */
  private pendientesDe(pc: PrestamoCruce): Omit<CoberturaCuota, 'aplicado' | 'estado'>[] {
    this.version();
    const e = this.pendientes.de(pc.prestamo.codigo);
    if (e.tipo !== 'ok') return [];
    return e.datos.cuotas
      .filter((c) => c.total > 0.004)
      .map((c) => {
        const cuota = pc.cuotasCompletas.find((x) => x.codigo === c.idDetalle);
        return {
          idDetalle: c.idDetalle,
          numeroCuota: c.numeroCuota,
          vencimiento: this.funcionesDatos.convertirFechaDesdeBackend(c.fechaVencimiento),
          capital: cuota?.capital ?? c.capital,
          interes: cuota?.interes ?? c.interes,
          pendiente: c.total,
        };
      });
  }

  cuotasPendientes(pc: PrestamoCruce): number {
    return this.pendientesDe(pc).length;
  }

  /**
   * Proyección de cómo caería el monto asignado sobre las cuotas pendientes: se consume de la más
   * antigua a la más nueva, que es el orden en el que aplica el backend. Es una estimación por
   * pendiente de cuota — el desglose real (desgravamen, mora, interés, capital, seguro) lo devuelve el
   * servidor en la respuesta del pago y se muestra en el comprobante. Vacía mientras no haya datos.
   */
  coberturaProyectada(pc: PrestamoCruce): CoberturaCuota[] {
    this.version();
    let restante = this.parseMoneda(pc.montoTexto);
    const salida: CoberturaCuota[] = [];
    for (const cuota of this.pendientesDe(pc)) {
      const valor = cuota.pendiente;
      let aplicado = 0;
      let estado: EstadoCobertura = 'pendiente';
      if (restante >= valor - 0.004 && valor > 0) {
        aplicado = valor;
        estado = 'cubierta';
        restante = +(restante - valor).toFixed(2);
      } else if (restante > 0.004) {
        aplicado = +restante.toFixed(2);
        estado = 'parcial';
        restante = 0;
      }
      salida.push({ ...cuota, aplicado, estado });
    }
    return salida;
  }

  cuotasCubiertas(pc: PrestamoCruce): number {
    return this.coberturaProyectada(pc).filter((c) => c.estado === 'cubierta').length;
  }

  cuotasParciales(pc: PrestamoCruce): number {
    return this.coberturaProyectada(pc).filter((c) => c.estado === 'parcial').length;
  }

  estadoPrestamoTexto(pc: PrestamoCruce): string {
    const idEstado = pc.prestamo.idEstado;
    if (idEstado == null) return '—';
    return NOMBRE_ESTADO_PRESTAMO[Number(idEstado)] ?? `Estado ${idEstado}`;
  }

  // ================= ejecutar el cruce =================

  /**
   * Ejecuta un `pagarConAportes` por préstamo, en secuencia.
   *
   * No hay atomicidad entre préstamos: cada llamada es su propia transacción. Si una falla el
   * backend no deja nada escrito para ese préstamo, así que su parte del fondo vuelve al pozo y se
   * sigue con el siguiente; al final se informa cuáles se aplicaron y cuáles no.
   */
  confirmarCruce(): void {
    if (!this.puedeConfirmar()) return;

    const idEmpresa = empresaSesionCodigo();
    if (idEmpresa == null) {
      this.snackBar.open(
        'No se pudo determinar la empresa de la sesión. Vuelva a iniciar sesión y reintente.',
        'Cerrar',
        { duration: 5000 }
      );
      return;
    }

    const activo = this.garanteActivo();
    if (activo) {
      this.confirmarYCruzarConGarante(activo.garante, idEmpresa);
      return;
    }
    this.iniciarCruce(idEmpresa, null);
  }

  /**
   * Con aportes del garante se pide confirmación explícita (DISENO §G3), se archiva la autorización
   * firmada y recién entonces se envía el pago con `idGarante`.
   */
  private confirmarYCruzarConGarante(garante: GarantePrestamo, idEmpresa: number): void {
    const pc = this.prestamosACruzar()[0];
    const archivo = this.respaldoGarante();
    if (!pc || !archivo) return;
    const monto = this.parseMoneda(pc.montoTexto);
    const deudor = this.entidadSeleccionada()?.razonSocial ?? '';
    // Mientras se consulta el comprometido el botón queda deshabilitado (`puedeConfirmar` mira `registrando`).
    this.registrando.set(true);
    this.operaciones.compromisoGarante(garante.codigo as number, monto).subscribe((compromiso) => {
      const data: ConfirmDialogData = {
        title: 'Pagar con aportes del garante',
        message: `Se descontarán ${this.formatMoneda(monto)} de las cuentas individuales de ${garante.nombre} para pagar el préstamo ${pc.prestamo.idAsoprep} de ${deudor}.`,
        confirmText: 'Descontar y pagar',
        type: 'warning',
        // El aviso no detiene el pago; si el endpoint falló (`null`), se confirma sin aviso.
        details: compromiso?.quedaDescubierto && compromiso.mensaje
          ? [{ label: 'Aviso', value: compromiso.mensaje }]
          : undefined,
      };
      this.dialog
        .open(ConfirmDialogComponent, { data, width: '520px' })
        .afterClosed()
        .subscribe((confirmado) => {
          if (!confirmado) {
            this.registrando.set(false);
            return;
          }
          this.comprobantes
            .archivar(archivo, this.comprobantes.carpetaDePrestamo(pc.prestamo.codigo), String(pc.prestamo.codigo))
            .subscribe((resultado) => {
              if (resultado.error || !resultado.ruta) {
                this.registrando.set(false);
                this.snackBar.open(this.comprobantes.mensajeDeFallo(resultado.error ?? ''), 'Cerrar', { duration: 6000 });
                return;
              }
              this.iniciarCruce(idEmpresa, resultado.ruta);
            });
        });
    });
  }

  private iniciarCruce(idEmpresa: number, rutaRespaldo: string | null): void {
    this.registrando.set(true);
    this.resumenCruce.set(null);

    // Pozo de fondos que se va consumiendo en el orden en que los devolvió el backend.
    const pozo = this.fondos
      .map((f) => ({ idTipoAporte: f.idTipoAporte, nombre: f.nombre, restante: this.parseMoneda(f.texto) }))
      .filter((f) => f.restante > 0.004);

    const cola = this.prestamosACruzar();
    for (const pc of cola) {
      pc.estado = 'pendiente';
      pc.mensaje = null;
      pc.idEvento = null;
      pc.resultado = null;
      pc.movimientos = [];
      pc.aportesDe = null;
    }
    this.bump();

    this.procesarSiguiente(cola, 0, pozo, { exitosos: 0, fallidos: 0 }, idEmpresa, rutaRespaldo);
  }

  private procesarSiguiente(
    cola: PrestamoCruce[],
    indice: number,
    pozo: { idTipoAporte: number; nombre: string; restante: number }[],
    conteo: { exitosos: number; fallidos: number },
    idEmpresa: number,
    rutaRespaldo: string | null = null
  ): void {
    if (indice >= cola.length) {
      this.registrando.set(false);
      this.cruceRegistrado.set(true);
      this.resumenCruce.set({ ...conteo, total: cola.length });
      // Un solo aviso al final, con los préstamos que lo traen.
      avisarPagoRetroactivo(
        this.dialog,
        cola.map((p) =>
          p.estado === 'ok' && p.resultado?.avisoPagoRetroactivo
            ? `Préstamo ${p.prestamo.idAsoprep ?? p.prestamo.codigo}: ${p.resultado.avisoPagoRetroactivo}`
            : null
        )
      );
      this.refrescarTrasCruce();
      return;
    }

    const pc = cola[indice];
    const monto = +this.parseMoneda(pc.montoTexto).toFixed(2);

    // Se toma del pozo en orden hasta cubrir el monto de este préstamo.
    const desglose: DesgloseAporte[] = [];
    let porCubrir = monto;
    for (const fondo of pozo) {
      if (porCubrir <= 0.004) break;
      const toma = +Math.min(fondo.restante, porCubrir).toFixed(2);
      if (toma <= 0.004) continue;
      desglose.push({ idTipoAporte: fondo.idTipoAporte, valor: toma });
      fondo.restante = +(fondo.restante - toma).toFixed(2);
      porCubrir = +(porCubrir - toma).toFixed(2);
    }

    if (!desglose.length) {
      pc.estado = 'error';
      pc.mensaje = 'No quedó saldo de aportes disponible para este préstamo.';
      conteo.fallidos++;
      this.bump();
      this.procesarSiguiente(cola, indice + 1, pozo, conteo, idEmpresa, rutaRespaldo);
      return;
    }

    // El reparto en pantalla nunca debería exceder el fondo, pero si por redondeo el pozo no
    // alcanza se envía menos de lo asignado: hay que reflejarlo en la tarjeta, si no la pantalla
    // seguiría mostrando "a cruzar" un monto mayor que el que realmente se envió.
    const enviado = +desglose.reduce((s, d) => s + d.valor, 0).toFixed(2);
    if (enviado < monto - TOLERANCIA_MONTO) {
      pc.montoTexto = this.formatMoneda(enviado);
      pc.nota = `El saldo de aportes solo alcanzó para ${this.formatMoneda(enviado)} de los ${this.formatMoneda(monto)} asignados.`;
    }

    pc.estado = 'procesando';
    this.bump();

    const activoGarante = this.garanteActivo();
    const garante = activoGarante && activoGarante.codigoPrestamo === pc.prestamo.codigo ? activoGarante.garante : null;

    this.operaciones
      .pagarConAportes({
        idEmpresa,
        idPrestamo: pc.prestamo.codigo,
        usuario: usuarioSesion(),
        observacion: this.observacion.trim() || null,
        fechaPago: this.operaciones.formatearFecha(this.fechaPago()),
        aportes: desglose,
        ...(garante ? { idGarante: garante.codigo, rutaDocumentoRespaldo: rutaRespaldo } : {}),
      })
      .subscribe((resp) => {
        if (resp.exito && resp.resultado) {
          pc.estado = 'ok';
          pc.mensaje = resp.mensaje ?? 'Cruce aplicado.';
          pc.idEvento = resp.resultado.idEvento;
          pc.resultado = resp.resultado;
          pc.movimientos = resp.movimientosAporte ?? [];
          pc.aportesDe = garante
            ? `Aportes del garante ${garante.nombre} (C.C. ${garante.cedula})`
            : `Aportes del deudor ${this.entidadSeleccionada()?.razonSocial ?? ''}`.trim();
          conteo.exitosos++;
        } else {
          pc.estado = 'error';
          pc.mensaje = mensajeDeRespuesta(resp);
          conteo.fallidos++;
          // La autorización del garante se archivó antes del pago: si el pago no se registró, se limpia.
          if (garante) this.comprobantes.descartar(rutaRespaldo);
          // La transacción no dejó nada escrito: el dinero reservado vuelve al pozo para que los
          // préstamos siguientes puedan usarlo.
          for (const renglon of desglose) {
            const fondo = pozo.find((f) => f.idTipoAporte === renglon.idTipoAporte);
            if (fondo) fondo.restante = +(fondo.restante + renglon.valor).toFixed(2);
          }
        }
        this.bump();
        this.procesarSiguiente(cola, indice + 1, pozo, conteo, idEmpresa, rutaRespaldo);
      });
  }

  private refrescarTrasCruce(): void {
    // Los montos ya aplicados dejan de estar "por repartir": si no se limpian, la barra de totales
    // los sigue contando contra un fondo que acaba de volver a cero y se pinta en rojo sobre una
    // operación que sí se registró.
    for (const pc of this.prestamosCruce()) {
      if (pc.estado === 'ok') pc.montoTexto = '';
    }
    this.bump();

    const entidad = this.entidadSeleccionada();
    if (!entidad) return;
    this.recargarSaldos();
    this.pendientes.recargar();
    for (const pc of this.prestamosCruce()) {
      this.cargarCuotas(pc);
      this.cargarCuotasCompletas(pc);
      this.cargarPagosPrestamo(pc);
    }
  }

  verComprobante(pc: PrestamoCruce): void {
    if (!pc.resultado) return;
    const nombres: Record<number, string> = {};
    for (const f of this.fondos) nombres[f.idTipoAporte] = f.nombre;

    // No se verifica: lee `pc.resultado`, ya guardado de una operación previa ya autorizada, sin
    // llamada propia al backend — muestra un resultado, no abre una funcionalidad nueva.
    this.dialog.open(ReciboOperacionDialogComponent, {
      data: {
        tipo: 'PAGO_APORTES',
        tituloPrestamo: this.tituloDe(pc),
        participante: this.entidadSeleccionada()?.razonSocial ?? undefined,
        mensaje: pc.mensaje ?? undefined,
        fecha: this.operaciones.formatearFecha(this.fechaPago()) ?? undefined,
        pago: pc.resultado,
        movimientosAporte: pc.movimientos,
        nombresTipoAporte: nombres,
        detalleExtra: pc.aportesDe ? [{ label: 'Origen de los aportes', valor: pc.aportesDe }] : undefined,
      },
      width: '880px',
      maxWidth: '96vw',
      autoFocus: false,
    });
  }

  iniciarOtroCruce(): void {
    this.cruceRegistrado.set(false);
    this.resumenCruce.set(null);
    this.limpiarSeleccion();
    this.limpiarFondos();
    this.observacion = '';
    const entidad = this.entidadSeleccionada();
    if (entidad) {
      // Se vuelve a los aportes del deudor: los fondos en pantalla pueden ser los del garante.
      this.reiniciarFuenteGarante();
      this.cargarPrestamos(entidad.codigo);
      this.cargarSaldos(entidad.codigo);
    }
  }

  // ================= operaciones individuales del préstamo =================

  /**
   * Contexto para los diálogos, con `saldoTotal`/`saldoCapital` recalculados desde las cuotas —
   * mismo patrón que `CobrosPersonalesComponent.contextoActual()`. `contextoDesdePrestamo` por sí
   * sola copia esos dos campos de PRST, que quedan congelados entre cargas de Petrocomercial: si se
   * pasaran tal cual, el chip "Saldo total" de `PagoPrestamoDialogComponent` ofrecería cobrar un
   * monto viejo y ese monto se manda al backend sin que nadie lo revalide.
   */
  private contextoDe(pc: PrestamoCruce): ContextoPrestamo {
    return {
      ...contextoDesdePrestamo(pc.prestamo, this.entidadSeleccionada()?.razonSocial),
      saldoTotal: this.saldoTotalDe(pc),
      saldoCapital: this.saldoCapitalDe(pc),
    };
  }

  tituloDe(pc: PrestamoCruce): string {
    return this.contextoDe(pc).titulo;
  }

  abrirPago(pc: PrestamoCruce, modoInicial: 'efectivo' | 'aportes' = 'aportes'): void {
    this.permisosService.ejecutarSiPermitido(
      Permisos.CRD_PAGO_DE_PRESTAMO,
      () => {
        this.dialog
          .open(PagoPrestamoDialogComponent, {
            data: { ...this.contextoDe(pc), modoInicial },
            width: '780px',
            maxWidth: '96vw',
            autoFocus: false,
          })
          .afterClosed()
          .subscribe((salida?: SalidaDialogoPago) => this.procesarSalida(pc, salida));
      },
      (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 4000 }),
    );
  }

  abrirAbonoCapital(pc: PrestamoCruce): void {
    this.permisosService.ejecutarSiPermitido(
      Permisos.CRD_ABONO_A_CAPITAL,
      () => {
        this.dialog
          .open(AbonoCapitalDialogComponent, {
            data: this.contextoDe(pc),
            width: '820px',
            maxWidth: '96vw',
            autoFocus: false,
          })
          .afterClosed()
          .subscribe((salida?: SalidaDialogoPago) => this.procesarSalida(pc, salida));
      },
      (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 4000 }),
    );
  }

  abrirPrecancelacion(pc: PrestamoCruce): void {
    this.permisosService.ejecutarSiPermitido(
      Permisos.CRD_PRECANCELACION,
      () => {
        this.dialog
          .open(PrecancelacionDialogComponent, {
            data: this.contextoDe(pc),
            width: '820px',
            maxWidth: '96vw',
            autoFocus: false,
          })
          .afterClosed()
          .subscribe((salida?: SalidaDialogoPago) => this.procesarSalida(pc, salida));
      },
      (mensaje) => this.snackBar.open(mensaje.toUpperCase(), 'Cerrar', { duration: 4000 }),
    );
  }

  abrirHistorial(pc: PrestamoCruce): void {
    this.dialog
      .open(HistorialOperacionesDialogComponent, {
        data: this.contextoDe(pc),
        width: '840px',
        maxWidth: '96vw',
        autoFocus: false,
      })
      .afterClosed()
      // Siempre se recarga: cerrar con Esc o clic fuera no devuelve resultado, y para entonces
      // el usuario ya pudo haber anulado una operación desde el diálogo.
      .subscribe(() => {
        const entidad = this.entidadSeleccionada();
        if (!entidad) return;
        this.cargarPrestamos(entidad.codigo);
        this.recargarSaldos();
      });
  }

  private procesarSalida(pc: PrestamoCruce, salida?: SalidaDialogoPago): void {
    if (!salida) return;
    switch (salida.accion) {
      case 'aplicado':
      case 'anulado': {
        const entidad = this.entidadSeleccionada();
        if (entidad) {
          this.cargarPrestamos(entidad.codigo);
          this.recargarSaldos();
        }
        break;
      }
      case 'ir-a-pagar':
        this.abrirPago(pc, 'efectivo');
        break;
      case 'ir-a-precancelar':
        this.abrirPrecancelacion(pc);
        break;
      case 'ir-a-abonar':
        this.abrirAbonoCapital(pc);
        break;
    }
  }

  // ================= utilidades =================

  formatMoneda(n: number | null | undefined): string {
    return '$' + (n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  parseMoneda(texto: string | null | undefined): number {
    if (!texto) return 0;
    const n = parseFloat(String(texto).replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? 0 : n;
  }
}
