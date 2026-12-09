#!/usr/bin/env bash
# Delivery Plus — yerel yığın uçtan uca duman testi
# Akış: admin girişi → tohum verisini doğrula → yeni restoran başvurusu → admin onayı → denetim kaydı
set -euo pipefail
API=http://localhost:3000
J() { python3 -c "import json,sys; d=json.load(sys.stdin); $1"; }

echo "== 1) Admin girişi"
# 429 (rate limit) durumunda pencereyi bekleyip tekrar dene
login_admin() {
  for i in 1 2 3 4; do
    RESP=$(curl -s -m 10 -X POST $API/api/auth/login -H "Content-Type: application/json" \
      -d '{"email":"qa.admin@delivery-plus.test","password":"Qa-Only-Admin-Passw0rd!","appId":"admin"}')
    TOKEN=$(echo "$RESP" | J "print(d['accessToken'])" 2>/dev/null) || true
    [ -n "$TOKEN" ] && return 0
    echo "   (giriş bekleniyor: deneme $i)"; sleep 30
  done
  return 1
}
login_admin || { echo "HATA: admin girişi yapılamadı"; exit 1; }
ROLE=$(echo "$RESP" | J "print(d.get('role',''))")
echo "   rol: $ROLE"
[ "$ROLE" = "ADMIN" ] || { echo "HATA: rol ADMIN değil"; exit 1; }

echo "== 2) Tohum verisi (Burger Palace) admin listelerinde"
RESTAURANTS=$(curl -s -m 10 -H "Authorization: Bearer $TOKEN" "$API/api/admin/restaurants?limit=10")
TOTAL=$(echo "$RESTAURANTS" | J "print(d['total'])")
NAME=$(echo "$RESTAURANTS" | J "print(d['items'][0]['name'] if d['items'] else '')")
APPROVAL=$(echo "$RESTAURANTS" | J "print(d['items'][0]['approvalStatus'] if d['items'] else '')")
echo "   toplam restoran: $TOTAL — ilki: $NAME ($APPROVAL)"
ORDERS=$(curl -s -m 10 -H "Authorization: Bearer $TOKEN" "$API/api/admin/orders?limit=5" | J "print(d['total'])")
echo "   toplam sipariş: $ORDERS"
DRIVERS=$(curl -s -m 10 -H "Authorization: Bearer $TOKEN" "$API/api/admin/drivers?limit=5" | J "print(d['total'])")
echo "   toplam kurye: $DRIVERS"

echo "== 3) Yeni restoran başvurusu (sahip olarak)"
# Her çalıştırmada benzersiz sahip: onaylı restoranlar yeniden gönderilemez (#208),
# bu yüzden duman testi kendi temiz sahibini ve taslağını açar.
sleep 20
OWNER_EMAIL="smoke.owner.$(date +%s)@delivery-plus.test"
for i in 1 2 3; do
  OWNER=$(curl -s -m 10 -X POST $API/api/auth/register -H "Content-Type: application/json" \
    -d "{\"email\":\"$OWNER_EMAIL\",\"password\":\"Owner-Pass-123\",\"fullName\":\"Duman Sahibi\",\"role\":\"RESTAURANT_OWNER\"}" | J "print(d.get('accessToken',''))" 2>/dev/null) || true
  [ -n "$OWNER" ] && break
  sleep 30
done
[ -n "$OWNER" ] || { echo "HATA: sahip kaydı yapılamadı"; exit 1; }
OWNER_TOKEN="$OWNER"
APP=$(curl -s -m 10 -X POST $API/api/restaurants -H "Authorization: Bearer $OWNER_TOKEN" -H "Content-Type: application/json" \
  -d '{"name":"Duman Kebap","description":"Duman testi restorani","address":"Test Cad. 1","latitude":41.01,"longitude":28.97}')
REST_ID=$(echo "$APP" | J "print(d['id'])")
echo "   başvuru (TASLAK): $REST_ID"

