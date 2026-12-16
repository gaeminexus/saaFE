/**
 * El `procesarCompleta` de factura, liquidación, nota de crédito y nota de débito solo graba —y solo
 * contesta con el id del documento o con una etapa GRABADO_*— después de que el SRI respondió RECIBIDA.
 * Si la respuesta trae cualquiera de las dos, pulsar «Emitir» otra vez toma otro secuencial y manda
 * OTRO comprobante.
 *
 * El 409 DOCUMENTO_EXISTENTE (se quiso emitir un comprobante que ya tiene id) también bloquea, con el
 * mensaje del backend tal cual.
 *
 * @param cuerpo cuerpo de la respuesta, haya sido de éxito o de error
 * @param campoId idFactura | idLiquidacion | idNotaCredito | idNotaDebito
 * @returns el aviso para la persona que emite, o null si nada indica que el SRI lo haya recibido
 */
export function avisoComprobanteEnviado(cuerpo: unknown, campoId: string): string | null {
  if (!cuerpo || typeof cuerpo !== 'object') return null;
  const r = cuerpo as Record<string, unknown>;
  const etapa = typeof r['etapa'] === 'string' ? (r['etapa'] as string) : '';
  const mensaje = typeof r['mensaje'] === 'string' ? (r['mensaje'] as string) : '';
  if (etapa === 'DOCUMENTO_EXISTENTE') return mensaje || 'DOCUMENTO_YA_EXISTE';
  if (!(Number(r[campoId]) > 0) && !etapa.startsWith('GRABADO_')) return null;
  const detalle = mensaje ? ` Respuesta: ${mensaje}` : '';
  return 'El SRI ya recibió este comprobante. No lo vuelva a emitir: saldría otro con un número nuevo. '
    + 'Revise primero en qué estado quedó.' + detalle;
}
