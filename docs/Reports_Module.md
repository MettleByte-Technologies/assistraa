# Reports

## 1. Reports

This screen shows the list of reports with their status: **Draft**, **Done**.

- The default view is the data table, but the user has the option to switch between list and grid view.
- The data table needs search and filters.

### Filters

- **Time period** dropdown: All time, Last 7 days, Last 30 days, Custom date range
- **Channel** dropdown

(Same as the product screen filter popover.)

### Table View

**Columns**

| Report Name | Platform (Sales Channel) | Date Range | Total Sales | Reimbursements | Total Income | Operating Expense | Fixed Expenses | Total Cost | Net Profits | % Net Profits | Export | Status | Action |
| ----------- | ------------------------ | ---------- | ----------- | -------------- | ------------ | ----------------- | -------------- | ---------- | ----------- | ------------- | ------ | ------ | ------ |

- **Export:** dropdown with the options Export as PDF and Export as CSV.
- **Action:** Edit and Delete. If the status is `done`, show a View icon instead of Edit.

---

## 2. Create / Edit Report

It has **5 steps**.

### Step 1 — Create Report

Asks for:

- Report name
- Sales channel
- Date range
- Upload CSV

**Upload CSV flow**

1. Clicking Upload CSV opens a modal where the user can drop/upload their CSV. The modal also has an option to download a sample file.
2. After the user uploads the file, the next step is shown, where the user maps the CSV columns with our columns (some columns are auto-mapped).
3. When the user clicks **Upload Now**, it goes to Step 2.

### Step 2 — Review Orders

Shows the orders data table.

**Columns**

| #   | Order | Product | Selling Price | Quantity | Discount | Total Sale | Total Cost | Status | Action |
| --- | ----- | ------- | ------------- | -------- | -------- | ---------- | ---------- | ------ | ------ |

**Top of the table:** a title, and on the right side a **Verify Costs** button that redirects the user to Step 3.

**Column details**

| Column  | Content                                                     |
| ------- | ----------------------------------------------------------- |
| Order   | Order ID, with the date below it                            |
| Product | Product name, with the variant name and SKU below it        |
| Status  | Badge only: a warning if COGS is missing, otherwise checked |
| Action  | Delete only                                                 |

**KPIs (below the table)**

1. Total orders
2. Total sales
3. Matched SKUs
4. Unique SKUs
5. Missing costs

### Step 3 — Verify Costs

- At the top: the title, and on the right side a **Save & Continue** button that redirects to Step 4.
- This screen is similar to the Margin screen: each product's variant is shown in a table, with search.

**Columns**

| Checkbox | Product · SKU | COGS | Prep & Label | Channel Inbound | Shipping Cost | Inbound Warehouse | Other costs | Seller Fees | Total Cost |
| -------- | ------------- | ---- | ------------ | --------------- | ------------- | ----------------- | ----------- | ----------- | ---------- |

- COGS through Other costs are inputs in the variant rows, which the user can change.
- Changes are auto-saved and update the related costs.

### Step 4 — Fixed Costs

- The screen has a title and, on the right, an **Add Fixed Costs** button.
- Below that is the orders data table, which the user can read and verify, like Step 2.
- Below the table are **4 KPIs**:
  1. Total sales
  2. Total cost
  3. Profit
  4. Profit %

**Add Fixed Costs modal**

Clicking the Add Fixed Costs button opens a modal.

- **Left side:** the user can add multiple fixed expenses.
- **Right side:** Profit summary, showing:

| Item                 | Type                  |
| -------------------- | --------------------- |
| Total sales          | Amount (text)         |
| Add Reimbursement    | Input                 |
| Add Canada profits   | Input                 |
| Total costs          | Amount (text)         |
| Total fixed expenses | Amount (text)         |
| Net Profit           | Amount and percentage |

**Buttons**

- **Back** — hides the modal
- **Save & View Report** — redirects to the Reports screen, where the user can see the list of reports

### Step 5 — Reports

This is just a placeholder; nothing here.
