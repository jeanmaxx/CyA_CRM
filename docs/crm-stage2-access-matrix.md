# Etapa 2 · Matriz de acceso y comprobaciones

La ficha comercial identifica a quién pertenece el trabajo. El perfil de acceso identifica quién puede iniciar sesión. El actor registrado en la bitácora es la cuenta que hizo el cambio. No se debe deducir uno de esos datos a partir de otro.

| Rol | Expedientes y directorio | Publicidad personal | Cuentas de acceso |
|---|---|---|---|
| Administrador técnico | Consulta y operación de su organización. Captura, reasignación y lectura de bitácora con los permisos del módulo. | Solo si existe un piloto activo a nombre de ese perfil; no hereda cifras de asesores. | Administra perfiles, roles y acceso. |
| Administración operativa | Consulta y operación de expedientes de la organización, con elección del asesor y colaborador. Puede crear fichas comerciales sin acceso. | No ve los datos publicitarios personales de otro perfil, aunque supervise sus expedientes. | No puede dar acceso administrativo, eliminar usuarios ni modificar la cuenta técnica. Actualmente puede gestionar credenciales y vigencia de cuentas de asesores comunes; véase el punto de revisión. |
| Asesor con cuenta | Expedientes asignados a su propio perfil y ficha comercial vinculada. No consulta bitácoras administrativas ni registra fichas ajenas. | Solo su ámbito explícitamente habilitado, cuenta, organización y periodo. | No gestiona cuentas de otras personas. |
| Asesor sin cuenta | Puede figurar como responsable comercial de un expediente administrado por el equipo, sin identidad de acceso. No es una cuenta de usuario. | Sin sesión ni acceso. | Crear o desactivar su ficha comercial no da ni quita credenciales. |

“Mi vista” limita qué puede consultar la cuenta de asesor. No hace invisible al equipo operativo autorizado un expediente que forma parte del CRM de la organización. Las cifras y datos publicitarios privados tienen sus propias políticas; no se heredan por ser administrador. La bitácora contiene identificadores internos y acciones, no contactos ni notas.

## Punto de revisión antes de activar el nuevo esquema de acceso

El servicio actual de gestión de usuarios permite que un administrador operativo haga cambios a un perfil con rol de asesor común, incluidos sus datos de inicio de sesión y vigencia. La gestión de administradores y la eliminación de usuarios ya están restringidas. Si se decide que las credenciales, habilitación de acceso y roles queden exclusivamente en la cuenta técnica, hay que cerrar esa excepción en el servidor y en la interfaz, sin quitar al equipo la gestión del directorio comercial o la operación de expedientes.

No se debe cambiar la lista real a partir del número de usuarios o de nombres parecidos. Antes de altas, invitaciones, bajas o cambios, confirmar por cuenta cuál es el perfil técnico, cuáles son los operativos, cuál es la cuenta personal y qué accesos se conservarán. Desactivar acceso no significa eliminar una ficha, borrar expedientes o transferir clientes.

## Pruebas

- `tests/commercial-access-actions.cjs` ejecuta las decisiones de autorización de la función de gestión de cuentas con respuestas ficticias, sin red. Verifica que se bloquean cambios administrativos desde rol operativo y confirma la excepción vigente para cuentas de asesor común.
- `tests/commercial-role-matrix-rest.cjs` es una prueba para un servicio local y desechable con Supabase Auth y PostgREST. Comprueba sesiones firmadas de cuatro operadores, un administrador técnico, un asesor personal y controles negativos de misma y distinta organización. Incluye directorio comercial, guardado sin cuenta, auditoría no editable y aislamiento del piloto publicitario.
- `npm test` incluye las pruebas de directorio, captura, guardado transaccional y controles de cuenta, sin credenciales. No crea cuentas reales, no modifica roles y no publica el borrador.
