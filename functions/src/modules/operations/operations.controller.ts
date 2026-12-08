import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
import { checkRateLimit, resolveRateLimitKey } from "../../utils/rateLimit";

type TicketStatus = "open" | "in_progress" | "resolved" | "closed";
type TicketPriority = "low" | "medium" | "high" | "urgent";
type ImportSection = "routes" | "stops" | "users" | "buses" | "cities";

type ImportResult = {
  rowNumber: number;
  status: "created" | "updated" | "error";
  id?: string;
  message?: string;
};

function asString(value: unknown, fieldName: string): string {
  const parsed = String(value ?? "").trim();
  if (!parsed) {
    throw new HttpsError("invalid-argument", `${fieldName} es requerido`);
  }
  return parsed;
}

function asOptionalString(value: unknown): string | null {
  const parsed = String(value ?? "").trim();
  return parsed ? parsed : null;
}

function asOptionalNumber(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === "") {
    return null;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new HttpsError("invalid-argument", "valor numérico inválido");
  }
  return parsed;
}

function asTicketPriority(value: unknown): TicketPriority {
  const priority = String(value ?? "medium").trim() as TicketPriority;
  if (!["low", "medium", "high", "urgent"].includes(priority)) {
    throw new HttpsError("invalid-argument", "priority inválida");
  }
  return priority;
}

function asTicketStatus(value: unknown, fallback: TicketStatus = "open"): TicketStatus {
  const status = String(value ?? fallback).trim() as TicketStatus;
  if (!["open", "in_progress", "resolved", "closed"].includes(status)) {
    throw new HttpsError("invalid-argument", "status inválido");
  }
  return status;
}

function asBoolean(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  if (value === null || value === undefined || String(value).trim() === "") return fallback;
  const raw = String(value).trim().toLowerCase();
  if (["true", "1", "yes", "si", "activo", "active"].includes(raw)) return true;
  if (["false", "0", "no", "inactivo", "inactive"].includes(raw)) return false;
  return fallback;
}

function normalizeSlug(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parseSection(value: unknown): ImportSection {
  const section = String(value ?? "").trim() as ImportSection;
  if (!["routes", "stops", "users", "buses", "cities"].includes(section)) {
    throw new HttpsError("invalid-argument", "section invalida para importacion");
  }
  return section;
}

function parseRows(value: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) {
    throw new HttpsError("invalid-argument", "rows debe ser un arreglo");
  }

  if (value.length === 0) {
    throw new HttpsError("invalid-argument", "El archivo no contiene filas para importar");
  }

  if (value.length > 2000) {
    throw new HttpsError("invalid-argument", "El maximo permitido por archivo es 2000 filas");
  }

  return value.map((row) => (typeof row === "object" && row !== null ? row as Record<string, unknown> : {}));
}

function normalizeRouteStatus(value: unknown): "active" | "limited" | "maintenance" {
  const parsed = String(value ?? "active").trim().toLowerCase();
  if (parsed === "limited" || parsed === "maintenance") return parsed;
  return "active";
}

function normalizeBusStatus(value: unknown): "active" | "inactive" | "paused" {
  const parsed = String(value ?? "inactive").trim().toLowerCase();
  if (parsed === "active" || parsed === "paused") return parsed;
  return "inactive";
}

async function resolveRouteIdByCode(routeCodeRaw: unknown): Promise<string> {
  const routeCode = asString(routeCodeRaw, "routeCode").toUpperCase();
  const snap = await getFirestore().collection("routes").where("code", "==", routeCode).limit(1).get();
  if (snap.empty) {
    throw new HttpsError("not-found", `Ruta no encontrada para codigo ${routeCode}`);
  }
  return snap.docs[0].id;
}

async function assertSignedIn(uid?: string): Promise<string> {
  if (!uid) {
    throw new HttpsError("unauthenticated", "Debes iniciar sesión");
  }
  return uid;
}

async function assertAdmin(uid?: string): Promise<string> {
  const actorUid = await assertSignedIn(uid);
  const db = getFirestore();
  const userSnap = await db.collection("users").doc(actorUid).get();
  const role = userSnap.data()?.role;
  if (role !== "admin") {
    throw new HttpsError("permission-denied", "Solo admin puede ejecutar esta operación");
  }
  return actorUid;
}

/** Operaciones que solo tienen sentido desde un bus en servicio o desde la administración. */
async function assertDriverOrAdmin(uid?: string): Promise<string> {
  const actorUid = await assertSignedIn(uid);
  const profile = (await getFirestore().collection("users").doc(actorUid).get()).data();
  const isActiveDriver = profile?.role === "driver" && profile.isActive !== false;
  if (!isActiveDriver && profile?.role !== "admin") {
    throw new HttpsError("permission-denied", "Solo conductores o admin pueden ejecutar esta operación");
  }
  return actorUid;
}

