/**
 * Respuesta de `GET /prst/pendienteALaFecha/{idPrestamo}?fecha=yyyy-MM-dd`: lo que se debe por un
 * préstamo con la mora recalculada a `fecha` (la fecha de pago del cobro), no la guardada en DTPR.
 */
export interface PendienteCuotaALaFecha {
  idDetalle: number;
  numeroCuota: number | null;
  /** `yyyy-MM-dd`. `null` en datos viejos. */
  fechaVencimiento: string | null;
  estado: number | null;
  capital: number;
  interes: number;
  interesVencido: number;
  mora: number;
  desgravamen: number;
  seguroIncendio: number;
  /** Lo pendiente de la cuota. Se usa tal cual: en cuotas migradas puede no coincidir con la suma de los componentes. */
  total: number;
}

export interface PendienteALaFecha {
  /** `PRSTCDGO`, no el número ASOPREP. */
  idPrestamo: number;
  idAsoprep: number | null;
  idEstadoPrestamo: number | null;
  fecha: string;
  /** Todas las no pagadas, no canceladas y no anuladas, futuras incluidas. Puede venir vacío. */
  cuotas: PendienteCuotaALaFecha[];
  /** «En mora». */
  vencidoAntesDelMes: number;
  /** «Valor para ponerse al día». */
  alDiaHastaFinDeMes: number;
  totalPendiente: number;
}
