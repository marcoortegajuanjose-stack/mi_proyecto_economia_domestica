import { renderIcon, CATEGORY_ICON_OPTIONS } from "./icons.js?v=30";
import {
  dataService,
  getSupabaseConfig,
  saveLocalSupabaseConfig,
  clearLocalSupabaseConfig,
  resetDemoDatabase
} from "./data-service.js?v=30";

const APP_VERSION = "v30";

let deferredInstallPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
});

if ("serviceWorker" in navigator) {
  let swRefreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (swRefreshing) return;
    swRefreshing = true;
    window.location.reload();
  });
  navigator.serviceWorker
    .register("./sw.js", { updateViaCache: "none" })
    .then((reg) => reg.update().catch(() => {}))
    .catch(() => {});
}

const MONTHS_ES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
];

const TAB_LABELS = {
  accounts: "Cuentas",
  categories: "Categorías",
  transactions: "Movimientos",
  catalogs: "Gestión",
  overview: "Resumen"
};

const state = {
  tab: "categories", // accounts | categories | transactions | catalogs | overview
  catalogSubTab: "fijos", // fijos | categorias
  tabHistory: [],
  periodMode: "month", // month | year | all
  selectedMonth: currentYearMonth(),
  selectedMetodoId: "all", // "all" or numeric id_metodo
  txFilter: "all", // all | gastos | ingresos | fijos
  txEntityFilter: null, // { type: "categoria"|"metodo"|"comercio"|"vehiculo", id: number, label: string }
  txSearch: "",
  txAllHistory: false,
  authMode: "signin", // signin | signup | forgot
  passwordRecovery: false,
  loading: true,
  lastError: null,
  data: {
    categorias: [],
    subcategorias: [],
    metodos_pago: [],
    fuentes_ingreso: [],
    comercios: [],
    vehiculos: [],
    gastos: [],
    ingresos: [],
    resumenMensual: []
  }
};

function currentYearMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const LS_CURRENCY = "eco_domestica_currency_v1";

function getPreferredCurrency() {
  const saved = localStorage.getItem(LS_CURRENCY);
  if (saved) return saved;
  return window.APP_CONFIG?.CURRENCY_SYMBOL || "€";
}

function formatMoney(amount, decimals = 2) {
  const cfg = window.APP_CONFIG || {};
  const symbol = getPreferredCurrency();
  const locale = cfg.LOCALE || "es-ES";
  const num = Number(amount) || 0;
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(num);
  return `${formatted} ${symbol}`;
}

function formatMoneyCompact(amount) {
  const num = Number(amount) || 0;
  const isWhole = Math.abs(num - Math.round(num)) < 0.005;
  return formatMoney(num, isWhole ? 0 : 2);
}

function formatMonthLabel(ym) {
  const [y, m] = ym.split("-").map(Number);
  return `${MONTHS_ES[(m || 1) - 1]} ${y}`;
}

function shiftMonth(ym, delta) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function hexToRgba(hex, alpha) {
  const clean = String(hex || "#9327b4").replace("#", "");
  if (clean.length !== 6) return `rgba(147, 39, 180, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function showToast(message, type = "info") {
  const root = document.getElementById("toast-root");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.innerHTML = `<span>${escapeHtml(message)}</span>`;
  root.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, type === "error" ? 8000 : 3400);
}

function closeModal() {
  document.getElementById("modal-root").innerHTML = "";
}

function openModal(title, bodyHtml, onMount) {
  const root = document.getElementById("modal-root");
  root.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3 class="modal-title">${title}</h3>
          <button type="button" class="icon-mini-btn" id="modal-close-btn" aria-label="Cerrar">
            ${renderIcon("x", 18)}
          </button>
        </div>
        ${bodyHtml}
      </div>
    </div>
  `;
  document.getElementById("modal-close-btn").addEventListener("click", closeModal);
  document.getElementById("modal-backdrop").addEventListener("click", (e) => {
    if (e.target.id === "modal-backdrop") closeModal();
  });
  if (onMount) onMount();
}

/* ============================================================================
 * SELECTORES Y CÁLCULOS SOBRE LOS DATOS
 * ============================================================================ */

function buildLookupMaps() {
  const catMap = new Map(state.data.categorias.map((c) => [Number(c.id_categoria), c]));
  const subMap = new Map(state.data.subcategorias.map((s) => [Number(s.id_subcategoria), s]));
  const metMap = new Map(state.data.metodos_pago.map((m) => [Number(m.id_metodo), m]));
  const fueMap = new Map(state.data.fuentes_ingreso.map((f) => [Number(f.id_fuente), f]));
  const comMap = new Map(state.data.comercios.map((c) => [Number(c.id_comercio), c]));
  const vehMap = new Map(state.data.vehiculos.map((v) => [Number(v.id_vehiculo), v]));
  return { catMap, subMap, metMap, fueMap, comMap, vehMap };
}

function filterByMetodo(items) {
  if (state.selectedMetodoId === "all") return items;
  const id = Number(state.selectedMetodoId);
  return items.filter((item) => Number(item.id_metodo) === id);
}

function getPeriodPrefix() {
  if (state.periodMode === "month") return state.selectedMonth;
  if (state.periodMode === "year") return state.selectedMonth.slice(0, 4);
  return "";
}

function getPeriodLabel() {
  if (state.periodMode === "month") return formatMonthLabel(state.selectedMonth);
  if (state.periodMode === "year") return `Año ${state.selectedMonth.slice(0, 4)}`;
  return "Todo el historial";
}

function getMonthRecords() {
  const prefix = getPeriodPrefix();
  const gastos = filterByMetodo(state.data.gastos).filter((g) =>
    prefix ? String(g.fecha).startsWith(prefix) : true
  );
  const ingresos = filterByMetodo(state.data.ingresos).filter((i) =>
    prefix ? String(i.fecha).startsWith(prefix) : true
  );
  return { gastos, ingresos };
}

function getTotalAccountBalance() {
  const { gastos, ingresos } = getMonthRecords();
  const totalIn = ingresos.reduce((s, r) => s + Number(r.importe || 0), 0);
  const totalOut = gastos.reduce((s, r) => s + Number(r.importe || 0), 0);
  return totalIn - totalOut;
}

function getCategoryStatsForMonth(gastosMonth, subMap) {
  const stats = new Map();
  for (const c of state.data.categorias) {
    stats.set(Number(c.id_categoria), { total: 0, count: 0, fixedTotal: 0 });
  }
  for (const g of gastosMonth) {
    const sub = subMap.get(Number(g.id_subcategoria));
    if (!sub) continue;
    const catId = Number(sub.id_categoria);
    const entry = stats.get(catId) || { total: 0, count: 0, fixedTotal: 0 };
    const imp = Number(g.importe) || 0;
    entry.total += imp;
    entry.count += 1;
    if (g.es_gasto_fijo) entry.fixedTotal += imp;
    stats.set(catId, entry);
  }
  return stats;
}

/* ============================================================================
 * CARGA DE DATOS Y ARRANQUE
 * ============================================================================ */

async function refreshData() {
  state.loading = true;
  state.lastError = null;
  render();
  try {
    state.data = await dataService.fetchAllData();
  } catch (err) {
    state.lastError = `Error cargando datos: ${err.message}`;
    showToast(state.lastError, "error");
  } finally {
    state.loading = false;
    render();
  }
}

async function boot() {
  try {
    const isRecoveryHash = window.location.hash.includes("type=recovery");
    await dataService.init();
    if (isRecoveryHash && dataService.user) {
      state.passwordRecovery = true;
    }
    dataService.onAuthChange(async (user, event) => {
      if (event === "PASSWORD_RECOVERY") {
        state.passwordRecovery = true;
        state.loading = false;
        render();
        return;
      }
      if (user) {
        await refreshData();
      } else {
        state.passwordRecovery = false;
        state.loading = false;
        render();
      }
    });
    if (state.passwordRecovery) {
      state.loading = false;
      render();
    } else if (dataService.mode === "demo" || dataService.user) {
      await refreshData();
    } else {
      state.loading = false;
      render();
    }
  } catch (err) {
    state.loading = false;
    showToast(`Error iniciando aplicación: ${err.message}`, "error");
    render();
  }
}

/* ============================================================================
 * RENDER PRINCIPAL
 * ============================================================================ */

function render() {
  const app = document.getElementById("app");
  if (state.loading) {
    app.innerHTML = `
      <div class="boot-loader">
        <div class="spinner"></div>
        <p>Sincronizando datos...</p>
      </div>
    `;
    return;
  }

  // Si el usuario viene de un enlace de recuperación de contraseña
  if (dataService.mode === "supabase" && state.passwordRecovery && dataService.user) {
    app.innerHTML = renderRecoveryScreen();
    bindRecoveryScreen();
    return;
  }

  // Si Supabase está configurado pero el usuario no inició sesión, mostrar Auth
  if (dataService.mode === "supabase" && !dataService.user) {
    app.innerHTML = renderAuthScreen();
    bindAuthScreen();
    return;
  }

  const balance = getTotalAccountBalance();
  const isDemo = dataService.mode === "demo";

  app.innerHTML = `
    <header class="top-header">
      <div class="header-bar">
        <button class="header-icon-btn" id="btn-profile" title="Cuenta y sesión">
          ${renderIcon("user", 19)}
          <span class="status-dot ${isDemo ? "demo" : "online"}"></span>
        </button>

        <div class="account-summary">
          <div class="account-select-wrap">
            <select id="account-filter-select" class="account-select" aria-label="Filtrar por método de pago">
              <option value="all" ${state.selectedMetodoId === "all" ? "selected" : ""}>Todas las cuentas</option>
              ${state.data.metodos_pago
      .map(
        (m) =>
          `<option value="${m.id_metodo}" ${String(state.selectedMetodoId) === String(m.id_metodo) ? "selected" : ""
          }>${escapeHtml(m.nombre)}</option>`
      )
      .join("")}
            </select>
            ${renderIcon("chevron-down", 14)}
          </div>
          <div class="balance-amount">${formatMoney(balance)}</div>
          <div class="balance-caption">
            ${state.periodMode === "all" ? "Saldo acumulado total" : `Balance · ${escapeHtml(getPeriodLabel())}`}
          </div>
        </div>

        <button class="header-icon-btn" id="btn-user-settings" title="Ajustes y utilidades">
          ${renderIcon("sliders", 19)}
        </button>
      </div>

      ${state.periodMode === "all"
      ? `<div class="month-row">
              <span class="month-pill" style="cursor:default;">
                ${renderIcon("calendar", 14)}
                <span>Todo el historial</span>
              </span>
            </div>`
      : `<div class="month-row">
              <button class="month-nav-btn" id="btn-prev-month" aria-label="${state.periodMode === "year" ? "Año anterior" : "Mes anterior"}">
                ${renderIcon("chevron-left", 16)}
              </button>
              <button class="month-pill" id="btn-pick-month" title="Cambiar fecha">
                ${renderIcon("calendar", 14)}
                <span>${escapeHtml(getPeriodLabel())}</span>
                ${renderIcon("chevron-down", 13)}
              </button>
              <button class="month-nav-btn" id="btn-next-month" aria-label="${state.periodMode === "year" ? "Año siguiente" : "Mes siguiente"}">
                ${renderIcon("chevron-right", 16)}
              </button>
            </div>`
    }

      <div class="period-switch" role="group" aria-label="Plazo de tiempo">
        <button type="button" class="period-chip ${state.periodMode === "month" ? "active" : ""}" data-period-mode="month">Mes</button>
        <button type="button" class="period-chip ${state.periodMode === "year" ? "active" : ""}" data-period-mode="year">Año</button>
        <button type="button" class="period-chip ${state.periodMode === "all" ? "active" : ""}" data-period-mode="all">Total</button>
      </div>
    </header>

    ${isDemo
      ? `<div class="mode-banner">
            <span><strong>Modo Demo local:</strong> datos guardados en tu navegador.</span>
            <button type="button" class="mode-banner-btn" id="btn-connect-banner">Conectar Supabase</button>
          </div>`
      : ""
    }

    ${state.lastError
      ? `<div class="mode-banner" style="background:#fee2e2; border-color:#fca5a5; color:#991b1b;">
            <span><strong>Aviso:</strong> ${escapeHtml(state.lastError)}</span>
          </div>`
      : ""
    }

    <main class="main-content" id="main-content">
      ${state.tab !== "categories"
      ? `<div class="back-bar">
              <button type="button" class="back-btn" id="btn-go-back">
                ${renderIcon("arrow-left", 15)}
                <span>Volver${state.tabHistory.length
        ? ` a ${escapeHtml(TAB_LABELS[state.tabHistory[state.tabHistory.length - 1].tab] || "Categorías")}`
        : " a Categorías"
      }</span>
              </button>
            </div>`
      : ""
    }
      ${renderActiveTab()}
    </main>

    <nav class="bottom-nav" aria-label="Navegación principal">
      ${renderNavItem("accounts", "wallet", "Cuentas")}
      ${renderNavItem("categories", "pie-chart", "Categorías")}
      ${renderNavItem("transactions", "receipt", "Movimientos")}
      ${renderNavItem("catalogs", "gauge", "Gestión")}
      ${renderNavItem("overview", "trending-up", "Resumen")}
    </nav>
  `;

  bindGlobalHeaderAndNav();
  bindActiveTabEvents();
}

function renderNavItem(id, icon, label) {
  return `
    <button class="nav-item ${state.tab === id ? "active" : ""}" data-tab="${id}">
      ${renderIcon(icon, 20)}
      <span>${label}</span>
    </button>
  `;
}

function renderActiveTab() {
  switch (state.tab) {
    case "accounts":
      return renderAccountsTab();
    case "categories":
      return renderCategoriesTab();
    case "transactions":
      return renderTransactionsTab();
    case "catalogs":
      return renderCatalogsTab();
    case "overview":
      return renderOverviewTab();
    default:
      return renderCategoriesTab();
  }
}

/* ============================================================================
 * PANTALLA DE LOGIN / REGISTRO (SUPABASE AUTH)
 * ============================================================================ */

