#!/bin/sh
# Браузер с потолком памяти на все его процессы (страница, видеокарта, служебные): так ведёт себя телефон — при превышении вкладку закрывает система.
# Потолок — переменная GAME_MEM (например 900M). Используется из tools/check/phone.mjs.
exec systemd-run --user --scope -q -p MemoryMax="${GAME_MEM:-900M}" -p MemorySwapMax=0 "${CHROME_REAL:-/usr/bin/google-chrome}" "$@"
