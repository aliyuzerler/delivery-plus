# Delivery Plus Mühendislik Kitaplığı

Laboratuvarı olarak **gerçek Delivery Plus kod tabanını** kullanan bir müfredat. Yazılım temellerinden dağıtık sistemlere, üretim mühendisliğine ve mimari yargıya uzanır. 31 kitap, 8 laboratuvar seti, 21 vaka çalışması, 10 öğretici ADR, kontrol noktaları ve bir kod-okuma rehberi içerir.

**Buradan başlayın:** [Kitap 00 — Bu Müfredat Nasıl Kullanılır](00-how-to-use-this-curriculum.md).

> **Kod, doğruluk kaynağıdır.** Projeye özgü her ifade **CURRENT** (mevcut), **PARTIAL** (kısmi), **PLANNED** (planlı), **FUTURE** (ileriye dönük) veya **NOT USED** (kullanılmıyor) olarak etiketlenmiştir. Planlı işler asla yapılmış gibi sunulmaz. Bu kitaplık ve kod çelişirse, kod kazanır. Lütfen kitaplığı düzeltin.

---

## Kitaplar

| # | Kitap | Düzey | Delivery Plus'taki odağı |
| --- | --- | --- | --- |
| 00 | [Bu Müfredat Nasıl Kullanılır](00-how-to-use-this-curriculum.md) | — | düzeyler, etiketler, bölüm şablonu, çalışma yöntemi |
| 01 | [Yazılım Mühendisliği Temelleri](01-software-engineering-fundamentals.md) | Junior | modüller, katmanlama, hatalar, bir servisi okumak |
| 02 | [Veri Yapıları ve Algoritmalar](02-data-structures-and-algorithms.md) | Junior | durum makineleri, kümeler, sayfalama, görevlendirme için yığınlar |
| 03 | [HTTP, API'ler ve Web Temelleri](03-http-apis-and-web.md) | Junior | durum kodları, gateway, CORS, eşgüçlü anahtarlar |
| 04 | [Veritabanı Temelleri](04-database-fundamentals.md) | Junior | servis başına şemalar, işlemler, CAS, en az yetki |
| 05 | [PostgreSQL Derinlemesine](05-postgresql-deep-dive.md) | Junior | indeksler, MVCC, planlar, migrasyonlar, kilitler |
| 06 | [Redis](06-redis.md) | Orta | sepetler, cache-aside, hız sınırlama, Lua, AOF |
| 07 | [Kafka](07-kafka.md) | Orta | konular, anahtarlar, gruplar, offset'ler, DLQ, yeniden oynatma |
| 08 | [Eşgüçlülük ve Dağıtık İşlemler](08-idempotency-and-distributed-operations.md) | Orta | eşgüçlü anahtarlar, kalıcı yinelenme ayıklama, yeniden deneme güvenli eylemler |
| 09 | [Dağıtık Sistemler](09-distributed-systems.md) | İleri | kısmi başarısızlık, sıralama, sagalar, yakınsama |
| 10 | [Mikroservisler ve Etkialanı Tasarımı](10-microservices-and-domain-design.md) | Orta | sınırlar, sahiplik, bağlılık, servis başına veri |
| 11 | [NestJS / TypeScript Backend](11-nestjs-typescript-backend.md) | Junior | modüller, DI, korumalar, pipe'lar, filtreler |
| 12 | [Test Mühendisliği](12-testing-engineering.md) | Junior | birim, entegrasyon, sözleşme, iş akışı testleri |
| 13 | [E2E / UI Otomasyonu](13-e2e-ui-automation.md) | Orta | Maestro, izole E2E yığını, vekil adımlar, arıza enjeksiyonu |
| 14 | [Docker ve Konteynerler](14-docker-and-containers.md) | Junior | çok aşamalı imaj, Compose katmanları, sağlık kontrolleri |
| 15 | [Linux ve İS Temelleri](15-linux-and-os.md) | Junior | süreçler, sinyaller, dosyalar, bellek, PID 1 |
| 16 | [Ağ](16-networking.md) | Orta | DNS, portlar, vekiller, TLS, zaman aşımları |
| 17 | [Güvenlik Mühendisliği](17-security-engineering.md) | Orta | kimlik doğrulama/yetkilendirme, BOLA, servis kimliği, yüklemeler; kritik bir bulgu ve düzeltilmesi |
| 18 | [CI/CD ve DevOps](18-cicd-devops.md) | Orta | altı iş akışı, kapılar, sürümler |
| 19 | [Kubernetes](19-kubernetes.md) | İleri | bu proje için **FUTURE**: ne gerektireceği |
| 20 | [Gözlemlenebilirlik](20-observability.md) | İleri | günlükler, korelasyon kimlikleri, ölçümler ve uyarılar (büyük ölçüde eksik) |
| 21 | [Performans Mühendisliği](21-performance-engineering.md) | İleri | gecikme yüzdelikleri, yük testleri, önbellekleme, havuzlar |
| 22 | [Gerçek Zamanlı Sistemler](22-real-time-systems.md) | İleri | bugün yoklama; yarın WebSockets/SSE |
| 23 | [Coğrafi / Konum Sistemleri](23-geo-location-systems.md) | İleri | sürücü konumu, en yakın sürücü arama, tahmini varım süresi |
| 24 | [Sistem Tasarımı](24-system-design.md) | Senior | platformu tahminleme, tasarlama ve savunma |
| 25 | [Ödeme Sistemleri](25-payment-systems.md) | İleri | ödeme durumu, yan etkiler, sağlayıcılar, mutabakat |
| 26 | [Güvenilirlik Mühendisliği](26-reliability-engineering.md) | İleri | başarısızlık biçimleri, bozulma, DLQ'lar, olaylar |
| 27 | [İleri Veri Desenleri](27-advanced-data-patterns.md) | İleri | outbox, CDC, okuma modelleri, olay kaynaklama |
| 28 | [Mimari ve Evrim](28-architecture-evolution.md) | Senior | yol haritası aşamaları, migrasyonlar, teknik borç |
| 29 | [Kıdemli Mühendis Yargısı](29-senior-engineering-judgment.md) | Senior | ödünleşimler, hayır demek, incelemeler, sahiplik |
| 30 | [Yapay Zekâ Destekli Mühendislik](30-ai-augmented-engineering.md) | Senior | bu kod tabanında yapay zekâ yardımcılarını güvenle kullanmak |

## Pratik

- **[Laboratuvarlar](labs/README.md):** ortam kurulumu ve tam katalog.
  - [Veritabanı](labs/database-labs.md) (DB-01 … DB-13)
  - [Redis](labs/redis-labs.md) (RD-01 … RD-08)
  - [Kafka](labs/kafka-labs.md) (KF-01 … KF-14)
  - [Dağıtık sistemler](labs/distributed-systems-labs.md) (DS-01 … DS-12)
  - [DevOps](labs/devops-labs.md) (OPS-01 … OPS-14)
  - [Coğrafi ve algoritmalar](labs/geo-and-algorithms-labs.md) (GEO-01 … GEO-08)
  - [E2E](labs/e2e-labs.md) (E2E-01 … E2E-05)
  - [Güvenlik](labs/security-labs.md) (SEC-01 … SEC-08)
- **[Vaka çalışmaları](case-studies/README.md):** belirtiden kıdemli bir mühendisin ne soracağına kadar 21 gerçek sorun. Vaka çalışması 21 ([kendi kendini kaydettiren admin](case-studies/21-self-registered-admin.md)), bu kitaplığın incelemesinden çıkan kritik bir bulgudur; canlı olarak yeniden üretilmiş ve PR #105 ile düzeltilmiştir.
- **[Öğretici ADR'ler](adrs/README.md):** dokuz yeniden kurulan karar ve bir öneri (outbox). Projenin resmî ADR'leri [`docs/adr/`](../adr/README.md) klasöründedir.
- **[Kontrol noktaları](checkpoints.md):** Junior, Orta, İleri ve Senior.
- **[Kod-okuma rehberi](code-reading-guide.md):** servis yerleşimi artı siparişler, ödemeler, Kafka, teslimat ve müşteri uygulaması için istek yolları.

---

## Öğrenme yol haritası

Süreler haftada yaklaşık 8-10 odaklı saat varsayar. Her aşama kendi kontrol noktasıyla biter. Kitaplar bir aşama içinde paralel okunabilir.

```text
Aşama 1  Temeller (Junior)                       ~8-10 hafta
  00 → 01 → 11 → 03 → 04 → 05 → 12 → 14 → 15 → 02
  Kontrol noktası: Junior

Aşama 2  Bir servisin sahibi olmak (Orta)           ~8-10 hafta
  06 → 07 → 08 → 10 → 16 → 17 → 13 → 18
  Vaka çalışmaları 01-07, 10, 14, 15 · ADR 0001-0004, 0006-0009
  Kontrol noktası: Orta

Aşama 3  Dağıtık ve üretim (İleri)               ~10-12 hafta
  09 → 26 → 20 → 21 → 25 → 27 → 22 → 23 → 19
  Vaka çalışmaları 08, 09, 11-13, 16-20 · ADR 0005, 0010
  Kontrol noktası: İleri

Aşama 4  Mimari ve yargı (Senior)                süregiden
  24 → 28 → 29 → 30
  Vaka çalışması 21 · tüm ADR'ler yeniden, karşı tarafı savunarak
  Kontrol noktası: Senior
```

**Önemli ön koşullar:**

| Kitap | Önce şunu okuyun |
| --- | --- |
| 07 Kafka | 03, 04 |
| 08 Eşgüçlülük | 04, 06, 07 |
| 09 Dağıtık sistemler | 07, 08 |
| 13 E2E | 12, 14 |
| 17 Güvenlik | 03, 11 |
| 19 Kubernetes | 14, 15, 16 |
| 22 Gerçek zamanlı, 23 Coğrafi | 06, 21 |
| 24 Sistem tasarımı | Aşama 1-3 |
| 25 Ödemeler | 08, 09 |
| 27 Veri desenleri | 05, 07, 08 |

**Hızlı yollar:**
- **Ekibe katılan backend geliştirici:** 00, 01, 11, 04, 08, sonra [kod-okuma rehberi](code-reading-guide.md) ve vaka çalışmaları 01, 02, 08.
- **QA / test otomasyonu:** 00, 03, 12, 13, 14, sonra [E2E laboratuvarları](labs/e2e-labs.md) ve vaka çalışması 15.
- **DevOps / SRE:** 00, 14, 15, 16, 18, 20, 26, 19, sonra [DevOps laboratuvarları](labs/devops-labs.md) ve vaka çalışmaları 07, 16, 17.

---

## Bu kitaplık nasıl doğrulandı

Neyin, nasıl denetlendiği:

1. **Yollar.** Depo dosyasına benzeyen her ters-tırnak içindeki yol (`services/…`, `shared/…`, `scripts/…`, `docs/…`, `docker-compose.*`, `delivery-plus-customer-app/…`) bir betikle var olduğu doğrulandı. Kasıtlı istisnalar:
   - metinde bu şekilde etiketlenmiş PLANNED veya FUTURE kodu için örnekleme amaçlı yollar;
   - [Kitap 30](30-ai-augmented-engineering.md) içindeki, bir yapay zekâ varsanı örneği olarak kullanılan tek kasıtlı sahte yol.
2. **Bağlantılar.** Her göreli Markdown bağlantısının ve `#çapa`nın mevcut bir dosya ve başlığa çözümlendiği denetlendi (GitHub slug kuralları).
3. **İddialar.** Davranışla ilgili gerçekler (TTL'ler, sınırlar, anahtarlar, geçişler, varsayılanlar, olay adları) yazım sırasında kaynağa karşı denetlendi; önceki taslakların hatalı olduğu yerler düzeltildi.
4. **Laboratuvarlar.**
   - Yalnızca Node içeren laboratuvarlar (GEO-02 … GEO-08 ve GEO-03'ün yaşam döngüsü graf denetimi) **çalıştırıldı** ve geçer.
   - Yığın laboratuvarları (DB, RD, KF, DS, OPS, SEC, E2E) koda, Compose dosyalarına ve betiklere karşı yazıldı ama yazım sırasında **uçtan uca çalıştırılmadı**, çünkü kullanılabilir bir Docker arka plan süreci yoktu.
   - Bu laboratuvarlardaki beklenen çıktılar tahmindir. Birini yanlış bulursanız laboratuvarı düzeltin.
5. **Yeniden üretildi:** [Vaka çalışması 21](case-studies/21-self-registered-admin.md) içindeki bulgu, düzeltilmesinden (PR #105) önce canlı olarak yeniden üretildi ve düzeltilmeden sonra canlı olarak doğrulandı.

Büyük değişikliklerden sonra yeniden doğrulayın: yol ve bağlantı denetimlerini yeniden çalıştırın ve değişen alanların laboratuvarlarını gözden geçirin.

---

İlgili dokümantasyon: [`docs/`](../README.md) (ürün ve operasyonlar), [`.project-context/`](../../.project-context/00-INDEX.md) (proje bağlamı).
