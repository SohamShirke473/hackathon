// Local browser QA harness only. Production entry and authentication are unchanged.
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router';
import { useEffect } from 'react';
import { PlanPage } from '../src/routes/plan-page.tsx';
import { NewPlanDialog } from '../src/features/plans/components/NewPlanDialog.tsx';
import { env } from '../src/env.ts';
import { ThemeProvider } from '../src/components/theme-provider.tsx';
import '../src/index.css';

if (!env.VITE_USE_MOCK_API || !['localhost', '127.0.0.1'].includes(location.hostname))
  throw new Error('This UI harness requires a loopback server and VITE_USE_MOCK_API=true.');

// Persist only the mock route so a browser refresh exercises saved intake state.
const remembered = sessionStorage.getItem('intake-qa-route') ?? '/plans';
export function RememberRoute() {
  const location = useLocation();
  useEffect(() => {
    sessionStorage.setItem('intake-qa-route', location.pathname);
  }, [location.pathname]);
  return null;
}
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={new QueryClient()}>
    <ThemeProvider>
      <MemoryRouter initialEntries={[remembered]}>
        <RememberRoute />
        <p className="border-b bg-muted p-3 text-sm">Local UI verification — synthetic data only</p>
        <Routes>
          <Route
            path="/plans"
            element={
              <div className="p-8">
                <h1 className="mb-5 text-2xl">Test the Q&A flow</h1>
                <NewPlanDialog />
              </div>
            }
          />
          <Route path="/plans/:planId" element={<PlanPage />} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>
  </QueryClientProvider>
);
