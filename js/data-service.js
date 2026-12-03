/**
 * Capa de acceso a datos para Economía Doméstica.
 * - Si hay credenciales de Supabase (config.js o localStorage), usa Supabase Auth + PostgreSQL (RLS).
 * - Si no hay credenciales todavía, funciona en Modo Demo local (localStorage) con los mismos catálogos
 *   de supabase_schema.sql para que puedas probar y diseñar sin bloqueos.
 */

const LS_SUPABASE_CREDS = "eco_domestica_supabase_creds_v1";
const LS_DEMO_DB = "eco_domestica_demo_db_v1";

function currentMonthPrefix() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function buildSeedDemoDb() {
  const ym = currentMonthPrefix();
  return {
    categorias: [
      { id_categoria: 1, user_id: null, nombre: "Supermercado", icono: "shopping-cart", color_hex: "#4A90E2" },
      { id_categoria: 2, user_id: null, nombre: "Suministros Hogar", icono: "zap", color_hex: "#F5A623" },
      { id_categoria: 3, user_id: null, nombre: "Ocio y Cafeterías", icono: "ticket", color_hex: "#E883A8" },
      { id_categoria: 4, user_id: null, nombre: "Restaurantes", icono: "utensils", color_hex: "#3F51B5" },
      { id_categoria: 5, user_id: null, nombre: "Salud y Bienestar", icono: "heart-pulse", color_hex: "#7ED321" },
      { id_categoria: 6, user_id: null, nombre: "Compras y Ropa", icono: "shopping-bag", color_hex: "#9B51E0" },
      { id_categoria: 7, user_id: null, nombre: "Vehículos", icono: "car", color_hex: "#D0021B" },
      { id_categoria: 8, user_id: null, nombre: "Transporte", icono: "bus", color_hex: "#7B241C" },
      { id_categoria: 9, user_id: null, nombre: "Vivienda y Fijos", icono: "home", color_hex: "#8B572A" },
      { id_categoria: 10, user_id: null, nombre: "Regalos y Otros", icono: "gift", color_hex: "#FF6F61" }
    ],
    subcategorias: [
      { id_subcategoria: 1, user_id: null, id_categoria: 1, nombre: "Supermercado" },
      { id_subcategoria: 2, user_id: null, id_categoria: 1, nombre: "Panadería / Frutería / Carnicería" },
      { id_subcategoria: 3, user_id: null, id_categoria: 2, nombre: "Luz" },
      { id_subcategoria: 4, user_id: null, id_categoria: 2, nombre: "Gas" },
      { id_subcategoria: 5, user_id: null, id_categoria: 2, nombre: "Agua" },
      { id_subcategoria: 6, user_id: null, id_categoria: 2, nombre: "Basuras" },
      { id_subcategoria: 7, user_id: null, id_categoria: 2, nombre: "Internet y Móvil" },
      { id_subcategoria: 8, user_id: null, id_categoria: 3, nombre: "Cafeterías y Desayunos" },
      { id_subcategoria: 9, user_id: null, id_categoria: 3, nombre: "Bares y Pubs" },
      { id_subcategoria: 10, user_id: null, id_categoria: 3, nombre: "Cine y Teatro" },
      { id_subcategoria: 11, user_id: null, id_categoria: 3, nombre: "Discotecas" },
      { id_subcategoria: 12, user_id: null, id_categoria: 4, nombre: "Restaurantes" },
      { id_subcategoria: 13, user_id: null, id_categoria: 4, nombre: "Comida a domicilio" },
      { id_subcategoria: 14, user_id: null, id_categoria: 5, nombre: "Farmacia" },
      { id_subcategoria: 15, user_id: null, id_categoria: 5, nombre: "Médicos / Dentista" },
      { id_subcategoria: 16, user_id: null, id_categoria: 5, nombre: "Gimnasio" },
      { id_subcategoria: 17, user_id: null, id_categoria: 6, nombre: "Ropa y Calzado" },
      { id_subcategoria: 18, user_id: null, id_categoria: 6, nombre: "Compras Internet" },
      { id_subcategoria: 19, user_id: null, id_categoria: 6, nombre: "Electrónica y Hogar" },
      { id_subcategoria: 20, user_id: null, id_categoria: 7, nombre: "Combustible" },
      { id_subcategoria: 21, user_id: null, id_categoria: 7, nombre: "Seguro Vehículo" },
      { id_subcategoria: 22, user_id: null, id_categoria: 7, nombre: "Impuesto Circulación" },
      { id_subcategoria: 23, user_id: null, id_categoria: 7, nombre: "Revisiones y Taller" },
      { id_subcategoria: 24, user_id: null, id_categoria: 8, nombre: "Autobús / Metro" },
      { id_subcategoria: 25, user_id: null, id_categoria: 8, nombre: "Tren / AVE" },
      { id_subcategoria: 26, user_id: null, id_categoria: 8, nombre: "Avión" },
      { id_subcategoria: 27, user_id: null, id_categoria: 8, nombre: "Taxi / VTC" },
      { id_subcategoria: 28, user_id: null, id_categoria: 9, nombre: "Alquiler / Hipoteca" },
      { id_subcategoria: 29, user_id: null, id_categoria: 9, nombre: "Comunidad" },
      { id_subcategoria: 30, user_id: null, id_categoria: 9, nombre: "Seguros e Impuestos" },
      { id_subcategoria: 31, user_id: null, id_categoria: 10, nombre: "Regalos" },
      { id_subcategoria: 32, user_id: null, id_categoria: 10, nombre: "Suscripciones" }
    ],
    metodos_pago: [
      { id_metodo: 1, user_id: null, nombre: "Tarjeta Débito" },
      { id_metodo: 2, user_id: null, nombre: "Tarjeta Crédito" },
      { id_metodo: 3, user_id: null, nombre: "Domiciliación Bancaria" },
      { id_metodo: 4, user_id: null, nombre: "Efectivo" },
      { id_metodo: 5, user_id: null, nombre: "Bizum" }
    ],
    fuentes_ingreso: [
      { id_fuente: 1, user_id: null, nombre: "Nómina / Salario" },
      { id_fuente: 2, user_id: null, nombre: "Pagas Extras" },
      { id_fuente: 3, user_id: null, nombre: "Ventas Segunda Mano" },
      { id_fuente: 4, user_id: null, nombre: "Reembolsos" },
      { id_fuente: 5, user_id: null, nombre: "Otros Ingresos" }
    ],
    comercios: [
      { id_comercio: 1, user_id: "demo-user", nombre: "Mercadona", tipo_ubicacion: "Físico", ciudad: "Madrid" },
      { id_comercio: 2, user_id: "demo-user", nombre: "Amazon", tipo_ubicacion: "Internet", ciudad: null },
      { id_comercio: 3, user_id: "demo-user", nombre: "Repsol", tipo_ubicacion: "Físico", ciudad: "Madrid" }
    ],
    vehiculos: [
      { id_vehiculo: 1, user_id: "demo-user", alias: "Coche Diario", matricula: "1234-ABC", modelo: "Seat Ibiza" }
    ],
    gastos: [
      {
        id_gasto: 1,
        user_id: "demo-user",
        fecha: `${ym}-02`,
        importe: 83.5,
        id_subcategoria: 1,
        id_comercio: 1,
        id_vehiculo: null,
        id_metodo: 1,
        es_gasto_fijo: false,
        descripcion: "Compra semanal",
        created_at: new Date().toISOString()
      },
      {
        id_gasto: 2,
        user_id: "demo-user",
        fecha: `${ym}-03`,
        importe: 38.0,
        id_subcategoria: 7,
        id_comercio: null,
        id_vehiculo: null,
        id_metodo: 3,
        es_gasto_fijo: true,
        descripcion: "Fibra y móvil",
        created_at: new Date().toISOString()
      },
      {
        id_gasto: 3,
        user_id: "demo-user",
        fecha: `${ym}-05`,
        importe: 35.0,
        id_subcategoria: 12,
        id_comercio: null,
        id_vehiculo: null,
        id_metodo: 5,
        es_gasto_fijo: false,
        descripcion: "Cena con amigos",
        created_at: new Date().toISOString()
      },
      {
        id_gasto: 4,
        user_id: "demo-user",
        fecha: `${ym}-06`,
        importe: 75.0,
        id_subcategoria: 16,
        id_comercio: null,
        id_vehiculo: null,
        id_metodo: 3,
        es_gasto_fijo: true,
        descripcion: "Cuota mensual gimnasio",
        created_at: new Date().toISOString()
      },
      {
        id_gasto: 5,
        user_id: "demo-user",
        fecha: `${ym}-07`,
        importe: 64.5,
        id_subcategoria: 20,
        id_comercio: 3,
        id_vehiculo: 1,
        id_metodo: 2,
        es_gasto_fijo: false,
        descripcion: "Depósito gasolina",
        created_at: new Date().toISOString()
      },
      {
        id_gasto: 6,
        user_id: "demo-user",
        fecha: `${ym}-08`,
        importe: 30.0,
        id_subcategoria: 24,
        id_comercio: null,
        id_vehiculo: null,
        id_metodo: 1,
        es_gasto_fijo: true,
        descripcion: "Abono transporte",
        created_at: new Date().toISOString()
      },
      {
        id_gasto: 7,
        user_id: "demo-user",
        fecha: `${ym}-09`,
        importe: 100.0,
        id_subcategoria: 31,
        id_comercio: 2,
        id_vehiculo: null,
        id_metodo: 2,
        es_gasto_fijo: false,
        descripcion: "Regalo cumpleaños",
        created_at: new Date().toISOString()
      }
    ],
    ingresos: [
      {
        id_ingreso: 1,
        user_id: "demo-user",
        fecha: `${ym}-01`,
        importe: 1500.0,
        id_fuente: 1,
        id_metodo: 3,
        es_ingreso_fijo: true,
        descripcion: "Nómina mensual",
        created_at: new Date().toISOString()
      }
    ]
  };
}

