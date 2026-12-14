# Etapa 7. Validación integral y estabilización de C&A

## Alcance y evidencia

La validación combinó pruebas locales del navegador simulado, PostgreSQL aislado con datos ficticios y comprobaciones de solo lectura en el entorno real. No se ensayaron con clientes reales los guardados, cierres o pagos; no se enviaron mensajes, no se editó ninguna campaña y no se emitió ningún contrato en el entorno real.

| Flujo | Validación |
|---|---|
| Rendimiento publicitario | El piloto sigue visible exclusivamente para su asesor autorizado. En el corte privado se verificaron 45 filas por campaña y día, 76 por anuncio y día y 100 identificadores con evidencia. Inversión del corte: $4,011.50 MXN. |
| Personal y cartera | Administración técnica y operativa ven la cartera autorizada; dos perfiles de asesor vieron solo su propia cartera. El informe privado no apareció en administración ni en el otro perfil de asesor. El lote de contratos sigue siendo exclusivo de Administración técnica. |
| Prospectos y Clientes | Los 307 prospectos se cuentan aparte. En el corte auditado: 371 clientes únicos = 78 activos + 265 atendidos + 28 inconclusos. |
| Regularización y Finanzas | PostgreSQL aislado verificó que una edición de importes no cobra, que un contrato histórico no duplica pagos y que el cierre solo se aplica cuando el expediente ya cumple los requisitos. En el entorno real la bitácora es de solo lectura para usuarios ordinarios y no permite escrituras anónimas en los flujos auditados. |
| Elegibilidad y documentos | Las pruebas distinguen un importe verificado de una estimación y comprueban que la ficha y el texto de WhatsApp no muestran cifras no verificadas. El simulador V2 no guarda ni emite. La única plantilla operativa es la que ya estaba vigente. |

## Ajuste publicado

El resultado de un lote distingue entre todos los contratos confirmados, expedientes recién trasladados a Atendidos, los que siguen activos y los que ya estaban atendidos. Para los que siguen activos, muestra el nombre, el estado de pago registrado y la etapa cuando está disponible. No modifica la regla para cerrar trámites ni registra nuevos pagos.

Comprobación reproducible en la suite: lote con un expediente elegible para cierre, otro activo con pago pendiente y otro previamente atendido. Debe mostrar 3 contratos confirmados y 1 nuevo en Atendidos, con los otros dos por nombre y categoría.

## Por revisar, sin cambios

- Un expediente inconcluso tiene un pago marcado como cobrado. Se mantiene separado del total operativo de Finanzas; la auditoría no confirma ni corrige ese pago.
- El contrato porcentual V2 y su pagaré siguen inactivos hasta recibir el texto corregido y autorizado. No se modificó la plantilla aprobada ni los documentos emitidos.
