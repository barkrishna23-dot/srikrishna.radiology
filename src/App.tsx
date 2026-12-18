import React, { useState, useEffect, Suspense, lazy } from 'react';
import { AppView } from './types';
import { LanguageProvider } from './context/LanguageContext';
import { OwnerProfileProvider, useOwnerProfile } from './context/OwnerProfileContext';
import { Header } from './components/Header';
import { HomeHero } from './components/HomeHero';
import { Footer } from './components/Footer';
import { ParticleProjectorBackground } from './components/ParticleProjectorBackground';

const AboutView = lazy(() =>
  import('./components/views/AboutView').then((m) => ({ default: m.AboutView }))
);
const RadiologyView = lazy(() =>
  import('./components/views/RadiologyView').then((m) => ({ default: m.RadiologyView }))
);
const CreativeView = lazy(() =>
  import('./components/views/CreativeView').then((m) => ({ default: m.CreativeView }))
);
const PortfolioView = lazy(() =>
  import('./components/views/PortfolioView').then((m) => ({ default: m.PortfolioView }))
);
const MarketLearningView = lazy(() =>
  import('./components/views/MarketLearningView').then((m) => ({
    default: m.MarketLearningView,
  }))
);
const ContactView = lazy(() =>
  import('./components/views/ContactView').then((m) => ({ default: m.ContactView }))
);
const PrivacyView = lazy(() =>
  import('./components/views/PrivacyView').then((m) => ({ default: m.PrivacyView }))
);
const AdminView = lazy(() =>
  import('./components/views/AdminView').then((m) => ({ default: m.AdminView }))
);

const AppContent: React.FC = () => {
  const [activeView, setActiveView] = useState<AppView>('home');
  const { ownerInfo } = useOwnerProfile();

  // Sync state with URL hash
  useEffect(() => {
    const parseHash = (): AppView => {
      const hash = window.location.hash.replace('#', '');
      const validViews: AppView[] = [
        'home',
        'about',
        'radiology',
        'creative',
        'portfolio',
        'market-learning',
        'contact',
        'privacy',
        'admin',
      ];
      if (validViews.includes(hash as AppView)) {
        return hash as AppView;
      }
      return 'home';
    };

    const initialView = parseHash();
    setActiveView(initialView);

    const handleHashChange = () => {
      setActiveView(parseHash());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const handleNavigate = (view: AppView) => {
    if (view === 'creative' && !ownerInfo.show_creative) return;
    if (view === 'portfolio' && !ownerInfo.show_portfolio) return;
    setActiveView(view);
    window.location.hash = `#${view}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const effectiveView: AppView =
    (activeView === 'creative' && !ownerInfo.show_creative) ||
    (activeView === 'portfolio' && !ownerInfo.show_portfolio)
      ? 'home'
      : activeView;

  return (
    <div className="min-h-screen bg-[#0B1026] text-[#E2E8F5] flex flex-col selection:bg-[#42D8D5] selection:text-[#0B1026] relative font-sans">
      {/* Ambient background glow, scan grid & crisp projector particle field (home only) */}
      {effectiveView === 'home' && <ParticleProjectorBackground />}
      <div className="fixed inset-0 bg-scan-grid opacity-15 pointer-events-none z-0" />
      <div className="fixed top-0 left-1/4 w-96 h-96 bg-[#283E86]/20 rounded-full blur-3xl pointer-events-none z-0" />
      <div className="fixed top-1/3 right-10 w-96 h-96 bg-[#FF873B]/10 rounded-full blur-3xl pointer-events-none z-0" />

      {/* Main Header */}
      <Header activeView={effectiveView} onNavigate={handleNavigate} />

      {/* Main Content Area */}
      <main id="main-content" className="flex-1 w-full max-w-[1240px] mx-auto px-4 sm:px-6 relative z-10">
        {effectiveView === 'home' && (
          <div className="animate-fade-in space-y-4">
            <HomeHero onNavigate={handleNavigate} />
          </div>
        )}

        <Suspense
          fallback={
            <div className="min-h-[45vh] flex items-center justify-center">
              <div className="w-8 h-8 rounded-full border-2 border-[#42D8D5]/30 border-t-[#42D8D5] animate-spin" />
            </div>
          }
        >
          {effectiveView === 'about' && <AboutView />}

          {effectiveView === 'radiology' && (
            <RadiologyView onBookAppointment={() => handleNavigate('contact')} />
          )}

          {effectiveView === 'creative' && ownerInfo.show_creative && (
            <CreativeView onNavigatePortfolio={() => handleNavigate('portfolio')} />
          )}

          {effectiveView === 'portfolio' && ownerInfo.show_portfolio && <PortfolioView />}

          {effectiveView === 'market-learning' && <MarketLearningView />}

          {effectiveView === 'contact' && <ContactView />}

          {effectiveView === 'privacy' && (
            <PrivacyView onNavigateHome={() => handleNavigate('home')} />
          )}

          {effectiveView === 'admin' && <AdminView />}
        </Suspense>
      </main>

      {/* Footer */}
      <Footer onNavigate={handleNavigate} />
    </div>
  );
};

export default function App() {
  return (
    <LanguageProvider>
      <OwnerProfileProvider>
        <AppContent />
      </OwnerProfileProvider>
    </LanguageProvider>
  );
}
