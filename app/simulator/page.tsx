import { notFound } from 'next/navigation';
import { AppShell } from '@/app/components/app-shell';
import { requireUser } from '@/lib/auth/require-user';
import { developmentBudgetOverride, developmentUnlimitedStarts } from '@/lib/simulator/limits';
import { DEFAULT_SCENARIO, isScenarioId } from '@/lib/simulator/scenarios';
import { Simulator } from './simulator';
export const dynamic = 'force-dynamic';
export default async function SimulatorPage({ searchParams }: {
  searchParams: Promise<{ scenario?: string | string[] }>;
}) {
  const params = await searchParams;
  const selected = params.scenario ?? DEFAULT_SCENARIO;
  if (!isScenarioId(selected)) notFound();
  const user = await requireUser(`/simulator?scenario=${encodeURIComponent(selected)}`);
  return <AppShell activePage="simulator" email={user.email}>
    <div className="dashboard-heading"><div><p className="eyebrow">Relationship practice</p><h1>AI relationship simulator</h1>
      <p className="dashboard-intro">Six conversations to explore. Choose what you would actually say or do—there is no perfect response.</p></div></div>
    <Simulator unlimitedStarts={developmentUnlimitedStarts()} testingBudgetCents={developmentBudgetOverride()} initialScenario={selected} />
  </AppShell>;
}
