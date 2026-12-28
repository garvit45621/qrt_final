import { ShakeSOSProvider } from '../../context/ShakeSOSContext';
import { ShakeSOSTrigger } from '../motion/ShakeSOSTrigger';
import { VoiceSOSTrigger } from '../motion/VoiceSOSTrigger';
import { ShakeCountdownOverlay } from '../motion/ShakeCountdownOverlay';
export function PublicTriggerControls({ onTriggerSOS, active }: { onTriggerSOS: () => void; active: boolean }) {
  return <ShakeSOSProvider onShakeSOS={onTriggerSOS} isSOSActive={active}>
    <p className="mb-6">Enable only the controls you want to use and keep this page open. You can always use Send SOS directly. Microphone and motion access depend on your device and browser.</p>
    <div className="grid gap-6 lg:grid-cols-2"><VoiceSOSTrigger onTriggerSOS={onTriggerSOS}/><ShakeSOSTrigger/></div>
    <ShakeCountdownOverlay/>
  </ShakeSOSProvider>;
}