/** Dos conductores con el mismo número se sobrescribirían la posición en el mapa. */
async function assertBusNumberFree(busNumber: string, ownerUid?: string) {
  const snap = await getFirestore().collection("users").where("busNumber", "==", busNumber).limit(2).get();
  if (snap.docs.some((docSnap) => docSnap.id !== ownerUid)) {
    throw new HttpsError("already-exists", `El bus ${busNumber} ya está asignado a otro conductor`);
  }
}

async function assertTicketAccess(ticketId: string, uid?: string) {
  const actorUid = await assertSignedIn(uid);
  const db = getFirestore();
  const actorSnap = await db.collection("users").doc(actorUid).get();
  const actorRole = actorSnap.data()?.role;

  const ticketRef = db.collection("support_tickets").doc(ticketId);
  const ticketSnap = await ticketRef.get();
  if (!ticketSnap.exists) {
    throw new HttpsError("not-found", "Ticket no encontrado");
  }

  const ticket = ticketSnap.data() as {
    createdBy?: string;
    assignedTo?: string;
  };

  const isParticipant =
    ticket.createdBy === actorUid ||
    ticket.assignedTo === actorUid ||
    actorRole === "admin";

  if (!isParticipant) {
    throw new HttpsError("permission-denied", "No tienes acceso a este ticket");
  }

  return { actorUid, actorRole, ticketRef, ticketSnap, ticket };
}

async function assertDocumentExists(collectionName: string, docId: string, notFoundMessage: string) {
  const snap = await getFirestore().collection(collectionName).doc(docId).get();
  if (!snap.exists) {
    throw new HttpsError("not-found", notFoundMessage);
  }
}

async function deleteOlderThanDays(collectionName: string, days: number, timestampField: string) {
  const db = getFirestore();
  const cutoffDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const cutoff = Timestamp.fromDate(cutoffDate);

  const snapshot = await db
    .collection(collectionName)
    .where(timestampField, "<", cutoff)
    .limit(500)
    .get();

  if (snapshot.empty) {
    return 0;
  }

  const batch = db.batch();
  snapshot.docs.forEach((docSnap) => {
    batch.delete(docSnap.ref);
  });
  await batch.commit();

  return snapshot.size;
}

export const updateUserAdmin = onCall(async (request) => {
  try {
    const actorUid = await assertAdmin(request.auth?.uid);
    const uid = asString(request.data?.uid, "uid");
    const role = asOptionalString(request.data?.role);
    const cityId = asOptionalString(request.data?.cityId);
    const isActive = request.data?.isActive;
    const name = asOptionalString(request.data?.name);

    if (role && !["passenger", "driver", "admin"].includes(role)) {
      throw new HttpsError("invalid-argument", "role inválido");
    }

    if (cityId) {
      await assertDocumentExists("cities", cityId, "Ciudad no encontrada");
    }

    if (uid === actorUid && (isActive === false || (role && role !== "admin"))) {
      throw new HttpsError("failed-precondition", "No puedes desactivar ni degradar tu propia cuenta");
    }

    // `undefined` = no tocar; cadena vacía = quitar la asignación.
    const busNumber = request.data?.busNumber === undefined
      ? undefined
      : String(request.data.busNumber ?? "").trim();
    if (busNumber) {
      await assertBusNumberFree(busNumber, uid);
    }

    const patch: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
      updatedAtTimestamp: Timestamp.now(),
    };

    if (busNumber !== undefined) patch.busNumber = busNumber;
    // La ruta es un id de Supabase: no se valida contra Firestore. Cadena vacía = quitarla.
    if (request.data?.currentRouteId !== undefined) {
      patch.currentRouteId = String(request.data.currentRouteId ?? "").trim();
    }
    if (role) patch.role = role;
    if (cityId !== null) patch.cityId = cityId;
    if (name !== null) patch.name = name;
    if (typeof isActive === "boolean") patch.isActive = isActive;

    // Desactivar tiene que bloquear el acceso, no solo marcar el perfil.
    if (typeof isActive === "boolean") {
      await getAuth().updateUser(uid, { disabled: !isActive });
      if (!isActive) await getAuth().revokeRefreshTokens(uid);
    }

    await getFirestore().collection("users").doc(uid).set(patch, { merge: true });

    return { ok: true, uid };
  } catch (error) {
    logger.error("updateUserAdmin error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error actualizando usuario");
  }
});

