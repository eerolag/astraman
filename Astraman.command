#!/bin/zsh
set -eu
cd -- "${0:A:h}"
url=http://127.0.0.1:5187/
if /usr/bin/curl --noproxy '*' -fsS --max-time 2 "${url}api/status" 2>/dev/null | /usr/bin/grep -q '"gpt":'; then
  exec /usr/bin/open "$url"
fi
if ! command -v npm >/dev/null 2>&1 && [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  set +u
  source "$HOME/.nvm/nvm.sh"
  set -u
fi
if ! command -v npm >/dev/null 2>&1; then
  print "Tarvitset Node.js 24.11:n tai uudemman. Katso README.md."
  exit 1
fi
if [[ ! -x node_modules/.bin/vite || ! -f node_modules/ws/package.json || ! -f node_modules/@strudel/draw/package.json ]]; then
  npm ci
fi
exec npm run dev -- --open
