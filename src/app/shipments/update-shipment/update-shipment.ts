import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LookupEntity, SettingsLookupService } from '../../settings/settings-lookup.service';
import { ThousandsInputDirective } from '../../shared/thousands-input.directive';
import { SectionLockBadge } from '../../section-lock/section-lock-badge';
import { SectionLockInfo, SectionLockService } from '../../section-lock/section-lock.service';
import { ShipmentInfoPanel } from '../../shared/shipment-info-panel/shipment-info-panel';
import { CloseDealStatus, CustomerCollection, CustomerDue, PaymentDue, ShipmentDetail, SupplierInvoiceSummary, UpdateShipmentService } from './update-shipment.service';

type SectionKey = 'orderExecution' | 'shipOnBoard' | 'forwarder' | 'acd' | 'draftDocuments' | 'supplierFullSet' | 'paymentDue' | 'banking';

@Component({
  selector: 'app-update-shipment',
  imports: [CommonModule, FormsModule, ThousandsInputDirective, RouterLink, SectionLockBadge, ShipmentInfoPanel],
  templateUrl: './update-shipment.html'
})
export class UpdateShipment implements OnInit {
  private cdr = inject(ChangeDetectorRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  shipmentId!: number;
  detail: ShipmentDetail | null = null;
  loading = true;
  error = '';

  forwarders: LookupEntity[] = [];
  currencies: LookupEntity[] = [];
  couriers: LookupEntity[] = [];
  senderBanks: LookupEntity[] = [];
  receiverBanks: LookupEntity[] = [];
  tenors: LookupEntity[] = [];

  sectionOrder: SectionKey[] = ['orderExecution', 'shipOnBoard', 'acd', 'forwarder', 'draftDocuments', 'supplierFullSet', 'paymentDue', 'banking'];
  expandedSection: SectionKey | null = 'shipOnBoard';
  saving: Record<SectionKey, boolean> = {
    orderExecution: false, shipOnBoard: false, forwarder: false, acd: false, draftDocuments: false, supplierFullSet: false, paymentDue: false, banking: false
  };

  locks: Record<string, SectionLockInfo | null> = {};

  loadLocks(): void {
    this.lockService.getLocks('Shipment', this.shipmentId).subscribe({
      next: (list) => {
        this.locks = {};
        for (const l of list) this.locks[l.sectionKey] = l;
        this.cdr.markForCheck();
      }
    });
  }

  isLocked(key: string): boolean {
    return !!this.locks[key];
  }

  shipOnBoardForm = { sobActualDate: '' };
  confirming = false;

  forwarderForm = { forwarderId: null as number | null, actualShippingCost: null as number | null, currencyId: null as number | null, amountSaved: null as number | null, marineInsurance: false };
  acdForm = { processDate: '', costSettledDate: '', refNumber: '' };
  draftDocumentsForm = {
    initialDraftReceivedDate: '', finalDraftReceivedDate: '', finalDraftConfirmedDate: '',
    cooInitialDraftReceivedDate: '', cooRevisedDraftSentDate: '', cooFinalStampedCopyDate: '', cooNotRequired: false
  };

  // Supplier documents are complete once the BL is final AND the COO is final (or flagged not required).
  get supplierDocsComplete(): boolean {
    const f = this.draftDocumentsForm;
    return !!f.finalDraftConfirmedDate && (f.cooNotRequired || !!f.cooFinalStampedCopyDate);
  }

  onCooNotRequiredChange(checked: boolean): void {
    if (checked) {
      this.draftDocumentsForm.cooInitialDraftReceivedDate = '';
      this.draftDocumentsForm.cooRevisedDraftSentDate = '';
      this.draftDocumentsForm.cooFinalStampedCopyDate = '';
    }
  }
  supplierFullSetForm = { supplierInvoiceNo: '', supplierInvoiceDate: '', fsDispatchDate: '', fsDispatchedViaId: null as number | null, fsTrackingNumber: '', fsReceivedDate: '' };
  bankingForm = {
    senderBankId: null as number | null, osDocDispatchDate: '', osDocDispatchedViaId: null as number | null, osDocTrackingNumber: '',
    receivingBankId: null as number | null, necessaryGoodType: false, collectionRefNo: '', collectionValue: null as number | null, collectionCurrencyId: null as number | null,
    tenorId: null as number | null, senderToReceiverDispatchDate: '', senderToReceiverDispatchViaId: null as number | null, senderToReceiverTrackingNumber: ''
  };

  constructor(private lookups: SettingsLookupService, private service: UpdateShipmentService, private lockService: SectionLockService) {}

  ngOnInit(): void {
    this.shipmentId = Number(this.route.snapshot.paramMap.get('id'));

    this.lookups.getAll<LookupEntity>('forwarders').subscribe({ next: (r) => { this.forwarders = r; this.cdr.markForCheck(); } });
    this.lookups.getAll<LookupEntity>('currencies').subscribe({ next: (r) => { this.currencies = r; this.cdr.markForCheck(); } });
    this.lookups.getAll<LookupEntity>('couriers').subscribe({ next: (r) => { this.couriers = r; this.cdr.markForCheck(); } });
    this.lookups.getAll<LookupEntity>('sender-banks').subscribe({ next: (r) => { this.senderBanks = r; this.cdr.markForCheck(); } });
    this.lookups.getAll<LookupEntity>('receiver-banks').subscribe({ next: (r) => { this.receiverBanks = r; this.cdr.markForCheck(); } });
    this.lookups.getAll<LookupEntity>('tenors').subscribe({ next: (r) => { this.tenors = r; this.cdr.markForCheck(); } });

    this.loadDetail();
    this.loadLocks();
    this.loadPaymentDues();
    this.loadInvoiceSummary();
  }

  loadDetail(): void {
    this.service.getDetail(this.shipmentId).subscribe({
      next: (detail) => {
        this.detail = detail;

        if (detail.forwarder) this.forwarderForm = { ...detail.forwarder };
        if (detail.acd) this.acdForm = { processDate: detail.acd.processDate ?? '', costSettledDate: detail.acd.costSettledDate ?? '', refNumber: detail.acd.refNumber ?? '' };
        if (detail.draftDocuments) this.draftDocumentsForm = {
          initialDraftReceivedDate: detail.draftDocuments.initialDraftReceivedDate ?? '',
          finalDraftReceivedDate: detail.draftDocuments.finalDraftReceivedDate ?? '',
          finalDraftConfirmedDate: detail.draftDocuments.finalDraftConfirmedDate ?? '',
          cooInitialDraftReceivedDate: detail.draftDocuments.cooInitialDraftReceivedDate ?? '',
          cooRevisedDraftSentDate: detail.draftDocuments.cooRevisedDraftSentDate ?? '',
          cooFinalStampedCopyDate: detail.draftDocuments.cooFinalStampedCopyDate ?? '',
          cooNotRequired: detail.draftDocuments.cooNotRequired ?? false
        };
        if (detail.supplierFullSet) this.supplierFullSetForm = {
          supplierInvoiceNo: detail.supplierFullSet.supplierInvoiceNo ?? '', supplierInvoiceDate: detail.supplierFullSet.supplierInvoiceDate ?? '',
          fsDispatchDate: detail.supplierFullSet.fsDispatchDate ?? '', fsDispatchedViaId: detail.supplierFullSet.fsDispatchedViaId,
          fsTrackingNumber: detail.supplierFullSet.fsTrackingNumber ?? '', fsReceivedDate: detail.supplierFullSet.fsReceivedDate ?? ''
        };
        this.shipOnBoardForm = { sobActualDate: detail.sobActualDate ?? '' };
        if (detail.banking) this.bankingForm = {
          senderBankId: detail.banking.senderBankId, osDocDispatchDate: detail.banking.osDocDispatchDate ?? '', osDocDispatchedViaId: detail.banking.osDocDispatchedViaId,
          osDocTrackingNumber: detail.banking.osDocTrackingNumber ?? '', receivingBankId: detail.banking.receivingBankId, necessaryGoodType: detail.banking.necessaryGoodType,
          collectionRefNo: detail.banking.collectionRefNo ?? '', collectionValue: detail.banking.collectionValue, collectionCurrencyId: detail.banking.collectionCurrencyId,
          tenorId: detail.banking.tenorId, senderToReceiverDispatchDate: detail.banking.senderToReceiverDispatchDate ?? '',
          senderToReceiverDispatchViaId: detail.banking.senderToReceiverDispatchViaId,
          senderToReceiverTrackingNumber: detail.banking.senderToReceiverTrackingNumber ?? ''
        };

        this.loading = false;
        if (detail.isDirectSales) {
          this.loadCustomerDues();
          this.loadCustomerCollections();
          this.loadCloseStatus();
        }
        this.cdr.markForCheck();
      },
      error: () => {
        this.error = 'Could not load shipment.';
        this.loading = false;
        this.cdr.markForCheck();
      }
    });
  }

  invoiceSummary: SupplierInvoiceSummary | null = null;

  loadInvoiceSummary(): void {
    this.service.getSupplierInvoiceSummary(this.shipmentId).subscribe({
      next: (r) => { this.invoiceSummary = r; this.cdr.markForCheck(); },
      error: () => {}
    });
  }

  // --- Payment Due Schedule ---
  paymentDues: PaymentDue[] = [];
  loadingPaymentDues = true;
  newDueForm = { dueDate: '', amount: null as number | null, currencyId: null as number | null, label: '' };
  addingDue = false;
  editingDueId: number | null = null;
  editDueForm = { dueDate: '', amount: null as number | null, currencyId: null as number | null, label: '' };
  savingDueId: number | null = null;
  deletingDueId: number | null = null;

  loadPaymentDues(): void {
    this.loadingPaymentDues = true;
    this.service.getPaymentDues(this.shipmentId).subscribe({
      next: (r) => { this.paymentDues = r; this.loadingPaymentDues = false; this.cdr.markForCheck(); },
      error: () => { this.loadingPaymentDues = false; this.cdr.markForCheck(); }
    });
  }

  addPaymentDue(): void {
    if (!this.newDueForm.dueDate || !this.newDueForm.amount || !this.newDueForm.currencyId) return;
    this.addingDue = true;
    this.service.addPaymentDue(this.shipmentId, {
      dueDate: this.newDueForm.dueDate, amount: this.newDueForm.amount, currencyId: this.newDueForm.currencyId, label: this.newDueForm.label || null
    }).subscribe({
      next: () => {
        this.addingDue = false;
        this.newDueForm = { dueDate: '', amount: null, currencyId: null, label: '' };
        this.loadPaymentDues();
      },
      error: () => { this.addingDue = false; this.error = 'Could not add payment due.'; this.cdr.markForCheck(); }
    });
  }

  startEditDue(due: PaymentDue): void {
    this.editingDueId = due.id;
    this.editDueForm = { dueDate: due.dueDate, amount: due.amount, currencyId: due.currencyId, label: due.label || '' };
  }

  cancelEditDue(): void {
    this.editingDueId = null;
  }

  saveEditDue(dueId: number): void {
    if (!this.editDueForm.dueDate || !this.editDueForm.amount || !this.editDueForm.currencyId) return;
    this.savingDueId = dueId;
    this.service.updatePaymentDue(this.shipmentId, dueId, {
      dueDate: this.editDueForm.dueDate, amount: this.editDueForm.amount, currencyId: this.editDueForm.currencyId, label: this.editDueForm.label || null
    }).subscribe({
      next: () => {
        this.savingDueId = null;
        this.editingDueId = null;
        this.loadPaymentDues();
      },
      error: () => { this.savingDueId = null; this.error = 'Could not save payment due.'; this.cdr.markForCheck(); }
    });
  }

  deletePaymentDue(dueId: number): void {
    this.deletingDueId = dueId;
    this.service.deletePaymentDue(this.shipmentId, dueId).subscribe({
      next: () => { this.deletingDueId = null; this.loadPaymentDues(); },
      error: () => { this.deletingDueId = null; this.error = 'Could not delete payment due.'; this.cdr.markForCheck(); }
    });
  }

  dueStatus(due: PaymentDue): 'Unpaid' | 'Partial' | 'Paid' {
    if (due.paidUsd <= 0) return 'Unpaid';
    if (due.paidUsd >= due.amountUsd) return 'Paid';
    return 'Partial';
  }

  get totalDueUsd(): number {
    return this.paymentDues.reduce((sum, d) => sum + d.amountUsd, 0);
  }

  // Compared in USD so mixed-currency due rows still total correctly
  // against the shipment's own (converted) invoice value.
  get dueScheduleExceedsShipmentValue(): boolean {
    if (!this.invoiceSummary) return false;
    return this.totalDueUsd > this.invoiceSummary.invoiceValueUsd + 0.01;
  }

  sectionStatus(key: SectionKey): 'Not Started' | 'Saved' {
    if (!this.detail) return 'Not Started';
    if (key === 'shipOnBoard') return this.detail.sobActualDate ? 'Saved' : 'Not Started';
    return (this.detail as any)[key] ? 'Saved' : 'Not Started';
  }

  get collectionCurrencyCode(): string {
    const currency = this.currencies.find((c) => c.id === this.bankingForm.collectionCurrencyId);
    return (currency?.['code'] as string) ?? '';
  }

  // Amount Saved is fully derived — Budget vs. the freight cost already
  // converted to USD by the backend — never entered directly, so it can't
  // drift from the two real inputs that actually determine it.
  get amountSaved(): number | null {
    const budget = this.detail?.buShippingBudget;
    const costUsd = this.detail?.forwarder?.actualShippingCostUsd;
    if (budget == null || costUsd == null) return null;
    return budget - costUsd;
  }

  get amountSavedPercentOfBudget(): number | null {
    const budget = this.detail?.buShippingBudget;
    const saved = this.amountSaved;
    if (!budget || saved === null) return null;
    return (saved / budget) * 100;
  }

  toggleSection(key: SectionKey): void {
    this.expandedSection = this.expandedSection === key ? null : key;
  }

  goToNext(current: SectionKey): void {
    const idx = this.sectionOrder.indexOf(current);
    this.expandedSection = this.sectionOrder[idx + 1] ?? null;
    this.cdr.markForCheck();
  }

  private genericSave<K extends SectionKey>(
    key: K,
    save$: () => import('rxjs').Observable<any>,
    andNext: boolean
  ): void {
    this.saving[key] = true;
    save$().subscribe({
      next: (updated) => {
        this.saving[key] = false;
        if (this.detail) this.detail = { ...this.detail, [key]: updated };
        if (andNext) this.goToNext(key);
        this.cdr.markForCheck();
      },
      error: () => {
        this.saving[key] = false;
        this.error = `Could not save this section.`;
        this.cdr.markForCheck();
      }
    });
  }

  saveShipOnBoard(andNext: boolean): void {
    this.saving.shipOnBoard = true;
    this.service.saveShipOnBoard(this.shipmentId, { sobActualDate: this.shipOnBoardForm.sobActualDate || null }).subscribe({
      next: () => {
        this.saving.shipOnBoard = false;
        if (this.detail) this.detail = { ...this.detail, sobActualDate: this.shipOnBoardForm.sobActualDate || null };
        if (andNext) this.goToNext('shipOnBoard');
        this.cdr.markForCheck();
      },
      error: () => { this.saving.shipOnBoard = false; this.error = 'Could not save Ship on Board.'; this.cdr.markForCheck(); }
    });
  }

  saveForwarder(andNext: boolean): void {
    // amountSaved is derived (see the getter above), not entered — never
    // sent as part of the save; the backend computes actualShippingCostUsd
    // from actualShippingCost + currencyId, and Amount Saved is calculated
    // from that plus the order's own BU Shipping Budget.
    const { amountSaved, ...rest } = this.forwarderForm;
    this.genericSave('forwarder', () => this.service.saveForwarder(this.shipmentId, { ...rest, amountSaved: null }), andNext);
  }

  saveAcd(andNext: boolean): void {
    this.genericSave('acd', () => this.service.saveAcd(this.shipmentId, {
      processDate: this.acdForm.processDate || null,
      costSettledDate: this.acdForm.costSettledDate || null, refNumber: this.acdForm.refNumber || null
    }), andNext);
  }

  saveDraftDocuments(andNext: boolean): void {
    this.genericSave('draftDocuments', () => this.service.saveDraftDocuments(this.shipmentId, {
      initialDraftReceivedDate: this.draftDocumentsForm.initialDraftReceivedDate || null,
      finalDraftReceivedDate: this.draftDocumentsForm.finalDraftReceivedDate || null,
      finalDraftConfirmedDate: this.draftDocumentsForm.finalDraftConfirmedDate || null,
      cooInitialDraftReceivedDate: this.draftDocumentsForm.cooNotRequired ? null : (this.draftDocumentsForm.cooInitialDraftReceivedDate || null),
      cooRevisedDraftSentDate: this.draftDocumentsForm.cooNotRequired ? null : (this.draftDocumentsForm.cooRevisedDraftSentDate || null),
      cooFinalStampedCopyDate: this.draftDocumentsForm.cooNotRequired ? null : (this.draftDocumentsForm.cooFinalStampedCopyDate || null),
      cooNotRequired: this.draftDocumentsForm.cooNotRequired
    }), andNext);
  }

  saveSupplierFullSet(andNext: boolean): void {
    this.genericSave('supplierFullSet', () => this.service.saveSupplierFullSet(this.shipmentId, {
      supplierInvoiceNo: this.supplierFullSetForm.supplierInvoiceNo || null, supplierInvoiceDate: this.supplierFullSetForm.supplierInvoiceDate || null,
      fsDispatchDate: this.supplierFullSetForm.fsDispatchDate || null, fsDispatchedViaId: this.supplierFullSetForm.fsDispatchedViaId,
      fsTrackingNumber: this.supplierFullSetForm.fsTrackingNumber || null, fsReceivedDate: this.supplierFullSetForm.fsReceivedDate || null
    }), andNext);
  }

  saveBanking(andNext: boolean): void {
    this.genericSave('banking', () => this.service.saveBanking(this.shipmentId, {
      senderBankId: this.bankingForm.senderBankId, osDocDispatchDate: this.bankingForm.osDocDispatchDate || null,
      osDocDispatchedViaId: this.bankingForm.osDocDispatchedViaId, osDocTrackingNumber: this.bankingForm.osDocTrackingNumber || null,
      receivingBankId: this.bankingForm.receivingBankId, necessaryGoodType: this.bankingForm.necessaryGoodType,
      collectionRefNo: this.bankingForm.collectionRefNo || null, collectionValue: this.bankingForm.collectionValue,
      collectionCurrencyId: this.bankingForm.collectionCurrencyId, tenorId: this.bankingForm.tenorId,
      senderToReceiverDispatchViaId: this.bankingForm.senderToReceiverDispatchViaId,
      senderToReceiverTrackingNumber: this.bankingForm.senderToReceiverTrackingNumber || null,
      senderToReceiverDispatchDate: this.bankingForm.senderToReceiverDispatchDate || null
    }), andNext);
  }

  // --- Direct Sales: Customer Agreed Payment / Customer Collected Payment ---
  customerDues: CustomerDue[] = [];
  customerCollections: CustomerCollection[] = [];
  loadingCustomerDues = false;
  newCustomerDueForm = { dueDate: '', currencyId: null as number | null, value: null as number | null };
  addingCustomerDue = false;
  deletingCustomerDueId: number | null = null;
  newCustomerCollectionForm = { paymentDate: '', currencyId: null as number | null, value: null as number | null };
  addingCustomerCollection = false;
  deletingCustomerCollectionId: number | null = null;

  loadCustomerDues(): void {
    this.loadingCustomerDues = true;
    this.service.getCustomerDues(this.shipmentId).subscribe({
      next: (r) => { this.customerDues = r; this.loadingCustomerDues = false; this.cdr.markForCheck(); },
      error: () => { this.loadingCustomerDues = false; this.cdr.markForCheck(); }
    });
  }

  addCustomerDue(): void {
    if (!this.newCustomerDueForm.dueDate || !this.newCustomerDueForm.currencyId || !this.newCustomerDueForm.value) return;
    this.addingCustomerDue = true;
    this.service.addCustomerDue(this.shipmentId, {
      dueDate: this.newCustomerDueForm.dueDate, currencyId: this.newCustomerDueForm.currencyId, value: this.newCustomerDueForm.value
    }).subscribe({
      next: () => {
        this.addingCustomerDue = false;
        this.newCustomerDueForm = { dueDate: '', currencyId: null, value: null };
        this.loadCustomerDues();
      },
      error: () => { this.addingCustomerDue = false; this.error = 'Could not add customer due.'; this.cdr.markForCheck(); }
    });
  }

  deleteCustomerDue(dueId: number): void {
    this.deletingCustomerDueId = dueId;
    this.service.deleteCustomerDue(this.shipmentId, dueId).subscribe({
      next: () => { this.deletingCustomerDueId = null; this.loadCustomerDues(); },
      error: () => { this.deletingCustomerDueId = null; this.error = 'Could not delete customer due.'; this.cdr.markForCheck(); }
    });
  }

  loadCustomerCollections(): void {
    this.service.getCustomerCollections(this.shipmentId).subscribe({
      next: (r) => { this.customerCollections = r; this.cdr.markForCheck(); },
      error: () => {}
    });
  }

  addCustomerCollection(): void {
    if (!this.newCustomerCollectionForm.paymentDate || !this.newCustomerCollectionForm.currencyId || !this.newCustomerCollectionForm.value) return;
    this.addingCustomerCollection = true;
    this.service.addCustomerCollection(this.shipmentId, {
      paymentDate: this.newCustomerCollectionForm.paymentDate, currencyId: this.newCustomerCollectionForm.currencyId, value: this.newCustomerCollectionForm.value
    }).subscribe({
      next: () => {
        this.addingCustomerCollection = false;
        this.newCustomerCollectionForm = { paymentDate: '', currencyId: null, value: null };
        this.loadCustomerCollections();
      },
      error: () => { this.addingCustomerCollection = false; this.error = 'Could not add customer collection.'; this.cdr.markForCheck(); }
    });
  }

  deleteCustomerCollection(recordId: number): void {
    this.deletingCustomerCollectionId = recordId;
    this.service.deleteCustomerCollection(this.shipmentId, recordId).subscribe({
      next: () => { this.deletingCustomerCollectionId = null; this.loadCustomerCollections(); },
      error: () => { this.deletingCustomerCollectionId = null; this.error = 'Could not delete customer collection.'; this.cdr.markForCheck(); }
    });
  }

  // Totals shown per currency, rather than summed together, since Agreed
  // Payment and Collected Payment entries can each be in different
  // currencies — the Direct Sales Finance page is where a true
  // cross-currency (USD) comparison happens.
  get customerDueTotalsByCurrency(): { currencyCode: string; total: number }[] {
    const map = new Map<string, number>();
    for (const d of this.customerDues) map.set(d.currencyCode, (map.get(d.currencyCode) ?? 0) + d.value);
    return Array.from(map.entries()).map(([currencyCode, total]) => ({ currencyCode, total }));
  }

  get customerCollectionTotalsByCurrency(): { currencyCode: string; total: number }[] {
    const map = new Map<string, number>();
    for (const c of this.customerCollections) map.set(c.currencyCode, (map.get(c.currencyCode) ?? 0) + c.value);
    return Array.from(map.entries()).map(([currencyCode, total]) => ({ currencyCode, total }));
  }

  get customerBalanceByCurrency(): { currencyCode: string; balance: number }[] {
    const dueMap = new Map(this.customerDueTotalsByCurrency.map((x) => [x.currencyCode, x.total]));
    const collectedMap = new Map(this.customerCollectionTotalsByCurrency.map((x) => [x.currencyCode, x.total]));
    const codes = new Set([...dueMap.keys(), ...collectedMap.keys()]);
    return Array.from(codes).map((currencyCode) => ({
      currencyCode,
      balance: (dueMap.get(currencyCode) ?? 0) - (collectedMap.get(currencyCode) ?? 0)
    }));
  }

  // --- Direct Sales: Confirm Deal Closed ---
  closeDealStatus: CloseDealStatus | null = null;
  documentsHandedChecked = false;
  paymentCollectedChecked = false;
  closingDeal = false;

  loadCloseStatus(): void {
    this.service.getCloseStatus(this.shipmentId).subscribe({
      next: (r) => { this.closeDealStatus = r; this.cdr.markForCheck(); },
      error: () => {}
    });
  }

  closeDeal(): void {
    if (!this.documentsHandedChecked || !this.paymentCollectedChecked) return;
    this.closingDeal = true;
    this.service.closeDeal(this.shipmentId, {
      documentsHanded: this.documentsHandedChecked, paymentCollected: this.paymentCollectedChecked
    }).subscribe({
      next: (r) => {
        this.closingDeal = false;
        this.closeDealStatus = r;
        this.cdr.markForCheck();
      },
      error: () => { this.closingDeal = false; this.error = 'Could not close deal.'; this.cdr.markForCheck(); }
    });
  }

  confirmShipment(): void {
    this.confirming = true;
    this.service.confirmShipment(this.shipmentId).subscribe({
      next: () => {
        this.confirming = false;
        this.router.navigate(['/shipments']);
      },
      error: () => {
        this.confirming = false;
        this.error = 'Could not confirm shipment.';
        this.cdr.markForCheck();
      }
    });
  }
}
