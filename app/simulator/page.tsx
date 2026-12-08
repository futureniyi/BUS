import { AppShell } from '@/app/components/app-shell';
import { requireUser } from '@/lib/auth/require-user';
import { developmentUnlimitedStarts } from '@/lib/simulator/limits';
import { Simulator } from './simulator';
export const dynamic = 'force-dynamic';
export default async function SimulatorPage() {
  const user = await requireUser('/simulator');
  return <AppShell activePage="simulator" email={user.email}>
    <div className="dashboard-heading"><div><p className="eyebrow">Relationship practice</p><h1>Feeling ignored</h1>
      <p className="dashboard-intro">Choose what you would actually say or do. There is no perfect response.</p></div></div>
    <Simulator unlimitedStarts={developmentUnlimitedStarts()} />
  </AppShell>;
}
