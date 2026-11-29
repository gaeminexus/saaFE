import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';

import { AnularDevolucionDialogComponent, AnularDevolucionDialogData, AnularDevolucionDialogResult } from './anular-devolucion-dialog.component';
import { DatosBusqueda } from '../../../../shared/model/datos-busqueda/datos-busqueda';
import { TipoComandosBusqueda } from '../../../../shared/model/datos-busqueda/tipo-comandos-busqueda';
import { TipoDatosBusqueda } from '../../../../shared/model/datos-busqueda/tipo-datos-busqueda';
import { DetalleRubro } from '../../../../shared/model/detalle-rubro';
import { MaterialFormModule } from '../../../../shared/modules/material-form.module';
import { DetalleRubroService } from '../../../../shared/services/detalle-rubro.service';
import { empresaSesionCodigo } from '../../../../shared/services/empresa-sesion';
import { FuncionesDatosService } from '../../../../shared/services/funciones-datos.service';
import { JasperReportesService } from '../../../../shared/services/jasper-reportes.service';
import { usuarioSesion } from '../../../../shared/services/usuario-sesion';

import { CuentaBancariaBeneficiario } from '../../model/cuenta-bancaria-beneficiario';
import { CuentaBancariaParticipe } from '../../model/cuenta-bancaria-participe';
import {
  CLASE_ESTADO_DEVOLUCION,
  EstadoDevolucion,
  EstadoPagoOrden,
  ICONO_ESTADO_DEVOLUCION,
  TOLERANCIA_DEVOLUCION,
  nombreEstadoDevolucion,
  puedeAnularse,
} from '../../model/devolucion/catalogos-devolucion';
import {
  DetalleSolicitudDevolucion,
  DeudaVigenteParticipe,
  DevolucionListado,
  ResultadoDevolucionBeneficiario,
  SolicitudDevolucion,
  SolicitudDevolucionBeneficiarios,
} from '../../model/devolucion/devolucion-aporte';
import { mensajeDeRespuestaDevolucion } from '../../model/devolucion/respuesta-devolucion';
import { Entidad } from '../../model/entidad';
import { CodigoEstadoParticipe } from '../../model/estado-participe';
import { SaldoAporte } from '../../model/pagos/operaciones-pago';
import { mensajeDeRespuesta } from '../../model/pagos/respuesta-pago';
import { CuentaBancariaBeneficiarioService } from '../../service/cuenta-bancaria-beneficiario.service';
import { CuentaBancariaParticipeService } from '../../service/cuenta-bancaria-participe.service';
import { DevolucionAporteService } from '../../service/devolucion-aporte.service';
import { EntidadService } from '../../service/entidad.service';
import { OperacionesPagoPrestamoService } from '../../service/operaciones-pago-prestamo.service';
import {
  ConfirmarDevolucionBeneficiariosDialogComponent,
  ConfirmarDevolucionBeneficiariosData,
  LineaRepartoBeneficiario,
} from './confirmar-devolucion-beneficiarios-dialog.component';
import {
  ConfirmarDevolucionDialogComponent,
  LineaConfirmacionDevolucion,
} from './confirmar-devolucion-dialog.component';
import {
  InformeNecesidadPagoDialogComponent,
  InformeNecesidadPagoDialogResultado,
} from './informe-necesidad-pago-dialog.component';
import {
  OpcionCuentaReemision,
  ReemitirPagoDialogComponent,
  ReemitirPagoDialogData,
  ReemitirPagoDialogResultado,
} from './reemitir-pago-dialog.component';
import { ResultadoDevolucionBeneficiariosDialogComponent } from './resultado-devolucion-beneficiarios-dialog.component';

/** Nombre del reporte Jasper y módulo, fijos por contrato (`API-INFORME-NECESIDAD-PAGO.md`). */
const REPORTE_INFORME_NECESIDAD_PAGO = 'RPRT_INFR_DVAP';

/** Saldo disponible de un tipo de aporte y cuánto se decide devolver de él. */
interface SaldoDevolucion {
  idTipoAporte: number;
  nombre: string;
  saldo: number;
  texto: string;
}

/** Rubro del catálogo de tipos de cuenta bancaria (el mismo que usa Pagos por Transferencia). */
const RUBRO_TIPO_CUENTA_BANCARIA = 23;

/** Un beneficiario con el valor que le toca en el reparto, calculado del lado del cliente (§5 del contrato de beneficiarios). */
interface RepartoBeneficiarioDevolucion {
  beneficiario: CuentaBancariaBeneficiario;
  valor: number;
}

/**
 * Devolución de aportes a un partícipe.
 *
 * Registra la salida de dinero de los aportes: el backend genera las filas NEGATIVAS en CRD.APRT
 * y dispara una orden de pago en Cuentas por Pagar, donde el dinero se paga y se contabiliza.
 * Cuando el pago queda confirmado, CRD marca la devolución como PAGADA — pero eso lo descubre
 * consultando, no porque CXP avise: por eso una devolución puede quedar en EN PAGO un rato.
 *
 * Dos reglas que no se negocian:
 *
 * - **El saldo nunca se calcula acá.** Sale de `GET /aprt/saldosPorEntidad/{id}`, que lo agrega
 *   en la base de datos, y tras registrar se vuelve a pedir al backend en vez de restarlo en
 *   memoria. Bajar CRD.APRT son ~980.000 filas y tumba el servidor.
 * - **La fecha viaja como string `yyyy-MM-dd`.** Es un `LocalDate` y el backend serializa con
 *   Jackson, que descarta el offset de zona en vez de convertirlo: un `Date` crudo se grabaría
 *   con la hora —y a veces el día— equivocados, sin ningún error.
 */
@Component({
  selector: 'app-devolucion-aportes',
  standalone: true,
  imports: [CommonModule, FormsModule, MaterialFormModule],
  templateUrl: './devolucion-aportes.component.html',
  styleUrl: './devolucion-aportes.component.scss',
})
export class DevolucionAportesComponent {
  private entidadService = inject(EntidadService);
  private operaciones = inject(OperacionesPagoPrestamoService);
  private devolucionService = inject(DevolucionAporteService);
  private cuentaParticipeService = inject(CuentaBancariaParticipeService);
  private beneficiarioService = inject(CuentaBancariaBeneficiarioService);
  private detalleRubroService = inject(DetalleRubroService);
  private funcionesDatos = inject(FuncionesDatosService);
  private jasperReportes = inject(JasperReportesService);
  private snackBar = inject(MatSnackBar);
  private dialog = inject(MatDialog);
  private router = inject(Router);

