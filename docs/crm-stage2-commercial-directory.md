# Etapa 2 · Separación de asesores comerciales y usuarios

## Primer incremento: directorio comercial aislado

El CRM actual usa el perfil de acceso tanto para iniciar sesión como para identificar al asesor del expediente. En capturas administrativas, `asesorDestinoVista()` toma el asesor de la vista y, si se está en **Vista Director**, recurre a quien inició sesión. Está previsto sustituir ese valor implícito por una selección visible y obligatoria, sin alterar la asignación que ya tenía un expediente ni la que se conserva al convertir un prospecto.

El borrador introduce `commercial_advisors`: la identidad comercial es estable y puede tener un perfil de acceso opcional. En la inicialización se conserva el UUID de los asesores existentes, así como de usuarios administrativos que ya tienen trabajo comercial asignado. Un administrador sin asignaciones no se incorpora por el solo hecho de iniciar sesión. Las correspondencias por identificador legado se usan únicamente en la misma organización y con la relación exacta que protege la llave existente; no se infiere identidad por nombre, correo o teléfono.

El directorio puede registrar nombre completo, nombres y apellidos cuando constan, municipio, estado y vigencia comercial. Los datos originales de ciudad no se reinterpretan como municipio o estado. Un nuevo asesor sin acceso no crea una cuenta, contraseña, rol ni invitación. Desactivarlo en el directorio no desactiva su usuario. Tampoco se habilita el acceso de un asesor mediante la ficha comercial.

El asesor autenticado solo puede leer su ficha vinculada. Los roles de administración de la misma organización pueden consultar el directorio, dar de alta fichas sin cuenta y editar información comercial, pero esas operaciones **no** permiten cambiar el vínculo con un perfil, el usuario creador ni la organización. No se permite borrar la ficha desde el navegador. Si se elimina un perfil en un proceso posterior, la identidad comercial permanece y pierde solo el vínculo. Los accesos actuales y sus roles no se modifican.

En este incremento no se cambian las tablas de expedientes, sus asignaciones, las políticas vigentes, el módulo de publicidad ni la lógica de comisiones. El borrador no enlaza cuentas nuevas ni publica una pantalla operativa.

## Siguiente incremento: captura y auditoría

1. Presentar el directorio separado de **Usuarios con acceso**, con indicación explícita de si existe vínculo.
2. Añadir selección obligatoria de asesor en capturas administrativas de prospectos y clientes. No asumir el asesor a partir de **Vista Director**. En Mi vista del asesor, mantener dueño fijo. Al editar o convertir, conservar la asignación existente; reasignar debe ser una acción explícita.
3. Mostrar solo colaboradores válidos para el asesor elegido y permitir **Sin colaborador**. Validar lo mismo al guardar en el servidor.
4. Mantener dos datos distintos en el expediente: el asesor comercial asignado y la cuenta que realizó la captura o el cambio. Registrar creación, edición y reasignación con actor, fecha y cambios mínimos; no copiar información personal a la bitácora.
5. Probar aislamiento, vistas de dirección, conversión de prospectos, portal de colaboradores, reportes de comisiones y cambios de rol por separado. No crear, desactivar ni reasignar cuentas reales hasta validar el inventario y la lista de roles con Emmanuel.

## Validación y reversión

`node tests/commercial-advisor-directory.cjs` ejecuta la migración con datos ficticios. Comprueba que el UUID comercial existente no cambia, se pueden crear fichas sin perfil, editar la ficha no afecta el acceso, no se rompe el vínculo de expedientes históricos, no hay acceso entre organizaciones y la eliminación del perfil no elimina su ficha. La reversión de esta primera fase es independiente: la aplicación sigue leyendo las tablas originales. No borrar fichas si ya se usaron; retirar el acceso a la nueva ruta y revisar dependencias primero.
