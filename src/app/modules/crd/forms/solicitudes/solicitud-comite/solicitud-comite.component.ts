import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, ElementRef, HostBinding, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ActivatedRoute, Router } from '@angular/router';

import { FuncionesDatosService } from '../../../../../shared/services/funciones-datos.service';
import { idUsuarioSesion, leerUsuarioSesion } from '../../../../../shared/services/usuario-sesion';
import { ComprobanteViewerComponent } from '../../../dialog/cobros/comprobante-viewer.component';
import {
  AdjuntoSolicitud,
  AlertaComite,
  CLASE_ESTADO_SOLICITUD,
  ComiteSolicitud,
  ComportamientoPagoComite,
  NOMBRE_ESTADO_SOLICITUD,
  SolicitudPrestamo,
} from '../../../model/solicitud/solicitud-prestamo';
import { ParticipeService } from '../../../service/participe.service';
import { ErrorSolicitud, SolicitudPrestamoService, textoErrorSolicitud } from '../../../service/solicitud-prestamo.service';
import { ingresadaPor } from '../ingresada-por';
import { opcionesParticipe } from '../participe-buscador/participe-buscador.component';
import { SolicitudAdjuntosZipComponent } from '../solicitud-adjuntos-zip/solicitud-adjuntos-zip.component';

type Tema = 'claro' | 'oscuro';

/**
 * Vista del comité (solo lectura, sin botones de decisión): todo lo que el sistema sabe para decidir, en una pantalla pensada
 * para proyectar. Los datos salen de UNA llamada (`GET /slpr/comite/{id}`); la agenda del día es la bandeja EN_APROBACION, con
 * anterior y siguiente por teclado (← →). Modo presentación con la tecla P (pantalla completa, letra grande, sin agenda y con
 * la cédula enmascarada) y tema claro u oscuro con T. Los documentos se ven dentro de la pantalla y se cargan solo al pedirlos.
 * «PDF» (tecla D) imprime la solicitud para el expediente: A4, tema claro y cédula completa.
 */
