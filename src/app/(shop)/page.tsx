// src/app/(shop)/page.tsx
// الصفحة الرئيسية — Server Component مع ISR. مربوطة بـ:
//   GET /api/categories
//   GET /api/products?status=ACTIVE&sort=bestselling&limit=8
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Leaf, Truck, CreditCard, Star, DollarSign, Coffee, Flower2, Sprout } from "lucide-react";
import { JsonLd } from "@/components/seo/JsonLd";

export const revalidate = 300;

const BASE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

type Category = { id: string; nameAr: string; nameEn: string; slug: string };
type Product = {
  id: string; nameAr: string; nameEn: string; slug: string;
  price: number | string; compareAtPrice?: number | string | null;
  images?: string[]; stock?: number; reservedStock?: number;
  category?: { nameAr: string; nameEn: string } | null;
};

async function api<T>(path: string): Promise<T[]> {
  try {
    const res = await fetch(`${BASE}${path}`, { next: { revalidate } });
    if (!res.ok) return [];
    const json = await res.json();
    if (!json?.success) return [];
    const d = json.data;
    return Array.isArray(d) ? d : (d?.items ?? d?.products ?? []);
  } catch {
    return [];
  }
}

// نقاط تألق خافتة في الـ Hero (زخرفة CSS فقط)
const sparks = [
  { top: "18%", left: "10%", size: 3, delay: "0s" },
  { top: "74%", left: "44%", size: 3, delay: "1.6s" },
  { top: "28%", left: "90%", size: 3, delay: "2.6s" },
] as const;

const money = (v: number | string, locale: string) =>
  new Intl.NumberFormat(locale === "ar" ? "ar-SA-u-nu-latn" : "en-US", {
    style: "currency", currency: "USD",
  }).format(Number(v));

function ProductCard({ p, locale, soldOut }: { p: Product; locale: string; soldOut: string }) {
  const isAr = locale === "ar";
  const name = isAr ? p.nameAr : p.nameEn;
  const available = Math.max(0, (p.stock ?? 1) - (p.reservedStock ?? 0));
  const onSale = p.compareAtPrice && Number(p.compareAtPrice) > Number(p.price);
  const pct = onSale
    ? Math.round((1 - Number(p.price) / Number(p.compareAtPrice)) * 100)
    : 0;
  return (
    <Link
      href={`/products/${p.slug}`}
      className="group block transition-transform duration-200 hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--h-accent)]"
    >
      <div className="relative aspect-[4/5] overflow-hidden rounded-[var(--h-r-lg)] border border-[var(--border-color)] bg-[var(--h-surface)] transition-[box-shadow,border-color] duration-200 group-hover:border-[var(--border-color-strong)] group-hover:shadow-[var(--shadow-md)]">
        {p.images?.[0] && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.images[0]} alt={name} loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
        )}
        {available === 0 && (
          <span className="absolute start-3 top-3 rounded-full bg-[var(--brand-ink)] px-3 py-1 text-xs text-[#f0e6d3]">
            {soldOut}
          </span>
        )}
        {onSale && available > 0 && pct > 0 && (
          <span className="absolute end-3 top-3 rounded-full bg-[var(--brand-ink)] px-3 py-1 text-xs font-semibold tabular-nums text-[#f0e6d3]">
            -{pct}%
          </span>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="min-w-0 break-words text-sm font-semibold leading-snug sm:text-base">{name}</h3>
        <p className="shrink-0 text-sm tabular-nums">
          {onSale && <span className="me-2 text-[var(--h-muted)] line-through">{money(p.compareAtPrice!, locale)}</span>}
          <span className="font-bold">{money(p.price, locale)}</span>
        </p>
      </div>
      {p.category && (
        <p className="mt-1 text-sm text-[var(--h-muted)]">{isAr ? p.category.nameAr : p.category.nameEn}</p>
      )}
    </Link>
  );
}

