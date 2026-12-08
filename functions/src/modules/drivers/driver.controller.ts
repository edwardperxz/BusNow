import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { checkRateLimit } from "../../utils/rateLimit";

interface UpdateDriverLocationPayload {
  busId: string;
  routeId: string;
  latitude: number;
  longitude: number;
  heading?: number;
  speed?: number;
  status?: "active" | "inactive" | "paused";
  busLabel?: string;
  /** Radio de incertidumbre del fix GPS, en metros (`coords.accuracy` de expo-location). */
  accuracy?: number;
}

/**
 * Precisión mínima aceptable de un fix. Un fix con más incertidumbre desplaza el bus decenas de
 * metros sobre el trazado y hace saltar el ETA (o incluso lo declara rebasado). Se descarta en vez
 * de guardarlo: es mejor una posición unos segundos vieja que una posición equivocada.
 */
const MAX_ACCEPTABLE_ACCURACY_METERS = 100;

// `invoker: "public"` concede a `allUsers` el rol run.invoker en Cloud Run (gen2). Sin él, Cloud
// Run intenta validar el ID token de Firebase como token IAM, falla y devuelve 401 → el SDK lo
// reporta como `functions/unauthenticated` AUNQUE la sesión sea válida (causa raíz del auto-apagado
// del conductor). La autenticación real sigue exigiéndose abajo con `request.auth?.uid`.
export const updateDriverLocation = onCall({ invoker: "public" }, async (request) => {
  try {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "Debes iniciar sesión para actualizar ubicación");
    }

    // Rate limiting: 10 actualizaciones por minuto por driver
    await checkRateLimit(request.auth.uid, "updateDriverLocation", {
      maxRequests: 10,
      windowSeconds: 60,
    });

    const payload = request.data as Partial<UpdateDriverLocationPayload> | null;
    const busId = String(payload?.busId || "").trim();
    const routeId = String(payload?.routeId || "").trim();
    const latitude = Number(payload?.latitude);
    const longitude = Number(payload?.longitude);

    if (!busId) {
      throw new HttpsError("invalid-argument", "busId es requerido");
    }

    if (!routeId) {
      throw new HttpsError("invalid-argument", "routeId es requerido");
    }

    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      throw new HttpsError("invalid-argument", "latitude inválida");
    }

    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw new HttpsError("invalid-argument", "longitude inválida");
    }

    const accuracy = Number(payload?.accuracy);
    if (Number.isFinite(accuracy) && accuracy > MAX_ACCEPTABLE_ACCURACY_METERS) {
      // `ok: true` a propósito: no es un error del cliente y el rastreo debe seguir enviando.
      return { ok: true, busId, routeId, skipped: true, reason: "low-accuracy" };
    }

    const db = getFirestore();

    // Estar autenticado no basta: solo un conductor activo puede publicar, y solo la posición del
    // bus que el administrador le asignó.
    const profile = (await db.collection("users").doc(request.auth.uid).get()).data();
    if (profile?.role !== "driver" || profile.isActive === false) {
      throw new HttpsError("permission-denied", "Solo un conductor activo puede publicar ubicación");
    }
    if (String(profile.busNumber || "").trim() !== busId) {
      throw new HttpsError("permission-denied", "Ese bus no está asignado a tu cuenta");
    }

    await db.collection("buses").doc(busId).set(
      {
        busId,
        routeId,
        driverUid: request.auth.uid,
        latitude,
        longitude,
        heading: payload?.heading ?? null,
        speed: payload?.speed ?? null,
        accuracy: Number.isFinite(accuracy) ? accuracy : null,
        status: payload?.status ?? "active",
        isActive: (payload?.status ?? "active") === "active",
        busLabel: payload?.busLabel ?? busId,
        updatedAt: Date.now(),
        updatedAtTimestamp: Timestamp.now(),
        updatedByUid: request.auth.uid,
      },
      { merge: true }
    );

    return { ok: true, busId, routeId, updatedAt: new Date().toISOString() };
  } catch (error) {
    logger.error("updateDriverLocation error", error);
    if (error instanceof HttpsError) {
      throw error;
    }
    throw new HttpsError("internal", "Error actualizando ubicación del conductor");
  }
});
