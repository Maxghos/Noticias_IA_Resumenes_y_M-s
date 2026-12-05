# QuickNewsNow

> **Tu noticiero personal en audio de 1 toque**, pensado para celular Android y computador. Cero servidores, \$0 pesos de mantenimiento, citas verificadas en **APA 7** y arquitectura **BYOK** (Bring Your Own Key) de código abierto.

## Qué problema resuelve

Cuando pasas varios días sin abrir redes sociales o medios, volver a ponerte al día sobre un tema o personaje implica ruido, clickbait y prompts repetitivos. **QuickNewsNow** te deja fijar tus temas y escuchar lo esencial al instante:

- **1 toque, cero prompts largos:** botones de contexto directo (`⚡ Al grano`, `💥 Qué efectos tiene`, `⚖️ Dos caras`, `🌍 El trasfondo`, `❌ Qué salió mal`, `🎲 Sorpréndeme`).
- **Modo Corto (~45 s) y Modo Largo (~2 min):** adapta el nivel de detalle según tu tiempo.
- **Audio tipo nota de voz + transcripción en vivo:** resalta cada frase en tiempo real mientras la escuchas y permite saltar tocando cualquier oración.
  - **Voz del celular (0 tokens):** síntesis nativa instantánea.
  - **Audio HD con pantalla bloqueada (Gemini TTS):** guardado en caché local (`IndexedDB`) con controles `Media Session API` en la pantalla de bloqueo de Android.
- **Fuentes verificadas y citas APA 7 (0 tokens extra):** usa los enlaces reales devueltos por Google Search Grounding y genera la bibliografía APA 7 localmente para copiarla con 1 toque.
- **Memoria de última consulta + ahorro radical de tokens:** recuerda cuántos días pasaron desde tu última visita, reutiliza resúmenes del día desde caché local sin gastar tokens y solo usa IA cuando realmente hace falta.
- **Mini-chat contextual opcional:** para dudas puntuales sobre el resumen actual (con búsqueda web apagada por defecto para proteger tu cuota gratuita).

## Arquitectura $0 y privacidad

- **Stack:** Vite + React + TypeScript + `vite-plugin-pwa` (100% estático, listo para GitHub Pages).
- **BYOK local:** tu API Key gratuita de [Google AI Studio](https://aistudio.google.com/apikey) se guarda únicamente en `localStorage` y viaja directo desde tu navegador hacia Google Gemini.
- **Offline-first:** temas, historial y notas de voz HD quedan en `IndexedDB` para volver a escuchar sin internet ni consumo adicional.
- **Respaldo seguro:** exporta e importa temas y resúmenes en JSON (la API Key nunca se exporta).

## Desarrollo local

```bash
npm install
npm run dev
```

Para validar tipos, pruebas unitarias y compilación PWA:

```bash
npm run typecheck
npm test
npm run build
```

## Despliegue en GitHub Pages

El repositorio incluye [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) para compilar y publicar automáticamente en cada `push` a `main`. En GitHub solo activa **Settings → Pages → Source: GitHub Actions**.

## Instalar en Android

1. Abre la URL publicada en **Chrome para Android**.
2. Toca **"Instalar QuickNewsNow en Android"** (o el menú `⋮` → **Agregar a la pantalla principal**).
3. Se instalará como app independiente a pantalla completa.
