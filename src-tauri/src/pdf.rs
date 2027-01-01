// pdf.rs — PDF con el encabezado oficial (escudo + membrete) y una tabla.
// Port a Rust de encabezado_oficial.py. Usa Helvetica, que todo visor de PDF incluye.

use flate2::{write::ZlibEncoder, Compression};
use std::io::Write;

const MM: f32 = 72.0 / 25.4;
const W: f32 = 210.0 * MM;
const H: f32 = 297.0 * MM;
const MARGEN: f32 = 18.0 * MM;
const ESCUDO: &[u8] = include_bytes!("../assets/escudo.png");
/// Punto de una impresora de etiquetas de 203 ppp (8 puntos por milímetro).
const PUNTO: f32 = MM / 8.0;
const LETRA: f32 = 8.0;
const INTERLINEA: f32 = 10.0;
const RELLENO: f32 = 3.0;

// Anchos de Helvetica y Helvetica-Bold (AFM de Adobe), caracteres 32 a 126, en milésimas.
const ANCHOS: [u16; 95] = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const ANCHOS_N: [u16; 95] = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];

/// Texto a WinAnsi. Lo que no existe en esa codificación se translitera (Łukasz → Lukasz).
fn winansi(s: &str) -> Vec<u8> {
    let mut v = vec![];
    for c in s.chars() {
        match c {
            ' '..='~' | '\u{a0}'..='\u{ff}' => v.push(c as u32 as u8),
            '€' => v.push(0x80), '…' => v.push(0x85), '‘' => v.push(0x91), '’' => v.push(0x92), '“' => v.push(0x93),
            '”' => v.push(0x94), '•' => v.push(0x95), '–' => v.push(0x96), '—' => v.push(0x97),
            _ => v.extend(deunicode::deunicode_char(c).unwrap_or("?").bytes().filter(|b| (32..127).contains(b))),
        }
    }
    v
}

fn ancho(s: &str, negrita: bool, tam: f32) -> f32 {
    let t = if negrita { &ANCHOS_N } else { &ANCHOS };
    s.chars().map(|c| {
        // Las letras acentuadas miden lo mismo que su letra base.
        let b = if c.is_ascii() { c } else { deunicode::deunicode_char(c).and_then(|x| x.chars().next()).unwrap_or('n') };
        t.get((b as usize).wrapping_sub(32)).copied().unwrap_or(556) as f32
    }).sum::<f32>() * tam / 1000.0
}

/// Parte el texto en líneas que caben en `max`; trocea las palabras más anchas que la celda.
fn partir(s: &str, max: f32, negrita: bool) -> Vec<String> { partir_en(s, max, negrita, LETRA, 6) }

fn partir_en(s: &str, max: f32, negrita: bool, tam: f32, max_lineas: usize) -> Vec<String> {
    let mut lineas = vec![String::new()];
    for palabra in s.split_whitespace() {
        let act = lineas.last_mut().unwrap();
        let con = if act.is_empty() { palabra.to_string() } else { format!("{act} {palabra}") };
        if ancho(&con, negrita, tam) <= max { *act = con; continue; }
        if !act.is_empty() { lineas.push(String::new()); }
        for ch in palabra.chars() {
            let act = lineas.last_mut().unwrap();
            if !act.is_empty() && ancho(&format!("{act}{ch}"), negrita, tam) > max { lineas.push(ch.to_string()); } else { act.push(ch); }
        }
    }
    if lineas.len() > max_lineas {
        lineas.truncate(max_lineas);
        let u = lineas.last_mut().unwrap();
        while ancho(&format!("{u}…"), negrita, tam) > max && u.pop().is_some() {}
        u.push('…');
    }
    lineas
}

struct Lienzo { ops: Vec<u8> }