  /** Tope del datepicker: el backend rechaza una fecha futura (`FECHA_INVALIDA`). */
  readonly hoy = new Date();

  // ---- búsqueda de partícipe (mismo bloque que Cruce de Valores) ----
  criterioIdentificacion = '';
  criterioRolPetro = '';
  criterioNombre = '';
  buscando = signal(false);
  resultados = signal<Entidad[]>([]);
  mostrandoResultados = signal(false);
  entidadSeleccionada = signal<Entidad | null>(null);

  // ---- saldos por tipo de aporte ----
  cargandoSaldos = signal(false);
  saldos: SaldoDevolucion[] = [];
  // Las filas de `saldos` se mutan directamente (el input del monto escribe sobre `texto`), así
  // que este contador es el que fuerza a los computed() a recalcular.
  private saldosVersion = signal(0);

  // ---- destino del dinero ----
  //
  // La cuenta de ORIGEN (de dónde sale el dinero) ya no se elige acá: la decide Tesorería al
  // aprobar el pago en Cuentas por Pagar, no crédito al registrar la devolución. Pedirla acá
  // hacía que la devolución naciera con la cuenta ya asignada y se saltara la bandeja de
  // aprobación de Tesorería sin que nadie lo notara (decisión del usuario).
  cargandoCuentasParticipe = signal(false);
  cuentasParticipe = signal<CuentaBancariaParticipe[]>([]);
  // Signal, no propiedad plana: `puedeRegistrar()` la lee dentro de un `computed()` y solo una
  // escritura por signal.set() lo invalida. Con una propiedad plana mutada por [(ngModel)] el
  // computed queda con el valor cacheado de la última vez que SÍ cambió algún signal (p. ej. al
  // escribir el monto) y el botón "Registrar" se queda deshabilitado para siempre aunque el
  // usuario ya haya elegido la cuenta destino — el defecto real detrás del pedido 5.
  cuentaParticipeSeleccionada = signal<CuentaBancariaParticipe | null>(null);
  filtroCuentaParticipe = '';

  private tiposCuentaBancaria = signal<DetalleRubro[]>([]);

  // ---- beneficiarios del partícipe FALLECIDO (docs/crd/API-DEVOLUCION-APORTES-A-BENEFICIARIOS.md) ----
  //
  // Cuando el partícipe está fallecido, el destino del dinero no es una cuenta bancaria elegida
  // en pantalla: es el reparto entre sus beneficiarios activos de CRD.CBBP (§7 del contrato). Se
  // cargan aparte de `cuentasParticipe` — no se reemplaza esa señal, para no tocar el camino de
  // los partícipes vivos.
  cargandoBeneficiariosDevolucion = signal(false);
  beneficiariosDevolucion = signal<CuentaBancariaBeneficiario[]>([]);

  /**
   * Deuda vigente del partícipe. Solo se usa para avisar en el diálogo de confirmación: no
   * bloquea nada, no entra en `puedeRegistrar()` y no viaja en la solicitud.
   */
  deudaVigente = signal<DeudaVigenteParticipe | null>(null);

  /**
   * `true` cuando `GET /dvap/deudaVigente` falló o respondió `exito: false`: hay que
   * distinguirlo de "no tiene deuda" (§6.5 del plan, ratificado por el árbitro). Tampoco
   * bloquea nada: es una tercera línea informativa en el diálogo de confirmación.
   */
  deudaConsultaFallida = signal(false);

  fecha = signal<Date>(new Date());
  motivo = '';
  debitoAutomatico = false;
  referencia = '';

  registrando = signal(false);

  // ---- historial ----
  cargandoHistorial = signal(false);
  historial = signal<DevolucionListado[]>([]);
  anulandoId = signal<number | null>(null);
  /** Fila con el diálogo de reemisión abierto o su envío en curso (docs/crd/API-REEMITIR-PAGO-DEVOLUCION.md). */
  reemitiendoId = signal<number | null>(null);

  /** Id de la devolución para la que se está generando el informe de necesidad de pago. */
  generandoInformeId = signal<number | null>(null);

  constructor() {
    this.cargarTiposCuentaBancaria();
  }

  // ================= totales =================

  saldoDisponibleTotal = computed(() => {
    this.saldosVersion();
    return +this.saldos.reduce((s, f) => s + Math.max(f.saldo, 0), 0).toFixed(2);
  });

  totalADevolver = computed(() => {
    this.saldosVersion();
    return +this.saldos.reduce((s, f) => s + this.parseMoneda(f.texto), 0).toFixed(2);
  });

  hayExcesoEnAlgunTipo = computed(() => {
    this.saldosVersion();
    return this.saldos.some((f) => this.parseMoneda(f.texto) > f.saldo + TOLERANCIA_DEVOLUCION);
  });

  /**
   * Sin una cuenta bancaria activa del partícipe no se deja registrar, ni siquiera en débito
   * automático: es la regla de la §7 del plan, y el dinero tiene que tener a dónde ir.
   */
  participeSinCuentaActiva = computed(
    () =>
      !!this.entidadSeleccionada() &&
      !this.cargandoCuentasParticipe() &&
      this.cuentasParticipe().length === 0
  );

  /**
   * `ENTDIDST = 5` (`CodigoEstadoParticipe.CESANTE_FALLECIDO`) — cuando el partícipe elegido está
   * fallecido, la pantalla reparte entre sus beneficiarios en vez de pedir una cuenta bancaria del
   * titular (§7 del contrato de beneficiarios).
   */
  entidadFallecida = computed(() => this.entidadSeleccionada()?.idEstado === CodigoEstadoParticipe.CESANTE_FALLECIDO);

  /** Solo los ACTIVOS entran en el reparto — un beneficiario inactivo no cobra (§4 del contrato de CBBP). */
  beneficiariosActivosDevolucion = computed(() => this.beneficiariosDevolucion().filter((b) => b.estado === 1));

  sumaPorcentajeBeneficiariosDevolucion = computed(() =>
    +this.beneficiariosActivosDevolucion().reduce((s, b) => s + (Number(b.porcentaje) || 0), 0).toFixed(2)
  );

