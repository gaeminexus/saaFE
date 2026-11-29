import { CommonModule } from '@angular/common';
import { Component, Inject, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { MaterialFormModule } from '../../../../shared/modules/material-form.module';
import { empresaSesionCodigo } from '../../../../shared/services/empresa-sesion';
import { FuncionesDatosService } from '../../../../shared/services/funciones-datos.service';
import { usuarioSesion } from '../../../../shared/services/usuario-sesion';
import { TOLERANCIA_MONTO } from '../../model/pagos/catalogos-pago';
import { SaldoAporte, SimulacionPrecancelacion } from '../../model/pagos/operaciones-pago';
import { DesgloseAporte, mensajeDeRespuesta } from '../../model/pagos/respuesta-pago';
import { GarantePrestamo } from '../../model/garante-prestamo';
import { ComprobanteCobroService } from '../../service/comprobante-cobro.service';
import { CobroCreditoService } from '../../service/cobro-credito.service';
import { GarantePrestamoService } from '../../service/garante-prestamo.service';
import { OperacionesPagoPrestamoService } from '../../service/operaciones-pago-prestamo.service';
import { CobroRegistradoDialogComponent } from './cobro-registrado-dialog.component';
import { ContextoPrestamo, SalidaDialogoPago } from './contexto-prestamo';
import { FuenteAportes, FuenteAportesGaranteComponent, confirmarPagoConGarante } from './fuente-aportes-garante.component';
import { ReciboOperacionDialogComponent } from './recibo-operacion-dialog.component';
import { RespaldoCobroComponent } from './respaldo-cobro.component';
import { enviarConOmisionDeDuplicado } from '../../util/omision-cobro-duplicado';
import { SolicitudRegistroCobro, ResultadoRegistroCobro } from '../../model/cobros/cobro-credito';

type Paso = 'simulacion' | 'reparto';

/** Renglón editable del reparto entre efectivo y cada tipo de aporte disponible. */
interface RenglonFondo {
  clave: string;
  nombre: string;
  /** null en el renglón de efectivo. */
  idTipoAporte: number | null;
  /** Infinity para efectivo; el saldo disponible para los aportes. */
  disponible: number;
  texto: string;
}

/**
 * Precancelación en dos pasos obligatorios (§8-§9 y flujo C de la guía).
 *
 * El backend re-verifica el monto al aplicar, así que la simulación no es opcional: define el
 * `valorTotalPrecancelacion` que hay que cobrar y que el reparto entre efectivo y aportes debe
 * igualar con ±0.01 de tolerancia. Como el valor depende de la fecha de corte (la mora sigue
 * corriendo), cambiar la fecha invalida el reparto y obliga a simular de nuevo.
 *
 * La parte del reparto que va en efectivo/transferencia es dinero que entra por fuera del sistema:
 * en cuanto ese renglón tiene valor, el bloque de respaldo (banco, referencia y comprobante
 * digitalizado) pasa a ser obligatorio y su ruta se estampa en los pagos que genere la operación.
 * Un reparto cubierto íntegramente con saldo de aportes no necesita respaldo externo.
 *
 * Ese mismo renglón (¿hay depósito?) decide el ruteo (docs/crd/API-COBROS-APROBACION-CONTABILIDAD.md
 * §2): con depósito —100% efectivo o mezclado con aportes— pasa por CRD.CBCR y queda REGISTRADO,
 * pendiente de aprobación de contabilidad; sin depósito (100% aportes) no hay nada que contabilidad
 * pueda verificar, así que se sigue aplicando en el acto con el endpoint directo de siempre.
 */
@Component({
  selector: 'app-precancelacion-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MaterialFormModule, RespaldoCobroComponent, FuenteAportesGaranteComponent],
  templateUrl: './precancelacion-dialog.component.html',
  styleUrl: './precancelacion-dialog.component.scss',
})
export class PrecancelacionDialogComponent {
  private servicio = inject(OperacionesPagoPrestamoService);
  private comprobantes = inject(ComprobanteCobroService);
  private cobroCreditoService = inject(CobroCreditoService);
  private funcionesDatos = inject(FuncionesDatosService);
  private dialog = inject(MatDialog);
  private garanteService = inject(GarantePrestamoService);

  /** Bloque de respaldo. Se renderiza siempre: recalcular no debe perder el comprobante cargado. */
  respaldo = viewChild(RespaldoCobroComponent);

  readonly hoy = new Date();

  paso = signal<Paso>('simulacion');
  simulando = signal(false);
  aplicando = signal(false);
  cargandoSaldos = signal(false);

  fechaCorte = signal<Date>(new Date());
  /**
   * Fecha de afectación contable (docs/crd/API-FECHA-AFECTACION-COBRO.md, 2026-10-05), por defecto
   * hoy. Solo aplica cuando hay depósito (`requiereRespaldo()`): el 100% aportes no pasa por CBCR.
   */
  fechaAfectacion = signal<Date>(new Date());
  observacion = '';

  simulacion = signal<SimulacionPrecancelacion | null>(null);
  saldos = signal<SaldoAporte[]>([]);
  detalleExigiblesAbierto = signal(false);

  errorMensaje = signal<string | null>(null);
  errorCodigo = signal<string | null>(null);
  /** Se enciende tras un MONTO_NO_COINCIDE: exige una confirmación nueva sobre el monto corregido. */
  montoRecalculado = signal(false);

  // ---- aportes del garante (DISENO-PAGO-CON-APORTES-DEL-GARANTE §G6) ----
  /** Garante activo partícipe del préstamo, si lo tiene. */
  garante = signal<GarantePrestamo | null>(null);
  fuente = signal<FuenteAportes>('deudor');
  /** Autorización firmada del garante: obligatoria con aportes del garante. */
  autorizacion = signal<File | null>(null);
  /** Con garante el reparto es 100 % aportes del garante: no hay renglón de efectivo ni depósito. */
  usaGarante = computed(() => this.fuente() === 'garante' && !!this.garante());
  autorizacionLista = computed(() => !this.usaGarante() || this.autorizacion() != null);

  /** Renglones del reparto; se mutan directamente, por eso el contador de versión. */
  fondos: RenglonFondo[] = [];
  private fondosVersion = signal(0);

  total = computed(() => this.simulacion()?.valorTotalPrecancelacion ?? 0);

  repartido = computed(() => {
    this.fondosVersion();
    return +this.fondos.reduce((s, f) => s + this.parseMoneda(f.texto), 0).toFixed(2);
  });

  diferencia = computed(() => +(this.total() - this.repartido()).toFixed(2));
  cuadra = computed(() => Math.abs(this.diferencia()) <= TOLERANCIA_MONTO);
  /** Hay algo que corregir: falta o sobra. "Completar" también sirve para bajar un fondo pasado. */
  necesitaAjuste = computed(() => Math.abs(this.diferencia()) > TOLERANCIA_MONTO);

  /** Un aporte solo puede usarse hasta su saldo; el efectivo no tiene tope. */
  hayExcesoEnAlgunAporte = computed(() => {
    this.fondosVersion();
    return this.fondos.some(
      (f) => f.idTipoAporte != null && this.parseMoneda(f.texto) > f.disponible + TOLERANCIA_MONTO
    );
  });

  /** Lo que se cobra en efectivo/transferencia: la parte que entra por fuera del sistema. */
  montoEfectivo = computed(() => {
    this.fondosVersion();
    const efectivo = this.fondos.find((f) => f.idTipoAporte == null);
    return +this.parseMoneda(efectivo?.texto).toFixed(2);
  });

  /**
   * Doble rol: gatea el bloque de respaldo (comprobante/referencia obligatorios) Y decide el
   * ruteo — cualquier reparto con depósito, sea 100% efectivo o mixto con aportes, pasa por
   * CRD.CBCR pendiente de aprobación; 100% aportes (sin depósito) se aplica en el acto por el
   * endpoint directo, porque no hay nada que contabilidad pueda verificar. Es la misma pregunta
   * ("¿entró plata de afuera?") respondida una sola vez — ver `enviarPrecancelacion` y la plantilla.
   */
  requiereRespaldo = computed(() => this.montoEfectivo() > 0.004);

  respaldoListo = computed(() => !this.requiereRespaldo() || (this.respaldo()?.completo() ?? false));

  /**
   * Se exige SIEMPRE (docs/crd/API-FECHA-AFECTACION-COBRO.md §2bis, 2026-10-05): con depósito va
   * por CBCR (§1); 100% aportes va directo por `/prst/precancelar`, que desde el §2bis también
   * acepta `fechaAfectacion` (opcional en el body, pero la pantalla la sigue exigiendo siempre).
   */
  fechaAfectacionValida = computed(() => this.cobroCreditoService.fechaAfectacionValida(this.fechaAfectacion(), this.fechaCorte()));

  /** Aviso del §3.1: la mora que se generó después del pago real se elimina al recalcular. Aplica en los dos caminos. */
  esPagoTardio = computed(() => this.cobroCreditoService.esPagoTardio(this.fechaCorte()));

  puedeConfirmar = computed(
    () =>
      this.cuadra() &&
      !this.hayExcesoEnAlgunAporte() &&
      !this.aplicando() &&
      this.total() > 0.004 &&
      this.fechaAfectacionValida() &&
      this.respaldoListo() &&
      this.autorizacionLista()
  );

  saldoAportesTotal = computed(() => this.saldos().reduce((s, a) => s + Math.max(a.saldo ?? 0, 0), 0));

  constructor(
    private dialogRef: MatDialogRef<PrecancelacionDialogComponent, SalidaDialogoPago | undefined>,
    @Inject(MAT_DIALOG_DATA) public data: ContextoPrestamo
  ) {
    this.simular();
    this.cargarGarante();
  }

  /** Dato accesorio: si falla, el diálogo sigue precancelando solo con fondos del deudor. */
  private cargarGarante(): void {
    if (!this.data.idPrestamo) return;
    this.garanteService.porPrestamo(this.data.idPrestamo).subscribe({
      next: (g) => {
        if (g?.codigo && g.idEntidad && g.estado !== 0) this.garante.set(g);
      },
      error: () => {},
    });
  }

  /** Cambia de quién son los aportes: se rearma el reparto y se vuelve a pedir la autorización. */
  cambiarFuente(fuente: FuenteAportes): void {
    if (fuente === this.fuente()) return;
    this.fuente.set(fuente);
    this.autorizacion.set(null);
    this.errorMensaje.set(null);
    this.errorCodigo.set(null);
    this.saldos.set([]);
    if (this.simulacion()) this.cargarSaldos(true);
  }

  // ================= paso 1: simular =================

  simular(): void {
    if (this.simulando()) return;
    this.errorMensaje.set(null);
    this.errorCodigo.set(null);
    this.montoRecalculado.set(false);
    this.simulando.set(true);

    const fecha = this.servicio.formatearFecha(this.fechaCorte());
    this.servicio.simularPrecancelacion(this.data.idPrestamo, fecha).subscribe((resp) => {
      this.simulando.set(false);
      if (resp.exito && resp.resultado) {
        const primeraCarga = this.fondos.length === 0;
        this.simulacion.set(resp.resultado);
        this.paso.set('reparto');
        this.cargarSaldos(primeraCarga);
      } else {
        this.simulacion.set(null);
        this.paso.set('simulacion');
        this.errorCodigo.set(String(resp.error ?? ''));
        this.errorMensaje.set(mensajeDeRespuesta(resp));
      }
    });
  }

  /** Cambiar la fecha de corte cambia la mora: hay que volver a simular antes de repartir. */
  onFechaCorteCambio(fecha: Date): void {
    this.fechaCorte.set(fecha);
    this.paso.set('simulacion');
    this.simulacion.set(null);
  }

  /**
   * @param precargarEfectivo solo en la primera carga. Al refrescar saldos tras un error se
   * conserva lo que el usuario ya había repartido: volver a poner el total en el renglón de
   * efectivo dejaría el reparto cuadrado y confirmable con un clic, registrando en efectivo un
   * dinero que el socio nunca entregó.
   */
  private cargarSaldos(precargarEfectivo: boolean): void {
    const idEntidad = this.usaGarante() ? this.garante()?.idEntidad : this.data.idEntidad;
    this.construirFondos([], precargarEfectivo);
    if (!idEntidad) return;

    this.cargandoSaldos.set(true);
    this.servicio.saldosPorEntidad(idEntidad).subscribe((resp) => {
      this.cargandoSaldos.set(false);
      // Una lista vacía es 200 con []: el partícipe simplemente no tiene aportes.
      const disponibles = (resp.exito ? resp.resultado ?? [] : []).filter((a) => (a.saldo ?? 0) > 0.004);
      this.saldos.set(disponibles);
      this.construirFondos(disponibles, precargarEfectivo);
    });
  }

  private construirFondos(saldos: SaldoAporte[], precargarEfectivo: boolean): void {
    // Lo que el usuario ya escribió, por si esto es un refresco y no la carga inicial.
    const textoPrevio = new Map(this.fondos.map((f) => [f.clave, f.texto]));
    const texto = (clave: string, porDefecto = '') =>
      precargarEfectivo ? porDefecto : textoPrevio.get(clave) ?? porDefecto;

    this.fondos = [
      ...(this.usaGarante() ? [] : [{
        clave: 'efectivo',
        nombre: 'Efectivo / transferencia',
        idTipoAporte: null,
        disponible: Number.POSITIVE_INFINITY,
        // Arranca con todo en efectivo: es el caso más común en ventanilla.
        texto: texto('efectivo', this.formatMoneda(this.total())),
      }]),
      ...saldos.map((a) => ({
        clave: `aporte-${a.idTipoAporte}`,
        nombre: a.nombre,
        idTipoAporte: a.idTipoAporte,
        disponible: +(a.saldo ?? 0).toFixed(2),
        texto: texto(`aporte-${a.idTipoAporte}`),
      })),
    ];
    this.fondosVersion.update((v) => v + 1);
  }

  // ================= paso 2: reparto =================

  /** Al tocar el reparto se apaga el aviso del intento anterior: ya no describe lo que hay. */
  private repartoCambiado(): void {
    this.fondosVersion.update((n) => n + 1);
    this.errorMensaje.set(null);
    this.errorCodigo.set(null);
    this.montoRecalculado.set(false);
  }

  onFondoBlur(fondo: RenglonFondo): void {
    let v = Math.max(this.parseMoneda(fondo.texto), 0);
    if (fondo.idTipoAporte != null && v > fondo.disponible + TOLERANCIA_MONTO) v = fondo.disponible;
    v = +v.toFixed(2);
    fondo.texto = v > 0.004 ? this.formatMoneda(v) : '';
    this.repartoCambiado();
  }

  /** Asigna a este fondo lo que falta para cuadrar, sin pasarse de su disponible. */
  completarConEsteFondo(fondo: RenglonFondo): void {
    const yaPuesto = this.parseMoneda(fondo.texto);
    const objetivo = yaPuesto + this.diferencia();
    const tope = fondo.idTipoAporte != null ? fondo.disponible : Number.POSITIVE_INFINITY;
    const v = +Math.max(Math.min(objetivo, tope), 0).toFixed(2);
    fondo.texto = v > 0.004 ? this.formatMoneda(v) : '';
    this.repartoCambiado();
  }

  todoEnEfectivo(): void {
    for (const f of this.fondos) {
      f.texto = f.idTipoAporte == null ? this.formatMoneda(this.total()) : '';
    }
    this.repartoCambiado();
  }

  /** Consume primero los aportes disponibles y deja el resto en efectivo. */
  usarAportesPrimero(): void {
    let restante = this.total();
    for (const f of this.fondos) {
      if (f.idTipoAporte == null) continue;
      const usar = +Math.min(f.disponible, Math.max(restante, 0)).toFixed(2);
      f.texto = usar > 0.004 ? this.formatMoneda(usar) : '';
      restante = +(restante - usar).toFixed(2);
    }
    const efectivo = this.fondos.find((f) => f.idTipoAporte == null);
    if (efectivo) efectivo.texto = restante > 0.004 ? this.formatMoneda(restante) : '';
    this.repartoCambiado();
  }

  limpiarReparto(): void {
    for (const f of this.fondos) f.texto = '';
    this.repartoCambiado();
  }

  montoDe(fondo: RenglonFondo): number {
    this.fondosVersion();
    return this.parseMoneda(fondo.texto);
  }

  // ================= confirmar =================

  /**
   * Aplica la precancelación. Cuando hay parte en efectivo/transferencia son dos etapas: primero se
   * archiva el comprobante —su ruta viaja DENTRO del request— y recién con el archivo en el
   * servidor se llama al endpoint. Si la subida falla se aborta sin haber tocado plata.
   */
  confirmar(): void {
    if (!this.puedeConfirmar()) return;
    this.errorMensaje.set(null);
    this.errorCodigo.set(null);
    this.aplicando.set(true);

    if (this.usaGarante()) {
      this.confirmarConGarante();
      return;
    }

    this.archivarComprobante((ruta, exito) => {
      if (!exito) {
        this.aplicando.set(false);
        return;
      }
      this.enviarPrecancelacion(ruta);
    });
  }

  /**
   * Con aportes del garante: confirmación explícita (§G3) con el aviso de comprometido (§G5, no
   * detiene), se archiva la autorización firmada y recién entonces se envía `precancelar` con `idGarante`.
   */
  private confirmarConGarante(): void {
    const garante = this.garante();
    const archivo = this.autorizacion();
    if (!garante || !archivo) {
      this.aplicando.set(false);
      return;
    }
    confirmarPagoConGarante(this.dialog, this.servicio, {
      garante,
      monto: this.repartido(),
      tituloPrestamo: this.data.titulo,
      deudor: this.data.participante ?? '',
    }).subscribe((confirmado) => {
      if (!confirmado) {
        this.aplicando.set(false);
        return;
      }
      this.comprobantes
        .archivar(archivo, this.comprobantes.carpetaDePrestamo(this.data.idPrestamo), String(this.data.idPrestamo))
        .subscribe((resultado) => {
          if (resultado.error || !resultado.ruta) {
            this.aplicando.set(false);
            this.errorCodigo.set('COMPROBANTE_NO_ARCHIVADO');
            this.errorMensaje.set(this.comprobantes.mensajeDeFallo(resultado.error ?? ''));
            return;
          }
          this.enviarPrecancelacion(resultado.ruta);
        });
    });
  }

  private archivarComprobante(continuar: (ruta: string | null, exito: boolean) => void): void {
    const archivo = this.requiereRespaldo() ? this.respaldo()?.datos().archivo ?? null : null;
    if (!archivo) {
      continuar(null, true);
      return;
    }

    this.comprobantes
      .archivar(
        archivo,
        this.comprobantes.carpetaDePrestamo(this.data.idPrestamo),
        String(this.data.idPrestamo)
      )
      .subscribe((resultado) => {
        if (resultado.error || !resultado.ruta) {
          this.errorCodigo.set('COMPROBANTE_NO_ARCHIVADO');
          this.errorMensaje.set(this.comprobantes.mensajeDeFallo(resultado.error ?? ''));
          continuar(null, false);
          return;
        }
        continuar(resultado.ruta, true);
      });
  }

  private enviarPrecancelacion(rutaDocumentoRespaldo: string | null): void {
    const efectivo = this.fondos.find((f) => f.idTipoAporte == null);
    const aportes: DesgloseAporte[] = this.fondos
      .filter((f) => f.idTipoAporte != null && this.parseMoneda(f.texto) > 0.004)
      .map((f) => ({ idTipoAporte: f.idTipoAporte as number, valor: +this.parseMoneda(f.texto).toFixed(2) }));

    const fecha = this.servicio.formatearFecha(this.fechaCorte());
    const fechaAfectacion = this.servicio.formatearFecha(this.fechaAfectacion());
    const montoEfectivo = +this.parseMoneda(efectivo?.texto).toFixed(2);

    // Cualquier reparto CON depósito —100% efectivo/transferencia o mezclado con aportes— pasa por
    // CRD.CBCR: el desglose de aportes CONSUMIDOS viaja en detalles[0].aportes
    // (`DetalleRegistroCobroDTO.aportes`, backend, agregado 2026-08-30). Solo el 100% aportes (sin
    // depósito) se sigue aplicando en el acto con el endpoint directo de siempre: sin depósito no
    // hay nada que contabilidad pueda verificar.
    if (montoEfectivo > 0.004) {
      this.registrarPrecancelacionEnContabilidad(montoEfectivo, aportes, fecha, fechaAfectacion, rutaDocumentoRespaldo);
      return;
    }

    // 100% aportes: sigue siendo el único caso que llama al endpoint directo, así que sigue siendo
    // el único que necesita idEmpresa acá (CBCR no lo lleva — lo deriva de idCuentaBancaria).
    const idEmpresa = empresaSesionCodigo();
    if (idEmpresa == null) {
      this.aplicando.set(false);
      this.errorMensaje.set('No se pudo determinar la empresa de la sesión. Vuelva a iniciar sesión y reintente.');
      this.comprobantes.descartar(rutaDocumentoRespaldo);
      return;
    }

    this.servicio
      .precancelar({
        idEmpresa,
        idPrestamo: this.data.idPrestamo,
        valorEfectivo: montoEfectivo,
        aportes: aportes.length ? aportes : undefined,
        usuario: usuarioSesion(),
        observacion: this.armarObservacion(),
        fecha,
        fechaAfectacion,
        rutaDocumentoRespaldo,
        ...(this.usaGarante() ? { idGarante: this.garante()?.codigo } : {}),
      })
      .subscribe((resp) => {
        this.aplicando.set(false);

        if (resp.exito && resp.resultado) {
          const resultado = resp.resultado;
          this.dialog.open(ReciboOperacionDialogComponent, {
            data: {
              tipo: 'PRECANCELACION',
              tituloPrestamo: this.data.titulo,
              participante: this.data.participante ?? undefined,
              mensaje: resp.mensaje,
              fecha: fecha ?? undefined,
              precancelacion: resultado,
              nombresTipoAporte: this.nombresTipoAporte(),
              detalleExtra: [
                ...(this.usaGarante()
                  ? [{ label: 'Origen de los aportes', valor: `Aportes del garante ${this.garante()?.nombre} (C.C. ${this.garante()?.cedula})` }]
                  : []),
                { label: 'Intereses condonados', valor: this.formatMoneda(this.simulacion()?.interesCondonado) },
                { label: 'Pagado en efectivo', valor: this.formatMoneda(this.parseMoneda(efectivo?.texto)) },
                ...this.detalleDelRespaldo(rutaDocumentoRespaldo),
              ],
            },
            width: '760px',
            maxWidth: '95vw',
            autoFocus: false,
          });
          this.dialogRef.close({ accion: 'aplicado', recargarTabla: true, precancelacion: resultado });
          return;
        }

        this.errorCodigo.set(String(resp.error ?? ''));
        this.errorMensaje.set(mensajeDeRespuesta(resp));
        // El comprobante ya subido queda huérfano: no lo referencia ningún pago, así que se borra
        // para no dejar basura acumulándose en la carpeta del préstamo con cada reintento.
        this.comprobantes.descartar(rutaDocumentoRespaldo);

        // El backend devuelve el valor correcto: se refresca en pantalla y se pide confirmar de
        // nuevo, nunca se reintenta solo (§9 de la guía).
        if (resp.error === 'MONTO_NO_COINCIDE' && resp.valorTotalPrecancelacion != null) {
          const sim = this.simulacion();
          if (sim) {
            this.simulacion.set({ ...sim, valorTotalPrecancelacion: resp.valorTotalPrecancelacion });
            this.montoRecalculado.set(true);
          }
        }

        // El saldo pudo cambiar por otra operación concurrente. Se refrescan los disponibles pero
        // se conserva el reparto que el usuario había armado, para que corrija sobre él.
        if (resp.error === 'SALDO_APORTES_INSUFICIENTE' || resp.error === 'TIPO_APORTE_NO_VIGENTE') {
          this.cargarSaldos(false);
        }
      });
  }

  /**
   * `PRECANCELACION` con depósito, a través de CRD.CBCR: el cobro queda REGISTRADO, pendiente de
   * aprobación — el préstamo no se cancela todavía. `valorEfectivo` es SOLO la parte de depósito
   * (nunca el total); si además hay aportes consumidos, viajan en `detalles[0].aportes`.
   */
  private registrarPrecancelacionEnContabilidad(
    valorEfectivo: number,
    aportes: DesgloseAporte[],
    fecha: string | null,
    fechaAfectacion: string | null,
    rutaDocumentoRespaldo: string | null
  ): void {
    const respaldo = this.respaldo()?.datos();
    const cuenta = respaldo?.cuenta;

    // Defensivo: `respaldoListo()` ya exige cuenta, referencia y comprobante antes de habilitar el
    // botón cuando hay parte en efectivo — no debería poder llegar acá sin ellos.
    if (!cuenta || !fecha || !fechaAfectacion || !rutaDocumentoRespaldo) {
      this.aplicando.set(false);
      this.errorMensaje.set('Faltan datos del respaldo del cobro. Intente nuevamente.');
      this.comprobantes.descartar(rutaDocumentoRespaldo);
      return;
    }

    enviarConOmisionDeDuplicado<SolicitudRegistroCobro, ResultadoRegistroCobro>(this.dialog, {
        idEntidad: this.data.idEntidad ?? 0,
        tipoOperacion: 'PRECANCELACION',
        idCuentaBancaria: cuenta.codigo,
        referencia: respaldo.referencia,
        rutaRespaldo: rutaDocumentoRespaldo,
        valor: valorEfectivo,
        fecha,
        fechaAfectacion,
        observacion: this.observacion.trim() || null,
        usuario: usuarioSesion(),
        detalles: [
          {
            idPrestamo: this.data.idPrestamo,
            valor: valorEfectivo,
            aportes: aportes.length ? aportes : undefined,
          },
        ],
      }, (s) => this.cobroCreditoService.registrar(s)).subscribe((resp) => {
        this.aplicando.set(false);
        if (!resp.exito || !resp.resultado) {
          this.errorCodigo.set(resp.errorCliente ? 'ERROR_CLIENTE' : '');
          this.errorMensaje.set(resp.mensaje ?? 'No se pudo registrar el cobro.');
          this.comprobantes.descartar(rutaDocumentoRespaldo);
          return;
        }

        const registro = resp.resultado;
        this.dialog.open(CobroRegistradoDialogComponent, {
          data: {
            tipoOperacion: 'PRECANCELACION',
            idCobro: registro.idCobro,
            // Recordatorio: `registro.valor` es SOLO el depósito — si hubo aportes consumidos,
            // el total real de la precancelación es mayor. El diálogo ya avisa que nada se aplicó.
            valor: registro.valor,
            contabilidadActiva: registro.contabilidadActiva,
            tituloPrestamo: this.data.titulo,
            participante: this.data.participante ?? undefined,
            fecha,
            referencia: respaldo.referencia,
          },
          width: '640px',
          maxWidth: '96vw',
          autoFocus: false,
        });

        this.dialogRef.close({ accion: 'registrado' });
      });
  }

  /**
   * El backend guarda una sola observación por operación: el método, la referencia y la cuenta
   * receptora se anexan a la que escribió el usuario porque son el dato con el que después se
   * concilia el movimiento contra el extracto bancario. `PGPROBSR` admite 200 caracteres.
   */
  private armarObservacion(): string | null {
    const partes: string[] = [];
    const propia = this.observacion.trim();
    if (propia) partes.push(propia);
    if (this.requiereRespaldo()) {
      const resumen = this.respaldo()?.resumen();
      if (resumen) partes.push(resumen);
    }
    const texto = partes.join(' · ');
    return texto ? texto.slice(0, 200) : null;
  }

  /** Filas del recibo que dejan constancia de qué comprobante respalda la operación. */
  private detalleDelRespaldo(ruta: string | null): { label: string; valor: string }[] {
    if (!ruta) return [];
    return [
      { label: 'Comprobante adjunto', valor: this.respaldo()?.datos().archivo?.name ?? '—' },
      { label: 'Archivado en', valor: ruta },
    ];
  }

  nombresTipoAporte(): Record<number, string> {
    const mapa: Record<number, string> = {};
    for (const a of this.saldos()) mapa[a.idTipoAporte] = a.nombre;
    return mapa;
  }

  irAPagarCuotas(): void {
    this.dialogRef.close({ accion: 'ir-a-pagar' });
  }

  toggleDetalleExigibles(): void {
    this.detalleExigiblesAbierto.update((v) => !v);
  }

  cancelar(): void {
    this.dialogRef.close();
  }

  // ================= utilidades =================

  /**
   * `fechaVencimiento` llega como arreglo `[y,m,d,h,mi]` (Jackson descarta el offset en vez de
   * convertirlo): se normaliza SIEMPRE con `FuncionesDatosService`, nunca con el pipe `date` a
   * secas, que interpretaría el arreglo como fecha inválida (§10.4 de
   * docs/crd/PLAN-SIMULADORES-PRESTAMOS.md).
   */
  formatFecha(fecha: unknown): string {
    return this.funcionesDatos.formatoFecha(fecha, 2) || '—';
  }

  formatMoneda(n: number | null | undefined): string {
    return '$' + (n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  private parseMoneda(texto: string | null | undefined): number {
    if (!texto) return 0;
    const n = parseFloat(String(texto).replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? 0 : n;
  }
}