impl Lienzo {
    fn texto(&mut self, x: f32, y: f32, tam: f32, negrita: bool, gris: f32, s: &str) {
        let _ = write!(self.ops, "BT {gris} g /{} {tam} Tf {x:.2} {y:.2} Td (", if negrita { "F2" } else { "F1" });
        for b in winansi(s) {
            if matches!(b, b'(' | b')' | b'\\') { self.ops.push(b'\\'); }
            self.ops.push(b);
        }
        self.ops.extend(b") Tj ET\n");
    }
    fn derecha(&mut self, xr: f32, y: f32, tam: f32, negrita: bool, gris: f32, s: &str) {
        self.texto(xr - ancho(s, negrita, tam), y, tam, negrita, gris, s);
    }
    fn caja(&mut self, x: f32, y: f32, w: f32, h: f32, gris: f32) {
        let _ = writeln!(self.ops, "{gris} g {x:.2} {y:.2} {w:.2} {h:.2} re f");
    }
    fn rect(&mut self, x: f32, y: f32, w: f32, h: f32, color: &str) {
        let _ = writeln!(self.ops, "{color} rg {x:.3} {y:.3} {w:.3} {h:.3} re f");
    }
    fn centrado(&mut self, x: f32, y: f32, tam: f32, negrita: bool, gris: f32, s: &str) {
        self.texto(x - ancho(s, negrita, tam) / 2.0, y, tam, negrita, gris, s);
    }
    /// Code 128 para impresora térmica: cada barra ocupa un número entero de puntos, para que salga nítida.
    fn barras_rollo(&mut self, x: f32, y: f32, max: f32, alto: f32, codigo: &str) -> Result<(), String> {
        let total = code128(codigo)?.iter().map(|b| *b as u32).sum::<u32>() as f32;
        let puntos = (max / (total + 20.0) / PUNTO).floor().min(3.0);
        if puntos < 2.0 { return Err(format!("El código «{codigo}» no cabe en una etiqueta tan estrecha. Usa una más ancha.")); }
        let modulo = puntos * PUNTO;
        let izq = ((x - total * modulo / 2.0) / PUNTO).round() * PUNTO;
        self.barras(izq + total * modulo / 2.0, y, (total + 20.0) * modulo, alto, codigo)
    }
    /// Code 128 centrado en `x`, sin pasar de `max` de ancho (incluidos los márgenes blancos).
    fn barras(&mut self, x: f32, y: f32, max: f32, alto: f32, codigo: &str) -> Result<(), String> {
        let m = code128(codigo)?;
        let total: u32 = m.iter().map(|b| *b as u32).sum();
        let modulo = (max / (total as f32 + 20.0)).min(0.38 * MM);
        let mut px = x - total as f32 * modulo / 2.0;
        let _ = write!(self.ops, "0 g ");
        for (i, b) in m.iter().enumerate() {
            let w = *b as f32 * modulo;
            if i % 2 == 0 { let _ = write!(self.ops, "{px:.3} {y:.2} {w:.3} {alto:.2} re "); }
            px += w;
        }
        self.ops.extend(b"f\n");
        Ok(())
    }
    fn qr(&mut self, x: f32, y: f32, lado: f32, texto: &str) -> Result<(), String> {
        let q = qrcode::QrCode::with_error_correction_level(texto, qrcode::EcLevel::M).map_err(|e| e.to_string())?;
        let n = q.width();
        let m = lado / n as f32;
        let _ = write!(self.ops, "0 g ");
        for (i, c) in q.to_colors().iter().enumerate() {
            if *c == qrcode::Color::Dark { let _ = write!(self.ops, "{:.3} {:.3} {m:.3} {m:.3} re ", x + (i % n) as f32 * m, y + lado - (i / n + 1) as f32 * m); }
        }
        self.ops.extend(b"f\n");
        Ok(())
    }
    fn linea(&mut self, y: f32, gris: f32) {
        let _ = writeln!(self.ops, "{gris} G 0.4 w {MARGEN:.2} {y:.2} m {:.2} {y:.2} l S", W - MARGEN);
    }
}

