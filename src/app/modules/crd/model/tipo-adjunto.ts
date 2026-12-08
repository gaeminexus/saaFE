export interface TipoAdjunto {
    codigo: number;     // TPDJCDGO - Código
    nombre: string;     // TPDJNMBR - Nombre
    estado: number;   // TPDJIDST - ID Estado
    /** Código alterno (lo pone el script de crédito; solo lectura en la pantalla). */
    codigoAlterno?: string | null;
    /** 1 = documento obligatorio en esa operación. */
    obligatorioNuevo?: number | null;
    obligatorioNovacion?: number | null;
    obligatorioReestructuracion?: number | null;
    /** A = partícipe activo, J = jubilado, T = todos. */
    aplicacion?: 'A' | 'J' | 'T' | null;
    /** 1 = si se carga, la solicitud va a comité sin importar el monto (TPDJVACM). */
    vaAComite?: number | null;
}
