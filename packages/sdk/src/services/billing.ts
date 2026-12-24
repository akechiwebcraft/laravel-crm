/**
 * Billing Service client — the platform billing domain: Plans, Subscriptions,
 * Invoices and Payments. Maps to the gateway `billing` upstream (`/billing/*`).
 * Money is in integer minor units (cents). Subscriptions/invoices/payments
 * reference the customer tenant being billed (not the calling admin's tenant).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  BillingMetricsSummary,
  CreditNote,
  Invoice,
  InvoiceInput,
  InvoiceListQuery,
  Payment,
  PaymentInput,
  PaymentListQuery,
  Plan,
  PlanInput,
  PlanListQuery,
  Subscription,
  SubscriptionInput,
  SubscriptionListQuery,
} from './models';
import { buildQuery } from './query';

export class BillingService {
  constructor(private readonly client: ApiClient) {}

  // ── Plans ──
  listPlans(query?: PlanListQuery): Promise<ApiResponse<{ items: Plan[] }>> {
    return this.client.get<{ items: Plan[] }>(`/billing/plans${buildQuery(query)}`);
  }

  getPlan(id: string): Promise<ApiResponse<Plan>> {
    return this.client.get<Plan>(`/billing/plans/${encodeURIComponent(id)}`);
  }

  createPlan(input: PlanInput): Promise<ApiResponse<Plan>> {
    return this.client.post<Plan>('/billing/plans', input);
  }

  updatePlan(id: string, input: Partial<PlanInput> & { status?: string }): Promise<ApiResponse<Plan>> {
    return this.client.patch<Plan>(`/billing/plans/${encodeURIComponent(id)}`, input);
  }

  archivePlan(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/billing/plans/${encodeURIComponent(id)}`);
  }

  // ── Subscriptions ──
  listSubscriptions(query?: SubscriptionListQuery): Promise<ApiResponse<{ items: Subscription[] }>> {
    return this.client.get<{ items: Subscription[] }>(`/billing/subscriptions${buildQuery(query)}`);
  }

  getSubscription(id: string): Promise<ApiResponse<Subscription>> {
    return this.client.get<Subscription>(`/billing/subscriptions/${encodeURIComponent(id)}`);
  }

  createSubscription(input: SubscriptionInput): Promise<ApiResponse<Subscription>> {
    return this.client.post<Subscription>('/billing/subscriptions', input);
  }

  updateSubscription(id: string, input: Partial<SubscriptionInput>): Promise<ApiResponse<Subscription>> {
    return this.client.patch<Subscription>(`/billing/subscriptions/${encodeURIComponent(id)}`, input);
  }

  cancelSubscription(id: string, atPeriodEnd = false): Promise<ApiResponse<Subscription>> {
    return this.client.post<Subscription>(`/billing/subscriptions/${encodeURIComponent(id)}/cancel`, { atPeriodEnd });
  }

  /** Real-time MRR/ARR/churn, computed in SQL over the full population — not a client-side sample. */
  getMetricsSummary(): Promise<ApiResponse<BillingMetricsSummary>> {
    return this.client.get<BillingMetricsSummary>('/billing/metrics/summary');
  }

  // ── Invoices ──
  listInvoices(query?: InvoiceListQuery): Promise<ApiResponse<{ items: Invoice[] }>> {
    return this.client.get<{ items: Invoice[] }>(`/billing/invoices${buildQuery(query)}`);
  }

  getInvoice(id: string): Promise<ApiResponse<Invoice>> {
    return this.client.get<Invoice>(`/billing/invoices/${encodeURIComponent(id)}`);
  }

  createInvoice(input: InvoiceInput): Promise<ApiResponse<Invoice>> {
    return this.client.post<Invoice>('/billing/invoices', input);
  }

  issueInvoice(id: string): Promise<ApiResponse<Invoice>> {
    return this.client.post<Invoice>(`/billing/invoices/${encodeURIComponent(id)}/issue`, {});
  }

  payInvoice(id: string, body: { method?: string; reference?: string } = {}): Promise<ApiResponse<Invoice>> {
    return this.client.post<Invoice>(`/billing/invoices/${encodeURIComponent(id)}/pay`, body);
  }

  voidInvoice(id: string): Promise<ApiResponse<Invoice>> {
    return this.client.post<Invoice>(`/billing/invoices/${encodeURIComponent(id)}/void`, {});
  }

  invoicePayments(id: string): Promise<ApiResponse<Payment[]>> {
    return this.client.get<Payment[]>(`/billing/invoices/${encodeURIComponent(id)}/payments`);
  }

  // ── Payments ──
  listPayments(query?: PaymentListQuery): Promise<ApiResponse<{ items: Payment[] }>> {
    return this.client.get<{ items: Payment[] }>(`/billing/payments${buildQuery(query)}`);
  }

  getPayment(id: string): Promise<ApiResponse<Payment>> {
    return this.client.get<Payment>(`/billing/payments/${encodeURIComponent(id)}`);
  }

  recordPayment(input: PaymentInput): Promise<ApiResponse<Payment>> {
    return this.client.post<Payment>('/billing/payments', input);
  }

  refundPayment(id: string, reason?: string): Promise<ApiResponse<Payment>> {
    return this.client.post<Payment>(`/billing/payments/${encodeURIComponent(id)}/refund`, { reason });
  }

  // ── Checkout (doc 27) ──
  createCheckoutSession(invoiceId: string, returnUrl?: string): Promise<ApiResponse<{ sessionId: string; redirectUrl: string }>> {
    return this.client.post<{ sessionId: string; redirectUrl: string }>(
      `/billing/invoices/${encodeURIComponent(invoiceId)}/checkout`,
      returnUrl ? { returnUrl } : {},
    );
  }

  getCheckoutStatus(invoiceId: string): Promise<ApiResponse<{ status: string }>> {
    return this.client.get<{ status: string }>(`/billing/invoices/${encodeURIComponent(invoiceId)}/checkout/status`);
  }

  // ── Credit Notes (doc 27) ──
  listCreditNotes(query?: { customerTenantId?: string; invoiceId?: string; status?: string; page?: number; pageSize?: number }): Promise<ApiResponse<{ items: CreditNote[] }>> {
    return this.client.get<{ items: CreditNote[] }>(`/billing/credit-notes${buildQuery(query)}`);
  }

  createCreditNote(input: { customerTenantId: string; invoiceId?: string; amountCents: number; currency?: string; reason?: string }): Promise<ApiResponse<CreditNote>> {
    return this.client.post<CreditNote>('/billing/credit-notes', input);
  }

  getCreditNote(id: string): Promise<ApiResponse<CreditNote>> {
    return this.client.get<CreditNote>(`/billing/credit-notes/${encodeURIComponent(id)}`);
  }

  issueCreditNote(id: string): Promise<ApiResponse<CreditNote>> {
    return this.client.post<CreditNote>(`/billing/credit-notes/${encodeURIComponent(id)}/issue`, {});
  }

  applyCreditNote(id: string): Promise<ApiResponse<CreditNote>> {
    return this.client.post<CreditNote>(`/billing/credit-notes/${encodeURIComponent(id)}/apply`, {});
  }

  voidCreditNote(id: string): Promise<ApiResponse<CreditNote>> {
    return this.client.post<CreditNote>(`/billing/credit-notes/${encodeURIComponent(id)}/void`, {});
  }

  // ── Usage metering (doc 27) ──
  getUsage(tenantId: string, type?: string): Promise<ApiResponse<{ summary: Record<string, number>; records: unknown[] }>> {
    const q = type ? `?type=${encodeURIComponent(type)}` : '';
    return this.client.get<{ summary: Record<string, number>; records: unknown[] }>(`/billing/tenants/${encodeURIComponent(tenantId)}/usage${q}`);
  }

  // ── Dunning (doc 27) ──
  runDunningSweep(): Promise<ApiResponse<{ processed: number }>> {
    return this.client.post<{ processed: number }>('/billing/dunning/sweep', {});
  }

  getDunningHistory(tenantId: string): Promise<ApiResponse<{ items: unknown[] }>> {
    return this.client.get<{ items: unknown[] }>(`/billing/dunning/tenants/${encodeURIComponent(tenantId)}`);
  }

  getDunningLatestStage(tenantId: string): Promise<ApiResponse<{ stage: string | null }>> {
    return this.client.get<{ stage: string | null }>(`/billing/dunning/tenants/${encodeURIComponent(tenantId)}/latest-stage`);
  }
}
