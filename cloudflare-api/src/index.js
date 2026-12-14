/**
 * Lapoire POS — Cloudflare Worker API for D1
 * Supports parameterized queries, joins (orders -> order_items), upserts, and CORS.
 */

const TABLE_SCHEMAS = {
  categories: {
    pk: 'id',
    cols: ['id', 'name', 'sort_order', 'active', 'created_at', 'updated_at'],
    bools: ['active'],
  },
  menu: {
    pk: 'sku',
    cols: ['sku', 'name', 'price', 'image', 'lang2', 'category', 'active', 'sort_order', 'created_at', 'updated_at'],
    bools: ['active'],
  },
  option_groups: {
    pk: 'group_id',
    cols: ['group_id', 'sku', 'group_name', 'selection_type', 'required', 'min_select', 'max_select', 'active', 'sort_order', 'created_at'],
    bools: ['required', 'active'],
  },
  product_options: {
    pk: 'option_id',
    cols: ['option_id', 'sku', 'group_id', 'option_group', 'option_name', 'extra_price', 'active', 'sort_order', 'created_at'],
    bools: ['active'],
  },
  orders: {
    pk: 'id',
    cols: ['id', 'invoice', 'timestamp', 'total', 'payment_type', 'cash_received', 'change_amount', 'order_note', 'status', 'source', 'source_detail', 'external_order_id', 'created_at'],
    bools: [],
  },
  order_items: {
    pk: 'id',
    cols: ['id', 'invoice', 'sku', 'name', 'qty', 'price', 'line_total', 'note', 'options_text', 'options_json', 'created_at'],
    bools: [],
    jsons: ['options_json'],
  },
  settings: {
    pk: 'key',
    cols: ['key', 'value'],
    bools: [],
  },
  stocks: {
    pk: 'id',
    cols: ['id', 'item_name', 'sku', 'category', 'unit', 'current_qty', 'min_qty', 'cost_per_unit', 'updated_at'],
    bools: [],
  },
  stock_logs: {
    pk: 'id',
    cols: ['id', 'stock_id', 'item_name', 'type', 'qty', 'note', 'created_at'],
    bools: [],
  },
  accounting_transactions: {
    pk: 'id',
    cols: ['id', 'type', 'category', 'amount', 'tx_date', 'note', 'invoice', 'created_at'],
    bools: [],
  },
};

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
  });
}

function assertValidTable(table) {
  const schema = TABLE_SCHEMAS[table];
  if (!schema) throw new Error(`Unknown table: ${table}`);
  return schema;
}

function assertValidColumn(schema, col) {
  if (!schema.cols.includes(col)) {
    throw new Error(`Invalid column: ${col}`);
  }
  return col;
}

function toDbValue(val, col, schema) {
  if (val === undefined) return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (schema.jsons && schema.jsons.includes(col) && typeof val !== 'string') {
    return JSON.stringify(val ?? []);
  }
  return val;
}

function normalizeRow(row, schema) {
  if (!row) return row;
  const out = { ...row };
  for (const b of schema.bools || []) {
    if (b in out && out[b] !== null && out[b] !== undefined) {
      out[b] = Boolean(out[b]);
    }
  }
  for (const j of schema.jsons || []) {
    if (j in out && typeof out[j] === 'string') {
      try {
        out[j] = JSON.parse(out[j]);
      } catch {
        // leave as-is if not valid JSON
      }
    }
  }
  return out;
}

function buildWhere(filters, schema) {
  if (!filters || !filters.length) return { clause: '', params: [] };
  const parts = [];
  const params = [];

  for (const f of filters) {
    const col = assertValidColumn(schema, f.col);
    if (f.op === 'eq') {
      parts.push(`"${col}" = ?`);
      params.push(toDbValue(f.val, col, schema));
    } else if (f.op === 'neq') {
      parts.push(`"${col}" != ?`);
      params.push(toDbValue(f.val, col, schema));
    } else if (f.op === 'gte') {
      parts.push(`"${col}" >= ?`);
      params.push(f.val);
    } else if (f.op === 'lte') {
      parts.push(`"${col}" <= ?`);
      params.push(f.val);
    } else if (f.op === 'gt') {
      parts.push(`"${col}" > ?`);
      params.push(f.val);
    } else if (f.op === 'lt') {
      parts.push(`"${col}" < ?`);
      params.push(f.val);
    } else if (f.op === 'in') {
      const arr = Array.isArray(f.val) ? f.val : [];
      if (arr.length === 0) {
        parts.push('1 = 0');
      } else {
        parts.push(`"${col}" IN (${arr.map(() => '?').join(', ')})`);
        for (const item of arr) params.push(toDbValue(item, col, schema));
      }
    } else {
      throw new Error(`Unsupported filter operator: ${f.op}`);
    }
  }

  return {
    clause: parts.length ? `WHERE ${parts.join(' AND ')}` : '',
    params,
  };
}

