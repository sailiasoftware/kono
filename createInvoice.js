const PDFDocument = require("pdfkit");
const axios = require('axios')

let RECORD_TYPE_TEXT = 'Invoice';
let DUE_OR_PAID_TEXT = 'Due';

function parseDateString(dateString) {
    // Validate date format YYYY-MM-DD
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(dateString)) {
        return null;
    }

    const dateParts = dateString.split("-");
    const year = parseInt(dateParts[0]);
    const month = parseInt(dateParts[1]) - 1; // MM (indexing starts at 0)
    const day = parseInt(dateParts[2]);

    // Create date and validate it's valid (e.g., not 2025-13-45)
    const dateObj = new Date(year, month, day);
    if (dateObj.getFullYear() !== year || dateObj.getMonth() !== month || dateObj.getDate() !== day) {
        return null;
    }

    return dateObj;
}

async function createInvoice(docParams) {
    RECORD_TYPE_TEXT = docParams.isInvoice ? 'Invoice' : 'Receipt';
    DUE_OR_PAID_TEXT = docParams.isInvoice ? 'Due' : 'Paid';
    const currencySymbol = docParams.currencySymbol || "£";

    let doc = new PDFDocument({
        size: "A4",
        margin: 50
    });

    // Parse invoice/receipt date from parameter, or use current date
    let invoiceDateObject = new Date();
    if (docParams.date) {
        const parsedDate = parseDateString(docParams.date);
        if (parsedDate) {
            invoiceDateObject = parsedDate;
        }
    }

    let expiryDateObject = null;
    if (docParams.expiry) {
        let dateParts = docParams.expiry.split("-");
        dateParts[0] = parseInt(dateParts[0]); // YYYY
        dateParts[0] = dateParts[0] < 2000 ? dateParts[0] + 2000 : dateParts[0];
        dateParts[1] = parseInt(dateParts[1]) - 1; // MM (indexing starts at 0)
        dateParts[2] = parseInt(dateParts[2]); // DD
        expiryDateObject = new Date(dateParts[0], dateParts[1], dateParts[2]);
    }
    const showPayNowButton = docParams.paynowLink && !(docParams.status == 'VOID' || docParams.status == 'PAID');

    generateTopAccent(doc, 7, docParams.accentColour);
    await generateHeader(doc, docParams);
    const customerInformationEndPosition = generateCustomerInformation(
        doc,
        docParams,
        expiryDateObject,
        currencySymbol,
        invoiceDateObject
    );
    const customerNoteEndPosition = generateCustomerNote(
        doc,
        customerInformationEndPosition + 20,
        docParams.customerNote
    );
    const invoiceTableTop = customerNoteEndPosition === null
        ? 330
        : customerNoteEndPosition + 30;
    const invoiceTableEndPosition = generateInvoiceTable(
        doc,
        docParams,
        currencySymbol,
        invoiceTableTop
    );
    if (showPayNowButton) {
        generatePayNowButton(doc, invoiceTableEndPosition + 30, docParams);
    }
    generateFooter(doc, docParams, expiryDateObject);

    return await getBase64(doc);

}

function generateTopAccent(doc, width, accentColour) {
    doc
        .strokeColor(accentColour)
        .lineWidth(width)
        .moveTo(0, 1)
        .lineTo(doc.page.width, 1)
        .stroke();
}

async function generateHeader(doc, docParams) {

    try {
        const logoData = await getLogo(docParams.companyInfo.logoUrl);
        doc.image(logoData, 50, 50, {
            fit: [100, 75],
            valign: 'top'
        });
    } catch (error) {
        doc.fontSize(24)
            .text(docParams.companyInfo.companyName, 50, 65)
    }

    doc
        .fillColor("#444444")
        .fontSize(10)
        .text(docParams.companyInfo.companyName, 200, 50, {
            align: "right"
        })
        .text(docParams.companyInfo.addressLine1, 200, 65, {
            align: "right"
        })
        .text(docParams.companyInfo.addressLine2, 200, 80, {
            align: "right"
        })
        .text(docParams.companyInfo.addressLine3, 200, 95, {
            align: "right"
        })
        .text(docParams.companyInfo.addressLine4, 200, 110, {
            align: "right"
        })
        .moveDown();
}

