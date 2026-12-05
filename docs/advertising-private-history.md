# Histórico privado de publicidad (etapa 1)

La migración añade el registro de cuentas publicitarias y el histórico diario de campañas. No importa datos, habilita una sincronización, modifica la recepción de prospectos ni cambia el módulo visible. No contiene cuentas, importes, nombres de clientes ni credenciales reales. No aplicar en producción sin aprobación.

## Datos y acceso

- Una cuenta Meta registrada pertenece a una organización y a un perfil CRM. El identificador es el numérico, sin prefijo `act_`. No se puede registrar una misma cuenta para dos asesores u organizaciones.
- Cada observación corresponde a cuenta, campaña y fecha de reporte en la zona horaria de la cuenta; incluye inversión, moneda (definida en la cuenta), impresiones, clics, leads, fuente y fechas de observación/sincronización. Una métrica no reportada es `NULL`, no cero.
- Cada perfil activo solo puede consultar sus propias cuentas y filas. El permiso no se amplía en Vista Director ni con el rol administrador. El reclamo de sesión se usa junto con la organización activa que resuelve el CRM. No hay acceso anónimo ni escritura desde el navegador.
- Si se elimina el perfil, se revoca el acceso sin borrar el histórico. La reasignación de cuentas y el acceso institucional quedan fuera de este cambio.
- Solo el proceso servidor puede registrar cuentas o escribir por la función `upsert_advertising_campaign_day`. Para verificar que el titular sigue activo, la migración concede explícitamente al rol de servidor lectura de solo tres columnas de perfiles: identificador, organización y estado activo. No concede lectura de correo, nombre ni escritura en perfiles, ni amplía el acceso de las sesiones del navegador. Un nuevo registro requiere comprobar titularidad, zona horaria y moneda. El importador debe usar un criterio uniforme de atribución antes de comparar Meta y Windsor. Repetir una observación no genera duplicados y una observación anterior no sustituye una más reciente. Una diferencia entre fuentes para el mismo instante requiere revisión; no se suma ni se reemplaza automáticamente.
- Una fecha sin fila indica que no se ha importado ese día; no se presenta como gasto cero. No publicar registros ni claves en el repositorio o en pruebas.

## Validación

`npm ci --ignore-scripts` y `node tests/advertising-private-history.cjs` ejecutan la migración en PostgreSQL en memoria, con el esquema y el resolutor de organización del CRM, roles sintéticos y sin conectarse a Supabase. La prueba también corre en `npm test`. Verifica aislamiento dentro de una organización y entre organizaciones, revocación con perfil inactivo o empresa suspendida, denegación de escrituras desde el navegador, dependencia explícita de permisos mínimos, y protección contra duplicados/reintentos antiguos.

Antes de habilitar el importador, probar la migración y su acceso por Data API con sesiones reales de prueba en un Supabase aislado; confirmar permisos del rol servidor y revisar la publicación de tablas/API. Usar una exportación autorizada para comprobar cobertura, atribución, moneda y fechas. La carga real y la puesta en producción requieren aprobación aparte.

Referencias: [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) y [permisos de la Data API](https://supabase.com/docs/guides/api/securing-your-api).
