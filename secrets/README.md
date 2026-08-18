# secrets/

Carpeta local para credenciales sensibles. **Nada de lo que pongas aquí se sube a git**
(salvo este `README.md` y `.gitkeep`), gracias a la regla en `.gitignore`:

```
secrets/*
!secrets/.gitkeep
!secrets/README.md
```

## Qué guardar aquí

- **Service account de Firebase** (JSON descargado desde Firebase Console). Lo usan los scripts de seed y administración de datos.

## Reglas

1. **Nunca** hagas commit de un archivo de credenciales. Verifica con `git status` que
   la carpeta aparece limpia antes de commitear.
2. No compartas estos archivos por chat/correo sin cifrar.
3. Si una credencial se filtra, **revócala y regénérala** de inmediato en la consola correspondiente.
