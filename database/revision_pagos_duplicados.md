# Pagos duplicados en Banco Galicia: listado para revisar

Generado el 17/12/2026 con datos de producción (solo lectura). **No se modificó nada.**

Origen: conciliación de los resúmenes de Banco Galicia de enero a octubre de 2026 contra el sistema. Un pago se considera duplicado cuando el banco muestra **un solo débito** y en el sistema hay dos o más registros activos por ese pago (mismo proveedor, mismo importe con tolerancia de $1, fechas a menos de 20 días; en cheques, mismo número).

Criterio para decidir qué registro queda, en este orden:

1. OP de Control (con factura de Control) antes que OP de Cashflow, y cualquier OP antes que un movimiento suelto.
2. El registro que coincide con el débito del banco.
3. El que tiene adjunto.
4. El cargado primero.

Nada se borra físicamente: lo que se da de baja es baja lógica.

| Tipo | Casos | Registros a dar de baja |
|---|---|---|
| Factura cargada dos veces | 1 | 1 |
| Cargado en Cashflow y en Control | 73 | 75 |
| Movimiento suelto que repite una OP | 2 | 3 |
| Confirmar | 2 | a confirmar |

**78 casos. 79 registros a dar de baja por $46.730.982,77.**

> Corrección al reporte de conciliación del 17/12: ahí figuraban 106 pagos registrados dos veces. Al revisarlos uno por uno, 23 eran movimientos de Control que son el egreso de su propia OP (la OP apunta a ese movimiento), no duplicados. Quedan afuera de este listado.

## Factura cargada dos veces

La misma factura está cargada dos veces en Control (con el número escrito distinto), cada una con su OP. Se conserva una factura con su OP; la otra factura y su OP se dan de baja.

### Prieto Sabrina Soledad · $590.000,00 · 08/07/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0984 queda** | Control | 08/07/2026 | $590.000,00 | Factura C000200000004 | TRANSFERENCIA | GALICIA | sí |
| OP-0725 baja | Control | 08/07/2026 | $590.000,00 | Factura C00020000004 | TRANSFERENCIA | GALICIA | — |

- La misma factura está cargada dos veces en Control (Factura C000200000004 y Factura C00020000004), cada una con su OP. Dar de baja OP-0725 junto con su factura.
- Banco: 2 transferencias a Sabrina Soledad Prie el 08/07 por $545.000,00 + $45.000,00 = $590.000,00. Pagan una sola vez.

## Cargado en Cashflow y en Control

La compra está en Cashflow (módulo viejo) y otra vez en Control, cada una con su propia OP, y el banco muestra un solo pago. El saldo del proveedor se compensa (deuda doble y pago doble), pero los totales y la conciliación muestran el pago dos veces. Se conserva Control (factura + OP); la OP de Cashflow se da de baja **junto con su egreso de Cashflow**. Si se borra solo la OP, el proveedor queda con una deuda que no existe.

### Diciembre 2025

#### Black Horse Fuerzas S. R. L. · $5.671.760,15 · 30/12/2025

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0828 queda** | Control | 02/01/2026 | $5.671.760,15 | Factura A000600000077 | TRANSFERENCIA | GALICIA | sí |
| OP-0511 baja | Cashflow | 30/12/2025 | $5.671.760,15 | Egreso Cashflow #567 (ref. A677) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A000600000077) y en Cashflow (Egreso Cashflow #567 (ref. A677)), cada una con su OP. Dar de baja OP-0511 junto con el egreso de Cashflow #567: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 02/01 Trf Inmed Proveed a Black Horse Fuerzas por $5.671.760,00. Un solo débito.

### Enero 2026

#### Ampel · $984.000,00 · 02/01/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0791 queda** | Control | 02/01/2026 | $984.000,00 | Factura C000400000099 | TRANSFERENCIA | GALICIA | sí |
| OP-0515 baja | Cashflow | 02/01/2026 | $984.000,00 | Egreso Cashflow #569 (ref. C499) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000400000099) y en Cashflow (Egreso Cashflow #569 (ref. C499)), cada una con su OP. Dar de baja OP-0515 junto con el egreso de Cashflow #569: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 02/01 Trf Inmed Proveed a Apicella Miguel An por $984.000,00. Un solo débito.

#### Leon Cristian Gustavo · $685.190,00 · 02/01/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0789 queda** | Control | 02/01/2026 | $685.190,00 | Factura C000200000238 | TRANSFERENCIA | GALICIA | sí |
| OP-0514 baja | Cashflow | 02/01/2026 | $685.190,00 | Egreso Cashflow #568 (ref. C2238) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000238) y en Cashflow (Egreso Cashflow #568 (ref. C2238)), cada una con su OP. Dar de baja OP-0514 junto con el egreso de Cashflow #568: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 02/01 Trf Inmed Proveed a Cristian Gustavo Leo por $685.190,00. Un solo débito.

#### Moscoloni Fabiana Alejandra · $720.600,00 · 04/01/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0796 queda** | Control | 11/01/2026 | $720.600,00 | Factura C000100000510 | TRANSFERENCIA | GALICIA | sí |
| OP-0516 baja | Cashflow | 04/01/2026 | $720.600,00 | Egreso Cashflow #595 (ref. C1510) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000510) y en Cashflow (Egreso Cashflow #595 (ref. C1510)), cada una con su OP. Dar de baja OP-0516 junto con el egreso de Cashflow #595: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 12/01 Trf Inmed Proveed a Moscoloni Fabiana A por $720.600,00. Un solo débito.

#### Magan Martina · $952.000,00 · 05/01/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0794 queda** | Control | 11/01/2026 | $952.000,00 | Factura C000100000005 | TRANSFERENCIA | GALICIA | sí |
| OP-0517 baja | Cashflow | 05/01/2026 | $952.000,00 | Egreso Cashflow #592 (ref. C15) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000005) y en Cashflow (Egreso Cashflow #592 (ref. C15)), cada una con su OP. Dar de baja OP-0517 junto con el egreso de Cashflow #592: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 12/01 Trf Inmed Proveed a Martina Magan por $952.000,00. Un solo débito.

#### Sanchez Juana Esther · $10.850,00 · 05/01/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0795 queda** | Control | 11/01/2026 | $10.850,00 | Factura C000200000034 | TRANSFERENCIA | GALICIA | sí |
| OP-0518 baja | Cashflow | 05/01/2026 | $10.850,00 | Egreso Cashflow #593 (ref. C234) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000034) y en Cashflow (Egreso Cashflow #593 (ref. C234)), cada una con su OP. Dar de baja OP-0518 junto con el egreso de Cashflow #593: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 12/01 Trf Inmed Proveed a Juana Esther Sanchez por $10.850,00. Un solo débito.

