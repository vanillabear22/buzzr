import { ArrowRight, Layers, Monitor, Radio, Smartphone, Zap } from 'lucide-react';
import { Link } from 'react-router';
import { tokens } from '@/lib/token-store';
import { Button } from '@/ui/button';

function BoardIllustration() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute -right-7 -bottom-5 hidden w-64 rotate-[-12deg] grid-cols-3 gap-1.5 select-none lg:grid xl:w-72">
      {[100, 200, 300, 200, 400, 600, 300, 600, 900].map((price, i) => (
        <span key={i} className={`grid h-14 place-items-center rounded-lg border font-title text-lg font-bold ${i === 4 ? 'border-paper bg-paper text-stage shadow-xl' : 'border-white/15 bg-white/5 text-white/45'}`}>
          {price}
        </span>
      ))}
    </div>
  );
}

export function HomeScreen() {
  const session = tokens.getHost();

  return (
    <div className="min-h-dvh bg-ink font-sans">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-5 sm:px-8">
          <span className="grid size-9 place-items-center rounded-xl bg-paper text-ink">
            <Zap aria-hidden="true" className="size-5 fill-current" />
          </span>
          <span className="font-title text-2xl font-bold tracking-tight">Buzzr</span>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
        <h1 className="mb-6 font-title text-3xl font-semibold tracking-tight sm:text-4xl">Викторина для своей компании</h1>
        <div className="grid gap-4 md:grid-cols-[3fr_2fr]">
          <section className="relative isolate order-2 flex md:order-none flex-col items-start overflow-hidden rounded-3xl border border-white/15 bg-linear-to-br from-[#4c416c] via-[#342d50] to-stage p-6 sm:p-8">
            <BoardIllustration />
            <div className="relative flex h-full flex-col items-start lg:max-w-[58%]">
              <Radio aria-hidden="true" className="mb-6 size-7" />
              <h2 className="font-title text-xl font-semibold">Я ведущий</h2>
              <p className="mt-2 mb-7 text-pretty leading-relaxed text-paper/85">
                {session ? `Вернитесь в комнату ${session.code}, чтобы управлять игрой.` : 'Откройте комнату на своём компьютере, выберите пакет вопросов и пригласите игроков.'}
              </p>
              <Button asChild size="lg" className="mt-auto">
                <Link to="/host">{session ? 'Открыть пульт ведущего' : 'Создать игру'} <ArrowRight /></Link>
              </Button>
            </div>
          </section>
          <section className="order-1 flex flex-col items-start rounded-3xl border border-white/10 bg-stage md:order-none p-6 sm:p-8">
            <Smartphone aria-hidden="true" className="mb-6 size-7" />
            <h2 className="font-title text-xl font-semibold">Я игрок</h2>
            <p className="mt-2 mb-7 text-pretty leading-relaxed text-paper/80">
              Введите код от ведущего. Телефон станет вашей кнопкой для ответа.
            </p>
            <Button asChild size="lg" variant="outline" className="mt-auto">
              <Link to="/play">Присоединиться по коду <ArrowRight /></Link>
            </Button>
          </section>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <section className="flex flex-col items-start rounded-2xl border border-white/10 p-5 sm:p-6">
            <h2 className="flex items-center gap-3 text-lg font-semibold"><Monitor aria-hidden="true" className="size-5" /> Экран для зрителей</h2>
            <p className="mt-2 mb-4 text-sm leading-relaxed text-paper/70">Покажите вопросы и счёт на телевизоре или проекторе.</p>
            <Button asChild variant="outline" className="mt-auto"><Link to="/screen">Открыть общий экран</Link></Button>
          </section>
          <section className="flex flex-col items-start rounded-2xl border border-white/10 p-5 sm:p-6">
            <h2 className="flex items-center gap-3 text-lg font-semibold"><Layers aria-hidden="true" className="size-5" /> Свои вопросы</h2>
            <p className="mt-2 mb-4 text-sm leading-relaxed text-paper/70">Редактор тем, вопросов и ответов появится в будущей версии.</p>
            <p className="mt-auto rounded-full border border-white/15 px-3 py-1 text-sm text-paper/80">Скоро</p>
          </section>
        </div>
      </main>
    </div>
  );
}
