import { CollectorProvider, useCollector } from './CollectorContext';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import BottomNav from './BottomNav';
import UnboxView from '../unbox/UnboxView';
import VaultView from '../vault/VaultView';
import HistoryView from '../history/HistoryView';
import RatesModal from '../modals/RatesModal';
import AuthModal from '../modals/AuthModal';

function AppShellInner() {
  const { activeTab } = useCollector();

  return (
    <div className="flex min-h-dvh">
      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />

        <main className="mx-auto w-full max-w-[1120px] flex-1 px-5 pb-22 pt-5 md:px-8 md:pb-10 md:pt-7">
          {activeTab === 'UNBOX' && <UnboxView />}
          {activeTab === 'VAULT' && <VaultView />}
          {activeTab === 'HISTORY' && <HistoryView />}
        </main>
      </div>

      <BottomNav />
      <RatesModal />
      <AuthModal />
    </div>
  );
}

export default function BlindBoxApp() {
  return (
    <CollectorProvider>
      <AppShellInner />
    </CollectorProvider>
  );
}
