# 📱 Guía de Build - BusNow

## Generar APK para Android (instalable directo)

### Comando rápido
```bash
npm run build:preview
# o equivalentemente:
npm run build:android:apk
```

Esto generará un APK **standalone** (no Expo Go) que puedes instalar directamente en cualquier dispositivo Android.

### Qué hace este comando
1. Ejecuta `npm run configure` para actualizar `app.json` con las variables de entorno
2. Lanza `eas build --platform android --profile preview`
3. El perfil `preview` está configurado para:
   - Generar un APK (`buildType: "apk"`)
   - Build de release (`assembleRelease`)
   - Distribución interna (no requiere Play Store)
   - Incluir todo el JavaScript embebido (no necesita servidor Metro)
   - Entorno de producción (`EXPO_PUBLIC_APP_ENV=production`)

### Después del build
1. EAS te dará un link de descarga del APK
2. Descarga el APK en tu dispositivo Android
3. Permite "Instalar apps de fuentes desconocidas" en Ajustes
4. Abre el APK y se instalará como cualquier otra app

### Cambios realizados para resolver el problema del APK de Expo
- ✅ Perfil `preview` configurado con `gradleCommand: ":app:assembleRelease"`
- ✅ `buildType: "apk"` para generar APK instalable
- ✅ Variables de entorno de producción incluidas en el build
- ✅ `react-native-reanimated` actualizado a v4 (requerido por Expo SDK 54)
- ✅ `react-native-worklets` instalado (dependencia requerida)
- ✅ `app.config.ts` simplificado para evitar conflictos con `app.json`
- ✅ Versiones de dependencias alineadas con Expo SDK 54

### Solución de problemas
Si el APK muestra una pantalla de Expo en lugar de la app:
- Asegúrate de usar `--profile preview` (no `development`)
- El perfil `development` usa `developmentClient: true` que requiere Expo Dev Client
- Limpia caché de EAS: `eas build --platform android --profile preview --clear-cache`
