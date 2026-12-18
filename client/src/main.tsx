import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@fontsource-variable/inter';
import './styles/global.css';
import './styles/layouts.css';
import App from './App';
import { AuthProvider } from './auth/AuthContext';
import { ToastProvider } from './components/ui';
import { ApiError } from './lib/api';
import { CompareProvider } from './lib/compare';
import { LangProvider } from './lib/i18n';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <LangProvider>
        <ToastProvider>
          <CompareProvider>
            <App />
          </CompareProvider>
        </ToastProvider>
        </LangProvider>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
