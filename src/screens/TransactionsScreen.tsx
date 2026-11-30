import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { DateField } from '../components/DateField';
import { TransactionResources } from '../components/TransactionResources';
import { emptyResources, loadResources, saveResources, deleteResources } from '../services/transactionResources';
import { theme } from '../constants/theme';
import { friendlyError } from '../services/errors';
import { restoreSession, type Session } from '../services/auth';
import { listAccounts, listCategories, type AccountOption, type CategoryOption } from '../services/transactions';
import { deleteTransaction, loadTransactionHistory, updateTransaction, type HistoryTransaction, type TransactionUpdate } from '../services/transactionHistory';

const money = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const iso = (value: string) => String(value || '').split('T')[0];
const brDate = (value: string) => iso(value).split('-').reverse().join('/');
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(value + 'T12:00:00').getTime());
const toNumber = (value: string) => Number(value.trim().replace(/\./g, '').replace(',', '.'));

type SelectOption = { id: number; label: string };
function Choices({ items, value, onChange, allLabel }: { items: SelectOption[]; value: number | null; onChange: (id: number | null) => void; allLabel?: string }) {
  return <View style={styles.chips}>
    {allLabel ? <Pressable onPress={() => onChange(null)} style={[styles.chip, value === null && styles.activeChip]}><Text style={[styles.chipText, value === null && styles.activeText]}>{allLabel}</Text></Pressable> : null}
    {items.map(item => <Pressable key={item.id} onPress={() => onChange(item.id)} style={[styles.chip, value === item.id && styles.activeChip]}><Text style={[styles.chipText, value === item.id && styles.activeText]}>{item.label}</Text></Pressable>)}
  </View>;
}