# #208: başvurunun tamamlanması için yasal ad, telefon, en az bir kategori ve satıştaki ürün gerekli
curl -s -m 10 -X PATCH $API/api/restaurants/$REST_ID -H "Authorization: Bearer $OWNER_TOKEN" -H "Content-Type: application/json" \
  -d '{"legalName":"Test Kebap Ltd.","contactPhone":"05321234567","vkn":"1234567890","tradeRegistryNumber":"98765"}' > /dev/null
curl -s -m 10 -X POST $API/api/menus/categories -H "Authorization: Bearer $OWNER_TOKEN" -H "Content-Type: application/json" \
  -d "{\"restaurantId\":\"$REST_ID\",\"name\":\"Ana Yemekler\",\"displayOrder\":1}" > /tmp/smoke-category.json
CATEGORY_ID=$(J "print(d['id'])" < /tmp/smoke-category.json)
curl -s -m 10 -X POST $API/api/menus/menu-items -H "Authorization: Bearer $OWNER_TOKEN" -H "Content-Type: application/json" \
  -d "{\"restaurantId\":\"$REST_ID\",\"categoryId\":\"$CATEGORY_ID\",\"name\":\"Test Kebap Porsiyon\",\"price\":149.90,\"description\":\"Duman testi\"}" > /dev/null
echo "   başvuru tamamlandı (yasal ad + telefon + menü)"

SUBMIT=$(curl -s -m 10 -X POST $API/api/restaurants/$REST_ID/submit -H "Authorization: Bearer $OWNER_TOKEN")
SUBMITTED_AT=$(echo "$SUBMIT" | J "print(d['submittedAt'])")
STATUS=$(echo "$SUBMIT" | J "print(d['approvalStatus'])")
echo "   durum: $STATUS (gönderilme: $SUBMITTED_AT)"

echo "== 4) Admin onay kuyruğunda ve onay"
QUEUE_TOTAL=$(curl -s -m 10 -H "Authorization: Bearer $TOKEN" "$API/api/admin/restaurants/queue" | J "print(d['total'])")
echo "   kuyruk toplam: $QUEUE_TOTAL"
APPROVE=$(curl -s -m 10 -X POST $API/api/admin/restaurants/$REST_ID/review -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d "{\"decision\":\"APPROVED\",\"submittedAt\":\"$SUBMITTED_AT\",\"reason\":\"Duman testi onayı\"}")
NEW_STATUS=$(echo "$APPROVE" | J "print(d['approvalStatus'])")
echo "   onay sonrası: $NEW_STATUS"
[ "$NEW_STATUS" = "APPROVED" ] || { echo "HATA: onaylanmadı"; exit 1; }

echo "== 5) Denetim kaydına yazıldı mı"
AUDIT=$(curl -s -m 10 -H "Authorization: Bearer $TOKEN" "$API/api/admin/audit?limit=5")
AUDIT_ACTION=$(echo "$AUDIT" | J "print(d['items'][0]['action'])")
AUDIT_TARGET=$(echo "$AUDIT" | J "print(d['items'][0]['targetId'])")
echo "   son işlem: $AUDIT_ACTION → $AUDIT_TARGET"

echo "== 6) 3D Secure akışı (simülatör sağlayıcı): sipariş → 3DS başlatma → banka dönüşü → onay"
# Kendi müşterimizi açarız (tohumdan bağımsız), siparişi 3DS akışından geçiririz (Faz 2.3).
CUST_EMAIL="smoke.customer.$(date +%s)@delivery-plus.test"
for i in 1 2 3; do
  CUST=$(curl -s -m 10 -X POST $API/api/auth/register -H "Content-Type: application/json" \
    -d "{\"email\":\"$CUST_EMAIL\",\"password\":\"Customer-Pass-123\",\"fullName\":\"Duman Müşteri\",\"role\":\"CUSTOMER\"}")
  CUST_TOKEN=$(echo "$CUST" | J "print(d['accessToken'])" 2>/dev/null) || true
  [ -n "$CUST_TOKEN" ] && break
  sleep 30
