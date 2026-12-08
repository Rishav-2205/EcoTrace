import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from '@/context/ThemeContext';
import { ToastProvider } from '@/context/ToastContext';
import { WorkspaceProvider } from '@/context/WorkspaceContext';
import { LandingPage } from '@/pages/LandingPage';
import { WorkspaceLayout } from '@/components/layout/WorkspaceLayout';
import { OverviewPage } from '@/pages/workspace/OverviewPage';
import { ProductsPage } from '@/pages/workspace/ProductsPage';
import { ProductDetailPage } from '@/pages/workspace/ProductDetailPage';
import { DocumentsPage } from '@/pages/workspace/DocumentsPage';
import { ValidationPage } from '@/pages/workspace/ValidationPage';
import { ComplianceAssessmentPage } from '@/pages/workspace/ComplianceAssessmentPage';
import { RecommendationsPage } from '@/pages/workspace/RecommendationsPage';
import { SettingsPage } from '@/pages/workspace/SettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <WorkspaceProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/" element={<LandingPage />} />

                <Route path="/workspace" element={<WorkspaceLayout />}>
                  <Route index element={<OverviewPage />} />
                  <Route path="products" element={<ProductsPage />} />
                  <Route path="products/:productId" element={<ProductDetailPage />} />
                  <Route path="documents" element={<DocumentsPage />} />
                  <Route path="validation" element={<ValidationPage />} />
                  <Route path="assessment" element={<ComplianceAssessmentPage />} />
                  <Route path="recommendations" element={<RecommendationsPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </WorkspaceProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
