'use strict';

/* ───────────────────────── Constantes ───────────────────────── */

const CLAVE_DATOS = 'taller-confeccion:datos';
const CLAVE_CONFIG = 'taller-confeccion:github';

const COSTOS = [
  ['tela', 'Tela'],
  ['insumos', 'Insumos (hilos, botones, etiquetas)'],
  ['corte', 'Corte'],
  ['confeccion', 'Mano de obra / confección'],
  ['estampado', 'Estampado / bordado'],
  ['empaque', 'Empaque'],
  ['otros', 'Otros'],
];
const ESTADOS = ['Cotizado', 'En confección', 'Terminado', 'Entregado'];
const ESTADO_CORTO = { 'Cotizado': 'Cotizado', 'En confección': 'Confección', 'Terminado': 'Terminado', 'Entregado': 'Entregado' };
const MEDIOS = ['Efectivo', 'Transferencia', 'Nequi', 'Daviplata', 'Tarjeta', 'Otro'];
const CATEGORIAS = ['Servicios', 'Arriendo', 'Mantenimiento', 'Transporte', 'Insumos generales', 'Otros'];
const TITULOS = {
  panel: 'Panel', pedidos: 'Pedidos', prendas: 'Prendas y costeo',
  gastos: 'Gastos del taller', comprobantes: 'Comprobantes', sync: 'Sincronización',
};

/* ───────────────────────── Utilidades ───────────────────────── */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = p => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clonar = o => JSON.parse(JSON.stringify(o));
const esc = v => String(v ?? '').replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const fmtCOP = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0, maximumFractionDigits: 0 });
const fmtNum = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const cop = n => fmtCOP.format(Math.round(n) || 0);
const pct = n => n.toLocaleString('es-CO', { maximumFractionDigits: 1 }) + ' %';
const leerDinero = v => Number(String(v).replace(/\D/g, '')) || 0;

function hoy() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}
function fecha(f) {
  if (!f) return 'Sin fecha';
  const [a, m, d] = f.split('-').map(Number);
  return new Date(a, m - 1, d).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
}

let temporizadorToast;
function toast(msg, malo = false, deshacer = null) {
  const t = $('#toast');
  t.textContent = msg;
  if (deshacer) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = 'Deshacer';
    b.onclick = () => { t.hidden = true; deshacer(); };
    t.append(b);
  }
  t.classList.toggle('bad', malo);
  t.hidden = false;
  clearTimeout(temporizadorToast);
  temporizadorToast = setTimeout(() => t.hidden = true, malo || deshacer ? 6500 : 2800);
}

/* ───────────────────────── Modelo de datos ───────────────────────── */

function vacio() {
  return { meta: { app: 'taller-confeccion', version: 1, actualizado: '' }, prendas: [], pedidos: [], gastos: [], comparativos: [] };
}

// Valida y limpia cualquier JSON que entre (remoto, local o importado).
function normalizar(x) {
  if (!x || typeof x !== 'object' || !Array.isArray(x.prendas) || !Array.isArray(x.pedidos) || !Array.isArray(x.gastos)) {
    throw new Error('El archivo no tiene la estructura esperada (prendas, pedidos, gastos).');
  }
  const txt = v => (typeof v === 'string' || typeof v === 'number') ? String(v) : '';
  const num = v => Math.max(0, Math.round(Number(v) || 0));
  const id = (v, p) => /^[\w-]+$/.test(txt(v)) ? txt(v) : uid(p);
  const fch = v => /^\d{4}-\d{2}-\d{2}$/.test(txt(v)) ? txt(v) : '';
  const objs = a => (Array.isArray(a) ? a : []).filter(o => o && typeof o === 'object');
  const comp = c => {
    c = c || {};
    return {
      numero: txt(c.numero), nota: txt(c.nota),
      imagen: /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(txt(c.imagen)) ? c.imagen : '',
      enlace: /^https?:\/\//i.test(txt(c.enlace)) ? txt(c.enlace) : '',
    };
  };
  const opcion = o => ({ cantidad: num(o?.cantidad), inversion: num(o?.inversion), precio: num(o?.precio) });
  return {
    meta: { app: 'taller-confeccion', version: 1, actualizado: txt(x.meta?.actualizado) },
    comparativos: objs(x.comparativos).map(m => ({
      id: id(m.id, 'co'), nombre: txt(m.nombre), detal: opcion(m.detal), mayor: opcion(m.mayor),
    })),
    prendas: objs(x.prendas).map(p => ({
      id: id(p.id, 'pr'), nombre: txt(p.nombre), sku: txt(p.sku), precioVenta: num(p.precioVenta),
      costos: Object.fromEntries(COSTOS.map(([k]) => [k, num(p.costos?.[k])])),
    })),
    pedidos: objs(x.pedidos).map(p => ({
      id: id(p.id, 'pe'), numero: num(p.numero), cliente: txt(p.cliente), contacto: txt(p.contacto),
      fechaPedido: fch(p.fechaPedido), fechaEntrega: fch(p.fechaEntrega),
      estado: ESTADOS.includes(p.estado) ? p.estado : 'Cotizado',
      items: objs(p.items).map(i => ({
        prendaId: txt(i.prendaId), nombre: txt(i.nombre),
        cantidad: num(i.cantidad), precio: num(i.precio), costoUnit: num(i.costoUnit),
      })),
      descuento: num(p.descuento), adicional: num(p.adicional), observaciones: txt(p.observaciones),
      abonos: objs(p.abonos).map(a => ({
        id: id(a.id, 'ab'), fecha: fch(a.fecha), monto: num(a.monto),
        medio: txt(a.medio), referencia: txt(a.referencia), comprobante: comp(a.comprobante),
      })),
    })),
    gastos: objs(x.gastos).map(g => ({
      id: id(g.id, 'ga'), fecha: fch(g.fecha), categoria: txt(g.categoria),
      descripcion: txt(g.descripcion), valor: num(g.valor), comprobante: comp(g.comprobante),
    })),
  };
}

const suma = (a, f) => a.reduce((s, x) => s + f(x), 0);
const costoPrenda = p => suma(COSTOS, ([k]) => p.costos[k]);
const totalPedido = p => Math.max(0, suma(p.items, i => i.cantidad * i.precio) - p.descuento + p.adicional);
const costoPedido = p => suma(p.items, i => i.cantidad * i.costoUnit);
const abonado = p => suma(p.abonos, a => a.monto);

/* ───────────────────────── Estado y persistencia local ───────────────────────── */

let db = vacio();
let base = '';          // meta.actualizado de la última versión conocida de GitHub
let exportado = '';     // meta.actualizado del último datos.json descargado a mano
let pendiente = false;  // hay cambios sin subir
let revision = 0;       // detecta ediciones hechas mientras se está subiendo
let remotoNuevo = null; // versión remota en conflicto con los cambios locales
let guardando = false;
let vista = 'panel';
const filtro = { modo: 'mes', mes: hoy().slice(0, 7), desde: hoy().slice(0, 8) + '01', hasta: hoy() };
const busqueda = { texto: '', estado: '' };
let pestanaGastos = 'gastos';

function persistir(datos, b, p, e = exportado) {
  try {
    localStorage.setItem(CLAVE_DATOS, JSON.stringify({ db: datos, base: b, pendiente: p, exportado: e }));
  } catch (err) {
    toast('No se pudo guardar en este navegador: el almacenamiento está lleno o bloqueado. Si adjuntaste una foto, usa un enlace.', true);
    return false;
  }
  db = datos; base = b; pendiente = p; exportado = e;
  return true;
}

// Toda edición pasa por aquí: si no cabe en localStorage, no se aplica.
function cambiar(fn) {
  const copia = clonar(db);
  fn(copia);
  if (!persistir(copia, base, true)) return false;
  revision++;
  render();
  return true;
}

const huella = d => JSON.stringify([d.prendas, d.pedidos, d.gastos, d.comparativos]);

