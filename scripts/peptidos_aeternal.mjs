/**
 * Catálogo de péptidos Aeternal Science, transcrito de "Master_Fichas_Tecnicas_AETERNAL26.pdf"
 * (59 páginas, 17 fichas) y cruzado con los renders de vial de la carpeta assets/.
 *
 * Esta es la FUENTE: se edita acá y se vuelca a Supabase con `node scripts/peptidos_cargar.mjs`.
 * Los textos son del fabricante, no inventados. Donde el PDF y el vial se contradicen queda
 * una nota en `datos.revisar` en vez de elegir por nuestra cuenta.
 *
 * Precios: todos en 200 a propósito, son de prueba. Stock: 0 hasta que haya inventario real.
 */

export const MARCA = "Aeternal Science";

export const FAMILIAS = {
  SCULPT:      { nombre: "Sculpt",      lema: "Metabólico · Composición corporal" },
  PERFORMANCE: { nombre: "Performance", lema: "Recuperación · Regeneración" },
  BALANCE:     { nombre: "Balance",     lema: "Sueño · Inflamación" },
  BEAUTY:      { nombre: "Beauty",      lema: "Piel · Colágeno" },
  LONGEVITY:   { nombre: "Longevity",   lema: "Longevidad · Energía celular" },
  MIND:        { nombre: "Mind",        lema: "Cognición · Ánimo" },
  DRIVE:       { nombre: "Drive",       lema: "Bienestar sexual" },
};

const MATERIALES = ["Guantes estériles", "Agua bacteriostática", "Jeringa de insulina"];
const REFRIGERAR = "Conservar refrigerado entre 2–8 °C.";

