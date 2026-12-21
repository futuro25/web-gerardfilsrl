# Ordenamiento contable: duplicados, fin de Cashflow, libros de IVA y conciliación

**Fecha:** 21/12/2026.

**Dónde se hizo:** sobre una copia de producción bajada a las 10:50. Es la misma que quedó como backup en `/Users/admin/Backups/gerardfil/2026-12-21_pre_migracion_cashflow/`. **Producción no se tocó.**

**Cómo se midió:** antes y después se usó el código real del sistema: cuentas corrientes, Libro IVA Compras y Ventas, saldos de bancos, cheques, facturas pendientes y conciliación.

## 1. Resultado del ensayo

| | Antes | Después |
|---|---|---|
| Registros en Cashflow | 686 | **0** (Cashflow queda en desuso) |
| Facturas de compra en Control | 457 | 992 |
| Facturas de venta (Facturas Ventas) | 0 | 60 |
| OPs activas | 1.059 | 1.000 |
| Duplicados en la conciliación | 83 | 8 (para decidir a mano) |
| Diferencias en la conciliación | 62 | 71 (9 que estaban ocultas) |
| Libro IVA Ventas | — | idéntico, comprobante por comprobante |
| Libro IVA Compras | 994 comprobantes | 923 (sale lo contado dos veces) |
| Facturas pendientes de pago | 47 · $423,97 M | igual |
| Saldo de Galicia en Control | −$22,13 M | −$15,02 M (salen pagos duplicados) |
| Cheques activos | 174 | 168 (salen 6 registros repetidos) |

**Vuelta atrás:** probada. Deja los datos idénticos al original, fila por fila, y todos los indicadores en su valor de antes.

## 2. Duplicados (76 bajas)

Se aplicó el listado revisado (`revision_pagos_duplicados.md`), conservando siempre Control.

- **Libro IVA Compras de 12/2025 a 07/2026:** baja $36,8 M en total y **$2,26 M de IVA**. Esas facturas estaban dos veces porque el número estaba escrito distinto en Cashflow y en Control (por ejemplo, C2238 contra C000200000238).

  > **Para el contador:** si se presentó el Libro IVA con el export del sistema, el crédito fiscal de esos meses podría estar inflado. Hay que revisarlo.

- **Saldo de Galicia: +$7,1 M.** Salen cheques y pagos cargados dos veces: Airaldi, tres de Blaiotta y Prieto.
- **Saldo sin banco asignado: +$3,78 M.** Salen tres movimientos cargados a mano que repetían OPs.
- **Cheques: 6 menos.** Todos eran registros repetidos de cheques que ya están en la OP que queda.

**Quedan 8 duplicados para decidir a mano:**

| Caso | Registros |
|---|---|
| Blaiotta | OP-0542 / OP-0543 |
| Personal | OP-0784 / OP-0988 |
| León | OP-1020 / OP-1050 |
| Cimar | OP-0512 / OP-1060 |
| Prosegur | OP-0539 / Mov. #463 |
| Prieto | OP-0985 / Mov. #531 |
| Prieto | OP-0986 / Mov. #33 |
| Blaiotta | OP-0924 / Mov. #74 |

## 3. Cashflow pasa entero a Control y a Facturas Ventas

| Origen en Cashflow | Cantidad | Destino |
|---|---|---|
| Compras ya cargadas en Control | 74 | Se dan de baja (punto 2) |
| Compras sólo en Cashflow, con su OP | 525 | Factura de Control con su IVA, movimiento y la misma OP. Los cheques pasan al movimiento |
| Pares de compensación (factura + pago directo) | 22 registros | 11 facturas de Control, cada una con su OP |
| Ventas | 60 | **Facturas Ventas**, con su IVA |
| "Notas de crédito" cargadas como ingreso | 5 | **Son notas de crédito recibidas de proveedores**. Pasan a Control como OP con forma de pago nota de crédito, con neto e IVA discriminados |

