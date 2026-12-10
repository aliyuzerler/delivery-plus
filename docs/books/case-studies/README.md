# Vaka Çalışmaları

[Kitaplık dizini](../README.md)

Her vaka çalışması, Delivery Plus'taki tek bir gerçek sorunu ele alır. Çoğu bulunup düzeltilmiş hatalardır; bir kısmı hâlâ açık veya planlıdır. Her biri aynı sorulardan geçer:

**Belirti → Kök neden → Naif sürüm neden makul görünüyordu → Etki → Düzeltme → Testler → Ödünleşimler → Hâlâ ne yanlış gidebilir → Kıdemli bir mühendis ne sorardı.**

Durum etiketleri: **CURRENT** (düzeltildi, kodda), **PARTIAL** (kısmen ele alındı), **OPEN** (bilinen bir kusur, düzeltilmedi), **PLANNED** (tasarlandı veya issue'da izleniyor, kurulmadı), **FUTURE** (bir tasarım alıştırması).

| # | Vaka çalışması | Durum | Ana kitaplar |
| --- | --- | --- | --- |
| 01 | [Başarısız ödeme yarışı](01-failed-payment-race.md) | CURRENT | 08, 09, 25 |
| 02 | [Teslimat sahiplik hatası](02-delivery-ownership-bug.md) | CURRENT | 17, 10 |
| 03 | [Herkese açık sürücü ucu](03-public-driver-endpoint.md) | CURRENT | 17, 03 |
| 04 | [Bildirim sahipliği](04-notification-ownership.md) | CURRENT | 17, 04 |
| 05 | [Hız sınırı uyuşmazlığı](05-rate-limit-mismatch.md) | CURRENT | 06, 11, 17 |
| 06 | [Bellek içi eşgüçlülük](06-in-memory-idempotency.md) | CURRENT | 07, 08 |
| 07 | [DLQ uygulaması](07-dlq-implementation.md) | CURRENT | 07, 26 |
| 08 | [Teslimat yaşam döngüsü olayları](08-delivery-lifecycle-events.md) | CURRENT | 07, 09, 10 |
| 09 | [Sürücü müsaitlik yaşam döngüsü](09-driver-availability-lifecycle.md) | PARTIAL | 09, 10, 23 |
| 10 | [Siparişten teslimata arama](10-order-to-delivery-lookup.md) | CURRENT | 10, 03 |
| 11 | [Müşteri teslimat yoklaması](11-customer-delivery-polling.md) | CURRENT | 22, 21 |
| 12 | [Gelecekteki WebSocket takibi](12-future-websocket-tracking.md) | FUTURE | 22, 24 |
| 13 | [İşlemsel outbox](13-transactional-outbox.md) | PLANNED | 08, 27 |
| 14 | [S3 ön imzalı yüklemeler](14-s3-presigned-uploads.md) | CURRENT | 17, 03 |
| 15 | [E2E ortamı](15-e2e-environment.md) | CURRENT | 13, 14 |
| 16 | [Kafka yeniden oynatma](16-kafka-replay.md) | CURRENT | 07, 26 |
| 17 | [Tüketici gecikmesi](17-consumer-lag.md) | PARTIAL | 07, 20 |
| 18 | [Sistem belirteci](18-system-token.md) | CURRENT (zayıflık) | 17, 10 |
| 19 | [Sürücü görevlendirmesi](19-driver-dispatch.md) | PARTIAL | 23, 24 |
| 20 | [En yakın sürücü araması](20-nearest-driver-search.md) | FUTURE | 23, 02 |
| 21 | [Kendi kendini kaydettiren admin](21-self-registered-admin.md) | CURRENT (düzeltildi, PR #105; kritikti) | 17 |

## Nasıl kullanılır

1. **Belirtiyi** okuyun ve durun. Önce ne denetleyeceğinizi yazın.
2. Kök neden bölümünden *önce* gösterdiği kodu okuyun.
3. Gerekçenizi **Kök neden** ve **Düzeltme** ile karşılaştırın.
4. **Kıdemli bir mühendisin ne sorardı** sorularını yazılı olarak yanıtlayın. Bunlar aynı zamanda kontrol noktası malzemesidir ([kontrol noktaları](../checkpoints.md)).

Yollar, `delivery-plus-customer-app/` ile başlamadıkça `delivery-plus` depo köküne görelidir.
