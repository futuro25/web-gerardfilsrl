import { useNavigate } from "react-router-dom";
import { ArrowLeftIcon, DocumentArrowDownIcon } from "@heroicons/react/24/solid";
import React from "react";
import { saveAs } from "file-saver";
import {
  comprasCbteLine,
  comprasAlicuotaLines,
  ventasCbteLine,
  ventasAlicuotaLines,
  voucherProblems,
} from "../utils/arcaLibroIva";

const START_YEAR = 2025;

const generateYearOptions = () => {
  const currentYear = new Date().getFullYear();
  const years = [];
  for (let year = START_YEAR; year <= currentYear; year++) {
    years.push(year);
  }
  return years;
};

const FiscalExports = () => {
  const navigate = useNavigate();
  const [selectedYear, setSelectedYear] = React.useState(new Date().getFullYear());
  const yearOptions = React.useMemo(() => generateYearOptions(), []);
  const [loading, setLoading] = React.useState({
    comprasCbte: false,
    comprasAlicuotas: false,
    ventasCbte: false,
    ventasAlicuotas: false,
    retenciones: false,
  });
  const [results, setResults] = React.useState({
    comprasCbte: null,
    comprasAlicuotas: null,
    ventasCbte: null,
    ventasAlicuotas: null,
    retenciones: null,
  });

  const pad = (value, length, type = "text") => {
    const str = value?.toString() || "";
    return type === "text"
      ? str.padEnd(length, " ")
      : str.padStart(length, "0");
  };

  const SICORE_RETENCIONES_LENGTH = 198;

  // Importe con 2 decimales y punto decimal, relleno con ceros a la izquierda
  // (ej: 1234.5 -> "00000001234.50" para longitud 14).
  const formatSicoreAmount = (value, length) => {
    const fixed = Math.abs(parseFloat(value) || 0).toFixed(2);
    return fixed.padStart(length, "0");
  };

  // Fecha en formato dd/mm/aaaa.
  const formatSicoreDate = (isoDate) => {
    if (!isoDate) return "00/00/0000";
    const [y, m, d] = new Date(isoDate).toISOString().slice(0, 10).split("-");
    return `${d}/${m}/${y}`;
  };

  const fetchComprasAnual = async () => {
    const fromDate = `${selectedYear}-01-01`;
    const toDate = `${selectedYear}-12-31`;
    const response = await fetch(
      `/api/books/compras/comprobantes?from=${fromDate}&to=${toDate}`
    );
    return response.json();
  };

  const fetchVentasAnual = async () => {
    const fromDate = `${selectedYear}-01-01`;
    const toDate = `${selectedYear}-12-31`;
    const response = await fetch(
      `/api/books/ventas/comprobantes?from=${fromDate}&to=${toDate}`
    );
    return response.json();
  };

  const fetchRetencionesAnual = async () => {
    const response = await fetch(
      `/api/retention-certificates/payments`
    );
    const data = await response.json();
    return data.filter((item) => {
      const date = new Date(item.issue_date);
      return date.getFullYear() === selectedYear;
    });
  };

  // Libro IVA Digital: los renglones se arman en utils/arcaLibroIva (largos
  // fijos de ARCA). Antes de bajar, se listan los comprobantes que no se
  // pueden informar bien para corregirlos en el sistema.
  const exportLibroIva = async ({ key, fetcher, book, build, filename }) => {
    setLoading((prev) => ({ ...prev, [key]: true }));
    try {
      const data = await fetcher();
      if (data.error) throw new Error(data.error);
      const lines = data.flatMap((item) => [].concat(build(item)));
      const problems = data
        .map((item) => ({ item, problems: voucherProblems(item, book) }))
        .filter((x) => x.problems.length);
      const blob = new Blob([lines.join("\r\n")], {
        type: "text/plain;charset=utf-8",
      });
      saveAs(blob, filename);
      setResults((prev) => ({
        ...prev,
        [key]: { success: true, count: lines.length, problems },
      }));
    } catch (error) {
      setResults((prev) => ({
        ...prev,
        [key]: { success: false, error: error.message },
      }));
    }
    setLoading((prev) => ({ ...prev, [key]: false }));
  };

  const exportComprasCbteTxt = () =>
    exportLibroIva({
      key: "comprasCbte",
      fetcher: fetchComprasAnual,
      book: "compras",
      build: comprasCbteLine,
      filename: `LIBRO_IVA_DIGITAL_COMPRAS_CBTE_${selectedYear}.txt`,
    });

  const exportComprasAlicuotasTxt = () =>
    exportLibroIva({
      key: "comprasAlicuotas",
      fetcher: fetchComprasAnual,
      book: "compras",
      build: comprasAlicuotaLines,
      filename: `LIBRO_IVA_DIGITAL_COMPRAS_ALICUOTAS_${selectedYear}.txt`,
    });

  const exportVentasCbteTxt = () =>
    exportLibroIva({
      key: "ventasCbte",
      fetcher: fetchVentasAnual,
      book: "ventas",
      build: ventasCbteLine,
      filename: `LIBRO_IVA_DIGITAL_VENTAS_CBTE_${selectedYear}.txt`,
    });

  const exportVentasAlicuotasTxt = () =>
    exportLibroIva({
      key: "ventasAlicuotas",
      fetcher: fetchVentasAnual,
      book: "ventas",
      build: ventasAlicuotaLines,
      filename: `LIBRO_IVA_DIGITAL_VENTAS_ALICUOTAS_${selectedYear}.txt`,
    });

  const exportRetencionesSicore = async () => {
    setLoading((prev) => ({ ...prev, retenciones: true }));
    try {
      const data = await fetchRetencionesAnual();
      if (data.error) throw new Error(data.error);

      const lines = data
        .filter((item) => parseFloat(item.retention_amount) > 0)
        .map((item) => {
          // Diseño estándar de importación de retenciones de SICORE:
          // registro de longitud fija de 198 caracteres, fechas dd/mm/aaaa
          // e importes con punto decimal.
          const codigoComprobante = "06"; // Orden de pago
          const fechaEmision = formatSicoreDate(item.issue_date);
          const numeroComprobante = pad(
            (item.invoice_number || "").toString().replace(/\D/g, "").slice(-16),
            16,
            "number"
          );
          const importeComprobante = formatSicoreAmount(item.total_amount, 16);
          const codigoImpuesto = "0217"; // Ganancias
          const codigoRegimen = pad(item.category_code || "0", 3, "number");
          const codigoOperacion = "1"; // Retención
          const baseCalculo = formatSicoreAmount(item.net_amount, 14);
          const fechaEmisionRetencion = formatSicoreDate(item.issue_date);
          const codigoCondicion = item.profits_condition === "Inscripto" ? "01" : "02";
          const retencionPracticadaSuspendidos = "0";
          const importeRetencion = formatSicoreAmount(item.retention_amount, 14);
          const porcentajeExclusion = "000.00";
          const fechaEmisionBoletin = "00/00/0000";
          const tipoDocRetenido = "80"; // CUIT
          const cuitRetenido = pad(
            item.supplier_cuit?.toString().replace(/\D/g, "") || "",
            20,
            "number"
          );
          const numeroCertificadoOriginal = pad(
            (item.certificate_number || "").toString().replace(/\D/g, "").slice(-14),
            14,
            "number"
          );
          const denominacionOrdenante = pad("", 30);
          const acrecentamiento = pad("", 1);
          const cuitPaisRetenido = pad("", 11);
          const cuitOrdenante = pad("", 11);

          const line = [
            codigoComprobante, // 1-2
            fechaEmision, // 3-12
            numeroComprobante, // 13-28
            importeComprobante, // 29-44
            codigoImpuesto, // 45-48
            codigoRegimen, // 49-51
            codigoOperacion, // 52
            baseCalculo, // 53-66
            fechaEmisionRetencion, // 67-76
            codigoCondicion, // 77-78
            retencionPracticadaSuspendidos, // 79
            importeRetencion, // 80-93
            porcentajeExclusion, // 94-99
            fechaEmisionBoletin, // 100-109
            tipoDocRetenido, // 110-111
            cuitRetenido, // 112-131
            numeroCertificadoOriginal, // 132-145
            denominacionOrdenante, // 146-175
            acrecentamiento, // 176
            cuitPaisRetenido, // 177-187
            cuitOrdenante, // 188-198
          ].join("");

          if (line.length !== SICORE_RETENCIONES_LENGTH) {
            throw new Error(
              `Registro SICORE con longitud ${line.length} (se esperaban ${SICORE_RETENCIONES_LENGTH}) para el comprobante ${item.invoice_number || "-"}`
            );
          }
          return line;
        });

      // SICORE es una aplicación Windows: usar CRLF como fin de registro.
      const blob = new Blob([lines.join("\r\n") + "\r\n"], {
        type: "text/plain;charset=utf-8",
      });
      saveAs(blob, `SICORE_RETENCIONES_${selectedYear}.txt`);
      setResults((prev) => ({
        ...prev,
        retenciones: { success: true, count: lines.length },
      }));
    } catch (error) {
      setResults((prev) => ({
        ...prev,
        retenciones: { success: false, error: error.message },
      }));
    }
    setLoading((prev) => ({ ...prev, retenciones: false }));
  };

  const ExportCard = ({ title, description, onExport, loading, result, filename }) => (
    <div className="bg-white border border-gray-200 rounded-lg p-6 shadow-sm hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
          <p className="text-sm text-gray-500 mt-1">{description}</p>
          <p className="text-xs text-gray-400 mt-2">Archivo: {filename}</p>
        </div>
        <DocumentArrowDownIcon className="h-8 w-8 text-gray-400" />
      </div>
      <div className="mt-4 flex items-center justify-between">
        <button
          onClick={onExport}
          disabled={loading}
          className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
            loading
              ? "bg-gray-100 text-gray-400 cursor-not-allowed"
              : "bg-gray-900 text-white hover:bg-gray-800"
          }`}
        >
          {loading ? (
            <span className="flex items-center gap-2">
              <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-white" />
              Generando...
            </span>
          ) : (
            "Descargar"
          )}
        </button>
        {result && (
          <span
            className={`text-sm ${
              result.success ? "text-green-600" : "text-red-600"
            }`}
          >
            {result.success
              ? `${result.count} registros exportados`
              : `Error: ${result.error}`}
          </span>
        )}
      </div>
      {result?.problems?.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-amber-700">
            {result.problems.length} comprobante(s) para corregir antes de presentar
          </summary>
          <ul className="mt-2 max-h-60 overflow-auto text-xs text-gray-600 space-y-1">
            {result.problems.map(({ item, problems }) => (
              <li key={item.id}>
                {String(item.date || "").slice(0, 10)} · {item.reference || "sin número"} ·{" "}
                {item.supplier?.name || item.client?.name || "—"}: {problems.join(", ")}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="w-full flex items-center gap-2 pb-4 pl-2 pt-4 bg-gray-50 border-b border-b-gray-200 shadow-md mb-2">
        <div className="flex gap-2 items-center justify-between text-xl font-bold text-center pl-2 w-full mr-2">
          <div
            className="flex gap-2 items-center cursor-pointer"
            onClick={() => navigate("/home")}
          >
            <ArrowLeftIcon className="h-5 w-5 cursor-pointer" />
            <div>Exportación Fiscal</div>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto p-6">
        <div className="mb-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold text-gray-900">
                Archivos Fiscales Anuales
              </h2>
              <p className="text-gray-600 mt-2">
                Descargá los archivos de IVA y retenciones en formato compatible con AFIP.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="year-select" className="text-sm font-medium text-gray-700">
                Año:
              </label>
              <select
                id="year-select"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="block w-24 h-10 px-3 border border-gray-300 rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500 text-sm"
              >
                {yearOptions.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="space-y-8">
          <section>
            <h3 className="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
              <span className="w-2 h-2 bg-blue-500 rounded-full"></span>
              IVA Compras
            </h3>
            <div className="grid gap-4 md:grid-cols-2">
              <ExportCard
                title="Comprobantes"
                description="Libro IVA Digital - Comprobantes de compras"
                onExport={exportComprasCbteTxt}
                loading={loading.comprasCbte}
                result={results.comprasCbte}
                filename={`LIBRO_IVA_DIGITAL_COMPRAS_CBTE_${selectedYear}.txt`}
              />
              <ExportCard
                title="Alícuotas"
                description="Libro IVA Digital - Alícuotas de compras"
                onExport={exportComprasAlicuotasTxt}
                loading={loading.comprasAlicuotas}
                result={results.comprasAlicuotas}
                filename={`LIBRO_IVA_DIGITAL_COMPRAS_ALICUOTAS_${selectedYear}.txt`}
              />
            </div>
          </section>

          <section>
            <h3 className="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
              <span className="w-2 h-2 bg-green-500 rounded-full"></span>
              IVA Ventas
            </h3>
            <div className="grid gap-4 md:grid-cols-2">
              <ExportCard
                title="Comprobantes"
                description="Libro IVA Digital - Comprobantes de ventas"
                onExport={exportVentasCbteTxt}
                loading={loading.ventasCbte}
                result={results.ventasCbte}
                filename={`LIBRO_IVA_DIGITAL_VENTAS_CBTE_${selectedYear}.txt`}
              />
              <ExportCard
                title="Alícuotas"
                description="Libro IVA Digital - Alícuotas de ventas"
                onExport={exportVentasAlicuotasTxt}
                loading={loading.ventasAlicuotas}
                result={results.ventasAlicuotas}
                filename={`LIBRO_IVA_DIGITAL_VENTAS_ALICUOTAS_${selectedYear}.txt`}
              />
            </div>
          </section>

          <section>
            <h3 className="text-lg font-semibold text-gray-800 mb-4 flex items-center gap-2">
              <span className="w-2 h-2 bg-purple-500 rounded-full"></span>
              Retenciones
            </h3>
            <div className="grid gap-4 md:grid-cols-2">
              <ExportCard
                title="SICORE Retenciones"
                description="Archivo de retenciones para importar en SICORE"
                onExport={exportRetencionesSicore}
                loading={loading.retenciones}
                result={results.retenciones}
                filename={`SICORE_RETENCIONES_${selectedYear}.txt`}
              />
            </div>
          </section>
        </div>

        <div className="mt-8 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
          <h4 className="text-sm font-semibold text-yellow-800">Nota importante</h4>
          <p className="text-sm text-yellow-700 mt-1">
            Verificá los archivos antes de importarlos en AFIP. Los formatos
            corresponden al Libro IVA Digital (RG 4597) y SICORE (RG 2233).
          </p>
        </div>
      </div>
    </div>
  );
};

export default FiscalExports;