  /**
   * El backend rechaza con 400 si no hay beneficiarios activos o si sus porcentajes no suman
   * exactamente 100 (§4 del contrato). Se valida acá con los mismos datos ANTES de llamar, para
   * explicar qué falta en vez de que el operador se entere recién al enviar (§7.3).
   */
  beneficiariosListosParaReparto = computed(
    () =>
      !this.cargandoBeneficiariosDevolucion() &&
      this.beneficiariosActivosDevolucion().length > 0 &&
      Math.abs(this.sumaPorcentajeBeneficiariosDevolucion() - 100) < 0.01
  );

  /**
   * El reparto entre los beneficiarios activos, **por LÍNEA DE TIPO DE APORTE, no por el total**
   * (§5.1 del contrato, corregido el 2026-09-22 después de que el ejecutor BE preguntara qué
   * pasaba con varios tipos). Repartir el total y escalar descuadra el tipo — contraejemplo
   * medido en §5.2 del contrato: con dos tipos, la diferencia cae en un beneficiario equivocado.
   *
   * Algoritmo (idéntico al que corre el backend, que es quien valida y rechaza si no cuadra):
   * para cada tipo, `línea_i = redondear(valor(tipo) × porcentaje_i / 100)`, residuo del tipo al
   * de mayor porcentaje (empate → menor código); `valor_i` de cada beneficiario sale de SUMAR sus
   * líneas de todos los tipos, nunca de `total × porcentaje_i` directo.
   */
  repartoBeneficiarios = computed<RepartoBeneficiarioDevolucion[]>(() => {
    this.saldosVersion();
    const activos = this.beneficiariosActivosDevolucion();
    if (!this.beneficiariosListosParaReparto()) return [];

    const detallePorTipo = this.saldos
      .map((f) => ({ idTipoAporte: f.idTipoAporte, valor: this.parseMoneda(f.texto) }))
      .filter((d) => d.valor > 0.004);
    if (!detallePorTipo.length) return [];

    const acumuladoPorBeneficiario = new Map<number, number>(activos.map((b) => [b.codigo, 0]));

    for (const tipo of detallePorTipo) {
      const lineasDelTipo = activos.map((b) => ({
        beneficiario: b,
        valor: Math.round((tipo.valor * (Number(b.porcentaje) || 0)) / 100 * 100) / 100,
      }));

      const sumaLineas = +lineasDelTipo.reduce((s, l) => s + l.valor, 0).toFixed(2);
      const residuoTipo = +(tipo.valor - sumaLineas).toFixed(2);
      if (Math.abs(residuoTipo) > 0.001) {
        let mayor = lineasDelTipo[0];
        for (const l of lineasDelTipo) {
          const pMayor = Number(mayor.beneficiario.porcentaje) || 0;
          const pL = Number(l.beneficiario.porcentaje) || 0;
          if (pL > pMayor || (pL === pMayor && l.beneficiario.codigo < mayor.beneficiario.codigo)) {
            mayor = l;
          }
        }
        mayor.valor = +(mayor.valor + residuoTipo).toFixed(2);
      }

      for (const l of lineasDelTipo) {
        acumuladoPorBeneficiario.set(l.beneficiario.codigo, (acumuladoPorBeneficiario.get(l.beneficiario.codigo) || 0) + l.valor);
      }
    }

    return activos.map((b) => ({
      beneficiario: b,
      valor: +(acumuladoPorBeneficiario.get(b.codigo) || 0).toFixed(2),
    }));
  });

  /** Siempre visible junto al reparto (§7.2): tiene que cuadrar con `totalADevolver()` por construcción. */
  totalRepartidoBeneficiarios = computed(() => +this.repartoBeneficiarios().reduce((s, f) => s + f.valor, 0).toFixed(2));

  puedeRegistrar = computed(
    () =>
      !!this.entidadSeleccionada() &&
      this.totalADevolver() > 0.004 &&
      !this.hayExcesoEnAlgunTipo() &&
      !this.registrando() &&
      (this.entidadFallecida()
        ? this.beneficiariosListosParaReparto()
        : !this.participeSinCuentaActiva() && !!this.cuentaParticipeSeleccionada())
  );

  /**
   * Por qué "Registrar" está deshabilitado, para mostrar junto al botón (pedido 5): un botón
   * muerto sin explicación es el mismo defecto que uno que no reacciona. Los dos casos con
   * tarjeta propia (sin cuenta activa, monto por encima del saldo) no se repiten acá.
   */
  motivoNoPuedeRegistrar = computed<string | null>(() => {
    if (this.registrando() || !this.entidadSeleccionada()) return null;

    // Partícipe fallecido: el caso "sin beneficiarios activos" o "no suman 100" tiene su propia
    // tarjeta explicativa con el link a la ficha (§7.3) — acá solo falta avisar si no hay monto.
    if (this.entidadFallecida()) {
      if (this.hayExcesoEnAlgunTipo() || !this.beneficiariosListosParaReparto()) return null;
      if (this.totalADevolver() <= 0.004) return 'Para registrar la devolución, ingrese el monto a devolver.';
      return null;
    }

    if (this.participeSinCuentaActiva() || this.hayExcesoEnAlgunTipo()) return null;

    const faltantes: string[] = [];
    if (this.totalADevolver() <= 0.004) faltantes.push('ingrese el monto a devolver');
    if (!this.cuentaParticipeSeleccionada()) faltantes.push('elija la cuenta del partícipe (destino)');

    return faltantes.length ? 'Para registrar la devolución, ' + faltantes.join(' y ') + '.' : null;
  });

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

  seleccionarEntidad(entidad: Entidad): void {
    this.entidadSeleccionada.set(entidad);
    this.mostrandoResultados.set(false);
    this.cargarDatosParticipe(entidad);
  }

  volverABuscar(): void {
    this.mostrandoResultados.set(true);
    this.entidadSeleccionada.set(null);
  }

