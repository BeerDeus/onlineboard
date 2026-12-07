import { createBrowserRouter, Navigate, Outlet, useParams } from 'react-router';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { TablePage } from '@/features/table/TablePage';
import { CampaignHub, CampaignLayout } from '@/pages/campaign/CampaignLayout';
import { Invites } from '@/pages/campaign/Invites';
import { Library } from '@/pages/campaign/Library';
import { Members } from '@/pages/campaign/Members';
import { Overview } from '@/pages/campaign/Overview';
import { Settings } from '@/pages/campaign/Settings';
import { Dashboard } from '@/pages/Dashboard';
import { Join } from '@/pages/Join';
import { Landing } from '@/pages/Landing';
import { NotFound, RouteError } from '@/pages/NotFound';
import { AppLayout } from './AppLayout';

function LegacyTableRedirect() {
  const { cid } = useParams();
  return <Navigate to={`/play/${cid}`} replace />;
}

export const router = createBrowserRouter([
  { path: '/', element: <Landing />, errorElement: <RouteError /> },
  {
    element: (
      <RequireAuth>
        <Outlet />
      </RequireAuth>
    ),
    errorElement: <RouteError />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { path: '/app', element: <Dashboard /> },
          { path: '/join/:cid/:code', element: <Join /> },
          {
            path: '/app/c/:cid',
            element: <CampaignLayout />,
            children: [
              {
                element: <CampaignHub />,
                children: [
                  { index: true, element: <Overview /> },
                  { path: 'library', element: <Library /> },
                  { path: 'members', element: <Members /> },
                  { path: 'invites', element: <Invites /> },
                  { path: 'settings', element: <Settings /> },
                ],
              },
              { path: 'table', element: <LegacyTableRedirect /> },
            ],
          },
          { path: '*', element: <NotFound /> },
        ],
      },
      // Table de jeu : plein ecran, hors de la mise en page applicative
      {
        path: '/play/:cid',
        element: <CampaignLayout />,
        children: [{ index: true, element: <TablePage /> }],
      },
    ],
  },
]);
