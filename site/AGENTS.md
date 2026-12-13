# Prototype Instructions

## Киноклуб: принятые решения

- Визуальный источник: второй макет, `exec-80fc6da2-8d5b-4f3d-80fe-98f2d2e3f5ba.png`: минималистичный тёмный интерфейс, крупная типографика, три карточки, зелёная основная кнопка.
- Карточки раскрываются по одной либо все сразу. Повтор анимации не меняет подборку.
- «О фильме» открывает доступное модальное окно внутри сайта.
- История хранит всю тройку, победителя, даты и итоги обсуждения.
- Победитель исключается сразу после выбора; просмотр и обсуждение отмечаются отдельно. Проигравшие возвращаются в пул с равными шансами.
- Общее состояние публикуется из репозитория. LocalStorage хранит только локальное раскрытие карточек, не голоса или общую историю.
- Целевой хостинг — GitHub Pages; не публиковать в Sites.
- Правки пользователя: показывать постеры целиком, без обрезки; рубашки без зерна и светлого шума, в высоком разрешении и без потери качества.
- В интерфейсе и тексте для голосования вместо номера раунда — дата генерации подборки. В истории отдельно показывать дату выбора победителя и промежутки между подборками. Внутренние ID для управления сохраняются.
- Убрать выпадающий фильтр статусов; оставить отметки на фильмах и отдельную галочку скрытия просмотренного. Добавить полезные фильтры по десятилетию, стране и длительности; английские аннотации допустимы.
- Обновление подборок, победителей и итогов пользователь поручает ассистенту по своему запросу. Не добавлять общедоступные кнопки генерации, повторного случайного выбора или изменения истории. Кнопки раскрытия показывают только сохранённую тройку.

Run the local server yourself and open the preview in the browser available to this environment. Do not give the user server-start instructions when you can run it.

Before making substantial visual changes, use the Product Design plugin's `get-context` skill when the visual source is unclear or no longer matches the current goal. When the user gives durable prototype-specific design feedback, preferences, or decisions, record them in `AGENTS.md`.

When implementing from a selected generated mock, treat that image as the source of truth for layout, component anatomy, density, spacing, color, typography, visible content, and hierarchy.

Build app UI in `src/`. Keep `.openai/hosting.json`, `worker/index.js`, `scripts/prepare-sites-build.mjs`, and `tests/sites-worker.test.mjs` intact so the same local prototype can be handed to Sites. Before a Sites handoff, run `npm run build` and `npm run test:sites`; the build must leave `dist/client/index.html`, `dist/server/index.js`, and `dist/.openai/hosting.json`.
