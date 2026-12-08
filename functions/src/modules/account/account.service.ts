import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore, type Query, type DocumentReference } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";

/** Firestore admite 500 operaciones por lote. */
const BATCH_SIZE = 400;

type Patch = Record<string, unknown>;

async function updateInBatches(refs: DocumentReference[], patch: Patch): Promise<void> {
  const db = getFirestore();
  for (let start = 0; start < refs.length; start += BATCH_SIZE) {
    const batch = db.batch();
    refs.slice(start, start + BATCH_SIZE).forEach((ref) => batch.update(ref, patch));
    await batch.commit();
  }
}

async function anonymize(query: Query, patch: Patch): Promise<void> {
  const snap = await query.get();
  await updateInBatches(snap.docs.map((docSnap) => docSnap.ref), patch);
}

/**
 * Impide que el sistema se quede sin administradores. Va en una transacción y marca la cuenta como
 * "en eliminación" para que dos admins que se borran a la vez no se cuenten el uno al otro.
 *
 * @returns true si se marcó la cuenta (hay que desmarcarla si la eliminación falla).
 */
export async function reserveAdminDeletion(uid: string): Promise<boolean> {
  const db = getFirestore();
  const ownRef = db.collection("users").doc(uid);

  return db.runTransaction(async (tx) => {
    const own = await tx.get(ownRef);
    if (own.data()?.role !== "admin") return false;

    const admins = await tx.get(db.collection("users").where("role", "==", "admin"));
    const hasAnotherAdmin = admins.docs.some((docSnap) => {
      const data = docSnap.data();
      return docSnap.id !== uid && data.isActive !== false && data.deletionPending !== true;
    });
    if (!hasAnotherAdmin) {
      throw new HttpsError(
        "failed-precondition",
        "Eres el único administrador. Asigna otro antes de eliminar tu cuenta.",
        { reason: "last-admin" }
      );
    }

    tx.update(ownRef, { deletionPending: true });
    return true;
  });
}

export async function releaseAdminDeletion(uid: string): Promise<void> {
  await getFirestore().collection("users").doc(uid).update({ deletionPending: FieldValue.delete() });
}

/** Borra o desvincula todo lo que apunta a `uid` fuera de `users/{uid}`. */
async function detachUserReferences(uid: string): Promise<void> {
  const db = getFirestore();

  // Tickets propios: el asunto y la descripción son texto libre del usuario, se borran enteros.
  const ownTickets = await db.collection("support_tickets").where("createdBy", "==", uid).get();
  for (const ticket of ownTickets.docs) {
    await db.recursiveDelete(ticket.ref);
  }
  await anonymize(db.collection("support_tickets").where("assignedTo", "==", uid), { assignedTo: null });

  // Respuestas en tickets ajenos. Se filtra en memoria para no depender de un índice de grupo de
  // colecciones sin desplegar, que haría fallar todas las eliminaciones.
  const responses = await db.collectionGroup("responses").select("authorUid").get();
  await updateInBatches(
    responses.docs.filter((docSnap) => docSnap.data().authorUid === uid).map((docSnap) => docSnap.ref),
    { authorUid: null }
  );

  const received = await db.collection("notifications").where("targetUid", "==", uid).get();
  for (const notification of received.docs) {
    await notification.ref.delete();
  }
  await anonymize(db.collection("notifications").where("createdBy", "==", uid), { createdBy: null });

  // El bus es del operador: se conserva, pero deja de estar ligado a la persona y sale de servicio.
  await anonymize(db.collection("buses").where("driverUid", "==", uid), {
    driverUid: null,
    updatedByUid: null,
    status: "inactive",
    isActive: false,
    heading: null,
    speed: null,
    accuracy: null,
  });
  await anonymize(db.collection("buses").where("updatedByUid", "==", uid), { updatedByUid: null });

  await anonymize(db.collection("bus_timings").where("createdBy", "==", uid), { createdBy: null });
  await anonymize(db.collection("audit_logs").where("actorUid", "==", uid), { actorUid: null });
  await anonymize(db.collection("routes").where("createdBy", "==", uid), { createdBy: null });
  await anonymize(db.collection("routes").where("updatedByUid", "==", uid), { updatedByUid: null });
  await anonymize(db.collection("users").where("updatedByUid", "==", uid), { updatedByUid: null });
}

/**
 * Elimina la cuenta. La cuenta de Auth se borra al final: si algo falla antes, la persona conserva
 * su sesión y puede reintentar (todos los pasos son repetibles).
 */
export async function deleteAccountData(uid: string): Promise<void> {
  await detachUserReferences(uid);

  const db = getFirestore();
  // recursiveDelete arrastra también las subcolecciones (favoritos).
  await db.recursiveDelete(db.collection("users").doc(uid));

  await getAuth()
    .deleteUser(uid)
    .catch((error: { code?: string }) => {
      if (error?.code !== "auth/user-not-found") throw error;
    });
}
