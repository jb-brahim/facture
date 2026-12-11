const Invoice = require('../models/Invoice');
const Customer = require('../models/Customer');
const Product = require('../models/Product');
const Company = require('../models/Company');
const Counter = require('../models/Counter');
const { calculateInvoiceTotals } = require('../utils/calculations');
const { formatInvoiceNumber, generateInvoiceNumber } = require('../utils/invoiceNumber');
const { deductStockForInvoice, restoreStockForInvoice } = require('./stockService');

/**
 * Build invoice item snapshot & calculate totals
 */
const buildInvoiceData = async (companyId, invoiceData) => {
  // 1. Verify Customer
  const customer = await Customer.findOne({ _id: invoiceData.customerId, companyId });
  if (!customer) {
    throw new Error('Customer not found or does not belong to your company');
  }

  // 2. Fetch Company currency
  const company = await Company.findById(companyId);
  const currency = company?.defaultCurrency || 'TND';

  const applyVat = invoiceData.applyVat !== undefined ? Boolean(invoiceData.applyVat) : true;

  // 3. Build snapshot for items
  const itemSnapshots = [];
  for (const itemInput of invoiceData.items) {
    const product = await Product.findOne({ _id: itemInput.productId, companyId });
    if (!product) {
      throw new Error(`Product with ID ${itemInput.productId} not found for your company`);
    }

    const unitPrice = itemInput.unitPrice !== undefined ? itemInput.unitPrice : product.sellingPrice;
    const rawVatRate = itemInput.vatRate !== undefined ? itemInput.vatRate : product.vatRate;
    const vatRate = applyVat ? Number(rawVatRate) : 0;

    itemSnapshots.push({
      productId: product._id,
      productName: product.name,
      reference: product.reference || '',
      unit: itemInput.unit || product.unit || 'unit',
      originCountry: product.originCountry || itemInput.originCountry || 'USA',
      description: itemInput.description || product.description || '',
      quantity: Number(itemInput.quantity),
      unitPrice: Number(unitPrice),
      vatRate,
      discount: Number(itemInput.discount || 0)
    });
  }

  // 4. Calculate Server-Side Totals
  const calculated = calculateInvoiceTotals(
    itemSnapshots,
    invoiceData.discount || 0,
    invoiceData.amountPaid || 0,
    currency
  );

  return {
    customer,
    currency,
    applyVat,
    calculated
  };
};

/**
 * Create a new Draft Invoice
 */
const createDraftInvoice = async (companyId, userId, invoiceInput) => {
  const { currency, applyVat, calculated } = await buildInvoiceData(companyId, invoiceInput);

  const invoice = new Invoice({
    companyId,
    customerId: invoiceInput.customerId,
    invoiceDate: invoiceInput.invoiceDate || new Date(),
    status: 'draft',
    paymentStatus: 'unpaid',
    currency,
    applyVat,
    items: calculated.items,
    subtotalHT: calculated.subtotalHT,
    discount: calculated.discount,
    totalHT: calculated.totalHT,
    vatTotal: calculated.vatTotal,
    totalTTC: calculated.totalTTC,
    amountPaid: 0,
    amountDue: calculated.totalTTC,
    paymentTerms: invoiceInput.paymentTerms || '30 days',
    paymentMethod: invoiceInput.paymentMethod || 'bank_transfer',
    notes: invoiceInput.notes || '',
    createdBy: userId
  });

  await invoice.save();
  return invoice;
};

/**
 * Finalize an invoice (Assign invoice number, reduce stock)
 */
const finalizeInvoice = async (invoiceId, companyId, userId) => {
  const invoice = await Invoice.findOne({ _id: invoiceId, companyId });
  if (!invoice) {
    throw new Error('Invoice not found');
  }

  if (invoice.status === 'finalized') {
    throw new Error('Invoice is already finalized');
  }

  if (invoice.status === 'cancelled') {
    throw new Error('Cannot finalize a cancelled invoice');
  }

  // Generate safe atomic invoice number if not already present
  if (!invoice.invoiceNumber) {
    invoice.invoiceNumber = await generateInvoiceNumber(companyId);
  }

  // Safe atomic stock deduction
  await deductStockForInvoice(invoice, companyId, userId);

  invoice.status = 'finalized';
  await invoice.save();

  return invoice;
};