// `invoker: "public"` explícito: desplegada sin él, Cloud Run respondía 403 y el panel no podía
// crear usuarios. La autorización real la hace `assertAdmin`.
export const createUserAdmin = onCall({ invoker: "public" }, async (request) => {
  try {
    await assertAdmin(request.auth?.uid);
    const email = asString(request.data?.email, "email").toLowerCase();
    const name = asString(request.data?.name, "name");
    const role = asString(request.data?.role, "role");
    const password = asOptionalString(request.data?.password);
    if (!password) {
      throw new HttpsError("invalid-argument", "Se requiere una contraseña");
    }
    const cityId = asOptionalString(request.data?.cityId);
    const isActive = typeof request.data?.isActive === "boolean" ? request.data.isActive : true;

    if (!["passenger", "driver", "admin"].includes(role)) {
      throw new HttpsError("invalid-argument", "role inválido");
    }

    if (cityId) {
      await assertDocumentExists("cities", cityId, "Ciudad no encontrada");
    }

    const busNumber = asOptionalString(request.data?.busNumber);
    if (busNumber) {
      await assertBusNumberFree(busNumber);
    }

    const auth = getAuth();
    const existing = await auth.getUserByEmail(email).catch(() => null);
    if (existing) {
      throw new HttpsError("already-exists", "Ya existe un usuario con ese correo");
    }

    const created = await auth.createUser({
      email,
      password,
      displayName: name,
      disabled: !isActive,
    });

    await getFirestore().collection("users").doc(created.uid).set(
      {
        uid: created.uid,
        email,
        name,
        role,
        cityId: cityId || "",
        ...(busNumber ? { busNumber } : {}),
        ...(asOptionalString(request.data?.currentRouteId)
          ? { currentRouteId: asOptionalString(request.data?.currentRouteId) }
          : {}),
        isActive,
        isAnonymous: false,
        createdAt: new Date().toISOString(),
        createdAtTimestamp: Timestamp.now(),
        updatedAt: new Date().toISOString(),
        updatedAtTimestamp: Timestamp.now(),
      },
      { merge: true }
    );

    return { ok: true, uid: created.uid, email };
  } catch (error) {
    logger.error("createUserAdmin error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error creando usuario");
  }
});

export const deleteUserAdmin = onCall(async (request) => {
  try {
    const actorUid = await assertAdmin(request.auth?.uid);
    const uid = asString(request.data?.uid, "uid");
    if (uid === actorUid) {
      throw new HttpsError("failed-precondition", "No puedes eliminar tu propia cuenta");
    }

    // Primero la cuenta de acceso: si solo se borra el perfil, la persona puede seguir entrando.
    await getAuth().deleteUser(uid).catch((error: { code?: string }) => {
      if (error?.code !== "auth/user-not-found") throw error;
    });
    // recursiveDelete arrastra también las subcolecciones (favoritos).
    const db = getFirestore();
    await db.recursiveDelete(db.collection("users").doc(uid));

    return { ok: true, uid };
  } catch (error) {
    logger.error("deleteUserAdmin error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error eliminando usuario");
  }
});

export const assignCityToUser = onCall(async (request) => {
  try {
    await assertAdmin(request.auth?.uid);
    const uid = asString(request.data?.uid, "uid");
    const cityId = asString(request.data?.cityId, "cityId");

    await getFirestore().collection("users").doc(uid).set(
      {
        cityId,
        updatedAt: new Date().toISOString(),
        updatedAtTimestamp: Timestamp.now(),
      },
      { merge: true }
    );

    return { ok: true, uid, cityId };
  } catch (error) {
    logger.error("assignCityToUser error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error asignando ciudad");
  }
});

export const createCityAdmin = onCall(async (request) => {
  try {
    await assertAdmin(request.auth?.uid);
    const cityId = asString(request.data?.cityId, "cityId");
    const name = asString(request.data?.name, "name");
    const state = asOptionalString(request.data?.state);
    const country = asOptionalString(request.data?.country) || "Panama";
    const isActive = typeof request.data?.isActive === "boolean" ? request.data.isActive : true;
    const centerLat = asOptionalNumber(request.data?.center?.latitude);
    const centerLng = asOptionalNumber(request.data?.center?.longitude);

    if (centerLat === null || centerLng === null) {
      throw new HttpsError("invalid-argument", "center.latitude y center.longitude son requeridos");
    }

    await getFirestore().collection("cities").doc(cityId).set(
      {
        name,
        state,
        country,
        isActive,
        center: { latitude: centerLat, longitude: centerLng },
        updatedAt: new Date().toISOString(),
        updatedAtTimestamp: Timestamp.now(),
      },
      { merge: true }
    );

    return { ok: true, cityId };
  } catch (error) {
    logger.error("createCityAdmin error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error creando ciudad");
  }
});