async function handleSelect(db, body) {
  const { table, select = '*', filters = [], order = [], limit, single, maybeSingle } = body;
  const schema = assertValidTable(table);

  const wantsOrderItems = table === 'orders' && typeof select === 'string' && select.includes('order_items');
  let selectCols = '*';
  if (select && select !== '*' && !wantsOrderItems) {
    const requested = select.split(',').map((s) => s.trim()).filter(Boolean);
    selectCols = requested.map((c) => `"${assertValidColumn(schema, c)}"`).join(', ');
  }

  const { clause, params } = buildWhere(filters, schema);

  let orderSql = '';
  if (Array.isArray(order) && order.length) {
    const orderParts = order.map((o) => {
      const col = assertValidColumn(schema, o.col);
      return `"${col}" ${o.ascending === false ? 'DESC' : 'ASC'}`;
    });
    orderSql = `ORDER BY ${orderParts.join(', ')}`;
  }

  const limitSql = Number.isInteger(limit) && limit > 0 ? `LIMIT ${limit}` : '';
  const sql = `SELECT ${selectCols} FROM "${table}" ${clause} ${orderSql} ${limitSql}`;
  const res = await db.prepare(sql).bind(...params).all();
  let rows = (res.results || []).map((r) => normalizeRow(r, schema));

  if (wantsOrderItems && rows.length > 0) {
    const invoices = [...new Set(rows.map((r) => r.invoice).filter(Boolean))];
    let itemsByInvoice = {};
    if (invoices.length > 0) {
      const itemSchema = TABLE_SCHEMAS.order_items;
      const placeholders = invoices.map(() => '?').join(', ');
      const itemsRes = await db
        .prepare(`SELECT * FROM "order_items" WHERE "invoice" IN (${placeholders})`)
        .bind(...invoices)
        .all();
      for (const item of itemsRes.results || []) {
        const norm = normalizeRow(item, itemSchema);
        if (!itemsByInvoice[norm.invoice]) itemsByInvoice[norm.invoice] = [];
        itemsByInvoice[norm.invoice].push(norm);
      }
    }
    rows = rows.map((r) => ({ ...r, order_items: itemsByInvoice[r.invoice] || [] }));
  }

  if (single) {
    if (rows.length === 0) return { data: null, error: { message: 'Row not found' } };
    return { data: rows[0], error: null };
  }
  if (maybeSingle) {
    return { data: rows[0] || null, error: null };
  }
  return { data: rows, error: null };
}

async function handleInsert(db, body) {
  const { table, payload } = body;
  const schema = assertValidTable(table);
  const rows = Array.isArray(payload) ? payload : [payload];
  if (rows.length === 0) return { data: [], error: null };

  const stmts = rows.map((row) => {
    const cols = Object.keys(row).filter((c) => schema.cols.includes(c));
    if (cols.length === 0) throw new Error('No valid columns in insert payload');
    const colList = cols.map((c) => `"${c}"`).join(', ');
    const placeholders = cols.map(() => '?').join(', ');
    const vals = cols.map((c) => toDbValue(row[c], c, schema));
    return db.prepare(`INSERT INTO "${table}" (${colList}) VALUES (${placeholders})`).bind(...vals);
  });

  await db.batch(stmts);
  return { data: rows, error: null };
}

async function handleUpsert(db, body) {
  const { table, payload } = body;
  const schema = assertValidTable(table);
  const rows = Array.isArray(payload) ? payload : [payload];
  if (rows.length === 0) return { data: [], error: null };

  const stmts = rows.map((row) => {
    const cols = Object.keys(row).filter((c) => schema.cols.includes(c));
    if (cols.length === 0) throw new Error('No valid columns in upsert payload');
    const colList = cols.map((c) => `"${c}"`).join(', ');
    const placeholders = cols.map(() => '?').join(', ');
    const updateCols = cols.filter((c) => c !== schema.pk);
    const conflictAction =
      updateCols.length > 0
        ? `DO UPDATE SET ${updateCols.map((c) => `"${c}" = excluded."${c}"`).join(', ')}`
        : 'DO NOTHING';
    const vals = cols.map((c) => toDbValue(row[c], c, schema));
    return db
      .prepare(`INSERT INTO "${table}" (${colList}) VALUES (${placeholders}) ON CONFLICT("${schema.pk}") ${conflictAction}`)
      .bind(...vals);
  });

  await db.batch(stmts);
  return { data: rows, error: null };
}

