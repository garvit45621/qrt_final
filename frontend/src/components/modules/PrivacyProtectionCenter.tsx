import { useState } from 'react';
import { staffRequest } from '../../api/client';
import { OperationsAdmin } from './CampusOperations';

export function PrivacyProtectionCenter({ system = false }: { system?: boolean }) {
  const [message, say] = useState('');
  async function download() {
    try {
      const [{ reports }, preferences] = await Promise.all([
        staffRequest('/incidents/mine'),
        staffRequest('/tracking/preferences'),
      ]);
      const link = document.createElement('a');
      link.download = 'suraksha-personal-records.json';
      link.href = URL.createObjectURL(
        new Blob([JSON.stringify({ reports, preferences }, null, 2)], { type: 'application/json' }),
      );
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      say('Download requested. Keep this file private.');
    } catch {
      say('Unable to export. Check your connection and retry.');
    }
  }
  return (
    <>
      <section className="safety-panel">
        <h2>Sharing & privacy</h2>
        <p>
          Open SOS sharing to pause GPS or cancel an active alert. Pausing keeps your last fix visible to
          dispatch and your assigned responder until the alert ends.
        </p>
        <p>
          Use the site permission controls in your browser to revoke location, microphone or motion access.
        </p>
        <button onClick={download}>Export my linked report history and contact</button>
        <p role="status">{message}</p>
      </section>
      {system && <OperationsAdmin />}
    </>
  );
}
