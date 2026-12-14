# Etapa 4: conciliación del Dashboard y Vista Director

Dashboard, Clientes y Comparativa usan el mismo criterio de cartera. En cada vista y en todo el historial, un expediente entra una sola vez por su identificador, aunque tenga colaborador. Dos trámites de la misma persona con IDs distintos no se fusionan. Cambiar de vista cambia simultáneamente el alcance de los indicadores y de las listas.

- **Activos:** no archivados, no descartados ni devueltos a Prospectos. Una etapa final sin cierre efectivo sigue en activos y se señala aparte.
- **Atendidos:** archivados como cierre, excluyendo los inconclusos.
- **Inconclusos:** descartados o devueltos a Prospectos si conservan expediente. Esta condición prevalece aunque el registro también esté archivado.
- **Total:** Activos + Atendidos + Inconclusos. Prospectos, incluidos los descartados sin convertirse, siempre separados. Se excluye del conteo de prospectos una conversión con marcador o un vínculo explícito al expediente de cliente.
- **Finanzas:** conservar el monto registrado y los criterios de cobrado reconocidos por CRM, incluyendo los expedientes atendidos. El neto proyectado suma solo los expedientes activos con comisión pendiente y fecha estimada; descuenta colaboraciones solo de esa misma proyección. Si un expediente inconcluso tiene cobro registrado, se señala para revisión sin incluirlo en el total operativo, como en la regla anterior. No se cambian tarifas ni documentos ni se registran cobros.

La auditoría es de solo lectura sobre datos reales agregados y usa expedientes ficticios para pruebas de interfaz. No hay migración de datos ni cambio en el acceso al módulo publicitario. El corte reconciliado puede cambiar conforme lleguen nuevos registros.
