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
        body: 'Te recomendamos crear una cuenta gratis: así usas el mapa y los tiempos de llegada sin límite, guardas favoritos y tu historial se mantiene entre dispositivos. Como invitado dispones de 20 consultas de prueba. Cuando las agotes, seguirás pudiendo ver los horarios y las tarifas de las rutas, pero el mapa y el cálculo de tiempos de llegada quedarán disponibles solo al registrarte.',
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
        body: 'We recommend creating a free account: that way you use the map and arrival times without limits, save favorites and your history carries across devices. As a guest you get 20 trial lookups. Once you use them up, you can still see route schedules and fares, but the map and arrival-time calculation become available only when you sign up.',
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

/** Política de privacidad. */
const PRIVACY: Record<Language, ContentDocument> = {
  es: {
    title: 'Política de privacidad',
    updatedAt: LAST_UPDATED.es,
    sections: [
      {
        heading: '1. Información que recopilamos',
        body: 'BusNow es una aplicación informativa de transporte público. Recopilamos el mínimo de datos necesarios para funcionar:\n\n• Ubicación aproximada del dispositivo (solo mientras usas el mapa) para mostrarte rutas y buses cercanos.\n• Datos de cuenta opcionales (nombre y correo) si decides registrarte.\n• Historial de búsquedas y rutas favoritas, almacenados en tu dispositivo y, si tienes cuenta, sincronizados de forma segura.',
      },
      {
        heading: '2. Cómo usamos tu información',
        body: 'Usamos estos datos únicamente para ofrecerte tiempos de llegada, mostrar buses cercanos, recordar tus preferencias y mejorar el servicio. No vendemos tus datos personales a terceros.',
      },
      {
        heading: '3. Ubicación',
        body: 'La ubicación se usa solo mientras la app está en uso para calcular distancias y tiempos de llegada. Puedes revocar el permiso de ubicación en cualquier momento desde los Ajustes de tu teléfono; la app seguirá funcionando con funciones limitadas.',
      },
      {
        heading: '4. Notificaciones',
        body: 'Si activas las notificaciones, podremos avisarte cuando tu bus esté cerca. Puedes desactivarlas cuando quieras desde Configuración o los Ajustes del sistema.',
      },
      {
        heading: '5. Almacenamiento y seguridad',
        body: 'Aplicamos medidas razonables para proteger tu información. Los datos de cuenta se gestionan mediante proveedores de autenticación seguros. Ningún método de transmisión es 100% infalible, pero trabajamos para mantener tu información protegida.',
      },
      {
        heading: '6. Tus derechos',
        body: 'Puedes acceder, corregir o eliminar tus datos de cuenta en cualquier momento. Para solicitar la eliminación de tu cuenta y datos asociados, contáctanos.',
      },
      {
        heading: '7. Contacto',
        body: `Si tienes preguntas sobre esta política, escríbenos a ${CONTACT_EMAIL}.`,
      },
    ],
  },
  en: {
    title: 'Privacy policy',
    updatedAt: LAST_UPDATED.en,
    sections: [
      {
        heading: '1. Information we collect',
        body: 'BusNow is an informational public-transit app. We collect the minimum data needed to work:\n\n• Approximate device location (only while you use the map) to show nearby routes and buses.\n• Optional account data (name and email) if you choose to sign up.\n• Search history and favorite routes, stored on your device and, if you have an account, securely synced.',
      },
      {
        heading: '2. How we use your information',
        body: 'We use this data solely to provide arrival times, show nearby buses, remember your preferences and improve the service. We do not sell your personal data to third parties.',
      },
      {
        heading: '3. Location',
        body: 'Location is used only while the app is in use to compute distances and arrival times. You can revoke location permission anytime from your phone settings; the app will keep working with limited features.',
      },
      {
        heading: '4. Notifications',
        body: 'If you enable notifications, we may alert you when your bus is near. You can disable them anytime from Settings or your system settings.',
      },
      {
        heading: '5. Storage and security',
        body: 'We apply reasonable measures to protect your information. Account data is handled through secure authentication providers. No transmission method is 100% foolproof, but we work to keep your information protected.',
      },
      {
        heading: '6. Your rights',
        body: 'You can access, correct or delete your account data at any time. To request deletion of your account and associated data, contact us.',
      },
      {
        heading: '7. Contact',
        body: `If you have questions about this policy, email us at ${CONTACT_EMAIL}.`,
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