export const updateCityAdmin = onCall(async (request) => {
  try {
    await assertAdmin(request.auth?.uid);
    const cityId = asString(request.data?.cityId, "cityId");
    const name = asOptionalString(request.data?.name);
    const state = asOptionalString(request.data?.state);
    const country = asOptionalString(request.data?.country);
    const isActive = request.data?.isActive;
    const centerLat = asOptionalNumber(request.data?.center?.latitude);
    const centerLng = asOptionalNumber(request.data?.center?.longitude);

    const patch: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
      updatedAtTimestamp: Timestamp.now(),
    };

    if (name !== null) patch.name = name;
    if (state !== null) patch.state = state;
    if (country !== null) patch.country = country;
    if (typeof isActive === "boolean") patch.isActive = isActive;
    if (centerLat !== null && centerLng !== null) {
      patch.center = { latitude: centerLat, longitude: centerLng };
    }

    await getFirestore().collection("cities").doc(cityId).set(patch, { merge: true });
    return { ok: true, cityId };
  } catch (error) {
    logger.error("updateCityAdmin error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error actualizando ciudad");
  }
});

export const deleteCityAdmin = onCall(async (request) => {
  try {
    await assertAdmin(request.auth?.uid);
    const cityId = asString(request.data?.cityId, "cityId");
    await getFirestore().collection("cities").doc(cityId).delete();
    return { ok: true, cityId };
  } catch (error) {
    logger.error("deleteCityAdmin error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error eliminando ciudad");
  }
});

export const updateBusAdmin = onCall(async (request) => {
  try {
    await assertAdmin(request.auth?.uid);
    const busId = asString(request.data?.busId, "busId");
    const busLabel = asOptionalString(request.data?.busLabel);
    const routeId = asOptionalString(request.data?.routeId);
    const cityId = asOptionalString(request.data?.cityId);
    const status = asOptionalString(request.data?.status);
    const isActive = request.data?.isActive;
    const latitude = asOptionalNumber(request.data?.latitude);
    const longitude = asOptionalNumber(request.data?.longitude);

    const patch: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
      updatedAtTimestamp: Timestamp.now(),
    };

    if (routeId) {
      await assertDocumentExists("routes", routeId, "Ruta no encontrada");
    }

    if (cityId) {
      await assertDocumentExists("cities", cityId, "Ciudad no encontrada");
    }

    if (busLabel !== null) patch.busLabel = busLabel;
    if (routeId !== null) patch.routeId = routeId;
    if (cityId !== null) patch.cityId = cityId;
    if (status !== null) patch.status = status;
    if (typeof isActive === "boolean") patch.isActive = isActive;
    if (latitude !== null) patch.latitude = latitude;
    if (longitude !== null) patch.longitude = longitude;

    await getFirestore().collection("buses").doc(busId).set(patch, { merge: true });
    return { ok: true, busId };
  } catch (error) {
    logger.error("updateBusAdmin error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error actualizando bus");
  }
});

export const deleteBusAdmin = onCall(async (request) => {
  try {
    await assertAdmin(request.auth?.uid);
    const busId = asString(request.data?.busId, "busId");
    await getFirestore().collection("buses").doc(busId).delete();
    return { ok: true, busId };
  } catch (error) {
    logger.error("deleteBusAdmin error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error eliminando bus");
  }
});

export const calculateBusTiming = onCall(async (request) => {
  try {
    const actorUid = await assertDriverOrAdmin(request.auth?.uid);
    const busId = asString(request.data?.busId, "busId");
    const routeId = asString(request.data?.routeId, "routeId");
    const cityId = asOptionalString(request.data?.cityId);
    const stopId = asOptionalString(request.data?.stopId);
    const startedAtMs = Number(request.data?.startedAtMs);
    const endedAtMs = Number(request.data?.endedAtMs || Date.now());

    const hasStarted = Number.isFinite(startedAtMs);
    const hasEnded = Number.isFinite(endedAtMs);
    if (!hasStarted || !hasEnded || endedAtMs < startedAtMs) {
      throw new HttpsError("invalid-argument", "startedAtMs/endedAtMs inválidos");
    }

    const durationSeconds = Math.round((endedAtMs - startedAtMs) / 1000);
    const ref = await getFirestore().collection("bus_timings").add({
      busId,
      routeId,
      cityId,
      stopId,
      durationSeconds,
      source: "calculateBusTiming",
      createdBy: actorUid,
      createdAt: new Date().toISOString(),
      createdAtTimestamp: Timestamp.now(),
    });

    return { ok: true, timingId: ref.id, durationSeconds };
  } catch (error) {
    logger.error("calculateBusTiming error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error calculando timing");
  }
});

