import 'server-only';

// Never allow a browser payload or a production environment flag to relax the
// database-enforced production start quota. Paid-turn limits remain unchanged.
export function developmentUnlimitedStarts() {
  return process.env.NODE_ENV === 'development'
    && process.env.SIMULATOR_DEV_UNLIMITED_STARTS === 'true';
}
