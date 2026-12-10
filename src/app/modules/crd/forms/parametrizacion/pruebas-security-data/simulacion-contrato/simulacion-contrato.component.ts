import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';

import { MaterialFormModule } from '../../../../../../shared/modules/material-form.module';
import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../../../../../../shared/basics/confirm-dialog/confirm-dialog.component';
import {
  AportesSimulacion,
  AvisoSimulacion,
  DatosSimulacion,
  PosicionFirma,
  PruebasSecurityDataService,
  ResultadoEjecucion,
  VistaPreviaSimulacion,
} from '../../../../service/pruebas-security-data.service';

type Accion = 'vista' | 'validar' | 'completar' | 'crear' | 'avisos' | 'detalle' | 'firmado' | 'certificado';

/** Lo que se digita en pantalla; los opcionales vacíos ('') no viajan al BE. */
interface FormularioSimulacion extends Omit<DatosSimulacion, 'aportes' | 'rolPetro' | 'fechaFirma' | 'remuneracionUnificada'> {
  remuneracionUnificada: number | '';
  porcentajeJubilacion: number | '';
  porcentajeCesantia: number | '';
  montoJubilacion: number | '';
  montoCesantia: number | '';
  rolPetro: number | '';
  fechaFirma: string;
}

type CampoNumerico = 'remuneracionUnificada' | 'porcentajeJubilacion' | 'porcentajeCesantia' | 'montoJubilacion' | 'montoCesantia' | 'rolPetro';

/** Valores por defecto del trabajador de prueba (se editan en pantalla; nada se guarda). */
function datosIniciales(): FormularioSimulacion {
  return {
    cedula: '',
    nombres: '',
    sexo: 'M',
    estadoCivil: 'SOLTERO',
    fechaNacimiento: '1990-01-01',
    correo: '',
    celular: '',
    direccion: 'QUITO',
    cargo: 'ASISTENTE',
    lugarTrabajo: 'ASOPREP-FCPC',
    fechaIngreso: '2020-01-01',
    remuneracionUnificada: 1000,
    porcentajeJubilacion: 5,
    porcentajeCesantia: 2,
    montoJubilacion: '',
    montoCesantia: '',
    filial: 'PETROCOMERCIAL',
    rolPetro: '',
    fechaFirma: '',
  };
}

/**
 * «Simulación de contrato» de la consola de Security Data: ciclo completo con un trabajador de ASOPREP (que no es
 * partícipe) firmando de verdad el contrato de adhesión en el formato real, sin grabar nada en el SAA.
 * Flujo: datos del trabajador → vista previa (PDF con marca de agua + posiciones) → validar firmante → completar
 * datos (si hace falta) → crear tarea (`datos.simulacion` + posiciones + signatoryIds) → avisos del webhook.
 * El código dactilar no se guarda: se limpia apenas se valida al firmante. Los pasos numerados de abajo no cambian.
 */
