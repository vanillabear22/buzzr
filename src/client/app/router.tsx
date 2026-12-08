import { createBrowserRouter, Navigate } from 'react-router';
import { Button } from '@/ui/button';

export const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/screen" replace /> },
  { path: '/host', element: (
      <main className="flex min-h-screen flex-col items-start gap-4 p-8">
        <h1 className="text-2xl font-semibold text-paper">Пульт ведущего</h1>
        <p className="text-haze">Заглушка экрана</p>
        <Button>Начать игру</Button>
      </main>
    ), },
  { path: '/screen', element: <div>Общий экран</div> },
  { path: '/play', element: <div>Игрок</div> },
  { path: '/join/:code', element: <div>Игрок</div> },
  { path: '/library', element: <div>Библиотека</div> },
]);
