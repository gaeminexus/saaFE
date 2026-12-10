import { MatSnackBar } from '@angular/material/snack-bar';

import { FirmaContratoService } from '../../service/firma-contrato.service';

/**
 * Imprime el contrato de adhesión (PDF) sin pasar por la firma. Lo comparten la tarjeta de firma del contrato y la
 * consulta de contratos.
 *
 * La pestaña se abre en el mismo clic (llamar esta función directamente desde el manejador del botón): si se abriera
 * al llegar la respuesta, el navegador la bloquearía. Si igual la bloquea, el PDF se descarga como
 * `contrato-adhesion-{id}.pdf`. El error del BE llega como texto y se muestra tal cual en un snackbar.
 *
 * @param alCambiar avisa `true` al empezar y `false` al terminar, para deshabilitar el botón mientras tanto.
 */
export function imprimirContratoPdf(
  servicio: FirmaContratoService,
  snackBar: MatSnackBar,
  idContrato: number,
  alCambiar?: (ocupado: boolean) => void
): void {
  const ventana = window.open('', '_blank');
  alCambiar?.(true);
  servicio.contratoPdf(idContrato).subscribe({
    next: (blob) => {
      alCambiar?.(false);
      const url = URL.createObjectURL(blob);
      if (ventana) {
        ventana.location.href = url;
      } else {
        const enlace = document.createElement('a');
        enlace.href = url;
        enlace.download = `contrato-adhesion-${idContrato}.pdf`;
        enlace.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    },
    error: (msg) => {
      alCambiar?.(false);
      ventana?.close();
      snackBar.open(typeof msg === 'string' && msg ? msg : 'No se pudo generar el PDF del contrato', 'Cerrar', {
        duration: 8000,
      });
    },
  });
}
