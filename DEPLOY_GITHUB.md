# Plan: subir los cambios locales a GitHub y a Google AI Studio

Situación actual:

- App pública: `https://campo-parrilla-arica.ai.studio/`.
- Gemini: key inyectada y funcionando (verificado con `/api/ai/recommend`).
- El despliegue público todavía corre **código anterior** (`/api/health` sin
  `mercadopago`/`ai`, `min_order: 1`,_endpoint de pago manual ausente).
- Este workspace tiene los arreglos, pero **no es un repositorio git** y no hay
  `git` instalado en la máquina local.
- Los secretos están en `.env.local` (ignorado por git). **Nunca subir ese archivo.**

## 0. Preparar la máquina (una sola vez)

```bash
sudo apt update
sudo apt install -y git gh
gh auth login            #HTTPS → GitHub.com → navegador
git config --global user.name "TU_NOMBRE"
git config --global user.email "TU_EMAIL"
```

Si no quieres usar `gh`, genera un Personal Access Token con permiso `repo` y
usa `https://<TOKEN>@github.com/<USUARIO>/<REPO>.git` como remote (o configura
`git credential-store`).

## 1. Versionar el workspace local

```bash
cd /home/remi/proyectos/campo-parrilla
git init -b main
git add .
git status --short        # revisar: NO debe aparecer .env.local ni campo.db
git commit -m "fix: backend listo para produccion (idempotencia MP, seed once, pago manual, config)"
```

Verificar antes de confirmar que `.gitignore` excluye:

- `.env.local`, `.env`
- `campo.db`, `campo.db-wal`
- `node_modules/`, `dist/`

Si el repo de GitHub ya existe y tiene historial:

```bash
git remote add origin https://github.com/<USUARIO>/<REPO>.git
git pull origin main --allow-unrelated-histories   # solo si el repo no está vacío
git push -u origin main
```

Si AI Studio ya generó commits en ese repo, resolver conflictos dejando la
versión local de los archivos modificados (`--ours` en los paths en conflicto)
y luego hacer commit + push.

## 2. Llevar los cambios a AI Studio

En AI Studio Build, abrir la app → **⚙️ Settings → pestaña GitHub**:

- Si el repo ya está enlazado: revisar el estado. Si dice *AI Studio Changes
  Ready*, hacer **Push Changes** primero para no perder cambios del editor.
- Luego hacer **Pull Changes** para traer los commits locales.
- Si hay conflicto, usar el diálogo *Resolve conflicts* y elegir la versión de
  GitHub para los archivos que editamos en local (`server.ts`, `src/server/*`,
  `src/types.ts`, `src/components/AdminPanel.tsx`, `package.json`,
  `package-lock.json`, `.gitignore`, `README.md`, `DEPLOY_GITHUB.md`).

Alternativamente, si la app aún no está enlazada: **+ → Import from GitHub**,
seleccionar el repo y, cuando aparezca *Sync to GitHub*, usar **Force push** para
establecer la línea base.

## 3. Configurar secretos/variables en AI Studio

En **Secrets** (o Variables de entorno del despliegue):

| Variable | Valor |
|---|---|
| `GEMINI_API_KEY` | La que ya está cargada; no tocar. |
| `MIN_ORDER` | `15000` (el código además fuerza un piso de 15000). |
| `DELIVERY_FEE` | `3500` |
| `WHATSAPP_NUMBER` | `56934526505` |
| `JWT_SECRET`, `ADMIN_USER`, `ADMIN_PASS` / `ADMIN_PASS_HASH` | Los generados; están en `.env.local`, no en el repo. |
| `PUBLIC_URL` | `https://campoyparrilla.cl` cuando el dominio apunte a la app. |
| `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET` | Los carga el cliente; aún vacíos. |

## 4. Republicar y verificar

1. En AI Studio: **Publish** → publicar de nuevo (misma URL `.ai.studio`).
2. Verificar desde cualquier navegador / `curl`:

```bash
curl -s https://campo-parrilla-arica.ai.studio/api/health
# {"ok":true,"db":true,"mercadopago":false,"ai":true}

curl -s https://campo-parrilla-arica.ai.studio/api/config
# "min_order":15000, "ai_enabled":true, "whatsapp_number":"56934526505"

curl -s -o /dev/null -w '%{http_code}\n' -X PUT \
  https://campo-parrilla-arica.ai.studio/api/admin/orders/1/payment-status \
  -H 'Content-Type: application/json' -d '{"payment_status":"pagado"}'
# 401 (endpoint nuevo: exige sesión). Si da 404, AI Studio sigue con código viejo.
```

3. Login en `/admin` con las credenciales generadas; probar «Marcar pagado».
4. Probar el asistente (consume un poco de cuota de Gemini).

## 5. Dominio y Mercado Pago (cuando el cliente esté listo)

- `campoyparrilla.cl` hoy no apunta a la app (muestra un placeholder de
  Freehost). Configurar DNS/proxy en Cloudflare hacia el despliegue y el
  redirect de `www` → dominio canónico.
- Cargar los dos secretos de MP en AI Studio y republicar. El webhook queda en
  `https://campoyparrilla.cl/api/mercadopago/webhook`.

## Notas de seguridad

- Repo público: **no subir** `.env.local`, tokens, hashes ni `campo.db`.
- AI Studio inyecta la key de Gemini como secreto server-side; no ponerla en
  el código.
- Si el repo es público, activar GitHub Secret Scanning y no guardar tokens en
  el remote: usar `gh auth` o un credential helper.
