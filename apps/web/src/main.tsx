import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { Toaster } from 'sonner';
import { router } from './app/router';
import { startAuthListener } from './features/auth/store';
import './styles.css';

startAuthListener();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
    <Toaster
      theme="dark"
      position="bottom-right"
      richColors
      toastOptions={{ style: { background: '#1a1714', border: '1px solid #2f2a24', color: '#ece6da' } }}
    />
  </StrictMode>,
);