function renderAuthScreen() {
  const isSignUp = state.authMode === "signup";
  const isForgot = state.authMode === "forgot";
  const hasStaticConfig = getSupabaseConfig()?.source === "config.js";
  return `
    <header class="top-header" style="padding: 28px 20px 26px; text-align: center;">
      <div style="display:inline-flex; padding:12px; border-radius:50%; background:rgba(255,255,255,0.16); margin-bottom:10px;">
        ${renderIcon("pie-chart", 28)}
      </div>
      <h1 style="margin:0; font-size:1.35rem; font-weight:800;">Economía Doméstica</h1>
      <p style="margin:6px 0 0; font-size:0.84rem; opacity:0.9;">
        Cada usuario gestiona sus propios gastos e ingresos de forma privada.
      </p>
    </header>

    <main class="main-content" style="padding: 22px 18px;">
      ${isForgot
      ? `
            <h2 class="section-title" style="margin-bottom:8px;">Recuperar contraseña</h2>
            <p class="helper-note" style="margin-top:0; margin-bottom:14px;">
              Escribe tu correo y te enviaremos un enlace para elegir una contraseña nueva.
            </p>
            <form id="forgot-form">
              <div class="form-group">
                <label class="form-label" for="forgot-email">Correo electrónico</label>
                <input id="forgot-email" type="email" class="form-input" placeholder="tu@correo.com" required />
              </div>
              <button type="submit" class="btn-primary" id="forgot-submit-btn">
                Enviar enlace de recuperación
              </button>
              <button type="button" class="btn-secondary" id="btn-back-signin" style="margin-top:8px;">
                Volver a iniciar sesión
              </button>
            </form>
          `
      : `
            <div class="auth-tabs">
              <button type="button" class="auth-tab ${!isSignUp ? "active" : ""}" id="tab-signin">Iniciar sesión</button>
              <button type="button" class="auth-tab ${isSignUp ? "active" : ""}" id="tab-signup">Crear cuenta</button>
            </div>

            <form id="auth-form">
              <div class="form-group">
                <label class="form-label" for="auth-email">Correo electrónico</label>
                <input id="auth-email" type="email" class="form-input" placeholder="tu@correo.com" required />
              </div>
              <div class="form-group">
                <label class="form-label" for="auth-password">Contraseña</label>
                <input id="auth-password" type="password" class="form-input" placeholder="Mínimo 6 caracteres" minlength="6" required />
              </div>
              <button type="submit" class="btn-primary" id="auth-submit-btn">
                ${isSignUp ? "Registrarse" : "Entrar a mi cuenta"}
              </button>
              ${!isSignUp
        ? `<div style="text-align:center; margin-top:10px;">
                      <button type="button" id="btn-forgot-password" style="color:var(--purple-dark); font-size:0.82rem; font-weight:600; text-decoration:underline;">
                        ¿Olvidaste tu contraseña?
                      </button>
                    </div>`
        : ""
      }
            </form>
          `
    }

      ${!hasStaticConfig
      ? `<div class="divider"></div>
             <button type="button" class="btn-secondary" id="btn-auth-config">
               Configurar conexión Supabase / Usar Modo Demo
             </button>`
      : ""
    }
      <p class="helper-note" style="margin-top:14px;">
        Tus datos son privados por cuenta: solo tú puedes ver tus gastos e ingresos.
      </p>
    </main>
  `;
}

function renderRecoveryScreen() {
  return `
    <header class="top-header" style="padding: 28px 20px 26px; text-align: center;">
      <div style="display:inline-flex; padding:12px; border-radius:50%; background:rgba(255,255,255,0.16); margin-bottom:10px;">
        ${renderIcon("user", 28)}
      </div>
      <h1 style="margin:0; font-size:1.35rem; font-weight:800;">Nueva contraseña</h1>
      <p style="margin:6px 0 0; font-size:0.84rem; opacity:0.9;">
        Cuenta: ${escapeHtml(dataService.user?.email || "")}
      </p>
    </header>

    <main class="main-content" style="padding: 22px 18px;">
      <form id="recovery-form">
        <div class="form-group">
          <label class="form-label" for="rec-pass-1">Nueva contraseña</label>
          <input id="rec-pass-1" type="password" class="form-input" placeholder="Mínimo 6 caracteres" minlength="6" required autofocus />
        </div>
        <div class="form-group">
          <label class="form-label" for="rec-pass-2">Repetir contraseña</label>
          <input id="rec-pass-2" type="password" class="form-input" placeholder="Repite la contraseña" minlength="6" required />
        </div>
        <button type="submit" class="btn-primary" id="rec-submit-btn">Guardar nueva contraseña</button>
        <button type="button" class="btn-secondary" id="rec-cancel-btn" style="margin-top:8px;">Cancelar y volver</button>
      </form>
    </main>
  `;
}

function bindRecoveryScreen() {
  document.getElementById("rec-cancel-btn")?.addEventListener("click", async () => {
    state.passwordRecovery = false;
    window.history.replaceState({}, document.title, window.location.pathname);
    await refreshData();
  });

  document.getElementById("recovery-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const p1 = document.getElementById("rec-pass-1").value;
    const p2 = document.getElementById("rec-pass-2").value;
    if (p1 !== p2) {
      showToast("Las contraseñas no coinciden", "error");
      return;
    }
    const btn = document.getElementById("rec-submit-btn");
    btn.disabled = true;
    try {
      await dataService.updatePassword(p1);
      state.passwordRecovery = false;
      window.history.replaceState({}, document.title, window.location.pathname);
      showToast("¡Contraseña actualizada correctamente!", "success");
      await refreshData();
    } catch (err) {
      showToast(err.message || "No se pudo actualizar la contraseña", "error");
      btn.disabled = false;
    }
  });
}

function bindAuthScreen() {
  document.getElementById("tab-signin")?.addEventListener("click", () => {
    state.authMode = "signin";
    render();
  });
  document.getElementById("tab-signup")?.addEventListener("click", () => {
    state.authMode = "signup";
    render();
  });
  document.getElementById("btn-forgot-password")?.addEventListener("click", () => {
    state.authMode = "forgot";
    render();
  });
  document.getElementById("btn-back-signin")?.addEventListener("click", () => {
    state.authMode = "signin";
    render();
  });
  document.getElementById("btn-auth-config")?.addEventListener("click", openSupabaseConfigModal);

  document.getElementById("forgot-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("forgot-email").value.trim();
    const btn = document.getElementById("forgot-submit-btn");
    btn.disabled = true;
    try {
      await dataService.resetPassword(email);
      showToast("Enlace enviado. Revisa tu correo (y carpeta spam).", "success");
      state.authMode = "signin";
      render();
    } catch (err) {
      showToast(err.message || "No se pudo enviar el correo de recuperación", "error");
      btn.disabled = false;
    }
  });

  document.getElementById("auth-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("auth-email").value.trim();
    const password = document.getElementById("auth-password").value;
    const btn = document.getElementById("auth-submit-btn");
    btn.disabled = true;
    try {
      if (state.authMode === "signup") {
        const res = await dataService.signUp(email, password);
        if (res.session) {
          showToast("¡Cuenta creada! Bienvenido.", "success");
          await refreshData();
        } else {
          showToast("Cuenta creada. Revisa tu email para confirmar e iniciar sesión.", "success");
          state.authMode = "signin";
          render();
        }
      } else {
        await dataService.signIn(email, password);
        showToast("Sesión iniciada correctamente", "success");
        await refreshData();
      }
    } catch (err) {
      showToast(err.message || "Error de autenticación", "error");
    } finally {
      btn.disabled = false;
    }
  });
}

/* ============================================================================
 * TAB 2 (PRINCIPAL): CATEGORÍAS + GRÁFICO ANILLO (DISEÑO DE LA IMAGEN)
 * ============================================================================ */

function renderDonutSvg(categories, statsMap, totalExpenses) {
  const radius = 66;
  const strokeWidth = 14;
  const circumference = 2 * Math.PI * radius;

  if (totalExpenses <= 0) {
    return `
      <svg class="donut-svg" viewBox="0 0 160 160" aria-hidden="true">
        <circle cx="80" cy="80" r="${radius}" fill="none" stroke="#eceff5" stroke-width="${strokeWidth}" />
      </svg>
    `;
  }

  let offset = 0;
  const segments = categories
    .map((cat) => {
      const total = statsMap.get(cat.id_categoria)?.total || 0;
      if (total <= 0) return "";
      const ratio = total / totalExpenses;
      const rawLength = ratio * circumference;
      const gap = categories.filter((c) => (statsMap.get(c.id_categoria)?.total || 0) > 0).length > 1 ? 2.5 : 0;
      const segLength = Math.max(2, rawLength - gap);
      const circle = `
        <circle
          cx="80"
          cy="80"
          r="${radius}"
          fill="none"
          stroke="${escapeHtml(cat.color_hex)}"
          stroke-width="${strokeWidth}"
          stroke-dasharray="${segLength} ${circumference}"
          stroke-dashoffset="${-offset}"
          stroke-linecap="butt"
        />
      `;
      offset += rawLength;
      return circle;
    })
    .join("");

  return `
    <svg class="donut-svg" viewBox="0 0 160 160" aria-label="Distribución de gastos por categoría">
      <circle cx="80" cy="80" r="${radius}" fill="none" stroke="#f3f4f8" stroke-width="${strokeWidth}" />
      ${segments}
    </svg>
  `;
}

function renderCategoryTile(cat, stats) {
  const spent = stats?.total || 0;
  const count = stats?.count || 0;
  const isActive = spent > 0;
  const bgStyle = isActive
    ? `background: ${escapeHtml(cat.color_hex)};`
    : `background: ${hexToRgba(cat.color_hex, 0.12)}; color: ${escapeHtml(cat.color_hex)}; border-color: ${hexToRgba(cat.color_hex, 0.22)};`;

  return `
    <button type="button" class="cat-tile ${isActive ? "active" : "inactive"}" data-cat-id="${cat.id_categoria}">
      <span class="cat-name" title="${escapeHtml(cat.nombre)}">${escapeHtml(cat.nombre)}</span>
      <span class="cat-sub-metric">${count > 0 ? `${count} mov.` : "0 mov."}</span>
      <span class="cat-circle ${isActive ? "active" : "inactive"}" style="${bgStyle}">
        ${renderIcon(cat.icono, 22)}
      </span>
      <span class="cat-amount" style="${isActive ? `color:${escapeHtml(cat.color_hex)}` : ""}">
        ${formatMoneyCompact(spent)}
      </span>
    </button>
  `;
}

function renderCategoriesTab() {
  const { subMap } = buildLookupMaps();
  const { gastos, ingresos } = getMonthRecords();
  const statsMap = getCategoryStatsForMonth(gastos, subMap);

  const totalExpenses = gastos.reduce((s, g) => s + Number(g.importe || 0), 0);
  const totalIncomes = ingresos.reduce((s, i) => s + Number(i.importe || 0), 0);

  const allCats = state.data.categorias;
  const firstTen = allCats.slice(0, 10);
  const extraCats = allCats.slice(10);
  const extraTotal = extraCats.reduce((s, c) => s + (statsMap.get(Number(c.id_categoria))?.total || 0), 0);

  const otherMonthsHint =
    totalExpenses === 0 && totalIncomes === 0 && (state.data.gastos.length > 0 || state.data.ingresos.length > 0)
      ? `<p class="helper-note" style="text-align:center; margin-top:10px;">
          Tienes ${state.data.gastos.length} gastos y ${state.data.ingresos.length} ingresos registrados en otros meses o cuentas. Revisa la pestaña <strong>Movimientos</strong>.
        </p>`
      : "";

  // Construimos los primeros 4 arriba, luego el Donut central, luego el resto alrededor
  const topFour = firstTen.slice(0, 4).map((c) => renderCategoryTile(c, statsMap.get(Number(c.id_categoria)))).join("");
  const aroundAndBottom = firstTen.slice(4).map((c) => renderCategoryTile(c, statsMap.get(Number(c.id_categoria)))).join("");

  const slot11 = `
      <button type="button" class="cat-tile inactive" id="tile-add-income">
        <span class="cat-name">Ingresar</span>
        <span class="cat-sub-metric">${ingresos.length} mov.</span>
        <span class="cat-circle inactive" style="background: rgba(39,168,154,0.12); color: #27a89a;">
          ${renderIcon("plus", 22)}
        </span>
        <span class="cat-amount" style="color:#27a89a;">+${formatMoneyCompact(totalIncomes)}</span>
      </button>
    `;

  const slot12More = `
    <button type="button" class="cat-tile inactive" id="tile-more-categories">
      <span class="cat-name">${extraCats.length > 0 ? `Más (${extraCats.length})` : "Más..."}</span>
      <span class="cat-sub-metric">Categorías</span>
      <span class="cat-circle more-btn">
        ${renderIcon("chevron-down", 22)}
      </span>
      <span class="cat-amount">${formatMoneyCompact(extraTotal)}</span>
    </button>
  `;

  return `
    <section class="categories-stage">
      ${topFour}

      <div class="donut-slot">
        <div class="donut-wrapper">
          ${renderDonutSvg(allCats, statsMap, totalExpenses)}
          <div class="donut-center">
            <span class="donut-label">Gastos</span>
            <button type="button" class="donut-expenses" id="donut-add-expense" title="Añadir gasto">
              ${formatMoneyCompact(totalExpenses)}
            </button>
            <button type="button" class="donut-income" id="donut-add-income" title="Añadir ingreso">
              ${formatMoneyCompact(totalIncomes)}
            </button>
          </div>
        </div>
      </div>

      ${aroundAndBottom}
      ${slot11}
      ${slot12More}
    </section>

    <div class="quick-actions-row">
      <button type="button" class="quick-btn expense" id="quick-add-expense">
        ${renderIcon("plus", 18)}
        <span>Nuevo gasto</span>
      </button>
      <button type="button" class="quick-btn income" id="quick-add-income">
        ${renderIcon("plus", 18)}
        <span>Nuevo ingreso</span>
      </button>
    </div>
    ${otherMonthsHint}
  `;
}

/* ============================================================================
 * TAB 1: CUENTAS (MÉTODOS DE PAGO), COMERCIOS Y VEHÍCULOS
 * ============================================================================ */