@Component({
  selector: 'app-solicitud-comite',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatProgressSpinnerModule, ComprobanteViewerComponent, SolicitudAdjuntosZipComponent],
  templateUrl: './solicitud-comite.component.html',
  styleUrl: './solicitud-comite.component.scss',
})
export class SolicitudComiteComponent implements OnInit, OnDestroy {
  private servicio = inject(SolicitudPrestamoService);
  private participeService = inject(ParticipeService);
  private funcionesDatos = inject(FuncionesDatosService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private cambios = inject(ChangeDetectorRef);

  readonly estados = NOMBRE_ESTADO_SOLICITUD;
  readonly ingresadaPor = ingresadaPor;
  readonly claseEstado = CLASE_ESTADO_SOLICITUD;

  @HostBinding('class.presentacion') get claseP(): boolean {
    return this.presentacion();
  }
  @HostBinding('class.oscuro') get claseO(): boolean {
    return this.tema() === 'oscuro';
  }

  /** Solo mientras dura la impresión: cuándo se generó y quién. */
  impresion = signal<{ fecha: Date; usuario: string } | null>(null);
  private deshacerImpresion: (() => void) | null = null;

  moduloApagado = signal(false);
  error = signal('');
  cargandoAgenda = signal(true);
  cargando = signal(false);
  agenda = signal<SolicitudPrestamo[]>([]);
  datos = signal<ComiteSolicitud | null>(null);
  idActual = signal<number | null>(null);
  presentacion = signal(false);
  enmascarar = signal(false);
  tema = signal<Tema>(typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro');
  visor = signal<string | null>(null);
  tablaAbierta = signal(false);
  private nombres = signal<Map<number, string>>(new Map());

  posicion = computed(() => this.agenda().findIndex((s) => s.codigo === this.idActual()));

  // ---------------------------------------------------------------- derivados del agregado
  s = computed(() => this.datos()?.solicitud ?? null);
  semaforo = computed<'VERDE' | 'AMBAR' | 'ROJO'>(() => {
    const a = this.datos()?.alertas ?? [];
    return a.some((x) => x.nivel === 'ROJO') ? 'ROJO' : a.some((x) => x.nivel === 'AMBAR') ? 'AMBAR' : 'VERDE';
  });
  /** Cuotas vigentes + cuota nueva contra la capacidad de pago (50 % de la remuneración). */
  capacidadUsada = computed(() => {
    const c = this.datos()?.capacidadDeudor;
    if (!c || !c.capacidadPago) return null;
    return ((c.cuotasVigentes ?? 0) + (c.cuotaNueva ?? 0)) / c.capacidadPago;
  });
  cupoUsado = computed(() => {
    const c = this.datos()?.capacidadDeudor;
    if (!c || !c.saldoCuentaIndividual) return null;
    const tope = c.saldoCuentaIndividual * ((this.datos()?.participe?.porcentajeCupoCuentaIndividual ?? 1));
    return tope > 0 ? (c.saldoCapitalCupo ?? 0) / tope : null;
  });
  /** Aportes de los últimos 12 meses agrupados por mes (más reciente primero). */
  historialAportes = computed(() => {
    const filas = this.datos()?.participe?.aportesUltimos12Meses ?? [];
    const porMes = new Map<string, { tipo: string; valor: number }[]>();
    for (const f of filas) {
      const l = porMes.get(f.mes) ?? [];
      l.push({ tipo: f.tipo, valor: f.valor ?? 0 });
      porMes.set(f.mes, l);
    }
    return [...porMes.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([mes, items]) => ({ mes, items, total: items.reduce((s, x) => s + x.valor, 0) }));
  });
  /** Porcentaje de capacidad y de cupo que dice el BE (no constantes del FE). */
  pctCapacidad = computed(() => (this.datos()?.participe?.porcentajeCapacidadPago ?? 0.5) * 100);
  pctCupo = computed(() => (this.datos()?.participe?.porcentajeCupoCuentaIndividual ?? 1) * 100);
  maxAporte = computed(() => Math.max(0, ...(this.datos()?.participe?.aportes ?? []).map((a) => a.saldo ?? 0)));
  perfil = computed(() => (this.datos()?.perfilEconomico ?? []).find((p) => p.estado !== 0) ?? null);
  decisionesVigentes = computed(() => (this.datos()?.decisiones ?? []).filter((d) => d.estado !== 0));
  adjuntos = computed(() => (this.datos()?.adjuntos ?? []).filter((a) => a.estado !== 0));
  requisitos = computed(() => this.datos()?.requisitos ?? []);
  cuotas = computed(() => this.datos()?.tablaSimulada?.cuotas ?? []);
  totalSeguros = computed(() => this.cuotas().reduce((s, c) => s + (c.desgravamen ?? 0) + (c.otros ?? 0), 0));
  nuevoNeto = computed(() => {
    const o = this.datos()?.operacionQueSeCancela;
    const m = this.s()?.montoSolicitado ?? 0;
    return o?.valorSustitucion != null ? +(m - o.valorSustitucion).toFixed(2) : null;
  });

  ngOnInit(): void {
    opcionesParticipe(this.participeService).subscribe({
      next: (l) => this.nombres.set(new Map(l.map((o) => [o.idEntidad, o.nombre]))),
      error: () => undefined,
    });
    // La agenda del día: las solicitudes EN_APROBACION.
    this.servicio.bandeja([2]).subscribe({
      next: (l) => {
        // Solo las que esperan el nivel de comité (null = no lo es). Si ninguna fila trae la propiedad (BE viejo), no se filtra.
        // Abrir una solicitud por id no depende de la agenda: la vista la sigue mostrando.
        const filas = l ?? [];
        const beNuevo = filas.some((p) => 'nivelPendienteEsComite' in p);
        this.agenda.set(beNuevo ? filas.filter((p) => p.nivelPendienteEsComite === true) : filas);
        this.cargandoAgenda.set(false);
        if (!this.route.snapshot.paramMap.get('id') && this.agenda().length) this.ir(this.agenda()[0].codigo!);
      },
      error: (e) => {
        if (e instanceof ErrorSolicitud && e.moduloApagado) this.moduloApagado.set(true);
        else this.error.set(textoErrorSolicitud(e));
        this.cargandoAgenda.set(false);
      },
    });
    this.route.paramMap.subscribe((p) => {
      const id = Number(p.get('id'));
      if (id) this.cargar(id);
    });
  }

  ngOnDestroy(): void {
    this.alTerminarImpresion();
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
  }

  private cargar(id: number): void {
    this.idActual.set(id);
    this.cargando.set(true);
    this.error.set('');
    this.visor.set(null);
    this.servicio.comite(id, idUsuarioSesion()).subscribe({
      next: (d) => {
        if (this.idActual() !== id) return;
        this.datos.set(d);
        this.cargando.set(false);
      },
      error: (e) => {
        if (this.idActual() !== id) return;
        if (e instanceof ErrorSolicitud && e.moduloApagado) this.moduloApagado.set(true);
        else this.error.set(textoErrorSolicitud(e));
        this.datos.set(null);
        this.cargando.set(false);
      },
    });
  }

  ir(id: number): void {
    this.router.navigate(['/menucreditos/solicitud-comite', id], { replaceUrl: true });
  }

  mover(delta: number): void {
    const a = this.agenda();
    if (!a.length) return;
    const i = this.posicion();
    const siguiente = a[(i < 0 ? 0 : (i + delta + a.length) % a.length)];
    if (siguiente?.codigo) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      this.ir(siguiente.codigo);
    }
  }

  // ---------------------------------------------------------------- teclado, presentación, tema
  @HostListener('document:keydown', ['$event'])
  alTeclear(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName ?? '';
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowLeft') this.mover(-1);
    else if (e.key === 'ArrowRight') this.mover(1);
    else if (e.key.toLowerCase() === 'p') this.alternarPresentacion();
    else if (e.key.toLowerCase() === 't') this.alternarTema();
    else if (e.key.toLowerCase() === 'c') this.enmascarar.set(!this.enmascarar());
    else if (e.key.toLowerCase() === 'd') this.descargarPdf();
  }

  // ---------------------------------------------------------------- PDF para el expediente (impresión del navegador)
  descargarPdf(): void {
    if (this.datos() && !this.cargando()) window.print();
  }

  /**
   * También cubre Ctrl+P. El shell de la app (cabecera, menú lateral, pie, alturas fijas) se neutraliza marcando los
   * ancestros de esta vista y ocultando a sus hermanos, así no depende de cómo esté armado.
   */
  @HostListener('window:beforeprint')
  alImprimir(): void {
    const numero = this.s()?.codigo;
    if (!numero || this.deshacerImpresion) return;

    const marcados: [Element, string][] = [];
    const marcar = (el: Element, clase: string) => {
      el.classList.add(clase);
      marcados.push([el, clase]);
    };
    let actual: Element = this.host.nativeElement;
    while (actual.parentElement && actual !== document.body) {
      const padre: Element = actual.parentElement;
      for (const hermano of Array.from(padre.children)) if (hermano !== actual) marcar(hermano, 'pc-oculto');
      marcar(padre, 'pc-ancestro');
      actual = padre;
    }
    marcar(document.documentElement, 'pc-ancestro');

    // @page es global: se agrega solo mientras se imprime esta vista.
    const pagina = document.createElement('style');
    pagina.textContent = '@page { size: A4 portrait; margin: 10mm; }';
    document.head.appendChild(pagina);

    // Las clases del host van directo al DOM: los HostBinding los refresca el padre y no llegan antes de imprimir.
    // Tema claro y sin letra de presentación, sin tocar las señales.
    const raiz = this.host.nativeElement;
    const quitadas = ['oscuro', 'presentacion'].filter((c) => raiz.classList.contains(c));
    raiz.classList.remove(...quitadas);
    marcar(raiz, 'imprimiendo');

    const titulo = document.title;
    document.title = `Comite_Solicitud_${numero}`;
    this.deshacerImpresion = () => {
      for (const [el, clase] of marcados) el.classList.remove(clase);
      pagina.remove();
      raiz.classList.add(...quitadas);
      document.title = titulo;
    };
    this.impresion.set({ fecha: new Date(), usuario: leerUsuarioSesion() ?? '—' });
    this.cambios.detectChanges();
  }

  @HostListener('window:afterprint')
  alTerminarImpresion(): void {
    if (!this.deshacerImpresion) return;
    this.deshacerImpresion();
    this.deshacerImpresion = null;
    this.impresion.set(null);
  }

  @HostListener('document:fullscreenchange')
  alCambiarPantallaCompleta(): void {
    if (!document.fullscreenElement && this.presentacion()) {
      this.presentacion.set(false);
      this.enmascarar.set(false);
    }
  }

  alternarPresentacion(): void {
    const activar = !this.presentacion();
    this.presentacion.set(activar);
    this.enmascarar.set(activar);
    if (activar) document.documentElement.requestFullscreen?.().catch(() => undefined);
    else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
  }

  alternarTema(): void {
    this.tema.set(this.tema() === 'oscuro' ? 'claro' : 'oscuro');
  }

  // ---------------------------------------------------------------- presentación de datos
  nombreParticipe(id: number): string {
    return this.nombres().get(id) ?? `Entidad ${id}`;
  }

  /** La cédula completa llega del servidor; en presentación se enmascara. El PDF del expediente la lleva completa. */
  cedula(valor: string | null | undefined): string {
    if (!valor) return '—';
    return this.enmascarar() && !this.impresion() && valor.length > 5 ? valor.slice(0, 3) + '•••••' + valor.slice(-2) : valor;
  }

  fecha(f: unknown): string {
    return this.funcionesDatos.formatoFecha(f, 2) || '—';
  }

  /** Fecha que puede venir null, arreglo, ISO o texto libre (la de nacimiento es texto en la base): si no se entiende, «—». */
  fechaTolerante(f: unknown): string {
    if (f == null || f === '') return '—';
    try {
      return this.funcionesDatos.formatoFecha(f, 2) || (typeof f === 'string' ? f : '—');
    } catch {
      return typeof f === 'string' ? f : '—';
    }
  }

  claseAlerta(a: AlertaComite): string {
    return a.nivel === 'ROJO' ? 'bad' : a.nivel === 'AMBAR' ? 'warn' : 'ok';
  }

  claseOperacion(): string {
    const op = this.datos()?.operacionNombre;
    return op === 'NOVACION' ? 'novacion' : op === 'REESTRUCTURACION' ? 'reest' : 'nueva';
  }

  textoOperacion(): string {
    const op = this.datos()?.operacionNombre;
    return op === 'NOVACION' ? 'Novación' : op === 'REESTRUCTURACION' ? 'Reestructuración' : 'Nuevo';
  }

  /** Porcentaje de un tramo del comportamiento de pago sobre las cuotas de la ventana. */
  pct(valor: number, c: ComportamientoPagoComite): number {
    return c.cuotasEnVentana > 0 ? (valor / c.cuotasEnVentana) * 100 : 0;
  }

  ancho(v: number | null | undefined, max: number): number {
    return max > 0 ? Math.min(100, ((v ?? 0) / max) * 100) : 0;
  }

  colorUso(uso: number | null): string {
    return uso == null ? 'var(--tx-3)' : uso > 1 ? 'var(--bad)' : uso > 0.85 ? 'var(--warn)' : 'var(--ok)';
  }

  nombreAdjunto(a: AdjuntoSolicitud): string {
    return a.tipoAdjunto?.nombre ?? 'Documento';
  }

  alternarVisor(url: string | null): void {
    this.visor.set(this.visor() === url ? null : url);
  }

  enNivelActual(): string {
    return this.datos()?.nivelActual ?? '—';
  }
}
