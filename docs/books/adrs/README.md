# Öğretici ADR'ler

[Kitaplık dizini](../README.md)

Bir **Mimari Karar Kaydı** (ADR) tek bir kararı yakalar: bağlamı, seçimi, alternatifleri ve sonuçları. Gelecekteki bir mühendisin sormak zorunda kalmadan *nedeni* anlaması için yazılır.

Projenin resmî ADR'leri [`docs/adr/`](../../adr/README.md) klasöründedir. Bugün o klasörde biri var — [ADR 001: Servis içi kimlik doğrulama](../../adr/001-internal-service-authentication.md) — ve bir şablon.

Bu klasördeki ADR'ler **öğretici ADR'lerdir**:
- **Yeniden kurulan (reconstructed)** (0001-0009): karar zaten koddadır ama hiç yazılmamıştır. Her biri kodun ne yaptığını ve onu en iyi açıklayan gerekçeyi kaydeder. Özgün motivasyon bilinmiyorsa ADR, tarih uydurmak yerine bunu açıkça söyler.
- **Önerilen (proposed)** (0010): uygulanmamıştır; bir issue'da izlenir.

| ADR | Karar | Durum |
| --- | --- | --- |
| [0001](0001-kafka-for-lifecycle-events.md) | Sipariş, ödeme ve teslimat yaşam döngüsü olayları için Kafka | Kabul edildi (yeniden kurulan) |
| [0002](0002-redis-for-carts.md) | Sepetler PostgreSQL'de değil Redis'te yaşar | Kabul edildi (yeniden kurulan) |
| [0003](0003-redis-for-current-location.md) | Sürücünün anlık konumu TTL ile Redis'te | Kabul edildi (yeniden kurulan) |
| [0004](0004-orderid-partition-key.md) | Her olay `orderId` ile anahtarlanır | Kabul edildi (yeniden kurulan) |
| [0005](0005-polling-before-websockets.md) | Müşteri uygulaması yoklar; henüz WebSockets yok | Kabul edildi (yeniden kurulan) |
| [0006](0006-no-deliveryid-on-order.md) | Siparişler `deliveryId` saklamaz; siparişle arama yapılır | Kabul edildi (yeniden kurulan) |
| [0007](0007-presigned-s3-uploads.md) | Medya, S3 uyumlu depoya ön imzalı POST ile | Kabul edildi (yeniden kurulan) |
| [0008](0008-payment-state-ownership.md) | Ödeme durumunu payment-service sahiplenir; sipariş durumu CAS ile yakınsar | Kabul edildi (yeniden kurulan) |
| [0009](0009-delivery-ownership-enforcement.md) | Teslimat erişimi, order-service sahipliğine devredilir | Kabul edildi (yeniden kurulan) |
| [0010](0010-transactional-outbox.md) | Olaylar için işlemsel outbox | **Önerildi** (#98) |

## Alıştırma

Bir öğretici ADR seçin ve karşıtı kararı yazılı olarak savunun. Sonra alternatifinizin kazanması için neyin doğru olması gerektiğini listeleyin. Bu alışkanlık, [Kitap 29](../29-senior-engineering-judgment.md)'un konusudur.

Bir öğretici ADR ekib tarafından benimsendiğinde, onu `docs/adr/` klasörüne sıradaki numarayla ve şablonun biçimiyle kopyalayın.