done
[ -n "$CUST_TOKEN" ] || { echo "HATA: müşteri kaydı yapılamadı"; exit 1; }
# Restoran OPEN olmalı (kapalı restoran sipariş almaz, #286)
curl -s -m 10 -X PATCH $API/api/restaurants/$REST_ID/status -H "Authorization: Bearer $OWNER_TOKEN" -H "Content-Type: application/json" \
  -d '{"status":"OPEN"}' > /dev/null

# Profil adresi (sipariş varsayılanı) ve menü
curl -s -m 10 -X PATCH $API/api/users/me -H "Authorization: Bearer $CUST_TOKEN" -H "Content-Type: application/json" \
  -d "{\"address\":\"Duman Cad. 3DS No: 1\"}" > /dev/null
MENU=$(curl -s -m 10 "$API/api/menus/restaurants/$REST_ID/menu")
ITEM_ID=$(echo "$MENU" | J "print(d['items'][0]['id'])" 2>/dev/null) || true
[ -n "$ITEM_ID" ] || { echo "HATA: onaylı restoranda satıştaki ürün yok"; exit 1; }
CART=$(curl -s -m 10 -X POST $API/api/cart/items -H "Authorization: Bearer $CUST_TOKEN" -H "Content-Type: application/json" \
  -d "{\"menuItemId\":\"$ITEM_ID\",\"quantity\":1}")
ORDER=$(curl -s -m 10 -X POST $API/api/orders -H "Authorization: Bearer $CUST_TOKEN" -H "Content-Type: application/json" \
  -H "Idempotency-Key: smoke-3ds-$(date +%s)" -d "{\"deliveryAddress\":\"Duman Cad. 3DS No: 1\",\"deliveryNotes\":\"duman 3DS\"}")
ORDER_ID=$(echo "$ORDER" | J "print(d['id'])" 2>/dev/null) || true
[ -n "$ORDER_ID" ] || { echo "HATA: sipariş açılamadı: $(echo "$ORDER" | head -c 300)"; exit 1; }
PAYMENT=$(curl -s -m 10 -X POST $API/api/payments -H "Authorization: Bearer $CUST_TOKEN" -H "Content-Type: application/json" \
  -d "{\"orderId\":\"$ORDER_ID\"}")
PAYMENT_ID=$(echo "$PAYMENT" | J "print(d['id'])" 2>/dev/null) || true
[ -n "$PAYMENT_ID" ] || { echo "HATA: ödeme açılamadı: $(echo "$PAYMENT" | head -c 300)"; exit 1; }
THREEDS=$(curl -s -m 10 -X POST $API/api/payments/$PAYMENT_ID/3ds/initialize -H "Authorization: Bearer $CUST_TOKEN")
HTML=$(echo "$THREEDS" | J "import base64; print(base64.b64decode(d['threeDSHtmlContent']).decode()[:40])" 2>/dev/null) || true
echo "   3DS başlatıldı: $(echo "$HTML" | head -c 30)..."
[ -n "$HTML" ] || { echo "HATA: 3DS başlatılamadı: $(echo "$THREEDS" | head -c 400)"; exit 1; }
CALLBACK=$(curl -s -m 10 -X POST "$API/api/payments/iyzico/callback?paymentId=$PAYMENT_ID")
CALLBACK_STATUS=$(echo "$CALLBACK" | J "print(d['status'])")
echo "   banka dönüşü: $CALLBACK_STATUS"
[ "$CALLBACK_STATUS" = "COMPLETED" ] || { echo "HATA: 3DS sonrası ödeme COMPLETED değil: $CALLBACK"; exit 1; }
ORDER_AFTER=$(curl -s -m 10 -H "Authorization: Bearer $CUST_TOKEN" "$API/api/orders/$ORDER_ID")
ORDER_STATUS=$(echo "$ORDER_AFTER" | J "print(d['status'])")
echo "   sipariş durumu: $ORDER_STATUS"
[ "$ORDER_STATUS" = "CONFIRMED" ] || { echo "HATA: sipariş CONFIRMED değil"; exit 1; }

echo
echo "TÜM ADIMLAR GEÇTİ ✓"