export const PEPTIDOS = [
  // ── SCULPT ────────────────────────────────────────────────────────────────
  {
    slug: "retatrutida",
    nombre: "Retatrutida",
    subtitulo: "Péptido incretínico de triple acción · Vial liofilizado 20 mg",
    familia: "SCULPT",
    sku: "RX-SCU-002",
    mg_por_vial: 20,
    orden: 1,
    datos: {
      ficha: [
        ["Clasificación", "Agonista triple de receptores GLP-1 / GIP / Glucagón"],
        ["Presentación", "Vial liofilizado de 20 mg"],
        ["Vía de administración", "Subcutánea"],
        ["Aspecto", "Polvo liofilizado blanco"],
      ],
      descripcion: [
        "La retatrutida es un péptido sintético de nueva generación diseñado como agonista triple de los receptores GLP-1, GIP y glucagón.",
        "Este mecanismo triple permite una regulación metabólica más amplia que los agonistas incretínicos tradicionales.",
        { intro: "La activación simultánea de estas tres vías metabólicas produce efectos importantes sobre:", items: ["Regulación del apetito", "Control glucémico", "Metabolismo energético", "Lipólisis", "Reducción de peso corporal"] },
        { intro: "La retatrutida se utiliza en protocolos médicos enfocados en:", items: ["Manejo avanzado de obesidad", "Síndrome metabólico", "Resistencia a la insulina", "Reducción de grasa visceral", "Optimización metabólica"] },
      ],
      mecanismo: {
        intro: "La retatrutida actúa mediante la activación simultánea de tres receptores hormonales clave involucrados en el metabolismo energético.",
        bloques: [
          { titulo: "Activación del receptor GLP-1", texto: "Produce efectos similares a los agonistas GLP-1 clásicos:", items: ["Estimulación de secreción de insulina dependiente de glucosa", "Disminución del glucagón", "Retraso del vaciamiento gástrico", "Reducción del apetito"] },
          { titulo: "Activación del receptor GIP", texto: "La activación de GIP favorece:", items: ["Mejora de sensibilidad a la insulina", "Regulación del metabolismo de grasas", "Modulación del tejido adiposo"] },
          { titulo: "Activación del receptor de glucagón", texto: "Este componente aumenta el gasto energético basal y favorece procesos de lipólisis. El resultado es una mayor movilización de grasa corporal." },
          { titulo: "Efecto metabólico integral", texto: "La combinación GLP-1 / GIP / glucagón produce:", items: ["Mayor reducción de peso corporal", "Disminución de grasa visceral"] },
        ],
      },
      beneficios: ["Reducción significativa del peso corporal", "Disminución del apetito", "Aumento del gasto energético", "Mejora del control glucémico", "Reducción de grasa visceral", "Mejora de sensibilidad a la insulina"],
      reconstitucion: {
        materiales: MATERIALES,
        texto: "Agregar 2 ml de agua bacteriostática al vial de 20 mg. Disolver suavemente hasta obtener una solución homogénea.",
        concentracion: "20 mg ÷ 2 ml = 10 mg/ml",
        conservacion: REFRIGERAR,
        vida_util: "Vida útil reconstituido: hasta 30 días.",
      },
      conversion: {
        nota: "Una jeringa de insulina de 1 ml contiene 100 unidades.",
        equivalencia: "Con esta dilución: 1 unidad = 0.10 mg de Retatrutida",
        titulo: "Conversión según dosis clínica semanal",
        columnas: ["Dosis semanal", "Unidades en jeringa"],
        filas: [["1 mg", "10 unidades"], ["2 mg", "20 unidades"], ["4 mg", "40 unidades"], ["6 mg", "60 unidades"], ["8 mg", "80 unidades"]],
      },
      protocolo: {
        titulo: "Protocolo clínico metabólico",
        bloques: [
          { titulo: "Dosis inicial", texto: "1 – 2 mg por semana (10 – 20 unidades)" },
          { titulo: "Escalamiento progresivo", texto: "Aumentar la dosis cada 4 semanas según tolerancia clínica." },
          { titulo: "Progresión terapéutica común", columnas: ["Semana 1–4", "Semana 5–8", "Semana 9–12", "Semana 13+"], filas: [["1 – 2 mg", "4 mg", "6 mg", "8 mg según respuesta clínica"]] },
          { titulo: "Frecuencia", texto: "1 aplicación subcutánea semanal." },
          { titulo: "Sitios de aplicación", items: ["Abdomen", "Muslo", "Parte posterior del brazo"], texto: "Se recomienda rotar el sitio de inyección semanalmente." },
        ],
      },
      contraindicaciones: {
        intro: "El uso de retatrutida debe evaluarse cuidadosamente en:",
        items: ["Embarazo o lactancia", "Antecedente personal o familiar de carcinoma medular de tiroides", "Síndrome de neoplasia endocrina múltiple tipo 2 (MEN2)", "Pancreatitis activa o antecedente reciente", "Hipersensibilidad conocida a agonistas GLP-1"],
      },
      efectos: {
        intro: "Los efectos adversos más comunes pueden incluir:",
        items: ["Náusea", "Disminución del apetito", "Distensión abdominal", "Estreñimiento", "Fatiga leve", "Reflujo gastroesofágico"],
        cierre: "Estos efectos suelen ser transitorios y disminuyen con la adaptación del organismo.",
      },
    },
  },

  {
    slug: "tirzepatida",
    nombre: "Tirzepatida",
    subtitulo: "Péptido incretínico dual · Vial liofilizado 60 mg",
    familia: "SCULPT",
    sku: "RX-SCU-004",
    mg_por_vial: 60,
    orden: 2,
    datos: {
      ficha: [
        ["Clasificación", "Agonista de receptores GIP / GLP-1"],
        ["Presentación", "Vial liofilizado de 60 mg"],
        ["Vía de administración", "Subcutánea"],
        ["Aspecto", "Polvo liofilizado blanco"],
      ],
      descripcion: [
        "La tirzepatida es un péptido sintético diseñado como agonista dual de los receptores GIP (Glucose-dependent Insulinotropic Polypeptide) y GLP-1 (Glucagon-Like Peptide-1).",
        "Este mecanismo dual permite una regulación metabólica más potente que los agonistas GLP-1 tradicionales.",
        { intro: "La tirzepatida ha demostrado efectos significativos en:", items: ["Regulación de glucosa", "Reducción del apetito", "Mejora de sensibilidad a la insulina", "Reducción de peso corporal", "Optimización del metabolismo energético"] },
        { intro: "Se utiliza frecuentemente en protocolos médicos enfocados en:", items: ["Manejo de obesidad", "Síndrome metabólico", "Resistencia a la insulina", "Control glucémico", "Optimización metabólica"] },
      ],
      mecanismo: {
        intro: "La tirzepatida actúa mediante la activación simultánea de dos vías incretínicas clave.",
        bloques: [
          { titulo: "Activación del receptor GLP-1", texto: "Estimula la secreción de insulina dependiente de glucosa y reduce la secreción de glucagón. Esto produce:", items: ["Mejor control glucémico", "Disminución del apetito", "Retraso del vaciamiento gástrico"] },
          { titulo: "Activación del receptor GIP", texto: "El receptor GIP participa en la regulación del metabolismo energético y mejora la sensibilidad a la insulina. Este mecanismo contribuye a:", items: ["Regulación del metabolismo lipídico", "Optimización de la utilización de energía", "Mejora del metabolismo de la glucosa"] },
          { titulo: "Regulación del apetito", texto: "Actúa sobre centros hipotalámicos responsables de la saciedad, reduciendo la ingesta calórica." },
        ],
      },
      beneficios: ["Reducción significativa del peso corporal", "Mejora del control glucémico", "Disminución del apetito", "Mejora de sensibilidad a la insulina", "Reducción de grasa visceral", "Mejora de marcadores metabólicos"],
      reconstitucion: {
        materiales: MATERIALES,
        texto: "Agregar 2 ml de agua bacteriostática al vial de 60 mg. Disolver suavemente hasta obtener una solución homogénea.",
        concentracion: "60 mg ÷ 2 ml = 30 mg/ml",
        conservacion: REFRIGERAR,
        vida_util: "Vida útil reconstituido: hasta 30 días.",
      },
      conversion: {
        nota: "Una jeringa de insulina de 1 ml contiene 100 unidades.",
        equivalencia: "Con esta dilución: 1 unidad = 0.30 mg de Tirzepatida",
        titulo: "Conversión según dosis clínica semanal (recalculada para 60 mg / 30 mg por ml)",
        columnas: ["Dosis semanal", "Unidades en jeringa"],
        filas: [["2 mg", "6.7 unidades"], ["4 mg", "13.3 unidades"], ["6 mg", "20 unidades"], ["8 mg", "26.7 unidades"], ["10 mg", "33.3 unidades"]],
      },
      protocolo: {
        titulo: "Protocolo clínico metabólico (subcutáneo)",
        bloques: [
          { titulo: "Dosis inicial", texto: "2 – 2.5 mg por semana" },
          { titulo: "Escalamiento progresivo", texto: "Aumentar la dosis cada 3 – 4 semanas según tolerancia clínica." },
          { titulo: "Progresión terapéutica común", columnas: ["Semana 1–4", "Semana 5–8", "Semana 9–12", "Semana 13+"], filas: [["2 – 2.5 mg", "5 mg", "7.5 mg", "10 – 12 mg según respuesta clínica"]] },
        ],
      },
      contraindicaciones: {
        intro: "El uso de tirzepatida debe evaluarse cuidadosamente en:",
        items: ["Embarazo o lactancia", "Antecedente personal o familiar de carcinoma medular de tiroides", "Síndrome de neoplasia endocrina múltiple tipo 2 (MEN2)", "Pancreatitis activa"],
      },
      efectos: {
        intro: "Los efectos adversos más comunes pueden incluir:",
        items: ["Náusea", "Disminución del apetito", "Distensión abdominal", "Estreñimiento", "Reflujo gastroesofágico"],
        cierre: "Estos efectos suelen ser transitorios y disminuyen con el tiempo.",
      },
      revisar: ["La ficha técnica indica vial de 60 mg y toda su tabla de dosis está calculada sobre 60 mg ÷ 2 ml = 30 mg/ml, pero la etiqueta del vial (RX-SCU-004) dice 20mg. Se cargó 60 mg siguiendo la ficha; confirmar con el proveedor antes de vender."],
    },
  },

  {
    slug: "tesamorelina",
    nombre: "Tesamorelina",
    subtitulo: "Péptido liberador de hormona de crecimiento · Vial liofilizado 10 mg",
    familia: "SCULPT",
    sku: "RX-SCU-003",
    mg_por_vial: 10,
    orden: 3,
    datos: {
      ficha: [
        ["Clasificación", "Análogo sintético del factor liberador de hormona de crecimiento"],
        ["Presentación", "Vial liofilizado de 10 mg"],
        ["Vía de administración", "Subcutánea"],
        ["Aspecto", "Polvo liofilizado blanco"],
      ],
      descripcion: [
        "La tesamorelina es un análogo sintético del factor liberador de hormona de crecimiento (GHRH) diseñado para estimular la secreción fisiológica de hormona de crecimiento (GH) desde la hipófisis anterior.",
        "Al estimular la liberación de GH, se produce un aumento subsecuente de IGF-1 (Insulin-Like Growth Factor-1), lo cual favorece procesos metabólicos y anabólicos en el organismo.",
        "La tesamorelina ha sido estudiada por sus efectos en la regulación del metabolismo y la composición corporal.",
        { intro: "Se utiliza frecuentemente en protocolos médicos enfocados en:", items: ["Reducción de grasa visceral", "Mejora de composición corporal", "Optimización del metabolismo lipídico", "Apoyo hormonal", "Protocolos de longevidad"] },
      ],
      mecanismo: {
        intro: "La tesamorelina actúa estimulando los receptores de GHRH en la hipófisis anterior, lo que desencadena la liberación pulsátil de hormona de crecimiento.",
        bloques: [
          { titulo: "Estimulación de hormona de crecimiento", texto: "Promueve la secreción fisiológica de GH desde la hipófisis." },
          { titulo: "Incremento de IGF-1", texto: "El aumento de hormona de crecimiento estimula la producción hepática de IGF-1, mediador clave de los efectos metabólicos y anabólicos." },
          { titulo: "Regulación metabólica", texto: "El eje GH-IGF-1 influye en múltiples procesos metabólicos, incluyendo:", items: ["Metabolismo de lípidos", "Metabolismo de glucosa", "Síntesis proteica"] },
          { titulo: "Mejora de composición corporal", texto: "La tesamorelina puede favorecer:", items: ["Reducción de grasa visceral", "Mantenimiento de masa muscular", "Mejora del metabolismo energético"] },
        ],
      },
      beneficios: ["Favorece la liberación fisiológica de hormona de crecimiento", "Aumenta la producción de IGF-1", "Contribuye a la reducción de grasa visceral", "Mejora la composición corporal", "Apoya protocolos de optimización hormonal", "Contribuye a protocolos de longevidad"],
      reconstitucion: {
        materiales: MATERIALES,
        texto: "Agregar 2 ml de agua bacteriostática al vial de 10 mg. Disolver suavemente hasta obtener una solución homogénea.",
        concentracion: "10 mg ÷ 2 ml = 5 mg/ml",
        conservacion: REFRIGERAR,
        vida_util: "Vida útil reconstituido: hasta 30 días.",
      },
      conversion: {
        nota: "Una jeringa de insulina de 1 ml contiene 100 unidades.",
        equivalencia: "Con esta dilución: 1 unidad = 0.05 mg de Tesamorelina",
        titulo: "Conversión según dosis clínica semanal (recalculada para 10 mg / 5 mg por ml)",
        columnas: ["Dosis semanal", "Unidades en jeringa"],
        filas: [["0.5 mg", "10 unidades"], ["1 mg", "20 unidades"], ["1.5 mg", "30 unidades"], ["2 mg", "40 unidades"]],
      },
      protocolo: {
        titulo: "Protocolo clínico regenerativo",
        bloques: [
          { titulo: "Dosis común", texto: "2 – 5 mg diarios (40 – 100 unidades a la concentración recalculada de 5 mg/ml)" },
          { titulo: "Momento de aplicación", texto: "Administrar preferentemente antes de dormir, coincidiendo con el pico fisiológico de secreción de hormona de crecimiento." },
          { titulo: "Duración típica", texto: "Protocolos de 8 – 12 semanas, dependiendo del objetivo clínico." },
        ],
      },
      compatibilidad: { intro: "Puede combinarse con:", items: ["MOTS-c", "NAD+", "Semaglutida", "Tirzepatida", "Protocolos de optimización hormonal"] },
      contraindicaciones: {
        intro: "El uso de tesamorelina debe evaluarse cuidadosamente en:",
        items: ["Embarazo o lactancia", "Tumores hipofisarios", "Hipersensibilidad conocida a péptidos"],
      },
      efectos: {
        intro: "La tesamorelina generalmente es bien tolerada. Algunos efectos leves pueden incluir:",
        items: ["Irritación leve en el sitio de inyección", "Enrojecimiento local", "Retención leve de líquidos"],
        cierre: "Estos efectos suelen ser transitorios y de corta duración.",
      },
    },
  },

  {
    slug: "cjc-1295-ipamorelin",
    nombre: "CJC-1295 + Ipamorelin",
    subtitulo: "CJC/IPA Regenerative GH Blend · Vial liofilizado 10 mg (5 mg + 5 mg)",
    familia: "SCULPT",
    sku: "RX-SCU-001",
    mg_por_vial: 10,
    orden: 4,
    componentes: [
      { nombre: "CJC–1295 sin DAC", cantidad: "5 mg", vd: "" },
      { nombre: "Ipamorelin", cantidad: "5 mg", vd: "" },
    ],
    datos: {
      ficha: [
        ["Tipo", "Blend secretagogo de hormona del crecimiento (GH–Releasing Peptides)"],
        ["Clasificación", "Combinación sinérgica de CJC–1295 (sin DAC) e Ipamorelin"],
        ["Presentación", "Viales liofilizados: CJC–1295 sin DAC (5 mg) / Ipamorelin (5 mg)"],
        ["Vía de administración", "Subcutánea"],
        ["Aspecto", "Polvo blanco liofilizado"],
      ],
      descripcion: [
        "Este blend combina CJC–1295 sin DAC e Ipamorelin en un solo vial de 10 mg totales. Ambos son potentes secretagogos de hormona del crecimiento (GH), utilizados ampliamente en medicina regenerativa, optimización metabólica y terapias de recuperación. El efecto sinérgico incrementa de manera fisiológica los pulsos de GH, mejora el sueño profundo, acelera la reparación tisular y optimiza el rendimiento físico.",
      ],
      beneficios: ["Estimulación natural del pulso de hormona del crecimiento (GH).", "Incremento de la masa muscular magra y reducción de grasa.", "Aceleración de la recuperación física y tisular.", "Mejora del sueño profundo y del sueño REM.", "Optimización del metabolismo basal y de la energía celular.", "Compatible con BPC-157, TB-500 y MOTS-c."],
      reconstitucion: {
        subtitulo: "Contenido · vial único 10 mg",
        contenido: ["CJC–1295 sin DAC: 5 mg", "Ipamorelin: 5 mg"],
        pasos: ["Añadir 2 ml de agua bacteriostática al vial de 10 mg.", "Disolver suavemente sin agitar con fuerza."],
        concentracion: "5 mg/ml (mezcla total). CJC–1295 sin DAC: 2.5 mg/ml · Ipamorelin: 2.5 mg/ml",
        conservacion: "Mantener refrigerado entre 2–8 °C.",
        vida_util: "Vida útil: hasta 30 días reconstituido.",
      },
      protocolo: {
        titulo: "Protocolo de administración",
        bloques: [
          { titulo: "Dosis estándar", items: ["0.1 ml por aplicación (0.5 mg de blend).", "Equivalente a 0.25 mg de CJC-1295 sin DAC.", "Equivalente a 0.25 mg de Ipamorelin."] },
          { titulo: "Frecuencia", items: ["1 vez al día (noche antes de dormir) o", "2 veces al día (mañana en ayunas y noche)."] },
          { titulo: "Duración del ciclo", texto: "8–12 semanas." },
          { titulo: "Recomendación", texto: "Aplicar siempre en tejido subcutáneo profundo en abdomen o muslo." },
        ],
      },
      notas: {
        titulo: "Notas clínicas y precauciones",
        items: ["No utilizar en embarazo o lactancia.", "Evitar uso en pacientes con antecedentes de cáncer activo.", "Puede causar somnolencia ligera las primeras aplicaciones.", "Compatible con protocolos regenerativos y metabólicos combinados.", "Uso exclusivo bajo supervisión médica."],
      },
    },
  },

  // ── PERFORMANCE ───────────────────────────────────────────────────────────
  {
    slug: "mots-c",
    nombre: "MOTS-c",
    subtitulo: "Péptido derivado de la mitocondria · Vial liofilizado 40 mg",
    familia: "PERFORMANCE",
    sku: "RX-PER-002",
    mg_por_vial: 40,
    orden: 5,
    datos: {
      ficha: [
        ["Tipo", "Péptido derivado de la mitocondria"],
        ["Presentación", "Péptido liofilizado de 40 mg en un vial de 3 ml"],
        ["Vía de administración", "Subcutánea (SC)"],
        ["Apariencia", "Polvo liofilizado blanco"],
      ],
      descripcion: [
        "El MOTS-c es un péptido derivado de la mitocondria que regula la homeostasis metabólica, mejora la sensibilidad a la insulina y promueve la oxidación de grasas. Se utiliza comúnmente en protocolos de optimización metabólica, rendimiento de resistencia y pérdida de grasa.",
      ],
      reconstitucion: {
        materiales: MATERIALES,
        texto: "Añada 2 ml de agua bacteriostática al vial de 40 mg. Agite suavemente (sin agitar) hasta que el polvo se disuelva por completo y la solución quede transparente.",
        concentracion: "40 mg ÷ 2 ml = 20 mg/ml",
        conservacion: "Conservar refrigerado entre 2 y 8 °C. Utilizar en un plazo de 20 a 30 días.",
        pasos: ["Desinfectar el tapón del vial.", "Extraer 2 ml de agua BAC.", "Inyectar lentamente a lo largo de la pared del vial.", "Dejar reposar de 1 a 2 minutos.", "Girar suavemente (NO agitar).", "Asegurarse de que la solución esté clara."],
      },
      conversion: {
        titulo: "Referencia de dosificación",
        columnas: ["Dosis (mg)", "Volumen (ml)", "Unidades"],
        filas: [["5 mg", "0.25 mL", "25 unidades"], ["10 mg", "0.50 mL", "50 unidades"], ["15 mg", "0.75 mL", "75 unidades"]],
      },
      protocolo: {
        titulo: "Protocolo de administración",
        bloques: [
          { items: ["Frecuencia: 2 a 3 veces por semana", "Aplicar: Por la mañana o antes del entrenamiento", "Ciclo: 4 a 6 semanas"] },
          { titulo: "Almacenamiento", items: ["Refrigerar a una temperatura de 2–8 °C.", "Usar dentro de los 20 a 30 días posteriores.", "No congelar."] },
        ],
      },
      notas: {
        titulo: "Notas importantes",
        items: ["Mantener una técnica estéril.", "No utilizar si la solución está turbia.", "Evitar agitar el vial.", "Solo para uso profesional o de investigación."],
      },
    },
  },

  {
    slug: "bpc-157",
    nombre: "BPC-157",
    subtitulo: "Péptido regenerativo · Vial liofilizado 10 mg",
    familia: "PERFORMANCE",
    sku: "RX-PER-001",
    mg_por_vial: 10,
    orden: 6,
    datos: {
      ficha: [
        ["Clasificación", "Péptido sintético derivado de proteína protectora gástrica"],
        ["Presentación", "Vial liofilizado de 10 mg"],
        ["Vía de administración", "Subcutánea, intramuscular o tópica"],
        ["Aspecto", "Polvo liofilizado blanco"],
      ],
      descripcion: [
        "El BPC-157 (Body Protection Compound-157) es un péptido sintético derivado de una proteína protectora presente naturalmente en el jugo gástrico.",
        "Es ampliamente estudiado por su capacidad para acelerar procesos de reparación tisular y regeneración en múltiples tejidos.",
        { intro: "El BPC-157 ha demostrado efectos importantes en:", items: ["Reparación de tejidos blandos", "Regeneración de tendones y ligamentos", "Cicatrización de heridas", "Reducción de inflamación", "Protección gastrointestinal"] },
        { intro: "Se utiliza frecuentemente en protocolos médicos enfocados en:", items: ["Recuperación musculoesquelética", "Lesiones deportivas", "Regeneración de tendones y ligamentos", "Recuperación post quirúrgica", "Protocolos de medicina regenerativa"] },
      ],
      mecanismo: {
        intro: "El BPC-157 actúa modulando múltiples vías biológicas relacionadas con la reparación y regeneración de tejidos.",
        bloques: [
          { titulo: "Estimulación de angiogénesis", texto: "Promueve la formación de nuevos vasos sanguíneos, mejorando la oxigenación." },
          { titulo: "Activación de fibroblastos", texto: "Estimula la proliferación de fibroblastos responsables de la síntesis de colágeno." },
          { titulo: "Regulación de mediadores inflamatorios", texto: "Reduce la expresión de citocinas proinflamatorias, ayudando a disminuir inflamación local." },
          { titulo: "Protección gastrointestinal", texto: "Derivado de una proteína gástrica protectora, contribuye a mantener la integridad de la mucosa gastrointestinal." },
          { titulo: "Regeneración de tejidos musculoesqueléticos", texto: "Favorece:", items: ["Tendones", "Ligamentos", "Músculo esquelético"] },
        ],
      },
      beneficios: ["Favorece la regeneración muscular", "Mejora la cicatrización de heridas", "Reduce inflamación local", "Estimula angiogénesis", "Apoya recuperación post quirúrgica", "Protección gastrointestinal"],
      reconstitucion: {
        materiales: MATERIALES,
        texto: "Agregar 2 ml de agua bacteriostática al vial de 10 mg. Disolver suavemente hasta obtener una solución homogénea.",
        concentracion: "10 mg ÷ 2 ml = 5 mg/ml",
        conservacion: REFRIGERAR,
        vida_util: "Vida útil reconstituido: hasta 30 días.",
      },
      conversion: {
        nota: "Una jeringa de insulina de 1 ml contiene 100 unidades.",
        equivalencia: "Con esta dilución: 1 unidad = 0.05 mg de BPC-157",
        titulo: "Conversión según dosis clínica semanal",
        columnas: ["Dosis semanal", "Unidades en jeringa"],
        filas: [["0.25 mg", "5 unidades"], ["0.5 mg", "10 unidades"], ["1 mg", "20 unidades"], ["2 mg", "40 unidades"]],
      },
      protocolo: {
        titulo: "Protocolo clínico regenerativo",
        bloques: [
          { titulo: "Dosis común", texto: "0.25 – 0.5 mg por aplicación (5 – 10 unidades)" },
          { titulo: "Dosis terapéutica", texto: "0.5 – 1 mg por día (10 – 20 unidades)" },
          { titulo: "Frecuencia", texto: "1 – 2 aplicaciones diarias" },
          { titulo: "Duración típica", texto: "4 – 6 semanas según evolución clínica." },
          { titulo: "Sitios de aplicación", texto: "Subcutáneo cercano al área lesionada.", items: ["Abdomen", "Muslo"], cierre: "En lesiones musculoesqueléticas se recomienda aplicación peri-lesional." },
        ],
      },
      contraindicaciones: {
        intro: "El uso de BPC-157 debe evaluarse cuidadosamente en:",
        items: ["Embarazo o lactancia", "Pacientes con cáncer activo", "Hipersensibilidad conocida a péptidos"],
      },
      efectos: {
        intro: "El BPC-157 generalmente es bien tolerado. En algunos casos pueden presentarse:",
        items: ["Irritación leve en el sitio de inyección", "Eritema local", "Sensibilidad leve"],
        cierre: "Estos efectos suelen ser transitorios y de corta duración.",
      },
    },
  },

  {
    slug: "tb-500",
    nombre: "TB-500",
    subtitulo: "Péptido regenerativo · Thymosin β4 · Vial liofilizado 10 mg",
    familia: "PERFORMANCE",
    sku: "RX-PER-003",
    mg_por_vial: 10,
    orden: 7,
    datos: {
      ficha: [
        ["Clasificación", "Fragmento sintético de Thymosin Beta-4"],
        ["Presentación", "Vial liofilizado de 10 mg (vial de 3 ml)"],
        ["Vía de administración", "Subcutánea (SC)"],
        ["Aspecto", "Polvo liofilizado blanco"],
      ],
      descripcion: [
        "El TB-500 es un péptido sintético derivado de la proteína Thymosin Beta-4, una proteína natural presente en múltiples tejidos del organismo involucrada en procesos de reparación celular.",
        "Este péptido es conocido por su capacidad para estimular la regeneración tisular, la migración celular y la reparación musculoesquelética.",
        { intro: "El TB-500 se utiliza frecuentemente en protocolos regenerativos para:", items: ["Recuperación de lesiones musculares", "Reparación de tendones y ligamentos", "Regeneración de tejido conectivo", "Recuperación post quirúrgica", "Protocolos de medicina deportiva"] },
      ],
      mecanismo: {
        intro: "El TB-500 modula múltiples procesos celulares relacionados con la regeneración de tejidos.",
        bloques: [
          { titulo: "Migración celular", texto: "Favorece el desplazamiento de células reparadoras hacia zonas lesionadas, acelerando los procesos de regeneración." },
          { titulo: "Estimulación de angiogénesis", texto: "Promueve la formación de nuevos vasos sanguíneos, mejorando la oxigenación y nutrición de tejidos lesionados." },
          { titulo: "Reparación musculoesquelética", texto: "Participa en la regeneración de:", items: ["Músculo esquelético", "Tendones", "Ligamentos", "Tejido conectivo"] },
        ],
      },
      beneficios: ["Acelera la recuperación de lesiones musculares", "Favorece la regeneración de tendones y ligamentos", "Mejora la cicatrización de tejidos", "Estimula angiogénesis", "Reduce inflamación local", "Mejora movilidad y recuperación funcional"],
      reconstitucion: {
        materiales: MATERIALES,
        texto: "Agregar 2 ml de agua bacteriostática al vial de 10 mg. Disolver suavemente hasta obtener una solución homogénea.",
        concentracion: "10 mg ÷ 2 ml = 5 mg/ml",
        conservacion: REFRIGERAR,
        vida_util: "Vida útil reconstituido: hasta 30 días.",
      },
      conversion: {
        nota: "Una jeringa de insulina de 1 ml contiene 100 unidades.",
        equivalencia: "Con esta dilución: 1 unidad = 0.05 mg de TB-500",
        titulo: "Conversión según dosis clínica semanal",
        columnas: ["Cantidad", "Unidades en jeringa"],
        filas: [["0.5 mg", "10 unidades"], ["1 mg", "20 unidades"], ["2 mg", "40 unidades"], ["2.5 mg", "50 unidades"], ["5 mg", "100 unidades"]],
      },
      protocolo: {
        titulo: "Protocolo clínico regenerativo (subcutáneo)",
        bloques: [
          { titulo: "Dosis común", texto: "2 – 2.5 mg (40 – 50 unidades)" },
          { titulo: "Frecuencia", texto: "2 aplicaciones por semana" },
          { titulo: "Duración típica", texto: "4 – 6 semanas según evolución clínica." },
        ],
      },
      compatibilidad: { intro: "Puede combinarse con:", items: ["BPC-157", "GHK-Cu", "PRP", "Exosomas"] },
      contraindicaciones: {
        intro: "El uso de TB-500 debe evaluarse cuidadosamente en:",
        items: ["Embarazo o lactancia", "Pacientes con cáncer activo", "Hipersensibilidad conocida a péptidos"],
      },
      efectos: {
        intro: "El TB-500 generalmente es bien tolerado. Algunos efectos leves pueden incluir:",
        items: ["Irritación en sitio de inyección", "Eritema leve", "Sensibilidad local"],
      },
    },
  },

  // ── BALANCE ───────────────────────────────────────────────────────────────
  {
    slug: "dsip",
    nombre: "DSIP",
    subtitulo: "Regulación del sueño y estrés · Vial liofilizado 10 mg",
    familia: "BALANCE",
    sku: "RX-BAL-001",
    mg_por_vial: 10,
    orden: 8,
    datos: {
      ficha: [
        ["Tipo / Familia", "Péptido neuromodulador (Delta Sleep Inducing Peptide)."],
        ["Presentación", "Vial liofilizado de 10 mg"],
        ["Vía de administración", "Subcutánea o intranasal."],
        ["Vida media", "Corta (~2 minutos), pero con efectos prolongados en regulación del sueño."],
      ],
      descripcion: [
        "El DSIP es un péptido con potentes efectos en la regulación del ciclo sueño-vigilia. Favorece el inicio y la profundidad del sueño de ondas lentas (sueño delta), reduce el insomnio y modula la respuesta al estrés. Es un apoyo clave para pacientes con insomnio crónico, estrés elevado o alteraciones circadianas.",
      ],
      beneficios: ["Facilita el inicio y mantenimiento del sueño profundo.", "Regula los ciclos circadianos.", "Disminuye la actividad simpática y el cortisol.", "Puede mejorar la tolerancia al dolor.", "Favorece la recuperación mental y física."],
      beneficios_titulo: "Funciones principales",
      reconstitucion: {
        texto: "Agregar 2 ml de agua bacteriostática al vial de 10 mg.",
        concentracion: "5000 mcg/ml",
        conservacion: "Liofilizado: mantener en refrigeración (2–8 °C) o ambiente fresco. Reconstituido: refrigerar entre 2–8 °C.",
        vida_util: "Vida útil: 20–30 días tras reconstitución.",
      },
      protocolo: {
        titulo: "Métodos de administración",
        bloques: [
          { titulo: "Vía", texto: "Subcutánea o intranasal." },
          { titulo: "Dosis típica", items: ["Subcutánea: 100–300 mcg antes de dormir.", "Intranasal: 50–150 mcg en spray antes de dormir."] },
          { titulo: "Duración de ciclo", texto: "2–6 semanas, según el caso clínico." },
        ],
      },
      contraindicaciones: {
        titulo: "Contraindicaciones y efectos secundarios",
        items: ["Contraindicaciones absolutas: Hipersensibilidad.", "Relativas: Embarazo, lactancia.", "Efectos secundarios comunes: Somnolencia prolongada, fatiga matutina leve.", "Efectos secundarios raros: Cambios en presión arterial o irritabilidad."],
      },
      notas: {
        titulo: "Consideraciones clínicas",
        items: ["Útil en pacientes con insomnio, jet lag o turnos nocturnos.", "Puede combinarse con Selank para reducir ansiedad asociada al insomnio.", "No genera dependencia ni síndrome de abstinencia como hipnóticos convencionales.", "Excelente herramienta en protocolos de bienestar, longevidad y manejo de estrés.", "Ideal para clínicas que buscan alternativas seguras frente a fármacos hipnóticos tradicionales."],
      },
      tecnicos: [
        ["Presentación", "10 mg vial liofilizado"],
        ["Reconstitución", "2 ml bacteriostática → 5000 mcg/ml"],
        ["Vías de administración", "Subcutánea o intranasal"],
        ["Dosis mínima", "100 mcg"],
        ["Dosis máxima", "300 mcg"],
        ["Frecuencia", "1 vez al día (noche)"],
        ["Duración típica", "4–6 semanas"],
        ["Objetivos", "Sueño profundo, estrés, recuperación"],
        ["Secuencia", "Trp-Ala-Gly-Gly-Asp-Ala-Ser-Gly-Glu"],
        ["Fórmula molecular", "C35H48N10O15"],
        ["Peso molecular", "848.8 g/mol"],
        ["Número CAS", "62568-57-4"],
      ],
    },
  },

  {
    slug: "kpv",
    nombre: "KPV",
    subtitulo: "Tripéptido antiinflamatorio derivado de α-MSH · Vial liofilizado 10 mg",
    familia: "BALANCE",
    sku: "RX-BAL-002",
    mg_por_vial: 10,
    orden: 9,
    datos: {
      ficha: [
        ["Tipo / Clasificación", "Tripéptido C-terminal de la hormona alfa-estimulante de melanocitos (α-MSH); secuencia Lisina–Prolina–Valina."],
        ["Presentación", "Vial liofilizado / 10 mg"],
        ["Vía de administración", "Subcutánea (uso general en investigación; también estudiado por vía oral)."],
        ["Aspecto", "Polvo liofilizado."],
      ],
      descripcion: [
        "Tripéptido C-terminal de la α-MSH (Lys-Pro-Val). Actividad antiinflamatoria e inmunomoduladora; en modelos de colitis reduce la inflamación intestinal.",
        "KPV corresponde a los residuos 11–13 de la α-MSH (péptido de 13 aminoácidos derivado de la proopiomelanocortina, POMC) y conserva el perfil de señalización antiinflamatoria de la hormona completa en modelos preclínicos, sin actividad pigmentaria.",
      ],
      mecanismo: {
        intro: "Inhibe vías proinflamatorias (NF-κB). Fuente citada en el catálogo: Dalmasso et al., Am J Physiol GI 2008.",
        bloques: [
          { titulo: "Mecanismo de acción ampliado", items: ["Inhibe la translocación nuclear de NF-κB y la activación del inflamasoma NLRP3.", "Suprime la producción de citocinas proinflamatorias TNF-α, IL-1β e IL-6.", "A diferencia de la α-MSH completa, actúa por mecanismos independientes de receptor (no requiere activación de MC1R) en varios de los modelos estudiados.", "Es transportado a células intestinales mediante el transportador PepT1, lo que sustenta su estudio por vía oral en modelos de enfermedad inflamatoria intestinal (EII)."] },
          { titulo: "Aplicaciones de investigación reportadas", items: ["Enfermedad inflamatoria intestinal (colitis).", "Cicatrización de heridas.", "Psoriasis y dermatitis atópica (modelos de inflamación cutánea)."] },
        ],
      },
      contraindicaciones: {
        titulo: "Contraindicaciones y precauciones",
        intro: "No se identificó, en las fuentes públicas consultadas, un listado formal de contraindicaciones específico para KPV. Por tratarse de un producto de uso exclusivo en investigación, se recomienda aplicar las mismas precauciones generales del resto del portafolio (no usar en embarazo o lactancia, evaluar hipersensibilidad, uso exclusivo bajo supervisión profesional).",
      },
      tecnicos: [
        ["Secuencia", "H-Lys-Pro-Val-OH"],
        ["Fórmula molecular", "C16H30N4O4"],
        ["Peso molecular", "342.44 g/mol (base libre)"],
        ["Número CAS", "67727-97-3 (base libre). Nota: algunos proveedores listan la sal de acetato bajo CAS 69661-02-5."],
      ],
      revisar: ["La ficha del PDF cita el código interno RS-PERF-005 para KPV, pero la etiqueta del vial dice RX-BAL-002. Se cargó el código del vial."],
    },
  },

  // ── BEAUTY ────────────────────────────────────────────────────────────────
  {
    slug: "ghk-cu",
    nombre: "GHK-Cu",
    subtitulo: "Péptido bioactivo con cobre · Vial liofilizado 50 mg",
    familia: "BEAUTY",
    sku: "RX-BEA-001",
    mg_por_vial: 50,
    orden: 10,
    datos: {
      ficha: [
        ["Clasificación", "Tripéptido natural con afinidad por cobre (glicil–L–histidil–L–lisina)"],
        ["Presentación", "Vial liofilizado de 50 mg (vial de 3 ml)"],
        ["Vía de administración", "Subcutánea (SC) o uso tópico posterior a microneedling"],
        ["Aspecto", "Polvo liofilizado color azul claro"],
      ],
      descripcion: [
        "El GHK–Cu es un tripéptido natural compuesto por glicina, histidina y lisina que forma un complejo bioactivo con cobre.",
        "Es uno de los péptidos más estudiados en medicina regenerativa y estética por su capacidad para estimular procesos de reparación tisular.",
        "Promueve la síntesis de colágeno tipo I y III, estimula la regeneración cutánea, mejora la calidad de la piel, favorece el crecimiento capilar y acelera la cicatrización.",
        { intro: "Se utiliza frecuentemente en protocolos de:", items: ["Bioestimulación dérmica", "Rejuvenecimiento facial", "Regeneración capilar", "Recuperación post láser o microneedling"] },
      ],
      mecanismo: {
        intro: "El GHK–Cu (Glycyl–L–Histidyl–L–Lysine Copper Complex) es un tripéptido endógeno presente de forma natural en plasma humano, saliva y orina. Su función principal es actuar como señal molecular de reparación tisular. Cuando se une al cobre (Cu²⁺), el complejo regula múltiples procesos celulares relacionados con regeneración y reparación.",
        bloques: [
          { titulo: "Regulación de expresión génica", texto: "GHK–Cu puede modular la expresión de miles de genes, activando genes asociados con reparación tisular y suprimiendo genes relacionados con inflamación." },
          { titulo: "Estimulación de fibroblastos", texto: "Promueve la proliferación de fibroblastos y aumenta la producción de:", items: ["Colágeno tipo I", "Colágeno tipo III", "Elastina", "Proteoglicanos", "Glicosaminoglicanos"], cierre: "Esto mejora la estructura y firmeza dérmica." },
          { titulo: "Regeneración de la matriz extracelular", texto: "Estimula la remodelación del tejido dérmico y la reparación del tejido dañado." },
          { titulo: "Actividad antiinflamatoria y antioxidante", texto: "Reduce mediadores inflamatorios y neutraliza radicales libres, disminuyendo el daño oxidativo." },
          { titulo: "Estimulación de angiogénesis", texto: "Promueve la formación de nuevos vasos sanguíneos que mejoran la oxigenación y nutrición de los tejidos." },
          { titulo: "Estimulación del crecimiento capilar", texto: "Puede aumentar el tamaño del folículo piloso y prolongar la fase de crecimiento del cabello." },
        ],
      },
      beneficios: ["Estimula producción de colágeno y elastina", "Mejora firmeza y elasticidad de la piel", "Favorece regeneración dérmica", "Estimula angiogénesis y reparación tisular", "Mejora textura y luminosidad de la piel"],
      reconstitucion: {
        materiales: MATERIALES,
        texto: "Agregar 2.5 ml de agua bacteriostática al vial de 50 mg. Disolver suavemente hasta obtener una solución homogénea.",
        concentracion: "20 mg/mL",
        conservacion: REFRIGERAR,
        vida_util: "Vida útil reconstituido: hasta 20 días.",
        pasos: ["Limpiar el tapón del vial con alcohol.", "Cargar el agua bacteriostática con jeringa estéril.", "Inyectar lentamente por la pared del vial.", "Dejar reposar para que el polvo se disuelva.", "Mezclar suavemente hasta completa disolución.", "No agitar de forma brusca."],
      },
      conversion: {
        nota: "Una jeringa de insulina de 1 ml contiene 100 unidades.",
        equivalencia: "Con esta dilución: 1 unidad = 0.25 mg de GHK–Cu",
        titulo: "Conversión según dosis clínica semanal",
        columnas: ["Cantidad", "Unidades en jeringa"],
        filas: [["2.5 mg", "10 unidades"], ["5 mg", "20 unidades"], ["7.5 mg", "30 unidades"], ["10 mg", "40 unidades"], ["12.5 mg", "50 unidades"]],
      },
      protocolo: {
        titulo: "Guía general de dosificación",
        bloques: [
          { titulo: "Rango típico", texto: "1 mg – 5 mg por aplicación" },
          { titulo: "Frecuencia", texto: "2–3 veces por semana (según protocolo)" },
          { titulo: "Contexto de aplicación", items: ["Soporte localizado (piel, cuero cabelludo, tejido blando)", "Protocolos estéticos", "Estrategias de soporte regenerativo"] },
          { titulo: "Duración", items: ["Ciclos típicos de 4–8 semanas", "Ajustable según criterio clínico"] },
          { titulo: "Protocolo clínico estético (subcutáneo)", items: ["Por punto de inyección: 10 – 20 unidades (2.5 – 5 mg)", "Total por sesión: 20 – 40 unidades (5 – 10 mg)", "Frecuencia: 1 sesión por semana durante 4–6 semanas"] },
          { titulo: "Uso con microneedling / Dermapen", texto: "El GHK-Cu también puede aplicarse tópicamente posterior a procedimientos de microneedling para facilitar la penetración dérmica.", items: ["Microneedling / Dermapen", "PRP", "Láser fraccionado"], cierre: "Aplicar 2–3 gotas sobre la zona tratada inmediatamente después del procedimiento." },
        ],
        nota: "La dosificación, frecuencia y vía de aplicación deben ser determinadas por un profesional de la salud calificado según cada caso.",
      },
      compatibilidad: { intro: "Puede combinarse con:", items: ["PRP", "Exosomas", "BPC-157", "TB-500", "Microneedling"] },
      contraindicaciones: {
        intro: "El uso de GHK–Cu debe evitarse o evaluarse cuidadosamente en las siguientes situaciones:",
        items: ["Embarazo o lactancia", "Infección activa en el sitio de aplicación", "Hipersensibilidad conocida a péptidos o cobre", "Pacientes con cáncer activo"],
        cierre: "Debido a su capacidad de estimular procesos regenerativos y angiogénesis, su uso debe evaluarse cuidadosamente en pacientes con neoplasias activas.",
      },
      efectos: {
        intro: "GHK–Cu generalmente es bien tolerado. Sin embargo, pueden presentarse efectos leves como:",
        items: ["Eritema transitorio", "Inflamación leve en el punto de inyección", "Sensibilidad local", "Equimosis leve"],
        cierre: "Estos efectos suelen resolverse espontáneamente en pocas horas.",
      },
      revisar: ["La ficha se contradice sola: dice reconstituir con 2.5 ml (concentración final 20 mg/mL) pero su tabla de conversión está calculada a 0.25 mg por unidad, que corresponde a 25 mg/mL, o sea a 2 ml de agua. La calculadora usa 2.5 ml, que es lo que indica el protocolo de reconstitución. Confirmar con el proveedor cuál de los dos vale."],
    },
  },

  {
    slug: "glow-70",
    nombre: "Glow 70",
    subtitulo: "Blend regenerativo avanzado · BPC-157 10 mg + TB-500 10 mg + GHK-Cu 50 mg",
    familia: "BEAUTY",
    sku: "RX-BEA-002",
    mg_por_vial: 70,
    orden: 11,
    componentes: [
      { nombre: "TB-500", cantidad: "10 mg", vd: "" },
      { nombre: "BPC-157", cantidad: "10 mg", vd: "" },
      { nombre: "GHK-Cu", cantidad: "50 mg", vd: "" },
    ],
    datos: {
      ficha: [
        ["Tipo", "Blend regenerativo avanzado de péptidos"],
        ["Clasificación", "Combinación sinérgica de TB-500, BPC-157 y GHK-Cu"],
        ["Presentación", "Viales liofilizados: TB-500 (10 mg) / BPC-157 (10 mg) / GHK-Cu (50 mg)"],
        ["Vía de administración", "Subcutánea o intradérmica"],
        ["Aspecto", "Polvo blanco liofilizado"],
      ],
      descripcion: [
        "Glow 70 es una formulación regenerativa de Aeternal Science que combina tres péptidos biológicamente activos con potente acción sinérgica: TB-500 para la regeneración de tejidos, BPC-157 para la reparación vascular y gastrointestinal, y GHK-Cu como agente rejuvenecedor dérmico y estimulador del colágeno. Juntos promueven una reparación tisular acelerada, reducción de inflamación y mejora del tono y elasticidad de la piel.",
      ],
      beneficios: ["Regeneración tisular avanzada (piel, músculo, mucosa y vasos).", "Reducción de inflamación y aceleración de procesos de cicatrización.", "Estimulación de colágeno tipo I y III para firmeza dérmica.", "Mejora microcirculación y oxigenación cutánea.", "Disminuye fibrosis, estrías y signos visibles de envejecimiento celular."],
      reconstitucion: {
        pasos: ["Agrega 2.5 mL de agua bacteriostática lentamente por la pared del vial.", "Deja que el polvo se disuelva de forma natural; no agites.", "Refrigera inmediatamente después de mezclar."],
        concentracion: "Volumen total tras la reconstitución: 2.5 mL (250 unidades en una jeringa estándar de insulina de 100 unidades / 1 mL)",
        conservacion: REFRIGERAR,
        vida_util: "Vida útil después de la reconstitución: 28 días en refrigeración.",
        tabla: { titulo: "Concentración por mL", columnas: ["Péptido", "Concentración"], filas: [["TB-500", "4 mg/mL"], ["BPC-157", "4 mg/mL"], ["GHK-Cu", "20 mg/mL"]] },
      },
      conversion: {
        titulo: "Desglose de dosis por 20 unidades (0.20 mL)",
        columnas: ["Péptido", "Dosis"],
        filas: [["TB-500", "0.8 mg"], ["BPC-157", "0.8 mg"], ["GHK-Cu", "4 mg"]],
        equivalencia: "Dosis total de péptidos activos por inyección: 5.6 mg",
      },
      protocolo: {
        titulo: "Protocolo de administración",
        bloques: [
          { items: ["Vía: Subcutánea o intradérmica (zonas de regeneración o estética facial).", "Dosis estándar: 0.2–0.3 ml de cada vial en la misma sesión (dosis combinada total ≈ 1 ml).", "En tratamientos localizados: microinyecciones en puntos dérmicos o subcutáneos.", "Frecuencia: 1–2 veces por semana según protocolo clínico.", "Duración del tratamiento: 4–8 semanas."] },
        ],
      },
      notas: {
        titulo: "Notas clínicas y precauciones",
        intro: "Puede combinarse con PRP, exosomas o láser fraccionado para sinergia regenerativa.",
        items: ["Compatible con terapias de bioestimulación facial y capilar.", "No usar durante embarazo o lactancia.", "Bien tolerado; ocasionalmente puede causar eritema local leve.", "Uso exclusivo bajo supervisión médica especializada."],
      },
    },
  },

  // ── LONGEVITY ─────────────────────────────────────────────────────────────
  {
    slug: "nad-plus",
    nombre: "NAD+",
    subtitulo: "Coenzima metabólica esencial · Vial liofilizado 500 mg",
    familia: "LONGEVITY",
    sku: "RX-LON-002",
    mg_por_vial: 500,
    orden: 12,
    datos: {
      ficha: [
        ["Clasificación", "Nicotinamida adenina dinucleótido (NAD+)"],
        ["Presentación", "Vial liofilizado de 500 mg (vial de 10 ml)"],
        ["Vía de administración", "Subcutánea (SC) o Intravenosa (IV)"],
        ["Aspecto", "Polvo liofilizado blanco"],
      ],
      descripcion: [
        "El NAD+ (Nicotinamida Adenina Dinucleótido) es una coenzima fundamental presente en todas las células del organismo y esencial para múltiples procesos metabólicos y energéticos.",
        "Participa directamente en la producción de ATP, la reparación del ADN y la regulación de enzimas asociadas con longevidad celular como las sirtuinas.",
        "Los niveles de NAD+ disminuyen progresivamente con la edad, lo que se ha asociado con alteraciones metabólicas, envejecimiento celular y reducción de la función mitocondrial.",
        { intro: "El NAD+ se utiliza en protocolos médicos enfocados en:", items: ["Optimización metabólica", "Mejora de energía celular", "Apoyo mitocondrial", "Protocolos de longevidad", "Recuperación celular"] },
      ],
      mecanismo: {
        intro: "El NAD+ actúa como cofactor central en reacciones de oxidación-reducción dentro del metabolismo celular.",
        bloques: [
          { titulo: "Producción de energía celular", texto: "Participa en procesos metabólicos como:", items: ["Glucólisis", "Ciclo de Krebs", "Cadena de transporte de electrones"], cierre: "Estos procesos permiten la producción de ATP en las mitocondrias." },
          { titulo: "Activación de sirtuinas", texto: "El NAD+ regula enzimas conocidas como sirtuinas, que participan en:", items: ["Reparación del ADN", "Regulación metabólica", "Protección contra estrés oxidativo"] },
          { titulo: "Reparación celular", texto: "Participa en mecanismos de reparación del ADN y mantenimiento de la integridad celular." },
          { titulo: "Función mitocondrial", texto: "Favorece el funcionamiento adecuado de las mitocondrias, mejorando la producción de energía celular." },
        ],
      },
      beneficios: ["Mejora producción de energía celular", "Optimiza función mitocondrial", "Favorece reparación del ADN", "Apoya protocolos de longevidad", "Mejora metabolismo energético", "Reduce estrés oxidativo celular"],
      reconstitucion: {
        materiales: MATERIALES,
        texto: "Agregar 5 ml de agua bacteriostática al vial de 500 mg. Disolver suavemente hasta obtener una solución homogénea.",
        concentracion: "500 mg ÷ 5 ml = 100 mg/ml",
        conservacion: REFRIGERAR,
        vida_util: "Vida útil reconstituido: hasta 30 días.",
      },
      conversion: {
        nota: "Una jeringa de insulina de 1 ml contiene 100 unidades.",
        equivalencia: "Con esta dilución: 1 unidad = 1 mg de NAD+",
        titulo: "Conversión según dosis clínica semanal",
        columnas: ["Cantidad", "Unidades en jeringa"],
        filas: [["50 mg", "50 unidades"], ["100 mg", "100 unidades"], ["200 mg", "200 unidades"], ["300 mg", "300 unidades"]],
      },
      protocolo: {
        titulo: "Protocolo clínico",
        bloques: [
          { titulo: "Subcutáneo · dosis común", texto: "50 – 100 mg por aplicación (50 – 100 unidades)" },
          { titulo: "Subcutáneo · frecuencia", texto: "2 – 3 aplicaciones por semana" },
          { titulo: "Intravenoso · dosis común", texto: "250 – 500 mg por sesión. Administración mediante infusión IV lenta. Frecuencia variable según protocolo clínico." },
        ],
      },
      compatibilidad: { intro: "Puede combinarse con:", items: ["Tesamorelina", "MOTS-c", "Semaglutida", "Tirzepatida"] },
      contraindicaciones: {
        intro: "El uso de NAD+ debe evaluarse cuidadosamente en:",
        items: ["Embarazo o lactancia", "Hipersensibilidad conocida a nicotinamida o derivados"],
      },
      efectos: {
        intro: "El NAD+ generalmente es bien tolerado. Algunos efectos pueden incluir:",
        items: ["Sensación de calor transitoria", "Náusea leve", "Presión en el pecho durante infusión rápida"],
        cierre: "Estos efectos suelen resolverse ajustando la velocidad de administración.",
      },
    },
  },

  {
    slug: "epithalon",
    nombre: "Epithalon",
    subtitulo: "Péptido regulador epigenético · Vial liofilizado 50 mg",
    familia: "LONGEVITY",
    sku: "RX-LON-001",
    mg_por_vial: 50,
    orden: 13,
    datos: {
      ficha: [
        ["Clasificación", "Tetrapéptido sintético (Ala-Glu-Asp-Gly)"],
        ["Presentación", "Vial liofilizado de 50 mg (vial de 10 ml)"],
        ["Vía de administración", "Subcutánea (SC)"],
        ["Aspecto", "Polvo liofilizado blanco"],
      ],
      descripcion: [
        "Epithalon (Epitalon) es un tetrapéptido sintético derivado de la epitalamina, una sustancia producida por la glándula pineal.",
        "Este péptido ha sido estudiado por su capacidad para regular procesos relacionados con envejecimiento celular, incluyendo la activación de la telomerasa, la enzima responsable del mantenimiento de los telómeros.",
        { intro: "Epithalon se utiliza en protocolos enfocados en:", items: ["Longevidad celular", "Regulación del ritmo circadiano", "Apoyo al sistema endocrino", "Protección contra estrés oxidativo", "Optimización de procesos regenerativos"] },
      ],
      mecanismo: {
        intro: "Epithalon actúa modulando procesos celulares asociados con el envejecimiento y la homeostasis biológica.",
        bloques: [
          { titulo: "Activación de telomerasa", texto: "Puede estimular la actividad de la telomerasa, ayudando a mantener la longitud de los telómeros y favoreciendo la estabilidad celular." },
          { titulo: "Regulación de la glándula pineal", texto: "Contribuye a la regulación de la función pineal y la producción de melatonina." },
          { titulo: "Regulación del ritmo circadiano", texto: "Ayuda a estabilizar los ciclos biológicos relacionados con sueño y metabolismo." },
          { titulo: "Protección antioxidante", texto: "Participa en la reducción del daño oxidativo celular." },
        ],
      },
      beneficios: ["Apoya protocolos de longevidad celular", "Favorece regulación del ritmo circadiano", "Contribuye a la estabilidad epigenética", "Apoya la función pineal", "Reduce estrés oxidativo celular"],
      reconstitucion: {
        materiales: MATERIALES,
        texto: "Agregar 5 ml de agua bacteriostática al vial de 50 mg. Disolver suavemente hasta obtener una solución homogénea.",
        concentracion: "50 mg ÷ 5 ml = 10 mg/ml",
        conservacion: REFRIGERAR,
        vida_util: "Vida útil reconstituido: hasta 20 días.",
      },
      conversion: {
        nota: "Una jeringa de insulina de 1 ml contiene 100 unidades.",
        equivalencia: "Con esta dilución: 1 unidad = 0.10 mg de Epithalon",
        titulo: "Conversión según dosis clínica semanal",
        columnas: ["Cantidad", "Unidades en jeringa"],
        filas: [["1 mg", "10 unidades"], ["2 mg", "20 unidades"], ["3 mg", "30 unidades"], ["4 mg", "40 unidades"], ["5 mg", "50 unidades"]],
      },
      protocolo: {
        titulo: "Protocolo clínico de longevidad (subcutáneo)",
        bloques: [
          { titulo: "Dosis común", texto: "5 – 10 mg por día (50 – 100 unidades)" },
          { titulo: "Frecuencia", texto: "1 aplicación diaria" },
          { titulo: "Duración típica", texto: "10 – 20 días por ciclo. Los ciclos suelen repetirse 1 – 2 veces por año según protocolo clínico." },
        ],
      },
      compatibilidad: { intro: "Puede combinarse con:", items: ["NAD+", "MOTS-c", "Tesamorelina"] },
      contraindicaciones: {
        intro: "El uso de Epithalon debe evaluarse cuidadosamente en:",
        items: ["Embarazo o lactancia", "Hipersensibilidad conocida a péptidos"],
      },
      efectos: {
        intro: "Epithalon generalmente es bien tolerado. Algunos efectos leves pueden incluir:",
        items: ["Irritación leve en sitio de inyección", "Enrojecimiento local", "Sensibilidad transitoria"],
        cierre: "Estos efectos suelen resolverse espontáneamente.",
      },
    },
  },

  // ── MIND ──────────────────────────────────────────────────────────────────
  {
    slug: "selank",
    nombre: "Selank",
    subtitulo: "N-Acetyl Selank · Péptido nootrópico · Vial liofilizado 10 mg",
    familia: "MIND",
    sku: "RX-MIN-001",
    mg_por_vial: 10,
    orden: 14,
    datos: {
      ficha: [
        ["Clasificación", "Análogo sintético de tuftsin"],
        ["Presentación", "Vial liofilizado de 10 mg (vial de 3 ml)"],
        ["Vía de administración", "Subcutánea (SC) o intranasal"],
        ["Aspecto", "Polvo liofilizado blanco"],
      ],
      descripcion: [
        "El Selank es un péptido sintético derivado del péptido inmunomodulador tuftsin, desarrollado por su capacidad para modular la actividad del sistema nervioso central y regular procesos neuroquímicos relacionados con el estrés, la ansiedad y la función cognitiva.",
        "Este péptido ha sido estudiado por su capacidad para influir en sistemas neurotransmisores, particularmente el sistema GABAérgico, responsable de la regulación de la ansiedad y la estabilidad emocional.",
        { intro: "Selank se utiliza frecuentemente en protocolos enfocados en:", items: ["Reducción de ansiedad", "Mejora del estado de ánimo", "Regulación del estrés", "Mejora de funciones cognitivas", "Apoyo neuroprotector"] },
      ],
      mecanismo: {
        intro: "El Selank actúa modulando diversos sistemas neuroquímicos relacionados con el funcionamiento del sistema nervioso central.",
        bloques: [
          { titulo: "Modulación del sistema GABA", texto: "Influye en la actividad del sistema GABAérgico, promoviendo efectos ansiolíticos sin producir sedación significativa." },
          { titulo: "Regulación de neurotransmisores", texto: "Puede modular neurotransmisores relacionados con el estado de ánimo y la función cognitiva." },
          { titulo: "Actividad neuroprotectora", texto: "Participa en procesos de regulación neuronal y protección frente a estrés oxidativo." },
          { titulo: "Regulación del sistema inmunológico", texto: "Derivado de tuftsin, puede influir en ciertos procesos inmunomoduladores." },
        ],
      },
      beneficios: ["Reduce síntomas de ansiedad", "Mejora estabilidad emocional", "Favorece claridad mental", "Apoya funciones cognitivas", "Contribuye a la regulación del estrés"],
      reconstitucion: {
        materiales: MATERIALES,
        texto: "Agregar 2 ml de agua bacteriostática al vial de 10 mg. Disolver suavemente hasta obtener una solución homogénea.",
        concentracion: "10 mg ÷ 2 ml = 5 mg/ml",
        conservacion: REFRIGERAR,
        vida_util: "Vida útil reconstituido: hasta 30 días.",
      },
      conversion: {
        nota: "Una jeringa de insulina de 1 ml contiene 100 unidades.",
        equivalencia: "Con esta dilución: 1 unidad = 0.05 mg de Selank",
        titulo: "Conversión según dosis clínica semanal",
        columnas: ["Dosis semanal", "Unidades en jeringa"],
        filas: [["0.5 mg", "10 unidades"], ["1 mg", "20 unidades"], ["1.5 mg", "30 unidades"], ["2 mg", "40 unidades"]],
      },
      protocolo: {
        titulo: "Protocolo clínico",
        bloques: [
          { titulo: "Subcutáneo · dosis común", texto: "0.5 – 2 mg por día (10 – 40 unidades)" },
          { titulo: "Subcutáneo · frecuencia", texto: "Según protocolo clínico." },
          { titulo: "Protocolo intranasal", texto: "El Selank también puede administrarse por vía intranasal, permitiendo una absorción directa a través de la mucosa nasal hacia el sistema nervioso central.", items: ["Dosis común: 200 – 600 mcg por aplicación.", "Frecuencia: 1 – 3 veces al día según protocolo."] },
        ],
      },
      compatibilidad: { intro: "Puede combinarse con:", items: ["Semax", "N-Acetyl Semax", "DSIP", "Protocolos nootrópicos"] },
      contraindicaciones: {
        intro: "El uso de Selank debe evaluarse cuidadosamente en:",
        items: ["Embarazo o lactancia", "Hipersensibilidad conocida a péptidos"],
      },
      efectos: {
        intro: "El Selank generalmente es bien tolerado. Sin embargo, pueden presentarse efectos leves como:",
        items: ["Irritación nasal leve (vía intranasal)", "Irritación en sitio de inyección", "Cefalea leve"],
        cierre: "Estos efectos suelen ser transitorios y de corta duración.",
      },
      revisar: ["La ficha del PDF lo titula \"Selank 10 mg\" pero la etiqueta del vial (RX-MIN-001) dice \"N-Acetyl Selank\", que técnicamente es otro compuesto. Se mostró el nombre corto con la aclaración en el subtítulo; confirmar cuál es el producto real."],
    },
  },

  {
    slug: "semax",
    nombre: "Semax",
    subtitulo: "N-Acetyl Semax · Péptido nootrópico · Vial liofilizado 10 mg",
    familia: "MIND",
    sku: "RX-MIN-002",
    mg_por_vial: 10,
    orden: 15,
    datos: {
      ficha: [
        ["Clasificación", "Análogo sintético del fragmento ACTH (4-10)"],
        ["Presentación", "Vial liofilizado de 10 mg (vial de 3 ml)"],
        ["Vía de administración", "Subcutánea (SC) o intranasal"],
        ["Aspecto", "Polvo liofilizado blanco"],
      ],
      descripcion: [
        "El Semax es un péptido nootrópico derivado del fragmento activo de la hormona ACTH (4-10), diseñado para modular funciones neurológicas y mejorar la actividad cognitiva.",
        "Este péptido ha sido ampliamente estudiado por sus efectos neuroprotectores, moduladores del sistema nervioso central y estimuladores de la plasticidad neuronal.",
        { intro: "Semax se utiliza frecuentemente en protocolos enfocados en:", items: ["Mejora de memoria y aprendizaje", "Optimización de la concentración", "Apoyo neuroprotector", "Mejora del rendimiento cognitivo", "Regulación de procesos neurológicos"] },
      ],
      mecanismo: {
        intro: "El Semax actúa modulando diversos sistemas neuroquímicos relacionados con la función cerebral.",
        bloques: [
          { titulo: "Estimulación de factores neurotróficos", texto: "El Semax puede favorecer la expresión de BDNF (Brain-Derived Neurotrophic Factor), un factor clave para la supervivencia y plasticidad neuronal." },
          { titulo: "Regulación de neurotransmisores", texto: "Puede influir en la regulación de neurotransmisores asociados con funciones cognitivas, incluyendo:", items: ["Dopamina", "Serotonina", "Norepinefrina"], cierre: "Estos neurotransmisores participan en procesos de atención y aprendizaje." },
          { titulo: "Actividad neuroprotectora", texto: "Promueve mecanismos de protección frente a daño neuronal causado por estrés oxidativo o alteraciones metabólicas." },
          { titulo: "Mejora de la plasticidad neuronal", texto: "Contribuye a mejorar la comunicación entre neuronas y la adaptación neuronal." },
        ],
      },
      beneficios: ["Mejora memoria y capacidad de aprendizaje", "Favorece la concentración", "Apoya la función cognitiva", "Promueve la plasticidad neuronal", "Apoya protocolos de optimización neurológica", "Contribuye a la protección neuronal"],
      reconstitucion: {
        materiales: MATERIALES,
        texto: "Agregar 2 ml de agua bacteriostática al vial de 10 mg. Disolver suavemente hasta obtener una solución homogénea.",
        concentracion: "10 mg ÷ 2 ml = 5 mg/ml",
        conservacion: REFRIGERAR,
        vida_util: "Vida útil reconstituido: hasta 30 días.",
      },
      conversion: {
        nota: "Una jeringa de insulina de 1 ml contiene 100 unidades.",
        equivalencia: "Con esta dilución: 1 unidad = 0.05 mg de Semax",
        titulo: "Conversión según dosis clínica semanal",
        columnas: ["Dosis semanal", "Unidades en jeringa"],
        filas: [["0.5 mg", "10 unidades"], ["1 mg", "20 unidades"], ["1.5 mg", "30 unidades"], ["2 mg", "40 unidades"]],
      },
      protocolo: {
        titulo: "Protocolo clínico",
        bloques: [
          { titulo: "Subcutáneo · dosis común", texto: "0.5 – 2 mg por día (10 – 40 unidades)" },
          { titulo: "Subcutáneo · frecuencia", texto: "Según protocolo clínico." },
          { titulo: "Protocolo intranasal", texto: "El Semax también puede administrarse por vía intranasal, permitiendo una absorción rápida a través de la mucosa nasal hacia el sistema nervioso central.", items: ["Dosis común: 200 – 600 mcg por aplicación.", "Frecuencia: 1 – 3 veces al día según protocolo."] },
        ],
      },
      compatibilidad: { intro: "Puede combinarse con:", items: ["Selank", "N-Acetyl Semax", "DSIP", "Protocolos nootrópicos"] },
      contraindicaciones: {
        intro: "El uso de Semax debe evaluarse cuidadosamente en:",
        items: ["Embarazo o lactancia", "Hipersensibilidad conocida a péptidos"],
      },
      efectos: {
        intro: "El Semax generalmente es bien tolerado. Sin embargo, pueden presentarse efectos leves como:",
        items: ["Irritación nasal leve (vía intranasal)", "Cefalea leve", "Irritación en sitio de inyección"],
        cierre: "Estos efectos suelen ser transitorios.",
      },
      revisar: ["La ficha del PDF lo titula \"Semax 10 mg\" pero la etiqueta del vial (RX-MIN-002) dice \"N-Acetyl Semax\". Se mostró el nombre corto con la aclaración en el subtítulo; confirmar cuál es el producto real."],
    },
  },

  {
    slug: "semax-25",
    nombre: "Semax 25",
    subtitulo: "N-Acetyl Semax · Péptido nootrópico · Vial liofilizado 25 mg",
    familia: "MIND",
    sku: null,
    mg_por_vial: 25,
    orden: 16,
    sin_imagen: true,
    datos: {
      ficha: [
        ["Clasificación", "Análogo sintético del fragmento ACTH (4-10)"],
        ["Presentación", "Vial liofilizado de 25 mg (vial de 3 ml)"],
        ["Vía de administración", "Subcutánea (SC) o intranasal"],
        ["Aspecto", "Polvo liofilizado blanco"],
      ],
      descripcion: [
        "El N-Acetyl Semax es un péptido nootrópico derivado del fragmento activo de la hormona ACTH (4-10). Es una versión modificada del péptido Semax, diseñada para mejorar su estabilidad y prolongar su actividad biológica.",
        "Este péptido ha sido ampliamente estudiado por sus efectos neuroprotectores, cognitivos y moduladores del sistema nervioso central.",
        { intro: "El N-Acetyl Semax se utiliza frecuentemente en protocolos enfocados en:", items: ["Mejora de la función cognitiva", "Optimización de memoria y concentración", "Apoyo neuroprotector", "Mejora del rendimiento mental", "Regulación de procesos neurológicos"] },
      ],
      mecanismo: {
        intro: "El N-Acetyl Semax actúa modulando diversos sistemas neuroquímicos involucrados en la función cerebral.",
        bloques: [
          { titulo: "Actividad neuroprotectora", texto: "Promueve mecanismos de protección neuronal frente a estrés oxidativo y daño celular." },
          { titulo: "Regulación de neurotransmisores", texto: "Puede influir en la regulación de neurotransmisores relacionados con:", items: ["Dopamina", "Serotonina", "Norepinefrina"], cierre: "Estos sistemas están asociados con la atención, el estado de ánimo y la función cognitiva." },
          { titulo: "Estimulación de factores neurotróficos", texto: "Puede favorecer la expresión de BDNF (Brain-Derived Neurotrophic Factor), un factor clave en la plasticidad neuronal." },
          { titulo: "Mejora de la plasticidad neuronal", texto: "Contribuye a mejorar la comunicación entre neuronas y la adaptación neuronal." },
        ],
      },
      beneficios: ["Mejora la memoria y la concentración", "Favorece el rendimiento cognitivo", "Apoya la plasticidad neuronal", "Promueve protección neuronal", "Mejora la claridad mental", "Apoya protocolos de optimización neurológica"],
      reconstitucion: {
        materiales: MATERIALES,
        texto: "Agregar 2 ml de agua bacteriostática al vial de 25 mg. Disolver suavemente hasta obtener una solución homogénea.",
        concentracion: "25 mg ÷ 2 ml = 12.5 mg/ml",
        conservacion: REFRIGERAR,
        vida_util: "Vida útil reconstituido: hasta 30 días.",
      },
      conversion: {
        nota: "Una jeringa de insulina de 1 ml contiene 100 unidades.",
        equivalencia: "Con esta dilución: 1 unidad = 0.125 mg de N-Acetyl Semax",
        titulo: "Conversión según dosis clínica semanal",
        columnas: ["Dosis semanal", "Unidades en jeringa"],
        filas: [["0.625 mg", "5 unidades"], ["1.25 mg", "10 unidades"], ["2.5 mg", "20 unidades"], ["3.75 mg", "30 unidades"]],
      },
      protocolo: {
        titulo: "Protocolo clínico",
        bloques: [
          { titulo: "Subcutáneo · dosis común", texto: "1 – 3 mg por día (8 – 24 unidades)" },
          { titulo: "Subcutáneo · frecuencia", texto: "Según protocolo clínico." },
          { titulo: "Protocolo intranasal", texto: "El N-Acetyl Semax puede administrarse por vía intranasal, lo que permite una absorción rápida a través de la mucosa nasal hacia el sistema nervioso central.", items: ["Dosis común: 300 – 900 mcg por aplicación.", "Frecuencia: 1 – 2 veces al día según protocolo."] },
        ],
      },
      compatibilidad: { intro: "Puede combinarse con:", items: ["Selank", "DSIP", "Protocolos nootrópicos", "Optimización cognitiva"] },
      contraindicaciones: {
        intro: "El uso de N-Acetyl Semax debe evaluarse cuidadosamente en:",
        items: ["Embarazo o lactancia", "Hipersensibilidad conocida a péptidos"],
      },
      efectos: {
        intro: "El N-Acetyl Semax generalmente es bien tolerado. Sin embargo, pueden presentarse efectos leves como:",
        items: ["Irritación nasal leve (vía intranasal)", "Cefalea leve", "Irritación en sitio de inyección"],
        cierre: "Estos efectos suelen ser transitorios.",
      },
      revisar: ["No vino render de vial para este péptido: la carpeta MIND trae solo dos (N-Acetyl Selank y N-Acetyl Semax, ambos de 10mg). Queda sin imagen y sin SKU hasta conseguirlos. Confirmar que el producto de 25 mg existe."],
    },
  },

  // ── DRIVE ─────────────────────────────────────────────────────────────────
  {
    slug: "pt-141",
    nombre: "PT-141",
    subtitulo: "Bremelanotide · Agonista de receptores de melanocortina · Vial liofilizado 10 mg",
    familia: "DRIVE",
    sku: "RX-DRI-001",
    mg_por_vial: 10,
    orden: 17,
    datos: {
      ficha: [
        ["Otros nombres", "Bremelanotide (nombre genérico); código de desarrollo PT-141 / BMT-501."],
        ["Tipo", "Heptapéptido cíclico, análogo de la α-MSH, agonista de receptores de melanocortina."],
        ["Presentación", "Vial liofilizado / 10 mg"],
        ["Aspecto", "Polvo liofilizado."],
      ],
      descripcion: [
        "Agonista de receptores de melanocortina (MC4R) que actúa a nivel del sistema nervioso central sobre el deseo sexual. Aprobado por la FDA (Vyleesi) para el trastorno del deseo sexual hipoactivo (HSDD).",
        "PT-141 (bremelanotide) es un heptapéptido cíclico derivado de la α-MSH y de Melanotan II, diseñado para aislar el efecto sobre la función sexual de los efectos pigmentarios de la señalización melanocortínica. Es un agonista no selectivo de los receptores de melanocortina, con orden de potencia reportado MC1R > MC4R > MC3R > MC5R > MC2R; el efecto relevante para la función sexual se atribuye a la activación de MC4R en el sistema nervioso central.",
      ],
      mecanismo: {
        intro: "Activa MC4R en el SNC — mecanismo central, no vascular. Fuente citada en el catálogo: Clayton et al., RECONNECT, Obstet Gynecol 2019.",
        bloques: [
          { titulo: "Diferencia frente a inhibidores de PDE5", texto: "A diferencia de sildenafil o tadalafil, que actúan periféricamente sobre el flujo sanguíneo, PT-141 actúa de forma central sobre la vía melanocortínica que gobierna la motivación y el deseo sexual, sin ser primordialmente vasodilatador." },
          { titulo: "Antecedente regulatorio", texto: "Es el único péptido aprobado por la FDA para HSDD, comercializado como Vyleesi desde junio de 2019, tras los ensayos de Fase 3 RECONNECT (vía subcutánea). El programa intranasal de fases tempranas fue descontinuado alrededor de 2008 por incrementos de presión arterial dosis-dependientes." },
        ],
      },
      contraindicaciones: {
        titulo: "Contraindicaciones y precauciones",
        intro: "No se identificó, en las fuentes públicas consultadas, un listado formal de contraindicaciones específico equivalente. La literatura reporta náusea y rubefacción (flushing) como efectos dominantes en el perfil de tolerabilidad, y aumentos de presión arterial dosis-dependientes observados en los ensayos con la vía intranasal (descontinuada). Se recomienda aplicar las mismas precauciones generales del resto del portafolio (no usar en embarazo o lactancia, evaluar hipersensibilidad, uso exclusivo bajo supervisión profesional).",
      },
      tecnicos: [
        ["Secuencia", "Ac-Nle-cyclo[Asp-His-D-Phe-Arg-Trp-Lys]-OH"],
        ["CAS (base libre)", "189691-06-3"],
        ["CAS (sal de acetato)", "1607799-13-2"],
        ["Fórmula molecular (sal de acetato)", "C52H72N14O12"],
        ["Peso molecular (sal de acetato)", "1085.21 g/mol"],
      ],
      notas: {
        intro: "La fórmula y el peso molecular indicados corresponden a la sal de acetato, forma en la que habitualmente se suministra el péptido liofilizado de investigación.",
        items: ["Fuente: ficha de producto del catálogo Aeternal Science (CATALOGO_v4_B2B_AGO.pdf, familia Drive) + información pública de investigación (ChemicalBook, TargetMol, GlpBio, Path to Peptides, Beverly Hills Rejuvenation Center)."],
      },
      revisar: ["La ficha del PDF cita el código interno RS-DRIV-004, pero la etiqueta del vial dice RX-DRI-001. Se cargó el código del vial."],
    },
  },
];

