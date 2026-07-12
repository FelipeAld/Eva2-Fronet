/* =====================================================================
   VetClinic · script.js
   Sistema de gestión para clínica veterinaria (JS Vanilla)
   ---------------------------------------------------------------------
   Organización por módulos:
     1.  DB ................ "Base de datos" en memoria + semilla
     2.  Utils ............. Helpers: IDs, fechas, validación, escape
     3.  UI ................ Toasts, modales, confirmaciones
     4.  Router ............ Navegación entre vistas (sin recarga)
     5.  Dashboard
     6.  Pets .............. Registro / actualización / historial
     7.  Medical ........... Área médica + Ficha clínica + reservas
     8.  Agenda ............ Vistas día / semana / mes
     9.  Stats ............. Tarjetas + gráficos (Canvas API)
     10. Config
     11. Charts ............ Motor de gráficos con Canvas
     12. Init
   ===================================================================== */

'use strict';

/* =====================================================================
   1. DB — Base de datos en memoria
   ===================================================================== */
const DB = {
  pets: [],       // Mascotas
  fichas: [],     // Fichas clínicas (una mascota → varias fichas)
  reservas: [],   // Reservas de agenda
  counters: { pet: 0, ficha: 0, reserva: 0 },
  config: {
    nombre: 'VetClinic',
    logo: '🐾',      // Emoji/inicial de respaldo
    logoImg: '',     // Imagen del logo (dataURL) — tiene prioridad si existe
    direccion: 'Av. Los Robles 1234, Ciudad',
    telefono: '+56 2 2345 6789',
    correo: 'contacto@vetclinic.cl',
    horario: 'Lun a Vie 09:00 - 19:00 · Sáb 09:00 - 14:00'
  }
};

/* Catálogos reutilizables */
const ESPECIES = ['Perro', 'Gato', 'Ave', 'Conejo', 'Hámster', 'Reptil', 'Otro'];
const TIPOS_ATENCION = ['Consulta General', 'Control', 'Vacunación', 'Desparasitación',
  'Cirugía', 'Emergencia', 'Hospitalización', 'Examen', 'Procedimiento', 'Otro'];
const ESTADOS_PET = ['Pendiente', 'Atendido', 'Reagendado', 'Control Pendiente'];

/* =====================================================================
   2. UTILS — utilidades reutilizables
   ===================================================================== */