async function iniciar() {
  let local = null;
  try {
    const s = JSON.parse(localStorage.getItem(CLAVE_DATOS));
    if (s) local = { ...s, db: normalizar(s.db) };
  } catch { /* copia local ilegible: se ignora */ }

  let remoto = null;
  try {
    const r = await fetch('./datos.json?t=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (r.ok) remoto = normalizar(await r.json());
  } catch { /* sin conexión o abierto como file:// */ }

  if (local) {
    db = local.db; base = local.base || ''; pendiente = !!local.pendiente; exportado = local.exportado || '';
  }
  if (remoto) {
    const ts = remoto.meta.actualizado;
    if (!local) persistir(remoto, ts, false, '');
    else if (huella(remoto) === huella(db)) persistir(remoto, ts, false);
    else if (ts && ts === exportado) persistir(db, ts, true);
    else if (ts > base) {
      if (pendiente) remotoNuevo = remoto;
      else persistir(remoto, ts, false);
    }
    // ts <= base: GitHub Pages aún no ha republicado lo último; se conserva la copia local.
  }
  vista = TITULOS[location.hash.slice(1)] ? location.hash.slice(1) : 'panel';
  render();
  animar();
}

/* ───────────────────────── GitHub ───────────────────────── */

function config() {
  let c = {};
  try { c = JSON.parse(localStorage.getItem(CLAVE_CONFIG)) || {}; } catch { }
  return { owner: c.owner || '', repo: c.repo || '', branch: c.branch || 'main', path: c.path || 'datos.json', token: c.token || '' };
}
const configLista = c => c.owner && c.repo && c.branch && c.path && c.token;

function gh(c, ruta, opciones = {}, accept = 'application/vnd.github+json') {
  return fetch(`https://api.github.com/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}${ruta}`, {
    ...opciones,
    cache: 'no-store',
    headers: { Accept: accept, Authorization: 'Bearer ' + c.token, 'X-GitHub-Api-Version': '2022-11-28' },
  });
}
const rutaArchivo = c => '/contents/' + c.path.split('/').filter(Boolean).map(encodeURIComponent).join('/');

async function errorGh(r) {
  let detalle = '';
  try { detalle = (await r.json()).message || ''; } catch { }
  const textos = {
    401: 'El token no es válido o ya venció.',
    403: 'GitHub rechazó la operación. Revisa que el token tenga Contents: Read and write.',
    404: 'No se encontró el repositorio o la rama, o el token no tiene acceso a ese repositorio.',
    409: 'El archivo cambió en GitHub mientras guardabas. Vuelve a intentarlo.',
    422: 'GitHub no aceptó los datos. Revisa la rama y la ruta.',
  };
  return new Error((textos[r.status] || 'Error de GitHub ' + r.status) + (detalle ? ` (${detalle})` : ''));
}

// Devuelve { sha, datos } del archivo en la rama, o null si todavía no existe.
async function leerDeGitHub(c) {
  const r = await gh(c, rutaArchivo(c) + '?ref=' + encodeURIComponent(c.branch), {}, 'application/vnd.github.object+json');
  if (r.status === 404) {
    const rama = await gh(c, '/branches/' + encodeURIComponent(c.branch));
    if (!rama.ok) throw await errorGh(rama);
    return null;
  }
  if (!r.ok) throw await errorGh(r);
  const { sha } = await r.json();
  const b = await gh(c, '/git/blobs/' + sha, {}, 'application/vnd.github.raw+json');
  if (!b.ok) throw await errorGh(b);
  let datos = null;
  try { datos = normalizar(JSON.parse(await b.text())); } catch { }
  return { sha, datos };
}

function aBase64(texto) {
  const bytes = new TextEncoder().encode(texto);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function guardarEnGitHub() {
  if (guardando) return;
  const c = config();
  if (!configLista(c)) {
    ir('sync');
    toast('Primero completa la configuración de GitHub.', true);
    return;
  }
  guardando = true;
  pintarEstado();
  try {
    const actual = await leerDeGitHub(c);
    if (actual) {
      const distinto = !actual.datos || (actual.datos.meta.actualizado !== base && huella(actual.datos) !== huella(db));
      if (distinto && !confirm(actual.datos
        ? 'El datos.json de GitHub tiene cambios que no están en este dispositivo (¿guardaste desde otro?).\n\nSi continúas, se reemplazará por lo que ves aquí.\n\n¿Reemplazar?'
        : 'El archivo que hay en GitHub en esa ruta no es un datos.json válido de esta app.\n\n¿Reemplazarlo de todos modos?')) {
        toast('No se guardó nada en GitHub.');
        return;
      }
    }
    const revInicial = revision;
    const ts = new Date().toISOString();
    const envio = clonar(db);
    envio.meta.actualizado = ts;
    const r = await gh(c, rutaArchivo(c), {
      method: 'PUT',
      body: JSON.stringify({
        message: 'Actualizar ' + c.path + ' desde la app (' + new Date().toLocaleString('es-CO') + ')',
        content: aBase64(JSON.stringify(envio, null, 2) + '\n'),
        branch: c.branch,
        ...(actual ? { sha: actual.sha } : {}),
      }),
    });
    if (!r.ok) throw await errorGh(r);
    const ahora = clonar(db);
    ahora.meta.actualizado = ts;
    persistir(ahora, ts, revision !== revInicial);
    remotoNuevo = null;
    toast('Guardado en GitHub ✓');
  } catch (e) {
    toast(e instanceof TypeError ? 'Sin conexión con GitHub. Tus cambios siguen guardados en este dispositivo.' : e.message, true);
  } finally {
    guardando = false;
    render();
  }
}

async function cargarDeGitHub() {
  const c = config();
  if (!configLista(c)) return toast('Primero completa la configuración de GitHub.', true);
  try {
    const actual = await leerDeGitHub(c);
    if (!actual) return toast('Ese archivo todavía no existe en GitHub.', true);
    if (!actual.datos) return toast('El archivo de GitHub no es un datos.json válido.', true);
    if (pendiente && !confirm('Tienes cambios sin subir. Si cargas la versión de GitHub se perderán. ¿Continuar?')) return;
    if (persistir(actual.datos, actual.datos.meta.actualizado, false)) {
      remotoNuevo = null;
      render();
      toast('Datos cargados desde GitHub ✓');
    }
  } catch (e) {
    toast(e instanceof TypeError ? 'Sin conexión con GitHub.' : e.message, true);
  }
}

async function probarConexion() {
  const c = config();
  if (!configLista(c)) return toast('Completa todos los campos.', true);
  try {
    const actual = await leerDeGitHub(c);
    toast(actual ? 'Conexión correcta: el archivo existe ✓' : 'Conexión correcta: el archivo se creará al primer guardado ✓');
  } catch (e) {
    toast(e instanceof TypeError ? 'Sin conexión con GitHub.' : e.message, true);
  }
}

/* ───────────────────────── Respaldo manual ───────────────────────── */

function descargar() {
  const ts = new Date().toISOString();
  const copia = clonar(db);
  copia.meta.actualizado = ts;
  const url = URL.createObjectURL(new Blob([JSON.stringify(copia, null, 2) + '\n'], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'datos.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  persistir(db, base, pendiente, ts);
}

async function importar(archivo) {
  let datos;
  try { datos = normalizar(JSON.parse(await archivo.text())); }
  catch (e) { return toast('No se pudo importar: ' + e.message, true); }
  if (!confirm(`El archivo tiene ${datos.prendas.length} prendas, ${datos.pedidos.length} pedidos y ${datos.gastos.length} gastos.\n\nReemplazará TODO lo que hay en este dispositivo. ¿Continuar?`)) return;
  if (cambiar(d => { d.prendas = datos.prendas; d.pedidos = datos.pedidos; d.gastos = datos.gastos; d.comparativos = datos.comparativos; })) toast('Datos importados ✓');
}

/* ───────────────────────── Modal ───────────────────────── */

let alEnviar = null;

function abrirModal(titulo, html, guardar) {
  $('#modalTitulo').textContent = titulo;
  $('#modalBody').innerHTML = html;
  $('#modalError').hidden = true;
  alEnviar = guardar;
  $('#modal').showModal();
}
function errorModal(msg) {
  const e = $('#modalError');
  e.textContent = msg;
  e.hidden = false;
}

const opciones = (lista, actual) =>
  (actual && !lista.includes(actual) ? [...lista, actual] : lista)
    .map(o => `<option ${o === actual ? 'selected' : ''}>${esc(o)}</option>`).join('');
const campoDinero = (nombre, valor) =>
  `<input name="${nombre}" data-dinero inputmode="numeric" placeholder="0" value="${valor ? fmtNum.format(valor) : ''}">`;

/* ── Comprobante (compartido por abonos y gastos) ── */

let imagenModal = '';
let procesandoImagen = false;

function camposComprobante(c) {
  imagenModal = c.imagen;
  return `
    <div class="seccion">Comprobante (opcional)</div>
    <label class="campo">N.º / referencia del comprobante<input name="compNumero" value="${esc(c.numero)}"></label>
    <label class="campo">Enlace (Drive, factura…)<input name="compEnlace" type="url" placeholder="https://" value="${esc(c.enlace)}"></label>
    <label class="campo full">Nota<input name="compNota" value="${esc(c.nota)}"></label>
    <label class="campo full">Foto o pantallazo (se comprime automáticamente)<input type="file" id="compArchivo" accept="image/*"></label>
    <div class="full preview" id="compPreview">${vistaPreviaModal()}</div>`;
}
function vistaPreviaModal() {
  if (procesandoImagen) return 'Comprimiendo imagen…';
  if (!imagenModal) return '';
  return `<img src="${imagenModal}" alt="Vista previa">
    <button type="button" class="btn sm danger" data-quitar-imagen>Quitar imagen (${Math.round(imagenModal.length * .75 / 1024)} KB)</button>`;
}
function leerComprobante(f) {
  return { numero: f.compNumero.value.trim(), nota: f.compNota.value.trim(), enlace: f.compEnlace.value.trim(), imagen: imagenModal };
}
function validarComprobante(c) {
  if (procesandoImagen) return 'Espera a que termine de comprimirse la imagen.';
  if (c.enlace && !/^https?:\/\//i.test(c.enlace)) return 'El enlace debe empezar por https://';
  return '';
}

async function comprimir(archivo) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    let lado = 1100, calidad = .72, salida = '';
    for (let intento = 0; intento < 7; intento++) {
      const k = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
      const lienzo = document.createElement('canvas');
      lienzo.width = Math.max(1, Math.round(img.naturalWidth * k));
      lienzo.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = lienzo.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, lienzo.width, lienzo.height);
      g.drawImage(img, 0, 0, lienzo.width, lienzo.height);
      salida = lienzo.toDataURL('image/jpeg', calidad);
      if (salida.length < 170000) break;
      lado = Math.round(lado * .82);
      calidad = Math.max(.5, calidad - .05);
    }
    return salida;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ───────────────────────── Formularios ───────────────────────── */

function formPrenda(id) {
  const p = db.prendas.find(x => x.id === id) ||
    { id: uid('pr'), nombre: '', sku: '', precioVenta: 0, costos: Object.fromEntries(COSTOS.map(([k]) => [k, 0])) };
  abrirModal(id ? 'Editar prenda' : 'Nueva prenda', `
    <label class="campo full">Nombre de la prenda<input name="nombre" value="${esc(p.nombre)}"></label>
    <label class="campo">Referencia / SKU<input name="sku" value="${esc(p.sku)}"></label>
    <label class="campo">Precio de venta${campoDinero('precioVenta', p.precioVenta)}</label>
    <div class="seccion">Costos por unidad</div>
    ${COSTOS.map(([k, t]) => `<label class="campo">${t}${campoDinero('c_' + k, p.costos[k])}</label>`).join('')}
    <div class="resumen" id="resumen"></div>`,
  f => {
    const nueva = {
      id: p.id, nombre: f.nombre.value.trim(), sku: f.sku.value.trim(), precioVenta: leerDinero(f.precioVenta.value),
      costos: Object.fromEntries(COSTOS.map(([k]) => [k, leerDinero(f['c_' + k].value)])),
    };
    if (!nueva.nombre) return errorModal('Escribe el nombre de la prenda.');
    return cambiar(d => {
      const i = d.prendas.findIndex(x => x.id === p.id);
      if (i >= 0) d.prendas[i] = nueva; else d.prendas.push(nueva);
    });
  });
  resumenPrenda();
}

function resumenPrenda() {
  const f = $('#modalForm');
  const precio = leerDinero(f.precioVenta.value);
  const costo = suma(COSTOS, ([k]) => leerDinero(f['c_' + k].value));
  const gan = precio - costo;
  $('#resumen').innerHTML = `<div class="lineas">
    <div><span>Costo total unitario</span><span>${cop(costo)}</span></div>
    <div><span>Ganancia neta por unidad</span><span class="${gan < 0 ? 'neg' : 'pos'}">${cop(gan)}</span></div>
    <div><span>Margen de rentabilidad</span><span>${precio ? pct(gan / precio * 100) : '—'}</span></div>
  </div>`;
}

function filaItem(i) {
  const existe = db.prendas.some(p => p.id === i.prendaId);
  const ops = db.prendas.map(p =>
    `<option value="${esc(p.id)}" ${p.id === i.prendaId ? 'selected' : ''}>${esc(p.nombre)}${p.sku ? ' · ' + esc(p.sku) : ''}</option>`);
  if (i.prendaId && !existe) ops.push(`<option value="${esc(i.prendaId)}" selected>${esc(i.nombre)} (eliminada)</option>`);
  return `<div class="item" data-nombre="${esc(i.nombre)}">
    <label class="campo">Prenda<select data-i="prendaId"><option value="">Elegir…</option>${ops.join('')}</select></label>
    <label class="campo">Cantidad<input data-i="cantidad" data-dinero inputmode="numeric" value="${i.cantidad || ''}"></label>
    <label class="campo">Precio pactado c/u<input data-i="precio" data-dinero inputmode="numeric" value="${i.precio ? fmtNum.format(i.precio) : ''}"></label>
    <label class="campo">Costo c/u<input data-i="costoUnit" data-dinero inputmode="numeric" value="${i.costoUnit ? fmtNum.format(i.costoUnit) : ''}"></label>
    <button type="button" class="icon-btn" data-quitar-item aria-label="Quitar prenda">🗑</button>
  </div>`;
}

function leerItems() {
  return $$('#items .item').map(el => {
    const v = k => $(`[data-i="${k}"]`, el);
    const id = v('prendaId').value;
    const p = db.prendas.find(x => x.id === id);
    return {
      prendaId: id, nombre: p ? p.nombre : el.dataset.nombre,
      cantidad: leerDinero(v('cantidad').value), precio: leerDinero(v('precio').value), costoUnit: leerDinero(v('costoUnit').value),
    };
  });
}

function formPedido(id) {
  const p = db.pedidos.find(x => x.id === id) || {
    id: uid('pe'), numero: 0, cliente: '', contacto: '', fechaPedido: hoy(), fechaEntrega: '',
    estado: 'Cotizado', items: [], descuento: 0, adicional: 0, observaciones: '', abonos: [],
  };
  const items = p.items.length ? p.items : [{}];
  abrirModal(id ? `Editar pedido #${p.numero}` : 'Nuevo pedido', `
    <label class="campo">Cliente<input name="cliente" value="${esc(p.cliente)}"></label>
    <label class="campo">Contacto / WhatsApp<input name="contacto" inputmode="tel" value="${esc(p.contacto)}"></label>
    <label class="campo">Fecha del pedido<input name="fechaPedido" type="date" value="${p.fechaPedido}"></label>
    <label class="campo">Fecha de entrega<input name="fechaEntrega" type="date" value="${p.fechaEntrega}"></label>
    <label class="campo full">Estado<select name="estado">${opciones(ESTADOS, p.estado)}</select></label>
    <div class="seccion">Prendas del pedido</div>
    <div class="items" id="items">${items.map(filaItem).join('')}</div>
    <div class="full"><button type="button" class="btn sm" data-agregar-item>+ Agregar prenda</button></div>
    <label class="campo">Descuento${campoDinero('descuento', p.descuento)}</label>
    <label class="campo">Adicionales (domicilio, urgencia…)${campoDinero('adicional', p.adicional)}</label>
    <label class="campo full">Observaciones / tallas<textarea name="observaciones">${esc(p.observaciones)}</textarea></label>
    <div class="resumen" id="resumen"></div>`,
  f => {
    const lineas = leerItems().filter(i => i.prendaId || i.cantidad || i.precio);
    if (!f.cliente.value.trim()) return errorModal('Escribe el nombre del cliente.');
    if (!f.fechaPedido.value) return errorModal('Indica la fecha del pedido.');
    if (!lineas.length) return errorModal('Agrega al menos una prenda.');
    if (lineas.some(i => !i.prendaId || !i.cantidad)) return errorModal('Cada línea necesita una prenda y una cantidad mayor que cero.');
    const nuevo = {
      cliente: f.cliente.value.trim(), contacto: f.contacto.value.trim(),
      fechaPedido: f.fechaPedido.value, fechaEntrega: f.fechaEntrega.value, estado: f.estado.value,
      items: lineas, descuento: leerDinero(f.descuento.value), adicional: leerDinero(f.adicional.value),
      observaciones: f.observaciones.value.trim(),
    };
    return cambiar(d => {
      const x = d.pedidos.find(x => x.id === p.id);
      if (x) Object.assign(x, nuevo);
      else d.pedidos.push({ id: p.id, numero: 1 + Math.max(0, ...d.pedidos.map(q => q.numero)), ...nuevo, abonos: [] });
    });
  });
  resumenPedido();
}

function resumenPedido() {
  const f = $('#modalForm');
  const p = { items: leerItems(), descuento: leerDinero(f.descuento.value), adicional: leerDinero(f.adicional.value) };
  const total = totalPedido(p), costo = costoPedido(p);
  $('#resumen').innerHTML = `<div class="lineas">
    <div><span>Total del pedido</span><span><b>${cop(total)}</b></span></div>
    <div><span>Costo de producción</span><span>${cop(costo)}</span></div>
    <div><span>Ganancia bruta estimada</span><span class="${total < costo ? 'neg' : 'pos'}">${cop(total - costo)}</span></div>
  </div>`;
}

function formAbono(pedidoId, abonoId) {
  const p = db.pedidos.find(x => x.id === pedidoId);
  const a = p.abonos.find(x => x.id === abonoId) || {
    id: uid('ab'), fecha: hoy(), monto: 0, medio: 'Efectivo', referencia: '',
    comprobante: { numero: '', nota: '', imagen: '', enlace: '' },
  };
  const saldo = totalPedido(p) - abonado(p) + (abonoId ? a.monto : 0);
  abrirModal(`${abonoId ? 'Editar' : 'Nuevo'} abono · #${p.numero} ${p.cliente}`, `
    <label class="campo">Fecha<input name="fecha" type="date" value="${a.fecha}"></label>
    <label class="campo">Monto (saldo: ${cop(saldo)})${campoDinero('monto', a.monto)}</label>
    <label class="campo">Medio de pago<select name="medio">${opciones(MEDIOS, a.medio)}</select></label>
    <label class="campo">N.º de referencia del pago<input name="referencia" value="${esc(a.referencia)}"></label>
    ${camposComprobante(a.comprobante)}`,
  f => {
    const nuevo = {
      id: a.id, fecha: f.fecha.value, monto: leerDinero(f.monto.value),
      medio: f.medio.value, referencia: f.referencia.value.trim(), comprobante: leerComprobante(f),
    };
    if (!nuevo.fecha) return errorModal('Indica la fecha del abono.');
    if (!nuevo.monto) return errorModal('Escribe el monto del abono.');
    const e = validarComprobante(nuevo.comprobante);
    if (e) return errorModal(e);
    if (nuevo.monto > saldo && !confirm(`El abono (${cop(nuevo.monto)}) es mayor que el saldo (${cop(saldo)}). ¿Guardarlo de todos modos?`)) return false;
    return cambiar(d => {
      const q = d.pedidos.find(x => x.id === pedidoId);
      const i = q.abonos.findIndex(x => x.id === a.id);
      if (i >= 0) q.abonos[i] = nuevo; else q.abonos.push(nuevo);
    });
  });
}

function formGasto(id) {
  const g = db.gastos.find(x => x.id === id) || {
    id: uid('ga'), fecha: hoy(), categoria: CATEGORIAS[0], descripcion: '', valor: 0,
    comprobante: { numero: '', nota: '', imagen: '', enlace: '' },
  };
  abrirModal(id ? 'Editar gasto' : 'Nuevo gasto', `
    <label class="campo">Fecha<input name="fecha" type="date" value="${g.fecha}"></label>
    <label class="campo">Categoría<select name="categoria">${opciones(CATEGORIAS, g.categoria)}</select></label>
    <label class="campo full">Descripción<input name="descripcion" value="${esc(g.descripcion)}"></label>
    <label class="campo full">Valor${campoDinero('valor', g.valor)}</label>
    ${camposComprobante(g.comprobante)}`,
  f => {
    const nuevo = {
      id: g.id, fecha: f.fecha.value, categoria: f.categoria.value, descripcion: f.descripcion.value.trim(),
      valor: leerDinero(f.valor.value), comprobante: leerComprobante(f),
    };
    if (!nuevo.fecha) return errorModal('Indica la fecha del gasto.');
    if (!nuevo.valor) return errorModal('Escribe el valor del gasto.');
    const e = validarComprobante(nuevo.comprobante);
    if (e) return errorModal(e);
    return cambiar(d => {
      const i = d.gastos.findIndex(x => x.id === g.id);
      if (i >= 0) d.gastos[i] = nuevo; else d.gastos.push(nuevo);
    });
  });
}

/* ───────────────────────── Vistas ───────────────────────── */

function rango() {
  if (filtro.modo === 'todo') return ['0000-00-00', '9999-99-99'];
  if (filtro.modo === 'mes') return [filtro.mes + '-01', filtro.mes + '-31'];
  return [filtro.desde || '0000-00-00', filtro.hasta || '9999-99-99'];
}

function ranking(filas, valor, texto) {
  if (!filas.length) return '<div class="vacio">Sin ventas en este periodo.</div>';
  const max = Math.max(1, ...filas.map(valor));
  return `<div class="rank">${filas.map(r => `
    <div class="rank-fila" title="${esc(r.nombre)}: ${r.unidades} und · ventas ${cop(r.ventas)} · ganancia ${cop(r.ganancia)}">
      <div class="t"><span>${esc(r.nombre)}</span><b>${texto(r)}</b></div>
      ${valor(r) > 0 ? `<div class="pista"><i style="width:${valor(r) / max * 100}%"></i></div>` : ''}
    </div>`).join('')}</div>`;
}

function vistaPanel() {
  const [desde, hasta] = rango();
  const dentro = f => f >= desde && f <= hasta;
  const ventasP = db.pedidos.filter(p => p.estado !== 'Cotizado' && dentro(p.fechaPedido));
  const ventas = suma(ventasP, totalPedido);
  const recaudado = suma(db.pedidos, p => suma(p.abonos.filter(a => dentro(a.fecha)), a => a.monto));
  const cartera = suma(db.pedidos.filter(p => p.estado !== 'Cotizado' && p.fechaPedido <= hasta),
    p => Math.max(0, totalPedido(p) - suma(p.abonos.filter(a => a.fecha <= hasta), a => a.monto)));
  const produccion = suma(ventasP, costoPedido);
  const gastos = suma(db.gastos.filter(g => dentro(g.fecha)), g => g.valor);
  const neta = ventas - produccion - gastos;

  const por = new Map();
  for (const p of ventasP) for (const i of p.items) {
    const k = i.prendaId || i.nombre;
    const r = por.get(k) || { nombre: db.prendas.find(x => x.id === i.prendaId)?.nombre || i.nombre, unidades: 0, ventas: 0, ganancia: 0 };
    r.unidades += i.cantidad;
    r.ventas += i.cantidad * i.precio;
    r.ganancia += i.cantidad * (i.precio - i.costoUnit);
    por.set(k, r);
  }
  const filas = [...por.values()];
  const vendidas = [...filas].sort((a, b) => b.unidades - a.unidades).slice(0, 8);
  const rentables = [...filas].sort((a, b) => b.ganancia - a.ganancia).slice(0, 8);

  const kpi = (t, v, sub, clase = '', extra = '') =>
    `<div class="card kpi ${extra}"><small>${t}</small><strong class="${clase}">${cop(v)}</strong><em>${sub}</em></div>`;

  let controles = '';
  if (filtro.modo === 'mes') controles = `<input type="month" data-filtro="mes" value="${filtro.mes}">`;
  if (filtro.modo === 'rango') controles = `
    <input type="date" data-filtro="desde" value="${filtro.desde}" aria-label="Desde">
    <input type="date" data-filtro="hasta" value="${filtro.hasta}" aria-label="Hasta">`;

  return `
    <div class="barra">
      <select data-filtro="modo" aria-label="Periodo">
        <option value="mes" ${filtro.modo === 'mes' ? 'selected' : ''}>Por mes</option>
        <option value="rango" ${filtro.modo === 'rango' ? 'selected' : ''}>Rango de fechas</option>
        <option value="todo" ${filtro.modo === 'todo' ? 'selected' : ''}>Todo el historial</option>
      </select>${controles}
    </div>
    <div class="kpis">
      ${kpi('Ventas totales', ventas, ventasP.length + (ventasP.length === 1 ? ' pedido' : ' pedidos') + ' (sin cotizaciones)')}
      ${kpi('Total recaudado', recaudado, 'Abonos recibidos en el periodo')}
      ${kpi('Cartera por cobrar', cartera, filtro.modo === 'todo' ? 'Saldo pendiente total' : 'Saldo acumulado al cierre del periodo')}
      ${kpi('Costos de producción', produccion, 'De los pedidos vendidos')}
      ${kpi('Gastos operativos', gastos, 'Producción + gastos: ' + cop(produccion + gastos))}
      ${kpi('Ganancia real / neta', neta, ventas ? 'Margen neto: ' + pct(neta / ventas * 100) : 'Ventas − producción − gastos', neta < 0 ? 'neg' : 'pos', 'destacado')}
    </div>
    <div class="dos">
      <div class="card"><h3>Prendas más vendidas</h3>${ranking(vendidas, r => r.unidades, r => fmtNum.format(r.unidades) + ' und')}</div>
      <div class="card"><h3>Prendas más rentables</h3>${ranking(rentables, r => r.ganancia, r => cop(r.ganancia))}
        ${filas.length ? '<p class="nota">Ganancia por prenda: (precio pactado − costo) × cantidad, antes de descuentos y adicionales del pedido.</p>' : ''}</div>
    </div>`;
}

function enlaceWhatsApp(contacto) {
  let n = contacto.replace(/\D/g, '');
  if (n.length === 10 && n[0] === '3') n = '57' + n;
  return n.length >= 11 ? 'https://wa.me/' + n : '';
}

function miniatura(c) {
  return c.imagen ? `<img class="mini" src="${c.imagen}" alt="Comprobante" data-ver>` : '';
}
function textoComprobante(c) {
  const partes = [c.numero && 'Comp. ' + esc(c.numero), c.nota && esc(c.nota),
    c.enlace && `<a href="${esc(c.enlace)}" target="_blank" rel="noopener noreferrer">Ver enlace</a>`].filter(Boolean);
  return partes.length ? `<small>${partes.join(' · ')}</small>` : '';
}

function tarjetaPedido(p, abiertos) {
  const total = totalPedido(p), pagado = abonado(p), saldo = total - pagado;
  const wa = enlaceWhatsApp(p.contacto);
  const atrasado = p.fechaEntrega && p.fechaEntrega < hoy() && !['Terminado', 'Entregado'].includes(p.estado);
  const abonos = [...p.abonos].sort((a, b) => b.fecha.localeCompare(a.fecha));
  return `<article class="card">
    <div class="cab">
      <div><h4>#${p.numero} · ${esc(p.cliente)}</h4>
        <small>Pedido: ${fecha(p.fechaPedido)}<br>Entrega: ${fecha(p.fechaEntrega)}</small>
        ${atrasado ? '<br><span class="badge bad">⚠ Entrega vencida</span>' : ''}</div>
    </div>
    <div class="estados" role="group" aria-label="Estado del pedido">
      ${ESTADOS.map((e, n) => `<button type="button" data-accion="estado" data-id="${p.id}" data-valor="${e}" data-n="${n}" aria-pressed="${e === p.estado}">${ESTADO_CORTO[e]}</button>`).join('')}
    </div>
    <div class="lineas">
      ${p.items.map(i => `<div><span>${i.cantidad} × ${esc(i.nombre)}</span><span>${cop(i.cantidad * i.precio)}</span></div>`).join('')}
      ${p.descuento ? `<div><span>Descuento</span><span>− ${cop(p.descuento)}</span></div>` : ''}
      ${p.adicional ? `<div><span>Adicionales</span><span>+ ${cop(p.adicional)}</span></div>` : ''}
      <div class="fuerte"><span>Total</span><span>${cop(total)}</span></div>
      <div><span>Total abonado</span><span>${cop(pagado)}</span></div>
      <div><span>${saldo < 0 ? 'Saldo a favor del cliente' : 'Saldo pendiente'}</span>
        <span class="${saldo > 0 ? 'neg' : 'pos'}"><b>${cop(Math.abs(saldo))}</b></span></div>
    </div>
    ${total > 0 ? `<div class="pago"><div><i style="width:${Math.min(100, pagado / total * 100)}%"></i></div><small>${Math.min(100, Math.floor(pagado / total * 100))} % pagado</small></div>` : ''}
    ${p.observaciones ? `<div class="obs">${esc(p.observaciones)}</div>` : ''}
    <details data-id="${p.id}" ${abiertos.has(p.id) ? 'open' : ''}>
      <summary>Abonos (${p.abonos.length})</summary>
      ${abonos.map(a => `<div class="abono">
        ${miniatura(a.comprobante)}
        <div class="info-ab"><b>${cop(a.monto)}</b> · ${esc(a.medio)}
          <small>${fecha(a.fecha)}${a.referencia ? ' · Ref. ' + esc(a.referencia) : ''}</small>${textoComprobante(a.comprobante)}</div>
        <button class="icon-btn" data-accion="editar-abono" data-pedido="${p.id}" data-id="${a.id}" aria-label="Editar abono">✎</button>
        <button class="icon-btn" data-accion="borrar-abono" data-pedido="${p.id}" data-id="${a.id}" aria-label="Eliminar abono">🗑</button>
      </div>`).join('') || '<p class="nota">Todavía no hay abonos.</p>'}
    </details>
    <div class="acciones">
      <button class="btn sm primary" data-accion="nuevo-abono" data-id="${p.id}">+ Abono</button>
      <button class="btn sm" data-accion="editar-pedido" data-id="${p.id}">Editar</button>
      ${wa ? `<a class="btn sm" href="${wa}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ''}
      <button class="btn sm danger" data-accion="borrar-pedido" data-id="${p.id}">Eliminar</button>
    </div>
  </article>`;
}

function listaPedidos() {
  const abiertos = new Set($$('#listaPedidos details[open]').map(d => d.dataset.id));
  const q = busqueda.texto.trim().toLowerCase();
  const lista = db.pedidos
    .filter(p => !busqueda.estado || p.estado === busqueda.estado)
    .filter(p => !q || [p.cliente, p.contacto, p.observaciones, '#' + p.numero, ...p.items.map(i => i.nombre)].join(' ').toLowerCase().includes(q))
    .sort((a, b) => b.fechaPedido.localeCompare(a.fechaPedido) || b.numero - a.numero);
  return lista.length ? lista.map(p => tarjetaPedido(p, abiertos)).join('') : '<div class="vacio">No hay pedidos para mostrar.</div>';
}

function vistaPedidos() {
  return `
    <div class="barra">
      <input class="crece" type="search" id="buscar" placeholder="Buscar cliente, prenda, #…" value="${esc(busqueda.texto)}">
      <button class="btn primary" data-accion="nuevo-pedido">+ Nuevo pedido</button>
    </div>
    <div class="chips" role="group" aria-label="Filtrar por estado">
      ${['', ...ESTADOS].map(e => `<button type="button" data-accion="filtro-estado" data-valor="${e}" aria-pressed="${e === busqueda.estado}">${e ? ESTADO_CORTO[e] : 'Todos'}<b>${e ? db.pedidos.filter(p => p.estado === e).length : db.pedidos.length}</b></button>`).join('')}
    </div>
    <div class="grid" id="listaPedidos">${listaPedidos()}</div>`;
}

function vistaPrendas() {
  return `
    <div class="barra"><button class="btn primary" data-accion="nueva-prenda">+ Nueva prenda</button></div>
    <div class="grid">${db.prendas.map(p => {
      const costo = costoPrenda(p), gan = p.precioVenta - costo;
      return `<article class="card">
        <div class="cab"><div><h4>${esc(p.nombre)}</h4><small>${esc(p.sku)}</small></div>
          <span class="badge ${gan < 0 ? 'bad' : 'ok'}">Margen ${p.precioVenta ? pct(gan / p.precioVenta * 100) : '—'}</span></div>
        <div class="lineas">
          <div><span>Precio de venta</span><span>${cop(p.precioVenta)}</span></div>
          <div class="fuerte"><span>Costo total unitario</span><span>${cop(costo)}</span></div>
          <div><span>Ganancia neta por unidad</span><span class="${gan < 0 ? 'neg' : 'pos'}"><b>${cop(gan)}</b></span></div>
        </div>
        <details><summary>Desglose de costos</summary><div class="lineas">
          ${COSTOS.map(([k, t]) => `<div><span>${t}</span><span>${cop(p.costos[k])}</span></div>`).join('')}
        </div></details>
        <div class="acciones">
          <button class="btn sm" data-accion="editar-prenda" data-id="${p.id}">Editar</button>
          <button class="btn sm danger" data-accion="borrar-prenda" data-id="${p.id}">Eliminar</button>
        </div>
      </article>`;
    }).join('') || '<div class="vacio">Todavía no hay prendas.</div>'}</div>`;
}

function vistaGastos() {
  const tab = (k, t) => `<button class="tab ${pestanaGastos === k ? 'activo' : ''}" data-accion="pestana" data-id="${k}">${t}</button>`;
  return `<div class="tabs">${tab('gastos', '💸 Gastos')}${tab('matriz', '⚖️ Detal vs. por mayor')}</div>` +
    (pestanaGastos === 'matriz' ? vistaMatriz() : listaGastos());
}

/* ── Matriz comparativa: invertir al detal vs. al por mayor ── */

function calcularOpcion(o) {
  const ventas = o.cantidad * o.precio;
  const ganancia = ventas - o.inversion;
  const costo = o.cantidad ? o.inversion / o.cantidad : 0;
  return { ...o, ventas, ganancia, costo,
    gananciaUnidad: o.cantidad ? ganancia / o.cantidad : 0,
    margen: ventas ? ganancia / ventas * 100 : null,
    retorno: o.inversion ? ganancia / o.inversion * 100 : null,
    equilibrio: o.precio ? Math.ceil(o.inversion / o.precio) : null,
    completa: o.cantidad > 0 && o.inversion > 0 && o.precio > 0 };
}

function tablaMatriz(m) {
  const d = calcularOpcion(m.detal), y = calcularOpcion(m.mayor);
  const fila = (titulo, k, formato, mejor = 0, destacar = false) => {
    const celda = (a, b) => {
      const v = a[k];
      const gana = mejor && d.completa && y.completa && v !== b[k] && (v - b[k]) * mejor > 0;
      const color = destacar ? (v < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400') : '';
      return `<td class="px-2 py-2 text-right tabular-nums ${color} ${gana ? 'bg-emerald-500/10 font-semibold' : ''}">${v === null ? '—' : formato(v)}</td>`;
    };
    return `<tr class="border-t border-slate-500/15 ${destacar ? 'font-semibold' : ''}">
      <th scope="row" class="py-2 pr-1 text-left text-xs font-medium text-slate-500 dark:text-slate-400">${titulo}</th>${celda(d, y)}${celda(y, d)}</tr>`;
  };
  let veredicto = 'Llena cantidad, inversión y precio en las dos opciones para comparar.';
  if (d.completa && y.completa) {
    if (y.ganancia === d.ganancia) veredicto = 'Las dos opciones dejan la misma ganancia total.';
    else {
      const [g, p, nombre] = y.ganancia > d.ganancia ? [y, d, 'al por mayor'] : [d, y, 'al detal'];
      veredicto = g.ganancia < 0
        ? 'Ojo: con estos precios pierdes plata en las dos opciones.'
        : `🏆 Te conviene <b>${nombre}</b>: ganas ${cop(g.ganancia - p.ganancia)} más en total.`;
    }
  }
  return `<div class="overflow-x-auto"><table class="w-full border-collapse text-[13px] sm:text-sm">
      <thead><tr><td></td>
        <th scope="col" class="px-2 pb-2 text-right">🛍️ Detal</th>
        <th scope="col" class="px-2 pb-2 text-right">📦 Por mayor</th></tr></thead>
      <tbody>
        ${fila('Unidades', 'cantidad', v => fmtNum.format(v))}
        ${fila('Inversión total', 'inversion', cop)}
        ${fila('Me sale c/u', 'costo', cop, -1)}
        ${fila('Lo vendo c/u a', 'precio', cop)}
        ${fila('Ganancia c/u', 'gananciaUnidad', cop, 1, true)}
        ${fila('Total en ventas', 'ventas', cop)}
        ${fila('Ganancia total', 'ganancia', cop, 1, true)}
        ${fila('Margen', 'margen', pct, 1)}
        ${fila('Retorno de la inversión', 'retorno', pct, 1)}
        ${fila('Unidades para recuperar', 'equilibrio', v => fmtNum.format(v))}
      </tbody></table></div>
    <p class="veredicto">${veredicto}</p>`;
}

function vistaMatriz() {
  return `
    <div class="barra"><button class="btn primary" data-accion="nueva-matriz">+ Nueva comparación</button></div>
    <div class="grid">${db.comparativos.map(m => `<article class="card">
      <div class="cab"><h4>${esc(m.nombre)}</h4></div>
      <div class="my-3">${tablaMatriz(m)}</div>
      <div class="acciones">
        <button class="btn sm" data-accion="editar-matriz" data-id="${m.id}">Editar</button>
        <button class="btn sm danger" data-accion="borrar-matriz" data-id="${m.id}">Eliminar</button>
      </div>
    </article>`).join('') || '<div class="vacio">Compara cuánto ganas comprando al detal o al por mayor. Crea tu primera comparación.</div>'}</div>
    <p class="nota">Es una calculadora para decidir: estos valores no se suman a tus gastos ni a la ganancia del Panel.</p>`;
}

function leerMatriz(f) {
  const op = k => ({
    cantidad: leerDinero(f[k + '_cantidad'].value), inversion: leerDinero(f[k + '_inversion'].value), precio: leerDinero(f[k + '_precio'].value),
  });
  return { nombre: f.nombre.value.trim(), detal: op('detal'), mayor: op('mayor') };
}
function resumenMatriz() {
  $('#resumenMatriz').innerHTML = tablaMatriz(leerMatriz($('#modalForm')));
}

function formMatriz(id) {
  const cero = { cantidad: 0, inversion: 0, precio: 0 };
  const m = db.comparativos.find(x => x.id === id) || { id: uid('co'), nombre: '', detal: cero, mayor: cero };
  const campos = (k, titulo) => `
    <div class="seccion">${titulo}</div>
    <label class="campo">Cantidad de unidades${campoDinero(k + '_cantidad', m[k].cantidad)}</label>
    <label class="campo">Inversión total (lo que pagas)${campoDinero(k + '_inversion', m[k].inversion)}</label>
    <label class="campo full">Precio al que vendo cada unidad${campoDinero(k + '_precio', m[k].precio)}</label>`;
  abrirModal(id ? 'Editar comparación' : 'Nueva comparación', `
    <label class="campo full">¿Qué vas a comparar?<input name="nombre" placeholder="Ej. Camisetas básicas" value="${esc(m.nombre)}"></label>
    ${campos('detal', '🛍️ Inversión al detal')}
    ${campos('mayor', '📦 Inversión al por mayor')}
    <div class="resumen" id="resumenMatriz"></div>`,
  f => {
    const nuevo = { id: m.id, ...leerMatriz(f) };
    if (!nuevo.nombre) return errorModal('Escribe qué vas a comparar.');
    return cambiar(d => {
      const i = d.comparativos.findIndex(x => x.id === m.id);
      if (i >= 0) d.comparativos[i] = nuevo; else d.comparativos.push(nuevo);
    });
  });
  resumenMatriz();
}

function listaGastos() {
  const lista = [...db.gastos].sort((a, b) => b.fecha.localeCompare(a.fecha));
  return `
    <div class="barra"><button class="btn primary" data-accion="nuevo-gasto">+ Nuevo gasto</button></div>
    <div class="grid">${lista.map(g => `<article class="card">
      <div class="cab"><div><h4>${esc(g.descripcion || g.categoria)}</h4><small>${fecha(g.fecha)}</small></div>
        <span class="badge">${esc(g.categoria)}</span></div>
      <div class="abono">${miniatura(g.comprobante)}<div class="info-ab"><b>${cop(g.valor)}</b>${textoComprobante(g.comprobante)}</div></div>
      <div class="acciones" style="margin-top:12px">
        <button class="btn sm" data-accion="editar-gasto" data-id="${g.id}">Editar</button>
        <button class="btn sm danger" data-accion="borrar-gasto" data-id="${g.id}">Eliminar</button>
      </div>
    </article>`).join('') || '<div class="vacio">Todavía no hay gastos.</div>'}</div>`;
}

function vistaComprobantes() {
  const tiene = c => c.numero || c.nota || c.imagen || c.enlace;
  const lista = [];
  for (const p of db.pedidos) for (const a of p.abonos) if (tiene(a.comprobante)) lista.push({
    fecha: a.fecha, titulo: `Abono · #${p.numero} ${p.cliente}`, valor: a.monto, c: a.comprobante,
    boton: `data-accion="editar-abono" data-pedido="${p.id}" data-id="${a.id}"`,
  });
  for (const g of db.gastos) if (tiene(g.comprobante)) lista.push({
    fecha: g.fecha, titulo: `Gasto · ${g.descripcion || g.categoria}`, valor: g.valor, c: g.comprobante,
    boton: `data-accion="editar-gasto" data-id="${g.id}"`,
  });
  lista.sort((a, b) => b.fecha.localeCompare(a.fecha));
  if (!lista.length) return '<div class="vacio">Aquí aparecerán los comprobantes que registres en abonos y gastos.</div>';
  return `<div class="grid">${lista.map(x => `<article class="card">
    <div class="cab"><div><h4>${esc(x.titulo)}</h4><small>${fecha(x.fecha)}</small></div><b>${cop(x.valor)}</b></div>
    ${x.c.imagen ? `<img class="foto" src="${x.c.imagen}" alt="Comprobante" data-ver loading="lazy">` : ''}
    <div class="lineas">
      ${x.c.numero ? `<div><span>N.º</span><span>${esc(x.c.numero)}</span></div>` : ''}
      ${x.c.nota ? `<div><span>Nota</span><span>${esc(x.c.nota)}</span></div>` : ''}
      ${x.c.enlace ? `<div><span>Enlace</span><span><a href="${esc(x.c.enlace)}" target="_blank" rel="noopener noreferrer">Abrir</a></span></div>` : ''}
    </div>
    <button class="btn sm" ${x.boton}>Editar</button>
  </article>`).join('')}</div>`;
}

function vistaSync() {
  const c = config();
  const kb = Math.round(new Blob([JSON.stringify(db)]).size / 1024);
  return `<div class="sync">
    <div class="card"><h3>Sincronización con GitHub (datos.json)</h3>
      <p>Esta configuración se guarda solo en este navegador. El token nunca se escribe en datos.json.</p>
      <form id="formConfig">
        <label class="campo">Usuario u organización de GitHub<input name="owner" value="${esc(c.owner)}" autocapitalize="off" spellcheck="false"></label>
        <label class="campo">Nombre del repositorio<input name="repo" value="${esc(c.repo)}" autocapitalize="off" spellcheck="false"></label>
        <label class="campo">Rama<input name="branch" value="${esc(c.branch)}" autocapitalize="off" spellcheck="false"></label>
        <label class="campo">Ruta del archivo<input name="path" value="${esc(c.path)}" autocapitalize="off" spellcheck="false"></label>
        <label class="campo">Personal Access Token<input name="token" type="password" value="${esc(c.token)}" placeholder="github_pat_…" autocomplete="off"></label>
        <div class="acciones">
          <button class="btn primary">Guardar configuración</button>
          <button class="btn" type="button" data-accion="probar">Probar conexión</button>
          <button class="btn danger" type="button" data-accion="olvidar-token">Borrar token</button>
        </div>
      </form>
    </div>
    <div class="card"><h3>Sincronizar</h3>
      <p>Sube tus cambios con un commit automático, o trae la última versión que haya en el repositorio.</p>
      <div class="acciones">
        <button class="btn primary guardar-gh">Guardar en datos.json (GitHub)</button>
        <button class="btn" data-accion="cargar-gh">Cargar desde GitHub</button>
      </div>
    </div>
    <div class="card"><h3>Respaldo manual</h3>
      <p>No necesita token. Tamaño actual de tus datos: ${fmtNum.format(kb)} KB (el navegador suele permitir unos 5.000 KB).</p>
      <div class="acciones">
        <button class="btn" data-accion="descargar">Descargar datos.json</button>
        <button class="btn" data-accion="importar">Importar datos.json</button>
        <button class="btn danger" data-accion="vaciar">Vaciar todos los datos</button>
      </div>
    </div>
  </div>`;
}

const VISTAS = { panel: vistaPanel, pedidos: vistaPedidos, prendas: vistaPrendas, gastos: vistaGastos, comprobantes: vistaComprobantes, sync: vistaSync };

function pintarEstado() {
  const b = $('#estadoSync');
  if (guardando) { b.textContent = 'Guardando…'; b.className = 'badge info'; }
  else if (pendiente) { b.textContent = 'Sin subir'; b.className = 'badge warn'; }
  else { b.textContent = 'Al día'; b.className = 'badge ok'; }
  $$('.guardar-gh').forEach(x => x.disabled = guardando);
  const a = $('#aviso');
  a.hidden = !remotoNuevo;
  a.innerHTML = remotoNuevo ? `Hay una versión más nueva de datos.json publicada, y en este dispositivo tienes cambios sin subir. ¿Con cuál sigues?
    <div class="acciones">
      <button class="btn sm" data-accion="usar-remoto">Usar la publicada (descarta lo local)</button>
      <button class="btn sm" data-accion="usar-local">Seguir con la de este dispositivo</button>
    </div>` : '';
}

function render() {
  $('#titulo').textContent = TITULOS[vista];
  $('#contenido').innerHTML = VISTAS[vista]();
  $$('#nav button').forEach(b => b.classList.toggle('activo', b.dataset.vista === vista));
  pintarEstado();
}

let temporizadorAnim;
function animar() {
  const c = $('#contenido');
  c.classList.remove('entrando');
  void c.offsetWidth;
  c.classList.add('entrando');
  clearTimeout(temporizadorAnim);
  temporizadorAnim = setTimeout(() => c.classList.remove('entrando'), 900);
}

function ir(v) {
  vista = v;
  history.replaceState(null, '', '#' + v);
  render();
  animar();
  scrollTo(0, 0);
}

/* ───────────────────────── Eventos ───────────────────────── */

const ACCIONES = {
  'nueva-prenda': () => formPrenda(),
  'editar-prenda': d => formPrenda(d.id),
  'borrar-prenda': d => confirm('¿Eliminar esta prenda? Los pedidos que ya la incluyen no cambian.') &&
    cambiar(x => { x.prendas = x.prendas.filter(p => p.id !== d.id); }),
  'nuevo-pedido': () => {
    if (!db.prendas.length) return toast('Primero crea al menos una prenda en la sección Prendas.', true);
    formPedido();
  },
  'editar-pedido': d => formPedido(d.id),
  'borrar-pedido': d => confirm('¿Eliminar este pedido junto con todos sus abonos?') &&
    cambiar(x => { x.pedidos = x.pedidos.filter(p => p.id !== d.id); }),
  'filtro-estado': d => { busqueda.estado = d.valor; render(); },
  'estado': d => cambiarEstado(d.id, d.valor),
  'nuevo-abono': d => formAbono(d.id),
  'editar-abono': d => formAbono(d.pedido, d.id),
  'borrar-abono': d => confirm('¿Eliminar este abono?') &&
    cambiar(x => { const p = x.pedidos.find(p => p.id === d.pedido); p.abonos = p.abonos.filter(a => a.id !== d.id); }),
  'nuevo-gasto': () => formGasto(),
  'editar-gasto': d => formGasto(d.id),
  'borrar-gasto': d => confirm('¿Eliminar este gasto?') &&
    cambiar(x => { x.gastos = x.gastos.filter(g => g.id !== d.id); }),
  'pestana': d => { pestanaGastos = d.id; render(); animar(); },
  'nueva-matriz': () => formMatriz(),
  'editar-matriz': d => formMatriz(d.id),
  'borrar-matriz': d => confirm('¿Eliminar esta comparación?') &&
    cambiar(x => { x.comparativos = x.comparativos.filter(m => m.id !== d.id); }),
  'probar': () => { guardarConfig(); probarConexion(); },
  'olvidar-token': () => {
    if (!confirm('¿Borrar el token guardado en este navegador?')) return;
    localStorage.setItem(CLAVE_CONFIG, JSON.stringify({ ...config(), token: '' }));
    render();
  },
  'cargar-gh': cargarDeGitHub,
  'descargar': descargar,
  'importar': () => $('#archivoImport').click(),
  'vaciar': () => confirm('Se borrarán todas las prendas, pedidos, gastos y comparaciones de este dispositivo (GitHub no cambia hasta que pulses Guardar). ¿Continuar?') &&
    cambiar(x => { x.prendas = []; x.pedidos = []; x.gastos = []; x.comparativos = []; }),
  'usar-remoto': () => {
    if (!confirm('Se descartarán los cambios sin subir de este dispositivo. ¿Continuar?')) return;
    if (persistir(remotoNuevo, remotoNuevo.meta.actualizado, false)) { remotoNuevo = null; render(); }
  },
  'usar-local': () => {
    if (persistir(db, remotoNuevo.meta.actualizado, true)) { remotoNuevo = null; render(); }
  },
};

function cambiarEstado(id, nuevo) {
  const p = db.pedidos.find(x => x.id === id);
  if (!p || p.estado === nuevo || !ESTADOS.includes(nuevo)) return;
  const antes = p.estado;
  const poner = e => cambiar(d => { const q = d.pedidos.find(x => x.id === id); if (q) q.estado = e; });
  if (poner(nuevo)) toast(`Pedido #${p.numero}: ${nuevo}`, false, () => poner(antes));
}

function guardarConfig() {
  const f = $('#formConfig');
  localStorage.setItem(CLAVE_CONFIG, JSON.stringify(Object.fromEntries(
    ['owner', 'repo', 'branch', 'path', 'token'].map(k => [k, f[k].value.trim()]))));
}

document.addEventListener('click', e => {
  const t = e.target;
  const nav = t.closest('[data-vista]');
  if (nav) return ir(nav.dataset.vista);
  if (t.closest('.guardar-gh')) {
    if (vista === 'sync') guardarConfig();
    return guardarEnGitHub();
  }
  if (t.closest('[data-cerrar]')) return $('#modal').close();
  if (t.matches('[data-ver]')) {
    $('#visorImg').src = t.src;
    return $('#visor').showModal();
  }
  if (t.closest('[data-quitar-imagen]')) {
    imagenModal = '';
    $('#compArchivo').value = '';
    $('#compPreview').innerHTML = '';
    return;
  }
  if (t.closest('[data-agregar-item]')) return $('#items').insertAdjacentHTML('beforeend', filaItem({}));
  const q = t.closest('[data-quitar-item]');
  if (q) { q.closest('.item').remove(); return resumenPedido(); }
  const a = t.closest('[data-accion]');
  if (a) ACCIONES[a.dataset.accion](a.dataset);
});

document.addEventListener('input', e => {
  const t = e.target;
  if (t.matches('[data-dinero]')) {
    const n = leerDinero(t.value);
    t.value = n ? fmtNum.format(n) : '';
  }
  if (t.id === 'buscar') {
    busqueda.texto = t.value;
    $('#listaPedidos').innerHTML = listaPedidos();
  }
  if (t.closest('#modal') && $('#resumenMatriz')) resumenMatriz();
  if (t.closest('#modal') && $('#resumen')) {
    if ($('#items')) resumenPedido(); else resumenPrenda();
  }
});

document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.filtro) {
    if (t.value) filtro[t.dataset.filtro] = t.value;
    return render();
  }
  if (t.matches('[data-i="prendaId"]')) {
    const p = db.prendas.find(x => x.id === t.value);
    if (p) {
      const fila = t.closest('.item');
      $('[data-i="precio"]', fila).value = p.precioVenta ? fmtNum.format(p.precioVenta) : '';
      $('[data-i="costoUnit"]', fila).value = costoPrenda(p) ? fmtNum.format(costoPrenda(p)) : '';
    }
    resumenPedido();
  }
  if (t.id === 'archivoImport' && t.files[0]) {
    const f = t.files[0];
    t.value = '';
    importar(f);
  }
  if (t.id === 'compArchivo' && t.files[0]) {
    procesandoImagen = true;
    $('#compPreview').innerHTML = vistaPreviaModal();
    try { imagenModal = await comprimir(t.files[0]); }
    catch { toast('No se pudo leer esa imagen. Prueba con un JPG o PNG.', true); }
    procesandoImagen = false;
    const caja = $('#compPreview');
    if (caja) caja.innerHTML = vistaPreviaModal();
  }
});

document.addEventListener('submit', e => {
  if (e.target.id === 'modalForm') {
    e.preventDefault();
    $('#modalError').hidden = true;
    if (alEnviar(e.target.elements) === true) {
      $('#modal').close();
      toast('Guardado en este dispositivo ✓');
    }
  }
  if (e.target.id === 'formConfig') {
    e.preventDefault();
    guardarConfig();
    toast('Configuración guardada ✓');
  }
});

iniciar();