function renderAccountsTab() {
  const { gastos: periodGastos, ingresos: periodIngresos } = getMonthRecords();
  const periodLabel = getPeriodLabel();

  const metodosHtml = state.data.metodos_pago
    .map((m) => {
      const mId = Number(m.id_metodo);
      const ing = periodIngresos
        .filter((i) => Number(i.id_metodo) === mId)
        .reduce((s, i) => s + Number(i.importe || 0), 0);
      const gas = periodGastos
        .filter((g) => Number(g.id_metodo) === mId)
        .reduce((s, g) => s + Number(g.importe || 0), 0);
      const saldo = ing - gas;
      const isOwned = m.user_id !== null;
      return `
        <div class="tx-item">
          <button type="button" data-open-entity-type="metodo" data-open-entity-id="${m.id_metodo}" data-open-entity-label="${escapeHtml(m.nombre)}" style="display:flex; align-items:center; gap:11px; flex:1; min-width:0; text-align:left;">
            <span class="tx-icon" style="background: var(--purple-main);">${renderIcon("wallet", 18)}</span>
            <span class="tx-body">
              <span class="tx-title">
                <span>${escapeHtml(m.nombre)}</span>
                ${!isOwned ? `<span class="badge-global">Base</span>` : ""}
              </span>
              <span class="tx-meta">Ingresos: ${formatMoneyCompact(ing)} · Gastos: ${formatMoneyCompact(gas)}</span>
            </span>
            <span class="tx-right">
              <span class="tx-amount ${saldo >= 0 ? "income" : "expense"}">${formatMoney(saldo)}</span>
              <span class="tx-meta">Ver mov. ›</span>
            </span>
          </button>
          ${isOwned
          ? `<div class="tx-actions">
                  <button class="icon-mini-btn danger" data-del-table="metodos_pago" data-del-key="id_metodo" data-del-id="${m.id_metodo}" title="Eliminar">${renderIcon("trash", 14)}</button>
                </div>`
          : ""
        }
        </div>
      `;
    })
    .join("");

  const comerciosHtml = state.data.comercios.length
    ? state.data.comercios
      .map((c) => {
        const cId = Number(c.id_comercio);
        const items = periodGastos.filter((g) => Number(g.id_comercio) === cId);
        const spent = items.reduce((s, g) => s + Number(g.importe || 0), 0);
        return `
            <div class="tx-item">
              <button type="button" data-open-entity-type="comercio" data-open-entity-id="${c.id_comercio}" data-open-entity-label="${escapeHtml(c.nombre)}" style="display:flex; align-items:center; gap:11px; flex:1; min-width:0; text-align:left;">
                <span class="tx-icon" style="background: #4A90E2;">${renderIcon("store", 18)}</span>
                <span class="tx-body">
                  <span class="tx-title">${escapeHtml(c.nombre)}</span>
                  <span class="tx-meta">${escapeHtml(c.tipo_ubicacion || "Físico")}${c.ciudad ? ` · ${escapeHtml(c.ciudad)}` : ""} · ${items.length} mov.</span>
                </span>
                <span class="tx-right">
                  <span class="tx-amount expense">${formatMoneyCompact(spent)}</span>
                  <span class="tx-meta">Ver ›</span>
                </span>
              </button>
              <div class="tx-actions">
                <button class="icon-mini-btn danger" data-del-table="comercios" data-del-key="id_comercio" data-del-id="${c.id_comercio}" title="Eliminar">${renderIcon("trash", 14)}</button>
              </div>
            </div>
          `;
      })
      .join("")
    : `<div class="empty-state">No has añadido lugares aún (opcional al registrar gastos).</div>`;

  const vehiculosHtml = state.data.vehiculos.length
    ? state.data.vehiculos
      .map((v) => {
        const vId = Number(v.id_vehiculo);
        const items = periodGastos.filter((g) => Number(g.id_vehiculo) === vId);
        const spent = items.reduce((s, g) => s + Number(g.importe || 0), 0);
        return `
            <div class="tx-item">
              <button type="button" data-open-entity-type="vehiculo" data-open-entity-id="${v.id_vehiculo}" data-open-entity-label="${escapeHtml(v.alias)}" style="display:flex; align-items:center; gap:11px; flex:1; min-width:0; text-align:left;">
                <span class="tx-icon" style="background: #D0021B;">${renderIcon("car", 18)}</span>
                <span class="tx-body">
                  <span class="tx-title">${escapeHtml(v.alias)}</span>
                  <span class="tx-meta">${escapeHtml(v.modelo || "Sin modelo")}${v.matricula ? ` · ${escapeHtml(v.matricula)}` : ""} · ${items.length} mov.</span>
                </span>
                <span class="tx-right">
                  <span class="tx-amount expense">${formatMoneyCompact(spent)}</span>
                  <span class="tx-meta">Ver ›</span>
                </span>
              </button>
              <div class="tx-actions">
                <button class="icon-mini-btn danger" data-del-table="vehiculos" data-del-key="id_vehiculo" data-del-id="${v.id_vehiculo}" title="Eliminar">${renderIcon("trash", 14)}</button>
              </div>
            </div>
          `;
      })
      .join("")
    : `<div class="empty-state">No has registrado vehículos todavía.</div>`;

  return `
    <p class="helper-note" style="margin:0 0 10px;">
      Mostrando importes de <strong>${escapeHtml(periodLabel)}</strong>. Toca cualquier cuenta, lugar o vehículo para ver sus movimientos y consultar otros plazos.
    </p>
    <div class="section-header">
      <h2 class="section-title">Métodos de pago / Cuentas</h2>
      <button class="chip-btn primary" id="btn-add-metodo">${renderIcon("plus", 14)} Añadir</button>
    </div>
    <div class="tx-list">${metodosHtml}</div>

    <div class="divider"></div>
    <div class="section-header">
      <h2 class="section-title">Lugares y establecimientos</h2>
      <button class="chip-btn" id="btn-add-comercio">${renderIcon("plus", 14)} Añadir</button>
    </div>
    <div class="tx-list">${comerciosHtml}</div>

    <div class="divider"></div>
    <div class="section-header">
      <h2 class="section-title">Vehículos</h2>
      <button class="chip-btn" id="btn-add-vehiculo">${renderIcon("plus", 14)} Añadir</button>
    </div>
    <div class="tx-list">${vehiculosHtml}</div>
  `;
}

/* ============================================================================
 * TAB 3: MOVIMIENTOS (GASTOS + INGRESOS)
 * ============================================================================ */

function renderTransactionsTab() {
  const { catMap, subMap, metMap, fueMap, comMap, vehMap } = buildLookupMaps();

  const txPrefix =
    state.txAllHistory || state.periodMode === "all"
      ? ""
      : state.periodMode === "year"
        ? state.selectedMonth.slice(0, 4)
        : state.selectedMonth;

  const sourceGastos = txPrefix
    ? filterByMetodo(state.data.gastos).filter((g) => String(g.fecha).startsWith(txPrefix))
    : filterByMetodo(state.data.gastos);

  const sourceIngresos = txPrefix
    ? filterByMetodo(state.data.ingresos).filter((i) => String(i.fecha).startsWith(txPrefix))
    : filterByMetodo(state.data.ingresos);

  const ef = state.txEntityFilter;
  const includeIngresos = !ef || ef.type === "metodo";

  let combined = [];

  for (const g of sourceGastos) {
    const sub = subMap.get(Number(g.id_subcategoria));
    const cat = sub ? catMap.get(Number(sub.id_categoria)) : null;
    if (ef) {
      if (ef.type === "categoria" && (!cat || Number(cat.id_categoria) !== Number(ef.id))) continue;
      if (ef.type === "metodo" && Number(g.id_metodo) !== Number(ef.id)) continue;
      if (ef.type === "comercio" && Number(g.id_comercio) !== Number(ef.id)) continue;
      if (ef.type === "vehiculo" && Number(g.id_vehiculo) !== Number(ef.id)) continue;
    }
    const metodo = metMap.get(Number(g.id_metodo));
    const comercio = g.id_comercio ? comMap.get(Number(g.id_comercio)) : null;
    const vehiculo = g.id_vehiculo ? vehMap.get(Number(g.id_vehiculo)) : null;
    combined.push({
      type: "gasto",
      id: g.id_gasto,
      fecha: g.fecha,
      importe: Number(g.importe),
      fixed: Boolean(g.es_gasto_fijo),
      title: sub?.nombre || "Gasto",
      subtitle: [
        cat?.nombre,
        metodo?.nombre,
        comercio?.nombre,
        vehiculo?.alias,
        g.descripcion
      ]
        .filter(Boolean)
        .join(" · "),
      icon: cat?.icono || "shopping-bag",
      color: cat?.color_hex || "#e05252",
      raw: g
    });
  }

  if (includeIngresos) {
    for (const i of sourceIngresos) {
      if (ef?.type === "metodo" && Number(i.id_metodo) !== Number(ef.id)) continue;
      const fuente = fueMap.get(Number(i.id_fuente));
      const metodo = metMap.get(Number(i.id_metodo));
      combined.push({
        type: "ingreso",
        id: i.id_ingreso,
        fecha: i.fecha,
        importe: Number(i.importe),
        fixed: Boolean(i.es_ingreso_fijo),
        title: fuente?.nombre || "Ingreso",
        subtitle: [metodo?.nombre, i.descripcion].filter(Boolean).join(" · "),
        icon: "trending-up",
        color: "#27a89a",
        raw: i
      });
    }
  }

  if (state.txFilter === "gastos") combined = combined.filter((x) => x.type === "gasto");
  if (state.txFilter === "ingresos") combined = combined.filter((x) => x.type === "ingreso");
  if (state.txFilter === "fijos") combined = combined.filter((x) => x.fixed);

  if (state.txSearch.trim()) {
    const q = state.txSearch.trim().toLowerCase();
    combined = combined.filter(
      (x) =>
        x.title.toLowerCase().includes(q) ||
        x.subtitle.toLowerCase().includes(q) ||
        x.fecha.includes(q)
    );
  }

  combined.sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);

  const filteredGastosSum = combined.filter((x) => x.type === "gasto").reduce((s, x) => s + x.importe, 0);
  const filteredIngresosSum = combined.filter((x) => x.type === "ingreso").reduce((s, x) => s + x.importe, 0);
  const filterTypePrefix = {
    categoria: "Categoría",
    metodo: "Cuenta",
    comercio: "Lugar",
    vehiculo: "Vehículo"
  };

  const listHtml = combined.length
    ? combined
      .map(
        (item) => `
          <div class="tx-item">
            <div class="tx-icon" style="background: ${escapeHtml(item.color)};">
              ${renderIcon(item.icon, 18)}
            </div>
            <div class="tx-body">
              <div class="tx-title">
                <span>${escapeHtml(item.title)}</span>
                ${item.fixed ? `<span class="badge-fixed">Fijo</span>` : ""}
              </div>
              <div class="tx-meta">${escapeHtml(item.fecha)}${item.subtitle ? ` · ${escapeHtml(item.subtitle)}` : ""}</div>
            </div>
            <div class="tx-right">
              <span class="tx-amount ${item.type === "gasto" ? "expense" : "income"}">
                ${item.type === "gasto" ? "-" : "+"}${formatMoney(item.importe)}
              </span>
              <div class="tx-actions">
                <button class="icon-mini-btn" data-edit-type="${item.type}" data-edit-id="${item.id}" title="Editar">${renderIcon("edit", 14)}</button>
                <button class="icon-mini-btn danger" data-del-tx-type="${item.type}" data-del-tx-id="${item.id}" title="Eliminar">${renderIcon("trash", 14)}</button>
              </div>
            </div>
          </div>
        `
      )
      .join("")
    : `<div class="empty-state">No hay movimientos para este filtro.</div>`;

  return `
    <div class="section-header">
      <h2 class="section-title">Movimientos</h2>
      <div style="display:flex; gap:6px;">
        <button class="chip-btn" id="btn-tx-add-gasto">${renderIcon("plus", 14)} Gasto</button>
        <button class="chip-btn primary" id="btn-tx-add-ingreso">${renderIcon("plus", 14)} Ingreso</button>
      </div>
    </div>

    ${ef
      ? `<div class="mode-banner" style="border-radius:10px; margin-bottom:10px;">
            <span>
              <strong>${escapeHtml(filterTypePrefix[ef.type] || "Filtro")}:</strong> ${escapeHtml(ef.label)}
              <span style="opacity:0.85;">(${combined.length} mov. · ${includeIngresos
        ? `Balance ${formatMoneyCompact(filteredIngresosSum - filteredGastosSum)}`
        : `Total ${formatMoneyCompact(filteredGastosSum)}`
      })</span>
            </span>
            <button type="button" class="mode-banner-btn" id="btn-clear-entity-filter">Ver todo</button>
          </div>`
      : ""
    }

    <div class="auth-tabs" style="margin-bottom:10px;">
      <button type="button" class="auth-tab ${!state.txAllHistory && state.periodMode !== "all" ? "active" : ""}" data-tx-scope="period">
        ${escapeHtml(state.periodMode === "year" ? `Año ${state.selectedMonth.slice(0, 4)}` : formatMonthLabel(state.selectedMonth))}
      </button>
      <button type="button" class="auth-tab ${state.txAllHistory || state.periodMode === "all" ? "active" : ""}" data-tx-scope="all">
        Todo el historial
      </button>
    </div>

    <div class="filter-row">
      ${[
      ["all", "Todos"],
      ["gastos", "Gastos"],
      ["ingresos", "Ingresos"],
      ["fijos", "Fijos"]
    ]
      .map(
        ([k, lbl]) =>
          `<button class="filter-pill ${state.txFilter === k ? "active" : ""}" data-tx-filter="${k}">${lbl}</button>`
      )
      .join("")}
    </div>

    <div class="search-box">
      ${renderIcon("search", 16)}
      <input id="tx-search-input" type="search" placeholder="Buscar por lugar, nota, subcategoría..." value="${escapeHtml(state.txSearch)}" />
    </div>

    <div class="tx-list">${listHtml}</div>
  `;
}

/* ============================================================================
 * TAB 4: GESTIÓN (SUBPESTAÑAS FIJOS | CATEGORÍAS)
 * ============================================================================ */

