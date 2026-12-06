const assert = require('node:assert/strict');
const test = require('node:test');
const PDFDocument = require('pdfkit');
const createInvoice = require('./createInvoice');

async function renderInvoice(t, overrides = {}) {
    const text = t.mock.method(PDFDocument.prototype, 'text');
    const pdf = await createInvoice({
        isInvoice: true,
        invoice_nr: 'VAT-TEST',
        companyInfo: { companyName: 'Example business' },
        customerInfo: { name: 'Example customer' },
        accentColour: '#111111',
        products: [
            { name: 'Reduced-rate item', description: '', quantity: 1, cost: 10500 },
            { name: 'Standard-rate item', description: '', quantity: 1, cost: 12000 },
        ],
        subtotal: 22500,
        discount: 0,
        taxRate: 0.2,
        ...overrides,
    });
    assert.equal(Buffer.from(pdf, 'base64').subarray(0, 5).toString(), '%PDF-');
    return text.mock.calls.map(call => call.arguments[0]);
}

test('renders the supplied VAT amounts by rate and keeps the amount payable', async (t) => {
    const text = await renderInvoice(t, {
        discount: 1000,
        vatBreakdown: [{ rate: 5, amount: 500 }, { rate: 20, amount: 2000 }],
    });

    assert.deepEqual(text.slice(text.indexOf('VAT (5%)'), text.indexOf('VAT (5%)') + 2), ['VAT (5%)', '£5.00']);
    assert.deepEqual(text.slice(text.indexOf('VAT (20%)'), text.indexOf('VAT (20%)') + 2), ['VAT (20%)', '£20.00']);
    assert.equal(text[text.indexOf('Total Incl. VAT') + 1], '£215.00');
});

test('an empty breakdown suppresses the legacy VAT calculation', async (t) => {
    const text = await renderInvoice(t, { vatBreakdown: [] });

    assert.ok(!text.includes('VAT (20%)'));
    assert.equal(text[text.indexOf('Total') + 1], '£225.00');
});

test('legacy requests without a breakdown use the invoice rate', async (t) => {
    const text = await renderInvoice(t);

    assert.equal(text[text.indexOf('VAT (20%)') + 1], '£37.50');
    assert.ok(!text.includes('VAT'));
});

test('the VAT column displays only the line information supplied', async (t) => {
    const text = await renderInvoice(t, {
        products: [
            { name: 'Reduced rate', quantity: 1, cost: 10500, vat: { rate: 5, amount: 500 } },
            { name: 'Zero rate', quantity: 1, cost: 1000, vat: { rate: 0, amount: 0 } },
            { name: 'Rate only', quantity: 1, cost: 1000, vat: { rate: 20, amount: null } },
            { name: 'Amount only', quantity: 1, cost: 1000, vat: { rate: null, amount: 50 } },
            { name: 'Unclassified', quantity: 1, cost: 10000 },
        ],
        subtotal: 23500,
    });

    assert.ok(text.includes('VAT'));
    assert.equal(text[text.indexOf('Reduced rate') + 4], '£5.00 (5%)');
    assert.equal(text[text.indexOf('Zero rate') + 4], '£0.00 (0%)');
    assert.equal(text[text.indexOf('Rate only') + 4], '20%');
    assert.equal(text[text.indexOf('Amount only') + 4], '£0.50');
    assert.equal(text[text.indexOf('Unclassified') + 4], '');
});

test('renders the existing customer note before the VAT table', async (t) => {
    const customerNote = 'Please quote PO-123';
    const text = await renderInvoice(t, {
        customerNote,
        products: [{ name: 'Reduced rate', quantity: 1, cost: 10500, vat: { rate: 5, amount: 500 } }],
    });

    assert.ok(text.includes(customerNote));
    assert.ok(text.indexOf(customerNote) < text.indexOf('Item'));
    assert.ok(text.includes('£5.00 (5%)'));
});
