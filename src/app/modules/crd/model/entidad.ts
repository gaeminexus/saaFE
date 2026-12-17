import { Filial } from "./filial";
import { TipoHidrocarburifica } from "./tipo-hidrocarburifica";
import { TipoIdentificacion } from "./tipo-identificacion";
import { TipoVivienda } from "./tipo-vivienda";
import { EstadoCivil } from "./estado-civil";

// Nota: Los campos con tipos personalizados son opcionales y pueden ser null/undefined
// en respuestas del backend si no están incluidos en las consultas

// Interfaz para la tabla Entidad (ENTD)
export interface Entidad {
    codigo: number;              // ENTDCDGO - Código
    filial: Filial;       // FLLLCDGO - FK Código Filial (opcional)
    tipoHidrocarburifica: TipoHidrocarburifica;    // TPHDCDGO - FK Código Tipo Hidrocarburífica (opcional)
    tipoIdentificacion: TipoIdentificacion;    // TPDNCDGO - FK Código Tipo Identificación (opcional)
    numeroIdentificacion: string; // ENTDNMID - Número de identificación (opcional)
    razonSocial: string;        // ENTDRZNS - Razón social (opcional)
    cargasFamiliares: number; // ENTDNMCF - Número de cargas familiares (opcional)
    nombreComercial: string;    // ENTDNMCM - Nombre comercial (opcional)
    fechaNacimiento: Date;      // ENTDFCNC - Fecha Nacimiento (opcional)
    /** ENTDCDDC - Código dactilar del reverso de la cédula (opcional, 6 alfanuméricos en mayúsculas). */
    codigoDactilar?: string | null;
    /** 0/1: el archivo Petro cobra sus préstamos aunque no esté activo. Solo se manda con estado 2/3/4/6/7. */
    cobrarPrestamosPetro?: number | null;
    fechaJubilacion?: Date | null; // ENTDFCJB - Fecha de jubilación (opcional; la actualiza el proceso de jubilar)
    tipoVivienda: TipoVivienda; // TPVVCDGO - FK Código Tipo Vivienda (opcional)
    sectorPublico: number;      // ENTDSCPB - Sector público (opcional)
    correoPersonal: string;     // ENTDCRPR - Correo Personal (opcional)
    correoInstitucional: string; // ENTDCRIN - Correo Institucional (opcional)
    telefono: string;           // ENTDTLFN - Teléfono (opcional)
    tieneCorreoPersonal: number; // ENTDCPVR - Tiene Correo Personal (opcional)
    tieneCorreoTrabajo: number;  // ENTDCIVR - Tiene Correo Trabajo (opcional)
    tieneTelefono: number;       // ENTDTLVR - Tiene Teléfono (opcional)
    migrado: number;            // ENTDMGRD - Migrado (opcional)
    movil: string;              // ENTDMVLI - Móvil (opcional)
    idCiudad: string;           // ENTDIDCD - ID ciudad (opcional)
    porcentajeSimilitud: number; // ENTDPRSM - Porcentaje Similitud (opcional)
    busqueda: string;           // ENTDBSQD - Búsqueda (opcional)
    ipIngreso: string;          // ENTDIPIN - IP ingreso (opcional)
    usuarioIngreso: string;     // ENTDUSIN - Usuario ingreso (opcional)
    fechaIngreso: Date;         // ENTDFCIN - Fecha Ingreso (opcional)
    ipModificacion: string;     // ENTDIPMD - IP modificación (opcional)
    usuarioModificacion: string;// ENTDUSMD - Usuario modificación (opcional)
    fechaModificacion?: Date;   // Fecha última modificación (si la envía el backend)
    /**
     * Pedido 9 (plan de devengo, §3.4): la columna de fecha de modificación existe en ENTD pero
     * hasta ahora ninguna línea de código la escribía ni la mapeaba. El backend la sella en cada
     * guardado de la ficha del partícipe y la expone con estos dos nombres, distintos de
     * `usuarioModificacion`/`fechaModificacion` de arriba. `null` = nadie ha modificado al
     * partícipe desde el cambio; no cae a la fecha de creación.
     */
    ultimaActualizacion?: string | number[] | null;
    usuarioUltimaActualizacion?: string | null;
    idEstado: number;            // ENTDIDST - ID Estado
    urlFotoLogo: string;        // ENTDURFL - URL Foto Logo (opcional)
    rolPetroComercial: number; // ENTDRLPC - Rol Petro Comercial
    estadoCivil: EstadoCivil | null; // ESCVCDGO - FK Estado Civil
    /** ENTDSEXO - Sexo del partícipe: 'M' o 'F' (opcional; Anexo I del contrato de adhesión). */
    sexo?: 'M' | 'F' | null;
    /** ENTDNCNL - Nacionalidad (texto, hasta 100). La imprime el formulario de licitud de fondos. */
    nacionalidad?: string | null;
    /** ENTDPEPX - Persona Expuesta Políticamente: 1 = Sí, 0 = No, null = sin marcar (se trata como No). Solo la casilla. */
    pep?: number | null;
}