/**
 * Pauta por defecto de cada péptido: lo que el fabricante da como dosis común, para
 * precargar el panel de aplicación de la ficha igual que la pauta del fabricante
 * precarga el armador de productos. El profesional la cambia cuando quiera.
 *
 * `dosis` es la dosis por aplicación; con ella, los mg del frasco y el agua de la ficha
 * sale solo cuántas unidades cargar en la jeringa. `rango` es el texto literal del PDF.
 * Los dos péptidos cuyo PDF no trae protocolo de aplicación (KPV y PT-141) no tienen pauta.
 */
export const PAUTAS = {
  retatrutida: { dosis: 2, unidad: "mg", rango: "1 – 2 mg por semana (10 – 20 unidades)", frecuencia: "1 aplicación semanal", duracion: "Escalar cada 4 semanas hasta 8 mg", via: "Subcutánea" },
  tirzepatida: { dosis: 2.5, unidad: "mg", rango: "2 – 2.5 mg por semana", frecuencia: "1 aplicación semanal", duracion: "Escalar cada 3 – 4 semanas hasta 10 – 12 mg", via: "Subcutánea" },
  tesamorelina: { dosis: 2, unidad: "mg", rango: "2 – 5 mg diarios", frecuencia: "1 aplicación diaria, antes de dormir", duracion: "8 – 12 semanas", via: "Subcutánea" },
  "cjc-1295-ipamorelin": { dosis: 0.5, unidad: "mg", rango: "0.1 ml por aplicación (0.5 mg de blend)", frecuencia: "1 vez al día (noche) o 2 veces al día", duracion: "8 – 12 semanas", via: "Subcutánea profunda" },
  "mots-c": { dosis: 10, unidad: "mg", rango: "5 – 15 mg por aplicación", frecuencia: "2 a 3 veces por semana, por la mañana o antes del entrenamiento", duracion: "4 a 6 semanas", via: "Subcutánea" },
  "bpc-157": { dosis: 0.5, unidad: "mg", rango: "0.25 – 0.5 mg por aplicación; terapéutica 0.5 – 1 mg por día", frecuencia: "1 – 2 aplicaciones diarias", duracion: "4 – 6 semanas", via: "Subcutánea, cerca del área lesionada" },
  "tb-500": { dosis: 2, unidad: "mg", rango: "2 – 2.5 mg (40 – 50 unidades)", frecuencia: "2 aplicaciones por semana", duracion: "4 – 6 semanas", via: "Subcutánea" },
  dsip: { dosis: 200, unidad: "mcg", rango: "100 – 300 mcg subcutánea; 50 – 150 mcg intranasal", frecuencia: "1 vez al día, antes de dormir", duracion: "2 – 6 semanas", via: "Subcutánea o intranasal" },
  "ghk-cu": { dosis: 2.5, unidad: "mg", rango: "1 – 5 mg por aplicación; estético 2.5 – 5 mg por punto", frecuencia: "2 – 3 veces por semana", duracion: "4 – 8 semanas", via: "Subcutánea o tópica tras microneedling" },
  "glow-70": { dosis: 5.6, unidad: "mg", rango: "20 unidades (0.20 mL) = 5.6 mg de péptidos activos", frecuencia: "1 – 2 veces por semana", duracion: "4 – 8 semanas", via: "Subcutánea o intradérmica" },
  "nad-plus": { dosis: 100, unidad: "mg", rango: "50 – 100 mg subcutánea; 250 – 500 mg por sesión intravenosa", frecuencia: "2 – 3 aplicaciones por semana", duracion: "Según protocolo clínico", via: "Subcutánea o intravenosa" },
  epithalon: { dosis: 5, unidad: "mg", rango: "5 – 10 mg por día (50 – 100 unidades)", frecuencia: "1 aplicación diaria", duracion: "10 – 20 días por ciclo, 1 – 2 ciclos al año", via: "Subcutánea" },
  selank: { dosis: 1, unidad: "mg", rango: "0.5 – 2 mg por día; 200 – 600 mcg por aplicación intranasal", frecuencia: "Según protocolo clínico", duracion: "Según protocolo clínico", via: "Subcutánea o intranasal" },
  semax: { dosis: 1, unidad: "mg", rango: "0.5 – 2 mg por día; 200 – 600 mcg por aplicación intranasal", frecuencia: "Según protocolo clínico", duracion: "Según protocolo clínico", via: "Subcutánea o intranasal" },
  "semax-25": { dosis: 2, unidad: "mg", rango: "1 – 3 mg por día (8 – 24 unidades); 300 – 900 mcg intranasal", frecuencia: "1 – 2 veces al día", duracion: "Según protocolo clínico", via: "Subcutánea o intranasal" },
};
