# Коллаж для блока выпивки

Файл: `public/assets/drinks-collage.png`.

Создан встроенным инструментом `imagegen`, с запросом прозрачного фона. Размещён в блоке «За всё хорошее!» между заголовком и описанием запаса от хозяев. На мобильном центрируется, на десктопе располагается в левой колонке.

## Финальный промпт

Generate a project-ready photographic scrapbook collage asset for a Russian home New Year party invitation website, matching nostalgic late-1990s / early-2000s family celebration. Landscape aspect ratio approximately 3:2, genuine transparent alpha background. A clear classic Russian vodka bottle with a simple restrained cream and red vintage paper label on the left, a dark green Becherovka herbal liqueur bottle with its recognizable yellow and blue label on the right, two small faceted crystal shot glasses at the front, one peeled mandarin and two small mandarin wedges tucked by the glass bases. Bottles slightly angled toward each other, glasses overlap bottle bottoms; whole objects fully visible and comfortably inside the frame. Photorealistic glass, liquid, labels and crystal reflections, warm flash-photo feel, slightly aged printed-photo grain, cream scissor-cut paper outlines and small realistic paper shadows. Add two tiny red five-point paper stars floating near upper sides. Charming domestic celebration rather than polished bar advertising. No table surface, no scenery, no background, no humans, no hands, no illustration or vector rendering, no headline text or extra typography. Bottle labels may be naturally rendered but avoid oversized legible writing. Palette forest green, cranberry red, warm cream and amber. Arrange as a compact balanced single cutout composition with transparent negative space around it, suitable for a 350px-wide website block.
## Карточки напитков

Созданы отдельными вызовами встроенного `imagegen` с прозрачным фоном:

- `public/assets/drink-champagne.png` — шампанское.
- `public/assets/drink-wine.png` — вино.
- `public/assets/drink-juice.png` — сок.

Финальные промпты получаются подстановкой соответствующего Subject в шаблон ниже.

Subject для шампанского: one green champagne bottle with gold foil on neck and a restrained cream vintage label, and one empty vintage faceted crystal champagne flute

Subject для вина: one dark glass bottle of red wine with a restrained cream and cranberry vintage label, and one vintage crystal wine glass containing a little red wine

Subject для сока: one nostalgic rectangular carton of orange juice with orange fruit illustration and a simple green and orange design, and one faceted Soviet-style glass filled with orange juice

Шаблон: Create one isolated photographic paper-cutout website asset for a nostalgic Russian home New Year party. Subject: {Subject}. Compact centered arrangement with bottle or carton upright and glass slightly overlapping its lower right. Entire objects comfortably within frame. Landscape 3:2 canvas, composition occupies about 70% of canvas width and 88% height. Warm flash photography, realistic glass and liquids, subtly aged printed photo grain, thin uneven cream paper scissor-cut outline, very small drop shadow only immediately under the objects. Match photographic scrapbook cutouts of vodka, Becherovka and crystal salad bowls: forest green, cranberry red, warm cream palette. Genuine transparent alpha background, absolutely NO solid background, background wash, radial halo, scenery, tabletop, people, hands, extra food, logos, headlines or text outside natural product labels. No vector or illustration. Production-ready cutout to be shown at 200px wide in a booking card.
