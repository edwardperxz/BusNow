import type { Language } from '../../../context/SettingsContext';

/** Un bloque de contenido: encabezado + cuerpo (párrafos separados por \n\n). */
export interface ContentSection {
  heading: string;
  body: string;
}

export interface ContentDocument {
  title: string;
  /** Fecha de última actualización, mostrada bajo el título. */
  updatedAt: string;
  sections: ContentSection[];
}

const CONTACT_EMAIL = 'soporte@busnow.app';
const LAST_UPDATED = { es: '5 de agosto de 2025', en: 'August 5, 2025' };
const PRIVACY_UPDATED = { es: '8 de diciembre de 2026', en: 'December 8, 2026' };

/** Preguntas frecuentes. */
const FAQ: Record<Language, ContentDocument> = {
  es: {
    title: 'Preguntas frecuentes',
    updatedAt: LAST_UPDATED.es,
    sections: [
      {
        heading: '¿BusNow rastrea los buses en tiempo real?',
        body: 'Sí. Mostramos la posición aproximada de las unidades según la información disponible de cada ruta. La precisión depende de la señal GPS del conductor y de la cobertura de la red.',
      },
      {
        heading: '¿Necesito crear una cuenta para usar la app?',
        body: 'Te recomendamos crear una cuenta gratis: así usas el mapa y los tiempos de llegada sin límite, y guardas tus favoritos entre dispositivos. Como invitado dispones de 20 consultas de prueba. Cuando las agotes, seguirás pudiendo ver los horarios y las tarifas de las rutas, pero el mapa y el cálculo de tiempos de llegada quedarán disponibles solo al registrarte.',
      },
      {
        heading: '¿Qué significa el tiempo estimado de llegada?',
        body: 'El tiempo estimado indica cuántos minutos falta aproximadamente para que el bus llegue a tu parada de abordaje. Es una estimación basada en la distancia, la ruta y las condiciones de tráfico; puede variar.',
      },
      {
        heading: '¿Por qué a veces no veo buses en una ruta?',
        body: 'Puede que no haya unidades en servicio en ese momento, que el conductor no esté compartiendo su ubicación, o que la ruta esté fuera de horario. Intenta de nuevo más tarde.',
      },
      {
        heading: '¿Cómo activo las notificaciones de llegada?',
        body: 'Ve a Configuración → Preferencias → Notificaciones y actívalas. La app te pedirá permiso del sistema. Puedes desactivarlas en cualquier momento desde los Ajustes de tu teléfono.',
      },
      {
        heading: '¿La app funciona sin conexión?',
        body: 'Algunas funciones como el listado de rutas se almacenan temporalmente, pero el mapa en vivo y los tiempos de llegada requieren conexión a internet.',
      },
      {
        heading: '¿Cómo reporto un problema o sugiero una mejora?',
        body: `Escríbenos a ${CONTACT_EMAIL} desde Configuración → Soporte → Contáctanos. Toda retroalimentación nos ayuda a mejorar el servicio.`,
      },
    ],
  },
  en: {
    title: 'Frequently asked questions',
    updatedAt: LAST_UPDATED.en,
    sections: [
      {
        heading: 'Does BusNow track buses in real time?',
        body: 'Yes. We show the approximate position of buses based on the data available for each route. Accuracy depends on the driver’s GPS signal and network coverage.',
      },
      {
        heading: 'Do I need an account to use the app?',
        body: 'We recommend creating a free account: that way you use the map and arrival times without limits and keep your favorites across devices. As a guest you get 20 trial lookups. Once you use them up, you can still see route schedules and fares, but the map and arrival-time calculation become available only when you sign up.',
      },
      {
        heading: 'What does the estimated time of arrival mean?',
        body: 'The estimated time shows roughly how many minutes until the bus reaches your boarding stop. It is an estimate based on distance, route and traffic conditions, and may change.',
      },
      {
        heading: 'Why do I sometimes see no buses on a route?',
        body: 'There may be no buses in service at that moment, the driver may not be sharing their location, or the route may be off-schedule. Please try again later.',
      },
      {
        heading: 'How do I enable arrival notifications?',
        body: 'Go to Settings → Preferences → Notifications and turn them on. The app will ask for system permission. You can disable them anytime from your phone’s settings.',
      },
      {
        heading: 'Does the app work offline?',
        body: 'Some features such as the route list are cached temporarily, but the live map and arrival times require an internet connection.',
      },
      {
        heading: 'How do I report a problem or suggest an improvement?',
        body: `Email us at ${CONTACT_EMAIL} from Settings → Support → Contact us. All feedback helps us improve the service.`,
      },
    ],
  },
};

