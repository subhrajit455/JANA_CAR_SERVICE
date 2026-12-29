import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

export interface ToastMessage {
  id: string;
  title: string;
  variant: 'success' | 'error' | 'info';
}

interface ToastContextValue {
  showToast: (title: string, variant?: ToastMessage['variant']) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback((title: string, variant: ToastMessage['variant'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, title, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="fixed bottom-20 right-4 z-50 flex flex-col gap-2 md:bottom-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`min-w-[240px] max-w-sm rounded-[8px] border px-4 py-3 text-sm font-medium shadow-sm ${
              t.variant === 'success'
                ? 'border-[#1E7F4F] bg-white text-[#1E7F4F]'
                : t.variant === 'error'
                  ? 'border-[#B3261E] bg-white text-[#B3261E]'
                  : 'border-[#14213D] bg-[#14213D] text-white'
            }`}
          >
            {t.title}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