  private cargarDatosParticipe(entidad: Entidad): void {
    this.saldos = [];
    this.saldosVersion.update((v) => v + 1);
    this.cuentasParticipe.set([]);
    this.cuentaParticipeSeleccionada.set(null);
    this.filtroCuentaParticipe = '';
    this.deudaVigente.set(null);
    this.deudaConsultaFallida.set(false);
    this.historial.set([]);
    this.beneficiariosDevolucion.set([]);
    this.motivo = '';
    this.referencia = '';
    this.debitoAutomatico = false;
    this.fecha.set(new Date());

    this.cargarSaldos(entidad.codigo);
    this.cargarDeudaVigente(entidad.codigo);
    this.cargarCuentasParticipe(entidad.codigo);
    this.cargarHistorial(entidad.codigo);

    // Solo se piden los beneficiarios cuando el partícipe está fallecido: es el único caso donde
    // la pantalla los usa, y así se evita una consulta de más para el camino de los vivos.
    if (entidad.idEstado === CodigoEstadoParticipe.CESANTE_FALLECIDO) {
      this.cargarBeneficiariosDevolucion(entidad.codigo);
    }
  }

  // ================= carga de datos =================

  /**
   * Saldo neto por tipo de aporte, agregado por la base de datos. Nunca se baja CRD.APRT ni se
   * recalcula acá: este endpoint es la única fuente del saldo.
   */
  private cargarSaldos(codigoEntidad: number): void {
    this.cargandoSaldos.set(true);
    this.operaciones.saldosPorEntidad(codigoEntidad).subscribe((resp) => {
      this.cargandoSaldos.set(false);
      if (!resp.exito) {
        this.saldos = [];
        this.saldosVersion.update((v) => v + 1);
        this.snackBar.open(`No se pudieron cargar los saldos de aportes: ${mensajeDeRespuesta(resp)}`, 'Cerrar', { duration: 5000 });
        return;
      }
      // Un saldo 0 o negativo indica inconsistencia de datos: no hay nada que devolver de ahí.
      this.saldos = (resp.resultado ?? [])
        .filter((a) => (a.saldo ?? 0) > 0.004)
        .map((a: SaldoAporte) => ({
          idTipoAporte: a.idTipoAporte,
          nombre: a.nombre,
          saldo: +(a.saldo ?? 0).toFixed(2),
          texto: '',
        }));
      this.saldosVersion.update((v) => v + 1);
    });
  }

  /**
   * Préstamos sin cancelar del partícipe. Va en paralelo con los saldos: son dos consultas
   * independientes y ninguna espera a la otra.
   *
   * Es solo para avisar en el diálogo de confirmación: el registro NUNCA se bloquea porque este
   * dato no cargó, y el backend tampoco lo valida. Pero "no se pudo consultar" y "no tiene
   * deuda" no pueden verse iguales (§6.5 del plan, ratificado por el árbitro): si la respuesta
   * viene con `exito: false` o el HTTP falla, se marca `deudaConsultaFallida` para que el
   * diálogo de confirmación muestre la línea gris en vez de quedarse mudo.
   */
  private cargarDeudaVigente(codigoEntidad: number): void {
    this.deudaConsultaFallida.set(false);
    this.devolucionService.deudaVigente(codigoEntidad).subscribe({
      next: (resp) => {
        if (resp.exito) {
          this.deudaVigente.set(resp.resultado ?? null);
        } else {
          this.deudaVigente.set(null);
          this.deudaConsultaFallida.set(true);
        }
      },
      error: () => {
        this.deudaVigente.set(null);
        this.deudaConsultaFallida.set(true);
      },
    });
  }

  /** Cuentas del partícipe (CRD.CNBP) activas: son el destino de la transferencia. */
  private cargarCuentasParticipe(codigoEntidad: number): void {
    const criterioEntidad = new DatosBusqueda();
    criterioEntidad.asignaValorConCampoPadre(TipoDatosBusqueda.LONG, 'entidad', 'codigo', String(codigoEntidad), TipoComandosBusqueda.IGUAL);

    const criterioEstado = new DatosBusqueda();
    criterioEstado.asignaUnCampoSinTrunc(TipoDatosBusqueda.LONG, 'estado', '1', TipoComandosBusqueda.IGUAL);

    this.cargandoCuentasParticipe.set(true);
    this.cuentaParticipeService.selectByCriteria([criterioEntidad, criterioEstado]).subscribe({
      next: (cuentas) => {
        this.cargandoCuentasParticipe.set(false);
        // El estado se vuelve a filtrar acá: si el criterio no llegara a aplicarse del lado del
        // servidor, una cuenta inactiva no puede terminar ofrecida como destino del dinero.
        const activas = (cuentas ?? []).filter((c) => Number(c.estado) === 1);
        this.cuentasParticipe.set(activas);
        this.cuentaParticipeSeleccionada.set(activas.length === 1 ? activas[0] : null);
      },
      error: () => {
        this.cargandoCuentasParticipe.set(false);
        this.cuentasParticipe.set([]);
        this.snackBar.open('No se pudieron consultar las cuentas bancarias del partícipe.', 'Cerrar', { duration: 5000 });
      },
    });
  }

  /**
   * Beneficiarios del partícipe fallecido (CRD.CBBP, activos e inactivos — `porEntidad()` los
   * trae a todos). El propio servicio ya traduce cualquier error a `[]` sin propagar (H73): esta
   * consulta no puede tumbar la pantalla, la deja simplemente sin reparto para explicar.
   */
  private cargarBeneficiariosDevolucion(codigoEntidad: number): void {
    this.cargandoBeneficiariosDevolucion.set(true);
    this.beneficiarioService.porEntidad(codigoEntidad).subscribe((lista) => {
      this.cargandoBeneficiariosDevolucion.set(false);
      this.beneficiariosDevolucion.set(lista || []);
    });
  }

  /** Tipos de cuenta bancaria (rubro 23). Los códigos los define el catálogo, no son fijos. */
  private cargarTiposCuentaBancaria(): void {
    const enMemoria = this.detalleRubroService.getDetallesByParent(RUBRO_TIPO_CUENTA_BANCARIA);
    if (enMemoria.length > 0) {
      this.tiposCuentaBancaria.set(enMemoria);
      return;
    }
    // La caché se llena en el login; si se entra sin pasar por ahí, se pide el catálogo completo.
    this.detalleRubroService.getAll().subscribe({
      next: (todos) =>
        this.tiposCuentaBancaria.set(
          (todos ?? []).filter((d) => d.rubro?.codigoAlterno === RUBRO_TIPO_CUENTA_BANCARIA)
        ),
      error: () => this.tiposCuentaBancaria.set([]),
    });
  }