fn encabezado(l: &mut Lienzo, titulo: &str, subtitulo: &str) -> f32 {
    let _ = writeln!(l.ops, "q {:.2} 0 0 {:.2} {MARGEN:.2} {:.2} cm /Im1 Do Q", 19.5 * MM, 22.0 * MM, H - 38.0 * MM);
    let xr = W - MARGEN;
    let mut y = H - 19.0 * MM;
    for (i, t) in ["MINISTERIO DEL INTERIOR", "SECRETARÍA GENERAL DE", "INSTITUCIONES PENITENCIARIAS",
        "CENTRO DE INSERCIÓN SOCIAL", "GUILLERMO MIRANDA", "MURCIA"].iter().enumerate() {
        if i == 3 { y -= 2.0 * MM; }
        l.derecha(xr, y, 9.0, i >= 3, if i >= 3 { 0.1 } else { 0.29 }, t);
        y -= 4.4 * MM;
    }
    let yt = H - 55.0 * MM;
    l.texto(MARGEN, yt, 16.0, true, 0.1, titulo);
    l.texto(MARGEN, yt - 6.0 * MM, 10.0, false, 0.42, subtitulo);
    yt - 11.0 * MM
}

fn comprimir(d: &[u8]) -> Vec<u8> {
    let mut e = ZlibEncoder::new(vec![], Compression::default());
    e.write_all(d).expect("en memoria");
    e.finish().expect("en memoria")
}

pub fn tabla(titulo: &str, subtitulo: &str, columnas: &[(&str, f32)], filas: &[Vec<String>]) -> Result<Vec<u8>, String> {
    let util = W - 2.0 * MARGEN;
    let suma: f32 = columnas.iter().map(|c| c.1).sum();
    let anchos: Vec<f32> = columnas.iter().map(|c| c.1 / suma * util).collect();
    let fondo = 22.0 * MM;

    let mut paginas: Vec<Lienzo> = vec![];
    let mut l = Lienzo { ops: vec![] };
    let mut y = encabezado(&mut l, titulo, subtitulo);

    let fila = |l: &mut Lienzo, y: f32, celdas: &[Vec<String>], alto: f32, negrita: bool, gris: Option<f32>| {
        if let Some(g) = gris { l.caja(MARGEN, y - alto, util, alto, g); }
        let mut x = MARGEN;
        for (c, w) in celdas.iter().zip(&anchos) {
            for (i, t) in c.iter().enumerate() { l.texto(x + RELLENO, y - RELLENO - LETRA + 1.0 - i as f32 * INTERLINEA, LETRA, negrita, 0.1, t); }
            x += w;
        }
    };
    let alto_de = |celdas: &[Vec<String>]| celdas.iter().map(Vec::len).max().unwrap_or(1) as f32 * INTERLINEA + 2.0 * RELLENO - 1.0;
    let cab: Vec<Vec<String>> = columnas.iter().zip(&anchos).map(|(c, w)| partir(c.0, w - 2.0 * RELLENO, true)).collect();
    let alto_cab = alto_de(&cab);

    fila(&mut l, y, &cab, alto_cab, true, Some(0.90));
    y -= alto_cab;
    for (n, f) in filas.iter().enumerate() {
        let celdas: Vec<Vec<String>> = f.iter().zip(&anchos).map(|(t, w)| partir(t, w - 2.0 * RELLENO, false)).collect();
        let alto = alto_de(&celdas);
        if y - alto < fondo {
            paginas.push(std::mem::replace(&mut l, Lienzo { ops: vec![] }));
            y = H - 18.0 * MM;
            fila(&mut l, y, &cab, alto_cab, true, Some(0.90));
            y -= alto_cab;
        }
        fila(&mut l, y, &celdas, alto, false, (n % 2 == 1).then_some(0.965));
        y -= alto;
    }
    if filas.is_empty() { l.texto(MARGEN + RELLENO, y - 16.0, 9.0, false, 0.42, "No hay registros."); }
    paginas.push(l);

    let total = paginas.len();
    for (i, p) in paginas.iter_mut().enumerate() {
        p.linea(16.0 * MM, 0.88);
        p.texto(MARGEN, 12.0 * MM, 7.0, false, 0.42, "CIS «Guillermo Miranda» — Murcia");
        p.derecha(W - MARGEN, 12.0 * MM, 7.0, false, 0.42, &format!("Pág. {} de {total}", i + 1));
    }
    montar(paginas, (W, H))
}

