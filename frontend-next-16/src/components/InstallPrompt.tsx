'use client';

import { useEffect, useState } from 'react';
import { useInterruptSlot, INTERRUPT_PRIORITY } from './InterruptSlot';

export default function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showInstallPrompt, setShowInstallPrompt] = useState(false);
  // Not over a phone game: the bar would cover the game's controls.
  const active = useInterruptSlot(
    'install-prompt',
    INTERRUPT_PRIORITY.installPrompt,
    showInstallPrompt && !!deferredPrompt
  );

  useEffect(() => {
    // Check if already installed as PWA (standalone, fullscreen, minimal-ui, or iOS standalone)
    const isInstalled =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches ||
      ('standalone' in window.navigator && (window.navigator as any).standalone === true);

    if (isInstalled) return;

    // Check if user dismissed within the last 7 days
    try {
      const dismissedUntil = localStorage.getItem('installPromptDismissedUntil');
      if (dismissedUntil && Date.now() < parseInt(dismissedUntil, 10)) return;
    } catch {}

    // Function to handle the beforeinstallprompt event
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      // Delay showing the banner by 15s
      setTimeout(() => setShowInstallPrompt(true), 15000);
    };

    // Hide banner if user installs the app while session is active
    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setShowInstallPrompt(false);
    };
    
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallClick = () => {
    if (!deferredPrompt) return;
    
    // Show the install prompt
    deferredPrompt.prompt();
    
    // Wait for the user to respond to the prompt
    deferredPrompt.userChoice
      .then((choiceResult: {outcome: string}) => {
        if (choiceResult.outcome === 'accepted') {
          console.log('User accepted the install prompt');
        } else {
          console.log('User dismissed the install prompt');
        }
      })
      .catch((error: Error) => {
        console.error('Install prompt error:', error);
      })
      .finally(() => {
        setDeferredPrompt(null);
        setShowInstallPrompt(false);
      });
  };

  if (!active) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 bg-indigo-600 text-white p-4 flex justify-between items-center z-50 md:hidden">
      <div>
        <p className="font-medium">Install Hanabira for a better experience!</p>
        <p className="text-sm">Add to your home screen for quick access</p>
      </div>
      <div className="flex gap-2">
        <button 
          onClick={() => {
            try {
              localStorage.setItem('installPromptDismissedUntil', String(Date.now() + 7 * 24 * 60 * 60 * 1000));
            } catch {}
            setShowInstallPrompt(false);
          }} 
          className="px-3 py-1 rounded bg-indigo-500 hover:bg-indigo-400"
        >
          Later
        </button>
        <button 
          onClick={handleInstallClick} 
          className="px-3 py-1 rounded bg-white text-indigo-600 hover:bg-gray-100"
        >
          Install
        </button>
      </div>
    </div>
  );
}