  /**
   * Historial del partícipe. El backend reconcilia contra el estado real de la orden de pago
   * antes de responder, así que basta con volver a pedirlo para ver una devolución ya pagada.
   */
  private cargarHistorial(codigoEntidad: number): void {
    this.cargandoHistorial.set(true);
    this.devolucionService.porEntidad(codigoEntidad).subscribe((resp) => {
      this.cargandoHistorial.set(false);
      if (!resp.exito) {
        this.historial.set([]);
        this.snackBar.open(`No se pudo cargar el historial de devoluciones: ${mensajeDeRespuestaDevolucion(resp)}`, 'Cerrar', { duration: 5000 });
        return;
      }
      this.historial.set(resp.resultado ?? []);
    });
  }

  refrescarHistorial(): void {
    const entidad = this.entidadSeleccionada();
    if (entidad) this.cargarHistorial(entidad.codigo);
  }

  // ================= montos por tipo de aporte =================

  onMontoCambio(): void {
    this.saldosVersion.update((v) => v + 1);
  }

  onMontoBlur(fila: SaldoDevolucion): void {
    let v = Math.max(this.parseMoneda(fila.texto), 0);
    if (v > fila.saldo + TOLERANCIA_DEVOLUCION) {
      this.snackBar.open(
        `No se puede devolver más que el saldo disponible de ${fila.nombre} (${this.formatMoneda(fila.saldo)}).`,
        'Cerrar',
        { duration: 3500 }
      );
      v = fila.saldo;
    }
    v = +v.toFixed(2);
    fila.texto = v > 0.004 ? this.formatMoneda(v) : '';
    this.saldosVersion.update((n) => n + 1);
  }

  devolverTodoDeUnTipo(fila: SaldoDevolucion): void {
    fila.texto = fila.saldo > 0.004 ? this.formatMoneda(fila.saldo) : '';
    this.saldosVersion.update((v) => v + 1);
  }

  devolverTodoElSaldo(): void {
    for (const f of this.saldos) f.texto = f.saldo > 0.004 ? this.formatMoneda(f.saldo) : '';
    this.saldosVersion.update((v) => v + 1);
  }

  limpiarMontos(): void {
    for (const f of this.saldos) f.texto = '';
    this.saldosVersion.update((v) => v + 1);
  }

  montoDe(fila: SaldoDevolucion): number {
    this.saldosVersion();
    return this.parseMoneda(fila.texto);
  }

  // ================= combos =================

  /** Buscador interno del combo: banco, tipo o número de cuenta — nunca un solo campo. */
  get cuentasParticipeFiltradas(): CuentaBancariaParticipe[] {
    const q = this.filtroCuentaParticipe.trim().toLowerCase();
    const lista = this.cuentasParticipe();
    if (!q) return lista;
    return lista.filter((c) => this.textoBusquedaCuentaParticipe(c).includes(q));
  }

  /** Se busca por banco Y por número completo, aunque en pantalla el número vaya enmascarado. */
  private textoBusquedaCuentaParticipe(cuenta: CuentaBancariaParticipe): string {
    const banco = cuenta.bancoExterno?.nombre ?? '';
    const tipo = this.nombreTipoCuentaBancaria(cuenta.tipoCuenta);
    return `${banco} ${tipo} ${cuenta.numeroCuenta ?? ''}`.toLowerCase();
  }

  /** Etiqueta del combo de destino: banco · tipo · número ENMASCARADO. */
  etiquetaCuentaParticipe(cuenta: CuentaBancariaParticipe | null): string {
    if (!cuenta) return '';
    const banco = cuenta.bancoExterno?.nombre ?? 'Banco';
    const tipo = this.nombreTipoCuentaBancaria(cuenta.tipoCuenta);
    const numero = this.enmascararCuenta(cuenta.numeroCuenta);
    return tipo ? `${banco} · ${tipo} · ${numero}` : `${banco} · ${numero}`;
  }

  private nombreTipoCuentaBancaria(tipo: number | null | undefined): string {
    if (tipo == null) return '';
    const detalle = this.tiposCuentaBancaria().find((d) => Number(d.codigoAlterno) === Number(tipo));
    return detalle?.descripcion?.trim() ?? '';
  }

  /** Solo se muestran los últimos 4 dígitos: el resto va enmascarado. */
  enmascararCuenta(numero: string | null | undefined): string {
    const limpio = String(numero ?? '').trim();
    if (!limpio) return '—';
    if (limpio.length <= 4) return limpio;
    return '••••' + limpio.slice(-4);
  }

  // ================= registrar =================

  registrar(): void {
    if (!this.puedeRegistrar()) return;

    const entidad = this.entidadSeleccionada();
    if (!entidad) return;

    // Partícipe fallecido: reparto entre beneficiarios, un camino aparte que no toca nada de lo
    // que sigue (§7 del contrato de beneficiarios).
    if (this.entidadFallecida()) {
      this.registrarBeneficiarios(entidad);
      return;
    }

    const cuentaDestino = this.cuentaParticipeSeleccionada();
    if (!cuentaDestino) return;

    const idEmpresa = this.idEmpresaSesion();
    const idUsuario = this.idUsuarioSesion();
    if (!idEmpresa || !idUsuario) {
      this.snackBar.open(
        'No se pudo determinar la empresa o el usuario de la sesión. Vuelva a iniciar sesión antes de registrar la devolución.',
        'Cerrar',
        { duration: 6000 }
      );
      return;
    }

    const fechaTexto = this.devolucionService.formatearFecha(this.fecha());
    if (!fechaTexto) {
      this.snackBar.open('Seleccione una fecha válida para la devolución.', 'Cerrar', { duration: 4000 });
      return;
    }

    const lineas: LineaConfirmacionDevolucion[] = this.saldos
      .filter((f) => this.parseMoneda(f.texto) > 0.004)
      .map((f) => ({
        nombreTipoAporte: f.nombre,
        valor: +this.parseMoneda(f.texto).toFixed(2),
        saldoActual: f.saldo,
      }));

    // Es dinero saliendo: el desglose y el total se confirman antes de tocar el backend.
    this.dialog
      .open(ConfirmarDevolucionDialogComponent, {
        data: {
          participe: entidad.razonSocial,
          identificacion: entidad.numeroIdentificacion,
          cuentaDestino: this.etiquetaCuentaParticipe(cuentaDestino),
          fecha: this.formatFecha(this.fecha()),
          motivo: this.motivo.trim(),
          debitoAutomatico: this.debitoAutomatico,
          referencia: this.referencia.trim(),
          lineas,
          total: this.totalADevolver(),
          // Aviso, no condición: el diálogo lo muestra y el botón de confirmar sigue habilitado.
          deuda: this.deudaVigente(),
          deudaConsultaFallida: this.deudaConsultaFallida(),
        },
        width: '760px',
        maxWidth: '96vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((confirmado?: boolean) => {
        if (confirmado) {
          this.enviarDevolucion(entidad, cuentaDestino, fechaTexto, idEmpresa, idUsuario);
        }
      });
  }

