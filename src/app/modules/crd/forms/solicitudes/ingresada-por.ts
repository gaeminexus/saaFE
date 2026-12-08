/** Quién ingresó la solicitud. El nombre completo es PROVISIONAL (el BE aún no confirma el campo). */
export interface ConUsuarioRegistro {
  usuarioRegistro?: string | null;
  nombreUsuarioRegistro?: string | null;
}

/** Nombre completo si viene; si falta, el login; si no hay ninguno, «—». */
export function ingresadaPor(s: ConUsuarioRegistro | null | undefined): string {
  return s?.nombreUsuarioRegistro?.trim() || s?.usuarioRegistro?.trim() || '—';
}
