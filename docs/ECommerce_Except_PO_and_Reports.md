# ECommerce (Except the PO and Reports)

## Products Module

1. Product
2. Variant
3. Warehouse
4. Stock
5. Inventory — in this, the user can add the warehouse-wise stock for the product
6. Margin — on this page, users add various costs for each variant
7. Brand
8. Product category
9. Fulfillment — Dropship, FBA, WFS
10. Variant type
11. Per-product FAQs

---

## 1. Products Screen

From this screen, the user can see the list of products in a table with filters, sorting, and CTAs for **Import Product** and **Create Product**.

### Filters

**Status filter (tabs)**

Shows all available statuses:

- All products
- In stock
- Low stock
- Out of stock

> **Note:** These are not the actual status column of the product table; the status is decided dynamically from the stock of that product.

**Popover filter**

- Brand name — combo-box
- SKU — combo-box
- Fulfillment — tabs
- Buttons: **Clear** and **Apply**

### View

**Table columns**

| Checkbox | No  | Image | Brand | Product Name | ASIN | Selling Price | Fulfillment | Actions |
| -------- | --- | ----- | ----- | ------------ | ---- | ------------- | ----------- | ------- |

**Selling Price column:** shows the selling price and the count of the product's variants. On hover over the group, it opens another popover that shows the list of variants in a compact view with name, SKU, and price.

### Actions

| Action              | Behavior                                |
| ------------------- | --------------------------------------- |
| Edit                | Redirect to `product/:id/edit`          |
| Delete              | Confirmation modal → on confirm, delete |
| Copy                | Copy the product                        |
| Add Post            | —                                       |
| Add To Shopify      | Sync the product into Shopify           |
| Show Review         | Show all reviews of the product         |
| Recalculate the LHS | —                                       |

**Row click:** clicking a product row opens the drawer with product details — `/products/:id/view`

---

## 2. Create Product Screen

It has **5 steps**.

### Step 1 — Basic Information

_Enter essential product identifiers like name, brand, SKU, UPC, and ASIN._

| Field                 | Input type / behavior                                                                                                                    |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Brand name            | Select with search option and **Add new**. On add new, a new row is added in the select options with the input focused and a check icon. |
| Product category      | Same as product brand                                                                                                                    |
| Product name          | Normal input                                                                                                                             |
| UPC                   | Text input, numbers only                                                                                                                 |
| ASIN                  | Normal input                                                                                                                             |
| Fulfillment           | Select input                                                                                                                             |
| Links                 | Add multiple links                                                                                                                       |
| Describe your product | Textarea                                                                                                                                 |
| Product image         | User has the option to generate with AI; for that, the user can give a prompt (optional)                                                 |

### Step 2 — Content & Media

_Copy, A+ modules, and the image library generated from one brief._

| Field               | Input type / behavior                                                         |
| ------------------- | ----------------------------------------------------------------------------- |
| Product title       | Rich text editor                                                              |
| Product subtitle    | Rich text editor                                                              |
| About product       | Rich text editor                                                              |
| Product description | Rich text editor                                                              |
| AI keywords         | User can import using CSV (we provide the template), or else generate with AI |
| Product A+ content  | Rich text editor                                                              |

### Step 3 — Product Costs and Variants

_Add variation type, specify names, and set prices for multiple product options._

**Variant fields**

| Field         | Input type / behavior |
| ------------- | --------------------- |
| Variant type  | Same as product brand |
| Variant name  | Normal input          |
| SKU           | Normal input          |
| Variant image | Image                 |

**Sales costs**

- Selling price
- Shipping charged
- Sales price
- MAP price
- Selling fee (cost)

**Fulfillment costs**

- Other costs (misc)
- COGS
- Inbound warehouse
- Shipping cost
- Prep & MCF charge
- Channel inbound

**It shows**

- Total costs
- Margin amount
- Margin

#### Calculations

| Field           | Rule                                                                              |
| --------------- | --------------------------------------------------------------------------------- |
| Selling Price   | Entered by user in the add product screen                                         |
| Shipping Charge | Entered by user                                                                   |
| Sales Price     | `Selling Price + Shipping Charge`                                                 |
| Seller Fees     | `Sales Price × 15%` (other sales channels) <br> For Shopify: `Sales Price × 0.4%` |

**Costs**

| Cost              | Source                 |
| ----------------- | ---------------------- |
| COGS              | User entered           |
| Prep & Label      | User entered           |
| Channel Inbound   | User entered           |
| Shipping Cost     | User entered           |
| Inbound Warehouse | User entered           |
| Other costs       | User entered           |
| Seller Fees       | Calculated (see above) |

