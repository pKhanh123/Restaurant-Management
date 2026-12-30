import {PayrollVoucherOrigin} from '../admin/PayrollDocumentTrace';
import { DailyReconciliationPanel, VoucherSourcePanel } from './CashTracePanels';
import { CashDrawerPanel } from './CashDrawerPanel';
import { traceActions } from './CashTraceParts';
import { useCashDocumentLinks } from '../../navigation/CashDocumentLinks';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Download, Plus, RefreshCw, Settings2, X } from 'lucide-react-native';
import { useAuth } from '../../contexts/AuthContext';
import { useRestaurant } from '../../contexts/RestaurantContext';
import { useTheme } from '../../contexts/ThemeContext';
import { radii, spacing, typography } from '../../theme';
import { Button, EmptyState, Field, InlineAlert, ScreenHeader, Surface } from '../../ui';
import {
  activateCashbookApi, cancelCashVoucherApi, createCashbookAccountApi, createCashFlowCategoryApi, createCashVoucherApi, downloadCashbookExportApi,
  fetchCashVoucherDetailApi, fetchCashbookApi, fetchCashbookCounterpartiesApi, fetchCashbookSettingsApi, type CashbookDirection, type CashbookFilter,
  type CashbookListDto, type CashVoucherDto, type CashbookSettingsDto, type CashFlowCategoryCreateInput, type FinancialAccountCreateInput, type ManualCashVoucherInput
} from '../../api/cashbook';
import { cashbookDateBoundary, cashbookOccurrenceTime, getCashbookSummaryCards, getVoucherRelationshipLabel, getVoucherSourceTypeLabel, getVoucherStatusLabel, formatVnd } from './cashbookViewModel';
import { vietnamDate } from '../../lib/vietnamDate';
import { downloadFile } from '../../lib/downloadFile';
import { ManualVoucherIdempotency } from './manualVoucherIdempotency';
import { printCashVoucher } from './cashbookPrint';
import { cashbookActivationErrors, cashVoucherDraftErrors } from './cashVoucherDraftValidation';

const keyStore = new ManualVoucherIdempotency();
const dateInput = () => {
  return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 16);
};
const paymentMethodLabels = { CASH: 'Tiền mặt', BANK_TRANSFER: 'Chuyển khoản', CREDIT_CARD: 'Thẻ tín dụng', E_WALLET: 'Ví điện tử' } as const;
const accountTypeLabels = { CASH: 'Tiền mặt', BANK: 'Ngân hàng', E_WALLET: 'Ví điện tử' } as const;
const codedLabel = (item: {name:string;code:string}) => `${item.name} · ${item.code}`;

