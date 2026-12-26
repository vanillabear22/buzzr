# Buzzr

[![Release](https://img.shields.io/github/v/release/vanillabear22/buzzr)](https://github.com/vanillabear22/buzzr/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/vanillabear22/buzzr/total)](https://github.com/vanillabear22/buzzr/releases)
[![CI](https://github.com/vanillabear22/buzzr/actions/workflows/ci.yml/badge.svg)](https://github.com/vanillabear22/buzzr/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Викторина для компании в одной комнате. Вопросы идут на телевизоре или ноутбуке, игроки жмут кнопку на своих телефонах. Нужна только общая Wi-Fi-сеть: интернет и приложения не нужны.

Играет пакеты вопросов `.siq` от SIGame, а свои пакеты можно собрать во встроенном редакторе.

![Партия на общем экране: выбор вопроса за 200, нажатие Бориса, правильный ответ и итоговый счёт](assets/demo.gif)

- Работает без интернета: сервер — ноутбук ведущего, телефоны подключаются по QR-коду.
- Телефон каждого игрока — его кнопка и его цвет на табло.
- Аукцион, кот в мешке, вопрос без риска, вопросы «для всех» и «ставка всех», финал со ставками.
- Редактор пакетов: собрать свой, сыграть и скачать `.siq` для друзей.
- Игра переживает перезапуск: комната вернётся с тем же счётом.

На телефонах работают последние версии Chrome, Safari (включая iPhone), Firefox и Edge.

> Проект в разработке. Нашли ошибку — напишите в [Issues](https://github.com/vanillabear22/buzzr/issues).

## Запуск

**Windows.** Скачайте `buzzr.exe` из [Releases](https://github.com/vanillabear22/buzzr/releases) и запустите, устанавливать ничего не нужно.

- SmartScreen предупредит о неподписанном файле: «Подробнее» → «Выполнить в любом случае».
- Windows спросит доступ к сети: разрешите, иначе телефоны не подключатся.
- Чтобы выйти, закройте окно Buzzr.

**macOS и Linux.** Нужны [Node.js](https://nodejs.org/) и [pnpm](https://pnpm.io/installation). В папке проекта:

```bash
pnpm install
pnpm build
pnpm start
```

Затем откройте `http://localhost:3000/`.

## Если что-то не работает

- **Телефон не открывает ссылку.** Он должен быть в той же Wi-Fi-сети, что и компьютер. Гостевые сети часто не пускают устройства друг к другу — подойдёт раздача Wi-Fi с телефона. Если адресов несколько (VPN, Docker), выберите другой в лобби.
- **Нет звука или видео.** Нажмите «Включить звук» на общем экране.
- **Buzzr закрылся посреди игры.** Запустите снова — комната вернётся с тем же счётом.
- **Игрок потерял связь.** Пусть снова откроет ту же ссылку — вернётся со своим счётом.
- **Buzzr сам закрылся.** Так бывает, если на компьютере нет Edge и Chrome: тогда сервер выключается через минуту без открытой комнаты. Установите Edge или Chrome.

## Разработка

Vite, React 19, TypeScript, Tailwind, shadcn/ui и Motion на клиенте; Node 22, Fastify 5 и Socket.IO на сервере; Zod для протокола. Игровая логика — чистая функция `reduce(state, action)` в `src/shared/`, сервер — единственный источник правды, каждая роль получает свой отфильтрованный view.

```bash
pnpm dev        # клиент и сервер с перезагрузкой
pnpm test       # Vitest
pnpm test:e2e   # Playwright
pnpm build:exe  # buzzr.exe (на Windows)
```

## Лицензия

[MIT](LICENSE).

Формат пакетов `.siq` создан для [SIGame](https://github.com/VladimirKhil/SI) (Владимир Хиль). Buzzr — независимый проект и с SIGame не связан.
