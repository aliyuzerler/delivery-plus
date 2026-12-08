#!/usr/bin/env python3
"""Test dosyalarındaki Mısır telefon numaralarını Türk karşılıklarına çevirir.

Her iki ulusal sayı da 10 hane: Mısır 1+operatör+8, Türkiye 5XX+7. Eşleme (deterministik):
  1 0X+8 → 532+7 (Turkcell), 1 1X+8 → 542+7 (Vodafone), 1 2X+8 → 552+7, 1 5X+8 → 501+7 (TT)
Kapsanan biçimler: E.164 (+201012345678 → +905321234567), yerel (01012345678 → 05321234567),
çıplak ulusal (1012345678 → 5321234567). Abonenin son hanesi düşer (sayı zaten sentetiktir).
Kullanım: python3 scripts-dev/convert-phones.py <dosya...>  (backend kökünden)
"""
import re
import sys
from pathlib import Path

# Mısır operatör hanesi → Türkiye 5XX öneki (başındaki 5 dahil)
NETWORK_MAP = {'0': '532', '1': '542', '2': '552', '5': '501'}

# Ulusal çekirdek: 1 + operatör + 8 hane. Yeni değer: 5XX + ilk 7 hane.
CORE = re.compile(r'1([0125])(\d{7})\d')
E164 = re.compile(r'\+20' + CORE.pattern)
LOCAL = re.compile(r'\b0' + CORE.pattern)


def core_to_tr(m: re.Match) -> str:
    network = NETWORK_MAP.get(m.group(1))
    return network + m.group(2) if network else m.group(0)


def convert(text: str) -> str:
    text = E164.sub(lambda m: '+90' + core_to_tr(m), text)
    text = LOCAL.sub(lambda m: '0' + core_to_tr(m), text)
    text = CORE.sub(core_to_tr, text)
    return text


def main() -> None:
    for arg in sys.argv[1:]:
        path = Path(arg)
        before = path.read_text()
        after = convert(before)
        if after != before:
            path.write_text(after)
            print(f'{arg}: güncellendi')
        else:
            print(f'{arg}: değişiklik yok')


if __name__ == '__main__':
    main()
