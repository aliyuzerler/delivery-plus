# Runbook'lar

Operasyonel notlar ve olay müdahale kılavuzları burada yaşar.

## Başlangıç bölümleri

- Servis başlatma ve sağlık kontrolleri
- Kafka konu denetimleri
- PostgreSQL ve Redis doğrulaması
- Yaygın üretim olay akışı
- Geri alma ve kurtarma adımları

## Mevcut runbook'lar

- [Yerel yığın sorun giderme](./local-stack-troubleshooting.md) - Compose doğrulaması, sağlık kontrolü sınırları, migrasyonlar, Kafka ve Redis denetimleri
- [İlk süper admini oluşturma](./bootstrap-admin.md) - ortam başına tek seferlik personel kurulumu (#202)
- [Amazon SES ile doğrulama e-postaları](./email-ses.md) - etki alanı DKIM/SPF/DMARC, sandbox'tan çıkma, yalnızca-gönderim IAM politikası (#203)
- [Pull request e-postaları](./pr-email-notifications.md) - her depoda açılan ve birleştirilen her pull request için markalı ekip e-postası: sırlar, bir depoya ekleme, şablonu değiştirme

## Önerilen biçim

Her runbook şu bölümlerden oluşan odaklı bir rehber olmalıdır:

1. Amaç
2. Belirtiler ve algılama
3. Soruşturma adımları
4. Azaltma
5. Kurtarma doğrulaması
6. Sahiplik ve takip