function renderCatalogsTab() {
  const { catMap, subMap, fueMap } = buildLookupMaps();
  const { gastos, ingresos } = getMonthRecords();
  const statsMap = getCategoryStatsForMonth(gastos, subMap);

  const fixedGastos = gastos.filter((g) => g.es_gasto_fijo);
  const fixedIngresos = ingresos.filter((i) => i.es_ingreso_fijo);
  const totalFixedOut = fixedGastos.reduce((s, g) => s + Number(g.importe || 0), 0);
  const totalFixedIn = fixedIngresos.reduce((s, i) => s + Number(i.importe || 0), 0);

  const subTabsHtml = `
    <div class="auth-tabs" style="margin-bottom:12px;">
      <button type="button" class="auth-tab ${state.catalogSubTab === "fijos" ? "active" : ""}" data-catalog-sub="fijos">
        Pagos fijos
      </button>
      <button type="button" class="auth-tab ${state.catalogSubTab === "categorias" ? "active" : ""}" data-catalog-sub="categorias">
        Categorías
      </button>
    </div>
  `;

  if (state.catalogSubTab === "fijos") {
    const prevMonth = shiftMonth(state.selectedMonth, -1);
    const prevFixedGastos =
      state.periodMode === "month"
        ? filterByMetodo(state.data.gastos).filter(
          (g) => g.es_gasto_fijo && String(g.fecha).startsWith(prevMonth)
        )
        : [];
    const prevFixedIngresos =
      state.periodMode === "month"
        ? filterByMetodo(state.data.ingresos).filter(
          (i) => i.es_ingreso_fijo && String(i.fecha).startsWith(prevMonth)
        )
        : [];
    const canCopyPrev =
      state.periodMode === "month" && (prevFixedGastos.length > 0 || prevFixedIngresos.length > 0);

    const fixedGastosHtml = fixedGastos.length
      ? `<div class="tx-list" style="margin-bottom:14px;">
          ${fixedGastos
        .map((g) => {
          const sub = subMap.get(Number(g.id_subcategoria));
          const cat = sub ? catMap.get(Number(sub.id_categoria)) : null;
          return `
                <div class="tx-item">
                  <div class="tx-icon" style="background:${escapeHtml(cat?.color_hex || "#1e3a5f")};">
                    ${renderIcon(cat?.icono || "repeat", 17)}
                  </div>
                  <div class="tx-body">
                    <div class="tx-title">${escapeHtml(sub?.nombre || "Gasto fijo")}</div>
                    <div class="tx-meta">${escapeHtml(g.fecha)}${cat ? ` · ${escapeHtml(cat.nombre)}` : ""}${g.descripcion ? ` · ${escapeHtml(g.descripcion)}` : ""}</div>
                  </div>
                  <div class="tx-right">
                    <span class="tx-amount expense">-${formatMoney(g.importe)}</span>
                    <div class="tx-actions">
                      <button class="icon-mini-btn" data-edit-type="gasto" data-edit-id="${g.id_gasto}" title="Editar">${renderIcon("edit", 14)}</button>
                      <button class="icon-mini-btn danger" data-del-table="gastos" data-del-key="id_gasto" data-del-id="${g.id_gasto}" title="Eliminar">${renderIcon("trash", 14)}</button>
                    </div>
                  </div>
                </div>
              `;
        })
        .join("")}
        </div>`
      : `<div class="card helper-note">Aún no tienes gastos fijos en ${escapeHtml(getPeriodLabel())}.</div>`;

    const fixedIngresosHtml = fixedIngresos.length
      ? `<div class="tx-list">
          ${fixedIngresos
        .map((i) => {
          const fuente = fueMap.get(Number(i.id_fuente));
          return `
                <div class="tx-item">
                  <div class="tx-icon" style="background: var(--income-teal);">
                    ${renderIcon("trending-up", 17)}
                  </div>
                  <div class="tx-body">
                    <div class="tx-title">${escapeHtml(fuente?.nombre || "Ingreso fijo")}</div>
                    <div class="tx-meta">${escapeHtml(i.fecha)}${i.descripcion ? ` · ${escapeHtml(i.descripcion)}` : ""}</div>
                  </div>
                  <div class="tx-right">
                    <span class="tx-amount income">+${formatMoney(i.importe)}</span>
                    <div class="tx-actions">
                      <button class="icon-mini-btn" data-edit-type="ingreso" data-edit-id="${i.id_ingreso}" title="Editar">${renderIcon("edit", 14)}</button>
                      <button class="icon-mini-btn danger" data-del-table="ingresos" data-del-key="id_ingreso" data-del-id="${i.id_ingreso}" title="Eliminar">${renderIcon("trash", 14)}</button>
                    </div>
                  </div>
                </div>
              `;
        })
        .join("")}
        </div>`
      : `<div class="card helper-note">Aún no tienes ingresos fijos en ${escapeHtml(getPeriodLabel())}.</div>`;

    return `
      ${subTabsHtml}
      <div class="section-header">
        <h2 class="section-title">Fijos · ${escapeHtml(getPeriodLabel())}</h2>
        <div style="display:flex; gap:6px;">
          <button class="chip-btn" id="btn-add-fixed-gasto">${renderIcon("plus", 13)} Gasto</button>
          <button class="chip-btn primary" id="btn-add-fixed-ingreso">${renderIcon("plus", 13)} Ingreso</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Gastos fijos</div>
          <div class="kpi-value expense">${formatMoney(totalFixedOut)}</div>
          <div class="helper-note">${fixedGastos.length} conceptos</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Ingresos fijos</div>
          <div class="kpi-value income">${formatMoney(totalFixedIn)}</div>
          <div class="helper-note">${fixedIngresos.length} conceptos</div>
        </div>
      </div>

      ${canCopyPrev
        ? `<button type="button" class="btn-secondary" id="btn-copy-prev-fixed" style="margin-bottom:12px;">
              Copiar fijos de ${escapeHtml(formatMonthLabel(prevMonth))} (${prevFixedGastos.length + prevFixedIngresos.length})
            </button>`
        : ""
      }

      <div class="section-header">
        <h3 class="section-title" style="font-size:0.9rem;">Gastos fijos</h3>
      </div>
      ${fixedGastosHtml}

      <div class="section-header" style="margin-top:8px;">
        <h3 class="section-title" style="font-size:0.9rem;">Ingresos fijos</h3>
      </div>
      ${fixedIngresosHtml}
    `;
  }

  const catsHtml = state.data.categorias
    .map((c) => {
      const subs = state.data.subcategorias.filter((s) => Number(s.id_categoria) === Number(c.id_categoria));
      const catStats = statsMap.get(Number(c.id_categoria)) || { total: 0, count: 0 };
      const isOwned = c.user_id !== null;
      return `
        <div class="card" style="padding:12px;">
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
            <button type="button" data-open-entity-type="categoria" data-open-entity-id="${c.id_categoria}" data-open-entity-label="${escapeHtml(c.nombre)}" style="display:flex; align-items:center; gap:10px; flex:1; min-width:0; text-align:left;">
              <span class="tx-icon" style="width:36px; height:36px; background:${escapeHtml(c.color_hex)};">
                ${renderIcon(c.icono, 17)}
              </span>
              <span style="min-width:0;">
                <span style="display:block; font-size:0.88rem; font-weight:700;">
                  ${escapeHtml(c.nombre)}
                  ${!isOwned ? `<span class="badge-global">Global</span>` : `<span class="badge-fixed">Tuya</span>`}
                </span>
                <span style="display:block; font-size:0.73rem; color:var(--text-muted);">
                  ${formatMoneyCompact(catStats.total)} (${catStats.count} mov.) · Tocar para ver ›
                </span>
              </span>
            </button>
            <div style="display:flex; gap:4px; flex-shrink:0;">
              <button class="chip-btn" data-add-sub-cat="${c.id_categoria}">${renderIcon("plus", 13)} Subcat.</button>
              ${isOwned
          ? `<button class="icon-mini-btn danger" data-del-table="categorias" data-del-key="id_categoria" data-del-id="${c.id_categoria}" title="Eliminar">${renderIcon("trash", 14)}</button>`
          : ""
        }
            </div>
          </div>
          ${subs.length
          ? `<div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:10px;">
                  ${subs
            .map(
              (s) => `
                      <span class="filter-pill" style="display:inline-flex; align-items:center; gap:5px; font-size:0.72rem; padding:4px 9px;">
                        ${escapeHtml(s.nombre)}
                        ${s.user_id !== null
                  ? `<button type="button" data-del-table="subcategorias" data-del-key="id_subcategoria" data-del-id="${s.id_subcategoria}" style="color:#dc2626; font-weight:700;">×</button>`
                  : ""
                }
                      </span>
                    `
            )
            .join("")}
                </div>`
          : ""
        }
        </div>
      `;
    })
    .join("");

  const fuentesHtml = state.data.fuentes_ingreso
    .map(
      (f) => `
      <span class="filter-pill" style="display:inline-flex; align-items:center; gap:6px;">
        ${escapeHtml(f.nombre)}
        ${f.user_id !== null
          ? `<button type="button" data-del-table="fuentes_ingreso" data-del-key="id_fuente" data-del-id="${f.id_fuente}" style="color:#dc2626; font-weight:700;">×</button>`
          : ""
        }
      </span>
    `
    )
    .join("");

  return `
    ${subTabsHtml}
    <p class="helper-note" style="margin:0 0 10px;">
      Toca cualquier categoría para ver sus gastos en <strong>${escapeHtml(getPeriodLabel())}</strong> o añade nuevas subcategorías.
    </p>
    <div class="section-header">
      <h2 class="section-title">Categorías y subcategorías</h2>
      <button class="chip-btn primary" id="btn-add-categoria">${renderIcon("plus", 14)} Nueva</button>
    </div>
    ${catsHtml}

    <div class="divider"></div>
    <div class="section-header">
      <h2 class="section-title">Fuentes de ingreso</h2>
      <button class="chip-btn" id="btn-add-fuente">${renderIcon("plus", 14)} Nueva</button>
    </div>
    <div style="display:flex; flex-wrap:wrap; gap:6px;">${fuentesHtml}</div>
  `;
}

/* ============================================================================
 * TAB 5: RESUMEN (VISTA resumen_ahorro_mensual + BARRAS POR CATEGORÍA)
 * ============================================================================ */

function renderOverviewTab() {
  const { subMap } = buildLookupMaps();
  const { gastos, ingresos } = getMonthRecords();
  const statsMap = getCategoryStatsForMonth(gastos, subMap);

  const totalGastos = gastos.reduce((s, g) => s + Number(g.importe || 0), 0);
  const totalIngresos = ingresos.reduce((s, i) => s + Number(i.importe || 0), 0);
  const ahorroNeto = totalIngresos - totalGastos;
  const pctAhorro = totalIngresos > 0 ? ((ahorroNeto / totalIngresos) * 100).toFixed(1) : "0.0";

  const breakdown = state.data.categorias
    .map((c) => ({ cat: c, total: statsMap.get(c.id_categoria)?.total || 0 }))
    .filter((x) => x.total > 0)
    .sort((a, b) => b.total - a.total);

  const barsHtml = breakdown.length
    ? breakdown
      .map(({ cat, total }) => {
        const pct = totalGastos > 0 ? Math.round((total / totalGastos) * 100) : 0;
        return `
            <div class="progress-row">
              <div class="progress-head">
                <span>${escapeHtml(cat.nombre)} (${pct}%)</span>
                <span>${formatMoney(total)}</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${pct}%; background:${escapeHtml(cat.color_hex)};"></div>
              </div>
            </div>
          `;
      })
      .join("")
    : `<div class="empty-state">Aún no hay gastos en ${escapeHtml(getPeriodLabel())}.</div>`;

  const historyRows = state.data.resumenMensual.length
    ? state.data.resumenMensual
      .map(
        (row) => `
          <div class="tx-item">
            <div class="tx-icon" style="background:${Number(row.ahorro_neto) >= 0 ? "#27a89a" : "#e05252"};">
              ${renderIcon("calendar", 17)}
            </div>
            <div class="tx-body">
              <div class="tx-title">${escapeHtml(formatMonthLabel(row.mes))}</div>
              <div class="tx-meta">Ingresos: ${formatMoneyCompact(row.ingresos)} · Gastos: ${formatMoneyCompact(row.gastos)}</div>
            </div>
            <div class="tx-right">
              <span class="tx-amount ${Number(row.ahorro_neto) >= 0 ? "income" : "expense"}">
                ${Number(row.ahorro_neto) >= 0 ? "+" : ""}${formatMoney(row.ahorro_neto)}
              </span>
              <span class="tx-meta">${row.porcentaje_ahorro != null ? `${row.porcentaje_ahorro}% ahorro` : "Sin ingresos"}</span>
            </div>
          </div>
        `
      )
      .join("")
    : `<div class="empty-state">Sin histórico mensual todavía.</div>`;

  return `
    <div class="section-header">
      <h2 class="section-title">Resumen · ${escapeHtml(getPeriodLabel())}</h2>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Ingresos</div>
        <div class="kpi-value income">${formatMoney(totalIngresos)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Gastos</div>
        <div class="kpi-value expense">${formatMoney(totalGastos)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Ahorro neto</div>
        <div class="kpi-value ${ahorroNeto >= 0 ? "income" : "expense"}">${formatMoney(ahorroNeto)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">% Ahorro</div>
        <div class="kpi-value purple">${pctAhorro}%</div>
      </div>
    </div>

    <div class="card">
      <h3 class="section-title" style="font-size:0.92rem; margin-bottom:12px;">Gastos por categoría</h3>
      ${barsHtml}
    </div>

    <div class="section-header">
      <h2 class="section-title">Histórico (resumen_ahorro_mensual)</h2>
    </div>
    <div class="tx-list">${historyRows}</div>
  `;
}

/* ============================================================================
 * MODALES: NUEVO / EDITAR GASTO, INGRESO, CATÁLOGOS, PERFIL Y SUPABASE
 * ============================================================================ */

