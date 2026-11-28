# Lapoire POS 🍰

Modern Web POS and Store Management for **Lapoire Homemade Desserts**.

## Features
- **Storefront POS (`/`)**: Fast, responsive point-of-sale interface for cashier, option groups, order notes, PromptPay QR, cash handling, and order history.
- **Admin Dashboard (`/admin`)**: Protected by PIN (`1234`), featuring:
  - **Stock Management**: Inventory tracking, stock adjustments (in/out/waste), low-stock alerts, auto-deduction on sales.
  - **Accounting**: Automatic income recording from sales, expense tracking, net profit calculation.
- **Backend**: Supabase (PostgreSQL, Realtime, Row-Level Security).
- **Online Delivery & Ordering (`order.html` / `netlify-site/`)**: Mobile-first customer ordering web app designed like Babuna Delivery for online customers, featuring real-time menu, customizable options, PromptPay QR, and live order tracking.
- **Deployment**:
  - **Vercel**: Hosts the POS storefront (`/`) and Admin (`/admin`).
  - **Netlify**: Hosts the Customer Delivery Web App (`order.html` or `netlify-site/`).
