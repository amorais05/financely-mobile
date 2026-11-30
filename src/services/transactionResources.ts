import { Directory, File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { scheduleFinancialReminder, type CapturedReceipt, type CurrentLocation } from './nativeResources';

type Reminder = { id: string; scheduledAt: number };
export type ResourceDraft = {
  receipt: CapturedReceipt | null;
  location: CurrentLocation | null;
  reminder: Reminder | null;
  reminderDelay: number | null;
};
type StoredResources = { receipt: (Omit<CapturedReceipt, 'uri'> & { file: string }) | null; location: CurrentLocation | null; reminder: Reminder | null };
export const emptyResources = (): ResourceDraft => ({ receipt: null, location: null, reminder: null, reminderDelay: null });
function key(user: number, id: number) {
  if (![user, id].every(n => Number.isSafeInteger(n) && n > 0)) throw new Error('Identificador de lançamento inválido.');
  return `financely.resources.${user}.${id}`;
}
function folder(user: number, id: number) { return new Directory(Paths.document, 'financely-resources', String(user), String(id)); }
async function read(user: number, id: number): Promise<StoredResources | null> {
  const raw = await SecureStore.getItemAsync(key(user, id));
  return raw ? JSON.parse(raw) as StoredResources : null;
}
export async function loadResources(user: number, id: number): Promise<ResourceDraft> {
  if (Platform.OS === 'web') return emptyResources();
  const data = await read(user, id);
  if (!data) return emptyResources();
  let receipt: CapturedReceipt | null = null;
  if (data.receipt) {
    const { file, ...metadata } = data.receipt;
    const photo = new File(folder(user, id), file);
    if (photo.exists) receipt = { ...metadata, uri: photo.uri };
  }
  return { receipt, location: data.location, reminder: data.reminder, reminderDelay: null };
}
export const hasResources = (draft: ResourceDraft) => Boolean(draft.receipt || draft.location || draft.reminder || draft.reminderDelay);
export async function saveResources(user: number, id: number, draft: ResourceDraft): Promise<void> {
  if (Platform.OS === 'web') return;
  const old = await read(user, id);
  if (!old && !hasResources(draft)) return;
  const dir = folder(user, id);
  let newPhoto: File | null = null;
  let newReminder: Reminder | null = null;
  let storedReceipt: StoredResources['receipt'] = null;
  let reminder = draft.reminder;
  try {
    if (draft.receipt) {
      const oldFile = old?.receipt ? new File(dir, old.receipt.file) : null;
      if (oldFile?.exists && oldFile.uri === draft.receipt.uri) storedReceipt = old!.receipt;
      else {
        const { uri, ...metadata } = draft.receipt;
        const extension = /png/i.test(metadata.mimeType || '') ? 'png' : /heic|heif/i.test(metadata.mimeType || '') ? 'heic' : 'jpg';
        dir.create({ intermediates: true, idempotent: true });
        const name = `receipt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`;
        newPhoto = new File(dir, name);
        new File(uri).copy(newPhoto);
        storedReceipt = { ...metadata, fileName: null, file: name };
      }
    }
    if (draft.reminderDelay) {
      const scheduledAt = Date.now() + draft.reminderDelay * 1000;
      const notificationId = await scheduleFinancialReminder({
        seconds: draft.reminderDelay,
        title: 'Financely • Lembrete de lançamento',
        body: 'Confira seu lançamento no Financely.',
      });
      newReminder = { id: notificationId, scheduledAt };
      reminder = newReminder;
    }
    const data: StoredResources = { receipt: storedReceipt, location: draft.location, reminder };
    if (storedReceipt || draft.location || reminder) await SecureStore.setItemAsync(key(user, id), JSON.stringify(data));
    else await SecureStore.deleteItemAsync(key(user, id));
  } catch (error) {
    if (newPhoto?.exists) { try { newPhoto.delete(); } catch {} }
    if (newReminder) { try { await Notifications.cancelScheduledNotificationAsync(newReminder.id); } catch {} }
    throw error;
  }
  if (old?.receipt && old.receipt.file !== storedReceipt?.file) {
    try { const photo = new File(dir, old.receipt.file); if (photo.exists) photo.delete(); } catch {}
  }
  if (old?.reminder && old.reminder.id !== reminder?.id) await Notifications.cancelScheduledNotificationAsync(old.reminder.id).catch(() => undefined);
}
export async function deleteResources(user: number, id: number) {
  if (Platform.OS === 'web') return;
  const old = await read(user, id);
  if (old?.reminder) await Notifications.cancelScheduledNotificationAsync(old.reminder.id).catch(() => undefined);
  const dir = folder(user, id);
  if (dir.exists) dir.delete();
  await SecureStore.deleteItemAsync(key(user, id));
}
