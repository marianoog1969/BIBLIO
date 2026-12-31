// prestamos.rs — préstamo, devolución y renovación, con el código que lee el lector.

use crate::{auditoria, config, db, isbn, libros::{Pagina, LIMITE}, sesion::Estado, ubicacion::Ubicacion};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use tauri::State;

#[derive(Serialize, Clone, Debug)]
pub struct Prestamo {
    pub id: i64, pub codigo: String, #[serde(rename = "libroId")] pub libro_id: i64, pub titulo: String, pub autores: String,
    #[serde(rename = "lectorId")] pub lector_id: i64, pub numero: String, pub lector: String,
    pub fecha: String, pub vence: String, pub devuelto: Option<String>, pub renovaciones: i64, pub vencido: bool,
    /// Dónde se coloca el ejemplar («Sala A · Estante 3 · Balda 2»).
    pub ubicacion: String,
}

#[derive(Serialize)]
pub struct Resumen { pub libros: i64, pub ejemplares: i64, pub lectores: i64, pub prestados: i64, pub vencidos: i64 }

/// filtro: "activos" | "vencidos" | "proximos" (vencen de hoy a siete días) | "historial" (todos).
pub fn buscar(c: &Connection, filtro: &str, q: &str, lector: Option<i64>, limite: Option<i64>) -> Result<Pagina<Prestamo>, String> {
    let palabras: Vec<String> = q.split_whitespace().map(db::patron).collect();
    let mut donde: Vec<String> = (1..=palabras.len()).map(|i|
        format!("norm(l.titulo || ' ' || l.autores || ' ' || COALESCE(l.isbn,'') || ' ' || e.codigo || ' ' || t.numero || ' ' || t.nombre || ' ' || t.apellidos) LIKE ?{i} ESCAPE '\\'")).collect();
    let hoy = db::hoy();
    match filtro {
        "activos" => donde.push("p.devuelto IS NULL".into()),
        "vencidos" => donde.push(format!("p.devuelto IS NULL AND p.vence < '{hoy}'")),
        "proximos" => donde.push(format!("p.devuelto IS NULL AND p.vence BETWEEN '{hoy}' AND '{}'", db::hoy_mas(7))),
        _ => donde.push("1".into()),
    }
    if let Some(id) = lector { donde.push(format!("p.lector_id = {id}")); }
    let desde = format!("FROM prestamos p JOIN ejemplares e ON e.id = p.ejemplar_id JOIN libros l ON l.id = e.libro_id
        JOIN lectores t ON t.id = p.lector_id WHERE {}", donde.join(" AND "));
    let orden = if filtro == "historial" { "p.id DESC" } else { "p.vence, p.id" };
    let total = c.query_row(&format!("SELECT COUNT(*) {desde}"), rusqlite::params_from_iter(&palabras), |r| r.get(0)).map_err(db::err)?;
    let mut st = c.prepare(&format!("SELECT p.id, e.codigo, l.id, l.titulo, l.autores, t.id, t.numero, TRIM(t.nombre || ' ' || t.apellidos),
        p.fecha, p.vence, p.devuelto, p.renovaciones, e.sala, e.estante, e.balda {desde} ORDER BY {orden} LIMIT {}", limite.unwrap_or(-1))).map_err(db::err)?;
    let filas = st.query_map(rusqlite::params_from_iter(&palabras), |r| {
        let (vence, devuelto): (String, Option<String>) = (r.get(9)?, r.get(10)?);
        Ok(Prestamo {
            id: r.get(0)?, codigo: r.get(1)?, libro_id: r.get(2)?, titulo: r.get(3)?, autores: r.get(4)?, lector_id: r.get(5)?, numero: r.get(6)?,
            lector: r.get(7)?, fecha: r.get(8)?, vencido: devuelto.is_none() && vence < hoy, vence, devuelto, renovaciones: r.get(11)?,
            ubicacion: Ubicacion::nueva(r.get(12)?, r.get(13)?, r.get(14)?).texto(),
        })
    }).map_err(db::err)?.collect::<Result<_, _>>().map_err(db::err)?;
    Ok(Pagina { filas, total })
}

/// Ejemplares a los que puede referirse un código: uno concreto (E000123) o todos los de un ISBN.
/// Devuelve (id, estado, prestado).
fn candidatos(c: &Connection, codigo: &str) -> Result<Vec<(i64, String, bool)>, String> {
    let codigo = codigo.trim();
    if codigo.is_empty() { return Err("Lee o escribe un código.".into()); }
    let sel = "SELECT e.id, e.estado, EXISTS(SELECT 1 FROM prestamos p WHERE p.ejemplar_id = e.id AND p.devuelto IS NULL) FROM ejemplares e";
    let fila = |r: &rusqlite::Row| Ok((r.get(0)?, r.get(1)?, r.get(2)?));
    if let Some(e) = c.query_row(&format!("{sel} WHERE e.codigo = ?1"), [codigo], fila).optional().map_err(db::err)? { return Ok(vec![e]); }
    let i = isbn::normalizar(codigo).map_err(|m| if codigo.to_uppercase().starts_with('E') { format!("No hay ningún ejemplar con el código {codigo}.") } else { m })?;
    let mut st = c.prepare(&format!("{sel} JOIN libros l ON l.id = e.libro_id WHERE l.isbn = ?1 ORDER BY e.id")).map_err(db::err)?;
    let v: Vec<_> = st.query_map([&i], fila).map_err(db::err)?.collect::<Result<_, _>>().map_err(db::err)?;
    if v.is_empty() { return Err(format!("El ISBN {i} no está en la biblioteca.")); }
    Ok(v)
}

/// Códigos de los ejemplares libres a los que puede referirse lo leído.
pub fn libres(c: &Connection, codigo: &str) -> Result<Vec<String>, String> {
    candidatos(c, codigo)?.into_iter().filter(|e| e.1 == "activo" && !e.2)
        .map(|e| c.query_row("SELECT codigo FROM ejemplares WHERE id = ?1", [e.0], |r| r.get(0)).map_err(db::err)).collect()
}

fn por_id(c: &Connection, id: i64) -> Result<Prestamo, String> {
    // Pocas filas por lector: se reutiliza la consulta común.
    let lector: i64 = c.query_row("SELECT lector_id FROM prestamos WHERE id = ?1", [id], |r| r.get(0)).map_err(|_| "El préstamo no existe.")?;
    buscar(c, "historial", "", Some(lector), None)?.filas.into_iter().find(|p| p.id == id).ok_or("El préstamo no existe.".into())
}

pub fn hacer_prestamo(c: &Connection, lector: i64, codigo: &str, quien: &str) -> Result<Prestamo, String> {
    let k = config::leer(c)?;
    let activo: bool = c.query_row("SELECT activo FROM lectores WHERE id = ?1", [lector], |r| r.get(0)).map_err(|_| "Elige un lector.")?;
    if !activo { return Err("El lector está inactivo.".into()); }
    let (abiertos, vencidos): (i64, i64) = c.query_row(
        "SELECT COUNT(*), COALESCE(SUM(vence < ?2), 0) FROM prestamos WHERE lector_id = ?1 AND devuelto IS NULL",
        params![lector, db::hoy()], |r| Ok((r.get(0)?, r.get(1)?))).map_err(db::err)?;
    if k.bloquear_vencidos && vencidos > 0 { return Err("El lector tiene préstamos vencidos. Debe devolverlos antes.".into()); }
    if abiertos >= k.max_prestamos { return Err(format!("El lector ya tiene {abiertos} préstamos, el máximo permitido.")); }

    let v = candidatos(c, codigo)?;
    // Con varios iguales libres no se adivina cuál se lleva: lo dice su etiqueta.
    if v.iter().filter(|e| e.1 == "activo" && !e.2).count() > 1 { return Err("Hay varios ejemplares iguales libres. Lee la etiqueta del que se lleva.".into()); }
    let ejemplar = v.iter().find(|e| e.1 == "activo" && !e.2).ok_or_else(|| {
        if v.iter().any(|e| e.2) { if v.len() == 1 { "Ese ejemplar ya está prestado." } else { "Todos los ejemplares están prestados." } }
        else { "No hay ejemplares en uso: están de baja o extraviados." }
    })?.0;
    c.execute("INSERT INTO prestamos(ejemplar_id, lector_id, fecha, vence) VALUES (?1,?2,?3,?4)",
        params![ejemplar, lector, db::hoy(), db::hoy_mas(k.dias_prestamo)]).map_err(db::err)?;
    let p = por_id(c, c.last_insert_rowid())?;
    auditoria::registrar(c, quien, "prestamos.alta", &format!("{} a {}", p.codigo, p.numero))?;
    Ok(p)
}

/// Préstamos abiertos que puede cerrar ese código. Más de uno: hay que elegir quién devuelve.
pub fn abiertos_de(c: &Connection, codigo: &str) -> Result<Vec<Prestamo>, String> {
    let ids: Vec<i64> = candidatos(c, codigo)?.into_iter().filter(|e| e.2).map(|e| e.0).collect();
    if ids.is_empty() { return Err("Ese libro no está prestado.".into()); }
    ids.into_iter().map(|e| {
        let id: i64 = c.query_row("SELECT id FROM prestamos WHERE ejemplar_id = ?1 AND devuelto IS NULL", [e], |r| r.get(0)).map_err(db::err)?;
        por_id(c, id)
    }).collect()
}

pub fn hacer_devolucion(c: &Connection, id: i64, quien: &str) -> Result<Prestamo, String> {
    let antes = por_id(c, id)?;
    if antes.devuelto.is_some() { return Err("Ese préstamo ya estaba devuelto.".into()); }
    c.execute("UPDATE prestamos SET devuelto = ?1 WHERE id = ?2", params![db::hoy(), id]).map_err(db::err)?;
    auditoria::registrar(c, quien, "prestamos.devolucion", &format!("{} de {}", antes.codigo, antes.numero))?;
    Ok(antes) // conserva «vencido» para avisar del retraso
}

pub fn hacer_renovacion(c: &Connection, id: i64, quien: &str) -> Result<Prestamo, String> {
    let k = config::leer(c)?;
    let p = por_id(c, id)?;
    if p.devuelto.is_some() { return Err("Ese préstamo ya está devuelto.".into()); }
    if p.renovaciones >= k.max_renovaciones { return Err(format!("Ya se ha renovado {} veces, el máximo permitido.", p.renovaciones)); }
    c.execute("UPDATE prestamos SET vence = ?1, renovaciones = renovaciones + 1 WHERE id = ?2", params![db::hoy_mas(k.dias_prestamo), id]).map_err(db::err)?;
    auditoria::registrar(c, quien, "prestamos.renovacion", &format!("{} de {}", p.codigo, p.numero))?;
    por_id(c, id)
}

#[tauri::command]
pub fn resumen(estado: State<Estado>) -> Result<Resumen, String> {
    let (c, _) = estado.sesion()?;
    c.query_row("SELECT (SELECT COUNT(*) FROM libros), (SELECT COUNT(*) FROM ejemplares WHERE estado = 'activo'),
        (SELECT COUNT(*) FROM lectores WHERE activo = 1), (SELECT COUNT(*) FROM prestamos WHERE devuelto IS NULL),
        (SELECT COUNT(*) FROM prestamos WHERE devuelto IS NULL AND vence < ?1)", [db::hoy()],
        |r| Ok(Resumen { libros: r.get(0)?, ejemplares: r.get(1)?, lectores: r.get(2)?, prestados: r.get(3)?, vencidos: r.get(4)? })).map_err(db::err)
}

#[tauri::command]
pub fn listar_prestamos(estado: State<Estado>, filtro: String, q: String, lector: Option<i64>) -> Result<Pagina<Prestamo>, String> {
    let (c, _) = estado.autorizar("prestamos.ver")?;
    buscar(&c, &filtro, &q, lector, Some(LIMITE))
}

#[tauri::command]
pub fn ejemplares_libres(estado: State<Estado>, codigo: String) -> Result<Vec<String>, String> {
    let (c, _) = estado.autorizar("prestamos.gestionar")?;
    libres(&c, &codigo)
}

#[tauri::command]
pub fn prestar(estado: State<Estado>, lector: i64, codigo: String) -> Result<Prestamo, String> {
    let (c, u) = estado.autorizar("prestamos.gestionar")?;
    hacer_prestamo(&c, lector, &codigo, &u.usuario)
}

#[tauri::command]
pub fn buscar_devolucion(estado: State<Estado>, codigo: String) -> Result<Vec<Prestamo>, String> {
    let (c, _) = estado.autorizar("prestamos.gestionar")?;
    abiertos_de(&c, &codigo)
}

#[tauri::command]
pub fn devolver(estado: State<Estado>, id: i64) -> Result<Prestamo, String> {
    let (c, u) = estado.autorizar("prestamos.gestionar")?;
    hacer_devolucion(&c, id, &u.usuario)
}

#[tauri::command]
pub fn renovar(estado: State<Estado>, id: i64) -> Result<Prestamo, String> {
    let (c, u) = estado.autorizar("prestamos.gestionar")?;
    hacer_renovacion(&c, id, &u.usuario)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{lectores::{self, Lector}, libros::{self, Libro}};

    fn libro(isbn: &str, titulo: &str) -> Libro { Libro { isbn: isbn.into(), titulo: titulo.into(), autores: "García Márquez, Gabriel".into(), ..Default::default() } }
    fn lector(nombre: &str) -> Lector { Lector { nombre: nombre.into(), activo: true, ..Default::default() } }

    #[test]
    fn circuito_completo() {
        let c = db::prueba();
        let id = libros::guardar(&c, &libro("84-376-0494-X", "Cien años de soledad"), 2, &Default::default(), "u").unwrap();
        assert!(libros::guardar(&c, &libro("9788437604947", "Repetido"), 1, &Default::default(), "u").is_err());
        let sin_isbn = libros::guardar(&c, &libro("", "Sin ISBN"), 1, &Default::default(), "u").unwrap();
        libros::guardar(&c, &libro("", "Otro sin ISBN"), 1, &Default::default(), "u").unwrap();
        let (a, b, d) = (lectores::guardar(&c, &lector("Ana"), "u").unwrap(), lectores::guardar(&c, &lector("Beto"), "u").unwrap(), lectores::guardar(&c, &lector("Dora"), "u").unwrap());

        assert!(hacer_prestamo(&c, a, "9788437604947", "u").unwrap_err().contains("varios"));
        assert_eq!(libres(&c, "9788437604947").unwrap(), ["E000001", "E000002"]);
        assert_eq!(lectores::por_numero(&c, "l00002").unwrap().unwrap().nombre, "Beto");
        assert!(lectores::por_numero(&c, "L0000").unwrap().is_none());
        let p1 = hacer_prestamo(&c, a, "E000001", "u").unwrap();
        assert_eq!((p1.codigo.as_str(), p1.vencido), ("E000001", false));
        assert_eq!(p1.vence, db::hoy_mas(21));
        assert_eq!(libros::ficha(&c, id, true).unwrap().libro.disponibles, 1);
        assert_eq!(libros::ficha(&c, id, false).unwrap().ejemplares[0].lector.as_deref(), Some(""));
        assert!(hacer_prestamo(&c, b, "e000001", "u").unwrap_err().contains("ya está prestado"));
        let p2 = hacer_prestamo(&c, b, "843760494X", "u").unwrap();
        assert_eq!(p2.codigo, "E000002");
        assert!(hacer_prestamo(&c, d, "9788437604947", "u").unwrap_err().contains("Todos"));

        // Dos lectores tienen el mismo ISBN: hay que elegir; con el código del ejemplar, no.
        assert_eq!(abiertos_de(&c, "9788437604947").unwrap().len(), 2);
        assert_eq!(abiertos_de(&c, "E000002").unwrap()[0].lector, "Beto");
        assert!(libros::cambiar_estado(&c, 1, "baja", "u").is_err());
        hacer_devolucion(&c, p1.id, "u").unwrap();
        assert!(hacer_devolucion(&c, p1.id, "u").is_err());
        assert!(abiertos_de(&c, "E000001").is_err());

        // Con historial no se borra; sin historial, sí.
        assert!(libros::eliminar(&c, id, "u").is_err());
        libros::eliminar(&c, sin_isbn, "u").unwrap();
        assert!(lectores::eliminar(&c, a, "u").is_err());
        lectores::eliminar(&c, d, "u").unwrap();
        assert_eq!(buscar(&c, "historial", "soledad beto", None, None).unwrap().total, 1);
        assert_eq!(buscar(&c, "activos", "", None, None).unwrap().total, 1);
    }

    #[test]
    fn normas() {
        let c = db::prueba();
        libros::guardar(&c, &libro("", "Uno"), 9, &Default::default(), "u").unwrap();
        let a = lectores::guardar(&c, &lector("Ana"), "u").unwrap();
        for n in 1..=3 { hacer_prestamo(&c, a, &format!("E00000{n}"), "u").unwrap(); }
        assert!(hacer_prestamo(&c, a, "E000004", "u").unwrap_err().contains("máximo"));
        for _ in 0..2 { hacer_renovacion(&c, 1, "u").unwrap(); }
        assert!(hacer_renovacion(&c, 1, "u").is_err());
        hacer_devolucion(&c, 2, "u").unwrap();
        c.execute("UPDATE prestamos SET vence = '2020-01-01' WHERE id = 1", []).unwrap();
        assert!(hacer_prestamo(&c, a, "E000004", "u").unwrap_err().contains("vencidos"));
        assert_eq!(buscar(&c, "vencidos", "", None, None).unwrap().total, 1);
        let con = |s: &str| crate::libros::buscar_en(&c, "", None, s, None).unwrap().filas.into_iter().map(|l| l.disponibles).collect::<Vec<_>>();
        assert!(!con("disponibles").is_empty() && con("disponibles").iter().all(|n| *n > 0));
        assert!(!con("prestados").is_empty() && con("prestados").len() <= con("").len());
        // «proximos» va de hoy a dentro de siete días, ambos incluidos, y no mezcla los vencidos.
        let (id, antes): (i64, String) = c.query_row("SELECT id, vence FROM prestamos WHERE devuelto IS NULL ORDER BY vence LIMIT 1", [], |r| Ok((r.get(0)?, r.get(1)?))).unwrap();
        for (d, esperado) in [(-1, false), (0, true), (7, true), (8, false)] {
            c.execute("UPDATE prestamos SET vence = ?1 WHERE id = ?2", params![db::hoy_mas(d), id]).unwrap();
            assert_eq!(buscar(&c, "proximos", "", None, None).unwrap().filas.iter().any(|p| p.id == id), esperado, "{d} días");
        }
        c.execute("UPDATE prestamos SET vence = ?1 WHERE id = ?2", params![antes, id]).unwrap();
        assert_eq!(lectores::buscar(&c, "ana", true, None).unwrap().filas[0].vencidos, 1);
        config::guardar(&c, &config::Config { dias_prestamo: 7, max_prestamos: 5, max_renovaciones: 0, bloquear_vencidos: false }).unwrap();
        assert_eq!(hacer_prestamo(&c, a, "E000004", "u").unwrap().vence, db::hoy_mas(7));
        assert!(hacer_devolucion(&c, 1, "u").unwrap().vencido, "avisa del retraso");
        assert!(hacer_prestamo(&c, a, "8410076472519", "u").is_err());
        assert!(hacer_prestamo(&c, a, "E999999", "u").unwrap_err().contains("ningún ejemplar"));
    }

    #[test]
    fn busquedas_y_lectores() {
        let c = db::prueba();
        libros::guardar(&c, &libro("9788437604947", "Cien años de soledad"), 1, &Default::default(), "u").unwrap();
        for q in ["", "cien ANOS", "garcia soledad", "84-376-0494-X", "e000001"] { assert_eq!(libros::buscar(&c, q, None).unwrap().total, 1, "{q}"); }
        for q in ["%", "quijote", "cien quijote"] { assert_eq!(libros::buscar(&c, q, None).unwrap().total, 0, "{q}"); }
        let con_doc = |d: &str| Lector { documento: d.into(), ..lector("Ana") };
        assert!(lectores::guardar(&c, &con_doc("12345678A"), "u").is_err());
        lectores::guardar(&c, &con_doc("12.345.678-z"), "u").unwrap();
        assert!(lectores::guardar(&c, &con_doc("12345678Z"), "u").is_err(), "documento repetido");
        lectores::guardar(&c, &con_doc("PASñ123"), "u").unwrap();
        assert_eq!(lectores::buscar(&c, "", true, None).unwrap().filas[1].numero, "L00002");
        assert!(auditoria::listar(&c, "", "", "").unwrap().len() >= 3);
    }
}
