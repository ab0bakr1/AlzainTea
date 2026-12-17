# CLAUDE.md — دليل مشروع متجر الزين للشاي (Alzain Tea)

> وثيقة شاملة لجميع تفاصيل المشروع، البنية المعمارية، التقنيات، تدفقات الأعمال، المخططات، والتقدم التنفيذي لمساعدة المطورين ونماذج الذكاء الاصطناعي (Claude / Agents) في فهم وتطوير المتجر بدقة وسرعة وبأعلى المعايير.

---

## 📌 1. نظرة عامة على المشروع (Project Overview)

**متجر الزين للشاي (Alzain Tea)** هو منصة تجارة إلكترونية متخصصة في بيع أجود أنواع الشاي الفاخر وملحقاته، مصممة خصيصاً لتلبي احتياجات السوق الخليجي (السعودية، سلطنة عمان، الإمارات، الكويت، البحرين، قطر) بالإضافة إلى الشحن الدولي.

### المعمارية المعتمدة (Architectural Decision):
- **Modular Monolith داخل Next.js**: تطبيق متكامل (Fullstack) بدون خادم منفصل، مقسم داخلياً إلى وحدات مستقلة منطقياً في مجلد `src/modules/` تتبع نمط الطبقات الصارم:
  $$\text{Route Handler (Controller)} \longrightarrow \text{Validator (Zod)} \longrightarrow \text{Service (Business Logic)} \longrightarrow \text{Repository (Prisma Data Access)}$$
- **واجهات برمجة التطبيقات (API Style)**: REST موحد عبر Next.js Route Handlers، مع اعتماد صيغة استجابة موحدة للنجاح والأخطاء (`ok`, `fail`, `ApiError`).

### الأهداف الأساسية:
- **تجربة مستخدم راقية وثنائية اللغة (i18n):** دعم كامل للغتين العربية (RTL) والإنجليزية (LTR) مع تبديل فوري عبر `next-intl`.
- **نظام دفع ذكي متعدد المزودين (Dual Gateway & Strategy Pattern - منجز بالكامل):** طبقة دفع موحدة (`PaymentProvider`) تدعم **Stripe** للعملاء الدوليين (US, GB وبقية العالم) بالدولار الأمريكي، وبوابات الدفع الخليجية المحلية (**Tap Payments** و **Moyasar**) لدعم العملات المحلية، و Apple Pay و Mada والبطاقات الخليجية. يتم التبديل بين مزودي الخليج عبر Feature Flag دون أي تعديل برمجي.
- **إتمام شراء متكامل وآمن (Checkout & Stock Reservation):** إعادة احتساب كاملة للأسعار، الضرائب (VAT)، الشحن، والخصومات على الخادم، مع حجز فوري للمخزون (`reservedStock`) داخل معاملة Prisma واحدة لمنع البيع الزائد (Overselling)، مع آلية تحرير فوري للمخزون (`releaseReservedStock`) عند فشل الدفع أو إلغائه.
- **دورة حياة متكاملة للطلبات وآلة حالات صارمة (Orders Lifecycle & State Machine - منجز بالكامل):** نموذج آلة حالات نقي (`order-status.ts`) يتحكم بانتقالات حالات الطلب من `PENDING` حتى `DELIVERED` أو `CANCELLED` أو `REFUNDED`، مع إدارة ذرية للمخزون (`RELEASE_RESERVED` و `RESTOCK`) وسجل تدقيق تفصيلي زمني (`OrderStatusLog`).
- **إلغاء واسترداد مالي آمن بقفل تزامني (Refund Concurrency Lock & Customer Cancel):** إتاحة إلغاء الطلب للعميل في المراحل المبكرة، وإلغاء واسترداد إداري تلقائي عبر بوابة الدفع الأصلية مع قفل تزامني (`claimRefund`) يمنع ازدواجية العمليات المالية.
- **جدولة آلية لتحرير المخزون المنتهي (Automated Stock Expiration Cron):** مهمة دورية مجدولة عبر GitHub Actions (`.github/workflows/expire-orders.yml` كل 15 دقيقة `*/15 * * * *`) — وتدعم أيضاً Vercel Cron على خطة Pro — تستدعي `GET /api/cron/expire-orders` المحروس بـ `CRON_SECRET` لفحص الطلبات غير المدفوعة التي تجاوزت مهلتها (60 دقيقة) وتحرير المخزون المحجوز فوراً دون تدخل يدوي.
- **استعادة كلمة المرور الآمنة (Password Reset Flow - منجز بالكامل):** نموذج `PasswordResetToken` في Prisma مع تشفير SHA-256 للتوكن، صلاحية 30 دقيقة واستخدام لمرة واحدة، استجابة موحدة تمنع كشف وجود البريد، تنفيذ غير معطل عبر `after()`، وتقييد معدل لكل بريد إلكتروني (`3/ساعة`) وإشعار بريدي عند تغيير كلمة المرور.
- **تتبع حالة الطلب الموقّع للزوار والمسجلين (Signed Order Tracking - منجز بالكامل):** رمز تتبع موقّع بـ HMAC-SHA256 (`order-tracking.ts`) يُعاد مع جلسة الدفع ويُستخدم في `GET /api/checkout/status` لعرض حالة الطلب بعد العودة من البوابة (`CheckoutResult.tsx`) دون الحاجة لحساب، مع حماية ضد تعداد المعرفات (`404`).
- **فحص صحة النظام وأدوات العمليات (Health Check & Ops Scripts - منجز بالكامل):** مسار `GET /api/health` لفحص اتصال قاعدة البيانات بمهلة 5 ثوانٍ، مع سكربتات تشغيل وإطلاق (`scripts/preflight-check.ts`, `scripts/smoke-test.ts`, `scripts/create-admin.ts`) وأدلة Staging و UAT والإطلاق في `docs/`.
- **نظام تقييمات ومراجعات موثّقة واعتدال إداري (Verified Reviews & Moderation - منجز بالكامل):** تقييمات المنتجات مقتصرة فقط على المشترين الذين استلموا طلباتهم فعلياً (`DELIVERED`)، مع تقييد مراجعة واحدة لكل مستخدم لكل منتج، وحساب توزيع التقييمات، وإخفاء أسماء المراجعين للخصوصية، ولوحة إدارة كاملة لاعتماد أو رفض أو حذف المراجعات (`/admin/reviews`) مع إحصائيات وعمليات جماعية (`bulk`).
- **قائمة رغبات سريعة ومتزامنة (Wishlist System - منجز بالكامل):** إضافة وحذف المنتجات في قائمة الرغبات بآلية Idempotent ضد التكرار، مع دعم نقطة نهاية خفيفة وسريعة (`idsOnly`) لفحص حالة الأيقونات في الكتالوج، وحساب المخزون الفعلي المتاح لحظياً.
- **إشعارات البريد وتأكيد الطلب التلقائي (Transactional Emails via Resend - منجز بالكامل):** إرسال فوري لرسائل تأكيد الطلبات والفواتير وإشعارات استعادة وتغيير كلمة المرور باللغتين العربية والإنجليزية، بحجز ذري يمنع إرسال البريد مرتين (`claimConfirmationEmail`)، وتكامل غير معطل عبر Next.js `after()` داخل معالجات الـ Webhook (Stripe و Tap/Moyasar) ومسارات المصادقة.
- **لوحة تقارير وتحليلات إدارية وتصدير CSV (Admin Analytics & Orders CSV - منجز بالكامل):** استعراض حي لمؤشرات الأداء الرئيسية (KPIs)، الإيرادات مفصلة حسب العملات المختلفة، المبيعات حسب الدول، المنتجات الأكثر مبيعاً، سلسلة زمنية يومية للطلبات، محرك تنبيهات المخزون المنخفض، وتصدير الطلبات إلى CSV محمي ضد Formula Injection وبترميز UTF-8 BOM (`src/lib/orders-csv.ts`).
- **إصلاحات معمارية شاملة وتوافق Next.js 16 و Prisma 7 (System-wide Fixes & Hardening):** توافق كامل مع معايير Next.js الحديثة لبارامترات المسارات غير التزامنية (`await params`)، توحيد كلي لمعالجة الأخطاء (`handleApiError` و `fail`)، وترقية مشغل Prisma إلى Driver Adapter الحديث (`@prisma/adapter-pg` و `PrismaPg` مع `ssl: { rejectUnauthorized: true }`) وملف التكوين `prisma.config.ts`.
- **التدقيق الأمني الآلي والتحصين الشامل (Security Hardening & Automated API Audit - منجز بالكامل):** جناح تدقيق معماري آلي عبر `src/__tests__/security/api-audit.test.ts` يفحص عدم وصول الـ Route Handlers لـ Prisma مباشرة، وإلزامية `requireAdmin()` لمسارات الإدارة، و `requireUser()` لمسارات المستخدم، والتحقق عبر Zod لجميع عمليات الكتابة (POST/PUT/PATCH)، والتعامل الموحد مع الأخطاء عبر `fail()` و `handleApiError()`، وانتظار المعاملات الديناميكية غير التزامنية (`await params`)، وحظر الـ Raw SQL غير الآمن وحصر `dangerouslySetInnerHTML` على وسوم الـ JSON-LD فقط، والتأكد من عدم تسريب أي أسرار عبر متغيرات `NEXT_PUBLIC_*`.
- **ترويسات أمان متقدمة ودفاع بالعمق (Enterprise Security Headers & CSP - منجز بالكامل):** ترويسات أمنية مشددة في `next.config.ts` تشمل سياسة أمان المحتوى (Content Security Policy مع وضع التقرير المبدئي Report-Only وقابلية الإنفاذ عبر `CSP_ENFORCE="true"`، وتضمين مصادر Stripe و Vercel Scripts و Google Fonts)، Strict-Transport-Security (HSTS)، X-Frame-Options: DENY لمنع هجمات Clickjacking، X-Content-Type-Options: nosniff لمنع استنتاج MIME، Referrer-Policy، Permissions-Policy، وحجب ترويسة كشف التقنية `x-powered-by`.
- **تحديد معدل متقدم متعدد الطبقات (Multi-Tier Edge & Route Rate Limiting - منجز بالكامل):** منظومة تقييد معدل الطلبات عبر Upstash Redis تعمل على مستوى الـ Edge Middleware وعلى مستوى الـ Route Handlers بنافذة منزلقة (Sliding Window): تحديد مسارات المصادقة والتسجيل (10 في الدقيقة، و 40 في الساعة)، تحديد عمليات الكتابة الحساسة كالكوبونات والمراجعات والطلبات (30 في الدقيقة)، تحديد عام للـ API (120 في الدقيقة)، وتحديد مسارات الإدارة (300 في الدقيقة)، مع آلية Fail-Open ذكية تضمن استمرار عمل المتجر في حال تعثر خدمة Redis.
- **محرك تحسين محركات البحث والبيانات المهيكلة المتقدمة (SEO Engine, JSON-LD & Dynamic Sitemap - منجز بالكامل):** موديول متكامل `src/modules/seo/` يدعم كاش سريع (`unstable_cache`)، وتوليد بيانات وصفية ديناميكية للمنتجات والفئات باللغتين العربية والإنجليزية (`generateMetadata`)، وتوليد خريطة موقع ديناميكية `sitemap.ts` مع إعادة التحقق كل ساعة (`revalidate = 3600`)، وملف `robots.ts` ذكي يحجب مسارات الإدارة والـ API والفلاتر المكررة، وحقن بيانات مهيكلة غنية `JSON-LD` (`Product` متضمنة الأسعار بالدولار، التوافر، التقييمات، والـ SKU، بالإضافة إلى شجرة الروابط `BreadcrumbList`).
- **فهارس مركبة عالية الأداء لقاعدة البيانات (High-Performance Composite Database Indexes - منجز بالكامل):** إضافة فهارس علائقية مركبة في Prisma Schema (`[status, categoryId]`, `[status, createdAt]`, `[userId, createdAt]`, `[paymentStatus, createdAt]`, `[status, paymentStatus, createdAt]`, `[productId, status]`) لتسريع استعلامات تصفح الكتالوج، التقارير والإحصائيات، الكرون التلقائي، وتجميع التقييمات المعتمدة.
- **حزمة اختبارات E2E شاملة مع Playwright (End-to-End Testing Suite - منجز بالكامل):** تغطية آلية لرحلة الشراء الكاملة للزائر (تصفح الكتالوج $\to$ صفحة المنتج $\to$ الإضافة للسلة $\to$ مراجعة السلة $\to$ الانتقال لإتمام الشراء بدون إجبار على تسجيل الدخول)، واختبار حراس المسارات (Auth Guards) وحظر الوصول غير المصرح، والتحقق من صحة ترويسات الأمان ومحركات البحث (robots, sitemap, JSON-LD) ورفض الـ JSON التالف بصيغة أخطاء موحدة.
- **خط أنابيب التكامل المستمر (GitHub Actions CI/CD Pipeline - منجز بالكامل):** سير عمل آلي `.github/workflows/ci.yml` يعمل عند كل Push و Pull Request على فروع `main` و `develop` لتشغيل توليد Prisma Client، الفحص اللغوي (lint)، اختبارات الوحدة والتدقيق الأمني (Vitest + API Audit)، فحص الثغرات في الاعتماديات (`audit:deps`)، وبناء حزمة الإنتاج (`npm run build`).
- **تعدد العملات وحساب الشحن الديناميكي:** دعم كامل لعملات دول الخليج (SAR, AED, OMR, KWD, BHD, QAR) مع معالجة دقيقة للعملات ثلاثية الخانات العشرية (KWD, BHD, OMR)، بالإضافة إلى العملات العالمية (USD, EUR, GBP) مع حساب تكلفة وأيام الشحن المتوقعة حسب الدولة.
- **سلة مشتريات ذكية ومتزامنة (Cart System):** إدارة السلة عبر Zustand محلياً مع دعم المفاتيح المتعددة (`guest` و `userId`)، ودمج تلقائي عند تسجيل الدخول (`cart-merge.ts`)، وتحقق لحظي من المخزون والأسعار عبر `/api/cart/validate`.
- **نظام كوبونات وعناوين متطور:** التحقق الصارم من شروط الكوبونات (حد أدنى، حد استخدام عام ولكل مستخدم، تاريخ الصلاحية)، وإدارة العناوين مع حماية الملكية للمستخدم المسجل.
- **Webhooks موثوقة ومحمية من التكرار (Idempotent Webhooks):** معالجة أحداث الدفع من Stripe و Tap و Moyasar مع التحقق المشفر من التواقيع (HMAC-SHA256 و Timing-Safe Equal)، وضمان عدم تكرار خصم أو تحرير المخزون.
- **لوحة تحكم إدارية وبوابة عملاء متكاملة (Admin Dashboard & Customer Orders Portal):** لوحة إدارة كاملة للطلبات والمنتجات والفئات والمراجعات والتقارير (`/admin`)، وبوابة لمتابعة وتتبع طلبات العميل وقائمة رغباته (`/account/orders`, `/account/wishlist`).

---

## 🛠️ 2. المكدس التقني (Tech Stack)

| المجال | التقنية المستخدمة | التفاصيل والغرض |
| :--- | :--- | :--- |
| **Framework** | **Next.js 16.4.3 (App Router)** | إطار العمل الأساسي، Server Components و Client Components و Route Handlers مع دعم Async Params |
| **Language** | **TypeScript 5** | فحص صارم للأنواع ومشاركة واجهات البيانات بين الـ Backend والـ Frontend |
| **UI Library** | **React 19.2.3** | أحدث إصدار مع دعم React Actions والـ Hooks المتقدمة |
| **Styling** | **Tailwind CSS v4 + PostCSS** | تنسيق سريع وحديث مع متغيرات التصميم في `src/styles/variables.css` |
| **Database & ORM** | **PostgreSQL (Neon) + Prisma 7 (^7.10.1)** | قاعدة بيانات علائقية متقدمة مع `@prisma/adapter-pg` (`PrismaPg`)، `@neon/config` و `@neon/env` (`neon.ts`)، فهارس مركبة وتكوين `prisma.config.ts` |
| **Validation** | **Zod 4 (^4.6.5)** | التحقق الصارم من مدخلات الـ API، ونماذج الـ Frontend عبر `@hookform/resolvers` |
| **State Management** | **Zustand 5** | إدارة حالة السلة واختيار الدولة (`cart-store.ts`, `useCountry.ts`) |
| **Cart Persistence & Sync** | **Local Storage + Custom Merge** | إدارة السلة محلياً مع دعم دمج سلة الزائر مع حساب المستخدم عند تسجيل الدخول |
| **Data Fetching & Cache**| **TanStack React Query 5 + Axios** | استعلامات الخادم في الواجهة، كاش ذكي، وإلغاء الاستعلامات التلقائي للطلبات والمنتجات والمراجعات والتقارير |
| **Authentication** | **NextAuth.js (v4 JWT)** | إدارة الجلسات، الأدوار (`CUSTOMER`, `ADMIN`, `SUPER_ADMIN`)، واستعادة كلمة المرور عبر `PasswordResetToken` |
| **Password Hashing** | **Argon2 (argon2id)** | تشفير فائق الأمان لكلمات المرور وفق معايير OWASP (مع دعم memoryCost: 19456) |
| **Rate Limiting** | **Upstash Redis + @upstash/ratelimit** | تحديد معدل متعدد الطبقات (Edge Middleware + Route Handlers + لكل بريد لاستعادة كلمة المرور) مع Sliding Window و Fail-Open |
| **Security Headers & CSP** | **Enterprise HTTP Headers** | سياسة أمان المحتوى (CSP Report-Only/Enforce)، HSTS، X-Frame-Options DENY، X-Content-Type-Options، و Permissions-Policy |
| **SEO & Structured Data** | **Next Metadata + JSON-LD** | توليد ديناميكي لـ Metadata و OpenGraph و Twitter Cards، مع خريطة موقع ديناميكية `sitemap.ts`، `robots.ts`، ومخططات `Product` و `BreadcrumbList` |
| **Payments** | **Stripe + Tap + Moyasar (مكتمل بالكامل)** | طبقة موحدة (`PaymentProvider`) وخدمة Webhooks موحدة (`webhook.service.ts`) مع فحص تطابق المبالغ، رصد الشذوذات، Apple Pay و Mada، وتحويل عملات الخليج ثلاثية الخانات |
| **Transactional Email** | **Resend (v6)** | إرسال بريد تأكيد الطلبات واستعادة وتغيير كلمة المرور مع قوالب HTML/Text ثنائية اللغة وحجز ذري يمنع التكرار عبر `after()` |
| **Cron & Scheduled Jobs** | **GitHub Actions Cron (`expire-orders.yml`)** | جدولة آلية كل 15 دقيقة (`*/15 * * * *`) لاستدعاء `/api/cron/expire-orders` وتحرير المخزون المحجوز للطلبات المنتهية |
| **Testing (Unit & Audit)** | **Vitest 4** | 9 ملفات اختبار (93 اختباراً): دورة الدفع، `webhook.service`، مسارات الـ Webhook، آلة حالات الطلب والمتحققات، خدمة البريد، `health.service`، `orders-csv`، والتدقيق الأمني `api-audit.test.ts` |
| **Testing (E2E)** | **Playwright (^1.64.1)** | اختبارات المتجر والحراسة والأمان في `tests/` (الموجّه لها في `playwright.config.ts`) بالإضافة إلى سيناريوهات `e2e/` |
| **CI / CD Pipeline** | **GitHub Actions** | 3 مسارات عمل: `ci.yml` (Lint, Vitest, Build, Audit)، `playwright.yml` (E2E)، و `expire-orders.yml` (Cron كل 15 دقيقة) |
| **Formatting** | **Native Intl APIs** | تنسيق مالي وتاريخي متعدد العملات يدعم العملات الخليجية ثلاثية الخانات (KWD, BHD, OMR) تلقائياً |
| **Localization (i18n)**| **next-intl** | الترجمة وتعدد اللغات مع ملفات الرسائل في `src/messages/` وتوافق كامل مع اتجاه RTL |
| **Theme** | **next-themes** | دعم الوضع الداكن والفاتح (Dark / Light Mode) |
| **Animations** | **GSAP + Lottie** | مؤثرات حركية فاخرة (`@lottiefiles`, `lottie-react`, `gsap`) |
| **Icons** | **Lucide React + React Icons + Iconify** | حزمة أيقونات عصرية للمتجر ولوحة الإدارة |