/**
 * Cancel an invoice (Restore stock if finalized)
 */
const cancelInvoice = async (invoiceId, companyId, userId) => {
  const invoice = await Invoice.findOne({ _id: invoiceId, companyId });
  if (!invoice) {
    throw new Error('Invoice not found');
  }

  if (invoice.status === 'cancelled') {
    throw new Error('Invoice is already cancelled');
  }

  if (invoice.status === 'finalized') {
    await restoreStockForInvoice(invoice, companyId, userId);
  }

  invoice.status = 'cancelled';
  await invoice.save();

  return invoice;
};

/**
 * Sync an existing invoice's items and totals with the latest Product & Customer data
 */
const syncInvoiceWithLatestData = async (invoiceId, companyId) => {
  const existingInvoice = await Invoice.findOne({ _id: invoiceId, companyId });
  if (!existingInvoice) {
    throw new Error('Invoice not found');
  }

  if (existingInvoice.status === 'cancelled') {
    throw new Error('Cannot sync a cancelled invoice.');
  }

  // Strip snapshotted product fields so buildInvoiceData pulls the latest Product data
  const freshItemsInput = existingInvoice.items.map((it) => ({
    productId: it.productId,
    quantity: it.quantity,
    discount: it.discount || 0
  }));

  const { calculated } = await buildInvoiceData(companyId, {
    customerId: existingInvoice.customerId,
    items: freshItemsInput,
    discount: existingInvoice.discount,
    applyVat: existingInvoice.applyVat,
    amountPaid: existingInvoice.amountPaid
  });

  const updateFields = {
    items: calculated.items,
    subtotalHT: calculated.subtotalHT,
    discount: calculated.discount,
    totalHT: calculated.totalHT,
    vatTotal: calculated.vatTotal,
    totalTTC: calculated.totalTTC,
    amountDue: calculated.amountDue
  };

  if (existingInvoice.status === 'finalized') {
    if (calculated.amountDue <= 0) {
      updateFields.paymentStatus = 'paid';
    } else if (existingInvoice.amountPaid > 0) {
      updateFields.paymentStatus = 'partially_paid';
    } else {
      updateFields.paymentStatus = 'unpaid';
    }
  }

  return Invoice.findOneAndUpdate(
    { _id: invoiceId, companyId },
    { $set: updateFields },
    { new: true, runValidators: true }
  ).populate('customerId', 'name companyName phone email taxId');
};

/**
 * Automatically sync all non-cancelled invoices that reference a given product
 */
const syncInvoicesForProduct = async (productId, companyId) => {
  const invoices = await Invoice.find({
    companyId,
    status: { $ne: 'cancelled' },
    'items.productId': productId
  }).select('_id');

  for (const inv of invoices) {
    await syncInvoiceWithLatestData(inv._id, companyId);
  }
};

/**
 * Renumber remaining finalized invoices sequentially from 1 for the given year
 * and align Counter.seq so the next invoice continues the sequence.
 */
const renumberFinalizedInvoicesForYear = async (companyId, year) => {
  const company = await Company.findById(companyId);
  const prefix = company?.invoicePrefix || 'INV';
  const yearPattern = new RegExp(`-${year}-\\d+$`);

  const remaining = await Invoice.find({
    companyId,
    status: 'finalized',
    invoiceNumber: yearPattern
  }).sort({ createdAt: 1, _id: 1 });

  for (let i = 0; i < remaining.length; i++) {
    const expectedNumber = formatInvoiceNumber(prefix, year, i + 1);
    if (remaining[i].invoiceNumber !== expectedNumber) {
      await Invoice.updateOne(
        { _id: remaining[i]._id },
        { $set: { invoiceNumber: expectedNumber } }
      );
    }
  }

  await Counter.findOneAndUpdate(
    { companyId, year },
    { $set: { seq: remaining.length } },
    { upsert: true }
  );
};

module.exports = {
  buildInvoiceData,
  createDraftInvoice,
  finalizeInvoice,
  cancelInvoice,
  syncInvoiceWithLatestData,
  syncInvoicesForProduct,
  renumberFinalizedInvoicesForYear
};