#### Seba Hernan Luis · $75.000,00 · 07/01/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0798 queda** | Control | 13/01/2026 | $75.000,00 | Factura C000100000749 | TRANSFERENCIA | GALICIA | sí |
| OP-0519 baja | Cashflow | 07/01/2026 | $75.000,00 | Egreso Cashflow #596 (ref. C1749) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000749) y en Cashflow (Egreso Cashflow #596 (ref. C1749)), cada una con su OP. Dar de baja OP-0519 junto con el egreso de Cashflow #596: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 13/01 Trf Inmed Proveed a Hernan Luis Seba por $75.000,00. Un solo débito.

#### Ampel · $1.200.000,00 · 08/01/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0793 queda** | Control | 08/01/2026 | $1.200.000,00 | Factura C000400000100 | TRANSFERENCIA | GALICIA | sí |
| OP-0521 baja | Cashflow | 08/01/2026 | $1.200.000,00 | Egreso Cashflow #591 (ref. C4100) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000400000100) y en Cashflow (Egreso Cashflow #591 (ref. C4100)), cada una con su OP. Dar de baja OP-0521 junto con el egreso de Cashflow #591: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 08/01 Trf Inmed Proveed a Apicella Miguel An por $1.200.000,00. Un solo débito.

#### Sociedad Anonima Donomaq · $136.925,05 · 08/01/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0792 queda** | Control | 08/01/2026 | $136.925,05 | Factura A001200010493 | TRANSFERENCIA | GALICIA | sí |
| OP-0520 baja | Cashflow | 08/01/2026 | $136.925,05 | Egreso Cashflow #590 (ref. A1210493) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A001200010493) y en Cashflow (Egreso Cashflow #590 (ref. A1210493)), cada una con su OP. Dar de baja OP-0520 junto con el egreso de Cashflow #590: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 08/01 Trf Inmed Proveed a Sociedad Anonima Don por $136.925,00. Un solo débito.

#### Sixta Mabel Zorrilla Gonzalez · $122.650,00 · 10/01/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0797 queda** | Control | 13/01/2026 | $122.650,00 | Factura C000100000004 | TRANSFERENCIA | GALICIA | sí |
| OP-0522 baja | Cashflow | 10/01/2026 | $122.650,00 | Egreso Cashflow #594 (ref. C14) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000004) y en Cashflow (Egreso Cashflow #594 (ref. C14)), cada una con su OP. Dar de baja OP-0522 junto con el egreso de Cashflow #594: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 13/01 Trf Inmed Proveed a Sixta Mabel Zorrilla por $122.650,00. Un solo débito.

#### Casa Hutton S. A. U. · $180.684,61 · 14/01/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0802 queda** | Control | 14/01/2026 | $180.684,61 | Factura A002400056711 | TRANSFERENCIA | GALICIA | sí |
| OP-0525 baja | Cashflow | 14/01/2026 | $180.684,61 | Egreso Cashflow #597 (ref. A2456711) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A002400056711) y en Cashflow (Egreso Cashflow #597 (ref. A2456711)), cada una con su OP. Dar de baja OP-0525 junto con el egreso de Cashflow #597: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 13/01 Trf Inmed Proveed a Casa Hutton Sa Comer por $182.141,74. Un solo débito.

#### Leon Cristian Gustavo · $57.800,00 · 14/01/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0804 queda** | Control | 15/01/2026 | $57.800,00 | Factura C000200000239 | TRANSFERENCIA | GALICIA | sí |
| OP-0526 baja | Cashflow | 14/01/2026 | $57.800,00 | Egreso Cashflow #598 (ref. C2239) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000239) y en Cashflow (Egreso Cashflow #598 (ref. C2239)), cada una con su OP. Dar de baja OP-0526 junto con el egreso de Cashflow #598: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 15/01 Trf Inmed Proveed a CRISTIAN GUSTAVO LEO por $128.740,00. Un solo débito.

#### Leon Cristian Gustavo · $70.940,00 · 15/01/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0803 queda** | Control | 15/01/2026 | $70.940,00 | Factura C000200000241 | TRANSFERENCIA | GALICIA | sí |
| OP-0527 baja | Cashflow | 15/01/2026 | $70.940,00 | Egreso Cashflow #599 (ref. C2241) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000241) y en Cashflow (Egreso Cashflow #599 (ref. C2241)), cada una con su OP. Dar de baja OP-0527 junto con el egreso de Cashflow #599: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 15/01 Trf Inmed Proveed a CRISTIAN GUSTAVO LEO por $128.740,00. Un solo débito.

#### Ampel · $3.260.000,00 · 21/01/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0805 queda** | Control | 21/01/2026 | $3.260.000,00 | Factura C000400000101 | TRANSFERENCIA | GALICIA | sí |
| OP-0528 baja | Cashflow | 21/01/2026 | $3.260.000,00 | Egreso Cashflow #600 (ref. C4101) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000400000101) y en Cashflow (Egreso Cashflow #600 (ref. C4101)), cada una con su OP. Dar de baja OP-0528 junto con el egreso de Cashflow #600: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 21/01 Trf Inmed Proveed a APICELLA MIGUEL AN por $3.260.000,00. Un solo débito.

#### Perkut Ruben Oscar · $750.200,00 · 29/01/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0808 queda** | Control | 18/02/2026 | $750.200,00 | Factura A000200002390 | TRANSFERENCIA | GALICIA | sí |
| OP-0530 baja | Cashflow | 29/01/2026 | $750.200,00 | Egreso Cashflow #606 (ref. A22390) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A000200002390) y en Cashflow (Egreso Cashflow #606 (ref. A22390)), cada una con su OP. Dar de baja OP-0530 junto con el egreso de Cashflow #606: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 18/02 Trf Inmed Proveed a Ruben Oscar Perkut por $750.200,00. Un solo débito.

#### Leon Cristian Gustavo · $161.000,00 · 30/01/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0806 queda** | Control | 30/01/2026 | $161.000,00 | Factura C000200000244 | TRANSFERENCIA | GALICIA | sí |
| OP-0531 baja | Cashflow | 30/01/2026 | $161.000,00 | Egreso Cashflow #603 (ref. C2244) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000244) y en Cashflow (Egreso Cashflow #603 (ref. C2244)), cada una con su OP. Dar de baja OP-0531 junto con el egreso de Cashflow #603: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 30/01 Trf Inmed Proveed a Cristian Gustavo Leo por $161.000,00. Un solo débito.

#### Venialbo Alfonso Maximiliano · $842.430,40 · 30/01/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0807 queda** | Control | 31/01/2026 | $842.430,40 | Factura A000200000033 | TRANSFERENCIA | GALICIA | sí |
| OP-0532 baja | Cashflow | 30/01/2026 | $842.430,40 | Egreso Cashflow #604 (ref. A233) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A000200000033) y en Cashflow (Egreso Cashflow #604 (ref. A233)), cada una con su OP. Dar de baja OP-0532 junto con el egreso de Cashflow #604: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 30/01 Trf Inmed Proveed a Alfonso Maximiliano, por $842.430,40. Un solo débito.

### Febrero 2026