export const detectStopPassage = onCall(async (request) => {
  try {
    const actorUid = await assertDriverOrAdmin(request.auth?.uid);
    const busId = asString(request.data?.busId, "busId");
    const routeId = asString(request.data?.routeId, "routeId");
    const stopId = asString(request.data?.stopId, "stopId");
    const cityId = asOptionalString(request.data?.cityId);
    const passageAtMs = Number(request.data?.passageAtMs || Date.now());
    if (!Number.isFinite(passageAtMs)) {
      throw new HttpsError("invalid-argument", "passageAtMs inválido");
    }

    const ref = await getFirestore().collection("bus_timings").add({
      busId,
      routeId,
      cityId,
      stopId,
      eventType: "stop_passage",
      passageAt: new Date(passageAtMs).toISOString(),
      createdBy: actorUid,
      createdAt: new Date().toISOString(),
      createdAtTimestamp: Timestamp.now(),
    });

    return { ok: true, timingId: ref.id };
  } catch (error) {
    logger.error("detectStopPassage error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error detectando paso de parada");
  }
});

export const sendNotification = onCall(async (request) => {
  try {
    const actorUid = await assertAdmin(request.auth?.uid);
    // Rate limiting para evitar spam de notificaciones: 10 por hora
    await checkRateLimit(actorUid, "sendNotification", {
      maxRequests: 10,
      windowSeconds: 3600,
    });
    const targetUid = asString(request.data?.targetUid, "targetUid");
    const title = asString(request.data?.title, "title");
    const body = asString(request.data?.body, "body");
    const type = asOptionalString(request.data?.type) || "general";

    const ref = await getFirestore().collection("notifications").add({
      audience: "user",
      targetUid,
      title,
      body,
      type,
      status: "queued",
      createdBy: actorUid,
      createdAt: new Date().toISOString(),
      createdAtTimestamp: Timestamp.now(),
    });

    return { ok: true, notificationId: ref.id };
  } catch (error) {
    logger.error("sendNotification error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error enviando notificación");
  }
});

export const sendTopicNotification = onCall(async (request) => {
  try {
    const actorUid = await assertAdmin(request.auth?.uid);
    // Rate limiting para evitar spam de notificaciones por tópico: 10 por hora
    await checkRateLimit(actorUid, "sendTopicNotification", {
      maxRequests: 10,
      windowSeconds: 3600,
    });
    const topic = asString(request.data?.topic, "topic");
    const title = asString(request.data?.title, "title");
    const body = asString(request.data?.body, "body");
    const type = asOptionalString(request.data?.type) || "topic";

    const ref = await getFirestore().collection("notifications").add({
      audience: "topic",
      topic,
      title,
      body,
      type,
      status: "queued",
      createdBy: actorUid,
      createdAt: new Date().toISOString(),
      createdAtTimestamp: Timestamp.now(),
    });

    return { ok: true, notificationId: ref.id };
  } catch (error) {
    logger.error("sendTopicNotification error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error enviando notificación por tópico");
  }
});

export const createTicket = onCall(async (request) => {
  try {
    const actorUid = await assertSignedIn(request.auth?.uid);
    await checkRateLimit(actorUid, "createTicket", { maxRequests: 5, windowSeconds: 3600 });
    const subject = asString(request.data?.subject, "subject").slice(0, 120);
    const description = asString(request.data?.description, "description").slice(0, 2000);
    const priority = asTicketPriority(request.data?.priority);
    const cityId = asOptionalString(request.data?.cityId);

    const ref = await getFirestore().collection("support_tickets").add({
      subject,
      description,
      priority,
      status: "open",
      cityId,
      createdBy: actorUid,
      assignedTo: null,
      createdAt: new Date().toISOString(),
      createdAtTimestamp: Timestamp.now(),
      updatedAt: new Date().toISOString(),
      updatedAtTimestamp: Timestamp.now(),
    });

    return { ok: true, ticketId: ref.id };
  } catch (error) {
    logger.error("createTicket error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error creando ticket");
  }
});

export const addTicketResponse = onCall(async (request) => {
  try {
    const ticketId = asString(request.data?.ticketId, "ticketId");
    const message = asString(request.data?.message, "message").slice(0, 2000);
    const nextStatus = asOptionalString(request.data?.status);
    const access = await assertTicketAccess(ticketId, request.auth?.uid);

    const responseRef = access.ticketRef.collection("responses").doc();
    await responseRef.set({
      message,
      authorUid: access.actorUid,
      authorRole: access.actorRole,
      createdAt: new Date().toISOString(),
      createdAtTimestamp: Timestamp.now(),
    });

    const patch: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
      updatedAtTimestamp: Timestamp.now(),
      lastResponseAt: new Date().toISOString(),
      lastResponseAtTimestamp: Timestamp.now(),
    };

    if (nextStatus) {
      patch.status = asTicketStatus(nextStatus, "open");
    }

    await access.ticketRef.set(patch, { merge: true });

    return { ok: true, ticketId, responseId: responseRef.id };
  } catch (error) {
    logger.error("addTicketResponse error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error agregando respuesta al ticket");
  }
});

