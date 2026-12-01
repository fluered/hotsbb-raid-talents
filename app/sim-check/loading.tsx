import LoadingProgress from '../../components/LoadingProgress';
import { SIM_CHECK_STAGES } from '../../lib/loadingStages';

// Streams in place of the page while the Raidbots report and the player's tables load.
export default function Loading() {
  return (
    <div className="min-h-screen bg-[#0a0a0a] text-zinc-100 font-sans antialiased">
      <header className="h-12 border-b border-zinc-800/70 bg-black/70 px-5 flex items-center">
        <div className="h-3.5 w-28 bg-zinc-800 rounded animate-pulse" />
      </header>
      <div className="max-w-3xl mx-auto px-4 md:px-6 py-8 space-y-6">
        <div className="h-6 w-64 bg-zinc-900 rounded animate-pulse" />
        <LoadingProgress stages={SIM_CHECK_STAGES} accent="sky" />
      </div>
    </div>
  );
}