/// Objetos: 1 catálogo, 2 páginas, 3-4 fuentes, 5 escudo, y dos por página.
fn montar(paginas: Vec<Lienzo>, (ancho, alto): (f32, f32)) -> Result<Vec<u8>, String> {
    let mut lector = png::Decoder::new(ESCUDO).read_info().map_err(|e| e.to_string())?;
    let mut buf = vec![0; lector.output_buffer_size()];
    let info = lector.next_frame(&mut buf).map_err(|e| e.to_string())?;
    if info.color_type != png::ColorType::Grayscale { return Err("El escudo debe ser un PNG en escala de grises.".into()); }

    let mut objetos: Vec<Vec<u8>> = vec![
        b"<< /Type /Catalog /Pages 2 0 R /Lang (es-ES) >>".to_vec(),
        format!("<< /Type /Pages /Count {} /Kids [{}] >>", paginas.len(), (0..paginas.len()).map(|i| format!("{} 0 R", 6 + i * 2)).collect::<Vec<_>>().join(" ")).into_bytes(),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>".to_vec(),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>".to_vec(),
        flujo(&format!("/Type /XObject /Subtype /Image /Width {} /Height {} /ColorSpace /DeviceGray /BitsPerComponent 8", info.width, info.height), &buf[..info.buffer_size()]),
    ];
    for (i, p) in paginas.into_iter().enumerate() {
        objetos.push(format!("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {ancho:.2} {alto:.2}] /Contents {} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Im1 5 0 R >> >> >>", 7 + i * 2).into_bytes());
        objetos.push(flujo("", &p.ops));
    }
    let mut out = b"%PDF-1.4\n%\xE2\xE3\xCF\xD3\n".to_vec();
    let mut pos = vec![];
    for (i, o) in objetos.iter().enumerate() {
        pos.push(out.len());
        let _ = write!(out, "{} 0 obj\n", i + 1);
        out.extend(o);
        out.extend(b"\nendobj\n");
    }
    let xref = out.len();
    let _ = write!(out, "xref\n0 {}\n0000000000 65535 f \n", objetos.len() + 1);
    for p in pos { let _ = write!(out, "{p:010} 00000 n \n"); }
    let _ = write!(out, "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n", objetos.len() + 1);
    Ok(out)
}

fn flujo(dic: &str, datos: &[u8]) -> Vec<u8> {
    let z = comprimir(datos);
    let mut o = format!("<< {dic} /Filter /FlateDecode /Length {} >>\nstream\n", z.len()).into_bytes();
    o.extend(z);
    o.extend(b"\nendstream");
    o
}

// ---------------------------------------------------------------- Códigos, carnés y etiquetas

/// Anchos de barra y espacio de los 106 símbolos de Code 128.
const C128: [&str; 106] = ["212222","222122","222221","121223","121322","131222","122213","122312","132212","221213","221312","231212","112232","122132","122231","113222","123122","123221","223211","221132","221231","213212","223112","312131","311222","321122","321221","312212","322112","322211","212123","212321","232121","111323","131123","131321","112313","132113","132311","211313","231113","231311","112133","112331","132131","113123","113321","133121","313121","211331","231131","213113","213311","213131","311123","311321","331121","312113","312311","332111","314111","221411","431111","111224","111422","121124","121421","141122","141221","112214","112412","122114","122411","142112","142211","241211","221114","413111","241112","134111","111242","121142","121241","114212","124112","124211","411212","421112","421211","212141","214121","412121","111143","111341","131141","114113","114311","411113","411311","113141","114131","311141","411131","211412","211214","211232"];

/// Code 128, juego B: letras, cifras y signos ASCII. Devuelve anchos alternos de barra y espacio.
fn code128(s: &str) -> Result<Vec<u8>, String> {
    if s.is_empty() || s.len() > 20 || !s.bytes().all(|b| (32..127).contains(&b)) {
        return Err(format!("El número «{s}» no se puede imprimir como código de barras: usa hasta 20 letras sin acentos o cifras."));
    }
    let mut v: Vec<usize> = vec![104];
    v.extend(s.bytes().map(|b| b as usize - 32));
    v.push((104 + v[1..].iter().enumerate().map(|(i, c)| (i + 1) * c).sum::<usize>()) % 103);
    let mut m: Vec<u8> = v.iter().flat_map(|c| C128[*c].bytes().map(|b| b - b'0')).collect();
    m.extend([2, 3, 3, 1, 1, 1, 2]); // fin
    Ok(m)
}

