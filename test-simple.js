const createInvoice = require('./createInvoice');
const normaliseAddress = require('./normaliseAddress');
const event = require('./event.json');
const fs = require('fs');

// Test the invoice generation without S3
async function test() {
    try {
        console.log('Testing invoice generation with event.json...\n');
        
        const body = event.body;
        body.isInvoice = body.isInvoice || false;
        body.discount = body.discount || 0;
        body.status = !body.isInvoice ? 'PAID' : body.status;
        body.reference = body.reference || '';
        body.accentColour = body.accentColour || '#19a6eb';
        body.customerInfo = normaliseAddress(body.customerInfo);
        body.companyInfo = normaliseAddress(body.companyInfo);
        
        console.log('Processed body:');
        console.log(JSON.stringify(body, null, 2));
        console.log('\nGenerating PDF...\n');
        
        const base64PDF = await createInvoice(body);
        
        console.log('✓ Invoice PDF generated successfully!');
        console.log(`✓ PDF size: ${Math.round(base64PDF.length / 1024)} KB (base64 encoded)`);
        
        // Optionally save to file
        const pdfBuffer = Buffer.from(base64PDF, 'base64');
        fs.writeFileSync('test-invoice.pdf', pdfBuffer);
        console.log('✓ PDF saved as test-invoice.pdf');
        
    } catch (error) {
        console.error('\n✗ Invoice generation failed!');
        console.error('\nError:', error.message);
        console.error('\nStack:', error.stack);
        process.exit(1);
    }
}

test();
