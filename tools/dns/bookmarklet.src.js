// Букмарклет «Цены DNS» для PC Builder.
// Закладка в браузере: на странице dns-shop.ru (каталог, поиск или товар) одно нажатие
// собирает код товара, название, цену и наличие с той страницы, которую ты видишь.
// Собранное копится между страницами (в localStorage сайта DNS), кнопка «Скачать CSV»
// отдаёт всё одним файлом. Дальше: node tools/dns-prices.js (см. tools/dns/README.md).
//
// Ничего не отправляет и сам по страницам не ходит: читает только открытую страницу.
// Ссылку для закладки собирает команда: node tools/dns-prices.js bookmarklet
(() => {
  const KEY = "pcb-dns-rows";
  const PANEL = "pcb-dns-panel";

  const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

  /** «51 499 ₽» → 51499. Если внутри есть старая цена (скидка), берём текст самого блока, без вложенных. */
  function priceOf(el) {
    if (!el) return null;
    let own = "";
    for (const n of el.childNodes) if (n.nodeType === 3) own += n.textContent;
    const text = /\d/.test(own) ? own : el.textContent;
    const m = String(text).replace(/[\s  ]/g, "").match(/\d+/);
    return m ? Number(m[0]) : null;
  }

  function cityName() {
    const el = document.querySelector("[data-city-name]");
    if (el?.dataset.cityName) return clean(el.dataset.cityName);
    const m = document.documentElement.innerHTML.match(/"cityName":"([^"]+)"/);
    return m ? m[1] : "";
  }

  /** Карточки каталога и поиска. */
  function fromList() {
    const rows = [];
    for (const card of document.querySelectorAll(".catalog-product[data-code]")) {
      const a = card.querySelector(".catalog-product__name") || card.querySelector('a[href*="/product/"]');
      rows.push({
        code: card.dataset.code,
        name: clean(a?.textContent),
        price: priceOf(card.querySelector(".product-buy__price")),
        avail: card.dataset.availStatus || "",
        url: a?.href || "",
      });
    }
    return rows;
  }

  /** Страница товара: разметка schema.org, а если её нет — заголовок и цена со страницы. */
  function fromProduct() {
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      let d;
      try {
        d = JSON.parse(s.textContent);
      } catch {
        continue;
      }
      if (d?.["@type"] !== "Product" || !d.sku) continue;
      const offer = Array.isArray(d.offers) ? d.offers[0] : d.offers;
      const inStock = /InStock|PreOrder/i.test(offer?.availability || "");
      return [{
        code: String(d.sku),
        name: clean(d.name),
        price: offer?.price != null ? Math.round(Number(offer.price)) : null,
        avail: offer?.availability ? (inStock ? "now" : "out_of_stock") : "",
        url: offer?.url || document.querySelector('link[rel="canonical"]')?.href || location.href,
      }];
    }
    const code = (document.querySelector(".product-card-top__code")?.textContent || "").match(/\d+/)?.[0];
    const name = clean(document.querySelector("h1")?.textContent);
    if (!code || !name) return [];
    return [{ code, name, price: priceOf(document.querySelector(".product-buy__price")), avail: "", url: location.href }];
  }

  function load() {
    try {
      return JSON.parse(localStorage.getItem(KEY) || "{}");
    } catch {
      return {};
    }
  }
  function save(all) {
    try {
      localStorage.setItem(KEY, JSON.stringify(all));
      return true;
    } catch {
      return false;
    }
  }

  const csvCell = (v) => {
    const s = v == null ? "" : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  /** Что на этой странице, для имени файла: запрос поиска, название раздела или код товара. */
  function pageLabel() {
    const q = new URLSearchParams(location.search).get("q");
    if (q) return q;
    if (/\/product\//.test(location.pathname) && page.length === 1) return `товар ${page[0].code}`;
    return clean(document.querySelector("h1")?.textContent) || "dns";
  }

  /**
   * dns-Самара-2026-10-27_10-45_ryzen 5 8400_37шт.csv: город, местные дата и время, последняя страница,
   * сколько всего собрано. В файле — всё собранное с начала, а не только эта страница.
   */
  function fileName(total) {
    const safe = (s, max) => String(s).replace(/[\\/:*?"<>|\s]+/g, " ").trim().slice(0, max).trim() || "dns";
    const d = new Date();
    const two = (n) => String(n).padStart(2, "0");
    const date = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}_${two(d.getHours())}-${two(d.getMinutes())}`;
    return `dns-${safe(city || "город", 30)}-${date}_${safe(pageLabel(), 40)}_${total}шт.csv`;
  }

  function download(all) {
    const head = ["код", "название", "цена", "наличие", "ссылка", "город", "когда"];
    const rows = Object.values(all).map((r) => [r.code, r.name, r.price ?? "", r.avail, r.url, r.city, r.at]);
    const text = "﻿" + [head, ...rows].map((r) => r.map(csvCell).join(";")).join("\r\n") + "\r\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    a.download = fileName(Object.keys(all).length);
    document.body.append(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
  }

  // ------------------------------------------------------------ сбор
  const found = fromList();
  const page = found.length ? found : fromProduct();
  const city = cityName();
  const at = new Date().toISOString();
  const all = load();
  let added = 0;
  let noPrice = 0;
  for (const r of page) {
    if (!r.code) continue;
    if (!all[r.code]) added++;
    if (r.price == null) noPrice++;
    all[r.code] = { ...r, city, at };
  }
  const saved = save(all);
  const total = Object.keys(all).length;

  // ------------------------------------------------------------ панель
  document.getElementById(PANEL)?.remove();
  const box = document.createElement("div");
  box.id = PANEL;
  box.style.cssText =
    "position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:340px;padding:14px 16px;border-radius:12px;" +
    "background:#16202a;color:#f3f6f9;font:14px/1.4 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.35)";
  const line = (text, bold) => {
    const p = document.createElement("div");
    p.textContent = text;
    if (bold) p.style.fontWeight = "700";
    box.append(p);
  };
  const button = (text, onClick) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.style.cssText = "margin:10px 8px 0 0;padding:6px 12px;border:0;border-radius:8px;background:#2b8ac6;color:#fff;font:inherit;cursor:pointer";
    b.onclick = onClick;
    box.append(b);
    return b;
  };

  line("PC Builder · цены DNS", true);
  if (!page.length) line("На этой странице не нашёл товаров. Открой каталог, поиск или страницу товара.");
  else line(`С этой страницы: ${page.length}${added ? `, новых ${added}` : ""}${noPrice ? `, без цены ${noPrice}` : ""}.`);
  line(`Всего собрано: ${total}${city ? ` · город ${city}` : ""}.`);
  if (!saved) line("Не получилось сохранить в браузере: скачай CSV сейчас, иначе собранное с этой страницы потеряется.");
  if (total) button("Скачать CSV", () => download(all));
  if (total)
    button("Очистить", () => {
      try {
        localStorage.removeItem(KEY);
      } catch {
        /* нечего чистить */
      }
      box.remove();
    });
  button("Закрыть", () => box.remove());
  document.body.append(box);
})();