- **Saldo de los bancos:** los movimientos migrados no cuentan, porque son pagos ya incluidos en el saldo inicial del 01/04/2026. Por eso Galicia no cambia por la migración.
- **Saldo a favor en 4 proveedores:** Prosegur (−$148.502,30), Proveeduría Artigas (−$58.272,44), Entretelas Americanas (−$18.641,48) y Lubitex. Contablemente es correcto: una nota de crédito recibida reduce lo que se le debe al proveedor. **Hay que verificarlas con ARCA:**
  - **Lubitex:** la nota tiene un total de $0,01 con un neto de $174.695,93.
  - **Proveeduría Artigas:** la nota tiene el mismo importe y la misma fecha que su factura A001500001199. Puede ser una devolución total o una carga duplicada.
- **Cada registro migrado queda en el Historial** de Conciliación y se puede deshacer uno por uno.

## 4. Errores del sistema corregidos (ya estaban en producción)

**Libro IVA Ventas**

- Sumaba como ventas las 5 notas de crédito recibidas de proveedores. Ahora van al Libro IVA Compras, restando.
- Facturas Ventas no podía guardar el IVA: el código usaba una tabla que no existe (`invoice_taxes` en lugar de `taxes_deliveries`).
- Facturas Ventas no distinguía factura de nota de crédito. Se agrega el tipo de comprobante, que necesita el SQL `add_deliveries_document_type.sql`.
- Facturas Ventas no pedía la fecha de emisión, y el libro tomaba la fecha de carga. Ahora es obligatoria.
- Al editar una factura de venta no aparecían sus impuestos.

**Export a ARCA (Libro IVA Digital)**

- **Códigos de alícuota cambiados:** el 21% se informaba como 10,5%, el 10,5% como 21% y el 27% como 0%. Afecta a todas las compras con IVA.
- **Tipo de cambio:** se informaba 0,1 en lugar de 1.
- **Ventas, comprobantes:** tenía un campo de más (renglones de 281 caracteres en lugar de 266). ARCA rechaza el archivo.
- **Compras, comprobantes:** el IVA iba en el campo de percepciones de IVA, y las percepciones en "otros tributos".
- **Nombres de más de 30 caracteres:** no se recortaban y corrían todos los campos siguientes.
- **Notas de crédito de venta:** se exportaban como facturas.
- **Facturas C:** se informaba una alícuota de IVA que no corresponde.
- **Punto de venta y número:** se tomaban cortando el texto en posiciones fijas. Ahora se calculan y se validan.

Con el código nuevo, los 990 comprobantes de compras y los 59 de ventas generan renglones del largo exacto: 325, 84, 266 y 62 caracteres. Antes de bajar cada archivo, la pantalla lista los comprobantes que no se pueden informar bien.

> **Antes de presentar:** importar los archivos en el aplicativo de Libro IVA Digital de ARCA, que valida el formato, y revisar el resultado.

**Carga de facturas (Control)**

- **Bloquea** una factura repetida, también si la repetida está en Cashflow.
- **Avisa** si el número es parecido a uno ya cargado, que es lo que generó los duplicados.

## 5. Datos a corregir con los comprobantes de ARCA

Listado completo: `comprobantes_a_corregir.csv` (266 renglones).

| Libro | Problema | Cantidad |
|---|---|---|
| Compras | **Factura de Control sin número: no entra al libro ($248 M)** | 50 |
| Compras | Número incompleto (no se sabe el punto de venta) | 126 |
| Compras | Factura A sin IVA cargado | 48 |
| Compras | Proveedor sin CUIT válido | 23 |
| Compras | Letra de comprobante desconocida | 11 |
| Compras | Neto mayor al total | 2 |
| Ventas | Número incompleto (A115…A126, B123…B134) | 24 |
| Ventas | Factura A sin IVA cargado | 10 |
| Ventas | Neto mayor al total | 12 |

Para corregirlos hacen falta los archivos de ARCA **"Mis Comprobantes" emitidos y recibidos** de 2025 y 2026. Con ellos se cruza cada comprobante y se cargan números, IVA y faltantes. Las correcciones se hacen con el mismo esquema: ensayo sobre una copia y vuelta atrás.

## 6. Pasos para aplicarlo en producción

1. Correr en Supabase `database/add_deliveries_document_type.sql`.
2. Commit y push a main (despliega en Heroku).
3. `node scripts/cashflow-migration/run.js apply --confirm --out <carpeta del backup>`. Se frena si algo no coincide con el ensayo y, al terminar, se compara contra él.
4. Si algo no da igual: `undo`.
5. Nueva conciliación contra los extractos.
