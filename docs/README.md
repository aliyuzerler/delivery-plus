# Katkıcı Dokümantasyonu

Bu klasör, deponun ana insan-okur dokümantasyon merkezidir.

## Buradan başlayın

- [Genel bakış](../README.md) – proje özeti ve hızlı başlangıç
- [Mevcut durum](../.project-context/16-current-state.md) – bugün uygulanmış, kısmen uygulanmış ve eksik olanlar; araç zinciri; CI; son değişiklikler
- [Üretim yol haritası](./roadmap/production.md) – kilometre taşı sırası, her issue için kurallar ve sahip kararları
- [Mimari](./architecture.md) – servis sınırları ve iletişim modeli
- [Medya ve depolama](../.project-context/15-media-and-storage.md) – S3 uyumlu görsel yüklemeleri, anahtar düzeni ve güvenlik kuralları
- [Dağıtım](./deployment.md) – Docker, ortam değişkenleri ve çalışma zamanı kurulumu
- [Servis dizini](./services.md) – tüm servis düzeyindeki dokümanlara bağlantılar
- [ADR dizini](./adr/README.md) – mimari karar kayıtları
- [Runbook'lar](./runbooks/README.md) – operasyonel rehberler ve olay kılavuzları
- [E2E ortamı](./e2e.md) – izole E2E yığını, `seed:e2e` ve UI testlerinin onu nasıl kullandığı
- [API testi](./api-testing.md) – genel API'yi elle denemek
- [Mühendislik kitaplığı](./books/README.md) – bu kod tabanı üzerine kurulmuş bir müfredat (kitaplar, laboratuvarlar, vaka çalışmaları, öğretici ADR'ler)

## Servis dokümanları

- [API Gateway](./services/api-gateway.md)
- [Auth Service](./services/auth-service.md)
- [User Service](./services/user-service.md)
- [Restaurant Service](./services/restaurant-service.md)
- [Menu Service](./services/menu-service.md)
- [Cart Service](./services/cart-service.md)
- [Order Service](./services/order-service.md)
- [Payment Service](./services/payment-service.md)
- [Delivery Service](./services/delivery-service.md)
- [Driver Service](./services/driver-service.md)
- [Tracking Service](./services/tracking-service.md)
- [Notification Service](./services/notification-service.md)

## Notlar

Proje, etkialanı servislerini PostgreSQL 16, Redis 7, Kafka ve S3 uyumlu nesne deposu destekleyen bir Node.js 22 + NestJS 10 mikroservis platformu olarak yapılandırılmıştır. Uygulama ayrıntıları için servis sayfalarını ve kök README'yi tercih edin; yol haritasındaki planlı işler uygulanmış davranış olarak okunmamalıdır.

Yapay zekâ ajanları ve yeni katkıcılar, kod değiştirmeden önce mimari bilgi tabanı olan [../.project-context/00-INDEX.md](../.project-context/00-INDEX.md) dosyasını da okumalıdır.