pub struct Carne { pub numero: String, pub nombre: String }
pub struct Etiqueta { pub codigo: String, pub titulo: String }

/// Carnés de 85,6 × 54 mm (tamaño tarjeta), diez por hoja, con línea de corte.
pub fn carnes(lista: &[Carne]) -> Result<Vec<u8>, String> {
    let (w, h) = (85.6 * MM, 54.0 * MM);
    let (mx, my) = ((W - 2.0 * w) / 2.0, (H - 5.0 * h) / 2.0);
    let mut paginas = vec![];
    for hoja in lista.chunks(10) {
        let mut l = Lienzo { ops: vec![] };
        for (i, c) in hoja.iter().enumerate() {
            let (x, y) = (mx + (i % 2) as f32 * w, H - my - (i / 2 + 1) as f32 * h);
            l.rect(x, y + h - 12.0 * MM, w, 12.0 * MM, "0.106 0.227 0.42");
            l.texto(x + 5.0 * MM, y + h - 8.0 * MM, 13.0, true, 1.0, "BIBLIOTECA");
            l.derecha(x + w - 5.0 * MM, y + h - 7.8 * MM, 8.5, false, 1.0, "Carné de lector");
            for (j, t) in partir_en(&c.nombre, w - 10.0 * MM, true, 12.0, 2).iter().enumerate() {
                l.texto(x + 5.0 * MM, y + h - 18.5 * MM - j as f32 * 5.0 * MM, 12.0, true, 0.1, t);
            }
            l.barras(x + 29.0 * MM, y + 9.0 * MM, 54.0 * MM, 13.0 * MM, &c.numero)?;
            l.centrado(x + 29.0 * MM, y + 4.5 * MM, 10.0, true, 0.1, &c.numero);
            l.qr(x + w - 24.0 * MM, y + 5.0 * MM, 19.0 * MM, &c.numero)?;
            let _ = writeln!(l.ops, "0.7 G 0.4 w {x:.2} {y:.2} {w:.2} {h:.2} re S");
        }
        paginas.push(l);
    }
    montar(paginas, (W, H))
}

/// Hoja A4 de 24 etiquetas adhesivas de 70 × 37 mm. `desde` (1 a 24) aprovecha hojas empezadas.
pub fn etiquetas(lista: &[Etiqueta], desde: usize) -> Result<Vec<u8>, String> {
    if !(1..=24).contains(&desde) { return Err("La primera etiqueta debe estar entre 1 y 24.".into()); }
    let (w, h) = (70.0 * MM, 37.0 * MM);
    let mut paginas = vec![];
    for (n, e) in lista.iter().enumerate() {
        let i = (n + desde - 1) % 24;
        if n == 0 || i == 0 { paginas.push(Lienzo { ops: vec![] }); }
        let l = paginas.last_mut().unwrap();
        let (x, y) = ((i % 3) as f32 * w, H - 0.5 * MM - (i / 3 + 1) as f32 * h);
        let cx = x + w / 2.0;
        for (j, t) in partir_en(&e.titulo, w - 12.0 * MM, true, 10.0, 3).iter().enumerate() { l.centrado(cx, y + h - 7.0 * MM - j as f32 * 4.2 * MM, 10.0, true, 0.1, t); }
        l.barras(cx, y + 8.5 * MM, w - 8.0 * MM, 11.5 * MM, &e.codigo)?;
        l.centrado(cx, y + 4.5 * MM, 9.0, true, 0.1, &e.codigo);
    }
    montar(paginas, (W, H))
}

/// Medida de la etiqueta de un rollo, en milímetros.
#[derive(serde::Deserialize, Clone, Copy, Debug)]
pub struct Rollo { pub ancho: f32, pub alto: f32 }

