import { Component } from '@angular/core';
import { SideMenuCustomComponent } from '../../../shared/basics/menu/forms/side-menu-custom/side-menu-custom.component';
import { NavItem } from '../../../shared/basics/menu/model/nav-item';
import { esUsuarioUno } from '../../../shared/guard/usuario-uno.guard';
import { Permisos } from '../../../shared/model/permisos';

@Component({
  selector: 'app-menucreditos',
  standalone: true,
  imports: [SideMenuCustomComponent],
  templateUrl: './menucreditos.component.html',
  styleUrls: ['./menucreditos.component.scss'],
})
export class MenucreditosComponent {
  navItems: NavItem[] = [
    {
      displayName: 'Historicos',
      iconName: 'database_search',
      idPermiso: Permisos.CRD_HISTORICOS,
      route: '/menucreditos/parametrizacion',
      children: [
        {
          displayName: 'DELTA21',
          iconName: 'hard_drive_2',
          idPermiso: Permisos.CRD_DELTA21,
          route: '/menucreditos/extr',
        },
        {
          displayName: 'Aportes Por Revisar',
          iconName: 'indeterminate_question_box',
          idPermiso: Permisos.CRD_APORTES_POR_REVISAR,
          route: '/menucreditos/aportes-revisar',
        },
        {
          displayName: 'Participes Inicial',
          iconName: 'person_text',
          idPermiso: Permisos.CRD_PARTICIPES_INICIAL,
          route: '/menucreditos/participe-inicial',
        },
      ],
    },
    {
      displayName: 'Parametrización',
      iconName: 'tune',
      idPermiso: Permisos.CRD_PARAMETRIZACION,
      route: '/menucreditos/parametrizacion',
      children: [
        {
          displayName: 'Info. General Fondo',
          iconName: 'account_balance',
          idPermiso: Permisos.CRD_INFORMACION_GENERAL_DEL_FONDO,
          route: '/menucreditos/informacion-general-fondo',
        },
        {
          displayName: 'Tipos',
          iconName: 'dataset',
          idPermiso: Permisos.CRD_TIPOS,
          route: '/menucreditos/tiposCrd',
        },
        {
          displayName: 'Estados',
          iconName: 'event_list',
          idPermiso: Permisos.CRD_ESTADOS,
          route: '/menucreditos/estadosCrd',
        },
        {
          displayName: 'Listados',
          iconName: 'list_alt',
          idPermiso: Permisos.CRD_LISTADOS,
          route: '/menucreditos/listadosCrd',
        },
        // Pase a producción (I-4): visible para todos, protegida por el permiso 1412 del árbol
        // (mismo mecanismo que Contabilidad > Procesos > Cierre de Períodos, 1558). Reabrir pide 1561.
        {
          displayName: 'Cierre de Cartera',
          iconName: 'event_available',
          idPermiso: Permisos.CRD_CIERRE_DE_CARTERA,
          route: '/menucreditos/cierre-cartera',
        },
        // Reusa el permiso de Parametrización hasta que exista uno propio en el árbol.
        {
          displayName: 'Niveles de Aprobación',
          iconName: 'rule',
          idPermiso: Permisos.CRD_PARAMETRIZACION,
          route: '/menucreditos/niveles-aprobacion',
        },
        // Qué reportes salen en el lote de impresión de la solicitud y del préstamo, por monto (CRD.DOIM). 20 caracteres.
        {
          displayName: 'Documentos por monto',
          iconName: 'print',
          idPermiso: Permisos.CRD_PARAMETRIZACION,
          route: '/menucreditos/documentos-por-monto',
        },
        // Niveles y usuarios que autorizan los desembolsos; mismo permiso que «Niveles de Aprobación».
        {
          displayName: 'Aprobación desembolsos',
          iconName: 'admin_panel_settings',
          idPermiso: Permisos.CRD_PARAMETRIZACION,
          route: '/menucreditos/desembolso-niveles',
        },
        {
          displayName: 'Pruebas Security Data',
          iconName: 'science',
          idPermiso: Permisos.CRD_PARAMETRIZACION,
          route: '/menucreditos/pruebas-security-data',
        },
      ],
    },
    // La opción "Bandas de Cartera" se agrega en el constructor solo para el USUARIO 1
    // (ver TODO temporal en shared/guard/usuario-uno.guard.ts).
    {
      displayName: 'Participes',
      iconName: 'person',
      idPermiso: Permisos.CRD_PARTICIPES,
      route: '/menucreditos/parametrizacion',
      children: [
        {
          displayName: 'Administrar',
          iconName: 'domain',
          idPermiso: Permisos.CRD_ADMINISTRAR,
          route: '/menucreditos/participe-info',
        },
        {
          displayName: 'Consulta',
          iconName: 'group_search',
          idPermiso: Permisos.CRD_CONSULTA,
          route: '/menucreditos/entidad-consulta',
        },
        {
          displayName: 'Listado General',
          iconName: 'list',
          idPermiso: Permisos.CRD_LISTADO_GENERAL,
          route: '/menucreditos/navegacion-cascada',
        },
        {
          displayName: 'Consolidado',
          iconName: 'table_chart',
          idPermiso: Permisos.CRD_CONSOLIDADO,
          route: '/menucreditos/consolidado',
        },
        {
          displayName: 'Jubilados',
          iconName: 'elderly',
          idPermiso: Permisos.CRD_JUBILADOS,
          route: '/menucreditos/parametrizacion',
          children: [
            {
              displayName: 'Jubilar Participe',
              iconName: 'person_check',
              idPermiso: Permisos.CRD_JUBILAR_PARTICIPE,
              route: '/menucreditos/jubilar-participe',
            },
            {
              displayName: 'Pago Jubilados',
              iconName: 'payments',
              idPermiso: Permisos.CRD_PAGO_JUBILADOS,
              route: '/menucreditos/jubilados',
            },
          ],
        },
      ],
    },
    {
      displayName: 'Contratos',
      iconName: 'library_books',
      idPermiso: Permisos.CRD_CONTRATOS,
      route: '/menucreditos/parametrizacion',
      children: [
        {
          displayName: 'Ingreso',
          iconName: 'contract',
          idPermiso: Permisos.CRD_INGRESO,
          route: '/menucreditos/contrato-edit',
        },
        {
          displayName: 'Administrar',
          iconName: 'developer_guide',
          idPermiso: Permisos.CRD_CONTRATOS_ADMINISTRAR,
          route: '/menucreditos/contrato-consulta',
        },
        {
          displayName: 'Dash',
          iconName: 'widget_width',
          idPermiso: Permisos.CRD_DASH,
          route: '/menucreditos/contrato-dash',
        },
      ],
    },
    {
      // Módulo de solicitudes (separado del préstamo). Con saa.crd.solicitudesSeparadas apagada, las pantallas muestran el aviso.
      // Los permisos son los de «Préstamos» hasta que se creen los propios del módulo.
      displayName: 'Solicitudes',
      iconName: 'request_page',
      idPermiso: Permisos.CRD_PRESTAMOS,
      route: '/menucreditos/solicitud-edit',
      children: [
        {
          displayName: 'Ingreso',
          iconName: 'note_add',
          idPermiso: Permisos.CRD_PRESTAMOS_INGRESO,
          route: '/menucreditos/solicitud-edit',
        },
        {
          displayName: 'Aprobación',
          iconName: 'fact_check',
          idPermiso: Permisos.CRD_PRESTAMOS_INGRESO,
          route: '/menucreditos/solicitud-bandeja',
        },
        {
          displayName: 'Comité',
          iconName: 'co_present',
          idPermiso: Permisos.CRD_PRESTAMOS_CONSULTA,
          route: '/menucreditos/solicitud-comite',
        },
        {
          displayName: 'Sesiones de comité',
          iconName: 'groups',
          idPermiso: Permisos.CRD_PRESTAMOS_CONSULTA,
          route: '/menucreditos/sesion-comite',
        },
        {
          displayName: 'Consulta',
          iconName: 'manage_search',
          idPermiso: Permisos.CRD_PRESTAMOS_CONSULTA,
          route: '/menucreditos/solicitud-consulta',
        },
        {
          displayName: 'Dash',
          iconName: 'monitoring',
          idPermiso: Permisos.CRD_PRESTAMOS_DASH,
          route: '/menucreditos/solicitud-dash',
        },
      ],
    },
    {
      // Orden de desembolso por acta (docs/logica-negocio/crd/API-ORDEN-DESEMBOLSO.md). Los permisos son los de «Préstamos».
      displayName: 'Desembolsos',
      iconName: 'payments',
      idPermiso: Permisos.CRD_PRESTAMOS,
      route: '/menucreditos/por-desembolsar',
      children: [
        { displayName: 'Por desembolsar', iconName: 'pending_actions', idPermiso: Permisos.CRD_PRESTAMOS_INGRESO, route: '/menucreditos/por-desembolsar' },
        { displayName: 'Sin pagaré', iconName: 'draw', idPermiso: Permisos.CRD_PRESTAMOS_CONSULTA, route: '/menucreditos/desembolso-sin-pagare' },
        { displayName: 'Observados', iconName: 'report_problem', idPermiso: Permisos.CRD_PRESTAMOS_CONSULTA, route: '/menucreditos/desembolso-observados' },
        { displayName: 'Desembolsos', iconName: 'receipt_long', idPermiso: Permisos.CRD_PRESTAMOS_CONSULTA, route: '/menucreditos/desembolsos' },
        { displayName: 'Resumen', iconName: 'query_stats', idPermiso: Permisos.CRD_PRESTAMOS_DASH, route: '/menucreditos/desembolso-resumen' },
      ],
    },
    {
      displayName: 'Prestamos',
      iconName: 'account_balance',
      idPermiso: Permisos.CRD_PRESTAMOS,
      route: '/menucreditos/parametrizacion',
      children: [
        {
          displayName: 'Ingreso',
          iconName: 'credit_score',
          idPermiso: Permisos.CRD_PRESTAMOS_INGRESO,
          route: '/menucreditos/prestamo-edit',
        },
        {
          displayName: 'Consulta',
          iconName: 'app_registration',
          idPermiso: Permisos.CRD_PRESTAMOS_CONSULTA,
          route: '/menucreditos/prestamo-consulta',
        },
        {
          // 13 caracteres: el menú lateral corta a 24. Faltante del desgravamen por fallecimiento.
          displayName: 'CxC herederos',
          iconName: 'family_restroom',
          idPermiso: Permisos.CRD_AUDITORIA,
          route: '/menucreditos/cuentas-herederos',
        },
        {
          displayName: 'Dash',
          iconName: 'money_bag',
          idPermiso: Permisos.CRD_PRESTAMOS_DASH,
          route: '/menucreditos/prestamo-dash',
        },
        {
          displayName: 'Consulta Cuotas',
          iconName: 'manage_search',
          idPermiso: Permisos.CRD_CONSULTA_CUOTAS,
          route: '/menucreditos/cuota-consulta',
        },
        {
          displayName: 'Repote Valores Insolutos',
          iconName: 'request_quote',
          idPermiso: Permisos.CRD_REPORTE_VALORES_INSOLUTOS,
          route: '/menucreditos/repote-valores-insolutos',
        },
        {
          // 21 caracteres: el menú lateral corta a 24 y un texto más largo desaparece entero.
          displayName: 'Préstamos Cancelados',
          iconName: 'task_alt',
          idPermiso: Permisos.CRD_PRESTAMOS_CONSULTA,
          route: '/menucreditos/reporte-prestamos-cancelados',
        },
        // "Asignación de Seguros" retirado (lote U4): simulaba la asignación, no existe backend de pólizas.
        // No borrar: el componente y el permiso se conservan.
        // {
        //   displayName: 'Asignación de Seguros',
        //   iconName: 'verified_user',
        //   idPermiso: Permisos.CRD_ASIGNACION_DE_SEGUROS,
        //   route: '/menucreditos/asignacion-seguros',
        // },
        // La reemplaza, con backend real (docs/crd/API-POLIZAS-SEGURO.md). Sin `idPermiso`: el nodo
        // de permiso no existe todavía (mismo caso que Plazo Vencido). Nombre corto a propósito (H71).
        {
          displayName: 'Seguros',
          iconName: 'shield',
          route: '/menucreditos/polizas-seguro',
        },
      ],
    },
    {
      displayName: 'Cobros',
      iconName: 'currency_exchange',
      idPermiso: Permisos.CRD_COBROS,
      route: '/menucreditos/parametrizacion',
      children: [
        // "Archivos Descuentos" comentado el 2026-09-10: no tiene pantalla programada (sin
        // `route`, y sin ningún `path` bajo `menucreditos` que lo respalde — ver
        // docs/seguridad/INVENTARIO-PANTALLAS-SAA.md, ÍTEM 2(a)). Por decisión del usuario, una
        // opción de menú sin pantalla no se muestra. No borrar: recuperable el día que exista.
        // {
        //   displayName: 'Archivos Descuentos',
        //   iconName: 'system_update_alt',
        // },
        {
          displayName: 'Archivos Petro',
          iconName: 'cards_stack',
          idPermiso: Permisos.CRD_ARCHIVOS_PETRO,
          route: '/menucreditos/parametrizacion',
          children: [
            {
              displayName: 'Carga',
              iconName: 'folder_open',
              idPermiso: Permisos.CRD_CARGA,
              route: '/menucreditos/parametrizacion',
              children: [
                {
                  displayName: 'Carga Aportes',
                  iconName: 'drive_folder_upload',
                  idPermiso: Permisos.CRD_CARGA_APORTES,
                  route: '/menucreditos/archivos-petro/carga/carga-aportes-back',
                },
                {
                  displayName: 'Consulta Carga',
                  iconName: 'manage_search',
                  idPermiso: Permisos.CRD_CONSULTA_CARGA,
                  route: '/menucreditos/archivos-petro/carga/consulta',
                },
              ],
            },
            {
              displayName: 'Generar',
              iconName: 'post_add',
              idPermiso: Permisos.CRD_GENERAR,
              route: '/menucreditos/parametrizacion',
              children: [
                {
                  displayName: 'Generar Archivo',
                  iconName: 'publish',
                  idPermiso: Permisos.CRD_GENERAR_ARCHIVO,
                  route: '/menucreditos/archivos-petro/generar/proceso',
                },
                {
                  displayName: 'Consulta Generación',
                  iconName: 'description',
                  idPermiso: Permisos.CRD_CONSULTA_GENERACION,
                  route: '/menucreditos/archivos-petro/generar/consulta',
                },
              ],
            },
          ],
        },
        // "Pago Cuota" retirado (lote U3): la pantalla simulaba el pago sin llamar al backend.
        // El cobro real es Cobros Personales. No borrar: el componente y el permiso se conservan.
        // {
        //   displayName: 'Pago Cuota',
        //   iconName: 'payment',
        //   idPermiso: Permisos.CRD_PAGO_CUOTA,
        //   route: '/menucreditos/pago-cuotas',
        // },
        {
          displayName: 'Cruce de Valores',
          iconName: 'sync_alt',
          idPermiso: Permisos.CRD_CRUCE_DE_VALORES,
          route: '/menucreditos/cruce-de-valores',
        },
        {
          displayName: 'Devolución de Aportes',
          iconName: 'undo',
          idPermiso: Permisos.CRD_DEVOLUCION_DE_APORTES,
          route: '/menucreditos/devolucion-aportes',
        },
        // Sin `idPermiso`: el nodo todavía no existe en el árbol de permisos de SAA (lo asigna el
        // frente de seguridad). Un `idPermiso` ausente no bloquea.
        {
          displayName: 'Valores de Seguro',
          iconName: 'volunteer_activism',
          route: '/menucreditos/recepcion-valores-seguro',
        },
        {
          displayName: 'Cobros Personales',
          iconName: 'point_of_sale',
          idPermiso: Permisos.CRD_COBROS_PERSONALES,
          route: '/menucreditos/cobros-personales',
        },
        {
          displayName: 'Bandeja de Contabilidad',
          iconName: 'fact_check',
          idPermiso: Permisos.CRD_BANDEJA_DE_CONTABILIDAD,
          route: '/menucreditos/bandeja-contabilidad',
        },
        {
          displayName: 'Auditoría de Bandas',
          iconName: 'account_balance',
          idPermiso: Permisos.CRD_AUDITORIA_DE_BANDAS,
          route: '/menucreditos/auditoria-bandas',
        },
        {
          displayName: 'Proceso de Crédito',
          iconName: 'rule',
          idPermiso: Permisos.CRD_PROCESO_DE_CREDITO,
          route: '/menucreditos/proceso-credito',
        },
        {
          displayName: 'Consulta de Cobros',
          iconName: 'history',
          idPermiso: Permisos.CRD_CONSULTA_DE_COBROS,
          route: '/menucreditos/consulta-cobros',
        },
        {
          displayName: 'Seguimiento de Cobros',
          iconName: 'timeline',
          idPermiso: Permisos.CRD_SEGUIMIENTO_DE_COBROS,
          route: '/menucreditos/seguimiento-cobros',
        },
        {
          displayName: 'Condonación de Valores',
          iconName: 'handshake',
          idPermiso: Permisos.CRD_CONDONACION_DE_VALORES,
          route: '/menucreditos/acuerdo-condonacion',
        },
        // Sin `idPermiso` (D24, docs/crd/API-PASE-A-PLAZO-VENCIDO.md §11): el nodo de permiso para
        // esta pantalla no existe todavía — lo crea el frente de seguridad, en otro equipo. Nombre
        // corto a propósito (H71): uno más largo no se recorta, desaparece entero.
        {
          displayName: 'Plazo Vencido',
          iconName: 'gavel',
          route: '/menucreditos/plazo-vencido',
        },
        // Sin `idPermiso` (mismo caso que Plazo Vencido, D24): el nodo de permiso no existe todavía, lo
        // crea el frente de seguridad. Nombre corto a propósito (H71): uno largo desaparece entero.
        {
          displayName: 'Acceso App Móvil',
          iconName: 'phone_android',
          route: '/menucreditos/acceso-app-movil',
        },
        // "Dash" comentado el 2026-09-10: sin `route` activa (estaba comentada) y por lo tanto sin
        // opción de menú real — ver docs/seguridad/INVENTARIO-PANTALLAS-SAA.md, ÍTEM 2(a). El
        // destino `/menucreditos/participe-dash` (ParticipeDashComponent) sigue vivo y alcanzable
        // desde entidad-consulta, participe-inicial y pago-jubilados, y sigue teniendo nodo propio
        // en el árbol de permisos (Permisos.CRD_DASH_DEL_PARTICIPE) — comentar esta entrada de
        // menú no lo deja huérfano. No borrar: recuperable el día que se decida mostrarlo acá.
        // {
        //   displayName: 'Dash',
        //   iconName: 'finance',
        //   route: '/menucreditos/participe-dash',
        // },
      ],
    },
    {
      displayName: 'Simuladores',
      iconName: 'calculate',
      idPermiso: Permisos.CRD_SIMULADORES,
      route: '/menucreditos/parametrizacion',
      children: [
        {
          displayName: 'Crédito Nuevo',
          iconName: 'calculate',
          idPermiso: Permisos.CRD_CREDITO_NUEVO,
          route: '/menucreditos/simulador-credito',
        },
        {
          displayName: 'Préstamo Existente',
          iconName: 'rule_settings',
          idPermiso: Permisos.CRD_PRESTAMO_EXISTENTE,
          route: '/menucreditos/simulador-prestamo',
        },
      ],
    },
  ];

