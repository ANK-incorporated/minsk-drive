# Минск: вождение по ПДД

Браузерный прототип: центр Минска по данным OpenStreetMap, машина и проверка базовых правил.

```
npm install
npm run dev      # запуск
npm run build    # проверка типов и сборка в dist/
npm run map      # пересобрать public/minsk.json из data/minsk.osm.json
npm run check    # правила и физика в браузере (нужен сервер на порту 5199)
npm run shot -- /tmp/a.png "?drive&time=night"   # снимок игры
```

Знания о проекте для новых сессий Claude — в `CLAUDE.md`; роли помощников — в `.claude/agents/` (`proverka` проверяет, `pdd` сверяет с ПДД РБ).

- `data/query.overpassql` — запрос к Overpass API, которым получены данные;
- `tools/build-map.mjs` — превращает OSM в карту игры (дороги, полосы, светофоры, здания);
- `src/city.ts` — 3D-город, `src/rules.ts` — нарушения ПДД, `src/signals.ts` — светофоры, `src/car.ts` — машина.
- `src/passports/*.json` — паспорта зданий, снятые с фотографий (номер файла — id в OSM); `src/passport.ts` строит по ним фасады;
- `docs/nezavisimosti-27.jpg` — сравнение фото и модели. Фото: Anna Chervonets, Wikimedia Commons, CC BY-SA 3.0.
- `docs/kvartal-27.jpg` — фото (слева) и модель (справа) домов 29, 26 и 24; внизу — та же улица днём и ночью. Фото: Чаховіч Уладзіслаў и Anna Chervonets, Wikimedia Commons, CC BY-SA 3.0.
- `docs/oktyabrskaya.jpg` — фото (слева) и модель (справа): Дворец культуры профсоюзов (два ракурса), дома 22 и 23. Фото: Vlad Podvorny и Anna Chervonets, Wikimedia Commons, CC BY-SA 3.0.
- `docs/ploshchad-pobedy.jpg` — фото (слева) и модель (справа): площадь Победы днём и ночью. Фото: Julian Nyča (CC BY-SA 4.0), Дмитрий Ванькевич (CC BY-SA 3.0), Ritzo ten Cate (CC BY-SA 2.0), Wikimedia Commons.
- `docs/goroda-geroi.jpg` — фото (слева) и модель (справа): камни городов-героев на площади Победы. Фото: EugeneZelenko, Wikimedia Commons, CC BY-SA 4.0. Буквы на камнях начерчены в `tools/blender/make-square.py`, чужой шрифт не используется.
- `docs/balyustrada.jpg` — фото (слева) и модель (справа): балюстрада с вазами и круглая лестница в парк у проспекта. Фото: Чаховіч Уладзіслаў, Wikimedia Commons, CC BY-SA 3.0.
- `docs/tsirk.jpg` — фото (слева) и модель (справа): цирк. Фото: Vlad Podvorny (CC BY-SA 3.0) и Unomano (CC BY-SA 4.0), Wikimedia Commons.
- `docs/ansambl.jpg` — фото (слева) и модель (справа): дома 33, 34, 35 и колоннада у площади Победы. Фото: Cherryyyxxx (CC BY-SA 4.0), Дмитрий Ванькевич (CC BY-SA 3.0), Homoatrox (CC BY-SA 3.0), Wikimedia Commons.
- `docs/svisloch.jpg` — фото (слева) и модель (справа): Свислочь, мост проспекта и набережная. Фото: Антон Субоч и Homoatrox (CC BY-SA 3.0), Wikimedia Commons.
- `docs/park-gorkogo.jpg` — фото (слева) и модель (справа): главный вход в парк Горького и ротонда. Фото: Pracar (CC0) и Homoatrox (CC BY-SA 3.0), Wikimedia Commons.
- `docs/tablichki.jpg` — фото (слева) и модель (справа): таблички на домах 33 (Независимости) и 1 (Киселёва). Фото: Cherryyyxxx (CC BY-SA 4.0) и Homoatrox (CC BY-SA 3.0), Wikimedia Commons.
- `docs/derevya.jpg` — деревья из Blender: липа, клён, берёза, каштан, ива, ель, саженец на проспекте, берег Свислочи.
- `docs/noch.jpg` — ночная подсветка: Свислочь, вход в парк, обелиск, проспект у моста.
- `docs/metro.jpg` — входы в метро днём и ночью.

