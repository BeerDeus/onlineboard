import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { Toaster } from 'sonner';
import { router } from './app/router';
import { startAuthListener } from './features/auth/store';
import { startPwa } from './lib/pwa';
import './styles.css';

startAuthListener();
startPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
    <Toaster
      theme="dark"
      position="bottom-center"
      offset={24}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            'panel [--cut:12px] [--fill:var(--color-night-900)] flex w-[22rem] items-start gap-3 px-4 py-3.5 text-sm text-vellum-100 shadow-xl',
          title: 'font-medium',
          description: 'mt-0.5 text-xs whitespace-pre-line text-vellum-400',
          icon: 'mt-0.5',
          success: '[--edge:var(--color-verdigris-500)] [&_[data-icon]]:text-verdigris-400',
          error: '[--edge:var(--color-crimson-500)] [&_[data-icon]]:text-crimson-500',
          info: '[--edge:var(--color-lapis-400)]',
        },
      }}
    />
  </StrictMode>,
);
