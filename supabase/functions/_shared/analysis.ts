export const dimensions = 1536;

const dictionary = new Set(`
  audifono audifonos auricular auriculares headphone headphones headset cascos bluetooth inalambrico inalambricos
  diadema sobreoreja estuche funda cable usb cargador adaptador electronico electronica electronics
  teclado raton mouse laptop portatil tableta tablet celular movil smartphone telefono reloj smartwatch camara
  llave llaves keys llavero llaveros control remoto carro auto motocicleta candado
  mochila mochilas morral bolso bolsos bolsa bolsas maleta maletin cartera carteras billetera monedero bags wallets
  ropa clothing chaqueta sueter sudadera camisa camiseta pantalon gorra sombrero bufanda lentes gafas anteojos
  lentes sol graduados zapato zapatos botas deportivo guante guantes
  accesorio accesorios accessories collar pulsera brazalete anillo cadena pendientes aretes dije botella termo
  paraguas libreta cuaderno agenda lapiz boligrafo paraguas peluche juguete
  documento documentos documents credencial identificacion tarjeta tarjetero
  negro negros negra negras black blanco blancos blanca blancas white gris grises gray grisaceo grafito
  azul azules blue marino celeste rojo rojos roja rojas red granate burdeos vino verde verdes green menta oliva
  amarillo amarillos amarilla amarillas yellow naranja anaranjado orange morado violeta lila purple rosa rosado
  cafe marron brown beige crema dorado plateado metalico transparente purpura turquesa multicolor
  cuero piel lona tela algodon poliester nylon plastico metal acero titanio aluminio goma silicona madera cristal
  mate brillante liso rugoso texturizado ovalado circular redondo rectangular cuadrado cilindrico plegable
  grande grandes pequeno mediano compactos compacto ancho angosto largo corto
  cremallera cierre cierres correa cordon hebilla velcro botones bolsillo bolsillos compartimiento
  etiqueta pegatina estampado dibujo logotipo rayas listas cuadros emblema logo
  rayado rajado roto desgastado abollado intacto nuevo usado acolchado acolchada forro forrado espuma felpa
  ajustable desmontable extensible resistente impermeable audio sonido cancelacion ruido deportivo
  waterbottle samsung sony jbl apple anker soundcore logitech dell hp lenovo huawei xiaomi bose sennheiser
  nike adidas puma vans casio fossil asus acer motorola nintendo canon nikon rayban herschel
  other
`.trim().split(/\s+/u));

const synonyms: Record<string, string> = {
  audifonos: "audifono", auricular: "audifono", auriculares: "audifono", headphone: "audifono",
  headphones: "audifono", headset: "audifono", cascos: "audifono",
  inalambrico: "bluetooth", inalambricos: "bluetooth",
  negros: "negro", negra: "negro", negras: "negro", black: "negro",
  blancos: "blanco", blanca: "blanco", blancas: "blanco", white: "blanco",
  grises: "gris", gray: "gris", azules: "azul", blue: "azul",
  rojos: "rojo", roja: "rojo", rojas: "rojo", red: "rojo",
  verdes: "verde", green: "verde", grandes: "grande", compactos: "compacto",
  llaves: "llave", llaveros: "llavero", mochilas: "mochila", bolsos: "bolso",
};

export function describeObject(parts: (string | null | undefined)[]) {
  const text = parts.join(" ").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}/gu, " ");
  const words = text.match(/\b[a-z]+\b/g) ?? [];
  // Send recognized object vocabulary instead of forwarding free text.
  return words.filter((word) => dictionary.has(word)).slice(0, 150).join(" ");
}

export function demoEmbedding(text: string) {
  const vector = new Array<number>(dimensions).fill(0);
  for (const word of new Set(text.split(/\s+/u).filter(Boolean).map((word) => synonyms[word] ?? word))) {
    let hash = 2166136261;
    for (const char of word) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    vector[(hash >>> 0) % dimensions] += 1;
  }
  const magnitude = Math.hypot(...vector);
  if (!magnitude) throw new Error("Empty embedding");
  return vector.map((value) => value / magnitude);
}

export function validateEmbedding(value: unknown): number[] {
  if (!Array.isArray(value) || value.length !== dimensions || value.some((entry) => typeof entry !== "number" || !Number.isFinite(entry))) {
    throw new Error("Invalid embedding");
  }
  const norm = Math.hypot(...value);
  if (!Number.isFinite(norm) || norm <= 0) throw new Error("Invalid embedding norm");
  return value;
}
