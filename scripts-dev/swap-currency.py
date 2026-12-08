#!/usr/bin/env python3
"""Para birimi göçü: EGP literalleri TRY'ye, tip konumları shared Currency'ye.

- Kod dosyalarında: değer konumu 'EGP' → CURRENCY, tip konumu → Currency (import ekler)
- Spec/e2e dosyalarında: 'EGP' → 'TRY' (literal beklenen değerler)
- Yorum metinleri: EGP → TRY, piasters → kuruş

Kullanım: python3 scripts-dev/swap-currency.py  (backend kökünden)
"""
import re
from pathlib import Path

CODE_SWAPS = {
    'services/order-service/src/services/orders.service.ts': [
        ("  currency: 'EGP';", "  currency: Currency;"),
        ("return { subtotalAmount, deliveryFee, totalAmount, currency: 'EGP' };",
         "return { subtotalAmount, deliveryFee, totalAmount, currency: CURRENCY };"),
        ("timezone: 'Africa/Cairo', currency: 'EGP'", "timezone: 'Europe/Istanbul', currency: CURRENCY"),
    ],
    'services/delivery-service/src/services/earnings.service.ts': [
        ("  currency: 'EGP';", "  currency: Currency;"),
        ("      currency: 'EGP',", "      currency: CURRENCY,"),
        ("currency: 'EGP'; pending: string; available: string; balance: string }>",
         "currency: Currency; pending: string; available: string; balance: string }>"),
        ("return { currency: 'EGP', ...(await this.ledger.totals(driverId)) };",
         "return { currency: CURRENCY, ...(await this.ledger.totals(driverId)) };"),
    ],
    'services/delivery-service/src/controllers/internal-drivers.controller.ts': [
        ("currency: 'EGP'; pending: string; available: string; balance: string }",
         "currency: Currency; pending: string; available: string; balance: string }"),
    ],
    'services/driver-service/src/common/staff-lookups.client.ts': [
        ("currency: 'EGP'; pending: string; available: string; balance: string }",
         "currency: Currency; pending: string; available: string; balance: string }"),
    ],
    'services/payment-service/src/repositories/payments.repository.ts': [
        ("currency: 'EGP',", "currency: CURRENCY,"),
    ],
    'services/notification-service/src/services/notifications.service.ts': [
        ("We refunded EGP ${amount}", "We refunded TRY ${amount}"),
        ("currency: 'EGP' }", "currency: CURRENCY }"),
    ],
    'services/api-gateway/src/public-openapi.ts': [
        ("enum: ['EGP']", "enum: ['TRY']"),
        ("example: 'EGP'", "example: 'TRY'"),
    ],
}


def add_shared_import(text: str) -> str:
    """Kullanılan CURRENCY/Currency sembollerini shared import'una ekler."""
    m = re.search(r"import \{([^}]*?)\} from '@food-delivery/shared';", text)
    parts = [p.strip() for p in m.group(1).split(',') if p.strip()] if m else []
    for sym in ('CURRENCY', 'Currency'):
        if sym in text and sym not in parts:
            parts.append(sym)
    if not parts:
        return text
    new_import = "import { " + ', '.join(parts) + " } from '@food-delivery/shared';"
    if m:
        text = text.replace(m.group(0), new_import)
    else:
        lines = text.split('\n')
        for i, line in enumerate(lines):
            if line.startswith('import'):
                lines.insert(i, new_import)
                break
        text = '\n'.join(lines)
    return text


def main() -> None:
    # 1) Kod dosyaları
    for path, swaps in CODE_SWAPS.items():
        p = Path(path)
        text = p.read_text()
        for old, new in swaps:
            if old not in text:
                print(f'  UYARI {path}: {old[:48]!r} bulunamadı')
                continue
            text = text.replace(old, new)
        p.write_text(add_shared_import(text))
        print(f'{path}: kod takası tamam')

    # 2) Kalan 'EGP' literalleri (spec'ler, e2e, tohum) ve yorum metinleri
    targets = list(Path('services').rglob('*.ts')) + list(Path('scripts').rglob('*.ts'))
    for p in targets:
        if 'node_modules' in str(p) or 'migrations/' in str(p):
            continue
        text = p.read_text()
        new = text.replace("'EGP'", "'TRY'").replace('"EGP"', '"TRY"')
        new = re.sub(r'\bEGP\b', 'TRY', new)  # yorumlar ve şablon metinleri
        new = new.replace('piasters', 'kuruş').replace('Egyptian pounds', 'Turkish lira')
        if new != text:
            p.write_text(new)
            print(f'{p}: EGP→TRY (spec/yorum)')


if __name__ == '__main__':
    main()
