import { z } from 'zod';
import type { TFn } from '../../i18n/I18nProvider';
import { UNITS, type StockKind } from '../../types/catalog';

export const productSchema = (t: TFn) => {
  const price = z.string().trim().regex(/^\d{1,9}(\.\d{1,2})?$/, t('validation.priceInvalid'));
  const optionalPrice = z.string().trim().regex(/^(\d{1,9}(\.\d{1,2})?)?$/, t('validation.priceInvalid'));
  const whole = z.string().trim().regex(/^\d{1,7}$/, t('validation.wholeNumber'));
  return z
    .object({
      name: z.string().trim().min(2, t('validation.nameMin')).max(160, t('validation.tooLong')),
      sku: z
        .string()
        .trim()
        .min(1, t('validation.required'))
        .max(64, t('validation.tooLong'))
        .regex(/^[A-Za-z0-9._\-/]+$/, t('validation.skuInvalid')),
      barcode: z.string().trim().max(64, t('validation.tooLong')),
      category: z.string().trim().max(80, t('validation.tooLong')),
      brand: z.string().trim().max(80, t('validation.tooLong')),
      supplier: z.string().trim().max(120, t('validation.tooLong')),
      description: z.string().trim().max(2000, t('validation.tooLong')),
      purchasePrice: price,
      sellingPrice: price,
      discount: optionalPrice,
      minStockLevel: whole,
      unit: z.enum(UNITS),
      status: z.enum(['active', 'inactive', 'archived']),
      openingStock: whole,
      batchNumber: z.string().trim().max(40, t('validation.tooLong')),
      expiryDate: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, t('validation.dateInvalid')),
    })
    .refine((v) => Number(v.discount || 0) <= Number(v.sellingPrice), {
      path: ['discount'],
      message: t('validation.discountTooHigh'),
    });
};
export type ProductFormValues = z.infer<ReturnType<typeof productSchema>>;

export const stockSchema = (t: TFn, kind: StockKind) =>
  z
    .object({
      quantity: z.string().trim(),
      batchNumber: z.string().trim().max(40, t('validation.tooLong')),
      expiryDate: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, t('validation.dateInvalid')),
      unitCost: z.string().trim().regex(/^(\d{1,9}(\.\d{1,2})?)?$/, t('validation.priceInvalid')),
      batchId: z.string(),
      reason: z.string(),
      note: z.string().trim().max(500, t('validation.tooLong')),
      allowNegative: z.boolean(),
    })
    .superRefine((v, ctx) => {
      const re = kind === 'adjust' ? /^-?\d{1,7}$/ : /^\d{1,7}$/;
      if (!re.test(v.quantity) || Number(v.quantity) === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.Custom,
          path: ['quantity'],
          message: t(kind === 'adjust' ? 'validation.nonZeroInt' : 'validation.positiveInt'),
        });
      }
      if (kind !== 'in' && !v.reason) {
        ctx.addIssue({ code: z.ZodIssueCode.Custom, path: ['reason'], message: t('validation.required') });
      }
    });
export type StockFormValues = z.infer<ReturnType<typeof stockSchema>>;
