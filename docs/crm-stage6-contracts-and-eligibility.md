# Etapa 6: contratos y elegibilidad condicionada

## Publicación prevista

- C&A conserva plantillas y comprobantes emitidos. El historial identifica las emisiones nuevas por folio de expediente y versión comercial. Para una emisión antigua se muestra el identificador técnico que ya existía (p. ej. «Plantilla v3») o «Contrato anterior» cuando falta, sin alterar el documento. Las emisiones nuevas distinguen «V1 comercial», versión vigente del esquema, de su plantilla técnica, que se mantiene (p. ej. `retiro-contrato-pagare-v3`).
- Contrato V2: simulador exclusivo de Administración técnica, separado del generador real. Sin datos de clientes, escrituras, firma, emisión, carga de documentos ni pasos de cobro. Porcentaje de ejemplo 30%, máximo automático $10,000, edición manual y reparto editable 50/25/25. El reparto en centavos conserva el total.
- El $5,000 eventual y la propuesta de penalización de $4,000 quedan para revisión del licenciado. Estos importes no se aplican al neto del cliente, al CRM ni al pagaré por defecto. El ejemplo de pagaré utiliza una cantidad fija de honorarios confirmados, nunca una fórmula ni un cargo eventual por omisión.
- En Prospectos, cargar un monto previo estimado no lo verifica. La confirmación se guarda vinculada al importe exacto; modificarlo exige confirmar otra vez. Sin confirmación no se comparte ni se convierte a cliente una cifra de retiro, comisión o neto. La tarjeta PNG y WhatsApp tienen la misma salida. Nada se envía solo.
- Una respuesta negativa o una fecha registrada de retiro anterior conservan sus mensajes independientes. La ficha condicionada no reemplaza requisitos oficiales. El trámite directo ante la AFORE es gratuito; el borrador separa la asesoría privada.
- No se modifican tarifas vigentes del registro financiero de la etapa 5 ni se crea una configuración que permita emitir V2. Obtener revisión jurídica y autorización expresa antes de diseñar la activación.

## Puntos de aceptación

1. Contrato vigente genera y conserva historial normal; etiqueta de emisión no cambia el archivo histórico.
2. Simulador reservado a Administración técnica y protegido contra emisión. Pruebas de importe faltante, tope, honorarios manuales, cero explícito y reparto editable.
3. Elegibilidad preliminar favorable con y sin monto, edición que revoca la verificación, datos de Meta y respuestas no elegibles. Pruebas de vista previa, PNG y texto ambos destinatarios.
4. Cotejo de inventario y hash en producción sin modificar contratos o cobros.

## Referencias para revisión jurídica

- [CONSAR: retiro parcial por desempleo IMSS](https://consar.gob.mx/gobmx/aplicativo/catsar/Principal/TramiteExt.aspx?idTramite=13)
- [Ley General de Títulos y Operaciones de Crédito, artículo 170](https://www.diputados.gob.mx/LeyesBiblio/pdf_mov/Ley_General_de_Titulos_y_Operaciones_de_Credito.pdf#page=69)