/** Política de privacidad. Debe coincidir con public/privacy.html. */
const PRIVACY: Record<Language, ContentDocument> = {
  es: {
    title: 'Política de privacidad',
    updatedAt: PRIVACY_UPDATED.es,
    sections: [
      {
        heading: '1. Datos de tu cuenta',
        body: 'Puedes usar BusNow como invitado, sin cuenta. Si te registras, o si la administración crea tu cuenta de conductor, guardamos:\n\n• Nombre, correo electrónico y tipo de cuenta. La contraseña la gestiona Firebase Authentication; no la vemos.\n• En cuentas de conductor, el número de bus y la ciudad asignados.\n• Tus rutas favoritas y las solicitudes de soporte que se registren a tu nombre.',
      },
      {
        heading: '2. Ubicación de pasajeros',
        body: 'Si das permiso, usamos la ubicación de tu dispositivo, que puede ser precisa, mientras usas la app: para centrar el mapa, encontrar paradas y rutas cercanas y calcular tiempos de llegada. Para ello las coordenadas se envían a nuestro servidor y a los proveedores de mapas y rutas indicados más abajo. Si no das permiso, puedes seguir usando la app con funciones limitadas.',
      },
      {
        heading: '3. Ubicación de conductores, también en segundo plano',
        body: 'Cuando un conductor inicia el servicio, la app recoge su ubicación precisa, velocidad, dirección y precisión del GPS, y sigue haciéndolo con la app en segundo plano o la pantalla apagada hasta que detiene el servicio. El sistema lo indica con una notificación o un indicador de ubicación.\n\nLa posición del bus, su número y su ruta se muestran en el mapa a cualquier persona que use BusNow. La posición se retira tras unos 10 minutos sin actualizaciones. También registramos tiempos de recorrido y paso por paradas (hasta 30 días) y, si el conductor reporta un incidente, su tipo, lugar, ruta y el número del bus (no su cuenta).',
      },
      {
        heading: '4. Historial de búsquedas e identificador del dispositivo',
        body: 'Tu historial de búsquedas se guarda en tu dispositivo y puedes borrarlo desde la app.\n\nAparte, para mejorar el servicio, enviamos a nuestra base de datos un registro de cada búsqueda sin tu nombre, correo ni cuenta: un identificador aleatorio que la app genera para el dispositivo, las coordenadas de origen y destino, la ruta y paradas elegidas y la fecha. Con ese identificador también contamos las consultas de prueba de los invitados. El texto de los lugares buscados puede guardarse en una caché compartida, sin asociarlo a ti.',
      },
      {
        heading: '5. Otros datos técnicos',
        body: 'Nuestros servidores procesan tu dirección IP e identificadores de sesión para operar el servicio, limitar abusos y diagnosticar errores. Las notificaciones de llegada se generan en tu propio dispositivo. No mostramos publicidad.',
      },
      {
        heading: '6. Para qué usamos los datos',
        body: 'Para identificarte, mostrar buses y rutas, calcular tiempos de llegada, atender solicitudes, proteger el servicio y mejorarlo. No vendemos tus datos personales.',
      },
      {
        heading: '7. Terceros que tratan datos',
        body: 'Para funcionar, BusNow usa estos servicios, que reciben los datos necesarios para su tarea (incluida tu dirección IP):\n\n• Google Firebase: cuentas, base de datos y servidor.\n• Supabase: datos de rutas y registros de búsqueda y de uso.\n• Google Places y Google Routes: texto buscado y coordenadas.\n• Geoapify, Nominatim (OpenStreetMap) y OSRM: búsqueda de lugares y cálculo de trayectos.\n• Google Maps (Android), Apple Maps (iOS), OpenFreeMap, CARTO y unpkg (web): mapas y sus recursos.\n• Expo: actualizaciones de la app.\n• Google reCAPTCHA (solo en la web, cuando está activado): protección contra abusos.\n\nEstos proveedores pueden tratar los datos fuera de Panamá.',
      },
      {
        heading: '8. Eliminar tu cuenta',
        body: `Puedes eliminarla en la app: Perfil → Eliminar mi cuenta. Si estás en modo conductor, sal de él primero. También puedes pedirlo a ${CONTACT_EMAIL} desde el correo de tu cuenta.\n\nSe borran tu cuenta, perfil, favoritos, tus solicitudes de soporte y las notificaciones dirigidas a ti, y los datos de tu cuenta guardados en el dispositivo.\n\nSe conservan, sin vínculo con tu cuenta, registros operativos (buses, tiempos de recorrido, auditoría) y las respuestas que hayas dado a solicitudes de otras personas. También se conservan los registros de búsqueda asociados solo al identificador del dispositivo y registros técnicos de seguridad. Los reportes de incidentes se identifican solo con el número del bus.`,
      },
      {
        heading: '9. Tus derechos y contacto',
        body: `Puedes pedir acceso, corrección o eliminación de tus datos, o hacer preguntas sobre esta política, escribiendo a ${CONTACT_EMAIL}. Aplicamos medidas razonables para proteger tu información, aunque ningún sistema es infalible.`,
      },
    ],
  },
  en: {
    title: 'Privacy policy',
    updatedAt: PRIVACY_UPDATED.en,
    sections: [
      {
        heading: '1. Your account data',
        body: 'You can use BusNow as a guest, without an account. If you sign up, or the administration creates your driver account, we store:\n\n• Name, email address and account type. Your password is handled by Firebase Authentication; we do not see it.\n• For driver accounts, the assigned bus number and city.\n• Your favorite routes and any support requests filed under your name.',
      },
      {
        heading: '2. Passenger location',
        body: 'If you grant permission, we use your device location, which can be precise, while you use the app: to center the map, find nearby stops and routes and calculate arrival times. For this, coordinates are sent to our server and to the map and routing providers listed below. Without permission you can still use the app with limited features.',
      },
      {
        heading: '3. Driver location, including in the background',
        body: 'When a driver starts the service, the app collects their precise location, speed, heading and GPS accuracy, and keeps doing so while the app is in the background or the screen is off, until the driver stops the service. The system shows a notification or location indicator.\n\nThe bus position, number and route are shown on the map to anyone using BusNow. The position is removed after about 10 minutes without updates. We also record trip timings and stop passages (up to 30 days) and, if the driver reports an incident, its type, place, route and the bus number (not the account).',
      },
      {
        heading: '4. Search history and device identifier',
        body: 'Your search history is stored on your device and you can delete it from the app.\n\nSeparately, to improve the service, we send our database a record of each search without your name, email or account: a random identifier the app generates for the device, origin and destination coordinates, the chosen route and stops, and the date. We also use that identifier to count guest trial lookups. The text of searched places may be kept in a shared cache that is not linked to you.',
      },
      {
        heading: '5. Other technical data',
        body: 'Our servers process your IP address and session identifiers to run the service, limit abuse and diagnose errors. Arrival notifications are generated on your own device. We show no advertising.',
      },
      {
        heading: '6. How we use data',
        body: 'To identify you, show buses and routes, calculate arrival times, handle requests, protect the service and improve it. We do not sell your personal data.',
      },
      {
        heading: '7. Third parties that process data',
        body: 'To work, BusNow uses these services, which receive the data needed for their task (including your IP address):\n\n• Google Firebase: accounts, database and server.\n• Supabase: route data and search and usage records.\n• Google Places and Google Routes: search text and coordinates.\n• Geoapify, Nominatim (OpenStreetMap) and OSRM: place search and route calculation.\n• Google Maps (Android), Apple Maps (iOS), OpenFreeMap, CARTO and unpkg (web): maps and their assets.\n• Expo: app updates.\n• Google reCAPTCHA (web only, when enabled): abuse protection.\n\nThese providers may process data outside Panama.',
      },
      {
        heading: '8. Deleting your account',
        body: `You can delete it in the app: Profile → Delete my account. If you are in driver mode, leave it first. You can also ask at ${CONTACT_EMAIL} from your account email address.\n\nThis deletes your account, profile, favorites, your support requests and notifications addressed to you, and your account data stored on the device.\n\nWe keep, no longer linked to your account, operational records (buses, trip timings, audit) and replies you wrote on other people's requests. We also keep search records tied only to the device identifier and technical security records. Incident reports are identified only by the bus number.`,
      },
      {
        heading: '9. Your rights and contact',
        body: `You can request access, correction or deletion of your data, or ask about this policy, by writing to ${CONTACT_EMAIL}. We apply reasonable measures to protect your information, although no system is foolproof.`,
      },
    ],
  },
};

