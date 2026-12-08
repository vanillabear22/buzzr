import { createBrowserRouter } from 'react-router';
import { HomeScreen } from '@/screens/home/HomeScreen';
import { HostScreen } from '@/screens/host/HostScreen';
import { PlayEntry, PlayRoute } from '@/screens/play/PlayRoute';
import { ScreenEntry, ScreenRoute } from '@/screens/screen/ScreenRoute';

export const router = createBrowserRouter([
  { path: '/', element: <HomeScreen /> },
  { path: '/host', element: <HostScreen /> },
  { path: '/screen', element: <ScreenEntry /> },
  { path: '/screen/:code', element: <ScreenRoute /> },
  { path: '/play', element: <PlayEntry /> },
  { path: '/play/:code', element: <PlayRoute /> },
  { path: '/join/:code', element: <PlayRoute /> },
]);
