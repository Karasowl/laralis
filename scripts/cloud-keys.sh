#!/usr/bin/env bash
# Reúne las llaves del entorno "Laralis completo" de la nube y las deja en el portapapeles.
# Nunca las muestra ni las guarda. Se corre en la computadora de Ismael.
# Detalles: docs/ENTORNO-NUBE.md.
set -euo pipefail
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")/../apps/dental"

work=$(mktemp -d)
trap 'rm -rf "$work"; wl-copy --clear' EXIT
stop() { echo "$1"; exit 1; }
vercel() { npx --yes vercel@latest "$@" --cwd "$work" >/dev/null 2>"$work/error" || { cat "$work/error"; exit 1; }; }

# KDE Connect y ClipCascade mandan lo que se copia a otros equipos.
if [[ -n $(kdeconnect-cli -a --id-only 2>/dev/null) ]] || pgrep -f 'ClipCascade.*(main|client)' >/dev/null; then
  stop "Tu portapapeles se está compartiendo con otro equipo. Apaga KDE Connect y ClipCascade y vuelve a correr esto."
fi

echo "La nube solo podrá escribirle a este teléfono y a este correo. A nadie más."
read -rp "Tu WhatsApp con lada, por ejemplo +525512345678: " phone
read -rp "Tu correo: " email

echo "Leyendo las llaves de producción en Vercel..."
vercel link --yes --scope avanxia-labs --project laralis
vercel env pull "$work/production.env" --environment production --yes

for name in AI_LLM_PROVIDER AI_STT_PROVIDER AI_TTS_PROVIDER DEEPGRAM_API_KEY RESEND_API_KEY EMAIL_FROM \
  EMAIL_FROM_NAME TWILIO_ACCOUNT_SID TWILIO_AUTH_TOKEN TWILIO_PHONE_NUMBER; do
  line=$(grep -m1 "^$name=" "$work/production.env" || true)
  # Vercel no entrega las llaves marcadas como Sensitive: llegan vacías o con ese texto.
  case ${line#*=} in
    '' | '""' | *'[SENSITIVE]'*) stop "Vercel no deja leer $name. No se copió ni se creó nada." ;;
  esac
  echo "LARALIS_REAL_$line" >>"$work/cloud.env"
done
echo "LARALIS_REAL_RECIPIENTS=$email,$phone" >>"$work/cloud.env"

# La de OpenRouter está así en Vercel. Se usa la del llavero de esta computadora.
openrouter=$(secret-tool lookup service claude-api cuenta openrouter) || stop "Falta la llave de OpenRouter en el llavero."
echo "LARALIS_REAL_OPENROUTER_API_KEY=$openrouter" >>"$work/cloud.env"

echo "Creando en Convex la llave de producción para la nube..."
deploy_key=$(npx convex deployment token create "nube-$(date +%Y%m%d-%H%M%S)" --deployment prod 2>"$work/error") ||
  { cat "$work/error"; exit 1; }
[[ $deploy_key == prod:* ]] || stop "Convex no devolvió una llave de producción."
echo "LARALIS_REAL_CONVEX_DEPLOY_KEY=\"$deploy_key\"" >>"$work/cloud.env"

wl-copy --sensitive --type text/plain <"$work/cloud.env"
echo
echo "Listo. En el portapapeles van estas variables:"
cut -d= -f1 "$work/cloud.env" | sed 's/^/  /'
echo
read -rp "Pégalas en el entorno de cada cuenta. Al terminar, da Enter aquí y limpio el portapapeles. "
