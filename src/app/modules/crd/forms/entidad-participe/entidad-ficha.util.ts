import { Entidad } from '../../model/entidad';

/**
 * Base del `PUT/POST /entd` partiendo de la ficha YA CARGADA (L-4, ÍTEM 6).
 *
 * El backend hace merge desnudo: todo campo de `Entidad` que no viaja se graba en NULL
 * (registro de reservas §8.2). Las pantallas que arman el cuerpo solo con `{...formValue}`
 * borraban, en cada guardado, los campos que su formulario no tiene (estado civil, sexo,
 * rol petro comercial…). Se parte de lo cargado y encima se pisa solo lo que el formulario edita.
 *
 * Se descartan los campos que el backend sella por su cuenta (usuario/fecha/IP de ingreso y
 * de modificación, última actualización): reenviar la foto vieja podría pisar lo que otra
 * pestaña ya cambió, y las pantallas ya los excluían del cuerpo.
 *
 * Alta (sin ficha cargada): devuelve un objeto vacío.
 */
export function entidadCargadaParaGuardar(actual: Entidad | null | undefined): Partial<Entidad> {
  const base: any = { ...(actual ?? {}) };
  for (const campo of [
    'usuarioIngreso',
    'fechaIngreso',
    'usuarioModificacion',
    'fechaModificacion',
    'ipIngreso',
    'ipModificacion',
    'ultimaActualizacion',
    'usuarioUltimaActualizacion',
  ]) {
    delete base[campo];
  }
  return base;
}
