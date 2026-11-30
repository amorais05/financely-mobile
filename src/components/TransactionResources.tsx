import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { ReceiptCapture } from './ReceiptCapture';
import { CurrentLocation } from './CurrentLocation';
import { theme } from '../constants/theme';
import type { ResourceDraft } from '../services/transactionResources';

export function TransactionResources({ value, onChange, disabled = false }: {
  value: ResourceDraft; onChange: React.Dispatch<React.SetStateAction<ResourceDraft>>; disabled?: boolean;
}) {
  if (Platform.OS === 'web') return <Text style={styles.helper}>Recursos opcionais disponíveis no aplicativo iOS ou Android.</Text>;
  const reminder = value.reminder;
  return <View style={styles.stack}>
    <Text style={styles.title}>Recursos opcionais</Text>
    <Text style={styles.helper}>Comprovante, localização e lembrete ficam vinculados a este lançamento neste aparelho. Não são sincronizados com o Web. Salve o lançamento para gravar as alterações.</Text>
    <ReceiptCapture value={value.receipt} onChange={receipt => onChange(old => ({ ...old, receipt }))} disabled={disabled} />
    <CurrentLocation value={value.location} onChange={location => onChange(old => ({ ...old, location }))} disabled={disabled} />
    <Text style={styles.title}>Lembrete local</Text>
    {value.reminderDelay ? <Text style={styles.helper}>Será agendado ao salvar: {value.reminderDelay === 10 ? '10 segundos' : '1 dia'}.</Text> :
      reminder ? <Text style={styles.helper}>{reminder.scheduledAt > Date.now() ? 'Agendado para' : 'Horário do lembrete anterior'}: {new Date(reminder.scheduledAt).toLocaleString('pt-BR')}</Text> :
      <Text style={styles.helper}>Nenhum lembrete vinculado.</Text>}
    <View style={styles.row}>
      {[10, 86400].map(seconds => <Pressable key={seconds} accessibilityRole="button" disabled={disabled}
        onPress={() => onChange(old => ({ ...old, reminderDelay: seconds }))}
        style={[styles.button, value.reminderDelay === seconds && styles.active]}>
        <Text style={[styles.buttonText, value.reminderDelay === seconds && styles.activeText]}>{seconds === 10 ? 'Testar em 10 s' : 'Em 1 dia'}</Text>
      </Pressable>)}
    </View>
    {(reminder || value.reminderDelay) ? <Pressable accessibilityRole="button" disabled={disabled}
      onPress={() => onChange(old => ({ ...old, reminder: null, reminderDelay: null }))}><Text style={styles.remove}>Remover lembrete ao salvar</Text></Pressable> : null}
  </View>;
}
const styles = StyleSheet.create({
  stack: { gap: 14, borderTopWidth: 1, borderColor: theme.border, paddingTop: 14 },
  title: { fontSize: 17, color: theme.text, fontWeight: '800' },
  helper: { fontSize: 13, lineHeight: 19, color: theme.muted },
  row: { flexDirection: 'row', gap: 8 },
  button: { flex: 1, padding: 10, borderWidth: 1, borderColor: theme.primary, borderRadius: 12, alignItems: 'center' },
  buttonText: { fontSize: 13, fontWeight: '700', color: theme.primary },
  active: { backgroundColor: theme.primary },
  activeText: { color: theme.white },
  remove: { color: theme.expense, fontWeight: '700', fontSize: 13 },
});
