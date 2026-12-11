const renderSimplePDF = (doc, data) => {
  const { company, customer, invoice } = data;
  const currency = invoice.currency || 'TND';

  doc.fillColor('#000000').fontSize(16).text(company.name, 50, 40);
  doc.fontSize(9).text(company.address || '', 50, 60);

  doc.fontSize(14).text(`FACTURE : ${invoice.invoiceNumber || 'BROUILLON'}`, 350, 40, { align: 'right' });
  doc.fontSize(9).text(`Date : ${new Date(invoice.invoiceDate).toLocaleDateString('fr-FR')}`, 350, 60, { align: 'right' });

  doc.moveTo(50, 85).lineTo(550, 85).stroke();

  doc.fontSize(10).text(`Client : ${customer.name}`, 50, 100);

  let y = 140;
  doc.fontSize(9)
     .text('Désignation', 50, y, { width: 180 })
     .text('Unité', 235, y, { width: 55, align: 'center' })
     .text('Qté', 295, y, { width: 40, align: 'right' })
     .text('Prix Unit.', 340, y, { width: 65, align: 'right' })
     .text('Total HT', 410, y, { width: 110, align: 'right' });

  y += 15;
  doc.moveTo(50, y).lineTo(550, y).stroke();
  y += 10;

  invoice.items.forEach(item => {
    const rawUnit = item.unit || item.productId?.unit || 'unité';
    const unitStr = rawUnit === 'unit' ? 'unité' : rawUnit;
    doc.text(item.productName, 50, y, { width: 180 })
       .text(unitStr, 235, y, { width: 55, align: 'center' })
       .text(item.quantity.toString(), 295, y, { width: 40, align: 'right' })
       .text(item.unitPrice.toFixed(3), 340, y, { width: 65, align: 'right' })
       .text(`${item.lineHT.toFixed(3)} ${currency}`, 410, y, { width: 110, align: 'right' });
    y += 18;
  });

  y += 15;
  doc.moveTo(50, y).lineTo(550, y).stroke();
  y += 15;

  doc.text(`Total TTC : ${invoice.totalTTC.toFixed(3)} ${currency}`, 350, y, { align: 'right' });
};

module.exports = renderSimplePDF;
