// Textos del recorrido. Solo describen lo que la app hace hoy y para quién está pensada.
import type { ImageSourcePropType } from 'react-native';
import type { Ionicons } from '@expo/vector-icons';
import type { Language } from '../../services/i18n';

type Icon = React.ComponentProps<typeof Ionicons>['name'];

export type TourStep = { label: string; title: string; body: string } & (
  | { kind: 'intro' }
  | { kind: 'screen'; image: ImageSourcePropType }
  | { kind: 'list'; items: Array<{ icon: Icon; title: string; text: string }> }
);

const SCREENS = {
  es: {
    search: require('./screens/es/search.jpg'),
    trip: require('./screens/es/trip.jpg'),
    eta: require('./screens/es/eta.jpg'),
    route: require('./screens/es/route.jpg'),
  },
  en: {
    search: require('./screens/en/search.jpg'),
    trip: require('./screens/en/trip.jpg'),
    eta: require('./screens/en/eta.jpg'),
    route: require('./screens/en/route.jpg'),
  },
};

export const TOUR_STEPS: Record<Language, TourStep[]> = {
  es: [
    {
      kind: 'intro',
      label: 'El problema',
      title: '¿Cuándo pasa el bus?',
      body: 'En la parada no sabes si el bus ya pasó, cuánto falta o si ese es el que te sirve. BusNow quiere responderlo desde tu teléfono. Hoy es un proyecto piloto en Chiriquí, Panamá, con las rutas David–Boquete y David–San Carlitos.',
    },
    {
      kind: 'screen',
      label: 'Paso 1',
      title: 'Di a dónde vas',
      body: 'Escribe tu destino y BusNow busca qué ruta te lleva desde donde estás.',
      image: SCREENS.es.search,
    },
    {
      kind: 'screen',
      label: 'Paso 2',
      title: 'Mira tu viaje completo',
      body: 'Dónde subir, dónde bajar, cuánto tarda, cuánto cuesta y, si hace falta, cuánto caminar o dónde cambiar de bus.',
      image: SCREENS.es.trip,
    },
    {
      kind: 'screen',
      label: 'Paso 3',
      title: 'Espera sabiendo cuánto falta',
      body: 'Cuando el conductor comparte su ubicación, ves en cuántos minutos llega a tu parada y puedes pedir un aviso con la app abierta.',
      image: SCREENS.es.eta,
    },
    {
      kind: 'screen',
      label: 'También',
      title: 'Horarios y tarifas a mano',
      body: 'Cada ruta muestra sus paradas, las salidas del día y el precio del pasaje, aunque ningún bus esté transmitiendo.',
      image: SCREENS.es.route,
    },
    {
      kind: 'list',
      label: 'Por dentro',
      title: 'Cómo funciona',
      body: 'Tres piezas conectadas:',
      items: [
        { icon: 'bus-outline', title: 'El conductor', text: 'Activa su servicio y su teléfono comparte la posición del bus.' },
        { icon: 'phone-portrait-outline', title: 'El pasajero', text: 'Recibe el tiempo de llegada calculado sobre el recorrido real. No necesita cuenta.' },
        { icon: 'settings-outline', title: 'La operación', text: 'Un panel administra rutas, paradas, horarios, tarifas y avisos.' },
      ],
    },
    {
      kind: 'list',
      label: 'Para quién',
      title: 'A quién ayuda',
      body: 'Está pensada para:',
      items: [
        { icon: 'briefcase-outline', title: 'Quien va a trabajar o estudiar', text: 'Sale de casa a la hora justa y espera menos en la calle.' },
        { icon: 'compass-outline', title: 'Visitantes y turistas', text: 'Se mueven en bus sin conocer las paradas ni preguntar.' },
        { icon: 'people-outline', title: 'Personas mayores y familias', text: 'Saben cuándo salir a la parada y cuánto llevar para el pasaje.' },
        { icon: 'speedometer-outline', title: 'Conductores y transportistas', text: 'Dan información a sus pasajeros y avisan de cambios o incidentes.' },
      ],
    },
  ],
  en: [
    {
      kind: 'intro',
      label: 'The problem',
      title: 'When is the bus coming?',
      body: "At the stop you don't know whether the bus already left, how long it will take, or if it is the one you need. BusNow aims to answer that on your phone. Today it is a pilot project in Chiriquí, Panama, covering the David–Boquete and David–San Carlitos routes.",
    },
    {
      kind: 'screen',
      label: 'Step 1',
      title: 'Say where you are going',
      body: 'Type your destination and BusNow finds the route that takes you there from where you are.',
      image: SCREENS.en.search,
    },
    {
      kind: 'screen',
      label: 'Step 2',
      title: 'See your whole trip',
      body: 'Where to get on and off, how long it takes, what it costs and, if needed, how far to walk or where to change buses.',
      image: SCREENS.en.trip,
    },
    {
      kind: 'screen',
      label: 'Step 3',
      title: 'Wait knowing how long',
      body: 'When the driver shares their location, you see how many minutes until the bus reaches your stop and can ask for an alert while the app is open.',
      image: SCREENS.en.eta,
    },
    {
      kind: 'screen',
      label: 'Also',
      title: 'Timetables and fares at hand',
      body: 'Each route lists its stops, the departures of the day and the fare, even when no bus is sharing its location.',
      image: SCREENS.en.route,
    },
    {
      kind: 'list',
      label: 'Under the hood',
      title: 'How it works',
      body: 'Three connected pieces:',
      items: [
        { icon: 'bus-outline', title: 'The driver', text: 'Starts their shift and their phone shares the bus position.' },
        { icon: 'phone-portrait-outline', title: 'The passenger', text: 'Gets the arrival time calculated along the real route. No account needed.' },
        { icon: 'settings-outline', title: 'Operations', text: 'A panel manages routes, stops, timetables, fares and notices.' },
      ],
    },
    {
      kind: 'list',
      label: 'Who it is for',
      title: 'Who it helps',
      body: 'It is designed for:',
      items: [
        { icon: 'briefcase-outline', title: 'People going to work or school', text: 'Leave home at the right time and wait less on the street.' },
        { icon: 'compass-outline', title: 'Visitors and tourists', text: 'Get around by bus without knowing the stops or having to ask.' },
        { icon: 'people-outline', title: 'Older people and families', text: 'Know when to head to the stop and how much the fare is.' },
        { icon: 'speedometer-outline', title: 'Drivers and operators', text: 'Keep passengers informed and report changes or incidents.' },
      ],
    },
  ],
};

