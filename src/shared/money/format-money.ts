export function formatAmount(amount: string): string {
  const negative = amount.startsWith("-");
  const [whole, fraction] = (negative ? amount.slice(1) : amount).split(".");
  const grouped = new Intl.NumberFormat("vi-VN").format(BigInt(whole || "0"));
  return `${negative ? "-" : ""}${grouped}${fraction === undefined ? "" : `,${fraction}`}`;
}

export function currencyLabel(currency: string): string {
  return currency === "VND" ? "₫" : currency;
}

export function formatMoney(amount: string, currency: string): string {
  return `${formatAmount(amount)}\u00a0${currencyLabel(currency)}`;
}
