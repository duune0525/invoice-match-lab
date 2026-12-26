# Invoice Match Lab

Check supplier invoices against purchase orders and receiving counts before anyone pays. Runs in the browser. No install, no account, no API key.

- Three-way match on every invoice line: ordered, received, billed
- Flags high prices, billing for goods that did not arrive, billing past the order, lines with no PO and duplicates
- Shows the amount each order and receiving count supports, and the amount held back
- Lists goods received that have not been billed yet
- Imports CSV or pasted rows, exports the results, saves projects as JSON

## Run it
Download the folder and open `index.html` in a browser.

## Test it
`node test.js`

## How lines are judged
- Lines match on PO number and SKU. Capitals, spaces and dashes are ignored.
- Invoice lines are checked in the order they appear, so a later invoice cannot claim units an earlier one already billed.
- A price within your tolerance is accepted as billed. Above it, the supported amount uses the PO price.
- A repeat of the same invoice number, line, quantity and price is treated as a duplicate.

## Limits
- Credit memos and returns (negative quantities) are reported as rows to check, not netted.
- Does not read PDFs or scans, and does not check tax, freight or currency.
- It never pays or sends anything. A person should review held lines.
- Data stays in your browser unless you save a file. Fonts load from jsDelivr.