export const UI = {
  es: {
    next: 'Siguiente', back: 'Atrás', skip: 'Saltar', toFeedback: 'Dar mi opinión',
    feedbackTitle: '¿Te parece una buena idea?',
    feedbackBody: 'Tu respuesta ayuda a decidir si seguimos. Es anónima: no pedimos nombre ni correo.',
    answers: { yes: 'Sí', maybe: 'Tal vez', no: 'No' },
    roleTitle: '¿Cómo te mueves? (opcional)',
    roles: { rider: 'Uso el bus', transport: 'Soy transportista', other: 'Otro' },
    commentTitle: '¿Qué mejorarías o qué te falta? (opcional)',
    send: 'Enviar', sendError: 'No se pudo enviar. Revisa tu conexión e inténtalo de nuevo.',
    noThanks: 'Ahora no',
    thanksTitle: '¡Gracias!', thanksBody: 'Gracias por conocer BusNow.', skippedTitle: 'Eso es BusNow',
    explore: 'Explorar la app', again: 'Ver el recorrido otra vez',
  },
  en: {
    next: 'Next', back: 'Back', skip: 'Skip', toFeedback: 'Share my opinion',
    feedbackTitle: 'Do you think it is a good idea?',
    feedbackBody: 'Your answer helps us decide whether to keep going. It is anonymous: no name or email.',
    answers: { yes: 'Yes', maybe: 'Maybe', no: 'No' },
    roleTitle: 'How do you get around? (optional)',
    roles: { rider: 'I ride the bus', transport: 'I work in transport', other: 'Other' },
    commentTitle: 'What would you improve or what is missing? (optional)',
    send: 'Send', sendError: 'Could not send. Check your connection and try again.',
    noThanks: 'Not now',
    thanksTitle: 'Thank you!', thanksBody: 'Thanks for getting to know BusNow.', skippedTitle: "That's BusNow",
    explore: 'Explore the app', again: 'Watch the tour again',
  },
};