---

## 📂 3. البنية المعمارية وهيكل المجلدات (Project Architecture)

المشروع مبني وفق معمارية Modular Monolith ونمط التصميم الذري (Atomic Design):

```text
alzainTea/
├── .github/
│   └── workflows/
│       ├── ci.yml                   # خط أنابيب CI الآلي (prisma:generate, lint, vitest, build, audit)
│       ├── expire-orders.yml        # جدولة Cron كل 15 دقيقة لاستدعاء /api/cron/expire-orders
│       └── playwright.yml           # تشغيل اختبارات Playwright في CI ورفع التقرير
├── docs/                            # أدلة التشغيل والاختبار والإطلاق
│   ├── LAUNCH-CHECKLIST.md          # قائمة التحقق للإطلاق الرسمي وخطة التراجع
│   ├── STAGING.md                   # دليل إعداد بيئة Staging وفصل البيئات
│   └── UAT-CHECKLIST.md             # قائمة اختبارات القبول (UAT) ومعايير Go/No-Go
├── e2e/                             # اختبارات E2E الإضافية (حراسة المسارات، الأمان، رحلة الشراء)
│   ├── guards-and-api.e2e.ts        # اختبار حراس المسارات (Auth Guards) وصيغة الـ API وعقود الأخطاء
│   ├── security-and-seo.e2e.ts      # اختبار ترويسات الأمان ومحركات البحث (robots, sitemap, JSON-LD) والـ Rate Limit
│   └── shopping-journey.e2e.ts      # اختبار رحلة الشراء الكاملة للزائر (كتالوج ← منتج ← سلة ← Checkout)
├── tests/                           # اختبارات Playwright المعتمدة في playwright.config.ts (testDir: ./tests)
│   ├── auth-and-access.spec.ts      # اختبارات المصادقة وحماية مسار /admin
│   ├── example.spec.ts              # اختبار مبدئي
│   ├── payment-safety.spec.ts       # حواجز أمان الدفع وعدم استخدام مفاتيح إنتاج في الاختبار
│   ├── store.spec.ts                # فحص الصفحة الرئيسية والروابط الداخلية
│   └── storefront.spec.ts           # فحص الأداء البصري والروابط والصور في الواجهة
├── scripts/                         # سكربتات العمليات وما قبل النشر
│   ├── create-admin.ts              # إنشاء/ترقية مدير (ADMIN / SUPER_ADMIN) بكلمة مرور مخفية
│   ├── preflight-check.ts           # فحص متغيرات البيئة ومطابقتها ومنع مشاركة الأسرار قبل النشر
│   └── smoke-test.ts                # اختبار دخان HTTP شامل للبيئة المنشورة (Health, Guards, SEO, Cron)
├── neon.ts                          # سياسة فروع Neon (@neon/config/v1)
├── playwright.config.ts             # إعدادات Playwright وتكامل خادم الويب
├── prisma.config.ts                 # تكوين Prisma 7 ومحددات الهجرة وبذر البيانات
├── vitest.config.ts                 # إعدادات Vitest (include: src/**/*.test.ts)
├── prisma/
│   ├── migrations/                  # سجل هجرات قاعدة البيانات (week7_reviews_email, add_performance_indexes)
│   ├── schema.prisma                # المخطط الكامل (12 نموذجاً، 6 Enums، وفهارس مركبة عالية الأداء)
│   └── seed.ts                      # بذر البيانات الأولية (أصناف، منتجات، متغيرات، مستخدمين)
├── public/
│   ├── assets/                      # أصول الوسائط (صور وأيقونات وملفات Lottie)
│   └── images/products/             # صور المنتجات المحلية
├── src/
│   ├── __tests__/                   # اختبارات الأمان والتدقيق المعماري وتكامل المسارات
│   │   ├── security/
│   │   │   └── api-audit.test.ts    # تدقيق أمني ومعماري آلي لكافة مسارات الـ API والكود
│   │   └── webhook-routes.test.ts   # اختبارات تكاملية لمساري Webhooks (Stripe و Local Gateway)
│   ├── animations/                  # خطافات وحركات GSAP (floating.tsx, Reveal.tsx)
│   ├── app/                         # App Router الخاص بـ Next.js
│   │   ├── (auth)/                  # مسارات المصادقة
│   │   │   ├── login/page.tsx       # تسجيل الدخول
│   │   │   ├── register/page.tsx    # تسجيل حساب جديد
│   │   │   ├── forgot-password/     # طلب استعادة كلمة المرور
│   │   │   └── reset-password/      # تعيين كلمة مرور جديدة بالرمز
│   │   ├── (public)/                # صفحات عامة إضافية (faqs, pricing)
│   │   ├── (shop)/                  # صفحات المتجر الموجهة للعميل
│   │   │   ├── layout.tsx           # تخطيط المتجر الرئيسي (Header + Footer)
│   │   │   ├── page.tsx             # الصفحة الرئيسية للمتجر (Server Component + ISR + JSON-LD)
│   │   │   ├── about/page.tsx       # صفحة عن المتجر
│   │   │   ├── contact/page.tsx     # صفحة اتصل بنا
│   │   │   ├── faq/page.tsx         # صفحة الأسئلة الشائعة
│   │   │   ├── products/            # دليل المنتجات والبحث والفلترة
│   │   │   │   └── [slug]/
│   │   │   │       ├── layout.tsx   # توليد ديناميكي لـ Metadata وحقن Product & Breadcrumbs JSON-LD
│   │   │   │       └── page.tsx     # صفحة تفاصيل المنتج والمراجعات
│   │   │   ├── category/            # تصفح المنتجات حسب الفئة
│   │   │   │   └── [slug]/
│   │   │   │       ├── layout.tsx   # توليد ديناميكي لـ Metadata وحقن Category Breadcrumbs JSON-LD
│   │   │   │       └── page.tsx     # عرض منتجات الفئة
│   │   │   ├── cart/                # صفحة مراجعة سلة المشتريات
│   │   │   ├── checkout/            # مسار الدفع والشحن
│   │   │   │   ├── cancel/          # صفحة إلغاء الدفع
│   │   │   │   ├── success/         # صفحة نتيجة الدفع وتأكيد الطلب (CheckoutResult)
│   │   │   │   └── page.tsx         # صفحة Checkout الرئيسية
│   │   │   └── account/             # بوابة العميل
│   │   │       ├── addresses/       # صفحة إدارة العناوين (/account/addresses)
│   │   │       ├── orders/          # قائمة طلبات العميل
│   │   │       │   └── [id]/        # تفاصيل وتتبع الطلب للعميل وإلغاؤه
│   │   │       ├── wishlist/        # صفحة استعراض وإدارة قائمة الرغبات
│   │   │       └── page.tsx         # الملف الشخصي والعناوين
│   │   ├── admin/                   # شاشات لوحة تحكم الإدارة (محمية بـ ADMIN / SUPER_ADMIN)
│   │   │   ├── layout.tsx           # تخطيط الإدارة مع AdminSidebar والتحقق الخادمي
│   │   │   ├── categories/          # إدارة وتعديل وإنشاء الفئات (page, new, [id])
│   │   │   ├── products/            # إدارة المنتجات (قائمة، جديد، وتعديل [id]/edit)
│   │   │   ├── orders/              # إدارة ومتابعة الطلبات وتحديث حالاتها واستردادها وتصديرها CSV
│   │   │   ├── reviews/             # إدارة واعتدال مراجعات العملاء وإحصائياتها والعمليات الجماعية
│   │   │   └── page.tsx             # لوحة الإحصائيات العامة ومؤشرات الـ KPIs والمبيعات
│   │   ├── api/                     # واجهات الـ HTTP الخلفية (Route Handlers)
│   │   │   ├── health/route.ts      # GET فحص صحة النظام وقاعدة البيانات (200 ok / 503 degraded)
│   │   │   ├── addresses/           # GET (قائمة عناوين المستخدم) و POST (إضافة عنوان)
│   │   │   │   └── [id]/            # PATCH (تعديل) و DELETE (حذف عنوان)
│   │   │   ├── admin/               # مسارات إدارية محمية (requireAdmin)
│   │   │   │   ├── categories/      # GET (قائمة الإدارة) و POST (إنشاء فئة)
│   │   │   │   │   ├── options/     # GET قائمة مسطحة للفئات لقوائم الاختيار بدون ترقيم
│   │   │   │   │   └── [id]/        # GET, PATCH, DELETE للفئة
│   │   │   │   ├── orders/          # GET قائمة كل الطلبات بالفلترة والبحث والترقيم
│   │   │   │   │   └── [id]/        # GET تفاصيل الطلب + PATCH تحديث الحالة والاسترداد والمخزون
│   │   │   │   ├── products/        # GET (قائمة الإدارة كاملة) و POST (إضافة منتج)
│   │   │   │   │   └── [id]/        # GET, PATCH, DELETE للمنتج
│   │   │   │   ├── reports/         # تقارير الإدارة والمبيعات
│   │   │   │   │   ├── overview/    # GET ملخص الإيرادات والمبيعات والـ KPIs والسلاسل اليومية
│   │   │   │   │   └── low-stock/   # GET تنبيهات المنتجات ذات المخزون المنخفض
│   │   │   │   └── reviews/         # إدارة المراجعات
│   │   │   │       ├── route.ts     # GET استعراض المراجعات مع الفلترة والبحث والترقيم
│   │   │   │       ├── stats/       # GET إحصائيات المراجعات ومتوسط التقييم
│   │   │   │       ├── bulk/        # POST اعتماد/رفض/حذف جماعي للمراجعات
│   │   │   │       └── [id]/        # PATCH (اعتماد/رفض) و DELETE للمراجعة
│   │   │   ├── auth/
│   │   │   │   ├── [...nextauth]/   # معالج جلسات NextAuth
│   │   │   │   ├── register/        # POST تسجيل مستخدم جديد
│   │   │   │   ├── forgot-password/ # POST طلب استعادة كلمة المرور (مع Rate Limit للبريد و after)
│   │   │   │   └── reset-password/  # POST تعيين كلمة مرور جديدة وإرسال تنبيه أمني
│   │   │   ├── cart/
│   │   │   │   └── validate/        # POST التحقق من توفر عناصر السلة وتطابق الأسعار
│   │   │   ├── categories/          # GET الفئات العامة للمتجر
│   │   │   │   └── [slug]/          # GET تفاصيل فئة محددة بالـ slug
│   │   │   ├── checkout/
│   │   │   │   ├── session/         # POST إنشاء جلسة Checkout وحجز المخزون وتوليد trackingToken
│   │   │   │   └── status/          # GET تتبع حالة الطلب بالرمز الموقّع (للزوار والمسجلين)
│   │   │   ├── coupons/
│   │   │   │   └── validate/        # POST التحقق من شروط الكوبون وحساب قيمة الخصم
│   │   │   ├── cron/
│   │   │   │   └── expire-orders/   # GET مهمة دورية لإنهاء الطلبات المنتهية وتحرير المخزون المحجوز
│   │   │   ├── orders/              # GET قائمة طلبات العميل المسجل
│   │   │   │   └── [id]/            # GET تفاصيل طلب العميل
│   │   │   │       └── cancel/      # POST إلغاء العميل لطلبه مع تحرير المخزون والاسترداد
│   │   │   ├── products/            # GET قائمة المنتجات العامة مع البحث والفلترة
│   │   │   │   ├── [slug]/          # GET تفاصيل منتج معين بالـ slug
│   │   │   │   │   └── reviews/     # GET مراجعات المنتج العامة مع الملخص وحالة الزائر
│   │   │   │   └── facets/          # GET حدود الأسعار والفئات المتاحة ديناميكياً
│   │   │   ├── reviews/             # POST إضافة مراجعة جديدة مع التحقق من الشراء
│   │   │   ├── shipping/
│   │   │   │   └── calculate/       # GET حاسبة رسوم وأيام الشحن حسب الدولة
│   │   │   ├── webhooks/
│   │   │   │   ├── stripe/          # POST معالج أحداث Stripe الموقعة رقمياً + بريد التأكيد
│   │   │   │   └── local-gateway/   # POST معالج أحداث البوابة الخليجية + بريد التأكيد
│   │   │   └── wishlist/            # GET (قائمة المفضلة أو المعرفات)، POST (إضافة)، DELETE (حذف)
│   │   ├── favicon.ico
│   │   ├── globals.css              # ملف التنسيق العام و Tailwind
│   │   ├── layout.tsx               # Root Layout
│   │   ├── loading.tsx              # واجهة التحميل العامة
│   │   ├── not-found.tsx            # صفحة 404 المخصصة
│   │   ├── providers.tsx            # حاوية QueryClient البديلة
│   │   ├── robots.ts                # توليد robots.txt ديناميكياً مع حظر المسارات الحساسة
│   │   └── sitemap.ts               # توليد sitemap.xml ديناميكياً مع روابط المنتجات والأصناف
│   ├── components/                  # مكونات الواجهة
│   │   ├── admin/                   # AdminSidebar, CategoriesTable, CategoryForm, DailyOrdersChart, DashboardStats, OrderDetail, OrdersTable, ProductEditor, ProductForm, ProductImagesField, ProductsTable, ProductVariantsField, ReviewsStats, ReviewsTable
│   │   ├── atoms/                   # Button, Icon, Images, LocalSwitcher, Text, ThemeButton, Title, navbar/*
│   │   ├── auth/                    # AuthButton, AuthField, AuthShell, ForgotPasswordForm, LoginForm, RegisterForm, ResetPasswordForm
│   │   ├── checkout/                # AddressStep, CheckoutResult, checkout-utils, CheckoutView, CouponField, OrderSummary, PaymentMethodPicker, ResultHero, ShippingCalculator, StepHeading, VatField
│   │   ├── layout/                  # LanguageSwitcher, PublicLayout
│   │   ├── molecules/               # Box, navbar/* (AuthActions, CartLink, DesktopNavLinks, MobileAuthSection, MobileNavHeader, MobileNavLinks, UserMenu)
│   │   ├── organisms/               # Navbar, Footer
│   │   ├── seo/                     # JsonLd.tsx (حقن بيانات Schema.org بأمان)
│   │   ├── shop/                    # AddressesManager, AddressForm, CancelOrderDialog, CartDrawer, CartView, CategoryProducts, ContactForm, CountrySelector, CurrencySelector, MyAccount, MyOrderDetail, MyOrdersList, MyWishlist, OrderProgress, Pagination, ProductCard, ProductFilters, ProductGallery, ProductPurchasePanel, ProductReviews, ProductsCatalog, ProductSearch, StarRating, WishlistButton
│   │   └── ui/                      # ConfirmDialog, OrderStatusBadge, OrderTimeline, ReviewStatusBadge
│   ├── hooks/                       # useAddresses, useAdminCategories, useAdminOrderFilters, useAdminProducts, useAdminReports, useAdminReviewFilters, useAuthActions, useCart, useCartAuthSync, useCountry, useOrders, useProductFiltersUrl, useProducts, useReviews, useWishlist
│   ├── i18n/                        # إعدادات next-intl وتغيير اللغة (locale.ts, request.ts)
│   ├── lib/                         # المكتبات المشتركة والأدوات المساعدة
│   │   ├── __tests__/orders-csv.test.ts # اختبارات تصدير CSV ومنع Formula Injection
│   │   ├── api-error.ts             # فئات أخطاء الـ API الموحدة ودالة handleApiError
│   │   ├── api-response.ts          # دوال التنسيق القياسي للاستجابات (ok, fail, validationError)
│   │   ├── auth.ts                  # تكوين NextAuth
│   │   ├── cart-merge.ts            # منطق دمج سلة الزائر مع سلة المستخدم في التخزين المحلي
│   │   ├── checkout-money.ts        # حساب وتنسيق المبالغ في واجهة الدفع بنفس منطق الخادم
│   │   ├── cn.tsx                   # دمج كلاسات Tailwind
│   │   ├── currency.ts              # تحويل العملات وتنسيق الوحدات الصغرى
│   │   ├── email.ts                 # عميل Resend لإرسال الرسائل الإلكترونية مع آلية fallback
│   │   ├── gcc-currency.ts          # أسعار صرف الخليج والتعامل الخاص مع العملات ثلاثية الخانات (KWD, BHD, OMR)
│   │   ├── get-error-message.ts     # استخراج رسائل الأخطاء الآمنة
│   │   ├── order-format.ts          # تنسيق العملات والتواريخ عبر Native Intl (يدعم KWD/BHD/OMR)
│   │   ├── orders-csv.ts            # بناء وتنزيل ملفات CSV للطلبات مع حماية Formula Injection
│   │   ├── password.ts              # تشفير وفحص كلمات المرور عبر Argon2id
│   │   ├── payment-gateway.ts       # عملاء HTTP منخفضو المستوى لـ Tap و Moyasar
│   │   ├── prisma.ts                # Prisma Client Singleton مع مشغل PrismaPg Driver Adapter (SSL strict)
│   │   ├── rate-limit.ts            # تقييد معدل الطلبات متعدد الطبقات عبر Upstash Redis
│   │   ├── require-admin.ts         # حماية المسارات الإدارية والتحقق من صلاحية ADMIN / SUPER_ADMIN
│   │   ├── require-user.ts          # التحقق من جلسة العميل واستخراج معرفه
│   │   ├── safe-redirect.ts         # التحقق من روابط التحويل الداخلية ومنع Open Redirect
│   │   ├── shipping-rates.ts        # جدول أسعار الشحن والبلدان المدعومة
│   │   ├── site.ts                  # ثوابت الموقع وتوليد الروابط المطلقة للـ SEO
│   │   ├── stripe.ts                # تهيئة Stripe SDK
│   │   └── validations/auth.ts      # مخططات تحقق نماذج المصادقة في الواجهة
│   ├── messages/                    # ملفات الترجمة (ar.json, en.json)
│   ├── modules/                     # طبقة منطق الأعمال والوصول لقاعدة البيانات (Modular Monolith)
│   │   ├── addresses/               # address.repository.ts, address.service.ts, address.validators.ts
│   │   ├── auth/                    # auth.service.ts, auth.validators.ts, password-reset.repository.ts, password-reset.service.ts
│   │   ├── cart/                    # cart.service.ts, cart.validators.ts
│   │   ├── categories/              # category.repository.ts, category.service.ts, category.validators.ts
│   │   ├── checkout/                # checkout.repository.ts, checkout.service.ts, checkout.validators.ts, order-tracking.ts, order-tracking.repository.ts, order-tracking.service.ts, order-tracking.validators.ts
│   │   ├── coupons/                 # coupon.repository.ts, coupon.service.ts, coupon.validators.ts
│   │   ├── health/                  # health.repository.ts, health.service.ts, __tests__/health.service.test.ts
│   │   ├── notifications/           # auth-email-templates.ts, email-templates.ts, notification.repository.ts, notification.service.ts, __tests__/notification.service.test.ts
│   │   ├── orders/                  # order-status.ts, order-refund.adapter.ts, order.repository.ts, order.service.ts, order.validators.ts, __tests__/*
│   │   ├── payments/                # payment.service.ts, payment.types.ts, webhook.service.ts, providers/*, __tests__/*
│   │   ├── products/                # product.repository.ts, product.service.ts, product.validators.ts
│   │   ├── reports/                 # report.repository.ts, report.service.ts, report.validators.ts
│   │   ├── reviews/                 # review.repository.ts, review.service.ts, review.validators.ts
│   │   ├── seo/                     # seo.repository.ts, seo.service.ts
│   │   ├── shipping/                # shipping.service.ts, shipping.validators.ts
│   │   └── wishlist/                # wishlist.repository.ts, wishlist.service.ts, wishlist.validators.ts
│   ├── middleware.ts                # طبقة الحماية المتكاملة (Rate Limiting + Admin/Customer Guards)
│   ├── providers/                   # AppProviders.tsx, CartAuthSync.tsx, ThemeProvider.tsx
│   ├── services/                    # addresses, auth.service, categories.service, checkout.service, order-result.service, orders.service, products.service, reports, reviews, wishlist
│   ├── store/                       # مخازن الحالة العامة (cart-store.ts)
│   ├── styles/                      # متغيرات نظام التصميم (variables.css)
│   └── types/                       # تعريفات TypeScript العامة (cart.d.ts, next-auth.d.ts, global.d.ts)
├── next.config.ts                   # إعدادات Next.js وترويسات الأمان والـ Cache-Control والصور
└── package.json
```

