'use client';

import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { useState } from 'react';
import { AuthProvider } from '@/context/auth-context';
import { ConfirmProvider } from '@/components/ui/ConfirmProvider';

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        // A 403 means the signed-in role may not see this data: tell the layout so it can say so.
        queryCache: new QueryCache({
          onError: (error) => {
            if ((error as { response?: { status?: number } })?.response?.status === 403 && typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('cr:forbidden'));
            }
          },
        }),
        defaultOptions: {
          queries: {
            // Retrying a refused or missing request only delays the answer.
            retry: (count, error) => {
              const status = (error as { response?: { status?: number } })?.response?.status;
              return !(status === 401 || status === 403 || status === 404) && count < 2;
            },
            staleTime: 60 * 1000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <ConfirmProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          {children}
          {process.env.NODE_ENV === 'development' && <ReactQueryDevtools initialIsOpen={false} />}
        </AuthProvider>
      </QueryClientProvider>
    </ConfirmProvider>
  );
}

