import React, { useState, useEffect } from 'react';
import { View, Text, Pressable, Modal, TextInput, Alert } from 'react-native';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import { Card, SectionTitle, BadgePill } from '@/src/ui';
import { ceStyles, fmtINR, fmtDate, statusVariant, isAdminRole, isFinanceRole } from './shared';

export function ProcurementTab({ role, accent, refreshTick }: { role?: string; accent: string; refreshTick: number }) {
  const canProc = isFinanceRole(role);
  const canApprove = isAdminRole(role);
  const { data: prsRaw, refresh: refreshPrs } = useFetch<any>('/company/procurement/requisitions');
  const { data: posRaw, refresh: refreshPos } = useFetch<any>(canProc ? '/company/procurement/purchase-orders' : null);
  const { data: billsRaw, refresh: refreshBills } = useFetch<any>(canProc ? '/company/procurement/bills' : null);
  const { mutate, loading: busy } = useMutate();

  const [prOpen, setPrOpen] = useState(false);
  const [prDesc, setPrDesc] = useState('');
  const [prQty, setPrQty] = useState('1');
  const [prRate, setPrRate] = useState('');
  const [payBill, setPayBill] = useState<any>(null);
  const [payAmt, setPayAmt] = useState('');

  useEffect(() => {
    if (refreshTick > 0) {
      refreshPrs();
      if (canProc) { refreshPos(); refreshBills(); }
    }
  }, [refreshTick, canProc, refreshPrs, refreshPos, refreshBills]);

  const prs: any[] = prsRaw?.requisitions || [];
  const pos: any[] = posRaw?.orders || [];
  const bills: any[] = billsRaw?.bills || [];

  const submitPr = async () => {
    if (!prDesc.trim()) return Alert.alert('Missing Item', 'Enter an item description.');
    try {
      await mutate('/company/procurement/requisitions', {
        method: 'POST',
        body: JSON.stringify({
          reason: prDesc.trim(),
          lines: [{ description: prDesc.trim(), quantity: Number(prQty) || 1, unitPrice: Number(prRate) || 0, taxRatePct: 18 }],
        }),
      });
      setPrOpen(false); setPrDesc(''); setPrQty('1'); setPrRate('');
      refreshPrs();
    } catch (e: any) { Alert.alert('Failed', e?.message || 'Could not raise PR'); }
  };

  const setPrStatus = async (id: string, status: string) => {
    try {
      await mutate(`/company/procurement/requisitions/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      refreshPrs();
    } catch (e: any) { Alert.alert('Failed', e?.message || 'Could not update PR'); }
  };

  const approvePo = async (id: string) => {
    try {
      await mutate(`/company/procurement/purchase-orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'approved' }) });
      refreshPos();
    } catch (e: any) { Alert.alert('Failed', e?.message || 'Could not approve PO'); }
  };

  const receiveGrn = async (po: any) => {
    const items = (po.lines || [])
      .filter((l: any) => (l.quantity - (l.receivedQuantity || 0)) > 0)
      .map((l: any) => ({
        poLineId: l._id,
        skuId: l.skuId,
        description: l.description,
        receivedQty: l.quantity - (l.receivedQuantity || 0),
        unitCost: l.unitPrice,
      }));
    try {
      await mutate('/company/procurement/grns', { method: 'POST', body: JSON.stringify({ poId: po._id, items, notes: 'Mobile GRN receipt' }) });
      refreshPos();
      Alert.alert('GRN Recorded', `Updated stock and status for ${po.poNumber}`);
    } catch (e: any) { Alert.alert('Failed', e?.message || 'Could not record GRN'); }
  };

  const approveBill = async (id: string) => {
    try {
      await mutate(`/company/procurement/bills/${id}/approve`, { method: 'POST', body: JSON.stringify({}) });
      refreshBills();
    } catch (e: any) { Alert.alert('Failed', e?.message || 'Could not approve bill'); }
  };

  const submitBillPay = async () => {
    const amount = Number(payAmt);
    if (!payBill || !amount || amount <= 0) return Alert.alert('Invalid Amount', 'Enter a positive payment amount.');
    try {
      await mutate(`/company/procurement/bills/${payBill._id}/payments`, { method: 'POST', body: JSON.stringify({ amount, mode: 'bank' }) });
      setPayBill(null); setPayAmt('');
      refreshBills();
    } catch (e: any) { Alert.alert('Failed', e?.message || 'Could not pay bill'); }
  };

  return (
    <View>
      <View style={ceStyles.between}>
        <SectionTitle title="Purchase Requisitions" />
        <Pressable onPress={() => setPrOpen(true)} style={[ceStyles.btn, { backgroundColor: accent }]} accessibilityRole="button" accessibilityLabel="Raise Purchase Requisition">
          <Text style={ceStyles.btnTxt}>+ Raise PR</Text>
        </Pressable>
      </View>
      <Card style={{ marginBottom: 14 }}>
        {prs.length === 0 ? <Text style={ceStyles.empty}>No purchase requisitions yet.</Text> : prs.map((p) => (
          <View key={p._id} style={ceStyles.itemRow}>
            <View style={ceStyles.between}>
              <Text style={ceStyles.itemTitle}>{p.prNumber} · {fmtINR(p.estimatedTotal)}</Text>
              <BadgePill label={p.status} variant={statusVariant(p.status)} />
            </View>
            <Text style={ceStyles.itemSub}>{p.department} · {p.urgency} · {p.reason || '—'}</Text>
            {canApprove && p.status === 'submitted' && (
              <View style={ceStyles.chipRow}>
                <Pressable disabled={busy} onPress={() => setPrStatus(p._id, 'approved')} style={[ceStyles.btn, ceStyles.btnPrimary]}><Text style={ceStyles.btnTxt}>Approve</Text></Pressable>
                <Pressable disabled={busy} onPress={() => setPrStatus(p._id, 'rejected')} style={[ceStyles.btn, ceStyles.btnDanger]}><Text style={ceStyles.btnTxt}>Reject</Text></Pressable>
              </View>
            )}
          </View>
        ))}
      </Card>

      {canProc && (
        <>
          <SectionTitle title="Purchase Orders" />
          <Card style={{ marginBottom: 14 }}>
            {pos.length === 0 ? <Text style={ceStyles.empty}>No purchase orders yet.</Text> : pos.map((o) => (
              <View key={o._id} style={ceStyles.itemRow}>
                <View style={ceStyles.between}>
                  <Text style={ceStyles.itemTitle}>{o.poNumber} · {fmtINR(o.grandTotal)}</Text>
                  <BadgePill label={o.status} variant={statusVariant(o.status)} />
                </View>
                <Text style={ceStyles.itemSub}>{o.vendorName} · {fmtDate(o.orderDate)}</Text>
                <View style={ceStyles.chipRow}>
                  {o.status === 'draft' && (
                    <Pressable disabled={busy} onPress={() => approvePo(o._id)} style={[ceStyles.btn, ceStyles.btnPrimary]}><Text style={ceStyles.btnTxt}>Approve</Text></Pressable>
                  )}
                  {['approved', 'sent', 'partially_received'].includes(o.status) && (
                    <Pressable disabled={busy} onPress={() => receiveGrn(o)} style={[ceStyles.btn, ceStyles.btnSuccess]}><Text style={ceStyles.btnTxt}>Receive GRN</Text></Pressable>
                  )}
                </View>
              </View>
            ))}
          </Card>

          <SectionTitle title="Vendor Bills (AP)" />
          <Card>
            {bills.length === 0 ? <Text style={ceStyles.empty}>No vendor bills yet.</Text> : bills.map((b) => (
              <View key={b._id} style={ceStyles.itemRow}>
                <View style={ceStyles.between}>
                  <Text style={ceStyles.itemTitle}>{b.billNumber} · {fmtINR(b.grandTotal)}</Text>
                  <BadgePill label={b.status} variant={statusVariant(b.status)} />
                </View>
                <Text style={ceStyles.itemSub}>{b.vendorName} · Balance {fmtINR(b.balanceDue)}</Text>
                <View style={ceStyles.chipRow}>
                  {b.status === 'draft' && (
                    <Pressable disabled={busy} onPress={() => approveBill(b._id)} style={[ceStyles.btn, ceStyles.btnPrimary]}><Text style={ceStyles.btnTxt}>Approve & GL</Text></Pressable>
                  )}
                  {!['draft', 'cancelled', 'paid'].includes(b.status) && (b.balanceDue || 0) > 0.01 && (
                    <Pressable onPress={() => { setPayBill(b); setPayAmt(String(b.balanceDue)); }} style={[ceStyles.btn, ceStyles.btnSuccess]}><Text style={ceStyles.btnTxt}>Pay Bill</Text></Pressable>
                  )}
                </View>
              </View>
            ))}
          </Card>
        </>
      )}

      <Modal visible={prOpen} transparent animationType="slide" onRequestClose={() => setPrOpen(false)}>
        <View style={ceStyles.modalBackdrop}>
          <View style={ceStyles.modalSheet}>
            <Text style={ceStyles.modalTitle}>Raise Purchase Requisition</Text>
            <Text style={ceStyles.label}>Item / Purpose *</Text>
            <TextInput style={ceStyles.input} value={prDesc} onChangeText={setPrDesc} placeholder="e.g. Lab routers" />
            <View style={ceStyles.row}>
              <View style={{ flex: 1 }}><Text style={ceStyles.label}>Qty</Text><TextInput style={ceStyles.input} value={prQty} onChangeText={setPrQty} keyboardType="numeric" /></View>
              <View style={{ flex: 1 }}><Text style={ceStyles.label}>Est. Rate (₹)</Text><TextInput style={ceStyles.input} value={prRate} onChangeText={setPrRate} keyboardType="numeric" /></View>
            </View>
            <View style={ceStyles.row}>
              <Pressable onPress={() => setPrOpen(false)} style={[ceStyles.btn, ceStyles.btnSoft, { flex: 1 }]}><Text style={ceStyles.btnSoftTxt}>Cancel</Text></Pressable>
              <Pressable disabled={busy} onPress={submitPr} style={[ceStyles.btn, { backgroundColor: accent, flex: 1 }]}><Text style={ceStyles.btnTxt}>Submit PR</Text></Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!payBill} transparent animationType="slide" onRequestClose={() => setPayBill(null)}>
        <View style={ceStyles.modalBackdrop}>
          <View style={ceStyles.modalSheet}>
            <Text style={ceStyles.modalTitle}>Pay Bill · {payBill?.billNumber}</Text>
            <Text style={ceStyles.label}>Amount (₹)</Text>
            <TextInput style={ceStyles.input} value={payAmt} onChangeText={setPayAmt} keyboardType="numeric" />
            <View style={ceStyles.row}>
              <Pressable onPress={() => setPayBill(null)} style={[ceStyles.btn, ceStyles.btnSoft, { flex: 1 }]}><Text style={ceStyles.btnSoftTxt}>Cancel</Text></Pressable>
              <Pressable disabled={busy} onPress={submitBillPay} style={[ceStyles.btn, ceStyles.btnSuccess, { flex: 1 }]}><Text style={ceStyles.btnTxt}>Post Payment</Text></Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export function HrmsTab({ role, accent, refreshTick }: { role?: string; accent: string; refreshTick: number }) {
  const canHr = isFinanceRole(role);
  const canApprove = isAdminRole(role);
  const { data: runsRaw, refresh: refreshRuns } = useFetch<any>(canHr ? '/company/hrms/payroll-runs' : null);
  const { data: slipsRaw, refresh: refreshSlips } = useFetch<any>('/company/hrms/payslips');
  const { data: empsRaw, refresh: refreshEmps } = useFetch<any>(canHr ? '/company/hrms/employees' : null);
  const { mutate, loading: busy } = useMutate();

  const [genOpen, setGenOpen] = useState(false);
  const now = new Date();
  const [month, setMonth] = useState(String(now.getMonth() + 1));
  const [year, setYear] = useState(String(now.getFullYear()));

  useEffect(() => {
    if (refreshTick > 0) {
      refreshSlips();
      if (canHr) { refreshRuns(); refreshEmps(); }
    }
  }, [refreshTick, canHr, refreshRuns, refreshSlips, refreshEmps]);

  const runs: any[] = runsRaw?.runs || [];
  const slips: any[] = slipsRaw?.payslips || [];
  const emps: any[] = empsRaw?.employees || [];

  const generateRun = async () => {
    try {
      await mutate('/company/hrms/payroll-runs/generate', {
        method: 'POST',
        body: JSON.stringify({ month: Number(month), year: Number(year), workingDays: 30 }),
      });
      setGenOpen(false);
      refreshRuns(); refreshSlips();
      Alert.alert('Payroll Draft Ready', `Generated payroll for ${month}/${year}`);
    } catch (e: any) { Alert.alert('Failed', e?.message || 'Could not generate payroll'); }
  };

  const setRunStatus = async (id: string, status: 'approved' | 'paid') => {
    try {
      await mutate(`/company/hrms/payroll-runs/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      refreshRuns(); refreshSlips();
    } catch (e: any) { Alert.alert('Failed', e?.message || 'Could not update payroll run'); }
  };

  return (
    <View>
      {canHr && (
        <>
          <View style={ceStyles.between}>
            <SectionTitle title={`Payroll Runs (${emps.length} staff)`} />
            <Pressable onPress={() => setGenOpen(true)} style={[ceStyles.btn, { backgroundColor: accent }]} accessibilityRole="button" accessibilityLabel="Generate Monthly Payroll">
              <Text style={ceStyles.btnTxt}>+ Run Payroll</Text>
            </Pressable>
          </View>
          <Card style={{ marginBottom: 14 }}>
            {runs.length === 0 ? <Text style={ceStyles.empty}>No payroll runs yet.</Text> : runs.map((r) => (
              <View key={r._id} style={ceStyles.itemRow}>
                <View style={ceStyles.between}>
                  <Text style={ceStyles.itemTitle}>{r.runNumber} ({r.month}/{r.year})</Text>
                  <BadgePill label={r.status} variant={statusVariant(r.status)} />
                </View>
                <Text style={ceStyles.itemSub}>{r.employeeCount} staff · Gross {fmtINR(r.totalGross)} · Net {fmtINR(r.totalNet)}</Text>
                {canApprove && r.status !== 'paid' && (
                  <View style={ceStyles.chipRow}>
                    {r.status === 'draft' && (
                      <Pressable disabled={busy} onPress={() => setRunStatus(r._id, 'approved')} style={[ceStyles.btn, ceStyles.btnPrimary]}><Text style={ceStyles.btnTxt}>Approve</Text></Pressable>
                    )}
                    {r.status === 'approved' && (
                      <Pressable disabled={busy} onPress={() => setRunStatus(r._id, 'paid')} style={[ceStyles.btn, ceStyles.btnSuccess]}><Text style={ceStyles.btnTxt}>Pay & GL</Text></Pressable>
                    )}
                  </View>
                )}
              </View>
            ))}
          </Card>
        </>
      )}

      <SectionTitle title={canHr ? 'Payslips Register' : 'My Payslips'} />
      <Card>
        {slips.length === 0 ? <Text style={ceStyles.empty}>No payslips available yet.</Text> : slips.map((s) => (
          <View key={s._id} style={ceStyles.itemRow}>
            <View style={ceStyles.between}>
              <Text style={ceStyles.itemTitle}>{s.employeeName} · {s.month}/{s.year}</Text>
              <BadgePill label={s.status} variant={statusVariant(s.status)} />
            </View>
            <Text style={ceStyles.itemSub}>Gross {fmtINR(s.grossEarnings)} · Ded {fmtINR(s.totalDeductions)} · PF {fmtINR(s.pf)} · TDS {fmtINR(s.tds)}</Text>
            <Text style={[ceStyles.itemTitle, { color: '#059669' }]}>Net Pay: {fmtINR(s.netPay)}</Text>
          </View>
        ))}
      </Card>

      <Modal visible={genOpen} transparent animationType="slide" onRequestClose={() => setGenOpen(false)}>
        <View style={ceStyles.modalBackdrop}>
          <View style={ceStyles.modalSheet}>
            <Text style={ceStyles.modalTitle}>Generate Monthly Payroll</Text>
            <View style={ceStyles.row}>
              <View style={{ flex: 1 }}><Text style={ceStyles.label}>Month (1–12)</Text><TextInput style={ceStyles.input} value={month} onChangeText={setMonth} keyboardType="numeric" /></View>
              <View style={{ flex: 1 }}><Text style={ceStyles.label}>Year</Text><TextInput style={ceStyles.input} value={year} onChangeText={setYear} keyboardType="numeric" /></View>
            </View>
            <View style={ceStyles.row}>
              <Pressable onPress={() => setGenOpen(false)} style={[ceStyles.btn, ceStyles.btnSoft, { flex: 1 }]}><Text style={ceStyles.btnSoftTxt}>Cancel</Text></Pressable>
              <Pressable disabled={busy} onPress={generateRun} style={[ceStyles.btn, { backgroundColor: accent, flex: 1 }]}><Text style={ceStyles.btnTxt}>Generate</Text></Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export function WarehouseTab({ refreshTick }: { refreshTick: number }) {
  const { data: whRaw, refresh: refreshWh } = useFetch<any>('/company/warehouse/warehouses');
  const { data: skuRaw, refresh: refreshSkus } = useFetch<any>('/company/warehouse/skus');
  useEffect(() => {
    if (refreshTick > 0) { refreshWh(); refreshSkus(); }
  }, [refreshTick, refreshWh, refreshSkus]);

  const warehouses: any[] = whRaw?.warehouses || [];
  const skus: any[] = skuRaw?.skus || [];

  return (
    <View>
      <SectionTitle title={`Warehouses (${warehouses.length})`} />
      <Card style={{ marginBottom: 14 }}>
        {warehouses.length === 0 ? <Text style={ceStyles.empty}>No warehouses configured yet.</Text> : warehouses.map((w) => (
          <View key={w._id} style={ceStyles.itemRow}>
            <View style={ceStyles.between}>
              <Text style={ceStyles.itemTitle}>{w.code} — {w.name}</Text>
              <BadgePill label={w.type} variant="info" />
            </View>
            <Text style={ceStyles.itemSub}>{w.location || 'Main campus'}</Text>
          </View>
        ))}
      </Card>

      <SectionTitle title={`SKU Stock & Valuation (${skus.length})`} />
      <Card>
        {skus.length === 0 ? <Text style={ceStyles.empty}>No SKUs registered yet.</Text> : skus.map((s) => (
          <View key={s._id} style={ceStyles.itemRow}>
            <View style={ceStyles.between}>
              <Text style={ceStyles.itemTitle}>{s.skuCode} · {s.name}</Text>
              <BadgePill label={s.lowStock ? 'LOW STOCK' : 'OK'} variant={s.lowStock ? 'danger' : 'success'} />
            </View>
            <Text style={ceStyles.itemSub}>On hand: {s.totalQty} {s.unit} (reorder ≤ {s.reorderLevel}) · Value {fmtINR(s.stockValue)}</Text>
          </View>
        ))}
      </Card>
    </View>
  );
}

const NEXT_TASK: Record<string, string> = { todo: 'in_progress', in_progress: 'review', review: 'done', done: 'todo' };

export function ProjectsTab({ role, accent, refreshTick }: { role?: string; accent: string; refreshTick: number }) {
  const canApprove = isFinanceRole(role);
  const { data: projRaw, refresh: refreshProj } = useFetch<any>('/company/projects/projects');
  const { data: tasksRaw, refresh: refreshTasks } = useFetch<any>('/company/projects/tasks');
  const { data: tsRaw, refresh: refreshTs } = useFetch<any>('/company/projects/timesheets');
  const { mutate, loading: busy } = useMutate();

  const [tsOpen, setTsOpen] = useState(false);
  const [selectedProjId, setSelectedProjId] = useState('');
  const [tsHours, setTsHours] = useState('2');
  const [tsDesc, setTsDesc] = useState('');

  useEffect(() => {
    if (refreshTick > 0) { refreshProj(); refreshTasks(); refreshTs(); }
  }, [refreshTick, refreshProj, refreshTasks, refreshTs]);

  const projects: any[] = projRaw?.projects || [];
  const tasks: any[] = tasksRaw?.tasks || [];
  const timesheets: any[] = tsRaw?.timesheets || [];

  const logHours = async () => {
    const pid = selectedProjId || projects[0]?._id;
    if (!pid) return Alert.alert('No Project', 'Create a project first.');
    try {
      await mutate('/company/projects/timesheets', {
        method: 'POST',
        body: JSON.stringify({ projectId: pid, hours: Number(tsHours) || 1, description: tsDesc.trim() }),
      });
      setTsOpen(false); setTsHours('2'); setTsDesc('');
      refreshTs();
    } catch (e: any) { Alert.alert('Failed', e?.message || 'Could not log hours'); }
  };

  const cycleTask = async (t: any) => {
    try {
      await mutate(`/company/projects/tasks/${t._id}/status`, { method: 'PATCH', body: JSON.stringify({ status: NEXT_TASK[t.status] || 'done' }) });
      refreshTasks(); refreshProj();
    } catch (e: any) { Alert.alert('Failed', e?.message || 'Could not update task'); }
  };

  const setTsStatus = async (id: string, status: 'approved' | 'rejected') => {
    try {
      await mutate(`/company/projects/timesheets/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      refreshTs(); refreshProj();
    } catch (e: any) { Alert.alert('Failed', e?.message || 'Could not update timesheet'); }
  };

  return (
    <View>
      <View style={ceStyles.between}>
        <SectionTitle title="Projects" />
        <Pressable onPress={() => setTsOpen(true)} style={[ceStyles.btn, { backgroundColor: accent }]} accessibilityRole="button" accessibilityLabel="Log Timesheet Hours">
          <Text style={ceStyles.btnTxt}>+ Log Hours</Text>
        </Pressable>
      </View>
      <Card style={{ marginBottom: 14 }}>
        {projects.length === 0 ? <Text style={ceStyles.empty}>No projects yet.</Text> : projects.map((p) => (
          <View key={p._id} style={ceStyles.itemRow}>
            <View style={ceStyles.between}>
              <Text style={ceStyles.itemTitle}>{p.code} · {p.name}</Text>
              <BadgePill label={`${p.progressPct || 0}%`} variant={statusVariant(p.status)} />
            </View>
            <Text style={ceStyles.itemSub}>Budget {fmtINR(p.budget)} · Actual {fmtINR(p.actualCost)} · {p.loggedHours || 0}h</Text>
            <View style={ceStyles.progressTrack}><View style={[ceStyles.progressFill, { width: `${Math.min(100, p.progressPct || 0)}%`, backgroundColor: accent }]} /></View>
          </View>
        ))}
      </Card>

      <SectionTitle title="Tasks (Tap to advance)" />
      <Card style={{ marginBottom: 14 }}>
        {tasks.length === 0 ? <Text style={ceStyles.empty}>No tasks yet.</Text> : tasks.map((t) => (
          <Pressable key={t._id} disabled={busy} onPress={() => cycleTask(t)} style={ceStyles.itemRow} accessibilityRole="button" accessibilityLabel={`Advance task ${t.title}`}>
            <View style={ceStyles.between}>
              <Text style={ceStyles.itemTitle}>{t.title}</Text>
              <BadgePill label={t.status.replace('_', ' ')} variant={statusVariant(t.status)} />
            </View>
            <Text style={ceStyles.itemSub}>{t.assigneeName || 'Unassigned'} · {t.loggedHours || 0}/{t.estimatedHours || 0}h</Text>
          </Pressable>
        ))}
      </Card>

      <SectionTitle title="Timesheets" />
      <Card>
        {timesheets.length === 0 ? <Text style={ceStyles.empty}>No timesheets submitted yet.</Text> : timesheets.map((t) => (
          <View key={t._id} style={ceStyles.itemRow}>
            <View style={ceStyles.between}>
              <Text style={ceStyles.itemTitle}>{t.userName} · {t.hours}h</Text>
              <BadgePill label={t.status} variant={statusVariant(t.status)} />
            </View>
            <Text style={ceStyles.itemSub}>{t.projectId?.code || '—'} · {t.description || '—'}</Text>
            {canApprove && t.status === 'submitted' && (
              <View style={ceStyles.chipRow}>
                <Pressable disabled={busy} onPress={() => setTsStatus(t._id, 'approved')} style={[ceStyles.btn, ceStyles.btnSuccess]}><Text style={ceStyles.btnTxt}>Approve</Text></Pressable>
                <Pressable disabled={busy} onPress={() => setTsStatus(t._id, 'rejected')} style={[ceStyles.btn, ceStyles.btnDanger]}><Text style={ceStyles.btnTxt}>Reject</Text></Pressable>
              </View>
            )}
          </View>
        ))}
      </Card>

      <Modal visible={tsOpen} transparent animationType="slide" onRequestClose={() => setTsOpen(false)}>
        <View style={ceStyles.modalBackdrop}>
          <View style={ceStyles.modalSheet}>
            <Text style={ceStyles.modalTitle}>Log Timesheet Hours</Text>
            <Text style={ceStyles.label}>Project</Text>
            <View style={[ceStyles.chipRow, { marginBottom: 10 }]}>
              {projects.map((p) => (
                <Pressable key={p._id} onPress={() => setSelectedProjId(p._id)} style={[ceStyles.pillBtn, (selectedProjId || projects[0]?._id) === p._id && { backgroundColor: accent, borderColor: accent }]}>
                  <Text style={[ceStyles.pillBtnTxt, (selectedProjId || projects[0]?._id) === p._id && { color: '#FFFFFF' }]}>{p.code}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={ceStyles.label}>Hours *</Text>
            <TextInput style={ceStyles.input} value={tsHours} onChangeText={setTsHours} keyboardType="numeric" />
            <Text style={ceStyles.label}>Summary</Text>
            <TextInput style={ceStyles.input} value={tsDesc} onChangeText={setTsDesc} placeholder="Work completed" />
            <View style={ceStyles.row}>
              <Pressable onPress={() => setTsOpen(false)} style={[ceStyles.btn, ceStyles.btnSoft, { flex: 1 }]}><Text style={ceStyles.btnSoftTxt}>Cancel</Text></Pressable>
              <Pressable disabled={busy} onPress={logHours} style={[ceStyles.btn, { backgroundColor: accent, flex: 1 }]}><Text style={ceStyles.btnTxt}>Submit</Text></Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