/** Términos de uso. */
const TERMS: Record<Language, ContentDocument> = {
  es: {
    title: 'Términos de uso',
    updatedAt: LAST_UPDATED.es,
    sections: [
      {
        heading: '1. Aceptación',
        body: 'Al usar BusNow aceptas estos términos. Si no estás de acuerdo, por favor no utilices la aplicación.',
      },
      {
        heading: '2. Naturaleza del servicio',
        body: 'BusNow es una herramienta informativa. Los tiempos de llegada, posiciones de buses y rutas son estimaciones basadas en los datos disponibles y pueden no reflejar la situación real en todo momento. No garantizamos exactitud absoluta.',
      },
      {
        heading: '3. Uso responsable',
        body: 'Te comprometes a usar la app de forma lícita y a no interferir con su funcionamiento. La información se ofrece como apoyo; planifica tus viajes considerando posibles variaciones.',
      },
      {
        heading: '4. Limitación de responsabilidad',
        body: 'BusNow no se hace responsable de pérdidas o inconvenientes derivados de decisiones tomadas con base en la información mostrada, como buses perdidos o retrasos.',
      },
      {
        heading: '5. Cambios',
        body: 'Podemos actualizar estos términos y la app en cualquier momento. El uso continuado tras los cambios implica su aceptación.',
      },
      {
        heading: '6. Contacto',
        body: `Para consultas sobre estos términos, escríbenos a ${CONTACT_EMAIL}.`,
      },
    ],
  },
  en: {
    title: 'Terms of use',
    updatedAt: LAST_UPDATED.en,
    sections: [
      {
        heading: '1. Acceptance',
        body: 'By using BusNow you accept these terms. If you disagree, please do not use the app.',
      },
      {
        heading: '2. Nature of the service',
        body: 'BusNow is an informational tool. Arrival times, bus positions and routes are estimates based on available data and may not reflect the real situation at all times. We do not guarantee absolute accuracy.',
      },
      {
        heading: '3. Responsible use',
        body: 'You agree to use the app lawfully and not to interfere with its operation. The information is provided as support; plan your trips accounting for possible variations.',
      },
      {
        heading: '4. Limitation of liability',
        body: 'BusNow is not liable for losses or inconvenience arising from decisions made based on the information shown, such as missed buses or delays.',
      },
      {
        heading: '5. Changes',
        body: 'We may update these terms and the app at any time. Continued use after changes implies acceptance.',
      },
      {
        heading: '6. Contact',
        body: `For questions about these terms, email us at ${CONTACT_EMAIL}.`,
      },
    ],
  },
};

export const SUPPORT_EMAIL = CONTACT_EMAIL;

export const getFaqDocument = (lang: Language): ContentDocument => FAQ[lang] ?? FAQ.es;
export const getPrivacyDocument = (lang: Language): ContentDocument => PRIVACY[lang] ?? PRIVACY.es;
export const getTermsDocument = (lang: Language): ContentDocument => TERMS[lang] ?? TERMS.es;
