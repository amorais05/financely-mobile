import React, { useEffect, useState } from 'react';
import { DateField } from '../components/DateField';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { TransactionResources } from '../components/TransactionResources';
import { emptyResources, hasResources, saveResources } from '../services/transactionResources';
import { ScreenLayout } from '../components/ScreenLayout';
import { theme } from '../constants/theme';
import { friendlyError } from '../services/errors';
import { restoreSession, type Session } from '../services/auth';
import {
  createTransaction,
  listAccounts,
  listCategories,
  type AccountOption,
  type CategoryOption,
  type TransactionMovement,
} from '../services/transactions';

function today() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00`);
  return !Number.isNaN(parsed.getTime()) && parsed.getFullYear() === Number(value.slice(0, 4)) && parsed.getMonth() + 1 === Number(value.slice(5, 7)) && parsed.getDate() === Number(value.slice(8, 10));
}

export default function NewTransactionScreen() {
  const [session, setSession] = useState<Session | null>(null);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [movement, setMovement] = useState<TransactionMovement>('Saída');
  const [value, setValue] = useState('');
  const [date, setDate] = useState(today());
  const [description, setDescription] = useState('');
  const [accountId, setAccountId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [resources, setResources] = useState(emptyResources);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    let active = true;

    async function loadOptions() {
      setLoadingOptions(true);
      setError('');
      try {
        const saved = await restoreSession();
        if (!saved) throw new Error('Sua sessão expirou. Faça login novamente para cadastrar um lançamento.');
        const [accountData, categoryData] = await Promise.all([
          listAccounts(saved),
          listCategories(saved),
        ]);
        if (!active) return;
        setSession(saved);
        setAccounts(accountData);
        setCategories(categoryData);
      } catch (err) {
        if (active) setError(friendlyError(err, 'Não foi possível carregar contas e categorias.'));
      } finally {
        if (active) setLoadingOptions(false);
      }
    }

    void loadOptions();
    return () => {
      active = false;
    };
  }, []);

  async function handleSave() {
    setError('');
    setSuccess('');

    if (!session) {
      setError('Sua sessão não está disponível. Faça login novamente.');
      return;
    }

    const numericValue = Number(value.trim().replace(',', '.'));
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      setError('Informe um valor maior que zero.');
      return;
    }
    if (!isValidDate(date)) {
      setError('Informe a data no formato AAAA-MM-DD.');
      return;
    }
    if (!accountId) {
      setError('Selecione a conta de origem ou destino.');
      return;
    }
    if (!categoryId) {
      setError('Selecione uma categoria.');
      return;
    }
    if (!description.trim()) {
      setError('Informe uma descrição para o lançamento.');
      return;
    }

    setSaving(true);
    try {
      const transactionId = await createTransaction(session, {
        description,
        value: numericValue,
        date,
        movement,
        accountId,
        categoryId,
      });
      let resourceError = '';
      if (hasResources(resources)) {
        try {
          if (!transactionId) throw new Error('ID do lançamento não retornado.');
          await saveResources(Number(session.id_usuario), transactionId, resources);
        } catch {
          resourceError = 'O lançamento financeiro foi salvo, mas os recursos opcionais não foram armazenados. Abra o Histórico e edite esse lançamento; não cadastre novamente.';
        }
      }
      setResources(emptyResources());
      setValue('');
      setDescription('');
      setAccountId(null);
      setCategoryId(null);
      setDate(today());
      setSuccess(`${movement} cadastrada com sucesso e sincronizada com o Financely Web.`);
      if (resourceError) setError(resourceError);
    } catch (err) {
      setError(friendlyError(err, 'Não foi possível salvar o lançamento.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScreenLayout
      title="Novo lançamento"
      description="Cadastre receitas e despesas e, se desejar, adicione um comprovante e sua localização atual."
    >
      <View style={styles.content}>
        <View style={styles.movementRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setMovement('Entrada')}
            style={[styles.movementButton, movement === 'Entrada' && styles.incomeButton]}
          >
            <Text style={[styles.movementText, movement === 'Entrada' && styles.activeMovementText]}>Entrada</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setMovement('Saída')}
            style={[styles.movementButton, movement === 'Saída' && styles.expenseButton]}
          >
            <Text style={[styles.movementText, movement === 'Saída' && styles.activeMovementText]}>Saída</Text>
          </Pressable>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Valor</Text>
          <TextInput
            value={value}
            onChangeText={setValue}
            placeholder="0,00"
            keyboardType="decimal-pad"
            style={styles.input}
            placeholderTextColor={theme.muted}
          />
        </View>

        <DateField label="Data" value={date} onChange={setDate} disabled={saving} />

        <View style={styles.field}>
          <Text style={styles.label}>Descrição</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Ex.: Compra no mercado"
            style={[styles.input, styles.descriptionInput]}
            placeholderTextColor={theme.muted}
            multiline
            maxLength={160}
          />
        </View>

        {loadingOptions ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={theme.primary} />
            <Text style={styles.helper}>Carregando contas e categorias...</Text>
          </View>
        ) : (
          <>
            <View style={styles.field}>
              <Text style={styles.label}>Conta</Text>
              {accounts.length === 0 ? (
                <Text style={styles.helper}>Nenhuma conta cadastrada. Cadastre uma conta antes de lançar uma movimentação.</Text>
              ) : (
                <View style={styles.options}>
                  {accounts.map(account => (
                    <Pressable
                      key={account.id_conta}
                      accessibilityRole="button"
                      onPress={() => setAccountId(account.id_conta)}
                      style={[styles.option, accountId === account.id_conta && styles.optionSelected]}
                    >
                      <Text style={[styles.optionText, accountId === account.id_conta && styles.optionTextSelected]}>
                        {account.nome_conta}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Categoria</Text>
              {categories.length === 0 ? (
                <Text style={styles.helper}>Nenhuma categoria disponível.</Text>
              ) : (
                <View style={styles.options}>
                  {categories.map(category => (
                    <Pressable
                      key={category.id_categoria}
                      accessibilityRole="button"
                      onPress={() => setCategoryId(category.id_categoria)}
                      style={[styles.option, categoryId === category.id_categoria && styles.optionSelected]}
                    >
                      <Text style={[styles.optionText, categoryId === category.id_categoria && styles.optionTextSelected]}>
                        {category.nome_categoria}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          </>
        )}

        <TransactionResources value={resources} onChange={setResources} disabled={saving} />

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {success ? <Text style={styles.success}>{success}</Text> : null}

        <Pressable
          accessibilityRole="button"
          disabled={saving || loadingOptions || !session}
          onPress={() => void handleSave()}
          style={({ pressed }) => [
            styles.saveButton,
            (saving || loadingOptions || !session) && styles.saveButtonDisabled,
            pressed && styles.saveButtonPressed,
          ]}
        >
          {saving ? <ActivityIndicator color={theme.white} /> : <Text style={styles.saveButtonText}>Salvar lançamento</Text>}
        </Pressable>


      </View>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  content: { gap: 18 },
  movementRow: { flexDirection: 'row', gap: 10 },
  movementButton: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: theme.background,
    borderWidth: 1,
    borderColor: theme.border,
  },
  incomeButton: { backgroundColor: theme.income, borderColor: theme.income },
  expenseButton: { backgroundColor: theme.expense, borderColor: theme.expense },
  movementText: { color: theme.muted, fontWeight: '800' },
  activeMovementText: { color: theme.white },
  field: { gap: 8 },
  label: { fontSize: 13, fontWeight: '800', color: theme.text },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.background,
    paddingHorizontal: 14,
    color: theme.text,
    fontSize: 15,
  },
  descriptionInput: { minHeight: 76, paddingTop: 13, textAlignVertical: 'top' },
  loadingBox: { alignItems: 'center', gap: 8, paddingVertical: 8 },
  helper: { color: theme.muted, fontSize: 12, lineHeight: 18 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 9,
    backgroundColor: theme.white,
  },
  optionSelected: { borderColor: theme.primary, backgroundColor: '#EEF2FF' },
  optionText: { color: theme.muted, fontSize: 13, fontWeight: '700' },
  optionTextSelected: { color: theme.primary },
  error: { color: theme.expense, fontSize: 13, fontWeight: '600', lineHeight: 19 },
  success: { color: theme.income, fontSize: 13, fontWeight: '600', lineHeight: 19 },
  saveButton: {
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: theme.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  saveButtonDisabled: { opacity: 0.5 },
  saveButtonPressed: { opacity: 0.85 },
  saveButtonText: { color: theme.white, fontSize: 15, fontWeight: '800' },
  divider: { height: 1, backgroundColor: theme.border, marginTop: 4 },
  sectionTitle: { color: theme.text, fontSize: 16, fontWeight: '800' },
  resources: { gap: 24 },
});