impl Rollo {
    fn puntos(self, min: (f32, f32)) -> Result<(f32, f32), String> {
        if !(min.0..=110.0).contains(&self.ancho) || !(min.1..=200.0).contains(&self.alto) {
            return Err(format!("La etiqueta debe medir entre {} y 110 mm de ancho y entre {} y 200 mm de alto.", min.0, min.1));
        }
        Ok((self.ancho * MM, self.alto * MM))
    }
}

/// Una etiqueta de libro por página, para impresora de rollo. Solo negro: las térmicas no imprimen grises.
pub fn etiquetas_rollo(lista: &[Etiqueta], rollo: Rollo) -> Result<Vec<u8>, String> {
    let (w, h) = rollo.puntos((40.0, 20.0))?;
    let barra = (h * 0.38).min(14.0 * MM);
    let hueco = h - 6.0 * MM - barra - 2.5 * MM; // para el título
    let lineas = (hueco / (3.8 * MM)).floor().clamp(1.0, 3.0) as usize;
    let paginas = lista.iter().map(|e| {
        let mut l = Lienzo { ops: vec![] };
        let titulo = partir_en(&e.titulo, w - 5.0 * MM, true, 9.0, lineas);
        let alto = (titulo.len() - 1) as f32 * 3.8 * MM + 2.3 * MM;
        let y = 6.0 * MM + barra + 0.5 * MM + (hueco + alto) / 2.0 - 2.3 * MM;
        for (j, t) in titulo.iter().enumerate() { l.centrado(w / 2.0, y - j as f32 * 3.8 * MM, 9.0, true, 0.0, t); }
        l.barras_rollo(w / 2.0, 6.0 * MM, w - 3.0 * MM, barra, &e.codigo)?;
        l.centrado(w / 2.0, 2.3 * MM, 9.0, true, 0.0, &e.codigo);
        Ok(l)
    }).collect::<Result<Vec<_>, String>>()?;
    montar(paginas, (w, h))
}

/// Un carné por página, para impresora de rollo. Si el rollo es estrecho y la etiqueta alta (62 × 90), va girado 90°.
pub fn carnes_rollo(lista: &[Carne], rollo: Rollo) -> Result<Vec<u8>, String> {
    let girar = rollo.ancho < 70.0 && rollo.alto > rollo.ancho;
    let (pw, ph) = rollo.puntos(if girar { (40.0, 70.0) } else { (70.0, 40.0) })?;
    let (w, h) = if girar { (ph, pw) } else { (pw, ph) };
    let mx = 4.0 * MM;
    let paginas = lista.iter().map(|c| {
        let mut l = Lienzo { ops: vec![] };
        if girar { let _ = writeln!(l.ops, "0 1 -1 0 {pw:.2} 0 cm"); }
        l.texto(mx, h - 7.0 * MM, 12.0, true, 0.0, "BIBLIOTECA");
        l.derecha(w - mx, h - 7.0 * MM, 8.5, false, 0.0, "Carné de lector");
        l.caja(mx, h - 9.5 * MM, w - 2.0 * mx, 3.0 * PUNTO, 0.0);
        for (j, t) in partir_en(&c.nombre, w - 2.0 * mx, true, 12.0, 2).iter().enumerate() { l.texto(mx, h - (15.0 + j as f32 * 5.0) * MM, 12.0, true, 0.0, t); }
        let qr = (h - 27.0 * MM).clamp(13.0 * MM, 19.0 * MM);
        l.qr(w - mx - qr, 4.0 * MM, qr, &c.numero)?;
        let max = w - mx - qr - 2.0 * MM;
        let alto = (qr - 4.5 * MM).min(13.0 * MM);
        // Un número muy largo no cabe con barras de puntos enteros: se ajusta al hueco, y queda además el QR.
        if l.barras_rollo(max / 2.0, 8.5 * MM, max, alto, &c.numero).is_err() { l.barras(max / 2.0, 8.5 * MM, max, alto, &c.numero)?; }
        l.centrado(max / 2.0, 4.3 * MM, 10.0, true, 0.0, &c.numero);
        Ok(l)
    }).collect::<Result<Vec<_>, String>>()?;
    montar(paginas, (pw, ph))
}