function Section({ title, href, all, children }: { title: string; href?: string; all?: string; children: React.ReactNode }) {
  return (
    <section className="mx-auto max-w-7xl px-5 py-14 md:px-8 md:py-20">
      <div aria-hidden className="ds-dune-divider mb-12 opacity-40" />
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold md:text-4xl">{title}</h2>
          <span aria-hidden className="mt-3 block h-[2px] w-12 rounded-full bg-[var(--border-color-strong)]" />
        </div>
        {href && all && (
          <Link
            href={href}
            className="shrink-0 rounded-full border border-transparent px-5 py-2 text-sm font-medium transition-colors hover:border-[var(--border-color-strong)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--h-accent)]"
          >
            {all}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

export default async function HomePage() {
  const locale = (await getLocale()) === "ar" ? "ar" : "en";
  const t = await getTranslations("HomePage");
  const isAr = locale === "ar";

  const [categories, best] = await Promise.all([
    api<Category>("/api/categories"),
    api<Product>("/api/products?status=ACTIVE&sort=bestselling&limit=8"),
  ]);

  const qualities = [
    { key: "taste", icon: Coffee },
    { key: "aroma", icon: Flower2 },
    { key: "purity", icon: Sprout },
    { key: "leaves", icon: Leaf },
  ] as const;

  const trust = [
    { icon: Truck, title: t("trust.shipping.title"), desc: t("trust.shipping.desc") },
    { icon: CreditCard, title: t("trust.payment.title"), desc: t("trust.payment.desc") },
    { icon: Star, title: t("trust.reviews.title"), desc: t("trust.reviews.desc") },
    { icon: DollarSign, title: t("trust.currency.title"), desc: t("trust.currency.desc") },
  ];

  const grid = "grid grid-cols-2 gap-x-4 gap-y-12 md:grid-cols-4 md:gap-x-8";

  return (
    <main className="home bg-[var(--h-bg)] text-[var(--h-ink)]">
      <style>{`
        .home{
          --h-bg:var(--color-bg-alt);
          --h-surface:var(--color-form);
          --h-ink:var(--color-text-primary);
          --h-muted:var(--color-text-secondary);
          --h-accent:var(--color-accent-text);
          --h-deep:var(--brand-ink);
          --h-leaf:var(--brand-leaf);
          --h-r-lg:var(--radius-2xl);
          --h-glass:rgba(255,255,255,.04);
          --h-glass-border:rgba(240,230,211,.12);
          --gradient-hero:linear-gradient(160deg,#1a1612 0%,#0f0d0a 60%,#14110c 100%);
        }
        /* الـ Hero داكن دائماً في الوضعين */
        .home .hero{
          --h-bg:#0f0d0a;--h-surface:#1a1612;--h-ink:#f0e6d3;--h-muted:#c4b49e;--h-accent:#d8c9a8;
          background:var(--gradient-hero);color:var(--h-ink);
        }
        .cta-box{
          background-image:radial-gradient(rgba(240,230,211,.07) 1px,transparent 1px),var(--gradient-hero);
          background-size:22px 22px,auto;
        }
        @keyframes steep{from{transform:scale(.92);opacity:0}to{transform:scale(1);opacity:1}}
        @keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(-10px)}}
        @keyframes twinkle{0%,100%{opacity:.08;transform:scale(.6)}50%{opacity:.45;transform:scale(1)}}
        .cup{animation:steep 1.1s cubic-bezier(.2,.7,.2,1) both}
        .cup-float{animation:float 7s ease-in-out infinite}
        .spark{position:absolute;border-radius:9999px;background:#f0e6d3;animation:twinkle 5s ease-in-out infinite}
        @keyframes steam{0%,100%{opacity:.1;transform:translateY(6px)}50%{opacity:.45;transform:translateY(-6px)}}
        .steam{opacity:.3;animation:steam 4s ease-in-out infinite}
        @media (prefers-reduced-motion:reduce){.steam{animation:none}.cup,.cup-float{animation:none}.spark{animation:none;opacity:.25}}
      `}</style>

      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "Organization", name: t("brand"), url: BASE },
            {
              "@type": "WebSite", name: t("brand"), url: BASE, inLanguage: locale,
              potentialAction: {
                "@type": "SearchAction",
                target: `${BASE}/products?q={search_term_string}`,
                "query-input": "required name=search_term_string",
              },
            },
          ],
        }}
      />

      {/* Hero */}
      <div className="hero relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          {sparks.map((s, i) => (
            <span
              key={i}
              className="spark"
              style={{ top: s.top, left: s.left, width: s.size, height: s.size, animationDelay: s.delay }}
            />
          ))}
        </div>

        <section className="relative mx-auto flex flex-col-reverse max-w-7xl items-center gap-10 px-5 pb-16 pt-20 md:grid md:grid-cols-2 md:px-8 md:pb-24 md:pt-28">
          <div>
            <h1 className="ds-font-heading max-w-[16ch] text-4xl font-extrabold leading-[1.2] text-[#f0e6d3] md:text-5xl md:leading-[1.2] lg:text-7xl lg:leading-[1.15]">
              {t("heroTitle")}
            </h1>
            <p className="mt-6 max-w-prose text-lg leading-8 text-[var(--h-muted)]">{t("heroSubtitle")}</p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link
                href="/products"
                className="ds-btn bg-[#f0e6d3] px-8 py-4 text-[#0f0d0a] hover:bg-white"
              >
                {t("shopNow")}
              </Link>
              <a
                href="#categories"
                className="ds-btn border border-[#f0e6d3]/30 px-8 py-4 text-[#f0e6d3] transition-colors hover:border-[#f0e6d3]/60 hover:bg-white/5"
              >
                {t("browseCategories")}
              </a>
            </div>
          </div>

          {/* كوب شاي مرسوم من الأعلى */}
          <div aria-hidden className="cup mx-auto aspect-square w-full max-w-[17rem] sm:max-w-sm lg:max-w-md">
            <div className="cup-float h-full w-full">
              <svg viewBox="0 0 400 400" className="h-full w-full">
                <defs>
                  <radialGradient id="g" cx=".35" cy=".3" r=".8">
                    <stop offset="0" stopColor="#fff" stopOpacity=".18" />
                    <stop offset="1" stopColor="#000" stopOpacity=".4" />
                  </radialGradient>
                  <radialGradient id="glow" cx=".5" cy=".5" r=".5">
                    <stop offset="0.6" stopColor="#c9a45c" stopOpacity=".08" />
                    <stop offset="1" stopColor="#c9a45c" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <circle cx="200" cy="200" r="198" fill="url(#glow)" />
                <circle cx="200" cy="200" r="180" fill="var(--h-surface)" stroke="#f0e6d3" strokeOpacity=".12" strokeWidth="2" />
                <circle cx="200" cy="200" r="150" fill="#0f0d0a" stroke="#c9a45c" strokeOpacity=".3" strokeWidth="2" />
                <circle cx="200" cy="200" r="128" fill="#7a4f27" />
                <circle cx="200" cy="200" r="128" fill="url(#g)" />
                <g fill="var(--h-leaf)">
                  <ellipse cx="160" cy="185" rx="26" ry="10" transform="rotate(-30 160 185)" />
                  <ellipse cx="228" cy="225" rx="24" ry="9" transform="rotate(35 228 225)" />
                  <ellipse cx="205" cy="160" rx="20" ry="8" transform="rotate(75 205 160)" />
                </g>
                <path d="M330 200a22 22 0 0 1 0 44" fill="none" stroke="#f0e6d3" strokeOpacity=".15" strokeWidth="14" strokeLinecap="round" />
              </svg>
            </div>
          </div>
        </section>
      </div>

      {/* الفئات */}
      {categories.length > 0 && (
        <section id="categories" className="bg-[var(--h-deep)] text-[#f0e6d3]">
          <div className="mx-auto max-w-7xl px-5 py-14 md:px-8 md:py-20">
            <div className="mb-10">
              <h2 className="text-3xl font-bold text-[#f0e6d3] md:text-4xl">{t("categoriesTitle")}</h2>
              <span aria-hidden className="mt-3 block h-[2px] w-12 rounded-full bg-[#f0e6d3]/25" />
            </div>
            <ul className="grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-6">
              {categories.slice(0, 8).map((c) => (
                <li key={c.id} className="min-w-0">
                  <Link
                    href={`/category/${c.slug}`}
                    className="group flex h-full min-h-36 flex-col justify-between break-words rounded-[var(--h-r-lg)] border border-[var(--h-glass-border)] bg-[var(--h-glass)] p-4 text-base sm:p-5 sm:text-lg font-semibold backdrop-blur-sm transition-[transform,border-color] duration-200 hover:-translate-y-1 hover:border-[rgba(201,164,92,0.45)] focus-visible:outline-2 focus-visible:outline-[#f0e6d3]"
                  >
                    <span
                      aria-hidden
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-white/8 text-[#f0e6d3]/70 transition-colors group-hover:text-[var(--brand-gold)]"
                    >
                      <Leaf size={20} />
                    </span>
                    <span>{isAr ? c.nameAr : c.nameEn}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* لماذا شاي الزين؟ */}
      <section aria-labelledby="why-title" className="mx-auto max-w-7xl px-5 py-14 md:px-8 md:py-20">
        <div className="grid gap-10 lg:grid-cols-[1fr_2fr] lg:gap-16">
          <div>
            <h2 id="why-title" className="text-3xl font-bold md:text-4xl">{t("whyTitle")}</h2>
            <span aria-hidden className="mt-3 block h-[2px] w-12 rounded-full bg-[var(--border-color-strong)]" />
          </div>
          <ul className="grid gap-x-10 gap-y-10 sm:grid-cols-2">
            {qualities.map(({ key, icon: Icon }) => (
              <li key={key} className="border-t border-[var(--border-color-strong)] pt-6">
                <Icon aria-hidden size={28} strokeWidth={1.5} className="text-[var(--h-accent)]" />
                <h3 className="mt-4 text-xl font-bold">{t(`why.${key}.title`)}</h3>
                <p className="mt-2 max-w-prose leading-8 text-[var(--h-muted)]">{t(`why.${key}.desc`)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* اكتشف عالم الزين */}
      <section aria-labelledby="discover-title" className="ds-bg-dune overflow-hidden">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 md:grid-cols-[1.2fr_1fr] md:gap-10 md:px-8 md:py-24 lg:gap-20">
          <div className="text-center md:text-start">
            <h2 id="discover-title" className="ds-font-heading mx-auto max-w-[12ch] text-4xl font-bold leading-[1.3] md:mx-0 md:text-5xl md:leading-[1.3] lg:text-6xl lg:leading-[1.25]">
              {t("discover.title")}
            </h2>
            <p className="mx-auto mt-6 max-w-md text-base leading-8 sm:text-lg sm:leading-9 md:mx-0 text-[var(--h-muted)]">{t("discover.text")}</p>
            <Link href="/products" className="ds-btn ds-btn-primary mt-9 w-full px-10 py-4 sm:w-auto">
              {t("discover.cta")}
            </Link>
          </div>

          {/* استكانة شاي داخل قوس */}
          <div aria-hidden className="mx-auto w-full max-w-[16rem] rounded-t-full sm:max-w-xs lg:max-w-sm border border-[var(--brand-gold)] p-3">
            <div className="overflow-hidden rounded-t-full bg-[var(--brand-ink)]">
              <svg viewBox="0 0 320 400" className="block w-full">
                <g fill="none" stroke="#f0e6d3" strokeWidth="3" strokeLinecap="round">
                  <path className="steam" d="M140 160c-18-22 18-36 0-62s8-36 4-48" />
                  <path className="steam" style={{ animationDelay: "1.3s" }} d="M164 154c18-24-16-40 2-66s-6-32-2-46" />
                  <path className="steam" style={{ animationDelay: "2.6s" }} d="M188 162c-14-20 16-32 2-54s6-28 4-40" />
                </g>
                {/* الشاي */}
                <path d="M118 202h84c-2 22-19 36-19 52 0 15 15 26 12 50-2 12-10 18-35 18s-33-6-35-18c-3-24 12-35 12-50 0-16-17-30-19-52Z" fill="#a9541f" />
                <ellipse cx="160" cy="202" rx="42" ry="6" fill="#d0813a" />
                {/* الزجاج */}
                <path d="M112 178c0 36 25 52 25 76 0 16-16 28-13 54 2 16 12 24 36 24s34-8 36-24c3-26-13-38-13-54 0-24 25-40 25-76" fill="#fff" fillOpacity=".06" stroke="#f0e6d3" strokeOpacity=".6" strokeWidth="2" />
                <ellipse cx="160" cy="178" rx="48" ry="7" fill="none" stroke="#c9a45c" strokeWidth="3" />
                <path d="M128 190c4 24 18 38 21 54" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="4" strokeLinecap="round" />
                {/* الصحن */}
                <ellipse cx="160" cy="336" rx="100" ry="15" fill="none" stroke="#c9a45c" strokeWidth="3" />
                <ellipse cx="160" cy="336" rx="68" ry="8" fill="none" stroke="#c9a45c" strokeOpacity=".4" />
                <g fill="var(--h-leaf)">
                  <path d="M228 340c10-22 34-24 46-18-8 18-28 26-46 18Z" />
                  <path d="M92 344c-12-16-34-14-42-6 10 14 28 16 42 6Z" />
                </g>
              </svg>
            </div>
          </div>
        </div>
      </section>

      {/* الأكثر مبيعاً */}
      {best.length > 0 && (
        <div className="bg-[var(--h-surface)]/50">
          <Section title={t("bestSellers")} href="/products?sort=bestselling" all={t("viewAll")}>
            <div className={grid}>{best.map((p) => <ProductCard key={p.id} p={p} locale={locale} soldOut={t("soldOut")} />)}</div>
          </Section>
        </div>
      )}

      {/* لماذا الزين */}
      <div className="ds-bg-dune">
        <section className="mx-auto max-w-7xl px-5 py-14 md:px-8 md:py-20">
          <dl className="grid gap-5 sm:grid-cols-2 md:gap-6 lg:grid-cols-4">
            {trust.map((x) => {
              const Icon = x.icon;
              return (
                <div
                  key={x.title}
                  className="rounded-[var(--h-r-lg)] border border-[var(--border-color)] bg-[var(--color-bg)] p-6 transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-1 hover:border-[var(--border-color-strong)] hover:shadow-[var(--shadow-md)]"
                >
                  <span
                    aria-hidden
                    className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--h-surface)] text-[var(--h-accent)]"
                  >
                    <Icon size={26} />
                  </span>
                  <dt className="mt-5 text-lg font-bold">{x.title}</dt>
                  <dd className="mt-2 text-sm leading-7 text-[var(--h-muted)]">{x.desc}</dd>
                </div>
              );
            })}
          </dl>
        </section>
      </div>

      {/* دعوة للتسجيل */}
      <section className="mx-auto max-w-7xl px-5 py-14 md:px-8 md:py-20">
        <div className="cta-box rounded-[var(--h-r-lg)] border border-[var(--h-glass-border)] px-6 py-14 text-center text-[#f0e6d3] md:py-20">
          <h2 className="ds-font-heading text-3xl font-bold text-[#f0e6d3] md:text-5xl">{t("ctaTitle")}</h2>
          <p className="mx-auto mt-5 max-w-md text-lg text-[#f5ede0]/75">{t("ctaText")}</p>
          <Link
            href="/register"
            className="ds-btn mt-9 w-full bg-[var(--brand-gold)] px-6 py-5 text-lg sm:w-auto sm:px-10 text-[#0f0d0a] hover:bg-[var(--brand-gold-light)]"
          >
            {t("registerCta")}
          </Link>
        </div>
      </section>
    </main>
  );
} 