// UI-01 D2: en-US digit grouping to match the English UI; decimal-safe (BigInt on the string).
export function formatAmount(amount: string): string {
  const negative = amount.startsWith("-");
  const [whole, fraction] = (negative ? amount.slice(1) : amount).split(".");
  const grouped = new Intl.NumberFormat("en-US").format(BigInt(whole || "0"));
  return `${negative ? "-" : ""}${grouped}${fraction === undefined ? "" : `.${fraction}`}`;
}

export function currencyLabel(currency: string): string {
  return currency === "VND" ? "₫" : currency;
}

export function formatMoney(amount: string, currency: string): string {
  return `${formatAmount(amount)}\u00a0${currencyLabel(currency)}`;
}

/** Minor-unit digits for display math in the browser (VND/JPY 0, USD/EUR 2). Never throws. */
export function currencyFractionDigits(currency: string): number {
  try {
    return (
      new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}
