import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { ActivasCentroCosto, CentroCuentaIva, CentroSustentoPermitido, SustentosPermitidosCentro } from '../model/centro-costo-cxp';
import { ServiciosCnt } from './ws-cnt';

/** Sustentos permitidos y cuenta del IVA por centro de costo (`/cnct`). Los errores llegan tal cual: mostrarlos con mensajeDeError. */
@Injectable({ providedIn: 'root' })
export class CentroCostoCxpService {
  private http = inject(HttpClient);
  private base = ServiciosCnt.RS_CCSI;

  private activas$?: Observable<ActivasCentroCosto>;

  /** Una sola lectura por sesión de pantalla: las propiedades no cambian mientras se trabaja. */
  activas(): Observable<ActivasCentroCosto> {
    return (this.activas$ ??= this.http.get<ActivasCentroCosto>(`${this.base}/activas`).pipe(shareReplay(1)));
  }

  /** Sustentos que se pueden escoger para un documento de ese centro. `conIva=false` para un documento sin IVA. */
  sustentosPermitidos(idCentro: number, conIva = true): Observable<SustentosPermitidosCentro> {
    const params = new HttpParams().set('conIva', String(conIva));
    return this.http.get<SustentosPermitidosCentro>(`${this.base}/sustentosPermitidos/${idCentro}`, { params });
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
