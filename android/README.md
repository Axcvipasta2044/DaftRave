# daftRave para Android (APK con Compartir Pantalla Nativo)

Esta carpeta contiene el proyecto nativo de Android que abre `https://daftrave.vercel.app` y usa **`MediaProjection` + WebRTC** para compartir **toda la pantalla del celular** (juegos, apps, Facebook, etc.) directamente dentro de las salas de daftRave.

## Cómo generar el APK gratis (sin instalar Android Studio)

1. Sube estos cambios a tu repo de GitHub (`git add . && git commit -m "Add Android APK with native MediaProjection screen share" && git push`).
2. Entra a tu repositorio en GitHub → pestaña **Actions**.
3. Abre el workflow **Build Android APK** (se ejecuta solo al subir `android/`, o pulsa **Run workflow**).
4. Cuando termine en verde, descarga el archivo **`daftRave-android-apk`**, descomprímelo e instala `app-debug.apk` en tu Android.
5. Entra a cualquier sala de daftRave desde la app y pulsa **Compartir pantalla**.

## Si prefieres compilarlo localmente

Abre la carpeta `android/` en **Android Studio**, deja que sincronice Gradle y pulsa **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
