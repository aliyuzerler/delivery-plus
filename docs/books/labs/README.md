# Laboratuvarlar — Dizin ve Ortam

[Kitaplık dizini](../README.md)

Laboratuvarlar, bölümleri gerçek Delivery Plus yığını üzerinde deneylere dönüştürür. Her laboratuvarın bir **hedefi**, **adımları**, **beklenen sonucu**, **neden böyle olduğu** ve kitaplara ve vaka çalışmalarlarına geri bağlantıları vardır.

> Veri oluşturan laboratuvarlar mümkün olduğunda `lab` önekli tablolar veya anahtarlar kullanır ve temizleme adımları içerir. Bunları **yerel geliştirme yığınında** veya tek kullanımlık **E2E yığınında** çalıştırın, asla paylaşılan ortamlarda değil.

## Laboratuvar ortamı

`delivery-plus` depo kökünden (bash veya Git Bash; `node -e/-p` için Node 22):

```bash
alias dc='docker compose -f docker-compose.base.yml -f docker-compose.dev.yml'
dc up -d --build --wait            # tüm servisler sağlıklı
npm ci && npm run seed             # owner@ / customer@ / driver@example.com, password123

# JSON yardımcısı: stdin'deki JSON'dan alan okur, örn. `curl … | j id` veya `j "items[0].id"`
j() { node -pe "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); d.$1"; }

API=http://localhost:3000
login() { curl -s $API/api/auth/login -H 'content-type: application/json' -d "{\"email\":\"$1\",\"password\":\"password123\"}"; }
CUSTOMER=$(login customer@example.com | j accessToken)
OWNER_JSON=$(login owner@example.com); OWNER=$(echo "$OWNER_JSON" | j accessToken); OWNER_ID=$(echo "$OWNER_JSON" | j userId)
DRIVER=$(login driver@example.com | j accessToken)

# owner@example.com'un sahibi olduğu yüklenmiş restoran ve müsait bir menü ürünü
RID=$(curl -s "$API/api/restaurants/me" -H "Authorization: Bearer $OWNER" | j "find(r => r.status === 'OPEN').id")
ITEM=$(curl -s "$API/api/menus/restaurants/$RID/menu" | j "items.find(i => i.available).id")

# hız sınırı sayaçlarını sıfırla (yalnızca yerel yığınlar)
reset_limits() { dc exec -T redis redis-cli EVAL "for _,k in ipairs(redis.call('KEYS','ratelimit:*')) do redis.call('DEL',k) end return 1" 0 >/dev/null; }

# ödenmiş bir sipariş oluştur: ORDER ve PAYMENT ayarlar; $1 = true reddi simüle eder
place_order() {
  curl -s -X DELETE $API/api/cart -H "Authorization: Bearer $CUSTOMER" >/dev/null
  curl -s -X POST $API/api/cart/items -H "Authorization: Bearer $CUSTOMER" -H 'content-type: application/json' \
       -d "{\"menuItemId\":\"$ITEM\",\"quantity\":1}" >/dev/null
  ORDER=$(curl -s -X POST $API/api/orders -H "Authorization: Bearer $CUSTOMER" \
       -H "Idempotency-Key: $(node -e 'console.log(crypto.randomUUID())')" | j id)
  PAYMENT=$(curl -s -X POST $API/api/payments -H "Authorization: Bearer $CUSTOMER" -H 'content-type: application/json' \
       -d "{\"orderId\":\"$ORDER\"}" | j id)
  curl -s -X POST $API/api/payments/$PAYMENT/process -H "Authorization: Bearer $CUSTOMER" -H 'content-type: application/json' \
       -d "{\"simulateFailure\":${1:-false}}" | j status
}

# $ORDER için restoran + sürücü adımları: DELIVERY ayarlar; $1 = assign-only ise teslim almadan durur
deliver_order() {
  for s in PREPARING READY_FOR_PICKUP; do
    curl -s -X PATCH $API/api/orders/$ORDER/status -H "Authorization: Bearer $OWNER" -H 'content-type: application/json' -d "{\"status\":\"$s\"}" >/dev/null
  done
  DELIVERY=$(curl -s -X POST $API/api/deliveries -H "Authorization: Bearer $OWNER" -H 'content-type: application/json' -d "{\"orderId\":\"$ORDER\"}" | j id)
  # atama, en son güncellenen AVAILABLE sürücüyü seçer: bizimkinizi döndürün ki kazansın
  curl -s -X POST $API/api/drivers/me/offline -H "Authorization: Bearer $DRIVER" >/dev/null
  curl -s -X POST $API/api/drivers/me/online  -H "Authorization: Bearer $DRIVER" >/dev/null
  curl -s -X POST $API/api/deliveries/$DELIVERY/assign -H "Authorization: Bearer $OWNER" >/dev/null
  [ "$1" = assign-only ] && return
  for a in pickup start complete; do
    curl -s -X POST $API/api/deliveries/$DELIVERY/$a -H "Authorization: Bearer $DRIVER" >/dev/null
  done
}

# veritabanı, Redis ve Kafka kabukları
psql_db() { local db=$1; shift; dc exec postgres psql -U postgres -d "$db" "$@"; }   # psql_db order_service [-c "SQL"]
alias rcli='dc exec redis redis-cli'
alias kt='dc exec kafka kafka-topics --bootstrap-server localhost:9092'
alias kcc='dc exec kafka kafka-console-consumer --bootstrap-server localhost:9092'
alias kcp='dc exec -T kafka kafka-console-producer --bootstrap-server localhost:9092'
alias kcg='dc exec kafka kafka-consumer-groups --bootstrap-server localhost:9092'
```

