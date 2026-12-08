import { HttpsError, onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { deleteAccountData, releaseAdminDeletion, reserveAdminDeletion } from "./account.service";

/** Antigüedad máxima del inicio de sesión: la app reautentica justo antes de llamar. */
export const MAX_AUTH_AGE_SECONDS = 5 * 60;

// `invoker: "public"` por la misma razón que el resto de callables gen2; la autorización real es la
// comprobación de `request.auth`. No recibe parámetros: solo puede borrar la cuenta de quien llama.
export const deleteMyAccount = onCall({ invoker: "public", timeoutSeconds: 120 }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) {
    throw new HttpsError("unauthenticated", "Debes iniciar sesión");
  }

  const authTime = Number(request.auth?.token?.auth_time);
  if (!Number.isFinite(authTime) || Date.now() / 1000 - authTime > MAX_AUTH_AGE_SECONDS) {
    // No es `unauthenticated`: el cliente refrescaría el token y reintentaría sin sentido.
    throw new HttpsError("failed-precondition", "Vuelve a escribir tu contraseña para continuar", {
      reason: "recent-login-required",
    });
  }

  let reserved = false;
  try {
    reserved = await reserveAdminDeletion(uid);
    await deleteAccountData(uid);
    logger.info("deleteMyAccount: cuenta eliminada", { uid });
    return { ok: true };
  } catch (error) {
    logger.error("deleteMyAccount error", { uid, error });
    if (reserved) {
      // El perfil puede haberse borrado ya; en ese caso no hay nada que desmarcar.
      await releaseAdminDeletion(uid).catch(() => undefined);
    }
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "No se pudo eliminar la cuenta. Intenta de nuevo.");
  }
});
