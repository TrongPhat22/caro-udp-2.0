#!/bin/bash
cd "$(dirname "$0")"
echo '==== CARO UDP 2.0: Mac LAN Host ===='
echo 'Sau khi khoi dong, mo http://127.0.0.1:3001'
echo 'Lay IP Wi-Fi Mac: ipconfig getifaddr en0'
if ! command -v node >/dev/null 2>&1; then
  echo 'Can cai Node.js truoc: https://nodejs.org/'
  read -r -p 'Nhan Enter de ket thuc...'
  exit 1
fi
npm run host
