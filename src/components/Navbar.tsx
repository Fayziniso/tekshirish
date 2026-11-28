import { Menu, X } from 'lucide-react';
import { useState } from 'react';

interface NavbarProps {
  activeView: 'showcase' | 'admin';
  onNavigateView: (view: 'showcase' | 'admin') => void;
  onJumpToSection: (sectionId: string) => void;
}

export function Navbar({ activeView, onNavigateView, onJumpToSection }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNavClick = (sectionId: string) => {
    setMobileOpen(false);
    if (activeView !== 'showcase') {
      onNavigateView('showcase');
      setTimeout(() => onJumpToSection(sectionId), 60);
    } else {
      onJumpToSection(sectionId);
    }
  };

  const handlePrimaryAction = () => {
    setMobileOpen(false);
    onNavigateView(activeView === 'admin' ? 'showcase' : 'admin');
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-sky-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleNavClick('bosh-sahifa')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 hover:text-sky-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded-md"
        >
          Meta IT School
        </button>

        {/* Zone 2: 4 clean single-line text links */}
        <nav
          aria-label="Asosiy navigatsiya"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
        >
          <button
            type="button"
            onClick={() => handleNavClick('bosh-sahifa')}
            className="hover:text-sky-700 underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded"
          >
            Bosh sahifa
          </button>
          <button
            type="button"
            onClick={() => handleNavClick('loyihalar')}
            className="hover:text-sky-700 underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded"
          >
            Loyihalar
          </button>
          <button
            type="button"
            onClick={() => handleNavClick('guruhlar')}
            className="hover:text-sky-700 underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded"
          >
            Guruhlar
          </button>
          <button
            type="button"
            onClick={() => handleNavClick('bot-yoriqnoma')}
            className="hover:text-sky-700 underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded"
          >
            Telegram bot
          </button>
        </nav>

        {/* Zone 3: 1 primary action + mobile drawer trigger */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handlePrimaryAction}
            className="px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 min-h-[40px]"
          >
            {activeView === 'admin' ? 'Saytga qaytish' : 'Admin panel'}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Menyuni yopish' : 'Menyuni ochish'}
            aria-expanded={mobileOpen}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg text-slate-700 hover:bg-sky-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation panel */}
      {mobileOpen && (
        <div className="md:hidden border-t border-sky-100 bg-white px-4 py-3 space-y-1">
          <button
            type="button"
            onClick={() => handleNavClick('bosh-sahifa')}
            className="w-full text-left px-3 py-3 text-sm font-medium text-slate-700 hover:text-sky-700 hover:bg-sky-50 rounded-lg transition-colors"
          >
            Bosh sahifa
          </button>
          <button
            type="button"
            onClick={() => handleNavClick('loyihalar')}
            className="w-full text-left px-3 py-3 text-sm font-medium text-slate-700 hover:text-sky-700 hover:bg-sky-50 rounded-lg transition-colors"
          >
            Loyihalar
          </button>
          <button
            type="button"
            onClick={() => handleNavClick('guruhlar')}
            className="w-full text-left px-3 py-3 text-sm font-medium text-slate-700 hover:text-sky-700 hover:bg-sky-50 rounded-lg transition-colors"
          >
            Guruhlar
          </button>
          <button
            type="button"
            onClick={() => handleNavClick('bot-yoriqnoma')}
            className="w-full text-left px-3 py-3 text-sm font-medium text-slate-700 hover:text-sky-700 hover:bg-sky-50 rounded-lg transition-colors"
          >
            Telegram bot
          </button>
        </div>
      )}
    </header>
  );
}
