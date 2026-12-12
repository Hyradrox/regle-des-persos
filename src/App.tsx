import { lazy } from 'react';
import { createHashRouter, Link, RouterProvider, useRouteError } from 'react-router';
import { SessionProvider, useSessionState } from './backend/context';
import { Connexion } from './screens/Connexion';
import Home from './screens/Home';
import { ErrorBox, Loading } from './ui/components/basics';
import { Layout } from './ui/components/Layout';
import { UniverseProvider } from './ui/universe';

const Explorer = lazy(() => import('./screens/Explorer'));
const MediaPage = lazy(() => import('./screens/MediaPage'));
const Tops = lazy(() => import('./screens/Tops'));
const Library = lazy(() => import('./screens/Library'));
const Duels = lazy(() => import('./screens/Duels'));
const NewDuel = lazy(() => import('./screens/NewDuel'));
const DuelPage = lazy(() => import('./screens/DuelPage'));
const Family = lazy(() => import('./screens/Family'));
const MemberPage = lazy(() => import('./screens/MemberPage'));
const Profile = lazy(() => import('./screens/Profile'));
const NotFound = lazy(() => import('./screens/NotFound'));
const Defile = lazy(() => import('./screens/Defile'));
const Tournoi = lazy(() => import('./screens/Tournoi'));
const Menu = lazy(() => import('./screens/Menu'));
const Admin = lazy(() => import('./screens/Admin'));
const GamePage = lazy(() => import('./screens/jeux/GamePage'));
const PokemonGamePage = lazy(() => import('./screens/pokemon/PokemonGamePage'));

function RouteError() {
  const error = useRouteError();
  console.error(error);
  return (
    <div className="stack">
      <h1>Oups</h1>
      <ErrorBox error={error} />
      <Link className="btn btn-secondary" to="/">
        Retour à l’accueil
      </Link>
    </div>
  );
}

const router = createHashRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { index: true, element: <Home /> },
          { path: 'defile', element: <Defile /> },
          { path: 'tournoi', element: <Tournoi /> },
          { path: 'menu', element: <Menu /> },
          { path: 'explorer', element: <Explorer /> },
          { path: 'anime/:id', element: <MediaPage type="ANIME" /> },
          { path: 'manga/:id', element: <MediaPage type="MANGA" /> },
          { path: 'jeu/:id', element: <GamePage /> },
          { path: 'pokemon/:jeu', element: <PokemonGamePage /> },
          { path: 'tops', element: <Tops /> },
          { path: 'liste', element: <Library /> },
          { path: 'duels', element: <Duels /> },
          { path: 'duels/nouveau', element: <NewDuel /> },
          { path: 'duels/:id', element: <DuelPage /> },
          { path: 'famille', element: <Family /> },
          { path: 'membre/:id', element: <MemberPage /> },
          { path: 'profil', element: <Profile /> },
          { path: 'admin', element: <Admin /> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]);

export default function App() {
  const [state, refresh] = useSessionState();
  if (state.kind === 'loading') {
    return (
      <div className="auth-page">
        <main id="main" className="auth-card">
          <Loading />
        </main>
      </div>
    );
  }
  if (state.kind === 'error') {
    return (
      <div className="auth-page">
        <main id="main" className="auth-card">
          <h1>Connexion impossible</h1>
          <ErrorBox error={state.error} onRetry={refresh} />
        </main>
      </div>
    );
  }
  if (state.kind === 'signed-out') return <Connexion backend={state.backend} onSignedIn={refresh} />;
  return (
    <SessionProvider session={state.session}>
      <UniverseProvider>
        <RouterProvider router={router} />
      </UniverseProvider>
    </SessionProvider>
  );
}