  constructor() {
    // TODO TEMPORAL: mostrar "Bandas de Cartera" solo al USUARIO 1 mientras se
    // implementa el esquema de permisos definitivo (shared/guard/usuario-uno.guard.ts).
    if (esUsuarioUno()) {
      const paramNode = this.navItems.find((n) => n.displayName === 'Parametrización');
      paramNode?.children?.push({
        displayName: 'Bandas de Cartera',
        iconName: 'account_tree',
        idPermiso: Permisos.CRD_BANDAS_DE_CARTERA,
        route: '/menucreditos/bandas-cartera',
      });
      paramNode?.children?.push({
        displayName: 'Calificación de Riesgo',
        iconName: 'rule',
        idPermiso: Permisos.CRD_ESCALA_DE_CALIFICACION_DE_RIESGO,
        route: '/menucreditos/escala-calificacion-riesgo',
      });
      paramNode?.children?.push({
        displayName: 'Parámetros de CRD',
        iconName: 'account_balance',
        idPermiso: Permisos.CRD_CONTABILIDAD_DE_CREDITOS,
        route: '/menucreditos/interruptor-contabilidad',
      });
      paramNode?.children?.push({
        displayName: 'Cuentas por Aporte',
        iconName: 'account_balance_wallet',
        idPermiso: Permisos.CRD_CUENTAS_POR_TIPO_DE_APORTE,
        route: '/menucreditos/cuentas-tipo-aporte',
      });
    }
  }
}
