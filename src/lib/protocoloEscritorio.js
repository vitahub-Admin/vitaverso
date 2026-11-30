// Diseño para pantallas anchas de la página del plan. Va DESPUÉS de los estilos de María y
// Guille (protocoloPacienteBase.js) y no los toca: por debajo de 900 px nada de esto aplica y el
// celular queda exactamente como en su entrega.
//
// Idea: la columna de 480 px se abre a ~1000 px reordenando lo que ya existe, sin cambiar el aspecto
// de ninguna tarjeta: los momentos del día van en columnas, los productos de dos en dos y el
// resumen junto a las garantías. La barra de compra se ensancha con el total a la izquierda y el
// botón a la derecha.

export const ESTILOS_ESCRITORIO = `
  @media (min-width: 900px) {
    .page{max-width:1000px;padding:0 24px 120px}
    .top{padding:22px 2px 18px}

    /* Portada: el profesional a la derecha del saludo, en lugar de debajo */
    .cover{display:grid;grid-template-columns:1fr auto;align-items:center;column-gap:40px;padding:28px 32px}
    .cover .eyebrow,.cover h1,.cover .lead{grid-column:1}
    .cover h1{font-size:32px}
    .cover .lead{max-width:520px}
    .cover .pro{grid-column:2;grid-row:1 / span 3;margin:0;padding:0 0 0 32px;border-top:0;border-left:1px solid rgba(255,255,255,.16);min-width:260px}

    h2{margin-top:34px}

    /* Tu día: cada momento es una tarjeta, una al lado de otra */
    .day{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:12px;background:transparent;box-shadow:none;padding:0}
    .slot{background:#fff;border-radius:var(--r-card);box-shadow:var(--sh-card);padding:16px;border-bottom:0;min-width:0}
    .slot ul{min-width:0}
    /* En la tarjeta angosta la cantidad va debajo del nombre, no al lado, para que nada se corte */
    .slot li{display:block}
    .slot li em{display:block;margin-top:3px;white-space:normal}

    /* Productos de dos en dos */
    .prods{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;align-items:start}
    .prods .prod{margin-bottom:0}

    /* Resumen junto a las garantías */
    .cierre{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:24px;align-items:start}
    .cierre .trust{margin:6px 0 0;padding:20px 22px;background:#fff;border-radius:var(--r-card);box-shadow:var(--sh-card)}

    /* Barra de compra: total a la izquierda, botón a la derecha */
    .bar{border-radius:0}
    .bar .in{max-width:952px;display:flex;align-items:center;justify-content:space-between;gap:28px}
    .bar .t{margin:0;flex:1;align-items:center}
    .bar .t strong{font-size:22px}
    .cta{width:360px;flex:none}
  }
`;
