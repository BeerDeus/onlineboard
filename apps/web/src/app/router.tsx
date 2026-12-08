import { createBrowserRouter, Navigate, Outlet, useParams } from 'react-router';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { CampaignHub, CampaignLayout } from '@/pages/campaign/CampaignLayout';
import { CharacterPage } from '@/pages/campaign/CharacterPage';
import { Characters } from '@/pages/campaign/Characters';
import { CharacterWizard } from '@/pages/campaign/CharacterWizard';
import { Chronicles } from '@/pages/campaign/Chronicles';
import { Invites } from '@/pages/campaign/Invites';
import { Items } from '@/pages/campaign/Items';
import { Journal } from '@/pages/campaign/Journal';
import { Library } from '@/pages/campaign/Library';
import { Members } from '@/pages/campaign/Members';
import { Overview } from '@/pages/campaign/Overview';
import { Rules } from '@/pages/campaign/Rules';
import { Settings } from '@/pages/campaign/Settings';
import { Tables } from '@/pages/campaign/Tables';
import { Dashboard } from '@/pages/Dashboard';
import { Join } from '@/pages/Join';
import { Landing } from '@/pages/Landing';
import { NotFound, RouteError } from '@/pages/NotFound';
import { GMOnly } from '@/ui/GMOnly';
import { FullPageSpinner } from '@/ui/Spinner';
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
                  {
                    path: 'library',
                    element: (
                      <GMOnly>
                        <Library />
                      </GMOnly>
                    ),
                  },
                  {
                    path: 'rules',
                    element: (
                      <GMOnly>
                        <Rules />
                      </GMOnly>
                    ),
                  },
                  { path: 'characters', element: <Characters /> },
                  { path: 'characters/new', element: <CharacterWizard /> },
                  { path: 'characters/:aid', element: <CharacterPage /> },
                  {
                    path: 'items',
                    element: (
                      <GMOnly>
                        <Items />
                      </GMOnly>
                    ),
                  },
                  {
                    path: 'tables',
                    element: (
                      <GMOnly>
                        <Tables />
                      </GMOnly>
                    ),
                  },
                  {
                    path: 'scenario',
                    lazy: async () => {
                      const { Scenario } = await import('@/pages/campaign/Scenario');
                      return {
                        element: (
                          <GMOnly>
                            <Scenario />
                          </GMOnly>
                        ),
                      };
                    },
                    hydrateFallbackElement: <FullPageSpinner />,
                  },
                  {
                    path: 'automation',
                    lazy: async () => {
                      const { Automation } = await import('@/pages/campaign/Automation');
                      return {
                        element: (
                          <GMOnly>
                            <Automation />
                          </GMOnly>
                        ),
                      };
                    },
                    hydrateFallbackElement: <FullPageSpinner />,
                  },
                  { path: 'journal', element: <Journal /> },
                  { path: 'chronicles', element: <Chronicles /> },
                  { path: 'journal/:jid', element: <Journal /> },
                  { path: 'members', element: <Members /> },
                  {
                    path: 'invites',
                    element: (
                      <GMOnly>
                        <Invites />
                      </GMOnly>
                    ),
                  },
                  {
                    path: 'settings',
                    element: (
                      <GMOnly>
                        <Settings />
                      </GMOnly>
                    ),
                  },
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
        // Charge a la demande : PixiJS n'est telecharge qu'a l'ouverture de la table
        children: [
          {
            index: true,
            lazy: async () => ({ Component: (await import('@/features/table/TablePage')).TablePage }),
            hydrateFallbackElement: <FullPageSpinner label="Déroulement de la carte…" />,
          },
        ],
      },
    ],
  },
]);
