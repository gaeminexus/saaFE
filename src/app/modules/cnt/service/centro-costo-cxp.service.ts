import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ActivasCentroCosto, CentroCuentaIva, CentroSustentoPermitido } from '../model/centro-costo-cxp';
import { ServiciosCnt } from './ws-cnt';

/** Sustentos permitidos y cuenta del IVA por centro de costo (`/cnct`). Los errores llegan tal cual: mostrarlos con mensajeDeError. */
@Injectable({ providedIn: 'root' })
export class CentroCostoCxpService {
  private http = inject(HttpClient);
  private base = ServiciosCnt.RS_CCSI;

  activas(): Observable<ActivasCentroCosto> {
    return this.http.get<ActivasCentroCosto>(`${this.base}/activas`);
  }

  sustentos(idCentro: number): Observable<CentroSustentoPermitido[]> {
    return this.http.get<CentroSustentoPermitido[]>(`${this.base}/sustentos/${idCentro}`);
  }

  agregarSustento(s: CentroSustentoPermitido): Observable<CentroSustentoPermitido> {
    return this.http.post<CentroSustentoPermitido>(`${this.base}/sustentos`, s);
  }

  quitarSustento(id: number): Observable<{ eliminado: boolean }> {
    return this.http.delete<{ eliminado: boolean }>(`${this.base}/sustentos/${id}`);
  }

  iva(idCentro: number): Observable<CentroCuentaIva[]> {
    return this.http.get<CentroCuentaIva[]>(`${this.base}/iva/${idCentro}`);
  }

  agregarIva(i: CentroCuentaIva): Observable<CentroCuentaIva> {
    return this.http.post<CentroCuentaIva>(`${this.base}/iva`, i);
  }

  quitarIva(id: number): Observable<{ eliminado: boolean }> {
    return this.http.delete<{ eliminado: boolean }>(`${this.base}/iva/${id}`);
  }
}
