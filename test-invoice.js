const { handler } = require('./index');
const event = require('./event.json');

// Test the invoice generation
async function test() {
    try {
        console.log('Testing invoice generation with event.json...\n');
        
        // Mock environment variables if needed
        if (!process.env.BUCKET) process.env.BUCKET = 'test-bucket';
        if (!process.env.BASE_PATH) process.env.BASE_PATH = 'invoices';
        
        const result = await handler(event);
        
        console.log('\n✓ Invoice generation successful!');
        console.log('\nResponse:');
        console.log(JSON.stringify(result, null, 2));
        
    } catch (error) {
        console.error('\n✗ Invoice generation failed!');
        console.error('\nError:', error.message);
        console.error('\nStack:', error.stack);
        process.exit(1);
    }
}

test();