  // ================= registrar (partícipe fallecido, reparto a beneficiarios) =================

  /** Lleva a la ficha del partícipe (§7.3 del contrato): es donde se cargan los beneficiarios. */
  irAFichaParticipe(): void {
    const entidad = this.entidadSeleccionada();
    if (!entidad) return;
    this.router.navigate(['/menucreditos/entidad-participe-info'], {
      queryParams: { codigoEntidad: entidad.codigo, returnUrl: '/menucreditos/devolucion-aportes' },
    });
  }

  private registrarBeneficiarios(entidad: Entidad): void {
    const idEmpresa = this.idEmpresaSesion();
    const idUsuario = this.idUsuarioSesion();
    if (!idEmpresa || !idUsuario) {
      this.snackBar.open(
        'No se pudo determinar la empresa o el usuario de la sesión. Vuelva a iniciar sesión antes de registrar la devolución.',
        'Cerrar',
        { duration: 6000 }
      );
      return;
    }

    const fechaTexto = this.devolucionService.formatearFecha(this.fecha());
    if (!fechaTexto) {
      this.snackBar.open('Seleccione una fecha válida para la devolución.', 'Cerrar', { duration: 4000 });
      return;
    }

    const lineas: LineaConfirmacionDevolucion[] = this.saldos
      .filter((f) => this.parseMoneda(f.texto) > 0.004)
      .map((f) => ({
        nombreTipoAporte: f.nombre,
        valor: +this.parseMoneda(f.texto).toFixed(2),
        saldoActual: f.saldo,
      }));

    const reparto: LineaRepartoBeneficiario[] = this.repartoBeneficiarios();

    // Aviso central de este camino (§7.4): no es una devolución, son N — una por beneficiario.
    const data: ConfirmarDevolucionBeneficiariosData = {
      participe: entidad.razonSocial,
      identificacion: entidad.numeroIdentificacion,
      fecha: this.formatFecha(this.fecha()),
      motivo: this.motivo.trim(),
      debitoAutomatico: this.debitoAutomatico,
      referencia: this.referencia.trim(),
      lineas,
      reparto,
      total: this.totalADevolver(),
    };

    this.dialog
      .open(ConfirmarDevolucionBeneficiariosDialogComponent, {
        data,
        width: '780px',
        maxWidth: '96vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((confirmado?: boolean) => {
        if (confirmado) {
          this.enviarDevolucionBeneficiarios(entidad, fechaTexto, idEmpresa, idUsuario);
        }
      });
  }

  private enviarDevolucionBeneficiarios(
    entidad: Entidad,
    fechaTexto: string,
    idEmpresa: number,
    idUsuario: number
  ): void {
    const detalle: DetalleSolicitudDevolucion[] = this.saldos
      .filter((f) => this.parseMoneda(f.texto) > 0.004)
      .map((f) => ({ idTipoAporte: f.idTipoAporte, valor: +this.parseMoneda(f.texto).toFixed(2) }));

    if (!detalle.length) return;

    const solicitud: SolicitudDevolucionBeneficiarios = {
      idEntidad: entidad.codigo,
      idEmpresa,
      idUsuario,
      usuario: usuarioSesion(),
      fecha: fechaTexto,
      motivo: this.motivo.trim() || null,
      debitoAutomatico: this.debitoAutomatico,
      referencia: this.referencia.trim() || null,
      detalle,
    };

    this.registrando.set(true);
    this.devolucionService.registrarParaBeneficiarios(solicitud).subscribe({
      next: (creadas: ResultadoDevolucionBeneficiario[]) => {
        this.registrando.set(false);

        this.limpiarMontos();
        this.motivo = '';
        this.referencia = '';
        this.debitoAutomatico = false;
        // Igual que en el camino de los vivos: el saldo y el historial se vuelven a pedir al
        // backend, no se recalculan en memoria. Los beneficiarios también, por si algo cambió.
        this.cargarSaldos(entidad.codigo);
        this.cargarHistorial(entidad.codigo);
        this.cargarBeneficiariosDevolucion(entidad.codigo);

        // §7.4: mostrar las devoluciones creadas, cada una con su número — no dejar que el
        // operador tenga que ir a buscarlas al historial de abajo.
        this.dialog.open(ResultadoDevolucionBeneficiariosDialogComponent, {
          data: { creadas },
          width: '640px',
          maxWidth: '96vw',
          autoFocus: false,
        });
      },
      error: (err: { mensaje?: string } | null) => {
        this.registrando.set(false);
        // 400 = partícipe no fallecido, sin beneficiarios activos, o los porcentajes no suman
        // 100 — se muestra el mensaje del backend tal cual, sin deducir nada del código HTTP.
        this.snackBar.open(
          err?.mensaje || 'No se pudo registrar la devolución para los beneficiarios.',
          'Cerrar',
          { duration: 8000 }
        );
        // Es la red de seguridad de una carrera contra lo que la pantalla ya había validado: se
        // vuelve a pedir para que la tabla del reparto quede al día con lo que ve el backend.
        this.cargarBeneficiariosDevolucion(entidad.codigo);
      },
    });
  }