export const assignTicket = onCall(async (request) => {
  try {
    await assertAdmin(request.auth?.uid);
    const ticketId = asString(request.data?.ticketId, "ticketId");
    const assignedTo = asString(request.data?.assignedTo, "assignedTo");
    const status = asTicketStatus(request.data?.status, "in_progress");

    await assertDocumentExists("users", assignedTo, "Usuario asignado no encontrado");

    await getFirestore().collection("support_tickets").doc(ticketId).set(
      {
        assignedTo,
        status,
        updatedAt: new Date().toISOString(),
        updatedAtTimestamp: Timestamp.now(),
      },
      { merge: true }
    );

    return { ok: true, ticketId, assignedTo, status };
  } catch (error) {
    logger.error("assignTicket error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error asignando ticket");
  }
});

export const deleteTicketAdmin = onCall(async (request) => {
  try {
    await assertAdmin(request.auth?.uid);
    const ticketId = asString(request.data?.ticketId, "ticketId");
    await getFirestore().collection("support_tickets").doc(ticketId).delete();
    return { ok: true, ticketId };
  } catch (error) {
    logger.error("deleteTicketAdmin error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error eliminando ticket");
  }
});

export const auditChange = onCall(async (request) => {
  try {
    const actorUid = await assertAdmin(request.auth?.uid);
    const action = asString(request.data?.action, "action");
    const entity = asString(request.data?.entity, "entity");
    const entityId = asString(request.data?.entityId, "entityId");
    const cityId = asOptionalString(request.data?.cityId);
    const metadata = request.data?.metadata ?? null;

    const ref = await getFirestore().collection("audit_logs").add({
      actorUid,
      action,
      entity,
      entityId,
      cityId,
      metadata,
      createdAt: new Date().toISOString(),
      createdAtTimestamp: Timestamp.now(),
    });

    return { ok: true, logId: ref.id };
  } catch (error) {
    logger.error("auditChange error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error registrando auditoría");
  }
});

export const getRoutesByCity = onCall({ invoker: "public" }, async (request) => {
  try {
    await checkRateLimit(resolveRateLimitKey(request), "getRoutesByCity", {
      maxRequests: 60,
      windowSeconds: 60,
    });

    const cityId = asString(request.data?.cityId, "cityId");
    const snap = await getFirestore()
      .collection("routes")
      .where("cityId", "==", cityId)
      .orderBy("name")
      .get();

    const routes = snap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));
    return { ok: true, routes };
  } catch (error) {
    logger.error("getRoutesByCity error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error obteniendo rutas por ciudad");
  }
});

export const getBusesByCity = onCall({ invoker: "public" }, async (request) => {
  try {
    await checkRateLimit(resolveRateLimitKey(request), "getBusesByCity", {
      maxRequests: 60,
      windowSeconds: 60,
    });

    const cityId = asString(request.data?.cityId, "cityId");
    const status = asOptionalString(request.data?.status);
    const db = getFirestore();

    let query = db.collection("buses").where("cityId", "==", cityId);
    if (status) {
      query = query.where("status", "==", status);
    }

    const snap = await query.orderBy("updatedAt", "desc").get();
    const buses = snap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() }));
    return { ok: true, buses };
  } catch (error) {
    logger.error("getBusesByCity error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error obteniendo buses por ciudad");
  }
});

// Limpieza periódica de timings (retención 30 días).
export const cleanupOldTimings = onSchedule("every 1 hours", async () => {
  const deleted = await deleteOlderThanDays("bus_timings", 30, "createdAtTimestamp");
  logger.info(`[CleanupTimings] Eliminados ${deleted} registros antiguos`);
});

// Limpieza periódica de auditoría (retención 90 días).
export const cleanupOldLogs = onSchedule("0 2 * * *", async () => {
  const deleted = await deleteOlderThanDays("audit_logs", 90, "createdAtTimestamp");
  logger.info(`[CleanupLogs] Eliminados ${deleted} logs antiguos`);
});