**Formulas**

```
Total Costs   = COGS + Prep & Label + Channel Inbound + Shipping Cost
                + Inbound Warehouse + Other costs + Seller Fees

Margin Amount = Sales Price - Total Costs

Margin %      = Margin Amount / Total Costs * 100
```

### Step 4 — Search Engine / LLM Optimization

_Add common questions and answers, written and generated using AI._

- The user can enter FAQs manually or generate them with AI.
- For manual FAQs, the user needs to provide a question and an answer.

### Step 5 — Review Product

_Preview product information across all steps before publishing to the catalog._

- In this step, we just show the product view component with all the details, plus **Add** and **Back** buttons.

---

## 3. Warehouse

Shows the list of warehouses in a table.

**Table columns**

| No  | Name | Address | Status | Action |
| --- | ---- | ------- | ------ | ------ |

**CTA (top):** Create Warehouse

**Actions:** View, Edit, Delete

### Add Warehouse Modal

**Fields & input types**

| #   | Field          | Input type           | Placeholder / Options                         |
| --- | -------------- | -------------------- | --------------------------------------------- |
| 1   | Warehouse Name | Text input           | "Your Warehouse Name"                         |
| 2   | S2 Code        | Text input           | "Your S2 Code"                                |
| 3   | Email          | Text / Email input   | "Your Email"                                  |
| 4   | Phone No       | Text / Phone input   | "Your Phone No"                               |
| 5   | Address 1      | Text input           | "Your Address 1"                              |
| 6   | Address 2      | Text input           | "Your Address 2"                              |
| 7   | Address 3      | Text input           | "Your Address 3"                              |
| 8   | Pin Code       | Text / Numeric input | "Your Pin Code"                               |
| 9   | City/Town      | Text input           | "Your City/Town"                              |
| 10  | State          | Text input           | "Your State"                                  |
| 11  | Country        | Dropdown / Select    | Placeholder: "Your Country" · Option: USA     |
| 12  | Status         | Dropdown / Select    | Default: "Active" · Options: Active, Inactive |
| 13  | Contact person | Text input           | "contact person"                              |

**Form actions**

- **Close (X):** top-right icon button to dismiss the modal
- **Cancel:** secondary button to discard changes and close the form
- **Save:** primary button to submit the warehouse details

---

## 4. Margin

### Filters

Similar to the product screen:

| Filter  | Input          |
| ------- | -------------- |
| Brand   | Search Brand   |
| ASIN    | Search ASIN    |
| Product | Search Product |
| SKU     | Search SKU     |
| COGS    | —              |

### CTA (dropdown)

1. Import CSV
2. Export CSV

### Table columns

| Checkbox | Brand | SKU | Product Name | Variant Name | Fulfillment | Selling Price | Shipping Charge | Sales Price | Margin Amount | Margin % | MAP | Seller Fees | COGS | Prep & Label | Channel Inbound | Shipping Cost | Inbound Warehouse | Other costs | Total Costs | Action |
| -------- | ----- | --- | ------------ | ------------ | ----------- | ------------- | --------------- | ----------- | ------------- | -------- | --- | ----------- | ---- | ------------ | --------------- | ------------- | ----------------- | ----------- | ----------- | ------ |

### Editable costs (per variant row)

- Selling Price
- Shipping Charge
- MAP
- COGS
- Prep & Label
- Channel Inbound
- Shipping Cost
- Inbound Warehouse
- Other costs

### Actions

**Table row:** Copy, Delete

**Bulk actions:**

- **Edit** — user can edit the Pack, Selling Price, and Brand name
- **Delete**
- **Copy cost** — not needed for now

---

## 5. Inventory

### Filters

Similar to the Margin screen:

| Filter  | Input          |
| ------- | -------------- |
| Brand   | Search Brand   |
| ASIN    | Search ASIN    |
| Product | Search Product |
| SKU     | —              |

**CTA:** Export inventory as CSV

### Table columns

| Checkbox | Fulfillment | SKU | ASIN | Brand | Sales Price | Product Name | Variant Name | Variant Type | `{{dynamic_warehouse_list}}` | Total Stock | Value | Action |
| -------- | ----------- | --- | ---- | ----- | ----------- | ------------ | ------------ | ------------ | ---------------------------- | ----------- | ----- | ------ |

> `{{dynamic_warehouse_list}}` expands into one column per warehouse.

### Editable per variant row

- Each warehouse cell has an input for changing the stock.
- The user can change the Fulfillment select.

### Actions

**Table row:** Delete only

**Bulk actions:**

- **Edit** — user can change the fulfillment and the stock for each warehouse
- **Delete**
