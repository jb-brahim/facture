const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const app = require('../src/app');
const User = require('../src/models/User');
const Company = require('../src/models/Company');
const Product = require('../src/models/Product');
const Customer = require('../src/models/Customer');
const Invoice = require('../src/models/Invoice');
const StockMovement = require('../src/models/StockMovement');
const { amountToFrenchWords } = require('../src/utils/numberToFrenchWords');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  const mongoUri = mongoServer.getUri();
  await mongoose.connect(mongoUri);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

beforeEach(async () => {
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
});

describe('Invoicing & Billing Management System Integration Tests', () => {
  let userA, tokenA, companyAId;
  let userB, tokenB, companyBId;

  const setupCompanyA = async () => {
    const resA = await request(app).post('/api/auth/register').send({
      companyName: 'Company Alpha',
      name: 'Alpha Owner',
      email: 'owner@alpha.com',
      password: 'password123',
      phone: '+21698000001'
    });
    tokenA = resA.body.data.token;
    companyAId = resA.body.data.user.companyId;
    userA = resA.body.data.user;
  };

  const setupCompaniesAndUsers = async () => {
    await setupCompanyA();

    // Register Company B
    const resB = await request(app).post('/api/auth/register').send({
      companyName: 'Company Beta',
      name: 'Beta Owner',
      email: 'owner@beta.com',
      password: 'password123',
      phone: '+21698000002'
    });
    tokenB = resB.body.data.token;
    companyBId = resB.body.data.user.companyId;
    userB = resB.body.data.user;
  };

  describe('1. Authentication & Multi-Tenant Setup', () => {
    it('should register users and create distinct company profiles', async () => {
      await setupCompaniesAndUsers();
      expect(tokenA).toBeDefined();
      expect(tokenB).toBeDefined();
      expect(companyAId).not.toEqual(companyBId);
    });

    it('should login user and return JWT', async () => {
      await setupCompaniesAndUsers();
      const res = await request(app).post('/api/auth/login').send({
        email: 'owner@alpha.com',
        password: 'password123'
      });
      expect(res.statusCode).toBe(200);
      expect(res.body.data.token).toBeDefined();
    });
  });

  describe('2. Multi-Tenant Data Isolation Security', () => {
    it('Company A should NOT be able to access or modify Company B data', async () => {
      await setupCompaniesAndUsers();

      // Create Product in Company B
      const prodResB = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          name: 'Beta Secret Product',
          sellingPrice: 100,
          stockQuantity: 50
        });
      const prodBId = prodResB.body.data._id;

      // Company A tries to get Company B's product by ID
      const getResA = await request(app)
        .get(`/api/products/${prodBId}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(getResA.statusCode).toBe(404);

      // Company A tries to search and get 0 results for Company B's product
      const searchResA = await request(app)
        .get('/api/products')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(searchResA.body.data.length).toBe(0);
    });
  });

  describe('3. Products, Customers & Inventory Workflow', () => {
    it('should create product, customer, search, and manage stock', async () => {
      await setupCompaniesAndUsers();

      // Create Customer
      const custRes = await request(app)
        .post('/api/customers')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Tunisia Tech SARL',
          email: 'contact@tuntech.tn',
          taxId: '1234567/A/M/000',
          phone: '+21671000000'
        });
      expect(custRes.statusCode).toBe(201);
      const customerId = custRes.body.data._id;

      // Create Product
      const prodRes = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Thermal Receipt Printer',
          reference: 'PRN-001',
          barcode: '6191234567890',
          sellingPrice: 150.0,
          purchasePrice: 100.0,
          vatRate: 19,
          stockQuantity: 20
        });
      expect(prodRes.statusCode).toBe(201);
      const productId = prodRes.body.data._id;

      // Test Search
      const searchRes = await request(app)
        .get('/api/products/search?q=PRN-001')
        .set('Authorization', `Bearer ${tokenA}`);
      expect(searchRes.body.data.length).toBe(1);
      expect(searchRes.body.data[0].name).toBe('Thermal Receipt Printer');
    });
  });

  describe('4. Complete Invoice Calculation, Finalization, Stock & Payment Workflow', () => {
    it('should calculate totals, finalize invoice, reduce stock, record payment, and generate PDF', async () => {
      await setupCompaniesAndUsers();

      // 1. Create Customer
      const custRes = await request(app)
        .post('/api/customers')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'SOCIETE ABC',
          companyName: 'ABC Distribution',
          email: 'abc@distribution.tn',
          taxId: '9876543/B/A/000'
        });
      const customerId = custRes.body.data._id;

      // 2. Create Products
      const p1 = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Product 1 (3.500 DT)',
          reference: 'P1',
          sellingPrice: 3.5,
          vatRate: 19,
          stockQuantity: 50
        });
      const prod1Id = p1.body.data._id;

      const p2 = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Product 2 (4.000 DT)',
          reference: 'P2',
          sellingPrice: 4.0,
          vatRate: 19,
          stockQuantity: 30
        });
      const prod2Id = p2.body.data._id;

      // 3. Create Draft Invoice
      // Item 1: 10 units x 3.5 = 35.000 HT, VAT (19%) = 6.650, TTC = 41.650
      // Item 2: 3 units x 4.0 = 12.000 HT, VAT (19%) = 2.280, TTC = 14.280
      // Subtotal HT = 47.000 HT, VAT Total = 8.930, Total TTC = 55.930 DT
      const invRes = await request(app)
        .post('/api/invoices')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId,
          items: [
            { productId: prod1Id, quantity: 10, unitPrice: 3.5 },
            { productId: prod2Id, quantity: 3, unitPrice: 4.0 }
          ],
          discount: 0,
          paymentTerms: '30 days'
        });

      expect(invRes.statusCode).toBe(201);
      const invoice = invRes.body.data;
      expect(invoice.status).toBe('draft');
      expect(invoice.subtotalHT).toBe(47);
      expect(invoice.vatTotal).toBe(8.93);
      expect(invoice.totalTTC).toBe(55.93);
      expect(invoice.amountDue).toBe(55.93);

      const invoiceId = invoice._id;

      // 4. Finalize Invoice
      const finRes = await request(app)
        .post(`/api/invoices/${invoiceId}/finalize`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(finRes.statusCode).toBe(200);
      expect(finRes.body.data.status).toBe('finalized');
      expect(finRes.body.data.invoiceNumber).toMatch(/^INV-\d{4}-\d{6}$/);

      // 5. Verify Stock Reduction & Movement Log
      const checkP1 = await Product.findById(prod1Id);
      expect(checkP1.stockQuantity).toBe(40); // 50 - 10

      const checkP2 = await Product.findById(prod2Id);
      expect(checkP2.stockQuantity).toBe(27); // 30 - 3

      const movements = await StockMovement.find({ companyId: companyAId });
      expect(movements.length).toBe(2);

      // 6. Record Partial Payment (20.000 DT)
      const pay1Res = await request(app)
        .post(`/api/invoices/${invoiceId}/payments`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          amount: 20.0,
          paymentMethod: 'cash',
          reference: 'REC-001'
        });

      expect(pay1Res.statusCode).toBe(201);
      expect(pay1Res.body.data.invoice.paymentStatus).toBe('partially_paid');
      expect(pay1Res.body.data.invoice.amountPaid).toBe(20.0);
      expect(pay1Res.body.data.invoice.amountDue).toBe(35.93);

      // 7. Record Final Payment (35.930 DT)
      const pay2Res = await request(app)
        .post(`/api/invoices/${invoiceId}/payments`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          amount: 35.93,
          paymentMethod: 'bank_transfer',
          reference: 'TRF-998877'
        });

      expect(pay2Res.statusCode).toBe(201);
      expect(pay2Res.body.data.invoice.paymentStatus).toBe('paid');
      expect(pay2Res.body.data.invoice.amountDue).toBe(0);

      // 8. Generate & Verify PDF Endpoint
      const pdfRes = await request(app)
        .get(`/api/invoices/${invoiceId}/pdf`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(pdfRes.statusCode).toBe(200);
      expect(pdfRes.headers['content-type']).toBe('application/pdf');

      // 9. Dashboard Summary Verification
      const dashRes = await request(app)
        .get('/api/dashboard/summary')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(dashRes.statusCode).toBe(200);
      expect(dashRes.body.data.todaySales).toBe(55.93);
      expect(dashRes.body.data.paidInvoices).toBe(1);
    });
  });

  describe('4. Company Profile Update Validation', () => {
    it('should allow updating company profile with empty optional email and reject invalid email', async () => {
      await setupCompanyA();

      const emptyEmailRes = await request(app)
        .put('/api/company')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Company Alpha Updated',
          email: '',
          defaultVatRate: 0,
          invoicePrefix: 'FACT'
        });

      expect(emptyEmailRes.statusCode).toBe(200);
      expect(emptyEmailRes.body.data.name).toBe('Company Alpha Updated');
      expect(emptyEmailRes.body.data.defaultVatRate).toBe(0);
      expect(emptyEmailRes.body.data.invoicePrefix).toBe('FACT');

      const invalidEmailRes = await request(app)
        .put('/api/company')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Company Alpha Updated',
          email: 'not-an-email'
        });

      expect(invalidEmailRes.statusCode).toBe(400);
      expect(invalidEmailRes.body.message).toBe('Validation Failed');
    });
  });

  describe('5. Product Unit Snapshot & PDF Generation Without Initial Stock', () => {
    it('should snapshot product unit onto invoice items and finalize without initial stock', async () => {
      await setupCompanyA();

      const custRes = await request(app)
        .post('/api/customers')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ name: 'Unit Test Client' });
      const customerId = custRes.body.data._id;

      const prodRes = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Olive Oil',
          reference: 'OIL-01',
          unit: 'L',
          sellingPrice: 25,
          vatRate: 19,
          trackStock: false
        });
      expect(prodRes.statusCode).toBe(201);
      expect(prodRes.body.data.unit).toBe('L');

      const invRes = await request(app)
        .post('/api/invoices')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId,
          invoiceDate: '2026-12-11',
          items: [{ productId: prodRes.body.data._id, quantity: 2 }]
        });
      expect(invRes.statusCode).toBe(201);
      expect(invRes.body.data.items[0].unit).toBe('L');

      const finRes = await request(app)
        .post(`/api/invoices/${invRes.body.data._id}/finalize`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(finRes.statusCode).toBe(200);
      expect(finRes.body.data.status).toBe('finalized');

      const pdfRes = await request(app)
        .get(`/api/invoices/${invRes.body.data._id}/pdf`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(pdfRes.statusCode).toBe(200);
      expect(pdfRes.headers['content-type']).toBe('application/pdf');
    });
  });

  describe('6. Update & Delete Finalized Invoice', () => {
    it('should update a finalized invoice (recalculating totals and applyVat) and delete it', async () => {
      await setupCompanyA();

      const custRes = await request(app)
        .post('/api/customers')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ name: 'Editable Client' });
      const customerId = custRes.body.data._id;

      const prodRes = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Consulting Hour',
          unit: 'hour',
          sellingPrice: 100,
          vatRate: 19,
          trackStock: false
        });
      const productId = prodRes.body.data._id;

      const invRes = await request(app)
        .post('/api/invoices')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId,
          invoiceDate: '2026-12-11',
          applyVat: true,
          items: [{ productId, quantity: 2 }]
        });
      const invoiceId = invRes.body.data._id;

      const finRes = await request(app)
        .post(`/api/invoices/${invoiceId}/finalize`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(finRes.statusCode).toBe(200);
      const assignedNumber = finRes.body.data.invoiceNumber;

      // Update finalized invoice: quantity 2 -> 3, invoiceDate -> 2026-12-15, and applyVat true -> false
      const updRes = await request(app)
        .put(`/api/invoices/${invoiceId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId,
          invoiceDate: '2026-12-15',
          applyVat: false,
          items: [{ productId, quantity: 3 }]
        });

      expect(updRes.statusCode).toBe(200);
      expect(updRes.body.data.status).toBe('finalized');
      expect(updRes.body.data.invoiceNumber).toBe(assignedNumber);
      expect(updRes.body.data.applyVat).toBe(false);
      expect(updRes.body.data.vatTotal).toBe(0);
      expect(updRes.body.data.totalTTC).toBe(300);
      expect(new Date(updRes.body.data.invoiceDate).toISOString().startsWith('2026-12-15')).toBe(true);

      // Delete finalized invoice
      const delRes = await request(app)
        .delete(`/api/invoices/${invoiceId}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(delRes.statusCode).toBe(200);

      const getAfterDel = await request(app)
        .get(`/api/invoices/${invoiceId}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(getAfterDel.statusCode).toBe(404);
    });
  });

  describe('7. French Amount-in-Words Helper', () => {
    it('should convert TND amounts to French words accurately', () => {
      expect(amountToFrenchWords(4982.968, 'TND')).toBe(
        'quatre mille neuf cent quatre-vingt-deux Dinars et neuf cent soixante-huit millimes'
      );
      expect(amountToFrenchWords(34043.48, 'TND')).toBe(
        'trente-quatre mille quarante-trois Dinars et quatre cent quatre-vingts millimes'
      );
      expect(amountToFrenchWords(1, 'TND')).toBe('un Dinar');
      expect(amountToFrenchWords(80, 'TND')).toBe('quatre-vingts Dinars');
      expect(amountToFrenchWords(71.5, 'TND')).toBe('soixante et onze Dinars et cinq cents millimes');
    });
  });

  describe('8. Reset Invoice Sequence Counter', () => {
    it('should reset nextInvoiceNumber to 1 via company settings', async () => {
      await setupCompanyA();

      const custRes = await request(app)
        .post('/api/customers')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ name: 'Counter Client' });
      const prodRes = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ name: 'Counter Item', sellingPrice: 10, trackStock: false });

      const inv1 = await request(app)
        .post('/api/invoices')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ customerId: custRes.body.data._id, items: [{ productId: prodRes.body.data._id, quantity: 1 }] });
      const fin1 = await request(app)
        .post(`/api/invoices/${inv1.body.data._id}/finalize`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(fin1.body.data.invoiceNumber).toMatch(/-000001$/);

      // Reset nextInvoiceNumber back to 1
      const resetRes = await request(app)
        .put('/api/company')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ nextInvoiceNumber: 1 });
      expect(resetRes.statusCode).toBe(200);
      expect(resetRes.body.data.nextInvoiceNumber).toBe(1);

      const inv2 = await request(app)
        .post('/api/invoices')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ customerId: custRes.body.data._id, items: [{ productId: prodRes.body.data._id, quantity: 1 }] });
      const fin2 = await request(app)
        .post(`/api/invoices/${inv2.body.data._id}/finalize`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(fin2.body.data.invoiceNumber).toMatch(/-000001$/);
    });
  });

  describe('9. Automatic Invoice Sync on Product & Customer Update', () => {
    it('should automatically update existing invoices when product or customer changes and support manual sync', async () => {
      await setupCompanyA();

      const custRes = await request(app)
        .post('/api/customers')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ name: 'Old Client Name' });
      const customerId = custRes.body.data._id;

      const prodRes = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Old Paint Name',
          reference: 'P-OLD',
          unit: 'unit',
          sellingPrice: 10,
          vatRate: 19,
          trackStock: false
        });
      const productId = prodRes.body.data._id;

      const invRes = await request(app)
        .post('/api/invoices')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId,
          applyVat: false,
          items: [{ productId, quantity: 3 }]
        });
      const invoiceId = invRes.body.data._id;
      expect(invRes.body.data.totalTTC).toBe(30);

      // Update product and customer afterwards (should auto-sync invoice)
      await request(app)
        .put(`/api/products/${productId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ name: 'Updated Paint', reference: 'P-NEW', unit: 'm2', sellingPrice: 20 });
      await request(app)
        .put(`/api/customers/${customerId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ name: 'Updated Client Name' });

      // Automatic sync verified via GET without manual /sync call
      const autoGetRes = await request(app)
        .get(`/api/invoices/${invoiceId}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(autoGetRes.statusCode).toBe(200);
      expect(autoGetRes.body.data.customerId.name).toBe('Updated Client Name');
      expect(autoGetRes.body.data.items[0].productName).toBe('Updated Paint');
      expect(autoGetRes.body.data.items[0].reference).toBe('P-NEW');
      expect(autoGetRes.body.data.items[0].unit).toBe('m2');
      expect(autoGetRes.body.data.items[0].unitPrice).toBe(20);
      expect(autoGetRes.body.data.totalTTC).toBe(60);

      // Manual sync endpoint still works
      const syncRes = await request(app)
        .post(`/api/invoices/${invoiceId}/sync`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(syncRes.statusCode).toBe(200);
      expect(syncRes.body.data.totalTTC).toBe(60);
    });
  });

  describe('10. Auto-Renumber Finalized Invoices on Delete', () => {
    it('should renumber invoice 2 to 1 when invoice 1 is deleted and continue from 2', async () => {
      await setupCompanyA();

      const custRes = await request(app)
        .post('/api/customers')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ name: 'Sequence Client' });
      const prodRes = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ name: 'Sequence Item', sellingPrice: 50, trackStock: false });

      const createAndFinalize = async () => {
        const inv = await request(app)
          .post('/api/invoices')
          .set('Authorization', `Bearer ${tokenA}`)
          .send({
            customerId: custRes.body.data._id,
            items: [{ productId: prodRes.body.data._id, quantity: 1 }]
          });
        const fin = await request(app)
          .post(`/api/invoices/${inv.body.data._id}/finalize`)
          .set('Authorization', `Bearer ${tokenA}`);
        return fin.body.data;
      };

      const inv1 = await createAndFinalize();
      const inv2 = await createAndFinalize();
      expect(inv1.invoiceNumber).toMatch(/-000001$/);
      expect(inv2.invoiceNumber).toMatch(/-000002$/);

      // Delete invoice 1 -> invoice 2 should become 000001
      const delRes = await request(app)
        .delete(`/api/invoices/${inv1._id}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(delRes.statusCode).toBe(200);

      const checkInv2 = await request(app)
        .get(`/api/invoices/${inv2._id}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(checkInv2.body.data.invoiceNumber).toMatch(/-000001$/);

      // Next finalized invoice should get 000002
      const inv3 = await createAndFinalize();
      expect(inv3.invoiceNumber).toMatch(/-000002$/);
    });
  });
});
