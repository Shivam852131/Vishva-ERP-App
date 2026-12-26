import React, { useState, useEffect } from 'react';
import { View, Text, Pressable, Modal, TextInput, Alert, ScrollView } from 'react-native';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import { Card, SectionTitle, BadgePill } from '@/src/ui';
import { ceStyles, fmtINR, fmtDate, statusVariant, isFinanceRole } from './shared';

export function FinanceTab({ role, accent, refreshTick }: { role?: string; accent: string; refreshTick: number }) {
  const canFin = isFinanceRole(role);
  const { data: stmts, refresh: refreshStmts } = useFetch<any>(canFin ? '/company/finance/statements' : null);
  const { data: journalsRaw, refresh: refreshJe } = useFetch<any>(canFin ? '/company/finance/journals' : null);
  const { data: expRaw, refresh: refreshExp } = useFetch<any>('/company/finance/expenses');
  const { mutate, loading: busy } = useMutate();

  const [expOpen, setExpOpen] = useState(false);
  const [expDesc, setExpDesc] = useState('');
  const [expCat, setExpCat] = useState('General');
  const [expAmt, setExpAmt] = useState('');

  useEffect(() => {
    if (refreshTick > 0) {
      if (canFin) { refreshStmts(); refreshJe(); }
      refreshExp();
    }
  }, [refreshTick, canFin, refreshStmts, refreshJe, refreshExp]);

  const expenses: any[] = expRaw?.expenses || [];
  const journals: any[] = journalsRaw?.entries || [];
  const tb = stmts?.trialBalance;
  const pl = stmts?.profitAndLoss;

  const submitExpense = async () => {
    const amount = Number(expAmt);
    if (!expDesc.trim() || !amount || amount <= 0) {
      return Alert.alert('Invalid Input', 'Enter a description and positive amount.');
    }
    try {
      await mutate('/company/finance/expenses', {
        method: 'POST',
        body: JSON.stringify({ description: expDesc.trim(), category: expCat.trim() || 'General', amount }),
      });
      setExpOpen(false); setExpDesc(''); setExpAmt('');
      refreshExp();
      Alert.alert('Submitted', 'Expense claim sent for approval.');
    } catch (e: any) {
      Alert.alert('Failed', e?.message || 'Could not submit expense');
    }
  };

  const setExpenseStatus = async (id: string, status: string) => {
    try {
      await mutate(`/company/finance/expenses/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      refreshExp(); refreshStmts(); refreshJe();
    } catch (e: any) {
      Alert.alert('Failed', e?.message || 'Could not update expense');
    }
  };

  const journalAction = async (id: string, action: 'post' | 'reverse') => {
    try {
      await mutate(`/company/finance/journals/${id}/${action}`, { method: 'POST', body: JSON.stringify({}) });
      refreshJe(); refreshStmts();
    } catch (e: any) {
      Alert.alert('Failed', e?.message || `Could not ${action} journal`);
    }
  };

  return (
    <View>
      {canFin && (
        <>
          <View style={ceStyles.row}>
            <View style={ceStyles.kpiCard}>
              <Text style={ceStyles.kpiLabel}>GL Revenue</Text>
              <Text style={[ceStyles.kpiVal, { color: '#059669' }]}>{fmtINR(pl?.totalRevenue)}</Text>
            </View>
            <View style={ceStyles.kpiCard}>
              <Text style={ceStyles.kpiLabel}>GL Expenses</Text>
              <Text style={[ceStyles.kpiVal, { color: '#E11D48' }]}>{fmtINR(pl?.totalExpenses)}</Text>
            </View>
          </View>
          <View style={[ceStyles.between, { marginBottom: 12 }]}>
            <Text style={ceStyles.itemSub}>
              Posted: {stmts?.postedEntries ?? 0} · Dr {fmtINR(tb?.totalDebit)} / Cr {fmtINR(tb?.totalCredit)}
            </Text>
            <BadgePill label={tb?.balanced !== false ? 'Balanced' : 'Out of Balance'} variant={tb?.balanced !== false ? 'success' : 'danger'} />
          </View>
        </>
      )}

      <View style={ceStyles.between}>
        <SectionTitle title="Expense Claims" />
        <Pressable onPress={() => setExpOpen(true)} style={[ceStyles.btn, { backgroundColor: accent }]} accessibilityRole="button" accessibilityLabel="Submit Expense">
          <Text style={ceStyles.btnTxt}>+ Submit</Text>
        </Pressable>
      </View>
      <Card style={{ marginBottom: 14 }}>
        {expenses.length === 0 ? (
          <Text style={ceStyles.empty}>No expense claims yet.</Text>
        ) : expenses.map((e) => (
          <View key={e._id} style={ceStyles.itemRow}>
            <View style={ceStyles.between}>
              <Text style={ceStyles.itemTitle}>{e.expenseNumber} · {fmtINR(e.totalAmount)}</Text>
              <BadgePill label={e.status} variant={statusVariant(e.status)} />
            </View>
            <Text style={ceStyles.itemSub}>{e.category} — {e.description}</Text>
            {canFin && e.status === 'submitted' && (
              <View style={ceStyles.chipRow}>
                <Pressable disabled={busy} onPress={() => setExpenseStatus(e._id, 'approved')} style={[ceStyles.btn, ceStyles.btnPrimary]}><Text style={ceStyles.btnTxt}>Approve</Text></Pressable>
                <Pressable disabled={busy} onPress={() => setExpenseStatus(e._id, 'rejected')} style={[ceStyles.btn, ceStyles.btnDanger]}><Text style={ceStyles.btnTxt}>Reject</Text></Pressable>
              </View>
            )}
            {canFin && e.status === 'approved' && (
              <View style={ceStyles.chipRow}>
                <Pressable disabled={busy} onPress={() => setExpenseStatus(e._id, 'paid')} style={[ceStyles.btn, ceStyles.btnSuccess]}><Text style={ceStyles.btnTxt}>Mark Paid & GL</Text></Pressable>
              </View>
            )}
          </View>
        ))}
      </Card>

      {canFin && (
        <>
          <SectionTitle title="Journal Entries (GL)" />
          <Card>
            {journals.length === 0 ? (
              <Text style={ceStyles.empty}>No journal entries posted yet.</Text>
            ) : journals.slice(0, 15).map((j) => (
              <View key={j._id} style={ceStyles.itemRow}>
                <View style={ceStyles.between}>
                  <Text style={ceStyles.itemTitle}>{j.entryNumber}</Text>
                  <BadgePill label={j.status} variant={statusVariant(j.status)} />
                </View>
                <Text style={ceStyles.itemSub}>{j.memo}</Text>
                <Text style={ceStyles.itemSub}>Dr {fmtINR(j.totalDebit)} · Cr {fmtINR(j.totalCredit)} · {fmtDate(j.date)}</Text>
                <View style={ceStyles.chipRow}>
                  {j.status === 'draft' && (
                    <Pressable disabled={busy} onPress={() => journalAction(j._id, 'post')} style={[ceStyles.btn, ceStyles.btnPrimary]}><Text style={ceStyles.btnTxt}>Post</Text></Pressable>
                  )}
                  {j.status === 'posted' && (
                    <Pressable disabled={busy} onPress={() => journalAction(j._id, 'reverse')} style={[ceStyles.btn, ceStyles.btnSoft]}><Text style={ceStyles.btnSoftTxt}>Reverse</Text></Pressable>
                  )}
                </View>
              </View>
            ))}
          </Card>
        </>
      )}

      <Modal visible={expOpen} transparent animationType="slide" onRequestClose={() => setExpOpen(false)}>
        <View style={ceStyles.modalBackdrop}>
          <View style={ceStyles.modalSheet}>
            <Text style={ceStyles.modalTitle}>Submit Expense Claim</Text>
            <Text style={ceStyles.label}>Category</Text>
            <TextInput style={ceStyles.input} value={expCat} onChangeText={setExpCat} placeholder="Travel / Utilities / IT & Software" />
            <Text style={ceStyles.label}>Description *</Text>
            <TextInput style={ceStyles.input} value={expDesc} onChangeText={setExpDesc} placeholder="e.g. Cloud server invoice" />
            <Text style={ceStyles.label}>Amount (₹) *</Text>
            <TextInput style={ceStyles.input} value={expAmt} onChangeText={setExpAmt} keyboardType="numeric" placeholder="0" />
            <View style={ceStyles.row}>
              <Pressable onPress={() => setExpOpen(false)} style={[ceStyles.btn, ceStyles.btnSoft, { flex: 1 }]}><Text style={ceStyles.btnSoftTxt}>Cancel</Text></Pressable>
              <Pressable disabled={busy} onPress={submitExpense} style={[ceStyles.btn, { backgroundColor: accent, flex: 1 }]}><Text style={ceStyles.btnTxt}>Submit</Text></Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export function CrmTab({ accent, refreshTick }: { accent: string; refreshTick: number }) {
  const { data: leadsRaw, refresh: refreshLeads } = useFetch<any>('/company/crm/leads');
  const { data: docsRaw, refresh: refreshDocs } = useFetch<any>('/company/crm/documents');
  const { mutate, loading: busy } = useMutate();

  const [leadOpen, setLeadOpen] = useState(false);
  const [ldTitle, setLdTitle] = useState('');
  const [ldContact, setLdContact] = useState('');
  const [ldVal, setLdVal] = useState('');
  const [payDoc, setPayDoc] = useState<any>(null);
  const [payAmt, setPayAmt] = useState('');

  useEffect(() => {
    if (refreshTick > 0) { refreshLeads(); refreshDocs(); }
  }, [refreshTick, refreshLeads, refreshDocs]);

  const leads: any[] = leadsRaw?.leads || [];
  const docs: any[] = docsRaw?.documents || [];

  const saveLead = async () => {
    if (!ldTitle.trim() || !ldContact.trim()) return Alert.alert('Missing Fields', 'Title and contact name are required.');
    try {
      await mutate('/company/crm/leads', {
        method: 'POST',
        body: JSON.stringify({ title: ldTitle.trim(), contactName: ldContact.trim(), expectedValue: Number(ldVal) || 0 }),
      });
      setLeadOpen(false); setLdTitle(''); setLdContact(''); setLdVal('');
      refreshLeads();
    } catch (e: any) { Alert.alert('Failed', e?.message || 'Could not save lead'); }
  };

  const convertLead = async (id: string) => {
    try {
      await mutate(`/company/crm/leads/${id}/convert`, { method: 'POST', body: JSON.stringify({}) });
      refreshLeads();
      Alert.alert('Converted', 'Lead converted to Customer.');
    } catch (e: any) { Alert.alert('Failed', e?.message || 'Conversion failed'); }
  };

  const postInvoice = async (id: string) => {
    try {
      await mutate(`/company/crm/documents/${id}/post`, { method: 'POST', body: JSON.stringify({}) });
      refreshDocs();
    } catch (e: any) { Alert.alert('Failed', e?.message || 'Could not post invoice'); }
  };

  const convertDoc = async (id: string, targetType: 'sales_order' | 'invoice') => {
    try {
      await mutate(`/company/crm/documents/${id}/convert`, { method: 'POST', body: JSON.stringify({ targetType }) });
      refreshDocs();
    } catch (e: any) { Alert.alert('Failed', e?.message || 'Conversion failed'); }
  };

  const recordPayment = async () => {
    const amount = Number(payAmt);
    if (!payDoc || !amount || amount <= 0) return Alert.alert('Invalid Amount', 'Enter a positive payment amount.');
    try {
      await mutate(`/company/crm/documents/${payDoc._id}/payments`, {
        method: 'POST',
        body: JSON.stringify({ amount, mode: 'bank' }),
      });
      setPayDoc(null); setPayAmt('');
      refreshDocs();
      Alert.alert('Recorded', 'Payment posted to GL.');
    } catch (e: any) { Alert.alert('Failed', e?.message || 'Payment failed'); }
  };

  return (
    <View>
      <View style={ceStyles.between}>
        <SectionTitle title="CRM Leads Pipeline" />
        <Pressable onPress={() => setLeadOpen(true)} style={[ceStyles.btn, { backgroundColor: accent }]} accessibilityRole="button" accessibilityLabel="Add Lead">
          <Text style={ceStyles.btnTxt}>+ Lead</Text>
        </Pressable>
      </View>
      <Card style={{ marginBottom: 14 }}>
        {leads.length === 0 ? (
          <Text style={ceStyles.empty}>No CRM leads yet.</Text>
        ) : leads.map((l) => (
          <View key={l._id} style={ceStyles.itemRow}>
            <View style={ceStyles.between}>
              <Text style={ceStyles.itemTitle}>{l.title}</Text>
              <BadgePill label={l.stage} variant={statusVariant(l.stage)} />
            </View>
            <Text style={ceStyles.itemSub}>{l.contactName} · {fmtINR(l.expectedValue)} ({l.probabilityPct}%)</Text>
            {!l.customerId && (
              <View style={ceStyles.chipRow}>
                <Pressable disabled={busy} onPress={() => convertLead(l._id)} style={[ceStyles.btn, ceStyles.btnSuccess]}>
                  <Text style={ceStyles.btnTxt}>Convert to Customer</Text>
                </Pressable>
              </View>
            )}
          </View>
        ))}
      </Card>

      <SectionTitle title="Quotes, Orders & Tax Invoices" />
      <Card>
        {docs.length === 0 ? (
          <Text style={ceStyles.empty}>No sales documents yet.</Text>
        ) : docs.map((d) => (
          <View key={d._id} style={ceStyles.itemRow}>
            <View style={ceStyles.between}>
              <Text style={ceStyles.itemTitle}>{d.docNumber} · {fmtINR(d.grandTotal)}</Text>
              <BadgePill label={d.status} variant={statusVariant(d.status)} />
            </View>
            <Text style={ceStyles.itemSub}>{d.docType.replace('_', ' ')} · {d.customerName} · Due {fmtINR(d.balanceDue)}</Text>
            <View style={ceStyles.chipRow}>
              {d.docType === 'quotation' && !['cancelled', 'accepted', 'confirmed'].includes(d.status) && (
                <Pressable disabled={busy} onPress={() => convertDoc(d._id, 'sales_order')} style={[ceStyles.btn, ceStyles.btnSoft]}>
                  <Text style={ceStyles.btnSoftTxt}>→ SO</Text>
                </Pressable>
              )}
              {d.docType !== 'invoice' && !['cancelled', 'accepted', 'confirmed'].includes(d.status) && (
                <Pressable disabled={busy} onPress={() => convertDoc(d._id, 'invoice')} style={[ceStyles.btn, ceStyles.btnPrimary]}>
                  <Text style={ceStyles.btnTxt}>→ Invoice</Text>
                </Pressable>
              )}
              {d.docType === 'invoice' && d.status === 'draft' && (
                <Pressable disabled={busy} onPress={() => postInvoice(d._id)} style={[ceStyles.btn, ceStyles.btnPrimary]}>
                  <Text style={ceStyles.btnTxt}>Post GL</Text>
                </Pressable>
              )}
              {d.docType === 'invoice' && !['draft', 'cancelled', 'paid'].includes(d.status) && (d.balanceDue || 0) > 0.01 && (
                <Pressable onPress={() => { setPayDoc(d); setPayAmt(String(d.balanceDue)); }} style={[ceStyles.btn, ceStyles.btnSuccess]}>
                  <Text style={ceStyles.btnTxt}>Receive Payment</Text>
                </Pressable>
              )}
            </View>
          </View>
        ))}
      </Card>

      <Modal visible={leadOpen} transparent animationType="slide" onRequestClose={() => setLeadOpen(false)}>
        <View style={ceStyles.modalBackdrop}>
          <ScrollView style={ceStyles.modalSheet}>
            <Text style={ceStyles.modalTitle}>New CRM Lead</Text>
            <Text style={ceStyles.label}>Opportunity Title *</Text>
            <TextInput style={ceStyles.input} value={ldTitle} onChangeText={setLdTitle} placeholder="e.g. Annual ERP Rollout" />
            <Text style={ceStyles.label}>Contact Name *</Text>
            <TextInput style={ceStyles.input} value={ldContact} onChangeText={setLdContact} placeholder="Full name" />
            <Text style={ceStyles.label}>Expected Value (₹)</Text>
            <TextInput style={ceStyles.input} value={ldVal} onChangeText={setLdVal} keyboardType="numeric" placeholder="0" />
            <View style={[ceStyles.row, { marginBottom: 20 }]}>
              <Pressable onPress={() => setLeadOpen(false)} style={[ceStyles.btn, ceStyles.btnSoft, { flex: 1 }]}><Text style={ceStyles.btnSoftTxt}>Cancel</Text></Pressable>
              <Pressable disabled={busy} onPress={saveLead} style={[ceStyles.btn, { backgroundColor: accent, flex: 1 }]}><Text style={ceStyles.btnTxt}>Save Lead</Text></Pressable>
            </View>
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={!!payDoc} transparent animationType="slide" onRequestClose={() => setPayDoc(null)}>
        <View style={ceStyles.modalBackdrop}>
          <View style={ceStyles.modalSheet}>
            <Text style={ceStyles.modalTitle}>Record Payment · {payDoc?.docNumber}</Text>
            <Text style={ceStyles.label}>Amount (₹)</Text>
            <TextInput style={ceStyles.input} value={payAmt} onChangeText={setPayAmt} keyboardType="numeric" />
            <View style={ceStyles.row}>
              <Pressable onPress={() => setPayDoc(null)} style={[ceStyles.btn, ceStyles.btnSoft, { flex: 1 }]}><Text style={ceStyles.btnSoftTxt}>Cancel</Text></Pressable>
              <Pressable disabled={busy} onPress={recordPayment} style={[ceStyles.btn, ceStyles.btnSuccess, { flex: 1 }]}><Text style={ceStyles.btnTxt}>Post Receipt</Text></Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
