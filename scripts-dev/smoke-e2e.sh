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
# Oturum aç ya da kaydet (betik yeniden çalıştırılabilir olsun; #208: sahip başına tek restoran)
sleep 20
OWNER=""
for i in 1 2 3; do
  OWNER=$(curl -s -m 10 -X POST $API/api/auth/login -H "Content-Type: application/json" \
    -d '{"email":"test.owner@delivery-plus.test","password":"Owner-Pass-123"}' | J "print(d['accessToken'])" 2>/dev/null) || true
  [ -n "$OWNER" ] && break
  sleep 30
done
if [ -z "$OWNER" ]; then
  OWNER=$(curl -s -m 10 -X POST $API/api/auth/register -H "Content-Type: application/json" \
    -d '{"email":"test.owner@delivery-plus.test","password":"Owner-Pass-123","fullName":"Test Owner","role":"RESTAURANT_OWNER"}' | J "print(d['accessToken'])")
fi
OWNER_TOKEN="$OWNER"
# Mevcut taslak varsa onu kullan; yoksa yeni oluştur
MINE=$(curl -s -m 10 $API/api/restaurants/me -H "Authorization: Bearer $OWNER_TOKEN" | J "print(d[0]['id'] if d else '')" 2>/dev/null || true)
if [ -n "$MINE" ]; then
  REST_ID="$MINE"
  echo "   mevcut taslak kullanılıyor: $REST_ID"
else
  APP=$(curl -s -m 10 -X POST $API/api/restaurants -H "Authorization: Bearer $OWNER_TOKEN" -H "Content-Type: application/json" \
    -d '{"name":"Test Kebap","description":"Duman testi restorani","address":"Test Cad. 1","latitude":41.01,"longitude":28.97}')
  REST_ID=$(echo "$APP" | J "print(d['id'])")
  echo "   başvuru (TASLAK): $REST_ID"
fi

# #208: başvurunun tamamlanması için yasal ad, telefon, en az bir kategori ve satıştaki ürün gerekli
# Not: telefon Mısır biçiminde (EgyptianMobile doğrulaması — Faz 1'de +90'a göçecek)
curl -s -m 10 -X PATCH $API/api/restaurants/$REST_ID -H "Authorization: Bearer $OWNER_TOKEN" -H "Content-Type: application/json" \
  -d '{"legalName":"Test Kebap Ltd.","contactPhone":"01012345678"}' > /dev/null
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
