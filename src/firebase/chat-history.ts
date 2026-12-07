import {
  addDoc,
  collection,
  doc,
  getDocs,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';

export type StoredChatMessage = {
  id?: string;
  farmerId?: string;
  role: 'user' | 'assistant';
  content: string;
  contentLocal?: string;
  clientId: number;
  createdAt: string;
  language: string;
  sessionId: string | null;
  translations?: Record<string, string>;
  translationSourceFingerprints?: Record<string, string>;
};

export function chatHistoryPath(farmerId: string) {
  if (!farmerId.trim()) throw new Error('A Firebase UID is required for chat history.');
  return `farmers/${farmerId}/chat_messages`;
}

/** Select only messages owned by this path/UID and this active crop-session view. */
export function selectOwnedChatHistory(
  farmerId: string,
  sessionId: string | null,
  documents: StoredChatMessage[],
  maximum = 20,
) {
  return documents
    .filter(message =>
      (message.farmerId == null || message.farmerId === farmerId) &&
      (message.sessionId ?? null) === sessionId &&
      (message.role === 'user' || message.role === 'assistant') &&
      typeof message.content === 'string',
    )
    .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
    .slice(-maximum);
}

export function searchFarmerQuestions(farmerId: string, documents: StoredChatMessage[], query: string) {
  const search = query.trim().normalize('NFC').toLowerCase();
  return documents
    .filter(message =>
      message.farmerId === farmerId
      && message.role === 'user'
      && typeof message.content === 'string'
      && message.content.normalize('NFC').toLowerCase().includes(search),
    )
    .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')))
    .slice(0, 50);
}

export async function saveChatMessage(
  db: Firestore,
  farmerId: string,
  message: Omit<StoredChatMessage, 'id' | 'farmerId'>,
) {
  if (!farmerId.trim() || !message.content.trim()) throw new Error('Invalid chat message.');
  return addDoc(collection(db, 'farmers', farmerId, 'chat_messages'), {
    farmerId,
    role: message.role,
    content: message.content,
    ...(message.contentLocal ? { contentLocal: message.contentLocal } : {}),
    ...(message.translations ? { translations: message.translations } : {}),
    clientId: message.clientId,
    createdAt: message.createdAt,
    language: message.language,
    sessionId: message.sessionId,
  });
}

export async function saveChatTranslation(db: Firestore, farmerId: string, messageId: string, language: string, text: string, sourceFingerprint: string) {
  if (!farmerId.trim() || !messageId.trim() || !language.trim() || !text.trim()) throw new Error('Invalid chat translation.');
  const batch = writeBatch(db);
  batch.update(doc(db, 'farmers', farmerId, 'chat_messages', messageId), { [`translations.${language}`]: text, [`translationSourceFingerprints.${language}`]: sourceFingerprint });
  await batch.commit();
}

/** Delete only the current UID's current session/general conversation. */
export async function clearChatHistory(db: Firestore, farmerId: string, sessionId: string | null) {
  const reference = collection(db, 'farmers', farmerId, 'chat_messages');
  const snapshot = await getDocs(reference);
  const owned = snapshot.docs.filter(item => (item.data().sessionId ?? null) === sessionId);
  for (let offset = 0; offset < owned.length; offset += 450) {
    const batch = writeBatch(db);
    for (const item of owned.slice(offset, offset + 450)) batch.delete(doc(reference, item.id));
    await batch.commit();
  }
  return owned.length;
}