function openGastoModal({ preselectedCategoryId = null, existing = null, defaultFixed = false } = {}) {
  const { catMap, subMap } = buildLookupMaps();
  const initialSub = existing ? subMap.get(Number(existing.id_subcategoria)) : null;
  let activeCatId = existing
    ? initialSub?.id_categoria
    : preselectedCategoryId || state.data.categorias[0]?.id_categoria;

  const isVehicleCat = (catId) => {
    const cat = catMap.get(Number(catId));
    if (!cat) return false;
    return cat.icono === "car" || /veh[ií]culo/i.test(cat.nombre || "");
  };

  const showVehicleInitially =
    isVehicleCat(activeCatId) || Boolean(existing?.id_vehiculo);

  const getSortedComercios = (catId) => {
    const catCounts = new Map();
    const globalCounts = new Map();
    for (const g of state.data.gastos) {
      if (!g.id_comercio) continue;
      const comId = Number(g.id_comercio);
      globalCounts.set(comId, (globalCounts.get(comId) || 0) + 1);
      const sub = subMap.get(Number(g.id_subcategoria));
      if (sub && Number(sub.id_categoria) === Number(catId)) {
        catCounts.set(comId, (catCounts.get(comId) || 0) + 1);
      }
    }
    return [...state.data.comercios].sort((a, b) => {
      const aCat = catCounts.get(Number(a.id_comercio)) || 0;
      const bCat = catCounts.get(Number(b.id_comercio)) || 0;
      if (bCat !== aCat) return bCat - aCat;
      const aGlob = globalCounts.get(Number(a.id_comercio)) || 0;
      const bGlob = globalCounts.get(Number(b.id_comercio)) || 0;
      if (bGlob !== aGlob) return bGlob - aGlob;
      return a.nombre.localeCompare(b.nombre);
    });
  };

  const renderFormBody = () => {
    const subs = state.data.subcategorias.filter((s) => Number(s.id_categoria) === Number(activeCatId));
    const sortedComercios = getSortedComercios(activeCatId);
    const selectedComId = existing?.id_comercio ? String(existing.id_comercio) : "";
    return `
      <form id="gasto-form">
        <div class="form-group">
          <label class="form-label" for="gasto-importe">Importe</label>
          <input id="gasto-importe" type="number" step="0.01" min="0.01" class="form-input amount-input" placeholder="0.00" value="${existing ? existing.importe : ""}" required autofocus />
        </div>

        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label" for="gasto-categoria">Categoría</label>
            <select id="gasto-categoria" class="form-select">
              ${state.data.categorias
        .map(
          (c) =>
            `<option value="${c.id_categoria}" ${Number(c.id_categoria) === Number(activeCatId) ? "selected" : ""}>${escapeHtml(c.nombre)}</option>`
        )
        .join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="gasto-subcategoria">Subcategoría</label>
            <div style="display:flex; gap:6px; align-items:center;">
              <select id="gasto-subcategoria" class="form-select" style="flex:1; min-width:0;" required>
                ${subs.length
        ? subs
          .map(
            (s) =>
              `<option value="${s.id_subcategoria}" ${existing && Number(existing.id_subcategoria) === Number(s.id_subcategoria) ? "selected" : ""}>${escapeHtml(s.nombre)}</option>`
          )
          .join("")
        : `<option value="">Sin subcategorías (pulsa +)</option>`
      }
              </select>
              <button type="button" class="chip-btn primary" id="btn-toggle-inline-subcat" title="Crear subcategoría rápida" style="height:40px; padding:0 10px; border-radius:10px; flex-shrink:0;">
                ${renderIcon("plus", 15)}
              </button>
            </div>
          </div>
        </div>

        <div id="inline-subcat-box" class="card" style="display:none; margin-top:-4px; margin-bottom:12px; padding:10px; background:var(--bg-subtle); box-shadow:none;">
          <div class="form-group" style="margin-bottom:8px;">
            <input id="inline-subcat-nombre" type="text" class="form-input" placeholder="Nueva subcategoría para esta categoría" />
          </div>
          <div style="display:flex; gap:8px;">
            <button type="button" class="chip-btn primary" id="btn-save-inline-subcat" style="flex:1; justify-content:center; padding:8px;">Guardar subcategoría</button>
            <button type="button" class="chip-btn" id="btn-cancel-inline-subcat" style="padding:8px 12px;">Cancelar</button>
          </div>
        </div>

        <div class="form-row-2">
          <div class="form-group">
            <label class="form-label" for="gasto-metodo">Método de pago</label>
            <select id="gasto-metodo" class="form-select" required>
              ${state.data.metodos_pago
        .map(
          (m) =>
            `<option value="${m.id_metodo}" ${existing
              ? Number(existing.id_metodo) === Number(m.id_metodo)
                ? "selected"
                : ""
              : Number(state.selectedMetodoId) === Number(m.id_metodo)
                ? "selected"
                : ""
            }>${escapeHtml(m.nombre)}</option>`
        )
        .join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="gasto-fecha">Fecha</label>
            <input id="gasto-fecha" type="date" class="form-input" value="${existing ? existing.fecha : todayISO()}" required />
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="gasto-comercio">Lugar / establecimiento (opcional)</label>
          <div id="comercio-quick-chips" style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:${sortedComercios.length ? "8px" : "0"};">
            ${sortedComercios
        .slice(0, 4)
        .map(
          (c) =>
            `<button type="button" class="filter-pill ${selectedComId === String(c.id_comercio) ? "active" : ""}" data-quick-com="${c.id_comercio}">${escapeHtml(c.nombre)}</button>`
        )
        .join("")}
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <select id="gasto-comercio" class="form-select" style="flex:1;">
              <option value="">— Ninguno —</option>
              ${sortedComercios
        .map(
          (c) =>
            `<option value="${c.id_comercio}" ${selectedComId === String(c.id_comercio) ? "selected" : ""}>${escapeHtml(c.nombre)}</option>`
        )
        .join("")}
            </select>
            <button type="button" class="chip-btn primary" id="btn-toggle-inline-comercio" title="Añadir lugar rápido" style="height:40px; padding:0 12px; border-radius:10px;">
              ${renderIcon("plus", 16)}
            </button>
          </div>

          <div id="inline-comercio-box" class="card" style="display:none; margin-top:8px; margin-bottom:0; padding:10px; background:var(--bg-subtle); box-shadow:none;">
            <div class="form-group" style="margin-bottom:8px;">
              <input id="inline-com-nombre" type="text" class="form-input" placeholder="Nombre (ej. Mercadona, Taller, Cafetería)" />
            </div>
            <details style="margin-bottom:8px;">
              <summary class="helper-note" style="cursor:pointer; margin:0;">Opciones (tipo y ciudad)</summary>
              <div class="form-row-2" style="margin-top:6px;">
                <select id="inline-com-tipo" class="form-select">
                  <option value="Físico">Físico</option>
                  <option value="Internet">Internet</option>
                  <option value="Domiciliado">Domiciliado</option>
                </select>
                <input id="inline-com-ciudad" type="text" class="form-input" placeholder="Ciudad (opcional)" />
              </div>
            </details>
            <div style="display:flex; gap:8px;">
              <button type="button" class="chip-btn primary" id="btn-save-inline-comercio" style="flex:1; justify-content:center; padding:8px;">Guardar lugar</button>
              <button type="button" class="chip-btn" id="btn-cancel-inline-comercio" style="padding:8px 12px;">Cancelar</button>
            </div>
          </div>
        </div>

        <div id="gasto-vehiculo-group" class="form-group" style="display:${showVehicleInitially ? "block" : "none"};">
          <label class="form-label" for="gasto-vehiculo">Vehículo al que va el gasto</label>
          <div id="vehiculo-quick-chips" style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:${state.data.vehiculos.length ? "8px" : "0"};">
            ${state.data.vehiculos
        .map(
          (v) =>
            `<button type="button" class="filter-pill ${existing && Number(existing.id_vehiculo) === Number(v.id_vehiculo) ? "active" : ""}" data-quick-veh="${v.id_vehiculo}">${escapeHtml(v.alias)}</button>`
        )
        .join("")}
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <select id="gasto-vehiculo" class="form-select" style="flex:1;">
              <option value="">— Ninguno —</option>
              ${state.data.vehiculos
        .map(
          (v) =>
            `<option value="${v.id_vehiculo}" ${existing && Number(existing.id_vehiculo) === Number(v.id_vehiculo) ? "selected" : ""}>${escapeHtml(v.alias)}</option>`
        )
        .join("")}
            </select>
            <button type="button" class="chip-btn primary" id="btn-toggle-inline-vehiculo" title="Añadir vehículo rápido" style="height:40px; padding:0 12px; border-radius:10px;">
              ${renderIcon("plus", 16)}
            </button>
          </div>

          <div id="inline-vehiculo-box" class="card" style="display:none; margin-top:8px; margin-bottom:0; padding:10px; background:var(--bg-subtle); box-shadow:none;">
            <div class="form-group" style="margin-bottom:8px;">
              <input id="inline-veh-alias" type="text" class="form-input" placeholder="Alias del vehículo (ej. Seat Ibiza, Moto)" />
            </div>
            <details style="margin-bottom:8px;">
              <summary class="helper-note" style="cursor:pointer; margin:0;">Opciones (modelo y matrícula)</summary>
              <div class="form-row-2" style="margin-top:6px;">
                <input id="inline-veh-modelo" type="text" class="form-input" placeholder="Modelo (opcional)" />
                <input id="inline-veh-matricula" type="text" class="form-input" placeholder="Matrícula (opcional)" />
              </div>
            </details>
            <div style="display:flex; gap:8px;">
              <button type="button" class="chip-btn primary" id="btn-save-inline-vehiculo" style="flex:1; justify-content:center; padding:8px;">Guardar vehículo</button>
              <button type="button" class="chip-btn" id="btn-cancel-inline-vehiculo" style="padding:8px 12px;">Cancelar</button>
            </div>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="gasto-descripcion">Descripción / Nota</label>
          <input id="gasto-descripcion" type="text" class="form-input" placeholder="Ej. Compra semanal" value="${escapeHtml(existing?.descripcion || "")}" />
        </div>

        <div class="form-group">
          <label class="checkbox-row">
            <input id="gasto-fijo" type="checkbox" ${existing ? (existing.es_gasto_fijo ? "checked" : "") : defaultFixed ? "checked" : ""} />
            <span>Marcar como gasto fijo mensual</span>
          </label>
        </div>

        <div id="gasto-error" class="helper-note" style="color:#b91c1c; font-weight:600; margin-bottom:8px; display:none;"></div>

        <button type="submit" class="btn-primary" id="btn-save-gasto">
          ${existing ? "Actualizar gasto" : "Guardar gasto"}
        </button>

        ${!existing && preselectedCategoryId
        ? `<button type="button" class="btn-secondary" id="btn-view-cat-tx" style="margin-top:8px;">
                Ver movimientos de esta categoría
              </button>`
        : ""
      }
      </form>
    `;
  };

  openModal(existing ? "Editar gasto" : "Nuevo gasto", renderFormBody(), () => {
    const catSelect = document.getElementById("gasto-categoria");
    const subSelect = document.getElementById("gasto-subcategoria");
    const vehGroup = document.getElementById("gasto-vehiculo-group");
    const vehSelect = document.getElementById("gasto-vehiculo");
    const vehChipsContainer = document.getElementById("vehiculo-quick-chips");
    const inlineVehBox = document.getElementById("inline-vehiculo-box");
    const inlineVehAliasInput = document.getElementById("inline-veh-alias");
    const comSelect = document.getElementById("gasto-comercio");
    const chipsContainer = document.getElementById("comercio-quick-chips");
    const inlineBox = document.getElementById("inline-comercio-box");
    const inlineNameInput = document.getElementById("inline-com-nombre");

    const syncVehChipsUI = () => {
      const currentVal = vehSelect.value;
      vehChipsContainer.querySelectorAll("[data-quick-veh]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.quickVeh === currentVal);
      });
    };

    const renderVehiculoOptionsAndChips = (preserveSelectedValue = vehSelect.value) => {
      const sorted = [...state.data.vehiculos].sort((a, b) => a.alias.localeCompare(b.alias));
      vehSelect.innerHTML = `<option value="">— Ninguno —</option>${sorted
        .map((v) => `<option value="${v.id_vehiculo}">${escapeHtml(v.alias)}</option>`)
        .join("")}`;
      vehSelect.value = preserveSelectedValue || "";
      vehChipsContainer.style.marginBottom = sorted.length ? "8px" : "0";
      vehChipsContainer.innerHTML = sorted
        .map(
          (v) =>
            `<button type="button" class="filter-pill ${vehSelect.value === String(v.id_vehiculo) ? "active" : ""}" data-quick-veh="${v.id_vehiculo}">${escapeHtml(v.alias)}</button>`
        )
        .join("");
    };

    vehChipsContainer.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-quick-veh]");
      if (!chip) return;
      const targetId = chip.dataset.quickVeh;
      vehSelect.value = vehSelect.value === targetId ? "" : targetId;
      syncVehChipsUI();
    });

    vehSelect.addEventListener("change", syncVehChipsUI);

    document.getElementById("btn-toggle-inline-vehiculo")?.addEventListener("click", () => {
      const isOpen = inlineVehBox.style.display !== "none";
      inlineVehBox.style.display = isOpen ? "none" : "block";
      if (!isOpen) inlineVehAliasInput.focus();
    });

    document.getElementById("btn-cancel-inline-vehiculo")?.addEventListener("click", () => {
      inlineVehBox.style.display = "none";
    });

    const saveInlineVehiculo = async () => {
      const alias = inlineVehAliasInput.value.trim();
      if (!alias) {
        showToast("Escribe el alias del vehículo", "error");
        inlineVehAliasInput.focus();
        return;
      }
      const saveBtn = document.getElementById("btn-save-inline-vehiculo");
      saveBtn.disabled = true;
      try {
        const created = await dataService.saveRecord("vehiculos", "id_vehiculo", {
          alias,
          modelo: document.getElementById("inline-veh-modelo").value.trim() || null,
          matricula: document.getElementById("inline-veh-matricula").value.trim() || null
        });
        if (created) {
          state.data.vehiculos.push(created);
          renderVehiculoOptionsAndChips(String(created.id_vehiculo));
        }
        inlineVehAliasInput.value = "";
        document.getElementById("inline-veh-modelo").value = "";
        document.getElementById("inline-veh-matricula").value = "";
        inlineVehBox.style.display = "none";
        showToast("Vehículo añadido y seleccionado", "success");
      } catch (err) {
        showToast(err.message || "No se pudo guardar el vehículo", "error");
      } finally {
        saveBtn.disabled = false;
      }
    };

    document.getElementById("btn-save-inline-vehiculo")?.addEventListener("click", saveInlineVehiculo);
    inlineVehAliasInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        saveInlineVehiculo();
      }
    });

    const syncQuickChipsUI = () => {
      const currentVal = comSelect.value;
      chipsContainer.querySelectorAll("[data-quick-com]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.quickCom === currentVal);
      });
    };

    const renderComercioOptionsAndChips = (catId, preserveSelectedValue = comSelect.value) => {
      const sorted = getSortedComercios(catId);
      comSelect.innerHTML = `<option value="">— Ninguno —</option>${sorted
        .map((c) => `<option value="${c.id_comercio}">${escapeHtml(c.nombre)}</option>`)
        .join("")}`;
      comSelect.value = preserveSelectedValue || "";
      chipsContainer.style.marginBottom = sorted.length ? "8px" : "0";
      chipsContainer.innerHTML = sorted
        .slice(0, 4)
        .map(
          (c) =>
            `<button type="button" class="filter-pill ${comSelect.value === String(c.id_comercio) ? "active" : ""}" data-quick-com="${c.id_comercio}">${escapeHtml(c.nombre)}</button>`
        )
        .join("");
    };

    chipsContainer.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-quick-com]");
      if (!chip) return;
      const targetId = chip.dataset.quickCom;
      comSelect.value = comSelect.value === targetId ? "" : targetId;
      syncQuickChipsUI();
    });

    comSelect.addEventListener("change", syncQuickChipsUI);

    catSelect.addEventListener("change", () => {
      activeCatId = Number(catSelect.value);
      const subs = state.data.subcategorias.filter((s) => Number(s.id_categoria) === activeCatId);
      subSelect.innerHTML = subs.length
        ? subs.map((s) => `<option value="${s.id_subcategoria}">${escapeHtml(s.nombre)}</option>`).join("")
        : `<option value="">Sin subcategorías (pulsa +)</option>`;

      renderComercioOptionsAndChips(activeCatId);

      const shouldShowVeh = isVehicleCat(activeCatId);
      vehGroup.style.display = shouldShowVeh ? "block" : "none";
      if (!shouldShowVeh) {
        vehSelect.value = "";
        syncVehChipsUI();
      }
    });

    const inlineSubBox = document.getElementById("inline-subcat-box");
    const inlineSubInput = document.getElementById("inline-subcat-nombre");

    document.getElementById("btn-toggle-inline-subcat")?.addEventListener("click", () => {
      const isOpen = inlineSubBox.style.display !== "none";
      inlineSubBox.style.display = isOpen ? "none" : "block";
      if (!isOpen) inlineSubInput.focus();
    });

    document.getElementById("btn-cancel-inline-subcat")?.addEventListener("click", () => {
      inlineSubBox.style.display = "none";
    });

    const saveInlineSubcat = async () => {
      const nombre = inlineSubInput.value.trim();
      if (!nombre) {
        showToast("Escribe el nombre de la subcategoría", "error");
        inlineSubInput.focus();
        return;
      }
      const saveBtn = document.getElementById("btn-save-inline-subcat");
      saveBtn.disabled = true;
      try {
        const created = await dataService.saveRecord("subcategorias", "id_subcategoria", {
          id_categoria: activeCatId,
          nombre
        });
        if (created) {
          state.data.subcategorias.push(created);
          const subs = state.data.subcategorias.filter((s) => Number(s.id_categoria) === activeCatId);
          subSelect.innerHTML = subs
            .map((s) => `<option value="${s.id_subcategoria}">${escapeHtml(s.nombre)}</option>`)
            .join("");
          subSelect.value = String(created.id_subcategoria);
        }
        inlineSubInput.value = "";
        inlineSubBox.style.display = "none";
        showToast("Subcategoría añadida y seleccionada", "success");
      } catch (err) {
        showToast(err.message || "No se pudo guardar la subcategoría", "error");
      } finally {
        saveBtn.disabled = false;
      }
    };

    document.getElementById("btn-save-inline-subcat")?.addEventListener("click", saveInlineSubcat);
    inlineSubInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        saveInlineSubcat();
      }
    });

    document.getElementById("btn-toggle-inline-comercio")?.addEventListener("click", () => {
      const isOpen = inlineBox.style.display !== "none";
      inlineBox.style.display = isOpen ? "none" : "block";
      if (!isOpen) inlineNameInput.focus();
    });

    document.getElementById("btn-cancel-inline-comercio")?.addEventListener("click", () => {
      inlineBox.style.display = "none";
    });

    const saveInlineComercio = async () => {
      const nombre = inlineNameInput.value.trim();
      if (!nombre) {
        showToast("Escribe el nombre del lugar", "error");
        inlineNameInput.focus();
        return;
      }
      const saveBtn = document.getElementById("btn-save-inline-comercio");
      saveBtn.disabled = true;
      try {
        const created = await dataService.saveRecord("comercios", "id_comercio", {
          nombre,
          tipo_ubicacion: document.getElementById("inline-com-tipo").value,
          ciudad: document.getElementById("inline-com-ciudad").value.trim() || null
        });
        if (created) {
          state.data.comercios.push(created);
          renderComercioOptionsAndChips(activeCatId, String(created.id_comercio));
        }
        inlineNameInput.value = "";
        document.getElementById("inline-com-ciudad").value = "";
        inlineBox.style.display = "none";
        showToast("Lugar añadido y seleccionado", "success");
      } catch (err) {
        showToast(err.message || "No se pudo guardar el lugar", "error");
      } finally {
        saveBtn.disabled = false;
      }
    };

    document.getElementById("btn-save-inline-comercio")?.addEventListener("click", saveInlineComercio);
    inlineNameInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        saveInlineComercio();
      }
    });

    document.getElementById("btn-view-cat-tx")?.addEventListener("click", () => {
      const cat = catMap.get(Number(activeCatId));
      closeModal();
      navigateToTab("transactions", {
        txEntityFilter: {
          type: "categoria",
          id: Number(activeCatId),
          label: cat?.nombre || "Categoría"
        },
        txFilter: "gastos"
      });
    });

    document.getElementById("gasto-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const id_subcategoria = Number(subSelect.value);
      if (!id_subcategoria) {
        showToast("Selecciona o crea una subcategoría válida", "error");
        return;
      }
      const btn = document.getElementById("btn-save-gasto");
      btn.disabled = true;
      try {
        const vehVisible = vehGroup.style.display !== "none";
        const payload = {
          importe: Number(document.getElementById("gasto-importe").value),
          id_subcategoria,
          id_metodo: Number(document.getElementById("gasto-metodo").value),
          fecha: document.getElementById("gasto-fecha").value,
          id_comercio: comSelect.value ? Number(comSelect.value) : null,
          id_vehiculo: vehVisible && vehSelect.value ? Number(vehSelect.value) : null,
          descripcion: document.getElementById("gasto-descripcion").value.trim() || null,
          es_gasto_fijo: document.getElementById("gasto-fijo").checked
        };
        await dataService.saveRecord("gastos", "id_gasto", payload, existing?.id_gasto || null);
        closeModal();
        showToast(existing ? "Gasto actualizado" : "Gasto guardado", "success");
        await refreshData();
      } catch (err) {
        const msg = err.message || "No se pudo guardar el gasto";
        const errBox = document.getElementById("gasto-error");
        if (errBox) {
          errBox.textContent = `Error: ${msg}`;
          errBox.style.display = "block";
        }
        showToast(msg, "error");
        btn.disabled = false;
      }
    });
  });
}

