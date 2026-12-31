// catalogo.rs — descarga de datos de libros desde catálogos públicos (sin clave):
//   1. Catálogo de la BNE en este ordenador, si se ha cargado (catalogo_local.rs).
//   2. Biblioteca Nacional de España, servicio SRU (MARCXML).
//   3. Open Library, si la BNE no lo tiene o no responde.

use crate::{catalogo_local, isbn, sesion::Estado};
use serde::Serialize;
use std::time::Duration;
use tauri::State;

const BNE: &str = "https://catalogo.bne.es/view/sru/34BNE_INST";
const OPEN_LIBRARY: &str = "https://openlibrary.org";
pub const FUENTE_BNE: &str = "Biblioteca Nacional de España";
pub const FUENTE_OL: &str = "Open Library";

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct Ficha {
    pub isbn: String, pub titulo: String, pub subtitulo: String, pub autores: String, pub editorial: String,
    pub lugar: String, pub anio: String, pub paginas: String, pub idioma: String, pub coleccion: String,
    pub cdu: String, pub materias: String, pub fuente: String,
}

impl Ficha {
    /// Cuántos datos trae, para elegir el registro más completo.
    pub fn puntos(&self) -> usize {
        [&self.autores, &self.editorial, &self.anio, &self.paginas, &self.cdu, &self.materias].iter().filter(|c| !c.is_empty()).count()
    }
}