#### Moscoloni Fabiana Alejandra · $720.600,00 · 01/02/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0861 queda** | Control | 20/02/2026 | $720.600,00 | Factura C000100000522 | TRANSFERENCIA | GALICIA | sí |
| OP-0533 baja | Cashflow | 01/02/2026 | $720.600,00 | Egreso Cashflow #612 (ref. C1522) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000522) y en Cashflow (Egreso Cashflow #612 (ref. C1522)), cada una con su OP. Dar de baja OP-0533 junto con el egreso de Cashflow #612: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 20/02 Trf Inmed Proveed a Moscoloni Fabiana A por $720.600,00. Un solo débito.

#### Magan Martina · $997.500,00 · 02/02/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0853 queda** | Control | 11/02/2026 | $997.500,00 | Factura C000100000006 | TRANSFERENCIA | GALICIA | sí |
| OP-0534 baja | Cashflow | 02/02/2026 | $997.500,00 | Egreso Cashflow #607 (ref. C16) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000006) y en Cashflow (Egreso Cashflow #607 (ref. C16)), cada una con su OP. Dar de baja OP-0534 junto con el egreso de Cashflow #607: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 18/02 Trf Inmed Proveed a Martina Magan por $997.500,00. Un solo débito.

#### Ramayo Dasso Kevin Ezequiel · $150.000,00 · 05/02/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0857 queda** | Control | 19/02/2026 | $150.000,00 | Factura C000300000189 | TRANSFERENCIA | GALICIA | sí |
| OP-0536 baja | Cashflow | 05/02/2026 | $150.000,00 | Egreso Cashflow #608 (ref. C3189) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000300000189) y en Cashflow (Egreso Cashflow #608 (ref. C3189)), cada una con su OP. Dar de baja OP-0536 junto con el egreso de Cashflow #608: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 19/02 Trf Inmed Proveed a Kevin Ezequiel Ramay por $150.000,00. Un solo débito.

#### Rodino Guillermo Jorge · $1.680.000,00 · 06/02/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0852 queda** | Control | 11/02/2026 | $1.680.000,00 | Factura C000100000384 | TRANSFERENCIA | GALICIA | sí |
| OP-0537 baja | Cashflow | 06/02/2026 | $1.680.000,00 | Egreso Cashflow #610 (ref. C1384) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000384) y en Cashflow (Egreso Cashflow #610 (ref. C1384)), cada una con su OP. Dar de baja OP-0537 junto con el egreso de Cashflow #610: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 18/02 Trf Inmed Proveed a Guillermo Rodino por $1.680.000,00. Un solo débito.

#### Bonanno Fabiana Blanca · $60.000,00 · 09/02/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0856 queda** | Control | 18/02/2026 | $60.000,00 | Factura C000400000409 | TRANSFERENCIA | GALICIA | sí |
| OP-0538 baja | Cashflow | 09/02/2026 | $60.000,00 | Egreso Cashflow #613 (ref. C4409) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000400000409) y en Cashflow (Egreso Cashflow #613 (ref. C4409)), cada una con su OP. Dar de baja OP-0538 junto con el egreso de Cashflow #613: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 18/02 Trf Inmed Proveed a Bonanno Fabiana Blan por $60.000,00. Un solo débito.

#### Sixta Mabel Zorrilla Gonzalez · $26.400,00 · 10/02/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0860 queda** | Control | 20/02/2026 | $26.400,00 | Factura C000100000005 | TRANSFERENCIA | GALICIA | sí |
| OP-0540 baja | Cashflow | 10/02/2026 | $26.400,00 | Egreso Cashflow #609 (ref. C15) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000005) y en Cashflow (Egreso Cashflow #609 (ref. C15)), cada una con su OP. Dar de baja OP-0540 junto con el egreso de Cashflow #609: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 20/02 Trf Inmed Proveed a Sixta Mabel Zorrilla por $26.400,00. Un solo débito.

#### Dardas Pedro Nicolas · $47.000,00 · 18/02/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0862 queda** | Control | 20/02/2026 | $47.000,00 | Factura C000300003631 | TRANSFERENCIA | GALICIA | sí |
| OP-0541 baja | Cashflow | 18/02/2026 | $47.000,00 | Egreso Cashflow #614 (ref. C33631) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000300003631) y en Cashflow (Egreso Cashflow #614 (ref. C33631)), cada una con su OP. Dar de baja OP-0541 junto con el egreso de Cashflow #614: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 20/02 Trf Inmed Proveed a Dardas Pedro Nicolas por $47.000,00. Un solo débito.

#### Corporacion Medica · $443.284,48 · 26/02/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0866 queda** | Control | 27/02/2026 | $443.284,48 | Factura A000300069820 | TRANSFERENCIA | GALICIA | sí |
| OP-0545 baja | Cashflow | 26/02/2026 | $443.284,48 | Egreso Cashflow #615 (ref. A369820) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A000300069820) y en Cashflow (Egreso Cashflow #615 (ref. A369820)), cada una con su OP. Dar de baja OP-0545 junto con el egreso de Cashflow #615: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 27/02 Trf Inmed Proveed a Corporacion Medica L por $443.284,48. Un solo débito.

#### Perkut Ruben Oscar · $145.200,00 · 27/02/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0878 queda** | Control | 12/03/2026 | $145.200,00 | Factura A000200002401 | TRANSFERENCIA | GALICIA | sí |
| OP-0547 baja | Cashflow | 27/02/2026 | $145.200,00 | Egreso Cashflow #636 (ref. A22401) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A000200002401) y en Cashflow (Egreso Cashflow #636 (ref. A22401)), cada una con su OP. Dar de baja OP-0547 junto con el egreso de Cashflow #636: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 12/03 Trf Inmed Proveed a Ruben Oscar Perkut por $145.200,00. Un solo débito.

### Marzo 2026

#### Moscoloni Fabiana Alejandra · $780.000,00 · 01/03/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0881 queda** | Control | 12/03/2026 | $780.000,00 | Factura C000100000531 | TRANSFERENCIA | GALICIA | sí |
| OP-0548 baja | Cashflow | 01/03/2026 | $780.000,00 | Egreso Cashflow #635 (ref. C1531) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000531) y en Cashflow (Egreso Cashflow #635 (ref. C1531)), cada una con su OP. Dar de baja OP-0548 junto con el egreso de Cashflow #635: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 12/03 Trf Inmed Proveed a Moscoloni Fabiana A por $780.000,00. Un solo débito.

#### Cajas Mil · $245.906,48 · 02/03/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0870 queda** | Control | 03/03/2026 | $245.906,48 | Factura A000200020296 | TRANSFERENCIA | GALICIA | sí |
| OP-0549 baja | Cashflow | 02/03/2026 | $245.906,48 | Egreso Cashflow #617 (ref. A220296) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A000200020296) y en Cashflow (Egreso Cashflow #617 (ref. A220296)), cada una con su OP. Dar de baja OP-0549 junto con el egreso de Cashflow #617: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 02/03 Trf Inmed Proveed a Enrique Ariel Casati por $245.906,00. Un solo débito.

