import { z } from 'zod';
import type { TFn } from '../../i18n/I18nProvider';
import { PAY_METHODS } from '../../types/sales';

const price = (t: TFn) => z.string().trim().regex(/^\d{1,9}(\.\d{1,2})?$/, t('validation.priceInvalid'));
const optPrice = (t: TFn) => z.string().trim().regex(/^(\d{1,9}(\.\d{1,2})?)?$/, t('validation.priceInvalid'));
const dateStr = (t: TFn) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, t('validation.dateInvalid'));

export const supplierSchema = (t: TFn) =>
  z.object({
    name: z.string().trim().min(2, t('validation.nameMin')).max(120, t('validation.tooLong')),
    contactPerson: z.string().trim().max(120, t('validation.tooLong')),
    phone: z.string().trim().min(5, t('validation.phoneInvalid')).max(30, t('validation.phoneInvalid')).regex(/^[0-9+()\-\s]+$/, t('validation.phoneInvalid')),
    email: z.string().trim().refine((s) => s === '' || /^\S+@\S+\.\S+$/.test(s), t('validation.emailInvalid')),
    address: z.string().trim().max(500, t('validation.tooLong')),
    notes: z.string().trim().max(1000, t('validation.tooLong')),
    status: z.enum(['active', 'archived']),
  });
export type SupplierFormValues = z.infer<ReturnType<typeof supplierSchema>>;

export const supplierPaymentSchema = (t: TFn) =>
  z.object({
    amount: price(t).refine((s) => Number(s) > 0, t('validation.priceInvalid')),
    method: z.enum(PAY_METHODS),
    kind: z.enum(['payment', 'refund']),
    purchaseId: z.string(),
    reference: z.string().trim().max(100, t('validation.tooLong')),
    note: z.string().trim().max(500, t('validation.tooLong')),
    paidAt: dateStr(t),
  });
export type SupplierPaymentFormValues = z.infer<ReturnType<typeof supplierPaymentSchema>>;

export const purchaseSchema = (t: TFn) =>
  z.object({
    items: z
      .array(
        z.object({
          productId: z.string(),
          name: z.string(),
          sku: z.string(),
          unit: z.string(),
          quantity: z.string().trim().regex(/^\d{1,7}$/, t('validation.positiveInt')).refine((s) => Number(s) > 0, t('validation.positiveInt')),
          unitCost: price(t),
          batchNumber: z.string().trim().max(40, t('validation.tooLong')),
          expiryDate: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, t('validation.dateInvalid')),
        }),
      )
      .min(1, t('validation.itemsRequired')),
    invoiceNo: z.string().trim().max(60, t('validation.tooLong')),
    purchaseDate: dateStr(t),
    discount: optPrice(t),
    shippingCost: optPrice(t),
    paymentMethod: z.enum(PAY_METHODS),
    notes: z.string().trim().max(1000, t('validation.tooLong')),
    updateCost: z.boolean(),
    paidNow: optPrice(t),
    receiveNow: z.boolean(),
  });
export type PurchaseFormValues = z.infer<ReturnType<typeof purchaseSchema>>;

export const categorySchema = (t: TFn) =>
  z.object({
    name: z.string().trim().min(2, t('validation.nameMin')).max(60, t('validation.tooLong')),
    nameBn: z.string().trim().max(60, t('validation.tooLong')),
    isActive: z.boolean(),
  });
export type CategoryFormValues = z.infer<ReturnType<typeof categorySchema>>;

export const expenseSchema = (t: TFn) =>
  z.object({
    categoryId: z.string().min(1, t('validation.required')),
    amount: price(t).refine((s) => Number(s) > 0, t('validation.priceInvalid')),
    expenseDate: dateStr(t),
    description: z.string().trim().min(2, t('validation.descShort')).max(500, t('validation.tooLong')),
    paymentMethod: z.enum(PAY_METHODS),
    reference: z.string().trim().max(100, t('validation.tooLong')),
  });
export type ExpenseFormValues = z.infer<ReturnType<typeof expenseSchema>>;