async function handleUpdate(db, body) {
  const { table, payload, filters = [] } = body;
  const schema = assertValidTable(table);
  const cols = Object.keys(payload || {}).filter((c) => schema.cols.includes(c));
  if (cols.length === 0) throw new Error('No valid columns in update payload');

  const setClause = cols.map((c) => `"${c}" = ?`).join(', ');
  const setVals = cols.map((c) => toDbValue(payload[c], c, schema));
  const { clause, params } = buildWhere(filters, schema);
  if (!clause) throw new Error('Update requires at least one filter');

  await db.prepare(`UPDATE "${table}" SET ${setClause} ${clause}`).bind(...setVals, ...params).run();
  return { data: null, error: null };
}

async function handleDelete(db, body) {
  const { table, filters = [] } = body;
  const schema = assertValidTable(table);
  const { clause, params } = buildWhere(filters, schema);
  if (!clause) throw new Error('Delete requires at least one filter');

  await db.prepare(`DELETE FROM "${table}" ${clause}`).bind(...params).run();
  return { data: null, error: null };
}

function extractCoordsFromText(raw) {
  if (!raw) return null;
  let text = String(raw);
  try { text = decodeURIComponent(text); } catch {}

  const isValid = (lat, lng) =>
    !isNaN(lat) && !isNaN(lng) &&
    lat >= -90 && lat <= 90 &&
    lng >= -180 && lng <= 180 &&
    (Math.abs(lat) > 0.01 || Math.abs(lng) > 0.01);

  const pbMatch = text.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (pbMatch) {
    const lat = parseFloat(pbMatch[1]), lng = parseFloat(pbMatch[2]);
    if (isValid(lat, lng)) return { lat, lng };
  }

  const atMatch = text.match(/@(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
  if (atMatch) {
    const lat = parseFloat(atMatch[1]), lng = parseFloat(atMatch[2]);
    if (isValid(lat, lng)) return { lat, lng };
  }

  const paramMatch = text.match(/[?&](?:q|query|ll|center|sll)=(-?\d+\.\d+)[,\s]+(-?\d+\.\d+)/i);
  if (paramMatch) {
    const lat = parseFloat(paramMatch[1]), lng = parseFloat(paramMatch[2]);
    if (isValid(lat, lng)) return { lat, lng };
  }

  const osmMatch = text.match(/#map=\d+\/(-?\d+\.\d+)\/(-?\d+\.\d+)/);
  if (osmMatch) {
    const lat = parseFloat(osmMatch[1]), lng = parseFloat(osmMatch[2]);
    if (isValid(lat, lng)) return { lat, lng };
  }

  return null;
}

async function handleResolveMapLink(body) {
  const rawUrl = String(body?.url || '').trim();
  if (!rawUrl) throw new Error('Missing url');

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Unsupported protocol');
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.') || host.startsWith('10.')) {
    throw new Error('Forbidden host');
  }

  // First check if URL itself already has coordinates
  const directCoords = extractCoordsFromText(rawUrl);
  if (directCoords) {
    return { ok: true, resolvedUrl: rawUrl, coords: directCoords };
  }

  const res = await fetch(rawUrl, {
    method: 'GET',
    redirect: 'follow',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept-Language': 'th,en;q=0.9',
    },
  });

  const finalUrl = res.url || rawUrl;
  let coords = extractCoordsFromText(finalUrl);

  if (!coords) {
    const html = (await res.text()).slice(0, 150000);
    coords = extractCoordsFromText(html);
  }

  return { ok: true, resolvedUrl: finalUrl, coords };
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    if (url.pathname === '/api/health' && request.method === 'GET') {
      try {
        await env.DB.prepare('SELECT 1').first();
        return jsonResponse({ ok: true, backend: 'cloudflare-d1' });
      } catch (err) {
        return jsonResponse({ ok: false, error: err.message }, 500);
      }
    }

    if (url.pathname === '/api/resolve-map-link' && request.method === 'POST') {
      try {
        const body = await request.json();
        const result = await handleResolveMapLink(body);
        return jsonResponse(result, 200);
      } catch (err) {
        return jsonResponse({ ok: false, error: err.message || 'Resolve error' }, 400);
      }
    }

    if (url.pathname === '/api/db' && request.method === 'POST') {
      try {
        const body = await request.json();
        const { action } = body;
        let result;
        if (action === 'select') result = await handleSelect(env.DB, body);
        else if (action === 'insert') result = await handleInsert(env.DB, body);
        else if (action === 'upsert') result = await handleUpsert(env.DB, body);
        else if (action === 'update') result = await handleUpdate(env.DB, body);
        else if (action === 'delete') result = await handleDelete(env.DB, body);
        else return jsonResponse({ data: null, error: { message: `Unknown action: ${action}` } }, 400);

        return jsonResponse(result, result.error ? 400 : 200);
      } catch (err) {
        return jsonResponse({ data: null, error: { message: err.message || 'Database error' } }, 500);
      }
    }

    return jsonResponse({ error: 'Not found' }, 404);
  },
};
