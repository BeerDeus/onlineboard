import { createBrowserRouter } from 'react-router';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { CampaignHub, CampaignLayout } from '@/pages/campaign/CampaignLayout';
import { Invites } from '@/pages/campaign/Invites';
import { Library } from '@/pages/campaign/Library';
import { Members } from '@/pages/campaign/Members';
import { Overview } from '@/pages/campaign/Overview';
import { Settings } from '@/pages/campaign/Settings';
import { Table } from '@/pages/campaign/Table';
import { Dashboard } from '@/pages/Dashboard';
import { Join } from '@/pages/Join';
import { Landing } from '@/pages/Landing';
import { NotFound, RouteError } from '@/pages/NotFound';
import { AppLayout } from './AppLayout';

export const router = createBrowserRouter([
  { path: '/', element: <Landing />, errorElement: <RouteError /> },
  {
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    errorElement: <RouteError />,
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
              { path: 'members', element: <Members /> },
              { path: 'library', element: <Library /> },
              { path: 'invites', element: <Invites /> },
              { path: 'settings', element: <Settings /> },
            ],
          },
          { path: 'table', element: <Table /> },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]);
