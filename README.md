# daftRave

Aplicación para ver videos de YouTube sincronizados con amigos. El video se reproduce desde la YouTube IFrame Player API en cada navegador; daftRave no descarga, almacena ni retransmite contenido.

## Requisitos

- Node.js 20.9 o posterior
- npm
- Cuenta de [Ably Realtime](https://ably.com/)

## Desarrollo local

1. Copia `.env.example` a `.env.local` y completa las variables:

```bash
cp .env.example .env.local
```

2. Instala dependencias y arranca el servidor de desarrollo:

```bash
npm install
npm run dev
```

La aplicación se ejecuta en `http://localhost:3000`. El estado autoritativo de la sala vive en la sesión del anfitrión; mensajes, presencia, cola y sincronización se distribuyen mediante Ably Realtime.

## Variables de entorno

Crea una API key en el panel de Ably con permisos de **publish**, **subscribe** y **presence**. Configura estas variables en `.env.local` para desarrollo y en **Project Settings → Environment Variables** en Vercel (para *Production*, *Preview* y *Development* según necesites):

- `ABLY_API_KEY`: clave privada de Ably; solo se usa en rutas de servidor y nunca se expone al navegador.
- `ROOM_SIGNING_SECRET`: secreto estable de al menos 32 caracteres para firmar y validar la identidad del anfitrión. Genera uno con:

```bash
openssl rand -base64 32
```

> No subas `.env.local` ni valores de claves al repositorio. `.env.example` contiene únicamente los nombres de las variables.

## Despliegue en Vercel

1. Sube este repositorio a GitHub, GitLab o Bitbucket.
2. En [Vercel](https://vercel.com/new), importa el repositorio (Vercel detectará automáticamente Next.js).
3. Añade `ABLY_API_KEY` y `ROOM_SIGNING_SECRET` en **Environment Variables**.
4. Haz clic en **Deploy**.
5. Una vez publicado, verifica `GET /api/health` — debe responder `200 OK` con `{ "ok": true, "configured": { "ably": true, "roomSigningSecret": true } }`.

No se requiere base de datos ni servidor WebSocket persistente: las rutas API de Next.js emiten tokens temporales por sala mediante `POST /api/realtime-token` y Ably gestiona las conexiones realtime.

## Funcionamiento

- Al crear una sala se elige el video inicial y se genera un código único de 8 caracteres.
- Los amigos pueden unirse con el código desde el inicio o abriendo directamente el enlace de invitación (`/room/CODIGO`).
- Todos los participantes pueden reproducir, pausar, mover la barra de tiempo, chatear y añadir o reordenar enlaces en la cola.
- El anfitrión controla el cambio manual o eliminación de videos de la cola; al terminar un video, avanza automáticamente al siguiente de la cola.
- El reproductor conserva los controles oficiales de YouTube (incluidos ajustes de calidad cuando están disponibles). Si un video no permite reproducción insertada, se muestra un aviso con enlace directo a YouTube.

## Scripts

```bash
npm run dev        # Servidor de desarrollo
npm run typecheck  # Verificación de tipos TypeScript
npm run build      # Compilación de producción
npm start          # Servidor de producción local
```
