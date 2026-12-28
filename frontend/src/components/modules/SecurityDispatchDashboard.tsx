import { DispatchMap } from './CampusOperations';

export function SecurityDispatchDashboard({ demoMode = false }: { demoMode?: boolean }) {
  return <div className="space-y-5">
    {demoMode && <p role="status" className="safety-panel">This demo account can review sample records. Dispatch actions are unavailable.</p>}
    <DispatchMap />
  </div>;
}
