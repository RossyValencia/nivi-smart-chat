# Nivi Smart Chat

Asistente conversacional con IA (Claude API). Recibe mensajes de distintas conversaciones, los analiza, recuerda el contexto de cada una por separado y propone respuestas con la personalidad de Nivi.

**Stack:** React (Vite) · Node.js + Express · PostgreSQL · Claude API

## Qué hace

| Función | Dónde |
|---|---|
| Respuesta principal + 2 alternativas + pregunta de continuación + tono recomendado | Generador / Conversaciones |
| Análisis de tema, intención y ánimo de cada mensaje | Se muestra en el generador |
| Memoria por conversación (hechos + resumen automático de mensajes antiguos) | Conversaciones → "Memoria" |
| Control de repetición (compara con respuestas y preguntas recientes; reintenta una vez) | Automático |
| Personalidad editable (humor, elegancia, formalidad, emojis, longitud, frases prohibidas) | Personalidad |
| Historial con búsqueda, estadísticas y coste estimado | Historial / Estadísticas |
| Privacidad: alias en vez de nombres, redacción de emails/teléfonos, borrado definitivo, exportar | Conversaciones / Configuración API |

Nivi **siempre se identifica como IA** si se le pregunta sinceramente, y no se conecta a ninguna plataforma externa: tú copias el mensaje recibido y eliges qué respuesta usar.

## Requisitos

- Node.js 20+ (probado con 24)
- Docker Desktop (para PostgreSQL) — o un PostgreSQL propio
- Una clave de Claude API: <https://console.anthropic.com/settings/keys>

## Instalación

```powershell
cd nivi-smart-chat
npm run install:all          # instala raíz, servidor y cliente
npm run db:up                # arranca PostgreSQL en Docker (puerto 5433)
copy server\.env.example server\.env
```

Edita `server/.env` y pega tu clave:

```
ANTHROPIC_API_KEY=sk-ant-...
```

Arranca todo (API en :3001, web en :5173):

```powershell
npm run dev
```

Abre <http://localhost:5173>. Las tablas se crean solas al iniciar el servidor (o con `npm run db:migrate`).

### Tu avatar

Copia tu imagen a `client/public/nivi-avatar.png`; se usa automáticamente. Sin ella se muestra un avatar provisional.

## Producción local

```powershell
npm run build                # compila el frontend a client/dist
npm start                    # el servidor sirve API + web en http://127.0.0.1:3001
```

Si lo expones fuera de tu equipo, define `ACCESS_TOKEN` en `server/.env` (la API exigirá `Authorization: Bearer ...`; el token se introduce en Configuración API) y ponlo detrás de HTTPS. El servidor escucha solo en `127.0.0.1` salvo que cambies `HOST`.

## Pruebas

```powershell
npm test
```

- **Unitarias:** privacidad, similitud/repetición, prompts, esquema de salida.
- **Integración:** API real + PostgreSQL real (base `nivi_test`, separada de tus datos) con **Claude simulado**, así que no gastan créditos. Cubren: flujo completo, aislamiento entre conversaciones, reintento por repetición, regenerar, errores sin filtrar la clave, borrado en cascada.
- Si PostgreSQL no está disponible, las de integración se omiten con un aviso.

Lo que **no** cubren las pruebas automáticas: la calidad real de las respuestas de Claude ni la interfaz en un navegador. Eso se verifica a mano (ver abajo).

## Verificación manual con Claude real

1. Configuración API → **Probar conexión** debe mostrar "Conexión correcta".
2. Conversaciones → crea "Contacto A" → pega un mensaje → **Generar respuestas**.
3. Pulsa **Usar** y vuelve a generar con otro mensaje: debe recordar lo anterior (chips de memoria).
4. Crea "Contacto B": no debe saber nada de A.
5. Ajusta el humor en Personalidad y compara.

## Arquitectura

```
nivi-smart-chat/
├─ docker-compose.yml          PostgreSQL 16
├─ server/
│  ├─ src/
│  │  ├─ index.js, app.js      arranque, seguridad (helmet, CORS, token opcional)
│  │  ├─ routes/api.js         API REST + validación (zod) + límite de peticiones
│  │  ├─ db/                   schema.sql, migrate.js, pool.js
│  │  └─ services/
│  │     ├─ claude.js          único punto que habla con Claude (salida JSON con esquema)
│  │     ├─ persona.js         personalidad → prompt de sistema
│  │     ├─ generator.js       pipeline: contexto → Claude → anti-repetición → guardar
│  │     ├─ memory.js          hechos, resumen y compactación por conversación
│  │     ├─ repetition.js      similitud y detección de repeticiones
│  │     ├─ privacy.js         redacción de datos sensibles
│  │     ├─ settings.js, stats.js
│  └─ test/
└─ client/                     React: Dashboard, Conversaciones, Generador, Historial,
                               Personalidad, Estadísticas, Configuración API
```

### Cómo funciona una generación

1. El mensaje se redacta (PII) y se carga la memoria **solo de esa conversación**.
2. Claude recibe: persona (prompt de sistema), memoria, últimos 20 mensajes, respuestas/preguntas recientes a evitar y el mensaje nuevo.
3. Devuelve JSON validado por esquema: análisis, respuesta principal, 2 alternativas, pregunta y tono.
4. Si se parece demasiado a lo reciente (Jaccard ≥ 0.55 en respuestas, ≥ 0.5 en preguntas, aperturas repetidas), se reintenta **una vez** indicando qué corregir.
5. Se guardan mensaje y generación; se fusionan hechos nuevos; si hay más de 30 mensajes sin resumir, se resumen los antiguos.
6. La respuesta de Nivi solo entra al hilo cuando tú pulsas **Usar** (puedes editarla antes).

## Seguridad y privacidad

- La clave de Claude solo existe en `server/.env`; el frontend nunca la ve ni la recibe (el endpoint de configuración solo dice si existe).
- `.env` está en `.gitignore`. Errores de la API se traducen sin devolver cabeceras ni claves.
- Contactos por alias; emails, teléfonos y números largos se sustituyen por `[email]`, `[teléfono]`… antes de guardar y de enviar a Claude (desactivable).
- Eliminar conversación borra mensajes y generaciones en cascada; "Eliminar todo" exige escribir `BORRAR TODO`.
- Límite de 20 generaciones por minuto; entradas validadas con zod; el contenido de los mensajes se trata como dato, no como instrucciones.
- Tus mensajes se envían a Anthropic para generar la respuesta; revisa su política de retención antes de usar datos reales de terceros y avisa a las personas con las que hablas cuando corresponda.

## Costes y modelos

Por defecto `claude-opus-5-5` (tarifa publicada: $4 / $20 por millón de tokens entrada/salida). En Configuración API puedes cambiar a Sonnet 5.5 o Haiku 5.5 para abaratar. El panel de Estadísticas muestra una **estimación** a partir de los tokens registrados.

## Problemas frecuentes

| Síntoma | Solución |
|---|---|
| `ports are not available … 5432` | Windows reserva ese puerto; este proyecto ya usa el **5433**. |
| "No se pudo conectar/migrar PostgreSQL" | Abre Docker Desktop y ejecuta `npm run db:up`. |
| "Falta ANTHROPIC_API_KEY" | Añádela a `server/.env` y reinicia `npm run dev`. |
| 401 / 404 de Claude | Clave inválida o modelo sin acceso: cambia el modelo en Configuración API. |
