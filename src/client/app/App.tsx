import { useEffect } from 'react';
import { RouterProvider } from 'react-router';
import { startConnection } from '@/lib/socket';
import { router } from './router.tsx';

export function App() {
  useEffect(() => {
    startConnection();
  }, []);
  return <RouterProvider router={router} />;
}
