import 'server-only';

// Never allow a browser payload or a production environment flag to relax the
// database-enforced production start quota. Paid-turn limits remain unchanged.
export function developmentUnlimitedStarts() {
  return process.env.NODE_ENV === 'development'
    && process.env.SIMULATOR_DEV_UNLIMITED_STARTS === 'true';
}

// A separate local-development allowance never changes the production budget.
export function developmentBudgetOverride(): number | undefined {
  if (process.env.NODE_ENV !== 'development' || process.env.SIMULATOR_DEV_DAILY_BUDGET_CENTS === undefined) return undefined;
  const budget = Number(process.env.SIMULATOR_DEV_DAILY_BUDGET_CENTS);
  if (!Number.isInteger(budget) || budget < 5 || budget > 10000) throw Error('Invalid development simulator budget');
  return budget;
}
