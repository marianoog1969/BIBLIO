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

/// Ubicaciones dadas de alta, con los ejemplares en uso que hay en cada una.
pub fn sitios(c: &Connection) -> Result<Vec<Sitio>, String> {
    let mut st = c.prepare(&format!("SELECT e.sala, e.estante, e.balda, (SELECT COUNT(*) FROM ejemplares x
        WHERE x.estado = 'activo' AND x.sala = e.sala AND x.estante = e.estante AND x.balda = e.balda) FROM ubicaciones e ORDER BY {ORDEN}")).map_err(db::err)?;
    let r = st.query_map([], |r| {
        let lugar = Ubicacion::nueva(r.get(0)?, r.get(1)?, r.get(2)?);
        Ok(Sitio { texto: lugar.texto(), lugar, ejemplares: r.get(3)? })
    }).map_err(db::err)?.collect::<Result<Vec<_>, _>>().map_err(db::err);
    r
}

/// Limpia la ubicación y exige que esté dada de alta (o vacía: sin ubicar).
pub fn elegida(c: &Connection, u: &Ubicacion) -> Result<Ubicacion, String> {
    let u = u.limpia();
    let existe: bool = c.query_row("SELECT EXISTS(SELECT 1 FROM ubicaciones WHERE sala = ?1 AND estante = ?2 AND balda = ?3)",
        params![u.sala, u.estante, u.balda], |r| r.get(0)).map_err(db::err)?;
    if u.vacia() || existe { Ok(u) } else { Err("Elige la sala, el estante y la balda de la lista.".into()) }
}

/// «1-4, A» → 1, 2, 3, 4, A. Vacío → un único valor vacío (ese nivel no se usa).
fn expandir(s: &str) -> Result<Vec<String>, String> {
    let mut v: Vec<String> = vec![];
    for p in s.split([',', ';']).map(|p| p.split_whitespace().collect::<Vec<_>>().join(" ")).filter(|p| !p.is_empty()) {
        let rango = p.split_once('-').and_then(|(a, b)| Some((a.trim().parse::<u32>().ok()?, b.trim().parse::<u32>().ok()?)));
        match rango {
            Some((a, b)) if a > b || b - a >= 200 => return Err(format!("El intervalo {p} no es válido.")),
            Some((a, b)) => v.extend((a..=b).map(|n| n.to_string())),
            None if p.chars().count() > 40 => return Err("Los nombres pueden tener hasta 40 letras.".into()),
            None => v.push(p),
        }
    }
    if v.is_empty() { v.push(String::new()); }
    Ok(v)
}

/// Crea todas las combinaciones que falten. Devuelve cuántas ha creado.
pub fn crear(c: &Connection, sala: &str, estantes: &str, baldas: &str, quien: &str) -> Result<usize, String> {
    let sala = sala.split_whitespace().collect::<Vec<_>>().join(" ");
    if sala.is_empty() { return Err("Escribe el nombre de la sala.".into()); }
    if sala.chars().count() > 40 { return Err("Los nombres pueden tener hasta 40 letras.".into()); }
    let (estantes, baldas) = (expandir(estantes)?, expandir(baldas)?);
    if estantes[0].is_empty() && !baldas[0].is_empty() { return Err("Indica el estante de esas baldas.".into()); }
    if estantes.len() * baldas.len() > 2000 { return Err("Son demasiadas baldas de una vez. Créalas por partes.".into()); }
    // «sala a» y «Sala A» serían la misma: se usa la forma que ya existe.
    let existentes: Vec<String> = { let mut st = c.prepare("SELECT DISTINCT sala FROM ubicaciones").map_err(db::err)?;
        let r = st.query_map([], |r| r.get(0)).map_err(db::err)?.collect::<Result<_, _>>().map_err(db::err)?; r };
    let sala = existentes.into_iter().find(|x| db::normalizar(x) == db::normalizar(&sala)).unwrap_or(sala);
    let tx = c.unchecked_transaction().map_err(db::err)?;
    let mut n = 0;
    for e in &estantes { for b in &baldas {
        n += tx.execute("INSERT OR IGNORE INTO ubicaciones(sala, estante, balda) VALUES (?1,?2,?3)", params![sala, e, b]).map_err(db::err)?;
    } }
    if n == 0 { return Err("Esas ubicaciones ya existen.".into()); }
    auditoria::registrar(&tx, quien, "ubicaciones.alta", &format!("{}: {n}", Ubicacion::nueva(sala, String::new(), String::new()).texto()))?;
    tx.commit().map_err(db::err)?;
    Ok(n)
}

/// Condición para una sala, un estante o una balda, según lo que venga.
const AMBITO: &str = "sala = ?1 AND (?2 IS NULL OR estante = ?2) AND (?3 IS NULL OR balda = ?3)";

pub fn borrar(c: &Connection, sala: &str, estante: Option<&str>, balda: Option<&str>, quien: &str) -> Result<(), String> {
    let usados: i64 = c.query_row(&format!("SELECT COUNT(*) FROM ejemplares WHERE {AMBITO}"), params![sala, estante, balda], |r| r.get(0)).map_err(db::err)?;
    if usados > 0 { return Err(format!("Hay {usados} {} ahí (también cuentan los de baja). Cámbialos antes de sitio.", if usados == 1 { "ejemplar" } else { "ejemplares" })); }
    c.execute(&format!("DELETE FROM ubicaciones WHERE {AMBITO}"), params![sala, estante, balda]).map_err(db::err)?;
    auditoria::registrar(c, quien, "ubicaciones.eliminar", &Ubicacion::nueva(sala.into(), estante.unwrap_or("").into(), balda.unwrap_or("").into()).texto())
}

/// Cambia el nombre de una sala, o de un estante si se indica, también en sus ejemplares.
pub fn renombrar(c: &Connection, sala: &str, estante: Option<&str>, nuevo: &str, quien: &str) -> Result<(), String> {
    let nuevo = nuevo.split_whitespace().collect::<Vec<_>>().join(" ");
    if nuevo.is_empty() || nuevo.chars().count() > 40 { return Err("Escribe un nombre de hasta 40 letras.".into()); }
    let (campo, antes) = match estante { Some(e) => ("estante", e), None => ("sala", sala) };
    if nuevo == antes { return Ok(()); }
    let existe: bool = match estante {
        Some(_) => c.query_row("SELECT EXISTS(SELECT 1 FROM ubicaciones WHERE sala = ?1 AND estante = ?2)", params![sala, nuevo], |r| r.get(0)),
        None => c.query_row("SELECT EXISTS(SELECT 1 FROM ubicaciones WHERE norm(sala) = ?1 AND sala <> ?2)", params![db::normalizar(&nuevo), sala], |r| r.get(0)),
    }.map_err(db::err)?;
    if existe { return Err("Ya existe otro con ese nombre.".into()); }
    let tx = c.unchecked_transaction().map_err(db::err)?;
    for tabla in ["ubicaciones", "ejemplares"] {
        tx.execute(&format!("UPDATE {tabla} SET {campo} = ?3 WHERE sala = ?1 AND (?2 IS NULL OR estante = ?2)"), params![sala, estante, nuevo]).map_err(db::err)?;
    }
    auditoria::registrar(&tx, quien, "ubicaciones.nombre", &format!("{campo} {antes} → {nuevo}"))?;
    tx.commit().map_err(db::err)
}

pub fn poner(c: &Connection, ejemplar: i64, u: &Ubicacion, quien: &str) -> Result<Colocado, String> {
    let u = elegida(c, u)?;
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
    if u.limpia().vacia() { return Err("Elige primero la ubicación.".into()); }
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
pub fn crear_ubicaciones(estado: State<Estado>, sala: String, estantes: String, baldas: String) -> Result<usize, String> {
    let (c, u) = estado.autorizar("libros.editar")?;
    crear(&c, &sala, &estantes, &baldas, &u.usuario)
}

#[tauri::command]
pub fn borrar_ubicacion(estado: State<Estado>, sala: String, estante: Option<String>, balda: Option<String>) -> Result<(), String> {
    let (c, u) = estado.autorizar("libros.editar")?;
    borrar(&c, &sala, estante.as_deref(), balda.as_deref(), &u.usuario)
}

#[tauri::command]
pub fn renombrar_ubicacion(estado: State<Estado>, sala: String, estante: Option<String>, nuevo: String) -> Result<(), String> {
    let (c, u) = estado.autorizar("libros.editar")?;
    renombrar(&c, &sala, estante.as_deref(), &nuevo, &u.usuario)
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
        assert_eq!(crear(&c, "A", "2, 10", "1", "u").unwrap(), 2);
        assert_eq!(crear(&c, "B", "1", "1-4", "u").unwrap(), 4);
        let con = |i: &str, t: &str| Libro { isbn: i.into(), titulo: t.into(), ..Default::default() };
        let a = libros::guardar(&c, &con("9788437604947", "Cien años"), 2, &u(" A ", "10", "1"), "u").unwrap();
        let b = libros::guardar(&c, &con("9788408163435", "La sombra"), 1, &Ubicacion::default(), "u").unwrap();

        assert!(colocar(&c, "9788437604947", &u("B", "1", "1"), "u").unwrap_err().contains("varias copias"));
        assert!(colocar(&c, "E000001", &u(" ", "", ""), "u").is_err());
        assert_eq!(colocar(&c, "e000002", &u("A", "2", "1"), "u").unwrap().antes, "Sala A · Estante 10 · Balda 1");
        assert_eq!(colocar(&c, "9788408163435", &u("B", "1", "4"), "u").unwrap().ahora, "Sala B · Estante 1 · Balda 4");
        assert!(colocar(&c, "9780140328721", &u("B", "1", "4"), "u").is_err());

        // Cada copia, en su sitio; el estante 2 va antes que el 10.
        let textos: Vec<String> = sitios(&c).unwrap().into_iter().filter(|s| s.ejemplares > 0).map(|s| s.texto).collect();
        assert_eq!(textos, ["Sala A · Estante 2 · Balda 1", "Sala A · Estante 10 · Balda 1", "Sala B · Estante 1 · Balda 4"]);
        assert_eq!(libros::buscar_en(&c, "", Some(&u("A", "2", "1")), "", None).unwrap().total, 1);
        assert_eq!(libros::buscar_en(&c, "sombra", Some(&u("A", "2", "1")), "", None).unwrap().total, 0);
        assert_eq!(libros::buscar_en(&c, "", Some(&u("A", "10", "1")), "", None).unwrap().filas[0].id, Some(a));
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

    #[test]
    fn lista_de_ubicaciones() {
        let c = db::prueba();
        assert_eq!(crear(&c, "Infantil", "1-2, Vitrina", "1-5", "u").unwrap(), 15);
        assert!(crear(&c, "infantil", "1", "1-5", "u").is_err(), "misma sala, ya existen");
        assert_eq!(crear(&c, "INFANTIL", "1", "1-6", "u").unwrap(), 1);
        assert_eq!(crear(&c, "Depósito", "", "", "u").unwrap(), 1);
        for (s, e, b) in [("", "1", "1"), ("X", "", "1"), ("X", "5-1", "1"), ("X", "1-999", "1"), ("X", "1-100", "1-100")] { assert!(crear(&c, s, e, b, "u").is_err(), "{s} {e} {b}"); }

        let libro = Libro { titulo: "Uno".into(), ..Default::default() };
        assert!(libros::guardar(&c, &libro, 1, &u("Infantil", "1", ""), "u").is_err(), "falta la balda");
        assert!(libros::guardar(&c, &libro, 1, &u("Otra", "1", "1"), "u").is_err(), "no está en la lista");
        libros::guardar(&c, &libro, 1, &u("Infantil", "1", "2"), "u").unwrap();

        assert!(borrar(&c, "Infantil", Some("1"), None, "u").unwrap_err().contains("1 ejemplar "));
        borrar(&c, "Infantil", Some("1"), Some("3"), "u").unwrap();
        borrar(&c, "Infantil", Some("Vitrina"), None, "u").unwrap();
        assert_eq!(sitios(&c).unwrap().len(), 11);
        assert!(renombrar(&c, "Infantil", Some("1"), "2", "u").is_err());
        assert!(renombrar(&c, "Infantil", None, "deposito", "u").is_err());
        renombrar(&c, "Infantil", None, "Juvenil", "u").unwrap();
        renombrar(&c, "Juvenil", Some("1"), "Norte", "u").unwrap();
        assert_eq!(libros::buscar(&c, "", None).unwrap().filas[0].ubicaciones, ["Sala Juvenil · Estante Norte · Balda 2"]);
    }
}
