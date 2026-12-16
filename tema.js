'use strict';
// Se carga en el <head> para aplicar el tema antes de pintar la página (sin parpadeo).
(() => {
  const CLAVE = 'taller-confeccion:tema';
  const sistema = matchMedia('(prefers-color-scheme: dark)');
  let elegido = null;
  try { elegido = localStorage.getItem(CLAVE); } catch { }
  if (elegido !== 'claro' && elegido !== 'oscuro') elegido = null;

  function aplicar() {
    const tema = elegido || (sistema.matches ? 'oscuro' : 'claro');
    document.documentElement.dataset.tema = tema;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tema === 'oscuro' ? '#0c0c16' : '#eef0fb');
    const b = document.getElementById('btnTema');
    if (b) b.title = b.ariaLabel = tema === 'oscuro' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
  }

  aplicar();
  sistema.addEventListener('change', aplicar);
  document.addEventListener('DOMContentLoaded', aplicar);
  document.addEventListener('click', e => {
    if (!e.target.closest('#btnTema')) return;
    elegido = document.documentElement.dataset.tema === 'oscuro' ? 'claro' : 'oscuro';
    try { localStorage.setItem(CLAVE, elegido); } catch { }
    aplicar();
  });
})();
