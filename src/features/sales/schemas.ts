import { z } from 'zod';
import type { TFn } from '../../i18n/I18nProvider';
import { ORDER_METHODS, PAY_METHODS, SOURCES } from '../../types/sales';

const price = (t: TFn) => z.string().trim().regex(/^\d{1,9}(\.\d{1,2})?$/, t('validation.priceInvalid'));
const optPrice = (t: TFn) => z.string().trim().regex(/^(\d{1,9}(\.\d{1,2})?)?$/, t('validation.priceInvalid'));

export const customerSchema = (t: TFn) =>
  z.object({
    name: z.string().trim().min(2, t('validation.nameMin')).max(120, t('validation.tooLong')),
    phone: z
      .string()
      .trim()
      .refine((s) => /^(\+88|88)?01[3-9]\d{8}$/.test(s.replace(/[\s-]/g, '')), t('validation.phoneInvalid')),
    email: z.string().trim().refine((s) => s === '' || /^\S+@\S+\.\S+$/.test(s), t('validation.emailInvalid')),
    address: z.string().trim().max(500, t('validation.tooLong')),
    district: z.string().trim().max(80, t('validation.tooLong')),
    notes: z.string().trim().max(1000, t('validation.tooLong')),
    status: z.enum(['active', 'archived']),
  });
export type CustomerFormValues = z.infer<ReturnType<typeof customerSchema>>;

export const paymentSchema = (t: TFn) =>
  z.object({
    amount: price(t).refine((s) => Number(s) > 0, t('validation.priceInvalid')),
    method: z.enum(PAY_METHODS),
    kind: z.enum(['payment', 'refund']),
    orderId: z.string(),
    reference: z.string().trim().max(100, t('validation.tooLong')),
    note: z.string().trim().max(500, t('validation.tooLong')),
    receivedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, t('validation.dateInvalid')),
  });
export type PaymentFormValues = z.infer<ReturnType<typeof paymentSchema>>;

export const orderSchema = (t: TFn) =>
  z.object({
    items: z
      .array(
        z.object({
          productId: z.string(),
          name: z.string(),
          sku: z.string(),
          unit: z.string(),
          stock: z.number(),
          quantity: z.string().trim().regex(/^\d{1,5}$/, t('validation.positiveInt')).refine((s) => Number(s) > 0, t('validation.positiveInt')),
          unitPrice: price(t),
          unitDiscount: optPrice(t),
        }),
      )
      .min(1, t('validation.itemsRequired')),
    orderDiscount: optPrice(t),
    deliveryArea: z.enum(['inside_dhaka', 'outside_dhaka']),
    deliveryCharge: price(t),
    paymentMethod: z.enum(ORDER_METHODS),
    source: z.enum(SOURCES),
    deliveryAddress: z.string().trim().min(5, t('validation.addressShort')).max(500, t('validation.tooLong')),
    notes: z.string().trim().max(1000, t('validation.tooLong')),
    orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, t('validation.dateInvalid')),
    advancePayment: optPrice(t),
    advanceMethod: z.enum(PAY_METHODS),
    confirmNow: z.boolean(),
  });
export type OrderFormValues = z.infer<ReturnType<typeof orderSchema>>;