#### Seba Hernan Luis · $77.000,00 · 03/03/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0879 queda** | Control | 12/03/2026 | $77.000,00 | Factura C000100000763 | TRANSFERENCIA | GALICIA | sí |
| OP-0550 baja | Cashflow | 03/03/2026 | $77.000,00 | Egreso Cashflow #637 (ref. A1763) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000763) y en Cashflow (Egreso Cashflow #637 (ref. A1763)), cada una con su OP. Dar de baja OP-0550 junto con el egreso de Cashflow #637: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 12/03 Trf Inmed Proveed a Hernan Luis Seba por $77.000,00. Un solo débito.

#### Leon Cristian Gustavo · $964.755,00 · 05/03/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0871 queda** | Control | 09/03/2026 | $964.755,00 | Factura C000200000248 | TRANSFERENCIA | GALICIA | sí |
| OP-0551 baja | Cashflow | 05/03/2026 | $964.755,00 | Egreso Cashflow #638 (ref. C2248) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000248) y en Cashflow (Egreso Cashflow #638 (ref. C2248)), cada una con su OP. Dar de baja OP-0551 junto con el egreso de Cashflow #638: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 09/03 Trf Inmed Proveed a Cristian Gustavo Leo por $964.755,00. Un solo débito.

#### Leon Cristian Gustavo · $64.000,00 · 11/03/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0880 queda** | Control | 12/03/2026 | $64.000,00 | Factura C000200000250 | TRANSFERENCIA | GALICIA | sí |
| OP-0554 baja | Cashflow | 11/03/2026 | $64.000,00 | Egreso Cashflow #639 (ref. C2250) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000250) y en Cashflow (Egreso Cashflow #639 (ref. C2250)), cada una con su OP. Dar de baja OP-0554 junto con el egreso de Cashflow #639: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 12/03 Trf Inmed Proveed a Cristian Gustavo Leo por $64.000,00. Un solo débito.

#### Venialbo Alfonso Maximiliano · $364.455,00 · 13/03/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0882 queda** | Control | 13/03/2026 | $364.455,00 | Factura A000200000034 | TRANSFERENCIA | GALICIA | sí |
| OP-0555 baja | Cashflow | 13/03/2026 | $364.455,00 | Egreso Cashflow #634 (ref. A234) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A000200000034) y en Cashflow (Egreso Cashflow #634 (ref. A234)), cada una con su OP. Dar de baja OP-0555 junto con el egreso de Cashflow #634: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 13/03 Trf Inmed Proveed a Alfonso Maximiliano, por $364.455,00. Un solo débito.

#### Leon Cristian Gustavo · $163.530,00 · 17/03/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0886 queda** | Control | 18/03/2026 | $163.530,00 | Factura C000200000251 | TRANSFERENCIA | GALICIA | sí |
| OP-0556 baja | Cashflow | 17/03/2026 | $163.530,00 | Egreso Cashflow #633 (ref. A2251) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000251) y en Cashflow (Egreso Cashflow #633 (ref. A2251)), cada una con su OP. Dar de baja OP-0556 junto con el egreso de Cashflow #633: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 18/03 Trf Inmed Proveed a CRISTIAN GUSTAVO LEO por $163.503,00. Un solo débito.

#### Dardas Pedro Nicolas · $45.000,00 · 18/03/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0890 queda** | Control | 26/03/2026 | $45.000,00 | Factura C000300003742 | TRANSFERENCIA | GALICIA | sí |
| OP-0557 baja | Cashflow | 18/03/2026 | $45.000,00 | Egreso Cashflow #665 (ref. C33742) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000300003742) y en Cashflow (Egreso Cashflow #665 (ref. C33742)), cada una con su OP. Dar de baja OP-0557 junto con el egreso de Cashflow #665: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 26/03 Trf Inmed Proveed a Dardas Pedro Nicolas por $45.000,00. Un solo débito.

#### Lillo Maria Nelly · $684.000,00 · 27/03/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0894 queda** | Control | 27/03/2026 | $684.000,00 | Factura C000100000001 | TRANSFERENCIA | GALICIA | sí |
| OP-0559 baja | Cashflow | 06/04/2026 | $684.000,00 | Egreso Cashflow #732 (ref. C11) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000001) y en Cashflow (Egreso Cashflow #732 (ref. C11)), cada una con su OP. Dar de baja OP-0559 junto con el egreso de Cashflow #732: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 27/03 Trf Inmed Proveed a Lillo Maria Nelly por $684.000,00. Un solo débito.

### Abril 2026

#### Moscoloni Fabiana Alejandra · $780.000,00 · 04/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0914 queda** | Control | 10/04/2026 | $780.000,00 | Factura C000100000543 | TRANSFERENCIA | GALICIA | sí |
| OP-0558 baja | Cashflow | 04/04/2026 | $780.000,00 | Egreso Cashflow #731 (ref. C1543) | TRANSFERENCIA | GALICIA | — |
| Mov. #36 baja | Control (movimiento suelto) | 10/04/2026 | $780.000,00 | FABIANA CONTADORA | — | — | — |