function generateCustomerInformation(doc, invoice, expiryDateObject, currencySymbol, invoiceDateObject) {
    doc
        .fillColor("#444444")
        .fontSize(20)
        .text(RECORD_TYPE_TEXT, 50, 160);

    generateHrLine(doc, 185);

    const customerInformationTop = 200;
    doc
        .fontSize(10)
        .text(RECORD_TYPE_TEXT + " Number:", 50, customerInformationTop)
        .font("Helvetica-Bold")
        .text(invoice.invoice_nr, 150, customerInformationTop)
        .font("Helvetica")
        .text(RECORD_TYPE_TEXT + " Date:", 50, customerInformationTop + 15)
        .text(formatDate(invoiceDateObject), 150, customerInformationTop + 15)
        .text("Balance " + DUE_OR_PAID_TEXT + ":", 50, customerInformationTop + 30)
        .text(
            formatCurrency(invoice.subtotal - invoice.discount, currencySymbol), 150, customerInformationTop + 30
        )
    let nextLineY = customerInformationTop + 45;
    if (invoice.status == 'VOID') {
        doc
            .text("Status: ", 50, nextLineY)
            .text("VOID", 150, nextLineY)
        nextLineY += 15;
    } else if (invoice.status == 'PAID') {
        doc
            .text("Status: ", 50, nextLineY)
            .text("PAID", 150, nextLineY)
        nextLineY += 15;
    } else if (expiryDateObject) {
        doc
            .text("Pay by: ", 50, nextLineY)
            .text(formatDate(expiryDateObject), 150, nextLineY)
        nextLineY += 15;
    }
    if (invoice.reference) {
        doc
            .text("Reference: ", 50, nextLineY)
            .text(invoice.reference, 150, nextLineY)
        nextLineY += 15;
    }
    if (invoice.taxNumber) {
        doc
            .text("VAT Number: ", 50, nextLineY)
            .text(invoice.taxNumber, 150, nextLineY)
        nextLineY += 15;
    }

    doc
        .font("Helvetica-Bold")
        .text(invoice.customerInfo.name, 300, customerInformationTop)
        .font("Helvetica")
        .text(invoice.customerInfo.addressLine1, 300, customerInformationTop + 15)
        .text(invoice.customerInfo.addressLine2, 300, customerInformationTop + 30)
        .text(invoice.customerInfo.addressLine3, 300, customerInformationTop + 45)
        .text(invoice.customerInfo.addressLine4, 300, customerInformationTop + 60)
        .moveDown();

    let sectionEndY = Math.max(customerInformationTop + 75, nextLineY);
    generateHrLine(doc, sectionEndY);
    return sectionEndY;
}

function generateInvoiceTable(doc, invoice, currencySymbol, firstPageTableTop = 330) {
    // Generates the invoice table and returns the y position of the end of the table.
    // Handles pagination when the content exceeds the available space on the page.

    const subsequentPageTableTop = 100;
    const rowHeight = 30;
    const products = Array.isArray(invoice.products) ? invoice.products : [];
    const lineVatLabels = products.map(product => formatLineVat(product.vat, currencySymbol));
    const showLineVat = lineVatLabels.some(Boolean);
    const totalPayable = invoice.subtotal - invoice.discount;
    const vatRows = getVatRows(invoice, totalPayable);

    // Ensure there is enough space for the totals block; if not, move to a new page
    const totalsSpacing = 15;
    const totalsBlockRequiredHeight = 2 * rowHeight + (vatRows.length + 2) * totalsSpacing;

    function getBottomLimit() {
        // Reserve some space at the bottom of the page for any extra content (e.g. footer / button).
        const bottomMargin = doc.page.margins && doc.page.margins.bottom ? doc.page.margins.bottom : 50;
        return doc.page.height - bottomMargin - 80;
    }

    function drawTableHeader(y) {
        doc.font("Helvetica-Bold");
        generateTableRow(
            doc,
            y,
            "Item",
            "Description",
            "Unit Cost",
            "Quantity",
            "Line Total",
            showLineVat ? "VAT" : null
        );
        generateHrLine(doc, y + 20);
        doc.font("Helvetica");
    }

    let currentY = firstPageTableTop;
    const initialRequiredHeight = products.length > 0
        ? rowHeight * 2
        : totalsBlockRequiredHeight;
    if (currentY + initialRequiredHeight > getBottomLimit()) {
        doc.addPage();
        currentY = subsequentPageTableTop;
    }
    drawTableHeader(currentY);

    for (let i = 0; i < products.length; i++) {
        const product = products[i];
        product.quantity = product.quantity || 1;

        const bottomLimit = getBottomLimit();
        // Next row position
        let nextRowY = currentY + rowHeight;

        // If we would go beyond the page, create a new page and re-draw the header
        if (nextRowY + rowHeight > bottomLimit) {
            doc.addPage();
            currentY = subsequentPageTableTop;
            drawTableHeader(currentY);
            nextRowY = currentY + rowHeight;
        }

        generateTableRow(
            doc,
            nextRowY,
            product.name,
            product.description,
            formatCurrency(product.cost / product.quantity, currencySymbol),
            product.quantity,
            formatCurrency(product.cost, currencySymbol),
            showLineVat ? lineVatLabels[i] : null
        );

        generateHrLine(doc, nextRowY + 20);
        currentY = nextRowY;
    }

    if (currentY + totalsBlockRequiredHeight > getBottomLimit()) {
        doc.addPage();
        currentY = subsequentPageTableTop;
    }

    let position = currentY + rowHeight;
    generateTableRow(
        doc,
        position,
        "",
        "",
        "",
        "Subtotal",
        formatCurrency(invoice.subtotal, currencySymbol)
    );

    position += totalsSpacing;
    generateTableRow(
        doc,
        position,
        "",
        "",
        "",
        "Discount",
        formatCurrency(invoice.discount, currencySymbol)
    );

    for (const { rate, amount } of vatRows) {
        position += totalsSpacing;
        if (position + totalsSpacing + rowHeight > getBottomLimit()) {
            doc.addPage();
            position = subsequentPageTableTop;
        }
        generateTableRow(
            doc,
            position,
            "",
            "",
            "",
            rate === null ? "VAT" : `VAT (${rate}%)`,
            formatCurrency(amount, currencySymbol)
        );
    }

    position += totalsSpacing;
    doc.font("Helvetica-Bold");
    generateTableRow(
        doc,
        position,
        "",
        "",
        "",
        "Total" + (vatRows.length ? " Incl. VAT" : ""),
        formatCurrency(totalPayable, currencySymbol)
    );
    doc.font("Helvetica");

    return position;
}

