"use client";

import React, { createContext, useContext, useState, useCallback } from 'react';
import AppToast from './AppToast';

interface ToastData {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  message: string;
  description?: string;
  duration?: number;
  actionUrl?: string;
  actionLabel?: string;
  /** In-app action (e.g. Undo) - a button labelled actionLabel; the toast
      closes after it runs. */
  onAction?: () => void;
}

interface ToastContextValue {
  showToast: (toast: Omit<ToastData, 'id'>) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return context;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastData[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const showToast = useCallback((toast: Omit<ToastData, 'id'>) => {
    const id = Math.random().toString(36).substring(2, 9);
    const newToast = { ...toast, id };
    
    setToasts((prev) => [...prev, newToast]);

    // Auto-dismiss after duration
    const duration = toast.duration || 5000;
    setTimeout(() => {
      dismissToast(id);
    }, duration);
  }, [dismissToast]);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      
      {/* Toast Container */}
      {/* Above every sheet and overlay (word sheet z-[75], stage z-[60], the
          parser's desktop word side panel at z-index 1000) - a toast confirming
          an action taken inside a sheet must not render under it. */}
      <div className="fixed bottom-4 right-4 z-[1100] flex flex-col gap-2 pointer-events-none">
        {toasts.map((toast) => (
          <AppToast
            key={toast.id}
            id={toast.id}
            type={toast.type}
            message={toast.message}
            description={toast.description}
            actionUrl={toast.actionUrl}
            actionLabel={toast.actionLabel}
            onAction={toast.onAction}
            onDismiss={dismissToast}
          />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
