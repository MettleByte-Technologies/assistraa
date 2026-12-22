# Purchase Order Module

## Contents

1. [Supplier List](#1-supplier-list)
2. [Create / Edit Supplier](#2-create--edit-supplier)
3. [PO Items](#3-po-items)
4. [Purchase Orders](#4-purchase-orders)
5. [PO & Invoice Settings](#5-po--invoice-settings)
6. [Create / Edit Purchase Order](#6-create--edit-purchase-order)
7. [Out of Scope](#7-out-of-scope)
8. [Open Questions](#8-open-questions)

> Fields marked **\*** are required.

---

## 1. Supplier List

**Route:** `/purchase-orders/suppliers`

Users can create, edit and delete suppliers. Suppliers are listed in a data table with search and a status filter.

### Table columns

| Column   | Content           |
| -------- | ----------------- |
| #        | Row number        |
| Supplier | Name              |
| Contact  | Email and phone   |
| Location | Supplier location |
| Term     | Payment term      |
| Status   | Active / Inactive |
| Actions  | Edit, Delete      |

---

## 2. Create / Edit Supplier

**Title:** Add New Supplier
**Subtitle:** Create a supplier profile to use across purchase orders.

### 2.1 Supplier Information

Primary contact and identifiers.

| Field               | Type  | Notes                           |
| ------------------- | ----- | ------------------------------- |
| Supplier Name\*     | Text  |                                 |
| Supplier Code\*     | Text  |                                 |
| Email\*             | Email |                                 |
| Tax ID / GST Number | Text  |                                 |
| Phone Number\*      | Phone | Placeholder: `+ 1 415 636 5123` |
| Website             | URL   | Placeholder: `https://`         |

### 2.2 Address Information

Where the supplier is based.

| Field             | Type      | Notes |
| ----------------- | --------- | ----- |
| City              | Text      |       |
| Zip / Postal Code | Text      |       |
| Country\*         | Select    | USA   |
| State / Province  | Text      |       |
| Full Address      | Text area |       |

### 2.3 Payment & Business Details

Defaults applied to purchase orders.

| Field                      | Type          | Options / Notes                                       |
| -------------------------- | ------------- | ----------------------------------------------------- |
| Currency\*                 | Select        | USD                                                   |
| Payment Terms              | Select        | Net 15 Days, Net 30 Days, Net 45 Days                 |
| Default Payment Method     | Select        | Bank Transfer, Wire, Credit Card, PayPal, ACH, Cheque |
| Lead Time (Days)           | Number / Text |                                                       |
| Minimum Order Amount (USD) | Currency ($)  | Threshold below which orders are not accepted         |

### 2.4 Shipping & Warehouse

Where inventory should be received.

| Field                   | Type   | Options                                                         |
| ----------------------- | ------ | --------------------------------------------------------------- |
| Preferred Delivery Type | Select | FBA (Fulfilled by Amazon), WFS (Walmart Fulfillment), Warehouse |
| Default Warehouse       | Select |                                                                 |

### 2.5 Additional Information

| Field          | Type              | Notes                                                  |
| -------------- | ----------------- | ------------------------------------------------------ |
| Internal Notes | Text area         | Placeholder: `Instructions`. Visible only to your team |
| Active         | Toggle / Checkbox | Available when creating new purchase orders            |

**Actions:** Cancel, Create Supplier

---

## 3. PO Items

A searchable data table of purchase order items.

### 3.1 Table columns

Brand, Item Name, SKU, Item ID, COGS, MSRP, PACK, Actions (Edit, Delete)

### 3.2 Actions

| Action     | Behavior                                              |
| ---------- | ----------------------------------------------------- |
| Create New | Opens the Add PO Items modal                          |
| Import CSV | Marked **Coming Soon**                                |
| Edit       | Opens the same modal, pre-filled with the item's data |
| Delete     | Asks for confirmation                                 |

### 3.3 Add PO Items modal

Modal form for adding a purchase order item.

| Field       | Type     | Notes                                |
| ----------- | -------- | ------------------------------------ |
| Item Name\* | Text     | Placeholder: `Item Name`             |
| Brand\*     | Select   | Adjacent **+** button to add a brand |
| SKU         | Text     | Placeholder: `sku`                   |
| Item ID\*   | Text     | Placeholder: `Item id`               |
| COGS\*      | Currency | Placeholder: `$00.00`                |
| MSRP        | Currency | Placeholder: `$00.00`                |
| PACK        | Number   | Placeholder: `0`                     |

**Actions:** Cancel, Save

---

## 4. Purchase Orders

### 4.1 KPIs

| KPI              | Details                         |
| ---------------- | ------------------------------- |
| Total POs        | This quarter                    |
| Total Value      | With % comparison to last month |
| Awaiting Invoice |                                 |
| Unpaid           | Amount and count                |
| Inbound Units    | With count of pending shipments |

### 4.2 Data table

Includes search and filters for **status** and **date range**.

**Columns:** Checkbox, PO Number, Supplier, PO Date, Delivery To, PO Amount, Invoice Amount, Paid, Recon, PO Status, Actions (Edit, Delete)

### 4.3 Bulk action

Selecting rows with the checkboxes enables **Export as CSV**.

**CSV columns:** PO Number, Supplier, PO Date, Delivery To, PO Amount, Invoice Amount, Paid, Recon, PO Status

### 4.4 Screen actions

| Action                | Behavior                                                               |
| --------------------- | ---------------------------------------------------------------------- |
| PO Settings           | Opens the [PO & Invoice Settings](#5-po--invoice-settings) modal       |
| Create Purchase Order | Opens the [full-screen creation modal](#6-create--edit-purchase-order) |

> **Precondition:** Users cannot create a purchase order until PO Settings have been set up.

---

## 5. PO & Invoice Settings

These settings populate POs, invoices and email templates automatically.

### 5.1 Company Profile

Appears on the letterhead, POs and invoices.

| Field              | Type        | Options / Notes                                                                   |
| ------------------ | ----------- | --------------------------------------------------------------------------------- |
| Company Logo\*     | File upload | PNG or SVG, max 2 MB. Appears top-left on all documents. Includes **Remove logo** |
| Company Name\*     | Text        | Shown on all documents as the issuing entity                                      |
| Trading Name / DBA | Text        | Short name used in email subjects and header                                      |
| Address Line\*     | Text        |                                                                                   |
| City               | Text        |                                                                                   |
| State / Province   | Text        |                                                                                   |
| ZIP / Postal Code  | Text        |                                                                                   |
| Country            | Select      | Canada, United States, United Kingdom, Australia                                  |
| Phone              | Phone       |                                                                                   |
| Website            | URL         |                                                                                   |
| Tax ID / EIN       | Text        | Printed on invoices for tax compliance                                            |
| VAT / GST Number   | Text        |                                                                                   |

### 5.2 Email Configuration

| Field                                 | Type  | Notes                                         |
| ------------------------------------- | ----- | --------------------------------------------- |
| PO Sender Email\*                     | Email |                                               |
| Invoice Sender Email                  | Email |                                               |
| Invoice Scan / Accounts Payable Email | Email | Monitors inbox for incoming supplier invoices |
| CC Team on POs                        | Text  | Comma-separated emails                        |
| CC Team on Invoices                   | Text  | Comma-separated emails                        |
| BCC (POs & Invoices)                  | Text  | Comma-separated emails                        |

### 5.3 PO Numbering

| Field                 | Type          | Options / Notes                                                                                             |
| --------------------- | ------------- | ----------------------------------------------------------------------------------------------------------- |
| PO Number Prefix      | Text          |                                                                                                             |
| Next PO Number        | Number / Text | Auto-increments after each PO is created                                                                    |
| Default Payment Terms | Select        | Net 15, Net 30 - On Invoice, Net 60, 50% Upfront, 50% on Delivery, Cash on Delivery, Prepaid (100% Upfront) |
| Default Currency      | Select        | CNY - Chinese Yuan, USD - US Dollar, EUR - Euro                                                             |

### 5.4 Invoice Numbering & Defaults

| Field                    | Type          | Options / Notes                                                               |
| ------------------------ | ------------- | ----------------------------------------------------------------------------- |
| Invoice Number Prefix    | Text          |                                                                               |
| Next Invoice Number      | Number / Text | Auto-increments after each invoice is created                                 |
| Default Due Days         | Select        | Blank placeholder, 7 days, 14 days, 30 days, 45 days, 60 days, Due on receipt |
| Default Invoice Currency | Select        | Blank placeholder, USD - US Dollar, CNY - Chinese Yuan, EUR - Euro            |
| Default Tax Rate         | Percentage    | Pre-fills the tax column on new invoices                                      |
| Invoice Template Style   | Select        | Modern (Teal), Minimal (Black & White), Bold (Yellow accent)                  |

### 5.5 Bank & Payment Details

Printed on invoices.

| Field                 | Type          | Notes                                                               |
| --------------------- | ------------- | ------------------------------------------------------------------- |
| Bank Name             | Text          |                                                                     |
| Account Name          | Text          |                                                                     |
| Account Number        | Text (masked) |                                                                     |
| Routing Number        | Text          |                                                                     |
| SWIFT / BIC           | Text          |                                                                     |
| IBAN                  | Text          |                                                                     |
| Accept Online Payment | URL           | PayPal / Stripe link. Adds a **Pay Now** button on digital invoices |

### 5.6 Default Terms & Notes

| Field                  | Type      | Notes                   |
| ---------------------- | --------- | ----------------------- |
| PO Standard Terms      | Text area | Footer of every PO      |
| Invoice Standard Notes | Text area | Footer of every invoice |
| Late Payment Policy    | Text      |                         |

**Action:** Save Settings. Changes apply to all new POs and invoices immediately.

---

## 6. Create / Edit Purchase Order

A full-screen modal with a 5-step form. Editing a purchase order opens the same modal with values pre-filled.

**Header:** PO will be auto-numbered · Will be emailed to supplier on submit

**Steps:** 1. Supplier & Delivery → 2. Line Items → 3. Charges & Payment → 4. Review → 5. Send Email

### Step 1: Supplier & Delivery

#### Supplier Information

| Field            | Type   | Notes                                                          |
| ---------------- | ------ | -------------------------------------------------------------- |
| Supplier         | Select |                                                                |
| Supplier Email   | Email  | Placeholder: `No Email added`. Supports comma-separated emails |
| Supplier Contact | Phone  | Placeholder: `No Number added`                                 |

Email and contact are auto-filled from the selected supplier and remain editable.

#### Delivery Details

| Field                  | Type             | Notes                                   |
| ---------------------- | ---------------- | --------------------------------------- |
| Delivery Location      | Select           | Lists all warehouses                    |
| Expected Delivery Date | Date             | Placeholder: `Select Date`              |
| PO Date                | Date             | Current value: `12-22-2026`             |
| Full Address\*         | Text / Text area | Auto-filled from the selected warehouse |

#### Files & Notes

| Field            | Type        | Notes                                                                                                                    |
| ---------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------ |
| Additional Files | File upload | Placeholder: `Drag & Drop or Choose files`                                                                               |
| Internal Notes   | Text area   | Placeholder: `Notes for your team (not sent to supplier)...`                                                             |
| Supplier Notes   | Text area   | Included in PO. Default text: `Please ensure all boxes are labeled with our FBA FNSKU. Include packing list in English.` |

**Actions:** Cancel, Next

### Step 2: Line Items

Users can add multiple PO items, entering quantity, unit price and SKU.

**Columns:** Item Name, SKU, Qty, Unit Price, Total

### Step 3: Charges & Payment

| Field     | Type | Notes                                       |
| --------- | ---- | ------------------------------------------- |
| PO Number | Text | Auto-generated. Current value: `po-2026-34` |

#### Additional Charges

| Field               | Type     | Options / Notes                                                |
| ------------------- | -------- | -------------------------------------------------------------- |
| Shipping Cost       | Currency | Placeholder: `$00.00`                                          |
| Shipping Method     | Select   | Choose an option..., Express Courier, Sea Freight, Air Freight |
| Import Duty / Taxes | Currency | Placeholder: `$00.00`                                          |
| Other Charges       | Currency | Placeholder: `$00.00`                                          |

#### Payment Details

| Field            | Type   | Options / Notes                                                                                                                                    |
| ---------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Payment Terms\*  | Select | Choose an option..., Net 15, Net 30 — On Invoice, Net 60, 50% Upfront, 50% on Delivery, Cash on Delivery, Prepaid (100% Upfront), As per agreement |
| Payment Method\* | Select | Choose an option..., Letter of Credit, PayPal, Credit Card, Bank Transfer (ACH/Wire)                                                               |
| Payment Due Date | Date   | Placeholder: `Select Date`                                                                                                                         |
| Currency         | Select | Choose an option..., CNY - Chinese Yuan, USD - US Dollar, EUR - Euro                                                                               |

#### Total PO Value

```
Total PO Value = Subtotal + Shipping + Duty + Other Charges
```

The total is read-only. Example: a $120.00 subtotal with no charges gives $120.00.

**Actions:** Cancel, Back, Next

### Step 4: Review

Shows a short **Email Summary** and **PO Summary**.

**Actions:** Cancel, Back, Save as Draft, Preview & Send

### Step 5: Send Email

Shows a preview of the purchase order PDF/email before dispatching to the supplier.

**Actions:** Cancel, Back, Confirm & Send PO

---

## 7. Out of Scope

- View Purchase Order screen

---

## 8. Resolved Decisions

| #   | Area              | Decision                                                                                                         |
| --- | ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1   | Route alignment   | Supplier route is `/purchase-orders/suppliers` (matching `nav-registry.ts`).                                     |
| 2   | Creation steps    | 5 steps total (`Step X of 5`).                                                                                   |
| 3   | Send flow         | Step 4 provides **Save as Draft** or **Preview & Send**; Step 5 shows the PDF/email preview with **Confirm & Send PO**. |
| 4   | Payment terms/methods | Unified across Supplier, Settings, and PO Creation.                                                         |
| 5   | Currency/Country  | Supplier UI restricts to `USD` and `USA` for now while backend schemas remain open for future expansion.         |
| 6   | Required fields   | Supplier, Delivery Location, and at least one line item are mandatory.                                           |
| 7   | Supplier deletion | Blocked (`409 Conflict`) if referenced by existing POs; otherwise soft-deleted.                                  |
| 8   | PO Status & Recon | PO Status: `Draft`, `Sent`, `Confirmed`, `Paid`. Recon: `Matched`, `Variance`, `Awaiting`, `Disputed`.           |
