import { Entidad } from "./entidad";
import { TipoParticipe } from "./tipo-participe";
import { TipoAporte } from "./tipo-aporte";

export interface Participe {
    codigo: number;                 // PRTCCDGO - Código
    entidad: Entidad;          // ENTDCDGO - FK Código Entidad
    tipoParticipante: TipoParticipe;    // TPPCCDGO - FK Código Tipo Partícipe
    remuneracionUnificada: number;  // PRTCRMUN - Remuneración unificada
    fechaIngresoTrabajo: Date;      // PRTCFCIT - Fecha ingreso trabajo
    lugarTrabajo: string;           // PRTCLGRT - Lugar de trabajo
    unidadAdministrativa: string;   // PRTCUNAD - Unidad Administrativa
    cargoActual: string;            // PRTCCRGA - Cargo actual
    nivelEstudios: string;          // PRTCNVES - Nivel de estudios
    /** PRTCMDLB - Modalidad laboral: 1 Nombramiento, 2 Contrato (opcional; Anexo I). */
    modalidadLaboral?: number | null;
    /** PRTCTTPR - Título profesional, hasta 300 (opcional; Anexo I). */
    tituloProfesional?: string | null;
    ingresoAdicionalMensual: number; // PRTCIAMM - Ingreso adicional monto mensual
    /** PRTCTTEG - Total de egresos mensuales (opcional, ≥ 0; vacío = 0). Resta de los ingresos en la capacidad de pago. */
    totalEgresos?: number | null;
    ingresoAdicionalActividad: string; // PRTCIAAC - Ingreso adicional actividad
    tipoCalificacion: number;   // TPCLCDGO - FK Código Tipo Calificación
    fechaIngresoFondo: Date;          // PRTCFCIF - Fecha ingreso al fondo
    estadoActual: number;             // PRTCESAC - Estado actual
    fechaFallecimiento: Date;         // PRTCFCHF - Fecha fallecimiento
    causaFallecimiento: string;       // PRTCCSFL - Causa de fallecimiento
    motivoSalida: string;             // PRTCMTSL - Motivo de salida
    fechaSalida: Date;                // PRTCFCSL - Fecha de salida
    estadoCesante: number;            // PRTCESCS - Estado cesante
    fechaIngreso: Date;               // PRTCFCIN - Fecha de ingreso
    idEstado: number;                 // PRTCIDST - ID Estado
    tipoAporte: TipoAporte | null;    // TPAPCDGO - FK Tipo Aporte
}


/** Valores de `Participe.modalidadLaboral`. */
export const MODALIDADES_LABORALES = [
    { id: 1, nombre: 'Nombramiento' },
    { id: 2, nombre: 'Contrato' },
];
