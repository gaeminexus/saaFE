/** `GET/POST /rest/prst/{id}/pagareFirmado` (docs/logica-negocio/crd/API-PAGARE-FIRMADO.md). Las fechas llegan como arreglo de Jackson. */
export interface PagareFirmado {
  registrado: boolean;
  fechaFirma: unknown;
  usuario: string | null;
  fechaRegistro: unknown;
  /** Último adjunto vigente del tipo PAGARE_FIRMADO, aunque la firma aún no esté registrada. */
  idAdjunto: number | null;
  nombreArchivo: string | null;
}
