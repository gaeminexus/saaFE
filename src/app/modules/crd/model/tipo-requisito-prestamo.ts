export interface TipoRequisitoPrestamo {
    codigo: number;      // TPRQCDGO - Código
    nombre: string;      // TPRQNMBR - Nombre
    valor: number;      // TPRQVLRR - Valor
    estado: number;      // TPRQESTD - Estado
    /** Código alterno (lo pone el script de crédito; solo lectura en la pantalla). */
    codigoAlterno?: string | null;
    /** 1 = si el requisito se cumple, la solicitud va a comité sin importar el monto (TPRQVACM). */
    vaAComite?: number | null;
}
