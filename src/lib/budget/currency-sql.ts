import { sql, type SQL } from "drizzle-orm";
import { commitments, payments } from "@/db/schema";
import { DEFAULT_ROBUX_TO_USD } from "./currency";

// Mirror robuxToUsdRate: invalid, missing, or non-positive settings use the fallback.
export const robuxRateSql = sql`coalesce((select case
  when trim(value) ~ '^[+]?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][+-]?[0-9]+)?$' then
    case when value::numeric > 0 then value::numeric end
  end from budget_settings where key = 'robux_to_usd'), ${DEFAULT_ROBUX_TO_USD})`;

export function amountToUsdSql(amount: SQL, currency: SQL): SQL {
  return sql`(${amount}) * (case when upper(trim(${currency})) = 'ROBUX' then ${robuxRateSql} else 1 end)`;
}

export const paymentAmountUsdSql = amountToUsdSql(sql`${payments.amount}`, sql`${commitments.currency}`);
