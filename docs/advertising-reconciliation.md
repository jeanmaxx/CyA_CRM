# Conciliación de publicidad (etapa 1)

Esta preparación no conecta cuentas reales ni guarda cifras de Windsor, Meta o CRM. La pestaña en borrador no muestra ingresos ni utilidad como si ya estuvieran conciliados.

## Cómo se cruzan los datos

1. **Inversión:** una cuenta autorizada, una moneda y una fecha de reporte por fila de campaña. Una ausencia de filas no equivale a gasto cero. No sumar dos observaciones de la misma campaña y día ni sumar monedas.
2. **Prospectos:** una fuente verificada del proveedor debe vincular el ID externo del prospecto con cuenta, campaña y día de captación en la zona horaria de la cuenta. El CRM actual recibe nombres de campaña y, cuando existe, un ID externo; no siempre recibe IDs de cuenta y campaña. Una coincidencia de nombre, teléfono, CURP u hora no acredita el origen. El gasto agregado de Windsor no proporciona por sí solo el vínculo individual.
3. **Clientes:** se usa la referencia explícita del cliente al expediente original, dentro de la organización y asesor autorizados. Duplicados incompatibles o más de un cliente por prospecto van a revisión. Al convertir, el CRM retira el prospecto de la lista activa y conserva una copia en `prospectoOrigen`. La conciliación recupera esa copia solo si su ID coincide con `origenLeadId`, y la compara con el registro original si ambos existen. Las copias compatibles cuentan una sola vez, por el día de captación original; una contradicción de identidad, cuenta, campaña, fecha o alcance del asesor queda en revisión. Los prospectos sin origen probado, los clientes directos y las comisiones sin vínculo comprobado no se atribuyen a una campaña. No publicar IDs de expedientes de la lista de revisión.
4. **Ingresos:** el adaptador debe usar el monto canónico de comisión del asesor, descontando la parte del colaborador cuando corresponda. Si falta un importe, debe enviar nulo, no un cero por defecto. Solo se considera cobradas las comisiones que Finanzas confirma como pagadas. Las pendientes se muestran aparte. El resultado es por **periodo de captación**: suma lo cobrado hasta la consulta por esa cohorte; no es un reporte de flujo por fecha de pago.

## Saldo, costos y retorno

- Saldo después de publicidad = comisiones cobradas atribuidas menos inversión publicitaria.
- Retorno publicitario = saldo después de publicidad dividido entre inversión, en porcentaje. No se calcula con inversión cero.
- Si también se conocen **todos** los costos directos adicionales del mismo alcance, se calcula el resultado después de esos costos; no es utilidad contable de toda la empresa.
- Los resultados quedan sin calcular si faltan días de inversión, hay registros de gasto en conflicto, faltan importes o vínculos, o no se comprueba que las cifras corresponden al mismo periodo, cuenta, moneda y campaña. Un futuro adaptador verificado debe confirmar que las fuentes tienen cobertura completa; esta fase no presume esa confirmación.

`node tests/advertising-reconciliation.cjs` cubre atribución, duplicados, periodos, cobros y retorno con datos ficticios. `node tests/advertising-private-history.cjs` comprueba el cruce con filas SQL obtenidas en PostgreSQL local, bajo las reglas de acceso del asesor. Ambas se ejecutan también con `npm test`.

## Reportes y ganancias reales

- **Ganancias reales** está separada de los conteos operativos. Distingue inversión, comisiones cobradas, comisiones pendientes, saldo después de publicidad, retorno y ganancia neta de los costos directos verificados. No usa saldos proyectados.
- **Reportes** permite desglosar por anuncio o campaña y elegir **Inversión, leads y conversión** o **Incluir ganancias y comisiones**. En la primera modalidad las columnas de comisiones, saldos, retorno y ganancia no se calculan ni se incluyen en la descarga CSV. Ambas modalidades usan conteos agregados y no exportan expedientes, nombres de clientes, datos de contacto ni IDs de prospecto.
- El costo por cliente es inversión publicitaria verificada dividida entre clientes convertidos y atribuidos del mismo periodo de captación. No se calcula si no hay conversiones o la cobertura es incompleta. Un anuncio requiere su propia inversión y evidencia del ID exacto de anuncio; no se reparte el gasto de campaña ni se usan coincidencias por nombre. No sumar las filas de anuncio a las filas de campaña.
- Los campos sin evidencia suficiente se presentan como **No disponible**. Los conteos comprobados con cobertura incompleta se marcan como atribución **Parcial**; no producir tasas a partir de un subconjunto no certificado. La opción de descarga aparece deshabilitada si no hay un conjunto autorizado para el periodo.
- El borrador se prueba con datos ficticios. El render recibe un conjunto de solo lectura para la cuenta del asesor y verifica organización y asesor; una integración posterior deberá tomarlo de la fuente autorizada y certificar cobertura por alcance y periodo. El módulo no pide datos a Meta, Windsor o Supabase y no almacena información real ni publica reportes automáticamente.

## Conexión aislada al histórico

El adaptador `app-advertising-history.js` lee cuentas y observaciones por campaña por medio de la sesión de Supabase del asesor. Verifica el usuario autenticado, exige cuenta **y organización** en las consultas y valida nuevamente el alcance de la respuesta. Si hay más de una cuenta obliga a elegir una; nunca agrega entre cuentas ni monedas. Se solicitan periodos de hasta 93 días y páginas con conteo exacto para no tratar conjuntos truncados como completos. Las cifras anteriores se descartan cuando cambia la cuenta, la fecha o la sesión, incluso si aún está pendiente una respuesta. La pantalla no vuelve a mostrar una exportación anterior después de cerrar sesión.

La lectura del borrador se habilita **solo en loopback** con `CA_CLOUD_CONFIG.advertisingSandbox === true`. No cambia la configuración del CRM publicado. El histórico actual entrega importes diarios por campaña. Sin una fuente de comprobación adicional, se pueden consultar y exportar como **registrados, con cobertura no certificada**; el CRM no afirma que todos los días estén completos, no calcula costo por cliente ni ganancias y no reparte esos importes entre anuncios.

El flujo que prueba anuncios y finanzas suministra evidencia **ficticia** por ID exacto, observaciones propias de cada anuncio y certificaciones explícitas de alcance y cobertura. El adaptador no acepta una certificación de otro asesor o periodo ni permite que esa fuente reemplace las observaciones por campaña leídas del histórico. No hay importación, credenciales de servidor en el navegador, persistencia de los CSV o conexión a una fuente real de comprobación incluida en este cambio.

`node tests/advertising-history-connection.cjs` verifica la conexión, ambos CSV, el cambio de asesor y la restricción a loopback. También se probó el recorrido con sesiones de Supabase Auth y PostgREST locales, desde las filas del histórico hasta la descarga.
