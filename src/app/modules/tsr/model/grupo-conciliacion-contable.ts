import { ConciliacionContable } from "./conciliacion-contable";

export interface GrupoConciliacionContable {
    codigo: number;                       // GRCCCDGO
    conciliacionContable: ConciliacionContable; // CNCTCDGO
    valorExtracto: number;                // GRCCVLEX
    valorAsiento: number;                 // GRCCVLAS
    diferencia: number;                   // GRCCDIFF
    fechaMinima: string;                  // GRCCFCMN
    fechaMaxima: string;                  // GRCCFCMX
    toleranciaDiasAplicada: number;       // GRCCTOLD
    usuarioConcilia: string;              // GRCCUSCN
    fechaConciliacion: string;            // GRCCFCCN
    observaciones: string;                // GRCCOBSR
    estado: number;                       // GRCCESTD - 1 activo, 0 deshecho
    /** GRCCTPGR: 1 = normal (extracto + contabilidad), 2 = ajuste (solo contabilidad). Viejo BE: no viene = normal. */
    tipoGrupo?: number | null;
    /** GRCCMTAJ: solo en los de ajuste. */
    motivoAjuste?: string | null;
    /** GRCCRFAJ: solo en los de ajuste. */
    referenciaAjuste?: string | null;
}

/** Valor de `tipoGrupo` de un grupo de ajuste (líneas de contabilidad sin fila de extracto). */
export const TIPO_GRUPO_AJUSTE = 2;

/** Un grupo de ajuste tiene diferencia ≠ 0 por diseño: no es un error. */
export function esGrupoAjuste(g: { tipoGrupo?: number | null } | null | undefined): boolean {
    return Number(g?.tipoGrupo) === TIPO_GRUPO_AJUSTE;
}

