<p align="center">
  <img src="./assets/logo_nest.png" alt="Delivery Plus" width="420">
</p>

<h3 align="center">Talep üzerine teslimat için bulut-yerlisi, olay güdümlü bir mikroservis platformu</h3>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-red.svg" alt="Lisans: MIT"></a>
  <img src="https://img.shields.io/badge/node-22-red.svg" alt="Node 22">
  <img src="https://img.shields.io/badge/NestJS-10-red.svg?logo=nestjs&logoColor=white" alt="NestJS 10">
  <img src="https://img.shields.io/badge/TypeScript-5-red.svg?logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Docker-ready-red.svg?logo=docker&logoColor=white" alt="Docker Hazır">
  <img src="https://img.shields.io/badge/PostgreSQL-16-red.svg?logo=postgresql&logoColor=white" alt="PostgreSQL 16">
  <img src="https://img.shields.io/badge/Redis-cache-red.svg?logo=redis&logoColor=white" alt="Redis">
  <img src="https://img.shields.io/badge/Kafka-events-red.svg?logo=apachekafka&logoColor=white" alt="Kafka">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/PRs-welcome-red.svg" alt="PR'ler Beklenir">
  <img src="https://img.shields.io/badge/open%20source-yes-red.svg" alt="Açık Kaynak">
  <a href="https://github.com/Delivery-Plus0/delivery-plus/actions/workflows/ci.yml"><img src="https://github.com/Delivery-Plus0/delivery-plus/actions/workflows/ci.yml/badge.svg?branch=dev" alt="CI"></a>
  <img src="https://img.shields.io/badge/code%20style-eslint-red.svg" alt="Kod Stili: ESLint">
  <img src="https://img.shields.io/badge/tests-jest-red.svg?logo=jest&logoColor=white" alt="Testler: Jest (workspace testleri)">
</p>

<p align="center">
  <a href="#-delivery-plus-platformu">Platform</a> ·
  <a href="#-proje-durumu">Durum</a> ·
  <a href="#-mimari">Mimari</a> ·
  <a href="#-teknoloji-yığını">Teknoloji Yığını</a> ·
  <a href="#-servisler">Servisler</a> ·
  <a href="#-başlarken">Başlarken</a> ·
  <a href="#-test">Test</a> ·
  <a href="#-katkıda-bulunma">Katkıda Bulunma</a> ·
  <a href="#katkıcılar">Katkıcılar</a> ·
  <a href="#-lisans">Lisans</a>
</p>

---

## <img src="./assets/icons/overview.png" width="26" valign="middle"> Genel Bakış

**Delivery Plus**, REST ve **Kafka** olayları üzerinden haberleşen, bağımsız dağıtılabilir **mikroservisler** olarak kurulmuş bir yemek teslimat backend platformudur. Etki alanı sorumlulukları kimlik doğrulama, kullanıcılar, restoranlar, menüler, sepetler, siparişler, ödemeler, sürücüler, teslimatlar, takip ve bildirimler arasında ayrılmıştır. PostgreSQL destekli servisler ilişkisel veriyi sahiplenir; sepet ve takip Redis kullanır; görseller S3 uyumlu nesne deposunda yaşar ve istemciler tarafından ön imzalı POST politikalarıyla doğrudan yüklenir; gateway hiçbir etkialanı verisi sahiplenmez.

Bugün uygulanmış, kısmen uygulanmış veya eksik olanların tek sayfalık durumu için [`.project-context/16-current-state.md`](./.project-context/16-current-state.md) dosyasına bakın.

Bu depo Delivery Plus platformunun **backend** parçasıdır — tasarım gereği burada frontend/UI yoktur. Müşteri, sürücü ve restoran uygulamaları eş depolarda yaşar (aşağıda) ve herhangi bir üçüncü taraf istemci gibi platformla yalnızca **API Gateway** üzerinden konuşur.

## <img src="./assets/icons/overview.png" width="26" valign="middle"> Delivery Plus platformu