  private enviarDevolucion(
    entidad: Entidad,
    cuentaDestino: CuentaBancariaParticipe,
    fechaTexto: string,
    idEmpresa: number,
    idUsuario: number
  ): void {
    const detalle: DetalleSolicitudDevolucion[] = this.saldos
      .filter((f) => this.parseMoneda(f.texto) > 0.004)
      .map((f) => ({ idTipoAporte: f.idTipoAporte, valor: +this.parseMoneda(f.texto).toFixed(2) }));

    if (!detalle.length) return;

    const solicitud: SolicitudDevolucion = {
      idEntidad: entidad.codigo,
      idCuentaBancariaParticipe: cuentaDestino.codigo,
      // La cuenta de origen la asigna Tesorería al aprobar el pago, no crédito: no se manda (o va
      // en null, según lo que el backend termine esperando). Ver comentario en el modelo.
      idEmpresa,
      idUsuario,
      usuario: usuarioSesion(),
      // Ya es `yyyy-MM-dd`: nunca un Date ni nada terminado en Z.
      fecha: fechaTexto,
      motivo: this.motivo.trim() || null,
      debitoAutomatico: this.debitoAutomatico,
      referencia: this.referencia.trim() || null,
      detalle,
    };

    this.registrando.set(true);
    this.devolucionService.registrar(solicitud).subscribe((resp) => {
      this.registrando.set(false);

      if (resp.exito) {
        const idDevolucionNueva = resp.resultado?.idDevolucion ?? null;
        // Se lee antes de limpiar el formulario: es la fecha con la que se registró esta
        // devolución, no la que quede en pantalla después.
        const anioDevolucionNueva = this.fecha().getFullYear();

        const accion = idDevolucionNueva ? 'Imprimir informe' : 'Cerrar';
        const ref = this.snackBar.open(resp.mensaje ?? 'Devolución registrada.', accion, { duration: 10000 });
        if (idDevolucionNueva) {
          ref.onAction().subscribe(() => this.imprimirInformeNecesidadPago(idDevolucionNueva, anioDevolucionNueva));
        }

        this.limpiarMontos();
        this.motivo = '';
        this.referencia = '';
        this.debitoAutomatico = false;
        // El saldo lo recalcula la base de datos: se vuelve a pedir, no se resta en memoria.
        this.cargarSaldos(entidad.codigo);
        this.cargarHistorial(entidad.codigo);
        return;
      }

      this.snackBar.open(mensajeDeRespuestaDevolucion(resp), 'Cerrar', { duration: 8000 });

      // La transacción no dejó nada escrito, pero varios códigos significan que lo que la
      // pantalla tiene en memoria quedó viejo: se refresca lo que corresponde a cada uno.
      switch (resp.error) {
        case 'SALDO_INSUFICIENTE':
        case 'TIPO_APORTE_NO_VIGENTE':
          this.cargarSaldos(entidad.codigo);
          break;
        case 'SIN_CUENTA_BANCARIA':
        case 'CUENTA_NO_ENCONTRADA':
          this.cargarCuentasParticipe(entidad.codigo);
          break;
      }
    });
  }

  // ================= anular =================

  puedeAnular(devolucion: DevolucionListado): boolean {
    return puedeAnularse(devolucion.estado, devolucion.estadoPago);
  }

  anular(devolucion: DevolucionListado): void {
    const entidad = this.entidadSeleccionada();
    if (!entidad || !this.puedeAnular(devolucion)) return;

    const idUsuario = this.idUsuarioSesion();
    if (!idUsuario) {
      this.snackBar.open('No se pudo determinar el usuario de la sesión. Vuelva a iniciar sesión.', 'Cerrar', { duration: 6000 });
      return;
    }

    const datos: AnularDevolucionDialogData = {
      titulo: `Anular devolución #${devolucion.idDevolucion}`,
      advertencia:
        `Se revierten los aportes negativos por ${this.formatMoneda(devolucion.valorTotal)} y se anula la orden ` +
        'de pago en Cuentas por Pagar. Solo es posible mientras el pago no esté confirmado.',
    };

    this.dialog
      .open(AnularDevolucionDialogComponent, { data: datos, width: '520px', maxWidth: '96vw', autoFocus: false })
      .afterClosed()
      .subscribe((res?: AnularDevolucionDialogResult) => {
        if (!res?.motivo) return;
        const { motivo, fechaContable } = res;
        this.anulandoId.set(devolucion.idDevolucion);
        this.devolucionService
          .anular(devolucion.idDevolucion, { motivo, usuario: usuarioSesion(), idUsuario, fechaContable })
          .subscribe((resp) => {
            this.anulandoId.set(null);
            this.snackBar.open(
              resp.exito ? (resp.mensaje ?? 'Devolución anulada.') : mensajeDeRespuestaDevolucion(resp),
              'Cerrar',
              { duration: 7000 }
            );
            // Tanto si se anuló como si el estado real ya era otro (el pago se confirmó mientras
            // tanto), lo que hay en pantalla quedó viejo: se vuelve a pedir todo al backend.
            this.cargarSaldos(entidad.codigo);
            this.cargarHistorial(entidad.codigo);
          });
      });
  }

  // ================= reemitir pago =================

  /**
   * `EN_PAGO(2)` o `PAGADA(3)`, con orden enlazada. No se oculta con la orden CONFIRMADA: el
   * backend responde con el número de la orden a reversar, y ese mensaje es justamente lo que el
   * operador necesita ver (§7.3 del contrato).
   */
  puedeReemitir(devolucion: DevolucionListado): boolean {
    const enPagoOPagada =
      devolucion.estado === EstadoDevolucion.EN_PAGO || devolucion.estado === EstadoDevolucion.PAGADA;
    // `estadoPago` exige además != null: con un WAR de backend viejo (sin este campo) llega
    // `undefined` y el botón no debe aparecer, porque el endpoint /reemitirPago todavía no existe.
    return enPagoOPagada && !!devolucion.idPagoProgramado && devolucion.estadoPago != null;
  }

  /** Aviso de la tarjeta cuando la orden enlazada ya quedó rechazada o anulada en tesorería (§7.2). */
  mostrarAvisoOrdenRechazada(devolucion: DevolucionListado): boolean {
    const enPagoOPagada =
      devolucion.estado === EstadoDevolucion.EN_PAGO || devolucion.estado === EstadoDevolucion.PAGADA;
    return (
      enPagoOPagada &&
      (devolucion.estadoPago === EstadoPagoOrden.RECHAZADO || devolucion.estadoPago === EstadoPagoOrden.ANULADO)
    );
  }

  textoAvisoOrdenRechazada(devolucion: DevolucionListado): string {
    const accion = devolucion.estadoPago === EstadoPagoOrden.RECHAZADO ? 'rechazada' : 'anulada';
    return `La orden de pago N° ${devolucion.idPagoProgramado} fue ${accion} en tesorería. Reemita el pago o anule la devolución.`;
  }

