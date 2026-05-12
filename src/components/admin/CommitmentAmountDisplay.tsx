import { formatUsd } from "@/lib/format-money";

type Props = {
  amountUsdEquivalent: number;
  currency: string | null | undefined;
  robuxToUsd: number;
};

/** Single display column: USD as $… ; Robux as green R$… (native, derived from stored USD eq. + rate). */
export function CommitmentAmountDisplay({ amountUsdEquivalent, currency, robuxToUsd }: Props) {
  const c = (currency ?? "USD").toUpperCase();
  const rate = robuxToUsd > 0 ? robuxToUsd : 0.0035;
  if (c === "ROBUX") {
    const native = Math.round(amountUsdEquivalent / rate);
    return (
      <span className="tabular-nums font-medium text-zinc-100">
        <span className="text-emerald-400">R$</span>
        {new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(native)}
      </span>
    );
  }
  return <span className="tabular-nums font-medium text-zinc-100">{formatUsd(amountUsdEquivalent)}</span>;
}