---

## 🗄️ 4. مخطط قاعدة البيانات الشامل (Database Schema - Prisma)

المخطط المعتمد والمنفذ في [prisma/schema.prisma](file:///c:/Users/aboba/OneDrive/Desktop/alzainTea/prisma/schema.prisma):

```prisma
// ============================================================================
// Enums
// ============================================================================
enum Role { CUSTOMER ADMIN SUPER_ADMIN }
enum OrderStatus { PENDING CONFIRMED PROCESSING SHIPPED DELIVERED CANCELLED RETURNED REFUNDED FAILED }
enum PaymentStatus { UNPAID PAID FAILED REFUNDED PENDING }
enum DiscountType { PERCENTAGE FIXED }
enum ReviewStatus { PENDING APPROVED REJECTED }
enum ProductStatus { DRAFT ACTIVE ARCHIVED OUT_OF_STOCK }

// ============================================================================
// Models
// ============================================================================
model User {
  id                  String               @id @default(cuid())
  name                String
  email               String               @unique
  password            String?              // مشفر عبر Argon2id (nullable لدعم OAuth مستقبلاً)
  role                Role                 @default(CUSTOMER)
  emailVerified       DateTime?
  orders              Order[]
  addresses           Address[]
  reviews             Review[]
  wishlist            WishlistItem[]
  couponUsages        CouponUsage[]
  passwordResetTokens PasswordResetToken[]
  createdAt           DateTime             @default(now())
  updatedAt           DateTime             @updatedAt

  @@index([email])
}

model Category {
  id          String     @id @default(cuid())
  nameAr      String
  nameEn      String
  slug        String     @unique
  description String?
  image       String?
  parentId    String?    // شجرة فئات ذاتية الارتباط (Self-relation)
  parent      Category?  @relation("CategoryTree", fields: [parentId], references: [id])
  children    Category[] @relation("CategoryTree")
  products    Product[]
  createdAt   DateTime   @default(now())
  updatedAt   DateTime   @updatedAt

  @@index([parentId])
}

model Brand {
  id       String    @id @default(cuid())
  nameAr   String
  nameEn   String
  slug     String    @unique
  logo     String?
  products Product[]
}

model Product {
  id             String           @id @default(cuid())
  nameAr         String
  nameEn         String
  slug           String           @unique
  descAr         String
  descEn         String
  price          Decimal          @db.Decimal(10, 2) // السعر الأساسي بالدولار USD
  compareAtPrice Decimal?         @db.Decimal(10, 2) // السعر قبل الخصم
  stock          Int              @default(0)
  reservedStock  Int              @default(0)        // الكمية المحجوزة أثناء عمليات الدفع
  sku            String           @unique
  images         String[]
  status         ProductStatus    @default(DRAFT)
  categoryId     String
  category       Category         @relation(fields: [categoryId], references: [id])
  brandId        String?
  brand          Brand?           @relation(fields: [brandId], references: [id])
  variants       ProductVariant[]
  orderItems     OrderItem[]
  reviews        Review[]
  wishlistedBy   WishlistItem[]
  createdAt      DateTime         @default(now())
  updatedAt      DateTime         @updatedAt

  @@index([categoryId])
  @@index([status])
  @@index([slug])
  @@index([status, categoryId])   // فلترة الكتالوج حسب الفئة
  @@index([status, createdAt])    // ترتيب الأحدث
}

model ProductVariant {
  id         String      @id @default(cuid())
  productId  String
  product    Product     @relation(fields: [productId], references: [id], onDelete: Cascade)
  name       String      // مثال: "علبة 250غ" أو "شاي سيلاني فاخر"
  sku        String      @unique
  price      Decimal?    @db.Decimal(10, 2) // سعر مخصص للمتغير (اختياري)
  stock      Int         @default(0)
  orderItems OrderItem[]

  @@index([productId])
}

model Order {
  id                String           @id @default(cuid())
  userId            String?
  user              User?            @relation(fields: [userId], references: [id])
  guestEmail        String?
  status            OrderStatus      @default(PENDING)
  paymentMethod     String           // "stripe" | "tap" | "moyasar"
  paymentStatus     PaymentStatus    @default(UNPAID)
  paymentRef        String?          @unique
  currency          String
  subtotal          Decimal          @db.Decimal(10, 2)
  discount          Decimal          @default(0) @db.Decimal(10, 2)
  shippingCost      Decimal          @db.Decimal(10, 2)
  tax               Decimal          @db.Decimal(10, 2)
  total             Decimal          @db.Decimal(10, 2)
  country           String
  vatNumber         String?
  notes             String?
  couponId          String?
  coupon            Coupon?          @relation(fields: [couponId], references: [id])
  shippingAddressId String?
  shippingAddress   Address?         @relation(fields: [shippingAddressId], references: [id])
  items             OrderItem[]
  statusHistory     OrderStatusLog[]
  createdAt         DateTime         @default(now())
  updatedAt         DateTime         @updatedAt
  confirmationEmailSentAt DateTime?  // حجز ذري يمنع إرسال بريد تأكيد الطلب مرتين

  @@index([userId, createdAt])                       // استعراض طلبات العميل مرتبة بالأحدث
  @@index([status])
  @@index([paymentStatus])
  @@index([paymentStatus, createdAt])                // تقارير وتحليلات المبيعات الزمنية
  @@index([status, paymentStatus, createdAt])        // مهمة Cron لإنهاء الطلبات المنتهية دورياً
}

model OrderItem {
  id        String          @id @default(cuid())
  orderId   String
  order     Order           @relation(fields: [orderId], references: [id], onDelete: Cascade)
  productId String
  product   Product         @relation(fields: [productId], references: [id])
  variantId String?
  variant   ProductVariant? @relation(fields: [variantId], references: [id])
  quantity  Int
  price     Decimal         @db.Decimal(10, 2) // لقطة لسعر الشراء وقت الدفع

  @@index([orderId])
  @@index([productId])
}

model OrderStatusLog {
  id        String      @id @default(cuid())
  orderId   String
  order     Order       @relation(fields: [orderId], references: [id], onDelete: Cascade)
  status    OrderStatus
  note      String?
  createdAt DateTime    @default(now())

  @@index([orderId])
}

model Address {
  id         String  @id @default(cuid())
  userId     String
  user       User    @relation(fields: [userId], references: [id], onDelete: Cascade)
  fullName   String
  phone      String
  country    String
  city       String
  street     String
  postalCode String?
  isDefault  Boolean @default(false)
  orders     Order[]

  @@index([userId])
}

model Coupon {
  id                String        @id @default(cuid())
  code              String        @unique
  type              DiscountType
  value             Decimal       @db.Decimal(10, 2)
  minOrderAmount    Decimal?      @db.Decimal(10, 2)
  maxDiscountAmount Decimal?      @db.Decimal(10, 2)
  usageLimit        Int?
  usageLimitPerUser Int?          @default(1)
  usedCount         Int           @default(0)
  isActive          Boolean       @default(true)
  startsAt          DateTime?
  expiresAt         DateTime?
  orders            Order[]
  usages            CouponUsage[]
  createdAt         DateTime      @default(now())
}

model CouponUsage {
  id       String   @id @default(cuid())
  couponId String
  coupon   Coupon   @relation(fields: [couponId], references: [id])
  userId   String
  user     User     @relation(fields: [userId], references: [id])
  usedAt   DateTime @default(now())

  @@unique([couponId, userId, usedAt])
}

model Review {
  id               String       @id @default(cuid())
  productId        String
  product          Product      @relation(fields: [productId], references: [id], onDelete: Cascade)
  userId           String
  user             User         @relation(fields: [userId], references: [id])
  rating           Int          // من 1 إلى 5
  comment          String?
  status           ReviewStatus @default(PENDING)
  verifiedPurchase Boolean      @default(false)
  createdAt        DateTime     @default(now())

  @@unique([productId, userId])
  @@index([status])
  @@index([userId])
  @@index([productId, status])   // تجميع التقييمات المعتمدة للمنتج
}

model WishlistItem {
  id        String   @id @default(cuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  productId String
  product   Product  @relation(fields: [productId], references: [id], onDelete: Cascade)
  addedAt   DateTime @default(now())

  @@unique([userId, productId])
}

model PasswordResetToken {
  id        String    @id @default(cuid())
  userId    String
  user      User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  tokenHash String    @unique
  expiresAt DateTime
  usedAt    DateTime?
  createdAt DateTime  @default(now())

  @@index([userId])
  @@index([expiresAt])
}
```

---

## 🏛️ 5. معايير الهيكلة وطبقات الـ Backend المعتمدة

### أ. مسؤوليات الطبقات (Layered Architecture):
1. **Route Handler (`src/app/api/.../route.ts`)**:
   - استقبال طلب الـ HTTP واستخراج البارامترات أو الـ Body.
   - **التعامل مع بارامترات المسار غير التزامنية (Async Params)**: في Next.js 15/16، حقل `params` في دالة المسار أصبح وعداً (`Promise`)؛ لذا يجب انتظاره صراحة عبر `const { id } = await context.params`.
   - التحقق من الصلاحية، الجلسة، وتقييد معدل الطلبات (Rate Limiting).
   - التحقق من هيكل البيانات عبر `Zod Schema`.
   - استدعاء دالة الـ Service المناسبة.
   - إرجاع الرد عبر `ok(data, meta)` أو اصطياد الخطأ عبر `fail(error)`.
   - **قاعدة صارمة**: يُمنع منعاً باتاً كتابة منطق أعمال أو استعلامات Prisma مباشرة داخل Route Handler.

2. **Validators (`src/modules/*/*.validators.ts`)**:
   - مخططات Zod صارمة للمدخلات والبحث والإنشاء والتعديل.
   - تضمن رسائل خطأ واضحة باللغة العربية وتوافق الأنواع مع TypeScript تلقائياً.

3. **Service (`src/modules/*/*.service.ts`)**:
   - منطق الأعمال النقي (Business Logic): فحص تكرار البريد، حساب الأسعار، التحقق من المخزون، معالجة السلال، فحص الكوبونات، وإنشاء جلسات الدفع، وإرسال الإشعارات.
   - لا تتعامل مع كائنات `Request` أو `Response` الخاصة بـ HTTP.

4. **Repository (`src/modules/*/*.repository.ts`)**:
   - الطبقة الوحيدة المسموح لها باستدعاء `prisma` واستعلامات قاعدة البيانات.
   - تقوم بالفلترة، الترقيم (Pagination)، وإجراء المعاملات الذرية (`$transaction`).

### ب. صيغة الاستجابة الموحدة ومعالجة الأخطاء (`src/lib/api-response.ts` & `api-error.ts`):
- **النجاح (Success Response):**
  ```json
  {
    "success": true,
    "data": { ... },
    "meta": { "page": 1, "totalPages": 4, "total": 45 }
  }
  ```
- **الفشل والخطأ (Error Response):**
  ```json
  {
    "success": false,
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "بيانات غير صالحة",
      "statusCode": 400
    }
  }
  ```
- **معالجة الأخطاء المركزية (`handleApiError` عبر `fail(error)`):**
  - **`ApiError`**: إرجاع رمز الخطأ المخصص والحالة المحددة (مثل `404 PRODUCT_NOT_FOUND`, `409 CART_INVALID`, `403 PURCHASE_REQUIRED`).
  - **`ZodError`**: تحويل أخطاء التحقق إلى `400 VALIDATION_ERROR` مع أول رسالة خطأ صريحة.
  - **`Prisma Client Known Errors`**:
    - `P2002` $\longrightarrow$ تحويل تعارض القيود الفريدة إلى `409 CONFLICT` (مثل تكرار البريد أو تكرار تقييم المنتج).
    - `P2025` $\longrightarrow$ تحويل فشل وجود السجل إلى `404 NOT_FOUND`.
  - **الأخطاء الداخلية غير المتوقعة**: تسجيل تفاصيل الخطأ في خادم التطوير/الـ Logs مع إرجاع استجابة آمنة `500 INTERNAL_ERROR` ("حدث خطأ غير متوقع، يرجى المحاولة لاحقاً") لمنع تسريب بيانات البنية التحتية للعميل.

---

## 🛒 6. تفاصيل أنظمة السلة والكتالوج المنجزة (Weeks 1-3 Details)

### أ. نظام سلة المشتريات والدمج الذكي (Cart & Merge System):
- **مخزن Zustand (`src/store/cart-store.ts`)**:
  - تخزين محلي يعتمد على مفاتيح ديناميكية: `alzain-cart-storage:guest` للزائر، و `alzain-cart-storage:{userId}` للمستخدم المسجل.
  - لا يعتمد على مفتاح ثابت وحيد، لمنع اختلاط سلة الزائر مع حسابات متعددة على نفس المتصفح.
- **منطق الدمج ومزامنة المصادقة (`src/lib/cart-merge.ts` + `useCartAuthSync.ts`)**:
  - عند تسجيل الدخول، يُستدعى `mergeGuestCartIntoUser(userId)`.
  - تُدمج عناصر سلة الزائر مع أي سلة محفوظة سابقاً للمستخدم: تجمع الكميات للبنود المتطابقة ويُعتمد السعر الأحدث، وتُفرغ سلة الزائر لمنع التكرار.
  - عند تسجيل الخروج، يُعاد التبديل إلى سلة زائر نظيفة عبر `switchToGuestCart()`.
- **التحقق الخادمي من السلة (`POST /api/cart/validate`)**:
  - تستدعيها الواجهة قبل التوجه للدفع (`useCart().validateCart()`).
  - تفحص توفر المخزون الحي (`stock - reservedStock`) ومطابقة الأسعار الحالية.
  - تُرجع تحديثاً للكميات والأسعار الحقيقية مع قائمة بالملاحظات (`CartValidationIssue`).

### ب. نظام الكتالوج، البحث، الفلاتر والـ Facets:
- **البحث والفلترة (`src/hooks/useProductFiltersUrl.ts`)**:
  - مزامنة فورية للبحث النصي `q`، الفئة `category`، أدنى/أعلى سعر `minPrice`/`maxPrice`، حالة التوفر `inStock`، والترتيب `sort` مع الـ Query String في الرابط.
  - بحث نصي بتأخير زمني (Debounce 300ms) عبر `ProductSearch.tsx`.
- **نقطة نهاية الـ Facets (`GET /api/products/facets`)**:
  - تحسب الفئات المتاحة وعدد المنتجات في كل فئة، والحد الأدنى والأقصى لأسعار المنتجات المطابقة للبحث الحالي لدعم سلاسة تجربة المستخدم في شريط الفلاتر.
- **التخزين المؤقت والترقيم (Pagination)**:
  - استعلامات الواجهة مدعومة بـ TanStack Query مع `staleTime: 60s` ومكون ترقيم متجاوب `Pagination.tsx`.

### ج. لوحة تحكم المنتجات والفئات (Admin CRUD):
- شاشات مكتملة لإدارة المنتجات والفئات تحت `/admin/products` و `/admin/categories`.
- نماذج متقدمة للإنشاء والتعديل (`ProductForm.tsx`, `CategoryForm.tsx`) تدعم اللغتين (عربي/إنجليزي)، الفئات الهرمية (Parent/Child Categories)، والصور والـ SKU.
- الجداول تدعم الفلترة، الحذف والتفعيل السريع مع تأكيد العمليات.

---

## 💳 7. تفاصيل إتمام الشراء، حجز المخزون، والعناوين والكوبونات (Week 4 Details)

### أ. تدفق إتمام الشراء الخادمي الموحد (`src/modules/checkout/checkout.service.ts`):
يتم إنشاء الطلب عبر مسار `POST /api/checkout/session` باتباع خطوات صارمة:
1. **إعادة التحقق من السلة خادمياً (`validateCart`)**: لا يُعتمد أبداً على الأسعار أو الكميات القادمة من المتصفح كـ Source of Truth. إذا وُجد تعارض في السعر أو المخزون، يُرفض الطلب فوراً برمز `409 CART_INVALID`.
2. **احتساب الشحن (`calculateShipping`)**: التحقق من دعم الدولة وتحديد التكلفة ومدة التوصيل عبر `src/modules/shipping/shipping.service.ts`.
3. **تحديد البوابة والعملة (`resolveGateway`)**: اختيار البوابة الخليجية لدول الخليج مع عملتها الوطنية، أو Stripe بالدولار لبقية العالم.
4. **التحقق من الكوبون (`validateCoupon`)**: فحص شروط الكوبون وتطبيق الخصم (نسبة مئوية أو مبلغ ثابت مع مراعاة السقف الأقصى `maxDiscountAmount`).
5. **التحقق من عنوان الشحن**: للمستخدم المسجل يتم التحقق الصارم من ملكية العنوان (`assertAddressOwnership`) لمنع التلاعب بمعرفات العناوين. للزائر يتم التحقق من بيانات العنوان والبريد الإلكتروني (`guestAddress`, `guestEmail`).
6. **تحويل العملات وحساب الضريبة (VAT)**: تحويل كل بند بالدولار إلى العملة المعتمدة للطلب، ثم احتساب الضريبة (مثلاً 15% للسعودية، 5% للإمارات وعمان، 20% لبريطانيا) على الصافي بعد الخصم `(subtotal - discount)` بدقة تفادياً للتقريب التراكمي.
7. **إنشاء الطلب وحجز المخزون ذرياً (`createOrderWithStockReservation`)**:
   - تُنفذ العملية بالكامل داخل **معاملة Prisma واحدة (`prisma.$transaction`)**.
   - **المنتجات العادية**: يتم زيادة `reservedStock` بالكمية المطلوبة مع فحص شرط `stock - reservedStock >= quantity`.
   - **المتغيرات (Variants)**: يتم خصم الكمية مباشرة من حقل `stock` في جدول `ProductVariant`.
   - يتم إنشاء سجل الطلب بحالة `PENDING` وحالة دفع `UNPAID` مع إضافة سجل زمني في `OrderStatusLog`.
8. **إنشاء جلسة الدفع (Payment Session)**: استدعاء مزود الدفع المناسب وتوليد رابط جلسة الدفع `checkoutUrl`.

### ب. نظام العناوين (`src/modules/addresses/`):
- يدعم استرجاع عناوين العميل، إضافة عنوان جديد، تعديل، وحذف.
- عند تعيين عنوان كافتراضي (`isDefault: true`)، يتم تصفير الحالة الافتراضية للعناوين السابقة تلقائياً (`clearDefaultAddresses`).
- مسارات الـ API: `GET /api/addresses`, `POST /api/addresses`, `PATCH /api/addresses/[id]`, `DELETE /api/addresses/[id]`.

### ج. محرك الكوبونات (`src/modules/coupons/`):
- مسار الفحص المباشر: `POST /api/coupons/validate` مع معالجة الأخطاء برموز دقيقة (`422`):
  - `COUPON_NOT_FOUND`: الكود غير موجود أو غير مفعل.
  - `COUPON_NOT_STARTED` / `COUPON_EXPIRED`: التحقق من النافذة الزمنية للصلاحية.
  - `COUPON_LIMIT_REACHED`: استنفاد الحد الأقصى الكلي للاستخدام (`usageLimit`).
  - `COUPON_USER_LIMIT_REACHED`: فحص تكرار الاستخدام لنفس المستخدم عبر جدول `CouponUsage`.
  - `COUPON_MIN_ORDER_NOT_MET`: فحص الحد الأدنى لقيمة السلة.

---

## ⚡ 8. نظام الدفع المزدوج والتوجيه الذكي والـ Webhooks (Week 5 Details)

تم إنجاز منظومة الدفع المزدوجة بالكامل لربط السوق الخليجي المحلي بالأسواق العالمية عبر معمارية Adapter/Strategy مرنة وآمنة للغاية:

### أ. التوجيه الذكي للبوابات والـ Feature Flag (`src/modules/payments/payment.service.ts`):
- **قاعدة التوجيه التلقائي (`resolveGateway(country)`)**:
  - دول مجلس التعاون الخليجي الست (`SA`, `AE`, `OM`, `KW`, `BH`, `QA`) يتم توجيهها تلقائياً إلى **البوابة المحلية** بالعملة الرسمية للدولة.
  - كافة الدول الأخرى (مثل `US`, `GB`, `DE` وغيرها) يتم توجيهها إلى **Stripe Checkout** بالدولار الأمريكي (`USD`).
- **التبديل عبر الـ Feature Flag (`getActiveLocalGateway()`)**:
  - يدعم المتجر بوابتي **Tap Payments** و **Moyasar** بكود كامل ومختبر.
  - يتم اختيار البوابة النشطة في أي لحظة عبر متغير البيئة `PAYMENT_PROVIDER` (`tap` أو `moyasar`).
  - **التبديل الفوري دون تعديل كود**: يمكن للمتجر التبديل من Tap إلى Moyasar أو العكس بمجرد تعديل المتغير في `.env` وإعادة توجيه الـ Webhook في لوحة المزود إلى الرابط الموحد `/api/webhooks/local-gateway`.

### ب. مزود Tap Payments (`src/modules/payments/providers/tap.provider.ts`):
- **إنشاء الجلسة**: يتم استخدام `source: { id: "src_all" }` لتمكين العميل من اختيار أي طريقة دفع محلية مفعّلة على حساب التاجر (Apple Pay، بطاقات مدى mada، كي نت KNET، بنفت Benefit، بطاقات فيزا وماستركارد).
- **التحقق المشفر من الـ Webhook**:
  - قراءة الـ `hashstring` من جسم حدث الـ Webhook.
  - إعادة احتساب توقيع HMAC-SHA256 باستخدام `LOCAL_GATEWAY_WEBHOOK_SECRET` وفق الصيغة المعتمدة لبيانات المعاملة.
  - المقارنة الزمنية الثابتة `crypto.timingSafeEqual` لمنع هجمات التوقيت (Timing Attacks).
- **الاسترداد (Refund)**: تنفيذ استرداد كامل للمدفوعات عبر `refundTapCharge`.

### ج. مزود Moyasar (`src/modules/payments/providers/moyasar.provider.ts`):
- **إنشاء المعاملة**: دعم الدفع المباشر بالهللات مع تحويل تلقائي عبر HTTP client منخفض المستوى في `src/lib/payment-gateway.ts`.
- **التحقق الأمني من الـ Webhook**:
  - التحقق من صحة `secret_token` القادم ضمن جسم الحدث بمقارنته مع `LOCAL_GATEWAY_WEBHOOK_SECRET` باستخدام `crypto.timingSafeEqual`.
- **الاسترداد (Refund)**: دعم الاسترداد الكلي والجزئي بنفس وحدات العملة الصغرى (`refundMoyasarPayment`).

### د. معالجة عملات الخليج والكسور الثلاثية (`src/lib/gcc-currency.ts`):
- **العملات ثلاثية الخانات العشرية (3-Decimal Currencies)**:
  - الدينار الكويتي (`KWD`)، الريال العماني (`OMR`)، والدينار البحريني (`BHD`) تتطلب 3 خانات عشرية (1000 فلس/بيسة).
  - تم بناء دوال مخصصة `decimalPlacesFor` و `roundForCurrency` و `toMinorUnits` تراعي هذه الخصوصية وتمنع تماماً أخطاء التقريب المالي.
- **تحويل الأسعار من الدولار إلى العملة المحلية**:
  - المنتجات تُسعر وتُخزن بالدولار (`USD`) كمصدر حقيقة وحيد.
  - تُحول كل العناصر (المجموع، الخصم، الشحن، الضريبة) إلى العملة المحلية أولاً ثم يُحسب الإجمالي النهائي لتفادي تراكم الفروقات.

### هـ. خدمة الـ Webhooks الموحدة (`src/modules/payments/webhook.service.ts`) وضمان الـ Idempotency:
تم توحيد منطق معالجة أحداث الدفع لكل البوابات في `webhook.service.ts` بحيث تكون مسارات HTTP (`/api/webhooks/stripe` و `/api/webhooks/local-gateway`) رقيقة تماماً:
1. **التحقق المشفر (`verifyWebhookOrReject`)**:
   - Stripe: التحقق من ترويسة `stripe-signature` عبر SDK (مهلة جلسة الدفع `PAYMENT_SESSION_TTL_MINUTES = 55` دقيقة لتسبق مهلة الـ Cron البالغة 60 دقيقة).
   - البوابة المحلية (`tap` أو `moyasar`): التحقق من `hashstring` (HMAC-SHA256) أو `secret_token` بمقارنة ثابتة التوقيت (`timingSafeEqual`).
2. **مطابقة المبلغ والعملة ورصد الشذوذات (`checkPaidAmount` & `reportWebhookAnomaly`)**:
   - عند وصول حدث `PAID`، يتحقق النظام من تطابق العملة والمبلغ المدفوع بالوحدة الصغرى مع `order.total` (مع هامش تقريب للعملات ثلاثية الخانات).
   - الوضع الافتراضي `warn` يسجّل التنبيهات بصيغة `[WEBHOOK_ANOMALY]` دون رفض دفعة موقعة، ويمكن تشديده بالرفض التلقائي عبر `WEBHOOK_AMOUNT_CHECK="enforce"`.
   - رصد الدفعات بلا طلب (`PAID_WITHOUT_ORDER`)، تعارض `orderId`، الدفعات المتأخرة على طلبات منتهية/ملغاة (`LATE_PAYMENT_ON_CLOSED_ORDER`)، والاسترداد الخارجي من لوحة المزود (`EXTERNAL_REFUND` عبر `charge.refunded` أو `payment_refunded` مع تحويل `pi_...` إلى `cs_...` عبر `resolveOrderPaymentRef`).
3. **الـ Idempotency وبريد التأكيد عبر `after()`**:
   - **عند نجاح الدفع (`PAID`)**: استدعاء `markOrderPaid(orderId, gatewayLabel)` بشكل ذري (خصم `stock` وتصفير `reservedStock` وتحديث الحالة إلى `CONFIRMED`)، ثم جدولة بريد التأكيد في **كلا المسارين** (Stripe والبوابة المحلية) عبر `after(() => sendOrderConfirmationEmail(emailOrderId))` حتى في حالة `ALREADY_PAID` (الحجز الذري يمنع التكرار).
   - **عند فشل الدفع أو انتهاء الجلسة (`FAILED`)**: استدعاء `releaseReservedStock` لتحرير المخزون المحجوز فوراً.
4. **تحرير المخزون الذري المحمي (`releaseReservedStock`)**:
   - يعمل داخل `prisma.$transaction`.
   - للمنتجات العادية: يطرح الكمية من `reservedStock` لتعود متاحة للبيع فوراً.
   - للمتغيرات (Variants): يضيف الكمية مجدداً إلى `stock`.
   - يسجل سبب الإلغاء في `OrderStatusLog`، ويمنع تحرير المخزون مرتين لنفس الطلب.

### و. اختبارات دورة الدفع والـ Webhooks الآلية:
تغطية شاملة عبر Vitest في `payment-cycle.test.ts` و `webhook.service.test.ts` و `src/__tests__/webhook-routes.test.ts`:
1. **اختبار توجيه البوابات**: التأكد من توجيه الدول غير الخليجية لـ Stripe، وتوجيه دول الخليج لـ Tap أو Moyasar وفق متغير البيئة، ورمي استثناء صريح عند وضع قيمة غير مدعومة.
2. **اختبار توقيع Tap و Moyasar و Stripe**: التأكد من قبول التواقيع السليمة ورفض أي حدث تم التلاعب بقيمته دون تسريب تفاصيل داخلية.
3. **اختبار `webhook.service.ts` ومطابقة المبالغ**: التحقق من `checkPaidAmount` ووضعي `warn` / `enforce` ورصد الدفعات المتأخرة والاستردادات الخارجية.
4. **اختبار عدم التكرار (Idempotency)**: التأكد من عدم خصم المخزون مرتين عند تكرار `markOrderPaid` وعدم إعادة المخزون مرتين عند تكرار `releaseReservedStock`.

---

## 📦 9. تفاصيل دورة حياة الطلبات، إدارة المخزون، الاسترداد المالي، ولوحة الإدارة (Week 6 Details)

تم إنجاز منظومة دورة حياة الطلبات (Orders Lifecycle) وإدارتها في لوحة التحكم وبوابة العميل بالكامل وفق أعلى معايير الأمان المالي والنزاهة المحاسبية للمخزون:

### أ. آلة حالات الطلب وانتقالات الحالات الصارمة (`src/modules/orders/order-status.ts`):
- **مصفوفة الانتقالات المسموحة (`ORDER_TRANSITIONS`)**:
  - `PENDING` $\longrightarrow$ `["CONFIRMED", "CANCELLED", "FAILED"]`
  - `CONFIRMED` $\longrightarrow$ `["PROCESSING", "CANCELLED"]`
  - `PROCESSING` $\longrightarrow$ `["SHIPPED", "CANCELLED"]`
  - `SHIPPED` $\longrightarrow$ `["DELIVERED", "RETURNED"]`
  - `DELIVERED` $\longrightarrow$ `["RETURNED", "REFUNDED"]`
  - `RETURNED` $\longrightarrow$ `["REFUNDED"]`
- **الحالات النهائية (Terminal States)**:
  - `CANCELLED`, `REFUNDED`, `FAILED` — حالات نهائية محصورة ومغلقة لا تسمح بأي انتقال بعدها منعاً للتلاعب (`isTerminalStatus`).
- **تحديد الصلاحيات الموجهة (Role-Based State Transitions)**:
  - **حالات Webhooks و Cron فقط**: `PENDING`, `CONFIRMED`, `FAILED` تُدار آلياً بواسطة إشعارات بوابات الدفع أو مهمة إنهاء الطلبات المنتهية.
  - **حالات المدير المسموحة (`ADMIN_SETTABLE_STATUSES`)**: `PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`, `RETURNED`, `REFUNDED`.
  - **حالات إلغاء العميل (`CUSTOMER_CANCELLABLE_STATUSES`)**: مسموح للعميل إلغاء طلبه فقط إذا كان في حالة `PENDING` (بانتظار الدفع) أو `CONFIRMED` (مدفوع وبانتظار بدء التجهيز)، ويُمنع الإلغاء الذاتي بعد الدخول في `PROCESSING`.

### ب. خطة الانتقال وتأثيرات المخزون الذرية (`planTransition` & `StockEffect`):
- **أنواع التأثير على المخزون (`StockEffect`)**:
  1. `NONE`: لا تأثير على المخزون (مثل الانتقال من `CONFIRMED` إلى `PROCESSING` ثم `SHIPPED`).
  2. `RELEASE_RESERVED`: للطلبات غير المدفوعة الملغاة أو الفاشلة — تحرير الكميات من `reservedStock` للمنتجات العادية، وإعادتها إلى `stock` للمتغيرات (`ProductVariant`).
  3. `RESTOCK`: للطلبات المدفوعة الملغاة أو المرتجعة التي يقرر إعادتها للمخزون — زيادة رصيد `stock` الفعلي للمنتجات والمتغيرات.
- **منع حالات الجمود الميت (Deadlock Prevention)**:
  - فرز بنود الطلب أبجدياً حسب معرف المنتج والمتغير (`productId:variantId`) قبل تنفيذ استعلامات التحديث في قاعدة البيانات، لضمان تسلسل ثابت للأقفال عند معالجة طلبات متزامنة.
- **التزامن التفاؤلي الصارم (Optimistic Concurrency & Compare-and-Set)**:
  - يُنفذ الانتقال داخل معاملة ذرية `prisma.$transaction` باستخدام تحديث شرطي:
    `prisma.order.updateMany({ where: { id: orderId, status: from }, data: { status: to } })`
  - إذا كان `count === 0`، يرمي النظام خطأ `409 ORDER_STATE_CONFLICT`، مما يمنع حدوث Race Conditions بين نقرات متعددة أو بين المشرف والـ Webhook.
- **سجل التدقيق الزمني الشامل (`OrderStatusLog`)**:
  - كل تغيير في الحالة يسجل تلقائياً مع طابع زمني وهوية الفاعل: `[admin:userId]`, `[customer:userId]`, أو `[system]`.

### ج. حماية الاسترداد المالي وقفل التزامن (Refund Concurrency Lock & Adapter):
- **قفل الاسترداد الذري (`claimRefund` / `revertRefundClaim`)**:
  - قبل استدعاء بوابة الدفع الخارجية، يقوم النظام بحجز عملية الاسترداد بتحويل `paymentStatus` من `PAID` إلى `PENDING` شرطياً (`updateMany where paymentStatus = "PAID"`).
  - إذا سبقت عملية أخرى هذا الطلب، يفشل الحجز فوراً برمز `409 REFUND_IN_PROGRESS`، مما يمنع النقر المزدوج واسترداد المبلغ مرتين.
  - في حال تعثر الاتصال ببوابة الدفع، يُلغى الحجز تلقائياً (`revertRefundClaim`) لتعود الحالة إلى `PAID`.
- **مهايئ الاسترداد المالي (`src/modules/orders/order-refund.adapter.ts`)**:
  - عزل منطق الطلبات عن تفاصيل بوابات الدفع؛ حيث يستدعي `refundPayment` الموحدة في موديول الدفع بكامل قيمة الطلب وبالعملة الأصلية.

### د. إلغاء العميل لطلبه وحماية الخصوصية (`POST /api/orders/[id]/cancel`):
- فحص الجلسة عبر `requireUser()`، والتحقق الصارم من ملكية العميل للطلب (`order.userId === user.id`).
- إرجاع خطأ `404 ORDER_NOT_FOUND` (بدل 403) إذا لم يكن الطلب للمستخدم، لمنع استكشاف وجود طلبات المستخدمين الآخرين (ID Enumeration).
- إذا كان الطلب مدفوعاً، يتم بدء الاسترداد المالي آلياً وتحرير المخزون.

### هـ. الجدولة الآلية لإنهاء الطلبات المعلقة وتحرير المخزون (Scheduled Cron):
- **نقطة النهاية المجدولة (`GET /api/cron/expire-orders`)**:
  - محمية بمطابقة سرية ثابتة التوقيت (`timingSafeEqual`) لترويسة `Authorization: Bearer $CRON_SECRET`.
  - تستدعي `expireStalePendingOrders(60)` للبحث عن الطلبات في حالة `PENDING` و `UNPAID` التي تجاوز عمرها 60 دقيقة.
  - تنقل حالتها ذرياً إلى `FAILED`، وتحرر المخزون المحجوز، وتوثق الفاعل كـ `[system]`.
- **آلية التشغيل (`.github/workflows/expire-orders.yml`)**:
  - مجدولة في GitHub Actions للعمل كل 15 دقيقة (`*/15 * * * *`) عبر استدعاء نقطة النهاية باستخدام `secrets.CRON_SECRET` (ويمكن تشغيلها كذلك على Vercel Cron في خطة Pro).

### و. واجهات المستخدم ولوحة تحكم الطلبات (Admin & Customer Portals):
1. **بوابة العميل (`/account/orders` و `/account/orders/[id]`)**:
   - استعراض تاريخ طلبات العميل مع الترقيم وحالة الدفع والطلب.
   - صفحة تفاصيل الطلب (`MyOrderDetail.tsx`): عرض البنود، الأسعار، العناوين، تتبع زمني ديناميكي (`OrderTimeline`) يخفي الملاحظات الإدارية الداخلية، وزر إلغاء الطلب المتاح في الحالات المبكرة.
2. **لوحة الإدارة (`/admin/orders` و `/admin/orders/[id]`)**:
   - جدول إدارة الطلبات (`OrdersTable.tsx`): بحث نصي Debounced برقم الطلب أو البريد أو الاسم، فلترة بحالة الطلب وحالة الدفع والدولة والنطاق الزمني، ترقيم، وتصدير CSV (`buildOrdersCsv` و `downloadCsv` في `src/lib/orders-csv.ts` مع حماية Formula Injection وترميز UTF-8 BOM).
   - تفاصيل الطلب وتحديث الحالات (`OrderDetail.tsx`):
     - فحص الحالات التالية المتاحة للمدير تلقائياً وتوليد أزرار الانتقال الصالحة فقط.
     - مربع تأكيد العمليات الحرجة (الإلغاء والاسترداد) مع تحذير واضح بعدم قابلية التراجع.
     - حقل ملاحظة إدارية يُسجل في `OrderStatusLog`.
     - خيار تبديل `restock` لإعادة المنتج إلى المخزون عند تحديد حالة `RETURNED`.
3. **مكونات الواجهة المشتركة**:
   - `OrderStatusBadge` و `PaymentStatusBadge`: شارات حالة ملونة تدعم اللغتين العربية والإنجليزية.
   - `OrderTimeline`: شريط زمني عمودي تفاعلي يعرض دورة حياة الطلب التاريخية.
   - `src/lib/order-format.ts`: تنسيق المبالغ المالية بدعم تلقائي ومحلي لعملات الخليج والعملات العالمية عبر `Intl.NumberFormat`.

### ز. حزمة اختبارات دورة حياة الطلبات (`src/modules/orders/__tests__/order-status.test.ts`):
- تغطية شاملة تشمل:
  1. التحقق من سلامة كافة أهداف الانتقال في مصفوفة الحالات.
  2. اختبار الحالات النهائية وتأكيد استحالة الخروج منها.
  3. اختبار رفض القفز بين المراحل غير المسموحة (مثل PENDING مباشرة إلى SHIPPED).
  4. اختبار قيود الإدارة (منع تعيين PENDING أو CONFIRMED يدوياً).
  5. اختبار توليد خطة الانتقال (`planTransition`): فحص حالات تحرير المخزون غير المدفوع، إعادة المخزون للطلب المدفوع وتفعيل الاسترداد، وحظر الإلغاء أثناء وجود دفعة قيد المعالجة.

---

---

## ⭐ 10. تفاصيل المراجعات والمفضلة وإشعارات البريد ولوحة التقارير وإصلاحات المشروع (Week 7 Details & System Hardening)

تم إنجاز منظومة المراجعات، قائمة الرغبات، إشعارات البريد الإلكتروني عبر Resend، ولوحة التقارير والإحصائيات الإدارية، بالتزامن مع حزمة إصلاحات معمارية شاملة لضمان أقصى درجات الاستقرار:

### أ. نظام تقييمات ومراجعات المنتجات والاعتدال الإداري (`src/modules/reviews/`):
- **التحقق الصارم من الشراء الفعلي والتسليم (`hasDeliveredPurchase`)**:
  - فحص وجود سجل في جدول `OrderItem` يرتبط بطلب للمستخدم نفسه وتكون حالته `DELIVERED`.
  - لا يُسمح بكتابة أي تقييم ما لم يستلم العميل المنتج فعلياً (`PURCHASE_REQUIRED - 403`).
- **منع تكرار التقييمات وقفل التزامن**:
  - قيد فريد على مستوى قاعدة البيانات: `@@unique([productId, userId])`.
  - اصطياد خطأ Prisma `P2002` في حال حدوث محاولات إرسال متزامنة وتحويله إلى `409 REVIEW_ALREADY_EXISTS`.
- **حساب الإحصائيات وتوزيع النجوم (`buildSummary` & `ratingDistribution`)**:
  - حساب متوسط التقييم العام مقرباً لأقرب خانة عشرية.
  - حساب توزيع النجوم من 1 إلى 5 نجوم عبر Prisma `groupBy` لعرض أشرطة التقدم للمشترين.
- **حماية خصوصية العملاء (`maskName`)**:
  - إخفاء الاسم الكامل للعميل وعرض الاسم الأول مع الحرف الأول من اسم العائلة فقط (مثال: "سالم خ.") في المراجعات العامة.
- **سياق المشاهد المخصص للمنتج (`viewer`)**:
  - إرجاع كائن `viewer` يحتوي على:
    - `canReview`: هل يحق له التقييم الآن (استلم المنتج ولم يسبق له التقييم).
    - `hasReviewed`: هل قيّم المنتج سابقاً.
    - `myReview`: التقييم الخاص به وحالته الحالية (`PENDING`, `APPROVED`, `REJECTED`).
- **لوحة إدارة واعتدال المراجعات (`/admin/reviews`)**:
  - جدول إداري متكامل `ReviewsTable.tsx` مع بطاقات الإحصائيات `ReviewsStats.tsx` (`GET /api/admin/reviews/stats`)، يدعم الفلترة بحالة المراجعة والتقييم والشراء الموثق والبحث النصي والترقيم، وقبول المراجعة (`APPROVED`)، أو رفضها (`REJECTED`)، أو حذفها نهائياً، بالإضافة إلى الإجراءات الجماعية (`POST /api/admin/reviews/bulk`).
- **واجهات المستخدم**:
  - مكون `ProductReviews.tsx`: عرض قائمة المراجعات المعتمدة، توزيع النجوم، ونموذج إرسال التقييم.
  - مكون `StarRating.tsx`: مكون تفاعلي لاختيار النجوم وتلوينها مع دعم حالات القراءة فقط أو التحرير.

### ب. نظام قائمة الرغبات الذكية (Wishlist System - `src/modules/wishlist/`):
- **إضافة وحذف المنتجات بآلية Idempotent ضد التكرار**:
  - الإضافة عبر Prisma `upsert`، والحذف عبر `deleteMany`.
  - التحقق من نشاط المنتج (`status === "ACTIVE"`) قبل إضافته لمنع إضافة منتجات مسودة أو مؤرشفة.
- **نقطة نهاية سريعة وخفيفة للمعرفات فقط (`idsOnly=true`)**:
  - المسار `GET /api/wishlist?idsOnly=true` يسترجع مصفوفة المعرفات `string[]` فقط عبر استعلام مباشر وسريع.
  - يُمكّن بطاقات المنتجات في صفحات الكتالوج والبحث من تلوين أيقونة القلب فورياً دون الحاجة لجلب كائنات المنتجات بالكامل.
- **حساب المخزون الفعلي المتاح لحظياً**:
  - استرجاع عناصر المفضلة مع احتساب الرصيد المتاح للبيع: `available = max(0, stock - reservedStock)` وتنبيه العميل في حال نفاد الكمية.
- **واجهات المستخدم**:
  - زر المفضلة التفاعلي `WishlistButton.tsx` المدمج مع كل بطاقة منتج وصفحة التفاصيل.
  - صفحة العميل المخصصة `/account/wishlist` ومكون `MyWishlist.tsx` لإدارة المنتجات المفضلة ونقلها مباشرة إلى السلة.

### ج. خدمة إشعارات البريد وتأكيد الطلبات غير المعطلة (Resend Email Service - `src/modules/notifications/`):
- **عميل Resend الموحد (`src/lib/email.ts`)**:
  - تهيئة عميل Resend مع فحص آمن لمتغير `RESEND_API_KEY`.
  - تخطي الإرسال بسلاسة في حال عدم توفر المفتاح مع تسجيل تحذير دون رمي استثناءات تعطل مسار العمل.
- **الحجز الذري ومنع التكرار (`claimConfirmationEmail`)**:
  - استعلام شرطي ذري:
    `prisma.order.updateMany({ where: { id: orderId, confirmationEmailSentAt: null }, data: { confirmationEmailSentAt: new Date() } })`
  - يضمن نجاح الحجز مرة واحدة فقط ويمنع تماماً إرسال بريد التأكيد أكثر من مرة لنفس الطلب (Idempotency).
- **آلية التراجع عند الفشل (`revertConfirmationEmailClaim`)**:
  - في حال تعثر إرسال البريد عبر الشبكة، يتم تصفير حقل `confirmationEmailSentAt` تلقائياً ليتاح للنظام إعادة المحاولة لاحقاً.
- **قوالب البريد ثنائية اللغة المتوافقة مع كافة العملاء (`email-templates.ts` و `auth-email-templates.ts`)**:
  - توليد نسختين متكاملتين: نسخة HTML بتنسيق احترافي متجاوب، ونسخة نصية صريحة (Plain Text) لرسائل تأكيد الطلبات واستعادة كلمة المرور والتنبيه الأمني عند تغييرها.
  - تشمل بيانات تأكيد الطلب: رقم الطلب المختصر، اسم العميل، جدول البنود والكميات والأسعار، تفاصيل الخصم والشحن والضريبة والمجموع النهائي بالعملة المعتمدة، ورابط مباشر لتتبع الطلب للعملاء المسجلين.
- **التكامل غير المعطل عبر Next.js `after()`**:
  - داخل معالجي الـ Webhook (`/api/webhooks/stripe` و `/api/webhooks/local-gateway`):
    `after(() => sendOrderConfirmationEmail(emailOrderId));`
  - وكذلك داخل مسارات المصادقة (`/api/auth/forgot-password` و `/api/auth/reset-password`) لإرسال رابط الاستعادة وإشعار تغيير كلمة المرور في الخلفية بعد إرجاع الاستجابة.
- **حزمة اختبارات وحدة آلية (`src/modules/notifications/__tests__/notification.service.test.ts`)**:
  - اختبار نجاح الإرسال لمرة واحدة.
  - اختبار رفض الإرسال المكرر (`ALREADY_SENT`).
  - اختبار إلغاء الحجز الذري عند فشل مزود البريد.
  - اختبار رفض إرسال بريد لطلب غير مدفوع (`NOT_PAID`).

### د. لوحة تقارير وتحليلات المبيعات والإدارة المتقدمة (`src/modules/reports/`):
- **تجميع الإيرادات والمبيعات بتعدد العملات (`revenueByCurrency` & `salesByCountry`)**:
  - استعلامات تجميعية عبر Prisma `groupBy` تستثني الطلبات الملغاة والمرتجعة والفاشلة.
  - تصنيف الإيرادات بدقة حسب العملة (SAR, AED, OMR, KWD, BHD, QAR, USD) وتوزيع المبيعات حسب الدول.
- **أفضل 5 منتجات مبيعاً (`topProducts`)**:
  - تجميع بنود الطلبات المدفوعة وحساب مجموع الكميات المباعة لكل منتج وربطه ببيانات المنتج وصوره.
- **السلسلة الزمنية اليومية للطلبات (`dailyPaidOrders` & `fillDailySeries`)**:
  - استعلام SQL مخصص يحسب عدد الطلبات المدفوعة لكل يوم خلال الفترة المحددة (مثلاً 30 يوماً).
  - ملء الأيام التي لا تحتوي مبيعات بصفر تلقائياً لضمان رسم بياني متصل وسلس في الواجهة.
- **مؤشرات الأداء الرئيسية (KPIs)**:
  - احتساب إجمالي الطلبات المدفوعة، إجمالي كل الطلبات، عدد العملاء الجدد المسجلين، وعدد المراجعات التي بانتظار الاعتماد.
- **محرك تنبيهات المخزون المنخفض (`lowStock` / `getLowStock`)**:
  - استعلام SQL ذري يحسب الرصيد المتاح للبيع `(stock - reservedStock)` للمنتجات النشطة.
  - فرز المنتجات تصاعدياً بحسب الأقرب للنفاد مقارنة بحد التنبيه (`threshold`).
- **واجهة الإدارة (`DashboardStats.tsx` و `/admin/page.tsx`)**:
  - بطاقات إحصائية تفاعلية، جداول إيرادات العملات ومبيعات الدول، قائمة المنتجات الأكثر مبيعاً، وتنبيهات المخزون الحرج.

### هـ. حزمة الإصلاحات الشاملة، فحص الصحة، واستعادة كلمة المرور:
- **ترقية مشغل Prisma 7 والـ Driver Adapter**:
  - اعتماد `@prisma/adapter-pg` مع `PrismaPg` في `src/lib/prisma.ts` مع تفعيل التحقق الصارم من شهادة SSL (`ssl: { rejectUnauthorized: true }`).
  - ملف التكوين الرسمي `prisma.config.ts` لضبط مسارات المخطط والهجرات والبذر وفق معيار Prisma 7 الحديث، وملف `neon.ts` لسياسة فروع Neon (`@neon/config/v1`).
- **توحيد التعامل مع Next.js 15/16 Async Params**:
  - تحديث كافة مسارات الـ Route Handlers التي تحتوي بارامترات ديناميكية لانتظار كائن `context.params` بأسلوب `await` (مثل `const { id } = await context.params` و `const { slug } = await context.params`) لإنهاء أي تحذيرات أو أخطاء تشغيلية.
- **مركزية وتوحيد معالجة الأخطاء (`handleApiError` و `fail(error)`)**:
  - توحيد دالة `fail(error)` في `src/lib/api-response.ts` لتقوم بتفويض المعالجة لـ `handleApiError` في `src/lib/api-error.ts`.
  - معالجة ذكية لأخطاء Zod، أخطاء Prisma العلائقية (`P2002`, `P2025`)، وأخطاء الـ `ApiError`، مع حجب التفاصيل الداخلية للأخطاء غير المتوقعة خلف رمز `500 INTERNAL_ERROR`.
- **وحدة فحص الصحة (`src/modules/health/` و `GET /api/health`)**:
  - فحص اتصال قاعدة البيانات بمهلة 5 ثوانٍ (`DB_TIMEOUT_MS = 5000`) وإرجاع `{ status: "ok" | "degraded", checks: { database }, latencyMs, timestamp }` مع `Cache-Control: no-store` وحالة `200` أو `503`.
- **وحدة استعادة كلمة المرور (`src/modules/auth/password-reset.service.ts`)**:
  - توليد رمز عشوائي (32 بايت `base64url`) وتخزين بصمته `SHA-256` في جدول `PasswordResetToken` لمدة 30 دقيقة، مع حماية الاستجابة الموحدة ومنع إعادة استخدام الرمز.
- **تحسين مزودي الواجهة (AppProviders & TanStack Query)**:
  - ضبط حاوية `QueryClient` في `src/providers/AppProviders.tsx` مع `staleTime: 60s` وتعطيل `refetchOnWindowFocus`، ودمج `SessionProvider`, `CartAuthSync`, `ThemeProvider`, و `NextIntlClientProvider`.

---

## 🛡️ 11. تفاصيل الأمان المتقدم، محرك الـ SEO، اختبارات E2E، وتحسين الأداء وخط التكامل المستمر (Week 8 Details)

تم إنجاز الأسبوع الثامن بالكامل لتتويج المتجر بأعلى معايير الحماية المؤسسية، محرك SEO ثنائي اللغة متكامل، تغطية اختبارات شاملة مع Playwright، فهارس قاعدة بيانات مركبة عالية السرعة، وسير عمل آلي في GitHub Actions:

### أ. التدقيق الأمني الآلي الصارم (`src/__tests__/security/api-audit.test.ts`):
جناح اختبارات استباقي ومؤتمت يعمل مع Vitest يفحص كود المشروع ومسارات الـ API بالكامل للتأكد من انضباط المعايير المعمارية والأمنية:
1. **عزل طبقة البيانات (No Direct Prisma in Routes)**: التحقق من عدم قيام أي Route Handler باستيراد `@/lib/prisma` أو `@prisma/client` أو استدعاء `prisma` مباشرة، لفرض تدفق `Route -> Service -> Repository` إجبارياً.
2. **حراسة مسارات الإدارة (`requireAdmin`)**: فحص كافة مسارات `/api/admin/*` والتأكد من احتوائها على استدعاء صريح لدالة `requireAdmin()`.
3. **حراسة مسارات العميل والخصوصية (`requireUser`)**: فحص مسارات الطلبات والمراجعات والمفضلة والعناوين والتأكد من التحقق الإلزامي من جلسة المستخدم وهويته.
4. **التحقق الإلزامي من المدخلات عبر Zod**: فحص كافة مسارات التعديل والكتابة (`POST`, `PUT`, `PATCH`) والتأكد من تطبيق `safeParse` أو `parse` عبر مخططات Zod (مع استثناء الـ Webhooks والـ Cron المعزولة أمنياً).
5. **معالجة الأخطاء الموحدة**: التأكد من عدم استخدام استجابات أخطاء عشوائية والتزام كافة المسارات بدوال `fail()` أو `handleApiError()`.
6. **انتظار البارامترات غير التزامنية (`Async Params`)**: التأكد من انتظار كائن `context.params` بأسلوب `await` في كافة المسارات الديناميكية المتوافقة مع Next.js 15/16.
7. **منع هجمات الحقن والـ XSS**: التأكد من خلو المشروع تماماً من أي استعلامات SQL غير آمنة (`$queryRawUnsafe` / `$executeRawUnsafe`)، وحصر استخدام `dangerouslySetInnerHTML` حصرياً على وسوم البيانات المهيكلة داخل `JsonLd.tsx`.
8. **منع تسريب الأسرار**: التحقق من عدم وجود أي مفاتيح خاصة أو كلمات مرور أو توكنات سرية مُعرّضة عبر بادئة `NEXT_PUBLIC_*`.

### ب. ترويسات الأمان المتقدمة وسياسة أمان المحتوى (`next.config.ts` & CSP):
- **سياسة أمان المحتوى (Content Security Policy - CSP)**:
  - ضبط شامل للمصادر الموثوقة: نصوص برمجية من النطاق نفسه و Stripe (`https://js.stripe.com`) و Vercel Scripts، خطوط من Google Fonts، صور من التخزين السحابي (`blob:`, `data:`, HTTPS)، واتصالات آمنة لـ Stripe API و Vercel Insights.
  - حظر الإطارات الخارجية (`frame-ancestors 'none'`) وحظر كائنات الوسائط غير الآمنة (`object-src 'none'`).
  - وضع التقرير المبدئي: افتراضياً تُرسل الترويسة كـ `Content-Security-Policy-Report-Only` لمراقبة سجلات الكونسول دون إعاقة واجهات المستخدم، مع إمكانية التبديل للإنفاذ الصارم الفوري عبر المتغير البيئي `CSP_ENFORCE="true"`.
- **الترويسات الأمنية المؤسسية**:
  - `Strict-Transport-Security` (HSTS): فرض الاتصال المشفر لمدة عامين مع تضمين النطاقات الفرعية والقائمة المسبقة (`preload`).
  - `X-Frame-Options: DENY`: منع تضمين صفحات المتجر في iframe لحمايته تماماً من هجمات Clickjacking.
  - `X-Content-Type-Options: nosniff`: منع المتصفح من استنتاج نوع المحتوى خلافاً لترويسة MIME لتفادي هجمات رفع الملفات الخبيثة.
  - `Referrer-Policy: strict-origin-when-cross-origin`: حماية خصوصية العميل عند الانتقال لروابط خارجية.
  - `Permissions-Policy`: حجب الوصول للكاميرا والميكروفون والموقع الجغرافي وقصر إذن الدفع على المتجر و Stripe.
  - `Cross-Origin-Opener-Policy: same-origin-allow-popups`: عزل سياق التصفح مع السماح بنوافذ الدفع المنبثقة.
  - `poweredByHeader: false`: إخفاء ترويسة `X-Powered-By: Next.js` لمنع كشف بيئة التشغيل.

### ج. طبقات تحديد المعدل المتقدمة (Edge & Route Limiters via Upstash) وترويسات الكاش:
توسيع نظام الـ Rate Limiting في `src/lib/rate-limit.ts` ودمجه بالـ Edge Middleware (`src/middleware.ts`):
1. **مستويات التحديد المتخصصة**:
   - `edgeAuthRateLimit`: 10 محاولات في الدقيقة لمسارات التسجيل والمصادقة واستعادة وتعيين كلمة المرور لمنع هجمات القوة الغاشمة (Brute-force).
   - `edgeAuthHourlyRateLimit`: 40 محاولة في الساعة لكل IP كطبقة حماية ثانية طويلة المدى ضد التخمين الموزع.
   - `passwordResetEmailRateLimit`: 3 محاولات في الساعة لكل بريد إلكتروني عبر `/api/auth/forgot-password` لمنع إغراق صندوق البريد.
   - `sensitiveWriteRateLimit`: 30 طلباً في الدقيقة لعمليات الكتابة الحساسة (الكوبونات، المراجعات، المفضلة، العناوين، الطلبات) لمنع إغراق الخادم بالبيانات.
   - `apiRateLimit`: 120 طلباً في الدقيقة للمسارات العامة.
   - `adminRateLimit`: 300 طلب في الدقيقة لمسارات الإدارة.
   - `checkoutRateLimit`: 5 طلبات في الدقيقة لجلسات إتمام الشراء لمنع استنزاف المخزون والطلبات الوهمية.
2. **استثناء المسارات الموثوقة**: استثناء إشعارات الـ Webhooks الموقعة رقمياً لـ Stripe و Tap و Moyasar، ومهمة الـ Cron المجدولة المحمية بـ `CRON_SECRET`.
3. **آلية المرونة واستمرارية المتجر (Fail-Open Architecture)**: في حال انقطاع الاتصال بخادم Upstash Redis، يلتقط النظام الاستثناء ويعيد `PASS` لتفادي تعطيل عمليات البيع الحقيقية مع تسجيل تحذير في سجلات الخادم.
4. **ترويسات المعايير العالمية وتخزين الكاش (`next.config.ts`)**: إرجاع ترويسات `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset` مع ترويسة `Retry-After` عند تجاوز الحد الأقصى (رمز `429 RATE_LIMITED`)، بالإضافة إلى ترويسات `Cache-Control` في `next.config.ts` للأصول الثابتة `/assets/*` ومسارات القراءة العامة (`/api/products`, `/api/products/facets`, `/api/categories`) ودعم صور `avif`/`webp`.

### د. محرك الـ SEO والبيانات المهيكلة المتقدمة (`src/modules/seo/`):
- **بنية الموديول الخادمية المعزولة**:
  - `seo.repository.ts`: استعلامات Prisma خفيفة ومحددة الحقول تجلب فقط بيانات العنوان والوصف والـ SKU والصور والتقييمات المعتمدة، واستعلامات توليد روابط الـ Sitemap.
  - `seo.service.ts`: بناء الـ Metadata ووسوم OpenGraph و Twitter Cards ثنائية اللغة، مع دمج الـ Cache عبر `unstable_cache` بمهلة إعادة تحقق 5 دقائق (`revalidate: 300`) لمنع تكرار استعلامات قاعدة البيانات بين الـ Layout والصفحة.
- **التوليد الديناميكي لبيانات الصفحات (`layout.tsx`)**:
  - `src/app/(shop)/products/[slug]/layout.tsx`: توليد ديناميكي لعنوان المنتج والوصف العربي/الإنجليزي والرابط الأصلي (Canonical URL)، وحقن وسوم Schema.org.
  - `src/app/(shop)/category/[slug]/layout.tsx`: توليد ديناميكي لبيانات الفئات وتدرج روابط شجرة التصنيف.
- **البيانات المهيكلة الغنية (JSON-LD via Schema.org)**:
  - مخطط `Product`: يشمل اسم المنتج، الوصف، الـ SKU، مصفوفة الصور، العلامة التجارية، الفئة، وعرض السعر بالدولار `Offer` مع العملة وحالة التوفر اللحظية (`InStock` أو `OutOfStock` بناءً على المخزون الحي `stock - reservedStock`)، ومخطط التقييم الإجمالي `AggregateRating` (المتوسط وعدد المراجعات المعتمدة).
  - مخطط `BreadcrumbList`: شجرة تنقل هرمية تُرشد محركات البحث لتسلسل الصفحات (الرئيسية ← المنتجات ← الفئة ← المنتج).
- **خريطة الموقع الذكية (`src/app/sitemap.ts`)**:
  - توليد تلقائي للروابط بمهلة كاش ساعة واحدة (`revalidate = 3600`).
  - تشمل الصفحات الثابتة (`/`, `/products`, `/about`, `/faqs`, `/pricing`)، صفحات الفئات الديناميكية مع أولوية 0.7 وتحديث أسبوعي، وصفحات المنتجات النشطة مع أولوية 0.8، مع حماية ضد توقف الخادم عند تعذر قاعدة البيانات (`fallback to static`).
- **قواعد محركات البحث (`src/app/robots.ts`)**:
  - السماح لكافة محركات البحث بالزحف إلى صفحات المتجر العامة والمنتجات.
  - حجب صارم لمسارات الإدارة (`/admin`), واجهات البرمجة (`/api/`), حساب العميل (`/account`), والدفع والسلة والمصادقة.
  - حظر زحف روابط الفلاتر والاستعلامات المكررة (`/*?*q=`, `/*?*sort=`, `/*?*minPrice=`, `/*?*maxPrice=`, `/*?*inStock=`) لمنع عقوبات المحتوى المكرر (Duplicate Content) في محرك بحث Google.
  - الإشارة الصريحة للرابط المطلق لخريطة الموقع `sitemap.xml`.

### هـ. فهارس قاعدة البيانات المركبة وتحسين الأداء (Composite Indexes):
تمت إضافة وتطبيق هجرة رسمية عبر Prisma لقاعدة بيانات PostgreSQL تضمنت 6 فهارس مركبة عالية الأداء:
1. `Product: @@index([status, categoryId])`: تسريع فلترة المنتجات النشطة ضمن فئة معينة في صفحات الكتالوج.
2. `Product: @@index([status, createdAt])`: تسريع استعلامات ترتيب المنتجات الأحدث مبيعاً وعرضها في الصفحة الرئيسية.
3. `Order: @@index([userId, createdAt])`: استبدال الفهرس المفرد القديم بفهرس مركب يرتب طلبات المستخدم زمنياً دون استهلاك موارد الذاكرة.
4. `Order: @@index([paymentStatus, createdAt])`: تسريع استعلامات تجميع الإيرادات والمبيعات في لوحة التقارير الإدارية.
5. `Order: @@index([status, paymentStatus, createdAt])`: تسريع مهمة Vercel Cron التي تبحث كل 15 دقيقة عن الطلبات المنتهية (`PENDING` و `UNPAID`).
6. `Review: @@index([productId, status])`: تسريع حساب متوسط التقييمات وتوزيع النجوم وجلب المراجعات المعتمدة (`APPROVED`) لصفحة تفاصيل المنتج.

### و. حزمة اختبارات E2E عبر Playwright (`tests/` و `e2e/`):
تم إعداد بيئة Playwright عبر ملف `playwright.config.ts` (يشير حالياً إلى `testDir: './tests'`) مع تغطية شاملة موزعة على مجلدين:
1. **اختبارات `tests/` (المفعّلة افتراضياً عبر `npm run test:e2e`)**:
   - `auth-and-access.spec.ts`: فحص صفحة الدخول وحماية `/admin` واختبار تسجيل دخول العميل والمدير عند ضبط حسابات اختبار محلية.
   - `payment-safety.spec.ts`: التحقق من عدم استخدام بيئة الإنتاج أثناء الاختبار وفحص تحميل صفحة `/checkout` بأمان دون إرسال دفع.
   - `storefront.spec.ts` و `store.spec.ts`: التحقق من خلو الصفحة الرئيسية من أخطاء JS، عدم وجود تمرير أفقي (Overflow)، سلامة الروابط الداخلية، وسلامة تحميل الصور.
2. **اختبارات `e2e/` (عقود الـ API والأمان والـ SEO ورحلة الشراء)**:
   - `guards-and-api.e2e.ts`: فحص صيغة الاستجابة الموحدة لـ `/api/products` و `/api/categories` و `/api/products/facets`، رفض JSON التالف، حراسة المسارات وإعادة التوجيه، وحماية الـ Cron والـ Webhooks.
   - `security-and-seo.e2e.ts`: فحص ترويسات الأمان، `robots.txt`، `sitemap.xml`، ومخططات JSON-LD (`Product` و `BreadcrumbList`)، واختبار Rate Limit عبر `E2E_RATE_LIMIT=1`.
   - `shopping-journey.e2e.ts`: رحلة الزائر كاملة (`/products` ← صفحة المنتج ← السلة في `localStorage` بمفتاح `alzain-cart-storage:guest` ← `/cart` ← `/checkout` بدون إجبار على تسجيل الدخول).

### ز. خطوط أنابيب GitHub Actions (`.github/workflows/`):
1. **التكامل المستمر (`ci.yml`)**: يعمل على `ubuntu-latest` مع Node 22 عند كل `pull_request` و `push` على `main` و `develop`:
   - `npm ci` ← `npm run prisma:generate` ← `npm run lint` ← `npx vitest run` ← `npm run build` ← `npm audit --omit=dev --audit-level=high` (تحذيري `continue-on-error: true`).
2. **اختبارات Playwright (`playwright.yml`)**: تشغيل اختبارات Playwright في CI ورفع تقرير `playwright-report/`.
3. **مهمة Cron (`expire-orders.yml`)**: تشغيل دوري كل 15 دقيقة (`*/15 * * * *`) ويدوي (`workflow_dispatch`) لاستدعاء `/api/cron/expire-orders` باستخدام `CRON_SECRET`.

---

## 🔐 12. معايير الأمان وسياسات الحماية (Security Standards & Defense in Depth)

1. **حماية مسارات الإدارة (Defense in Depth)**:
   - **الطبقة الأولى**: `src/middleware.ts` يفحص التوكن والدور ويمنع أي مستخدم ليس `ADMIN` أو `SUPER_ADMIN` مع إرجاع 403 لمسارات API.
   - **الطبقة الثانية**: استدعاء دالة `requireAdmin()` في بداية كل مسار تحكم إداري تحت `/api/admin/*`.
2. **حماية مسارات وبوابة العميل (Customer Access Control & Privacy)**:
   - استدعاء `requireUser()` في مسارات طلبات العميل ومراجعاته وقائمة رغباته وعناوينه (`/api/orders/*`, `/api/reviews`, `/api/wishlist`, `/api/addresses`).
   - إرجاع خطأ 404 بدلاً من 403 عند محاولة الوصول لطلب لا يملكه المستخدم لمنع هجمات الاستكشاف والتعداد (ID Enumeration).
3. **أمان المهام المجدولة (Cron Secret Security)**:
   - حماية مسار `/api/cron/expire-orders` بالتحقق من ترويسة التفويض ومقارنة `CRON_SECRET` باستخدام المقارنة الثابتة التوقيت `crypto.timingSafeEqual` لمنع هجمات التوقيت.
4. **أمان الـ Webhooks والتواقيع الرقمية**:
   - التحقق من ترويسة `stripe-signature` لـ Stripe.
   - التحقق من توقيع HMAC-SHA256 على الـ `hashstring` لبوابة Tap.
   - التحقق الثابت التوقيت (Constant-time) عبر `crypto.timingSafeEqual` لـ Tap و Moyasar لمنع هجمات الـ Timing Attacks.
5. **تشفير كلمات المرور (`src/lib/password.ts`)**:
   - استخدام خوارزمية **Argon2id** بذاكرة ~19MB وتكرار زمني آمن، وهي المعيار الأكثر مناعة ضد هجمات الـ GPU مقارنة بـ bcrypt.
6. **تقييد معدل الطلبات متعدد الطبقات (Multi-tier Rate Limiting via Upstash Redis)**:
   - مسارات المصادقة والتسجيل: 10 طلبات في الدقيقة و 40 في الساعة لكل IP.
   - عمليات الكتابة الحساسة: 30 طلباً في الدقيقة.
   - مسارات الـ API العامة: 120 طلباً في الدقيقة.
   - مسارات الإدارة: 300 طلب في الدقيقة.
   - جلسات إتمام الشراء `/api/checkout/session`: 5 طلبات في الدقيقة.
7. **ترويسات الأمان الصارمة وسياسة المحتوى (CSP & Enterprise Headers)**:
   - فرض CSP، HSTS، X-Frame-Options DENY، X-Content-Type-Options nosniff، Permissions-Policy، وحجب ترويسات كشف الإصدار.
8. **حماية ملكية الموارد (Resource Ownership)**:
   - العناوين والطلبات والمراجعات وقائمة الرغبات لا يمكن تعديلها أو حذفها إلا من قبل المستخدم المالك لها.
9. **تدقيق الكود المعماري الآلي المستمر (`api-audit.test.ts`)**:
   - ضمان عدم وجود أي تسريب لقاعدة البيانات خارج الـ Repository، وخلو المشروع من أي استعلامات SQL غير آمنة أو استخدام غير منضبط لـ `dangerouslySetInnerHTML`.

---

## ⚙️ 13. متغيرات البيئة المطلوبة (Environment Variables)

ملف `.env` المعتمد:

```env
# قاعدة البيانات (PostgreSQL - Neon / Supabase)
DATABASE_URL="postgresql://username:password@ep-xyz.neon.tech/alzaintea?sslmode=require"

# رابط الموقع الأساسي للـ SEO والروابط المطلقة
NEXT_PUBLIC_SITE_URL="https://alzaintea.com"

# مصادقة NextAuth وتتبع الطلبات
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="your-super-secret-key-min-32-chars"
# اختياري: سر مستقل لتوقيع رموز تتبع الطلبات للزوار (يستخدم NEXTAUTH_SECRET إذا تُرك فارغاً)
ORDER_TRACKING_SECRET="your-order-tracking-secret"

# تقييد المعدل عبر Upstash Redis
UPSTASH_REDIS_REST_URL="https://your-upstash-redis-url.upstash.io"
UPSTASH_REDIS_REST_TOKEN="your-upstash-token"

# تفعيل فرض سياسة أمان المحتوى الصارمة (افتراضياً Report-Only إذا لم تُضبط)
CSP_ENFORCE="false"

# إعدادات Stripe (الدفع الدولي بالدولار)
STRIPE_SECRET_KEY="sk_test_..."
STRIPE_WEBHOOK_SECRET="whsec_..."
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY="pk_test_..."

# إعدادات بوابة الدفع الخليجية (Feature Flag: "tap" أو "moyasar")
PAYMENT_PROVIDER="tap"
LOCAL_GATEWAY_API_KEY="sk_test_..."
LOCAL_GATEWAY_WEBHOOK_SECRET="whsec_..."
# وضع فحص تطابق المبلغ في الـ Webhook: "warn" (افتراضي) أو "enforce"
WEBHOOK_AMOUNT_CHECK="warn"

# سر المهام المجدولة (GitHub Actions / Cron)
CRON_SECRET="your-secure-cron-secret"

# البريد الإلكتروني والمعاملات (Resend - مفعّل ومكتمل)
RESEND_API_KEY="re_..."
EMAIL_FROM="Alzain Tea <onboarding@resend.dev>"

# متغيرات اختيارية للاختبارات وسكربت الدخان (انظر .env.test.example)
PLAYWRIGHT_BASE_URL="http://127.0.0.1:3000"
SMOKE_BASE_URL="https://staging.alzaintea.com"
E2E_RATE_LIMIT="0"
E2E_PROD="0"
```

---

## ⚡ 14. أوامر التشغيل وإدارة المشروع (CLI Commands)

```bash
# تثبيت الحزم
npm install

# تشغيل خادم التطوير
npm run dev

# بناء المشروع وفحص الأخطاء البرمجية
npm run build
npm run lint

# تشغيل اختبارات الوحدة والتدقيق الأمني (Vitest — 9 ملفات / 93 اختباراً)
npm run test
npm run test:audit                                             # التدقيق الأمني المعماري الآلي فقط
npx vitest run src/modules/payments/__tests__/payment-cycle.test.ts
npx vitest run src/modules/payments/__tests__/webhook.service.test.ts
npx vitest run src/__tests__/webhook-routes.test.ts
npx vitest run src/modules/orders/__tests__/order-status.test.ts
npx vitest run src/modules/orders/__tests__/order.validators.test.ts
npx vitest run src/modules/notifications/__tests__/notification.service.test.ts
npx vitest run src/modules/health/__tests__/health.service.test.ts
npx vitest run src/lib/__tests__/orders-csv.test.ts

# تشغيل اختبارات E2E الشاملة (Playwright)
npm run test:e2e                                               # تشغيل اختبارات tests/ عبر Playwright
npm run test:e2e:ui                                            # تشغيل اختبارات Playwright بالواجهة التفاعلية
npm run e2e:install                                            # تثبيت متصفح Chromium المخصص للاختبارات

# فحص الثغرات الأمنية في الحزم والاعتماديات
npm run audit:deps

# سكربتات العمليات وما قبل الإطلاق
npm run preflight -- --env=staging --file=.env.staging         # فحص متغيرات البيئة قبل النشر
npm run smoke -- --url=https://staging.example.com --staging   # اختبار دخان HTTP ضد البيئة المنشورة
npx tsx --env-file=.env.production scripts/create-admin.ts --email=owner@example.com --name="Owner"

# أوامر Prisma ORM (مع Prisma 7 Driver Adapter و prisma.config.ts)
npm run prisma:generate   # توليد Prisma Client
npm run prisma:push       # مزامنة سريعة لبيئة التطوير
npm run prisma:migrate    # إنشاء وتطبيق Migrations رسمية
npm run prisma:seed       # تشغيل بذر البيانات التجريبية (tsx prisma/seed.ts)
npm run prisma:studio     # استعراض قاعدة البيانات في واجهة رسومية
```

---

## 📅 15. حالة التقدم وخارطة الطريق التنفيذية (9-Week Roadmap)

### ✅ المراحل المنجزة بالكامل (Completed):
- [x] **الأسبوع 1: إعداد المخطط الشامل + المصادقة والأدوار**
  - [x] بناء مخطط Prisma الشامل (11 جدولاً، 6 Enums، ودعم المتغيرات والشجرة الهرمية للفئات).
  - [x] تطبيق الهجرات الأولية وتشغيل `prisma/seed.ts` بالبيانات التجريبية.
  - [x] إعداد NextAuth مع تشفير Argon2id المتقدم.
  - [x] إنشاء واجهة التسجيل `POST /api/auth/register` مع فحص البريد الفريد.
  - [x] تفعيل حماية الأدوار عبر `middleware.ts` و `requireAdmin()`.
- [x] **الأسبوع 2: خدمات المنتجات والفئات + لوحة تحكم الإدارة (Admin CRUD)**
  - [x] تطبيق معمارية الطبقات لموديول المنتجات والفئات (Service + Repository + Zod Validators).
  - [x] بناء واجهات الـ Admin CRUD للمنتجات والفئات (`/api/admin/products`, `/api/admin/categories`).
  - [x] بناء شاشات لوحة الإدارة (`ProductsTable`, `ProductForm`, `CategoriesTable`, `CategoryForm`).
  - [x] بناء واجهات القراءة العامة للمتجر والـ API endpoints.
- [x] **الأسبوع 3: نظام السلة المتقدم + البحث والفلترة والترقيم**
  - [x] بناء مخزن Zustand لسلة المشتريات بمفاتيح متعددة (`guest` و `userId`).
  - [x] بناء آلية دمج سلة الزائر التلقائية عند تسجيل الدخول (`cart-merge.ts` + `useCartAuthSync.ts`).
  - [x] بناء واجهة التحقق الخادمي من توفر مخزون السلة وتطابق الأسعار (`POST /api/cart/validate`).
  - [x] بناء نظام البحث النصي، الفلترة الديناميكية، الـ Facets، والترقيم المتجاوب في صفحة المنتجات.
- [x] **الأسبوع 4: مرحلة إتمام الشراء (Checkout) + العناوين والكوبونات وبدء Stripe**
  - [x] بناء موديول العناوين بالكامل (`addresses`: service, repository, validators, API CRUD).
  - [x] بناء خدمة حساب رسوم الشحن `GET /api/shipping/calculate`.
  - [x] بناء محرك فحص وتطبيق الكوبونات `POST /api/coupons/validate` مع شروط الاستخدام والحدود.
  - [x] بناء خدمة إنشاء جلسة الشراء `POST /api/checkout/session` مع إعادة احتساب الأسعار والضرائب.
  - [x] تطبيق حجز المخزون الذري داخل معاملة Prisma (`reservedStock`) لمنع Overselling.
  - [x] ربط بوابة Stripe Checkout (`payment.service.ts` و `stripe.provider.ts`).
  - [x] بناء معالج Webhook الموثوق (`/api/webhooks/stripe`) وتأكيد الدفع وخصم المخزون الفعلي.
  - [x] تطبيق Rate Limiting على جلسات الشراء عبر Upstash Redis.
- [x] **الأسبوع 5: إتمام بوابات الدفع الخليجية (Tap/Moyasar) + الـ Webhooks المزدوجة وتحرير المخزون**
  - [x] بناء مزود Tap Payments (`tap.provider.ts`) مع التحقق المشفر من التوقيع (HMAC-SHA256 hashstring) ودعم وسائل الدفع الخليجية و Apple Pay.
  - [x] بناء مزود Moyasar (`moyasar.provider.ts`) مع التحقق الآمن عبر `secret_token` بمقارنة ثابتة التوقيت (Constant-Time).
  - [x] إنشاء طبقة البوابة المحلية المشتركة (`local.provider.ts`) مع مفتاح تبديل بيئي (Feature Flag via `PAYMENT_PROVIDER`).
  - [x] تفعيل التوجيه التلقائي للبوابات حسب دولة العميل في `payment.service.ts` (دول الخليج الست $\to$ البوابة المحلية، وبقية العالم $\to$ Stripe).
  - [x] بناء معالج الـ Webhook الموحد للبوابة الخليجية (`/api/webhooks/local-gateway`) مع دعم كامل للـ Idempotency.
  - [x] تطبيق منطق تحرير المخزون المحجوز الذري (`releaseReservedStock`) في `checkout.repository.ts` عند فشل الدفع أو انتهاء الجلسة.
  - [x] دعم العملات الخليجية وتحويلات العملة والتعامل الخاص مع العملات ثلاثية الخانات العشرية (`KWD`, `BHD`, `OMR`) في `gcc-currency.ts`.
  - [x] كتابة حزمة اختبارات شاملة بالـ Mocking لدورة الدفع والـ Webhooks وIdempotency في `payment-cycle.test.ts`.
- [x] **الأسبوع 6: دورة حياة الطلبات (Orders Lifecycle) + إدارة الطلبات في لوحة المدير وإدارة المخزون**
  - [x] بناء آلة حالات الطلبات الصارمة ومصفوفة الانتقالات المقيدة في `order-status.ts`.
  - [x] تطبيق تأثيرات المخزون الذرية (`StockEffect`: `NONE`, `RELEASE_RESERVED`, `RESTOCK`) مع تفادي الـ Deadlocks.
  - [x] بناء التزامن التفاؤلي (Compare-and-Set) لمنع حالات التسابق (Race Conditions) وتكرار العمليات.
  - [x] تفعيل سجل التدقيق الزمني الشامل (`OrderStatusLog`) مع توثيق هوية الفاعل (`admin`, `customer`, `system`).
  - [x] تطبيق قفل الاسترداد المالي الذري (`claimRefund`) ومهايئ بوابات الدفع (`order-refund.adapter.ts`).
  - [x] إتاحة إلغاء الطلب للعميل في المراحل المبكرة (`PENDING`, `CONFIRMED`) عبر `POST /api/orders/[id]/cancel`.
  - [x] جدولة مهمة آلية عبر Vercel Cron (`/api/cron/expire-orders`) محروسة بـ `CRON_SECRET` لإنهاء الطلبات المنتهية وتحرير المخزون.
  - [x] بناء واجهات لوحة الإدارة للطلبات (`OrdersTable.tsx`, `OrderDetail.tsx`) مع التحديث اللحظي وخيار إعادة المخزون (`restock`).
  - [x] بناء بوابة طلبات العميل وتتبعها (`MyOrdersList.tsx`, `MyOrderDetail.tsx`, `OrderTimeline.tsx`, `OrderStatusBadge.tsx`).
  - [x] كتابة حزمة اختبارات وحدة كاملة لآلة الحالات وانتقالات المخزون والاسترداد في `order-status.test.ts`.
- [x] **الأسبوع 7: المراجعات + المفضلة + إشعارات البريد ولوحة التقارير + إصلاحات المشروع (Week 7 + Fixed All)**
  - [x] نظام تقييمات المنتجات الموثقة (`Review`) مع التحقق الإلزامي من الشراء والتسليم (`hasDeliveredPurchase`).
  - [x] إدارة واعتدال المراجعات الإدارية (`/admin/reviews` و `ReviewsTable.tsx`) وتوزيع النجوم وإخفاء الأسماء للخصوصية.
  - [x] نظام قائمة الرغبات (`Wishlist`) مع استرجاع سريع للمعرفات (`idsOnly`) وحساب المخزون الفعلي وزر المفضلة `WishlistButton.tsx`.
  - [x] خدمة إشعارات البريد وتأكيد الطلبات عبر Resend مع حجز ذري يمنع التكرار (`claimConfirmationEmail`) وقوالب HTML/Text غنية وتكامل غير معطل عبر `after()`.
  - [x] كتابة حزمة اختبارات وحدة لخدمة إشعارات البريد في `src/modules/notifications/__tests__/notification.service.test.ts`.
  - [x] لوحة تقارير وإحصائيات المبيعات الإدارية الشاملة (`/admin/page.tsx` و `DashboardStats.tsx`) مع تفصيل الإيرادات بالعملات ومبيعات الدول والمنتجات الأكثر مبيعاً والسلاسل اليومية وتنبيهات المخزون المنخفض.
  - [x] إصلاحات معمارية شاملة: ترقية مشغل Prisma إلى Driver Adapter (`@prisma/adapter-pg` / `PrismaPg`) مع `prisma.config.ts`.
  - [x] توافق كامل مع Next.js 15/16 لمسارات الـ API ذات البارامترات غير التزامنية (`await context.params`).
  - [x] توحيد معالجة الأخطاء عبر `handleApiError` و `fail(error)` لتنسيق أخطاء Zod و Prisma Client و ApiError بأمان.
- [x] **الأسبوع 8: الفحص الأمني الشامل + اختبارات E2E + تحسين SEO والأداء (منجز بالكامل)**
  - [x] تدقيق معماري أمني آلي للمشروع ومسارات الـ API بالكامل (`src/__tests__/security/api-audit.test.ts`).
  - [x] ترويسات أمان مؤسسية مشددة وسياسة أمان محتوى متطورة (`next.config.ts`: CSP Report-Only/Enforce, HSTS, X-Frame-Options DENY, Permissions-Policy).
  - [x] تحديد معدل متقدم متعدد الطبقات (Edge Middleware + Route Handlers) مع Sliding Window و Fail-Open لحماية استمرارية المتجر.
  - [x] محرك SEO متكامل (`src/modules/seo/`) مع كاش خفيف، وتوليد ديناميكي للـ Metadata والـ Canonical URLs باللغتين العربية والإنجليزية.
  - [x] خريطة موقع ديناميكية `sitemap.ts` مع إعادة التحقق كل ساعة، وملف `robots.ts` يحظر المسارات الحساسة وفلاتر التكرار.
  - [x] حقن بيانات مهيكلة غنية Schema.org (`Product` متضمنة الأسعار والمخزون الحي والتقييمات، و `BreadcrumbList`).
  - [x] 6 فهارس قاعدة بيانات علائقية مركبة في Prisma (`[status, categoryId]`, `[status, createdAt]`, `[userId, createdAt]`, `[paymentStatus, createdAt]`, `[status, paymentStatus, createdAt]`, `[productId, status]`).
  - [x] حزمة اختبارات E2E شاملة مع Playwright تغطي رحلة الشراء للزائر، حراس المسارات، ترويسات الأمان، ومحركات البحث.
  - [x] خط أنابيب التكامل المستمر (GitHub Actions CI Workflow) لفحص الجودة والاختبارات وبناء الإنتاج آلياً.

---

- [x] **الأسبوع 9: بيئة الاختبار (Staging) + اختبارات القبول (UAT) + الإصلاحات + الإطلاق الرسمي (منجز بالكامل)**
  - [x] توثيق أدلة التشغيل والاختبار والإطلاق (`docs/STAGING.md`, `docs/UAT-CHECKLIST.md`, `docs/LAUNCH-CHECKLIST.md`).
  - [x] بناء سكربتات الجاهزية والفحص (`scripts/preflight-check.ts`, `scripts/smoke-test.ts`, `scripts/create-admin.ts`) ونقطة فحص الصحة `GET /api/health`.
  - [x] استكمال مسار استعادة كلمة المرور (`forgot-password` / `reset-password` + `PasswordResetToken`)، وتتبع حالة الطلب الموقّع للزوار (`/api/checkout/status`)، وتصدير الطلبات CSV، والعمليات الجماعية للمراجعات.
  - [x] مراجعة سرعة التحميل، إصلاح عيوب UAT، والنشر النهائي للإنتاج (Vercel + Neon Production DB).

> 🎉 **تم إنجاز خارطة الطريق التسعة أسابيع بالكامل. المشروع منشور ومُطلق.**

---

> **ملاحظة للمطورين والوكلاء (AI Agents):** عند بدء أي أسبوع جديد أو إضافة ميزة، يرجى الحفاظ على معمارية Modular Monolith الصارمة (Route Handler -> Zod Validator -> Service -> Repository)، وعدم استدعاء Prisma أو كتابة منطق الأعمال داخل واجهات الـ HTTP مباشرة.

---

## 🗺️ 16. خريطة Backend لكل صفحة Frontend (Page-to-API Map)

> هذا القسم يوثق **كل نقطة API مرتبطة بكل صفحة** في الواجهة الأمامية، بما يشمل: الـ Endpoints، الأدوات (Hooks/Services)، إدارة الحالة (Zustand/React Query)، ومتطلبات المصادقة.

---

### 📄 الصفحة الرئيسية — `src/app/(shop)/page.tsx`

| الغرض | الـ Endpoint | الطريقة | Auth | Hook/Service |
|---|---|---|---|---|
| جلب المنتجات المميزة | `GET /api/products?status=ACTIVE&sort=newest&limit=8` | GET | عام | Server fetch (ISR `revalidate = 300`) |
| جلب الفئات الرئيسية | `GET /api/categories` | GET | عام | Server fetch (ISR `revalidate = 300`) |
| جلب أفضل المبيعات | `GET /api/products?status=ACTIVE&sort=bestselling&limit=8` | GET | عام | Server fetch (ISR `revalidate = 300`) |

- تُعرض كـ **Server Component** مع ISR (`revalidate = 300`) لأفضل أداء SEO.
- JSON-LD لـ `WebSite` (مع `SearchAction`) و `Organization` يُحقن هنا عبر `<JsonLd>`.

---

### ℹ️ صفحات المعلومات والتواصل — `(shop)/about`, `(shop)/faq`, `(shop)/contact`

- `src/app/(shop)/about/page.tsx`: صفحة عن المتجر (Server Component + `generateMetadata` ثنائية اللغة).
- `src/app/(shop)/faq/page.tsx`: صفحة الأسئلة الشائعة (`<details>` Accordion دون JavaScript أو API).
- `src/app/(shop)/contact/page.tsx`: صفحة التواصل مع `ContactForm.tsx` (واجهة فقط حالياً).

---

### 📦 صفحة كتالوج المنتجات — `src/app/(shop)/products/page.tsx`

| الغرض | الـ Endpoint | الطريقة | Auth | Hook/Service |
|---|---|---|---|---|
| قائمة المنتجات مع فلترة وترقيم | `GET /api/products?category=&brand=&minPrice=&maxPrice=&sort=&page=&limit=&q=&inStock=` | GET | عام | `useProducts` |
| حدود الفلاتر الديناميكية | `GET /api/products/facets` | GET | عام | `productService.getProductFacets()` |

**Query Params المدعومة:** `category`, `brand`, `minPrice`, `maxPrice`, `sort` (newest/price_asc/price_desc/bestselling), `page`, `limit`, `q`, `inStock=true`.

- إدارة الفلاتر في URL عبر `useProductFiltersUrl` Hook.
- Facets تُحمَّل مرة واحدة وتُكيِّف خيارات الفلاتر ديناميكياً.

---

### 🛍️ صفحة تفاصيل المنتج — `src/app/(shop)/products/[slug]/page.tsx`

| الغرض | الـ Endpoint | الطريقة | Auth | Hook/Service |
|---|---|---|---|---|
| تفاصيل المنتج | `GET /api/products/[slug]` | GET | عام | `productService.getProductBySlug(slug)` |
| مراجعات المنتج | `GET /api/products/[slug]/reviews?page=&limit=` | GET | عام | `useReviews` |
| حالة المفضلة (للأيقونة) | `GET /api/wishlist?idsOnly=true` | GET | مسجل | `useWishlist` |
| إضافة للسلة | **Zustand محلي — لا API** | — | — | `useCart().addItem()` |
| إضافة/حذف من المفضلة | `POST /api/wishlist` أو `DELETE /api/wishlist?productId=` | POST/DELETE | مسجل | `useWishlist` |
| إضافة مراجعة جديدة | `POST /api/reviews` | POST | مسجل | `reviewService.createReview()` |

**Layout** `products/[slug]/layout.tsx`:
- `generateMetadata()` → `seoService.getProductMetadata(slug)` لتوليد Title, Description, OG, Canonical.
- يحقن `<JsonLd>` لمخططي `Product` و `BreadcrumbList`.

Body مراجعة: `{ "productId": "...", "rating": 5, "comment": "ممتاز!" }`

---

### 🗂️ صفحة الفئة — `src/app/(shop)/category/[slug]/page.tsx`

| الغرض | الـ Endpoint | الطريقة | Auth |
|---|---|---|---|
| منتجات الفئة | `GET /api/products?category=<slug>&page=&sort=` | GET | عام |
| معلومات الفئة | `GET /api/categories/[slug]` | GET | عام |

**Layout** `category/[slug]/layout.tsx`:
- `generateMetadata()` → `seoService.getCategoryMetadata(slug)`.
- يحقن `<JsonLd>` لـ `BreadcrumbList`.

---

### 🛒 صفحة السلة — `src/app/(shop)/cart/page.tsx`

| الغرض | الـ Endpoint | الطريقة | Auth |
|---|---|---|---|
| قراءة السلة | **Zustand محلي** | — | — |
| التحقق من المخزون والأسعار | `POST /api/cart/validate` | POST | عام |
| حساب الشحن المبدئي | `GET /api/shipping/calculate?country=<code>` | GET | عام |

Body التحقق: `{ "items": [{ "productId": "...", "variantId": "...", "quantity": 2 }] }`

---

### 💳 صفحة إتمام الشراء — `src/app/(shop)/checkout/page.tsx`

صفحة متعددة الخطوات: **العنوان → الشحن → الكوبون → الدفع → المراجعة**.

| الغرض | الـ Endpoint | الطريقة | Auth |
|---|---|---|---|
| جلب عناوين المستخدم | `GET /api/addresses` | GET | مسجل |
| إضافة عنوان جديد | `POST /api/addresses` | POST | مسجل |
| حساب رسوم الشحن | `GET /api/shipping/calculate?country=<code>` | GET | عام |
| فحص كوبون الخصم | `POST /api/coupons/validate` | POST | عام/مسجل |
| إنشاء جلسة الدفع | `POST /api/checkout/session` | POST | عام (زائر مسموح) |

Body جلسة الدفع (`createCheckoutSessionSchema`):
```json
{
  "items": [{ "productId": "...", "variantId": "...", "quantity": 1 }],
  "country": "SA",
  "addressId": "...",
  "couponCode": "SAVE10",
  "vatNumber": "..."
}
```
(للزائر: استبدل `addressId` بـ `guestEmail` و `guestAddress: { fullName, phone, city, street, postalCode? }`. البوابة تُحدَّد تلقائياً على الخادم حسب الدولة و`PAYMENT_PROVIDER`، وتُرجع الاستجابة `{ orderId, checkoutUrl, trackingToken }`).

Body فحص الكوبون: `{ "code": "SAVE10", "subtotal": 150.00, "userId": "..." }`

**أخطاء محتملة:** `400 VALIDATION_ERROR`, `409 CART_INVALID`, `422 COUPON_*`, `429 RATE_LIMITED`.

---

### ✅ صفحة نجاح الدفع — `src/app/(shop)/checkout/success/page.tsx`

| الغرض | الـ Endpoint | الطريقة | Auth |
|---|---|---|---|
| تتبع حالة الطلب بالرمز الموقّع (للزوار) | `GET /api/checkout/status?orderId=<id>&token=<trackingToken>` | GET | رمز HMAC موقّع (`Cache-Control: no-store`) |
| تفاصيل الطلب (للمسجلين) | `GET /api/orders/[id]` | GET | صاحب الطلب |

- مكون `CheckoutResult.tsx` يجري Polling كل 3 ثوانٍ (حتى 10 محاولات) لأن الـ Webhook هو مصدر الحقيقة الوحيد.
- تُفرّغ السلة عبر `useCart().clearCart()` فقط عند تأكد الدفع أو وجود `session_id` من Stripe (وليس بمجرد الوصول لبوابة الخليج).
- **لا تعتمد على هذه الصفحة لتحديث حالة الطلب** — التحديث يتم حصراً عبر Webhook.

---

### ❌ صفحة إلغاء الدفع — `src/app/(shop)/checkout/cancel/page.tsx`

- صفحة ثابتة، لا تستدعي أي API.
- المخزون يُحرَّر تلقائياً عبر Webhook أو Cron Job.

---

### 👤 صفحة الملف الشخصي — `src/app/(shop)/account/page.tsx`

| الغرض | الـ Endpoint | الطريقة | Auth |
|---|---|---|---|
| بيانات المستخدم | `useSession()` (NextAuth) | — | مسجل |
| جلب العناوين | `GET /api/addresses` | GET | مسجل |
| إضافة عنوان | `POST /api/addresses` | POST | مسجل |
| تعديل عنوان | `PATCH /api/addresses/[id]` | PATCH | مسجل (المالك) |
| حذف عنوان | `DELETE /api/addresses/[id]` | DELETE | مسجل (المالك) |

Body عنوان: `{ "fullName": "...", "phone": "...", "country": "SA", "city": "...", "street": "...", "postalCode": "...", "isDefault": true }`

---

### 📋 صفحة طلبات العميل — `src/app/(shop)/account/orders/page.tsx`

| الغرض | الـ Endpoint | الطريقة | Auth |
|---|---|---|---|
| قائمة طلبات العميل | `GET /api/orders?page=&limit=` | GET | مسجل |

---

### 🔍 تفاصيل الطلب — `src/app/(shop)/account/orders/[id]/page.tsx`

| الغرض | الـ Endpoint | الطريقة | Auth |
|---|---|---|---|
| تفاصيل الطلب | `GET /api/orders/[id]` | GET | صاحب الطلب |
| إلغاء الطلب | `POST /api/orders/[id]/cancel` | POST | صاحب الطلب |

شروط الإلغاء: حالة `PENDING` أو `CONFIRMED` فقط.

---

### ❤️ صفحة المفضلة — `src/app/(shop)/account/wishlist/page.tsx`

| الغرض | الـ Endpoint | الطريقة | Auth |
|---|---|---|---|
| جلب المفضلة الكاملة | `GET /api/wishlist` | GET | مسجل |
| حذف من المفضلة | `DELETE /api/wishlist?productId=<id>` | DELETE | مسجل |
| حالة المفضلة (أيقونات) | `GET /api/wishlist?idsOnly=true` | GET | مسجل |

---

### 🔑 تسجيل الدخول — `src/app/(auth)/login/page.tsx`

- `signIn('credentials', { email, password, redirect: false })` من NextAuth.
- عند النجاح: دمج سلة الزائر عبر `cart-merge.ts`.

---

### 📝 التسجيل — `src/app/(auth)/register/page.tsx`

- `POST /api/auth/register`
- Body: `{ "name": "...", "email": "...", "password": "..." }`
- نجاح: `201 Created`. خطأ: `409 EMAIL_TAKEN`.

---

### 🔐 نسيان وتعيين كلمة المرور — `src/app/(auth)/forgot-password/page.tsx` و `reset-password/page.tsx`

| الغرض | الـ Endpoint | الطريقة |
|---|---|---|
| إرسال رابط الاستعادة (استجابة موحدة + `after()`) | `POST /api/auth/forgot-password` | POST |
| تعيين كلمة مرور جديدة وإرسال إشعار أمني | `POST /api/auth/reset-password` | POST |

Body الاستعادة: `{ "email": "..." }` — Body التعيين: `{ "token": "...", "password": "..." }`.

---

### 🏛️ لوحة تحكم الإدارة — `src/app/admin/page.tsx`

| الغرض | الـ Endpoint | الطريقة | Auth |
|---|---|---|---|
| KPIs والإيرادات والمبيعات | `GET /api/admin/reports/overview?from=&to=` | GET | ADMIN |
| تنبيهات المخزون المنخفض | `GET /api/admin/reports/low-stock?threshold=5` | GET | ADMIN |

---

### 📦 إدارة المنتجات — `src/app/admin/products/`

| الغرض | الـ Endpoint | الطريقة | Auth |
|---|---|---|---|
| قائمة المنتجات (admin) | `GET /api/admin/products?page=&q=&status=` | GET | ADMIN |
| جلب منتج للتعديل | `GET /api/admin/products/[id]` | GET | ADMIN |
| إنشاء منتج | `POST /api/admin/products` | POST | ADMIN |
| تعديل منتج | `PATCH /api/admin/products/[id]` | PATCH | ADMIN |
| حذف منتج | `DELETE /api/admin/products/[id]` | DELETE | ADMIN |
| الفئات المسطحة (للـ Select) | `GET /api/admin/categories/options` | GET | ADMIN |

Body منتج: `{ "nameAr": "...", "nameEn": "...", "slug": "...", "price": 29.99, "stock": 100, "sku": "...", "categoryId": "...", "status": "ACTIVE", "images": ["..."] }`

---

### 🗂️ إدارة الفئات — `src/app/admin/categories/page.tsx`

| الغرض | الـ Endpoint | الطريقة |
|---|---|---|
| جميع الفئات | `GET /api/admin/categories` | GET |
| إنشاء فئة | `POST /api/admin/categories` | POST |
| تعديل فئة | `PATCH /api/admin/categories/[id]` | PATCH |
| حذف فئة | `DELETE /api/admin/categories/[id]` | DELETE |

---

### 📋 إدارة الطلبات — `src/app/admin/orders/`

| الغرض | الـ Endpoint | الطريقة |
|---|---|---|
| جميع الطلبات (مع الفلاتر والتصدير CSV) | `GET /api/admin/orders?page=&status=&paymentStatus=&country=&q=&from=&to=` | GET |
| تفاصيل طلب | `GET /api/admin/orders/[id]` | GET |
| تحديث الحالة | `PATCH /api/admin/orders/[id]` | PATCH |

Body تحديث: `{ "status": "SHIPPED", "note": "...", "restock": false }`

**انتقالات الحالة (State Machine):**

| من | إلى المسموح به |
|---|---|
| `PENDING` | `CONFIRMED`, `CANCELLED`, `FAILED` |
| `CONFIRMED` | `PROCESSING`, `CANCELLED` |
| `PROCESSING` | `SHIPPED`, `CANCELLED` |
| `SHIPPED` | `DELIVERED`, `RETURNED` |
| `DELIVERED` | `RETURNED`, `REFUNDED` |
| `RETURNED` | `REFUNDED` |
| `CANCELLED` / `REFUNDED` / `FAILED` | — (نهائية) |

---

### ⭐ إدارة المراجعات — `src/app/admin/reviews/page.tsx`

| الغرض | الـ Endpoint | الطريقة |
|---|---|---|
| جلب المراجعات | `GET /api/admin/reviews?status=PENDING&rating=&verified=&q=&sort=&page=` | GET |
| إحصائيات المراجعات | `GET /api/admin/reviews/stats` | GET |
| اعتماد/رفض/حذف جماعي | `POST /api/admin/reviews/bulk` | POST |
| اعتماد/رفض | `PATCH /api/admin/reviews/[id]` | PATCH |
| حذف | `DELETE /api/admin/reviews/[id]` | DELETE |

Body التعديل الفردي: `{ "status": "APPROVED" }` أو `{ "status": "REJECTED" }` — Body الجماعي: `{ "ids": ["..."], "action": "APPROVE" | "REJECT" | "DELETE" }`.

---

### 🩺 فحص صحة النظام — `GET /api/health`

- **Auth:** عام (`dynamic = "force-dynamic"`, `Cache-Control: no-store`).
- **الاستجابة:** `200 OK` (`{ status: "ok", checks: { database: "up" }, latencyMs, timestamp }`) أو `503 Service Unavailable` (`status: "degraded"`).

---

### 🔗 Webhooks — `src/app/api/webhooks/`

| الـ Endpoint | المزود | يتحقق من | يُحدِّث |
|---|---|---|---|
| `POST /api/webhooks/stripe` | Stripe | `stripe-signature` header | Order.paymentStatus + stock + بريد التأكيد |
| `POST /api/webhooks/local-gateway` | Tap / Moyasar | HMAC-SHA256 / `secret_token` | Order.paymentStatus + stock + بريد التأكيد |

**تدفق Webhook الموحد (`webhook.service.ts`):**
1. استقبال الحدث → التحقق من التوقيع (Timing-Safe Equal).
2. فحص تطابق العملة والمبلغ (`checkPaidAmount`) ورصد الشذوذات (`[WEBHOOK_ANOMALY]`).
3. فحص Idempotency → إرجاع 200 مباشرة إن محدَّث مسبقاً (مع ضمان محاولة إرسال البريد إن لم يُرسل).
4. Prisma Transaction: تحديث الحالة + خصم/تحرير المخزون + تسجيل Log.
5. إرجاع `200 OK` → إرسال بريد التأكيد عبر `after()` في كلا المسارين.

---

### ⏰ Cron Job — `src/app/api/cron/expire-orders/route.ts`

- **الجدول:** كل 15 دقيقة عبر `.github/workflows/expire-orders.yml` (أو Vercel Cron على خطة Pro).
- **Auth:** `CRON_SECRET` عبر Authorization header (Timing-Safe Equal).
- **المنطق:** بحث عن طلبات `PENDING + UNPAID` تجاوزت 60 دقيقة → تحرير `reservedStock` → تحديث الحالة إلى `FAILED` → تسجيل في `OrderStatusLog`.

---

### 📡 تنسيق الاستجابات الموحد

**نجاح:** `{ "success": true, "data": {}, "meta": { "page": 1, "totalPages": 5, "total": 100 } }`

**فشل:** `{ "success": false, "error": { "code": "OUT_OF_STOCK", "message": "...", "statusCode": 400 } }`

**أكواد الخطأ الشائعة:**

| Code | HTTP | المعنى |
|---|---|---|
| `VALIDATION_ERROR` | 400 | خطأ في التحقق (Zod) |
| `OUT_OF_STOCK` | 400 | نقص في المخزون |
| `UNAUTHORIZED` | 401 | غير مصادَق |
| `FORBIDDEN` | 403 | غير مصرَّح |
| `NOT_FOUND` | 404 | المورد غير موجود |
| `EMAIL_TAKEN` | 409 | البريد مستخدم مسبقاً |
| `CART_INVALID` / `ORDER_STATE_CONFLICT` | 409 | تعارض في السلة أو حالة الطلب |
| `COUPON_INVALID` | 422 | كوبون غير صالح |
| `RATE_LIMITED` | 429 | تجاوز حد الطلبات |
| `PAYMENT_ERROR` | 400/502 | خطأ في بوابة الدفع |
| `INTERNAL_ERROR` | 500 | خطأ داخلي في الخادم |

---

> **ملاحظة للمطورين والوكلاء (AI Agents):** عند بدء أي صفحة في الفرونت، ارجع لهذا القسم أولاً لمعرفة الـ Endpoints المطلوبة، وتأكد من الحفاظ على معمارية Modular Monolith الصارمة (Route Handler -> Zod Validator -> Service -> Repository) في أي تعديل على الـ Backend.