const Utils = {
  /* Genera IDs únicos con prefijo y correlativo (nunca duplicados) */
  genId(kind, prefix) {
    DB.counters[kind] += 1;
    return `${prefix}-${String(DB.counters[kind]).padStart(4, '0')}`;
  },

  /* Fecha/hora actuales */
  now() { return new Date(); },
  todayISO() { return this.toISO(new Date()); },
  toISO(d) {
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  },
  timeNow() {
    const d = new Date(), p = n => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}`;
  },
  /* Formatea 'YYYY-MM-DD' → 'DD/MM/YYYY' */
  fmtDate(iso) {
    if (!iso) return '—';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  },
  fmtDateLong(iso) {
    if (!iso) return '—';
    const d = new Date(iso + 'T00:00:00');
    return d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  },

  /* Limpia espacios */
  trim(v) { return (v == null ? '' : String(v)).trim(); },

  /* Escapa HTML para evitar inyecciones al pintar datos del usuario */
  esc(v) {
    return this.trim(v).replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  },

  /* Validadores individuales */
  isEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); },
  isPhone(v) { return /^[+]?[\d\s-]{7,}$/.test(v); },
  isPositive(v) { return v !== '' && !isNaN(v) && Number(v) > 0; },

  /* Emoji por especie (iconografía) */
  speciesIcon(e) {
    return { Perro: '🐶', Gato: '🐱', Ave: '🦜', Conejo: '🐰', Hámster: '🐹', Reptil: '🦎', Otro: '🐾' }[e] || '🐾';
  },

  /* Ordena por fecha+hora descendente */
  byDateDesc(a, b) {
    return (b.fecha + (b.hora || '')).localeCompare(a.fecha + (a.hora || ''));
  }
};

/* Mapea estado → clase de badge */
function estadoBadge(estado) {
  const map = {
    'Pendiente': 'pend', 'Atendido': 'att', 'Reagendado': 'reag',
    'Control Pendiente': 'ctrl', 'Agendada': 'agend', 'En Espera': 'espera',
    'Atendida': 'att', 'Cancelada': 'cancel', 'Abierta': 'open', 'Cerrada': 'closed'
  };
  return `<span class="badge badge--${map[estado] || 'pend'}">${Utils.esc(estado)}</span>`;
}

/* =====================================================================
   3. UI — Toasts, modales, confirmaciones
   ===================================================================== */
const UI = {
  /* --- Toast de notificación --- */
  toast(msg, type = 'success', title = '') {
    const icons = { success: '✅', error: '⛔', info: 'ℹ️' };
    const titles = { success: 'Éxito', error: 'Error', info: 'Aviso' };
    const el = document.createElement('div');
    el.className = `toast toast--${type}`;
    el.innerHTML = `
      <div class="toast__icon">${icons[type]}</div>
      <div class="toast__body"><strong>${Utils.esc(title || titles[type])}</strong><span>${Utils.esc(msg)}</span></div>`;
    document.getElementById('toasts').appendChild(el);
    setTimeout(() => {
      el.classList.add('is-out');
      setTimeout(() => el.remove(), 300);
    }, 3200);
  },

  /* --- Modal genérico (id: 'modal' o 'modal2') --- */
  openModal(title, html, { id = 'modal', wide = false } = {}) {
    const m = document.getElementById(id);
    document.getElementById(id + 'Title').innerHTML = title;
    document.getElementById(id + 'Body').innerHTML = html;
    m.querySelector('.modal__dialog').classList.toggle('is-wide', wide);
    m.classList.add('is-open');
    m.setAttribute('aria-hidden', 'false');
    return document.getElementById(id + 'Body');
  },
  closeModal(id = 'modal') {
    const m = document.getElementById(id);
    m.classList.remove('is-open');
    m.setAttribute('aria-hidden', 'true');
  },

  /* --- Confirmación con promesa --- */
  confirm(msg, title = 'Confirmar') {
    return new Promise(resolve => {
      document.getElementById('confirmTitle').textContent = title;
      document.getElementById('confirmMsg').textContent = msg;
      const box = document.getElementById('confirm');
      box.classList.add('is-open');
      const yes = document.getElementById('confirmYes');
      const no = document.getElementById('confirmNo');
      const done = val => {
        box.classList.remove('is-open');
        yes.onclick = null; no.onclick = null;
        resolve(val);
      };
      yes.onclick = () => done(true);
      no.onclick = () => done(false);
    });
  }
};

/* =====================================================================
   4. ROUTER — navegación entre vistas
   ===================================================================== */
const Router = {
  current: 'dashboard',
  views: {}, // se rellena más abajo con las funciones render de cada módulo
  titles: {
    dashboard: 'Dashboard', pets: 'Registro de Mascotas', medical: 'Área Médica',
    agenda: 'Agenda', stats: 'Estadísticas', config: 'Configuración'
  },

  go(view) {
    if (!this.views[view]) return;
    this.current = view;
    // Estado activo en el menú
    document.querySelectorAll('.nav__item').forEach(a =>
      a.classList.toggle('is-active', a.dataset.view === view));
    document.getElementById('viewTitle').textContent = this.titles[view];
    const content = document.getElementById('content');
    content.style.animation = 'none';
    // reflow para reiniciar animación
    void content.offsetWidth;
    content.style.animation = '';
    content.innerHTML = '';
    this.views[view](content); // renderiza la vista
    // cerrar sidebar en móvil
    document.getElementById('sidebar').classList.remove('is-open');
    document.getElementById('sidebarBackdrop').classList.remove('is-open');
  },

  refresh() { this.go(this.current); } // re-render de la vista actual
};

/* =====================================================================
   5. DASHBOARD
   ===================================================================== */
const Dashboard = {
  /* Cálculo central de métricas — reutilizado por Dashboard y Stats */
  metrics() {
    const pets = DB.pets, fichas = DB.fichas;
    const count = st => pets.filter(p => p.estado === st).length;
    const tipos = t => fichas.filter(f => f.tipo === t).length;
    const today = Utils.todayISO();
    return {
      total: pets.length,
      pendientes: count('Pendiente'),
      atendidos: count('Atendido'),
      reagendados: count('Reagendado'),
      controles: count('Control Pendiente'),
      vacunas: tipos('Vacunación'),
      desparasitaciones: tipos('Desparasitación'),
      atencionesHoy: fichas.filter(f => f.fecha === today).length,
      proximas: DB.reservas.filter(r => r.fecha >= today && r.estado !== 'Cancelada' && r.estado !== 'Atendida').length,
      totalFichas: fichas.length
    };
  },

  render(root) {
    const m = this.metrics();
    /* Definición de tarjetas: clave, etiqueta, icono, color, acción al click */
    const cards = [
      { k: 'total', label: 'Mascotas Registradas', icon: '🐾', color: 'var(--blue-600)', act: () => Router.go('pets') },
      { k: 'pendientes', label: 'Pacientes Pendientes', icon: '⏳', color: 'var(--amber-500)', act: () => Medical.goFiltered('Pendiente') },
      { k: 'atendidos', label: 'Pacientes Atendidos', icon: '✅', color: 'var(--green-600)', act: () => Medical.goFiltered('Atendido') },
      { k: 'reagendados', label: 'Pacientes Reagendados', icon: '🔁', color: 'var(--violet-500)', act: () => Medical.goFiltered('Reagendado') },
      { k: 'controles', label: 'Controles Pendientes', icon: '🩹', color: 'var(--blue-500)', act: () => Medical.goFiltered('Control Pendiente') },
      { k: 'vacunas', label: 'Vacunas Aplicadas', icon: '💉', color: 'var(--teal-600)', act: () => Dashboard.listFichas('Vacunación', 'Vacunas Aplicadas') },
      { k: 'desparasitaciones', label: 'Desparasitaciones', icon: '🪱', color: 'var(--green-500)', act: () => Dashboard.listFichas('Desparasitación', 'Desparasitaciones Realizadas') },
      { k: 'atencionesHoy', label: 'Atenciones del Día', icon: '📆', color: 'var(--red-500)', act: () => Dashboard.listToday() },
      { k: 'proximas', label: 'Próximas Atenciones', icon: '⏭️', color: 'var(--violet-500)', act: () => Router.go('agenda') }
    ];

    const kpis = cards.map(c => `
      <div class="kpi" style="--accent:${c.color}" data-kpi="${c.k}">
        <div class="kpi__icon">${c.icon}</div>
        <div class="kpi__meta">
          <div class="kpi__value">${m[c.k]}</div>
          <div class="kpi__label">${c.label}</div>
        </div>
      </div>`).join('');

    root.innerHTML = `
      <div class="page__head">
        <div class="page__head__content">
          <div><h2>Panel General</h2><p>Resumen en tiempo real de la clínica</p></div>
          <div class="page__head__media"><img src="ADashboard.jpg" alt="Dashboard de la clínica" /></div>
        </div>
        <div class="page__actions">
          <button class="btn btn--green" data-action="registerPet">➕ Nueva Mascota</button>
        </div>
      </div>
      <div class="grid grid--kpi mb">${kpis}</div>

      <div class="grid grid--2 mb">
        <div class="card">
          <div class="card__head"><h3>🐣 Últimos Pacientes Registrados</h3></div>
          <div class="card__body--flush">${this.tblLastPets()}</div>
        </div>
        <div class="card">
          <div class="card__head"><h3>🩺 Últimas Atenciones</h3></div>
          <div class="card__body--flush">${this.tblLastAtenciones()}</div>
        </div>
      </div>

      <div class="grid grid--2">
        <div class="card">
          <div class="card__head"><h3>📅 Próximas Reservas</h3><button class="btn btn--ghost btn--sm" data-view-go="agenda">Ver agenda</button></div>
          <div class="card__body--flush">${this.tblProximas()}</div>
        </div>
        <div class="card">
          <div class="card__head"><h3>⚡ Accesos Rápidos</h3></div>
          <div class="card__body">
            <div class="quick">
              <button class="quick__btn" data-action="registerPet"><span>➕</span>Registrar Mascota</button>
              <button class="quick__btn" data-view-go="medical"><span>🩺</span>Área Médica</button>
              <button class="quick__btn" data-view-go="agenda"><span>📅</span>Agenda</button>
              <button class="quick__btn" data-view-go="stats"><span>📊</span>Estadísticas</button>
            </div>
          </div>
        </div>
      </div>`;

    // Click en tarjetas KPI
    root.querySelectorAll('[data-kpi]').forEach(el => {
      const c = cards.find(x => x.k === el.dataset.kpi);
      el.addEventListener('click', c.act);
    });
  },

  /* Tabla: últimos pacientes */
  tblLastPets() {
    const rows = [...DB.pets].sort((a, b) => Number(b.id.split('-')[1]) - Number(a.id.split('-')[1])).slice(0, 5);
    if (!rows.length) return `<div class="tbl__empty" style="padding:30px">Sin mascotas registradas aún.</div>`;
    return `<div class="table__wrap"><table class="tbl"><thead><tr>
      <th>ID</th><th>Nombre</th><th>Especie</th><th>Propietario</th><th>Estado</th></tr></thead><tbody>
      ${rows.map(p => `<tr class="row--click" data-open-pet="${p.id}">
        <td><span class="tag-id">${p.id}</span></td>
        <td>${Utils.speciesIcon(p.especie)} ${Utils.esc(p.nombre)}</td>
        <td>${Utils.esc(p.especie)}</td>
        <td>${Utils.esc(p.prop_nombre)}</td>
        <td>${estadoBadge(p.estado)}</td></tr>`).join('')}
      </tbody></table></div>`;
  },

  /* Tabla: últimas atenciones (fichas) */
  tblLastAtenciones() {
    const rows = [...DB.fichas].sort(Utils.byDateDesc).slice(0, 5);
    if (!rows.length) return `<div class="tbl__empty" style="padding:30px">Aún no hay atenciones.</div>`;
    return `<div class="table__wrap"><table class="tbl"><thead><tr>
      <th>Ficha</th><th>Mascota</th><th>Tipo</th><th>Fecha</th><th>Estado</th></tr></thead><tbody>
      ${rows.map(f => {
        const p = petById(f.petId);
        return `<tr class="row--click" data-open-ficha="${f.id}">
          <td><span class="tag-id">${f.id}</span></td>
          <td>${p ? Utils.esc(p.nombre) : '—'}</td>
          <td>${Utils.esc(f.tipo)}</td>
          <td>${Utils.fmtDate(f.fecha)}</td>
          <td>${estadoBadge(f.estado)}</td></tr>`;
      }).join('')}</tbody></table></div>`;
  },

  /* Tabla: próximas reservas */
  tblProximas() {
    const today = Utils.todayISO();
    const rows = DB.reservas
      .filter(r => r.fecha >= today && r.estado !== 'Cancelada' && r.estado !== 'Atendida')
      .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora)).slice(0, 5);
    if (!rows.length) return `<div class="tbl__empty" style="padding:30px">No hay reservas próximas.</div>`;
    return `<div class="table__wrap"><table class="tbl"><thead><tr>
      <th>Fecha</th><th>Hora</th><th>Mascota</th><th>Tipo</th><th>Estado</th></tr></thead><tbody>
      ${rows.map(r => {
        const p = petById(r.petId);
        return `<tr class="row--click" data-open-pet="${r.petId}">
          <td>${Utils.fmtDate(r.fecha)}</td><td class="num">${r.hora}</td>
          <td>${p ? Utils.esc(p.nombre) : '—'}</td><td>${Utils.esc(r.tipo)}</td>
          <td>${estadoBadge(r.estado)}</td></tr>`;
      }).join('')}</tbody></table></div>`;
  },

  /* Listados emergentes desde tarjetas */
  listFichas(tipo, title) {
    const rows = DB.fichas.filter(f => f.tipo === tipo).sort(Utils.byDateDesc);
    UI.openModal(`💉 ${title}`, this._fichaListHTML(rows));
  },
  listToday() {
    const rows = DB.fichas.filter(f => f.fecha === Utils.todayISO()).sort(Utils.byDateDesc);
    UI.openModal('📆 Atenciones del Día', this._fichaListHTML(rows));
  },
  _fichaListHTML(rows) {
    if (!rows.length) return `<p class="muted center" style="padding:20px">No hay registros para mostrar.</p>`;
    return `<div class="table__wrap"><table class="tbl"><thead><tr>
      <th>Ficha</th><th>Mascota</th><th>Tipo</th><th>Fecha</th><th>Resultado</th></tr></thead><tbody>
      ${rows.map(f => { const p = petById(f.petId);
        return `<tr><td><span class="tag-id">${f.id}</span></td>
          <td>${p ? Utils.esc(p.nombre) : '—'}</td><td>${Utils.esc(f.tipo)}</td>
          <td>${Utils.fmtDate(f.fecha)}</td><td>${f.resultado ? Utils.esc(f.resultado) : '—'}</td></tr>`;
      }).join('')}</tbody></table></div>`;
  }
};

/* Helper global: buscar mascota por id */
function petById(id) { return DB.pets.find(p => p.id === id); }
function fichaById(id) { return DB.fichas.find(f => f.id === id); }

/* =====================================================================
   6. PETS — registro, actualización, edición, historial
   ===================================================================== */
const Pets = {
  render(root) {
    root.innerHTML = `
      <div class="page__head">
        <div><h2>Registro de Mascotas</h2><p>Alta y mantenimiento de pacientes</p></div>
        <div class="page__actions">
          <button class="btn btn--green" data-action="registerPet">➕ Registrar Mascota</button>
          <button class="btn btn--ghost" data-action="updatePets">✏️ Actualizar Datos</button>
        </div>
      </div>
      <div class="card">
        <div class="card__head"><h3>📋 Mascotas Registradas (${DB.pets.length})</h3></div>
        <div class="card__body--flush" id="petsTableWrap"></div>
      </div>`;
    document.getElementById('petsTableWrap').innerHTML = this.tableHTML(DB.pets);
  },

  tableHTML(list) {
    if (!list.length) return `<div class="tbl__empty" style="padding:40px">No hay mascotas registradas. Usa "Registrar Mascota" para comenzar.</div>`;
    return `<div class="table__wrap"><table class="tbl"><thead><tr>
      <th>ID</th><th>Nombre</th><th>Especie</th><th>Edad</th><th>Sexo</th>
      <th>Propietario</th><th>Registro</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>
      ${list.map(p => `<tr>
        <td><span class="tag-id">${p.id}</span></td>
        <td>${Utils.speciesIcon(p.especie)} <strong>${Utils.esc(p.nombre)}</strong></td>
        <td>${Utils.esc(p.especie)}</td>
        <td>${Utils.esc(p.edad)} año(s)</td>
        <td>${Utils.esc(p.sexo)}</td>
        <td>${Utils.esc(p.prop_nombre)}</td>
        <td>${Utils.fmtDate(p.fecha_registro)}</td>
        <td>${estadoBadge(p.estado)}</td>
        <td><div class="actions">
          <button class="iconbtn iconbtn--edit" data-tip="Editar" data-edit="${p.id}">✏️</button>
          <button class="iconbtn iconbtn--view" data-tip="Historial" data-hist="${p.id}">📋</button>
          <button class="iconbtn iconbtn--del" data-tip="Eliminar" data-del="${p.id}">🗑️</button>
        </div></td></tr>`).join('')}
      </tbody></table></div>`;
  },

  /* ---------- Formulario de registro / edición ---------- */
  formFields(p = {}) {
    const opt = (arr, sel) => arr.map(o => `<option ${o === sel ? 'selected' : ''}>${o}</option>`).join('');
    return `
      <form id="petForm" novalidate>
        <fieldset class="form__section">
          <legend>Datos automáticos</legend>
          <div class="form__grid">
            <div class="field field--readonly"><label>ID Mascota</label>
              <input value="${p.id || Utils.genIdPreview('pet', 'MAS')}" readonly></div>
            <div class="field field--readonly"><label>Fecha de Registro</label>
              <input value="${Utils.fmtDate(p.fecha_registro || Utils.todayISO())}" readonly></div>
          </div>
        </fieldset>

        <fieldset class="form__section">
          <legend>Datos de la mascota</legend>
          <div class="form__grid">
            <div class="field"><label>Nombre <span class="req">*</span></label>
              <input name="nombre" value="${Utils.esc(p.nombre || '')}" placeholder="Ej: Firulais"><div class="field__err"></div></div>
            <div class="field"><label>Especie <span class="req">*</span></label>
              <select name="especie"><option value="">Seleccione…</option>${opt(ESPECIES, p.especie)}</select><div class="field__err"></div></div>
            <div class="field"><label>Edad (años) <span class="req">*</span></label>
              <input name="edad" type="number" min="0" step="0.1" value="${p.edad ?? ''}"><div class="field__err"></div></div>
            <div class="field"><label>Fecha de nacimiento <span class="req">*</span></label>
              <input name="fecha_nac" type="date" value="${p.fecha_nac || ''}"><div class="field__err"></div></div>
            <div class="field"><label>Sexo <span class="req">*</span></label>
              <select name="sexo"><option value="">Seleccione…</option>${opt(['Macho', 'Hembra'], p.sexo)}</select><div class="field__err"></div></div>
            <div class="field"><label>Raza <span class="req">*</span></label>
              <input name="raza" value="${Utils.esc(p.raza || '')}" placeholder="Ej: Labrador"><div class="field__err"></div></div>
            <div class="field"><label>Peso inicial (kg) <span class="req">*</span></label>
              <input name="peso" type="number" min="0" step="0.01" value="${p.peso ?? ''}"><div class="field__err"></div></div>
            <div class="field"><label>Color <span class="req">*</span></label>
              <input name="color" value="${Utils.esc(p.color || '')}" placeholder="Ej: Café"><div class="field__err"></div></div>
          </div>
        </fieldset>

        <fieldset class="form__section">
          <legend>Datos del propietario</legend>
          <div class="form__grid">
            <div class="field"><label>Nombre del propietario <span class="req">*</span></label>
              <input name="prop_nombre" value="${Utils.esc(p.prop_nombre || '')}"><div class="field__err"></div></div>
            <div class="field"><label>Teléfono <span class="req">*</span></label>
              <input name="prop_tel" value="${Utils.esc(p.prop_tel || '')}" placeholder="+56 9 1234 5678"><div class="field__err"></div></div>
            <div class="field"><label>Correo electrónico <span class="req">*</span></label>
              <input name="prop_email" value="${Utils.esc(p.prop_email || '')}" placeholder="correo@dominio.com"><div class="field__err"></div></div>
            <div class="field"><label>Dirección <small class="muted">(opcional)</small></label>
              <input name="prop_dir" value="${Utils.esc(p.prop_dir || '')}"><div class="field__err"></div></div>
          </div>
        </fieldset>

        <div class="form__actions">
          <button type="button" class="btn btn--ghost" data-close="modal">✖ Cancelar</button>
          <button type="reset" class="btn btn--ghost">🧹 Limpiar</button>
          <button type="submit" class="btn btn--green">💾 ${p.id ? 'Guardar Cambios' : 'Registrar'}</button>
        </div>
      </form>`;
  },

  openRegister() {
    const body = UI.openModal('🐾 Registrar Mascota', this.formFields());
    this._bindForm(body, null);
  },

  openEdit(id) {
    const p = petById(id);
    if (!p) return;
    const body = UI.openModal('✏️ Editar Mascota', this.formFields(p));
    this._bindForm(body, p);
  },

  /* Enlaza validación y submit del formulario */
  _bindForm(body, existing) {
    const form = body.querySelector('#petForm');
    form.addEventListener('submit', e => {
      e.preventDefault();
      const data = this.readForm(form);
      const errs = this.validate(data);
      this.paintErrors(form, errs);
      if (Object.keys(errs).length) { UI.toast('Revisa los campos marcados.', 'error'); return; }

      if (existing) {
        Object.assign(existing, data);
        UI.toast(`Mascota ${existing.id} actualizada.`, 'success');
      } else {
        const pet = {
          id: Utils.genId('pet', 'MAS'),
          fecha_registro: Utils.todayISO(),
          ...data,
          estado: 'Pendiente',
          fichas: [] // historial clínico vacío
        };
        DB.pets.push(pet);
        UI.toast(`Mascota ${pet.id} registrada correctamente.`, 'success');
      }
      UI.closeModal('modal');
      Router.refresh();
    });
    // Limpieza de errores en vivo
    form.addEventListener('reset', () => setTimeout(() => this.paintErrors(form, {}), 0));
  },

  readForm(form) {
    const g = n => Utils.trim(form.elements[n].value);
    return {
      nombre: g('nombre'), especie: g('especie'), edad: g('edad'), fecha_nac: g('fecha_nac'),
      sexo: g('sexo'), raza: g('raza'), peso: g('peso'), color: g('color'),
      prop_nombre: g('prop_nombre'), prop_tel: g('prop_tel'), prop_email: g('prop_email'), prop_dir: g('prop_dir')
    };
  },

  /* Validación completa según requisitos */
  validate(d) {
    const e = {};
    if (d.nombre.length < 2) e.nombre = 'El nombre debe tener mínimo 2 caracteres.';
    if (!d.especie) e.especie = 'Selecciona la especie.';
    if (!Utils.isPositive(d.edad)) e.edad = 'La edad debe ser un número positivo.';
    if (!d.fecha_nac) e.fecha_nac = 'Indica la fecha de nacimiento.';
    if (!d.sexo) e.sexo = 'Selecciona el sexo.';
    if (d.raza.length < 2) e.raza = 'Indica la raza.';
    if (!Utils.isPositive(d.peso)) e.peso = 'El peso debe ser un número positivo.';
    if (d.color.length < 2) e.color = 'Indica el color.';
    if (d.prop_nombre.length < 2) e.prop_nombre = 'Indica el nombre del propietario.';
    if (!Utils.isPhone(d.prop_tel)) e.prop_tel = 'Teléfono inválido (solo números).';
    if (!Utils.isEmail(d.prop_email)) e.prop_email = 'Correo electrónico inválido.';
    // dirección es opcional
    return e;
  },

  paintErrors(form, errs) {
    form.querySelectorAll('.field').forEach(f => {
      const input = f.querySelector('[name]');
      const box = f.querySelector('.field__err');
      if (!input || !box) return;
      const msg = errs[input.name];
      f.classList.toggle('has-error', !!msg);
      box.textContent = msg || '';
    });
  },

  /* ---------- Actualizar datos (buscador + tabla) ---------- */
  openUpdate() {
    const body = UI.openModal('✏️ Actualizar Datos de Mascotas', `
      <div class="toolbar">
        <div class="search"><input id="uSearch" placeholder="Buscar por ID, nombre, especie o propietario…"></div>
      </div>
      <div id="uTable">${this.tableHTML(DB.pets)}</div>`, { wide: true });
    const input = body.querySelector('#uSearch');
    input.addEventListener('input', () => {
      const q = input.value.toLowerCase().trim();
      const list = DB.pets.filter(p =>
        p.id.toLowerCase().includes(q) || p.nombre.toLowerCase().includes(q) ||
        p.especie.toLowerCase().includes(q) || p.prop_nombre.toLowerCase().includes(q));
      body.querySelector('#uTable').innerHTML = this.tableHTML(list);
    });
  },

  /* ---------- Eliminar ---------- */
  async remove(id) {
    const p = petById(id);
    if (!p) return;
    const ok = await UI.confirm(`¿Eliminar a "${p.nombre}" (${id})? Se borrarán sus fichas y reservas.`, 'Eliminar Mascota');
    if (!ok) return;
    DB.pets = DB.pets.filter(x => x.id !== id);
    DB.fichas = DB.fichas.filter(f => f.petId !== id);
    DB.reservas = DB.reservas.filter(r => r.petId !== id);
    UI.toast(`Mascota ${id} eliminada.`, 'info');
    UI.closeModal('modal'); // por si venía del modal de actualizar
    Router.refresh();
  },

  /* ---------- Historial clínico ---------- */
  openHistory(id) {
    const p = petById(id);
    if (!p) return;
    const fichas = DB.fichas.filter(f => f.petId === id).sort(Utils.byDateDesc);
    const body = `
      <div class="spread mb">
        <div>
          <div class="spread" style="gap:8px"><span class="tag-id">${p.id}</span> ${estadoBadge(p.estado)}</div>
          <h3 style="margin-top:6px">${Utils.speciesIcon(p.especie)} ${Utils.esc(p.nombre)}</h3>
          <p class="muted">${Utils.esc(p.especie)} · ${Utils.esc(p.raza)} · ${Utils.esc(p.sexo)} · ${Utils.esc(p.edad)} año(s)</p>
          <p class="muted">Propietario: ${Utils.esc(p.prop_nombre)} · ${Utils.esc(p.prop_tel)}</p>
        </div>
        <button class="btn btn--teal" data-newficha="${p.id}">🩺 Nueva Atención</button>
      </div>
      <div class="divider"></div>
      <h4 class="mb">Historial Clínico (${fichas.length} ficha/s)</h4>
      ${fichas.length ? `<div class="hist">${fichas.map(f => `
        <div class="hist__item">
          <div class="hist__dot"></div><div class="hist__line"></div>
          <div class="hist__content">
            <div class="hist__top">
              <span class="hist__type">${Utils.esc(f.tipo)} <span class="tag-id">${f.id}</span></span>
              <span class="hist__date">${Utils.fmtDate(f.fecha)} · ${f.hora} ${estadoBadge(f.estado)}</span>
            </div>
            <div class="hist__row"><b>Diagnóstico:</b> ${Utils.esc(f.diagnostico) || '—'}</div>
            <div class="hist__row"><b>Resultado:</b> ${f.resultado ? Utils.esc(f.resultado) : '—'}</div>
            <div class="hist__row"><button class="btn btn--ghost btn--sm" data-viewficha="${f.id}">👁 Ver ficha</button></div>
          </div>
        </div>`).join('')}</div>`
      : `<p class="muted center" style="padding:24px">Esta mascota aún no tiene fichas clínicas.</p>`}`;
    UI.openModal('📋 Historial Clínico', body, { wide: true });
  }
};

/* Vista previa del próximo ID sin consumir el contador */
Utils.genIdPreview = function (kind, prefix) {
  return `${prefix}-${String(DB.counters[kind] + 1).padStart(4, '0')}`;
};

/* =====================================================================
   7. MEDICAL — Área médica + Ficha clínica
   ===================================================================== */
const Medical = {
  filter: 'Todas',
  search: '',
  searchDate: '',

  goFiltered(estado) {
    // Mapea estado de mascota a filtro de la vista
    const map = { 'Pendiente': 'Pendientes', 'Atendido': 'Atendidas', 'Reagendado': 'Reagendadas', 'Control Pendiente': 'Controles Pendientes' };
    this.filter = map[estado] || 'Todas';
    Router.go('medical');
  },

  render(root) {
    const filters = ['Todas', 'Pendientes', 'Atendidas', 'Reagendadas', 'Controles Pendientes'];
    root.innerHTML = `
      <div class="page__head">
        <div class="page__head__content">
          <div><h2>Área Médica</h2><p>Doble clic sobre una mascota para abrir su ficha clínica</p></div>
          <div class="page__head__media"><img src="ADoctor.jpg" alt="Área médica" /></div>
        </div>
      </div>
      <div class="card">
        <div class="card__body">
          <div class="chips mb" id="medChips">
            ${filters.map(f => `<button class="chip ${f === this.filter ? 'is-active' : ''}" data-f="${f}">${f}</button>`).join('')}
          </div>
          <div class="toolbar">
            <div class="search"><input id="medSearch" placeholder="Buscar por ID, nombre o propietario…" value="${Utils.esc(this.search)}"></div>
            <input type="date" id="medDate" value="${this.searchDate}" data-tip="Filtrar por fecha de registro">
            <button class="btn btn--ghost btn--sm" id="medClear">Limpiar</button>
          </div>
        </div>
        <div class="card__body--flush" id="medTable"></div>
      </div>`;

    this.renderTable();

    // Filtros por estado
    root.querySelectorAll('#medChips .chip').forEach(c =>
      c.addEventListener('click', () => { this.filter = c.dataset.f; Router.go('medical'); }));
    // Buscadores
    const s = root.querySelector('#medSearch');
    s.addEventListener('input', () => { this.search = s.value; this.renderTable(); });
    const d = root.querySelector('#medDate');
    d.addEventListener('change', () => { this.searchDate = d.value; this.renderTable(); });
    root.querySelector('#medClear').addEventListener('click', () => {
      this.search = ''; this.searchDate = ''; s.value = ''; d.value = ''; this.renderTable();
    });
  },

  getList() {
    let list = [...DB.pets];
    const map = { 'Pendientes': 'Pendiente', 'Atendidas': 'Atendido', 'Reagendadas': 'Reagendado', 'Controles Pendientes': 'Control Pendiente' };
    if (this.filter !== 'Todas') list = list.filter(p => p.estado === map[this.filter]);
    const q = this.search.toLowerCase().trim();
    if (q) list = list.filter(p => p.id.toLowerCase().includes(q) ||
      p.nombre.toLowerCase().includes(q) || p.prop_nombre.toLowerCase().includes(q));
    if (this.searchDate) list = list.filter(p => p.fecha_registro === this.searchDate);
    return list;
  },

  renderTable() {
    const list = this.getList();
    const wrap = document.getElementById('medTable');
    if (!list.length) { wrap.innerHTML = `<div class="tbl__empty" style="padding:40px">No hay pacientes que coincidan con el filtro.</div>`; return; }
    wrap.innerHTML = `<div class="table__wrap"><table class="tbl"><thead><tr>
      <th>ID</th><th>Estado</th><th>Nombre</th><th>Especie</th><th>Edad</th>
      <th>Propietario</th><th>F. Registro</th><th>Última Atención</th></tr></thead><tbody>
      ${list.map(p => {
        const fichas = DB.fichas.filter(f => f.petId === p.id).sort(Utils.byDateDesc);
        const last = fichas[0];
        return `<tr class="row--click" data-dbl="${p.id}" title="Doble clic para abrir ficha">
          <td><span class="tag-id">${p.id}</span></td>
          <td>${estadoBadge(p.estado)}</td>
          <td>${Utils.speciesIcon(p.especie)} <strong>${Utils.esc(p.nombre)}</strong></td>
          <td>${Utils.esc(p.especie)}</td>
          <td>${Utils.esc(p.edad)}</td>
          <td>${Utils.esc(p.prop_nombre)}</td>
          <td>${Utils.fmtDate(p.fecha_registro)}</td>
          <td>${last ? Utils.fmtDate(last.fecha) : '—'}</td></tr>`;
      }).join('')}</tbody></table></div>`;

    // Doble clic → abrir/crear ficha
    wrap.querySelectorAll('[data-dbl]').forEach(tr =>
      tr.addEventListener('dblclick', () => this.openFicha(tr.dataset.dbl)));
  },

  /* ---------- Abrir o crear ficha clínica ----------
     Regla: si existe una ficha ABIERTA para la mascota → abrir esa misma.
     Si no existe → crear una nueva. Nunca duplicar fichas abiertas. */
  openFicha(petId) {
    const p = petById(petId);
    if (!p) return;
    let ficha = DB.fichas.find(f => f.petId === petId && f.estado === 'Abierta');
    if (!ficha) {
      ficha = {
        id: Utils.genId('ficha', 'FC'),
        petId,
        fecha: Utils.todayISO(),
        hora: Utils.timeNow(),
        tipo: '', motivo: '', signos: '', examen: '', diagnostico: '',
        tratamiento: '', medicamentos: '', observaciones: '',
        resultado: '', estado: 'Abierta'
      };
      DB.fichas.push(ficha);
      UI.toast(`Nueva ficha ${ficha.id} creada para ${p.nombre}.`, 'info');
    }
    this.renderFicha(ficha, p);
  },

  openFichaById(fichaId) {
    const f = fichaById(fichaId);
    if (f) this.renderFicha(f, petById(f.petId));
  },

  renderFicha(f, p) {
    const readonly = f.estado === 'Cerrada';
    const ro = readonly ? 'readonly disabled' : '';
    const tipoOpts = TIPOS_ATENCION.map(t => `<option ${t === f.tipo ? 'selected' : ''}>${t}</option>`).join('');

    const body = `
      ${readonly ? `<div class="readonly-note">🔒 Esta ficha está <b>cerrada</b> y es de solo lectura.</div>` : ''}
      <div class="spread mb">
        <div>
          <div class="spread" style="gap:8px">
            <span class="tag-id">${f.id}</span> ${estadoBadge(f.estado)} ${estadoBadge(p.estado)}
          </div>
          <h3 style="margin-top:6px">${Utils.speciesIcon(p.especie)} ${Utils.esc(p.nombre)} · <span class="tag-id">${p.id}</span></h3>
          <p class="muted">${Utils.esc(p.especie)} · ${Utils.esc(p.raza)} · ${Utils.esc(p.sexo)} · ${Utils.esc(p.edad)} año(s) · ${Utils.esc(p.peso)} kg</p>
        </div>
        <button class="btn btn--ghost btn--sm" data-hist="${p.id}">📋 Historial</button>
      </div>

      <form id="fichaForm" novalidate>
        <fieldset class="form__section">
          <legend>Datos de la atención</legend>
          <div class="form__grid--3 form__grid">
            <div class="field field--readonly"><label>ID Ficha</label><input value="${f.id}" readonly></div>
            <div class="field field--readonly"><label>Fecha</label><input value="${Utils.fmtDate(f.fecha)}" readonly></div>
            <div class="field field--readonly"><label>Hora</label><input value="${f.hora}" readonly></div>
          </div>
          <div class="field field--full"><label>Tipo de Atención <span class="req">*</span></label>
            <select name="tipo" ${ro}><option value="">Seleccione…</option>${tipoOpts}</select><div class="field__err"></div></div>
        </fieldset>

        <fieldset class="form__section">
          <legend>Datos clínicos</legend>
          <div class="form__grid">
            <div class="field field--full"><label>Motivo de Consulta</label>
              <textarea name="motivo" ${ro}>${Utils.esc(f.motivo)}</textarea></div>
            <div class="field field--full"><label>Signos Clínicos</label>
              <textarea name="signos" ${ro}>${Utils.esc(f.signos)}</textarea></div>
            <div class="field field--full"><label>Examen Físico</label>
              <textarea name="examen" ${ro}>${Utils.esc(f.examen)}</textarea></div>
            <div class="field field--full"><label>Diagnóstico</label>
              <textarea name="diagnostico" ${ro}>${Utils.esc(f.diagnostico)}</textarea></div>
            <div class="field field--full"><label>Tratamiento</label>
              <textarea name="tratamiento" ${ro}>${Utils.esc(f.tratamiento)}</textarea></div>
            <div class="field field--full"><label>Medicamentos</label>
              <textarea name="medicamentos" ${ro}>${Utils.esc(f.medicamentos)}</textarea></div>
            <div class="field field--full"><label>Observaciones</label>
              <textarea name="observaciones" ${ro}>${Utils.esc(f.observaciones)}</textarea></div>
          </div>
        </fieldset>

        ${readonly ? `
        <fieldset class="form__section">
          <legend>Resultado</legend>
          <p><b>${Utils.esc(f.resultado) || '—'}</b></p>
        </fieldset>` : `
        <fieldset class="form__section">
          <legend>Resultado de la Atención <span class="req">*</span></legend>
          <div class="result-opts" id="resultOpts">
            <div class="result-opt" data-res="Alta"><span>🏠</span>Alta</div>
            <div class="result-opt" data-res="Reposo"><span>🛌</span>Reposo</div>
            <div class="result-opt" data-res="Reagendar"><span>🔁</span>Reagendar</div>
          </div>
          <div class="field__err" id="resErr" style="text-align:center"></div>
        </fieldset>

        <div class="form__actions">
          <button type="button" class="btn btn--ghost" data-close="modal">Cerrar</button>
          <button type="button" class="btn btn--teal" id="saveDraft">💾 Guardar Avance</button>
          <button type="submit" class="btn btn--green">✔ Finalizar Atención</button>
        </div>`}
      </form>`;

    UI.openModal('🩺 Ficha Clínica', body, { wide: true });

    if (readonly) return;

    const form = document.getElementById('fichaForm');
    let selectedResult = '';

    // Selección de resultado
    form.querySelectorAll('#resultOpts .result-opt').forEach(opt => {
      opt.addEventListener('click', () => {
        form.querySelectorAll('.result-opt').forEach(o => o.classList.remove('is-sel'));
        opt.classList.add('is-sel');
        selectedResult = opt.dataset.res;
        document.getElementById('resErr').textContent = '';
      });
    });

    const collect = () => {
      const g = n => Utils.trim(form.elements[n].value);
      return { tipo: g('tipo'), motivo: g('motivo'), signos: g('signos'), examen: g('examen'),
        diagnostico: g('diagnostico'), tratamiento: g('tratamiento'),
        medicamentos: g('medicamentos'), observaciones: g('observaciones') };
    };

    // Guardar avance (sin cerrar)
    document.getElementById('saveDraft').addEventListener('click', () => {
      Object.assign(f, collect());
      UI.toast(`Avance de ficha ${f.id} guardado.`, 'success');
      Router.refresh();
    });

    // Finalizar → aplica regla de resultado
    form.addEventListener('submit', e => {
      e.preventDefault();
      const data = collect();
      // Validar tipo obligatorio
      const tipoField = form.querySelector('[name=tipo]').closest('.field');
      if (!data.tipo) {
        tipoField.classList.add('has-error');
        tipoField.querySelector('.field__err').textContent = 'El tipo de atención es obligatorio.';
        UI.toast('Selecciona el tipo de atención.', 'error'); return;
      } else { tipoField.classList.remove('has-error'); tipoField.querySelector('.field__err').textContent = ''; }

      if (!selectedResult) {
        document.getElementById('resErr').textContent = 'Selecciona un resultado.';
        UI.toast('Selecciona el resultado de la atención.', 'error'); return;
      }
      Object.assign(f, data);
      this.applyResult(f, selectedResult);
    });
  },

  /* ---------- Regla automática de resultado ---------- */
  applyResult(f, result) {
    const p = petById(f.petId);
    f.resultado = result;

    if (result === 'Alta') {
      // Cerrar ficha → paciente Atendido
      f.estado = 'Cerrada';
      p.estado = 'Atendido';
      UI.toast(`Atención finalizada. ${p.nombre} pasa a "Atendido".`, 'success');
      UI.closeModal('modal');
      Router.refresh();
      return;
    }

    // Reposo o Reagendar → pedir fecha/hora en calendario (modal2)
    const isReposo = result === 'Reposo';
    this.askSchedule({
      title: isReposo ? '🛌 Programar Control (Reposo)' : '🔁 Reagendar Atención',
      needMotivo: !isReposo, // Reagendar pide "Motivo", Reposo pide "Observaciones"
      onConfirm: ({ fecha, hora, extra }) => {
        // Crear reserva automáticamente
        const reserva = {
          id: Utils.genId('reserva', 'RSV'),
          petId: p.id, fecha, hora,
          tipo: isReposo ? 'Control' : (f.tipo || 'Consulta General'),
          motivo: extra,
          estado: 'Agendada',
          origen: isReposo ? 'Reposo' : 'Reagendar',
          fichaOrigen: f.id
        };
        DB.reservas.push(reserva);

        // Cerrar la ficha actual y actualizar estado del paciente
        f.estado = 'Cerrada';
        p.estado = isReposo ? 'Control Pendiente' : 'Reagendado';

        UI.toast(`Reserva ${reserva.id} creada para el ${Utils.fmtDate(fecha)} ${hora}. ${p.nombre} → "${p.estado}".`, 'success');
        UI.closeModal('modal2');
        UI.closeModal('modal');
        Router.refresh();
      }
    });
  },

  /* ---------- Diálogo de calendario para agendar ---------- */
  askSchedule({ title, needMotivo, onConfirm }) {
    let picked = Utils.todayISO();
    const body = UI.openModal(title, `
      <p class="muted mb">Selecciona la fecha, hora y ${needMotivo ? 'motivo' : 'observaciones'} de la nueva reserva.</p>
      <div id="pickerHost" class="mb"></div>
      <div class="form__grid">
        <div class="field"><label>Fecha seleccionada</label><input id="schFecha" type="date" value="${picked}"></div>
        <div class="field"><label>Hora <span class="req">*</span></label><input id="schHora" type="time" value="09:00"></div>
        <div class="field field--full"><label>${needMotivo ? 'Motivo' : 'Observaciones'}</label>
          <textarea id="schExtra" placeholder="${needMotivo ? 'Motivo del reagendamiento…' : 'Indicaciones de reposo…'}"></textarea></div>
      </div>
      <div class="form__actions">
        <button class="btn btn--ghost" data-close="modal2">Cancelar</button>
        <button class="btn btn--green" id="schConfirm">📅 Crear Reserva</button>
      </div>`, { id: 'modal2' });

    // Mini calendario visual sincronizado con el input date
    const host = body.querySelector('#pickerHost');
    const fechaInput = body.querySelector('#schFecha');
    const renderPicker = () => Calendar.renderPicker(host, picked, iso => {
      picked = iso; fechaInput.value = iso; renderPicker();
    });
    renderPicker();
    fechaInput.addEventListener('change', () => { picked = fechaInput.value; renderPicker(); });

    body.querySelector('#schConfirm').addEventListener('click', () => {
      const hora = body.querySelector('#schHora').value;
      const extra = Utils.trim(body.querySelector('#schExtra').value);
      if (!picked || !hora) { UI.toast('Indica fecha y hora.', 'error'); return; }
      onConfirm({ fecha: picked, hora, extra });
    });
  }
};

/* =====================================================================
   8. CALENDAR / AGENDA
   ===================================================================== */
const Calendar = {
  /* Mini calendario selector reutilizable */
  renderPicker(host, selectedISO, onPick) {
    const base = new Date((selectedISO || Utils.todayISO()) + 'T00:00:00');
    const y = base.getFullYear(), mo = base.getMonth();
    const first = new Date(y, mo, 1);
    const startDow = (first.getDay() + 6) % 7; // lunes=0
    const days = new Date(y, mo + 1, 0).getDate();
    const monthName = first.toLocaleDateString('es', { month: 'long', year: 'numeric' });
    const dow = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa', 'Do'];
    let cells = '';
    for (let i = 0; i < startDow; i++) cells += `<div class="picker__day is-out"></div>`;
    for (let d = 1; d <= days; d++) {
      const iso = Utils.toISO(new Date(y, mo, d));
      const cls = [(iso === selectedISO ? 'is-sel' : ''), (iso === Utils.todayISO() ? 'is-today' : '')].join(' ');
      cells += `<div class="picker__day ${cls}" data-iso="${iso}">${d}</div>`;
    }
    host.innerHTML = `
      <div class="picker">
        <div class="picker__head">
          <button class="iconbtn" data-mv="-1">‹</button>
          <strong style="text-transform:capitalize">${monthName}</strong>
          <button class="iconbtn" data-mv="1">›</button>
        </div>
        <div class="picker__grid">${dow.map(d => `<div class="picker__dow">${d}</div>`).join('')}${cells}</div>
      </div>`;
    host.querySelectorAll('.picker__day[data-iso]').forEach(c =>
      c.addEventListener('click', () => onPick(c.dataset.iso)));
    host.querySelectorAll('[data-mv]').forEach(b =>
      b.addEventListener('click', () => {
        const nd = new Date(y, mo + Number(b.dataset.mv), 1);
        onPick(Utils.toISO(nd)); // mueve el mes manteniendo lógica de selección
      }));
  }
};

const Agenda = {
  view: 'mes', // 'dia' | 'semana' | 'mes'
  cursor: Utils.todayISO(),

  createReservation({ petId, petData, fecha, hora, tipo, motivo, estado = 'Agendada', origen = 'Manual' }) {
    let pet = petId ? petById(petId) : null;
    if (!pet && petData) {
      pet = {
        id: Utils.genId('pet', 'MAS'),
        fecha_registro: Utils.todayISO(),
        nombre: Utils.trim(petData.nombre),
        especie: Utils.trim(petData.especie),
        edad: Utils.trim(petData.edad),
        fecha_nac: Utils.trim(petData.fecha_nac),
        sexo: Utils.trim(petData.sexo),
        raza: Utils.trim(petData.raza),
        peso: Utils.trim(petData.peso),
        color: Utils.trim(petData.color),
        prop_nombre: Utils.trim(petData.prop_nombre),
        prop_tel: Utils.trim(petData.prop_tel),
        prop_email: Utils.trim(petData.prop_email),
        prop_dir: Utils.trim(petData.prop_dir),
        estado: 'Pendiente',
        fichas: []
      };
      DB.pets.push(pet);
    }
    if (!pet) return null;

    const reservation = {
      id: Utils.genId('reserva', 'RSV'),
      petId: pet.id,
      fecha,
      hora,
      tipo: Utils.trim(tipo) || 'Consulta General',
      motivo: Utils.trim(motivo) || '',
      estado,
      origen
    };
    DB.reservas.push(reservation);
    return reservation;
  },

  render(root) {
    root.innerHTML = `
      <div class="page__head">
        <div class="page__head__content">
          <div><h2>Agenda</h2><p>Gestión de reservas y controles</p></div>
          <div class="page__head__media"><img src="AAgenda.jpg" alt="Agenda clínica" /></div>
        </div>
        <div class="page__actions">
          <button class="btn btn--green btn--sm" id="agendaNewReserva">➕ Generar Reserva</button>
          <div class="chips">
            ${['dia', 'semana', 'mes'].map(v => `<button class="chip ${v === this.view ? 'is-active' : ''}" data-view="${v}">${{ dia: 'Día', semana: 'Semana', mes: 'Mes' }[v]}</button>`).join('')}
          </div>
        </div>
      </div>
      <div id="agendaHost"></div>`;
    root.querySelectorAll('.chips .chip').forEach(c =>
      c.addEventListener('click', () => { this.view = c.dataset.view; Router.go('agenda'); }));
    root.querySelector('#agendaNewReserva').addEventListener('click', () => this.openCreateReserva());
    this.renderView(document.getElementById('agendaHost'));
  },

  renderView(host) {
    if (this.view === 'mes') this.renderMonth(host);
    else this.renderList(host);
  },

  navBtns() {
    return `<div class="cal__nav">
      <button class="iconbtn" data-nav="-1">‹</button>
      <button class="btn btn--ghost btn--sm" data-nav="0">Hoy</button>
      <button class="iconbtn" data-nav="1">›</button></div>`;
  },

  shift(dir) {
    const d = new Date(this.cursor + 'T00:00:00');
    if (dir === 0) { this.cursor = Utils.todayISO(); }
    else if (this.view === 'mes') d.setMonth(d.getMonth() + dir), this.cursor = Utils.toISO(d);
    else if (this.view === 'semana') d.setDate(d.getDate() + 7 * dir), this.cursor = Utils.toISO(d);
    else d.setDate(d.getDate() + dir), this.cursor = Utils.toISO(d);
    this.renderView(document.getElementById('agendaHost'));
  },

  bindNav(host) {
    host.querySelectorAll('[data-nav]').forEach(b =>
      b.addEventListener('click', () => this.shift(Number(b.dataset.nav))));
  },

  /* Vista mensual tipo calendario */
  renderMonth(host) {
    const base = new Date(this.cursor + 'T00:00:00');
    const y = base.getFullYear(), mo = base.getMonth();
    const first = new Date(y, mo, 1);
    const startDow = (first.getDay() + 6) % 7;
    const days = new Date(y, mo + 1, 0).getDate();
    const dow = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    let cells = '';
    // días del mes anterior (relleno)
    const prevDays = new Date(y, mo, 0).getDate();
    for (let i = startDow - 1; i >= 0; i--)
      cells += `<div class="cal__cell is-out"><span class="cal__day">${prevDays - i}</span></div>`;
    for (let d = 1; d <= days; d++) {
      const iso = Utils.toISO(new Date(y, mo, d));
      const evs = DB.reservas.filter(r => r.fecha === iso).sort((a, b) => a.hora.localeCompare(b.hora));
      const isToday = iso === Utils.todayISO();
      const evsHTML = evs.slice(0, 3).map(r => {
        const p = petById(r.petId);
        const cls = { 'En Espera': 'is-espera', 'Atendida': 'is-att', 'Cancelada': 'is-cancel' }[r.estado] || '';
        return `<div class="cal__ev ${cls}" data-res="${r.id}" title="${r.hora} · ${p ? Utils.esc(p.nombre) : ''} · ${Utils.esc(r.tipo)}">${r.hora} ${p ? Utils.esc(p.nombre) : ''}</div>`;
      }).join('');
      const more = evs.length > 3 ? `<div class="cal__more">+${evs.length - 3} más</div>` : '';
      cells += `<div class="cal__cell ${isToday ? 'is-today' : ''}"><span class="cal__day">${d}</span>${evsHTML}${more}</div>`;
    }
    const monthName = first.toLocaleDateString('es', { month: 'long', year: 'numeric' });
    host.innerHTML = `<div class="cal">
      <div class="cal__head"><h3>${monthName}</h3>${this.navBtns()}</div>
      <div class="cal__grid">${dow.map(d => `<div class="cal__dow">${d}</div>`).join('')}${cells}</div>
    </div>`;
    this.bindNav(host);
    this.bindEvents(host);
  },

  /* Vistas día y semana como lista de slots */
  renderList(host) {
    let start, end, label;
    const c = new Date(this.cursor + 'T00:00:00');
    if (this.view === 'dia') {
      start = end = this.cursor;
      label = Utils.fmtDateLong(this.cursor);
    } else {
      const dow = (c.getDay() + 6) % 7;
      const s = new Date(c); s.setDate(c.getDate() - dow);
      const e = new Date(s); e.setDate(s.getDate() + 6);
      start = Utils.toISO(s); end = Utils.toISO(e);
      label = `${Utils.fmtDate(start)} — ${Utils.fmtDate(end)}`;
    }
    const evs = DB.reservas.filter(r => r.fecha >= start && r.fecha <= end)
      .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));

    host.innerHTML = `<div class="cal">
      <div class="cal__head"><h3>${label}</h3>${this.navBtns()}</div>
      <div class="card__body">
        ${evs.length ? `<div class="agenda__list">${evs.map(r => {
          const p = petById(r.petId);
          return `<div class="slot" data-res="${r.id}">
            <div class="slot__time">${r.hora}</div>
            <div class="slot__info">
              <strong>${p ? Utils.speciesIcon(p.especie) + ' ' + Utils.esc(p.nombre) : '—'}</strong>
              <small>${this.view === 'semana' ? Utils.fmtDate(r.fecha) + ' · ' : ''}${Utils.esc(r.tipo)} · Propietario: ${p ? Utils.esc(p.prop_nombre) : '—'}</small>
            </div>
            ${estadoBadge(r.estado)}
          </div>`;
        }).join('')}</div>`
        : `<p class="muted center" style="padding:30px">No hay reservas en este período.</p>`}
      </div></div>`;
    this.bindNav(host);
    this.bindEvents(host);
  },

  /* Click y doble clic en reservas */
  bindEvents(host) {
    host.querySelectorAll('[data-res]').forEach(el => {
      el.addEventListener('click', () => this.openReserva(el.dataset.res));
      el.addEventListener('dblclick', () => {
        const r = DB.reservas.find(x => x.id === el.dataset.res);
        if (r) Medical.openFicha(r.petId); // doble clic → abrir ficha clínica
      });
    });
  },

  openCreateReserva() {
    const body = UI.openModal('➕ Crear Reserva', `
      <div class="form">
        <div class="field">
          <label>Paciente</label>
          <div class="chips mb" id="resPetMode">
            <button type="button" class="chip is-active" data-mode="existing">Paciente ya registrado</button>
            <button type="button" class="chip" data-mode="new">Paciente nuevo</button>
          </div>
        </div>
        <div id="resExistingBlock">
          <div class="field">
            <label>Ingresar ID del paciente</label>
            <input id="resPetId" placeholder="MAS-0001">
          </div>
          <div class="field">
            <label>o seleccionar de la lista</label>
            <select id="resPetSelect">
              <option value="">Seleccione un paciente…</option>
              ${DB.pets.map(p => `<option value="${p.id}">${Utils.esc(p.id)} · ${Utils.esc(p.nombre)} · ${Utils.esc(p.prop_nombre)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div id="resNewBlock" style="display:none">
          <div class="form__grid">
            <div class="field"><label>Nombre</label><input id="resNewNombre"></div>
            <div class="field"><label>Especie</label><select id="resNewEspecie">${ESPECIES.map(e => `<option value="${e}">${e}</option>`).join('')}</select></div>
            <div class="field"><label>Edad</label><input id="resNewEdad" type="number" min="0"></div>
            <div class="field"><label>Fecha de nacimiento</label><input id="resNewFechaNac" type="date"></div>
            <div class="field"><label>Sexo</label><select id="resNewSexo"><option value="Macho">Macho</option><option value="Hembra">Hembra</option></select></div>
            <div class="field"><label>Raza</label><input id="resNewRaza"></div>
            <div class="field"><label>Peso (kg)</label><input id="resNewPeso" type="number" step="0.1"></div>
            <div class="field"><label>Color</label><input id="resNewColor"></div>
            <div class="field"><label>Propietario</label><input id="resNewPropNombre"></div>
            <div class="field"><label>Teléfono</label><input id="resNewPropTel"></div>
            <div class="field"><label>Correo</label><input id="resNewPropEmail" type="email"></div>
            <div class="field"><label>Dirección</label><input id="resNewPropDir"></div>
          </div>
        </div>
        <div class="form__grid mt">
          <div class="field"><label>Fecha</label><input id="resFecha" type="date" value="${this.cursor}"></div>
          <div class="field"><label>Hora</label><input id="resHora" type="time" value="09:00"></div>
          <div class="field"><label>Tipo de atención</label><select id="resTipo">${TIPOS_ATENCION.map(t => `<option value="${t}">${t}</option>`).join('')}</select></div>
          <div class="field field--full"><label>Motivo / Observaciones</label><textarea id="resMotivo" placeholder="Ej: Control postoperatorio"></textarea></div>
        </div>
      </div>
      <div class="form__actions">
        <button class="btn btn--ghost" data-close="modal">Cancelar</button>
        <button class="btn btn--green" id="resCreate">💾 Crear Reserva</button>
      </div>`, { wide: true });

    const modeButtons = body.querySelectorAll('#resPetMode .chip');
    const existingBlock = body.querySelector('#resExistingBlock');
    const newBlock = body.querySelector('#resNewBlock');

    modeButtons.forEach(btn => btn.addEventListener('click', () => {
      modeButtons.forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      const mode = btn.dataset.mode;
      existingBlock.style.display = mode === 'existing' ? 'block' : 'none';
      newBlock.style.display = mode === 'new' ? 'block' : 'none';
    }));

    body.querySelector('#resCreate').addEventListener('click', () => {
      const mode = body.querySelector('#resPetMode .chip.is-active').dataset.mode;
      const fecha = body.querySelector('#resFecha').value;
      const hora = body.querySelector('#resHora').value;
      const tipo = body.querySelector('#resTipo').value;
      const motivo = Utils.trim(body.querySelector('#resMotivo').value);

      if (!fecha || !hora) { UI.toast('Indica fecha y hora.', 'error'); return; }

      let petId = Utils.trim(body.querySelector('#resPetId').value);
      const selectedPetId = Utils.trim(body.querySelector('#resPetSelect').value);
      if (selectedPetId) petId = selectedPetId;

      if (mode === 'existing') {
        if (!petId) { UI.toast('Selecciona o ingresa un paciente registrado.', 'error'); return; }
        if (!petById(petId)) { UI.toast('No existe un paciente con ese ID.', 'error'); return; }
      }

      const petData = mode === 'new' ? {
        nombre: Utils.trim(body.querySelector('#resNewNombre').value),
        especie: Utils.trim(body.querySelector('#resNewEspecie').value),
        edad: Utils.trim(body.querySelector('#resNewEdad').value),
        fecha_nac: Utils.trim(body.querySelector('#resNewFechaNac').value),
        sexo: Utils.trim(body.querySelector('#resNewSexo').value),
        raza: Utils.trim(body.querySelector('#resNewRaza').value),
        peso: Utils.trim(body.querySelector('#resNewPeso').value),
        color: Utils.trim(body.querySelector('#resNewColor').value),
        prop_nombre: Utils.trim(body.querySelector('#resNewPropNombre').value),
        prop_tel: Utils.trim(body.querySelector('#resNewPropTel').value),
        prop_email: Utils.trim(body.querySelector('#resNewPropEmail').value),
        prop_dir: Utils.trim(body.querySelector('#resNewPropDir').value)
      } : null;

      const reservation = this.createReservation({ petId, petData, fecha, hora, tipo, motivo });
      if (!reservation) { UI.toast('No fue posible crear la reserva.', 'error'); return; }

      UI.toast(`Reserva ${reservation.id} creada correctamente.`, 'success');
      UI.closeModal('modal');
      Router.refresh();
    });
  },

  /* Detalle de reserva con cambio de estado */
  openReserva(id) {
    const r = DB.reservas.find(x => x.id === id);
    if (!r) return;
    const p = petById(r.petId);
    const estados = ['Agendada', 'En Espera', 'Atendida', 'Cancelada'];
    const body = UI.openModal('📅 Detalle de Reserva', `
      <div class="spread mb">
        <div><span class="tag-id">${r.id}</span> ${estadoBadge(r.estado)}</div>
      </div>
      <div class="stat-line"><span>Mascota</span><b>${p ? Utils.speciesIcon(p.especie) + ' ' + Utils.esc(p.nombre) : '—'}</b></div>
      <div class="stat-line"><span>Propietario</span><b>${p ? Utils.esc(p.prop_nombre) : '—'}</b></div>
      <div class="stat-line"><span>Fecha</span><b>${Utils.fmtDate(r.fecha)}</b></div>
      <div class="stat-line"><span>Hora</span><b>${r.hora}</b></div>
      <div class="stat-line"><span>Tipo de Atención</span><b>${Utils.esc(r.tipo)}</b></div>
      ${r.motivo ? `<div class="stat-line"><span>Motivo/Obs.</span><b>${Utils.esc(r.motivo)}</b></div>` : ''}
      <div class="field mt"><label>Cambiar estado</label>
        <select id="resEstado">${estados.map(s => `<option ${s === r.estado ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      <div class="form__actions">
        <button class="btn btn--ghost" data-close="modal">Cerrar</button>
        <button class="btn btn--teal" id="resOpenFicha">🩺 Abrir Ficha</button>
        <button class="btn btn--green" id="resSave">💾 Guardar</button>
      </div>`);
    body.querySelector('#resSave').addEventListener('click', () => {
      r.estado = body.querySelector('#resEstado').value;
      UI.toast(`Reserva ${r.id} actualizada a "${r.estado}".`, 'success');
      UI.closeModal('modal'); Router.refresh();
    });
    body.querySelector('#resOpenFicha').addEventListener('click', () => {
      UI.closeModal('modal'); Medical.openFicha(r.petId);
    });
  }
};

/* =====================================================================
   9. STATS — tarjetas + tablas + gráficos
   ===================================================================== */
const Stats = {
  render(root) {
    const m = Dashboard.metrics();
    const cards = [
      ['Total Mascotas', m.total, '🐾'], ['Total Fichas Clínicas', m.totalFichas, '📄'],
      ['Pacientes Pendientes', m.pendientes, '⏳'], ['Pacientes Atendidos', m.atendidos, '✅'],
      ['Pacientes Reagendados', m.reagendados, '🔁'], ['Controles Pendientes', m.controles, '🩹'],
      ['Vacunas', m.vacunas, '💉'], ['Desparasitaciones', m.desparasitaciones, '🪱'],
      ['Atenciones del Día', m.atencionesHoy, '📆']
    ];

    root.innerHTML = `
      <div class="page__head"><div><h2>Estadísticas</h2><p>Indicadores actualizados en tiempo real</p></div></div>

      <div class="grid grid--kpi mb">
        ${cards.map(([l, v, i]) => `<div class="kpi" style="--accent:var(--teal-600)">
          <div class="kpi__icon">${i}</div>
          <div class="kpi__meta"><div class="kpi__value">${v}</div><div class="kpi__label">${l}</div></div></div>`).join('')}
      </div>

      <div class="grid grid--2 mb">
        <div class="card"><div class="card__head"><h3>📊 Atenciones por Tipo</h3></div>
          <div class="card__body chart__box"><canvas id="chTipos" width="560" height="300"></canvas></div></div>
        <div class="card"><div class="card__head"><h3>🥧 Mascotas por Especie</h3></div>
          <div class="card__body chart__box"><canvas id="chEspecies" width="560" height="300"></canvas><div id="legEspecies" class="legend"></div></div></div>
      </div>

      <div class="grid grid--2 mb">
        <div class="card"><div class="card__head"><h3>📈 Resultado de las Atenciones</h3></div>
          <div class="card__body chart__box"><canvas id="chResultados" width="560" height="300"></canvas></div></div>
        <div class="card"><div class="card__head"><h3>📉 Registros de Mascotas por Fecha</h3></div>
          <div class="card__body chart__box"><canvas id="chRegistros" width="560" height="300"></canvas></div></div>
      </div>

      <div class="grid grid--2 mb">
        <div class="card"><div class="card__head"><h3>💉 Vacunas Aplicadas por Período</h3></div>
          <div class="card__body chart__box"><canvas id="chVacunas" width="560" height="300"></canvas></div></div>
        <div class="card"><div class="card__head"><h3>🪱 Desparasitaciones por Período</h3></div>
          <div class="card__body chart__box"><canvas id="chDespar" width="560" height="300"></canvas></div></div>
      </div>

      <div class="grid grid--3 mb">
        <div class="card"><div class="card__head"><h3>Por Tipo de Atención</h3></div>
          <div class="card__body">${this.statLines(this.countBy(DB.fichas, 'tipo', TIPOS_ATENCION))}</div></div>
        <div class="card"><div class="card__head"><h3>Por Especie</h3></div>
          <div class="card__body">${this.statLines(this.countBy(DB.pets, 'especie', ESPECIES))}</div></div>
        <div class="card"><div class="card__head"><h3>Por Resultado</h3></div>
          <div class="card__body">${this.statLines({ Altas: this.res('Alta'), Reposos: this.res('Reposo'), Reagendados: this.res('Reagendar') })}</div></div>
      </div>

      <div class="grid grid--2 mb">
        <div class="card"><div class="card__head"><h3>🩺 Últimas Atenciones</h3></div><div class="card__body--flush">${this.tblFichas([...DB.fichas].sort(Utils.byDateDesc).slice(0, 6))}</div></div>
        <div class="card"><div class="card__head"><h3>🐣 Últimos Pacientes Registrados</h3></div><div class="card__body--flush">${this.tblPets([...DB.pets].slice(-6).reverse())}</div></div>
      </div>

      <div class="grid grid--2 mb">
        <div class="card"><div class="card__head"><h3>🔁 Pacientes Reagendados</h3></div><div class="card__body--flush">${this.tblPets(DB.pets.filter(p => p.estado === 'Reagendado'))}</div></div>
        <div class="card"><div class="card__head"><h3>🩹 Próximos Controles</h3></div><div class="card__body--flush">${this.tblReservas(DB.reservas.filter(r => r.origen === 'Reposo' && r.fecha >= Utils.todayISO()))}</div></div>
      </div>

      <div class="grid grid--2">
        <div class="card"><div class="card__head"><h3>💉 Vacunas Aplicadas</h3></div><div class="card__body--flush">${this.tblFichas(DB.fichas.filter(f => f.tipo === 'Vacunación'))}</div></div>
        <div class="card"><div class="card__head"><h3>💉 Próximas Vacunas</h3></div><div class="card__body--flush">${this.tblReservas(DB.reservas.filter(r => /vacun/i.test(r.tipo) && r.fecha >= Utils.todayISO()))}</div></div>
      </div>
      <div class="grid grid--2 mt">
        <div class="card"><div class="card__head"><h3>🪱 Desparasitaciones</h3></div><div class="card__body--flush">${this.tblFichas(DB.fichas.filter(f => f.tipo === 'Desparasitación'))}</div></div>
      </div>`;

    // Dibujar gráficos tras montar el DOM
    this.drawCharts();
  },

  /* Cuenta ocurrencias de un campo dentro de un conjunto */
  countBy(arr, field, keys) {
    const o = {}; keys.forEach(k => o[k] = 0);
    arr.forEach(x => { if (o[x[field]] != null) o[x[field]]++; });
    return o;
  },
  res(r) { return DB.fichas.filter(f => f.resultado === r).length; },

  statLines(obj) {
    return Object.entries(obj).map(([k, v]) => `<div class="stat-line"><span>${k}</span><b>${v}</b></div>`).join('');
  },

  drawCharts() {
    const tipos = this.countBy(DB.fichas, 'tipo', TIPOS_ATENCION);
    Charts.bar('chTipos', Object.keys(tipos), Object.values(tipos), '#1976d2');

    const esp = this.countBy(DB.pets, 'especie', ESPECIES);
    Charts.pie('chEspecies', esp, 'legEspecies');

    Charts.bar('chResultados', ['Altas', 'Reposos', 'Reagendados'],
      [this.res('Alta'), this.res('Reposo'), this.res('Reagendar')],
      ['#2e9e6b', '#f0a437', '#7a6cf0']);

    // Registros por fecha (línea)
    const reg = {};
    DB.pets.forEach(p => { reg[p.fecha_registro] = (reg[p.fecha_registro] || 0) + 1; });
    const regKeys = Object.keys(reg).sort();
    Charts.line('chRegistros', regKeys.map(Utils.fmtDate), regKeys.map(k => reg[k]), '#0f8b8d');

    // Vacunas / desparasitaciones por período (mes)
    Charts.bar('chVacunas', ...this.byMonth('Vacunación'), '#0f8b8d');
    Charts.bar('chDespar', ...this.byMonth('Desparasitación'), '#2e9e6b');
  },

  /* Agrupa fichas de un tipo por mes YYYY-MM */
  byMonth(tipo) {
    const o = {};
    DB.fichas.filter(f => f.tipo === tipo).forEach(f => {
      const k = f.fecha.slice(0, 7); o[k] = (o[k] || 0) + 1;
    });
    const keys = Object.keys(o).sort();
    if (!keys.length) return [['—'], [0]];
    const labels = keys.map(k => { const [y, m] = k.split('-'); return `${['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'][+m - 1]} ${y.slice(2)}`; });
    return [labels, keys.map(k => o[k])];
  },

  /* Tablas compactas reutilizables */
  tblFichas(rows) {
    if (!rows.length) return `<div class="tbl__empty" style="padding:26px">Sin registros.</div>`;
    return `<div class="table__wrap"><table class="tbl"><thead><tr><th>Ficha</th><th>Mascota</th><th>Tipo</th><th>Fecha</th></tr></thead><tbody>
      ${rows.map(f => { const p = petById(f.petId); return `<tr><td><span class="tag-id">${f.id}</span></td><td>${p ? Utils.esc(p.nombre) : '—'}</td><td>${Utils.esc(f.tipo)}</td><td>${Utils.fmtDate(f.fecha)}</td></tr>`; }).join('')}</tbody></table></div>`;
  },
  tblPets(rows) {
    if (!rows.length) return `<div class="tbl__empty" style="padding:26px">Sin registros.</div>`;
    return `<div class="table__wrap"><table class="tbl"><thead><tr><th>ID</th><th>Nombre</th><th>Especie</th><th>Estado</th></tr></thead><tbody>
      ${rows.map(p => `<tr><td><span class="tag-id">${p.id}</span></td><td>${Utils.esc(p.nombre)}</td><td>${Utils.esc(p.especie)}</td><td>${estadoBadge(p.estado)}</td></tr>`).join('')}</tbody></table></div>`;
  },
  tblReservas(rows) {
    if (!rows.length) return `<div class="tbl__empty" style="padding:26px">Sin registros.</div>`;
    return `<div class="table__wrap"><table class="tbl"><thead><tr><th>Fecha</th><th>Hora</th><th>Mascota</th><th>Tipo</th></tr></thead><tbody>
      ${rows.sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora)).map(r => { const p = petById(r.petId); return `<tr><td>${Utils.fmtDate(r.fecha)}</td><td>${r.hora}</td><td>${p ? Utils.esc(p.nombre) : '—'}</td><td>${Utils.esc(r.tipo)}</td></tr>`; }).join('')}</tbody></table></div>`;
  }
};

/* =====================================================================
   10. CONFIG
   ===================================================================== */
const Config = {
  render(root) {
    const c = DB.config;
    let logoImg = c.logoImg; // estado temporal hasta guardar

    /* Pinta la miniatura del logo (imagen o emoji) */
    const previewHTML = () => logoImg
      ? `<img src="${logoImg}" alt="Logo">`
      : `<span>${Utils.esc(c.logo || '🐾')}</span>`;

    root.innerHTML = `
      <div class="page__head"><div><h2>Configuración</h2><p>Datos e imagen de la clínica</p></div></div>
      <div class="grid grid--2">
        <div class="card"><div class="card__head"><h3>🏥 Datos de la Clínica</h3></div>
          <div class="card__body">
            <form id="cfgForm" class="form">
              <div class="field"><label>Logo de la clínica</label>
                <div class="logo-drop" id="logoDrop" data-tip="Haz clic, arrastra o pega (Ctrl+V) una imagen">
                  <div class="logo-drop__preview" id="logoPrev">${previewHTML()}</div>
                  <div><strong>Subir, arrastrar o pegar imagen</strong></div>
                  <small class="muted">PNG, JPG o SVG · o presiona Ctrl+V para pegar</small>
                </div>
                <input type="file" id="logoFile" accept="image/*" hidden>
                <div class="mt" id="logoActions" style="display:${logoImg ? 'flex' : 'none'};gap:8px">
                  <button type="button" class="btn btn--ghost btn--sm" id="logoRemove">🗑️ Quitar imagen</button>
                </div>
              </div>
              <div class="field"><label>Logo alternativo (emoji o inicial)</label>
                <input name="logo" value="${Utils.esc(c.logo)}" maxlength="4">
                <small class="muted">Se usa si no hay imagen cargada.</small></div>
              <div class="field"><label>Nombre de la clínica</label><input name="nombre" value="${Utils.esc(c.nombre)}"></div>
              <div class="field"><label>Dirección</label><input name="direccion" value="${Utils.esc(c.direccion)}"></div>
              <div class="field"><label>Teléfono</label><input name="telefono" value="${Utils.esc(c.telefono)}"></div>
              <div class="field"><label>Correo</label><input name="correo" value="${Utils.esc(c.correo)}"></div>
              <div class="field"><label>Horario de atención</label><input name="horario" value="${Utils.esc(c.horario)}"></div>
              <div class="form__actions"><button type="submit" class="btn btn--green">💾 Guardar Configuración</button></div>
            </form>
          </div></div>
        <div class="card"><div class="card__head"><h3>👁 Vista previa</h3></div>
          <div class="card__body center">
            <div class="logo-drop__preview" style="width:110px;height:110px;font-size:56px;margin:0 auto 12px" id="cfgLogoPrev">${previewHTML()}</div>
            <h3 id="cfgNamePrev">${Utils.esc(c.nombre)}</h3>
            <p class="muted" id="cfgAddrPrev">${Utils.esc(c.direccion)}</p>
            <div class="divider"></div>
            <p class="muted">📞 <span id="cfgTelPrev">${Utils.esc(c.telefono)}</span></p>
            <p class="muted">✉️ <span id="cfgMailPrev">${Utils.esc(c.correo)}</span></p>
            <p class="muted">🕐 <span id="cfgHorPrev">${Utils.esc(c.horario)}</span></p>
          </div></div>
      </div>`;

    const form = root.querySelector('#cfgForm');
    const drop = root.querySelector('#logoDrop');
    const fileInput = root.querySelector('#logoFile');
    const actions = root.querySelector('#logoActions');

    /* Refresca ambas miniaturas del logo */
    const syncLogo = () => {
      root.querySelector('#logoPrev').innerHTML = previewHTML();
      root.querySelector('#cfgLogoPrev').innerHTML = previewHTML();
      actions.style.display = logoImg ? 'flex' : 'none';
    };

    /* Lee un archivo/blob de imagen y lo convierte a dataURL */
    const loadImage = file => {
      if (!file || !file.type.startsWith('image/')) { UI.toast('Selecciona un archivo de imagen válido.', 'error'); return; }
      if (file.size > 2 * 1024 * 1024) { UI.toast('La imagen supera 2 MB. Usa una más liviana.', 'error'); return; }
      const reader = new FileReader();
      reader.onload = e => { logoImg = e.target.result; syncLogo(); UI.toast('Imagen del logo cargada. Recuerda guardar.', 'info'); };
      reader.readAsDataURL(file);
    };

    // Clic para abrir el selector de archivos
    drop.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => loadImage(fileInput.files[0]));

    // Arrastrar y soltar
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('is-drag'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('is-drag'); }));
    drop.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; loadImage(f); });

    // Pegar imagen desde el portapapeles (Ctrl+V) mientras se está en Configuración
    if (this._pasteHandler) document.removeEventListener('paste', this._pasteHandler); // evita duplicados
    this._pasteHandler = e => {
      if (Router.current !== 'config') return;
      const items = (e.clipboardData || {}).items || [];
      for (const it of items) {
        if (it.type && it.type.startsWith('image/')) { loadImage(it.getAsFile()); e.preventDefault(); break; }
      }
    };
    document.addEventListener('paste', this._pasteHandler);

    // Quitar imagen (vuelve al emoji)
    root.querySelector('#logoRemove').addEventListener('click', () => { logoImg = ''; syncLogo(); UI.toast('Imagen del logo quitada.', 'info'); });

    // Vista previa en vivo de textos
    form.addEventListener('input', () => {
      c.logo = form.logo.value; // para que el emoji de respaldo se refleje al instante
      if (!logoImg) syncLogo();
      root.querySelector('#cfgNamePrev').textContent = form.nombre.value;
      root.querySelector('#cfgAddrPrev').textContent = form.direccion.value;
      root.querySelector('#cfgTelPrev').textContent = form.telefono.value;
      root.querySelector('#cfgMailPrev').textContent = form.correo.value;
      root.querySelector('#cfgHorPrev').textContent = form.horario.value;
    });

    // Guardar
    form.addEventListener('submit', e => {
      e.preventDefault();
      ['nombre', 'logo', 'direccion', 'telefono', 'correo', 'horario'].forEach(k => DB.config[k] = Utils.trim(form[k].value));
      DB.config.logoImg = logoImg;
      applyConfig();
      UI.toast('Configuración guardada correctamente.', 'success');
    });
  }
};

/* Devuelve el HTML del logo: imagen si existe, si no el emoji/inicial */
function logoHTML() {
  const c = DB.config;
  return c.logoImg
    ? `<img src="${c.logoImg}" alt="Logo">`
    : Utils.esc(c.logo || '🐾');
}

/* Aplica config al header, sidebar y pantalla de inicio */
function applyConfig() {
  const c = DB.config;
  document.getElementById('sidebarClinicName').textContent = c.nombre || 'VetClinic';
  document.getElementById('sidebarLogo').innerHTML = logoHTML();

  // Avatar del header muestra el logo si hay imagen
  const av = document.getElementById('headerAvatar');
  if (c.logoImg) { av.classList.add('has-img'); av.innerHTML = `<img src="${c.logoImg}" alt="Logo">`; }
  else { av.classList.remove('has-img'); av.textContent = (c.nombre || 'VC').slice(0, 2).toUpperCase(); }

  document.title = `${c.nombre || 'VetClinic'} · Sistema Veterinario`;
  refreshStartScreen();
}

/* Rellena la portada de inicio con los datos de la clínica */
function refreshStartScreen() {
  const c = DB.config;
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v || '—'; };
  document.getElementById('startLogo').innerHTML = logoHTML();
  set('startName', c.nombre);
  set('startAddr', c.direccion);
  set('startTel', c.telefono);
  set('startMail', c.correo);
  set('startHor', c.horario);
}

/* =====================================================================
   11. CHARTS — motor de gráficos con Canvas API (sin librerías)
   ===================================================================== */
const Charts = {
  palette: ['#1976d2', '#0f8b8d', '#2e9e6b', '#f0a437', '#7a6cf0', '#e05260', '#2b8fd6', '#37b579', '#c77700', '#647184'],

  /* Prepara el canvas para pantallas retina */
  _ctx(id) {
    const cv = document.getElementById(id);
    if (!cv) return null;
    const ratio = window.devicePixelRatio || 1;
    const w = cv.width, h = cv.height;
    cv.style.width = '100%';
    cv.width = w * ratio; cv.height = h * ratio;
    const ctx = cv.getContext('2d');
    ctx.scale(ratio, ratio);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  },

  _empty(ctx, w, h) {
    ctx.fillStyle = '#93a2b3'; ctx.font = '13px Segoe UI'; ctx.textAlign = 'center';
    ctx.fillText('Sin datos para mostrar', w / 2, h / 2);
  },

  /* Gráfico de barras (color puede ser string o array por barra) */
  bar(id, labels, values, color) {
    const c = this._ctx(id); if (!c) return;
    const { ctx, w, h } = c;
    const total = values.reduce((a, b) => a + b, 0);
    if (!total) return this._empty(ctx, w, h);
    const pad = { l: 34, r: 14, t: 16, b: 54 };
    const cw = w - pad.l - pad.r, ch = h - pad.t - pad.b;
    const max = Math.max(...values, 1);
    const step = this._niceStep(max);
    const top = Math.ceil(max / step) * step;

    // Ejes y grilla
    ctx.strokeStyle = '#e3eaf2'; ctx.fillStyle = '#93a2b3'; ctx.font = '10px Segoe UI'; ctx.lineWidth = 1;
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let v = 0; v <= top; v += step) {
      const y = pad.t + ch - (v / top) * ch;
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
      ctx.fillText(v, pad.l - 6, y);
    }
    // Barras
    const n = values.length;
    const bw = cw / n * 0.6, gap = cw / n;
    values.forEach((v, i) => {
      const x = pad.l + gap * i + (gap - bw) / 2;
      const bh = (v / top) * ch;
      const y = pad.t + ch - bh;
      ctx.fillStyle = Array.isArray(color) ? color[i % color.length] : color;
      this._roundRect(ctx, x, y, bw, bh, 5); ctx.fill();
      // valor encima
      if (v > 0) { ctx.fillStyle = '#33475b'; ctx.font = 'bold 10px Segoe UI'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(v, x + bw / 2, y - 3); }
      // etiqueta rotada
      ctx.save();
      ctx.translate(x + bw / 2, pad.t + ch + 8);
      ctx.rotate(-Math.PI / 5);
      ctx.fillStyle = '#5b6b7d'; ctx.font = '9.5px Segoe UI'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      const lbl = labels[i].length > 12 ? labels[i].slice(0, 11) + '…' : labels[i];
      ctx.fillText(lbl, 0, 0);
      ctx.restore();
    });
  },

  /* Gráfico circular con leyenda externa */
  pie(id, obj, legendId) {
    const c = this._ctx(id); if (!c) return;
    const { ctx, w, h } = c;
    const entries = Object.entries(obj).filter(([, v]) => v > 0);
    const total = entries.reduce((a, [, v]) => a + v, 0);
    const legend = legendId ? document.getElementById(legendId) : null;
    if (legend) legend.innerHTML = '';
    if (!total) return this._empty(ctx, w, h);
    const cx = w / 2, cy = h / 2 - 6, r = Math.min(w, h) / 2 - 30;
    let a0 = -Math.PI / 2;
    entries.forEach(([k, v], i) => {
      const ang = (v / total) * Math.PI * 2;
      const col = this.palette[i % this.palette.length];
      ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, a0, a0 + ang); ctx.closePath();
      ctx.fillStyle = col; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      // porcentaje
      const mid = a0 + ang / 2;
      const pct = Math.round((v / total) * 100);
      if (pct >= 6) {
        ctx.fillStyle = '#fff'; ctx.font = 'bold 11px Segoe UI'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(pct + '%', cx + Math.cos(mid) * r * 0.6, cy + Math.sin(mid) * r * 0.6);
      }
      a0 += ang;
      if (legend) legend.insertAdjacentHTML('beforeend',
        `<div class="legend__i"><span class="legend__sw" style="background:${col}"></span>${Utils.esc(k)} (${v})</div>`);
    });
    // agujero central (donut suave)
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.fillStyle = '#33475b'; ctx.font = 'bold 15px Segoe UI'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(total, cx, cy - 6); ctx.font = '10px Segoe UI'; ctx.fillStyle = '#93a2b3'; ctx.fillText('total', cx, cy + 10);
  },

  /* Gráfico de líneas */
  line(id, labels, values, color) {
    const c = this._ctx(id); if (!c) return;
    const { ctx, w, h } = c;
    if (!values.length || values.every(v => !v)) return this._empty(ctx, w, h);
    const pad = { l: 34, r: 14, t: 16, b: 46 };
    const cw = w - pad.l - pad.r, ch = h - pad.t - pad.b;
    const max = Math.max(...values, 1);
    const step = this._niceStep(max);
    const top = Math.ceil(max / step) * step;
    ctx.strokeStyle = '#e3eaf2'; ctx.fillStyle = '#93a2b3'; ctx.font = '10px Segoe UI'; ctx.lineWidth = 1;
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let v = 0; v <= top; v += step) {
      const y = pad.t + ch - (v / top) * ch;
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
      ctx.fillText(v, pad.l - 6, y);
    }
    const n = values.length;
    const px = i => pad.l + (n === 1 ? cw / 2 : (cw / (n - 1)) * i);
    const py = v => pad.t + ch - (v / top) * ch;
    // área
    ctx.beginPath(); ctx.moveTo(px(0), py(values[0]));
    values.forEach((v, i) => ctx.lineTo(px(i), py(v)));
    ctx.lineTo(px(n - 1), pad.t + ch); ctx.lineTo(px(0), pad.t + ch); ctx.closePath();
    ctx.fillStyle = color + '22'; ctx.fill();
    // línea
    ctx.beginPath(); ctx.strokeStyle = color; ctx.lineWidth = 2.5;
    values.forEach((v, i) => i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v)));
    ctx.stroke();
    // puntos + etiquetas x
    values.forEach((v, i) => {
      ctx.beginPath(); ctx.arc(px(i), py(v), 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
      ctx.save(); ctx.translate(px(i), pad.t + ch + 6); ctx.rotate(-Math.PI / 6);
      ctx.fillStyle = '#5b6b7d'; ctx.font = '9px Segoe UI'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText(labels[i], 0, 0); ctx.restore();
    });
  },

  _niceStep(max) {
    const raw = max / 4;
    const pow = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const n = raw / pow;
    const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
    return Math.max(1, nice * pow);
  },

  _roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, 0);
    ctx.arcTo(x, y + h, x, y, 0);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
};

/* =====================================================================
   12. INIT — semilla, eventos globales, arranque
   ===================================================================== */

/* Registra las vistas en el router */
Router.views = {
  dashboard: r => Dashboard.render(r),
  pets: r => Pets.render(r),
  medical: r => Medical.render(r),
  agenda: r => Agenda.render(r),
  stats: r => Stats.render(r),
  config: r => Config.render(r)
};

/* ---------- Datos de ejemplo (semilla) ---------- */
function seed() {
  const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return Utils.toISO(d); };
  const daysAhead = n => { const d = new Date(); d.setDate(d.getDate() + n); return Utils.toISO(d); };

  const base = [
    ['Firulais', 'Perro', 4, '2022-03-10', 'Macho', 'Labrador', 22.5, 'Café', 'María González', '+56 9 8123 4567', 'maria@mail.com', 'Calle 1 #23', 30],
    ['Michi', 'Gato', 2, '2024-01-05', 'Hembra', 'Siamés', 4.2, 'Blanco', 'Pedro Rojas', '+56 9 7654 3210', 'pedro@mail.com', 'Av. Central 45', 22],
    ['Rocky', 'Perro', 6, '2020-06-20', 'Macho', 'Bulldog', 18, 'Blanco/Negro', 'Ana Silva', '+56 9 5555 1212', 'ana@mail.com', '', 18],
    ['Piolín', 'Ave', 1, '2025-02-14', 'Macho', 'Canario', 0.03, 'Amarillo', 'Luis Torres', '+56 9 4444 8888', 'luis@mail.com', 'Pje. Sur 8', 12],
    ['Coco', 'Conejo', 3, '2023-05-30', 'Hembra', 'Angora', 1.8, 'Gris', 'Sofía Díaz', '+56 9 3333 2222', 'sofia@mail.com', '', 8],
    ['Luna', 'Gato', 5, '2021-09-12', 'Hembra', 'Persa', 5.1, 'Negro', 'Carlos Muñoz', '+56 9 2222 6666', 'carlos@mail.com', 'Los Olmos 90', 5]
  ];
  base.forEach(b => {
    DB.pets.push({
      id: Utils.genId('pet', 'MAS'), fecha_registro: daysAgo(b[12]),
      nombre: b[0], especie: b[1], edad: b[2], fecha_nac: b[3], sexo: b[4], raza: b[5],
      peso: b[6], color: b[7], prop_nombre: b[8], prop_tel: b[9], prop_email: b[10], prop_dir: b[11],
      estado: 'Pendiente', fichas: []
    });
  });

  // Fichas de ejemplo (cerradas) con distintos tipos y resultados
  const mkFicha = (petIdx, fecha, hora, tipo, diag, resultado, estadoPet) => {
    const p = DB.pets[petIdx];
    DB.fichas.push({
      id: Utils.genId('ficha', 'FC'), petId: p.id, fecha, hora, tipo,
      motivo: 'Motivo de ejemplo', signos: 'Signos de ejemplo', examen: 'Examen normal',
      diagnostico: diag, tratamiento: 'Tratamiento indicado', medicamentos: 'Según receta',
      observaciones: '', resultado, estado: 'Cerrada'
    });
    p.estado = estadoPet;
  };
  mkFicha(0, daysAgo(20), '10:30', 'Vacunación', 'Sano, vacuna anual', 'Alta', 'Atendido');
  mkFicha(0, daysAgo(5), '11:15', 'Consulta General', 'Otitis leve', 'Reposo', 'Control Pendiente');
  mkFicha(1, daysAgo(12), '09:45', 'Desparasitación', 'Control parasitario', 'Alta', 'Atendido');
  mkFicha(2, daysAgo(8), '16:00', 'Cirugía', 'Extracción dental', 'Reagendar', 'Reagendado');
  mkFicha(3, daysAgo(3), '12:00', 'Examen', 'Chequeo general', 'Alta', 'Atendido');
  mkFicha(5, daysAgo(40), '15:20', 'Vacunación', 'Refuerzo triple felina', 'Alta', 'Atendido');
  mkFicha(4, daysAgo(2), '10:00', 'Emergencia', 'Deshidratación', 'Reposo', 'Control Pendiente');

  // Reservas de ejemplo
  DB.reservas.push(
    { id: Utils.genId('reserva', 'RSV'), petId: DB.pets[0].id, fecha: daysAhead(2), hora: '10:00', tipo: 'Control', motivo: 'Revisión de otitis', estado: 'Agendada', origen: 'Reposo' },
    { id: Utils.genId('reserva', 'RSV'), petId: DB.pets[2].id, fecha: daysAhead(4), hora: '16:30', tipo: 'Cirugía', motivo: 'Reprogramación', estado: 'Agendada', origen: 'Reagendar' },
    { id: Utils.genId('reserva', 'RSV'), petId: DB.pets[4].id, fecha: daysAhead(1), hora: '11:30', tipo: 'Control', motivo: 'Reevaluar hidratación', estado: 'En Espera', origen: 'Reposo' },
    { id: Utils.genId('reserva', 'RSV'), petId: DB.pets[1].id, fecha: daysAhead(6), hora: '09:00', tipo: 'Vacunación', motivo: 'Vacuna programada', estado: 'Agendada', origen: 'Reagendar' }
  );
}

function showStartScreen() {
  const start = document.getElementById('startScreen');
  if (!start) return;
  start.classList.remove('is-hidden');
  start.classList.remove('is-out');
  document.getElementById('sidebar').classList.remove('is-open');
  document.getElementById('sidebarBackdrop').classList.remove('is-open');
}

/* ---------- Delegación global de eventos ---------- */
function bindGlobalEvents() {
  // Navegación del sidebar
  document.getElementById('mainNav').addEventListener('click', e => {
    const item = e.target.closest('.nav__item');
    const sub = e.target.closest('.nav__sub');

    if (sub) {
      e.preventDefault();
      const act = sub.dataset.action;
      if (act === 'registerPet') Pets.openRegister();
      if (act === 'updatePets') Pets.openUpdate();
      return;
    }
    if (item) {
      e.preventDefault();
      const action = item.dataset.action;
      if (action === 'showStart') {
        showStartScreen();
        return;
      }
      // Submenú desplegable
      if (item.dataset.toggle) {
        item.parentElement.classList.toggle('is-open');
      }
      if (item.dataset.view) Router.go(item.dataset.view);
    }
  });

  // Delegación de acciones y cierres en todo el documento
  document.addEventListener('click', e => {
    const t = e.target;

    // Cerrar modales
    const close = t.closest('[data-close]');
    if (close) { UI.closeModal(close.dataset.close); return; }

    // Acciones con data-action (botones "Registrar mascota", etc.)
    const act = t.closest('[data-action]');
    if (act) {
      if (act.dataset.action === 'registerPet') Pets.openRegister();
      if (act.dataset.action === 'updatePets') Pets.openUpdate();
      if (act.dataset.action === 'showStart') showStartScreen();
      return;
    }
    // Ir a vista
    const gov = t.closest('[data-view-go]');
    if (gov) { Router.go(gov.dataset.viewGo); return; }

    // Editar / eliminar / historial / nueva ficha / ver ficha (delegado)
    const edit = t.closest('[data-edit]'); if (edit) { Pets.openEdit(edit.dataset.edit); return; }
    const del = t.closest('[data-del]'); if (del) { Pets.remove(del.dataset.del); return; }
    const hist = t.closest('[data-hist]'); if (hist) { Pets.openHistory(hist.dataset.hist); return; }
    const nf = t.closest('[data-newficha]'); if (nf) { UI.closeModal('modal'); Medical.openFicha(nf.dataset.newficha); return; }
    const vf = t.closest('[data-viewficha]'); if (vf) { Medical.openFichaById(vf.dataset.viewficha); return; }
    const op = t.closest('[data-open-pet]'); if (op) { Router.go('medical'); Medical.openFicha(op.dataset.openPet); return; }
    const of = t.closest('[data-open-ficha]'); if (of) { Medical.openFichaById(of.dataset.openFicha); return; }
  });

  // Sidebar móvil
  document.getElementById('burgerBtn').addEventListener('click', () => {
    document.getElementById('sidebar').classList.add('is-open');
    document.getElementById('sidebarBackdrop').classList.add('is-open');
  });
  document.getElementById('sidebarBackdrop').addEventListener('click', () => {
    document.getElementById('sidebar').classList.remove('is-open');
    document.getElementById('sidebarBackdrop').classList.remove('is-open');
  });

  // Cerrar modales con ESC
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      ['modal2', 'modal', 'confirm'].some(id => {
        const m = document.getElementById(id);
        if (m.classList.contains('is-open')) { m.classList.remove('is-open'); return true; }
        return false;
      });
    }
  });
}

/* ---------- Reloj del header ---------- */
function startClock() {
  const el = document.getElementById('headerClock');
  const tick = () => {
    const d = new Date();
    el.innerHTML = `${d.toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' })}<br>${d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}`;
  };
  tick(); setInterval(tick, 1000 * 30);
}

/* ---------- Pantalla de inicio: botón Entrar ---------- */
function bindStartScreen() {
  const start = document.getElementById('startScreen');
  document.getElementById('enterBtn').addEventListener('click', () => {
    start.classList.add('is-out');            // animación de salida
    setTimeout(() => start.classList.add('is-hidden'), 500);
  });
}

/* ---------- Arranque de la aplicación ---------- */
document.addEventListener('DOMContentLoaded', () => {
  seed();
  applyConfig();          // pinta portada, sidebar y header
  bindGlobalEvents();
  bindStartScreen();
  startClock();
  Router.go('dashboard'); // el panel se prepara detrás de la portada
});