export const CashbookScreen: React.FC = () => {
  const { token, user } = useAuth();
  const { cashbookRevision, latestDrawerChange, latestCashbookAccounts, documentReconnectRevision } = useRestaurant();
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const compact = width < 800;
  const isAdmin = user?.role === 'ADMIN';
  const [settings, setSettings] = useState<CashbookSettingsDto | null>(null);
  const [result, setResult] = useState<CashbookListDto | null>(null);
  const [filter, setFilter] = useState<CashbookFilter>({ page: 1, pageSize: 25 });
  const [selected, setSelected] = useState<CashVoucherDto | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fromDateInput, setFromDateInput] = useState('');
  const [toDateInput, setToDateInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [refreshIndex, setRefreshIndex] = useState(0);
  const [section, setSection] = useState<'ledger'|'reconciliation'|'drawer'>('ledger');
  const requestVersion = useRef(0);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [detailError, setDetailError] = useState('');
  useEffect(() => { setCancelReason(''); setCancelOpen(false); setDetailError(''); }, [selected?.id]);
  const { target } = useCashDocumentLinks();
  useEffect(() => {
    if (!target) return;
    setComposerOpen(false); setSettingsOpen(false); setSelected(null);
    if (target.kind === 'shift') { setSection('drawer'); return; }
    if (target.kind !== 'voucher') return;
    let alive = true;
    fetchCashVoucherDetailApi(token, target.id).then(v => { if (alive) setSelected(v); })
      .catch(e => { if (alive) setError(e.message || 'Không mở được phiếu theo liên kết.'); });
    return () => { alive = false; };
  }, [target, token]);

  const reload = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setError('');
    try {
      const [nextSettings, nextResult] = await Promise.all([fetchCashbookSettingsApi(token), fetchCashbookApi(token, filter)]);
      if (version !== requestVersion.current) return;
      setSettings(nextSettings);
      setResult(nextResult);
    } catch (reason) {
      if (version === requestVersion.current) setError(reason instanceof Error ? reason.message : 'Không tải được Sổ quỹ.');
    } finally { if (version === requestVersion.current) setLoading(false); }
  }, [filter, token]);

  useEffect(() => {
    const requests = requestVersion;
    void reload();
    return () => { ++requests.current; };
  }, [reload, cashbookRevision, refreshIndex]);

  const summary = useMemo(() => result ? getCashbookSummaryCards(result.balanceSummary, result.filteredSummary) : [], [result]);
  const activeAccounts = useMemo(() => settings?.accounts.filter(account => account.isActive) ?? [], [settings]);
  const filterAccounts = settings?.accounts ?? [];
  const categoriesFor = (direction: CashbookDirection) => settings?.categories.filter(category => category.isActive && !category.isSystem && category.direction === direction) ?? [];

  const submitVoucher = async (input: ManualCashVoucherInput): Promise<string | null> => {
    const key = keyStore.get(input);
    setSaving(true); setError('');
    try {
      await createCashVoucherApi(token, input, key);
      keyStore.complete(key);
      setComposerOpen(false);
      setRefreshIndex(value => value + 1);
      return null;
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Không lưu được phiếu. Có thể thử lại an toàn.';
      setError(message);
      return message;
    }
    finally { setSaving(false); }
  };

  const cancelVoucher = async (voucher: CashVoucherDto) => {
    if (saving || !isAdmin || voucher.sourceType !== 'MANUAL' || voucher.status !== 'POSTED' || voucher.reversalOf || voucher.reversal) return;
    if (cancelReason.trim().length < 3) { setDetailError('Nhập lý do hủy phiếu ít nhất 3 ký tự.'); return; }
    setSaving(true); setDetailError('');
    try {
      await cancelCashVoucherApi(token, voucher.id, cancelReason.trim(), voucher.updatedAt);
      setRefreshIndex(value => value + 1);
      setSelected(null);
    } catch (cause) { setDetailError(cause instanceof Error ? cause.message : 'Không hủy được phiếu.'); }
    finally { setSaving(false); }
  };

  const exportRows = async (format: 'csv' | 'xlsx') => {
    try {
      const blob = await downloadCashbookExportApi(token, filter, format);
      await downloadFile(blob, `so-quy.${format}`, format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không xuất được dữ liệu.'); }
  };

  const headerActions = <View style={styles.actions}>
      <Button label="Tải lại" variant="quiet" icon={RefreshCw} onPress={() => setRefreshIndex(value => value + 1)} />
      <Button label="CSV" variant="quiet" icon={Download} onPress={() => void exportRows('csv')} />
      <Button label="Xuất Excel" variant="secondary" icon={Download} onPress={() => void exportRows('xlsx')} />
      {isAdmin && <Button label="Cấu hình" variant="quiet" icon={Settings2} onPress={() => setSettingsOpen(true)} />}
      <Button label="Lập phiếu" icon={Plus} onPress={() => setComposerOpen(true)} disabled={!settings?.activatedAt} />
  </View>;

  return (
    <View style={[styles.page, { backgroundColor: theme.surfaceCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <ScreenHeader title="Sổ quỹ" description="Theo dõi tiền thực thu, thực chi và số dư theo thời điểm Việt Nam."
          actions={compact ? undefined : headerActions} />
        {compact && headerActions}
        <View style={traceActions}>
          {([['ledger','Chứng từ'],['reconciliation','Đối soát theo ngày'],['drawer','Phiên két']] as const).map(([key,label]) =>
            <Button key={key} label={label} variant={section === key ? 'primary' : 'secondary'} onPress={() => setSection(key)} />)}
        </View>

        {error ? <InlineAlert message={error} /> : null}
        {section === 'reconciliation' ? <DailyReconciliationPanel token={token} revision={cashbookRevision + refreshIndex} /> :
          section === 'drawer' ? <CashDrawerPanel token={token} userId={user?.id} isAdmin={isAdmin} settings={settings} revision={cashbookRevision + refreshIndex} target={target} drawerChange={latestDrawerChange} voucherChange={latestCashbookAccounts} reconnectRevision={documentReconnectRevision} /> : <>
        {settings && !settings.activatedAt && <Surface level="base" style={styles.notice}>
          <Text style={[styles.noticeTitle, { color: theme.textPrimary }]}>Sổ quỹ chưa được kích hoạt</Text>
          <Text style={[styles.subtle, { color: theme.textSecondary }]}>Quản trị viên cần khai báo số dư đầu kỳ trước khi ghi nhận phiếu.</Text>
          {isAdmin && <Button label="Thiết lập số dư đầu kỳ" onPress={() => setSettingsOpen(true)} />}
        </Surface>}

        <View style={[styles.summaryGrid, compact && styles.summaryGridCompact]}>
          {summary.map(card => <Surface key={card.key} style={[styles.summaryCard, card.key === 'balance' && [styles.balanceCard, { borderLeftColor: theme.primary }]]}>
            <Text style={[styles.cardLabel, { color: theme.textSecondary }]}>{card.label}</Text>
            <Text style={[styles.cardAmount, { color: card.key === 'payments' ? theme.danger : theme.textPrimary }]}>{formatVnd(card.amount)}</Text>
            <Text style={[styles.subtle, { color: theme.textSecondary }]}>{card.detail}</Text>
          </Surface>)}
        </View>

        <Surface level="base" style={styles.filterPanel}>
          <Field label="Tìm phiếu / đối tượng / nội dung" value={filter.search ?? ''} onChangeText={value => setFilter(current => ({ ...current, search: value, page: 1 }))} placeholder="VD: PT-..., tên nhà cung cấp" />
          <View style={[styles.filterRow, compact && styles.filterColumn]}>
            <Choice label="Loại chứng từ" value={filter.directions?.[0] ?? 'Tất cả'} options={['Tất cả', 'RECEIPT', 'PAYMENT']} onSelect={value => setFilter(current => ({ ...current, directions: value === 'Tất cả' ? undefined : [value as CashbookDirection], page: 1 }))} />
            <Choice label="Trạng thái" value={filter.statuses?.[0] === 'POSTED' ? 'Đã ghi sổ' : filter.statuses?.[0] === 'CANCELLED' ? 'Đã hủy' : 'Tất cả'} options={['Tất cả', 'Đã ghi sổ', 'Đã hủy']} onSelect={value => setFilter(current => ({ ...current, statuses: value === 'Tất cả' ? undefined : [value === 'Đã ghi sổ' ? 'POSTED' : 'CANCELLED'], page: 1 }))} />
            <Choice label="Tài khoản" value={filterAccounts.find(item => item.id === filter.accountIds?.[0]) ? codedLabel(filterAccounts.find(item => item.id === filter.accountIds?.[0])!) : 'Tất cả'} options={['Tất cả', ...filterAccounts.map(codedLabel)]} onSelect={value => setFilter(current => ({ ...current, accountIds: value === 'Tất cả' ? undefined : [filterAccounts.find(item => codedLabel(item) === value)!.id], page: 1 }))} />
            <Choice label="Danh mục" value={settings?.categories.find(item => item.id === filter.categoryIds?.[0]) ? codedLabel(settings.categories.find(item => item.id === filter.categoryIds?.[0])!) : 'Tất cả'} options={['Tất cả', ...(settings?.categories.map(codedLabel) ?? [])]} onSelect={value => setFilter(current => ({ ...current, categoryIds: value === 'Tất cả' ? undefined : [settings!.categories.find(item => codedLabel(item) === value)!.id], page: 1 }))} />
            <Choice label="Kết quả kinh doanh" value={filter.affectsBusinessResult === undefined ? 'Tất cả' : filter.affectsBusinessResult ? 'Có ảnh hưởng' : 'Không ảnh hưởng'} options={['Tất cả', 'Có ảnh hưởng', 'Không ảnh hưởng']} onSelect={value => setFilter(current => ({ ...current, affectsBusinessResult: value === 'Tất cả' ? undefined : value === 'Có ảnh hưởng', page: 1 }))} />
            <Field label="Từ ngày" webType="date" value={fromDateInput} onChangeText={value => { setFromDateInput(value); setFilter(current => ({ ...current, from: cashbookDateBoundary(value), page: 1 })); }} placeholder="YYYY-MM-DD" />
            <Field label="Đến ngày" webType="date" value={toDateInput} onChangeText={value => { setToDateInput(value); setFilter(current => ({ ...current, to: cashbookDateBoundary(value, true), page: 1 })); }} placeholder="YYYY-MM-DD" />
          </View>
        </Surface>

        <Surface level="base" style={styles.tableSurface}>
          <View style={styles.tableHeading}><Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Chứng từ</Text><Text style={[styles.subtle, { color: theme.textSecondary }]}>{result?.filteredSummary.rowCount ?? 0} dòng phù hợp</Text></View>
          {loading ? <ActivityIndicator color={theme.primary} style={styles.loading} /> : result?.items.length ? result.items.map(voucher => {
            const relationship = getVoucherRelationshipLabel(voucher);
            return <Pressable key={voucher.id} accessibilityRole="button" testID={"cashbook-voucher-" + voucher.id} onPress={() => setSelected(voucher)} style={({ pressed }) => [styles.row, compact && styles.rowCompact, { borderTopColor: theme.borderSubtle, backgroundColor: pressed ? theme.interactiveQuiet : 'transparent' }]}>
              <View testID="cashbook-voucher-main" style={[styles.rowMain, compact && styles.rowMainCompact]}>
                <View style={styles.rowTitleLine}><Text style={[styles.code, { color: theme.textPrimary }]}>{voucher.code}</Text><Text style={[styles.status, { color: voucher.status === 'POSTED' ? theme.success : theme.textSecondary }]}>{getVoucherStatusLabel(voucher.status)}</Text></View>
                <Text style={[styles.subtle, { color: theme.textSecondary }]}>{new Date(voucher.occurredAt).toLocaleString('vi-VN', {timeZone:'Asia/Ho_Chi_Minh'})} · {voucher.account?.name ?? `Quỹ #${voucher.accountId}`} · {voucher.category?.name ?? `Danh mục #${voucher.categoryId}`}</Text>
                {voucher.counterpartyName ? <Text style={[styles.subtle, { color: theme.textSecondary }]}>{voucher.counterpartyName}</Text> : null}
                {voucher.sourceCode || voucher.sourceInvoiceNumber ? <Text style={[styles.subtle, { color: theme.textSecondary }]}>{getVoucherSourceTypeLabel(voucher.sourceType)} · {voucher.sourceCode ?? 'Chưa có mã nguồn'}{voucher.sourceInvoiceNumber ? ` · HĐ ${voucher.sourceInvoiceNumber}` : ''}</Text> : null}
                {relationship ? <Text style={[styles.relationship, { color: theme.secondary }]}>{relationship}</Text> : null}
              </View>
              <Text testID="cashbook-voucher-amount" style={[styles.amount, compact && styles.amountCompact, { color: voucher.direction === 'RECEIPT' ? theme.success : theme.danger }]}>{voucher.direction === 'RECEIPT' ? '+' : '−'}{formatVnd(voucher.amount)}</Text>
            </Pressable>;
          }) : <EmptyState title="Chưa có chứng từ" description="Phiếu thu, phiếu chi và các giao dịch tự động sẽ xuất hiện tại đây." />}
          {result && <View style={[styles.pagination, { borderTopColor: theme.borderSubtle }]}>
            <Button label="Trước" variant="quiet" disabled={result.page <= 1} onPress={() => setFilter(current => ({ ...current, page: Math.max(1, (current.page ?? 1) - 1) }))} />
            <Text style={[styles.subtle, { color: theme.textSecondary }]}>Trang {result.page}</Text>
            <Button label="Sau" variant="quiet" disabled={result.items.length < result.pageSize} onPress={() => setFilter(current => ({ ...current, page: (current.page ?? 1) + 1 }))} />
          </View>}
        </Surface>
        </>}
      </ScrollView>

      <VoucherComposer visible={composerOpen} saving={saving} accounts={activeAccounts} categoriesFor={categoriesFor}
        isAdmin={isAdmin} token={token} onClose={() => setComposerOpen(false)} onSubmit={submitVoucher} />
      <CashbookSettings visible={settingsOpen} settings={settings} saving={saving} error={error} onClose={() => setSettingsOpen(false)}
        onCreateAccount={async input => {
          setSaving(true); setError('');
          try { await createCashbookAccountApi(token, input); setRefreshIndex(value => value + 1); }
          catch (cause) { setError(cause instanceof Error ? cause.message : 'Không tạo được tài khoản quỹ.'); }
          finally { setSaving(false); }
        }}
        onCreateCategory={async input => {
          setSaving(true); setError('');
          try { await createCashFlowCategoryApi(token, input); setRefreshIndex(value => value + 1); }
          catch (cause) { setError(cause instanceof Error ? cause.message : 'Không tạo được danh mục.'); }
          finally { setSaving(false); }
        }}
        onActivate={async accounts => {
          setSaving(true); setError('');
          try { await activateCashbookApi(token, { accounts }); setSettingsOpen(false); setRefreshIndex(value => value + 1); }
          catch (cause) { setError(cause instanceof Error ? cause.message : 'Không kích hoạt được Sổ quỹ.'); }
          finally { setSaving(false); }
        }} />
      <Modal visible={Boolean(selected)} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <View style={styles.overlay}><ScrollView style={styles.voucherScroll} contentContainerStyle={styles.modalScroll}><Surface style={styles.dialog}>
          {selected && <>
            <View style={styles.dialogHeading}><Text style={[styles.sectionTitle, styles.dialogTitle, { color: theme.textPrimary }]}>{selected.code}</Text><Pressable accessibilityRole="button" accessibilityLabel="Đóng chi tiết phiếu" style={styles.dialogClose} onPress={() => setSelected(null)}><X color={theme.textPrimary} /></Pressable></View>
            <Text style={[styles.detailAmount, { color: selected.direction === 'RECEIPT' ? theme.success : theme.danger }]}>{formatVnd(selected.amount)}</Text>
            <DetailLine label="Trạng thái" value={getVoucherStatusLabel(selected.status)} />
            <DetailLine label="Ngày ghi nhận" value={new Date(selected.occurredAt).toLocaleString('vi-VN', {timeZone:'Asia/Ho_Chi_Minh'})} />
            <DetailLine label="Tài khoản" value={selected.account?.name ?? `Quỹ #${selected.accountId}`} />
            <DetailLine label="Danh mục" value={selected.category?.name ?? `Danh mục #${selected.categoryId}`} />
            <DetailLine label="Nghiệp vụ nguồn" value={getVoucherSourceTypeLabel(selected.sourceType)} />
            <DetailLine label="Chứng từ nguồn" value={selected.sourceCode ?? '—'} />
            {isAdmin && (selected.sourceType === 'PAYROLL_PAYMENT' || (selected.sourceType === 'REVERSAL' && selected.reversalOf?.sourceType === 'PAYROLL_PAYMENT')) ? <PayrollVoucherOrigin key={selected.id} token={token} voucherId={selected.id}/> : <VoucherSourcePanel key={selected.id} token={token} voucher={selected} />}
            <DetailLine label="Số hóa đơn" value={selected.sourceInvoiceNumber ?? '—'} />
            {selected.sourceInvoiceDate ? <DetailLine label="Ngày hóa đơn" value={new Date(selected.sourceInvoiceDate).toLocaleDateString('vi-VN')} /> : null}
            <DetailLine label="Đối tượng" value={selected.counterpartyName ?? '—'} />
            <DetailLine label="Nội dung" value={selected.note ?? '—'} />
            {getVoucherRelationshipLabel(selected) ? <Text style={[styles.relationship, { color: theme.secondary }]}>{getVoucherRelationshipLabel(selected)}</Text> : null}
            {detailError && <InlineAlert message={detailError} />}
            <Button label="In phiếu" variant="secondary" onPress={() => { if (!printCashVoucher(selected)) setDetailError('Không mở được bản in. Hãy kiểm tra hỗ trợ in của thiết bị hoặc cho phép popup trên trình duyệt.'); }} />
            {isAdmin && selected.sourceType === 'MANUAL' && selected.status === 'POSTED' && !selected.reversal && !selected.reversalOf && <>
              <Button label="Hủy và tạo bút toán đảo" variant="danger" disabled={saving} onPress={() => setCancelOpen(value => !value)} />
              {cancelOpen && <><Field label="Lý do hủy phiếu" value={cancelReason} onChangeText={setCancelReason} maxLength={500} editable={!saving} /><Button label="Xác nhận hủy phiếu" variant="danger" loading={saving} onPress={() => void cancelVoucher(selected)} /></>}
            </>}
            <Button label="Đóng" variant="quiet" onPress={() => setSelected(null)} />
          </>}
        </Surface></ScrollView></View>
      </Modal>
    </View>
  );
};

const Choice: React.FC<{ label: string; value: string; options: string[]; onSelect: (value: string) => void; inline?: boolean }> = ({ label, value, options, onSelect, inline = false }) => {
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  return <View style={[styles.choice, inline ? styles.inlineChoice : styles.filterChoice]}><Text style={[styles.fieldLabel, { color: theme.textPrimary }]}>{label}</Text><Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(value => !value)} style={[styles.choiceButton, { backgroundColor: theme.surfaceBase, borderColor: theme.borderSubtle }]}><Text style={{ color: theme.textPrimary }}>{value === 'RECEIPT' ? 'Phiếu thu' : value === 'PAYMENT' ? 'Phiếu chi' : value}</Text></Pressable>{open && <View style={[styles.options, inline && styles.inlineOptions, { backgroundColor: theme.surfaceRaised, borderColor: theme.borderSubtle }]}>{options.map(option => <Pressable key={option} accessibilityRole="button" onPress={() => { onSelect(option); setOpen(false); }} style={styles.option}><Text style={{ color: theme.textPrimary }}>{option === 'RECEIPT' ? 'Phiếu thu' : option === 'PAYMENT' ? 'Phiếu chi' : option}</Text></Pressable>)}</View>}</View>;
};

const VoucherComposer: React.FC<{ visible: boolean; saving: boolean; accounts: CashbookSettingsDto['accounts']; categoriesFor: (direction: CashbookDirection) => CashbookSettingsDto['categories']; isAdmin: boolean; token: string | null; onClose: () => void; onSubmit: (input: ManualCashVoucherInput) => Promise<string | null> }> = ({ visible, saving, accounts, categoriesFor, isAdmin, token, onClose, onSubmit }) => {
  const { theme } = useTheme();
  const [direction, setDirection] = useState<CashbookDirection>('RECEIPT');
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<ManualCashVoucherInput['paymentMethod']>('CASH');
  const [counterpartyName, setCounterpartyName] = useState('');
  const [counterpartyType, setCounterpartyType] = useState<string | null>(null);
  const [counterpartyId, setCounterpartyId] = useState<number | null>(null);
  const [counterpartyMatches, setCounterpartyMatches] = useState<Array<{ id: number; name: string; type: string; phone?: string | null }>>([]);
  const [note, setNote] = useState('');
  const [occurredAt, setOccurredAt] = useState(dateInput());
  const [occurrenceTimeEdited, setOccurrenceTimeEdited] = useState(false);
  const [reason, setReason] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const categories = categoriesFor(direction);
  const paymentAccountType = paymentMethod === 'CASH' ? 'CASH' : paymentMethod === 'E_WALLET' ? 'E_WALLET' : 'BANK';
  const compatibleAccounts = accounts.filter(account => account.type === paymentAccountType);
  const wasOpen = useRef(false);
  useEffect(() => {
    const opening = visible && !wasOpen.current; wasOpen.current = visible;
    if (!opening) return;
    setAmount(''); setCounterpartyName(''); setCounterpartyType(null); setCounterpartyId(null); setCounterpartyMatches([]); setNote(''); setCategoryId(null); setOccurredAt(dateInput()); setOccurrenceTimeEdited(false); setReason(''); setAttempted(false); setSubmitError(null); setAccountId(accounts.find(item => item.isDefault)?.id ?? accounts[0]?.id ?? null);
  }, [visible, accounts]);
  useEffect(() => {
    if (!visible || compatibleAccounts.some(account => account.id === accountId)) return;
    setAccountId(compatibleAccounts.find(account => account.isDefault)?.id ?? compatibleAccounts[0]?.id ?? null);
  }, [accountId, compatibleAccounts, visible]);
  useEffect(() => {
    if (!visible || counterpartyName.trim().length < 2 || counterpartyId !== null) { setCounterpartyMatches([]); return; }
    let active = true;
    const timer = setTimeout(() => { void fetchCashbookCounterpartiesApi(token, counterpartyName, 1, 20).then(result => { if (active) setCounterpartyMatches(result.items); }).catch(() => { if (active) setCounterpartyMatches([]); }); }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [counterpartyId, counterpartyName, token, visible]);
  const draftErrors = cashVoucherDraftErrors({ amount, accountId, categoryId, categoryCount: categories.length, direction, isAdmin, occurredAt, occurrenceTimeEdited, reason });
  const handleSubmit = async () => {
    setAttempted(true);
    setSubmitError(null);
    if (draftErrors.length || saving) return;
    const result = await onSubmit({ direction, amount: Number(amount), accountId: accountId!, categoryId: categoryId!, paymentMethod, counterpartyType, counterpartyId, counterpartyName: counterpartyName.trim() || null, note: note.trim() || null, ...(isAdmin && occurrenceTimeEdited ? { occurredAt: cashbookOccurrenceTime(occurredAt)!, reason: reason.trim() || undefined } : {}) });
    if (result) setSubmitError(result);
  };
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
    <View style={styles.overlay}><ScrollView style={styles.voucherScroll} contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled"><Surface style={styles.dialog}>
      <View style={styles.dialogHeading}><Text style={[styles.sectionTitle, styles.dialogTitle, { color: theme.textPrimary }]}>Lập phiếu thu / chi</Text><Pressable accessibilityRole="button" accessibilityLabel="Đóng biểu mẫu" style={styles.dialogClose} onPress={onClose}><X color={theme.textPrimary} /></Pressable></View>
      <Choice inline label="Loại phiếu" value={direction} options={['RECEIPT', 'PAYMENT']} onSelect={value => { setDirection(value as CashbookDirection); setCategoryId(null); }} />
      <Field label="Số tiền (VND)" value={amount} onChangeText={setAmount} keyboardType="numeric" placeholder="Nhập số tiền thực thu / chi" />
      <Choice inline label="Tài khoản quỹ" value={compatibleAccounts.find(item => item.id === accountId) ? codedLabel(compatibleAccounts.find(item => item.id === accountId)!) : 'Chọn tài khoản phù hợp'} options={compatibleAccounts.map(codedLabel)} onSelect={value => setAccountId(compatibleAccounts.find(item => codedLabel(item) === value)?.id ?? null)} />
      <Choice inline label="Danh mục" value={categories.find(item => item.id === categoryId) ? codedLabel(categories.find(item => item.id === categoryId)!) : 'Chọn danh mục'} options={categories.map(codedLabel)} onSelect={value => setCategoryId(categories.find(item => codedLabel(item) === value)?.id ?? null)} />
      {categories.length === 0 && <Text style={[styles.subtle, { color: theme.danger }]}>Chưa có danh mục phiếu {direction === 'PAYMENT' ? 'chi' : 'thu'} đang hoạt động. Nhờ quản trị viên tạo danh mục trong Cấu hình Sổ quỹ.</Text>}
      <Choice inline label="Phương thức" value={paymentMethod ? paymentMethodLabels[paymentMethod] : 'Chưa chọn'} options={Object.values(paymentMethodLabels)} onSelect={value => setPaymentMethod((Object.keys(paymentMethodLabels) as Array<keyof typeof paymentMethodLabels>).find(method => paymentMethodLabels[method] === value))} />
      <Field label="Người nộp / nhận" value={counterpartyName} onChangeText={value => { setCounterpartyName(value); setCounterpartyId(null); setCounterpartyType(null); }} placeholder="Tìm tên, số điện thoại hoặc nhập mới" />
      {!!counterpartyMatches.length && <View style={[styles.counterpartyMatches, { backgroundColor: theme.surfaceRaised, borderColor: theme.borderSubtle }]}>{counterpartyMatches.map(match => <Pressable key={`${match.type}-${match.id}`} onPress={() => { setCounterpartyName(match.name); setCounterpartyId(match.id); setCounterpartyType(match.type); setCounterpartyMatches([]); }} style={[styles.counterpartyOption, { borderBottomColor: theme.borderSubtle }]}><Text style={{ color: theme.textPrimary, fontFamily: typography.families.bodySemibold }}>{match.name}</Text><Text style={[styles.subtle, { color: theme.textSecondary }]}>{match.phone || match.type}</Text></Pressable>)}</View>}
      <Field label="Nội dung" value={note} onChangeText={setNote} placeholder="Diễn giải nghiệp vụ" />
      {isAdmin && <><Field label="Thời điểm phát sinh" webType="datetime-local" style={styles.voucherDateInput} value={occurredAt} onChangeText={value => { setOccurredAt(value); setOccurrenceTimeEdited(true); }} placeholder="YYYY-MM-DDTHH:mm" /><Field label="Lý do ghi nhận" value={reason} onChangeText={setReason} placeholder="Bắt buộc khi ghi lùi thời điểm" /></>}
      <Text style={[styles.subtle, { color: theme.textSecondary }]}>Phiếu chỉ được ghi nhận sau khi máy chủ xác nhận; thử lại cùng nội dung sẽ không tạo trùng.</Text>
      {attempted && draftErrors.length > 0 && <Text testID="cashbook-voucher-validation" accessibilityRole="alert" style={[styles.subtle, { color: theme.danger }]}>{draftErrors.join('\n')}</Text>}
      {submitError && <InlineAlert message={submitError} />}
      <View style={styles.actions}><Button label="Đóng" variant="quiet" onPress={onClose} /><Button label="Ghi sổ" loading={saving} onPress={() => void handleSubmit()} /></View>
    </Surface></ScrollView></View>
  </Modal>;
};

const CashbookSettings: React.FC<{ visible: boolean; settings: CashbookSettingsDto | null; saving: boolean; error: string; onClose: () => void; onActivate: (accounts: Array<{ accountId: number; openingBalance: number; openingAt: string }>) => void; onCreateAccount: (input: FinancialAccountCreateInput) => void; onCreateCategory: (input: CashFlowCategoryCreateInput) => void }> = ({ visible, settings, saving, error, onClose, onActivate, onCreateAccount, onCreateCategory }) => {
  const { theme } = useTheme();
  const [balances, setBalances] = useState<Record<number, string>>({});
  const [openingAt, setOpeningAt] = useState(() => vietnamDate());
  const [activationAttempted, setActivationAttempted] = useState(false);
  const [accountCode, setAccountCode] = useState('BANK-01');
  const [accountName, setAccountName] = useState('Tài khoản ngân hàng');
  const [accountType, setAccountType] = useState<'CASH' | 'BANK' | 'E_WALLET'>('BANK');
  const [accountIdentifier, setAccountIdentifier] = useState('');
  const [bankName, setBankName] = useState('');
  const [makeDefault, setMakeDefault] = useState(true);
  const [categoryCode, setCategoryCode] = useState('OTHER_EXPENSE_01');
  const [categoryName, setCategoryName] = useState('Chi phí khác');
  const [categoryDirection, setCategoryDirection] = useState<CashbookDirection>('PAYMENT');
  const [affectsBusinessResult, setAffectsBusinessResult] = useState(true);
  const accounts = settings?.accounts.filter(account => account.isActive) ?? [];
  const activationErrors = cashbookActivationErrors(accounts, balances, openingAt);
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
    <View style={styles.overlay}><ScrollView contentContainerStyle={styles.modalScroll}><Surface style={styles.dialog}>
      <View style={styles.dialogHeading}><Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Cấu hình Sổ quỹ</Text><Pressable accessibilityRole="button" accessibilityLabel="Đóng cấu hình Sổ quỹ" style={styles.dialogClose} onPress={onClose}><X color={theme.textPrimary} /></Pressable></View>
      {!!error && <InlineAlert message={error} />}
      <Text style={[styles.subtle, { color: theme.textSecondary }]}>Khai báo số dư thực tế cho từng tài khoản tại thời điểm bắt đầu theo dõi.</Text>
      {settings?.activatedAt ? <><Text style={[styles.noticeTitle, { color: theme.success }]}>Đã kích hoạt · {new Date(settings.activatedAt).toLocaleString('vi-VN')}</Text>{accounts.map(account => <DetailLine key={account.id} label={account.name} value={`Số dư đầu kỳ ${formatVnd(account.openingBalance)}`} />)}</> : <>
        <Field label="Ngày bắt đầu theo dõi" webType="date" value={openingAt} onChangeText={setOpeningAt} placeholder="YYYY-MM-DD" />
        {accounts.map(account => <Field key={account.id} label={`${account.name} · ${account.type}`} value={balances[account.id] ?? ''} onChangeText={value => setBalances(current => ({ ...current, [account.id]: value }))} keyboardType="numeric" placeholder="Số dư đầu kỳ (VND)" />)}
        {activationAttempted && activationErrors.length > 0 && <InlineAlert message={activationErrors.join('\n')} />}
        <Button label="Kích hoạt Sổ quỹ" loading={saving} onPress={() => {
          if (saving) return; setActivationAttempted(true);
          if (activationErrors.length) return;
          onActivate(accounts.map(account => ({ accountId: account.id, openingBalance: Number(balances[account.id]), openingAt: cashbookDateBoundary(openingAt)! })));
        }} />
      </>}
      <View style={[styles.accountCreatePanel, { borderColor: theme.borderSubtle }]}>
        <Text style={[styles.noticeTitle, { color: theme.textPrimary }]}>Thêm tài khoản quỹ</Text>
        <Field label="Mã tài khoản" value={accountCode} onChangeText={setAccountCode} placeholder="BANK-01" />
        <Field label="Tên hiển thị" value={accountName} onChangeText={setAccountName} placeholder="Tên tài khoản" />
        <Choice label="Loại tài khoản" value={accountTypeLabels[accountType]} options={Object.values(accountTypeLabels)} onSelect={value => setAccountType((Object.keys(accountTypeLabels) as Array<keyof typeof accountTypeLabels>).find(type => accountTypeLabels[type] === value) ?? 'CASH')} />
        {accountType === 'BANK' && <><Field label="Ngân hàng" value={bankName} onChangeText={setBankName} placeholder="Tên ngân hàng" /><Field label="Số tài khoản" value={accountIdentifier} onChangeText={setAccountIdentifier} placeholder="Số tài khoản" /></>}
        {accountType === 'E_WALLET' && <><Field label="Nhà cung cấp ví" value={bankName} onChangeText={setBankName} placeholder="Momo, ZaloPay..." /><Field label="Định danh ví" value={accountIdentifier} onChangeText={setAccountIdentifier} placeholder="Số điện thoại / mã ví" /></>}
        <Pressable onPress={() => setMakeDefault(value => !value)} style={styles.defaultToggle}><Text style={{ color: theme.textPrimary }}>{makeDefault ? '☑' : '☐'} Đặt làm tài khoản mặc định cho loại này</Text></Pressable>
        <Button label="Tạo tài khoản" loading={saving} disabled={!accountCode.trim() || !accountName.trim()} onPress={() => {
          const input: FinancialAccountCreateInput = { code: accountCode.trim().toUpperCase(), name: accountName.trim(), type: accountType, isDefault: makeDefault };
          if (accountType === 'BANK') { input.bankName = bankName.trim() || null; input.accountNumber = accountIdentifier.trim() || null; }
          if (accountType === 'E_WALLET') { input.walletProvider = bankName.trim() || null; input.walletIdentifier = accountIdentifier.trim() || null; }
          onCreateAccount(input);
        }} />
      </View>
      <View style={[styles.accountCreatePanel, { borderColor: theme.borderSubtle }]}>
        <Text style={[styles.noticeTitle, { color: theme.textPrimary }]}>Thêm danh mục thu chi</Text>
        <Field label="Mã danh mục" value={categoryCode} onChangeText={setCategoryCode} placeholder="OTHER_EXPENSE_01" />
        <Field label="Tên danh mục" value={categoryName} onChangeText={setCategoryName} placeholder="Tên hiển thị" />
        <Choice label="Loại" value={categoryDirection} options={['RECEIPT', 'PAYMENT']} onSelect={value => { setCategoryDirection(value as CashbookDirection); setAffectsBusinessResult(value === 'PAYMENT'); }} />
        <Pressable onPress={() => setAffectsBusinessResult(value => !value)} style={styles.defaultToggle}><Text style={{ color: theme.textPrimary }}>{affectsBusinessResult ? '☑' : '☐'} Ảnh hưởng kết quả kinh doanh</Text></Pressable>
        <Button label="Tạo danh mục" loading={saving} disabled={!categoryCode.trim() || !categoryName.trim()} onPress={() => onCreateCategory({ code: categoryCode.trim().toUpperCase(), name: categoryName.trim(), direction: categoryDirection, affectsBusinessResultDefault: affectsBusinessResult })} />
      </View>
      <Button label="Đóng" variant="quiet" onPress={onClose} />
    </Surface></ScrollView></View>
  </Modal>;
};

const DetailLine: React.FC<{ label: string; value: string }> = ({ label, value }) => {
  const { theme } = useTheme();
  return <View style={[styles.detailLine, { borderBottomColor: theme.borderSubtle }]}><Text style={[styles.subtle, { color: theme.textSecondary }]}>{label}</Text><Text style={[styles.detailValue, { color: theme.textPrimary }]}>{value}</Text></View>;
};

const styles = StyleSheet.create({
  page: { flex: 1 }, content: { gap: spacing.lg, padding: spacing.lg, paddingBottom: spacing.xxl }, actions: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  notice: { gap: spacing.sm, padding: spacing.lg }, noticeTitle: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.md }, subtle: { fontFamily: typography.families.body, fontSize: typography.sizes.sm, lineHeight: typography.lineHeights.sm },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }, summaryGridCompact: { gap: spacing.sm }, summaryCard: { flexBasis: 210, flexGrow: 1, gap: spacing.xs, minWidth: 145, padding: spacing.md }, balanceCard: { borderLeftWidth: 4 }, cardLabel: { fontFamily: typography.families.bodyMedium, fontSize: typography.sizes.sm }, cardAmount: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.xxl, fontVariant: [...typography.numeric.fontVariant] },
  filterPanel: { gap: spacing.md, padding: spacing.md }, filterRow: { alignItems: 'flex-end', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }, filterColumn: { alignItems: 'stretch', flexDirection: 'column' }, choice: { gap: spacing.xs, position: 'relative' }, filterChoice: { flex: 1, minWidth: 140 }, fieldLabel: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.sm }, choiceButton: { borderRadius: radii.md, borderWidth: 1, justifyContent: 'center', minHeight: 44, paddingHorizontal: spacing.md }, options: { borderRadius: radii.md, borderWidth: 1, elevation: 5, position: 'absolute', top: 66, width: '100%', zIndex: 30 }, option: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  tableSurface: { overflow: 'hidden' }, tableHeading: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', padding: spacing.md }, sectionTitle: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.lg }, row: { alignItems: 'center', borderTopWidth: 1, flexDirection: 'row', gap: spacing.md, justifyContent: 'space-between', padding: spacing.md }, rowCompact: { alignItems: 'stretch', flexDirection: 'column', gap: spacing.xs }, rowMain: { flex: 1, gap: 3, minWidth: 0 }, rowMainCompact: { flexGrow: 0, width: '100%' }, rowTitleLine: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }, code: { flexShrink: 1, minWidth: 0, fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.md }, status: { fontFamily: typography.families.bodyMedium, fontSize: typography.sizes.xs }, relationship: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.xs }, amount: { flexShrink: 0, textAlign: 'right', fontFamily: typography.families.operationalBold, fontSize: typography.sizes.md, fontVariant: [...typography.numeric.fontVariant] }, amountCompact: { alignSelf: 'stretch' }, pagination: { alignItems: 'center', borderTopWidth: 1, flexDirection: 'row', justifyContent: 'center', gap: spacing.md, padding: spacing.md }, loading: { padding: spacing.xl },
  inlineChoice: { alignSelf: 'stretch', flexShrink: 0, minWidth: 0 }, inlineOptions: { elevation: 0, position: 'relative', top: 0, zIndex: 0 }, voucherScroll: { alignSelf: 'stretch', width: '100%' }, voucherDateInput: { minWidth: 0, width: '100%' }, dialogTitle: { flex: 1, minWidth: 0 }, dialogClose: { alignItems: 'center', flexShrink: 0, justifyContent: 'center', minHeight: spacing.touchTargetMobile, minWidth: spacing.touchTargetMobile },
  overlay: { alignItems: 'center', backgroundColor: 'rgba(19, 18, 17, 0.48)', flex: 1, justifyContent: 'center', padding: spacing.md }, modalScroll: { flexGrow: 1, justifyContent: 'center', width: '100%' }, dialog: { alignSelf: 'center', gap: spacing.md, maxWidth: 620, padding: spacing.lg, width: '100%' }, dialogHeading: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }, detailAmount: { fontFamily: typography.families.operationalBold, fontSize: typography.sizes.xxl }, detailLine: { borderBottomWidth: StyleSheet.hairlineWidth, gap: 2, paddingVertical: spacing.sm }, detailValue: { fontFamily: typography.families.bodySemibold, fontSize: typography.sizes.md }, accountCreatePanel: { borderRadius: radii.md, borderWidth: 1, gap: spacing.md, padding: spacing.md }, defaultToggle: { paddingVertical: spacing.xs }, counterpartyMatches: { borderRadius: radii.md, borderWidth: 1, overflow: 'hidden' }, counterpartyOption: { borderBottomWidth: StyleSheet.hairlineWidth, gap: 2, padding: spacing.sm }
});
