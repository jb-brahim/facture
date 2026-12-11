const { amountToFrenchWords } = require('../numberToFrenchWords');

const renderProfessionalPDF = (doc, data) => {
  const { company, customer, invoice } = data;
  const currency = invoice.currency || 'TND';
  const decimals = ['TND', 'KWD', 'BHD', 'OMR', 'JOD'].includes(currency) ? 3 : 2;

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
    company.phone ? `Tél : ${company.phone}` : null,
    company.email ? `Email : ${company.email}` : null,
    company.taxId ? `Matricule Fiscal : ${company.taxId}` : null
  ].filter(Boolean).join('\n');

  if (companyDetails) {
    doc.font('Helvetica').fontSize(9).fillColor('#475569');
    doc.text(companyDetails, PAGE_LEFT, leftY, { width: 295, lineGap: 2 });
    leftY += doc.heightOfString(companyDetails, { width: 295, lineGap: 2 });
  }

  // Right Aligned Invoice Header
  doc.font('Helvetica-Bold').fontSize(22).fillColor('#1A2B4C')
     .text('FACTURE', 355, 34, { width: 190, align: 'right' });

  doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#1E293B')
     .text(`Numéro : ${invoice.invoiceNumber || 'BROUILLON'}`, 355, 64, { width: 190, align: 'right' });

  doc.font('Helvetica').fontSize(9.5).fillColor('#64748B')
     .text(`Date : ${new Date(invoice.invoiceDate).toLocaleDateString('fr-FR')}`, 355, 80, { width: 190, align: 'right' });

  const rightY = 98;
  const headerBottom = Math.max(leftY, rightY) + 16;

  // Divider line
  doc.moveTo(PAGE_LEFT, headerBottom).lineTo(PAGE_RIGHT, headerBottom)
     .strokeColor('#E2E8F0').lineWidth(1).stroke();

  // --- CLIENT CARD ---
  const billToY = headerBottom + 16;
  const cardPadX = 16;
  const innerLeft = PAGE_LEFT + cardPadX;
  const colGap = 20;
  const col1Width = 235;
  const col2X = innerLeft + col1Width + colGap;
  const col2Width = PAGE_RIGHT - col2X - 14;

  const clientTitle = customer.companyName && customer.companyName !== customer.name
    ? `${customer.name} (${customer.companyName})`
    : customer.name || 'Client';

  const leftColLines = [
    customer.address,
    [customer.city, customer.postalCode, customer.country].filter(Boolean).join(', '),
    customer.taxId ? `Matricule Fiscal : ${customer.taxId}` : null
  ].filter(Boolean).join('\n');

  const rightColLines = [
    customer.phone ? `Tél : ${customer.phone}` : null,
    customer.email ? `Email : ${customer.email}` : null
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
     .text('CLIENT', innerLeft, cursorY, { characterSpacing: 0.8 });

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

  // --- PREPARE BOTTOM SECTION HEIGHTS ---
  // Group VAT breakdown by rate
  const vatMap = new Map();
  (invoice.items || []).forEach((item) => {
    const rate = applyVat ? (Number(item.vatRate) || 0) : 0;
    const prev = vatMap.get(rate) || { rate, base: 0, amount: 0 };
    prev.base += Number(item.lineHT) || 0;
    prev.amount += applyVat ? (Number(item.vatAmount) || 0) : 0;
    vatMap.set(rate, prev);
  });
  const vatRows = Array.from(vatMap.values()).sort((a, b) => a.rate - b.rate);
  if (vatRows.length === 0) {
    vatRows.push({ rate: applyVat ? 19 : 0, base: Number(invoice.totalHT) || 0, amount: Number(invoice.vatTotal) || 0 });
  }

  // Right summary rows (matching professional Tunisian invoice structure)
  const summaryRows = [
    { label: 'Montant H.T', value: `${(Number(invoice.subtotalHT) || 0).toFixed(decimals)} ${currency}` },
    { label: 'Remise', value: `${(Number(invoice.discount) || 0).toFixed(decimals)} ${currency}` },
    { label: 'Net H.T', value: `${(Number(invoice.totalHT) || 0).toFixed(decimals)} ${currency}` },
  ];
  if (applyVat) {
    summaryRows.push({ label: 'TVA', value: `${(Number(invoice.vatTotal) || 0).toFixed(decimals)} ${currency}` });
  }
  summaryRows.push({
    label: 'Total TTC',
    value: `${(Number(invoice.totalTTC) || 0).toFixed(decimals)} ${currency}`,
    isTotal: true
  });

  const amountWordsText = amountToFrenchWords(invoice.totalTTC, currency);
  doc.font('Helvetica').fontSize(9);
  const wordsTextHeight = doc.heightOfString(amountWordsText, { width: PAGE_WIDTH });

  const rightSummaryHeight = summaryRows.length * 19;
  const leftVatHeight = 20 + vatRows.length * 18;
  const middleBlockHeight = Math.max(rightSummaryHeight, leftVatHeight);
  const wordsBlockHeight = 14 + wordsTextHeight;
  const signatureBoxHeight = 36;
  const bottomBlockTotalHeight = middleBlockHeight + 14 + wordsBlockHeight + 14 + signatureBoxHeight;

  const PAGE_BOTTOM_Y = 776;
  const bottomStartTargetY = PAGE_BOTTOM_Y - bottomBlockTotalHeight;
  const idealTableBottom = bottomStartTargetY - 16;

  // Column layouts (generous Qty & Total HT widths so numbers like 3124.91 never wrap)
  const cols = applyVat
    ? {
        ref: { x: 58, w: 44 },
        desc: { x: 106, w: 140 },
        unit: { x: 250, w: 38 },
        qty: { x: 292, w: 54 },
        price: { x: 352, w: 58 },
        vat: { x: 414, w: 36 },
        total: { x: 456, w: 81 },
        dividers: [103, 248, 290, 349, 412, 453]
      }
    : {
        ref: { x: 58, w: 48 },
        desc: { x: 112, w: 168 },
        unit: { x: 284, w: 40 },
        qty: { x: 328, w: 56 },
        price: { x: 390, w: 62 },
        total: { x: 458, w: 79 },
        dividers: [109, 282, 326, 387, 455]
      };

  const drawTableHeader = (headerY) => {
    doc.rect(PAGE_LEFT, headerY, PAGE_WIDTH, 26).fill('#1A2B4C');
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#FFFFFF');

    doc.text('Réf', cols.ref.x, headerY + 8, { width: cols.ref.w })
       .text('Désignation', cols.desc.x, headerY + 8, { width: cols.desc.w })
       .text('Unité', cols.unit.x, headerY + 8, { width: cols.unit.w, align: 'center' })
       .text('Qté', cols.qty.x, headerY + 8, { width: cols.qty.w, align: 'right' })
       .text('Prix Unit.', cols.price.x, headerY + 8, { width: cols.price.w, align: 'right' });

    if (applyVat) {
      doc.text('TVA %', cols.vat.x, headerY + 8, { width: cols.vat.w, align: 'right' });
    }
    doc.text('Total HT', cols.total.x, headerY + 8, { width: cols.total.w, align: 'right' });
  };

  const drawTableFrame = (bodyStartY, bodyEndY) => {
    if (bodyEndY <= bodyStartY) return;
    cols.dividers.forEach((dx) => {
      doc.moveTo(dx, bodyStartY).lineTo(dx, bodyEndY)
         .strokeColor('#E2E8F0').lineWidth(0.5).stroke();
    });
    doc.rect(PAGE_LEFT, bodyStartY, PAGE_WIDTH, bodyEndY - bodyStartY)
       .strokeColor('#CBD5E1').lineWidth(0.75).stroke();
  };

  // --- TABLE HEADER ---
  let y = billToY + cardHeight + 20;
  drawTableHeader(y);
  y += 26;
  let tableBodyStartY = y;

  // --- TABLE ROWS ---
  invoice.items.forEach((item, index) => {
    const refStr = item.reference || '—';
    const rawUnit = item.unit || item.productId?.unit || 'unité';
    const unitStr = rawUnit === 'unit' ? 'unité' : rawUnit;
    const descStr = item.productName || '';
    const qtyStr = item.quantity.toString();

    doc.font('Helvetica').fontSize(9);
    const descHeight = doc.heightOfString(descStr, { width: cols.desc.w });
    const qtyHeight = doc.heightOfString(qtyStr, { width: cols.qty.w });
    const refHeight = doc.heightOfString(refStr, { width: cols.ref.w });
    const rowHeight = Math.max(24, descHeight + 12, qtyHeight + 12, refHeight + 12);

    if (y + rowHeight > 745) {
      drawTableFrame(tableBodyStartY, y);
      doc.addPage();
      y = 50;
      drawTableHeader(y);
      y += 26;
      tableBodyStartY = y;
    }

    if (index % 2 === 1) {
      doc.rect(PAGE_LEFT, y, PAGE_WIDTH, rowHeight).fill('#F8FAFC');
    }

    const textY = y + 7;
    doc.font('Helvetica').fontSize(9).fillColor('#1E293B');

    doc.text(refStr, cols.ref.x, textY, { width: cols.ref.w })
       .text(descStr, cols.desc.x, textY, { width: cols.desc.w })
       .text(unitStr, cols.unit.x, textY, { width: cols.unit.w, align: 'center' })
       .text(qtyStr, cols.qty.x, textY, { width: cols.qty.w, align: 'right' })
       .text(item.unitPrice.toFixed(decimals), cols.price.x, textY, { width: cols.price.w, align: 'right' });

    if (applyVat) {
      doc.text(`${item.vatRate}%`, cols.vat.x, textY, { width: cols.vat.w, align: 'right' });
    }

    doc.font('Helvetica-Bold')
       .text(`${item.lineHT.toFixed(decimals)} ${currency}`, cols.total.x, textY, { width: cols.total.w, align: 'right' });

    y += rowHeight;
    doc.moveTo(PAGE_LEFT, y).lineTo(PAGE_RIGHT, y)
       .strokeColor('#E2E8F0').lineWidth(0.5).stroke();
  });

  // Extend framed table body down so the full bottom section sits anchored at the bottom of the page
  let bottomY;
  if (y <= idealTableBottom) {
    drawTableFrame(tableBodyStartY, idealTableBottom);
    bottomY = bottomStartTargetY;
  } else {
    drawTableFrame(tableBodyStartY, y);
    if (y + 16 + bottomBlockTotalHeight > PAGE_BOTTOM_Y) {
      doc.addPage();
      bottomY = PAGE_BOTTOM_Y - bottomBlockTotalHeight;
    } else {
      bottomY = y + 16;
    }
  }

  // --- BOTTOM LEFT: TVA BREAKDOWN TABLE ---
  const vatTableX = PAGE_LEFT;
  const vatTableW = 240;
  doc.moveTo(vatTableX, bottomY).lineTo(vatTableX + vatTableW, bottomY)
     .strokeColor('#1A2B4C').lineWidth(1).stroke();

  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1E293B')
     .text('TVA', vatTableX + 2, bottomY + 5, { width: 65 })
     .text('Base', vatTableX + 70, bottomY + 5, { width: 82, align: 'right' })
     .text('Montant', vatTableX + 156, bottomY + 5, { width: 82, align: 'right' });

  doc.moveTo(vatTableX, bottomY + 19).lineTo(vatTableX + vatTableW, bottomY + 19)
     .strokeColor('#CBD5E1').lineWidth(0.75).stroke();

  let vatY = bottomY + 24;
  vatRows.forEach((vr) => {
    doc.font('Helvetica').fontSize(8.5).fillColor('#334155')
       .text(`TVA ${vr.rate}%`, vatTableX + 2, vatY, { width: 65 })
       .text(`${vr.base.toFixed(decimals)} ${currency}`, vatTableX + 70, vatY, { width: 82, align: 'right' })
       .text(`${vr.amount.toFixed(decimals)} ${currency}`, vatTableX + 156, vatY, { width: 82, align: 'right' });
    vatY += 18;
  });

  // --- BOTTOM RIGHT: LINED TOTALS TABLE ---
  const sumX = 325;
  const sumW = PAGE_RIGHT - sumX; // 220pt
  let sumY = bottomY;

  doc.moveTo(sumX, sumY).lineTo(PAGE_RIGHT, sumY)
     .strokeColor('#1A2B4C').lineWidth(1).stroke();

  summaryRows.forEach((row) => {
    if (row.isTotal) {
      doc.rect(sumX, sumY, sumW, 19).fill('#F1F5F9');
    }
    doc.font('Helvetica-Bold').fontSize(row.isTotal ? 9.5 : 8.5).fillColor(row.isTotal ? '#1A2B4C' : '#1E293B')
       .text(row.label, sumX + 4, sumY + 5, { width: 95 })
       .text(row.value, sumX + 102, sumY + 5, { width: sumW - 106, align: 'right' });

    sumY += 19;
    doc.moveTo(sumX, sumY).lineTo(PAGE_RIGHT, sumY)
       .strokeColor(row.isTotal ? '#1A2B4C' : '#CBD5E1')
       .lineWidth(row.isTotal ? 1 : 0.6)
       .stroke();
  });

  // --- AMOUNT IN FRENCH WORDS ---
  const wordsY = bottomY + middleBlockHeight + 14;
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#1E293B')
     .text('Arrêtée la présente facture à la somme de :', PAGE_LEFT, wordsY, { width: PAGE_WIDTH });

  doc.font('Helvetica').fontSize(9).fillColor('#334155')
     .text(amountWordsText, PAGE_LEFT, wordsY + 13, { width: PAGE_WIDTH });

  // --- SIGNATURE / RECEIPT BOXES ---
  const sigY = wordsY + wordsBlockHeight + 14;
  const halfW = PAGE_WIDTH / 2;
  doc.rect(PAGE_LEFT, sigY, PAGE_WIDTH, signatureBoxHeight)
     .strokeColor('#CBD5E1').lineWidth(0.75).stroke();
  doc.moveTo(PAGE_LEFT + halfW, sigY).lineTo(PAGE_LEFT + halfW, sigY + signatureBoxHeight)
     .strokeColor('#CBD5E1').lineWidth(0.75).stroke();

  doc.font('Helvetica').fontSize(8.5).fillColor('#475569')
     .text('Reçu par', PAGE_LEFT + 10, sigY + 6, { width: halfW - 20 })
     .text('Direction', PAGE_LEFT + halfW + 10, sigY + 6, { width: halfW - 20 });
};

module.exports = renderProfessionalPDF;
