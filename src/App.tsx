import { useState } from 'react';
import { AdminPanel } from './components/AdminPanel';
import { Navbar } from './components/Navbar';
import { ShowcaseView } from './components/ShowcaseView';

export default function App() {
  const [activeView, setActiveView] = useState<'showcase' | 'admin'>('showcase');
  // Session token is intentionally stored strictly in React memory (never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const handleJumpToSection = (sectionId: string) => {
    const target = document.getElementById(sectionId);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7FBFF] text-slate-900">
      <Navbar
        activeView={activeView}
        onNavigateView={setActiveView}
        onJumpToSection={handleJumpToSection}
      />

      <div className="flex-1">
        {activeView === 'showcase' ? (
          <ShowcaseView onOpenAdmin={() => setActiveView('admin')} />
        ) : (
          <AdminPanel adminToken={adminToken} onTokenChange={setAdminToken} />
        )}
      </div>

      <footer className="border-t border-sky-100 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm text-slate-500">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-display font-bold text-slate-900">Meta IT School</span>
            <span aria-hidden="true">·</span>
            <span>O‘quvchilar loyihalari portali</span>
          </div>

          <div className="flex items-center gap-6 text-xs font-medium text-slate-600">
            <button
              type="button"
              onClick={() => {
                setActiveView('showcase');
                setTimeout(() => handleJumpToSection('loyihalar'), 60);
              }}
              className="hover:text-sky-700 transition-colors"
            >
              Loyihalar
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveView('showcase');
                setTimeout(() => handleJumpToSection('bot-yoriqnoma'), 60);
              }}
              className="hover:text-sky-700 transition-colors"
            >
              Telegram bot
            </button>
            <button
              type="button"
              onClick={() => setActiveView('admin')}
              className="hover:text-sky-700 transition-colors"
            >
              Admin panel
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