@Component({
  selector: 'app-simulacion-contrato',
  standalone: true,
  imports: [MaterialFormModule, FormsModule],
  templateUrl: './simulacion-contrato.component.html',
  styleUrl: './simulacion-contrato.component.scss',
})
export class SimulacionContratoComponent {
  private servicio = inject(PruebasSecurityDataService);
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);

  /** referenceCode del representante que ya tenga el paso 5 de la consola (se puede cambiar aquí). */
  representanteInicial = input<string>('');

  readonly sexos = [{ valor: 'M', texto: 'Masculino' }, { valor: 'F', texto: 'Femenino' }];
  readonly estadosCiviles = ['SOLTERO', 'CASADO', 'DIVORCIADO', 'VIUDO', 'UNION LIBRE'];

  datos = signal<FormularioSimulacion>(datosIniciales());
  /** Sensible: solo vive en memoria hasta validar al firmante. */
  dactilar = signal('');
  camposCompletar = signal('');
  adjuntosCompletar = signal<File[]>([]);
  signatoryId = signal('');
  representante = signal('');
  processId = signal('');

  vista = signal<VistaPreviaSimulacion | null>(null);
  /** La vista previa deja de valer si se cambian los datos: las posiciones dependen del PDF generado. */
  vistaVigente = signal(false);
  resultados = signal<Partial<Record<Accion, ResultadoEjecucion>>>({});
  avisos = signal<AvisoSimulacion[] | null>(null);
  errorAvisos = signal<string | null>(null);
  ocupado = signal<Accion | null>(null);
  /** pdfId elegido para el paso 7 (descargar firmado). */
  pdfIdElegido = signal('');

  ngOnInit(): void {
    this.representante.set(this.representanteInicial() ?? '');
  }

  // ══════════════════════ Formulario ══════════════════════

  poner<K extends keyof FormularioSimulacion>(campo: K, valor: FormularioSimulacion[K]): void {
    const v = typeof valor === 'string' && campo !== 'correo' ? (valor.toUpperCase() as FormularioSimulacion[K]) : valor;
    this.datos.update((d) => ({ ...d, [campo]: v }));
    this.vistaVigente.set(false);
  }

  /** Vacío se conserva como '' (opcional que no se manda); lo demás, número. */
  ponerNumero(campo: CampoNumerico, valor: unknown): void {
    const vacio = valor === '' || valor === null || valor === undefined;
    this.poner(campo, vacio || Number.isNaN(Number(valor)) ? '' : Number(valor));
  }

  ponerDactilar(v: string): void {
    this.dactilar.set((v ?? '').toUpperCase());
  }

  elegirAdjuntos(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    this.adjuntosCompletar.set(Array.from(input.files ?? []));
  }

  /** Lo mínimo para generar el contrato y notificar al trabajador. */
  private faltanDatos(): string | null {
    const d = this.datos();
    if (!/^\d{10}$/.test(d.cedula.trim())) return 'La cédula debe tener 10 dígitos.';
    if (!d.nombres.trim()) return 'Faltan los nombres.';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.correo.trim())) return 'El correo no es válido.';
    if (!/^09\d{8}$/.test(d.celular.trim())) return 'El celular debe tener el formato 09XXXXXXXX.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fechaNacimiento)) return 'Falta la fecha de nacimiento.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fechaIngreso)) return 'Falta la fecha de ingreso.';
    if (!(Number(d.remuneracionUnificada) > 0)) return 'La remuneración unificada debe ser mayor que cero.';
    if (!d.filial.trim()) return 'Falta la filial.';
    if (d.fechaFirma && !/^\d{4}-\d{2}-\d{2}$/.test(d.fechaFirma)) return 'La fecha de firma no es válida.';
    for (const [k, t] of [['porcentajeJubilacion', '% de jubilación'], ['porcentajeCesantia', '% de cesantía'], ['montoJubilacion', 'monto de jubilación'], ['montoCesantia', 'monto de cesantía']] as const) {
      if (d[k] !== '' && Number(d[k]) < 0) return `El ${t} no puede ser negativo.`;
    }
    return null;
  }

  /** Solo las propiedades del contrato §5bis, recortadas; los opcionales vacíos no se mandan. */
  private datosParaBackend(): DatosSimulacion {
    const d = this.datos();
    const aportes: AportesSimulacion = {};
    if (d.porcentajeJubilacion !== '') aportes.porcentajeJubilacion = Number(d.porcentajeJubilacion);
    if (d.porcentajeCesantia !== '') aportes.porcentajeCesantia = Number(d.porcentajeCesantia);
    if (d.montoJubilacion !== '') aportes.montoJubilacion = Number(d.montoJubilacion);
    if (d.montoCesantia !== '') aportes.montoCesantia = Number(d.montoCesantia);
    const salida: DatosSimulacion = {
      cedula: d.cedula.trim(),
      nombres: d.nombres.trim(),
      sexo: d.sexo,
      estadoCivil: d.estadoCivil,
      fechaNacimiento: d.fechaNacimiento,
      correo: d.correo.trim(),
      celular: d.celular.trim(),
      direccion: d.direccion.trim(),
      cargo: d.cargo.trim(),
      lugarTrabajo: d.lugarTrabajo.trim(),
      fechaIngreso: d.fechaIngreso,
      remuneracionUnificada: Number(d.remuneracionUnificada),
      filial: d.filial.trim(),
    };
    if (Object.keys(aportes).length) salida.aportes = aportes;
    if (d.rolPetro !== '') salida.rolPetro = Number(d.rolPetro);
    if (d.fechaFirma) salida.fechaFirma = d.fechaFirma;
    return salida;
  }

  private avisar(texto: string, ms = 5000): void {
    this.snackBar.open(texto, 'Cerrar', { duration: ms });
  }

  // ══════════════════════ 1. Vista previa ══════════════════════

  vistaPrevia(): void {
    const falta = this.faltanDatos();
    if (falta) return this.avisar(falta);
    this.ocupado.set('vista');
    this.servicio.vistaPreviaSimulacion(this.datosParaBackend()).subscribe((r) => {
      this.ocupado.set(null);
      if ('error' in r) {
        this.vista.set(null);
        this.vistaVigente.set(false);
        return this.avisar(r.error, 8000);
      }
      this.vista.set(r);
      this.vistaVigente.set(true);
      this.abrirPdf(r.pdfBase64);
    });
  }

  abrirVista(): void {
    const v = this.vista();
    if (v?.pdfBase64) this.abrirPdf(v.pdfBase64);
  }

  descargarVista(): void {
    const v = this.vista();
    if (v?.pdfBase64) this.descargar(v.pdfBase64, v.pdfNombre || `simulacion-contrato-${this.datos().cedula}.pdf`);
  }

  textoPosicion(x: PosicionFirma): string {
    return `pág. ${x.numPage}, x ${x.x}, y ${x.y}, ${x.width} × ${x.height}`;
  }

  // ══════════════════════ 2. Validar firmante ══════════════════════

  validarFirmante(): void {
    const d = this.datos();
    if (!/^\d{10}$/.test(d.cedula.trim())) return this.avisar('La cédula debe tener 10 dígitos.');
    if (!/^[A-Z0-9]{6}$/.test(this.dactilar())) return this.avisar('El código dactilar tiene 6 caracteres (reverso de la cédula).');
    // Mismo cuerpo que el paso 2 de la consola.
    const cuerpo = {
      tpSignature: 'SC_TP_F_AVANZADA_PN',
      tpIdentification: 'TIPO_IDENTIFICACION_CEDULA',
      dni: d.cedula.trim(),
      fingerprintCode: this.dactilar(),
      email: d.correo.trim(),
      countryCode: '+593',
      numPhone: d.celular.trim(),
      reuseSignature: false,
    };
    this.correr('validar', 'validar-firmante', cuerpo, [], false, (res) => {
      const id = this.buscar(res.datos?.respuesta, 'signatoryId');
      if (id) this.signatoryId.set(id);
    });
    // El dactilar no se conserva ni un ciclo más.
    this.dactilar.set('');
  }

  // ══════════════════════ 3. Completar datos ══════════════════════

  completarDatos(): void {
    if (!this.signatoryId().trim()) return this.avisar('Falta el signatoryId (valide primero al firmante).');
    const mapa: Record<string, string> = {};
    for (const linea of this.camposCompletar().split('\n')) {
      const i = linea.indexOf('=');
      if (i > 0) mapa[linea.slice(0, i).trim()] = linea.slice(i + 1).trim();
    }
    // Mismo cuerpo que el paso 3 de la consola (multipart).
    const cuerpo: Record<string, unknown> = { signatoryId: this.signatoryId().trim() };
    if (Object.keys(mapa).length) cuerpo['campos'] = mapa;
    this.correr('completar', 'completar-datos', cuerpo, this.adjuntosCompletar(), true);
  }

  // ══════════════════════ 4. Crear tarea ══════════════════════

  crearTarea(): void {
    const falta = this.faltanDatos();
    if (falta) return this.avisar(falta);
    const vista = this.vista();
    if (!vista || !this.vistaVigente()) return this.avisar('Genere la vista previa con los datos actuales: de ahí salen las posiciones de firma.');
    if (!this.signatoryId().trim()) return this.avisar('Falta el signatoryId del trabajador (paso «Validar firmante»).');
    if (!this.representante().trim()) return this.avisar('Falta el referenceCode del representante (pasos 4, 10 o 12 de la consola).');

    const d = this.datosParaBackend();
    const datosDialogo: ConfirmDialogData = {
      title: 'Simulación: crear tarea',
      message: `Crear tarea envía correo y WhatsApp REALES a ${d.correo} / ${d.celular}. ¿Continuar?`,
      confirmText: 'Crear tarea',
      cancelText: 'Cancelar',
      type: 'warning',
    };
    this.dialog
      .open(ConfirmDialogComponent, { data: datosDialogo, width: '520px', autoFocus: false })
      .afterClosed()
      .subscribe((ok) => {
        if (!ok) return;
        const aMi = (x: PosicionFirma) => ({ pagina: x.numPage, x: x.x, y: x.y, ancho: x.width, alto: x.height });
        // Mismo cuerpo que el paso 5 + `simulacion`; las posiciones son las de la vista previa.
        // NUNCA archivo ni idContrato junto a `simulacion` (el BE responde 400): por eso archivos = [] y no hay idContrato.
        const cuerpo: Record<string, unknown> = {
          simulacion: d,
          socioSignatoryId: this.signatoryId().trim(),
          socioTipo: 'TP_SIGNER_NORMAL',
          socioPosiciones: vista.posiciones.participe.map(aMi),
          representanteSignatoryId: this.representante().trim(),
          representanteTipo: 'TP_SIGNER_EMBEDDED',
          representantePosiciones: vista.posiciones.representante.map(aMi),
          diasVigencia: 7,
          horasRenotificacion: 24,
          typeNotification: 'TIPO_ORDEN_CADENA_SECU_CONTRATO',
          methodNotification: 'ENVIO_OTPN_CORREO_WSS',
          nickname: 'Contrato de adhesión ASOPREP-FCPC (PRUEBA)',
          showPdf: true,
        };
        this.correr('crear', 'crear-tarea', cuerpo, [], true, (res) => {
          // El resumen trae {exito, processId}; de respaldo, se busca en la respuesta del proveedor.
          const delResumen = (res.datos?.resumen as { processId?: unknown } | undefined)?.processId;
          const id = typeof delResumen === 'string' && delResumen ? delResumen : this.buscar(res.datos?.respuesta, 'processId');
          if (id) this.processId.set(id);
        });
      });
  }

  // ══════════════════════ 5. Avisos ══════════════════════

  actualizarAvisos(): void {
    this.ocupado.set('avisos');
    this.servicio.avisosSimulacion().subscribe((r) => {
      this.ocupado.set(null);
      if ('error' in r) {
        this.errorAvisos.set(r.error);
        return;
      }
      this.errorAvisos.set(null);
      this.avisos.set(r);
      const propio = r.find((a) => a.processId && a.processId === this.processId());
      const pdf = propio?.pdfIds?.find((x) => !!x);
      if (pdf && !this.pdfIdElegido()) this.pdfIdElegido.set(pdf);
    });
  }

  usarAviso(a: AvisoSimulacion, pdfId?: string): void {
    if (a.processId) this.processId.set(a.processId);
    if (pdfId) this.pdfIdElegido.set(pdfId);
  }

  detalleTarea(): void {
    if (!this.processId().trim()) return this.avisar('Falta el processId.');
    this.correr('detalle', 'detalle-tarea', { processId: this.processId().trim() }, [], false, (res) => {
      const pdf = this.buscar(res.datos?.respuesta, 'pdfId');
      if (pdf) this.pdfIdElegido.set(pdf);
    });
  }

  descargarFirmado(): void {
    if (!this.pdfIdElegido().trim()) return this.avisar('Falta el pdfId (llega con el webhook o en el detalle de la tarea completada).');
    this.correr('firmado', 'descargar-firmado', { pdfId: this.pdfIdElegido().trim() }, [], false, (res) => {
      if (res.datos?.pdfBase64) this.descargar(res.datos.pdfBase64, res.datos.pdfNombre || 'simulacion-contrato-firmado.pdf');
    });
  }

  certificado(): void {
    if (!this.processId().trim()) return this.avisar('Falta el processId.');
    this.correr('certificado', 'certificado-trazabilidad', { processId: this.processId().trim() }, [], false, (res) => {
      if (res.datos?.pdfBase64) this.descargar(res.datos.pdfBase64, res.datos.pdfNombre || 'simulacion-certificado.pdf');
    });
  }

  // ══════════════════════ Comunes ══════════════════════

  private correr(
    accion: Accion,
    ruta: string,
    cuerpo: Record<string, unknown>,
    archivos: File[],
    multipart: boolean,
    alTerminar?: (res: ResultadoEjecucion) => void
  ): void {
    this.ocupado.set(accion);
    this.servicio.ejecutar(ruta, cuerpo, archivos, multipart).subscribe((res) => {
      this.ocupado.set(null);
      this.resultados.update((r) => ({ ...r, [accion]: res }));
      if (res.datos) alTerminar?.(res);
    });
  }

  resultado(accion: Accion): ResultadoEjecucion | undefined {
    return this.resultados()[accion];
  }

  claseHttp(estado: number): string {
    if (estado >= 200 && estado < 300) return 'ok';
    if (estado >= 400 && estado < 500) return 'aviso';
    return 'error';
  }

  json(valor: unknown): string {
    if (valor === undefined || valor === null) return '—';
    try {
      return JSON.stringify(valor, null, 2);
    } catch {
      return String(valor);
    }
  }

  private bytes(base64: string): Blob {
    const binario = atob(base64);
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
    return new Blob([bytes], { type: 'application/pdf' });
  }

  private abrirPdf(base64: string): void {
    const url = URL.createObjectURL(this.bytes(base64));
    const ventana = window.open(url, '_blank');
    if (!ventana) this.avisar('El navegador bloqueó la ventana: use «Descargar».');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  private descargar(base64: string, nombre: string): void {
    const url = URL.createObjectURL(this.bytes(base64));
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombre;
    enlace.click();
    URL.revokeObjectURL(url);
  }

  /** Primer valor de texto (o número) bajo la clave pedida, en cualquier nivel de la respuesta. */
  private buscar(nodo: unknown, clave: string): string | null {
    if (nodo === null || typeof nodo !== 'object') return null;
    if (Array.isArray(nodo)) {
      for (const e of nodo) {
        const r = this.buscar(e, clave);
        if (r) return r;
      }
      return null;
    }
    const obj = nodo as Record<string, unknown>;
    const directo = obj[clave];
    if ((typeof directo === 'string' && directo) || typeof directo === 'number') return String(directo);
    for (const k of Object.keys(obj)) {
      const r = this.buscar(obj[k], clave);
      if (r) return r;
    }
    return null;
  }
}
