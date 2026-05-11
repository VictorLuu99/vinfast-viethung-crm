import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from '@tanstack/react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { router } from './router';
import { queryClient } from './lib/queryClient';
import { AuthProvider } from './contexts/AuthContext';
import { UpdateAvailableToast } from './components/pwa/UpdateAvailableToast';
import './styles/globals.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
        <UpdateAvailableToast />
      </AuthProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);