- La compra está en Control (Factura C000100000543) y en Cashflow (Egreso Cashflow #731 (ref. C1543)), cada una con su OP. Dar de baja OP-0558 junto con el egreso de Cashflow #731: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Mov. #36 es un movimiento de Control cargado a mano que repite OP-0914 (no tiene banco: hoy suma en el saldo "sin asignar"). Pasar a OP-0914 lo que solo tenga Mov. #36 (descripción, adjunto) y darlo de baja.
- Banco: 10/04 Trf Inmed Proveed a Moscoloni Fabiana A por $780.000,00. Un solo débito.

#### Venialbo Alfonso Maximiliano · $658.845,00 · 06/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0908 queda** | Control | 07/04/2026 | $658.845,00 | Factura A000200000036 | TRANSFERENCIA | GALICIA | sí |
| OP-0560 baja | Cashflow | 06/04/2026 | $658.845,00 | Egreso Cashflow #735 (ref. A236) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A000200000036) y en Cashflow (Egreso Cashflow #735 (ref. A236)), cada una con su OP. Dar de baja OP-0560 junto con el egreso de Cashflow #735: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 07/04 Trf Inmed Proveed a Alfonso Maximiliano, por $658.845,00. Un solo débito.

#### Vilchez Yamunaque Juan Mercedes · $202.002,00 · 07/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0909 queda** | Control | 07/04/2026 | $202.002,00 | Factura A000400001560 | TRANSFERENCIA | GALICIA | sí |
| OP-0561 baja | Cashflow | 07/04/2026 | $202.002,24 | Egreso Cashflow #669 (ref. A41560) | TRANSFERENCIA | GALICIA | — |
| OP-0565 baja | Cashflow | 07/04/2026 | $202.002,24 | Egreso Cashflow #734 (ref. A41560) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A000400001560) y en Cashflow (Egreso Cashflow #669 (ref. A41560)), cada una con su OP. Dar de baja OP-0561 junto con el egreso de Cashflow #669: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- La compra está en Control (Factura A000400001560) y en Cashflow (Egreso Cashflow #734 (ref. A41560)), cada una con su OP. Dar de baja OP-0565 junto con el egreso de Cashflow #734: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Importes distintos: $ 202,002.00 / $ 202,002.24. El banco manda.
- Banco: 07/04 Trf Inmed Proveed a Juan Mercedes Vilche por $202.002,24. Un solo débito.

#### Lillo Maria Nelly · $294.000,00 · 08/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0911 queda** | Control | 09/04/2026 | $294.000,00 | Factura C000100000002 | TRANSFERENCIA | GALICIA | sí |
| OP-0566 baja | Cashflow | 08/04/2026 | $294.000,00 | Egreso Cashflow #733 (ref. C12) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000002) y en Cashflow (Egreso Cashflow #733 (ref. C12)), cada una con su OP. Dar de baja OP-0566 junto con el egreso de Cashflow #733: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 09/04 Trf Inmed Proveed a Lillo Maria Nelly por $294.000,00. Un solo débito.

#### Estigarribia Lopez Fabio Raul · $892.500,00 · 10/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0915 queda** | Control | 10/04/2026 | $892.500,00 | Factura C000200000125 | TRANSFERENCIA | GALICIA | sí |
| OP-0567 baja | Cashflow | 10/04/2026 | $892.500,00 | Egreso Cashflow #729 (ref. C2125) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000125) y en Cashflow (Egreso Cashflow #729 (ref. C2125)), cada una con su OP. Dar de baja OP-0567 junto con el egreso de Cashflow #729: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 10/04 Trf Inmed Proveed a Estigarribia Lopez F por $892.500,00. Un solo débito.

#### Leon Cristian Gustavo · $227.090,00 · 15/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0916 queda** | Control | 16/04/2026 | $227.090,00 | Factura C000200000254 | TRANSFERENCIA | GALICIA | sí |
| OP-0568 baja | Cashflow | 15/04/2026 | $227.090,00 | Egreso Cashflow #730 (ref. C2254) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000254) y en Cashflow (Egreso Cashflow #730 (ref. C2254)), cada una con su OP. Dar de baja OP-0568 junto con el egreso de Cashflow #730: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 16/04 Trf Inmed Proveed a CRISTIAN GUSTAVO LEO por $227.090,00. Un solo débito.

#### Dardas Pedro Nicolas · $49.800,00 · 16/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0917 queda** | Control | 16/04/2026 | $49.800,00 | Factura A000300003869 | TRANSFERENCIA | GALICIA | sí |
| OP-0569 baja | Cashflow | 16/04/2026 | $49.800,00 | Egreso Cashflow #728 (ref. C33869) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A000300003869) y en Cashflow (Egreso Cashflow #728 (ref. C33869)), cada una con su OP. Dar de baja OP-0569 junto con el egreso de Cashflow #728: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 16/04 Trf Inmed Proveed a DARDAS PEDRO NICOLAS por $49.800,00. Un solo débito.

#### Calvo Felix · $385.000,00 · 17/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0927 queda** | Control | 24/04/2026 | $385.000,00 | Factura C000200000272 | TRANSFERENCIA | GALICIA | sí |
| OP-0570 baja | Cashflow | 17/04/2026 | $385.000,00 | Egreso Cashflow #715 (ref. C2272) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000272) y en Cashflow (Egreso Cashflow #715 (ref. C2272)), cada una con su OP. Dar de baja OP-0570 junto con el egreso de Cashflow #715: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 24/04 Trf Inmed Proveed a Calvo Felix por $385.000,00. Un solo débito.

#### Lillo Maria Nelly · $204.000,00 · 17/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0918 queda** | Control | 17/04/2026 | $204.000,00 | Factura C000100000003 | TRANSFERENCIA | GALICIA | sí |
| OP-0571 baja | Cashflow | 17/04/2026 | $204.000,00 | Egreso Cashflow #727 (ref. C13) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000003) y en Cashflow (Egreso Cashflow #727 (ref. C13)), cada una con su OP. Dar de baja OP-0571 junto con el egreso de Cashflow #727: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 17/04 Trf Inmed Proveed a Lillo Maria Nelly por $204.000,00. Un solo débito.

#### Leon Cristian Gustavo · $212.550,00 · 20/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0919 queda** | Control | 20/04/2026 | $212.550,00 | Factura C000200000257 | TRANSFERENCIA | GALICIA | sí |
| OP-0572 baja | Cashflow | 20/04/2026 | $212.550,00 | Egreso Cashflow #726 (ref. C2257) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000257) y en Cashflow (Egreso Cashflow #726 (ref. C2257)), cada una con su OP. Dar de baja OP-0572 junto con el egreso de Cashflow #726: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 20/04 Trf Inmed Proveed a CRISTIAN GUSTAVO LEO por $212.550,00. Un solo débito.

#### Luis Alberto Messana · $250.000,00 · 20/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0585 queda** | Control | 20/04/2026 | $250.000,00 | Factura C000100000144 | TRANSFERENCIA | GALICIA | — |
| OP-0584 baja | Cashflow | 30/04/2026 | $250.000,00 | Egreso Cashflow #738 (ref. C1144) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000144) y en Cashflow (Egreso Cashflow #738 (ref. C1144)), cada una con su OP. Dar de baja OP-0584 junto con el egreso de Cashflow #738: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 20/04 Trf Inmed Proveed a Luis Alberto Messana por $490.000,00. Un solo débito.

#### Casa Ruere S A I C F · $32.524,80 · 21/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0922 queda** | Control | 21/04/2026 | $32.524,80 | Factura A00130003987 | TRANSFERENCIA | GALICIA | sí |
| OP-0574 baja | Cashflow | 21/04/2026 | $32.524,80 | Egreso Cashflow #723 (ref. A133987) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A00130003987) y en Cashflow (Egreso Cashflow #723 (ref. A133987)), cada una con su OP. Dar de baja OP-0574 junto con el egreso de Cashflow #723: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 21/04 Trf Inmed Proveed a Casa Ruere s a i c f por $32.524,80. Un solo débito.

#### Leon Cristian Gustavo · $90.800,00 · 21/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0923 queda** | Control | 21/04/2026 | $90.800,00 | Factura C000200000258 | TRANSFERENCIA | GALICIA | sí |
| OP-0576 baja | Cashflow | 21/04/2026 | $90.800,00 | Egreso Cashflow #725 (ref. C2258) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000258) y en Cashflow (Egreso Cashflow #725 (ref. C2258)), cada una con su OP. Dar de baja OP-0576 junto con el egreso de Cashflow #725: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 21/04 Trf Inmed Proveed a CRISTIAN GUSTAVO LEO por $90.800,00. Un solo débito.

#### Libreria San Luis Srl · $164.779,99 · 21/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0921 queda** | Control | 21/04/2026 | $164.779,99 | Factura A005300014289 | TRANSFERENCIA | GALICIA | sí |
| OP-0575 baja | Cashflow | 21/04/2026 | $164.780,00 | Egreso Cashflow #724 (ref. A5314289) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A005300014289) y en Cashflow (Egreso Cashflow #724 (ref. A5314289)), cada una con su OP. Dar de baja OP-0575 junto con el egreso de Cashflow #724: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Importes distintos: $ 164,779.99 / $ 164,780.00. El banco manda.
- Banco: 21/04 Trf Inmed Proveed a Libreria San Luis Sr por $164.780,00. Un solo débito.

#### Sociedad Anonima Donomaq · $102.397,33 · 21/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0937 queda** | Control | 21/04/2026 | $102.397,33 | Factura A001200010993 | TRANSFERENCIA | GALICIA | sí |
| OP-0573 baja | Cashflow | 21/04/2026 | $102.397,33 | Egreso Cashflow #722 (ref. A1210993) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A001200010993) y en Cashflow (Egreso Cashflow #722 (ref. A1210993)), cada una con su OP. Dar de baja OP-0573 junto con el egreso de Cashflow #722: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 21/04 Trf Inmed Proveed a SOCIEDAD ANONIMA DON por $102.397,33. Un solo débito.

#### Venialbo Alfonso Maximiliano · $514.990,00 · 22/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0928 queda** | Control | 24/04/2026 | $514.990,00 | Factura A000200000037 | TRANSFERENCIA | GALICIA | sí |
| OP-0577 baja | Cashflow | 22/04/2026 | $514.990,00 | Egreso Cashflow #714 (ref. A237) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A000200000037) y en Cashflow (Egreso Cashflow #714 (ref. A237)), cada una con su OP. Dar de baja OP-0577 junto con el egreso de Cashflow #714: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 24/04 Trf Inmed Proveed a Alfonso Maximiliano, por $514.990,00. Un solo débito.

#### Botonera Unión S.A. · $309.911,00 · 23/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0930 queda** | Control | 24/04/2026 | $309.911,00 | Factura A000300183226 | TRANSFERENCIA | GALICIA | sí |
| OP-0578 baja | Cashflow | 23/04/2026 | $309.911,00 | Egreso Cashflow #711 (ref. A3183226) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A000300183226) y en Cashflow (Egreso Cashflow #711 (ref. A3183226)), cada una con su OP. Dar de baja OP-0578 junto con el egreso de Cashflow #711: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 24/04 Trf Inmed Proveed a Botonera Union Sa por $309.911,00. Un solo débito.

#### Leon Cristian Gustavo · $68.000,00 · 23/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0929 queda** | Control | 24/04/2026 | $68.000,00 | Factura C000200000259 | TRANSFERENCIA | GALICIA | sí |
| OP-0579 baja | Cashflow | 23/04/2026 | $68.000,00 | Egreso Cashflow #713 (ref. C2259) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000259) y en Cashflow (Egreso Cashflow #713 (ref. C2259)), cada una con su OP. Dar de baja OP-0579 junto con el egreso de Cashflow #713: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 24/04 Trf Inmed Proveed a Cristian Gustavo Leo por $68.000,00. Un solo débito.

#### Leon Cristian Gustavo · $25.460,00 · 24/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0931 queda** | Control | 29/04/2026 | $25.460,00 | Factura C000200000260 | TRANSFERENCIA | GALICIA | sí |
| OP-0580 baja | Cashflow | 24/04/2026 | $25.460,00 | Egreso Cashflow #712 (ref. C2260) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000260) y en Cashflow (Egreso Cashflow #712 (ref. C2260)), cada una con su OP. Dar de baja OP-0580 junto con el egreso de Cashflow #712: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 29/04 Trf Inmed Proveed a CRISTIAN GUSTAVO LEO por $25.460,00. Un solo débito.

#### Blaiotta Pablo Jose · $1.500.000,00 · 27/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0924 queda** | Control | 27/04/2026 | $1.500.000,00 | Factura A000200000094 | CHEQUE N° 96741 | GALICIA | sí |
| OP-0562 baja | Cashflow | 27/04/2026 | $1.500.000,00 | Egreso Cashflow #719 (ref. A294) | CHEQUE N° 33396741 | GALICIA | — |

- La compra está en Control (Factura A000200000094) y en Cashflow (Egreso Cashflow #719 (ref. A294)), cada una con su OP. Dar de baja OP-0562 junto con el egreso de Cashflow #719: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: no se encontró el débito de ninguno de los registros en el período.

#### Leon Cristian Gustavo · $38.950,00 · 28/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0933 queda** | Control | 30/04/2026 | $38.950,00 | Factura C000200000026 | TRANSFERENCIA | GALICIA | sí |
| OP-0581 baja | Cashflow | 28/04/2026 | $38.950,00 | Egreso Cashflow #736 (ref. C2262) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000026) y en Cashflow (Egreso Cashflow #736 (ref. C2262)), cada una con su OP. Dar de baja OP-0581 junto con el egreso de Cashflow #736: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 30/04 Trf Inmed Proveed a Cristian Gustavo Leo por $38.950,00. Un solo débito.

#### Culquicondor Saldaña Alfredo · $950.000,00 · 29/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0935 queda** | Control | 30/04/2026 | $950.000,00 | Factura C000300000029 | TRANSFERENCIA | GALICIA | sí |
| OP-0582 baja | Cashflow | 29/04/2026 | $950.000,00 | Egreso Cashflow #739 (ref. C329) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000300000029) y en Cashflow (Egreso Cashflow #739 (ref. C329)), cada una con su OP. Dar de baja OP-0582 junto con el egreso de Cashflow #739: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 30/04 Trf Inmed Proveed a Alfredo,culquicondor por $950.000,00. Un solo débito.

#### Blaiotta Pablo Jose · $969.560,00 · 30/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0889 queda** | Control | 30/04/2026 | $969.560,00 | Factura A000200000093 | CHEQUE N° 33396740 | GALICIA | — |
| OP-0544 baja | Cashflow | 30/04/2026 | $969.569,00 | Egreso Cashflow #718 (ref. A293) | CHEQUE N° 33396740 | GALICIA | — |

- La compra está en Control (Factura A000200000093) y en Cashflow (Egreso Cashflow #718 (ref. A293)), cada una con su OP. Dar de baja OP-0544 junto con el egreso de Cashflow #718: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Importes distintos: $ 969,560.00 / $ 969,569.00. El banco manda.
- Banco: 06/05 Cheque 48 Hs. Nro. 33396740 por $969.560,00. Un solo débito.

#### Messana Claudia Marcela · $2.189.320,00 · 30/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0932 queda** | Control | 30/04/2026 | $2.189.320,00 | Factura A000100000167 | TRANSFERENCIA | GALICIA | sí |
| OP-0583 baja | Cashflow | 30/04/2026 | $2.189.320,00 | Egreso Cashflow #737 (ref. A1167) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A000100000167) y en Cashflow (Egreso Cashflow #737 (ref. A1167)), cada una con su OP. Dar de baja OP-0583 junto con el egreso de Cashflow #737: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 30/04 Trf Inmed Proveed a Strugulski Ivan Levi por $2.189.320,00. Un solo débito.

### Mayo 2026

#### Seba Hernan Luis · $87.999,99 · 04/05/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0587 queda** | Control | 04/05/2026 | $87.999,99 | Factura C000100000773 | TRANSFERENCIA | GALICIA | — |
| OP-0586 baja | Cashflow | 04/05/2026 | $88.000,00 | Egreso Cashflow #742 (ref. C1773) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000773) y en Cashflow (Egreso Cashflow #742 (ref. C1773)), cada una con su OP. Dar de baja OP-0586 junto con el egreso de Cashflow #742: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Importes distintos: $ 87,999.99 / $ 88,000.00. El banco manda.
- Banco: 11/05 Trf Inmed Proveed a Hernan Luis Seba por $192.500,00. Un solo débito.

#### Calvo Felix · $260.000,00 · 05/05/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0589 queda** | Control | 05/05/2026 | $260.000,00 | Factura C000200000274 | TRANSFERENCIA | GALICIA | — |
| OP-0588 baja | Cashflow | 05/05/2026 | $260.000,00 | Egreso Cashflow #748 (ref. C2274) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000274) y en Cashflow (Egreso Cashflow #748 (ref. C2274)), cada una con su OP. Dar de baja OP-0588 junto con el egreso de Cashflow #748: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 15/05 Trf Inmed Proveed a Calvo Felix por $260.000,00. Un solo débito.

#### Leon Cristian Gustavo · $47.210,00 · 08/05/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0595 queda** | Control | 08/05/2026 | $47.210,00 | Factura C000200000264 | TRANSFERENCIA | GALICIA | — |
| OP-0594 baja | Cashflow | 08/05/2026 | $47.210,00 | Egreso Cashflow #740 (ref. C2264) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000264) y en Cashflow (Egreso Cashflow #740 (ref. C2264)), cada una con su OP. Dar de baja OP-0594 junto con el egreso de Cashflow #740: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 08/05 Trf Inmed Proveed a Cristian Gustavo Leo por $47.210,00. Un solo débito.

#### Ferreira Vega Digna · $396.000,00 · 11/05/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0597 queda** | Control | 11/05/2026 | $396.000,00 | Factura C000100000003 | TRANSFERENCIA | GALICIA | — |
| OP-0596 baja | Cashflow | 11/05/2026 | $396.000,00 | Egreso Cashflow #745 (ref. C13) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000003) y en Cashflow (Egreso Cashflow #745 (ref. C13)), cada una con su OP. Dar de baja OP-0596 junto con el egreso de Cashflow #745: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 15/05 Trf Inmed Proveed a Digna Ferreira Vega por $396.000,00. Un solo débito.

#### Lillo Maria Nelly · $282.000,00 · 13/05/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0599 queda** | Control | 13/05/2026 | $282.000,00 | Factura C000100000004 | TRANSFERENCIA | GALICIA | — |
| OP-0598 baja | Cashflow | 13/05/2026 | $282.000,00 | Egreso Cashflow #743 (ref. C14) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000004) y en Cashflow (Egreso Cashflow #743 (ref. C14)), cada una con su OP. Dar de baja OP-0598 junto con el egreso de Cashflow #743: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 08/05 Trf Inmed Proveed a Lillo Maria Nelly por $282.000,00. Un solo débito.

#### Lopez Patricia Elizabeth · $527.000,00 · 14/05/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0604 queda** | Control | 14/05/2026 | $527.000,00 | Factura C000100000001 | TRANSFERENCIA | GALICIA | — |
| OP-0602 baja | Cashflow | 14/05/2026 | $527.000,00 | Egreso Cashflow #746 (ref. C11) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000001) y en Cashflow (Egreso Cashflow #746 (ref. C11)), cada una con su OP. Dar de baja OP-0602 junto con el egreso de Cashflow #746: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 15/05 Trf Inmed Proveed a Patricia,lopez por $527.000,00. Un solo débito.

#### Blaiotta Pablo Jose · $1.500.000,00 · 15/05/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0925 queda** | Control | 15/05/2026 | $1.500.000,00 | Factura A000200000094 | CHEQUE N° 96742 | GALICIA | sí |
| OP-0563 baja | Cashflow | 15/05/2026 | $1.500.000,00 | Egreso Cashflow #720 (ref. A294) | CHEQUE N° 33396742 | GALICIA | — |

- La compra está en Control (Factura A000200000094) y en Cashflow (Egreso Cashflow #720 (ref. A294)), cada una con su OP. Dar de baja OP-0563 junto con el egreso de Cashflow #720: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 15/05 Cheque Galicia Nro. 33396742 por $1.500.000,00. Un solo débito.

#### Leon Cristian Gustavo · $73.920,00 · 15/05/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0607 queda** | Control | 15/05/2026 | $73.920,00 | Factura A000200000268 | TRANSFERENCIA | GALICIA | — |
| OP-0605 baja | Cashflow | 15/05/2026 | $73.920,00 | Egreso Cashflow #747 (ref. C2268) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A000200000268) y en Cashflow (Egreso Cashflow #747 (ref. C2268)), cada una con su OP. Dar de baja OP-0605 junto con el egreso de Cashflow #747: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 15/05 Trf Inmed Proveed a Cristian Gustavo Leo por $73.920,00. Un solo débito.

#### Ferreira Vega Digna · $192.000,00 · 19/05/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0611 queda** | Control | 19/05/2026 | $192.000,00 | Factura C000100000004 | TRANSFERENCIA | GALICIA | — |
| OP-0609 baja | Cashflow | 19/05/2026 | $192.000,00 | Egreso Cashflow #751 (ref. C14) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000004) y en Cashflow (Egreso Cashflow #751 (ref. C14)), cada una con su OP. Dar de baja OP-0609 junto con el egreso de Cashflow #751: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 21/05 Trf Inmed Proveed a Digna Ferreira Vega por $192.000,00. Un solo débito.

#### Lillo Maria Nelly · $264.000,00 · 19/05/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0610 queda** | Control | 19/05/2026 | $264.000,00 | Factura C000100000005 | TRANSFERENCIA | GALICIA | — |
| OP-0608 baja | Cashflow | 19/05/2026 | $264.000,00 | Egreso Cashflow #750 (ref. C15) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000100000005) y en Cashflow (Egreso Cashflow #750 (ref. C15)), cada una con su OP. Dar de baja OP-0608 junto con el egreso de Cashflow #750: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 19/05 Trf Inmed Proveed a Lillo Maria Nelly por $264.000,00. Un solo débito.

#### Leon Cristian Gustavo · $41.440,00 · 21/05/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0613 queda** | Control | 21/05/2026 | $41.440,00 | Factura A000200000271 | TRANSFERENCIA | GALICIA | — |
| OP-0612 baja | Cashflow | 21/05/2026 | $41.440,00 | Egreso Cashflow #753 (ref. C2271) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A000200000271) y en Cashflow (Egreso Cashflow #753 (ref. C2271)), cada una con su OP. Dar de baja OP-0612 junto con el egreso de Cashflow #753: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 22/05 Trf Inmed Proveed a CRISTIAN GUSTAVO LEO por $124.480,00. Un solo débito.

#### Blaiotta Pablo Jose · $1.521.720,00 · 22/05/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0926 queda** | Control | 22/05/2026 | $1.521.720,00 | Factura A000200000094 | CHEQUE N° 96743 | GALICIA | sí |
| OP-0564 baja | Cashflow | 22/05/2026 | $1.521.719,99 | Egreso Cashflow #721 (ref. A294) | CHEQUE N° 33396743 | GALICIA | — |

- La compra está en Control (Factura A000200000094) y en Cashflow (Egreso Cashflow #721 (ref. A294)), cada una con su OP. Dar de baja OP-0564 junto con el egreso de Cashflow #721: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Importes distintos: $ 1,521,719.99 / $ 1,521,720.00. El banco manda.
- Banco: 08/06 Cheque 48 Hs. Nro. 33396743 por $1.521.720,00. Un solo débito.

#### Leon Cristian Gustavo · $83.040,00 · 22/05/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0617 queda** | Control | 22/05/2026 | $83.040,00 | Factura C000200000272 | TRANSFERENCIA | GALICIA | — |
| OP-0614 baja | Cashflow | 22/05/2026 | $83.040,00 | Egreso Cashflow #752 (ref. C2272) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura C000200000272) y en Cashflow (Egreso Cashflow #752 (ref. C2272)), cada una con su OP. Dar de baja OP-0614 junto con el egreso de Cashflow #752: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Banco: 22/05 Trf Inmed Proveed a CRISTIAN GUSTAVO LEO por $124.480,00. Un solo débito.

#### Lopez Patricia Elizabeth · $229.499,99 · 22/05/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0616 queda** | Control | 22/05/2026 | $229.499,99 | Factura A000100000002 | TRANSFERENCIA | GALICIA | — |
| OP-0615 baja | Cashflow | 22/05/2026 | $229.500,00 | Egreso Cashflow #754 (ref. C12) | TRANSFERENCIA | GALICIA | — |

- La compra está en Control (Factura A000100000002) y en Cashflow (Egreso Cashflow #754 (ref. C12)), cada una con su OP. Dar de baja OP-0615 junto con el egreso de Cashflow #754: si se borra solo la OP, el proveedor queda con una deuda que no existe.
- Importes distintos: $ 229,499.99 / $ 229,500.00. El banco manda.
- Banco: 22/05 Trf Inmed Proveed a PATRICIA,LOPEZ por $229.500,00. Un solo débito.

## Movimiento suelto que repite una OP

Además de la OP hay un movimiento de Control cargado a mano por el mismo pago. Se conserva la OP; el movimiento suelto se da de baja después de pasarle a la OP lo que solo tenga él (descripción, adjunto).

### Blaiotta Pablo Jose · $1.500.000,00 · 20/04/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0888 queda** | Control | 20/04/2026 | $1.500.000,00 | Factura A000200000093 | CHEQUE N° 33396739 | GALICIA | — |
| Mov. #65 baja | Control (movimiento suelto) | 22/04/2026 | $1.500.000,00 | CHEQUE 33396739 | — | — | — |
| Mov. #39 baja | Control (movimiento suelto) | 20/04/2026 | $1.500.000,00 | PABLO BLAIOTTA | — | — | — |

- Mov. #65 es un movimiento de Control cargado a mano que repite OP-0888 (no tiene banco: hoy suma en el saldo "sin asignar"). Pasar a OP-0888 lo que solo tenga Mov. #65 (descripción, adjunto) y darlo de baja.
- Mov. #39 es un movimiento de Control cargado a mano que repite OP-0888 (no tiene banco: hoy suma en el saldo "sin asignar"). Pasar a OP-0888 lo que solo tenga Mov. #39 (descripción, adjunto) y darlo de baja.
- Banco: 22/04 Cheque 48 Hs. Nro. 33396739 por $1.500.000,00. Un solo débito.

### Sucesion De Airaldi Ernesto Raul · $2.000.000,00 · 07/07/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| **OP-0787 queda** | Control | 07/07/2026 | $2.000.000,00 | Factura A000500000521 | CHEQUE N° 33396737 | GALICIA | — |
| Mov. #688 baja | Control (movimiento suelto) | 08/07/2026 | $2.000.000,00 | cheque 33396737 | CHEQUE N° 22296737 | GALICIA | — |

- Mov. #688 es un movimiento de Control cargado a mano que repite OP-0787. Pasar a OP-0787 lo que solo tenga Mov. #688 (descripción, adjunto) y darlo de baja.
- Banco: 08/07 Cheque 48 Hs. Nro. 33396737 por $2.000.000,00. Un solo débito.

## Confirmar

Mismo proveedor, mismo importe y fechas cercanas, pero cada registro paga un comprobante distinto y el banco muestra un solo pago. No se decide qué conservar: hay que confirmar si son dos facturas reales (y la segunda se pagó por otro medio) o una factura cargada dos veces.

### Blaiotta Pablo Jose · $1.500.000,00 · 24/02/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| OP-0543 | Cashflow | 24/02/2026 | $1.500.000,00 | Egreso Cashflow #717 (ref. A293) | TRANSFERENCIA | GALICIA | — |
| OP-0542 | Cashflow | 24/02/2026 | $1.500.000,00 | Egreso Cashflow #716 (ref. A293) | TRANSFERENCIA | GALICIA | — |

- OP-0543 (Egreso Cashflow #717 (ref. A293)) y OP-0542 (Egreso Cashflow #716 (ref. A293)) pagan comprobantes distintos por el mismo importe y el banco muestra un solo pago. Confirmar si la factura está cargada dos veces o si se pagó por otro medio.
- Banco: no se encontró el débito de ninguno de los registros en el período.

### Personal · $98.526,18 · 05/08/2026

| Registro | Origen | Fecha | Importe | Comprobante | Forma de pago | Banco | Adjunto |
|---|---|---|---|---|---|---|---|
| OP-0784 | Control | 05/08/2026 | $98.526,18 | Factura A395007768563 | DEBITO AUTOMATICO | GALICIA | sí |
| OP-0988 | Control | 05/08/2026 | $98.526,18 | Factura #384 | DEBITO AUTOMATICO | GALICIA | — |

- OP-0784 (Factura A395007768563) y OP-0988 (Factura #384) pagan comprobantes distintos por el mismo importe y el banco muestra un solo pago. Confirmar si la factura está cargada dos veces o si se pagó por otro medio.
- Banco: 05/08 Deb. Autom. De Serv. a PERSONAL por $98.526,18. Un solo débito.