Notlar:
- Oturum açma hız sınırlıdır (IP başına dakikada 5). Belirteçler 1 saat sürer; değişkenleri yeniden kullanın. Denemeler sırasında 429 alırsanız `reset_limits` çalıştırın.
- Sipariş oluşturma müşteri başına dakikada 5 ile sınırlıdır; çok sipariş veren laboratuvarlar gruplar arasında `reset_limits` çağırır.
- Sürücü yarıda kalan bir laboratuvar tarafından `BUSY` bırakıldıysa, o teslimatı bitirin (`pickup`, `start`, `complete`) veya sahip olarak iptal edin (`POST /api/deliveries/$DELIVERY/cancel`).
- E2E yığını (`npm run e2e:env:reset`, gateway `:3100`, proje `delivery-plus-e2e`) E2E laboratuvarlarında kullanılır; bkz. `docs/e2e.md`.

## Laboratuvar kataloğu

| Dosya | Laboratuvarlar |
| --- | --- |
| [database-labs.md](database-labs.md) | DB-01 … DB-13 — kısıtlar, join'ler, indeksler, yalıtım, CAS, sayfalama, kilitlenmeler, trigram arama, migrasyonlar, bağlantılar, MVCC, planlar, kilitler |
| [redis-labs.md](redis-labs.md) | RD-01 … RD-08 — anahtar uzayı, sepet yarışı, güruh etkisi, hız sınırlayıcı, kalıcılık, GEO, Lua kiraları, Pub/Sub ve Streams |
| [kafka-labs.md](kafka-labs.md) | KF-01 … KF-14 — üretme/tüketme, gruplar, bölümler, yeniden dengeleme, offset'ler, gecikme, yeniden teslim, yeniden oynatma, DLQ, sıralama, ack'ler, sözleşmeler, yaşam döngüsü izi |
| [distributed-systems-labs.md](distributed-systems-labs.md) | DS-01 … DS-12 — zaman aşımları, çift gönderim, ödeme yeniden denemesi, yinelenen olaylar, eşzamanlı yazıcılar, yeniden deneme güvenli teslimat, tüketici çöküşü, reddedilen ödeme, kısmi başarısızlık, saga, outbox, yeniden deneme fırtınası |
| [devops-labs.md](devops-labs.md) | OPS-01 … OPS-14 — konteynerler, katmanlar, kapanma, Kafka kesintisi, yük testi, DNS/portlar, yedekler, sağlık, kaynaklar, duraklatılmış servisler, emülatör ağları, Kubernetes çevirisi, günlük korelasyonu, yoklama yükü |
| [geo-and-algorithms-labs.md](geo-and-algorithms-labs.md) | GEO-01 … GEO-08 — karmaşıklık, kümeler, yaşam döngüsü grafikleri, Haversine, en yakın-k, Dijkstra/A*, eşleştirme, coğri-fiziksel sınırlama |
| [security-labs.md](security-labs.md) | SEC-01 … SEC-08 — durum kodları, JWT, sistem belirteçleri, kaba kuvvet, yüklemeler, en az yetki, BOLA, kendi kendini kaydettiren admin |
| [e2e-labs.md](e2e-labs.md) | E2E-01 … E2E-05 — E2E ortamı, oturum açma/ödeme, hata ekran görüntüleri, iş akışı, sürücü uygulaması seti tasarımı |

Yalnızca laboratuvara özgü kod (Node parçacıkları, SQL) laboratuvar sayfalarının içindedir; bu klasördeki hiçbir şey CI tarafından çalıştırılmaz.

---

[Kitaplık dizini](../README.md)
