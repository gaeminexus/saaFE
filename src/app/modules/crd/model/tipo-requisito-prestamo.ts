export interface TipoRequisitoPrestamo {
    codigo: number;      // TPRQCDGO - Código
    nombre: string;      // TPRQNMBR - Nombre
    valor: number;      // TPRQVLRR - Valor
    estado: number;      // TPRQESTD - Estado
    /** Código alterno (lo pone el script de crédito; solo lectura en la pantalla). */
    codigoAlterno?: string | null;
}