export const batchImportAdmin = onCall(async (request) => {
  try {
    const actorUid = await assertAdmin(request.auth?.uid);
    // Rate limiting estricto para operación costosa: 5 imports por 10 minutos
    await checkRateLimit(actorUid, "batchImportAdmin", {
      maxRequests: 5,
      windowSeconds: 600,
    });
    const section = parseSection(request.data?.section);
    const rows = parseRows(request.data?.rows);

    const db = getFirestore();
    const nowIso = new Date().toISOString();
    const nowTs = Timestamp.now();
    const results: ImportResult[] = [];

    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      const rowNumber = index + 2;

      try {
        if (section === "cities") {
          const name = asString(row.name, "name");
          const cityId = String(row.cityId ?? "").trim() || normalizeSlug(name);
          const centerLat = Number(row.centerLat);
          const centerLng = Number(row.centerLng);
          if (!Number.isFinite(centerLat) || !Number.isFinite(centerLng) || centerLat < -90 || centerLat > 90 || centerLng < -180 || centerLng > 180) {
            throw new HttpsError("invalid-argument", "centerLat/centerLng invalidos");
          }

          const cityRef = db.collection("cities").doc(cityId);
          const existing = await cityRef.get();
          const exists = existing.exists;

          await cityRef.set(
            {
              name,
              state: asOptionalString(row.state),
              country: asOptionalString(row.country) || "Panama",
              isActive: asBoolean(row.isActive, true),
              center: { latitude: centerLat, longitude: centerLng },
              updatedAt: nowIso,
              updatedAtTimestamp: nowTs,
            },
            { merge: true }
          );

          results.push({ rowNumber, status: exists ? "updated" : "created", id: cityId });
          continue;
        }

        if (section === "users") {
          const email = asString(row.email, "email").toLowerCase();
          const role = asString(row.role, "role");
          const name = asString(row.name, "name");
          const cityId = asString(row.cityId, "cityId");

          if (!["passenger", "driver", "admin"].includes(role)) {
            throw new HttpsError("invalid-argument", "role invalido");
          }
          await assertDocumentExists("cities", cityId, `Ciudad no encontrada para email ${email}`);

          const auth = getAuth();
          const existingAuth = await auth.getUserByEmail(email).catch(() => null);
          const isExisting = Boolean(existingAuth);
          let uid = existingAuth?.uid || "";

          if (!existingAuth) {
            const tempPassword = (asOptionalString(row.password) || "").trim();
            if (!tempPassword) {
              throw new HttpsError("invalid-argument", `Falta la contraseña para el usuario ${email}`);
            }
            const password = tempPassword;
            const created = await auth.createUser({
              email,
              password,
              displayName: name,
              disabled: !asBoolean(row.isActive, true),
            });
            uid = created.uid;
          } else {
            await auth.updateUser(existingAuth.uid, {
              displayName: name,
              disabled: !asBoolean(row.isActive, true),
            });
          }

          await db.collection("users").doc(uid).set(
            {
              uid,
              email,
              name,
              role,
              cityId,
              isActive: asBoolean(row.isActive, true),
              isAnonymous: false,
              updatedAt: nowIso,
              updatedAtTimestamp: nowTs,
              updatedByUid: actorUid,
            },
            { merge: true }
          );

          results.push({ rowNumber, status: isExisting ? "updated" : "created", id: uid });
          continue;
        }

        if (section === "buses") {
          const busId = asString(row.busId, "busId");
          const routeId = await resolveRouteIdByCode(row.routeCode);
          const cityId = asString(row.cityId, "cityId");
          await assertDocumentExists("cities", cityId, `Ciudad no encontrada para bus ${busId}`);

          const latitude = Number(row.latitude);
          const longitude = Number(row.longitude);
          if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
            throw new HttpsError("invalid-argument", "latitude/longitude invalidos");
          }

          const busRef = db.collection("buses").doc(busId);
          const existing = await busRef.get();
          const exists = existing.exists;

          await busRef.set(
            {
              busId,
              busLabel: asString(row.busLabel, "busLabel"),
              routeId,
              cityId,
              status: normalizeBusStatus(row.status),
              isActive: asBoolean(row.isActive, true),
              latitude,
              longitude,
              updatedAt: nowIso,
              updatedAtTimestamp: nowTs,
              updatedByUid: actorUid,
            },
            { merge: true }
          );

          results.push({ rowNumber, status: exists ? "updated" : "created", id: busId });
          continue;
        }

        if (section === "routes") {
          const code = asString(row.code, "code").toUpperCase();
          const name = asString(row.name, "name");
          const origin = asString(row.origin, "origin");
          const midpoint = asString(row.midpoint, "midpoint");
          const destination = asString(row.destination, "destination");
          const frequency = asString(row.frequency, "frequency");
          const fare = asString(row.fare, "fare");
          const status = normalizeRouteStatus(row.status);
          const isActive = status === "active";

          const startLat = Number(row.startLat);
          const startLng = Number(row.startLng);
          const midLat = Number(row.midLat);
          const midLng = Number(row.midLng);
          const endLat = Number(row.endLat);
          const endLng = Number(row.endLng);
          const coords = [
            { lat: startLat, lng: startLng },
            { lat: midLat, lng: midLng },
            { lat: endLat, lng: endLng },
          ];

          const invalidCoord = coords.some((c) => !Number.isFinite(c.lat) || !Number.isFinite(c.lng) || c.lat < -90 || c.lat > 90 || c.lng < -180 || c.lng > 180);
          if (invalidCoord) {
            throw new HttpsError("invalid-argument", "Coordenadas invalidas para ruta");
          }

          const routeByCode = await db.collection("routes").where("code", "==", code).limit(1).get();
          const routeRef = routeByCode.empty
            ? db.collection("routes").doc(`route-${normalizeSlug(code)}`)
            : routeByCode.docs[0].ref;

          const routeExists = !routeByCode.empty;

          await routeRef.set(
            {
              name,
              code,
              origin,
              midpoint,
              destination,
              startPoint: origin,
              endPoint: destination,
              frequency,
              fare,
              color: asOptionalString(row.color) || "#1976D2",
              status,
              isActive,
              activeBuses: 0,
              anchorPoints: [
                { label: origin, kind: "start", coordinates: { latitude: startLat, longitude: startLng }, order: 1 },
                { label: midpoint, kind: "mid", coordinates: { latitude: midLat, longitude: midLng }, order: 2 },
                { label: destination, kind: "end", coordinates: { latitude: endLat, longitude: endLng }, order: 3 },
              ],
              updatedAt: nowIso,
              updatedAtTimestamp: nowTs,
              updatedByUid: actorUid,
            },
            { merge: true }
          );

          results.push({ rowNumber, status: routeExists ? "updated" : "created", id: routeRef.id });
          continue;
        }

        if (section === "stops") {
          const routeId = await resolveRouteIdByCode(row.routeCode);
          const name = asString(row.name, "name");
          const time = asString(row.time, "time");
          const latitude = Number(row.latitude);
          const longitude = Number(row.longitude);
          const order = Number(row.order);

          if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(time)) {
            throw new HttpsError("invalid-argument", "time invalido. Usa HH:MM");
          }
          if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
            throw new HttpsError("invalid-argument", "latitude/longitude invalidos para parada");
          }
          if (!Number.isFinite(order) || order <= 0) {
            throw new HttpsError("invalid-argument", "order invalido para parada");
          }

          const stopId = `${normalizeSlug(String(row.routeCode))}-stop-${order}`;
          const stopRef = db.collection("routes").doc(routeId).collection("stops").doc(stopId);
          const existing = await stopRef.get();
          const exists = existing.exists;

          await stopRef.set(
            {
              id: stopId,
              name,
              time,
              coordinates: { latitude, longitude },
              order,
              isActive: asBoolean(row.isActive, true),
              updatedAt: nowIso,
              updatedAtTimestamp: nowTs,
            },
            { merge: true }
          );

          await db.collection("routes").doc(routeId).set(
            {
              updatedAt: nowIso,
              updatedAtTimestamp: nowTs,
              updatedByUid: actorUid,
            },
            { merge: true }
          );

          results.push({ rowNumber, status: exists ? "updated" : "created", id: stopId });
          continue;
        }
      } catch (rowError) {
        const message = rowError instanceof HttpsError ? rowError.message : String((rowError as Error)?.message || rowError);
        results.push({ rowNumber, status: "error", message });
      }
    }

    const success = results.filter((result) => result.status !== "error");
    const created = results.filter((result) => result.status === "created");
    const updated = results.filter((result) => result.status === "updated");
    const errors = results.filter((result) => result.status === "error");

    const importSessionRef = await db.collection("audit_logs").add({
      actorUid,
      action: "batch_import",
      entity: section,
      entityId: `import-${section}-${nowTs.toMillis()}`,
      metadata: {
        section,
        mode: "upsert",
        totalRows: rows.length,
        successCount: success.length,
        createdCount: created.length,
        updatedCount: updated.length,
        errorCount: errors.length,
        sampleErrors: errors.slice(0, 20),
      },
      createdAt: nowIso,
      createdAtTimestamp: nowTs,
    });

    return {
      ok: true,
      section,
      importSessionId: importSessionRef.id,
      summary: {
        totalRows: rows.length,
        successCount: success.length,
        createdCount: created.length,
        updatedCount: updated.length,
        errorCount: errors.length,
      },
      results,
    };
  } catch (error) {
    logger.error("batchImportAdmin error", error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError("internal", "Error en la importacion masiva");
  }
});