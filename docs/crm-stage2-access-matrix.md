# Etapa 2 · Matriz de acceso y comprobaciones

La ficha comercial identifica a quién pertenece el trabajo. El perfil de acceso identifica quién puede iniciar sesión. El actor registrado en la bitácora es la cuenta que hizo el cambio. No se debe deducir uno de esos datos a partir de otro.

| Rol | Expedientes y directorio | Publicidad personal | Cuentas de acceso |
|---|---|---|---|
| Administrador técnico | Consulta y operación de su organización. Captura, reasignación y lectura de bitácora con los permisos del módulo. | Solo si existe un piloto activo a nombre de ese perfil; no hereda cifras de asesores. | Administra perfiles, roles y acceso. |
| Administración operativa | Consulta y operación de expedientes de la organización, con elección del asesor y colaborador. Puede crear fichas comerciales sin acceso. | No ve los datos publicitarios personales de otro perfil, aunque supervise sus expedientes. | No puede crear ni administrar cuentas internas, cambiar sus credenciales o vigencia. Conserva el directorio, prospectos, clientes y seguimiento. |
| Asesor con cuenta | Expedientes asignados a su propio perfil y ficha comercial vinculada. No consulta bitácoras administrativas ni registra fichas ajenas. | Solo su ámbito explícitamente habilitado, cuenta, organización y periodo. | No gestiona cuentas de otras personas. |
| Asesor sin cuenta | Puede figurar como responsable comercial de un expediente administrado por el equipo, sin identidad de acceso. No es una cuenta de usuario. | Sin sesión ni acceso. | Crear o desactivar su ficha comercial no da ni quita credenciales. |

“Mi vista” limita qué puede consultar la cuenta de asesor. No hace invisible al equipo operativo autorizado un expediente que forma parte del CRM de la organización. Las cifras y datos publicitarios privados tienen sus propias políticas; no se heredan por ser administrador. La bitácora contiene identificadores internos y acciones, no contactos ni notas.

## Separación de accesos en el borrador

- Solo la cuenta activa con rol técnico gestiona altas, roles, vigencia y credenciales **de otras cuentas internas**. El servidor verifica el perfil y la organización, no la pantalla ni un rol enviado en el formulario. La interfaz oculta esos controles a operaciones. Permanece el cambio de la propia contraseña y foto de cada usuario.
- La excepción de alta técnica inicial se reserva al primer administrador activo de una organización que nunca configuró una cuenta técnica. No aplica si ya existe una, aunque esté inactiva, y no reasigna el rol de ninguna cuenta existente.
- La migración elimina el alta implícita de un perfil de CRM por registrarse en Auth. Cada flujo de aprovisionamiento autorizado vincula explícitamente sus identidades. Los campos de acceso del perfil dejan de poder modificarse mediante la API pública; el mantenimiento legítimo de fichas y los cambios de foto se conservan.
- Esto no cambia el permiso del portal separado de colaboradores ni del panel maestro de la plataforma. Tampoco incluye altas, desactivaciones, migraciones o despliegues en producción.

No se debe cambiar la lista real a partir del número de usuarios o de nombres parecidos. Antes de altas, invitaciones, bajas o cambios, confirmar por cuenta cuál es el perfil técnico, cuáles son los operativos, cuál es la cuenta personal y qué accesos se conservarán. Desactivar acceso no significa eliminar una ficha, borrar expedientes o transferir clientes.

## Pruebas

- `tests/commercial-access-actions.cjs` ejecuta las decisiones de autorización de la función de gestión de cuentas con respuestas ficticias, sin red. Verifica que las solicitudes operativas de alta, credenciales y desactivación se rechazan antes de modificar Auth o el perfil.
- `tests/commercial-role-matrix-rest.cjs` es una prueba para un servicio local y desechable con Supabase Auth y PostgREST. Comprueba sesiones firmadas de cuatro operadores, un administrador técnico, un asesor personal y controles negativos de misma y distinta organización. Incluye directorio comercial, guardado sin cuenta, auditoría no editable y aislamiento del piloto publicitario.
- `tests/internal-account-provisioning.cjs` ejecuta la migración en PostgreSQL desechable (PGlite) y comprueba los permisos de perfil, la ausencia de altas implícitas y la permanencia de los perfiles existentes.
- `npm test` incluye las pruebas de directorio, captura, guardado transaccional y controles de cuenta, sin credenciales. No crea cuentas reales, no modifica roles y no publica el borrador.

## Checklist de transición (todavía sin ejecutar)

1. Confirmar con el titular los perfiles exactos: técnico, operativos y asesor personal. No usar nombres parecidos como identificador ni desactivar cuentas por descarte.
2. Inventariar en solo lectura los expedientes, colaboradores y eventos vinculados a cada cuenta cuya vigencia pueda cambiar. Documentar excepciones y conservar sus fichas, asignaciones e historial.
3. Ensayar con cuentas ficticias la entrada del técnico, los permisos de operación, el aislamiento de la cuenta de asesor y la desactivación sin eliminar expedientes. Probar también el cambio de contraseña propia y la recuperación técnica acordada.
4. Acordar ventana, responsable y reversión antes de cualquier cambio real. Confirmar el acceso funcional del técnico antes de reducir permisos de otros perfiles. Actualizar primero la función de aprovisionamiento, luego la migración y la interfaz en una ventana coordinada, validando cada paso. No habilitar altas implícitas como recuperación automática.

## Activación y pausa

El entregable de la etapa 2 conserva Asesores → Rendimiento para ambas administraciones y reserva Usuarios con acceso para administración técnica. El directorio separado admite fichas sin cuenta. La captura desde administración exige asesor; la edición ordinaria conserva la asignación. La reasignación es una operación separada en el mismo formulario, con control de versión, registro del actor y actualización de la agenda en la misma transacción. Los clientes con pago confirmado no se reasignan desde esta función. No se recargan importes al reasignar; para comisiones pendientes cambia la atribución comercial.

La migración de activación instala el módulo deshabilitado para C&A. El CRM consulta el interruptor con la sesión autenticada y no habilita el directorio desde un parámetro del navegador. El interruptor en la base, accesible solo al despliegue, restringe también el directorio, la bitácora y los guardados comerciales. Mantenerlo apagado hasta verificar los recursos publicados y la cuenta técnica. Para revertir, apagar primero el interruptor y cerrar/recargar sesiones; los registros comerciales existentes quedan protegidos en solo lectura, sin eliminar el directorio ni la bitácora. No revertir solo la interfaz ni restaurar el alta de usuarios implícita.

Verificación posterior: confirmar que ninguna cuenta cambió de rol o vigencia, comprobar el alcance de las dos administraciones y del asesor personal, revisar la navegación y la comparación de rendimiento, y confirmar que Meta Ads y los expedientes históricos permanecieron intactos. Utilizar registros ficticios para probar escrituras y conservar la producción libre de expedientes de prueba.
