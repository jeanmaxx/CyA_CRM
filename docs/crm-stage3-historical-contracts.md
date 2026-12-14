# Etapa 3: contratos históricos

- **Clientes → Expediente → Contratos y alta:** marca la existencia de un contrato de retiro por desempleo generado fuera del CRM. La fecha de generación es opcional y se registra como desconocida cuando no hay evidencia. No marca firma, no crea un PDF ni un pagaré, y no registra ni recalcula un pago.
- **Contratos → Regularizar contratos por lote:** Administración técnica puede mostrar y ocultar temporalmente la herramienta. Cuando está visible, ambas administraciones pueden seleccionar hasta 50 expedientes de su organización, sin selección automática. El asesor solo puede confirmar un expediente propio a la vez.
- Pasa a Clientes atendidos únicamente si el cobro ya está registrado y los demás pasos se consideran confirmados según el flujo operativo de doce actividades. Un pago parcial, una evidencia de documento marcada pendiente o cualquier paso faltante dejan el expediente activo. Clientes ya atendidos conservan su estado y fecha de cierre.
- El servidor comprueba sesión, organización, permiso, prueba de fecha y versión de cada expediente. Rechaza duplicados, expedientes descartados, documentos ya generados en el CRM y cualquier lote con conflicto. El lote es indivisible. Registra quién confirmó y cuándo, manteniendo inalteradas cantidades y fechas de pagos.

## Publicación controlada

1. Aplicar la migración, con modo individual y lote apagados. No seleccionar ni actualizar expedientes reales durante el despliegue.
2. Publicar la interfaz, comprobar las rutas y activar solo el modo individual para C&A. Verificar la consulta de opciones de Administración técnica, operativa y asesor. No habilitar el lote automáticamente: se controla en Contratos desde Administración técnica.
3. Para suspender nuevas confirmaciones, apagar el interruptor en la base; se conserva la evidencia registrada y los expedientes ya atendidos. No borrar la marca ni cambiar la cartera como reversión general.
4. Las pruebas automáticas usan datos ficticios: fecha opcional, cobro y documentos, permisos, datos financieros intactos, confirmación explícita y lote atómico.
