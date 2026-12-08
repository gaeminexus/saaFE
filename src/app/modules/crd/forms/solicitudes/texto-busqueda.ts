/** Minúsculas, sin tildes y sin espacios en los extremos: para filtrar en el cliente («Perez» encuentra «Pérez»). */
export function normalizar(s: unknown): string {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}
