import { getApps, initializeApp } from "firebase-admin/app";

// Inicializar Firebase Admin SDK antes de cualquier importación que lo use.
// En Cloud Functions, initializeApp() sin argumentos usa las credenciales de entorno.
if (!getApps().length) {
  initializeApp();
}

import { deleteMyAccount } from "./modules/account/account.controller";
import { updateDriverLocation } from "./modules/drivers/driver.controller";
import { cleanupInactiveBuses } from "./modules/drivers/cleanup";
import { calculateETA, getRouteDirections } from "./modules/eta/eta.controller";
import { googlePlacesAutocomplete, placeDetails, placesAutocomplete, reversePlaceLookup } from "./modules/places/places.controller";
import { createRoute, deleteRoute, getAdminRoutes, getRoutes, getRouteDetail, updateRoute } from "./modules/routes/routes.controller";
import {
  addTicketResponse,
  assignCityToUser,
  assignTicket,
  batchImportAdmin,
  auditChange,
  calculateBusTiming,
  createUserAdmin,
  createCityAdmin,
  cleanupOldLogs,
  cleanupOldTimings,
  createTicket,
  deleteBusAdmin,
  deleteCityAdmin,
  deleteTicketAdmin,
  deleteUserAdmin,
  detectStopPassage,
  getBusesByCity,
  getRoutesByCity,
  sendNotification,
  sendTopicNotification,
  updateBusAdmin,
  updateCityAdmin,
  updateUserAdmin,
} from "./modules/operations/operations.controller";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
import { purgeExpiredDirectionsCache, purgeExpiredETACache } from "./modules/eta/eta.repository";

export {
  calculateETA,
  getRouteDirections,
  placesAutocomplete,
  googlePlacesAutocomplete,
  placeDetails,
  reversePlaceLookup,
  updateDriverLocation,
  deleteMyAccount,
  getRoutes,
  getAdminRoutes,
  getRouteDetail,
  createRoute,
  updateRoute,
  deleteRoute,
  createUserAdmin,
  updateUserAdmin,
  deleteUserAdmin,
  assignCityToUser,
  calculateBusTiming,
  detectStopPassage,
  sendNotification,
  sendTopicNotification,
  createTicket,
  addTicketResponse,
  assignTicket,
  deleteTicketAdmin,
  batchImportAdmin,
  createCityAdmin,
  updateCityAdmin,
  deleteCityAdmin,
  updateBusAdmin,
  deleteBusAdmin,
  auditChange,
  getRoutesByCity,
  getBusesByCity,
  cleanupOldTimings,
  cleanupOldLogs,
  cleanupInactiveBuses,
};

// Limpieza de cache ETA/direcciones expirado — se ejecuta cada 5 minutos
export const cleanupETACache = onSchedule("every 5 minutes", async () => {
  const [etaDeleted, directionsDeleted] = await Promise.all([
    purgeExpiredETACache(),
    purgeExpiredDirectionsCache(),
  ]);
  logger.info(`[ETACache] Purged ${etaDeleted} ETA + ${directionsDeleted} directions expired entries`);
});