function openIngresoModal(existing = null) {
  const fuenteCounts = new Map();
  for (const i of state.data.ingresos) {
    const fId = Number(i.id_fuente);
    fuenteCounts.set(fId, (fuenteCounts.get(fId) || 0) + 1);
  }
  const getSortedFuentes = () =>
    [...state.data.fuentes_ingreso].sort((a, b) => {
      const diff = (fuenteCounts.get(Number(b.id_fuente)) || 0) - (fuenteCounts.get(Number(a.id_fuente)) || 0);
      return diff !== 0 ? diff : a.nombre.localeCompare(b.nombre);
    });

  const sortedFuentes = getSortedFuentes();
  const initialFuenteId = existing?.id_fuente
    ? String(existing.id_fuente)
    : String(sortedFuentes[0]?.id_fuente || "");

  const html = `
    <form id="ingreso-form">
      <div class="form-group">
        <label class="form-label" for="ing-importe">Importe</label>
        <input id="ing-importe" type="number" step="0.01" min="0.01" class="form-input amount-input" placeholder="0.00" value="${existing ? existing.importe : ""}" required autofocus />
      </div>

      <div class="form-group">
        <label class="form-label" for="ing-fuente">Fuente de ingreso</label>
        <div id="fuente-quick-chips" style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:${sortedFuentes.length ? "8px" : "0"};">
          ${sortedFuentes
      .slice(0, 4)
      .map(
        (f) =>
          `<button type="button" class="filter-pill ${initialFuenteId === String(f.id_fuente) ? "active" : ""}" data-quick-fuente="${f.id_fuente}">${escapeHtml(f.nombre)}</button>`
      )
      .join("")}
        </div>
        <div style="display:flex; gap:8px; align-items:center;">
          <select id="ing-fuente" class="form-select" style="flex:1;" required>
            ${sortedFuentes
      .map(
        (f) =>
          `<option value="${f.id_fuente}" ${initialFuenteId === String(f.id_fuente) ? "selected" : ""}>${escapeHtml(f.nombre)}</option>`
      )
      .join("")}
          </select>
          <button type="button" class="chip-btn primary" id="btn-toggle-inline-fuente" title="Añadir fuente rápida" style="height:40px; padding:0 12px; border-radius:10px;">
            ${renderIcon("plus", 16)}
          </button>
        </div>

        <div id="inline-fuente-box" class="card" style="display:none; margin-top:8px; margin-bottom:0; padding:10px; background:var(--bg-subtle); box-shadow:none;">
          <div class="form-group" style="margin-bottom:8px;">
            <input id="inline-fuente-nombre" type="text" class="form-input" placeholder="Nombre (ej. Nómina, Clases, Regalo)" />
          </div>
          <div style="display:flex; gap:8px;">
            <button type="button" class="chip-btn primary" id="btn-save-inline-fuente" style="flex:1; justify-content:center; padding:8px;">Guardar fuente</button>
            <button type="button" class="chip-btn" id="btn-cancel-inline-fuente" style="padding:8px 12px;">Cancelar</button>
          </div>
        </div>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label" for="ing-metodo">Cuenta / Método</label>
          <select id="ing-metodo" class="form-select" required>
            ${state.data.metodos_pago
      .map(
        (m) =>
          `<option value="${m.id_metodo}" ${existing
            ? Number(existing.id_metodo) === Number(m.id_metodo)
              ? "selected"
              : ""
            : Number(state.selectedMetodoId) === Number(m.id_metodo)
              ? "selected"
              : ""
          }>${escapeHtml(m.nombre)}</option>`
      )
      .join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="ing-fecha">Fecha</label>
          <input id="ing-fecha" type="date" class="form-input" value="${existing ? existing.fecha : todayISO()}" required />
        </div>
      </div>

      <div class="form-group">
        <label class="form-label" for="ing-descripcion">Descripción / Nota</label>
        <input id="ing-descripcion" type="text" class="form-input" placeholder="Ej. Nómina mensual" value="${escapeHtml(existing?.descripcion || "")}" />
      </div>

      <div class="form-group">
        <label class="checkbox-row">
          <input id="ing-fijo" type="checkbox" ${existing ? (existing.es_ingreso_fijo ? "checked" : "") : "checked"} />
          <span>Marcar como ingreso fijo mensual</span>
        </label>
      </div>

      <div id="ing-error" class="helper-note" style="color:#b91c1c; font-weight:600; margin-bottom:8px; display:none;"></div>

      <button type="submit" class="btn-primary" id="btn-save-ingreso">
        ${existing ? "Actualizar ingreso" : "Guardar ingreso"}
      </button>

      ${!existing
      ? `<button type="button" class="btn-secondary" id="btn-view-ingresos-tx" style="margin-top:8px;">
              Ver movimientos de ingresos
            </button>`
      : ""
    }
    </form>
  `;

  openModal(existing ? "Editar ingreso" : "Nuevo ingreso", html, () => {
    const fuenteSelect = document.getElementById("ing-fuente");
    const fuenteChips = document.getElementById("fuente-quick-chips");
    const inlineBox = document.getElementById("inline-fuente-box");
    const inlineInput = document.getElementById("inline-fuente-nombre");

    const syncFuenteChips = () => {
      const val = fuenteSelect.value;
      fuenteChips.querySelectorAll("[data-quick-fuente]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.quickFuente === val);
      });
    };

    fuenteChips.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-quick-fuente]");
      if (!chip) return;
      fuenteSelect.value = chip.dataset.quickFuente;
      syncFuenteChips();
    });

    fuenteSelect.addEventListener("change", syncFuenteChips);

    document.getElementById("btn-toggle-inline-fuente")?.addEventListener("click", () => {
      const isOpen = inlineBox.style.display !== "none";
      inlineBox.style.display = isOpen ? "none" : "block";
      if (!isOpen) inlineInput.focus();
    });

    document.getElementById("btn-cancel-inline-fuente")?.addEventListener("click", () => {
      inlineBox.style.display = "none";
    });

    const saveInlineFuente = async () => {
      const nombre = inlineInput.value.trim();
      if (!nombre) {
        showToast("Escribe el nombre de la fuente", "error");
        inlineInput.focus();
        return;
      }
      const saveBtn = document.getElementById("btn-save-inline-fuente");
      saveBtn.disabled = true;
      try {
        const created = await dataService.saveRecord("fuentes_ingreso", "id_fuente", { nombre });
        if (created) {
          state.data.fuentes_ingreso.push(created);
          const sorted = getSortedFuentes();
          fuenteSelect.innerHTML = sorted
            .map((f) => `<option value="${f.id_fuente}">${escapeHtml(f.nombre)}</option>`)
            .join("");
          fuenteSelect.value = String(created.id_fuente);
          fuenteChips.innerHTML = sorted
            .slice(0, 4)
            .map(
              (f) =>
                `<button type="button" class="filter-pill ${fuenteSelect.value === String(f.id_fuente) ? "active" : ""}" data-quick-fuente="${f.id_fuente}">${escapeHtml(f.nombre)}</button>`
            )
            .join("");
        }
        inlineInput.value = "";
        inlineBox.style.display = "none";
        showToast("Fuente añadida y seleccionada", "success");
      } catch (err) {
        showToast(err.message || "No se pudo guardar la fuente", "error");
      } finally {
        saveBtn.disabled = false;
      }
    };

    document.getElementById("btn-save-inline-fuente")?.addEventListener("click", saveInlineFuente);
    inlineInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        saveInlineFuente();
      }
    });

    document.getElementById("btn-view-ingresos-tx")?.addEventListener("click", () => {
      closeModal();
      navigateToTab("transactions", {
        txEntityFilter: null,
        txFilter: "ingresos"
      });
    });

    document.getElementById("ingreso-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("btn-save-ingreso");
      btn.disabled = true;
      try {
        const payload = {
          importe: Number(document.getElementById("ing-importe").value),
          id_fuente: Number(fuenteSelect.value),
          id_metodo: Number(document.getElementById("ing-metodo").value),
          fecha: document.getElementById("ing-fecha").value,
          descripcion: document.getElementById("ing-descripcion").value.trim() || null,
          es_ingreso_fijo: document.getElementById("ing-fijo").checked
        };
        await dataService.saveRecord("ingresos", "id_ingreso", payload, existing?.id_ingreso || null);
        closeModal();
        showToast(existing ? "Ingreso actualizado" : "Ingreso guardado", "success");
        await refreshData();
      } catch (err) {
        const msg = err.message || "No se pudo guardar el ingreso";
        const errBox = document.getElementById("ing-error");
        if (errBox) {
          errBox.textContent = `Error: ${msg}`;
          errBox.style.display = "block";
        }
        showToast(msg, "error");
        btn.disabled = false;
      }
    });
  });
}

function openMoreCategoriesModal() {
  const { subMap } = buildLookupMaps();
  const { gastos } = getMonthRecords();
  const statsMap = getCategoryStatsForMonth(gastos, subMap);

  const listHtml = state.data.categorias
    .map((c) => {
      const total = statsMap.get(Number(c.id_categoria))?.total || 0;
      const isOwned = c.user_id !== null;
      return `
        <div class="tx-item">
          <button type="button" data-pick-cat="${c.id_categoria}" style="display:flex; align-items:center; gap:11px; flex:1; min-width:0; text-align:left;">
            <span class="tx-icon" style="background:${escapeHtml(c.color_hex)};">${renderIcon(c.icono, 18)}</span>
            <span class="tx-body">
              <span class="tx-title">
                <span>${escapeHtml(c.nombre)}</span>
                ${isOwned ? `<span class="badge-fixed">Tuya</span>` : ""}
              </span>
            </span>
            <span class="tx-amount" style="color:${escapeHtml(c.color_hex)};">${formatMoneyCompact(total)}</span>
          </button>
          ${isOwned
          ? `<button type="button" class="icon-mini-btn danger" data-del-more-cat="${c.id_categoria}" title="Eliminar categoría">${renderIcon("trash", 14)}</button>`
          : ""
        }
        </div>
      `;
    })
    .join("");

  openModal(
    "Todas las categorías",
    `<div class="tx-list">${listHtml}</div>
     <div style="margin-top:12px;">
       <button type="button" class="btn-primary" id="btn-modal-new-cat">+ Crear categoría personalizada</button>
     </div>`,
    () => {
      document.querySelectorAll("[data-pick-cat]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const catId = Number(btn.dataset.pickCat);
          openGastoModal({ preselectedCategoryId: catId });
        });
      });
      document.querySelectorAll("[data-del-more-cat]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = Number(btn.dataset.delMoreCat);
          if (!confirm("¿Seguro que quieres eliminar esta categoría y sus subcategorías?")) return;
          try {
            await dataService.deleteRecord("categorias", "id_categoria", id);
            showToast("Categoría eliminada", "success");
            await refreshData();
            openMoreCategoriesModal();
          } catch (err) {
            const msg = String(err.message || "");
            if (msg.toLowerCase().includes("foreign key") || msg.includes("23503")) {
              showToast("No puedes eliminarla porque ya tiene gastos guardados en ella.", "error");
            } else {
              showToast(`No se pudo eliminar: ${msg}`, "error");
            }
          }
        });
      });
      document.getElementById("btn-modal-new-cat")?.addEventListener("click", openNewCategoriaModal);
    }
  );
}