export default function TransactionsScreen({ focusTransactionId, onFocusHandled }: { focusTransactionId?: number | null; onFocusHandled?: () => void }) {
  const [session, setSession] = useState<Session | null>(null);
  const [items, setItems] = useState<HistoryTransaction[]>([]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [type, setType] = useState<'Todos' | 'Entrada' | 'Saída'>('Todos');
  const [account, setAccount] = useState<number | null>(null);
  const [category, setCategory] = useState<number | null>(null);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [dateFilterError, setDateFilterError] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [form, setForm] = useState<TransactionUpdate>({ descricao: '', valor: 0, data_transacao: '', id_conta: 0, id_categoria: 0, tipo_movimento: 'Saída' });
  const [editValue, setEditValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [resources, setResources] = useState(emptyResources);
  const [resourceLoading, setResourceLoading] = useState(false);
  const [resourceError, setResourceError] = useState('');

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const saved = await restoreSession();
      if (!saved) throw new Error('Sessão expirada. Faça login novamente.');
      const [transactions, accountList, categoryList] = await Promise.all([loadTransactionHistory(saved), listAccounts(saved), listCategories(saved)]);
      setSession(saved);
      setItems(transactions);
      setAccounts(accountList);
      setCategories(categoryList);
    } catch (e) { setError(friendlyError(e, 'Falha ao buscar lançamentos.')); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const filtered = useMemo(() => items.filter(t => {
    const v = Number(t.valor);
    const date = iso(t.data_transacao);
    return t.descricao?.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR'))
      && (type === 'Todos' || (type === 'Entrada' ? v >= 0 : v < 0))
      && (account === null || Number(t.id_conta) === account)
      && (category === null || Number(t.id_categoria) === category)
      && (!start || date >= start) && (!end || date <= end);
  }), [items, query, type, account, category, start, end]);
  const incoming = filtered.reduce((sum, t) => sum + Math.max(0, Number(t.valor) || 0), 0);
  const outgoing = filtered.reduce((sum, t) => sum + Math.abs(Math.min(0, Number(t.valor) || 0)), 0);

  const beginEdit = useCallback((t: HistoryTransaction) => {
    setResourceLoading(true);
    setResourceError('');
    setResources(emptyResources());
    setEditing(Number(t.id_transacao));
    setForm({ descricao: t.descricao || '', valor: Math.abs(Number(t.valor)), data_transacao: iso(t.data_transacao), id_conta: Number(t.id_conta) || 0, id_categoria: Number(t.id_categoria) || 0, tipo_movimento: Number(t.valor) < 0 ? 'Saída' : 'Entrada' });
    setEditValue(String(Math.abs(Number(t.valor))).replace('.', ','));
  }, []);
  useEffect(() => {
    if (focusTransactionId == null || loading || error) return;
    const target = items.find(t => Number(t.id_transacao) === focusTransactionId);
    if (target) beginEdit(target);
    else Alert.alert('Lançamento não encontrado', 'Atualize o calendário e tente novamente.');
    onFocusHandled?.();
  }, [focusTransactionId, loading, error, items, beginEdit, onFocusHandled]);
  useEffect(() => {
    if (!session || editing === null) return;
    let active = true;
    setResourceLoading(true);
    setResourceError('');
    loadResources(Number(session.id_usuario), editing)
      .then(value => { if (active) setResources(value); })
      .catch(() => { if (active) setResourceError('Não foi possível carregar os recursos locais. Cancele e tente editar novamente.'); })
      .finally(() => { if (active) setResourceLoading(false); });
    return () => { active = false; };
  }, [session, editing]);
  const save = async () => {
    if (!session || editing === null || saving || resourceLoading || resourceError) return;
    const amount = toNumber(editValue);
    if (!form.descricao.trim() || !Number.isFinite(amount) || amount <= 0 || !validDate(form.data_transacao) || !form.id_conta || !form.id_categoria) {
      Alert.alert('Confira os dados', 'Preencha descrição, valor positivo, data, conta e categoria.'); return;
    }
    setSaving(true);
    try {
      await updateTransaction(session, editing, { ...form, valor: amount });
      try { await saveResources(Number(session.id_usuario), editing, resources); }
      catch { Alert.alert('Financeiro atualizado', 'Não foi possível salvar os recursos locais. Você pode tentar salvar novamente neste mesmo lançamento.'); return; }
      setEditing(null); await reload(); Alert.alert('Tudo certo!', 'Lançamento atualizado no Financely.');
    }
    catch (e) { Alert.alert('Erro ao salvar', friendlyError(e, 'Tente novamente.')); }
    finally { setSaving(false); }
  };
  const confirmDelete = (t: HistoryTransaction) => {
    Alert.alert('Excluir lançamento?', `Excluir definitivamente “${t.descricao}”? Isso atualizará o saldo da conta.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: async () => {
        if (!session) return;
        try {
          const id = Number(t.id_transacao);
          await deleteTransaction(session, id);
          try { await deleteResources(Number(session.id_usuario), id); }
          catch { Alert.alert('Lançamento excluído', 'Não foi possível remover todos os recursos locais deste lançamento.'); }
          await reload();
        }
        catch (e) { Alert.alert('Erro ao excluir', friendlyError(e, 'Tente novamente.')); }
      } },
    ]);
  };
  const pickStart = (date: string) => {
    if (end && date > end) { setDateFilterError('A data inicial não pode ser posterior à data final.'); return; }
    setStart(date);
    setDateFilterError('');
  };
  const pickEnd = (date: string) => {
    if (start && date < start) { setDateFilterError('A data final não pode ser anterior à data inicial.'); return; }
    setEnd(date);
    setDateFilterError('');
  };
  return <ScrollView key={editing === null ? 'history' : 'edit'} keyboardShouldPersistTaps="handled" style={styles.root} contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void reload()} />}>
    <Text style={styles.brand}>financely.</Text>
    <Text style={styles.heading}>{editing === null ? 'Seus lançamentos' : 'Editar lançamento'}</Text>
    {focusTransactionId != null && !error && editing === null ? <ActivityIndicator color={theme.primary} /> : editing === null ? <>
    <Text style={styles.caption}>Consulte e organize receitas e despesas.</Text>
    <View style={styles.summary}>
      <View style={styles.summaryCard}><Text style={styles.caption}>Entradas filtradas</Text><Text style={[styles.summaryValue, { color: theme.income }]}>{money(incoming)}</Text></View>
      <View style={styles.summaryCard}><Text style={styles.caption}>Saídas filtradas</Text><Text style={[styles.summaryValue, { color: theme.expense }]}>{money(outgoing)}</Text></View>
    </View>
    <View style={styles.panel}>
      <Text style={styles.section}>Filtros</Text>
      <TextInput style={styles.input} placeholder="Buscar pela descrição" placeholderTextColor={theme.muted} value={query} onChangeText={setQuery} />
      <View style={styles.chips}>{(['Todos', 'Entrada', 'Saída'] as const).map(v => <Pressable key={v} onPress={() => setType(v)} style={[styles.chip, type === v && styles.activeChip]}><Text style={[styles.chipText, type === v && styles.activeText]}>{v}</Text></Pressable>)}</View>
      <Text style={styles.label}>Conta</Text><Choices allLabel="Todas" items={accounts.map(a => ({ id: Number(a.id_conta), label: a.nome_conta }))} value={account} onChange={setAccount} />
      <Text style={styles.label}>Categoria</Text><Choices allLabel="Todas" items={categories.map(c => ({ id: Number(c.id_categoria), label: c.nome_categoria }))} value={category} onChange={setCategory} />
      <View style={styles.summary}>
        <DateField label="De" value={start} onChange={pickStart} style={styles.flex} />
        <DateField label="Até" value={end} onChange={pickEnd} style={styles.flex} />
      </View>
      {dateFilterError ? <Text style={styles.error}>{dateFilterError}</Text> : null}
      <Pressable onPress={() => { setQuery(''); setType('Todos'); setAccount(null); setCategory(null); setStart(''); setEnd(''); setDateFilterError(''); }}><Text style={styles.link}>Limpar filtros</Text></Pressable>
    </View>
    {error ? <View style={styles.panel}><Text style={styles.error}>{error}</Text><Pressable onPress={() => void reload()}><Text style={styles.link}>Tentar novamente</Text></Pressable></View> : null}
    {loading ? <ActivityIndicator color={theme.primary} /> : null}
    <Text style={styles.section}>{filtered.length} lançamento(s)</Text>
    {!loading && !error && filtered.length === 0 ? <Text style={styles.caption}>Nenhum lançamento encontrado.</Text> : null}
    {filtered.map(t => <View key={t.id_transacao} style={styles.panel}>
      <View style={styles.between}><View style={styles.flex}><Text style={styles.itemTitle}>{t.descricao || 'Sem descrição'}</Text><Text style={styles.caption}>{brDate(t.data_transacao)} · {t.nome_conta || 'Conta'} · {t.nome_categoria || 'Categoria'}</Text></View><Text style={[styles.amount, { color: Number(t.valor) < 0 ? theme.expense : theme.income }]}>{money(Number(t.valor))}</Text></View>
      <View style={styles.actions}><Pressable onPress={() => beginEdit(t)}><Text style={styles.link}>Editar</Text></Pressable><Pressable onPress={() => confirmDelete(t)}><Text style={styles.remove}>Excluir</Text></Pressable></View>
    </View>)}
    </> : <View style={styles.panel}>
      <Text style={styles.label}>Tipo</Text><View style={styles.chips}>{(['Entrada','Saída'] as const).map(v => <Pressable key={v} style={[styles.chip, form.tipo_movimento === v && styles.activeChip]} onPress={() => setForm(f => ({ ...f, tipo_movimento: v }))}><Text style={[styles.chipText, form.tipo_movimento === v && styles.activeText]}>{v}</Text></Pressable>)}</View>
      <Text style={styles.label}>Descrição</Text><TextInput style={styles.input} value={form.descricao} onChangeText={descricao => setForm(f => ({ ...f, descricao }))} />
      <Text style={styles.label}>Valor</Text><TextInput keyboardType="decimal-pad" style={styles.input} value={editValue} onChangeText={setEditValue} />
      <DateField label="Data" value={form.data_transacao} onChange={date => setForm(current => ({ ...current, data_transacao: date }))} disabled={saving} />
      <Text style={styles.label}>Conta</Text><Choices items={accounts.map(a => ({ id: Number(a.id_conta), label: a.nome_conta }))} value={form.id_conta} onChange={id => setForm(f => ({ ...f, id_conta: id || 0 }))} />
      <Text style={styles.label}>Categoria</Text><Choices items={categories.map(c => ({ id: Number(c.id_categoria), label: c.nome_categoria }))} value={form.id_categoria} onChange={id => setForm(f => ({ ...f, id_categoria: id || 0 }))} />
      {resourceLoading ? <ActivityIndicator color={theme.primary} /> : resourceError ? <Text style={styles.error}>{resourceError}</Text> : <TransactionResources value={resources} onChange={setResources} disabled={saving} />}
      <View style={styles.actions}><Pressable style={styles.saveButton} onPress={() => void save()} disabled={saving || resourceLoading || !!resourceError}><Text style={styles.saveText}>{saving ? 'Salvando...' : 'Salvar alterações'}</Text></Pressable><Pressable disabled={saving} onPress={() => setEditing(null)}><Text style={styles.link}>Cancelar</Text></Pressable></View>
    </View>}
    <Text style={styles.footer}>Puxe para baixo para atualizar. As alterações são salvas no mesmo backend do Web.</Text>
  </ScrollView>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.background },
  page: { padding: 18, paddingBottom: 48, gap: 14 },
  brand: { color: theme.primary, fontSize: 19, fontWeight: '900', marginTop: 8 },
  heading: { color: theme.text, fontWeight: '900', fontSize: 26 },
  caption: { color: theme.muted, fontSize: 12, lineHeight: 19 },
  section: { color: theme.text, fontWeight: '800', fontSize: 16 },
  panel: { backgroundColor: theme.white, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: theme.border, gap: 12 },
  summary: { flexDirection: 'row', gap: 10 },
  summaryCard: { flex: 1, backgroundColor: theme.white, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: theme.border },
  summaryValue: { fontSize: 17, fontWeight: '900', marginTop: 5 },
  input: { color: theme.text, borderColor: theme.border, borderWidth: 1, borderRadius: 12, minHeight: 46, paddingHorizontal: 12 },
  label: { fontSize: 12, fontWeight: '800', color: theme.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 20, borderColor: theme.border, borderWidth: 1 },
  activeChip: { backgroundColor: theme.primary, borderColor: theme.primary },
  chipText: { fontSize: 12, color: theme.muted, fontWeight: '700' },
  activeText: { color: theme.white },
  link: { color: theme.primary, fontWeight: '800', fontSize: 13 },
  error: { color: theme.expense, fontWeight: '700' },
  between: { flexDirection: 'row', gap: 9, justifyContent: 'space-between', alignItems: 'flex-start' },
  flex: { flex: 1 },
  itemTitle: { fontSize: 15, fontWeight: '800', color: theme.text },
  amount: { fontSize: 14, fontWeight: '900' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: 7 },
  remove: { color: theme.expense, fontWeight: '800', fontSize: 13 },
  saveButton: { backgroundColor: theme.primary, padding: 12, borderRadius: 12 },
  saveText: { color: theme.white, fontWeight: '800' },
  footer: { color: theme.muted, fontSize: 11, textAlign: 'center', marginTop: 8 },
});
