# Invoice Match Lab

Open index.html locally. Start with Load sample data or the three CSV templates. Nothing is sent or paid. Run checks with: node test.js

- Match purchase orders, receipts/returns and invoice/credit lines. IDs ignore case, spaces and dashes; other punctuation is retained. PO numbers must identify unique orders across suppliers.
- Review price tolerances, duplicate lines, supplier/currency mismatches, received-but-unbilled goods and separate totals for each currency. Blank currency is shown as Unspecified.
- Enter freight once per PO and once per invoice. The PO freight column, including zero, sets an allowance shared across invoices. Tax is checked on supported goods at your entered rate, excluding freight. Missing allowances/rates require review.
- Credits net the supplied positive billings first, matching PO, SKU, currency and original billed unit price. Unsupported units are canceled first; supported credits cannot reverse more supported value than was billed.
- CSV export includes line results, invoice totals/charges and input warnings. Save/open JSON projects; local browser saving is best effort and reports failures.

CSV accepts comma, semicolon or tab separators, quoted fields, BOMs and Windows line endings. Use dot decimals, grouped thousands and parentheses for negatives. Symbols do not convert currencies. Structural CSV errors reject that list; bad individual rows are reported and omitted. Fix every input warning before using a partial result.

Limits: no PDFs, currency conversion, tax-rule determination or original-invoice reference/date allocation for credits. Include earlier billing and credit history yourself. Multi-PO charge credits need manual review. Money rounds half away from zero to cents; amounts above 1 trillion are rejected to protect precision. Files are limited to 5 MiB and pasted text to 5,242,880 characters for browser responsiveness. There is no fixed row cap; tables show 100 rows per page while exports and printing include all results. Data stays on this device unless you copy, print or save it.