function getVatRows(invoice, totalPayable) {
    if (Array.isArray(invoice.vatBreakdown)) {
        return invoice.vatBreakdown.filter(row => row &&
            (row.rate === null || Number.isFinite(row.rate)) && Number.isSafeInteger(row.amount)
        );
    }
    if (!invoice.taxRate) {
        return [];
    }

    return [{
        rate: invoice.taxRate * 100,
        amount: totalPayable - totalPayable / (1 + invoice.taxRate),
    }];
}

function formatLineVat(vat, currencySymbol) {
    const rate = Number.isFinite(vat?.rate) ? `${vat.rate}%` : '';
    if (!Number.isSafeInteger(vat?.amount)) {
        return rate;
    }
    const amount = formatCurrency(vat.amount, currencySymbol);
    return rate ? `${amount} (${rate})` : amount;
}

function generateCustomerNote(doc, y, customerNote) {
    if (typeof customerNote !== "string" || !customerNote.trim()) {
        return null;
    }

    const note = customerNote.trim();
    const noteWidth = 500;
    const lineGap = 2;
    const bottomMargin = doc.page.margins && doc.page.margins.bottom ? doc.page.margins.bottom : 50;
    const bottomLimit = doc.page.height - bottomMargin - 80;

    doc.font("Helvetica").fontSize(10);
    const labelHeight = doc.heightOfString("Note:", { width: noteWidth });
    const minimumBlockHeight = labelHeight + 5 + doc.currentLineHeight() + lineGap;

    let noteY = y;
    if (noteY + minimumBlockHeight > bottomLimit) {
        doc.addPage();
        noteY = 100;
    }

    doc
        .font("Helvetica-Bold")
        .text("Note:", 50, noteY, { width: noteWidth })
        .font("Helvetica");

    let remainingNote = note;
    let textY = doc.y + 5;

    while (remainingNote) {
        const availableHeight = bottomLimit - textY;
        const { textToDraw, remainingText } = splitTextToFit(
            doc,
            remainingNote,
            noteWidth,
            availableHeight,
            lineGap
        );

        doc.text(textToDraw, 50, textY, {
            width: noteWidth,
            lineGap
        });

        remainingNote = remainingText;
        if (remainingNote) {
            doc.addPage();
            textY = 100;
        }
    }

    return doc.y;
}

function splitTextToFit(doc, text, width, height, lineGap) {
    const textOptions = { width, lineGap };
    if (doc.heightOfString(text, textOptions) <= height) {
        return { textToDraw: text, remainingText: "" };
    }

    let lowerBound = 1;
    let upperBound = text.length;
    let fittingLength = 1;

    while (lowerBound <= upperBound) {
        const midpoint = Math.floor((lowerBound + upperBound) / 2);
        const candidate = text.slice(0, midpoint);

        if (doc.heightOfString(candidate, textOptions) <= height) {
            fittingLength = midpoint;
            lowerBound = midpoint + 1;
        } else {
            upperBound = midpoint - 1;
        }
    }

    if (fittingLength < text.length) {
        const lastWhitespace = text.slice(0, fittingLength).search(/\s+\S*$/);
        if (lastWhitespace > 0) {
            fittingLength = lastWhitespace;
        }
    }

    return {
        textToDraw: text.slice(0, fittingLength).trimEnd(),
        remainingText: text.slice(fittingLength).trimStart()
    };
}