function loadDemoDb() {
  try {
    const raw = localStorage.getItem(LS_DEMO_DB);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore corrupted storage
  }
  const seed = buildSeedDemoDb();
  localStorage.setItem(LS_DEMO_DB, JSON.stringify(seed));
  return seed;
}

function saveDemoDb(db) {
  localStorage.setItem(LS_DEMO_DB, JSON.stringify(db));
}

function nextId(rows, key) {
  return rows.reduce((max, r) => Math.max(max, Number(r[key]) || 0), 0) + 1;
}

function computeMonthlySummaryFromLists(gastos, ingresos) {
  const byMonth = new Map();
  for (const i of ingresos) {
    const mes = String(i.fecha).slice(0, 7);
    if (!byMonth.has(mes)) byMonth.set(mes, { mes, ingresos: 0, gastos: 0 });
    byMonth.get(mes).ingresos += Number(i.importe) || 0;
  }
  for (const g of gastos) {
    const mes = String(g.fecha).slice(0, 7);
    if (!byMonth.has(mes)) byMonth.set(mes, { mes, ingresos: 0, gastos: 0 });
    byMonth.get(mes).gastos += Number(g.importe) || 0;
  }
  return Array.from(byMonth.values())
    .sort((a, b) => b.mes.localeCompare(a.mes))
    .map((row) => {
      const ahorro_neto = Number((row.ingresos - row.gastos).toFixed(2));
      const porcentaje_ahorro =
        row.ingresos > 0 ? Number(((ahorro_neto / row.ingresos) * 100).toFixed(2)) : null;
      return {
        mes: row.mes,
        ingresos: Number(row.ingresos.toFixed(2)),
        gastos: Number(row.gastos.toFixed(2)),
        ahorro_neto,
        porcentaje_ahorro
      };
    });
}

