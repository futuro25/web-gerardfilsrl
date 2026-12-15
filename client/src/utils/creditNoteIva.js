import * as utils from "./utils";

export const CREDIT_NOTE_IVA_RATES = [
  { value: "0.21", label: "21%" },
  { value: "0.105", label: "10,5%" },
  { value: "0.27", label: "27%" },
];

export const DEFAULT_CREDIT_NOTE_IVA_RATE = "0.21";

/** Discrimina neto e IVA de una NC a partir de su total y la alícuota. */
export function splitCreditNoteIva(total, rate = DEFAULT_CREDIT_NOTE_IVA_RATE) {
  const amount = parseFloat(total) || 0;
  const r = parseFloat(rate);
  const factor = 1 + (Number.isFinite(r) ? r : 0.21);
  const net = Math.round((amount / factor) * 100) / 100;
  const iva = Math.round((amount - net) * 100) / 100;
  return { net, iva };
}

/** Resumen neto / IVA para mostrar debajo del monto de la NC. */
export function CreditNoteIvaSummary({ total, rate }) {
  const amount = parseFloat(total) || 0;
  const { net, iva } = splitCreditNoteIva(amount, rate);
  if (amount <= 0) {
    return (
      <p className="text-xs text-violet-700">
        Ingresá el monto para ver el neto y el IVA de la nota de crédito.
      </p>
    );
  }
  return (
    <div className="grid grid-cols-3 gap-2 text-xs text-violet-900">
      <div>
        <span className="block text-violet-600">Neto gravado</span>
        <span className="font-semibold tabular-nums">{utils.formatAmount(net)}</span>
      </div>
      <div>
        <span className="block text-violet-600">IVA</span>
        <span className="font-semibold tabular-nums">{utils.formatAmount(iva)}</span>
      </div>
      <div>
        <span className="block text-violet-600">Total NC</span>
        <span className="font-semibold tabular-nums">{utils.formatAmount(amount)}</span>
      </div>
    </div>
  );
}