function generatePayNowButton(doc, y, docParams) {
    const buttonWidth = 75;
    const buttonHeight = 25;
    const buttonX = (doc.page.width - buttonWidth - 50); // Calculate the x position of the button
    // Ensure the button is not drawn off the bottom of the page
    const bottomMargin = doc.page.margins && doc.page.margins.bottom ? doc.page.margins.bottom : 50;
    const bottomLimit = doc.page.height - bottomMargin - buttonHeight - 20;
    let buttonY = y;
    if (buttonY > bottomLimit) {
        doc.addPage();
        buttonY = 100;
    }
    const cornerRadius = 10; // Add this line to define the corner radius
    doc.roundedRect(buttonX, buttonY, buttonWidth, buttonHeight, cornerRadius).fillAndStroke(docParams.accentColour, docParams.accentColour);
    const linkUrl = docParams.paynowLink;
    if (linkUrl !== '#') {
        doc.link(buttonX, buttonY, buttonWidth, buttonHeight, linkUrl);
    }
    doc.fontSize(12).fillColor("#FFFFFF").text("Pay Now", buttonX, buttonY + 8, {
        width: buttonWidth,
        align: "center",
    });
    doc.fillColor("#444444");
}

function generateFooter(doc, docParams, expiryDateObject) {
    let footerText = '';
    if (docParams.status == 'VOID') {
        footerText = 'This document has been marked as VOID.';
    } else if (docParams.status == 'PAID') {
        footerText = 'This document has been marked as PAID.';
    } else if (expiryDateObject) {
        const dateString = expiryDateObject.toLocaleDateString('en-GB', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
        });
        footerText = "This document will become void if not paid by: " + dateString;
    }
    if (!footerText) {
        return;
    }

    const bottomMargin = doc.page.margins && doc.page.margins.bottom ? doc.page.margins.bottom : 50;
    const footerY = doc.page.height - bottomMargin - 20;

    doc
        .fontSize(10)
        .text(
            footerText,
            50,
            footerY, {
                align: "center",
                width: 500
            }
        );
}


async function getLogo(url) {
    const response = await axios.get(url, {
        responseType: 'arraybuffer'
    });
    return Buffer.from(response.data);
}

function generateHrLine(doc, y) {
    doc
        .strokeColor("#aaaaaa")
        .lineWidth(1)
        .moveTo(50, y)
        .lineTo(550, y)
        .stroke();
}

function generateTableRow(
    doc,
    y,
    name,
    description,
    unitCost,
    quantity,
    lineTotal,
    lineVat = null
) {
    const showLineVat = lineVat !== null;
    const nameWidth = showLineVat ? 122 : 170;
    const descriptionWidth = showLineVat ? 75 : 100;
    doc
        .fontSize(10)
        .text(limitTextLength(doc, name ?? "", nameWidth), 50, y)
        .text(limitTextLength(doc, description ?? "", descriptionWidth), showLineVat ? 180 : 230, y)
        .text(unitCost, showLineVat ? 260 : 290, y, {
            width: showLineVat ? 73 : 90,
            align: "right"
        })
        .text(quantity, showLineVat ? 340 : 370, y, {
            width: showLineVat ? 41 : 90,
            align: "right"
        });
    if (showLineVat) {
        doc.text(lineVat, 388, y, { width: 90, align: "right" });
    }
    doc.text(lineTotal, 0, y, { align: "right" });
}

function limitTextLength(doc, text, width) {
    let textWidth = doc.widthOfString(text);
    let widthOfDots = doc.widthOfString('...');
    if (textWidth <= width) {
        return text;
    }
    while (textWidth + widthOfDots > width) {
        text = text.slice(0, -1);
        textWidth = doc.widthOfString(text);
    }
    text += '...';
    return text;
}

function formatCurrency(pence, currencySymbol = "£") {
    return currencySymbol + (pence / 100).toFixed(2);
}

function formatDate(date) {
    const day = date.getDate();
    const month = date.getMonth() + 1;
    const year = date.getFullYear();

    return day + "/" + month + "/" + year;
}

async function getBase64(doc) {
    return new Promise((resolve, reject) => {
        doc.end();
        const chunks = [];
        doc.on('data', (chunk) => {
            chunks.push(chunk)
        });
        doc.on('end', () => {
            let result = Buffer.concat(chunks)
            result = result.toString('base64')
            resolve(result)
        });
        doc.on('error', (error) => {
            reject(error)
        })
    });
}

module.exports = createInvoice;
