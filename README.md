<div align="center">

# Vellura

**Cover letters grounded in your actual work.**  
*Cartas de presentación basadas en tu experiencia real.*

[Live Demo](https://vellura-ai.vercel.app) · [English](#english) · [Español](#espanol)

</div>

<br />

<p align="center">
  <img src="docs/screenshots/landing.png" alt="Vellura landing page showing the editorial paper and ink design" width="100%" />
</p>

---

<a id="english"></a>

## English

Vellura is a web application for writing, editing, archiving, and exporting tailored cover letters. You store your base resume once, paste a target job posting, stream a tailored draft onto an editable paper sheet, keep a versioned archive of every application, and export clean A4 PDFs.

The interface follows an editorial paper-and-ink design (`Newsreader`, `Plus Jakarta Sans`, `IBM Plex Mono`) built around readability rather than chat bubbles. Even when you switch the desk to **Dark Ink** mode, the letter itself stays on archival off-white paper so you review and edit it closer to how a recruiter reads it.

---

### Screens & Workflow

#### 1. Drafting Workspace (`/dashboard`)

Paste a job description, pick the output language and tone, and choose between **Fast** and **Thorough** writing modes (or open the engine drawer to pick a specific BYOK model). As the draft streams in, you can stop generation at any point, edit the manuscript directly on the sheet with automatic versioned saving, trigger focused rewrites (*shorter*, *more direct*, *rewrite*), inspect previous revisions, copy the text, or export an A4 PDF.

| Light Paper Desk | Dark Ink Desk (archival paper preserved) |
| :---: | :---: |
| ![Vellura drafting workspace in light mode](docs/screenshots/workspace.png) | ![Vellura drafting workspace in dark mode](docs/screenshots/workspace-dark.png) |

#### 2. Applications Archive (`/dashboard/history`)

Every completed letter is saved alongside the company, role title, original job posting, language, and model used. You can search across company names, job titles, or letter text, adjust page size (`6`, `12`, `24`), open any saved letter to read or edit its revisions, export directly to PDF, or send the original job posting back into the workspace in an isolated draft without overwriting your current work.

![Vellura saved applications history](docs/screenshots/history.png)

#### 3. Settings, Resume Parsing & BYOK (`/dashboard/settings`)

Manage your base resume, UI and letter languages (English, Spanish, French, Portuguese), theme preference, account security (including self-service account deletion), and optional personal API keys.

Uploading a resume supports **PDF**, **DOCX**, **TXT**, and **MD** files up to 12 MB. Text is extracted locally (`unpdf` / `mammoth`) and structured through the active model cascade. For scanned or sparse-text PDFs, Vellura routes the file to multimodal-capable models first; if every AI provider is unavailable, it falls back to a local Markdown formatter so uploads never fail silently.

![Vellura settings and resume editor](docs/screenshots/settings.png)

---

### How It Works Under the Hood

#### Model Routing & Live Catalog
- **Platform cascade (free tier):** Standard mode gives each account **5 free letters per day** (resetting at `00:00 UTC`). By default, platform requests try **Google AI Studio** first, then **Groq**, then **OpenRouter** (`openrouter/free`). This order and the default speed/reasoning models can be overridden via environment variables without changing code.
- **Live discovery & circuit breaker:** `/api/models` discovers active models from configured providers and caches snapshots per provider. A process-local `ModelHealthTracker` temporarily cools down models returning `429`, `503`, timeouts, or retired `404`/`410` responses, and invalidates the provider catalog on retirement.
- **Standard vs. Expert separation:** Standard mode uses platform credentials only, so a user's personal API key is never billed at the same time as a daily free credit. Switching to a provider configured with your own key in Expert mode bypasses the platform daily limit.

#### Supported BYOK Providers

| Provider | Authentication | Notes |
| --- | --- | --- |
| **Google AI Studio** | API key | Gemini & Gemma models |
| **Google Vertex AI** | Express API key or Service Account JSON | RS256 JWT exchange against Google OAuth2; supports `global` and regional endpoints |
| **OpenAI** | API key | Live account model discovery |
| **Anthropic Claude** | API key | Live account model discovery |
| **OpenRouter** | API key | Access to hosted free and paid models |
| **Groq** | API key | Low-latency inference |
| **DeepSeek** | API key | Chat & Reasoner models |
| **NVIDIA NIM** | API key | Hosted open and frontier catalog |
| **Mistral AI** | API key | Live account model discovery |
| **xAI Grok** | API key | Live account model discovery |
| **Custom OpenAI-compatible** | Public HTTPS base URL + API key | Built-in presets for Cerebras, Together AI, Fireworks AI, Perplexity, Hugging Face, and SambaNova |

#### Document Revisions & PDF Export
- **Compare-and-swap revisions:** Manual edits on `LetterSheet` are saved through `save_document_revision` with optimistic concurrency (`expectedRevision`), storing every snapshot in `document_revisions` without consuming generation quota.
- **Editorial A4 PDF export (`lib/pdf.ts`):** Uses `jsPDF` with Type 1 serif typography, automatic multi-page pagination, bold/bullet/heading parsing, signature-block preservation, and WinAnsi punctuation normalization that keeps Latin-1 accents (`á é í ó ú ñ ç ü à ê ô ã õ`) intact.

---

### Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 16 (App Router, Server Components, Server Actions) |
| UI & Styling | React 19, Tailwind CSS v4, Base UI (`@base-ui/react`) via shadcn, Lucide icons, `next-themes`, Sonner |
| Language | TypeScript 5 (`strict: true`) |
| Database & Auth | Supabase (PostgreSQL, SSR Auth, Row Level Security, PL/pgSQL RPCs) |
| AI SDK | Vercel AI SDK 7 (`ai`, `@ai-sdk/google`, `@ai-sdk/openai`, `@ai-sdk/anthropic`) |
| Document I/O | `unpdf` (PDF parsing), `mammoth` (DOCX parsing), `jspdf` (A4 PDF export), `react-markdown` |

---

### Project Structure

```text
app/
  page.tsx                     # Editorial landing page
  login/ & auth/               # Sign-in, OAuth callback, email confirmation
  dashboard/                   # Workspace (/dashboard), history, settings
  api/
    generate/route.ts          # Streaming letter generation + atomic persistence
    models/route.ts            # Live provider catalog & BYOK status
    parse-resume/route.ts      # PDF/DOCX/TXT extraction + AI/local structuring
  actions/                     # Server Actions (auth, documents, profile)
  ui-preview/                  # Development-only fixture workbench (404 in prod)
components/
  landing/ auth/ dashboard/    # Feature components (LetterSheet, ModelSelectionDrawer, etc.)
  providers/ ui/               # Context providers & Base UI / shadcn primitives
lib/
  pdf.ts                       # A4 editorial PDF export engine
utils/
  ai-models.ts                 # Provider definitions & fallback metadata
  ai-providers.ts              # Server-side model resolution
  model-catalog.ts             # Cached provider discovery
  model-discovery.ts           # Model ranking & circuit breaker
  byok.ts & crypto.ts          # AES-256-GCM credential envelope
  vertex-config.ts             # Vertex AI Express & Service Account OAuth2
  custom-api-transport.ts      # DNS-pinned HTTPS transport for custom endpoints
  document-revisions.ts        # Revision validation & helpers
  workspace-draft.ts           # Isolated sessionStorage workspace drafts
  i18n/                        # English, Spanish, French, Portuguese dictionaries
supabase/
  schema.sql                   # Complete schema for fresh installations
  migration_*.sql              # Ordered upgrade migrations for existing DBs
tests/                         # 22 Node test files (141 tests, zero external credentials)
```

---

### Local Setup

#### Requirements
- Node.js **22.18+** (tested on Node 24; needed for native TypeScript stripping in `npm test`)
- A Supabase project
- At least one platform AI key (Google AI Studio, Groq, or OpenRouter)

#### 1. Install dependencies

```bash
git clone https://github.com/Nattitor/vellura.git
cd vellura
npm install
```

#### 2. Configure `.env.local`

Create a `.env.local` file in the project root:

```env
# Supabase (required)
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key

# Platform AI providers (configure at least one; Google is primary by default)
GOOGLE_GENERATIVE_AI_API_KEY=your-google-ai-studio-key
GROQ_API_KEY=gsk_...
OPENROUTER_API_KEY=sk-or-...

# BYOK encryption master key (required for saving user API keys)
# Generate with: openssl rand -base64 32
BYOK_ENCRYPTION_KEY=your-32-byte-base64-key

# Canonical site URL (required in production for auth redirects and metadata)
NEXT_PUBLIC_SITE_URL=https://your-app.vercel.app

# Optional platform routing overrides (no code changes needed)
# PLATFORM_PRIMARY_PROVIDER=google
# PLATFORM_SPEED_MODELS=google:gemini-4-hydrogen,groq:llama-3.3-70b-versatile,openrouter:openrouter/free
# PLATFORM_REASONING_MODELS=google:gemma-4-31b-it,groq:openai/gpt-oss-120b,openrouter:google/gemma-4-31b-it:free
```

Never add `SUPABASE_SERVICE_ROLE_KEY` to your app runtime environment. It is only used if you run the one-time legacy encryption script (`scripts/migrate-byok-encryption.mjs`).

#### 3. Initialize the database

Open **Supabase Dashboard → SQL Editor**:

- **Fresh database:** Run **only** `supabase/schema.sql`. Do not run the `migration_*.sql` files afterwards.
- **Upgrading an existing database:** Apply the migrations in this exact order:
  1. `supabase/migration_updated_at.sql` *(only if `profiles.updated_at` does not exist yet)*
  2. `supabase/migration_security_and_onboarding.sql`
  3. `supabase/migration_document_revisions.sql` *(always run last)*

#### 4. Run locally

```bash
npm run dev
```

Open `http://localhost:3000`. In development mode you can also inspect the main authenticated screens with fixture data (no Supabase session or API calls required) at `http://localhost:3000/ui-preview`. That route returns `404` in production.

#### 5. Deploy to Vercel

1. Push the repository to GitHub and import it in Vercel.
2. Add the environment variables from step 2 under **Project Settings → Environment Variables**.
3. In **Supabase Dashboard → Authentication → URL Configuration**, set **Site URL** to your production domain and add `https://your-app.vercel.app/**` to **Redirect URLs**.
4. Redeploy.

---

### Tests & Verification

```bash
npm test                     # 141 unit & integration tests across 22 files
npx --no-install tsc --noEmit
npm run lint
npm run build
```

The test suite uses synthetic Web Streams, mock AI SDK models, and fake persistence clients, so `npm test` runs offline with no Supabase or AI credentials. It covers request validation, provider fallback, stream cancellation and backpressure, atomic persistence guarantees, revision conflicts, BYOK encryption, custom API SSRF/DNS pinning, PDF export normalization, theme accessibility, and i18n copy parity.

---

### Security Architecture

- **Row Level Security & locked RPCs:** `profiles`, `documents`, and `document_revisions` enforce `auth.uid()` isolation. Direct `INSERT` and `UPDATE` privileges on `documents` are revoked from `authenticated` so all document creation and editing goes through `consume_limit_and_save_document` and `save_document_revision`.
- **Server-side quota boundary:** The `protect_profile_quota_columns` trigger blocks direct client updates to `daily_limit` and `last_generation_date`. Inside `consume_limit_and_save_document`, the profile row is locked (`FOR UPDATE`), BYOK exemption is verified against encrypted credentials stored on the server, and quota decrement + document insert + initial revision run in one transaction. Failed or aborted streams never consume quota.
- **Encrypted BYOK at rest:** User credentials are encrypted with **AES-256-GCM** in a versioned envelope (`v1:<iv>:<authTag>:<ciphertext>`). The browser only receives the list of configured providers (plus non-secret display fields such as a custom base URL or Vertex project/region).
- **SSRF protection on Custom APIs:** `utils/custom-api-transport.ts` requires public HTTPS origins, rejects private/loopback/link-local IPv4 and IPv6 subnets, pins the validated IP directly to the TLS socket to prevent DNS rebinding, blocks HTTP redirects and cookies, and bounds both request and decompressed response sizes.
- **Self-service account deletion:** Users can permanently remove their documents, profile, and `auth.users` record via the `delete_own_account` RPC from Settings.

---
---

<a id="espanol"></a>

## Español

Vellura es una aplicación web para redactar, editar, archivar y exportar cartas de presentación adaptadas a cada vacante. Guardas tu currículum base una sola vez, pegas la descripción del puesto, recibes el borrador en tiempo real sobre una hoja editable, conservas el historial de versiones de cada postulación y exportas el resultado en PDF formato A4.

La interfaz sigue una estética editorial de papel y tinta (`Newsreader`, `Plus Jakarta Sans`, `IBM Plex Mono`) pensada para leer y corregir textos largos con calma. Incluso al activar el modo **Tinta oscura**, la carta permanece sobre papel claro de archivo para revisarla en condiciones parecidas a las que verá quien revise tu postulación.

---

### Pantallas y flujo de uso

#### 1. Espacio de redacción (`/dashboard`)

Pega la oferta laboral, selecciona el idioma de salida y el tono, y elige entre el modo **Rápido** o **Detallado** (o abre las opciones de motor para elegir un modelo específico con tu propia clave API). Mientras se genera el texto puedes detener el envío en cualquier momento, editar cada frase directamente sobre la hoja con autoguardado por versiones, pedir ajustes rápidos (*Más breve*, *Más directa*, *Reescribir*), consultar revisiones anteriores, copiar el texto o exportar a PDF A4.

| Escritorio Papel claro | Escritorio Tinta oscura (mantiene la hoja clara) |
| :---: | :---: |
| ![Espacio de redacción de Vellura en modo claro](docs/screenshots/workspace.png) | ![Espacio de redacción de Vellura en modo oscuro](docs/screenshots/workspace-dark.png) |

#### 2. Historial de postulaciones (`/dashboard/history`)

Cada carta completada se guarda junto con la empresa, el puesto, la descripción original de la oferta, el idioma y el modelo utilizado. Desde el archivo puedes buscar por empresa, cargo o contenido, elegir cuántos registros ver por página (`6`, `12`, `24`), abrir una carta para consultar o restaurar versiones, descargar el PDF o reutilizar la oferta en el espacio de trabajo dentro de un borrador aislado sin sobrescribir lo que estabas redactando.

![Historial de postulaciones guardadas en Vellura](docs/screenshots/history.png)

#### 3. Ajustes, lectura de currículum y BYOK (`/dashboard/settings`)

Administra tu currículum base, los idiomas de interfaz y de redacción (español, inglés, francés y portugués), la apariencia, la seguridad de la cuenta (incluida la eliminación definitiva de la cuenta y sus datos) y las claves API personales opcionales.

Al subir un currículum se aceptan archivos **PDF**, **DOCX**, **TXT** y **MD** de hasta 12 MB. El servidor extrae el texto localmente (`unpdf` / `mammoth`) y lo estructura con la cascada de modelos activa. Si el PDF tiene muy poco texto o proviene de un escaneo, prioriza modelos multimodales; si ningún proveedor responde, aplica un formateador Markdown local para que la carga no falle.

![Ajustes y editor de currículum en Vellura](docs/screenshots/settings.png)

---

### Cómo funciona por dentro

#### Enrutamiento de modelos y catálogo en vivo
- **Cascada gratuita de la plataforma:** El modo estándar incluye **5 cartas gratuitas al día** por cuenta (con reinicio automático a las `00:00 UTC`). Por defecto intenta primero **Google AI Studio**, luego **Groq** y finalmente **OpenRouter** (`openrouter/free`). Tanto el orden como los modelos por defecto pueden ajustarse por variables de entorno sin modificar el código.
- **Descubrimiento en vivo y circuit breaker:** `/api/models` consulta los modelos disponibles de cada proveedor configurado y almacena el resultado en caché. Un `ModelHealthTracker` local en memoria aplica enfriamiento temporal a modelos con errores `429`, `503`, timeouts o modelos retirados (`404`/`410`), invalidando el catálogo cuando corresponde.
- **Separación entre modo estándar y modo experto:** El modo estándar utiliza únicamente claves de la plataforma, de modo que nunca se consume una clave personal del usuario junto con un crédito diario. Al elegir un proveedor configurado con clave propia en modo experto, no se descuenta cuota diaria.

#### Proveedores BYOK compatibles

| Proveedor | Autenticación | Detalles |
| --- | --- | --- |
| **Google AI Studio** | Clave API | Modelos Gemini y Gemma |
| **Google Vertex AI** | Clave Express o JSON de cuenta de servicio | Intercambio JWT RS256 contra Google OAuth2; soporta `global` y regiones |
| **OpenAI** | Clave API | Descubrimiento automático de modelos de la cuenta |
| **Anthropic Claude** | Clave API | Descubrimiento automático de modelos de la cuenta |
| **OpenRouter** | Clave API | Acceso a modelos gratuitos y de pago alojados |
| **Groq** | Clave API | Inferencia de baja latencia |
| **DeepSeek** | Clave API | Modelos Chat y Reasoner |
| **NVIDIA NIM** | Clave API | Catálogo alojado de modelos abiertos y de frontera |
| **Mistral AI** | Clave API | Descubrimiento automático de modelos de la cuenta |
| **xAI Grok** | Clave API | Descubrimiento automático de modelos de la cuenta |
| **API personalizada compatible con OpenAI** | URL base HTTPS pública + clave API | Preajustes para Cerebras, Together AI, Fireworks AI, Perplexity, Hugging Face y SambaNova |

#### Revisiones de documentos y exportación PDF
- **Versionado con concurrencia optimista:** Las ediciones manuales en `LetterSheet` se guardan mediante la función `save_document_revision` verificando la revisión esperada (`expectedRevision`), creando un registro en `document_revisions` sin descontar cuota de generación.
- **Motor PDF A4 (`lib/pdf.ts`):** Construido sobre `jsPDF` con tipografía serif, paginación automática, soporte para títulos, viñetas y negritas en línea, conservación de bloques de firma y normalización de puntuación compatible con WinAnsi preservando acentos y caracteres latinos (`á é í ó ú ñ ç ü à ê ô ã õ`).

---

### Stack tecnológico

| Capa | Tecnología |
| --- | --- |
| Framework | Next.js 16 (App Router, Server Components, Server Actions) |
| Interfaz y estilos | React 19, Tailwind CSS v4, Base UI (`@base-ui/react`) vía shadcn, iconos Lucide, `next-themes`, Sonner |
| Lenguaje | TypeScript 5 (`strict: true`) |
| Base de datos y autenticación | Supabase (PostgreSQL, SSR Auth, Row Level Security, funciones RPC en PL/pgSQL) |
| Orquestación de IA | Vercel AI SDK 7 (`ai`, `@ai-sdk/google`, `@ai-sdk/openai`, `@ai-sdk/anthropic`) |
| Entrada y salida de documentos | `unpdf` (lectura PDF), `mammoth` (lectura DOCX), `jspdf` (exportación PDF A4), `react-markdown` |

---

### Estructura del proyecto

```text
app/
  page.tsx                     # Página de inicio editorial
  login/ y auth/               # Inicio de sesión, callback OAuth y confirmación por correo
  dashboard/                   # Espacio de trabajo (/dashboard), historial y ajustes
  api/
    generate/route.ts          # Generación en streaming + persistencia atómica
    models/route.ts            # Catálogo en vivo y estado BYOK
    parse-resume/route.ts      # Extracción PDF/DOCX/TXT + estructuración IA/local
  actions/                     # Server Actions (autenticación, documentos, perfil)
  ui-preview/                  # Banco de pruebas visual solo en desarrollo (404 en producción)
components/
  landing/ auth/ dashboard/    # Componentes funcionales (LetterSheet, ModelSelectionDrawer, etc.)
  providers/ ui/               # Proveedores de contexto y primitivos Base UI / shadcn
lib/
  pdf.ts                       # Exportador de cartas en formato PDF A4
utils/
  ai-models.ts                 # Definición de proveedores y metadatos de respaldo
  ai-providers.ts              # Resolución de modelos del lado del servidor
  model-catalog.ts             # Descubrimiento de modelos con caché
  model-discovery.ts           # Selección de candidatos y circuit breaker
  byok.ts y crypto.ts          # Cifrado AES-256-GCM para claves del usuario
  vertex-config.ts             # Soporte Vertex AI Express y cuenta de servicio OAuth2
  custom-api-transport.ts      # Transporte HTTPS con fijación DNS para APIs personalizadas
  document-revisions.ts        # Validación y tipos del historial de revisiones
  workspace-draft.ts           # Borradores aislados en sessionStorage
  i18n/                        # Diccionarios en español, inglés, francés y portugués
supabase/
  schema.sql                   # Esquema completo para instalaciones nuevas
  migration_*.sql              # Migraciones ordenadas para bases existentes
tests/                         # 22 archivos de prueba (141 tests, sin credenciales externas)
```

---

### Instalación y configuración local

#### Requisitos
- Node.js **22.18+** (probado en Node 24; necesario para ejecutar TypeScript de forma nativa en `npm test`)
- Un proyecto en Supabase
- Al menos una clave API de plataforma (Google AI Studio, Groq u OpenRouter)

#### 1. Instalar dependencias

```bash
git clone https://github.com/Nattitor/vellura.git
cd vellura
npm install
```

#### 2. Configurar `.env.local`

Crea un archivo `.env.local` en la raíz del proyecto:

```env
# Supabase (obligatorio)
NEXT_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=tu-anon-key

# Proveedores de IA de plataforma (configura al menos uno; Google es el principal por defecto)
GOOGLE_GENERATIVE_AI_API_KEY=tu-clave-google-ai-studio
GROQ_API_KEY=gsk_...
OPENROUTER_API_KEY=sk-or-...

# Clave maestra para cifrar claves BYOK (obligatoria para guardar claves de usuarios)
# Genera una con: openssl rand -base64 32
BYOK_ENCRYPTION_KEY=tu-clave-base64-de-32-bytes

# URL canónica del sitio (obligatoria en producción para redirecciones de autenticación y metadatos)
NEXT_PUBLIC_SITE_URL=https://tu-app.vercel.app

# Ajustes opcionales de enrutamiento de plataforma (sin editar código)
# PLATFORM_PRIMARY_PROVIDER=google
# PLATFORM_SPEED_MODELS=google:gemini-4-hydrogen,groq:llama-3.3-70b-versatile,openrouter:openrouter/free
# PLATFORM_REASONING_MODELS=google:gemma-4-31b-it,groq:openai/gpt-oss-120b,openrouter:google/gemma-4-31b-it:free
```

No agregues `SUPABASE_SERVICE_ROLE_KEY` a las variables de entorno de la aplicación. Solo se utiliza de forma temporal si necesitas ejecutar el script único de migración de cifrado (`scripts/migrate-byok-encryption.mjs`).

#### 3. Inicializar la base de datos

En **Supabase Dashboard → SQL Editor**:

- **Instalación nueva (base vacía):** Ejecuta **únicamente** `supabase/schema.sql`. No ejecutes después los archivos `migration_*.sql`.
- **Actualización de una base existente:** Aplica las migraciones en este orden exacto:
  1. `supabase/migration_updated_at.sql` *(solo si aún no existe `profiles.updated_at`)*
  2. `supabase/migration_security_and_onboarding.sql`
  3. `supabase/migration_document_revisions.sql` *(siempre al final)*

#### 4. Ejecutar en desarrollo

```bash
npm run dev
```

Abre `http://localhost:3000`. Durante el desarrollo también puedes revisar las pantallas principales con datos de ejemplo (sin iniciar sesión ni consumir proveedores) en `http://localhost:3000/ui-preview`. Esta ruta devuelve `404` en producción.

#### 5. Despliegue en Vercel

1. Sube el repositorio a GitHub e impórtalo en Vercel.
2. Configura las variables de entorno del paso 2 en **Project Settings → Environment Variables**.
3. En **Supabase Dashboard → Authentication → URL Configuration**, define **Site URL** con tu dominio de producción y agrega `https://tu-app.vercel.app/**` en **Redirect URLs**.
4. Vuelve a desplegar.

---

### Pruebas y verificación

```bash
npm test                     # 141 pruebas unitarias y de integración en 22 archivos
npx --no-install tsc --noEmit
npm run lint
npm run build
```

La suite utiliza Web Streams sintéticos, modelos simulados del AI SDK y un cliente de persistencia falso, por lo que `npm test` se ejecuta sin conexión a Supabase ni claves de IA. Cubre validación de solicitudes, respaldo entre proveedores, cancelación y contrapresión de streams, persistencia atómica, conflictos de revisión, cifrado BYOK, protección SSRF con fijación DNS en APIs personalizadas, exportación PDF, accesibilidad de temas y paridad de traducciones.

---

### Arquitectura de seguridad

- **Row Level Security y funciones RPC bloqueadas:** Las tablas `profiles`, `documents` y `document_revisions` aíslan los datos por `auth.uid()`. Los permisos directos de `INSERT` y `UPDATE` sobre `documents` están revocados para `authenticated`, obligando a pasar por `consume_limit_and_save_document` y `save_document_revision`.
- **Control de cuota del lado del servidor:** El trigger `protect_profile_quota_columns` impide modificar `daily_limit` o `last_generation_date` directamente desde el cliente. Dentro de `consume_limit_and_save_document` la fila del perfil se bloquea (`FOR UPDATE`), la exención BYOK se valida verificando las credenciales cifradas en la base de datos, y el descuento de cuota, el guardado del documento y su primera revisión ocurren en una sola transacción. Si el stream falla o se interrumpe, no se descuenta cuota.
- **Cifrado BYOK en reposo:** Las claves del usuario se almacenan cifradas con **AES-256-GCM** en un sobre versionado (`v1:<iv>:<authTag>:<ciphertext>`). El navegador solo recibe los nombres de los proveedores configurados y metadatos públicos no secretos (como URL base o proyecto/región de Vertex).
- **Protección SSRF en APIs personalizadas:** `utils/custom-api-transport.ts` exige orígenes HTTPS públicos, bloquea rangos IPv4 e IPv6 privados/locales, fija la IP validada directamente en el socket TLS para evitar *DNS rebinding*, rechaza redirecciones y cookies, y limita el tamaño de solicitudes y respuestas descomprimidas.
- **Eliminación de cuenta por autoservicio:** Desde Ajustes, cada usuario puede borrar de forma permanente sus documentos, su perfil y su registro en `auth.users` mediante la función `delete_own_account`.
