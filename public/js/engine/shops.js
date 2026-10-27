// Где купить. Сайт не магазин: цены здесь — ориентир, а купить деталь можно у продавца.
// Ссылка ведёт в поиск магазина по названию детали. Партнёрскую метку, если она появится,
// добавлять здесь — в одном месте для всего сайта.

const SHOPS = [
  { id: "dns", name: "DNS", home: "https://www.dns-shop.ru/", search: "https://www.dns-shop.ru/search/?q=" },
];

/** Магазин по подписи источника цен («DNS», «DNS, Самара») или null, если такого не знаем. */
export function shopFor(source) {
  const s = String(source ?? "").trim().toLowerCase();
  // Первое слово подписи: после него может идти город — «DNS, Самара», «DNS Самара».
  const first = s.split(/[\s,;(]+/)[0];
  return SHOPS.find((x) => [x.id, x.name.toLowerCase()].some((k) => k === s || k === first)) ?? null;
}

/** Что искать: название без пометок в скобках вроде «(155mm)» и «(2x8)». */
export function searchQuery(item) {
  return String(item?.name ?? "").replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
}

/** Ссылка на поиск детали в магазине: { shop, url } или null, если искать нечего. */
export function shopLink(item, source) {
  const q = searchQuery(item);
  if (!q) return null;
  const shop = shopFor(source) ?? SHOPS[0];
  return { shop: shop.name, url: shop.search + encodeURIComponent(q) };
}

/** Главная страница магазина-источника цен или null. */
export function shopHome(source) {
  const shop = shopFor(source);
  return shop ? { shop: shop.name, url: shop.home } : null;
}
