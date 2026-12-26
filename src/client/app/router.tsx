import { Library } from '@/screens/editor/Library';
import { EditorScreen } from '@/screens/editor/EditorScreen';
import { createBrowserRouter } from 'react-router';
import { HomeScreen } from '@/screens/home/HomeScreen';
import { HostScreen } from '@/screens/host/HostScreen';
import { PlayEntry, PlayRoute } from '@/screens/play/PlayRoute';
import { ScreenEntry, ScreenRoute } from '@/screens/screen/ScreenRoute';

export const router = createBrowserRouter([
  { path: '/', element: <HomeScreen /> },
  { path: '/editor', element: <Library /> },
  { path: '/editor/:id', element: <EditorScreen /> },
  { path: '/host', element: <HostScreen /> },
  { path: '/tv', element: <ScreenEntry /> },
  { path: '/tv/:code', element: <ScreenRoute /> },
  // прежний адрес экрана: ссылки на него продолжают работать
  { path: '/screen', element: <ScreenEntry /> },
  { path: '/screen/:code', element: <ScreenRoute /> },
  { path: '/play', element: <PlayEntry /> },
  { path: '/play/:code', element: <PlayRoute /> },
  { path: '/join/:code', element: <PlayRoute /> },
  // витрина общих элементов UI; в сборку не попадает
  ...(import.meta.env.DEV ? [{ path: '/dev/ui', lazy: () => import('@/screens/dev/UiPreview') }] : []),
]);