  reemitirPago(devolucion: DevolucionListado): void {
    const entidad = this.entidadSeleccionada();
    if (!entidad || !this.puedeReemitir(devolucion) || !devolucion.idPagoProgramado) return;

    const idEmpresa = empresaSesionCodigo();
    if (!idEmpresa) {
      this.snackBar.open(
        'No se pudo determinar la empresa de la sesión. Vuelva a iniciar sesión antes de reemitir el pago.',
        'Cerrar',
        { duration: 6000 }
      );
      return;
    }
    const idUsuario = this.idUsuarioSesion();
    if (!idUsuario) {
      this.snackBar.open('No se pudo determinar el usuario de la sesión. Vuelva a iniciar sesión.', 'Cerrar', { duration: 6000 });
      return;
    }

    const opciones: OpcionCuentaReemision[] = this.cuentasParticipe().map((c) => ({
      cuenta: c,
      etiqueta: this.etiquetaCuentaParticipe(c),
    }));

    const datos: ReemitirPagoDialogData = {
      idDevolucion: devolucion.idDevolucion,
      idPagoActual: devolucion.idPagoProgramado,
      estadoPago: devolucion.estadoPago,
      estadoPagoTexto: devolucion.estadoPagoTexto,
      idEmpresa,
      idUsuario,
      opciones,
    };

    this.reemitiendoId.set(devolucion.idDevolucion);
    this.dialog
      .open(ReemitirPagoDialogComponent, { data: datos, width: '560px', maxWidth: '96vw', autoFocus: false })
      .afterClosed()
      .subscribe((resultado?: ReemitirPagoDialogResultado) => {
        this.reemitiendoId.set(null);
        if (!resultado) return;
        this.snackBar.open(resultado.mensaje, 'Cerrar', { duration: 8000 });
        // Igual que tras registrar/anular: el saldo y el estado se vuelven a pedir al backend, no
        // se recalculan en memoria.
        this.cargarSaldos(entidad.codigo);
        this.cargarHistorial(entidad.codigo);
      });
  }

  // ================= informe de necesidad de pago =================

  /**
   * Abre el diálogo de parámetros y, si el operador confirma, genera el PDF
   * (`docs/crd/API-INFORME-NECESIDAD-PAGO.md`). Un solo método para los dos puntos de entrada
   * (al registrar y desde el histórico): no se duplica la lógica de armado del reporte.
   */
  imprimirInformeNecesidadPago(idDevolucion: number, anioDevolucion: number): void {
    this.dialog
      .open(InformeNecesidadPagoDialogComponent, {
        data: { anio: anioDevolucion },
        width: '520px',
        maxWidth: '96vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((resultado?: InformeNecesidadPagoDialogResultado) => {
        if (resultado) this.generarInformeNecesidadPago(idDevolucion, resultado);
      });
  }

  /** Año de la devolución de una fila del histórico, para precargar "Fecha desde" en el diálogo. */
  anioDeDevolucion(fechaBackend: string | null | undefined): number {
    const fecha = this.funcionesDatos.convertirFechaDesdeBackend(fechaBackend);
    return fecha ? fecha.getFullYear() : new Date().getFullYear();
  }

  private generarInformeNecesidadPago(
    idDevolucion: number,
    resultado: InformeNecesidadPagoDialogResultado
  ): void {
    // `resultado.fechaDesde` ya es un Date local (del datepicker del diálogo): formatearFecha()
    // arma el string a partir de sus componentes, nunca reparseando un string ya existente.
    const fechaDesdeTexto = this.devolucionService.formatearFecha(resultado.fechaDesde);
    const parametros = {
      P_ID_DEVOLUCION: idDevolucion,
      P_NUMERO_INFORME: resultado.numeroInforme,
      P_OBSERVACIONES: resultado.observaciones,
      P_FECHA_DESDE: fechaDesdeTexto,
    };

    this.generandoInformeId.set(idDevolucion);
    this.jasperReportes.generar('crd', REPORTE_INFORME_NECESIDAD_PAGO, parametros, 'PDF').subscribe({
      next: (blob) => {
        this.generandoInformeId.set(null);
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
        // No se revoca en el mismo tick: la pestaña nueva recién va a pedir el contenido de la
        // URL `blob:` después de abrirse (mismo cuidado que `guardarArchivo()`).
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      },
      error: async (err: HttpErrorResponse) => {
        this.generandoInformeId.set(null);
        // El endpoint responde blob cuando sale bien y JSON cuando falla; con
        // `responseType: 'blob'` el error TAMBIÉN llega como blob (§5 del contrato).
        let mensaje = 'No se pudo generar el informe.';
        if (err?.error instanceof Blob) {
          try {
            mensaje = JSON.parse(await err.error.text())?.mensaje ?? mensaje;
          } catch {
            /* deja el mensaje genérico */
          }
        }
        this.snackBar.open(mensaje, 'Cerrar', { duration: 7000 });
      },
    });
  }

  // ================= presentación del historial =================

  nombreEstado(estado: number | null | undefined): string {
    return nombreEstadoDevolucion(estado);
  }

  claseEstado(estado: number | null | undefined): string {
    if (estado == null) return 'est-registrada';
    return CLASE_ESTADO_DEVOLUCION[Number(estado)] ?? 'est-registrada';
  }

  iconoEstado(estado: number | null | undefined): string {
    if (estado == null) return 'help';
    return ICONO_ESTADO_DEVOLUCION[Number(estado)] ?? 'help';
  }

  // ================= utilidades =================

  /**
   * Fechas que llegan del backend. Se normalizan con `FuncionesDatosService` en vez de parsearlas
   * a mano: un `yyyy-MM-dd` pasado a `new Date()` se interpreta como UTC y en Ecuador se muestra
   * un día antes.
   */
  formatFecha(fecha: unknown): string {
    return this.funcionesDatos.formatoFecha(fecha, 2) || '—';
  }

  formatMoneda(n: number | null | undefined): string {
    return '$' + (n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  parseMoneda(texto: string | null | undefined): number {
    if (!texto) return 0;
    const n = parseFloat(String(texto).replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? 0 : n;
  }

  private idEmpresaSesion(): number {
    return +(sessionStorage.getItem('idEmpresa') || localStorage.getItem('idEmpresa') || '0');
  }

  private idUsuarioSesion(): number {
    return +(sessionStorage.getItem('idUsuario') || localStorage.getItem('idUsuario') || '0');
  }
}
