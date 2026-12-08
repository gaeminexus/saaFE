import { Rubro } from '../../../shared/model/rubro';
import { Liquidacion } from './Liquidacion';
export interface DetalleLiquidacion {
  codigo: number;
  liquidacion: Liquidacion;
  rubro: Rubro;
  valor: number;
  descripcion: String;
  fechaRegistro: Date;
  usuarioRegistro: String;
  // Rubros manuales y ajustes (docs/rrh/API-FINIQUITO-CUADRE-ACTA-SUT.md §S4)
  manual?: string | null; // TMLQMNAL - 'S' si el rubro es manual
  valorCalculado?: number | null; // TMLQVLCL - lo que dio el cálculo, si se ajustó
  motivoAjuste?: string | null; // TMLQMTAJ - motivo del rubro manual o del ajuste
}
