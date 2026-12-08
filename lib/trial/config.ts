// Trial-at-home configuration + pure deposit math.
// Safe to import from both Server and Client Components (no server-only deps).
// NEXT_PUBLIC_* vars are inlined at build/dev-start time, so restart the dev
// server after changing them.

/**
 * Percentage of a trial item's sale price collected up-front as a deposit.
 * Reads NEXT_PUBLIC_TRIAL_DEPOSIT_PCT; falls back to 10 if missing, non-numeric
 * or outside 0-100.
 */
export function getTrialDepositPct(): number {
  const raw = process.env.NEXT_PUBLIC_TRIAL_DEPOSIT_PCT;
  const n = raw ? parseInt(raw, 10) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > 100) return 10;
  return n;
}

/**
 * Maximum number of trial items allowed per cart.
 * Reads NEXT_PUBLIC_TRIAL_MAX_ITEMS; falls back to 5 if missing, non-numeric
 * or outside 1-50.
 */
export function getTrialMaxItems(): number {
  const raw = process.env.NEXT_PUBLIC_TRIAL_MAX_ITEMS;
  const n = raw ? parseInt(raw, 10) : NaN;
  if (!Number.isFinite(n) || n < 1 || n > 50) return 5;
  return n;
}

// NOTE: general returns config (not trial-specific). This file may be
// relocated in Phase 2B.
/**
 * Number of days after order completion during which a return can be
 * requested. Reads NEXT_PUBLIC_RETURN_WINDOW_DAYS; falls back to 7 if missing,
 * non-numeric or outside 0-365.
 */
export function getReturnWindowDays(): number {
  const raw = process.env.NEXT_PUBLIC_RETURN_WINDOW_DAYS;
  const n = raw ? parseInt(raw, 10) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > 365) return 7;
  return n;
}

/** One cart/order line as seen by the trial-math helper. */
export type TrialLineInput = {
  pricePaise: number;
  qty: number;
  isTrialSelected: boolean;
  isTrialEligible: boolean;
};

/**
 * Compute deposit and pending liability for a set of lines. Pure and
 * integer-paise only, so the same code runs on the server (placeOrder) and in
 * the client (cart / checkout UI).
 *
 * - A line is an *effective trial* only if it is both eligible AND selected;
 *   ineligible lines are always treated as non-trial.
 * - Trial line: deposit = Math.round(lineTotal * depositPct / 100), pending =
 *   lineTotal - deposit (derived, so there is no rounding drift).
 * - Non-trial line: deposit = lineTotal, pending = 0.
 * - trialItemCount / nonTrialItemCount count lines (one line = one entry
 *   regardless of qty).
 */
export function computeTrialTotals(
  lines: TrialLineInput[],
  depositPct: number
): {
  depositPaise: number;
  pendingLiabilityPaise: number;
  trialItemCount: number;
  nonTrialItemCount: number;
  hasAnyTrial: boolean;
} {
  let depositPaise = 0;
  let pendingLiabilityPaise = 0;
  let trialItemCount = 0;
  let nonTrialItemCount = 0;

  for (const l of lines) {
    const lineTotal = l.pricePaise * l.qty;
    const effectiveTrial = l.isTrialEligible && l.isTrialSelected;

    if (effectiveTrial) {
      const lineDeposit = Math.round((lineTotal * depositPct) / 100);
      depositPaise += lineDeposit;
      pendingLiabilityPaise += lineTotal - lineDeposit;
      trialItemCount += 1;
    } else {
      depositPaise += lineTotal;
      nonTrialItemCount += 1;
    }
  }

  return {
    depositPaise,
    pendingLiabilityPaise,
    trialItemCount,
    nonTrialItemCount,
    hasAnyTrial: trialItemCount > 0,
  };
}