Delivery Plus tek bir siparişin etrafında üç rolü birleştirir: bir **müşteri** bir **restorandan** sipariş verir, restoran hazırlar, platform bir **sürücü** görevlendirir ve herkes aynı sipariş ile teslimat durumunu gerçek zamanlı izler.

```text
Delivery Plus  (github.com/Delivery-Plus0)
│
├── delivery-plus                  Backend platform (bu depo)
│   └── tek API Gateway arkasında 12 NestJS servisi · Kafka olayları · PostgreSQL · Redis · S3
│
├── delivery-plus-customer-app     Müşteri uygulaması (Expo / React Native: Android, iOS, web)
│   └── gezinme · sepet · ödeme · sipariş durumu · canlı sürücü takibi · uyarılar
│
├── delivery-plus-driver-app       Sürücü uygulaması (Expo / React Native)
│   └── çevrimiçi/çevrimdışı · otomatik iş ataması · teslim alma → teslim etme · konum paylaşımı
│
└── delivery-plus-restaurant-app   Restoran uygulaması (Expo / React Native, web öncelikli)
    └── gelen siparişler · mutfak akışı (hazırlanıyor → teslim almaya hazır) · müsaitlik
```

| Depo | Sorumluluk | Görünürlük |
|---|---|---|
| [`delivery-plus`](https://github.com/Delivery-Plus0/delivery-plus) | İş kuralları, veri, olaylar, kimlik doğrulama ve genel API. Sipariş, ödeme, teslimat ve takip durumunun tek doğruluk kaynağı; proje genelindeki issue takipçisini ve yol haritası kilometre taşlarını da barındırır. | Herkese açık |
| [`delivery-plus-customer-app`](https://github.com/Delivery-Plus0/delivery-plus-customer-app) | Müşteri deneyimi. | Herkese açık |
| [`delivery-plus-driver-app`](https://github.com/Delivery-Plus0/delivery-plus-driver-app) | Sürücü deneyimi. | Herkese açık |
| [`delivery-plus-restaurant-app`](https://github.com/Delivery-Plus0/delivery-plus-restaurant-app) | Restoran deneyimi. | Herkese açık |
| `delivery-plus-admin-app` | Personel konsolu (operasyon, destek, kayıt, finans). Production 3'ten itibaren kurulur. | Özel |

Müşteri, sürücü ve restoran uygulamaları tek bir UI kit kullanır ve bu depodaki [`clients/kit-manifest.json`](./clients/kit-manifest.json) ile bayt bayt aynı tutulur. Kit diyalogları, sayfaları, bildirimleri, oturumları, e-posta kodu ekranını ve sağdan sola (RTL) Arapça/İngilizce'yi kapsar. Admin uygulaması Production 3'te bu kile katılır.

Etkileşim şekli: her uygulama API Gateway'e HTTPS üzerinden, rolü (`CUSTOMER`, `DRIVER`, `RESTAURANT_OWNER`) ne yapabileceğine karar veren bir JWT ile çağrı yapar; uygulamalar birbirine veya servislerin bireysel uçlarına asla konuşmaz. Durum değişiklikleri backend üzerinden akar (örnek: restoran bir siparişi hazır işaretler → `order.ready_for_pickup` → otomatik görevlendirme çevrimiçi bir sürücü atar → sürücü uygulaması işi görür → müşteri uygulaması sürücüyü ve canlı haritayı gösterir). Her uygulamanın E2E testleri bu deponun izole E2E yığınına karşı çalışır; müşteri uygulamasının iş akışı testi üç uygulamayı tek tarayıcıda birlikte kullanır.

## <img src="./assets/icons/overview.png" width="26" valign="middle"> Proje durumu

Dürüst durum, bu deponun [kilometre taşlarında](https://github.com/Delivery-Plus0/delivery-plus/milestones) ve [üretim yol haritasında](./docs/roadmap/production.md) izlenir. Alan bazlı ayrıntılar: [`.project-context/16-current-state.md`](./.project-context/16-current-state.md).

**Uygulanmış**
- **Hesaplar:**
  - müşteri, sürücü, restoran sahibi ve personel (admin) rolleri;
  - 15 dakikalık erişim belirteçleri ve dönen yenileme belirteçleri; eski bir yenileme belirtecinin yeniden kullanımı oturumu sonlandırır;
  - her yerden çıkış, hesap askıya alma ve personel yetkileri;
  - servisler birbirine ayrı bir `SYSTEM` kimliği olarak çağrı yapar;
  - 6 haneli kodla e-posta doğrulama (Amazon SES);
  - SMS koduyla telefon doğrulama ve SMS koduyla şifre değiştirme/sıfırlama;
  - vekil sunucular arkasında istemci başına hız sınırları (`TRUSTED_PROXY_HOPS`).
- **Katalog ve sipariş:**
  - restoranlar; kategoriler, görseller, müsaitlik ve arşivleme içeren menüler;
  - atomik bir Redis sepeti;
  - sunucu tarafında hesaplanan teslimat ücretiyle ödeme (EGP);
  - eşgüçlü (idempotent) sipariş oluşturma, iptal ve iade kuralları, restoran için gerekçeli reddetme.
- **Olaylar:** sipariş ve teslimat olayları işlemsel outbox'tan geçer; Kafka tüketicileri yinelenenleri ayıklar, yeniden dener ve başarısızlıkları dead-letter konularına park eder.
- **Ödemeler:** yalnızca **simüle**; henüz gerçek kart sağlayıcısı yok. Simülatör üretimde çalışmayı reddeder.
- **Teslimat:**
  - yalnızca doğrulanmış sürücülere otomatik görevlendirme;
  - teslimat yaşam döngüsü (atandı → teslim alındı → yolda → teslim edildi);
  - sürücü kazanç defteri ve cüzdan;
  - müşteriler sürücüleri puanlar.
- **Canlı takip:** sürücünün konumu etkin teslimata bağlıdır; sunucudan gönderilen olaylar (SSE) ve yoklama yedeği vardır; müşteri güvenli bir sürücü kartı gösterilir.
- **Bildirimler:** uygulama içi, mesaj anahtarıyla yerelleştirilmiş (Arapça ve İngilizce). Henüz push bildirimi yok.
- **Medya:** ön imzalı POST ile S3 uyumlu yüklemeler.

**Devam ediyor:** [üretim yol haritası](./docs/roadmap/production.md) — bir hotfix'ten ücretli pilota 10 kilometre taşı.
- **Production 0** (hotfix) tamamlandı.
- **Production 1** (hesaplar ve oturumlar) bu depoda tamamlandı. Uygulamaların şifre değiştirme/sıfırlama ekranları son açık parçadır.
- **Production 2** (kayıt ve hizmet alanı) adil, en uzun boştaki sürücüye görevlendirme (#210) ile başladı.

**Planlı / henüz kurulmadı** (yol haritasına bakın):
- Sürücü ve restoran kaydı, teslimat alanları (M2).
- Admin konsolu (M3–M4).
- Staging, sertleştirme ve NestJS yükseltmesi (M5).
- Gerçek ödemeler, mutabakat ve ödemeler (M6).
- Gerçek SMS, push bildirimleri, arka planda konum (M7).
- Tahmini varım süresi (sözleşme var, tahminci yok).

## <img src="./assets/icons/architecture.png" width="26" valign="middle"> Mimari

```mermaid
flowchart LR
    Client[İstemci Uygulamaları] --> GW[API Gateway]

    GW --> AUTH[Auth Service]
    GW --> USER[User Service]
    GW --> REST[Restaurant Service]
    GW --> MENU[Menu Service]
    GW --> CART[Cart Service]
    GW --> ORD[Order Service]
    GW --> PAY[Payment Service]
    GW --> DEL[Delivery Service]
    GW --> DRV[Driver Service]
    GW --> TRK[Tracking Service]
    GW --> NOTIF[Notification Service]

    AUTH --> USER
    USER --> ORD
    MENU --> REST
    CART --> MENU
    ORD --> CART
    ORD --> REST
    PAY --> ORD
    DEL --> ORD
    DEL --> DRV
    TRK --> DEL
    TRK --> DRV

    ORD -.->|order.events| KAFKA[(Kafka)]
    PAY -.->|payment.events| KAFKA
    DEL -.->|delivery.events| KAFKA

    KAFKA -.->|payment + delivery olayları| ORD
    KAFKA -.->|order, payment, delivery olayları| NOTIF

    CART -.->|sepetler| REDIS[(Redis)]
    TRK -.->|canlı konum| REDIS

    USER -.->|avatarlar| S3[(S3 uyumlu depo)]
    REST -.->|görseller| S3
    MENU -.->|görseller| S3

    AUTH --> PG[(PostgreSQL)]
    USER --> PG
    REST --> PG
    MENU --> PG
    ORD --> PG
    PAY --> PG
    DRV --> PG
    DEL --> PG
    NOTIF --> PG
```

Her servis kendi başına yeterlidir ve iç `shared` kütüphanesiyle ortak bir temeli paylaşır. Shared paketi enum'lar, geçiş yardımcıları, Kafka/Redis yardımcıları, S3 medya deposu, servis içi kimlik doğrulama, JWT ve rol korumaları, günlükleme ve genel NestJS yardımcılarını sağlar. Redis ayrıca önbellekleme, hız sınırları ve diyagramın okunabilirlik için atladığı servis-içi kimlik doğnecessiz (nonce) değerleri için kullanılır. Kafka tüketicileri olayları tüketici grubu başına Redis'te yinelenenlerden ayıklar, başarısız bir işleyiciyi üç kez dener, sonra mesajı `npm run kafka:dlq` ile listelenip yeniden oynatılabilen bir `<topic>.dlq` dead-letter konusuna park eder; olaylar `orderId` ile anahtarlanır. Sipariş ve teslimat olayları işlemsel bir outbox'tan geçer (durum değişikliğiyle aynı veritabanı işleminde yazılır, sonra Kafka'ya aktarılır); payment-service hâlâ doğrudan, ödeme durumu başına en fazla bir kez yayımlar.

## <img src="./assets/icons/tech_stack.png" width="26" valign="middle"> Teknoloji Yığını

| Katman | Teknoloji |
|---|---|
| Çalışma ortamı | Node.js 22 LTS |
| Dil | TypeScript 5 |
| Framework | NestJS 10 |
| Veritabanı | PostgreSQL 16 |
| Önbellek / Gerçek zamanlı durum | Redis 7 |
| Mesajlaşma / Olaylar | Apache Kafka |
| Medya deposu | S3 uyumlu nesne deposu (yerel geliştirme/testte SeaweedFS) |
| Konteynerleştirme | Docker & Docker Compose |
| Test | Jest (birim + e2e) |
| Paylaşılan iç parçalar | Özel `shared` paketi (olaylar, korumalar, filtreler, yardımcılar) |

## <img src="./assets/icons/services.png" width="26" valign="middle"> Servisler

| Servis | Sorumluluk |
|---|---|
| `api-gateway` | Tek giriş noktası ve yönlendirme; servis içi rotaları engeller, dışarıdan gelen sistem belirteçlerini reddeder; hız sınırları için istemci IP'sini iletir |
| `auth-service` | Kimlik bilgileri, erişim ve yenileme belirteçleri, oturumlar, hesap durumu, personel yetkileri, e-posta doğrulama, şifre değiştirme ve sıfırlama |
| `user-service` | Kullanıcı profilleri, avatarlar, Mısır telefon numaraları ve SMS kodları |
| `restaurant-service` | Restoran kayıtları, durumu ve görselleri |
| `menu-service` | Menü kategorileri ve ürünleri, müsaitlik, görseller, arşivleme |
| `cart-service` | Alışveriş sepeti (Redis destekli, karşılaştır-ve-kur yazmalar) |
| `order-service` | Sipariş yaşam döngüsü, teslimat ücreti, iptal kuralları, outbox olayları |
| `payment-service` | Ödemeler ve iadeler (simüle sağlayıcı) |
| `driver-service` | Sürücü profilleri, doğrulama kapısı, müsaitlik ve görevlendirme kuyruğu |
| `delivery-service` | Otomatik görevlendirme, teslimat yaşam döngüsü, sürücü kazanç defteri, puanlar |
| `tracking-service` | Canlı konum takibi (Redis destekli, sunucudan gönderilen olaylar) |
| `notification-service` | Her sipariş aşaması için uygulama içi bildirimler |
| `audit-service` | Her personel işleminin yalnızca-eklenebilir günlüğü (yalnızca personel rotaları) |

API Gateway dahil her servis, Compose sağlık kontrollerinin kullandığı bir `/health` ucu sunar. Bunlar yaşayış kontrolleridir; Kafka, Redis veya aşağı akış servislerine ulaşılabilirliği kanıtlamazlar. Servisler genelde `controllers → services → repositories/entities` desenini izler; servise göre farklılıklar vardır.

## <img src="./assets/icons/getting_started.png" width="26" valign="middle"> Başlarken

### Ön koşullar

- **Node.js 22** (22.15 veya daha yenisi). CI ve Docker imajları Node 22 kullanır.
- **Docker** ve Compose v2 (Windows/macOS'ta Docker Desktop). Docker'a en az **8 GB bellek** verin: yığın 12 servise ek olarak PostgreSQL, Redis, Kafka ve nesne deposunu çalıştırır.
- **Git.** Windows'ta satır sonlarını işlendiği gibi tutun (`git config core.autocrlf input` veya `false`): iş akışı dosyaları LF kalmalıdır.

### Backend'i yerelde çalıştırın

```bash
# 1. Klonlayın ve kurun
git clone https://github.com/Delivery-Plus0/delivery-plus.git
cd delivery-plus
npm ci

# 2. Geliştirme yığınını başlatın: altyapı + tüm servisler. --wait her sağlık kontrolü
#    geçtiğinde döner; ilk derleme birkaç dakika sürer.
docker compose -f docker-compose.base.yml -f docker-compose.dev.yml up -d --build --wait --wait-timeout 300

# 3. Ayakta olduğunu doğrulayın
curl http://localhost:3000/health

# 4. API Gateway üzerinden örnek veri oluşturun, sonra kritik yol kontrolünü çalıştırın
npm run seed
npm run e2e
```

Geliştirme yığını için `.env` dosyası gerekmez: `docker-compose.dev.yml` güvenli yerel varsayılanlar içerir. Yalnızca bunları geçersiz kılmak için [`.env.example`](./.env.example) dosyasını `.env` olarak kopyalayın. `.env` dosyasını asla işlemeyin.

**Ne nerede çalışıyor (geliştirme yığını)**

| Ne | Adres |
| --- | --- |
| API Gateway (istemciler için tek giriş noktası) | `http://localhost:3000` |
| Birleşik API dokümanları (Swagger UI) | `http://localhost:3000/docs` |
| Genel OpenAPI sözleşmesi (Apidog/Postman için) | [`docs/openapi/delivery-plus-public.json`](./docs/openapi/delivery-plus-public.json) |
| Nesne deposu (S3 API, SeaweedFS) | `http://localhost:9000` |
| Kafka (ana makine araçları için) / Kafka UI | `localhost:9092` / `http://localhost:8085` |

Servisler, PostgreSQL ve Redis ana makineye yayınlanmaz; her şey, gerçek istemciler gibi, gateway üzerinden gider.

**Oturum açabileceğiniz hesaplar**

| Hesap | Oluşturan | E-posta / şifre |
| --- | --- | --- |
| Müşteri, restoran sahibi, sürücü | `npm run seed` | `customer@example.com`, `owner@example.com`, `driver@example.com` / `password123` |
| Her durumda siparişi olan demo müşteri | `npm run seed:demo` | `demo.customer@example.com` / `password123`; Burger Palace dışındaki her demo restoranın kendi sahibi vardır: `<isim>.owner@example.com` (sahip başına bir restoran, #208) |
| Personel admin (tüm yetkiler) | yığın kendisi, açılışta | `qa.admin@delivery-plus.test` / `Qa-Only-Admin-Passw0rd!` |

Bunlar yalnızca yerel test hesaplarıdır. Geliştirme yığınında yeni sürücüler otomatik doğrulanır (`DRIVER_AUTO_VERIFY`) ve doğrulama e-postaları gönderilmek yerine Redis'te tutulur (`EMAIL_PROVIDER=test`). SMS kapalıdır; telefon kodları ve şifre sıfırlama burada `503` döner; denemek için aşağıdaki E2E yığınını kullanın.

**Durdurma veya sıfırlama**

```bash
docker compose -f docker-compose.base.yml -f docker-compose.dev.yml down       # durdur, veriyi tut
docker compose -f docker-compose.base.yml -f docker-compose.dev.yml down -v    # durdur ve veriyi sil
```

### E2E yığını (uygulamaların UI testlerinin kullandığı)

Belirleyici veriyle izole bir kopya, farklı portlarda (gateway `:3100`, depo `:9100`), böylece geliştirme yığınının yanında çalışabilir. Test SMS ve e-posta göndericilerini etkinleştirir; böylece her akış denenebilir.

```bash
npm run e2e:start       # derle, başlat ve veri yükle (e2e-seed-manifest.json yazar)
npm run e2e:env:reset   # sil ve yeniden başlat
npm run e2e:env:down    # durdur ve birimlerini sil
```

Ayrıntılar, test hesapları ve `JWT_EXPIRES_IN=60s` veya `EMAIL_VERIFICATION_REQUIRED=true` gibi anahtarlar: [`docs/e2e.md`](./docs/e2e.md).

### Bir uygulamayı backend'inize bağlayın

[`delivery-plus-customer-app`](https://github.com/Delivery-Plus0/delivery-plus-customer-app), [`delivery-plus-driver-app`](https://github.com/Delivery-Plus0/delivery-plus-driver-app) veya [`delivery-plus-restaurant-app`](https://github.com/Delivery-Plus0/delivery-plus-restaurant-app) deposunu klonlayın. Her birinde `EXPO_PUBLIC_API_BASE_URL=http://localhost:3000` içeren bir `.env.example` vardır. Android emülatöründen `http://10.0.2.2:3000` kullanın. Sonra `npm ci` ve `npx expo start` çalıştırıp yüklenmiş bir hesapla oturum açın. Her uygulamanın README'sine bakın.

### Sorun giderme

- **Bir servis sağlıksız kalıyor:** `docker compose -f docker-compose.base.yml -f docker-compose.dev.yml logs <service>` çalıştırın. Genelde sebepler: Docker'a az bellek verilmesi veya kullanımda olan bir port (3000, 9000, 9092, 8085).
- **Bellek yetersizliği veya ilk derlemede `npm ci` çöküyor:** imajları tek tek derleyin (her servis için `docker compose -f docker-compose.base.yml -f docker-compose.dev.yml build <service>`), sonra 2. adımı tekrar çalıştırın.
- **`npm run seed` ECONNREFUSED ile başarısız:** yığın henüz sağlıklı değil; 2. adımın `--wait` bitmesini bekleyin.
- **Üretim benzeri kök `docker-compose.yml`** gerçek sırlar ister (`JWT_SECRET`, `SYSTEM_JWT_SECRET`, …) ve bunlarsız açılmayı reddeder. Geliştirme için yukarıdaki base + dev katmanlarını kullanın.

### Diğer Compose düzenlerini doğrulama

```bash
# belirleyici test düzeni
docker compose -f docker-compose.base.yml -f docker-compose.test.yml config --quiet

# üretim benzeri doğrulama (sırları açıkça ister)
# Bu değerler yalnızca Compose yapılandırma doğrulaması içindir; asla dağıtım için kullanılmamalıdır.
export POSTGRES_USER="compose_validation_user"
export POSTGRES_PASSWORD="compose_validation_only_7f3c2b"
export POSTGRES_USER_URLENCODED="compose_validation_user"
export POSTGRES_PASSWORD_URLENCODED="compose_validation_only_7f3c2b"
export JWT_SECRET="compose_validation_only_jwt_9a41d8"
docker compose -f docker-compose.base.yml -f docker-compose.prod.yml config --quiet
```

```powershell
# PowerShell karşılığı
$env:POSTGRES_USER="compose_validation_user"
$env:POSTGRES_PASSWORD="compose_validation_only_7f3c2b"
$env:POSTGRES_USER_URLENCODED="compose_validation_user"
$env:POSTGRES_PASSWORD_URLENCODED="compose_validation_only_7f3c2b"
$env:JWT_SECRET="compose_validation_only_jwt_9a41d8"
docker compose -f docker-compose.base.yml -f docker-compose.prod.yml config --quiet
```

### API dokümanları

API Gateway her servisin Swagger dokümanlarını `http://localhost:3000/docs` adresinde birleştirir. Compose dışında çalıştırıldığında her servis kendiinkini kendi portunda `/docs` altında da sunar. Uygulamaların kullandığı genel sözleşme [`docs/openapi/delivery-plus-public.json`](./docs/openapi/delivery-plus-public.json) dosyasına üretilir (`npm run openapi:generate`, `npm run openapi:validate` ile denetlenir).

Compose desenleri, portlar ve ortam yapılandırması için [`docs/deployment.md`](./docs/deployment.md) dosyasına bakın. `npm run seed` örnek ortamı yalnızca API Gateway üzerinden kurar. Yeniden çalıştırılması güvenlidir: mevcut hesaplar ve katalog kayıtları yeniden kullanılır; her çalıştırma yeni bir sipariş/ödeme/teslimat senaryosu oluşturur. `npm run e2e`, veri yüklemesinin başarıyla bittiğini varsayar. Müşteri uygulamasını elle test etmek için `npm run seed:demo` daha zengin bir katalog (OPEN/BUSY/CLOSED durumlarında 6 restoran, tükenmiş ürünleriyle kategorize menüler, kapak ve avatar görselleri) ve bir demo müşteri (`demo.customer@example.com` / `password123`) ekler; profil, dolu sepet, bildirimler ve teslim edildi/iptal/başarısız ödeme/hazırlanıyor/yolda durumlarında siparişlerle. Bu da yeniden çalıştırılabilir ve `npm run seed` / `npm run e2e` ile karışmaz.

## <img src="./assets/icons/testing.png" width="26" valign="middle"> Test

```bash
# belirli bir servisin birim testleri
npm run test --workspace=services/order-service

# CI'ın kullandığı tam depo doğrulaması
npm run verify

# API düzeyinde yerel kurulum ve kritik yol doğrulaması
npm run seed
npm run e2e
```

`npm run verify` her workspace'in lint, birim testleri ve derlemesini çalıştırır. Her pull request öncesi çalıştırın.

**Her pull request'te CI:**

| İş akışı | Ne denetler |
| --- | --- |
| **CI** / **PR Kalite Kapısı** | Her workspace'in lint, derleme ve birim testleri; Compose doğrulaması |
| **Integration** | Tam yığını başlatır, veri yükler ve kritik yol akışını çalıştırır (`npm run e2e`) |
| **Migration Doğrulama** | Her servisin migrasyonlarını PostgreSQL'de, artı veritabanı entegrasyon testlerini çalıştırır |
| **Docker Derleme** | Her servis imajını derler ve Trivy ile tarar |
| **Güvenlik** | CodeQL, `npm audit` (kritikte engeller), Trivy dosya sistemi ve sır taraması |

Müşteri, sürücü ve restoran depoları kendi Maestro UI testlerini bu deponun E2E yığınına karşı, her pull request'te ve gecelik olarak çalıştırır.

## <img src="./assets/icons/docs.png" width="26" valign="middle"> Dokümantasyon

- [`docs/roadmap/production.md`](./docs/roadmap/production.md): üretim yol haritası, her issue için kurallar ve sahip kararları
- [`.project-context/`](./.project-context/00-INDEX.md): projenin bilgi tabanı. `00-INDEX.md` ile başlayın, sonra `16-current-state.md`.
- [`docs/architecture.md`](./docs/architecture.md): servis sınırları ve olay akışlarına derinlemesine bakış
- [`docs/deployment.md`](./docs/deployment.md): ortam değişkenleri, portlar, dağıtım rehberi
- [`docs/services.md`](./docs/services.md): servis bazlı API referansı
- [`docs/e2e.md`](./docs/e2e.md): izole E2E yığını ve test verisi
- [`docs/runbooks/`](./docs/runbooks/README.md): operasyon rehberleri — ilk admin ve Amazon SES e-postası gibi
- [`docs/books/`](./docs/books/README.md): bu kod tabanı üzerine kurulmuş bir mühendislik kitaplığı

### İlgili depolar

- [Delivery Plus Müşteri Uygulaması](https://github.com/Delivery-Plus0/delivery-plus-customer-app) · [Sürücü Uygulaması](https://github.com/Delivery-Plus0/delivery-plus-driver-app) · [Restoran Uygulaması](https://github.com/Delivery-Plus0/delivery-plus-restaurant-app)

## <img src="./assets/icons/contributing.png" width="26" valign="middle"> Katkıda bulunma

Katkılar açık kaynağı harika yapan şeydir. PR açmadan önce lütfen [`CONTRIBUTING.md`](./CONTRIBUTING.md) ve [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md) dosyalarını okuyun.

1. **Bir issue seçin** — **Depends on** issue'ları kapatılmış en düşük açık [kilometre taşından](https://github.com/Delivery-Plus0/delivery-plus/milestones). Üzerine hak iddia etmek için yorum yapın ve atanmanızı bekleyin. **decision** yazıyorsa ve kayıtlı bir karar yorumu yoksa önce sorun.
2. **Depoyu fork'layın** ve `dev`'den dallanın: `feat/<kısa-ad>` veya `fix/<kısa-ad>`.
3. **Her PR tek bir issue.** İlgisiz düzeltmeler için ayrı PR'lar açın.
4. **Her kabul kriteri için bir test ekleyin.** `npm run verify` çalıştırın; servis davranışı için E2E yığınını da.
5. **Dokümanları aynı PR'de güncelleyin:** OpenAPI şartnamesi, `docs/services/*.md` ve `.project-context/16-current-state.md`.
6. **PR'ı `dev`'e açın** — `Closes #N` ile ve Conventional başlıkla (`feat(auth): …`, `fix(dispatch): …`) — ve şablonu doldurun.
7. **Her inceleme yorumuna yanıt verin**, düzeltmeleri gönderin, sonra incelemeyi yeniden isteyin. Tamamlandı sayılması için tüm kontrolleri yeşil olan, birleşmiş tek bir PR yeter.

Güvenlik sorunu mu buldunuz? Lütfen herkese açık bir issue açmak yerine [`SECURITY.md`](./SECURITY.md) içindeki süreci izleyin.

### Katkıcılar

Delivery Plus'a katkıda bulunan herkese teşekkürler. Grafik, yeni katkılar birleştikçe kendini günceller.

<a href="https://github.com/Delivery-Plus0/delivery-plus/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=Delivery-Plus0/delivery-plus" alt="Delivery Plus katkıcıları">
</a>

Her katkıcının payı için [katkı etkinliğine](https://github.com/Delivery-Plus0/delivery-plus/graphs/contributors) ve [işleme geçmişine](https://github.com/Delivery-Plus0/delivery-plus/commits/dev) bakın.

## <img src="./assets/icons/license.png" width="26" valign="middle"> Lisans

**MIT Lisansı** ile dağıtılır. Ayrıntılar için [`LICENSE`](./LICENSE) dosyasına bakın.

---

<p align="center">
  <img src="./assets/icon.png" width="20" valign="middle">
  Delivery Plus ekibi tarafından yapıldı
</p>
