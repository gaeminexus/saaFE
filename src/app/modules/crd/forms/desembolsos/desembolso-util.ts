/** Utilidades de las pantallas de desembolso. */

/** Hoy como `yyyy-MM-dd` con componentes locales (nunca `toISOString`, que en Ecuador salta de día desde las 19:00). */
export function hoyIso(): string {
  const d = new Date();
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

/** Abre el PDF en una pestaña nueva. */
export function abrirPdf(blob: Blob): void {
  const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Texto sin tildes ni mayúsculas, para buscar. */
export function norm(v: unknown): string {
  return String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export const ESTILOS_DESEMBOLSO = `
  .pg { max-width: 1400px; margin: 0 auto; padding: 16px; display: grid; gap: 14px; }
  .titulo { display: flex; align-items: center; gap: 10px; }
  .titulo h2 { margin: 0; display: flex; align-items: center; gap: 8px; font-size: 1.3rem; }
  .espacio { flex: 1; }
  .filtros { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
  .centro { display: flex; justify-content: center; padding: 2rem; }
  .error { display: flex; gap: 8px; align-items: center; color: #b71c1c; background: #fee2e2; padding: 8px 12px; border-radius: 8px; margin: 6px 0; }
  .vacio { display: grid; place-items: center; color: #64748b; padding: 2rem; }
  .nota { color: #64748b; font-size: 0.85rem; }
  .tabla { width: 100%; border-collapse: collapse; }
  .tabla th { text-align: left; font-size: 0.75rem; text-transform: uppercase; color: #64748b; padding: 6px 8px; border-bottom: 2px solid #e2e8f0; }
  .tabla td { padding: 6px 8px; border-bottom: 1px solid #eef2f6; vertical-align: middle; }
  .tabla .num { text-align: right; font-variant-numeric: tabular-nums; }
  .tabla tr.fila:hover { background: #f8fafc; }
  .tabla tr.tachada td { text-decoration: line-through; color: #94a3b8; }
  .tabla tr.tachada td.sin-tachar { text-decoration: none; }
  .chip { display: inline-flex; padding: 1px 9px; border-radius: 999px; font-size: 0.75rem; font-weight: 600; }
  .chip.prep { background: #dbeafe; color: #1d4ed8; } .chip.aut { background: #fef3c7; color: #b45309; }
  .chip.ok { background: #dcfce7; color: #166534; } .chip.anul { background: #fee2e2; color: #b91c1c; }
  .chip.nivel { background: #ede9fe; color: #6d28d9; }
  .datos { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; margin: 10px 0; }
  .datos > div { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 6px 10px; }
  .datos small { display: block; color: #64748b; font-size: 0.7rem; text-transform: uppercase; }
  h4 { margin: 14px 0 6px; }
  .acciones { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin-top: 14px; }
`;

/** LocalDate/LocalDateTime de Jackson (`[y,m,d,…]`) o texto → `yyyy-MM-dd`, sin pasar por Date (no hay corrimiento de zona). */
export function aIsoFecha(v: unknown): string {
  if (Array.isArray(v) && v.length >= 3) return `${v[0]}-${String(v[1]).padStart(2, '0')}-${String(v[2]).padStart(2, '0')}`;
  return typeof v === 'string' ? v.slice(0, 10) : '';
}

export const TEXTO_SIN_BUSCAR = 'Indique los filtros y pulse Buscar';