function normalizeSupabaseUrl(url) {
  return String(url || "")
    .trim()
    .replace(/\/rest\/v1\/?$/i, "")
    .replace(/\/+$/, "");
}

export function getSupabaseConfig() {
  const cfg = window.APP_CONFIG || {};
  if (cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY) {
    return {
      url: normalizeSupabaseUrl(cfg.SUPABASE_URL),
      anonKey: cfg.SUPABASE_ANON_KEY.trim(),
      source: "config.js"
    };
  }
  try {
    const saved = JSON.parse(localStorage.getItem(LS_SUPABASE_CREDS) || "null");
    if (saved && saved.url && saved.anonKey) {
      return {
        url: normalizeSupabaseUrl(saved.url),
        anonKey: saved.anonKey.trim(),
        source: "localStorage"
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveLocalSupabaseConfig(url, anonKey) {
  if (!url || !anonKey) {
    localStorage.removeItem(LS_SUPABASE_CREDS);
    return;
  }
  localStorage.setItem(
    LS_SUPABASE_CREDS,
    JSON.stringify({ url: normalizeSupabaseUrl(url), anonKey: anonKey.trim() })
  );
}

export function clearLocalSupabaseConfig() {
  localStorage.removeItem(LS_SUPABASE_CREDS);
}

export function resetDemoDatabase() {
  const seed = buildSeedDemoDb();
  saveDemoDb(seed);
  return seed;
}

class DataService {
  constructor() {
    this.supabase = null;
    this.mode = "demo"; // "supabase" | "demo"
    this.user = null;
  }

  async init() {
    const creds = getSupabaseConfig();
    if (!creds) {
      this.mode = "demo";
      this.supabase = null;
      this.user = { id: "demo-user", email: "modo-demo@local" };
      return { mode: this.mode, user: this.user };
    }

    const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
    this.supabase = createClient(creds.url, creds.anonKey);
    this.mode = "supabase";

    const { data, error } = await this.supabase.auth.getSession();
    if (error) throw error;
    this.user = data?.session?.user || null;
    return { mode: this.mode, user: this.user };
  }

  onAuthChange(callback) {
    if (!this.supabase) return () => { };
    const { data } = this.supabase.auth.onAuthStateChange((event, session) => {
      this.user = session?.user || null;
      callback(this.user, event);
    });
    return () => data.subscription.unsubscribe();
  }

  async resetPassword(email) {
    if (!this.supabase) throw new Error("Supabase no está configurado.");
    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    const { error } = await this.supabase.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw error;
  }

  async updatePassword(newPassword) {
    if (!this.supabase) throw new Error("Supabase no está configurado.");
    const { data, error } = await this.supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    this.user = data.user || this.user;
    return this.user;
  }

  async signIn(email, password) {
    if (!this.supabase) throw new Error("Supabase no está configurado.");
    const { data, error } = await this.supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    this.user = data.user;
    return data.user;
  }

  async signUp(email, password) {
    if (!this.supabase) throw new Error("Supabase no está configurado.");
    const { data, error } = await this.supabase.auth.signUp({ email, password });
    if (error) throw error;
    this.user = data.user || data.session?.user || null;
    return data;
  }

  async signOut() {
    if (!this.supabase) return;
    const { error } = await this.supabase.auth.signOut();
    if (error) throw error;
    this.user = null;
  }

  async fetchAllData() {
    if (this.mode === "demo") {
      const db = loadDemoDb();
      return {
        ...db,
        categorias: normalizeGlobalCategories(db.categorias),
        resumenMensual: computeMonthlySummaryFromLists(db.gastos, db.ingresos)
      };
    }

    if (!this.user) {
      return {
        categorias: [],
        subcategorias: [],
        metodos_pago: [],
        fuentes_ingreso: [],
        comercios: [],
        vehiculos: [],
        gastos: [],
        ingresos: [],
        resumenMensual: []
      };
    }

    const [
      catRes,
      subRes,
      metRes,
      fueRes,
      comRes,
      vehRes,
      gasRes,
      ingRes,
      resRes
    ] = await Promise.all([
      this.supabase.from("categorias").select("*").order("id_categoria", { ascending: true }),
      this.supabase.from("subcategorias").select("*").order("id_subcategoria", { ascending: true }),
      this.supabase.from("metodos_pago").select("*").order("id_metodo", { ascending: true }),
      this.supabase.from("fuentes_ingreso").select("*").order("id_fuente", { ascending: true }),
      this.supabase.from("comercios").select("*").order("nombre", { ascending: true }),
      this.supabase.from("vehiculos").select("*").order("alias", { ascending: true }),
      this.supabase.from("gastos").select("*").order("fecha", { ascending: false }).order("id_gasto", { ascending: false }),
      this.supabase.from("ingresos").select("*").order("fecha", { ascending: false }).order("id_ingreso", { ascending: false }),
      this.supabase.from("resumen_ahorro_mensual").select("*").order("mes", { ascending: false })
    ]);

    const errors = [catRes, subRes, metRes, fueRes, comRes, vehRes, gasRes, ingRes]
      .map((r) => r.error)
      .filter(Boolean);
    if (errors.length > 0) {
      console.error("Supabase fetchAllData error:", errors);
      throw new Error(errors[0].message);
    }

    const gastos = gasRes.data || [];
    const ingresos = ingRes.data || [];
    if (resRes.error) {
      console.warn("Vista resumen_ahorro_mensual fallback local:", resRes.error.message);
    }

    const categorias = normalizeGlobalCategories(catRes.data);

    return {
      categorias,
      subcategorias: subRes.data || [],
      metodos_pago: metRes.data || [],
      fuentes_ingreso: fueRes.data || [],
      comercios: comRes.data || [],
      vehiculos: vehRes.data || [],
      gastos,
      ingresos,
      resumenMensual: resRes.error
        ? computeMonthlySummaryFromLists(gastos, ingresos)
        : (resRes.data || [])
    };
  }

  async saveRecord(table, idKey, payload, existingId = null) {
    if (this.mode === "demo") {
      const db = loadDemoDb();
      const rows = db[table];
      let savedRow = null;
      if (existingId) {
        const idx = rows.findIndex((r) => r[idKey] === existingId);
        if (idx >= 0) {
          rows[idx] = { ...rows[idx], ...payload };
          savedRow = rows[idx];
        }
      } else {
        savedRow = {
          ...payload,
          [idKey]: nextId(rows, idKey),
          user_id: "demo-user",
          created_at: new Date().toISOString()
        };
        rows.push(savedRow);
      }
      saveDemoDb(db);
      return savedRow;
    }

    if (existingId) {
      const { data, error } = await this.supabase
        .from(table)
        .update(payload)
        .eq(idKey, existingId)
        .select();
      if (error) {
        console.error(`Supabase update error (${table}):`, error);
        throw error;
      }
      return data?.[0] || null;
    } else {
      const row = { ...payload, user_id: this.user.id };
      const { data, error } = await this.supabase.from(table).insert(row).select();
      if (error) {
        console.error(`Supabase insert error (${table}):`, error);
        throw error;
      }
      return data?.[0] || null;
    }
  }

  async deleteRecord(table, idKey, idValue) {
    if (this.mode === "demo") {
      const db = loadDemoDb();
      db[table] = db[table].filter((r) => r[idKey] !== idValue);
      saveDemoDb(db);
      return;
    }

    const { error } = await this.supabase.from(table).delete().eq(idKey, idValue);
    if (error) throw error;
  }
}

function normalizeGlobalCategories(list) {
  return (list || []).map((c) => {
    if (c.user_id !== null) return c;
    if (c.nombre === "Vehículo Propio") return { ...c, nombre: "Vehículos" };
    if (
      c.nombre === "Transporte" &&
      ["#50E3C2", "#0891B2", "#EA580C", "#EAB308", "#FACC15", "#F8E08E"].includes(
        c.color_hex?.toUpperCase()
      )
    ) {
      return { ...c, color_hex: "#7B241C" };
    }
    return c;
  });
}

export const dataService = new DataService();
