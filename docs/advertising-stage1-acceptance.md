# Etapa 1 · Validación técnica y puesta en marcha

Este registro corresponde al borrador del módulo. No equivale a un despliegue en el CRM usado por los asesores.

| Subetapa | Resultado del borrador | Condición de operación |
|---|---|---|
| 1.1 Auditoría | Conserva formularios, Apps Script, tokens y receptor existente. | No rotar ni sustituir la conexión para activar el reporte. |
| 1.2 Pestaña | Rendimiento publicitario en el menú, con filtros y vistas por función. | Revisar acceso y navegación en el candidato antes de publicar. |
| 1.3 Datos | Históricos personales y lecturas de prueba para campañas, conjuntos y anuncios. La lectura diaria real se simuló en memoria. | Autorizar por separado cuenta, credenciales de solo lectura y proceso servidor. |
| 1.4 Conciliación | Emplea IDs exactos, conserva el origen en clientes convertidos, distingue activos/atendidos y rechaza vínculos incompatibles. | Los casos sin ID o sin cobertura no se certifican. |
| 1.5 Finanzas | Comisiones personales cobradas y pendientes por separado; los ingresos de la empresa no forman parte de Mi vista. | El saldo, retorno y ganancia neta requieren las coberturas respectivas; no equiparar honorarios con comisiones personales. |
| 1.6 Configuración | El mismo formulario de Meta se puede abrir desde Rendimiento. Mi cuenta conserva su acceso durante la transición. | Entrar solo consulta el estado; crear, renovar claves o activar siguen siendo acciones explícitas de cada asesor. |
| 1.7 Reportes | CSV con o sin finanzas y modo presentación del reporte seleccionado. No incluye expedientes ni contactos. | Por defecto no se muestran finanzas al iniciar una sesión nueva; comprobar modalidad antes de compartir. |
| 1.8 Validación | Cruce de solo lectura de la muestra de noviembre, más pruebas aisladas de sesión, deduplicación y exportación. | Las diferencias de cobertura o cobro permanecen pendientes de verificación. |

## Simulación frente a carga

`simulateAdvertisingSources` recibe dos lectores de solo lectura. El de Windsor debe confirmar cantidad total, cuenta, moneda y periodo. El de la hoja debe proyectar únicamente ID de prospecto, fecha de captación, ID de anuncio, ID de campaña y marca de orgánico, cubriendo todas las pestañas autorizadas. El simulador verifica por día el gasto de campaña contra el de anuncios y, si se solicita, contra el de conjuntos. Comprueba cada formulario pagado por ID, anuncio, campaña y fecha en la zona horaria de la cuenta. Solo devuelve un resumen sin identificadores, no un lote ni una credencial. No hay tarea programada ni conector persistente incluido.

Los resultados Meta son una métrica distinta de los formularios de la hoja o de los prospectos y conversiones del CRM. Un gasto validado no certifica las comisiones. La fecha de la simulación no se utiliza como prueba de vigencia de un dato de proveedor en una carga ulterior.

## Antes de ponerlo en uso

1. Acordar una cuenta y un asesor para el primer piloto y confirmar el alcance de sus credenciales de lectura. Las credenciales de Windsor/hoja nunca deben quedar en el navegador, GitHub, el CSV ni el CRM operativo. La conexión actual de recepción de prospectos permanece intacta.
2. Confirmar revisión del PR, punto de restauración y orden de migraciones: histórico de campaña, luego observaciones por anuncio y evidencia por ID. Verificar los permisos con un asesor, otro de la misma organización y un administrador antes de permitir una carga real.
3. Aprobar de forma explícita destino, fechas y propósito de un lote real. Revisar la simulación antes de decidir si se escribe. Al iniciar, observar el resultado a mano antes de considerar cualquier programación.
4. Verificar que los importes por anuncio y campaña cuadren, repetir sin duplicar y confirmar que el modo sin finanzas no revele montos sensibles. Comparar Finanzas con el cobro real y el reparto del asesor; dejar el resultado como no disponible cuando falte evidencia o alguno de los costos.
5. Para detener el piloto, deshabilitar al lector de reportes y suspender nuevas cargas; no tocar Apps Script ni borrar observaciones como primera medida. El modo de conexión incluido en este borrador se mantiene limitado al entorno local hasta una autorización distinta.

Pruebas de regresión: `npm test`. Incluyen límites y discrepancias de origen en la simulación, finanzas y CSV, datos tardíos al cambiar asesor, ambos lugares de configuración de Meta, modo presentación y consistencia de tablas privadas.

## Interruptor del piloto individual

La migración del piloto permite habilitar o deshabilitar un único ámbito por asesor y organización con una ventana explícita. La puerta se aplica en la base de datos además del menú: un usuario sin registro activo, incluso administrador, no puede consultar las cuatro tablas del informe. No viene precargado ningún asesor o cuenta. En el CRM publicado el menú permanece oculto hasta recibir una autorización de lectura para la sesión autenticada. El modo local de pruebas se conserva.

Para detener el piloto, deshabilitar su registro y comprobar la negativa en un nuevo inicio de sesión. No es necesario borrar facturas, prospectos, expedientes ni históricos, ni modificar Apps Script. La carga de datos y la publicación del código no programan ejecuciones futuras.
