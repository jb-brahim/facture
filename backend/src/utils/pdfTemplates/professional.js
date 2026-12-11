const renderProfessionalPDF = (doc, data) => {
  const { company, customer, invoice } = data;
  const currency = invoice.currency || 'TND';

  const PAGE_LEFT = 50;
  const PAGE_WIDTH = 495; // Right edge = 545 (symmetric 50pt margins on A4)
  const PAGE_RIGHT = PAGE_LEFT + PAGE_WIDTH;
  const PAGE_BOTTOM_LIMIT = 772;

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

  // Compute summary height first so the table can extend cleanly down to the bottom totals block
  let summaryLines = 1; // Total HT
  if (invoice.discount > 0) summaryLines += 1;
  if (applyVat) summaryLines += 1;
  const summaryHeight = summaryLines * 20 + 30;
  const idealTableBottom = PAGE_BOTTOM_LIMIT - summaryHeight - 16;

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
  let y = billToY + cardHeight + 22;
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
    const rowHeight = Math.max(25, descHeight + 12, qtyHeight + 12, refHeight + 12);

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
       .text(item.unitPrice.toFixed(3), cols.price.x, textY, { width: cols.price.w, align: 'right' });

    if (applyVat) {
      doc.text(`${item.vatRate}%`, cols.vat.x, textY, { width: cols.vat.w, align: 'right' });
    }

    doc.font('Helvetica-Bold')
       .text(`${item.lineHT.toFixed(3)} ${currency}`, cols.total.x, textY, { width: cols.total.w, align: 'right' });

    y += rowHeight;
    doc.moveTo(PAGE_LEFT, y).lineTo(PAGE_RIGHT, y)
       .strokeColor('#E2E8F0').lineWidth(0.5).stroke();
  });

  // Extend framed table body down so Totals sit anchored at the bottom of the page
  let tableBottom;
  let summaryY;
  if (y <= idealTableBottom) {
    tableBottom = idealTableBottom;
    drawTableFrame(tableBodyStartY, tableBottom);
    summaryY = tableBottom + 16;
  } else {
    drawTableFrame(tableBodyStartY, y);
    if (y + 16 + summaryHeight > PAGE_BOTTOM_LIMIT) {
      doc.addPage();
      summaryY = PAGE_BOTTOM_LIMIT - summaryHeight;
    } else {
      summaryY = y + 16;
    }
  }

  // --- SUMMARY / TOTALS (Bottom Right) ---
  const summaryX = 335;
  const summaryWidth = PAGE_RIGHT - summaryX; // 210pt, aligned cleanly with table right edge

  doc.font('Helvetica').fontSize(9.5).fillColor('#475569')
     .text('Total HT :', summaryX, summaryY, { width: 95, align: 'right' })
     .font('Helvetica-Bold').fillColor('#1E293B')
     .text(`${invoice.subtotalHT.toFixed(3)} ${currency}`, summaryX + 100, summaryY, { width: 102, align: 'right' });
  summaryY += 20;

  if (invoice.discount > 0) {
    doc.font('Helvetica').fontSize(9.5).fillColor('#475569')
       .text('Remise :', summaryX, summaryY, { width: 95, align: 'right' })
       .font('Helvetica-Bold').fillColor('#DC2626')
       .text(`-${invoice.discount.toFixed(3)} ${currency}`, summaryX + 100, summaryY, { width: 102, align: 'right' });
    summaryY += 20;
  }

  if (applyVat) {
    doc.font('Helvetica').fontSize(9.5).fillColor('#475569')
       .text('Total TVA :', summaryX, summaryY, { width: 95, align: 'right' })
       .font('Helvetica-Bold').fillColor('#1E293B')
       .text(`${invoice.vatTotal.toFixed(3)} ${currency}`, summaryX + 100, summaryY, { width: 102, align: 'right' });
    summaryY += 20;
  }

  // Highlighted Total TTC Box
  doc.rect(summaryX, summaryY, summaryWidth, 30).fill('#1A2B4C');
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#FFFFFF')
     .text('TOTAL TTC :', summaryX + 12, summaryY + 9, { width: 85 })
     .text(`${invoice.totalTTC.toFixed(3)} ${currency}`, summaryX + 95, summaryY + 9, { width: 107, align: 'right' });
};

module.exports = renderProfessionalPDF;
