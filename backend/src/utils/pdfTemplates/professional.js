const renderProfessionalPDF = (doc, data) => {
  const { company, customer, invoice } = data;
  const currency = invoice.currency || 'TND';

  const PAGE_LEFT = 50;
  const PAGE_WIDTH = 495; // Right edge = 545 (symmetric 50pt margins on A4)
  const PAGE_RIGHT = PAGE_LEFT + PAGE_WIDTH;

  // --- TOP ACCENT BAR ---
  doc.rect(0, 0, 595.28, 8).fill('#1A2B4C');

  // --- HEADER: Company Info (Left) & Invoice Meta (Right) ---
  let leftY = 34;
  doc.font('Helvetica-Bold').fontSize(16).fillColor('#1A2B4C');
  const companyName = (company.name || '').toUpperCase();
  doc.text(companyName, PAGE_LEFT, leftY, { width: 295 });
  leftY += doc.heightOfString(companyName, { width: 295 }) + 4;

  if (company.legalName) {
    doc.font('Helvetica').fontSize(9.5).fillColor('#475569');
    doc.text(company.legalName, PAGE_LEFT, leftY, { width: 295 });
    leftY += doc.heightOfString(company.legalName, { width: 295 }) + 3;
  }

  const companyDetails = [
    company.address,
    [company.city, company.postalCode, company.country].filter(Boolean).join(', '),
    company.phone ? `Phone: ${company.phone}` : null,
    company.email ? `Email: ${company.email}` : null,
    company.taxId ? `Matricule Fiscal: ${company.taxId}` : null
  ].filter(Boolean).join('\n');

  if (companyDetails) {
    doc.font('Helvetica').fontSize(9).fillColor('#475569');
    doc.text(companyDetails, PAGE_LEFT, leftY, { width: 295, lineGap: 2 });
    leftY += doc.heightOfString(companyDetails, { width: 295, lineGap: 2 });
  }

  // Right Aligned Invoice Header
  doc.font('Helvetica-Bold').fontSize(22).fillColor('#1A2B4C')
     .text('INVOICE', 355, 34, { width: 190, align: 'right' });

  doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#1E293B')
     .text(`Number: ${invoice.invoiceNumber || 'DRAFT'}`, 355, 64, { width: 190, align: 'right' });

  doc.font('Helvetica').fontSize(9.5).fillColor('#64748B')
     .text(`Date: ${new Date(invoice.invoiceDate).toLocaleDateString()}`, 355, 80, { width: 190, align: 'right' });

  const rightY = 98;
  const headerBottom = Math.max(leftY, rightY) + 16;

  // Divider line
  doc.moveTo(PAGE_LEFT, headerBottom).lineTo(PAGE_RIGHT, headerBottom)
     .strokeColor('#E2E8F0').lineWidth(1).stroke();

  // --- BILL TO CARD ---
  const billToY = headerBottom + 16;
  const cardPadX = 16;
  const innerLeft = PAGE_LEFT + cardPadX;
  const colGap = 20;
  const col1Width = 235;
  const col2X = innerLeft + col1Width + colGap;
  const col2Width = PAGE_RIGHT - col2X - 14;

  const clientTitle = customer.companyName && customer.companyName !== customer.name
    ? `${customer.name} (${customer.companyName})`
    : customer.name || 'Customer';

  const leftColLines = [
    customer.address,
    [customer.city, customer.postalCode, customer.country].filter(Boolean).join(', '),
    customer.taxId ? `Matricule Fiscal: ${customer.taxId}` : null
  ].filter(Boolean).join('\n');

  const rightColLines = [
    customer.phone ? `Phone: ${customer.phone}` : null,
    customer.email ? `Email: ${customer.email}` : null
  ].filter(Boolean).join('\n');

  doc.font('Helvetica-Bold').fontSize(11);
  const titleHeight = doc.heightOfString(clientTitle, { width: PAGE_WIDTH - cardPadX - 14 });

  doc.font('Helvetica').fontSize(9);
  const leftColHeight = leftColLines
    ? doc.heightOfString(leftColLines, { width: col1Width, lineGap: 2.5 })
    : 0;
  const rightColHeight = rightColLines
    ? doc.heightOfString(rightColLines, { width: col2Width, lineGap: 2.5 })
    : 0;

  const detailsHeight = Math.max(leftColHeight, rightColHeight);
  const cardHeight = 12 + 12 + titleHeight + (detailsHeight > 0 ? 6 + detailsHeight : 0) + 12;

  // Card background, border & left navy accent bar
  doc.roundedRect(PAGE_LEFT, billToY, PAGE_WIDTH, cardHeight, 4)
     .fillAndStroke('#F8FAFC', '#E2E8F0');
  doc.rect(PAGE_LEFT, billToY, 4, cardHeight).fill('#1A2B4C');

  // Card text
  let cursorY = billToY + 11;
  doc.font('Helvetica-Bold').fontSize(8).fillColor('#64748B')
     .text('BILL TO', innerLeft, cursorY, { characterSpacing: 0.8 });

  cursorY += 13;
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F172A')
     .text(clientTitle, innerLeft, cursorY, { width: PAGE_WIDTH - cardPadX - 14 });

  cursorY += titleHeight + 6;
  if (leftColLines) {
    doc.font('Helvetica').fontSize(9).fillColor('#334155')
       .text(leftColLines, innerLeft, cursorY, { width: col1Width, lineGap: 2.5 });
  }
  if (rightColLines) {
    doc.font('Helvetica').fontSize(9).fillColor('#334155')
       .text(rightColLines, col2X, cursorY, { width: col2Width, lineGap: 2.5 });
  }

  const applyVat = invoice.applyVat !== false;

  // --- TABLE HEADER ---
  let y = billToY + cardHeight + 22;

  const drawTableHeader = (headerY) => {
    doc.rect(PAGE_LEFT, headerY, PAGE_WIDTH, 24).fill('#1A2B4C');
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#FFFFFF');

    if (applyVat) {
      doc.text('Ref / SKU', 58, headerY + 7, { width: 58 })
         .text('Item / Description', 120, headerY + 7, { width: 148 })
         .text('Unit', 272, headerY + 7, { width: 42, align: 'center' })
         .text('Qty', 318, headerY + 7, { width: 32, align: 'right' })
         .text('Unit Price', 355, headerY + 7, { width: 62, align: 'right' })
         .text('VAT %', 422, headerY + 7, { width: 35, align: 'right' })
         .text('Total HT', 462, headerY + 7, { width: 75, align: 'right' });
    } else {
      doc.text('Ref / SKU', 58, headerY + 7, { width: 64 })
         .text('Item / Description', 128, headerY + 7, { width: 172 })
         .text('Unit', 305, headerY + 7, { width: 45, align: 'center' })
         .text('Qty', 355, headerY + 7, { width: 32, align: 'right' })
         .text('Unit Price', 393, headerY + 7, { width: 60, align: 'right' })
         .text('Total HT', 459, headerY + 7, { width: 78, align: 'right' });
    }
  };

  drawTableHeader(y);
  y += 24;

  // --- TABLE ROWS ---
  const descWidth = applyVat ? 148 : 172;
  invoice.items.forEach((item, index) => {
    const refStr = item.reference || '—';
    const unitStr = item.unit || item.productId?.unit || 'unit';
    const descStr = item.productName || '';

    doc.font('Helvetica').fontSize(9);
    const descHeight = doc.heightOfString(descStr, { width: descWidth });
    const rowHeight = Math.max(24, descHeight + 12);

    if (y + rowHeight > 730) {
      doc.addPage();
      y = 50;
      drawTableHeader(y);
      y += 24;
    }

    if (index % 2 === 1) {
      doc.rect(PAGE_LEFT, y, PAGE_WIDTH, rowHeight).fill('#F8FAFC');
    }

    const textY = y + 6;
    doc.font('Helvetica').fontSize(9).fillColor('#1E293B');

    if (applyVat) {
      doc.text(refStr, 58, textY, { width: 58 })
         .text(descStr, 120, textY, { width: 148 })
         .text(unitStr, 272, textY, { width: 42, align: 'center' })
         .text(item.quantity.toString(), 318, textY, { width: 32, align: 'right' })
         .text(item.unitPrice.toFixed(3), 355, textY, { width: 62, align: 'right' })
         .text(`${item.vatRate}%`, 422, textY, { width: 35, align: 'right' })
         .font('Helvetica-Bold')
         .text(`${item.lineHT.toFixed(3)} ${currency}`, 462, textY, { width: 75, align: 'right' });
    } else {
      doc.text(refStr, 58, textY, { width: 64 })
         .text(descStr, 128, textY, { width: 172 })
         .text(unitStr, 305, textY, { width: 45, align: 'center' })
         .text(item.quantity.toString(), 355, textY, { width: 32, align: 'right' })
         .text(item.unitPrice.toFixed(3), 393, textY, { width: 60, align: 'right' })
         .font('Helvetica-Bold')
         .text(`${item.lineHT.toFixed(3)} ${currency}`, 459, textY, { width: 78, align: 'right' });
    }

    y += rowHeight;
    doc.moveTo(PAGE_LEFT, y).lineTo(PAGE_RIGHT, y)
       .strokeColor('#E2E8F0').lineWidth(0.5).stroke();
  });

  // --- SUMMARY / TOTALS ---
  y += 16;
  const summaryX = 345;
  const summaryWidth = 200; // 345 + 200 = 545 (aligned to table right edge)

  doc.font('Helvetica').fontSize(9.5).fillColor('#475569')
     .text('Subtotal HT:', summaryX, y, { width: 95, align: 'right' })
     .font('Helvetica-Bold').fillColor('#1E293B')
     .text(`${invoice.subtotalHT.toFixed(3)} ${currency}`, summaryX + 100, y, { width: 92, align: 'right' });
  y += 18;

  if (invoice.discount > 0) {
    doc.font('Helvetica').fontSize(9.5).fillColor('#475569')
       .text('Discount:', summaryX, y, { width: 95, align: 'right' })
       .font('Helvetica-Bold').fillColor('#DC2626')
       .text(`-${invoice.discount.toFixed(3)} ${currency}`, summaryX + 100, y, { width: 92, align: 'right' });
    y += 18;
  }

  if (applyVat) {
    doc.font('Helvetica').fontSize(9.5).fillColor('#475569')
       .text('VAT Total:', summaryX, y, { width: 95, align: 'right' })
       .font('Helvetica-Bold').fillColor('#1E293B')
       .text(`${invoice.vatTotal.toFixed(3)} ${currency}`, summaryX + 100, y, { width: 92, align: 'right' });
    y += 20;
  }

  // Highlighted Total TTC Box
  doc.rect(summaryX, y, summaryWidth, 28).fill('#1A2B4C');
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#FFFFFF')
     .text('TOTAL TTC:', summaryX + 12, y + 8, { width: 85 })
     .text(`${invoice.totalTTC.toFixed(3)} ${currency}`, summaryX + 95, y + 8, { width: 97, align: 'right' });

  // --- FOOTER: Bank details & Terms ---
  const footerY = Math.max(y + 55, 700);
  if (footerY < 780) {
    doc.moveTo(PAGE_LEFT, footerY).lineTo(PAGE_RIGHT, footerY)
       .strokeColor('#E2E8F0').lineWidth(0.75).stroke();

    doc.font('Helvetica-Bold').fontSize(9).fillColor('#1A2B4C')
       .text('Payment Information & Terms', PAGE_LEFT, footerY + 10);

    const paymentNotes = [
      company.bankName ? `Bank: ${company.bankName}` : null,
      company.bankAccount ? `RIB / Account: ${company.bankAccount}` : null,
      invoice.paymentTerms ? `Payment Terms: ${invoice.paymentTerms}` : null,
      invoice.notes ? `Notes: ${invoice.notes}` : null
    ].filter(Boolean).join('  |  ');

    doc.font('Helvetica').fontSize(8.5).fillColor('#64748B')
       .text(paymentNotes || 'Thank you for your business!', PAGE_LEFT, footerY + 24, { width: PAGE_WIDTH });
  }
};

module.exports = renderProfessionalPDF;