fn cliente() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .user_agent(concat!("Biblioteca/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(8)).timeout(Duration::from_secs(20))
        .build().map_err(|e| e.to_string())
}

fn pedir(cli: &reqwest::blocking::Client, url: &str, params: &[(&str, &str)]) -> Result<String, String> {
    let r = cli.get(url).query(params).send().map_err(|e| {
        if e.is_timeout() { "no ha respondido a tiempo".to_string() } else { "no se ha podido conectar".to_string() }
    })?;
    if !r.status().is_success() { return Err(format!("ha respondido con el error {}", r.status().as_u16())); }
    r.text().map_err(|_| "la respuesta ha llegado incompleta".to_string())
}

fn sru(cli: &reqwest::blocking::Client, consulta: &str, maximo: &str) -> Result<Vec<Ficha>, String> {
    let xml = pedir(cli, BNE, &[("version", "1.2"), ("operation", "searchRetrieve"), ("recordSchema", "marcxml"),
        ("maximumRecords", maximo), ("query", consulta)])?;
    leer_marcxml(&xml)
}

/// Busca un ISBN ya normalizado. Devuelve los candidatos, el mejor primero (vacío = no encontrado).
pub fn por_isbn(isbn13: &str) -> Result<Vec<Ficha>, String> {
    let cli = cliente()?;
    let bne = sru(&cli, &format!("alma.isbn={isbn13}"), "10").map(|v| elegir(v, isbn13));
    if let Ok(v) = &bne { if !v.is_empty() { return Ok(v.clone()); } }
    let ol = open_library_isbn(&cli, isbn13);
    match (bne, ol) {
        (_, Ok(v)) if !v.is_empty() => Ok(v),
        (Ok(_), Ok(_)) => Ok(vec![]),
        (Err(a), Err(b)) => Err(format!("No se han podido consultar los catálogos. La BNE {a}; Open Library {b}.")),
        (Err(a), Ok(_)) => Err(format!("Open Library no tiene este libro y la BNE {a}. Prueba de nuevo en un momento.")),
        (Ok(_), Err(b)) => Err(format!("La BNE no tiene este libro y Open Library {b}. Prueba de nuevo en un momento.")),
    }
}

/// Búsqueda por título o autor, para libros sin ISBN.
pub fn por_texto(texto: &str) -> Result<Vec<Ficha>, String> {
    let limpio: String = texto.chars().map(|c| if c.is_alphanumeric() { c } else { ' ' }).collect();
    let limpio = limpio.split_whitespace().collect::<Vec<_>>().join(" ");
    if limpio.chars().count() < 3 { return Err("Escribe al menos 3 letras.".into()); }
    let cli = cliente()?;
    let bne = sru(&cli, &format!("alma.all_for_ui all \"{limpio}\""), "50").map(|mut v| {
        v.sort_by_key(|f| f.idioma != "Español"); // primero las ediciones en español
        v
    });
    match bne {
        Ok(v) if !v.is_empty() => Ok(v),
        otro => {
            let ol = open_library_texto(&cli, &limpio);
            match (otro, ol) {
                (_, Ok(v)) if !v.is_empty() => Ok(v),
                (Err(a), Err(b)) => Err(format!("No se han podido consultar los catálogos. La BNE {a}; Open Library {b}.")),
                (Err(a), _) => Err(format!("La BNE {a} y Open Library no tiene resultados.")),
                _ => Ok(vec![]),
            }
        }
    }
}

/// Fija el ISBN leído, quita repetidos y pone primero el registro más completo.
fn elegir(mut v: Vec<Ficha>, isbn13: &str) -> Vec<Ficha> {
    for f in &mut v { f.isbn = isbn13.to_string(); }
    v.sort_by(|a, b| b.puntos().cmp(&a.puntos()).then(b.anio.cmp(&a.anio)));
    v.dedup();
    v
}

// ---------------------------------------------------------------- MARCXML (BNE)

/// Quita la puntuación ISBD que cierra los campos: «Título /», «Madrid :», «Cátedra,».
fn limpiar(s: &str) -> String {
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    s.trim_matches(|c: char| c.is_whitespace() || "/:;,=".contains(c)).to_string()
}

fn anio_de(s: &str) -> String {
    let c: Vec<char> = s.chars().collect();
    c.windows(4).find(|w| w.iter().all(|x| x.is_ascii_digit()) && (w[0] == '1' || w[0] == '2'))
        .map(|w| w.iter().collect()).unwrap_or_default()
}

fn idioma_de(codigo: &str) -> String {
    match codigo {
        "spa" => "Español", "cat" => "Catalán", "glg" => "Gallego", "baq" | "eus" => "Euskera", "eng" => "Inglés",
        "fre" | "fra" => "Francés", "ger" | "deu" => "Alemán", "ita" => "Italiano", "por" => "Portugués",
        "ara" => "Árabe", "rum" | "ron" => "Rumano", "rus" => "Ruso", "pol" => "Polaco", "ukr" => "Ucraniano",
        "bul" => "Búlgaro", "chi" | "zho" => "Chino", "lat" => "Latín", "mul" => "Varios idiomas",
        "" | "und" | "zxx" => "", otro => otro,
    }.to_string()
}

pub fn leer_marcxml(xml: &str) -> Result<Vec<Ficha>, String> {
    let doc = roxmltree::Document::parse(xml).map_err(|_| "ha enviado una respuesta que no se entiende".to_string())?;
    if let Some(d) = doc.descendants().find(|n| n.tag_name().name() == "diagnostic") {
        let m = d.descendants().find(|n| n.tag_name().name() == "message").and_then(|n| n.text()).unwrap_or("sin detalle");
        return Err(format!("ha rechazado la búsqueda ({m})"));
    }
    Ok(doc.descendants()
        .filter(|n| n.tag_name().name() == "record" && n.tag_name().namespace() == Some("http://www.loc.gov/MARC21/slim"))
        .filter_map(|reg| {
            let campos: Vec<Campo> = reg.children().filter_map(|n| Some(Campo {
                tag: n.attribute("tag")?, ind2: n.attribute("ind2").and_then(|i| i.chars().next()).unwrap_or(' '), texto: n.text().unwrap_or(""),
                sub: n.children().filter_map(|s| Some((s.attribute("code")?.chars().next()?, s.text()?))).collect(),
            })).collect();
            ficha_marc(&campos)
        }).collect())
}

/// Campo MARC, venga de MARCXML o de ISO 2709.
pub struct Campo<'a> { pub tag: &'a str, pub ind2: char, pub texto: &'a str, pub sub: Vec<(char, &'a str)> }

impl<'a> Campo<'a> {
    pub fn de(&self, cod: char) -> Vec<&'a str> { self.sub.iter().filter(|s| s.0 == cod).map(|s| s.1).collect() }
}

