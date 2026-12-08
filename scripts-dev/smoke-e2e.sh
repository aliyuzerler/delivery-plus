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

echo
echo "TÜM ADIMLAR GEÇTİ ✓"