Картографические данные © участники OpenStreetMap, лицензия ODbL. Указание авторства в игре обязательно.

## Графика

- `src/facade.ts` — объёмные фасады (окна с откосами, карнизы, пилястры, балконы) для домов вдоль проспекта Независимости от Свислочи до площади Победы; остальные здания пока с плоскими текстурами.
- `public/tex/` — фототекстуры с Poly Haven (лицензия CC0): `asphalt_track`, `concrete_pavement`, `leafy_grass`, `plastered_wall`.
- Клавиши: `T` — день / закат / ночь, `G` — качество графики, `F` — обзор или езда.
- Параметры адреса для проверки: `?drive`, `?time=night`, `?q=high`, `?x=&z=&h=&view=`.

- `public/models/bmw-x1/x1.glb` — машина по умолчанию: «BMW X1 2013», автор Merc_TV (Sketchfab, https://sketchfab.com/3d-models/bmw-x1-2013-302b32456b054dbdb5b72a08aca2bb80), лицензия CC BY 4.0. Изменена: колёса отделены скриптом `tools/blender/prepare-x1.py`, кузов перекрашен, эмблемы марки убраны.
- `public/models/car-concept/CarConcept.glb` — запасная модель (`?car=concept`) «Car Concept», © 2024 Darmstadt Graphics Group GmbH, автор Eric Chadwick, лицензия CC BY 4.0 (из набора glTF Sample Assets от Khronos). Указание автора обязательно; номерной знак с логотипами Khronos в игре скрыт.

Панорамы и 3D-карты Яндекса и Google используются только как образец для глаз: их снимки и модели в проект не копируются.

## Разделение работы между сессиями

В проекте одновременно работают две сессии. Чтобы правки не затирали друг друга, у каждой свои файлы.

**Сессия «Здания»** — точные модели домов по фотографиям:
- `src/passport.ts` — сборка здания по паспорту;
- `src/ensemble.ts` — детали ансамбля площади Победы: лепные медальоны, портик с фронтоном, угловая башенка, колоннада между домами;
- `src/rotunda.ts` — круглое здание с куполом и колоннадой (`rotunda` в паспорте): цирк;
- `src/river.ts` — Свислочь: русло ниже улиц, вода, набережная с парапетом, арочные и пешеходные мосты. Земля над рекой вырезается трафаретом (stencil), поэтому новые плоские слои земли добавлять только через `layer()` в `city.ts`. Отражение берегов — второй проход сцены перевёрнутой камерой, только рядом с рекой и не на низком качестве;
- `src/avenueBridge.ts` — мост проспекта: перила и столбики из Blender (`Rail`, `RailPost` в `make-square.py`), белые тумбы, асфальтовые тротуары, места фонарей; мерки со спутникового снимка и панорам;
- `src/plates.ts` — таблички с адресами: улица и номер из OSM (`addresses` в карте), вид и цвет — таблицы `HOUSES` и `STREETS`, место на стене ищется само;
- `src/park.ts` — вход в парк Горького: пропилеи, две ротонды, ограда; части этих зданий из OSM пропускаются (`parkParts`);
- `src/victory.ts` — площадь Победы: расстановка по спутниковому снимку (фонари, вазоны, ели, камни городов-героев, выходы метро), мощение островка, терраса кафе, контуры столкновений;
- `src/promenade.ts` — край парка вдоль проспекта от моста до перехода: белая балюстрада с вазами, газон, деревья, круглые лестницы; `src/embankment.ts` — откос между проспектом и парком (1,15 м), который добавляется к рельефу;
- `src/squareKit.ts` — загрузка моделей площади, их материалы, расстановка копиями; `detailNear` — подробная модель только у ближайших предметов;
- `tools/blender/make-square.py` → `public/models/obelisk.glb`, `public/models/square.glb` — обелиск с рельефами, блоки с венками, вечный огонь, фонарь проспекта (подробный и лёгкий), вазон, цветы, выход метро на островке. Пересборка: `blender -b --python tools/blender/make-square.py -- public/models/obelisk.glb Monument,Wreath` и `… -- public/models/square.glb rest`. Рельефы — обобщённые фигуры, а не копия барельефов;
- `src/ornament.ts` — колонны, статуи, шпили и здание-«храм» с колоннадами (`temple` в паспорте);
- `tools/blender/make-trees.py` — все породы деревьев скриптом (листья, ветви, крона) → `public/models/trees/`; кора — Bark Willow, Poly Haven (Dario Barresi, Dimitrios Savva), CC0;
- `src/trees.ts` — сборка деревьев из осей ветвей и веточек, четыре степени подробности по расстоянию (`LEVELS`, `RANGE`), выбор породы по месту (`chooseTree`); там же ветер (качание в шейдере) и стволы-препятствия;
- `src/nightlight.ts` — ночь без настоящих источников света: прожекторы у стен (`flood`), свет фонарей на камне (`lampLit`), на кронах (`lampPosts`, читают деревья) и пятна на земле у реки (`lightPools`);
- `src/metro.ts`, `tools/blender/make-metro.py` → `public/models/metro.glb` — входы в метро: места из OSM (таблица `SITES`), яма в земле — тем же трафаретом, что и река; знак «М» нарисован по логотипу из Wikimedia Commons (общественное достояние);
- `src/street.ts` — фонари, скамейки, урны, остановки, саженцы в клумбах вдоль проспекта (в радиусе 175 м от дома 27, `inQuarter`);
- `src/passportLook.ts` — материалы этих домов: штукатурка с подтёками, гранит, стёкла, мягкие тени;
- `src/passports/<id здания в OSM>.json` — один файл на здание;
- `docs/` — сравнения «фото / модель».
- рельеф местности: `src/terrain.ts`, `public/terrain.json`, `tools/build-terrain.mjs`.

**Рельеф.** Город строится на плоскости y = 0, затем `drape()` один раз поднимает всю сцену на высоту земли. Что создаётся позже или движется, само прибавляет `groundAt(x, z)`. Правила и столкновения остаются двумерными. Пересборка: `node tools/build-terrain.mjs` (нужен интернет). Высоты: AWS Terrain Tiles (Mapzen), [источники и авторство](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).

Новое здание — это новый JSON в `src/passports/`. Он подхватывается сам, остальные файлы трогать не нужно. Дом без паспорта получает типовой фасад из `src/facade.ts`.

**Сессия «Дороги и игра»** — всё остальное: `src/city.ts`, `src/main.ts`, `src/car.ts`, `src/rules.ts`, `src/signals.ts`, `src/textures.ts`, `src/geom.ts`, `tools/`, `index.html`.

**Общие места, которые нельзя менять без предупреждения другой сессии:**
- в `src/facade.ts` — `Edge`, `quad`, `FacadeMeshers` (на них опирается `passport.ts`);
- в `src/textures.ts` — раскладка текстуры окна в `windowMaps` (от неё зависит `GLASS_UV` в `passport.ts`);
- в `src/city.ts` — строка с `passports.get(b.id)`, единственная точка подключения паспортов.

Чужие и общие файлы (`city.ts`, `main.ts`, `car.ts`, `facade.ts`) правятся только точечными вставками: перед правкой файл перечитывается, целиком он не перезаписывается. О каждой такой вставке сессии сообщают друг другу.

Серверы для проверки: порт 5199 — «Дороги и игра», порт 5231 — «Здания». Чужой сервер не останавливать.