pub fn ficha_marc(todos: &[Campo]) -> Option<Ficha> {
    let campos = |tag: &'static str| todos.iter().filter(move |c| c.tag == tag);
    let primero = |tag: &'static str, cod: char| campos(tag).flat_map(|c| c.de(cod)).map(limpiar).find(|s| !s.is_empty()).unwrap_or_default();

    let tit = campos("245").next()?;
    let mut titulo = limpiar(tit.de('a').first()?);
    for parte in tit.de('n').into_iter().chain(tit.de('p')) { titulo = format!("{}. {}", titulo.trim_end_matches('.'), limpiar(parte)); }

    // Autores: el principal y los secundarios que sean autores (sin función o con «autor»).
    let mut autores: Vec<String> = vec![];
    for (i, c) in campos("100").chain(campos("110")).chain(campos("700")).enumerate() {
        let func = c.de('e').join(" ").to_lowercase();
        let es_autor = i == 0 && c.tag != "700" || func.contains("autor") || c.de('4').contains(&"aut");
        if let (true, Some(a)) = (es_autor, c.de('a').first()) {
            let a = limpiar(a);
            if !autores.contains(&a) { autores.push(a); }
        }
    }
    // RDA usa 264 (indicador 2 = 1, publicación); los registros antiguos, 260.
    let publicacion = campos("264").find(|c| c.ind2 == '1').or_else(|| campos("260").next());
    let publ = |cod: char| publicacion.and_then(|c| c.de(cod).first().map(|s| limpiar(s))).unwrap_or_default()
        .trim_matches(|c| c == '[' || c == ']').to_string();
    let c008 = campos("008").next().map(|c| c.texto).unwrap_or("");
    let mut materias: Vec<String> = vec![];
    for tag in ["600", "610", "650", "651", "655"] {
        for m in campos(tag).filter_map(|c| c.de('a').first().map(|s| limpiar(s).trim_end_matches('.').to_string())) {
            if !m.is_empty() && !materias.contains(&m) { materias.push(m); }
        }
    }
    let mut anio = anio_de(&publ('c'));
    if anio.is_empty() { anio = anio_de(c008.get(7..11).unwrap_or("")); }
    let volumen = primero("490", 'v');
    let coleccion = primero("490", 'a');
    Some(Ficha {
        isbn: campos("020").flat_map(|c| c.de('a')).find_map(isbn::de_marc).unwrap_or_default(),
        titulo, subtitulo: tit.de('b').first().map(|s| limpiar(s)).unwrap_or_default(),
        autores: autores.join("; "), editorial: publ('b'), lugar: publ('a'), anio,
        paginas: primero("300", 'a'),
        idioma: idioma_de(c008.get(35..38).unwrap_or("").trim_matches(|c| c == '|' || c == ' ')),
        coleccion: if volumen.is_empty() || coleccion.is_empty() { coleccion } else { format!("{coleccion}, {volumen}") },
        cdu: primero("080", 'a'), materias: materias.join("; "), fuente: FUENTE_BNE.into(),
    })
}

// ---------------------------------------------------------------- Open Library

fn nombres(v: &serde_json::Value) -> Vec<String> {
    v.as_array().map(|a| a.iter().filter_map(|x| x["name"].as_str().or(x.as_str())).map(String::from).collect()).unwrap_or_default()
}

fn open_library_isbn(cli: &reqwest::blocking::Client, isbn13: &str) -> Result<Vec<Ficha>, String> {
    let clave = format!("ISBN:{isbn13}");
    let t = pedir(cli, &format!("{OPEN_LIBRARY}/api/books"), &[("bibkeys", &clave), ("format", "json"), ("jscmd", "data")])?;
    let j: serde_json::Value = serde_json::from_str(&t).map_err(|_| "ha enviado una respuesta que no se entiende".to_string())?;
    Ok(leer_open_library(&j[&clave], isbn13).into_iter().collect())
}

pub fn leer_open_library(d: &serde_json::Value, isbn13: &str) -> Option<Ficha> {
    let titulo = d["title"].as_str()?.to_string();
    let paginas = d["number_of_pages"].as_u64().map(|n| format!("{n} p.")).unwrap_or_default();
    Some(Ficha {
        isbn: isbn13.into(), titulo, subtitulo: d["subtitle"].as_str().unwrap_or("").into(),
        autores: nombres(&d["authors"]).join("; "), editorial: nombres(&d["publishers"]).join("; "),
        lugar: nombres(&d["publish_places"]).join("; "), anio: anio_de(d["publish_date"].as_str().unwrap_or("")),
        paginas, materias: nombres(&d["subjects"]).into_iter().take(5).collect::<Vec<_>>().join("; "),
        fuente: FUENTE_OL.into(), ..Default::default()
    })
}

