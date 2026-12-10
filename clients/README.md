# İstemci uygulamaları

Üç istemci uygulaması kendi herkese açık depolarında yaşar:

| Uygulama | Depo |
| --- | --- |
| Müşteri | `Delivery-Plus0/delivery-plus-customer-app` |
| Sürücü | `Delivery-Plus0/delivery-plus-driver-app` |
| Restoran | `Delivery-Plus0/delivery-plus-restaurant-app` |

## Paylaşılan UI kiti manifestosu

`kit-manifest.json`, **paylaşılan UI kiti dosyalarının ve karma (hash) değerlerinin kanonik listesidir** (#155). Her uygulamanın CI'ı `npm run kit:check -- --remote` çalıştırır. Bu denetim, uygulamanın kiti bu manifestodan farklıysa başarısız olur; böylece üç uygulamanın kiti, depoları birbirini okuyamasa bile bayt bayt aynı kalır. Manifestoda yalnızca yollar ve SHA-256 karma değerleri vardır, asla uygulama kodu değil.

Kiti değiştirmek için:
1. Bir uygulamada değiştirin ve `npm run kit:update` çalıştırın.
2. Diğer uygulamalara `npm run kit:sync` ile kopyalayın.
3. O uygulamanın `kit-manifest.json` dosyasını buraya kopyalayın ve önce onu birleştirin.
4. Uygulama PR'larını birleştirin.

Tam rehber herhangi bir uygulamadaki `docs/ui-kit.md` dosyasıdır.
