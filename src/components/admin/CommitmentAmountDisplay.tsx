import { formatUsd } from "@/lib/format-money";
import { amountToUsd, isRobux } from "@/lib/budget/currency";

type Props = {
  amount: number;
  currency: string | null | undefined;
  robuxToUsd: number;
};

/** Display the stored native amount; convert only the USD tooltip. */
export function CommitmentAmountDisplay({ amount, currency, robuxToUsd }: Props) {
  if (isRobux(currency)) {
    return (
      <span className="tabular-nums font-medium text-zinc-100" title={`USD equivalent: ${formatUsd(amountToUsd(amount, currency, robuxToUsd))}`}>
        <span className="text-emerald-400">R$</span>
        {new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(amount)}
      </span>
    );
  }
  return <span className="tabular-nums font-medium text-zinc-100">{formatUsd(amount)}</span>;
}
