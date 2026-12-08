import { collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, fn } from './firebaseApp';
import { callCallableWithPolicy } from './callableClient';
import { translate } from './i18n';

export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export interface Notice {
  id: string;
  title: string;
  body: string;
  createdAt: string;
}

export interface Ticket {
  id: string;
  subject: string;
  description: string;
  status: TicketStatus;
  createdAt: string;
}

export interface TicketMessage {
  id: string;
  message: string;
  fromSupport: boolean;
  createdAt: string;
}

const newestFirst = (a: { createdAt: string }, b: { createdAt: string }) => b.createdAt.localeCompare(a.createdAt);

/** Avisos publicados desde el panel. Requiere sesión (reglas de Firestore). */
export async function getNotices(): Promise<Notice[]> {
  // Dos igualdades y orden en el cliente: así no hace falta un índice compuesto.
  const snap = await getDocs(
    query(collection(db, 'notifications'), where('audience', '==', 'topic'), where('topic', '==', 'all')),
  );
  return snap.docs
    .map((d) => ({
      id: d.id,
      title: String(d.get('title') ?? ''),
      body: String(d.get('body') ?? ''),
      createdAt: String(d.get('createdAt') ?? ''),
    }))
    .sort(newestFirst);
}

export async function getMyTickets(uid: string): Promise<Ticket[]> {
  const snap = await getDocs(query(collection(db, 'support_tickets'), where('createdBy', '==', uid)));
  return snap.docs
    .map((d) => ({
      id: d.id,
      subject: String(d.get('subject') ?? ''),
      description: String(d.get('description') ?? ''),
      status: (d.get('status') ?? 'open') as TicketStatus,
      createdAt: String(d.get('createdAt') ?? ''),
    }))
    .sort(newestFirst);
}

export async function getTicketMessages(ticketId: string): Promise<TicketMessage[]> {
  const snap = await getDocs(
    query(collection(db, 'support_tickets', ticketId, 'responses'), orderBy('createdAtTimestamp', 'asc')),
  );
  return snap.docs.map((d) => ({
    id: d.id,
    message: String(d.get('message') ?? ''),
    fromSupport: d.get('authorRole') === 'admin',
    createdAt: String(d.get('createdAt') ?? ''),
  }));
}

// Sin reintentos: repetir una escritura crearía la consulta o el mensaje dos veces.
const ONCE = { maxRetries: 0 };

export async function createTicket(subject: string, description: string): Promise<void> {
  await callCallableWithPolicy(
    httpsCallable(fn, 'createTicket'),
    { subject, description },
    translate('support.sendError'),
    ONCE,
  );
}

export async function replyTicket(ticketId: string, message: string): Promise<void> {
  await callCallableWithPolicy(
    httpsCallable(fn, 'addTicketResponse'),
    { ticketId, message },
    translate('support.sendError'),
    ONCE,
  );
}