function openNewCategoriaModal() {
  const html = `
    <form id="cat-form">
      <div class="form-group">
        <label class="form-label" for="cat-nombre">Nombre de la categoría</label>
        <input id="cat-nombre" class="form-input" placeholder="Ej. Mascotas" required autofocus />
      </div>
      <div class="form-group">
        <label class="form-label" for="cat-sub-inicial">Subcategoría inicial (opcional)</label>
        <input id="cat-sub-inicial" class="form-input" placeholder="Si lo dejas vacío, usará el mismo nombre" />
      </div>
      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label" for="cat-icono">Icono</label>
          <select id="cat-icono" class="form-select">
            ${CATEGORY_ICON_OPTIONS.map((o) => `<option value="${o.value}">${escapeHtml(o.label)}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="cat-color">Color</label>
          <input id="cat-color" type="color" class="form-input" value="#FF7043" style="height:42px; padding:4px;" />
        </div>
      </div>
      <button type="submit" class="btn-primary" id="btn-save-cat">Guardar categoría</button>
    </form>
  `;
  openModal("Nueva categoría", html, () => {
    document.getElementById("cat-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("btn-save-cat");
      btn.disabled = true;
      try {
        const nombre = document.getElementById("cat-nombre").value.trim();
        const subNombre = document.getElementById("cat-sub-inicial").value.trim() || nombre;
        const createdCat = await dataService.saveRecord("categorias", "id_categoria", {
          nombre,
          icono: document.getElementById("cat-icono").value,
          color_hex: document.getElementById("cat-color").value
        });
        if (createdCat?.id_categoria) {
          await dataService.saveRecord("subcategorias", "id_subcategoria", {
            id_categoria: createdCat.id_categoria,
            nombre: subNombre
          });
        }
        closeModal();
        showToast("Categoría lista para usar", "success");
        await refreshData();
      } catch (err) {
        showToast(err.message, "error");
        btn.disabled = false;
      }
    });
  });
}

function openSimpleNameModal(title, table, idKey, placeholder, extraPayload = {}) {
  openModal(
    title,
    `<form id="simple-form">
      <div class="form-group">
        <label class="form-label" for="simple-name">Nombre</label>
        <input id="simple-name" class="form-input" placeholder="${escapeHtml(placeholder)}" required autofocus />
      </div>
      <button type="submit" class="btn-primary">Guardar</button>
    </form>`,
    () => {
      document.getElementById("simple-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          await dataService.saveRecord(table, idKey, {
            nombre: document.getElementById("simple-name").value.trim(),
            ...extraPayload
          });
          closeModal();
          showToast("Guardado correctamente", "success");
          await refreshData();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    }
  );
}

function openComercioModal() {
  openModal(
    "Nuevo lugar o establecimiento",
    `<form id="comercio-form">
      <div class="form-group">
        <label class="form-label" for="com-nombre">Nombre</label>
        <input id="com-nombre" class="form-input" placeholder="Ej. Mercadona, Taller, Cafetería, Amazon" required />
      </div>
      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label" for="com-tipo">Tipo</label>
          <select id="com-tipo" class="form-select">
            <option value="Físico">Físico</option>
            <option value="Internet">Internet</option>
            <option value="Domiciliado">Domiciliado</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="com-ciudad">Ciudad (opcional)</label>
          <input id="com-ciudad" class="form-input" placeholder="Ej. Valencia" />
        </div>
      </div>
      <button type="submit" class="btn-primary">Guardar lugar</button>
    </form>`,
    () => {
      document.getElementById("comercio-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          await dataService.saveRecord("comercios", "id_comercio", {
            nombre: document.getElementById("com-nombre").value.trim(),
            tipo_ubicacion: document.getElementById("com-tipo").value,
            ciudad: document.getElementById("com-ciudad").value.trim() || null
          });
          closeModal();
          showToast("Lugar añadido", "success");
          await refreshData();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    }
  );
}

function openVehiculoModal() {
  openModal(
    "Nuevo vehículo",
    `<form id="vehiculo-form">
      <div class="form-group">
        <label class="form-label" for="veh-alias">Alias</label>
        <input id="veh-alias" class="form-input" placeholder="Ej. Coche familiar" required />
      </div>
      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label" for="veh-modelo">Modelo (opcional)</label>
          <input id="veh-modelo" class="form-input" placeholder="Ej. Toyota Corolla" />
        </div>
        <div class="form-group">
          <label class="form-label" for="veh-matricula">Matrícula (opcional)</label>
          <input id="veh-matricula" class="form-input" placeholder="1234-XYZ" />
        </div>
      </div>
      <button type="submit" class="btn-primary">Guardar vehículo</button>
    </form>`,
    () => {
      document.getElementById("vehiculo-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          await dataService.saveRecord("vehiculos", "id_vehiculo", {
            alias: document.getElementById("veh-alias").value.trim(),
            modelo: document.getElementById("veh-modelo").value.trim() || null,
            matricula: document.getElementById("veh-matricula").value.trim() || null
          });
          closeModal();
          showToast("Vehículo añadido", "success");
          await refreshData();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    }
  );
}

function openMonthPickerModal() {
  openModal(
    "Seleccionar mes",
    `<form id="month-form">
      <div class="form-group">
        <label class="form-label" for="month-input">Mes y año</label>
        <input id="month-input" type="month" class="form-input" value="${escapeHtml(state.selectedMonth)}" required />
      </div>
      <button type="submit" class="btn-primary">Ir al mes</button>
    </form>`,
    () => {
      document.getElementById("month-form").addEventListener("submit", (e) => {
        e.preventDefault();
        const val = document.getElementById("month-input").value;
        if (val) {
          state.selectedMonth = val;
          closeModal();
          render();
        }
      });
    }
  );
}

function openProfileModal() {
  const isSupabase = dataService.mode === "supabase";
  openModal(
    "Tu cuenta",
    `<div class="card" style="box-shadow:none; background:var(--bg-subtle);">
      <div style="font-size:0.82rem; color:var(--text-muted);">Estado</div>
      <div style="font-size:0.95rem; font-weight:700; margin-top:2px;">
        ${isSupabase ? "Sincronizado en la nube" : "Modo Demo Local"}
      </div>
      <div style="font-size:0.82rem; margin-top:6px;">
        Usuario: <strong>${escapeHtml(dataService.user?.email || "Invitado")}</strong>
      </div>
    </div>
    ${isSupabase
      ? `<button type="button" class="btn-secondary" id="btn-change-pass" style="margin-bottom:8px;">Cambiar contraseña</button>
           <button type="button" class="btn-primary" id="btn-sign-out" style="margin-bottom:8px;">Cerrar sesión</button>`
      : `<button type="button" class="btn-primary" id="btn-open-sb-from-profile" style="margin-bottom:8px;">Conectar a Supabase</button>
           <button type="button" class="btn-secondary" id="btn-reset-demo">Reiniciar datos de ejemplo</button>`
    }`,
    () => {
      document.getElementById("btn-change-pass")?.addEventListener("click", () => {
        closeModal();
        state.passwordRecovery = true;
        render();
      });
      document.getElementById("btn-sign-out")?.addEventListener("click", async () => {
        await dataService.signOut();
        closeModal();
        showToast("Sesión cerrada");
        render();
      });
      document.getElementById("btn-open-sb-from-profile")?.addEventListener("click", openSupabaseConfigModal);
      document.getElementById("btn-reset-demo")?.addEventListener("click", async () => {
        resetDemoDatabase();
        closeModal();
        showToast("Datos demo restaurados", "success");
        await refreshData();
      });
    }
  );
}

function openSupabaseConfigModal() {
  const current = getSupabaseConfig();
  const fromConfigFile = current?.source === "config.js";
  openModal(
    "Conexión con Supabase",
    `<form id="sb-config-form">
      <p class="helper-note" style="margin-top:0; margin-bottom:12px;">
        Pega aquí la <strong>Project URL</strong> y la clave pública <strong>anon</strong> de tu proyecto Supabase
        (<em>Project Settings → API</em>) para guardar y sincronizar tus datos reales en la nube.
      </p>
      ${fromConfigFile
      ? `<div class="mode-banner" style="border-radius:10px; margin-bottom:12px;">
              <span>Credenciales cargadas desde <strong>config.js</strong>.</span>
            </div>`
      : ""
    }
      <div class="form-group">
        <label class="form-label" for="sb-url">SUPABASE URL</label>
        <input id="sb-url" type="url" class="form-input" placeholder="https://tuproyecto.supabase.co" value="${escapeHtml(current?.url || "")}" required />
      </div>
      <div class="form-group">
        <label class="form-label" for="sb-key">SUPABASE ANON KEY (public)</label>
        <input id="sb-key" type="text" class="form-input" placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6..." value="${escapeHtml(current?.anonKey || "")}" required />
      </div>
      <button type="submit" class="btn-primary">Guardar y conectar</button>
      <button type="button" class="btn-secondary" id="btn-use-demo" style="margin-top:8px;">Volver a Modo Demo local</button>
      <p class="helper-note">
        Para compartir la app en GitHub Pages con otros usuarios, pega estos mismos dos valores dentro del archivo <code>config.js</code> y haz <code>git push</code>.
      </p>
    </form>`,
    () => {
      document.getElementById("sb-config-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        saveLocalSupabaseConfig(
          document.getElementById("sb-url").value,
          document.getElementById("sb-key").value
        );
        closeModal();
        await boot();
      });
      document.getElementById("btn-use-demo").addEventListener("click", async () => {
        clearLocalSupabaseConfig();
        if (window.APP_CONFIG) {
          window.APP_CONFIG.SUPABASE_URL = "";
          window.APP_CONFIG.SUPABASE_ANON_KEY = "";
        }
        closeModal();
        await boot();
      });
    }
  );
}

/* ============================================================================
 * ENLACE DE EVENTOS DE CABECERA, NAVEGACIÓN Y PESTAÑAS
 * ============================================================================ */

function buildExportRows(onlyCurrentPeriod = true) {
  const { catMap, subMap, metMap, fueMap, comMap, vehMap } = buildLookupMaps();
  const { gastos: periodGastos, ingresos: periodIngresos } = getMonthRecords();
  const gastos = onlyCurrentPeriod ? periodGastos : filterByMetodo(state.data.gastos);
  const ingresos = onlyCurrentPeriod ? periodIngresos : filterByMetodo(state.data.ingresos);

  const rows = [
    ["Tipo", "Fecha", "Categoría / Fuente", "Subcategoría", "Método de pago", "Lugar", "Vehículo", "Fijo", "Importe", "Descripción"]
  ];

  for (const g of gastos) {
    const sub = subMap.get(Number(g.id_subcategoria));
    const cat = sub ? catMap.get(Number(sub.id_categoria)) : null;
    rows.push([
      "Gasto",
      g.fecha,
      cat?.nombre || "",
      sub?.nombre || "",
      metMap.get(Number(g.id_metodo))?.nombre || "",
      g.id_comercio ? comMap.get(Number(g.id_comercio))?.nombre || "" : "",
      g.id_vehiculo ? vehMap.get(Number(g.id_vehiculo))?.alias || "" : "",
      g.es_gasto_fijo ? "Sí" : "No",
      -Number(g.importe || 0),
      g.descripcion || ""
    ]);
  }

  for (const i of ingresos) {
    rows.push([
      "Ingreso",
      i.fecha,
      fueMap.get(Number(i.id_fuente))?.nombre || "",
      "",
      metMap.get(Number(i.id_metodo))?.nombre || "",
      "",
      "",
      i.es_ingreso_fijo ? "Sí" : "No",
      Number(i.importe || 0),
      i.descripcion || ""
    ]);
  }

  // Ordenar por fecha descendente manteniendo la cabecera arriba
  const header = rows[0];
  const body = rows.slice(1).sort((a, b) => String(b[1]).localeCompare(String(a[1])));
  return [header, ...body];
}

async function exportTransactionsExcel(onlyCurrentPeriod = true) {
  const rows = buildExportRows(onlyCurrentPeriod);
  if (rows.length === 1) {
    showToast("No hay movimientos para exportar en este rango", "error");
    return;
  }

  const fileBase = onlyCurrentPeriod
    ? `economia_${getPeriodPrefix() || "total"}`
    : "economia_todo_el_historial";

  try {
    const XLSX = await import("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm");
    const wb = XLSX.utils.book_new();

    const wsMov = XLSX.utils.aoa_to_sheet(rows);
    wsMov["!cols"] = [
      { wch: 10 },
      { wch: 12 },
      { wch: 22 },
      { wch: 26 },
      { wch: 22 },
      { wch: 18 },
      { wch: 16 },
      { wch: 8 },
      { wch: 12 },
      { wch: 28 }
    ];
    XLSX.utils.book_append_sheet(wb, wsMov, "Movimientos");

    if (state.data.resumenMensual.length > 0) {
      const resumenRows = [
        ["Mes", "Ingresos", "Gastos", "Ahorro neto", "% Ahorro"],
        ...state.data.resumenMensual.map((r) => [
          r.mes,
          Number(r.ingresos || 0),
          Number(r.gastos || 0),
          Number(r.ahorro_neto || 0),
          r.porcentaje_ahorro != null ? Number(r.porcentaje_ahorro) : ""
        ])
      ];
      const wsRes = XLSX.utils.aoa_to_sheet(resumenRows);
      wsRes["!cols"] = [{ wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 12 }];
      XLSX.utils.book_append_sheet(wb, wsRes, "Resumen Mensual");
    }

    XLSX.writeFile(wb, `${fileBase}.xlsx`);
    showToast("Archivo Excel (.xlsx) descargado", "success");
  } catch (err) {
    console.warn("Fallback a CSV por error cargando XLSX:", err);
    const escape = (val) => {
      const s = String(val ?? "");
      return /[;"\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
    };
    const csvLines = rows.map((r) =>
      r.map((cell, idx) => (idx === 8 && typeof cell === "number" ? cell.toFixed(2).replace(".", ",") : escape(cell))).join(";")
    );
    const csvContent = "\uFEFFsep=;\r\n" + csvLines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${fileBase}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Archivo CSV descargado", "success");
  }
}

function openUserSettingsModal() {
  const currentCurrency = getPreferredCurrency();
  const hasStaticConfig = getSupabaseConfig()?.source === "config.js";
  const currencies = [
    ["€", "Euro (€)"],
    ["USD$", "Dólar (USD$)"],
    ["$", "Peso ($)"],
    ["£", "Libra (£)"],
    ["CHF", "Franco suizo (CHF)"]
  ];

  openModal(
    "Ajustes y utilidades",
    `
      <div class="form-group">
        <label class="form-label" for="pref-currency">Moneda mostrada</label>
        <select id="pref-currency" class="form-select">
          ${currencies
      .map(
        ([sym, label]) =>
          `<option value="${escapeHtml(sym)}" ${currentCurrency === sym ? "selected" : ""}>${escapeHtml(label)}</option>`
      )
      .join("")}
        </select>
        <p class="helper-note">Solo cambia el símbolo visual en este dispositivo.</p>
      </div>

      <div class="divider"></div>
      <div class="form-group">
        <div class="form-label">Exportar a Excel (.xlsx)</div>
        <button type="button" class="btn-primary" id="btn-export-period" style="margin-bottom:8px;">
          Descargar Excel · ${escapeHtml(getPeriodLabel())}
        </button>
        <button type="button" class="btn-secondary" id="btn-export-all">
          Descargar Excel · Todo el historial
        </button>
      </div>

      <div class="divider"></div>
      <div class="form-group">
        <div class="form-label">App móvil y compartir</div>
        ${deferredInstallPrompt
      ? `<button type="button" class="btn-primary" id="btn-install-pwa" style="margin-bottom:8px;">
                Instalar app en este dispositivo
              </button>`
      : ""
    }
        <button type="button" class="btn-secondary" id="btn-share-app">
          Compartir enlace de la app
        </button>
        <p class="helper-note">
          Para tener icono directo sin barra de navegador: en Chrome toca <strong>Instalar aplicación</strong> y en iPhone toca <strong>Compartir → Añadir a pantalla de inicio</strong>.
        </p>
      </div>

      <div class="divider"></div>
      <div class="form-group" style="margin-bottom:0;">
        <div class="form-label">Accesos rápidos</div>
        <button type="button" class="btn-secondary" id="btn-go-catalogs" style="margin-bottom:8px;">
          Gestionar categorías y gastos fijos
        </button>
        <button type="button" class="btn-secondary" id="btn-go-accounts" style="margin-bottom:8px;">
          Gestionar cuentas, lugares y vehículos
        </button>
        ${!hasStaticConfig
      ? `<button type="button" class="btn-secondary" id="btn-open-sb-dev" style="margin-bottom:8px;">
                Configuración técnica (Supabase / Demo)
              </button>`
      : ""
    }
        <button type="button" class="btn-secondary" id="btn-force-refresh">
          Actualizar aplicación (${APP_VERSION})
        </button>
      </div>
    `,
    () => {
      document.getElementById("btn-force-refresh")?.addEventListener("click", async () => {
        if ("caches" in window) {
          const keys = await caches.keys().catch(() => []);
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
        if ("serviceWorker" in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
          await Promise.all(regs.map((r) => r.update().catch(() => {})));
        }
        window.location.reload();
      });
      document.getElementById("pref-currency")?.addEventListener("change", (e) => {
        localStorage.setItem(LS_CURRENCY, e.target.value);
        showToast(`Moneda cambiada a ${e.target.value}`, "success");
        render();
      });

      document.getElementById("btn-export-period")?.addEventListener("click", () => {
        exportTransactionsExcel(true);
      });
      document.getElementById("btn-export-all")?.addEventListener("click", () => {
        exportTransactionsExcel(false);
      });

      document.getElementById("btn-install-pwa")?.addEventListener("click", async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice?.outcome === "accepted") {
          showToast("¡App instalada!", "success");
          deferredInstallPrompt = null;
          closeModal();
        }
      });

      document.getElementById("btn-share-app")?.addEventListener("click", async () => {
        const shareUrl = window.location.origin + window.location.pathname;
        try {
          if (navigator.share) {
            await navigator.share({
              title: "Mi Economía Doméstica",
              text: "Controla tus gastos e ingresos domésticos desde el móvil",
              url: shareUrl
            });
          } else if (navigator.clipboard) {
            await navigator.clipboard.writeText(shareUrl);
            showToast("Enlace copiado al portapapeles", "success");
          } else {
            prompt("Copia este enlace para compartir:", shareUrl);
          }
        } catch {
          // Usuario canceló el diálogo de compartir
        }
      });

      document.getElementById("btn-go-catalogs")?.addEventListener("click", () => {
        closeModal();
        navigateToTab("catalogs", { catalogSubTab: "categorias" });
      });
      document.getElementById("btn-go-accounts")?.addEventListener("click", () => {
        closeModal();
        navigateToTab("accounts");
      });
      document.getElementById("btn-open-sb-dev")?.addEventListener("click", openSupabaseConfigModal);
    }
  );
}

function navigateToTab(nextTab, extra = {}) {
  const hasFilterChange = "txEntityFilter" in extra || "txFilter" in extra || "catalogSubTab" in extra;
  const sameTab = state.tab === nextTab && !hasFilterChange;
  if (!sameTab) {
    state.tabHistory.push({
      tab: state.tab,
      txEntityFilter: state.txEntityFilter ? { ...state.txEntityFilter } : null,
      txFilter: state.txFilter,
      catalogSubTab: state.catalogSubTab
    });
    if (state.tabHistory.length > 20) state.tabHistory.shift();
  }
  state.tab = nextTab;
  if ("txEntityFilter" in extra) state.txEntityFilter = extra.txEntityFilter;
  if ("txFilter" in extra) state.txFilter = extra.txFilter;
  if ("catalogSubTab" in extra) state.catalogSubTab = extra.catalogSubTab;
  render();
}

function goBackTab() {
  const prev = state.tabHistory.pop();
  if (prev) {
    state.tab = prev.tab;
    state.txEntityFilter = prev.txEntityFilter || null;
    state.txFilter = prev.txFilter || "all";
    state.catalogSubTab = prev.catalogSubTab || "fijos";
  } else {
    state.tab = "categories";
    state.txEntityFilter = null;
  }
  render();
}

function bindGlobalHeaderAndNav() {
  document.getElementById("btn-go-back")?.addEventListener("click", goBackTab);
  document.getElementById("btn-profile")?.addEventListener("click", openProfileModal);
  document.getElementById("btn-user-settings")?.addEventListener("click", openUserSettingsModal);
  document.getElementById("btn-connect-banner")?.addEventListener("click", openSupabaseConfigModal);

  document.getElementById("account-filter-select")?.addEventListener("change", (e) => {
    state.selectedMetodoId = e.target.value;
    render();
  });

  document.getElementById("btn-prev-month")?.addEventListener("click", () => {
    const step = state.periodMode === "year" ? -12 : -1;
    state.selectedMonth = shiftMonth(state.selectedMonth, step);
    render();
  });
  document.getElementById("btn-next-month")?.addEventListener("click", () => {
    const step = state.periodMode === "year" ? 12 : 1;
    state.selectedMonth = shiftMonth(state.selectedMonth, step);
    render();
  });
  document.getElementById("btn-pick-month")?.addEventListener("click", openMonthPickerModal);

  document.querySelectorAll("[data-period-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.periodMode = btn.dataset.periodMode;
      if (state.periodMode === "all") {
        state.txAllHistory = true;
      } else {
        state.txAllHistory = false;
      }
      render();
    });
  });

  document.querySelectorAll(".nav-item[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      navigateToTab(btn.dataset.tab);
    });
  });
}

function bindDeleteButtons() {
  document.querySelectorAll("[data-del-table]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const table = btn.dataset.delTable;
      const key = btn.dataset.delKey;
      const id = Number(btn.dataset.delId);
      if (!confirm("¿Seguro que quieres eliminar este elemento?")) return;
      try {
        await dataService.deleteRecord(table, key, id);
        showToast("Eliminado correctamente", "success");
        await refreshData();
      } catch (err) {
        showToast(`No se pudo eliminar: ${err.message}`, "error");
      }
    });
  });
}

function bindActiveTabEvents() {
  if (state.tab === "categories") {
    document.querySelectorAll(".cat-tile[data-cat-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        openGastoModal({ preselectedCategoryId: Number(btn.dataset.catId) });
      });
    });
    document.getElementById("donut-add-expense")?.addEventListener("click", () => openGastoModal());
    document.getElementById("quick-add-expense")?.addEventListener("click", () => openGastoModal());
    document.getElementById("donut-add-income")?.addEventListener("click", () => openIngresoModal());
    document.getElementById("quick-add-income")?.addEventListener("click", () => openIngresoModal());
    document.getElementById("tile-add-income")?.addEventListener("click", () => openIngresoModal());
    document.getElementById("tile-more-categories")?.addEventListener("click", openMoreCategoriesModal);
  }

  if (state.tab === "accounts") {
    document.getElementById("btn-add-metodo")?.addEventListener("click", () =>
      openSimpleNameModal("Nuevo método de pago", "metodos_pago", "id_metodo", "Ej. Cuenta Ahorro, Revolut")
    );
    document.getElementById("btn-add-comercio")?.addEventListener("click", openComercioModal);
    document.getElementById("btn-add-vehiculo")?.addEventListener("click", openVehiculoModal);
    bindEntityOpenButtons();
    bindDeleteButtons();
  }

  if (state.tab === "transactions") {
    document.getElementById("btn-tx-add-gasto")?.addEventListener("click", () => openGastoModal());
    document.getElementById("btn-tx-add-ingreso")?.addEventListener("click", () => openIngresoModal());
    document.getElementById("btn-clear-entity-filter")?.addEventListener("click", () => {
      state.txEntityFilter = null;
      render();
    });
    document.querySelectorAll("[data-tx-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.txFilter = btn.dataset.txFilter;
        render();
      });
    });
    document.querySelectorAll("[data-tx-scope]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.txAllHistory = btn.dataset.txScope === "all";
        if (!state.txAllHistory && state.periodMode === "all") {
          state.periodMode = "month";
        }
        render();
      });
    });
    document.getElementById("tx-search-input")?.addEventListener("input", (e) => {
      state.txSearch = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const input = document.getElementById("tx-search-input");
      if (input) {
        input.focus();
        input.setSelectionRange(pos, pos);
      }
    });

    bindTxItemActions();
  }

  if (state.tab === "catalogs") {
    document.querySelectorAll("[data-catalog-sub]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.catalogSubTab = btn.dataset.catalogSub;
        render();
      });
    });
    document.getElementById("btn-add-fixed-gasto")?.addEventListener("click", () =>
      openGastoModal({ defaultFixed: true })
    );
    document.getElementById("btn-add-fixed-ingreso")?.addEventListener("click", () => openIngresoModal());
    document.getElementById("btn-copy-prev-fixed")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        await copyPrevFixedToSelectedMonth();
      } catch (err) {
        showToast(err.message || "No se pudieron copiar los fijos", "error");
        btn.disabled = false;
      }
    });
    document.getElementById("btn-add-categoria")?.addEventListener("click", openNewCategoriaModal);
    document.getElementById("btn-add-fuente")?.addEventListener("click", () =>
      openSimpleNameModal("Nueva fuente de ingreso", "fuentes_ingreso", "id_fuente", "Ej. Clases particulares")
    );
    document.querySelectorAll("[data-add-sub-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id_categoria = Number(btn.dataset.addSubCat);
        openSimpleNameModal("Nueva subcategoría", "subcategorias", "id_subcategoria", "Ej. Veterinario", {
          id_categoria
        });
      });
    });
    bindEntityOpenButtons();
    bindTxItemActions();
    bindDeleteButtons();
  }
}

function bindEntityOpenButtons() {
  document.querySelectorAll("[data-open-entity-type]").forEach((el) => {
    el.addEventListener("click", (e) => {
      if (e.target.closest("button[data-del-id], button[data-add-sub-cat], .tx-actions")) return;
      const type = el.dataset.openEntityType;
      const id = Number(el.dataset.openEntityId);
      const label = el.dataset.openEntityLabel || "Detalle";
      if (!type || !Number.isFinite(id)) return;
      navigateToTab("transactions", {
        txEntityFilter: { type, id, label },
        txFilter: type === "metodo" ? "all" : "gastos"
      });
    });
  });
}

function bindTxItemActions() {
  document.querySelectorAll("[data-edit-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const type = btn.dataset.editType;
      const id = Number(btn.dataset.editId);
      if (type === "gasto") {
        const item = state.data.gastos.find((g) => g.id_gasto === id);
        if (item) openGastoModal({ existing: item });
      } else {
        const item = state.data.ingresos.find((i) => i.id_ingreso === id);
        if (item) openIngresoModal(item);
      }
    });
  });

  document.querySelectorAll("[data-del-tx-id]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const type = btn.dataset.delTxType;
      const id = Number(btn.dataset.delTxId);
      if (!confirm("¿Eliminar este movimiento?")) return;
      try {
        if (type === "gasto") {
          await dataService.deleteRecord("gastos", "id_gasto", id);
        } else {
          await dataService.deleteRecord("ingresos", "id_ingreso", id);
        }
        showToast("Movimiento eliminado", "success");
        await refreshData();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });
}

async function copyPrevFixedToSelectedMonth() {
  const targetMonth = state.selectedMonth;
  const prevMonth = shiftMonth(targetMonth, -1);
  const [yStr, mStr] = targetMonth.split("-");
  const maxDay = new Date(Number(yStr), Number(mStr), 0).getDate();

  const buildTargetDate = (fecha) => {
    const day = Number(String(fecha || "").slice(8, 10)) || 1;
    const clamped = String(Math.min(day, maxDay)).padStart(2, "0");
    return `${targetMonth}-${clamped}`;
  };

  const prevFixedGastos = filterByMetodo(state.data.gastos).filter(
    (g) => g.es_gasto_fijo && String(g.fecha).startsWith(prevMonth)
  );
  const prevFixedIngresos = filterByMetodo(state.data.ingresos).filter(
    (i) => i.es_ingreso_fijo && String(i.fecha).startsWith(prevMonth)
  );

  const curGastosKeys = new Set(
    state.data.gastos
      .filter((g) => g.es_gasto_fijo && String(g.fecha).startsWith(targetMonth))
      .map((g) => `${g.id_subcategoria}|${Number(g.importe)}|${g.descripcion || ""}`)
  );
  const curIngresosKeys = new Set(
    state.data.ingresos
      .filter((i) => i.es_ingreso_fijo && String(i.fecha).startsWith(targetMonth))
      .map((i) => `${i.id_fuente}|${Number(i.importe)}|${i.descripcion || ""}`)
  );

  let copied = 0;
  for (const g of prevFixedGastos) {
    const key = `${g.id_subcategoria}|${Number(g.importe)}|${g.descripcion || ""}`;
    if (curGastosKeys.has(key)) continue;
    await dataService.saveRecord("gastos", "id_gasto", {
      importe: Number(g.importe),
      id_subcategoria: Number(g.id_subcategoria),
      id_metodo: Number(g.id_metodo),
      fecha: buildTargetDate(g.fecha),
      id_comercio: g.id_comercio ? Number(g.id_comercio) : null,
      id_vehiculo: g.id_vehiculo ? Number(g.id_vehiculo) : null,
      descripcion: g.descripcion || null,
      es_gasto_fijo: true
    });
    copied += 1;
  }

  for (const i of prevFixedIngresos) {
    const key = `${i.id_fuente}|${Number(i.importe)}|${i.descripcion || ""}`;
    if (curIngresosKeys.has(key)) continue;
    await dataService.saveRecord("ingresos", "id_ingreso", {
      importe: Number(i.importe),
      id_fuente: Number(i.id_fuente),
      id_metodo: Number(i.id_metodo),
      fecha: buildTargetDate(i.fecha),
      descripcion: i.descripcion || null,
      es_ingreso_fijo: true
    });
    copied += 1;
  }

  if (copied === 0) {
    showToast("Todos los fijos del mes anterior ya estaban copiados", "info");
    return;
  }
  showToast(`Copiados ${copied} movimientos fijos a ${formatMonthLabel(targetMonth)}`, "success");
  await refreshData();
}

boot();