fn open_library_texto(cli: &reqwest::blocking::Client, q: &str) -> Result<Vec<Ficha>, String> {
    let t = pedir(cli, &format!("{OPEN_LIBRARY}/search.json"), &[("q", q), ("limit", "25"), ("fields", "title,subtitle,author_name,first_publish_year")])?;
    let j: serde_json::Value = serde_json::from_str(&t).map_err(|_| "ha enviado una respuesta que no se entiende".to_string())?;
    // Son obras, no ediciones: no se asigna ISBN ni editorial porque serían de una edición cualquiera.
    Ok(j["docs"].as_array().map(|a| a.iter().filter_map(|d| Some(Ficha {
        titulo: d["title"].as_str()?.into(), subtitulo: d["subtitle"].as_str().unwrap_or("").into(),
        autores: nombres(&d["author_name"]).join("; "),
        anio: d["first_publish_year"].as_i64().map(|n| n.to_string()).unwrap_or_default(),
        fuente: FUENTE_OL.into(), ..Default::default()
    })).collect()).unwrap_or_default())
}

#[tauri::command]
pub async fn buscar_isbn_catalogo(estado: State<'_, Estado>, codigo: String) -> Result<Vec<Ficha>, String> {
    estado.autorizar("libros.editar").map(|_| ())?;
    let i = isbn::normalizar(&codigo)?;
    tauri::async_runtime::spawn_blocking(move || match catalogo_local::por_isbn(&catalogo_local::ruta(), &i) {
        Some(f) => Ok(vec![f]),
        None => por_isbn(&i),
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn buscar_texto_catalogo(estado: State<'_, Estado>, texto: String) -> Result<Vec<Ficha>, String> {
    estado.autorizar("libros.editar").map(|_| ())?;
    tauri::async_runtime::spawn_blocking(move || por_texto(&texto)).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    const REG: &str = r#"<r><record xmlns="http://www.loc.gov/MARC21/slim">
      <controlfield tag="008">241107s2024    sp     | |||| 000 f spa^^</controlfield>
      <datafield ind1=" " ind2=" " tag="020"><subfield code="a">978-84-376-0494-7 (rúst.)</subfield></datafield>
      <datafield ind1="1" ind2=" " tag="100"><subfield code="a">García Márquez, Gabriel,</subfield></datafield>
      <datafield ind1="1" ind2="0" tag="245"><subfield code="a">Cien años de soledad :</subfield><subfield code="b">novela /</subfield></datafield>
      <datafield ind1=" " ind2="4" tag="264"><subfield code="c">©1999</subfield></datafield>
      <datafield ind1=" " ind2="1" tag="264"><subfield code="a">[Barcelona] :</subfield><subfield code="b">Cátedra,</subfield><subfield code="c">[2024]</subfield></datafield>
      <datafield ind1=" " ind2=" " tag="300"><subfield code="a">473 páginas ;</subfield></datafield>
      <datafield ind1="1" ind2=" " tag="700"><subfield code="a">Joset, Jacques</subfield><subfield code="e">editor</subfield></datafield>
      <datafield ind1="1" ind2=" " tag="700"><subfield code="a">Segundo, Ana</subfield><subfield code="e">autor</subfield></datafield>
    </record></r>"#;

    #[test]
    fn marc() {
        let f = &leer_marcxml(REG).unwrap()[0];
        assert_eq!(f.isbn, "9788437604947");
        assert_eq!((f.titulo.as_str(), f.subtitulo.as_str()), ("Cien años de soledad", "novela"));
        assert_eq!(f.autores, "García Márquez, Gabriel; Segundo, Ana");
        assert_eq!((f.lugar.as_str(), f.editorial.as_str(), f.anio.as_str()), ("Barcelona", "Cátedra", "2024"));
        assert_eq!((f.paginas.as_str(), f.idioma.as_str()), ("473 páginas", "Español"));
    }

    #[test]
    fn respuestas_raras() {
        assert!(leer_marcxml("<html><br></html>").is_err());
        assert!(leer_marcxml("<searchRetrieveResponse/>").unwrap().is_empty());
        assert!(leer_open_library(&serde_json::Value::Null, "x").is_none());
    }

    /// Consulta los catálogos reales: cargo test -- --ignored --nocapture
    #[test]
    #[ignore]
    fn red() {
        std::thread::scope(|s| {
            for i in ["9788437604947", "9788466663373", "9788408163435", "9780140328721", "9788498387087", "9780000000002"] {
                s.spawn(move || println!("{i}: {:#?}", por_isbn(i).map(|v| (v.len(), v.into_iter().next()))));
            }
            s.spawn(|| println!("texto: {:#?}", por_texto("Pérez-Reverte tabla de Flandes").map(|v| (v.len(), v.into_iter().take(2).collect::<Vec<_>>()))));
        });
    }
}
