// Script extra de la página del plan, que corre después del de María y Guille
// (src/lib/protocoloPacienteBase.js) sin tocarlo:
//   · guarda en el plan lo que el paciente quita o cambia de frascos (sin esperar a comprar);
//   · "Comprar mi protocolo" pide el link de pago al servidor, que genera el sharecart de ese momento.
//
// Va como texto dentro de la página; por eso es JavaScript de navegador viejo (var, sin plantillas).

export const SCRIPT_PLAN = `(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var slug = document.body.getAttribute('data-slug');
  var API = '/api/plan-paciente/' + encodeURIComponent(slug);

  function estado() {
    return $$('.prod').map(function (p) {
      return {
        variant_id: +p.getAttribute('data-var'),
        quantity: +p.getAttribute('data-qty'),
        quitado: p.classList.contains('off')
      };
    });
  }

  var espera;
  function guardar() {
    clearTimeout(espera);
    espera = setTimeout(function () {
      try {
        fetch(API, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: estado() }), keepalive: true }).catch(function () {});
      } catch (e) {}
    }, 700);
  }
  $$('.tog, .mas, .menos').forEach(function (b) { b.addEventListener('click', guardar); });

  var cta = $('#cta'), ocupado = false;
  cta.addEventListener('click', function (e) {
    e.preventDefault();
    if (ocupado || cta.classList.contains('dis')) return;
    ocupado = true;
    clearTimeout(espera);
    var antes = cta.innerHTML;
    cta.textContent = 'Preparando tu pedido…';
    function volver(mensaje) {
      ocupado = false;
      cta.innerHTML = antes;
      if (mensaje) alert(mensaje);
    }
    fetch(API + '/comprar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: estado() }) })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (r) {
        if (r && r.ok && r.checkoutUrl) { window.location.href = r.checkoutUrl; return; }
        volver((r && r.error) || 'No pudimos preparar tu pedido. Intenta de nuevo en un momento.');
      })
      .catch(function () { volver('No pudimos preparar tu pedido. Revisa tu conexión e intenta de nuevo.'); });
  });
})();`;
