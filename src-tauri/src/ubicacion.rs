// ubicacion.rs — sala, estante y balda de cada ejemplar.

use crate::{auditoria, db, isbn, sesion::Estado};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(default)]
pub struct Ubicacion { pub sala: String, pub estante: String, pub balda: String }

#[derive(Serialize, Debug)]
pub struct Sitio { #[serde(flatten)] pub lugar: Ubicacion, pub texto: String, pub ejemplares: i64 }

#[derive(Serialize, Debug)]
pub struct Colocado { pub codigo: String, pub titulo: String, pub antes: String, pub ahora: String }

/// Orden de estantería: los números se ordenan como números (2 antes que 10).
pub const ORDEN: &str = "norm(e.sala), CAST(e.estante AS INTEGER), norm(e.estante), CAST(e.balda AS INTEGER), norm(e.balda)";

impl Ubicacion {
    pub fn nueva(sala: String, estante: String, balda: String) -> Self { Self { sala, estante, balda } }
    pub fn limpia(&self) -> Self {
        let t = |s: &str| s.split_whitespace().collect::<Vec<_>>().join(" ");
        Self { sala: t(&self.sala), estante: t(&self.estante), balda: t(&self.balda) }
    }
    /// «Sala A · Estante 3 · Balda 2». No repite la palabra si ya está escrita.
    pub fn texto(&self) -> String {
        [("Sala", &self.sala), ("Estante", &self.estante), ("Balda", &self.balda)].iter().filter(|(_, v)| !v.is_empty())
            .map(|(p, v)| if db::normalizar(v).starts_with(&p.to_lowercase()) { v.to_string() } else { format!("{p} {v}") })
            .collect::<Vec<_>>().join(" · ")
    }
    pub fn vacia(&self) -> bool { self.sala.is_empty() && self.estante.is_empty() && self.balda.is_empty() }
}

pub fn sitios(c: &Connection) -> Result<Vec<Sitio>, String> {
    let mut st = c.prepare(&format!("SELECT e.sala, e.estante, e.balda, COUNT(*) FROM ejemplares e WHERE e.estado = 'activo'
        GROUP BY e.sala, e.estante, e.balda ORDER BY {ORDEN}")).map_err(db::err)?;
    let r = st.query_map([], |r| {
        let lugar = Ubicacion::nueva(r.get(0)?, r.get(1)?, r.get(2)?);
        Ok(Sitio { texto: lugar.texto(), lugar, ejemplares: r.get(3)? })
    }).map_err(db::err)?.collect::<Result<Vec<_>, _>>().map_err(db::err);
    r
}

pub fn poner(c: &Connection, ejemplar: i64, u: &Ubicacion, quien: &str) -> Result<Colocado, String> {
    let u = u.limpia();
    let (codigo, titulo, antes) = c.query_row("SELECT e.codigo, l.titulo, e.sala, e.estante, e.balda FROM ejemplares e JOIN libros l ON l.id = e.libro_id WHERE e.id = ?1",
        [ejemplar], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, Ubicacion::nueva(r.get(2)?, r.get(3)?, r.get(4)?)))).map_err(|_| "El ejemplar no existe.")?;
    if antes != u {
        c.execute("UPDATE ejemplares SET sala = ?1, estante = ?2, balda = ?3 WHERE id = ?4", params![u.sala, u.estante, u.balda, ejemplar]).map_err(db::err)?;
        auditoria::registrar(c, quien, "ejemplares.ubicacion", &format!("{codigo}: {}", if u.vacia() { "sin ubicación".into() } else { u.texto() }))?;
    }
    Ok(Colocado { codigo, titulo, antes: antes.texto(), ahora: u.texto() })
}

/// Coloca el ejemplar leído. Con un ISBN de varias copias no se adivina cuál es.
pub fn colocar(c: &Connection, codigo: &str, u: &Ubicacion, quien: &str) -> Result<Colocado, String> {
    if u.limpia().vacia() { return Err("Indica primero la sala, el estante o la balda.".into()); }
    let codigo = codigo.trim();
    if let Some(id) = c.query_row("SELECT id FROM ejemplares WHERE codigo = ?1", [codigo], |r| r.get(0)).optional().map_err(db::err)? { return poner(c, id, u, quien); }
    let i = isbn::normalizar(codigo).map_err(|_| format!("El código {codigo} no es de ningún ejemplar ni es un ISBN."))?;
    let mut st = c.prepare("SELECT e.id FROM ejemplares e JOIN libros l ON l.id = e.libro_id WHERE l.isbn = ?1 AND e.estado = 'activo'").map_err(db::err)?;
    let ids: Vec<i64> = st.query_map([&i], |r| r.get(0)).map_err(db::err)?.collect::<Result<_, _>>().map_err(db::err)?;
    match ids[..] {
        [] => Err(format!("El ISBN {i} no está en la biblioteca.")),
        [id] => poner(c, id, u, quien),
        _ => Err("Hay varias copias de este libro. Lee su etiqueta en lugar del ISBN.".into()),
    }
}

#[tauri::command]
pub fn listar_sitios(estado: State<Estado>) -> Result<Vec<Sitio>, String> {
    let (c, _) = estado.autorizar("libros.ver")?;
    sitios(&c)
}

#[tauri::command]
pub fn colocar_ejemplar(estado: State<Estado>, codigo: String, lugar: Ubicacion) -> Result<Colocado, String> {
    let (c, u) = estado.autorizar("libros.editar")?;
    colocar(&c, &codigo, &lugar, &u.usuario)
}

#[tauri::command]
pub fn ubicar_ejemplar(estado: State<Estado>, id: i64, lugar: Ubicacion) -> Result<Colocado, String> {
    let (c, u) = estado.autorizar("libros.editar")?;
    poner(&c, id, &lugar, &u.usuario)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{informes, lectores::{self, Lector}, libros::{self, Libro}, prestamos};

    fn u(s: &str, e: &str, b: &str) -> Ubicacion { Ubicacion::nueva(s.into(), e.into(), b.into()) }

    #[test]
    fn ubicaciones() {
        let c = db::prueba();
        assert_eq!(u("A", "3", "2").texto(), "Sala A · Estante 3 · Balda 2");
        assert_eq!(u("Sala infantil", "", "2").texto(), "Sala infantil · Balda 2");
        let con = |i: &str, t: &str| Libro { isbn: i.into(), titulo: t.into(), ..Default::default() };
        let a = libros::guardar(&c, &con("9788437604947", "Cien años"), 2, &u(" A ", "10", "1"), "u").unwrap();
        let b = libros::guardar(&c, &con("9788408163435", "La sombra"), 1, &Ubicacion::default(), "u").unwrap();

        assert!(colocar(&c, "9788437604947", &u("B", "1", "1"), "u").unwrap_err().contains("varias copias"));
        assert!(colocar(&c, "E000001", &u(" ", "", ""), "u").is_err());
        assert_eq!(colocar(&c, "e000002", &u("A", "2", "1"), "u").unwrap().antes, "Sala A · Estante 10 · Balda 1");
        assert_eq!(colocar(&c, "9788408163435", &u("B", "1", "4"), "u").unwrap().ahora, "Sala B · Estante 1 · Balda 4");
        assert!(colocar(&c, "9780140328721", &u("B", "1", "4"), "u").is_err());

        // Cada copia, en su sitio; el estante 2 va antes que el 10.
        let textos: Vec<String> = sitios(&c).unwrap().into_iter().map(|s| s.texto).collect();
        assert_eq!(textos, ["Sala A · Estante 2 · Balda 1", "Sala A · Estante 10 · Balda 1", "Sala B · Estante 1 · Balda 4"]);
        assert_eq!(libros::buscar_en(&c, "", Some(&u("A", "2", "1")), None).unwrap().total, 1);
        assert_eq!(libros::buscar_en(&c, "sombra", Some(&u("A", "2", "1")), None).unwrap().total, 0);
        assert_eq!(libros::buscar_en(&c, "", Some(&u("A", "10", "1")), None).unwrap().filas[0].id, Some(a));
        assert_eq!(libros::buscar(&c, "", None).unwrap().filas[0].ubicaciones.len(), 2);

        // La copia nueva propone el sitio de la última; al devolver se dice dónde va.
        libros::anadir(&c, b, 1, "u").unwrap();
        assert_eq!(libros::ficha(&c, b, true).unwrap().ejemplares[1].ubicacion, "Sala B · Estante 1 · Balda 4");
        let l = lectores::guardar(&c, &Lector { nombre: "Ana".into(), activo: true, ..Default::default() }, "u").unwrap();
        let p = prestamos::hacer_prestamo(&c, l, "E000002", "u").unwrap();
        assert_eq!(prestamos::hacer_devolucion(&c, p.id, "u").unwrap().ubicacion, "Sala A · Estante 2 · Balda 1");
        let inv = informes::componer(&c, "ubicaciones", "").unwrap();
        assert_eq!((inv.filas.len(), inv.filas[0][0].as_str()), (4, "Sala A · Estante 2 · Balda 1"));
        informes::generar(&inv, "", "pdf").unwrap();
    }
}
